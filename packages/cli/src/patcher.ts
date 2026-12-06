import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import asar from '@electron/asar';
import { createTranslator, getDefaultConfigDir } from '@skilldeck/core';
import {
  hasSkillDeckShim,
  injectSkillDeckShim,
  MAIN_SHIM_BLOCK,
  PRELOAD_SHIM_BLOCK,
} from '@skilldeck/injector';
import {
  isCommonJsCompatibleSource,
  patchAsarSurgical,
  resolveAsarEntryTargets,
} from './asarSurgical.js';
import { inspectElectronFusesFile, type FuseAuditResult } from './fuseGuard.js';
import {
  isAntigravityProcessRunning,
  locateAntigravity,
  type AntigravityInstallation,
} from './locator.js';

export interface InstallManifest {
  version: 1;
  installedAt: string;
  skilldeckVersion: string;
  appDir: string;
  asarPath: string;
  appVersion: string;
  originalAsarSha256: string;
  patchedAsarSha256: string;
  backupPath: string;
  mainRelPath?: string;
  preloadRelPath?: string;
}

export interface PatcherOptions {
  customAppDir?: string;
  homeDir?: string;
  runtimeSourceDir?: string;
  skipProcessCheck?: boolean;
  unsafeSkipFuseCheck?: boolean;
  allowBreakCodesign?: boolean;
  force?: boolean;
  purgeConfig?: boolean;
  locale?: string;
}

export interface PatchStatusResult {
  state:
    | 'client-not-found'
    | 'not-installed'
    | 'installed'
    | 'client-updated-needs-repair'
    | 'patched-without-manifest';
  installation: AntigravityInstallation | null;
  manifest: InstallManifest | null;
  currentAsarSha256: string | null;
  hasMainShim: boolean;
  hasPreloadShim: boolean;
  backupValid: boolean;
  fuses: FuseAuditResult | null;
}

export interface PatchActionResult {
  ok: boolean;
  message: string;
  manifest?: InstallManifest;
  restoredSha256?: string;
}

const RUNTIME_FILES = ['main-bridge.cjs', 'skilldeck-renderer.js'] as const;

export function sha256File(filePath: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

export function getSkillDeckPaths(homeDir = os.homedir()) {
  const baseDir = getDefaultConfigDir(homeDir);
  return {
    baseDir,
    runtimeDir: path.join(baseDir, 'runtime'),
    backupsDir: path.join(baseDir, 'backups'),
    manifestPath: path.join(baseDir, 'install-manifest.json'),
    configPath: path.join(baseDir, 'config.json'),
  };
}

export function resolveRuntimeSourceDir(explicit?: string): string {
  if (explicit) return explicit;
  const candidates = [
    path.resolve(__dirname, '../../injector/dist'),
    path.resolve(process.cwd(), 'packages/injector/dist'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'main-bridge.cjs'))) {
      return c;
    }
  }
  return candidates[0]!;
}

export function inspectAsarShims(
  asarPath: string,
  overrideTargets?: { mainRelPath: string; preloadRelPath: string },
): {
  hasMainShim: boolean;
  hasPreloadShim: boolean;
  mainRelPath: string;
  preloadRelPath: string;
} {
  const targets = overrideTargets ?? resolveAsarEntryTargets(asarPath) ?? {
    mainRelPath: 'dist/main.js',
    preloadRelPath: 'dist/preload.js',
  };
  try {
    asar.uncacheAll();
    const mainBuf = asar.extractFile(asarPath, targets.mainRelPath);
    const preloadBuf = asar.extractFile(asarPath, targets.preloadRelPath);
    return {
      hasMainShim: hasSkillDeckShim(mainBuf.toString('utf8')),
      hasPreloadShim: hasSkillDeckShim(preloadBuf.toString('utf8')),
      mainRelPath: targets.mainRelPath,
      preloadRelPath: targets.preloadRelPath,
    };
  } catch {
    return {
      hasMainShim: false,
      hasPreloadShim: false,
      mainRelPath: targets.mainRelPath,
      preloadRelPath: targets.preloadRelPath,
    };
  }
}

export function readInstallManifest(homeDir = os.homedir()): InstallManifest | null {
  const { manifestPath } = getSkillDeckPaths(homeDir);
  try {
    const raw = fs.readFileSync(manifestPath, 'utf8');
    return JSON.parse(raw) as InstallManifest;
  } catch {
    return null;
  }
}

export function getPatchStatus(options: PatcherOptions = {}): PatchStatusResult {
  const homeDir = options.homeDir ?? os.homedir();
  const installation = locateAntigravity({ customAppDir: options.customAppDir, homeDir });
  const manifest = readInstallManifest(homeDir);

  if (!installation) {
    return {
      state: 'client-not-found',
      installation: null,
      manifest,
      currentAsarSha256: null,
      hasMainShim: false,
      hasPreloadShim: false,
      backupValid: false,
      fuses: null,
    };
  }

  const currentAsarSha256 = sha256File(installation.asarPath);
  const { hasMainShim, hasPreloadShim } = inspectAsarShims(installation.asarPath);
  const fuses = options.unsafeSkipFuseCheck
    ? null
    : inspectElectronFusesFile(installation.fuseBinaryPath, options.locale);
  const backupValid = Boolean(
    manifest &&
      fs.existsSync(manifest.backupPath) &&
      sha256File(manifest.backupPath) === manifest.originalAsarSha256,
  );

  if (hasMainShim && hasPreloadShim) {
    return {
      state: manifest ? 'installed' : 'patched-without-manifest',
      installation,
      manifest,
      currentAsarSha256,
      hasMainShim,
      hasPreloadShim,
      backupValid,
      fuses,
    };
  }

  if (manifest && currentAsarSha256 !== manifest.patchedAsarSha256) {
    return {
      state: 'client-updated-needs-repair',
      installation,
      manifest,
      currentAsarSha256,
      hasMainShim,
      hasPreloadShim,
      backupValid,
      fuses,
    };
  }

  return {
    state: 'not-installed',
    installation,
    manifest,
    currentAsarSha256,
    hasMainShim,
    hasPreloadShim,
    backupValid,
    fuses,
  };
}

export async function installSkillDeck(options: PatcherOptions = {}): Promise<PatchActionResult> {
  const t = createTranslator(options.locale);
  const homeDir = options.homeDir ?? os.homedir();
  const paths = getSkillDeckPaths(homeDir);
  const installation = locateAntigravity({ customAppDir: options.customAppDir, homeDir });

  if (!installation) {
    return {
      ok: false,
      message: t('cli.patcher.notFound'),
    };
  }

  // Pre-check directory write permissions before touching anything
  try {
    fs.accessSync(installation.resourcesDir, fs.constants.W_OK);
  } catch {
    return {
      ok: false,
      message: t('cli.patcher.noWritePermission', { dir: installation.resourcesDir }),
    };
  }

  if (!options.unsafeSkipFuseCheck) {
    const fuseAudit = inspectElectronFusesFile(installation.fuseBinaryPath, options.locale);
    if (!fuseAudit.safeToPatchAsar) {
      return { ok: false, message: fuseAudit.reason };
    }
  }

  if (installation.platform === 'darwin' && installation.hasMacCodeSignature && !options.allowBreakCodesign) {
    return {
      ok: false,
      message: t('cli.patcher.macCodesignBlocked'),
    };
  }

  if (!options.skipProcessCheck && isAntigravityProcessRunning(installation.platform)) {
    return {
      ok: false,
      message: t('cli.patcher.processRunningInstall'),
    };
  }

  // Validate built runtime bundles exist before doing any ASAR operations
  const runtimeSrc = resolveRuntimeSourceDir(options.runtimeSourceDir);
  for (const file of RUNTIME_FILES) {
    const fullFile = path.join(runtimeSrc, file);
    if (!fs.existsSync(fullFile)) {
      return {
        ok: false,
        message: t('cli.patcher.missingRuntime', { file: fullFile }),
      };
    }
  }

  const targets = resolveAsarEntryTargets(installation.asarPath);
  if (!targets) {
    return {
      ok: false,
      message: t('cli.patcher.invalidAsarEntries'),
    };
  }

  const { hasMainShim, hasPreloadShim } = inspectAsarShims(installation.asarPath, targets);
  const existingManifest = readInstallManifest(homeDir);

  // Never allow patching an already-patched ASAR without a verified clean backup
  if ((hasMainShim || hasPreloadShim) && !existingManifest) {
    return {
      ok: false,
      message: t('cli.patcher.patchedWithoutManifest'),
    };
  }

  // If cleanly installed and not --force, just hot-refresh ~/.skilldeck/runtime/ without touching app.asar
  if (hasMainShim && hasPreloadShim && existingManifest && !options.force) {
    deployRuntimeFiles(runtimeSrc, paths.runtimeDir);
    return {
      ok: true,
      message: t('cli.patcher.hotRefreshed'),
      manifest: existingManifest,
    };
  }

  let patchSourceAsar: string;
  let originalSha: string;
  let backupPath: string;

  if ((hasMainShim || hasPreloadShim) && existingManifest) {
    // --force or partial-patch recovery: MUST start from verified clean original backup, NEVER from patched ASAR!
    if (!fs.existsSync(existingManifest.backupPath)) {
      return {
        ok: false,
        message: t('cli.patcher.forceMissingBackup', { path: existingManifest.backupPath }),
      };
    }
    const verifyBackup = sha256File(existingManifest.backupPath);
    if (verifyBackup !== existingManifest.originalAsarSha256) {
      return {
        ok: false,
        message: t('cli.patcher.forceInvalidBackup'),
      };
    }
    patchSourceAsar = existingManifest.backupPath;
    originalSha = existingManifest.originalAsarSha256;
    backupPath = existingManifest.backupPath;
  } else {
    // Unpatched clean app.asar (first install or post-update repair)
    originalSha = sha256File(installation.asarPath);
    fs.mkdirSync(paths.backupsDir, { recursive: true });
    const safeVer = installation.appVersion.replace(/[^a-zA-Z0-9._-]/g, '_');
    backupPath = path.join(
      paths.backupsDir,
      `app.asar.${safeVer}.${originalSha.slice(0, 12)}.bak`,
    );

    if (!fs.existsSync(backupPath)) {
      fs.copyFileSync(installation.asarPath, backupPath);
    }
    if (sha256File(backupPath) !== originalSha) {
      return {
        ok: false,
        message: t('cli.patcher.backupVerifyFailed'),
      };
    }
    patchSourceAsar = installation.asarPath;
  }

  // Extract only the two target files from the clean source ASAR & check CJS compatibility
  const sourceTargets = resolveAsarEntryTargets(patchSourceAsar) ?? targets;
  asar.uncacheAll();
  const mainSource = asar.extractFile(patchSourceAsar, sourceTargets.mainRelPath).toString('utf8');
  const preloadSource = asar.extractFile(patchSourceAsar, sourceTargets.preloadRelPath).toString('utf8');

  if (!isCommonJsCompatibleSource(mainSource) || !isCommonJsCompatibleSource(preloadSource)) {
    return {
      ok: false,
      message: t('cli.patcher.esmUnsupported'),
    };
  }

  const nextMain = Buffer.from(injectSkillDeckShim(mainSource, MAIN_SHIM_BLOCK), 'utf8');
  const nextPreload = Buffer.from(injectSkillDeckShim(preloadSource, PRELOAD_SHIM_BLOCK), 'utf8');

  const tmpAsar = path.join(
    installation.resourcesDir,
    `.app.asar.skilldeck.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`,
  );
  const origTmp = path.join(
    installation.resourcesDir,
    `.app.asar.orig.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`,
  );

  let replacedTarget = false;
  try {
    patchAsarSurgical(
      patchSourceAsar,
      tmpAsar,
      new Map([
        [sourceTargets.mainRelPath, nextMain],
        [sourceTargets.preloadRelPath, nextPreload],
      ]),
    );

    const check = inspectAsarShims(tmpAsar, sourceTargets);
    if (!check.hasMainShim || !check.hasPreloadShim) {
      throw new Error(t('cli.patcher.shimVerifyFailed'));
    }

    const expectedPatchedSha = sha256File(tmpAsar);

    // Atomic two-step rename swap (no truncating copyFileSync over target!)
    fs.renameSync(installation.asarPath, origTmp);
    replacedTarget = true;
    fs.renameSync(tmpAsar, installation.asarPath);

    if (sha256File(installation.asarPath) !== expectedPatchedSha) {
      throw new Error(t('cli.patcher.replaceShaFailed'));
    }

    const manifest: InstallManifest = {
      version: 1,
      installedAt: new Date().toISOString(),
      skilldeckVersion: '0.1.0',
      appDir: installation.appDir,
      asarPath: installation.asarPath,
      appVersion: installation.appVersion,
      originalAsarSha256: originalSha,
      patchedAsarSha256: expectedPatchedSha,
      backupPath,
      mainRelPath: sourceTargets.mainRelPath,
      preloadRelPath: sourceTargets.preloadRelPath,
    };

    writeFileAtomic(paths.manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    deployRuntimeFiles(runtimeSrc, paths.runtimeDir);

    // Clean up origTmp only after manifest & runtime succeed
    if (fs.existsSync(origTmp)) {
      fs.unlinkSync(origTmp);
    }

    return {
      ok: true,
      message: t('cli.patcher.installSuccess', {
        backupPath,
        sha: originalSha.slice(0, 12),
      }),
      manifest,
    };
  } catch (err) {
    // Automatic rollback if target was swapped or partially touched
    if (replacedTarget) {
      try {
        if (fs.existsSync(origTmp)) {
          if (fs.existsSync(installation.asarPath)) {
            fs.unlinkSync(installation.asarPath);
          }
          fs.renameSync(origTmp, installation.asarPath);
        } else if (fs.existsSync(backupPath) && sha256File(backupPath) === originalSha) {
          const rollbackTmp = `${installation.asarPath}.rollback.${process.pid}.tmp`;
          fs.copyFileSync(backupPath, rollbackTmp);
          if (fs.existsSync(installation.asarPath)) {
            fs.unlinkSync(installation.asarPath);
          }
          fs.renameSync(rollbackTmp, installation.asarPath);
        }
      } catch {
        // Best-effort rollback
      }
    }
    return {
      ok: false,
      message: t('cli.patcher.installFailedRollback', {
        error: err instanceof Error ? err.message : String(err),
      }),
    };
  } finally {
    if (fs.existsSync(tmpAsar)) {
      try {
        fs.unlinkSync(tmpAsar);
      } catch {
        // ignore
      }
    }
    if (fs.existsSync(origTmp) && fs.existsSync(installation.asarPath)) {
      try {
        fs.unlinkSync(origTmp);
      } catch {
        // ignore
      }
    }
  }
}

export function uninstallSkillDeck(options: PatcherOptions = {}): PatchActionResult {
  const t = createTranslator(options.locale);
  const homeDir = options.homeDir ?? os.homedir();
  const paths = getSkillDeckPaths(homeDir);
  const manifest = readInstallManifest(homeDir);

  if (!manifest) {
    return {
      ok: false,
      message: t('cli.patcher.noManifest'),
    };
  }

  const located = locateAntigravity({ customAppDir: options.customAppDir, homeDir });
  const targetAsar = located?.asarPath ?? manifest.asarPath;

  try {
    fs.accessSync(path.dirname(targetAsar), fs.constants.W_OK);
  } catch {
    return {
      ok: false,
      message: t('cli.patcher.noWritePermission', { dir: path.dirname(targetAsar) }),
    };
  }

  if (!options.skipProcessCheck && isAntigravityProcessRunning(located?.platform)) {
    return {
      ok: false,
      message: t('cli.patcher.processRunningUninstall'),
    };
  }

  const overrideTargets =
    manifest.mainRelPath && manifest.preloadRelPath
      ? { mainRelPath: manifest.mainRelPath, preloadRelPath: manifest.preloadRelPath }
      : undefined;
  const currentShims = inspectAsarShims(targetAsar, overrideTargets);
  let restoredSha256 = fs.existsSync(targetAsar) ? sha256File(targetAsar) : '';

  if (currentShims.hasMainShim || currentShims.hasPreloadShim) {
    if (!fs.existsSync(manifest.backupPath)) {
      return {
        ok: false,
        message: t('cli.patcher.uninstallMissingBackup', { path: manifest.backupPath }),
      };
    }

    const backupSha = sha256File(manifest.backupPath);
    if (backupSha !== manifest.originalAsarSha256) {
      return {
        ok: false,
        message: t('cli.patcher.uninstallBackupMismatch'),
      };
    }

    const tmpRestore = path.join(
      path.dirname(targetAsar),
      `.app.asar.restore.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`,
    );
    const prevPatchedTmp = path.join(
      path.dirname(targetAsar),
      `.app.asar.patched.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`,
    );
    let movedTarget = false;

    try {
      fs.copyFileSync(manifest.backupPath, tmpRestore);
      fs.renameSync(targetAsar, prevPatchedTmp);
      movedTarget = true;
      fs.renameSync(tmpRestore, targetAsar);
      asar.uncacheAll();
      restoredSha256 = sha256File(targetAsar);
      if (restoredSha256 !== manifest.originalAsarSha256) {
        throw new Error(t('cli.patcher.restoreShaFailed'));
      }
      if (fs.existsSync(prevPatchedTmp)) {
        fs.unlinkSync(prevPatchedTmp);
      }
    } catch (err) {
      if (movedTarget && fs.existsSync(prevPatchedTmp) && !fs.existsSync(targetAsar)) {
        try {
          fs.renameSync(prevPatchedTmp, targetAsar);
        } catch {
          // ignore
        }
      }
      return {
        ok: false,
        message: t('cli.patcher.uninstallFailed', {
          error: err instanceof Error ? err.message : String(err),
        }),
      };
    } finally {
      for (const f of [tmpRestore, prevPatchedTmp]) {
        if (fs.existsSync(f)) {
          try {
            fs.unlinkSync(f);
          } catch {
            // ignore
          }
        }
      }
    }
  }

  fs.rmSync(paths.runtimeDir, { recursive: true, force: true });
  if (fs.existsSync(paths.manifestPath)) {
    fs.unlinkSync(paths.manifestPath);
  }
  if (options.purgeConfig) {
    fs.rmSync(paths.backupsDir, { recursive: true, force: true });
    if (fs.existsSync(paths.configPath)) {
      fs.unlinkSync(paths.configPath);
    }
  }

  return {
    ok: true,
    message: options.purgeConfig
      ? t('cli.patcher.uninstallSuccessPurged', { sha: restoredSha256.slice(0, 12) })
      : t('cli.patcher.uninstallSuccessKept', { sha: restoredSha256.slice(0, 12) }),
    restoredSha256,
  };
}

function deployRuntimeFiles(runtimeSrc: string, runtimeDir: string): void {
  fs.mkdirSync(runtimeDir, { recursive: true });
  for (const file of RUNTIME_FILES) {
    const srcFile = path.join(runtimeSrc, file);
    if (fs.existsSync(srcFile)) {
      writeFileAtomic(path.join(runtimeDir, file), fs.readFileSync(srcFile));
    }
  }
}

function writeFileAtomic(targetPath: string, content: string | Buffer): void {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmpPath, content);
    fs.renameSync(tmpPath, targetPath);
  } finally {
    if (fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
    }
  }
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import asar from '@electron/asar';
import { afterEach, describe, expect, it } from 'vitest';
import { inspectElectronFusesBuffer, inspectElectronFusesFile } from '../src/fuseGuard.js';
import { hasAntigravityInPsOutput, locateAntigravity } from '../src/locator.js';
import {
  getPatchStatus,
  installSkillDeck,
  sha256File,
  uninstallSkillDeck,
} from '../src/patcher.js';

const tempDirs: string[] = [];

async function createMockAntigravityApp(options: { includeUnpacked?: boolean; mainEntry?: string } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skilldeck-cli-test-'));
  tempDirs.push(root);

  const appDir = path.join(root, 'antigravity');
  const resourcesDir = path.join(appDir, 'resources');
  const srcDir = path.join(root, 'mock-asar-src');
  const runtimeSrcDir = path.join(root, 'mock-runtime-dist');
  const homeDir = path.join(root, 'home');

  const mainRel = options.mainEntry ?? 'dist/main.js';
  const mainFull = path.join(srcDir, mainRel);
  fs.mkdirSync(path.dirname(mainFull), { recursive: true });
  fs.mkdirSync(path.join(srcDir, 'dist'), { recursive: true });
  fs.mkdirSync(resourcesDir, { recursive: true });
  fs.mkdirSync(runtimeSrcDir, { recursive: true });
  fs.mkdirSync(homeDir, { recursive: true });

  fs.writeFileSync(path.join(appDir, 'version'), '44.9.1', 'utf8');
  fs.writeFileSync(
    path.join(srcDir, 'package.json'),
    JSON.stringify({ name: 'antigravity', main: mainRel }),
  );
  fs.writeFileSync(mainFull, '"use strict";\nconsole.log("main");\n');
  fs.writeFileSync(
    path.join(srcDir, 'dist', 'preload.js'),
    '"use strict";\nconsole.log("preload");\n',
  );

  if (options.includeUnpacked) {
    const nativeDir = path.join(srcDir, 'native');
    fs.mkdirSync(nativeDir, { recursive: true });
    fs.writeFileSync(path.join(nativeDir, 'addon.node'), 'BINARY_NATIVE_ADDON');
  }

  fs.writeFileSync(path.join(runtimeSrcDir, 'main-bridge.cjs'), 'exports.installSkillDeckMain = () => {};');
  fs.writeFileSync(path.join(runtimeSrcDir, 'skilldeck-renderer.js'), 'window.__MOCK__ = true;');

  const asarPath = path.join(resourcesDir, 'app.asar');
  await asar.createPackageWithOptions(
    srcDir,
    asarPath,
    options.includeUnpacked ? { unpackDir: 'native' } : {},
  );

  return { root, appDir, resourcesDir, asarPath, runtimeSrcDir, homeDir, srcDir };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('fuseGuard (fail-closed)', () => {
  it('blocks when sentinel is missing, executable is missing, or wireVersion != 1', () => {
    expect(inspectElectronFusesFile(null).safeToPatchAsar).toBe(false);
    expect(inspectElectronFusesBuffer(Buffer.from('NO_SENTINEL')).safeToPatchAsar).toBe(false);

    const sentinel = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX', 'ascii');
    const badWire = Buffer.concat([sentinel, Buffer.from([2, 6]), Buffer.from('101100', 'ascii')]);
    expect(inspectElectronFusesBuffer(badWire).safeToPatchAsar).toBe(false);
  });

  it('allows patching ONLY when wireVersion === 1 and EnableEmbeddedAsarIntegrityValidation is 0', () => {
    const sentinel = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX', 'ascii');

    const safeBuf = Buffer.concat([
      Buffer.from('HEADER'),
      sentinel,
      Buffer.from([1, 6]),
      Buffer.from('101100', 'ascii'),
    ]);
    const safeRes = inspectElectronFusesBuffer(safeBuf);
    expect(safeRes.found).toBe(true);
    expect(safeRes.safeToPatchAsar).toBe(true);

    const blockedBuf = Buffer.concat([
      Buffer.from('HEADER'),
      sentinel,
      Buffer.from([1, 6]),
      Buffer.from('101110', 'ascii'),
    ]);
    const blockedRes = inspectElectronFusesBuffer(blockedBuf);
    expect(blockedRes.found).toBe(true);
    expect(blockedRes.safeToPatchAsar).toBe(false);
    expect(blockedRes.fuses.EnableEmbeddedAsarIntegrityValidation).toBe(true);
  });
});

describe('locator macOS Electron Framework & codesign detection', () => {
  it('targets Electron Framework binary and flags codesign on darwin', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skilldeck-mac-'));
    tempDirs.push(root);
    const contentsDir = path.join(root, 'Antigravity.app', 'Contents');
    const fwBin = path.join(
      contentsDir,
      'Frameworks',
      'Electron Framework.framework',
      'Versions',
      'A',
      'Electron Framework',
    );
    fs.mkdirSync(path.dirname(fwBin), { recursive: true });
    fs.mkdirSync(path.join(contentsDir, 'Resources'), { recursive: true });
    fs.mkdirSync(path.join(contentsDir, 'MacOS'), { recursive: true });
    fs.mkdirSync(path.join(contentsDir, '_CodeSignature'), { recursive: true });

    fs.writeFileSync(fwBin, 'MOCK_FW');
    fs.writeFileSync(path.join(contentsDir, 'MacOS', 'Antigravity'), 'MOCK_LAUNCHER');
    fs.writeFileSync(path.join(contentsDir, 'Resources', 'app.asar'), 'MOCK_ASAR');
    fs.writeFileSync(path.join(contentsDir, '_CodeSignature', 'CodeResources'), '<plist/>');

    const inst = locateAntigravity({ customAppDir: contentsDir, platform: 'darwin' });
    expect(inst?.fuseBinaryPath).toBe(fwBin);
    expect(inst?.hasMacCodeSignature).toBe(true);

    // Passing .app bundle root directly (without /Contents) also resolves cleanly
    const appBundleRoot = path.join(root, 'Antigravity.app');
    const instFromRoot = locateAntigravity({ customAppDir: appBundleRoot, platform: 'darwin' });
    expect(instFromRoot?.appDir).toBe(contentsDir);
    expect(instFromRoot?.fuseBinaryPath).toBe(fwBin);
  });

  it('matches Antigravity process in ps output while excluding CLI self/parent PIDs', () => {
    const psOut = [
      '101 /bin/zsh',
      '202 node /Users/dev/antigravity-skill-deck/packages/cli/dist/index.cjs install',
      '303 /Applications/Antigravity.app/Contents/MacOS/Antigravity',
    ].join('\n');

    // Excluding 303 leaves only CLI in path containing "antigravity" -> must NOT false-positive
    expect(hasAntigravityInPsOutput(psOut, new Set([202, 303]))).toBe(false);
    // Real Antigravity process (PID 303) detected cleanly
    expect(hasAntigravityInPsOutput(psOut, new Set([202, 101]))).toBe(true);
  });
});

describe('patcher surgical ASAR / --force safety / byte-exact uninstall', () => {
  it('preserves unpacked metadata, supports custom package.json main, prevents --force backup corruption, and restores byte-exact', async () => {
    const mock = await createMockAntigravityApp({
      includeUnpacked: true,
      mainEntry: 'dist/custom-main.js',
    });
    const originalSha = sha256File(mock.asarPath);

    // 1. Install
    const installRes = await installSkillDeck({
      customAppDir: mock.appDir,
      homeDir: mock.homeDir,
      runtimeSourceDir: mock.runtimeSrcDir,
      skipProcessCheck: true,
      unsafeSkipFuseCheck: true,
    });
    expect(installRes.ok).toBe(true);
    expect(installRes.manifest?.originalAsarSha256).toBe(originalSha);

    // Verify unpacked entry in header is still marked unpacked: true!
    asar.uncacheAll();
    const patchedHeader = asar.getRawHeader(mock.asarPath).header as unknown as {
      files: { native: { unpacked?: boolean; files: { 'addon.node': { unpacked?: boolean } } } };
    };
    expect(patchedHeader.files.native.unpacked).toBe(true);
    expect(patchedHeader.files.native.files['addon.node'].unpacked).toBe(true);

    // 2. Repeated install without --force hot-updates runtime only
    const repeatRes = await installSkillDeck({
      customAppDir: mock.appDir,
      homeDir: mock.homeDir,
      runtimeSourceDir: mock.runtimeSrcDir,
      skipProcessCheck: true,
      unsafeSkipFuseCheck: true,
    });
    expect(repeatRes.ok).toBe(true);
    expect(repeatRes.manifest?.originalAsarSha256).toBe(originalSha);

    // 3. Install WITH --force must NOT overwrite originalAsarSha256 with patched ASAR!
    const forceRes = await installSkillDeck({
      customAppDir: mock.appDir,
      homeDir: mock.homeDir,
      runtimeSourceDir: mock.runtimeSrcDir,
      skipProcessCheck: true,
      unsafeSkipFuseCheck: true,
      force: true,
    });
    expect(forceRes.ok).toBe(true);
    expect(forceRes.manifest?.originalAsarSha256).toBe(originalSha);
    expect(forceRes.manifest?.backupPath).toBe(installRes.manifest?.backupPath);

    // 4. Uninstall restores exact original SHA-256
    const uninstallRes = uninstallSkillDeck({
      customAppDir: mock.appDir,
      homeDir: mock.homeDir,
      skipProcessCheck: true,
      purgeConfig: true,
    });
    expect(uninstallRes.ok).toBe(true);
    expect(uninstallRes.restoredSha256).toBe(originalSha);
    expect(sha256File(mock.asarPath)).toBe(originalSha);
  });

  it('aborts if ASAR is already patched but install-manifest.json is missing', async () => {
    const mock = await createMockAntigravityApp();
    await installSkillDeck({
      customAppDir: mock.appDir,
      homeDir: mock.homeDir,
      runtimeSourceDir: mock.runtimeSrcDir,
      skipProcessCheck: true,
      unsafeSkipFuseCheck: true,
    });

    // Delete manifest to simulate orphaned patched state
    fs.unlinkSync(path.join(mock.homeDir, '.skilldeck', 'install-manifest.json'));

    const res = await installSkillDeck({
      customAppDir: mock.appDir,
      homeDir: mock.homeDir,
      runtimeSourceDir: mock.runtimeSrcDir,
      skipProcessCheck: true,
      unsafeSkipFuseCheck: true,
      force: true,
      locale: 'zh-CN',
    });
    expect(res.ok).toBe(false);
    expect(res.message).toContain('缺少原始备份清单');
  });

  it('detects when client auto-update overwrites app.asar', async () => {
    const mock = await createMockAntigravityApp();

    await installSkillDeck({
      customAppDir: mock.appDir,
      homeDir: mock.homeDir,
      runtimeSourceDir: mock.runtimeSrcDir,
      skipProcessCheck: true,
      unsafeSkipFuseCheck: true,
    });

    fs.writeFileSync(
      path.join(mock.srcDir, 'dist', 'main.js'),
      '"use strict";\nconsole.log("updated-v2.39");\n',
    );
    await asar.createPackage(mock.srcDir, mock.asarPath);

    const st = getPatchStatus({
      customAppDir: mock.appDir,
      homeDir: mock.homeDir,
      unsafeSkipFuseCheck: true,
    });
    expect(st.state).toBe('client-updated-needs-repair');
  });

  it('localizes fuseGuard, install, and uninstall output in both en and zh-CN', async () => {
    const enFuse = inspectElectronFusesFile(null, 'en');
    expect(enFuse.safeToPatchAsar).toBe(false);
    expect(enFuse.reason).toContain('fail-closed');

    const zhFuse = inspectElectronFusesFile(null, 'zh-CN');
    expect(zhFuse.reason).toContain('未找到可执行二进制');

    const mock = await createMockAntigravityApp();
    const installEn = await installSkillDeck({
      customAppDir: mock.appDir,
      homeDir: mock.homeDir,
      runtimeSourceDir: mock.runtimeSrcDir,
      skipProcessCheck: true,
      unsafeSkipFuseCheck: true,
      locale: 'en',
    });
    expect(installEn.ok).toBe(true);
    expect(installEn.message).toContain('SkillDeck installed!');

    const uninstallEn = uninstallSkillDeck({
      customAppDir: mock.appDir,
      homeDir: mock.homeDir,
      skipProcessCheck: true,
      purgeConfig: true,
      locale: 'en',
    });
    expect(uninstallEn.ok).toBe(true);
    expect(uninstallEn.message).toContain('SkillDeck uninstalled cleanly!');
  });
});

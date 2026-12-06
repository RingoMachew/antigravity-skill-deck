import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface AntigravityInstallation {
  platform: NodeJS.Platform;
  appDir: string;
  resourcesDir: string;
  asarPath: string;
  executablePath: string | null;
  fuseBinaryPath: string | null;
  hasMacCodeSignature: boolean;
  appVersion: string;
}

export function locateAntigravity(options: {
  customAppDir?: string;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  homeDir?: string;
} = {}): AntigravityInstallation | null {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? os.homedir();

  const candidates: string[] = [];
  if (options.customAppDir) {
    candidates.push(path.resolve(options.customAppDir));
  } else if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA ?? path.join(homeDir, 'AppData', 'Local');
    const programFiles = env.ProgramFiles ?? 'C:\\Program Files';
    candidates.push(
      path.join(localAppData, 'Programs', 'antigravity'),
      path.join(programFiles, 'Antigravity'),
    );
  } else if (platform === 'darwin') {
    candidates.push(
      '/Applications/Antigravity.app/Contents',
      path.join(homeDir, 'Applications', 'Antigravity.app', 'Contents'),
    );
  } else {
    candidates.push(
      '/opt/Antigravity',
      '/usr/lib/antigravity',
      path.join(homeDir, '.local', 'share', 'antigravity'),
    );
  }

  for (const candidate of candidates) {
    const resolved = probeInstallationDir(candidate, platform);
    if (resolved) return resolved;
  }
  return null;
}

function probeInstallationDir(
  dir: string,
  platform: NodeJS.Platform,
): AntigravityInstallation | null {
  const candidates: Array<{ appDir: string; resourcesDir: string }> = [
    { appDir: dir, resourcesDir: path.join(dir, 'resources') },
    { appDir: dir, resourcesDir: path.join(dir, 'Resources') },
    ...(platform === 'darwin'
      ? [{ appDir: path.join(dir, 'Contents'), resourcesDir: path.join(dir, 'Contents', 'Resources') }]
      : []),
    { appDir: path.dirname(dir), resourcesDir: dir },
  ];

  for (const { appDir, resourcesDir } of candidates) {
    const asarPath = path.join(resourcesDir, 'app.asar');
    if (!fs.existsSync(asarPath)) continue;

    const executablePath = findExecutable(appDir, platform);
    const fuseBinaryPath = findFuseBinary(appDir, platform, executablePath);
    const hasMacCodeSignature = platform === 'darwin' && detectMacCodeSignature(appDir);
    const appVersion = readAppVersion(appDir, resourcesDir);

    return {
      platform,
      appDir,
      resourcesDir,
      asarPath,
      executablePath,
      fuseBinaryPath,
      hasMacCodeSignature,
      appVersion,
    };
  }

  return null;
}

function findExecutable(appDir: string, platform: NodeJS.Platform): string | null {
  const names =
    platform === 'win32'
      ? ['Antigravity.exe']
      : platform === 'darwin'
        ? [path.join('MacOS', 'Antigravity')]
        : ['antigravity', 'Antigravity'];

  for (const name of names) {
    const full = path.join(appDir, name);
    if (fs.existsSync(full)) return full;
  }
  return null;
}

function findFuseBinary(
  appDir: string,
  platform: NodeJS.Platform,
  executablePath: string | null,
): string | null {
  if (platform === 'darwin') {
    const frameworkBin = path.join(
      appDir,
      'Frameworks',
      'Electron Framework.framework',
      'Versions',
      'A',
      'Electron Framework',
    );
    if (fs.existsSync(frameworkBin)) return frameworkBin;

    const currentFrameworkBin = path.join(
      appDir,
      'Frameworks',
      'Electron Framework.framework',
      'Electron Framework',
    );
    if (fs.existsSync(currentFrameworkBin)) return currentFrameworkBin;
  }
  return executablePath;
}

function detectMacCodeSignature(appDir: string): boolean {
  if (fs.existsSync(path.join(appDir, '_CodeSignature', 'CodeResources'))) {
    return true;
  }
  const infoPlist = path.join(appDir, 'Info.plist');
  if (fs.existsSync(infoPlist)) {
    try {
      const txt = fs.readFileSync(infoPlist, 'utf8');
      if (txt.includes('ElectronAsarIntegrity')) return true;
    } catch {
      return true;
    }
  }
  return false;
}

function readAppVersion(appDir: string, resourcesDir: string): string {
  for (const candidate of [path.join(appDir, 'version'), path.join(resourcesDir, 'version')]) {
    try {
      const txt = fs.readFileSync(candidate, 'utf8').trim();
      if (txt) return txt;
    } catch {
      // ignore
    }
  }
  return 'unknown';
}

/**
 * Parses `ps -eo pid=,comm=` output and checks whether an Antigravity process
 * is running while excluding the current CLI process and its parent shell.
 */
export function hasAntigravityInPsOutput(
  psOutput: string,
  excludedPids: ReadonlySet<number> = new Set([process.pid, process.ppid]),
): boolean {
  for (const rawLine of psOutput.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(/^(\d+)\s+(.+)$/);
    if (!match || !match[1] || !match[2]) continue;

    const pid = Number(match[1]);
    if (excludedPids.has(pid)) continue;

    const comm = match[2].trim();
    const baseName = comm.split('/').pop() ?? comm;
    if (/^antigravity(?:\s+helper(?:\s+\([^)]+\))?)?$/i.test(baseName)) {
      return true;
    }
  }
  return false;
}

export function isAntigravityProcessRunning(platform: NodeJS.Platform = process.platform): boolean {
  try {
    if (platform === 'win32') {
      const out = execFileSync(
        'tasklist',
        ['/FI', 'IMAGENAME eq Antigravity.exe', '/NH'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
      );
      return out.toLowerCase().includes('antigravity.exe');
    }

    const psOut = execFileSync('ps', ['-eo', 'pid=,comm='], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return hasAntigravityInPsOutput(psOut);
  } catch {
    return false;
  }
}

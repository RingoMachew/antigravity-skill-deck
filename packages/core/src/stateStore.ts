import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeConfig } from './configOps.js';
import { DEFAULT_CONFIG, type SkillDeckConfig } from './types.js';

export * from './configOps.js';

export const MAX_CONFIG_BYTES = 64 * 1024;

export function getDefaultConfigDir(homeDir = os.homedir()): string {
  return path.join(homeDir, '.skilldeck');
}

export function getDefaultConfigPath(homeDir = os.homedir()): string {
  return path.join(getDefaultConfigDir(homeDir), 'config.json');
}

export function readConfig(configPath = getDefaultConfigPath()): SkillDeckConfig {
  try {
    const stat = fs.statSync(configPath);
    if (!stat.isFile() || stat.size > MAX_CONFIG_BYTES) {
      return { ...DEFAULT_CONFIG };
    }
    const raw = fs.readFileSync(configPath, 'utf8');
    return normalizeConfig(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export function writeConfig(config: SkillDeckConfig, configPath = getDefaultConfigPath()): SkillDeckConfig {
  const normalized = normalizeConfig(config);
  const serialized = JSON.stringify(normalized, null, 2) + '\n';
  if (Buffer.byteLength(serialized, 'utf8') > MAX_CONFIG_BYTES) {
    throw new Error(`SkillDeck config exceeds max allowed size (${MAX_CONFIG_BYTES} bytes)`);
  }

  const dir = path.dirname(configPath);
  fs.mkdirSync(dir, { recursive: true });
  const suffix = crypto.randomBytes(6).toString('hex');
  const tmpPath = `${configPath}.${process.pid}.${suffix}.tmp`;

  try {
    fs.writeFileSync(tmpPath, serialized, 'utf8');
    renameWithRetry(tmpPath, configPath);
  } finally {
    if (fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup error
      }
    }
  }

  return normalized;
}

function renameWithRetry(src: string, dest: string): void {
  const maxAttempts = 4;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      fs.renameSync(src, dest);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if ((code === 'EPERM' || code === 'EBUSY') && attempt < maxAttempts) {
        // Brief synchronous backoff for transient AV/file locks on Windows
        const until = Date.now() + attempt * 15;
        while (Date.now() < until) {
          // spin briefly
        }
        continue;
      }
      throw err;
    }
  }
}

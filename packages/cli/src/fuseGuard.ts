import fs from 'node:fs';
import { createTranslator } from '@skilldeck/core';

const ELECTRON_FUSE_SENTINEL = Buffer.from('dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX', 'ascii');
const EXPECTED_WIRE_VERSION = 1;

const FUSE_NAMES = [
  'RunAsNode',
  'EnableCookieEncryption',
  'EnableNodeOptionsEnvironmentVariable',
  'EnableNodeCliInspectArguments',
  'EnableEmbeddedAsarIntegrityValidation',
  'OnlyLoadAppFromAsar',
  'LoadBrowserProcessSpecificV8Snapshot',
  'GrantFileProtocolExtraPrivileges',
] as const;

export interface FuseAuditResult {
  found: boolean;
  wireVersion?: number;
  fuses: Record<string, boolean>;
  safeToPatchAsar: boolean;
  reason: string;
}

/**
 * Inspects an Electron executable / framework binary buffer for Electron Fuses.
 * Strictly FAIL-CLOSED: unknown binaries, missing sentinel, unsupported wireVersion,
 * or EnableEmbeddedAsarIntegrityValidation !== false all return safeToPatchAsar: false.
 */
export function inspectElectronFusesBuffer(buf: Buffer, locale?: string): FuseAuditResult {
  const t = createTranslator(locale);
  const idx = buf.indexOf(ELECTRON_FUSE_SENTINEL);
  if (idx === -1) {
    return {
      found: false,
      fuses: {},
      safeToPatchAsar: false,
      reason: t('fuse.missingSentinel'),
    };
  }

  const start = idx + ELECTRON_FUSE_SENTINEL.length;
  const wireVersion = buf[start];
  const count = buf[start + 1] ?? 0;

  if (wireVersion !== EXPECTED_WIRE_VERSION) {
    return {
      found: true,
      wireVersion,
      fuses: {},
      safeToPatchAsar: false,
      reason: t('fuse.unsupportedWireVersion', {
        actual: String(wireVersion),
        expected: EXPECTED_WIRE_VERSION,
      }),
    };
  }

  const fuses: Record<string, boolean> = {};
  for (let i = 0; i < count; i += 1) {
    const ch = String.fromCharCode(buf[start + 2 + i] ?? 0);
    const name = FUSE_NAMES[i] ?? `UnknownFuse_${i}`;
    if (ch === '1') fuses[name] = true;
    else if (ch === '0') fuses[name] = false;
  }

  if (fuses.EnableEmbeddedAsarIntegrityValidation === true) {
    return {
      found: true,
      wireVersion,
      fuses,
      safeToPatchAsar: false,
      reason: t('fuse.integrityEnabled'),
    };
  }

  if (fuses.EnableEmbeddedAsarIntegrityValidation !== false) {
    return {
      found: true,
      wireVersion,
      fuses,
      safeToPatchAsar: false,
      reason: t('fuse.integrityUnknown'),
    };
  }

  return {
    found: true,
    wireVersion,
    fuses,
    safeToPatchAsar: true,
    reason: t('fuse.safe'),
  };
}

export function inspectElectronFusesFile(
  executablePath: string | null,
  locale?: string,
): FuseAuditResult {
  const t = createTranslator(locale);
  if (!executablePath || !fs.existsSync(executablePath)) {
    return {
      found: false,
      fuses: {},
      safeToPatchAsar: false,
      reason: t('fuse.missingExecutable'),
    };
  }
  const buf = fs.readFileSync(executablePath);
  return inspectElectronFusesBuffer(buf, locale);
}

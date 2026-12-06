import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import asar from '@electron/asar';

const INTEGRITY_ALGORITHM = 'SHA256';
const INTEGRITY_BLOCK_SIZE = 4 * 1024 * 1024;
const UINT32_MAX = 0xffffffff;

interface AsarIntegrity {
  algorithm: string;
  hash: string;
  blockSize: number;
  blocks: string[];
}

export interface AsarFileEntry {
  size?: number;
  offset?: string;
  unpacked?: boolean;
  executable?: boolean;
  link?: string;
  integrity?: AsarIntegrity;
  files?: Record<string, AsarFileEntry>;
}

export interface AsarEntryTargets {
  mainRelPath: string;
  preloadRelPath: string;
}

/**
 * Encodes a single uint32 in Chromium Pickle format (8 bytes total).
 */
export function encodePickleUInt32(value: number): Buffer {
  const buf = Buffer.alloc(8);
  buf.writeUInt32LE(4, 0);
  buf.writeUInt32LE(value >>> 0, 4);
  return buf;
}

/**
 * Encodes a UTF-8 string in Chromium Pickle format (4-byte payload size + 4-byte length + aligned bytes).
 */
export function encodePickleString(value: string): Buffer {
  const strBuf = Buffer.from(value, 'utf8');
  const alignedLen = (strBuf.length + 3) & ~3;
  const payloadSize = 4 + alignedLen;
  const out = Buffer.alloc(4 + payloadSize);
  out.writeUInt32LE(payloadSize, 0);
  out.writeInt32LE(strBuf.length, 4);
  strBuf.copy(out, 8);
  return out;
}

/**
 * Computes Chromium/ASAR 4MB-block SHA-256 integrity metadata for a Buffer.
 */
export function computeAsarIntegrity(buf: Buffer): AsarIntegrity {
  const fileHash = crypto.createHash(INTEGRITY_ALGORITHM).update(buf).digest('hex');
  const blocks: string[] = [];
  if (buf.length === 0) {
    blocks.push(crypto.createHash(INTEGRITY_ALGORITHM).update(Buffer.alloc(0)).digest('hex'));
  } else {
    for (let offset = 0; offset < buf.length; offset += INTEGRITY_BLOCK_SIZE) {
      const slice = buf.subarray(offset, Math.min(offset + INTEGRITY_BLOCK_SIZE, buf.length));
      blocks.push(crypto.createHash(INTEGRITY_ALGORITHM).update(slice).digest('hex'));
    }
  }
  return {
    algorithm: INTEGRITY_ALGORITHM,
    hash: fileHash,
    blockSize: INTEGRITY_BLOCK_SIZE,
    blocks,
  };
}

/**
 * Dynamically resolves the ASAR's main entrypoint (via package.json `main`) and preload script.
 */
export function resolveAsarEntryTargets(asarPath: string): AsarEntryTargets | null {
  try {
    asar.uncacheAll();
    const raw = asar.getRawHeader(asarPath);
    const root = raw.header as AsarFileEntry;

    let mainRelPath = 'dist/main.js';
    if (hasPackedFile(root, 'package.json')) {
      const pkgText = asar.extractFile(asarPath, 'package.json').toString('utf8');
      const pkg = JSON.parse(pkgText) as { main?: string };
      if (typeof pkg.main === 'string' && pkg.main.trim()) {
        mainRelPath = normalizeAsarRelPath(pkg.main);
      }
    }

    if (!hasPackedFile(root, mainRelPath)) {
      return null;
    }

    const mainDir = path.posix.dirname(mainRelPath);
    const preloadCandidates = [
      mainDir === '.' ? 'preload.js' : `${mainDir}/preload.js`,
      'dist/preload.js',
      mainDir === '.' ? 'preload.cjs' : `${mainDir}/preload.cjs`,
      'dist/preload.cjs',
    ];

    let preloadRelPath: string | null = null;
    for (const candidate of preloadCandidates) {
      if (hasPackedFile(root, candidate)) {
        preloadRelPath = candidate;
        break;
      }
    }

    if (!preloadRelPath) {
      return null;
    }

    return { mainRelPath, preloadRelPath };
  } catch {
    return null;
  }
}

/**
 * Checks whether a JS module looks like CommonJS (compatible with our require()-based shim)
 * rather than pure ESM.
 */
export function isCommonJsCompatibleSource(source: string): boolean {
  const hasCjs =
    /\bmodule\.exports\b|\bexports\b|\brequire\s*\(/.test(source) ||
    /Object\.defineProperty\s*\(\s*exports/.test(source);
  if (hasCjs) return true;

  const hasEsmSyntax =
    /(?:^|\n)\s*import\s+[\s\S]*?\bfrom\s+['"]/.test(source) ||
    /(?:^|\n)\s*export\s+(?:default|const|let|var|function|class|\{)/.test(source);
  return !hasEsmSyntax;
}

/**
 * Surgically rebuilds an ASAR archive in `destAsarPath` from `sourceAsarPath`, replacing ONLY
 * the specified packed file paths while preserving 100% of `unpacked: true` entries, `executable`
 * flags, `link` symlinks, and original file bytes & integrity hashes for untouched files.
 */
export function patchAsarSurgical(
  sourceAsarPath: string,
  destAsarPath: string,
  replacements: Map<string, Buffer>,
): void {
  asar.uncacheAll();
  const raw = asar.getRawHeader(sourceAsarPath);
  const clonedHeader = JSON.parse(JSON.stringify(raw.header)) as AsarFileEntry;
  const payloadBaseOffset = 8n + BigInt(raw.headerSize);

  interface PackedItem {
    relPath: string;
    node: AsarFileEntry;
    origOffset: bigint;
    origSize: number;
  }

  const packedItems: PackedItem[] = [];
  const walk = (dirNode: AsarFileEntry, prefix: string) => {
    if (!dirNode.files) return;
    for (const [name, entry] of Object.entries(dirNode.files)) {
      const rel = prefix ? `${prefix}/${name}` : name;
      if (entry.files) {
        walk(entry, rel);
        continue;
      }
      if (entry.link !== undefined) {
        continue;
      }
      if (entry.unpacked) {
        if (replacements.has(rel)) {
          throw new Error(`Cannot surgically replace unpacked ASAR entry: ${rel}`);
        }
        continue;
      }
      packedItems.push({
        relPath: rel,
        node: entry,
        origOffset: BigInt(entry.offset ?? '0'),
        origSize: entry.size ?? 0,
      });
    }
  };
  walk(clonedHeader, '');

  for (const targetRel of replacements.keys()) {
    if (!packedItems.some((item) => item.relPath === targetRel)) {
      throw new Error(`Target entry not found in ASAR packed files: ${targetRel}`);
    }
  }

  // Sort by original offset so we stream sequentially from sourceAsarPath
  packedItems.sort((a, b) => (a.origOffset < b.origOffset ? -1 : a.origOffset > b.origOffset ? 1 : 0));

  let nextOffset = 0n;
  for (const item of packedItems) {
    const replacement = replacements.get(item.relPath);
    if (replacement) {
      if (replacement.length > UINT32_MAX) {
        throw new Error(`Replacement file too large for ASAR: ${item.relPath}`);
      }
      item.node.size = replacement.length;
      item.node.offset = nextOffset.toString();
      item.node.integrity = computeAsarIntegrity(replacement);
      nextOffset += BigInt(replacement.length);
    } else {
      item.node.offset = nextOffset.toString();
      nextOffset += BigInt(item.origSize);
    }
  }

  const headerPickle = encodePickleString(JSON.stringify(clonedHeader));
  const sizePickle = encodePickleUInt32(headerPickle.length);

  fs.mkdirSync(path.dirname(destAsarPath), { recursive: true });
  const srcFd = fs.openSync(sourceAsarPath, 'r');
  const destFd = fs.openSync(destAsarPath, 'w');
  const copyChunk = Buffer.allocUnsafe(1024 * 1024);

  try {
    writeAllSync(destFd, sizePickle);
    writeAllSync(destFd, headerPickle);

    for (const item of packedItems) {
      const replacement = replacements.get(item.relPath);
      if (replacement) {
        writeAllSync(destFd, replacement);
        continue;
      }
      if (item.origSize <= 0) continue;

      let remaining = item.origSize;
      let readPos = Number(payloadBaseOffset + item.origOffset);
      while (remaining > 0) {
        const toRead = Math.min(remaining, copyChunk.length);
        const bytesRead = fs.readSync(srcFd, copyChunk, 0, toRead, readPos);
        if (bytesRead <= 0) {
          throw new Error(`Unexpected EOF while copying packed ASAR entry: ${item.relPath}`);
        }
        writeAllSync(destFd, copyChunk.subarray(0, bytesRead));
        remaining -= bytesRead;
        readPos += bytesRead;
      }
    }
    fs.fsyncSync(destFd);
  } finally {
    fs.closeSync(srcFd);
    fs.closeSync(destFd);
  }
}

function writeAllSync(fd: number, buf: Buffer): void {
  let offset = 0;
  while (offset < buf.length) {
    const written = fs.writeSync(fd, buf, offset, buf.length - offset);
    if (written <= 0) {
      throw new Error('Failed to write bytes to ASAR output');
    }
    offset += written;
  }
}

function normalizeAsarRelPath(rawPath: string): string {
  return rawPath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

function hasPackedFile(root: AsarFileEntry, relPath: string): boolean {
  const parts = normalizeAsarRelPath(relPath).split('/').filter(Boolean);
  let cur: AsarFileEntry | undefined = root;
  for (const part of parts) {
    if (!cur?.files || !Object.hasOwn(cur.files, part)) {
      return false;
    }
    cur = cur.files[part];
  }
  return Boolean(cur && !cur.files && cur.link === undefined && !cur.unpacked);
}

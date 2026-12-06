import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeLocaleTag, type LocalePack, type MessageCatalog } from './i18n/index.js';
import { zhCNLocale } from './i18n/locales/zh-CN.js';

const MAX_LOCALE_FILES = 20;
const MAX_LOCALE_FILE_BYTES = 64 * 1024;
const BCP47_CODE_REGEX = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ALLOWED_MESSAGE_KEYS = new Set<string>(Object.keys(zhCNLocale.messages));

export function getDefaultLocalesDir(homeDir = os.homedir()): string {
  return path.join(homeDir, '.skilldeck', 'locales');
}

/**
 * Safely loads custom external locale JSON packs from `~/.skilldeck/locales/*.json`.
 * Strictly enforces: max 20 files, <= 64KB per file, valid BCP-47 meta.code,
 * whitelisted MessageCatalog string-only keys, and prototype-pollution filtering.
 * Malformed files are silently skipped so they never break SkillDeck.
 */
export function loadExternalLocales(localesDir = getDefaultLocalesDir()): LocalePack[] {
  let entries: fs.Dirent[];
  try {
    const stat = fs.statSync(localesDir);
    if (!stat.isDirectory()) return [];
    entries = fs.readdirSync(localesDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const packs: LocalePack[] = [];
  let processed = 0;

  for (const entry of entries) {
    if (processed >= MAX_LOCALE_FILES) break;
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
    processed += 1;

    const fullPath = path.join(localesDir, entry.name);
    try {
      const fStat = fs.statSync(fullPath);
      if (!fStat.isFile() || fStat.size > MAX_LOCALE_FILE_BYTES) continue;

      const raw = fs.readFileSync(fullPath, 'utf8').replace(/^\uFEFF/, '');
      const parsed = JSON.parse(raw) as unknown;
      const validated = validateExternalLocalePack(parsed);
      if (validated) {
        packs.push(validated);
      }
    } catch {
      // Silently skip malformed external locale file
    }
  }

  return packs;
}

function validateExternalLocalePack(raw: unknown): LocalePack | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!obj.meta || typeof obj.meta !== 'object' || Array.isArray(obj.meta)) return null;
  if (!obj.messages || typeof obj.messages !== 'object' || Array.isArray(obj.messages)) return null;

  const metaObj = obj.meta as Record<string, unknown>;
  if (typeof metaObj.code !== 'string') return null;
  const trimmedCode = metaObj.code.trim();
  if (!BCP47_CODE_REGEX.test(trimmedCode) || trimmedCode.toLowerCase() === 'auto') {
    return null;
  }

  const code = normalizeLocaleTag(trimmedCode);
  const nativeName =
    typeof metaObj.nativeName === 'string' && metaObj.nativeName.trim()
      ? metaObj.nativeName.trim().slice(0, 64)
      : code;
  const shortLabel =
    typeof metaObj.shortLabel === 'string' && metaObj.shortLabel.trim()
      ? metaObj.shortLabel.trim().slice(0, 12)
      : code.toUpperCase().slice(0, 4);
  const fallback =
    typeof metaObj.fallback === 'string' && BCP47_CODE_REGEX.test(metaObj.fallback.trim())
      ? normalizeLocaleTag(metaObj.fallback.trim())
      : undefined;

  const cleanMessages: Partial<MessageCatalog> = Object.create(null);
  let validCount = 0;

  for (const [k, v] of Object.entries(obj.messages as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    if (!ALLOWED_MESSAGE_KEYS.has(k)) continue;
    if (typeof v !== 'string') continue;
    (cleanMessages as Record<string, string>)[k] = v;
    validCount += 1;
  }

  if (validCount === 0) return null;

  return {
    meta: { code, nativeName, shortLabel, ...(fallback ? { fallback } : {}) },
    messages: cleanMessages,
  };
}

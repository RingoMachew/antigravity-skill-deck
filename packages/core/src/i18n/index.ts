import { enLocale } from './locales/en.js';
import { zhCNLocale } from './locales/zh-CN.js';
import type {
  LocaleMeta,
  LocalePack,
  MessageCatalog,
  MessageKey,
  Translator,
} from './types.js';

export * from './types.js';
export { enLocale } from './locales/en.js';
export { zhCNLocale } from './locales/zh-CN.js';

export const DEFAULT_LOCALE = 'zh-CN';
export const FALLBACK_LOCALE = 'en';

interface RegisteredLocaleEntry {
  meta: LocaleMeta;
  messages: Partial<MessageCatalog>;
  builtIn: boolean;
}

const registry = new Map<string, RegisteredLocaleEntry>();

function registerBuiltinLocales(): void {
  registry.set('zh-CN', { meta: zhCNLocale.meta, messages: zhCNLocale.messages, builtIn: true });
  registry.set('en', { meta: enLocale.meta, messages: enLocale.messages, builtIn: true });
}
registerBuiltinLocales();

/**
 * Normalizes a BCP-47 locale tag (e.g. "zh_cn.UTF-8" -> "zh-CN", "en-us" -> "en-US").
 */
export function normalizeLocaleTag(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = raw.trim().split('.')[0]?.split('@')[0]?.replace(/_/g, '-') ?? '';
  if (!cleaned) return '';
  if (cleaned.toLowerCase() === 'auto') return 'auto';

  const parts = cleaned.split('-').filter(Boolean);
  if (parts.length === 0) return '';
  const lang = parts[0]!.toLowerCase();
  if (parts.length === 1) return lang;

  const rest = parts.slice(1).map((seg) => {
    if (seg.length === 2) return seg.toUpperCase();
    if (seg.length === 4) return seg.charAt(0).toUpperCase() + seg.slice(1).toLowerCase();
    return seg;
  });
  return [lang, ...rest].join('-');
}

/**
 * Registers or merges a locale pack into the runtime registry.
 */
export function registerLocale(pack: LocalePack): void {
  const code = normalizeLocaleTag(pack.meta.code);
  if (!code || code === 'auto') return;

  const existing = registry.get(code);
  if (existing) {
    registry.set(code, {
      meta: { ...existing.meta, ...pack.meta, code },
      messages: { ...existing.messages, ...pack.messages },
      builtIn: existing.builtIn,
    });
    return;
  }

  registry.set(code, {
    meta: {
      code,
      nativeName: pack.meta.nativeName || code,
      shortLabel: pack.meta.shortLabel || code.toUpperCase().slice(0, 4),
      fallback: pack.meta.fallback ? normalizeLocaleTag(pack.meta.fallback) : undefined,
    },
    messages: { ...pack.messages },
    builtIn: false,
  });
}

/**
 * Removes all non-builtin custom locales (primarily for test isolation).
 */
export function unregisterCustomLocales(): void {
  for (const [code, entry] of Array.from(registry.entries())) {
    if (!entry.builtIn) {
      registry.delete(code);
    }
  }
}

export function listLocales(): LocaleMeta[] {
  return Array.from(registry.values()).map((entry) => entry.meta);
}

/**
 * Resolves a requested locale preference ("auto" or BCP-47 tag) to a registered locale code.
 * Mapping rules: exact match -> base language match -> zh* -> zh-CN -> en.
 */
export function resolveLocale(preference?: string | null, systemLocale?: string | null): string {
  const prefNorm = normalizeLocaleTag(preference);
  const candidate = prefNorm && prefNorm !== 'auto' ? prefNorm : normalizeLocaleTag(systemLocale);

  if (candidate) {
    const exact = findRegisteredExact(candidate);
    if (exact) return exact;

    const baseLang = candidate.split('-')[0]?.toLowerCase() ?? '';
    if (baseLang === 'zh') {
      return 'zh-CN';
    }
    const baseMatch = findRegisteredExact(baseLang);
    if (baseMatch) return baseMatch;

    // Prefix match for region variants of custom registered locales (e.g. ja-JP -> ja)
    for (const code of registry.keys()) {
      if (code.toLowerCase().startsWith(`${baseLang}-`)) {
        return code;
      }
    }
  }

  return FALLBACK_LOCALE;
}

function findRegisteredExact(tag: string): string | null {
  const target = tag.toLowerCase();
  for (const code of registry.keys()) {
    if (code.toLowerCase() === target) {
      return code;
    }
  }
  return null;
}

/**
 * Creates a translator function for the resolved locale with BCP-47 fallback chain:
 * `locale -> meta.fallback -> baseLang -> en -> key` and `{param}` interpolation.
 */
export function createTranslator(locale?: string | null): Translator {
  const resolved = resolveLocale(locale);
  const chain = buildFallbackChain(resolved);

  return (key: MessageKey, params?: Record<string, string | number>): string => {
    let template: string | undefined;
    for (const code of chain) {
      const entry = registry.get(code);
      const val = entry?.messages[key];
      if (typeof val === 'string') {
        template = val;
        break;
      }
    }

    if (template === undefined) {
      return key;
    }

    if (!params) {
      return template;
    }

    return template.replace(/\{([A-Za-z0-9_]+)\}/g, (full, name: string) => {
      return Object.hasOwn(params, name) ? String(params[name]) : full;
    });
  };
}

function buildFallbackChain(startCode: string): string[] {
  const chain: string[] = [];
  const seen = new Set<string>();

  const push = (raw?: string) => {
    if (!raw) return;
    const exact = findRegisteredExact(raw);
    if (exact && !seen.has(exact)) {
      seen.add(exact);
      chain.push(exact);
    }
  };

  push(startCode);
  const entry = registry.get(startCode);
  if (entry?.meta.fallback) {
    push(entry.meta.fallback);
  }
  const baseLang = startCode.split('-')[0]?.toLowerCase();
  if (baseLang === 'zh') {
    push('zh-CN');
  } else if (baseLang) {
    push(baseLang);
  }
  push(FALLBACK_LOCALE);
  return chain;
}

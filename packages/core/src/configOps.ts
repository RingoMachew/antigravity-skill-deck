import { normalizeLocaleTag } from './i18n/index.js';
import {
  DEFAULT_CONFIG,
  type CategoryId,
  type PrimaryCategoryId,
  type SkillDeckConfig,
  type SkillUsageEntry,
} from './types.js';

const VALID_TABS = new Set<CategoryId>(['my-skills', 'builtin', 'plugins', 'all']);
const VALID_PRIMARY = new Set<PrimaryCategoryId>(['my-skills', 'builtin', 'plugins']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_ARRAY_ENTRIES = 200;
const MAX_OVERRIDE_ENTRIES = 500;
const MAX_USAGE_ENTRIES = 200;
const RECENT_USAGE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_WORKSPACE_PATH_LEN = 1024;
const MIN_QUICK_BAR_ITEMS = 1;
const MAX_QUICK_BAR_ITEMS = 12;
const ABSOLUTE_PATH_REGEX = /^(?:[A-Za-z]:[/\\]|\\\\|\/)/;
const BCP47_LOCALE_REGEX = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}$/;

function normalizeConfigLocale(raw: unknown): string {
  if (typeof raw !== 'string') return 'auto';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'auto') return 'auto';
  const normalized = normalizeLocaleTag(trimmed);
  if (!normalized || !BCP47_LOCALE_REGEX.test(normalized)) return 'auto';
  return normalized;
}

export function normalizeConfig(raw: unknown): SkillDeckConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_CONFIG };
  }
  const obj = raw as Record<string, unknown>;

  const locale = normalizeConfigLocale(obj.locale);
  const lastTab: CategoryId =
    typeof obj.lastTab === 'string' && VALID_TABS.has(obj.lastTab as CategoryId)
      ? (obj.lastTab as CategoryId)
      : 'my-skills';

  const pinned = toUniqueStringArray(obj.pinned, MAX_ARRAY_ENTRIES);
  const hiddenPluginSources = toUniqueStringArray(obj.hiddenPluginSources, MAX_ARRAY_ENTRIES);
  const collapsedPluginSources = toUniqueStringArray(obj.collapsedPluginSources, MAX_ARRAY_ENTRIES);
  const extraWorkspaceDirs = toUniqueAbsolutePaths(obj.extraWorkspaceDirs, 50);

  const categoryOverrides: Record<string, PrimaryCategoryId> = {};
  if (obj.categoryOverrides && typeof obj.categoryOverrides === 'object' && !Array.isArray(obj.categoryOverrides)) {
    let count = 0;
    for (const [key, val] of Object.entries(obj.categoryOverrides as Record<string, unknown>)) {
      if (count >= MAX_OVERRIDE_ENTRIES) break;
      if (FORBIDDEN_KEYS.has(key) || !key.trim()) continue;
      if (typeof val === 'string' && VALID_PRIMARY.has(val as PrimaryCategoryId)) {
        categoryOverrides[key] = val as PrimaryCategoryId;
        count += 1;
      }
    }
  }

  const usageStats = normalizeUsageStats(obj.usageStats);
  const quickBarCollapsed = typeof obj.quickBarCollapsed === 'boolean' ? obj.quickBarCollapsed : false;
  const quickBarMaxItems = normalizeQuickBarMaxItems(obj.quickBarMaxItems);

  return {
    version: 1,
    locale,
    lastTab,
    pinned,
    hiddenPluginSources,
    collapsedPluginSources,
    categoryOverrides,
    extraWorkspaceDirs,
    usageStats,
    quickBarCollapsed,
    quickBarMaxItems,
  };
}

export function setLocaleInConfig(config: SkillDeckConfig, locale: string): SkillDeckConfig {
  const normalized = normalizeConfigLocale(locale);
  if (config.locale === normalized) return config;
  return { ...config, locale: normalized };
}

export function recordSkillUsageInConfig(
  config: SkillDeckConfig,
  command: string,
  now: number = Date.now(),
): SkillDeckConfig {
  const clean = command.trim();
  if (!clean || FORBIDDEN_KEYS.has(clean)) return config;

  const prev = Object.hasOwn(config.usageStats, clean) ? config.usageStats[clean] : undefined;
  const nextEntry: SkillUsageEntry = {
    count: (prev?.count ?? 0) + 1,
    lastUsedAt: Number.isFinite(now) ? Math.floor(now) : Date.now(),
  };

  const nextStats: Record<string, SkillUsageEntry> = {
    ...config.usageStats,
    [clean]: nextEntry,
  };

  return {
    ...config,
    usageStats: pruneUsageStats(nextStats, nextEntry.lastUsedAt),
  };
}

export function toggleQuickBarCollapsedInConfig(config: SkillDeckConfig): SkillDeckConfig {
  return {
    ...config,
    quickBarCollapsed: !config.quickBarCollapsed,
  };
}

export function togglePinInConfig(config: SkillDeckConfig, command: string): SkillDeckConfig {
  const exists = config.pinned.includes(command);
  const pinned = exists
    ? config.pinned.filter((c) => c !== command)
    : [command, ...config.pinned];
  return { ...config, pinned };
}

export function setLastTabInConfig(config: SkillDeckConfig, tab: CategoryId): SkillDeckConfig {
  if (config.lastTab === tab) return config;
  return { ...config, lastTab: tab };
}

export function toggleCollapsedPluginInConfig(
  config: SkillDeckConfig,
  pluginId: string,
): SkillDeckConfig {
  const exists = config.collapsedPluginSources.includes(pluginId);
  const collapsedPluginSources = exists
    ? config.collapsedPluginSources.filter((id) => id !== pluginId)
    : [...config.collapsedPluginSources, pluginId];
  return { ...config, collapsedPluginSources };
}

export function toggleHiddenPluginInConfig(
  config: SkillDeckConfig,
  pluginId: string,
): SkillDeckConfig {
  const exists = config.hiddenPluginSources.includes(pluginId);
  const hiddenPluginSources = exists
    ? config.hiddenPluginSources.filter((id) => id !== pluginId)
    : [...config.hiddenPluginSources, pluginId];
  return { ...config, hiddenPluginSources };
}

function normalizeQuickBarMaxItems(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_CONFIG.quickBarMaxItems;
  }
  const intVal = Math.floor(raw);
  return Math.min(MAX_QUICK_BAR_ITEMS, Math.max(MIN_QUICK_BAR_ITEMS, intVal));
}

function normalizeUsageStats(raw: unknown): Record<string, SkillUsageEntry> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const out: Record<string, SkillUsageEntry> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key) || !key.trim()) continue;
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const entry = val as Record<string, unknown>;
    if (
      typeof entry.count === 'number' &&
      Number.isFinite(entry.count) &&
      entry.count >= 1
    ) {
      const lastUsedAt =
        typeof entry.lastUsedAt === 'number' && Number.isFinite(entry.lastUsedAt) && entry.lastUsedAt >= 0
          ? Math.floor(entry.lastUsedAt)
          : 0;
      out[key.trim()] = {
        count: Math.min(1_000_000, Math.floor(entry.count)),
        lastUsedAt,
      };
    }
  }
  return pruneUsageStats(out);
}

function pruneUsageStats(
  stats: Record<string, SkillUsageEntry>,
  now: number = Date.now(),
): Record<string, SkillUsageEntry> {
  const entries = Object.entries(stats);
  if (entries.length <= MAX_USAGE_ENTRIES) {
    return stats;
  }
  const activityScore = (entry: SkillUsageEntry) =>
    entry.count * 10 + (now - entry.lastUsedAt <= RECENT_USAGE_WINDOW_MS ? 15 : 0);

  entries.sort(
    (a, b) => activityScore(b[1]) - activityScore(a[1]) || b[1].lastUsedAt - a[1].lastUsedAt,
  );
  const pruned: Record<string, SkillUsageEntry> = {};
  for (const [key, val] of entries.slice(0, MAX_USAGE_ENTRIES)) {
    pruned[key] = val;
  }
  return pruned;
}

function toUniqueAbsolutePaths(value: unknown, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of value) {
    if (out.length >= maxLen) break;
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (
      trimmed &&
      trimmed.length <= MAX_WORKSPACE_PATH_LEN &&
      ABSOLUTE_PATH_REGEX.test(trimmed) &&
      !seen.has(trimmed)
    ) {
      seen.add(trimmed);
      out.push(trimmed);
    }
  }
  return out;
}

function toUniqueStringArray(value: unknown, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of value) {
    if (out.length >= maxLen) break;
    if (typeof entry === 'string' && entry.trim() && !seen.has(entry)) {
      seen.add(entry);
      out.push(entry);
    }
  }
  return out;
}

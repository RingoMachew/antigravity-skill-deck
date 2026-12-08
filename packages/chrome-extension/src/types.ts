import type { CategoryId, SkillDeckConfig, SkillItem } from '@skilldeck/core';

export type StoredSkillCategory = Exclude<CategoryId, 'all'>;

export interface PromptSkillRecord {
  id: string;
  /** Slash trigger name without leading '/' (e.g. 'code-review') */
  command: string;
  /** Display title */
  name: string;
  /** Short one-line summary shown in SkillPopup */
  description: string;
  /** Markdown prompt/skill body (frontmatter stripped; may be empty for URL-only Gems) */
  body: string;
  /** Optional Gemini Web Gem URL (e.g. https://gemini.google.com/gem/<id>) */
  gemUrl?: string;
  category: StoredSkillCategory;
  sourceLabel: string;
  isStarter?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ExtensionStoreData {
  version: 1;
  initialized: boolean;
  skills: PromptSkillRecord[];
  config: SkillDeckConfig;
}

export function sanitizeCommandName(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^\/+/, '')
    .replace(/\s+/g, '-')
    .replace(/[^A-Za-z0-9_\u4e00-\u9fff.-]/g, '')
    .slice(0, 64);
  return cleaned || 'untitled-skill';
}

export function toSkillItem(record: PromptSkillRecord): SkillItem {
  const sourceKind =
    record.category === 'builtin'
      ? 'builtin-skill'
      : record.category === 'plugins'
        ? 'plugin-skill'
        : 'user-global';

  const iconKind =
    record.gemUrl
      ? 'plugin'
      : record.category === 'builtin'
        ? 'builtin'
        : record.category === 'plugins'
          ? 'plugin'
          : 'user';

  return {
    id: record.id,
    command: record.command,
    insertPrefix: '/',
    name: record.name || record.command,
    description:
      record.description ||
      (record.gemUrl ? `Gemini Gem · ${record.name || record.command}` : record.body.slice(0, 80)),
    category: record.category,
    sourceKind,
    sourceLabel: record.sourceLabel || (record.gemUrl ? 'Gemini Gems' : 'Custom'),
    pluginId: record.category === 'plugins' ? (record.sourceLabel || 'imported') : undefined,
    iconKind,
  };
}

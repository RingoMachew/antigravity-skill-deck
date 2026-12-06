import type { LocalePack, MessageKey } from './i18n/types.js';

export type PrimaryCategoryId = 'my-skills' | 'builtin' | 'plugins';
export type CategoryId = PrimaryCategoryId | 'all';

export type SkillSourceKind =
  | 'workspace'
  | 'user-global'
  | 'builtin-command'
  | 'builtin-skill'
  | 'plugin-skill'
  | 'mcp-server';

export type SkillIconKind = 'workspace' | 'user' | 'builtin' | 'plugin' | 'mcp';

export interface SkillItem {
  /** Unique identifier for persistence and keys */
  id: string;
  /** Command/mention identifier without leading prefix, e.g. "code-review" or "canva_canva" */
  command: string;
  /** Prefix inserted into composer: '/' for skills/commands, '@' for MCP servers */
  insertPrefix?: '/' | '@';
  /** Human-friendly display title */
  name: string;
  /** Concise single-line description */
  description: string;
  /** Optional i18n key for built-in/fallback descriptions (allows instant UI re-translation) */
  descriptionKey?: MessageKey;
  /** Optional interpolation params for descriptionKey */
  descriptionParams?: Record<string, string | number>;
  /** Raw discovery source */
  sourceKind: SkillSourceKind;
  /** Resolved primary category (after custom overrides) */
  category: PrimaryCategoryId;
  /** Human-readable group/source label */
  sourceLabel: string;
  /** Optional i18n key for built-in/default source labels */
  sourceLabelKey?: MessageKey;
  /** Plugin or MCP source identifier for secondary grouping */
  pluginId?: string;
  /** Plugin or MCP display name */
  pluginDisplayName?: string;
  /** Absolute file path if discovered from disk */
  filePath?: string;
  /** Whether SKILL.md declared disable-slash-command: true */
  disableSlashCommand?: boolean;
  /** Icon token for rendering */
  iconKind: SkillIconKind;
}

export interface SkillGroup {
  id: string;
  label: string;
  category: PrimaryCategoryId;
  pluginId?: string;
  collapsible?: boolean;
  items: SkillItem[];
}

export interface HiddenPluginSource {
  pluginId: string;
  label: string;
  count: number;
}

export interface SearchViewResult {
  activeTab: CategoryId;
  query: string;
  primaryGroups: SkillGroup[];
  fallbackGroups: SkillGroup[];
  hiddenPlugins: HiddenPluginSource[];
  totalPrimaryCount: number;
  totalFallbackCount: number;
}

export interface SkillUsageEntry {
  count: number;
  lastUsedAt: number;
}

export interface QuickBarEntry {
  item: SkillItem;
  reason: 'pinned' | 'frequent';
  usageCount: number;
}

export interface SkillDeckConfig {
  version: 1;
  locale: string;
  lastTab: CategoryId;
  pinned: string[];
  hiddenPluginSources: string[];
  collapsedPluginSources: string[];
  categoryOverrides: Record<string, PrimaryCategoryId>;
  extraWorkspaceDirs: string[];
  usageStats: Record<string, SkillUsageEntry>;
  quickBarCollapsed: boolean;
  quickBarMaxItems: number;
}

export interface ScanOptions {
  workspaceDir?: string;
  workspaceDirs?: string[];
  homeDir?: string;
  configDir?: string;
  appDataDir?: string;
  includeDisabledPlugins?: boolean;
  includeHiddenSlashCommands?: boolean;
  locale?: string;
}

export interface ScanSummary {
  items: SkillItem[];
  scannedPaths: string[];
  customLocales?: LocalePack[];
  counts: {
    total: number;
    mySkills: number;
    builtin: number;
    plugins: number;
  };
}

export const CATEGORY_TABS: ReadonlyArray<{ id: CategoryId; label: string }> = [
  { id: 'my-skills', label: '我的技能' },
  { id: 'builtin', label: '内置指令' },
  { id: 'plugins', label: '插件 / MCP' },
  { id: 'all', label: '全部' },
];

export const DEFAULT_CONFIG: SkillDeckConfig = {
  version: 1,
  locale: 'auto',
  lastTab: 'my-skills',
  pinned: [],
  hiddenPluginSources: [],
  collapsedPluginSources: [],
  categoryOverrides: {},
  extraWorkspaceDirs: [],
  usageStats: {},
  quickBarCollapsed: false,
  quickBarMaxItems: 6,
};

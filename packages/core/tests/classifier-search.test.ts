import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildGroupsForTab,
  buildQuickBarItems,
  computeSkillInsertion,
  DEFAULT_CONFIG,
  extractActiveSkills,
  normalizeConfig,
  querySkillsView,
  readConfig,
  recordSkillUsageInConfig,
  toggleHiddenPluginInConfig,
  togglePinInConfig,
  toggleQuickBarCollapsedInConfig,
  writeConfig,
  type SkillDeckConfig,
  type SkillItem,
} from '../src/index.js';

const SAMPLE_ITEMS: SkillItem[] = [
  {
    id: 'workspace:deploy',
    command: 'deploy',
    name: 'deploy',
    description: 'Deploy staging build',
    sourceKind: 'workspace',
    category: 'my-skills',
    sourceLabel: '工作区技能',
    iconKind: 'workspace',
  },
  {
    id: 'user-global:tdd',
    command: 'tdd',
    name: 'tdd',
    description: 'Strict test-driven development',
    sourceKind: 'user-global',
    category: 'my-skills',
    sourceLabel: '全局技能',
    iconKind: 'user',
  },
  {
    id: 'builtin:plan',
    command: 'plan',
    name: 'plan',
    description: 'Draft implementation plan first',
    sourceKind: 'builtin-command',
    category: 'builtin',
    sourceLabel: '内置指令',
    iconKind: 'builtin',
  },
  {
    id: 'plugin:canva:canva-brand-check',
    command: 'canva-brand-check',
    name: 'canva-brand-check',
    description: 'Check design against Canva brand kit',
    sourceKind: 'plugin-skill',
    category: 'plugins',
    sourceLabel: 'Canva',
    pluginId: 'canva',
    pluginDisplayName: 'Canva',
    iconKind: 'plugin',
  },
  {
    id: 'plugin:figma:figma-use',
    command: 'figma-use',
    name: 'figma-use',
    description: 'Execute Figma plugin scripts',
    sourceKind: 'plugin-skill',
    category: 'plugins',
    sourceLabel: 'Figma',
    pluginId: 'figma',
    pluginDisplayName: 'Figma',
    iconKind: 'plugin',
  },
];

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('classifier & search', () => {
  it('promotes pinned items (even from plugins) to top of my-skills tab', () => {
    const cfg: SkillDeckConfig = togglePinInConfig(DEFAULT_CONFIG, 'figma-use');
    const { groups } = buildGroupsForTab(SAMPLE_ITEMS, 'my-skills', cfg);

    expect(groups[0]?.id).toBe('pinned');
    expect(groups[0]?.items.map((i) => i.command)).toEqual(['figma-use']);
    expect(groups[1]?.id).toBe('workspace');
    expect(groups[2]?.id).toBe('user-global');
  });

  it('never flattens the all tab alphabetically — always groups by source category', () => {
    const { groups } = buildGroupsForTab(SAMPLE_ITEMS, 'all', DEFAULT_CONFIG, 'zh-CN');
    expect(groups.map((g) => g.label)).toEqual(['我的技能', '内置指令', '插件 / MCP']);
  });

  it('groups plugins by source and supports hiding plugin sources', () => {
    const cfg = toggleHiddenPluginInConfig(DEFAULT_CONFIG, 'canva');
    const { groups, hiddenPlugins } = buildGroupsForTab(SAMPLE_ITEMS, 'plugins', cfg);
    expect(groups.map((g) => g.pluginId)).toEqual(['figma']);
    expect(hiddenPlugins).toEqual([{ pluginId: 'canva', label: 'Canva', count: 1 }]);
  });

  it('ignores prototype property names on categoryOverrides', () => {
    const prototypeItem: SkillItem = {
      id: 'user-global:toString',
      command: 'toString',
      name: 'toString',
      description: 'Edge command name',
      sourceKind: 'user-global',
      category: 'my-skills',
      sourceLabel: '全局技能',
      iconKind: 'user',
    };
    const res = querySkillsView([prototypeItem], 'my-skills', '', DEFAULT_CONFIG);
    expect(res.primaryGroups[0]?.items[0]?.category).toBe('my-skills');
  });

  it('provides cross-category fallback matches when active tab has zero results', () => {
    const res = querySkillsView(SAMPLE_ITEMS, 'my-skills', 'canva', DEFAULT_CONFIG, 'zh-CN');
    expect(res.totalPrimaryCount).toBe(0);
    expect(res.totalFallbackCount).toBe(1);
    expect(res.fallbackGroups[0]?.label).toBe('插件 / MCP');
    expect(res.fallbackGroups[0]?.items[0]?.command).toBe('canva-brand-check');
  });

  it('respects custom categoryOverrides in config', () => {
    const cfg: SkillDeckConfig = {
      ...DEFAULT_CONFIG,
      categoryOverrides: { 'canva-brand-check': 'my-skills' },
    };
    const res = querySkillsView(SAMPLE_ITEMS, 'my-skills', '', cfg);
    const cmds = res.primaryGroups.flatMap((g) => g.items.map((i) => i.command));
    expect(cmds).toContain('canva-brand-check');
  });
});

describe('composerText', () => {
  it('inserts /command with trailing space, prevents duplicates, and handles bare slash', () => {
    expect(computeSkillInsertion('', 'plan')).toEqual({
      nextText: '/plan ',
      nextCursor: 6,
      inserted: true,
      reason: 'inserted',
    });

    expect(computeSkillInsertion('check this', 'tdd')).toEqual({
      nextText: 'check this /tdd ',
      nextCursor: 16,
      inserted: true,
      reason: 'inserted',
    });

    expect(computeSkillInsertion('/plan /', 'tdd')).toEqual({
      nextText: '/plan /tdd ',
      nextCursor: 11,
      inserted: true,
      reason: 'inserted',
    });

    const dup = computeSkillInsertion('/plan build feature', 'plan');
    expect(dup.inserted).toBe(false);
    expect(dup.reason).toBe('already-present');
    expect(dup.nextText).toBe('/plan build feature');
  });

  it('supports @ prefix for MCP mentions and avoids false matches on URLs/emails', () => {
    expect(computeSkillInsertion('', 'canva_canva', undefined, '@')).toEqual({
      nextText: '@canva_canva ',
      nextCursor: 13,
      inserted: true,
      reason: 'inserted',
    });

    expect(computeSkillInsertion('use @', 'canva_canva', undefined, '@')).toEqual({
      nextText: 'use @canva_canva ',
      nextCursor: 17,
      inserted: true,
      reason: 'inserted',
    });

    const dupMcp = computeSkillInsertion('@canva_canva design a card', 'canva_canva', undefined, '@');
    expect(dupMcp.inserted).toBe(false);

    expect(extractActiveSkills('/plan @canva_canva mailto:user@example.com https://a.b/c')).toEqual([
      'plan',
      'canva_canva',
    ]);
  });

  it('extracts active skills from input text', () => {
    expect(extractActiveSkills('/plan /grill-me fix login bug')).toEqual(['plan', 'grill-me']);
    expect(extractActiveSkills('see https://example.com/foo/bar')).toEqual([]);
  });
});

describe('stateStore', () => {
  it('atomically persists and normalizes config.json', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skilldeck-cfg-'));
    tempDirs.push(dir);
    const cfgPath = path.join(dir, 'config.json');

    const saved = writeConfig(
      {
        ...DEFAULT_CONFIG,
        lastTab: 'plugins',
        pinned: ['tdd', 'plan', 'tdd'],
        categoryOverrides: { 'figma-use': 'my-skills' },
      },
      cfgPath,
    );
    expect(saved.pinned).toEqual(['tdd', 'plan']);

    const loaded = readConfig(cfgPath);
    expect(loaded.lastTab).toBe('plugins');
    expect(loaded.pinned).toEqual(['tdd', 'plan']);
    expect(loaded.categoryOverrides).toEqual({ 'figma-use': 'my-skills' });
  });

  it('filters non-absolute and oversized extraWorkspaceDirs in normalizeConfig', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skilldeck-norm-'));
    tempDirs.push(dir);
    const cfgPath = path.join(dir, 'config.json');

    const saved = writeConfig(
      {
        ...DEFAULT_CONFIG,
        extraWorkspaceDirs: [
          'relative/path',
          '../escape',
          'C:/Valid/WinWorkspace',
          '/valid/posix/workspace',
          '/' + 'a'.repeat(1100),
        ],
      },
      cfgPath,
    );
    expect(saved.extraWorkspaceDirs).toEqual(['C:/Valid/WinWorkspace', '/valid/posix/workspace']);
  });

  it('promotes pinned items to the top of builtin and plugins tabs without duplicating them below', () => {
    let cfg = togglePinInConfig(DEFAULT_CONFIG, 'plan');
    cfg = togglePinInConfig(cfg, 'figma-use');

    const builtinRes = buildGroupsForTab(SAMPLE_ITEMS, 'builtin', cfg);
    expect(builtinRes.groups[0]?.id).toBe('builtin:pinned');
    expect(builtinRes.groups[0]?.items.map((i) => i.command)).toEqual(['plan']);
    expect(builtinRes.groups.flatMap((g) => g.items.map((i) => i.command))).toEqual(['plan']);

    const pluginsRes = buildGroupsForTab(SAMPLE_ITEMS, 'plugins', cfg);
    expect(pluginsRes.groups[0]?.id).toBe('plugins:pinned');
    expect(pluginsRes.groups[0]?.items.map((i) => i.command)).toEqual(['figma-use']);
    expect(pluginsRes.groups.slice(1).map((g) => g.pluginId)).toEqual(['canva']);
  });

  it('builds QuickPinBar items with pinned first and >=2 usage frequent skills filling remaining slots', () => {
    const now = 1_700_000_000_000;
    let cfg: SkillDeckConfig = {
      ...DEFAULT_CONFIG,
      quickBarMaxItems: 3,
    };
    cfg = togglePinInConfig(cfg, 'tdd');
    // 'plan' used 3 times -> frequent #1
    cfg = recordSkillUsageInConfig(cfg, 'plan', now - 1000);
    cfg = recordSkillUsageInConfig(cfg, 'plan', now - 500);
    cfg = recordSkillUsageInConfig(cfg, 'plan', now);
    // 'deploy' used 2 times -> frequent #2
    cfg = recordSkillUsageInConfig(cfg, 'deploy', now - 2000);
    cfg = recordSkillUsageInConfig(cfg, 'deploy', now - 1000);
    // 'canva-brand-check' used only 1 time -> below threshold (2)
    cfg = recordSkillUsageInConfig(cfg, 'canva-brand-check', now);

    const entries = buildQuickBarItems(SAMPLE_ITEMS, cfg, { now });
    expect(entries.map((e) => [e.item.command, e.reason])).toEqual([
      ['tdd', 'pinned'],
      ['plan', 'frequent'],
      ['deploy', 'frequent'],
    ]);

    // Toggle collapse helper & normalizeConfig bounds
    expect(toggleQuickBarCollapsedInConfig(cfg).quickBarCollapsed).toBe(true);
    const normalized = normalizeConfig({
      quickBarMaxItems: 99,
      quickBarCollapsed: true,
      usageStats: {
        __proto__: { count: 10, lastUsedAt: 1 },
        valid: { count: 3.9, lastUsedAt: 100 },
        zero: { count: 0, lastUsedAt: 100 },
      },
    });
    expect(normalized.quickBarMaxItems).toBe(12);
    expect(normalized.quickBarCollapsed).toBe(true);
    expect(normalized.usageStats).toEqual({ valid: { count: 3, lastUsedAt: 100 } });
  });

  it('retains newly used count=1 skills over stale count=1 entries when pruning > 200 usageStats', () => {
    const now = Date.now();
    const staleTimestamp = now - 30 * 24 * 60 * 60 * 1000;
    const usageStats: Record<string, { count: number; lastUsedAt: number }> = {};
    for (let i = 0; i < 205; i += 1) {
      usageStats[`stale-${i}`] = { count: 1, lastUsedAt: staleTimestamp + i };
    }
    const cfg: SkillDeckConfig = {
      ...DEFAULT_CONFIG,
      usageStats,
    };

    const updated = recordSkillUsageInConfig(cfg, 'fresh-skill', now);
    expect(Object.keys(updated.usageStats)).toHaveLength(200);
    expect(updated.usageStats['fresh-skill']?.count).toBe(1);
    expect(updated.usageStats['fresh-skill']?.lastUsedAt).toBe(now);
  });
});

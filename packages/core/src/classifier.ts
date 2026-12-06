import { createTranslator } from './i18n/index.js';
import type {
  CategoryId,
  HiddenPluginSource,
  PrimaryCategoryId,
  QuickBarEntry,
  SkillDeckConfig,
  SkillGroup,
  SkillItem,
} from './types.js';

export function getCategoryTabs(locale?: string): Array<{ id: CategoryId; label: string }> {
  const t = createTranslator(locale);
  return [
    { id: 'my-skills', label: t('tab.mySkills') },
    { id: 'builtin', label: t('tab.builtin') },
    { id: 'plugins', label: t('tab.plugins') },
    { id: 'all', label: t('tab.all') },
  ];
}

export function applyCategoryOverrides(
  items: readonly SkillItem[],
  overrides: Record<string, PrimaryCategoryId>,
): SkillItem[] {
  if (!overrides || Object.keys(overrides).length === 0) {
    return items.slice();
  }
  return items.map((item) => {
    const target = Object.hasOwn(overrides, item.command)
      ? overrides[item.command]
      : Object.hasOwn(overrides, item.id)
        ? overrides[item.id]
        : undefined;
    if (!target || target === item.category) {
      return item;
    }
    return {
      ...item,
      category: target,
    };
  });
}

export function isItemPinned(item: SkillItem, pinned: readonly string[]): boolean {
  return pinned.includes(item.command) || pinned.includes(item.id);
}

/**
 * Builds grouped sections for a specific tab.
 * In "all" tab, strictly groups by source category (never flat alphabetical).
 * In "my-skills" tab, promotes pinned skills (even from builtin/plugins) to the top.
 * In "plugins" tab, creates secondary collapsible groups by plugin source and respects hidden sources.
 */
export function buildGroupsForTab(
  rawItems: readonly SkillItem[],
  tab: CategoryId,
  config: SkillDeckConfig,
  locale?: string,
): { groups: SkillGroup[]; hiddenPlugins: HiddenPluginSource[] } {
  const t = createTranslator(locale);
  const items = applyCategoryOverrides(rawItems, config.categoryOverrides);
  const pinnedSet = new Set(config.pinned);
  const hiddenSet = new Set(config.hiddenPluginSources);

  const isPinned = (item: SkillItem) => pinnedSet.has(item.command) || pinnedSet.has(item.id);
  const pinOrder = (item: SkillItem) => {
    const byCmd = config.pinned.indexOf(item.command);
    if (byCmd !== -1) return byCmd;
    const byId = config.pinned.indexOf(item.id);
    return byId === -1 ? Number.MAX_SAFE_INTEGER : byId;
  };

  const sortAlpha = (a: SkillItem, b: SkillItem) => a.command.localeCompare(b.command);

  const hiddenPlugins = collectHiddenPluginSources(items, hiddenSet);

  if (tab === 'my-skills') {
    const pinnedItems = items
      .filter((item) => isPinned(item))
      .sort((a, b) => pinOrder(a) - pinOrder(b));

    const pinnedIds = new Set(pinnedItems.map((i) => i.id));
    const workspaceItems = items
      .filter((i) => i.category === 'my-skills' && i.sourceKind === 'workspace' && !pinnedIds.has(i.id))
      .sort(sortAlpha);
    const globalItems = items
      .filter((i) => i.category === 'my-skills' && i.sourceKind !== 'workspace' && !pinnedIds.has(i.id))
      .sort(sortAlpha);

    const groups: SkillGroup[] = [];
    if (pinnedItems.length > 0) {
      groups.push({
        id: 'pinned',
        label: t('group.pinned'),
        category: 'my-skills',
        items: pinnedItems,
      });
    }
    if (workspaceItems.length > 0) {
      groups.push({
        id: 'workspace',
        label: t('group.workspace'),
        category: 'my-skills',
        items: workspaceItems,
      });
    }
    if (globalItems.length > 0) {
      groups.push({
        id: 'user-global',
        label: t('group.userGlobal'),
        category: 'my-skills',
        items: globalItems,
      });
    }
    return { groups, hiddenPlugins };
  }

  if (tab === 'builtin') {
    const pinnedBuiltins = items
      .filter((i) => i.category === 'builtin' && isPinned(i))
      .sort((a, b) => pinOrder(a) - pinOrder(b));
    const pinnedIds = new Set(pinnedBuiltins.map((i) => i.id));

    const commands = items
      .filter((i) => i.category === 'builtin' && i.sourceKind === 'builtin-command' && !pinnedIds.has(i.id))
      .sort(sortAlpha);
    const skills = items
      .filter((i) => i.category === 'builtin' && i.sourceKind !== 'builtin-command' && !pinnedIds.has(i.id))
      .sort(sortAlpha);

    const groups: SkillGroup[] = [];
    if (pinnedBuiltins.length > 0) {
      groups.push({
        id: 'builtin:pinned',
        label: t('group.pinned'),
        category: 'builtin',
        items: pinnedBuiltins,
      });
    }
    if (commands.length > 0) {
      groups.push({
        id: 'builtin-commands',
        label: t('group.builtinCommands'),
        category: 'builtin',
        items: commands,
      });
    }
    if (skills.length > 0) {
      groups.push({
        id: 'builtin-skills',
        label: t('group.builtinSkills'),
        category: 'builtin',
        items: skills,
      });
    }
    return { groups, hiddenPlugins };
  }

  if (tab === 'plugins') {
    const pluginItems = items.filter((i) => {
      if (i.category !== 'plugins') return false;
      const pid = i.pluginId ?? 'other-plugins';
      return !hiddenSet.has(pid);
    });

    const pinnedPlugins = pluginItems
      .filter((i) => isPinned(i))
      .sort((a, b) => pinOrder(a) - pinOrder(b));
    const pinnedIds = new Set(pinnedPlugins.map((i) => i.id));

    const byPlugin = new Map<string, { label: string; items: SkillItem[] }>();
    for (const item of pluginItems) {
      if (pinnedIds.has(item.id)) continue;
      const pid = item.pluginId ?? 'other-plugins';
      const label = item.pluginDisplayName ?? item.sourceLabel ?? pid;
      const bucket = byPlugin.get(pid);
      if (bucket) {
        bucket.items.push(item);
      } else {
        byPlugin.set(pid, { label, items: [item] });
      }
    }

    const groups: SkillGroup[] = [];
    if (pinnedPlugins.length > 0) {
      groups.push({
        id: 'plugins:pinned',
        label: t('group.pinned'),
        category: 'plugins',
        items: pinnedPlugins,
      });
    }
    for (const [pluginId, bucket] of Array.from(byPlugin.entries()).sort((a, b) =>
      a[1].label.localeCompare(b[1].label),
    )) {
      groups.push({
        id: `plugin-group:${pluginId}`,
        label: bucket.label,
        category: 'plugins' as const,
        pluginId,
        collapsible: true,
        items: bucket.items.sort(sortAlpha),
      });
    }

    return { groups, hiddenPlugins };
  }

  // tab === 'all': strictly grouped by source category (never flat alphabetical)
  const groups: SkillGroup[] = [];
  const pinnedItems = items
    .filter((i) => isPinned(i))
    .sort((a, b) => pinOrder(a) - pinOrder(b));
  const pinnedIds = new Set(pinnedItems.map((i) => i.id));

  if (pinnedItems.length > 0) {
    groups.push({
      id: 'all:pinned',
      label: t('group.pinned'),
      category: 'my-skills',
      items: pinnedItems,
    });
  }

  const mySkills = items
    .filter((i) => i.category === 'my-skills' && !pinnedIds.has(i.id))
    .sort((a, b) => {
      if (a.sourceKind === 'workspace' && b.sourceKind !== 'workspace') return -1;
      if (a.sourceKind !== 'workspace' && b.sourceKind === 'workspace') return 1;
      return sortAlpha(a, b);
    });
  if (mySkills.length > 0) {
    groups.push({
      id: 'all:my-skills',
      label: t('group.mySkills'),
      category: 'my-skills',
      items: mySkills,
    });
  }

  const builtins = items
    .filter((i) => i.category === 'builtin' && !pinnedIds.has(i.id))
    .sort((a, b) => {
      if (a.sourceKind === 'builtin-command' && b.sourceKind !== 'builtin-command') return -1;
      if (a.sourceKind !== 'builtin-command' && b.sourceKind === 'builtin-command') return 1;
      return sortAlpha(a, b);
    });
  if (builtins.length > 0) {
    groups.push({
      id: 'all:builtin',
      label: t('group.builtin'),
      category: 'builtin',
      items: builtins,
    });
  }

  const plugins = items
    .filter((i) => {
      if (i.category !== 'plugins' || pinnedIds.has(i.id)) return false;
      const pid = i.pluginId ?? 'other-plugins';
      return !hiddenSet.has(pid);
    })
    .sort((a, b) => {
      const groupCmp = (a.pluginDisplayName ?? a.sourceLabel).localeCompare(
        b.pluginDisplayName ?? b.sourceLabel,
      );
      return groupCmp !== 0 ? groupCmp : sortAlpha(a, b);
    });
  if (plugins.length > 0) {
    groups.push({
      id: 'all:plugins',
      label: t('group.plugins'),
      category: 'plugins',
      items: plugins,
    });
  }

  return { groups, hiddenPlugins };
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Builds the ordered list of skills for the Quick Pin Bar above the composer:
 * 1. Pinned skills first (in user's pin order)
 * 2. Remaining slots filled by high-frequency non-pinned skills (usageCount >= minUsageCount),
 *    ranked by frequency + recent-7-day activity boost, up to config.quickBarMaxItems.
 */
export function buildQuickBarItems(
  rawItems: readonly SkillItem[],
  config: SkillDeckConfig,
  options: { minUsageCount?: number; now?: number } = {},
): QuickBarEntry[] {
  const maxItems = Math.max(1, config.quickBarMaxItems || 6);
  const minUsageCount = options.minUsageCount ?? 2;
  const now = options.now ?? Date.now();
  const items = applyCategoryOverrides(rawItems, config.categoryOverrides);
  const hiddenSet = new Set(config.hiddenPluginSources);
  const pinnedSet = new Set(config.pinned);
  const usageStats = config.usageStats ?? {};

  const getUsage = (item: SkillItem) =>
    (Object.hasOwn(usageStats, item.command) ? usageStats[item.command] : undefined) ??
    (Object.hasOwn(usageStats, item.id) ? usageStats[item.id] : undefined);

  const isPinned = (item: SkillItem) => pinnedSet.has(item.command) || pinnedSet.has(item.id);
  const pinOrder = (item: SkillItem) => {
    const byCmd = config.pinned.indexOf(item.command);
    if (byCmd !== -1) return byCmd;
    const byId = config.pinned.indexOf(item.id);
    return byId === -1 ? Number.MAX_SAFE_INTEGER : byId;
  };

  const visibleItems = items.filter((item) => {
    if (item.category === 'plugins' && !isPinned(item)) {
      const pid = item.pluginId ?? 'other-plugins';
      if (hiddenSet.has(pid)) return false;
    }
    return true;
  });

  const pinnedEntries: QuickBarEntry[] = visibleItems
    .filter((item) => isPinned(item))
    .sort((a, b) => pinOrder(a) - pinOrder(b))
    .map((item) => ({
      item,
      reason: 'pinned' as const,
      usageCount: getUsage(item)?.count ?? 0,
    }));

  if (pinnedEntries.length >= maxItems) {
    return pinnedEntries.slice(0, maxItems);
  }

  const pinnedIds = new Set(pinnedEntries.map((e) => e.item.id));
  const remainingSlots = maxItems - pinnedEntries.length;

  const frequentEntries: QuickBarEntry[] = visibleItems
    .filter((item) => !pinnedIds.has(item.id))
    .map((item) => {
      const stat = getUsage(item);
      const count = stat?.count ?? 0;
      const lastUsedAt = stat?.lastUsedAt ?? 0;
      const isRecent = lastUsedAt > 0 && now - lastUsedAt <= SEVEN_DAYS_MS;
      const score = count * 10 + (isRecent ? 5 : 0);
      return { item, count, lastUsedAt, score };
    })
    .filter((x) => x.count >= minUsageCount)
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.lastUsedAt - a.lastUsedAt ||
        a.item.command.localeCompare(b.item.command),
    )
    .slice(0, remainingSlots)
    .map((x) => ({
      item: x.item,
      reason: 'frequent' as const,
      usageCount: x.count,
    }));

  return [...pinnedEntries, ...frequentEntries];
}

function collectHiddenPluginSources(
  items: readonly SkillItem[],
  hiddenSet: ReadonlySet<string>,
): HiddenPluginSource[] {
  if (hiddenSet.size === 0) return [];
  const map = new Map<string, HiddenPluginSource>();
  for (const item of items) {
    if (item.category !== 'plugins') continue;
    const pid = item.pluginId ?? 'other-plugins';
    if (!hiddenSet.has(pid)) continue;
    const existing = map.get(pid);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(pid, {
        pluginId: pid,
        label: item.pluginDisplayName ?? item.sourceLabel ?? pid,
        count: 1,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
}

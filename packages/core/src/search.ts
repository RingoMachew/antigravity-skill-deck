import { applyCategoryOverrides, buildGroupsForTab } from './classifier.js';
import { createTranslator, type MessageKey } from './i18n/index.js';
import type {
  CategoryId,
  PrimaryCategoryId,
  SearchViewResult,
  SkillDeckConfig,
  SkillGroup,
  SkillItem,
} from './types.js';

const CATEGORY_LABEL_KEYS: Record<PrimaryCategoryId, MessageKey> = {
  'my-skills': 'group.mySkills',
  builtin: 'group.builtin',
  plugins: 'group.plugins',
};

/**
 * Scores how well a SkillItem matches a user query. Returns 0 for no match.
 */
export function scoreSkillMatch(item: SkillItem, rawQuery: string): number {
  const q = rawQuery.trim().replace(/^\/+/, '').toLowerCase();
  if (!q) return 1;

  const cmd = item.command.toLowerCase();
  const name = item.name.toLowerCase();
  const desc = item.description.toLowerCase();
  const source = `${item.sourceLabel} ${item.pluginDisplayName ?? ''} ${item.pluginId ?? ''}`.toLowerCase();

  if (cmd === q) return 1000;
  if (cmd.startsWith(q)) return 800 - (cmd.length - q.length);
  if (cmd.includes(q)) return 600 - cmd.indexOf(q);
  if (name.includes(q)) return 520;

  const fuzzyScore = subsequenceScore(cmd, q);
  if (fuzzyScore > 0) return 400 + fuzzyScore;

  if (source.includes(q)) return 260;
  if (desc.includes(q)) return 180;

  // Support multi-word queries where every token matches across command + description + source
  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    const haystack = `${cmd} ${name} ${source} ${desc}`;
    if (tokens.every((t) => haystack.includes(t))) {
      return 150;
    }
  }

  return 0;
}

function subsequenceScore(target: string, query: string): number {
  let ti = 0;
  let qi = 0;
  let consecutive = 0;
  let bonus = 0;

  while (ti < target.length && qi < query.length) {
    if (target[ti] === query[qi]) {
      consecutive += 1;
      const isBoundary = ti === 0 || target[ti - 1] === '-' || target[ti - 1] === '_' || target[ti - 1] === ':';
      bonus += consecutive * 4 + (isBoundary ? 10 : 0);
      qi += 1;
    } else {
      consecutive = 0;
    }
    ti += 1;
  }

  return qi === query.length ? Math.min(bonus, 180) : 0;
}

/**
 * Queries skills for the active tab, with automatic cross-category fallback when
 * the active tab has zero matches for a non-empty query.
 */
export function querySkillsView(
  rawItems: readonly SkillItem[],
  activeTab: CategoryId,
  query: string,
  config: SkillDeckConfig,
  locale?: string,
): SearchViewResult {
  const t = createTranslator(locale);
  const { groups, hiddenPlugins } = buildGroupsForTab(rawItems, activeTab, config, locale);
  const trimmed = query.trim().replace(/^\/+/, '');

  if (!trimmed) {
    const totalPrimaryCount = countGroupItems(groups);
    return {
      activeTab,
      query,
      primaryGroups: groups,
      fallbackGroups: [],
      hiddenPlugins,
      totalPrimaryCount,
      totalFallbackCount: 0,
    };
  }

  const primaryGroups = filterAndSortGroups(groups, trimmed);
  const totalPrimaryCount = countGroupItems(primaryGroups);

  // Cross-tab fallback: when active tab is a specific category and has 0 matches,
  // search across the remaining categories so the user never hits a dead end.
  let fallbackGroups: SkillGroup[] = [];
  if (totalPrimaryCount === 0 && activeTab !== 'all') {
    const allItems = applyCategoryOverrides(rawItems, config.categoryOverrides);
    const otherCategories: PrimaryCategoryId[] = (
      ['my-skills', 'builtin', 'plugins'] as const
    ).filter((c) => c !== activeTab);

    for (const cat of otherCategories) {
      const scored = allItems
        .filter((item) => item.category === cat)
        .map((item) => ({ item, score: scoreSkillMatch(item, trimmed) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || a.item.command.localeCompare(b.item.command));

      if (scored.length > 0) {
        fallbackGroups.push({
          id: `fallback:${cat}`,
          label: t(CATEGORY_LABEL_KEYS[cat]),
          category: cat,
          items: scored.map((s) => s.item),
        });
      }
    }
  }

  return {
    activeTab,
    query,
    primaryGroups,
    fallbackGroups,
    hiddenPlugins,
    totalPrimaryCount,
    totalFallbackCount: countGroupItems(fallbackGroups),
  };
}

function filterAndSortGroups(groups: readonly SkillGroup[], query: string): SkillGroup[] {
  const filtered: SkillGroup[] = [];
  for (const group of groups) {
    const scored = group.items
      .map((item) => ({ item, score: scoreSkillMatch(item, query) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.item.command.localeCompare(b.item.command));

    if (scored.length > 0) {
      filtered.push({
        ...group,
        items: scored.map((s) => s.item),
      });
    }
  }
  return filtered;
}

function countGroupItems(groups: readonly SkillGroup[]): number {
  let total = 0;
  for (const g of groups) {
    total += g.items.length;
  }
  return total;
}

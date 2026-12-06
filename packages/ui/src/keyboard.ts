import { CATEGORY_TABS, type CategoryId, type SkillItem } from '@skilldeck/core';

export interface KeyboardNavState {
  activeTab: CategoryId;
  selectedIndex: number;
  visibleItems: readonly SkillItem[];
  searchQuery: string;
}

export type KeyboardNavAction =
  | { type: 'none' }
  | { type: 'switch-tab'; nextTab: CategoryId }
  | { type: 'move-selection'; nextIndex: number }
  | { type: 'select-item'; item: SkillItem; keepOpen: boolean }
  | { type: 'toggle-pin'; item: SkillItem }
  | { type: 'close' };

export function getAdjacentTab(current: CategoryId, delta: 1 | -1): CategoryId {
  const idx = CATEGORY_TABS.findIndex((t) => t.id === current);
  const safeIdx = idx === -1 ? 0 : idx;
  const nextIdx = (safeIdx + delta + CATEGORY_TABS.length) % CATEGORY_TABS.length;
  return CATEGORY_TABS[nextIdx]!.id;
}

/**
 * Pure keyboard interaction reducer for SkillDeck popup.
 * Handles Tab/Shift+Tab, Left/Right (when search is empty), Up/Down, Enter, Shift+Enter, and Esc.
 */
export function resolvePopupKeyAction(
  event: {
    key: string;
    shiftKey?: boolean;
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
  },
  state: KeyboardNavState,
): KeyboardNavAction {
  const { key, shiftKey = false, ctrlKey = false, metaKey = false, altKey = false } = event;

  if (key === 'Escape') {
    return { type: 'close' };
  }

  if (altKey && !ctrlKey && !metaKey && key.toLowerCase() === 'p') {
    const item = state.visibleItems[state.selectedIndex];
    if (!item) return { type: 'none' };
    return { type: 'toggle-pin', item };
  }

  if (ctrlKey || metaKey || altKey) {
    return { type: 'none' };
  }

  if (key === 'Tab') {
    return {
      type: 'switch-tab',
      nextTab: getAdjacentTab(state.activeTab, shiftKey ? -1 : 1),
    };
  }

  if ((key === 'ArrowRight' || key === 'ArrowLeft') && state.searchQuery.trim() === '') {
    return {
      type: 'switch-tab',
      nextTab: getAdjacentTab(state.activeTab, key === 'ArrowRight' ? 1 : -1),
    };
  }

  if (key === 'ArrowDown') {
    const count = state.visibleItems.length;
    if (count === 0) return { type: 'none' };
    const nextIndex = (state.selectedIndex + 1) % count;
    return { type: 'move-selection', nextIndex };
  }

  if (key === 'ArrowUp') {
    const count = state.visibleItems.length;
    if (count === 0) return { type: 'none' };
    const nextIndex = (state.selectedIndex - 1 + count) % count;
    return { type: 'move-selection', nextIndex };
  }

  if (key === 'Enter') {
    const item = state.visibleItems[state.selectedIndex];
    if (!item) return { type: 'none' };
    return {
      type: 'select-item',
      item,
      keepOpen: shiftKey,
    };
  }

  return { type: 'none' };
}

import { useMemo } from 'preact/hooks';
import {
  createTranslator,
  type QuickBarEntry,
  type SkillItem,
} from '@skilldeck/core';
import { ChevronIcon, SkillKindIcon } from './icons.js';
import type { PopupAnchorRect } from './SkillPopup.js';

/** Total vertical clearance (bar height + 6px gap) for expanded QuickPinBar */
export const QUICK_BAR_STACK_OFFSET = 34;
/** Total vertical clearance (collapsed pill height + 6px gap) for collapsed QuickPinBar */
export const QUICK_BAR_COLLAPSED_STACK_OFFSET = 32;

export interface QuickPinBarProps {
  visible: boolean;
  entries: readonly QuickBarEntry[];
  activeSkillsInInput: readonly string[];
  collapsed: boolean;
  anchorRect: PopupAnchorRect | null;
  locale?: string;
  onSelectSkill: (item: SkillItem, keepOpen: boolean) => void;
  onToggleCollapse: () => void;
}

export function computeQuickBarStyle(
  anchorRect: PopupAnchorRect,
  viewportWidth: number,
  viewportHeight: number = typeof window !== 'undefined' ? window.innerHeight : 900,
): Record<string, string> {
  const safeVw = Math.max(280, viewportWidth || 1280);
  const safeVh = Math.max(200, viewportHeight || 900);
  const maxWidth = Math.max(200, Math.min(anchorRect.width, safeVw - 16));
  const left = Math.min(Math.max(8, anchorRect.left), Math.max(8, safeVw - maxWidth - 8));
  const bottom = Math.min(Math.max(12, anchorRect.bottom + 6), Math.max(12, safeVh - 34));
  return {
    left: `${left}px`,
    bottom: `${bottom}px`,
    maxWidth: `${maxWidth}px`,
  };
}

export function QuickPinBar({
  visible,
  entries,
  activeSkillsInInput,
  collapsed,
  anchorRect,
  locale,
  onSelectSkill,
  onToggleCollapse,
}: QuickPinBarProps) {
  const t = useMemo(() => createTranslator(locale), [locale]);
  const activeSet = useMemo(
    () => new Set(activeSkillsInInput.map((s) => s.toLowerCase())),
    [activeSkillsInInput],
  );

  if (!visible || !anchorRect || entries.length === 0) {
    return null;
  }

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  const barStyle = computeQuickBarStyle(anchorRect, vw, vh);

  if (collapsed) {
    return (
      <div
        class="sd-quickbar sd-quickbar-collapsed"
        style={barStyle}
        role="toolbar"
        aria-label={t('ui.quickBar.ariaLabel')}
      >
        <button
          type="button"
          class="sd-quickbar-expand-btn"
          title={t('ui.quickBar.expandTitle', { count: entries.length })}
          aria-label={t('ui.quickBar.expandTitle', { count: entries.length })}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onToggleCollapse();
          }}
        >
          <span class="sd-quickbar-icon">
            <SkillKindIcon kind="user" />
          </span>
          <span>{entries.length}</span>
          <ChevronIcon collapsed={true} />
        </button>
      </div>
    );
  }

  return (
    <div
      class="sd-quickbar"
      style={barStyle}
      role="toolbar"
      aria-label={t('ui.quickBar.ariaLabel')}
    >
      <div class="sd-quickbar-pills">
        {entries.map((entry) => {
          const { item, reason, usageCount } = entry;
          const prefix = item.insertPrefix ?? '/';
          const isPinned = reason === 'pinned';
          const isActive = activeSet.has(item.command.toLowerCase());
          const pillTitle = isPinned
            ? t('ui.quickBar.pinnedTooltip')
            : t('ui.quickBar.frequentTooltip', { count: usageCount });

          return (
            <button
              key={item.id}
              type="button"
              class="sd-quickbar-pill"
              data-pinned={isPinned ? 'true' : 'false'}
              data-active={isActive ? 'true' : 'false'}
              title={pillTitle}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onSelectSkill(item, e.shiftKey);
              }}
            >
              <span class="sd-quickbar-icon">
                <SkillKindIcon kind={item.iconKind} />
              </span>
              <span class="sd-quickbar-label">
                {prefix}
                {item.command}
              </span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        class="sd-quickbar-toggle"
        title={t('ui.quickBar.collapseTitle')}
        aria-label={t('ui.quickBar.collapseTitle')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onToggleCollapse();
        }}
      >
        <ChevronIcon collapsed={false} />
      </button>
    </div>
  );
}

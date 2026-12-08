import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  createTranslator,
  getCategoryTabs,
  isItemPinned,
  listLocales,
  querySkillsView,
  resolveLocale,
  type CategoryId,
  type LocaleMeta,
  type SkillDeckConfig,
  type SkillGroup,
  type SkillItem,
} from '@skilldeck/core';
import { ChevronIcon, SearchIcon, SkillKindIcon, StarIcon } from './icons.js';
import { resolvePopupKeyAction } from './keyboard.js';

const INTERNAL_HANDOVER_EVENT_SYMBOL = Symbol.for('skilldeck.internalHandoverKey');

export interface PopupAnchorRect {
  left: number;
  bottom: number;
  width: number;
  /** Distance from top of viewport in px (used when placement === 'down') */
  top?: number;
  /** Direction the popup opens relative to the anchor ('up' by default) */
  placement?: 'up' | 'down';
}

export interface SkillPopupProps {
  isOpen: boolean;
  items: readonly SkillItem[];
  config: SkillDeckConfig;
  activeSkillsInInput: readonly string[];
  anchorRect: PopupAnchorRect | null;
  /** Extra upward offset in px so SkillPopup stacks cleanly above QuickPinBar */
  bottomOffset?: number;
  locale?: string;
  localePreference?: string;
  availableLocales?: readonly LocaleMeta[];
  onSelectSkill: (item: SkillItem, keepOpen: boolean) => void;
  onChangeTab: (tab: CategoryId) => void;
  onChangeLocale?: (nextLocale: string) => void;
  onTogglePin: (command: string) => void;
  onToggleCollapsePlugin: (pluginId: string) => void;
  onToggleHidePlugin: (pluginId: string) => void;
  onOpenManager?: () => void;
  onClose: () => void;
}

export function computeClampedPopupStyle(
  anchorRect: PopupAnchorRect | null,
  viewportWidth: number,
  viewportHeight: number = typeof window !== 'undefined' ? window.innerHeight : 900,
  bottomOffset: number = 0,
): Record<string, string> {
  const safeVw = Math.max(280, viewportWidth || 1280);
  const safeVh = Math.max(240, viewportHeight || 900);
  const maxAllowedWidth = Math.max(260, safeVw - 16);
  const safeOffset = Math.max(0, bottomOffset);

  if (anchorRect) {
    const desiredWidth = Math.max(340, anchorRect.width);
    const width = Math.min(desiredWidth, maxAllowedWidth);
    const left = Math.min(Math.max(8, anchorRect.left), Math.max(8, safeVw - width - 8));

    if (anchorRect.placement === 'down' && typeof anchorRect.top === 'number') {
      const top = Math.min(Math.max(12, anchorRect.top + 6 + safeOffset), Math.max(12, safeVh - 132));
      const maxHeight = Math.max(120, Math.min(480, safeVh - top - 12));
      return {
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        maxHeight: `${maxHeight}px`,
      };
    }

    // Reserve at least 120px height + 12px top margin so SkillPopup stays above QuickPinBar
    const maxBottom = Math.max(12, safeVh - 132);
    const bottom = Math.min(Math.max(12, anchorRect.bottom + 6 + safeOffset), maxBottom);
    const maxHeight = Math.max(120, Math.min(480, safeVh - bottom - 12));
    return {
      left: `${left}px`,
      bottom: `${bottom}px`,
      width: `${width}px`,
      maxHeight: `${maxHeight}px`,
    };
  }

  const fallbackWidth = Math.min(640, maxAllowedWidth);
  const fallbackLeft = Math.max(8, Math.round((safeVw - fallbackWidth) / 2));
  const fallbackBottom = Math.min(84 + safeOffset, Math.max(12, safeVh - 132));
  const fallbackMaxHeight = Math.max(120, Math.min(480, safeVh - fallbackBottom - 12));
  return {
    left: `${fallbackLeft}px`,
    bottom: `${fallbackBottom}px`,
    width: `${fallbackWidth}px`,
    maxHeight: `${fallbackMaxHeight}px`,
  };
}

export function SkillPopup({
  isOpen,
  items,
  config,
  activeSkillsInInput,
  anchorRect,
  bottomOffset = 0,
  locale,
  localePreference,
  availableLocales,
  onSelectSkill,
  onChangeTab,
  onChangeLocale,
  onTogglePin,
  onToggleCollapsePlugin,
  onToggleHidePlugin,
  onOpenManager,
  onClose,
}: SkillPopupProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const handledEventsRef = useRef(new WeakSet<KeyboardEvent>());

  const resolvedLocale = useMemo(
    () => resolveLocale(locale ?? config.locale),
    [locale, config.locale],
  );
  const t = useMemo(() => createTranslator(resolvedLocale), [resolvedLocale]);
  const tabs = useMemo(() => getCategoryTabs(resolvedLocale), [resolvedLocale]);
  const locales = useMemo(
    () => (availableLocales && availableLocales.length > 0 ? availableLocales : listLocales()),
    [availableLocales],
  );
  const activeLocaleMeta = useMemo(
    () => locales.find((l) => l.code === resolvedLocale) ?? locales[0],
    [locales, resolvedLocale],
  );
  const effectivePref = localePreference ?? config.locale ?? 'auto';

  const activeTab = config.lastTab;
  const activeSet = useMemo(
    () => new Set(activeSkillsInInput.map((s) => s.toLowerCase())),
    [activeSkillsInInput],
  );
  const collapsedSet = useMemo(
    () => new Set(config.collapsedPluginSources),
    [config.collapsedPluginSources],
  );

  const view = useMemo(
    () => querySkillsView(items, activeTab, query, config, resolvedLocale),
    [items, activeTab, query, config, resolvedLocale],
  );

  const visibleItems = useMemo(() => {
    const out: SkillItem[] = [];
    const isSearching = query.trim().length > 0;
    const collect = (groups: readonly SkillGroup[]) => {
      for (const group of groups) {
        if (!isSearching && group.collapsible && group.pluginId && collapsedSet.has(group.pluginId)) {
          continue;
        }
        for (const item of group.items) {
          out.push(item);
        }
      }
    };
    collect(view.primaryGroups);
    collect(view.fallbackGroups);
    return out;
  }, [view, query, collapsedSet]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setLangMenuOpen(false);
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    } else {
      setLangMenuOpen(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (selectedIndex >= visibleItems.length) {
      setSelectedIndex(Math.max(0, visibleItems.length - 1));
    }
  }, [visibleItems.length, selectedIndex]);

  useEffect(() => {
    if (!isOpen) return;
    const activeRow = popupRef.current?.querySelector<HTMLElement>('[data-selected="true"]');
    activeRow?.scrollIntoView?.({ block: 'nearest' });
  }, [isOpen, selectedIndex, activeTab]);

  const handleKeyEvent = useCallback(
    (e: KeyboardEvent) => {
      if (handledEventsRef.current.has(e)) return;
      handledEventsRef.current.add(e);

      // Never intercept programmatic Tab keys dispatched by SkillDeck's native handover
      if ((e as unknown as Record<symbol, unknown>)[INTERNAL_HANDOVER_EVENT_SYMBOL] === true) {
        return;
      }

      // Never intercept IME composition confirmation (Chinese/Japanese/Korean input)
      if (e.isComposing || e.keyCode === 229) {
        return;
      }

      if (e.key === 'Escape' && langMenuOpen) {
        e.preventDefault();
        e.stopPropagation();
        setLangMenuOpen(false);
        return;
      }

      const action = resolvePopupKeyAction(
        {
          key: e.key,
          shiftKey: e.shiftKey,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          altKey: e.altKey,
        },
        {
          activeTab,
          selectedIndex,
          visibleItems,
          searchQuery: query,
        },
      );

      if (action.type === 'none') return;
      e.preventDefault();
      e.stopPropagation();

      if (action.type === 'close') {
        onClose();
      } else if (action.type === 'switch-tab') {
        onChangeTab(action.nextTab);
        setSelectedIndex(0);
      } else if (action.type === 'move-selection') {
        setSelectedIndex(action.nextIndex);
      } else if (action.type === 'toggle-pin') {
        onTogglePin(action.item.command);
      } else if (action.type === 'select-item') {
        onSelectSkill(action.item, action.keepOpen);
        if (action.keepOpen) {
          searchInputRef.current?.focus();
        } else {
          onClose();
        }
      }
    },
    [activeTab, selectedIndex, visibleItems, query, langMenuOpen, onClose, onChangeTab, onSelectSkill, onTogglePin],
  );

  // Capture navigation keys at window level while open so Shift+Enter multi-select cannot leak to composer
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === '/' || e.code === 'Slash')) {
        return;
      }
      handleKeyEvent(e);
    };
    window.addEventListener('keydown', onWindowKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onWindowKeyDown, true);
    };
  }, [isOpen, handleKeyEvent]);

  if (!isOpen) return null;

  const isSearching = query.trim().length > 0;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  const popupStyle = computeClampedPopupStyle(anchorRect, vw, vh, bottomOffset);

  let runningRowIndex = -1;

  const handleLangButtonClick = () => {
    if (!onChangeLocale) return;
    if (locales.length <= 2) {
      const other = locales.find((l) => l.code !== resolvedLocale) ?? locales[0];
      if (other) {
        onChangeLocale(other.code);
      }
      return;
    }
    setLangMenuOpen((prev) => !prev);
  };

  const renderGroup = (group: SkillGroup, showHeader: boolean) => {
    const isCollapsed =
      !isSearching && Boolean(group.collapsible && group.pluginId && collapsedSet.has(group.pluginId));

    return (
      <div key={group.id} role="group" aria-label={group.label}>
        {showHeader && (
          <div class="sd-group-header">
            {group.collapsible && group.pluginId ? (
              <button
                type="button"
                class="sd-group-toggle"
                onClick={() => onToggleCollapsePlugin(group.pluginId!)}
              >
                <ChevronIcon collapsed={isCollapsed} />
                <span>{group.label}</span>
                <span>({group.items.length})</span>
              </button>
            ) : (
              <span>{group.label}</span>
            )}
            {group.collapsible && group.pluginId && (
              <button
                type="button"
                class="sd-group-hide-btn"
                title={t('ui.popup.hidePluginTitle', { label: group.label })}
                onClick={() => onToggleHidePlugin(group.pluginId!)}
              >
                {t('ui.popup.hidePlugin')}
              </button>
            )}
          </div>
        )}

        {!isCollapsed &&
          group.items.map((item) => {
            runningRowIndex += 1;
            const rowIndex = runningRowIndex;
            const isSelected = rowIndex === selectedIndex;
            const pinned = isItemPinned(item, config.pinned);
            const isInserted = activeSet.has(item.command.toLowerCase());
            const prefix = item.insertPrefix ?? '/';
            const localizedDesc = item.descriptionKey
              ? t(item.descriptionKey, item.descriptionParams)
              : item.description;

            return (
              <div
                key={`${group.id}:${item.id}`}
                role="option"
                aria-selected={isSelected}
                class="sd-row"
                data-selected={isSelected ? 'true' : 'false'}
                onMouseEnter={() => setSelectedIndex(rowIndex)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  const keepOpen = e.shiftKey;
                  onSelectSkill(item, keepOpen);
                  if (keepOpen) {
                    searchInputRef.current?.focus();
                  } else {
                    onClose();
                  }
                }}
              >
                <span class="sd-row-icon">
                  <SkillKindIcon kind={item.iconKind} />
                </span>
                <span class="sd-row-cmd">
                  {prefix}
                  {item.command}
                </span>
                <span class="sd-row-desc" title={localizedDesc}>
                  {localizedDesc}
                </span>
                {item.sourceKind === 'mcp-server' && (
                  <span class="sd-row-mcp-pill">{t('ui.popup.mcpBadge')}</span>
                )}
                {isInserted && <span class="sd-row-active-pill">{t('ui.popup.selectedBadge')}</span>}
                <button
                  type="button"
                  class="sd-pin-btn"
                  data-pinned={pinned ? 'true' : 'false'}
                  title={pinned ? t('ui.popup.unpinTitle') : t('ui.popup.pinTitle')}
                  aria-label={
                    pinned
                      ? t('ui.popup.unpinAria', { command: item.command })
                      : t('ui.popup.pinAria', { command: item.command })
                  }
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePin(item.command);
                  }}
                >
                  <StarIcon filled={pinned} />
                </button>
              </div>
            );
          })}
      </div>
    );
  };

  return (
    <div
      ref={popupRef}
      class="sd-popup"
      style={popupStyle}
      role="dialog"
      aria-label={t('ui.popup.dialogLabel')}
      onKeyDown={handleKeyEvent}
    >
      <div class="sd-header">
        <div class="sd-tabs" role="tablist" aria-label={t('ui.popup.tabsAriaLabel')}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              class="sd-tab"
              aria-selected={activeTab === tab.id}
              data-active={activeTab === tab.id ? 'true' : 'false'}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChangeTab(tab.id);
                setSelectedIndex(0);
                searchInputRef.current?.focus();
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div class="sd-search-wrap">
          <span class="sd-search-icon">
            <SearchIcon />
          </span>
          <input
            ref={searchInputRef}
            type="text"
            class="sd-search-input"
            placeholder={t('ui.popup.searchPlaceholder')}
            aria-label={t('ui.popup.searchAriaLabel')}
            value={query}
            onInput={(e) => {
              setQuery((e.currentTarget as HTMLInputElement).value);
              setSelectedIndex(0);
            }}
          />
          {query && (
            <button
              type="button"
              class="sd-search-clear"
              aria-label={t('ui.popup.clearSearch')}
              onClick={() => {
                setQuery('');
                setSelectedIndex(0);
                searchInputRef.current?.focus();
              }}
            >
              ×
            </button>
          )}
        </div>
      </div>

      <div class="sd-list" role="listbox" aria-label={t('ui.popup.listAriaLabel')}>
        {view.primaryGroups.map((group) => {
          const showHeader =
            activeTab === 'all' ||
            activeTab === 'plugins' ||
            view.primaryGroups.length > 1 ||
            group.id === 'pinned';
          return renderGroup(group, showHeader);
        })}

        {view.totalPrimaryCount === 0 && view.totalFallbackCount > 0 && (
          <>
            <div class="sd-fallback-divider">
              <span>{t('ui.popup.fallbackDivider', { count: view.totalFallbackCount })}</span>
            </div>
            {view.fallbackGroups.map((group) => renderGroup(group, true))}
          </>
        )}

        {view.totalPrimaryCount === 0 && view.totalFallbackCount === 0 && (
          <div class="sd-empty">
            {isSearching
              ? t('ui.popup.emptySearch', { query })
              : activeTab === 'my-skills'
                ? t('ui.popup.emptyMySkills')
                : t('ui.popup.emptyDefault')}
          </div>
        )}
      </div>

      <div class="sd-footer">
        <div class="sd-kbd-hints">
          <span>
            <kbd class="sd-kbd">Tab</kbd> {t('ui.popup.hintTab')}
          </span>
          <span>
            <kbd class="sd-kbd">↑↓</kbd> {t('ui.popup.hintMove')}
          </span>
          <span>
            <kbd class="sd-kbd">Enter</kbd> {t('ui.popup.hintInsert')}
          </span>
          <span>
            <kbd class="sd-kbd">Shift+Enter</kbd> {t('ui.popup.hintMulti')}
          </span>
          <span>
            <kbd class="sd-kbd">Alt+P</kbd> {t('ui.popup.hintPin')}
          </span>
          <span>
            <kbd class="sd-kbd">Esc</kbd> {t('ui.popup.hintClose')}
          </span>
        </div>

        <div class="sd-footer-right">
          {activeTab === 'plugins' && view.hiddenPlugins.length > 0 && (
            <div class="sd-restore-wrap">
              {view.hiddenPlugins.map((hp) => (
                <button
                  key={hp.pluginId}
                  type="button"
                  class="sd-restore-btn"
                  title={t('ui.popup.restorePluginTitle', { label: hp.label })}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onToggleHidePlugin(hp.pluginId)}
                >
                  {t('ui.popup.restorePlugin', { label: hp.label, count: hp.count })}
                </button>
              ))}
            </div>
          )}

          {onOpenManager && (
            <button
              type="button"
              class="sd-lang-btn"
              title={t('ui.popup.manageTitle')}
              aria-label={t('ui.popup.manageTitle')}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onClose();
                onOpenManager();
              }}
            >
              <span>{t('ui.popup.manageLabel')}</span>
            </button>
          )}

          {onChangeLocale && (
            <div class="sd-lang-wrap">
              <button
                type="button"
                class="sd-lang-btn"
                title={t('ui.popup.langSwitchTitle')}
                aria-label={t('ui.popup.langSwitchTitle')}
                aria-expanded={locales.length >= 3 ? langMenuOpen : undefined}
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleLangButtonClick}
              >
                <span>{activeLocaleMeta?.shortLabel ?? resolvedLocale}</span>
              </button>

              {locales.length >= 3 && langMenuOpen && (
                <div class="sd-lang-menu" role="menu" aria-label={t('ui.popup.langSwitchTitle')}>
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={effectivePref === 'auto'}
                    class="sd-lang-option"
                    data-selected={effectivePref === 'auto' ? 'true' : 'false'}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onChangeLocale('auto');
                      setLangMenuOpen(false);
                    }}
                  >
                    <span>{t('ui.popup.langAuto')}</span>
                    {effectivePref === 'auto' && <span>✓</span>}
                  </button>
                  {locales.map((loc) => {
                    const selected = effectivePref === loc.code;
                    return (
                      <button
                        key={loc.code}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        class="sd-lang-option"
                        data-selected={selected ? 'true' : 'false'}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          onChangeLocale(loc.code);
                          setLangMenuOpen(false);
                        }}
                      >
                        <span>{loc.nativeName}</span>
                        {selected && <span>✓</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

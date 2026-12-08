import { render } from 'preact';
import {
  buildQuickBarItems,
  DEFAULT_CONFIG,
  extractTemplateVariables,
  listLocales,
  recordSkillUsageInConfig,
  renderSkillTemplate,
  resolveLocale,
  setLastTabInConfig,
  setLocaleInConfig,
  toggleCollapsedPluginInConfig,
  toggleHiddenPluginInConfig,
  togglePinInConfig,
  toggleQuickBarCollapsedInConfig,
  type CategoryId,
  type SkillDeckConfig,
  type SkillItem,
} from '@skilldeck/core';
import {
  QUICK_BAR_COLLAPSED_STACK_OFFSET,
  QUICK_BAR_STACK_OFFSET,
  QuickPinBar,
  SKILLDECK_STYLES,
  SkillPopup,
  TriggerButton,
  type PopupAnchorRect,
} from '@skilldeck/ui';
import {
  computeWebPlacementLayout,
  resolveSiteAdapter,
  type WebComposerAnchor,
  type WebPlacementLayout,
} from './siteAdapter.js';
import {
  loadExtensionStore,
  mergeDiscoveredGems,
  saveExtensionConfig,
  saveExtensionStore,
  subscribeExtensionStore,
} from './storage.js';
import { toSkillItem, type PromptSkillRecord } from './types.js';
import { VARIABLE_MODAL_STYLES, VariableModal } from './VariableModal.js';

interface ContentState {
  isOpen: boolean;
  records: PromptSkillRecord[];
  items: SkillItem[];
  config: SkillDeckConfig;
  theme: 'light' | 'dark';
  anchor: WebComposerAnchor | null;
  nativeOverlayOpen: boolean;
  pendingModalSkill: PromptSkillRecord | null;
  pendingModalVars: string[];
}

function detectBrowserLocale(): string {
  const htmlLang = document.documentElement?.lang?.trim();
  if (htmlLang) return htmlLang;
  return typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en';
}

const FLOATING_TRIGGER_STYLES = `
.sd-web-floating-trigger {
  position: fixed;
  z-index: 2147482950;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
}
.sd-web-floating-trigger .sd-trigger-btn {
  width: var(--sd-trigger-size, 28px);
  height: var(--sd-trigger-size, 28px);
  border-radius: 9999px;
  color: var(--sd-text-primary);
}
.sd-web-floating-trigger .sd-trigger-btn svg {
  width: var(--sd-trigger-icon-size, 15px);
  height: var(--sd-trigger-icon-size, 15px);
  stroke-width: 2.15;
}
.sd-web-floating-trigger .sd-trigger-btn svg path {
  stroke-width: 2.15;
}
`;

function createShadowHost(tag: 'div', marker: string): {
  host: HTMLElement;
  mountPoint: HTMLElement;
} {
  const host = document.createElement(tag);
  host.setAttribute('data-skilldeck-root', marker);
  const shadow = host.attachShadow({ mode: 'open' });
  const styleEl = document.createElement('style');
  styleEl.textContent = SKILLDECK_STYLES + '\n' + FLOATING_TRIGGER_STYLES + '\n' + VARIABLE_MODAL_STYLES;
  const mountPoint = document.createElement('div');
  mountPoint.style.display = 'contents';
  shadow.appendChild(styleEl);
  shadow.appendChild(mountPoint);
  return { host, mountPoint };
}

function isOwnSkillDeckMutation(record: MutationRecord): boolean {
  const target = record.target;
  if (target instanceof Element && target.closest('[data-skilldeck-root]')) {
    return true;
  }
  if (record.type === 'childList') {
    const nodes = [...Array.from(record.addedNodes), ...Array.from(record.removedNodes)];
    if (
      nodes.length > 0 &&
      nodes.every(
        (n) =>
          n instanceof Element &&
          (n.hasAttribute('data-skilldeck-root') || Boolean(n.closest('[data-skilldeck-root]'))),
      )
    ) {
      return true;
    }
  }
  return false;
}

function computePlacementLayout(anchor: WebComposerAnchor | null): WebPlacementLayout | null {
  if (!anchor) return null;
  const target = anchor.composerShell.isConnected ? anchor.composerShell : anchor.composerContainer;
  if (!target.isConnected) return null;
  const shellRect = target.getBoundingClientRect();
  if (shellRect.width < 120) return null;
  const modeBarRect =
    anchor.modeBar && anchor.modeBar.isConnected ? anchor.modeBar.getBoundingClientRect() : null;
  const plusRect =
    anchor.plusButton && anchor.plusButton.isConnected
      ? anchor.plusButton.getBoundingClientRect()
      : null;
  return computeWebPlacementLayout(
    shellRect,
    modeBarRect,
    window.innerWidth,
    window.innerHeight,
    plusRect,
  );
}

function openOptionsManager(): void {
  try {
    const runtime = (
      globalThis as unknown as {
        chrome?: { runtime?: { sendMessage?: (msg: unknown) => Promise<unknown> } };
      }
    ).chrome?.runtime;
    void runtime?.sendMessage?.({ type: 'skilldeck:open-options' });
  } catch {
    // ignore
  }
}

export function bootstrapGeminiWebExtension(): (() => void) | void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const adapter = resolveSiteAdapter(new URL(window.location.href));
  if (!adapter) return;

  const winFlag = window as unknown as { __SKILLDECK_WEB_INIT__?: boolean };
  if (winFlag.__SKILLDECK_WEB_INIT__) return;
  winFlag.__SKILLDECK_WEB_INIT__ = true;

  const state: ContentState = {
    isOpen: false,
    records: [],
    items: [],
    config: { ...DEFAULT_CONFIG },
    theme: adapter.detectTheme(document),
    anchor: null,
    nativeOverlayOpen: false,
    pendingModalSkill: null,
    pendingModalVars: [],
  };

  const availableLocales = listLocales();
  let storeLoaded = false;
  let resizeObserver: ResizeObserver | null = null;
  let observedContainer: HTMLElement | null = null;
  let observedShell: HTMLElement | null = null;
  let observedModeBar: HTMLElement | null = null;
  let lastGeomKey = '';
  let rafScheduled = false;
  let overlayRafScheduled = false;

  const popupPortal = createShadowHost('div', 'popup-portal');
  document.body.appendChild(popupPortal.host);

  const syncTheme = (): boolean => {
    const next = adapter.detectTheme(document);
    const changed = next !== state.theme;
    state.theme = next;
    if (popupPortal.host.getAttribute('data-theme') !== next) {
      popupPortal.host.setAttribute('data-theme', next);
    }
    return changed;
  };

  const persistConfig = (next: SkillDeckConfig) => {
    state.config = next;
    renderAll();
    void saveExtensionConfig(next).catch(() => {});
  };

  const insertRenderedSkill = (record: PromptSkillRecord, vars: Record<string, string>) => {
    const target = state.anchor?.composerInput.isConnected
      ? state.anchor.composerInput
      : adapter.findAnchor(document)?.composerInput;
    if (!target) return;

    const currentText = adapter.readInputText(target);
    const rendered = renderSkillTemplate(record.body, currentText, vars);
    if (adapter.writeInputText(target, rendered)) {
      persistConfig(recordSkillUsageInConfig(state.config, record.command));
    }
  };

  const navigateToGem = (gemUrl: string) => {
    try {
      const targetUrl = new URL(gemUrl, window.location.origin);
      const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href*="/gem/"]'));
      const matchingLink = links.find((a) => {
        if (a.closest('[data-skilldeck-root]')) return false;
        const href = a.getAttribute('href') ?? '';
        return href === targetUrl.pathname || href === targetUrl.href;
      });
      if (matchingLink) {
        matchingLink.click();
        return;
      }
      window.location.assign(targetUrl.href);
    } catch {
      window.location.assign(gemUrl);
    }
  };

  const handleSelectSkill = (item: SkillItem, _keepOpen: boolean) => {
    const record = state.records.find((r) => r.id === item.id || r.command === item.command);
    if (!record) return;

    if (record.gemUrl) {
      const sameGemPage = (() => {
        try {
          const targetPath = new URL(record.gemUrl, window.location.origin).pathname;
          return window.location.pathname === targetPath;
        } catch {
          return false;
        }
      })();

      if (!sameGemPage || !record.body.trim()) {
        persistConfig(recordSkillUsageInConfig(state.config, record.command));
        closePopup(false);
        navigateToGem(record.gemUrl);
        return;
      }
    }

    const customVars = extractTemplateVariables(record.body);
    if (customVars.length > 0) {
      state.isOpen = false;
      state.pendingModalSkill = record;
      state.pendingModalVars = customVars;
      renderAll();
      return;
    }

    insertRenderedSkill(record, {});
  };

  const closePopup = (restoreFocus = true) => {
    if (!state.isOpen) return;
    state.isOpen = false;
    renderAll();
    if (restoreFocus && state.anchor?.composerInput.isConnected) {
      state.anchor.composerInput.focus();
    }
  };

  const togglePopup = () => {
    if (state.isOpen) {
      closePopup(true);
    } else {
      syncTheme();
      state.isOpen = true;
      renderAll();
    }
  };

  const renderAll = () => {
    syncTheme();
    const effectiveLocale = resolveLocale(state.config.locale, detectBrowserLocale());
    const layout = computePlacementLayout(state.anchor);
    const quickBarEntries = buildQuickBarItems(state.items, state.config);
    const quickBarAnchor = layout?.quickBarAnchor ?? null;
    const popupAnchor = layout?.popupAnchor ?? null;
    const popupBottomOffset =
      layout?.placement === 'up'
        ? state.config.quickBarCollapsed
          ? QUICK_BAR_COLLAPSED_STACK_OFFSET
          : QUICK_BAR_STACK_OFFSET
        : 0;

    render(
      <>
        {layout && !state.pendingModalSkill && (
          <div class="sd-web-floating-trigger" style={layout.triggerStyle}>
            <TriggerButton
              isOpen={state.isOpen}
              activeSkillCount={0}
              locale={effectiveLocale}
              onToggle={togglePopup}
            />
          </div>
        )}
        <QuickPinBar
          visible={!state.nativeOverlayOpen && !state.pendingModalSkill}
          entries={quickBarEntries}
          activeSkillsInInput={[]}
          collapsed={state.config.quickBarCollapsed}
          anchorRect={quickBarAnchor}
          locale={effectiveLocale}
          onSelectSkill={(item, keepOpen) => handleSelectSkill(item, keepOpen)}
          onToggleCollapse={() => persistConfig(toggleQuickBarCollapsedInConfig(state.config))}
        />
        <SkillPopup
          isOpen={state.isOpen}
          items={state.items}
          config={state.config}
          activeSkillsInInput={[]}
          anchorRect={popupAnchor}
          bottomOffset={popupBottomOffset}
          locale={effectiveLocale}
          localePreference={state.config.locale}
          availableLocales={availableLocales}
          onSelectSkill={handleSelectSkill}
          onChangeTab={(tab: CategoryId) => persistConfig(setLastTabInConfig(state.config, tab))}
          onChangeLocale={(nextLocale: string) =>
            persistConfig(setLocaleInConfig(state.config, nextLocale))
          }
          onTogglePin={(cmd: string) => persistConfig(togglePinInConfig(state.config, cmd))}
          onToggleCollapsePlugin={(pid: string) =>
            persistConfig(toggleCollapsedPluginInConfig(state.config, pid))
          }
          onToggleHidePlugin={(pid: string) =>
            persistConfig(toggleHiddenPluginInConfig(state.config, pid))
          }
          onOpenManager={openOptionsManager}
          onClose={() => closePopup(true)}
        />
        <VariableModal
          skill={state.pendingModalSkill}
          variables={state.pendingModalVars}
          locale={effectiveLocale}
          onConfirm={(values) => {
            const skill = state.pendingModalSkill;
            state.pendingModalSkill = null;
            state.pendingModalVars = [];
            renderAll();
            if (skill) {
              insertRenderedSkill(skill, values);
            }
          }}
          onCancel={() => {
            state.pendingModalSkill = null;
            state.pendingModalVars = [];
            renderAll();
            state.anchor?.composerInput.focus();
          }}
        />
      </>,
      popupPortal.mountPoint,
    );
  };

  const ensureMounted = () => {
    try {
      const anchor = adapter.findAnchor(document);
      const prevOverlay = state.nativeOverlayOpen;
      const hadAnchor = Boolean(state.anchor);
      state.anchor = anchor;
      state.nativeOverlayOpen = adapter.hasActiveOverlay(document, anchor);
      const overlayChanged = state.nativeOverlayOpen !== prevOverlay;
      const themeChanged = syncTheme();
      let mountChanged = false;

      if (!anchor) {
        resizeObserver?.disconnect();
        observedContainer = null;
        observedShell = null;
        observedModeBar = null;
        if (hadAnchor || themeChanged || overlayChanged) renderAll();
        return;
      }

      if (
        anchor.composerContainer !== observedContainer ||
        anchor.composerShell !== observedShell ||
        anchor.modeBar !== observedModeBar
      ) {
        resizeObserver?.disconnect();
        observedContainer = anchor.composerContainer;
        observedShell = anchor.composerShell;
        observedModeBar = anchor.modeBar;
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
            const layout = computePlacementLayout(state.anchor);
            const pa = layout?.popupAnchor;
            const key = pa
              ? `${layout.placement}|${Math.round(pa.left)}|${Math.round(pa.top ?? 0)}|${Math.round(pa.bottom)}|${Math.round(pa.width)}`
              : '';
            if (key !== lastGeomKey) {
              lastGeomKey = key;
              renderAll();
            }
          });
          resizeObserver.observe(anchor.composerContainer);
          if (anchor.composerShell !== anchor.composerContainer) {
            resizeObserver.observe(anchor.composerShell);
          }
          if (anchor.modeBar) {
            resizeObserver.observe(anchor.modeBar);
          }
          let ancestor: HTMLElement | null = anchor.composerShell.parentElement;
          for (let depth = 0; depth < 3 && ancestor && ancestor !== document.body; depth += 1) {
            resizeObserver.observe(ancestor);
            ancestor = ancestor.parentElement;
          }
        }
        mountChanged = true;
      }

      const nextLayout = computePlacementLayout(anchor);
      const pa = nextLayout?.popupAnchor;
      const nextGeomKey = pa
        ? `${nextLayout.placement}|${nextLayout.triggerStyle.left ?? ''}|${nextLayout.triggerStyle.top ?? ''}|${nextLayout.triggerStyle.bottom ?? ''}|${Math.round(pa.left)}|${Math.round(pa.top ?? 0)}|${Math.round(pa.bottom)}|${Math.round(pa.width)}`
        : '';
      const geomChanged = nextGeomKey !== lastGeomKey;
      lastGeomKey = nextGeomKey;

      if (mountChanged || themeChanged || overlayChanged || geomChanged) {
        renderAll();
      }
      syncDiscoveredGems();
    } catch {
      // Silent circuit breaker
    }
  };

  const syncDiscoveredGems = () => {
    if (!storeLoaded || !adapter.discoverGems) return;
    const discovered = adapter.discoverGems(document);
    if (discovered.length === 0) return;
    const merged = mergeDiscoveredGems(state.records, discovered);
    if (!merged.changed) return;

    state.records = merged.skills;
    state.items = merged.skills.map(toSkillItem);
    renderAll();
    void saveExtensionStore({
      version: 1,
      initialized: true,
      skills: merged.skills,
      config: state.config,
    }).catch(() => {});
  };

  const scheduleMountCheck = () => {
    if (rafScheduled) return;
    rafScheduled = true;
    requestAnimationFrame(() => {
      rafScheduled = false;
      ensureMounted();
    });
  };

  const scheduleOverlayCheck = () => {
    if (overlayRafScheduled || rafScheduled) return;
    overlayRafScheduled = true;
    requestAnimationFrame(() => {
      overlayRafScheduled = false;
      const next = adapter.hasActiveOverlay(document, state.anchor);
      if (next !== state.nativeOverlayOpen) {
        state.nativeOverlayOpen = next;
        renderAll();
      }
    });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === '/' || e.code === 'Slash')) {
      e.preventDefault();
      e.stopPropagation();
      togglePopup();
    } else if (e.key === 'Escape' && state.isOpen) {
      e.preventDefault();
      closePopup(true);
    }
  };
  window.addEventListener('keydown', onKeyDown, true);

  const onDocMouseDown = (e: MouseEvent) => {
    if (!state.isOpen) return;
    const path = e.composedPath?.() ?? [];
    const inside = path.some(
      (node) =>
        node === popupPortal.host ||
        (node instanceof HTMLElement && node.hasAttribute('data-skilldeck-root')),
    );
    if (!inside) {
      closePopup(false);
    }
  };
  document.addEventListener('mousedown', onDocMouseDown, true);

  const onResizeOrScroll = () => {
    if (state.isOpen || state.anchor) ensureMounted();
  };
  window.addEventListener('resize', onResizeOrScroll);
  window.addEventListener('scroll', onResizeOrScroll, { capture: true, passive: true });
  document.addEventListener('transitionend', onResizeOrScroll, true);

  const bodyObserver = new MutationObserver((records) => {
    if (records.every(isOwnSkillDeckMutation)) return;
    if (records.every((r) => r.type === 'attributes') && state.anchor?.composerContainer.isConnected) {
      scheduleOverlayCheck();
      return;
    }
    scheduleMountCheck();
  });
  bodyObserver.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-expanded', 'data-state', 'aria-hidden', 'open', 'class'],
  });

  const applyStore = (store: { skills: PromptSkillRecord[]; config: SkillDeckConfig }) => {
    storeLoaded = true;
    state.records = store.skills;
    state.items = store.skills.map(toSkillItem);
    state.config = store.config;
    renderAll();
    syncDiscoveredGems();
  };

  const unsubscribeStore = subscribeExtensionStore((nextStore) => {
    applyStore(nextStore);
  });

  ensureMounted();
  void loadExtensionStore().then(applyStore).catch(() => {});

  return () => {
    unsubscribeStore();
    bodyObserver.disconnect();
    resizeObserver?.disconnect();
    window.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('mousedown', onDocMouseDown, true);
    window.removeEventListener('resize', onResizeOrScroll);
    window.removeEventListener('scroll', onResizeOrScroll, true);
    document.removeEventListener('transitionend', onResizeOrScroll, true);
    popupPortal.host.remove();
    winFlag.__SKILLDECK_WEB_INIT__ = false;
  };
}

const isVitest =
  typeof process !== 'undefined' &&
  Boolean((process as { env?: Record<string, string | undefined> }).env?.VITEST);

if (typeof window !== 'undefined' && typeof document !== 'undefined' && !isVitest) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => bootstrapGeminiWebExtension(), { once: true });
  } else {
    bootstrapGeminiWebExtension();
  }
}

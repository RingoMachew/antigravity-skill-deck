import { render } from 'preact';
import {
  buildQuickBarItems,
  DEFAULT_CONFIG,
  listLocales,
  recordSkillUsageInConfig,
  registerLocale,
  resolveLocale,
  setLastTabInConfig,
  setLocaleInConfig,
  toggleCollapsedPluginInConfig,
  toggleHiddenPluginInConfig,
  togglePinInConfig,
  toggleQuickBarCollapsedInConfig,
  type CategoryId,
  type LocaleMeta,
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
  findComposerAnchor,
  hasActiveNativeOverlay,
  inferWorkspacePathFromPage,
  type ComposerAnchor,
} from './domAnchor.js';
import {
  enqueueSkillInsertion,
  observeComposerSkills,
  readActiveSkillsFromComposer,
} from './composerBridge.js';

interface RuntimeState {
  isOpen: boolean;
  items: SkillItem[];
  config: SkillDeckConfig;
  activeSkills: string[];
  theme: 'light' | 'dark';
  anchor: ComposerAnchor | null;
  availableLocales: LocaleMeta[];
  nativeOverlayOpen: boolean;
}

export function detectRendererLocale(doc: Document = document): string {
  const htmlLang = doc.documentElement?.lang?.trim();
  if (htmlLang) return htmlLang;
  if (typeof navigator !== 'undefined' && navigator.language) {
    return navigator.language;
  }
  return 'en';
}

export function detectHostTheme(doc: Document = document): 'light' | 'dark' {
  const html = doc.documentElement;
  const body = doc.body;
  const attr = (
    (html?.getAttribute('data-theme') ?? '') +
    ' ' +
    (html?.getAttribute('data-color-mode') ?? '') +
    ' ' +
    (html?.className ?? '') +
    ' ' +
    (body?.getAttribute('data-theme') ?? '') +
    ' ' +
    (body?.className ?? '')
  ).toLowerCase();

  if (attr.includes('dark')) return 'dark';
  if (attr.includes('light')) return 'light';

  const bg = doc.defaultView?.getComputedStyle?.(body || html)?.backgroundColor ?? '';
  const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (m) {
    const r = Number(m[1]);
    const g = Number(m[2]);
    const b = Number(m[3]);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance < 0.45 ? 'dark' : 'light';
  }
  return doc.defaultView?.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function isOwnSkillDeckMutation(record: MutationRecord): boolean {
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

function createShadowHost(tag: 'span' | 'div', marker: string): {
  host: HTMLElement;
  mountPoint: HTMLElement;
} {
  const host = document.createElement(tag);
  host.setAttribute('data-skilldeck-root', marker);
  if (tag === 'span') {
    host.style.display = 'inline-flex';
    host.style.alignItems = 'center';
    host.style.marginLeft = '2px';
  }
  const shadow = host.attachShadow({ mode: 'open' });
  const styleEl = document.createElement('style');
  styleEl.textContent = SKILLDECK_STYLES;
  const mountPoint = document.createElement('div');
  mountPoint.style.display = tag === 'span' ? 'inline-flex' : 'contents';
  shadow.appendChild(styleEl);
  shadow.appendChild(mountPoint);
  return { host, mountPoint };
}

function computeAnchorRect(anchor: ComposerAnchor | null): PopupAnchorRect | null {
  if (!anchor) return null;
  const target = anchor.composerShell?.isConnected
    ? anchor.composerShell
    : anchor.composerContainer;
  if (!target.isConnected) return null;
  const rect = target.getBoundingClientRect();
  if (rect.width < 120) return null;
  return {
    left: rect.left,
    bottom: Math.max(12, window.innerHeight - rect.top),
    width: rect.width,
  };
}

export function bootstrapSkillDeckRenderer(): (() => void) | void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__SKILLDECK_INITIALIZED__) return;
  window.__SKILLDECK_INITIALIZED__ = true;
  window.__SKILLDECK_STATE__ = {
    status: 'initializing',
    anchorFound: false,
    composerFound: false,
  };

  const bridge = window.__SKILLDECK_BRIDGE__;

  const state: RuntimeState = {
    isOpen: false,
    items: [],
    config: { ...DEFAULT_CONFIG },
    activeSkills: [],
    theme: detectHostTheme(document),
    anchor: null,
    availableLocales: listLocales(),
    nativeOverlayOpen: false,
  };

  let triggerHost: HTMLElement | null = null;
  let triggerMount: HTMLElement | null = null;
  let stopComposerObserver: (() => void) | null = null;
  let composerResizeObserver: ResizeObserver | null = null;
  let observedContainer: HTMLElement | null = null;
  let observedShell: HTMLElement | null = null;
  let lastAnchorGeomKey = '';
  let rafScheduled = false;
  let overlayRafScheduled = false;

  const popupPortal = createShadowHost('div', 'popup-portal');
  document.body.appendChild(popupPortal.host);

  // Only update data-theme attribute when it actually changes to prevent MutationObserver loops
  const syncThemeAttr = (): boolean => {
    const nextTheme = detectHostTheme(document);
    const changed = nextTheme !== state.theme;
    state.theme = nextTheme;
    if (popupPortal.host.getAttribute('data-theme') !== nextTheme) {
      popupPortal.host.setAttribute('data-theme', nextTheme);
    }
    if (triggerHost && triggerHost.getAttribute('data-theme') !== nextTheme) {
      triggerHost.setAttribute('data-theme', nextTheme);
    }
    return changed;
  };

  const persistConfig = (next: SkillDeckConfig) => {
    state.config = next;
    renderAll();
    if (bridge) {
      void bridge.saveConfig(next).catch(() => {});
    }
  };

  const applyCustomLocales = (summary: { customLocales?: Parameters<typeof registerLocale>[0][] }) => {
    if (summary.customLocales && summary.customLocales.length > 0) {
      for (const pack of summary.customLocales) {
        registerLocale(pack);
      }
      state.availableLocales = listLocales();
    }
  };

  const refreshSkills = async () => {
    if (!bridge) return;
    try {
      const workspaceDir = inferWorkspacePathFromPage(document);
      const summary = await bridge.scan({
        ...(workspaceDir ? { workspaceDir } : {}),
        activeTitle: document.title,
      });
      applyCustomLocales(summary);
      state.items = summary.items;
      renderAll();
    } catch {
      // Non-fatal
    }
  };

  const loadInitialData = async () => {
    if (!bridge) return;
    try {
      const workspaceDir = inferWorkspacePathFromPage(document);
      const [cfg, summary] = await Promise.all([
        bridge.getConfig(),
        bridge.scan({
          ...(workspaceDir ? { workspaceDir } : {}),
          activeTitle: document.title,
        }),
      ]);
      applyCustomLocales(summary);
      state.config = cfg;
      state.items = summary.items;
      renderAll();
    } catch {
      // Keep defaults
    }
  };

  const closePopup = (restoreFocus = true) => {
    if (!state.isOpen) return;
    state.isOpen = false;
    renderAll();
    if (restoreFocus && state.anchor?.composerInput.isConnected) {
      state.anchor.composerInput.focus();
    }
  };

  const openPopup = () => {
    syncThemeAttr();
    state.isOpen = true;
    renderAll();
    void refreshSkills();
  };

  const togglePopup = () => {
    if (state.isOpen) {
      closePopup(true);
    } else {
      openPopup();
    }
  };

  const handleSelectSkill = (item: SkillItem, keepOpen: boolean) => {
    const target = state.anchor?.composerInput.isConnected
      ? state.anchor.composerInput
      : findComposerAnchor(document)?.composerInput;

    if (target) {
      const knownCommands = state.items.map((i) => i.command);
      void enqueueSkillInsertion(target, item.command, {
        focusTarget: !keepOpen,
        prefix: item.insertPrefix ?? '/',
        knownCommands,
      })
        .then((res) => {
          if (res.inserted) {
            persistConfig(recordSkillUsageInConfig(state.config, item.command));
          }
          state.activeSkills = readActiveSkillsFromComposer(target, knownCommands);
          renderAll();
        })
        .catch(() => {
          state.activeSkills = readActiveSkillsFromComposer(target, knownCommands);
          renderAll();
        });
    }
  };

  const renderAll = () => {
    syncThemeAttr();
    const effectiveLocale = resolveLocale(state.config.locale, detectRendererLocale(document));
    const anchorRect = computeAnchorRect(state.anchor);
    const quickBarEntries = buildQuickBarItems(state.items, state.config);
    const quickBarRendered =
      !state.nativeOverlayOpen && Boolean(anchorRect) && quickBarEntries.length > 0;
    const popupBottomOffset = quickBarRendered
      ? state.config.quickBarCollapsed
        ? QUICK_BAR_COLLAPSED_STACK_OFFSET
        : QUICK_BAR_STACK_OFFSET
      : 0;

    if (triggerMount && triggerHost?.isConnected) {
      render(
        <TriggerButton
          isOpen={state.isOpen}
          activeSkillCount={state.activeSkills.length}
          locale={effectiveLocale}
          onToggle={togglePopup}
        />,
        triggerMount,
      );
    }

    render(
      <>
        <QuickPinBar
          visible={!state.nativeOverlayOpen}
          entries={quickBarEntries}
          activeSkillsInInput={state.activeSkills}
          collapsed={state.config.quickBarCollapsed}
          anchorRect={anchorRect}
          locale={effectiveLocale}
          onSelectSkill={(item, keepOpen) => handleSelectSkill(item, keepOpen)}
          onToggleCollapse={() =>
            persistConfig(toggleQuickBarCollapsedInConfig(state.config))
          }
        />
        <SkillPopup
          isOpen={state.isOpen}
          items={state.items}
          config={state.config}
          activeSkillsInInput={state.activeSkills}
          anchorRect={anchorRect}
          bottomOffset={popupBottomOffset}
          locale={effectiveLocale}
          localePreference={state.config.locale}
          availableLocales={state.availableLocales}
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
          onClose={() => closePopup(true)}
        />
      </>,
      popupPortal.mountPoint,
    );
  };

  const ensureMounted = () => {
    try {
      const anchor = findComposerAnchor(document);
      const prevInput = state.anchor?.composerInput;
      const prevPlus = state.anchor?.plusButton;
      const prevStateStatus = window.__SKILLDECK_STATE__?.status;
      const prevOverlayOpen = state.nativeOverlayOpen;
      state.anchor = anchor;
      state.nativeOverlayOpen = hasActiveNativeOverlay(document, anchor);
      const overlayChanged = state.nativeOverlayOpen !== prevOverlayOpen;

      const themeChanged = syncThemeAttr();
      let mountChanged = false;

      if (!anchor) {
        composerResizeObserver?.disconnect();
        observedContainer = null;
        observedShell = null;
        window.__SKILLDECK_STATE__ = {
          status: 'degraded-shortcut-only',
          anchorFound: false,
          composerFound: false,
          nativeOverlayOpen: state.nativeOverlayOpen,
        };
        if (themeChanged || overlayChanged || prevStateStatus !== 'degraded-shortcut-only') {
          renderAll();
        }
        return;
      }

      if (anchor.composerContainer !== observedContainer || anchor.composerShell !== observedShell) {
        composerResizeObserver?.disconnect();
        observedContainer = anchor.composerContainer;
        observedShell = anchor.composerShell;
        if (typeof ResizeObserver !== 'undefined') {
          composerResizeObserver = new ResizeObserver(() => {
            const rect = computeAnchorRect(state.anchor);
            const nextKey = rect
              ? `${Math.round(rect.left)}|${Math.round(rect.bottom)}|${Math.round(rect.width)}`
              : '';
            if (nextKey !== lastAnchorGeomKey) {
              lastAnchorGeomKey = nextKey;
              renderAll();
            }
          });
          composerResizeObserver.observe(anchor.composerContainer);
          if (anchor.composerShell !== anchor.composerContainer) {
            composerResizeObserver.observe(anchor.composerShell);
          }
          // Observe enclosing layout columns up to 3 levels so sidebar open/close
          // (which shifts composer left without resizing composer width) triggers re-alignment.
          let ancestor: HTMLElement | null = anchor.composerShell.parentElement;
          for (let depth = 0; depth < 3 && ancestor && ancestor !== document.body; depth += 1) {
            composerResizeObserver.observe(ancestor);
            ancestor = ancestor.parentElement;
          }
        }
      }

      const inputChanged = anchor.composerInput !== prevInput;
      if (inputChanged) {
        stopComposerObserver?.();
        stopComposerObserver = observeComposerSkills(
          anchor.composerInput,
          (skills) => {
            state.activeSkills = skills;
            renderAll();
          },
          () => state.items.map((i) => i.command),
        );
      }

      if (anchor.plusButton) {
        const existingNext = anchor.plusButton.nextElementSibling;
        const alreadyRightAfterPlus =
          existingNext && existingNext.getAttribute('data-skilldeck-root') === 'trigger-btn';

        if (!alreadyRightAfterPlus || anchor.plusButton !== prevPlus) {
          triggerHost?.remove();
          const created = createShadowHost('span', 'trigger-btn');
          triggerHost = created.host;
          triggerMount = created.mountPoint;
          triggerHost.setAttribute('data-theme', state.theme);
          anchor.plusButton.insertAdjacentElement('afterend', triggerHost);
          mountChanged = true;
        }

        window.__SKILLDECK_STATE__ = {
          status: 'mounted',
          anchorFound: true,
          composerFound: true,
          nativeOverlayOpen: state.nativeOverlayOpen,
        };
      } else {
        window.__SKILLDECK_STATE__ = {
          status: 'degraded-shortcut-only',
          anchorFound: false,
          composerFound: true,
          nativeOverlayOpen: state.nativeOverlayOpen,
        };
      }

      const rect = computeAnchorRect(anchor);
      const nextGeomKey = rect
        ? `${Math.round(rect.left)}|${Math.round(rect.bottom)}|${Math.round(rect.width)}`
        : '';
      const geomChanged = nextGeomKey !== lastAnchorGeomKey;
      lastAnchorGeomKey = nextGeomKey;

      const statusChanged = prevStateStatus !== window.__SKILLDECK_STATE__?.status;
      if (mountChanged || inputChanged || themeChanged || statusChanged || overlayChanged || geomChanged) {
        renderAll();
      }
    } catch {
      window.__SKILLDECK_STATE__ = {
        status: 'degraded-shortcut-only',
        anchorFound: false,
        composerFound: false,
      };
    }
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
      const nextOverlayOpen = hasActiveNativeOverlay(document, state.anchor);
      if (nextOverlayOpen !== state.nativeOverlayOpen) {
        state.nativeOverlayOpen = nextOverlayOpen;
        if (window.__SKILLDECK_STATE__) {
          window.__SKILLDECK_STATE__.nativeOverlayOpen = nextOverlayOpen;
        }
        renderAll();
      }
    });
  };

  const onWindowKeyDown = (e: KeyboardEvent) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === '/' || e.code === 'Slash')) {
      e.preventDefault();
      e.stopPropagation();
      togglePopup();
    } else if (e.key === 'Escape' && state.isOpen) {
      e.preventDefault();
      closePopup(true);
    }
  };
  window.addEventListener('keydown', onWindowKeyDown, true);

  const onDocMouseDown = (e: MouseEvent) => {
    if (!state.isOpen) return;
    const path = e.composedPath?.() ?? [];
    const clickedInside = path.some(
      (node) =>
        node === popupPortal.host ||
        node === triggerHost ||
        (node instanceof HTMLElement && node.hasAttribute('data-skilldeck-root')),
    );
    if (!clickedInside) {
      closePopup(false);
    }
  };
  document.addEventListener('mousedown', onDocMouseDown, true);

  const onResizeOrTransition = () => {
    if (state.isOpen || state.anchor) ensureMounted();
  };
  window.addEventListener('resize', onResizeOrTransition);
  window.addEventListener('scroll', onResizeOrTransition, { capture: true, passive: true });
  document.addEventListener('transitionend', onResizeOrTransition, true);

  const bodyObserver = new MutationObserver((records) => {
    if (records.every(isOwnSkillDeckMutation)) return;
    const allAttributes = records.every((r) => r.type === 'attributes');
    if (allAttributes && state.anchor?.composerContainer.isConnected) {
      scheduleOverlayCheck();
      return;
    }
    scheduleMountCheck();
  });
  bodyObserver.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-expanded', 'data-state', 'aria-hidden', 'open', 'aria-activedescendant'],
  });

  const htmlThemeObserver = new MutationObserver(() => {
    if (syncThemeAttr()) {
      renderAll();
    }
  });
  htmlThemeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'data-theme', 'data-color-mode'],
  });
  htmlThemeObserver.observe(document.body, {
    attributes: true,
    attributeFilter: ['class', 'data-theme', 'data-color-mode'],
  });

  ensureMounted();
  void loadInitialData();

  return () => {
    bodyObserver.disconnect();
    htmlThemeObserver.disconnect();
    composerResizeObserver?.disconnect();
    stopComposerObserver?.();
    window.removeEventListener('keydown', onWindowKeyDown, true);
    document.removeEventListener('mousedown', onDocMouseDown, true);
    window.removeEventListener('resize', onResizeOrTransition);
    window.removeEventListener('scroll', onResizeOrTransition, true);
    document.removeEventListener('transitionend', onResizeOrTransition, true);
    triggerHost?.remove();
    popupPortal.host.remove();
    window.__SKILLDECK_INITIALIZED__ = false;
  };
}

const isVitestEnv =
  typeof process !== 'undefined' && Boolean((process as { env?: Record<string, string | undefined> }).env?.VITEST);

if (
  typeof document !== 'undefined' &&
  typeof window !== 'undefined' &&
  !window.__SKILLDECK_TEST_MANUAL__ &&
  !isVitestEnv
) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => bootstrapSkillDeckRenderer(), { once: true });
  } else {
    bootstrapSkillDeckRenderer();
  }
}

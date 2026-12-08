// @vitest-environment happy-dom
import { render } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_CONFIG,
  registerLocale,
  unregisterCustomLocales,
  type SkillItem,
} from '@skilldeck/core';
import {
  computeClampedPopupStyle,
  computeQuickBarStyle,
  QuickPinBar,
  resolvePopupKeyAction,
  SkillPopup,
  TriggerButton,
} from '../src/index.js';

const ITEMS: SkillItem[] = [
  {
    id: 'user:tdd',
    command: 'tdd',
    insertPrefix: '/',
    name: 'tdd',
    description: 'Strict TDD workflow',
    sourceKind: 'user-global',
    category: 'my-skills',
    sourceLabel: '全局技能',
    iconKind: 'user',
  },
  {
    id: 'builtin:plan',
    command: 'plan',
    insertPrefix: '/',
    name: 'plan',
    description: 'Create implementation plan',
    sourceKind: 'builtin-command',
    category: 'builtin',
    sourceLabel: '内置指令',
    iconKind: 'builtin',
  },
  {
    id: 'mcp:plugin:canva:canva',
    command: 'canva_canva',
    insertPrefix: '@',
    name: 'canva_canva',
    description: 'Canva MCP tools',
    sourceKind: 'mcp-server',
    category: 'plugins',
    sourceLabel: 'Canva',
    pluginId: 'canva',
    pluginDisplayName: 'Canva',
    iconKind: 'mcp',
  },
];

let mountedContainer: HTMLElement | null = null;
afterEach(() => {
  unregisterCustomLocales();
  if (mountedContainer) {
    render(null, mountedContainer);
    mountedContainer.remove();
    mountedContainer = null;
  }
});

describe('keyboard state machine', () => {
  it('switches tabs with Tab / Shift+Tab and Left / Right when query is empty', () => {
    const base = {
      activeTab: 'my-skills' as const,
      selectedIndex: 0,
      visibleItems: ITEMS,
      searchQuery: '',
    };

    expect(resolvePopupKeyAction({ key: 'Tab' }, base)).toEqual({
      type: 'switch-tab',
      nextTab: 'builtin',
    });
    expect(resolvePopupKeyAction({ key: 'Tab', shiftKey: true }, base)).toEqual({
      type: 'switch-tab',
      nextTab: 'all',
    });
    expect(resolvePopupKeyAction({ key: 'ArrowRight' }, base)).toEqual({
      type: 'switch-tab',
      nextTab: 'builtin',
    });
    expect(
      resolvePopupKeyAction({ key: 'ArrowRight' }, { ...base, searchQuery: 'td' }),
    ).toEqual({ type: 'none' });
  });

  it('navigates items cyclically and distinguishes Enter vs Shift+Enter', () => {
    const base = {
      activeTab: 'my-skills' as const,
      selectedIndex: 0,
      visibleItems: ITEMS,
      searchQuery: '',
    };

    expect(resolvePopupKeyAction({ key: 'ArrowDown' }, base)).toEqual({
      type: 'move-selection',
      nextIndex: 1,
    });
    expect(resolvePopupKeyAction({ key: 'ArrowUp' }, base)).toEqual({
      type: 'move-selection',
      nextIndex: 2,
    });
    expect(resolvePopupKeyAction({ key: 'Enter' }, base)).toEqual({
      type: 'select-item',
      item: ITEMS[0],
      keepOpen: false,
    });
    expect(resolvePopupKeyAction({ key: 'Enter', shiftKey: true }, base)).toEqual({
      type: 'select-item',
      item: ITEMS[0],
      keepOpen: true,
    });
    expect(resolvePopupKeyAction({ key: 'Escape' }, base)).toEqual({
      type: 'close',
    });
    expect(resolvePopupKeyAction({ key: 'p', altKey: true }, base)).toEqual({
      type: 'toggle-pin',
      item: ITEMS[0],
    });
  });
});

describe('TriggerButton & SkillPopup rendering and IME/focus/clamping', () => {
  it('renders status dot on TriggerButton when activeSkillCount > 0', () => {
    const container = document.createElement('div');
    render(<TriggerButton isOpen={false} activeSkillCount={2} onToggle={() => {}} />, container);
    expect(container.querySelector('.sd-trigger-dot')).not.toBeNull();

    render(<TriggerButton isOpen={true} activeSkillCount={0} onToggle={() => {}} />, container);
    expect(container.querySelector('.sd-trigger-dot')).toBeNull();
    expect(container.querySelector('.sd-trigger-btn')?.getAttribute('data-open')).toBe('true');
  });

  it('renders 4 sticky tabs and invokes onSelectSkill when clicking a row', () => {
    mountedContainer = document.createElement('div');
    document.body.appendChild(mountedContainer);
    const onSelectSkill = vi.fn();
    const onClose = vi.fn();

    render(
      <SkillPopup
        isOpen={true}
        items={ITEMS}
        config={DEFAULT_CONFIG}
        activeSkillsInInput={[]}
        anchorRect={{ left: 20, bottom: 80, width: 600 }}
        locale="zh-CN"
        onSelectSkill={onSelectSkill}
        onChangeTab={() => {}}
        onTogglePin={() => {}}
        onToggleCollapsePlugin={() => {}}
        onToggleHidePlugin={() => {}}
        onClose={onClose}
      />,
      mountedContainer,
    );

    const tabs = Array.from(mountedContainer.querySelectorAll('[role="tab"]')).map((el) => el.textContent);
    expect(tabs).toEqual(['我的技能', '内置指令', '插件 / MCP', '全部']);

    const row = mountedContainer.querySelector<HTMLElement>('.sd-row');
    expect(row?.textContent).toContain('/tdd');
    row?.click();
    expect(onSelectSkill).toHaveBeenCalledWith(ITEMS[0], false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ignores IME composing Enter and preserves focus inside search input on Shift+Enter', () => {
    mountedContainer = document.createElement('div');
    document.body.appendChild(mountedContainer);
    const onSelectSkill = vi.fn();
    const onClose = vi.fn();

    render(
      <SkillPopup
        isOpen={true}
        items={ITEMS}
        config={DEFAULT_CONFIG}
        activeSkillsInInput={[]}
        anchorRect={{ left: 20, bottom: 80, width: 600 }}
        locale="zh-CN"
        onSelectSkill={onSelectSkill}
        onChangeTab={() => {}}
        onTogglePin={() => {}}
        onToggleCollapsePlugin={() => {}}
        onToggleHidePlugin={() => {}}
        onClose={onClose}
      />,
      mountedContainer,
    );

    const searchInput = mountedContainer.querySelector<HTMLInputElement>('.sd-search-input')!;
    searchInput.focus();

    // IME Enter must NOT select or close
    const imeEnter = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true });
    searchInput.dispatchEvent(imeEnter);
    expect(onSelectSkill).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    // Shift+Enter selects with keepOpen=true and keeps popup open + search focused
    const shiftEnter = new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true });
    searchInput.dispatchEvent(shiftEnter);
    expect(onSelectSkill).toHaveBeenCalledWith(ITEMS[0], true);
    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(searchInput);
  });

  it('renders @ prefix and MCP badge for MCP items, and clamps popup inside narrow viewport', () => {
    mountedContainer = document.createElement('div');
    document.body.appendChild(mountedContainer);

    render(
      <SkillPopup
        isOpen={true}
        items={ITEMS}
        config={{ ...DEFAULT_CONFIG, lastTab: 'plugins' }}
        activeSkillsInInput={[]}
        anchorRect={{ left: 260, bottom: 80, width: 500 }}
        onSelectSkill={() => {}}
        onChangeTab={() => {}}
        onTogglePin={() => {}}
        onToggleCollapsePlugin={() => {}}
        onToggleHidePlugin={() => {}}
        onClose={() => {}}
      />,
      mountedContainer,
    );

    const rowText = mountedContainer.querySelector('.sd-row')?.textContent ?? '';
    expect(rowText).toContain('@canva_canva');
    expect(mountedContainer.querySelector('.sd-row-mcp-pill')?.textContent).toBe('MCP');

    const clamped = computeClampedPopupStyle({ left: 260, bottom: 80, width: 500 }, 420);
    expect(parseInt(clamped.width!, 10)).toBeLessThanOrEqual(420 - 16);
    expect(parseInt(clamped.left!, 10) + parseInt(clamped.width!, 10)).toBeLessThanOrEqual(420 - 8);

    const stacked = computeClampedPopupStyle({ left: 100, bottom: 160, width: 560 }, 1280, 900, 34);
    expect(stacked.bottom).toBe(`${160 + 6 + 34}px`);
    expect(parseInt(stacked.maxHeight!, 10)).toBeLessThanOrEqual(480);

    const shortAnchor = { left: 100, bottom: 300, width: 560 };
    const shortQuickBar = computeQuickBarStyle(shortAnchor, 1280, 500);
    const shortViewport = computeClampedPopupStyle(shortAnchor, 1280, 500, 34);
    expect(parseInt(shortViewport.bottom!, 10)).toBeGreaterThanOrEqual(
      parseInt(shortQuickBar.bottom!, 10) + 34,
    );
    expect(parseInt(shortViewport.bottom!, 10)).toBeLessThanOrEqual(500 - 132);
    expect(parseInt(shortViewport.maxHeight!, 10)).toBeGreaterThanOrEqual(120);

    const downward = computeClampedPopupStyle(
      { left: 120, top: 422, bottom: 600, width: 600, placement: 'down' },
      1280,
      900,
    );
    expect(downward.top).toBe('428px');
    expect(downward.bottom).toBeUndefined();
    expect(parseInt(downward.maxHeight!, 10)).toBeLessThanOrEqual(480);
  });

  it('passes through internal handover Tab events on window without switching tabs, while normal Tab switches tabs', async () => {
    mountedContainer = document.createElement('div');
    document.body.appendChild(mountedContainer);
    const onChangeTab = vi.fn();

    render(
      <SkillPopup
        isOpen={true}
        items={ITEMS}
        config={DEFAULT_CONFIG}
        activeSkillsInInput={[]}
        anchorRect={{ left: 20, bottom: 80, width: 600 }}
        onSelectSkill={() => {}}
        onChangeTab={onChangeTab}
        onTogglePin={() => {}}
        onToggleCollapsePlugin={() => {}}
        onToggleHidePlugin={() => {}}
        onClose={() => {}}
      />,
      mountedContainer,
    );

    // Wait for Preact useEffect (scheduled via requestAnimationFrame) to attach window listener
    await new Promise((r) => setTimeout(r, 25));

    const searchInput = mountedContainer.querySelector<HTMLInputElement>('.sd-search-input')!;
    searchInput.focus();

    // 1. Internal handover Tab event dispatched on window must pass through untouched
    const internalTab = new KeyboardEvent('keydown', {
      key: 'Tab',
      code: 'Tab',
      bubbles: true,
      cancelable: true,
    });
    (internalTab as unknown as Record<symbol, boolean>)[Symbol.for('skilldeck.internalHandoverKey')] = true;
    window.dispatchEvent(internalTab);

    expect(onChangeTab).not.toHaveBeenCalled();
    expect(internalTab.defaultPrevented).toBe(false);

    // 2. Normal Tab event still switches tabs as expected
    const normalTab = new KeyboardEvent('keydown', {
      key: 'Tab',
      code: 'Tab',
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(normalTab);

    expect(onChangeTab).toHaveBeenCalledTimes(1);
    expect(onChangeTab).toHaveBeenCalledWith('builtin');
    expect(normalTab.defaultPrevented).toBe(true);
  });

  it('renders localized English UI and supports 2-locale direct toggle & >=3-locale upward menu', async () => {
    mountedContainer = document.createElement('div');
    document.body.appendChild(mountedContainer);
    const onChangeLocale = vi.fn();

    // 1. 2 locales (zh-CN + en): rendering in 'en' shows English tabs & single-click switches to zh-CN
    render(
      <SkillPopup
        isOpen={true}
        items={ITEMS}
        config={DEFAULT_CONFIG}
        activeSkillsInInput={[]}
        anchorRect={{ left: 20, bottom: 80, width: 600 }}
        locale="en"
        localePreference="en"
        onSelectSkill={() => {}}
        onChangeTab={() => {}}
        onChangeLocale={onChangeLocale}
        onTogglePin={() => {}}
        onToggleCollapsePlugin={() => {}}
        onToggleHidePlugin={() => {}}
        onClose={() => {}}
      />,
      mountedContainer,
    );

    const enTabs = Array.from(mountedContainer.querySelectorAll('[role="tab"]')).map((el) => el.textContent);
    expect(enTabs).toEqual(['My Skills', 'Built-in', 'Plugins / MCP', 'All']);

    const langBtn = mountedContainer.querySelector<HTMLButtonElement>('.sd-lang-btn')!;
    expect(langBtn.textContent?.trim()).toBe('EN');
    langBtn.click();
    expect(onChangeLocale).toHaveBeenCalledWith('zh-CN');

    // 2. >= 3 locales: clicking .sd-lang-btn opens upward menu with Auto + all registered locales
    onChangeLocale.mockClear();
    render(null, mountedContainer);
    registerLocale({
      meta: { code: 'ja', nativeName: '日本語', shortLabel: 'JA', fallback: 'en' },
      messages: { 'tab.mySkills': 'マイスキル' },
    });

    render(
      <SkillPopup
        isOpen={true}
        items={ITEMS}
        config={DEFAULT_CONFIG}
        activeSkillsInInput={[]}
        anchorRect={{ left: 20, bottom: 80, width: 600 }}
        locale="ja"
        localePreference="auto"
        onSelectSkill={() => {}}
        onChangeTab={() => {}}
        onChangeLocale={onChangeLocale}
        onTogglePin={() => {}}
        onToggleCollapsePlugin={() => {}}
        onToggleHidePlugin={() => {}}
        onClose={() => {}}
      />,
      mountedContainer,
    );

    await new Promise((r) => setTimeout(r, 25));
    const langBtn3 = mountedContainer.querySelector<HTMLButtonElement>('.sd-lang-btn')!;
    langBtn3.click();
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 20)));

    const menuOptions = Array.from(mountedContainer.querySelectorAll<HTMLButtonElement>('.sd-lang-option'));
    expect(menuOptions.length).toBeGreaterThanOrEqual(4); // auto + zh-CN + en + ja
    expect(menuOptions[0]?.textContent).toContain('Auto');

    menuOptions[0]?.click();
    expect(onChangeLocale).toHaveBeenCalledWith('auto');
  });

  it('renders minimal transparent QuickPinBar with icon + label pills (no star button), collapse, and hides when visible=false', () => {
    mountedContainer = document.createElement('div');
    document.body.appendChild(mountedContainer);
    const onSelectSkill = vi.fn();
    const onToggleCollapse = vi.fn();

    const entries = [
      { item: ITEMS[0]!, reason: 'pinned' as const, usageCount: 4 },
      { item: ITEMS[1]!, reason: 'frequent' as const, usageCount: 2 },
    ];

    render(
      <QuickPinBar
        visible={true}
        entries={entries}
        activeSkillsInInput={['tdd']}
        collapsed={false}
        anchorRect={{ left: 40, bottom: 100, width: 560 }}
        locale="en"
        onSelectSkill={onSelectSkill}
        onToggleCollapse={onToggleCollapse}
      />,
      mountedContainer,
    );

    const pills = Array.from(mountedContainer.querySelectorAll<HTMLButtonElement>('.sd-quickbar-pill'));
    expect(pills).toHaveLength(2);
    expect(pills[0]?.tagName).toBe('BUTTON');
    expect(pills[0]?.getAttribute('data-pinned')).toBe('true');
    expect(pills[0]?.getAttribute('data-active')).toBe('true');
    expect(pills[1]?.getAttribute('data-pinned')).toBe('false');
    // Minimal pill: icon + label only, no right-side star pin button
    expect(mountedContainer.querySelector('.sd-quickbar-pin')).toBeNull();
    expect(pills[0]?.querySelector('.sd-quickbar-icon')).not.toBeNull();
    expect(pills[0]?.querySelector('.sd-quickbar-label')?.textContent).toBe('/tdd');

    pills[1]!.click();
    expect(onSelectSkill).toHaveBeenCalledWith(ITEMS[1], false);

    // Clamps QuickPinBar bottom inside short viewports
    const clampedBar = computeQuickBarStyle({ left: 40, bottom: 800, width: 500 }, 1280, 600);
    expect(parseInt(clampedBar.bottom!, 10)).toBeLessThanOrEqual(600 - 34);

    const collapseBtn = mountedContainer.querySelector<HTMLButtonElement>('.sd-quickbar-toggle')!;
    collapseBtn.click();
    expect(onToggleCollapse).toHaveBeenCalledTimes(1);

    // Collapsed state shows compact expand pill without star accent
    render(
      <QuickPinBar
        visible={true}
        entries={entries}
        activeSkillsInInput={[]}
        collapsed={true}
        anchorRect={{ left: 40, bottom: 100, width: 560 }}
        locale="en"
        onSelectSkill={onSelectSkill}
        onToggleCollapse={onToggleCollapse}
      />,
      mountedContainer,
    );
    expect(mountedContainer.querySelector('.sd-quickbar-expand-btn')?.textContent).toContain('2');
    expect(mountedContainer.querySelector('.sd-quickbar-star-accent')).toBeNull();

    // Hidden when visible=false (e.g., native overlay is open)
    render(
      <QuickPinBar
        visible={false}
        entries={entries}
        activeSkillsInInput={[]}
        collapsed={false}
        anchorRect={{ left: 40, bottom: 100, width: 560 }}
        locale="en"
        onSelectSkill={onSelectSkill}
        onToggleCollapse={onToggleCollapse}
      />,
      mountedContainer,
    );
    expect(mountedContainer.querySelector('.sd-quickbar')).toBeNull();
  });
});

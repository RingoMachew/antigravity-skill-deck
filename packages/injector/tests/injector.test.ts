// @vitest-environment happy-dom
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG, type SkillDeckConfig } from '@skilldeck/core';
import {
  appendControlCenterDeckStats,
  enqueueSkillInsertion,
  findComposerAnchor,
  hasActiveNativeOverlay,
  hasSkillDeckShim,
  injectSkillDeckShim,
  insertSkillIntoComposer,
  insertSkillIntoComposerAsync,
  isAuthorizedIpcSender,
  isEligibleHubUrl,
  looksLikePlusSvg,
  MAIN_SHIM_BLOCK,
  PRELOAD_SHIM_BLOCK,
  readActiveSkillsFromComposer,
  readComposerText,
  sanitizeRendererScanRequest,
  stripSkillDeckShim,
} from '../src/index.js';
import { bootstrapSkillDeckRenderer, isOwnSkillDeckMutation } from '../src/rendererEntry.js';

afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-theme');
  window.__SKILLDECK_INITIALIZED__ = false;
  window.__SKILLDECK_TEST_MANUAL__ = false;
});

describe('shimTemplates', () => {
  it('injects idempotently and strips cleanly back to original content', () => {
    const original = '"use strict";\nconsole.log("hello");\n';
    const patched = injectSkillDeckShim(original, MAIN_SHIM_BLOCK);
    expect(hasSkillDeckShim(patched)).toBe(true);

    const patchedTwice = injectSkillDeckShim(patched, MAIN_SHIM_BLOCK);
    expect(patchedTwice).toBe(patched);

    const restored = stripSkillDeckShim(patchedTwice);
    expect(hasSkillDeckShim(restored)).toBe(false);
    expect(restored.trim()).toBe(original.trim());
  });

  it('preload shim only depends on electron contextBridge and ipcRenderer', () => {
    expect(PRELOAD_SHIM_BLOCK).toContain('contextBridge');
    expect(PRELOAD_SHIM_BLOCK).toContain('ipcRenderer');
    expect(PRELOAD_SHIM_BLOCK).not.toContain('node:fs');
  });
});

describe('isEligibleHubUrl & IPC authorization/whitelist', () => {
  it('accepts local hub URLs & packaged app schemes, rejects external/data/plugin URLs', () => {
    expect(isEligibleHubUrl('https://127.0.0.1:13278/')).toBe(true);
    expect(isEligibleHubUrl('http://localhost:5387/chat')).toBe(true);
    expect(isEligibleHubUrl('app://antigravity/index.html')).toBe(true);
    expect(isEligibleHubUrl('vscode-file://vscode-app/index.html')).toBe(true);
    expect(isEligibleHubUrl('data:text/html,<html></html>')).toBe(false);
    expect(isEligibleHubUrl('https://google.com')).toBe(false);
    expect(isEligibleHubUrl('plugin://abc123/')).toBe(false);
  });

  it('strips sensitive ScanOptions fields (homeDir/configDir/appDataDir) from renderer payload', () => {
    const req = sanitizeRendererScanRequest({
      homeDir: '/etc',
      configDir: 'C:/Windows/System32',
      appDataDir: '/root',
      workspaceDir: 'relative/path/ignored',
      activeTitle: 'Antigravity',
    });
    expect(req).toEqual({ activeTitle: 'Antigravity' });
    expect('homeDir' in req).toBe(false);
    expect('configDir' in req).toBe(false);
  });

  it('authorizes only registered non-webview Hub WebContents', () => {
    const hubs = new WeakSet<object>();
    const validSender = {
      getType: () => 'window',
      getURL: () => 'https://127.0.0.1:13278/',
    };
    hubs.add(validSender);

    expect(
      isAuthorizedIpcSender({ sender: validSender, senderFrame: { url: 'https://127.0.0.1:13278/' } }, hubs),
    ).toBe(true);

    // Unregistered sender rejected
    expect(
      isAuthorizedIpcSender(
        {
          sender: { getType: () => 'window', getURL: () => 'https://127.0.0.1:13278/' },
          senderFrame: { url: 'https://127.0.0.1:13278/' },
        },
        hubs,
      ),
    ).toBe(false);

    // Webview sender rejected even if URL looks local
    const webviewSender = { getType: () => 'webview', getURL: () => 'https://127.0.0.1:13278/' };
    hubs.add(webviewSender);
    expect(
      isAuthorizedIpcSender({ sender: webviewSender, senderFrame: { url: 'https://127.0.0.1:13278/' } }, hubs),
    ).toBe(false);
  });
});

describe('domAnchor & composerBridge', () => {
  it('distinguishes orthogonal + SVG from diagonal x SVG and excludes contenteditable search boxes', () => {
    const closeBtn = document.createElement('button');
    closeBtn.innerHTML =
      '<svg><line x1="4" y1="4" x2="12" y2="12"/><line x1="12" y1="4" x2="4" y2="12"/></svg>';
    expect(looksLikePlusSvg(closeBtn)).toBe(false);

    const plusBtn = document.createElement('button');
    plusBtn.innerHTML =
      '<svg><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>';
    expect(looksLikePlusSvg(plusBtn)).toBe(true);

    document.body.innerHTML = `
      <div role="textbox" contenteditable="true" aria-label="Search chats"></div>
      <form class="composer-box">
        <textarea aria-label="Ask anything"></textarea>
        <div class="toolbar">
          <button aria-label="Add context">+</button>
          <button aria-label="Send message">Send</button>
        </div>
      </form>
    `;

    const anchor = findComposerAnchor(document);
    expect(anchor?.composerInput.tagName).toBe('TEXTAREA');
    expect(anchor?.plusButton?.getAttribute('aria-label')).toBe('Add context');
  });

  it('ignores file attachment preview/remove buttons above composer input and selects bottom-left Lucide + button', () => {
    document.body.innerHTML = `
      <form class="composer-box">
        <div class="attachments-strip">
          <div class="file-card">
            <button type="button" id="preview-1" aria-label="Preview file preview.txt">TXT preview</button>
            <button type="button" id="remove-1" aria-label="Remove file preview.txt">×</button>
          </div>
          <div class="file-card">
            <button type="button" id="preview-2" aria-label="Preview file notes.md">MD notes</button>
            <button type="button" id="remove-2" aria-label="Remove file notes.md">×</button>
          </div>
        </div>
        <div role="textbox" contenteditable="true" id="composer-input" aria-label="Ask anything"></div>
        <div class="bottom-toolbar">
          <button type="button" id="bottom-plus" aria-label="Attach">
            <svg width="16" height="16" viewBox="0 0 24 24"><path d="M5 12h14"/><path d="M12 5v14"/></svg>
          </button>
          <button type="button" id="model-picker">Gemini 4 Neon High</button>
          <button type="button" id="send-btn" aria-label="Send message">Send</button>
        </div>
      </form>
    `;

    const rect = (left: number, top: number, width: number, height: number): DOMRect =>
      ({
        left,
        top,
        width,
        height,
        right: left + width,
        bottom: top + height,
        x: left,
        y: top,
        toJSON: () => ({}),
      }) as DOMRect;

    const composerBox = document.querySelector<HTMLElement>('.composer-box')!;
    const input = document.getElementById('composer-input')!;
    const preview1 = document.getElementById('preview-1')!;
    const remove1 = document.getElementById('remove-1')!;
    const preview2 = document.getElementById('preview-2')!;
    const remove2 = document.getElementById('remove-2')!;
    const bottomPlus = document.getElementById('bottom-plus')!;
    const modelPicker = document.getElementById('model-picker')!;
    const sendBtn = document.getElementById('send-btn')!;

    composerBox.getBoundingClientRect = () => rect(100, 400, 600, 180);
    // Attachments sit above input (bottom <= 460)
    preview1.getBoundingClientRect = () => rect(110, 410, 120, 40);
    remove1.getBoundingClientRect = () => rect(210, 412, 20, 20);
    preview2.getBoundingClientRect = () => rect(240, 410, 120, 40);
    remove2.getBoundingClientRect = () => rect(340, 412, 20, 20);
    // Input sits in the middle
    input.getBoundingClientRect = () => rect(110, 460, 580, 60);
    // Bottom toolbar sits below input (top >= 530)
    bottomPlus.getBoundingClientRect = () => rect(112, 534, 28, 28);
    modelPicker.getBoundingClientRect = () => rect(180, 534, 150, 28);
    sendBtn.getBoundingClientRect = () => rect(650, 534, 32, 28);

    const anchor = findComposerAnchor(document);
    expect(anchor).not.toBeNull();
    expect(anchor?.plusButton).toBe(bottomPlus);
  });

  it('inserts /skills and @mcp into textarea without duplicates', () => {
    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);

    const r1 = insertSkillIntoComposer(textarea, 'plan');
    expect(r1.inserted).toBe(true);
    expect(readComposerText(textarea)).toBe('/plan ');

    const r2 = insertSkillIntoComposer(textarea, 'canva_canva', { prefix: '@' });
    expect(r2.inserted).toBe(true);
    expect(readComposerText(textarea)).toBe('/plan @canva_canva ');
    expect(readActiveSkillsFromComposer(textarea)).toEqual(['plan', 'canva_canva']);

    const r3 = insertSkillIntoComposer(textarea, 'canva_canva', { prefix: '@' });
    expect(r3.inserted).toBe(false);
  });

  it('handles contenteditable nested paragraphs, Chrome trailing newline, and preserves existing blocks', () => {
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    const p = document.createElement('p');
    p.textContent = 'Check /\n';
    const chip = document.createElement('span');
    chip.setAttribute('data-chip', 'file');
    chip.textContent = 'app.ts';
    editor.appendChild(chip);
    editor.appendChild(p);
    document.body.appendChild(editor);

    const r1 = insertSkillIntoComposer(editor, 'code-review');
    expect(r1.inserted).toBe(true);
    expect(editor.querySelector('[data-chip="file"]')).not.toBeNull();
    expect(readComposerText(editor)).toContain('/code-review ');
    expect(readComposerText(editor)).not.toContain('//code-review');
  });

  it('inserts exactly once into empty <p><br></p> contenteditable without 3x duplication across execCommand or async beforeinput', async () => {
    // Case 1: Fallback path (execCommand unavailable) on empty <p><br></p>
    const emptyEditor = document.createElement('div');
    emptyEditor.setAttribute('contenteditable', 'true');
    emptyEditor.innerHTML = '<p><br></p>';
    document.body.appendChild(emptyEditor);

    const rFallback = insertSkillIntoComposer(emptyEditor, 'plan');
    expect(rFallback.inserted).toBe(true);
    expect(readComposerText(emptyEditor)).toBe('/plan ');

    // Case 2: Lexical/ProseMirror-style editor where execCommand triggers beforeinput -> preventDefault + async commit
    const richEditor = document.createElement('div');
    richEditor.setAttribute('contenteditable', 'true');
    richEditor.innerHTML = '<p><br></p>';
    document.body.appendChild(richEditor);

    let beforeInputCount = 0;
    richEditor.addEventListener('beforeinput', (ev) => {
      beforeInputCount += 1;
      ev.preventDefault();
      const data = (ev as InputEvent).data ?? '';
      queueMicrotask(() => {
        richEditor.innerHTML = `<p>${data}</p>`;
      });
    });

    const origExec = (document as { execCommand?: unknown }).execCommand;
    (document as { execCommand: (cmd: string, showUI?: boolean, val?: string) => boolean }).execCommand = (
      _cmd: string,
      _showUI?: boolean,
      val?: string,
    ) => {
      const ev = new InputEvent('beforeinput', {
        bubbles: true,
        cancelable: true,
        inputType: 'insertText',
        data: val ?? '',
      });
      const notCancelled = richEditor.dispatchEvent(ev);
      return notCancelled;
    };

    try {
      const rRich = insertSkillIntoComposer(richEditor, 'plan');
      expect(rRich.inserted).toBe(true);
      await Promise.resolve();
      expect(beforeInputCount).toBe(1);
      expect(readComposerText(richEditor)).toBe('/plan ');
    } finally {
      if (origExec === undefined) {
        delete (document as { execCommand?: unknown }).execCommand;
      } else {
        (document as { execCommand?: unknown }).execCommand = origExec;
      }
    }
  });

  it('does not trigger a MutationObserver loop when mounted on host DOM', async () => {
    window.__SKILLDECK_TEST_MANUAL__ = true;
    document.documentElement.setAttribute('data-theme', 'dark');
    document.body.innerHTML = `
      <form class="composer-box">
        <textarea aria-label="Ask anything"></textarea>
        <div class="toolbar">
          <button aria-label="Add context">+</button>
          <button aria-label="Send">Send</button>
        </div>
      </form>
    `;

    const setAttrSpy = vi.spyOn(HTMLElement.prototype, 'setAttribute');
    const cleanup = bootstrapSkillDeckRenderer();
    const initialCalls = setAttrSpy.mock.calls.filter((c) => c[0] === 'data-theme').length;

    await new Promise((r) => setTimeout(r, 60));
    const afterWaitCalls = setAttrSpy.mock.calls.filter((c) => c[0] === 'data-theme').length;

    // Must not continuously re-write data-theme across animation frames
    expect(afterWaitCalls).toBe(initialCalls);

    const hostNode = document.querySelector('[data-skilldeck-root="popup-portal"]')!;
    expect(isOwnSkillDeckMutation({ target: hostNode, type: 'attributes' } as unknown as MutationRecord)).toBe(true);

    setAttrSpy.mockRestore();
    if (typeof cleanup === 'function') cleanup();
  });

  it('syncs theme dynamically when document.body class changes while popup is closed', async () => {
    window.__SKILLDECK_TEST_MANUAL__ = true;
    document.body.innerHTML = `
      <form class="composer-box">
        <textarea aria-label="Ask anything"></textarea>
        <div class="toolbar">
          <button aria-label="Add context">+</button>
          <button aria-label="Send">Send</button>
        </div>
      </form>
    `;

    const cleanup = bootstrapSkillDeckRenderer();
    const triggerHost = document.querySelector('[data-skilldeck-root="trigger-btn"]')!;
    expect(triggerHost.getAttribute('data-theme')).toBe('light');

    document.body.className = 'theme-dark';
    await new Promise((r) => setTimeout(r, 30));
    expect(triggerHost.getAttribute('data-theme')).toBe('dark');

    if (typeof cleanup === 'function') cleanup();
  });
});

describe('R2-2 silent native chip handover & graceful fallback', () => {
  it('converts /plan into native chip via async host completion popup and detects active chip', async () => {
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    document.body.appendChild(editor);

    // Simulate host mounting [role="listbox"] after /plan is typed without trailing space
    editor.addEventListener('input', () => {
      if (readComposerText(editor) === '/plan' && !document.querySelector('[role="listbox"]')) {
        const listbox = document.createElement('div');
        listbox.setAttribute('role', 'listbox');
        const opt = document.createElement('div');
        opt.setAttribute('role', 'option');
        opt.textContent = '/plan Create implementation plan';
        opt.addEventListener('click', () => {
          editor.innerHTML = '<span data-skill-chip="plan" contenteditable="false">plan</span> ';
          listbox.remove();
        });
        listbox.appendChild(opt);
        document.body.appendChild(listbox);
      }
    });

    const res = await insertSkillIntoComposerAsync(editor, 'plan', {
      nativeHandoverTimeoutMs: 120,
      knownCommands: ['plan'],
    });
    expect(res.inserted).toBe(true);
    expect(editor.querySelector('[data-skill-chip="plan"]')).not.toBeNull();
    expect(readActiveSkillsFromComposer(editor, ['plan'])).toEqual(['plan']);
  });

  it('matches exact command token rather than prefix match (plan vs plan-advanced)', async () => {
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    document.body.appendChild(editor);

    const clicked: string[] = [];
    const listbox = document.createElement('div');
    listbox.setAttribute('role', 'listbox');

    const optAdv = document.createElement('div');
    optAdv.setAttribute('role', 'option');
    optAdv.textContent = '/plan-advanced';
    optAdv.addEventListener('click', () => clicked.push('plan-advanced'));

    const optExact = document.createElement('div');
    optExact.setAttribute('role', 'option');
    optExact.textContent = '/plan';
    optExact.addEventListener('click', () => {
      clicked.push('plan');
      editor.innerHTML = '<span data-skill-chip="plan" contenteditable="false">plan</span> ';
      listbox.remove();
    });

    listbox.appendChild(optAdv);
    listbox.appendChild(optExact);
    document.body.appendChild(listbox);

    await insertSkillIntoComposerAsync(editor, 'plan', { nativeHandoverTimeoutMs: 80 });
    expect(clicked).toEqual(['plan']);
  });

  it('falls back cleanly to /custom-skill with trailing space when no native popup appears', async () => {
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    document.body.appendChild(editor);

    const res = await insertSkillIntoComposerAsync(editor, 'custom-skill', {
      nativeHandoverTimeoutMs: 40,
    });
    expect(res.inserted).toBe(true);
    expect(readComposerText(editor)).toBe('/custom-skill ');
  });

  it('restores suppressed popup opacity/pointerEvents in finally even on click error, and serializes queued Shift insertions', async () => {
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    document.body.appendChild(editor);

    const searchBox = document.createElement('input');
    document.body.appendChild(searchBox);
    searchBox.focus();

    const listbox = document.createElement('div');
    listbox.setAttribute('role', 'listbox');
    listbox.style.opacity = '0.9';
    listbox.style.pointerEvents = 'auto';

    const opt = document.createElement('div');
    opt.setAttribute('role', 'option');
    opt.textContent = '/first';
    opt.addEventListener('click', () => {
      throw new Error('simulated host click error');
    });
    listbox.appendChild(opt);
    document.body.appendChild(listbox);

    await expect(
      insertSkillIntoComposerAsync(editor, 'first', {
        nativeHandoverTimeoutMs: 40,
        focusTarget: false,
      }),
    ).rejects.toThrow('simulated host click error');

    // Popup visibility MUST be restored by finally
    expect(listbox.style.opacity).toBe('0.9');
    expect(listbox.style.pointerEvents).toBe('auto');
    // Focus MUST be returned to searchBox when focusTarget === false
    expect(document.activeElement).toBe(searchBox);
    listbox.remove();

    // Queued Shift multi-select executes strictly sequentially without race
    editor.textContent = '';
    const p1 = enqueueSkillInsertion(editor, 'alpha', { nativeHandoverTimeoutMs: 30, focusTarget: false });
    const p2 = enqueueSkillInsertion(editor, 'beta', { nativeHandoverTimeoutMs: 30, focusTarget: false });
    await Promise.all([p1, p2]);
    expect(readComposerText(editor)).toBe('/alpha /beta ');
  });

  it('handles non-ARIA div popups and concatenated spans like <span>/plan</span><span>Desc</span> via two-step typing', async () => {
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    document.body.appendChild(editor);

    // Host only opens slash menu when '/' is typed, using plain floating <div> with adjacent spans
    let menuOpened = false;
    editor.addEventListener('keyup', (ev) => {
      if (ev.key === '/' && !menuOpened) {
        menuOpened = true;
        const menu = document.createElement('div');
        menu.style.position = 'fixed';
        menu.style.zIndex = '9999';
        const row = document.createElement('div');
        row.innerHTML = '<span>/plan</span><span>Create a plan</span>';
        row.addEventListener('click', () => {
          editor.innerHTML = '<span data-skill-chip="plan" contenteditable="false">plan</span> ';
          menu.remove();
        });
        menu.appendChild(row);
        document.body.appendChild(menu);
      }
    });

    const res = await insertSkillIntoComposerAsync(editor, 'plan', {
      nativeHandoverTimeoutMs: 120,
      knownCommands: ['plan'],
    });
    expect(res.inserted).toBe(true);
    expect(editor.querySelector('[data-skill-chip="plan"]')).not.toBeNull();
  });

  it('completes microtask-mounted native handover in < 50ms without 16ms polling delays', async () => {
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    document.body.appendChild(editor);

    let mounted = false;
    editor.addEventListener('keyup', (ev) => {
      if (ev.key === '/' && !mounted) {
        mounted = true;
        queueMicrotask(() => {
          const listbox = document.createElement('div');
          listbox.setAttribute('role', 'listbox');
          const opt = document.createElement('div');
          opt.setAttribute('role', 'option');
          opt.textContent = '/fast-skill';
          opt.addEventListener('click', () => {
            editor.innerHTML = '<span data-skill-chip="fast-skill" contenteditable="false">fast-skill</span> ';
            listbox.remove();
          });
          listbox.appendChild(opt);
          document.body.appendChild(listbox);
        });
      }
    });

    const startedAt = performance.now();
    const res = await insertSkillIntoComposerAsync(editor, 'fast-skill', {
      nativeHandoverTimeoutMs: 350,
      knownCommands: ['fast-skill'],
    });
    const elapsedMs = performance.now() - startedAt;

    expect(res.inserted).toBe(true);
    expect(editor.querySelector('[data-skill-chip="fast-skill"]')).not.toBeNull();
    expect(elapsedMs).toBeLessThan(50);
  });

  it('persists incremented usageStats when clicking QuickPinBar pill and updates position on ResizeObserver', async () => {
    window.__SKILLDECK_TEST_MANUAL__ = true;
    document.body.innerHTML = `
      <form class="composer-box">
        <textarea aria-label="Ask anything"></textarea>
        <div class="toolbar">
          <button aria-label="Add context">+</button>
          <button aria-label="Send">Send</button>
        </div>
      </form>
    `;

    let boxLeft = 100;
    let boxTop = 500;
    const composerBox = document.querySelector<HTMLElement>('.composer-box')!;
    composerBox.getBoundingClientRect = () =>
      ({
        left: boxLeft,
        top: boxTop,
        width: 560,
        height: 80,
        right: boxLeft + 560,
        bottom: boxTop + 80,
        x: boxLeft,
        y: boxTop,
        toJSON: () => ({}),
      }) as DOMRect;

    const saveConfigSpy = vi.fn(async (cfg: SkillDeckConfig) => cfg);
    window.__SKILLDECK_BRIDGE__ = {
      version: '0.1.0',
      scan: async () => ({
        items: [
          {
            id: 'user:tdd',
            command: 'tdd',
            insertPrefix: '/',
            name: 'tdd',
            description: 'TDD workflow',
            sourceKind: 'user-global',
            category: 'my-skills',
            sourceLabel: 'Global',
            iconKind: 'user',
          },
        ],
        scannedPaths: [],
        counts: { total: 1, mySkills: 1, builtin: 0, plugins: 0 },
      }),
      getConfig: async () => ({
        ...DEFAULT_CONFIG,
        pinned: ['tdd'],
        usageStats: { tdd: { count: 2, lastUsedAt: 1000 } },
      }),
      saveConfig: saveConfigSpy,
      getDiagnostics: async () => ({
        runtimeVersion: '0.1.0',
        configPath: '',
        rendererBundleExists: true,
        lastScannedPaths: [],
        lastSkillCount: 1,
      }),
    };

    let resizeCb: ResizeObserverCallback | null = null;
    const origResizeObserver = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        resizeCb = cb;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;

    try {
      const cleanup = bootstrapSkillDeckRenderer();
      await new Promise((r) => setTimeout(r, 30));

      const portal = document.querySelector<HTMLElement>('[data-skilldeck-root="popup-portal"]')!;
      const pillMain = portal.shadowRoot?.querySelector<HTMLButtonElement>('.sd-quickbar-pill');
      expect(pillMain).not.toBeNull();

      // 1. Clicking QuickPinBar pill inserts /tdd and persists incremented usageStats
      pillMain!.click();
      await new Promise((r) => setTimeout(r, 20));
      expect(saveConfigSpy).toHaveBeenCalled();
      const savedCfg = saveConfigSpy.mock.calls.at(-1)?.[0] as SkillDeckConfig;
      expect(savedCfg.usageStats.tdd?.count).toBe(3);

      // 2. ResizeObserver geometry change >= 1px updates QuickPinBar position
      const quickBarBefore = portal.shadowRoot?.querySelector<HTMLElement>('.sd-quickbar')!;
      expect(quickBarBefore.style.left).toBe('100px');

      boxLeft = 148;
      boxTop = 440;
      (resizeCb as ResizeObserverCallback | null)?.([], {} as ResizeObserver);
      await new Promise((r) => setTimeout(r, 25));

      const quickBarAfter = portal.shadowRoot?.querySelector<HTMLElement>('.sd-quickbar')!;
      expect(quickBarAfter.style.left).toBe('148px');

      if (typeof cleanup === 'function') cleanup();
    } finally {
      delete window.__SKILLDECK_BRIDGE__;
      globalThis.ResizeObserver = origResizeObserver;
    }
  });
});

describe('composerShell anchoring, SkillPopup stacking, and native overlay auto-hide', () => {
  it('identifies outer composerShell in New Conversation layout and falls back to composerContainer otherwise', () => {
    // 1. New Conversation layout: outer shell wraps project/branch header + inner composer form
    document.body.innerHTML = `
      <main id="chat-main" style="overflow-y: auto">
        <div id="outer-shell" style="border: 1px solid #ddd; border-radius: 14px; background-color: rgb(248, 248, 240)">
          <div id="project-header">
            <button id="host-btn">This Computer</button>
            <button id="proj-btn">Antigravity Skill Deck</button>
            <button id="branch-btn">main</button>
          </div>
          <form id="inner-composer" style="background-color: rgb(255, 255, 255)">
            <div contenteditable="true" aria-label="Ask anything"></div>
            <div>
              <button aria-label="Add context">+</button>
              <button aria-label="Send">Send</button>
            </div>
          </form>
        </div>
      </main>
    `;

    const shell = document.getElementById('outer-shell')!;
    const headerBtn = document.getElementById('proj-btn')!;
    const inner = document.getElementById('inner-composer')!;
    const editor = inner.querySelector<HTMLElement>('[contenteditable="true"]')!;
    const plusBtn = inner.querySelector<HTMLElement>('button[aria-label="Add context"]')!;

    shell.getBoundingClientRect = () =>
      ({ left: 100, top: 440, right: 700, bottom: 600, width: 600, height: 160 }) as DOMRect;
    headerBtn.getBoundingClientRect = () =>
      ({ left: 220, top: 448, right: 360, bottom: 472, width: 140, height: 24 }) as DOMRect;
    inner.getBoundingClientRect = () =>
      ({ left: 104, top: 484, right: 696, bottom: 596, width: 592, height: 112 }) as DOMRect;
    editor.getBoundingClientRect = () =>
      ({ left: 116, top: 492, right: 684, bottom: 540, width: 568, height: 48 }) as DOMRect;
    plusBtn.getBoundingClientRect = () =>
      ({ left: 116, top: 552, right: 144, bottom: 580, width: 28, height: 28 }) as DOMRect;

    const anchor = findComposerAnchor(document);
    expect(anchor).not.toBeNull();
    expect(anchor!.composerContainer).toBe(inner);
    expect(anchor!.composerShell).toBe(shell);
    expect(anchor!.plusButton).toBe(plusBtn);

    // 2. Ordinary layout without outer shell: composerShell falls back to composerContainer
    document.body.innerHTML = `
      <div id="messages-pane" style="width: 900px; height: 600px">
        <form id="plain-composer">
          <div contenteditable="true" aria-label="Ask anything"></div>
          <button aria-label="Add">+</button>
          <button aria-label="Send">Send</button>
        </form>
      </div>
    `;
    const pane = document.getElementById('messages-pane')!;
    const plainForm = document.getElementById('plain-composer')!;
    const plainEditor = plainForm.querySelector<HTMLElement>('[contenteditable="true"]')!;
    pane.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 900, bottom: 600, width: 900, height: 600 }) as DOMRect;
    plainForm.getBoundingClientRect = () =>
      ({ left: 120, top: 480, right: 720, bottom: 580, width: 600, height: 100 }) as DOMRect;
    plainEditor.getBoundingClientRect = () =>
      ({ left: 130, top: 490, right: 710, bottom: 530, width: 580, height: 40 }) as DOMRect;

    const plainAnchor = findComposerAnchor(document);
    expect(plainAnchor).not.toBeNull();
    expect(plainAnchor!.composerShell).toBe(plainForm);
  });

  it('detects native dropdowns/overlays while ignoring SkillDeck roots and static sidebars', () => {
    document.body.innerHTML = `
      <aside role="listbox" id="static-sidebar" style="position: static">
        <div>Conversation 1</div>
      </aside>
      <div data-skilldeck-root="popup-portal">
        <div role="dialog" style="position: fixed">SkillDeck</div>
      </div>
      <div id="shell">
        <form id="composer">
          <div contenteditable="true" aria-label="Ask"></div>
          <button id="model-btn" aria-expanded="false">Gemini</button>
          <button aria-label="Add">+</button>
        </form>
      </div>
    `;

    const staticSidebar = document.getElementById('static-sidebar')!;
    staticSidebar.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 200, bottom: 400, width: 200, height: 400 }) as DOMRect;

    const anchor = findComposerAnchor(document)!;
    expect(hasActiveNativeOverlay(document, anchor)).toBe(false);

    // Trigger expanded state inside composer
    const modelBtn = document.getElementById('model-btn')!;
    modelBtn.setAttribute('aria-expanded', 'true');
    expect(hasActiveNativeOverlay(document, anchor)).toBe(true);

    modelBtn.setAttribute('aria-expanded', 'false');
    expect(hasActiveNativeOverlay(document, anchor)).toBe(false);

    // Floating native menu in document
    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    menu.style.position = 'fixed';
    menu.getBoundingClientRect = () =>
      ({ left: 100, top: 300, right: 280, bottom: 460, width: 180, height: 160 }) as DOMRect;
    document.body.appendChild(menu);
    expect(hasActiveNativeOverlay(document, anchor)).toBe(true);

    menu.remove();
    expect(hasActiveNativeOverlay(document, anchor)).toBe(false);

    // Full-height fixed persistent drawer should NOT be misidentified as a dropdown overlay
    const fixedDrawer = document.createElement('aside');
    fixedDrawer.setAttribute('role', 'listbox');
    fixedDrawer.style.position = 'fixed';
    const vh = window.innerHeight || 900;
    fixedDrawer.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 240, bottom: vh, width: 240, height: vh }) as DOMRect;
    document.body.appendChild(fixedDrawer);
    expect(hasActiveNativeOverlay(document, anchor)).toBe(false);
    fixedDrawer.remove();
  });

  it('anchors QuickPinBar above composerShell, stacks SkillPopup above QuickPinBar, and hides QuickPinBar on native overlay', async () => {
    document.body.innerHTML = `
      <div id="outer-shell" style="border: 1px solid #ddd; border-radius: 14px">
        <div id="project-header">
          <button id="proj-btn">Antigravity Skill Deck</button>
        </div>
        <form id="inner-composer">
          <div contenteditable="true" aria-label="Ask anything"></div>
          <button id="model-btn" aria-expanded="false">Gemini</button>
          <button aria-label="Add">+</button>
          <button aria-label="Send">Send</button>
        </form>
      </div>
    `;

    const shell = document.getElementById('outer-shell')!;
    const projBtn = document.getElementById('proj-btn')!;
    const inner = document.getElementById('inner-composer')!;
    const editor = inner.querySelector<HTMLElement>('[contenteditable="true"]')!;
    const plusBtn = inner.querySelector<HTMLElement>('button[aria-label="Add"]')!;

    shell.getBoundingClientRect = () =>
      ({ left: 100, top: 440, right: 700, bottom: 600, width: 600, height: 160 }) as DOMRect;
    projBtn.getBoundingClientRect = () =>
      ({ left: 120, top: 448, right: 260, bottom: 472, width: 140, height: 24 }) as DOMRect;
    inner.getBoundingClientRect = () =>
      ({ left: 104, top: 484, right: 696, bottom: 596, width: 592, height: 112 }) as DOMRect;
    editor.getBoundingClientRect = () =>
      ({ left: 116, top: 492, right: 684, bottom: 540, width: 568, height: 48 }) as DOMRect;
    plusBtn.getBoundingClientRect = () =>
      ({ left: 116, top: 552, right: 144, bottom: 580, width: 28, height: 28 }) as DOMRect;

    window.__SKILLDECK_BRIDGE__ = {
      version: '0.1.0',
      scan: async () => ({
        items: [
          {
            id: 'user:tdd',
            command: 'tdd',
            insertPrefix: '/',
            name: 'tdd',
            description: 'TDD workflow',
            sourceKind: 'workspace',
            sourceLabel: 'Workspace',
            category: 'my-skills',
            iconKind: 'user',
          },
        ],
        scannedPaths: [],
        counts: { total: 1, mySkills: 1, builtin: 0, plugins: 0 },
      }),
      getConfig: async () => ({ ...DEFAULT_CONFIG, pinned: ['tdd'] }),
      saveConfig: async (cfg) => cfg,
      getDiagnostics: async () => ({
        runtimeVersion: '0.1.0',
        configPath: '',
        rendererBundleExists: true,
        lastScannedPaths: [],
        lastSkillCount: 1,
      }),
    };

    try {
      const cleanup = bootstrapSkillDeckRenderer();
      await new Promise((r) => setTimeout(r, 30));

      const portal = document.querySelector<HTMLElement>('[data-skilldeck-root="popup-portal"]')!;
      const quickBar = portal.shadowRoot?.querySelector<HTMLElement>('.sd-quickbar')!;
      expect(quickBar).not.toBeNull();
      const expectedShellBottom = Math.max(12, window.innerHeight - 440);
      expect(quickBar.style.left).toBe('100px');
      expect(quickBar.style.bottom).toBe(`${expectedShellBottom + 6}px`);

      // Open SkillPopup via Alt+/ -> QuickPinBar remains visible, SkillPopup stacks 34px higher
      window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', altKey: true, bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
      const popup = portal.shadowRoot?.querySelector<HTMLElement>('.sd-popup')!;
      expect(popup).not.toBeNull();
      expect(portal.shadowRoot?.querySelector('.sd-quickbar')).not.toBeNull();
      expect(parseInt(popup.style.bottom, 10)).toBe(expectedShellBottom + 6 + 34);

      // Native dropdown opens -> QuickPinBar hides automatically
      const modelBtn = document.getElementById('model-btn')!;
      modelBtn.setAttribute('aria-expanded', 'true');
      await new Promise((r) => setTimeout(r, 40));
      expect(portal.shadowRoot?.querySelector('.sd-quickbar')).toBeNull();

      // Native dropdown closes -> QuickPinBar reappears
      modelBtn.setAttribute('aria-expanded', 'false');
      await new Promise((r) => setTimeout(r, 40));
      expect(portal.shadowRoot?.querySelector('.sd-quickbar')).not.toBeNull();

      // Sidebar toggles: composer translates horizontally without width change -> transitionend realigns QuickPinBar
      shell.getBoundingClientRect = () =>
        ({ left: 260, top: 440, right: 860, bottom: 600, width: 600, height: 160 }) as DOMRect;
      document.dispatchEvent(new Event('transitionend', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
      expect(portal.shadowRoot?.querySelector<HTMLElement>('.sd-quickbar')!.style.left).toBe('260px');

      if (typeof cleanup === 'function') cleanup();
    } finally {
      delete window.__SKILLDECK_BRIDGE__;
    }
  });

  it('optionally appends deck stats to ~/.skill-control-center/stats.jsonl only when initialized', () => {
    const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-cc-bridge-'));
    try {
      const prev: SkillDeckConfig = { ...DEFAULT_CONFIG, usageStats: {} };
      const next: SkillDeckConfig = {
        ...DEFAULT_CONFIG,
        usageStats: { 'code-refactor': { count: 1, lastUsedAt: Date.now() } },
      };

      // No-op when ~/.skill-control-center does not exist
      expect(appendControlCenterDeckStats(prev, next, 'sess_test', tmpHome)).toBe(0);
      expect(fs.existsSync(path.join(tmpHome, '.skill-control-center'))).toBe(false);

      // Appends canonical unified skillId when ~/.skill-control-center/config.json exists
      const ccDir = path.join(tmpHome, '.skill-control-center');
      fs.mkdirSync(ccDir, { recursive: true });
      fs.writeFileSync(
        path.join(ccDir, 'config.json'),
        JSON.stringify({
          schemaVersion: '2.3',
          revision: 1,
          skills: { 'local:code-refactor': { source: 'local', name: 'code-refactor' } },
          pipelines: {},
        }),
        'utf8',
      );

      expect(appendControlCenterDeckStats(prev, next, 'sess_test', tmpHome)).toBe(1);
      const lines = fs
        .readFileSync(path.join(ccDir, 'stats.jsonl'), 'utf8')
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l));
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({
        skillId: 'local:code-refactor',
        platform: 'antigravity',
        sessionId: 'sess_test',
        trigger: 'deck',
      });
    } finally {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    }
  });
});

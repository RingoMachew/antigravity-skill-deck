// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import {
  createDefaultStoreData,
  exportStoreToJson,
  mergeDiscoveredGems,
  mergeImportedSkills,
  parseImportedMarkdownFile,
  parseStoreFromJson,
} from '../src/storage.js';
import {
  computeWebPlacementLayout,
  extractVisibleGemsFromDocument,
  geminiWebAdapter,
  resolveSiteAdapter,
} from '../src/siteAdapter.js';

afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-theme');
  document.body.className = '';
});

describe('chrome-extension storage & SKILL.md import', () => {
  it('parses SKILL.md using parent folder name as fallback command and strips frontmatter', () => {
    const md = `---
description: Strict code audit workflow
---

Review this code carefully.
`;
    const record = parseImportedMarkdownFile('my-skills/code-review/SKILL.md', md, 'my-skills', 1000);
    expect(record).not.toBeNull();
    expect(record!.command).toBe('code-review');
    expect(record!.description).toBe('Strict code audit workflow');
    expect(record!.body).toBe('Review this code carefully.');
    expect(record!.sourceLabel).toBe('Imported SKILL.md');
  });

  it('merges imported skills by command without duplicating existing entries', () => {
    const base = createDefaultStoreData(1000).skills;
    const imported = [
      parseImportedMarkdownFile('plan/SKILL.md', '---\nname: plan\n---\nUpdated plan body', 'my-skills', 2000)!,
      parseImportedMarkdownFile('new-skill.md', 'Brand new skill prompt', 'my-skills', 2000)!,
    ];
    const merged = mergeImportedSkills(base, imported);
    expect(merged.updated).toBe(1);
    expect(merged.added).toBe(1);
    expect(merged.skills.find((s) => s.command === 'plan')?.body).toBe('Updated plan body');
    expect(merged.skills.find((s) => s.command === 'new-skill')?.body).toBe('Brand new skill prompt');
  });

  it('exports and re-parses JSON backup cleanly', () => {
    const store = createDefaultStoreData(1000);
    const json = exportStoreToJson(store);
    const restored = parseStoreFromJson(json);
    expect(restored.skills.length).toBe(store.skills.length);
    expect(restored.config.pinned).toEqual(store.config.pinned);
  });
});

describe('geminiWebAdapter', () => {
  it('matches gemini.google.com and locates rich-textarea composer, shell, and modeBar', () => {
    expect(resolveSiteAdapter(new URL('https://gemini.google.com/app'))?.id).toBe('gemini-web');
    expect(resolveSiteAdapter(new URL('https://example.com'))).toBeNull();

    document.body.innerHTML = `
      <div id="composer-col">
        <div id="outer-shell" style="border: 1px solid #ccc; border-radius: 16px; background-color: rgb(255, 255, 255)">
          <input-area-v2 id="composer">
            <rich-textarea>
              <div contenteditable="true" role="textbox" aria-label="Enter a prompt here"></div>
            </rich-textarea>
            <div class="toolbar">
              <button id="upload-btn" aria-label="Add files">+</button>
              <button id="send-btn" aria-label="Send message">Send</button>
            </div>
          </input-area-v2>
        </div>
        <div id="mode-bar">
          <button>Chat</button>
          <button>Task</button>
        </div>
      </div>
    `;

    const shell = document.getElementById('outer-shell')!;
    const composer = document.getElementById('composer')!;
    const editor = composer.querySelector<HTMLElement>('[contenteditable="true"]')!;
    const uploadBtn = document.getElementById('upload-btn')!;
    const modeBar = document.getElementById('mode-bar')!;

    shell.getBoundingClientRect = () =>
      ({ left: 120, top: 300, right: 720, bottom: 372, width: 600, height: 72 }) as DOMRect;
    composer.getBoundingClientRect = () =>
      ({ left: 124, top: 304, right: 716, bottom: 368, width: 592, height: 64 }) as DOMRect;
    editor.getBoundingClientRect = () =>
      ({ left: 176, top: 312, right: 708, bottom: 360, width: 532, height: 48 }) as DOMRect;
    uploadBtn.getBoundingClientRect = () =>
      ({ left: 132, top: 316, right: 172, bottom: 356, width: 40, height: 40 }) as DOMRect;
    modeBar.getBoundingClientRect = () =>
      ({ left: 320, top: 382, right: 520, bottom: 422, width: 200, height: 40 }) as DOMRect;

    const anchor = geminiWebAdapter.findAnchor(document);
    expect(anchor).not.toBeNull();
    expect(anchor!.composerInput).toBe(editor);
    expect(anchor!.composerShell).toBe(shell);
    expect(anchor!.plusButton).toBe(uploadBtn);
    expect(anchor!.modeBar).toBe(modeBar);

    // Downward layout aligns '/' horizontally & by size to '+' (left=132, width=40)
    const downLayout = computeWebPlacementLayout(
      { left: 120, top: 300, bottom: 372, width: 600 },
      { top: 382, bottom: 422, height: 40 },
      1280,
      900,
      { left: 132, width: 40, height: 40 },
    );
    expect(downLayout.placement).toBe('down');
    expect(downLayout.triggerStyle.left).toBe('132px');
    expect(downLayout.triggerStyle.top).toBe('382px');
    expect(downLayout.triggerStyle['--sd-trigger-size']).toBe('40px');
    expect(downLayout.popupAnchor.placement).toBe('down');
    expect(downLayout.popupAnchor.top).toBe(422);

    // Write and read back text in Quill contenteditable
    expect(geminiWebAdapter.writeInputText(editor, 'Line 1\nLine 2')).toBe(true);
    expect(geminiWebAdapter.readInputText(editor)).toContain('Line 1');
    expect(geminiWebAdapter.readInputText(editor)).toContain('Line 2');
  });

  it('switches to upward side-by-side placement when composer is docked at viewport bottom', () => {
    const upLayout = computeWebPlacementLayout(
      { left: 120, top: 760, bottom: 860, width: 600 },
      null,
      1280,
      900,
      { left: 132, width: 40, height: 40 },
    );
    expect(upLayout.placement).toBe('up');
    expect(upLayout.triggerStyle.left).toBe('138px');
    expect(upLayout.quickBarAnchor.left).toBe(172);
    expect(upLayout.quickBarAnchor.width).toBe(548);
    expect(upLayout.popupAnchor.placement).toBe('up');
  });

  it('detects Gemini CDK overlay panes while ignoring SkillDeck roots', () => {
    document.body.innerHTML = `
      <div data-skilldeck-root="popup-portal">
        <div class="cdk-overlay-pane" style="position: fixed">Ignored</div>
      </div>
    `;
    expect(geminiWebAdapter.hasActiveOverlay(document, null)).toBe(false);

    const cdkPane = document.createElement('div');
    cdkPane.className = 'cdk-overlay-pane';
    cdkPane.style.position = 'fixed';
    cdkPane.getBoundingClientRect = () =>
      ({ left: 120, top: 320, right: 320, bottom: 480, width: 200, height: 160 }) as DOMRect;
    document.body.appendChild(cdkPane);
    expect(geminiWebAdapter.hasActiveOverlay(document, null)).toBe(true);

    cdkPane.remove();
    expect(geminiWebAdapter.hasActiveOverlay(document, null)).toBe(false);
  });

  it('discovers Gems from sidebar/cards while ignoring /gems/edit links and merges without duplicates', () => {
    document.body.innerHTML = `
      <nav>
        <a href="/gem/coding-partner"><span>Coding partner</span></a>
        <a href="/gem/custom-abc123"><span>My Translator</span></a>
        <a href="/gems/edit/custom-abc123">Edit</a>
        <a href="/gems/create">New Gem</a>
      </nav>
    `;

    const gems = extractVisibleGemsFromDocument(document, 'https://gemini.google.com');
    expect(gems).toEqual([
      { id: 'coding-partner', name: 'Coding partner', url: 'https://gemini.google.com/gem/coding-partner' },
      { id: 'custom-abc123', name: 'My Translator', url: 'https://gemini.google.com/gem/custom-abc123' },
    ]);

    const base = createDefaultStoreData(1000).skills;
    const firstMerge = mergeDiscoveredGems(base, gems, 2000);
    expect(firstMerge.changed).toBe(true);
    const translatorGem = firstMerge.skills.find((s) => s.id === 'gem:custom-abc123');
    expect(translatorGem?.gemUrl).toBe('https://gemini.google.com/gem/custom-abc123');

    // Second merge with identical data reports changed=false
    const secondMerge = mergeDiscoveredGems(firstMerge.skills, gems, 3000);
    expect(secondMerge.changed).toBe(false);
  });
});

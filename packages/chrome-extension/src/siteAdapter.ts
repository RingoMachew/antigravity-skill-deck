import type { PopupAnchorRect } from '@skilldeck/ui';
import type { DiscoveredGemInfo } from './storage.js';

export interface WebComposerAnchor {
  composerInput: HTMLElement;
  composerContainer: HTMLElement;
  composerShell: HTMLElement;
  /** Read-only reference to Gemini's '+' button for size & horizontal alignment */
  plusButton: HTMLElement | null;
  /** Optional mode switcher row below composer (e.g. Chat / Task in New Chat) */
  modeBar: HTMLElement | null;
}

export interface WebPlacementLayout {
  placement: 'up' | 'down';
  triggerStyle: Record<string, string>;
  quickBarAnchor: PopupAnchorRect;
  popupAnchor: PopupAnchorRect;
}

const PLUS_LABEL_REGEX =
  /(?:^|\b)(?:add|attach|upload|insert|plus|file|image)(?:\b|$)|添加|上传|附件|上下文|\+/i;
const EXCLUDE_BTN_REGEX =
  /send|submit|stop|cancel|mic|voice|record|close|dismiss|remove|delete|发送|停止|语音|关闭|移除|删除/i;

export interface SiteAdapter {
  readonly id: string;
  matches(url: URL): boolean;
  findAnchor(doc: Document): WebComposerAnchor | null;
  detectTheme(doc: Document): 'light' | 'dark';
  hasActiveOverlay(doc: Document, anchor: WebComposerAnchor | null): boolean;
  discoverGems?(doc: Document): DiscoveredGemInfo[];
  readInputText(input: HTMLElement): string;
  writeInputText(input: HTMLElement, text: string): boolean;
}

function isElementVisible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if (el.hidden || el.getAttribute('aria-hidden') === 'true') return false;
  const style = el.ownerDocument?.defaultView?.getComputedStyle?.(el);
  if (style && (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')) {
    return false;
  }
  return true;
}

function findPrimaryInput(doc: Document): HTMLElement | null {
  const candidates: HTMLElement[] = [];
  const nodes = doc.querySelectorAll<HTMLElement>(
    'rich-textarea [contenteditable="true"], [role="textbox"][contenteditable="true"], [contenteditable="true"], textarea',
  );

  for (const el of Array.from(nodes)) {
    if (el.closest('[data-skilldeck-root]')) continue;
    if (!isElementVisible(el)) continue;
    const aria = [
      el.getAttribute('aria-label'),
      el.getAttribute('placeholder'),
      el.getAttribute('data-placeholder'),
      el.getAttribute('role'),
    ]
      .filter(Boolean)
      .join(' ');
    if (/\b(?:search|filter|find)\b|搜索|查找/i.test(aria) || el.getAttribute('role') === 'searchbox') {
      continue;
    }
    candidates.push(el);
  }

  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0]!;

  return candidates
    .map((el) => {
      const rect = el.getBoundingClientRect();
      const aria = (el.getAttribute('aria-label') ?? '') + ' ' + (el.getAttribute('data-placeholder') ?? '');
      let score = rect.bottom + rect.width * 0.5;
      if (el.closest('rich-textarea')) score += 600;
      if (/gemini|prompt|ask|message|输入|提问/i.test(aria)) score += 400;
      return { el, score };
    })
    .sort((a, b) => b.score - a.score)[0]!.el;
}

function findComposerContainer(input: HTMLElement): HTMLElement {
  const hostTag = input.closest<HTMLElement>('input-area-v2, form');
  if (hostTag && hostTag.querySelectorAll('button').length > 0) {
    return hostTag;
  }

  let cur: HTMLElement | null = input.parentElement;
  let best: HTMLElement = input.parentElement ?? input;

  for (let depth = 0; depth < 6 && cur; depth += 1) {
    const buttons = Array.from(cur.querySelectorAll<HTMLElement>('button')).filter(
      (b) => !b.closest('[data-skilldeck-root]'),
    );
    if (buttons.length >= 2) {
      best = cur;
      const rect = cur.getBoundingClientRect();
      if (rect.height > 40 && rect.height < 420 && rect.width > 240) {
        return cur;
      }
    }
    cur = cur.parentElement;
  }

  return best;
}

function findComposerShell(container: HTMLElement): HTMLElement {
  const doc = container.ownerDocument;
  const win = doc?.defaultView;
  const baseRect = container.getBoundingClientRect();
  if (baseRect.width <= 0 || baseRect.height <= 0) {
    return container;
  }

  const maxShellHeight = Math.min(520, (win?.innerHeight || 900) * 0.65);
  let shell: HTMLElement = container;
  let cur: HTMLElement | null = container.parentElement;

  for (let depth = 0; depth < 4 && cur; depth += 1) {
    if (cur === doc?.body || cur === doc?.documentElement || cur.tagName === 'MAIN') {
      break;
    }
    const style = win?.getComputedStyle?.(cur);
    if (
      style &&
      (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
      cur.scrollHeight > cur.clientHeight + 20
    ) {
      break;
    }
    const r = cur.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) {
      cur = cur.parentElement;
      continue;
    }
    if (r.width > baseRect.width + 48 || baseRect.top - r.top > 120 || r.height > maxShellHeight) {
      break;
    }
    const matches =
      r.width >= baseRect.width - 2 &&
      Math.abs(r.bottom - baseRect.bottom) <= 28 &&
      r.top <= baseRect.top;
    if (matches && style) {
      const hasBorder =
        (parseFloat(style.borderTopWidth) > 0 && style.borderTopStyle !== 'none') ||
        (parseFloat(style.borderLeftWidth) > 0 && style.borderLeftStyle !== 'none');
      const hasBg =
        Boolean(style.backgroundColor) &&
        style.backgroundColor !== 'transparent' &&
        style.backgroundColor !== 'rgba(0, 0, 0, 0)';
      const hasRadius = parseFloat(style.borderTopLeftRadius) >= 8;
      if (hasBorder || hasBg || hasRadius) {
        shell = cur;
      }
    }
    cur = cur.parentElement;
  }

  return shell;
}

function findPlusButton(container: HTMLElement, input: HTMLElement): HTMLElement | null {
  const buttons = Array.from(container.querySelectorAll<HTMLElement>('button')).filter(
    (b) => !b.closest('[data-skilldeck-root]') && isElementVisible(b),
  );
  if (buttons.length === 0) return null;

  const containerRect = container.getBoundingClientRect();
  const inputRect = input.getBoundingClientRect();

  const scored = buttons
    .map((btn, idx) => {
      const rect = btn.getBoundingClientRect();
      if (inputRect.height > 0 && rect.height > 0 && rect.bottom <= inputRect.top + 4) {
        return { btn, score: -10000 };
      }

      let score = 0;
      const label = [
        btn.getAttribute('aria-label'),
        btn.getAttribute('mattooltip'),
        btn.getAttribute('title'),
        btn.textContent,
      ]
        .filter(Boolean)
        .join(' ')
        .trim();

      if (EXCLUDE_BTN_REGEX.test(label)) score -= 600;
      if (PLUS_LABEL_REGEX.test(label)) score += 360;

      if (containerRect.width > 0) {
        const relX = (rect.left - containerRect.left) / containerRect.width;
        if (relX < 0.25) score += 200;
        else if (relX > 0.65) score -= 200;
      }

      if (rect.width >= 24 && rect.width <= 48 && Math.abs(rect.width - rect.height) <= 8) {
        score += 60;
      }

      score -= idx * 2;
      return { btn, score };
    })
    .filter((entry) => entry.score > 0);

  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.btn ?? null;
}

function findModeBarBelowShell(shell: HTMLElement): HTMLElement | null {
  const shellRect = shell.getBoundingClientRect();
  if (shellRect.width <= 0 || shellRect.height <= 0) return null;

  let root: HTMLElement | null = shell.parentElement;
  for (let depth = 0; depth < 2 && root; depth += 1) {
    const candidates = Array.from(root.querySelectorAll<HTMLElement>('div, nav, [role="tablist"]'));
    for (const el of candidates) {
      if (
        el === shell ||
        el.contains(shell) ||
        shell.contains(el) ||
        el.closest('[data-skilldeck-root]') ||
        !isElementVisible(el)
      ) {
        continue;
      }
      const r = el.getBoundingClientRect();
      if (
        r.height < 20 ||
        r.height > 72 ||
        r.top < shellRect.bottom - 6 ||
        r.top > shellRect.bottom + 72 ||
        r.right <= shellRect.left ||
        r.left >= shellRect.right
      ) {
        continue;
      }
      const controls = el.querySelectorAll('button, [role="tab"], [role="button"]');
      if (controls.length >= 2) {
        return el;
      }
    }
    root = root.parentElement;
  }

  return null;
}

export function computeWebPlacementLayout(
  shellRect: Pick<DOMRect, 'left' | 'top' | 'bottom' | 'width'>,
  modeBarRect: Pick<DOMRect, 'top' | 'bottom' | 'height'> | null,
  viewportWidth: number,
  viewportHeight: number,
  plusRect: Pick<DOMRect, 'left' | 'width' | 'height'> | null = null,
): WebPlacementLayout {
  const safeVw = Math.max(320, viewportWidth || 1280);
  const safeVh = Math.max(300, viewportHeight || 900);
  const clampedWidth = Math.min(shellRect.width, Math.max(260, safeVw - 16));
  const clampedLeft = Math.min(Math.max(8, shellRect.left), Math.max(8, safeVw - clampedWidth - 8));
  const shellBottom = Math.max(12, safeVh - shellRect.top);

  const belowBaseTop = modeBarRect ? modeBarRect.bottom : shellRect.bottom + 42;
  const hasSpaceBelow = belowBaseTop <= safeVh - 220;

  if (hasSpaceBelow) {
    const rawPlusSize = plusRect && plusRect.width > 0
      ? Math.round(Math.min(plusRect.width, plusRect.height || plusRect.width))
      : 36;
    const triggerSize = Math.min(44, Math.max(28, rawPlusSize));
    const iconSize = Math.round(triggerSize * 0.52);
    const triggerLeft = plusRect && plusRect.width > 0
      ? Math.round(plusRect.left + (plusRect.width - triggerSize) / 2)
      : Math.round(clampedLeft + 12);
    const triggerTop = modeBarRect
      ? Math.round(modeBarRect.top + (modeBarRect.height - triggerSize) / 2)
      : Math.round(shellRect.bottom + 12);

    return {
      placement: 'down',
      triggerStyle: {
        left: `${Math.max(8, triggerLeft)}px`,
        top: `${Math.max(8, triggerTop)}px`,
        '--sd-trigger-size': `${triggerSize}px`,
        '--sd-trigger-icon-size': `${iconSize}px`,
      },
      quickBarAnchor: {
        left: clampedLeft,
        bottom: shellBottom,
        width: clampedWidth,
      },
      popupAnchor: {
        left: clampedLeft,
        top: belowBaseTop,
        bottom: shellBottom,
        width: clampedWidth,
        placement: 'down',
      },
    };
  }

  // Fallback for bottom-docked conversation view: '/' sits inline at left above composer alongside QuickPinBar
  const upSize = 28;
  const upTriggerLeft = Math.max(
    8,
    plusRect && plusRect.width > 0
      ? Math.round(plusRect.left + (plusRect.width - upSize) / 2)
      : Math.round(clampedLeft + 10),
  );
  const quickBarLeft = upTriggerLeft + upSize + 6;
  const quickBarRight = clampedLeft + clampedWidth;
  return {
    placement: 'up',
    triggerStyle: {
      left: `${upTriggerLeft}px`,
      bottom: `${shellBottom + 6}px`,
      '--sd-trigger-size': `${upSize}px`,
      '--sd-trigger-icon-size': '15px',
    },
    quickBarAnchor: {
      left: quickBarLeft,
      bottom: shellBottom,
      width: Math.max(200, quickBarRight - quickBarLeft),
    },
    popupAnchor: {
      left: clampedLeft,
      bottom: shellBottom,
      width: clampedWidth,
      placement: 'up',
    },
  };
}

export const geminiWebAdapter: SiteAdapter = {
  id: 'gemini-web',

  matches(url: URL): boolean {
    return url.hostname === 'gemini.google.com';
  },

  findAnchor(doc: Document): WebComposerAnchor | null {
    const composerInput = findPrimaryInput(doc);
    if (!composerInput) return null;
    const composerContainer = findComposerContainer(composerInput);
    const composerShell = findComposerShell(composerContainer);
    const plusButton = findPlusButton(composerContainer, composerInput);
    const modeBar = findModeBarBelowShell(composerShell);
    return {
      composerInput,
      composerContainer,
      composerShell,
      plusButton,
      modeBar,
    };
  },

  detectTheme(doc: Document): 'light' | 'dark' {
    const html = doc.documentElement;
    const body = doc.body;
    const attr = (
      (html?.getAttribute('data-theme') ?? '') +
      ' ' +
      (html?.className ?? '') +
      ' ' +
      (body?.className ?? '')
    ).toLowerCase();

    if (attr.includes('dark')) return 'dark';
    if (attr.includes('light')) return 'light';

    const bg = doc.defaultView?.getComputedStyle?.(body || html)?.backgroundColor ?? '';
    const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (m) {
      const lum = (0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3])) / 255;
      return lum < 0.45 ? 'dark' : 'light';
    }
    return doc.defaultView?.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  },

  hasActiveOverlay(doc: Document, anchor: WebComposerAnchor | null): boolean {
    if (anchor) {
      if (anchor.composerInput.getAttribute('aria-expanded') === 'true') {
        return true;
      }
      const scope = anchor.composerShell.isConnected ? anchor.composerShell : anchor.composerContainer;
      if (scope.isConnected) {
        const triggers = scope.querySelectorAll<HTMLElement>(
          'button[aria-expanded="true"], [role="button"][aria-expanded="true"], [role="combobox"][aria-expanded="true"], button[data-state="open"]',
        );
        for (const el of Array.from(triggers)) {
          if (!el.closest('[data-skilldeck-root]') && isElementVisible(el)) {
            return true;
          }
        }
      }
    }

    const overlays = doc.querySelectorAll<HTMLElement>(
      '[role="menu"], [role="listbox"], [role="dialog"], [role="alertdialog"], [aria-modal="true"], .cdk-overlay-pane',
    );
    const win = doc.defaultView;
    const vh = win?.innerHeight || 900;

    for (const el of Array.from(overlays)) {
      if (el.closest('[data-skilldeck-root]')) continue;
      if (!isElementVisible(el)) continue;

      const rect = el.getBoundingClientRect();
      if (rect.width <= 20 || rect.height <= 20) continue;

      if (el.getAttribute('aria-modal') === 'true') {
        return true;
      }
      if (rect.height >= vh * 0.8 && rect.top <= 40) {
        continue;
      }

      if (el.classList.contains('cdk-overlay-pane')) {
        return true;
      }

      let cur: HTMLElement | null = el;
      for (let depth = 0; depth < 4 && cur; depth += 1) {
        const pos = win?.getComputedStyle?.(cur)?.position;
        if (pos === 'fixed' || pos === 'absolute') {
          return true;
        }
        cur = cur.parentElement;
      }
    }

    return false;
  },

  discoverGems(doc: Document): DiscoveredGemInfo[] {
    return extractVisibleGemsFromDocument(doc, doc.defaultView?.location?.origin || 'https://gemini.google.com');
  },

  readInputText(input: HTMLElement): string {
    if (input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement) {
      return input.value;
    }
    return (input.innerText ?? input.textContent ?? '').replace(/\u200B/g, '');
  },

  writeInputText(input: HTMLElement, text: string): boolean {
    const doc = input.ownerDocument;
    const win = doc?.defaultView;
    input.focus();

    if (input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement) {
      const proto = Object.getPrototypeOf(input);
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) {
        setter.call(input, text);
      } else {
        input.value = text;
      }
      input.selectionStart = text.length;
      input.selectionEnd = text.length;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }

    // Contenteditable / Quill editor on Gemini Web
    try {
      const sel = win?.getSelection?.();
      if (sel && doc) {
        const range = doc.createRange();
        range.selectNodeContents(input);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      const execOk = typeof doc?.execCommand === 'function' && doc.execCommand('insertText', false, text);
      if (execOk && this.readInputText(input).trim().length > 0) {
        return true;
      }
    } catch {
      // Fallback to direct DOM update below
    }

    // Fallback: populate <p> blocks (Quill format) and dispatch InputEvent
    input.innerHTML = '';
    const lines = text.split('\n');
    for (const line of lines) {
      const p = doc.createElement('p');
      if (line.length === 0) {
        p.appendChild(doc.createElement('br'));
      } else {
        p.textContent = line;
      }
      input.appendChild(p);
    }
    try {
      input.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          cancelable: false,
          inputType: 'insertText',
          data: text,
        }),
      );
    } catch {
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    try {
      const sel = win?.getSelection?.();
      if (sel && doc) {
        const range = doc.createRange();
        range.selectNodeContents(input);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    } catch {
      // ignore caret placement errors
    }

    return true;
  },
};

const REGISTERED_ADAPTERS: readonly SiteAdapter[] = [geminiWebAdapter];

export function extractVisibleGemsFromDocument(
  doc: Document,
  origin: string = 'https://gemini.google.com',
): DiscoveredGemInfo[] {
  const seen = new Map<string, DiscoveredGemInfo>();
  const links = Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href*="/gem/"]'));

  for (const link of links) {
    if (link.closest('[data-skilldeck-root]')) continue;
    const rawHref = link.getAttribute('href') ?? '';
    if (!rawHref || /\/gems\/(?:edit|create|explore)\b/i.test(rawHref)) continue;

    const match = rawHref.match(/\/gem\/([A-Za-z0-9_-]+)/i);
    const gemId = match?.[1]?.trim();
    if (!gemId) continue;

    // Extract clean visible title (avoid grabbing secondary menu/edit labels)
    let title = '';
    const titleNode = link.querySelector<HTMLElement>(
      '[data-gem-name], .gem-name, .title, h1, h2, h3, h4, span:not(:empty)',
    );
    const candidateTexts = [
      titleNode?.textContent,
      link.textContent,
      link.getAttribute('aria-label'),
      link.getAttribute('title'),
    ];
    for (const rawText of candidateTexts) {
      if (!rawText) continue;
      const firstLine = rawText
        .split('\n')
        .map((l) => l.trim())
        .find((l) => l.length > 0 && !/^(?:more_vert|edit|pin|close|open)$/i.test(l));
      if (firstLine) {
        title = firstLine.slice(0, 80);
        break;
      }
    }
    if (!title) continue;

    const normalizedUrl = rawHref.startsWith('http')
      ? rawHref
      : `${origin.replace(/\/$/, '')}${rawHref.startsWith('/') ? '' : '/'}${rawHref}`;

    if (!seen.has(gemId)) {
      seen.set(gemId, { id: gemId, name: title, url: normalizedUrl });
    }
  }

  return Array.from(seen.values());
}

export function resolveSiteAdapter(url: URL): SiteAdapter | null {
  return REGISTERED_ADAPTERS.find((adapter) => adapter.matches(url)) ?? null;
}

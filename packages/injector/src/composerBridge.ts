import {
  computeSkillInsertion,
  extractActiveSkills,
  type InsertPrefix,
  type SkillInsertionResult,
} from '@skilldeck/core';

export const INTERNAL_HANDOVER_EVENT_SYMBOL = Symbol.for('skilldeck.internalHandoverKey');

export interface InsertComposerOptions {
  /** Whether to keep focus on the composer after insertion (false when Shift+Enter keeps popup open) */
  focusTarget?: boolean;
  /** Command/mention prefix: '/' for skills, '@' for MCP servers */
  prefix?: InsertPrefix;
  /** Timeout (ms) to wait for host native completion popup before falling back to plain text */
  nativeHandoverTimeoutMs?: number;
  /** Known commands for detecting converted native chips */
  knownCommands?: readonly string[];
}

const DEFAULT_HANDOVER_TIMEOUT_MS = 350;
const composerQueues = new WeakMap<HTMLElement, Promise<SkillInsertionResult>>();

const POPUP_SELECTOR =
  '[role="listbox"], [role="menu"], [data-radix-popper-content-wrapper], [id*="typeahead"], [class*="typeahead"], [class*="slash"]';
const OPTION_SELECTOR =
  '[role="option"], [role="menuitem"], li, button, [data-command], [data-value], [tabindex]';

/**
 * Reads plain text content from either a textarea/input or contenteditable editor,
 * stripping Chrome's single trailing synthetic newline on block editors.
 */
export function readComposerText(el: HTMLElement): string {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    return el.value;
  }
  const raw = (el.innerText ?? el.textContent ?? '').replace(/\u00A0/g, ' ');
  return raw.replace(/\r?\n$/, '');
}

/**
 * Extracts active `/skill-name`, `@mcp-server`, and converted native Chip tokens
 * currently inside the composer.
 */
export function readActiveSkillsFromComposer(
  el: HTMLElement,
  knownCommands?: readonly string[],
): string[] {
  const found = extractActiveSkills(readComposerText(el));
  const seen = new Set(found.map((c) => c.toLowerCase()));

  if (!(el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement)) {
    const knownSet = knownCommands
      ? new Set(knownCommands.map((c) => c.toLowerCase()))
      : null;

    const chipNodes = el.querySelectorAll<HTMLElement>(
      '[data-skill-chip], [data-command], [data-mention], [data-lexical-decorator], [contenteditable="false"]',
    );
    for (const node of Array.from(chipNodes)) {
      const candidate = extractChipCommand(node, knownSet);
      if (candidate && !seen.has(candidate.toLowerCase())) {
        seen.add(candidate.toLowerCase());
        found.push(candidate);
      }
    }
  }

  return found;
}

function extractChipCommand(
  node: HTMLElement,
  knownSet: ReadonlySet<string> | null,
): string | null {
  const attr =
    node.getAttribute('data-skill-chip') ??
    node.getAttribute('data-command') ??
    node.getAttribute('data-mention') ??
    node.getAttribute('data-value');

  if (attr && attr.trim()) {
    const clean = attr.trim().replace(/^[/\\@]+/, '');
    if (clean) return clean;
  }

  const text = (node.textContent ?? '').trim().replace(/^[/\\@]+/, '');
  if (!text) return null;

  const firstToken = text.split(/\s+/)[0] ?? '';
  if (!firstToken) return null;

  if (!knownSet || knownSet.has(firstToken.toLowerCase())) {
    return firstToken;
  }
  return null;
}

/**
 * Serializes async insertions per composer element so rapid Shift+Enter / Shift+Click
 * multi-selections never race over cursor position or native completion popups.
 */
export function enqueueSkillInsertion(
  el: HTMLElement,
  command: string,
  options: InsertComposerOptions = {},
): Promise<SkillInsertionResult> {
  const prev = composerQueues.get(el) ?? Promise.resolve({
    nextText: '',
    nextCursor: 0,
    inserted: false,
    reason: 'already-present' as const,
  });

  const next = prev
    .catch(() => undefined)
    .then(() => insertSkillIntoComposerAsync(el, command, options));

  composerQueues.set(el, next);
  return next;
}

/**
 * Inserts `/command` (or `@server`) and silently hands over to the host editor's native
 * completion popup so the host converts it into a native Skill Chip.
 * Falls back cleanly to plain text `/command ` on timeout or inside `<textarea>`.
 */
export async function insertSkillIntoComposerAsync(
  el: HTMLElement,
  command: string,
  options: InsertComposerOptions = {},
): Promise<SkillInsertionResult> {
  const focusTarget = options.focusTarget ?? true;
  const prefix: InsertPrefix = options.prefix ?? '/';
  const timeoutMs = options.nativeHandoverTimeoutMs ?? DEFAULT_HANDOVER_TIMEOUT_MS;
  const knownCommands = options.knownCommands;

  // <textarea> / <input> cannot render rich chips — 0ms synchronous fast-path
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    return insertSkillIntoComposer(el, command, options);
  }

  const cleanCommand = command.trim().replace(/^[/\\@]+/, '');
  const activeTokens = readActiveSkillsFromComposer(el, knownCommands);
  if (activeTokens.some((t) => t.toLowerCase() === cleanCommand.toLowerCase())) {
    if (focusTarget) {
      el.focus();
      placeCaretAtEnd(el);
    }
    return {
      nextText: readComposerText(el),
      nextCursor: readComposerText(el).length,
      inserted: false,
      reason: 'already-present',
    };
  }

  const prevActive = el.ownerDocument?.activeElement as HTMLElement | null;
  const currentText = readComposerText(el);
  const barePrefixAtEnd = /(?:^|\s)[/@]$/.test(currentText);
  const needsLeadingSpace =
    !barePrefixAtEnd && currentText.length > 0 && !/\s$/.test(currentText);

  // Trigger text WITHOUT trailing space so host completion menu activates
  const triggerPayload = `${needsLeadingSpace ? ' ' : ''}${prefix}${cleanCommand}`;
  const plan = computeSkillInsertion(currentText, command, currentText.length, prefix);

  // Keep host editor focused during the brief native handover window
  el.focus();
  if (barePrefixAtEnd) {
    deleteLastCharacterInContentEditable(el);
  }
  const endRange = placeCaretAtEnd(el);

  const chipCountBefore = countChipNodes(el);
  const suppressedPopups = new Map<
    HTMLElement,
    { opacity: string; pointerEvents: string }
  >();

  const suppressPopup = (popup: HTMLElement) => {
    if (suppressedPopups.has(popup)) return;
    suppressedPopups.set(popup, {
      opacity: popup.style.opacity,
      pointerEvents: popup.style.pointerEvents,
    });
    popup.style.opacity = '0';
    popup.style.pointerEvents = 'none';
  };

  const restoreSuppressedPopups = () => {
    for (const [popup, prevStyle] of suppressedPopups.entries()) {
      try {
        popup.style.opacity = prevStyle.opacity;
        popup.style.pointerEvents = prevStyle.pointerEvents;
      } catch {
        // ignore detached nodes
      }
    }
    suppressedPopups.clear();
  };

  let popupObserver: MutationObserver | null = null;
  let optionWaitTimer: ReturnType<typeof setTimeout> | null = null;
  let onPopupMutation: (() => void) | null = null;
  let transformed = false;
  let popupsSeen = 0;
  let matchedOptionFound = false;
  let handoverReason = 'timeout';

  try {
    const doc = el.ownerDocument ?? document;
    const composerRect = el.getBoundingClientRect?.();
    const addedPopupCandidates = new Set<HTMLElement>();

    const scanAndSuppressPopups = (): HTMLElement | null => {
      const candidates = new Set<HTMLElement>(addedPopupCandidates);
      for (const p of Array.from(doc.querySelectorAll<HTMLElement>(POPUP_SELECTOR))) {
        candidates.add(p);
      }
      for (const popup of candidates) {
        if (popup.closest('[data-skilldeck-root]') || el.contains(popup)) continue;
        if (!isPopupRelevantToComposer(popup, composerRect)) continue;
        if (!suppressedPopups.has(popup)) {
          popupsSeen += 1;
        }
        suppressPopup(popup);
        const match = findExactOptionInPopup(popup, cleanCommand);
        if (match) return match;
      }
      return null;
    };

    if (typeof MutationObserver !== 'undefined') {
      popupObserver = new MutationObserver((records) => {
        for (const rec of records) {
          for (const node of Array.from(rec.addedNodes)) {
            if (!(node instanceof HTMLElement)) continue;
            if (node.closest('[data-skilldeck-root]') || el.contains(node)) continue;
            if (node.matches?.(POPUP_SELECTOR) || looksLikeFloatingMenu(node)) {
              if (isPopupRelevantToComposer(node, composerRect)) {
                addedPopupCandidates.add(node);
                suppressPopup(node);
              }
            }
            const nested = node.querySelectorAll?.<HTMLElement>(POPUP_SELECTOR);
            if (nested) {
              for (const p of Array.from(nested)) {
                if (!p.closest('[data-skilldeck-root]') && !el.contains(p) && isPopupRelevantToComposer(p, composerRect)) {
                  addedPopupCandidates.add(p);
                  suppressPopup(p);
                }
              }
            }
          }
        }
        onPopupMutation?.();
      });
      popupObserver.observe(doc.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

    const waitForExactOption = (maxWaitMs: number): Promise<HTMLElement | null> => {
      const immediate = scanAndSuppressPopups();
      if (immediate) return Promise.resolve(immediate);

      return new Promise((resolve) => {
        let settled = false;
        const finish = (found: HTMLElement | null) => {
          if (settled) return;
          settled = true;
          onPopupMutation = null;
          if (optionWaitTimer !== null) {
            clearTimeout(optionWaitTimer);
            optionWaitTimer = null;
          }
          resolve(found);
        };

        onPopupMutation = () => {
          const match = scanAndSuppressPopups();
          if (match) finish(match);
        };

        optionWaitTimer = setTimeout(() => {
          finish(scanAndSuppressPopups());
        }, maxWaitMs);
      });
    };

    // Two-step natural typing: write `<space?><prefix>` first, yield a microtask so
    // host slash-menu plugins initialize cleanly, then write `<command>`.
    const prefixPayload = `${needsLeadingSpace ? ' ' : ''}${prefix}`;
    writeContentEditablePayload(el, endRange, prefixPayload);
    dispatchKeyUp(el, prefix);
    await Promise.resolve();

    const cmdRange = placeCaretAtEnd(el);
    writeContentEditablePayload(el, cmdRange, cleanCommand);
    dispatchKeyUp(el, cleanCommand.slice(-1) || prefix);

    const matchedOption = await waitForExactOption(timeoutMs);

    if (matchedOption) {
      matchedOptionFound = true;
      dispatchClickSequence(matchedOption);
      let convertedNow = await waitForConversion(doc, el, matchedOption, chipCountBefore, 24);

      // If popup stayed open and option is aria-selected, send programmatic Tab confirmation
      if (
        !convertedNow &&
        matchedOption.isConnected &&
        matchedOption.getAttribute('aria-selected') === 'true'
      ) {
        dispatchInternalTab(el);
        convertedNow = await waitForConversion(doc, el, matchedOption, chipCountBefore, 24);
      }

      if (convertedNow) {
        transformed = true;
        handoverReason = 'converted';
      } else {
        handoverReason = 'clicked-unconfirmed';
      }
    }

    // Graceful fallback: if not transformed into a chip, append trailing space cleanly
    if (!transformed) {
      const latestText = readComposerText(el);
      if (!/\s$/.test(latestText)) {
        const tailRange = placeCaretAtEnd(el);
        writeContentEditablePayload(el, tailRange, ' ');
      }
    }
  } finally {
    if (optionWaitTimer !== null) {
      clearTimeout(optionWaitTimer);
      optionWaitTimer = null;
    }
    onPopupMutation = null;
    popupObserver?.disconnect();
    restoreSuppressedPopups();

    if (typeof window !== 'undefined' && window.__SKILLDECK_STATE__) {
      window.__SKILLDECK_STATE__.lastHandover = {
        command: cleanCommand,
        converted: transformed,
        popupsSeen,
        matchedOption: matchedOptionFound,
        reason: handoverReason,
      };
    }

    if (focusTarget) {
      el.focus();
      placeCaretAtEnd(el);
    } else if (prevActive && prevActive !== el && typeof prevActive.focus === 'function') {
      prevActive.focus();
    }
  }

  return {
    nextText: readComposerText(el),
    nextCursor: readComposerText(el).length,
    inserted: true,
    reason: 'inserted',
  };
}

/**
 * Synchronous insertion helper (kept for `<textarea>` fast-path and direct sync callers).
 */
export function insertSkillIntoComposer(
  el: HTMLElement,
  command: string,
  options: InsertComposerOptions = {},
): SkillInsertionResult {
  const focusTarget = options.focusTarget ?? true;
  const prefix: InsertPrefix = options.prefix ?? '/';
  const currentText = readComposerText(el);

  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    const cursor = el.selectionStart ?? currentText.length;
    const plan = computeSkillInsertion(currentText, command, cursor, prefix);
    if (!plan.inserted) {
      if (focusTarget) {
        el.focus();
        el.setSelectionRange(plan.nextCursor, plan.nextCursor);
      }
      return plan;
    }

    const prevActive = el.ownerDocument?.activeElement as HTMLElement | null;

    let insertedViaExec = false;
    try {
      el.focus();
      const barePrefix = /(?:^|\s)[/@]$/.test(currentText.slice(0, cursor));
      const replaceStart = barePrefix ? cursor - 1 : cursor;
      el.setSelectionRange(replaceStart, cursor);
      const before = currentText.slice(0, replaceStart);
      const after = currentText.slice(cursor);
      const cleanCommand = command.trim().replace(/^[/\\@]+/, '');
      const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
      const hasFollowingSpace = /^\s/.test(after);
      const payload = `${needsLeadingSpace ? ' ' : ''}${prefix}${cleanCommand}${hasFollowingSpace ? '' : ' '}`;

      if (typeof document.execCommand === 'function') {
        const ok = document.execCommand('insertText', false, payload);
        if (ok && el.value === plan.nextText) {
          insertedViaExec = true;
        }
      }
    } catch {
      insertedViaExec = false;
    }

    if (!insertedViaExec) {
      const proto =
        el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (nativeSetter) {
        nativeSetter.call(el, plan.nextText);
      } else {
        el.value = plan.nextText;
      }
      el.setSelectionRange(plan.nextCursor, plan.nextCursor);
      dispatchInputEvents(el, `${prefix}${command} `);
    }

    if (focusTarget) {
      el.focus();
      el.setSelectionRange(plan.nextCursor, plan.nextCursor);
    } else if (prevActive && prevActive !== el && typeof prevActive.focus === 'function') {
      prevActive.focus();
    }
    return plan;
  }

  // Rich contenteditable synchronous fallback path
  const plan = computeSkillInsertion(currentText, command, currentText.length, prefix);
  const prevActive = el.ownerDocument?.activeElement as HTMLElement | null;

  if (!plan.inserted) {
    if (focusTarget) {
      el.focus();
      placeCaretAtEnd(el);
    }
    return plan;
  }

  const cleanCommand = command.trim().replace(/^[/\\@]+/, '');
  const barePrefixAtEnd = /(?:^|\s)[/@]$/.test(currentText);
  const needsLeadingSpace =
    !barePrefixAtEnd && currentText.length > 0 && !/\s$/.test(currentText);
  const insertPayload = `${needsLeadingSpace ? ' ' : ''}${prefix}${cleanCommand} `;

  el.focus();
  if (barePrefixAtEnd) {
    deleteLastCharacterInContentEditable(el);
  }
  const endRange = placeCaretAtEnd(el);
  writeContentEditablePayload(el, endRange, insertPayload);

  if (focusTarget) {
    el.focus();
    placeCaretAtEnd(el);
  } else if (prevActive && prevActive !== el && typeof prevActive.focus === 'function') {
    prevActive.focus();
  }
  return plan;
}

/**
 * Observes changes to a composer element and notifies whenever the list of
 * active `/skill`, `@mcp`, or converted Chip tokens changes.
 */
export function observeComposerSkills(
  el: HTMLElement,
  onChange: (skills: string[]) => void,
  getKnownCommands?: () => readonly string[],
): () => void {
  let lastKey = '';
  const emit = () => {
    const skills = readActiveSkillsFromComposer(el, getKnownCommands?.());
    const key = skills.join('|');
    if (key !== lastKey) {
      lastKey = key;
      onChange(skills);
    }
  };

  emit();
  el.addEventListener('input', emit);
  el.addEventListener('keyup', emit);
  el.addEventListener('change', emit);

  let observer: MutationObserver | null = null;
  if (!(el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) && typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver(emit);
    observer.observe(el, { characterData: true, childList: true, subtree: true });
  }

  return () => {
    el.removeEventListener('input', emit);
    el.removeEventListener('keyup', emit);
    el.removeEventListener('change', emit);
    observer?.disconnect();
  };
}

function writeContentEditablePayload(
  el: HTMLElement,
  endRange: Range | null,
  payload: string,
): void {
  const beforeLen = readComposerText(el).length;

  // 1. Prefer document.execCommand('insertText'), which natively fires beforeinput once in Chromium.
  // If a Lexical/ProseMirror listener calls preventDefault() to commit asynchronously, treat as handled.
  if (typeof document.execCommand === 'function') {
    let beforeInputPrevented = false;
    const trackBeforeInput = (ev: Event) => {
      if (ev.defaultPrevented) {
        beforeInputPrevented = true;
      }
    };
    el.addEventListener('beforeinput', trackBeforeInput);
    let execOk = false;
    try {
      execOk = document.execCommand('insertText', false, payload);
    } catch {
      execOk = false;
    } finally {
      el.removeEventListener('beforeinput', trackBeforeInput);
    }

    if (execOk || beforeInputPrevented || readComposerText(el).length > beforeLen) {
      return;
    }
  }

  // 2. Fallback when execCommand is unavailable (e.g. happy-dom): dispatch beforeinput once,
  // and only mutate DOM directly if no framework handler called preventDefault().
  let handledByBeforeInput = false;
  try {
    const view = el.ownerDocument?.defaultView ?? window;
    const beforeEv = new view.InputEvent('beforeinput', {
      bubbles: true,
      cancelable: true,
      inputType: 'insertText',
      data: payload,
    });
    const notCancelled = el.dispatchEvent(beforeEv);
    if (!notCancelled || readComposerText(el).length > beforeLen) {
      handledByBeforeInput = true;
    }
  } catch {
    // ignore
  }

  if (!handledByBeforeInput) {
    insertTextNodeAtRange(el, endRange, payload);
    dispatchInputEvents(el, payload);
  }
}

function looksLikeFloatingMenu(node: HTMLElement): boolean {
  const style = node.ownerDocument?.defaultView?.getComputedStyle?.(node);
  if (style && (style.position === 'fixed' || style.position === 'absolute') && style.zIndex !== 'auto') {
    return true;
  }
  return Boolean(node.querySelector('[role="option"], [role="menuitem"], [data-command], [data-value]'));
}

function isPopupRelevantToComposer(
  popup: HTMLElement,
  composerRect?: DOMRect,
): boolean {
  if (!popup.isConnected) return false;
  if (popup.hidden || popup.getAttribute('aria-hidden') === 'true') return false;
  const hasOptions =
    Boolean(popup.querySelector(OPTION_SELECTOR)) ||
    popup.querySelectorAll('div, a').length >= 1;
  if (!hasOptions) return false;

  // If layout rects are available (real browser), ensure popup isn't an unrelated top-header/sidebar menu
  if (composerRect && composerRect.width > 0) {
    const pRect = popup.getBoundingClientRect();
    if (pRect.width > 0 && pRect.height > 0) {
      const horizOverlap =
        pRect.right >= composerRect.left - 80 && pRect.left <= composerRect.right + 80;
      const vertDist = Math.abs(pRect.bottom - composerRect.top);
      const vertNear = vertDist < 480 || pRect.top <= composerRect.bottom + 80;
      if (!horizOverlap && !vertNear) {
        return false;
      }
    }
  }
  return true;
}

function findExactOptionInPopup(popup: HTMLElement, cleanCommand: string): HTMLElement | null {
  const targetLower = cleanCommand.toLowerCase();
  const semanticOptions = Array.from(popup.querySelectorAll<HTMLElement>(OPTION_SELECTOR));

  const matchesOptionElement = (opt: HTMLElement): boolean => {
    const dataAttr =
      opt.getAttribute('data-command') ??
      opt.getAttribute('data-value') ??
      opt.dataset?.command ??
      opt.dataset?.value;

    if (dataAttr) {
      const token = dataAttr.trim().replace(/^[/\\@]+/, '').toLowerCase();
      if (token === targetLower) {
        return true;
      }
    }

    // Check individual text nodes so adjacent spans like <span>/plan</span><span>Desc</span> match cleanly!
    const doc = opt.ownerDocument;
    if (doc && typeof doc.createTreeWalker === 'function') {
      const walker = doc.createTreeWalker(opt, 4 /* NodeFilter.SHOW_TEXT */);
      let textNode = walker.nextNode();
      while (textNode) {
        const seg = (textNode.textContent ?? '').trim();
        if (seg) {
          const segToken = seg.split(/\s+/)[0]?.replace(/^[/\\@]+/, '').toLowerCase();
          if (segToken === targetLower) {
            return true;
          }
          // Only inspect the first non-empty text segment inside the row
          break;
        }
        textNode = walker.nextNode();
      }
    }

    const rawText = (opt.textContent ?? '').trim();
    if (!rawText) return false;
    const firstToken = rawText.split(/\s+/)[0]?.replace(/^[/\\@]+/, '').toLowerCase();
    return firstToken === targetLower;
  };

  for (const opt of semanticOptions) {
    if (matchesOptionElement(opt)) {
      return opt;
    }
  }

  // Fallback for host menus built purely out of <div> rows without semantic roles
  const divRows = Array.from(popup.querySelectorAll<HTMLElement>('div, a')).filter((el) => {
    const h = el.getBoundingClientRect?.().height ?? 0;
    return h === 0 || (h >= 18 && h <= 64);
  });
  for (const row of divRows) {
    // Skip container wrappers that have child divs matching the same command
    if (row.querySelector('div') && Array.from(row.children).some((c) => c instanceof HTMLElement && matchesOptionElement(c))) {
      continue;
    }
    if (matchesOptionElement(row)) {
      return row;
    }
  }

  return null;
}

function dispatchKeyUp(target: HTMLElement, key: string): void {
  const view = target.ownerDocument?.defaultView ?? window;
  try {
    target.dispatchEvent(new view.KeyboardEvent('keyup', { key, bubbles: true }));
  } catch {
    // ignore
  }
}

function dispatchClickSequence(target: HTMLElement): void {
  const view = target.ownerDocument?.defaultView ?? window;
  try {
    target.dispatchEvent(new view.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    target.dispatchEvent(new view.MouseEvent('mouseup', { bubbles: true, cancelable: true }));
  } catch {
    // ignore
  }
  target.click();
}

function dispatchInternalTab(target: HTMLElement): void {
  const view = target.ownerDocument?.defaultView ?? window;
  const ev = new view.KeyboardEvent('keydown', {
    key: 'Tab',
    code: 'Tab',
    keyCode: 9,
    bubbles: true,
    cancelable: true,
  });
  (ev as unknown as Record<symbol, boolean>)[INTERNAL_HANDOVER_EVENT_SYMBOL] = true;
  target.dispatchEvent(ev);
}

function countChipNodes(el: HTMLElement): number {
  return el.querySelectorAll(
    '[data-skill-chip], [data-command], [data-mention], [data-lexical-decorator], [contenteditable="false"]',
  ).length;
}

function waitForConversion(
  doc: Document,
  el: HTMLElement,
  matchedOption: HTMLElement,
  chipCountBefore: number,
  maxWaitMs = 24,
): Promise<boolean> {
  const isConverted = () => countChipNodes(el) > chipCountBefore || !matchedOption.isConnected;
  if (isConverted()) {
    return Promise.resolve(true);
  }

  if (typeof MutationObserver === 'undefined') {
    return new Promise((resolve) => {
      setTimeout(() => resolve(isConverted()), maxWaitMs);
    });
  }

  return new Promise((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const observer = new MutationObserver(() => {
      if (isConverted()) {
        finish(true);
      }
    });

    const finish = (result: boolean) => {
      if (settled) return;
      settled = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      observer.disconnect();
      resolve(result);
    };

    observer.observe(el, { childList: true, subtree: true, characterData: true });
    if (doc.body && doc.body !== el) {
      observer.observe(doc.body, { childList: true, subtree: true });
    }
    timer = setTimeout(() => finish(isConverted()), maxWaitMs);
  });
}

/**
 * Places caret at the deepest last text/element node inside a contenteditable container
 * (so Lexical/ProseMirror inserts inside the trailing paragraph rather than at root level).
 */
export function placeCaretAtEnd(el: HTMLElement): Range | null {
  const doc = el.ownerDocument;
  const sel = doc?.getSelection?.();
  if (!doc) return null;

  const targetNode = findDeepestLastEditableNode(el);
  const range = doc.createRange();

  if (targetNode.nodeType === Node.TEXT_NODE) {
    const len = targetNode.textContent?.length ?? 0;
    range.setStart(targetNode, len);
    range.setEnd(targetNode, len);
  } else {
    range.selectNodeContents(targetNode);
    range.collapse(false);
  }

  if (sel) {
    sel.removeAllRanges();
    sel.addRange(range);
  }
  return range;
}

function findDeepestLastEditableNode(root: Node): Node {
  let current: Node = root;
  while (current.lastChild) {
    const last = current.lastChild;
    if (last instanceof HTMLBRElement && current.childNodes.length === 1) {
      return current;
    }
    if (last instanceof HTMLBRElement && last.previousSibling) {
      current = last.previousSibling;
      continue;
    }
    current = last;
  }
  return current;
}

function insertTextNodeAtRange(el: HTMLElement, range: Range | null, payload: string): void {
  const doc = el.ownerDocument;
  if (!doc) return;
  const textNode = doc.createTextNode(payload);
  const targetRange = range ?? placeCaretAtEnd(el);
  if (targetRange) {
    targetRange.insertNode(textNode);
    targetRange.setStartAfter(textNode);
    targetRange.collapse(true);
    const sel = doc.getSelection?.();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(targetRange);
    }
    return;
  }
  el.appendChild(textNode);
}

function dispatchInputEvents(el: HTMLElement, data: string): void {
  const view = el.ownerDocument?.defaultView ?? window;
  try {
    el.dispatchEvent(
      new view.InputEvent('input', {
        bubbles: true,
        cancelable: false,
        inputType: 'insertText',
        data,
      }),
    );
  } catch {
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function deleteLastCharacterInContentEditable(el: HTMLElement): void {
  try {
    if (typeof document.execCommand === 'function' && document.execCommand('delete', false)) {
      return;
    }
  } catch {
    // fallback below
  }
  const deepest = findDeepestLastEditableNode(el);
  if (deepest.nodeType === Node.TEXT_NODE && deepest.textContent) {
    deepest.textContent = deepest.textContent.replace(/[/@](\r?\n)?$/, '$1');
  }
}

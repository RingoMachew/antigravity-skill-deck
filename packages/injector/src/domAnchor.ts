export interface ComposerAnchor {
  /** The editable input element (textarea or contenteditable) */
  composerInput: HTMLElement;
  /** The inner composer box whose width the popup aligns to */
  composerContainer: HTMLElement;
  /** The outer bordered composer shell (wraps project/branch header in New Conversation) */
  composerShell: HTMLElement;
  /** The native '+' button to mount our '/' button immediately to the right of */
  plusButton: HTMLElement | null;
  /** The toolbar container holding '+' */
  toolbarContainer: HTMLElement | null;
}

const PLUS_LABEL_REGEX =
  /(?:^|\b)(?:(?:add|attach|upload|insert)\s+(?:file|media|context|image)s?|add|attach|context|insert|plus|upload)(?:\b|$)|添加|插入|附件|上下文|\+/i;
const EXCLUDE_BUTTON_REGEX =
  /send|submit|stop|cancel|voice|mic|record|remove|delete|close|dismiss|clear|preview|发送|停止|语音|移除|删除|关闭|预览/i;

/**
 * Locates the active chat composer and its bottom-left '+' button using
 * semantic attributes and DOM topology (never hardcoded hashed class names).
 */
export function findComposerAnchor(doc: Document = document): ComposerAnchor | null {
  const composerInput = findPrimaryComposerInput(doc);
  if (!composerInput) return null;

  const composerContainer = findComposerContainer(composerInput);
  const composerShell = findComposerShell(composerContainer);
  const plusButton = findPlusButtonInContainer(composerContainer, composerInput);
  const toolbarContainer = plusButton?.parentElement ?? null;

  return {
    composerInput,
    composerContainer,
    composerShell,
    plusButton,
    toolbarContainer,
  };
}

function findPrimaryComposerInput(doc: Document): HTMLElement | null {
  const candidates: HTMLElement[] = [];

  const nodes = doc.querySelectorAll<HTMLElement>(
    'textarea, [contenteditable="true"], [role="textbox"]',
  );
  for (const el of Array.from(nodes)) {
    if (el.closest('[data-skilldeck-root]')) continue;
    if (!isElementVisible(el)) continue;

    // Exclude search/filter inputs (both <input> and contenteditable/textbox search bars)
    const aria = [
      el.getAttribute('aria-label'),
      el.getAttribute('placeholder'),
      el.getAttribute('data-placeholder'),
      el.getAttribute('role'),
    ]
      .filter(Boolean)
      .join(' ');
    if (/\b(?:search|filter|find)\b|搜索|查找|筛选/i.test(aria) || el.getAttribute('role') === 'searchbox') {
      continue;
    }
    candidates.push(el);
  }

  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0]!;

  return candidates
    .map((el) => {
      const rect = el.getBoundingClientRect();
      const aria = (el.getAttribute('aria-label') ?? '') + ' ' + (el.getAttribute('placeholder') ?? '');
      let score = rect.bottom + rect.width * 0.5;
      if (/ask|message|prompt|chat|type|输入|提问|对话/i.test(aria)) score += 500;
      if (el.getAttribute('contenteditable') === 'true' || el.tagName === 'TEXTAREA') score += 200;
      return { el, score };
    })
    .sort((a, b) => b.score - a.score)[0]!.el;
}

function findComposerContainer(input: HTMLElement): HTMLElement {
  const form = input.closest('form');
  if (form instanceof HTMLElement && form.querySelectorAll('button').length > 0) {
    return form;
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

/**
 * Walks up from the inner composerContainer to locate the outer bordered composer shell
 * (which wraps header controls like project/branch selectors in New Conversation).
 * Falls back to composerContainer if no bounded outer shell is found.
 */
export function findComposerShell(composerContainer: HTMLElement): HTMLElement {
  const doc = composerContainer.ownerDocument;
  const win = doc?.defaultView;
  const baseRect = composerContainer.getBoundingClientRect();
  if (baseRect.width <= 0 || baseRect.height <= 0) {
    return composerContainer;
  }

  const maxShellHeight = Math.min(520, (win?.innerHeight || 900) * 0.65);
  let shell: HTMLElement = composerContainer;
  let cur: HTMLElement | null = composerContainer.parentElement;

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

    // Stop climbing if the ancestor expands into a full-pane layout wrapper
    if (
      r.width > baseRect.width + 48 ||
      baseRect.top - r.top > 120 ||
      r.height > maxShellHeight
    ) {
      break;
    }

    const geometryMatches =
      r.width >= baseRect.width - 2 &&
      Math.abs(r.bottom - baseRect.bottom) <= 28 &&
      r.top <= baseRect.top;

    if (geometryMatches) {
      const hasBorder =
        Boolean(style) &&
        ((parseFloat(style!.borderTopWidth) > 0 && style!.borderTopStyle !== 'none') ||
          (parseFloat(style!.borderLeftWidth) > 0 && style!.borderLeftStyle !== 'none'));
      const hasBg =
        Boolean(style?.backgroundColor) &&
        style!.backgroundColor !== 'transparent' &&
        style!.backgroundColor !== 'rgba(0, 0, 0, 0)';
      const hasRadius = Boolean(style) && parseFloat(style!.borderTopLeftRadius) >= 6;

      let hasHeaderControls = false;
      const controls = cur.querySelectorAll<HTMLElement>('button, [role="button"], [role="combobox"]');
      for (const ctrl of Array.from(controls)) {
        if (ctrl.closest('[data-skilldeck-root]') || !isElementVisible(ctrl)) continue;
        const cr = ctrl.getBoundingClientRect();
        if (cr.height > 0 && cr.bottom <= baseRect.top + 4) {
          hasHeaderControls = true;
          break;
        }
      }

      if (hasBorder || hasBg || hasRadius || hasHeaderControls) {
        shell = cur;
      }
    }

    cur = cur.parentElement;
  }

  return shell;
}

/**
 * Detects whether Antigravity currently has a native dropdown, option menu,
 * autocomplete listbox, or modal dialog open so QuickPinBar can auto-hide.
 */
export function hasActiveNativeOverlay(
  doc: Document = document,
  anchor: ComposerAnchor | null = null,
): boolean {
  if (anchor) {
    if (anchor.composerInput.getAttribute('aria-expanded') === 'true') {
      return true;
    }
    const scope = anchor.composerShell.isConnected
      ? anchor.composerShell
      : anchor.composerContainer;
    if (scope.isConnected) {
      const triggers = scope.querySelectorAll<HTMLElement>(
        'button[aria-expanded="true"], [role="button"][aria-expanded="true"], [role="combobox"][aria-expanded="true"], button[data-state="open"], [role="combobox"][data-state="open"]',
      );
      for (const el of Array.from(triggers)) {
        if (!el.closest('[data-skilldeck-root]') && isElementVisible(el)) {
          return true;
        }
      }
    }
  }

  const overlays = doc.querySelectorAll<HTMLElement>(
    '[role="menu"], [role="listbox"], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [data-radix-popper-content-wrapper]',
  );
  const win = doc.defaultView;

  for (const el of Array.from(overlays)) {
    if (el.closest('[data-skilldeck-root]')) continue;
    if (!isElementVisible(el)) continue;

    const rect = el.getBoundingClientRect();
    if (rect.width <= 20 || rect.height <= 20) continue;

    if (
      el.getAttribute('aria-modal') === 'true' ||
      el.hasAttribute('data-radix-popper-content-wrapper') ||
      el.closest('[data-radix-popper-content-wrapper]') !== null
    ) {
      return true;
    }

    // Exclude full-height persistent sidebars/drawers that happen to use fixed/absolute positioning
    const vh = win?.innerHeight || 900;
    if (rect.height >= vh * 0.8 && rect.top <= 40) {
      continue;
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
}

function findPlusButtonInContainer(
  container: HTMLElement,
  composerInput: HTMLElement,
): HTMLElement | null {
  const buttons = Array.from(container.querySelectorAll<HTMLElement>('button')).filter(
    (b) => !b.closest('[data-skilldeck-root]') && isElementVisible(b),
  );
  if (buttons.length === 0) return null;

  const containerRect = container.getBoundingClientRect();
  const inputRect = composerInput.getBoundingClientRect();

  const scored = buttons
    .map((btn, index) => {
      const rect = btn.getBoundingClientRect();

      // Strictly skip buttons located above the composer input (e.g. attached file/image preview cards)
      if (inputRect.height > 0 && rect.height > 0 && rect.bottom <= inputRect.top + 4) {
        return { btn, score: -10000 };
      }

      let score = 0;
      const label = [
        btn.getAttribute('aria-label'),
        btn.getAttribute('title'),
        btn.getAttribute('data-tooltip'),
        btn.textContent,
      ]
        .filter(Boolean)
        .join(' ')
        .trim();

      if (EXCLUDE_BUTTON_REGEX.test(label)) {
        score -= 600;
      }

      const ownText = (btn.textContent ?? '').trim();
      if (ownText.length > 0 && ownText !== '+') {
        score -= 300;
      }

      if (label === '+') {
        score += 400;
      } else if (PLUS_LABEL_REGEX.test(label)) {
        score += 300;
      }

      if (looksLikePlusSvg(btn)) {
        score += 220;
      }

      if (containerRect.width > 0) {
        const relativeX = (rect.left - containerRect.left) / containerRect.width;
        if (relativeX < 0.35) score += 120;
        else if (relativeX > 0.65) score -= 120;
      }

      if (inputRect.height > 0 && rect.height > 0 && rect.top >= inputRect.bottom - 8) {
        score += 180;
      } else if (inputRect.height > 0 && rect.top >= inputRect.top) {
        score += 60;
      }

      if (rect.width > 0 && rect.width <= 44 && rect.height <= 44) {
        score += 40;
      }

      score -= index * 2;
      return { btn, score };
    })
    .filter((entry) => entry.score > -5000);

  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];
  return top && top.score > 0 ? top.btn : null;
}

/**
 * Checks whether a button's SVG icon represents an orthogonal '+' cross (excluding diagonal 'x' or parallel '=').
 */
export function looksLikePlusSvg(button: HTMLElement): boolean {
  const svg = button.querySelector('svg');
  if (!svg) return false;

  const lines = Array.from(svg.querySelectorAll('line'));
  if (lines.length === 2) {
    const coords = lines.map((line) => ({
      x1: Number(line.getAttribute('x1') ?? 0),
      y1: Number(line.getAttribute('y1') ?? 0),
      x2: Number(line.getAttribute('x2') ?? 0),
      y2: Number(line.getAttribute('y2') ?? 0),
    }));

    const isHorizontal = (l: (typeof coords)[number]) =>
      Math.abs(l.y1 - l.y2) <= 1.5 && Math.abs(l.x1 - l.x2) >= 4;
    const isVertical = (l: (typeof coords)[number]) =>
      Math.abs(l.x1 - l.x2) <= 1.5 && Math.abs(l.y1 - l.y2) >= 4;

    const hasHorizAndVert =
      (isHorizontal(coords[0]!) && isVertical(coords[1]!)) ||
      (isVertical(coords[0]!) && isHorizontal(coords[1]!));

    if (hasHorizAndVert) {
      return true;
    }
  }

  const paths = Array.from(svg.querySelectorAll('path')).map(
    (p) => p.getAttribute('d') ?? '',
  );
  const joined = paths.join(' ');
  const hasLucidePlusPair =
    /M\s*5\s*[,\s]\s*12\s*h\s*14/i.test(joined) && /M\s*12\s*[,\s]\s*5\s*v\s*14/i.test(joined);
  if (
    hasLucidePlusPair ||
    /M\s*12\s*[,\s]\s*[45].*12\s*[,\s]\s*19|M\s*5\s*[,\s]\s*12.*19\s*[,\s]\s*12/i.test(joined) ||
    /M\s*19\s+13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z/i.test(joined) ||
    /M\s*11\s+11V5h2v6h6v2h-6v6h-2v-6H5v-2z/i.test(joined)
  ) {
    return true;
  }

  const cls = (svg.getAttribute('class') ?? '') + ' ' + (svg.getAttribute('data-icon') ?? '');
  return /\b(?:plus|add)\b/i.test(cls);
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

export function inferWorkspacePathFromPage(doc: Document = document): string | undefined {
  try {
    const params = new URLSearchParams(doc.defaultView?.location?.search ?? '');
    const fromParam =
      params.get('workspace') ?? params.get('workspacePath') ?? params.get('cwd') ?? params.get('folder');
    if (fromParam) return fromParam;
  } catch {
    // ignore
  }
  return undefined;
}

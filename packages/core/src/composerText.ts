export interface SkillInsertionResult {
  nextText: string;
  nextCursor: number;
  inserted: boolean;
  reason: 'inserted' | 'already-present';
}

export type InsertPrefix = '/' | '@';

const TOKEN_REGEX = /(?:^|\s)([/@])([a-zA-Z0-9][a-zA-Z0-9_.:-]*)(?=\s|$)/g;

/**
 * Extracts all standalone `/skill-name` or `@mcp-server` tokens currently present in the composer input.
 * Returns normalized token names (without prefix) for active indicator matching.
 */
export function extractActiveSkills(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  let match: RegExpExecArray | null;
  TOKEN_REGEX.lastIndex = 0;

  while ((match = TOKEN_REGEX.exec(text)) !== null) {
    const cmd = match[2];
    if (cmd && !seen.has(cmd.toLowerCase())) {
      seen.add(cmd.toLowerCase());
      found.push(cmd);
    }
  }
  return found;
}

/**
 * Extracts prefixed tokens (`"/plan"`, `"@canva_canva"`) for exact prefix-aware dedup.
 */
export function extractPrefixedTokens(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  let match: RegExpExecArray | null;
  TOKEN_REGEX.lastIndex = 0;

  while ((match = TOKEN_REGEX.exec(text)) !== null) {
    const token = `${match[1]}${match[2]}`;
    if (!seen.has(token.toLowerCase())) {
      seen.add(token.toLowerCase());
      found.push(token);
    }
  }
  return found;
}

/**
 * Computes the updated input text when inserting a skill or MCP mention:
 * - Prevents duplicate insertion if `<prefix><command>` is already present in the input.
 * - Ensures a separating space before `<prefix>` when preceded by non-whitespace.
 * - Replaces a bare trailing `/` or `@` right before the cursor.
 * - Always ensures a trailing space so the user can keep typing.
 */
export function computeSkillInsertion(
  currentText: string,
  command: string,
  cursorOffset?: number,
  prefix: InsertPrefix = '/',
): SkillInsertionResult {
  const cleanCommand = command.trim().replace(/^[/\\@]+/, '');
  const expectedToken = `${prefix}${cleanCommand}`.toLowerCase();
  const existing = extractPrefixedTokens(currentText);
  if (existing.some((t) => t.toLowerCase() === expectedToken)) {
    return {
      nextText: currentText,
      nextCursor: currentText.length,
      inserted: false,
      reason: 'already-present',
    };
  }

  const pos =
    cursorOffset !== undefined && cursorOffset >= 0 && cursorOffset <= currentText.length
      ? cursorOffset
      : currentText.length;

  const before = currentText.slice(0, pos);
  const after = currentText.slice(pos);

  // If the user already typed a bare trailing `/` or `@` right before cursor, replace it
  const barePrefixBefore = /(?:^|\s)[/@]$/.test(before);
  const trimmedBefore = barePrefixBefore ? before.slice(0, -1) : before;

  const needsLeadingSpace = trimmedBefore.length > 0 && !/\s$/.test(trimmedBefore);
  const hasFollowingSpace = /^\s/.test(after);

  const token = `${needsLeadingSpace ? ' ' : ''}${prefix}${cleanCommand}${hasFollowingSpace ? '' : ' '}`;
  const nextText = `${trimmedBefore}${token}${after}`;
  const nextCursor = trimmedBefore.length + token.length + (hasFollowingSpace ? 1 : 0);

  return {
    nextText,
    nextCursor: Math.min(nextCursor, nextText.length),
    inserted: true,
    reason: 'inserted',
  };
}

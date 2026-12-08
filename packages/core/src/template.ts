/**
 * Pure browser-safe Markdown template helpers for SKILL.md and prompt templates.
 * Zero DOM, Browser, or Node API dependencies.
 */

const FRONTMATTER_REGEX = /^---\s*\n[\s\S]*?\n---(?:\s*\n|$)/;
const PLACEHOLDER_REGEX = /\{\{\s*([A-Za-z0-9_\u4e00-\u9fff-]+)\s*\}\}/g;
const INPUT_PLACEHOLDER_REGEX = /\{\{\s*input\s*\}\}/gi;

/**
 * Strips UTF-8 BOM and leading YAML frontmatter block (`--- ... ---`) from a SKILL.md document,
 * returning the trimmed Markdown body.
 */
export function stripSkillFrontmatter(markdown: string): string {
  const normalized = markdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  return normalized.replace(FRONTMATTER_REGEX, '').trim();
}

/**
 * Extracts unique custom `{{variable}}` placeholder names in order of appearance,
 * excluding the reserved `{{input}}` placeholder.
 */
export function extractTemplateVariables(body: string): string[] {
  const seen = new Set<string>();
  const vars: string[] = [];
  for (const match of body.matchAll(PLACEHOLDER_REGEX)) {
    const rawName = match[1]?.trim();
    if (!rawName) continue;
    const lower = rawName.toLowerCase();
    if (lower === 'input' || seen.has(lower)) continue;
    seen.add(lower);
    vars.push(rawName);
  }
  return vars;
}

/**
 * Renders a prompt/skill template body against the user's current composer text and optional variable values:
 * - Replaces custom `{{var}}` placeholders using `vars` (case-insensitive key match).
 * - If `{{input}}` is present, substitutes it with `currentInput.trim()`.
 * - Otherwise, if `currentInput.trim()` is non-empty, non-destructively prepends the template above the existing text.
 */
export function renderSkillTemplate(
  body: string,
  currentInput: string,
  vars: Record<string, string> = {},
): string {
  const normalizedVars = new Map<string, string>();
  for (const [key, value] of Object.entries(vars)) {
    normalizedVars.set(key.trim().toLowerCase(), value);
  }

  const trimmedInput = currentInput.trim();
  const hasInputSlot = INPUT_PLACEHOLDER_REGEX.test(body);
  // Reset regex lastIndex since it has the global flag
  INPUT_PLACEHOLDER_REGEX.lastIndex = 0;

  let rendered = body.replace(PLACEHOLDER_REGEX, (fullMatch, name: string) => {
    const lower = name.trim().toLowerCase();
    if (lower === 'input') {
      return trimmedInput;
    }
    const replacement = normalizedVars.get(lower);
    return replacement !== undefined ? replacement : fullMatch;
  });

  rendered = rendered.trim();

  if (!hasInputSlot && trimmedInput.length > 0) {
    return `${rendered}\n\n---\n\n${trimmedInput}`;
  }

  return rendered;
}

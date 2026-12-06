export interface ParsedSkillFrontmatter {
  name?: string;
  description?: string;
  disableSlashCommand?: boolean;
}

export interface ParsedPluginManifest {
  name?: string;
  displayName?: string;
  description?: string;
  disabled?: boolean;
}

export interface ParsedMcpServerEntry {
  name: string;
  command?: string;
  url?: string;
}

const BLOCK_SCALARS = new Set(['>', '>-', '>+', '|', '|-', '|+']);

/**
 * Parses YAML frontmatter from a SKILL.md document without external dependencies.
 * Strips UTF-8 BOM, supports quoted values, unquoted inline comments, and YAML block scalars (>, >-, >+, |, |-, |+).
 */
export function parseSkillFrontmatter(markdown: string): ParsedSkillFrontmatter {
  const normalized = markdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\s*\n([\s\S]*?)\n---(?:\s*\n|$)/);
  if (!match || !match[1]) {
    return {};
  }

  const lines = match[1].split('\n');
  const fields: Record<string, string> = {};

  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    const keyMatch = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!keyMatch || !keyMatch[1]) {
      i += 1;
      continue;
    }

    const key = keyMatch[1];
    const rawValue = (keyMatch[2] ?? '').trim();

    // Support block scalar indicator even with trailing comment, e.g. `>- # desc`
    const indicatorMatch = rawValue.match(/^([>|][+-]?)(?:\s+#.*)?$/);
    if (indicatorMatch && BLOCK_SCALARS.has(indicatorMatch[1]!)) {
      const folded = indicatorMatch[1]!.startsWith('>');
      const blockLines: string[] = [];
      i += 1;
      let baseIndent: number | null = null;
      while (i < lines.length) {
        const nextLine = lines[i] ?? '';
        if (nextLine.trim() === '') {
          blockLines.push('');
          i += 1;
          continue;
        }
        const indentMatch = nextLine.match(/^(\s+)/);
        if (!indentMatch || !indentMatch[1]) {
          break;
        }
        const indent = indentMatch[1].length;
        if (baseIndent === null) {
          baseIndent = indent;
        }
        if (indent < baseIndent) {
          break;
        }
        blockLines.push(nextLine.slice(baseIndent));
        i += 1;
      }

      const value = folded
        ? blockLines
            .map((l) => l.trim())
            .filter(Boolean)
            .join(' ')
        : blockLines.join('\n').trim();
      fields[key] = value;
      continue;
    }

    fields[key] = parseYamlSingleValue(rawValue);
    i += 1;
  }

  const result: ParsedSkillFrontmatter = {};
  if (fields.name) {
    result.name = fields.name.trim();
  }
  if (fields.description) {
    result.description = collapseWhitespace(fields.description);
  }
  if (fields['disable-slash-command'] !== undefined) {
    result.disableSlashCommand = fields['disable-slash-command'].toLowerCase() === 'true';
  }
  return result;
}

/**
 * Strips UTF-8 BOM, line/block comments, and trailing commas from JSONC
 * cleanly inside a single state-machine pass (never altering string contents).
 */
export function parseJsonc<T = unknown>(raw: string): T | null {
  try {
    const cleanInput = raw.replace(/^\uFEFF/, '');
    let out = '';
    let inString = false;
    let escaped = false;
    let inLineComment = false;
    let inBlockComment = false;

    for (let i = 0; i < cleanInput.length; i += 1) {
      const ch = cleanInput[i]!;
      const next = cleanInput[i + 1];

      if (inLineComment) {
        if (ch === '\n') {
          inLineComment = false;
          out += ch;
        }
        continue;
      }

      if (inBlockComment) {
        if (ch === '*' && next === '/') {
          inBlockComment = false;
          i += 1;
        }
        continue;
      }

      if (inString) {
        out += ch;
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
        out += ch;
        continue;
      }

      if (ch === '/' && next === '/') {
        inLineComment = true;
        i += 1;
        continue;
      }

      if (ch === '/' && next === '*') {
        inBlockComment = true;
        i += 1;
        continue;
      }

      // Skip trailing commas outside strings when the next non-whitespace token is '}' or ']'
      if (ch === ',') {
        let j = i + 1;
        while (j < cleanInput.length) {
          const look = cleanInput[j]!;
          if (look === ' ' || look === '\t' || look === '\r' || look === '\n') {
            j += 1;
            continue;
          }
          if (look === '/' && cleanInput[j + 1] === '/') {
            j += 2;
            while (j < cleanInput.length && cleanInput[j] !== '\n') j += 1;
            continue;
          }
          if (look === '/' && cleanInput[j + 1] === '*') {
            j += 2;
            while (j < cleanInput.length && !(cleanInput[j] === '*' && cleanInput[j + 1] === '/')) {
              j += 1;
            }
            j += 2;
            continue;
          }
          break;
        }
        if (cleanInput[j] === '}' || cleanInput[j] === ']') {
          continue;
        }
      }

      out += ch;
    }

    return JSON.parse(out) as T;
  } catch {
    return null;
  }
}

export function parsePluginManifest(raw: string): ParsedPluginManifest {
  const parsed = parseJsonc<Record<string, unknown>>(raw);
  if (!parsed || typeof parsed !== 'object') {
    return {};
  }
  return {
    name: typeof parsed.name === 'string' ? parsed.name.trim() : undefined,
    displayName: typeof parsed.displayName === 'string' ? parsed.displayName.trim() : undefined,
    description: typeof parsed.description === 'string' ? collapseWhitespace(parsed.description) : undefined,
    disabled: typeof parsed.disabled === 'boolean' ? parsed.disabled : undefined,
  };
}

export function parseMcpConfig(raw: string): ParsedMcpServerEntry[] {
  const parsed = parseJsonc<Record<string, unknown>>(raw);
  if (!parsed || typeof parsed !== 'object') {
    return [];
  }
  const servers = parsed.mcpServers;
  if (!servers || typeof servers !== 'object' || Array.isArray(servers)) {
    return [];
  }

  const entries: ParsedMcpServerEntry[] = [];
  for (const [name, cfg] of Object.entries(servers as Record<string, unknown>)) {
    if (!cfg || typeof cfg !== 'object') continue;
    const obj = cfg as Record<string, unknown>;
    entries.push({
      name,
      command: typeof obj.command === 'string' ? obj.command : undefined,
      url: typeof obj.url === 'string' ? obj.url : typeof obj.serverUrl === 'string' ? obj.serverUrl : undefined,
    });
  }
  return entries;
}

function parseYamlSingleValue(rawValue: string): string {
  const quote = rawValue[0];
  if (quote === '"' || quote === "'") {
    for (let i = 1; i < rawValue.length; i += 1) {
      if (quote === '"' && rawValue[i] === '\\') {
        i += 1;
        continue;
      }
      if (rawValue[i] === quote) {
        return rawValue.slice(1, i);
      }
    }
  }
  // Strip unquoted YAML inline comment (` # ...`)
  const commentIdx = rawValue.search(/\s+#/);
  const withoutComment = commentIdx === -1 ? rawValue : rawValue.slice(0, commentIdx);
  return withoutComment.trim();
}

function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

import { describe, expect, it } from 'vitest';
import {
  parseJsonc,
  parseMcpConfig,
  parsePluginManifest,
  parseSkillFrontmatter,
} from '../src/parser.js';

describe('parser', () => {
  it('parses single-line and multiline folded YAML frontmatter', () => {
    const md = `---
name: my-workflow
description: >-
  Run strict architecture checks
  and summarize findings.
disable-slash-command: false
---
# Heading
Body content`;

    const fm = parseSkillFrontmatter(md);
    expect(fm).toEqual({
      name: 'my-workflow',
      description: 'Run strict architecture checks and summarize findings.',
      disableSlashCommand: false,
    });
  });

  it('handles disable-slash-command: true and quoted strings', () => {
    const md = `---
name: "ui-helper"
description: 'Internal helper skill'
disable-slash-command: true
---`;
    const fm = parseSkillFrontmatter(md);
    expect(fm.name).toBe('ui-helper');
    expect(fm.description).toBe('Internal helper skill');
    expect(fm.disableSlashCommand).toBe(true);
  });

  it('parses JSONC with comments, URLs inside strings, and trailing commas', () => {
    const jsonc = `{
      // Plugin manifest comment
      "name": "canva",
      "displayName": "Canva",
      "homepage": "https://canva.com/docs", /* inline block comment */
      "disabled": false,
    }`;
    const parsed = parseJsonc<Record<string, unknown>>(jsonc);
    expect(parsed).toEqual({
      name: 'canva',
      displayName: 'Canva',
      homepage: 'https://canva.com/docs',
      disabled: false,
    });
  });

  it('strips UTF-8 BOM, supports >+ / |+ block scalars, and strips unquoted inline comments', () => {
    const md = `\uFEFF---
name: /bom skill  # trailing comment
description: >+
  Line one
  Line two
disable-slash-command: true # keep hidden
---`;

    const fm = parseSkillFrontmatter(md);
    expect(fm).toEqual({
      name: '/bom skill',
      description: 'Line one Line two',
      disableSlashCommand: true,
    });
  });

  it('preserves ", ]" and ", }" inside JSONC strings while stripping real trailing commas', () => {
    const jsonc = `\uFEFF{
      // comment
      "name": "tricky",
      "description": "Keep [, ] and {, } safely inside strings",
      "arr": [1, 2, ],
    }`;
    const parsed = parseJsonc<Record<string, unknown>>(jsonc);
    expect(parsed).toEqual({
      name: 'tricky',
      description: 'Keep [, ] and {, } safely inside strings',
      arr: [1, 2],
    });
  });

  it('parses plugin manifest and MCP config', () => {
    const manifest = parsePluginManifest(`{
      "name": "figma",
      "displayName": "Figma Design",
      "description": "Design to code",
    }`);
    expect(manifest.displayName).toBe('Figma Design');

    const servers = parseMcpConfig(`{
      "mcpServers": {
        "sqlite": { "command": "npx", "args": ["sqlite-mcp"] },
        "remote-api": { "url": "https://example.com/mcp" }
      }
    }`);
    expect(servers).toHaveLength(2);
    expect(servers[0]).toEqual({ name: 'sqlite', command: 'npx', url: undefined });
    expect(servers[1]).toEqual({ name: 'remote-api', command: undefined, url: 'https://example.com/mcp' });
  });
});

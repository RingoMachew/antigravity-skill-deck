import { describe, expect, it } from 'vitest';
import {
  extractTemplateVariables,
  renderSkillTemplate,
  stripSkillFrontmatter,
} from '../src/template.js';

describe('template utilities', () => {
  it('strips UTF-8 BOM and YAML frontmatter while keeping Markdown body', () => {
    const md = `\uFEFF---
name: code-review
description: >-
  Run a strict review
---

# Review Checklist
Check edge cases.
`;
    expect(stripSkillFrontmatter(md)).toBe('# Review Checklist\nCheck edge cases.');
  });

  it('extracts unique custom variables in order and excludes {{input}}', () => {
    const body = 'Translate {{input}} into {{language}} with a {{tone}} tone. Repeat {{LANGUAGE}}.';
    expect(extractTemplateVariables(body)).toEqual(['language', 'tone']);
  });

  it('renders templates with {{input}} slot, custom vars, and non-destructive prepending', () => {
    const withInput = 'Translate into {{language}}:\n\n{{input}}';
    expect(renderSkillTemplate(withInput, 'Hello world', { language: 'Japanese' })).toBe(
      'Translate into Japanese:\n\nHello world',
    );

    const withoutInput = 'Act as a strict reviewer.';
    expect(renderSkillTemplate(withoutInput, 'const x = 1;')).toBe(
      'Act as a strict reviewer.\n\n---\n\nconst x = 1;',
    );
    expect(renderSkillTemplate(withoutInput, '   ')).toBe('Act as a strict reviewer.');
  });
});

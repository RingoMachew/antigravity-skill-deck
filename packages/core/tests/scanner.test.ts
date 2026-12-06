import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scanAllSkills } from '../src/scanner.js';

const tempDirs: string[] = [];

function createFixtureTree(): {
  root: string;
  workspaceDir: string;
  homeDir: string;
  configDir: string;
  appDataDir: string;
} {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skilldeck-scan-'));
  tempDirs.push(root);

  const workspaceDir = path.join(root, 'repo', 'subpkg');
  const repoRoot = path.join(root, 'repo');
  const homeDir = path.join(root, 'home');
  const configDir = path.join(homeDir, '.gemini', 'config');
  const appDataDir = path.join(homeDir, '.gemini', 'antigravity');

  fs.mkdirSync(path.join(repoRoot, '.git'), { recursive: true });
  fs.mkdirSync(workspaceDir, { recursive: true });

  // Workspace single-file .md skill at repo root
  writeFile(
    path.join(repoRoot, '.agent', 'skills', 'quick-fix.md'),
    `---\nname: /quick fix\ndescription: Single-file skill\n---\n`,
  );
  // Workspace override of a global skill name
  writeFile(
    path.join(workspaceDir, '.agents', 'skills', 'code-review', 'SKILL.md'),
    `---\nname: code-review\ndescription: Workspace-specific code review\n---\n`,
  );

  // User global skills
  writeFile(
    path.join(configDir, 'skills', 'code-review', 'SKILL.md'),
    `---\nname: code-review\ndescription: Global code review\n---\n`,
  );
  writeFile(
    path.join(configDir, 'skills', 'tdd', 'SKILL.md'),
    `---\nname: tdd\ndescription: Strict Red-Green-Refactor TDD\n---\n`,
  );

  // Enabled third-party plugin with skill + MCP server
  writeFile(
    path.join(configDir, 'plugins', 'canva', 'plugin.json'),
    `{ "name": "canva", "displayName": "Canva", "description": "Canva tools" }`,
  );
  writeFile(
    path.join(configDir, 'plugins', 'canva', 'skills', 'brand-check', 'SKILL.md'),
    `---\nname: canva-brand-check\ndescription: Audit design against brand kit\n---\n`,
  );
  writeFile(
    path.join(configDir, 'plugins', 'canva', 'mcp_config.json'),
    `{ "mcpServers": { "canva": { "url": "https://mcp.canva.com/mcp" } } }`,
  );

  // Disabled plugin via config.json override
  writeFile(
    path.join(configDir, 'plugins', 'disabled-one', 'plugin.json'),
    `{ "name": "disabled-one" }`,
  );
  writeFile(
    path.join(configDir, 'plugins', 'disabled-one', 'skills', 'secret', 'SKILL.md'),
    `---\nname: disabled-skill\ndescription: Should be excluded\n---\n`,
  );
  writeFile(
    path.join(configDir, 'config.json'),
    `{ "plugins": { "disabled-one": { "enabled": false } } }`,
  );

  // Built-in skill with disable-slash-command: true (should be filtered out by default)
  writeFile(
    path.join(appDataDir, 'builtin', 'skills', 'hidden-ui', 'SKILL.md'),
    `---\nname: hidden-ui\ndescription: Internal\ndisable-slash-command: true\n---\n`,
  );
  writeFile(
    path.join(appDataDir, 'builtin', 'skills', 'run-workflow', 'SKILL.md'),
    `---\nname: run-workflow\ndescription: Orchestrate workflow scripts\n---\n`,
  );

  return { root, workspaceDir, homeDir, configDir, appDataDir };
}

function writeFile(target: string, content: string) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf8');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('scanAllSkills', () => {
  it('discovers workspace, global, plugin, MCP, and builtin items with proper precedence', () => {
    const env = createFixtureTree();
    const summary = scanAllSkills({
      workspaceDir: env.workspaceDir,
      homeDir: env.homeDir,
      configDir: env.configDir,
      appDataDir: env.appDataDir,
    });

    const byCommand = new Map(summary.items.map((i) => [i.command, i]));

    // Workspace overrides global code-review
    expect(byCommand.get('code-review')?.sourceKind).toBe('workspace');
    expect(byCommand.get('code-review')?.description).toBe('Workspace-specific code review');

    // Repo root single-file .agent/skills/quick-fix.md discovered and sanitized
    expect(byCommand.get('quick-fix')?.category).toBe('my-skills');
    expect(byCommand.get('quick-fix')?.insertPrefix).toBe('/');

    // Global skill discovered
    expect(byCommand.get('tdd')?.sourceKind).toBe('user-global');

    // Enabled plugin skill & MCP discovered (MCP uses '@' mention prefix)
    expect(byCommand.get('canva-brand-check')?.category).toBe('plugins');
    expect(byCommand.get('canva-brand-check')?.pluginId).toBe('canva');
    expect(byCommand.get('canva_canva')?.sourceKind).toBe('mcp-server');
    expect(byCommand.get('canva_canva')?.insertPrefix).toBe('@');

    // Disabled plugin excluded
    expect(byCommand.has('disabled-skill')).toBe(false);

    // Built-in slash command & skill discovered, disable-slash-command excluded
    expect(byCommand.get('plan')?.category).toBe('builtin');
    expect(byCommand.get('run-workflow')?.category).toBe('builtin');
    expect(byCommand.has('hidden-ui')).toBe(false);
  });
});

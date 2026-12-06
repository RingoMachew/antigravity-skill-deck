import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getBuiltinCommands } from './builtins.js';
import { createTranslator, type MessageKey, type Translator } from './i18n/index.js';
import {
  parseJsonc,
  parseMcpConfig,
  parsePluginManifest,
  parseSkillFrontmatter,
} from './parser.js';
import type { ScanOptions, ScanSummary, SkillItem } from './types.js';

const WORKSPACE_AGENT_DIRS = ['.agents', '.agent', '_agents', '_agent'] as const;
const MAX_SKILL_READ_BYTES = 256 * 1024;
const MAX_CONFIG_READ_BYTES = 128 * 1024;

interface GlobalConfigPluginsMap {
  plugins?: Record<string, { enabled?: boolean }>;
}

/**
 * Scans workspace, user-global, installed plugin/MCP, and built-in skills.
 * Precedence (highest wins on duplicate command names):
 * 1. Workspace customizations (walking up from workspaceDir(s) to repo root)
 * 2. User global skills (~/.gemini/config/skills & ~/.agents/skills)
 * 3. Built-in slash commands
 * 4. Installed third-party plugins & MCP servers (~/.gemini/config/plugins & mcp_config.json)
 * 5. Built-in skills & built-in plugins (~/.gemini/antigravity/builtin)
 */
export function scanAllSkills(options: ScanOptions = {}): ScanSummary {
  const homeDir = options.homeDir ?? os.homedir();
  const configDir = options.configDir ?? path.join(homeDir, '.gemini', 'config');
  const appDataDir = options.appDataDir ?? path.join(homeDir, '.gemini', 'antigravity');
  const includeDisabled = options.includeDisabledPlugins ?? false;
  const includeHidden = options.includeHiddenSlashCommands ?? false;
  const t = createTranslator(options.locale);

  const scannedPaths: string[] = [];
  const seenKeys = new Set<string>();
  const seenRealDirs = new Set<string>();
  const items: SkillItem[] = [];

  const pushUnique = (item: SkillItem) => {
    if (!includeHidden && item.disableSlashCommand) {
      return;
    }
    const prefix = item.insertPrefix ?? '/';
    const key = `${prefix}${item.command.toLowerCase()}`;
    if (seenKeys.has(key)) {
      return;
    }
    seenKeys.add(key);
    items.push(item);
  };

  // 1. Workspace skills (walking from each workspaceDir up to repo root)
  const workspaceRoots = new Set<string>();
  if (options.workspaceDir) workspaceRoots.add(options.workspaceDir);
  if (options.workspaceDirs) {
    for (const d of options.workspaceDirs) {
      if (d) workspaceRoots.add(d);
    }
  }

  for (const wsDir of workspaceRoots) {
    const ancestors = collectWorkspaceAncestors(wsDir);
    for (const dir of ancestors) {
      for (const agentFolder of WORKSPACE_AGENT_DIRS) {
        const skillsRoot = path.join(dir, agentFolder, 'skills');
        if (isDirectory(skillsRoot)) {
          const real = safeRealPath(skillsRoot);
          if (real && seenRealDirs.has(real)) continue;
          if (real) seenRealDirs.add(real);
          scannedPaths.push(skillsRoot);
          for (const item of scanSkillsDirectory(skillsRoot, 'workspace', 'scanner.source.workspace', t)) {
            pushUnique(item);
          }
        }
      }
    }
  }

  // 2. User global skills
  const globalSkillDirs: Array<{ dir: string; labelKey: MessageKey }> = [
    { dir: path.join(configDir, 'skills'), labelKey: 'scanner.source.userGlobal' },
    { dir: path.join(homeDir, '.agents', 'skills'), labelKey: 'scanner.source.userGlobal' },
  ];
  for (const entry of globalSkillDirs) {
    if (isDirectory(entry.dir)) {
      const real = safeRealPath(entry.dir);
      if (real && seenRealDirs.has(real)) continue;
      if (real) seenRealDirs.add(real);
      scannedPaths.push(entry.dir);
      for (const item of scanSkillsDirectory(entry.dir, 'user-global', entry.labelKey, t)) {
        pushUnique(item);
      }
    }
  }

  const pluginEnabledOverrides = readPluginEnabledMap(path.join(configDir, 'config.json'));

  // 3. Built-in slash commands
  for (const cmd of getBuiltinCommands(options.locale)) {
    pushUnique(cmd);
  }

  // 4. Installed third-party plugins & their skills / MCP servers
  const userPluginsDir = path.join(configDir, 'plugins');
  if (isDirectory(userPluginsDir)) {
    scannedPaths.push(userPluginsDir);
    for (const item of scanPluginsDirectory(userPluginsDir, {
      isBuiltin: false,
      includeDisabled,
      pluginEnabledOverrides,
      t,
    })) {
      pushUnique(item);
    }
  }

  // 5. Global MCP servers (~/.gemini/config/mcp_config.json)
  const globalMcpPath = path.join(configDir, 'mcp_config.json');
  if (isRegularFile(globalMcpPath)) {
    scannedPaths.push(globalMcpPath);
    const raw = safeReadText(globalMcpPath, MAX_CONFIG_READ_BYTES);
    if (raw) {
      for (const srv of parseMcpConfig(raw)) {
        const cleanName = sanitizeCommandName(srv.name) || srv.name;
        const descKey: MessageKey = srv.url
          ? 'scanner.desc.mcpRemote'
          : srv.command
            ? 'scanner.desc.mcpLocal'
            : 'scanner.desc.mcpGlobalFallback';
        const descParams: Record<string, string | number> | undefined = srv.url
          ? { url: srv.url }
          : srv.command
            ? { command: srv.command }
            : undefined;
        pushUnique({
          id: `mcp:global:${srv.name}`,
          command: cleanName,
          insertPrefix: '@',
          name: cleanName,
          description: t(descKey, descParams),
          descriptionKey: descKey,
          descriptionParams: descParams,
          sourceKind: 'mcp-server',
          category: 'plugins',
          sourceLabel: t('scanner.source.globalMcp'),
          sourceLabelKey: 'scanner.source.globalMcp',
          pluginId: 'mcp-global',
          pluginDisplayName: t('scanner.source.globalMcp'),
          filePath: globalMcpPath,
          iconKind: 'mcp',
        });
      }
    }
  }

  // 6. Built-in skills & built-in plugins (~/.gemini/antigravity/builtin)
  const builtinSkillsDir = path.join(appDataDir, 'builtin', 'skills');
  if (isDirectory(builtinSkillsDir)) {
    scannedPaths.push(builtinSkillsDir);
    for (const item of scanSkillsDirectory(builtinSkillsDir, 'builtin-skill', 'scanner.source.builtinSkill', t)) {
      pushUnique(item);
    }
  }

  const builtinPluginsDir = path.join(appDataDir, 'builtin', 'plugins');
  if (isDirectory(builtinPluginsDir)) {
    scannedPaths.push(builtinPluginsDir);
    for (const item of scanPluginsDirectory(builtinPluginsDir, {
      isBuiltin: true,
      includeDisabled,
      pluginEnabledOverrides,
      t,
    })) {
      pushUnique(item);
    }
  }

  let mySkills = 0;
  let builtin = 0;
  let plugins = 0;
  for (const item of items) {
    if (item.category === 'my-skills') mySkills += 1;
    else if (item.category === 'builtin') builtin += 1;
    else plugins += 1;
  }

  return {
    items,
    scannedPaths,
    counts: {
      total: items.length,
      mySkills,
      builtin,
      plugins,
    },
  };
}

function collectWorkspaceAncestors(startDir: string): string[] {
  const dirs: string[] = [];
  let current = path.resolve(startDir);
  const maxDepth = 12;

  for (let depth = 0; depth < maxDepth; depth += 1) {
    dirs.push(current);
    if (fs.existsSync(path.join(current, '.git'))) {
      break;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }

  return dirs;
}

function scanSkillsDirectory(
  skillsRoot: string,
  sourceKind: 'workspace' | 'user-global' | 'builtin-skill',
  sourceLabelKey: MessageKey,
  t: Translator,
): SkillItem[] {
  const entries = safeReadDir(skillsRoot);
  const results: SkillItem[] = [];
  const category = sourceKind === 'builtin-skill' ? 'builtin' : 'my-skills';
  const iconKind =
    sourceKind === 'workspace' ? 'workspace' : sourceKind === 'user-global' ? 'user' : 'builtin';
  const sourceLabel = t(sourceLabelKey);

  for (const entry of entries) {
    const fullEntryPath = path.join(skillsRoot, entry.name);

    // 1. Standard directory skill: skills/<name>/SKILL.md
    if (isDirectory(fullEntryPath)) {
      const skillMdPath = path.join(fullEntryPath, 'SKILL.md');
      if (!isRegularFile(skillMdPath)) continue;

      const raw = safeReadText(skillMdPath, MAX_SKILL_READ_BYTES);
      if (!raw) continue;

      const fm = parseSkillFrontmatter(raw);
      const command = sanitizeCommandName(fm.name) || sanitizeCommandName(entry.name) || entry.name;
      const descParams = { source: sourceLabel, name: entry.name };
      results.push({
        id: `${sourceKind}:${command}`,
        command,
        insertPrefix: '/',
        name: command,
        description: fm.description || t('scanner.desc.skillFallback', descParams),
        ...(fm.description
          ? {}
          : { descriptionKey: 'scanner.desc.skillFallback' as const, descriptionParams: descParams }),
        sourceKind,
        category,
        sourceLabel,
        sourceLabelKey,
        filePath: skillMdPath,
        disableSlashCommand: fm.disableSlashCommand,
        iconKind,
      });
      continue;
    }

    // 2. Single-file skill: skills/<name>.md
    if (entry.name.toLowerCase().endsWith('.md') && isRegularFile(fullEntryPath)) {
      const baseName = entry.name.slice(0, -3);
      if (!baseName || baseName.toUpperCase() === 'README') continue;
      const raw = safeReadText(fullEntryPath, MAX_SKILL_READ_BYTES);
      if (!raw) continue;

      const fm = parseSkillFrontmatter(raw);
      const command = sanitizeCommandName(fm.name) || sanitizeCommandName(baseName) || baseName;
      const descParams = { source: sourceLabel, name: baseName };
      results.push({
        id: `${sourceKind}:${command}`,
        command,
        insertPrefix: '/',
        name: command,
        description: fm.description || t('scanner.desc.skillFallback', descParams),
        ...(fm.description
          ? {}
          : { descriptionKey: 'scanner.desc.skillFallback' as const, descriptionParams: descParams }),
        sourceKind,
        category,
        sourceLabel,
        sourceLabelKey,
        filePath: fullEntryPath,
        disableSlashCommand: fm.disableSlashCommand,
        iconKind,
      });
    }
  }

  return results;
}

function scanPluginsDirectory(
  pluginsRoot: string,
  opts: {
    isBuiltin: boolean;
    includeDisabled: boolean;
    pluginEnabledOverrides: Record<string, boolean>;
    t: Translator;
  },
): SkillItem[] {
  const entries = safeReadDir(pluginsRoot);
  const results: SkillItem[] = [];
  const { t } = opts;

  for (const entry of entries) {
    const pluginDirName = entry.name;
    const pluginDirPath = path.join(pluginsRoot, pluginDirName);
    if (!isDirectory(pluginDirPath)) continue;

    const manifestPath = path.join(pluginDirPath, 'plugin.json');
    const manifestRaw = isRegularFile(manifestPath)
      ? safeReadText(manifestPath, MAX_CONFIG_READ_BYTES)
      : null;
    const manifest = manifestRaw ? parsePluginManifest(manifestRaw) : {};

    const userOverride = Object.hasOwn(opts.pluginEnabledOverrides, pluginDirName)
      ? opts.pluginEnabledOverrides[pluginDirName]
      : undefined;
    const isEnabled = userOverride !== undefined ? userOverride : manifest.disabled !== true;

    if (!opts.includeDisabled && !isEnabled) {
      continue;
    }

    const pluginId = manifest.name || pluginDirName;
    const pluginDisplayName = formatPluginDisplayName(manifest.displayName || manifest.name || pluginDirName);
    const category = opts.isBuiltin ? 'builtin' : 'plugins';

    // Scan bundled skills inside plugin (both <skill>/SKILL.md and <skill>.md)
    const skillsDir = path.join(pluginDirPath, 'skills');
    if (isDirectory(skillsDir)) {
      for (const skillEntry of safeReadDir(skillsDir)) {
        const entryPath = path.join(skillsDir, skillEntry.name);
        let skillMdPath: string | null = null;
        let fallbackName = skillEntry.name;

        if (isDirectory(entryPath)) {
          const candidate = path.join(entryPath, 'SKILL.md');
          if (isRegularFile(candidate)) skillMdPath = candidate;
        } else if (skillEntry.name.toLowerCase().endsWith('.md') && isRegularFile(entryPath)) {
          const base = skillEntry.name.slice(0, -3);
          if (base && base.toUpperCase() !== 'README') {
            skillMdPath = entryPath;
            fallbackName = base;
          }
        }

        if (!skillMdPath) continue;
        const raw = safeReadText(skillMdPath, MAX_SKILL_READ_BYTES);
        if (!raw) continue;

        const fm = parseSkillFrontmatter(raw);
        const command =
          sanitizeCommandName(fm.name) || sanitizeCommandName(fallbackName) || fallbackName;
        const descParams = { plugin: pluginDisplayName };
        results.push({
          id: `plugin:${pluginId}:${command}`,
          command,
          insertPrefix: '/',
          name: command,
          description: fm.description || t('scanner.desc.pluginSkillFallback', descParams),
          ...(fm.description
            ? {}
            : {
                descriptionKey: 'scanner.desc.pluginSkillFallback' as const,
                descriptionParams: descParams,
              }),
          sourceKind: opts.isBuiltin ? 'builtin-skill' : 'plugin-skill',
          category,
          sourceLabel: opts.isBuiltin ? t('scanner.source.builtinSkill') : pluginDisplayName,
          ...(opts.isBuiltin ? { sourceLabelKey: 'scanner.source.builtinSkill' as const } : {}),
          pluginId: opts.isBuiltin ? undefined : pluginId,
          pluginDisplayName: opts.isBuiltin ? undefined : pluginDisplayName,
          filePath: skillMdPath,
          disableSlashCommand: fm.disableSlashCommand,
          iconKind: opts.isBuiltin ? 'builtin' : 'plugin',
        });
      }
    }

    // Scan bundled MCP servers inside plugin
    const mcpPath = path.join(pluginDirPath, 'mcp_config.json');
    if (!opts.isBuiltin && isRegularFile(mcpPath)) {
      const mcpRaw = safeReadText(mcpPath, MAX_CONFIG_READ_BYTES);
      if (mcpRaw) {
        for (const srv of parseMcpConfig(mcpRaw)) {
          const namespaced = srv.name.startsWith(`${pluginId}_`)
            ? srv.name
            : `${pluginId}_${srv.name}`;
          const cleanName = sanitizeCommandName(namespaced) || namespaced;
          const descKey: MessageKey = srv.url
            ? 'scanner.desc.mcpPluginRemote'
            : 'scanner.desc.mcpPluginFallback';
          const descParams: Record<string, string | number> = srv.url
            ? { plugin: pluginDisplayName, url: srv.url }
            : { plugin: pluginDisplayName };
          results.push({
            id: `mcp:plugin:${pluginId}:${srv.name}`,
            command: cleanName,
            insertPrefix: '@',
            name: cleanName,
            description: manifest.description || t(descKey, descParams),
            ...(manifest.description
              ? {}
              : { descriptionKey: descKey, descriptionParams: descParams }),
            sourceKind: 'mcp-server',
            category: 'plugins',
            sourceLabel: pluginDisplayName,
            pluginId,
            pluginDisplayName,
            filePath: mcpPath,
            iconKind: 'mcp',
          });
        }
      }
    }
  }

  return results;
}

export function sanitizeCommandName(raw?: string): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^[/\\@]+/, '')
    .replace(/\s+/g, '-');
}

function readPluginEnabledMap(configJsonPath: string): Record<string, boolean> {
  if (!isRegularFile(configJsonPath)) return {};
  const raw = safeReadText(configJsonPath, MAX_CONFIG_READ_BYTES);
  if (!raw) return {};
  const parsed = parseJsonc<GlobalConfigPluginsMap>(raw);
  if (!parsed?.plugins || typeof parsed.plugins !== 'object') {
    return {};
  }
  const map: Record<string, boolean> = Object.create(null);
  for (const [dirName, value] of Object.entries(parsed.plugins)) {
    if (value && typeof value.enabled === 'boolean') {
      map[dirName] = value.enabled;
    }
  }
  return map;
}

function formatPluginDisplayName(raw: string): string {
  const cleaned = raw.replace(/-plugin$/i, '');
  return cleaned
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => (part.length <= 3 && /^(mcp|api|cli|ai|ui)$/i.test(part)
      ? part.toUpperCase()
      : part.charAt(0).toUpperCase() + part.slice(1)))
    .join(' ');
}

function isDirectory(target: string): boolean {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

function isRegularFile(target: string): boolean {
  try {
    return fs.statSync(target).isFile();
  } catch {
    return false;
  }
}

function safeRealPath(target: string): string | null {
  try {
    return fs.realpathSync(target);
  } catch {
    return null;
  }
}

function safeReadDir(target: string): fs.Dirent[] {
  try {
    return fs.readdirSync(target, { withFileTypes: true });
  } catch {
    return [];
  }
}

/**
 * Safely reads UTF-8 text from a verified regular file capped at maxBytes
 * (prevents OOM or blocking on special device files / oversized files).
 */
export function safeReadText(target: string, maxBytes = MAX_SKILL_READ_BYTES): string | null {
  try {
    const stat = fs.statSync(target);
    if (!stat.isFile()) return null;
    if (stat.size <= maxBytes) {
      return fs.readFileSync(target, 'utf8');
    }
    // For oversized markdown files (e.g. long SKILL.md), read head chunk safely so frontmatter still parses
    const fd = fs.openSync(target, 'r');
    try {
      const buf = Buffer.alloc(maxBytes);
      const bytesRead = fs.readSync(fd, buf, 0, maxBytes, 0);
      return buf.subarray(0, bytesRead).toString('utf8');
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
}

import {
  DEFAULT_CONFIG,
  normalizeConfig,
  parseSkillFrontmatter,
  stripSkillFrontmatter,
  type SkillDeckConfig,
} from '@skilldeck/core';
import { createStarterSkills } from './starterSkills.js';
import {
  sanitizeCommandName,
  type ExtensionStoreData,
  type PromptSkillRecord,
  type StoredSkillCategory,
} from './types.js';

const STORAGE_KEY = 'skilldeck_gemini_web_store_v1';

interface ChromeStorageAreaLike {
  get(keys: string | string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

interface ChromeRuntimeLike {
  storage?: {
    local?: ChromeStorageAreaLike;
    onChanged?: {
      addListener(
        cb: (changes: Record<string, { newValue?: unknown }>, areaName: string) => void,
      ): void;
      removeListener(
        cb: (changes: Record<string, { newValue?: unknown }>, areaName: string) => void,
      ): void;
    };
  };
}

function getChromeApi(): ChromeRuntimeLike | undefined {
  return (globalThis as unknown as { chrome?: ChromeRuntimeLike }).chrome;
}

function normalizeCategory(raw: unknown): StoredSkillCategory {
  if (raw === 'builtin' || raw === 'plugins' || raw === 'my-skills') {
    return raw;
  }
  return 'my-skills';
}

export function normalizeSkillRecord(raw: unknown, fallbackNow = Date.now()): PromptSkillRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const command = sanitizeCommandName(typeof obj.command === 'string' ? obj.command : String(obj.name ?? ''));
  const body = typeof obj.body === 'string' ? obj.body.trim() : '';
  const gemUrl = typeof obj.gemUrl === 'string' && obj.gemUrl.trim() ? obj.gemUrl.trim() : undefined;
  if (!body && !gemUrl) return null;

  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id.trim()
      : `skill:${command}:${fallbackNow}`;

  return {
    id,
    command,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : command,
    description: typeof obj.description === 'string' ? obj.description.trim() : '',
    body,
    ...(gemUrl ? { gemUrl } : {}),
    category: normalizeCategory(obj.category),
    sourceLabel:
      typeof obj.sourceLabel === 'string' && obj.sourceLabel.trim()
        ? obj.sourceLabel.trim()
        : gemUrl
          ? 'Gemini Gems'
          : 'Custom',
    isStarter: Boolean(obj.isStarter),
    createdAt: typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) ? obj.createdAt : fallbackNow,
    updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : fallbackNow,
  };
}

export function createDefaultStoreData(now = Date.now()): ExtensionStoreData {
  return {
    version: 1,
    initialized: true,
    skills: createStarterSkills(now),
    config: {
      ...DEFAULT_CONFIG,
      pinned: ['plan', 'code-review', 'translate'],
    },
  };
}

export function normalizeStoreData(raw: unknown): ExtensionStoreData {
  if (!raw || typeof raw !== 'object') {
    return createDefaultStoreData();
  }
  const obj = raw as Record<string, unknown>;
  const skillsRaw = Array.isArray(obj.skills) ? obj.skills : [];
  const skills = skillsRaw
    .map((item) => normalizeSkillRecord(item))
    .filter((item): item is PromptSkillRecord => item !== null);

  return {
    version: 1,
    initialized: true,
    skills,
    config: normalizeConfig(obj.config),
  };
}

export async function loadExtensionStore(): Promise<ExtensionStoreData> {
  const storage = getChromeApi()?.storage?.local;
  if (!storage) {
    return createDefaultStoreData();
  }
  const result = await storage.get(STORAGE_KEY);
  const existing = result[STORAGE_KEY];
  if (!existing) {
    const initial = createDefaultStoreData();
    await storage.set({ [STORAGE_KEY]: initial });
    return initial;
  }
  return normalizeStoreData(existing);
}

export async function saveExtensionStore(data: ExtensionStoreData): Promise<ExtensionStoreData> {
  const normalized = normalizeStoreData(data);
  const storage = getChromeApi()?.storage?.local;
  if (storage) {
    await storage.set({ [STORAGE_KEY]: normalized });
  }
  return normalized;
}

export async function saveExtensionConfig(config: SkillDeckConfig): Promise<ExtensionStoreData> {
  const current = await loadExtensionStore();
  return saveExtensionStore({
    ...current,
    config: normalizeConfig(config),
  });
}

export async function upsertSkillRecord(record: PromptSkillRecord): Promise<ExtensionStoreData> {
  const current = await loadExtensionStore();
  const normalized = normalizeSkillRecord(record);
  if (!normalized) return current;

  const idx = current.skills.findIndex((s) => s.id === normalized.id);
  const nextSkills = [...current.skills];
  if (idx >= 0) {
    nextSkills[idx] = { ...normalized, updatedAt: Date.now() };
  } else {
    nextSkills.unshift({ ...normalized, createdAt: Date.now(), updatedAt: Date.now() });
  }
  return saveExtensionStore({ ...current, skills: nextSkills });
}

export async function deleteSkillRecord(id: string): Promise<ExtensionStoreData> {
  const current = await loadExtensionStore();
  const nextSkills = current.skills.filter((s) => s.id !== id);
  return saveExtensionStore({ ...current, skills: nextSkills });
}

export function subscribeExtensionStore(
  listener: (data: ExtensionStoreData) => void,
): () => void {
  const onChanged = getChromeApi()?.storage?.onChanged;
  if (!onChanged) return () => {};

  const handler = (changes: Record<string, { newValue?: unknown }>, areaName: string) => {
    if (areaName !== 'local') return;
    const change = changes[STORAGE_KEY];
    if (!change || !change.newValue) return;
    listener(normalizeStoreData(change.newValue));
  };

  onChanged.addListener(handler);
  return () => onChanged.removeListener(handler);
}

/**
 * Parses an imported SKILL.md (or plain .md) file into a PromptSkillRecord.
 * If filename is e.g. `my-skills/code-review/SKILL.md`, derives `code-review` from its parent folder.
 */
export function parseImportedMarkdownFile(
  relativePathOrName: string,
  markdownContent: string,
  category: StoredSkillCategory = 'my-skills',
  now: number = Date.now(),
): PromptSkillRecord | null {
  const body = stripSkillFrontmatter(markdownContent);
  if (!body) return null;

  const fm = parseSkillFrontmatter(markdownContent);
  const normalizedPath = relativePathOrName.replace(/\\/g, '/');
  const segments = normalizedPath.split('/').filter(Boolean);
  const fileName = segments[segments.length - 1] ?? 'skill.md';
  const parentDir = segments.length >= 2 ? segments[segments.length - 2] : undefined;

  const isSkillMd = /^skill\.md$/i.test(fileName);
  const derivedName = isSkillMd && parentDir
    ? parentDir
    : fileName.replace(/\.md$/i, '');

  const command = sanitizeCommandName(fm.name || derivedName);
  const name = fm.name?.trim() || derivedName;
  const description = fm.description?.trim() || body.split('\n')[0]?.replace(/^#+\s*/, '').slice(0, 100) || '';

  return {
    id: `imported:${command}`,
    command,
    name,
    description,
    body,
    category,
    sourceLabel: isSkillMd ? 'Imported SKILL.md' : 'Imported Markdown',
    createdAt: now,
    updatedAt: now,
  };
}

export function mergeImportedSkills(
  existing: readonly PromptSkillRecord[],
  imported: readonly PromptSkillRecord[],
): { skills: PromptSkillRecord[]; added: number; updated: number } {
  const byCommand = new Map<string, PromptSkillRecord>();
  for (const s of existing) {
    byCommand.set(s.command.toLowerCase(), s);
  }

  let added = 0;
  let updated = 0;
  for (const item of imported) {
    const key = item.command.toLowerCase();
    const prev = byCommand.get(key);
    if (prev) {
      byCommand.set(key, {
        ...prev,
        name: item.name,
        description: item.description,
        body: item.body,
        sourceLabel: item.sourceLabel,
        updatedAt: item.updatedAt,
      });
      updated += 1;
    } else {
      byCommand.set(key, item);
      added += 1;
    }
  }

  return {
    skills: Array.from(byCommand.values()),
    added,
    updated,
  };
}

export interface DiscoveredGemInfo {
  id: string;
  name: string;
  url: string;
}

export function mergeDiscoveredGems(
  existing: readonly PromptSkillRecord[],
  discovered: readonly DiscoveredGemInfo[],
  now: number = Date.now(),
): { skills: PromptSkillRecord[]; changed: boolean } {
  if (discovered.length === 0) {
    return { skills: [...existing], changed: false };
  }

  const next = [...existing];
  const byGemId = new Map<string, number>();
  const usedCommands = new Set<string>();
  next.forEach((item, index) => {
    usedCommands.add(item.command.toLowerCase());
    if (item.id.startsWith('gem:')) {
      byGemId.set(item.id, index);
    }
  });

  let changed = false;
  for (const gem of discovered) {
    const cleanId = `gem:${gem.id}`;
    const existingIdx = byGemId.get(cleanId);
    if (existingIdx !== undefined) {
      const prev = next[existingIdx]!;
      if (prev.name !== gem.name || prev.gemUrl !== gem.url) {
        next[existingIdx] = {
          ...prev,
          name: gem.name,
          gemUrl: gem.url,
          description: prev.description || `Gemini Gem · ${gem.name}`,
          updatedAt: now,
        };
        changed = true;
      }
      continue;
    }

    const baseCmd = sanitizeCommandName(gem.name);
    let candidateCmd = baseCmd;
    let suffix = 2;
    while (usedCommands.has(candidateCmd.toLowerCase())) {
      candidateCmd = `${baseCmd}-${suffix}`;
      suffix += 1;
    }
    usedCommands.add(candidateCmd.toLowerCase());

    const created: PromptSkillRecord = {
      id: cleanId,
      command: candidateCmd,
      name: gem.name,
      description: `Gemini Gem · ${gem.name}`,
      body: '',
      gemUrl: gem.url,
      category: 'my-skills',
      sourceLabel: 'Gemini Gems',
      createdAt: now,
      updatedAt: now,
    };
    byGemId.set(cleanId, next.length);
    next.push(created);
    changed = true;
  }

  return { skills: next, changed };
}

export function exportStoreToJson(data: ExtensionStoreData): string {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      skills: data.skills,
      config: data.config,
    },
    null,
    2,
  );
}

export function parseStoreFromJson(rawJson: string): ExtensionStoreData {
  const parsed = JSON.parse(rawJson) as unknown;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid SkillDeck backup JSON');
  }
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.skills)) {
    throw new Error('Backup JSON must contain a "skills" array');
  }
  return normalizeStoreData(parsed);
}

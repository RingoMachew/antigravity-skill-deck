import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseJsonc } from './parser.js';

export interface AntigravityProjectEntry {
  id: string;
  name: string;
  workspaceDirs: string[];
}

interface RawProjectJson {
  id?: string;
  name?: string;
  projectResources?: {
    resources?: Array<{
      folderUri?: string;
    }>;
  };
}

const MAX_PROJECT_JSON_BYTES = 128 * 1024;

/**
 * Safely converts a `file://` URI (e.g. `file:///e%3A/Antigravity/App`) to a local filesystem path.
 */
export function decodeFileUriToPath(uri: string): string | null {
  if (!uri || !uri.startsWith('file://')) return null;
  try {
    let fsPath = fileURLToPath(uri);
    // Normalize Windows drive letter casing / slashes cleanly
    if (process.platform === 'win32' && /^\/[A-Za-z]:/.test(fsPath)) {
      fsPath = fsPath.slice(1);
    }
    return path.normalize(fsPath);
  } catch {
    return null;
  }
}

/**
 * Reads `~/.gemini/config/projects/*.json` to map Antigravity project metadata to local workspace directories.
 */
export function loadAntigravityProjects(
  configDir = path.join(os.homedir(), '.gemini', 'config'),
): AntigravityProjectEntry[] {
  const projectsDir = path.join(configDir, 'projects');
  try {
    const stat = fs.statSync(projectsDir);
    if (!stat.isDirectory()) return [];
  } catch {
    return [];
  }

  const entries: AntigravityProjectEntry[] = [];
  let files: fs.Dirent[];
  try {
    files = fs.readdirSync(projectsDir, { withFileTypes: true });
  } catch {
    return [];
  }

  for (const entry of files) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const fullPath = path.join(projectsDir, entry.name);
    try {
      const fStat = fs.statSync(fullPath);
      if (!fStat.isFile() || fStat.size > MAX_PROJECT_JSON_BYTES) continue;
      const raw = fs.readFileSync(fullPath, 'utf8');
      const parsed = parseJsonc<RawProjectJson>(raw);
      if (!parsed || typeof parsed !== 'object') continue;

      const workspaceDirs: string[] = [];
      for (const res of parsed.projectResources?.resources ?? []) {
        if (typeof res?.folderUri === 'string') {
          const decoded = decodeFileUriToPath(res.folderUri);
          if (decoded && isExistingDirectory(decoded)) {
            workspaceDirs.push(decoded);
          }
        }
      }

      if (workspaceDirs.length > 0) {
        entries.push({
          id: typeof parsed.id === 'string' ? parsed.id : entry.name.slice(0, -5),
          name: typeof parsed.name === 'string' ? parsed.name : path.basename(workspaceDirs[0]!),
          workspaceDirs,
        });
      }
    } catch {
      // Skip malformed project entry
    }
  }

  return entries;
}

/**
 * Resolves active workspace directories by combining:
 * 1. An explicit valid directory path (if passed and existing)
 * 2. Matches against `~/.gemini/config/projects/*.json` by active window title
 * 3. User-configured `extraWorkspaceDirs` from `~/.skilldeck/config.json`
 */
export function resolveWorkspaceDirs(options: {
  explicitWorkspaceDir?: string;
  activeTitle?: string;
  extraWorkspaceDirs?: readonly string[];
  configDir?: string;
}): string[] {
  const resolved: string[] = [];
  const seen = new Set<string>();

  const addIfValid = (dirPath: string | undefined) => {
    if (!dirPath || !path.isAbsolute(dirPath)) return;
    const norm = path.normalize(dirPath);
    const key = process.platform === 'win32' ? norm.toLowerCase() : norm;
    if (seen.has(key)) return;
    if (isExistingDirectory(norm)) {
      seen.add(key);
      resolved.push(norm);
    }
  };

  addIfValid(options.explicitWorkspaceDir);

  const projects = loadAntigravityProjects(options.configDir);
  const titleLower = (options.activeTitle ?? '').toLowerCase();

  if (titleLower) {
    for (const proj of projects) {
      const nameLower = proj.name.toLowerCase();
      const matchedName = nameLower && titleLower.includes(nameLower);
      const matchedFolder = proj.workspaceDirs.some((dir) =>
        titleLower.includes(path.basename(dir).toLowerCase()),
      );
      if (matchedName || matchedFolder) {
        for (const dir of proj.workspaceDirs) addIfValid(dir);
      }
    }
  } else if (projects.length === 1) {
    // If only one project is registered, include it automatically
    for (const dir of projects[0]!.workspaceDirs) addIfValid(dir);
  }

  for (const extra of options.extraWorkspaceDirs ?? []) {
    addIfValid(extra);
  }

  return resolved;
}

function isExistingDirectory(target: string): boolean {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

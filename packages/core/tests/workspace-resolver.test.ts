import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { resolveWorkspaceDirs, safeReadText } from '../src/index.js';

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('workspaceResolver & safeReadText', () => {
  it('resolves workspace directories from projects/*.json matching activeTitle and extraWorkspaceDirs', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skilldeck-ws-'));
    tempDirs.push(root);

    const configDir = path.join(root, '.gemini', 'config');
    const projectsDir = path.join(configDir, 'projects');
    const projA = path.join(root, 'MyProjectA');
    const projB = path.join(root, 'ExtraWorkspaceB');

    fs.mkdirSync(projectsDir, { recursive: true });
    fs.mkdirSync(projA, { recursive: true });
    fs.mkdirSync(projB, { recursive: true });

    fs.writeFileSync(
      path.join(projectsDir, 'uuid-1.json'),
      JSON.stringify({
        id: 'uuid-1',
        name: 'MyProjectA',
        projectResources: {
          resources: [{ folderUri: pathToFileURL(projA).toString() }],
        },
      }),
      'utf8',
    );

    const dirs = resolveWorkspaceDirs({
      configDir,
      activeTitle: 'Antigravity — MyProjectA',
      extraWorkspaceDirs: [projB],
    });

    expect(dirs).toContain(path.normalize(projA));
    expect(dirs).toContain(path.normalize(projB));
  });

  it('caps oversized reads via safeReadText without throwing', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skilldeck-read-'));
    tempDirs.push(root);
    const bigFile = path.join(root, 'big.md');
    fs.writeFileSync(bigFile, '---\nname: big\n---\n' + 'x'.repeat(2000), 'utf8');

    const head = safeReadText(bigFile, 128);
    expect(head).not.toBeNull();
    expect(head!.length).toBeLessThanOrEqual(128);
    expect(head).toContain('name: big');
  });
});

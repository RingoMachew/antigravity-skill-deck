import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function createAliasPlugin(isBrowser) {
  return {
    name: 'workspace-alias',
    setup(build) {
      const map = {
        '@skilldeck/core': path.join(
          rootDir,
          isBrowser ? 'packages/core/src/browser.ts' : 'packages/core/src/index.ts',
        ),
        '@skilldeck/ui': path.join(rootDir, 'packages/ui/src/index.ts'),
        '@skilldeck/injector': path.join(rootDir, 'packages/injector/src/index.ts'),
      };
      for (const [pkg, target] of Object.entries(map)) {
        build.onResolve({ filter: new RegExp(`^${pkg.replace('/', '\\/')}$`) }, () => ({
          path: target,
        }));
      }
    },
  };
}

const nodeAliasPlugin = createAliasPlugin(false);
const browserAliasPlugin = createAliasPlugin(true);

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

async function main() {
  ensureDir(path.join(rootDir, 'packages/core/dist'));
  ensureDir(path.join(rootDir, 'packages/ui/dist'));
  ensureDir(path.join(rootDir, 'packages/injector/dist'));
  ensureDir(path.join(rootDir, 'packages/cli/dist'));
  ensureDir(path.join(rootDir, 'packages/chrome-extension/dist'));
  ensureDir(path.join(rootDir, 'packages/chrome-extension/dist/icons'));

  // Clean stale dead preload-bridge.cjs if present from earlier builds
  const stalePreload = path.join(rootDir, 'packages/injector/dist/preload-bridge.cjs');
  if (fs.existsSync(stalePreload)) {
    fs.unlinkSync(stalePreload);
  }

  // 1. Core (Node CJS + ESM)
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'packages/core/src/index.ts')],
    outfile: path.join(rootDir, 'packages/core/dist/index.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    sourcemap: true,
  });

  await esbuild.build({
    entryPoints: [path.join(rootDir, 'packages/core/src/index.ts')],
    outfile: path.join(rootDir, 'packages/core/dist/index.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    sourcemap: true,
  });

  // 2. UI (Browser ESM + CJS)
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'packages/ui/src/index.ts')],
    outfile: path.join(rootDir, 'packages/ui/dist/index.mjs'),
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: 'chrome128',
    jsx: 'automatic',
    jsxImportSource: 'preact',
    external: ['preact', '@skilldeck/core'],
    plugins: [browserAliasPlugin],
  });

  // 3. Renderer Runtime Bundle (Self-contained IIFE: UI + DOM Anchor + Composer Bridge)
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'packages/injector/src/rendererEntry.tsx')],
    outfile: path.join(rootDir, 'packages/injector/dist/skilldeck-renderer.js'),
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'chrome128',
    jsx: 'automatic',
    jsxImportSource: 'preact',
    plugins: [browserAliasPlugin],
    sourcemap: false,
    minify: false,
  });

  // 4. Electron Main Process Bridge (Loaded from ~/.skilldeck/runtime/main-bridge.cjs)
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'packages/injector/src/mainBridge.ts')],
    outfile: path.join(rootDir, 'packages/injector/dist/main-bridge.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['electron'],
    plugins: [nodeAliasPlugin],
    sourcemap: false,
  });

  // 5. CLI Bundle
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'packages/cli/src/index.ts')],
    outfile: path.join(rootDir, 'packages/cli/dist/index.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['@electron/asar'],
    plugins: [nodeAliasPlugin],
    banner: {
      js: '#!/usr/bin/env node',
    },
    sourcemap: false,
  });

  // 6. Chrome Extension (Manifest V3 for Gemini Web)
  const extDir = path.join(rootDir, 'packages/chrome-extension');
  const extDist = path.join(extDir, 'dist');

  await esbuild.build({
    entryPoints: [path.join(extDir, 'src/contentEntry.tsx')],
    outfile: path.join(extDist, 'content.js'),
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'chrome120',
    jsx: 'automatic',
    jsxImportSource: 'preact',
    plugins: [browserAliasPlugin],
    sourcemap: false,
  });

  await esbuild.build({
    entryPoints: [path.join(extDir, 'src/optionsEntry.tsx')],
    outfile: path.join(extDist, 'options.js'),
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'chrome120',
    jsx: 'automatic',
    jsxImportSource: 'preact',
    plugins: [browserAliasPlugin],
    sourcemap: false,
  });

  await esbuild.build({
    entryPoints: [path.join(extDir, 'src/popupEntry.tsx')],
    outfile: path.join(extDist, 'popup.js'),
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'chrome120',
    jsx: 'automatic',
    jsxImportSource: 'preact',
    plugins: [browserAliasPlugin],
    sourcemap: false,
  });

  await esbuild.build({
    entryPoints: [path.join(extDir, 'src/background.ts')],
    outfile: path.join(extDist, 'background.js'),
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'chrome120',
    sourcemap: false,
  });

  for (const staticFile of ['manifest.json', 'options.html', 'popup.html']) {
    fs.copyFileSync(path.join(extDir, staticFile), path.join(extDist, staticFile));
  }
  const iconsSrc = path.join(extDir, 'icons');
  if (fs.existsSync(iconsSrc)) {
    for (const file of fs.readdirSync(iconsSrc)) {
      fs.copyFileSync(path.join(iconsSrc, file), path.join(extDist, 'icons', file));
    }
  }

  console.log('SkillDeck build complete.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

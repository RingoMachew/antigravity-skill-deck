import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  getDefaultConfigDir,
  getDefaultConfigPath,
  loadExternalLocales,
  MAX_CONFIG_BYTES,
  readConfig,
  registerLocale,
  resolveLocale,
  resolveWorkspaceDirs,
  scanAllSkills,
  writeConfig,
  type SkillDeckConfig,
} from '@skilldeck/core';
import {
  IPC_CHANNELS,
  type RendererScanRequest,
  type SkillDeckDiagnostics,
} from './ipcChannels.js';

interface MinimalElectronModule {
  app: {
    on(event: string, listener: (...args: unknown[]) => void): void;
  };
  ipcMain: {
    handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
    removeHandler?(channel: string): void;
  };
}

interface MinimalWebContents {
  getType?(): string;
  getURL?(): string;
  getTitle?(): string;
  isDestroyed?(): boolean;
  on(event: string, listener: (...args: unknown[]) => void): void;
  executeJavaScript(code: string, userGesture?: boolean): Promise<unknown>;
}

interface MinimalIpcEvent {
  sender?: MinimalWebContents;
  senderFrame?: { url?: string };
}

let installed = false;
let lastScannedPaths: string[] = [];
let lastSkillCount = 0;

export function getRuntimeDir(homeDir = os.homedir()): string {
  return path.join(getDefaultConfigDir(homeDir), 'runtime');
}

/**
 * Checks whether a URL belongs to an eligible Antigravity Hub host surface.
 * Allows local Antigravity Hub origins (https/http 127.0.0.1 / localhost with port)
 * and packaged app schemes (app://, vscode-file://, file://) while rejecting
 * external web origins, data URLs, and plugin:// frames.
 */
export function isEligibleHubUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    if (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') &&
      Boolean(parsed.port)
    ) {
      return true;
    }
    if (
      parsed.protocol === 'app:' ||
      parsed.protocol === 'vscode-file:' ||
      parsed.protocol === 'file:'
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Sanitizes renderer scan requests to a strict whitelist (only optional workspaceDir & activeTitle).
 * Prevents renderer frames from overriding homeDir, configDir, or appDataDir.
 */
export function sanitizeRendererScanRequest(raw: unknown): RendererScanRequest {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const obj = raw as Record<string, unknown>;
  const clean: RendererScanRequest = {};

  if (typeof obj.workspaceDir === 'string' && obj.workspaceDir.trim()) {
    const candidate = obj.workspaceDir.trim();
    if (path.isAbsolute(candidate)) {
      try {
        const real = fs.realpathSync(candidate);
        if (fs.statSync(real).isDirectory()) {
          clean.workspaceDir = real;
        }
      } catch {
        // Ignore non-existent or inaccessible workspaceDir
      }
    }
  }

  if (typeof obj.activeTitle === 'string' && obj.activeTitle.trim()) {
    clean.activeTitle = obj.activeTitle.trim().slice(0, 512);
  }

  return clean;
}

export function isAuthorizedIpcSender(
  event: unknown,
  registeredHubs: WeakSet<object>,
): boolean {
  const ev = event as MinimalIpcEvent | undefined;
  const sender = ev?.sender;
  if (!sender || typeof sender !== 'object') return false;
  if (!registeredHubs.has(sender)) return false;

  const webType = sender.getType?.();
  if (webType === 'webview' || webType === 'backgroundPage' || webType === 'offscreen') {
    return false;
  }

  const frameUrl = ev.senderFrame?.url ?? sender.getURL?.() ?? '';
  return isEligibleHubUrl(frameUrl);
}

/**
 * Installs IPC handlers and renderer auto-injection hooks in Antigravity's main process.
 * Idempotent, sender-authenticated, and fault-isolated.
 */
export function installSkillDeckMain(electron: MinimalElectronModule): void {
  if (installed) return;
  installed = true;

  const runtimeDir = getRuntimeDir();
  const rendererBundlePath = path.join(runtimeDir, 'skilldeck-renderer.js');
  const configPath = getDefaultConfigPath();
  const registeredHubs = new WeakSet<object>();

  const assertAuthorized = (event: unknown): MinimalWebContents => {
    if (!isAuthorizedIpcSender(event, registeredHubs)) {
      throw new Error('[SkillDeck] Unauthorized IPC sender rejected');
    }
    return (event as MinimalIpcEvent).sender!;
  };

  const registerHandle = (
    channel: string,
    handler: (event: unknown, ...args: unknown[]) => unknown,
  ) => {
    try {
      electron.ipcMain.removeHandler?.(channel);
    } catch {
      // ignore if not registered
    }
    electron.ipcMain.handle(channel, handler);
  };

  registerHandle(IPC_CHANNELS.SCAN, (event, rawOpts) => {
    const sender = assertAuthorized(event);
    const req = sanitizeRendererScanRequest(rawOpts);
    const currentConfig = readConfig(configPath);
    const customLocales = loadExternalLocales();
    for (const pack of customLocales) {
      registerLocale(pack);
    }

    const sysLocale =
      process.env.LC_ALL ||
      process.env.LANG ||
      Intl.DateTimeFormat().resolvedOptions().locale;
    const effectiveLocale = resolveLocale(currentConfig.locale, sysLocale);

    const titleFromSender = sender.getTitle?.() || req.activeTitle;

    const workspaceDirs = resolveWorkspaceDirs({
      explicitWorkspaceDir: req.workspaceDir,
      activeTitle: titleFromSender,
      extraWorkspaceDirs: currentConfig.extraWorkspaceDirs,
    });

    const summary = scanAllSkills({ workspaceDirs, locale: effectiveLocale });
    lastScannedPaths = summary.scannedPaths;
    lastSkillCount = summary.counts.total;
    return {
      ...summary,
      ...(customLocales.length > 0 ? { customLocales } : {}),
    };
  });

  registerHandle(IPC_CHANNELS.GET_CONFIG, (event) => {
    assertAuthorized(event);
    return readConfig(configPath);
  });

  registerHandle(IPC_CHANNELS.SAVE_CONFIG, (event, rawConfig) => {
    assertAuthorized(event);
    const serialized = JSON.stringify(rawConfig ?? {});
    if (Buffer.byteLength(serialized, 'utf8') > MAX_CONFIG_BYTES) {
      throw new Error(`[SkillDeck] Config payload exceeds ${MAX_CONFIG_BYTES} bytes`);
    }
    return writeConfig(rawConfig as SkillDeckConfig, configPath);
  });

  registerHandle(IPC_CHANNELS.DIAGNOSTICS, (event): SkillDeckDiagnostics => {
    assertAuthorized(event);
    return {
      runtimeVersion: '0.1.0',
      configPath,
      rendererBundleExists: fs.existsSync(rendererBundlePath),
      lastScannedPaths,
      lastSkillCount,
    };
  });

  electron.app.on('web-contents-created', (_event, rawContents) => {
    const wc = rawContents as MinimalWebContents;
    if (!wc || typeof wc.on !== 'function') return;

    const webType = wc.getType?.();
    if (webType === 'webview' || webType === 'backgroundPage' || webType === 'offscreen') {
      return;
    }

    const injectIfHub = () => {
      try {
        if (wc.isDestroyed?.()) return;
        const url = wc.getURL?.() ?? '';
        if (!isEligibleHubUrl(url)) return;
        if (!fs.existsSync(rendererBundlePath)) return;

        registeredHubs.add(wc);
        const bundleCode = fs.readFileSync(rendererBundlePath, 'utf8');
        void wc.executeJavaScript(bundleCode, true).catch(() => {
          // Non-fatal: frame may have navigated mid-load
        });
      } catch {
        // Never disrupt host window lifecycle
      }
    };

    wc.on('did-finish-load', injectIfHub);
  });
}

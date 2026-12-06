export const SKILLDECK_SHIM_START = '// === SKILLDECK_SHIM_START ===';
export const SKILLDECK_SHIM_END = '// === SKILLDECK_SHIM_END ===';

/**
 * Thin main-process loader appended to Antigravity's main entry (~13 lines).
 * All business logic lives externally in ~/.skilldeck/runtime/main-bridge.cjs.
 * Wrapped in try/catch so errors can NEVER prevent Antigravity from starting.
 */
export const MAIN_SHIM_BLOCK = [
  SKILLDECK_SHIM_START,
  ';(() => {',
  '  try {',
  '    const path = require("node:path");',
  '    const os = require("node:os");',
  '    const fs = require("node:fs");',
  '    const bridge = path.join(os.homedir(), ".skilldeck", "runtime", "main-bridge.cjs");',
  '    if (fs.existsSync(bridge)) {',
  '      require(bridge).installSkillDeckMain(require("electron"));',
  '    }',
  '  } catch (err) {',
  '    try { console.warn("[SkillDeck] main shim skipped:", err && err.message ? err.message : err); } catch {}',
  '  }',
  '})();',
  SKILLDECK_SHIM_END,
].join('\n');

/**
 * Thin preload bridge appended to Antigravity's preload script (~18 lines).
 * Must be inlined because sandboxed Electron preloads cannot require external filesystem modules.
 * Uses ONLY electron.contextBridge + electron.ipcRenderer so it works cleanly
 * under Electron sandbox: true and contextIsolation: true.
 */
export const PRELOAD_SHIM_BLOCK = [
  SKILLDECK_SHIM_START,
  ';(() => {',
  '  try {',
  '    const { contextBridge, ipcRenderer } = require("electron");',
  '    if (contextBridge && ipcRenderer) {',
  '      contextBridge.exposeInMainWorld("__SKILLDECK_BRIDGE__", {',
  '        version: "0.1.0",',
  '        scan: (opts) => ipcRenderer.invoke("skilldeck:scan", opts || {}),',
  '        getConfig: () => ipcRenderer.invoke("skilldeck:get-config"),',
  '        saveConfig: (cfg) => ipcRenderer.invoke("skilldeck:save-config", cfg),',
  '        getDiagnostics: () => ipcRenderer.invoke("skilldeck:diagnostics"),',
  '      });',
  '    }',
  '  } catch (err) {',
  '    try { console.warn("[SkillDeck] preload shim skipped:", err && err.message ? err.message : err); } catch {}',
  '  }',
  '})();',
  SKILLDECK_SHIM_END,
].join('\n');

export function hasSkillDeckShim(source: string): boolean {
  return source.includes(SKILLDECK_SHIM_START) && source.includes(SKILLDECK_SHIM_END);
}

export function injectSkillDeckShim(source: string, shimBlock: string): string {
  const cleaned = stripSkillDeckShim(source);
  const sep = cleaned.endsWith('\n') ? '\n' : '\n\n';
  return `${cleaned}${sep}${shimBlock}\n`;
}

export function stripSkillDeckShim(source: string): string {
  const startIdx = source.indexOf(SKILLDECK_SHIM_START);
  const endIdx = source.indexOf(SKILLDECK_SHIM_END);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    return source;
  }
  const before = source.slice(0, startIdx).replace(/\n+$/, '');
  const after = source.slice(endIdx + SKILLDECK_SHIM_END.length).replace(/^\n+/, '');
  return after ? `${before}\n${after}` : `${before}\n`;
}

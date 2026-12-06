import type { ScanSummary, SkillDeckConfig } from '@skilldeck/core';

export const IPC_CHANNELS = {
  SCAN: 'skilldeck:scan',
  GET_CONFIG: 'skilldeck:get-config',
  SAVE_CONFIG: 'skilldeck:save-config',
  DIAGNOSTICS: 'skilldeck:diagnostics',
} as const;

export interface RendererScanRequest {
  workspaceDir?: string;
  activeTitle?: string;
}

export interface SkillDeckDiagnostics {
  runtimeVersion: string;
  configPath: string;
  rendererBundleExists: boolean;
  lastScannedPaths: string[];
  lastSkillCount: number;
}

export interface SkillDeckBridgeApi {
  version: string;
  scan(options?: RendererScanRequest): Promise<ScanSummary>;
  getConfig(): Promise<SkillDeckConfig>;
  saveConfig(config: SkillDeckConfig): Promise<SkillDeckConfig>;
  getDiagnostics(): Promise<SkillDeckDiagnostics>;
}

declare global {
  interface Window {
    __SKILLDECK_BRIDGE__?: SkillDeckBridgeApi;
    __SKILLDECK_INITIALIZED__?: boolean;
    __SKILLDECK_TEST_MANUAL__?: boolean;
    __SKILLDECK_STATE__?: {
      status: 'mounted' | 'degraded-shortcut-only' | 'initializing';
      anchorFound: boolean;
      composerFound: boolean;
      nativeOverlayOpen?: boolean;
      lastHandover?: {
        command: string;
        converted: boolean;
        popupsSeen: number;
        matchedOption: boolean;
        reason: string;
      };
    };
  }
}

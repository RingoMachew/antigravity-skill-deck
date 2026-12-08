export interface LocaleMeta {
  /** BCP-47 tag, e.g. "zh-CN", "en", "ja" */
  code: string;
  /** Native display name, e.g. "简体中文", "English", "日本語" */
  nativeName: string;
  /** Compact toggle label for 2-locale button, e.g. "中文", "EN" */
  shortLabel: string;
  /** Optional explicit fallback locale tag */
  fallback?: string;
}

export interface MessageCatalog {
  // UI: TriggerButton & SkillPopup
  'ui.trigger.label': string;
  'ui.trigger.tooltip': string;
  'ui.trigger.tooltipActive': string;
  'ui.popup.dialogLabel': string;
  'ui.popup.tabsAriaLabel': string;
  'ui.popup.listAriaLabel': string;
  'ui.popup.searchPlaceholder': string;
  'ui.popup.searchAriaLabel': string;
  'ui.popup.clearSearch': string;
  'ui.popup.hidePlugin': string;
  'ui.popup.hidePluginTitle': string;
  'ui.popup.pinTitle': string;
  'ui.popup.unpinTitle': string;
  'ui.popup.pinAria': string;
  'ui.popup.unpinAria': string;
  'ui.popup.selectedBadge': string;
  'ui.popup.mcpBadge': string;
  'ui.popup.fallbackDivider': string;
  'ui.popup.emptySearch': string;
  'ui.popup.emptyMySkills': string;
  'ui.popup.emptyDefault': string;
  'ui.popup.hintTab': string;
  'ui.popup.hintMove': string;
  'ui.popup.hintInsert': string;
  'ui.popup.hintMulti': string;
  'ui.popup.hintPin': string;
  'ui.popup.hintClose': string;
  'ui.popup.restorePlugin': string;
  'ui.popup.restorePluginTitle': string;
  'ui.popup.langAuto': string;
  'ui.popup.langSwitchTitle': string;
  'ui.popup.manageLabel': string;
  'ui.popup.manageTitle': string;
  'ui.quickBar.ariaLabel': string;
  'ui.quickBar.collapseTitle': string;
  'ui.quickBar.expandTitle': string;
  'ui.quickBar.pinnedTooltip': string;
  'ui.quickBar.frequentTooltip': string;

  // Tabs
  'tab.mySkills': string;
  'tab.builtin': string;
  'tab.plugins': string;
  'tab.all': string;

  // Groups
  'group.pinned': string;
  'group.workspace': string;
  'group.userGlobal': string;
  'group.builtinCommands': string;
  'group.builtinSkills': string;
  'group.mySkills': string;
  'group.builtin': string;
  'group.plugins': string;

  // Built-in commands (13)
  'builtin.plan': string;
  'builtin.grillMe': string;
  'builtin.btw': string;
  'builtin.goal': string;
  'builtin.compact': string;
  'builtin.schedule': string;
  'builtin.browser': string;
  'builtin.teamwork': string;
  'builtin.swarm': string;
  'builtin.learn': string;
  'builtin.boost': string;
  'builtin.plugin': string;
  'builtin.automation': string;

  // Scanner default labels & fallback descriptions
  'scanner.source.workspace': string;
  'scanner.source.userGlobal': string;
  'scanner.source.builtinCommand': string;
  'scanner.source.builtinSkill': string;
  'scanner.source.globalMcp': string;
  'scanner.desc.skillFallback': string;
  'scanner.desc.pluginSkillFallback': string;
  'scanner.desc.mcpRemote': string;
  'scanner.desc.mcpLocal': string;
  'scanner.desc.mcpGlobalFallback': string;
  'scanner.desc.mcpPluginRemote': string;
  'scanner.desc.mcpPluginFallback': string;

  // FuseGuard
  'fuse.missingSentinel': string;
  'fuse.unsupportedWireVersion': string;
  'fuse.integrityEnabled': string;
  'fuse.integrityUnknown': string;
  'fuse.safe': string;
  'fuse.missingExecutable': string;

  // CLI & Patcher
  'cli.help': string;
  'cli.unknownCommand': string;
  'cli.status.title': string;
  'cli.status.state': string;
  'cli.status.appDir': string;
  'cli.status.appVersion': string;
  'cli.status.asarPath': string;
  'cli.status.asarSha': string;
  'cli.status.shims': string;
  'cli.status.backup': string;
  'cli.status.backupValid': string;
  'cli.status.backupInvalid': string;
  'cli.doctor.title': string;
  'cli.doctor.platform': string;
  'cli.doctor.running': string;
  'cli.doctor.runningYes': string;
  'cli.doctor.runningNo': string;
  'cli.doctor.notFound': string;
  'cli.doctor.appDir': string;
  'cli.doctor.appVersion': string;
  'cli.doctor.fuses': string;
  'cli.doctor.macCodesign': string;
  'cli.doctor.scanStats': string;
  'cli.doctor.scanPaths': string;
  'cli.scan.title': string;
  'cli.patcher.notFound': string;
  'cli.patcher.noWritePermission': string;
  'cli.patcher.macCodesignBlocked': string;
  'cli.patcher.processRunningInstall': string;
  'cli.patcher.processRunningUninstall': string;
  'cli.patcher.missingRuntime': string;
  'cli.patcher.invalidAsarEntries': string;
  'cli.patcher.patchedWithoutManifest': string;
  'cli.patcher.hotRefreshed': string;
  'cli.patcher.forceMissingBackup': string;
  'cli.patcher.forceInvalidBackup': string;
  'cli.patcher.backupVerifyFailed': string;
  'cli.patcher.esmUnsupported': string;
  'cli.patcher.shimVerifyFailed': string;
  'cli.patcher.replaceShaFailed': string;
  'cli.patcher.installSuccess': string;
  'cli.patcher.installFailedRollback': string;
  'cli.patcher.noManifest': string;
  'cli.patcher.uninstallMissingBackup': string;
  'cli.patcher.uninstallBackupMismatch': string;
  'cli.patcher.restoreShaFailed': string;
  'cli.patcher.uninstallFailed': string;
  'cli.patcher.uninstallSuccessPurged': string;
  'cli.patcher.uninstallSuccessKept': string;
}

export type MessageKey = keyof MessageCatalog;

export interface CompleteLocalePack {
  meta: LocaleMeta;
  messages: MessageCatalog;
}

export interface LocalePack {
  meta: LocaleMeta;
  messages: Partial<MessageCatalog>;
}

export type Translator = (
  key: MessageKey,
  params?: Record<string, string | number>,
) => string;

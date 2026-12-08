import type { CompleteLocalePack } from '../types.js';

export const enLocale: CompleteLocalePack = {
  meta: {
    code: 'en',
    nativeName: 'English',
    shortLabel: 'EN',
  },
  messages: {
    // UI
    'ui.trigger.label': 'SkillDeck Quick Skills',
    'ui.trigger.tooltip': 'SkillDeck Quick Skills (Alt+/)',
    'ui.trigger.tooltipActive': 'SkillDeck Quick Skills ({count} active, Alt+/)',
    'ui.popup.dialogLabel': 'SkillDeck Skill Picker',
    'ui.popup.tabsAriaLabel': 'Skill categories',
    'ui.popup.listAriaLabel': 'Skill list',
    'ui.popup.searchPlaceholder': 'Search skills...',
    'ui.popup.searchAriaLabel': 'Search skills',
    'ui.popup.clearSearch': 'Clear search',
    'ui.popup.hidePlugin': 'Hide',
    'ui.popup.hidePluginTitle': 'Hide plugin source {label}',
    'ui.popup.pinTitle': 'Pin to top of My Skills',
    'ui.popup.unpinTitle': 'Unpin',
    'ui.popup.pinAria': 'Pin {command}',
    'ui.popup.unpinAria': 'Unpin {command}',
    'ui.popup.selectedBadge': 'Active',
    'ui.popup.mcpBadge': 'MCP',
    'ui.popup.fallbackDivider': 'No matches in this tab — {count} found in other categories',
    'ui.popup.emptySearch': 'No skills matching "{query}"',
    'ui.popup.emptyMySkills': 'No custom skills yet. Add them under .agents/skills/ or ~/.gemini/config/skills/',
    'ui.popup.emptyDefault': 'No skills available in this category',
    'ui.popup.hintTab': 'Switch tab',
    'ui.popup.hintMove': 'Select',
    'ui.popup.hintInsert': 'Insert',
    'ui.popup.hintMulti': 'Multi-select',
    'ui.popup.hintPin': 'Pin',
    'ui.popup.hintClose': 'Close',
    'ui.popup.restorePlugin': 'Restore {label} ({count})',
    'ui.popup.restorePluginTitle': 'Restore hidden plugin source {label}',
    'ui.popup.langAuto': 'System Default (Auto)',
    'ui.popup.langSwitchTitle': 'Switch display language',
    'ui.popup.manageLabel': 'Manage',
    'ui.popup.manageTitle': 'Open SkillDeck manager',
    'ui.quickBar.ariaLabel': 'Quick pinned and frequent skills',
    'ui.quickBar.collapseTitle': 'Collapse quick skill bar',
    'ui.quickBar.expandTitle': 'Expand quick skill bar ({count})',
    'ui.quickBar.pinnedTooltip': 'Pinned skill — click to insert',
    'ui.quickBar.frequentTooltip': 'Frequent skill ({count} uses) — click to insert',

    // Tabs
    'tab.mySkills': 'My Skills',
    'tab.builtin': 'Built-in',
    'tab.plugins': 'Plugins / MCP',
    'tab.all': 'All',

    // Groups
    'group.pinned': 'Pinned',
    'group.workspace': 'Workspace Skills',
    'group.userGlobal': 'Global Skills',
    'group.builtinCommands': 'Built-in Commands',
    'group.builtinSkills': 'Built-in Skills',
    'group.mySkills': 'My Skills',
    'group.builtin': 'Built-in',
    'group.plugins': 'Plugins / MCP',

    // Built-in commands
    'builtin.plan': 'Research and draft a step-by-step plan before modifying code',
    'builtin.grillMe': 'Interview through structured questions to align on design decisions',
    'builtin.btw': 'Ask a quick side question without derailing the current task',
    'builtin.goal': 'Run a long-horizon task thoroughly until the goal is achieved',
    'builtin.compact': 'Compact and summarize the current conversation to free context',
    'builtin.schedule': 'Create a one-shot timer or recurring cron schedule',
    'builtin.browser': 'Open and interact with live web pages in the built-in browser',
    'builtin.teamwork': 'Launch multi-agent collaboration to split parallel subtasks',
    'builtin.swarm': 'Coordinate a swarm of agents on a shared message board',
    'builtin.learn': 'Persist lessons and complex setups for future sessions',
    'builtin.boost': 'Enter deep-thinking, multi-perspective, strict verification mode',
    'builtin.plugin': 'Install, enable, disable, or package Antigravity plugins',
    'builtin.automation': 'Interactively design and create a recurring background automation',

    // Scanner
    'scanner.source.workspace': 'Workspace Skills',
    'scanner.source.userGlobal': 'Global Skills',
    'scanner.source.builtinCommand': 'Built-in',
    'scanner.source.builtinSkill': 'Built-in Skills',
    'scanner.source.globalMcp': 'Global MCP',
    'scanner.desc.skillFallback': '{source} ({name})',
    'scanner.desc.pluginSkillFallback': '{plugin} plugin skill',
    'scanner.desc.mcpRemote': 'MCP remote server ({url})',
    'scanner.desc.mcpLocal': 'MCP local server ({command})',
    'scanner.desc.mcpGlobalFallback': 'Global MCP tool server',
    'scanner.desc.mcpPluginRemote': '{plugin} MCP server ({url})',
    'scanner.desc.mcpPluginFallback': '{plugin} MCP toolset',

    // FuseGuard
    'fuse.missingSentinel':
      'Electron Fuse sentinel not found (blocked by fail-closed guard; pass --unsafe-skip-fuse-check to override)',
    'fuse.unsupportedWireVersion':
      'Unsupported Electron Fuse wireVersion={actual} (expected {expected}; blocked by fail-closed guard)',
    'fuse.integrityEnabled':
      'EnableEmbeddedAsarIntegrityValidation Fuse is enabled; modifying app.asar would break startup. Aborted safely — consider Route C (MCP App sidecar).',
    'fuse.integrityUnknown':
      'Unable to confirm EnableEmbeddedAsarIntegrityValidation state (blocked by fail-closed guard; pass --unsafe-skip-fuse-check to override)',
    'fuse.safe': 'EnableEmbeddedAsarIntegrityValidation is DISABLED; safe to mount thin loader shim',
    'fuse.missingExecutable':
      'Executable binary not found for Fuse integrity check (blocked by fail-closed guard; pass --unsafe-skip-fuse-check to override)',

    // CLI & Patcher
    'cli.help': `
SkillDeck CLI v0.1.0 — Native-style '/' Skill quick picker for Antigravity

Usage:
  skilldeck <command> [options]

Commands:
  install            Verify Fuses, back up original app.asar (SHA-256), and install thin loader
  repair             Re-mount SkillDeck after Antigravity auto-update overwrites app.asar
  uninstall          Verify SHA-256 and restore byte-exact original app.asar
  status             Show current installation and patch status
  doctor             Read-only environment diagnostics (paths, Fuses, process, skill scan)
  scan [workspace]   Preview scanned and categorized skill inventory

Options:
  --app-dir <path>         Specify Antigravity installation directory manually
  --lang <code>            Set CLI output language (e.g. zh-CN, en)
  --force                  Force repack app.asar from verified original backup
  --unsafe-skip-fuse-check Bypass fail-closed Electron Fuse guard (high risk)
  --allow-break-codesign   (macOS only) Allow modifying app.asar on signed app bundle
  --purge                  (uninstall only) Also remove ~/.skilldeck/config.json and backups
  -h, --help               Show this help message
`,
    'cli.unknownCommand': 'Unknown command: {command}',
    'cli.status.title': '=== SkillDeck Status ===',
    'cli.status.state': 'State: {state}',
    'cli.status.appDir': 'App directory: {dir}',
    'cli.status.appVersion': 'App version: {version}',
    'cli.status.asarPath': 'ASAR path: {path}',
    'cli.status.asarSha': 'Current ASAR SHA-256: {sha}...',
    'cli.status.shims': 'Main/Preload Shim: {main} / {preload}',
    'cli.status.backup': 'Original backup check: {status}',
    'cli.status.backupValid': 'VALID',
    'cli.status.backupInvalid': 'NONE/MISMATCH',
    'cli.doctor.title': '=== SkillDeck Doctor (Read-only) ===',
    'cli.doctor.platform': 'Platform: {platform} | Node: {node} | Locale: {locale}',
    'cli.doctor.running': 'Antigravity process running: {state}',
    'cli.doctor.runningYes': 'Yes (close Antigravity before install/uninstall)',
    'cli.doctor.runningNo': 'No',
    'cli.doctor.notFound': 'Antigravity client: Not detected (use --app-dir to specify)',
    'cli.doctor.appDir': 'Antigravity directory: {dir}',
    'cli.doctor.appVersion': 'Antigravity version: {version}',
    'cli.doctor.fuses': 'Electron Fuses: {state} — {reason}',
    'cli.doctor.macCodesign':
      'macOS codesign: Signed bundle detected (modifying app.asar requires --allow-break-codesign and re-signing)',
    'cli.doctor.scanStats':
      'Skill inventory: {total} total (My Skills {mySkills} | Built-in {builtin} | Plugins/MCP {plugins})',
    'cli.doctor.scanPaths': 'Scanned paths ({count}):',
    'cli.scan.title': '=== SkillDeck Scan ({workspace}) — {total} items ===',
    'cli.patcher.notFound':
      'Antigravity installation directory not found. Pass --app-dir <path> manually.',
    'cli.patcher.noWritePermission':
      'No write permission for {dir}. Re-run with Administrator/sudo privileges.',
    'cli.patcher.macCodesignBlocked':
      'Signed macOS bundle detected; modifying Contents/Resources/app.asar breaks Apple codesign. Pass --allow-break-codesign to proceed (and run codesign --force --deep --sign - afterwards).',
    'cli.patcher.processRunningInstall':
      'Antigravity is currently running. Please quit the app completely before installing.',
    'cli.patcher.processRunningUninstall':
      'Antigravity is currently running. Please quit the app completely before uninstalling.',
    'cli.patcher.missingRuntime': 'Missing build artifact {file}. Run npm run build first.',
    'cli.patcher.invalidAsarEntries':
      'Could not resolve valid main or preload entrypoints inside app.asar. Aborted safely.',
    'cli.patcher.patchedWithoutManifest':
      'app.asar already contains SkillDeck shims but install-manifest.json is missing. Aborted to protect original backup.',
    'cli.patcher.hotRefreshed':
      'app.asar already has SkillDeck thin loader; hot-updated ~/.skilldeck/runtime/ without repacking app.asar.',
    'cli.patcher.forceMissingBackup':
      'Force reinstall failed: original backup file missing ({path}). Refusing to back up patched app.asar.',
    'cli.patcher.forceInvalidBackup':
      'Force reinstall failed: original backup SHA-256 verification failed. Aborted safely.',
    'cli.patcher.backupVerifyFailed':
      'Original app.asar backup SHA-256 verification failed. Aborted safely.',
    'cli.patcher.esmUnsupported':
      'Target app entrypoints appear to use ESM; current CJS shim cannot mount safely. Aborted.',
    'cli.patcher.shimVerifyFailed': 'Repacked app.asar shim verification failed',
    'cli.patcher.replaceShaFailed': 'Post-replace app.asar SHA-256 verification failed',
    'cli.patcher.installSuccess':
      'SkillDeck installed! Original app.asar backed up to {backupPath} (SHA-256: {sha}...). Restart Antigravity to activate.',
    'cli.patcher.installFailedRollback': 'Install failed and rolled back: {error}',
    'cli.patcher.noManifest':
      'SkillDeck install manifest (~/.skilldeck/install-manifest.json) not found. Nothing to restore.',
    'cli.patcher.uninstallMissingBackup':
      'Original backup file missing: {path}. Cannot restore automatically.',
    'cli.patcher.uninstallBackupMismatch':
      'Backup SHA-256 does not match manifest record. Refusing to restore.',
    'cli.patcher.restoreShaFailed': 'Restored app.asar SHA-256 verification failed',
    'cli.patcher.uninstallFailed': 'Uninstall failed: {error}',
    'cli.patcher.uninstallSuccessPurged':
      'SkillDeck uninstalled cleanly! app.asar restored byte-exact (SHA-256: {sha}...), and config/backups purged.',
    'cli.patcher.uninstallSuccessKept':
      'SkillDeck uninstalled cleanly! app.asar restored byte-exact (SHA-256: {sha}...) (kept ~/.skilldeck/config.json).',
  },
};

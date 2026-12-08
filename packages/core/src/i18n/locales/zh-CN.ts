import type { CompleteLocalePack } from '../types.js';

export const zhCNLocale: CompleteLocalePack = {
  meta: {
    code: 'zh-CN',
    nativeName: '简体中文',
    shortLabel: '中文',
    fallback: 'en',
  },
  messages: {
    // UI
    'ui.trigger.label': 'SkillDeck 快捷技能',
    'ui.trigger.tooltip': 'SkillDeck 快捷技能（Alt+/）',
    'ui.trigger.tooltipActive': 'SkillDeck 快捷技能（已选 {count} 个，Alt+/）',
    'ui.popup.dialogLabel': 'SkillDeck 技能选择面板',
    'ui.popup.tabsAriaLabel': '技能分类',
    'ui.popup.listAriaLabel': '技能列表',
    'ui.popup.searchPlaceholder': '搜索技能...',
    'ui.popup.searchAriaLabel': '搜索技能',
    'ui.popup.clearSearch': '清空搜索',
    'ui.popup.hidePlugin': '隐藏',
    'ui.popup.hidePluginTitle': '隐藏插件源 {label}',
    'ui.popup.pinTitle': '置顶到「我的技能」顶部',
    'ui.popup.unpinTitle': '取消置顶',
    'ui.popup.pinAria': '置顶 {command}',
    'ui.popup.unpinAria': '取消置顶 {command}',
    'ui.popup.selectedBadge': '已选',
    'ui.popup.mcpBadge': 'MCP',
    'ui.popup.fallbackDivider': '当前分类无匹配，在其他分类中找到 {count} 项',
    'ui.popup.emptySearch': '未找到与 “{query}” 匹配的技能',
    'ui.popup.emptyMySkills': '暂无自定义技能，可在工作区 .agents/skills/ 或 ~/.gemini/config/skills/ 添加',
    'ui.popup.emptyDefault': '当前分类暂无可用技能',
    'ui.popup.hintTab': '切分类',
    'ui.popup.hintMove': '选择',
    'ui.popup.hintInsert': '插入',
    'ui.popup.hintMulti': '连选',
    'ui.popup.hintPin': '锁定',
    'ui.popup.hintClose': '关闭',
    'ui.popup.restorePlugin': '恢复 {label} ({count})',
    'ui.popup.restorePluginTitle': '恢复隐藏的插件源 {label}',
    'ui.popup.langAuto': '跟随系统 (Auto)',
    'ui.popup.langSwitchTitle': '切换界面语言',
    'ui.popup.manageLabel': '管理',
    'ui.popup.manageTitle': '打开 SkillDeck 技能管理页',
    'ui.quickBar.ariaLabel': '快捷锁定与高频技能栏',
    'ui.quickBar.collapseTitle': '收起快捷技能栏',
    'ui.quickBar.expandTitle': '展开快捷技能栏（{count} 项）',
    'ui.quickBar.pinnedTooltip': '已锁定技能 — 点击一键插入',
    'ui.quickBar.frequentTooltip': '高频技能（已用 {count} 次）— 点击一键插入',

    // Tabs
    'tab.mySkills': '我的技能',
    'tab.builtin': '内置指令',
    'tab.plugins': '插件 / MCP',
    'tab.all': '全部',

    // Groups
    'group.pinned': '已置顶',
    'group.workspace': '工作区技能',
    'group.userGlobal': '全局技能',
    'group.builtinCommands': '原生核心指令',
    'group.builtinSkills': '内置系统技能',
    'group.mySkills': '我的技能',
    'group.builtin': '内置指令',
    'group.plugins': '插件 / MCP',

    // Built-in commands
    'builtin.plan': '先调研并生成分步实现方案，确认后再动手修改代码',
    'builtin.grillMe': '通过逐轮结构化追问对齐设计边界与关键技术决策',
    'builtin.btw': '在当前任务之外快速顺带提一个旁支问题',
    'builtin.goal': '开启长周期深度执行模式，持续推进直至目标完全达成',
    'builtin.compact': '压缩并摘要当前会话上下文，释放 Token 窗口',
    'builtin.schedule': '创建一次性延时提醒或按 Cron 周期运行的定时任务',
    'builtin.browser': '唤起内置浏览器进行网页浏览、表单交互与页面验证',
    'builtin.teamwork': '启动多智能体协作流程拆分并行子任务',
    'builtin.swarm': '组建共享消息板的智能体蜂群协同推进大型任务',
    'builtin.learn': '总结本次纠偏或复杂排障经验并沉淀为持久规范',
    'builtin.boost': '进入深度思考、多视角审查与严格验证的高强度模式',
    'builtin.plugin': '安装、启用、禁用或打包 Antigravity 插件扩展',
    'builtin.automation': '交互式设计与创建后台周期自动化任务',

    // Scanner
    'scanner.source.workspace': '工作区技能',
    'scanner.source.userGlobal': '全局技能',
    'scanner.source.builtinCommand': '内置指令',
    'scanner.source.builtinSkill': '内置技能',
    'scanner.source.globalMcp': '全局 MCP',
    'scanner.desc.skillFallback': '{source} ({name})',
    'scanner.desc.pluginSkillFallback': '{plugin} 插件技能',
    'scanner.desc.mcpRemote': 'MCP 远程服务 ({url})',
    'scanner.desc.mcpLocal': 'MCP 本地服务 ({command})',
    'scanner.desc.mcpGlobalFallback': '全局 MCP 工具服务',
    'scanner.desc.mcpPluginRemote': '{plugin} MCP 服务 ({url})',
    'scanner.desc.mcpPluginFallback': '{plugin} MCP 工具集',

    // FuseGuard
    'fuse.missingSentinel':
      '未检测到 Electron Fuse 标记（fail-closed 已阻断，可使用 --unsafe-skip-fuse-check 显式跳过）',
    'fuse.unsupportedWireVersion':
      '不支持的 Electron Fuse wireVersion={actual}（预期 {expected}，fail-closed 已阻断）',
    'fuse.integrityEnabled':
      '客户端已启用 EnableEmbeddedAsarIntegrityValidation Fuse，修改 app.asar 将导致无法启动；已安全中止，建议切换至路线 C（官方 MCP App 侧边栏）',
    'fuse.integrityUnknown':
      '未能确认 EnableEmbeddedAsarIntegrityValidation 状态（fail-closed 已阻断，可使用 --unsafe-skip-fuse-check 显式跳过）',
    'fuse.safe': 'EnableEmbeddedAsarIntegrityValidation 为 DISABLED，可安全挂载极薄加载器',
    'fuse.missingExecutable':
      '未找到可执行二进制进行 Fuse 完整性检测（fail-closed 已阻断，可使用 --unsafe-skip-fuse-check 显式跳过）',

    // CLI & Patcher
    'cli.help': `
SkillDeck CLI v0.1.0 — Antigravity 原生风格 '/' 技能快捷面板工具

用法:
  skilldeck <command> [options]

命令:
  install            校验 Fuses、备份原始 app.asar (SHA-256) 并安装极薄加载器
  repair             Antigravity 更新覆盖 app.asar 后重新挂载 SkillDeck
  uninstall          校验 SHA-256 并字节级无痕还原原始 app.asar
  status             查看当前安装与补丁状态
  doctor             只读环境全面诊断（客户端路径、Fuses、进程状态、技能扫描）
  scan [workspace]   预览扫描并自动分类后的全部技能清单

选项:
  --app-dir <path>         手动指定 Antigravity 安装目录
  --lang <code>            指定输出语言（如 zh-CN, en）
  --force                  基于已校验的原始备份强制重打包 app.asar
  --unsafe-skip-fuse-check 显式跳过 Electron Fuse fail-closed 安全阻断（高风险）
  --allow-break-codesign   (仅 macOS) 允许在已签名应用包上修改 app.asar
  --purge                  (仅 uninstall) 一并删除 ~/.skilldeck/config.json 与备份
  -h, --help               显示帮助信息
`,
    'cli.unknownCommand': '未知命令: {command}',
    'cli.status.title': '=== SkillDeck 状态 ===',
    'cli.status.state': '状态: {state}',
    'cli.status.appDir': '客户端目录: {dir}',
    'cli.status.appVersion': '客户端版本: {version}',
    'cli.status.asarPath': 'ASAR 路径: {path}',
    'cli.status.asarSha': '当前 ASAR SHA-256: {sha}...',
    'cli.status.shims': 'Main/Preload Shim: {main} / {preload}',
    'cli.status.backup': '原始备份校验: {status}',
    'cli.status.backupValid': 'VALID',
    'cli.status.backupInvalid': 'NONE/MISMATCH',
    'cli.doctor.title': '=== SkillDeck Doctor (只读诊断) ===',
    'cli.doctor.platform': '平台: {platform} | Node: {node} | 语言: {locale}',
    'cli.doctor.running': 'Antigravity 进程运行中: {state}',
    'cli.doctor.runningYes': '是（安装/卸载前需先关闭）',
    'cli.doctor.runningNo': '否',
    'cli.doctor.notFound': 'Antigravity 客户端: 未自动检测到（可通过 --app-dir 指定）',
    'cli.doctor.appDir': 'Antigravity 目录: {dir}',
    'cli.doctor.appVersion': 'Antigravity 版本: {version}',
    'cli.doctor.fuses': 'Electron Fuses: {state} — {reason}',
    'cli.doctor.macCodesign': 'macOS 代码签名: 检测到签名（修改 app.asar 需 --allow-break-codesign 并重签）',
    'cli.doctor.scanStats':
      '技能扫描统计: 共 {total} 项（我的技能 {mySkills} | 内置指令 {builtin} | 插件/MCP {plugins}）',
    'cli.doctor.scanPaths': '扫描路径 ({count}):',
    'cli.scan.title': '=== SkillDeck 扫描 ({workspace}) — 共 {total} 项 ===',
    'cli.patcher.notFound': '未找到 Antigravity 客户端安装目录。请使用 --app-dir <路径> 手动指定。',
    'cli.patcher.noWritePermission': '无权写入客户端目录 {dir}，请以管理员身份/sudo 运行后再试。',
    'cli.patcher.macCodesignBlocked':
      '检测到 macOS 应用包已签名，修改 Contents/Resources/app.asar 会破坏 Apple 代码签名导致 Gatekeeper/Integrity 闪退。如确需继续请显式传入 --allow-break-codesign（并在完成后执行 codesign --force --deep --sign - 重签）。',
    'cli.patcher.processRunningInstall':
      '检测到 Antigravity 正在运行，请先完全退出客户端后再执行安装（防止 Windows 文件锁损坏 app.asar）。',
    'cli.patcher.processRunningUninstall':
      '检测到 Antigravity 正在运行，请先退出客户端后再执行无痕还原卸载。',
    'cli.patcher.missingRuntime': '缺少构建产物 {file}，请先执行 npm run build。',
    'cli.patcher.invalidAsarEntries': '无法识别 app.asar 内部入口文件（缺少有效的 main 或 preload 脚本），已安全中止。',
    'cli.patcher.patchedWithoutManifest':
      '检测到 app.asar 已包含补丁标记但缺少原始备份清单，为防止覆盖原始备份已中止操作。',
    'cli.patcher.hotRefreshed':
      'app.asar 已挂载 SkillDeck 极薄加载器，已无痛热更新 ~/.skilldeck/runtime/ 运行时文件（无需重打包 app.asar）。',
    'cli.patcher.forceMissingBackup':
      '强制重装失败：原始备份文件不存在 ({path})，拒绝使用已打补丁的 app.asar 作为备份来源。',
    'cli.patcher.forceInvalidBackup': '强制重装失败：原始备份 SHA-256 校验未通过，已安全中止！',
    'cli.patcher.backupVerifyFailed': '原始 app.asar 备份 SHA-256 校验失败，已安全中止！',
    'cli.patcher.esmUnsupported': '目标客户端入口疑似采用 ESM 模块格式，当前 CJS Shim 无法安全挂载，已中止。',
    'cli.patcher.shimVerifyFailed': '新打包的 app.asar Shim 校验未通过',
    'cli.patcher.replaceShaFailed': '替换后 app.asar SHA-256 校验失败',
    'cli.patcher.installSuccess':
      'SkillDeck 安装成功！原始 app.asar 已备份至 {backupPath}（SHA-256: {sha}...）。重启 Antigravity 即可生效。',
    'cli.patcher.installFailedRollback': '安装失败并已回滚：{error}',
    'cli.patcher.noManifest': '未找到 SkillDeck 安装清单（~/.skilldeck/install-manifest.json），无需还原。',
    'cli.patcher.uninstallMissingBackup': '原始备份文件不存在：{path}，无法自动还原。',
    'cli.patcher.uninstallBackupMismatch': '备份文件 SHA-256 与安装记录不一致，已拒绝还原以防损坏客户端。',
    'cli.patcher.restoreShaFailed': '还原后的 app.asar SHA-256 校验失败',
    'cli.patcher.uninstallFailed': '还原失败：{error}',
    'cli.patcher.uninstallSuccessPurged':
      'SkillDeck 已无痕卸载！app.asar 已字节级校验还原（SHA-256: {sha}...），并已清除用户配置与备份。',
    'cli.patcher.uninstallSuccessKept':
      'SkillDeck 已无痕卸载！app.asar 已字节级校验还原（SHA-256: {sha}...）（已保留 ~/.skilldeck/config.json 用户偏好配置）。',
  },
};

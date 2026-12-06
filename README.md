# SkillDeck for Antigravity

**简体中文** | [English](./README.en.md)

[![CI](https://github.com/RingoMachew/antigravity-skill-deck/actions/workflows/ci.yml/badge.svg)](https://github.com/RingoMachew/antigravity-skill-deck/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
![Node >= 20](https://img.shields.io/badge/Node-%3E%3D20-339933)

> 为 Google Antigravity 打造的原生风格 `/` Skill 快捷按钮、悬浮置顶条与分类弹窗插件。
>
> *A native-style `/` Skill quick-trigger button, floating Quick Pin Bar, and categorized popup for Google Antigravity.*

---

## 解决什么痛点？

Antigravity 原生 `/` 菜单存在两个高频痛点：
1. **必须手动输入 `/`** 才能触发，Skill 一多根本记不住完整名称；
2. **自定义 Skill、内置指令、第三方插件/MCP 工具按字母扁平混排**，最常用的自定义工作流经常被几十条插件指令淹没。

**SkillDeck** 在对话框左下角工具栏紧贴 `+` 按钮右侧注入一个原生风格的 `/` 快捷按钮（形成 `+` 插入上下文、`/` 插入技能的对称布局），点击即可唤出与输入框等宽对齐的高密度分类弹窗。

### 效果预览

![极简透明悬浮快捷栏与 / 触发按钮](./docs/images/quickbar-preview.png)

![分类弹窗与悬浮快捷栏垂直堆叠效果](./docs/images/popup-preview.png)

---

## 核心特性

- **原生视觉融合**：`/` 按钮与弹窗完全对齐 Antigravity 浅色/深色主题与单行高密度列表排版；输入框已有 Skill 时在 `/` 按钮右上角显示状态提示点；Shadow DOM 隔离零样式污染。
- **4 大自动分类 Sticky Tabs**：
  1. **我的技能（默认页）**：自动归类工作区（`.agents/skills/`、`.agent/skills/`）与用户全局（`~/.gemini/config/skills/`、`~/.agents/skills/`）自定义 Skill；
  2. **内置指令**：归类 Antigravity 原生 Slash Commands（`plan`、`grill-me`、`goal`、`compact`、`schedule`、`browser` 等）及内置技能；
  3. **插件 / MCP**：归类 `~/.gemini/config/plugins/` 下的第三方插件技能与 MCP 工具（如 `canva-*`、`figma-*`、`firebase-*`、`chrome-*`），支持按插件源二级分组、折叠与隐藏；
  4. **全部**：展示所有项，按来源分组并配极浅分组小标题，拒绝退回扁平字母混排。
- **高频微交互**：
  - 记住上次停留的分类 Tab（首次默认「我的技能」）；
  - **跨分类搜索兜底**：当前分类无匹配时，自动在分割线下方展示其他分类匹配项；
  - **置顶星标（★ Pin）与极简悬浮快捷栏**：悬停条目右侧淡入星标（或按 `Alt+P`），点亮后在全 4 个分类 Tab 顶部置顶；同时在对话框外层描边正上方悬浮极简透明快捷栏（仅展示图标与 `/命令`），原生下拉/选项菜单弹出时自动隐藏避让，打开 `/` 主面板时主面板自动上移堆叠在其上方不重叠；
  - **完整键盘流**：支持键盘全流程操作与 `Shift+Enter` / `Shift+点击` 连选多个技能。
- **安全极薄注入 & 一键无痕还原**：
  - 仅在 `app.asar` 植入极薄加载器，业务代码全部驻留 `~/.skilldeck/runtime/`；
  - 安装前强制检查 Electron Fuses 与进程锁，计算原始 `app.asar` 的 SHA-256 并完整备份；
  - `skilldeck uninstall` 校验 SHA-256 并字节级无痕还原原始客户端。

---

## 快速开始 / Quick Start

### 环境要求 / Prerequisites
- Node.js >= 20
- Google Antigravity 2.0 Desktop (Windows / macOS / Linux)

### 构建与安装 / Build & Install

```bash
git clone https://github.com/RingoMachew/antigravity-skill-deck.git
cd antigravity-skill-deck
npm install
npm run build

# 1. 先检查本机环境、Electron Fuses 与可扫描到的技能数量（只读，不修改任何文件）
npm run skilldeck -- doctor
npm run skilldeck -- scan

# 2. 关闭正在运行的 Antigravity 客户端，然后执行一键安装
npm run skilldeck -- install
```

重新启动 Antigravity，即可在输入框左下角 `+` 按钮右侧看到 `/` 按钮。

### 常用 CLI 命令

| 命令 | 说明 |
| :--- | :--- |
| `npm run skilldeck -- install` | 校验 Fuses、备份原始 `app.asar`（SHA-256）并安装极薄加载器与运行时 |
| `npm run skilldeck -- repair` | Antigravity 客户端自动更新覆盖 `app.asar` 后，一键重新挂载 |
| `npm run skilldeck -- uninstall` | 校验备份哈希并字节级无痕还原原始 `app.asar`（加 `--purge` 一并删除用户配置） |
| `npm run skilldeck -- status` | 查看当前补丁状态、客户端版本与备份校验结果 |
| `npm run skilldeck -- doctor` | 全面诊断客户端路径、Electron Fuses、进程状态与扫描目录 |
| `npm run skilldeck -- scan [workspacePath]` | 预览 SkillDeck 扫描并自动分类后的完整技能清单 |

---

## 快捷键一览

| 按键 | 作用 |
| :--- | :--- |
| 点击 `/` 按钮 或 `Alt+/` | 打开 / 关闭 SkillDeck 分类弹窗 |
| `Tab` / `Shift+Tab` 或 `←` / `→` | 切换分类 Tab（当搜索框无光标选区移动冲突时） |
| `↑` / `↓` | 上下选择技能条目 |
| `Enter` | 插入 `/skill-name `（MCP 条目插入 `@server `），自动补空格、防重复并把光标放回末尾 |
| `Shift+Enter` / `Shift+点击` | 连续插入多个技能，保持弹窗不关闭 |
| `Alt+P` | 快速锁定 / 取消锁定当前高亮技能 |
| `Esc` | 关闭弹窗并返回输入框焦点 |

---

## 自动分类规则与自定义配置

全局配置文件位于 `~/.skilldeck/config.json`（首次保存配置时自动生成）：

```json
{
  "version": 1,
  "locale": "auto",
  "lastTab": "my-skills",
  "pinned": ["code-review", "tdd"],
  "quickBarCollapsed": false,
  "quickBarMaxItems": 6,
  "hiddenPluginSources": [],
  "collapsedPluginSources": [],
  "categoryOverrides": {
    "my-special-plugin-skill": "my-skills"
  },
  "extraWorkspaceDirs": [
    "E:/Projects/my-other-repo"
  ]
}
```

- `locale`：界面与 CLI 语言偏好（默认 `"auto"` 跟随系统，可选 `"zh-CN"`、`"en"` 或自定义语言代码）；
- `pinned`：锁定的技能列表，在全部 4 个分类 Tab 中置顶，并优先展示在对话框上方的快捷 Skill 栏左侧；
- `quickBarMaxItems` / `quickBarCollapsed`：对话框上方快捷栏最多展示条数（默认 `6`，范围 `1..12`，剩余空位由使用 `≥2` 次的高频技能自动补齐）与折叠状态；
- `hiddenPluginSources`：在「插件 / MCP」页隐藏的插件来源（如 `["firebase", "canva"]`）；
- `categoryOverrides`：将任意技能强制重新归类到 `"my-skills"` / `"builtin"` / `"plugins"`；
- `extraWorkspaceDirs`：额外补充的工作区扫描目录（主进程也会自动结合窗口标题匹配 `~/.gemini/config/projects/*.json` 中的活跃工作区）。

---

## 多语言（i18n）与自定义语言包

- **弹窗内一键切换**：弹窗底部右下角提供自适应语言按钮（双语时单击 `中文` / `EN` 直接切换；加载 ≥ 3 种语言时自动展开菜单并支持「跟随系统 / Auto」）。
- **CLI 语言指定**：支持 `--lang en` / `--lang zh-CN` 参数或环境变量 `SKILLDECK_LANG=en`。
- **自定义语言包（无需重打 `app.asar`）**：在 `~/.skilldeck/locales/<lang>.json` 放置 JSON 文件（单文件 `<= 64KB`），即可自动加载：

```json
{
  "meta": {
    "code": "ja",
    "nativeName": "日本語",
    "shortLabel": "JA",
    "fallback": "en"
  },
  "messages": {
    "tab.mySkills": "マイスキル",
    "tab.builtin": "組み込み",
    "tab.plugins": "プラグイン / MCP",
    "tab.all": "すべて"
  }
}
```

---

## 客户端更新后怎么办？

Antigravity 的自动更新（`electron-updater`）会替换 `resources/app.asar`，更新后客户端会**自动、安全地回归原生状态**，不会白屏或报错。只需关闭客户端后重新执行一次：

```bash
npm run skilldeck -- repair
```

---

## 架构概览

```text
packages/
├── core/       # 纯 TypeScript 领域层：多源扫描、Frontmatter 解析、4 大分类引擎、跨分类兜底搜索、配置持久化（零 DOM/Electron 依赖）
├── ui/         # Preact (~3KB) + Shadow DOM 隔离组件层 + 独立键盘状态机
├── injector/   # Antigravity 2.0 适配层：主进程 IPC 桥、极薄 Preload 加载器、多级语义锚点定位、安全插入与静默熔断降级
└── cli/        # 跨平台路径探测、Electron Fuse 安全守卫、SHA-256 原子补丁与无痕还原 CLI
```

---

## 免责声明与开源协议

- SkillDeck 为社区开源项目，与 Google 官方无隶属关系。
- 本插件仅在本地对 Antigravity 客户端 `resources/app.asar` 注入极薄加载器，不修改任何远端服务或官方账号数据；安装前会自动校验 Electron Fuses 并保存原始 `app.asar` 的 SHA-256 备份，随时可通过 `npm run skilldeck -- uninstall` 字节级无痕还原。
- 欢迎通过 [CONTRIBUTING.md](./CONTRIBUTING.md) 了解架构规范并参与贡献。本项目采用 MIT 协议开源，详见 [LICENSE](./LICENSE)。

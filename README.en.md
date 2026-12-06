# SkillDeck for Antigravity

**English** | [简体中文](./README.md)

[![CI](https://github.com/RingoMachew/antigravity-skill-deck/actions/workflows/ci.yml/badge.svg)](https://github.com/RingoMachew/antigravity-skill-deck/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
![Node >= 20](https://img.shields.io/badge/Node-%3E%3D20-339933)

> A native-style `/` Skill quick-trigger button, floating Quick Pin Bar, and categorized popup for Google Antigravity.

---

## Why SkillDeck?

Antigravity's native `/` menu has two frequent pain points:
1. **You must type `/` manually** to open it, making it hard to recall exact skill names once your library grows.
2. **Custom skills, built-in commands, and third-party plugin/MCP tools are mixed alphabetically in a flat list**, burying your most-used workflows under dozens of plugin commands.

**SkillDeck** injects a native-style `/` trigger button immediately to the right of the `+` button in the bottom-left composer toolbar (`+` for context, `/` for skills), opening a high-density categorized popup aligned to the composer width.

### Preview

![Transparent Floating Quick Pin Bar & / Trigger](./docs/images/quickbar-preview.png)

![Categorized Popup Stacked Above Quick Pin Bar](./docs/images/popup-preview.png)

---

## Key Features

- **Native Visual Integration**: Matches Antigravity's light/dark themes and compact single-row list density; shows an active indicator dot on `/` when skills are already inserted; isolated via Shadow DOM with zero style leakage.
- **4 Auto-Categorized Sticky Tabs**:
  1. **My Skills (Default)**: Automatically collects workspace skills (`.agents/skills/`, `.agent/skills/`) and global user skills (`~/.gemini/config/skills/`, `~/.agents/skills/`).
  2. **Built-in**: Groups native Antigravity slash commands (`plan`, `grill-me`, `goal`, `compact`, `schedule`, `browser`, etc.) and built-in skills.
  3. **Plugins / MCP**: Groups third-party plugin skills and MCP tools under `~/.gemini/config/plugins/` (e.g., `canva-*`, `figma-*`, `firebase-*`, `chrome-*`) with collapsible and hideable plugin sections.
  4. **All**: Displays every item grouped by source with subtle section headers instead of a flat alphabetical dump.
- **Thoughtful Micro-Interactions**:
  - Remembers your last active tab (defaults to **My Skills** on first launch).
  - **Cross-tab fallback search**: Automatically surfaces matches from other tabs below a divider when the current tab has no results.
  - **Pinning (★ Pin) & Minimal Floating Quick Pin Bar**: Hover any item to toggle its star (or press `Alt+P`) to pin it to the top of all 4 tabs; a transparent, minimal Quick Pin Bar (icon + `/command` only) floats above the outer composer shell, auto-hides whenever native dropdowns/menus open, and stacks cleanly below the `/` popup when open.
  - **Full Keyboard Flow**: Navigate tabs, move selection, and use `Shift+Enter` / `Shift+Click` to insert multiple skills without closing the popup.
- **Thin Loader Injection & Byte-Exact Uninstall**:
  - Only a minimal loader shim is injected into `app.asar`; all runtime code lives in `~/.skilldeck/runtime/`.
  - Checks Electron Fuses and process locks before patching, computes SHA-256 of the original `app.asar`, and stores a full backup.
  - `skilldeck uninstall` verifies the backup SHA-256 and restores the original client byte-for-byte.

---

## Quick Start

### Prerequisites
- Node.js >= 20
- Google Antigravity 2.0 Desktop (Windows / macOS / Linux)

### Build & Install

```bash
git clone https://github.com/RingoMachew/antigravity-skill-deck.git
cd antigravity-skill-deck
npm install
npm run build

# 1. Inspect your environment, Electron Fuses, and discoverable skills (read-only)
npm run skilldeck -- doctor
npm run skilldeck -- scan

# 2. Close the running Antigravity client, then install
npm run skilldeck -- install
```

Restart Antigravity and you will see the `/` button right next to `+` in the composer toolbar.

### Common CLI Commands

| Command | Description |
| :--- | :--- |
| `npm run skilldeck -- install` | Verify Fuses, back up original `app.asar` (SHA-256), and install the thin loader & runtime |
| `npm run skilldeck -- repair` | Re-attach SkillDeck in one command after an Antigravity auto-update replaces `app.asar` |
| `npm run skilldeck -- uninstall` | Verify backup SHA-256 and restore original `app.asar` byte-for-byte (pass `--purge` to remove config) |
| `npm run skilldeck -- status` | Show current patch state, client version, and backup verification |
| `npm run skilldeck -- doctor` | Diagnose client paths, Electron Fuses, running processes, and scan directories |
| `npm run skilldeck -- scan [workspacePath]` | Preview the full categorized skill list |

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| Click `/` or `Alt+/` | Open / close the SkillDeck popup |
| `Tab` / `Shift+Tab` or `←` / `→` | Switch category tabs |
| `↑` / `↓` | Move selection |
| `Enter` | Insert `/skill-name ` (`@server ` for MCP), auto-spacing and deduplicating |
| `Shift+Enter` / `Shift+Click` | Insert multiple skills while keeping the popup open |
| `Alt+P` | Pin / unpin the currently highlighted skill |
| `Esc` | Close the popup and return focus to the composer |

---

## Configuration

Global configuration is stored at `~/.skilldeck/config.json` (created automatically on first save):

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

- `locale`: UI and CLI language preference (`"auto"` follows system locale; supports `"zh-CN"`, `"en"`, or custom locale codes).
- `pinned`: Pinned skill commands shown at the top of all 4 tabs and prioritized on the left of the Quick Pin Bar.
- `quickBarMaxItems` / `quickBarCollapsed`: Maximum items shown in the Quick Pin Bar (default `6`, range `1..12`; remaining slots are filled by skills used `≥2` times) and collapsed state.
- `hiddenPluginSources`: Plugin IDs hidden from the **Plugins / MCP** tab (e.g., `["firebase", "canva"]`).
- `categoryOverrides`: Force-assign any skill command to `"my-skills"`, `"builtin"`, or `"plugins"`.
- `extraWorkspaceDirs`: Additional workspace directories to scan.

---

## Internationalization (i18n) & Custom Locale Packs

- **In-popup toggle**: Adaptive language switcher at the bottom-right of the popup (single-click toggle for 2 languages; dropdown menu with `Auto` when `≥ 3` locales are loaded).
- **CLI flag**: Supports `--lang en` / `--lang zh-CN` or `SKILLDECK_LANG=en`.
- **Custom locale packs (no `app.asar` rebuild required)**: Drop a JSON file (`<= 64KB`) into `~/.skilldeck/locales/<lang>.json`:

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

## After an Antigravity Update

When Antigravity auto-updates (`electron-updater`), `resources/app.asar` is replaced and the client safely returns to its native state without errors. Simply close Antigravity and run:

```bash
npm run skilldeck -- repair
```

---

## Architecture Overview

```text
packages/
├── core/       # Pure TypeScript domain layer: scanning, frontmatter parsing, 4-tab classifier, search, config (zero DOM/Electron imports)
├── ui/         # Preact (~3KB) + Shadow DOM isolated UI components + keyboard state machine
├── injector/   # Antigravity 2.0 adapter: main-process IPC bridge, thin preload loader, semantic DOM anchoring, safe insertion & circuit breaker
└── cli/        # Cross-platform discovery, Electron Fuse guard, SHA-256 atomic patching & byte-exact uninstallation
```

---

## Disclaimer & License

- SkillDeck is a community open-source project and is not affiliated with Google.
- It only injects a thin local loader into `resources/app.asar` without modifying any remote services or official account data. Before patching, it verifies Electron Fuses and creates a SHA-256 backup of the original `app.asar`, which can be restored byte-for-byte via `npm run skilldeck -- uninstall`.
- Contributions are welcome — see [CONTRIBUTING.md](./CONTRIBUTING.md). Licensed under the [MIT License](./LICENSE).

# Contributing to SkillDeck

感谢关注并参与 **Antigravity Skill Deck** 的开发！在提交 Pull Request 前，请阅读以下架构规范与本地验证流程。

## 1. 四层架构边界

- `packages/core`：纯 TypeScript 领域层，**禁止引入任何 DOM、Browser 或 Electron API**。浏览器端打包入口只能从 `packages/core/src/browser.ts` 导入，不得引入 Node `fs` 模块（如 `scanner.ts`、`stateStore.ts`、`workspaceResolver.ts`、`localeLoader.ts`）。
- `packages/ui`：Preact + Shadow DOM 隔离视图层，仅依赖 `@skilldeck/core` 与宿主机无关的回调 props，不得直接调用 Electron 或 Node `fs` API。
- `packages/injector`：负责 Antigravity DOM 语义锚定（禁止硬编码哈希/混淆 CSS 类名）、安全文本插入与 Electron 主进程/Preload IPC 桥接。
- `packages/cli`：负责客户端发现、Electron Fuses 校验、SHA-256 备份、`app.asar` 原子补丁与字节级无痕还原。

## 2. 本地开发与验证

```bash
npm install
npm run typecheck
npm test
npm run build
```

- 新增或修改 `packages/core`、`packages/ui` 键盘/定位逻辑、`packages/injector` 锚定/插入逻辑或 `packages/cli` 备份还原逻辑时，请补充对应的 Vitest 单元测试（使用临时目录或 JSDOM/happy-dom 夹具，**切勿在自动化测试中修改本机真实 Antigravity 安装目录**）。
- 提交 PR 前请确保 `npm run typecheck`、`npm test`、`npm run build` 全部通过。

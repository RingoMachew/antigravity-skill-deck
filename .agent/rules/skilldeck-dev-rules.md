---
trigger: always_on
---

# SkillDeck Architecture & Engineering Rules

These rules govern all development in `RingoMachew/antigravity-skill-deck`.

## 1. Strict Layer Separation
- `packages/core` MUST remain a pure TypeScript domain layer with **zero DOM, zero Browser, and zero Electron imports**. Browser/renderer bundles MUST import from `packages/core/src/browser.ts` (never Node `fs` modules like `scanner.ts`, `stateStore.ts`, or `workspaceResolver.ts`). It must be reusable across both Route B (Electron injector) and Route C (MCP App / Sidecar).
- `packages/ui` MUST render inside a **Shadow DOM** boundary and depend only on `@skilldeck/core` types/functions and host-agnostic callback props. Never import Electron or Node `fs` APIs inside `packages/ui`.
- `packages/injector` owns all Antigravity DOM anchoring, composer insertion, and Electron main/preload IPC bridging.
- `packages/cli` owns installation discovery, Electron Fuse checks, atomic ASAR patching, backups, diagnostics, and byte-exact uninstallation.

## 2. Client Patch Safety Invariants (Non-Negotiable)
- **Never embed business logic inside `app.asar`.** Only inject a thin loader shim (~15 lines) that loads runtime bundles from `~/.skilldeck/runtime/`.
- **Never patch without a verified backup.** Before modifying `app.asar`, always compute its SHA-256 digest, check whether it is already patched, verify Electron Fuses (`EnableEmbeddedAsarIntegrityValidation` must be disabled), and store an untouched backup with a manifest.
- **Atomic replacement only.** Build and validate the patched ASAR in a temporary file before replacing the target.
- **Byte-exact uninstall.** `skilldeck uninstall` MUST verify the backup SHA-256 before restoring and verify the restored file matches the original SHA-256.

## 3. Resilient DOM Injection & Graceful Degradation
- **Never hardcode minified/hashed CSS class names** (e.g. `.css-1a2b3c`). Use semantic attributes (`aria-label`, `role`, `contenteditable`, SVG/structural topology) with ordered fallbacks.
- **Idempotent mounting.** Guard injected nodes with explicit `data-skilldeck-*` markers so `MutationObserver` callbacks never duplicate buttons or listeners.
- **Silent circuit breaker.** If the composer or `+` toolbar anchor cannot be located, never throw uncaught errors or break native Antigravity UI; degrade cleanly to the fallback shortcut (`Alt+/`) and expose diagnostic state for `skilldeck doctor`.

## 4. Testing & Verification Standards
- Every change to `packages/core` (scanning, frontmatter parsing, classification, cross-tab fallback search, config persistence) MUST include Vitest unit tests.
- Every change to `packages/ui` keyboard state machine or `packages/cli` backup/patch/restore flow MUST include automated Vitest tests using temporary fixtures (never touching the real Antigravity installation in automated tests).
- Run `npm run typecheck`, `npm test`, and `npm run build` before finishing any milestone.

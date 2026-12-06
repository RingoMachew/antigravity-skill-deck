export const SKILLDECK_STYLES = `
:host {
  all: initial;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", "PingFang SC", "Microsoft YaHei", sans-serif;
  --sd-bg: #ffffff;
  --sd-bg-elevated: #fafafa;
  --sd-bg-hover: rgba(15, 23, 42, 0.055);
  --sd-bg-active: rgba(15, 23, 42, 0.085);
  --sd-border: rgba(15, 23, 42, 0.11);
  --sd-border-subtle: rgba(15, 23, 42, 0.06);
  --sd-text-primary: #1f2328;
  --sd-text-secondary: #656d76;
  --sd-text-muted: #8c959f;
  --sd-accent: #1a73e8;
  --sd-accent-soft: rgba(26, 115, 232, 0.10);
  --sd-star-active: #eab308;
  --sd-dot: #1a73e8;
  --sd-shadow: 0 10px 30px rgba(0, 0, 0, 0.10), 0 2px 8px rgba(0, 0, 0, 0.06);
  --sd-radius: 12px;
}

:host([data-theme="dark"]) {
  --sd-bg: #1c1d20;
  --sd-bg-elevated: #23252a;
  --sd-bg-hover: rgba(255, 255, 255, 0.065);
  --sd-bg-active: rgba(255, 255, 255, 0.11);
  --sd-border: rgba(255, 255, 255, 0.12);
  --sd-border-subtle: rgba(255, 255, 255, 0.06);
  --sd-text-primary: #eceef2;
  --sd-text-secondary: #9ca3af;
  --sd-text-muted: #6b7280;
  --sd-accent: #60a5fa;
  --sd-accent-soft: rgba(96, 165, 250, 0.16);
  --sd-star-active: #facc15;
  --sd-dot: #60a5fa;
  --sd-shadow: 0 14px 36px rgba(0, 0, 0, 0.45), 0 2px 10px rgba(0, 0, 0, 0.30);
}

*, *::before, *::after {
  box-sizing: border-box;
}

/* Trigger '/' button strictly aligned with native '+' button */
.sd-trigger-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  margin: 0;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--sd-text-secondary);
  cursor: pointer;
  user-select: none;
  transition: background-color 120ms ease, color 120ms ease;
}

.sd-trigger-btn:hover {
  background: var(--sd-bg-hover);
  color: var(--sd-text-primary);
}

.sd-trigger-btn[data-open="true"] {
  background: var(--sd-bg-active);
  color: var(--sd-text-primary);
}

.sd-trigger-btn:focus-visible {
  outline: 1.5px solid var(--sd-accent);
  outline-offset: 1px;
}

.sd-trigger-dot {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 5px;
  height: 5px;
  border-radius: 999px;
  background: var(--sd-dot);
  box-shadow: 0 0 0 1.5px var(--sd-bg);
  pointer-events: none;
}

/* Floating categorized popup */
.sd-popup {
  position: fixed;
  z-index: 2147483000;
  display: flex;
  flex-direction: column;
  max-height: 360px;
  min-width: 340px;
  background: var(--sd-bg);
  color: var(--sd-text-primary);
  border: 1px solid var(--sd-border);
  border-radius: var(--sd-radius);
  box-shadow: var(--sd-shadow);
  overflow: hidden;
  font-size: 13px;
  line-height: 1.4;
  animation: sd-pop-in 110ms cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes sd-pop-in {
  from {
    opacity: 0;
    transform: translateY(4px) scale(0.99);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

/* Top sticky bar (~34px) with tabs + inline search */
.sd-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  height: 36px;
  padding: 0 8px;
  border-bottom: 1px solid var(--sd-border-subtle);
  background: var(--sd-bg-elevated);
  flex-shrink: 0;
}

.sd-tabs {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  flex-shrink: 0;
}

.sd-tab {
  height: 24px;
  padding: 0 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--sd-text-secondary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 100ms ease, color 100ms ease;
}

.sd-tab:hover {
  background: var(--sd-bg-hover);
  color: var(--sd-text-primary);
}

.sd-tab[data-active="true"] {
  background: var(--sd-bg-active);
  color: var(--sd-text-primary);
  font-weight: 600;
}

.sd-search-wrap {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 96px;
  max-width: 220px;
}

.sd-search-icon {
  position: absolute;
  left: 7px;
  color: var(--sd-text-muted);
  pointer-events: none;
  display: inline-flex;
}

.sd-search-input {
  width: 100%;
  height: 24px;
  padding: 0 22px 0 24px;
  border: 1px solid var(--sd-border-subtle);
  border-radius: 6px;
  background: var(--sd-bg);
  color: var(--sd-text-primary);
  font-size: 12px;
  font-family: inherit;
  outline: none;
  transition: border-color 120ms ease;
}

.sd-search-input::placeholder {
  color: var(--sd-text-muted);
}

.sd-search-input:focus {
  border-color: var(--sd-accent);
}

.sd-search-clear {
  position: absolute;
  right: 4px;
  width: 16px;
  height: 16px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--sd-text-muted);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
}

.sd-search-clear:hover {
  background: var(--sd-bg-hover);
  color: var(--sd-text-primary);
}

/* Scrollable dense list */
.sd-list {
  flex: 1;
  overflow-y: auto;
  padding: 4px 4px 6px;
  scrollbar-width: thin;
}

.sd-group-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 8px 3px;
  font-size: 11px;
  font-weight: 500;
  color: var(--sd-text-muted);
  user-select: none;
}

.sd-group-toggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.sd-group-toggle:hover {
  color: var(--sd-text-secondary);
}

.sd-group-hide-btn {
  opacity: 0;
  padding: 1px 5px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--sd-text-muted);
  font-size: 10.5px;
  cursor: pointer;
  transition: opacity 100ms ease, background-color 100ms ease;
}

.sd-group-header:hover .sd-group-hide-btn {
  opacity: 1;
}

.sd-group-hide-btn:hover {
  background: var(--sd-bg-hover);
  color: var(--sd-text-primary);
}

/* Single-line high-density item row */
.sd-row {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  padding: 0 8px;
  border-radius: 7px;
  cursor: pointer;
  user-select: none;
  transition: background-color 70ms ease;
}

.sd-row:hover,
.sd-row[data-selected="true"] {
  background: var(--sd-bg-hover);
}

.sd-row[data-selected="true"] {
  background: var(--sd-bg-active);
}

.sd-row-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  color: var(--sd-text-secondary);
}

.sd-row-cmd {
  font-size: 12.5px;
  font-weight: 550;
  color: var(--sd-text-primary);
  white-space: nowrap;
  flex-shrink: 0;
}

.sd-row-desc {
  font-size: 12px;
  color: var(--sd-text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
  min-width: 0;
}

.sd-row-active-pill {
  font-size: 10px;
  padding: 0 5px;
  height: 16px;
  line-height: 16px;
  border-radius: 999px;
  background: var(--sd-accent-soft);
  color: var(--sd-accent);
  flex-shrink: 0;
}

.sd-row-mcp-pill {
  font-size: 10px;
  font-weight: 500;
  padding: 0 5px;
  height: 16px;
  line-height: 16px;
  border-radius: 4px;
  border: 1px solid var(--sd-border);
  background: var(--sd-bg-elevated);
  color: var(--sd-text-muted);
  flex-shrink: 0;
}

.sd-pin-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--sd-text-muted);
  cursor: pointer;
  opacity: 0;
  flex-shrink: 0;
  transition: opacity 100ms ease, color 100ms ease, background-color 100ms ease;
}

.sd-row:hover .sd-pin-btn,
.sd-row[data-selected="true"] .sd-pin-btn,
.sd-pin-btn[data-pinned="true"] {
  opacity: 1;
}

.sd-pin-btn:hover {
  background: var(--sd-bg-hover);
  color: var(--sd-text-primary);
}

.sd-pin-btn[data-pinned="true"] {
  color: var(--sd-star-active);
}

/* Cross-category fallback divider */
.sd-fallback-divider {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 8px 4px;
  margin-top: 2px;
  border-top: 1px solid var(--sd-border-subtle);
  font-size: 11px;
  color: var(--sd-text-muted);
}

.sd-empty {
  padding: 20px 12px;
  text-align: center;
  font-size: 12px;
  color: var(--sd-text-muted);
}

/* Subtle footer hints + hidden plugin restore */
.sd-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 10px;
  border-top: 1px solid var(--sd-border-subtle);
  background: var(--sd-bg-elevated);
  font-size: 11px;
  color: var(--sd-text-muted);
  flex-shrink: 0;
}

.sd-kbd-hints {
  display: flex;
  align-items: center;
  gap: 10px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sd-kbd {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10px;
  padding: 0 4px;
  border-radius: 3px;
  border: 1px solid var(--sd-border);
  background: var(--sd-bg);
  color: var(--sd-text-secondary);
}

.sd-restore-wrap {
  display: flex;
  align-items: center;
  gap: 4px;
}

.sd-restore-btn {
  padding: 1px 6px;
  border: 1px solid var(--sd-border);
  border-radius: 5px;
  background: transparent;
  color: var(--sd-text-secondary);
  font-size: 10.5px;
  cursor: pointer;
}

.sd-restore-btn:hover {
  background: var(--sd-bg-hover);
  color: var(--sd-text-primary);
}

.sd-footer-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.sd-lang-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.sd-lang-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 18px;
  padding: 0 6px;
  border: 1px solid var(--sd-border);
  border-radius: 5px;
  background: var(--sd-bg);
  color: var(--sd-text-secondary);
  font-size: 10.5px;
  font-family: inherit;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 100ms ease, color 100ms ease, border-color 100ms ease;
}

.sd-lang-btn:hover {
  background: var(--sd-bg-hover);
  color: var(--sd-text-primary);
}

.sd-lang-menu {
  position: absolute;
  right: 0;
  bottom: calc(100% + 6px);
  min-width: 148px;
  padding: 4px;
  border-radius: 8px;
  border: 1px solid var(--sd-border);
  background: var(--sd-bg);
  box-shadow: var(--sd-shadow);
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.sd-lang-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 5px 8px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--sd-text-primary);
  font-size: 11.5px;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
}

.sd-lang-option:hover {
  background: var(--sd-bg-hover);
}

.sd-lang-option[data-selected="true"] {
  background: var(--sd-accent-soft);
  color: var(--sd-accent);
  font-weight: 600;
}

/* Floating Quick Pin Bar directly above composer */
.sd-quickbar {
  position: fixed;
  z-index: 2147482900;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 4px;
  border-radius: 9px;
  background: transparent;
  font-size: 12px;
  line-height: 1.2;
  pointer-events: auto;
}

.sd-quickbar-pills {
  display: flex;
  align-items: center;
  gap: 5px;
  overflow-x: auto;
  scrollbar-width: none;
  max-width: 100%;
}

.sd-quickbar-pills::-webkit-scrollbar {
  display: none;
}

.sd-quickbar-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 7px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--sd-text-secondary);
  font-size: 11.5px;
  font-weight: 500;
  font-family: inherit;
  white-space: nowrap;
  user-select: none;
  cursor: pointer;
  box-shadow: none;
  transition: background-color 100ms ease, color 100ms ease;
}

.sd-quickbar-pill:focus-visible,
.sd-quickbar-toggle:focus-visible,
.sd-quickbar-expand-btn:focus-visible {
  outline: 1.5px solid var(--sd-accent);
  outline-offset: 1px;
}

.sd-quickbar-pill:hover {
  background: var(--sd-bg-hover);
  color: var(--sd-text-primary);
}

.sd-quickbar-pill[data-active="true"] {
  background: var(--sd-accent-soft);
  color: var(--sd-accent);
}

.sd-quickbar-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 13px;
  height: 13px;
  color: var(--sd-text-secondary);
  flex-shrink: 0;
}

.sd-quickbar-pill:hover .sd-quickbar-icon {
  color: var(--sd-text-primary);
}

.sd-quickbar-pill[data-active="true"] .sd-quickbar-icon {
  color: var(--sd-accent);
}

.sd-quickbar-label {
  white-space: nowrap;
}

.sd-quickbar-toggle,
.sd-quickbar-expand-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  height: 22px;
  padding: 0 5px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--sd-text-muted);
  font-size: 11px;
  font-family: inherit;
  cursor: pointer;
  flex-shrink: 0;
  box-shadow: none;
  transition: background-color 100ms ease, color 100ms ease;
}

.sd-quickbar-toggle:hover,
.sd-quickbar-expand-btn:hover {
  background: var(--sd-bg-hover);
  color: var(--sd-text-primary);
}
`;

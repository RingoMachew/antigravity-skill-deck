import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { resolveLocale } from '@skilldeck/core';
import { loadExtensionStore } from './storage.js';
import type { ExtensionStoreData } from './types.js';

const POPUP_CSS = `
* { box-sizing: border-box; }
body {
  margin: 0;
  width: 280px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background: #ffffff;
  color: #0f172a;
}
@media (prefers-color-scheme: dark) {
  body { background: #1e293b; color: #f8fafc; }
  .btn { background: #0f172a !important; color: #e2e8f0 !important; border-color: #334155 !important; }
}
.wrap {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.title { font-size: 14px; font-weight: 600; margin: 0; }
.stats { font-size: 12px; opacity: 0.78; margin: 0; }
.btn {
  width: 100%;
  height: 32px;
  border-radius: 7px;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  color: #0f172a;
  font-size: 12.5px;
  cursor: pointer;
}
.btn-primary {
  background: #2563eb !important;
  border-color: #2563eb !important;
  color: #ffffff !important;
  font-weight: 500;
}
`;

function PopupApp() {
  const [store, setStore] = useState<ExtensionStoreData | null>(null);

  useEffect(() => {
    void loadExtensionStore().then(setStore);
  }, []);

  const locale = resolveLocale(
    store?.config.locale,
    typeof navigator !== 'undefined' ? navigator.language : 'en',
  );
  const isZh = locale.toLowerCase().startsWith('zh');

  const openOptions = () => {
    const chromeApi = (
      globalThis as unknown as {
        chrome?: { runtime?: { openOptionsPage?: () => void } };
      }
    ).chrome;
    chromeApi?.runtime?.openOptionsPage?.();
  };

  const openGemini = () => {
    window.open('https://gemini.google.com/', '_blank', 'noopener,noreferrer');
  };

  return (
    <div class="wrap">
      <style>{POPUP_CSS}</style>
      <h1 class="title">SkillDeck for Gemini Web</h1>
      <p class="stats">
        {store
          ? isZh
            ? `已加载 ${store.skills.length} 个技能模板 · 置顶 ${store.config.pinned.length} 项`
            : `${store.skills.length} skill templates · ${store.config.pinned.length} pinned`
          : '...'}
      </p>
      <button type="button" class="btn btn-primary" onClick={openOptions}>
        {isZh ? '打开技能管理页（导入 / 编辑）' : 'Open Skill Manager'}
      </button>
      <button type="button" class="btn" onClick={openGemini}>
        {isZh ? '前往 Gemini Web' : 'Open Gemini Web'}
      </button>
    </div>
  );
}

const root = document.getElementById('app');
if (root) {
  render(<PopupApp />, root);
}

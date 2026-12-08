import { render } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  extractTemplateVariables,
  resolveLocale,
  setLocaleInConfig,
  togglePinInConfig,
} from '@skilldeck/core';
import { createStarterSkills } from './starterSkills.js';
import {
  deleteSkillRecord,
  exportStoreToJson,
  loadExtensionStore,
  mergeImportedSkills,
  parseImportedMarkdownFile,
  parseStoreFromJson,
  saveExtensionStore,
  subscribeExtensionStore,
  upsertSkillRecord,
} from './storage.js';
import {
  sanitizeCommandName,
  type ExtensionStoreData,
  type PromptSkillRecord,
  type StoredSkillCategory,
} from './types.js';

const OPTIONS_CSS = `
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background: #f8fafc;
  color: #0f172a;
}
@media (prefers-color-scheme: dark) {
  body { background: #0f172a; color: #e2e8f0; }
  .card, .sidebar { background: #1e293b !important; border-color: #334155 !important; }
  input, select, textarea { background: #0f172a !important; color: #f8fafc !important; border-color: #334155 !important; }
  .skill-item:hover { background: #334155 !important; }
  .skill-item[data-selected="true"] { background: rgba(59, 130, 246, 0.2) !important; }
  .btn { background: #1e293b !important; color: #e2e8f0 !important; border-color: #334155 !important; }
  .btn:hover { background: #334155 !important; }
}
.shell {
  max-width: 1120px;
  margin: 0 auto;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 100vh;
}
.topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
}
.brand h1 { margin: 0; font-size: 18px; font-weight: 600; }
.brand span { font-size: 12px; opacity: 0.7; }
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.btn {
  height: 32px;
  padding: 0 12px;
  border-radius: 7px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #0f172a;
  font-size: 12.5px;
  cursor: pointer;
}
.btn:hover { background: #f1f5f9; }
.btn-primary {
  background: #2563eb !important;
  border-color: #2563eb !important;
  color: #ffffff !important;
  font-weight: 500;
}
.btn-danger {
  color: #dc2626 !important;
  border-color: rgba(220, 38, 38, 0.35) !important;
}
.notice {
  padding: 8px 12px;
  border-radius: 8px;
  background: rgba(37, 99, 235, 0.12);
  color: #2563eb;
  font-size: 13px;
}
.layout {
  display: grid;
  grid-template-columns: 310px 1fr;
  gap: 16px;
  flex: 1;
}
@media (max-width: 820px) {
  .layout { grid-template-columns: 1fr; }
}
.sidebar, .card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.search-row { display: flex; gap: 8px; }
input, select, textarea {
  border: 1px solid #cbd5e1;
  border-radius: 7px;
  padding: 7px 10px;
  font-size: 13px;
  font-family: inherit;
  outline: none;
}
input:focus, select:focus, textarea:focus { border-color: #2563eb; }
.skill-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow-y: auto;
  max-height: 62vh;
}
.skill-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  cursor: pointer;
  border: 1px solid transparent;
}
.skill-item:hover { background: #f1f5f9; }
.skill-item[data-selected="true"] {
  background: rgba(37, 99, 235, 0.1);
  border-color: rgba(37, 99, 235, 0.35);
}
.skill-meta { min-width: 0; }
.skill-cmd { font-size: 13px; font-weight: 600; font-family: ui-monospace, monospace; }
.skill-desc { font-size: 11.5px; opacity: 0.72; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pin-btn {
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 15px;
  opacity: 0.45;
  padding: 2px 4px;
}
.pin-btn[data-pinned="true"] { opacity: 1; color: #f59e0b; }
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.field label { font-size: 12px; font-weight: 500; opacity: 0.8; }
textarea.body-editor {
  min-height: 280px;
  resize: vertical;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  line-height: 1.5;
}
.vars-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}
.var-pill {
  padding: 2px 7px;
  border-radius: 5px;
  background: rgba(37, 99, 235, 0.12);
  color: #2563eb;
  font-family: ui-monospace, monospace;
}
.editor-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: auto;
  padding-top: 8px;
}
.settings-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
  font-size: 12.5px;
  padding-top: 6px;
  border-top: 1px solid #e2e8f0;
}
`;

function OptionsApp() {
  const [store, setStore] = useState<ExtensionStoreData | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | StoredSkillCategory>('all');
  const [notice, setNotice] = useState('');

  const [command, setCommand] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [gemUrl, setGemUrl] = useState('');
  const [category, setCategory] = useState<StoredSkillCategory>('my-skills');
  const [body, setBody] = useState('');

  const mdInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void loadExtensionStore().then((data) => {
      setStore(data);
      if (data.skills[0]) {
        selectSkill(data.skills[0]);
      }
    });
    return subscribeExtensionStore((next) => {
      setStore(next);
    });
  }, []);

  const locale = resolveLocale(
    store?.config.locale,
    typeof navigator !== 'undefined' ? navigator.language : 'en',
  );
  const isZh = locale.toLowerCase().startsWith('zh');

  const selectSkill = (skill: PromptSkillRecord) => {
    setSelectedId(skill.id);
    setCommand(skill.command);
    setName(skill.name);
    setDescription(skill.description);
    setGemUrl(skill.gemUrl ?? '');
    setCategory(skill.category);
    setBody(skill.body);
  };

  const handleNewSkill = () => {
    const id = `custom:${Date.now()}`;
    setSelectedId(id);
    setCommand('');
    setName('');
    setDescription('');
    setGemUrl('');
    setCategory('my-skills');
    setBody('{{input}}');
  };

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  const filteredSkills = useMemo(() => {
    if (!store) return [];
    const q = search.trim().toLowerCase();
    return store.skills.filter((s) => {
      if (catFilter !== 'all' && s.category !== catFilter) return false;
      if (!q) return true;
      return (
        s.command.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q)
      );
    });
  }, [store, search, catFilter]);

  const detectedVars = useMemo(() => extractTemplateVariables(body), [body]);
  const hasInputSlot = /\{\{\s*input\s*\}\}/i.test(body);

  const handleSave = async () => {
    if (!body.trim() && !gemUrl.trim()) {
      showNotice(
        isZh
          ? '正文或 Gem 链接至少填写一项'
          : 'Provide either a template body or a Gem URL',
      );
      return;
    }
    const cleanCmd = sanitizeCommandName(command || name || 'custom-skill');
    const cleanGemUrl = gemUrl.trim() || undefined;
    const record: PromptSkillRecord = {
      id: selectedId ?? `custom:${Date.now()}`,
      command: cleanCmd,
      name: name.trim() || cleanCmd,
      description: description.trim(),
      body: body.trim(),
      ...(cleanGemUrl ? { gemUrl: cleanGemUrl } : {}),
      category,
      sourceLabel: cleanGemUrl ? 'Gemini Gems' : 'Custom',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const next = await upsertSkillRecord(record);
    setStore(next);
    setSelectedId(record.id);
    setCommand(record.command);
    showNotice(isZh ? `已保存 /${record.command}` : `Saved /${record.command}`);
  };

  const handleDelete = async () => {
    if (!selectedId) return;
    const next = await deleteSkillRecord(selectedId);
    setStore(next);
    if (next.skills[0]) {
      selectSkill(next.skills[0]);
    } else {
      handleNewSkill();
    }
    showNotice(isZh ? '已删除技能' : 'Skill deleted');
  };

  const handleImportMarkdownFiles = async (files: FileList | null) => {
    if (!files || !store) return;
    const parsed: PromptSkillRecord[] = [];
    for (const file of Array.from(files)) {
      if (!file.name.toLowerCase().endsWith('.md')) continue;
      const text = await file.text();
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      const record = parseImportedMarkdownFile(rel, text, 'my-skills');
      if (record) parsed.push(record);
    }
    if (parsed.length === 0) {
      showNotice(isZh ? '未找到有效的 Markdown / SKILL.md 文件' : 'No valid Markdown / SKILL.md files found');
      return;
    }
    const merged = mergeImportedSkills(store.skills, parsed);
    const next = await saveExtensionStore({ ...store, skills: merged.skills });
    setStore(next);
    if (parsed[0]) selectSkill(parsed[0]);
    showNotice(
      isZh
        ? `导入完成：新增 ${merged.added} 项，更新 ${merged.updated} 项`
        : `Imported: ${merged.added} added, ${merged.updated} updated`,
    );
  };

  const handleExportJson = () => {
    if (!store) return;
    const blob = new Blob([exportStoreToJson(store)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `skilldeck-gemini-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    try {
      const parsed = parseStoreFromJson(await file.text());
      const next = await saveExtensionStore(parsed);
      setStore(next);
      if (next.skills[0]) selectSkill(next.skills[0]);
      showNotice(isZh ? `已恢复 ${next.skills.length} 条技能` : `Restored ${next.skills.length} skills`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Import failed');
    }
  };

  const handleResetStarters = async () => {
    if (!store) return;
    const merged = mergeImportedSkills(store.skills, createStarterSkills());
    const next = await saveExtensionStore({ ...store, skills: merged.skills });
    setStore(next);
    showNotice(isZh ? '已补充/恢复精选示例模板' : 'Starter templates restored');
  };

  if (!store) {
    return null;
  }

  const pinnedSet = new Set(store.config.pinned.map((p) => p.toLowerCase()));

  return (
    <div class="shell">
      <style>{OPTIONS_CSS}</style>

      <header class="topbar">
        <div class="brand">
          <h1>SkillDeck for Gemini Web</h1>
          <span>{isZh ? `共 ${store.skills.length} 个技能模板` : `${store.skills.length} skill templates`}</span>
        </div>

        <div class="toolbar">
          <button type="button" class="btn btn-primary" onClick={handleNewSkill}>
            {isZh ? '+ 新建技能' : '+ New Skill'}
          </button>
          <button type="button" class="btn" onClick={() => mdInputRef.current?.click()}>
            {isZh ? '导入 SKILL.md' : 'Import SKILL.md'}
          </button>
          <button type="button" class="btn" onClick={() => folderInputRef.current?.click()}>
            {isZh ? '导入文件夹' : 'Import Folder'}
          </button>
          <button type="button" class="btn" onClick={handleExportJson}>
            {isZh ? '导出 JSON' : 'Export JSON'}
          </button>
          <button type="button" class="btn" onClick={() => jsonInputRef.current?.click()}>
            {isZh ? '导入 JSON' : 'Import JSON'}
          </button>
          <button type="button" class="btn" onClick={handleResetStarters}>
            {isZh ? '恢复示例' : 'Starters'}
          </button>
          <button
            type="button"
            class="btn"
            onClick={async () => {
              const nextCfg = setLocaleInConfig(store.config, isZh ? 'en' : 'zh-CN');
              setStore(await saveExtensionStore({ ...store, config: nextCfg }));
            }}
          >
            {isZh ? 'EN' : '中文'}
          </button>
        </div>

        <input
          ref={mdInputRef}
          type="file"
          accept=".md,text/markdown"
          multiple
          hidden
          onChange={(e) => {
            void handleImportMarkdownFiles((e.currentTarget as HTMLInputElement).files);
            (e.currentTarget as HTMLInputElement).value = '';
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          // @ts-expect-error webkitdirectory is supported in Chromium
          webkitdirectory=""
          multiple
          hidden
          onChange={(e) => {
            void handleImportMarkdownFiles((e.currentTarget as HTMLInputElement).files);
            (e.currentTarget as HTMLInputElement).value = '';
          }}
        />
        <input
          ref={jsonInputRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            void handleImportJson((e.currentTarget as HTMLInputElement).files);
            (e.currentTarget as HTMLInputElement).value = '';
          }}
        />
      </header>

      {notice && <div class="notice">{notice}</div>}

      <main class="layout">
        <aside class="sidebar">
          <div class="search-row">
            <input
              type="text"
              style="flex: 1"
              value={search}
              placeholder={isZh ? '搜索技能...' : 'Search skills...'}
              onInput={(e) => setSearch((e.currentTarget as HTMLInputElement).value)}
            />
            <select
              value={catFilter}
              onChange={(e) =>
                setCatFilter((e.currentTarget as HTMLSelectElement).value as 'all' | StoredSkillCategory)
              }
            >
              <option value="all">{isZh ? '全部' : 'All'}</option>
              <option value="my-skills">{isZh ? '我的技能' : 'My Skills'}</option>
              <option value="builtin">{isZh ? '内置' : 'Built-in'}</option>
              <option value="plugins">{isZh ? '插件' : 'Plugins'}</option>
            </select>
          </div>

          <div class="skill-list">
            {filteredSkills.map((skill) => {
              const pinned = pinnedSet.has(skill.command.toLowerCase());
              return (
                <div
                  key={skill.id}
                  class="skill-item"
                  data-selected={selectedId === skill.id ? 'true' : 'false'}
                  onClick={() => selectSkill(skill)}
                >
                  <div class="skill-meta">
                    <div class="skill-cmd">/{skill.command}</div>
                    <div class="skill-desc">{skill.description || skill.name}</div>
                  </div>
                  <button
                    type="button"
                    class="pin-btn"
                    data-pinned={pinned ? 'true' : 'false'}
                    title={isZh ? '置顶到快捷栏' : 'Pin to Quick Bar'}
                    onClick={async (e) => {
                      e.stopPropagation();
                      const nextCfg = togglePinInConfig(store.config, skill.command);
                      setStore(await saveExtensionStore({ ...store, config: nextCfg }));
                    }}
                  >
                    ★
                  </button>
                </div>
              );
            })}
          </div>
        </aside>

        <section class="card">
          <div class="form-grid">
            <div class="field">
              <label>{isZh ? '触发命令（不含 /）' : 'Slash Command (without /)'}</label>
              <input
                type="text"
                value={command}
                placeholder="code-review"
                onInput={(e) => setCommand((e.currentTarget as HTMLInputElement).value)}
              />
            </div>
            <div class="field">
              <label>{isZh ? '分类' : 'Category'}</label>
              <select
                value={category}
                onChange={(e) =>
                  setCategory((e.currentTarget as HTMLSelectElement).value as StoredSkillCategory)
                }
              >
                <option value="my-skills">{isZh ? '我的技能' : 'My Skills'}</option>
                <option value="builtin">{isZh ? '内置模板' : 'Built-in'}</option>
                <option value="plugins">{isZh ? '插件 / 导入' : 'Plugins'}</option>
              </select>
            </div>
          </div>

          <div class="form-grid">
            <div class="field">
              <label>{isZh ? '显示名称' : 'Display Name'}</label>
              <input
                type="text"
                value={name}
                placeholder={isZh ? '例如：代码审查' : 'e.g. Senior Code Review'}
                onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)}
              />
            </div>
            <div class="field">
              <label>{isZh ? '一句话简介' : 'Short Description'}</label>
              <input
                type="text"
                value={description}
                placeholder={isZh ? '在列表中展示的说明' : 'Shown in the popup list'}
                onInput={(e) => setDescription((e.currentTarget as HTMLInputElement).value)}
              />
            </div>
          </div>

          <div class="field">
            <label>
              {isZh
                ? '关联 Gem 链接（可选，由侧边栏 /gems 自动同步；点击将直接打开对应 Gem）'
                : 'Linked Gemini Gem URL (optional; auto-synced from sidebar /gems)'}
            </label>
            <input
              type="text"
              value={gemUrl}
              placeholder="https://gemini.google.com/gem/..."
              onInput={(e) => setGemUrl((e.currentTarget as HTMLInputElement).value)}
            />
          </div>

          <div class="field">
            <label>
              {isZh
                ? '指令正文（支持 {{input}} 包裹当前输入，以及任意 {{变量名}} 弹窗填参）'
                : 'Prompt / Skill Body (supports {{input}} and custom {{variable}} placeholders)'}
            </label>
            <textarea
              class="body-editor"
              value={body}
              onInput={(e) => setBody((e.currentTarget as HTMLTextAreaElement).value)}
            />
          </div>

          <div class="vars-row">
            <span>{isZh ? '检测到的占位符：' : 'Detected placeholders:'}</span>
            {hasInputSlot && <span class="var-pill">{'{{input}}'}</span>}
            {detectedVars.map((v) => (
              <span key={v} class="var-pill">{`{{${v}}}`}</span>
            ))}
            {!hasInputSlot && detectedVars.length === 0 && (
              <span style="opacity: 0.6">
                {isZh ? '无（插入时将自动拼接在已有输入之前）' : 'None (prepends above existing input)'}
              </span>
            )}
          </div>

          <div class="settings-bar">
            <label style="display: inline-flex; align-items: center; gap: 6px">
              <span>{isZh ? '快捷栏最多展示条数：' : 'Quick Pin Bar max items:'}</span>
              <input
                type="number"
                min={1}
                max={12}
                style="width: 64px"
                value={store.config.quickBarMaxItems}
                onChange={async (e) => {
                  const raw = Number((e.currentTarget as HTMLInputElement).value);
                  const val = Number.isFinite(raw) ? Math.min(12, Math.max(1, Math.round(raw))) : 6;
                  setStore(
                    await saveExtensionStore({
                      ...store,
                      config: { ...store.config, quickBarMaxItems: val },
                    }),
                  );
                }}
              />
            </label>
          </div>

          <div class="editor-footer">
            <button type="button" class="btn btn-danger" onClick={handleDelete}>
              {isZh ? '删除当前技能' : 'Delete Skill'}
            </button>
            <button type="button" class="btn btn-primary" onClick={handleSave}>
              {isZh ? '保存更改' : 'Save Changes'}
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}

const root = document.getElementById('app');
if (root) {
  render(<OptionsApp />, root);
}

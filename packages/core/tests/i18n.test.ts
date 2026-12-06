import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createTranslator,
  DEFAULT_CONFIG,
  enLocale,
  listLocales,
  loadExternalLocales,
  normalizeConfig,
  registerLocale,
  resolveLocale,
  setLocaleInConfig,
  unregisterCustomLocales,
  zhCNLocale,
} from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  unregisterCustomLocales();
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('core i18n engine', () => {
  it('maintains 100% key symmetry between zh-CN and en dictionaries', () => {
    const zhKeys = Object.keys(zhCNLocale.messages).sort();
    const enKeys = Object.keys(enLocale.messages).sort();
    expect(zhKeys).toEqual(enKeys);
  });

  it('interpolates {param} placeholders and handles BCP-47 resolution', () => {
    expect(resolveLocale('auto', 'zh_TW.UTF-8')).toBe('zh-CN');
    expect(resolveLocale('auto', 'en-US')).toBe('en');
    expect(resolveLocale('auto', 'fr-FR')).toBe('en');
    expect(resolveLocale('en', 'zh-CN')).toBe('en');

    const tZh = createTranslator('zh-CN');
    expect(tZh('ui.trigger.tooltipActive', { count: 3 })).toContain('3');

    const tEn = createTranslator('en');
    expect(tEn('tab.mySkills')).toBe('My Skills');
    expect(tEn('ui.popup.emptySearch', { query: 'foo' })).toBe('No skills matching "foo"');
  });

  it('supports registerLocale with partial messages and falls back to en', () => {
    registerLocale({
      meta: {
        code: 'ja',
        nativeName: '日本語',
        shortLabel: 'JA',
        fallback: 'en',
      },
      messages: {
        'tab.mySkills': 'マイスキル',
      },
    });

    expect(listLocales().map((l) => l.code)).toContain('ja');
    expect(resolveLocale('auto', 'ja-JP')).toBe('ja');

    const tJa = createTranslator('ja');
    expect(tJa('tab.mySkills')).toBe('マイスキル');
    // Unprovided key falls back cleanly to en
    expect(tJa('tab.builtin')).toBe('Built-in');
  });

  it('enforces security boundaries in loadExternalLocales (size limit, invalid code, prototype pollution)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skilldeck-locales-'));
    tempDirs.push(dir);

    // 1. Valid custom locale with prototype-pollution attempt & unknown key
    fs.writeFileSync(
      path.join(dir, 'ja.json'),
      JSON.stringify({
        meta: { code: 'ja', nativeName: '日本語', shortLabel: 'JA', fallback: 'en' },
        messages: {
          'tab.mySkills': 'マイスキル',
          '__proto__': { polluted: true },
          'constructor': 'bad',
          'unknown.key': 'ignored',
        },
      }),
      'utf8',
    );

    // 2. Oversized (> 64KB) file must be skipped
    fs.writeFileSync(
      path.join(dir, 'huge.json'),
      JSON.stringify({
        meta: { code: 'ko', nativeName: '한국어', shortLabel: 'KO' },
        messages: { 'tab.mySkills': 'x'.repeat(70 * 1024) },
      }),
      'utf8',
    );

    // 3. Invalid BCP-47 code ("auto" or path traversal) must be skipped
    fs.writeFileSync(
      path.join(dir, 'bad.json'),
      JSON.stringify({
        meta: { code: '../evil', nativeName: 'Evil', shortLabel: 'EV' },
        messages: { 'tab.mySkills': 'evil' },
      }),
      'utf8',
    );

    const packs = loadExternalLocales(dir);
    expect(packs).toHaveLength(1);
    expect(packs[0]?.meta.code).toBe('ja');
    expect(packs[0]?.messages['tab.mySkills']).toBe('マイスキル');
    expect(Object.hasOwn(packs[0]!.messages, 'unknown.key')).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('normalizes and persists locale in SkillDeckConfig safely', () => {
    expect(normalizeConfig({}).locale).toBe('auto');
    expect(normalizeConfig({ locale: 'invalid locale!' }).locale).toBe('auto');
    expect(normalizeConfig({ locale: 'zh_cn' }).locale).toBe('zh-CN');

    const updated = setLocaleInConfig(DEFAULT_CONFIG, 'en');
    expect(updated.locale).toBe('en');
  });
});

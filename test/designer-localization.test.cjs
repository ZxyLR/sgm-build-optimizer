const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ATOMIC_DIAMOND_PARTS } = require('../src/native-card.js');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const window = {};
for (const file of ['data/i18n/es.js', 'src/gallery-i18n.js', 'src/layer-i18n.js', 'src/designer-i18n.js']) {
  vm.runInNewContext(read(file), { window });
}
const languages = ['zh', 'en', 'es', 'pt-br', 'ja', 'ko', 'fr', 'de', 'ru'];
window.SGM_LOCALES = {
  game(lang) {
    if (lang === 'es') return window.SGM_ES_DATA;
    if (!['zh', 'en'].includes(lang)) return require('../data/locales/' + lang + '.json').game;
  },
};

test('designer: all shipped controls, notices and layer names have nine-language copy', () => {
  const html = read('designer.html').split('<body')[1].split('<script')[0];
  const keys = new Set(['隐藏 {0}', '显示 {0}', '攻', '血', '翻回正面', '浅色模式']);
  for (const [, value] of html.matchAll(/>([^<>]+)</g)) {
    const label = value.trim().replaceAll('&amp;', '&');
    if (/\p{Script=Han}/u.test(label) && !/^(中文|[攻血] [\d,–]+)$/.test(label)) keys.add(label);
  }
  for (const [, label] of html.matchAll(/(?:aria-label|placeholder|data-tip)="([^"]+)"/g)) {
    if (/\p{Script=Han}/u.test(label)) keys.add(label);
  }
  for (const [, label] of read('src/designer.js').matchAll(/(?:\b(?:t|setNotice)\(|label: |(?:noticeKey|studio.error) = )'([^']+)'/g)) {
    if (/\p{Script=Han}/u.test(label)) keys.add(label);
  }
  for (const { label, group } of ATOMIC_DIAMOND_PARTS) {
    keys.add(label);
    keys.add(group);
  }
  const dictionaries = [window.SGM_DESIGNER_I18N, window.SGM_GALLERY_I18N, window.SGM_LAYER_I18N];
  for (const lang of languages) {
    for (const key of keys) {
      const matches = dictionaries.map(table => table.text(key, lang)).filter(Boolean);
      assert.equal(matches.length, 1, lang + ': missing or duplicate ' + key);
      if (key.includes('{0}')) assert.match(matches[0], /\{0\}/, lang + ': placeholder in ' + key);
    }
  }
});

test('designer: tier names and element tooltips are keyed to the official game catalog', () => {
  const { text } = window.SGM_GALLERY_I18N;
  const codes = { wind: 'a', dark: 'd', fire: 'f', light: 'l', neutral: 'n', water: 'w' };
  for (const lang of languages.slice(2)) {
    const { tiers, elements } = window.SGM_LOCALES.game(lang);
    for (const [index, label] of ['铜卡', '银卡', '金卡', '钻卡'].entries()) {
      assert.equal(text(label, lang), tiers[index], lang + ': ' + label);
    }
    for (const [, id, label] of read('designer.html').matchAll(/data-elem="([^"]+)" data-tip="([^"]+)"/g)) {
      assert.equal(text(label, lang), elements[codes[id]], lang + ': ' + label);
    }
  }
});

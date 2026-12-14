const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const variants = require('../data/variants.js');
const { effects } = require('../data/modifiers.json');
const { localeHashes } = require('../data/game-localization-audit.json');

test('each modifier owner resolves to the same audited variant ID in every locale', () => {
  // The modifier catalog stores compact owner labels, not a second copy of
  // the roster. Resolve its bilingual references once, then compare by ID.
  const byName = new Map(variants.map(v => [v.en, v]));
  assert.equal(byName.size, variants.length, 'ambiguous English owner names');
  const owners = new Map(effects.map(effect => [effect.id, effect.users.map(user => {
    const variant = byName.get(user.en);
    assert.ok(variant, `${effect.id}: unknown owner ${user.en}`);
    assert.equal(user.zh, variant.cn, `${effect.id}: owner ${variant.id} in zh`);
    return variant.id;
  })]));

  const ctx = vm.createContext({ window: {} });
  for (const file of ['es.js', 'modifiers-es.js']) {
    const source = fs.readFileSync(path.join(__dirname, '../data/i18n', file), 'utf8');
    vm.runInContext(source, ctx);
  }
  for (const lang of Object.keys(localeHashes)) {
    if (lang === 'zh' || lang === 'en') continue;
    const { modifiers, game } = lang === 'es'
      ? { modifiers: ctx.window.SGM_MODIFIERS_ES, game: ctx.window.SGM_ES_DATA }
      : require(`../data/locales/${lang}.json`);
    for (const [effectId, ids] of owners) {
      const expected = ids.map(id => game.variants[id]);
      assert.deepEqual(Array.from(modifiers[effectId].users), expected, `${lang}: ${effectId} owner labels`);
    }
  }
});

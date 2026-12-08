const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const data = require('../data/raid-bosses.json');
const root = path.join(__dirname, '..');

test('raid boss codex contains the three current bosses with complete Chinese, English and Spanish records', () => {
  assert.equal(data.bosses.length, 3);
  assert.deepEqual(data.bosses.map((b) => b.id), ['crittyKitty', 'elizaRaidBoss', 'goku']);
  for (const boss of data.bosses) {
    assert.equal(boss.atk, 600);
    assert.equal(boss.hp, 13021);
    assert.ok(boss.name.zh && boss.name.en && boss.name.es);
    assert.ok(boss.title.zh && boss.title.en && boss.title.es);
    assert.ok(boss.character.zh && boss.character.en && boss.character.es);
    assert.ok(boss.element.zh && boss.element.en && boss.element.es);
    assert.ok(boss.tier.zh && boss.tier.en && boss.tier.es);
    assert.ok(boss.summary.zh && boss.summary.en && boss.summary.es);
    assert.equal(boss.abilities.zh.length, 5);
    assert.equal(boss.abilities.en.length, 5);
    assert.equal(boss.abilities.es.length, 5);
    assert.ok(fs.existsSync(path.join(root, boss.portrait)), `missing portrait: ${boss.portrait}`);
    for (const text of [...boss.abilities.zh, ...boss.abilities.en, ...boss.abilities.es]) {
      assert.ok(text.length > 10);
      assert.equal(/\{\d+(?::0%)?\}/.test(text), false, `unresolved placeholder: ${text}`);
    }
  }
});

test('raid boss names use the official localized labels', () => {
  const byId = Object.fromEntries(data.bosses.map((b) => [b.id, b]));
  assert.equal(byId.crittyKitty.name.zh, '暴击喵');
  assert.equal(byId.crittyKitty.name.en, 'Critty Kitty');
  assert.equal(byId.elizaRaidBoss.name.zh, '末日陈述者');
  assert.equal(byId.elizaRaidBoss.name.en, 'Doomsayer');
  assert.equal(byId.goku.name.zh, '不朽者战士');
  assert.equal(byId.goku.name.en, 'Undying Warrior');
});

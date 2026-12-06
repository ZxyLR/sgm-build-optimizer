const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const { createDefaultLoadout } = require('../src/default-loadout.js');
const moves = require('../data/moves.json');
const guides = require('../data/guides.json');

const root = path.join(__dirname, '..');
const variantSource = fs.readFileSync(path.join(root, 'data/variants.js'), 'utf8');
const variants = JSON.parse(variantSource.slice(variantSource.indexOf('['), variantSource.lastIndexOf(']') + 1));

const ELEMENT_SUFFIX = { wind: 'a', dark: 'd', fire: 'f', light: 'l', neutral: 'n', water: 'w' };

test('every playable variant gets five distinct, valid skills and an element-matched guest', () => {
  for (const variant of variants) {
    const loadout = createDefaultLoadout(variant, moves, guides.movesetsByVariant[variant.id] || []);
    assert.equal(loadout.slots.length, 5, `${variant.id}: slot count`);
    assert.ok(loadout.slots.every(Boolean), `${variant.id}: empty slot`);
    assert.equal(new Set(loadout.slots).size, 5, `${variant.id}: duplicate move`);
    assert.ok(loadout.slots.every(id => moves[id]?.ch === variant.ch), `${variant.id}: foreign move`);
    assert.ok(loadout.slots.filter(id => moves[id].type === 'BB3').length <= 1, `${variant.id}: multiple BB3`);
    assert.ok(loadout.guest && moves[loadout.guest]?.type === 'GUEST', `${variant.id}: missing guest`);

    const suffix = ELEMENT_SUFFIX[variant.element];
    if (suffix) {
      assert.ok(loadout.guest.endsWith(`_${suffix}1`), `${variant.id}: guest element mismatch (${loadout.guest})`);
    }
  }
});

test('curated guide order is preserved when it is valid', () => {
  const variant = variants.find(item => item.id === 'unholy');
  const sets = guides.movesetsByVariant.unholy;
  const loadout = createDefaultLoadout(variant, moves, sets);
  assert.deepEqual(loadout.slots, ['bd_death_pendulum', 'bd_empower', 'bd_stage_hazard', 'bd_onslaught', 'bd_last_call']);
  assert.equal(loadout.guest, 'bdrain_gphantasm_d1');
});

test('characters without guide data still receive a complete default loadout', () => {
  for (const ch of ['be', 'ma', 'mf']) {
    const variant = variants.find(item => item.ch === ch);
    const loadout = createDefaultLoadout(variant, moves, []);
    assert.equal(loadout.slots.filter(Boolean).length, 5, ch);
    assert.ok(loadout.guest, ch);
  }
});

const assert = require('node:assert/strict');
const { test } = require('node:test');
const engine = require('../src/solver.js');
const { panelStats, exportLoadout } = require('../src/card-model.js')(engine);

const options = {
  objective: 'attack', mode: 'fixed', tree: true, noCritTree: false,
  baseAtk: 10_004, baseHp: 88_052, enemyDef: 50, crTarget: 100, pierceTarget: 50,
};
const variant = { id: 'variant', ch: 'rf' };
const moves = {
  selected: { ch: 'rf', type: 'BB3', pts: 9 },
  otherBB3: { ch: 'rf', type: 'BB3', pts: 8 },
  one: { ch: 'rf', type: 'BB1', pts: 3 },
  two: { ch: 'rf', type: 'BB2', pts: 4 },
  special: { ch: 'rf', type: 'SM', pts: 2 },
  stranger: { ch: 'bd', type: 'SM', pts: 1 },
  guest: { ch: 'an', type: 'GUEST', pts: 0 },
  expensive: { ch: 'rf', type: 'BB2', pts: 45 },
};
const guides = {
  variant: [{ slotOrder: ['one', 'otherBB3', 'selected', 'stranger', 'expensive'], alternatives: { 1: ['special'] } }],
  otherVariant: [{ core: ['two'], flex: [] }],
};

test('card panel reports full critical stats with separate gear contributions', () => {
  const rows = [[7, 4, 3], [5, 5, 4], [6, 5, 3], [3, 3, 8], [4, 2, 8]]
    .map(pts => ({ pts, locks: [null, null, null] }));
  const result = engine.solve(rows, { pts: [8, 8, 3] }, options);
  const card = panelStats(result, options);
  const byName = Object.fromEntries(card.rows.flat().map(row => [row.label, row]));
  assert.deepEqual(byName['暴击率'], { label: '暴击率', value: 98, gear: 78 });
  assert.deepEqual(byName['暴击伤害'], { label: '暴击伤害', value: 110, gear: 75 });
  assert.deepEqual(byName['防御'], { label: '防御', value: 15, gear: 0 });
  assert.deepEqual(byName['特别招式冷却时间'], { label: '特别招式冷却时间', value: 0, gear: 0 });
  assert.equal(byName['元素减效值'].value, null);
});

test('defense panel uses capped totals and retains a locked attack roll', () => {
  const defense = { ...options, objective: 'defense', defTarget: 50 };
  const result = engine.solve([{ pts: [3, 15, 0], locks: [0, 10, 9] }], null, defense);
  const card = panelStats(result, defense);
  assert.deepEqual(card.rows[0][1], { label: '防御', value: 50, gear: 48 });
  assert.equal(card.headline[0].gear, 1501);
  assert.equal(card.headline[1].value, Math.round(result.finalHp));
});

test('export keeps explicit empty slots and the selected guest by default', () => {
  const group = { slots: ['selected', null, 'one', null, null], guest: 'guest' };
  const current = exportLoadout(variant, group, moves, guides);
  assert.deepEqual(current.slots, group.slots);
  assert.equal(current.guest, 'guest');
  assert.equal(current.points, 12);
  assert.equal(current.filled, 0);
});

test('opt-in recommendations honor BB3, equipment points, and existing slot positions', () => {
  const group = { slots: ['selected', null, null, null, 'one'], guest: null };
  const filled = exportLoadout(variant, group, moves, guides, true);
  assert.deepEqual(filled.slots, ['selected', 'special', 'two', null, 'one']);
  assert.equal(filled.bb3, 1);
  assert.equal(filled.points, 18);
  assert.equal(filled.guest, null);
  assert.deepEqual(group.slots, ['selected', null, null, null, 'one']);
  const manuallyOverLimit = exportLoadout(variant, { slots: ['selected', 'otherBB3'] }, moves, guides, true);
  assert.equal(manuallyOverLimit.bb3, 2);
  assert.deepEqual(manuallyOverLimit.slots.slice(0, 2), ['selected', 'otherBB3']);
});

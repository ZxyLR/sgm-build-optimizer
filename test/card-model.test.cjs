const assert = require('node:assert/strict');
const { test } = require('node:test');
const engine = require('../src/solver.js');
const { panelStats, skillAllocation, exportLoadout } = require('../src/card-model.js')(engine);

const options = {
  objective: 'attack', mode: 'fixed', tree: true, noCritTree: false,
  baseAtk: 10_004, baseHp: 88_052, enemyDef: 50, crTarget: 100, pierceTarget: 50,
};
const variant = { id: 'variant', ch: 'rf' };
const moves = {
  selected: { ch: 'rf', type: 'BB3' },
  otherBB3: { ch: 'rf', type: 'BB3' },
  one: { ch: 'rf', type: 'BB1' },
  two: { ch: 'rf', type: 'BB2' },
  special: { ch: 'rf', type: 'SM' },
  stranger: { ch: 'bd', type: 'SM' },
  guest: { ch: 'an', type: 'GUEST' },
  expensive: { ch: 'rf', type: 'BB2' },
};
const guides = {
  variant: [{ slotOrder: ['one', 'otherBB3', 'selected', 'stranger', 'expensive'], alternatives: { 1: ['special'] } }],
  otherVariant: [{ core: ['two'], flex: [] }],
};

test('card panel reports totals and the standard elemental, tag and block values', () => {
  const rows = [[7, 4, 3], [5, 5, 4], [6, 5, 3], [3, 3, 8], [4, 2, 8]]
    .map(pts => ({ pts, locks: [null, null, null] }));
  const result = engine.solve(rows, { pts: [8, 8, 3] }, options);
  const card = panelStats(result, options);
  const byName = Object.fromEntries(card.rows.flat().map(row => [row.label, row]));
  assert.deepEqual(byName['暴击率'], { label: '暴击率', value: 100 });
  assert.deepEqual(byName['暴击伤害'], { label: '暴击伤害', value: 110 });
  assert.deepEqual(byName['防御'], { label: '防御', value: 15 });
  assert.equal(byName['特别招式冷却时间'].value, -15);
  assert.equal(byName['元素增益值'].value, 20);
  assert.equal(byName['元素减益值'].value, -20);
  assert.equal(byName['换人冷却时间'].value, -15);
  assert.equal(byName['格挡效率+'].value, 0);
});

test('no-crit card panel keeps the full-tree cooldown bases and only drops ATK/CR/CD', () => {
  const card = panelStats({ plan: [], guest: null }, { ...options, noCritTree: true });
  const byName = Object.fromEntries(card.rows.flat().map(row => [row.label, row]));
  assert.equal(byName['暴击率'].value, 5);
  assert.equal(byName['暴击伤害'].value, 20);
  assert.equal(byName['特别招式冷却时间'].value, -15);
  assert.equal(byName['换人冷却时间'].value, -15);
  assert.equal(card.meta.tagBase, -15);
});

test('tag cooldown rolls appear as negative cooldown in the export panel', () => {
  const result = { plan: [[[13, 2]]], guest: null };
  const card = panelStats(result, options);
  const byName = Object.fromEntries(card.rows.flat().map(row => [row.label, row]));
  assert.equal(byName['换人冷却时间'].value, -24);
  const statNames = ['攻击', '穿透', '暴伤', '暴击率', '元素增益', '特招冷却', '充条率', '准度', '其他功能', '生命', '防御', '暴击抗性', 'Debuff 抗性', '换人冷却'];
  assert.deepEqual(skillAllocation(result, statNames)[1], [{ label: '换人冷却', value: -9, points: 2 }]);
});

test('card panel caps total elemental bonus at 50%', () => {
  const result = { plan: [[[4, 47]]], guest: null };
  const card = panelStats(result, options);
  const row = card.rows.flat().find(item => item.label === '元素增益值');
  assert.deepEqual(row, { label: '元素增益值', value: 50, overflow: 114 });
});

test('card panel retains base stats and the signed overflow of every capped attribute', () => {
  const result = {
    plan: [
      [[0, 8], [9, 6], [1, 18]], [[4, 13], [3, 28], [2, 42]], [[10, 15], [7, 20], [12, 20]],
      [[5, 30], [13, 34], [6, 36]], [[11, 33]],
    ],
    guest: { arr: [[1, 1], [0, 1], [9, 1]] },
    defPct: 50, resPct: 50, accPct: 50,
    effectivePierce: 0, effectiveCR: 100, ebRawPct: 0, finalAtk: 50_000,
  };
  const card = panelStats(result, { ...options, deadeye: true, precision: true, useEB: false });
  assert.deepEqual(card.headline, [
    { label: '攻击', base: 10_004, value: 13_405 },
    { label: '血量', base: 88_052, value: 112_707 },
  ]);
  assert.deepEqual(Object.fromEntries(card.rows.flat().map(({ label, value, overflow }) => [label, [value, overflow ?? 0]])), {
    '穿透': [50, 11], '防御': [50, 13],
    '准度': [50, 13], '抗性': [50, 13],
    '元素增益值': [50, 12], '元素减益值': [-20, 0],
    '换人冷却时间': [-50, -70], '特别招式冷却时间': [-50, -58],
    '格挡效率+': [0, 0], '充条率': [100, 11],
    '暴击率': [100, 7], '暴击抗性': [100, 5], '暴击伤害': [164, 0],
  });
});

test('elemental gear adds to the panel base even when battle advantage is off', () => {
  const result = { plan: [[[4, 6]]], guest: { arr: [[4, 2]] }, ebPct: 0 };
  const card = panelStats(result, { ...options, useEB: false });
  assert.equal(card.rows[2][0].value, 47);
});

test('card tag cooldown includes the full-tree base once', () => {
  const result = { plan: [[[13, 2]]], guest: null };
  const withTree = panelStats(result, { ...options, tree: true });
  const withoutTree = panelStats(result, { ...options, tree: false });
  const row = card => card.rows.flat().find(item => item.label === '换人冷却时间').value;
  assert.equal(row(withTree), -24);
  assert.equal(row(withoutTree), -9);
  assert.equal(withTree.meta.tagBase, -15);
  assert.equal(withoutTree.meta.tagBase, 0);
});

test('allocation tables keep skill order, exact roll percentages, and enhancement points', () => {
  const statNames = ['攻击', '穿透', '暴伤', '暴击率', '元素增益', '特招冷却', '充条率', '准度', '格挡效率'];
  const result = { plan: [[[1, 6], [0, 7], [3, 1]]], guest: { arr: [[1, 3], [8, 0], [5, 2]] } };
  const [guest, first, second] = skillAllocation(result, statNames);
  assert.deepEqual(first, [
    { label: '穿透', value: 21, points: 6 },
    { label: '攻击', value: 27, points: 7 },
    { label: '暴击率', value: 6, points: 1 },
  ]);
  assert.deepEqual(guest, [
    { label: '穿透', value: 8, points: 3 },
    { label: '格挡效率', value: 2, points: 0 },
    { label: '特招冷却', value: -6, points: 2 },
  ]);
  assert.deepEqual(second, []);
  assert.equal(skillAllocation(result, statNames).length, 6);
  assert.deepEqual(skillAllocation({ plan: result.plan }, statNames)[0], []);
});

test('defense panel uses capped totals and retains a locked attack roll', () => {
  const defense = { ...options, objective: 'defense', defTarget: 50 };
  const result = engine.solve([{ pts: [3, 15, 0], locks: [0, 10, 9] }], null, defense);
  const card = panelStats(result, defense);
  assert.deepEqual(card.rows[0][1], { label: '防御', value: 50, overflow: 13 });
  assert.equal(card.headline[0].value, 11505);
  assert.equal(card.headline[1].value, Math.round(result.finalHp));
});

test('export keeps explicit empty slots and the selected guest by default', () => {
  const group = { slots: ['selected', null, 'one', null, null], guest: 'guest' };
  const current = exportLoadout(variant, group, moves, guides);
  assert.deepEqual(current.slots, group.slots);
  assert.equal(current.guest, 'guest');
  assert.equal(current.filled, 0);
});

test('opt-in recommendations honor BB3 and existing slot positions', () => {
  const group = { slots: ['selected', null, null, null, 'one'], guest: null };
  const filled = exportLoadout(variant, group, moves, guides, true);
  assert.deepEqual(filled.slots, ['selected', 'special', 'expensive', 'two', 'one']);
  assert.equal(filled.bb3, 1);
  assert.equal(filled.guest, null);
  assert.deepEqual(group.slots, ['selected', null, null, null, 'one']);
  const manuallyOverLimit = exportLoadout(variant, { slots: ['selected', 'otherBB3'] }, moves, guides, true);
  assert.equal(manuallyOverLimit.bb3, 1);
  assert.deepEqual(manuallyOverLimit.slots.slice(0, 2), ['selected', 'special']);
  const duplicateMove = exportLoadout(variant, { slots: ['one', 'one'] }, moves, guides);
  assert.deepEqual(duplicateMove.slots, ['one', null, null, null, null]);
  assert.equal(duplicateMove.bb3, 0);
});

test('special moves may repeat, while blockbusters stay unique', () => {
  const repeatedSpecial = exportLoadout(variant, { slots: ['special', 'special'] }, moves, guides);
  assert.deepEqual(repeatedSpecial.slots, ['special', 'special', null, null, null]);
  assert.equal(repeatedSpecial.bb3, 0);
  const duplicateBB3 = exportLoadout(variant, { slots: ['selected', 'otherBB3'] }, moves, guides);
  assert.deepEqual(duplicateBB3.slots, ['selected', null, null, null, null]);
  assert.equal(duplicateBB3.bb3, 1);
});


test('card panel adds the full-tree special cooldown base once', () => {
  const result = { plan: [[[5, 2]]], guest: null };
  const withTree = panelStats(result, { ...options, tree: true });
  const withoutTree = panelStats(result, { ...options, tree: false });
  const row = card => card.rows.flat().find(item => item.label === '特别招式冷却时间').value;
  assert.equal(row(withTree), -24);
  assert.equal(row(withoutTree), -9);
  assert.equal(withTree.meta.spBase, -15);
  assert.equal(withoutTree.meta.spBase, 0);
});

test('card panel uses a 50% total cap for special and tag cooldown', () => {
  const result = { plan: [[[5, 12], [13, 12]]], guest: null };
  const withTree = panelStats(result, { ...options, tree: true });
  const withoutTree = panelStats(result, { ...options, tree: false });
  const row = (card, label) => card.rows.flat().find(item => item.label === label);
  for (const [label, noTreeValue] of [['特别招式冷却时间', -39], ['换人冷却时间', -39]]) {
    assert.deepEqual([row(withTree, label).value, row(withTree, label).overflow ?? 0], [-50, -4]);
    assert.deepEqual([row(withoutTree, label).value, row(withoutTree, label).overflow ?? 0], [noTreeValue, 0]);
  }
});

test('card panel caps crit damage at 200% and reports the overflow', () => {
  const result = { plan: [[[2, 100]]], guest: null };
  const withTree = panelStats(result, options).rows.flat().find(row => row.label === '暴击伤害');
  const withoutTree = panelStats(result, { ...options, tree: false }).rows.flat().find(row => row.label === '暴击伤害');
  assert.deepEqual(withTree, { label: '暴击伤害', value: 200, overflow: 138 });
  assert.deepEqual(withoutTree, { label: '暴击伤害', value: 200, overflow: 123 });
});

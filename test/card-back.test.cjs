const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../src/default-loadout.js');
const back = require('../src/card-back.js');
const solver = require('../src/solver.js');
const moves = require('../data/moves.json');
const guides = require('../data/guides-core.json');
const variant = { id: 'unholy', ch: 'bd', element: 'dark' };

test('card back reads the active optimizer group, then the most recently saved variant build', t => {
  const storage = new Map();
  global.localStorage = { getItem: key => storage.get(key), setItem: (key, val) => storage.set(key, val) };
  t.after(() => delete global.localStorage);
  const slots = ['bd_death_pendulum', null, null, null, null];
  assert.equal(moves[slots[0]].ch, variant.ch);
  const loadout = { slots, guest: 'bdrain_gphantasm_d1' };
  const groups = { [variant.ch]: { active: 1, groups: [{slots: Array(5).fill(null)}, loadout] } };
  storage.set('sgm_loadouts_v1', JSON.stringify(groups));
  storage.set('sgm_export_watermark', 'Optimizer');
  const catalog = { moves, guides };
  const current = back.resolveBuildForVariant(variant, catalog, [variant]);
  assert.equal(current.source, 'loadout');
  assert.deepEqual(current.moves.map(row => row.moveId), slots);
  assert.deepEqual(current.moves.map(row => row.substats.length), [0, 0, 0, 0, 0]);
  const row = { cur: [0, null, 8], pts: [5, null, 4] };
  storage.set('sgm_saved_builds_v1', JSON.stringify({ unholy: [
    { name: 'Updated first entry', savedAt: 2, loadout, guestOn: false, moves: [row, row, row, row, row, row] },
    { name: 'Old last entry', savedAt: 1, loadout, guestOn: true, moves: [row] },
  ] }));
  const latest = back.resolveBuildForVariant(variant, catalog, [variant]);
  assert.match(latest.sourceLabel, /Updated first entry/);
  assert.equal(latest.watermark, 'Optimizer');
  assert.deepEqual(latest.guest, { moveId: null, substats: [] });
  assert.deepEqual(latest.moves[0].substats, [{stat: 0, pct: solver.linePercent(0, 5, false)}, null, null]);
  assert.equal(back.saveCustomBuild(variant.id, {...latest, watermark: 'Card only'}), true);
  assert.equal(back.resolveBuildForVariant(variant, catalog, [variant]).watermark, 'Card only');
  assert.deepEqual(JSON.parse(storage.get('sgm_loadouts_v1')), groups);
  assert.equal(storage.get('sgm_export_watermark'), 'Optimizer');
  assert.equal(back.clearCustomBuild(variant.id), true);
  assert.equal(back.resolveBuildForVariant(variant, catalog, [variant]).watermark, 'Optimizer');
});

test('guest affinities and direct affix totals use the real catalog codes and raw values', () => {
  assert.equal(back.guestElementKey(moves.bdrain_gphantasm_d1), 'dark');
  assert.equal(back.guestElementKey(moves.bdrain_gphantasm_l1), 'light');
  assert.equal(back.guestDisplayName(null), '未选择客串');
  const total = back.summarizeTotals({ moves: [{ substats: [{stat: 1, pct: 42}, {stat: 5, pct: 12}] }],
    guest: { substats: [{stat: 1, pct: 14}] } });
  assert.deepEqual(total.items.map(row => row.text), ['穿透 +56%', '特冷 -12%']);
});

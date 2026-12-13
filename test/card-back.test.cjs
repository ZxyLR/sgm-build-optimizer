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

test('print shows absolute green gains, the whole overview, and fixed slots without changing the cutout', async t => {
  const drawn = [], images = [];
  const noop = () => {};
  const ctx = new Proxy({
    createLinearGradient: () => ({ addColorStop: noop }),
    measureText: text => ({ width: Array.from(text).length * 8 }),
    fillText(text, x, y) { drawn.push({ text, x, y, color: this.fillStyle }); },
    drawImage(image) { images.push({ image, composite: this.globalCompositeOperation }); },
  }, { get: (object, key) => object[key] ?? noop });
  const document = global.document, Image = global.Image;
  global.document = { createElement: () => ({ getContext: () => ctx }) };
  global.Image = class { set src(url) { this.url = url; queueMicrotask(() => this.onload()); } };
  t.after(() => { global.document = document; global.Image = Image; });
  const contour = { width: 720, height: 960 };
  const build = {
    moves: [
      { moveId: 'bd_death_pendulum', substats: [{ stat: 0, pct: 12 }, null, { stat: 5, pct: 9 }] },
      {}, {}, {}, {},
    ],
    guest: { moveId: 'bdrain_gphantasm_d1', substats: [{ stat: 9, pct: 15 }, { stat: 1, pct: 6 }, null] },
    watermark: '自定义落款',
    serial: 'NO. 10 / 311',
  };
  const fake = { id: 'unholy', cn: '变种测试', ch: 'bd', chCN: '黑色大丽花', element: 'dark', dAtk: 1000, dHp: 2000 };
  const out = await back.renderCardBackCanvas({ variant: fake, build, moves, contour });
  assert.deepEqual([out.width, out.height], [720, 960]);
  const rows = drawn.filter(row => row.y >= 305 && row.y <= 413);
  for (const label of ['攻击', '生命', '穿透', '防御', '暴击率', '暴击伤害', '准度', '抗性', '元素增益', '换人冷却', '特招冷却', '充条率', '暴击抗性']) {
    assert.ok(rows.some(row => row.text === label), label);
  }
  assert.equal(rows.filter(row => row.text === '0%').length, 9);
  for (const gain of ['+120', '+300']) assert.equal(drawn.find(row => row.text === gain).color, '#7df268');
  for (const label of ['变种测试', '基础 ATK', '基础 HP', 'Guest Star', '自定义落款', 'NO. 10 / 311']) {
    assert.ok(drawn.some(row => row.text === label), label);
  }
  const guestName = back.guestDisplayName(moves.bdrain_gphantasm_d1, 'bdrain_gphantasm_d1');
  assert.ok(drawn.some(row => row.text === guestName));
  const cooldown = drawn.find(row => row.y > 446 && row.text === '−9%');
  const gap = drawn.find(row => row.y === cooldown.y && row.text === '—');
  assert.ok(gap.x < cooldown.x, 'an empty second column must not move the third affix');
  assert.ok(images.some(row => row.image.url?.endsWith(moves.bd_death_pendulum.icon)));
  assert.ok(images.some(row => row.image.url?.endsWith(moves.bdrain_gphantasm_d1.icon)));
  assert.deepEqual(images.at(-1), { image: contour, composite: 'destination-in' });
});

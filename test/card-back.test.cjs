const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../src/default-loadout.js');
const film = require('../src/card-back-film.js');
const frame = require('../src/card-back-frame.js');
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

test('backs use the exact export credit or caption in every locale, independent of saved custom text', t => {
  const { editionFor } = require('../src/card.js');
  const easterEggs = require('../data/variant-easter-eggs.json');
  const imprints = require('../data/variant-imprints.json');
  const catalog = { moves, guides, easterEggs, works: imprints.works };
  const storage = new Map();
  global.localStorage = { getItem: key => storage.get(key), setItem: (key, val) => storage.set(key, val) };
  t.after(() => delete global.localStorage);
  const customKey = 'sgm_card_back_custom_v1';
  storage.set(customKey, JSON.stringify({unholy: {
    easterEgg: '旧手填彩蛋', watermark: '保留水印', serial: 'NO. 007',
    moves: Array.from({length:5}, () => ({ substats: [] })), guest: { substats: [] },
  }}));
  const actual = back.resolveBuildForVariant(variant, catalog, [variant]);
  assert.equal(actual.easterEgg, '《生化危机系列》 · 蒂米特雷斯库夫人');
  assert.equal(actual.watermark, '保留水印');
  assert.equal(actual.serial, 'NO. 007');
  assert.equal(back.saveCustomBuild(variant.id, actual), true);
  assert.equal(JSON.parse(storage.get(customKey)).unholy.easterEgg, '旧手填彩蛋');
  for (const [id, row] of Object.entries(easterEggs.variants)) {
    const v = { id, ch: row.fighter };
    for (const lang of ['zh','en','es','ja','ko','fr','de','ru','pt-br']) {
      const expected = editionFor(v, easterEggs.variants, lang, imprints);
      const actual = back.resolveBuildForVariant(v, catalog, [v], {lang});
      assert.equal(actual.easterEgg, expected.credit || expected.caption, id + ' ' + lang);
    }
  }
});

test('guest affinities and direct affix totals use the real catalog codes and raw values', () => {
  assert.equal(back.guestElementKey(moves.bdrain_gphantasm_d1), 'dark');
  assert.equal(back.guestElementKey(moves.bdrain_gphantasm_l1), 'light');
  assert.equal(back.guestDisplayName(null), '未选择客串');
  const total = back.summarizeTotals({ moves: [{ substats: [{stat: 1, pct: 42}, {stat: 5, pct: 12}] }],
    guest: { substats: [{stat: 1, pct: 14}] } });
  assert.deepEqual(total.items.map(row => row.text), ['穿透 +56%', '特冷 -12%']);
});

test('collector print enlarges all 13 stats, not the moves that contributed them', async t => {
  const drawn = [], images = [], urls = [];
  const laminate = t.mock.method(film, 'paintBackFilm');
  const decorate = t.mock.method(frame, 'paintCollectionFrame');
  const noop = () => {};
  const ctx = new Proxy({
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    measureText: text => ({ width: Array.from(text).length * 8 }),
    fillText(text, x, y) {
      drawn.push({ text, x, y, color: this.fillStyle, size: Number(this.font.match(/([\d.]+)px/)[1]) });
    },
    drawImage(image) { images.push({ image, composite: this.globalCompositeOperation }); },
  }, { get: (object, key) => object[key] ?? noop });
  const document = global.document, Image = global.Image;
  global.document = { createElement: () => ({ getContext: () => ctx }) };
  global.Image = class { set src(url) { urls.push(url); queueMicrotask(() => this.onload()); } };
  t.after(() => { global.document = document; global.Image = Image; });
  const contour = { width: 720, height: 960 };
  const build = {
    moves: [
      { moveId: 'bd_death_pendulum', substats: [{ stat: 0, pct: 12 }, null, { stat: 5, pct: 9 }] },
      { substats: [{ stat: 13, pct: 5 }, { stat: 1, pct: 8 }] }, {}, {}, {},
    ],
    guest: { moveId: 'bdrain_gphantasm_d1', substats: [{ stat: 9, pct: 15 }, { stat: 1, pct: 6 }, null] },
    watermark: '自定义落款',
    serial: 'NO. 10 / 311',
  };
  const fake = { id: 'unholy', cn: '变种测试', ch: 'bd', chCN: '黑色大丽花', element: 'dark', dAtk: 1000, dHp: 2000 };
  const out = await back.renderCardBackCanvas({ variant: fake, build, moves, contour });
  assert.deepEqual([out.width, out.height], [720, 960]);
  assert.ok(laminate.mock.callCount() && decorate.mock.callCount(), 'PNG needs both the film and the frame');
  const expected = {
    攻击: '+12%', 生命: '+15%', 穿透: '+14%', 防御: '0%', 暴击率: '0%', 暴击伤害: '0%',
    准度: '0%', 抗性: '0%', 元素增益: '0%', 换人冷却: '−5%', 特招冷却: '−9%', 充条率: '0%', 暴击抗性: '0%',
  };
  const values = drawn.filter(item => item.text.endsWith('%'));
  assert.equal(values.length, 13, 'only aggregate percentages belong on the printed back');
  for (const [label, expectedValue] of Object.entries(expected)) {
    const key = drawn.find(item => item.text === label);
    assert.ok(key && key.size >= 22, label + ' must be larger than the old 16px legend');
    const value = values.filter(item => Math.abs(item.y - key.y) <= 2 && item.x > key.x)
      .sort((a, b) => a.x - b.x)[0];
    assert.equal(value?.text, expectedValue, label);
    assert.ok(value.size >= 24, label + ' figure too small');
    assert.ok(out.ariaLabel.includes(label + ' ' + expectedValue), label + ' missing from accessible summary');
  }
  for (const gain of ['+120', '+300']) assert.equal(drawn.find(row => row.text === gain).color, '#7df268');
  for (const label of ['变种测试', '黑色大丽花', '基础 ATK', '基础 HP', '属性总览', '自定义落款', 'NO. 10 / 311']) {
    assert.ok(drawn.some(row => row.text === label), label);
  }
  assert.ok(urls.some(url => url.endsWith('ElementalIconDark.png')));
  assert.ok(!urls.some(url => url.includes('/data/icons/')), 'do not load hidden move or guest art');
  assert.ok(!drawn.some(row => /死亡钟摆|招式槽|客串|Guest Star|配装槽位/.test(row.text)));
  assert.deepEqual(images.at(-1), { image: contour, composite: 'destination-in' });
});

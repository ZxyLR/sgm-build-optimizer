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
    攻击: '+12%', 生命: '+15%', 穿透: '+14%', 防御: '+15%', 暴击率: '+20%', 暴击伤害: '+35%',
    准度: '0%', 抗性: '0%', 元素增益: '+20%', 换人冷却: '−20%', 特招冷却: '−24%', 充条率: '0%', 暴击抗性: '0%',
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

/* ---------- v142 base panel ---------- */

const VARIANTS = require('../data/variants.js');
const realFighter = VARIANTS.find(v => v.id === 'unholy');

function stubPrint(t) {
  const drawn = [], urls = [];
  const noop = () => {};
  const ctx = new Proxy({
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    measureText: text => ({ width: Array.from(text).length * 8 }),
    fillText(text, x, y) {
      drawn.push({ text, x, y, color: this.fillStyle, size: Number(this.font.match(/([\d.]+)px/)[1]) });
    },
  }, { get: (object, key) => object[key] ?? noop });
  const document = global.document, Image = global.Image;
  global.document = { createElement: () => ({ getContext: () => ctx }) };
  global.Image = class { set src(url) { urls.push(url); queueMicrotask(() => this.onload()); } };
  t.after(() => { global.document = document; global.Image = Image; });
  return drawn;
}

function printedValue(drawn, label) {
  const key = drawn.find(item => item.text === label);
  return drawn
    .filter(item => item.text.endsWith('%') && Math.abs(item.y - key.y) <= 2 && item.x > key.x)
    .sort((a, b) => a.x - b.x)[0]?.text;
}

test('base panel stats match the native exporter across tier, level, tree and crit branch', () => {
  assert.deepEqual(back.computeBaseStats(realFighter, { targetTier: 3, level: 60, fullTree: true }), {
    atk: 10004, hp: 88052, tier: 3, level: 60, fullTree: true, noCritTree: false,
  });
  const noCrit = back.computeBaseStats(realFighter, { targetTier: 3, level: 60, fullTree: true, noCritTree: true });
  assert.deepEqual([noCrit.atk, noCrit.hp], [8937, 88052], 'no-crit keeps HP but drops ATK to 1.34x');
  const bare = back.computeBaseStats(realFighter, { targetTier: 3, level: 60, fullTree: false });
  assert.deepEqual([bare.atk, bare.hp], [6669, 58701], 'no tree uses 1.0x ATK and HP');
  const silver = back.computeBaseStats(realFighter, { targetTier: 1, level: 40, fullTree: true });
  assert.deepEqual([silver.tier, silver.level, silver.atk, silver.hp], [1, 40, 1809, 15920]);
  // Synthetic fixtures keep their pre-scaled diamond values.
  assert.deepEqual(back.computeBaseStats({ dAtk: 1000, dHp: 2000 }), {
    atk: 1000, hp: 2000, tier: 3, level: 60, fullTree: true, noCritTree: false,
  });
});

test('white-board OC stats evolve to Diamond Lv.60 identically in card-back and native-card', () => {
  const native = require('../src/native-card.js');
  const midpoints = [[72, 400], [150, 860], [316, 1808], [664, 3798]];
  for (const [tier, [atk, hp]] of midpoints.entries()) {
    const oc = { id: '', ch: 'an', tier, atk, hp, element: 'light' };
    const expected = native.computeFighterStats(oc, {
      targetTier: 3, level: 60, fullTree: true, marqueeLevel: 11, prestigeLevel: 100,
      isVariantDiamondBase: false,
    });
    const actual = back.computeBaseStats(oc, {
      targetTier: 3, level: 60, fullTree: true, isVariantDiamondBase: false,
    });
    assert.deepEqual([actual.atk, actual.hp], [expected.atk, expected.hp], `tier ${tier} must match the native exporter`);
  }
  // Evolving down divides by 1.95 with the same banker's rounding.
  const down = { id: '', ch: 'an', tier: 3, atk: 664, hp: 3798, element: 'light' };
  const downNative = native.computeFighterStats(down, {
    targetTier: 1, level: 40, fullTree: true, isVariantDiamondBase: false,
  });
  const downBack = back.computeBaseStats(down, {
    targetTier: 1, level: 40, fullTree: true, isVariantDiamondBase: false,
  });
  assert.deepEqual([downBack.atk, downBack.hp], [downNative.atk, downNative.hp]);
  // Same tier leaves the white-board base untouched before tree/level scaling.
  assert.deepEqual(back.computeBaseStats(
    { tier: 0, atk: 72, hp: 400 },
    { targetTier: 0, level: 30, fullTree: false, isVariantDiamondBase: false },
  ), { atk: 490, hp: 2720, tier: 0, level: 30, fullTree: false, noCritTree: false });
});

test('the printed ledger adds the base panel table to gear affixes only', () => {
  const rows = back.panelLedgerStats({ moves: [{ substats: [{ stat: 13, pct: 5 }, { stat: 1, pct: 8 }] }], guest: {} });
  assert.equal(rows.length, 13);
  const byId = Object.fromEntries(rows.map(row => [row.id, row]));
  assert.deepEqual([byId[10].base, byId[10].total, byId[10].neg], [15, 15, false]);
  assert.deepEqual([byId[3].base, byId[3].total], [20, 20]);
  assert.deepEqual([byId[2].base, byId[2].total], [35, 35]);
  assert.deepEqual([byId[4].base, byId[4].total], [20, 20]);
  assert.deepEqual([byId[13].base, byId[13].gear, byId[13].total, byId[13].neg], [15, 5, 20, true]);
  assert.deepEqual([byId[5].base, byId[5].gear, byId[5].total], [15, 0, 15]);
  assert.deepEqual([byId[1].gear, byId[1].total], [8, 8]);
  const untrained = Object.fromEntries(back.panelLedgerStats({}, { fullTree: false }).map(row => [row.id, row]));
  assert.deepEqual([untrained[10].total, untrained[13].total, untrained[5].total], [0, 0, 0]);
  assert.deepEqual([untrained[3].total, untrained[2].total], [5, 20], 'base crit stays without the tree');
  const noCrit = Object.fromEntries(back.panelLedgerStats({}, { fullTree: true, noCritTree: true }).map(row => [row.id, row]));
  assert.deepEqual([noCrit[3].total, noCrit[2].total], [5, 20]);
});

test('the rendered back follows the card state tree and level', async t => {
  const drawn = stubPrint(t);
  const build = { moves: [], guest: {}, watermark: 'W', serial: 'NO. 1' };
  await back.renderCardBackCanvas({
    variant: realFighter, build, cardState: { targetTier: 3, level: 60, fullTree: true, noCritTree: false },
  });
  assert.ok(drawn.some(row => row.text === '钻卡 Lv.60 满树 · 面板属性'));
  assert.ok(drawn.some(row => row.text === '10,004'));
  assert.equal(printedValue(drawn, '暴击率'), '+20%');
  assert.equal(printedValue(drawn, '暴击伤害'), '+35%');
  assert.equal(printedValue(drawn, '防御'), '+15%');
  assert.equal(printedValue(drawn, '换人冷却'), '−15%');
  assert.equal(printedValue(drawn, '特招冷却'), '−15%');
  assert.equal(printedValue(drawn, '元素增益'), '+20%');

  drawn.length = 0;
  await back.renderCardBackCanvas({
    variant: realFighter, build, cardState: { targetTier: 3, level: 60, fullTree: true, noCritTree: true },
  });
  assert.ok(drawn.some(row => row.text === '钻卡 Lv.60 无爆满树 · 面板属性'));
  assert.ok(drawn.some(row => row.text === '8,937'));
  assert.equal(printedValue(drawn, '暴击率'), '+5%');
  assert.equal(printedValue(drawn, '暴击伤害'), '+20%');

  drawn.length = 0;
  await back.renderCardBackCanvas({
    variant: realFighter, build, cardState: { targetTier: 3, level: 60, fullTree: false },
  });
  assert.ok(drawn.some(row => row.text === '钻卡 Lv.60 未点树 · 面板属性'));
  assert.ok(drawn.some(row => row.text === '6,669'));
  assert.ok(drawn.some(row => row.text === '58,701'));
  assert.equal(printedValue(drawn, '防御'), '0%');
  assert.equal(printedValue(drawn, '换人冷却'), '0%');
  assert.equal(printedValue(drawn, '特招冷却'), '0%');

  drawn.length = 0;
  await back.renderCardBackCanvas({
    variant: realFighter, build, cardState: { targetTier: 1, level: 40, fullTree: true },
  });
  assert.ok(drawn.some(row => row.text === '银卡 Lv.40 满树 · 面板属性'));
  assert.ok(drawn.some(row => row.text === '1,809'));
});

test('the build picker lists newest saved builds first, keeps a baseline and persists prefs', t => {
  const storage = new Map();
  global.localStorage = { getItem: key => storage.get(key), setItem: (key, val) => storage.set(key, val) };
  t.after(() => delete global.localStorage);
  const loadout = { slots: ['bd_death_pendulum', null, null, null, null], guest: null };
  const row = { cur: [0, null, 8], pts: [5, null, 4] };
  storage.set('sgm_saved_builds_v1', JSON.stringify({ unholy: [
    { name: 'Older', savedAt: 1, objective: 'defense', tree: false, noCrit: true, loadout, guestOn: false, moves: [row, row, row, row, row, row] },
    { name: 'Newer', savedAt: 5, loadout, guestOn: false, moves: [row, row, row, row, row, row] },
  ] }));
  const catalog = { moves, guides };
  const listed = back.listBuildsForVariant(variant, catalog, [variant]);
  assert.deepEqual(listed.options.map(option => option.name), ['Newer', 'Older', '基础面板（不叠加词条）']);
  assert.equal(listed.options[0].id, 'saved:Newer');
  assert.equal(listed.options[0].kind, 'optimizer');
  assert.equal(listed.options[0].objective, 'attack');
  assert.equal(listed.options[0].tree, true);
  assert.equal(listed.options[0].summary, '攻击 +105%');
  assert.equal(listed.selectedId, 'saved:Newer');
  assert.equal(listed.options[1].objective, 'defense');
  assert.equal(listed.options[1].tree, false);
  assert.equal(listed.options[1].noCritTree, true);
  assert.equal(listed.options[2].id, '__base__');
  assert.equal(listed.options[2].kind, 'baseline');
  assert.equal(listed.options[2].build.source, 'preset');
  assert.equal(listed.options[2].summary, '仅展示角色基础面板属性');
  assert.equal(listed.options[2].build.moves.length, 5);
  assert.ok(listed.options[2].build.moves.every(move => move.substats.length === 0));

  assert.equal(back.saveBackPrefs('unholy', { selectedBuild: '__base__', watermark: 'W', serial: 'S', backStyle: 'cyber' }), true);
  const again = back.listBuildsForVariant(variant, catalog, [variant]);
  assert.equal(again.selectedId, '__base__');
  assert.equal(again.watermark, 'W');
  assert.equal(again.serial, 'S');
  assert.equal(again.backStyle, 'cyber');
  assert.equal(JSON.parse(storage.get('sgm_card_back_custom_v1')).unholy.selectedBuild, '__base__');

  // Display preferences never require editable move slots.
  storage.delete('sgm_saved_builds_v1');
  const empty = back.listBuildsForVariant(variant, catalog, [variant]);
  assert.deepEqual(empty.options.map(option => option.id), ['__base__']);
  assert.equal(empty.selectedId, '__base__');
});

test('localized prints use the same variant ID and preserve user credits', async t => {
  const draw = stubPrint(t);
  const vm = require('node:vm');
  const fs = require('node:fs');
  const spanish = { window: {} };
  vm.runInNewContext(fs.readFileSync(require.resolve('../data/i18n/es.js'), 'utf8'), spanish);
  const source = { zh: null, en: { characters: { bd: 'Black Dahlia' } }, es: spanish.window.SGM_ES_DATA };
  for (const id of ['ja','ko','fr','de','ru','pt-br']) source[id] = require('../data/locales/' + id + '.json').game;
  const old = global.SGM_LOCALES;
  global.SGM_LOCALES = { normalize: id => id, game: id => source[id] };
  t.after(() => { global.SGM_LOCALES = old; });
  const catalog = { moves, guides, easterEggs: require('../data/variant-easter-eggs.json'), works: require('../data/variant-imprints.json').works };
  for (const lang of Object.keys(source)) {
    draw.length = 0;
    const build = back.listBuildsForVariant(realFighter, catalog, VARIANTS, { lang }).options.at(-1).build;
    build.watermark = 'Original watermark';
    build.serial = 'MY-009';
    const canvas = await back.renderCardBackCanvas({ variant: realFighter, build, lang });
    const expected = source[lang]?.variants?.unholy || (lang === 'zh' ? realFighter.cn : realFighter.en);
    const actual = draw.filter(row => row.y === 158).map(row => row.text);
    assert.deepEqual(actual, [expected], lang);
    for (const literal of [build.watermark, build.serial, build.easterEgg]) assert.ok(draw.some(row => row.text === literal), lang);
    assert.ok(canvas.ariaLabel.includes(expected), lang);
    if (lang !== 'zh') assert.ok(!draw.some(row => ['面板属性','属性总览','暴击率'].includes(row.text)), lang);
  }
});

test('the printed tribute row borrows the export card badge layers', () => {
  const layers = [{ d: 'M2 2L20 2L20 20Z', fill: '#343044' }, { d: 'M4 4L10 4Z', stroke: 'accent', sw: 1.4 }];
  const catalog = {
    moves, guides,
    easterEggs: { variants: { unholy: { status: 'documented' } } },
    icons: { unholy: layers },
  };
  assert.deepEqual(back.badgeForVariant(variant, catalog), layers);
  assert.equal(back.badgeForVariant(variant, { ...catalog, easterEggs: { variants: { unholy: { status: 'unsure' } } } }), null,
    'unverified origins stay unmarked');
  assert.equal(back.badgeForVariant(variant, { ...catalog, icons: { unholy: [{ d: '<script>', fill: '#343044' }] } }), null,
    'malformed path data never reaches the canvas');
  const build = back.resolveBuildForVariant(variant, catalog, [variant]);
  assert.deepEqual(build.badge, layers, 'the print build carries the badge');
});

test('the printed tribute line reserves room for its edition badge', () => {
  const short = back.tributeLineLayout(() => 120, 470);
  assert.equal(short.size, 18, 'short lines keep the maximum type size');
  assert.equal(short.icon, 22);
  assert.equal(short.gap, 9);
  assert.equal(short.groupWidth, 22 + 9 + 120);
  const wide = back.tributeLineLayout(size => size * 12, 200);
  assert.ok(wide.size < 18, 'wide lines shrink');
  assert.ok(wide.groupWidth <= 200, 'icon, gap and text must fit the column');
  assert.ok(wide.size >= 12, 'never smaller than the print minimum');
});

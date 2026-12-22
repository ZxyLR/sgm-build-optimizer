const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '..', 'src/result-view.js'), 'utf8');
const sandbox = { window: {} };
vm.runInNewContext(source, sandbox, { filename: 'src/result-view.js' });
const view = sandbox.window.SGM_RESULT_VIEW;

test('result bars cap displayed value and expose the overflow separately', () => {
  const html = view.renderBars([
    { k: '准度', v: 84, raw: 84, cap: 50, color: 'var(--ink3)' },
  ], value => String(Math.round(value * 10) / 10));
  assert.match(html, />50% <span class="over">\+34%<\/span>/);
  assert.match(html, /\+34%/);
  assert.match(html, /class="fill overflow"/);
  assert.doesNotMatch(html, />84%</);
});

test('utility bars use 50% accuracy and 100% cooldown/meter display caps', () => {
  const rows = view.utilityBars(
    { cooldownPct: 100, tagCooldownPct: 100, accuracyPct: 50, meterPct: 100 },
    { reqCooldown: 0, reqTagCooldown: 0, reqAccuracy: 50, reqMeter: 0 },
    { cooldownBase: 15, tagCooldownBase: 15 },
  );
  const byLabel = Object.fromEntries(rows.map(row => [row.label, row]));
  assert.equal(byLabel['准度'].cap, 50);
  assert.equal(byLabel['准度'].target, 50);
  assert.equal(byLabel['特招冷却'].cap, 100);
  assert.equal(byLabel['换人冷却'].cap, 100);
  assert.equal(byLabel['充条率'].cap, 100);
});

test('utility bars include an uncapped HP requirement', () => {
  const rows = view.utilityBars(
    { cooldownPct: 15, tagCooldownPct: 15, accuracyPct: 0, meterPct: 0, hpPct: 12 },
    { reqCooldown: 0, reqTagCooldown: 0, reqAccuracy: 0, reqMeter: 0, reqHp: 30 },
    { cooldownBase: 15, tagCooldownBase: 15 },
  );
  const hp = rows.find(row => row.label === '生命');
  assert.ok(hp, 'HP requirement must produce a utility bar');
  assert.equal(hp.cap, null);
  assert.equal(hp.target, 30);
  assert.equal(hp.value, 12);
});

test('utilityBars include requested defense and block proficiency targets', () => {
  const rows = view.utilityBars(
    { cooldownPct: 0, tagCooldownPct: 0, accuracyPct: 0, meterPct: 0, hpPct: 0, defPct: 30, blockRaw: 42, blockPct: 42 },
    { reqCooldown: 0, reqTagCooldown: 0, reqAccuracy: 0, reqMeter: 0, reqHp: 0, defTarget: 30, reqBlock: 40 },
  );
  assert.deepEqual(Array.from(rows, row => [row.label, row.value, row.target, row.cap, row.changed]), [
    ['防御', 30, 30, 50, true],
    ['格挡效率', 42, 40, 100, true],
  ]);
  const none = view.utilityBars(
    { cooldownPct: 0, tagCooldownPct: 0, accuracyPct: 0, meterPct: 0, hpPct: 0, defPct: 15, blockRaw: 0, blockPct: 0 },
    { reqCooldown: 0, reqTagCooldown: 0, reqAccuracy: 0, reqMeter: 0, reqHp: 0, defTarget: 0, reqBlock: 0 },
  );
  assert.equal(none.length, 0);
});

test('statUseful flags rolls that cannot help the current goal as point overflow', () => {
  const defense = { objective: 'defense', noCritRes: false, resTarget: 50, accTarget: 0, reqPierce: 0, reqMeter: 0, reqAtk: 0 };
  for (const stat of [9, 10, 11, 12]) assert.equal(view.statUseful(stat, defense), true, 'defense core ' + stat);
  for (const stat of [0, 1, 2, 3, 4, 5, 6, 7, 13]) assert.equal(view.statUseful(stat, defense), false, 'wasted in defense ' + stat);
  assert.equal(view.statUseful(11, { ...defense, noCritRes: true }), false, 'no crit resistance goal');
  assert.equal(view.statUseful(0, { ...defense, reqAtk: 10 }), true, 'an ATK target makes attack useful');
  assert.equal(view.statUseful(7, { ...defense, accTarget: 50 }), true);
  assert.equal(view.statUseful(1, { ...defense, reqPierce: 40 }), true);
  assert.equal(view.statUseful(6, { ...defense, reqMeter: 30 }), true);
  assert.equal(view.statUseful(8, defense), false, 'block is wasted unless requested');
  assert.equal(view.statUseful(8, { ...defense, reqBlock: 20 }), true);
  assert.equal(view.statUseful(8, { objective: 'attack', reqBlock: 20 }), true);
  assert.equal(view.statUseful(10, { objective: 'attack', defTarget: 0 }), false);
  assert.equal(view.statUseful(10, { objective: 'attack', defTarget: 30 }), true);
  for (const stat of [0, 1, 2, 3]) assert.equal(view.statUseful(stat, { objective: 'attack', pierceTarget: 50, crTarget: 100 }), true);
  for (const stat of [4, 5, 6, 7, 9, 10, 11, 12, 13]) assert.equal(view.statUseful(stat, { objective: 'attack', pierceTarget: 50, crTarget: 100 }), false);
  assert.equal(view.statUseful(4, { objective: 'attack', pierceTarget: 50, crTarget: 100, useEB: true }), true);
  assert.equal(view.statUseful(3, { objective: 'attack', pierceTarget: 50, crTarget: 100, precision: true }), false, 'precision drops crit rate');
  assert.equal(view.statUseful(2, { objective: 'attack', pierceTarget: 50, crTarget: 100, precision: true }), true);
  assert.equal(view.statUseful(5, { objective: 'attack', pierceTarget: 50, crTarget: 100, reqCooldown: 20 }), true);
  assert.equal(view.statUseful(13, { objective: 'attack', pierceTarget: 50, crTarget: 100, reqTagCooldown: 20 }), true);
  assert.equal(view.statUseful(9, { objective: 'attack', pierceTarget: 50, crTarget: 100, reqHp: 20 }), true);
});

test('unchanged full-tree cooldown bases stay out of the overview', () => {
  const rows = view.utilityBars(
    { cooldownPct: 15, tagCooldownPct: 15, accuracyPct: 0, meterPct: 0 },
    { reqCooldown: 0, reqTagCooldown: 0, reqAccuracy: 0, reqMeter: 0 },
    { cooldownBase: 15, tagCooldownBase: 15 },
  );
  assert.equal(rows.length, 0);
  const requested = view.utilityBars(
    { cooldownPct: 15, tagCooldownPct: 15, accuracyPct: 0, meterPct: 0 },
    { reqCooldown: 20, reqTagCooldown: 0, reqAccuracy: 0, reqMeter: 0 },
    { cooldownBase: 15, tagCooldownBase: 15 },
  );
  assert.equal(requested[0].label, '特招冷却');
  assert.equal(requested[0].target, 20);
});

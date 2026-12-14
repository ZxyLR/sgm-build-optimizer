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

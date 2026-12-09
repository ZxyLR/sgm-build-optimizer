/* Diagnostic only. Run from one idle machine with the same Node version:
   npm run bench -- --quick --json
   node test/bench-solver.mjs --profile --only=retake-heavy --memory --json
   To replay a saved baseline solver with the exact SAME fixtures and harness:
   node test/bench-solver.mjs --solver=/path/to/old-solver.cjs --quick --json
   Frontier signatures encode cost/score/status. Equally optimal witnesses can
   legitimately differ: witness signatures are separate, not a CI equality gate. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

const args = process.argv.slice(2);
const flag = name => args.includes('--' + name);
const value = name => args.find(arg => arg.startsWith('--' + name + '='))?.slice(name.length + 3);
const require = createRequire(import.meta.url);
const { solve } = require(value('solver') ? resolve(value('solver')) : '../src/solver.js');
const fixed = {
  objective: 'attack', mode: 'fixed', tree: true, baseAtk: 10_000,
  enemyDef: 50, pierceTarget: 50, crTarget: 100,
};
const live = { ...fixed, mode: 'retake', retakeFullTargets: true, requireRetakeTargets: true,
  costMetric: 'steps', allowOverflow: true, maxOverflow: 3 };
const row = cur => ({ pts: [5, 5, 4], cur, locks: [false, false, false] });
const moves = [[0,1,2],[3,4,5],[6,7,8],[9,10,11],[12,13,0]].map(row);
const guest = row([12,13,0]);
const utility = { reqCooldown: 25, reqAccuracy: 50, reqMeter: 30, reqTagCooldown: 25 };
const tiny = { ...live, tree: false, crTarget: 0, pierceTarget: 0, reqTagCooldown: 6 };
const tinyRow = (last, locked) => ({ pts: [12,1,1], cur: [0,2,last], locks: [true,true,locked] });

const fixtures = [
  { name: 'default', moves: moves.map(({ pts }) => ({ pts, locks: [null,null,null] })), guest: null, options: fixed },
  { name: 'retake-two-goals', moves, guest, options: live },
  { name: 'retake-heavy', moves, guest, options: { ...live, ...utility } },
  { name: 'retake-already-met', moves: [tinyRow(13, true)], guest: null, options: tiny },
  { name: 'retake-one-step-tag', moves: [tinyRow(9, false)], guest: null, options: tiny },
  { name: 'retake-locked-impossible', moves: [tinyRow(9, true)], guest: null, options: tiny },
];
const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const score = plan => Number((plan.ehp ?? plan.damage).toPrecision(13));

// Reconstruct all 14 raw stat contributions from concrete slot witnesses.
// Do not use the solver's cached totals; held locks and point counts must survive.
function witness(plan, f) {
  const rows = f.guest ? [...f.moves, f.guest] : f.moves;
  const sets = plan.guest ? [...plan.plan, plan.guest.arr] : plan.plan;
  assert.equal(sets.length, rows.length);
  const raw = Array(14).fill(0);
  sets.forEach((slots, i) => {
    assert.equal(slots.length, 3);
    assert.equal(new Set(slots.map(([s]) => s)).size, 3);
    slots.forEach(([s, pts], k) => {
      assert.ok(Number.isInteger(s) && s >= 0 && s < raw.length);
      assert.equal(pts, rows[i].pts[k]);
      if (f.options.mode === 'retake' && rows[i].locks[k]) assert.equal(s, rows[i].cur[k]);
      raw[s] += i === f.moves.length ? 2*(pts+1) : 3*(pts+1) + ([0,9,11].includes(s) ? 3 : 0);
    });
  });
  return { raw, layout: hash(sets) };
}

function describe(result, f) {
  const tiers = new Map();
  const ladder = Array.isArray(result.tiers);
  for (const p of ladder ? result.tiers : [result]) {
    if (!p?.feasible) continue;
    assert.ok(Number.isFinite(p.damage ?? p.ehp));
    assert.ok(Number.isSafeInteger(p.cost) && p.cost >= 0);
    if (!tiers.has(p.cost) || score(p) > tiers.get(p.cost).score) {
      tiers.set(p.cost, { cost: p.cost, score: score(p), ...witness(p, f) });
    }
  }
  const byCost = [...tiers.values()].sort((a,b) => a.cost-b.cost);
  const status = result.retakeStatus ?? (result.feasible ? 'feasible' : 'no-feasible-frontier');
  const summary = { status, incomplete: !!result.incomplete, overflowFallback: !!result.overflowFallback,
    frontier: byCost.map(({ cost, score }) => [cost, score]) };
  return { ...summary, frontierHash: hash(summary), witnessHash: hash(byCost),
    witnesses: byCost.map(({cost,raw,layout}) => ({cost,raw,layout})) };
}

function run(f, warmups, iterations) {
  const ms = [], visited = [];
  let expected, maxMem;
  const sampleMemory = () => {
    if (!flag('memory')) return;
    const {rss,heapUsed,external} = process.memoryUsage();
    const snap = { rss,heapUsed,external };
    maxMem ||= { ...snap };
    for (const k of Object.keys(snap)) maxMem[k] = Math.max(maxMem[k], snap[k]);
  };
  for (let i=-warmups;i<iterations;i++) {
    sampleMemory();
    const start = performance.now();
    const result = solve(f.moves,f.guest,f.options);
    const elapsed = performance.now()-start;
    sampleMemory();
    const summary = describe(result,f);
    if (expected) {
      assert.equal(summary.frontierHash, expected.frontierHash, f.name + ' frontier changed between runs');
      assert.equal(summary.witnessHash, expected.witnessHash, f.name + ' witness changed between identical runs');
    } else expected = summary;
    if (i >= 0) { ms.push(elapsed); visited.push(result.states ?? null); }
  }
  ms.sort((a,b)=>a-b);
  const round = n => +n.toFixed(2), mid = Math.floor(ms.length/2);
  return { name:f.name, fixtureHash:hash(f), warmups, iterations,
    p50:round(ms.length%2?ms[mid]:(ms[mid-1]+ms[mid])/2),
    p95:ms.length>=20?round(ms[Math.ceil(ms.length*.95)-1]):null,
    min:round(ms[0]), max:round(ms.at(-1)), states:Math.max(...visited),
    ...(maxMem ? {maxSampledMiB:Object.fromEntries(Object.entries(maxMem).map(([k,n])=>[k,round(n/(1024*1024))]))}:{}),
    ...expected };
}

const profile = flag('profile'), quick = flag('quick');
if (profile && quick) throw Error('Choose either --quick or --profile.');
const selected = fixtures.filter(f => !value('only') || f.name === value('only'));
if (!selected.length) throw Error('Unknown --only fixture; choices: '+fixtures.map(f=>f.name).join(', '));
const warmups = quick ? 0 : 1, iterations = profile ? 20 : quick ? 1 : 4;
const results = selected.map(f => run(f,warmups,iterations));
if (flag('json')) console.log(JSON.stringify({node:process.version,results},null,2));
else for (const r of results) {
  console.log(r.name + ': ' + (quick?'single':'p50') + ' ' + r.p50 + 'ms' +
    (r.p95===null?'':' · p95 '+r.p95+'ms') + ' · states '+ r.states +
    ' · '+r.status+' · frontier '+JSON.stringify(r.frontier)+' · '+r.frontierHash.slice(0,12) +
    (r.maxSampledMiB?' · max observed RSS '+r.maxSampledMiB.rss+' MiB':''));
}

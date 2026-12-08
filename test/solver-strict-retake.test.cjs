const { test } = require('node:test');
const assert = require('node:assert/strict');
const { solve } = require('../src/solver.js');

const options = { objective: 'attack', mode: 'retake', strictRetake: true, tree: false,
  baseAtk: 1_000, enemyDef: 50, pierceTarget: 0, crTarget: 0, allowOverflow: true };
const row = (cur, pts, locks = [false, false, false]) => ({ cur, pts, locks });
const locked = [true, true, true];
const run = (moves, opt = {}, guest = null) => solve(moves, guest, { ...options, ...opt });

test('all explicit targets are required at the same time; no 3-point tolerance or ignored goals', () => {
  const miss = row([3, 7, 1], [13, 7, 0], locked); // raw panel CR 47, ACC 24
  for (const patch of [{ crTarget: 50 }, { reqAccuracy: 25 }, { reqTagCooldown: 1 }]) {
    const r = run([miss], { ...patch, requireRetakeTargets: false });
    assert.equal(r.retakeStatus, 'infeasible'); assert.equal(r.minimumSteps, null);
    assert.equal(r.minimumPlan, null); assert.equal(r.baseline.feasible, false); assert.deepEqual(r.tiers, []);
  }
  const ok = run([miss], { crTarget: 47, reqAccuracy: 24, pierceTarget: 3 });
  assert.equal(ok.minimumSteps, 0); assert.deepEqual(ok.minimumPlan.plan[0], [[3,13],[7,7],[1,0]]);
  assert.equal(run([miss], { enemyDef: 0, pierceTarget: 4 }).retakeStatus, 'infeasible');
  assert.equal(run([miss], { precision: true, deadeye: true, crTarget: 100, pierceTarget: 50 }).minimumSteps, 0);
});

test('two-way and three-way transfers cost an extra legal intermediate change', () => {
  const swap = run([row([7, 1, 0], [3, 1, 0], [false, false, true])],
    { reqAccuracy: 6, pierceTarget: 12, costMetric: 'slots' });
  assert.equal(swap.minimumSteps, 3); assert.equal(swap.minimumPlan.cost, 3);
  assert.deepEqual(swap.minimumPlan.plan[0], [[1,3],[7,1],[0,0]]);
  const rotation = run([row([7, 1, 5], [3, 2, 1])], { reqAccuracy: 6, pierceTarget: 12, reqCooldown: 9 });
  assert.equal(rotation.minimumSteps, 4); assert.deepEqual(rotation.minimumPlan.plan[0], [[1,3],[5,2],[7,1]]);
});

test('upper bounds are checked on raw stats, even if clipping them would meet the target', () => {
  const lockedPierce = row([1, 7, 0], [16, 16, 0], locked); // 51% in each
  assert.equal(run([lockedPierce], { pierceTarget: 50, reqAccuracy: 50 }).minimumSteps, 0);
  assert.equal(run([lockedPierce], { allowOverflow: false, pierceTarget: 50 }).retakeStatus, 'infeasible');
  assert.equal(run([lockedPierce], { pierceTarget: 51 }).retakeStatus, 'infeasible');
  assert.equal(run([lockedPierce], { reqAccuracy: 51 }).retakeStatus, 'infeasible');
  const element = row([4, 0, 2], [10, 0, 0], locked);
  assert.equal(run([element], { useEB: true, allowOverflow: true }).minimumSteps, 0);
  assert.equal(run([element], { useEB: true, allowOverflow: false }).retakeStatus, 'infeasible');
  const panelCR = run([row([3, 0, 2], [39, 0, 0], locked)], { crTarget: 120 });
  assert.equal(panelCR.minimumSteps, 0); assert.equal(panelCR.minimumPlan.crPct, 125);
  assert.equal(panelCR.minimumPlan.effectiveCR, 100);
});

test('support rolls, support locks, skill tree baselines and zero point lines are real', () => {
  const normal = row([0, 2, 8], [0, 0, 0], locked);
  const guest = row([5, 6, 8], [0, 1, 2], [true, true, false]);
  const cfg = { tree: true, reqCooldown: 17, reqMeter: 4, reqTagCooldown: 21 };
  const r = run([normal], cfg, guest);
  assert.equal(r.minimumSteps, 1); assert.equal(r.minimumPlan.cooldownPct, 17);
  assert.equal(r.minimumPlan.tagCooldownPct, 21); assert.deepEqual(r.minimumPlan.guest.arr, [[5, 0],[6,1],[13,2]]);
  assert.equal(run([normal], { ...cfg, keepGuest: true }, guest).retakeStatus, 'infeasible');
  assert.equal(run([normal], { tree: true, reqTagCooldown: 15, reqCooldown: 15 }).minimumSteps, 0);
  assert.throws(() => run([normal], cfg, row([0, 1, 2], [15, 4, 1])), RangeError);
});

test('defense uses selected floors, can exclude crit resistance, and respects effective caps', () => {
  const m = row([12, 7, 9], [15, 9, 5], locked);
  const cfg = { objective: 'defense', baseHp: 10000, tree: true, defTarget: 15, resTarget: 48,
    useAccuracy: true, accTarget: 30 };
  const r = run([m], cfg);
  assert.equal(r.minimumSteps, 0); assert.equal(r.minimumPlan.resPct, 48); assert.equal(r.minimumPlan.accPct, 30);
  assert.equal(run([m], { ...cfg, resTarget: 50, allowOverflow: false }).retakeStatus, 'infeasible');
  assert.equal(run([m], { ...cfg, defTarget: 51 }).retakeStatus, 'infeasible');
  assert.equal(run([row([11,7,9], [0,0,0], locked)], { objective: 'defense', noCritRes: true }).retakeStatus, 'infeasible');
});

test('unknown or invalid inputs and bounded searches never produce a purported minimum or impossibility proof', () => {
  for (const partial of [[], [row([null, 0, 1], [1, 1, 1])], [row([0, null, 2], [0, 0, 0], locked)]]) {
    const r = run(partial);
    assert.equal(r.retakeStatus, 'incomplete'); assert.equal(r.incomplete, true);
    assert.equal(r.minimumSteps, null); assert.equal(r.minimumPlan, null); assert.deepEqual(r.tiers, []);
  }
  assert.throws(() => run([row([0,0,2],[1,1,1])]), RangeError);
  assert.throws(() => run([row([0,1,14],[1,1,1])]), RangeError);
  assert.throws(() => run([row([0,1,2],[1,-1,1])]), RangeError);
  assert.throws(() => run([row([0,1,2],[1,1,1])], { reqAccuracy: 3, strictRetakeWorkLimit: 1 }),
    /STRICT_RETAKE_SEARCH_LIMIT/);
});

// Independent oracle: BFS of actual single-slot legal retakes (including
// temporary moves through any of 14 stats), not Hamming distance/cycle formula.
function localBfs(row, guest) {
  const start = row.cur, queue = [start], dist = new Map([[start.join(','), 0]]);
  for (let i = 0; i < queue.length; i++) {
    const line = queue[i], old = dist.get(line.join(','));
    for (let k = 0; k < 3; k++) if (!row.locks[k]) for (let s = 0; s < 14; s++) {
      if (line.includes(s)) continue;
      const next = line.slice(); next[k] = s;
      const key = next.join(','); if (dist.has(key)) continue;
      dist.set(key, old + 1); queue.push(next);
    }
  }
  const compressed = new Map();
  for (const line of queue) {
    const v = [1, 3, 7, 13].map(s => {
      const k = line.indexOf(s);
      return k < 0 ? 0 : (guest ? 2 : 3) * (1 + row.pts[k]);
    });
    const c = dist.get(line.join(',')), key = v.join(',');
    if (c < (compressed.get(key)?.cost ?? Infinity)) compressed.set(key, { v, cost:c });
  }
  return { dist, configs:[...compressed.values()] };
}

test('minima and witnesses match an exhaustive single-retake BFS oracle across locks and mixed grids', () => {
  let seed = 20261208;
  const rng = max => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8) % max;
  for (let i = 0; i < 48; i++) {
    const ordinary = row(i % 2 ? [1, 7, 3] : [9, 13, 7], [rng(5), rng(4), rng(5)], [!!rng(2), false, !!rng(2)]);
    const guest = row(i % 2 ? [13, 2, 1] : [1, 7, 3], [rng(5), rng(4), rng(5)], [false, !!rng(2), !!rng(2)]);
    const pie = rng(20), cr = rng(20) + 5, acc = rng(20), tag = rng(20), overflow = !!rng(2);
    const o = { pierceTarget: pie, crTarget: cr, reqAccuracy: acc, reqTagCooldown: tag, allowOverflow: overflow };
    const left = localBfs(ordinary, false), right = localBfs(guest, true);
    const valid = ([p,c,a,t]) => p >= pie && c + 5 >= cr && a >= acc && t >= tag &&
      (overflow || ((pie === 0 || p <= pie) && (cr <= 0 || c + 5 <= cr)));
    let minimum = Infinity;
    for (const x of left.configs) for (const y of right.configs) {
      if (x.cost + y.cost >= minimum) continue;
      if (valid(x.v.map((v, d) => v + y.v[d]))) minimum = x.cost + y.cost;
    }
    const r = run([ordinary], o, guest);
    assert.equal(r.minimumSteps, minimum === Infinity ? null : minimum, 'oracle fixture ' + i);
    assert.equal(r.retakeStatus, minimum === Infinity ? 'infeasible' : 'optimal');
    if (r.minimumPlan) {
      const plan = r.minimumPlan;
      const ids = arr => arr.map(([s]) => s).join(',');
      assert.equal(left.dist.get(ids(plan.plan[0])) + right.dist.get(ids(plan.guest.arr)), minimum);
      assert.ok(valid([plan.piercePct, plan.crPct - 5, plan.accuracyPct, plan.tagCooldownPct]));
    }
  }
});

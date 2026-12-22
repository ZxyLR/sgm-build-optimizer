const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { genConfigs, solve } = require('../src/solver.js');

test('exact six-target frontier retains v87 costs, raw panels, and concrete slots', () => {
  const moves = [[0,1,2],[3,4,5],[6,7,8],[9,10,11],[12,13,0]]
    .map(cur=>({cur,pts:[5,5,4],locks:[false,false,false]}));
  const guest = structuredClone(moves[4]);
  const opt = {objective:'attack',mode:'retake',retakeFullTargets:true,tree:true,costMetric:'steps',
    baseAtk:10000,enemyDef:50,crTarget:100,pierceTarget:50,maxOverflow:3,
    reqCooldown:25,reqAccuracy:50,reqMeter:30,reqTagCooldown:25};
  const r = solve(moves, guest, opt);
  assert.equal(r.retakeStatus,'optimal');
  assert.equal(r.overflowFallback,false);
  const tiers = [...new Map(r.tiers.filter(p=>p?.feasible).map(p=>[p.cost,p])).values()];
  assert.deepEqual(tiers.map(t=>[t.cost,Math.round(t.damage*100),t.piercePct,t.crPct,
    t.cooldownPct,t.accuracyPct,t.meterPct,t.tagCooldownPct]), [
    [9,1508625,51,101,30,51,30,33],
    [10,1563750,51,101,25,51,30,33],
    [11,1620000,51,101,30,51,30,25],
    [12,1650375,51,101,25,51,30,27],
  ]);
  const hash = createHash('sha256').update(JSON.stringify(tiers.map(t=>[t.plan,t.guest.arr]))).digest('hex');
  assert.equal(hash,'7d4fbb5fb625dbb06cdf8a6d47b94f9ad723ccddee2a6aaf28f1cf3475a4b5f5');
});

const ATK = 0, PIERCE = 1, CD = 2, COOLDOWN = 5, METER = 6, ACC = 7;
const FILLER = 8, HP = 9, DEF = 10, CR_RES = 11, RES = 12, TAG = 13;
const statIds = Array.from({ length: 14 }, (_, stat) => stat);
const free = [false, false, false];
const fixed = { mode: 'fixed' };
const fullRetake = { mode: 'retake', retakeFullTargets: true, costMetric: 'steps' };
const unified = { ...fixed, unifiedPlanning: true };

function move(cur, pts, locks = free, pointBudget = pts.reduce((sum, n) => sum + n, 0)) {
  return { cur, pts, locks, pointBudget };
}

function run(moves, guest, options) {
  const input = row => options.mode === 'retake' ? row : {
    ...row, locks: row.locks.map((locked, slot) => locked ? row.cur[slot] : null),
  };
  return solve(moves.map(input), guest ? input(guest) : null, options);
}

function stepCosts(row) {
  // BFS over recorded identities gives the minimum number of legal single-slot changes.
  const slots = [0, 1, 2].filter(slot => row.cur[slot] != null);
  const start = slots.map(slot => row.cur[slot]);
  const queue = [start];
  const distance = new Map([[start.join(','), 0]]);
  for (const current of queue) {
    const nextCost = distance.get(current.join(',')) + 1;
    slots.forEach((slot, i) => {
      if (row.locks[slot]) return;
      for (const stat of statIds) {
        if (current.includes(stat)) continue;
        const next = current.slice();
        next[i] = stat;
        const key = next.join(',');
        if (distance.has(key)) continue;
        distance.set(key, nextCost);
        queue.push(next);
      }
    });
  }
  return ids => distance.get(slots.map(slot => ids[slot]).join(','));
}

function pointSplits(row) {
  const splits = [];
  for (let first = 0; first <= row.pointBudget; first++) {
    for (let second = 0; second <= row.pointBudget - first; second++) {
      const points = [first, second, row.pointBudget - first - second];
      if (row.pts.every((known, slot) => known == null || known === points[slot])) splits.push(points);
    }
  }
  return splits;
}

function addLines(gear, lines, guest, sign = 1) {
  for (const [stat, points] of lines) {
    const regularBase = stat === ATK || stat === HP || stat === CR_RES ? 6 : 3;
    gear[stat] += sign * (guest ? 2 + 2 * points : regularBase + 3 * points);
  }
}

function meetsFloors(gear, opt) {
  if (opt.objective === 'attack') {
    return gear[HP] >= opt.reqHp && gear[COOLDOWN] >= opt.reqCooldown && gear[TAG] >= opt.reqTagCooldown;
  }
  return gear[DEF] >= opt.defTarget && gear[DEF] <= 50 && gear[CR_RES] <= opt.enemyCR &&
    gear[ACC] >= opt.accTarget && (opt.accTarget === 0 || gear[ACC] <= 50) &&
    Math.min(50, gear[PIERCE]) >= opt.reqPierce && Math.min(100, gear[METER]) >= opt.reqMeter &&
    gear[ATK] >= opt.reqAtk;
}

function score(gear, opt) {
  if (opt.objective === 'attack') {
    // Attack fixtures use Precision and Deadeye with a 20% base crit bonus.
    return opt.baseAtk * (1 + gear[ATK] / 100) * (1.2 + gear[CD] / 100);
  }
  const hp = opt.baseHp * (1 + gear[HP] / 100);
  const damageTaken = 1 - Math.min(50, gear[DEF]) / 100 * (1 - opt.enemyPierce / 100);
  const critMultiplier = 1 + Math.max(0, opt.enemyCR - gear[CR_RES]) * opt.enemyCD / 10_000;
  return hp / (damageTaken * critMultiplier);
}

function exhaustiveScores(moves, guest, opt) {
  const rows = guest ? [...moves, guest] : moves;
  const groups = rows.map(row => {
    const choices = row.cur.map((stat, slot) => row.locks[slot] ? [stat] : statIds);
    const points = pointSplits(row);
    const steps = opt.mode === 'retake' ? stepCosts(row) : () => 0;
    const assignments = [];
    for (const first of choices[0]) for (const second of choices[1]) for (const third of choices[2]) {
      const ids = [first, second, third];
      if (new Set(ids).size < 3) continue;
      const cost = steps(ids);
      if (cost == null) continue;
      for (const split of points) assignments.push({ lines: ids.map((stat, slot) => [stat, split[slot]]), cost });
    }
    return assignments;
  });
  const gear = Array(14).fill(0);
  const scores = [];
  function enumerate(i, cost) {
    if (i === groups.length) {
      if (meetsFloors(gear, opt)) scores[cost] = Math.max(scores[cost] ?? 0, score(gear, opt));
      return;
    }
    const isGuest = i === moves.length;
    for (const row of groups[i]) {
      addLines(gear, row.lines, isGuest);
      enumerate(i + 1, cost + row.cost);
      addLines(gear, row.lines, isGuest, -1);
    }
  }
  enumerate(0, 0);
  let best = null;
  return Array.from(scores, atCost => {
    if (atCost != null) best = Math.max(best ?? 0, atCost);
    return best;
  });
}

function assertScore(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-7, `Expected ${expected}, got ${actual}`);
}

function assertPlan(plan, moves, guest, opt, expected) {
  assert.equal(plan?.feasible, true);
  const rows = guest ? [...moves, guest] : moves;
  const assignments = guest ? [...plan.plan, plan.guest.arr] : plan.plan;
  const gear = Array(14).fill(0);
  let cost = 0;
  assert.equal(assignments.length, rows.length);
  rows.forEach((row, i) => {
    const lines = assignments[i];
    const ids = lines.map(([stat]) => stat);
    assert.equal(lines.length, 3);
    assert.equal(new Set(ids).size, 3);
    assert.equal(lines.reduce((sum, [, points]) => sum + points, 0), row.pointBudget);
    lines.forEach(([stat, points], slot) => {
      assert.ok(statIds.includes(stat));
      assert.ok(Number.isInteger(points) && points >= 0);
      if (row.locks[slot]) assert.equal(stat, row.cur[slot]);
      if (row.pts[slot] != null) assert.equal(points, row.pts[slot]);
    });
    if (opt.mode === 'retake') cost += stepCosts(row)(ids);
    addLines(gear, lines, i === moves.length);
  });
  assert.equal(plan.cost, cost);
  assert.ok(meetsFloors(gear, opt));
  assert.equal(plan.hpPct, gear[HP]);
  if (opt.objective === 'attack') {
    assert.equal(plan.cooldownPct, gear[COOLDOWN]);
    assert.equal(plan.tagCooldownPct, gear[TAG]);
  } else {
    assert.equal(plan.pierceRaw, gear[PIERCE]);
    assert.equal(plan.piercePct, Math.min(50, gear[PIERCE]));
    assert.equal(plan.meterPct, gear[METER]);
    assert.equal(plan.atkPct, gear[ATK]);
    assert.equal(plan.accPct, Math.min(50, gear[ACC]));
  }
  const actual = opt.objective === 'attack' ? plan.damage : plan.ehp;
  assertScore(actual, score(gear, opt));
  assertScore(actual, expected);
}

function assertOptimal(moves, guest, opt) {
  const scores = exhaustiveScores(moves, guest, opt);
  assert.ok(scores.length > 0, 'oracle fixture must have a feasible assignment');
  const result = run(moves, guest, opt);
  if (opt.mode !== 'retake') {
    assertPlan(result, moves, guest, opt, scores[0]);
    if (opt.unifiedPlanning) assert.equal(result.objectiveCertified, true);
    return scores[0];
  }
  assert.equal(result.retakeStatus, 'optimal');
  assert.equal(result.overflowFallback, false);
  if (opt.unifiedPlanning) {
    const cheapest = scores.findIndex(value => value !== null);
    assert.equal(result.minimumCost, cheapest);
    assert.equal(result.objectiveCertified, true);
    assert.equal(result.tiers[0].cost, cheapest);
    assertPlan(result.tiers[0], moves, guest, opt, scores[cheapest]);
    return scores[cheapest];
  }
  const optimum = scores.at(-1);
  assert.equal(result.tiers.length, scores.indexOf(optimum) + 1);
  result.tiers.forEach((plan, budget) => {
    if (scores[budget] === null) {
      assert.equal(plan, null);
    } else {
      assert.ok(plan?.cost <= budget);
      assertPlan(plan, moves, guest, opt, scores[budget]);
    }
  });
  return optimum;
}

const attackOptions = {
  objective: 'attack', tree: false, precision: true, deadeye: true, baseAtk: 10_000,
  pierceTarget: 0, crTarget: 0, maxOverflow: 0, reqHp: 17, reqCooldown: 9, reqTagCooldown: 6,
};
const attackMoves = [
  move([CD, COOLDOWN, HP], [5, 2, 0], [true, false, false]),
  move([TAG, HP, COOLDOWN], [1, 4, 0], [true, false, false]),
];
const attackPartial = [move([CD, FILLER, ATK], [1, null, null], [true, false, true], 4)];
const attackGuest = move([TAG, COOLDOWN, null], [0, null, null], [true, true, false], 5);

for (const [mode, planning, moves, guest, goals, unreachableHp] of [
  ['fixed', fixed, attackMoves, null, {}, 31],
  ['retake', fullRetake, attackMoves, null, {}, 31],
  ['unified fixed', unified, attackPartial, attackGuest, { reqHp: 20, reqCooldown: 5, reqTagCooldown: 2 }, 28],
  ['unified retake', { ...fullRetake, unifiedPlanning: true },
    attackPartial, attackGuest, { reqHp: 20, reqCooldown: 5, reqTagCooldown: 2 }, 28],
]) {
  const opt = { ...attackOptions, ...planning, ...goals };
  test(`attack ${mode} matches exhaustive damage with HP, cooldown and tag floors`, () => {
    assertOptimal(moves, guest, opt);
  });
  test(`attack ${mode} rejects an HP floor above reachable gear HP`, () => {
    const impossible = { ...opt, reqHp: unreachableHp };
    assert.deepEqual(exhaustiveScores(moves, guest, impossible), []);
    const result = run(moves, guest, impossible);
    if (planning.mode === 'retake') {
      assert.equal(result.retakeStatus, 'infeasible');
      assert.deepEqual(result.tiers, []);
    } else {
      assert.equal(result.feasible, false);
    }
  });
}

test('fixed attack and defense plans can require editable DEF and Block Proficiency totals', () => {
  const rows = [[0,1,2],[3,4,5],[6,7,8],[9,10,11],[12,13,8]]
    .map(cur => ({ cur, pts: [5,5,4], locks: [null,null,null] }));
  const attack = { objective: 'attack', mode: 'fixed', tree: true, baseAtk: 10000,
    enemyDef: 50, crTarget: 100, pierceTarget: 50, maxOverflow: 3 };
  const req = solve(rows, null, { ...attack, defTarget: 30, reqBlock: 20 });
  assert.equal(req.feasible, true);
  assert.equal(req.defPct, 30);
  assert.ok(req.blockPct >= 20);
  const defense = { ...attack, objective: 'defense', baseHp: 10000, enemyPierce: 50, enemyCR: 100, enemyCD: 110 };
  const def = solve(rows, null, { ...defense, defTarget: 20, reqBlock: 20 });
  assert.equal(def.feasible, true);
  assert.ok(def.defPct >= 20);
  assert.ok(def.blockPct >= 20);
  const retake = solve(rows.map(row => ({ ...row, locks: [false,false,false] })),
    { cur: [0,1,2], pts: [5,5,4], locks: [false,false,false] },
    { ...attack, mode: 'retake', retakeFullTargets: true, reqBlock: 20 });
  assert.equal(retake.retakeStatus, 'optimal');
  assert.ok(retake.tiers.filter(Boolean).every(plan => plan.blockPct >= 20 && plan.feasible));
});

test('attack HP contributions keep distinct raw rolls under a finite upper bound', () => {
  const active = Array(12).fill(false);
  const limits = Array(12).fill(Infinity);
  active[9] = true;
  limits[9] = 12;
  const candidates = genConfigs({ pts: [4, 0, 0] }, [HP, COOLDOWN, FILLER], false, active, null, null,
    [0, 0, 0, 0, 12, 0, 0], limits);
  assert.ok(candidates.every(config => config.totals.length === 12));
  assert.deepEqual(candidates.map(config => config.totals[9]).sort((a, b) => a - b), [6, 18]);
});

test('attack retake matches the oracle with fractional HP and cooldown floors', () => {
  const moves = [
    move([TAG, FILLER, COOLDOWN], [0, 0, 2], [false, true, false]),
    move([HP, TAG, ATK], [3, 4, 1], [true, false, true]),
    move([FILLER, TAG, CD], [2, 2, 3], [false, true, true]),
  ];
  assertOptimal(moves, null, { ...attackOptions, ...fullRetake, reqHp: 15.1, reqCooldown: 6.1, reqTagCooldown: 2.1 });
});

const defenseOptions = {
  objective: 'defense', tree: false, baseHp: 50_000, enemyPierce: 45, enemyCR: 70, enemyCD: 100,
  maxOverflow: 0, defTarget: 0, critResTarget: 0, reqPierce: 18, reqMeter: 9, reqAtk: 15,
};
const defenseMoves = [
  move([DEF, PIERCE, HP], [4, 6, 0], [true, false, true]),
  move([CR_RES, METER, FILLER], [3, 9, 2], [true, false, false]),
  move([HP, ATK, CR_RES], [9, 3, 1], [false, false, true]),
];
const defensePartial = [
  move([DEF, CR_RES, PIERCE], [3, 1, 5], [true, true, false]),
  move([HP, ATK, METER], [null, 3, null], [true, false, true], 7),
];
const defenseGuest = move([null, METER, HP], [null, null, 1], [false, true, true], 16);

for (const [mode, planning, moves, guest, goals] of [
  ['fixed', fixed, defenseMoves, null, {}],
  ['retake', fullRetake, defenseMoves, null, {}],
  ['unified', unified, defensePartial, defenseGuest, { reqPierce: 17, reqMeter: 13, reqAtk: 14 }],
]) {
  test(`defense ${mode} matches exhaustive EHP with the extra floors and checkbox-free accuracy`, () => {
    const opt = { ...defenseOptions, ...planning, ...goals };
    const withoutAccuracy = assertOptimal(moves, guest, { ...opt, accTarget: 0 });
    const withAccuracy = assertOptimal(moves, guest, { ...opt, accTarget: 30 });
    assert.ok(withAccuracy < withoutAccuracy, 'the accuracy floor must affect the optimum in this fixture');
  });
}

const overcapMove = move([PIERCE, METER, ATK], [17, 34, 0], [true, true, true]);
const capOptions = { ...defenseOptions, accTarget: 0, reqPierce: 50, reqMeter: 100, reqAtk: 6 };

for (const [mode, planning] of [['fixed', fixed], ['retake', fullRetake], ['unified', unified]]) {
  test(`defense ${mode} rejects floors above the effective piercing and meter caps`, () => {
    for (const goal of [{ reqPierce: 51 }, { reqMeter: 101 }]) {
      const opt = { ...capOptions, ...planning, ...goal };
      assert.deepEqual(exhaustiveScores([overcapMove], null, opt), []);
      const result = run([overcapMove], null, opt);
      if (planning.mode === 'retake') {
        assert.equal(result.retakeStatus, 'infeasible');
        assert.deepEqual(result.tiers, []);
      } else {
        assert.equal(result.fixedStatus, 'infeasible');
        assert.equal(result.feasible, false);
      }
    }
  });
}

test('defense reports raw piercing with its effective cap and honors explicit accuracy switches', () => {
  const opt = { ...capOptions, ...fixed, useAccuracy: false, accTarget: 30 };
  const result = run([overcapMove], null, opt);
  assertPlan(result, [overcapMove], null, { ...opt, accTarget: 0 }, 50_000 / 1.7);
  assert.equal(result.pierceRaw, 54);
  assert.equal(result.piercePct, 50);
  assert.equal(result.meterPct, 105);
  assert.equal(result.accPct, 0);
  const defaultAccuracy = run([overcapMove], null, { ...capOptions, ...fixed, useAccuracy: true, accTarget: undefined });
  assert.equal(defaultAccuracy.feasible, false);
});

test('strict defense retake enforces raw piercing and meter limits with overflow disabled', () => {
  const locked = [true, true, true];
  for (const [points, goals] of [
    [[17, 32, 0], { reqPierce: 50, reqMeter: 99 }],
    [[15, 34, 0], { reqPierce: 48, reqMeter: 100 }],
  ]) {
    const moves = [move([PIERCE, METER, ATK], points, locked)];
    const opt = { ...capOptions, ...goals, mode: 'retake', strictRetake: true };
    const bounded = run(moves, null, opt);
    assert.equal(bounded.retakeStatus, 'infeasible');
    assert.equal(bounded.minimumPlan, null);
    const relaxed = run(moves, null, { ...opt, maxOverflow: Infinity });
    assert.equal(relaxed.retakeStatus, 'optimal');
    assert.equal(relaxed.minimumSteps, 0);
    assert.ok(relaxed.minimumPlan.piercePct >= goals.reqPierce);
    assert.ok(relaxed.minimumPlan.meterPct >= goals.reqMeter);
  }
});

test('attack HP and defense ATK floors can exceed 100%', () => {
  const locked = [true, true, true];
  const hpMoves = Array.from({ length: 3 }, () => move([HP, ATK, FILLER], [12, 2, 0], locked));
  const atkMoves = Array.from({ length: 3 }, () => move([ATK, HP, FILLER], [12, 2, 0], locked));
  assertOptimal(hpMoves, null, { ...attackOptions, ...fixed, reqHp: 120, reqCooldown: 0, reqTagCooldown: 0 });
  assertOptimal(atkMoves, null, { ...defenseOptions, ...fixed, reqAtk: 120, reqPierce: 0, reqMeter: 0, accTarget: 0 });
});

test('fixed defense uses unmodeled fillers when meter gain has no floor', () => {
  const moves = [move([null, null, null], [0, 0, 0])];
  const result = run(moves, null, {
    ...defenseOptions, ...fixed, enemyPierce: 100, enemyCR: 0, reqPierce: 0, reqMeter: 0, reqAtk: 0,
  });
  assert.equal(result.feasible, true);
  assert.equal(result.hpPct, 6);
  assert.equal(result.meterPct, 0);
  assert.ok(result.plan[0].every(([stat]) => stat !== METER));
});

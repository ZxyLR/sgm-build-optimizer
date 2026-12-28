const assert = require('node:assert/strict');
const { test } = require('node:test');
const { solve, retakeChanges, STAT_IDS } = require('../src/solver.js');

const attack = {
  objective: 'attack', mode: 'fixed', tree: true, baseAtk: 10_000,
  enemyDef: 50, pierceTarget: 50, crTarget: 100,
};

function damage([atk, pierce, critDamage, critRate, eb], options) {
  const rate = options.precision ? 1 : Math.min(100, 20 + critRate) / 100;
  const defense = options.deadeye ? 0 : options.enemyDef * (1 - Math.min(50, pierce) / 100);
  const critHit = (1 + Math.min(200, 35 + critDamage) / 100) * (options.deathMark ? 1.5 : 1);
  const element = options.useEB ? Math.min(1.5, 1.2 + eb / 100) : 1;
  return options.baseAtk * (1 + atk / 100) * (1 - defense / 100) * ((1 - rate) + rate * critHit) * element;
}

// Small reference search with no pruning, memoization, or solver helpers.
function exhaustive(moves, options, maxChanges = Infinity) {
  const retake = options.mode === 'retake';
  const pool = Array.from({ length: retake ? 13 : options.useEB ? 5 : 4 }, (_, i) => i);
  const rows = moves.map(move => {
    const stats = move.locks.map((lock, i) => retake ? (lock ? [move.cur[i]] : pool) : (lock === null ? pool : [lock]));
    const points = [move.pts];
    const configs = [];
    for (const a of stats[0]) {
      for (const b of stats[1]) {
        for (const c of stats[2]) {
          const assigned = [a, b, c];
          if (new Set(assigned).size !== 3) continue;
          const changes = retake ? assigned.filter((stat, i) => stat !== move.cur[i]).length : 0;
          for (const allocation of points) {
            const totals = [0, 0, 0, 0, 0];
            assigned.forEach((stat, i) => {
              if (stat < totals.length) totals[stat] = 3 * (allocation[i] + 1) + (stat === 0 ? 3 : 0);
            });
            configs.push({ totals, changes });
          }
        }
      }
    }
    return configs;
  });
  let best = -Infinity;
  function visit(row, atk, pierce, cd, cr, eb, changes) {
    if (changes > maxChanges) return;
    if (row === rows.length) {
      const tol = options.allowOverflow === true ? 0 : 3;
      if (options.requireTargets && ((!options.deadeye && pierce < options.pierceTarget - tol) ||
          (!options.precision && 20 + cr < options.crTarget - tol))) return;
      best = Math.max(best, damage([atk, pierce, cd, cr, eb], options));
      return;
    }
    for (const config of rows[row]) {
      const [a, p, d, c, e] = config.totals;
      visit(row + 1, atk + a, pierce + p, cd + d, cr + c, eb + e, changes + config.changes);
    }
  }
  visit(0, 0, 0, 0, 0, 0, 0);
  return best;
}

function equalDamage(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-7, `expected ${expected}, got ${actual}`);
}

function referenceRetakeCosts([a, b, c], [x, y, z]) {
  const slots = Number(a !== x) + Number(b !== y) + Number(c !== z);
  // Three distinct slots can contain at most one swap or one three-way rotation.
  const cycle = (a === y && b === x) || (a === z && c === x) || (b === z && c === y) ||
    (a === y && b === z && c === x) || (a === z && b === x && c === y);
  return { slots, steps: slots + Number(cycle) };
}

function exhaustiveRetakeScores(moves, guest, options, score) {
  const defense = options.objective === 'defense';
  const modeled = defense ? [10, 11, 9, 12, 7] : [0, 1, 2, 3, 4];
  const pool = Array.from({ length: 13 }, (_, stat) => stat)
    .filter(stat => stat !== 7 || !defense || options.useAccuracy);
  const rows = [...moves, guest].map((move, row) => {
    const isGuest = row === moves.length;
    const choices = move.cur.map((stat, slot) => {
      if (move.locks[slot] || (isGuest && options.keepGuest)) return [stat];
      return pool.includes(stat) ? pool : [...pool, stat];
    });
    const configs = [];
    for (const a of choices[0]) for (const b of choices[1]) for (const c of choices[2]) {
      if (a === b || a === c || b === c) continue;
      const assigned = [a, b, c];
      const totals = modeled.map(stat => {
        const slot = assigned.indexOf(stat);
        if (slot < 0) return 0;
        const rolls = move.pts[slot] + 1;
        if (isGuest) return 2 * rolls;
        return 3 * (rolls + Number(stat === 0 || stat === 9 || stat === 11));
      });
      configs.push({ totals, cost: referenceRetakeCosts(move.cur, assigned)[options.costMetric] });
    }
    return configs;
  });

  const maxCost = rows.reduce((sum, row) => sum + Math.max(...row.map(config => config.cost)), 0);
  const best = Array(maxCost + 1).fill(-Infinity);
  function visit(row, a, b, c, d, e, cost) {
    if (row === rows.length) {
      best[cost] = Math.max(best[cost], score([a, b, c, d, e]));
      return;
    }
    for (const { totals: [x, y, z, u, v], cost: changeCost } of rows[row]) {
      visit(row + 1, a + x, b + y, c + z, d + u, e + v, cost + changeCost);
    }
  }
  visit(0, 0, 0, 0, 0, 0, 0);
  for (let budget = 1; budget < best.length; budget++) {
    best[budget] = Math.max(best[budget - 1], best[budget]);
  }
  return best;
}

function assertRetakeTiers(tiers, best, field) {
  const cheapestOptimum = best.indexOf(best.at(-1));
  assert.equal(tiers.length, cheapestOptimum + 1);
  tiers.forEach((tier, budget) => {
    assert.ok(tier, `Expected a plan at budget ${budget}`);
    assert.ok(tier.cost <= budget, `Plan cost ${tier.cost} exceeds budget ${budget}`);
    assert.ok(Math.abs(tier[field] - best[budget]) < 1e-7,
      `Budget ${budget}: expected ${field} ${best[budget]}, got ${tier[field]}`);
  });
}

test('fixed mode finds the optimum when 51% panel piercing is needed to reach the 50% effective cap', () => {
  const moves = [
    { pts: [4, 7, 3], locks: [5, null, null] },
    { pts: [4, 5, 2], locks: [5, null, null] },
    { pts: [6, 5, 6], locks: [null, 5, null] },
    { pts: [0, 3, 6], locks: [5, null, null] },
    { pts: [0, 7, 6], locks: [null, 5, null] },
  ];
  const result = solve(moves, null, { ...attack, allowOverflow: true });
  assert.equal(result.feasible, true);
  assert.equal(result.piercePct, 51);
  equalDamage(result.damage, exhaustive(moves, { ...attack, allowOverflow: true, requireTargets: true }));
});

test('retake matches exhaustive damage at each change budget', () => {
  const moves = [
    { pts: [3, 1, 2], cur: [5, 3, 6], locks: [false, true, true] },
    { pts: [2, 1, 1], cur: [8, 0, 6], locks: [false, true, true] },
    { pts: [1, 0, 2], cur: [8, 2, 5], locks: [false, true, true] },
  ];
  const options = { ...attack, mode: 'retake', costMetric: 'slots', pierceTarget: 13, crTarget: 28 };
  const result = solve(moves, null, options);
  equalDamage(result.baseline.damage, exhaustive(moves, options, 0));
  assert.ok(result.tiers.length > 1);
  result.tiers.forEach((tier, budget) => equalDamage(tier.damage, exhaustive(moves, options, budget)));
  equalDamage(result.tiers.at(-1).damage, exhaustive(moves, options));
});

test('retake with guest, utility fillers, and allowOverflow: false matches brute-force across budgets', () => {
  const moves = [
    { pts: [3, 4, 0], cur: [1, 3, 9], locks: [false, false, true] },
    { pts: [1, 2, 4], cur: [6, 7, 10], locks: [false, true, true] },
    { pts: [1, 1, 5], cur: [8, 11, 12], locks: [false, true, true] },
  ];
  const guest = { pts: [1, 2, 4], cur: [5, 7, 9], locks: [false, true, true] };
  const results = {};
  for (const costMetric of ['steps', 'slots']) {
    const options = {
      ...attack, mode: 'retake', costMetric, allowOverflow: false, useEB: true,
      enemyDef: 65, pierceTarget: 15, crTarget: 35, requireRetakeTargets: true,
    };
    const expected = exhaustiveRetakeScores(moves, guest, options, totals => {
      const pierce = totals[1];
      const critRate = 20 + totals[3];
      if (pierce < options.pierceTarget - 3 || pierce > options.pierceTarget ||
          critRate < options.crTarget - 3 || critRate > options.crTarget) return -Infinity;
      return damage(totals, options);
    });
    const result = solve(moves, guest, options);
    assert.equal(result.baseline.cost, 0);
    equalDamage(result.baseline.damage, expected[0]);
    assertRetakeTiers(result.tiers, expected, 'damage');
    for (const tier of result.tiers) {
      assert.ok(tier.piercePct <= options.pierceTarget);
      assert.ok(tier.crPct <= options.crTarget);
    }
    results[costMetric] = result.tiers;
  }
  // Swapping the first move's piercing and crit rate takes one extra step.
  assert.equal(results.steps.at(-1).cost, results.slots.at(-1).cost + 1);
});

test('defense retake preserves out-of-pool existing accuracy roll and matches brute-force EHP', () => {
  const moves = [
    { pts: [4, 3, 6], cur: [7, 10, 12], locks: [false, true, true] },
    { pts: [5, 2, 3], cur: [10, 12, 11], locks: [true, true, false] },
  ];
  const guest = { pts: [2, 4, 3], cur: [10, 5, 12], locks: [false, false, true] };
  const originalGuest = guest.cur.map((stat, slot) => [stat, guest.pts[slot]]);
  const options = {
    objective: 'defense', mode: 'retake', costMetric: 'steps', tree: true, baseHp: 50_000,
    useAccuracy: false, defTarget: 50, resTarget: 30, enemyPierce: 50, enemyCR: 100, enemyCD: 110,
  };
  for (const keepGuest of [false, true]) {
    const settings = { ...options, keepGuest };
    const expected = exhaustiveRetakeScores(moves, guest, settings, ([def, critRes, hp, res]) => {
      const panelDef = 15 + def;
      if (panelDef < settings.defTarget || res < settings.resTarget) return -Infinity;
      const effectiveDef = Math.min(50, panelDef) * (1 - settings.enemyPierce / 100);
      const enemyCritRate = Math.max(0, settings.enemyCR - critRes) / 100;
      const damageTaken = (1 - effectiveDef / 100) * (1 + enemyCritRate * settings.enemyCD / 100);
      return settings.baseHp * (1 + hp / 100) / damageTaken;
    });
    const result = solve(moves, guest, settings);
    assert.equal(result.baseline.cost, 0);
    assert.deepEqual(result.baseline.plan[0][0], [7, moves[0].pts[0]]);
    assertRetakeTiers(result.tiers, expected, 'ehp');
    if (keepGuest) {
      for (const tier of result.tiers) assert.deepEqual(tier.guest.arr, originalGuest);
    } else {
      assert.notDeepEqual(result.tiers.at(-1).guest.arr, originalGuest);
    }
  }
});

test('many existing affixes with four utility targets stays bounded', () => {
  const stats = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [9, 10, 11], [12, 13, 0]];
  const moves = stats.map(cur => ({ pts: [5, 5, 4], cur, locks: [null, null, null] }));
  const guest = { pts: [5, 5, 4], cur: [12, 13, 0], locks: [null, null, null] };
  const result = solve(moves, guest, {
    ...attack, mode: 'retake', allowOverflow: true, requireRetakeTargets: true,
    reqCooldown: 25, reqAccuracy: 50, reqMeter: 30, reqTagCooldown: 25,
  });
  assert.equal(result.baseline.cost, 0);
  assert.ok(Array.isArray(result.tiers) && result.tiers.length > 0);
  assert.ok(result.states > 0);
});

test('attack effects override combat rates and mark only the critical part of expected damage', () => {
  const moves = [{ pts: [0, 0, 0], locks: [5, 6, 8] }];
  const options = { ...attack, pierceTarget: 0, crTarget: 99 };
  equalDamage(solve(moves, null, options).damage, 5_350);
  equalDamage(solve(moves, null, { ...options, precision: true }).damage, 6_750);
  equalDamage(solve(moves, null, { ...options, deadeye: true }).damage, 10_700);
  equalDamage(solve(moves, null, { ...options, deathMark: true }).damage, 6_025);

  const result = solve(moves, null, { ...attack, precision: true, deadeye: true, deathMark: true, crStrict: true, crTarget: 150 });
  equalDamage(result.damage, 20_250);
  assert.equal(result.feasible, true);
  assert.equal(result.crPct, 20);
  assert.equal(result.effectiveCR, 100);
  assert.equal(result.effectiveDef, 0);
  assert.equal(result.effectivePierce, 0);
});

test('attack search matches exhaustive score with each effect and their combinations', () => {
  const moves = [
    { pts: [4, 5, 0], locks: [5, null, null] },
    { pts: [3, 1, 5], locks: [null, null, null] },
    { pts: [5, 3, 6], locks: [5, null, null] },
  ];
  for (const precision of [false, true]) {
    for (const deadeye of [false, true]) {
      for (const deathMark of [false, true]) {
        const options = { ...attack, pierceTarget: 20, crTarget: 38, precision, deadeye, deathMark, allowOverflow: true };
        const result = solve(moves, null, options);
        assert.equal(result.feasible, true);
        equalDamage(result.damage, exhaustive(moves, { ...options, requireTargets: true }));
        if (precision) assert.equal(result.crPct, 20);
        if (deadeye) assert.equal(result.piercePct, 0);
      }
    }
  }
});

test('a locked build within custom target overflow uses actual crit and piercing for scoring', () => {
  const options = {
    ...attack, mode: 'retake', retakeFullTargets: true, unifiedPlanning: true,
    crTarget: 40, pierceTarget: 40, maxOverflow: 3,
  };
  const moves = [
    { cur: [3, 2, 0], pts: [6, 4, 4], locks: [true, true, true] },
    { cur: [1, 0, 2], pts: [13, 1, 0], locks: [true, true, true] },
  ];
  const plan = solve(moves, null, options).tiers[0];
  assert.equal(plan.cost, 0);
  assert.equal(plan.effectiveCR, 41);
  assert.equal(plan.effectivePierce, 42);
  equalDamage(plan.damage, damage([27, 42, 18, 21, 0], options));
});

test('allowOverflow: true prioritizes full 100% CR and 50% piercing; allowOverflow: false strictly prevents overflow', () => {
  const moves = [
    { pts: [7, 5, 2], locks: [null, null, null] },
    { pts: [7, 5, 2], locks: [null, null, null] },
    { pts: [7, 5, 2], locks: [null, null, null] },
    { pts: [7, 5, 2], locks: [null, null, null] },
    { pts: [7, 5, 2], locks: [null, null, null] },
  ];
  const full = solve(moves, null, { ...attack, allowOverflow: true });
  assert.equal(full.feasible, true);
  assert.ok(full.crPct >= 100, `expected crPct >= 100, got ${full.crPct}`);
  assert.ok(full.piercePct >= 50, `expected piercePct >= 50, got ${full.piercePct}`);

  const noOver = solve(moves, null, { ...attack, allowOverflow: false });
  assert.equal(noOver.feasible, false, '20% base plus gear in 3pt increments cannot equal 100');
  assert.equal(noOver.fixedStatus, 'below-full-crit');
  assert.equal(noOver.crPct, 98);
  assert.equal(noOver.overflowFallback, false);
  assert.ok(noOver.crPct <= 100, `expected crPct <= 100, got ${noOver.crPct}`);
  assert.ok(noOver.piercePct <= 50, `expected piercePct <= 50, got ${noOver.piercePct}`);
});

test('allowOverflow: false matches exhaustive non-overflowing optimum in attack mode', () => {
  const moves = [
    { pts: [4, 5, 1], locks: [null, null, null] },
    { pts: [5, 3, 2], locks: [null, null, null] },
    { pts: [6, 4, 0], locks: [null, null, null] },
  ];
  const options = { ...attack, pierceTarget: 20, crTarget: 40, allowOverflow: false };
  const result = solve(moves, null, options);
  assert.equal(result.feasible, true);
  assert.ok(result.piercePct <= 20, `expected piercePct <= 20, got ${result.piercePct}`);
  assert.ok(result.crPct <= 40, `expected crPct <= 40, got ${result.crPct}`);

  // Brute-force check over all non-overflowing plans meeting relaxed floor
  const pool = [0, 1, 2, 3];
  let best = -Infinity;
  const rows = moves.map(m => {
    const out = [];
    for (const a of pool) for (const b of pool) for (const c of pool) {
      if (a === b || b === c || a === c) continue;
      const t = [0, 0, 0, 0, 0];
      [a, b, c].forEach((s, i) => { t[s] = 3 * (m.pts[i] + 1) + (s === 0 ? 3 : 0); });
      out.push(t);
    }
    return out;
  });
  for (const r0 of rows[0]) for (const r1 of rows[1]) for (const r2 of rows[2]) {
    const t = r0.map((v, i) => v + r1[i] + r2[i]);
    if (t[1] > 20 || 20 + t[3] > 40) continue;
    if (t[1] < 17 || 20 + t[3] < 37) continue;
    best = Math.max(best, damage(t, options));
  }
  equalDamage(result.damage, best);
});

test('defense mode: allowOverflow: true prioritizes 50% DEF; allowOverflow: false strictly prevents DEF/RES/ACC/CR_RES overflow', () => {
  const moves = [
    { pts: [7, 5, 2], locks: [null, null, null] },
    { pts: [7, 5, 2], locks: [null, null, null] },
    { pts: [7, 5, 2], locks: [null, null, null] },
    { pts: [7, 5, 2], locks: [null, null, null] },
    { pts: [7, 5, 2], locks: [null, null, null] },
  ];
  const baseDefOpt = {
    objective: 'defense', mode: 'fixed', tree: true, baseAtk: 10_000, baseHp: 50_000,
    enemyPierce: 50, enemyCR: 100, enemyCD: 110, defTarget: 0, resTarget: 50, useAccuracy: true, accTarget: 50,
  };
  const full = solve(moves, null, { ...baseDefOpt, allowOverflow: true });
  assert.equal(full.feasible, true);
  assert.equal(full.defPct, 50);
  assert.equal(full.resPct, 50);
  assert.equal(full.accPct, 50);
  assert.ok(full.defRaw > full.defPct);
  assert.ok(full.resRaw > full.resPct);
  assert.ok(full.accRaw > full.accPct);

  // 默认最优防御（无额外抗性/准度硬要求）开启允许溢出时，优先将暴击抗性拉满至 >= 100%（允许 102% 溢出）
  const fullBestDef = solve(moves, null, { ...baseDefOpt, resTarget: 0, useAccuracy: false, allowOverflow: true });
  assert.equal(fullBestDef.feasible, true);
  assert.equal(fullBestDef.defPct, 50);
  assert.ok(fullBestDef.critResPct >= 100, `expected critResPct >= 100, got ${fullBestDef.critResPct}`);
  assert.equal(fullBestDef.effectiveCR, 0);

  const noOver = solve(moves, null, { ...baseDefOpt, defTarget: 50, allowOverflow: false });
  assert.equal(noOver.feasible, true);
  assert.equal(noOver.overflowFallback, false);
  // Check raw gear sums never exceed game caps
  const raw = { 10: 15, 11: 0, 12: 0, 7: 0 };
  for (const row of noOver.plan) {
    for (const [stat, pts] of row) {
      if (stat in raw) raw[stat] += 3 * (pts + 1) + (stat === 11 ? 3 : 0);
    }
  }
  assert.ok(raw[10] <= 50, `DEF overflowed: ${raw[10]}`);
  assert.ok(raw[11] <= 100, `CR_RES overflowed: ${raw[11]}`);
  assert.ok(raw[12] <= 50, `RES overflowed: ${raw[12]}`);
  assert.ok(raw[7] <= 50, `ACC overflowed: ${raw[7]}`);
});

test('allowOverflow: false falls back cleanly when locked moves already force overflow', () => {
  const moves = [
    { pts: [18, 0, 0], locks: [1, null, null] }, // locked 57% piercing > 50%
  ];
  const res = solve(moves, null, { ...attack, crTarget:40, allowOverflow: false });
  assert.ok(res);
  assert.equal(res.overflowFallback, true);
  assert.equal(res.feasible, false);
  assert.equal(res.piercePct, 57);
});

test('attack mode never substitutes a piercing-only success for an unreachable full-crit target', () => {
  // Only one CR line per move: 20 base + 3 × 24 = 92, even if all overflow caps relax.
  const moves = [
    { pts: [7, 5, 2], locks: [null, null, null] },
    { pts: [7, 5, 2], locks: [null, null, null] },
    { pts: [7, 5, 2], locks: [null, null, null] },
  ];
  const res = solve(moves, null, { ...attack, allowOverflow: true });
  assert.ok(res);
  assert.equal(res.feasible, false);
  assert.equal(res.fixedStatus,'full-crit-infeasible');
  assert.equal(res.plan,null);
});

test('no-crit branch defaults to zero crit target and fills leftover points into utility', () => {
  const moves = Array.from({ length: 5 }, () => ({ pts: [5, 5, 4], locks: [null, null, null] }));
  const base = {
    ...attack, tree: true, noCritTree: true, crTarget: 0, allowOverflow: true,
  };
  const result = solve(moves, null, base);
  assert.ok(result);
  assert.equal(result.crPct, 5);
  assert.equal(result.cdPct, 20);
  const stats = result.plan.flat().map(([stat]) => stat);
  assert.ok(!stats.includes(2), 'no crit damage rolls by default');
  assert.ok(!stats.includes(3), 'no crit rate rolls by default');
  assert.ok(stats.some(stat => stat >= 5 && stat <= 8), 'leftover points should go to utility');
  assert.ok(result.accuracyPct > 0 || result.meterPct > 0, 'accuracy or meter should absorb spare points');
  assert.ok(result.accuracyPct <= 50, `accuracy should stay capped, got ${result.accuracyPct}`);
  assert.ok(result.meterPct <= 100, `meter should stay capped, got ${result.meterPct}`);

  const impossible = solve(moves, null, { ...base, crTarget: 100 });
  assert.equal(impossible.fixedStatus, 'full-crit-infeasible');
  assert.equal(impossible.plan, null);
  const forced = solve(moves, null, { ...base, crTarget: 35 });
  assert.ok(forced);
  assert.ok(forced.plan.flat().some(([stat]) => stat === 2 || stat === 3),
    'an explicit crit target should still allow crit rolls');
});

test('attack mode can require special cooldown, accuracy and meter gain', () => {
  const moves = [
    { pts: [5, 5, 4], locks: [null, null, null] },
    { pts: [5, 5, 4], locks: [null, null, null] },
    { pts: [5, 5, 4], locks: [null, null, null] },
    { pts: [5, 5, 4], locks: [null, null, null] },
    { pts: [5, 5, 4], locks: [null, null, null] },
  ];
  const base = { ...attack, allowOverflow: true };
  const constrained = solve(moves, null, {
    ...base, reqCooldown: 25, reqAccuracy: 50, reqMeter: 30,
  });
  assert.ok(constrained);
  assert.equal(constrained.feasible, true);
  assert.ok(constrained.cooldownPct >= 25, `cooldown ${constrained.cooldownPct}`);
  assert.ok(constrained.accuracyPct >= 50, `accuracy ${constrained.accuracyPct}`);
  assert.ok(constrained.meterPct >= 30, `meter ${constrained.meterPct}`);

  const free = solve(moves, null, base);
  assert.ok(free);
  assert.ok(constrained.damage < free.damage, 'utility requirements should cost some damage');
});

test('attack mode can require tag cooldown alongside damage and other utility', () => {
  const moves = Array.from({ length: 5 }, () => ({ pts: [5, 5, 4], locks: [null, null, null] }));
  const base = { ...attack, allowOverflow: true };
  const res = solve(moves, null, { ...base, reqTagCooldown: 25 });
  assert.ok(res);
  assert.equal(res.feasible, true);
  assert.ok(res.tagCooldownPct >= 25, `tag cooldown ${res.tagCooldownPct}`);
  assert.equal(res.plan.flat().some(([stat]) => stat === 13), true);
  const free = solve(moves, null, base);
  assert.ok(free);
  assert.ok(res.damage < free.damage, 'tag cooldown requirement should cost some damage');
});

test('piercing effectiveness is hard-capped at 50% even with a custom target', () => {
  const moves = [
    { pts: [4, 7, 3], locks: [5, null, null] },
    { pts: [4, 5, 2], locks: [5, null, null] },
    { pts: [6, 5, 6], locks: [null, 5, null] },
    { pts: [0, 3, 6], locks: [5, null, null] },
    { pts: [0, 7, 6], locks: [null, 5, null] },
  ];
  const capped = solve(moves, null, { ...attack, pierceTarget: 50, allowOverflow: true });
  const custom = solve(moves, null, { ...attack, pierceTarget: 100, allowOverflow: true });
  assert.ok(capped && custom);
  assert.ok(capped.effectivePierce <= 50, `expected effective pierce <= 50, got ${capped.effectivePierce}`);
  assert.equal(custom.effectivePierce, 50);
  assert.equal(custom.effectiveDef, 25);
  assert.equal(custom.damage, capped.damage);
});

test('defense mode can opt out of crit resistance allocation', () => {
  const moves = Array.from({ length: 5 }, () => ({ pts: [7, 5, 2], locks: [null, null, null] }));
  const base = {
    objective: 'defense', mode: 'fixed', tree: true, baseAtk: 10_000, baseHp: 50_000,
    enemyPierce: 50, enemyCR: 100, enemyCD: 110, defTarget: 0, resTarget: 0,
    useAccuracy: false, allowOverflow: true,
  };
  const withRes = solve(moves, null, base);
  const noRes = solve(moves, null, { ...base, noCritRes: true });
  assert.ok(withRes && noRes);
  assert.ok(withRes.critResPct > 0);
  assert.equal(noRes.critResPct, 0);
  assert.equal(noRes.effectiveCR, 100);
  assert.ok(noRes.ehp < withRes.ehp);
});


test('full skill tree contributes 15% base tag cooldown to targets and results', () => {
  const { tagCooldownBase } = require('../src/solver.js');
  assert.equal(tagCooldownBase(true), 15);
  assert.equal(tagCooldownBase(false), 0);
  const moves = Array.from({ length: 5 }, () => ({ pts: [5, 5, 4], locks: [null, null, null] }));
  const base = { ...attack, crTarget:50, allowOverflow: true, reqTagCooldown: 15 };
  const withTree = solve(moves, null, { ...base, tree: true });
  assert.ok(withTree);
  assert.equal(withTree.tagCooldownPct, 15);
  assert.equal(withTree.plan.flat().some(([stat]) => stat === 13), false);

  const noTree = solve(moves, null, { ...base, tree: false });
  assert.ok(noTree);
  assert.ok(noTree.tagCooldownPct >= 15);
  assert.equal(noTree.plan.flat().some(([stat]) => stat === 13), true);

  const higher = solve(moves, null, { ...base, tree: true, reqTagCooldown: 30 });
  assert.ok(higher);
  assert.ok(higher.tagCooldownPct >= 30, `tag cooldown ${higher.tagCooldownPct}`);
});

test('element bonus total is capped at 50% in results and damage', () => {
  const moves = Array.from({ length: 5 }, () => ({
    pts: [5, 5, 4], cur: [4, 5, 6], locks: [true, true, true],
  }));
  const guest = { pts: [5, 5, 4], cur: [4, 5, 6], locks: [true, true, true] };
  const result = solve(moves, guest, {
    ...attack, mode: 'retake', tree: true, allowOverflow: true, useEB: true,
    reqTagCooldown: 0, requireRetakeTargets: false,
  });
  assert.ok(result);
  assert.equal(result.baseline.ebPct, 50);
  assert.ok(result.baseline.ebRawPct > 50, `raw EB ${result.baseline.ebRawPct}`);

  const free = solve(Array.from({ length: 5 }, () => ({ pts: [5, 5, 4], locks: [null, null, null] })), null, {
    ...attack, tree: true, allowOverflow: true, useEB: true,
  });
  assert.ok(free);
  assert.ok(free.ebPct <= 50);
  assert.ok(free.ebRawPct <= 50, `solver allocated over-cap EB ${free.ebRawPct}`);
});

test('elemental advantage target decides how much Element Bonus the plan may use', () => {
  const moves = Array.from({ length: 5 }, () => ({ pts: [5, 5, 4], locks: [null, null, null] }));
  const base = { ...attack, mode: 'fixed', tree: true, allowOverflow: true };
  const hasEB = result => result.plan.flat().some(([stat]) => stat === 4);

  const off = solve(moves, null, { ...base, useEB: false });
  assert.equal(off.ebPct, 0, '0 means Element Bonus is not counted');
  assert.equal(hasEB(off), false, 'no Element Bonus affixes when the target is 0');

  const twenty = solve(moves, null, { ...base, useEB: true, ebTarget: 20 });
  assert.equal(twenty.ebPct, 20, 'the free 20% baseline alone meets a 20% target');
  assert.equal(hasEB(twenty), false, 'a 20% target must not spend affixes on Element Bonus');

  const thirtyFive = solve(moves, null, { ...base, useEB: true, ebTarget: 35 });
  assert.ok(thirtyFive.ebPct <= 35 && thirtyFive.ebPct >= 20, `35% cap budgets EB, got ${thirtyFive.ebPct}`);

  const capped = solve(moves, null, { ...base, useEB: true, ebTarget: 80 });
  assert.ok(capped.ebPct <= 50, 'inputs above the game cap never print more than 50%');
  assert.ok(capped.ebRawPct <= 50, 'inputs above the game cap never allocate past 50%');
  assert.ok(capped.ebPct >= thirtyFive.ebPct, 'a larger budget never shrinks the counted bonus');

  const partial = solve(moves, null, { ...base, useEB: true, ebTarget: 10 });
  assert.equal(partial.ebPct, 10, 'a sub-baseline target only counts that much advantage');
  assert.equal(hasEB(partial), false, 'a sub-baseline target leaves no room for affixes');
});

test('no-crit branch only loses 16 ATK, 15 crit rate and 15 crit damage', () => {
  const { critBase, cooldownBase, tagCooldownBase } = require('../src/solver.js');
  assert.deepEqual(critBase(true, false), [20, 35]);
  assert.deepEqual(critBase(true, true), [5, 20]);
  assert.deepEqual(critBase(false, true), [5, 20]);
  // The cooldown reductions belong to the full tree and are unchanged by the no-crit branch.
  assert.equal(cooldownBase(true), 15);
  assert.equal(tagCooldownBase(true), 15);
});

test('special and tag cooldown cap total reduction at 50% including the full-tree base', () => {
  const { COOLDOWN_CAP, TAG_COOLDOWN_CAP, ELEMENT_CAP } = require('../src/solver.js');
  assert.equal(COOLDOWN_CAP, 50);
  assert.equal(TAG_COOLDOWN_CAP, 50);
  assert.equal(ELEMENT_CAP, 50);
  const moves = Array.from({ length: 5 }, () => ({ pts: [5, 5, 4], locks: [null, null, null] }));
  const base = { ...attack, crTarget: 50, allowOverflow: true, unifiedPlanning: true, maxOverflow: 3 };
  for (const [label, field, totalField] of [
    ['special cooldown', 'reqCooldown', 'cooldownPct'],
    ['tag cooldown', 'reqTagCooldown', 'tagCooldownPct'],
  ]) {
    for (const tree of [true, false]) {
      const over = solve(moves, null, { ...base, tree, [field]: 51 });
      assert.equal(over.fixedStatus, 'infeasible', `${label} above 50% must be infeasible (tree=${tree})`);
      assert.equal(over.plan, null);
      const capped = solve(moves, null, { ...base, tree, [field]: 50 });
      assert.equal(capped.feasible, true, `${label} at 50% should be feasible (tree=${tree})`);
      assert.ok(capped[totalField] >= 50, `${label} target should reach the cap, got ${capped[totalField]}`);
      assert.ok(capped[totalField] <= 51, `${label} may overshoot the cap by at most one 3% step`);
    }
  }
});

test('crit damage caps at 200% total including the skill-tree base', () => {
  const { CRIT_DAMAGE_CAP, evaluateAttack } = require('../src/solver.js');
  assert.equal(CRIT_DAMAGE_CAP, 200);
  const base = { tree: true, baseAtk: 10_000, enemyDef: 0, pierceTarget: 0, crTarget: 0, precision: true };
  const rich = evaluateAttack([0, 0, 300, 0, 0], base);
  assert.equal(rich.cdPct, 335, 'raw panel value stays available for overflow display');
  assert.equal(rich.effectiveCD, 200);
  assert.equal(rich.damage, evaluateAttack([0, 0, 165, 0, 0], base).damage);

  const noTree = evaluateAttack([0, 0, 300, 0, 0], { ...base, tree: false });
  assert.equal(noTree.effectiveCD, 200);
  assert.equal(noTree.damage, evaluateAttack([0, 0, 180, 0, 0], { ...base, tree: false }).damage);

  const moves = [0, 1, 2].map(() => ({ pts: [100, 0, 0], locks: [null, null, null] }));
  const result = solve(moves, null, { ...attack, ...base, allowOverflow: true });
  assert.equal(result.feasible, true);
  assert.equal(result.effectiveCD, 200);
  assert.ok(result.cdPct > 200, `raw CD ${result.cdPct}`);
  assert.equal(result.damage, 215_400);
});

test('crit rate targets cap at 100% and block/meter requirements reject values above 100%', () => {
  const moves = [5, 5, 5, 5, 5].map(() => ({ pts: [7, 5, 2], locks: [null, null, null] }));
  const full = solve(moves, null, { ...attack, allowOverflow: true });
  const clamped = solve(moves, null, { ...attack, crTarget: 150, allowOverflow: true });
  assert.equal(clamped.damage, full.damage);
  assert.equal(clamped.crPct, full.crPct);
  assert.equal(clamped.effectiveCR, 100);
  assert.ok(clamped.crPct <= 103, `CR overflow must stay within the bounded grid, got ${clamped.crPct}`);
  assert.equal(solve(moves, null, { ...attack, reqMeter: 101 }).fixedStatus, 'infeasible');
  assert.equal(solve(moves, null, { ...attack, reqBlock: 101 }).fixedStatus, 'infeasible');
});

test('full skill tree contributes 15% base special cooldown to targets and results', () => {
  const { cooldownBase } = require('../src/solver.js');
  assert.equal(cooldownBase(true), 15);
  assert.equal(cooldownBase(false), 0);
  const moves = Array.from({ length: 5 }, () => ({ pts: [5, 5, 4], locks: [null, null, null] }));
  const base = { ...attack, crTarget:50, allowOverflow: true, reqCooldown: 15 };
  const withTree = solve(moves, null, { ...base, tree: true });
  assert.ok(withTree);
  assert.equal(withTree.cooldownPct, 15);
  assert.equal(withTree.plan.flat().some(([stat]) => stat === 5), false);

  const noTree = solve(moves, null, { ...base, tree: false });
  assert.ok(noTree);
  assert.ok(noTree.cooldownPct >= 15);
  assert.equal(noTree.plan.flat().some(([stat]) => stat === 5), true);

  const higher = solve(moves, null, { ...base, tree: true, reqCooldown: 25 });
  assert.ok(higher);
  assert.ok(higher.cooldownPct >= 25, `cooldown ${higher.cooldownPct}`);
});

function verifyKitStructure(moves, guest, result) {
  const validIds = new Set(STAT_IDS);
  const rows = [...moves, ...(guest ? [guest] : [])];
  const plans = [...result.plan, ...(result.guest ? [result.guest.arr] : [])];
  assert.equal(plans.length, rows.length);
  plans.forEach((arr, idx) => {
    const move = rows[idx];
    assert.equal(arr.length, 3);
    const stats = arr.map(([s]) => s);
    assert.equal(new Set(stats).size, 3, `move ${idx} produced duplicate stats: ${stats}`);
    for (let slot = 0; slot < 3; slot++) {
      assert.ok(validIds.has(stats[slot]), `invalid stat id ${stats[slot]}`);
      assert.equal(arr[slot][1], move.pts[slot]);
      if (Array.isArray(move.locks)) {
        if (move.locks[slot] === true && move.cur?.[slot] != null) {
          assert.equal(stats[slot], move.cur[slot]);
        } else if (typeof move.locks[slot] === 'number') {
          assert.equal(stats[slot], move.locks[slot]);
        }
      }
    }
  });
}

test('retake tiers satisfy budget, cost honesty, and monotonic optimality invariants', () => {
  const moves = [
    { pts: [6, 5, 4], cur: [9, 10, 11], locks: [false, false, false] },
    { pts: [7, 4, 3], cur: [0, 2, 12], locks: [true, false, false] },
    { pts: [5, 5, 4], cur: [1, 3, 6], locks: [false, false, false] },
    { pts: [8, 3, 3], cur: [7, 9, null], locks: [false, false, false] },
    { pts: [6, 4, 4], cur: [5, 8, 11], locks: [false, false, false] },
  ];
  const guest = { pts: [8, 6, 5], cur: [9, 10, 12], locks: [false, false, false] };
  const configs = [
    [moves.slice(0, 3), guest, {
      objective: 'attack', mode: 'retake', costMetric: 'steps', tree: true, baseAtk: 12_000,
      enemyDef: 50, pierceTarget: 30, crTarget: 60, useEB: true, allowOverflow: true,
      reqCooldown: 25, reqTagCooldown: 15, requireRetakeTargets: true,
    }],
    [moves, guest, {
      objective: 'attack', mode: 'retake', costMetric: 'slots', tree: true, baseAtk: 12_000,
      enemyDef: 50, pierceTarget: 50, crTarget: 100, useEB: true, allowOverflow: false,
      requireRetakeTargets: true,
    }],
    [moves, guest, {
      objective: 'defense', mode: 'retake', costMetric: 'steps', tree: true, baseHp: 60_000,
      enemyPierce: 50, enemyCR: 100, enemyCD: 110, defTarget: 50, resTarget: 50,
      useAccuracy: true, accTarget: 50, allowOverflow: false,
    }],
  ];

  for (const [mSet, gSet, options] of configs) {
    const field = options.objective === 'defense' ? 'ehp' : 'damage';
    const res = solve(mSet, gSet, options);
    assert.ok(res && res.tiers.length >= 1);
    assert.equal(res.baseline.cost, 0);
    verifyKitStructure(mSet, gSet, res.baseline);

    let prevScore = -Infinity;
    let firstOptIndex = -1;
    const finalScore = res.tiers.at(-1)[field];
    res.tiers.forEach((tier, budget) => {
      if (!tier) return;
      if (budget === 0) assert.equal(tier.cost, 0);
      assert.ok(tier.cost <= budget, `tier ${budget} cost ${tier.cost} exceeded budget`);
      verifyKitStructure(mSet, gSet, tier);

      let measuredCost = 0;
      mSet.forEach((m, i) => {
        measuredCost += retakeChanges(m.cur || [null, null, null], tier.plan[i])[options.costMetric];
      });
      measuredCost += retakeChanges(gSet.cur || [null, null, null], tier.guest.arr)[options.costMetric];
      assert.equal(measuredCost, tier.cost, `tier ${budget} reported cost ${tier.cost} != measured ${measuredCost}`);

      assert.ok(tier[field] >= prevScore - 1e-7, `tier ${budget} regressed: ${tier[field]} < ${prevScore}`);
      prevScore = Math.max(prevScore, tier[field]);
      if (firstOptIndex < 0 && Math.abs(tier[field] - finalScore) < 1e-7) firstOptIndex = budget;
    });
    assert.equal(firstOptIndex, res.tiers.length - 1, 'last tier should be the cheapest budget achieving optimum');
  }
});

test('solver is move-permutation invariant and strictly deterministic across interleaved calls', () => {
  const baseMoves = [
    { pts: [6, 5, 4], cur: [0, 1, 3], locks: [true, false, false] },
    { pts: [7, 4, 3], cur: [0, 2, 3], locks: [false, false, false] },
    { pts: [5, 5, 4], cur: [9, 10, 11], locks: [false, true, false] },
    { pts: [8, 3, 3], cur: [0, 3, 5], locks: [false, false, false] },
    { pts: [6, 4, 4], cur: [2, 3, 6], locks: [false, false, false] },
  ];
  const guest = { pts: [8, 6, 5], cur: [9, 10, 12], locks: [false, false, false] };
  const guestFixed = { pts: guest.pts, locks: [null, null, null] };
  const perms = [
    [0, 1, 2, 3, 4],
    [4, 3, 2, 1, 0],
    [2, 0, 4, 1, 3],
  ];

  const fixedOpts = {
    objective: 'attack', mode: 'fixed', tree: true, baseAtk: 12_000,
    enemyDef: 50, pierceTarget: 50, crTarget: 100, useEB: true, allowOverflow: false,
  };
  const utilOpts = {
    ...fixedOpts, allowOverflow: true,
    reqCooldown: 25, reqTagCooldown: 15, reqAccuracy: 20, reqMeter: 20,
  };
  const utilBase = baseMoves.slice(0, 4).map(m => ({ pts: m.pts, locks: [null, null, null] }));
  const retakeOpts = {
    ...fixedOpts, mode: 'retake', costMetric: 'steps', requireRetakeTargets: true,
  };
  const defOpts = {
    objective: 'defense', mode: 'retake', costMetric: 'steps', tree: true, baseHp: 60_000,
    enemyPierce: 50, enemyCR: 100, enemyCD: 110, defTarget: 50, resTarget: 50,
    useAccuracy: true, accTarget: 50, allowOverflow: true,
  };

  const fixedFirst = solve(baseMoves.map(m => ({ pts: m.pts, locks: [null, null, null] })), guestFixed, fixedOpts);
  const utilFirst = solve(utilBase, null, utilOpts);
  const retakeFirst = solve(baseMoves, guest, retakeOpts);
  const defFirst = solve(baseMoves, guest, defOpts);

  for (const perm of perms) {
    const pMovesFixed = perm.map(i => ({ pts: baseMoves[i].pts, locks: [null, null, null] }));
    const pMovesRetake = perm.map(i => baseMoves[i]);
    const pUtilFixed = perm.filter(i => i < 4).map(i => ({ pts: baseMoves[i].pts, locks: [null, null, null] }));

    const fRes = solve(pMovesFixed, guestFixed, fixedOpts);
    equalDamage(fRes.damage, fixedFirst.damage);
    assert.equal(fRes.feasible, fixedFirst.feasible);
    verifyKitStructure(pMovesFixed, guestFixed, fRes);

    const uRes = solve(pUtilFixed, null, utilOpts);
    equalDamage(uRes.damage, utilFirst.damage);
    assert.equal(uRes.feasible, utilFirst.feasible);
    verifyKitStructure(pUtilFixed, null, uRes);

    const dRes = solve(pMovesRetake, guest, defOpts);
    assert.equal(dRes.tiers.length, defFirst.tiers.length);
    equalDamage(dRes.tiers.at(-1).ehp, defFirst.tiers.at(-1).ehp);

    const rRes = solve(pMovesRetake, guest, retakeOpts);
    assert.equal(rRes.tiers.length, retakeFirst.tiers.length);
    rRes.tiers.forEach((tier, k) => {
      const refTier = retakeFirst.tiers[k];
      assert.equal(!!tier, !!refTier);
      if (refTier) {
        equalDamage(tier.damage, refTier.damage);
        assert.equal(tier.cost, refTier.cost);
      }
    });
  }

  assert.deepEqual(solve(baseMoves, guest, retakeOpts).tiers.map(t => t && [t.damage, t.cost]),
    retakeFirst.tiers.map(t => t && [t.damage, t.cost]));
  equalDamage(solve(utilBase, null, utilOpts).damage, utilFirst.damage);
});

test('seeded pseudo-random retake and 4-utility brute-force suites match exact optima', () => {
  let rngState = 0x5f3759df;
  const nextInt = mod => {
    rngState ^= rngState << 13;
    rngState ^= rngState >>> 17;
    rngState ^= rngState << 5;
    return (rngState >>> 0) % mod;
  };
  const distinctCur = () => {
    const pool = Array.from({ length: 13 }, (_, i) => i);
    const out = [];
    for (let i = 0; i < 3; i++) {
      out.push(pool.splice(nextInt(pool.length), 1)[0]);
    }
    return out;
  };

  function assertRetakeOrInfeasible(tiers, expected, field) {
    if (expected.at(-1) === -Infinity) {
      assert.equal(tiers.length, 0);
      return;
    }
    const cheapestOptimum = expected.indexOf(expected.at(-1));
    assert.equal(tiers.length, cheapestOptimum + 1);
    tiers.forEach((tier, budget) => {
      if (expected[budget] === -Infinity) {
        assert.equal(tier, null, `Expected null plan at infeasible budget ${budget}`);
        return;
      }
      assert.ok(tier, `Expected a plan at feasible budget ${budget}`);
      assert.ok(tier.cost <= budget, `Plan cost ${tier.cost} exceeds budget ${budget}`);
      assert.ok(Math.abs(tier[field] - expected[budget]) < 1e-7,
        `Budget ${budget}: expected ${field} ${expected[budget]}, got ${tier[field]}`);
    });
  }

  for (let tc = 0; tc < 8; tc++) {
    const defense = tc % 2 === 1;
    const useAccuracy = nextInt(2) === 1;
    const costMetric = nextInt(2) === 0 ? 'steps' : 'slots';
    const keepGuest = nextInt(2) === 1;
    const allowOverflow = nextInt(2) === 1;

    const makeMove = () => {
      const cur = distinctCur();
      const lockCount = nextInt(2) + 1;
      const locks = [true, true, true];
      for (let k = 0; k < 3 - lockCount; k++) locks[nextInt(3)] = false;
      return { pts: [nextInt(5), nextInt(5), nextInt(5)], cur, locks };
    };
    const moves = [makeMove(), makeMove()];
    const guest = makeMove();

    if (defense) {
      const options = {
        objective: 'defense', mode: 'retake', costMetric, keepGuest, tree: true, baseHp: 50_000,
        enemyPierce: 50, enemyCR: 100, enemyCD: 110, defTarget: 15, resTarget: 0,
        useAccuracy, accTarget: useAccuracy ? 6 : 0, allowOverflow,
      };
      const expected = exhaustiveRetakeScores(moves, guest, options, ([def, critRes, hp, res, acc]) => {
        if (allowOverflow === false) {
          if (15 + def > 50 || critRes > 100 || res > 50 || (useAccuracy && acc > 50)) return -Infinity;
        }
        if (useAccuracy && acc < (allowOverflow === false ? 4 : 6)) return -Infinity;
        const effectiveDef = Math.min(50, 15 + def) * 0.5;
        const enemyCrit = Math.max(0, 100 - critRes) / 100;
        return options.baseHp * (1 + hp / 100) / ((1 - effectiveDef / 100) * (1 + enemyCrit * 1.1));
      });
      const res = solve(moves, guest, options);
      equalDamage(res.baseline.ehp, exhaustiveRetakeScores(moves, guest, options, ([def, critRes, hp]) => {
        const effectiveDef = Math.min(50, 15 + def) * 0.5;
        const enemyCrit = Math.max(0, 100 - critRes) / 100;
        return options.baseHp * (1 + hp / 100) / ((1 - effectiveDef / 100) * (1 + enemyCrit * 1.1));
      })[0]);
      assertRetakeOrInfeasible(res.tiers, expected, 'ehp');
    } else {
      const options = {
        ...attack, mode: 'retake', costMetric, keepGuest, allowOverflow, useEB: nextInt(2) === 1,
        pierceTarget: 12, crTarget: 32, requireRetakeTargets: true,
      };
      const expected = exhaustiveRetakeScores(moves, guest, options, totals => {
        const p = totals[1], cr = 20 + totals[3];
        if (p < 9 || cr < 29) return -Infinity;
        if (allowOverflow === false && (p > 12 || cr > 32)) return -Infinity;
        return damage(totals, options);
      });
      const res = solve(moves, guest, options);
      assertRetakeOrInfeasible(res.tiers, expected, 'damage');
    }
  }

  // Brute-force check for 3 moves with all 4 attack utility targets enabled simultaneously
  const uMoves = [
    { pts: [4, 5, 2], locks: [null, null, null] },
    { pts: [3, 6, 1], locks: [null, null, null] },
    { pts: [5, 2, 4], locks: [null, null, null] },
  ];
  const uOpts = {
    ...attack, pierceTarget: 20, crTarget: 38, allowOverflow: true,
    reqCooldown: 24, reqTagCooldown: 9, reqAccuracy: 12, reqMeter: 12,
  };
  const uPool = [0, 1, 2, 3, 5, 6, 7, 13];
  const rowConfigs = uMoves.map(m => {
    const out = [];
    for (const a of uPool) for (const b of uPool) for (const c of uPool) {
      if (a === b || b === c || a === c) continue;
      const dmg = [0, 0, 0, 0, 0];
      let cd = 0, meter = 0, acc = 0, tag = 0;
      [a, b, c].forEach((s, i) => {
        const v = 3 * (m.pts[i] + 1) + (s === 0 ? 3 : 0);
        if (s < 5) dmg[s] = v;
        else if (s === 5) cd = v;
        else if (s === 6) meter = v;
        else if (s === 7) acc = v;
        else if (s === 13) tag = v;
      });
      out.push({ dmg, cd, meter, acc, tag });
    }
    return out;
  });
  let bestUtilDmg = -Infinity;
  for (const r0 of rowConfigs[0]) for (const r1 of rowConfigs[1]) for (const r2 of rowConfigs[2]) {
    if (15 + r0.cd + r1.cd + r2.cd < uOpts.reqCooldown) continue;
    if (15 + r0.tag + r1.tag + r2.tag < uOpts.reqTagCooldown) continue;
    if (r0.acc + r1.acc + r2.acc < uOpts.reqAccuracy) continue;
    if (r0.meter + r1.meter + r2.meter < uOpts.reqMeter) continue;
    const p = r0.dmg[1] + r1.dmg[1] + r2.dmg[1];
    const cr = 20 + r0.dmg[3] + r1.dmg[3] + r2.dmg[3];
    if (p < uOpts.pierceTarget || cr < uOpts.crTarget) continue;
    const tot = r0.dmg.map((v, i) => v + r1.dmg[i] + r2.dmg[i]);
    bestUtilDmg = Math.max(bestUtilDmg, damage(tot, uOpts));
  }
  const uRes = solve(uMoves, null, uOpts);
  assert.ok(uRes && uRes.feasible);
  equalDamage(uRes.damage, bestUtilDmg);
});

test('allowOverflow: false retake does not Pareto-prune smaller rolls needed to fit cap', () => {
  const moves = [
    { pts: [3, 0, 2], cur: [1, 0, 2], locks: [true, false, true] },
    { pts: [1, 0, 4], cur: [3, 10, 8], locks: [true, true, false] },
  ];
  const guest = { pts: [3, 2, 2], cur: [5, 6, 9], locks: [false, false, true] };
  const opts = {
    objective: 'attack', mode: 'retake', costMetric: 'slots', keepGuest: false,
    allowOverflow: false, tree: true, baseAtk: 10_000, enemyDef: 50,
    pierceTarget: 12, crTarget: 32, useEB: true, requireRetakeTargets: true,
  };
  const expected = exhaustiveRetakeScores(moves, guest, opts, totals => {
    const p = totals[1], cr = 20 + totals[3];
    if (p < 9 || cr < 29 || p > 12 || cr > 32) return -Infinity;
    return damage(totals, opts);
  });
  const res = solve(moves, guest, opts);
  equalDamage(res.tiers[1].damage, expected[1]); // 8126.14656 vs buggy 585cd52's 7577.472
});

test('legacy retake ladder requires every exact target and treats blank slots as estimates',()=>{
  const o={ ...attack, mode:'retake', retakeFullTargets:true, requireRetakeTargets:false,
    enemyDef:0, crTarget:0, pierceTarget:18, reqAccuracy:9, allowOverflow:true };
  const moves=[{pts:[5,2,4],cur:[0,7,2],locks:[false,true,true]}];
  const r=solve(moves,null,o);
  assert.equal(r.retakeStatus,'optimal');
  assert.equal(r.baseline.feasible,false);
  assert.equal(r.tiers[0],null);
  assert.equal(r.tiers[1].piercePct,18);
  assert.equal(r.tiers[1].accuracyPct,9);
  assert(r.tiers.filter(Boolean).every(p=>p.feasible));
  const blocked=solve(moves,null,{...o,pierceTarget:19,allowOverflow:false});
  assert.equal(blocked.retakeStatus,'infeasible','do not use the old 3-point tolerance');
  assert.equal(blocked.tiers.length,0);
  const partial=solve([{...moves[0],cur:[null,7,2]}],null,o);
  assert.equal(partial.incomplete,true);
  assert.equal(partial.tiers[0].feasible,true);
  assert.equal(partial.tiers[0].piercePct,18);
});

test('default maxOverflow (<= 3%) bounds overflow in both fixed and retake modes and maximizes ATK/DEF', () => {
  // Fixed attack: 3 moves with points that can either stay <= 53% pierce / <= 103% CR or overflow heavily
  const fixedMoves = [[8, 4, 2], [7, 5, 2], [6, 5, 3], [5, 5, 4], [7, 4, 3]]
    .map(pts => ({ pts, locks: [null, null, null] }));
  const fixedRes = solve(fixedMoves, null, {
    ...attack, tree: true, pierceTarget: 50, crTarget: 100, maxOverflow: 3,
  });
  assert.ok(fixedRes);
  assert.equal(fixedRes.overflowFallback, false);
  assert.ok(fixedRes.piercePct <= 53, `expected pierce <= 53, got ${fixedRes.piercePct}`);
  assert.ok(fixedRes.crPct <= 103, `expected CR <= 103, got ${fixedRes.crPct}`);

  // Retake attack: existing build overflows pierce (60%), budget >= 1 brings it within <= 53%
  const retakeMoves = [
    { pts: [7, 4, 3], cur: [1, 3, 0], locks: [false, false, false] }, // 24% pierce
    { pts: [7, 4, 3], cur: [1, 3, 0], locks: [false, false, false] }, // 24% pierce
    { pts: [4, 4, 3], cur: [1, 2, 0], locks: [false, false, false] }, // 15% pierce -> total 63% pierce!
  ];
  const retakeRes = solve(retakeMoves, null, {
    ...attack, mode: 'retake', tree: true, pierceTarget: 50, crTarget: 100, maxOverflow: 3,
  });
  assert.ok(retakeRes);
  assert.equal(retakeRes.overflowFallback, false);
  const bestTier = retakeRes.tiers.at(-1);
  assert.ok(bestTier, 'expected an optimal retake tier within <= 3% overflow');
  assert.ok(bestTier.piercePct <= 53, `expected retake pierce <= 53, got ${bestTier.piercePct}`);
  assert.ok(bestTier.crPct <= 103, `expected retake CR <= 103, got ${bestTier.crPct}`);
});

test('maxOverflow: 3 falls back cleanly with overflowFallback when locked moves force > 3% overflow', () => {
  const lockedMoves = [
    { pts: [9, 2, 1], cur: [1, 0, 2], locks: [true, false, false] }, // locked 30% pierce
    { pts: [9, 2, 1], cur: [1, 0, 2], locks: [true, false, false] }, // locked 30% pierce -> 60% locked (> 53%)
  ];
  const fixedFb = solve(lockedMoves.map(m => ({ pts: m.pts, locks: [1, null, null] })), null, {
    ...attack, tree: true, pierceTarget: 50, crTarget: 40, maxOverflow: 3,
  });
  assert.ok(fixedFb);
  assert.equal(fixedFb.overflowFallback, true);
  assert.equal(fixedFb.piercePct, 60);

  const retakeFb = solve(lockedMoves, null, {
    ...attack, mode: 'retake', tree: true, pierceTarget: 50, crTarget: 100, maxOverflow: 3,
  });
  assert.ok(retakeFb);
  assert.equal(retakeFb.overflowFallback, true);
  assert.ok(retakeFb.tiers.length > 0);
  assert.equal(retakeFb.tiers.at(-1).piercePct, 60);
});

test('bounded defense checks raw DEF, RES, ACC and useful crit-resistance caps', () => {
  const moves = Array.from({ length: 5 }, () => ({pts:[7,5,2],locks:[null,null,null]}));
  const r = solve(moves,null,{objective:'defense',mode:'fixed',tree:true,baseHp:50_000,
    enemyPierce:50,enemyCR:100,enemyCD:110,defTarget:50,resTarget:50,
    useAccuracy:true,accTarget:50,maxOverflow:3});
  assert.equal(r.overflowFallback,false);
  assert.equal(r.feasible,true);
  for (const value of [r.defRaw,r.resRaw,r.accRaw]) assert(value>=50 && value<=53);
  assert(r.critResPct<=103);
});

test('best defense enforces page goals of 50% DEF and 100% crit resistance, with an explicit opt-out', () => {
  const moves = Array.from({ length: 5 }, () => ({ pts: [7, 5, 2], locks: [null, null, null] }));
  const page = {
    objective: 'defense', mode: 'fixed', tree: true, baseHp: 50_000,
    enemyPierce: 50, enemyCR: 100, enemyCD: 110,
    defTarget: 50, critResTarget: 100, resTarget: 50, useAccuracy: false, maxOverflow: 3,
  };
  const full = solve(moves, null, page);
  assert.equal(full.feasible, true);
  assert.equal(full.overflowFallback, false);
  assert.equal(full.defPct, 50);
  assert.ok(full.defRaw >= 50 && full.defRaw <= 53);
  assert.ok(full.critResPct >= 100 && full.critResPct <= 103);
  assert.equal(full.effectiveCR, 0);

  const noCritRes = solve(moves, null, { ...page, noCritRes: true, critResTarget: 0 });
  assert.equal(noCritRes.feasible, true);
  assert.equal(noCritRes.overflowFallback, false);
  assert.equal(noCritRes.defPct, 50);
  assert.equal(noCritRes.critResPct, 0);
  assert.ok(noCritRes.defRaw >= 50 && noCritRes.defRaw <= 53);

  // Strict no-overflow uses the nearest reachable 3% grid values instead of
  // silently overflowing or dropping the two goals.
  const strict = solve(moves, null, { ...page, maxOverflow: 0 });
  assert.equal(strict.feasible, true);
  assert.equal(strict.overflowFallback, false);
  assert.ok(strict.defRaw >= 48 && strict.defRaw <= 50);
  assert.ok(strict.critResPct >= 99 && strict.critResPct <= 100);

  const retakeMoves = moves.map(move => ({ ...move, cur: [9, 10, 11], locks: [false, false, false] }));
  const retake = solve(retakeMoves, null, {
    ...page, mode: 'retake', retakeFullTargets: true, requireRetakeTargets: true,
  });
  assert.equal(retake.retakeStatus, 'optimal');
  assert.ok(retake.tiers.length > 0);
  for (const tier of retake.tiers.filter(Boolean)) {
    assert.equal(tier.feasible, true);
    assert.equal(tier.defPct, 50);
    assert.ok(tier.critResPct >= 100 && tier.critResPct <= 103);
  }

  const retakeNoCritRes = solve(retakeMoves, null, {
    ...page, mode: 'retake', retakeFullTargets: true, requireRetakeTargets: true,
    noCritRes: true, critResTarget: 0,
  });
  assert.equal(retakeNoCritRes.retakeStatus, 'optimal');
  assert.equal(retakeNoCritRes.tiers.at(-1).defPct, 50);
  assert.equal(retakeNoCritRes.tiers.at(-1).critResPct, 0);
});

test('3-point overflow can round up a retake but never lowers a required goal', () => {
  const moves = [{pts:[5,2,4],cur:[0,7,2],locks:[false,true,true]}];
  const opt = {...attack,mode:'retake',retakeFullTargets:true,enemyDef:0,crTarget:0,
    pierceTarget:17,reqAccuracy:9,maxOverflow:3};
  const r = solve(moves,null,opt);
  assert.equal(r.retakeStatus,'optimal');
  assert.equal(r.overflowFallback,false);
  assert.equal(r.tiers[0],null);
  assert.equal(r.tiers[1].cost,1);
  assert.equal(r.tiers[1].piercePct,18);
  assert.equal(r.tiers[1].accuracyPct,9);
  assert(r.tiers.filter(Boolean).every(p=>p.feasible));
  for (const patch of [{pierceTarget:19},{reqAccuracy:10}]) {
    const blocked = solve(moves,null,{...opt,...patch});
    assert.deepEqual(blocked.tiers,[]);
    assert.equal(blocked.retakeStatus,'infeasible');
    assert.equal(blocked.overflowFallback,false);
  }
});

test('exact full-crit boundary: 99% is a miss, 100% is exact, +3 is preferred and the off switch never overflows', () => {
  const options = { ...attack, enemyDef:0, pierceTarget:0, maxOverflow:3, allowOverflow:true };
  // Use legal 14-/19-upgrade regular/guest totals. Baseline CR is 20%.
  const regular = (points) => points.map(p=>({pts:[p,14-p,0],locks:[3,0,2]}));
  const guest = p => ({pts:[p,19-p,0],locks:[3,0,2]});
  const cases = [
    [regular([7,7,7]),guest(3),100], // 20 + 72 + 8
    [regular([8,7,7]),guest(1),99],  // 20 + 75 + 4
    [regular([8,7,7]),guest(2),101], [regular([8,7,7]),guest(3),103],
    [regular([8,7,7]),guest(4),105],
  ];
  for (const [moves,g,raw] of cases) {
    const allowed = solve(moves,g,options);
    if(raw<100) { assert.equal(allowed.fixedStatus,'full-crit-infeasible'); assert.equal(allowed.plan,null); }
    else { assert.equal(allowed.feasible,true); assert.equal(allowed.crPct,raw); assert.equal(allowed.overflowFallback,raw>103); }
    const capped = solve(moves,g,{...options,allowOverflow:false,maxOverflow:0});
    if(raw<=100) { assert.equal(capped.crPct,raw); assert.equal(capped.feasible,raw===100);
      if (raw<100) assert.equal(capped.fixedStatus,'below-full-crit'); }
    else { assert.equal(capped.fixedStatus,'no-capped-plan'); assert.equal(capped.plan,null); }
  }
});

test('under-cap preview maximizes raw CR before damage; bounded search may use a filler on one row', () => {
  const opt = { ...attack, enemyDef:0, pierceTarget:0 };
  const moves = [5,5,5,5,5].map(p=>({pts:[p,p,4],locks:[null,null,null]}));
  // Each move can add 0, 15, or 18% CR. Enumerate all raw totals independently
  // of the search and verify the closest legal value before damage optimization.
  let raw=[20]; for (const row of moves) raw=[...new Set(raw.flatMap(x=>[x,...row.pts.map(p=>x+3*(p+1))]))];
  const closest=Math.max(...raw.filter(x=>x<=100)), smallestBound=raw.filter(x=>x>=100&&x<=103);
  const no = solve(moves,null,{...opt,allowOverflow:false,maxOverflow:0});
  assert.equal(no.crPct,closest); assert.equal(no.fixedStatus,'below-full-crit'); assert.equal(no.feasible,false);
  const yes = solve(moves,null,{...opt,allowOverflow:true,maxOverflow:3});
  assert.ok(smallestBound.includes(yes.crPct)); assert.equal(yes.feasible,true); assert.equal(yes.overflowFallback,false);
});

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { solve } = require('../src/solver.js');

const attack = {
  objective: 'attack', mode: 'fixed', tree: true, baseAtk: 10_000,
  enemyDef: 50, pierceTarget: 50, crTarget: 100,
};

function damage([atk, pierce, critDamage, critRate, eb], options) {
  const rate = options.precision ? 1 : Math.min(100, options.crTarget, 20 + critRate) / 100;
  const defense = options.deadeye ? 0 : options.enemyDef * (1 - Math.min(options.pierceTarget, pierce) / 100);
  const critHit = (1 + (35 + critDamage) / 100) * (options.deathMark ? 1.5 : 1);
  const element = options.useEB ? 1.2 + eb / 100 : 1;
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
      if (options.requireTargets && ((!options.deadeye && pierce < options.pierceTarget - 3) ||
          (!options.precision && 20 + cr < options.crTarget - 3))) return;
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
  const result = solve(moves, null, attack);
  assert.equal(result.feasible, true);
  assert.equal(result.piercePct, 51);
  equalDamage(result.damage, exhaustive(moves, { ...attack, requireTargets: true }));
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

test('attack effects override combat rates and mark only the critical part of expected damage', () => {
  const moves = [{ pts: [0, 0, 0], locks: [5, 6, 8] }];
  const options = { ...attack, pierceTarget: 0 };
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
        const options = { ...attack, pierceTarget: 20, crTarget: 38, precision, deadeye, deathMark };
        const result = solve(moves, null, options);
        assert.equal(result.feasible, true);
        equalDamage(result.damage, exhaustive(moves, { ...options, requireTargets: true }));
        if (precision) assert.equal(result.crPct, 20);
        if (deadeye) assert.equal(result.piercePct, 0);
      }
    }
  }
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
  assert.equal(noOver.feasible, true);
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
  const res = solve(moves, null, { ...attack, allowOverflow: false });
  assert.ok(res);
  assert.equal(res.overflowFallback, true);
  assert.equal(res.feasible, false);
  assert.equal(res.piercePct, 57);
});

test('attack mode allowOverflow: true falls back gracefully when points cannot cap both CR and piercing', () => {
  // Total 3 moves with moderate points: can reach 100% CR (80% gear) + 48% pierce, or one cap, but not both 81% + 51%
  const moves = [
    { pts: [7, 5, 2], locks: [null, null, null] },
    { pts: [7, 5, 2], locks: [null, null, null] },
    { pts: [7, 5, 2], locks: [null, null, null] },
  ];
  const res = solve(moves, null, { ...attack, allowOverflow: true });
  assert.ok(res);
  assert.equal(res.feasible, true);
  assert.ok(res.crPct >= 100 || res.piercePct >= 50, `expected at least one cap reached, got CR=${res.crPct} PIE=${res.piercePct}`);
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
  const capped = solve(moves, null, { ...attack, pierceTarget: 50 });
  const custom = solve(moves, null, { ...attack, pierceTarget: 100 });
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


test('full skill tree contributes 15% base special cooldown to targets and results', () => {
  const { cooldownBase } = require('../src/solver.js');
  assert.equal(cooldownBase(true), 15);
  assert.equal(cooldownBase(false), 0);
  const moves = Array.from({ length: 5 }, () => ({ pts: [5, 5, 4], locks: [null, null, null] }));
  const base = { ...attack, allowOverflow: true, reqCooldown: 15 };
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

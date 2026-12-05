const assert = require('node:assert/strict');
const { test } = require('node:test');
const { solve } = require('../src/solver.js');

const attack = {
  objective: 'attack', mode: 'fixed', tree: true, baseAtk: 10_000,
  enemyDef: 50, pierceTarget: 50, crTarget: 100,
};

function damage([atk, pierce, critDamage, critRate], options) {
  const rate = Math.min(100, options.crTarget, 20 + critRate);
  return options.baseAtk * (1 + atk / 100) * (.5 + Math.min(options.pierceTarget, pierce) / 200) *
    (1 + (35 + critDamage) * rate / 10_000);
}

// Small reference search with no pruning, memoization, or solver helpers.
function exhaustive(moves, options, maxChanges = Infinity) {
  const retake = options.mode === 'retake';
  const pool = Array.from({ length: retake ? 13 : 4 }, (_, i) => i);
  const rows = moves.map(move => {
    const stats = move.locks.map((lock, i) => retake ? (lock ? [move.cur[i]] : pool) : (lock === null ? pool : [lock]));
    const points = [];
    if (options.free) {
      const sum = move.pts.reduce((a, b) => a + b, 0);
      for (let a = 0; a <= sum; a++) {
        for (let b = 0; b <= sum - a; b++) {
          const allocation = [a, b, sum - a - b];
          if (move.locks.every((lock, i) => lock === null || allocation[i] === move.pts[i])) points.push(allocation);
        }
      }
    } else {
      points.push(move.pts);
    }
    const configs = [];
    for (const a of stats[0]) {
      for (const b of stats[1]) {
        for (const c of stats[2]) {
          const assigned = [a, b, c];
          if (new Set(assigned).size !== 3) continue;
          const changes = retake ? assigned.filter((stat, i) => stat !== move.cur[i]).length : 0;
          for (const allocation of points) {
            const totals = [0, 0, 0, 0];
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
  function visit(row, atk, pierce, cd, cr, changes) {
    if (changes > maxChanges) return;
    if (row === rows.length) {
      if (options.requireTargets && (pierce < options.pierceTarget - 3 || 20 + cr < options.crTarget - 3)) return;
      best = Math.max(best, damage([atk, pierce, cd, cr], options));
      return;
    }
    for (const config of rows[row]) {
      const [a, p, d, c] = config.totals;
      visit(row + 1, atk + a, pierce + p, cd + d, cr + c, changes + config.changes);
    }
  }
  visit(0, 0, 0, 0, 0, 0);
  return best;
}

function equalDamage(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-7, `expected ${expected}, got ${actual}`);
}

test('fixed mode finds the optimum when 51% piercing is needed to reach the 50% cap', () => {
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

test('free mode matches exhaustive allocation while preserving locked points', () => {
  const moves = [
    { pts: [1, 2, 1], locks: [null, 3, null] },
    { pts: [2, 1, 1], locks: [null, null, null] },
  ];
  const options = { ...attack, mode: 'free', free: true, pierceTarget: 13, crTarget: 30 };
  const result = solve(moves, null, options);
  assert.equal(result.feasible, true);
  assert.deepEqual(result.plan[0][1], [3, 2]);
  equalDamage(result.damage, exhaustive(moves, { ...options, requireTargets: true }));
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

test('large custom points only hit the free-mode limit when they create too many candidates', () => {
  const moves = [{ pts: [1_000, 0, 0], locks: [null, null, null] }];
  const options = { ...attack, mode: 'free', free: true };
  assert.throws(() => solve(moves, null, options), /自由分配组合过多/);
  assert.ok(solve(moves, null, attack).damage > 0);
  const [move] = moves;
  const result = solve([{ ...move, locks: [0, null, null] }], null, options);
  assert.deepEqual(result.plan[0][0], [0, 1_000]);
});

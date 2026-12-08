/* Solver micro-benchmark. This is a diagnostic, not a CI gate.
   Run: npm run bench -- --json
   Keep the fixtures deterministic so p50/p95 changes are comparable. */
import { performance } from 'node:perf_hooks';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { solve } = require('../src/solver.js');

const baseOptions = {
  objective: 'attack', mode: 'fixed', tree: true, baseAtk: 10_000,
  enemyDef: 50, pierceTarget: 50, crTarget: 100,
};
const fixtures = [
  {
    name: 'default',
    moves: Array.from({ length: 5 }, () => ({ pts: [5, 5, 4], locks: [null, null, null] })),
    guest: null,
    options: baseOptions,
  },
  {
    name: 'utility-retake-heavy',
    moves: [
      { pts: [5, 5, 4], cur: [0, 1, 2], locks: [null, null, null] },
      { pts: [5, 5, 4], cur: [3, 4, 5], locks: [null, null, null] },
      { pts: [5, 5, 4], cur: [6, 7, 8], locks: [null, null, null] },
      { pts: [5, 5, 4], cur: [9, 10, 11], locks: [null, null, null] },
      { pts: [5, 5, 4], cur: [12, 13, 0], locks: [null, null, null] },
    ],
    guest: { pts: [5, 5, 4], cur: [12, 13, 0], locks: [null, null, null] },
    options: {
      ...baseOptions, mode: 'retake', allowOverflow: true, requireRetakeTargets: true,
      reqCooldown: 25, reqAccuracy: 50, reqMeter: 30, reqTagCooldown: 25,
    },
  },
];

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

function run(fixture, iterations) {
  const times = [];
  let states = 0;
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    const result = solve(fixture.moves, fixture.guest, fixture.options);
    times.push(performance.now() - start);
    states = Math.max(states, result.states || 0);
  }
  return {
    name: fixture.name,
    iterations,
    p50: +percentile(times, 0.5).toFixed(1),
    p95: +percentile(times, 0.95).toFixed(1),
    min: +Math.min(...times).toFixed(1),
    max: +Math.max(...times).toFixed(1),
    states,
  };
}

const args = new Set(process.argv.slice(2));
const iterations = args.has('--quick') ? 2 : 4;
const results = fixtures.map(fixture => run(fixture, iterations));
if (args.has('--json')) {
  console.log(JSON.stringify({ node: process.version, results }, null, 2));
} else {
  for (const r of results) {
    console.log(`${r.name}: p50 ${r.p50}ms · p95 ${r.p95}ms · min ${r.min}ms · max ${r.max}ms · states ${r.states}`);
  }
}

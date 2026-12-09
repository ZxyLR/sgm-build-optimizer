const { test } = require('node:test');
const assert = require('node:assert/strict');
const { solve } = require('../src/solver.js');

const opts = { objective: 'attack', mode: 'retake', retakeFullTargets: true,
  costMetric: 'steps', tree: false, baseAtk: 10000, enemyDef: 50, pierceTarget: 0,
  crTarget: 0, maxOverflow: 3 };
const move = (cur, pts, locks = [false,false,false]) => ({cur,pts,locks});
const run = (moves, extra = {}, guest = null) => {
  const input = {...opts,...extra};
  return { proof: solve(moves,guest,{...input,retakePhase:'minimum'}),
    ladder: solve(moves,guest,input) };
};
function agrees({proof,ladder}, cost, fallback = false) {
  assert.equal(proof.certified,true);
  assert.equal(proof.minimumCost,cost);
  assert.equal(proof.minimumPlan.cost,cost);
  assert.equal(proof.minimumPlan.feasible,true);
  assert.equal(proof.overflowFallback,fallback);
  assert.equal(ladder.overflowFallback,fallback);
  assert.equal(Math.min(...ladder.tiers.filter(p=>p?.feasible).map(p=>p.cost)),cost);
}

test('minimum proof and full ladder agree on a 1-step tag plan and an already-met 0-step build',()=>{
  const locks=[true,true,false];
  const settings={reqTagCooldown:6};
  agrees(run([move([0,2,9],[12,1,1],locks)],settings),1);
  agrees(run([move([0,2,13],[12,1,1],locks)],settings),0);
});

test('swapping two lines needs a real intermediate step, unlike counting cells',()=>{
  const moves=[move([7,1,0],[3,1,0],[false,false,true])];
  const goals={reqAccuracy:6,pierceTarget:12,maxOverflow:0};
  const steps=run(moves,goals), slots=run(moves,{...goals,costMetric:'slots'});
  agrees(steps,3); agrees(slots,2);
  assert.equal(steps.proof.minimumSteps,3);
  assert.equal(slots.proof.minimumSteps,null);
});

test('both phases use +3 before visibly relaxed overflow and keep exact target floors',()=>{
  const locked=[true,true,true];
  const moves=[move([1,0,2],[9,2,1],locked),move([1,0,2],[9,2,1],locked)];
  const relaxed=run(moves,{pierceTarget:50});
  agrees(relaxed,0,true);
  assert.equal(relaxed.ladder.tiers[0].piercePct,60);
  assert.equal(run(moves,{pierceTarget:50,maxOverflow:0}).proof.retakeStatus,'infeasible');
  assert.equal(run(moves,{pierceTarget:50,reqAccuracy:1}).proof.retakeStatus,'infeasible');
  agrees(run([move([1,0,2],[16,2,1],locked)],{pierceTarget:50}),0);
});

test('search limit and blank current lines never certify a minimum',()=>{
  const candidate=move([0,2,9],[12,1,1],[true,true,false]);
  const {proof}=run([candidate],{reqTagCooldown:6,strictRetakeWorkLimit:1});
  assert.equal(proof.retakeStatus,'unknown');
  assert.equal(proof.minimumCost,null);
  assert.equal(proof.overflowFallback,false);
  const partial=run([{...candidate,cur:[0,2,null]}],{reqTagCooldown:6});
  assert.equal(partial.proof.retakeStatus,'incomplete');
  assert.equal(partial.proof.certified,false);
  assert.equal(partial.ladder.incomplete,true);
});

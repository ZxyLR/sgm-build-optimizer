const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { solve } = require('../src/solver.js');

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

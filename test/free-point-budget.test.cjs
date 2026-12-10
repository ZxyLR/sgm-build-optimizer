const assert=require('node:assert/strict');
const {test}=require('node:test');
const {solve}=require('../src/solver.js');
const blank=()=>({pts:[null,null,null],cur:null,locks:[null,null,null]});
const opts={mode:'fixed',objective:'attack',unifiedPlanning:true,baseAtk:10000,
  tree:false,enemyDef:0,pierceTarget:0,crTarget:0,allowOverflow:true,maxOverflow:3,reqAccuracy:30};

test('blank ordinary move uses all 14 points and tops the independently enumerable attack score',()=>{
  const r=solve([blank()],null,opts);
  assert.equal(r.feasible,true);
  assert.equal(r.objectiveCertified,true);
  const slots=r.plan[0], points=Object.fromEntries(slots);
  // 30 Accuracy requires 9 points (3% per point and 3% initial).
  // That leaves 5 for ATK (+6% base and 3% per point), the only score multiplier.
  assert.equal(points[7],9);
  assert.equal(points[0],5);
  assert.equal(r.damage,12100);
  assert.equal(slots.reduce((n,[,p])=>n+p,0),14);
  assert.notDeepEqual(slots.map(([,p])=>p).sort((a,b)=>a-b),[4,5,5]);
});
test('guest uses all 19 points; explicit zero stays fixed when ordinary points are partial',()=>{
  const r=solve([{...blank(),pts:[0,null,null]}],blank(),opts);
  assert.equal(r.feasible,true);
  assert.equal(r.plan[0][0][1],0);
  assert.equal(r.plan[0].reduce((n,[,p])=>n+p,0),14);
  assert.equal(r.guest.arr.reduce((n,[,p])=>n+p,0),19);
});
test('scoring cutoff preserves only a goal-verified recommendation, not a global objective claim',()=>{
  const r=solve([blank()],null,{...opts,freePointsWorkLimit:1});
  assert.equal(r.feasible,true);
  assert.equal(r.objectiveCertified,false);
  assert.ok(r.accuracyPct>=30);
  assert.equal(r.plan[0].reduce((n,[,p])=>n+p,0),14);
});
test('blank point retake preserves minimum known costs and maximizes within that tier',()=>{
  const r=solve([{pts:[null,null,null],cur:[0,null,null],locks:[true,false,false]}],null,{
    ...opts,mode:'retake',retakeFullTargets:true,costMetric:'steps'
  });
  assert.equal(r.costScope,'entered');
  assert.equal(r.minimumSteps,0);
  const p=r.tiers.find(Boolean);
  assert.equal(p.feasible,true);
  assert.equal(p.objectiveCertified,true);
  assert.deepEqual(p.plan[0][0],[0,5]);
  assert.equal(p.damage,12100);
  assert.ok(p.accuracyPct>=30);
});

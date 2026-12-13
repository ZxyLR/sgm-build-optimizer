// Independent, small-board oracle for conditional recommendations. An unreported
// identity has no recorded reroll cost. A *recorded* identity collision/swap must
// still be traversable by actual one-slot changes (a swap is three steps).
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {solve}=require('../src/solver.js');
const ids=Array.from({length:14},(_,i)=>i);
const fixed=[true,true,true], free=[false,false,false];
const row=(cur,pts,locks=free,pointBudget=pts.reduce((a,b)=>a+(b??0),0))=>({cur,pts,locks,pointBudget});
const defaults={objective:'attack',tree:false,baseAtk:10000,baseHp:10000,enemyDef:50,enemyPierce:50,
  enemyCR:100,enemyCD:110,crTarget:0,pierceTarget:0,maxOverflow:0,costMetric:'steps',
  mode:'retake',retakeFullTargets:true,unifiedPlanning:true,retakePhase:'minimum'};
function distances(r){
  // BFS on only known positions. Unknown positions carry no evidence about
  // initial identity and are recommendations, not player-paid changes.
  const slots=[0,1,2].filter(k=>r.cur[k]!=null), start=slots.map(k=>r.cur[k]);
  const queue=[start], table=new Map([[String(start),0]]);
  for(let n=0;n<queue.length;n++){
    const cur=queue[n], nextCost=table.get(String(cur))+1;
    for(let j=0;j<slots.length;j++) if(!r.locks[slots[j]]) for(const s of ids){
      if(cur.includes(s)) continue;
      const next=cur.slice();next[j]=s;
      if(!table.has(String(next))){table.set(String(next),nextCost);queue.push(next);}
    }
  }
  return a=>table.get(String(slots.map(k=>a[k])));
}
function pointTriples(r){
  const out=[];
  for(let a=0;a<=r.pointBudget;a++)for(let b=0;b<=r.pointBudget-a;b++){
    const p=[a,b,r.pointBudget-a-b];
    if(p.every((v,i)=>r.pts[i]==null||r.pts[i]===v))out.push(p);
  }
  return out;
}
function stats(arr,guest=false){
  const v=Array(14).fill(0);
  for(const [s,p] of arr)v[s]+=(guest?2:3)*(1+p)+(!guest&&[0,9,11].includes(s)?3:0);
  return v;
}
function meets(raw,o,relax){
  const tree=o.tree?15:0, delta=relax?Infinity:o.maxOverflow;
  const cr=raw[3]+(o.tree&&!o.noCritTree?20:5), pie=raw[1];
  if(o.objective==='defense'){
    return raw[10]+tree>=o.defTarget && raw[12]>=o.resTarget &&
      (!o.useAccuracy||raw[7]>=o.accTarget) && (!o.noCritRes||raw[11]===0) &&
      raw[10]+tree<=50+delta && raw[12]<=50+delta && raw[7]<=50+delta;
  }
  return pie>=o.pierceTarget && (!o.pierceTarget||pie<=o.pierceTarget+delta) &&
    cr>=o.crTarget && (!o.crTarget||cr<=o.crTarget+delta) &&
    raw[5]+tree>=(o.reqCooldown||0) && raw[6]>=(o.reqMeter||0) &&
    raw[7]>=(o.reqAccuracy||0) && raw[13]+tree>=(o.reqTagCooldown||0);
}
function candidates(r,guest){
  const steps=distances(r), values=pointTriples(r), unique=new Map();
  for(const a of ids)for(const b of ids)for(const c of ids){
    if(a===b||a===c||b===c)continue;
    const final=[a,b,c], cost=steps(final);
    if(cost===undefined)continue;
    for(const p of values){
      const agg=stats(final.map((s,k)=>[s,p[k]]),guest);
      const key=String(agg);
      if(!unique.has(key)||cost<unique.get(key).cost)unique.set(key,{agg,cost});
    }
  }
  return [...unique.values()];
}
function brute(f,o){
  const rows=f.moves.concat(f.guest?[f.guest]:[]);
  const groups=rows.map((r,i)=>candidates(r,i===f.moves.length));
  function run(relax){
    let min=Infinity;
    function next(i,total,cost){
      if(cost>=min)return;
      if(i===groups.length){if(meets(total,o,relax))min=cost;return;}
      for(const g of groups[i])next(i+1,total.map((x,k)=>x+g.agg[k]),cost+g.cost);
    }
    next(0,Array(14).fill(0),0); return min;
  }
  const bounded=run(false);
  if(Number.isFinite(bounded)||o.maxOverflow!==3)return {min:bounded,relaxed:false};
  const relaxed=run(true);return {min:relaxed,relaxed:Number.isFinite(relaxed)};
}
function replay(f,o,p,relaxed){
  assert.equal(p.feasible,true);
  const rows=f.moves.concat(f.guest?[f.guest]:[]);
  const plan=p.plan.concat(f.guest?[p.guest?.arr]:[]);
  assert.equal(plan.length,rows.length);
  let knownCost=0;
  const raw=Array(14).fill(0);
  rows.forEach((r,i)=>{
    const arr=plan[i];assert.equal(arr.length,3);
    const ids=arr.map(x=>x[0]), pts=arr.map(x=>x[1]);
    assert.equal(new Set(ids).size,3,'each move needs three distinct final identities');
    ids.forEach(s=>assert.ok(Number.isInteger(s)&&s>=0&&s<14));
    pts.forEach((n,k)=>{
      assert.ok(Number.isSafeInteger(n)&&n>=0);
      if(r.pts[k]!=null)assert.equal(n,r.pts[k],'keep a known roll count, including zero');
      if(r.locks[k]&&r.cur[k]!=null)assert.equal(ids[k],r.cur[k],'locked identity changed');
    });
    assert.equal(pts.reduce((a,b)=>a+b),r.pointBudget);
    const cost=distances(r)(ids);assert.ok(Number.isFinite(cost),'legal known-slot path');
    knownCost+=cost;stats(arr,i===f.moves.length).forEach((x,k)=>{raw[k]+=x;});
  });
  assert.ok(meets(raw,o,relaxed),'rebuild every target from the concrete slots rather than trusting the solver flag');
  assert.equal(p.cost,knownCost,'only rerolls to reported identities cost steps');
  return knownCost;
}
function check(f){
  const o={...defaults,...f.opt};
  const oracle=brute(f,o);
  if('expect' in f)assert.equal(oracle.min,f.expect,'independent fixture minimum');
  const r=solve(f.moves,f.guest||null,o);
  if(!Number.isFinite(oracle.min)){
    assert.equal(r.retakeStatus,'infeasible');assert.equal(r.minimumPlan,null);
    assert.equal(r.minimumSteps,null);return;
  }
  assert.equal(r.retakeStatus,'optimal');assert.equal(r.costScope,'entered');
  assert.equal(r.baseline,null,'never invent the player’s unseen baseline');
  assert.equal(r.incomplete,false);assert.equal(!!r.overflowFallback,oracle.relaxed);
  assert.equal(replay(f,o,r.minimumPlan,oracle.relaxed),oracle.min);
  assert.equal(r.minimumSteps,oracle.min);
}
const fixtures=[
  {label:'a points-only unknown identity supplies a free full-target line',
    moves:[row([null,0,2],[1,2,2],[false,true,true])],opt:{reqTagCooldown:6},expect:0},
  {label:'known identity can move into an unreported slot without an invented second charge',
    moves:[row([7,null,0],[3,1,0],[false,false,true])],opt:{pierceTarget:12,reqAccuracy:6},expect:1},
  {label:'two known identities exchanging positions still require a temporary stat',
    moves:[row([7,1,null],[3,1,0])],opt:{pierceTarget:12,reqAccuracy:6},expect:3},
  {label:'stat-only locked line and completely blank line split an actual point budget',
    moves:[row([7,null,2],[null,null,0],[true,false,true],3)],opt:{reqAccuracy:9,reqTagCooldown:6},expect:0},
  {label:'a joint near miss must not be rounded up or approved on separate rows',
    moves:[row([7,null,2],[null,null,0],[true,false,true],3)],opt:{reqAccuracy:10,reqTagCooldown:6},expect:Infinity},
  {label:'a reported zero is not the same as missing points',
    moves:[row([null,7,0],[0,null,2],[false,true,true],5)],opt:{reqAccuracy:12,reqTagCooldown:6},expect:Infinity},
  {label:'zero-roll blank stat still supplies its real starting value',
    moves:[row([null,7,0],[0,null,2],[false,true,true],5)],opt:{reqAccuracy:12,reqTagCooldown:3},expect:0},
  {label:'guest uses its 2-point grid, tree baseline and remaining budget',
    moves:[row([0,2,8],[0,0,0],fixed)],guest:row([5,null,2],[null,1,0],[true,false,true],2),
    opt:{tree:true,reqCooldown:19,reqMeter:4},expect:0},
  {label:'partially recorded normal and guest moves pool exact mixed-grid targets',
    moves:[row([1,0,null],[2,0,0],[true,true,false])],guest:row([7,null,9],[null,1,0],[true,false,true],3),
    opt:{pierceTarget:13,reqAccuracy:6,reqTagCooldown:3},expect:0},
  {label:'cannot round a joint 3-point / 2-point grid to an unattainable strict result',
    moves:[row([1,0,null],[2,0,0],[true,true,false])],guest:row([7,null,9],[null,1,0],[true,false,true],3),
    opt:{pierceTarget:12,reqAccuracy:6,reqTagCooldown:3},expect:Infinity},
  {label:'only after the bounded search is exhausted can a locked overage be relaxed',
    moves:[row([1,0,null],[4,0,0],[true,true,false])],opt:{pierceTarget:3,maxOverflow:3},expect:0},
  {label:'the same locked overage is impossible with strict overflow off',
    moves:[row([1,0,null],[4,0,0],[true,true,false])],opt:{pierceTarget:3,maxOverflow:0},expect:Infinity},
  {label:'defensive multi-target completion preserves locks and excludes crit resistance',
    moves:[row([12,9,null],[2,null,null],[true,true,false],3)],
    opt:{objective:'defense',defTarget:6,resTarget:9,noCritRes:true},expect:0},
];
for(const f of fixtures)test('unified partial: '+f.label,()=>check(f));

test('unified partial: cutoff never turns a reachable known swap into a false impossibility',()=>{
  const f=fixtures[2], o={...defaults,...f.opt,strictRetakeWorkLimit:1},r=solve(f.moves,null,o);
  if(r.retakeStatus==='unknown'){
    assert.equal(r.minimumSteps,null);assert.equal(r.minimumPlan,null);assert.equal(r.certified,false);
  }else{
    assert.equal(r.retakeStatus,'optimal');assert.equal(replay(f,o,r.minimumPlan,false),3);
  }
});

test('unified partial: every reported ladder witness meets goals and replays at its known-only cost',()=>{
  for(const f of [fixtures[0],fixtures[2],fixtures[3]]){
    const o={...defaults,...f.opt};delete o.retakePhase;
    const r=solve(f.moves,null,o);
    assert.equal(r.costScope,'entered');assert.equal(r.baseline,null);
    const plans=r.tiers.filter(Boolean);assert.ok(plans.length);
    for(const p of plans)replay(f,o,p,!!r.overflowFallback);
  }
});

test('unified partial: deterministic one-row fuzz matches brute-force point and identity assignments',()=>{
  let seed=4161626;
  const rand=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>8)%n;
  for(let i=0;i<24;i++){
    const cur=i%2===0?[1,7,null]:[13,null,0];
    const p=[rand(4),rand(3),rand(4)];
    const budget=p.reduce((a,b)=>a+b);
    const pts=p.map((x,k)=>i%4===k?null:x);
    const locks=cur.map(s=>s!=null&&rand(3)===0);
    const f={moves:[row(cur,pts,locks,budget)],
      opt:{pierceTarget:rand(12),reqAccuracy:rand(13),reqCooldown:rand(7),maxOverflow:i%3===0?3:0}};
    try { check(f); } catch(e) { e.message+=' | '+JSON.stringify(f); throw e; }
  }
});

test('unified partial: a duplicate recorded identity cannot become a certified result',()=>{
  // Two identical current stats on one move are invalid input, not an unspecified third stat.
  const bad=row([1,1,null],[1,0,1]);
  let result;
  try {result=solve([bad],null,defaults);}
  catch(e){assert.ok(e instanceof RangeError);return;}
  assert.ok(!result?.certified);
  assert.ok(!result?.minimumPlan);
  assert.ok(!result?.tiers?.some(p=>p?.feasible));
});

test('unified points-only: all identities unspecified, explore all point splits without a retake baseline',()=>{
  const f={moves:[row([null,null,null],[1,null,null],free,3)]};
  for(const req of [9,10]){
    const o={...defaults,mode:'fixed',retakeFullTargets:false,reqAccuracy:req,reqTagCooldown:6};
    const expected=brute(f,o);
    const r=solve(f.moves.map(x=>({...x,cur:null,locks:[null,null,null]})),null,o);
    if(Number.isFinite(expected.min)){
      assert.equal(replay(f,o,r,false),0);
      assert.ok(!r.baseline&&!r.minimumPlan);
    }else {
      assert.equal(r.fixedStatus,'infeasible');
      assert.equal(r.plan,null);
    }
  }
});

test('unified points-only: one numeric field among 18 works with the UI’s null identities and real per-row budgets',()=>{
  const blank=(guest=false)=>row([null,null,null],[null,null,null],free,guest?19:14);
  const f={moves:Array.from({length:5},()=>blank()),guest:blank(true)};
  f.moves[0].pts[0]=5;
  const ui=r=>({cur:null,locks:[null,null,null],pts:r.pts.slice()}); // no explicit row.pointBudget in collect()
  const o={...defaults,mode:'fixed',retakeFullTargets:false,tree:true,pierceTarget:50,crTarget:100,reqAccuracy:12,maxOverflow:3};
  const r=solve(f.moves.map(ui),ui(f.guest),o);
  assert.equal(replay(f,o,r,!!r.overflowFallback),0);
  // Five ordinary rows contribute at most 5*54 and the guest adds 44.
  // After 50 PIE, 80 CR and 12 ACC, 172 remain for ATK and CD.
  // Their integer factors sum to at most 100+135+172=407.
  assert.equal(r.objectiveCertified,true);
  assert.equal(r.damage,203*204*0.75);
  const limited=solve(f.moves.map(ui),ui(f.guest),{...o,freePointsWorkLimit:1});
  assert.equal(replay(f,o,limited,!!limited.overflowFallback),0);
  assert.equal(limited.objectiveCertified,false);
});

test('unified partial: completed point splits tie on entered cost, so the scored tier must prefer the better gear',()=>{
  const f={moves:[row([1,null,null],[5,0,9])]};
  const o={...defaults,retakePhase:undefined};
  const r=solve(f.moves,null,o);
  // The existing 18% piercing still applies. Attack on the 9-roll slot
  // gives +33% at zero known changes.
  const p=r.tiers.find(t=>t?.cost===0);
  assert.equal(replay(f,o,p,false),0);
  assert.equal(p.plan[0][2][0],0);
  assert.ok(Math.abs(p.damage-10000*1.33*(1-0.5*(1-0.18))*1.01)<1e-6);
});

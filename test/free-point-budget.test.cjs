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
  // That leaves 5 for ATK. The 5% natural crit rate still contributes.
  assert.equal(points[7],9);
  assert.equal(points[0],5);
  assert.equal(r.damage,12100*1.01);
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
test('identical empty rows keep separate editable results and respect custom budgets',()=>{
  const moves=[14,14,17].map(pointBudget=>({...blank(),pointBudget}));
  const r=solve(moves,null,{...opts,reqAccuracy:0});
  assert.deepEqual(r.plan.map(row=>row.reduce((sum,[,p])=>sum+p,0)),[14,14,17]);
  assert.equal(r.atkPct,3*(14+14+17)+3*6);
  const second=structuredClone(r.plan[1]);
  r.plan[0][0][1]=999;
  assert.deepEqual(r.plan[1],second);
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
  assert.equal(p.damage,12100*1.01);
  assert.ok(p.accuracyPct>=30);
});

test('mixed points and affixes optimize all unknown counts within the certified cheapest tier',()=>{
  const moves=[
    {pts:[0,null,null],cur:[7,0,null],locks:[true,true,false]},
    blank(),blank(),
  ];
  const r=solve(moves,null,{...opts,enemyDef:50,crTarget:100,pierceTarget:20,reqAccuracy:9,
    mode:'retake',retakeFullTargets:true,costMetric:'steps'});
  const p=r.tiers.find(Boolean);
  assert.equal(r.minimumCost,0);
  assert.equal(p.cost,0);
  assert.equal(p.objectiveCertified,true);
  assert.deepEqual(p.plan[0][0],[7,0]);
  assert.equal(p.plan[0][1][0],0);
  assert.deepEqual(p.plan.map(arr=>arr.reduce((n,[,v])=>n+v,0)),[14,14,14]);
  assert.ok(p.accuracyPct>=9&&p.crPct>=100&&p.piercePct>=20);
  // The best zero-cost split has 36% ATK, 21% piercing and capped crit.
  const expected=10000*1.36*(1-0.5*(1-0.21))*1.2;
  assert.ok(Math.abs(p.damage-expected)<1e-6);
});

// For full crit and piercing, enumerate the guest independently. Relax the five
// regular moves into 90 freely assignable units of 3% (at most 54% each).
// Attaining this upper bound with legal rows proves optimality.
function ceiling(guest, goals, element) {
  const g = Array(14).fill(0);
  let best = 0;
  function allocate() {
    let free = 90;
    for (const [stat, floor] of goals) free -= Math.max(0, Math.ceil((floor - g[stat]) / 3));
    const maxE = element ? Math.max(0, Math.ceil((30 - g[4]) / 3)) : 0;
    for (let e = 0; e <= maxE; e++) {
      const mult = element ? Math.min(150, 120 + g[4] + 3*e) : 100;
      for (let a = 0; a <= free - e; a++) {
        const cd = 135 + g[2] + 3*(free - e - a);
        best = Math.max(best, (100 + 3*a + g[0]) * cd * 0.75 * mult / 100);
      }
    }
  }
  if (!guest) allocate();
  else for (let a=0; a<12; a++) for (let b=a+1; b<13; b++) for (let c=b+1; c<14; c++) {
    for (let x=0; x<=19; x++) for (let y=0; y<=19-x; y++) {
      g[a]=2*(x+1); g[b]=2*(y+1); g[c]=2*(20-x-y);
      allocate();
      g[a]=g[b]=g[c]=0;
    }
  }
  return best;
}

for (const guest of [false,true]) for (const extra of [
  {reqAccuracy:0}, {reqAccuracy:50}, {reqAccuracy:0,useEB:true},
  {reqCooldown:25,reqAccuracy:50,reqMeter:30,reqTagCooldown:25},
]) test('free rolls reach independent damage ceiling, guest='+guest+' '+JSON.stringify(extra),()=>{
  const input={...opts,tree:true,enemyDef:50,crTarget:100,pierceTarget:50,...extra};
  const r=solve(Array.from({length:5},blank),guest?blank():null,input);
  const goals=[[1,50],[3,80],[7,extra.reqAccuracy],[5,(extra.reqCooldown||0)-15],
    [6,extra.reqMeter||0],[13,(extra.reqTagCooldown||0)-15]];
  const raw=Array(14).fill(0);
  r.plan.concat(guest?[r.guest.arr]:[]).forEach((arr,i)=>{
    assert.equal(new Set(arr.map(([id])=>id)).size,3);
    assert.equal(arr.reduce((sum,[,n])=>sum+n,0),i===5?19:14);
    for (const [id,n] of arr) {
      assert.ok(Number.isInteger(n)&&n>=0);
      raw[id]+=i===5?2*(n+1):3*(n+1)+([0,9,11].includes(id)?3:0);
    }
  });
  assert.ok(goals.every(([stat,floor])=>raw[stat]>=floor));
  assert.ok(raw[1]<=53&&raw[3]<=83&&(!extra.useEB||raw[4]<=33));
  const replay=(100+raw[0])*(135+raw[2])*0.75*(extra.useEB?Math.min(150,120+raw[4]):100)/100;
  assert.equal(replay,ceiling(guest,goals,extra.useEB));
  assert.ok(Math.abs(r.damage-replay)<1e-7);
  assert.equal(r.objectiveCertified,true);
});

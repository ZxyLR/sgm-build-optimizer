// Exercise the production (retakeFullTargets) entry point, not the separate strict solver.
// This oracle enumerates LEGAL single-slot actions with all 14 identities, independently
// evaluates the uncompressed raw panel, and checks the best score at EACH step budget.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { solve } = require('../src/solver.js');

const defaults = { objective:'attack', mode:'retake', retakeFullTargets:true, costMetric:'steps',
  tree:false, baseAtk:10000, baseHp:10000, enemyDef:50, enemyPierce:50, enemyCR:100, enemyCD:110,
  pierceTarget:0, crTarget:0, maxOverflow:3 };
const move = (cur, pts, locks) => ({cur, pts, locks});
const L = [true,true,true];
const cases = [
  {name:'tag collision: changing just the free third line must meet 6%', min:1,
    moves:[move([0,2,9],[12,1,1],[true,true,false])], opt:{reqTagCooldown:6}},
  {name:'same tag already present costs zero', min:0,
    moves:[move([0,2,13],[12,1,1],L)], opt:{reqTagCooldown:6}},
  {name:'a genuinely locked tag deficit is infeasible', min:null,
    moves:[move([0,2,9],[12,1,1],L)], opt:{reqTagCooldown:6}},
  {name:'two-way transfer needs a temporary third stat', min:3,
    moves:[move([13,1,0],[3,1,0],[false,false,true])], opt:{pierceTarget:12,reqTagCooldown:6,maxOverflow:0}},
  {name:'three-way rotation needs four legal transitions', min:4,
    moves:[move([7,1,5],[3,2,1],[false,false,false])], opt:{pierceTarget:12,reqAccuracy:6,reqCooldown:9,maxOverflow:0}},
  {name:'same rotation counts three slots, not four steps, in slots mode', min:3,
    moves:[move([7,1,5],[3,2,1],[false,false,false])], opt:{costMetric:'slots',pierceTarget:12,reqAccuracy:6,reqCooldown:9,maxOverflow:0}},
  {name:'exact upper boundary +3 is allowed, not an excuse to lower the goal', min:0,
    moves:[move([1,0,2],[5,2,4],L)], opt:{pierceTarget:15}},
  {name:'the same 18% piercing overshoots a strict 15% upper bound', min:null,
    moves:[move([1,0,2],[5,2,4],L)], opt:{pierceTarget:15,maxOverflow:0}},
  {name:'the +3 policy never rounds a 19% floor down to 18%', min:null,
    moves:[move([1,0,2],[5,2,4],L)], opt:{pierceTarget:19}},
  {name:'mixed grid, guest gains, tree base and zero-point slots', min:1,
    moves:[move([0,2,8],[0,0,0],L)], guest:move([5,6,8],[0,1,2],[true,true,false]),
    opt:{tree:true,reqCooldown:17,reqMeter:4,reqTagCooldown:21}},
  {name:'keepGuest makes that previously reachable goal impossible', min:null,
    moves:[move([0,2,8],[0,0,0],L)], guest:move([5,6,8],[0,1,2],[true,true,false]),
    opt:{tree:true,keepGuest:true,reqCooldown:17,reqMeter:4,reqTagCooldown:21}},
  {name:'attack: enumerate the whole damage/cost frontier with a guest',
    moves:[move([1,7,3],[3,1,2],[true,false,false])], guest:move([4,6,13],[4,0,3],[true,true,false]),
    opt:{pierceTarget:10,crTarget:8,useEB:true,reqMeter:2}},
  {name:'defense: enumerate the EHP/cost frontier with locked resistance',
    moves:[move([12,0,1],[4,2,3],[true,false,false])], guest:move([13,4,5],[1,2,0],[true,false,true]),
    opt:{objective:'defense',defTarget:6,resTarget:15}},
];

function reachable(row, frozen, slotsMetric) {
  const start=row.cur;
  const ids=[start];
  const dist=new Map([[start.join(','),0]]);
  for (let i=0;i<ids.length;i++) {
    const old=ids[i], depth=dist.get(old.join(','));
    for (let k=0;k<3;k++) if (!frozen && !row.locks[k]) for (let s=0;s<14;s++) {
      if (old.includes(s)) continue;
      const next=old.slice(); next[k]=s;
      const key=next.join(',');
      if (!dist.has(key)) { dist.set(key,depth+1); ids.push(next); }
    }
  }
  const cost = arr => slotsMetric ? arr.reduce((n,s,k)=>n+(s!==start[k]),0) : dist.get(arr.join(','));
  return {ids, dist, cost};
}

// No production helpers: work from raw percentage contributions in the gear.
function value(ids, rows, regularCount, opt) {
  const v=Array(14).fill(0);
  for (let i=0;i<rows.length;i++) for (let k=0;k<3;k++) {
    const s=ids[i][k], pts=rows[i].pts[k];
    if (opt.objective==='attack' && !rows[i].cur.includes(s) &&
        (s===1 && !opt.pierceTarget || (s===2 || s===3) && !opt.crTarget)) return {ok:false};
    v[s]+=i===regularCount ? 2*(1+pts) : 3*(1+pts)+([0,9,11].includes(s)?3:0);
  }
  if (opt.objective==='defense') {
    const defense=v[10]+(opt.tree?15:0), res=v[12], acc=v[7];
    const effDef=Math.min(defense,50)*(1-opt.enemyPierce/100), crit=Math.max(0,opt.enemyCR-v[11]);
    return {ok: defense >= (opt.defTarget||0) && res >= (opt.resTarget||0) && (!opt.useAccuracy || acc >= opt.accTarget) &&
      (!opt.noCritRes || v[11]===0) && defense<=50+opt.maxOverflow &&
      (!(opt.resTarget>0) || res<=50+opt.maxOverflow) && (!opt.useAccuracy || acc<=50+opt.maxOverflow) &&
      v[11]<=Math.min(100,opt.enemyCR)+opt.maxOverflow,
      score: opt.baseHp*(1+v[9]/100)/((1-effDef/100)*(1+crit*opt.enemyCD/10000))};
  }
  const p=v[1], crit=v[3]+(opt.tree?20:5), critDmg=v[2]+(opt.tree?35:20), treeCooldown=opt.tree?15:0;
  const eb=opt.useEB?20+v[4]:0;
  return {ok: p>=opt.pierceTarget && crit>=opt.crTarget &&
    (!opt.pierceTarget || p<=opt.pierceTarget+opt.maxOverflow) &&
    (!opt.crTarget || crit<=opt.crTarget+opt.maxOverflow) && (!opt.useEB || eb<=50+opt.maxOverflow) &&
    v[5]+treeCooldown>=(opt.reqCooldown||0) && v[6]>=(opt.reqMeter||0) &&
    v[7]>=(opt.reqAccuracy||0) && v[13]+treeCooldown>=(opt.reqTagCooldown||0),
    score: opt.baseAtk*(1+v[0]/100)*(1-opt.enemyDef*(1-Math.min(p,50)/100)/100)*
      (1+Math.min(crit,100)*critDmg/10000)*(1+Math.min(50,eb)/100)};
}

function check(f) {
  const opt={...defaults,...f.opt}, rows=f.moves.concat(f.guest?[f.guest]:[]);
  const groups=rows.map((r,i)=>reachable(r,i===f.moves.length&&opt.keepGuest,opt.costMetric==='slots'));
  const byExact=[], path=[];
  function enumerate(i,cost) {
    if (i===groups.length) {
      const {ok,score}=value(path,rows,f.moves.length,opt);
      if (ok && (byExact[cost]===undefined || score>byExact[cost])) byExact[cost]=score;
      return;
    }
    const g=groups[i]; for (const ids of g.ids) {
      path[i]=ids; enumerate(i+1,cost+g.cost(ids));
    }
  }
  enumerate(0,0);
  const min=byExact.findIndex(n=>n!==undefined);
  if (Object.hasOwn(f,'min')) assert.equal(min,f.min??-1,'validate independently specified minimum');
  const r=solve(f.moves,f.guest||null,opt);
  assert.equal(r.retakeStatus,min<0?'infeasible':'optimal');
  // These fixtures span bounded and no-solution cases; none require a relaxed overflow fallback.
  assert.ok(!r.overflowFallback);
  if (min<0) { assert.deepEqual(r.tiers,[]); return; }
  assert.equal(r.tiers.findIndex(Boolean),min);
  const peak=Math.max(...byExact.filter(x=>x!==undefined));
  const peakAt=byExact.findIndex(x=>x!==undefined&&Math.abs(x-peak)<1e-7);
  assert.equal(r.tiers.length,peakAt+1,'retain every budget up to the first maximum');
  let best=-Infinity, bestAt=-1;
  for (let budget=0;budget<=peakAt;budget++) {
    if (byExact[budget]!==undefined && byExact[budget]>best+1e-7) { best=byExact[budget]; bestAt=budget; }
    const plan=r.tiers[budget];
    if (best===-Infinity) { assert.equal(plan,null); continue; }
    assert.ok(plan?.feasible,'non-null tiers must pass certification');
    const printed=plan.plan.concat(f.guest?[plan.guest.arr]:[]);
    const ids=printed.map((a,i)=>{
      assert.deepEqual(a.map(pair=>pair[1]),rows[i].pts,'slot points cannot move');
      return a.map(pair=>pair[0]);
    });
    let steps=0;
    ids.forEach((x,i)=>{ const g=groups[i]; assert.ok(g.dist.has(x.join(',')),'legal witness under locks'); steps+=g.cost(x); });
    assert.equal(plan.cost,steps,'cost must include real temporary transfers');
    assert.equal(plan.cost,bestAt,'never spend more steps for the same score');
    const actual=value(ids,rows,f.moves.length,opt);
    assert.ok(actual.ok,'independent raw-stat validation');
    assert.ok(Math.abs(actual.score-best)<1e-7,'best score at budget '+budget);
    assert.ok(Math.abs((plan.damage??plan.ehp)-best)<1e-7,'reported score must match replay');
  }
}

for (const fixture of cases) test('production retake oracle: '+fixture.name,()=>check(fixture));

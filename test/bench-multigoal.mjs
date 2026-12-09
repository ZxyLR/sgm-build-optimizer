// Differential benchmark for the production multi-goal solver. No network required.
// git show 0481d2c74a40449fceefd80dc363e32a3510423f:src/solver.js > /tmp/v87.cjs
// node test/bench-multigoal.mjs --baseline=/tmp/v87.cjs --quick
// node test/bench-multigoal.mjs --baseline=/tmp/v87.cjs --solver=/tmp/other.cjs --profile --only=attack-dense-steps --json
// --rounds=N overrides the number of timed rounds. No CI wall-clock thresholds.
// Exact comparison includes floating-point score, budget holes and order, witnesses,
// raw panels, guest, certification, overflow policy and every other public field.
// Only the top-level traversal counter is diagnostic. Timings are measured externally.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

const require = createRequire(import.meta.url), args = process.argv.slice(2);
const flag = k => args.includes('--' + k);
const value = k => args.find(s => s.startsWith('--' + k + '='))?.slice(k.length + 3);
const base = {mode:'retake',retakeFullTargets:true,requireRetakeTargets:true,
  tree:true, costMetric:'steps', baseAtk:10000, baseHp:50000, objective:'attack',
  enemyDef:50, enemyPierce:50, enemyCR:100, enemyCD:110,
  crTarget:100, pierceTarget:50, maxOverflow:3};
const dense = {reqCooldown:25,reqAccuracy:50,reqMeter:30,reqTagCooldown:25};
const guard = {objective:'defense',defTarget:50,resTarget:50,useAccuracy:true,accTarget:50};
const row = (cur,pts=[5,5,4],locks=[false,false,false]) => ({cur,pts,locks});
const current = [[0,1,2],[3,4,5],[6,7,8],[9,10,11],[12,13,0]];
const moves = current.map(ids=>row(ids)), guest = row([12,13,0]);
const uneven = [
  row([0,1,2],[8,3,3],[true,false,false]),
  row([3,4,5],[6,4,4],[false,false,true]),
  row([6,7,8],[4,7,3],[false,true,false]),
  row([9,10,11],[6,5,3],[false,false,false]),
  row([12,13,0],[4,5,5],[false,true,false]),
];
const mixedGuest = row([7,3,6],[5,5,4],[false,false,true]);
const tiny = {tree:false,crTarget:0,pierceTarget:0};
const lockAll=[true,true,true], lockTwo=[true,true,false];
const fallbackRows=[row([1,7,0],[9,2,3],lockAll),row([1,6,0],[9,2,3],lockAll)];
const swap=[row([7,1,5],[3,2,1])];
const swapGoals={...tiny,pierceTarget:12,reqAccuracy:6,reqCooldown:9,maxOverflow:0};
const fixtures=[];
const add=(name,m,g,opt,expect={})=>fixtures.push({name,moves:m,guest:g,opt:{...base,...opt},expect});
add('attack-dense-steps',moves,guest,dense,{status:'optimal',min:9,fallback:false});
add('attack-dense-slots',moves,guest,{...dense,costMetric:'slots'},{status:'optimal',fallback:false});
add('attack-open-six-goals',moves,guest,{reqCooldown:21,reqAccuracy:18,reqMeter:18,reqTagCooldown:21},{status:'optimal',min:6,fallback:false});
add('attack-mixed-locks',uneven,mixedGuest,{reqCooldown:25,reqAccuracy:36,reqMeter:24,
  reqTagCooldown:25,crTarget:70,pierceTarget:36,keepGuest:true},{status:'optimal'});
add('defense-dense-steps',moves,guest,guard,{status:'optimal'});
add('defense-mixed-slots',uneven,mixedGuest,{...guard,resTarget:32,accTarget:30,
  costMetric:'slots',enemyPierce:25,enemyCR:80},{status:'optimal'});
add('locked-overflow-fallback',fallbackRows,null,{...tiny,pierceTarget:50,reqAccuracy:9,reqMeter:9},
  {status:'optimal',min:0,fallback:true});
add('locked-zero-overflow',fallbackRows,null,{...tiny,pierceTarget:50,reqAccuracy:9,reqMeter:9,maxOverflow:0},
  {status:'infeasible'});
add('swap-steps',swap,null,swapGoals,{status:'optimal',min:4});
add('swap-slots',swap,null,{...swapGoals,costMetric:'slots'},{status:'optimal',min:3});
add('swap-minimum-proof',swap,null,{...swapGoals,retakePhase:'minimum'},{status:'optimal',min:4});
add('zero-cost-proof',[row([0,2,13],[12,1,1],lockAll)],null,
  {...tiny,reqTagCooldown:6,retakePhase:'minimum'},{status:'optimal',min:0});
add('limited-proof',swap,null,{...swapGoals,retakePhase:'minimum',strictRetakeWorkLimit:1},
  {status:'unknown'});
add('guest-lock-infeasible',[row([0,2,8],[0,0,0],lockAll)],row([5,6,8],[0,1,2],lockTwo),
  {...tiny,tree:true,reqCooldown:17,reqMeter:4,reqTagCooldown:21,keepGuest:true},{status:'infeasible'});
add('partial-frontier',[row([0,2,null],[12,1,1],lockTwo)],null,{...tiny,reqTagCooldown:6},{partial:true});
add('partial-proof',[row([0,2,null],[12,1,1],lockTwo)],null,
  {...tiny,reqTagCooldown:6,retakePhase:'minimum'},{status:'incomplete',partial:true});
add('above-cap-fastpath',moves,guest,{...dense,reqAccuracy:51},{status:'infeasible'});
// This loadout uses unequal 14-roll rows, a differently distributed guest,
// three individual locks, six target floors and the separate EB damage cap.
// Avoid tuning exclusively to the equal-roll layout in bench-solver.mjs.
const variedPts=[[8,3,3],[4,5,5],[3,9,2],[4,6,4],[7,3,4]];
const varied=(firstLocked)=>current.map((c,i)=>row(c,variedPts[i],
  [i===0 && firstLocked, i===2 || i===4, false]));
const variedGuest=row([12,13,0],[5,6,3]);
add('attack-varied-eb',varied(true),variedGuest,
  {reqCooldown:32,reqAccuracy:42,reqMeter:28,reqTagCooldown:25,pierceTarget:49,crTarget:81,useEB:true},
  {status:'optimal',min:7,fallback:false});
add('attack-dense-minimum',varied(false),variedGuest,{...dense,retakePhase:'minimum'},
  {status:'optimal',min:8,fallback:false});
add('defense-dense-minimum',varied(false),variedGuest,{...guard,retakePhase:'minimum'},
  {status:'optimal',min:4,fallback:false});
const fixedMoves=uneven.map(({pts,cur,locks})=>({pts,locks:cur.map((s,k)=>locks[k]?s:null)}));
add('fixed-mixed-locks',fixedMoves,{pts:mixedGuest.pts,locks:[null,3,6]},
  {mode:'fixed',crTarget:70,pierceTarget:36,reqCooldown:25,reqMeter:24,reqAccuracy:30},{status:'feasible'});

function loadSolver(path) {
  const id=require.resolve(path); delete require.cache[id]; // independent engine when benchmarking v87 against itself
  const api=require(id);
  assert.equal(typeof api.solve,'function','expected CommonJS solver export in '+path);
  return api.solve;
}
const summarize = r => {
  if (!r) return {status:'null',min:null,fallback:false,partial:false};
  const tiers=Array.isArray(r.tiers)?r.tiers:[r];
  const costs=tiers.filter(p=>p?.feasible).map(p=>p.cost);
  return {status:r.retakeStatus ?? (r.feasible?'feasible':'infeasible'),
    min:r.minimumCost ?? (costs.length?Math.min(...costs):null),
    fallback:!!r.overflowFallback,partial:!!r.incomplete};
};
const semantic = r => {
  if (r==null) return r;
  const {states,...result}=r; return result;
};
function sample(f,solve) {
  // Measure only solve(), not cloning, semantic checks, or printing.
  const input=structuredClone([f.moves,f.guest,f.opt]);
  const start=performance.now(); const result=solve(...input); const ms=performance.now()-start;
  assert.deepStrictEqual(input,[f.moves,f.guest,f.opt],f.name+': solver mutated fixture');
  const outcome=summarize(result);
  for(const [k,v] of Object.entries(f.expect)) assert.deepStrictEqual(outcome[k],v,f.name+': '+k);
  return {result:semantic(result),states:result?.states??null,ms,outcome};
}
const round=n=>Math.round(n*100)/100;
const median=sorted=>sorted.length%2 ? sorted[sorted.length>>1] : (sorted[sorted.length/2-1]+sorted[sorted.length/2])/2;
const desc=samples=>{
  const ms=samples.map(x=>x.ms).sort((a,b)=>a-b);
  const states=samples.map(x=>x.states);
  assert.ok(states.every(s=>s===states[0]),'state counts varied across identical inputs');
  return {p50:round(median(ms)),p95:ms.length>=20?round(ms[Math.ceil(ms.length*.95)-1]):null,
    minMs:round(ms[0]),maxMs:round(ms.at(-1)),states:states[0]};
};
const pct=(before,after)=>before?round((after-before)*100/before):null;
if(flag('list')) {console.log(fixtures.map(x=>x.name).join('\n'));process.exit(0);}
if(flag('quick')&&flag('profile')) throw Error('Choose --quick or --profile');
if(!value('baseline')) throw Error('Provide --baseline=/path/to/v87.cjs (see header for git show).');
const rounds=Number(value('rounds') ?? (flag('profile')?20:flag('quick')?1:3));
assert.ok(Number.isSafeInteger(rounds)&&rounds>=1,'--rounds must be a positive integer');
const warmups=flag('quick')?0:1;
const selected=fixtures.filter(f=>!value('only')||value('only').split(',').includes(f.name));
if(value('only')) for (const n of value('only').split(',')) assert.ok(selected.some(f=>f.name===n),'unknown --only='+n);
const baselineFile=resolve(value('baseline'));
// Content-pin the reference rather than silently comparing a candidate with itself.
// Normalize checkout line endings; the same git blob must also work on Windows.
const sourceDigest = file => createHash('sha256').update(readFileSync(file,'utf8').replace(/\r\n/g,'\n')).digest('hex');
const v87='e2384244784f30fac3ff32424715bff66de14e3ccbbb774ab65847d2b00dab11';
assert.equal(sourceDigest(baselineFile),v87,'--baseline must be the unmodified v87 solver in the header');
const baseline=loadSolver(baselineFile);
const candidate=loadSolver(value('solver')?resolve(value('solver')):resolve(dirname(fileURLToPath(import.meta.url)),'../src/solver.js'));
const report=[];
const suiteMs=[new Array(rounds).fill(0),new Array(rounds).fill(0)];
for(const [i,f] of selected.entries()){
  const measurements=[[],[]],solvers=[baseline,candidate];
  let expected;
  for(let n=-warmups;n<rounds;n++){
    // Alternate order by fixture and round so neither engine always gets the warmer run.
    const order=(i+n+warmups)%2?[1,0]:[0,1];
    const samples=[];
    for(const j of order) samples[j]=sample(f,solvers[j]);
    assert.deepStrictEqual(samples[1].result,samples[0].result,f.name+': public results differ');
    if(expected!==undefined) assert.deepStrictEqual(samples[0].result,expected,f.name+': baseline varied');
    expected=samples[0].result;
    if(n>=0) for(let j=0;j<2;j++){
      measurements[j].push({ms:samples[j].ms,states:samples[j].states}); suiteMs[j][n]+=samples[j].ms;
    }
  }
  const [before,after]=measurements.map(desc);
  const record={name:f.name,...summarize(expected),baseline:before,candidate:after,
    p50ChangePct:pct(before.p50,after.p50),statesChangePct:pct(before.states,after.states)};
  report.push(record);
  if(!flag('json')) console.log(f.name+': '+record.status+' '+before.p50+' → '+after.p50+' ms'+
    (after.p95===null?'':' (p95 '+before.p95+' → '+after.p95+' ms)')+'; states '+before.states+' → '+after.states);
}
const totals=suiteMs.map(xs=>round(median([...xs].sort((a,b)=>a-b))));
const states=['baseline','candidate'].map(k=>report.reduce((s,r)=>s+(r[k].states??0),0));
const suite={baselineMs:totals[0],candidateMs:totals[1],timeChangePct:pct(...totals),
  baselineStates:states[0],candidateStates:states[1],statesChangePct:pct(...states)};
if(flag('json')) console.log(JSON.stringify({node:process.version,rounds,warmups,suite,fixtures:report},null,2));
else console.log('Identical public outputs in '+report.length+' fixtures; '+rounds+' timed round(s) each. '+JSON.stringify(suite));

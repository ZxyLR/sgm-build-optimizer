const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {fill,prestige} = require('../src/abilities.js');
const tables = require('../data/abilities/levels.json');
const audit = require('../data/game-localization-audit.json');
const roster = vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../data/variants.js'),'utf8')+';VARIANTS');
const effects = require('../data/modifiers.json').effects;
const english = require('../data/abilities/en.json');
function slots(text) {
  const fields = [...text.matchAll(/\{\s*(\d+)([^}]*)\}/g)];
  return [...new Set(fields.map(m=>m[1]+(m[2].includes('%')?'x100':'')))].sort();
}

test('ability tables match the playable roster and pinned mirror',()=>{
  assert.equal(tables.commit,audit.commit);
  assert.deepEqual(Object.keys(tables.sa).sort(),Array.from(roster,v=>v.id).sort());
  for(const map of [tables.ma,tables.pa]) assert.deepEqual(Object.keys(map).sort(),[...new Set(roster.map(v=>v.ch))].sort());
  assert.deepEqual(tables.sa.pTalk[1].map(t=>t[2]),[2,2,2]);
  assert.deepEqual(tables.sa.nCrunch[0].map(t=>t[2]),[5,5,5]);
});

for(const lang of Object.keys(audit.localeHashes)) test('ability text and every level resolve in '+lang,()=>{
  const t=require('../data/abilities/'+lang+'.json');
  const valid=(text,values=[])=>{
    assert.ok(text?.trim());
    const rendered=fill(text,values);
    assert.doesNotMatch(rendered,/[{}]|<\/?[a-z][^>]*>|\b(?:NaN|undefined)\b/i);
  };
  for(const e of effects) assert.ok(t.statuses[e.id]?.trim(),e.id);
  // A few client translations omit a numeric field. Audit those exact
  // exceptions and require the unabridged English client template alongside.
  assert.deepEqual(Object.keys(t.reference||{}),audit.referenceBranches[lang]);
  function verify(features,strings,n,reference,id){
    assert.equal(features.length,2);
    for(const [i,levels] of features.entries()){
      assert.equal(levels.length,n);
      const key=id+':'+(i+1);
      const localized=slots(strings[i]), expected=slots(reference[i]);
      if(id && Object.hasOwn(t.reference||{},key)){
        assert.equal(t.reference[key],reference[i]);
        assert.ok(localized.length<expected.length && localized.every(k=>expected.includes(k)),key);
        for(const values of levels)valid(t.reference[key],values);
      } else assert.deepEqual(localized,expected,strings[i]);
      for(const values of levels)valid(strings[i],values);
    }
  }
  for(const {id} of roster) {
    const [name,...features]=t.sa[id];
    valid(name);
    verify(tables.sa[id],features,3,english.sa[id].slice(1),id);
  }
  for(const id of Object.keys(tables.ma)){
    const {ca,ma,pa}=t.characters[id];
    for(const text of [...ca,ma[0],ma[1][0],ma[2][0],pa[0]])valid(text);
    verify(tables.ma[id],ma.slice(1).map(f=>f[1]),11,english.characters[id].ma.slice(1).map(f=>f[1]));
    assert.deepEqual(slots(pa[1]),slots(english.characters[id].pa[1]),pa[1]);
    for(let n=1;n<=100;n++)valid(pa[1],prestige(id,tables.pa[id],n));
  }
});

test('percent, fractional and prestige values follow client conventions',()=>{
  assert.equal(fill('{0:0%} / {1}% / {2:0.0}',[0.3,1.5,-2.5]),'30% / 1.5% / 2.5');
  assert.deepEqual(prestige('va',tables.pa.va,1),[4,1,10,0.75]);
  assert.deepEqual(prestige('be',tables.pa.be,100),[50,30,20]);
  assert.equal(prestige('bb',tables.pa.bb,99)[2],49.5);
  assert.equal(prestige('bb',tables.pa.bb,100)[2],60);
  assert.equal(prestige('mf',tables.pa.mf,100)[2],5);
  assert.throws(()=>fill('{0}',[null]));
});

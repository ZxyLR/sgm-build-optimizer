const {test} = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = p => fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const json = p => JSON.parse(read(p));
const roster = require('../data/variants.js');
const moves = json('data/moves.json');
const raid = json('data/raid-bosses.json');
const evidence = json('data/game-localization-audit.json');
const localeIDs = Object.keys(evidence.localeHashes);
const iframe = {window:{},location:{search:''},URLSearchParams,document:{readyState:'loading',addEventListener(){}}};
vm.createContext(iframe);
for(const file of ['data/i18n/es.js','src/locales.js','src/i18n.js'])vm.runInContext(read(file),iframe);
const english = iframe.window.SGM_I18N.CHAR_EN;
const es = iframe.window.SGM_ES_DATA;
const entries = rows => Object.fromEntries(rows);

test('nine language payloads reproduce the pinned in-game labels and raid ability text',()=>{
  assert.equal(localeIDs.length,9);
  assert.deepEqual({...iframe.window.SGM_LOCALES.game('en').characters},{...english});
  assert.equal(iframe.window.SGM_LOCALES.game('es'),es);
  const characters=[...new Set(roster.map(x=>x.ch))].sort();
  assert.equal(characters.length,18);
  assert.equal(roster.length,311);
  assert.equal(Object.values(moves).filter(x=>x.type!=='GUEST').length,246);
  assert.equal(Object.values(moves).filter(x=>x.type==='GUEST').length,60);
  for(const l of localeIDs){
    const extra = !['zh','en','es'].includes(l) ? json('data/locales/'+l+'.json') : null;
    const dictionary = extra?.game || (l==='es'?es:null);
    if(dictionary)assert.equal(dictionary.sourceUrl,'https://github.com/Krazete/sgm/blob/'+evidence.commit+'/data/'+l+'.json');
    const baseKey = l==='zh'?'cn':'en';
    const cMap = entries(characters.map(k=>[k,dictionary?.characters[k] ?? (l==='en'?english[k]:roster.find(x=>x.ch===k).chCN)]));
    const vMap = entries(roster.map(v=>[v.id,dictionary?.variants[v.id]??v[baseKey]]));
    const mMap = entries(Object.entries(moves).map(([id,m])=>[id,dictionary?.moves[id]??m[baseKey]]));
    const raidFields = entries(raid.bosses.map(b=>[b.id, entries(['name','title','character','abilities'].map(k=>[k,extra?.raidBosses[b.id][k]??b[k][l]]))]));
    const hash = crypto.createHash('sha256').update(JSON.stringify({cMap,vMap,mMap,raidFields})).digest('hex');
    assert.equal(hash,evidence.localeHashes[l],l+' game strings drifted from the pinned audit');
    for(const [id,kind] of Object.entries(moves)) if(kind.type==='GUEST' && dictionary) {
      assert.ok(dictionary.guestTitles[id],l+' missing title '+id);
      assert.ok(mMap[id].endsWith((l==='ja'?'・':' · ')+dictionary.guestTitles[id]),l+' missing pair '+id);
    }
  }
  assert.deepEqual(raid.meta.abilityLevels,evidence.displayLevels);
});

test('all client skills and paired status terms match both the offline audit and the codex',()=>{
  const modifiers=json('data/modifiers.json').effects;
  const esCtx={window:{}};
  vm.runInNewContext(read('data/i18n/modifiers-es.js'),esCtx);
  assert.equal(evidence.coverage.statusTerms,39);
  assert.equal(evidence.coverage.signatureTemplates,622);
  assert.equal(evidence.coverage.characterTemplates,72);
  assert.deepEqual(Object.keys(evidence.statusSourceKeys),modifiers.map(e=>e.id));
  for(const lang of localeIDs){
    const skills=json('data/abilities/'+lang+'.json');
    const hash=crypto.createHash('sha256').update(JSON.stringify(skills)).digest('hex');
    assert.equal(hash,evidence.abilityHashes[lang],lang+' client skill text drift');
    const dictionary=lang==='es' ? esCtx.window.SGM_MODIFIERS_ES
      : ['en','zh'].includes(lang) ? null : json('data/locales/'+lang+'.json').modifiers;
    for(const e of modifiers){
      const name=dictionary ? dictionary[e.id].name : e[lang];
      assert.equal(name,skills.statuses[e.id],lang+' status drift: '+e.id);
      if(lang==='ja')assert.equal(name,e.jp,'secondary Japanese name: '+e.id);
    }
  }
});

test('localized display values do not get translated a second time',()=>{
  const packs = entries(localeIDs.slice(3).map(l=>[l,json('data/locales/'+l+'.json')]));
  // The i18n closure reads get lazily; the shared frozen API is replaced in a new context.
  const ctx = {...iframe,window:{SGM_LOCALES:{...iframe.window.SGM_LOCALES,get:l=>packs[l]}}};
  vm.createContext(ctx);
  vm.runInContext(read('data/variants.js')+'\n'+read('src/i18n.js'),ctx);
  const i18n=ctx.window.SGM_I18N;
  i18n.registerMoves(moves);
  for(const [l,p] of Object.entries(packs)){
    for(const v of [...Object.values(p.game.characters),...Object.values(p.game.variants),...Object.values(p.game.moves)])
      assert.equal(i18n.translateText(v,l),v,l+' could not preserve '+v);
  }
  assert.equal(i18n.translateText('生命線維 · ダブル','ja'),'生命線維 · ダブル');
});

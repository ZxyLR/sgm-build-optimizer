const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const getJSON=p=>JSON.parse(read(p));
const ids=['ja','ko','fr','de','ru','pt-br'];
const source=read('src/i18n.js');
const english=vm.runInNewContext('('+source.match(/const UI_EN = (\{[\s\S]*?\n  \});/)[1]+')');
const ctx={window:{}};
vm.runInNewContext(read('src/i18n-es.js'),ctx);
const spanish=ctx.window.SGM_ES_UI;
const han=s=>/\p{Script=Han}/u.test(s);
const keyset=new Set([...Object.keys(english),...Object.keys(spanish)].map(k=>k.trim()).filter(han));
const gameVariants=vm.runInNewContext(read('data/variants.js')+'\nVARIANTS');
const gameMoves=getJSON('data/moves.json');
const effects=getJSON('data/modifiers.json').effects;
const bosses=getJSON('data/raid-bosses.json').bosses;
const raidKeys=Object.keys(vm.runInNewContext('('+read('src/raid-codex.js').match(/const STR = (\{[\s\S]*?\n\});/)[1]+')').es);
const navKeys=['图鉴','角色与首领图鉴','卡面','自定义卡面'];
const modifierKeys=[...read('modifiers.html').matchAll(/\bL\(\s*'([^']+)'/g)].map(m=>m[1].trim()).filter(han);
// Active source keys are what the pages actually consume. Packs also keep
// historic/legacy keys, so the report separates required source coverage from
// cross-pack gaps that can be batch-synced later.
const activeUIKeys=[...new Set([...keyset,...navKeys,'主导航','选择语言','切换语言',...modifierKeys])].sort();
const activeUISet=new Set(activeUIKeys);
const packs=Object.fromEntries(ids.map(id=>[id,getJSON(`data/locales/${id}.json`)]));
const unionUIKeys=[...new Set(ids.flatMap(id=>Object.keys(packs[id].ui||{})))].sort();
const names=(o,k,where)=>assert.ok(typeof o?.[k]==='string'&&o[k].trim(),`${where}: missing ${k}`);
const placeholders=value=>[...String(value??'').matchAll(/\{(\d+)(?::0%)?\}/g)].map(m=>m[1]).sort();
const samePlaceholders=(key,value)=>JSON.stringify(placeholders(key))===JSON.stringify(placeholders(value));

function buildUIReport(){
 const localeReports={};
 const missingKeys={};
 for(const id of ids){
   const ui=packs[id].ui||{};
   const missingSource=activeUIKeys.filter(key=>typeof ui[key]!=='string'||!ui[key].trim());
   const missingFromOtherPacks=unionUIKeys.filter(key=>!(key in ui));
   const placeholderMismatches=activeUIKeys
     .filter(key=>typeof ui[key]==='string'&&ui[key].trim()&&!samePlaceholders(key,ui[key]))
     .map(key=>({key,expected:placeholders(key),actual:placeholders(ui[key]),value:ui[key]}));
   localeReports[id]={
     uiKeys:Object.keys(ui).length,
     missingSource,
     missingFromOtherPacks,
     extraLegacyKeys:Object.keys(ui).filter(key=>!activeUISet.has(key)).length,
     placeholderMismatches,
     emptyValues:Object.keys(ui).filter(key=>typeof ui[key]!=='string'||!ui[key].trim()),
   };
   missingKeys[id]=missingFromOtherPacks.map(key=>({
     key,
     presentIn:ids.filter(other=>key in (packs[other].ui||{})),
   }));
 }
 return {
   generatedBy:'test/locales.test.cjs',
   reference:{activeSourceKeys:activeUIKeys.length,packUnionKeys:unionUIKeys.length},
   locales:localeReports,
   missingKeys,
 };
}

for(const id of ids) test(`${id} covers optimizer text, game labels, modifiers and raid entries`,()=>{
 const pack=packs[id];
 for(const key of keyset) names(pack.ui,key,id+' UI');
 for(const v of gameVariants){
   names(pack.game?.characters,v.ch,id+' fighters');
   names(pack.game?.variants,v.id,id+' variants');
 }
 for(const move of Object.keys(gameMoves)) names(pack.game?.moves,move,id+' moves');
 for(const effect of effects){
   const entry=pack.modifiers?.[effect.id];
   names(entry,'name',id+' '+effect.id);
   names(entry,'desc',id+' '+effect.id);
   assert.equal(entry.notes.length,effect.notes.length,id+' notes '+effect.id);
   assert.equal(entry.users.length,effect.users.length,id+' owners '+effect.id);
   assert(entry.notes.every(v=>typeof v==='string'&&v.trim()));
   assert(entry.users.every(v=>typeof v==='string'&&v.trim()));
 }
 assert.equal(pack.modifierRules.length,4);
 for(const [title,body] of pack.modifierRules){
   assert(title.trim()&&body.trim());
   assert.doesNotMatch(body,/<(?!\/?em\b)[^>]*>/i);
 }
 for(const k of raidKeys) names(pack.raidUI,k,id+' raid UI');
 assert.match(pack.raidUI.update,/\{v\}/);
 assert.match(pack.raidUI.update,/\{d\}/);
 assert.match(pack.raidUI.order,/\{n\}/);
 for(const key of navKeys) names(pack.ui,key,id+' nav UI');
 for(const b of bosses){
   const copy=pack.raidBosses?.[b.id];
   for(const k of ['name','title','character','element','tier','summary']) names(copy,k,id+' '+b.id);
   assert.equal(copy.abilities.length,b.abilities.zh.length);
   assert(copy.abilities.every(v=>typeof v==='string'&&v.trim()));
 }
});

test('locale UI missing-key report lists per-language gaps for batch sync', (t) => {
 const report=buildUIReport();
 const reportDir=path.join(root,'test-results');
 const reportFile=path.join(reportDir,'locales-ui-report.json');
 fs.mkdirSync(reportDir,{recursive:true});
 fs.writeFileSync(reportFile,JSON.stringify(report,null,2)+'\n');
 t.diagnostic(`active UI keys: ${report.reference.activeSourceKeys} · pack union: ${report.reference.packUnionKeys} · report: ${path.relative(root,reportFile)}`);
 for(const id of ids){
   const item=report.locales[id];
   t.diagnostic(`${id}: ui=${item.uiKeys} · missingSource=${item.missingSource.length} · missingFromOtherPacks=${item.missingFromOtherPacks.length} · extraLegacy=${item.extraLegacyKeys}`);
   if(item.missingFromOtherPacks.length){
     const sample=item.missingFromOtherPacks.slice(0,8).join(' / ');
     const more=item.missingFromOtherPacks.length>8?` … (+${item.missingFromOtherPacks.length-8})`:'';
     t.diagnostic(`  ${sample}${more}`);
   }
 }
 for(const id of ids){
   const item=report.locales[id];
   assert.deepEqual(item.missingSource,[],`${id}: active UI keys missing from pack`);
   assert.deepEqual(item.emptyValues,[],`${id}: empty UI values`);
   assert.deepEqual(item.placeholderMismatches,[],`${id}: placeholder mismatch`);
 }
});

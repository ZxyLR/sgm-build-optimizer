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
const keyset=new Set([...Object.keys(english),...Object.keys(spanish)].map(k=>k.trim()).filter(k=>/\p{Script=Han}/u.test(k)));
const gameVariants=vm.runInNewContext(read('data/variants.js')+'\nVARIANTS');
const gameMoves=getJSON('data/moves.json');
const effects=getJSON('data/modifiers.json').effects;
const bosses=getJSON('data/raid-bosses.json').bosses;
const raidKeys=Object.keys(vm.runInNewContext('('+read('src/raid-codex.js').match(/const STR = (\{[\s\S]*?\n\});/)[1]+')').es);
const navKeys=['图鉴','角色与首领图鉴','卡面','自定义卡面'];
const names=(o,k,where)=>assert.ok(typeof o?.[k]==='string'&&o[k].trim(),`${where}: missing ${k}`);

for(const id of ids) test(`${id} covers optimizer text, game labels, modifiers and raid entries`,()=>{
 const pack=getJSON(`data/locales/${id}.json`);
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

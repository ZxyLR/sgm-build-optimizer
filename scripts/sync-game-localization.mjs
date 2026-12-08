#!/usr/bin/env node
// Rebuild only source-backed game strings. Never change tool prose or solver data.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const source=process.argv[2];
const check=process.argv.includes('--check');
if(!source || source.startsWith('--')) throw Error('Usage: node scripts/sync-game-localization.mjs /path/to/sgm [--check]');
const commit='e93dc10bf8d03b2eaa95c237aff771c4134cee4c';
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const json=p=>JSON.parse(read(p));
const upstream=p=>JSON.parse(execFileSync('git',['-C',source,'show',commit+':data/'+p+'.json'],{encoding:'utf8',maxBuffer:8<<20}));
const locales={zh:'zh-cn',en:'en',es:'es',ja:'ja',ko:'ko',fr:'fr',de:'de',ru:'ru','pt-br':'pt-br'};
const readPack=id=>json('data/locales/'+id+'.json');
const packs=Object.fromEntries(Object.keys(locales).slice(3).map(id=>[id,readPack(id)]));
const parseES={window:{}};vm.runInNewContext(read('data/i18n/es.js'),parseES);
const es=parseES.window.SGM_ES_DATA;
const roster=vm.runInNewContext(read('data/variants.js')+'\nVARIANTS');
const moves=json('data/moves.json'), raid=json('data/raid-bosses.json');
const chars=upstream('characters'), variants=upstream('variants'), guests=upstream('gss');
const effects=Object.create(null);
for(const x of [...Object.values(upstream('sms')),...Object.values(upstream('bbs'))]) {
  if(x.icon && x.title) (effects[x.base+'|'+x.icon]??=new Set()).add(x.title);
}
const moveKeys=Object.fromEntries(Object.entries(moves).map(([id,m])=>{
  if(m.type==='GUEST'){
    const a=guests[id.replaceAll('_','-')];
    if(!a?.name||!a?.title||a.base!==m.ch)throw Error('Unmatched guest '+id);
    return [id,[a.name,a.title]];
  }
  const a=[...(effects[m.ch+'|'+m.icon]||[])];
  if(a.length!==1)throw Error('Missing or ambiguous move '+id);
  return [id,a];
}));
const client=Object.fromEntries(Object.entries(locales).map(([id,f])=>[id,upstream(f)]));
const extract=(dict,key)=>{
  const value=dict[key];
  if(typeof value!=='string'||!value.trim())throw Error('Missing client string '+key);
  // Extracted PT-BR and two Chinese names contain trailing CRs. Keep visible
  // characters, punctuation and internal spacing exactly as recorded.
  return value.trimEnd();
};
const displayLevels={
  crittyKitty:[1,4,3,2,1],elizaRaidBoss:[1,3,3,1,1],goku:[5,1,3,1,2],
};
const metadata={source:'Krazete/sgm client-string mirror',commit,sourceUrl:'https://github.com/Krazete/sgm/tree/'+commit+'/data',
  coverage:{characters:Object.keys(chars).length,variants:roster.length,regularMoves:Object.values(moveKeys).filter(k=>k.length===1).length,guestMoves:Object.values(moveKeys).filter(k=>k.length===2).length,bosses:raid.bosses.length,raidAbilities:15},
  excludedNonPlayableVariants:Object.keys(variants).filter(id=>!roster.some(v=>v.id===id)).sort(),
  displayLevels, localeHashes:{}
};
const render=(template,values)=> {
  const rendered=template.replace(/\{(\d+)(?::(0%))?\}/g,(_,i,pct)=>{
    const x=values[Number(i)];
    if(!Number.isFinite(x))throw Error('Missing raid value index '+i);
    return pct?Math.round(x*100)+'%':String(x);
  });
  if(/\{\d/.test(rendered))throw Error('Unresolved raid template');
  return rendered;
};
for(const [lang,dict] of Object.entries(client)){
  const vMap=Object.fromEntries(roster.map(v=>[v.id,extract(dict,variants[v.id]?.name)]));
  const cMap=Object.fromEntries(Object.entries(chars).map(([id,v])=>[id,extract(dict,v.name)]));
  const mMap=Object.fromEntries(Object.entries(moveKeys).map(([id,keys])=>[id,keys.map(key=>extract(dict,key)).join(lang==='ja'?'・':' · ')]));
  const guestTitles=Object.fromEntries(Object.entries(moveKeys).filter(([,keys])=>keys.length===2).map(([id,keys])=>[id,extract(dict,keys[1])]));
  const raidFields={};
  for(const b of raid.bosses){
    const ref=variants[b.id], traits=ref.sa.features.filter(x=>x.description);
    if(traits.length!==5)throw Error('Raid feature count '+b.id);
    const values={
      name:extract(dict,ref.name),title:extract(dict,ref.sa.title),character:cMap[ref.base],
      abilities:traits.map((f,i)=>render(extract(dict,f.description),f.tiers.find(t=>t.level===displayLevels[b.id][i]).values)),
    };
    raidFields[b.id]=values;
    for(const [k,value] of Object.entries(values)){
      if(packs[lang]) packs[lang].raidBosses[b.id][k]=value;
      else b[k][lang]=value;
    }
  }
  metadata.localeHashes[lang]=createHash('sha256').update(JSON.stringify({cMap,vMap,mMap,raidFields})).digest('hex');
  if(lang==='es'){
    Object.assign(es,{characters:cMap,variants:vMap,moves:mMap,guestTitles});
  } else if(!packs[lang]){
    for(const v of roster){v.chCN=lang==='zh'?cMap[v.ch]:v.chCN;v[lang==='zh'?'cn':'en']=vMap[v.id];}
    for(const [id,m] of Object.entries(moves))m[lang==='zh'?'cn':'en']=mMap[id];
  } else {
    const pack=packs[lang], old=pack.game;
    // Some guide/UI dictionaries explicitly repeat character or move names.
    // Update exact old values only; leave independently authored sentences alone.
    for(const [id,m] of Object.entries(moves)){
      if(Object.hasOwn(pack.ui,m.cn) && pack.ui[m.cn]===old.moves[id])pack.ui[m.cn]=mMap[id];
    }
    for(const v of roster)if(Object.hasOwn(pack.ui,v.chCN) && pack.ui[v.chCN]===old.characters[v.ch])pack.ui[v.chCN]=cMap[v.ch];
    Object.assign(old,{characters:cMap,variants:vMap,moves:mMap,guestTitles});
  }
}
// The source template for Doomsayer explicitly names the Air element.
for(const [table,value] of [[es.elements,'Aire'],[packs.fr.game.elements,'Air'],[packs.de.game.elements,'Luft']]){
  for(const alias of ['a','air','wind','风'])table[alias]=value;
}
const boss=raid.bosses.find(b=>b.id==='elizaRaidBoss');
boss.element.en='Air';boss.element.es='Aire';packs.fr.raidBosses[boss.id].element='Air';packs.de.raidBosses[boss.id].element='Luft';
raid.meta.sourceUrl=metadata.sourceUrl;
raid.meta.abilityLevels=displayLevels;

function emit(p,text){if(read(p)===text)return;if(check)throw Error('Localization drift: '+p);fs.writeFileSync(path.join(root,p),text);}
const pretty=obj=>JSON.stringify(obj,null,2)+'\n';
for(const [lang,pack] of Object.entries(packs))emit('data/locales/'+lang+'.json',pretty(pack));
emit('data/i18n/es.js','/* Generated from the pinned Skullgirls Mobile client-string mirror. */\nwindow.SGM_ES_DATA = '+JSON.stringify(es,null,2)+';\n');
emit('data/raid-bosses.json',pretty(raid));
if(check){
  if(JSON.stringify(json('data/moves.json'))!==JSON.stringify(moves)||
     JSON.stringify(vm.runInNewContext(read('data/variants.js')+'\nVARIANTS'))!==JSON.stringify(roster))throw Error('Base name drift');
} else {
  // Retain the existing compact layout in these hand-maintained tables.
  for(const [file,items,key] of [['data/moves.json',moves,'move'],['data/variants.js',roster,'variant']]){
    const old=read(file);
    const updated=key==='variant'?old.replace(/^ +\{.*\}(?=,?$)/gm,line=>{
      const x=JSON.parse(line.trim()); const y=items.find(v=>v.id===x.id);
      return line.replace(JSON.stringify(x),JSON.stringify(y));
    }):old.replace(/("([^"]+)": \{[^{}]+\})/g,(line,whole,id)=>{
      const x=JSON.parse('{'+whole+'}')[id], y=items[id];
      return y?line.replace(/"(en|cn)": "(?:[^"\\]|\\.)*"/g,(_,k)=>'"'+k+'": '+JSON.stringify(y[k])):line;
    });
    if(JSON.stringify(key==='variant'?vm.runInNewContext(updated+'\nVARIANTS'):JSON.parse(updated))!==JSON.stringify(items))throw Error('Could not preserve source layout: '+file);
    emit(file,updated);
  }
}
const report='data/game-localization-audit.json';
if(!fs.existsSync(path.join(root,report))&&!check)fs.writeFileSync(path.join(root,report),'');
emit(report,pretty(metadata));
console.log('Verified '+Object.keys(locales).length+' languages at '+commit);

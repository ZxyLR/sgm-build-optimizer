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

function emit(p,text){
  const file=path.join(root,p);
  if(fs.existsSync(file)&&read(p).replaceAll('\r\n','\n')===text)return;
  if(check)throw Error('Localization drift: '+p);
  fs.writeFileSync(file,text);
}
// Keep the nine sets of client strings separate from the shared numerical
// tables. The gallery loads just the active language when a card is opened.
const abilitiesDir='data/abilities';
if(!check) fs.mkdirSync(path.join(root,abilitiesDir),{recursive:true});
const byCharacter=fn=>Object.fromEntries(Object.entries(chars).map(([id,c])=>[id,fn(c)]));
const byVariant=fn=>Object.fromEntries(roster.map(({id,ch})=>{
  if(variants[id]?.base!==ch)throw Error('Ability character mismatch: '+id);
  return [id,fn(variants[id].sa)];
}));
function features(ability){
  const rows=ability.features.filter(f=>f.description);
  if(rows.length!==2)throw Error('Unexpected ability branches: '+ability.title);
  return rows;
}
function levels(ability,count){
  return features(ability).map(f=>{
    if(f.tiers.length!==count||f.tiers.some((t,i)=>t.level!==i+1||!t.values.every(v=>v===null||Number.isFinite(v))))
      throw Error('Invalid tiers: '+f.description);
    return f.tiers.map(t=>t.values.map(v=>v===null?null:Number(v.toFixed(6))));
  });
}
const tables={
  commit,
  sa:byVariant(sa=>levels(sa,3)),
  ma:byCharacter(c=>levels(c.ma,11)),
  pa:byCharacter(({pa:{description,title,...values}})=>values),
};
// 8.11 patch notes supply two missing intervals in the 9.0 mirror.
// https://hub.skullgirlsmobile.com/news/updates/game-update-811-patch-notes-hush-hush-restless-nightmare
tables.sa.nCrunch[0][0][2] ??= 5;
for(const tier of tables.sa.pTalk[1])tier[2] ??= 2;
emit(abilitiesDir+'/levels.json',JSON.stringify(tables)+'\n');
const effectsList=json('data/modifiers.json').effects;
const statusES={window:{}};
vm.runInNewContext(read('data/i18n/modifiers-es.js'),statusES);
for(const [lang,dict] of Object.entries(client)){
  const text=key=>extract(dict,key).replace(/<\/?color(?:=#[0-9a-f]+)?>/gi,'').trim();
  const pair=f=>[text(f.title),text(f.description)];
  const strings={
    statuses:Object.fromEntries(effectsList.map(e=>[e.id,lang==='es'
      ? statusES.window.SGM_MODIFIERS_ES[e.id].name : packs[lang]?.modifiers[e.id].name ?? e[lang]])),
    sa:byVariant(sa=>[text(sa.title),...features(sa).map(f=>text(f.description))]),
    characters:byCharacter(c=>({
      ca:pair(c.ca),ma:[text(c.ma.title),...features(c.ma).map(pair)],pa:pair(c.pa)
    }))
  };
  // Some localizations in the pinned mirror omit tier parameters or point
  // at another field. Keep corrections here so a future sync can audit them.
  const {sa,characters}=strings;
  if(['es','pt-br','ru','de'].includes(lang))sa.cGuy[2]=sa.cGuy[2].replace('{1}','{0}');
  if(lang==='fr'){
    sa.nCrunch[2]=sa.nCrunch[2].replace('{2}','{1}');
    sa.roseTinted[1]=sa.roseTinted[1].replace('{0}%','{1}%');
  }
  // 8.2 changed the ENRAGE interval to five combo hits, as in all three tiers.
  // https://hub.skullgirlsmobile.com/news/updates/game-update-82-patch-notes-in-with-the-old-retro-reload-rumble
  if(lang==='en')sa.mSonic[1]=sa.mSonic[1].replace('10th COMBO HIT','{2} COMBO HITS');
  if(lang==='de'){
    sa.galaxy[2]=sa.galaxy[2].replace('{0:0}%','{0:0%}');
    sa.bBomb[2]=sa.bBomb[2].replace('{0} Stapel','{1} Stapel');
    characters.pw.ma[2][1]=characters.pw.ma[2][1].replace('für {0} Sekunden RÜSTUNG','für {1} Sekunden RÜSTUNG');
    sa.fEnds[1]+=' für {1} Sekunden.';
    sa.wresX[2]+=' für {1} Sekunden.';
  }
  if(lang==='es')sa.nSense[1]=sa.nSense[1].replace('obtienes EFECTOS','obtienes {0} EFECTOS');
  if(lang==='ja'){
    sa.aEgo[1]=sa.aEgo[1].replace('デバフを与える','デバフを {0} 秒間与える');
    sa.twist[2]='ブロックバスターがチャージ済みの時に攻撃を受けると、{0:0%} の確率で {1} 秒間、回避と瘴気を得る。';
  }
  if(lang==='ko')sa.bYaga[2]=sa.bYaga[2].replace('10초 동안','{0}초 동안');
  // eSax awards a timed buff. Only the English template includes its duration.
  sa.eSax[2]={
    zh:'每造成 {0} 次连击，即可获得一项持续 {1} 秒的随机增益。',
    ja:'{0} ヒットコンボごとにランダムなバフを {1} 秒間得る。',
    ko:'콤보 {0}회마다 {1}초 동안 무작위 이로운 효과를 얻습니다.',
    es:'Obtienes un EFECTO POSITIVO aleatorio durante {1} segundos por cada {0} GOLPES DE COMBO.',
    fr:'Octroie un BUFF aléatoire pendant {1} s tous les {0} COUPS DE COMBO.',
    de:'Gewährt bei jedem {0}. Treffer einer Kombo für {1} Sekunden einen zufälligen BUFF.',
    ru:'Дает случайный ПОЛОЖИТЕЛЬНЫЙ эффект на {1} сек. за каждые {0} КОМБО-УДАРОВ.',
    'pt-br':'Ganhe um EFEITO POSITIVO aleatório por {1} s a cada {0} GOLPES DE COMBO.',
  }[lang]??sa.eSax[2];
  emit(abilitiesDir+'/'+lang+'.json',JSON.stringify(strings)+'\n');
}
const pretty=obj=>JSON.stringify(obj,null,2)+'\n';
for(const [lang,pack] of Object.entries(packs)){
  if(JSON.stringify(readPack(lang))!==JSON.stringify(pack))emit('data/locales/'+lang+'.json',pretty(pack));
}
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

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');
const read = p => fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const game = vm.runInNewContext(read('data/variants.js')+'\nVARIANTS');
const {schema,variants}=JSON.parse(read('data/variant-easter-eggs.json'));
const imprints=JSON.parse(read('data/variant-imprints.json'));
const statuses=new Set(['confirmed','documented','inferred','original','unknown']);
const marks=new Set('parasol comet clock halo mask crown rose wing moon star flame bolt wave drop snow gem eye key blade card paw gear note orbit spiral cross screen mushroom feather bell hat ribbon heart book leaf skull glove thread shell tower claw prism generic sandwich vacuum camera glasses zipper mallet cup shield banana redring dolphin chair diving scales shears triforce gamepad headset'.split(' '));
const patterns=new Set('rays ripple lattice sparks weave orbits'.split(' '));
const forbidden=/[\p{Cc}\p{Cf}<>\n]/u;
test('the collector catalog is keyed by every playable fighter variant with no orphans',()=>{
  assert.equal(schema,1);
  assert.deepEqual(Object.keys(variants).sort(),Array.from(game,v=>v.id).sort());
  for (const {id,ch,en,cn} of game) {
    const row=variants[id];
    assert.equal(row.name.en,en,id);
    assert.equal(row.name.zh,cn,id);
    assert.equal(row.fighter,ch,id);
    assert(statuses.has(row.status),id);
    assert(!Object.hasOwn(row,'sourceTag'),id+' legacy uncurated source labels must stay gone');
    const {editionFor}=require('../src/card.js');
    assert(marks.has(row.mark)||row.mark==='grassBlock'||(row.markVector&&editionFor({id},variants,'zh').vector===row.markVector),id);
    assert.equal(editionFor({id},variants,'zh').mark,row.mark,id);

    assert(patterns.has(row.pattern),id);
    if (row.accentMark) assert(marks.has(row.accentMark) && row.accentMark !== row.mark,id+' accent');
    if (row.status === 'inferred') assert(row.neutralCaption?.zh && row.neutralCaption.en,id+' neutral caption');
    assert(row.note.trim()&&row.motif.trim(),id);
    assert(row.references.length>0,id+' needs a source or roster record');
    for(const source of row.references){
      assert.equal(new URL(source.url).protocol,'https:');
      assert(source.title.trim(),id);
      assert(['official','community','roster'].includes(source.kind),id);
    }
    if(row.status==='confirmed')assert(row.references.some(r=>r.kind==='official'),id);
    for (const [locale,phrase] of Object.entries(row.caption)) {
      assert(phrase.trim()&&!forbidden.test(phrase),id+' '+locale);
      assert(Array.from(phrase).length<=48,id+' caption too long: '+phrase);
    }
    assert(row.caption.zh&&row.caption.en,id+' bilingual captions');
    assert(!Object.hasOwn(row,'credit'),id+' legacy work title credit must not be kept');
    if (row.creditScope != null) assert(['name','quote','theme'].includes(row.creditScope),id);
    assert(Object.hasOwn(row,'characterCredit'),id+' needs explicit credit review');
    if(row.characterCredit) assert(row.characterCredit.zh&&row.characterCredit.en,id+' bilingual character credit');
    for(const label of Object.values(row.characterCredit||{})){
      assert(label.trim() && !forbidden.test(label),id+' invalid printed credit');
      assert(Array.from(label).length<=90,id+' printed credit too long');
      assert(!/https?:|update notes|逐变体社区考据|[《》〈〉]|配色：|名称：|台词：/i.test(label),id+' bibliography leaked onto card');
    }

  }
});
test('Umbrella alt-timeline vs Neopolitan are separate sourced references',()=>{
  const death=variants.wishfulEater, neo=variants.eagerDeceiver;
  assert.match(death.references.map(x=>x.work||'').join(' '),/Skullgirls/i);
  assert.doesNotMatch(death.references.map(x=>x.work||'').join(' '),/RWBY/i);
  assert.match(neo.references.map(x=>x.work||'').join(' '),/RWBY/i);
  assert.notEqual(neo.mark,death.mark);
});

test('the five Wiki follow-ups retain source confidence and THE WORLD is an explicit imprint', () => {
  for(const id of ['bBox','rBlight']) assert.equal(variants[id].status,'original',id);
  for(const id of ['lSick','gGremlin','rCord']) {
    assert.equal(variants[id].status,'documented',id);
    assert(variants[id].references.some(r=>r.kind==='community'&&new URL(r.url).hostname==='wikiwiki.jp'),id);
  }
  assert.equal(variants.sOut.signature,'THE WORLD');
  assert.equal(variants.sOut.caption.zh,'砸！瓦鲁多！');
  assert.equal(variants.sOut.originalText,'ザ・ワールド！');
  assert.match(variants.sOut.motif,/钟面/);
  for(const [id,row] of Object.entries(variants)) if(row.signature) {
    assert(['confirmed','documented','original'].includes(row.status),id);
    assert.equal(row.signature,row.caption.en,id);
    if (row.signatureSource) assert.equal(new URL(row.signatureSource).protocol,'https:',id);
    assert(!forbidden.test(row.signature)&&Array.from(row.signature).length<=48,id);
  }
});


test('every roster collector imprint resolves in all nine interfaces, with sourced original overrides',()=>{
  const {editionFor}=require('../src/card.js');
  for(const [id,row] of Object.entries(variants)) {
    if(row.originalText) {
      assert(!forbidden.test(row.originalText)&&Array.from(row.originalText).length<=48,id);
      assert(row.originalSource||row.references.length,id);
      if(row.originalSource) assert.equal(new URL(row.originalSource).protocol,'https:',id);
    }
    for(const locale of ['zh','en','es','fr','de','ru','pt-br','ja','ko']) {
      const edition=editionFor({id},variants,locale);
      assert(edition.caption.length,id+' '+locale);
      assert.doesNotMatch(edition.caption,/ · [A-F0-9]{5}$/);
      if(row.originalText && locale!=='zh') assert.equal(edition.caption,row.originalText,id+' '+locale);
    }
  }
});


test('exported clues conceal identified origins while keeping official roster names separate',()=>{
  const {editionFor}=require('../src/card.js');
  const compact=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
  const named={
    rNerv:/EVA.?0?1|エヴァ|初号機|初号机/i,
    rCord:/denji|chainsaw man|チェンソーマン|电锯人|電次/i,
    sOut:/\bDIO\b|\bJOJO\b/i,
    dMight:/batman|蝙蝠侠/i,
    nyan:/Iron Man|钢铁侠/i,
    rStar:/Rose Quartz|玫瑰石英/i,
    littleSister:/Little Sister|小妹妹/i,
  };
  for(const [id,row] of Object.entries(variants)){
    const spoilers=[row.name.en,row.name.zh,...row.references.map(r=>r.work)].filter(Boolean).map(compact);
    for(const lang of ['zh','en','es','fr','de','ru','pt-br','ja','ko']){
      const edition=editionFor({id},variants,lang,imprints);
      assert(!Object.hasOwn(edition,'source'),id+' leaked uncurated bibliography');
      const work=imprints.works[id]?.[lang] || imprints.works[id]?.en;
      const body=['confirmed','documented','original'].includes(row.status) ? [work ? `《${work}》` : '',
        row.characterCredit?.[lang] || row.characterCredit?.en].filter(Boolean).join(' · ') : '';
      if (body && row.creditScope) {
        assert(edition.credit.endsWith(body) && edition.credit.length>body.length,id+' '+lang+' visible scoped attribution');
      } else {
        assert.equal(edition.credit,body,id+' '+lang+' muted attribution');
      }
      assert.notEqual(compact(edition.credit),compact(edition.caption),id+' duplicated attribution in clue');
      assert(!spoilers.includes(compact(edition.caption)),id+' printed a card or franchise name');
      if(named[id])assert.doesNotMatch(edition.caption,named[id],id+' '+lang);
    }
  }
  assert.equal(editionFor({id:'sOut'},variants,'zh',imprints).credit,'《JOJO的奇妙冒险系列》 · DIO');
  assert.equal(editionFor({id:'rNerv'},variants,'zh',imprints).credit,'《EVA系列》 · EVA 初号机');
  assert.equal(editionFor({id:'rNerv'},variants,'ja',imprints).credit,'《エヴァンゲリオンシリーズ》 · EVA Unit-01');
  for (const id of ['iHot','pWeave','rBlight','dHeat','fFly']) assert.equal(variants[id].characterCredit,null,id);
  assert.equal(editionFor({id:'gDanger'},variants,'zh').mark,'grassBlock');
  assert.match(variants.gDanger.characterCredit.zh,/僵尸.*末影龙/);
  assert.equal(editionFor({id:'rNerv'},variants,'zh').caption,'不能逃避，不能逃避，不能逃避！');
  assert.equal(editionFor({id:'rNerv'},variants,'en').caption,'逃げちゃダメだ、逃げちゃダメだ、逃げちゃダメだ');
});

test('the mastery emblem is the only identity-stage texture, not a nameplate decoration',()=>{
  const s=read('src/card.js');
  const profile=s.slice(s.indexOf('function drawProfile('),s.indexOf('function drawLedgerHeadline('));
  const background=s.slice(s.indexOf('function drawBackground('),s.indexOf('function drawOuterFrame('));
  assert.doesNotMatch(profile,/drawImage|drawEditionGlyph|ctx\.rotate/);
  assert.doesNotMatch(s,/drawEditionFoil/);
  assert.doesNotMatch(background,/ctx\.rotate|ctx\.moveTo|ctx\.lineTo/);
  const stage=s.slice(s.indexOf('function drawElementStage('),s.indexOf('function drawElementTrim('));
  assert.match(stage,/drawImage\(charTotem, GRID\.identityCenter/);
  assert.match(background,/drawElementStage\(ctx, theme, scene, charTotem/);
});

test('preserve evidenced archetype and original in-game quote credits',()=>{
  for (const id of ['xMorph','aSent','clock','bigSister']) {
    const row=variants[id];
    assert.equal(row.characterCreditBasis,'archetype',id);
    assert(row.characterCredit.en&&row.characterCredit.zh,id);
  }
  for (const id of ['pPride','wSwept','goldG']) {
    const row=variants[id];
    assert.equal(row.characterCreditBasis,'original-game-quote',id);
    assert(row.characterCredit.en&&row.characterCredit.zh,id);
  }
  assert.equal(variants.xMorph.characterCredit.en,'Xenomorph');
  assert.equal(variants.bigSister.characterCredit.en,'Big Sister');
  assert.equal(variants.pPride.characterCredit.en,'Westley');
  assert.equal(variants.wSwept.characterCredit.en,'Patches O’Houlihan');
  assert.equal(variants.iFiber.characterCredit.en,'Life Fibers');
  assert.match(variants.iFiber.note,/皋月.*题词/);
  assert.equal(variants.goldG.characterCredit.en,'Francisco Scaramanga');
  assert.equal(variants.fFly.caption.en,'Burn the land and boil the sea');
});

test('quote and name credits say what they credit in all export languages',()=>{
  const {editionFor}=require('../src/card.js');
  const catalog={only:{status:'documented',caption:{zh:'大字',en:'Headline'},creditScope:'quote',characterCredit:{en:'Speaker',zh:'说话者'}}};
  const works={works:{only:{en:'Title',zh:'作品'}}};
  const prefixes={zh:'题词：',en:'Quote: ',es:'Cita: ',ja:'台詞：',ko:'대사: ',fr:'Citation : ',de:'Zitat: ',ru:'Цитата: ','pt-br':'Citação: '};
  for(const [lang,prefix] of Object.entries(prefixes)) assert(editionFor({id:'only'},catalog,lang,works).credit.startsWith(prefix+`《`),lang);
  assert.equal(editionFor({id:'only'},catalog,'zh-cn',works).credit,'题词：《作品》 · 说话者');
  catalog.only.creditScope='name';
  assert.equal(editionFor({id:'only'},catalog,'en',works).credit,'Name reference: 《Title》 · Speaker');
  assert.equal(editionFor({id:'only'},catalog,'zh-cn',works).caption,'大字');
});

test('One Up separates the 1-up name from the North American NES hardware credit',()=>{
  const {editionFor}=require('../src/card.js');
  const row=variants.oUp;
  assert(row.references.some(r=>new URL(r.url).hostname==='wikiwiki.jp'&&/北米/.test(r.title)));
  assert(row.references.some(r=>/controller/.test(r.title)), 'retain the competing interpretation as evidence');
  const zh=editionFor({id:'oUp'},variants,'zh-cn',imprints);
  assert.equal(zh.credit,'《任天堂娱乐系统（NES）》 · R.O.B.（北美灰色版）');
  assert.equal(zh.caption,'体会真正的力量！');
  assert.equal(editionFor({id:'oUp'},variants,'en',imprints).caption,'Now you’re playing with power!');
  assert.match(row.motif,/双镜头/);
  assert(zh.layers.some(x=>x.fill==='#9cafd1'));
});

test('full SVG coverage, bounded layer inputs and reviewed, locale-aware source titles',()=>{
  const {editionFor,editionLayers}=require('../src/card.js');
  assert.equal(imprints.schema,1);
  assert.deepEqual(Object.keys(imprints.icons).sort(),Object.keys(variants).sort());
  for(const [id, layers] of Object.entries(imprints.icons)) {
    assert(editionLayers(layers),id+' invalid SVG');
    assert(new Set(layers.flatMap(p=>[p.fill,p.stroke]).filter(Boolean)).size>=2,id+' lacks an independently colored detail');
  }
  for(const [id, labels] of Object.entries(imprints.works)) {
    assert(['confirmed','documented','original'].includes(variants[id]?.status),id);
    assert(labels.en&&labels.zh,id);
    assert(Object.values(labels).every(label=>!forbidden.test(label)&&!label.includes('https:')&&label.length<=88),id);
  }
  assert.equal(editionFor({id:'dBrawl'},variants,'zh-CN',imprints).credit,'《龙珠系列》 · 雅木茶');
  assert.equal(editionFor({id:'rei'},variants,'zh',imprints).credit,'《EVA系列》 · 绫波丽');
  assert.equal(editionFor({id:'mMercury'},variants,'zh',imprints).credit,'《亚当斯一家系列》 · 星期三·亚当斯／伊特表哥');
  assert.equal(editionFor({id:'fFly'},variants,'zh',imprints).credit,'《萤火虫》');
  assert.equal(editionFor({id:'dHeat'},variants,'zh',imprints).credit,'《Au Sable》');
  assert.equal(editionLayers([{d:'M1 1L2 2Z',fill:'url(javascript:bad)'}]),null);
  assert.equal(editionLayers([{d:'<rect width="7" />',fill:'#aabbcc'}]),null);
  assert.equal(editionLayers([{d:'M1 1L2 2Z',stroke:'#aabbcc',sw:30}]),null);
});

test('v98 audit records all released variants without claiming an unsupported source',()=>{
  const audit=JSON.parse(read('docs/easter-egg-origins-v98.json'));
  assert.equal(audit.schema,1);
  assert.deepEqual(Object.keys(audit.rows).sort(),Array.from(game,v=>v.id).sort());
  for(const [id,row] of Object.entries(audit.rows)){
    assert(['keep','fix','conflict','unknown'].includes(row.verdict),id);
    assert.equal(typeof row.note,'string',id);
    assert(Array.isArray(row.evidence),id);
    for(const src of row.evidence){
      assert.equal(new URL(src.url).protocol,'https:',id);
      assert(typeof src.reason==='string' && src.reason.trim().length>0,id);
    }
  }
  assert.equal(audit.rows.oUp.verdict,'conflict');
  assert(audit.rows.oUp.evidence.some(s=>new URL(s.url).hostname==='wikiwiki.jp'));
  assert(audit.rows.oUp.evidence.some(s=>new URL(s.url).hostname==='skullgirlsmobile.fandom.com'));
});

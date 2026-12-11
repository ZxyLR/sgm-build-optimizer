const test = require('node:test');
const assert = require('node:assert/strict');
const { editionFor, editionCatalog, moveNameLines, panelSections, hudRows, GRID } = require('../src/card.js');
const rows = {
  a: { status:'documented', mark:'parasol', accentMark:'glass', pattern:'weave', caption:{en:'Paper umbrella',zh:'纸伞','pt-br':'Guarda-chuva de papel'} },
  b: { status:'inferred', accentMark:'comet', mark:'parasol', caption:{en:'Unsubstantiated crossover'}, neutralCaption:{en:'Red velvet'} },
  c: { status:'unknown', mark:'parasol', caption:{en:'Unsubstantiated crossover'} },
  d: { status:'original', mark:'spark', caption:{en:'House lights'} },
};
const entry = (id, lang='en', catalog=rows) => editionFor({id},catalog,lang);

test('edition artwork is stable by variant ID, not display name or locale', () => {
  const en = entry('a'), zh = entry('a','zh');
  assert.equal(en.mark,'parasol'); assert.equal(en.pattern,'weave');
  assert.equal(en.seed,zh.seed); assert.equal(en.caption,'Paper umbrella'); assert.equal(zh.caption,'纸伞');
  assert.deepEqual(editionFor({id:'a',en:'A renamed fighter'},rows,'en'),en);
  assert.equal(entry('a','pt-BR').caption,'Guarda-chuva de papel');
  assert.equal(entry('a','ko').caption,'Paper umbrella');
  assert.equal(entry('d').mark,'star');
});

test('an unverified attribution is not printed; neutral and missing catalog cases remain distinct per ID', () => {
  assert.equal(entry('b').accent,null); assert.equal(entry('b').mark,'generic'); assert.equal(entry('b').caption,'Red velvet');
  assert.equal(entry('c').mark,'generic'); assert.doesNotMatch(entry('c').caption,/crossover|parasol/);
  for (const key of ['zh','en','es','de','fr','ru','ko','ja','pt-br']) {
    assert.equal(entry('missing',key,null).caption,''); assert.equal(entry('missing',key,null).mark,'generic');
  }
  assert.notEqual(entry('first').seed,entry('second').seed);
  assert.equal(entry('first').caption,entry('second').caption);
});
test('only an explicit, distinct, allowlisted secondary motif is rendered in the signet', () => {
  const item=accentMark=>entry('x','en',{x:{status:'documented',mark:'parasol',accentMark}});
  assert.equal(item('diamond').accent,'gem');
  assert.equal(item('umbrella').accent,null);
  assert.equal(item('not-a-shape').accent,null);
  assert.equal(item('__proto__').accent,null);
  assert.equal(item(null).accent,null);
});
test('bad inputs cannot supply drawing code, prototype keys, bidi markers or arbitrarily long captions', () => {
  const catalog = { x:{status:'confirmed',mark:'__proto__',pattern:'bad',caption:{en:'A\u202eB\uff21'.repeat(99)}} };
  const e = entry('x','en',catalog);
  assert.equal(e.mark,'generic'); assert.notEqual(e.pattern,'bad');
  assert.equal(Array.from(e.caption).length,100); assert.doesNotMatch(e.caption,/\u202e/);
  assert.equal(entry('toString','en',{}).mark,'generic');
});
test('offline data never blocks export; concurrent requests share the successful retry', async t => {
  let calls=0, ok=false;
  t.mock.method(globalThis,'fetch',async (url, options) => {
    calls++; assert.equal(url,'data/variant-easter-eggs.json'); assert.ok(options.signal);
    if (!ok) throw new TypeError('offline');
    return {ok:true,json:async () => ({variants:rows})};
  });
  assert.equal(await editionCatalog(),null);
  ok=true;
  const [a,b]=await Promise.all([editionCatalog(),editionCatalog()]);
  assert.equal(a,rows); assert.equal(b,rows);
  assert.equal(await editionCatalog(),rows); assert.equal(calls,2);
});

test('recognizable shorthand can travel across locales without exposing tentative lore', () => {
  const catalog = {
    a: {status:'documented', mark:'clock', signature:'THE WORLD', originalText:'ザ・ワールド！', characterCredit:{zh:'DIO',en:'DIO'},credit:{en:'Work name must be ignored'}, caption:{en:'THE WORLD', zh:'砸！瓦鲁多！', ja:'英訳より原文'}},
    b: {status:'inferred', signature:'Unproven alias', originalText:'Unproven quote', characterCredit:{en:'False origin'}, neutralCaption:{en:'Neutral clue',zh:'原创短句'}},
  };
  assert.equal(entry('a','zh',catalog).caption,'砸！瓦鲁多！');
  assert.equal(entry('a','zh-CN',catalog).caption,'砸！瓦鲁多！');
  for(const lang of ['en','es','fr','de','pt-br','ru','ja','ko']) assert.equal(entry('a',lang,catalog).caption,'ザ・ワールド！',lang);
  assert.equal(entry('a','zh-CN',catalog).credit,'DIO');
  assert.equal(entry('a','ja',catalog).credit,'DIO');
  assert.equal(entry('b','en',catalog).credit,'');
  assert.equal(entry('b','zh',catalog).caption,'原创短句');
  assert.doesNotMatch(entry('b','pt-br',catalog).caption,/Unproven alias/);
});


test('the collector never falls back to variant names, origin names or serials', () => {
  const c={v:{status:'documented',name:{en:'Official Variant',zh:'正式变体名'},sourceTag:'Source Character',
    references:[{title:'Source Character',work:'Source Franchise'}],caption:{en:'Recognizable prop'}}};
  assert.equal(entry('v','ko',c).caption,'Recognizable prop');
  c.v.caption={};
  for(const locale of ['zh','en','es','de','fr','ru','ko','ja','pt-br']){
    const e=entry('v',locale,c);
    assert.equal(e.caption,'');
    assert.equal(e.credit,'');
  }
});

test('credit is opt-in, independently localized and never used as the large caption', () => {
  const v={status:'original',caption:{zh:'小道具',en:'A prop'},sourceTag:'Unreviewed legacy tag',
    references:[{title:'A likely candidate',work:'Not a confirmed source'}]};
  for (const status of ['original','documented','confirmed']) {
    v.status=status;
    assert.equal(entry('v','en',{v}).credit,'');
    v.characterCredit={en:' Origin\u202E name ',ja:'キャラクター名'};
    assert.equal(entry('v','en',{v}).credit,'Origin  name');
    assert.equal(entry('v','ja',{v}).credit,'キャラクター名');
    assert.equal(entry('v','zh',{v}).credit,'Origin  name');
    const missing={...v,caption:{},name:{en:'Variant'}};
    assert.equal(entry('v','en',{v:missing}).credit,'');
    assert.equal(entry('v','en',{v:missing}).caption,'');
    delete v.characterCredit;
  }
  for (const status of ['inferred','unknown','unexpected']) {
    const row={...v,status,neutralCaption:{en:'Safe clue'},characterCredit:{en:'Candidate'}};
    assert.equal(entry('v','en',{v:row}).caption,'Safe clue');
    assert.equal(entry('v','en',{v:row}).credit,'');
  }
});

test('the print tiles preserve complete move names, including long, unbroken and CJK labels', () => {
  const width = 185;
  // Font-independent wrapping stress test: use one em per code point.
  const measure = (str, size) => Array.from(str).length * size;
  const names = [
    ['A Very Long Official Name To Span More Than Two Lines', true],
    ['EinsehrlangeszusammengesetztesWort', true],
    ['風・超絶必殺技のとても長い名前', false],
    ['特別招式的完整中文官方名稱不得被省略', false],
    ['그랜드 브레인 드레인 소환', false],
    ['A', true],
  ];
  for (const [name, latin] of names) {
    const { size, lines } = moveNameLines(name, latin, measure, width);
    assert.equal(lines.join(latin ? ' ' : ''), name);
    assert.ok(lines.length >= 1 && lines.length <= 3);
    assert.ok(size >= 15);
    assert.ok(!lines.some(line => line.includes('…')));
  }
});

test('the featured strip and details preserve every stat and both equipment bonuses', () => {
  const rows = [
    [{ label: '穿透', value: 50 }, { label: '防御', value: 38 }],
    [{ label: '准度', value: 12 }, { label: '抗性', value: 9 }],
    [{ label: '元素增益值', value: 28 }, { label: '元素减益值', value: -20 }],
    [{ label: '换人冷却时间', value: -27 }, { label: '特别招式冷却时间', value: -19 }],
    [{ label: '格挡效率+', value: 0 }, { label: '充条率', value: 7 }],
    [{ label: '暴击率', value: 101 }, { label: '暴击抗性', value: 12 }],
    [{ label: '暴击伤害', value: 107 }],
  ];
  const panel = {
    headline: [{ label: '攻击', value: 21100 }, { label: '血量', value: 68000 }],
    rows,
    meta: { baseAtk: 10000, baseHp: 50000 },
  };
  const { featured, details } = panelSections(panel);
  assert.deepEqual(featured.slice(0, 5).map(stat => stat.label), ['攻击加成', '血量加成', '穿透', '暴击率', '暴击伤害']);
  assert.ok(featured.length > GRID.hudColumns, 'diversified builds wrap to multiple HUD rows');
  assert.equal(hudRows(featured), Math.ceil(featured.length / GRID.hudColumns));
  for (const stat of rows.flat()) {
    assert.equal([...featured, ...details].filter(item => item === stat).length, 1, stat.label);
  }
  assert.deepEqual(featured.slice(0, 2), [
    { label: '攻击加成', value: 111, changed: true },
    { label: '血量加成', value: 36, changed: true },
  ]);
  assert.ok(details.some(stat => stat.label === '元素减益值' && stat.value === -20));
  assert.ok(details.some(stat => stat.label === '格挡效率+' && stat.value === 0));
});

test('custom marks accept bounded SVG path data, not markup or unverified artwork', () => {
  const mark={status:'documented',mark:'testHeraldry',markVector:'M3 3H21V21H3Z',caption:{en:'Clue'}};
  const known=entry('v','en',{v:mark});
  assert.equal(known.mark,'testHeraldry');
  assert.equal(known.vector,mark.markVector);
  for (const v of [{...mark,markVector:'<svg onload="alert(1)"/>'},{...mark,markVector:'M0 0 '+ 'L2 2 '.repeat(300)},{...mark,status:'inferred'}]) {
    assert.equal(entry('v','en',{v}).mark,'generic');
    assert.equal(entry('v','en',{v}).vector,undefined);
  }
  assert.equal(entry('v','en',{v:{...mark,mark:'grassBlock'}}).mark,'grassBlock');
});

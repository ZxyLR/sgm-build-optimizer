const test = require('node:test');
const assert = require('node:assert/strict');
const { editionFor, editionCatalog } = require('../src/card.js');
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
test('only an explicit, distinct, allowlisted secondary motif is rendered on the foil', () => {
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
    a: {status:'documented', mark:'clock', signature:'THE WORLD', originalText:'ザ・ワールド！', sourceTag:'DIO / JOJO', caption:{en:'THE WORLD', zh:'砸！瓦鲁多！', ja:'英訳より原文'}},
    b: {status:'inferred', signature:'Unproven alias', originalText:'Unproven quote', sourceTag:'False origin', neutralCaption:{zh:'原创短句'}},
  };
  assert.equal(entry('a','zh',catalog).caption,'砸！瓦鲁多！');
  assert.equal(entry('a','zh-CN',catalog).caption,'砸！瓦鲁多！');
  for(const lang of ['en','es','fr','de','pt-br','ru','ja','ko']) assert.equal(entry('a',lang,catalog).caption,'ザ・ワールド！',lang);
  assert(!Object.hasOwn(entry('a','zh',catalog),'source'));
  assert(!Object.hasOwn(entry('b','en',catalog),'source'));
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
    assert(!Object.hasOwn(e,'source'));
  }
});

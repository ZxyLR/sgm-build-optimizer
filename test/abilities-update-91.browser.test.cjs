const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const {view} = require('../src/abilities-update-91.js');
const {fill} = require('../src/abilities.js');
const root = path.resolve(__dirname, '..');
const origin = 'http://127.0.0.1';
const locales = ['zh','en','es','pt-br','ja','ko','fr','de','ru'];
const expected = {
  pAssist: [[[5],[7],[10]],[[5],[7],[10]]],
  jBreaker: [[[15,10],[10,15],[5,20]],[[5],[7],[10]]],
  nDepart: [[[4],[5],[6]],[[20],[25],[30]]],
  sImage: [[[1],[1.5],[2]],[[10],[7],[5]]],
  dCatch: [[[5],[6],[7]],[[3],[2],[1]]],
};
test('9.1 notice separates 5 signatures and all 3 levels from client data', () => {
  for (const lang of locales) {
    const notice = view(lang);
    assert.equal(notice.language, lang === 'zh' ? 'zh' : 'en');
    assert.deepEqual(Object.keys(notice).sort(), ['bigBand','language','signature','version']);
    for (const [id, rows] of Object.entries(expected)) {
      for (const level of [1,2,3]) {
        const lines = notice.signature(id, level);
        assert.deepEqual(lines.map(([,params])=>params), rows.map(tiers=>tiers[level-1]));
        assert.ok(lines.every(([text,params])=>!/[{}]/.test(fill(text,params))));
      }
      assert.equal(notice.signature(id,0),null);
      assert.equal(notice.signature(id,4),null);
    }
    for (const id of ['unholy','constructor','__proto__']) assert.equal(notice.signature(id,1),null);
  }
});
test('Gallery and status codex show 9.1 notes and never render replaced client text', {
  skip: process.env.SGM_BROWSER_TEST !== '1',
}, async t => {
  const {chromium} = require('playwright');
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_BIN || undefined, args:['--disable-webgl']});
  t.after(()=>browser.close());
  const context = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  t.after(()=>context.close());
  let missing = false;
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    if (url.origin !== origin || !file.startsWith(root + path.sep)) return route.abort();
    if (missing && url.pathname.endsWith('/abilities-update-91.js')) return route.fulfill({status:404});
    try {
      await fs.access(file);
      return route.fulfill({path:file});
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return route.fulfill({status:404});
    }
  });
  await context.addInitScript(()=>localStorage.setItem('sgm_intro_seen_v1','1'));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(12000);
  const ability = page.locator('#stAbilityList [data-ability="SA"]');
  const panel = ability.locator('[data-ability-update="9.1"]');
  const oldlevels = require('../data/abilities/levels.json');
  async function open(id, lang) {
    await page.goto(origin + '/gallery.html?lang=' + lang + '&variant=' + id);
    await ability.waitFor({state:'attached'});
  }
  function oldTexts(id, lang, level) {
    const original = require('../data/abilities/' + lang + '.json').sa[id];
    return original.slice(1).map((line, index)=>fill(line, oldlevels.sa[id][index][level-1]));
  }
  async function exact(id, lang, levels) {
    await open(id,lang);
    assert.equal(await ability.locator('[data-ability-legacy], details.ability-reference').count(),0);
    for (const level of levels) {
      await ability.locator('select').selectOption(String(level));
      const info = view(lang);
      const data = info.signature(id,level);
      assert.deepEqual(await panel.locator('p').allTextContents(),data.map(([text,values])=>fill(text,values)));
      assert.deepEqual(await panel.locator('p').evaluateAll(ps=>ps.map(p=>p.lang)),[info.language,info.language]);
      assert.equal(await panel.locator('a[href*="game-update-91"]').count(),0);
      assert.equal(await ability.locator('.ability-update-meta').count(),0);
      assert.equal(await panel.locator('p').count(),2);
      if (lang === 'zh') assert.doesNotMatch(await ability.innerText(), /9\.1 公告对照|公告整理|官方公告/);
      const rendered = await ability.innerText();
      for (const old of oldTexts(id,lang,level)) {
        assert.ok(!rendered.includes(old),`${lang}/${id} Lv.${level} still renders old client text`);
      }
    }
  }
  for (const id of Object.keys(expected)) await exact(id,'zh',[1,2,3]);
  for (const lang of locales.slice(1)) await exact('nDepart',lang,[3]);
  await open('unholy','zh');
  assert.equal(await panel.count(),0);
  assert.equal(await ability.locator('[data-ability-legacy]').count(),0);
  await open('hMetal','zh');
  const band = page.locator('[data-ability="CA"] [data-ability-update="9.1"]');
  assert.match(await band.textContent(),/死亡之眼.*疾冲.*霸体/);
  await page.goto(origin + '/modifiers.html?lang=zh#fx-deadeye');
  const dead = page.locator('#fx-deadeye [data-ability-update="9.1"]');
  await dead.waitFor();
  assert.match(await dead.innerText(),/死亡之眼能压制大乐团疾冲时自带的霸体/);
  assert.equal(await dead.locator('a').count(),0);
  assert.doesNotMatch(await dead.innerText(), /公告对照|公告整理|官方公告/);
  assert.equal(await page.locator('#fx-armor [data-ability-update]').count(),0);
  missing = true;
  await page.goto(origin + '/gallery.html?lang=zh&variant=nDepart');
  await page.locator('#stAbilityList button.sbtn').waitFor();
  const missingText = await page.locator('#stAbilityList').innerText();
  assert.equal(await ability.count(),0);
  for (const old of oldTexts('nDepart','zh',3)) assert.ok(!missingText.includes(old));
  assert.doesNotMatch(missingText,/奇数时使用绝招/);
  missing = false;
  await open('nDepart','zh');
  assert.deepEqual(await panel.locator('p').allTextContents(),view('zh').signature('nDepart',3).map(([text,values])=>fill(text,values)));
  assert.deepEqual(errors,[]);
});

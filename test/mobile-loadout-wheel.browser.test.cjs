// SGM_BROWSER_TEST=1 CHROMIUM_BIN=/path/to/chromium node --test test/mobile-loadout-wheel.browser.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const http = require('node:http');
const ROOT = process.env.SGM_TEST_ROOT || path.resolve(__dirname, '..');
const { chromium } = process.env.SGM_BROWSER_TEST === '1' ? require('playwright') : {};
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};

test('mobile loadout wheel and fighter totem trigger', {skip: process.env.SGM_BROWSER_TEST !== '1'}, async t => {
  const server = http.createServer(async (req,res) => {
    try {
      const file = path.resolve(ROOT,'.' + decodeURIComponent(new URL(req.url,'http://localhost').pathname));
      if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
      const body = await fs.readFile(file);
      res.writeHead(200,{'Content-Type':mime[path.extname(file)] || 'application/octet-stream'}).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((resolve,reject) => server.once('error',reject).listen(0,'127.0.0.1',resolve));
  t.after(() => server.close());
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_BIN || undefined});
  t.after(() => browser.close());

  async function workspace(t, width, height) {
    const context = await browser.newContext({viewport:{width,height},hasTouch:width<769,serviceWorkers:'block',reducedMotion:'reduce'});
    t.after(() => context.close());
    await context.addInitScript(() => localStorage.setItem('sgm_intro_seen_v1','1'));
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto('http://127.0.0.1:'+server.address().port+'/index.html?lang=zh',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => guideStatus === 'loaded' && window.SGM_I18N?.lang === 'zh');
    return page;
  }
  async function setPlanMode(page, mode) {
    await page.evaluate(mode => {
      const button = document.querySelector('#modeSeg button[data-v="' + mode + '"]');
      if (button && !button.classList.contains('on')) button.click();
    }, mode);
    await page.waitForFunction(mode => document.body.dataset.planMode === mode, mode);
  }
  const wheelNames = page => page.locator('#loadoutWheelItems .loadout-wheel-name').allTextContents();
  async function expectSelected(page, name) {
    await page.waitForFunction(name => document.querySelector('.loadout-wheel-item.is-selected .loadout-wheel-name')?.textContent === name, name);
  }

  await t.test('390px custom header keeps the totem and one shared plan entry', async t => {
    const page = await workspace(t, 390, 844);
    await setPlanMode(page, 'custom');
    await page.waitForFunction(() => document.body.dataset.planMode === 'custom');
    const trigger = await page.evaluate(() => {
      const box = selector => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};
      };
      const totem = document.querySelector('#mobileFighterTotem');
      return {
        fighter: box('#openFighter'),
        resultsButton: !!document.querySelector('#openResults'),
        pointsHeading: !!document.querySelector('#movesPanel .points-heading'),
        variant: document.querySelector('#mobileVariantName').textContent,
        fighterText: document.querySelector('#openFighter').innerText,
        charName: SGM_I18N.charName(curVariant.ch),
        variantName: SGM_I18N.variantName(curVariant),
        planButtons: document.querySelectorAll('#openLoadouts,#openPresets').length,
        fighterAria: document.querySelector('#openFighter').getAttribute('aria-label'),
        totemSrc: totem.getAttribute('src'), totemReady: totem.complete && totem.naturalWidth > 0,
        loadoutBarDisplay: getComputedStyle(document.querySelector('#loadoutBar')).display,
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    assert.equal(trigger.resultsButton, false, '主屏顶部结果按钮已移除');
    assert.equal(trigger.pointsHeading, false, '点数标题/操作容器已移除');
    assert.equal(trigger.variant, trigger.variantName);
    assert.equal(trigger.fighterText, trigger.variantName, '红色区域只显示变种名');
    assert.ok(!trigger.fighterText.includes(trigger.charName), '具体角色名不再出现在顶部');
    assert.ok(!trigger.fighterAria.includes(trigger.charName), 'aria-label 也不泄露角色名');
    assert.match(trigger.totemSrc, /data\/art\/official\/[A-Za-z]+_MasteryIcon\.png$/);
    assert.equal(trigger.totemReady, true, '官方角色图腾必须真实加载');
    assert.equal(trigger.planButtons,1);
    assert.equal(trigger.loadoutBarDisplay, 'none', '旧平铺搭配条在标准手机主界面隐藏');
    assert.ok(trigger.fighter.w >= 300, '角色选择条独占自定义模式顶部一行: '+JSON.stringify(trigger.fighter));
    assert.ok(trigger.fighter.right <= 390.5);
    assert.ok(trigger.overflow <= 1, '顶部布局不产生横向滚动');
  });

  await t.test('wheel selects, creates, renames, scrolls, isolates by fighter and deletes', async t => {
    const page = await workspace(t, 390, 844);
    await setPlanMode(page, 'custom');
    const initialId = await page.evaluate(() => curVariant.id);
    await page.locator('#openPresets').click();
    await page.locator('#presetsSheet[open]').waitFor();
    assert.deepEqual(await wheelNames(page), ['招式组 1']);
    await expectSelected(page, '招式组 1');
    assert.equal(await page.locator('#presetDel').isDisabled(), true);

    await page.locator('#newLoadoutFromSheet').click();
    await page.waitForFunction(() => document.querySelectorAll('#loadoutWheelItems .loadout-wheel-item').length === 2);
    assert.deepEqual(await wheelNames(page), ['招式组 1', '招式组 2']);
    await expectSelected(page, '招式组 2');
    assert.equal(await page.locator('#presetDel').isEnabled(), true);

    await page.locator('.loadout-wheel-item.is-selected .loadout-wheel-edit').click();
    await page.locator('#loadoutNameDialog[open]').waitFor();
    await page.locator('#lndNameInput').fill('   ');
    await page.locator('#lndConfirm').click();
    await page.locator('#lndErr:not([hidden])').waitFor();
    assert.equal(await page.locator('#loadoutNameDialog').getAttribute('open') !== null, true, '空名称不能提交改名');
    await page.locator('#lndNameInput').fill('主力输出');
    await page.locator('#lndConfirm').click();
    await page.locator('#loadoutNameDialog').waitFor({state:'hidden'});
    assert.deepEqual(await wheelNames(page), ['招式组 1', '主力输出']);

    // Wheel movement previews only. Closing the sheet cannot replace live moves.
    await page.locator('#loadoutWheel').evaluate(el => { el.scrollTop = 0; });
    await expectSelected(page, '招式组 1');
    assert.equal(await page.evaluate(()=>currentLoadoutState().active),1);
    await page.locator('#loadoutWheel').evaluate(el => { el.scrollTop = 48; });
    await expectSelected(page, '主力输出');
    assert.equal(await page.locator('#loadoutBar button[aria-pressed="true"]').textContent(), '主力输出');

    await page.keyboard.press('Escape');
    await page.locator('#presetsSheet').waitFor({state:'hidden'});
    await page.waitForFunction(() => document.activeElement?.id === 'openPresets');

    // Switching fighter swaps the wheel contents; switching back restores the renamed group.
    await page.locator('#openFighter').click();
    await page.locator('#fighterSheet[open] #mpVariantGrid .mp-card').first().waitFor();
    await page.locator('#mpCharStrip [data-ch="el"]').click();
    await page.locator('#mpVariantGrid .mp-card').first().click();
    await page.locator('#fighterSheet button[type=submit]').click();
    await page.locator('#fighterSheet').waitFor({state:'hidden'});
    await page.waitForFunction(() => document.querySelector('#mobileFighterTotem').getAttribute('src').includes('Eliza_MasteryIcon.png'));
    await page.locator('#openPresets').click();
    await page.locator('#presetsSheet[open]').waitFor();
    assert.deepEqual(await wheelNames(page), ['招式组 1']);
    await expectSelected(page, '招式组 1');
    await page.keyboard.press('Escape');
    await page.locator('#presetsSheet').waitFor({state:'hidden'});

    await page.locator('#openFighter').click();
    await page.locator('#fighterSheet[open] #mpVariantGrid .mp-card').first().waitFor();
    await page.locator('#mpCharStrip [data-ch="bd"]').click();
    await page.locator('#mpVariantGrid [data-id="' + initialId + '"]').click();
    await page.locator('#fighterSheet button[type=submit]').click();
    await page.locator('#fighterSheet').waitFor({state:'hidden'});
    await page.locator('#openPresets').click();
    await page.locator('#presetsSheet[open]').waitFor();
    assert.deepEqual(await wheelNames(page), ['招式组 1', '主力输出']);
    await expectSelected(page, '主力输出');

    page.once('dialog', async dialog => {
      assert.match(dialog.message(), /删除「主力输出」/);
      await dialog.accept();
    });
    await page.locator('#presetDel').click();
    await page.waitForFunction(() => document.querySelectorAll('#loadoutWheelItems .loadout-wheel-item').length === 1);
    assert.deepEqual(await wheelNames(page), ['招式组 1']);
    await expectSelected(page, '招式组 1');
    assert.equal(await page.locator('#presetDel').isDisabled(), true);

    await page.keyboard.press('Escape');
    await page.locator('#presetsSheet').waitFor({state:'hidden'});
    await setPlanMode(page, 'fixed');
    assert.equal(await page.locator('#openFighter').isVisible(), false);
    assert.equal(await page.locator('#mobileResetDefault,#mobileClearPointInputs,#openResults').count(),0);
    assert.equal(await page.locator('#movesBox .mv').first().isVisible(), true);
  });

  await t.test('one list restores legacy moves or a complete saved build only on confirmation',async t=>{
    const page=await workspace(t,390,844);
    const tap=id=>page.locator('#'+id).tap();
    const capture=()=>page.evaluate(()=>{const {moves,reqAccuracy,loadout}=snapshotCurrentBuild('test');return {moves,reqAccuracy,loadout}});
    const before=await capture();
    await tap('openPresets');
    assert.equal(await page.locator('#loadoutWheel').evaluate(el=>el.clientHeight),48);
    page.once('dialog',d=>d.accept('测试方案'));
    await tap('presetSave');
    await expectSelected(page,'测试方案');
    await page.locator('#loadoutWheelOpt0 button').tap();
    await page.locator('#lndNameInput').fill('测试改名');
    await tap('lndConfirm');
    await expectSelected(page,'测试改名');
    await page.keyboard.press('Escape');
    await setPlanMode(page,'custom');
    await tap('openSettings');
    await page.locator('#reqAccuracy').fill('35');
    await page.locator('#settingsSheet .sheet-head button').tap();
    await tap('openPresets');
    await tap('newLoadoutFromSheet');
    const blank=await capture();
    assert.ok(blank.loadout.slots.every(x=>!x));
    await page.locator('#loadoutWheelOpt1 .loadout-wheel-name').tap();
    await expectSelected(page,'招式组 1');
    assert.deepEqual(await capture(),blank);
    await tap('applyMobilePlan');
    assert.deepEqual(await capture(),{...blank,loadout:before.loadout});
    await tap('openPresets');
    await page.locator('#loadoutWheelOpt0 .loadout-wheel-name').tap();
    await tap('applyMobilePlan');
    assert.deepEqual(await capture(),before);
    assert.equal(await page.evaluate(()=>planMode),'fixed');
    await tap('openPresets');
    await expectSelected(page,'测试改名');
    page.once('dialog',d=>d.accept());
    await tap('presetDel');
    await page.waitForFunction(()=>document.querySelectorAll('.loadout-wheel-item').length===2);
    assert.deepEqual(await wheelNames(page),['招式组 1','招式组 2']);
  });

  await t.test('320×568 short portrait fits the unified plan sheet', async t => {
    const page = await workspace(t, 320, 568);
    await setPlanMode(page, 'custom');
    const boxes = await page.evaluate(() => {
      const rect = selector => {
        const el = document.querySelector(selector);
        const r = el.getBoundingClientRect();
        return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};
      };
      return {fighter:rect('#openFighter'),objective:rect('#mobileObjective'),
        overflow:document.documentElement.scrollWidth - innerWidth};
    });
    assert.ok(boxes.fighter.right <= 320.5);
    assert.ok(boxes.fighter.y > boxes.objective.y, '短屏下角色行位于目标/操作行下方');
    assert.equal(await page.locator('#mobileResetDefault,#mobileClearPointInputs').count(),0);
    assert.ok(boxes.overflow <= 1);
    await page.locator('#openPresets').click();
    await page.locator('#presetsSheet[open]').waitFor();
    await page.locator('#newLoadoutFromSheet').click();
    await page.waitForFunction(() => document.querySelectorAll('#loadoutWheelItems .loadout-wheel-item').length === 2);
    assert.equal(await page.locator('#presetDel').isEnabled(), true);
    const fit = await page.evaluate(() => {
      const sheet = document.querySelector('#presetsSheet').getBoundingClientRect();
      const content = document.querySelector('.loadout-sheet-content');
      const actions = document.querySelector('.loadout-sheet-actions').getBoundingClientRect();
      return {top:sheet.top,bottom:sheet.bottom,actionsBottom:actions.bottom,overflowY:content.scrollHeight - content.clientHeight,
        overflowX:document.documentElement.scrollWidth - innerWidth};
    });
    assert.ok(fit.top >= 0 && fit.bottom <= 569 && fit.actionsBottom <= fit.bottom + 1, JSON.stringify(fit));
    assert.ok(fit.overflowY <= 1 && fit.overflowX <= 1, JSON.stringify(fit));
  });
});

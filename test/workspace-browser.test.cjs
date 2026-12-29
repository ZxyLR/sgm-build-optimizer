/* Optional real-browser checks: SGM_BROWSER_TEST=1 node --test test/workspace-browser.test.cjs
   Requires Playwright and its Chromium, or set CHROMIUM_BIN to an installed Chromium. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { CARD_W, GRID } = require('../src/card.js');
const ROOT = path.resolve(__dirname, '..');

test('optimizer workspace interactions via index.html', { skip: process.env.SGM_BROWSER_TEST !== '1' }, async t => {
  const { chromium } = require('playwright');
  const server = http.createServer(async (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = path.resolve(ROOT, pathname === '/' ? 'index.html' : '.' + pathname);
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
    try {
      const type = { '.html':'text/html', '.css':'text/css', '.js':'text/javascript', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.webp':'image/webp' }[path.extname(file)];
      res.writeHead(200, { 'Content-Type': type || 'application/octet-stream' }).end(await fs.readFile(file));
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined });
  t.after(() => browser.close());
  async function workspace(t, width = 1280, init = null, onRequest = null) {
    const context = await browser.newContext({ viewport: { width, height: 860 }, serviceWorkers:'block' });
    t.after(() => context.close());
    await context.addInitScript(() => localStorage.setItem('sgm_intro_seen_v1','1'));
    if (init) await context.addInitScript(init);
    const page = await context.newPage();
    if (onRequest) page.on('request', request => onRequest(request.url()));
    await page.goto('http://127.0.0.1:' + server.address().port + '/index.html', {waitUntil:'domcontentloaded'});
    await page.waitForSelector('#move-m1 .cur', { state: 'attached' });
    return page;
  }
  // 最优配点隐藏角色/变体与招式选择器；需要挑选它们时切到完全自定义。
  async function setPlanMode(page, mode) {
    await page.evaluate(mode => {
      const button = document.querySelector('#modeSeg button[data-v="' + mode + '"]');
      if (button && !button.classList.contains('on')) button.click();
    }, mode);
    await page.waitForFunction(mode => document.body.dataset.planMode === mode, mode);
  }
  async function openDesktopAdvanced(page) {
    await page.evaluate(() => {
      const btn = document.querySelector('#desktopAdvancedToggle');
      if (btn && btn.getAttribute('aria-expanded') !== 'true') btn.click();
    });
    await page.waitForFunction(() => document.body.classList.contains('desktop-advanced-open'));
  }
  async function openDesktopSetup(page) {
    await page.evaluate(() => {
      const btn = document.querySelector('#desktopSetupToggle');
      if (btn && btn.getAttribute('aria-expanded') !== 'true') btn.click();
    });
    await page.waitForFunction(() => document.body.classList.contains('desktop-setup-open'));
  }

  // 最优配点隐藏角色/变体选择器；测试仍通过原生下拉挑选（强制操作隐藏控件）。
  async function pickVariant(page, ch, id) {
    await page.locator('#charSel').selectOption(ch, {force:true});
    await page.locator('#varSel').selectOption(id, {force:true});
  }

  await t.test('four pages share a heading scale and mobile dock without horizontal overflow', async t => {
    for (const width of [320, 390, 1280]) {
      const page = await workspace(t, width);
      const headingSizes = [];
      for (const file of ['index', 'gallery', 'designer', 'modifiers']) {
        await page.goto('http://127.0.0.1:' + server.address().port + '/' + file + '.html');
        await page.locator('#siteNav a[aria-current="page"]').waitFor();
        const layout = await page.evaluate(() => {
          const title = document.querySelector('header h1');
          const style = getComputedStyle(title);
          return {
            title: [style.fontSize, style.lineHeight],
            overflow: document.documentElement.scrollWidth - innerWidth,
            minLinkHeight: Math.min(...Array.from(document.querySelectorAll('#siteNav a'),
              link => link.getBoundingClientRect().height).filter(Boolean)),
          };
        });
        assert.ok(layout.overflow <= 1, file + ' overflows at ' + width + 'px');
        if (width < 768) assert.ok(layout.minLinkHeight >= 44, file + ' has undersized dock controls');
        headingSizes.push(layout.title);
      }
      assert.ok(headingSizes.every(size => size.join() === headingSizes[0].join()), JSON.stringify(headingSizes));
    }
  });

  await t.test('opening a page does not save an implicit color scheme', async t => {
    const page = await workspace(t, 390);
    await page.emulateMedia({colorScheme:'dark'});
    for (const file of ['gallery', 'designer', 'modifiers', 'index']) {
      await page.goto('http://127.0.0.1:' + server.address().port + '/' + file + '.html');
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark', file);
      assert.equal(await page.evaluate(() => localStorage.getItem('sgm_theme')), null, file);
    }
    await page.locator('#themeBtn').click();
    assert.equal(await page.evaluate(() => localStorage.getItem('sgm_theme')), 'light');
    await page.goto('http://127.0.0.1:' + server.address().port + '/designer.html');
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
  });

  await t.test('mobile settings and fighter sheets share a shell; plans fit their content', async t => {
    const page = await workspace(t, 390);
    await setPlanMode(page, 'custom');
    await page.emulateMedia({reducedMotion:'reduce'});
    const positions = [];
    for (const [trigger, id] of [['openFighter', 'fighterSheet'], ['openSettings', 'settingsSheet'], ['openPresets', 'presetsSheet']]) {
      await page.locator('#' + trigger).click();
      const shell = page.locator('#' + id + '[open]');
      await shell.waitFor();
      assert.equal(await shell.evaluate(el => getComputedStyle(el).animationName), 'none');
      const frame = await shell.boundingBox();
      const head = await shell.locator('.sheet-head').boundingBox();
      positions.push({top:frame.y, height:frame.height, header:head.height});
      await shell.locator('.sheet-head form button').click();
    }
    const compact = positions.pop();
    assert.equal(compact.header, positions[0].header);
    assert.ok(compact.height < positions[0].height && compact.top > positions[0].top);
    for (const frame of positions) for (const part of Object.keys(frame)) {
      assert.ok(Math.abs(frame[part] - positions[0][part]) <= 1, JSON.stringify(positions));
    }
  });

  await t.test('gallery and status searches recover from zero results without trapping the visitor', async t => {
    const page = await workspace(t, 390);
    const base = 'http://127.0.0.1:' + server.address().port;
    await page.goto(base + '/gallery.html?lang=es');
    const search = page.locator('#gallerySearch');
    await page.locator('#cardGrid .fighter-tile').first().waitFor();
    const initial = await page.locator('#cardGrid .fighter-tile').count();
    assert.ok(initial > 0);
    assert.equal(await page.locator('#optimizerTab').getAttribute('href'), base + '/index.html?lang=es');
    await search.fill('no_such_sgm_fighter_123');
    await page.locator('#galleryEmpty').waitFor();
    assert.equal(await page.locator('#cardGrid .fighter-tile').count(), 0);
    assert.equal(await page.locator('#openStudioQuick').isDisabled(), true);
    await page.locator('#galleryEmpty [data-gallery-reset]').click();
    assert.equal(await search.inputValue(), '');
    assert.equal(await page.locator('#cardGrid .fighter-tile').count(), initial);
    await page.goto(base + '/modifiers.html?lang=zh');
    const status = page.locator('#q');
    await page.locator('#fx-armor').waitFor();
    await status.fill('no_such_sgm_status_123');
    await page.locator('#board .empty').waitFor();
    await page.locator('#resetFilters').click();
    assert.equal(await status.inputValue(), '');
    await page.locator('#fx-armor').waitFor();
  });

  await t.test('holographic card back lists saved builds, keeps style separate and exports a PNG on mobile', async t => {
    const page = await workspace(t, 390);
    const base = 'http://127.0.0.1:' + server.address().port;
    const slots = ['bd_death_pendulum', null, null, null, null];
    await page.evaluate(slots => {
      const move = {cur: [0, null, 8], pts: [5, null, 4]};
      localStorage.setItem('sgm_loadouts_v1', JSON.stringify({bd: {active: 0, groups: [{slots, guest: null}]}}));
      localStorage.setItem('sgm_saved_builds_v1', JSON.stringify({unholy: [
        {name: 'Browser smoke', savedAt: 1, guestOn: false, loadout: {slots, guest: null}, moves: [move]},
      ]}));
    }, slots);
    const loadouts = await page.evaluate(() => localStorage.getItem('sgm_loadouts_v1'));
    await page.goto(base + '/gallery.html');
    await page.locator('#gallerySearch').fill('Unholy Host');
    await page.locator('.fighter-tile').filter({hasText:'Unholy Host'}).click();
    await page.locator('#stWorkspaceViews [data-studio-view="back"]').click();
    await page.waitForFunction(() => document.querySelector('#stBackSourceLabel').textContent.includes('Browser smoke'));
    const panel = page.locator('#stPaneBack');
    const builds = panel.locator('#stBackBuildList .back-build-item');
    assert.equal(await builds.count(), 2);
    assert.equal(await builds.first().getAttribute('aria-selected'), 'true');
    assert.match(await builds.first().innerText(), /Browser smoke/);
    assert.match(await builds.last().innerText(), /基础面板/);
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'card back pane overflows');
    await panel.locator('#stBackWatermark').fill('Card only');
    const [file] = await Promise.all([page.waitForEvent('download'), panel.locator('#stBtnSaveBackQuick').click()]);
    assert.equal(file.suggestedFilename(), 'sgm-card-back-unholy.png');
    // The picker is a single tab stop: End and Home move the printed build
    // without touching the optimizer's loadout or the shared watermark.
    await builds.first().focus();
    await page.keyboard.press('End');
    assert.equal(await builds.last().getAttribute('aria-selected'), 'true');
    assert.ok(await builds.last().evaluate(el => el.matches(':focus')));
    assert.match(await panel.locator('#stBackSourceLabel').innerText(), /基础面板/);
    assert.equal(await panel.locator('#stBackWatermark').inputValue(), 'Card only');
    await page.keyboard.press('Home');
    assert.equal(await builds.first().getAttribute('aria-selected'), 'true');
    await panel.locator('#stBtnFlipToBack').click();
    await page.waitForFunction(() => {
      const img = document.querySelector('relight-card').shadowRoot.querySelector('.back-custom-img');
      return img.complete && img.naturalWidth === 720 && img.naturalHeight === 960;
    });
    await page.locator('#stWorkspaceViews [data-studio-view="back"]').click();
    assert.equal(await page.evaluate(() => localStorage.getItem('sgm_loadouts_v1')), loadouts);
    await page.goto(base + '/gallery.html?variant=unholy&lang=zh');
    await page.locator('#studioDialog[open]').waitFor();
    await page.locator('#stWorkspaceViews [data-studio-view="back"]').click();
    await page.waitForFunction(() => document.querySelector('#stBackSourceLabel').textContent.includes('Browser smoke'));
    assert.equal(await page.locator('#stBackWatermark').inputValue(), 'Card only');
    await page.goto(base + '/gallery.html?variant=loveCraft&lang=zh');
    await page.locator('#studioDialog[open]').waitFor();
    await page.locator('#stWorkspaceViews [data-studio-view="back"]').click();
    await page.waitForFunction(() => document.querySelector('#stBackSourceLabel').textContent.includes('基础面板'));
    assert.equal(await page.locator('#stBackBuildList .back-build-item').count(), 1);
  });

  await t.test('gallery keeps three sort keys whose active one flips its own direction', async t => {
    const page = await workspace(t, 390);
    const base = 'http://127.0.0.1:' + server.address().port;
    await page.goto(base + '/gallery.html?lang=zh');
    const tiles = page.locator('#cardGrid .fighter-tile');
    await tiles.first().waitFor();
    const read = async key => (await page.locator('#cardGrid .tile-' + key).allInnerTexts())
      .slice(0, 8).map(text => Number(text.replace(/[^0-9]/g, '')));
    const names = () => page.locator('#cardGrid .tile-name').allInnerTexts();
    const key = name => page.locator('#gallerySort [data-sort="' + name + '"]');
    const pressed = name => key(name).getAttribute('aria-pressed');
    const arrow = name => key(name).locator('.sort-arrow').innerText();
    const opacity = name => key(name).evaluate(el => Number(getComputedStyle(el).opacity));
    const defaultFirst = (await names())[0];

    assert.equal(await page.locator('#gallerySort button').count(), 3, 'only three sort keys exist');
    assert.equal(await pressed('fs'), 'true', 'FS descending is the default sort');
    assert.equal(await arrow('fs'), '↓');
    const fs = await read('fs');
    assert.deepEqual(fs, [...fs].sort((a, b) => b - a), 'FS ↓ prints the strongest fighter first');
    assert.equal(await opacity('fs'), 1, 'the active key stays at full strength');
    assert.ok(await opacity('atk') < 0.9, 'inactive keys sit dimmed');

    await key('atk').click();
    assert.equal(await pressed('atk'), 'true');
    assert.equal(await pressed('fs'), 'false');
    assert.equal(await page.locator('#gallerySort [aria-pressed="true"]').count(), 1, 'one highlighted key at a time');
    assert.equal(await opacity('atk'), 1);
    assert.ok(await opacity('fs') < 0.9);
    assert.equal(await arrow('atk'), '↓');
    const atk = await read('atk');
    assert.deepEqual(atk, [...atk].sort((a, b) => b - a), 'ATK ↓ prints the biggest attack first');

    await key('atk').click();
    assert.equal(await pressed('atk'), 'true', 'the same key stays selected');
    assert.equal(await arrow('atk'), '↑');
    const atkUp = await read('atk');
    assert.deepEqual(atkUp, [...atkUp].sort((a, b) => a - b), 'a second press flips ATK to ascending');

    await key('hp').click();
    assert.equal(await pressed('hp'), 'true');
    assert.equal(await arrow('hp'), '↓');
    const hp = await read('hp');
    assert.deepEqual(hp, [...hp].sort((a, b) => b - a), 'HP ↓ prints the biggest health first');

    await key('hp').click();
    const hpUp = await read('hp');
    assert.deepEqual(hpUp, [...hpUp].sort((a, b) => a - b), 'HP flips back to ascending');

    await key('fs').click();
    assert.equal(await pressed('fs'), 'true');
    assert.equal(await arrow('fs'), '↓', 'FS kept its remembered direction');
    assert.equal((await names())[0], defaultFirst);
    assert.equal(await page.locator('#galleryReset').isDisabled(), true, 'sorting alone is not a filter');
    assert.match(await page.locator('#galleryCount').innerText(), /共\s*\d+\s*个变体/);
  });

  await t.test('ability status links open a blurred peek instead of leaving the gallery', async t => {
    const page = await workspace(t, 390);
    const base = 'http://127.0.0.1:' + server.address().port;
    await page.goto(base + '/gallery.html?variant=sStiff&lang=zh');
    const studio = page.locator('#studioDialog[open]');
    await studio.waitFor();
    const link = page.locator('#stAbilityList a[href*="#fx-"]').first();
    await link.waitFor();
    const label = (await link.innerText()).trim();
    const href = await link.getAttribute('href');
    const peek = page.locator('#statusPeek');
    await page.waitForFunction(() => document.querySelector('#stAbilityList a[data-fx]'));
    assert.equal(await link.getAttribute('data-fx'), 'buff', 'a buff status is tagged green');
    const buffInk = await link.evaluate(a => getComputedStyle(a).color);
    const debuff = page.locator('#stAbilityList a[data-fx="debuff"]').first();
    await debuff.waitFor({ state: 'attached' });
    const debuffInk = await debuff.evaluate(a => getComputedStyle(a).color);
    assert.notEqual(buffInk, debuffInk, 'buffs and debuffs must not share one colour');
    assert.match(buffInk, /^rgb\(47, 107, 73\)$/, 'buffs read green');
    assert.match(debuffInk, /^rgb\(169, 55, 31\)$/, 'debuffs read red');
    await link.click();
    await peek.locator('#peekName').waitFor();
    assert.ok(await peek.evaluate(el => el.open), 'the peek dialog opens in place');
    assert.equal(new URL(link.page().url()).pathname.endsWith('/gallery.html'), true, 'the gallery is still the page');
    assert.equal((await peek.locator('#peekName').innerText()).trim(), label);
    assert.match(href, /#fx-/);
    assert.equal(await peek.locator('#peekLink').getAttribute('href'),
      'modifiers.html?lang=zh#fx-' + href.split('#fx-')[1], 'the footer keeps the full codex entry');
    assert.ok((await peek.locator('#peekDesc').innerText()).length > 6, 'the peek carries the effect text');
    const blur = await peek.evaluate(el => getComputedStyle(el, '::backdrop').backdropFilter);
    assert.match(blur, /blur\(/, 'the layer under the peek is blurred');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('statusPeek').open);
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('href')), href, 'focus returns to the status link');
  });

  await t.test('boss codex links and colours statuses like the fighter panel', async t => {
    const page = await workspace(t, 1280);
    const base = 'http://127.0.0.1:' + server.address().port;
    await page.goto(base + '/gallery.html?tab=raid&lang=zh');
    await page.locator('#codexPaneBosses .abilities').first().waitFor();
    await page.waitForFunction(() => document.querySelectorAll('#codexPaneBosses .abilities a[data-fx]').length > 8);
    const inks = await page.evaluate(() => {
      const pick = type => {
        const link = document.querySelector(`#codexPaneBosses .abilities a[data-fx="${type}"]`);
        return link ? getComputedStyle(link).color : null;
      };
      return { buff: pick('buff'), debuff: pick('debuff') };
    });
    assert.match(inks.buff, /^rgb\(47, 107, 73\)$/, 'boss buffs read green');
    assert.match(inks.debuff, /^rgb\(169, 55, 31\)$/, 'boss debuffs read red');
    assert.equal(await page.locator('#codexPaneBosses .boss-name a, #codexPaneBosses .ability-title a').count(), 0,
      'boss names and move titles keep their proper nouns whole');

    const link = page.locator('#codexPaneBosses .abilities a[data-fx="buff"]').first();
    const label = (await link.innerText()).trim();
    await link.click();
    await page.locator('#statusPeek[open]').waitFor();
    assert.equal((await page.locator('#peekName').innerText()).trim(), label, 'boss status opens the shared peek');
    assert.match(await page.locator('#statusPeek').evaluate(el => getComputedStyle(el, '::backdrop').backdropFilter), /blur\(/);
    assert.ok(page.url().includes('/gallery.html'), 'the boss codex is not left for the status codex');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('statusPeek').open);
    assert.equal(await page.evaluate(() => document.activeElement?.textContent.trim()), label, 'focus returns to the boss status word');
  });

  await t.test('explicit gallery variant links take priority over a navigation draft', async t => {
    const page = await workspace(t, 390);
    const base = 'http://127.0.0.1:' + server.address().port;
    const {draft, original} = await page.evaluate(() => ({
      draft: new URL(configLink()).hash, original: document.querySelector('#varSel').value,
    }));
    const target = original === 'sShine' ? 'loveCraft' : 'sShine';
    await page.evaluate(value => sessionStorage.setItem('sgm_nav_draft', value), draft);
    await page.goto(base + '/index.html?lang=zh&variant=' + target);
    await page.waitForFunction(id => document.querySelector('#varSel').value === id, target);
    assert.equal(await page.evaluate(() => sessionStorage.getItem('sgm_nav_draft')), draft);
    await page.goto(base + '/index.html?lang=zh');
    await page.waitForFunction(id => document.querySelector('#varSel').value === id, original);
  });

  await t.test('gallery optimize links open the chosen variant directly in the custom planner', async t => {
    const page = await workspace(t, 390);
    const base = 'http://127.0.0.1:' + server.address().port;
    await page.goto(base + '/gallery.html?variant=loveCraft&lang=zh');
    await page.locator('#stBtnOptimize').waitFor();
    const href = await page.locator('#stBtnOptimize').getAttribute('href');
    assert.equal(href, base + '/index.html?variant=loveCraft&lang=zh&mode=custom');
    assert.equal(await page.locator('#stBackGoOptimize').getAttribute('href'), href);
    await page.locator('#stBtnOptimize').click();
    await page.waitForFunction(() => location.pathname.endsWith('/index.html') && document.body.dataset.planMode === 'custom' && curVariant?.id === 'loveCraft');
    assert.equal(await page.locator('#modeSeg [data-v="custom"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#movesBox').evaluate(el => el.classList.contains('custom-mode')), true);
    assert.equal(await page.locator('#customBar').evaluate(el => !el.classList.contains('hidden')), true);
    await page.waitForFunction(() => !document.querySelector('#out').classList.contains('stale'));
  });

  await t.test('share links, saved builds and copied results use the equipped moves', async t => {
    const page = await workspace(t, 1280, () => {
      Object.defineProperty(navigator.clipboard, 'writeText', {
        value: async text => { window.copiedBuild = text; },
      });
    });
    const first = page.locator('#move-m1 .mv-pick');
    const guest = page.locator('#move-g .mv-pick');
    await first.locator('option[value="bd_burst"]').waitFor({ state:'attached' });
    const defaultMove = await first.inputValue();
    const guestId = await guest.evaluate(el => [...el.options].find(option => option.value && option.value !== el.value).value);
    await page.locator('#calcBtn').click();
    await page.locator('#copyPlan:enabled').waitFor();
    await first.selectOption('bd_burst', {force:true});
    // 最优配点不提供招式和嘉宾选择器，这里只验证换装后的分享/文本联动。
    await guest.selectOption(guestId, {force:true});
    await page.locator('#copyPlan').click();
    const copied = await page.evaluate(() => window.copiedBuild);
    assert.match(copied, /技能 1（爆发）/);
    assert.match(copied, /局内 ATK/);
    assert.doesNotMatch(copied, /期望伤害/);
    assert.doesNotMatch(await page.locator('#out').innerText(), /期望伤害/);
    await page.locator('#copyLink').click();
    const url = await page.evaluate(() => window.copiedBuild);
    const recipient = await workspace(t);
    await recipient.goto(url);
    await recipient.waitForFunction(() => document.querySelector('#move-m1 .mv-pick').value === 'bd_burst');
    assert.equal(await recipient.locator('#move-g .mv-pick').inputValue(), guestId);
    await openDesktopSetup(page);
    page.once('dialog', dialog => dialog.accept('招式方案'));
    await page.locator('#presetSave').click();
    await first.selectOption(defaultMove, {force:true});
    await page.locator('#presetSel').selectOption('');
    await page.locator('#presetSel').selectOption('0');
    assert.equal(await first.inputValue(), 'bd_burst');
  });

  await t.test('320 by 568 fits all six moves with loadouts and mode settings reachable', async t => {
    const page = await workspace(t, 320);
    await page.setViewportSize({width:320,height:568});
    await page.waitForFunction(() => document.querySelector('#presetsSheet #presetSave') &&
      document.querySelector('#settingsSheet #modeSeg'));
    const measure = () => page.evaluate(() => {
      const panel = document.querySelector('#movesPanel').getBoundingClientRect();
      const rows = [...document.querySelectorAll('#movesBox .mv')];
      return {count:rows.length, fit:rows.every(row => row.getBoundingClientRect().bottom <= panel.bottom),
        document:document.documentElement.scrollHeight, viewport:innerHeight};
    });
    const layout = await measure();
    assert.equal(layout.count, 6);
    assert.equal(layout.fit, true, JSON.stringify(layout));
    assert.equal(layout.document, layout.viewport);
    assert.equal(await page.locator('#mobileResetDefault,#mobileClearPointInputs,#mobileActionBanner').count(),0);
    await page.locator('#openPresets').click();
    assert.equal(await page.locator('#presetsSheet #loadoutBar').isVisible(), false, '最优配点不显示搭配条');
    await page.locator('#presetsSheet form button').click();
    await page.locator('#openSettings').click();
    await page.locator('#modeSeg button[data-v="custom"]').click();
    await page.locator('#settingsSheet form button').click();
    assert.equal(await page.locator('#mobileCustomExport').isVisible(), true);
    await page.locator('#openPresets').click();
    await page.locator('#presetsSheet .loadout-wheel-name').first().waitFor();
    await page.locator('#presetsSheet form button').click();
    await page.goto(new URL('?lang=ru', page.url()).href);
    await page.waitForFunction(() => SGM_I18N.lang === 'ru' && guideStatus === 'loaded');
    assert.equal((await measure()).fit, true, 'long labels keep all moves visible');
  });

  await t.test('first offline export renders and saves after the initial cache is ready', async t => {
    const context = await browser.newContext({ serviceWorkers:'allow' });
    t.after(() => context.close());
    await context.addInitScript(() => localStorage.setItem('sgm_intro_seen_v1','1'));
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:' + server.address().port + '/index.html');
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated' && guideStatus === 'loaded');
    const cached = await page.evaluate(async () => {
      const group = captureLoadout();
      if (!group) return false;
      const art = [...group.slots, group.guest].filter(Boolean).map(id => './data/icons/' + guideMoves[id].icon);
      const portrait = './data/art/portraits/' + curVariant.ch + '/' + curVariant.id + '.png';
      const urls = ['./src/card.js', portrait, ...art].map(path => new URL(path, location.href).href);
      const deadline = performance.now() + 10000;
      while (performance.now() < deadline) {
        if ((await Promise.all(urls.map(url => caches.match(url)))).every(Boolean)) return true;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      return false;
    });
    assert.equal(cached, true);
    assert.equal(await page.evaluate(() => typeof window.renderBuildCard), 'undefined');
    await context.setOffline(true);
    await page.reload();
    await page.locator('#modeSeg button[data-v="custom"]').click();
    await page.locator('#customExportBtn').click();
    await page.waitForFunction(() => document.querySelector('#exportPreviewNote').textContent !== '预览生成中…');
    assert.equal(await page.locator('#exportPreviewNote').textContent(), '缩略预览');
    const saved = page.waitForEvent('download');
    await page.locator('#exportGo').click();
    const download = await saved;
    const bytes = await fs.readFile(await download.path());
    assert.equal(bytes.subarray(1,4).toString('ascii'), 'PNG');
  });

  await t.test('older backup imports preserve newly saved plans and reject unrelated JSON', async t => {
    const page = await workspace(t);
    await openDesktopSetup(page);
    async function save(name) {
      page.once('dialog', dialog => dialog.accept(name));
      await page.locator('#presetSave').click();
    }
    await save('早期方案');
    const backup = page.waitForEvent('download');
    await page.locator('#presetExport').click();
    const exported = await backup;
    await save('新方案');
    const input = page.locator('#presetFile');
    await input.setInputFiles(await exported.path());
    await page.locator('#presetStatus', {hasText:'备份中没有新增项目。'}).waitFor();
    assert.equal(await page.locator('#presetSel option').count(), 3);
    await input.setInputFiles({ name:'notes.json', mimeType:'application/json', buffer:Buffer.from('{"title":"Notes"}') });
    await page.locator('#presetStatus', {hasText:'导入失败：请选择有效的 JSON 备份文件。'}).waitFor();
    assert.equal(await page.locator('#presetSel option').count(), 3);
  });

  await t.test('two tabs save distinct builds against the latest library', async t => {
    const first = await workspace(t);
    const second = await first.context().newPage();
    await second.goto(first.url());
    await second.locator('#move-m1 .cur').first().waitFor({state:'attached'});
    await openDesktopSetup(first);
    await openDesktopSetup(second);
    async function save(page, name) {
      page.once('dialog', dialog => dialog.accept(name));
      await page.locator('#presetSave').click();
      await page.locator('#presetStatus', {hasText:`已保存方案「${name}」`}).waitFor();
    }
    await Promise.all([save(first, '标签页甲'), save(second, '标签页乙')]);
    await first.reload();
    for (const name of ['标签页甲', '标签页乙']) {
      assert.equal(await first.locator('#presetSel option', {hasText:name}).count(), 1);
    }
    await second.waitForFunction(() => document.querySelector('#presetSel').options.length === 3);
  });

  await t.test('a saved result restores calculated affixes, points and guest as a custom build', async t => {
    const page = await workspace(t);
    await openDesktopSetup(page);
    await page.locator('#calcBtn').click();
    await page.locator('#saveResult:enabled').waitFor();
    const expected = await page.evaluate(() => [...lastChart.r.plan, lastChart.r.guest.arr]);
    page.once('dialog', dialog => dialog.accept('实测结果'));
    await page.locator('#saveResult').click();
    await page.locator('#planStatus', {hasText:'已保存方案「实测结果」'}).waitFor();
    assert.equal(await page.locator('#movesBox .cur').evaluateAll(fields => fields.filter(field => field.value).length), 0);
    await page.locator('#presetSel').selectOption('');
    await page.locator('#presetSel').selectOption('0');
    await page.waitForFunction(() => lastChart?.custom);
    assert.deepEqual(await page.evaluate(() => [...lastChart.r.plan, lastChart.r.guest.arr]), expected);
  });

  await t.test('custom preview and export reject invalid battle inputs and recover on correction', async t => {
    const page = await workspace(t);
    await page.locator('#modeSeg [data-v="custom"]').click();
    await openDesktopAdvanced(page);
    const hp = page.locator('#reqHp');
    await hp.fill('400');
    await page.locator('#customStatus',{hasText:'生命'}).waitFor();
    await page.locator('#customExportBtn').click();
    assert.equal(await page.locator('#exportDialog').isVisible(), false);
    assert.equal(await page.locator('#exportPng').isDisabled(), true);
    await hp.fill('0');
    await page.locator('#exportPng:enabled').waitFor();
  });

  await t.test('export loadout preview is temporary until explicitly applied', async t => {
    const page = await workspace(t);
    await setPlanMode(page, 'custom');
    const first = page.locator('#move-m1 .mv-pick');
    await first.locator('option[value="bd_burst"]').waitFor({state:'attached'});
    const original = await first.inputValue();
    await page.locator('#loadoutBar .grp-add').click();
    await first.selectOption('bd_burst');
    await page.locator('#loadoutBar button[aria-pressed]').first().click();
    const tryOtherGroup = async () => {
      await page.locator('#customExportBtn').click();
      await page.locator('#exportGroupTabs button').nth(1).click();
      assert.equal(await first.inputValue(), original);
      assert.equal(await page.locator('#exportGroupTabs button').nth(1).getAttribute('aria-pressed'), 'true');
    };
    await tryOtherGroup();
    await page.locator('#exportDialog form button').click();
    assert.equal(await first.inputValue(), original);
    await tryOtherGroup();
    await page.locator('#applyExportLoadout').click();
    assert.equal(await first.inputValue(), 'bd_burst');
    await page.reload();
    await page.waitForFunction(() => guideStatus === 'loaded');
    assert.equal(await first.inputValue(), 'bd_burst');
  });

  await t.test('light download stays within 1.5 MB and unsupported 8K falls back to PNG', async t => {
    const page = await workspace(t, 1280, () => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (...args) {
        return this.width > 2000 ? null : original.apply(this, args);
      };
    });
    await page.locator('#modeSeg [data-v="custom"]').click();
    async function download(quality) {
      await page.locator('#customExportBtn').click();
      await page.locator('#exportQualitySeg [data-q="'+quality+'"]').click();
      const saved = page.waitForEvent('download');
      await page.locator('#exportGo').click();
      const file = await saved;
      return {name:file.suggestedFilename(),bytes:await fs.readFile(await file.path())};
    }
    const light = await download('light');
    assert.match(light.name, /\.jpg$/);
    assert.equal(light.bytes.subarray(0,2).toString('hex'), 'ffd8');
    assert.ok(light.bytes.length <= 1_500_000);
    const fallback = await download('uhd');
    assert.match(fallback.name, /_FHD_.*\.png$/);
    assert.equal(fallback.bytes.subarray(1, 4).toString('ascii'), 'PNG');
    assert.match(await page.locator('#customStatus').textContent(), /已改用 FHD 2K/);
  });

  await t.test('overflow switch describes a 3-point allowance and localizes it', async t => {
    const page = await workspace(t);
    const box = page.locator('#allowOverflow');
    const label = box.locator('..');
    await label.getByText('允许小幅溢出（≤ 3%）', {exact:false}).first().waitFor();
    await box.uncheck();
    assert.equal(await box.isChecked(),false);
    await box.check();
    assert.equal(await box.isChecked(),true);
    const picker = page.locator('.locale-select').first();
    await picker.selectOption('en');
    await label.getByText('Allow small overflow (≤ 3%)', {exact:false}).first().waitFor();
    await picker.selectOption('es');
    await label.getByText('Permitir un leve exceso (≤ 3 %)', {exact:false}).first().waitFor();
  });

  await t.test('native select input/change swaps two occupied unlocked slots', async t => {
    const page = await workspace(t);
    const cur = page.locator('#move-m1 select.cur');
    await cur.nth(0).selectOption('0');
    await cur.nth(1).selectOption('2');
    await cur.nth(1).selectOption('0');
    assert.deepEqual(await cur.evaluateAll(els => els.map(el => el.value)), ['2','0','']);
    assert.equal(await page.locator('#move-m1 [aria-invalid="true"]').count(), 0);
  });

  await t.test('no-crit branch defaults to no crit target and fills utility', async t => {
    const page = await workspace(t);
    await openDesktopAdvanced(page);
    await page.locator('#noCrit').check();
    await page.waitForFunction(() => document.querySelector('#crSeg button[data-v="none"]')?.classList.contains('on'));
    assert.equal(await page.locator('#crHint').textContent(), '不要（0%）');
    await page.locator('#calcBtn').click();
    await page.waitForFunction(() => document.querySelector('#planBox')?.children.length > 0, { timeout: 60_000 });
    const stats = await page.locator('#planBox .chip-stat').allTextContents();
    assert.ok(!stats.some(text => text.startsWith('暴击率')), 'no crit rate chips by default');
    assert.ok(!stats.some(text => text.startsWith('暴伤')), 'no crit damage chips by default');
    assert.ok(stats.some(text => text.startsWith('准度') || text.startsWith('充条率') || text.startsWith('特招冷却')),
      'utility chips should absorb leftover points');
    const note = await page.locator('#noteBox').textContent();
    assert.match(note, /无爆分支/);
  });

  await t.test('a full search reports the browser limit instead of a raw Map error', async t => {
    const page = await workspace(t, 390, () => {
      window.Worker = class {
        postMessage() {
          setTimeout(() => this.onmessage({ data: { error: 'Map maximum size exceeded' } }), 0);
        }
        terminate() {}
      };
    });
    await page.locator('#calcBtn').click();
    await page.waitForFunction(() => document.querySelector('#out').dataset.fixedStatus==='unknown' &&
      document.querySelector('#resultNotice').textContent.includes('搜索数据量超出浏览器上限'));
    assert.ok(await page.locator('#resultNotice').isVisible());
    assert.doesNotMatch(await page.locator('#resultNotice').textContent(), /Map maximum size exceeded/);
    assert.ok(await page.locator('#exportPng').isDisabled(),'a worker limit is not a proof or an exportable plan');
  });

  await t.test('narrow results preserve all allocations and put numeric stats in a compact grid', async t => {
    const page = await workspace(t, 360);
    await page.locator('#calcBtn').click();
    const sheet = page.locator('#resultsSheet[open]');
    await sheet.waitFor();
    await sheet.locator('.prow .idx-move').first().waitFor();
    const rows = await sheet.locator('.prow').count();
    assert.ok(rows >= 5 && rows <= 6);
    assert.equal(await sheet.locator('.chip-stat').count(), rows * 3);
    assert.equal(await sheet.locator('.chip-points').count(), rows * 3);
    assert.ok((await sheet.locator('.chip-value').allTextContents()).every(v => /^\d+(\.\d+)?%$/.test(v)));
    assert.match(await sheet.locator('#dmgAtk').textContent(), /\d/);
    assert.ok(await sheet.locator('#out .dmgbox').isHidden(), 'optimal attack results hide the in-combat ATK tile on mobile');
    assert.ok(await sheet.locator('#scoreTile').isHidden(), 'attack results do not show HP/EHP');
    assert.doesNotMatch(await sheet.locator('#resultsSheetContent').innerText(), /局内攻击/);
    assert.doesNotMatch(await sheet.locator('#out').innerText(), /期望伤害/);
    const layout = await sheet.evaluate(d => {
      const content = d.querySelector('.sheet-content');
      const statsTitle = d.querySelector('#resultStats .result-section-title');
      const statsBar = d.querySelector('#resultStats .bar');
      const allocation = d.querySelector('#resultAllocation');
      return { scroll:content.scrollTop, horizontal:content.scrollWidth-content.clientWidth,
        atkHidden:!d.querySelector('#out .dmgbox').checkVisibility({checkVisibilityCSS:true}),
        noAtkLabel:!d.querySelector('#resultsSheetContent').innerText.includes('局内攻击'),
        noDamage:!d.querySelector('#out').textContent.includes('期望伤害'),
        statsVisible:!!statsBar?.checkVisibility(),
        statsBeforeAllocation:statsTitle.getBoundingClientRect().top < allocation.getBoundingClientRect().top,
        chips: [...d.querySelectorAll('.chips')].every(n => n.scrollWidth<=n.clientWidth+1) };
    });
    assert.deepEqual(layout,{scroll:0,horizontal:0,atkHidden:true,noAtkLabel:true,noDamage:true,statsVisible:true,statsBeforeAllocation:true,chips:true});
    assert.ok(!(await sheet.locator('#resultConditions').evaluate(d => d.open)));
    await sheet.locator('#resultConditions summary').click();
    assert.match(await sheet.locator('#noteBox').textContent(), /溢出/);
    assert.ok(await sheet.locator('#noteBox').isVisible());
    for (const action of ['copyPlan','exportPng']) {
      assert.ok(await sheet.locator('#' + action).isVisible(), action);
      assert.ok(await sheet.locator('#' + action).isEnabled(), action);
    }
    await sheet.locator('.sheet-head button').click();
    await page.waitForFunction(() => !document.querySelector('#resultsSheet').open);
    assert.equal(await page.locator('#openResults').count(),0,'手机主屏不再提供顶部结果按钮');
    await page.locator('#calcBtn').click();
    await sheet.waitFor();
    assert.equal(await sheet.locator('.sheet-content').evaluate(n=>n.scrollTop),0,'重新计算后结果面板自动弹出并回到顶部');
    if (process.env.SGM_RESULTS_PREVIEW) await sheet.screenshot({path:process.env.SGM_RESULTS_PREVIEW});
  });

  const currentRows = page=>page.locator('#movesBox .slot-input').evaluateAll(cells=>cells.map(cell=>[
    cell.querySelector('.cur').value,cell.querySelector('.pt').value,
    cell.querySelector('.hard').getAttribute('aria-pressed'),
  ]));
  async function noCritOrPierceGoals(page) {
    for(const id of ['crSeg','pieSeg']) await page.locator('#'+id+' [data-v=none]').click();
    await page.locator('#guestOn').uncheck();
  }
  async function seedComplete(page) {
    // All 15 occupied slots are known, exactly one Attack line can be changed.
    // Use the actual form's input handlers, not an internal solver/state fixture.
    await noCritOrPierceGoals(page);
    for(const row of await page.locator('#movesBox .mv:not(.guest)').all()) {
      for(const [i,stat] of ['0','5','8'].entries()) {
        await row.locator('.cur').nth(i).selectOption(stat);
        await row.locator('.pt').nth(i).fill(i===0?'6':'4');
        if(i!==0 || (await row.getAttribute('id'))!=='move-m1') await row.locator('.hard').nth(i).click();
      }
    }
    await page.waitForFunction(()=>document.body.dataset.inputCoverage==='full');
  }

  await t.test('desktop defaults to a compact pure allocator and expands fighter, moves and advanced settings on demand', async t => {
    const page = await workspace(t, 1280);
    const pureState = () => page.evaluate(() => {
      const visible = selector => {
        const el = document.querySelector(selector);
        return !!el && el.checkVisibility({checkOpacity:true, checkVisibilityCSS:true});
      };
      const cond = document.querySelector('#conditionPanel').getBoundingClientRect();
      return {
        fighter: visible('#fighterPanel'), shared: visible('#sharedCharacter'),
        icon: visible('#move-m1 .mv-frame-btn'), skill: visible('#move-m1 .mv-skill'),
        slotLabel: visible('#move-m1 .mv-slot-label'), setupLabel: document.querySelector('#desktopSetupLabel').textContent,
        pureSubtitle: document.querySelector('.desktop-pure-sub').textContent,
        condHeight: Math.round(cond.height),
        placeholder: visible('#resultPlaceholder'),
      };
    });
    assert.deepEqual(await pureState(), {
      fighter:false, shared:false, icon:false, skill:false, slotLabel:true,
      setupLabel:'角色与招式 · 已收起', pureSubtitle:'纯配点模式 · 角色与招式默认收起',
      condHeight:54, placeholder:true,
    });
    await page.locator('#calcBtn').click();
    await page.locator('#outTag[data-feasible="yes"]').waitFor({timeout:20000});
    assert.equal(await page.locator('#out .dmgbox').isVisible(), false, 'pure desktop attack results hide ATK');
    assert.equal(await page.locator('#resultPlaceholder').isVisible(), false);
    assert.equal(await page.locator('#planBox .prow-frame').first().isVisible(), false);
    assert.equal(await page.locator('#planBox .idx-move').first().isVisible(), false);
    assert.match(await page.locator('#allocationMeta').innerText(), /6 个招式 · 89 点/);
    await page.locator('#desktopSetupToggle').click();
    await page.waitForFunction(() => document.body.classList.contains('desktop-setup-open'));
    const expanded = await pureState();
    assert.equal(expanded.fighter, true);
    assert.equal(expanded.shared, true);
    assert.equal(expanded.icon, true);
    assert.equal(expanded.skill, true);
    assert.equal(expanded.setupLabel, '角色与招式 · 已展开');
    assert.equal(await page.locator('#out .dmgbox').isVisible(), true, 'expanded setup restores the in-combat figure');
    assert.equal(await page.locator('#planBox .prow-frame').first().isVisible(), true);
    assert.equal(await page.locator('#planBox .idx-move').first().isVisible(), true);
    assert.equal(await page.locator('#ebTarget').isVisible(), false);
    await page.locator('#desktopAdvancedToggle').click();
    await page.waitForFunction(() => document.body.classList.contains('desktop-advanced-open'));
    assert.equal(await page.locator('#ebTarget').isVisible(), true);
    assert.equal(await page.locator('#noCrit').isVisible(), true);
    await page.locator('#desktopAdvancedToggle').click();
    await page.locator('#desktopSetupToggle').click();
    await page.waitForFunction(() => !document.body.classList.contains('desktop-setup-open'));
    const collapsed = await pureState();
    assert.equal(collapsed.fighter, false);
    assert.equal(collapsed.shared, false);
    assert.equal(collapsed.icon, false);
    assert.equal(await page.locator('#out .dmgbox').isVisible(), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'desktop has no horizontal overflow');
  });

  await t.test('desktop starts with recorded defaults; clear points preserves locks and automatic fields on restore', async t=>{
    const page=await workspace(t), clear=page.locator('#clearPointInputs');
    const points=()=>page.evaluate(()=>collect().moves.map(row=>row.pts));
    const triplets=[...Array.from({length:5},()=>[5,5,4]),[8,6,5]];
    assert.deepEqual(await points(),triplets);
    assert.equal(await page.locator('#move-m1 .pt').first().inputValue(),'5');
    await page.locator('#calcBtn').click();
    await page.locator('#outTag[data-feasible="yes"]').waitFor({timeout:20000});
    assert.deepEqual(await page.evaluate(()=>lastChart.r.plan.concat([lastChart.r.guest.arr]).map(row=>row.map(([,p])=>p))),triplets);
    await page.locator('#move-m1 .cur').first().selectOption('0');
    await page.locator('#move-m1 .hard').first().click();
    await clear.click();
    const blank=Array.from({length:6},()=>[null,null,null]);
    assert.deepEqual(await points(),blank);
    assert.equal(await page.locator('#move-m1 .cur').first().inputValue(),'0');
    assert.equal(await page.locator('#move-m1 .hard').first().getAttribute('aria-pressed'),'true');
    assert.equal(await clear.isDisabled(),true);
    assert.equal(await page.locator('#exportPng').isDisabled(),true);
    await page.locator('#modeSeg [data-v=custom]').click();
    assert.equal(await clear.isVisible(),false);
    await page.locator('#modeSeg [data-v=fixed]').click();
    assert.deepEqual(await points(),blank,'switching modes must not refill cleared values');
    await page.setViewportSize({width:390,height:820});
    await page.waitForFunction(() => document.body.classList.contains('mobile-screen'));
    assert.equal(await clear.isVisible(),false);
    await page.setViewportSize({width:1280,height:860});
    await page.waitForFunction(() => !document.body.classList.contains('mobile-screen'));
    assert.deepEqual(await points(),blank,'resize is not a fresh entry');
    // A copied build explicitly preserves both cleared entries and typed zero.
    await page.locator('#move-m1 .pt').first().fill('0');
    const url=await page.evaluate(()=>configLink());
    const restored=await page.context().newPage();
    await restored.goto(url,{waitUntil:'domcontentloaded'});
    await restored.locator('#move-m1 .pt').first().waitFor();
    assert.deepEqual(await restored.evaluate(()=>collect().moves.map(row=>row.pts)),
      [[0,null,null],...blank.slice(1)]);
    assert.equal(await restored.locator('#move-m1 .hard').first().getAttribute('aria-pressed'),'true');
  });

  await t.test('best defense default points keep the average split and flag the wasted ATK roll as point overflow', async t=>{
    const page=await workspace(t);
    const triplets=[...Array.from({length:5},()=>[5,5,4]),[8,6,5]];
    await page.locator('#objectiveSeg button[data-v="defense"]').click();
    await page.locator('#calcBtn').click();
    await page.waitForFunction(()=>lastChart?.c?.objective==='defense' && document.querySelectorAll('#planBox .chip').length>0,null,{timeout:60000});
    assert.deepEqual(await page.evaluate(()=>lastChart.r.plan.concat([lastChart.r.guest.arr]).map(row=>row.map(([,p])=>p))),triplets,'default average allocation is preserved');
    const over=page.locator('#planBox .chip.diff-over');
    assert.equal(await over.count(),1,'only the ATK line is wasted in best defense');
    assert.match(await over.innerText(),/攻击\s*5\s*点\s*·\s*21%/);
    assert.match(await page.locator('#warnBox').innerText(),/当前方案存在点数溢出：攻击 5 \+21%（对当前目标无收益）。/);
    const red=await over.evaluate(el=>{
      const probe=document.createElement('span');
      probe.style.color='var(--n-error)';
      el.parentElement.append(probe);
      const expected=getComputedStyle(probe).color;
      probe.remove();
      return {actual:getComputedStyle(el).color,measure:getComputedStyle(el.querySelector('.chip-measure')).color,expected};
    });
    assert.equal(red.actual,red.expected,'the overflow chip text is red');
    assert.equal(red.measure,red.expected);

    await page.locator('#objectiveSeg button[data-v="attack"]').click();
    await page.locator('#calcBtn').click();
    await page.waitForFunction(()=>lastChart?.c?.objective==='attack' && document.querySelectorAll('#planBox .chip').length>0,null,{timeout:60000});
    assert.equal(await page.locator('#planBox .chip.diff-over').count(),0,'best attack defaults have no wasted roll');
    assert.doesNotMatch(await page.locator('#warnBox').innerText(),/点数溢出/);
  });

  await t.test('best attack takes an elemental advantage target from 0 to 50', async t => {
    const page = await workspace(t);
    await openDesktopAdvanced(page);
    const eb = page.locator('#ebTarget');
    assert.equal(await eb.inputValue(), '0', 'elemental advantage starts off');
    assert.equal(await eb.getAttribute('max'), '50', 'the input stops at the 50% game cap');

    await eb.fill('50');
    await page.locator('#calcBtn').click();
    await page.locator('#outTag[data-feasible="yes"]').waitFor({ timeout: 20000 });
    assert.equal(await page.evaluate(() => lastChart.c.useEB), true);
    assert.equal(await page.evaluate(() => lastChart.r.ebPct), 50, 'a 50% target plans the full elemental bonus');
    assert.match(await page.evaluate(() => lastPlan()), /元素增益 50%/, 'the copied plan names the counted bonus');

    await eb.fill('0');
    await page.locator('#calcBtn').click();
    await page.locator('#outTag[data-feasible="yes"]').waitFor({ timeout: 20000 });
    assert.equal(await page.evaluate(() => lastChart.c.useEB), false, '0 turns elemental advantage off');
    assert.equal(await page.evaluate(() => lastChart.r.ebPct), 0);

    await eb.fill('35');
    const url = await page.evaluate(() => configLink());
    const restored = await page.context().newPage();
    await restored.goto(url, { waitUntil: 'domcontentloaded' });
    await restored.locator('#move-m1 .cur').first().waitFor({state:'attached'});
    await openDesktopAdvanced(restored);
    await restored.locator('#ebTarget').waitFor();
    assert.equal(await restored.locator('#ebTarget').inputValue(), '35', 'share links keep the elemental target');
  });

  await t.test('one desktop page accepts a partial loadout, keeps locks and labels only planned slots', async t=>{
    const page=await workspace(t),dialogs=[];
    await openDesktopAdvanced(page);
    page.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss();});
    assert.equal(await page.locator('#buildSource:visible,#planSource:visible').count(),0);
    await page.locator('#clearPointInputs').click();
    await page.waitForFunction(()=>document.body.dataset.inputCoverage==='empty');
    assert.equal(await page.locator('#move-m1 .pt').first().inputValue(),'','clear restores automatic points');
    await noCritOrPierceGoals(page);
    await page.locator('#move-m1 .cur').first().selectOption('0');
    await page.locator('#move-m1 .pt').first().fill('6');
    await page.locator('#move-m1 .hard').first().click();
    await page.locator('#reqAccuracy').fill('1');
    const entered=await currentRows(page);
    await page.locator('#calcBtn').focus();
    await page.keyboard.press('Enter');
    await page.locator('#out[data-cost-scope="entered"] [data-recommended]').first().waitFor({timeout:65000});
    assert.ok(await page.evaluate(()=>lastRetake.selectedPlan.feasible && lastRetake.result.tiers.every(p=>p.feasible)));
    assert.equal(await page.locator('#retakeMinimum').getAttribute('data-cost'),'0','the only recorded line stayed locked');
    assert.match(await page.locator('#retakeMinimum').innerText(),/已录入/);
    assert.equal(await page.locator('#planBox .chip:not([data-recommended])').count(),1,'only one complete input is not a recommendation');
    assert.deepEqual(await currentRows(page),entered,'recommendations never silently become the current build');
    assert.equal(await page.locator('#fineTunePlan:visible').count(),0);
    assert.deepEqual(dialogs,[],'no completion prompt');
    assert.doesNotMatch(await page.locator('#retakeHint').innerText(),/请先补|请补全|需要补全|仅供估算/);
    await page.locator('#reqAccuracy').fill('2');
    await page.waitForFunction(()=>document.querySelector('#exportPng').disabled && !document.querySelector('#retakeMinimum').checkVisibility());
  });

  await t.test('a partial loadout defaults to the best feasible ladder tier and explains the extra steps', async t=>{
    const page=await workspace(t,1280);
    await page.evaluate(()=>{
      const set=(id,vals)=>[...document.querySelectorAll('#move-'+id+' .cur')].forEach((sel,i)=>{
        sel.value=vals[i]==null?'':String(vals[i]);
        sel.dispatchEvent(new Event('change',{bubbles:true}));
      });
      set('m1',[7,9,8]); set('m2',[null,10,11]);
    });
    await page.locator('#calcBtn').click();
    await page.locator('#ladder button[data-cost="5"]').waitFor({timeout:65000});
    const state=await page.evaluate(()=>{
      const opts=(lastRetake.result.tiers||[]).filter(p=>p?.feasible && Number.isFinite(p.ehp??p.damage));
      const best=opts.reduce((a,b)=>(b.ehp??b.damage)>(a.ehp??a.damage)?b:a);
      return {
        selected:lastRetake.selectedPlan.cost, best:best.cost,
        summary:document.querySelector('.desktop-diff-summary').innerText.replace(/\s+/g,' '),
        hint:document.querySelector('#retakeHint').innerText,
        minimum:document.querySelector('#retakeMinimum').innerText,
        pressed:document.querySelector('#ladder button[aria-pressed="true"]').innerText.replace(/\s+/g,' '),
        recommended:document.querySelector('#ladder button.on').innerText.replace(/\s+/g,' '),
      };
    });
    assert.equal(state.selected,state.best,'the default selection is the strongest feasible plan');
    assert.equal(state.selected,5);
    assert.match(state.recommended,/5 步 · 推荐/);
    assert.match(state.pressed,/5 步/);
    assert.match(state.minimum,/已录入词条最少重洗 0 步/);
    assert.match(state.hint,/当前方案比最少重洗多 5 步/);
    assert.match(state.summary,/当前方案 5 步（最少 0 步）/);
  });

  await t.test('custom desktop is a live preview with a compact editor and exports the displayed affixes', async t=>{
    const page=await workspace(t,1280);
    await page.locator('#modeSeg [data-v="custom"]').click();
    await page.waitForFunction(()=>document.body.dataset.planMode==='custom' && lastChart?.custom);
    await page.evaluate(()=>{
      const row=document.querySelector('#move-m1');
      [1,11,12].forEach((stat,i)=>{
        const sel=row.querySelectorAll('.cur')[i];
        sel.value=String(stat);
        sel.dispatchEvent(new Event('change',{bubbles:true}));
      });
      [7,5,11].forEach((points,i)=>{
        const input=row.querySelectorAll('.pt')[i];
        input.value=String(points);
        input.dispatchEvent(new Event('change',{bubbles:true}));
      });
    });
    await page.waitForFunction(()=>lastChart?.custom && lastChart.r.plan?.[0]?.[0]?.[0]===1 && lastChart.r.plan[0][2]?.[0]===12);
    const live=await page.evaluate(()=>({
      title:document.querySelector('#outTitle').innerText,
      tag:document.querySelector('#outTag').innerText,
      first:document.querySelector('#planBox .prow').innerText.replace(/\s+/g,' '),
      calcVisible:!!document.querySelector('#calcBtn').checkVisibility(),
      ladderVisible:!!document.querySelector('#ladder').checkVisibility(),
      rowHeight:document.querySelector('#move-m1').getBoundingClientRect().height,
      attackHeight:document.querySelector('#out .dmgbox').getBoundingClientRect().height,
    }));
    assert.equal(live.title,'自定义面板预览');
    assert.equal(live.tag,'实时汇总');
    assert.match(live.first,/穿透 7 点.*暴击抗性 5 点.*抗性 11 点/);
    assert.equal(live.calcVisible,false,'custom mode never exposes the solver calculate button');
    assert.equal(live.ladderVisible,false);
    assert.ok(live.rowHeight<120,'custom move rows stay compact: '+live.rowHeight);
    assert.ok(live.attackHeight<45,'in-combat attack is a slim one-line annotation: '+live.attackHeight);
    await page.locator('#customExportBtn').click();
    await page.waitForFunction(()=>typeof exportSelection!=='undefined' && exportSelection?.chart?.r?.plan,undefined,{timeout:20000});
    const exported=await page.evaluate(()=>{
      const livePlan=[...lastChart.r.plan, lastChart.r.guest?.arr||[]].map(row=>row.map(([stat,pts])=>STAT_NAME[stat]+pts));
      const exportPlan=[...exportSelection.chart.r.plan, exportSelection.chart.r.guest?.arr||[]].map(row=>row.map(([stat,pts])=>STAT_NAME[stat]+pts));
      return {livePlan, exportPlan};
    });
    assert.deepEqual(exported.exportPlan,exported.livePlan,'export card uses exactly the live custom affixes');
    assert.deepEqual(exported.exportPlan[0],['穿透7','暴击抗性5','抗性11']);
  });

  await t.test('custom mode treats blank points as automatic and exports the solved allocation', async t=>{
    const page=await workspace(t,1280);
    await page.locator('#modeSeg [data-v="custom"]').click();
    await page.waitForFunction(()=>document.body.dataset.planMode==='custom' && lastChart?.custom);
    await page.evaluate(()=>{
      document.querySelectorAll('#movesBox .pt').forEach(input=>{
        input.value='';
        input.dispatchEvent(new Event('input',{bubbles:true}));
        input.dispatchEvent(new Event('change',{bubbles:true}));
      });
    });
    await page.waitForFunction(()=>lastChart?.custom && lastChart.r.feasible &&
      lastChart.r.plan.length>0 && lastChart.r.plan.every(row=>row.length===3 && row.reduce((s,p)=>s+p[1],0)===14) &&
      (lastChart.r.guest?.arr||[]).reduce((s,p)=>s+p[1],0)===19,undefined,{timeout:15000});
    const live=await page.evaluate(()=>({
      required:[...document.querySelectorAll('#movesBox .pt')].every(input=>!input.required),
      status:document.querySelector('#customStatus').textContent,
      sum:document.querySelector('#move-m1 .mv-pts-sum').textContent,
      quick:document.querySelector('#move-m1 .mv-points-values').textContent,
      plan:lastChart.r.plan,
      guest:lastChart.r.guest?.arr,
    }));
    assert.equal(live.required,true,'blank custom points are no longer blocked by required validation');
    assert.match(live.status,/面板已实时更新/);
    assert.equal(live.sum,'自动配点');
    assert.equal(live.quick,'自动配点');
    await page.locator('#customExportBtn').click();
    await page.waitForFunction(()=>document.querySelector('#exportDialog').open && exportSelection?.chart?.r?.plan,undefined,{timeout:15000});
    await page.waitForFunction(()=>document.querySelector('#exportPreviewNote').textContent!=='预览生成中…',undefined,{timeout:15000});
    const exported=await page.evaluate(()=>({
      plan:exportSelection.chart.r.plan,
      guest:exportSelection.chart.r.guest?.arr,
      note:document.querySelector('#exportPreviewNote').textContent,
    }));
    assert.deepEqual(exported.plan,live.plan,'export card uses the auto-allocated plan');
    assert.deepEqual(exported.guest,live.guest,'export card uses the auto-allocated guest');
    assert.equal(exported.note,'缩略预览');
  });

  await t.test('a fully recorded loadout reports exact zero or one change and never offers a near miss', async t=>{
    const page=await workspace(t);
    await openDesktopAdvanced(page);
    await seedComplete(page);
    const entered=await currentRows(page);
    await page.locator('#calcBtn').click();
    await page.locator('#ladder button[data-cost="0"]').waitFor();
    assert.equal(await page.locator('#out').getAttribute('data-cost-scope'),'complete');
    assert.equal(await page.locator('#retakeMinimum').getAttribute('data-cost'),'0');
    assert.equal(await page.locator('#planBox [data-recommended]').count(),0);
    assert.deepEqual(await currentRows(page),entered);
    await page.locator('#reqAccuracy').fill('1');
    await page.locator('#calcBtn').click();
    await page.locator('#ladder button[data-cost="1"]').waitFor();
    assert.equal(await page.locator('#ladder button[data-cost="0"]').count(),0,'a near-miss baseline must not be offered');
    assert.equal(await page.locator('#ladder b').count(),0,'the ladder must not print expected-damage scores');
    assert.doesNotMatch(await page.locator('#ladder').innerText(), /\d{1,3},\d{3}/);
    assert.equal(await page.evaluate(()=>lastRetake.selectedPlan.feasible),true);
    assert.equal(await page.locator('#retakeMinimum').getAttribute('data-cost'),'1');
    assert.equal(await page.locator('#out .dmgbox').isVisible(),false,'pure desktop results omit the in-combat ATK figure');
    assert.match(await page.locator('.desktop-diff-summary').innerText(),/1\s*处词条变化/);
    assert.equal(await page.locator('.diff-legend').isVisible(),true);
    assert.equal(await page.locator('.chip.diff-changed').count(),1);
    await page.locator('#move-m1 .hard').first().click();
    await page.locator('#calcBtn').click();
    await page.getByText('当前点数与锁定条件下，无法同时满足所有目标。',{exact:true}).filter({visible:true}).first().waitFor();
    assert.equal(await page.locator('#ladder button').count(),0);
    assert.equal(await page.locator('#retakeMinimum').isVisible(),false);
    assert.ok(await page.locator('#exportPng').isDisabled());
  });

  await t.test('grip drag previews a gap and reorders equipped moves on drop', async t => {
    const page = await workspace(t);
    await page.locator('#movesBox').scrollIntoViewIfNeeded();
    const before = await page.locator('#movesBox .mv-pick').evaluateAll(els => els.map(el => el.value));
    const handle = await page.locator('#move-m1 .mv-drag-handle').boundingBox();
    const target = await page.locator('#move-m3').boundingBox();
    assert.ok(handle && target);
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2 + 8, { steps: 4 });
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 10 });
    await page.waitForTimeout(220);
    assert.equal(await page.locator('#move-m1').evaluate(el => el.classList.contains('is-dragging')), true);
    assert.equal(await page.locator('#move-m1').getAttribute('data-drop-label'), '第 3 位');
    assert.equal(await page.locator('#move-m3').evaluate(el => el.classList.contains('is-drop-target')), true);
    await page.mouse.up();
    await page.waitForFunction(() => !document.querySelector('#move-m1').classList.contains('is-dragging'));
    const after = await page.locator('#movesBox .mv-pick').evaluateAll(els => els.map(el => el.value));
    assert.deepEqual(after, [before[1], before[2], before[0], before[3], before[4], before[5]]);
  });

  await t.test('fixed mobile rows use the compact slot rail; custom rows keep five move grips', async t => {
    const page = await workspace(t, 390);
    await page.waitForFunction(() => document.body.dataset.planMode === 'fixed');
    assert.equal(await page.locator('#moveSortToggle:visible').count(),0);
    assert.equal(await page.locator('#movesBox .mv-drag-handle:visible').count(),0,'fixed mode uses a compact slot label rail');
    assert.equal(await page.locator('#move-g .mv-drag-handle').count(),0,'guest has no reorder grip');
    const row = page.locator('#move-m1');
    assert.equal(await row.locator('.mv-skill-trigger:visible').count(),0,'最优配点不显示招式选择入口');
    assert.equal(await page.locator('#movesBox .mv-frame-btn:visible').count(),0,'最优配点不显示招式图标');
    await setPlanMode(page, 'custom');
    await page.waitForFunction(() => document.body.dataset.planMode === 'custom');
    assert.equal(await page.locator('#movesBox .mv-drag-handle:visible').count(),5);
    const [handle,art,points] = await Promise.all(
      ['.mv-drag-handle','.mv-frame-btn','.mv-quick-points'].map(s=>row.locator(s).boundingBox()));
    assert.ok(handle && art && points);
    assert.ok(handle.x+handle.width<=art.x+1, 'grip has its own leftmost hit area');
    assert.ok(art.x+art.width<=points.x+1, 'points editor does not intercept the enlarged move art');
  });

  await t.test('a running solver cannot overwrite a custom preview', async t => {
    // Controlled slow worker: finishes only if the test sends a late message.
    const page = await workspace(t,1280,() => {
      window.Worker = class {
        constructor() { window.slowWorker = this; this.stopped = false; }
        postMessage() {}
        terminate() { this.stopped = true; }
      };
    });
    await page.locator('#calcBtn').click();
    await page.locator('#modeSeg [data-v="custom"]').click();
    await page.waitForFunction(() => document.querySelector('#outTitle').textContent.includes('自定义'));
    assert.equal(await page.evaluate(() => window.slowWorker.stopped), true);
    await page.evaluate(() => window.slowWorker.onmessage({data:{result:null,error:'late solver error'}}));
    assert.notEqual(await page.locator('#status').textContent(), 'late solver error');
  });

  await t.test('minimum retake proof survives a failed ladder, but not edited inputs', async t => {
    const page = await workspace(t, 1280, () => {
      window.Worker = class {
        constructor() { window.proofWorker = this; }
        postMessage() {}
        terminate() { this.stopped = true; }
      };
    });
    await seedComplete(page);
    await page.locator('#calcBtn').click();
    const witness = { phase: 'minimum', proof: {
      retakeStatus: 'optimal', minimumCost: 3, costMetric: 'steps',
      minimumPlan: { cost: 3, feasible: true }, overflowFallback: false,
    } };
    await page.evaluate(data => proofWorker.onmessage({ data }), witness);
    await page.locator('#retakeWorkingMinimum[data-cost="3"]').waitFor();
    assert.ok(await page.locator('#calcBtn').isDisabled(), 'proof is not a completed ladder');
    await page.evaluate(() => proofWorker.onmessage({ data: { error: 'fixture: search interrupted' } }));
    await page.locator('#retakeMinimum[data-cost="3"]').waitFor();
    assert.equal(await page.locator('#retakeWorkingMinimum').isVisible(), false);
    assert.match(await page.locator('#resultNotice').textContent(), /阶梯搜索未完成/);
    assert.ok(await page.locator('#exportPng').isDisabled(), 'incomplete ladder cannot be exported');
    await openDesktopAdvanced(page);
    await page.locator('#reqAccuracy').fill('1');
    await page.waitForFunction(() => document.querySelector('#retakeMinimum').hidden);
    await page.evaluate(data => proofWorker.onmessage({ data }), witness);
    assert.equal(await page.locator('#retakeWorkingMinimum').isVisible(), false);
  });

  await t.test('an invalid custom preview disables stale actions and recovers after a correction', async t => {
    const page = await workspace(t);
    await page.locator('#modeSeg [data-v="custom"]').click();
    await page.waitForFunction(() => document.querySelector('#outTitle').textContent.includes('自定义'));
    const guest = page.locator('.mv.guest input.pt').first();
    await guest.fill('19');
    await page.waitForFunction(() => document.querySelector('#customStatus').textContent.includes('最多'));
    assert.equal(await page.locator('#exportPng').isDisabled(), true);
    assert.equal(await page.locator('#copyPlan').isDisabled(), true);
    assert.equal(await page.locator('#out').evaluate(el => el.classList.contains('stale')), true);
    await guest.fill('8');
    await page.waitForFunction(() => !document.querySelector('#exportPng').disabled && !document.querySelector('#out').classList.contains('stale'));
    assert.equal(await page.locator('#copyPlan').isEnabled(), true);
  });

  await t.test('mobile skill tree switches stay inline in optimal mode and move to settings in custom mode', async t => {
    const page = await workspace(t, 390);
    assert.equal(await page.locator('#mobileInlineConditions #treeSettings').count(), 1);
    assert.equal(await page.locator('#treeChk').isVisible(), true);
    assert.equal(await page.locator('#noCritChk').isVisible(), true);
    await page.locator('#noCrit').check();
    assert.match(await page.locator('#noCritDelta').innerText(), /相较满技能树.*16.*15/);
    assert.equal(await page.locator('#tree').isChecked(), true);
    assert.equal(await page.locator('#noCrit').isChecked(), true);
    await setPlanMode(page, 'custom');
    await page.locator('#openSettings').click();
    await page.waitForFunction(() => document.querySelector('#settingsSheet')?.open);
    assert.equal(await page.locator('#settingsSheet #treeSettings').count(), 1);
    assert.equal(await page.locator('#treeChk').isVisible(), true);
    assert.equal(await page.locator('#noCritChk').isVisible(), true);
  });

  await t.test('mobile optimal conditions stay inline and keep target values across mode sync', async t => {
    const page = await workspace(t, 390);
    assert.equal(await page.locator('#mobileInlineConditions #conditionPanel').count(), 1);
    assert.equal(await page.locator('#inlineCrTarget').isVisible(), true);
    assert.equal(await page.locator('#inlinePieTarget').isVisible(), true);
    assert.equal(await page.locator('#inlineCrTarget').inputValue(), '100');
    assert.equal(await page.locator('#inlinePieTarget').inputValue(), '50');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 568 });
      await page.waitForFunction(w => document.querySelector('#movesPanel')?.getBoundingClientRect().width < w, width);
      const clipped = await page.evaluate(() => ['#inlineCrTarget', '#inlinePieTarget'].map(selector => {
        const el = document.querySelector(selector);
        return { selector, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
      }).filter(item => item.scrollWidth > item.clientWidth));
      assert.deepEqual(clipped, [], 'inline target values clip at ' + width + 'px');
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#inlineCrTarget').fill('80');
    await page.locator('#inlineCrTarget').blur();
    await page.locator('#inlinePieTarget').fill('30');
    await page.locator('#inlinePieTarget').blur();
    assert.equal(await page.locator('#crSeg button.on').getAttribute('data-v'), 'custom');
    assert.equal(await page.locator('#pieSeg button.on').getAttribute('data-v'), 'custom');
    await setPlanMode(page, 'custom');
    assert.equal(await page.locator('#settingsSheet #conditionPanel').count(), 1);
    await setPlanMode(page, 'fixed');
    assert.equal(await page.locator('#mobileInlineConditions #conditionPanel').count(), 1);
    assert.equal(await page.locator('#inlineCrTarget').inputValue(), '80');
    assert.equal(await page.locator('#inlinePieTarget').inputValue(), '30');
  });

  await t.test('mobile fighter sheet uses the visual picker and hides base stats', async t => {
    const page = await workspace(t, 390);
    await setPlanMode(page, 'custom');
    await page.locator('#openFighter').click();
    await page.waitForFunction(() => document.querySelector('#fighterSheet')?.open);
    assert.equal(await page.locator('#mobileFighterPicker').isVisible(), true);
    assert.equal(await page.locator('#fighterSheet #sharedCharacter .row').isVisible(), false);
    assert.equal(await page.locator('#fighterSheet #fighterStats').count(), 0);
    assert.equal(await page.locator('#treeChk').isVisible(), false);
    assert.equal(await page.locator('#mpCharStrip .mp-char').count(), 18);

    const original = await page.locator('#varSel').inputValue();
    const target = page.locator('#mpCharStrip .mp-char').nth(3);
    const ch = await target.getAttribute('data-ch');
    await target.click();
    await page.waitForFunction(expected => document.querySelector('#mpCharStrip [aria-pressed="true"]')?.dataset.ch === expected, ch);
    assert.ok(await page.locator('#mpVariantGrid .mp-card').count() > 0);

    const card = page.locator('#mpVariantGrid .mp-card').first();
    const id = await card.getAttribute('data-id');
    await card.click();
    assert.equal(await page.locator('#varSel').inputValue(), original, 'browsing changes only the picker draft');
    assert.equal(await page.locator('#mpVariantGrid .mp-card[aria-selected="true"]').getAttribute('data-id'), id);

    await page.locator('#varSearch').fill('生物危害');
    await page.waitForFunction(() => document.querySelectorAll('#mpVariantGrid .mp-card').length === 1);
    assert.equal(await page.locator('#varHits').isVisible(), false);
    assert.equal(await page.locator('#mpCurrent').isVisible(), false);
    assert.match(await page.locator('#mpVariantGrid .mp-card').first().innerText(), /生物危害/);
  });

  await t.test('closing the sheet after rotating remounts controls in desktop columns', async t => {
    const page = await workspace(t, 390);
    await setPlanMode(page, 'custom');
    await page.locator('#openFighter').click();
    await page.locator('#varSearch').focus();
    await page.setViewportSize({width:1280,height:860});
    await page.waitForFunction(() => window.innerWidth===1280);
    await page.locator('#fighterSheet button[type="submit"]').click();
    await page.waitForFunction(() => !document.querySelector('#fighterSheet').open
      && document.querySelector('#characterDock + #sharedCharacter'));
    assert.equal(await page.locator('#characterDock + #sharedCharacter').count(), 1);
    assert.equal(await page.locator('body').evaluate(el => el.classList.contains('mobile-screen')), false);
  });

  await t.test('startup loads split guide core without combos or the full card renderer', async t => {
    const requests = [];
    const page = await workspace(t, 1280, null, url => requests.push(url));
    await page.waitForTimeout(800);
    assert.ok(requests.some(url => url.includes('guides-core.json')));
    assert.ok(!requests.some(url => url.includes('/data/guides.json')));
    assert.ok(!requests.some(url => url.includes('guides-combos.json')));
    assert.ok(!requests.some(url => url.includes('/src/card.js')));
    assert.ok(!requests.some(url => url.includes('variant-easter-eggs.json')));
  });

  await t.test('Moves stays deep-linkable without a floating menu item or a retired combo editor', async t => {
    const requests = [];
    const page = await workspace(t,390,null,url=>requests.push(url));
    const original = await page.locator('#varSel').inputValue();
    assert.equal(await page.locator('#siteNav [data-page="guide"]:visible').count(),0);
    await page.goto(new URL('index.html?view=moves',page.url()).href);
    await page.locator('#moveCatalogList [data-move-id]').first().waitFor();
    assert.equal(await page.locator('#movesCatalog').isVisible(),true);
    assert.equal(new URL(page.url()).searchParams.get('view'),'moves');
    assert.equal(await page.locator('#comboEditor,#comboNew,#comboList').count(),0);
    assert.ok(!requests.some(url=>/guides-combos\.json|\/data\/guides\.json/.test(url)));
    await page.locator('#moveCatalogCharacter').selectOption('an');
    await page.locator('#moveCatalogList [data-move-id^="an_"]').first().waitFor();
    await page.locator('#optimizerTab').click();
    assert.equal(await page.locator('#varSel').inputValue(),original);
  });

  await t.test('badge frames use preloaded thumbnails instead of full-size card assets', async t => {
    const requested = [];
    const page = await workspace(t, 1280, null, url => requested.push(url));
    const preloads = await page.locator('link[rel="preload"][as="image"]').evaluateAll(links =>
      links.map(link => new URL(link.href).pathname));
    assert.equal(preloads.length, 5);
    assert.ok(preloads.every(path => path.includes('/data/art/card/badge/')));
    await page.waitForFunction(() => [...document.querySelectorAll('#movesBox .mv-frame-canvas')]
      .some(canvas => canvas.dataset.frameReady === 'true'), { timeout: 15_000 });
    const badgeRequests = new Set(requested.filter(url => url.includes('/data/art/card/badge/')));
    assert.equal(badgeRequests.size, 5);
    assert.ok(!requested.some(url => /\/data\/art\/card\/(BB1|BB2|BB3|SM|Assist)\.webp/.test(url)),
      'homepage should not fetch full-size frame assets before export');
    const timing = await page.evaluate(() => {
      const resources = performance.getEntriesByType('resource');
      const badgeEntries = resources.filter(entry => entry.name.includes('/data/art/card/badge/'));
      const app = resources.find(entry => entry.name.includes('/src/app.js'))?.startTime;
      return {
        badgeMin: Math.min(...badgeEntries.map(entry => entry.startTime)),
        badgeBytes: badgeEntries.reduce((sum, entry) => sum + (entry.transferSize || entry.decodedBodySize || 0), 0),
        app,
      };
    });
    assert.ok(Number.isFinite(timing.app), 'app.js timing should be recorded');
    assert.ok(timing.badgeMin < timing.app, 'badge preloads should start before app.js executes');
    assert.ok(timing.badgeBytes < 40 * 1024, 'badge thumbnails should stay under 40KB total');
  });

  await t.test('exporting a result lazy-loads the full card renderer', async t => {
    const page = await workspace(t);
    await page.locator('#calcBtn').click();
    await page.waitForFunction(() => document.querySelectorAll('#planBox .chip').length > 0, { timeout: 60_000 });
    await page.evaluate(recordCollectorInk, CARD_W);
    const cardResponse = page.waitForResponse(response => response.url().includes('/src/card.js'), { timeout: 10_000 });
    const easterResponse = page.waitForResponse(response => response.url().includes('variant-easter-eggs.json'), { timeout: 10_000 });
    await page.locator('#exportPng').click();
    await cardResponse;
    const catalog = await (await easterResponse).json();
    await page.waitForSelector('#exportDialog[open]');
    await page.waitForFunction(expected => window.collectorInk.some(mark => mark.value === expected), catalog.variants.unholy.caption.zh);
    await page.waitForFunction(() => document.querySelector('#exportPreviewNote').textContent === '缩略预览', { timeout: 15_000 });
    const preview = await page.evaluate(() => ({
      width: document.querySelector('#exportPreviewCanvas').width,
      height: document.querySelector('#exportPreviewCanvas').height,
    }));
    assert.deepEqual(preview, { width: 480, height: 640 });
    const ink = await page.evaluate(() => window.collectorInk.filter(mark => mark.width === 480));
    const variant = await page.evaluate(() => lastChart.variant);
    const character = ink.find(mark => mark.value === variant.chCN && mark.align === 'center');
    const title = ink.find(mark => mark.value === variant.cn && mark.align === 'center');
    assert.ok(character && title && character.bottom < title.top && character.x === title.x);
    assert.ok(!ink.some(mark => mark.value?.startsWith(variant.chCN + ' · ')), 'the character label has no element suffix');
    const level = ink.find(mark => mark.kind === 'level');
    assert.equal(level?.filename, 'DiamondLevel.png');
    assert.ok(level.y > title.bottom && level.center === title.x, 'use the original level frame below the title');
    assert.ok(!ink.some(mark => ['招式点数分布', '属性明细'].includes(mark.value)));
    const dividerBadge = ink.find(mark => mark.kind === 'totem' && mark.opacity >= .9
      && Math.abs(mark.center - CARD_W / 2) < 1 && Math.abs(mark.size - 26) < 1);
    assert.ok(dividerBadge);
    const shift = dividerBadge.y - GRID.skillDivider;
    const shelfStart = GRID.skillTop + shift, shelfEnd = shelfStart + GRID.skillRowHeight;
    const frames = ink.filter(mark => mark.kind === 'skill-frame' && mark.y >= shelfStart && mark.y < shelfEnd);
    assert.equal(new Set(frames.map(mark => mark.center)).size, 6, 'place all six frames in separate columns');
    const centers = frames.map(mark => mark.y);
    assert.ok(Math.max(...centers) - Math.min(...centers) < 1, 'the frame openings share a baseline');
    assert.ok(frames.every(mark => mark.top >= shelfStart + 97 && mark.bottom < shelfEnd));
    // 招式铭牌：六格各一块金框名牌，压在台座下沿、位于招式图与横轨之间。
    const columnWidth = (CARD_W - 2 * GRID.skillInset) / GRID.skillColumns;
    const plateMarks = ink.filter(mark => mark.value && mark.y > shelfStart + 232 && mark.y < shelfStart + 270);
    for (let i = 0; i < GRID.skillColumns; i++) {
      const center = GRID.skillInset + columnWidth * (i + .5);
      assert.ok(plateMarks.some(mark => Math.abs(mark.x - center) < 2), `column ${i + 1} carries a move name plate`);
    }
    assert.ok(plateMarks.every(mark => mark.y < shelfEnd - 5), 'the plates stay above the shelf rail');
    const totals = ink.filter(mark => ['攻击', '血量'].includes(mark.value) && mark.y >= GRID.detailTop + shift);
    assert.deepEqual([...new Set(totals.map(mark => mark.value))], ['攻击', '血量']);
    assert.equal(new Set(totals.map(mark => mark.y)).size, 1, 'attack and health share the ledger headline');
    const panel = await page.evaluate(() => cardModel.panelStats(lastChart.r, lastChart.c));
    const format = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });
    panel.headline.forEach(({ base, value }, column) => {
      const amounts = ink.filter(mark => mark.y === totals[0].y && mark.align === 'right'
        && (mark.x < CARD_W / 2) === (column === 0));
      const delta = value - base;
      const baseInk = amounts.find(mark => mark.value === format.format(base)
        && mark.ink === (delta ? '#eff2fa' : '#6c778e'));
      assert.ok(baseInk, 'the base total is printed');
      if (delta) {
        const bonusInk = amounts.find(mark => mark.value === (delta < 0 ? '-' : '+') + format.format(Math.abs(delta))
          && mark.ink === '#7df268');
        assert.ok(baseInk.x < bonusInk.x - bonusInk.drawnWidth,
          'a real equipment bonus follows the base in green');
      } else {
        assert.ok(!amounts.some(mark => /^[+-]0$/.test(mark.value)),
          'an unchanged total must not print a highlighted +0');
      }
    });
    const flatHeadline = ink.filter(mark => mark.y === totals[0].y);
    assert.equal(flatHeadline.find(mark => mark.value === '攻击').ink, '#c1cddd');
    assert.equal(flatHeadline.find(mark => mark.value === '血量').ink, '#59647b',
      'an unchanged total dims its label too');
    assert.ok(panel.headline.some(({ base, value }) => value !== base)
      && panel.headline.some(({ base, value }) => value === base),
      'the default build covers both a real bonus and an unchanged total');
    const crit = panel.rows.flat().find(stat => stat.label === '暴击率');
    assert.ok(crit.overflow > 0, 'the default build has critical-rate overflow');
    const critY = ink.find(mark => mark.value === '暴击率' && mark.y > totals[0].y).y;
    const critAmounts = ink.filter(mark => mark.y === critY && mark.x < CARD_W / 2 && mark.align === 'right');
    const totalText = '+' + format.format(crit.value + crit.overflow) + '%';
    const overText = '+' + format.format(crit.overflow) + '%';
    assert.ok(critAmounts.some(mark => mark.value === totalText && mark.ink === '#7df268'),
      'over-cap stats print one total instead of splitting the overflow');
    assert.ok(!critAmounts.some(mark => mark.value === overText), 'no separate overflow chip in the ledger');
    assert.ok(ink.some(mark => mark.y < shelfStart && mark.value === '100%' && mark.ink === '#eff2fa'));
    assert.ok(ink.some(mark => mark.y < shelfStart && mark.value === overText && mark.ink === '#ff7584'),
      'the HUD keeps the split overflow and paints it red');
    const expectedRows = [
      ['穿透', '防御'], ['准度', '抗性'], ['元素增益值', '元素减益值'], ['换人冷却时间', '特别招式冷却时间'],
      ['格挡效率+', '充条率'], ['暴击率', '暴击抗性'], ['暴击伤害', null],
    ];
    const labels = new Set(expectedRows.flat());
    const ledgerRows = new Map();
    for (const mark of ink) {
      if (mark.y <= totals[0].y || !labels.has(mark.value)) continue;
      if (!ledgerRows.has(mark.y)) ledgerRows.set(mark.y, [null, null]);
      ledgerRows.get(mark.y)[mark.x < CARD_W / 2 ? 0 : 1] = mark.value;
    }
    assert.deepEqual([...ledgerRows.values()], expectedRows, 'all attributes use the original row and column positions');
    const rowLabelInk = label => ink.find(mark => mark.value === label && mark.y > totals[0].y)?.ink;
    for (const label of ['准度', '抗性', '格挡效率+', '充条率', '暴击抗性']) {
      assert.equal(rowLabelInk(label), '#59647b', `${label} has no change, so it is dimmed`);
    }
    for (const label of ['穿透', '暴击率', '暴击伤害']) {
      assert.equal(rowLabelInk(label), '#eff2fa', `${label} carries a real gain, so it stays bright`);
    }
    const summary = await page.locator('#exportGroups').textContent();
    assert.equal(summary, '搭配 1');
    assert.doesNotMatch(summary, /5 \/ 5 技能|BB3/);
    assert.match(await page.locator('#exportQualityDesc').textContent(), /8 MB/);
    assert.deepEqual(await page.locator('#exportQualitySeg button').allTextContents(), ['轻量 JPG', 'FHD 2K', 'QHD 4K', 'UHD 8K']);
    assert.equal(await page.locator('#exportCopy').textContent(), '复制 JPG');
    await page.locator('#exportQualitySeg button[data-q="qhd"]').click();
    assert.match(await page.locator('#exportQualityDesc').textContent(), /2880×3840/);
    await page.locator('#exportQualitySeg button[data-q="uhd"]').click();
    assert.match(await page.locator('#exportQualityDesc').textContent(), /5760×7680/);
    await page.locator('#exportQualitySeg button[data-q="fhd"]').click();
    assert.match(await page.locator('#exportQualityDesc').textContent(), /8 MB/);
    assert.equal(await page.locator('#exportClarity').count(), 0, 'clarity option should be removed');
  });

  // Watch actual canvas output rather than only checking the data model. Canvas
  // positions are in design units regardless of preview / exported pixel density.
  const collectorCatalog = require('../data/variant-easter-eggs.json').variants;
  const collectorImprints = require('../data/variant-imprints.json');
  const sourceLine = (id, lang = 'zh') => {
    const work = collectorImprints.works[id], name = collectorCatalog[id].characterCredit;
    const workTitle = work?.[lang] || work?.en;
    const body = [workTitle ? `《${workTitle}》` : '', name?.[lang] || name?.en].filter(Boolean).join(' · ');
    const scope = collectorCatalog[id].creditScope;
    const prefix = lang==='zh' ? {name:'名称梗：',quote:'题词：',theme:'主题：'} : {name:'Name reference: ',quote:'Quote: ',theme:'Motif: '};
    return body && scope ? prefix[scope]+body : body;
  };

  function recordCollectorInk(cardW){
    const draw=CanvasRenderingContext2D.prototype.fillText;
    const stroke=CanvasRenderingContext2D.prototype.stroke;
    const fill=CanvasRenderingContext2D.prototype.fill;
    const fillRect=CanvasRenderingContext2D.prototype.fillRect;
    const drawImage=CanvasRenderingContext2D.prototype.drawImage;
    const radial=CanvasRenderingContext2D.prototype.createRadialGradient;
    const wells=new WeakMap();
    const bodyTops=new WeakMap();
    const levelSurfaces=new WeakSet();
    window.collectorInk=[];
    // Measure ink in card coordinates below the transparent portrait area.
    CanvasRenderingContext2D.prototype.fillRect=function(x,y,w,h){
      if (x===0 && y===0 && w===cardW && h>cardW) bodyTops.set(this.canvas,this.getTransform().f);
      return fillRect.call(this,x,y,w,h);
    };
    // The first radial gradient in a move sprite is the well inside its frame.
    CanvasRenderingContext2D.prototype.createRadialGradient=function(x0,y0,r0,x1,y1,r1){
      if (this.canvas.width===this.canvas.height && !wells.has(this.canvas)) {
        wells.set(this.canvas,new DOMPoint(x1,y1).matrixTransform(this.getTransform()));
      }
      return radial.call(this,x0,y0,r0,x1,y1,r1);
    };
    CanvasRenderingContext2D.prototype.stroke=function(path){
      if (path instanceof Path2D) {
        const t=this.getTransform(), width=this.canvas.width, scale=width/cardW;
        window.collectorInk.push({kind:'glyph',width,
          center:(t.e+12*t.a)/scale, y:(t.f+12*t.d-(bodyTops.get(this.canvas)||0))/scale, size:24*t.a/scale});
      }
      return stroke.apply(this,arguments);
    };
    CanvasRenderingContext2D.prototype.fill=function(path){
      if (path instanceof Path2D) {
        const t=this.getTransform(), width=this.canvas.width, scale=width/cardW;
        window.collectorInk.push({kind:'svg',width,color:this.fillStyle,center:(t.e+12*t.a)/scale,
          y:(t.f+12*t.d-(bodyTops.get(this.canvas)||0))/scale,size:24*t.a/scale});
      }
      return fill.apply(this,arguments);
    };
    CanvasRenderingContext2D.prototype.drawImage=function(img,...args){
      const width=this.canvas.width;
      const [x,y,w,h]=args;
      if (img?.src?.includes('_MasteryIcon.png')) {
        const scale=width/cardW;
        const t=this.getTransform(), cx=x+w/2, cy=y+h/2;
        window.collectorInk.push({kind:'totem',width,
          center:(t.a*cx+t.c*cy+t.e)/scale, y:(t.b*cx+t.d*cy+t.f-(bodyTops.get(this.canvas)||0))/scale,
          size:w*Math.hypot(t.a,t.b)/scale, opacity:this.globalAlpha});
      }
      if (img?.src?.endsWith('/DiamondLevel.png')) levelSurfaces.add(this.canvas);
      if (levelSurfaces.has(img)) window.collectorInk.push({kind:'level',width,filename:'DiamondLevel.png',center:x+w/2,y:y+h/2});
      if (args.length===8 && wells.has(img)) {
        const [sx,sy,sw,sh,dx,dy,dw,dh]=args;
        const well=wells.get(img);
        window.collectorInk.push({kind:'skill-frame',width,center:dx+(well.x-sx)*dw/sw,y:dy+(well.y-sy)*dh/sh,
          top:dy,bottom:dy+dh});
      }
      return drawImage.call(this,img,...args);
    };
    CanvasRenderingContext2D.prototype.fillText=function(value,x,y,maxWidth){
      const m=this.measureText(value);
      window.collectorInk.push({value:String(value),width:this.canvas.width,x,y,maxWidth,align:this.textAlign,
        fontSize:Number(this.font.match(/([0-9.]+)px/)?.[1]),ink:this.fillStyle,baseline:this.textBaseline,
        top:y-m.actualBoundingBoxAscent,bottom:y+m.actualBoundingBoxDescent,
        drawnWidth:Math.min(m.width,maxWidth??Infinity)});
      return draw.apply(this,arguments);
    };
  }
  function assertCreditHierarchy(ink,{width,title,clue,credit,origin}){
    const marks=ink.filter(i=>i.width===width);
    const primary=marks.find(i=>i.value===clue), secondary=marks.find(i=>i.value===credit);
    assert.ok(primary && secondary,'both clue and character credit reach the '+width+'px canvas');
    assert.ok(secondary.fontSize < primary.fontSize && secondary.fontSize<=17);
    assert.notEqual(primary.ink,secondary.ink);
    const heading=marks.find(i=>i.value===title && i.y<primary.y);
    assert.ok(heading,'capture the printed variant name');
    assert.equal(secondary.x,heading.x,'source stays on the title centerline');
    assert.ok([heading,primary,secondary].every(i=>i.align==='center'));
    const opticalY=(primary.top+primary.bottom)/2;
    const glyph=marks.find(i=>i.kind==='svg'&&Math.abs(i.y-opticalY)<1&&i.size>22);
    assert.ok(glyph,'place full size signet on the same visual line as the clue');
    assert.ok(new Set(marks.filter(i=>i.kind==='svg' && Math.abs(i.y-opticalY)<1).map(i=>i.color)).size>=2,'render the object’s distinct fill colors');
    const halfGlyph=glyph.size/2;
    const groupLeft=glyph.center-halfGlyph, groupRight=primary.x+primary.drawnWidth/2;
    assert.ok(Math.abs((groupLeft+groupRight)/2-heading.x)<1,'center the icon and clue together as one line');
    assert.ok(primary.x-primary.drawnWidth/2>=glyph.center+halfGlyph+5,'clear spacing between signet and clue');
    assert.ok(marks.some(i=>i.kind==='totem'&&i.center===heading.x&&i.size>=300&&i.opacity<.15));
    assert.ok(marks.filter(i=>i.kind==='totem').length>10,'retain large and tiled mastery emblems');
    const totems=marks.filter(i=>i.kind==='totem');
    const heroTotem=totems.find(i=>i.size>=300&&i.center===heading.x);
    const bgTotems=totems.filter(i=>i.opacity<.15);
    assert.ok(bgTotems.every(i=>i===heroTotem||Math.hypot(i.center-heroTotem.center,i.y-heroTotem.y)>=heroTotem.size/2+i.size/2),'small mastery emblems must clear the hero emblem');
    const badge=totems.find(i=>{
      const rowOffset=(i.y-GRID.skillDivider)/GRID.hudRowHeight;
      return i.size>=24&&i.size<=30&&Math.abs(i.center-CARD_W/2)<1&&i.opacity>=.9
        && rowOffset>=-.001&&Math.abs(rowOffset-Math.round(rowOffset))<.001;
    });
    assert.ok(badge,'divider badge carries the character totem, not an element icon');
    assert.equal(secondary.baseline,'alphabetic');
    assert.equal(primary.baseline,'alphabetic');
    assert.ok(secondary.top>primary.bottom && secondary.bottom<=badge.y-badge.size/2-2,'keep the credit below the clue and clear of the divider totem');
    assert.ok(!marks.some(i=>i.y<=primary.y && origin.test(i.value||'')),'origin must not leak into the large text');
  }

  await t.test('Stand Out keeps its voice above a quiet source in the mobile preview and HD PNG', async t => {
    const page = await workspace(t, 390);
    const credit={zh:sourceLine('sOut'),en:sourceLine('sOut','en')};
    assert.match(credit.zh,/DIO/i);
    assert.match(credit.en,/DIO/i);
    await setPlanMode(page, 'custom');
    await page.locator('#openFighter').click();
    await page.locator('#mpCharStrip [data-ch="el"]').click();
    await page.locator('#mpVariantGrid [data-id="sOut"]').click();
    await page.locator('#fighterSheet button[type=submit]').click();
    await setPlanMode(page, 'fixed');
    await page.locator('#calcBtn').click();
    await page.waitForFunction(() => document.querySelectorAll('#planBox .chip').length > 0, {timeout:60_000});
    await page.evaluate(recordCollectorInk,CARD_W);
    await page.locator('#exportPng').click();
    await page.waitForSelector('#exportDialog[open]');
    await page.waitForFunction(v=>window.collectorInk.some(i=>i.value===v&&i.width===480),credit.zh,{timeout:15_000});
    const zh={title:'万众瞩目',clue:'砸！瓦鲁多！',credit:credit.zh,origin:/DIO|星尘斗士|JoJo/i};
    assertCreditHierarchy(await page.evaluate(()=>window.collectorInk),{width:480,...zh});
    if (process.env.SGM_EASTER_PREVIEW) {
      await page.waitForFunction(() => document.querySelector('#exportPreviewNote').textContent === '缩略预览', {timeout:15_000});
      const img = await page.locator('#exportPreviewCanvas').evaluate(c => c.toDataURL('image/png').split(',')[1]);
      await fs.writeFile(process.env.SGM_EASTER_PREVIEW, Buffer.from(img, 'base64'));
    }
    const downloadPromise = page.waitForEvent('download', {timeout:30_000});
    await page.locator('#exportGo').click();
    const download = await downloadPromise;
    const bytes = await fs.readFile(await download.path());
    assert.deepEqual(Array.from(bytes.subarray(0,8)), [137,80,78,71,13,10,26,10]);
    assert.equal(bytes.readUInt32BE(16),1440);
    assert.equal(bytes.readUInt32BE(20),1920);
    assert.ok(bytes.length < 8 * 1024 * 1024);
    assertCreditHierarchy(await page.evaluate(()=>window.collectorInk),{width:1440,...zh});
    if (await page.locator('#exportDialog[open]').count()) await page.keyboard.press('Escape');
    await page.setViewportSize({width:1280,height:860});
    await page.locator('.locale-select').first().selectOption('en');
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    await page.evaluate(()=>window.collectorInk.length=0);
    await page.locator('#exportPng').click();
    await page.waitForFunction(v=>window.collectorInk.some(i=>i.value===v&&i.width===480),credit.en,{timeout:15_000});
    assertCreditHierarchy(await page.evaluate(()=>window.collectorInk),{width:480,title:'Stand Out',clue:'ザ・ワールド！',credit:credit.en,origin:/DIO|JoJo/i});
  });

  await t.test('Raw Nerv credits its palette in small print only and keeps Shinji’s cue as the headline', async t => {
    const page=await workspace(t);
    const credit={zh:sourceLine('rNerv'),en:sourceLine('rNerv','en')};
    assert.match(credit.zh,/初号机/);
    await pickVariant(page, 'pw', 'rNerv');
    await page.locator('#calcBtn').click();
    await page.waitForFunction(() => document.querySelectorAll('#planBox .chip').length>0,{timeout:60_000});
    await page.evaluate(recordCollectorInk,CARD_W);
    await page.locator('#exportPng').click();
    await page.waitForFunction(v=>window.collectorInk.some(i=>i.value===v&&i.width===480),credit.zh,{timeout:15_000});
    await page.waitForFunction(() => document.querySelector('#exportPreviewNote').textContent==='缩略预览');
    const ink=await page.evaluate(()=>window.collectorInk);
    assert.ok(ink.some(i=>i.value==='铁音战士'));
    assertCreditHierarchy(ink,{width:480,title:'铁音战士',clue:'不能逃避，不能逃避，不能逃避！',credit:credit.zh,origin:/EVA|初号机|エヴァ|Evangelion/i});
    if(process.env.SGM_WINK_PREVIEW) {
      const data=await page.locator('#exportPreviewCanvas').evaluate(c=>c.toDataURL('image/png').split(',')[1]);
      await fs.writeFile(process.env.SGM_WINK_PREVIEW,Buffer.from(data,'base64'));
    }
    if(process.env.SGM_RAW_HD) {
      const downloading=page.waitForEvent('download',{timeout:30_000});
      await page.locator('#exportGo').click();
      const file=await downloading;
      await file.saveAs(process.env.SGM_RAW_HD);
    }
  });

  await t.test('Grave Danger pairs a pixel grass block with its clue and Minecraft attribution below', async t => {
    const page=await workspace(t);
    const {caption}=collectorCatalog.gDanger, credit={zh:sourceLine('gDanger')};
    await pickVariant(page, 'sq', 'gDanger');
    await page.locator('#calcBtn').click();
    await page.locator('#planBox .chip').first().waitFor();
    await page.evaluate(recordCollectorInk,CARD_W);
    await page.locator('#exportPng').click();
    await page.waitForFunction(v=>window.collectorInk.some(i=>i.value===v&&i.width===480),credit.zh,{timeout:15000});
    const ink=await page.evaluate(()=>window.collectorInk);
    assert.equal(credit.zh,'《我的世界》 · 僵尸、末影龙');
    assertCreditHierarchy(ink,{width:480,title:'还魂恶灵',clue:caption.zh,credit:credit.zh,
      origin:/Minecraft|我的世界|末影龙|僵尸/i});
    if(process.env.SGM_GRASS_PREVIEW) {
      await page.waitForFunction(()=>document.querySelector('#exportPreviewNote').textContent==='缩略预览');
      const data=await page.locator('#exportPreviewCanvas').evaluate(c=>c.toDataURL('image/png').split(',')[1]);
      await fs.writeFile(process.env.SGM_GRASS_PREVIEW,Buffer.from(data,'base64'));
    }
  });

  await t.test('all signets retain visible color and a bounded silhouette at preview and UHD scale', async t => {
    const page=await workspace(t);
    const vectors=Object.entries(collectorImprints.icons);
    assert.equal(vectors.length,Object.keys(collectorCatalog).length,'exercise the full variant SVG library');
    const bad=await page.evaluate(items=>{
      const canvas=document.createElement('canvas');
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const variantsAtUhd=new Map();
      return items.flatMap(([id,layers])=>[15,240].flatMap(size=>{
        const padding=8, width=size+2*padding;
        canvas.width=canvas.height=width;
        ctx.setTransform(size/24,0,0,size/24,padding,padding);
        ctx.lineJoin='round';ctx.lineCap='round';
        for (const {d,fill,stroke,sw} of layers) {
          const path=new Path2D(d);
          if (fill) {ctx.fillStyle=fill==='accent'?'#e4bd82':fill;ctx.fill(path);}
          if (stroke) {ctx.lineWidth=sw??1.4;ctx.strokeStyle=stroke==='accent'?'#e4bd82':stroke;ctx.stroke(path);}
        }
        const data=ctx.getImageData(0,0,width,width).data;
        const colors=new Set();let strong=0,over=0,hash=2166136261;
        for(let y=0,i=0;y<width;y++)for(let x=0;x<width;x++,i+=4){
          if(data[i+3]<60) continue;
          over=Math.max(over,padding-x,padding-y,x-(padding+size-1),y-(padding+size-1));
          if(data[i+3]>150) {
            strong++;
            colors.add((data[i]>>5<<6)|(data[i+1]>>5<<3)|(data[i+2]>>5));
          }
          hash=Math.imul(hash^((data[i]<<24)|(data[i+1]<<16)|(data[i+2]<<8)|data[i+3])^(x<<16)^y,16777619);
        }
        const prior=size===240?variantsAtUhd.get(hash):null;
        if(size===240)variantsAtUhd.set(hash,id);
        return strong<(size===15?16:2500)||over>(size===15?1:5)||colors.size<2||prior
          ? [{id,size,strong,over,colors:colors.size,duplicateOf:prior}] : [];
      }));
    },vectors);
    assert.deepEqual(bad,[]);
  });

  await t.test('all eight audited credits and the three requested examples reach exported cards', async t => {
    const page=await workspace(t);
    const catalog=require('../data/variant-easter-eggs.json').variants;
    const ids=['xMorph','bigSister','clock','aSent','pPride','wSwept','iFiber','goldG','dBrawl','rei','mMercury','fFly','dHeat'];
    await page.evaluate(() => {
      const original=CanvasRenderingContext2D.prototype.fillText;
      window.auditedInk=[];
      CanvasRenderingContext2D.prototype.fillText=function(value,x,y){
        if(this.canvas.width===480) window.auditedInk.push({value:String(value),y});
        return original.apply(this,arguments);
      };
    });
    for (const id of ids) {
      const row=catalog[id];
      await pickVariant(page, row.fighter, id);
      await page.locator('#calcBtn').click();
      await page.waitForFunction(key=>lastChart?.variant?.id===key && !document.querySelector('#exportPng').disabled,id,{timeout:60000});
      await page.evaluate(()=>{window.auditedInk.length=0;});
      await page.locator('#exportPng').click();
      // The source belongs on its own line above the divider; do not pin a specific baseline.
      await page.waitForFunction(([name,credit,creditY])=>window.auditedInk.some(i=>i.value===name&&i.y<creditY)
        && (credit ? window.auditedInk.some(i=>i.value===credit&&i.y===creditY)
          : !window.auditedInk.some(i=>i.y===creditY)),[row.name.zh,sourceLine(id),GRID.creditBase],{timeout:15000});
      assert.deepEqual(await page.evaluate(creditY=>[...new Set(window.auditedInk.filter(x=>x.y===creditY).map(x=>x.value))],GRID.creditBase),sourceLine(id)?[sourceLine(id)]:[]);
      if(process.env.SGM_AUDITED_CARD_DIR){
        await page.waitForFunction(()=>document.querySelector('#exportPreviewNote').textContent==='缩略预览');
        const img=await page.locator('#exportPreviewCanvas').evaluate(c=>c.toDataURL('image/png').split(',')[1]);
        await fs.writeFile(path.join(process.env.SGM_AUDITED_CARD_DIR,id+'.png'),Buffer.from(img,'base64'));
      }
      await page.keyboard.press('Escape');
      await page.locator('#exportDialog').waitFor({state:'hidden'});
    }
  });

  await t.test('language picker switches English, Spanish and Chinese on the live workspace', async t => {
    const page = await workspace(t);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement?.className), 'skip-link');
    await page.locator('.locale-select').first().selectOption('en');
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    assert.match(await page.locator('h1').textContent(), /SGM/);
    await page.waitForFunction(() => document.querySelector('#copyLink').textContent === 'Copy Config Link');
    assert.equal(await page.locator('#skipInputs').textContent(), 'Skip to build inputs');
    await page.locator('.locale-select').first().selectOption('es');
    await page.waitForFunction(() => document.documentElement.lang === 'es');
    assert.equal(await page.locator('h1').textContent(), 'Optimizador de builds de SGM');
    await page.waitForFunction(() => document.querySelector('#copyLink').textContent === 'Copiar enlace de configuración');
    assert.equal(await page.locator('#skipInputs').textContent(), 'Saltar a los puntos de la build');
    await page.locator('.locale-select').first().selectOption('zh');
    await page.waitForFunction(() => document.documentElement.lang === 'zh-CN');
    await page.waitForFunction(() => document.querySelector('#copyLink').textContent === '复制配置链接');
    assert.equal(await page.locator('#skipInputs').textContent(), '跳到配点输入');
  });

  await t.test('codex pages localize to Spanish and allow switching to English and Chinese', async t => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
    t.after(() => context.close());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const base = 'http://127.0.0.1:' + server.address().port;

    await page.goto(base + '/modifiers.html?lang=es', { waitUntil: 'networkidle' });
    await page.waitForSelector('#board article');
    assert.equal(await page.locator('#pageTitle').textContent(), 'Códice de estados');
    assert.equal(await page.locator('#board article').count(), 39);
    assert.match(await page.locator('#board article').nth(17).textContent(), /ROMPEARMADURA/);
    assert.equal(await page.locator('#langLabel').textContent(), 'ES');
    await page.locator('.locale-select').first().selectOption('zh');
    await page.waitForFunction(() => document.documentElement.lang === 'zh-CN');
    assert.equal(await page.locator('#pageTitle').textContent(), '状态图鉴');
    await page.locator('.locale-select').first().selectOption('en');
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    assert.equal(await page.locator('#pageTitle').textContent(), 'Modifier Codex');
    await page.locator('.locale-select').first().selectOption('es');
    await page.waitForFunction(() => document.documentElement.lang === 'es');
    assert.equal(await page.locator('#pageTitle').textContent(), 'Códice de estados');

    await page.goto(base + '/raid.html?lang=es', { waitUntil: 'networkidle' });
    await page.waitForURL(url => url.pathname.endsWith('/gallery.html'));
    assert.equal(new URL(page.url()).searchParams.get('tab'), 'raid');
    assert.equal(new URL(page.url()).searchParams.get('lang'), 'es');
    await page.waitForSelector('#codexPaneBosses .boss');
    assert.equal(await page.locator('#pageTitle').textContent(), 'Códice de jefes de raid');
    assert.equal(await page.locator('#codexPaneBosses .boss').count(), 3);
    assert.equal(await page.locator('#codexPaneBosses .boss-name').first().textContent(), 'Gatita Crítica');
    assert.match(await page.locator('#codexPaneBosses .boss').first().locator('.abilities').textContent(), /GOLPES CRÍTICOS/);
    assert.equal(await page.locator('#codexTabBosses').getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('#codexPaneFighters').isHidden(), true);
    assert.equal(await page.locator('#siteNav a[data-page="modifiers"]').getAttribute('href'), base + '/modifiers.html?lang=es');

    await page.locator('#codexTabFighters').click();
    assert.equal(await page.locator('#pageTitle').textContent(), 'Luchadores y jefes');
    assert.equal(new URL(page.url()).searchParams.get('tab'), null);
    await page.locator('#cardGrid .fighter-tile').first().waitFor();

    assert.deepEqual(errors, []);
  });

  await t.test('status guide does not reserve the browser top safe area twice', async t => {
    const context = await browser.newContext({
      viewport:{width:360,height:650}, isMobile:true, hasTouch:true, serviceWorkers:'block'
    });
    t.after(() => context.close());
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {insets:{top:44}});
    await page.goto('http://127.0.0.1:' + server.address().port + '/modifiers.html?lang=zh');
    await page.locator('#fx-armor').waitFor();
    const state = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.paddingTop = 'env(safe-area-inset-top)';
      document.body.append(probe);
      return {
        safe:getComputedStyle(probe).paddingTop,
        browser:matchMedia('(display-mode: browser)').matches,
        header:Math.round(document.querySelector('.compact-head').getBoundingClientRect().top),
      };
    });
    assert.deepEqual(state,{safe:'44px',browser:true,header:10});
  });

  await t.test('phone codices keep controls reachable and retain search, details and boss selection', async t => {
    const base = 'http://127.0.0.1:' + server.address().port;
    const context = await browser.newContext({
      viewport:{width:390,height:760}, isMobile:true, hasTouch:true,
      serviceWorkers:'block', reducedMotion:'reduce'
    });
    t.after(() => context.close());
    const page = await context.newPage();
    const assertFits = async (first, controls, scrollerSelector = '.content-scroll') => {
      await page.locator(first).first().waitFor();
      const metrics = await page.evaluate(({first,controls,scrollerSelector}) => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        const header = rect('.compact-head');
        const scroller = document.querySelector(scrollerSelector);
        const nav = rect('#siteNav');
        const box = scroller ? scroller.getBoundingClientRect() : null;
        return {
          overflow:document.documentElement.scrollWidth > innerWidth + 1,
          top:header.top,
          room:box ? box.height : innerHeight - header.height,
          navOverlap:box ? box.bottom - nav.top : 0,
          firstTop:rect(first).top, minControl:Math.min(...Array.from(
            document.querySelectorAll(controls), el => el.getBoundingClientRect().height)),
        };
      }, {first,controls,scrollerSelector});
      assert.equal(metrics.overflow,false);
      assert.ok(metrics.top <= 20, 'excess top gap: ' + JSON.stringify(metrics));
      assert.ok(metrics.room >= 220 && metrics.navOverlap <= 1, 'reading area must not hide behind navigation');
      assert.ok(metrics.firstTop < 315, 'results should start on the first screen');
      assert.ok(metrics.minControl >= 43, 'touch controls need a 44px target');
    };
    for (const width of [320,390]) {
      await page.setViewportSize({width,height:760});
      await page.goto(base + '/modifiers.html?lang=zh');
      await assertFits('#fx-armor','#typeSeg button, #q');
      assert.equal(await page.locator('#board article').count(),39);
      await page.locator('#fx-armor .fx-more summary').click();
      assert.notEqual(await page.locator('#fx-armor .fx-more').getAttribute('open'),null);
      await page.locator('#q').fill('护甲');
      assert.ok(await page.locator('#board article').count() < 39);
      await page.locator('#q').press('Escape');
      assert.equal(await page.locator('#board article').count(),39);
      await page.locator('#onlyStack').check();
      assert.equal(await page.locator('#board article').count(),16);

      await page.goto(base + '/gallery.html?lang=zh&tab=raid');
      await assertFits('#codexPaneBosses .boss.current-boss','.jump-btn');
      assert.equal(await page.locator('#codexPaneBosses .boss:visible').count(),1);
      assert.match(await page.locator('#codexPaneBosses .boss:visible .boss-name').textContent(),/暴击喵/);
      const third = page.locator('#codexPaneBosses .jump-btn').nth(2);
      await third.click();
      assert.equal(await third.getAttribute('aria-pressed'),'true');
      assert.equal(await page.locator('#codexPaneBosses .boss:visible').count(),1);
      assert.equal(await page.locator('#codexPaneBosses .boss:visible .abilities li').count(),5);
      assert.equal(await page.locator('#codexPaneBosses .boss.current-boss').getAttribute('id'),'boss-goku');
    }
  });

  await t.test('optimizer, Moves and both codices fit narrow phones and wide desktop without horizontal scrolling', async t => {
    const base = 'http://127.0.0.1:' + server.address().port;
    const page = await workspace(t,320);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const surfaces=[
      ['index.html','#movesBox .mv','optimizer'],
      ['es.html?view=guide','#moveCatalogList [data-move-id]','moves'],
      ['modifiers.html?lang=de','#board article','modifiers'],
      ['gallery.html?lang=de&tab=raid','#codexPaneBosses .boss','raid']
    ];
    for (const width of [320,1440]) {
      await page.setViewportSize({width,height:880});
      for (const [url,visible,name] of surfaces) {
        await page.goto(base+'/'+url);
        await page.locator(visible).first().waitFor();
        assert.equal(await page.locator('#siteNav [data-page="guide"]:visible').count(),0,'Moves entry is removed from the site nav on '+name);
        if (name==='moves') {
          assert.equal(new URL(page.url()).searchParams.get('lang'),'es');
          assert.equal(new URL(page.url()).searchParams.get('view'),'moves');
        }
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),name+' overflows at '+width+'px');
        if (process.env.SGM_NIGHT_SCREEN_DIR) {
          await page.screenshot({path:path.join(process.env.SGM_NIGHT_SCREEN_DIR,name+'-'+width+'.png')});
        }
      }
    }
    assert.deepEqual(errors,[]);
  });

  await t.test('all six new languages retain locale across optimizer, Moves and both codices', async t => {
    const base = 'http://127.0.0.1:' + server.address().port;
    const locales = ['ja', 'ko', 'fr', 'de', 'ru', 'pt-br'];
    const zh=await workspace(t,390);
    // 手机端已移除均分/清空按钮；空点数场景通过保留的桌面清空点数命令建立。
    await zh.evaluate(() => document.querySelector('#clearPointInputs').click());
    await zh.locator('#calcBtn').click();
    await zh.locator('#planBox .chip').first().waitFor();
    const chineseAtk=await zh.locator('#dmgAtk').textContent();
    // Explicit clearing re-enables a free 14/19 budget.
    assert.match(chineseAtk,/^\d{1,3}(,\d{3})*$/);
    assert.ok(await zh.locator('#scoreTile').isHidden());
    assert.doesNotMatch(await zh.locator('#out').innerText(),/期望伤害/);
    const witness=p=>p.evaluate(()=>{const r=lastChart.r;return [r.feasible,!!r.overflowFallback,r.crPct,r.piercePct];});
    const chineseWitness=await witness(zh);
    assert.deepEqual(chineseWitness,[true,false,100,50]);
    assert.deepEqual(await zh.evaluate(()=>lastChart.r.plan.map(row=>row.reduce((n,[,p])=>n+p,0))),[14,14,14,14,14]);
    assert.equal(await zh.evaluate(()=>lastChart.r.guest.arr.reduce((n,[,p])=>n+p,0)),19);

    for (const id of locales.filter(id => !process.env.SGM_TEST_LANGUAGE || process.env.SGM_TEST_LANGUAGE === id)) await t.test(id, async t => {
      const pack = JSON.parse(await fs.readFile(path.join(ROOT, 'data', 'locales', id+'.json'),'utf8'));
      const page = await workspace(t, 390);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.locator('.locale-select').first().selectOption(id);
      await page.waitForFunction(lang => window.SGM_I18N.lang === lang, id);
      assert.equal(await page.locator('h1').innerText(), pack.ui['SGM 招式配点优化器']);
      assert.equal(await page.locator('html').getAttribute('lang'),id === 'pt-br' ? 'pt-BR' : id);
      assert.equal(await page.locator('.locale-select').first().locator('option').count(), 9);
      assert.equal(await page.locator('.locale-select').first().locator('option[value="zh"]').textContent(), '简体中文');
      assert.equal(await page.locator('#varSel option[value="unholy"]').getAttribute('label'),pack.game.variants.unholy);
      await page.evaluate(() => document.querySelector('#clearPointInputs').click());
      await page.locator('#calcBtn').click();
      await page.waitForFunction(() => document.querySelectorAll('#planBox .chip').length > 0,null,{timeout:30_000});
      assert.equal(await page.locator('#dmgAtk').textContent(),chineseAtk);
      assert.ok(await page.locator('#scoreTile').isHidden());
      assert.deepEqual(await witness(page),chineseWitness,'chosen language must not change the verified full-target witness');
      await page.evaluate(() => {
        const original = CanvasRenderingContext2D.prototype.fillText;
        window.sgmCapturedCanvasText = [];
        CanvasRenderingContext2D.prototype.fillText = function(text,...args) {
          window.sgmCapturedCanvasText.push(String(text));
          return original.call(this,text,...args);
        };
      });
      await page.waitForFunction(() => document.querySelector('#resultsSheet').open);
      await page.locator('#exportPng').click();
      await page.waitForSelector('#exportDialog[open]');
      await page.waitForFunction(() => (window.sgmCapturedCanvasText?.length || 0) > 20, null, {timeout:20_000});
      assert.ok((await page.evaluate(() => window.sgmCapturedCanvasText)).includes(pack.game.variants.unholy),
        'Canvas should draw the current variant in the selected language');
      const downloaded = page.waitForEvent('download',{timeout:30_000});
      await page.locator('#exportGo').click();
      const out=await downloaded;
      assert.ok(out.suggestedFilename().endsWith('.png'));
      assert.equal((await fs.readFile(await out.path())).subarray(0,8).toString('hex'),'89504e470d0a1a0a');
      await page.waitForFunction(() => !document.querySelector('#exportDialog').open);
      if (await page.locator('#resultsSheet').evaluate(el=>el.open)) await page.locator('#resultsSheet form button').click();
      await page.goto(base + '/index.html?view=guide&lang=' + id);
      await page.waitForFunction(lang => window.SGM_I18N?.lang === lang,id);
      await page.locator('#moveCatalogList [data-move-id]').first().waitFor();
      assert.equal(new URL(page.url()).searchParams.get('view'),'moves');
      assert.equal(new URL(page.url()).searchParams.get('lang'),id);
      assert.equal(await page.locator('#moveCatalogTitle').innerText(),pack.ui['招式']);
      const mod = await page.locator('#modifiersTab').getAttribute('href');
      assert.equal(new URL(mod).searchParams.get('lang'), id);
      await page.goto(mod);
      await page.waitForFunction(name => document.querySelector('#fx-armor .fx-zh')?.textContent === name,pack.modifiers.armor.name);
      assert.equal(await page.locator('#board article').count(),39);
      assert.equal(await page.locator('#pageTitle').textContent(),pack.ui['状态图鉴']);
      const gallery = await page.locator('#galleryTab').getAttribute('href');
      assert.equal(new URL(gallery).searchParams.get('lang'), id);
      await page.goto(gallery);
      await page.locator('#codexTabBosses').click();
      await page.waitForFunction(name=>document.querySelector('#codexPaneBosses .boss-name')?.textContent===name,pack.raidBosses.crittyKitty.name);
      assert.equal(await page.locator('#codexPaneBosses .boss').count(),3);
      assert.equal(await page.locator('#pageTitle').textContent(),pack.raidUI.pageTitle);
      assert.equal(new URL(page.url()).searchParams.get('tab'),'raid');
      await page.locator('#codexTabFighters').click();
      await page.waitForFunction(title=>document.querySelector('#pageTitle')?.textContent===title,pack.ui['角色与首领图鉴']);
      assert.equal(await page.locator('#codexPaneFighters').isVisible(),true);
      assert.deepEqual(errors,[]);
    });
  });

  await t.test('verified game names are rendered by fighter and guest move ID, not by a shared icon', async t => {
    const page = await workspace(t);
    const choose = async lang => {
      await page.locator('.locale-select').first().selectOption(lang);
      await page.waitForFunction(value => window.SGM_I18N.lang === value,lang);
    };
    await choose('ko');
    await page.locator('#charSel').selectOption('fu', {force:true});
    await page.waitForFunction(() => document.querySelector('option[value="fu_drill_of_my_dreams"]')?.textContent === '꿈에 그렸던 드릴');
    assert.equal(await page.locator('option[value="fu_twice_shy"]').first().textContent(),'두 번째는 망설임');
    assert.equal(await page.locator('#move-g option[value="bdrain_gphantasm_a1"]').textContent(),'바람 · 블라스터 마스터 · 브레인스토밍');

    await choose('de');
    await page.locator('#charSel').selectOption('fi', {force:true});
    assert.equal(await page.locator('option[value="fi_blowout"]').first().textContent(),'Haaruption');
    assert.equal(await page.locator('option[value="fi_drill_tempered"]').first().textContent(),'Bin ganz Bohr');
    await choose('pt-br');
    assert.equal(await page.locator('#charSel option[value="bd"]').textContent(),'Dália Negra');
    await choose('ja');
    await page.locator('#charSel').selectOption('do', {force:true});
    assert.match(await page.locator('#varSel option[value="xMorph"]').textContent(),/^生命線維/);
    const guest = await page.evaluate(()=>window.SGM_I18N.guestTitle({id:'bdrain_gphantasm_a1'}));
    assert.equal(guest,'ブレインボルト');
  });

  await t.test('corrupt local save data shows a recovery notice instead of breaking boot', async t => {
    const page = await workspace(t, 1280, () => localStorage.setItem('sgm_saved_builds_v1', '{not json'));
    await page.waitForFunction(() => document.querySelector('.n-toast')?.textContent.includes('本地配装数据无法读取'));
    assert.equal(await page.locator('#move-m1 .cur').count(), 3);
  });

  await t.test('quota failure while saving a build is surfaced with a backup hint', async t => {
    const page = await workspace(t, 1280, () => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'sgm_saved_builds_v1') throw new DOMException('QuotaExceededError', 'QuotaExceededError');
        return original.call(this, key, value);
      };
    });
    await openDesktopSetup(page);
    page.on('dialog', dialog => dialog.accept('Quota test'));
    await page.locator('#presetSave').click();
    await page.locator('#presetStatus', {hasText:'保存失败'}).waitFor();
    assert.match(await page.locator('#status').textContent(), /保存失败/);
    assert.equal(await page.locator('#presetSel option').count(), 1);
  });
});

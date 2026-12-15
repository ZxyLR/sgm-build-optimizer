/* Optional Playwright integration: SGM_BROWSER_TEST=1 node --test test/holo-studio.browser.test.cjs */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');

const root = path.resolve(__dirname, '..');
const origin = 'http://127.0.0.1';

// Serve the checkout only. Each scenario gets an empty, disposable profile.
async function serve(route) {
  const url = new URL(route.request().url());
  const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
  if (url.origin !== origin || !file.startsWith(root + path.sep)) return route.abort();
  try {
    await route.fulfill({ path: file });
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await route.fulfill({ status: 404 });
  }
}

// Keep the UI contract independent of the picker implementation. Character
// and variant samples are the same IDs in every language (bd, unholy, sq).
const locales = {
  zh:      ['简体中文', '中文', 'zh-CN', '选择语言', '黑色大丽花', '嗜血名流', '丝魁莉'],
  en:      ['English', 'EN', 'en', 'Choose language', 'Black Dahlia', 'Unholy Host', 'Squigly'],
  es:      ['Español', 'ES', 'es', 'Elegir idioma', 'Black Dahlia', 'Huésped impía', 'Squigly'],
  'pt-br': ['Português (Brasil)', 'PT-BR', 'pt-BR', 'Escolher idioma', 'Dália Negra', 'Hóstia Profana', 'Squigly'],
  ja:      ['日本語', '日本語', 'ja', '言語を選択', 'ブラック・ダリア', 'アンモラル貴婦人', 'スクィグリー'],
  ko:      ['한국어', '한국어', 'ko', '언어 선택', '블랙 달리아', '와인 양조업자', '스퀴글리'],
  fr:      ['Français', 'FR', 'fr', 'Choisir la langue', 'Black Dahlia', 'Hôte impie', 'Squigly'],
  de:      ['Deutsch', 'DE', 'de', 'Sprache auswählen', 'Black Dahlia', 'Unheilige Herrin', 'Squigly'],
  ru:      ['Русский', 'RU', 'ru', 'Выберите язык', 'Черный Георгин', 'Носитель нечисти', 'Сквигли'],
};

async function assertLocale(page, id) {
  const [name, label, tag, prompt] = locales[id];
  const where = page.url();
  await page.waitForFunction(id => {
    const control = document.querySelector('header .locale-select');
    return control?.value === id && !control.closest('[aria-busy=true]');
  }, id);
  const select = page.locator('header .locale-select');
  assert.equal(await page.locator('html').getAttribute('lang'), tag, where);
  assert.equal(await page.locator('#langLabel').innerText(), label, where);
  assert.equal(await select.getAttribute('aria-label'), prompt, where);
  assert.equal(await select.locator('option:checked').textContent(), name, where);
  assert.ok((await select.getAttribute('title')).includes(name), where);
  assert.equal(await page.evaluate(() => localStorage.getItem('sgm_lang')), id, where);
  const links = await page.locator('#siteNav a').evaluateAll(nodes =>
    nodes.map(node => new URL(node.href).searchParams.get('lang')));
  assert.deepEqual(links, [id, id, id, id], where);
}

test('gallery language picker follows all nine locales through the mobile workspace', {
  skip: process.env.SGM_BROWSER_TEST !== '1',
}, async t => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined });
  t.after(() => browser.close());
  for (const id of Object.keys(locales)) await t.test(id, async t => {
    const [, , , , character, variant, squigly] = locales[id];
    const skills = require('../data/abilities/' + id + '.json');
    const boss = ['zh', 'en', 'es'].includes(id)
      ? require('../data/raid-bosses.json').bosses.find(b => b.id === 'crittyKitty').name[id]
      : require('../data/locales/' + id + '.json').raidBosses.crittyKitty.name;
    const context = await browser.newContext({
      viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
    });
    t.after(() => context.close());
    await context.route('**/*', serve);
    await context.addInitScript(() => localStorage.setItem('sgm_intro_seen_v1', '1'));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(12000);

    // Force a real change, including switching *back* to Chinese. The
    // transparent native control must sit on top of the visible abbreviation.
    await page.goto(origin + '/gallery.html?lang=' + (id === 'zh' ? 'en' : 'zh'));
    const picker = page.locator('header .locale-select');
    await picker.selectOption(id);
    await assertLocale(page, id);
    assert.equal(new URL(page.url()).searchParams.get('lang') || 'zh', id);
    const options = await picker.locator('option').evaluateAll(nodes =>
      nodes.map(o => [o.value, o.text, o.lang]));
    assert.equal(options.length, 9);
    assert.deepEqual(options.sort(), Object.entries(locales).map(([key, [name, , tag]]) => [key, name, tag]).sort());
    const usable = await picker.evaluate(control => {
      const face = document.querySelector('#langLabel').getBoundingClientRect();
      const rect = control.getBoundingClientRect();
      return rect.width >= 44 && rect.height >= 44 && face.width > 0 && face.height > 0 &&
        face.left >= rect.left && face.right <= rect.right && rect.right <= innerWidth &&
        document.elementFromPoint(face.x + face.width / 2, face.y + face.height / 2) === control;
    });
    assert.ok(usable, 'the displayed language must be legible and tappable at 320px');

    await page.locator('#codexTabBosses').tap();
    assert.equal(await page.locator('#boss-name-crittyKitty .primary').textContent(), boss);
    assert.equal(new URL(page.url()).searchParams.get('tab'), 'raid');
    await page.locator('#codexTabFighters').tap();
    await page.locator('#gallerySearch').fill('unholy');
    const tile = page.locator('.fighter-tile:only-child');
    assert.equal(await tile.locator('.tile-name').evaluate(el => el.firstChild.textContent.trim()), variant);
    assert.equal(await tile.locator('.tile-character').textContent(), character);
    const aria = await tile.getAttribute('aria-label');
    assert.ok(aria.includes(character) && aria.includes(variant), aria);
    await tile.tap();
    assert.equal(await page.locator('#stAbilityList [data-ability=SA] h4').textContent(), skills.sa.unholy[0]);
    const optimize = page.locator('#stBtnOptimize');
    assert.equal(new URL(await optimize.getAttribute('href')).searchParams.get('lang'), id);
    await optimize.tap();
    await assertLocale(page, id);
    assert.equal(await page.locator('#varSel').inputValue(), 'unholy');
    assert.equal(await page.locator('#mobileVariantName').textContent(), variant);

    await page.locator('#designerTab').tap();
    await assertLocale(page, id);
    assert.equal(await page.locator('#designerChar option[value=sq]').textContent(), squigly);
    await page.locator('#modifiersTab').tap();
    await assertLocale(page, id);
    assert.equal(await page.locator('#fx-armor .fx-zh').evaluate(h => h.firstChild.textContent.trim()), skills.statuses.armor);

    // No lang parameter: only the stored preference can restore the choice.
    await page.goto(origin + '/gallery.html');
    await assertLocale(page, id);
    assert.deepEqual(errors, []);
  });
});

test('gallery keeps the last working language on failure and respects a shared Chinese link', {
  skip: process.env.SGM_BROWSER_TEST !== '1',
}, async t => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block' });
  page.setDefaultTimeout(12000);
  await page.route('**/*', serve);
  await page.route(/\/data\/locales\/de\.json(?:\?|$)/, route => route.fulfill({ status: 503 }), { times: 1 });
  await page.goto(origin + '/gallery.html?lang=en&tab=raid');
  const picker = page.locator('header .locale-select');
  const notice = page.locator('header .locale-error[role=status]');
  await picker.selectOption('de');
  assert.equal(await notice.innerText(), 'Language data could not load. Try again.');
  await assertLocale(page, 'en');
  assert.equal(new URL(page.url()).searchParams.get('lang'), 'en');
  await picker.selectOption('de');
  await assertLocale(page, 'de');
  assert.equal(await notice.count(), 0);
  assert.equal(new URL(page.url()).searchParams.get('tab'), 'raid');
  assert.equal(await page.locator('#codexTabBosses').getAttribute('aria-selected'), 'true');
  await page.goto(origin + '/gallery.html?lang=zh');
  await assertLocale(page, 'zh');
});

async function assertBounded(page) {
  const issues = await page.locator(
    '#studioDialog, #stWorkspaceViews, .studio-body, .studio-stage, .studio-inspector, #stInspTabs, .insp-pane, .studio-export-options'
  ).evaluateAll(nodes => nodes.filter(node => {
    const r = node.getBoundingClientRect();
    return r.width && (r.left < -1 || r.right > innerWidth + 1 || node.scrollWidth > node.clientWidth + 1);
  }).map(node => [node.id || node.className, node.clientWidth, node.scrollWidth]));
  assert.deepEqual(issues, [], 'studio has horizontal overflow');
}

// Check before Playwright can scroll the target into view. In particular, a
// button can be inside the viewport but covered by the fixed navigation bar.
async function assertOnScreen(page, selector) {
  const problems = await page.locator(selector).evaluateAll(nodes => nodes.flatMap(node => {
    const { x, y, width, height, bottom } = node.getBoundingClientRect();
    const hit = dy => node.contains(document.elementFromPoint(x + width / 2, y + dy));
    return width && height && y >= -1 && bottom <= innerHeight + 1 && hit(2) && hit(height - 2)
      ? [] : [[node.id || node.dataset.studioView, y, bottom]];
  }));
  assert.deepEqual(problems, [], 'controls or preview clipped');
}

async function assertView(page, name, mobile) {
  const nav = page.locator('#stWorkspaceViews');
  assert.equal(await nav.locator('button').count(), 3);
  assert.equal(await nav.locator('[aria-pressed=true]').getAttribute('data-studio-view'), name);
  assert.equal(await page.locator('#studioDialog').getAttribute('data-studio-view'), name);
  assert.equal(await page.locator('#stWorkspacePreview').isVisible(), true, 'the card preview stays on screen');
  assert.equal(await page.locator('#stPaneBack').isVisible(), name === 'back');
  assert.equal(await page.locator('#stWorkspaceTools').isVisible(), name === 'tools');
  assert.equal(await page.locator('#stAbilities').isVisible(), name === 'preview');
  await assertOnScreen(page, '#stWorkspaceViews button');
  await assertBounded(page);
}

async function assertTab(page, name) {
  // The gallery's fighter/boss tabs are a separate widget behind the dialog.
  const inspector = page.locator('#stInspTabs');
  assert.equal(await inspector.getByRole('tab').count(), 2);
  const selected = inspector.getByRole('tab', { selected: true });
  assert.equal(await selected.getAttribute('data-tab'), name);
  const panel = page.locator('#stWorkspaceTools').getByRole('tabpanel');
  assert.equal(await selected.getAttribute('aria-controls'), await panel.getAttribute('id'));
  await assertBounded(page);
  return selected;
}

async function waitFace(page, back) {
  // Verify the rendered slab, not just the toggle state. Offscreen animation
  // is paused by the card, so the test must use the visible preview.
  await page.waitForFunction(back => {
    const card = document.querySelector('#studioRelight');
    const slab = card.shadowRoot.querySelector('[part=slab]');
    const z = new DOMMatrixReadOnly(getComputedStyle(slab).transform).m33;
    return back ? z < -0.6 : z > 0.6;
  }, back);
}

async function assertTransparentFront(page) {
  const result = await page.locator('#studioRelight').evaluate(async card => {
    async function readPng(src) {
      const img = new Image();
      img.src = src;
      await img.decode();
      const cn = document.createElement('canvas');
      cn.width = img.width; cn.height = img.height;
      const ctx = cn.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);
      return [ctx.getImageData(0, 0, cn.width, cn.height).data, cn.width, cn.height];
    }
    function summarize([rgba, w, h], textureSheet = false) {
      let clear = 0, partial = 0, ink = 0, opaque = 0;
      for (let y = 0; y < (textureSheet ? h / 2 : h); y++) {
        for (let x = 0; x < (textureSheet ? w / 2 : w); x++) {
          const i = (y * w + x) * 4;
          const a = rgba[i + 3];
          if (!a) clear++;
          else if (a < 255) partial++;
          else {
            opaque++;
            if (Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) < 32) ink++;
          }
        }
      }
      return { clear, partial, opaque, ink, corner: rgba[3] };
    }
    const front = card.shadowRoot.querySelector('[part=front]');
    const first = await readPng(card.captureSnapshot());
    // Steep relief and active foil must not displace or fill the silhouette.
    card._render(0, 1.1, -.65);
    const tiltedURL = card.shadowRoot.querySelector('canvas').toDataURL('image/png');
    const [tilted] = await readPng(tiltedURL);
    const [base] = first;
    let alphaChanges = 0;
    for (let i = 3; i < base.length; i += 4) if (base[i] !== tilted[i]) alphaChanges++;
    const gbuffer = await readPng(card.getAttribute('src'));
    const [gb, gw, gh] = gbuffer;
    const mapCornerAlphas = [gw / 2, gw * gh / 2, gw * gh / 2 + gw / 2].map(i => gb[4 * i + 3]);
    return {
      alphaChanges, mapCornerAlphas,
      lit: summarize(first), flat: summarize(await readPng(card.getAttribute('front-src'))),
      sheet: summarize(gbuffer, true),
      frontBg: getComputedStyle(front).backgroundColor,
      trim: getComputedStyle(front.querySelector('.material-edge')).display,
    };
  });
  assert.equal(result.alphaChanges, 0, 'tilt changed the die-cut coverage');
  assert.deepEqual(result.mapCornerAlphas, [255, 255, 255], 'depth, normals and masks must stay opaque');
  assert.equal(result.frontBg, 'rgba(0, 0, 0, 0)');
  assert.equal(result.trim, 'none');
  for (const [name, { clear, partial, opaque, ink, corner }] of Object.entries({
    lit: result.lit, flat: result.flat, sheet: result.sheet,
  })) {
    assert.equal(corner, 0, name + ': corner is not transparent');
    assert.ok(clear > 100 && partial > 100 && opaque > 1000, name + ': incorrect pixel coverage');
    assert.ok(ink > 10, name + ': opaque dark details were removed');
  }
}

async function assertRaisedPrint(page) {
  const result = await page.locator('#studioRelight').evaluate(card => {
    const gl = card._gl, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const pixels = new Uint8Array(w*h*4);
    // Star Shine has two isolated patches of white print on brown stock.
    // Measure their centres in card coordinates, independent of display size.
    function centre(x0, x1, y0, y1) {
      let sum = 0, count = 0;
      for (let y=Math.round(h*y0); y<h*y1; ++y) for (let x=Math.round(w*x0); x<w*x1; ++x) {
        const i = 4*((h-1-y)*w+x);
        if (Math.min(pixels[i],pixels[i+1],pixels[i+2]) > 235) { sum+=x; count++; }
      }
      return sum/count/w;
    }
    const read = tilt => {
      card._render(0,tilt,0);
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      return { score:centre(.267,.50,.084,.126), plate:centre(.24,.76,.699,.772) };
    };
    const left = read(-.66), right = read(.66);
    card._render(0,card._lastTiltX,card._lastTiltY);
    return {score:right.score-left.score, plate:right.plate-left.plate};
  });
  assert.ok(result.score > result.plate && result.plate > .01, JSON.stringify(result));
  assert.ok(result.score < .04, 'rigid print moved outside its fitting');
}

async function assertAlignedFaces(page, includeGpu = false) {
  const result = await page.locator('#studioRelight').evaluate(async (card, includeGpu) => {
    async function read(src) {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(image, 0, 0);
      return ctx.getImageData(0, 0, canvas.width, canvas.height);
    }
    const [front, back] = await Promise.all([read(card.getAttribute('front-src')), read(card.getAttribute('back-src'))]);
    const bounds = [front.width, front.height, back.width, back.height];
    const w = front.width, h = front.height;
    const gpu = includeGpu ? await read(card.captureSnapshot('image/png', undefined, { width: w, height: h })) : null;
    let mismatch = 0, asymmetric = 0, transparent = 0, visible = 0, gpuMaxDiff = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const direct = (y * w + x) * 4 + 3;
        const mirror = (y * w + w - 1 - x) * 4 + 3;
        const alpha = back.data[mirror];
        const source = front.data[direct];
        if (alpha !== source) mismatch++;
        if (gpu) gpuMaxDiff = Math.max(gpuMaxDiff, Math.abs(source - gpu.data[direct]));
        if (back.data[direct] !== source) asymmetric++;
        if (alpha === 0) transparent++;
        if (alpha === 255) visible++;
      }
    }
    const face = card.shadowRoot.querySelector('[part=back]');
    const cs = getComputedStyle(face);
    return { bounds, mismatch, asymmetric, transparent, visible, gpuMaxDiff,
      style: [cs.backgroundColor, cs.borderRadius, cs.maskImage] };
  }, includeGpu);
  assert.deepEqual(result.bounds, [720, 960, 720, 960]);
  assert.equal(result.mismatch, 0, 'back alpha differs from the horizontally mirrored front');
  assert.ok(result.asymmetric > 1000, 'the sample should distinguish mirrored from plain coverage');
  assert.ok(result.transparent > 1000 && result.visible > 1000, 'unexpected empty or opaque rectangle');
  assert.ok(result.gpuMaxDiff <= 1, 'GPU and flat export coverage disagree');
  assert.deepEqual(result.style, ['rgba(0, 0, 0, 0)', '0px', 'none'], 'the printed face is masked only once');
}

async function backBytes(page) {
  await page.waitForFunction(() => {
    const card = document.querySelector('#studioRelight');
    const img = card.shadowRoot.querySelector('.back-custom-img');
    return !document.querySelector('#stBtnSaveBack').disabled && !img.hidden &&
      img.complete && img.naturalWidth === 720 && img.naturalHeight === 960 &&
      img.currentSrc === card.getAttribute('back-src');
  });
  const url = await page.locator('#studioRelight').getAttribute('back-src');
  return Buffer.from(url.split(',')[1], 'base64');
}

// Browser input, not synthetic pointer events: only a native swipe can reveal
// whether the browser can claim vertical scrolling from the card.
async function swipeCard(page, dx, dy) {
  const card = page.locator('#studioRelight');
  const box = await card.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const session = await page.context().newCDPSession(page);
  const send = (type, t) => session.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ id: 1, x: x + dx * t, y: y + dy * t }],
  });
  try {
    await send('touchStart', 0);
    for (let i = 1; i <= 8; i++) await send('touchMove', i / 8);
    await send('touchEnd', 1);
  } finally {
    await session.detach();
  }
}

async function assertPhoneGestures(page) {
  // Add a scroll tail only for this gesture: the normal preview can fit in
  // one screen. Do not change the card's CSS or the scroller's touch rules.
  const body = page.locator('.studio-body');
  await body.evaluate(el => {
    const tail = document.createElement('div');
    tail.id = 'testScrollTail';
    tail.style.cssText = 'height:200px; flex:none';
    el.append(tail);
  });
  await swipeCard(page, 0, -88);
  await page.waitForFunction(() => document.querySelector('.studio-body').scrollTop > 24);
  const card = page.locator('#studioRelight');
  const pitch = await card.evaluate(el => el._orbit.basePitch);
  assert.ok(Math.abs(pitch) < 1, 'scroll rotated card by ' + pitch + '°');
  await body.evaluate(el => {
    el.querySelector('#testScrollTail').remove();
    el.scrollTop = 0;
  });

  await swipeCard(page, 44, 0);
  // Losing the canvas' implicit capture while switching to the host must
  // not stop the gesture after only the first 11px of travel.
  const yaw = await card.evaluate(el => el._orbit.baseYaw);
  assert.ok(yaw > 22 && yaw < 28, '44px swipe did not track to its end: ' + yaw + '°');
  await page.waitForFunction(() => {
    const el = document.querySelector('#studioRelight');
    return !el.classList.contains('dragging') && el._orbit.curYaw > 20;
  });
}

test('gallery abilities load on demand, retry and follow the selected fighter and levels', {
  skip: process.env.SGM_BROWSER_TEST !== '1',
}, async t => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined });
  t.after(() => browser.close());
  const context = await browser.newContext({
    viewport: {width:390,height:844}, hasTouch:true, isMobile:true, serviceWorkers:'block',
  });
  const requests = [];
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/data/abilities/')) {
      requests.push(path.basename(url.pathname));
      if (requests.filter(s => s === 'zh.json').length === 1 && url.pathname.endsWith('/zh.json')) {
        return route.fulfill({status:503});
      }
    }
    return serve(route);
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  await page.goto(origin + '/gallery.html?lang=zh');
  const search = page.locator('#gallerySearch');
  await search.fill('unholy');
  assert.deepEqual(requests, []);
  await page.locator('.fighter-tile:only-child').tap();
  const list = page.locator('#stAbilityList');
  await list.getByRole('button', {name:/重试/}).tap();
  const ability = type => list.locator('[data-ability=' + type + ']');
  await ability('SA').waitFor();
  assert.deepEqual(await list.locator('article').evaluateAll(nodes => nodes.map(a=>a.dataset.ability)), ['SA','MA','PA','CA']);
  assert.match(await ability('SA').innerText(), /邪道名门.*20 秒.*2%/s);
  assert.match(await ability('CA').innerText(), /神枪手/);
  await ability('SA').locator('select').selectOption('1');
  assert.match(await ability('SA').innerText(), /10 秒.*1%/s);
  const curse = ability('SA').locator('a').first();
  assert.equal(await curse.getAttribute('href'), 'modifiers.html?lang=zh#fx-curse');
  // The inline status opens the quick view; its explicit footer opens the full codex.
  await curse.tap();
  const peek = page.locator('#statusPeek[open]');
  await peek.waitFor();
  const fullCodex = peek.locator('#peekLink');
  assert.equal(await fullCodex.getAttribute('href'), 'modifiers.html?lang=zh#fx-curse');
  const [codex] = await Promise.all([context.waitForEvent('page'), fullCodex.tap()]);
  await codex.locator('#fx-curse').waitFor();
  await codex.close();
  await peek.locator('#peekClose').tap();
  for (const type of ['MA', 'PA']) {
    assert.equal(await ability(type).locator('details').evaluate(fold => fold.open), false, type + ' starts folded');
  }
  const expand = type => ability(type).locator('details').evaluate(fold => { fold.open = true; });
  await ability('MA').locator('select').selectOption('1');
  await expand('MA');
  assert.match(await ability('MA').innerText(), /20%/);
  assert.equal(await page.locator('#stSlMA').inputValue(), '1');
  await ability('PA').locator('select').selectOption('0');
  await expand('PA');
  assert.match(await ability('PA').innerText(), /未解锁.*10 秒/s);
  assert.equal(await page.locator('#stSlPA').inputValue(), '0');
  await page.locator('#stSlPA').evaluate(slider => {
    slider.value = 100;
    slider.dispatchEvent(new Event('input', {bubbles:true}));
  });
  assert.equal(await ability('PA').locator('select').inputValue(), '100');
  assert.match(await ability('PA').innerText(), /15 秒/);
  assert.equal(await page.locator('#stBtnOptimize').getAttribute('href'),origin+'/index.html?variant=unholy&lang=zh');
  await page.locator('#studioClose').tap();
  await search.fill('sShine');
  await page.locator('.fighter-tile:only-child').filter({hasText:'Star Shine'}).tap();
  await page.locator('#stWorkspaceViews [data-studio-view=preview]').tap();
  await assertOnScreen(page, '#stJumpCard');
  assert.match(await ability('SA').innerText(), /蝴蝶效应/);
  assert.equal(await ability('SA').locator('select').inputValue(),'3');
  await page.locator('#stJumpCard').tap();
  await assertOnScreen(page, '#stBtnFlip');
  assert.deepEqual(requests.sort(),['levels.json','zh.json','zh.json']);
});

test('OC custom card creator renders white-board stats, validates artwork and exports every face', {
  skip:process.env.SGM_BROWSER_TEST !== '1',
}, async t=>{
  const {chromium}=require('playwright');
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
  await context.route('**/*',serve);
  const page=await context.newPage();
  page.setDefaultTimeout(20000);
  const officialArt=[];
  page.on('request',request=>{
    if(/\/data\/art\/(?:cutouts|card-art|portraits)\//.test(request.url())) officialArt.push(request.url());
  });
  await page.goto(origin+'/designer.html?lang=zh');
  const ready=()=>page.locator('#stBtnSave3D:enabled').waitFor({state:'attached'});
  await ready();

  // The default OC card is blank: no official portrait is requested.
  assert.deepEqual(officialArt,[]);
  assert.equal(await page.locator('#designerChar').inputValue(),'sq');
  assert.equal(await page.locator('#ocVariantName').inputValue(),'自创变体');
  assert.equal(await page.locator('#ocBaseAtk').inputValue(),'664');
  assert.equal(await page.locator('#ocBaseHp').inputValue(),'3798');
  assert.match(await page.locator('#ocMaxReadout').innerText(),/满技能树 · 钻 60 级最终数值[\s\S]*MA 11 · PA 100/);

  const maxFor=(tier,atk,hp)=>page.evaluate(({tier,atk,hp})=>{
    const stats=SGM_NATIVE_CARD.computeFighterStats(
      {id:'',ch:'sq',tier,atk,hp,element:'light'},
      {targetTier:3,level:60,fullTree:true,marqueeLevel:11,prestigeLevel:100,isVariantDiamondBase:false},
    );
    return [stats.atk,stats.hp,stats.fsExact];
  },{tier,atk,hp});
  const diamond=await maxFor(3,664,3798);
  assert.equal(await page.locator('#ocMaxAtk').innerText(),diamond[0].toLocaleString('en-US'));
  assert.equal(await page.locator('#ocMaxHp').innerText(),diamond[1].toLocaleString('en-US'));
  assert.equal(await page.locator('#ocMaxFs').innerText(),diamond[2]);

  // Switching tier keeps untouched stats at the official midpoint.
  await page.locator('#stTierGrid [data-tier="1"]').click();
  await ready();
  assert.equal(await page.locator('#ocBaseAtk').inputValue(),'150');
  assert.equal(await page.locator('#ocBaseHp').inputValue(),'860');

  // A reference row always fills its midpoint and updates the max readout.
  await page.locator('#ocTierRefs [data-tier="0"]').click();
  await ready();
  assert.equal(await page.locator('#ocBaseAtk').inputValue(),'72');
  assert.equal(await page.locator('#ocBaseHp').inputValue(),'400');
  const bronze=await maxFor(0,72,400);
  assert.equal(await page.locator('#ocMaxAtk').innerText(),bronze[0].toLocaleString('en-US'));
  assert.equal(await page.locator('#ocMaxFs').innerText(),bronze[2]);

  // Manual edits survive a tier change and surface the non-blocking range hint.
  await page.locator('#ocBaseAtk').fill('9999');
  await page.locator('#stElemGrid [data-elem="water"]').click();
  await ready();
  assert.match(await page.locator('#ocRangeHint').innerText(),/超出官方铜卡 Lv\.1 参考区间/);

  // Icon selectors use the fixed tooltip and never a native title.
  assert.equal(await page.locator('#stTierGrid [data-tier="3"]').getAttribute('title'),null);
  assert.equal(await page.locator('#stTierGrid [data-tier="3"]').getAttribute('data-tip'),'钻卡');
  await page.locator('#stElemGrid [data-elem="light"]').hover();
  await page.locator('#iconTooltip:not([hidden])').waitFor();
  assert.equal(await page.locator('#iconTooltip').innerText(),'光属性');

  await page.locator('#ocVariantName').fill('Test Sun');
  const file=page.locator('#stDesignFile');
  await file.setInputFiles({name:'bad.png',mimeType:'image/png',buffer:Buffer.from('<svg/>')});
  await page.getByText(/无法读取，选择/).waitFor();
  await file.setInputFiles(path.join(root,'data/art/app-icon-192.png'));
  await page.locator('#stDesignPreview img[src^="data:image/png"]').waitFor();
  await ready();
  await page.locator('#stBtnSaveBack:enabled').waitFor({state:'attached'});
  assert.deepEqual(officialArt,[],'uploaded OC artwork must never fall back to official art');

  // Every export uses the OC filename prefix.
  const openMenu=async()=>{ await page.locator('#stExportSummary').click(); };
  const download=async(selector,name)=>{
    await openMenu();
    const [saved]=await Promise.all([page.waitForEvent('download'),page.locator(selector).click()]);
    assert.equal(saved.suggestedFilename(),name);
    return saved;
  };
  await download('#stBtnSave2D','sgm-oc-sq-2d.png');
  await download('#stBtnSaveGbuf','sgm-oc-sq-gbuf.png');
  await download('#stBtnSaveBack','sgm-oc-sq-back.png');
  await download('#stBtnSave3D','sgm-oc-sq-3d.png');

  await openMenu();
  const gif=page.locator('#stBtnSaveGif');
  await gif.click();
  await page.getByText(/取消 GIF/).click();
  assert.match(await gif.innerText(),/正面 GIF/);
  const [gifDownload]=await Promise.all([page.waitForEvent('download'),gif.click()]);
  assert.equal(gifDownload.suggestedFilename(),'sgm-oc-sq-front.gif');
  const bytes=await fs.readFile(await gifDownload.path());
  assert.equal(bytes.toString('ascii',0,6),'GIF89a');
  assert.deepEqual([bytes.readUInt16LE(6),bytes.readUInt16LE(8)],[360,480]);
  assert.equal(bytes.at(-1),0x3b);

  // No official variant slot is written; only the local OC draft is stored.
  assert.equal(await page.evaluate(()=>SGM_CARD_DESIGN.read('sq')),null);
  assert.ok(await page.evaluate(()=>JSON.parse(localStorage.getItem('sgm_oc_draft_v1')).name==='Test Sun'));

  // A full reset returns to the blank diamond default.
  await page.locator('#stDesignReset').click();
  await ready();
  assert.equal(await page.locator('#ocVariantName').inputValue(),'自创变体');
  assert.equal(await page.locator('#ocBaseAtk').inputValue(),'664');
  assert.equal(await page.locator('#ocBaseHp').inputValue(),'3798');
  assert.deepEqual(officialArt,[]);
});

test('holographic workbench', { skip: process.env.SGM_BROWSER_TEST !== '1' }, async t => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined });
  t.after(() => browser.close());
  const cases = [
    [1280, 820, 'light'], [1366, 768, 'dark'], [870, 768, 'light'],
    [320, 568, 'light'], [390, 844, 'dark'], [844, 390, 'dark'], [980, 430, 'light'],
  ];
  for (const [width, height, colorScheme] of cases) {
    await t.test(width + '×' + height + ' ' + colorScheme, async t => {
      const mobile = width <= 860 || (width <= 1024 && height <= 540);
      const context = await browser.newContext({
        viewport: { width, height }, colorScheme, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
      });
      t.after(() => context.close());
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(30000);
      await page.route('**/*', serve);
      await page.goto(origin + '/gallery.html?lang=zh');
      assert.equal(await page.locator('html').getAttribute('data-theme'), colorScheme);
      await page.locator('#gallerySearch').fill('sShine');
      const tile = page.locator('.fighter-tile:only-child');
      const press = loc => mobile ? loc.tap() : loc.click();
      const click = selector => press(page.locator(selector));
      const nav = name => page.locator('#stWorkspaceViews [data-studio-view=' + name + ']');
      const checkAlpha = width === 1280 || width === 320 || width === 390;
      if (checkAlpha) {
        for (const view of ['max', 'native', 'dual']) {
          await click('#cardModeSeg [data-view=' + view + ']');
          const canvases = tile.locator('canvas');
          const expected = view === 'dual' ? 2 : 1;
          await canvases.nth(expected - 1).waitFor();
          assert.equal(await canvases.count(), expected);
          assert.deepEqual(await canvases.evaluateAll(nodes => nodes.map(cv => [
            getComputedStyle(cv.closest('.tile-canvas-wrap')).backgroundColor,
            cv.getContext('2d').getImageData(0, 0, 1, 1).data[3],
          ])), Array.from({ length: expected }, () => ['rgba(0, 0, 0, 0)', 0]));
        }
      }
      await press(tile);
      // All export actions live inside a closed disclosure at startup.
      await page.locator('#studioDialog[open] #stBtnSave3D:enabled').waitFor({ state: 'attached' });
      await assertView(page, 'preview', mobile);
      await assertOnScreen(page, '#studioRelight, #stBtnFlip, #stExportSummary');
      await backBytes(page);
      const back = page.locator('#studioRelight [part="back-image"]');
      assert.equal(await back.evaluate(img => getComputedStyle(img).objectFit), 'fill');
      await waitFace(page, false);
      if (checkAlpha) {
        await assertTransparentFront(page);
        await assertAlignedFaces(page, true);
      }
      if (width === 1280) await assertRaisedPrint(page);
      if (mobile) {
        const short = await page.locator(
          '#stBtnFlip,#stExportSummary,#stBtnOptimize,#studioClose,#stWorkspaceViews button'
        ).evaluateAll(nodes => nodes.filter(n => n.getBoundingClientRect().height < 44)
          .map(n => n.id || n.dataset.studioView));
        assert.deepEqual(short, [], 'mobile primary actions must be at least 44px high');
        await assertPhoneGestures(page);
      }
      await click('#stBtnFlip');
      await waitFace(page, true);
      await click('#stBtnFlip');
      await waitFace(page, false);

      await nav('preview').press('End');
      await assertView(page, 'tools', mobile);
      assert.ok(await nav('tools').evaluate(button => button.matches(':focus')));
      await nav('tools').press('Home');
      await assertView(page, 'preview', mobile);
      await press(nav('tools'));
      await assertView(page, 'tools', mobile);
      const tabs = await assertTab(page, 'relight');
      await tabs.press('End');
      await assertTab(page, 'layers');
      assert.ok(await tabs.evaluate(tab => tab.matches(':focus')));
      await click('#stLayerDetails > summary');
      assert.ok(await page.locator('#stLayerGrid button:visible').count() > 0);
      await tabs.press('Home');
      await assertTab(page, 'relight');
      assert.ok(await tabs.evaluate(tab => tab.matches(':focus')));
      const lightMode = page.locator('#stLightModeSeg [aria-pressed=true]');
      await click('#stLightingDetails > summary');
      assert.equal(await lightMode.getAttribute('data-lmode'), 'manual');
      await click('#stLightModeSeg [data-lmode="follow"]');
      assert.equal(await lightMode.getAttribute('data-lmode'), 'follow');
      await page.locator('#stLightPad').press('ArrowRight');
      assert.equal(await lightMode.getAttribute('data-lmode'), 'manual');
      assert.ok(await page.locator('#stLightPad').evaluate(el => el.matches(':focus')));
      assert.equal(await page.locator('#studioDialog :is([data-rstyle],[data-foil],[data-look],#stLightSwatches)').count(),0);
      const foil = page.locator('#stSlFoil');
      await foil.press('Home');
      assert.equal(await page.locator('#studioRelight').getAttribute('foil'),'0');
      await click('#stBtnResetShader');
      assert.equal(await lightMode.getAttribute('data-lmode'),'manual');
      assert.equal(await page.locator('#studioRelight').getAttribute('foil'),'0.88');
      assert.equal(await page.locator('#studioRelight').getAttribute('render-style'), 'dramatic');
      if (width === 1280) {
        const front = page.locator('#studioRelight');
        const oldFront = await front.getAttribute('front-src');
        await front.evaluate(el => { el.setAttribute('spin-mode', 'none'); });
        // Change the checked geometry, not just the material or text.
        await page.locator('#stPresetNative').evaluate(el => el.click());
        await page.waitForFunction(old => document.querySelector('#studioRelight').getAttribute('front-src') !== old, oldFront);
        await backBytes(page);
        await assertAlignedFaces(page, true);
      }
      await assertView(page, 'tools', mobile);
      if (mobile) {
        await page.keyboard.press('Escape');
        await assertView(page, 'preview', mobile);
      }
      await press(nav('back'));
      await assertView(page, 'back', mobile);
      await assertOnScreen(page, '#stBtnFlipToBack, #stBtnSaveBackQuick');
      const first = await backBytes(page);
      // The card-back pane never edits move slots: it offers the saved builds
      // and always keeps the base panel as a fallback.
      const builds = page.locator('#stBackBuildList .back-build-item');
      await builds.first().waitFor();
      assert.equal(await builds.count(), 1);
      assert.equal(await builds.first().getAttribute('aria-selected'), 'true');
      assert.match(await builds.first().innerText(), /基础面板/);
      assert.equal(await page.locator('#stBackStyleSection').isVisible(), true);
      assert.match(await page.locator('#stBackGoOptimize').getAttribute('href'), /index\.html\?variant=sShine/);
      // The style picker can finish rendering before click() returns. The
      // save controls are disabled synchronously on edit; backBytes already
      // waits for them and for the image to decode. Compare to the pre-edit
      // bytes instead of waiting for a second, nonexistent repaint.
      const watermark = page.locator('#stBackWatermark');
      await watermark.fill('Workbench');
      const edited = await backBytes(page);
      assert.ok(!first.equals(edited), 'typing a watermark must repaint the card');
      assert.ok(await watermark.evaluate(el => el.matches(':focus')));
      await assertBounded(page);

      // The edge picker is gone; the saved design alone owns the printed edge.
      const styled = edited;
      if (checkAlpha) await assertAlignedFaces(page);
      await click('#stBtnFlipToBack');
      await waitFace(page, true);
      if (mobile) await assertView(page, 'preview', mobile);
      await assertOnScreen(page, '#studioRelight');
      await click('#stExportSummary');
      await assertBounded(page);
      const [file] = await Promise.all([page.waitForEvent('download'), click('#stBtnSaveBack')]);
      assert.equal(file.suggestedFilename(), 'sgm-card-back-sShine.png');
      const bytes = await fs.readFile(await file.path());
      assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a');
      assert.ok(styled.equals(bytes), 'download should match the current preview byte for byte');
      assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [720, 960]);

      const menu = page.locator('#stExportMenu');
      assert.equal(await menu.evaluate(el => el.open), false);
      assert.ok(await page.locator('#stExportSummary').evaluate(el => el.matches(':focus')));
      await click('#stExportSummary');
      await page.keyboard.press('Escape');
      assert.equal(await menu.evaluate(el => el.open), false);
      assert.equal(await page.locator('#studioDialog').isVisible(), true);
      await page.keyboard.press('Escape');
      await page.locator('#studioDialog').waitFor({ state: 'hidden' });
      assert.ok(await tile.evaluate(el => el.matches(':focus')));
      assert.deepEqual(errors, []);
    });
  }
});

async function assertBackFilm(page) {
  const card = page.locator('#studioRelight');
  const spectrum = card.locator('.back-film-spectrum');
  const settled = () => page.waitForFunction(() => {
    const orbit = document.querySelector('#studioRelight')._orbit;
    return Math.abs(orbit.curYaw - orbit.baseYaw) < .05;
  });
  // Wait for natural idle, not a device-specific number of animation frames.
  await page.waitForFunction(() => !document.querySelector('#studioRelight')._raf);
  const flat = await card.evaluate(el => {
    const slab = el.shadowRoot.querySelector('[part=slab]');
    const pose = new DOMMatrixReadOnly(getComputedStyle(slab).transform);
    return pose.m33 < 0 && Math.abs(pose.m13) < 1e-7 && Math.abs(pose.m23) < 1e-7;
  });
  assert.ok(flat, 'the printed back must rest exactly face-on, not at 179.99 degrees');
  const atRest = await spectrum.evaluate(el => {
    const film = getComputedStyle(el.parentElement);
    return {
      masked: film.maskImage.includes('data:image/png') && film.maskComposite.includes('intersect'),
      visible: film.display !== 'none', pointer: film.pointerEvents,
      opacity: Number(getComputedStyle(el).opacity), transform: getComputedStyle(el).transform,
    };
  });
  assert.ok(atRest.masked && atRest.visible, 'the reflection must follow the actual die cut');
  assert.equal(atRest.pointer, 'none');
  assert.equal(atRest.opacity, 0, 'the drag reflection is quiet at rest');
  const sweep = () => spectrum.evaluate(el => getComputedStyle(el.parentElement,'::after').animationName);
  assert.equal(await sweep(),'edge-light');
  assert.ok(await card.locator('.edge-slice').evaluateAll(slices => slices.length===3 && slices.every(el=>{
    const style=getComputedStyle(el);
    return style.display !== 'none' && style.maskImage.includes('data:image/png');
  })), 'the core should follow the same cut as both faces');
  await swipeCard(page, 42, 0);
  await settled();
  const tilted = await spectrum.evaluate(el => ({
    opacity: Number(getComputedStyle(el).opacity), transform: getComputedStyle(el).transform,
  }));
  assert.ok(tilted.opacity > 0 && tilted.transform !== atRest.transform, 'dragging the back must move the light');
  const waitForLight = enabled => page.waitForFunction(expected => {
    const film = document.querySelector('#studioRelight').shadowRoot.querySelector('.back-film-spectrum');
    return (Number(getComputedStyle(film).opacity) > 0) === expected;
  }, enabled);
  for (const [key, off] of [['foil-mode', 'pbr'], ['foil', '0']]) {
    const original = await card.getAttribute(key);
    await card.evaluate((el, [k, v]) => el.setAttribute(k, v), [key, off]);
    await waitForLight(false);
    assert.equal(await sweep(),'none');
    await card.evaluate((el, [k, v]) => el.setAttribute(k, v), [key, original]);
    await waitForLight(true);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await waitForLight(false);
  assert.equal(await sweep(),'none');
}

test('reference export prints aggregate stats and foil while moves stay editable off the card', { skip: process.env.SGM_BROWSER_TEST !== '1' }, async t => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined });
  t.after(() => browser.close());
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();
  await page.route('**/*', serve);
  await page.addInitScript(() => {
    const sample = {
      name: '参考配装', savedAt: 1, guestOn: true,
      loadout: {
        slots: ['bd_last_call', 'bd_burst', 'bd_girls_night', 'bd_see_you_around', 'bd_death_pendulum'],
        guest: 'bdrain_psyjumble_w1',
      },
      moves: [
        {cur:[2,3,0],pts:[5,5,4]}, {cur:[2,3,0],pts:[5,5,4]},
        {cur:[1,3,0],pts:[5,5,4]}, {cur:[1,2,0],pts:[5,5,4]},
        {cur:[0,2,3],pts:[5,5,4]}, {cur:[0,1,3],pts:[8,6,5]},
      ],
    };
    localStorage.setItem('sgm_saved_builds_v1', JSON.stringify({unholy:[sample]}));
  });
  await page.goto(origin + '/gallery.html?lang=zh');
  await page.evaluate(() => {
    // Read the exact canvas returned to the studio, not another 720×960
    // canvas (front, contour, texture, etc.) also used by the gallery.
    const traces = new WeakMap();
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (!traces.has(this.canvas)) traces.set(this.canvas, []);
      traces.get(this.canvas).push([text, this.fillStyle]);
      return fill.call(this, text, ...args);
    };
    const render = window.SGM_CARD_BACK.renderCardBackCanvas;
    window.SGM_CARD_BACK.renderCardBackCanvas = async options => {
      const out = await render(options);
      window.printAssertions = { ink: traces.get(out), description: out.ariaLabel };
      return out;
    };
  });
  await page.locator('#gallerySearch').fill('Unholy Host');
  await page.locator('.fighter-tile:only-child').tap();
  const expectedPng = await backBytes(page);
  const { ink: print, description } = await page.evaluate(() => window.printAssertions);
  assert.ok(print.some(([s, color]) => s === '+11,104' && color === '#7df268'));
  assert.ok(print.some(([s, color]) => s === '+0' && color !== '#7df268'));
  // Gear affixes and the card's own base panel share the printed ledger.
  for (const s of ['嗜血名流', '10,004', '88,052', '合计 21,108', '+111%', '+50%', '+15%', '+20%', '−15%', '+101%', '+107%']) {
    assert.ok(print.some(([v]) => v === s), s);
  }
  const credit = '《生化危机系列》 · 蒂米特雷斯库夫人';
  assert.ok(print.some(([v]) => v === credit));
  assert.ok(!print.some(([v]) => /愚蠢的男人|Alcina Dimitrescu|致敬 ·/.test(v)));
  assert.equal(print.filter(([v]) => v.endsWith('%')).length, 13);
  assert.ok(!print.some(([v]) => /最后招待|爆发|狂欢夜|重逢|死亡钟摆|精神杂烩|Guest Star|配装槽位/.test(v)));
  const alt = await page.locator('#studioRelight [part=back-image]').getAttribute('alt');
  assert.equal(alt, description, 'screen readers should receive the same 13 stats as the image');
  assert.deepEqual(alt.match(/[+−]?\d+%/g), print.map(([v]) => v).filter(v => v.endsWith('%')));
  // Swapping only the move must affect the editor, not a single printed pixel.
  await page.locator('#stWorkspaceViews [data-studio-view=back]').tap();
  const tribute = page.locator('#stBackEasterEgg');
  assert.equal(await tribute.inputValue(), credit);
  assert.equal(await tribute.getAttribute('readonly'), '');
  // Switching builds reprints the ledger; the picker never touches the
  // optimizer's saved loadout or its move slots.
  const builds = page.locator('#stBackBuildList .back-build-item');
  assert.equal(await builds.count(), 2);
  assert.match(await builds.first().innerText(), /参考配装/);
  assert.match(await builds.first().innerText(), /输出/);
  assert.equal(await builds.first().getAttribute('aria-selected'), 'true');
  await builds.last().tap();
  assert.equal(await builds.last().getAttribute('aria-selected'), 'true');
  assert.match(await page.locator('#stBackSourceLabel').innerText(), /基础面板/);
  assert.ok(!expectedPng.equals(await backBytes(page)), 'the base panel prints different totals');
  await builds.first().tap();
  assert.match(await page.locator('#stBackSourceLabel').innerText(), /参考配装/);
  assert.ok(expectedPng.equals(await backBytes(page)), 'returning to the saved build restores the identical print');
  await page.locator('#stBtnFlipToBack').tap();
  await assertAlignedFaces(page);
  await waitFace(page, true);
  assert.match(await page.locator('#stTouchHint').innerText(), /镭射.*卡背/);
  await assertBackFilm(page);
  await page.locator('#stExportSummary').tap();
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#stBtnSaveBack').tap()]);
  assert.ok(expectedPng.equals(await fs.readFile(await file.path())));

  // On a real die-cut card, the rectangular side used to snap on near 90°,
  // even though the front, back and core all follow the variant's contour.
  const card = page.locator('#studioRelight');
  await card.evaluate(el => el.setOrbit(90, 0));
  await page.waitForFunction(() =>
    Math.abs(document.querySelector('#studioRelight')._orbit.curYaw - 90) < .4);
  assert.equal(await card.locator('.edge-side').count(), 0);
  await card.evaluate(el => el.showFront());
  await waitFace(page, false);
});

test('mobile Ciclón carmesí portrait stays coherent at rest and after touch swipes', {
  skip: process.env.SGM_BROWSER_TEST !== '1',
}, async t => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined });
  t.after(() => browser.close());
  for (const gpu of [true, false]) await t.test(gpu ? 'WebGL' : 'flat fallback', async t => {
    const page = await browser.newPage({
      viewport: { width: 360, height: 634 }, deviceScaleFactor: 2.56,
      isMobile: true, hasTouch: true, serviceWorkers: 'block',
    });
    t.after(() => page.close());
    if (!gpu) await page.addInitScript(() => {
      const native = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...args) {
        return /webgl/.test(type) ? null : native.call(this, type, ...args);
      };
    });
    await page.route('**/*', serve);
    await page.goto(origin + '/gallery.html?lang=es');
    await page.locator('#gallerySearch').fill('cCyclone');
    const tile = page.locator('.fighter-tile:only-child');
    assert.match(await tile.innerText(), /Ciclón carmesí/);
    await tile.tap();
    const card = page.locator('#studioRelight');
    await page.waitForFunction(() => !!document.querySelector('#studioRelight').getAttribute('front-src'));
    if (gpu) await card.locator('[part=front][data-gpu=ready]').waitFor();
    else await card.locator('[part=front-image]').waitFor();
    assert.equal(await page.locator('#stBtnSave3D').isEnabled(), gpu);
    if (gpu) assert.equal(await card.evaluate(el => el._stablePrint), true);

    for (const dx of [0, 44, -88]) {
      if (dx) {
        await swipeCard(page, dx, 0);
        await page.waitForFunction(sign =>
          sign * document.querySelector('#studioRelight')._orbit.curYaw > 20, Math.sign(dx));
      }
      const score = await card.evaluate(async (el, gpu) => {
        // Independently project the original cutout onto plain green stock.
        // Comparing only the die cut misses severe RGB corruption inside it.
        const ref = new Image();
        ref.src = '/data/art/cutouts/ce/cCyclone.webp';
        await ref.decode();
        const ctx = Object.assign(document.createElement('canvas'), { width: 120, height: 160 })
          .getContext('2d', { willReadFrequently: true });
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = '#42ad4b';
        ctx.fillRect(0, 0, 120, 160);
        // The 395×504 frame fits a 692px span on the 720×960 print.
        const scale = 692 / 395 / 6, h = 341 * scale, w = h * ref.naturalWidth / ref.naturalHeight;
        ctx.drawImage(ref, 60 - w / 2, 38 / 6 + 3 * scale, w, h);
        const a = ctx.getImageData(23, 32, 74, 68).data;
        ctx.clearRect(0, 0, 120, 160);
        const src = el.shadowRoot.querySelector(gpu ? 'canvas' : '[part=front-image]');
        if (gpu) el._render(0, el._lastTiltX, el._lastTiltY);
        else await src.decode();
        ctx.drawImage(src, 0, 0, 120, 160);
        const b = ctx.getImageData(23, 32, 74, 68).data;
        // Pearson correlation of red minus green in the artwork window
        // tolerates lighting and small parallax but rejects displaced bands.
        let x = 0, y = 0, xx = 0, yy = 0, xy = 0;
        const n = a.length / 4;
        for (let i = 0; i < a.length; i += 4) {
          const u = a[i] - a[i + 1], v = b[i] - b[i + 1];
          x += u; y += v; xx += u * u; yy += v * v; xy += u * v;
        }
        return (n * xy - x * y) / Math.sqrt((n * xx - x * x) * (n * yy - y * y));
      }, gpu);
      assert.ok(score > (dx ? .68 : .80), 'portrait correlation after ' + dx + 'px: ' + score);
    }
    if (gpu) {
      // At the same tilted pose, changing depth may affect shadows but must
      // not reproject the printed art. Freeze the other optical inputs.
      const fixedPrint = await card.evaluate(el => {
        if (!el._bananaProgram) return false;
        el.setAttribute('shadow', '0');
        el.setAttribute('foil', '0');
        el.setAttribute('depth', '0');
        const flatDepth = el.captureSnapshot();
        el.setAttribute('depth', '0.10');
        return !!flatDepth && flatDepth === el.captureSnapshot();
      });
      assert.ok(fixedPrint, 'touch PBR must not warp the same print as the depth slider changes');
    }
  });
});

test('semantic 2×2: stable die cut, near knuckles, raised skulls and a recessed window', {
  skip: process.env.SGM_BROWSER_TEST !== '1',
}, async t => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 360, height: 650 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
  });
  await page.route('**/*', serve);
  await page.goto(origin + '/gallery.html?lang=zh');
  const result = await page.evaluate(async () => {
    const api = window.SGM_NATIVE_CARD;
    const variant = VARIANTS.find(v => v.id === 'mekaStar');
    const { canvas, layers } = await api.renderModularNativeCard({
      variant, targetTier: 3, level: 60, lang: 'zh', scale: 2, visibleParts: {},
    });
    const qW = 720, qH = 960, options = { qW, qH, transparentFront: true, bananaStyle: true };
    const { gbufCanvas: sheet, albedoCanvas: face } = api.buildModularCardGBuffer(canvas, layers, options);
    const tile = (sheet,x,y) => sheet.getContext('2d').getImageData(qW*x, qH*y, qW, qH).data;
    const color = tile(sheet,0,0), depth = tile(sheet,1,0), normal = tile(sheet,0,1);
    const mask = tile(sheet,1,1), source = tile(face,0,0);
    // Replace the finished print with an unrelated high-contrast design,
    // keeping all source layers identical. The geometry must not change.
    const ctx = canvas.getContext('2d');
    ctx.globalCompositeOperation = 'source-atop';
    for (let x = 0; x < canvas.width; x += 8) {
      ctx.fillStyle = x % 16 ? '#000' : '#fff';
      ctx.fillRect(x, 0, 8, canvas.height);
    }
    const other = api.buildModularCardGBuffer(canvas, layers, options).gbufCanvas;
    const depth2 = tile(other,1,0), normal2 = tile(other,0,1);
    const failures = { alpha:0, grayscale:0, opaque:0, vector:0, lettering:0, print:0 };
    let clear = 0, partial = 0, solid = 0, relief = 0, ink = 0;
    const mounts = new Set();
    for (let i = 0; i < color.length; i += 4) {
      const a = color[i+3];
      if (a === 0) ++clear;
      else if (a === 255) ++solid;
      else ++partial;
      if (a !== source[i+3]) ++failures.alpha;
      if (depth[i] !== depth[i+1] || depth[i] !== depth[i+2]) ++failures.grayscale;
      if (depth[i+3] !== 255 || normal[i+3] !== 255 || mask[i+3] !== 255) ++failures.opaque;
      const r = normal[i], g = normal[i+1], b = normal[i+2];
      if (b < 128 || Math.abs(Math.hypot(2*r/255-1, 2*g/255-1, 2*b/255-1)-1) > .008) ++failures.vector;
      if (a === 255 && (Math.abs(r-128) > 8 || Math.abs(g-128) > 8)) ++relief;
      mounts.add(mask[i+1]);
      if (mask[i+2] > 200) {
        ++ink;
        if (r !== 128 || g !== 128 || b !== 255) ++failures.lettering;
      }
      if (depth[i] !== depth2[i] || r !== normal2[i] || g !== normal2[i+1] || b !== normal2[i+2]) ++failures.print;
    }
    // Means over 7×7 patches in the reference 720×960 layout, never a single edge pixel.
    function at(x,y) {
      let sum = 0;
      for (let j=y-3; j<=y+3; j++) for (let k=x-3; k<=x+3; k++) sum += depth[(j*qW+k)*4];
      return sum/(49*255);
    }
    return {
      size:[sheet.width,sheet.height], failures, clear, partial, solid, ink, relief,
      mounts:[...mounts].sort((a,b)=>a-b),
      knuckles:[at(427,486),at(460,475),at(506,465),at(585,463)],
      knee:at(123,423), torso:at(281,356), sleeve:at(172,256), window:at(592,564),
      plate:at(145,707), rail:at(86,277),
      skulls:[at(277,619),at(330,614),at(386,614),at(439,619)],
    };
  });
  const info = JSON.stringify(result);
  assert.deepEqual(result.size, [1440,1920]);
  assert.ok(Object.values(result.failures).every(n => !n), info);
  assert.ok(result.clear > 10000 && result.partial > 200 && result.solid > 100000, info);
  assert.ok(result.ink > 500 && result.relief > 10000, info);
  assert.deepEqual(result.mounts, [0,90,178,255]);
  assert.ok(Math.min(...result.knuckles) > result.knee && result.knee > result.torso + .1, info);
  assert.ok(result.torso > result.sleeve && result.sleeve > result.window + .2, info);
  assert.ok(Math.min(...result.skulls) > result.plate + .08 && result.plate > result.rail, info);
  assert.ok(result.rail > result.window + .15 && result.window < .2, info);
});

test('every official variant generates a registered semantic sheet at its native tier', {
  skip: process.env.SGM_BROWSER_TEST !== '1',
}, async t => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: 'block' });
  await page.route('**/*', serve);
  await page.goto(origin + '/gallery.html?lang=en');
  const audit = await page.evaluate(async () => {
    const api = window.SGM_NATIVE_CARD;
    const w = 180, h = 240, errors = [], tiers = new Set();
    for (const variant of VARIANTS) {
      const { canvas, layers } = await api.renderModularNativeCard({
        variant, lang: 'en', targetTier: variant.tier, scale: 1,
      });
      const { gbufCanvas, albedoCanvas } = api.buildModularCardGBuffer(canvas, layers, {
        qW: w, qH: h, transparentFront: true, bananaStyle: true,
      });
      tiers.add(layers.tier);
      const ctx = gbufCanvas.getContext('2d');
      const [q1, q2, q3, q4] = [[0,0], [w,0], [0,h], [w,h]].map(([x,y]) =>
        ctx.getImageData(x,y,w,h).data);
      const face = albedoCanvas.getContext('2d').getImageData(0,0,w,h).data;
      let near = 0, far = 255;
      for (let i = 0; i < q1.length; i += 4) {
        const normalLength = Math.hypot(q3[i] / 127.5 - 1, q3[i+1] / 127.5 - 1, q3[i+2] / 127.5 - 1);
        if (q1[i+3] !== face[i+3] || q2[i+3] !== 255 || q3[i+3] !== 255 || q4[i+3] !== 255 ||
            q2[i] !== q2[i+1] || q2[i] !== q2[i+2] || q3[i+2] < 128 || Math.abs(normalLength - 1) > .008) {
          errors.push(variant.id + ': invalid quadrant data');
          break;
        }
        if (q1[i+3] > 200) {
          near = Math.max(near, q2[i]);
          far = Math.min(far, q2[i]);
        }
      }
      if (near < 180 || far > 32) errors.push(variant.id + ': missing near or recessed geometry');
    }
    return { count: VARIANTS.length, tiers: [...tiers].sort(), errors };
  });
  assert.ok(audit.count >= 311);
  assert.deepEqual(audit.tiers, [0, 1, 2, 3]);
  assert.deepEqual(audit.errors, []);
});

test('mobile Gallery: portrait-only reference transfer and independently rounded Cyclone fingers', {
  skip: process.env.SGM_BROWSER_TEST !== '1',
}, async t => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined });
  t.after(() => browser.close());
  for (const id of ['mekaStar', 'cCyclone']) await t.test(id, async t => {
    const page = await browser.newPage({
      viewport: { width: 360, height: 634 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
    });
    t.after(() => page.close());
    await page.route('**/*', serve);
    // English forces a live localized print, not the Chinese flagship URL.
    await page.goto(origin + '/gallery.html?lang=en');
    await page.locator('#gallerySearch').fill(id);
    await page.locator('.fighter-tile:only-child').tap();
    await page.waitForFunction(() => !!document.querySelector('#studioRelight').getAttribute('src'));
    const result = await page.evaluate(async id => {
      const W = 720, H = 960;
      const sheet = async url => {
        const image = new Image();
        image.src = url;
        await image.decode();
        if (image.width !== 2*W || image.height !== 2*H) throw Error('Wrong sheet dimensions');
        const c = Object.assign(document.createElement('canvas'), { width: 2*W, height: 2*H });
        c.getContext('2d').drawImage(image, 0, 0);
        return c;
      };
      const tiles = c => [[0,0],[W,0],[0,H],[W,H]].map(([x,y]) =>
        c.getContext('2d').getImageData(x,y,W,H).data);
      const url = document.querySelector('#studioRelight').getAttribute('src');
      if (!url.startsWith('data:image/png')) throw Error('Expected a localized Gallery sheet');
      const [color, depth, normal, mask] = tiles(await sheet(url));
      // Control: native print without a pose ID. Only depth and normal may change.
      const api = window.SGM_NATIVE_CARD, variant = VARIANTS.find(v => v.id === id);
      const {canvas, layers} = await api.renderModularNativeCard({
        variant, targetTier: 3, level: 60, lang: 'en', scale: 2, visibleParts: {},
      });
      const plain = api.buildModularCardGBuffer(canvas, {...layers, semanticVariantId: null}, {
        qW: W, qH: H, transparentFront: true, bananaStyle: true,
      });
      const [c0,d0,n0,m0] = tiles(plain.gbufCanvas);
      const eq = (a,b,i) => a[i] === b[i] && a[i+1] === b[i+1] && a[i+2] === b[i+2] && a[i+3] === b[i+3];
      const portrait = (m,i) => m[i] >= 32 && !m[i+1] && !m[i+2];
      const out = { print: 0, mounts: 0, ink: 0 };
      for (let i = 0; i < color.length; i += 4) {
        if (!eq(color,c0,i) || !eq(mask,m0,i)) out.print++;
        if ((mask[i+1] || mask[i+2]) && (!eq(depth,d0,i) || !eq(normal,n0,i))) out.mounts++;
        if (mask[i+2] > 200 && (normal[i] !== 128 || normal[i+1] !== 128 || normal[i+2] !== 255)) out.ink++;
      }
      if (id === 'mekaStar') {
        const [rc,rd,rn,rm] = tiles(await sheet('/data/gbuffer/mekaStar.png'));
        out.registered = out.mismatches = 0;
        for (let i = 0; i < color.length; i += 4) {
          // Compare the full-strength portrait only; leave the antialiased rim out.
          if (!portrait(mask,i) || !portrait(rm,i) || mask[i] < 85 || rm[i] < 85 ||
              color[i+3] !== 255 || rc[i+3] !== 255) continue;
          if (Math.max(...[0,1,2].map(j => Math.abs(color[i+j]-rc[i+j]))) > 18) continue;
          out.registered++;
          if (!eq(depth,rd,i) || !eq(normal,rn,i)) out.mismatches++;
        }
      } else {
        // Wipe the portrait's actual colour and internal cel lines, not just
        // the final composite. Geometry must depend on the solid parts alone.
        const paint = layers.portrait.getContext('2d');
        paint.resetTransform();
        paint.globalCompositeOperation = 'source-in';
        paint.fillStyle = '#fff';
        paint.fillRect(0,0,layers.portrait.width,layers.portrait.height);
        const recolored = api.buildModularCardGBuffer(canvas, layers, {
          qW: W, qH: H, transparentFront: true, bananaStyle: true,
        });
        const [,d1,n1] = tiles(recolored.gbufCanvas);
        out.paint = 0;
        for (let i = 0; i < depth.length; i += 4) {
          if (!eq(depth,d1,i) || !eq(normal,n1,i)) out.paint++;
        }
        // The source cutout is 360×340, centred with its top at y=3 in the native frame.
        const project = ([x,y]) => [360+(x-180)*692/395*341/340, 38+883/504*(3+y*341/340)];
        const p = (x,y) => 4 * (W*Math.round(y) + Math.round(x));
        const upper = [[238,89],[260,78],[289,78],[325,96]].map(project);
        const lower = [[250,273],[265,267],[282,260],[298,249]].map(project);
        const z = pt => depth[p(...pt)];
        out.near = Math.min(...upper.map(z));
        out.palm = z(project([257,144]));
        out.face = z(project([178,208]));
        out.rear = z(project([86,195]));
        out.seams = [];
        for (const hand of [upper,lower]) for (let j=1; j<hand.length; j++) {
          const [x,y] = hand[j-1], [u,v] = hand[j];
          const length = Math.hypot(u-x,v-y), dx = (u-x)/length, dy = (v-y)/length;
          // Overlap can hide one side of a bevel on the central row.
          // Probe adjacent rows too; at least one must resolve both sides.
          let visible = 0;
          for (const row of [-10,-5,0,5,10]) {
            const samples = [];
            for (let k=0; k<=Math.round(length); k++) {
              const i = p(x+k*dx, y+row+k*dy);
              // Project OpenGL +Y normals into the downward-positive canvas.
              samples.push({z:depth[i], slope:(normal[i]-127.5)*dx-(normal[i+1]-127.5)*dy, art:portrait(mask,i)});
            }
            if (!samples.every(s => s.art)) continue;
            const valley = Math.min(...samples.map(s => s.z));
            const seam = samples.findIndex(s => s.z === valley);
            if (Math.min(samples[0].z, samples.at(-1).z) - valley >= 10 &&
                samples.slice(0,seam).some(s => s.slope > 14) &&
                samples.slice(seam+1).some(s => s.slope < -14)) visible++;
          }
          out.seams.push(visible);
        }
      }
      return out;
    }, id);
    const info = JSON.stringify(result);
    assert.equal(result.print + result.mounts + result.ink, 0, info);
    if (id === 'mekaStar') {
      assert.ok(result.registered > 180000 && !result.mismatches, info);
    } else {
      assert.equal(result.paint, 0, info);
      assert.ok(result.near > result.palm+10 && result.palm > result.face+12 && result.face > result.rear+10, info);
      assert.ok(result.seams.length === 6 && result.seams.every(n => n > 0), info);
    }
  });
});

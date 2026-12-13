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
  assert.equal(await page.locator('#stWorkspacePreview').isVisible(), !mobile || name === 'preview');
  assert.equal(await page.locator('#stPaneBack').isVisible(), name === 'back');
  assert.equal(await page.locator('#stWorkspaceTools').isVisible(), mobile ? name === 'tools' : name !== 'back');
  await assertOnScreen(page, '#stWorkspaceViews button');
  await assertBounded(page);
}

async function assertTab(page, name) {
  const tabs = page.getByRole('tab');
  assert.equal(await tabs.count(), 2);
  const selected = page.getByRole('tab', { selected: true });
  assert.equal(await selected.getAttribute('data-tab'), name);
  assert.equal(await selected.getAttribute('aria-controls'), await page.getByRole('tabpanel').getAttribute('id'));
  await assertBounded(page);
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
      await assertTab(page, 'relight');
      const tabs = page.getByRole('tab', { selected: true });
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
      assert.equal(await lightMode.getAttribute('data-lmode'), 'follow');
      await page.locator('#stLightPad').press('ArrowRight');
      assert.equal(await lightMode.getAttribute('data-lmode'), 'manual');
      assert.ok(await page.locator('#stLightPad').evaluate(el => el.matches(':focus')));
      await click('[data-rstyle="dramatic"]');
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
      const slots = page.locator('#stBackSlotList details');
      assert.equal(await slots.count(), 6);
      assert.equal(await slots.locator('[data-field=moveId]').count(), 6);
      await press(slots.first().locator('summary'));
      await slots.first().locator('[data-sub="0"][data-field="stat"]').selectOption('0');
      const pct = slots.first().locator('[data-sub="0"][data-field="pct"]');
      await pct.fill('17');
      const edited = await backBytes(page);
      assert.ok(!first.equals(edited), 'editing a stat must repaint the card');
      assert.ok(await pct.evaluate(el => el.matches(':focus')));
      assert.match(await slots.first().locator('summary').innerText(), /\+17%/);
      await press(slots.nth(1).locator('summary'));
      assert.equal(await slots.first().evaluate(el => el.open), false);
      assert.equal(await slots.nth(1).evaluate(el => el.open), true);
      await assertBounded(page);

      await click('#stPaneBack details:has(#stBackGrid) > summary');
      await click('#stBackGrid [data-back="cyber"]');
      assert.equal(await page.locator('#stBackGrid [aria-pressed=true]').getAttribute('data-back'), 'cyber');
      const styled = await backBytes(page);
      assert.ok(!edited.equals(styled), 'changing the card back style must repaint the preview');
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

test('reference export uses official framed moves and the same readable card-back print system', { skip: process.env.SGM_BROWSER_TEST !== '1' }, async t => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined });
  t.after(() => browser.close());
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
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
    window.printAssertions = [];
    window.badgeAssertions = [];
    const fill = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (this.canvas.width === 720 && this.canvas.height === 960) window.printAssertions.push([text, this.fillStyle]);
      return fill.call(this, text, ...args);
    };
    let drawBadge;
    Object.defineProperty(window, 'renderSkillSlotBadge', {
      get: () => drawBadge,
      set: fn => { drawBadge = (canvas, spec) => {
        window.badgeAssertions.push([spec.move.id, spec.guest, spec.iconSrc]);
        return fn(canvas, spec);
      }; },
    });
  });
  await page.goto(origin + '/gallery.html?lang=zh');
  await page.locator('#gallerySearch').fill('Unholy Host');
  await page.locator('.fighter-tile:only-child').tap();
  const expectedPng = await backBytes(page);
  const { print, badges } = await page.evaluate(() => ({ print: window.printAssertions, badges: window.badgeAssertions }));
  assert.ok(print.some(([s, color]) => s === '+11,104' && color === '#7df268'));
  assert.ok(print.some(([s, color]) => s === '+0' && color !== '#7df268'));
  for (const s of ['10,004', '88,052', '+111%', '+50%', '+81%', '+72%', '水·精神杂烩', 'Guest Star']) {
    assert.ok(print.some(([v]) => v === s), s);
  }
  assert.equal(new Set(badges.filter(([, g, icon]) => !g && icon).map(([id]) => id)).size, 5);
  assert.ok(badges.some(([id, g, icon]) => id === 'bdrain_psyjumble_w1' && g && icon));
  await assertAlignedFaces(page);
  await page.locator('#stBtnFlip').tap();
  await waitFace(page, true);
  assert.match(await page.locator('#stTouchHint').innerText(), /配装/);
  await page.locator('#stExportSummary').tap();
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#stBtnSaveBack').tap()]);
  assert.ok(expectedPng.equals(await fs.readFile(await file.path())));
});

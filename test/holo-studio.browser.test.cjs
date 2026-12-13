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
    '#studioDialog, .studio-body, .studio-stage, .studio-inspector, #stInspTabs, .insp-pane:visible'
  ).evaluateAll(nodes => nodes.filter(node => {
    const r = node.getBoundingClientRect();
    return r.left < -1 || r.right > innerWidth + 1 || node.scrollWidth > node.clientWidth + 1;
  }).map(node => [node.id || node.className, node.clientWidth, node.scrollWidth]));
  assert.deepEqual(issues, [], 'studio has horizontal overflow');
}

async function assertTab(page, name) {
  const tabs = page.getByRole('tab');
  assert.equal(await tabs.count(), 3);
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

async function backBytes(page) {
  await page.waitForFunction(() => {
    const card = document.querySelector('#studioRelight');
    const img = card.shadowRoot.querySelector('.back-custom-img');
    return !document.querySelector('#stBtnSaveBack').disabled && !img.hidden &&
      img.complete && img.naturalWidth === 780 && img.naturalHeight === 1170 &&
      img.currentSrc === card.getAttribute('back-src');
  });
  const url = await page.locator('#studioRelight').getAttribute('back-src');
  return Buffer.from(url.split(',')[1], 'base64');
}

test('holographic workbench', { skip: process.env.SGM_BROWSER_TEST !== '1' }, async t => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined });
  t.after(() => browser.close());
  const cases = [
    [1280, 820, 'light'], [1366, 768, 'dark'], [870, 768, 'light'],
    [320, 568, 'light'], [390, 844, 'dark'], [844, 390, 'dark'],
  ];
  for (const [width, height, colorScheme] of cases) {
    await t.test(width + '×' + height + ' ' + colorScheme, async t => {
      const mobile = width <= 860;
      const context = await browser.newContext({
        viewport: { width, height }, colorScheme, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block',
      });
      t.after(() => context.close());
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(15000);
      await page.route('**/*', serve);
      await page.goto(origin + '/gallery.html?lang=zh');
      assert.equal(await page.locator('html').getAttribute('data-theme'), colorScheme);
      await page.locator('#gallerySearch').fill('sShine');
      const tile = page.locator('.fighter-tile:only-child');
      await tile.click();
      await page.locator('#studioDialog[open] #stBtnSave2D:enabled').waitFor();
      await assertTab(page, 'relight');
      const first = await backBytes(page);
      const back = page.locator('#studioRelight [part="back-image"]');
      assert.equal(await back.evaluate(img => getComputedStyle(img).objectFit), 'contain');
      await waitFace(page, false);
      await page.locator('#stBtnFlip').click();
      await waitFace(page, true);
      await page.locator('#stBtnFlip').click();
      await waitFace(page, false);

      if (mobile) {
        const short = await page.locator(
          '#stBtnFlip,#stBtnAwaken,#stJumpInspector,#stJumpPreview,#stBtnOptimize,#studioClose,#stBtnSaveBack,#stInspTabs button'
        ).evaluateAll(nodes => nodes.filter(n => n.getBoundingClientRect().height < 44).map(n => n.id || n.dataset.tab));
        assert.deepEqual(short, [], 'mobile primary actions must be at least 44px high');
        await page.locator('#stJumpInspector').click();
        assert.ok(await page.locator('#stInspectorTitle').evaluate(el => el.matches(':focus')));
      }

      const tabs = page.getByRole('tab', { selected: true });
      await tabs.press('End');
      await assertTab(page, 'back');
      assert.ok(await tabs.evaluate(tab => tab.matches(':focus')));
      await tabs.press('Home');
      await assertTab(page, 'relight');
      assert.ok(await tabs.evaluate(tab => tab.matches(':focus')));
      const lightMode = page.locator('#stLightModeSeg [aria-pressed=true]');
      assert.equal(await lightMode.getAttribute('data-lmode'), 'follow');
      await page.locator('#stLightPad').press('ArrowRight');
      assert.equal(await lightMode.getAttribute('data-lmode'), 'manual');
      await page.locator('[data-rstyle="fineart"]').click();
      assert.equal(await page.locator('#studioRelight').getAttribute('render-style'), 'fineart');
      await page.locator('[data-tab="layers"]').click();
      await assertTab(page, 'layers');
      assert.ok(await page.locator('#stLayerGrid button').count() > 0);
      await page.locator('[data-tab="back"]').click();
      await assertTab(page, 'back');
      assert.equal(await page.locator('#stPaneBack [data-field=moveId]').count(), 6);
      await page.locator('#stBackGrid [data-back="cyber"]').click();
      assert.equal(await page.locator('#stBackGrid [aria-pressed=true]').getAttribute('data-back'), 'cyber');
      const styled = await backBytes(page);
      assert.ok(!first.equals(styled), 'changing the card back style must repaint the preview');

      if (mobile) {
        await page.locator('#stJumpPreview').click();
        assert.ok(await page.locator('#stPreviewTitle').evaluate(el => el.matches(':focus')));
      }
      await page.locator('#stBtnFlipToBack').click();
      await waitFace(page, true);
      const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#stBtnSaveBack').click()]);
      assert.equal(file.suggestedFilename(), 'sgm-card-back-sShine.png');
      const bytes = await fs.readFile(await file.path());
      assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a');
      assert.ok(styled.equals(bytes), 'download should match the current preview byte for byte');

      await page.keyboard.press('Escape');
      await page.locator('#studioDialog').waitFor({ state: 'hidden' });
      assert.ok(await tile.evaluate(el => el.matches(':focus')));
      assert.deepEqual(errors, []);
    });
  }
});

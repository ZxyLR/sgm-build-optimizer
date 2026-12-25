/* Rendering contracts, including drivers that cannot create a WebGL context. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const runBrowser = process.env.SGM_BROWSER_TEST === '1';
const relightScripts = ['relight-shaders.js', 'relight-pipeline.js', 'relight-card.js']
  .map(name => path.join(__dirname, '..', 'src', name));

async function fixture(t, disableWebGL = false) {
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 640, height: 640 }, serviceWorkers: 'block' });
  if (disableWebGL) await page.addInitScript(() => {
    const native = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      return type.startsWith('webgl') ? null : native.call(this, type, ...args);
    };
  });
  await page.route('http://relight-fixture.local/', route => route.fulfill({
    contentType: 'text/html',
    body: '<meta charset="utf-8"><relight-card id="testCard" style="width:240px" depth="0.03" foil="0" foil-mode="pbr" protected-detail></relight-card>',
  }));
  await page.goto('http://relight-fixture.local/');
  for (const script of relightScripts) await page.addScriptTag({ path: script });
  return page;
}

async function applySheet(page) {
  return page.evaluate(async () => {
    const card = document.querySelector('relight-card');
    const sheet = document.createElement('canvas');
    sheet.width = sheet.height = 128;
    const ctx = sheet.getContext('2d');
    for (const [color, x, y] of [['#4096da', 0, 0], ['#858585', 64, 0], ['#8080ff', 0, 64], ['#900000', 64, 64]]) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 64, 64);
    }
    const flat = document.createElement('canvas');
    flat.width = flat.height = 32;
    flat.getContext('2d').drawImage(sheet, 0, 0, 64, 64, 0, 0, 32, 32);
    card.setAttribute('front-src', flat.toDataURL());
    return card.loadSheet(sheet);
  });
}

test('normal rendering is isolated from the opt-in layer diagnostics', { skip: !runBrowser }, async t => {
  const page = await fixture(t);
  assert.equal(await applySheet(page), true, 'regular WebGL program must compile and upload');
  const result = await page.evaluate(() => {
    const card = document.querySelector('relight-card');
    const gl = card._gl;
    const stableBefore = card.captureSnapshot();
    const stableHasNoAtlas = gl.getUniformLocation(card._prog, 'uLayerAtlas') === null;
    const startedWithoutDiagnostic = !card._layerProgram && !card._layerTex;
    const layers = document.createElement('canvas');
    layers.width = 192;
    layers.height = 128;
    const ctx = layers.getContext('2d');
    ctx.fillStyle = '#ffad38';
    ctx.fillRect(0, 0, 64, 64);
    let error = null;
    card.addEventListener('webglerror', e => {error = e.detail.error.message;});
    const diagnosisAvailable = card.setLayerAtlas(layers, { cols: 3, rows: 2 });
    const noImplicitSwitch = card.captureSnapshot() === stableBefore;
    card.setAttribute('layer-diagnostic', '');
    card.setAttribute('layer-spread', '0');
    const diagnosticFrame = card.captureSnapshot();
    const spread = card._layerProgram && gl.getUniform(card._layerProgram.prog, card._layerProgram.uniforms.uLayerSpread);
    card.removeAttribute('layer-diagnostic');
    card.setLayerAtlas(null);
    const restored = card.captureSnapshot() === stableBefore;
    return {
      stableHasNoAtlas, startedWithoutDiagnostic, diagnosisAvailable, noImplicitSwitch, error,
      switched: diagnosticFrame !== stableBefore, spread, restored,
      released: card._layerTex === null && card._pendingAtlas === null,
    };
  });
  assert.deepEqual(result, {
    stableHasNoAtlas: true, startedWithoutDiagnostic: true, diagnosisAvailable: true,
    noImplicitSwitch: true, error: null, switched: true, spread: 0, restored: true, released: true,
  });
});

test('unavailable WebGL shows the flat artwork without advertising a 3D PNG', { skip: !runBrowser }, async t => {
  const page = await fixture(t, true);
  assert.equal(await applySheet(page), false);
  const actual = await page.locator('relight-card').evaluate(async card => {
    const img = card.shadowRoot.querySelector('[part="front-image"]');
    await img.decode();
    return {
      hasArtwork: img.naturalWidth === 32 && getComputedStyle(img).display !== 'none',
      capture: card.captureSnapshot(),
      side: card.isShowingBack(),
    };
  });
  assert.deepEqual(actual, { hasArtwork: true, capture: null, side: false });
  await page.locator('relight-card').evaluate(card => card.showBack());
  await page.waitForFunction(() => document.querySelector('relight-card').isShowingBack());
});

test('rotating edge-on draws no separate side strip', { skip: !runBrowser }, async t => {
  const page = await fixture(t);
  assert.equal(await applySheet(page), true);
  const card = page.locator('relight-card');
  for (const yaw of [84, 90, 96, -84, -90, -96]) {
    await card.evaluate((el, angle) => el.setOrbit(angle, 0), yaw);
    await page.waitForFunction(angle =>
      Math.abs(document.querySelector('relight-card')._orbit.curYaw - angle) < 0.4, yaw);
    const strips = await card.evaluate(el =>
      [...el.shadowRoot.querySelectorAll('.edge-side')].filter(side => {
        const style = getComputedStyle(side);
        return style.display !== 'none' && side.getBoundingClientRect().width >= 5;
      }).length);
    assert.equal(strips, 0, `a separate painted strip is projected at ${yaw}°`);
  }
});

test('turning, changing preview mode and rapid flips do not accumulate pose drift', { skip: !runBrowser }, async t => {
  const page = await fixture(t);
  assert.equal(await applySheet(page), true);
  await page.locator('relight-card').evaluate(card => card.setOrbit(-80, 0));
  await page.waitForFunction(() => Math.abs(document.querySelector('relight-card')._orbit.curYaw + 80) < 1);
  const target = await page.locator('relight-card').evaluate(card => {
    card.showBack();
    return card._orbit.baseYaw;
  });
  assert.equal(target, -180, 'back must be reached over the nearest edge');
  await page.waitForFunction(() => document.querySelector('relight-card').isShowingBack());
  const range = await page.locator('relight-card').evaluate(card => {
    const from = card._orbit.curYaw;
    for (let i = 0; i < 12; i++) card.flip();
    return Math.abs(card._orbit.baseYaw - from);
  });
  assert.ok(range <= 180, 'consecutive requests must not add revolutions');

  await page.locator('relight-card').evaluate(card => {
    card.setAttribute('debug-mode', 'compare');
    card.setTilt(.9, .4);
    card.setAttribute('debug-mode', 'final');
    card.setOrbit(20, 0);
  });
  await page.waitForFunction(() => Math.abs(document.querySelector('relight-card')._orbit.curYaw - 20) < 0.3);
  const rect = await page.locator('relight-card').boundingBox();
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width / 2 + 50, rect.y + rect.height / 2, { steps: 6 });
  await page.mouse.up();
  const released = await page.locator('relight-card').evaluate(card => card._orbit.baseYaw);
  await page.waitForFunction(target =>
    Math.abs(document.querySelector('relight-card')._orbit.curYaw - target) < 0.4, released);
  assert.ok(released > 30 && released < 65, 'drag should follow pointer travel without a fling');
});

test('the optical foil follows its coverage map without coloring protected print', { skip: !runBrowser }, async t => {
  const page = await fixture(t);
  const m = await page.evaluate(async () => {
    const card = document.querySelector('relight-card');
    card.setAttribute('material-map', '');
    card.setAttribute('render-style', 'dramatic');
    card.setAttribute('foil', '.88');
    card.setAttribute('foil-mode', 'prism');
    const size = 64;
    const sheet = Object.assign(document.createElement('canvas'), { width: 2 * size, height: 2 * size });
    const ctx = sheet.getContext('2d');
    for (const [color, x, y, w, h] of [
      ['#508c72',0,0,64,64], ['#8000ee',64,0,32,64], ['#80ff36',96,0,32,64],
      ['#8080ff',0,64,64,64], ['#000000',64,64,64,64], ['#ffffff',90,90,12,12],
    ]) {
      ctx.fillStyle = color;
      ctx.fillRect(x,y,w,h);
    }
    const active = await card.loadSheet(sheet, {autoSmooth: true});
    if (!active) return {active};
    const gl = card._gl;
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const read = () => {
      const pixels = new Uint8Array(w * h * 4);
      card._render(0, .46, -.14);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    };
    const prism = read();
    card.setAttribute('foil-mode', 'pbr');
    const pbr = read();
    const compare = (x1, y1, x2, y2) => {
      let total = 0, n = 0;
      for (let y = Math.ceil(h*y1); y < Math.floor(h*y2); y++) {
        for (let x = Math.ceil(w*x1); x < Math.floor(w*x2); x++) {
          const i = (y*w+x)*4;
          total += Math.max(...[0,1,2].map(c => Math.abs(prism[i+c] - pbr[i+c])));
          n++;
        }
      }
      return total / n;
    };
    return {
      active, packed: gl.getUniform(card._prog, card._u.uMaterialMap), autoSmooth: card._lastAutoSmooth,
      uncoated: compare(.11,.13,.33,.87), coated: compare(.64,.13,.88,.87), print: compare(.44,.44,.56,.56),
      error: gl.getError(),
    };
  });
  assert.equal(m.active, true);
  assert.equal(m.packed, 1);
  assert.equal(m.autoSmooth, false, 'generic grayscale normalization would corrupt packed data');
  assert.equal(m.error, 0);
  assert.ok(m.coated >= 3 && m.coated > m.uncoated * 2 + 1, JSON.stringify(m));
  assert.ok(m.print <= 1, JSON.stringify(m));
});

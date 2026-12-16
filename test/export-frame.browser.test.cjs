/* Real export-dialog preview, PNG and clipboard checks. Requires Chromium. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { createServer } = require('node:http');
const path = require('node:path');
const { CARD_W } = require('../src/card.js');

test('every rarity can switch gold/prism without changing card content', { skip: process.env.SGM_BROWSER_TEST !== '1' }, async t => {
  const root = path.resolve(__dirname, '..');
  const server = createServer(async (req, res) => {
    const target = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
    if (!target.startsWith(root + path.sep)) return res.writeHead(403).end();
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
    try { res.writeHead(200, { 'Content-Type': types[path.extname(target)] || 'application/octet-stream' }).end(await fs.readFile(target)); }
    catch { if (!res.headersSent) res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); return new Promise(r => server.close(r)); });
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || undefined });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: 'block', permissions: ['clipboard-read','clipboard-write'] });
  t.after(() => context.close());
  await context.addInitScript(() => localStorage.setItem('sgm_intro_seen_v1', '1'));
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:' + server.address().port + '/index.html');
  await page.locator('#move-m1 .cur').first().waitFor({ state: 'attached' });
  await page.evaluate(() => {
    window.readExportRim = () => {
      const canvas = document.querySelector('#exportPreviewCanvas');
      const ctx = canvas.getContext('2d');
      const column = ctx.getImageData(canvas.width - 50, 0, 1, canvas.height).data;
      let top = 0;
      while (top < canvas.height && column[top * 4 + 3] < 128) top++;
      return column.slice((top + 3) * 4, (top + 3) * 4 + 3).join(',');
    };
  });
  async function selectRim(frame) {
    const before = await page.evaluate(() => window.readExportRim());
    await page.locator('#exportFrameSeg [data-frame="' + frame + '"]').click();
    await page.waitForFunction(old => window.readExportRim() !== old &&
      !document.querySelector('#exportPreviewWrap').classList.contains('is-loading'), before);
  }
  async function open(variant, width = 1280) {
    await page.setViewportSize({ width: 1280, height: 860 });
    // 最优配点隐藏角色/变体选择器，导出用例强制操作原生下拉切换角色。
    await page.locator('#charSel').selectOption('el', { force: true });
    await page.locator('#varSel').selectOption(variant, { force: true });
    await page.setViewportSize({ width, height: 780 });
    await page.locator('#calcBtn').click();
    await page.waitForFunction(key => lastChart?.variant?.id === key && !document.querySelector('#exportPng').disabled, variant);
    await show();
  }
  async function show() {
    if (await page.locator('#openResults').isVisible() && !(await page.locator('#exportPng').isVisible())) await page.locator('#openResults').click();
    await page.locator('#exportPng').click();
    await page.locator('#exportDialog[open]').waitFor();
    await page.waitForFunction(() => {
      const canvas = document.querySelector('#exportPreviewCanvas');
      return !document.querySelector('#exportPreviewWrap').classList.contains('is-loading')
        && !!canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 4, 1, 1).data[3];
    });
  }
  await open('sOut', 360);
  const btn = frame => page.locator('#exportFrameSeg [data-frame="' + frame + '"]');
  assert.equal(await btn('prism').getAttribute('aria-pressed'), 'true');

  const sample = async kind => page.evaluate(async ({kind,data,cardW}) => {
    let src, w, h;
    if (kind === 'preview') {
      src = document.querySelector('#exportPreviewCanvas'); w=src.width; h=src.height;
    } else {
      let blob;
      if (kind === 'clipboard') {
        const item = (await navigator.clipboard.read()).find(item => item.types.some(t => t.startsWith('image/')));
        blob = await item.getType(item.types.find(t => t.startsWith('image/')));
      } else {
        blob = await (await fetch('data:image/png;base64,'+data)).blob();
      }
      src=await createImageBitmap(blob); w=src.width; h=src.height;
    }
    const c=document.createElement('canvas'); c.width=w; c.height=h;
    const ctx=c.getContext('2d',{willReadFrequently:true}); ctx.drawImage(src,0,0);
    const column=ctx.getImageData(w / 2,0,1,h).data;
    let top=0;
    while (top<h && column[top*4+3]<128) top++;
    const head=top ? ctx.getImageData(0,0,w,top).data : null;
    const hasPortrait=head?.some((value,index)=>index%4===3 && value>200) || false;
    const backdropAlpha=ctx.getImageData(w*.78,top/2,1,1).data[3];
    const s=w/cardW, start=top+Math.round(5*s), bandHeight=Math.round(6*s);
    const left=Math.round(w*.45), right=w-Math.round(70*s);
    const band=ctx.getImageData(left,start,right-left,bandHeight).data;
    let warm=0, green=0;
    for(let i=0;i<band.length;i+=4){
      if(band[i]-band[i+2]>36 && band[i]>100)warm++;
      if(band[i+1]-band[i]>24 && band[i+1]-band[i+2]>15)green++;
    }
    const pad=Math.ceil(35*s);
    const inside=ctx.getImageData(pad,top+pad,w-2*pad,h-top-2*pad).data;
    let hash=2166136261;
    for(const v of inside)hash=Math.imul(hash^v,16777619)>>>0;
    return {w,h,top,hasPortrait,backdropAlpha,warm:warm*4/band.length,green:green*4/band.length,hash,rim:[...band]};
  },{...kind,cardW:CARD_W});
  const previewPrism=await sample({kind:'preview'});
  assert.deepEqual([previewPrism.w,previewPrism.h],[480,640]);
  assert.ok(previewPrism.top > 0 && previewPrism.hasPortrait && !previewPrism.backdropAlpha,
    'the portrait occupies the transparent area above the rim in the preview');
  await selectRim('gold');
  const previewGold=await sample({kind:'preview'});
  assert.equal(await btn('gold').getAttribute('aria-pressed'), 'true');
  assert.equal(await btn('prism').getAttribute('aria-pressed'), 'false');
  assert.ok(previewGold.warm > previewPrism.warm + .30);
  assert.ok(previewPrism.green > previewGold.green + .02);
  assert.equal(previewGold.hash, previewPrism.hash);

  const downloading=page.waitForEvent('download');
  await page.locator('#exportGo').click();
  const download=await downloading;
  const png=await fs.readFile(await download.path());
  assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  const goldPng=await sample({kind:'png',data:png.toString('base64')});
  assert.deepEqual([goldPng.w,goldPng.h],[1440,1920]);
  assert.ok(goldPng.warm > .50, 'actual download has the gold rim');
  assert.ok(goldPng.top > 0 && goldPng.hasPortrait && !goldPng.backdropAlpha,
    'the downloaded PNG keeps the portrait overhang and its transparent surroundings');

  await show();
  assert.equal(await btn('gold').getAttribute('aria-pressed'), 'true');
  await btn('prism').click();
  await page.locator('#exportCopy').click();
  await page.locator('#exportDialog').waitFor({state:'hidden'});
  const prismCopy=await sample({kind:'clipboard'});
  assert.deepEqual([prismCopy.w,prismCopy.h],[540,720]);
  assert.ok(prismCopy.green > .02 && prismCopy.warm < .30, 'actual clipboard image has wind prism reflections');
  assert.ok(prismCopy.top > 0 && prismCopy.hasPortrait && !prismCopy.backdropAlpha, 'the clipboard PNG retains the overhang');

  // Desktop localization applies to the same frame buttons on all rarities.
  await open('sOut');
  const goldLabels={zh:'金框',en:'Gold Frame',es:'Marco dorado',ja:'金の枠',ko:'금색 테두리',de:'Goldrahmen',fr:'Cadre doré',ru:'Золотая рамка','pt-br':'Moldura dourada'};
  for (const [lang,label] of Object.entries(goldLabels)) {
    await page.evaluate(lang=>SGM_I18N.setLanguage(lang), lang);
    await page.getByRole('button',{name:label,exact:true}).waitFor();
  }
  await page.keyboard.press('Escape');
  await page.evaluate(()=>SGM_I18N.setLanguage('zh'));
  const rimDifference = (a, b) => Math.max(...a.map((channel, i) => Math.abs(channel - b[i])));
  const rails = new Map([['sOut', previewPrism.rim]]);
  for (const [variant, width] of [['inDeni', 360], ['bValen', 1280], ['rVelvet', 1280]]) {
    await open(variant, width);
    assert.equal(await page.locator('#exportFrameOption').isVisible(), true);
    assert.equal(await btn('gold').getAttribute('aria-pressed'), 'true');
    const before = await sample({kind:'preview'});
    await selectRim('prism');
    const after = await sample({kind:'preview'});
    assert.equal(await btn('prism').getAttribute('aria-pressed'), 'true');
    assert.ok(before.warm > after.warm + .30, variant + ' displays a different outer rim');
    assert.ok(rimDifference(before.rim, after.rim) > 35);
    assert.equal(before.hash, after.hash, variant + ' preserves all card interior pixels');
    rails.set(variant, after.rim);
    if (variant === 'bValen') {
      const downloadingPrism = page.waitForEvent('download');
      await page.locator('#exportGo').click();
      const exported = await fs.readFile(await (await downloadingPrism).path());
      const silverPng = await sample({kind:'png',data:exported.toString('base64')});
      assert.deepEqual([silverPng.w,silverPng.h],[1440,1920]);
      assert.ok(silverPng.green > .02 && silverPng.warm < .30, 'silver card PNG has wind prism reflections');
      await show();
      assert.equal(await btn('prism').getAttribute('aria-pressed'), 'true');
    }
    await page.keyboard.press('Escape');
  }
  // Compositing at a different vertical offset can round the same color differently.
  assert.ok(rimDifference(rails.get('sOut'), rails.get('bValen')) <= 2, 'wind rims keep the same palette');
  for (const [a,b] of [['sOut','inDeni'],['sOut','rVelvet'],['inDeni','rVelvet']]) {
    assert.ok(rimDifference(rails.get(a), rails.get(b)) > 35, 'different elements show distinct prism colors');
  }
  await open('sOut');
  assert.equal(await btn('prism').getAttribute('aria-pressed'), 'true');
});

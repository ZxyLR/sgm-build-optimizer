// SGM_BROWSER_TEST=1 CHROMIUM_BIN=/path/to/chromium node --test test/mobile-fighter-picker.browser.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const http = require('node:http');
const ROOT = process.env.SGM_TEST_ROOT || path.resolve(__dirname, '..');
const { chromium } = process.env.SGM_BROWSER_TEST === '1' ? require('playwright') : {};
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};

test('mobile fighter and variant picker', {skip: process.env.SGM_BROWSER_TEST !== '1'}, async t => {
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
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_BIN || undefined});
  t.after(() => browser.close());

  async function workspace(t,width,height,lang='zh') {
    const context = await browser.newContext({viewport:{width,height},hasTouch:width<769,serviceWorkers:'block',reducedMotion:'reduce'});
    t.after(() => context.close());
    await context.addInitScript(() => {
      localStorage.setItem('sgm_intro_seen_v1','1');
      // The reference screenshot is Big Band's Dream Band, not the default fighter.
      if (sessionStorage.getItem('sgm_last_variant')===null) sessionStorage.setItem('sgm_last_variant','dBand');
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto('http://127.0.0.1:'+server.address().port+'/index.html?lang='+lang,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(l => document.querySelector('#varSel')?.value==='dBand' && window.SGM_I18N?.lang===l,lang);
    return page;
  }
  async function setPlanMode(page,mode){
    await page.evaluate(mode=>{
      const button=document.querySelector('#modeSeg button[data-v="'+mode+'"]');
      if(button && !button.classList.contains('on')) button.click();
    },mode);
    await page.waitForFunction(mode=>document.body.dataset.planMode===mode,mode);
  }
  async function open(page) {
    // 最优配点隐藏角色选择入口，选角色/变体前切到完全自定义。
    await setPlanMode(page,'custom');
    await page.locator('#openFighter').click();
    await page.locator('#fighterSheet[open] #mpVariantGrid .mp-card').first().waitFor();
  }

  // Compute the *visible* sprite ink, not the original file bounds. The source art has a
  // transparent 192x300 canvas; testing the intrinsic bitmap by itself misses the CSS crop.
  async function portraitMetrics(frame) {
    return frame.evaluate(async el => {
      const img=el.querySelector('img');
      if(!img) throw new Error('portrait unexpectedly has no image');
      await img.decode();
      const r=el.getBoundingClientRect(),p=img.getBoundingClientRect(),n=64;
      const canvas=document.createElement('canvas');canvas.width=canvas.height=n;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const css=getComputedStyle(img),nw=img.naturalWidth,nh=img.naturalHeight;
      let w=p.width,h=p.height,x=p.left-r.left,y=p.top-r.top;
      if(css.objectFit==='cover'||css.objectFit==='contain'){
        const k=(css.objectFit==='cover'?Math.max:Math.min)(p.width/nw,p.height/nh);
        w=nw*k;h=nh*k;
        const [px,py]=css.objectPosition.split(/\s+/);
        const position = (a,space) => a.endsWith('%')?parseFloat(a)*space/100:parseFloat(a)||0;
        x+=(position(px,p.width-w));y+=(position(py||px,p.height-h));
      }
      ctx.drawImage(img,x*n/r.width,y*n/r.height,w*n/r.width,h*n/r.height);
      const pixels=ctx.getImageData(0,0,n,n).data;let minX=n,minY=n,maxX=-1,maxY=-1,count=0,sx=0,sy=0;
      for(let j=0;j<n;j++)for(let i=0;i<n;i++)if(pixels[4*(j*n+i)+3]>48){
        minX=Math.min(minX,i);minY=Math.min(minY,j);maxX=Math.max(maxX,i);maxY=Math.max(maxY,j);
        count++;sx+=i+.5;sy+=j+.5;
      }
      return {width:r.width,height:r.height,top:minY/n,inkWidth:(maxX-minX+1)/n,inkHeight:(maxY-minY+1)/n,
        centerX:sx/count/n,centerY:sy/count/n,src:new URL(img.currentSrc).pathname};
    });
  }

  for (const [width,height,lang] of [[320,740,'zh'],[390,844,'de']]) {
    await t.test(width+'px '+lang+' fits visible rows and crops Big Band portraits to their tiles',async t=>{
      const page=await workspace(t,width,height,lang);
      await open(page);
      const geometry=await page.evaluate(()=>{
        const get=s=>document.querySelector(s),r=e=>e.getBoundingClientRect();
        const body=r(get('#fighterSheetContent')),sheet=r(get('#fighterSheet')),grid=r(get('#mpVariantGrid'));
        const cards=[...document.querySelectorAll('#mpVariantGrid .mp-card')].map(r);
        const top=Math.max(0,body.top,sheet.top),bottom=Math.min(innerHeight,body.bottom,sheet.bottom);
        const full=cards.filter(b=>b.top>=top-1&&b.bottom<=bottom+1&&b.left>=-1&&b.right<=innerWidth+1);
        return {full:full.length,count:cards.length,row1:cards.filter(b=>Math.abs(b.top-cards[0].top)<1).length,
          firstTop:Math.round(grid.top),width:innerWidth,scroll:document.documentElement.scrollWidth,
          sheetWidth:get('#fighterSheetContent').clientWidth,sheetScroll:get('#fighterSheetContent').scrollWidth,
          tapTargets:cards.every(b=>b.width>=44 && b.height>=44)};
      });
      t.diagnostic(JSON.stringify(geometry));
      const expectedCount=await page.locator('#varSel option').count();
      assert.ok(expectedCount>2 && geometry.count===expectedCount,'every Big Band variant from the official roster is in the grid');
      assert.ok(geometry.full >= (width===320?4:6),'not enough fully visible variants: '+JSON.stringify(geometry));
      assert.ok(geometry.row1>=2,'pocket phones should retain a usable two-column roster');
      assert.ok(geometry.scroll<=width+1 && geometry.sheetScroll<=geometry.sheetWidth+1,'no horizontal page/sheet overflow');
      assert.ok(geometry.tapTargets,'variant tap targets must be at least 44 CSS pixels');
      assert.equal(await page.locator('#mpCharStrip .mp-char').count(),18);
      const alt=page.locator('#mpVariantGrid [data-id="bBandit"]');
      for(const [frame,expected] of [[page.locator('#mpCurrent .mp-avatar'),'dBand'],[alt.locator('.mp-card-art'),'bBandit']]){
        const m=await portraitMetrics(frame);
        t.diagnostic(expected+': '+JSON.stringify(m));
        assert.match(m.src,new RegExp('/bb/'+expected+'\\.png$'),'actual variant art, not one generic fighter fallback');
        assert.ok(Math.abs(m.width-m.height)<=2,'square portrait tile');
        assert.ok(m.top<=.16 && m.inkWidth>=.75 && m.inkHeight>=.75,'artwork must fill the visible tile');
        assert.ok(Math.abs(m.centerX-.5)<=.16 && Math.abs(m.centerY-.5)<=.16,'art center should not sink to the bottom');
      }
      if(lang==='de'){
        const pack=JSON.parse(await fs.readFile(path.join(ROOT,'data/locales/de.json'),'utf8'));
        const names=Object.entries(pack.game.variants).filter(([id,name])=>name.length>15).sort((a,b)=>b[1].length-a[1].length);
        assert.ok(names.length);
        const [id,name]=names[0];
        await page.locator('#varSearch').fill(name);
        const item=page.locator('#mpVariantGrid [data-id="'+id+'"]');
        await item.waitFor();
        assert.equal(await item.locator('strong').textContent(),name);
        assert.ok((await item.getAttribute('aria-label')).includes(name),'no truncation of accessible variant name');
        const fits=await item.evaluate(el=>{
          const r=el.getBoundingClientRect(),v=el.querySelector('strong').getBoundingClientRect();
          return r.left>=-1&&r.right<=innerWidth+1&&v.left>=r.left-1&&v.right<=r.right+1;
        });
        assert.ok(fits,'long localized text remains in the variant card');
      }
    });
  }

  await t.test('roster, global search, cancel and Done isolate the optimizer from browsing', async t=>{
    const page=await workspace(t,390,844);
    // 角色选择器属于自定义模式；先把编辑状态建立在同一模式下再浏览图鉴。
    await setPlanMode(page,'custom');
    // Seed an actual user-edited existing stat. Do not rely on a pristine form to detect lost input.
    await page.locator('#move-m1 .mv-quick-points').click();
    await page.locator('#quickPointsSheet[open] button.qp-stat[data-slot="0"]').tap();
    await page.locator('#qpAffixHost .ma-option[data-stat-id="2"]').tap();
    await page.locator('#qpDone').click();
    await page.locator('#quickPointsSheet[open]').waitFor({state:'hidden'});
    const state=()=>page.evaluate(()=>({
      fighter:document.querySelector('#charSel').value,variant:document.querySelector('#varSel').value,
      session:sessionStorage.getItem('sgm_last_variant'),trigger:document.querySelector('#openFighter').getAttribute('aria-label'),
      // configLink encodes selected variant, targets, move distribution/current stats, and locks.
      config:new URL(configLink()).hash,firstStat:document.querySelector('#move-m1 select.cur').value
    }));
    const before=await state();
    assert.equal(before.firstStat,'2');
    await open(page);
    const roster=page.locator('#mpRosterToggle'),search=page.locator('#varSearch');
    assert.equal(await roster.getAttribute('aria-expanded'),'false');
    await roster.click();
    assert.equal(await roster.getAttribute('aria-expanded'),'true');
    await page.locator('#mpCharStrip [data-ch="el"]').click();
    assert.equal(await roster.getAttribute('aria-expanded'),'false');
    await page.locator('#mpVariantGrid [data-id="sOut"]').click();
    assert.equal(await page.locator('#mpVariantGrid [aria-selected="true"]').getAttribute('data-id'),'sOut');
    assert.deepEqual(await state(),before,'previewing a different fighter cannot touch saved build or optimizer');
    await search.fill('_definitely_no_sgm_variant_');
    await page.locator('#mpVariantGrid [role="status"]').waitFor();
    assert.equal(await page.locator('#mpVariantGrid .mp-card').count(),0);
    assert.equal(await search.getAttribute('role'),'searchbox');
    assert.equal(await search.getAttribute('aria-controls'),'mpVariantGrid');
    await page.locator('#varSearchClear').click();
    assert.equal(await search.inputValue(),'');
    await page.locator('#mpVariantGrid [data-id="sOut"]').waitFor();
    await search.fill('铜管盗匪');
    await page.waitForFunction(()=>document.querySelectorAll('#mpVariantGrid .mp-card').length===1);
    assert.equal(await page.locator('#mpVariantGrid .mp-card').getAttribute('data-id'),'bBandit');
    await search.press('Enter');
    await page.waitForFunction(()=>document.querySelector('#mpVariantGrid [aria-selected="true"]')?.dataset.id==='bBandit'
      && document.querySelector('#varSearch').value==='');
    assert.deepEqual(await state(),before,'search and Enter should stage, not commit');
    assert.equal(await page.evaluate(()=>document.activeElement?.dataset.id),'bBandit');
    // Arrow navigation must move focus, not commit another fighter or send keyboard focus to the body.
    const selected=page.locator('#mpVariantGrid [aria-selected="true"]');
    await selected.press('End');
    const finalId=await page.locator('#mpVariantGrid .mp-card').last().getAttribute('data-id');
    assert.equal(await page.evaluate(()=>document.activeElement?.dataset.id),finalId);
    assert.equal(await selected.getAttribute('data-id'),'bBandit');
    await page.keyboard.press('Escape');
    await page.locator('#fighterSheet').waitFor({state:'hidden'});
    assert.deepEqual(await state(),before,'cancel should preserve current fighter, inputs and persisted identity');
    await page.waitForFunction(()=>document.activeElement?.id==='openFighter');
    await open(page);
    assert.equal(await page.locator('#mpVariantGrid [aria-selected="true"]').getAttribute('data-id'),'dBand');
    await page.locator('#mpVariantGrid [data-id="bBandit"]').click();
    await page.locator('#fighterSheet button[type="submit"]').click();
    await page.locator('#fighterSheet').waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.querySelector('#varSel').value==='bBandit' && sessionStorage.getItem('sgm_last_variant')==='bBandit');
    assert.match(await page.locator('#mobileVariantName').innerText(),/铜管盗匪/);
    await page.waitForFunction(()=>document.activeElement?.id==='openFighter');
  });

  await t.test('desktop keeps native selection and desktop search without the mobile gallery',async t=>{
    const page=await workspace(t,1280,860,'en');
    await setPlanMode(page,'custom');
    assert.equal(await page.locator('#openFighter').isVisible(),false);
    assert.equal(await page.locator('#charSel').isVisible(),true);
    assert.equal(await page.locator('#varSel').isVisible(),true);
    assert.equal(await page.locator('#mobileFighterPicker').isVisible(),false);
    assert.equal(await page.locator('#varSearch').getAttribute('aria-controls'),'varHits');
    await page.locator('#varSel').selectOption('hMetal');
    await page.waitForFunction(()=>sessionStorage.getItem('sgm_last_variant')==='hMetal');
    await page.locator('#varSearch').fill('Brass Bandit');
    await page.locator('#varHits button').first().waitFor();
    await page.locator('#varSearch').press('Enter');
    await page.waitForFunction(()=>document.querySelector('#varSel').value==='bBandit');
    assert.equal(await page.locator('#fighterSheet').isVisible(),false);
  });
});

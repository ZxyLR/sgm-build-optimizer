// Regression: a light-dismiss gesture belongs to the inner layer until its
// compatibility click has finished, not to the controls revealed by dismissal.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const http=require('node:http');
const root=process.env.SGM_TEST_ROOT||path.resolve(__dirname,'..');
test('one gesture dismisses one layer of the mobile editor',{skip:process.env.SGM_BROWSER_TEST!=='1'},async t=>{
  const {chromium}=require('playwright');
  const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp'};
  const server=http.createServer(async(req,res)=>{
    try {
      const f=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
      if(!f.startsWith(root+path.sep)) return res.writeHead(403).end();
      const data=await fs.readFile(f);res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'}).end(data);
    } catch {res.writeHead(404).end();}
  });
  await new Promise((r,j)=>server.once('error',j).listen(0,'127.0.0.1',r));t.after(()=>server.close());
  const b=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined});t.after(()=>b.close());
  async function setup(t,custom=false) {
    const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce',serviceWorkers:'block'});
    t.after(()=>ctx.close());
    await ctx.addInitScript(()=>localStorage.setItem('sgm_intro_seen_v1','1'));
    const p=await ctx.newPage();p.setDefaultTimeout(5000);await p.goto('http://127.0.0.1:'+server.address().port+'/index.html?lang=zh');
    await p.waitForFunction(()=>document.querySelector('#move-m1 .mv-pick')?.options.length>1);
    if(custom) await p.locator('#modeSeg [data-v=custom]').tap();
    return p;
  }
  for(const [title,row,trigger,panel,sameControl] of [
    ['affix','m1','.qp-stat[data-slot="0"]','.ma-picker','#qpDone'],
    ['skill','m1','#qpChangeSkill','.ms-picker','#qpCancel'],
    ['guest','guest','#qpChangeSkill','.ms-picker','#qpNext'],
    ['bulk copy','m1','#qpCopy','#qpCopyHost > .qp-copy','#qpCancel'],
  ]) {
    await t.test(title+': outside tap cannot save, cancel, change move or lose a draft',async t=>{
      const p=await setup(t,title==='guest'||title==='skill'); // 更换招式按钮只在完全自定义中提供
      const target=row==='guest'?'#movesBox .mv.guest':'#move-m1';
      const inp=p.locator(target+' .pt').first(),orig=await inp.inputValue();
      await p.locator(target+' .mv-quick-points').tap();
      const slot=p.locator('#qpSlot1');
      const value=orig==='1'?'2':'1';
      await slot.fill(value);
      const at=await p.locator('#qpProgress').textContent();
      await p.locator('#quickPointsSheet '+trigger).tap();
      const opened=p.locator('#quickPointsSheet '+panel);
      await opened.waitFor();
      const box=await opened.boundingBox();
      assert.ok(box.y>=4,'fixture has a reachable backdrop');
      const point={x:Math.round(box.x+box.width/2),y:Math.max(1,Math.round(box.y-6))};
      await p.evaluate(()=>{
        window.dismissLeaks=[];const leaked=e=>window.dismissLeaks.push(e.type);
        for(const type of ['pointerdown','pointerup','touchstart','touchend','click']) document.addEventListener(type,leaked,{once:true,capture:true});
      });
      await p.touchscreen.tap(point.x,point.y);
      await p.locator('#qpMain').waitFor();
      assert.equal(await slot.inputValue(),value);
      assert.deepEqual(await p.evaluate(()=>window.dismissLeaks),[],'backdrop gesture never reached page handlers');
      // Some WebViews send a second compatibility click to whichever control
      // was revealed after pointerup. It does NOT have another pointerdown.
      await p.locator(sameControl).evaluate((el,point)=>el.dispatchEvent(new MouseEvent('click',
        {detail:1,bubbles:true,cancelable:true,clientX:point.x,clientY:point.y})),point);
      assert.equal(await p.locator('#quickPointsSheet[open]').count(),1,'no accidental save/cancel');
      assert.equal(await p.locator('#qpProgress').textContent(),at,'no accidental neighbor navigation');
      assert.equal(await inp.inputValue(),orig,'no automatic canonical write');
      assert.equal(await slot.inputValue(),value);
      // No debounce: an immediately following real tap operates normally.
      await p.locator('#qpDone').tap();
      assert.equal(await inp.inputValue(),value);
      assert.equal(await p.locator('#quickPointsSheet[open]').count(),0);
    });
  }
  await t.test('standalone guest backdrop does not open the editor underneath it',async t=>{
    const p=await setup(t,true);
    const row=p.locator('#movesBox .mv.guest');
    const open=row.locator('.mv-skill-trigger');
    await open.tap();
    const picker=p.locator('#mobileSkillSheet[open] .ms-picker');
    const r=await picker.boundingBox();assert.ok(r&&r.y>=5);
    const x=r.x+r.width/2,y=r.y-5;
    await p.touchscreen.tap(x,y);
    assert.equal(await p.locator('dialog[open]').count(),0);
    await row.locator('.mv-quick-points').evaluate((el,[x,y])=>el.dispatchEvent(new MouseEvent('click',
      {clientX:x,clientY:y,bubbles:true,cancelable:true,detail:1})),[x,y]);
    assert.equal(await p.locator('dialog[open]').count(),0);
    await row.locator('.mv-quick-points').tap();
    assert.ok(await p.locator('#quickPointsSheet[open] #qpMain').isVisible());
  });
  await t.test('Escape and native close requests back out of only the visible layer',async t=>{
    const p=await setup(t,true);
    await p.locator('#move-m1 .mv-quick-points').tap();
    await p.locator('#qpSlot1').fill('7');
    for(const [trigger,kind] of [['#qpChangeSkill','escape'],['.qp-stat[data-slot="0"]','native'],['#qpCopy','native']]){
      await p.locator('#quickPointsSheet '+trigger).tap();
      if(kind==='escape')await p.keyboard.press('Escape');
      else await p.locator('#quickPointsSheet').evaluate(d=>d.requestClose());
      assert.equal(await p.locator('#quickPointsSheet[open] #qpMain').isVisible(),true);
      assert.equal(await p.locator('#qpSlot1').inputValue(),'7');
    }
    await p.locator('#qpCancel').tap();
    assert.notEqual(await p.locator('#move-m1 .pt').first().inputValue(),'7');
  });
});

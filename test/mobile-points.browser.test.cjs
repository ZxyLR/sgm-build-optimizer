// Real input, layout and transaction regressions. Set CHROMIUM_BIN or install Playwright Chromium.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const ROOT = process.env.SGM_TEST_ROOT || path.resolve(__dirname,'..');
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};

test('quick points on the optimizer', {skip:process.env.SGM_BROWSER_TEST!=='1'},async t=>{
  const {chromium}=require('playwright');
  const server=http.createServer(async(req,res)=>{
    try {
      const file=path.resolve(ROOT,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
      if(!file.startsWith(ROOT+path.sep)){res.writeHead(403).end();return;}
      const body=await fs.readFile(file);
      res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(body);
    } catch {res.writeHead(404).end();}
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined});
  t.after(()=>browser.close());
  async function workspace(t,width,height,lang='en'){
    const context=await browser.newContext({viewport:{width,height},hasTouch:width<769,reducedMotion:'reduce',serviceWorkers:'block'});
    t.after(()=>context.close());
    await context.addInitScript(()=>localStorage.setItem('sgm_intro_seen_v1','1'));
    const page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    t.after(()=>assert.deepEqual(errors,[],'no uncaught errors on this path'));
    page.setDefaultTimeout(7000);
    await page.goto('http://127.0.0.1:'+server.address().port+'/index.html?lang='+lang,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(id=>window.SGM_I18N?.lang===id && document.querySelector('#move-m5 .mv-pick')?.options.length>1,lang);
    return page;
  }
  // 最优配点隐藏招式选择入口，需要换招的用例先切到完全自定义。
  async function setPlanMode(page,mode){
    await page.evaluate(mode=>{
      const button=document.querySelector('#modeSeg button[data-v="'+mode+'"]');
      if(button && !button.classList.contains('on')) button.click();
    },mode);
    await page.waitForFunction(mode=>document.body.dataset.planMode===mode,mode);
  }
  const read=page=>page.evaluate(()=>[...document.querySelectorAll('#movesBox > .mv')].map(row=>({
    id:row.id,skill:row.querySelector('.mv-pick').value,
    points:[...row.querySelectorAll('.pt')].map(x=>x.value),
    stats:[...row.querySelectorAll('.cur')].map(x=>x.value),
    locks:[...row.querySelectorAll('.hard')].map(x=>x.getAttribute('aria-pressed'))
  })));
  const sheet=page=>page.locator('#quickPointsSheet[open]');
  const slot=(page,i)=>sheet(page).locator('.qp-input[data-slot="'+i+'"]');
  const inputs=page=>sheet(page).locator('.qp-input').evaluateAll(es=>es.map(e=>e.value));
  const statButton=(page,i)=>sheet(page).locator('button.qp-stat[data-slot="'+i+'"]');
  const affixes=page=>sheet(page).locator('#qpAffixHost .ma-picker');
  const option=(page,id)=>affixes(page).locator('.ma-option[data-stat-id="'+id+'"]');
  const noSoftKeyboard=page=>page.evaluate(()=>!document.activeElement.matches('input,textarea,[contenteditable=true]'));
  async function chooseAffix(page,i,id){
    await statButton(page,i).tap();
    await option(page,id).tap();
    await sheet(page).locator('#qpMain').waitFor();
  }
  async function open(page,id='move-m1'){
    await page.locator('#'+id+' .mv-quick-points').click();
    await slot(page,0).waitFor();
  }
  async function close(page,button='#qpCancel'){
    await sheet(page).locator(button).click();
    await page.locator('#quickPointsSheet[open]').waitFor({state:'hidden'});
  }
  async function clearAllPoints(page){
    for(const id of ['move-m1','move-m2','move-m3','move-m4','move-m5','move-g']){
      await open(page,id);
      for(let i=0;i<3;i++){
        if(!await sheet(page).locator('button.qp-stat[data-slot="'+i+'"]').isVisible()) continue;
        const lock=sheet(page).locator('.qp-lock[data-slot="'+i+'"]');
        if(await lock.getAttribute('aria-pressed')==='true') await lock.tap();
        await chooseAffix(page,i,'');
      }
      await sheet(page).locator('#qpRowClearBtn').tap();
      await close(page,'#qpDone');
    }
  }
  async function enter(page,points){
    for(const [i,v] of points.entries()) await slot(page,i).fill(v);
  }
  const recipient=(page,id)=>sheet(page).locator('#qpCopyTargets input[data-target-id="'+id+'"]');
  const expected=(before,byId)=>before.map(row=>({...row,points:byId[row.id]||row.points}));

  for(const [width,height,lang] of [[320,640,'de'],[360,740,'zh'],[390,844,'en']]){
    await t.test(width+'px: compact rows, readable tap targets and bounded sheet',async t=>{
      const page=await workspace(t,width,height,lang);
      const rows=page.locator('#movesBox > .mv:not(.guest)');
      assert.equal(await rows.count(),5);
      assert.equal(await rows.locator('.mv-quick-points:visible').count(),5);
      assert.equal(await rows.locator('.pt:visible').count(),0);
      assert.equal(await rows.locator('.mv-drag-handle:visible').count(),0,'最优配点隐藏拖动把手');
      // Measure coordinates inside the actual scrollport, not document-relative
      // row heights: the persistent workflow buttons cover part of a phone.
      await page.locator('#movesPanel').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
      const layout=await page.evaluate(()=>{
        const rect=el=>el.getBoundingClientRect(),panel=rect(document.querySelector('#movesPanel'));
        const rows=[...document.querySelectorAll('#movesBox > .mv:not(.guest)')];
        return {viewportWidth:innerWidth,docWidth:document.documentElement.scrollWidth,top:Math.max(0,panel.top),
          bottom:Math.min(innerHeight,panel.bottom,rect(document.querySelector('#workflowActions')).top),
          metrics:rows.map(row=>{
            const r=rect(row),q=rect(row.querySelector('.mv-quick-points')),nm=rect(row.querySelector('.nm')),grip=rect(row.querySelector('.mv-drag-handle'));
            return {top:r.top,bottom:r.bottom,qW:q.width,qH:q.height,pW:nm.width,pH:nm.height,gW:grip.width,gH:grip.height};
          })};
      });
      assert.ok(layout.docWidth<=layout.viewportWidth+1,'page does not scroll sideways');
      for(const r of layout.metrics){
        assert.ok(r.qW>=40&&r.qH>=40,'quick point button should be a finger-sized target: '+JSON.stringify(r));
        assert.ok(r.pW>=24&&r.pH>=8,'the slot label stays visible: '+JSON.stringify(r));
        assert.ok(r.gW===0&&r.gH===0,'fixed mode hides the unused drag grip: '+JSON.stringify(r));
      }
      assert.equal(await page.locator('#movesBox .mv-frame-btn:visible').count(),0,'最优配点不显示招式图标');
      if(width===360) assert.ok(layout.metrics[0].top>=layout.top-1&&layout.metrics[4].bottom<=layout.bottom+1,
        'all five regular moves should fit between the points header and bottom actions: '+JSON.stringify(layout));
      if(width===320){
        assert.equal(await page.locator('#mobileResetDefault,#mobileClearPointInputs,#openResults').count(),0,'主屏配点页不再渲染均分、清空和结果按钮');
        assert.equal(await page.locator('#movesPanel .points-heading').count(),0,'顶部不再保留空的点数标题/操作容器');
        const topRow=await page.evaluate(()=>{
          const rect=s=>document.querySelector(s).getBoundingClientRect();
          const obj=rect('#mobileObjective');
          return {innerW:innerWidth,objRight:obj.right,objTop:obj.top,overflow:document.documentElement.scrollWidth-innerWidth};
        });
        assert.ok(topRow.objRight<=topRow.innerW+1&&topRow.overflow<=1,'short portrait keeps the objective row inside the viewport: '+JSON.stringify(topRow));
      }
      await open(page);
      assert.equal(await sheet(page).locator('.qp-input:visible').count(),3);
      assert.ok(await page.evaluate(()=>!document.activeElement.matches('input,textarea,[contenteditable="true"]')),'opening the editor must not summon the keyboard');
      const fits=await sheet(page).evaluate(async el=>{
        // showModal can resolve just before Chromium paints its sheet entrance,
        // even with the short prefers-reduced-motion duration.
        await Promise.all(el.getAnimations().map(a=>a.finished));
        const r=el.getBoundingClientRect(), v=window.visualViewport;
        return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,w:v.width,h:v.height,cw:el.clientWidth,sw:el.scrollWidth};
      });
      assert.ok(fits.left>=-1&&fits.right<=fits.w+1&&fits.top>=-1&&fits.bottom<=fits.h+1&&fits.sw<=fits.cw+1,
        'sheet fits the phone viewport at '+width+': '+JSON.stringify(fits));
      assert.ok(await sheet(page).locator('#qpDone').isVisible());
      assert.ok(await sheet(page).locator('.qp-quick-chips').evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'quick values fit without horizontal scrolling');
      assert.ok(await sheet(page).locator('.qp-summary #qpRowClearBtn').isVisible());
      await close(page);
    });
  }

  await t.test('extra target shortcuts round halves and use the individual limits across modes',async t=>{
    const page=await workspace(t,360,740,'zh');
    const action=(id,op)=>page.locator('[aria-controls="'+id+'"][data-target-action="'+op+'"]');
    const buttons=page.locator('.target-actions button:visible');
    assert.equal(await buttons.count(),20);
    await page.locator('#reqAccuracy').fill('25');
    await action('reqAccuracy','half').tap();
    assert.equal(await page.evaluate(()=>collect().reqAccuracy),13);
    await action('reqAccuracy','max').tap();
    assert.equal(await page.evaluate(()=>collect().reqAccuracy),50);
    await action('inlineCrTarget','max').tap();
    assert.equal(await page.evaluate(()=>collect().crTarget),100);
    await action('inlineCrTarget','half').tap();
    assert.equal(await page.locator('#crSeg button.on').getAttribute('data-v'),'custom');
    assert.equal(await page.evaluate(()=>collect().crTarget),50);
    await page.locator('#objectiveSeg [data-v=defense]').tap();
    assert.equal(await buttons.count(),16);
    await page.locator('#critResTarget').fill('0');
    await action('critResTarget','max').tap();
    assert.equal(await page.locator('#noCritRes').isChecked(),false);
    assert.equal(await page.locator('#critResTarget').inputValue(),'100');
    await setPlanMode(page,'custom');
    await page.locator('#openSettings').tap();
    await action('defReqAtk','max').tap();
    assert.equal(await page.locator('#defReqAtk').inputValue(),'300');
    await action('defReqAtk','half').tap();
    assert.equal(await page.locator('#defReqAtk').inputValue(),'150');
  });

  await t.test('inline custom targets survive covered effects and shortcut editing',async t=>{
    const page=await workspace(t,390,844,'zh');
    await page.locator('#inlineCrTarget').fill('75');
    await page.locator('#inlineCrTarget').blur();
    await page.locator('#inlinePieTarget').fill('36');
    await page.locator('#inlinePieTarget').blur();
    await page.locator('#reqAccuracy').fill('25');
    await page.locator('#reqCooldown').fill('10');
    assert.deepEqual(await page.evaluate(()=>[collect().crTarget,collect().pierceTarget,collect().reqAccuracy,collect().reqCooldown]),[75,36,25,10]);
    for(const [input,wrap,effect,value] of [['#inlineCrTarget','#inlineCrWrap','#precision','75'],['#inlinePieTarget','#inlinePieWrap','#deadeye','36']]){
      await page.locator(effect).check();
      assert.equal(await page.locator(input).isDisabled(),true,'covered target is disabled');
      assert.equal(await page.locator(wrap).getAttribute('data-overridden'),'true');
      assert.equal(await page.locator(wrap+' button:disabled').count(),2);
      await page.locator(effect).uncheck();
      assert.equal(await page.locator(wrap+' button:disabled').count(),0);
      assert.equal(await page.locator(input).isDisabled(),false);
      assert.equal(await page.locator(input).inputValue(),value);
    }
    await setPlanMode(page,'custom');
    await page.locator('#openSettings').tap();
    await page.locator('#settingsSheet[open]').waitFor();
    assert.equal(await page.locator('#crSeg button.on').getAttribute('data-v'),'custom');
    assert.equal(await page.locator('#crCust').inputValue(),'75');
    assert.equal(await page.locator('#pieSeg button.on').getAttribute('data-v'),'custom');
    assert.equal(await page.locator('#pieCust').inputValue(),'36');
    await page.locator('#settingsSheet .sheet-head button').tap();
    await setPlanMode(page,'fixed');
    assert.deepEqual(await page.evaluate(()=>[collect().crTarget,collect().pierceTarget]),[75,36]);
    await page.locator('#objectiveSeg [data-v=defense]').tap();
    assert.equal(await page.locator('#attackFields').evaluate(el=>el.classList.contains('hidden')),true);
  });

  await t.test('mobile results can filter to changed lines without changing the plan',async t=>{
    const page=await workspace(t,390,844,'zh');
    assert.match(await page.locator('#calcBtn').innerText(),/现有点数/);
    await open(page);
    await chooseAffix(page,0,'9');
    await close(page,'#qpDone');
    assert.match(await page.locator('#calcBtn').innerText(),/1\/18/);
    await page.locator('#calcBtn').tap();
    const toggle=page.locator('#resultsSheet[open] #togglePlanRows');
    await toggle.waitFor();
    const chips=page.locator('#planBox .chip:visible');
    assert.equal(await chips.count(),1);
    assert.match(await chips.innerText(),/生命.*攻击/s);
    const snapshot=await page.evaluate(()=>JSON.stringify(lastChart.r));
    await toggle.tap();
    assert.equal(await chips.count(),18);
    await toggle.tap();
    assert.equal(await chips.count(),1);
    assert.equal(await page.evaluate(()=>JSON.stringify(lastChart.r)),snapshot);
    await page.locator('#resultsSheet .sheet-head button').tap();
    await clearAllPoints(page);
    assert.match(await page.locator('#calcBtn').innerText(),/自动配点/);
    await page.locator('#calcBtn').tap();
    await page.locator('#resultsSheet[open] #outTag[data-feasible=yes]').waitFor();
    assert.equal(await chips.count(),18);
    assert.equal(await toggle.isVisible(),false);
  });

  await t.test('mobile prefills recorded points and clears a row from the quick-points editor',async t=>{
    const page=await workspace(t,390,800,'zh');
    const ordinary=page.locator('#move-m1 .mv-points-values'), guest=page.locator('#move-g .mv-points-values');
    assert.equal(await ordinary.innerText(),'5 / 5 / 4');
    assert.equal(await guest.innerText(),'8 / 6 / 5');
    const presets=[...Array.from({length:5},()=>[5,5,4]),[8,6,5]];
    const readPoints=()=>page.evaluate(()=>collect().moves.map(r=>r.pts));
    assert.deepEqual(await readPoints(),presets);
    assert.equal(await page.locator('#mobileResetDefault,#mobileClearPointInputs,#mobileActionBanner,#mobileSaveNameDialog').count(),0);
    await page.locator('#calcBtn').tap();
    const result=page.locator('#resultsSheet[open]');
    await result.locator('#outTag[data-feasible="yes"]').waitFor();
    assert.equal(await page.locator('#openResults').count(),0,'结果面板由计算自动弹出，不再需要顶部结果按钮');
    assert.deepEqual(await page.evaluate(()=>lastChart.r.plan.concat([lastChart.r.guest.arr]).map(r=>r.map(x=>x[1]))),presets);
    await result.locator('.sheet-head button').tap();
    await open(page);
    assert.deepEqual(await inputs(page),['5','5','4']);
    await chooseAffix(page,0,'0');
    await sheet(page).locator('.qp-lock[data-slot="0"]').tap();
    await close(page,'#qpDone');
    await open(page);
    const lock=sheet(page).locator('.qp-lock[data-slot="0"]');
    assert.equal(await lock.getAttribute('aria-pressed'),'true');
    await lock.tap();
    await chooseAffix(page,0,'');
    await sheet(page).locator('#qpRowClearBtn').tap();
    await close(page,'#qpDone');
    assert.deepEqual(await readPoints(),[[null,null,null],[5,5,4],[5,5,4],[5,5,4],[5,5,4],[8,6,5]]);
    assert.equal(await ordinary.innerText(),'自动配点');
    assert.equal(await guest.innerText(),'8 / 6 / 5');
    assert.equal((await read(page))[0].stats[0],'');
    assert.equal((await read(page))[0].locks[0],'false');
    await clearAllPoints(page);
    assert.deepEqual(await readPoints(),Array.from({length:6},()=>[null,null,null]));
    assert.equal(await ordinary.innerText(),'自动配点');
    assert.equal(await guest.innerText(),'自动配点');
    await page.locator('#modeSeg [data-v=custom]').tap();
    assert.equal(await page.locator('#mobileClearPointInputs').count(),0,'custom mode also omits the removed clear action');
    await page.locator('#modeSeg [data-v=fixed]').tap();
    assert.deepEqual(await readPoints(),Array.from({length:6},()=>[null,null,null]));
  });

  await t.test('automatic, point-only, affix-only and mixed inputs stay distinct through edits and clearing',async t=>{
    const page=await workspace(t,390,740,'zh');
    const ordinary=page.locator('#move-m1 .mv-points-values'), guest=page.locator('#move-g .mv-points-values');
    const readOptions=()=>page.evaluate(()=>{
      const {mode,coverage,moves}=collect(); return {mode,coverage,pts:moves[0].pts,cur:moves[0].cur};
    });
    await clearAllPoints(page);
    assert.equal(await ordinary.innerText(),'自动配点');
    assert.equal(await guest.innerText(),'自动配点');
    assert.deepEqual(await readOptions(),{mode:'fixed',coverage:'empty',pts:[null,null,null],cur:null});
    await open(page,'move-g');
    assert.deepEqual(await inputs(page),['','','']);
    assert.equal(await sheet(page).locator('#qpSum').innerText(),'19');
    await close(page);
    await open(page);
    assert.deepEqual(await sheet(page).locator('.qp-input').evaluateAll(es=>es.map(e=>e.placeholder)),['—','—','—']);
    assert.equal(await sheet(page).locator('#qpSum').innerText(),'14');
    await slot(page,0).fill('0');
    await close(page,'#qpDone');
    assert.equal(await ordinary.innerText(),'0 / — / —');
    assert.equal(await guest.innerText(),'自动配点','another row does not switch the Guest out of auto');
    assert.deepEqual(await readOptions(),{mode:'fixed',coverage:'partial',pts:[0,null,null],cur:null});
    await open(page);
    await chooseAffix(page,0,'0');
    await close(page,'#qpDone');
    assert.deepEqual(await readOptions(),{mode:'retake',coverage:'partial',pts:[0,null,null],cur:[0,null,null]});
    await open(page);
    await slot(page,0).fill('');
    await close(page,'#qpDone');
    assert.equal(await ordinary.innerText(),'自动配点');
    assert.deepEqual(await readOptions(),{mode:'retake',coverage:'partial',pts:[null,null,null],cur:[0,null,null]});
    await open(page);
    await chooseAffix(page,0,'');
    await close(page,'#qpDone');
    assert.deepEqual(await readOptions(),{mode:'fixed',coverage:'empty',pts:[null,null,null],cur:null});
    assert.equal(await ordinary.innerText(),'自动配点');
  });

  for(const width of [320,390]) {
    await t.test(width+'px: calculate a partly recorded move directly, preserving blanks, zero and locks',async t=>{
      const page=await workspace(t,width,740,'zh'),prompts=[];
      page.on('dialog',async d=>{prompts.push(d.message());await d.dismiss();});
      assert.equal(await page.locator('#planSource:visible,#buildSource:visible').count(),0);
      if(width===320){
        await page.locator('#inlineCrTarget').fill('0');
        await page.locator('#inlineCrTarget').blur();
        await page.locator('#inlinePieTarget').fill('0');
        await page.locator('#inlinePieTarget').blur();
        await page.locator('#reqAccuracy').fill('1');
      } // 390px keeps the default full crit and pierce goals.
      await clearAllPoints(page);
      await open(page);
      assert.deepEqual(await inputs(page),['','','']);
      await chooseAffix(page,0,'0');
      await slot(page,0).fill('0'); // a real recorded zero must not become a missing value
      await sheet(page).locator('.qp-lock[data-slot="0"]').tap();
      await close(page,'#qpDone');
      const entered=await read(page),first=entered[0];
      assert.deepEqual(first.points,['0','','']);
      assert.deepEqual(first.stats,['0','','']);
      assert.deepEqual(first.locks,['true','false','false']);
      await page.locator('#calcBtn').tap();
      const result=page.locator('#resultsSheet[open]');
      await result.locator('#out[data-cost-scope=entered] [data-recommended]').first().waitFor({timeout:65000});
      assert.ok(await result.locator('#exportPng').isEnabled());
      assert.equal(await result.locator('#retakeMinimum').getAttribute('data-cost'),'0');
      assert.match(await result.locator('#retakeMinimum').innerText(),/已录入/);
      assert.equal(await page.evaluate(()=>lastRetake.selectedPlan.feasible),true);
      assert.equal(await result.locator('#planBox .chip:not([data-recommended])').count(),1);
      assert.deepEqual(await read(page),entered);
      assert.deepEqual(prompts,[]);
      await result.locator('.sheet-head button').tap();
      // Same state codec used by the share button; open in a genuinely new page
      // without using the autosave as the oracle for unknown or zero values.
      const shared=await page.evaluate(()=>configLink());
      const reloaded=await page.context().newPage();
      await reloaded.goto(shared,{waitUntil:'domcontentloaded'});
      await reloaded.waitForFunction(()=>document.body.dataset.inputCoverage==='partial');
      await reloaded.locator('#resultsSheet[open] #out[data-cost-scope=entered] [data-recommended]').first().waitFor({timeout:65000});
      await reloaded.locator('#resultsSheet[open] .sheet-head button').tap();
      assert.deepEqual(await read(reloaded),entered);
      await open(reloaded);
      assert.deepEqual(await inputs(reloaded),['0','','']);
      await slot(reloaded,0).fill('5');
      await close(reloaded);
      assert.deepEqual(await read(reloaded),entered,'browsing and cancelling keep the shared input intact');
    });
  }

  await t.test('mobile workspace exposes 3-pill summaries, quick fill, inline conditions and the extra-target divider',async t=>{
    const page=await workspace(t,390,844,'zh');
    assert.equal(await page.locator('#movesBox > .mv:not(.guest) .mv-label:visible').count(),0,'最优配点不显示招式名');
    assert.equal(await page.locator('#movesBox .mv-pill:visible').count(),18);
    assert.equal((await page.locator('#move-m1 .mv-pill').first().innerText()).replace(/\s+/g,' '),'5 +词条');
    assert.equal(await page.locator('#mobileColHead').count(),0,'最优配点不显示槽位与合计列头');
    assert.equal(await page.locator('#movesPanel').getByText('合计',{exact:true}).count(),0);
    await page.locator('#move-m1 .mv-pill[data-pill-slot="1"]').tap();
    await slot(page,0).waitFor();
    assert.equal(await sheet(page).locator('.qp-field[data-focused="true"] .qp-input').getAttribute('data-slot'),'1');
    assert.equal(await sheet(page).locator('#qpSlotStrip .qp-strip-pill').count(),6);
    await sheet(page).locator('#qpQuickBar .qp-qchip[data-qval="7"]').tap();
    assert.deepEqual(await inputs(page),['5','7','4']);
    assert.equal(await sheet(page).locator('.qp-field[data-focused="true"] .qp-input').getAttribute('data-slot'),'2');
    await sheet(page).locator('#qpPresetBtn').tap();
    assert.deepEqual(await inputs(page),['5','5','4']);
    await sheet(page).locator('#qpRowClearBtn').tap();
    assert.deepEqual(await inputs(page),['','','']);
    await close(page);
    assert.deepEqual((await read(page))[0].points,['5','5','4'],'cancelling the quick editor keeps the live points');
    await open(page);
    await chooseAffix(page,0,'0');
    await chooseAffix(page,1,'8');
    const preview=await sheet(page).locator('#qpStatPreview').innerText();
    assert.match(preview,/攻击 21%/);
    assert.match(preview,/格挡 18%/,'格挡效率 shows its percentage');
    await close(page);
    await clearAllPoints(page);
    assert.equal(await page.locator('#mobileResetDefault,#mobileClearPointInputs,#mobileActionBanner').count(),0);
    await open(page);
    await sheet(page).locator('#qpPresetBtn').tap();
    await close(page,'#qpDone');
    assert.deepEqual((await read(page))[0].points,['5','5','4'],'每个招式仍可在快速配点里用平均预设恢复默认点数');
    const divider=await page.evaluate(()=>{
      const el=document.querySelector('.inline-targets-heading');
      if(!el) return null;
      const r=el.getBoundingClientRect(),cs=getComputedStyle(el);
      const before=getComputedStyle(el,'::before'),after=getComputedStyle(el,'::after');
      return {text:el.textContent.trim(),display:cs.display,w:r.width,h:r.height,
        before:before.content,after:after.content,beforeW:before.width,afterW:after.width};
    });
    assert.equal(divider?.text,'额外目标属性');
    assert.equal(divider?.display,'flex');
    assert.equal(divider?.before,'""');
    assert.equal(divider?.after,'""');
    assert.ok(divider?.w>100&&divider?.h>0,'divider label sits centered between two line segments: '+JSON.stringify(divider));
    await page.locator('#noCrit').check();
    assert.equal(await page.locator('#crSeg button.on').getAttribute('data-v'),'none');
    await page.locator('#noCrit').uncheck();
    assert.equal(await page.locator('#crSeg button.on').getAttribute('data-v'),'full','unchecking no-crit restores full crit');
    await page.locator('#tree').uncheck();
    await page.locator('#tree').check();
    assert.equal(await page.locator('#tree').isChecked(),true);
    await page.locator('#precision').check();
    assert.equal(await page.locator('#precision').isChecked(),true);
    await page.locator('#objectiveSeg [data-v="defense"]').tap();
    await page.waitForTimeout(20);
    assert.equal(await page.locator('#resTarget').inputValue(),'50');
    await page.locator('#resTarget').fill('40');
    assert.equal(await page.evaluate(()=>collect().resTarget),40);
    await page.locator('#resTarget').fill('0');
    assert.equal(await page.evaluate(()=>collect().resTarget),0);
    await page.locator('#objectiveSeg [data-v="attack"]').tap();
    await page.waitForTimeout(20);
    await page.locator('#modeSeg [data-v="custom"]').tap();
    await page.waitForTimeout(50);
    assert.equal(await page.locator('#mobileColHead').count(),0,'自定义模式同样不显示列头');
    assert.deepEqual(await page.locator('#move-m1 .mv-frame-btn').evaluate(el=>{const r=el.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)];}),[68,68],'自定义招式图标放大一倍');
    const nameLayout=await page.locator('#move-m1').evaluate(row=>{
      const art=row.querySelector('.mv-frame-btn').getBoundingClientRect(),trig=row.querySelector('.mv-skill-trigger'),r=trig.getBoundingClientRect(),pts=row.querySelector('.mv-quick-points').getBoundingClientRect();
      return {art:{left:art.left,right:art.right,bottom:art.bottom},trig:{left:r.left,right:r.right,top:r.top,w:r.width,h:r.height},
        font:parseFloat(getComputedStyle(trig).fontSize),clipped:trig.scrollWidth>trig.clientWidth+1||trig.scrollHeight>trig.clientHeight+1,
        ptsLeft:pts.left,rowW:row.getBoundingClientRect().width,rowSW:row.scrollWidth};
    });
    assert.ok(nameLayout.trig.left>=nameLayout.art.left-1&&nameLayout.trig.right<=nameLayout.art.right+1,
      '自定义招式名位于技能图标正下方: '+JSON.stringify(nameLayout));
    assert.ok(nameLayout.trig.top>=nameLayout.art.bottom-1&&nameLayout.trig.top-nameLayout.art.bottom<=2,
      '招式名紧挨技能图标: '+JSON.stringify(nameLayout));
    assert.ok(nameLayout.font>=10&&nameLayout.font<=11.5,'招式名字号缩小: '+JSON.stringify(nameLayout));
    assert.equal(nameLayout.clipped,false,'常用四字招式名在图标下方完整显示: '+JSON.stringify(nameLayout));
    assert.ok(nameLayout.ptsLeft>=nameLayout.trig.right+3&&nameLayout.rowSW<=nameLayout.rowW+1,
      '图标下的招式名与点数控件不重叠、不撑宽行: '+JSON.stringify(nameLayout));
    assert.equal(await page.locator('.inline-targets-heading').isVisible(),false,'自定义模式的设置面板保留原有额外属性标题，不重复显示内联分隔线');
    assert.deepEqual(await page.locator('#move-m1 .pt').evaluateAll(es=>es.map(e=>e.value)),['5','5','4']);
  });

  await t.test('custom mode clears a row to automatic points and exports the solved card',async t=>{
    const page=await workspace(t,390,844,'zh');
    await page.locator('#modeSeg [data-v="custom"]').tap();
    await page.waitForFunction(()=>document.body.dataset.planMode==='custom' && lastChart?.custom);
    await open(page);
    await sheet(page).locator('#qpRowClearBtn').tap();
    assert.equal(await sheet(page).locator('#qpSumLabel').innerText(),'自动配点');
    assert.equal(await sheet(page).locator('#qpSum').innerText(),'14');
    await close(page,'#qpDone');
    assert.equal(await page.locator('#move-m1 .mv-points-values').innerText(),'自动配点');
    assert.equal(await page.locator('#move-m1 .mv-row-total').innerText(),'自动');
    assert.equal(await page.locator('#move-m1 .mv-pill-val').first().innerText(),'自动');
    await page.waitForFunction(()=>lastChart?.custom && lastChart.r.feasible && lastChart.r.plan?.[0]?.length===3 &&
      lastChart.r.plan[0].reduce((s,p)=>s+p[1],0)===14,undefined,{timeout:15000});
    const livePlan=await page.evaluate(()=>lastChart.r.plan);
    await page.locator('#mobileCustomExport').tap();
    await page.waitForFunction(()=>document.querySelector('#exportDialog').open && exportSelection?.chart?.r?.plan,undefined,{timeout:15000});
    const exported=await page.evaluate(()=>exportSelection.chart.r.plan);
    assert.deepEqual(exported,livePlan,'mobile export uses the auto-allocated plan');
    const overview=await page.evaluate(()=>{
      const panel=cardModel.panelStats(exportSelection.chart.r,exportSelection.chart.c);
      const layout=document.querySelector('#exportDialog .exp-layout');
      const section=document.querySelector('#exportOverview');
      const tiles=[...document.querySelectorAll('#exportOverviewGrid .exp-stat')];
      return {
        visible:getComputedStyle(section).display!=='none',
        title:document.querySelector('#exportOverviewTitle').textContent,
        labels:tiles.map(t=>t.querySelector('.k').textContent),
        values:tiles.map(t=>t.querySelector('.v').textContent),
        attack:panel.headline[0].value.toLocaleString('zh-CN',{maximumFractionDigits:0}),
        hp:panel.headline[1].value.toLocaleString('zh-CN',{maximumFractionDigits:0}),
        fits:layout.scrollHeight<=layout.clientHeight+1,
        overviewBottom:Math.round(section.getBoundingClientRect().bottom),
        layoutBottom:Math.round(layout.getBoundingClientRect().bottom),
      };
    });
    assert.equal(overview.visible,true,'mobile export sheet shows the stat overview');
    assert.equal(overview.title,'属性总览');
    assert.equal(overview.values.length,15,'overview lists every panel stat');
    assert.equal(overview.values[0],overview.attack);
    assert.equal(overview.values[1],overview.hp);
    for(const label of ['攻击','血量','穿透','防御','暴击率','暴击伤害','元素增益','元素减益值','格挡效率','充条率','特招冷却','换人冷却','准度','抗性','暴击抗性'])
      assert.ok(overview.labels.includes(label),'overview includes '+label);
    assert.ok(overview.fits,'overview uses the sheet spare space without adding a scroll');
    assert.ok(overview.overviewBottom<=overview.layoutBottom+1,'overview stays inside the sheet content area');
  });

  await t.test('a normal mobile browser does not reserve the system top inset twice in either workspace',async t=>{
    const page=await workspace(t,390,844,'zh');
    const cdp=await page.context().newCDPSession(page);
    // Normal browser tabs may report a safe inset even though their toolbar has
    // already reserved it. Fullscreen must still respect the physical cutout.
    await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:48}});
    const bounds=()=>page.evaluate(()=>{
      const h=document.querySelector('.compact-head').getBoundingClientRect(), panel=document.querySelector('#movesPanel').getBoundingClientRect();
      return {top:h.top,gap:panel.top-h.bottom,card:panel.top};
    });
    for(const mode of ['fixed','custom']){
      await page.locator('#modeSeg [data-v="'+mode+'"]').tap();
      const {top,gap,card}=await bounds();
      assert.ok(top>=0&&top<=6&&gap>=0&&gap<=6,'keep the title and working area adjacent after browser chrome: '+JSON.stringify({top,gap,card,mode}));
    }
    await page.locator('.title-row h1').evaluate(h=>h.addEventListener('click',()=>document.documentElement.requestFullscreen(),{once:true}));
    await page.locator('.title-row h1').tap();
    await page.waitForFunction(()=>matchMedia('(display-mode: fullscreen)').matches);
    assert.ok((await bounds()).top>=48,'installed/fullscreen content must not sit under the sensor cutout');
  });

  await t.test('multi-digit typing stays put; Enter and previous/next edit a draft, not the live build',async t=>{
    const page=await workspace(t,360,740),before=await read(page);
    await open(page);
    assert.equal(await sheet(page).locator('#qpPrev').isDisabled(),true);
    const initial=await sheet(page).locator('#qpRowName').innerText();
    await slot(page,0).fill('');
    await slot(page,0).pressSequentially('12',{delay:30});
    assert.equal(await slot(page,0).inputValue(),'12');
    assert.ok(await slot(page,0).evaluate(e=>e===document.activeElement),'must allow typing more digits');
    await slot(page,0).press('Enter');
    assert.ok(await slot(page,1).evaluate(e=>e===document.activeElement));
    await slot(page,1).fill('3');await slot(page,1).press('Enter');
    assert.ok(await slot(page,2).evaluate(e=>e===document.activeElement));
    await slot(page,2).fill('2');await slot(page,2).press('Enter');
    assert.notEqual(await sheet(page).locator('#qpRowName').innerText(),initial);
    assert.deepEqual(await inputs(page),before[1].points);
    await slot(page,0).fill('7');
    await sheet(page).locator('#qpPrev').click();
    assert.equal(await sheet(page).locator('#qpRowName').innerText(),initial);
    assert.deepEqual(await inputs(page),['12','3','2']);
    await sheet(page).locator('#qpNext').click();
    assert.equal(await slot(page,0).inputValue(),'7');
    assert.ok(await page.evaluate(()=>!document.activeElement.matches('input,textarea')),'navigating by button must not summon the keyboard');
    assert.deepEqual(await read(page),before,'navigation must not invalidate the live input');
    await close(page);
    assert.deepEqual(await read(page),before,'Cancel discards every visited move');
    await open(page);
    await enter(page,['12','3','2']);
    await sheet(page).locator('#qpNext').click();
    await slot(page,0).fill('7');
    await close(page,'#qpDone');
    assert.deepEqual(await read(page),expected(before,{'move-m1':['12','3','2'],'move-m2':['7',...before[1].points.slice(1)]}));
  });

  await t.test('bulk copy has explicit preview, opt-out, staged rollback and preserves real stats, locks and skills',async t=>{
    const page=await workspace(t,390,844);
    // Seed a real locked stat via the merged phone editor, not hidden canonical controls.
    await open(page,'move-m5');
    await chooseAffix(page,0,'2');
    await sheet(page).locator('.qp-lock[data-slot="0"]').click();
    await close(page,'#qpDone');
    const before=await read(page);
    assert.equal(before[4].locks[0],'true');assert.equal(before[4].stats[0],'2');
    assert.ok(before[0].skill,'should exercise an equipped skill, not only empty skill defaults');
    const triple=['9','4','6'];
    async function stage(){
      await open(page);await enter(page,triple);
      await sheet(page).locator('#qpCopy').click();
      assert.equal(await recipient(page,'move-m1').count(),0);
      for(const id of ['move-m2','move-m3','move-m4']) assert.ok(await recipient(page,id).isChecked(),id+' default');
      assert.ok(await recipient(page,'move-m5').isDisabled(),'locked mismatch is protected');
      assert.equal(await recipient(page,'move-g').isChecked(),false,'guest never defaults into bulk copy');
      assert.equal(await recipient(page,'move-g').isDisabled(),false,'19 total is a valid opt-in guest copy');
      await recipient(page,'move-m2').uncheck();
      await sheet(page).locator('#qpCopyApply').click();
      assert.deepEqual(await read(page),before,'apply to draft is not the save button');
    }
    await stage();await close(page);
    assert.deepEqual(await read(page),before,'sheet Cancel also discards an already staged bulk copy');
    await open(page);
    await sheet(page).locator('#qpCopy').click();
    await sheet(page).locator('#qpCopyCancel').click();
    assert.deepEqual(await inputs(page),before[0].points,'cancel copy stays in the editor');
    await close(page);
    await stage();await close(page,'#qpDone');
    assert.deepEqual(await read(page),expected(before,{'move-m1':triple,'move-m3':triple,'move-m4':triple}));
  });

  await t.test('guest is optional; cap is a sum, and the last keyboard action never commits',async t=>{
    const page=await workspace(t,320,740),before=await read(page);
    await open(page);
    await enter(page,['15','5','0']); // Regular move still allows 20+.
    await sheet(page).locator('#qpCopy').click();
    assert.ok(await recipient(page,'move-g').isDisabled());
    assert.equal(await recipient(page,'move-g').isChecked(),false);
    await sheet(page).locator('#qpCopyCancel').click();
    await close(page);
    await open(page,'move-g');
    assert.ok(await sheet(page).locator('#qpNext').isDisabled());
    await enter(page,['14','5','1']);
    const done=sheet(page).locator('#qpDone');
    if(await done.isEnabled()) await done.click();
    assert.equal(await sheet(page).count(),1,'invalid points cannot commit or close the sheet');
    assert.deepEqual(await read(page),before);
    assert.ok(await sheet(page).locator('#qpError').isVisible());
    await slot(page,2).fill('0');await slot(page,2).press('Enter');
    assert.equal(await sheet(page).count(),1,'last guest Enter must not save');
    assert.deepEqual(await read(page),before);
    await close(page,'#qpDone');
    assert.deepEqual(await read(page),expected(before,{'move-g':['14','5','0']}));
    await page.locator('#guestOn').uncheck();
    await open(page,'move-m5');
    assert.ok(await sheet(page).locator('#qpNext').isDisabled(),'disabled guest is not a sixth step');
    await sheet(page).locator('#qpCopy').click();
    assert.equal(await recipient(page,'move-g').count(),0,'inactive guest not offered');
    await sheet(page).locator('#qpCopyCancel').click();
    await close(page);
  });

  await t.test('320px dark English: long game names remain readable in the editor and copy preview',async t=>{
    const page=await workspace(t,320,640,'en');
    await setPlanMode(page,'custom');
    await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});
    await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
    // Use the longest eligible native option for this row, not artificial text.
    const pick=page.locator('#move-m1 .mv-pick');
    const candidate=await pick.evaluate(el=>[...el.options].filter(o=>o.value&&!o.disabled)
      .sort((a,b)=>b.textContent.length-a.textContent.length).map(o=>[o.value,o.textContent.trim()])[0]);
    assert.ok(candidate[1].length>=10,'uses a real long English name');
    await page.locator('#move-m1 .mv-skill-trigger').click();
    await page.locator('#mobileSkillSheet[open] .ms-option').filter({visible:true}).first().waitFor();
    await page.locator('#mobileSkillSheet .ms-option[data-skill-id="'+candidate[0]+'"]').click();
    assert.equal(await pick.inputValue(),candidate[0]);
    await open(page);
    assert.equal((await sheet(page).locator('#qpSkill').innerText()).trim(),candidate[1]);
    function inside(el){
      const r=el.getBoundingClientRect(),box=el.closest('dialog').getBoundingClientRect();
      return el.scrollWidth<=el.clientWidth+1&&r.x>=box.x-1&&r.right<=box.right+1;
    }
    assert.ok(await sheet(page).locator('#qpSkill').evaluate(inside),'full skill string fits');
    // Effective foreground and backdrop are both opaque token colors here.
    const ratio=await sheet(page).evaluate(el=>{
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
      function lum(color){
        ctx.fillStyle=color;ctx.fillRect(0,0,1,1);
        const rgb=[...ctx.getImageData(0,0,1,1).data].slice(0,3).map(n=>{
          const v=n/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
        });
        return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
      }
      const a=lum(getComputedStyle(el.querySelector('#qpSkill')).color),b=lum(getComputedStyle(el).backgroundColor);
      return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    });
    assert.ok(ratio>=4.5,'dark-mode skill name contrast '+ratio.toFixed(2));
    await sheet(page).locator('#qpCopy').click();
    const names=sheet(page).locator('.qp-copy-name');
    assert.ok((await names.first().innerText()).includes(candidate[1]),'source move is identified by name');
    for(const el of await names.all()) assert.ok(await el.evaluate(inside),'copy text is not clipped horizontally');
    assert.ok(await sheet(page).locator('#qpCopyApply').isVisible());
    await sheet(page).locator('#qpCopyCancel').click();
    await close(page);
  });

  const skillDialog=page=>page.locator('#mobileSkillSheet[open]');
  function options(host,id) {
    return host.locator('.ms-option[data-skill-id="'+id+'"]');
  }
  async function unusedSkill(page,idx=0) {
    const rows=await read(page),used=new Set(rows.map(r=>r.skill));
    const candidates=await page.locator('#'+rows[idx].id+' .mv-pick').evaluate(el=>
      [...el.options].filter(o=>o.value&&!o.disabled).map(o=>({id:o.value,label:o.textContent.trim()})));
    const next=candidates.find(o=>!used.has(o.id));
    assert.ok(next,'fixture should include at least one different selectable skill');
    return next;
  }
  await t.test('only a tap on the name or artwork opens the skill chooser; choosing updates the live row',async t=>{
    const page=await workspace(t,390,844,'ko');
    const row=page.locator('#move-m1');
    await row.scrollIntoViewIfNeeded();
    const label=await row.locator('.nm').boundingBox();
    await page.touchscreen.tap(label.x+label.width/2,label.y+label.height/2);
    assert.equal(await page.locator('dialog[open]').count(),0,'slot label should not open any editor');
    // 最优配点不显示招式图标，也不允许换招。
    assert.equal(await row.locator('.mv-frame-btn:visible').count(),0,'最优配点不显示招式图标');
    assert.equal(await page.locator('dialog[open]').count(),0,'最优配点不打开任何招式选择');
    await setPlanMode(page,'custom');
    const before=await read(page),next=await unusedSkill(page);
    assert.equal(await row.locator('.mv-pick').isVisible(),false);
    assert.equal(await row.locator('.nm:visible').count(),0,'自定义紧凑行不显示槽位文字');
    await row.scrollIntoViewIfNeeded();
    const art=await row.locator('.mv-frame-canvas').boundingBox();
    await page.touchscreen.tap(art.x+art.width/2,art.y+art.height/2);
    await skillDialog(page).waitFor();
    assert.equal(await skillDialog(page).locator('.ms-option[aria-pressed="true"]').getAttribute('data-skill-id'),before[0].skill);
    assert.equal((await options(skillDialog(page),next.id).locator('.ms-label').innerText()).trim(),next.label);
    await skillDialog(page).locator('.ms-cancel').tap();
    assert.deepEqual(await read(page),before,'browsing choices does not edit anything');
    await row.locator('.mv-skill-trigger').tap();
    await options(skillDialog(page),next.id).tap();
    await skillDialog(page).waitFor({state:'hidden'});
    assert.deepEqual(await read(page),before.map((r,i)=>i===0?{...r,skill:next.id}:r));
    await open(page);
    assert.equal(await skillDialog(page).count(),0,'right action only opens points');
    assert.equal(await sheet(page).locator('.qp-stat:visible').count(),3,'a fresh build can record any current affix directly');
    await close(page);
  });

  await t.test('retake merges skill, points, affix and lock into one draft and prevents duplicates before selection',async t=>{
    const page=await workspace(t,360,740);
    await setPlanMode(page,'custom');
    const before=await read(page),next=await unusedSkill(page);
    const stat=i=>statButton(page,i);
    const lock=i=>sheet(page).locator('.qp-lock[data-slot="'+i+'"]');
    assert.equal(await page.locator('#movesBox .move-edit:visible').count(),0);
    const triple=['13','4','3'];
    async function stage(){
      await open(page);await enter(page,triple);
      assert.equal(await sheet(page).locator('.qp-stat:visible').count(),3);
      await chooseAffix(page,0,'2');
      await lock(0).click();
      assert.equal(await lock(0).getAttribute('aria-pressed'),'true');
      await stat(1).tap();
      assert.ok(await option(page,'2').isDisabled(),'another slot already owns this stat: block it before a bad draft exists');
      assert.ok(await option(page,'').isEnabled(),'multiple unknown rolls are allowed');
      await affixes(page).locator('.ma-back').tap();
      assert.equal(await stat(1).getAttribute('data-value'),'');
      assert.deepEqual(await read(page),before);
      await chooseAffix(page,2,'1');
      await lock(2).click();await chooseAffix(page,2,'');
      assert.equal(await lock(2).getAttribute('aria-pressed'),'false');
      assert.ok(await lock(2).isDisabled(),'no lock on an unknown stat');
      await sheet(page).locator('#qpChangeSkill').click();
      const host=sheet(page).locator('#qpSkillHost');
      await options(host,next.id).waitFor();
      assert.equal(await skillDialog(page).count(),0,'do not nest another modal');
      await options(host,next.id).click();
      assert.equal((await sheet(page).locator('#qpSkill').innerText()).trim(),next.label);
      assert.deepEqual(await inputs(page),triple);
      await sheet(page).locator('#qpNext').click();await sheet(page).locator('#qpPrev').click();
      assert.equal(await stat(0).getAttribute('data-value'),'2');assert.equal(await stat(1).getAttribute('data-value'),'');
      assert.equal(await lock(0).getAttribute('aria-pressed'),'true');
      assert.equal((await sheet(page).locator('#qpSkill').innerText()).trim(),next.label);
      assert.deepEqual(await inputs(page),triple);
      assert.deepEqual(await read(page),before,'points / stats / locks / skill do not leak before Done');
    }
    await stage();await close(page);assert.deepEqual(await read(page),before);
    await stage();await close(page,'#qpDone');
    assert.deepEqual(await read(page),before.map((r,i)=>i===0?{...r,skill:next.id,points:triple,
      stats:['2','',''],locks:['true','false','false']}:r));
  });

  for (const [width,lang,mode] of [[320,'de','retake'],[360,'zh','retake'],[320,'fr','custom']]){
    await t.test(width+'px '+lang+' '+mode+': compact affix rows open the grouped chooser in place',async t=>{
      const page=await workspace(t,width,740,lang);
      if(mode==='custom')await page.locator('#modeSeg [data-v="custom"]').tap();
      const before=await read(page);
      await open(page);
      assert.equal(await sheet(page).locator('select:visible').count(),0,'no native selector in the editable rows');
      // Rows use physical geometry, not grid CSS text. Large fonts and translations
      // must not turn the lock into the next slot's control on a narrow phone.
      // One animation frame for all nine controls. Reading three independent
      // boxes across the sheet's entrance can mix different vertical offsets.
      const bounds=await sheet(page).evaluate(async el=>{
        await Promise.all(el.getAnimations().map(a=>a.finished));
        return [...el.querySelectorAll('.qp-field')].map(row=>['.qp-stat','.qp-input','.qp-lock'].map(s=>{
          const e=row.querySelector(s);
          return e?.checkVisibility() ? e.getBoundingClientRect().toJSON() : null;
        }));
      });
      assert.equal(bounds.length,3);
      for(const [name,points,lock] of bounds){
        assert.ok(name&&points&&lock,'name, point and lock are all visible');
        const center=b=>b.y+b.height/2;
        assert.ok(Math.max(center(name),center(points),center(lock))-Math.min(center(name),center(points),center(lock))<=4,
          'affix/number/lock centers align within one line: '+JSON.stringify([name,points,lock]));
        assert.ok(name.x+name.width<=points.x+1&&points.x+points.width<=lock.x+1&&lock.x+lock.width<=width+1,'no overlaps or off-screen controls');
      }
      await slot(page,1).fill('8');
      await statButton(page,1).tap();
      assert.ok(await noSoftKeyboard(page),'opening the chooser must dismiss numeric focus, not summon the keyboard');
      assert.equal(await page.locator('dialog[open]').count(),1,'not a modal stacked on another modal');
      assert.ok(await option(page,'').isVisible());
      assert.equal(await option(page,'').getAttribute('aria-pressed'),'true','unknown stat is the explicit current choice');
      for(const family of ['offense','defense','utility'])
        assert.ok(await affixes(page).locator('.ma-group[data-family="'+family+'"] .ma-option').count()>0,'has '+family+' choices');
      const available=await page.locator('#move-m1 .cur').first().evaluate(select=>Array.from(select.options,o=>o.value).sort());
      const offered=await affixes(page).locator('.ma-option').evaluateAll(opts=>opts.map(o=>o.dataset.statId).sort());
      assert.deepEqual(offered,available,'every official option—including clear—remains selectable exactly once');
      await page.keyboard.press('Escape');
      assert.ok(await sheet(page).locator('#qpMain').isVisible());
      assert.equal(await slot(page,1).inputValue(),'8','back preserves a numeric edit');
      assert.equal(await statButton(page,1).getAttribute('data-value'),'','back does not change the affix');
      assert.ok(await noSoftKeyboard(page));
      await chooseAffix(page,1,'0'); // string '0' is Attack, not unrecorded
      await statButton(page,1).tap();
      assert.equal(await option(page,'0').getAttribute('aria-pressed'),'true');
      assert.ok(await option(page,'0').isEnabled(),'current stat is not disabled as a duplicate of itself');
      assert.equal(await option(page,'').getAttribute('aria-pressed'),'false');
      await affixes(page).locator('.ma-back').tap();
      if(mode==='custom'){
        await sheet(page).locator('#qpChangeSkill').tap();
        assert.ok(await noSoftKeyboard(page),'browsing skills must not open the keyboard either');
        await sheet(page).locator('#qpSkillHost .ms-cancel').tap();
      } else {
        assert.equal(await sheet(page).locator('#qpChangeSkill').isVisible(),false,'最优配点不提供更换招式');
      }
      assert.equal(await statButton(page,1).getAttribute('data-value'),'0','affix picker changes stay in the same draft');
      assert.deepEqual(await read(page),before);
      await close(page);
      assert.deepEqual(await read(page),before,'Cancel drops the entire editor draft, not merely the last picker');
    });
  }

  await t.test('existing and custom modes share one editor but keep separate points, affixes and locks',async t=>{
    const page=await workspace(t,390,844,'zh');
    const mode=v=>page.locator('#modeSeg [data-v="'+v+'"]');
    await open(page);
    await chooseAffix(page,0,'0');
    await slot(page,0).fill('6');
    await sheet(page).locator('.qp-lock[data-slot="0"]').tap();
    await close(page,'#qpDone');
    const original=await read(page);
    await mode('custom').tap();
    assert.equal(await page.locator('#movesBox .move-edit:visible').count(),0,'no parallel legacy mobile editor');
    assert.equal(await page.locator('#movesBox > .mv .mv-quick-points:visible').count(),6);
    await open(page);
    const otherId='7';
    await chooseAffix(page,1,otherId);
    await slot(page,1).fill('8');
    const lock=sheet(page).locator('.qp-lock[data-slot="1"]');
    if(await lock.getAttribute('aria-pressed')!=='true') await lock.tap();
    await close(page,'#qpDone');
    const custom=await read(page);
    assert.equal(custom[0].stats[1],otherId);
    assert.equal(custom[0].points[1],'8');assert.equal(custom[0].locks[1],'true');
    assert.notDeepEqual(custom,original,'fixtures differ across tabs');
    await mode('fixed').tap();
    assert.deepEqual(await read(page),original,'custom edits leave existing data and its locked slot unchanged');
    await mode('custom').tap();
    assert.deepEqual(await read(page),custom,'returning restores custom points, affixes and lock state');
  });

  await t.test('opening a shared custom build for another variant keeps its guest flag and the previous variant’s draft',async t=>{
    const page=await workspace(t,360,740,'zh');
    await page.locator('#modeSeg [data-v="custom"]').tap();
    await open(page);
    await chooseAffix(page,0,'2');await slot(page,0).fill('7');
    await sheet(page).locator('.qp-lock[data-slot="0"]').tap();
    await close(page,'#qpDone');
    const fixture=await page.evaluate(()=>{
      const variants=document.querySelector('#varSel'), from=variants.value;
      const to=Array.from(variants.options).find(o=>o.value&&o.value!==from).value;
      const url=new URL(configLink()), cfg=JSON.parse(new URLSearchParams(url.hash.slice(1)).get('cfg'));
      cfg[1]=to;cfg[4].guestOn=false;cfg[5][0][0][0]=11;cfg[5][0][2][0]=0;cfg[5][0][3][0]=false;
      url.hash=new URLSearchParams({cfg:JSON.stringify(cfg)});
      return {from,to,url:url.href};
    });
    // Same-document navigation exercises the same share-link entry as a pasted
    // URL while an existing custom build is active and due to be saved.
    await page.goto(fixture.url);
    await page.waitForFunction(id=>document.querySelector('#varSel').value===id&&document.body.dataset.planMode==='custom',fixture.to);
    assert.equal(await page.locator('#guestOn').isChecked(),false,'incoming guest opt-out takes precedence over an empty or older variant autosave');
    const target=(await read(page))[0];
    assert.equal(target.points[0],'11');assert.equal(target.stats[0],'0');assert.equal(target.locks[0],'false');
    const previous=await page.evaluate(id=>JSON.parse(localStorage.getItem('sgm_custom_autosave_v1'))[id],fixture.from);
    assert.equal(previous.guestOn,true,'target guest value must not leak into the outgoing variant');
    assert.equal(previous.rows[0].pts[0],7);assert.equal(previous.rows[0].cur[0],2);assert.equal(previous.rows[0].hard[0],true);
  });

  await t.test('guest skill search and Back stay inside the original points transaction',async t=>{
    const page=await workspace(t,320,740,'ja');
    await setPlanMode(page,'custom');
    const before=await read(page);
    const next=await unusedSkill(page,5);
    await open(page,'move-g');
    await enter(page,['7','5','3']);
    const picker=sheet(page).locator('#qpSkillHost .ms-picker');
    async function browse() {
      await sheet(page).locator('#qpChangeSkill').click();
      const search=picker.locator('.ms-search');
      assert.ok(!await search.evaluate(el=>el===document.activeElement),'search does not summon keyboard by default');
      await picker.locator('[data-ms-element=all]').tap();
      await search.fill(next.label);
      assert.ok(await options(picker,next.id).isVisible());
    }
    await browse();
    await page.keyboard.press('Escape');
    assert.equal(await picker.count(),0);
    assert.equal(await sheet(page).count(),1,'Back cancels the picker, not the parent editor');
    assert.deepEqual(await inputs(page),['7','5','3']);
    assert.deepEqual(await read(page),before);
    await browse();
    await options(picker,next.id).tap();
    await close(page,'#qpDone');
    assert.deepEqual(await read(page),before.map((r,i)=>i===5?{...r,skill:next.id,points:['7','5','3']}:r));
  });

  await t.test('real touch gestures: grip drags immediately, holding the skill name reorders without opening it',async t=>{
    const page=await workspace(t,390,844);
    await setPlanMode(page,'custom');
    const client=await page.context().newCDPSession(page);
    const touch=(type,x,y)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'||type==='touchCancel'?[]:[{x,y,id:1}]});
    for(const [selector,hold] of [['.mv-drag-handle',false],['.mv-skill-trigger',true]]){
      const before=await read(page),r=page.locator('#move-m1');
      await r.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      const [start,target]=await Promise.all([r.locator(selector).boundingBox(),page.locator('#move-m2').boundingBox()]);
      const x=start.x+start.width/2, y=start.y+start.height/2, dest=target.y+target.height/2;
      await touch('touchStart',x,y);
      if(hold)await page.waitForFunction(()=>document.querySelector('#move-m1').classList.contains('is-dragging'),null,{timeout:1100});
      await touch('touchMove',x,y+24);
      assert.ok(await r.evaluate(e=>e.classList.contains('is-dragging')),'grip needs movement, not a hold timer');
      for(let i=1;i<=4;i++)await touch('touchMove',x,y+24+(dest-y-24)*i/4);
      await touch('touchEnd');
      const after=before.map((row,i)=>({...before[i===0?1:i===1?0:i],id:row.id}));
      assert.deepEqual(await read(page),after,'all row values follow the moved skill');
      assert.equal(await page.locator('dialog[open]').count(),0,'release from a drag never activates a sheet');
      // Suppression is short-lived; subsequent intentional tap is not swallowed.
      await r.locator('.mv-skill-trigger').tap();
      await skillDialog(page).waitFor();
      await skillDialog(page).locator('.ms-cancel').tap();
    }
  });

  await t.test('320px and 390px custom rows keep names attached under the 68px icon without losing points controls',async t=>{
    for(const width of [320,390]){
      const page=await workspace(t,width,width===320?740:844,'zh');
      await setPlanMode(page,'custom');
      const layout=await page.locator('#move-m1').evaluate(row=>{
        const rr=row.getBoundingClientRect(),art=row.querySelector('.mv-frame-btn').getBoundingClientRect();
        const trig=row.querySelector('.mv-skill-trigger'),tr=trig.getBoundingClientRect();
        const pts=row.querySelector('.mv-quick-points').getBoundingClientRect(),pillEl=row.querySelector('.mv-pill-grid'),grid=pillEl.getBoundingClientRect();
        return {rowW:rr.width,rowScroll:row.scrollWidth,art:[art.width,art.height],artLeft:art.left,artRight:art.right,artBottom:art.bottom,
          trigLeft:tr.left,trigRight:tr.right,trigTop:tr.top,trigW:tr.width,font:parseFloat(getComputedStyle(trig).fontSize),
          ptsW:pts.width,ptsLeft:pts.left,gridW:grid.width,gridVisible:pillEl.getClientRects().length>0&&getComputedStyle(pillEl).display!=='none',
          clip:trig.scrollWidth>trig.clientWidth+1||trig.scrollHeight>trig.clientHeight+1,docOver:document.documentElement.scrollWidth-innerWidth};
      });
      assert.ok(layout.art[0]===68&&layout.art[1]===68,width+'px keeps 68px custom icons');
      assert.ok(layout.trigLeft>=layout.artLeft-1&&layout.trigRight<=layout.artRight+1,width+'px name sits directly below the icon');
      assert.ok(layout.trigTop>=layout.artBottom-1&&layout.trigTop-layout.artBottom<=2,width+'px name hugs the icon');
      assert.ok(layout.font<=11.5&&!layout.clip,width+'px name is small yet untruncated');
      assert.ok(layout.gridVisible&&layout.gridW>=130&&layout.ptsLeft>=layout.trigRight+3,width+'px keeps the three-slot points control alongside');
      assert.ok(layout.rowScroll<=layout.rowW+1&&layout.docOver<=1,width+'px has no horizontal overflow');
    }
  });

  await t.test('desktop keeps all eighteen inline fields and normal drag affordances',async t=>{
    const page=await workspace(t,1280,860);
    await setPlanMode(page,'custom');
    assert.equal(await page.locator('#movesBox .pt:visible').count(),18);
    assert.equal(await page.locator('#movesBox select.mv-pick:visible').count(),5);
    assert.equal(await page.locator('#movesBox .mv-skill-trigger:visible').count(),1,'only the guest uses an element picker on desktop');
    assert.equal(await page.locator('#movesBox .mv-quick-points:visible').count(),0);
    assert.equal(await page.locator('#moveSortToggle:visible').count(),0);
    assert.equal(await page.locator('#movesBox .mv-drag-handle:visible').count(),5);
    const field=page.locator('#move-m1 .pt').first();
    await field.fill('12');await field.blur();
    assert.equal((await read(page))[0].points[0],'12');
  });
});

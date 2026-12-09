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
  const read=page=>page.evaluate(()=>[...document.querySelectorAll('#movesBox > .mv')].map(row=>({
    id:row.id,skill:row.querySelector('.mv-pick').value,
    points:[...row.querySelectorAll('.pt')].map(x=>x.value),
    stats:[...row.querySelectorAll('.cur')].map(x=>x.value),
    locks:[...row.querySelectorAll('.hard')].map(x=>x.getAttribute('aria-pressed'))
  })));
  const sheet=page=>page.locator('#quickPointsSheet[open]');
  const slot=(page,i)=>sheet(page).locator('.qp-input[data-slot="'+i+'"]');
  const inputs=page=>sheet(page).locator('.qp-input').evaluateAll(es=>es.map(e=>e.value));
  async function open(page,id='move-m1'){
    await page.locator('#'+id+' .mv-quick-points').click();
    await slot(page,0).waitFor();
  }
  async function close(page,button='#qpCancel'){
    await sheet(page).locator(button).click();
    await page.locator('#quickPointsSheet[open]').waitFor({state:'hidden'});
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
      assert.equal(await rows.locator('.mv-drag-handle:visible').count(),5);
      // Measure coordinates inside the actual scrollport, not document-relative
      // row heights: the persistent workflow buttons cover part of a phone.
      await page.locator('.points-heading').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
      const layout=await page.evaluate(()=>{
        const rect=el=>el.getBoundingClientRect(),panel=rect(document.querySelector('#movesPanel'));
        const rows=[...document.querySelectorAll('#movesBox > .mv:not(.guest)')];
        return {viewportWidth:innerWidth,docWidth:document.documentElement.scrollWidth,top:Math.max(0,panel.top),
          bottom:Math.min(innerHeight,panel.bottom,rect(document.querySelector('#workflowActions')).top),
          metrics:rows.map(row=>{
            const r=rect(row),q=rect(row.querySelector('.mv-quick-points')),pick=rect(row.querySelector('.mv-skill-trigger')), art=rect(row.querySelector('.mv-frame-btn')),grip=rect(row.querySelector('.mv-drag-handle'));
            return {top:r.top,bottom:r.bottom,qW:q.width,qH:q.height,pW:pick.width,pH:pick.height,aW:art.width,aH:art.height,gW:grip.width,gH:grip.height};
          })};
      });
      assert.ok(layout.docWidth<=layout.viewportWidth+1,'page does not scroll sideways');
      for(const r of layout.metrics){
        assert.ok(r.qW>=40&&r.qH>=40,'quick point button should be a finger-sized target: '+JSON.stringify(r));
        assert.ok(r.pW>=24&&r.pH>=24,'the name target fits its text: '+JSON.stringify(r));
        assert.ok(r.aW>=44&&r.aH>=44&&r.gW>=44&&r.gH>=44,'art and grip remain independent finger-sized targets: '+JSON.stringify(r));
      }
      if(width===360) assert.ok(layout.metrics[0].top>=layout.top-1&&layout.metrics[4].bottom<=layout.bottom+1,
        'all five regular moves should fit between the points header and bottom actions: '+JSON.stringify(layout));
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
      await close(page);
    });
  }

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
    await page.locator('#planSource [data-v="existing"]').click();
    // Seed a real locked stat via the merged phone editor, not hidden canonical controls.
    await open(page,'move-m5');
    await sheet(page).locator('.qp-stat[data-slot="0"]').selectOption('2');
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
    const page=await workspace(t,390,844,'ko'),before=await read(page);
    const row=page.locator('#move-m1'),next=await unusedSkill(page);
    assert.equal(await row.locator('.mv-pick').isVisible(),false);
    await row.scrollIntoViewIfNeeded();
    const label=await row.locator('.nm').boundingBox();
    await page.touchscreen.tap(label.x+label.width/2,label.y+label.height/2);
    assert.equal(await page.locator('dialog[open]').count(),0,'slot label should not open any editor');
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
    assert.equal(await sheet(page).locator('.qp-stat:visible').count(),0,'scratch mode does not expose retake controls');
    await close(page);
  });

  await t.test('retake merges skill, points, stat and lock into one atomic draft; duplicates cannot commit',async t=>{
    const page=await workspace(t,360,740);
    await page.locator('#planSource [data-v="existing"]').click();
    const before=await read(page),next=await unusedSkill(page);
    const stat=i=>sheet(page).locator('.qp-stat[data-slot="'+i+'"]');
    const lock=i=>sheet(page).locator('.qp-lock[data-slot="'+i+'"]');
    assert.equal(await page.locator('#movesBox .move-edit:visible').count(),0);
    const triple=['13','4','3'];
    async function stage(){
      await open(page);await enter(page,triple);
      assert.equal(await sheet(page).locator('.qp-stat:visible').count(),3);
      await stat(0).selectOption('2');
      await lock(0).click();
      assert.equal(await lock(0).getAttribute('aria-pressed'),'true');
      await stat(1).selectOption('2');
      assert.equal(await stat(0).getAttribute('aria-invalid'),'true');
      assert.equal(await stat(1).getAttribute('aria-invalid'),'true');
      const done=sheet(page).locator('#qpDone');
      if(!await done.isDisabled())await done.click();
      assert.equal(await sheet(page).count(),1,'duplicate rolls are not savable');
      assert.deepEqual(await read(page),before);
      await stat(1).selectOption(''); // An unknown roll must remain genuinely blank.
      await stat(2).selectOption('1');
      await lock(2).click();await stat(2).selectOption('');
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
      assert.equal(await stat(0).inputValue(),'2');assert.equal(await stat(1).inputValue(),'');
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

  await t.test('guest skill search and Back stay inside the original points transaction',async t=>{
    const page=await workspace(t,320,740,'ja'),before=await read(page);
    const next=await unusedSkill(page,5);
    await open(page,'move-g');
    await enter(page,['7','5','3']);
    const picker=sheet(page).locator('#qpSkillHost .ms-picker');
    async function browse() {
      await sheet(page).locator('#qpChangeSkill').click();
      const search=picker.locator('.ms-search');
      assert.ok(!await search.evaluate(el=>el===document.activeElement),'search does not summon keyboard by default');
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

  await t.test('desktop keeps all eighteen inline fields and normal drag affordances',async t=>{
    const page=await workspace(t,1280,860);
    assert.equal(await page.locator('#movesBox .pt:visible').count(),18);
    assert.equal(await page.locator('#movesBox select.mv-pick:visible').count(),6);
    assert.equal(await page.locator('#movesBox .mv-skill-trigger:visible').count(),0);
    assert.equal(await page.locator('#movesBox .mv-quick-points:visible').count(),0);
    assert.equal(await page.locator('#moveSortToggle:visible').count(),0);
    assert.equal(await page.locator('#movesBox .mv-drag-handle:visible').count(),5);
    const field=page.locator('#move-m1 .pt').first();
    await field.fill('12');await field.blur();
    assert.equal((await read(page))[0].points[0],'12');
  });
});

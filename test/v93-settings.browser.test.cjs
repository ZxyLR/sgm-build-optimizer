// Exercise actual controls: the same target state, guest catalog and undo semantics on phone and desktop.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs/promises'),http=require('node:http');
const ROOT=path.resolve(__dirname,'..');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml'};
test('settings, guest elements and full-crit target', {skip:process.env.SGM_BROWSER_TEST!=='1'}, async t=>{
  const server=http.createServer(async(req,res)=>{
    try {
      const file=path.resolve(ROOT,'.'+new URL(req.url,'http://localhost').pathname);
      if(!file.startsWith(ROOT+path.sep))return res.writeHead(403).end();
      res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}).end(await fs.readFile(file));
    }catch{res.writeHead(404).end()}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r)); t.after(()=>server.close());
  const browser=await require('playwright').chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined}); t.after(()=>browser.close());
  async function workspace(t,width,lang='zh',scheme='light'){
    const ctx=await browser.newContext({viewport:{width,height:width===320?550:780},hasTouch:width<768,colorScheme:scheme,reducedMotion:'reduce',serviceWorkers:'block'}); t.after(()=>ctx.close());
    await ctx.addInitScript(()=>localStorage.setItem('sgm_intro_seen_v1','1'));
    const p=await ctx.newPage();p.setDefaultTimeout(7500);
    const errors=[];p.on('pageerror',e=>errors.push(e.message));t.after(()=>assert.deepEqual(errors,[]));
    await p.goto('http://127.0.0.1:'+server.address().port+'/index.html?lang='+lang);
    await p.waitForFunction(lang=>window.SGM_I18N?.lang===lang&&document.querySelector('#move-g .mv-pick')?.options.length>2,lang);
    return p;
  }
  // 最优配点隐藏角色变体与招式元素选择入口，相关用例先切到完全自定义。
  async function setPlanMode(p,mode){
    await p.evaluate(mode=>{
      const button=document.querySelector('#modeSeg button[data-v="'+mode+'"]');
      if(button && !button.classList.contains('on')) button.click();
    },mode);
    await p.waitForFunction(mode=>document.body.dataset.planMode===mode,mode);
  }
  async function openDesktopSetup(p){
    await p.evaluate(()=>{const b=document.querySelector('#desktopSetupToggle');if(b&&b.getAttribute('aria-expanded')!=='true')b.click();});
    await p.waitForFunction(()=>document.body.classList.contains('desktop-setup-open'));
  }
  async function openDesktopAdvanced(p){
    await p.evaluate(()=>{const b=document.querySelector('#desktopAdvancedToggle');if(b&&b.getAttribute('aria-expanded')!=='true')b.click();});
    await p.waitForFunction(()=>document.body.classList.contains('desktop-advanced-open'));
  }
  await t.test('320px dark settings keep one scrolling page intact without horizontal overflow',async t=>{
    const p=await workspace(t,320,'de','dark');
    await p.locator('#openSettings').tap();
    await p.locator('#modeSeg button[data-v="custom"]').tap();
    await p.waitForFunction(()=>document.body.dataset.planMode==='custom');
    assert.ok(await p.locator('#treeChk').isVisible(),'skill tree lives on the single settings page');
    assert.ok(await p.locator('#noCritDelta').isVisible());
    assert.match(await p.locator('#noCritDelta').innerText(),/16/);
    const controls=p.locator('#settingsSheetContent');
    await p.locator('#crSeg [data-v=custom]').tap();await p.locator('#crCust').fill('72');
    const scrolled=await controls.evaluate(el=>{el.scrollTop=el.scrollHeight;return {
      top:el.scrollTop,overflow:el.scrollWidth-el.clientWidth};});
    assert.ok(scrolled.top>0,'fixture actually scrolls');assert.ok(scrolled.overflow<=1);
    assert.equal(await p.locator('#crCust').inputValue(),'72');
    await p.locator('#crSeg [data-v=full]').tap();assert.ok(!(await p.locator('#crStrict').isVisible()));
  });
  for(const [width,lang] of [[320,'ja'],[1280,'en']]){
    await t.test(width+'px '+lang+': guest opens on equipped element, All is last, search scoped; browsing never equips',async t=>{
      const p=await workspace(t,width,lang);
      await setPlanMode(p,'custom');
      const row=p.locator('#move-g'),native=row.locator('.mv-pick'),trigger=row.locator('.mv-skill-trigger');
      const open=()=>trigger.click(),picker=p.locator('#mobileSkillSheet[open]'),chips=picker.locator('[data-ms-element]');
      const v93Keys=['fire','water','wind','light','dark','neutral','all'];
      const ids=()=>picker.locator('.ms-option[data-skill-id]:visible').evaluateAll(es=>es.map(e=>e.dataset.skillId).filter(Boolean).sort());
      await open();
      // Derive all expectation IDs from the play catalog itself, not from chip text/option paint.
      const catalog=await p.evaluate(()=>Object.fromEntries(Object.entries(guideMoves).filter(([,m])=>m.type==='GUEST').map(([id,m])=>[id,['neutral','fire','water','wind','dark','light'][m.element]])));
      const keys=v93Keys.filter(k=>k==='all'||Object.values(catalog).includes(k));
      assert.deepEqual(await chips.evaluateAll(es=>es.map(e=>e.dataset.msElement)),keys);
      const current=await native.inputValue(),active=picker.locator('[data-ms-element][aria-pressed=true]');
      assert.equal(await active.getAttribute('data-ms-element'),catalog[current]||keys[0]);
      const byKey=k=>Object.keys(catalog).filter(id=>k==='all'||catalog[id]===k).sort();
      for(const key of keys){await picker.locator('[data-ms-element='+key+']').click();assert.deepEqual(await ids(),byKey(key),'only this affinity is shown: '+key);}
      const sought=byKey('water')[0],search=picker.locator('.ms-search');
      const needle=(await picker.locator('.ms-option[data-skill-id="'+sought+'"] .ms-label').innerText()).trim();
      await picker.locator('[data-ms-element=fire]').click();await search.fill(needle);
      assert.equal((await ids()).includes(sought),false,'filtered search does not cross affinities');
      await picker.locator('[data-ms-element=all]').click();await search.fill(needle);
      assert.ok((await ids()).includes(sought),'All allows a cross-element search');
      await picker.locator('.ms-cancel').click();assert.equal(await native.inputValue(),current);
      await open();await picker.locator('[data-ms-element=water]').click();await picker.locator('.ms-option[data-skill-id="'+sought+'"]').click();
      assert.equal(await native.inputValue(),sought);await open();assert.equal(await active.getAttribute('data-ms-element'),'water');
      await picker.locator('.ms-option[data-skill-id=""]').click();
      assert.equal(await native.inputValue(),'');await open();assert.equal(await active.getAttribute('data-ms-element'),keys[0],'an empty slot defaults to first nonempty element, not All');
    });
  }
  await t.test('full and custom 100 constrain the unified actual worker: points-only 99 is never a successful plan',async t=>{
    const p=await workspace(t,1280,'zh');
    await p.locator('#pieSeg [data-v=none]').click();
    async function points(values,guest){
      for(const [i,n] of values.entries()) for(const field of await p.locator('#move-m'+(i+1)+' .pt').all())await field.fill(String(n));
      await p.locator('#guestOn').setChecked(guest!==null);
      if(guest!==null) for(const field of await p.locator('#move-g .pt').all())await field.fill(String(guest));
    }
    async function run(){
      await p.locator('#calcBtn').click();await p.waitForFunction(()=>!document.querySelector('#calcBtn').disabled,undefined,{timeout:30000});
      return p.evaluate(()=>({tag:document.querySelector('#outTag').textContent,
        fixed:document.querySelector('#out').dataset.fixedStatus,plan:lastChart?.r?.crPct,fallback:lastChart?.r?.overflowFallback,
        met:lastChart?.r?.feasible,canExport:!document.querySelector('#exportPng').disabled}));
    }
    await points([4,4,4,4,3],3); // max 20+4×15+12+8 = 100
    assert.equal(await p.evaluate(()=>collect().crStrict),true);
    const exact=await run();assert.equal(exact.plan,100);assert.equal(exact.met,true);
    await p.locator('#crSeg [data-v=custom]').click();await p.locator('#crCust').fill('100');
    assert.equal(await p.evaluate(()=>collect().crStrict),true,'typed 100 is the same numeric target');
    assert.ok(!await p.locator('#crStrict').isVisible(),'no duplicate checkbox to request full crit');
    await points([4,4,4,4,4],1); // max 20+5×15+4 = 99
    const impossible=await run();assert.ok(['full-crit-infeasible','infeasible'].includes(impossible.fixed));
    assert.equal(impossible.plan,undefined);assert.equal(impossible.canExport,false);
    await p.locator('#allowOverflow').uncheck();
    const near=await run();assert.equal(near.plan,undefined);assert.equal(near.canExport,false,'points-only input must not yield a 99% near miss as a successful 100% result');
    await points([5,5,4,4,4],null);
    // Without a guest the 3-point lattice never hits 100 from a 20% base.
    await p.locator('#allowOverflow').check();const over=await run();
    assert.equal(over.plan,101);assert.equal(over.met,true);assert.equal(over.fallback,false);
    await points([5,5,5,5,4],null); // 92 with four CR lines; 107 is the only full-crit witness.
    const relaxed=await run();assert.equal(relaxed.plan,107);assert.equal(relaxed.met,true);
    assert.equal(relaxed.fallback,true,'out-of-band plan must be explicitly labeled');
  });
  await t.test('manual settings survive an old configuration link and a saved preset without any recommended-target action',async t=>{
    const p=await workspace(t,1280,'en');
    const initial=await p.evaluate(()=>{
      const cfg=JSON.parse(new URLSearchParams(new URL(configLink()).hash.slice(1)).get('cfg'));
      cfg[2]='custom';cfg[3]='custom';
      Object.assign(cfg[4],{crStrict:false,allowOverflow:false,crCust:79,pieCust:29,reqCooldown:24,reqAccuracy:18});
      const url=new URL(location.href);url.hash=new URLSearchParams({cfg:JSON.stringify(cfg)});return url.href;
    });
    await p.goto(initial);
    await openDesktopSetup(p);
    await openDesktopAdvanced(p);
    const vals=()=>p.evaluate(()=>['crCust','pieCust','reqCooldown','reqAccuracy'].map(id=>document.getElementById(id).value));
    await p.waitForFunction(()=>document.querySelector('#crCust').value==='79');
    assert.deepEqual(await vals(),['79','29','24','18']);
    assert.equal(await p.locator('button').filter({hasText:/套用推荐目标|Apply Recommended Targets/i}).count(),0);
    p.once('dialog',dialog=>dialog.accept('Saved v93 regression'));await p.locator('#presetSave').click();
    await p.locator('#reqAccuracy').fill('9');await p.locator('#presetSel').selectOption('0');
    assert.deepEqual(await vals(),['79','29','24','18']);
  });
  await t.test('changing locale keeps the solution, official names and clipboard plan in sync', async t=>{
    const p = await workspace(t,1280);
    await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{
      value:{writeText:async text=>{window.copiedBuild=text;}}
    }));
    const locales=['en','es','fr','de','pt-br','ru','ko','ja','zh'];
    for (const objective of ['attack','defense']) {
      await p.locator('#objectiveSeg [data-v='+objective+']').click();
      await p.locator('#calcBtn').click();
      await p.locator('#copyPlan:enabled').waitFor({timeout:30000});
      const solution = await p.evaluate(()=>lastChart.r.plan);
      for (const id of locales) {
        await p.locator('#langBtn + select').selectOption(id);
        await p.waitForFunction(id=>SGM_I18N.lang===id,id);
        await p.locator('#copyPlan').click();
        const result = await p.evaluate(()=>{
          const selected=document.querySelector('#varSel').selectedOptions[0];
          const moves=[...document.querySelectorAll('.mv-pick')].map(select=>select.selectedOptions[0]?.textContent);
          return {
            heading:selected.textContent.split(/[（(]/)[0].trim(), moves,
            realNames:[...document.querySelectorAll('#planBox .idx-move')].map(node=>node.textContent),
            plan:lastChart.r.plan, copy:window.copiedBuild, notes:document.querySelector('#noteBox').textContent,
            slot:document.querySelector('#move-m1 .cur option').textContent,
            bars:document.querySelector('#barsBox').innerText,
          };
        });
        assert.deepEqual(result.plan,solution,id+' must not change the chosen plan');
        assert.deepEqual(result.realNames,result.moves,id+' results must match the selected official names');
        for (const name of [result.heading,...result.moves]) assert.ok(result.copy.includes(name),id+' missing '+name);
        const content = [result.copy,result.notes,result.slot,result.bars].join('\n');
        assert.doesNotMatch(content,/\{\d+\}|Crit Rate Crit Rate|Crit Damage Crit DMG/u,id);
        if(objective==='attack') assert.doesNotMatch(result.copy,/期望伤害|Expected Damage|Daño esperado|期待ダメージ|기대 피해량|Dano esperado|Dégâts moyens|Ожидаемый урон/u,id);
        if(id==='ja') assert.doesNotMatch(content,/配装|目标|对手|技能树|满技能|未录入|期望伤害|最终生命/u);
        else if(id!=='zh') assert.doesNotMatch(content,/\p{Script=Han}/u,id);
      }
    }
  });
  await t.test('Spanish catalog names are not translated twice by the DOM observer',async t=>{
    const p=await workspace(t,1280,'es');
    await setPlanMode(p,'custom');
    await p.locator('#charSel').selectOption('pe');
    await p.locator('#varSel').selectOption('uViolent');
    await p.locator('#move-m1 .mv-pick').selectOption('pe_bang_bang_bang');
    const catalog=await p.evaluate(()=>SGM_I18N.ES_DATA);
    assert.equal(await p.locator('#mobileVariantName').textContent(),catalog.variants.uViolent);
    assert.equal((await p.locator('#move-m1 .mv-pick').getAttribute('title')).split(' · ')[0],catalog.moves.pe_bang_bang_bang);
    const drift=await p.evaluate(()=>['characters','variants','moves'].flatMap(key=>
      Object.values(SGM_I18N.ES_DATA[key]).filter(name=>SGM_I18N.translateText(name)!==name)));
    assert.deepEqual(drift,[]);
  });
  await t.test('language changes do not translate or deselect a named build',async t=>{
    const p=await workspace(t,1280,'de');
    await openDesktopSetup(p);
    const name='攻击 · 雷暴 {1} $&';
    p.once('dialog',dialog=>dialog.accept(name));
    await p.locator('#presetSave').click();
    await p.waitForFunction(()=>document.querySelector('#presetSel').value==='0');
    for (const id of ['de','es','ja','zh']) {
      await p.locator('#langBtn + select').selectOption(id);
      await p.waitForFunction(id=>SGM_I18N.lang===id,id);
      assert.equal(await p.locator('#presetSel').inputValue(),'0');
      assert.ok((await p.locator('#presetSel option:checked').textContent()).startsWith(name));
      assert.ok((await p.locator('#presetStatus').textContent()).includes(name));
    }
  });
});

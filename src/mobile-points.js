/* Transactional point, skill and affix entry for the mobile optimizer. All edits (including
   copies) live in one short-lived draft; only the app owns canonical writes. */
(function (g) {
  'use strict';
  const tr = text => g.SGM_I18N?.translateText?.(text) ?? text;
  const media = '(max-width: 768px), (max-width: 950px) and (max-height: 540px) and (pointer: coarse)';
  const numberError = '点数须为可精确表示的非负整数。';
  const guestError = '支援嘉宾的点数合计最多 19 点。';
  const totalError = '招式总点数超出了可精确计算的数值范围。';
  const duplicateError = '同一招式不能使用重复词条。';
  const staleError = '配置已变更，请关闭后重新编辑。';

  // Never coerce a blank field to zero or round a large number silently.
  function integer(s) {
    if (!/^[0-9]+$/.test(s)) return null;
    const n = Number(s);
    return Number.isSafeInteger(n) ? n : null;
  }
  function checked(points, guest) {
    const values = points.map(integer);
    const index = values.findIndex((value,i) => value === null && points[i] !== '');
    if (index !== -1) return {error: numberError, index};
    const sum = values.reduce((a, b) => a + b, 0);
    if (!Number.isSafeInteger(sum)) return {error: totalError, index: 0};
    if (guest && sum > 19) return {error: guestError, index: 0, sum};
    return {values, sum};
  }
  const activeRows = () => Array.from(document.querySelectorAll('#movesBox > .mv'))
    .filter(row => !row.classList.contains('guest') || row.querySelector('#guestOn')?.checked);
  const inputsOf = row => Array.from(row.querySelectorAll('.pts .pt'));
  const locksOf = row => Array.from(row.querySelectorAll('.hard'), b => b.getAttribute('aria-pressed') === 'true');
  function context() {
    const chips = Array.from(document.querySelectorAll('#loadoutBar .loadout-groups button'));
    return JSON.stringify([document.querySelector('#varSel')?.value, document.body.dataset.planMode,
      document.body.dataset.page, chips.findIndex(b => b.getAttribute('aria-pressed') === 'true')]);
  }
  function rowSignature(row) {
    return JSON.stringify([row.querySelector('.mv-pick')?.value, inputsOf(row).map(el => el.value),
      locksOf(row), Array.from(row.querySelectorAll('.cur'), s => s.value)]);
  }
  function snapshot(row) {
    const inputs = inputsOf(row);
    // Native number controls can contain a valid integer in scientific notation.
    const original = inputs.map(el => {
      const n = el.valueAsNumber;
      return el.value && el.validity.valid && Number.isSafeInteger(n) && n >= 0 ? String(n) : el.value;
    });
    const guest = row.classList.contains('guest');
    const fixed = document.body.dataset.planMode !== 'custom';
    const label = (guest ? row.querySelector('.nm .wide-label')
      : row.querySelector(fixed ? '.nm .mv-slot-label' : '.nm .mv-label') || row.querySelector('.nm'))
      ?.textContent.trim() || row.id;
    const pick = row.querySelector('.mv-pick');
    const skill = pick?.value ?? '', skillLabel = pick?.selectedOptions[0]?.textContent.trim();
    const statControls = Array.from(row.querySelectorAll('.cur'));
    const stats = statControls.map(sel => sel.value), originalLocks = locksOf(row);
    const statOptions = statControls.map(sel => Array.from(sel.options, opt => ({id: opt.value, label: opt.text, disabled: opt.disabled})));
    // A blank affix has no identity to lock, including when restoring old saves.
    const locks = originalLocks.map((locked, i) => Boolean(locked && stats[i] !== '' && stats[i] != null));
    return {row, id: row.id, guest, label: tr(label), skill, skillLabel, originalSkill: skill,
      original, raw: original.slice(), placeholders: inputs.map(el => el.placeholder || '—'),
      stats, originalStats: stats.slice(), locks, originalLocks,
      statOptions, signature: rowSignature(row)};
  }
  // The backdrop belongs to the visible layer, not to a button underneath it.
  // Classify a physical press by its coordinates as well as its target: touch
  // hit adjustment can retarget a near miss to a button just inside the sheet.
  // Keep the shield for the compatibility click even if dismissal removes the
  // entire dialog. A new physical press is independent and is never debounced.
  let dropClickShield;
  function guardDismiss(sheet, getLayer, onDismiss, signal) {
    const win = sheet.ownerDocument.defaultView;
    const capture = {capture:true, passive:false, ...(signal ? {signal} : {})};
    let press;
    const layerNow = () => sheet.open && getLayer();
    const outside = (e, layer, physical = true) => {
      if (!physical) return !layer.contains(e.target);
      const r = layer.getBoundingClientRect();
      return e.clientX < r.left || e.clientX >= r.right || e.clientY < r.top || e.clientY >= r.bottom ||
        (!layer.contains(e.target) && e.target !== sheet && !e.target.contains?.(layer));
    };
    const eat = e => { if (e.cancelable) e.preventDefault(); e.stopImmediatePropagation(); };
    function shieldNextClick() {
      dropClickShield?.();
      const ctl = new win.AbortController();
      const done = () => { win.clearTimeout(timer); ctl.abort(); if (dropClickShield === done) dropClickShield = null; };
      // The timeout only releases orphan compatibility events on engines that
      // never emit a click. A real next pointerdown clears the shield immediately.
      const timer = win.setTimeout(done, 700);
      dropClickShield = done;
      const opts = {capture:true, passive:false, signal:ctl.signal};
      win.addEventListener('click', e => {
        // Real pointer clicks have a click count or pointerType. Let keyboard
        // and assistive activations through if the browser emitted no click.
        if (!e.detail && !e.pointerType) return;
        eat(e);
      }, opts);
      // Depending on the WebView, mouseup/touchend may follow pointerup after
      // the parent was restored. Don't let legacy handlers see that release.
      for (const type of ['mouseup','touchend']) win.addEventListener(type, eat, opts);
      win.addEventListener('pointerdown', done, opts);
      win.addEventListener('keydown', done, opts);
      win.addEventListener('blur', e => { if (e.target === win) done(); }, opts);
    }
    win.addEventListener('pointerdown', e => {
      const layer = layerNow();
      if (!layer || e.button !== 0 || !e.isPrimary) return;
      dropClickShield?.();
      press = {layer, id:e.pointerId, outside:outside(e,layer), x:e.clientX, y:e.clientY};
      if (press.outside) eat(e); // do not focus or press a control underneath
    }, capture);
    for (const type of ['touchstart','touchmove','mousedown']) win.addEventListener(type, e => {
      if (press?.outside) eat(e);
    }, capture);
    win.addEventListener('pointercancel', e => {
      if (press?.id === e.pointerId) press = null;
    }, capture);
    win.addEventListener('pointerup', e => {
      if (!press || press.id !== e.pointerId) return;
      const p = press; press = null;
      const layer = layerNow();
      if (!layer || (!p.outside && !outside(e,layer))) return;
      eat(e); shieldNextClick();
      if (p.layer === layer && p.outside && outside(e,layer) &&
          Math.hypot(e.clientX-p.x,e.clientY-p.y) <= 12) onDismiss();
    }, capture);
    // Click-only accessibility activation, and browsers without Pointer Events.
    win.addEventListener('click', e => {
      // A pending pointer click is owned by the just-dismissed layer, even if
      // this (persistent) guard was installed before its one-click shield.
      if (dropClickShield && (e.detail || e.pointerType)) {
        eat(e); return;
      }
      const layer = layerNow();
      if (layer && outside(e,layer,Boolean(e.detail || e.pointerType))) {
        eat(e); onDismiss();
      }
    }, capture);
  }

  let installed;
  function install(options = {}) {
    if (installed) return installed;
    if (typeof options.commit !== 'function') throw new TypeError('Quick points requires a synchronous commit adapter.');
    const mq = g.matchMedia(media);
    const sheet = document.createElement('dialog');
    sheet.id = 'quickPointsSheet';
    sheet.className = 'optimizer-sheet qp-sheet';
    sheet.dataset.i18nSkip = '';
    sheet.setAttribute('aria-labelledby', 'qpTitle qpRowName');
    sheet.innerHTML = `<div id="qpMain" class="qp-main">
      <div class="sheet-head qp-head">
        <div class="qp-head-left"><h2 id="qpTitle"></h2><span id="qpProgress" class="qp-progress"></span></div>
        <button type="button" class="action qp-cancel-head" id="qpCancel"></button>
      </div>
      <div class="sheet-content qp-body">
        <div id="qpSlotStrip" class="qp-slot-strip" role="tablist"></div>
        <div class="qp-skill-line"><div class="qp-context">
          <h3 id="qpRowName" class="qp-row-name" tabindex="-1" autofocus aria-live="polite" aria-atomic="true"></h3>
          <p id="qpSkill" class="qp-skill"></p></div>
          <button type="button" id="qpChangeSkill" class="action qp-change-skill" aria-controls="qpSkillHost"></button></div>
        <div class="qp-column-head" hidden aria-hidden="true"><span id="qpStatColumn"></span><span id="qpPointColumn"></span><span id="qpLockColumn"></span></div>
        <div class="qp-fields">${[0,1,2].map(i => `<div class="qp-field" data-slot="${i}">
          <label for="qpSlot${i+1}"></label>
          <button type="button" class="action qp-stat" data-slot="${i}" aria-controls="qpAffixHost" aria-expanded="false" aria-describedby="qpError" hidden>
            <span class="qp-slot-no" aria-hidden="true">${i+1}</span><span class="qp-stat-label"></span>
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>
          </button>
          <div class="qp-stepper">
            <button type="button" class="action qp-minus" data-step="-1" data-for="${i}">−</button>
            <input class="qp-input" id="qpSlot${i+1}" data-slot="${i}" type="text" inputmode="numeric"
              enterkeyhint="next" pattern="[0-9]+" autocomplete="off" placeholder="—" aria-describedby="qpError">
            <button type="button" class="action qp-plus" data-step="1" data-for="${i}">+</button></div>
          <button type="button" class="action qp-lock" data-slot="${i}" aria-pressed="false" hidden>
            <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path class="qp-shackle" d="M8 11V8a4 4 0 0 1 7.7-1.5"/><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M12 15v2"/>
            </svg>
          </button></div>`).join('')}</div>
        <div class="qp-quick-bar" id="qpQuickBar">
          <span class="qp-quick-label" id="qpQuickLabel"></span>
          <div class="qp-quick-chips">
            ${[0,3,5,7,10].map(v => `<button type="button" class="qp-qchip" data-qval="${v}">${v}</button>`).join('')}
            <button type="button" class="qp-qchip qp-qchip-preset" id="qpPresetBtn" data-qpreset="avg"></button>
          </div>
        </div>
        <div class="qp-summary">
          <div class="qp-meta">
            <span id="qpSumLabel"></span>
            <output id="qpSum" aria-labelledby="qpSumLabel" for="qpSlot1 qpSlot2 qpSlot3"></output>
            <span id="qpStatPreview" class="qp-stat-preview"></span>
          </div>
          <button type="button" class="qp-qchip qp-qchip-clear" id="qpRowClearBtn" data-qpreset="clear"></button>
          <button type="button" id="qpCopy" class="action qp-copy"></button>
        </div>
        <p id="qpError" class="qp-error" role="alert" hidden></p>
      </div>
      <div class="sheet-foot qp-actions qp-thumb-foot">
        <button type="button" class="action qp-page-step" id="qpPrev"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m14 6-6 6 6 6"/></svg><span class="qp-step-text"></span></button>
        <button type="button" class="primary" id="qpDone"></button>
        <button type="button" class="action qp-page-step" id="qpNext"><span class="qp-step-text"></span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m10 6 6 6-6 6"/></svg></button>
      </div>
    </div><div id="qpCopyHost" class="qp-copy-host" hidden></div><div id="qpSkillHost" class="qp-skill-host" hidden></div><div id="qpAffixHost" hidden></div>`;
    document.body.append(sheet);
    const el = id => sheet.querySelector('#' + id);
    const main = el('qpMain'), host = el('qpCopyHost'), fields = Array.from(sheet.querySelectorAll('.qp-input'));
    const skillHost = el('qpSkillHost'), affixHost = el('qpAffixHost'), selects = Array.from(sheet.querySelectorAll('.qp-stat')),
      lockButtons = Array.from(sheet.querySelectorAll('.qp-lock'));
    let session = null, panel = null, panelKind = '', panelSlot = -1, activeSlot = 0;
    function words() {
      for (const [id, key] of Object.entries({qpTitle:session.hasAffixes ? '点数与词条' : '快速配点', qpChangeSkill:'更换招式', qpSumLabel:'点数合计', qpCopy:'复制到其他招式',
        qpStatColumn:'词条', qpPointColumn:'点数', qpLockColumn:'锁定', qpCancel:'取消', qpDone:'完成'})) el(id).textContent = tr(key);
      for (const [id, key] of [['qpPrev', '上一招'], ['qpNext', '下一招']]) {
        const button = el(id); button.title = tr(key); button.setAttribute('aria-label', tr(key));
        const span = button.querySelector('.qp-step-text');
        if (span) span.textContent = tr(key);
      }
      el('qpRowClearBtn').textContent = tr('清空本招');
      sheet.querySelector('.qp-column-head').hidden = !session.hasAffixes;
      fields.forEach((f, i) => {
        const wrap = f.closest('.qp-field'), name = tr('槽位 ' + (i + 1));
        wrap.querySelector('label').textContent = name;
        selects[i].hidden = lockButtons[i].hidden = !session.hasAffixes;
        f.setAttribute('aria-label', name + ' · ' + tr('点数'));
        wrap.querySelector('.qp-minus').setAttribute('aria-label', name + ' · ' + tr('减少点数'));
        wrap.querySelector('.qp-plus').setAttribute('aria-label', name + ' · ' + tr('增加点数'));
      });
    }
    function error(key = '') {
      const err = el('qpError');
      const text = key ? tr(key) : '';
      if (err.textContent !== text) err.textContent = text;
      err.hidden = !key;
    }
    function current() { return session.rows[session.at]; }
    function focusField(i) { fields[i].focus(); fields[i].select(); }
    const duplicateSlots = stats => stats.map((v, i) => v !== '' && stats.some((other, j) => i !== j && other === v));
    function updateAffixes(r) {
      if (!session.hasAffixes) return false;
      const dup = duplicateSlots(r.stats);
      selects.forEach((sel, i) => {
        sel.setAttribute('aria-invalid', String(dup[i]));
        const name = r.stats[i] === '' ? tr('未录入') : r.statOptions[i].find(o => o.id === r.stats[i])?.label || tr('未录入');
        if (sel.value !== r.stats[i] || !sel.hasAttribute('data-value')) {
          sel.value = sel.dataset.value = r.stats[i];
        }
        if (sel.querySelector('.qp-stat-label').textContent !== name) sel.querySelector('.qp-stat-label').textContent = name;
        sel.setAttribute('aria-label', tr('槽位 ' + (i + 1)) + ' · ' + tr('当前词条') + ' · ' + name);
        sel.disabled = !g.SGM_MOBILE_AFFIXES;
        const locked = r.locks[i], lock = lockButtons[i];
        lock.disabled = r.stats[i] === '';
        lock.setAttribute('aria-pressed', String(locked));
        const action = tr(locked ? '解除锁定' : '锁定当前词条');
        lock.title = action;
        lock.setAttribute('aria-label', tr('槽位 ' + (i + 1)) + ' · ' + action);
        lock.querySelector('.qp-shackle').setAttribute('d', locked ? 'M8 11V8a4 4 0 0 1 8 0v3' : 'M8 11V8a4 4 0 0 1 7.7-1.5');
      });
      return dup.includes(true);
    }
    function feedback() {
      const r = current(), result = checked(r.raw, r.guest);
      fields.forEach((f, i) => {
        const n = integer(r.raw[i]);
        f.setAttribute('aria-invalid', String((n === null && r.raw[i] !== '') || (r.guest && result.sum > 19)));
        const wrap = f.closest('.qp-field');
        wrap.querySelector('.qp-minus').disabled = n === null || n === 0;
        wrap.querySelector('.qp-plus').disabled = (n === null && r.raw[i] !== '') || n === Number.MAX_SAFE_INTEGER || (r.guest && result.sum >= 19);
      });
      const automatic = sheet.dataset.qpMode !== 'custom' && r.raw.includes('');
      const hasPoints = r.raw.some(value => value !== '');
      const sum = result.sum === undefined ? '—' : String(result.sum);
      el('qpSumLabel').textContent = tr(automatic ? hasPoints ? '已录入' : '自动配点' : '点数合计');
      const budget = r.guest ? 19 : Math.max(14, result.sum ?? 0);
      el('qpSum').value = automatic
        ? hasPoints ? sum + ' / ' + budget : String(budget)
        : r.guest ? sum + ' / 19' : sum;
      const duplicates = updateAffixes(r);
      error(result.error || (duplicates ? duplicateError : ''));
      // Keep "Done" available when a different row is invalid: it takes the
      // user directly to that draft without committing any partial changes.
      el('qpDone').disabled = Boolean(duplicates);
      el('qpCopy').disabled = !!result.error || session.rows.length < 2 || !g.SGM_POINT_COPY;
      updateSlotStrip();
      updateQuickBar(r);
      updateStatPreview(r);
    }
    function setActiveSlot(i) {
      activeSlot = (i >= 0 && i < 3) ? i : 0;
      sheet.querySelectorAll('.qp-field').forEach((f, idx) => {
        f.dataset.focused = String(idx === activeSlot);
      });
      const lbl = el('qpQuickLabel');
      if (lbl) lbl.textContent = tr('槽位 ' + (activeSlot + 1)) + ' ' + tr('快填');
    }
    function updateQuickBar(r) {
      const presetBtn = el('qpPresetBtn');
      if (presetBtn) presetBtn.textContent = r.guest ? '8/6/5' : '5/5/4';
      setActiveSlot(activeSlot);
    }
    function updateSlotStrip() {
      const strip = el('qpSlotStrip');
      if (!strip || !session) return;
      strip.innerHTML = session.rows.map((row, idx) => {
        const res = checked(row.raw, row.guest);
        const sumText = res.sum === undefined ? '—' : String(res.sum);
        const shortLabel = row.guest ? tr('嘉宾') : tr('招') + (idx + 1);
        const active = idx === session.at;
        const hasErr = Boolean(res.error) || duplicateSlots(row.stats).includes(true);
        return `<button type="button" class="qp-strip-pill${active ? ' on' : ''}${hasErr ? ' err' : ''}" data-strip-idx="${idx}" role="tab" aria-selected="${active}">${shortLabel}<small>${sumText}</small></button>`;
      }).join('');
    }
    function updateStatPreview(r) {
      const box = el('qpStatPreview');
      if (!box) return;
      if (typeof options.linePercent !== 'function') { box.textContent = ''; return; }
      const parts = [];
      for (let i = 0; i < 3; i++) {
        if (r.stats[i] === '') continue;
        const pts = integer(r.raw[i]);
        const name = r.statOptions[i].find(o => o.id === r.stats[i])?.label || '';
        const short = name.length > 2 ? name.slice(0, 2) : name;
        const pct = pts === null ? '—' : (Number(r.stats[i]) === 8 ? String(pts) : options.linePercent(Number(r.stats[i]), pts, r.guest) + '%');
        parts.push(`${short} ${pct}`);
      }
      box.textContent = parts.join(' · ');
    }
    function show(at) {
      session.at = at;
      const r = current(), n = session.rows.length;
      // 最优配点只保留「招式槽 N」编号：不显示招式名，也不提供更换招式入口。
      const showSkill = sheet.dataset.qpMode === 'custom';
      el('qpProgress').textContent = (at + 1) + ' / ' + n;
      el('qpRowName').textContent = r.label;
      el('qpSkill').hidden = !showSkill;
      el('qpSkill').textContent = r.skillLabel || tr('未选择');
      el('qpChangeSkill').hidden = !showSkill;
      el('qpChangeSkill').disabled = !showSkill || !g.SGM_MOBILE_SKILLS || typeof options.groups !== 'function' || Boolean(r.row.querySelector('.mv-pick')?.disabled);
      el('qpPrev').disabled = at === 0;
      el('qpNext').disabled = at + 1 === n;
      fields.forEach((f, i) => {
        f.value = r.raw[i];
        f.placeholder = r.placeholders[i] || '—';
        f.enterKeyHint = i === 2 && at + 1 === n ? 'done' : 'next';
      });
      feedback();
    }
    function fresh() {
      const rows = activeRows();
      return context() === session.context && rows.length === session.rows.length &&
        session.rows.every((r, i) => r.row === rows[i] && r.signature === rowSignature(r.row));
    }
    function returnMain() {
      const kind = panelKind, slot = panelSlot;
      panelKind = ''; panelSlot = -1;
      if (kind === 'affix' && selects[slot]) selects[slot].setAttribute('aria-expanded', 'false');
      const child = panel; panel = null;
      child?.close();
      host.hidden = true;
      skillHost.hidden = true;
      affixHost.hidden = true;
      main.hidden = false;
      sheet.setAttribute('aria-labelledby', 'qpTitle qpRowName');
      sheet.removeAttribute('aria-label');
      if (session && sheet.open) {
        show(session.at);
        const back = kind === 'affix' ? selects[slot] : el(kind === 'skill' ? 'qpChangeSkill' : 'qpCopy');
        (back.disabled ? el('qpRowName') : back).focus({preventScroll:true});
      }
    }
    function end() {
      if (!session) return;
      const trigger = session.trigger;
      session = null;
      returnMain();
      host.replaceChildren(); skillHost.replaceChildren(); affixHost.replaceChildren();
      if (mq.matches && trigger.isConnected && !document.querySelector('dialog[open]')) trigger.focus({preventScroll: true});
    }
    function close() { if (sheet.open) sheet.close(); end(); }
    function open(trigger, initialSlot = 0) {
      if (session || !mq.matches || document.querySelector('dialog[open]')) return;
      const rows = activeRows().map(snapshot);
      const at = rows.findIndex(r => r.row === trigger.closest('.mv'));
      if (at < 0 || rows.some(r => r.raw.length !== 3)) return;
      const mode = document.body.dataset.planMode, hasAffixes = true;
      if (hasAffixes && rows.some(r => r.stats.length !== 3 || r.locks.length !== 3)) return;
      activeSlot = (initialSlot >= 0 && initialSlot < 3) ? initialSlot : 0;
      session = {trigger, rows, at, hasAffixes, context: context()};
      sheet.dataset.qpAffixes = String(hasAffixes);
      sheet.dataset.qpMode = mode === 'custom' ? 'custom' : 'retake';
      words(); show(at);
      sheet.showModal();
      el('qpRowName').focus({preventScroll:true});
    }
    function commit() {
      if (!fresh()) { error(staleError); return; }
      const changes = [];
      let worst = 0;
      for (const [at, r] of session.rows.entries()) {
        const result = checked(r.raw, r.guest);
        if (result.error) { show(at); focusField(result.index); return; }
        worst += 12 + 3 * result.sum; // same safe arithmetic envelope as collect()
        if (!Number.isSafeInteger(worst)) { show(at); focusField(0); error(totalError); return; }
        const change = {row: r.row, points: result.values};
        if (session.hasAffixes) {
          const dup = duplicateSlots(r.stats), index = dup.indexOf(true);
          if (index >= 0) { show(at); selects[index].focus(); return; }
          if (r.stats.some((v, i) => v !== r.originalStats[i])) change.stats = r.stats.slice();
          if (r.locks.some((v, i) => v !== r.originalLocks[i])) change.locks = r.locks.slice();
        }
        if (r.skill !== r.originalSkill) change.skill = r.skill;
        if ('skill' in change || change.stats || change.locks ||
            result.values.some((v, i) => v !== integer(r.original[i]))) changes.push(change);
      }
      if (changes.length && options.commit(changes) === false) { error(staleError); return; }
      close();
    }
    function copy() {
      const r = current(), source = checked(r.raw, r.guest);
      if (source.error) { feedback(); return; }
      if (!fresh()) { error(staleError); return; }
      if (!g.SGM_POINT_COPY) return;
      main.hidden = true;
      host.hidden = false; panelKind = 'copy';
      sheet.removeAttribute('aria-labelledby');
      sheet.setAttribute('aria-label', tr('复制到其他招式'));
      const showSkill = sheet.dataset.qpMode === 'custom';
      panel = g.SGM_POINT_COPY.open({host, sourceId: r.id, points: source.values.slice(),
        rows: session.rows.map(item => ({id: item.id, label: showSkill && item.skill && item.skillLabel ? item.label + ' · ' + item.skillLabel : item.label,
          guest: item.guest, locks: item.locks.slice(), points: item.raw.map(x => integer(x) ?? x)})),
        onApply(ids, values) {
          if (!session) return;
          for (const item of session.rows) {
            if (item.id === r.id || !ids.includes(item.id) || checked(values.map(v => v == null ? '' : String(v)), item.guest).error) continue;
            if (item.locks.some((locked, i) => locked && integer(item.raw[i]) !== values[i])) continue;
            item.raw = values.map(v => v == null ? '' : String(v));
          }
          returnMain();
        }, onCancel: returnMain});
      if (!panel) returnMain();
    }
    function changeSkill() {
      if (sheet.dataset.qpMode !== 'custom') return;
      if (panelKind || !g.SGM_MOBILE_SKILLS || typeof options.groups !== 'function') return;
      if (!fresh()) { error(staleError); return; }
      const r = current();
      const groups = options.groups(r.row, session.rows.map(({row, skill}) => ({row, skill})));
      if (!Array.isArray(groups)) return;
      const list = groups.flatMap(group => group.options || []);
      main.hidden = true; skillHost.hidden = false; panelKind = 'skill';
      sheet.removeAttribute('aria-labelledby');
      sheet.setAttribute('aria-label', tr('更换招式'));
      panel = g.SGM_MOBILE_SKILLS.open({host: skillHost, row: r.row, groups, selected: r.skill,
        paint: typeof options.paint === 'function' ? (canvas, id) => options.paint(canvas, id, r.row) : undefined,
        onChoose(id) {
          if (!session || panelKind !== 'skill') return;
          const choice = list.find(option => option.id === id && !option.disabled);
          if (choice || id === '') {
            r.skill = id;
            r.skillLabel = choice?.label || tr('未选择');
          }
          returnMain();
        }, onCancel: returnMain});
      if (!panel) returnMain();
    }
    function changeAffix(i) {
      if (!session?.hasAffixes || panelKind || !g.SGM_MOBILE_AFFIXES || !Number.isInteger(i) || !selects[i]) return;
      if (!fresh()) { error(staleError); return; }
      const r = current(), available = r.statOptions[i], used = r.stats.filter((v, j) => j !== i && v !== '');
      const slotLabel = tr('槽位 ' + (i + 1));
      main.hidden = true; affixHost.hidden = false; panelKind = 'affix'; panelSlot = i;
      selects[i].setAttribute('aria-expanded', 'true');
      sheet.removeAttribute('aria-labelledby');
      sheet.setAttribute('aria-label', slotLabel + ' · ' + tr('当前词条'));
      panel = g.SGM_MOBILE_AFFIXES.open({host: affixHost, options: available, selected: r.stats[i], used, slotLabel,
        onChoose(id) {
          if (!session || panelKind !== 'affix' || panelSlot !== i) return;
          if (!available.some(o => o.id === id && !o.disabled) || (id !== '' && used.includes(id))) return;
          r.stats[i] = id;
          if (id === '') r.locks[i] = false;
          returnMain();
        }, onCancel: returnMain});
      if (!panel) returnMain();
    }
    sheet.addEventListener('input', e => {
      if (!session || !e.target.matches('.qp-input')) return;
      current().raw[Number(e.target.dataset.slot)] = e.target.value;
      feedback();
    });
    sheet.addEventListener('focusin', e => {
      if (e.target.matches('.qp-input')) {
        setActiveSlot(Number(e.target.dataset.slot));
        e.target.select();
      }
    });
    sheet.addEventListener('keydown', e => {
      if (!session || !e.target.matches('.qp-input') || e.key !== 'Enter' || e.isComposing ||
          e.altKey || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      const i = Number(e.target.dataset.slot);
      if (current().raw[i] !== '' && integer(current().raw[i]) === null) { feedback(); return; }
      if (i < 2) focusField(i + 1);
      else if (session.at + 1 < session.rows.length) { show(session.at + 1); focusField(0); }
      else el('qpDone').focus();
    });
    sheet.addEventListener('click', e => {
      if (!session) return;
      const b = e.target.closest('button');
      if (!b || b.disabled || !main.contains(b)) return;
      if (b.dataset.stripIdx !== undefined) {
        const idx = Number(b.dataset.stripIdx);
        if (idx >= 0 && idx < session.rows.length) {
          show(idx);
          el('qpRowName').focus({preventScroll:true});
        }
      } else if (b.dataset.qval !== undefined) {
        const i = activeSlot;
        fields[i].value = current().raw[i] = b.dataset.qval;
        setActiveSlot((i + 1) % 3);
        feedback();
      } else if (b.dataset.qpreset) {
        const r = current();
        if (b.dataset.qpreset === 'avg') {
          const defs = r.guest ? ['8', '6', '5'] : ['5', '5', '4'];
          defs.forEach((v, idx) => { fields[idx].value = r.raw[idx] = v; });
        } else if (b.dataset.qpreset === 'clear') {
          for (let idx = 0; idx < 3; idx++) fields[idx].value = r.raw[idx] = '';
          setActiveSlot(0);
        }
        feedback();
      } else if (b.dataset.step) {
        const i = Number(b.dataset.for), n = current().raw[i] === '' ? 0 : integer(current().raw[i]);
        if (n === null) return;
        setActiveSlot(i);
        const v = n + Number(b.dataset.step);
        if (Number.isSafeInteger(v) && v >= 0) fields[i].value = current().raw[i] = String(v);
        feedback();
      } else if (b.id === 'qpPrev' || b.id === 'qpNext') {
        show(session.at + (b.id === 'qpNext' ? 1 : -1));
        el('qpRowName').focus({preventScroll:true});
      } else if (b.matches('.qp-stat')) changeAffix(Number(b.dataset.slot));
      else if (b.matches('.qp-lock') && session.hasAffixes) {
        const i = Number(b.dataset.slot), r = current();
        if (r.stats[i] !== '') r.locks[i] = !r.locks[i];
        feedback();
      } else if (b.id === 'qpChangeSkill') changeSkill();
      else if (b.id === 'qpCancel') close();
      else if (b.id === 'qpDone') commit();
      else if (b.id === 'qpCopy') copy();
    });
    const visibleLayer = () => !session ? null : panelKind === 'copy' ? host.firstElementChild :
      panelKind === 'skill' ? skillHost.firstElementChild : panelKind === 'affix' ? affixHost.firstElementChild : main;
    const dismissLayer = () => { if (panelKind) returnMain(); else close(); };
    guardDismiss(sheet, visibleLayer, dismissLayer);
    sheet.addEventListener('cancel', e => { e.preventDefault(); e.stopPropagation(); dismissLayer(); });
    sheet.addEventListener('close', () => { if (!sheet.open) end(); });
    mq.addEventListener('change', () => { if (!mq.matches) close(); });
    g.addEventListener('sgm:langchange', close);
    document.addEventListener('click', e => {
      const trigger = e.target.closest?.('#movesBox .mv-quick-points');
      if (trigger && !trigger.disabled) {
        const pill = e.target.closest?.('[data-pill-slot]');
        open(trigger, pill ? Number(pill.dataset.pillSlot) : 0);
      }
    });
    installed = Object.freeze({close});
    return installed;
  }
  g.SGM_MOBILE_POINTS = Object.freeze({install, guardDismiss});
})(window);

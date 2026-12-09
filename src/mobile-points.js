/* Transactional point entry for the mobile optimizer. All edits (including
   copies) live in one short-lived draft; only the app owns canonical writes. */
(function (g) {
  'use strict';
  const tr = text => g.SGM_I18N?.translateText?.(text) ?? text;
  const media = '(max-width: 768px), (max-width: 950px) and (max-height: 540px) and (pointer: coarse)';
  const numberError = '点数须为可精确表示的非负整数。';
  const guestError = '支援嘉宾的点数合计最多 19 点。';
  const totalError = '招式总点数超出了可精确计算的数值范围。';
  const staleError = '配置已变更，请关闭后重新编辑。';

  // Never coerce a blank field to zero or round a large number silently.
  function integer(s) {
    if (!/^[0-9]+$/.test(s)) return null;
    const n = Number(s);
    return Number.isSafeInteger(n) ? n : null;
  }
  function checked(points, guest) {
    const values = points.map(integer);
    const index = values.indexOf(null);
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
    const label = (guest ? row.querySelector('.nm .wide-label') : row.querySelector('.nm'))?.textContent.trim() || row.id;
    const pick = row.querySelector('.mv-pick');
    return {row, id: row.id, guest, label: tr(label), skill: pick?.value ? pick.selectedOptions[0]?.textContent.trim() : '',
      original, raw: original.slice(), locks: locksOf(row), signature: rowSignature(row)};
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
      <div class="sheet-head qp-head"><h2 id="qpTitle"></h2><span id="qpProgress" class="qp-progress"></span></div>
      <div class="sheet-content qp-body">
        <h3 id="qpRowName" class="qp-row-name" aria-live="polite" aria-atomic="true"></h3>
        <p id="qpSkill" class="qp-skill"></p>
        <div class="qp-fields">${[0,1,2].map(i => `<div class="qp-field">
          <label for="qpSlot${i+1}"></label><div class="qp-stepper">
          <button type="button" class="action qp-minus" data-step="-1" data-for="${i}">−</button>
          <input class="qp-input" id="qpSlot${i+1}" data-slot="${i}" type="text" inputmode="numeric"
            enterkeyhint="next" pattern="[0-9]+" autocomplete="off" required aria-describedby="qpError">
          <button type="button" class="action qp-plus" data-step="1" data-for="${i}">+</button></div></div>`).join('')}</div>
        <div class="qp-meta"><span id="qpSumLabel"></span><output id="qpSum" aria-labelledby="qpSumLabel" for="qpSlot1 qpSlot2 qpSlot3"></output></div>
        <p id="qpError" class="qp-error" role="alert" hidden></p>
        <button type="button" id="qpCopy" class="action qp-copy"></button>
      </div>
      <nav class="qp-nav"><button type="button" class="action" id="qpPrev"></button><button type="button" class="action" id="qpNext"></button></nav>
      <div class="sheet-foot qp-actions"><button type="button" class="action" id="qpCancel"></button><button type="button" class="primary" id="qpDone"></button></div>
    </div><div id="qpCopyHost" class="qp-copy-host" hidden></div>`;
    document.body.append(sheet);
    const el = id => sheet.querySelector('#' + id);
    const main = el('qpMain'), host = el('qpCopyHost'), fields = Array.from(sheet.querySelectorAll('.qp-input'));
    let session = null, panel = null;
    function words() {
      for (const [id, key] of Object.entries({qpTitle:'快速配点', qpSumLabel:'点数合计', qpCopy:'复制到其他招式',
        qpPrev:'上一招', qpNext:'下一招', qpCancel:'取消', qpDone:'完成'})) el(id).textContent = tr(key);
      fields.forEach((f, i) => {
        const wrap = f.closest('.qp-field'), name = tr('槽位 ' + (i + 1));
        wrap.querySelector('label').textContent = name;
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
    function feedback() {
      const r = current(), result = checked(r.raw, r.guest);
      fields.forEach((f, i) => {
        const n = integer(r.raw[i]);
        f.setAttribute('aria-invalid', String(n === null || (r.guest && result.sum > 19)));
        const wrap = f.closest('.qp-field');
        wrap.querySelector('.qp-minus').disabled = n === null || n === 0;
        wrap.querySelector('.qp-plus').disabled = n === null || n === Number.MAX_SAFE_INTEGER || (r.guest && result.sum >= 19);
      });
      const sum = result.sum === undefined ? '—' : String(result.sum);
      el('qpSum').value = r.guest ? sum + ' / 19' : sum;
      error(result.error);
      el('qpCopy').disabled = !!result.error || session.rows.length < 2 || !g.SGM_POINT_COPY;
    }
    function show(at) {
      session.at = at;
      const r = current(), n = session.rows.length;
      el('qpProgress').textContent = (at + 1) + ' / ' + n;
      el('qpRowName').textContent = r.label;
      el('qpSkill').textContent = r.skill;
      el('qpSkill').hidden = !r.skill;
      el('qpPrev').disabled = at === 0;
      el('qpNext').disabled = at + 1 === n;
      fields.forEach((f, i) => {
        f.value = r.raw[i];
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
      panel = null;
      host.hidden = true;
      main.hidden = false;
      sheet.setAttribute('aria-labelledby', 'qpTitle qpRowName');
      sheet.removeAttribute('aria-label');
      if (session && sheet.open) { show(session.at); el('qpCopy').focus(); }
    }
    function end() {
      if (!session) return;
      const trigger = session.trigger;
      session = null;
      if (panel) panel.close();
      returnMain();
      host.replaceChildren();
      if (mq.matches && trigger.isConnected && !document.querySelector('dialog[open]')) trigger.focus({preventScroll: true});
    }
    function close() { if (sheet.open) sheet.close(); end(); }
    function open(trigger) {
      if (session || !mq.matches || document.querySelector('dialog[open]')) return;
      const rows = activeRows().map(snapshot);
      const at = rows.findIndex(r => r.row === trigger.closest('.mv'));
      if (at < 0 || rows.some(r => r.raw.length !== 3)) return;
      session = {trigger, rows, at, context: context()};
      words(); show(at);
      sheet.showModal();
      focusField(0);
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
        if (result.values.some((v, i) => v !== integer(r.original[i]))) {
          changes.push({row: r.row, points: result.values});
        }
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
      host.hidden = false;
      sheet.removeAttribute('aria-labelledby');
      sheet.setAttribute('aria-label', tr('复制到其他招式'));
      panel = g.SGM_POINT_COPY.open({host, sourceId: r.id, points: source.values.slice(),
        rows: session.rows.map(item => ({id: item.id, label: item.skill ? item.label + ' · ' + item.skill : item.label,
          guest: item.guest, locks: item.locks.slice(), points: item.raw.map(x => integer(x) ?? x)})),
        onApply(ids, values) {
          if (!session) return;
          for (const item of session.rows) {
            if (item.id === r.id || !ids.includes(item.id) || checked(values.map(String), item.guest).error) continue;
            if (item.locks.some((locked, i) => locked && integer(item.raw[i]) !== values[i])) continue;
            item.raw = values.map(String);
          }
          returnMain();
        }, onCancel: returnMain});
      if (!panel) returnMain();
    }
    sheet.addEventListener('input', e => {
      if (!session || !e.target.matches('.qp-input')) return;
      current().raw[Number(e.target.dataset.slot)] = e.target.value;
      feedback();
    });
    sheet.addEventListener('focusin', e => { if (e.target.matches('.qp-input')) e.target.select(); });
    sheet.addEventListener('keydown', e => {
      if (!session || !e.target.matches('.qp-input') || e.key !== 'Enter' || e.isComposing ||
          e.altKey || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      const i = Number(e.target.dataset.slot);
      if (integer(current().raw[i]) === null) { feedback(); return; }
      if (i < 2) focusField(i + 1);
      else if (session.at + 1 < session.rows.length) { show(session.at + 1); focusField(0); }
      else el('qpDone').focus();
    });
    sheet.addEventListener('click', e => {
      if (!session) return;
      if (e.target === sheet) {
        const rect = sheet.getBoundingClientRect();
        if (e.clientX < rect.left || e.clientX >= rect.right || e.clientY < rect.top || e.clientY >= rect.bottom) close();
        return;
      }
      const b = e.target.closest('button');
      if (!b || b.disabled || !main.contains(b)) return;
      if (b.dataset.step) {
        const i = Number(b.dataset.for), n = integer(current().raw[i]);
        if (n === null) return;
        const v = n + Number(b.dataset.step);
        if (Number.isSafeInteger(v) && v >= 0) fields[i].value = current().raw[i] = String(v);
        feedback();
      } else if (b.id === 'qpPrev' || b.id === 'qpNext') {
        show(session.at + (b.id === 'qpNext' ? 1 : -1));
        focusField(0);
      } else if (b.id === 'qpCancel') close();
      else if (b.id === 'qpDone') commit();
      else if (b.id === 'qpCopy') copy();
    });
    sheet.addEventListener('cancel', e => { e.preventDefault(); close(); });
    sheet.addEventListener('close', () => { if (!sheet.open) end(); });
    mq.addEventListener('change', () => { if (!mq.matches) close(); });
    g.addEventListener('sgm:langchange', close);
    document.addEventListener('click', e => {
      const trigger = e.target.closest?.('#movesBox .mv-quick-points');
      if (trigger && !trigger.disabled) open(trigger);
    });
    installed = Object.freeze({close});
    return installed;
  }
  g.SGM_MOBILE_POINTS = Object.freeze({install});
})(window);

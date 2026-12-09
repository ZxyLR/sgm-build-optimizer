/* Inline, draft-only stat picker. Values and official localized labels are supplied
   by the editor: the group map is for presentation, never a second list of legal stats. */
(function (g) {
  'use strict';
  const tr = key => g.SGM_I18N?.translateText?.(key) ?? key;
  const families = [
    {kind:'offense', title:'进攻词条', ids:['0','1','2','3','4']},
    {kind:'defense', title:'防守词条', ids:['9','10','11','12']},
    {kind:'utility', title:'功能词条', ids:['5','6','7','8','13']}
  ];
  const svgNS = 'http://www.w3.org/2000/svg';
  let serial = 0;
  function open({host, options, selected = '', used = [], slotLabel = '', onChoose, onCancel} = {}) {
    if (!host || !Array.isArray(options) || typeof onChoose !== 'function') return null;
    const doc = host.ownerDocument, sheet = host.closest('dialog'), uid = 'ma' + (++serial);
    const node = (tag, cls, content) => {
      const el = doc.createElement(tag);
      el.className = cls;
      if (content != null) el.textContent = content;
      return el;
    };
    const icon = (d, cls) => {
      const svg = doc.createElementNS(svgNS,'svg'), path = doc.createElementNS(svgNS,'path');
      svg.setAttribute('class',cls); svg.setAttribute('viewBox','0 0 20 20');
      svg.setAttribute('aria-hidden','true'); svg.setAttribute('focusable','false');
      path.setAttribute('d',d); svg.append(path); return svg;
    };
    const panel = node('section','ma-picker'); panel.dataset.i18nSkip = '';
    const head = node('div','ma-head');
    const back = node('button','ma-back'); back.type = 'button';
    back.title = tr('返回'); back.setAttribute('aria-label',tr('返回'));
    back.append(icon('M12.5 4.5 7 10l5.5 5.5','ma-back-icon'));
    const titleBox = node('div','ma-titles');
    const slot = node('p','ma-slot',slotLabel); slot.id = uid+'Slot';
    if (slotLabel) titleBox.append(slot);
    const title = node('h3','ma-title',tr('选择词条')); title.id = uid+'Title';
    panel.setAttribute('aria-labelledby', title.id + (slotLabel ? ' '+slot.id : ''));
    titleBox.append(title); head.append(back,titleBox); panel.append(head);
    const scroll = node('div','ma-scroll');
    const taken = new Set(Array.from(used || [], v => String(v ?? '')).filter(Boolean));
    const picked = String(selected ?? ''), ids = new Set(), buttons = [];
    const buckets = families.map(f => ({...f, list:[]}));
    function button(option, id) {
      const empty = id === '', checked = id === picked, occupied = !empty && taken.has(id);
      const el = node('button','ma-option' + (empty ? ' ma-clear' : '')); el.type = 'button';
      el.dataset.statId = id; el.setAttribute('aria-pressed',String(checked));
      el.disabled = Boolean(option.disabled || occupied);
      const copy = node('span','ma-copy');
      copy.append(node('span','ma-label',empty ? tr('未录入') : String(option.label ?? id)));
      if (occupied) copy.append(node('span','ma-used',tr('其他槽位已用')));
      el.append(copy);
      if (checked) el.append(icon('m4 10 4 4 8-8','ma-check'));
      return el;
    }
    for (const option of options) {
      if (option?.id == null) continue;
      const id = String(option.id);
      if (ids.has(id)) continue;
      ids.add(id);
      const b = button(option,id);
      if (!id) { head.append(b); continue; }
      const bucket = buckets.find(group => group.ids.includes(id)) || buckets[buckets.length-1];
      bucket.list.push(b);
    }
    for (const {kind,title:key,list} of buckets) {
      if (!list.length) continue;
      const section = node('section','ma-group'); section.dataset.family = kind;
      const label = node('h4','ma-group-title',tr(key)); label.id = uid+kind;
      section.setAttribute('aria-labelledby',label.id);
      const grid = node('div','ma-grid'); grid.append(...list);
      section.append(label,grid); scroll.append(section); buttons.push(...list);
    }
    const clear = head.querySelector('.ma-clear');
    if (clear) buttons.unshift(clear);
    panel.append(scroll); host.replaceChildren(panel);
    const ctl = new doc.defaultView.AbortController(), events = {signal:ctl.signal};
    let finished = false;
    function finish(reason,id) {
      if (finished) return;
      finished = true; ctl.abort(); panel.remove();
      if (reason === 'choose') onChoose(id);
      else if (reason === 'cancel') onCancel?.();
    }
    panel.addEventListener('click',e => {
      const b = e.target.closest('button');
      if (b === back) finish('cancel');
      else if (b && panel.contains(b) && !b.disabled && b.hasAttribute('data-stat-id')) finish('choose',b.dataset.statId);
    },events);
    panel.addEventListener('keydown',e => {
      if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault(); e.stopPropagation(); finish('cancel'); return;
      }
      if (!e.target.matches('.ma-option') || e.altKey || e.ctrlKey || e.metaKey ||
          !['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
      const available = buttons.filter(b => !b.disabled), at = available.indexOf(e.target);
      if (at < 0) return;
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? available.length-1 :
        Math.max(0,Math.min(available.length-1,at + (e.key === 'ArrowLeft' ? -1 : 1)));
      e.preventDefault(); available[next]?.focus();
    },events);
    sheet?.addEventListener('cancel',e => {
      e.preventDefault(); e.stopImmediatePropagation(); finish('cancel');
    },{capture:true,signal:ctl.signal});
    sheet?.addEventListener('close',() => { if (!sheet.open) finish('dispose'); },events);
    back.focus({preventScroll:true}); // A real button: never requests a mobile keyboard.
    const current = scroll.querySelector('[aria-pressed="true"]');
    if (current) {
      const offset = current.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
      if (offset + current.offsetHeight > scroll.clientHeight) scroll.scrollTop = Math.max(0,offset - scroll.clientHeight/2);
    }
    return Object.freeze({close:() => finish('dispose')});
  }
  g.SGM_MOBILE_AFFIXES = Object.freeze({open});
})(typeof window !== 'undefined' ? window : globalThis);

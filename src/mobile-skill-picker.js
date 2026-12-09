/* Mobile move selector. Options are a localized snapshot supplied by the canonical
   move adapter, never a second (potentially divergent) set of legality rules. */
(function (g) {
  'use strict';
  const tr = key => g.SGM_I18N?.translateText?.(key) ?? key;
  const fold = s => String(s ?? '').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').trim();
  const media = '(max-width: 768px), (max-width: 950px) and (max-height: 540px) and (pointer: coarse)';
  let active = null;
  let serial = 0;

  function open({host = null, groups = [], selected = '', onChoose, onCancel, paint, opener} = {}) {
    if (typeof onChoose !== 'function' || !Array.isArray(groups)) return null;
    const doc = host?.ownerDocument || g.document;
    if (!host && doc.querySelector('dialog[open]:not(#mobileSkillSheet)')) return null;
    active?.close();
    const origin = opener || doc.activeElement;
    const node = (tag, cl, text) => {
      const n = doc.createElement(tag);
      if (cl) n.className = cl;
      if (text !== undefined) n.textContent = text;
      return n;
    };
    let sheet = host ? host.closest('dialog') : doc.getElementById('mobileSkillSheet');
    if (!host && !sheet) {
      sheet = node('dialog', 'optimizer-sheet ms-sheet');
      sheet.id = 'mobileSkillSheet'; doc.body.append(sheet);
    }
    const panel = node('div', 'ms-picker');
    panel.dataset.i18nSkip = '';
    const head = node('div', 'ms-head');
    const title = node(host ? 'h3' : 'h2', 'ms-title', tr('更换招式'));
    title.id = 'msTitle' + (++serial);
    if (!host) sheet.setAttribute('aria-labelledby', title.id);
    const cancel = node('button', 'action ms-cancel', tr('取消')); cancel.type = 'button';
    const heading = node('div', 'ms-heading');
    heading.append(title); head.append(heading, cancel); panel.append(head);
    const scroll = node('div', 'ms-scroll');
    const options = [], sections = [];
    const view = doc.defaultView || g;
    const mq = view.matchMedia?.(media);
    const ctl = new view.AbortController();
    const events = {signal: ctl.signal};
    let observer;
    // The guest roster can be long. Draw only near-visible badges; names remain
    // immediately tappable even when icon assets are loading or unavailable.
    function draw(canvas) {
      try { Promise.resolve(paint(canvas, canvas.parentElement.dataset.skillId)).catch(() => {}); }
      catch { /* A missing/failed optional icon must not prevent a choice. */ }
    }
    if (typeof paint === 'function' && view.IntersectionObserver) {
      observer = new view.IntersectionObserver(entries => {
        for (const entry of entries) if (entry.isIntersecting && panel.contains(entry.target)) {
          observer.unobserve(entry.target); draw(entry.target);
        }
      }, {root: scroll, rootMargin: '96px'});
    }
    let currentName, clear, moveCount = 0;
    for (const group of groups) {
      if (!Array.isArray(group?.options)) continue;
      const section = node('section', 'ms-group'), list = node('div', 'ms-options');
      const label = String(group.label ?? '');
      let counter;
      if (label) {
        const h = node('h3', 'ms-group-title');
        counter = node('span', 'ms-count'); counter.setAttribute('aria-hidden', 'true');
        h.append(node('span', 'ms-group-label', label), counter);
        h.id = title.id + 'Group' + sections.length;
        section.setAttribute('aria-labelledby', h.id); section.append(h);
      }
      const items = [];
      for (const item of group.options) {
        if (item?.id == null || item.disabled) continue;
        const id = String(item.id), name = String(item.label ?? id);
        const b = node('button', 'ms-option'); b.type = 'button'; b.dataset.skillId = id;
        const checked = id === String(selected ?? '');
        b.setAttribute('aria-pressed', String(checked));
        if (checked) currentName = name;
        if (id && typeof paint === 'function') {
          const art = node('canvas', 'ms-art'); art.width = art.height = 36;
          art.setAttribute('aria-hidden', 'true'); b.append(art);
        }
        b.append(node('span', 'ms-label', name));
        const check = node('span', 'ms-check', checked ? '✓' : '');
        check.setAttribute('aria-hidden', 'true'); b.append(check);
        options.push(b);
        // Clearing a slot is an action, not a candidate for matching a move
        // name. Keep it reachable when the long guest list is filtered.
        if (!id && !clear) { clear = b; clear.classList.add('ms-clear'); continue; }
        list.append(b); moveCount++;
        items.push({button: b, terms: fold(label + ' ' + name)});
      }
      if (!items.length) continue;
      if (counter) counter.textContent = String(items.length);
      section.append(list); scroll.append(section); sections.push({section, items, counter});
    }
    const empty = node('p', 'ms-empty', tr('无结果')); empty.setAttribute('role', 'status');
    empty.hidden = moveCount !== 0; scroll.append(empty);
    if (currentName !== undefined) {
      const meta = node('p', 'ms-current');
      meta.append(node('span', 'ms-current-label', tr('当前')), node('strong', 'ms-current-name', currentName));
      heading.append(meta);
    }
    const bar = node('div', 'ms-toolbar');
    let search;
    if (moveCount >= 8) {
      search = node('input', 'ms-search'); search.type = 'search'; search.autocomplete = 'off';
      search.enterKeyHint = 'search'; search.placeholder = tr('搜索'); search.setAttribute('aria-label', tr('搜索'));
      bar.append(search);
      search.addEventListener('input', () => {
        const terms = fold(search.value).split(/\s+/).filter(Boolean);
        let visible = 0;
        for (const {section, items, counter} of sections) {
          let count = 0;
          for (const item of items) {
            item.button.hidden = !terms.every(t => item.terms.includes(t));
            if (!item.button.hidden) count++;
          }
          section.hidden = !count; visible += count;
          if (counter) counter.textContent = String(count);
        }
        empty.hidden = visible !== 0;
        scroll.scrollTop = 0;
      }, events);
    }
    if (clear) {
      if (search) bar.append(clear);
      else head.insertBefore(clear, cancel);
    }
    if (search) panel.append(bar);
    panel.append(scroll); (host || sheet).replaceChildren(panel);
    let finished = false;
    function finish(reason, id) {
      if (finished) return;
      finished = true; active = null; ctl.abort(); observer?.disconnect();
      if (!host && sheet.open) sheet.close();
      panel.remove();
      if (!host && origin?.isConnected && origin.matches?.('button,[role="button"],a[href]')) origin.focus({preventScroll:true});
      if (reason === 'choose') onChoose(id);
      if (reason === 'cancel') onCancel?.();
    }
    const api = Object.freeze({close: () => finish('dispose')}); active = api;
    cancel.addEventListener('click', () => finish('cancel'), events);
    panel.addEventListener('click', e => {
      const b = e.target.closest?.('.ms-option');
      if (b && panel.contains(b) && !b.hidden) finish('choose', b.dataset.skillId);
    }, events);
    panel.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault(); e.stopPropagation(); finish('cancel'); return;
      }
      if (!e.target.matches('.ms-option') || e.altKey || e.ctrlKey || e.metaKey) return;
      if (!['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return;
      const visible = options.filter(b => !b.hidden), at = visible.indexOf(e.target);
      const i = e.key === 'Home' ? 0 : e.key === 'End' ? visible.length - 1 :
        Math.min(visible.length - 1, Math.max(0, at + (e.key === 'ArrowUp' ? -1 : 1)));
      e.preventDefault(); visible[i]?.focus();
    }, events);
    // Native Back/close requests should leave an inline picker before closing
    // its parent edit transaction. Own only this picker while it is mounted.
    sheet?.addEventListener('cancel', e => {
      e.preventDefault(); e.stopImmediatePropagation(); finish('cancel');
    }, {capture: true, signal: ctl.signal});
    sheet?.addEventListener('close', () => { if (!sheet.open) finish(host ? 'dispose' : 'cancel'); }, events);
    if (!host) {
      sheet.addEventListener('click', e => {
        if (e.target !== sheet) return;
        const r = sheet.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX >= r.right || e.clientY < r.top || e.clientY >= r.bottom) finish('cancel');
      }, events);
      view.addEventListener('sgm:langchange', () => finish('cancel'), events);
      mq?.addEventListener('change', () => { if (!mq.matches) finish('cancel'); }, events);
      if (!sheet.open) sheet.showModal();
    }
    cancel.focus({preventScroll:true});
    if (typeof paint === 'function') {
      for (const canvas of panel.querySelectorAll('canvas.ms-art')) {
        if (observer) observer.observe(canvas); else draw(canvas);
      }
    }
    return api;
  }
  g.SGM_MOBILE_SKILLS = Object.freeze({open});
})(typeof window !== 'undefined' ? window : globalThis);

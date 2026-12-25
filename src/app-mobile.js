/*
 * src/app-mobile.js — Mobile-only panels: fighter picker and search results, workspace layout,
 * condition card, skill picker and quick-points install adapter.
 */

/* --- 手机端角色选择器：头像角色条 + 变体卡片网格 --- */
function findVariantMatches(query, limit = 12) {
  const matches = [];
  for (const { v, names, words } of indexedVariants()) {
    const rank = names.includes(query) ? 0 : words.includes(query) ? 1 :
      names.some(name => name.startsWith(query)) ? 2 :
      names.some(name => name.includes(query)) ? 3 : -1;
    if (rank >= 0) matches.push({ v, rank });
  }
  return matches.sort((a, b) => a.rank - b.rank || b.v.tier - a.v.tier)
    .slice(0, limit).map(item => item.v);
}
const MP_PORTRAIT_BASE = 'data/art/portraits/';
const MP_PORTRAIT_MISSING = new Set(['ma/wCrimes', 'pw/rCord']);
const MP_PORTRAIT_FALLBACK = {
  an: 'Annie', bb: 'BigBand', bd: 'BlackDahlia', be: 'Beowulf', ce: 'Cerebella',
  do: 'Double', el: 'Eliza', fi: 'Filia', fu: 'Fukua', ma: 'Marie',
  mf: 'MsFortune', pa: 'Parasoul', pe: 'Peacock', pw: 'Painwheel',
  rf: 'Robofortune', sq: 'Squigly', um: 'Umbrella', va: 'Valentine',
};
const MP_BY_CHAR = new Map();
for (const v of VARIANTS) {
  if (!MP_BY_CHAR.has(v.ch)) MP_BY_CHAR.set(v.ch, []);
  MP_BY_CHAR.get(v.ch).push(v);
}
for (const list of MP_BY_CHAR.values()) {
  list.sort((a, b) => b.tier - a.tier || a.cn.localeCompare(b.cn, 'zh'));
}
const MP_CHARS = [...MP_BY_CHAR.entries()].map(([ch, list]) => ({ ch, cn: list[0].chCN, list }));
const mpPicker = $('#mobileFighterPicker');
const mpCurrent = $('#mpCurrent');
const mpCharStrip = $('#mpCharStrip');
const mpVariantGrid = $('#mpVariantGrid');

function mpVariantName(v) {
  return SGM_I18N?.variantName?.(v) || v.cn;
}
function mpCharName(ch) {
  return SGM_I18N?.charName?.(ch) || MP_CHARS.find(c => c.ch === ch)?.cn || ch;
}
function mpElementName(element) {
  if (!SGM_I18N || SGM_I18N.lang === 'zh') return SEARCH_ELEMENT_ZH[element] || element || '';
  return SGM_I18N.elementName?.(element) || element || '';
}
function mpTierName(tier) {
  return SGM_I18N?.tierName?.(tier) || SEARCH_TIER_ZH[tier] || '';
}
function mpPortraitSources(v) {
  const key = `${v.ch}/${v.id}`;
  const fallbackName = MP_PORTRAIT_FALLBACK[v.ch];
  const fallback = fallbackName ? `data/art/official/${fallbackName}_MasteryIcon.png` : '';
  const own = MP_PORTRAIT_MISSING.has(key) ? '' : `${MP_PORTRAIT_BASE}${key}.png`;
  return { primary: own || fallback, fallback };
}
// Native lazy loading can fetch an entire horizontally clipped rail. Observe the
// tile (not the oversized source image) so opening the sheet loads visible faces.
let mpPortraitObserver;
function deferMobilePortrait(frame, url) {
  if (!mpPortraitObserver) {
    mpPortraitObserver = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (!isIntersecting || !target.isConnected || !target.dataset.mpSrc) continue;
        mpPortraitObserver.unobserve(target);
        target.firstElementChild.src = target.dataset.mpSrc;
        delete target.dataset.mpSrc;
      }
    }, {rootMargin: '48px'});
    // Search and language changes can remove an unseen tile before it intersects.
    // Drop those observations, but leave nodes moved within the picker alone.
    new MutationObserver(records => {
      for (const {removedNodes} of records) for (const node of removedNodes) {
        if (node.nodeType !== 1 || node.isConnected) continue;
        if (node.hasAttribute('data-mp-src')) mpPortraitObserver.unobserve(node);
        for (const tile of node.querySelectorAll('[data-mp-src]')) mpPortraitObserver.unobserve(tile);
      }
    }).observe(mpPicker, {childList: true, subtree: true});
  }
  frame.dataset.mpSrc = url;
  mpPortraitObserver.observe(frame);
}

function makeMobilePortrait(v, className) {
  const frame = document.createElement('span');
  frame.className = className;
  frame.setAttribute('aria-hidden', 'true');
  const { primary, fallback } = mpPortraitSources(v);
  const img = document.createElement('img');
  img.alt = '';
  img.decoding = 'async';
  let triedFallback = !primary || primary === fallback;
  if (!triedFallback) frame.dataset.mpFace = v.ch;
  img.addEventListener('error', () => {
    // Mastery icons are finished square art, not card-layout PNGs. Never crop
    // them like a variant, or substitute another skin's colors when art is absent.
    delete frame.dataset.mpFace;
    if (!triedFallback && fallback) {
      triedFallback = true;
      img.src = fallback;
      return;
    }
    frame.textContent = Array.from(mpVariantName(v) || mpCharName(v.ch) || '?')[0];
  });
  frame.append(img);
  if (className === 'mp-avatar' && mpPicker.closest('dialog[open]')) {
    img.src = primary;
  } else if (typeof IntersectionObserver === 'function') {
    deferMobilePortrait(frame, primary);
  } else {
    img.loading = 'lazy';
    img.src = primary;
  }
  return frame;
}
// A sheet selection is a draft. Browsing must not change a saved build, invalidate
// a result, or recalculate a loadout until the user explicitly presses Done.
const mpSheet = $('#fighterSheet');
const mpRosterToggle = $('#mpRosterToggle');
const mpVariantsById = new Map(VARIANTS.map(v => [v.id, v]));
let mpDraft = null;
let mpExpanded = false;
let mpRosterLang, mpRosterActive, mpCurrentKey, mpGridKey, mpGridSearch;
let mpCardNodes = new Map();
let mpSelectedCard = null, mpTabStop = null;
let mpScrollFrame = 0;

function setRosterExpanded(expanded) {
  mpExpanded = expanded;
  mpPicker.classList.toggle('roster-expanded', expanded);
  if (mpRosterToggle) {
    mpRosterToggle.setAttribute('aria-expanded', String(expanded));
    mpRosterToggle.textContent = SGM_I18N.translateText(expanded ? '全部收起' : '全部展开');
  }
}
function centerRosterCharacter() {
  cancelAnimationFrame(mpScrollFrame);
  mpScrollFrame = requestAnimationFrame(() => {
    if (!mpSheet.open || mpExpanded || varSearch.value.trim()) return;
    const active = mpCharStrip.querySelector('[aria-pressed="true"]');
    if (!active || mpCharStrip.clientWidth >= mpCharStrip.scrollWidth) return;
    const a = active.getBoundingClientRect(), s = mpCharStrip.getBoundingClientRect();
    mpCharStrip.scrollLeft += a.left + a.width / 2 - s.left - s.width / 2;
  });
}
function renderPickerRoster(lang, ch) {
  const newLocale = lang !== mpRosterLang;
  if (newLocale) {
    const fragment = document.createDocumentFragment();
    const sorted = [...MP_CHARS].sort((a, b) => mpCharName(a.ch).localeCompare(mpCharName(b.ch), lang));
    for (const c of sorted) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'mp-char';
      button.dataset.ch = c.ch;
      button.dataset.i18nSkip = '';
      button.setAttribute('aria-pressed', String(c.ch === ch));
      button.setAttribute('aria-label', mpCharName(c.ch) + ' · ' + c.list.length);
      // A fighter's portrait is a stable landmark, not a reflection of the last skin browsed.
      button.append(makeMobilePortrait(c.list[0], 'mp-char-avatar'),
        textElement('span', mpCharName(c.ch), 'mp-char-name'));
      fragment.append(button);
    }
    mpCharStrip.replaceChildren(fragment);
    mpRosterLang = lang;
    setRosterExpanded(mpExpanded);
  } else if (ch !== mpRosterActive) {
    mpCharStrip.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
    mpCharStrip.querySelector('[data-ch="' + ch + '"]')?.setAttribute('aria-pressed', 'true');
  }
  if (newLocale || ch !== mpRosterActive) centerRosterCharacter();
  mpRosterActive = ch;
}
function makePickerCard(v, searching) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mp-card';
  button.dataset.id = v.id;
  button.dataset.element = v.element;
  button.dataset.tier = v.tier;
  button.dataset.i18nSkip = '';
  button.tabIndex = -1;
  button.setAttribute('role', 'option');
  button.setAttribute('aria-selected', 'false');
  const name = mpVariantName(v), fighter = mpCharName(v.ch);
  const meta = mpElementName(v.element) + ' · ' + mpTierName(v.tier);
  button.setAttribute('aria-label', name + ' · ' + fighter + ' · ' + meta);
  const copy = document.createElement('span');
  copy.className = 'mp-card-copy';
  copy.append(textElement('strong', name), textElement('small', searching ? fighter + ' · ' + meta : meta));
  button.append(makeMobilePortrait(v, 'mp-card-art'), copy);
  return button;
}
function setPickerTabStop(button) {
  if (button === mpTabStop) return;
  if (mpTabStop) mpTabStop.tabIndex = -1;
  mpTabStop = button;
  if (button) button.tabIndex = 0;
}
function renderMobilePicker() {
  if (!mpSheet?.open || !mobileLayout.matches || !curVariant || !mpVariantGrid) return;
  const v = mpDraft || curVariant;
  const lang = SGM_I18N.lang || 'zh';
  const query = normalizeSearch(varSearch.value.trim());
  mpPicker.classList.toggle('is-searching', Boolean(query));
  if (!query) {
    const key = lang + ':' + v.id;
    if (mpCurrentKey !== key) {
      const copy = document.createElement('span');
      copy.className = 'mp-current-copy';
      copy.dataset.i18nSkip = '';
      copy.append(textElement('strong', mpVariantName(v)), textElement('small', mpCharName(v.ch) + ' · ' + mpElementName(v.element)));
      const tier = textElement('span', mpTierName(v.tier), 'mp-current-tier');
      tier.dataset.i18nSkip = '';
      mpCurrent.replaceChildren(makeMobilePortrait(v, 'mp-avatar'), copy, tier);
      mpCurrentKey = key;
    }
    renderPickerRoster(lang, v.ch);
  }
  const key = lang + ':' + (query ? 'q:' + query : 'ch:' + v.ch);
  const changedList = key !== mpGridKey;
  if (changedList) {
    const list = query ? findVariantMatches(query, 60) : MP_BY_CHAR.get(v.ch) || [];
    // Keep the overlap between successive searches. DOM work is bounded by the
    // visible result set, not the entire roster; old searches aren't retained.
    const reuse = mpGridKey?.startsWith(lang + ':') && mpGridSearch === Boolean(query);
    const next = new Map();
    for (const variant of list) {
      const button = (reuse && mpCardNodes.get(variant.id)) || makePickerCard(variant, Boolean(query));
      next.set(variant.id, button);
    }
    // Reconcile in place. Narrowing the query must not remove/refetch portraits
    // or move options that kept the same rank in consecutive results.
    for (const node of [...mpVariantGrid.children]) {
      if (next.get(node.dataset.id) !== node) node.remove();
    }
    let cursor = mpVariantGrid.firstElementChild;
    for (const button of next.values()) {
      if (cursor === button) cursor = cursor.nextElementSibling;
      else mpVariantGrid.insertBefore(button, cursor);
    }
    if (!list.length) {
      const empty = textElement('p', SGM_I18N.translateText('未找到匹配的角色或变体。'), 'mp-empty');
      empty.dataset.i18nSkip = '';
      empty.setAttribute('role', 'status');
      mpVariantGrid.append(empty);
    }
    mpGridKey = key;
    mpGridSearch = Boolean(query);
    mpCardNodes = next;
  }
  const selected = mpCardNodes.get(v.id) || null;
  if (mpSelectedCard !== selected) {
    mpSelectedCard?.setAttribute('aria-selected', 'false');
    selected?.setAttribute('aria-selected', 'true');
    mpSelectedCard = selected;
    setPickerTabStop(selected || mpVariantGrid.querySelector('.mp-card'));
  } else if (changedList) setPickerTabStop(selected || mpVariantGrid.querySelector('.mp-card'));
}

function beginMobilePicker() {
  // Explicit entry points also work on older mobile browsers without dialog "toggle".
  mpDraft = curVariant;
  varSearch.value = '';
  closeSearch();
  setRosterExpanded(false);
  mpSheet.showModal();
  mpSheet.querySelector('.sheet-content').scrollTop = 0;
  renderMobilePicker();
  centerRosterCharacter();
}
mpRosterToggle?.addEventListener('click', () => {
  setRosterExpanded(!mpExpanded);
  if (!mpExpanded) centerRosterCharacter();
});
mpCharStrip?.addEventListener('click', event => {
  const button = event.target.closest('[data-ch]');
  if (!button || !mpSheet.open) return;
  const ch = button.dataset.ch;
  if (mpDraft?.ch !== ch) mpDraft = (curVariant.ch === ch ? curVariant : MP_BY_CHAR.get(ch)?.[0]) || mpDraft;
  if (mpExpanded) mpSheet.querySelector('.sheet-content').scrollTop = 0;
  setRosterExpanded(false);
  renderMobilePicker();
  centerRosterCharacter();
});
function selectPickerCard(button) {
  const v = mpVariantsById.get(button?.dataset.id);
  if (!v || !mpSheet.open) return;
  const fromSearch = Boolean(varSearch.value.trim());
  mpDraft = v;
  if (fromSearch) {
    varSearch.value = '';
    closeSearch();
  }
  renderMobilePicker();
  if (fromSearch) {
    // Dismiss the software keyboard and move to the corresponding normal-list option.
    const selected = mpCardNodes.get(v.id);
    selected?.focus({preventScroll:true});
    selected?.scrollIntoView({block:'nearest', inline:'nearest'});
    centerRosterCharacter();
  }
}
mpVariantGrid?.addEventListener('click', event => selectPickerCard(event.target.closest('.mp-card')));
mpVariantGrid?.addEventListener('keydown', event => {
  const button = event.target.closest('.mp-card');
  if (!button || !['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const cards = [...mpCardNodes.values()];
  const from = cards.indexOf(button);
  const columns = Math.max(1, getComputedStyle(mpVariantGrid).gridTemplateColumns.trim().split(/\s+/).length);
  const delta = {ArrowDown:columns, ArrowUp:-columns, ArrowLeft:-1, ArrowRight:1};
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? cards.length - 1 : from + delta[event.key];
  event.preventDefault();
  const target = cards[Math.min(cards.length - 1, Math.max(0, next))];
  setPickerTabStop(target);
  target.focus();
});
mpSheet?.querySelector('form[method="dialog"]')?.addEventListener('submit', event => {
  event.preventDefault();
  const choice = mpDraft;
  mpSheet.close();
  if (mobileLayout.matches && choice && choice.id !== curVariant.id) {
    $('#charSel').value = choice.ch;
    buildVars(choice.ch, choice.id);
  }
});
mpSheet?.addEventListener('close', () => {
  if (mpSheet.open) return;
  mpDraft = null;
  varSearch.value = '';
  closeSearch();
  if (mobileLayout.matches && document.body.dataset.page !== 'guide'
      && !document.querySelector('dialog[open]') && (document.activeElement === document.body
        || mpSheet.contains(document.activeElement))) {
    $('#openFighter').focus({preventScroll:true});
  }
});

let activeSearchIndex = -1;
function syncSearchChrome() {
  if (varSearch.getAttribute('role') === 'combobox') {
    varSearch.setAttribute('aria-expanded', String(!varHits.classList.contains('hidden')));
  }
  varSearchClear?.classList.toggle('hidden', !varSearch.value);
}
function setActiveSearch(buttons, index, scroll = false) {
  activeSearchIndex = index;
  buttons.forEach((button, i) => {
    const on = i === index;
    button.classList.toggle('is-active', on);
    button.setAttribute('aria-selected', String(on));
  });
  if (scroll && buttons[index]) buttons[index].scrollIntoView({ block: 'nearest' });
}
function closeSearch() {
  varHits.classList.add('hidden');
  activeSearchIndex = -1;
  syncSearchChrome();
}
function selectSearchHit(v) {
  $('#charSel').value = v.ch;
  buildVars(v.ch, v.id);
  varSearch.value = '';
  varSearchClear?.classList.add('hidden');
  closeSearch();
  if (mobileLayout.matches) varSearch.blur();
  else varSearch.focus();
}
function renderSearch() {
  if (mobileLayout?.matches && mpPicker && document.body.dataset.page !== 'guide') {
    closeSearch();
    renderMobilePicker();
    return;
  }
  const query = normalizeSearch(varSearch.value.trim());
  syncSearchChrome();
  if (!query) {
    closeSearch();
    renderMobilePicker();
    return;
  }
  const matches = findVariantMatches(query, 12);
  varHits.replaceChildren();
  const localized = SGM_I18N?.lang !== 'zh';
  const buttons = [];
  for (const v of matches) {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'option');
    button.dataset.i18nSkip = '';
    button.append(
      textElement('span', localized
        ? `${SGM_I18N.variantName(v)} · ${SGM_I18N.charName(v.ch)}`
        : `${v.cn} · ${v.chCN}`),
      textElement('small', localized
        ? `${SGM_I18N.elementName(v.element)} · ${SGM_I18N.tierName(v.tier)}`
        : `${SEARCH_ELEMENT_ZH[v.element] || ''} · ${SEARCH_TIER_ZH[v.tier]} · ${v.en}`),
    );
    button.addEventListener('click', () => selectSearchHit(v));
    buttons.push(button);
    varHits.append(button);
  }
  if (!matches.length) {
    const empty = textElement('p', '未找到匹配的角色或变体。', 'note');
    empty.setAttribute('role', 'status');
    varHits.append(empty);
  }
  varHits.classList.remove('hidden');
  setActiveSearch(buttons, buttons.length ? 0 : -1);
  syncSearchChrome();
  renderMobilePicker();
}
varSearch.addEventListener('input', renderSearch);
varSearch.addEventListener('focus', renderSearch);
varSearchClear?.addEventListener('click', () => {
  varSearch.value = '';
  varSearchClear.classList.add('hidden');
  closeSearch();
  renderMobilePicker();
  varSearch.focus();
});
searchBox.addEventListener('focusout', event => {
  if (!searchBox.contains(event.relatedTarget)) closeSearch();
});
searchBox.addEventListener('keydown', event => {
  if (event.isComposing) return;
  if (event.target === varSearch && event.key === 'Enter' && mpSheet?.open && varSearch.value.trim()) {
    const first = mpVariantGrid?.querySelector('.mp-card');
    if (first) {
      first.click();
      event.preventDefault();
    }
    return;
  }
  const hidden = varHits.classList.contains('hidden');
  if (event.key === 'Enter' && !hidden) {
    const target = [...varHits.querySelectorAll('button')][activeSearchIndex >= 0 ? activeSearchIndex : 0];
    if (target) {
      target.click();
      event.preventDefault();
    }
    return;
  }
  if (event.key === 'Escape' && !hidden) {
    varSearch.focus();
    closeSearch();
    event.preventDefault();
    return;
  }
  if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
  if (hidden) renderSearch();
  const buttons = [...varHits.querySelectorAll('button')];
  if (!buttons.length) return;
  const base = activeSearchIndex >= 0 ? activeSearchIndex : event.key === 'ArrowDown' ? -1 : 0;
  const next = event.key === 'ArrowDown'
    ? (base + 1) % buttons.length
    : (base - 1 + buttons.length) % buttons.length;
  setActiveSearch(buttons, next, true);
  event.preventDefault();
});
document.addEventListener('click', event => {
  if (!searchBox.contains(event.target)) closeSearch();
});


/* --- 移动端主工作区「目标条件（点击直切）」卡片 --- */
function syncMobileCondCard() {
  const host = $('#mobileCondChips');
  if (!host) return;
  const isDef = objective === 'defense';
  const treeOn = Boolean($('#tree')?.checked);
  const noCritOn = Boolean($('#noCrit')?.checked);
  const allowOv = Boolean($('#allowOverflow')?.checked);
  const chips = [];
  if (!isDef) {
    const crOn = crMode === 'full';
    const pieOn = pieMode === 'full';
    const precOn = Boolean($('#precision')?.checked);
    const deadOn = Boolean($('#deadeye')?.checked);
    chips.push({id:'cr', label:precOn ? '精准覆盖' : crOn ? '满爆 100%' : crMode === 'none' ? '不堆暴击' : `暴击 ${$('#crCust').value || 0}%`, on:!precOn && crMode !== 'none', covered:precOn});
    chips.push({id:'pie', label:deadOn ? '死眼覆盖' : pieOn ? '满穿 50%' : pieMode === 'none' ? '不堆穿透' : `穿透 ${$('#pieCust').value || 0}%`, on:!deadOn && pieMode !== 'none', covered:deadOn});
    chips.push({ id: 'precision', label: '精准', on: precOn });
    chips.push({ id: 'deadeye', label: '死眼', on: deadOn });
    chips.push({ id: 'tree', label: !treeOn ? '无技能树' : (noCritOn ? '无爆分支' : '满技能树'), on: treeOn && !noCritOn });
    chips.push({ id: 'overflow', label: '溢出 ≤3%', on: allowOv });
    host.dataset.cols = '3';
  } else {
    const resVal = Number($('#resTarget')?.value) || 0;
    const noCrRes = Boolean($('#noCritRes')?.checked);
    chips.push({ id: 'res', label: resVal > 0 ? `抗性 ≥${resVal}%` : '不限抗性', on: resVal > 0 });
    chips.push({ id: 'noCritRes', label: '不要暴抗', on: noCrRes });
    chips.push({ id: 'tree', label: treeOn ? '满技能树' : '无技能树', on: treeOn });
    chips.push({ id: 'overflow', label: '允许溢出 ≤3%', on: allowOv });
    host.dataset.cols = '2';
  }
  const extra = $(isDef ? '#defenseFields' : '#attackFields').querySelectorAll('.extra-requirements input[type=number]:not(#resTarget)');
  const count = [...extra].filter(field => field.valueAsNumber > 0).length;
  $('#mobileCondMore').textContent = SGM_I18N.translateText('更多设置') + (count ? ' · ' + count : '') + ' ›';
  host.innerHTML = chips.map(c =>
    `<button type="button" class="mcc-chip${c.on ? ' on' : ''}" data-cond="${c.id}" ${c.covered ? 'disabled' : ''} aria-pressed="${c.on}">${SGM_I18N.translateText(c.label)}</button>`
  ).join('');
}
$('#mobileCondMore')?.addEventListener('click', () => $('#openSettings')?.click());
$('#mobileCondChips')?.addEventListener('click', e => {
  const btn = e.target.closest?.('.mcc-chip');
  if (!btn) return;
  const id = btn.dataset.cond;
  const editCustom = id === 'cr' && crMode === 'custom' || id === 'pie' && pieMode === 'custom'
    || id === 'res' && ![0,50].includes($('#resTarget').valueAsNumber);
  if (editCustom) {
    $('#openSettings').click();
    const field = id === 'res' ? $('#resTarget') : $('#' + id + 'Cust');
    field.scrollIntoView({block:'center'});
    field.focus({preventScroll:true});
    field.select();
    return;
  }
  if (id === 'cr') {
    const next = crMode === 'full' ? 'none' : 'full';
    $(`#crSeg button[data-v="${next}"]`)?.click();
  } else if (id === 'pie') {
    const next = pieMode === 'full' ? 'none' : 'full';
    $(`#pieSeg button[data-v="${next}"]`)?.click();
  } else if (id === 'precision' || id === 'deadeye' || id === 'noCritRes') {
    const cb = $('#' + id);
    if (cb) { cb.checked = !cb.checked; cb.dispatchEvent(new Event('change', { bubbles: true })); }
  } else if (id === 'overflow') {
    const cb = $('#allowOverflow');
    if (cb) { cb.checked = !cb.checked; cb.dispatchEvent(new Event('change', { bubbles: true })); }
  } else if (id === 'res') {
    const inp = $('#resTarget');
    if (inp) { inp.value = (Number(inp.value) || 0) > 0 ? '0' : '50'; inp.dispatchEvent(new Event('change', { bubbles: true })); }
  } else if (id === 'tree') {
    const treeCb = $('#tree'), noCritCb = $('#noCrit');
    if (objective === 'defense') {
      if (treeCb) { treeCb.checked = !treeCb.checked; treeCb.dispatchEvent(new Event('change', { bubbles: true })); }
    } else if (treeCb && noCritCb) {
      if (treeCb.checked && !noCritCb.checked) { noCritCb.checked = true; noCritCb.dispatchEvent(new Event('change', { bubbles: true })); }
      else if (treeCb.checked && noCritCb.checked) {
        noCritCb.checked = false; treeCb.checked = false;
        noCritCb.dispatchEvent(new Event('change', { bubbles: true }));
        treeCb.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        const wasNoCrit = noCritCb.checked;
        treeCb.checked = true; noCritCb.checked = false;
        treeCb.dispatchEvent(new Event('change', { bubbles: true }));
        if (wasNoCrit) noCritCb.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
  }
  syncMobileCondCard();
});


// Both mobile entry points share the native option rules. For a quick-sheet
// draft, use its prospective rows so changing one slot can free a move in another.
function mobileSkillGroups(row, draftRows = []) {
  if (!curVariant || guideStatus === 'idle' || guideStatus === 'loading') return [];
  const label = SGM_I18N.translateText;
  if (row.classList.contains('guest')) {
    const guests = guestMoves();
    return [
      {label: '', options: [{id: '', label: label('不选择')}]},
      ...GUEST_AFFINITIES.map(({id, key, label:abbr}) => ({
        elementKey: key,
        label: key === 'neutral' && SGM_I18N.lang === 'zh' ? '无属性' : SGM_I18N.elementName(abbr),
        options: guests.filter(item => item.element === id).map(item => ({
          id: item.id, label: guestDisplayName(item.id), shortLabel: SGM_I18N.moveName(item),
        })),
      })).filter(section => section.options.length),
    ];
  }
  const draft = new Map(draftRows.map(item => [item.row, item.skill]));
  const assigned = [...$('#movesBox').querySelectorAll('.mv:not(.guest)')]
    .filter(other => other !== row)
    .map(other => draft.has(other) ? draft.get(other) : other.querySelector('.mv-pick').value);
  const blocked = new Set(assigned.filter(id => id && guideMoves[id]?.type !== 'SM'));
  const hasBB3 = assigned.some(id => guideMoves[id]?.type === 'BB3');
  const groups = new Map();
  for (const move of characterMoves(curVariant.ch)) {
    if (blocked.has(move.id) || (move.type === 'BB3' && hasBB3)) continue;
    if (!groups.has(move.type)) groups.set(move.type, []);
    groups.get(move.type).push({id: move.id, label: SGM_I18N.moveName(move)});
  }
  return [{label: '', options: [{id: '', label: label('未选择')}]},
    ...[...groups].map(([type, options]) => ({label: label(MOVE_TYPES[type] || type), options}))];
}

function openMobileSkillPicker(row, trigger) {
  // 最优配点模式不提供招式选择，只有完全自定义才能更换招式。
  if (planMode !== 'custom') return;
  const eligible = () => mobileLayout.matches || row.classList.contains('guest');
  if (!eligible() || document.querySelector('dialog[open]') ||
      (row.classList.contains('guest') && !$('#guestOn').checked)) return;
  const select = row.querySelector('.mv-pick');
  const groups = mobileSkillGroups(row);
  if (!groups.length || !select || select.disabled || !window.SGM_MOBILE_SKILLS) return;
  const active = ensureLoadout(curVariant);
  const group = active.groups[active.active];
  const variantId = curVariant.id;
  window.SGM_MOBILE_SKILLS.open({
    row, groups, selected: select.value,
    paint: (canvas, id) => renderMoveBadgeCanvas(canvas, id, row.classList.contains('guest'), 40),
    onChoose(id) {
      if (!eligible() || curVariant?.id !== variantId || active.groups[active.active] !== group ||
          (row.classList.contains('guest') && !$('#guestOn').checked) ||
          !Array.from(select.options).some(o => o.value === id && !o.disabled)) return;
      if (select.value !== id) {
        select.value = id;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
      (trigger?.matches('.mv-skill-trigger') ? trigger : row.querySelector('.mv-skill-trigger'))?.focus({preventScroll: true});
    },
    onCancel() {
      if (eligible()) (trigger?.matches('.mv-skill-trigger') ? trigger : row.querySelector('.mv-skill-trigger'))?.focus({preventScroll: true});
    },
  });
}

/* --- Mobile/desktop workspace control wiring (called by app.js bootstrap) --- */
function wireMobileWorkspaceControls() {
  // Validate the entire draft before touching the canonical build. Only touched
  // fields are applied; Existing Stats blanks stay blank and duplicate IDs fail.
  $('#conditionPanel')?.addEventListener('input', syncMobileCondCard);
  $('#conditionPanel')?.addEventListener('change', syncMobileCondCard);
  $('#conditionPanel')?.addEventListener('click', e => { if (e.target.closest?.('.seg button')) syncMobileCondCard(); });
  $('#objectiveSeg')?.addEventListener('click', syncMobileCondCard);
  window.addEventListener('sgm:langchange', () => {
    $('#movesBox')?.querySelectorAll('.mv').forEach(syncMoveRowState);
    syncMobileCondCard();
  });

  /* --- Desktop pure allocator controls --- */
  $('#desktopSetupToggle')?.addEventListener('click', () => {
    document.body.classList.toggle('desktop-setup-open');
    syncDesktopToggles();
  });
  $('#desktopAdvancedToggle')?.addEventListener('click', () => {
    document.body.classList.toggle('desktop-advanced-open');
    syncDesktopToggles();
  });
  window.addEventListener('sgm:langchange', syncDesktopToggles);

  window.SGM_MOBILE_POINTS?.install({
    groups: mobileSkillGroups,
    linePercent,
    paint: (canvas, id, row) => renderMoveBadgeCanvas(canvas, id, row?.classList.contains('guest'), 40),
    commit(changes) {
      const updates = new Map();
      const movesBox = $('#movesBox');
      for (const { row, points, stats, locks, skill } of changes) {
        if (!row?.matches('.mv') || row.parentElement !== movesBox ||
            (row.classList.contains('guest') && !$('#guestOn').checked) ||
            !Array.isArray(points) || points.length !== 3 ||
            points.some(n => n !== null && (!Number.isSafeInteger(n) || n < 0)) ||
            (row.classList.contains('guest') && points.reduce((a, b) => a + b, 0) > 19)) return false;
        const inputs = [...row.querySelectorAll('.pt')];
        const curs = [...row.querySelectorAll('.cur')];
        const buttons = [...row.querySelectorAll('.hard')];
        if ([inputs, curs, buttons].some(fields => fields.length !== 3) || updates.has(row)) return false;
        let normalized;
        let flags;
        if (stats !== undefined || locks !== undefined) {
          if ((stats !== undefined && (!Array.isArray(stats) || stats.length !== 3)) ||
              (locks !== undefined && (!Array.isArray(locks) || locks.length !== 3 || locks.some(x => typeof x !== 'boolean')))) return false;
          normalized = (stats ?? curs.map(el => el.value)).map(value => value == null ? '' : String(value));
          const filled = normalized.filter(Boolean);
          if (filled.some(id => !/^(0|[1-9][0-9]*)$/.test(id) || +id >= STAT_NAME.length) ||
              new Set(filled).size !== filled.length) return false;
          flags = locks ?? buttons.map(button => button.getAttribute('aria-pressed') === 'true');
          if (flags.some((locked, i) => locked && !normalized[i])) return false;
        }
        if (skill !== undefined && typeof skill !== 'string') return false;
        updates.set(row, { inputs, points, curs, buttons, normalized, flags, skill });
      }
      let maximumTotal = 0;
      for (const row of movesBox.children) {
        if (!row.matches('.mv') || (row.classList.contains('guest') && !$('#guestOn').checked)) continue;
        const points = updates.get(row)?.points || [...row.querySelectorAll('.pt')].map(input => +input.value);
        maximumTotal += 12 + 3 * points.reduce((a, b) => a + b, 0);
      }
      if (!Number.isSafeInteger(maximumTotal)) return false;
      const skillEdits = [...updates].filter(([, v]) => v.skill !== undefined);
      const prospective = skillEdits.map(([row, v]) => ({row, skill: v.skill}));
      const active = skillEdits.length && curVariant ? ensureLoadout(curVariant) : null;
      const group = active?.groups[active.active];
      for (const {row, skill} of prospective) {
        if (!group || !mobileSkillGroups(row, prospective).some(g => g.options.some(o => o.id === skill))) return false;
      }

      let changedInput;
      for (const [row, { inputs, points, curs, buttons, normalized, flags }] of updates) {
        inputs.forEach((input, i) => {
          const raw = points[i] == null ? '' : String(points[i]);
          if (input.value === raw) return;
          input.value = raw;
          changedInput ||= input;
        });
        if (normalized) for (let i = 0; i < 3; i += 1) {
          if (curs[i].value !== normalized[i] || (buttons[i].getAttribute('aria-pressed') === 'true') !== flags[i]) {
            changedInput ||= inputs[i];
          }
          curs[i].value = normalized[i];
          curs[i].dataset.prevStat = normalized[i];
          buttons[i].disabled = !normalized[i];
          setHardLock(buttons[i], flags[i]);
        }
        syncMoveRowState(row);
      }
      if (group) {
        for (const {row, skill} of prospective) {
          if (row.classList.contains('guest')) group.guest = skill || null;
          else group.slots[+row.dataset.slotIndex] = skill || null;
        }
        saveLoadouts();
        renderMoveLoadouts();
        syncPlanMoveLabels();
      }
      // One event after all writes avoids reading an intermediate build.
      changedInput?.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    },
  });
  syncMobileCondCard();
  syncDesktopToggles();
}

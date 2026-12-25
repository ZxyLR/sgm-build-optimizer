/*
 * src/app-presets.js — Skill loadouts, saved preset wheel and plan selection UI.
 * Depends on shared state and storage adapters from app-state.js.
 */

/* --- 技能搭配（5 技能位 + 支援嘉宾，可存多组） --- */
const LOADOUT_KEY = 'sgm_loadouts_v1';
let loadoutStore = readStoredJson(LOADOUT_KEY);
let pendingLoadout = null;
const requestedOfflineArt = new Set();
const MOVE_ORDER = { SM: 0, BB1: 1, BB2: 2, BB3: 3, GUEST: 9 };
function saveLoadouts() {
  return writeStoredJson(LOADOUT_KEY, loadoutStore, '技能配装');
}
function characterMoves(ch) {
  return Object.entries(guideMoves)
    .filter(([, move]) => move.ch === ch && move.type !== 'GUEST')
    .map(([id, move]) => ({ id, ...move }))
    .sort((a, b) => (MOVE_ORDER[a.type] ?? 8) - (MOVE_ORDER[b.type] ?? 8) || a.cn.localeCompare(b.cn, 'zh'));
}
function loadoutFields(group) {
  const validId = id => id == null || typeof id === 'string' && id.length > 0;
  if (!Array.isArray(group?.slots) || group.slots.length !== 5 ||
      !group.slots.every(validId) || !validId(group.guest)) return null;
  return { slots: [...group.slots], guest: group.guest ?? null };
}

function captureLoadout() {
  const state = loadoutStore[curVariant.ch];
  return loadoutFields(state?.groups?.[state.active ?? 0]);
}

function cacheActiveCardArt() {
  if (!navigator.serviceWorker?.controller || !navigator.onLine || !curVariant || guideStatus !== 'loaded') return;
  const loadout = captureLoadout();
  if (!loadout) return;
  const { ch, id } = curVariant;
  const paths = [];
  if (!MP_PORTRAIT_MISSING.has(`${ch}/${id}`)) paths.push(`./${MP_PORTRAIT_BASE}${ch}/${id}.png`);
  if (MP_PORTRAIT_FALLBACK[ch]) paths.push(`./data/art/official/${MP_PORTRAIT_FALLBACK[ch]}_MasteryIcon.png`);
  for (const move of [...loadout.slots, loadout.guest]) {
    const icon = guideMoves[move]?.icon;
    if (/^[a-z0-9_.-]+\.png$/i.test(icon || '')) paths.push(`./data/icons/${icon}`);
  }
  for (const path of paths) {
    if (requestedOfflineArt.has(path)) continue;
    requestedOfflineArt.add(path);
    fetch(path, { priority: 'low' }).then(response => {
      if (!response.ok) requestedOfflineArt.delete(path);
      return response.body?.cancel();
    }).catch(() => requestedOfflineArt.delete(path));
  }
}

function restoreLoadout(saved) {
  const fields = loadoutFields(saved);
  pendingLoadout = fields ? { variantId: curVariant.id, fields } : null;
  if (applyPendingLoadout()) {
    renderMoveLoadouts();
    syncPlanMoveLabels();
  }
}

function applyPendingLoadout() {
  if (!pendingLoadout || guideStatus !== 'loaded') return false;
  const { variantId, fields } = pendingLoadout;
  pendingLoadout = null;
  if (variantId !== curVariant?.id) return false;
  const { ch } = curVariant;
  const group = {
    slots: fields.slots.map(id => guideMoves[id]?.ch === ch && guideMoves[id].type !== 'GUEST' ? id : null),
    guest: guideMoves[fields.guest]?.type === 'GUEST' ? fields.guest : null,
  };
  sanitizeLoadoutGroup(group);
  const state = ensureLoadout(curVariant);
  let active = state.groups.findIndex(item =>
    (item.guest ?? null) === group.guest && group.slots.every((id, i) => id === (item.slots[i] ?? null)));
  if (active < 0) {
    active = state.groups.length;
    state.groups.push({ name: `搭配 ${active + 1}`, ...group });
  }
  if (active === state.active) return false;
  state.active = active;
  saveLoadouts();
  return true;
}

// Mirror gss.json affinity codes. Presentation order is intentionally not numeric.
const GUEST_AFFINITIES = [
  {id:1, key:'fire', label:'火'}, {id:2, key:'water', label:'水'},
  {id:3, key:'wind', label:'风'}, {id:5, key:'light', label:'光'},
  {id:4, key:'dark', label:'暗'}, {id:0, key:'neutral', label:'无'},
];
function guestElementOf(id) {
  return GUEST_AFFINITIES.find(e => e.id === guideMoves[id]?.element)?.label ?? '';
}
function guestDisplayName(id) {
  const move = guideMoves[id];
  if (!move) return '不选择';
  const raw = SGM_I18N.moveName({id, ...move});
  const element = SGM_I18N.elementName(guestElementOf(id));
  return element ? `${element} · ${raw}` : raw;
}
function guestMoves() {
  return Object.entries(guideMoves)
    .filter(([, move]) => move.type === 'GUEST')
    .map(([id, move]) => ({ id, ...move }))
    .sort((a, b) => a.cn.localeCompare(b.cn, 'zh'));
}
function sanitizeLoadoutGroup(group) {
  if (!group || !Array.isArray(group.slots)) return false;
  const seen = new Set();
  let bb3 = 0;
  let changed = false;
  const slots = Array.from({ length: 5 }, (_, i) => {
    const id = group.slots[i] || null;
    if (!id) return null;
    const move = guideMoves[id];
    // 特别招式可以重复；绝招（BB1/BB2/BB3）不能重复
    if ((move?.type !== 'SM' && seen.has(id)) || (move?.type === 'BB3' && bb3 >= 1)) {
      changed = true;
      return null;
    }
    if (move?.type !== 'SM') seen.add(id);
    if (move?.type === 'BB3') bb3++;
    return id;
  });
  if (changed) group.slots = slots;
  return changed;
}
function guideSetsForVariant(variant) {
  const exact = guides.movesetsByVariant[variant.id];
  if (Array.isArray(exact) && exact.length) return exact;
  return Object.values(guides.movesetsByVariant)
    .flat()
    .filter(set => {
      const ids = new Set([...(set.slotOrder || []), ...(set.core || []), ...(set.flex || [])]);
      return [...ids].some(id => guideMoves[id]?.ch === variant.ch);
    });
}
function defaultLoadoutForVariant(variant) {
  const api = window.SGMLoadoutDefaults;
  if (!api?.createDefaultLoadout) return { slots: Array(5).fill(null), guest: null };
  return api.createDefaultLoadout(variant, guideMoves, guideSetsForVariant(variant));
}
function blankDefaultGroup(group) {
  return group && group.name === '搭配 1' && Array.isArray(group.slots) &&
    group.slots.length === 5 && group.slots.every(id => !id) && !group.guest;
}
function ensureLoadout(variant) {
  let state = loadoutStore[variant.ch];
  let dirty = false;
  if (Array.isArray(state?.groups)) {
    const selected = state.groups[state.active ?? 0];
    const valid = state.groups.filter(group => loadoutFields(group));
    if (valid.length !== state.groups.length) {
      state.groups = valid;
      state.active = Math.max(0, valid.indexOf(selected));
      dirty = true;
    }
  }
  if (!state || !Array.isArray(state.groups) || !state.groups.length) {
    state = { active: 0, version: 2, groups: [{ name: '搭配 1', ...defaultLoadoutForVariant(variant) }] };
    loadoutStore[variant.ch] = state;
    dirty = true;
  } else if (state.groups.length === 1 && blankDefaultGroup(state.groups[0])) {
    Object.assign(state.groups[0], defaultLoadoutForVariant(variant));
    state.version = 2;
    dirty = true;
  } else if (!state.version) {
    // Legacy auto-created groups predate guest defaults; keep user-picked
    // slots but fill the missing guest instead of leaving the card incomplete.
    const guest = defaultLoadoutForVariant(variant).guest;
    for (const group of state.groups) {
      if (!group.guest && guest) group.guest = guest;
    }
    state.version = 2;
    dirty = true;
  }
  for (const group of state.groups) dirty = sanitizeLoadoutGroup(group) || dirty;
  if (dirty) saveLoadouts();
  return state;
}
function moveSummary(move) {
  if (!move) return '';
  return MOVE_TYPES[move.type] || move.type;
}
function loadoutName(item, index) {
  const name = item?.name || `搭配 ${index + 1}`;
  return /^搭配 \d+$/.test(name) ? SGM_I18N.translateText(name) : name;
}

const LOADOUT_WHEEL_ROW = 48;
let mobilePlans = [], previewIndex = 0, renameEntry = null;

function updateMobileFighterTrigger() {
  if (!curVariant) return;
  const display = SGM_I18N.variantName(curVariant);
  const nameEl = $('#mobileVariantName');
  if (nameEl) nameEl.textContent = display;
  const totem = $('#mobileFighterTotem');
  if (totem) {
    const file = MP_PORTRAIT_FALLBACK[curVariant.ch];
    if (file) {
      const src = `data/art/official/${file}_MasteryIcon.png`;
      if (totem.getAttribute('src') !== src) totem.src = src;
    }
    totem.hidden = !file;
  }
  const trigger = $('#openFighter');
  if (trigger) {
    const label = `${SGM_I18N.t('选择角色与变种', 'Choose fighter and variant')} · ${display}`;
    trigger.setAttribute('aria-label', label);
    trigger.title = label;
  }
}

function currentLoadoutState() {
  if (!curVariant) return null;
  const state = ensureLoadout(curVariant);
  state.active = Math.max(0, Math.min(state.active ?? 0, state.groups.length - 1));
  return state;
}

function addLoadoutGroup(state = currentLoadoutState()) {
  if (!state) return -1;
  state.groups.push({ name: `搭配 ${state.groups.length + 1}`, slots: Array(5).fill(null), guest: null });
  state.active = state.groups.length - 1;
  saveLoadouts();
  return state.active;
}

function selectLoadoutGroup(index) {
  const state = currentLoadoutState();
  if (!state) return;
  state.active = Math.max(0, Math.min(Number(index) || 0, state.groups.length - 1));
  saveLoadouts();
  renderMoveLoadouts();
  syncPlanMoveLabels();
}

function deleteLoadoutGroup(index) {
  const state = currentLoadoutState();
  if (!state || state.groups.length <= 1) return false;
  const target = Math.max(0, Math.min(index, state.groups.length - 1));
  const label = $('#presetsSheet').open ? mobilePlans[previewIndex].name : loadoutName(state.groups[target], target);
  if (!confirm(formatUI('删除「{1}」？', label))) return false;
  const previous = state.active;
  const [removed] = state.groups.splice(target, 1);
  state.active = Math.max(0, Math.min(target <= previous ? previous - 1 : previous, state.groups.length - 1));
  if (!saveLoadouts()) {
    state.groups.splice(target, 0, removed);
    state.active = previous;
    $('#presetStatus').textContent = formatUI('删除失败，浏览器无法写入方案。');
    return false;
  }
  renderMoveLoadouts();
  syncPlanMoveLabels();
  return true;
}

// One picker, two existing scopes. A skill-only entry belongs to a fighter,
// a complete snapshot to a variant. Scrolling must never apply either one.
function previewMobilePlan(index, snap = true) {
  const wheel = $('#loadoutWheel');
  const entry = mobilePlans[index];
  if (!entry) return;
  previewIndex = index;
  const option = $('#loadoutWheelOpt' + index);
  for (const item of $('#loadoutWheelItems').children) {
    item.classList.toggle('is-selected', item === option);
    item.setAttribute('aria-selected', String(item === option));
  }
  wheel.setAttribute('aria-activedescendant', option.id);
  if (snap) wheel.scrollTop = index * (option.offsetHeight || LOADOUT_WHEEL_ROW);
  $('#planScope').textContent = formatUI(entry.full ? '招式、点数、词条和目标一起载入' : '只更换招式，保留点数、词条和目标');
  const state = loadoutStore[curVariant.ch];
  $('#presetDel').disabled = !entry.full && state.groups.length <= 1;
  const current = !entry.full && state.active === entry.index;
  $('#applyMobilePlan').disabled = current;
  $('#applyMobilePlan').textContent = formatUI(entry.full ? '载入方案' : current ? '当前招式' : '载入招式');
}

function renderLoadoutWheel(prefer = null) {
  const sheet = $('#presetsSheet');
  if (!sheet.open || !curVariant) return;
  const state = guideStatus === 'loaded' ? currentLoadoutState() : null;
  const builds = savedBuilds[curVariant.id] || [];
  const selected = prefer || builds[$('#presetSel').value] || state?.groups[state.active];
  mobilePlans = [
    ...builds.map((record, index) => ({record, index, full:true, name:record.name})),
    ...(state?.groups || []).map((record, index) => {
      const number = /^搭配 (\d+)$/.exec(record.name)?.[1];
      return {record, index, full:false, name:number ? formatUI('招式组 {1}', number) : loadoutName(record, index)};
    }),
  ];
  $('#loadoutWheelVariant').textContent = SGM_I18N.variantName(curVariant);
  sheet.classList.toggle('single-plan', mobilePlans.length <= 1);
  $('#newLoadoutFromSheet').hidden = !state || planMode !== 'custom';
  $('#applyMobilePlan').disabled = !mobilePlans.length;
  $('#applyMobilePlan').hidden = mobilePlans.length < 2 && !builds.length;
  $('#planScope').textContent = '';
  const host = $('#loadoutWheelItems');
  host.replaceChildren();
  mobilePlans.forEach((entry, i) => {
    const item = document.createElement('div');
    item.className = 'loadout-wheel-item';
    item.id = 'loadoutWheelOpt' + i;
    item.setAttribute('role', 'option');
    const kind = formatUI(entry.full ? '完整方案' : '仅招式');
    const name = textElement('span', entry.name, 'loadout-wheel-name');
    const edit = textElement('button', '✎', 'loadout-wheel-edit');
    edit.type = 'button';
    edit.setAttribute('aria-label', formatUI('重命名方案') + ' · ' + entry.name);
    item.append(textElement('small', kind), name, edit);
    item.addEventListener('click', e => {
      previewMobilePlan(i);
      if (edit.contains(e.target)) openLoadoutRename(entry);
    });
    host.append(item);
  });
  previewMobilePlan(Math.max(0, mobilePlans.findIndex(entry => entry.record === selected)));
}

$('#loadoutWheel').addEventListener('scroll', event => {
  if (!$('#presetsSheet').open) return;
  const height = $('#loadoutWheelItems').firstElementChild?.offsetHeight || LOADOUT_WHEEL_ROW;
  const next = Math.round(event.currentTarget.scrollTop / height);
  if (next !== previewIndex) previewMobilePlan(next, false);
}, {passive:true});
$('#loadoutWheel').addEventListener('keydown', event => {
  if (event.target !== event.currentTarget) return;
  const next = {Home:0, End:mobilePlans.length-1, ArrowDown:previewIndex+1, ArrowUp:previewIndex-1}[event.key];
  if (event.key === 'Enter') $('#applyMobilePlan').click();
  else if (Number.isInteger(next)) previewMobilePlan(next);
  else return;
  event.preventDefault();
});
$('#applyMobilePlan').addEventListener('click', () => {
  const entry = mobilePlans[previewIndex];
  if (!entry) return;
  $('#presetStatus').replaceChildren();
  if (entry.full) {
    $('#presetSel').value = String(entry.index);
    $('#presetSel').dispatchEvent(new Event('change'));
  } else {
    selectLoadoutGroup(entry.index);
    refreshPresetDropdown();
  }
  $('#presetsSheet').close();
});
$('#presetsSheet').addEventListener('close', () => {
  // The desktop select owns this shared delete button outside the sheet.
  $('#presetDel').disabled = $('#presetSel').value === '';
  $('#presetStatus').replaceChildren();
});
$('#newLoadoutFromSheet').addEventListener('click', () => {
  const state = currentLoadoutState();
  if (!state) return;
  $('#presetStatus').replaceChildren();
  addLoadoutGroup(state);
  renderMoveLoadouts();
  syncPlanMoveLabels();
  refreshPresetDropdown();
});
function openLoadoutRename(entry) {
  renameEntry = entry;
  const input = $('#lndNameInput');
  input.value = entry.name;
  $('#lndErr').hidden = true;
  $('#loadoutNameDialog').showModal();
  input.focus();
  input.select();
}
$('#lndCancel').addEventListener('click', () => $('#loadoutNameDialog').close());
$('#loadoutNameForm').addEventListener('submit', async event => {
  event.preventDefault();
  const name = $('#lndNameInput').value.trim();
  const error = $('#lndErr');
  const entry = renameEntry;
  if (!entry || !name) {
    error.textContent = formatUI('名称不能为空。');
    error.hidden = false;
    return;
  }
  if (name !== entry.name) {
    if (entry.full) {
      if (!await editSavedBuild(entry.record, name, error)) {
        error.hidden = false;
        return;
      }
    } else {
      const old = entry.record.name;
      entry.record.name = name;
      if (!saveLoadouts()) {
        entry.record.name = old;
        error.textContent = formatUI('保存失败，浏览器无法写入方案。');
        error.hidden = false;
        return;
      }
      renderMoveLoadouts();
      renderLoadoutWheel(entry.record);
    }
  }
  $('#loadoutNameDialog').close();
});
$('#loadoutNameDialog').addEventListener('close', () => {
  renameEntry = null;
  if ($('#presetsSheet').open) $('#loadoutWheel').focus({preventScroll:true});
});

function renderMoveLoadouts() {
  const barWrap = $('#loadoutBar');
  if (!curVariant || !barWrap) return;
  if (guideStatus === 'idle' || guideStatus === 'loading') {
    barWrap.replaceChildren(textElement('span', '正在加载招式列表…', 'note'));
    MOVE_DEFS.forEach(m => {
      const row = $('#move-' + m.k);
      if (!row) return;
      row.dataset.moveType = 'EMPTY';
      const pill = row.querySelector('.mv-type-pill');
      if (pill) pill.textContent = '';
      renderMoveBadgeCanvas(row.querySelector('.mv-frame-canvas'), null, !!m.guest, 58);
      const select = row.querySelector('.mv-pick');
      if (select) {
        select.disabled = true;
        select.replaceChildren(new Option('加载中…', ''));
      }
      syncQuickPointRow(row);
    });
    return;
  }
  if (!$('#move-m1')) return;

  const state = currentLoadoutState();
  const group = state.groups[state.active];
  renderLoadoutWheel(group);

  const bar = document.createElement('div');
  bar.className = 'loadout-groups';
  state.groups.forEach((item, i) => {
    const chip = textElement('button', loadoutName(item, i));
    chip.dataset.i18nSkip = '';
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(i === state.active));
    chip.addEventListener('click', () => {
      if (state.active === i) return;
      selectLoadoutGroup(i);
    });
    bar.append(chip);
  });
  const add = textElement('button', '＋ 新搭配', 'grp-add');
  add.type = 'button';
  add.addEventListener('click', () => {
    addLoadoutGroup(state);
    renderMoveLoadouts();
    syncPlanMoveLabels();
  });
  bar.append(add);
  const rename = textElement('button', '重命名', 'grp-del');
  rename.type = 'button';
  rename.style.marginLeft = 'auto';
  rename.addEventListener('click', () => {
    const name = prompt(SGM_I18N.translateText('搭配名称'), loadoutName(group, state.active));
    if (name === null || name.trim() === loadoutName(group, state.active)) return;
    group.name = name.trim() || group.name;
    saveLoadouts();
    renderMoveLoadouts();
  });
  bar.append(rename);
  if (state.groups.length > 1) {
    const del = textElement('button', '删除本组', 'grp-del');
    del.type = 'button';
    del.style.marginLeft = '0';
    del.addEventListener('click', () => {
      deleteLoadoutGroup(state.active);
    });
    bar.append(del);
  }
  if (guideStatus === 'sample') {
    const summary = document.createElement('div');
    summary.className = 'loadout-summary';
    summary.append(textElement('span', '完整攻略暂不可用，已加载内置样例。', 'note'));
    barWrap.replaceChildren(bar, summary);
  } else {
    barWrap.replaceChildren(bar);
  }

  const buckets = new Map();
  for (const move of characterMoves(curVariant.ch)) {
    if (!buckets.has(move.type)) buckets.set(move.type, []);
    buckets.get(move.type).push(move);
  }

  for (let i = 0; i < 5; i += 1) {
    const def = MOVE_DEFS[i];
    const row = $('#move-' + def.k);
    if (!row) continue;
    const moveId = group.slots[i];
    const move = guideMoves[moveId] || null;
    row.dataset.moveType = move?.type || 'EMPTY';
    const pill = row.querySelector('.mv-type-pill');
    if (pill) pill.textContent = move ? moveSummary(move) : '空槽';
    renderMoveBadgeCanvas(row.querySelector('.mv-frame-canvas'), moveId, false, 58);
    const select = row.querySelector('.mv-pick');
    if (select) {
      select.disabled = false;
      select.replaceChildren(new Option('未选择', ''));
      // 特别招式允许重复；只把其他槽位中的绝招排除掉
      const usedByOther = new Set(group.slots.filter((id, j) =>
        j !== i && id && guideMoves[id]?.type !== 'SM'));
      const bb3InOthers = group.slots.some((id, j) => j !== i && guideMoves[id]?.type === 'BB3');
      for (const [type, list] of buckets) {
        const optgroup = document.createElement('optgroup');
        const typeLabel = MOVE_TYPES[type] || type;
        optgroup.label = SGM_I18N?.translateText ? SGM_I18N.translateText(typeLabel) : typeLabel;
        for (const item of list) {
          if (usedByOther.has(item.id) || (item.type === 'BB3' && bb3InOthers)) continue;
          const option = new Option(SGM_I18N.moveName(item), item.id);
          option.dataset.i18nSkip = '';
          optgroup.append(option);
        }
        if (optgroup.children.length) select.append(optgroup);
      }
      select.value = moveId || '';
      select.title = move ? `${SGM_I18N.moveName({id:moveId, ...move})} · ${SGM_I18N.translateText(moveSummary(move))}` : '未选择';
    }
    syncQuickPointRow(row);
    const editTitle = $(`#edit-title-${def.k}`);
    if (editTitle) {
      editTitle.dataset.i18nSkip = '';
      editTitle.textContent = move ? `${formatUI(def.label)} · ${SGM_I18N.moveName({id:moveId, ...move})}` : formatUI(def.label);
    }
  }

  const guestRow = $('#move-g');
  if (guestRow) {
    guestRow.classList.toggle('has-guest-picker', Boolean(window.SGM_MOBILE_SKILLS));
    const guestMove = guideMoves[group.guest] || null;
    guestRow.dataset.moveType = guestMove ? 'GUEST' : 'EMPTY';
    const guestPill = guestRow.querySelector('.mv-type-pill');
    if (guestPill) {
      guestPill.textContent = guestMove
        ? `${guestElementOf(group.guest) ? `${guestElementOf(group.guest)} · ` : ''}嘉宾`
        : '空槽';
    }
    renderMoveBadgeCanvas(guestRow.querySelector('.mv-frame-canvas'), group.guest, true, 58);
    const guestSelect = guestRow.querySelector('.mv-pick');
    if (guestSelect) {
      guestSelect.disabled = false;
      guestSelect.replaceChildren(new Option('不选择', ''));
      for (const item of guestMoves()) {
        const option = new Option(guestDisplayName(item.id), item.id);
        option.dataset.i18nSkip = '';
        guestSelect.append(option);
      }
      guestSelect.value = group.guest || '';
      guestSelect.title = guestMove ? guestDisplayName(group.guest) : '不选择';
    }
    syncQuickPointRow(guestRow);
    const guestTitle = $('#edit-title-g');
    if (guestTitle) {
      guestTitle.dataset.i18nSkip = '';
      guestTitle.textContent = guestMove ? `${formatUI('支援嘉宾')} · ${guestDisplayName(group.guest)}` : formatUI('支援嘉宾');
    }
  }
  cacheActiveCardArt();
}

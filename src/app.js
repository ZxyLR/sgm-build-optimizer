const solverEngine = createSolverEngine();
const { linePercent, retakeChanges, GUARD, STAT_IDS } = solverEngine;
const cardModel = createExportCardModel(solverEngine);
const STAT_COLOR = ['var(--atk)', 'var(--pie)', 'var(--cd)', 'var(--cr)', 'var(--eb)', 'var(--ink3)', 'var(--ink3)', 'var(--ink3)', 'var(--ink3)', '#149166', '#3366b5', '#8b5cf6', '#927024', '#a3e635'];
const STAT_NAME = ['攻击', '穿透', '暴伤', '暴击率', '元素增益', '特招冷却', '充条率', '准度', '其他功能', '生命', '防御', '暴击抗性', '抗性', '换人冷却'];

/* ================= UI ================= */
const $ = s => document.querySelector(s);
const { formatUI } = SGM_I18N;
function blurActiveField() {
  const active = document.activeElement;
  if (active && active !== document.body && active.matches?.('input,select,textarea')) active.blur();
}
const fmt = n => n.toLocaleString('zh-CN', {maximumFractionDigits: 0});
const fmt1 = n => n.toLocaleString('zh-CN', {maximumFractionDigits: 1});

let crMode = 'full', pieMode = 'full', planMode = 'fixed', objective = 'attack';
const PLAN_MODES = ['fixed', 'retake', 'custom'];
const PLAN_NAMES = { fixed: '最优配点', retake: '最优配点', custom: '完全自定义' };
let curVariant = null;

// New workflow actions are also needed before a deferred locale pack is ready.
const WORKFLOW_LABELS = {
  zh: { recalc: '重新计算', targets: '调整目标', resume: '恢复草稿', overwrite: '覆盖同名方案？' },
  en: { recalc: 'Recalculate', targets: 'Edit targets', resume: 'Resume draft', overwrite: 'Replace the saved build with this name?' },
  es: { recalc: 'Recalcular', targets: 'Ajustar objetivos', resume: 'Retomar borrador', overwrite: '¿Reemplazar la build guardada con este nombre?' },
  'pt-br': { recalc: 'Recalcular', targets: 'Ajustar metas', resume: 'Retomar rascunho', overwrite: 'Substituir a build salva com este nome?' },
  ja: { recalc: '再計算', targets: '目標を調整', resume: '下書きを復元', overwrite: '同名のビルドを上書きしますか？' },
  ko: { recalc: '다시 계산', targets: '목표 조정', resume: '초안 복원', overwrite: '같은 이름으로 저장된 빌드를 덮어쓸까요?' },
  fr: { recalc: 'Recalculer', targets: 'Modifier les objectifs', resume: 'Reprendre le brouillon', overwrite: 'Remplacer la configuration qui porte ce nom ?' },
  de: { recalc: 'Neu berechnen', targets: 'Ziele anpassen', resume: 'Entwurf laden', overwrite: 'Den gespeicherten Build mit diesem Namen ersetzen?' },
  ru: { recalc: 'Пересчитать', targets: 'Изменить цели', resume: 'Восстановить черновик', overwrite: 'Заменить сохранённую сборку с таким именем?' },
};
const workflowLabel = key => (WORKFLOW_LABELS[SGM_I18N.lang] || WORKFLOW_LABELS.en)[key];

// 本地存储需在首次 onVariantChange 前初始化，避免 TDZ 报错
let storageRecoveryNotice = false;
let storageWriteFailed = false;
function readStoredJson(key, fallback = {}) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('格式不是对象');
    return value;
  } catch {
    storageRecoveryNotice = true;
    return fallback;
  }
}
function writeStoredJson(key, value, label) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    if (!storageWriteFailed) {
      storageWriteFailed = true;
      setTimeout(() => {
        const message = formatUI('{1}保存失败：浏览器本地存储空间不足或被禁用，请先导出备份。', formatUI(label));
        const status = $('#status');
        if (status) status.textContent = message;
        showToast(message);
      }, 0);
    }
    return false;
  }
}
const SAVED_BUILDS_KEY = 'sgm_saved_builds_v1';
let savedBuilds = readStoredJson(SAVED_BUILDS_KEY);
const CUSTOM_AUTOSAVE_KEY = 'sgm_custom_autosave_v1';
let customAutoStore = readStoredJson(CUSTOM_AUTOSAVE_KEY);
let standardPointDraft = null;
let customPreviewTimer = null;

/* --- 角色/变体下拉 --- */
function buildChars() {
  const map = new Map();
  for (const v of VARIANTS) if (!map.has(v.ch)) map.set(v.ch, SGM_I18N.charName(v.ch));
  const sel = $('#charSel');
  sel.innerHTML = '';
  for (const [ch, cn] of map) {
    const o = document.createElement('option');
    o.value = ch; o.textContent = cn;
    o.dataset.i18nSkip = '';
    sel.appendChild(o);
  }
}
function buildVars(ch, prefer) {
  const sel = $('#varSel');
  sel.innerHTML = '';
  const list = VARIANTS.filter(v => v.ch === ch)
    .sort((a, b) => b.tier - a.tier || a.cn.localeCompare(b.cn, 'zh'));
  for (const v of list) {
    const o = document.createElement('option');
    o.value = v.id;
    o.dataset.i18nSkip = '';
    sel.appendChild(o);
  }
  updateVariantLabels();
  if (prefer) sel.value = prefer;
  if (!sel.value) sel.selectedIndex = 0;
  onVariantChange();
}
function onVariantChange() {
  const id = $('#varSel').value;
  const changed = curVariant?.id !== id;
  if (changed && planMode === 'custom') saveCustomAutoForVariant();
  curVariant = VARIANTS.find(v => v.id === id);
  updateMobileFighterTrigger();
  renderMobilePicker();
  try { sessionStorage.setItem('sgm_last_variant', id); } catch {}
  updateVariantCrossLinks();
  updateBase();
  if (changed) {
    invalidateResult();
    renderMoveLoadouts();
    renderGuide();
    if (typeof refreshPresetDropdown === 'function') refreshPresetDropdown();
    if (planMode === 'custom' && typeof restoreCustomAutoForVariant === 'function') {
      restoreCustomAutoForVariant();
      scheduleCustomLivePreview();
    }
  }
}
function updateBase() {
  if (!curVariant) return;
  const tree = $('#tree').checked;
  const noCrit = $('#noCrit').checked;
  const atkMul = tree ? (noCrit ? 1.34 : 1.5) : 1;
  const atk = Math.ceil(curVariant.atk * atkMul * 12.8);
  const hp  = Math.ceil(curVariant.hp  * (tree ? 1.5 : 1) * 12.8);
  $('#baseAtkV').innerHTML = fmt(atk) + '<small>ATK</small>';
  $('#baseHpV').innerHTML = fmt(hp) + '<small>HP</small>';
  const defense = objective === 'defense';
  $('#baseDefV').textContent = tree ? '15%' : '0%';
  $('#baseDefBox').classList.toggle('hidden', !defense);
  $('#treeDetails').textContent = !tree
    ? '未启用技能树'
    : defense
      ? '生命 +50% · 防御 +15% · 特招/换人冷却 -15%'
      : '攻 +50% · 暴击 20% · 暴伤 35% · 特招/换人冷却 -15%';
  $('#baseLbl').textContent = defense
    ? `基础面板 · ${tree ? '满技能树' : '无技能树'}`
    : !tree
    ? '基础面板 · 无技能树'
    : (noCrit ? '基础面板 · 无爆分支' : '基础面板 · 满技能树');
  $('#noCritChk').classList.toggle('hidden', defense);
  $('#noCritChk').style.opacity = tree ? 1 : .35;
  $('#noCrit').disabled = !tree;
}

/* --- 招式输入 --- */
const MOVE_DEFS = [
  { k: 'm1', label: '技能 1', d: [5, 5, 4] },
  { k: 'm2', label: '技能 2', d: [5, 5, 4] },
  { k: 'm3', label: '技能 3', d: [5, 5, 4] },
  { k: 'm4', label: '技能 4', d: [5, 5, 4] },
  { k: 'm5', label: '技能 5', d: [5, 5, 4] },
  { k: 'g',  label: '支援嘉宾', d: [8, 6, 5], guest: true },
];
function renderMoveBadgeCanvas(canvas, moveId, isGuest, size = 58) {
  if (!canvas || typeof window.renderSkillSlotBadge !== 'function') return;
  const move = moveId && guideMoves[moveId] ? { id: moveId, ...guideMoves[moveId] } : null;
  const hasValidIcon = !!(move && /^[a-z0-9_.-]+\.png$/i.test(move.icon || ''));
  const iconSrc = hasValidIcon
    ? (iconBase === ICON_BASE ? 'data/icons/' + move.icon : resolveIconUrl(move.icon, iconBase).href)
    : null;
  const fallbackIconSrc = hasValidIcon && iconBase === ICON_BASE
    ? new URL(move.icon, REMOTE_ICON_BASE).href
    : null;
  window.renderSkillSlotBadge(canvas, { move, guest: !!isGuest, iconSrc, fallbackIconSrc, size });
}

function buildMoves() {
  const box = $('#movesBox');
  box.innerHTML = '';
  MOVE_DEFS.forEach((m, idx) => {
    const el = document.createElement('div');
    el.className = 'mv' + (m.guest ? ' guest' : '');
    el.id = 'move-' + m.k;
    if (!m.guest) el.dataset.slotIndex = String(idx);
    const max = m.guest ? 19 : null;
    el.innerHTML = `
      <button type="button" class="mv-frame-btn" tabindex="-1" aria-hidden="true">
        <canvas class="mv-frame-canvas" width="116" height="116"></canvas>
      </button>
      <div class="mv-head">
        ${m.guest
          ? '<span class="mv-drag-spacer" aria-hidden="true"></span>'
          : `<button type="button" class="mv-drag-handle" aria-label="拖动调整顺序" title="拖动调整顺序" aria-describedby="pointsHint"><svg viewBox="0 0 12 16" width="11" height="15" fill="currentColor" aria-hidden="true" focusable="false"><circle cx="3.5" cy="3" r="1.3"/><circle cx="8.5" cy="3" r="1.3"/><circle cx="3.5" cy="8" r="1.3"/><circle cx="8.5" cy="8" r="1.3"/><circle cx="3.5" cy="13" r="1.3"/><circle cx="8.5" cy="13" r="1.3"/></svg></button>`}
        <label class="nm">${m.guest
          ? '<input type="checkbox" id="guestOn" checked aria-label="支援嘉宾"><span class="wide-label">支援嘉宾</span><span class="mobile-only">嘉宾</span>'
          : `<span class="mv-label">${m.label}</span><span class="mv-slot-label">招式槽 ${idx + 1}</span><span class="mv-slot-short mobile-only">招${idx + 1}</span>`}</label>
        <span class="mv-type-pill"></span>
        <span class="mv-pts-sum" data-i18n-skip></span>
      </div>
      <div class="mv-skill" data-slot="${m.guest ? 'guest' : idx}">
        <select class="mv-pick" aria-label="${m.guest ? '支援嘉宾技能' : `${m.label}技能`}"></select>
        <button class="mv-skill-trigger mobile-only" type="button" aria-haspopup="dialog" aria-controls="mobileSkillSheet" data-i18n-skip></button>
      </div>
      <div class="pts">${m.d.map((_, i) => `
        <div class="slot-input">
          <select class="cur" aria-label="${m.label}槽位 ${i + 1} 当前词条">
            <option value="">槽 ${i + 1} · 未录入</option>
            ${STAT_NAME.map((name, stat) => `<option value="${stat}">${name}</option>`).join('')}
          </select>
          <input type="number" class="pt" inputmode="numeric" placeholder="—" min="0"${max == null ? '' : ` max="${max}"`} aria-label="${m.label}槽位 ${i + 1} 点数">
          <button class="action hard" type="button" aria-label="${m.label}槽位 ${i + 1} 锁定" aria-pressed="false">🔓</button>
        </div>`).join('')}</div>
      <button class="action mobile-only mv-quick-points" type="button" aria-haspopup="dialog" aria-controls="quickPointsSheet" aria-label="编辑点数" data-i18n-skip>
        <span class="mv-points-values" aria-hidden="true"></span>
        <span class="mv-affix-summary" aria-hidden="true" hidden></span>
        <span class="mv-pill-grid" aria-hidden="true">
          <span class="mv-pill" data-pill-slot="0"></span>
          <span class="mv-pill" data-pill-slot="1"></span>
          <span class="mv-pill" data-pill-slot="2"></span>
        </span>
        <span class="mv-row-total" aria-hidden="true"></span>
      </button>
      <button class="action mobile-only move-edit" type="button" aria-haspopup="dialog" aria-controls="edit-${m.k}" aria-label="${m.label}词条">词条</button>
      <dialog class="optimizer-sheet move-editor" closedby="any" id="edit-${m.k}" aria-labelledby="edit-title-${m.k}">
        <div class="sheet-head">
          <h2 id="edit-title-${m.k}">${m.label}</h2>
          <form method="dialog"><button class="action" type="submit" autofocus>完成</button></form>
        </div>
        <div class="sheet-content"></div>
        <div class="sheet-foot">
          <button type="button" class="action" data-neighbor="previous"${m.k === 'm1' ? ' disabled' : ''}>上一招</button>
          <button type="button" class="action" data-neighbor="next"${m.guest ? ' disabled' : ''}>下一招</button>
        </div>
      </dialog>`;
    box.appendChild(el);
    const upd = () => syncMoveRowState(el);
    const slots = [...el.querySelectorAll('.slot-input')];
    for (const slot of slots) {
      const current = slot.querySelector('.cur');
      const lock = slot.querySelector('.hard');
      current.dataset.prevStat = current.value;
      lock.addEventListener('click', () => {
        setHardLock(lock, lock.getAttribute('aria-pressed') !== 'true');
        upd();
        if (planMode === 'custom') scheduleCustomLivePreview();
        else invalidateResult();
      });
      current.addEventListener('change', () => {
        const nextVal = current.value;
        const prevVal = current.dataset.prevStat ?? '';
        if (nextVal !== '') {
          for (const other of slots) {
            if (other === slot) continue;
            const otherCur = other.querySelector('.cur');
            const otherLock = other.querySelector('.hard');
            if (!otherCur || otherCur.value !== nextVal) continue;
            if (otherLock?.getAttribute('aria-pressed') === 'true') continue;
            otherCur.value = prevVal;
            otherCur.dataset.prevStat = prevVal;
            if (otherLock) {
              otherLock.disabled = prevVal === '';
              if (otherLock.disabled) setHardLock(otherLock, false);
            }
            break;
          }
        }
        current.dataset.prevStat = current.value;
        lock.disabled = current.value === '';
        if (lock.disabled) setHardLock(lock, false);
        upd();
      });
      lock.disabled = true;
    }
    const skillSelect = el.querySelector('.mv-pick');
    const frameButton = el.querySelector('.mv-frame-btn');
    const skillButton = el.querySelector('.mv-skill-trigger');
    let touchOrigin;
    el.addEventListener('pointerdown', event => {
      touchOrigin = event.pointerType === 'touch' || event.pointerType === 'pen'
        ? {x:event.clientX, y:event.clientY, at:performance.now()} : null;
    }, { capture: true, passive: true });
    function isSkillTap(event) {
      // Mobile browsers may retarget near-miss taps to a nearby button. Use
      // the physical down location so tapping a slot number/row gap is inert.
      if (!mobileLayout.matches || event.detail === 0) return true;
      const touch = event.pointerType === 'touch' || event.pointerType === 'pen' ||
        event.sourceCapabilities?.firesTouchEvents || (touchOrigin && !event.pointerType);
      if (!touch || !touchOrigin || performance.now() - touchOrigin.at > 1400) return true;
      const {x, y} = touchOrigin;
      const rect = event.currentTarget.getBoundingClientRect();
      return x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom;
    }
    frameButton?.addEventListener('click', event => {
      if (el.dataset.suppressClick === '1') {
        delete el.dataset.suppressClick;
        return;
      }
      if (planMode !== 'custom') return;
      if (!skillSelect || skillSelect.disabled) return;
      if (mobileLayout.matches || (m.guest && window.SGM_MOBILE_SKILLS)) {
        if (isSkillTap(event)) openMobileSkillPicker(el, frameButton);
        return;
      }
      skillSelect.focus();
      try { skillSelect.showPicker?.(); } catch {}
    });
    skillButton?.addEventListener('click', event => {
      if (planMode !== 'custom' || el.dataset.suppressClick === '1' || !isSkillTap(event)) return;
      openMobileSkillPicker(el, event.currentTarget);
    });
    skillSelect.addEventListener('change', () => {
      if (!curVariant) return;
      const state = ensureLoadout(curVariant);
      state.active = Math.max(0, Math.min(state.active ?? 0, state.groups.length - 1));
      const group = state.groups[state.active];
      const next = skillSelect.value || null;
      if (m.guest) {
        group.guest = next;
      } else {
        const duplicate = next && guideMoves[next]?.type !== 'SM' &&
          group.slots.some((id, j) => j !== idx && id === next);
        const bb3Over = next && guideMoves[next]?.type === 'BB3' &&
          group.slots.some((id, j) => j !== idx && guideMoves[id]?.type === 'BB3');
        if (duplicate || bb3Over) {
          skillSelect.value = group.slots[idx] || '';
          return;
        }
        group.slots[idx] = next;
      }
      saveLoadouts();
      renderMoveLoadouts();
      syncPlanMoveLabels();
    });
    // A native select emits input before change. Keep the previous stat until
    // the change handler has used it to swap an occupied, unlocked slot.
    el.addEventListener('input', event => {
      if (!event.target.matches('.cur')) upd();
    });
    el.addEventListener('change', upd);
    upd();
    el.querySelector('.mv-quick-points')?.addEventListener('focus', upd);
    bindMoveEditor(el);
  });
  bindMoveSlotDrag(box);
}

function reorderMoveSlot(fromIdx, toIdx) {
  if (!Number.isInteger(fromIdx) || !Number.isInteger(toIdx)) return false;
  if (fromIdx < 0 || fromIdx >= 5 || toIdx < 0 || toIdx >= 5 || fromIdx === toIdx) return false;
  const rows = MOVE_DEFS.slice(0, 5).map(m => $('#move-' + m.k));
  if (rows.some(r => !r)) return false;

  const snap = rows.map(row => ({
    pts: [...row.querySelectorAll('.pt')].map(i => i.value),
    curs: [...row.querySelectorAll('.cur')].map(s => s.value),
    locks: [...row.querySelectorAll('.hard')].map(b => b.getAttribute('aria-pressed') === 'true'),
  }));
  const [movedSnap] = snap.splice(fromIdx, 1);
  snap.splice(toIdx, 0, movedSnap);

  if (curVariant) {
    const state = ensureLoadout(curVariant);
    state.active = Math.max(0, Math.min(state.active ?? 0, state.groups.length - 1));
    const group = state.groups[state.active];
    if (Array.isArray(group?.slots) && group.slots.length >= 5) {
      const [movedId] = group.slots.splice(fromIdx, 1);
      group.slots.splice(toIdx, 0, movedId);
      saveLoadouts();
    }
  }

  rows.forEach((row, i) => {
    const item = snap[i];
    const pts = [...row.querySelectorAll('.pt')];
    const curs = [...row.querySelectorAll('.cur')];
    const locks = [...row.querySelectorAll('.hard')];
    pts.forEach((input, j) => { input.value = item.pts[j] ?? ''; });
    curs.forEach((sel, j) => {
      const val = item.curs[j] ?? '';
      sel.value = val;
      sel.dataset.prevStat = val;
      if (locks[j]) {
        locks[j].disabled = val === '';
        setHardLock(locks[j], val !== '' && !!item.locks[j]);
      }
    });
    syncMoveRowState(row);
  });

  renderMoveLoadouts();
  syncPlanMoveLabels();
  if (planMode === 'custom') scheduleCustomLivePreview();
  else invalidateResult();

  const destRow = rows[toIdx];
  destRow.classList.remove('just-reordered');
  void destRow.offsetWidth;
  destRow.classList.add('just-reordered');
  setTimeout(() => destRow.classList.remove('just-reordered'), 420);
  return true;
}

function bindMoveSlotDrag(box) {
  if (!box || box.dataset.dragBound === '1') return;
  box.dataset.dragBound = '1';
  const ROW_HOLD_MS = 280;
  const HANDLE_MOVE_PX = 3;
  const ROW_MOVE_PX = 8;
  let drag = null;
  let blockReleaseClick = false;
  let settleTimer = 0;

  function slotRows() {
    return [...box.querySelectorAll('.mv:not(.guest)')];
  }

  function clearTarget() {
    box.querySelectorAll('.mv.is-drop-target').forEach(el => {
      el.classList.remove('is-drop-target', 'is-drop-before', 'is-drop-after');
    });
  }

  function positionLabel(index) {
    const label = `第 ${index + 1} 位`;
    if (window.SGM_I18N?.lang === 'es') return `Ranura ${index + 1}`;
    if (window.SGM_I18N?.lang === 'en') return `Slot ${index + 1}`;
    return window.SGM_I18N?.translateText(label) || label;
  }

  function finishDrag(commit) {
    if (!drag) return;
    const state = drag;
    drag = null;
    clearTimeout(state.timer);
    if (state.pointerId != null && state.row.hasPointerCapture?.(state.pointerId)) {
      try { state.row.releasePointerCapture(state.pointerId); } catch {}
    }
    if (!state.active) return;
    // A completed hold is never a tap, even when released on its original slot.
    // Only the ensuing click is swallowed; the next deliberate press resets it.
    blockReleaseClick = true;
    state.row.classList.remove('is-dragging');
    state.row.style.transform = '';
    delete state.row.dataset.dropLabel;
    box.classList.remove('is-reordering');
    clearTarget();
    state.rows.forEach(row => {
      if (row !== state.row) row.style.transform = '';
    });
    // Keep the transition class for one beat so rows glide back if the drag is
    // cancelled; remove it afterwards to avoid animating future layout changes.
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => state.rows.forEach(row => row.classList.remove('is-drag-shift')), 180);
    if (commit && state.targetIdx != null && state.targetIdx !== state.fromIdx) {
      const changed = reorderMoveSlot(state.fromIdx, state.targetIdx);
      if (changed) {
        const message = '已调整技能顺序';
        showToast(window.SGM_I18N?.translateText?.(message) || message);
      }
    }
  }

  function activateDrag() {
    if (!drag || drag.active) return;
    const rows = slotRows();
    if (rows.length !== 5) return;
    // A fast second drag may begin during the preceding drop animation.
    clearTimeout(settleTimer);
    rows.forEach(row => row.classList.remove('is-drag-shift'));
    const rects = rows.map(row => row.getBoundingClientRect());
    if (rects.some(r => !r.width || !r.height)) return;
    drag.active = true;
    drag.rows = rows;
    drag.rects = rects;
    drag.row.classList.add('is-dragging');
    rows.forEach(row => {
      if (row !== drag.row) row.classList.add('is-drag-shift');
    });
    box.classList.add('is-reordering');
    if (drag.kind === 'pointer') {
      try { drag.row.setPointerCapture(drag.pointerId); } catch {}
    }
    try { navigator.vibrate?.(8); } catch {}
  }

  function setTarget(index) {
    if (!drag?.active) return;
    const bounded = Math.max(0, Math.min(4, index));
    if (bounded === drag.targetIdx) return;
    clearTarget();
    drag.targetIdx = bounded;
    if (bounded === drag.fromIdx) {
      delete drag.row.dataset.dropLabel;
    } else {
      drag.row.dataset.dropLabel = positionLabel(bounded);
      const target = drag.rows[bounded];
      target?.classList.add('is-drop-target', bounded < drag.fromIdx ? 'is-drop-before' : 'is-drop-after');
    }
    drag.rows.forEach((row, i) => {
      if (row === drag.row) return;
      const destination = i > drag.fromIdx && i <= bounded ? i - 1
        : i < drag.fromIdx && i >= bounded ? i + 1 : i;
      const dx = drag.rects[destination].left - drag.rects[i].left;
      const dy = drag.rects[destination].top - drag.rects[i].top;
      row.style.transform = destination === i ? '' : `translate3d(${dx}px, ${dy}px, 0)`;
    });
  }

  function slotAt(x, y) {
    // Distance to the real slot rectangles also works in a two-column landscape
    // layout or with unequal row heights. Transformed previews aren't hit targets.
    let hit = drag.fromIdx, best = Infinity;
    drag.rects.forEach((r, i) => {
      const dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom);
      const dist = dx * dx + dy * dy;
      if (dist < best) { best = dist; hit = i; }
    });
    return hit;
  }

  function begin(target, x, y, kind, id) {
    blockReleaseClick = false;
    if (drag) return;
    const row = target.closest('.mv:not(.guest)');
    if (!row || !box.contains(row) || target.closest('dialog, a, input, select, option, textarea, [contenteditable="true"]')) return;
    const button = target.closest('button');
    if (button && !button.matches('.mv-drag-handle, .mv-frame-btn, .mv-skill-trigger')) return;
    const fromIdx = Number(row.dataset.slotIndex);
    if (!Number.isInteger(fromIdx) || fromIdx < 0 || fromIdx >= 5) return;
    const onHandle = !!button?.matches('.mv-drag-handle');
    drag = {
      row, fromIdx, targetIdx: fromIdx, kind, pointerId: kind === 'pointer' ? id : null,
      touchId: kind === 'touch' ? id : null, startX: x, startY: y, active: false, onHandle, timer: null,
    };
    if (!onHandle) drag.timer = setTimeout(activateDrag, ROW_HOLD_MS);
  }

  function move(x, y, event) {
    const dx = x - drag.startX, dy = y - drag.startY;
    if (!drag.active) {
      const distance = Math.hypot(dx, dy);
      if (drag.onHandle && distance >= HANDLE_MOVE_PX) activateDrag();
      else if (!drag.onHandle && distance >= ROW_MOVE_PX) finishDrag(false);
    }
    if (!drag?.active) return;
    if (event.cancelable) event.preventDefault();
    const grid = drag.rects.some((r, i) => i && Math.abs(r.left - drag.rects[0].left) > 2);
    drag.row.style.transform = `translate3d(${grid ? dx : 0}px, ${dy}px, 0)`;
    setTarget(slotAt(x, y));
  }

  function ownsPointer(e) { return drag?.kind === 'pointer' && e.pointerId === drag.pointerId; }
  box.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.isPrimary === false) return;
    begin(e.target, e.clientX, e.clientY, 'pointer', e.pointerId);
  });
  window.addEventListener('pointermove', e => { if (ownsPointer(e)) move(e.clientX, e.clientY, e); }, { passive: false });
  window.addEventListener('pointerup', e => { if (ownsPointer(e)) finishDrag(true); });
  window.addEventListener('pointercancel', e => { if (ownsPointer(e)) finishDrag(false); });
  box.addEventListener('lostpointercapture', e => {
    if (ownsPointer(e) && e.target === drag.row && !drag.row.hasPointerCapture(e.pointerId)) finishDrag(false);
  });

  // A pan-enabled row must allow ordinary scroll. Browsers fix touch-action at
  // touchstart; changing it after a hold doesn't prevent pointercancel. Track
  // the touch itself and cancel only active drag moves, leaving quick swipes native.
  box.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) { finishDrag(false); return; }
    const t = e.changedTouches[0];
    if (drag?.kind === 'pointer') {
      drag.kind = 'touch'; drag.touchId = t.identifier; drag.pointerId = null;
    } else begin(e.target, t.clientX, t.clientY, 'touch', t.identifier);
  }, { passive: true });
  const changedTouch = e => drag?.kind === 'touch' && [...e.changedTouches].find(t => t.identifier === drag.touchId);
  box.addEventListener('touchmove', e => {
    const t = changedTouch(e);
    if (t) move(t.clientX, t.clientY, e);
  }, { passive: false });
  box.addEventListener('touchend', e => {
    if (!changedTouch(e)) return;
    if (drag.active && e.cancelable) e.preventDefault();
    finishDrag(true);
  }, { passive: false });
  box.addEventListener('touchcancel', e => { if (changedTouch(e)) finishDrag(false); });
  box.addEventListener('contextmenu', e => {
    if (drag && drag.row.contains(e.target)) e.preventDefault();
  });
  box.addEventListener('click', e => {
    if (!blockReleaseClick || !e.detail) return; // Keyboard/screen-reader click is intentional.
    blockReleaseClick = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  window.addEventListener('blur', () => finishDrag(false));
  window.addEventListener('resize', () => finishDrag(false));

  box.addEventListener('keydown', e => {
    if (!e.target.closest('.mv-drag-handle')) return;
    const direction = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!direction) return;
    const row = e.target.closest('.mv:not(.guest)');
    const fromIdx = Number(row?.dataset.slotIndex);
    if (!row || !Number.isInteger(fromIdx)) return;
    const toIdx = fromIdx + direction;
    if (toIdx < 0 || toIdx >= 5) return;
    e.preventDefault();
    if (!reorderMoveSlot(fromIdx, toIdx)) return;
    const message = '已调整技能顺序';
    showToast(window.SGM_I18N?.translateText?.(message) || message);
    box.querySelector(`.mv[data-slot-index="${toIdx}"] .mv-drag-handle`)?.focus();
  });
}

function bindMoveEditor(move) {
  const editor = move.querySelector('.move-editor');
  const points = move.querySelector('.pts');
  move.querySelector('.move-edit').addEventListener('click', () => {
    if (!mobileLayout.matches || editor.open) return;
    blurActiveField();
    editor.querySelector('.sheet-content').append(points);
    editor.showModal();
  });
  editor.addEventListener('close', () => {
    if (editor.open) return;
    move.querySelector('.mv-skill').after(points);
  });
  editor.querySelector('.sheet-foot').addEventListener('click', event => {
    const button = event.target.closest('[data-neighbor]');
    if (!button || button.disabled) return;
    const neighbor = button.dataset.neighbor === 'next' ? move.nextElementSibling : move.previousElementSibling;
    editor.close();
    if (neighbor) requestAnimationFrame(() => neighbor.querySelector('.move-edit')?.click());
  });
}

function setHardLock(button, locked) {
  button.setAttribute('aria-pressed', locked);
  button.textContent = locked ? '🔒' : '🔓';
  button.title = locked ? '解除锁定' : '锁定当前词条';
}

/* Single source of truth for the per-move row: duplicate stats, point sum,
   lock badge and the mobile stat-progress label. */
function syncMoveRowState(el) {
  if (!el) return;
  const curs = [...el.querySelectorAll('.cur')];
  for (const cur of curs) cur.dataset.prevStat = cur.value;
  const values = curs.map(cur => cur.value).filter(value => value !== '');
  const entered = values.length;
  const lockedCount = [...el.querySelectorAll('.hard')]
    .filter(button => button.getAttribute('aria-pressed') === 'true').length;
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  const dupValues = new Set([...counts].filter(([, count]) => count > 1).map(([value]) => value));
  for (const cur of curs) {
    if (cur.value !== '' && dupValues.has(cur.value)) cur.setAttribute('aria-invalid', 'true');
    else cur.removeAttribute('aria-invalid');
  }
  const inputs = [...el.querySelectorAll('.pt')];
  const ptsSum = inputs.reduce((sum, input) => sum + (+input.value || 0), 0);
  const enteredPoints = inputs.filter(input => input.value !== '').length;
  syncQuickPointRow(el, inputs);
  const guest = el.classList.contains('guest');
  const over = guest && ptsSum > 19;
  el.dataset.ptsOver = String(over);
  const sumEl = el.querySelector('.mv-pts-sum');
  if (sumEl) {
    const auto = !el.parentElement?.classList.contains('custom-mode') && enteredPoints < inputs.length;
    const budget = guest ? 19 : Math.max(14, ptsSum);
    sumEl.textContent = auto
      ? enteredPoints ? `${ptsSum} / ${budget} · ${SGM_I18N.translateText('自动')}` : SGM_I18N.translateText('自动配点')
      : SGM_I18N.translateText(!enteredPoints ? '—' : guest ? `${ptsSum} / 19 点` : `${ptsSum} 点`);
    sumEl.dataset.over = String(over);
  }
  const moveEdit = el.querySelector('.move-edit');
  if (moveEdit) {
    moveEdit.dataset.i18nSkip = '';
    const translate = SGM_I18N.translateText;
    moveEdit.textContent = entered > 0 ? translate('词条') + ' ' + entered + '/3' +
      (lockedCount ? ' 🔒' + lockedCount : '') : translate('词条');
    moveEdit.setAttribute('aria-label', translate('词条') + ' · ' +
      translate('已录入') + ' ' + entered + '/3 · ' + translate('已锁定') + ' ' + lockedCount + '/3');
    moveEdit.dataset.invalid = String(dupValues.size > 0 || over);
  }
  el.classList.toggle('has-entered-stats', entered > 0);
  syncUnifiedState();
}

function syncQuickPointRow(el, inputs = [...el.querySelectorAll('.pt')]) {
  const auto = !el.parentElement?.classList.contains('custom-mode') && inputs.length > 0 && inputs.every(input => input.value === '');
  const pointValues = auto ? SGM_I18N.translateText('自动配点') : inputs.map(input => input.value || '—').join(' / ');
  const picker = el.querySelector('.mv-pick');
  const skill = picker?.selectedOptions[0]?.textContent;
  const skillWrap = el.querySelector('.mv-skill');
  const skillText = picker?.value && skill ? skill : SGM_I18N.translateText(skill || '未选择');
  if (skillWrap && skill) skillWrap.dataset.qpName = skillText;
  const skillTrigger = el.querySelector('.mv-skill-trigger');
  if (skillTrigger) {
    skillTrigger.textContent = skillText;
    skillTrigger.disabled = !picker || picker.disabled ||
      (el.classList.contains('guest') && !el.querySelector('#guestOn')?.checked);
    skillTrigger.setAttribute('aria-label', SGM_I18N.translateText('更换招式') + ' · ' + skillText);
  }
  const quick = el.querySelector('.mv-quick-points');
  if (quick) {
    quick.querySelector('.mv-points-values').textContent = pointValues;
    quick.dataset.autoPoints = String(auto);
    const slotIdx = MOVE_DEFS.findIndex(move => 'move-' + move.k === el.id);
    const slot = MOVE_DEFS[slotIdx];
    const fixed = planMode !== 'custom';
    const moveName = fixed ? '' : picker?.value && skill;
    const label = moveName || SGM_I18N.translateText(fixed && !slot?.guest ? `招式槽 ${slotIdx + 1}` : (slot?.label || '招式'));
    const stats = [...el.querySelectorAll('.cur')].filter(input => input.value !== '');
    const entered = stats.length;
    const locks = [...el.querySelectorAll('.hard')].filter(button => button.getAttribute('aria-pressed') === 'true').length;
    const summary = quick.querySelector('.mv-affix-summary');
    if (summary) {
      summary.hidden = false;
      const names = stats.map(input => SGM_I18N.translateText(STAT_NAME[+input.value])).join(' · ');
      summary.dataset.entered = String(entered);
      summary.dataset.compact = (entered ? entered + '/3' : SGM_I18N.translateText('录入词条')) + (locks ? ' · 🔒' + locks : '');
      summary.textContent = names || SGM_I18N.translateText('录入词条');
      summary.title = names;
    }
    quick.setAttribute('aria-label', label + ' · ' + SGM_I18N.translateText('点数与词条') + ' · ' + pointValues +
      ' · ' + (summary?.textContent || '') + ' · ' + SGM_I18N.translateText('已锁定') + ' ' + locks + '/3');
    quick.disabled = slot?.guest === true && !el.querySelector('#guestOn')?.checked;
    if (typeof syncMobilePillRow === 'function') syncMobilePillRow(el, inputs);
  }
}

const STAT_SHORT_ZH = ['攻', '穿', '暴伤', '暴率', '元素', '特冷', '充条', '准度', '其他', '生命', '防御', '暴抗', '抗性', '换冷'];
function syncMobilePillRow(el, inputs) {
  const quick = el.querySelector('.mv-quick-points');
  const grid = quick?.querySelector('.mv-pill-grid');
  if (!grid) return;
  const pills = grid.querySelectorAll('.mv-pill');
  const curs = el.querySelectorAll('.cur');
  const locks = el.querySelectorAll('.hard');
  const isGuest = el.classList.contains('guest');
  const isZh = !SGM_I18N || SGM_I18N.lang === 'zh';
  const auto = !el.parentElement?.classList.contains('custom-mode') && inputs.length > 0 && inputs.every(i => i.value === '');
  let sum = 0;
  let hasAnyPt = false;
  pills.forEach((pill, i) => {
    const rawPt = inputs[i]?.value ?? '';
    const n = rawPt === '' ? null : Number(rawPt);
    if (n !== null && Number.isFinite(n)) { sum += n; hasAnyPt = true; }
    const variable = n === null && !el.parentElement?.classList.contains('custom-mode');
    pill.dataset.variable = String(variable);
    const statVal = curs[i]?.value ?? '';
    const locked = locks[i]?.getAttribute('aria-pressed') === 'true';
    if (statVal !== '') {
      const s = Number(statVal);
      const shortName = isZh ? (STAT_SHORT_ZH[s] || STAT_NAME[s]) : SGM_I18N.translateText(STAT_NAME[s]).slice(0, 4);
      const color = STAT_COLOR[s] || 'var(--ink3)';
      const pct = n !== null && Number.isFinite(n)
        ? (s === 8 ? `${n} pt` : linePercent(s, n, isGuest) + '%')
        : variable ? SGM_I18N.translateText('自动') : '—';
      pill.dataset.filled = 'true';
      pill.dataset.locked = String(locked);
      const html = `<span class="mv-pill-top"><i class="mv-pill-dot" style="background:${color}"></i><span class="mv-pill-name">${shortName}</span>${locked ? '<span class="mv-pill-lock" aria-hidden="true">🔒</span>' : ''}</span><strong class="mv-pill-val">${pct}</strong>`;
      if (pill._sgmPillHtml !== html) {
        pill._sgmPillHtml = html;
        pill.innerHTML = html;
      }
    } else {
      pill.dataset.filled = 'false';
      pill.dataset.locked = 'false';
      const ptLbl = variable ? SGM_I18N.translateText('自动') : (rawPt !== '' ? rawPt : '—');
      const hintLbl = isZh ? '+词条' : '+stat';
      const html = `<strong class="mv-pill-val">${ptLbl}</strong><span class="mv-pill-hint">${hintLbl}</span>`;
      if (pill._sgmPillHtml !== html) {
        pill._sgmPillHtml = html;
        pill.innerHTML = html;
      }
    }
  });
  const totalEl = quick.querySelector('.mv-row-total');
  if (totalEl) {
    const maxCap = isGuest ? 19 : 14;
    const over = sum > maxCap;
    totalEl.dataset.over = String(over);
    const html = auto
      ? `<span class="mv-total-auto">${SGM_I18N.translateText('自动')}</span>`
      : (hasAnyPt ? `<strong>${sum}</strong><span class="mv-total-cap">/${maxCap}</span>` : '<strong>—</strong>');
    if (totalEl._sgmPillHtml !== html) {
      totalEl._sgmPillHtml = html;
      totalEl.innerHTML = html;
    }
  }
}

// Coverage is derived, never saved as a second operating mode. Empty inputs
// remain unknown in the draft, distinct from a recorded zero.
function enteredCoverage() {
  const rows = [...document.querySelectorAll('#movesBox > .mv')]
    .filter(row => !row.classList.contains('guest') || row.querySelector('#guestOn')?.checked);
  let points = 0, names = 0;
  for (const row of rows) {
    points += [...row.querySelectorAll('.pt')].filter(input => input.value !== '').length;
    names += [...row.querySelectorAll('.cur')].filter(input => input.value !== '').length;
  }
  const total = rows.length * 3;
  const kind = !points && !names ? 'empty' : points === total && names === total ? 'full' : 'partial';
  return { kind, names, points, total };
}
function syncUnifiedState() {
  const {kind, names, points, total} = enteredCoverage();
  document.body.dataset.inputCoverage = kind;
  const custom = planMode === 'custom';
  const hasPoints = [...document.querySelectorAll('#movesBox .pt')].some(input => input.value !== '');
  const hasAffixes = names > 0;
  document.querySelectorAll('[data-clear-points]').forEach(clear => {
    if (clear.id === 'mobileClearPointInputs') {
      clear.hidden = false;
      clear.disabled = !hasPoints && !hasAffixes;
    } else {
      clear.hidden = custom;
      clear.disabled = !hasPoints;
    }
  });
  if (typeof syncMobileCondCard === 'function') syncMobileCondCard();
  const btn = $('#calcBtn');
  if (btn && !btn.disabled && !custom) {
    const label = kind === 'empty' ? '计算配点' : kind === 'full' && $('#costMetric')?.value !== 'slots' ? '计算最少重洗' : '计算方案';
    let text = $('#out').classList.contains('stale') ? workflowLabel('recalc') : SGM_I18N.translateText(label);
    if (document.body.classList.contains('mobile-screen')) {
      if (!names) text = SGM_I18N.translateText(points === total ? '按现有点数配词条' : points ? '补齐空位并配词条' : '自动配点');
      else text = kind === 'full' ? SGM_I18N.translateText(label) : formatUI('优化已录词条 {1}/{2}', names, total);
    }
    if (btn.textContent !== text) btn.textContent = text;
  }
  $('#retakeOptions')?.classList.toggle('hidden', custom || !names);
}

function selectPlanMode(mode) {
  // Legacy "retake" links restore their data into the same optimizer.
  const topMode = mode === 'custom' ? 'custom' : 'fixed';
  const actual = topMode;
  const enteringCustom = actual === 'custom' && planMode !== 'custom';
  const leavingCustom = actual !== 'custom' && planMode === 'custom';
  if (planMode !== actual) {
    stopRun?.();
    $('#status').textContent = '';
  }
  if (enteringCustom) standardPointDraft = capturePointDraft();
  if (leavingCustom) {
    clearTimeout(customPreviewTimer);
    saveCustomAutoForVariant();
  }
  planMode = actual;
  document.body.dataset.planMode = actual;
  syncSkipInputsTarget();
  const custom = actual === 'custom';
  $('#movesBox').classList.toggle('retake-mode', !custom);
  $('#movesBox').classList.toggle('custom-mode', custom);
  if (enteringCustom) restoreCustomAutoForVariant();
  if (leavingCustom) {
    applyPointDraft(standardPointDraft);
    standardPointDraft = null;
  }
  $('#movesBox').querySelectorAll('.mv').forEach(syncMoveRowState);
  $('#customBar').classList.toggle('hidden', !custom);
  $('#pointsHint')?.classList.toggle('hidden', custom);
  if ($('#customStatus')) $('#customStatus').textContent = '';
  if (enteringCustom || leavingCustom) invalidateResult();
  if (actual !== 'fixed') document.body.classList.remove('desktop-setup-open');
  syncUnifiedState();
  syncDesktopToggles();
  syncInlineTargetInputs();
  document.querySelectorAll('#modeSeg button').forEach(button => {
    const on = button.dataset.v === topMode;
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', String(on));
  });
  syncMobileWorkspaceLayout?.();
}

function syncDesktopToggles() {
  const setupOpen = document.body.classList.contains('desktop-setup-open') && planMode === 'fixed';
  const setupBtn = $('#desktopSetupToggle');
  if (setupBtn) setupBtn.setAttribute('aria-expanded', String(setupOpen));
  const setupLabel = $('#desktopSetupLabel');
  if (setupLabel) setupLabel.textContent = SGM_I18N.translateText(setupOpen ? '角色与招式 · 已展开' : '角色与招式 · 已收起');
  const advancedBtn = $('#desktopAdvancedToggle');
  if (advancedBtn) advancedBtn.setAttribute('aria-expanded', String(document.body.classList.contains('desktop-advanced-open')));
}

/* --- 分段控件 --- */
function bindSeg(sel, onPick) {
  const el = $(sel);
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const changed = !b.classList.contains('on');
    [...el.children].forEach(x => {
      x.classList.toggle('on', x === b);
      x.setAttribute('aria-pressed', x === b);
    });
    blurActiveField();
    onPick(b.dataset.v);
    if (changed) planMode === 'custom' ? scheduleCustomLivePreview() : invalidateResult();
  });
}
function syncManualCritStrict() {
  const target = +$('#crCust').value;
  const row = $('#manualCritStrict');
  if (row) row.hidden = crMode !== 'custom' || !Number.isFinite(target) || target <= 0 || target === 100;
}
function strictCritTarget(value) {
  // Do not overwrite the saved preference for other custom targets when
  // switching to/from the automatically managed full-crit preset.
  return value === 100 ? $('#allowOverflow').checked : value > 0 && $('#crStrict').checked;
}
function syncAttackEffects() {
  syncManualCritStrict();
  syncInlineTargetInputs();
  $('#critTargetControls').hidden = $('#precision').checked;
  $('#pierceTargetControls').hidden = $('#deadeye').checked;
}

// noCritAutoCr remembers that "不要暴击" was selected automatically when the
// no-crit branch was ticked.  It is cleared as soon as the user picks a crit
// target manually, so unchecking the branch does not overwrite an explicit choice.
let noCritAutoCr = false;
function applyCrMode(value, { auto = false } = {}) {
  crMode = value;
  document.querySelectorAll('#crSeg button').forEach(button => {
    const on = button.dataset.v === value;
    button.classList.toggle('on', on);
    button.setAttribute('aria-pressed', String(on));
  });
  $('#crCustWrap').classList.toggle('hidden', value !== 'custom');
  $('#crHint').textContent = value === 'full' ? '满 100%' : value === 'none' ? '不要（0%）' : '自定义';
  syncManualCritStrict();
  syncInlineTargetInputs();
  if (!auto) noCritAutoCr = false;
}
function syncNoCritDefaults(changed = false) {
  const checked = $('#noCrit').checked;
  if (checked && crMode === 'full') {
    applyCrMode('none', { auto: true });
    noCritAutoCr = true;
  } else if (!checked && noCritAutoCr) {
    applyCrMode('full');
    noCritAutoCr = false;
  }
  if (changed) invalidateResult();
}

function selectObjective(value) {
  objective = value;
  const defense = value === 'defense';
  $('#attackFields').classList.toggle('hidden', defense);
  $('#attackRules').classList.toggle('hidden', defense);
  $('#defenseFields').classList.toggle('hidden', !defense);
  $('#defenseRules').classList.toggle('hidden', !defense);
  updateBase();
  syncAttackEffects();
}

bindSeg('#modeSeg', selectPlanMode);
function syncInlineTargetInputs() {
  const crIn = $('#inlineCrTarget');
  const crWrap = $('#inlineCrWrap');
  if (crIn) {
    const crVal = crMode === 'full' ? 100 : crMode === 'none' ? 0 : Math.min(200, Math.max(0, +$('#crCust').value || 0));
    if (document.activeElement !== crIn) crIn.value = String(crVal);
    const prec = Boolean($('#precision')?.checked);
    crIn.disabled = prec;
    if (crWrap) crWrap.dataset.overridden = String(prec);
  }
  const pieIn = $('#inlinePieTarget');
  const pieWrap = $('#inlinePieWrap');
  if (pieIn) {
    const pieVal = pieMode === 'full' ? 50 : pieMode === 'none' ? 0 : Math.min(50, Math.max(0, +$('#pieCust').value || 0));
    if (document.activeElement !== pieIn) pieIn.value = String(pieVal);
    const dead = Boolean($('#deadeye')?.checked);
    pieIn.disabled = dead;
    if (pieWrap) pieWrap.dataset.overridden = String(dead);
  }
  const crResIn = $('#critResTarget');
  const noCritRes = $('#noCritRes');
  if (crResIn && document.activeElement !== crResIn) {
    if (noCritRes?.checked) {
      if ((+crResIn.value || 0) !== 0) crResIn.value = '0';
    } else if ((+crResIn.value || 0) <= 0) {
      crResIn.value = '100';
    }
  }
}

selectPlanMode('fixed');
bindSeg('#objectiveSeg', selectObjective);
bindSeg('#crSeg', v => applyCrMode(v));
$('#crCust').addEventListener('input', syncManualCritStrict);
$('#crCust').addEventListener('change', syncManualCritStrict);
const setSegValue = (sel, v) => {
  const el = $(sel);
  if (!el) return;
  [...el.children].forEach(x => {
    const on = x.dataset.v === v;
    x.classList.toggle('on', on);
    x.setAttribute('aria-pressed', String(on));
  });
};
const handleInlineCr = () => {
  const input = $('#inlineCrTarget');
  const raw = Math.min(200, Math.max(0, +input.value || 0));
  const mode = raw === 100 ? 'full' : raw <= 0 ? 'none' : 'custom';
  crMode = mode;
  noCritAutoCr = false;
  if (mode === 'custom') $('#crCust').value = String(raw);
  setSegValue('#crSeg', mode);
  $('#crCustWrap').classList.toggle('hidden', mode !== 'custom');
  $('#crHint').textContent = mode === 'full' ? '满 100%' : mode === 'none' ? '不要（0%）' : '自定义';
  syncManualCritStrict();
  planMode === 'custom' ? scheduleCustomLivePreview() : invalidateResult();
};
$('#inlineCrTarget')?.addEventListener('input', handleInlineCr);
$('#inlineCrTarget')?.addEventListener('change', () => {
  handleInlineCr();
  const input = $('#inlineCrTarget');
  if (input) input.value = String(crMode === 'full' ? 100 : crMode === 'none' ? 0 : +$('#crCust').value);
});
const handleInlinePie = () => {
  const input = $('#inlinePieTarget');
  const raw = Math.min(50, Math.max(0, +input.value || 0));
  const mode = raw === 50 ? 'full' : raw <= 0 ? 'none' : 'custom';
  pieMode = mode;
  if (mode === 'custom') $('#pieCust').value = String(raw);
  setSegValue('#pieSeg', mode);
  $('#pieCustWrap').classList.toggle('hidden', mode !== 'custom');
  $('#pieHint').textContent = mode === 'full' ? '满 50%' : mode === 'none' ? '不要（0%）' : '自定义';
  syncInlineTargetInputs();
  planMode === 'custom' ? scheduleCustomLivePreview() : invalidateResult();
};
$('#inlinePieTarget')?.addEventListener('input', handleInlinePie);
$('#inlinePieTarget')?.addEventListener('change', () => {
  handleInlinePie();
  const input = $('#inlinePieTarget');
  if (input) input.value = String(pieMode === 'full' ? 50 : pieMode === 'none' ? 0 : +$('#pieCust').value);
});
const handleCritRes = () => {
  const raw = Math.min(100, Math.max(0, +$('#critResTarget').value || 0));
  if ($('#noCritRes')) $('#noCritRes').checked = raw <= 0;
  planMode === 'custom' ? scheduleCustomLivePreview() : invalidateResult();
};
$('#critResTarget')?.addEventListener('input', handleCritRes);
$('#critResTarget')?.addEventListener('change', () => {
  handleCritRes();
  const input = $('#critResTarget');
  if (input) input.value = String(Math.min(100, Math.max(0, +input.value || 0)));
});
$('#noCritRes')?.addEventListener('change', () => {
  const crResIn = $('#critResTarget');
  if (!crResIn) return;
  if ($('#noCritRes').checked) crResIn.value = '0';
  else if ((+crResIn.value || 0) <= 0) crResIn.value = '100';
});
bindSeg('#pieSeg', v => {
  pieMode = v;
  $('#pieCustWrap').classList.toggle('hidden', v !== 'custom');
  $('#pieHint').textContent = v === 'full' ? '满 50%' : v === 'none' ? '不要（0%）' : '自定义';
  syncInlineTargetInputs();
});

/* --- 计算 --- */
function validateBattleInputs(precision, deadeye) {
  const defense = objective === 'defense';
  const selectors = defense ? ['#resTarget', '#accTarget', '#defReqPierce', '#defReqMeter', '#defReqAtk']
    : ['#reqCooldown', '#reqTagCooldown', '#reqAccuracy', '#reqMeter', '#reqHp'];
  if (!defense && !precision && crMode === 'custom') selectors.push('#crCust');
  if (!defense && !deadeye && pieMode === 'custom') selectors.push('#pieCust');
  const invalid = selectors.map($).find(input => !input.validity.valid || !Number.isFinite(+input.value));
  if (invalid) {
    const label = invalid.getAttribute('aria-label') || invalid.labels?.[0]?.textContent.trim();
    const message = SGM_I18N.t('请检查优化目标和局内加成的数值范围。', 'Check the ranges for targets and combat bonuses.');
    throw Object.assign(new Error(label ? `${message} ${label}` : message), { field: invalid });
  }
}

function collect() {
  const tree = $('#tree').checked;
  const noCritTree = $('#noCrit').checked;
  const atkMul = tree ? (noCritTree ? 1.34 : 1.5) : 1;
  const baseAtk = Math.ceil(curVariant.atk * atkMul * 12.8);
  const precision = $('#precision').checked;
  const deadeye = $('#deadeye').checked;
  const enemyDef = 50;
  const crTarget = crMode === 'full' ? 100 : crMode === 'none' ? 0 : +$('#crCust').value;
  const pierceTarget = pieMode === 'full' ? 50 : pieMode === 'none' ? 0 : +$('#pieCust').value;
  const ebTarget = Math.min(50, Math.max(0, +$('#ebTarget').value || 0));
  const coverage = enteredCoverage();
  const mode = planMode === 'custom' ? 'custom' : coverage.names ? 'retake' : 'fixed';
  const unifiedPlanning = mode !== 'custom';
  const moves = [...document.querySelectorAll('.mv')].flatMap((el, i) => {
    const def = MOVE_DEFS[i];
    if (def.guest && !$('#guestOn').checked) return [];
    const points = [...el.querySelectorAll('.pt')];
    // Each blank is a variable within this move's point budget.
    const pts = points.map(input => input.value === '' ? null : +input.value);
    const retake = mode === 'retake';
    const cur = retake ? statValues(el, '.cur') : null;
    // From-scratch planning only takes the point distribution; stats are solved.
    const locks = retake ? hardLocks(el) : [null, null, null];
    const known = retake ? cur.filter(x => x != null) : [];
    if (points.some(input => !input.validity.valid) || pts.some(value => value !== null && (!Number.isSafeInteger(value) || value < 0))) {
      throw new Error(formatUI('{1}的点数须为可精确表示的非负整数。', formatUI(def.label)));
    }
    if (def.guest && pts.reduce((a, b) => a + b, 0) > 19) {
      throw new Error('支援嘉宾的点数合计最多 19 点。');
    }
    if (new Set(known).size !== known.length) throw new Error(formatUI('{1}的词条有重复。', formatUI(def.label)));
    return [{ pts, cur, locks, label: def.label, guest: !!def.guest }];
  });
  // Each point adds at most 3%, plus at most 12% in initial lines per move.
  const maximumTotal = moves.reduce((sum, move) => sum + 12 + 3 * move.pts.reduce((a, b) => a + b, 0), 0);
  if (!Number.isSafeInteger(maximumTotal)) throw new Error('招式总点数超出了可精确计算的数值范围。');
  const defense = objective === 'defense';
  const critResVal = $('#critResTarget') ? Math.min(100, Math.max(0, +$('#critResTarget').value || 0)) : 100;
  const noCritRes = $('#noCritRes').checked || critResVal <= 0;
  const reqCooldown = Math.max(0, +$('#reqCooldown').value || 0);
  const reqAccuracy = Math.max(0, +$('#reqAccuracy').value || 0);
  const reqMeter = Math.max(0, +$('#reqMeter').value || 0);
  const reqTagCooldown = Math.max(0, +$('#reqTagCooldown').value || 0);
  const reqHp = Math.max(0, +$('#reqHp').value || 0);
  const resTarget = Math.max(0, +$('#resTarget').value || 0);
  const accTarget = Math.max(0, +$('#accTarget').value || 0);
  const defReqPierce = Math.max(0, +$('#defReqPierce').value || 0);
  const defReqMeter = Math.max(0, +$('#defReqMeter').value || 0);
  const defReqAtk = Math.max(0, +$('#defReqAtk').value || 0);
  validateBattleInputs(precision, deadeye);
  return {
    objective, tree, noCritTree, baseAtk, baseHp: Math.ceil(curVariant.hp * (tree ? 1.5 : 1) * 12.8),
    enemyDef, crTarget, pierceTarget, precision, deadeye, deathMark: false, moves, variant: curVariant.cn,
    enemyPierce: 50, enemyCR: 100, enemyCD: 110,
    defTarget: objective === 'defense' ? 50 : 0, critResTarget: objective === 'defense' && !noCritRes ? critResVal : 0,
    resTarget, useAccuracy: accTarget > 0, accTarget,
    reqPierce: defReqPierce, reqAtk: defReqAtk,
    reqMeter: defense ? defReqMeter : reqMeter,
    reqHp: defense ? 0 : reqHp,
    noCritRes,
    useEB: ebTarget > 0, ebTarget, mode, unifiedPlanning, coverage:coverage.kind, crStrict: strictCritTarget(crTarget), allowOverflow: $('#allowOverflow').checked,
    maxOverflow: $('#allowOverflow').checked ? 3 : 0,
    retakeFullTargets: mode === 'retake', costMetric: $('#costMetric').value === 'slots' ? 'slots' : 'steps',
    tolerance: $('#retakeTolerance').validity.valid ? +$('#retakeTolerance').value : 1, keepGuest: $('#keepGuest').checked,
    requireRetakeTargets: true,
    combatAtk: 0, enrage: 0,
    reqCooldown, reqAccuracy, reqTagCooldown,
  };
}

function statValues(row, selector) {
  return [...row.querySelectorAll(selector)].map(sel => sel.value === '' ? null : +sel.value);
}

function hardLocks(row) {
  return [...row.querySelectorAll('.hard')].map(button => button.getAttribute('aria-pressed') === 'true');
}

let lastRetake = null;
let lastPlan = '';
let lastChart = null;
let stopRun = null;
let solverWorker = null;

function createSolverWorker() {
  // A Blob worker also works when the page is opened directly from disk.
  const source = `const { solve } = (${createSolverEngine.toString()})();
    self.onmessage = ({ data: [moves, guest, options] }) => {
      try {
        if (options.retakeFullTargets) {
          // A diagnostic problem in the optional proof must not stop the
          // existing budget ladder from completing for the same inputs.
          try {
            const proof = solve(moves, guest, { ...options, retakePhase: 'minimum' });
            self.postMessage({ phase: 'minimum', proof });
            if (proof.retakeStatus === 'infeasible') {
              self.postMessage({ result: proof });
              return;
            }
          } catch {}
        }
        self.postMessage({ result: solve(moves, guest, options) });
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        self.postMessage({ error: error.message });
      }
    };`;
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  try {
    return new Worker(url);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function disposeSolverWorker() {
  if (!solverWorker) return;
  solverWorker.terminate();
  solverWorker = null;
}

function getSolverWorker() {
  if (!solverWorker) solverWorker = createSolverWorker();
  return solverWorker;
}

function knownCostLabel(cost, metric) {
  return SGM_I18N.translateText(metric === 'slots' ? `已录入词条需改动 ${cost} 格` : `已录入词条需重洗 ${cost} 步`);
}
function minimumCostLabel(cost, metric) {
  return formatUI(metric === 'slots' ? '已录入词条最少改动 {1} 格' : '已录入词条最少重洗 {1} 步', cost);
}
function planCostLabel(c, r) {
  if (c.coverage === 'partial') return knownCostLabel(r.cost, c.costMetric);
  return formatUI(c.costMetric === 'slots' ? '变动 {1} 处' : '重洗 {0} 步（含中转）', r.cost);
}
function renderRetakeMinimum(element, proof, coverage) {
  const valid = proof?.retakeStatus === 'optimal' && Number.isSafeInteger(proof.minimumCost) &&
    proof.minimumCost >= 0 && proof.minimumPlan?.feasible === true &&
    proof.minimumPlan.cost === proof.minimumCost;
  element.replaceChildren();
  element.hidden = !valid;
  if (!valid) { delete element.dataset.cost; delete element.dataset.costScope; return; }
  const entered = coverage === 'partial' || proof.costScope === 'entered';
  element.dataset.costScope = entered ? 'entered' : 'complete';
  const label = proof.costMetric === 'slots' ? '最少改动格数' : '最少重洗步数（含中转）';
  if (entered) element.append(textElement('strong', minimumCostLabel(proof.minimumCost, proof.costMetric)));
  else element.append(textElement('span', label), document.createTextNode(' · '),
    textElement('strong', fmt(proof.minimumCost)));
  element.dataset.cost = String(proof.minimumCost);
  if (proof.overflowFallback) element.append(document.createTextNode(' · '),
    textElement('span', '当前锁定/点数无法将溢出控制在 3% 内，已自动放宽上限限制。'));
}

// A completed search can have a useful explanation without an actionable plan.
// Keep that explanation reachable, but never offer actions on a stale plan.
function syncResultActions() {
  const out = $('#out');
  const stale = out.classList.contains('stale');
  const busy = !!stopRun || (planMode === 'custom' && customPreviewTimer !== null);
  const state = busy ? 'busy' : stale ? 'stale' : lastChart ? 'ready'
    : out.style.display === 'block' ? 'blocked' : 'empty';
  const ready = state === 'ready';
  const open = $('#openResults');
  open.dataset.resultState = state;
  open.disabled = !ready && state !== 'blocked';
  out.setAttribute('aria-busy', String(busy));
  $('#copyPlan').disabled = $('#exportPng').disabled = !ready;
  $('#saveResult').disabled = !ready || lastChart.c.mode === 'custom' || !lastChart.r.feasible;
  $('#adoptPlan').disabled = !ready || !lastRetake?.selectedPlan;
  $('#fineTunePlan').disabled = true;
  let edit = $('#editResultTargets');
  if (state === 'blocked') {
    if (!edit) {
      edit = document.createElement('button');
      edit.type = 'button';
      edit.id = 'editResultTargets';
      edit.className = 'action';
      edit.dataset.i18nSkip = '';
      edit.addEventListener('click', () => focusSetting($('#allowOverflow')));
      $('#resultNotice').append(document.createTextNode(' '), edit);
    }
    edit.textContent = workflowLabel('targets');
  } else edit?.remove();
  syncUnifiedState();
}

// Navigate to the single-page settings sheet only after an explicit submit,
// never while the user is still typing in a live custom preview.
function focusSetting(field) {
  if (!field || $('#optimizerView').hidden) return;
  if (mobileLayout.matches) {
    if ($('#resultsSheet').open) $('#resultsSheet').close();
    if ($('#presetsSheet').open) $('#presetsSheet').close();
    $('#openSettings').click();
  }
  field.focus({ preventScroll: true });
  field.scrollIntoView({ block: 'center' });
  if (!field.validity.valid) field.reportValidity();
}

function invalidateResult(validationMessage) {
  stopRun?.();
  renderRetakeMinimum($('#retakeMinimum'), null);
  const out = $('#out');
  if (!lastPlan && !lastRetake && !out.dataset.fixedStatus) return;
  if (out.classList.contains('stale') && !validationMessage) return;
  out.classList.add('stale');
  if (lastRetake || lastChart) {
    // A prior allocation is not evidence under the edited constraints.
    if (lastRetake) $('#outTitle').textContent = lastRetake.c.coverage === 'partial' ? '推荐分配' : '改动性价比阶梯';
    $('#retakeResults').dataset.status = 'stale';
    $('#retakeResults').classList.add('hidden');
    for (const id of ['resultAllocation','resultStats','resultSummary','resultConditions']) $('#'+id).classList.add('hidden');
    $('#outTag').dataset.feasible = 'unknown';
  }
  $('#outTag').textContent = validationMessage
    ? SGM_I18N.t('输入有误，预览未更新', 'Invalid input · preview not updated')
    : '参数已更新，请重新计算';
  $('#resultNotice').textContent = validationMessage || '参数已更新，请重新计算。';
  $('#fineTunePlan').disabled = true;
  $('#fineTunePlan').classList.add('hidden');
  lastChart = null;
  $('#planStatus').textContent = '';
  syncResultActions();
}

function revealSolverResult() {
  if ($('#optimizerView').hidden || document.querySelector('dialog[open]')) return;
  if (mobileLayout.matches) {
    blurActiveField();
    $('#openResults').focus({ preventScroll: true });
    $('#resultsSheetContent').scrollTop = 0;
    $('#resultsSheet').showModal();
  } else {
    const heading = $('#outHeading');
    const top = heading.getBoundingClientRect().top;
    if (document.activeElement === document.body || $('#workflowActions').contains(document.activeElement)) {
      heading.focus({ preventScroll: true });
    }
    if (top < 0 || top > window.innerHeight * 0.5) {
      const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
      $('#out').scrollIntoView({ behavior, block: 'start' });
    }
  }
}

// No exportable near misses when full CR is a hard requirement. A worker
// failure is explicitly unknown; only a completed exhaustive search can say no.
function renderFixedStop(c, state, message) {
  lastPlan = ''; lastChart = lastRetake = null;
  const out = $('#out'), tag = $('#outTag');
  out.style.display = 'block';
  out.classList.remove('hidden', 'stale');
  out.dataset.resultKind = c.objective; delete out.dataset.costScope; out.dataset.fixedStatus = state;
  $('#outTitle').textContent = '最优分配';
  tag.dataset.feasible = state === 'unknown' ? 'unknown' : 'no';
  tag.textContent = state === 'unknown' ? '—' : '无达标方案';
  $('#resultNotice').replaceChildren(textElement('span', message));
  for (const id of ['resultAllocation','resultStats','resultSummary','resultConditions','retakeResults','fineTunePlan','adoptPlan']) {
    $('#'+id).classList.add('hidden');
  }
  for (const id of ['planBox','barsBox','warnBox','noteBox','ladder','retakeHint','planStatus']) $('#'+id).replaceChildren();
  syncResultActions();
}

function run() {
  const status = $('#status');
  const btn = $('#calcBtn');
  if (planMode === 'custom') { scheduleCustomLivePreview(); return; }
  if (btn.disabled) return;
  status.textContent = '';
  renderRetakeMinimum($('#retakeMinimum'), null);
  let c;
  try {
    c = collect();
  } catch (error) {
    invalidateResult(error.message);
    status.textContent = error.message;
    focusSetting(error.field);
    return;
  }
  const normal = c.moves.filter(m => !m.guest);
  const guest = c.moves.find(m => m.guest);
  btn.disabled = true;
  btn.textContent = '计算中…';
  $('#cancelCalc').classList.remove('hidden');
  $('#planStatus').textContent = '';
  const started = performance.now();
  const hasUtility = c.objective === 'defense'
    ? c.accTarget > 0 || c.reqPierce > 0 || c.reqMeter > 0 || c.reqAtk > 0
    : c.reqCooldown > 0 || c.reqAccuracy > 0 || c.reqMeter > 0 || c.reqTagCooldown > 0 || c.reqHp > 0;
  if (hasUtility) status.textContent = '正在搜索满足额外属性要求的方案，请稍候…';
  const progressTimer = setInterval(() => {
    if (!btn.disabled) return;
    const seconds = Math.floor((performance.now() - started) / 1000);
    btn.textContent = `计算中… ${seconds}s`;
  }, 500);

  let worker;
  let hardTimer = null;
  let minimumProof = null;
  function cancel(keepWorker = false) {
    stopRun = null;
    renderRetakeMinimum($('#retakeWorkingMinimum'), null);
    clearInterval(progressTimer);
    if (hardTimer) { clearTimeout(hardTimer); hardTimer = null; }
    if (!keepWorker) disposeSolverWorker();
    btn.disabled = false;
    syncResultActions();
    $('#cancelCalc').classList.add('hidden');
  }
  stopRun = cancel;
  syncResultActions();
  function finish(result, error) {
    if (stopRun !== cancel) return;
    cancel(!!result);
    status.textContent = '';
    if (error && /Map maximum size exceeded/i.test(error)) {
      error = SGM_I18N?.t(
        '搜索数据量超出浏览器上限，已停止。请减少已选词条或锁定数量后重试。',
        'The search exceeded the browser limit and was stopped. Reduce selected or locked stats and try again.'
      ) || error;
    }
    if (c.retakeFullTargets) {
      // A search cap is not an impossibility proof; the localized unknown
      // state explains it without displaying an internal worker error token.
      lastRetake = { result: result || { retakeStatus: 'unknown' }, c,
        error, minimumProof };
      renderRetake();
    } else if (result?.fixedStatus === 'full-crit-infeasible' || result?.fixedStatus === 'no-capped-plan') {
      renderFixedStop(c, result.fixedStatus, result.fixedStatus === 'no-capped-plan'
        ? '当前条件无法在不溢出的范围内配装。' : '无法同时满足满暴与当前配装条件。');
    } else if (!result || result.feasible !== true || !Array.isArray(result.plan)) {
      const unknown = !!error || result?.fixedStatus === 'unknown' || result?.retakeStatus === 'unknown';
      renderFixedStop(c, unknown ? 'unknown' : 'infeasible', error || (unknown
        ? '搜索未完成，无法确定最少重洗步数。' : '当前点数与锁定条件下，无法同时满足所有目标。'));
      revealSolverResult();
      return;
    } else if (result) {
      lastRetake = null;
      $('#retakeResults').classList.add('hidden');
      $('#adoptPlan').classList.add('hidden');
      render(result, c);
    } else status.textContent = error || '没有符合槽位约束的配装。';
    revealSolverResult();
  }

  try {
    worker = getSolverWorker();
    worker.onmessage = ({ data }) => {
      if (stopRun !== cancel) return;
      if (data.phase === 'minimum') {
        minimumProof = data.proof;
        renderRetakeMinimum($('#retakeWorkingMinimum'), minimumProof, c.coverage);
        return;
      }
      finish(data.result, data.error);
    };
    worker.onerror = event => {
      event.preventDefault();
      disposeSolverWorker();
      finish(null, SGM_I18N?.t('后台计算失败，请检查参数后重试。', 'Background calculation failed. Check the inputs and try again.'));
    };
    worker.postMessage([normal, guest, c]);
    // The solver is synchronous inside the worker. If a pathological search
    // ignores the memo caps and runs far too long, fail with an actionable
    // message instead of leaving the mobile button stuck on “计算中…” forever.
    hardTimer = setTimeout(() => {
      if (!btn.disabled) return;
      disposeSolverWorker();
      finish(null, SGM_I18N?.t(
        '计算超时：已选词条或锁定数量过多。请减少后重试。',
        'Calculation timed out: too many selected or locked stats. Reduce them and try again.'
      ));
    }, 60_000);
  } catch {
    disposeSolverWorker();
    finish(null, '无法启动后台计算，请使用支持 Web Worker 的浏览器。');
  }
}

function showPlanChanges(onlyChanges) {
  const toggle = $('#togglePlanRows');
  $('#planBox').classList.toggle('changes-only', onlyChanges);
  toggle.setAttribute('aria-expanded', String(!onlyChanges));
  toggle.textContent = formatUI(onlyChanges ? '查看完整配装' : '只看改动');
}
$('#togglePlanRows').addEventListener('click', () => showPlanChanges($('#togglePlanRows').getAttribute('aria-expanded') === 'true'));

function syncDiffSummary(plan, c, proof, options) {
  const changedChips = [...document.querySelectorAll('#planBox .chip.diff-changed')];
  $('#togglePlanRows').hidden = !changedChips.length;
  showPlanChanges(changedChips.length > 0);
  const changedRows = new Set(changedChips.map(chip => chip.closest('.prow')).filter(Boolean));
  const minimum = Number.isSafeInteger(proof?.minimumCost) ? proof.minimumCost
    : Number.isSafeInteger(options?.[0]?.cost) ? options[0].cost
      : Number.isSafeInteger(plan?.cost) ? plan.cost : 0;
  const planCost = Number.isSafeInteger(plan?.cost) ? plan.cost : minimum;
  const slots = c.costMetric === 'slots';
  const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  set('diffSummaryChanges', formatUI('{1} 处词条变化', changedChips.length));
  set('diffSummaryRows', formatUI('涉及 {1} 个招式', changedRows.size));
  set('diffSummaryMin', planCost > minimum
    ? formatUI(slots ? '当前方案 {1} 处（最少 {2} 处）' : '当前方案 {1} 步（最少 {2} 步）', planCost, minimum)
    : formatUI(slots ? '最少 {1} 处' : '最少 {1} 步', minimum));
  const legend = document.querySelector('.diff-legend');
  if (legend) legend.hidden = changedChips.length === 0;
}

// Restore ranking damage/EHP by the old retake-budget ladder, but never
// render, recommend or export a result that does not meet all targets.
function renderRetake(selectedCost) {
  const { result, c, error, minimumProof } = lastRetake;
  const out = $('#out');
  const score = p => p.ehp ?? p.damage;
  const byCost = new Map();
  // Even if scoring the optional ladder times out, a certified full-target
  // witness from the first worker phase can still be rendered and exported.
  const plans = [...(result.tiers || [])];
  if (minimumProof?.retakeStatus === 'optimal' && minimumProof.minimumPlan?.feasible === true &&
      (!plans.length || !!result.overflowFallback === !!minimumProof.overflowFallback)) plans.push({ ...minimumProof.minimumPlan, objectiveCertified: false });
  for (const plan of plans) {
    if (plan?.feasible !== true || !Number.isSafeInteger(plan.cost) || plan.cost < 0 || !Number.isFinite(score(plan))) continue;
    if (!byCost.has(plan.cost) || score(plan) > score(byCost.get(plan.cost))) byCost.set(plan.cost,plan);
  }
  const options = [...byCost.values()].sort((a,b)=>a.cost-b.cost);
  const peak = options.length ? Math.max(...options.map(score)) : 0;
  const input = $('#retakeTolerance');
  const tolerance = input.validity.valid ? +input.value : c.tolerance;
  // Recommend the best objective tier within tolerance in every coverage
  // state. Partial input still uses the full feasible ladder, so defaulting to
  // options[0] silently hid the strongest plan behind a click on the ladder.
  const recommended = options.find(p=>score(p)>=peak*(1-tolerance/100)-1e-7) || options.at(-1);
  const plan = byCost.get(selectedCost) || recommended;
  lastRetake.selectedPlan = plan ?? null;
  const title = $('#outTitle');
  const tag = $('#outTag');
  const notice = $('#resultNotice');
  // An exact proof is independent from the damage/EHP ladder. It remains
  // useful if the latter times out but must not certify a partial-input estimate.
  const proof = minimumProof?.retakeStatus === 'optimal' &&
    (!plan || ((!result.tiers?.length || !!result.overflowFallback === !!minimumProof.overflowFallback) && options[0].cost === minimumProof.minimumCost))
    ? minimumProof : null;
  renderRetakeMinimum($('#retakeMinimum'), proof, c.coverage);
  const status = plan ? 'optimal' : result.retakeStatus === 'infeasible' ? 'infeasible' : 'unknown';
  out.dataset.costScope = c.coverage === 'partial' ? 'entered' : 'complete';
  $('#retakeResults').dataset.status = status;
  if (!plan) {
    $('#retakeResults').classList.add('hidden');
    $('#ladder').replaceChildren();
    lastPlan = '';
    lastChart = null;
    out.style.display = 'block';
    out.classList.remove('hidden','stale');
    out.dataset.resultKind = 'retake';
    title.textContent = c.coverage === 'partial' ? '推荐分配' : '改动性价比阶梯';
    const impossible = status === 'infeasible';
    tag.textContent = impossible ? '无达标方案' : '—';
    tag.dataset.feasible = impossible ? 'no' : 'unknown';
    const message = impossible ? '当前点数与锁定条件下，无法同时满足所有目标。'
      : proof ? '阶梯搜索未完成。' : '搜索未完成，无法确定最少重洗步数。';
    notice.replaceChildren(textElement('span', message));
    if (error) notice.append(document.createTextNode(' '), textElement('span', error));
    for (const id of ['resultAllocation','resultStats','resultSummary','resultConditions']) $('#'+id).classList.add('hidden');
    for (const id of ['planBox','barsBox','warnBox','noteBox','retakeHint','planStatus']) $('#'+id).replaceChildren();
    $('#fineTunePlan').classList.add('hidden');
    $('#adoptPlan').classList.add('hidden');
    syncResultActions();
    return;
  }
  render((result.overflowFallback || (!result.tiers?.length && proof?.overflowFallback)) ? {...plan, overflowFallback:true} : plan, c);
  syncDiffSummary(plan, c, proof, options);
  const unit = c.costMetric === 'slots' ? '处' : '步';
  // No infeasible baseline or disabled near-miss options in this list.
  $('#ladder').replaceChildren(...options.map(candidate => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'action';
    button.dataset.cost = String(candidate.cost);
    button.setAttribute('aria-pressed',String(candidate === plan));
    const cost = textElement('span', String(candidate.cost)+' '+formatUI(unit));
    button.append(cost);
    if (candidate === recommended) {
      button.classList.add('on');
      button.append(document.createTextNode(' · '),textElement('small','推荐'));
    }
    return button;
  }));
  $('#retakeResults').classList.remove('hidden');
  $('#ladder').hidden = c.coverage === 'partial' && options.length <= 1;
  const baseline = result.baseline?.feasible === true && !result.incomplete && plan.cost === 0;
  const minimum = Number.isSafeInteger(proof?.minimumCost) ? proof.minimumCost
    : Number.isSafeInteger(options[0]?.cost) ? options[0].cost : plan.cost;
  const extraCost = plan.cost - minimum;
  $('#retakeHint').textContent = c.coverage === 'partial'
    ? (extraCost > 0
      ? formatUI(c.costMetric === 'slots' ? '当前方案比最少改动多 {1} 格，换取更高属性收益。' : '当前方案比最少重洗多 {1} 步，换取更高属性收益。', extraCost)
      : '')
    : baseline ? '当前配装已满足所有目标，无需重洗。'
      : c.costMetric === 'steps' ? '每次重洗计一步，互换所需的中转也计入。' : '';
  $('#adoptPlan').classList.toggle('hidden', baseline);
}

function importPlanToSlots(plan, clearLocks = false) {
  const rows = [...document.querySelectorAll('.mv')];
  const arrs = plan.guest ? [...plan.plan, plan.guest.arr] : plan.plan;
  arrs.forEach((arr, i) => {
    const row = rows[i];
    if (!row) return;
    row.querySelectorAll('.slot-input').forEach((slot, j) => {
      const cur = slot.querySelector('.cur');
      const lock = slot.querySelector('.hard');
      const stat = arr?.[j]?.[0];
      const points = arr?.[j]?.[1];
      if (cur) cur.value = STAT_IDS.includes(stat) ? String(stat) : '';
      const input = slot.querySelector('.pt');
      if (input && Number.isSafeInteger(points) && points >= 0) input.value = points;
      if (lock) {
        lock.disabled = !cur || cur.value === '';
        if (clearLocks) setHardLock(lock, false);
      }
    });
    syncMoveRowState(row);
    row.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

function adoptRetake() {
  if (!lastRetake || $('#out').classList.contains('stale')) return;
  const { selectedPlan:plan, c } = lastRetake;
  if (plan?.feasible !== true) return;
  if ($('#resultsSheet').open) $('#resultsSheet').close();
  importPlanToSlots(plan);
  invalidateResult();
  run();
  $('#status').textContent = formatUI('已将 {1} 的所选方案设为当前配装。', SGM_I18N.variantName(curVariant));
}

function equippedMoveId(index, isGuest) {
  if (!curVariant) return null;
  if (guideStatus === 'idle' || guideStatus === 'loading') return null;
  const state = ensureLoadout(curVariant);
  const group = state.groups[Math.max(0, Math.min(state.active ?? 0, state.groups.length - 1))];
  if (!group) return null;
  const id = isGuest ? group.guest : group.slots?.[index];
  return id && guideMoves[id] ? id : null;
}

function equippedMoveLabel(index, isGuest) {
  const id = equippedMoveId(index, isGuest);
  if (!id) return '';
  return isGuest ? guestDisplayName(id) : SGM_I18N.moveName({id, ...guideMoves[id]});
}

function setPlanRowIndex(idxEl, label, moveName) {
  const slot = textElement('span', label, 'idx-slot');
  idxEl.replaceChildren(slot);
  if (!moveName) return;
  const number = label.match(/^技能\s*(\d+)$/)?.[1];
  if (number) {
    const compact = textElement('span', number, 'idx-num mobile-only');
    compact.setAttribute('aria-hidden', 'true');
    slot.classList.add('has-move-number');
    idxEl.append(compact);
  }
  const name = textElement('small', moveName, 'idx-move');
  name.dataset.i18nSkip = '';
  idxEl.append(name);
}

function syncPlanMoveLabels() {
  const box = $('#planBox');
  if (!box) return;
  for (const row of box.querySelectorAll('.prow')) {
    const isGuest = row.dataset.guest === '1';
    const idx = Number(row.dataset.slotIndex);
    const baseLabel = row.dataset.slotLabel || '';
    const idxEl = row.querySelector('.idx');
    const moveId = equippedMoveId(idx, isGuest);
    if (idxEl) setPlanRowIndex(idxEl, baseLabel, equippedMoveLabel(idx, isGuest));
    renderMoveBadgeCanvas(row.querySelector('.prow-frame'), moveId, isGuest, 40);
  }
}

// Interpolate by ID before joining the share text: a whole-plan search and
// replace can change an official name or mistake repeated names for one another.
function planHeading(key, c, r) {
  const title = c.coverage === 'partial' || r.objectiveCertified === false ? '推荐分配' : PLAN_NAMES[c.mode];
  return formatUI(key, SGM_I18N.variantName(curVariant), formatUI(title));
}

function targetStats(rows) {
  return rows.filter(([, value]) => value > 0)
    .map(([stat, value]) => formatUI(stat) + ' ≥' + fmt1(value) + '%').join(' · ');
}

function render(r, c) {
  const out = $('#out');
  out.style.display = 'block';
  out.classList.remove('hidden','stale');
  delete out.dataset.fixedStatus;
  for (const id of ['resultAllocation','resultStats','resultSummary','resultConditions']) $('#'+id).classList.remove('hidden');
  $('#resultNotice').textContent = '';
  $('#saveResult').hidden = c.mode === 'custom';
  $('#fineTunePlan').disabled = true;
  lastChart = { r, c, variant: curVariant };
  syncResultActions();
  const retake = c.mode === 'retake';
  $('#fineTunePlan').classList.add('hidden');
  const defense = c.objective === 'defense';
  $('#primaryResultLabel').textContent = defense ? '最终生命 HP' : '局内攻击 ATK';
  if (defense) $('#scoreResultLabel').textContent = '有效生命值 EHP';
  $('#scoreTile').hidden = !defense;
  $('#outTitle').textContent = c.coverage === 'partial' || r.objectiveCertified === false ? '推荐分配' : retake ? '改动性价比阶梯' : defense ? '最佳防御分配' : '最优分配';
  if (retake) out.dataset.costScope = c.coverage === 'partial' ? 'entered' : 'complete';
  else delete out.dataset.costScope;
  out.dataset.resultKind = c.mode === 'custom' ? 'custom' : retake ? 'retake' : defense ? 'defense' : 'attack';
  $('#outTag').dataset.feasible = r.feasible ? 'yes' : 'no';
  const metFullCritOnly = !defense && !retake && c.mode !== 'custom' && !c.precision &&
    c.crTarget === 100 && r.crPct >= 100 && !c.deadeye && c.enemyDef > 0 &&
    r.piercePct < Math.min(c.pierceTarget, 50);
  $('#outTag').textContent = r.fixedStatus === 'below-full-crit' ? '未达满暴'
    : r.feasible && metFullCritOnly ? '已达满暴' : r.feasible ? '已满足配装目标' : '配装目标未同时达成';
  const planBox = $('#planBox');
  planBox.innerHTML = '';
  $('#togglePlanRows').hidden = true;
  planBox.classList.remove('changes-only');
  if (!retake) $('#adoptPlan').classList.add('hidden');
  const rows = r.plan.map((arr, i) => ({ ...c.moves[i], slotIndex: i, arr }));
  if (r.guest) rows.push({ ...c.moves.find(m => m.guest), slotIndex: -1, arr: r.guest.arr });
  const allocationMeta = $('#allocationMeta');
  if (allocationMeta) {
    const totalPoints = rows.reduce((sum, row) => sum + row.arr.reduce((rowSum, [, points]) => rowSum + (Number.isFinite(points) ? points : 0), 0), 0);
    allocationMeta.textContent = formatUI('{1} 个招式 · {2} 点', rows.length, totalPoints);
  }
  const diffLegend = document.querySelector('.diff-legend');
  if (diffLegend) diffLegend.hidden = true;
  const shareRows = [];
  const overflow = [];
  for (const row of rows) {
    const el = document.createElement('div');
    el.className = 'prow';
    el.dataset.slotIndex = String(row.slotIndex);
    el.dataset.guest = row.guest ? '1' : '0';
    el.dataset.slotLabel = row.label;
    const chips = row.arr.map(([stat, pts], i) => {
      const locked = retake && row.cur[i] != null && (row.locks[i] || (row.guest && c.keepGuest));
      const pct = stat === 8 ? null : linePercent(stat, pts, row.guest);
      const value = pct == null ? '' : ` · ${pct}%`;
      const old = retake ? row.cur[i] : null;
      const changed = retake && old != null && old !== stat;
      const fill = c.coverage === 'partial' && (old == null || row.pts[i] == null);
      const origin = changed ? `${formatUI(STAT_NAME[old])} → ` : '';
      const text = `${origin}${formatUI(STAT_NAME[stat])} ${pts}${value}${locked ? formatUI('（锁）') : ''}`;
      const style = changed ? ' diff-changed' : fill ? ' diff-fill' : retake ? ' diff-muted' : '';
      const wasted = c.mode !== 'custom' && !window.SGM_RESULT_VIEW.statUseful(stat, c);
      return { stat, old, pts, pct, percentage: value ? value.slice(3) : '', origin, locked, fill, text, style, wasted };
    });
    for (const chip of chips) if (chip.wasted) overflow.push({ stat: chip.stat, pts: chip.pts, pct: chip.pct });
    const label = row.label;
    const moveId = equippedMoveId(row.slotIndex, !!row.guest);
    const moveName = equippedMoveLabel(row.slotIndex, !!row.guest);
    const cycles = retake ? retakeChanges(row.cur, row.arr).cycles : 0;
    const note = cycles ? formatUI('含互换 · 需中转 +{1} 步', cycles) : '';
    const shareDetail = `${chips.map(chip => chip.text).join(' / ')}${note ? `（${note}）` : ''}`;
    shareRows.push(() => {
      const name = equippedMoveLabel(row.slotIndex, !!row.guest);
      const slot = formatUI(label);
      if (SGM_I18N.lang === 'zh') return `${name ? `${slot}（${name}）` : slot}　${shareDetail}`;
      return `${slot}${name ? ` (${name})` : ''}: ${shareDetail}`;
    });
    const frameCanvas = document.createElement('canvas');
    frameCanvas.className = 'prow-frame';
    frameCanvas.width = 80;
    frameCanvas.height = 80;
    frameCanvas.setAttribute('aria-hidden', 'true');
    const idxEl = document.createElement('div');
    idxEl.className = 'idx';
    setPlanRowIndex(idxEl, label, moveName);
    const chipsEl = document.createElement('div');
    chipsEl.className = 'chips';
    for (const { stat, old, pts, percentage, origin, locked, fill, style, wasted } of chips) {
      const chip = document.createElement('span');
      chip.className = `chip${style}${wasted ? ' diff-over' : ''}`;
      if (fill) chip.dataset.recommended = '';
      const swatch = document.createElement('i');
      swatch.style.background = STAT_COLOR[stat];
      swatch.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.className = 'chip-label';
      if (origin) {
        label.append(textElement('span', formatUI(STAT_NAME[old]), 'chip-origin'));
        label.append(textElement('span', '→', 'chip-arrow'));
      }
      label.append(textElement('span', STAT_NAME[stat], 'chip-stat'));
      const measure = document.createElement('span');
      measure.className = 'chip-measure';
      const points = textElement('span', String(pts), 'chip-points');
      points.append(document.createTextNode(' '), textElement('span', '点', 'chip-unit'));
      measure.append(points);
      if (percentage) measure.append(document.createTextNode(' · '), textElement('strong', percentage, 'chip-value'));
      if (locked) measure.append(document.createTextNode(' '), textElement('small', '锁定', 'chip-lock'));
      chip.append(swatch, label, document.createTextNode(' '), measure);
      chipsEl.append(chip);
    }
    if (note) chipsEl.append(textElement('span', note, 'cycle-note'));
    el.replaceChildren(frameCanvas, idxEl, chipsEl);
    planBox.appendChild(el);
    renderMoveBadgeCanvas(frameCanvas, moveId, !!row.guest, 40);
  }

  if (defense) {
    renderDefense(r, c, shareRows, overflow);
    return;
  }

  const pieCapUsed = c.deadeye ? 0 : Math.min(c.pierceTarget, 50);
  const crCapUsed = c.precision ? 0 : Math.min(c.crTarget, 100);
  const bars = [
    { k: '攻击 ATK%', short: '攻击', v: r.atkPct, cap: null, color: 'var(--atk)' },
    { k: '穿透 Piercing（有效）', short: '有效穿透', v: r.effectivePierce, raw: r.piercePct, cap: pieCapUsed > 0 ? pieCapUsed : 0, color: 'var(--pie)' },
    { k: '暴击伤害 Crit DMG', short: '暴伤', v: r.cdPct, cap: null, color: 'var(--cd)' },
    { k: '暴击率 Crit Rate', short: '暴击率', v: r.crPct, raw: r.crPct, cap: crCapUsed > 0 ? crCapUsed : 0, color: 'var(--cr)' },
  ];
  if (c.unifiedPlanning || c.retakeFullTargets) {
    // Targets use panel values, even when the matchup grants no extra damage.
    // Do not truncate a requested CR above 100% or call unused piercing a miss.
    bars[1] = { k: '穿透', v: r.piercePct, cap: 50, color: 'var(--pie)' };
    bars[3].cap = null;
  }
  if (r.ebPct > 0) {
    bars.push({ k: '元素增益 Element Bonus', v: r.ebPct, raw: r.ebRawPct ?? r.ebPct, cap: 50, color: 'var(--eb)' });
  }
  const utilityBars = window.SGM_RESULT_VIEW.utilityBars(r, c, {
    cooldownBase: solverEngine.cooldownBase(c.tree),
    tagCooldownBase: solverEngine.tagCooldownBase(c.tree),
  });
  for (const { label, value, target, cap } of utilityBars) {
    bars.push({
      k: target > 0 ? formatUI('{1}（目标 ≥{2}%）', formatUI(label), fmt1(target)) : label,
      v: value, raw: value, cap, color: 'var(--ink3)',
    });
  }
  renderBars(bars);

  $('#dmgAtk').textContent = fmt(r.finalAtk);

  const warns = [];
  if (r.overflowFallback) {
    warns.push(c.allowOverflow === false ? '当前锁定词条已超过属性上限，无法在严格不溢出条件下求解，已自动放宽上限限制。' : '当前锁定/点数无法将溢出控制在 3% 内，已自动放宽上限限制。');
  }
  if (overflow.length) warns.push(overflowWarning(overflow));
  const crTolerance = c.crTarget === 100 ? 0 : (c.retakeFullTargets || c.crStrict || c.allowOverflow) ? .001 : 3.001;
  const pieTolerance = c.retakeFullTargets || c.allowOverflow ? .001 : 3.001;
  if (pieCapUsed > 0 && ((c.unifiedPlanning || c.retakeFullTargets) ? r.piercePct : r.effectivePierce) < pieCapUsed - pieTolerance) {
    warns.push(formatUI('有效穿透 {1}%，低于 {2}% 的目标。', fmt1(r.effectivePierce), fmt1(pieCapUsed)));
  }
  if (!c.precision && c.crTarget > 0 && r.crPct < c.crTarget - crTolerance) {
    warns.push(formatUI('面板暴击率 {1}%，低于 {2}% 的目标。', fmt1(r.crPct), fmt1(c.crTarget)));
  }
  if (c.useEB && c.ebTarget > 0 && r.ebPct < c.ebTarget - .001) {
    warns.push(formatUI('元素增益 {1}%，低于 {2}% 的目标。', fmt1(r.ebPct), fmt1(c.ebTarget)));
  }
  for (const { label, value, target, cap } of utilityBars) {
    if (target > 0 && value < target - .001) {
      warns.push(formatUI('{1} {2}%，低于额外要求 {3}%。', formatUI(label), fmt1(value), fmt1(target)));
    }
    if (cap != null && value > cap + .001) {
      warns.push(formatUI('{1} {2}%，超出显示上限 {3}%，溢出部分无收益。', formatUI(label), fmt1(value), fmt1(cap)));
    }
  }
  renderResultWarnings(warns);
  const options = [
    c.precision ? formatUI('精准（必定暴击）') : formatUI('目标暴击率 {1}%{2}', fmt1(c.crTarget), c.crStrict ? formatUI('（严格）') : ''),
    c.deadeye ? formatUI('死亡之眼（无视防御）') : formatUI('目标穿透 {1}% · 对手 DEF {2}%', fmt1(pieCapUsed), fmt1(c.enemyDef)),
    c.combatAtk > 0 ? formatUI('局内 ATK +{1}%', fmt1(c.combatAtk)) : '',
    c.enrage > 0 ? formatUI('激怒 {1} 层', c.enrage) : '',
    c.useEB ? formatUI('属性克制 · 元素增益 {1}%', fmt1(r.ebPct)) : '',
    targetStats([['特招冷却', c.reqCooldown], ['准度', c.reqAccuracy], ['充条率', c.reqMeter],
      ['换人冷却', c.reqTagCooldown], ['生命', c.reqHp]]),
  ];
  const panel = value => formatUI('（面板 {1}%）', fmt1(value));
  const showCritical = c.precision || Math.abs(r.effectiveCR - r.crPct) > .001 || (crCapUsed > 0 && r.effectiveCR > crCapUsed + .001);
  $('#noteBox').textContent = [
    c.deadeye ? formatUI('死亡之眼 · 对手有效防御 {1}%', fmt1(r.effectiveDef))
      : Math.abs(r.piercePct - r.effectivePierce) > .001 || (pieCapUsed > 0 && r.effectivePierce > pieCapUsed + .001)
        ? formatUI('有效穿透 {1}%{2}', fmt1(r.effectivePierce), panel(r.piercePct)) : '',
    showCritical ? formatUI('{1}有效暴击率 {2}%', c.precision ? formatUI('精准 ·').trimEnd() + ' ' : '', fmt1(r.effectiveCR)) : '',
    c.noCritTree && c.crTarget === 0 ? formatUI('无爆分支 · 暴击不作为目标，余点补功能词条') : '',
    c.useEB ? formatUI('元素增益 {1}%（含基础 20%）{2}', fmt1(r.ebPct), r.ebRawPct > r.ebPct + .001 ? panel(r.ebRawPct) : '') : '',
    formatUI(c.allowOverflow === false ? '严格不溢出' : '最多溢出 3%（优先最佳攻防）'),
  ].filter(Boolean).join(' · ');
  lastPlan = () => [
    planHeading('SGM 招式配装 · {1} · {2}', c, r),
    ...(retake ? [planCostLabel(c,r)] : []),
    formatUI(c.tree ? (c.noCritTree ? '满技能树（无爆分支，含 -15% 特招/换人冷却）' : '满技能树（含 -15% 特招/换人冷却）') : '无技能树'),
    options.filter(Boolean).join(' · '), ...shareRows.map(row => row()),
    formatUI('局内 ATK {1}', fmt(r.finalAtk)),
  ].join('\n');
}

function overflowWarning(items) {
  if (!items.length) return '';
  const groups = new Map();
  for (const item of items) {
    const label = item.pct == null
    ? formatUI('{1} {2}', formatUI(STAT_NAME[item.stat]), item.pts)
    : formatUI('{1} {2} +{3}%', formatUI(STAT_NAME[item.stat]), item.pts, item.pct);
    groups.set(label, (groups.get(label) || 0) + 1);
  }
  const detail = [...groups].map(([label, count]) => count > 1 ? `${label} × ${count}` : label).join('; ');
  return formatUI('当前方案存在点数溢出：{1}（对当前目标无收益）。', detail);
}

function renderResultWarnings(warnings, tradeoff) {
  const box = $('#warnBox');
  box.replaceChildren(...warnings.map(message => textElement('div', message, 'warn')));
  if (tradeoff) box.append(textElement('p', tradeoff, 'result-tradeoff'));
}

function renderBars(bars) {
  $('#barsBox').innerHTML = window.SGM_RESULT_VIEW.renderBars(bars, fmt1);
}

function renderDefense(r, c, rows, overflow = []) {
  const bars = [
    { k: '生命', v: r.hpPct, color: STAT_COLOR[GUARD.HP] },
    { k: '防御', v: r.defPct, raw: r.defRaw ?? r.defPct, cap: 50, color: STAT_COLOR[GUARD.DEF] },
  ];
  if (!c.noCritRes) bars.push({ k: '暴击抗性', v: r.critResPct, raw: r.critResPct, cap: 100, color: STAT_COLOR[GUARD.CR_RES] });
  if (c.resTarget || r.resPct) bars.push({ k: '抗性', v: r.resPct, raw: r.resRaw ?? r.resPct, cap: 50, color: STAT_COLOR[GUARD.RES] });
  if (c.accTarget > 0 || r.accPct) bars.push({ k: '准度', v: r.accPct, raw: r.accRaw ?? r.accPct, cap: 50, color: STAT_COLOR[GUARD.ACC] });
  if (c.reqPierce > 0 || (r.piercePct ?? 0) > 0) bars.push({ k: '穿透', v: r.piercePct ?? 0, raw: r.pierceRaw ?? r.piercePct ?? 0, cap: 50, color: 'var(--pie)' });
  if (c.reqMeter > 0 || (r.meterPct ?? 0) > 0) bars.push({ k: '充条率', v: Math.min(100, r.meterPct ?? 0), raw: r.meterPct ?? 0, cap: 100, color: 'var(--ink3)' });
  if (c.reqAtk > 0 || (r.atkPct ?? 0) > 0) bars.push({ k: '攻击', v: r.atkPct ?? 0, raw: r.atkPct ?? 0, cap: null, color: 'var(--atk)' });
  renderBars(bars);
  $('#dmgAtk').textContent = fmt(r.finalHp);
  $('#ehpValue').textContent = fmt(r.ehp);
  const warns = [];
  if (r.overflowFallback) {
    warns.push(c.allowOverflow === false ? '当前锁定词条已超过属性上限，无法在严格不溢出条件下求解，已自动放宽上限限制。' : '当前锁定/点数无法将溢出控制在 3% 内，已自动放宽上限限制。');
  }
  if (overflow.length) warns.push(overflowWarning(overflow));
  const defTol = c.allowOverflow === false && !c.retakeFullTargets ? 3.001 : .001;
  for (const [name, actual, target] of [
    ['防御', r.defPct, c.defTarget ?? 50],
    ['暴击抗性', r.critResPct, c.noCritRes ? 0 : (c.critResTarget ?? 100)],
    ['抗性', r.resPct, c.resTarget],
    ['准度', r.accPct, c.accTarget],
    ['穿透', r.piercePct ?? 0, c.reqPierce || 0],
    ['充条率', r.meterPct ?? 0, c.reqMeter || 0],
    ['攻击', r.atkPct ?? 0, c.reqAtk || 0],
  ]) {
    if (target > 0 && actual < target - defTol) warns.push(formatUI('{1} {2}%，低于目标 {3}%。', formatUI(name), fmt1(actual), fmt1(target)));
  }
  const tradeoff = r.unconstrained && r.unconstrained.ehp > r.ehp * 1.002
    ? formatUI('放开最低词条目标后，EHP 可再提升 {1}%。', fmt1((r.unconstrained.ehp / r.ehp - 1) * 100)) : '';
  renderResultWarnings(warns, tradeoff);
  const targets = [
    formatUI('{1}（目标 ≥{2}%）', formatUI('防御'), fmt1(c.defTarget ?? 50)),
    c.noCritRes ? formatUI('不要暴击抗性')
      : formatUI('{1}（目标 ≥{2}%）', formatUI('暴击抗性'), fmt1(c.critResTarget ?? 100)),
  ].join(' · ');
  const effective = formatUI('有效防御 {1}% · 对手有效暴击率 {2}% · 技能树防御 {3}% · {4}{5}',
    fmt1(r.effectiveDef), fmt1(r.effectiveCR), r.baseDef,
    formatUI(c.allowOverflow === false ? '严格不溢出' : '最多溢出 3%（优先最佳攻防）'), '');
  $('#noteBox').textContent = targets + ' · ' + effective;
  const cost = c.mode === 'retake' ? planCostLabel(c,r) : '';
  lastPlan = () => [
    planHeading('SGM 防御配装 · {1} · {2}', c, r),
    ...(c.mode === 'retake' ? [cost] : []),
    formatUI('对手穿透 {1}% · 暴击率 {2}% · 暴伤 {3}%', fmt1(c.enemyPierce), fmt1(c.enemyCR), fmt1(c.enemyCD)),
    [targets, formatUI('抗性') + ' ≥' + fmt1(c.resTarget) + '%',
      targetStats([['准度', c.accTarget], ['穿透', c.reqPierce], ['充条率', c.reqMeter], ['攻击', c.reqAtk]])].filter(Boolean).join(' · '),
    ...rows.map(row => row()),
    formatUI('最终生命 {1} · EHP {2}', fmt(r.finalHp), fmt(r.ehp)),
  ].join('\n');
}

const DEFENSE_FIELDS = ['critResTarget', 'resTarget', 'accTarget', 'defReqPierce', 'defReqMeter', 'defReqAtk', 'noCritRes'];
const ATTACK_EFFECT_FIELDS = ['precision', 'deadeye'];
const ATTACK_REQUIREMENT_FIELDS = ['reqCooldown', 'reqAccuracy', 'reqMeter', 'reqTagCooldown', 'reqHp'];
const SHARE_FIELDS = [
  'tree', 'noCrit', 'guestOn', 'crStrict', 'allowOverflow',
  'crCust', 'pieCust', 'ebTarget',
  'costMetric', 'retakeTolerance', 'keepGuest', 'requireRetakeTargets', ...DEFENSE_FIELDS, ...ATTACK_EFFECT_FIELDS,
  ...ATTACK_REQUIREMENT_FIELDS,
];

function configLink() {
  const settings = Object.fromEntries(SHARE_FIELDS.map(id => {
    const el = $('#' + id);
    return [id, el.type === 'checkbox' ? el.checked : el.tagName === 'SELECT' ? el.value : +el.value];
  }));
  settings.objective = objective;
  const slots = [...document.querySelectorAll('.mv')].map(el => [
    [...el.querySelectorAll('.pt')].map(input => input.value === '' ? null : +input.value),
    [null, null, null], statValues(el, '.cur'), hardLocks(el),
  ]);
  const url = new URL(location.href);
  url.hash = new URLSearchParams({ cfg: JSON.stringify([3, curVariant.id, crMode, pieMode, settings, slots, planMode, captureLoadout()]) });
  return url.href;
}

function restoreConfig(raw = new URLSearchParams(location.hash.slice(1)).get('cfg')) {
  if (!raw) return false;
  try {
    const cfg = JSON.parse(raw);
    if (!Array.isArray(cfg) || ![1, 2, 3].includes(cfg[0])) throw new Error();
    const [version, id, cr, pie, settings, slots, mode, loadout] = cfg;
    const variant = VARIANTS.find(v => v.id === id);
    const modes = ['full', 'none', 'custom'];
    const restoredMode = version === 1 || mode === 'free' ? 'fixed' : mode;
    const restoredTopMode = restoredMode === 'custom' ? 'custom' : 'fixed';
    if (!variant || !modes.includes(cr) || !modes.includes(pie) || !settings || !Array.isArray(slots) ||
        !PLAN_MODES.includes(restoredMode)) throw new Error();
    selectPlanMode(restoredTopMode);
    $('#charSel').value = variant.ch;
    buildVars(variant.ch, id);
    for (const field of SHARE_FIELDS) {
      const el = $('#' + field);
      if (!el) continue;
      const restoreDefault = DEFENSE_FIELDS.includes(field) || ATTACK_EFFECT_FIELDS.includes(field) ||
        ATTACK_REQUIREMENT_FIELDS.includes(field) || field === 'allowOverflow' || field === 'ebTarget';
      const value = settings[field] ?? (restoreDefault ? el.type === 'checkbox' ? el.defaultChecked : +el.defaultValue : undefined);
      if (el.type === 'checkbox') {
        if (typeof value === 'boolean') el.checked = value;
      } else if (el.tagName === 'SELECT') {
        if ([...el.options].some(option => option.value === value)) el.value = value;
      } else if (typeof value === 'number' && Number.isFinite(value) && value >= +el.min &&
          (!el.max || value <= +el.max)) el.value = value;
    }
    // Old links stored the accuracy opt-out in a checkbox. The new single
    // accuracy field must not silently inherit the old 50% default.
    if (settings.useAccuracy === false) {
      const accTarget = $('#accTarget');
      if (accTarget) accTarget.value = '0';
    }
    document.querySelectorAll('.mv').forEach((el, i) => {
      const slot = slots[i];
      if (!Array.isArray(slot) || !Array.isArray(slot[0]) || !Array.isArray(slot[1])) return;
      el.querySelectorAll('.pt').forEach((input, j) => {
        const value = slot[0][j];
        if (value === null) input.value = '';
        else if (Number.isSafeInteger(value) && value >= 0 && (!input.max || value <= +input.max)) input.value = value;
      });
      el.querySelectorAll('.slot-input').forEach((group, j) => {
        const value = version >= 2 ? slot[2]?.[j] : null;
        const current = group.querySelector('.cur');
        const lock = group.querySelector('.hard');
        current.value = STAT_IDS.includes(value) ? value : '';
        lock.disabled = current.value === '';
        setHardLock(lock, !lock.disabled && slot[3]?.[j] === true);
      });
      syncMoveRowState(el);
      el.dispatchEvent(new Event('change'));
    });
    const restoredObjective = settings.objective === 'defense' ? 'defense' : 'attack';
    $(`#objectiveSeg button[data-v="${restoredObjective}"]`).click();
    $(`#crSeg button[data-v="${cr}"]`).click();
    $(`#pieSeg button[data-v="${pie}"]`).click();
    updateBase();
    restoreLoadout(loadout);
    if (planMode === 'custom') scheduleCustomLivePreview();
    return true;
  } catch {
    $('#status').textContent = '配置链接无效，当前使用默认设置。';
    return false;
  }
}

async function copy(text, label, status = $('#status')) {
  const localized = SGM_I18N?.lang !== 'zh';
  // URLs and assembled localized plans must reach the clipboard verbatim.
  const shownLabel = localized ? SGM_I18N.translateText(label) : label;
  const copiedText = localized ? SGM_I18N.translateText('已复制。') : '已复制。';
  const manualText = localized ? SGM_I18N.translateText('请手动复制以下内容。') : '请手动复制以下内容。';
  try {
    if (!navigator.clipboard?.writeText) throw new Error();
    await navigator.clipboard.writeText(text);
    status.textContent = localized ? `${shownLabel}: ${copiedText}` : `${label}已复制。`;
  } catch {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('aria-label', shownLabel);
    field.style.cssText = 'position:fixed;left:12px;top:12px;width:20px;height:20px;opacity:0;';
    (status.closest('dialog[open]') || document.body).append(field);
    field.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch {}
    if (copied) {
      field.remove();
      status.textContent = localized ? `${shownLabel}: ${copiedText}` : `${label}已复制。`;
    } else {
      field.style.cssText = 'width:100%;min-height:7em;';
      status.replaceChildren(manualText, field);
      field.select();
    }
  }
}

/* --- 数字输入框：点进去自动全选，直接打字即覆盖 --- */
document.addEventListener('focusin', e => {
  const t = e.target;
  if (t.tagName === 'INPUT' && t.type === 'number') t._fresh = true;
});
document.addEventListener('mouseup', e => {
  const t = e.target;
  if (t.tagName === 'INPUT' && t.type === 'number' && t._fresh) {
    t._fresh = false;
    t.select();
  }
});
// Tab 键切过来时也全选（没有 mouseup 事件）
document.addEventListener('keydown', e => {
  if (e.key !== 'Tab') return;
  setTimeout(() => {
    const t = document.activeElement;
    if (t && t.tagName === 'INPUT' && t.type === 'number') { t._fresh = false; t.select(); }
  }, 0);
});

/* --- 数字框滚轮调值：鼠标停在框上，滚轮直接加减 --- */
document.addEventListener('wheel', e => {
  const t = e.target;
  if (!t || t.tagName !== 'INPUT' || t.type !== 'number' || t.disabled) return;

  e.preventDefault();                       // 停在框上滚动时不要连带滚页面

  const step = parseFloat(t.step) || 1;
  const min = t.min === '' ? -Infinity : parseFloat(t.min);
  const max = t.max === '' ? Infinity : parseFloat(t.max);
  const dir = e.deltaY < 0 ? 1 : -1;        // 上滚加、下滚减

  let v = (parseFloat(t.value) || 0) + dir * step;
  v = Math.min(max, Math.max(min, v));
  v = Math.round(v * 1e6) / 1e6;            // 消掉 0.1 反复加减的浮点误差

  if (String(v) === t.value) return;        // 已到上下限就不触发重算
  t.value = v;
  t.dispatchEvent(new Event('input', { bubbles: true }));
  t.dispatchEvent(new Event('change', { bubbles: true }));
}, { passive: false });

/* --- 主题 --- */
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
let themePreference;
try { themePreference = localStorage.getItem('sgm_theme'); } catch {}
function applyTheme() {
  const dark = themePreference === 'dark' ||
    (themePreference !== 'light' && systemTheme.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const themeBtn = $('#themeBtn');
  themeBtn.setAttribute('aria-pressed', dark);
  // The button is icon-only: the moon and sun marks swap through CSS, so only
  // the spoken label changes here.
  const themeLabel = SGM_I18N.translateText(dark ? '浅色模式' : '深色模式');
  themeBtn.setAttribute('aria-label', themeLabel);
  themeBtn.title = themeLabel;
}
$('#themeBtn').addEventListener('click', () => {
  themePreference = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme();
  try { localStorage.setItem('sgm_theme', themePreference); } catch {}
});
systemTheme.addEventListener('change', applyTheme);
applyTheme();

/* --- 快捷搜索 --- */
const CHAR_EN = {
  an: 'Annie', bb: 'Big Band', bd: 'Black Dahlia', be: 'Beowulf', ce: 'Cerebella', do: 'Double',
  el: 'Eliza', fi: 'Filia', fu: 'Fukua', ma: 'Marie', mf: 'Ms. Fortune', pa: 'Parasoul',
  pe: 'Peacock', pw: 'Painwheel', rf: 'Robo-Fortune', sq: 'Squigly', um: 'Umbrella', va: 'Valentine',
};
const normalizeSearch = text => text.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]+/gu, '');
// Build search data only when somebody searches and only for the active
// language. Reuse exact game names without normalizing all 311 every keystroke.
let variantSearchBase, variantSearchLocalized, variantSearchLang;
function indexedVariants() {
  const lang = SGM_I18N.lang;
  if (variantSearchLang === lang && variantSearchLocalized) return variantSearchLocalized;
  variantSearchBase ||= VARIANTS.map(v => {
    const names = [v.cn, v.en, v.chCN, CHAR_EN[v.ch] || ''];
    const words = names.flatMap(name => name.normalize('NFKC').split(/[\p{P}\s]+/u)).map(normalizeSearch);
    return { v, names: names.map(normalizeSearch), words };
  });
  const characters = new Map();
  variantSearchLocalized = variantSearchBase.map(({ v, names, words }) => {
    if (!characters.has(v.ch)) characters.set(v.ch, SGM_I18N.charName(v.ch));
    const local = [characters.get(v.ch), SGM_I18N.variantName(v)];
    return { v, names: [...names, ...local.map(normalizeSearch)],
      words: [...words, ...local.flatMap(name => name.split(/[\p{P}\s]+/u)).map(normalizeSearch)] };
  });
  variantSearchLang = lang;
  return variantSearchLocalized;
}
const varSearch = $('#varSearch');
const varHits = $('#varHits');
const varSearchClear = $('#varSearchClear');
const searchBox = varSearch.closest('.var-search');
const SEARCH_ELEMENT_ZH = { water: '水', wind: '风', fire: '火', light: '光', dark: '暗', neutral: '无' };
const SEARCH_TIER_ZH = ['铜', '银', '金', '钻'];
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

/* --- 攻略视图 --- */
const ICON_BASE = './data/icons/';
const REMOTE_ICON_BASE = 'https://raw.githubusercontent.com/Krazete/sgm/main/image/move/';
const ICON_BASE_KEY = 'sgm_icon_base_v2';
const MOVE_TYPES = { SM: '特招', BB1: '一级必杀', BB2: '二级必杀', BB3: '三级必杀', GUEST: '支援嘉宾' };
const SAMPLE_MOVES = {
  bd_death_pendulum: { ch: 'bd', cn: '死亡钟摆', en: 'Death Pendulum', type: 'SM', icon: 'blackdahlia_sm8_deathpendulum.png' },
  bd_empower: { ch: 'bd', cn: '大号弹药', en: 'Empower', type: 'BB1', icon: 'blackdahlia_bb3_empower.png' },
  bd_stage_hazard: { ch: 'bd', cn: '墙角油桶', en: 'Stage Hazard', type: 'BB1', icon: 'blackdahlia_bb2_stagehazard.png' },
  bd_medici_mousetrap: { ch: 'bd', cn: '梅迪希捕鼠器', en: 'Medici Mousetrap', type: 'SM', icon: 'blackdahlia_sm7_medicimousetrap.png' },
  bd_last_call: { ch: 'bd', cn: '最后招待', en: 'Last Call', type: 'BB3', icon: 'blackdahlia_bb6_lastcall.png' },
};
const SAMPLE_GUIDES = {
  movesetsByVariant: {
    unholy: [{
      scene: '裂隙防守样例', source: '内置样例',
      core: ['bd_death_pendulum', 'bd_empower', 'bd_stage_hazard'],
      flex: ['bd_medici_mousetrap', 'bd_last_call'],
      preset: { objective: 'defense', defTarget: 50, resTarget: 50 },
    }],
  },
};

let guides = SAMPLE_GUIDES;
let guideMoves = SAMPLE_MOVES;
let guideStatus = location.protocol === 'file:' ? 'sample' : 'idle';
let guideLoad;
let catalogCharacter = '';
let iconBase = ICON_BASE;

function textElement(tag, text, className) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  return el;
}

const mobileLayout = matchMedia('(max-width: 768px), (max-width: 950px) and (max-height: 540px) and (pointer: coarse)');
const NAV_DRAFT_KEY = 'sgm_nav_draft';
const PAUSED_DRAFT_KEY = 'sgm_paused_draft';

function readNavDraft(key) {
  try {
    const hash = sessionStorage.getItem(key);
    const raw = new URLSearchParams(hash?.slice(1)).get('cfg');
    const variant = mpVariantsById.get(JSON.parse(raw)?.[1]);
    if (variant) return { hash, raw, variant };
  } catch {}
  return null;
}

function showDraftShortcut() {
  const draft = readNavDraft(NAV_DRAFT_KEY) || readNavDraft(PAUSED_DRAFT_KEY);
  const button = $('#resumeDraft');
  button.hidden = !draft;
  if (draft) button.textContent = `${workflowLabel('resume')} · ${SGM_I18N.variantName(draft.variant)}`;
}

// Cross-page navigation keeps the unsaved configuration recoverable.
function saveNavDraft() {
  try {
    const pending = readNavDraft(NAV_DRAFT_KEY);
    const current = new URL(configLink()).hash;
    if (pending && pending.hash !== current) sessionStorage.setItem(PAUSED_DRAFT_KEY, pending.hash);
    sessionStorage.setItem(NAV_DRAFT_KEY, current);
  } catch {}
}

$('#resumeDraft').addEventListener('click', () => {
  const draft = readNavDraft(NAV_DRAFT_KEY) || readNavDraft(PAUSED_DRAFT_KEY);
  if (!draft) return;
  const current = new URL(configLink()).hash;
  invalidateResult();
  if (!restoreConfig(draft.raw)) return;
  // Swapping the two configurations makes it safe to try the previous build.
  try {
    sessionStorage.setItem(PAUSED_DRAFT_KEY, current);
    sessionStorage.removeItem(NAV_DRAFT_KEY);
  } catch {}
  const url = new URL(location.href);
  const hash = new URLSearchParams(url.hash.slice(1));
  if (hash.has('cfg')) {
    hash.delete('cfg');
    url.hash = hash;
  }
  if (url.searchParams.has('variant')) url.searchParams.set('variant', draft.variant.id);
  try { history.replaceState(history.state, '', url); } catch {}
  showDraftShortcut();
  if ($('#presetsSheet').open) $('#presetsSheet').close();
  showNamedStatus($('#presetStatus'), '已载入方案「{1}」。', SGM_I18N.variantName(draft.variant));
});

function updateVariantLabels() {
  for (const option of $('#charSel').options) option.textContent = SGM_I18N.charName(option.value);
  for (const option of $('#varSel').options) {
    const variant = VARIANTS.find(v => v.id === option.value);
    if (!variant) continue;
    const name = SGM_I18N.variantName(variant);
    const tier = SGM_I18N.tierName(variant.tier);
    option.textContent = SGM_I18N.lang === 'zh' ? `${name}（${tier}·${variant.en}）` : `${name} (${tier})`;
    if (mobileLayout.matches) option.label = name;
    else option.removeAttribute('label');
  }
}

// The two codex links follow the selected variant, exactly like the studio links.
function updateVariantCrossLinks() {
  if (!curVariant) return;
  const url = new URL('./gallery.html', location.href);
  url.searchParams.set('variant', curVariant.id);
  if (SGM_I18N.lang !== 'zh' || new URLSearchParams(location.search).has('lang')) {
    url.searchParams.set('lang', SGM_I18N.lang);
  }
  for (const id of ['openVariantGallery', 'mobileVariantGallery']) {
    const link = document.getElementById(id);
    if (link) link.href = url.href;
  }
}

function showView(tab, updateHistory = true) {
  const guide = tab.id === 'guideTab';
  const page = guide ? 'guide' : 'optimizer';
  const enteringCatalog = guide && document.body.dataset.page !== 'guide';
  if (updateHistory && location.protocol !== 'file:' && document.body.dataset.page !== page) {
    const url = new URL(location.href);
    if (guide) url.searchParams.set('view', 'moves');
    else url.searchParams.delete('view');
    history.pushState(null, '', url);
  }
  document.body.dataset.page = page;
  $('#siteNav').dataset.page = page;
  $('#optimizerView').hidden = guide;
  $('#guideView').hidden = !guide;
  if (guide) document.querySelectorAll('.optimizer-sheet[open]').forEach(sheet => sheet.close());
  placeCharacterPicker();
  for (const id of ['sharedCharacter', 'skipInputs', 'helpBtn', 'workspaceSubtitle', 'objectiveSeg']) {
    document.getElementById(id).hidden = guide;
  }
  $('#skipMoves').hidden = !guide;
  if (guide) {
    if (enteringCatalog) catalogCharacter = curVariant?.ch || '';
    if (guideStatus === 'idle') loadGuides();
    renderGuide();
  }
}

function showLocationView() {
  const url = new URL(location.href);
  const view = url.searchParams.get('view');
  const guide = view === 'moves' || view === 'guide';
  // Preserve saved links, the active locale, and an optimizer build in the hash.
  if (view === 'guide' && location.protocol !== 'file:') {
    url.searchParams.set('view', 'moves');
    history.replaceState(history.state, '', url);
  }
  // The Moves entry is no longer in the site nav; deep links still need a
  // stable landmark for showView, so fall back to a detached proxy element.
  const guideTab = $('#guideTab') || Object.assign(document.createElement('a'), { id: 'guideTab' });
  showView(guide ? guideTab : $('#optimizerTab'), false);
}

$('#siteNav').addEventListener('click', event => {
  const link = event.target.closest('a');
  if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (link.id === 'optimizerTab' || link.id === 'guideTab') {
    event.preventDefault();
    showView(link);
  } else {
    saveNavDraft();
  }
});
for (const id of ['openVariantGallery', 'mobileVariantGallery']) {
  document.getElementById(id)?.addEventListener('click', saveNavDraft);
}
window.addEventListener('popstate', showLocationView);

function syncSkipInputsTarget() {
  const skip = $('#skipInputs');
  if (!skip) return;
  // 最优配点不显示角色/招式选择器，跳转落到招式槽列表。
  const target = planMode !== 'custom' ? '#movesBox'
    : mobileLayout.matches ? '#openFighter' : '#charSel';
  skip.setAttribute('href', target);
}

function placeCharacterPicker() {
  const picker = $('#sharedCharacter');
  syncSkipInputsTarget();
  const mobile = mobileLayout.matches && document.body.dataset.page !== 'guide';
  if (mobile) $('#fighterSheetContent').prepend(picker);
  else $('#characterDock').after(picker);
  varSearch.setAttribute('role', mobile ? 'searchbox' : 'combobox');
  varSearch.setAttribute('aria-controls', mobile ? 'mpVariantGrid' : 'varHits');
  if (mobile) {
    varSearch.removeAttribute('aria-autocomplete');
    varSearch.removeAttribute('aria-expanded');
    varSearch.enterKeyHint = 'go';
  } else {
    varSearch.setAttribute('aria-autocomplete', 'list');
    varSearch.removeAttribute('enterkeyhint');
    syncSearchChrome();
  }
}

var syncMobileWorkspaceLayout = null;

function setupMobileWorkspace() {
  // Keep one set of form controls as the viewport switches between columns and sheets.
  const shortPortrait = matchMedia('(max-width:768px) and (max-height:650px) and (orientation:portrait)');
  const inlineCondSlot = $('#mobileInlineConditions');
  const mounts = [
    ['#objectiveSeg', '#mobileObjective'],
    ['#fighterPresets', '#presetsSheetContent'],
    ['#presetSave', '#planActions'],
    ['#copyLink', '#presetsSheetContent'],
    ['#modeSeg', '#settingsSheetContent', true],
    ['#conditionPanel', '#settingsSheetContent'],
    ['#moveOptions', '#settingsSheetContent'],
    ['#formulaNotes', '#settingsSheetContent'],
    ['#out', '#resultsSheetContent'],
    ['#resultActions', '#resultsSheetActions'],
  ].map(([selector, destination, shortOnly]) => {
    const node = $(selector);
    const anchor = document.createComment(node.id);
    node.before(anchor);
    return { node, anchor, slot: $(destination), shortOnly };
  });
  let lastMobile = null;
  let lastShort = null;
  let lastPlanMode = null;
  // The browser chrome (and the soft keyboard) can change the visual viewport
  // without firing a media query. Publish the real height once per change.
  const syncMobileViewport = () => {
    const root = document.documentElement;
    if (!mobileLayout.matches) {
      root.style.removeProperty('--app-vh');
      return;
    }
    const active = document.activeElement;
    // A focused field inside an open sheet owns the viewport; keep the page still.
    if (active && active.closest?.('dialog[open]') && active.matches?.('input, select, textarea')) return;
    const h = Math.round(window.visualViewport?.height || window.innerHeight);
    if (h > 0) root.style.setProperty('--app-vh', h + 'px');
    if (window.scrollY || root.scrollTop) window.scrollTo(0, 0);
  };
  const adapt = () => {
    const mobile = mobileLayout.matches;
    const short = mobile && shortPortrait.matches;
    const mode = planMode === 'custom' ? 'custom' : 'optimal';
    if (mobile === lastMobile && short === lastShort && mode === lastPlanMode) return;
    // 避免软键盘弹出引起高度瞬间变化时强行关闭正在输入的弹窗
    const activeTag = document.activeElement?.tagName;
    if (lastMobile !== null && mode === lastPlanMode
        && (activeTag === 'INPUT' || activeTag === 'SELECT' || activeTag === 'TEXTAREA')
        && document.querySelector('.optimizer-sheet[open]')) return;
    lastMobile = mobile;
    lastShort = short;
    lastPlanMode = mode;
    if (!mobile) document.querySelectorAll('.optimizer-sheet[open]').forEach(sheet => sheet.close());
    document.body.classList.toggle('mobile-screen', mobile);
    for (const { node, anchor, slot, shortOnly } of mounts) {
      if (node.id === 'conditionPanel') {
        if (!mobile) anchor.after(node);
        else if (mode !== 'custom' && inlineCondSlot) inlineCondSlot.append(node);
        else {
          const moveOpts = $('#moveOptions');
          if (moveOpts && moveOpts.parentElement === slot) moveOpts.before(node);
          else slot.prepend(node);
        }
      } else if (mobile && (!shortOnly || short)) {
        slot.append(node);
      } else {
        anchor.after(node);
      }
    }
    syncInlineTargetInputs();
    placeCharacterPicker();
    updateVariantLabels();
    syncUnifiedState();
    syncMobileViewport();
  };
  syncMobileWorkspaceLayout = adapt;
  mobileLayout.addEventListener('change', adapt);
  shortPortrait.addEventListener('change', adapt);
  for (const event of ['resize', 'orientationchange']) window.addEventListener(event, syncMobileViewport);
  window.visualViewport?.addEventListener('resize', syncMobileViewport);
  // bfcache restores skip load/change events, so re-apply the workspace layout.
  window.addEventListener('pageshow', () => {
    adapt();
    syncMobileViewport();
  });
  adapt();

  document.querySelectorAll('#optimizerView button[aria-haspopup="dialog"]:not(.move-edit):not(.mv-quick-points):not(.mv-skill-trigger)').forEach(button => {
    const sheet = document.getElementById(button.getAttribute('aria-controls'));
    button.addEventListener('click', () => {
      blurActiveField();
      document.querySelectorAll('dialog[open]').forEach(d => { if (d !== sheet) d.close(); });
      if (!sheet.open) {
        if (sheet.id === 'resultsSheet') $('#resultsSheetContent').scrollTop = 0;
        if (sheet === mpSheet) beginMobilePicker();
        else if (sheet.id === 'presetsSheet') {
          sheet.showModal();
          renderLoadoutWheel();
        }
        else sheet.showModal();
      }
    });
  });
  // 兼容 iOS Safari / 微信等不支持 closedby="any" 的手机浏览器：点击遮罩即可关闭弹窗，防止困死
  document.querySelectorAll('dialog').forEach(dlg => {
    dlg.addEventListener('click', event => {
      if (event.target === dlg) dlg.close();
    });
    dlg.addEventListener('close', () => {
      if (dlg.contains(document.activeElement)) document.activeElement.blur();
      // If a focused input deferred a breakpoint change, finish moving the
      // controls now; the media query won't fire again just because we closed.
      adapt();
    });
  });
  $('#mobileCustomExport').addEventListener('click', () => openExportDialog(true));
}

function setupIntroGuide() {
  const dialog = $('#introDialog');
  const trigger = $('#helpBtn');
  if (!dialog || !trigger || typeof dialog.showModal !== 'function') return;

  const seenKey = 'sgm_intro_seen_v1';
  const hasSeen = () => {
    try { return localStorage.getItem(seenKey) === '1'; } catch { return false; }
  };
  const markSeen = () => {
    try { localStorage.setItem(seenKey, '1'); } catch {}
  };

  const open = () => {
    blurActiveField();
    document.querySelectorAll('dialog[open]').forEach(other => {
      if (other !== dialog) other.close();
    });
    if (!dialog.open) dialog.showModal();
    markSeen();
  };

  trigger.addEventListener('click', open);
  dialog.addEventListener('close', () => trigger.focus({ preventScroll: true }));
  // Show once per browser. The ! button can reopen it at any time.
  // An explicit ?variant= arrival from「去配点」skips the guide entirely.
  window.setTimeout(() => {
    if (hasSeen() || requestedVariant || document.body.dataset.page === 'guide') return;
    if (dialog.open || document.querySelector('dialog[open]')) return;
    open();
  }, 320);
}

function validatedIconBase(raw) {
  const text = raw.trim();
  if (!text || /[?#\\\x00-\x1f\x7f]/.test(text) || text.startsWith('//')) throw new Error();
  if (/^https:\/\//i.test(text)) {
    const url = new URL(text);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error();
    if (!url.pathname.endsWith('/')) url.pathname += '/';
    return url.href;
  }
  if (text.includes(':')) throw new Error();
  const normalized = text.endsWith('/') ? text : `${text}/`;
  for (const segment of normalized.split('/')) {
    const decoded = decodeURIComponent(segment);
    if (decoded === '..' || /[/\\\x00-\x1f\x7f]/.test(decoded)) throw new Error();
  }
  const url = new URL(normalized, location.href);
  if (url.origin !== location.origin || url.protocol !== location.protocol) throw new Error();
  return url.href === new URL(ICON_BASE, location.href).href ? ICON_BASE : normalized;
}
function resolveIconUrl(file, base) {
  return new URL(file, new URL(base, location.href));
}
try {
  const legacyBase = localStorage.getItem('sgm_icon_base');
  const saved = localStorage.getItem(ICON_BASE_KEY) ?? (legacyBase === REMOTE_ICON_BASE ? null : legacyBase);
  if (saved) iconBase = validatedIconBase(saved);
} catch {}

$('#iconSettings').addEventListener('click', () => {
  $('#iconBaseInput').value = iconBase;
  $('#iconStatus').textContent = '';
  $('#iconDialog').showModal();
});
$('#resetIcons').addEventListener('click', () => {
  $('#iconBaseInput').value = ICON_BASE;
  $('#iconStatus').textContent = '';
});
$('#saveIcons').addEventListener('click', () => {
  try {
    iconBase = validatedIconBase($('#iconBaseInput').value);
  } catch {
    $('#iconStatus').textContent = '请输入有效的相对路径或 HTTPS 图标目录。';
    return;
  }
  try { localStorage.setItem(ICON_BASE_KEY, iconBase); } catch {}
  $('#iconDialog').close();
  if (curVariant) { renderMoveLoadouts(); renderGuide(); }
});
$('#testIcons').addEventListener('click', async () => {
  const status = $('#iconStatus');
  let url;
  const activeGroup = curVariant && (guideStatus === 'loaded' || guideStatus === 'sample') ? (() => {
    const s = ensureLoadout(curVariant);
    return s.groups[Math.max(0, Math.min(s.active ?? 0, s.groups.length - 1))];
  })() : null;
  const sample = activeGroup?.slots?.map(id => guideMoves[id]).find(move => move?.icon)?.icon ||
    'blackdahlia_sm8_deathpendulum.png';
  try {
    url = resolveIconUrl(sample, validatedIconBase($('#iconBaseInput').value));
  } catch {
    status.textContent = '请输入有效的相对路径或 HTTPS 图标目录。';
    return;
  }
  const button = $('#testIcons');
  button.disabled = true;
  status.textContent = '正在测试图标…';
  try {
    await new Promise((resolve, reject) => {
      const image = new Image();
      const timeout = setTimeout(() => {
        image.src = '';
        reject(new Error());
      }, 5000);
      image.referrerPolicy = 'no-referrer';
      image.onload = () => { clearTimeout(timeout); resolve(); };
      image.onerror = () => { clearTimeout(timeout); reject(new Error()); };
      image.src = url;
    });
    status.textContent = '测试图标加载成功。';
  } catch {
    status.textContent = '无法加载测试图标，页面会显示类别徽章。';
  } finally {
    button.disabled = false;
  }
});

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

/* --- Read-only move catalog. Browsing never changes the optimizer's active build. --- */
$('#moveCatalogCharacter').addEventListener('change', event => {
  catalogCharacter = event.target.value;
  renderGuide();
});

function renderGuide() {
  if ($('#guideView').hidden || !curVariant) return;
  const picker = $('#moveCatalogCharacter');
  const list = $('#moveCatalogList');
  const status = $('#guideStatus');
  const meta = $('#moveCatalogFighter');
  const loading = guideStatus === 'loading' || guideStatus === 'idle';
  status.textContent = loading ? SGM_I18N.translateText('正在加载招式列表…')
    : guideStatus === 'sample' ? SGM_I18N.translateText('完整攻略暂不可用，已加载内置样例。') : '';
  status.hidden = !status.textContent;
  list.setAttribute('aria-busy', String(loading));
  if (loading) {
    picker.disabled = true;
    meta.textContent = '';
    list.replaceChildren();
    return;
  }

  // The fallback may only include one fighter; never offer an empty catalog.
  const roster = new Set(Object.values(guideMoves).filter(m => m.ch && m.type !== 'GUEST').map(m => m.ch));
  const fighters = [...new Set(VARIANTS.map(v => v.ch))].filter(ch => roster.has(ch));
  if (!fighters.includes(catalogCharacter)) {
    catalogCharacter = fighters.includes(curVariant.ch) ? curVariant.ch : fighters[0];
  }
  picker.replaceChildren(...fighters.map(ch => {
    const option = new Option(SGM_I18N.charName(ch), ch);
    option.dataset.i18nSkip = '';
    return option;
  }));
  picker.disabled = fighters.length < 2;
  picker.value = catalogCharacter || '';
  const moves = characterMoves(catalogCharacter);
  const collator = new Intl.Collator(document.documentElement.lang);
  meta.textContent = new Intl.NumberFormat(document.documentElement.lang).format(moves.length);
  const groups = document.createDocumentFragment();
  for (const [type, title] of Object.entries(MOVE_TYPES)) {
    const entries = moves.filter(m => m.type === type)
      .map(move => ({ id: move.id, name: SGM_I18N.moveName(move) }))
      .sort((a, b) => collator.compare(a.name, b.name));
    if (!entries.length) continue;
    const group = document.createElement('section');
    group.className = 'move-catalog-group';
    group.append(textElement('h3', SGM_I18N.translateText(title), 'move-catalog-group-title'));
    const grid = document.createElement('ul');
    grid.className = 'move-catalog-grid';
    for (const { id, name } of entries) {
      const item = document.createElement('li');
      item.className = 'move-catalog-item';
      item.dataset.moveId = id;
      const icon = document.createElement('canvas');
      icon.setAttribute('aria-hidden', 'true');
      icon.className = 'move-catalog-icon';
      icon.width = icon.height = 64;
      item.append(icon, textElement('span', name, 'move-catalog-name'));
      grid.append(item);
      renderMoveBadgeCanvas(icon, id, false, 32);
    }
    group.append(grid);
    groups.append(group);
  }
  list.replaceChildren(groups);
}

function loadGuides() {
  if (guideStatus === 'idle') guideLoad = fetchGuides();
  return guideLoad;
}

async function fetchJsonFile(path) {
  const response = await fetch(path, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function fetchGuides() {
  guideStatus = 'loading';
  try {
    const [data, moves] = await Promise.all([
      fetchJsonFile('./data/guides-core.json'),
      fetchJsonFile('./data/moves.json'),
    ]);
    const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);
    if (data?.meta?.version !== 2 || !isRecord(data.movesetsByVariant) || !isRecord(moves)) {
      throw new Error('攻略数据格式不完整');
    }
    guides = { movesetsByVariant: data.movesetsByVariant };
    guideMoves = moves;
    SGM_I18N?.registerMoves(moves);
    guideStatus = 'loaded';
  } catch {
    guideStatus = 'sample';
  }
  applyPendingLoadout();
  renderMoveLoadouts();
  syncPlanMoveLabels();
  renderGuide();
}

/* --- 初始化 --- */
const lastVariantId = (() => {
  try { return sessionStorage.getItem('sgm_last_variant'); } catch { return null; }
})();
const requestedVariant = mpVariantsById.get(new URLSearchParams(location.search).get('variant'));
const requestedCustomPlan = new URLSearchParams(location.search).get('mode') === 'custom';
const initialVariant = requestedVariant || mpVariantsById.get(lastVariantId) || mpVariantsById.get('unholy') || VARIANTS[0];
buildChars();
$('#charSel').value = initialVariant.ch;
buildVars(initialVariant.ch, initialVariant.id);
buildMoves();
setupMobileWorkspace();
renderMoveLoadouts();
window.preloadSkillFrames?.();
if (guideStatus === 'idle') loadGuides();
setupIntroGuide();
showLocationView();
SGM_I18N?.registerMoves(SAMPLE_MOVES);
$('#charSel').addEventListener('change', e => buildVars(e.target.value));
$('#varSel').addEventListener('change', onVariantChange);
$('#tree').addEventListener('change', updateBase);
$('#noCrit').addEventListener('change', () => {
  updateBase();
  syncNoCritDefaults(true);
});
$('#calcBtn').addEventListener('click', run);
$('#precision').addEventListener('change', syncAttackEffects);
$('#deadeye').addEventListener('change', syncAttackEffects);
$('#cancelCalc').addEventListener('click', () => {
  stopRun?.();
  $('#status').textContent = '已取消计算。';
});
$('#copyLink').addEventListener('click', () => {
  const status = $('#presetsSheet').open ? $('#presetStatus') : $('#status');
  try {
    collect();
    copy(configLink(), '配置链接', status);
  } catch (error) {
    status.textContent = error.message;
    focusSetting(error.field);
  }
});
$('#copyPlan').addEventListener('click', () => {
  if (lastPlan && !$('#out').classList.contains('stale')) copy(lastPlan(), '配装文本', $('#planStatus'));
});

/* --- 导出 PNG 卡片 --- */
let exportSelection;
let exportAction = null;

async function ensureGuidesReady() {
  if (guideStatus === 'idle') await loadGuides();
  else if (guideStatus === 'loading' && guideLoad) await guideLoad;
}

/* The full card renderer is intentionally not in the first-paint bundle.
   The lightweight badge renderer (src/skill-badge.js) handles the move rows;
   this loader is only used when the export dialog needs the full canvas card. */
const APP_ASSET_QUERY = (() => {
  try { return new URL(document.currentScript?.src || location.href).search; } catch { return ''; }
})();
let cardModulePromise = null;
function loadCardModule() {
  if (typeof window.renderBuildCard === 'function') return Promise.resolve();
  if (cardModulePromise) return cardModulePromise;
  cardModulePromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = './src/card.js' + APP_ASSET_QUERY;
    script.async = true;
    script.onload = () => {
      if (typeof window.renderBuildCard === 'function') resolve();
      else {
        cardModulePromise = null;
        reject(new Error('导出组件加载不完整'));
      }
    };
    script.onerror = () => {
      cardModulePromise = null;
      reject(new Error('导出组件加载失败'));
    };
    document.head.append(script);
  });
  return cardModulePromise;
}

function selectedExportLoadout() {
  return $('#exportFillRecommended').checked ? exportSelection.recommended : exportSelection.current;
}

function updateExportSummary() {
  const loadout = selectedExportLoadout();
  const groupBox = $('#exportGroups');
  const overLimit = loadout.bb3 > loadout.bb3Limit;
  groupBox.dataset.invalid = overLimit;
  groupBox.title = overLimit ? 'BB3 超出上限' : '';
  const name = textElement('strong', exportSelection.name);
  name.dataset.i18nSkip = '';
  groupBox.replaceChildren(name);
}

function buildCustomChart() {
  if (!curVariant) throw new Error('请先选择角色与变体。');
  const precision = $('#precision').checked;
  const deadeye = $('#deadeye').checked;
  validateBattleInputs(precision, deadeye);
  const tree = $('#tree').checked;
  const noCritTree = $('#noCrit').checked;
  const atkMul = tree ? (noCritTree ? 1.34 : 1.5) : 1;
  const baseAtk = Math.ceil(curVariant.atk * atkMul * 12.8);
  const baseHp = Math.ceil(curVariant.hp * (tree ? 1.5 : 1) * 12.8);
  const defense = objective === 'defense';
  const plan = [];
  let guest = null;
  const moveEls = [...document.querySelectorAll('.mv')];
  for (let i = 0; i < moveEls.length; i++) {
    const def = MOVE_DEFS[i];
    const el = moveEls[i];
    if (def.guest && !$('#guestOn').checked) continue;
    const points = [...el.querySelectorAll('.pt')];
    const pts = points.map(input => +input.value);
    const cur = statValues(el, '.cur');
    if (points.some(input => !input.validity.valid) || pts.some(v => !Number.isSafeInteger(v) || v < 0)) {
      throw new Error(formatUI('{1}的点数须为非负整数。', formatUI(def.label)));
    }
    if (def.guest && pts.reduce((a, b) => a + b, 0) > 19) {
      throw new Error('支援嘉宾的点数合计最多 19 点。');
    }
    const chosen = cur.filter(x => x != null);
    if (new Set(chosen).size !== chosen.length) {
      throw new Error(formatUI('{1}的词条有重复，请检查。', formatUI(def.label)));
    }
    const arr = [];
    for (let j = 0; j < cur.length; j++) {
      if (cur[j] != null) arr.push([cur[j], pts[j]]);
    }
    if (def.guest) guest = { arr };
    else plan.push(arr);
  }
  const gear = Array(STAT_IDS.length).fill(0);
  for (const arr of plan) {
    for (const [stat, pts] of arr) gear[stat] += solverEngine.linePercent(stat, pts, false);
  }
  if (guest) {
    for (const [stat, pts] of guest.arr) gear[stat] += solverEngine.linePercent(stat, pts, true);
  }
  const deathMark = false;
  const enemyDef = 50;
  const ebTarget = Math.min(50, Math.max(0, +$('#ebTarget').value || 0));
  const useEB = ebTarget > 0;
  const combatAtk = 0;
  const enrage = 0;
  const enemyPierce = 50;
  const enemyCR = 100;
  const enemyCD = 110;
  const resTarget = Math.max(0, +$('#resTarget').value || 0);
  const accTarget = Math.max(0, +$('#accTarget').value || 0);
  const defReqPierce = Math.max(0, +$('#defReqPierce').value || 0);
  const defReqMeter = Math.max(0, +$('#defReqMeter').value || 0);
  const defReqAtk = Math.max(0, +$('#defReqAtk').value || 0);
  const reqHp = Math.max(0, +$('#reqHp').value || 0);
  const reqMeter = Math.max(0, +$('#reqMeter').value || 0);
  const crTarget = crMode === 'full' ? 100 : crMode === 'none' ? 0 : (+$('#crCust').value || 0);
  const pierceTarget = pieMode === 'full' ? 50 : pieMode === 'none' ? 0 : (+$('#pieCust').value || 0);

  const baseDef = tree ? 15 : 0;
  const defRaw = baseDef + gear[GUARD.DEF];
  const defPct = Math.min(50, defRaw);
  const hpPct = gear[GUARD.HP];
  const critResPct = gear[GUARD.CR_RES];
  const resRaw = gear[GUARD.RES];
  const resPct = Math.min(50, resRaw);
  const accRaw = gear[GUARD.ACC];
  const accPct = Math.min(50, accRaw);
  const effectiveDef = defPct * (1 - Math.min(100, Math.max(0, enemyPierce)) / 100);
  const effectiveCRDef = Math.max(0, enemyCR - critResPct);
  const finalHp = baseHp * (1 + hpPct / 100);
  const ehp = finalHp / ((1 - effectiveDef / 100) * (1 + (effectiveCRDef / 100) * (enemyCD / 100)));

  const movesMeta = MOVE_DEFS.filter(d => !d.guest || $('#guestOn').checked).map(d => ({ label: d.label, guest: !!d.guest }));
  const r = defense
    ? { plan, guest, feasible: true, baseDef, finalHp, ehp, defRaw, defPct, hpPct, critResPct, resRaw, resPct, accRaw, accPct, effectiveDef, effectiveCR: effectiveCRDef,
        pierceRaw: gear[1], piercePct: Math.min(50, gear[1]), meterPct: gear[6], atkPct: gear[0] }
    : { plan, guest, feasible: true,
        ...solverEngine.evaluateAttack(gear, { tree, noCritTree, baseAtk, precision, deadeye, deathMark, enemyDef, useEB, ebTarget, combatAtk, enrage }),
        cooldownPct: solverEngine.cooldownBase(tree) + gear[5],
        tagCooldownPct: solverEngine.tagCooldownBase(tree) + gear[13],
        meterPct: gear[6], accuracyPct: gear[7], hpPct: gear[GUARD.HP] };
  const c = {
    objective, tree, noCritTree, baseAtk, baseHp, mode: 'custom', variant: curVariant.cn,
    moves: movesMeta, enemyDef, crTarget, pierceTarget, precision, deadeye, deathMark,
    enemyPierce, enemyCR, enemyCD, defTarget: defense ? 50 : 0,
    critResTarget: defense && !$('#noCritRes').checked ? ($('#critResTarget') ? Math.min(100, Math.max(0, +$('#critResTarget').value || 0)) : 100) : 0,
    resTarget, useAccuracy: accTarget > 0, accTarget,
    reqPierce: defReqPierce, reqAtk: defReqAtk,
    reqMeter: defense ? defReqMeter : reqMeter,
    reqHp: defense ? 0 : reqHp,
    noCritRes: $('#noCritRes').checked,
    useEB, ebTarget, combatAtk, enrage, crStrict: strictCritTarget(crTarget), allowOverflow: $('#allowOverflow').checked,
  };
  return { custom: true, variant: curVariant, r, c };
}

function applyExportLoadoutGroup(chart, previewIndex) {
  const state = ensureLoadout(chart.variant);
  const active = Math.max(0, Math.min(state.active ?? 0, state.groups.length - 1));
  const index = state.groups[previewIndex] ? previewIndex : active;
  const group = state.groups[index];
  exportSelection = {
    chart, index,
    name: group ? loadoutName(group, index) : formatUI('当前搭配'),
    current: cardModel.exportLoadout(chart.variant, group, guideMoves, guides.movesetsByVariant),
    recommended: cardModel.exportLoadout(chart.variant, group, guideMoves, guides.movesetsByVariant, true),
  };
  const tabs = $('#exportGroupTabs');
  if (tabs) {
    tabs.classList.toggle('hidden', state.groups.length <= 1);
    tabs.replaceChildren(...state.groups.map((item, i) => {
      const button = textElement('button', loadoutName(item, i));
      button.dataset.i18nSkip = '';
      button.type = 'button';
      button.setAttribute('aria-pressed', String(i === index));
      button.addEventListener('click', () => {
        if (exportAction || index === i) return;
        applyExportLoadoutGroup(chart, i);
        scheduleExportPreview(40);
      });
      return button;
    }));
  }
  $('#applyExportLoadout').hidden = index === active;
  $('#exportFillOption').hidden = exportSelection.recommended.filled === 0;
  updateExportSummary();
  updateExportHint();
  const preload = () => {
    if (typeof window.preloadBuildCardAssets === 'function') {
      window.preloadBuildCardAssets({
        variant: chart.variant,
        loadout: selectedExportLoadout(),
        movesById: guideMoves,
      });
    }
  };
  if (typeof window.preloadBuildCardAssets === 'function') preload();
  else loadCardModule().then(preload).catch(() => {});
}

$('#applyExportLoadout').addEventListener('click', () => {
  if (exportAction || !exportSelection) return;
  const { chart, index } = exportSelection;
  const state = ensureLoadout(chart.variant);
  if (!state.groups[index]) return;
  const previous = state.active;
  state.active = index;
  if (!saveLoadouts()) {
    state.active = previous;
    $('#exportHint').textContent = SGM_I18N.t('技能搭配保存失败。', 'Could not save the loadout.');
    return;
  }
  renderMoveLoadouts();
  syncPlanMoveLabels();
  $('#applyExportLoadout').hidden = true;
});

async function openExportDialog(useCustom = false) {
  const dialog = $('#exportDialog');
  if (stopRun || dialog.open || exportAction) return;
  const results = $('#resultsSheet');
  const fromResults = results.open;
  let chart;
  if (useCustom || planMode === 'custom') {
    if (mobileLayout.matches) $('#status').textContent = '';
    try {
      chart = buildCustomChart();
      if ($('#customStatus')) $('#customStatus').textContent = '';
    } catch (error) {
      if ($('#customStatus')) { $('#customStatus').style.color = 'var(--warn)'; $('#customStatus').textContent = error.message; }
      if (!$('#customStatus') || mobileLayout.matches) $('#status').textContent = error.message;
      focusSetting(error.field);
      return;
    }
  } else {
    chart = lastChart;
    if (!chart || $('#out').classList.contains('stale')) return;
  }
  await ensureGuidesReady();
  if ((!chart.custom && lastChart !== chart) || stopRun || dialog.open || exportAction) return;
  if (fromResults && !results.open) return;

  $('#exportFillRecommended').checked = false;
  applyExportLoadoutGroup(chart);
  syncExportFrameButtons(chart.variant);
  const preview = $('#exportPreviewCanvas');
  preview.getContext('2d').clearRect(0, 0, preview.width, preview.height);
  $('#exportPreviewNote').textContent = '预览生成中…';
  // 先关闭其他已打开的底部抽屉，避免手机端双层 showModal() 叠层导致页面触摸锁死
  blurActiveField();
  if (fromResults) {
    const scroll = $('#resultsSheetContent').scrollTop;
    dialog.returnValue = '';
    dialog.addEventListener('close', () => {
      if (dialog.returnValue === 'exported' || exportAction || !mobileLayout.matches ||
          $('#optimizerView').hidden || $('#exportPng').disabled || document.querySelector('dialog[open]')) return;
      results.showModal();
      $('#resultsSheetContent').scrollTop = scroll;
      $('#exportPng').focus({ preventScroll: true });
    }, { once: true });
  }
  document.querySelectorAll('dialog[open]').forEach(sheet => { if (sheet !== dialog) sheet.close(); });
  dialog.showModal();
  scheduleExportPreview(0);
}

const QUALITY_STORAGE_KEY = 'sgm_export_quality';
const QUALITY_META = {
  light: {
    label: '轻量 JPG',
    suffix: 'Light',
    enLabel: 'Light JPG',
    format: 'JPG',
    mime: 'image/jpeg',
    maxBytes: 1_500_000,
    desc: '960×1280 · JPG，最大 1.5 MB。',
  },
  fhd: {
    label: 'FHD 2K',
    suffix: 'FHD',
    enLabel: 'FHD 2K',
    format: 'PNG',
    mime: 'image/png',
    maxBytes: 8_000_000,
    desc: '1440×1920 · PNG 超过 8 MB 自动缩小。',
  },
  qhd: {
    label: 'QHD 4K',
    suffix: 'QHD',
    enLabel: 'QHD 4K',
    format: 'PNG',
    mime: 'image/png',
    maxBytes: Infinity,
    desc: '2880×3840 · PNG，4K 完整分辨率。',
  },
  uhd: {
    label: 'UHD 8K',
    suffix: 'UHD',
    enLabel: 'UHD 8K',
    format: 'PNG',
    mime: 'image/png',
    maxBytes: Infinity,
    desc: '5760×7680 · PNG 可能超过 100 MB，手机优先选轻量 JPG 或 2K。',
  },
};
// 剪贴板固定走 HD 720P JPG，与下载画质选择互不影响。
const COPY_META = {
  mime: 'image/jpeg',
  maxBytes: 1_500_000,
};
let exportQuality = 'fhd';
try {
  const saved = localStorage.getItem(QUALITY_STORAGE_KEY);
  const migrated = { sd: 'fhd', hd: 'fhd' }[saved] || saved;
  if (Object.prototype.hasOwnProperty.call(QUALITY_META, migrated)) exportQuality = migrated;
} catch {}

const frameButtons = [...document.querySelectorAll('#exportFrameSeg button')];
// Remember each rarity's choice without changing the defaults for the others.
const exportFramesByTier = new Map();
function selectedExportFrame(variant) {
  return exportFramesByTier.get(variant?.tier) ?? (variant?.tier === 3 ? 'prism' : 'gold');
}
function syncExportFrameButtons(variant) {
  const frame = selectedExportFrame(variant);
  for (const button of frameButtons) {
    const selected = button.dataset.frame === frame;
    button.classList.toggle('on', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
}
for (const button of frameButtons) {
  button.addEventListener('click', () => {
    const variant = exportSelection?.chart?.variant;
    const frame = button.dataset.frame;
    if (exportAction || !variant || selectedExportFrame(variant) === frame) return;
    exportFramesByTier.set(variant.tier, frame);
    syncExportFrameButtons(variant);
    scheduleExportPreview(0);
  });
}

const qualityButtons = [...document.querySelectorAll('#exportQualitySeg button')];
function updateExportControls() {
  const busy = exportAction !== null;
  const { format } = QUALITY_META[exportQuality];
  $('#exportGo').disabled = busy;
  $('#exportGo').textContent = exportAction === 'download' ? '生成中…' : formatUI('生成 {1}', format);
  $('#exportCopy').disabled = busy;
  $('#exportCopy').textContent = exportAction === 'copy' ? '复制中…' : '复制 JPG';
  $('#exportFillRecommended').disabled = busy;
  $('#dialogWatermark').disabled = busy;
  $('#applyExportLoadout').disabled = busy;
  for (const button of $('#exportGroupTabs').querySelectorAll('button')) button.disabled = busy;
  for (const button of qualityButtons) button.disabled = busy;
  for (const button of frameButtons) button.disabled = busy;
}

function setExportQuality(quality) {
  if (exportAction || !Object.prototype.hasOwnProperty.call(QUALITY_META, quality)) return;
  exportQuality = quality;
  for (const button of qualityButtons) {
    const selected = button.dataset.q === exportQuality;
    button.classList.toggle('on', selected);
    button.setAttribute('aria-pressed', selected);
  }
  $('#exportQualityDesc').textContent = QUALITY_META[quality].desc;
  updateExportControls();
  updateExportHint();
  try { localStorage.setItem(QUALITY_STORAGE_KEY, quality); } catch {}
}

function updateExportHint() {
  const variant = exportSelection?.chart?.variant;
  if (!variant) return;
  const meta = QUALITY_META[exportQuality];
  const fighter = SGM_I18N.charName(variant.ch);
  const name = SGM_I18N.variantName(variant);
  const label = SGM_I18N.lang === 'en' ? meta.enLabel
    : SGM_I18N.lang !== 'zh' ? SGM_I18N.translateText(meta.label) : meta.label;
  const output = label.endsWith(meta.format) ? label : `${label} ${meta.format}`;
  $('#exportHint').textContent = `${fighter} · ${name} · ${output}`;
}

for (const button of qualityButtons) {
  button.addEventListener('click', () => setExportQuality(button.dataset.q));
}
setExportQuality(exportQuality);

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function renderExportImage(options, encoding) {
  // Paint the progress state first. Clipboard writes can start immediately with this promise.
  await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
  await loadCardModule();
  const canvas = await renderBuildCard({ ...options, transparent: encoding.mime === 'image/png' });
  try {
    return await encodeBuildCard(canvas, encoding);
  } finally {
    canvas.width = canvas.height = 0;
  }
}

async function renderDownload(options) {
  await loadCardModule();
  const fallback = ['uhd', 'qhd', 'fhd'];
  const start = fallback.indexOf(options.quality);
  const qualities = start === -1 ? [options.quality] : fallback.slice(start);
  for (const quality of qualities) {
    try {
      const { mime, maxBytes } = QUALITY_META[quality];
      const blob = await renderExportImage({ ...options, quality }, { mime, maxBytes });
      return { blob, quality };
    } catch (error) {
      if (quality === qualities.at(-1)) throw error;
      $('#exportHint').textContent = SGM_I18N.t('当前画质生成失败，正在尝试较低分辨率。', 'Trying a lower resolution.');
    }
  }
}

async function exportChart(action) {
  const selection = exportSelection;
  const chart = selection?.chart;
  if (exportAction) return;
  if (!chart || (!chart.custom && chart !== lastChart)) {
    $('#exportHint').textContent = '结果已更新，请重新打开导出。';
    return;
  }
  const copyImage = action === 'copy';
  if (copyImage && (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined')) {
    $('#exportHint').textContent = '当前浏览器不支持复制图片，请直接保存。';
    return;
  }
  const quality = copyImage ? 'copy' : exportQuality;
  const options = {
    variant: chart.variant,
    panel: cardModel.panelStats(chart.r, chart.c),
    allocation: cardModel.skillAllocation(chart.r, STAT_NAME),
    loadout: selectedExportLoadout(),
    movesById: guideMoves,
    watermark: readCustomWatermark(),
    frameStyle: selectedExportFrame(chart.variant),
    quality,
  };
  exportAction = action;
  clearTimeout(previewTimer);
  previewSeq++;
  updateExportControls();
  updateExportHint();
  const start = performance.now();
  const image = copyImage ? renderExportImage(options, COPY_META) : null;
  try {
    let blob, message;
    if (copyImage) {
      // Start the write inside the click handler so Safari retains user activation.
      const writeImage = async (mimeType, promise) => {
        await Promise.all([navigator.clipboard.write([new ClipboardItem({ [mimeType]: promise })]), promise]);
      };
      try {
        await writeImage(COPY_META.mime, image);
        blob = await image;
        message = formatUI('已复制 JPG 配装卡到剪贴板');
      } catch {
        // Chromium 系浏览器只接受 PNG 剪贴板：退回同一张 720P 图的 PNG 编码。
        image.catch(() => {});
        const pngImage = renderExportImage(options, { mime: 'image/png', maxBytes: Infinity });
        pngImage.catch(() => {});
        await writeImage('image/png', pngImage);
        blob = await pngImage;
        message = formatUI('已复制 720P 配装卡到剪贴板（浏览器限制，使用 PNG）');
      }
    } else {
      const output = await renderDownload(options);
      blob = output.blob;
      const meta = QUALITY_META[output.quality];
      const variantName = SGM_I18N.variantName(chart.variant);
      const tag = SGM_I18N.lang === 'en' ? meta.enLabel
        : SGM_I18N.lang !== 'zh' ? SGM_I18N.translateText(meta.suffix) : meta.suffix;
      const date = new Date().toISOString().slice(0, 10);
      const name = `SGM_${variantName}_${tag}_${date}.${meta.format.toLowerCase()}`;
      downloadBlob(blob, name);
      message = output.quality === quality ? formatUI('已导出 {1}', name)
        : formatUI('原画质生成失败，已改用 {1} 导出 {2}', SGM_I18N.translateText(meta.label), name);
    }
    const size = (blob.size / 1_000_000).toFixed(2);
    const elapsed = ((performance.now() - start) / 1000).toFixed(2);
    const status = chart.custom ? $(mobileLayout.matches ? '#status' : '#customStatus') : $('#planStatus');
    if (status) {
      if (status.id === 'customStatus') status.style.color = 'var(--ok)';
      status.textContent = `${message}（${size} MB · ${elapsed}s）`;
    }
    $('#exportDialog').close('exported');
  } catch (error) {
    // If the clipboard rejected synchronously, still consume the encoder's result.
    await image?.catch(() => {});
    $('#exportHint').textContent = copyImage
      ? formatUI('复制失败（可直接保存图片）：{1}', SGM_I18N.translateText(error.message))
      : formatUI('导出失败：{1}', SGM_I18N.translateText(error.message));
  } finally {
    exportAction = null;
    updateExportControls();
    if ($('#exportDialog').open) scheduleExportPreview();
  }
}

$('#exportPng').addEventListener('click', () => openExportDialog());
for (const eventName of ['pointerenter', 'focus']) {
  $('#exportPng').addEventListener(eventName, () => loadCardModule().catch(() => {}), { once: true });
}
$('#exportFillRecommended').addEventListener('change', () => {
  updateExportSummary();
  if ($('#exportDialog').open) scheduleExportPreview(40);
});

const WATERMARK_STORAGE_KEY = 'sgm_export_watermark';
function syncWatermarks(val, source) {
  const clean = Array.from(String(val || '').replace(/[\r\n\t]+/g, ' ')).slice(0, 28).join('');
  for (const sel of ['#exportWatermark', '#customWatermark', '#dialogWatermark']) {
    const el = $(sel);
    if (el && el !== source) el.value = clean;
  }
  return clean;
}
function readCustomWatermark() {
  const raw = (planMode === 'custom' ? $('#customWatermark')?.value : $('#exportWatermark')?.value)
    || $('#exportWatermark')?.value || $('#customWatermark')?.value || '';
  return Array.from(raw.replace(/[\r\n\t]+/g, ' ').trim()).slice(0, 28).join('');
}
try {
  const savedWm = localStorage.getItem(WATERMARK_STORAGE_KEY);
  if (savedWm) syncWatermarks(savedWm, null);
} catch {}
for (const sel of ['#exportWatermark', '#customWatermark', '#dialogWatermark']) {
  $(sel)?.addEventListener('input', event => {
    const clean = syncWatermarks(event.target.value, event.target);
    if (event.target.value !== clean) event.target.value = clean;
    try { localStorage.setItem(WATERMARK_STORAGE_KEY, clean.trim()); } catch {}
    if (sel === '#dialogWatermark' && $('#exportDialog')?.open) scheduleExportPreview();
  });
}
$('#customExportBtn')?.addEventListener('click', () => openExportDialog(true));
$('#customClearBtn')?.addEventListener('click', () => {
  document.querySelectorAll('#movesBox .cur').forEach(sel => {
    sel.value = '';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  document.querySelectorAll('#movesBox .mv').forEach(syncMoveRowState);
  if ($('#customStatus')) $('#customStatus').textContent = '已清空所有自定义词条。';
});
$('#exportGo').addEventListener('click', () => exportChart('download'));
$('#exportCopy').addEventListener('click', () => exportChart('copy'));

$('#ladder').addEventListener('click', event => {
  const tier = event.target.closest('button[data-cost]');
  if (tier && lastRetake && !$('#out').classList.contains('stale')) {
    const cost = +tier.dataset.cost;
    renderRetake(cost);
    $('#ladder button[aria-pressed=true]')?.focus({preventScroll:true});
  }
});
$('#retakeTolerance').addEventListener('input', () => {
  if (lastRetake && !$('#out').classList.contains('stale')) renderRetake();
});
$('#adoptPlan').addEventListener('click', adoptRetake);
function onSolverInput(event) {
  const input = event.target;
  if (input.classList.contains('mv-pick')) return;
  if (input.id === 'costMetric') syncUnifiedState();
  if (input.id === 'retakeTolerance') return;
  if (!input.matches('select,input[type=number],input[type=checkbox]') ||
      !input.closest('#fighterStats,#movesBox,#conditionPanel,#moveOptions,#retakeOptions')) return;
  if (planMode === 'custom') {
    scheduleCustomLivePreview();
    return;
  }
  invalidateResult();
}
document.addEventListener('input', onSolverInput);
document.addEventListener('change', onSolverInput);

// Shared configurations take precedence over gallery links, then the
// one-shot navigation draft. Consume a draft only after it was restored.
function applyHash() {
  const restored = restoreConfig();
  if (restored || /(?:^|#|-)auto(?:-|$)/.test(location.hash)) {
    invalidateResult();
    if (planMode === 'custom') scheduleCustomLivePreview();
    else run();
  }
  return restored;
}
window.addEventListener('hashchange', applyHash);
const navDraft = !requestedVariant && !requestedCustomPlan && readNavDraft(NAV_DRAFT_KEY);
const sharedConfig = new URLSearchParams(location.hash.slice(1)).get('cfg');
if (!sharedConfig || !applyHash()) {
  if (navDraft && restoreConfig(navDraft.raw)) {
    try { sessionStorage.removeItem(NAV_DRAFT_KEY); } catch {}
  } else {
    // A saved URL can intentionally contain blank or zero points.
    $('#movesBox').querySelectorAll('.mv').forEach((row, i) => {
      row.querySelectorAll('.pt').forEach((input, j) => { input.value = MOVE_DEFS[i].d[j]; });
      syncMoveRowState(row);
    });
  }
  if (requestedCustomPlan) {
    if (planMode !== 'custom') selectPlanMode('custom');
    scheduleCustomLivePreview();
  }
  if (!sharedConfig && /(?:^|#|-)auto(?:-|$)/.test(location.hash)) applyHash();
}
showDraftShortcut();
function clearPointInputs() {
  if (planMode === 'custom') return;
  for (const input of document.querySelectorAll('#movesBox .pt')) input.value = '';
  $('#movesBox').querySelectorAll('.mv').forEach(syncMoveRowState);
  invalidateResult();
}
function resetDefaultPointsAndAffixes() {
  $('#movesBox').querySelectorAll('.mv').forEach((row, i) => {
    row.querySelectorAll('.pt').forEach((input, j) => { input.value = MOVE_DEFS[i].d[j]; });
    row.querySelectorAll('.cur').forEach(sel => { sel.value = ''; sel.dataset.prevStat = ''; });
    row.querySelectorAll('.hard').forEach(btn => { setHardLock(btn, false); btn.disabled = true; });
    syncMoveRowState(row);
  });
  if (planMode === 'custom') scheduleCustomLivePreview();
  else invalidateResult();
}
function clearAllPointsAndAffixes() {
  $('#movesBox').querySelectorAll('.mv').forEach(row => {
    row.querySelectorAll('.pt').forEach(input => { input.value = ''; });
    row.querySelectorAll('.cur').forEach(sel => { sel.value = ''; sel.dataset.prevStat = ''; });
    row.querySelectorAll('.hard').forEach(btn => { setHardLock(btn, false); btn.disabled = true; });
    syncMoveRowState(row);
  });
  if (planMode === 'custom') scheduleCustomLivePreview();
  else invalidateResult();
}
document.querySelectorAll('[data-clear-points]').forEach(button => {
  if (button.id !== 'mobileClearPointInputs') button.addEventListener('click', clearPointInputs);
});

/* --- 移动端「默认 / 清空」再次点击确认横幅 & 自定义方案命名弹窗 --- */
let mobileArmedAction = null;
let mobileArmedTimer = null;
function disarmMobileAction() {
  mobileArmedAction = null;
  clearTimeout(mobileArmedTimer);
  mobileArmedTimer = null;
  $('#mobileResetDefault')?.classList.remove('is-armed');
  $('#mobileClearPointInputs')?.classList.remove('is-armed');
  const banner = $('#mobileActionBanner');
  if (banner) banner.hidden = true;
}
function armMobileAction(kind) {
  if (mobileArmedAction === kind) {
    disarmMobileAction();
    if (kind === 'default') resetDefaultPointsAndAffixes();
    else clearAllPointsAndAffixes();
    return;
  }
  disarmMobileAction();
  mobileArmedAction = kind;
  const isCustom = planMode === 'custom';
  const btn = kind === 'default' ? $('#mobileResetDefault') : $('#mobileClearPointInputs');
  btn?.classList.add('is-armed');
  const banner = $('#mobileActionBanner');
  if (banner) {
    $('#mabTitle').textContent = SGM_I18N.translateText('再次点击以确认');
    $('#mabDesc').textContent = SGM_I18N.translateText(
      kind === 'default' ? '将恢复平均点数并清空词条' : '将清空全部点数与词条'
    );
    const saveBtn = $('#mabSaveBtn');
    if (saveBtn) saveBtn.hidden = !isCustom;
    banner.dataset.kind = kind;
    banner.hidden = false;
  }
  mobileArmedTimer = setTimeout(disarmMobileAction, 4500);
}
$('#mobileResetDefault')?.addEventListener('click', e => {
  e.stopPropagation();
  armMobileAction('default');
});
$('#mobileClearPointInputs')?.addEventListener('click', e => {
  e.stopPropagation();
  armMobileAction('clear');
});
$('#mabCloseBtn')?.addEventListener('click', e => {
  e.stopPropagation();
  disarmMobileAction();
});
document.addEventListener('click', e => {
  if (!mobileArmedAction) return;
  if (e.target.closest?.('#mobileActionBanner, #mobileResetDefault, #mobileClearPointInputs, #mobileSaveNameDialog')) return;
  disarmMobileAction();
});
$('#mabSaveBtn')?.addEventListener('click', e => {
  e.stopPropagation();
  const pendingKind = mobileArmedAction;
  clearTimeout(mobileArmedTimer);
  const dlg = $('#mobileSaveNameDialog');
  const inp = $('#msdNameInput');
  const err = $('#msdErr');
  if (!dlg || !inp) return;
  dlg.dataset.pendingAction = pendingKind || '';
  const localized = SGM_I18N?.lang !== 'zh';
  const variant = curVariant ? (localized ? SGM_I18N.variantName(curVariant) : curVariant.cn) : '';
  const suffix = SGM_I18N.t(objective === 'defense' ? '防御自定义' : '输出自定义', objective === 'defense' ? 'Defense Custom' : 'Offense Custom');
  inp.value = variant ? `${variant} ${suffix}` : suffix;
  if (err) { err.textContent = ''; err.hidden = true; }
  dlg.showModal();
  inp.focus();
  inp.select();
});
$('#msdCancel')?.addEventListener('click', () => {
  $('#mobileSaveNameDialog')?.close();
});
$('#mobileSaveNameForm')?.addEventListener('submit', async e => {
  e.preventDefault();
  const dlg = $('#mobileSaveNameDialog');
  const inp = $('#msdNameInput');
  const err = $('#msdErr');
  const name = (inp?.value || '').trim();
  if (!name) {
    if (err) { err.textContent = SGM_I18N.t('请输入方案名称。', 'Please enter a build name.'); err.hidden = false; }
    inp?.focus();
    return;
  }
  const ok = await saveBuildWithName(name, false, $('#status'));
  if (!ok) return;
  const action = dlg?.dataset.pendingAction;
  dlg?.close();
  disarmMobileAction();
  if (action === 'default') resetDefaultPointsAndAffixes();
  else if (action === 'clear') clearAllPointsAndAffixes();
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

/* --- 导出弹窗实时缩略预览 & 一键复制图片 --- */
let previewTimer = null;
let previewSeq = 0;
function scheduleExportPreview(delay = 160) {
  clearTimeout(previewTimer);
  const seq = ++previewSeq;
  previewTimer = setTimeout(() => renderExportPreview(seq), delay);
}

async function renderExportPreview(seq) {
  const selection = exportSelection;
  const chart = selection?.chart;
  const target = $('#exportPreviewCanvas');
  const note = $('#exportPreviewNote');
  if (!chart || !target || !$('#exportDialog').open || exportAction) return;
  const frameStyle = selectedExportFrame(chart.variant);
  $('#exportPreviewWrap')?.classList.add('is-loading');
  if (note) note.textContent = '预览生成中…';
  let rendererReady = false;
  try {
    await loadCardModule();
    rendererReady = true;
    const src = await renderBuildCard({
      variant: chart.variant,
      panel: cardModel.panelStats(chart.r, chart.c),
      allocation: cardModel.skillAllocation(chart.r, STAT_NAME),
      loadout: selectedExportLoadout(),
      movesById: guideMoves,
      watermark: readCustomWatermark(),
      frameStyle,
      quality: 'preview',
    });
    if (seq !== previewSeq || selection !== exportSelection || !$('#exportDialog').open) return;
    target.width = src.width;
    target.height = src.height;
    target.getContext('2d').drawImage(src, 0, 0);
    $('#exportPreviewWrap')?.classList.remove('is-loading');
    if (note) note.textContent = src.missingArtwork
      ? SGM_I18N.t('部分素材未加载，可导出当前预览。', 'Some artwork is unavailable. You can export this preview.')
      : '缩略预览';
  } catch {
    if (seq !== previewSeq || selection !== exportSelection || !$('#exportDialog').open) return;
    $('#exportPreviewWrap')?.classList.remove('is-loading');
    if (note) note.textContent = rendererReady
      ? SGM_I18N.t('预览生成失败，可重试导出。', 'Preview failed. You can retry exporting.')
      : SGM_I18N.t('导出组件加载失败，请联网后重试。', 'The export component is unavailable. Retry when online.');
  }
}

/* --- 完全自定义模式：实时面板汇总 & 按变体自动保存 --- */
function capturePointDraft() {
  return {
    guestOn: $('#guestOn').checked,
    rows: [...$('#movesBox').querySelectorAll('.mv')].map(el => ({
      pts: [...el.querySelectorAll('.pt')].map(input => input.value === '' ? '' : +input.value),
      cur: statValues(el, '.cur'),
      hard: hardLocks(el),
    })),
  };
}

function applyPointDraft(saved) {
  $('#guestOn').checked = typeof saved?.guestOn === 'boolean' ? saved.guestOn : $('#guestOn').defaultChecked;
  $('#movesBox').querySelectorAll('.mv').forEach((el, i) => {
    const row = saved?.rows?.[i];
    el.querySelectorAll('.pt').forEach((input, j) => {
      input.required = planMode === 'custom';
      const points = row?.pts?.[j];
      input.value = points === '' || (Number.isSafeInteger(points) && points >= 0 && (!input.max || points <= +input.max))
        ? points : planMode === 'custom' ? MOVE_DEFS[i].d[j] : '';
    });
    const locks = el.querySelectorAll('.hard');
    el.querySelectorAll('.cur').forEach((sel, j) => {
      sel.value = STAT_IDS.includes(row?.cur?.[j]) ? row.cur[j] : '';
      locks[j].disabled = sel.value === '';
      setHardLock(locks[j], !locks[j].disabled && row?.hard?.[j] === true);
    });
    syncMoveRowState(el);
  });
}

function saveCustomAutoForVariant() {
  if (planMode !== 'custom' || !curVariant) return;
  customAutoStore[curVariant.id] = capturePointDraft();
  writeStoredJson(CUSTOM_AUTOSAVE_KEY, customAutoStore, '自定义模式自动保存');
}

function restoreCustomAutoForVariant() {
  if (planMode !== 'custom' || !curVariant) return;
  const saved = customAutoStore[curVariant.id];
  applyPointDraft(Array.isArray(saved?.rows) ? saved : null);
}

function scheduleCustomLivePreview() {
  if (planMode !== 'custom') return;
  clearTimeout(customPreviewTimer);
  customPreviewTimer = setTimeout(updateCustomLivePreview, 40);
  if (lastChart) syncResultActions();
}

function updateCustomLivePreview() {
  clearTimeout(customPreviewTimer);
  customPreviewTimer = null;
  if (planMode !== 'custom' || !curVariant) return;
  saveCustomAutoForVariant();
  try {
    const chart = buildCustomChart();
    if ($('#customStatus')) {
      $('#customStatus').style.color = 'var(--ink3)';
      $('#customStatus').textContent = '面板已实时更新，可直接导出配装卡。';
    }
    $('#out').classList.remove('hidden', 'stale');
    $('#retakeResults').classList.add('hidden');
    lastRetake = null;
    render(chart.r, chart.c);
    $('#outTitle').textContent = '自定义面板预览';
    $('#outTag').textContent = '实时汇总';
    $('#resultNotice').textContent = '';
    lastChart = chart;
  } catch (error) {
    invalidateResult(error.message);
    if ($('#customStatus')) {
      $('#customStatus').style.color = 'var(--warn)';
      $('#customStatus').textContent = error.message;
    }
  }
}

$('#movesBox')?.addEventListener('input', scheduleCustomLivePreview);
$('#movesBox')?.addEventListener('change', scheduleCustomLivePreview);
for (const sel of ['#tree', '#noCrit', '#precision', '#deadeye', '#critResTarget', '#resTarget', '#accTarget', '#defReqPierce', '#defReqMeter', '#defReqAtk', '#noCritRes', '#reqCooldown', '#reqTagCooldown', '#reqAccuracy', '#reqMeter', '#reqHp', '#allowOverflow', '#crCust', '#pieCust', '#crStrict']) {
  $(sel)?.addEventListener('input', scheduleCustomLivePreview);
  $(sel)?.addEventListener('change', scheduleCustomLivePreview);
}
$('#modeSeg')?.addEventListener('click', () => {
  if (planMode === 'custom') scheduleCustomLivePreview();
});
$('#objectiveSeg')?.addEventListener('click', () => {
  if (planMode === 'custom') scheduleCustomLivePreview();
});
$('#customClearBtn')?.addEventListener('click', () => {
  if (planMode === 'custom') scheduleCustomLivePreview();
});

/* --- 本地配装方案库（按变体保存 + JSON 备份导入/导出） --- */
function withBuildLibraryLock(task) {
  return navigator.locks?.request ? navigator.locks.request(SAVED_BUILDS_KEY, task) : task();
}

function persistSavedBuilds(next) {
  if (!writeStoredJson(SAVED_BUILDS_KEY, next, '配装方案库')) return false;
  savedBuilds = next;
  return true;
}

function snapshotCurrentBuild(name) {
  const settings = Object.fromEntries(SHARE_FIELDS.map(id => {
    const el = $('#' + id);
    return [id, el.type === 'checkbox' ? el.checked : el.tagName === 'SELECT' ? el.value : +el.value];
  }));
  return {
    version: 3,
    name,
    savedAt: Date.now(),
    objective,
    mode: planMode,
    crMode,
    pieMode,
    ...settings,
    loadout: captureLoadout(),
    moves: [...document.querySelectorAll('.mv')].map(el => ({
      pts: [...el.querySelectorAll('.pt')].map(i => i.value === '' ? null : +i.value),
      locks: [null, null, null],
      cur: statValues(el, '.cur'),
      hard: hardLocks(el),
    })),
  };
}

function snapshotResultBuild(name, result) {
  const snapshot = snapshotCurrentBuild(name);
  const rows = result.guest ? [...result.plan, result.guest.arr] : result.plan;
  return {
    ...snapshot,
    kind: 'result',
    mode: 'custom',
    guestOn: Boolean(result.guest),
    moves: snapshot.moves.map((row, i) => {
      const completed = rows[i];
      if (!completed) return row;
      return {
        pts: completed.map(([, points]) => points),
        cur: completed.map(([stat]) => stat),
        hard: [false, false, false],
      };
    }),
  };
}

function applyBuildSnapshot(snap) {
  if (!snap) return;
  if (snap.objective === 'defense' || snap.objective === 'attack') {
    $(`#objectiveSeg button[data-v="${snap.objective}"]`)?.click();
  }
  const savedMode = snap.mode === 'free' ? 'fixed' : snap.mode;
  if (PLAN_MODES.includes(savedMode)) {
    const topMode = savedMode === 'custom' ? 'custom' : 'fixed';
    $(`#modeSeg button[data-v="${topMode}"]`)?.click();
  }
  const modes = ['full', 'none', 'custom'];
  if (modes.includes(snap.crMode)) $(`#crSeg button[data-v="${snap.crMode}"]`)?.click();
  if (modes.includes(snap.pieMode)) $(`#pieSeg button[data-v="${snap.pieMode}"]`)?.click();
  for (const field of SHARE_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(snap, field)) continue;
    const el = $('#' + field);
    if (!el) continue;
    const value = snap[field];
    if (el.type === 'checkbox') {
      if (typeof value === 'boolean') el.checked = value;
    } else if (el.tagName === 'SELECT') {
      if ([...el.options].some(option => option.value === value)) el.value = value;
    } else if (typeof value === 'number' && Number.isFinite(value) && value >= +el.min &&
        (!el.max || value <= +el.max)) el.value = value;
  }
  if (snap.useAccuracy === false) {
    const accTarget = $('#accTarget');
    if (accTarget) accTarget.value = '0';
  }
  if (Array.isArray(snap.moves)) {
    document.querySelectorAll('.mv').forEach((el, i) => {
      const m = snap.moves[i];
      if (!m) return;
      el.querySelectorAll('.pt').forEach((inp, j) => {
        if (m.pts?.[j] === null) inp.value = '';
        else if (Number.isSafeInteger(m.pts?.[j]) && m.pts[j] >= 0) inp.value = m.pts[j];
      });
      el.querySelectorAll('.slot-input').forEach((grp, j) => {
        const curSel = grp.querySelector('.cur');
        const lockBtn = grp.querySelector('.hard');
        if (curSel) curSel.value = STAT_IDS.includes(m.cur?.[j]) ? m.cur[j] : '';
        if (lockBtn) {
          lockBtn.disabled = !curSel || curSel.value === '';
          setHardLock(lockBtn, !lockBtn.disabled && m.hard?.[j] === true);
        }
      });
      syncMoveRowState(el);
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  updateBase();
  syncAttackEffects();
  restoreLoadout(snap.loadout);
  planMode === 'custom' ? scheduleCustomLivePreview() : invalidateResult();
}

function showNamedStatus(status, template, name) {
  const message = textElement('span', formatUI(template, name));
  message.dataset.i18nSkip = '';
  message.dataset.buildMessage = template;
  message.dataset.buildName = name;
  status.replaceChildren(message);
}

function refreshPresetDropdown(selectedName) {
  const sel = $('#presetSel');
  if (!sel || !curVariant) return;
  const list = savedBuilds[curVariant.id] || [];
  sel.replaceChildren(new Option(`已存方案（${list.length}）`, ''));
  list.forEach((item, idx) => {
    const mode = item.mode === 'free' ? 'fixed' : item.mode;
    const label = item.kind === 'result' ? formatUI('计算结果') : formatUI(PLAN_NAMES[mode] || PLAN_NAMES.fixed);
    const suffix = SGM_I18N.lang === 'zh' ? `（${label}）` : ` (${label})`;
    const option = new Option(item.name + suffix, idx);
    option.dataset.i18nSkip = '';
    sel.add(option);
  });
  const selected = list.findIndex(item => item.name === selectedName);
  sel.value = selected < 0 ? '' : String(selected);
  $('#presetDel').disabled = selected < 0;
  renderLoadoutWheel();
}

window.addEventListener('storage', event => {
  if (event.key !== SAVED_BUILDS_KEY && event.key !== null) return;
  const selected = savedBuilds[curVariant?.id]?.[$('#presetSel').value]?.name;
  savedBuilds = readStoredJson(SAVED_BUILDS_KEY);
  refreshPresetDropdown(selected);
});

$('#presetSel')?.addEventListener('change', () => {
  const idx = $('#presetSel').value;
  const list = savedBuilds[curVariant?.id] || [];
  $('#presetDel').disabled = idx === '';
  if (idx !== '' && list[+idx]) {
    applyBuildSnapshot(list[+idx]);
    showNamedStatus($('#presetStatus'), '已载入方案「{1}」。', list[+idx].name);
  }
});

async function saveBuild(fromResult, status) {
  if (!curVariant) return;
  const variantId = curVariant.id;
  const chart = lastChart;
  if (fromResult && (!chart?.r.feasible || chart.c.mode === 'custom' || $('#out').classList.contains('stale'))) return;
  const localized = SGM_I18N?.lang !== 'zh';
  const variant = localized ? SGM_I18N.variantName(curVariant) : curVariant.cn;
  const modeName = SGM_I18N.t(objective === 'defense' ? '防御方案' : '进攻方案', objective === 'defense' ? 'Defense Build' : 'Offense Build');
  const suffix = fromResult ? SGM_I18N.t('计算结果', 'Result') : modeName;
  const defName = `${variant} ${suffix}`;
  const name = (prompt(SGM_I18N.t('请输入配装方案名称：', 'Enter a build name:'), defName) || '').trim();
  if (!name) return;
  await saveBuildWithName(name, fromResult, status);
}
async function saveBuildWithName(name, fromResult, status) {
  if (!curVariant || !name) return false;
  const variantId = curVariant.id;
  const chart = lastChart;
  if (fromResult && (!chart?.r.feasible || chart.c.mode === 'custom' || $('#out').classList.contains('stale'))) return false;
  const snap = fromResult ? snapshotResultBuild(name, chart.r) : snapshotCurrentBuild(name);
  try {
    const saved = await withBuildLibraryLock(() => {
      const current = readStoredJson(SAVED_BUILDS_KEY);
      const list = [...(current[variantId] || [])];
      const existing = list.findIndex(item => item.name === name);
      if (existing >= 0) {
        if (!confirm(`${workflowLabel('overwrite')}\n${name}`)) return null;
        list[existing] = snap;
      } else list.push(snap);
      return persistSavedBuilds({ ...current, [variantId]: list });
    });
    if (saved === null) return false;
    if (!saved) throw new Error('Storage unavailable');
    if (curVariant?.id === variantId) refreshPresetDropdown(name);
    showNamedStatus(status, '已保存方案「{1}」。', name);
    return true;
  } catch {
    if (status) status.textContent = SGM_I18N.t('保存失败，浏览器无法写入方案。', 'Could not save the build to browser storage.');
    return false;
  }
}

$('#presetSave')?.addEventListener('click', () => saveBuild(false, $('#presetStatus')));
$('#saveResult').addEventListener('click', () => saveBuild(true, $('#planStatus')));

$('#presetDel')?.addEventListener('click', () => {
  const entry = $('#presetsSheet').open ? mobilePlans[previewIndex] : null;
  if (entry && !entry.full) {
    if (deleteLoadoutGroup(entry.index)) {
      refreshPresetDropdown();
      showNamedStatus($('#presetStatus'), '已删除方案「{1}」。', entry.name);
    }
    return;
  }
  const selected = entry?.record || savedBuilds[curVariant?.id]?.[$('#presetSel').value];
  if (selected && confirm(formatUI('删除「{1}」？', selected.name))) editSavedBuild(selected, null, $('#presetStatus'));
});

async function editSavedBuild(selected, name, status) {
  const variantId = curVariant.id;
  try {
    const issue = await withBuildLibraryLock(() => {
      const current = readStoredJson(SAVED_BUILDS_KEY);
      const list = current[variantId] || [];
      const index = list.findIndex(item => item.name === selected.name && item.savedAt === selected.savedAt);
      if (index < 0) {
        savedBuilds = current;
        return '方案已更新，请重新选择。';
      }
      if (name) {
        if (list.some(item => item.name === name)) return '方案名称已存在';
        list[index] = {...list[index], name, savedAt:Date.now()};
      } else {
        list.splice(index, 1);
        if (!list.length) delete current[variantId];
      }
      if (!persistSavedBuilds(current)) throw new Error('Storage unavailable');
    });
    if (curVariant?.id === variantId) refreshPresetDropdown(issue ? undefined : name);
    if (issue) status.textContent = formatUI(issue);
    else if (!name) showNamedStatus(status, '已删除方案「{1}」。', selected.name);
    return !issue;
  } catch {
    status.textContent = formatUI(name ? '保存失败，浏览器无法写入方案。' : '删除失败，浏览器无法写入方案。');
    return false;
  }
}

$('#presetExport')?.addEventListener('click', () => {
  const payload = { version: 1, exportedAt: new Date().toISOString(), savedBuilds, customAutoStore, loadoutStore };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const date = new Date().toISOString().slice(0, 10);
  const label = SGM_I18N?.lang !== 'zh' ? 'builds_backup' : '配装备份';
  downloadBlob(blob, `SGM_${label}_${date}.json`);
  $('#presetStatus').textContent = '已导出本地配装 JSON 备份。';
});

function mergeNamedEntries(current, incoming) {
  const items = [...current];
  const content = ({ name, savedAt, ...fields }) => JSON.stringify(fields);
  for (const item of incoming) {
    let name = item.name;
    let duplicate = false;
    for (let n = 2; ; n++) {
      const existing = items.find(entry => entry.name === name);
      if (!existing) break;
      if (content(existing) === content(item)) { duplicate = true; break; }
      name = `${item.name} (${n})`;
    }
    if (!duplicate) items.push({ ...item, name });
  }
  return items;
}

function mergeBackup(data, builds, drafts, loadouts) {
  const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const stores = ['savedBuilds', 'customAutoStore', 'loadoutStore'];
  const validName = value => record(value) && typeof value.name === 'string' && value.name.trim().length > 0;
  const validRow = row => record(row) && Array.isArray(row.pts) && row.pts.length === 3 &&
    row.pts.every(pt => pt === null || pt === '' || Number.isSafeInteger(pt) && pt >= 0) &&
    (row.cur == null || Array.isArray(row.cur)) && (row.hard == null || Array.isArray(row.hard));
  const validRows = rows => Array.isArray(rows) && rows.length <= 6 && rows.every(validRow);
  if (!record(data) || data.version !== 1 || !stores.some(key => Object.hasOwn(data, key)) ||
      stores.some(key => Object.hasOwn(data, key) && !record(data[key]))) throw new Error('Invalid backup');
  const entries = key => Object.entries(data[key] || {})
    .filter(([id]) => !['__proto__', 'constructor', 'prototype'].includes(id));
  const result = { builds: { ...builds }, drafts: { ...drafts }, loadouts: { ...loadouts }, added: 0, keptDrafts: 0 };
  for (const [id, incoming] of entries('savedBuilds')) {
    if (!Array.isArray(incoming) || !incoming.every(item => validName(item) &&
        (item.moves == null || validRows(item.moves)) && (item.loadout == null || loadoutFields(item.loadout)))) {
      throw new Error('Invalid saved builds');
    }
    const current = builds[id] || [];
    const merged = mergeNamedEntries(current, incoming);
    result.builds[id] = merged;
    result.added += merged.length - current.length;
  }
  for (const [id, incoming] of entries('customAutoStore')) {
    if (!record(incoming) || typeof incoming.guestOn !== 'boolean' || !validRows(incoming.rows)) {
      throw new Error('Invalid draft');
    }
    if (!Object.hasOwn(drafts, id)) {
      result.drafts[id] = incoming;
      result.added++;
    } else if (JSON.stringify(drafts[id]) !== JSON.stringify(incoming)) result.keptDrafts++;
  }
  for (const [id, incoming] of entries('loadoutStore')) {
    if (!record(incoming) || !Array.isArray(incoming.groups) ||
        !incoming.groups.every(group => validName(group) && loadoutFields(group))) {
      throw new Error('Invalid loadouts');
    }
    if (!incoming.groups.length) continue;
    const current = loadouts[id];
    const existing = Array.isArray(current?.groups) ? current.groups.filter(loadoutFields) : [];
    const groups = mergeNamedEntries(existing, incoming.groups);
    const state = existing.length ? current : incoming;
    const selected = state.groups[state.active ?? 0];
    const active = Math.max(0, groups.findIndex(item => item.name === selected?.name));
    result.loadouts[id] = { ...state, active, groups };
    result.added += groups.length - existing.length;
  }
  return result;
}

function persistBackup({ builds, drafts, loadouts }) {
  const entries = [
    [SAVED_BUILDS_KEY, builds, '配装方案库'],
    [CUSTOM_AUTOSAVE_KEY, drafts, '自定义模式自动保存'],
    [LOADOUT_KEY, loadouts, '技能配装'],
  ];
  const written = [];
  try {
    const previous = entries.map(([key]) => localStorage.getItem(key));
    for (const [i, [key, value, label]] of entries.entries()) {
      if (!writeStoredJson(key, value, label)) throw new Error('Storage unavailable');
      written.push([key, previous[i]]);
    }
    return true;
  } catch {
    for (const [key, value] of written.reverse()) {
      try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      } catch {}
    }
    return false;
  }
}

$('#presetImport')?.addEventListener('click', () => $('#presetFile')?.click());
$('#presetFile')?.addEventListener('change', async event => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  let merged;
  try {
    const data = JSON.parse(await file.text());
    merged = await withBuildLibraryLock(() => {
      const result = mergeBackup(data, readStoredJson(SAVED_BUILDS_KEY),
        readStoredJson(CUSTOM_AUTOSAVE_KEY), readStoredJson(LOADOUT_KEY));
      if (result.added && !persistBackup(result)) return null;
      if (result.added) ({ builds: savedBuilds, drafts: customAutoStore, loadouts: loadoutStore } = result);
      return result;
    });
  } catch {
    $('#presetStatus').textContent = '导入失败：请选择有效的 JSON 备份文件。';
    return;
  }
  if (!merged) {
    $('#presetStatus').textContent = SGM_I18N.t('导入失败：浏览器无法保存备份。', 'Import failed because browser storage is unavailable.');
    return;
  }
  if (merged.added) {
    refreshPresetDropdown();
    renderMoveLoadouts();
    syncPlanMoveLabels();
    if (planMode === 'custom') { restoreCustomAutoForVariant(); scheduleCustomLivePreview(); }
  }
  const summary = merged.added
    ? formatUI('已合并导入 {1} 项。', merged.added)
    : SGM_I18N.t('备份中没有新增项目。', 'This backup has no new items.');
  const kept = merged.keptDrafts
    ? formatUI('已保留 {1} 项现有草稿。', merged.keptDrafts)
    : '';
  $('#presetStatus').textContent = [summary, kept].filter(Boolean).join(' ');
});

refreshPresetDropdown();

/* --- 就地切换语言（不刷新页面） --- */
window.addEventListener('sgm:langchange', () => {
  if (curVariant) updateMobileFighterTrigger();
  applyTheme();
  updateBase();
  updateVariantLabels();
  updateVariantCrossLinks();
  renderMoveLoadouts();
  syncPlanMoveLabels();
  refreshPresetDropdown(savedBuilds[curVariant?.id]?.[$('#presetSel').value]?.name);
  for (const message of document.querySelectorAll('[data-build-message]')) {
    message.textContent = formatUI(message.dataset.buildMessage, message.dataset.buildName);
  }
  showDraftShortcut();
  syncResultActions();
  document.querySelectorAll('.mv').forEach(syncMoveRowState);
  updateExportControls();
  updateExportHint();
  renderMobilePicker();
  if (!$('#guideView').hidden) renderGuide();
  if ($('#out').style.display === 'block' && !$('#out').classList.contains('stale')) {
    if (lastRetake) renderRetake(lastRetake.selectedPlan?.cost);
    else if (lastChart?.custom) updateCustomLivePreview();
    else if (lastChart) render(lastChart.r, lastChart.c);
  }
});

/* --- PWA 离线缓存注册 --- */
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    requestedOfflineArt.clear();
    cacheActiveCardArt();
  });
  window.addEventListener('online', () => {
    cacheActiveCardArt();
    if ($('#exportDialog').open) scheduleExportPreview(0);
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

/* --- Native 轻提示 Toast & 桌面快捷键 --- */
let toastEl = null;
let toastTimer = null;
function showToast(message) {
  if (!message || !document.body) return;
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'n-toast';
    toastEl.dataset.i18nSkip = '';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
  }
  // Native dialogs are above the body regardless of z-index.
  const host = document.querySelector('dialog[open]') || document.body;
  if (toastEl.parentNode !== host) host.appendChild(toastEl);
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl?.classList.remove('show'), 2400);
}

// 监听状态反馈区域变化，在复制/保存/导出完成时同步弹出轻量 Toast
for (const id of ['planStatus', 'presetStatus']) {
  const el = $('#' + id);
  if (el && typeof MutationObserver !== 'undefined') {
    new MutationObserver(() => {
      const txt = el.textContent?.trim();
      if (txt && !(id === 'presetStatus' && $('#presetsSheet').open)) showToast(txt);
    }).observe(el, { childList: true, characterData: true, subtree: true });
  }
}

// 快捷键盘操作：'/' 或 Cmd/Ctrl+K 聚焦搜索；Cmd/Ctrl+Enter 触发计算
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.isComposing || $('#optimizerView').hidden) return;
  const active = document.activeElement;
  const typing = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT');
  if ((event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) || (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey && !event.altKey)) {
    const search = $('#varSearch');
    if (search && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      if (mobileLayout.matches && document.body.dataset.page !== 'guide') beginMobilePicker();
      search.focus();
      search.select();
    }
  } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
    const calc = $('#calcBtn');
    if (calc && !calc.disabled && !document.querySelector('dialog[open]') && planMode !== 'custom') {
      event.preventDefault();
      calc.click();
    }
  }
});

if (storageRecoveryNotice) {
  showToast(formatUI('部分本地配装数据无法读取，已使用安全默认值；原数据未被覆盖，可先导出备份再检查。'));
}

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
syncMobileCondCard();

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
syncDesktopToggles();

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

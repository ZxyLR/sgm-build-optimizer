/*
 * src/app-moves.js — Move slot inputs, reorder gestures, hard locks, plan modes and target controls.
 * Depends on shared state from app-state.js; startup calls live in app.js.
 */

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

const STAT_SHORT_ZH = ['攻', '穿', '暴伤', '暴率', '元素', '特冷', '充条', '准度', '格挡', '生命', '防御', '暴抗', '抗性', '换冷'];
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
        ? linePercent(s, n, isGuest) + '%'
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
  document.querySelectorAll('[data-clear-points]').forEach(clear => {
    clear.hidden = custom;
    clear.disabled = !hasPoints;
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
function setTargetOverride(wrap, disabled) {
  if (!wrap) return;
  wrap.dataset.overridden = String(disabled);
  for (const control of wrap.querySelectorAll('input,button')) control.disabled = disabled;
}

function syncInlineTargetInputs() {
  const crIn = $('#inlineCrTarget');
  const crWrap = $('#inlineCrWrap');
  if (crIn) {
    const crVal = crMode === 'full' ? 100 : crMode === 'none' ? 0 : Math.min(100, Math.max(0, +$('#crCust').value || 0));
    if (document.activeElement !== crIn) crIn.value = String(crVal);
    setTargetOverride(crWrap, Boolean($('#precision')?.checked));
  }
  const pieIn = $('#inlinePieTarget');
  const pieWrap = $('#inlinePieWrap');
  if (pieIn) {
    const pieVal = pieMode === 'full' ? 50 : pieMode === 'none' ? 0 : Math.min(50, Math.max(0, +$('#pieCust').value || 0));
    if (document.activeElement !== pieIn) pieIn.value = String(pieVal);
    setTargetOverride(pieWrap, Boolean($('#deadeye')?.checked));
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
  const raw = Math.min(100, Math.max(0, +input.value || 0));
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

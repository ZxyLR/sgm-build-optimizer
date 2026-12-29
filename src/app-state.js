/*
 * src/app-state.js — Shared optimizer state, storage adapters, and saved-build library.
 * Load order: app-state → app-moves → app-solver → app-presets → app-ui → app-mobile → app-export → app.js
 */
const solverEngine = createSolverEngine();
const { linePercent, retakeChanges, GUARD, STAT_IDS } = solverEngine;
const cardModel = createExportCardModel(solverEngine);
const STAT_COLOR = ['var(--atk)', 'var(--pie)', 'var(--cd)', 'var(--cr)', 'var(--eb)', 'var(--ink3)', 'var(--ink3)', 'var(--ink3)', 'var(--ink3)', '#149166', '#3366b5', '#8b5cf6', '#927024', '#a3e635'];
const STAT_NAME = ['攻击', '穿透', '暴伤', '暴击率', '元素增益', '特招冷却', '充条率', '准度', '格挡效率', '生命', '防御', '暴击抗性', '抗性', '换人冷却'];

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
let customPreviewBusy = false;
let customPreviewSeq = 0;
let customPreviewAbort = null;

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


/* --- 完全自定义模式：实时面板汇总、草稿保存与自动恢复 --- */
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
      input.required = false;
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

function cancelCustomLivePreview() {
  clearTimeout(customPreviewTimer);
  customPreviewTimer = null;
  customPreviewSeq++;
  customPreviewAbort?.abort();
  customPreviewAbort = null;
  customPreviewBusy = false;
  syncResultActions();
}

function scheduleCustomLivePreview() {
  if (planMode !== 'custom') return;
  clearTimeout(customPreviewTimer);
  customPreviewSeq++;
  customPreviewAbort?.abort();
  customPreviewAbort = null;
  customPreviewBusy = false;
  const token = customPreviewSeq;
  customPreviewTimer = setTimeout(() => updateCustomLivePreview(token), 40);
  if (lastChart) syncResultActions();
}

async function updateCustomLivePreview(token = null) {
  clearTimeout(customPreviewTimer);
  customPreviewTimer = null;
  if (token === null) {
    token = ++customPreviewSeq;
    customPreviewAbort?.abort();
    customPreviewAbort = null;
    customPreviewBusy = false;
  } else if (token !== customPreviewSeq) return;
  if (planMode !== 'custom' || !curVariant) return;
  if (typeof resolveCustomChart !== 'function' || typeof buildCustomChart !== 'function') return;
  saveCustomAutoForVariant();
  const controller = new AbortController();
  customPreviewAbort?.abort();
  customPreviewAbort = controller;
  customPreviewBusy = true;
  const autoPoints = [...document.querySelectorAll('#movesBox .pt')].some(input => input.value === '');
  if (autoPoints && $('#customStatus')) {
    $('#customStatus').style.color = 'var(--ink3)';
    $('#customStatus').textContent = SGM_I18N.translateText('计算中…');
  }
  syncResultActions();
  try {
    const chart = await resolveCustomChart({ signal: controller.signal });
    if (token !== customPreviewSeq || controller.signal.aborted || planMode !== 'custom' ||
        !curVariant || chart.variant?.id !== curVariant.id) return;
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
    if (token !== customPreviewSeq || controller.signal.aborted || error?.name === 'AbortError') return;
    invalidateResult(error.message);
    if ($('#customStatus')) {
      $('#customStatus').style.color = 'var(--warn)';
      $('#customStatus').textContent = error.message;
    }
  } finally {
    if (token === customPreviewSeq) {
      customPreviewBusy = false;
      if (customPreviewAbort === controller) customPreviewAbort = null;
      syncResultActions();
    }
  }
}

$('#movesBox')?.addEventListener('input', scheduleCustomLivePreview);
$('#movesBox')?.addEventListener('change', scheduleCustomLivePreview);
for (const sel of ['#tree', '#noCrit', '#precision', '#deadeye', '#defTarget', '#critResTarget', '#resTarget', '#accTarget', '#defReqPierce', '#defReqMeter', '#defReqAtk', '#defReqBlock', '#noCritRes', '#reqCooldown', '#reqTagCooldown', '#reqAccuracy', '#reqMeter', '#reqHp', '#reqDef', '#reqBlock', '#allowOverflow', '#crCust', '#pieCust', '#crStrict']) {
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

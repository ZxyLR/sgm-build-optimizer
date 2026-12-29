/*
 * src/app-export.js — Lazy card-renderer loading, PNG export dialog, live preview and watermark controls.
 * Depends on app-state/app-solver/app-ui modules loaded before it.
 */

/* --- 导出 PNG 卡片 --- */
let exportSelection;
let exportAction = null;
let customSolveBusy = false;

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
  const loadOne = (src) => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src + APP_ASSET_QUERY;
    script.async = false;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('导出组件加载失败'));
    document.head.append(script);
  });
  const queue = [
    !window.SGM_CARD_EDITION && './src/card-edition.js',
    !window.SGM_CARD_DESIGN && './src/card-design.js',
    './src/card.js',
  ].filter(Boolean);
  cardModulePromise = queue.reduce((p, src) => p.then(() => loadOne(src)), Promise.resolve())
    .then(() => {
      if (typeof window.renderBuildCard !== 'function') {
        cardModulePromise = null;
        throw new Error('导出组件加载不完整');
      }
    })
    .catch((err) => {
      cardModulePromise = null;
      throw err;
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

const EXPORT_OVERVIEW_ORDER = [
  '攻击', '血量', '穿透', '防御', '暴击率', '暴击伤害', '元素增益值', '元素减益值',
  '格挡效率+', '充条率', '特别招式冷却时间', '换人冷却时间', '准度', '抗性', '暴击抗性',
];
const EXPORT_OVERVIEW_LABELS = {
  '元素增益值': '元素增益',
  '特别招式冷却时间': '特招冷却',
  '换人冷却时间': '换人冷却',
  '格挡效率+': '格挡效率',
};
function exportOverviewBase(key, meta) {
  if (key === '攻击') return meta.baseAtk;
  if (key === '血量') return meta.baseHp;
  if (key === '防御') return meta.defBase ?? 15;
  if (key === '特别招式冷却时间') return meta.spBase ?? 0;
  if (key === '换人冷却时间') return meta.tagBase ?? 0;
  if (key === '暴击率') return meta.crBase ?? 20;
  if (key === '暴击伤害') return meta.cdBase ?? 35;
  if (key === '元素增益值') return 20;
  if (key === '元素减益值') return -20;
  return 0;
}
function exportOverviewStats(chart) {
  const panel = cardModel.panelStats(chart.r, chart.c);
  const meta = panel.meta || {};
  const rank = new Map(EXPORT_OVERVIEW_ORDER.map((key, index) => [key, index]));
  const candidates = [
    { key: '攻击', value: panel.headline[0].value, base: exportOverviewBase('攻击', meta), bonus: true },
    { key: '血量', value: panel.headline[1].value, base: exportOverviewBase('血量', meta), bonus: true },
    ...panel.rows.flat().map(row => {
      const key = row.label;
      return {
        key,
        value: row.value,
        changedValue: row.value + (row.overflow || 0),
        base: exportOverviewBase(key, meta),
      };
    }),
  ];
  return candidates
    .filter(item => Math.abs((item.changedValue ?? item.value) - item.base) > 1e-6)
    .map(item => item.bonus
      ? { key: item.key, value: Math.round((item.value - item.base) / item.base * 100), bonus: true }
      : { key: item.key, value: item.value })
    .filter(item => item.value !== 0)
    .sort((a, b) => (rank.get(a.key) ?? 99) - (rank.get(b.key) ?? 99));
}
function exportOverviewValue(item) {
  if (item.bonus) return `+${fmt1(Math.abs(item.value))}%`;
  return `${item.value < 0 ? '−' : ''}${fmt1(Math.abs(item.value))}%`;
}
function renderExportOverview() {
  const section = $('#exportOverview');
  const grid = $('#exportOverviewGrid');
  const chart = exportSelection?.chart;
  if (!section || !grid || !chart) return;
  const stats = exportOverviewStats(chart);
  section.hidden = stats.length === 0;
  if (!stats.length) {
    grid.replaceChildren();
    return;
  }
  const fragment = document.createDocumentFragment();
  for (const item of stats) {
    const tile = document.createElement('div');
    tile.className = 'exp-stat';
    tile.setAttribute('role', 'listitem');
    const labelText = SGM_I18N.translateText(EXPORT_OVERVIEW_LABELS[item.key] || item.key);
    const valueText = exportOverviewValue(item);
    const label = textElement('span', labelText, 'k');
    label.dataset.i18nSkip = '';
    const value = textElement('strong', valueText, 'v');
    value.dataset.i18nSkip = '';
    tile.title = `${labelText} ${valueText}`;
    tile.append(label, value);
    fragment.append(tile);
  }
  grid.replaceChildren(fragment);
}

function buildCustomChart(autoResult = null) {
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
  let planIndex = 0;
  const moveEls = [...document.querySelectorAll('.mv')];
  for (let i = 0; i < moveEls.length; i++) {
    const def = MOVE_DEFS[i];
    const el = moveEls[i];
    if (def.guest && !$('#guestOn').checked) continue;
    const points = [...el.querySelectorAll('.pt')];
    const pts = points.map(input => input.value === '' ? null : +input.value);
    const cur = statValues(el, '.cur');
    if (points.some(input => !input.validity.valid) || pts.some(v => v !== null && (!Number.isSafeInteger(v) || v < 0))) {
      throw new Error(formatUI('{1}的点数须为非负整数。', formatUI(def.label)));
    }
    if (def.guest && pts.reduce((a, b) => a + (b ?? 0), 0) > 19) {
      throw new Error('支援嘉宾的点数合计最多 19 点。');
    }
    const chosen = cur.filter(x => x != null);
    if (new Set(chosen).size !== chosen.length) {
      throw new Error(formatUI('{1}的词条有重复，请检查。', formatUI(def.label)));
    }
    let arr = [];
    if (autoResult) {
      const source = def.guest ? autoResult.guest?.arr
        : Array.isArray(autoResult.plan) ? autoResult.plan[planIndex++] : null;
      if (!Array.isArray(source)) throw new Error('自动配点结果不完整，请重试。');
      arr = source.map(pair => pair.slice());
    } else {
      if (pts.some(v => v === null)) {
        const error = new Error('点数留空时将按目标自动配点。');
        error.code = 'custom-auto-required';
        throw error;
      }
      for (let j = 0; j < cur.length; j++) {
        if (cur[j] != null) arr.push([cur[j], pts[j]]);
      }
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
  const defReqMeter = Math.max(0, Math.min(solverEngine.METER_CAP, +$('#defReqMeter').value || 0));
  const defReqAtk = Math.max(0, +$('#defReqAtk').value || 0);
  const reqDef = Math.max(0, Math.min(50, +$('#reqDef').value || 0));
  const reqBlock = Math.max(0, Math.min(100, +$('#reqBlock').value || 0));
  const defTarget = Math.max(0, Math.min(50, +$('#defTarget').value || 0));
  const defReqBlock = Math.max(0, Math.min(100, +$('#defReqBlock').value || 0));
  const reqHp = Math.max(0, +$('#reqHp').value || 0);
  const reqMeter = Math.max(0, Math.min(solverEngine.METER_CAP, +$('#reqMeter').value || 0));
  const crTarget = crMode === 'full' ? 100 : crMode === 'none' ? 0 : Math.min(solverEngine.CRIT_RATE_CAP, Math.max(0, +$('#crCust').value || 0));
  const pierceTarget = pieMode === 'full' ? 50 : pieMode === 'none' ? 0 : (+$('#pieCust').value || 0);

  const baseDef = tree ? 15 : 0;
  const defRaw = baseDef + gear[GUARD.DEF];
  const defPct = Math.min(50, defRaw);
  const blockRaw = gear[8];
  const blockPct = Math.min(100, blockRaw);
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
    ? { plan, guest, feasible: true, baseDef, finalHp, ehp, defRaw, defPct, hpPct, critResPct, resRaw, resPct, accRaw, accPct, effectiveDef, effectiveCR: effectiveCRDef, blockRaw, blockPct,
        pierceRaw: gear[1], piercePct: Math.min(50, gear[1]), meterPct: gear[6], atkPct: gear[0] }
    : { plan, guest, feasible: true,
        ...solverEngine.evaluateAttack(gear, { tree, noCritTree, baseAtk, precision, deadeye, deathMark, enemyDef, useEB, ebTarget, combatAtk, enrage }),
        cooldownPct: solverEngine.cooldownBase(tree) + gear[5],
        tagCooldownPct: solverEngine.tagCooldownBase(tree) + gear[13],
        meterPct: gear[6], accuracyPct: gear[7], hpPct: gear[GUARD.HP],
        defRaw, defPct, blockRaw, blockPct };
  const c = {
    objective, tree, noCritTree, baseAtk, baseHp, mode: 'custom', variant: curVariant.cn,
    moves: movesMeta, enemyDef, crTarget, pierceTarget, precision, deadeye, deathMark,
    enemyPierce, enemyCR, enemyCD, defTarget: defense ? defTarget : reqDef,
    critResTarget: defense && !$('#noCritRes').checked ? ($('#critResTarget') ? Math.min(100, Math.max(0, +$('#critResTarget').value || 0)) : 100) : 0,
    resTarget, useAccuracy: accTarget > 0, accTarget,
    reqPierce: defReqPierce, reqAtk: defReqAtk,
    reqMeter: defense ? defReqMeter : reqMeter,
    reqHp: defense ? 0 : reqHp,
    reqBlock: defense ? defReqBlock : reqBlock,
    noCritRes: $('#noCritRes').checked,
    useEB, ebTarget, combatAtk, enrage, crStrict: strictCritTarget(crTarget), allowOverflow: $('#allowOverflow').checked,
  };
  return { custom: true, variant: curVariant, r, c };
}

/* Custom mode treats blank points as automatic and allocates them against the
   current targets (and any already chosen affixes) before preview/export. */
async function resolveCustomChart({ signal } = {}) {
  const c = collect({ customAuto: true });
  const hasBlankPoints = c.moves.some(move => move.pts.some(value => value === null));
  if (!hasBlankPoints) return buildCustomChart();
  const result = await solveCustomAuto(c, signal);
  if (!result || result.feasible !== true || !Array.isArray(result.plan)) {
    const message = result?.fixedStatus === 'no-capped-plan'
      ? '当前条件无法在不溢出的范围内配装。'
      : '当前点数与锁定条件下，无法同时满足所有目标。';
    throw new Error(message);
  }
  return buildCustomChart(result);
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
  renderExportOverview();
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
    if (customSolveBusy) return;
    cancelCustomLivePreview();
    customSolveBusy = true;
    try {
      if (mobileLayout.matches) $('#status').textContent = '';
      const autoPoints = [...document.querySelectorAll('#movesBox .pt')].some(input => input.value === '');
      if (autoPoints) {
        const working = SGM_I18N.translateText('计算中…');
        if ($('#customStatus')) {
          $('#customStatus').style.color = 'var(--ink3)';
          $('#customStatus').textContent = working;
        }
        if (mobileLayout.matches) $('#status').textContent = working;
      }
      chart = await resolveCustomChart();
      if (mobileLayout.matches) $('#status').textContent = '';
      if ($('#customStatus')) $('#customStatus').textContent = '';
    } catch (error) {
      invalidateResult(error.message);
      if ($('#customStatus')) { $('#customStatus').style.color = 'var(--warn)'; $('#customStatus').textContent = error.message; }
      if (!$('#customStatus') || mobileLayout.matches) $('#status').textContent = error.message;
      focusSetting(error.field);
      return;
    } finally {
      customSolveBusy = false;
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
      if (exportAction || !mobileLayout.matches ||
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

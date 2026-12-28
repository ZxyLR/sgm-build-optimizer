/*
 * src/app-ui.js — Shared UI shell: number-input UX, theme, guide navigation, language refresh,
 * service-worker registration and toast/shortcut wiring.
 */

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

function notifyNumberEdit(input) {
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function updateTargetActionLabels() {
  for (const button of document.querySelectorAll('[data-target-action]')) {
    const input = document.getElementById(button.getAttribute('aria-controls'));
    if (!input) continue;
    const field = input.labels?.[0]
      ? SGM_I18N.translateText(input.labels[0].textContent)
      : input.getAttribute('aria-label') || '';
    const action = button.dataset.targetAction === 'half'
      ? SGM_I18N.t('减半（四舍五入）', 'Halve and round')
      : SGM_I18N.t('填满', 'Set to maximum') + ' ' + input.max + '%';
    button.title = field ? field + ' · ' + action : action;
    button.setAttribute('aria-label', button.title);
  }
}

function setupTargetActions() {
  const template = $('#targetActions');
  if (!template) return;
  for (const input of document.querySelectorAll('.extra-requirements input[type=number]')) {
    if (input.closest('.target-actions')) continue;
    const group = template.content.firstElementChild.cloneNode(true);
    input.before(group);
    group.lastElementChild.before(input);
    for (const button of group.querySelectorAll('button')) {
      button.setAttribute('aria-controls', input.id);
      button.addEventListener('click', () => {
        if (input.disabled || input.readOnly) return;
        const max = Number.isFinite(Number(input.max)) && input.max !== '' ? Number(input.max) : Infinity;
        const half = Math.min(max, Math.max(0, Math.round(input.valueAsNumber / 2) || 0));
        const value = button.dataset.targetAction === 'half' ? half : max;
        if (!Number.isFinite(value) || input.value === String(value)) return;
        input.value = String(value);
        notifyNumberEdit(input);
      });
    }
  }
  updateTargetActionLabels();
}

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
  notifyNumberEdit(t);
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


/* --- 就地切换语言（不刷新页面） --- */
window.addEventListener('sgm:langchange', () => {
  updateTargetActionLabels();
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
  // app-export.js loads after this file; an early language pack fetch can fire
  // sgm:langchange before its functions exist, and the export dialog is closed then.
  if (typeof updateExportControls === 'function') {
    updateExportControls();
    updateExportHint();
  }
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


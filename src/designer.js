/*
 * src/designer.js — OC Custom Card Creator (自定义卡面).
 * Builds a synthetic Lv.1 white-board variant from the chosen fighter, tier,
 * element and base ATK/HP, then renders the holographic card locally.
 * Nothing here touches the solver or the official variant slots.
 */
(function () {
  'use strict';

  const api = window.SGM_NATIVE_CARD;
  const designer = window.SGM_CARD_DESIGN;
  const Locale = window.SGM_LOCALES;
  const allVariants = typeof VARIANTS !== 'undefined' ? VARIANTS.slice() : [];
  const ELEM_ZH = { light: '光', dark: '暗', fire: '火', water: '水', wind: '风', neutral: '无' };
  const TIER_META = [
    { name: '铜卡', medal: 'BronzeLevel.png', atk: [49, 95], hp: [300, 500], atkMid: 72, hpMid: 400 },
    { name: '银卡', medal: 'SilverLevel.png', atk: [104, 198], hp: [567, 1155], atkMid: 150, hpMid: 860 },
    { name: '金卡', medal: 'GoldLevel.png', atk: [218, 415], hp: [1191, 2426], atkMid: 316, hpMid: 1808 },
    { name: '钻卡', medal: 'DiamondLevel.png', atk: [457, 872], hp: [2501, 5094], atkMid: 664, hpMid: 3798 },
  ];
  const LAYER_DEFS = [
    { key: 'bg',          label: '底纹背景', z: 'Z1 · 全息层' },
    { key: 'topFrame',    label: '顶部外框', z: 'Z2 · 金属框' },
    { key: 'portrait',    label: '角色立绘', z: 'Z3 · 主体' },
    { key: 'bottomFrame', label: '底部铭牌', z: 'Z4 · 骷髅铭牌' },
    { key: 'badges',      label: '属性/等级', z: 'Z5 · 徽章' },
    { key: 'text',        label: '战力文字', z: 'Z6 · 浮雕字' },
  ];
  const DRAFT_KEY = 'sgm_oc_draft_v1';
  const DEFAULT_SERIAL = 'OC · CUSTOM';

  let LANG = Locale.initial();
  let languageRequest = 0;
  const t = (key, ...args) => Locale.fill(
    window.SGM_DESIGNER_I18N.text(key, LANG) ?? window.SGM_GALLERY_I18N.text(key, LANG)
      ?? window.SGM_LAYER_I18N.text(key, LANG) ?? key,
    args
  );
  const formatNumber = value => value.toLocaleString(Locale.langTag(LANG));
  const defaultName = () => t('自创变体');

  // Capture only the shipped labels, once. Never traverse a draft, a generated
  // character option, the language picker or a live status after it is rendered.
  function collectLabels() {
    const labels = [];
    for (const root of document.querySelectorAll('header, #designerShell')) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.parentElement.closest('#themeBtn,#langBtn,#stBtnFlip,#stBtnSaveGif,.oc-ref-stat')) continue;
        const original = node.data;
        const key = original.trim();
        if (/\p{Script=Han}/u.test(key)) {
          labels.push(() => {
            const value = key === '满技能树 · 钻 60 级最终数值' ? t(key, t('钻卡')) : t(key);
            node.data = original.replace(key, () => value);
          });
        }
      }
      for (const elem of root.querySelectorAll('[aria-label],[placeholder],[data-tip]')) {
        for (const attr of ['aria-label', 'placeholder', 'data-tip']) {
          const key = elem.getAttribute(attr);
          if (key && /\p{Script=Han}/u.test(key)) labels.push(() => elem.setAttribute(attr, t(key)));
        }
      }
    }
    return () => labels.forEach(render => render());
  }
  const translateLabels = collectLabels();

  // Theme sync matching the rest of the site.
  const themeBtn = document.getElementById('themeBtn');
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  let themePreference;
  try { themePreference = localStorage.getItem('sgm_theme'); } catch {}
  const preferredTheme = () => ['light', 'dark'].includes(themePreference)
    ? themePreference : systemTheme.matches ? 'dark' : 'light';
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    if (themeBtn) {
      const label = t(theme === 'dark' ? '浅色模式' : '深色模式');
      themeBtn.setAttribute('aria-pressed', String(theme === 'dark'));
      themeBtn.setAttribute('aria-label', label);
      themeBtn.title = label;
    }
  }
  applyTheme(preferredTheme());
  systemTheme.addEventListener('change', () => applyTheme(preferredTheme()));
  themeBtn?.addEventListener('click', () => {
    themePreference = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(themePreference);
    try { localStorage.setItem('sgm_theme', themePreference); } catch {}
  });

  const $ = (id) => document.getElementById(id);
  const relightEl = $('studioRelight');
  const statusPill = $('stStatusPill');
  const lightPad = $('stLightPad');
  const lightOrb = $('stLightOrb');
  const layerGrid = $('stLayerGrid');
  const studioFlip = $('stBtnFlip');
  const designFields = $('stDesignFields');
  const notice = $('stDesignNotice');
  const artFile = $('stDesignFile');
  const designInputs = [...document.querySelectorAll('[data-design]')];
  const studioFrontExports = ['stBtnSave2D', 'stBtnSaveGbuf'].map(id => $(id));
  const studio3DExport = $('stBtnSave3D');
  const gifButton = $('stBtnSaveGif');
  let showingBack = false;
  let noticeKey = '空白 OC 卡面：上传立绘或调整数值后即可导出，图片仅留在本机。';
  function setNotice(key) {
    noticeKey = key;
    notice.textContent = t(key);
  }
  const backSave = $('stBtnSaveBack');
  let gifJob;

  const charInfoMap = new Map();
  for (const v of allVariants) {
    if (!charInfoMap.has(v.ch)) charInfoMap.set(v.ch, { ch: v.ch, chCN: v.chCN || v.ch, chEN: v.chEN || '' });
  }

  function setStudioPressed(button, on) {
    if (!button) return;
    button.classList.toggle('active', on);
    button.setAttribute('aria-pressed', String(on));
  }
  const studioPressables = document.querySelectorAll(
    'button[data-lmode], #stTierGrid button[data-tier], #stElemGrid button[data-elem]'
  );
  for (const button of studioPressables) setStudioPressed(button, button.classList.contains('active'));

  const studio = {
    ch: '',
    design: null,
    targetTier: 3,
    targetElement: 'light',
    level: 60,
    fullTree: true,
    marqueeLevel: 11,
    prestigeLevel: 100,
    compactScore: true,
    lang: LANG,
    autoName: true,
    colorizeBg: true,
    ocBaseAtk: 664,
    ocBaseHp: 3798,
    atkTouched: false,
    hpTouched: false,
    backWatermark: '',
    backSerial: DEFAULT_SERIAL,
    visibleLayers: { bg: true, topFrame: true, portrait: true, bottomFrame: true, badges: true, text: true },
    visibleParts: {},
    isAtomicDiamond: false,
    lightMode: 'follow',
    orbitRaf: 0,
    latest: null,
    backCanvas: null,
    error: '',
    seq: 0,
  };

  function defaultWatermark() {
    try { return localStorage.getItem('sgm_export_watermark') || 'SGM Build Optimizer'; }
    catch { return 'SGM Build Optimizer'; }
  }

  function defaultDesign(overrides = {}) {
    return {
      ...designer.clean({ blank: true, name: defaultName(), ...overrides }),
      image: null,
      photo: null,
    };
  }

  function currentOcVariant() {
    const info = charInfoMap.get(studio.ch) || { ch: studio.ch, chCN: studio.ch, chEN: studio.ch };
    const name = (studio.design?.name || '').trim() || defaultName();
    return {
      id: '',
      ch: info.ch,
      chCN: info.chCN,
      chEN: info.chEN,
      cn: name,
      en: name,
      tier: studio.targetTier,
      element: studio.targetElement,
      atk: studio.ocBaseAtk,
      hp: studio.ocBaseHp,
    };
  }

  function clampNumber(value, low, high, fallback) {
    return Number.isFinite(value) ? Math.max(low, Math.min(high, Math.round(value))) : fallback;
  }

  // === Draft persistence (text and numbers only; artwork stays in memory) ===
  function readDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return data && typeof data === 'object' ? data : null;
    } catch { return null; }
  }

  function writeDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        ch: studio.ch,
        name: studio.autoName ? '' : studio.design?.name || '',
        tier: studio.targetTier,
        element: studio.targetElement,
        atk: studio.ocBaseAtk,
        hp: studio.ocBaseHp,
        zoom: studio.design?.zoom,
        angle: studio.design?.angle,
        x: studio.design?.x,
        y: studio.design?.y,
        frame: studio.design?.frame,
        score: studio.design?.score || 0,
        energy: studio.design?.energy || 0,
        watermark: studio.backWatermark,
        serial: studio.backSerial,
      }));
    } catch {}
  }

  function applyInitialState() {
    const draft = readDraft();
    const chars = [...charInfoMap.keys()];
    studio.ch = chars[0] || '';
    studio.design = defaultDesign();
    studio.backWatermark = defaultWatermark();
    if (draft) {
      if (charInfoMap.has(draft.ch)) studio.ch = draft.ch;
      if (Number.isInteger(draft.tier) && draft.tier >= 0 && draft.tier <= 3) studio.targetTier = draft.tier;
      if (ELEM_ZH[draft.element]) studio.targetElement = draft.element;
      studio.autoName = !(typeof draft.name === 'string' && draft.name.trim());
      studio.design = defaultDesign({
        name: studio.autoName ? defaultName() : draft.name,
        zoom: draft.zoom, angle: draft.angle, x: draft.x, y: draft.y,
        frame: draft.frame, score: draft.score, energy: draft.energy,
      });
      if (Number.isFinite(draft.atk)) {
        studio.ocBaseAtk = clampNumber(draft.atk, 1, 9999, TIER_META[studio.targetTier].atkMid);
        studio.atkTouched = true;
      }
      if (Number.isFinite(draft.hp)) {
        studio.ocBaseHp = clampNumber(draft.hp, 1, 99999, TIER_META[studio.targetTier].hpMid);
        studio.hpTouched = true;
      }
      if (typeof draft.watermark === 'string' && draft.watermark) studio.backWatermark = draft.watermark;
      if (typeof draft.serial === 'string' && draft.serial) studio.backSerial = draft.serial;
    }
    if (!studio.atkTouched) studio.ocBaseAtk = TIER_META[studio.targetTier].atkMid;
    if (!studio.hpTouched) studio.ocBaseHp = TIER_META[studio.targetTier].hpMid;
    studio.level = Math.min(studio.level, api.TIER_MAX_LEVEL[studio.targetTier]);
  }

  function buildCharSelect() {
    const select = $('designerChar');
    const names = Locale.game(LANG)?.characters;
    const english = Locale.game('en').characters;
    select.replaceChildren();
    for (const info of charInfoMap.values()) {
      const name = LANG === 'zh' ? info.chCN : names?.[info.ch] || english[info.ch] || info.chCN;
      select.append(new Option(name, info.ch));
    }
    select.value = studio.ch;
  }

  // === Compact readouts ===
  function updateRangeHint() {
    const hint = $('ocRangeHint');
    if (!hint) return;
    const meta = TIER_META[studio.targetTier];
    const outAtk = studio.ocBaseAtk < meta.atk[0] || studio.ocBaseAtk > meta.atk[1];
    const outHp = studio.ocBaseHp < meta.hp[0] || studio.ocBaseHp > meta.hp[1];
    hint.textContent = outAtk || outHp
      ? t('当前数值超出官方{0} Lv.1 参考区间（仍可自由创作）', t(meta.name))
      : '';
  }

  function updateMaxReadout() {
    const stats = api.computeFighterStats(currentOcVariant(), {
      targetTier: 3, level: 60, fullTree: true,
      marqueeLevel: studio.marqueeLevel, prestigeLevel: studio.prestigeLevel,
      isVariantDiamondBase: false,
    });
    $('ocMaxAtk').textContent = formatNumber(stats.atk);
    $('ocMaxHp').textContent = formatNumber(stats.hp);
    $('ocMaxFs').textContent = stats.fsExact;
    $('ocMaxBadge').textContent = `MA ${studio.marqueeLevel} · PA ${studio.prestigeLevel}`;
  }

  function syncTierRefs() {
    for (const row of document.querySelectorAll('#ocTierRefs [data-tier]')) {
      const on = Number(row.dataset.tier) === studio.targetTier;
      row.classList.toggle('active', on);
      row.setAttribute('aria-pressed', String(on));
    }
  }

  function updateStatusPill() {
    if (!statusPill) return;
    if (studio.latest && !relightEl.canRelight) {
      statusPill.textContent = t('当前设备暂未启用 WebGL · 显示原画');
      statusPill.hidden = false;
      return;
    }
    if (studio.error) {
      statusPill.textContent = t(studio.error);
      statusPill.hidden = false;
      return;
    }
    // A normal 3D preview needs no status text; keep the stage clean.
    statusPill.textContent = '';
    statusPill.hidden = true;
  }

  function syncDesignFields() {
    for (const input of designInputs) {
      const key = input.dataset.design;
      const value = studio.design?.[key];
      if (key === 'score') input.value = value ? String(value) : '';
      else if (input.type === 'number' || input.type === 'range') input.value = String(value ?? input.defaultValue);
      else input.value = value ?? '';
      showDesignNumber(input);
    }
    $('ocBaseAtk').value = String(studio.ocBaseAtk);
    $('ocBaseHp').value = String(studio.ocBaseHp);
    $('ocBackWatermark').value = studio.backWatermark;
    $('ocBackSerial').value = studio.backSerial;
  }

  function syncStudioUI() {
    for (const b of document.querySelectorAll('#stTierGrid button[data-tier]')) {
      setStudioPressed(b, Number(b.dataset.tier) === studio.targetTier);
    }
    for (const b of document.querySelectorAll('#stElemGrid button[data-elem]')) {
      setStudioPressed(b, b.dataset.elem === studio.targetElement);
    }
    const maxL = api.TIER_MAX_LEVEL[studio.targetTier];
    if (studio.level > maxL) studio.level = maxL;
    const slLvl = $('stSlLvl');
    slLvl.max = String(maxL);
    slLvl.value = String(studio.level);
    $('stValLvl').textContent = String(studio.level);
    $('stSlMA').value = String(studio.marqueeLevel);
    $('stValMA').textContent = `${studio.marqueeLevel} (+${studio.marqueeLevel}%)`;
    $('stSlPA').value = String(studio.prestigeLevel);
    const pa = studio.prestigeLevel;
    const pct = ((pa + (pa > 0 ? 9 : 0) + (pa > 99 ? 9 : 0)) / 10).toFixed(1);
    $('stValPA').textContent = `${pa} (+${pct}%)`;
    $('stChkTree').checked = studio.fullTree;
    $('stChkCompact').checked = studio.compactScore;
    $('stChkZh').checked = studio.lang === 'zh';
    $('stChkBgColor').checked = studio.colorizeBg;
    $('designerChar').value = studio.ch;
    $('ocBaseAtk').value = String(studio.ocBaseAtk);
    $('ocBaseHp').value = String(studio.ocBaseHp);
    $('ocBackWatermark').value = studio.backWatermark;
    $('ocBackSerial').value = studio.backSerial;
    updateRangeHint();
    updateMaxReadout();
    syncTierRefs();
    updateStatusPill();
  }

  function renderLayerStrip(layers) {
    if (!layerGrid || !layers) return;
    layerGrid.innerHTML = '';
    if (studio.isAtomicDiamond && layers.atomicParts && Array.isArray(api.ATOMIC_DIAMOND_PARTS)) {
      for (const def of api.ATOMIC_DIAMOND_PARTS) {
        const on = studio.visibleParts[def.key] !== false;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'layer-card' + (on ? '' : ' off');
        btn.dataset.part = def.key;
        btn.setAttribute('aria-pressed', String(on));
        btn.title = t(on ? '隐藏 {0}' : '显示 {0}', t(def.group) + ' · ' + t(def.label));
        const thumbWrap = document.createElement('div');
        thumbWrap.className = 'layer-thumb';
        const srcC = layers.atomicParts[def.key];
        if (srcC) {
          const tc = document.createElement('canvas');
          tc.width = 118;
          tc.height = 151;
          tc.getContext('2d').drawImage(srcC, 0, 0, tc.width, tc.height);
          thumbWrap.appendChild(tc);
        }
        const meta = document.createElement('div');
        meta.className = 'layer-meta';
        const zStr = (def.z >= 0 ? '+' : '') + def.z.toFixed(2);
        meta.innerHTML = `<span>${on ? '●' : '○'} ${t(def.label)}</span><span class="layer-z">Z${zStr}</span>`;
        btn.append(thumbWrap, meta);
        layerGrid.appendChild(btn);
      }
      return;
    }
    for (const def of LAYER_DEFS) {
      const on = studio.visibleLayers[def.key] !== false;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'layer-card' + (on ? '' : ' off');
      btn.dataset.layer = def.key;
      btn.setAttribute('aria-pressed', String(on));
      btn.title = t(on ? '隐藏 {0}' : '显示 {0}', t(def.label));
      const thumbWrap = document.createElement('div');
      thumbWrap.className = 'layer-thumb';
      const srcC = layers[def.key];
      if (srcC) {
        const tc = document.createElement('canvas');
        tc.width = 118;
        tc.height = 151;
        tc.getContext('2d').drawImage(srcC, 0, 0, tc.width, tc.height);
        thumbWrap.appendChild(tc);
      }
      const meta = document.createElement('div');
      meta.className = 'layer-meta';
      meta.innerHTML = `<span>${on ? '●' : '○'} ${t(def.label)}</span><span class="layer-z">${def.z.split(' ')[0]}</span>`;
      btn.append(thumbWrap, meta);
      layerGrid.appendChild(btn);
    }
  }

  // The back face rotates 180° about Y. Mirror only coverage, never
  // the readable labels, so asymmetric artwork aligns in physical space.
  function mirrorCardContour(source) {
    const mask = document.createElement('canvas');
    mask.width = source.width;
    mask.height = source.height;
    const ctx = mask.getContext('2d');
    ctx.translate(mask.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(source, 0, 0);
    ctx.resetTransform();
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, mask.width, mask.height);
    return mask;
  }

  async function rebuildStudio() {
    const seq = ++studio.seq;
    const variant = currentOcVariant();
    const res = await api.renderModularNativeCard({
      variant,
      design: studio.design,
      targetTier: studio.targetTier,
      targetElement: studio.targetElement,
      level: studio.level,
      fullTree: studio.fullTree,
      marqueeLevel: studio.marqueeLevel,
      prestigeLevel: studio.prestigeLevel,
      compactScore: studio.compactScore,
      lang: studio.lang,
      colorizeBg: studio.colorizeBg,
      visibleLayers: studio.visibleLayers,
      visibleParts: studio.targetTier === 3 ? studio.visibleParts : null,
      isVariantDiamondBase: false,
      scale: 2,
    });
    if (seq !== studio.seq) return;
    studio.error = '';
    const useAtomic = Boolean(studio.targetTier === 3 && res.layers.atomicParts && typeof api.buildAtomicDiamondAtlas === 'function');
    studio.isAtomicDiamond = useAtomic;
    const built = api.buildModularCardGBuffer(res.canvas, res.layers, {
      qW: 720, qH: 960, visibleLayers: studio.visibleLayers, transparentFront: true,
    });
    // Q4 has independent mask channels; JPEG chroma subsampling mixes them.
    const gbufUrl = built.gbufCanvas.toDataURL('image/png');
    const png2dUrl = built.albedoCanvas.toDataURL('image/png');
    const preview = document.querySelector('#stDesignPreview img');
    if (preview) preview.src = png2dUrl;
    const backContour = mirrorCardContour(built.albedoCanvas);
    const layersRef = typeof WeakRef === 'function' ? new WeakRef(res.layers) : null;
    studio.latest = { gbufUrl, png2dUrl, layersRef, backContour };
    relightEl.setBackContour(backContour.toDataURL('image/png'));
    relightEl.removeAttribute('back-src');
    scheduleBackRender();
    for (const button of studioFrontExports) button.disabled = false;

    relightEl.setAttribute('front-src', png2dUrl);
    if (relightEl.getAttribute('src') === gbufUrl && loadedStudioSource === gbufUrl) gifButton.disabled = studio3DExport.disabled = false;
    else relightEl.setAttribute('src', gbufUrl);
    const focusedLayer = layerGrid.contains(document.activeElement) ? document.activeElement : null;
    const layerId = focusedLayer?.dataset.layer;
    const partId = focusedLayer?.dataset.part;
    renderLayerStrip(res.layers);
    if (focusedLayer) [...layerGrid.querySelectorAll('button')].find(btn =>
      (layerId && btn.dataset.layer === layerId) || (partId && btn.dataset.part === partId)
    )?.focus({ preventScroll: true });
    updateStatusPill();
  }

  let stTimer = null;
  function requestStudioPreview() {
    const request = studio.seq + 1;
    rebuildStudio().catch(() => {
      if (studio.seq !== request) return;
      invalidateFrontPreview();
      studio.error = '预览加载失败，请调整设置后重试。';
      updateStatusPill();
    });
  }

  function invalidateFrontPreview() {
    gifJob?.stop();
    ++studio.seq;
    studio.latest = null;
    invalidateBackRender();
    for (const button of [...studioFrontExports, studio3DExport, gifButton]) button.disabled = true;
  }

  function scheduleStudio() {
    invalidateFrontPreview();
    writeDraft();
    clearTimeout(stTimer);
    stTimer = setTimeout(requestStudioPreview, 35);
  }

  let loadedStudioSource = null;
  relightEl.shadowRoot?.querySelector('canvas')?.addEventListener('webglcontextlost', () => {
    loadedStudioSource = null;
    gifJob?.stop();
    gifButton.disabled = studio3DExport.disabled = true;
  });
  relightEl.addEventListener('load', () => {
    loadedStudioSource = relightEl.getAttribute('src');
    if (studio.latest) {
      gifButton.disabled = studio3DExport.disabled = false;
      updateStatusPill();
    }
  });
  relightEl.addEventListener('facechange', ({ detail }) => {
    showingBack = Boolean(detail?.showingBack);
    studioFlip.textContent = t(showingBack ? '翻回正面' : '翻转卡片');
  });

  // === Card back (preview + PNG export) ===
  let backRenderTimer;
  let backRenderId = 0;

  function invalidateBackRender() {
    clearTimeout(backRenderTimer);
    backSave.disabled = true;
    studio.backCanvas = null;
    return ++backRenderId;
  }

  function scheduleBackRender() {
    const request = invalidateBackRender();
    if (studio.latest?.backContour) backRenderTimer = setTimeout(() => renderStudioBack(request), 60);
  }

  async function renderStudioBack(request = invalidateBackRender()) {
    const backApi = window.SGM_CARD_BACK;
    const front = studio.latest;
    if (!backApi || !front?.backContour) return;
    const variant = currentOcVariant();
    try {
      const canvas = await backApi.renderCardBackCanvas({
        variant,
        build: {
          source: 'base',
          tree: studio.fullTree,
          noCritTree: false,
          moves: Array.from({ length: 5 }, () => ({ moveId: null, substats: [] })),
          guest: { moveId: null, substats: [] },
          watermark: studio.backWatermark,
          serial: studio.backSerial,
          easterEgg: '',
        },
        backStyle: 'gemini',
        design: studio.design,
        charCn: variant.chCN,
        lang: LANG,
        contour: front.backContour,
        cardState: {
          targetTier: studio.targetTier,
          level: studio.level,
          fullTree: studio.fullTree,
          noCritTree: false,
          isVariantDiamondBase: false,
        },
      });
      if (request !== backRenderId || front !== studio.latest) return;
      const backImage = relightEl.shadowRoot?.querySelector('[part=back-image]');
      if (backImage) backImage.alt = canvas.ariaLabel || t('卡背属性');
      relightEl.setAttribute('back-src', canvas.toDataURL('image/png'));
      studio.backCanvas = canvas;
      backSave.disabled = false;
    } catch {
      if (request !== backRenderId) return;
      relightEl.removeAttribute('back-src');
    }
  }

  // === Spotlight rig ===
  function stopOrbitLight() {
    if (studio.orbitRaf) { cancelAnimationFrame(studio.orbitRaf); studio.orbitRaf = 0; }
  }
  function startOrbitLight() {
    stopOrbitLight();
    const t0 = performance.now();
    function tick(now) {
      if (studio.lightMode !== 'orbit') { studio.orbitRaf = 0; return; }
      const ang = (now - t0) * 0.0014;
      const lx = Math.cos(ang) * 1.15;
      const ly = Math.sin(ang * 0.85) * 1.05;
      if (typeof relightEl.setLightPosition === 'function') relightEl.setLightPosition(lx, ly);
      if (lightOrb) {
        lightOrb.style.left = `${50 + (lx / 1.5) * 42}%`;
        lightOrb.style.top = `${50 - (ly / 1.5) * 42}%`;
      }
      studio.orbitRaf = requestAnimationFrame(tick);
    }
    studio.orbitRaf = requestAnimationFrame(tick);
  }
  function setManualLight(nx, ny) {
    nx = Math.max(0, Math.min(1, nx));
    ny = Math.max(0, Math.min(1, ny));
    lightOrb.style.left = `${nx * 100}%`;
    lightOrb.style.top = `${ny * 100}%`;
    studio.lightMode = 'manual';
    stopOrbitLight();
    document.querySelectorAll('#stLightModeSeg button').forEach(b => setStudioPressed(b, b.dataset.lmode === 'manual'));
    if (typeof relightEl.setLightPosition === 'function') relightEl.setLightPosition((nx - .5) * 3, (.5 - ny) * 3);
  }
  function updateLightPadFromEvent(e) {
    const r = lightPad.getBoundingClientRect();
    if (r.width && r.height) setManualLight((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  }
  lightPad.addEventListener('keydown', event => {
    const step = event.shiftKey ? .16 : .04;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (event.key === 'Home') {
      event.preventDefault();
      setManualLight(.5, .5);
    } else if (moves[event.key]) {
      event.preventDefault();
      const [dx, dy] = moves[event.key];
      setManualLight((parseFloat(lightOrb.style.left || '68') / 100) + dx,
        (parseFloat(lightOrb.style.top || '28') / 100) + dy);
    }
  });
  let padDrag = false;
  lightPad.addEventListener('pointerdown', (e) => { padDrag = true; lightPad.setPointerCapture(e.pointerId); updateLightPadFromEvent(e); });
  lightPad.addEventListener('pointermove', (e) => { if (padDrag) updateLightPadFromEvent(e); });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    lightPad.addEventListener(event, () => { padDrag = false; });
  }
  $('stLightModeSeg').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-lmode]');
    if (!btn) return;
    studio.lightMode = btn.dataset.lmode;
    document.querySelectorAll('#stLightModeSeg button').forEach(b => setStudioPressed(b, b === btn));
    if (studio.lightMode === 'orbit') startOrbitLight();
    else {
      stopOrbitLight();
      if (studio.lightMode === 'follow' && typeof relightEl.setLightPosition === 'function') {
        relightEl.setLightPosition(null, null, 1.25, false);
      }
    }
  });

  const shaderSliders = [];
  function bindShaderSlider(slId, valId, attr, fmt) {
    const slider = $(slId);
    shaderSliders.push(slider);
    slider.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      $(valId).textContent = fmt(v);
      relightEl.setAttribute(attr, String(v));
    });
  }
  bindShaderSlider('stSlDepth',  'stValDepth',  'depth',           v => v.toFixed(3));
  bindShaderSlider('stSlNormal', 'stValNormal', 'normal-scale',    v => v.toFixed(2));
  bindShaderSlider('stSlLight',  'stValLight',  'light-intensity', v => v.toFixed(2));
  bindShaderSlider('stSlMetal',  'stValMetal',  'metallic',        v => v.toFixed(2));
  bindShaderSlider('stSlFoil',   'stValFoil',   'foil',            v => v.toFixed(2));
  bindShaderSlider('stSlEtch',   'stValEtch',   'etch',            v => v.toFixed(2));
  bindShaderSlider('stSlShadow', 'stValShadow', 'shadow',          v => v.toFixed(2));
  function resetShaderParams() {
    for (const slider of shaderSliders) {
      slider.value = slider.defaultValue;
      slider.dispatchEvent(new Event('input'));
    }
    relightEl.setAttribute('back-style', 'gemini');
    scheduleBackRender();
    relightEl.setAttribute('spin-mode', 'none');
    relightEl.setAttribute('loupe', 'false');
    studio.lightMode = 'follow';
    stopOrbitLight();
    if (typeof relightEl.setLightPosition === 'function') relightEl.setLightPosition(null, null, 1.25, false);
    document.querySelectorAll('#stLightModeSeg button').forEach(b => setStudioPressed(b, b.dataset.lmode === 'follow'));
    if (lightOrb) { lightOrb.style.left = '68%'; lightOrb.style.top = '28%'; }
    updateStatusPill();
  }
  $('stBtnResetShader').addEventListener('click', resetShaderParams);

  // === Identity, tier, element and Lv.1 stats ===
  $('designerChar').addEventListener('change', (e) => {
    studio.ch = e.target.value;
    writeDraft();
    updateMaxReadout();
    scheduleStudio();
  });

  function setTier(tier, { resetStats = false } = {}) {
    const meta = TIER_META[tier];
    // Moving from a maxed tier to a higher one restores the new ceiling.
    const wasAtMax = studio.level >= api.TIER_MAX_LEVEL[studio.targetTier];
    studio.targetTier = tier;
    if (resetStats || !studio.atkTouched) studio.ocBaseAtk = meta.atkMid;
    if (resetStats || !studio.hpTouched) studio.ocBaseHp = meta.hpMid;
    if (resetStats) { studio.atkTouched = false; studio.hpTouched = false; }
    studio.level = wasAtMax ? api.TIER_MAX_LEVEL[tier] : Math.min(studio.level, api.TIER_MAX_LEVEL[tier]);
    syncStudioUI();
    scheduleStudio();
  }

  $('stTierGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-tier]');
    if (!btn) return;
    setTier(Number(btn.dataset.tier));
  });
  $('ocTierRefs').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-tier]');
    if (!btn) return;
    setTier(Number(btn.dataset.tier), { resetStats: true });
  });
  $('stElemGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-elem]');
    if (!btn) return;
    studio.targetElement = btn.dataset.elem;
    syncStudioUI();
    scheduleStudio();
  });

  $('ocBaseAtk').addEventListener('input', (e) => {
    const n = e.target.valueAsNumber;
    if (Number.isFinite(n)) studio.ocBaseAtk = clampNumber(n, 1, 9999, studio.ocBaseAtk);
    studio.atkTouched = true;
    updateRangeHint();
    updateMaxReadout();
    writeDraft();
    scheduleStudio();
  });
  $('ocBaseHp').addEventListener('input', (e) => {
    const n = e.target.valueAsNumber;
    if (Number.isFinite(n)) studio.ocBaseHp = clampNumber(n, 1, 99999, studio.ocBaseHp);
    studio.hpTouched = true;
    updateRangeHint();
    updateMaxReadout();
    writeDraft();
    scheduleStudio();
  });

  // === Growth, badges and back print ===
  $('stSlLvl').addEventListener('input', (e) => {
    studio.level = Number(e.target.value);
    $('stValLvl').textContent = String(studio.level);
    scheduleStudio();
  });
  for (const [id, field] of [['stSlMA', 'marqueeLevel'], ['stSlPA', 'prestigeLevel']]) {
    $(id).addEventListener('input', e => {
      studio[field] = Number(e.target.value);
      syncStudioUI();
      scheduleStudio();
    });
  }
  $('stChkTree').addEventListener('change', (e) => { studio.fullTree = e.target.checked; scheduleStudio(); });
  $('stChkCompact').addEventListener('change', (e) => { studio.compactScore = e.target.checked; scheduleStudio(); });
  $('stChkZh').addEventListener('change', (e) => { studio.lang = e.target.checked ? 'zh' : (LANG === 'zh' ? 'en' : LANG); scheduleStudio(); });
  $('stChkBgColor').addEventListener('change', (e) => { studio.colorizeBg = e.target.checked; scheduleStudio(); });
  $('ocBackWatermark').addEventListener('input', (e) => {
    studio.backWatermark = e.target.value;
    writeDraft();
    scheduleBackRender();
  });
  $('ocBackSerial').addEventListener('input', (e) => {
    studio.backSerial = e.target.value;
    writeDraft();
    scheduleBackRender();
  });

  layerGrid.addEventListener('click', (e) => {
    const card = e.target.closest('button[data-part], button[data-layer]');
    if (!card) return;
    if (card.dataset.part) {
      const pk = card.dataset.part;
      studio.visibleParts[pk] = studio.visibleParts[pk] === false ? true : false;
      scheduleStudio();
      return;
    }
    const key = card.dataset.layer;
    studio.visibleLayers[key] = !studio.visibleLayers[key];
    scheduleStudio();
  });
  $('stBtnAllLayers').addEventListener('click', () => {
    studio.visibleLayers = { bg: true, topFrame: true, portrait: true, bottomFrame: true, badges: true, text: true };
    studio.visibleParts = {};
    scheduleStudio();
  });
  studioFlip.addEventListener('click', () => {
    if (typeof relightEl.flip === 'function') relightEl.flip();
  });

  // === Portrait and layout ===
  function readDesignValues() {
    const values = { ...(studio.design || {}) };
    for (const input of designInputs) {
      const key = input.dataset.design;
      values[key] = input.type === 'number' || input.type === 'range' ? input.valueAsNumber : input.value;
      showDesignNumber(input);
    }
    return values;
  }

  function syncDesignFromInputs() {
    const values = readDesignValues();
    studio.design = {
      ...designer.clean({ ...values, blank: studio.design?.blank === true }),
      image: studio.design?.image || null,
      photo: studio.design?.photo || null,
    };
    updateMaxReadout();
    scheduleStudio();
  }

  function showDesignNumber(input) {
    if (input.type !== 'range') return;
    const span = input.previousElementSibling;
    if (span) span.textContent = input.value + (input.dataset.design === 'angle' ? '°' : '%');
  }

  // A user may intentionally enter the same text as a translated default.
  $('ocVariantName').addEventListener('input', () => { studio.autoName = false; });
  for (const input of designInputs) {
    input.addEventListener('input', () => syncDesignFromInputs());
    input.addEventListener('change', () => syncDesignFromInputs());
  }
  $('stDesignPreview').onclick = () => {
    $('stWorkspacePreview').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  artFile.onchange = async () => {
    const file = artFile.files[0];
    if (!file) return;
    designFields.disabled = true;
    setNotice('正在处理立绘…');
    try {
      const art = await designer.importArt(file);
      const values = readDesignValues();
      studio.design = { ...designer.clean({ ...values, blank: false }), image: art.image, photo: art.photo };
      setNotice('已载入立绘。');
      scheduleStudio();
    } catch {
      setNotice('无法读取，选择不超过 12 MB 的 PNG、JPEG 或 WebP。');
    } finally {
      designFields.disabled = false;
      artFile.value = '';
    }
  };
  $('stDesignBlank').onclick = () => {
    studio.design = { ...designer.clean({ ...readDesignValues(), blank: true }), image: null, photo: null };
    artFile.value = '';
    setNotice('已清空立绘，卡片保留框架与铭牌。');
    scheduleStudio();
  };
  $('stDesignCenter').onclick = () => {
    for (const input of designInputs) if (input.type === 'range') input.value = input.defaultValue;
    syncDesignFromInputs();
    setNotice('已重置立绘位置。');
  };
  $('stDesignReset').onclick = () => {
    studio.design = defaultDesign();
    studio.targetTier = 3;
    studio.targetElement = 'light';
    studio.ocBaseAtk = TIER_META[3].atkMid;
    studio.ocBaseHp = TIER_META[3].hpMid;
    studio.atkTouched = false;
    studio.hpTouched = false;
    studio.level = 60;
    studio.fullTree = true;
    studio.marqueeLevel = 11;
    studio.prestigeLevel = 100;
    studio.compactScore = true;
    studio.lang = LANG;
    studio.autoName = true;
    studio.colorizeBg = true;
    studio.backWatermark = defaultWatermark();
    studio.backSerial = DEFAULT_SERIAL;
    studio.visibleLayers = { bg: true, topFrame: true, portrait: true, bottomFrame: true, badges: true, text: true };
    studio.visibleParts = {};
    try { localStorage.removeItem(DRAFT_KEY); } catch {}
    artFile.value = '';
    syncDesignFields();
    syncStudioUI();
    setNotice('已重置工作台。');
    scheduleStudio();
  };

  // === Exports ===
  function triggerDownload(href, filename) {
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.click();
  }
  gifButton.addEventListener('click', () => {
    if (gifJob) return gifJob.stop();
    if (!studio.latest || !relightEl.canRelight) return;
    const filename = `sgm-oc-${studio.ch}-front.gif`;
    let capture, worker;
    const job = gifJob = { stop(message) {
      if (gifJob !== job) return;
      gifJob = null;
      worker?.terminate();
      capture?.release();
      gifButton.textContent = message || t('正面 GIF · 2D → 全息');
    } };
    const fail = () => job.stop(t('GIF 生成失败 · 重试'));
    try {
      capture = relightEl.captureFrontSequence(360, 480);
      worker = new Worker('./src/card-gif-worker.mjs', { type: 'module' });
      gifButton.textContent = t('取消 GIF · 准备中');
      worker.onerror = worker.onmessageerror = fail;
      worker.onmessage = ({ data }) => {
        if (gifJob !== job) return;
        try {
          if (data.bytes) {
            const url = URL.createObjectURL(new Blob([data.bytes], { type: 'image/gif' }));
            setTimeout(() => URL.revokeObjectURL(url), 30000);
            triggerDownload(url, filename);
            return job.stop();
          }
          const pixels = capture.render(data.t);
          worker.postMessage({ pixels }, [pixels.buffer]);
          if (data.progress !== undefined) gifButton.textContent = t('取消 GIF · {0}%', data.progress);
        } catch { fail(); }
      };
    } catch { fail(); }
  });
  $('stBtnSave2D').addEventListener('click', () => {
    if (!studio.latest) return;
    triggerDownload(studio.latest.png2dUrl, `sgm-oc-${studio.ch}-2d.png`);
  });
  backSave.addEventListener('click', () => {
    if (!studio.backCanvas) return;
    triggerDownload(studio.backCanvas.toDataURL('image/png'), `sgm-oc-${studio.ch}-back.png`);
  });
  $('stBtnSave3D').addEventListener('click', () => {
    if (!studio.latest) return;
    const url = typeof relightEl.captureSnapshot === 'function'
      ? relightEl.captureSnapshot('image/png', undefined, { width: 720, height: 960 })
      : relightEl.shadowRoot?.querySelector('canvas')?.toDataURL('image/png');
    if (url) triggerDownload(url, `sgm-oc-${studio.ch}-3d.png`);
  });
  $('stBtnSaveGbuf').addEventListener('click', () => {
    if (!studio.latest) return;
    triggerDownload(studio.latest.gbufUrl, `sgm-oc-${studio.ch}-gbuf.png`);
  });
  $('stExportMenu').addEventListener('click', event => {
    // GIF generation is cancellable. Keep the progress button reachable.
    if (gifButton.contains(event.target)) return;
    if (!event.target.closest('.studio-export-options button:enabled')) return;
    $('stExportMenu').open = false;
    $('stExportSummary').focus({ preventScroll: true });
  });

  // === Shared fixed tooltip for the icon chips ===
  const iconTooltip = $('iconTooltip');
  const LONG_PRESS_MS = 360;
  let tipTarget = null;
  let tipHideTimer = 0;
  let pressTimer = 0;
  let pressStart = null;
  let pressTarget = null;
  let suppressClick = false;

  function placeTooltip(target) {
    if (!iconTooltip) return;
    const box = target.getBoundingClientRect();
    const tip = iconTooltip.getBoundingClientRect();
    const above = box.top >= 40;
    const top = above ? box.top - tip.height - 7 : box.bottom + 7;
    const left = Math.max(8, Math.min(innerWidth - tip.width - 8, box.left + box.width / 2 - tip.width / 2));
    iconTooltip.style.top = `${Math.round(top)}px`;
    iconTooltip.style.left = `${Math.round(left)}px`;
  }
  function showTooltip(target) {
    if (!iconTooltip || !target?.dataset.tip) return;
    clearTimeout(tipHideTimer);
    tipTarget = target;
    iconTooltip.textContent = target.dataset.tip;
    iconTooltip.hidden = false;
    placeTooltip(target);
  }
  function hideTooltip() {
    clearTimeout(tipHideTimer);
    tipTarget = null;
    if (iconTooltip) iconTooltip.hidden = true;
  }
  function cancelPress() {
    clearTimeout(pressTimer);
    pressTimer = 0;
    pressTarget = null;
    pressStart = null;
  }

  document.addEventListener('pointerover', event => {
    if (event.pointerType === 'touch') return;
    const target = event.target.closest?.('[data-tip]');
    if (target && target !== tipTarget) showTooltip(target);
  });
  document.addEventListener('pointerout', event => {
    if (event.pointerType === 'touch') return;
    const target = event.target.closest?.('[data-tip]');
    if (!target) return;
    if (!event.relatedTarget || !target.contains(event.relatedTarget)) hideTooltip();
  });
  document.addEventListener('focusin', event => {
    const target = event.target.closest?.('[data-tip]');
    if (target?.matches(':focus-visible')) showTooltip(target);
  });
  document.addEventListener('focusout', event => {
    const target = event.target.closest?.('[data-tip]');
    if (target && target === tipTarget) hideTooltip();
  });
  document.addEventListener('pointerdown', event => {
    const target = event.target.closest?.('[data-tip]');
    if (event.pointerType !== 'touch' || !target) {
      if (!target) hideTooltip();
      return;
    }
    hideTooltip();
    cancelPress();
    pressTarget = target;
    pressStart = [event.clientX, event.clientY];
    pressTimer = setTimeout(() => {
      pressTimer = 0;
      if (!pressTarget) return;
      // The finger release must not also toggle the selector.
      suppressClick = true;
      showTooltip(pressTarget);
    }, LONG_PRESS_MS);
  });
  document.addEventListener('pointermove', event => {
    if (!pressTimer || !pressStart) return;
    if (Math.hypot(event.clientX - pressStart[0], event.clientY - pressStart[1]) > 10) cancelPress();
  });
  function endPress() {
    const shown = !pressTimer && Boolean(pressTarget);
    cancelPress();
    if (shown) tipHideTimer = setTimeout(hideTooltip, 1200);
  }
  document.addEventListener('pointerup', endPress);
  document.addEventListener('pointercancel', endPress);
  document.addEventListener('click', event => {
    if (!suppressClick) return;
    suppressClick = false;
    if (event.target.closest?.('[data-tip]')) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
  window.addEventListener('scroll', hideTooltip, true);
  for (const chip of document.querySelectorAll('.icon-chip')) {
    chip.addEventListener('contextmenu', event => event.preventDefault());
  }

  // Change the interface and rebuild only the preview: switching language
  // must not resave the draft, re-import artwork or reset controls.
  async function setLanguage(next, { boot = false } = {}) {
    const request = ++languageRequest;
    try {
      await Locale.load(next);
    } catch (error) {
      if (!boot) {
        // A failed choice can overtake the very first pack request.
        if (request === languageRequest && !$('designerChar').options.length) {
          await setLanguage(LANG, { boot: true });
        }
        throw error;
      }
      next = 'en'; // Keep the stored preference intact for the next online visit.
    }
    if (request !== languageRequest) return;
    LANG = next;
    if (!boot) Locale.persist(next);
    document.documentElement.lang = Locale.langTag(next);
    translateLabels();
    document.title = t('自定义卡面') + ' · ' + t('SGM 招式配点优化器');
    document.querySelector('meta[name="description"]').content = document.querySelector('header .sub').textContent;
    applyTheme(preferredTheme());
    hideTooltip();
    buildCharSelect();
    for (const row of document.querySelectorAll('#ocTierRefs [data-tier]')) {
      const meta = TIER_META[row.dataset.tier];
      const [atk, hp] = row.querySelectorAll('.oc-ref-stat');
      atk.textContent = t('攻') + ' ' + meta.atk.map(formatNumber).join('–');
      hp.textContent = t('血') + ' ' + meta.hp.map(formatNumber).join('–');
    }
    if (studio.autoName) $('ocVariantName').value = studio.design.name = defaultName();
    studio.lang = next;
    $('stChkZh').checked = next === 'zh';
    studioFlip.textContent = t(showingBack ? '翻回正面' : '翻转卡片');
    setNotice(noticeKey);
    updateMaxReadout();
    updateRangeHint();
    updateStatusPill();
    invalidateFrontPreview();
    gifButton.textContent = t('正面 GIF · 2D → 全息');
    window.dispatchEvent(new CustomEvent('sgm:langchange', { detail: { lang: next } }));
    // A failed language request must not cancel an already valid render.
    const preview = studio.seq;
    fontReady.then(() => {
      if (preview !== studio.seq) return;
      clearTimeout(stTimer);
      requestStudioPreview();
    });
  }

  const fontReady = Promise.all([
    document.fonts?.load('700 31px "Washington"').catch(() => {}),
    document.fonts?.ready || Promise.resolve(),
  ]);
  applyInitialState();
  syncDesignFields();
  syncStudioUI();
  Locale.bindPicker($('langBtn'), setLanguage, () => LANG);
  setLanguage(LANG, { boot: true });
})();

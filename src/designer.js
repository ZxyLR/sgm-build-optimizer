/*
 * src/designer.js — Standalone Custom Card Designer (自定义卡面).
 * One saved appearance per fighter, shared with the gallery preview and every
 * build export card. The solver input never reads anything from this page.
 */
(function () {
  'use strict';

  const api = window.SGM_NATIVE_CARD;
  const designer = window.SGM_CARD_DESIGN;
  const Locale = window.SGM_LOCALES;
  const allVariants = typeof VARIANTS !== 'undefined' ? VARIANTS.slice() : [];
  const TIER_ZH = ['铜', '银', '金', '钻'];
  const ELEM_ZH = { light: '光', dark: '暗', fire: '火', water: '水', wind: '风', neutral: '无' };
  const LAYER_DEFS = [
    { key: 'bg',          label: '底纹背景', z: 'Z1 · 全息层' },
    { key: 'topFrame',    label: '顶部外框', z: 'Z2 · 金属框' },
    { key: 'portrait',    label: '角色立绘', z: 'Z3 · 主体' },
    { key: 'bottomFrame', label: '底部铭牌', z: 'Z4 · 骷髅铭牌' },
    { key: 'badges',      label: '属性/等级', z: 'Z5 · 徽章' },
    { key: 'text',        label: '战力文字', z: 'Z6 · 浮雕字' },
  ];

  const LANG = Locale.initial();
  document.documentElement.lang = Locale.langTag(LANG);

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
      themeBtn.textContent = theme === 'dark' ? '浅色模式' : '深色模式';
      themeBtn.setAttribute('aria-pressed', String(theme === 'dark'));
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
  const studioFrontExports = ['stBtnSave2D', 'stBtnSaveGbuf'].map(id => $(id));
  const studio3DExport = $('stBtnSave3D');
  const gifButton = $('stBtnSaveGif');
  const gifLabel = gifButton.textContent;
  let gifJob;

  function setStudioPressed(button, on) {
    if (!button) return;
    button.classList.toggle('active', on);
    button.setAttribute('aria-pressed', String(on));
  }
  const studioPressables = document.querySelectorAll(
    'button[data-back], button[data-lmode], button[data-tier], button[data-elem], #stPresetMax, #stPresetNative'
  );
  for (const button of studioPressables) setStudioPressed(button, button.classList.contains('active'));

  const studio = {
    variant: null,
    design: null,
    targetTier: 3,
    targetElement: '',
    level: 60,
    fullTree: true,
    marqueeLevel: 11,
    prestigeLevel: 100,
    compactScore: true,
    lang: 'zh',
    colorizeBg: true,
    visibleLayers: { bg: true, topFrame: true, portrait: true, bottomFrame: true, badges: true, text: true },
    visibleParts: {},
    isAtomicDiamond: false,
    lightMode: 'follow',
    backStyle: 'gemini',
    orbitRaf: 0,
    latest: null,
    seq: 0,
    backCanvas: null,
    backBuild: null,
    backCatalog: null,
  };

  function updateStatusPill() {
    if (!statusPill) return;
    if (studio.latest && !relightEl.canRelight) {
      statusPill.textContent = '当前设备暂未启用 WebGL · 显示原画';
      statusPill.hidden = false;
      return;
    }
    // A normal 3D preview needs no status text; keep the stage clean.
    statusPill.textContent = '';
    statusPill.hidden = true;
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
        btn.title = `点击${on ? '隐藏' : '显示'}「${def.group} · ${def.label}」`;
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
        meta.innerHTML = `<span>${on ? '●' : '○'} ${def.label}</span><span class="layer-z">Z${zStr}</span>`;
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
      btn.title = `点击${on ? '隐藏' : '显示'}「${def.label}」图层`;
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
      meta.innerHTML = `<span>${on ? '●' : '○'} ${def.label}</span><span class="layer-z">${def.z.split(' ')[0]}</span>`;
      btn.append(thumbWrap, meta);
      layerGrid.appendChild(btn);
    }
  }

  function syncStudioUI() {
    document.querySelectorAll('#stTierGrid .sbtn').forEach(b => setStudioPressed(b, Number(b.dataset.tier) === studio.targetTier));
    document.querySelectorAll('#stElemGrid .sbtn').forEach(b => setStudioPressed(b, b.dataset.elem === studio.targetElement));
    document.querySelectorAll('#stBackGrid .sbtn').forEach(b => setStudioPressed(b, b.dataset.back === studio.backStyle));
    const maxL = api.TIER_MAX_LEVEL[studio.targetTier];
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
    updateStatusPill();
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
    if (!studio.variant) return;
    const seq = ++studio.seq;
    const res = await api.renderModularNativeCard({
      variant: studio.variant,
      design: studio.design,
      targetTier: studio.targetTier,
      targetElement: studio.targetElement || null,
      level: studio.level,
      fullTree: studio.fullTree,
      marqueeLevel: studio.marqueeLevel,
      prestigeLevel: studio.prestigeLevel,
      compactScore: studio.compactScore,
      lang: studio.lang,
      colorizeBg: studio.colorizeBg,
      visibleLayers: studio.visibleLayers,
      visibleParts: studio.targetTier === 3 ? studio.visibleParts : null,
      scale: 2,
    });
    if (seq !== studio.seq) return;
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

    $('stFS').textContent = res.stats.fsExact;
    $('stATK').textContent = res.stats.atk.toLocaleString('en-US');
    $('stHP').textContent = res.stats.hp.toLocaleString('en-US');
    updateStatusPill();
  }

  let stTimer = null;
  function requestStudioPreview() {
    const request = studio.seq + 1;
    rebuildStudio().catch(() => {
      if (studio.seq !== request) return;
      invalidateFrontPreview();
      statusPill.hidden = false;
      statusPill.textContent = '预览加载失败，请重新选择变体或调整设置后重试。';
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
    studioFlip.textContent = detail?.showingBack ? '翻回正面' : '翻转卡片';
  });

  // === Saved build card back (preview + PNG export) ===
  let backRenderTimer;
  let backRenderId = 0;
  let backLoadId = 0;
  const backSave = $('stBtnSaveBack');

  function invalidateBackRender() {
    clearTimeout(backRenderTimer);
    backSave.disabled = true;
    studio.backCanvas = null;
    return ++backRenderId;
  }

  function resetStudioBack() {
    ++backLoadId;
    invalidateBackRender();
    studio.backBuild = null;
    relightEl.removeAttribute('back-src');
  }

  function scheduleBackRender() {
    const request = invalidateBackRender();
    if (studio.backBuild && studio.latest?.backContour) backRenderTimer = setTimeout(() => renderStudioBack(request), 60);
  }

  async function renderStudioBack(request = invalidateBackRender()) {
    const backApi = window.SGM_CARD_BACK;
    const front = studio.latest;
    if (!backApi || !studio.variant || !studio.backBuild || !front?.backContour) return;
    try {
      const canvas = await backApi.renderCardBackCanvas({
        variant: studio.variant, build: studio.backBuild, backStyle: studio.backStyle,
        design: { ...studio.design, element: studio.targetElement },
        charCn: studio.variant.chCN || '', contour: front.backContour,
        cardState: {
          targetTier: studio.targetTier,
          level: studio.level,
          fullTree: studio.backBuild?.source === 'optimizer'
            ? (studio.backBuild.tree !== false && studio.fullTree) : studio.fullTree,
          noCritTree: Boolean(studio.backBuild?.noCritTree),
        },
      });
      if (request !== backRenderId || front !== studio.latest) return;
      const backImage = relightEl.shadowRoot?.querySelector('[part=back-image]');
      if (backImage) backImage.alt = canvas.ariaLabel || '卡背属性';
      relightEl.setAttribute('back-src', canvas.toDataURL('image/png'));
      studio.backCanvas = canvas;
      backSave.disabled = false;
    } catch {
      if (request !== backRenderId) return;
      relightEl.removeAttribute('back-src');
    }
  }

  async function initStudioBack(variant) {
    resetStudioBack();
    const request = backLoadId;
    const backApi = window.SGM_CARD_BACK;
    if (!backApi || !variant) return;
    const catalog = studio.backCatalog || await backApi.loadBackCatalog();
    if (request !== backLoadId || studio.variant !== variant) return;
    if (!Object.keys(catalog.moves).length) return;
    studio.backCatalog = catalog;
    studio.backBuild = backApi.resolveBuildForVariant(variant, catalog, allVariants, { lang: LANG });
    scheduleBackRender();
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
    studio.backStyle = 'gemini';
    relightEl.setAttribute('back-style', studio.backStyle);
    document.querySelectorAll('#stBackGrid .sbtn').forEach(b => setStudioPressed(b, b.dataset.back === 'gemini'));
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

  // === Card form, growth and layers ===
  $('stPresetMax').addEventListener('click', (e) => {
    studio.targetTier = 3; studio.level = 60; studio.fullTree = true; studio.marqueeLevel = 11; studio.prestigeLevel = 100;
    setStudioPressed(e.currentTarget, true);
    setStudioPressed($('stPresetNative'), false);
    syncStudioUI(); scheduleStudio();
  });
  $('stPresetNative').addEventListener('click', (e) => {
    if (!studio.variant) return;
    studio.targetTier = studio.variant.tier;
    studio.targetElement = '';
    studio.level = api.TIER_MAX_LEVEL[studio.targetTier];
    studio.fullTree = false; studio.marqueeLevel = 0; studio.prestigeLevel = 0;
    setStudioPressed(e.currentTarget, true);
    setStudioPressed($('stPresetMax'), false);
    syncStudioUI(); scheduleStudio();
  });
  $('stTierGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-tier]');
    if (!btn) return;
    studio.targetTier = Number(btn.dataset.tier);
    studio.level = api.TIER_MAX_LEVEL[studio.targetTier];
    syncStudioUI(); scheduleStudio();
  });
  $('stElemGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-elem]');
    if (!btn) return;
    studio.targetElement = btn.dataset.elem;
    syncStudioUI(); scheduleStudio();
  });
  $('stBackGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-back]');
    if (!btn) return;
    document.querySelectorAll('#stBackGrid .sbtn').forEach(b => setStudioPressed(b, b === btn));
    studio.backStyle = btn.dataset.back;
    relightEl.setAttribute('back-style', btn.dataset.back);
    renderStudioBack();
  });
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
  $('stChkZh').addEventListener('change', (e) => { studio.lang = e.target.checked ? 'zh' : 'en'; scheduleStudio(); });
  $('stChkBgColor').addEventListener('change', (e) => { studio.colorizeBg = e.target.checked; scheduleStudio(); });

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

  // === Exports ===
  function triggerDownload(href, filename) {
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.click();
  }
  gifButton.addEventListener('click', () => {
    if (gifJob) return gifJob.stop();
    if (!studio.latest || !studio.variant || !relightEl.canRelight) return;
    const filename = `sgm-holo-${studio.variant.id}-front.gif`;
    let capture, worker;
    const job = gifJob = { stop(message) {
      if (gifJob !== job) return;
      gifJob = null;
      worker?.terminate();
      capture?.release();
      gifButton.textContent = message || gifLabel;
    } };
    const fail = () => job.stop('GIF 生成失败 · 重试');
    try {
      capture = relightEl.captureFrontSequence(360, 480);
      worker = new Worker('./src/card-gif-worker.mjs', { type: 'module' });
      gifButton.textContent = '取消 GIF · 准备中';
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
          if (data.progress !== undefined) gifButton.textContent = `取消 GIF · ${data.progress}%`;
        } catch { fail(); }
      };
    } catch { fail(); }
  });
  $('stBtnSave2D').addEventListener('click', () => {
    if (!studio.latest || !studio.variant) return;
    triggerDownload(studio.latest.png2dUrl, `sgm-2d-${studio.variant.id}-t${studio.targetTier}-lv${studio.level}.png`);
  });
  $('stBtnSaveBack').addEventListener('click', () => {
    if (!studio.backCanvas || !studio.variant) return;
    triggerDownload(studio.backCanvas.toDataURL('image/png'), `sgm-card-back-${studio.variant.id}.png`);
  });
  $('stBtnSave3D').addEventListener('click', () => {
    if (!studio.variant || !studio.latest) return;
    const url = typeof relightEl.captureSnapshot === 'function'
      ? relightEl.captureSnapshot('image/png', undefined, { width: 720, height: 960 })
      : relightEl.shadowRoot?.querySelector('canvas')?.toDataURL('image/png');
    if (url) triggerDownload(url, `sgm-3d-holo-${studio.variant.id}.png`);
  });
  $('stBtnSaveGbuf').addEventListener('click', () => {
    if (!studio.latest || !studio.variant) return;
    triggerDownload(studio.latest.gbufUrl, `sgm-gbuffer-2x2-${studio.variant.id}.png`);
  });
  $('stExportMenu').addEventListener('click', event => {
    // GIF generation is cancellable. Keep the progress button reachable.
    if (gifButton.contains(event.target)) return;
    if (!event.target.closest('.studio-export-options button:enabled')) return;
    $('stExportMenu').open = false;
    $('stExportSummary').focus({ preventScroll: true });
  });

  // === Appearance editor ===
  const designFields = $('stDesignFields');
  const notice = $('stDesignNotice');
  const artFile = $('stDesignFile');
  const inputs = [...designFields.querySelectorAll('[data-design]')];
  let session = 0;
  let savedDesign;
  let originalLook;

  function showDesignNumber(input) {
    if (input.type === 'range') input.previousElementSibling.textContent =
      input.value + (input.dataset.design === 'angle' ? '°' : '%');
  }

  function restoreLook(saved) {
    const look = saved || originalLook;
    studio.design = saved;
    studio.targetTier = look.tier;
    studio.targetElement = look.element;
    studio.level = Math.min(look.level, api.TIER_MAX_LEVEL[look.tier]);
    studio.backStyle = look.edge;
    relightEl.setAttribute('back-style', look.edge);
    document.querySelectorAll('#stBackGrid .sbtn').forEach(b => setStudioPressed(b, b.dataset.back === look.edge));
    artFile.value = '';
    const values = saved || designer.clean();
    for (const input of inputs) {
      const key = input.dataset.design;
      input.value = key === 'score' && !values.score ? '' : values[key];
      showDesignNumber(input);
      if (key === 'name') input.placeholder = studio.variant?.cn || '';
      if (key === 'character') input.placeholder = studio.variant?.chCN || '';
    }
    notice.textContent = saved ? '已应用本机保存的卡面。' : '当前使用原卡。图片仅保存在本机。';
  }

  function previewDesign(change = {}) {
    const values = { ...studio.design, ...change };
    for (const input of inputs) {
      values[input.dataset.design] = input.type === 'number' || input.type === 'range' ? input.valueAsNumber : input.value;
      showDesignNumber(input);
    }
    studio.design = { ...designer.clean(values), image: values.image };
    notice.textContent = '预览中，尚未应用。';
    scheduleStudio();
  }

  for (const input of inputs) input.addEventListener('input', () => previewDesign());
  $('stDesignPreview').onclick = () => {
    $('stWorkspacePreview').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  artFile.onchange = async () => {
    const file = artFile.files[0];
    if (!file) return;
    const current = session;
    designFields.disabled = true;
    notice.textContent = '正在处理立绘…';
    try {
      const art = await designer.importArt(file);
      if (current === session) previewDesign({ ...art, blank: false });
    } catch {
      if (current === session) notice.textContent = '无法读取，选择不超过 12 MB 的 PNG、JPEG 或 WebP。原立绘已保留。';
    } finally {
      if (current === session) { designFields.disabled = false; artFile.value = ''; }
    }
  };
  $('stDesignArt').onclick = () => previewDesign({ photo: null, image: null, blank: false });
  $('stDesignBlank').onclick = () => previewDesign({ photo: null, image: null, blank: true });
  $('stDesignCenter').onclick = () => {
    for (const input of inputs) if (input.type === 'range') input.value = input.defaultValue;
    previewDesign();
  };
  $('stDesignUndo').onclick = () => {
    restoreLook(savedDesign); syncStudioUI(); scheduleStudio();
  };
  $('stDesignReset').onclick = () => {
    restoreLook(null); syncStudioUI(); scheduleStudio();
    notice.textContent = '已预览原卡。点击应用可清除本机保存的设计。';
  };
  $('stDesignApply').onclick = async () => {
    if (!inputs.every(input => input.reportValidity())) return;
    const current = session;
    const view = { tier: studio.targetTier, level: studio.level, element: studio.targetElement, edge: studio.backStyle };
    const reset = !studio.design && Object.keys(view).every(k => view[k] === originalLook[k]);
    const value = reset ? null : { ...designer.clean(), ...studio.design, ...view };
    designFields.disabled = true;
    try {
      await designer.save(studio.variant.id, value);
      if (current !== session) return;
      savedDesign = studio.design = value;
      notice.textContent = value ? '已应用。此变体的图鉴全息卡与配装导出将沿用新卡面。' : '已恢复原卡。';
    } catch {
      if (current === session) notice.textContent = '本机存储不可用，当前预览仍可导出。';
    } finally {
      if (current === session) designFields.disabled = false;
    }
    refreshCustomIds();
  };

  // === Variant picker ===
  const charSel = $('designerChar');
  const variantSel = $('designerVariant');
  const searchInput = $('designerSearch');
  const customBtn = $('designerCustomOnly');
  const customCount = $('designerCustomCount');
  let customIds = new Set();
  let customOnly = false;
  let searchTimer;

  const charMap = new Map();
  for (const v of allVariants) if (!charMap.has(v.ch)) charMap.set(v.ch, v.chCN || v.ch);
  charSel.append(new Option('全部角色', 'all'));
  for (const [ch, label] of charMap) charSel.append(new Option(label, ch));

  function variantLabel(v) {
    return `${v.chCN} · ${v.cn}`;
  }

  function filteredVariants() {
    const q = searchInput.value.trim().toLowerCase();
    return allVariants.filter((v) => {
      if (charSel.value !== 'all' && v.ch !== charSel.value) return false;
      if (customOnly && !customIds.has(v.id)) return false;
      if (q && !`${v.cn || ''} ${v.en || ''} ${v.chCN || ''} ${v.id || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function rebuildVariants() {
    const list = filteredVariants();
    variantSel.replaceChildren(...list.map(v => new Option(variantLabel(v), v.id)));
    const keep = studio.variant && list.find(v => v.id === studio.variant.id);
    const pick = keep || list[0] || null;
    if (pick) variantSel.value = pick.id;
    variantSel.disabled = !pick;
    return pick;
  }

  function syncPicker({ load = true } = {}) {
    const pick = rebuildVariants();
    if (load && pick && pick.id !== studio.variant?.id) loadVariant(pick);
  }

  function variantHref(page, variant) {
    const target = new URL(page, location.href);
    if (variant) target.searchParams.set('variant', variant.id);
    if (LANG !== 'zh' || new URLSearchParams(location.search).has('lang')) target.searchParams.set('lang', LANG);
    return target.href;
  }

  function updateLinks(variant) {
    $('stBtnOptimize').href = variantHref('index.html', variant);
    $('designerBackGallery').href = variantHref('gallery.html', variant);
  }

  function setVariantUrl(variant) {
    try {
      const url = new URL(location.href);
      url.searchParams.set('variant', variant.id);
      history.replaceState(history.state, '', url.href);
    } catch {}
  }

  async function loadVariant(variant, { updateUrl = true } = {}) {
    if (!variant) return;
    const current = ++session;
    try { sessionStorage.setItem('sgm_last_variant', variant.id); } catch {}
    const design = await designer.read(variant.id).catch(() => null);
    if (current !== session) return;
    designFields.disabled = false;
    invalidateFrontPreview();
    relightEl.setBackContour(null);
    relightEl.removeAttribute('front-src');
    clearTimeout(stTimer);
    studio.variant = variant;
    studio.isAtomicDiamond = false;
    studioFlip.textContent = '翻转卡片';
    if (typeof relightEl.showFront === 'function') relightEl.showFront();
    for (const id of ['stFS', 'stATK', 'stHP']) $(id).textContent = '—';
    layerGrid.replaceChildren();
    studio.targetTier = 3;
    studio.targetElement = '';
    studio.level = api.TIER_MAX_LEVEL[studio.targetTier];
    originalLook = { tier: studio.targetTier, level: studio.level, element: '', edge: 'gemini' };
    savedDesign = design;
    restoreLook(design);
    studio.fullTree = true;
    studio.marqueeLevel = 11;
    studio.prestigeLevel = 100;
    studio.visibleLayers = { bg: true, topFrame: true, portrait: true, bottomFrame: true, badges: true, text: true };
    studio.visibleParts = {};
    $('designerTitle').textContent = variantLabel(variant);
    $('designerSub').textContent = `原生品级：${TIER_ZH[variant.tier]}卡 · ${ELEM_ZH[variant.element] || ''}属性`;
    updateLinks(variant);
    if (updateUrl) setVariantUrl(variant);
    setStudioPressed($('stPresetMax'), true);
    setStudioPressed($('stPresetNative'), false);
    syncStudioUI();
    statusPill.textContent = '';
    statusPill.hidden = true;
    requestStudioPreview();
    initStudioBack(variant);
  }

  charSel.addEventListener('change', () => syncPicker());
  variantSel.addEventListener('change', () => {
    const pick = allVariants.find(v => v.id === variantSel.value);
    if (pick && pick.id !== studio.variant?.id) loadVariant(pick);
  });
  searchInput.addEventListener('input', (e) => {
    if (e.isComposing) return;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => syncPicker(), 140);
  });
  searchInput.addEventListener('compositionend', () => {
    clearTimeout(searchTimer);
    syncPicker();
  });
  customBtn.addEventListener('click', () => {
    customOnly = !customOnly;
    customBtn.setAttribute('aria-pressed', String(customOnly));
    syncPicker();
  });

  async function refreshCustomIds() {
    const ids = await designer.listIds().catch(() => []);
    customIds = new Set(ids);
    customCount.textContent = String(customIds.size);
    if (customOnly) syncPicker({ load: false });
  }

  // Boot: the card renderer needs the Washington plaque font.
  const customIdsReady = refreshCustomIds();
  Promise.all([
    document.fonts?.load('700 31px "Washington"').catch(() => {}),
    document.fonts?.ready || Promise.resolve(),
  ]).then(async () => {
    await customIdsReady;
    const requested = new URLSearchParams(location.search).get('variant');
    let last = null;
    try { last = sessionStorage.getItem('sgm_last_variant'); } catch {}
    const initial = allVariants.find(v => v.id === requested)
      || allVariants.find(v => v.id === last)
      || allVariants.find(v => customIds.has(v.id))
      || allVariants.find(v => v.id === 'gGremlin')
      || allVariants[0];
    rebuildVariants();
    if (initial) {
      variantSel.value = initial.id;
      loadVariant(initial, { updateUrl: false }).catch(() => {
        statusPill.hidden = false;
        statusPill.textContent = '预览加载失败，请重新选择变体或调整设置后重试。';
      });
    }
  });
})();

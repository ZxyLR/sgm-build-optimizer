/*
 * src/gallery.js — Character Gallery & 6-Layer True-Split 2D->3D Holographic Studio
 * Displays all 311 variants and opens a full Physical Relight Workbench (<relight-card>)
 * matching & surpassing banana-relight-card with true 6-layer interactive split inspection.
 */
(function () {
  'use strict';

  const api = window.SGM_NATIVE_CARD;
  const allVariants = typeof VARIANTS !== 'undefined' ? VARIANTS.slice() : [];
  const TIER_ZH = ['铜', '银', '金', '钻'];
  const ELEM_ZH = { light: '光', dark: '暗', fire: '火', water: '水', wind: '风', neutral: '无' };

  // Dynamic studio lighting palette matched to each SGM element
  const ELEM_LIGHT = {
    light:   { key: '#fff7e0', rim: '#fde047' },
    dark:    { key: '#f0e7ff', rim: '#c084fc' },
    fire:    { key: '#ffe4c4', rim: '#fb7185' },
    water:   { key: '#e6f7ff', rim: '#38bdf8' },
    wind:    { key: '#ecfdf5', rim: '#4ade80' },
    neutral: { key: '#ffffff', rim: '#cbd5e1' },
  };

  const SHADER_DEFAULTS = {
    depth: 0.082,
    layerSpread: 1.35,
    normalScale: 1.38,
    lightPower: 1.12,
    metallic: 0.86,
    foil: 0.82,
    etch: 0.26,
    shadow: 0.64,
    tiltMax: 28,
    foilMode: 'prism',
    renderStyle: 'dramatic',
    backStyle: 'gemini',
    backBuild: null,
    backCanvas: null,
    backCatalog: null,
  };

  const LAYER_DEFS = [
    { key: 'bg',          label: '底纹背景', z: 'Z1 · 全息层' },
    { key: 'topFrame',    label: '顶部外框', z: 'Z2 · 金属框' },
    { key: 'portrait',    label: '角色立绘', z: 'Z3 · 主体' },
    { key: 'bottomFrame', label: '底部铭牌', z: 'Z4 · 骷髅铭牌' },
    { key: 'badges',      label: '属性/等级', z: 'Z5 · 徽章' },
    { key: 'text',        label: '战力文字', z: 'Z6 · 浮雕字' },
  ];

  // Theme sync matching main app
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

  // Gallery filter state
  const search = document.getElementById('gallerySearch');
  const quickStudio = document.getElementById('openStudioQuick');
  const resetButton = document.getElementById('galleryReset');
  const empty = document.getElementById('galleryEmpty');
  const toggleCharacters = document.getElementById('toggleCharacters');
  let searchTimer;
  const filter = { query: search.value, ch: 'all', tier: 'all', elem: 'all', view: 'max' };

  // Build character chips dynamically
  const charMap = new Map();
  for (const v of allVariants) {
    if (!charMap.has(v.ch)) charMap.set(v.ch, v.chCN || v.ch);
  }
  const charFilter = document.getElementById('charFilter');
  if (charFilter) {
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'chip active';
    allBtn.dataset.ch = 'all';
    allBtn.textContent = '全部角色';
    charFilter.appendChild(allBtn);
    for (const [ch, chCN] of charMap.entries()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.dataset.ch = ch;
      btn.textContent = chCN;
      charFilter.appendChild(btn);
    }
  }

  const cardGrid = document.getElementById('cardGrid');
  const galleryCount = document.getElementById('galleryCount');
  let observer = null;

  function hasFilters() {
    return Boolean(filter.query.trim()) || filter.ch !== 'all' || filter.tier !== 'all' || filter.elem !== 'all';
  }

  function filteredVariants() {
    const q = filter.query.trim().toLowerCase();
    return allVariants.filter((v) => {
      if (filter.ch !== 'all' && v.ch !== filter.ch) return false;
      if (filter.tier !== 'all' && String(v.tier) !== filter.tier) return false;
      if (filter.elem !== 'all' && v.element !== filter.elem) return false;
      if (q) {
        const hay = `${v.cn || ''} ${v.en || ''} ${v.chCN || ''} ${v.id || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  async function paintTile(tile, variant) {
    if (tile.dataset.painted === filter.view) return;
    tile.dataset.painted = filter.view;
    const wrap = tile.querySelector('.tile-canvas-wrap');
    if (!wrap) return;

    if (filter.view === 'dual') {
      const [natRes, maxRes] = await Promise.all([
        api.renderModularNativeCard({
          variant, targetTier: variant.tier, fullTree: false, marqueeLevel: 0, prestigeLevel: 0, lang: 'zh', scale: 0.75,
        }),
        api.renderModularNativeCard({
          variant, targetTier: 3, level: 60, fullTree: true, marqueeLevel: 11, prestigeLevel: 100, lang: 'zh', scale: 0.75,
        }),
      ]);
      if (tile.dataset.painted !== 'dual') return;
      wrap.innerHTML = '';
      const split = document.createElement('div');
      split.className = 'dual-split';
      split.append(natRes.canvas, maxRes.canvas);
      wrap.appendChild(split);
    } else {
      const isMax = filter.view === 'max';
      const res = await api.renderModularNativeCard({
        variant,
        targetTier: isMax ? 3 : variant.tier,
        level: isMax ? 60 : api.TIER_MAX_LEVEL[variant.tier],
        fullTree: isMax,
        marqueeLevel: isMax ? 11 : 0,
        prestigeLevel: isMax ? 100 : 0,
        lang: 'zh',
        scale: 1,
      });
      if (tile.dataset.painted !== filter.view) return;
      wrap.innerHTML = '';
      wrap.appendChild(res.canvas);
    }
  }

  function renderGrid() {
    clearTimeout(searchTimer);
    if (observer) observer.disconnect();
    const list = filteredVariants();
    galleryCount.textContent = hasFilters()
      ? `匹配 ${list.length} / ${allVariants.length} 个变体`
      : `共 ${allVariants.length} 个变体`;
    resetButton.disabled = !hasFilters();
    quickStudio.disabled = !list.length;
    empty.hidden = list.length !== 0;
    cardGrid.replaceChildren();
    if (!list.length) return;

    observer = new IntersectionObserver((entries, current) => {
      if (current !== observer) return;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const tile = entry.target;
        const v = tile._variant;
        current.unobserve(tile);
        if (v) paintTile(tile, v);
      }
    }, { rootMargin: '260px 0px' });

    const frag = document.createDocumentFragment();
    for (const v of list) {
      const stats = filter.view === 'native'
        ? api.computeFighterStats(v, { targetTier: v.tier, fullTree: false, marqueeLevel: 0, prestigeLevel: 0 })
        : api.computeFighterStats(v, { targetTier: 3, level: 60, fullTree: true, marqueeLevel: 11, prestigeLevel: 100 });

      const tile = document.createElement('article');
      tile.className = 'fighter-tile';
      tile.tabIndex = 0;
      tile.setAttribute('role', 'button');
      tile.setAttribute('aria-haspopup', 'dialog');
      tile.setAttribute('aria-label', `${v.chCN} · ${v.cn}，原生${TIER_ZH[v.tier]}卡，${ELEM_ZH[v.element]}属性，战力 ${stats.fsCompact}，打开全息打光台`);
      tile._variant = v;
      tile.innerHTML = `
        <div class="tile-canvas-wrap"></div>
        <div class="tile-info">
          <div class="tile-name">${v.cn} <small>${v.en}</small></div>
          <span class="tile-tag">原生${TIER_ZH[v.tier]}卡 · ${ELEM_ZH[v.element]}属性</span>
          <div class="tile-sub">
            <span>${v.chCN}</span>
            <span class="tile-fs">FS ${stats.fsCompact}</span>
          </div>
        </div>
      `;
      tile.addEventListener('click', () => openStudio(v));
      tile.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openStudio(v); }
      });
      observer.observe(tile);
      frag.appendChild(tile);
    }
    cardGrid.appendChild(frag);
  }

  quickStudio.addEventListener('click', () => {
    const list = filteredVariants();
    const pick = hasFilters() ? list[0] : list.find(v => v.id === 'gGremlin') || list[0];
    if (pick) openStudio(pick);
  });

  // Avoid reconstructing all cards during an IME composition or rapid typing.
  function queueSearch() {
    if (filter.query === search.value) return;
    filter.query = search.value;
    clearTimeout(searchTimer);
    if (!filter.query.trim()) renderGrid();
    else searchTimer = setTimeout(renderGrid, 100);
  }
  search.addEventListener('input', e => { if (!e.isComposing) queueSearch(); });
  search.addEventListener('compositionend', queueSearch);
  search.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'Escape' && search.value) {
      e.preventDefault();
      search.value = filter.query = '';
      renderGrid();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      filter.query = search.value;
      renderGrid();
    }
  });
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.isComposing || dialog.open || e.altKey || e.shiftKey) return;
    const typing = e.target.isContentEditable || e.target.matches?.('input, textarea, select');
    const shortcut = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
    if (!shortcut && (typing || e.ctrlKey || e.metaKey || e.key !== '/')) return;
    e.preventDefault();
    search.focus();
    search.select();
  });

  // Short lists fit in a row. Longer lists can be scrolled or expanded on phones.
  function revealChip(button) {
    const row = button.parentElement;
    if (row.scrollWidth <= row.clientWidth) return;
    const bounds = row.getBoundingClientRect();
    const chip = button.getBoundingClientRect();
    if (chip.left < bounds.left) row.scrollLeft += chip.left - bounds.left;
    if (chip.right > bounds.right) row.scrollLeft += chip.right - bounds.right;
  }
  function expandCharacters(expanded) {
    charFilter.classList.toggle('expanded', expanded);
    toggleCharacters.setAttribute('aria-expanded', String(expanded));
    toggleCharacters.textContent = expanded ? '收起' : '展开';
    if (!expanded) revealChip(charFilter.querySelector('.active'));
  }
  toggleCharacters.addEventListener('click', () => {
    expandCharacters(!charFilter.classList.contains('expanded'));
  });

  const choices = [
    ['cardModeSeg', 'view'], ['tierFilter', 'tier'], ['elemFilter', 'elem'], ['charFilter', 'ch'],
  ];
  function syncChoices() {
    for (const [id, field] of choices) {
      const row = document.getElementById(id);
      for (const btn of row.querySelectorAll('button')) {
        const selected = btn.dataset[field] === filter[field];
        btn.classList.toggle('active', selected);
        btn.setAttribute('aria-pressed', String(selected));
      }
    }
  }
  syncChoices();
  for (const [id, field] of choices) {
    const row = document.getElementById(id);
    row.addEventListener('click', e => {
      const button = e.target.closest(`button[data-${field}]`);
      if (!button || button.dataset[field] === filter[field]) return;
      filter[field] = button.dataset[field];
      syncChoices();
      revealChip(button);
      renderGrid();
    });
  }
  document.querySelectorAll('[data-gallery-reset]').forEach(button => {
    button.addEventListener('click', () => {
      // The selected card presentation is not a filter.
      search.value = '';
      Object.assign(filter, { query: '', ch: 'all', tier: 'all', elem: 'all' });
      syncChoices();
      expandCharacters(false);
      document.querySelectorAll('.chip-row').forEach(row => { row.scrollLeft = 0; });
      renderGrid();
      search.focus();
    });
  });

  // === 2D->3D Physical Relight Studio ===
  const dialog = document.getElementById('studioDialog');
  const relightEl = document.getElementById('studioRelight');
  const statusPill = document.getElementById('stStatusPill');
  const lightPad = document.getElementById('stLightPad');
  const lightOrb = document.getElementById('stLightOrb');
  const layerGrid = document.getElementById('stLayerGrid');

  const studio = {
    variant: null,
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
    debugMode: 'final',
    lightMode: 'follow', // 'follow' | 'orbit' | 'manual'
    lightPreset: 'elem',
    orbitRaf: 0,
    latest: null,
    seq: 0,
  };

  function currentElement() {
    return (studio.targetElement || studio.variant?.element || 'light').toLowerCase();
  }

  function applyElementLightIfActive() {
    const el = currentElement();
    const pal = ELEM_LIGHT[el] || ELEM_LIGHT.light;
    const dot = document.getElementById('stElemSwatchDot');
    if (dot) dot.style.background = `linear-gradient(135deg,${pal.key},${pal.rim})`;
    if (studio.lightPreset === 'elem') {
      relightEl.setAttribute('light-color', pal.key);
      relightEl.setAttribute('rim-color', pal.rim);
    }
  }

  function updateStatusPill() {
    if (!statusPill) return;
    const modeMap = {
      final: '3D 全息闪卡', compare: '2D｜3D 实时分屏', albedo: '2D 原生卡面',
      clay: '白模浮雕打光', quad: '2×2 G-Buffer 原表', depth: 'Depth 高度热图',
      normal: 'Normal 3D 法线', mask: 'Mask 主体/全息遮罩',
    };
    const foilName = document.querySelector('#stFoilGrid .sbtn.active')?.textContent || '幻彩全息';
    if (studio.isAtomicDiamond && Array.isArray(api.ATOMIC_DIAMOND_PARTS)) {
      const total = api.ATOMIC_DIAMOND_PARTS.length;
      const activeCount = api.ATOMIC_DIAMOND_PARTS.filter(d => studio.visibleParts[d.key] !== false).length;
      statusPill.textContent = `${modeMap[studio.debugMode] || '3D 全息闪卡'} · ${foilName} · ${activeCount}/${total} 原子零件 · 11 平面`;
    } else {
      const activeCount = LAYER_DEFS.filter(d => studio.visibleLayers[d.key]).length;
      statusPill.textContent = `${modeMap[studio.debugMode] || '3D 全息闪卡'} · ${foilName} · ${activeCount}/6 图层`;
    }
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
    document.querySelectorAll('#stTierGrid .sbtn').forEach(b => b.classList.toggle('active', Number(b.dataset.tier) === studio.targetTier));
    document.querySelectorAll('#stElemGrid .sbtn').forEach(b => b.classList.toggle('active', b.dataset.elem === studio.targetElement));
    const maxL = api.TIER_MAX_LEVEL[studio.targetTier];
    const slLvl = document.getElementById('stSlLvl');
    slLvl.max = String(maxL);
    slLvl.value = String(studio.level);
    document.getElementById('stValLvl').textContent = String(studio.level);
    document.getElementById('stSlMA').value = String(studio.marqueeLevel);
    document.getElementById('stValMA').textContent = `${studio.marqueeLevel} (+${studio.marqueeLevel}%)`;
    document.getElementById('stSlPA').value = String(studio.prestigeLevel);
    const pa = studio.prestigeLevel;
    const pct = ((pa + (pa > 0 ? 9 : 0) + (pa > 99 ? 9 : 0)) / 10).toFixed(1);
    document.getElementById('stValPA').textContent = `${pa} (+${pct}%)`;
    document.getElementById('stChkTree').checked = studio.fullTree;
    document.getElementById('stChkCompact').checked = studio.compactScore;
    document.getElementById('stChkZh').checked = studio.lang === 'zh';
    const chkBg = document.getElementById('stChkBgColor');
    if (chkBg) chkBg.checked = studio.colorizeBg;
    applyElementLightIfActive();
    updateStatusPill();
  }

  async function rebuildStudio() {
    if (!studio.variant) return;
    const seq = ++studio.seq;
    const res = await api.renderModularNativeCard({
      variant: studio.variant,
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
      qW: 720, qH: 960, visibleLayers: studio.visibleLayers,
    });
    const atlas = useAtomic
      ? api.buildAtomicDiamondAtlas(res.layers, { cellW: 384, cellH: 510, visibleParts: studio.visibleParts })
      : api.buildModularLayerAtlas(res.layers, { cellW: 512, cellH: 680, visibleLayers: studio.visibleLayers });
    const gbufUrl = built.gbufCanvas.toDataURL('image/jpeg', 0.93);
    const png2dUrl = res.canvas.toDataURL('image/png');
    studio.latest = { gbufUrl, png2dUrl };

    relightEl.setAttribute('src', gbufUrl);
    if (typeof relightEl.setLayerAtlas === 'function') {
      relightEl.setLayerAtlas(atlas.atlasCanvas, {
        popOver: atlas.popOver,
        cols: atlas.cols || 3,
        rows: atlas.rows || 2,
        isAtomic: Boolean(atlas.isAtomic),
      });
    }
    renderLayerStrip(res.layers);

    document.getElementById('stFS').textContent = `${res.stats.fsExact} (${res.stats.fsCompact})`;
    document.getElementById('stATK').textContent = res.stats.atk.toLocaleString('en-US');
    document.getElementById('stHP').textContent = res.stats.hp.toLocaleString('en-US');
    updateStatusPill();
  }

  let stTimer = null;
  function scheduleStudio() {
    clearTimeout(stTimer);
    stTimer = setTimeout(rebuildStudio, 35);
  }

  function stopOrbitLight() {
    if (studio.orbitRaf) { cancelAnimationFrame(studio.orbitRaf); studio.orbitRaf = 0; }
  }
  function startOrbitLight() {
    stopOrbitLight();
    const t0 = performance.now();
    function tick(now) {
      if (studio.lightMode !== 'orbit' || !dialog.open) { studio.orbitRaf = 0; return; }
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

  function resetShaderParams() {
    relightEl.setAttribute('depth', String(SHADER_DEFAULTS.depth));
    relightEl.setAttribute('layer-spread', String(SHADER_DEFAULTS.layerSpread));
    relightEl.setAttribute('normal-scale', String(SHADER_DEFAULTS.normalScale));
    relightEl.setAttribute('light-intensity', String(SHADER_DEFAULTS.lightPower));
    relightEl.setAttribute('metallic', String(SHADER_DEFAULTS.metallic));
    relightEl.setAttribute('foil', String(SHADER_DEFAULTS.foil));
    relightEl.setAttribute('etch', String(SHADER_DEFAULTS.etch));
    relightEl.setAttribute('shadow', String(SHADER_DEFAULTS.shadow));
    relightEl.setAttribute('tilt-max', String(SHADER_DEFAULTS.tiltMax));
    relightEl.setAttribute('foil-mode', SHADER_DEFAULTS.foilMode);
    relightEl.setAttribute('render-style', SHADER_DEFAULTS.renderStyle);
    studio.backStyle = SHADER_DEFAULTS.backStyle;
    relightEl.setAttribute('back-style', studio.backStyle);
    scheduleBackRender();
    relightEl.setAttribute('debug-mode', 'final');
    relightEl.setAttribute('spin-mode', 'none');
    relightEl.setAttribute('loupe', 'false');
    studio.debugMode = 'final';
    studio.lightMode = 'follow';
    studio.lightPreset = 'elem';
    stopOrbitLight();
    if (typeof relightEl.setLightPosition === 'function') relightEl.setLightPosition(null, null);

    document.getElementById('stSlDepth').value = String(SHADER_DEFAULTS.depth);
    document.getElementById('stValDepth').textContent = SHADER_DEFAULTS.depth.toFixed(3);
    document.getElementById('stSlSpread').value = String(SHADER_DEFAULTS.layerSpread);
    document.getElementById('stValSpread').textContent = `${SHADER_DEFAULTS.layerSpread.toFixed(2)}×`;
    document.getElementById('stBtnExplode')?.classList.remove('active');
    document.getElementById('stSlNormal').value = String(SHADER_DEFAULTS.normalScale);
    document.getElementById('stValNormal').textContent = SHADER_DEFAULTS.normalScale.toFixed(2);
    document.getElementById('stSlLight').value = String(SHADER_DEFAULTS.lightPower);
    document.getElementById('stValLight').textContent = SHADER_DEFAULTS.lightPower.toFixed(2);
    document.getElementById('stSlMetal').value = String(SHADER_DEFAULTS.metallic);
    document.getElementById('stValMetal').textContent = SHADER_DEFAULTS.metallic.toFixed(2);
    document.getElementById('stSlFoil').value = String(SHADER_DEFAULTS.foil);
    document.getElementById('stValFoil').textContent = SHADER_DEFAULTS.foil.toFixed(2);
    document.getElementById('stSlEtch').value = String(SHADER_DEFAULTS.etch);
    document.getElementById('stValEtch').textContent = SHADER_DEFAULTS.etch.toFixed(2);
    document.getElementById('stSlShadow').value = String(SHADER_DEFAULTS.shadow);
    document.getElementById('stValShadow').textContent = SHADER_DEFAULTS.shadow.toFixed(2);
    document.getElementById('stSlTilt').value = String(SHADER_DEFAULTS.tiltMax);
    document.getElementById('stValTilt').textContent = `${SHADER_DEFAULTS.tiltMax}°`;

    document.querySelectorAll('#stFoilGrid .sbtn').forEach(b => b.classList.toggle('active', b.dataset.foil === 'prism'));
    document.querySelectorAll('#stRenderStyleSeg button').forEach(b => b.classList.toggle('active', b.dataset.rstyle === 'dramatic'));
    document.querySelectorAll('#stBackGrid .sbtn').forEach(b => b.classList.toggle('active', b.dataset.back === 'gemini'));
    document.querySelectorAll('#stDebugDock button[data-debug]').forEach(b => b.classList.toggle('active', b.dataset.debug === 'final'));
    document.querySelectorAll('#stLightModeSeg button').forEach(b => b.classList.toggle('active', b.dataset.lmode === 'follow'));
    document.querySelectorAll('#stLightSwatches .swatch-btn').forEach(b => b.classList.toggle('active', b.dataset.preset === 'elem'));
    document.getElementById('stBtnSpin')?.classList.remove('active');
    document.getElementById('stBtnFloat')?.classList.remove('active');
    document.getElementById('stBtnLoupe')?.classList.remove('active');
    if (lightOrb) { lightOrb.style.left = '68%'; lightOrb.style.top = '28%'; }
    applyElementLightIfActive();
    updateStatusPill();
  }

  function openStudio(variant) {
    studio.variant = variant;
    const isNativeView = filter.view === 'native';
    studio.targetTier = isNativeView ? variant.tier : 3;
    studio.targetElement = '';
    studio.level = api.TIER_MAX_LEVEL[studio.targetTier];
    studio.fullTree = !isNativeView;
    studio.marqueeLevel = isNativeView ? 0 : 11;
    studio.prestigeLevel = isNativeView ? 0 : 100;
    studio.visibleLayers = { bg: true, topFrame: true, portrait: true, bottomFrame: true, badges: true, text: true };
    studio.visibleParts = {};

    document.getElementById('studioTitle').textContent = `${variant.chCN} · ${variant.cn} (${variant.en})`;
    document.getElementById('studioSub').textContent = `原生品级：${TIER_ZH[variant.tier]}卡 · ${ELEM_ZH[variant.element] || ''}系 · 6 层官方真拆分 2D→3D 全息打光台`;
    // Only gallery entries can open the studio; forward the selected entry,
    // not an arbitrary incoming query, old config hash or other URL state.
    const target = new URL('index.html', location.href);
    target.searchParams.set('variant', variant.id);
    const lang = window.SGM_LOCALES.initial();
    if (lang !== 'zh' || new URLSearchParams(location.search).has('lang')) target.searchParams.set('lang', lang);
    document.getElementById('stBtnOptimize').href = target.href;
    document.getElementById('stPresetMax').classList.toggle('active', !isNativeView);
    document.getElementById('stPresetNative').classList.toggle('active', isNativeView);

    syncStudioUI();
    if (!dialog.open) dialog.showModal();
    if (typeof relightEl.showFront === 'function') relightEl.showFront();
    rebuildStudio();
    initStudioBack(variant);
  }

  document.getElementById('studioClose')?.addEventListener('click', () => { stopOrbitLight(); dialog.close(); });
  dialog?.addEventListener('click', (e) => { if (e.target === dialog) { stopOrbitLight(); dialog.close(); } });
  dialog?.addEventListener('close', () => {
    stopOrbitLight();
    resetStudioBack();
  });

  // Inspector Tabs
  document.getElementById('stInspTabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-tab]');
    if (!btn) return;
    document.querySelectorAll('#stInspTabs .insp-tab').forEach(b => b.classList.toggle('active', b === btn));
    document.getElementById('stPaneRelight').classList.toggle('active', btn.dataset.tab === 'relight');
    document.getElementById('stPaneLayers').classList.toggle('active', btn.dataset.tab === 'layers');
    document.getElementById('stPaneBack')?.classList.toggle('active', btn.dataset.tab === 'back');
  });

  // 6-Layer Split Toggles
  layerGrid?.addEventListener('click', (e) => {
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
  document.getElementById('stBtnAllLayers')?.addEventListener('click', () => {
    studio.visibleLayers = { bg: true, topFrame: true, portrait: true, bottomFrame: true, badges: true, text: true };
    studio.visibleParts = {};
    scheduleStudio();
  });

  // 2D->3D Awakening & 8 Native GPU Debug Modes
  document.getElementById('stBtnAwaken')?.addEventListener('click', () => {
    studio.debugMode = 'final';
    relightEl.setAttribute('debug-mode', 'final');
    document.querySelectorAll('#stDebugDock button[data-debug]').forEach(b => b.classList.toggle('active', b.dataset.debug === 'final'));
    if (typeof relightEl.showFront === 'function') relightEl.showFront();
    if (typeof relightEl.playAwakenReveal === 'function') {
      relightEl.playAwakenReveal({ holdFlatMs: 1100, sweepMs: 1150, showcaseTilt: true });
    }
    updateStatusPill();
  });
  document.getElementById('stDebugDock')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-debug]');
    if (!btn) return;
    studio.debugMode = btn.dataset.debug;
    document.querySelectorAll('#stDebugDock button[data-debug]').forEach(b => b.classList.toggle('active', b === btn));
    relightEl.setAttribute('debug-mode', studio.debugMode);
    updateStatusPill();
  });

  // Stage Motion Controls
  document.getElementById('stBtnFlip')?.addEventListener('click', () => {
    if (typeof relightEl.flip === 'function') relightEl.flip();
  });
  document.getElementById('stBtnSpin')?.addEventListener('click', (e) => {
    const on = !e.currentTarget.classList.contains('active');
    e.currentTarget.classList.toggle('active', on);
    document.getElementById('stBtnFloat')?.classList.remove('active');
    relightEl.setAttribute('spin-mode', on ? 'turntable' : 'none');
  });
  document.getElementById('stBtnFloat')?.addEventListener('click', (e) => {
    const on = !e.currentTarget.classList.contains('active');
    e.currentTarget.classList.toggle('active', on);
    document.getElementById('stBtnSpin')?.classList.remove('active');
    relightEl.setAttribute('spin-mode', on ? 'float' : 'none');
  });
  document.getElementById('stBtnLoupe')?.addEventListener('click', (e) => {
    const on = !e.currentTarget.classList.contains('active');
    e.currentTarget.classList.toggle('active', on);
    relightEl.setAttribute('loupe', on ? 'true' : 'false');
  });
  document.getElementById('stBtnGyro')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const on = !btn.classList.contains('active');
    if (on && typeof relightEl.requestGyro === 'function') {
      try { await relightEl.requestGyro(); btn.classList.add('active'); } catch { btn.classList.remove('active'); }
    } else {
      relightEl.setAttribute('gyro', 'false');
      btn.classList.remove('active');
    }
  });

  // Foil Mode, Render Style, Card Back
  document.getElementById('stFoilGrid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-foil]');
    if (!btn) return;
    document.querySelectorAll('#stFoilGrid .sbtn').forEach(b => b.classList.toggle('active', b === btn));
    relightEl.setAttribute('foil-mode', btn.dataset.foil);
    if (btn.dataset.foil === 'etch') {
      document.getElementById('stSlEtch').value = '0.78';
      document.getElementById('stValEtch').textContent = '0.78';
      relightEl.setAttribute('etch', '0.78');
    }
    updateStatusPill();
  });
  document.getElementById('stRenderStyleSeg')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-rstyle]');
    if (!btn) return;
    document.querySelectorAll('#stRenderStyleSeg button').forEach(b => b.classList.toggle('active', b === btn));
    relightEl.setAttribute('render-style', btn.dataset.rstyle);
  });
  document.getElementById('stBackGrid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-back]');
    if (!btn) return;
    document.querySelectorAll('#stBackGrid .sbtn').forEach(b => b.classList.toggle('active', b === btn));
    studio.backStyle = btn.dataset.back;
    relightEl.setAttribute('back-style', btn.dataset.back);
    renderStudioBack();
  });

  // Real-Time Spotlight Rig
  document.getElementById('stLightModeSeg')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-lmode]');
    if (!btn) return;
    studio.lightMode = btn.dataset.lmode;
    document.querySelectorAll('#stLightModeSeg button').forEach(b => b.classList.toggle('active', b === btn));
    if (studio.lightMode === 'orbit') startOrbitLight();
    else {
      stopOrbitLight();
      if (studio.lightMode === 'follow' && typeof relightEl.setLightPosition === 'function') {
        relightEl.setLightPosition(null, null);
      }
    }
  });
  function updateLightPadFromEvent(e) {
    const r = lightPad.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    lightOrb.style.left = `${nx * 100}%`;
    lightOrb.style.top = `${ny * 100}%`;
    const lx = (nx - 0.5) * 3.0;
    const ly = (0.5 - ny) * 3.0;
    studio.lightMode = 'manual';
    stopOrbitLight();
    document.querySelectorAll('#stLightModeSeg button').forEach(b => b.classList.toggle('active', b.dataset.lmode === 'manual'));
    if (typeof relightEl.setLightPosition === 'function') relightEl.setLightPosition(lx, ly);
  }
  let padDrag = false;
  lightPad?.addEventListener('pointerdown', (e) => { padDrag = true; lightPad.setPointerCapture(e.pointerId); updateLightPadFromEvent(e); });
  lightPad?.addEventListener('pointermove', (e) => { if (padDrag) updateLightPadFromEvent(e); });
  lightPad?.addEventListener('pointerup', () => { padDrag = false; });

  document.getElementById('stLightSwatches')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button.swatch-btn');
    if (!btn) return;
    document.querySelectorAll('#stLightSwatches .swatch-btn').forEach(b => b.classList.toggle('active', b === btn));
    if (btn.dataset.preset === 'elem') {
      studio.lightPreset = 'elem';
      applyElementLightIfActive();
    } else {
      studio.lightPreset = 'custom';
      relightEl.setAttribute('light-color', btn.dataset.key);
      relightEl.setAttribute('rim-color', btn.dataset.rim);
    }
  });

  // 8 Physical Shader Sliders
  function bindShaderSlider(slId, valId, attr, fmt) {
    document.getElementById(slId)?.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      document.getElementById(valId).textContent = fmt(v);
      relightEl.setAttribute(attr, String(v));
    });
  }
  bindShaderSlider('stSlDepth',  'stValDepth',  'depth',           v => v.toFixed(3));
  bindShaderSlider('stSlSpread', 'stValSpread', 'layer-spread',    v => `${v.toFixed(2)}×`);
  document.getElementById('stBtnExplode')?.addEventListener('click', (e) => {
    const on = !e.currentTarget.classList.contains('active');
    e.currentTarget.classList.toggle('active', on);
    const val = on ? 2.40 : SHADER_DEFAULTS.layerSpread;
    document.getElementById('stSlSpread').value = String(val);
    document.getElementById('stValSpread').textContent = `${val.toFixed(2)}×`;
    relightEl.setAttribute('layer-spread', String(val));
  });
  bindShaderSlider('stSlNormal', 'stValNormal', 'normal-scale',    v => v.toFixed(2));
  bindShaderSlider('stSlLight',  'stValLight',  'light-intensity', v => v.toFixed(2));
  bindShaderSlider('stSlMetal',  'stValMetal',  'metallic',        v => v.toFixed(2));
  bindShaderSlider('stSlFoil',   'stValFoil',   'foil',            v => v.toFixed(2));
  bindShaderSlider('stSlEtch',   'stValEtch',   'etch',            v => v.toFixed(2));
  bindShaderSlider('stSlShadow', 'stValShadow', 'shadow',          v => v.toFixed(2));
  bindShaderSlider('stSlTilt',   'stValTilt',   'tilt-max',        v => `${Math.round(v)}°`);
  document.getElementById('stBtnResetShader')?.addEventListener('click', resetShaderParams);

  // Card Builder Controls (Tab 2)
  document.getElementById('stPresetMax')?.addEventListener('click', (e) => {
    studio.targetTier = 3; studio.level = 60; studio.fullTree = true; studio.marqueeLevel = 11; studio.prestigeLevel = 100;
    e.currentTarget.classList.add('active');
    document.getElementById('stPresetNative').classList.remove('active');
    syncStudioUI(); scheduleStudio();
  });
  document.getElementById('stPresetNative')?.addEventListener('click', (e) => {
    if (!studio.variant) return;
    studio.targetTier = studio.variant.tier;
    studio.targetElement = '';
    studio.level = api.TIER_MAX_LEVEL[studio.targetTier];
    studio.fullTree = false; studio.marqueeLevel = 0; studio.prestigeLevel = 0;
    e.currentTarget.classList.add('active');
    document.getElementById('stPresetMax').classList.remove('active');
    syncStudioUI(); scheduleStudio();
  });
  document.getElementById('stTierGrid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-tier]');
    if (!btn) return;
    studio.targetTier = Number(btn.dataset.tier);
    studio.level = api.TIER_MAX_LEVEL[studio.targetTier];
    syncStudioUI(); scheduleStudio();
  });
  document.getElementById('stElemGrid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-elem]');
    if (!btn) return;
    studio.targetElement = btn.dataset.elem;
    syncStudioUI(); scheduleStudio();
  });
  document.getElementById('stSlLvl')?.addEventListener('input', (e) => {
    studio.level = Number(e.target.value);
    document.getElementById('stValLvl').textContent = String(studio.level);
    scheduleStudio();
  });
  document.getElementById('stSlMA')?.addEventListener('input', (e) => {
    studio.marqueeLevel = Number(e.target.value);
    document.getElementById('stValMA').textContent = `${studio.marqueeLevel} (+${studio.marqueeLevel}%)`;
    scheduleStudio();
  });
  document.getElementById('stSlPA')?.addEventListener('input', (e) => {
    studio.prestigeLevel = Number(e.target.value);
    const pa = studio.prestigeLevel;
    const pct = ((pa + (pa > 0 ? 9 : 0) + (pa > 99 ? 9 : 0)) / 10).toFixed(1);
    document.getElementById('stValPA').textContent = `${pa} (+${pct}%)`;
    scheduleStudio();
  });
  document.getElementById('stChkTree')?.addEventListener('change', (e) => { studio.fullTree = e.target.checked; scheduleStudio(); });
  document.getElementById('stChkCompact')?.addEventListener('change', (e) => { studio.compactScore = e.target.checked; scheduleStudio(); });
  document.getElementById('stChkZh')?.addEventListener('change', (e) => { studio.lang = e.target.checked ? 'zh' : 'en'; scheduleStudio(); });
  document.getElementById('stChkBgColor')?.addEventListener('change', (e) => { studio.colorizeBg = e.target.checked; scheduleStudio(); });

  // Exports
  function triggerDownload(href, filename) {
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.click();
  }
  document.getElementById('stBtnSave2D')?.addEventListener('click', () => {
    if (!studio.latest || !studio.variant) return;
    triggerDownload(studio.latest.png2dUrl, `sgm-2d-${studio.variant.id}-t${studio.targetTier}-lv${studio.level}.png`);
  });
  document.getElementById('stBtnSave3D')?.addEventListener('click', () => {
    if (!studio.variant) return;
    const url = typeof relightEl.captureSnapshot === 'function'
      ? relightEl.captureSnapshot('image/png')
      : relightEl.shadowRoot?.querySelector('canvas')?.toDataURL('image/png');
    if (url) triggerDownload(url, `sgm-3d-holo-${studio.variant.id}.png`);
  });
  document.getElementById('stBtnSaveGbuf')?.addEventListener('click', () => {
    if (!studio.latest || !studio.variant) return;
    triggerDownload(studio.latest.gbufUrl, `sgm-gbuffer-2x2-${studio.variant.id}.jpg`);
  });


  // =========================================================================
  // Diamond card back data, editing and image export.
  // A new variant, edit or refresh invalidates any pending canvas render.
  let backRenderTimer;
  let backRenderId = 0;
  let backLoadId = 0;
  const backSave = document.getElementById('stBtnSaveBack');
  const backFlip = document.getElementById('stBtnFlipToBack');
  const backSync = document.getElementById('stBtnSyncOpt');
  const backSource = document.getElementById('stBackSourceLabel');
  const backMini = document.getElementById('stBackSummaryMini');
  const backList = document.getElementById('stBackSlotList');
  const backInputs = ['stBackWatermark', 'stBackSerial', 'stBackEasterEgg'].map(id => document.getElementById(id));
  const escapeOption = value => String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);

  function invalidateBackRender() {
    clearTimeout(backRenderTimer);
    backSave.disabled = true;
    backFlip.disabled = true;
    studio.backCanvas = null;
    return ++backRenderId;
  }

  function resetStudioBack() {
    ++backLoadId;
    invalidateBackRender();
    studio.backBuild = null;
    relightEl.removeAttribute('back-src');
    backSync.disabled = true;
    backMini.textContent = '';
    backList.replaceChildren();
    for (const input of backInputs) {
      input.value = '';
      input.disabled = true;
    }
  }

  function scheduleBackRender() {
    const request = invalidateBackRender();
    if (studio.backBuild) backRenderTimer = setTimeout(() => renderStudioBack(request), 60);
  }

  async function renderStudioBack(request = invalidateBackRender()) {
    const backApi = window.SGM_CARD_BACK;
    if (!backApi || !studio.variant || !studio.backBuild) return;
    const moves = studio.backCatalog?.moves || {};
    const totals = backApi.summarizeTotals(studio.backBuild);
    backMini.textContent = totals.items.slice(0, 3).map(x => x.text).join(' · ') || '无已配置词条';
    try {
      const canvas = await backApi.renderCardBackCanvas({
        variant: studio.variant, build: studio.backBuild, backStyle: studio.backStyle, moves,
        charCn: studio.variant.chCN || '',
      });
      if (request !== backRenderId || !dialog.open) return;
      relightEl.setAttribute('back-src', canvas.toDataURL('image/png'));
      studio.backCanvas = canvas;
      backSave.disabled = false;
      backFlip.disabled = false;
    } catch {
      if (request !== backRenderId) return;
      relightEl.removeAttribute('back-src');
      backSource.textContent = '未能生成卡背，可以重新读取方案后重试。';
    }
  }

  function renderBackEditorUI() {
    const backApi = window.SGM_CARD_BACK;
    const listEl = document.getElementById('stBackSlotList');
    if (!backApi || !listEl || !studio.variant || !studio.backBuild) return;
    const moves = studio.backCatalog?.moves || {};
    const build = studio.backBuild;

    const srcEl = document.getElementById('stBackSourceLabel');
    if (srcEl) srcEl.textContent = build.sourceLabel || '已加载配装';
    const wmEl = document.getElementById('stBackWatermark');
    if (wmEl) wmEl.value = build.watermark || '';
    const serEl = document.getElementById('stBackSerial');
    if (serEl) serEl.value = build.serial || '';
    const eeEl = document.getElementById('stBackEasterEgg');
    if (eeEl) eeEl.value = build.easterEgg || '';

    const charMoves = Object.entries(moves)
      .filter(([, m]) => m.ch === studio.variant.ch && m.type !== 'GUEST')
      .map(([id, m]) => ({ id, label: `[${m.type}] ${m.cn || m.en}` }))
      .sort((a, b) => a.label.localeCompare(b.label, 'zh'));
    const guestMoves = Object.entries(moves)
      .filter(([, m]) => m.type === 'GUEST')
      .map(([id, m]) => ({ id, label: backApi.guestDisplayName(m, id) }))
      .sort((a, b) => a.label.localeCompare(b.label, 'zh'));

    const statOptionsHtml = (selId) => '<option value=""'+ (selId == null ? ' selected' : '') +'>未设置</option>' + backApi.STAT_DEFS.map(s =>
      `<option value="${s.id}"${selId === s.id ? ' selected' : ''}>${s.short}</option>`
    ).join('');

    const allSlots = [
      ...(build.moves || []).slice(0, 5).map((m, idx) => ({ isGuest: false, idx, data: m })),
      { isGuest: true, idx: 5, data: build.guest },
    ];

    listEl.innerHTML = allSlots.map(({ isGuest, idx, data }) => {
      const opts = '<option value="">不选择</option>' + (isGuest ? guestMoves : charMoves).map(o =>
        `<option value="${escapeOption(o.id)}"${o.id === data.moveId ? ' selected' : ''}>${escapeOption(o.label)}</option>`
      ).join('');
      const subs = (data.substats || []).slice(0, 3);
      while (subs.length < 3) subs.push(null);
      const subHtml = subs.map((s, si) => `
        <div class="back-sub-cell">
          <select aria-label="槽位 ${idx+1} 词条 ${si+1}" data-slot="${idx}" data-sub="${si}" data-field="stat">${statOptionsHtml(s?.stat)}</select>
          <input type="number" min="0" max="99" step="1" value="${s == null ? '' : Math.round(s.pct)}" ${s == null ? 'disabled' : ''} data-slot="${idx}" data-sub="${si}" data-field="pct" aria-label="槽位 ${idx+1} 词条 ${si+1} 百分比">
        </div>
      `).join('');
      return `
        <div class="back-slot-card${isGuest ? ' is-guest' : ''}">
          <div class="back-slot-head">
            <span class="back-slot-badge">${isGuest ? '客串' : '招式 ' + (idx + 1)}</span>
            <select aria-label="${isGuest ? '客串角色' : '招式 ' + (idx+1)}" data-slot="${idx}" data-field="moveId">${opts}</select>
          </div>
          <div class="back-sub-grid">${subHtml}</div>
        </div>
      `;
    }).join('');
  }

  async function initStudioBack(variant, { ignoreCustom = false } = {}) {
    resetStudioBack();
    const request = backLoadId;
    backSource.textContent = '正在加载配装档案…';
    const backApi = window.SGM_CARD_BACK;
    if (!backApi || !variant) return;
    const catalog = studio.backCatalog || await backApi.loadBackCatalog();
    if (request !== backLoadId || !dialog.open || studio.variant !== variant) return;
    if (!Object.keys(catalog.moves).length) {
      backSource.textContent = '招式数据加载失败，请重新读取。';
      backSync.disabled = false;
      return;
    }
    studio.backCatalog = catalog;
    studio.backBuild = backApi.resolveBuildForVariant(variant, catalog, allVariants, { ignoreCustom });
    for (const input of backInputs) input.disabled = false;
    backSync.disabled = false;
    renderBackEditorUI();
    await renderStudioBack();
  }

  function persistAndRefreshBack() {
    if (!studio.variant || !studio.backBuild) return;
    studio.backBuild.source = 'custom';
    const saved = window.SGM_CARD_BACK.saveCustomBuild(studio.variant.id, studio.backBuild);
    studio.backBuild.sourceLabel = saved ? '卡背自定义配置（已保存）' : '浏览器存储不可用，改动仅保留在本次编辑。';
    backSource.textContent = studio.backBuild.sourceLabel;
    scheduleBackRender();
  }

  document.getElementById('stBackWatermark')?.addEventListener('input', (e) => {
    if (!studio.backBuild) return;
    studio.backBuild.watermark = e.target.value;
    persistAndRefreshBack();
  });
  document.getElementById('stBackSerial')?.addEventListener('input', (e) => {
    if (!studio.backBuild) return;
    studio.backBuild.serial = e.target.value;
    persistAndRefreshBack();
  });
  document.getElementById('stBackEasterEgg')?.addEventListener('input', (e) => {
    if (!studio.backBuild) return;
    studio.backBuild.easterEgg = e.target.value;
    persistAndRefreshBack();
  });
  document.getElementById('stBackSlotList')?.addEventListener('change', (e) => {
    const el = e.target;
    if (!studio.backBuild || el.dataset.slot == null) return;
    const slotIdx = Number(el.dataset.slot);
    const target = slotIdx === 5 ? studio.backBuild.guest : studio.backBuild.moves[slotIdx];
    if (!target) return;
    if (el.dataset.field === 'moveId') {
      target.moveId = el.value || null;
      if (!target.moveId && slotIdx === 5) {
        target.substats = [];
        renderBackEditorUI();
        backList.querySelector('[data-slot="5"][data-field="moveId"]')?.focus();
      }
    } else if (el.dataset.sub != null) {
      const si = Number(el.dataset.sub);
      if (el.dataset.field === 'stat') {
        target.substats[si] = el.value === '' ? null : {stat: Number(el.value), pct: target.substats[si]?.pct || 0};
        const input = el.closest('.back-sub-cell').querySelector('input');
        input.disabled = !target.substats[si];
        input.value = target.substats[si]?.pct ?? '';
      }
      if (el.dataset.field === 'pct' && target.substats[si]) {
        const pct = Math.max(0, Math.min(99, Math.round(Number(el.value) || 0)));
        el.value = pct;
        target.substats[si].pct = pct;
      }
    }
    persistAndRefreshBack();
  });
  document.getElementById('stBtnFlipToBack')?.addEventListener('click', () => {
    if (typeof relightEl.showBack === 'function') relightEl.showBack();
    else if (typeof relightEl.flip === 'function') relightEl.flip();
  });
  document.getElementById('stBtnSyncOpt')?.addEventListener('click', () => {
    if (!studio.variant || !window.SGM_CARD_BACK) return;
    if (studio.backBuild?.source === 'custom' && !window.confirm('读取优化器方案会替换此变种的自定义卡背。继续吗？')) return;
    if (studio.backBuild?.source === 'custom' && !window.SGM_CARD_BACK.clearCustomBuild(studio.variant.id)) {
      backSource.textContent = '无法清除本地卡背配置，请检查浏览器存储。';
      return;
    }
    studio.backCatalog = null;
    initStudioBack(studio.variant, { ignoreCustom: true });
  });
  document.getElementById('stBtnSaveBack')?.addEventListener('click', () => {
    if (!studio.backCanvas || !studio.variant) return;
    triggerDownload(studio.backCanvas.toDataURL('image/png'), `sgm-card-back-${studio.variant.id}.png`);
  });

  // Boot after font is ready
  Promise.all([
    document.fonts?.load('700 31px "Washington"').catch(() => {}),
    document.fonts?.ready || Promise.resolve(),
  ]).then(() => renderGrid());
})();

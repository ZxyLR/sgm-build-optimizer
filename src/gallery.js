/*
 * src/gallery.js — Character Gallery controller for gallery.html
 * Displays all 311 variants in Native / Maxed Diamond / Dual comparison mode
 * and opens an integrated 3D Holographic Workbench (<relight-card>) for any fighter.
 */
(function () {
  'use strict';

  const api = window.SGM_NATIVE_CARD;
  const allVariants = typeof VARIANTS !== 'undefined' ? VARIANTS.slice() : [];
  const TIER_ZH = ['铜', '银', '金', '钻'];
  const ELEM_ZH = { light: '光', dark: '暗', fire: '火', water: '水', wind: '风', neutral: '无' };

  // Theme sync matching main app
  const themeBtn = document.getElementById('themeBtn');
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('sgm_theme', theme); } catch {}
    if (themeBtn) {
      themeBtn.textContent = theme === 'dark' ? '浅色模式' : '深色模式';
      themeBtn.setAttribute('aria-pressed', String(theme === 'dark'));
    }
  }
  const savedTheme = (() => {
    try { return localStorage.getItem('sgm_theme'); } catch { return null; }
  })();
  applyTheme(savedTheme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  themeBtn?.addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });

  // Gallery filter state
  const filter = {
    query: '',
    ch: 'all',
    tier: 'all',
    elem: 'all',
    view: 'max', // 'max' | 'native' | 'dual'
  };

  // Build character chips dynamically from VARIANTS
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
    allBtn.textContent = `全部角色 (${allVariants.length})`;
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
          variant, targetTier: variant.tier, fullTree: false, marqueeLevel: 0, prestigeLevel: 0, scale: 0.75,
        }),
        api.renderModularNativeCard({
          variant, targetTier: 3, level: 60, fullTree: true, marqueeLevel: 11, prestigeLevel: 100, scale: 0.75,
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
        scale: 1,
      });
      if (tile.dataset.painted !== filter.view) return;
      wrap.innerHTML = '';
      wrap.appendChild(res.canvas);
    }
  }

  function renderGrid() {
    if (observer) observer.disconnect();
    const list = filteredVariants();
    galleryCount.textContent = `共 ${list.length} / ${allVariants.length} 个变体`;
    cardGrid.innerHTML = '';

    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const tile = entry.target;
        const v = tile._variant;
        observer.unobserve(tile);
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
      tile.setAttribute('aria-label', `${v.chCN} ${v.cn}，点击打开 3D 全息工坊`);
      tile._variant = v;
      tile.innerHTML = `
        <div class="tile-canvas-wrap">
          <div class="tile-badges">
            <span class="tile-tag">原${TIER_ZH[v.tier]} · ${ELEM_ZH[v.element] || ''}</span>
          </div>
        </div>
        <div class="tile-info">
          <div class="tile-name">${v.cn} <small style="font-weight:500;opacity:.68">${v.en}</small></div>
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

  // Bind toolbar filters
  document.getElementById('gallerySearch')?.addEventListener('input', (e) => {
    filter.query = e.target.value;
    renderGrid();
  });
  document.getElementById('cardModeSeg')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-view]');
    if (!btn) return;
    document.querySelectorAll('#cardModeSeg button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    filter.view = btn.dataset.view;
    renderGrid();
  });
  function bindChipRow(id, key, attr) {
    document.getElementById(id)?.addEventListener('click', (e) => {
      const btn = e.target.closest(`button[data-${attr}]`);
      if (!btn) return;
      document.querySelectorAll(`#${id} .chip`).forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      filter[key] = btn.dataset[attr];
      renderGrid();
    });
  }
  bindChipRow('tierFilter', 'tier', 'tier');
  bindChipRow('elemFilter', 'elem', 'elem');
  bindChipRow('charFilter', 'ch', 'ch');

  // === 3D Holographic Workbench Dialog ===
  const dialog = document.getElementById('studioDialog');
  const relightEl = document.getElementById('studioRelight');
  const compareLayer = document.getElementById('studioCompare');
  const compareImg = document.getElementById('studioCompareImg');
  const compareHandle = document.getElementById('studioHandle');
  const gbufOverlay = document.getElementById('studioGbuf');
  const gbufImg = document.getElementById('studioGbufImg');
  const viewport = document.getElementById('studioViewport');

  const studio = {
    variant: null,
    targetTier: 3,
    targetElement: '',
    level: 60,
    fullTree: true,
    marqueeLevel: 11,
    prestigeLevel: 100,
    compactScore: true,
    lang: 'en',
    isClay: false,
    isCompare: false,
    isGbuf: false,
    flipped: false,
    latest: null,
    seq: 0,
  };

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
      scale: 2,
    });
    if (seq !== studio.seq) return;
    const built = api.buildModularCardGBuffer(res.canvas, res.layers, { qW: 720, qH: 960 });
    const gbufUrl = built.gbufCanvas.toDataURL('image/jpeg', 0.92);
    const clayUrl = built.clayCanvas.toDataURL('image/jpeg', 0.90);
    const albedoUrl = built.albedoCanvas.toDataURL('image/jpeg', 0.94);
    const png2dUrl = res.canvas.toDataURL('image/png');
    studio.latest = { gbufUrl, clayUrl, albedoUrl, png2dUrl };

    relightEl.setAttribute('src', studio.isClay ? clayUrl : gbufUrl);
    compareImg.src = albedoUrl;
    gbufImg.src = gbufUrl;

    document.getElementById('stFS').textContent = `${res.stats.fsExact} (${res.stats.fsCompact})`;
    document.getElementById('stATK').textContent = res.stats.atk.toLocaleString('en-US');
    document.getElementById('stHP').textContent = res.stats.hp.toLocaleString('en-US');
  }

  let stTimer = null;
  function scheduleStudio() {
    clearTimeout(stTimer);
    stTimer = setTimeout(rebuildStudio, 40);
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

    document.getElementById('studioTitle').textContent = `${variant.chCN} · ${variant.cn} (${variant.en})`;
    document.getElementById('studioSub').textContent = `原生品级：${TIER_ZH[variant.tier]}卡 · ${ELEM_ZH[variant.element] || ''}系 · 7 层官方拆件 3D 全息工坊`;
    document.getElementById('stBtnOptimize').href = `index.html?variant=${encodeURIComponent(variant.id)}`;
    document.getElementById('stPresetMax').classList.toggle('active', !isNativeView);
    document.getElementById('stPresetNative').classList.toggle('active', isNativeView);

    syncStudioUI();
    if (!dialog.open) dialog.showModal();
    rebuildStudio();
  }

  document.getElementById('studioClose')?.addEventListener('click', () => dialog.close());
  dialog?.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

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

  document.getElementById('stFoilGrid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-mode]');
    if (!btn) return;
    document.querySelectorAll('#stFoilGrid .sbtn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    relightEl.setAttribute('foil-mode', btn.dataset.mode);
  });

  let splitRatio = 0.5;
  function updateSplit(r) {
    splitRatio = Math.max(0.04, Math.min(0.96, r));
    compareLayer.style.clipPath = `inset(0 ${(1 - splitRatio) * 100}% 0 0)`;
    compareHandle.style.left = `${splitRatio * 100}%`;
  }
  document.getElementById('stBtnCompare')?.addEventListener('click', (e) => {
    studio.isCompare = !studio.isCompare;
    e.currentTarget.classList.toggle('active', studio.isCompare);
    compareLayer.classList.toggle('active', studio.isCompare);
    compareHandle.classList.toggle('active', studio.isCompare);
    if (studio.isCompare) updateSplit(splitRatio);
  });
  let dragging = false;
  compareHandle?.addEventListener('pointerdown', (e) => { dragging = true; compareHandle.setPointerCapture(e.pointerId); });
  compareHandle?.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const r = viewport.getBoundingClientRect();
    updateSplit((e.clientX - r.left) / r.width);
  });
  compareHandle?.addEventListener('pointerup', () => { dragging = false; });

  document.getElementById('stBtnClay')?.addEventListener('click', (e) => {
    if (!studio.latest) return;
    studio.isClay = !studio.isClay;
    e.currentTarget.classList.toggle('active', studio.isClay);
    relightEl.setAttribute('src', studio.isClay ? studio.latest.clayUrl : studio.latest.gbufUrl);
    relightEl.setAttribute('foil-mode', studio.isClay ? 'none' : document.querySelector('#stFoilGrid .sbtn.active')?.dataset.mode || 'prism');
  });
  document.getElementById('stBtnGbuf')?.addEventListener('click', (e) => {
    studio.isGbuf = !studio.isGbuf;
    e.currentTarget.classList.toggle('active', studio.isGbuf);
    gbufOverlay.classList.toggle('active', studio.isGbuf);
  });
  document.getElementById('stBtnFlip')?.addEventListener('click', (e) => {
    studio.flipped = !studio.flipped;
    e.currentTarget.classList.toggle('active', studio.flipped);
    if (typeof relightEl.flip === 'function') relightEl.flip();
    else relightEl.style.transform = studio.flipped ? 'rotateY(180deg)' : '';
  });
  document.getElementById('stBtnSave2D')?.addEventListener('click', () => {
    if (!studio.latest || !studio.variant) return;
    const a = document.createElement('a');
    a.href = studio.latest.png2dUrl;
    a.download = `sgm-native-${studio.variant.id}-t${studio.targetTier}-lv${studio.level}.png`;
    a.click();
  });
  document.getElementById('stBtnSave3D')?.addEventListener('click', () => {
    const glCanvas = relightEl.shadowRoot?.querySelector('canvas');
    if (!glCanvas || !studio.variant) return;
    const a = document.createElement('a');
    a.href = glCanvas.toDataURL('image/png');
    a.download = `sgm-3d-${studio.variant.id}.png`;
    a.click();
  });

  // Boot after font is ready
  (document.fonts?.ready || Promise.resolve()).then(() => renderGrid());
})();

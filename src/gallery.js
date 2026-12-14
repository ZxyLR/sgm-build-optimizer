/*
 * src/gallery.js — Fighter & Boss Codex + 6-Layer True-Split 2D->3D Holographic Studio
 * Displays all 311 variants and opens a full Physical Relight Workbench (<relight-card>)
 * matching & surpassing banana-relight-card with true 6-layer interactive split inspection.
 * Custom card design lives on its own page (designer.html); this page only reads it.
 */
(function () {
  'use strict';

  const api = window.SGM_NATIVE_CARD;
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

  // Theme sync matching main app
  const themeBtn = document.getElementById('themeBtn');
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  let themePreference;
  try { themePreference = localStorage.getItem('sgm_theme'); } catch {}
  const preferredTheme = () => ['light', 'dark'].includes(themePreference)
    ? themePreference : systemTheme.matches ? 'dark' : 'light';

  // Language: ?lang=… and the stored choice stay in sync with the locale packs.
  const hadExplicitLang = new URLSearchParams(location.search).has('lang');
  const initialLang = Locale.initial();
  let LANG = Locale.base.has(initialLang) ? initialLang : 'zh';
  let languageSequence = 0;
  if (Locale.base.has(initialLang)) {
    // persist('zh') strips ?lang=zh from the address bar; keep the explicit
    // parameter so shared links stay explicit, and only refresh storage.
    if (initialLang === 'zh' && hadExplicitLang) {
      try { localStorage.setItem('sgm_lang', 'zh'); } catch {}
    } else {
      Locale.persist(initialLang);
    }
  }
  document.documentElement.lang = Locale.langTag(initialLang);
  const THEME_LABELS = {
    zh: ['深色模式', '浅色模式'], en: ['Dark Mode', 'Light Mode'], es: ['Modo oscuro', 'Modo claro'],
    ja: ['ダークモード', 'ライトモード'], ko: ['다크 모드', '라이트 모드'], fr: ['Mode sombre', 'Mode clair'],
    de: ['Dunkelmodus', 'Hellmodus'], ru: ['Тёмная тема', 'Светлая тема'], 'pt-br': ['Modo escuro', 'Modo claro'],
  };
  const PAGE_COPY = {
    zh: { title: '角色与首领图鉴 · SGM 招式配点优化器', pageTitle: '角色与首领图鉴', sub: '查看 311 个角色变体全息卡面与技能，或切换至 Raid Boss 档案。' },
    en: { title: 'Fighter & Boss Codex · SGM Build Optimizer', pageTitle: 'Fighter & Boss Codex', sub: 'Browse 311 fighter variants and their holographic cards, or switch to the Raid Boss files.' },
    es: { title: 'Luchadores y jefes · Optimizador de builds SGM', pageTitle: 'Luchadores y jefes', sub: 'Consulta 311 variantes de luchador y sus cartas holográficas, o cambia a los jefes de raid.' },
    ja: { title: 'ファイター＆ボス図鑑 · SGM ポイント最適化', pageTitle: 'ファイター＆ボス図鑑', sub: '311 体のファイターのホロカードと能力を閲覧し、レイドボスの記録に切り替えられます。' },
    ko: { title: '캐릭터 & 보스 도감 · SGM 포인트 최적화', pageTitle: '캐릭터 & 보스 도감', sub: '311개 캐릭터 변형의 홀로그램 카드와 능력을 보거나 레이드 보스 기록으로 전환하세요.' },
    fr: { title: 'Codex combattants & boss · Optimiseur SGM', pageTitle: 'Codex combattants & boss', sub: 'Parcourez 311 variantes de combattant et leurs cartes holographiques, ou passez aux boss de raid.' },
    de: { title: 'Kämpfer- & Boss-Kodex · SGM Build-Optimierer', pageTitle: 'Kämpfer- & Boss-Kodex', sub: 'Durchsuche 311 Kämpfervarianten mit holografischen Karten oder wechsle zu den Raid-Bossen.' },
    ru: { title: 'Кодекс бойцов и боссов · Оптимизатор SGM', pageTitle: 'Кодекс бойцов и боссов', sub: '311 вариантов бойцов с голографическими картами или архив рейдовых боссов.' },
    'pt-br': { title: 'Códice de lutadores e chefes · Otimizador SGM', pageTitle: 'Códice de lutadores e chefes', sub: 'Veja 311 variantes de lutador com cartas holográficas ou abra o arquivo dos chefes de raid.' },
  };
  const CODEX_LABELS = {
    zh: ['角色图鉴', 'Boss 图鉴', '图鉴分类'],
    en: ['Fighters', 'Boss Codex', 'Codex sections'],
    es: ['Luchadores', 'Jefes', 'Secciones del códice'],
    ja: ['ファイター', 'ボス', '図鑑の分類'],
    ko: ['캐릭터', '보스', '도감 분류'],
    fr: ['Combattants', 'Boss', 'Sections du codex'],
    de: ['Kämpfer', 'Bosse', 'Kodex-Bereiche'],
    ru: ['Бойцы', 'Боссы', 'Разделы кодекса'],
    'pt-br': ['Lutadores', 'Chefes', 'Seções do códice'],
  };

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    if (themeBtn) {
      const labels = THEME_LABELS[LANG] || THEME_LABELS.zh;
      themeBtn.textContent = theme === 'dark' ? labels[1] : labels[0];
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
      tile.setAttribute('aria-label', `${v.chCN} · ${v.cn}，原生${TIER_ZH[v.tier]}卡，${ELEM_ZH[v.element]}属性，战力 ${stats.fsCompact}，查看卡面和技能`);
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
    if (e.defaultPrevented || e.isComposing || dialog.open || activeCodex !== 'fighters' ||
      e.altKey || e.shiftKey) return;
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

  // === Merged Fighter / Raid Boss codex ===
  const codexTabFighters = document.getElementById('codexTabFighters');
  const codexTabBosses = document.getElementById('codexTabBosses');
  const codexTabs = document.getElementById('codexTabs');
  const codexPaneFighters = document.getElementById('codexPaneFighters');
  const codexPaneBosses = document.getElementById('codexPaneBosses');
  const pageTitle = document.getElementById('pageTitle');
  const pageSub = document.getElementById('pageSub');
  let activeCodex = 'fighters';

  const raidCodex = window.SGM_RAID_CODEX.create(document.getElementById('codexPaneBosses'), {
    getLang: () => LANG,
    getTheme: () => document.documentElement.dataset.theme || preferredTheme(),
    onBossHash: () => setCodexTab('raid'),
  });

  function packUi(key, fallback) {
    return Locale.get(LANG)?.ui?.[key] || fallback;
  }

  function syncCodexChrome() {
    const copy = PAGE_COPY[LANG] || PAGE_COPY.zh;
    if (activeCodex === 'raid') {
      const meta = raidCodex.getMeta();
      document.title = meta.title;
      pageTitle.textContent = meta.pageTitle;
      pageSub.textContent = meta.pageSub;
      return;
    }
    document.title = copy.title;
    pageTitle.textContent = packUi('角色与首领图鉴', copy.pageTitle);
    pageSub.textContent = copy.sub;
  }

  function renderCodexLabels() {
    const labels = CODEX_LABELS[LANG] || CODEX_LABELS.zh;
    codexTabFighters.textContent = labels[0];
    codexTabBosses.textContent = labels[1];
    codexTabs.setAttribute('aria-label', labels[2]);
  }

  function setCodexTab(name, { updateUrl = true, focus = false } = {}) {
    activeCodex = name === 'raid' ? 'raid' : 'fighters';
    const raid = activeCodex === 'raid';
    codexTabFighters.classList.toggle('active', !raid);
    codexTabBosses.classList.toggle('active', raid);
    codexTabFighters.setAttribute('aria-selected', String(!raid));
    codexTabBosses.setAttribute('aria-selected', String(raid));
    codexTabFighters.tabIndex = raid ? -1 : 0;
    codexTabBosses.tabIndex = raid ? 0 : -1;
    codexPaneFighters.hidden = raid;
    codexPaneBosses.hidden = !raid;
    syncCodexChrome();
    if (raid) raidCodex.ensureLoaded().catch(() => {});
    if (updateUrl) {
      try {
        const url = new URL(location.href);
        if (raid) url.searchParams.set('tab', 'raid');
        else {
          url.searchParams.delete('tab');
          url.hash = '';
        }
        history.replaceState(history.state, '', url.href);
      } catch {}
    }
    if (focus) (raid ? codexTabBosses : codexTabFighters).focus({ preventScroll: true });
  }

  [codexTabFighters, codexTabBosses].forEach((tab, index) => {
    tab.addEventListener('click', () => setCodexTab(tab.dataset.codex));
    tab.addEventListener('keydown', e => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const count = 2;
      let next;
      switch (e.key) {
        case 'ArrowLeft': next = (index + count - 1) % count; break;
        case 'ArrowRight': next = (index + 1) % count; break;
        case 'Home': next = 0; break;
        case 'End': next = count - 1; break;
        default: return;
      }
      e.preventDefault();
      setCodexTab(next === 0 ? 'fighters' : 'raid', { focus: true });
    });
  });

  window.addEventListener('hashchange', () => {
    if (!location.hash.startsWith('#boss-')) return;
    setCodexTab('raid');
    raidCodex.jumpToBoss(location.hash.slice(6));
  });

  function renderChrome() {
    renderCodexLabels();
    applyTheme(document.documentElement.dataset.theme || preferredTheme());
    syncCodexChrome();
  }

  async function setLanguage(next) {
    const seq = ++languageSequence;
    await Locale.load(next);
    if (seq !== languageSequence) return;
    LANG = next;
    Locale.persist(next);
    document.documentElement.lang = Locale.langTag(LANG);
    renderChrome();
    raidCodex.renderAll();
    if (dialog.open && studio.variant) {
      updateStudioLinks(studio.variant);
      abilities.open(studio.variant, LANG);
      syncStudioUI();
    }
    window.dispatchEvent(new CustomEvent('sgm:langchange', { detail: { lang: LANG } }));
  }

  renderChrome();
  const initialParams = new URLSearchParams(location.search);
  setCodexTab(
    ['raid', 'boss'].includes(initialParams.get('tab')) || location.hash.startsWith('#boss-') ? 'raid' : 'fighters',
    { updateUrl: false },
  );

  // === 2D->3D Physical Relight Studio ===
  const dialog = document.getElementById('studioDialog');
  const relightEl = document.getElementById('studioRelight');
  const statusPill = document.getElementById('stStatusPill');
  const lightPad = document.getElementById('stLightPad');
  const lightOrb = document.getElementById('stLightOrb');
  const layerGrid = document.getElementById('stLayerGrid');
  const diagnosticButton = document.getElementById('stBtnExplode');
  const spreadSlider = document.getElementById('stSlSpread');
  const studioWorkspace = window.SGM_STUDIO_WORKSPACE.create(dialog);
  const abilities = window.SGM_ABILITIES.create(dialog);
  const studioNarrow = studioWorkspace.narrow;
  const studioFrontExports = ['stBtnSave2D', 'stBtnSaveGbuf'].map(id => document.getElementById(id));
  const studio3DExport = document.getElementById('stBtnSave3D');
  const gifButton = document.getElementById('stBtnSaveGif');
  const gifLabel = gifButton.textContent;
  let gifJob;
  const studioFlip = document.getElementById('stBtnFlip');
  const studioPressables = dialog.querySelectorAll(
    'button[data-debug], button[data-back], button[data-lmode], button[data-tier], button[data-elem], #stPresetMax, #stPresetNative, #stBtnSpin, #stBtnFloat, #stBtnExplode, #stBtnLoupe, #stBtnGyro'
  );
  function setStudioPressed(button, on) {
    if (!button) return;
    button.classList.toggle('active', on);
    button.setAttribute('aria-pressed', String(on));
  }
  for (const button of studioPressables) setStudioPressed(button, button.classList.contains('active'));

  function scrollStudioSection(section) {
    const body = section.closest('.studio-body');
    const top = parseFloat(getComputedStyle(body).paddingTop) || 0;
    body.scrollTop += section.getBoundingClientRect().top - body.getBoundingClientRect().top - top;
  }

  relightEl.addEventListener('motionchange', ({detail}) => {
    setStudioPressed(document.getElementById('stBtnSpin'), detail.spinMode === 'turntable');
    setStudioPressed(document.getElementById('stBtnFloat'), detail.spinMode === 'float');
  });
  const touchHint = document.getElementById('stTouchHint');
  const frontHint = touchHint.textContent;
  relightEl.addEventListener('facechange', ({detail}) => {
    studioFlip.textContent = detail?.showingBack ? '翻回正面' : '翻转卡片';
    touchHint.textContent = detail?.showingBack ? '左右拖动看镭射 · 点「配装」编辑词条' : frontHint;
  });
  let loadedStudioSource = null;
  relightEl.shadowRoot?.querySelector('canvas')?.addEventListener('webglcontextlost', () => {
    loadedStudioSource = null;
    gifJob?.stop();
    gifButton.disabled = studio3DExport.disabled = true;
    setLayerDiagnostic(false);
  });
  relightEl.addEventListener('load', () => {
    loadedStudioSource = relightEl.getAttribute('src');
    if (dialog.open && studio.latest) {
      gifButton.disabled = studio3DExport.disabled = false;
      diagnosticButton.disabled = false;
      updateStatusPill();
    }
  });

  function invalidateFrontPreview() {
    gifJob?.stop();
    ++studio.seq;
    studio.latest = null;
    invalidateBackRender();
    diagnosticButton.disabled = !studio.layerDiagnostic;
    releaseLayerAtlas();
    for (const button of [...studioFrontExports, studio3DExport, gifButton]) button.disabled = true;
  }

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
    layerDiagnostic: false,
    debugMode: 'final',
    lightMode: 'follow', // 'follow' | 'orbit' | 'manual'
    backStyle: 'gemini',
    orbitRaf: 0,
    latest: null,
    seq: 0,
  };

  function updateStatusPill() {
    if (!statusPill) return;
    if (studio.latest && !relightEl.canRelight) {
      statusPill.textContent = '当前设备暂未启用 WebGL · 显示原画';
      return;
    }
    const modeMap = {
      final: '3D 全息闪卡 · 幻彩碎闪', compare: '2D｜3D 实时分屏', albedo: '2D 原生卡面',
      clay: '白模浮雕打光', quad: '2×2 G-Buffer 原表', depth: 'Depth 高度热图',
      normal: 'Normal 3D 法线', mask: 'Mask 主体/全息遮罩',
    };
    const mode = studio.layerDiagnostic ? '分层诊断' : modeMap[studio.debugMode];
    if (studioNarrow.matches && !studio.layerDiagnostic) {
      statusPill.textContent = mode;
      return;
    }
    if (studio.isAtomicDiamond && Array.isArray(api.ATOMIC_DIAMOND_PARTS)) {
      const total = api.ATOMIC_DIAMOND_PARTS.length;
      const activeCount = api.ATOMIC_DIAMOND_PARTS.filter(d => studio.visibleParts[d.key] !== false).length;
      statusPill.textContent = `${mode} · ${activeCount}/${total} 部件`;
    } else {
      const activeCount = LAYER_DEFS.filter(d => studio.visibleLayers[d.key]).length;
      statusPill.textContent = `${mode} · ${activeCount}/6 图层`;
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
    abilities.sync();
    document.getElementById('stChkTree').checked = studio.fullTree;
    document.getElementById('stChkCompact').checked = studio.compactScore;
    document.getElementById('stChkZh').checked = studio.lang === 'zh';
    const chkBg = document.getElementById('stChkBgColor');
    if (chkBg) chkBg.checked = studio.colorizeBg;
    updateStatusPill();
  }

  // The regular preview reads mounting heights from the composed sheet.
  // Only an exploded diagnostic needs the separate full layer atlas.
  function releaseLayerAtlas() {
    if (!relightEl.hasAttribute('layer-diagnostic')) return;
    relightEl.removeAttribute('layer-diagnostic');
    relightEl.setLayerAtlas(null);
  }

  function setLayerDiagnostic(on) {
    studio.layerDiagnostic = on;
    setStudioPressed(diagnosticButton, on);
    if (!on) releaseLayerAtlas();
    const value = on ? 1.35 : 0;
    spreadSlider.disabled = !on;
    spreadSlider.value = String(value);
    document.getElementById('stValSpread').textContent = `${value.toFixed(2)}×`;
    relightEl.setAttribute('layer-spread', String(value));
    updateStatusPill();
  }

  function selectPreviewMode(mode, keepLayers = false) {
    studio.debugMode = mode;
    relightEl.setAttribute('debug-mode', mode);
    document.querySelectorAll('#stDebugDock button[data-debug]').forEach(b => setStudioPressed(b, b.dataset.debug === mode));
    if (!keepLayers) setLayerDiagnostic(false);
  }

  function uploadDiagnosticAtlas(layers) {
    try {
      const atlas = studio.isAtomicDiamond
        ? api.buildAtomicDiamondAtlas(layers, { cellW: 384, cellH: 510, visibleParts: studio.visibleParts })
        : api.buildModularLayerAtlas(layers, { cellW: 512, cellH: 680, visibleLayers: studio.visibleLayers });
      const ready = relightEl.setLayerAtlas(atlas.atlasCanvas, {
        popOver: atlas.popOver, cols: atlas.cols || 3, rows: atlas.rows || 2, isAtomic: Boolean(atlas.isAtomic),
      });
      if (!ready) throw new Error('Diagnostic shader unavailable');
      relightEl.setAttribute('layer-diagnostic', '');
      selectPreviewMode('final', true);
      relightEl.showFront?.();
    } catch {
      // A failed diagnostic must not disable the composed preview or exports.
      relightEl.setLayerAtlas(null);
      setLayerDiagnostic(false);
      statusPill.textContent = '此设备无法显示分层诊断。';
    }
  }

  async function rebuildStudio() {
    if (!studio.variant || !dialog.open) return;
    const seq = ++studio.seq;
    const res = await api.renderModularNativeCard({
      variant: studio.variant,
      design:studio.design,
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
    // Flat preview, both exported faces and the GPU use the very same card plane.
    const png2dUrl = built.albedoCanvas.toDataURL('image/png');
    const backContour = mirrorCardContour(built.albedoCanvas);
    // Avoid pinning dozens of full-resolution canvases just for diagnostics.
    const layersRef = typeof WeakRef === 'function' ? new WeakRef(res.layers) : null;
    studio.latest = { gbufUrl, png2dUrl, layersRef, backContour };
    relightEl.setBackContour(backContour.toDataURL('image/png'));
    relightEl.removeAttribute('back-src');
    scheduleBackRender();
    for (const button of studioFrontExports) button.disabled = false;
    diagnosticButton.disabled = !relightEl.canRelight;

    relightEl.setAttribute('front-src', png2dUrl);
    if (relightEl.getAttribute('src') === gbufUrl && loadedStudioSource === gbufUrl) gifButton.disabled = studio3DExport.disabled = false;
    else relightEl.setAttribute('src', gbufUrl);
    const focusedLayer = layerGrid.contains(document.activeElement) ? document.activeElement : null;
    const layerId = focusedLayer?.dataset.layer;
    const partId = focusedLayer?.dataset.part;
    renderLayerStrip(res.layers);
    if (focusedLayer) [...layerGrid.querySelectorAll('button')].find(btn =>
      (layerId && btn.dataset.layer === layerId) || (partId && btn.dataset.part === partId)
    )?.focus({preventScroll: true});

    document.getElementById('stFS').textContent = `${res.stats.fsExact} (${res.stats.fsCompact})`;
    document.getElementById('stATK').textContent = res.stats.atk.toLocaleString('en-US');
    document.getElementById('stHP').textContent = res.stats.hp.toLocaleString('en-US');
    updateStatusPill();
    if (studio.layerDiagnostic) uploadDiagnosticAtlas(res.layers);
  }

  let stTimer = null;
  function requestStudioPreview() {
    const request = studio.seq + 1;
    rebuildStudio().catch(() => {
      if (studio.seq !== request || !dialog.open) return;
      setLayerDiagnostic(false);
      invalidateFrontPreview();
      statusPill.textContent = '预览加载失败，请重新打开卡片或调整设置后重试。';
    });
  }

  function scheduleStudio() {
    invalidateFrontPreview();
    clearTimeout(stTimer);
    stTimer = setTimeout(requestStudioPreview, 35);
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
    selectPreviewMode('final');
    for (const slider of shaderSliders) {
      slider.value = slider.defaultValue;
      slider.dispatchEvent(new Event('input'));
    }
    studio.backStyle = 'gemini';
    relightEl.setAttribute('back-style', studio.backStyle);
    scheduleBackRender();
    relightEl.setAttribute('spin-mode', 'none');
    relightEl.setAttribute('loupe', 'false');
    studio.lightMode = 'follow';
    stopOrbitLight();
    if (typeof relightEl.setLightPosition === 'function') relightEl.setLightPosition(null, null, 1.25, false);

    document.querySelectorAll('#stBackGrid .sbtn').forEach(b => setStudioPressed(b, b.dataset.back === 'gemini'));
    document.querySelectorAll('#stLightModeSeg button').forEach(b => setStudioPressed(b, b.dataset.lmode === 'follow'));
    setStudioPressed(document.getElementById('stBtnSpin'), false);
    setStudioPressed(document.getElementById('stBtnFloat'), false);
    setStudioPressed(document.getElementById('stBtnLoupe'), false);
    if (lightOrb) { lightOrb.style.left = '68%'; lightOrb.style.top = '28%'; }
    updateStatusPill();
  }

  const designer = window.SGM_CARD_DESIGN;
  let studioSession = 0, savedDesign, originalLook;

  // Saved designs still shape the gallery preview and every build export card.
  function applySavedDesignLook(saved) {
    const look = saved || originalLook;
    studio.design = saved;
    studio.targetTier = look.tier;
    studio.targetElement = look.element;
    studio.level = Math.min(look.level,api.TIER_MAX_LEVEL[look.tier]);
    studio.backStyle = look.edge;
    relightEl.setAttribute('back-style',look.edge);
    document.querySelectorAll('#stBackGrid .sbtn').forEach(b => setStudioPressed(b,b.dataset.back === look.edge));
  }

  function variantHref(page, variant) {
    const target = new URL(page, location.href);
    if (variant) target.searchParams.set('variant', variant.id);
    if (LANG !== 'zh' || hadExplicitLang || new URLSearchParams(location.search).has('lang')) target.searchParams.set('lang', LANG);
    return target.href;
  }

  function updateStudioLinks(variant) {
    document.getElementById('stBtnOptimize').href = variantHref('index.html', variant);
    document.getElementById('stOpenDesigner').href = variantHref('designer.html', variant);
  }

  async function openStudio(variant) {
    const session = ++studioSession;
    const design = await designer.read(variant.id).catch(()=>null);
    if (session !== studioSession) return;
    selectPreviewMode('final');
    invalidateFrontPreview();
    relightEl.setBackContour(null);
    relightEl.removeAttribute('front-src');
    clearTimeout(stTimer);
    studio.variant = variant;
    studio.isAtomicDiamond = false;
    studioFlip.textContent = '翻转卡片';
    touchHint.textContent = frontHint;
    for (const id of ['stFS', 'stATK', 'stHP']) document.getElementById(id).textContent = '—';
    layerGrid.replaceChildren();
    const isNativeView = filter.view === 'native';
    studio.targetTier = isNativeView ? variant.tier : 3;
    studio.targetElement = '';
    studio.level = api.TIER_MAX_LEVEL[studio.targetTier];
    originalLook = {tier:studio.targetTier,level:studio.level,element:'',edge:'gemini'};
    savedDesign = design;
    applySavedDesignLook(design);
    studio.fullTree = !isNativeView;
    studio.marqueeLevel = isNativeView ? 0 : 11;
    studio.prestigeLevel = isNativeView ? 0 : 100;
    studio.visibleLayers = { bg: true, topFrame: true, portrait: true, bottomFrame: true, badges: true, text: true };
    studio.visibleParts = {};

    const title = document.getElementById('studioTitle');
    const en = document.createElement('span');
    en.className = 'studio-title-english';
    en.textContent = ` (${variant.en})`;
    title.replaceChildren(`${variant.chCN} · ${variant.cn}`, en);
    document.getElementById('studioSub').textContent = `原生品级：${TIER_ZH[variant.tier]}卡 · ${ELEM_ZH[variant.element] || ''}属性`;
    // Only gallery entries can open the studio; forward the selected entry,
    // not an arbitrary incoming query, old config hash or other URL state.
    updateStudioLinks(variant);
    abilities.open(variant, LANG);
    setStudioPressed(document.getElementById('stPresetMax'), !isNativeView);
    setStudioPressed(document.getElementById('stPresetNative'), isNativeView);

    syncStudioUI();
    if (!dialog.open) dialog.showModal();
    if (typeof relightEl.showFront === 'function') relightEl.showFront();
    for (const section of dialog.querySelectorAll('.studio-fold[open]')) section.open = false;
    studioWorkspace.reset();
    statusPill.textContent = '正在生成预览…';
    requestStudioPreview();
    initStudioBack(variant);
  }

  document.getElementById('studioClose')?.addEventListener('click', () => { stopOrbitLight(); dialog.close(); });
  dialog?.addEventListener('click', (e) => { if (e.target === dialog) { stopOrbitLight(); dialog.close(); } });
  dialog?.addEventListener('close', () => {
    ++studioSession;
    savedDesign = studio.design = null;
    stopOrbitLight();
    clearTimeout(stTimer);
    setLayerDiagnostic(false);
    invalidateFrontPreview();
    relightEl.setBackContour(null);
    resetStudioBack();
  });

  // Inspector tabs share one tab stop and keep the selected pane across studio visits.
  const inspectorTabs = Array.from(document.querySelectorAll('#stInspTabs [role="tab"]'));
  function selectInspectorTab(next) {
    const inspector = next.closest('.studio-inspector');
    const tabChanged = next.getAttribute('aria-selected') !== 'true';
    const bodyTop = inspector.closest('.studio-body').getBoundingClientRect().top;
    const headingAbove = inspector.getBoundingClientRect().top < bodyTop;
    for (const tab of inspectorTabs) {
      const selected = tab === next;
      tab.classList.toggle('active', selected);
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      const pane = document.getElementById(tab.getAttribute('aria-controls'));
      pane.classList.toggle('active', selected);
      pane.hidden = !selected;
    }
    if (tabChanged) {
      if (!studioNarrow.matches) inspector.scrollTop = 0;
      else if (headingAbove) scrollStudioSection(inspector);
    }
    next.focus({ preventScroll: true });
  }

  inspectorTabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectInspectorTab(tab));
    tab.addEventListener('keydown', e => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const count = inspectorTabs.length;
      let next;
      switch (e.key) {
        case 'ArrowLeft': next = (index + count - 1) % count; break;
        case 'ArrowRight': next = (index + 1) % count; break;
        case 'Home': next = 0; break;
        case 'End': next = count - 1; break;
        default: return;
      }
      e.preventDefault();
      selectInspectorTab(inspectorTabs[next]);
    });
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
    if (studioNarrow.matches) studioWorkspace.show('preview');
    selectPreviewMode('final');
    relightEl.setAttribute('spin-mode', 'none');
    setStudioPressed(document.getElementById('stBtnSpin'), false);
    setStudioPressed(document.getElementById('stBtnFloat'), false);
    if (typeof relightEl.showFront === 'function') relightEl.showFront();
    if (typeof relightEl.playAwakenReveal === 'function') {
      relightEl.playAwakenReveal();
    }
    updateStatusPill();
  });
  document.getElementById('stDebugDock')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-debug]');
    if (!btn) return;
    selectPreviewMode(btn.dataset.debug);
  });

  // Stage Motion Controls
  document.getElementById('stBtnFlip')?.addEventListener('click', () => {
    if (typeof relightEl.flip === 'function') relightEl.flip();
  });
  document.getElementById('stBtnSpin')?.addEventListener('click', (e) => {
    const on = !e.currentTarget.classList.contains('active');
    setStudioPressed(e.currentTarget, on);
    setStudioPressed(document.getElementById('stBtnFloat'), false);
    relightEl.setAttribute('spin-mode', on ? 'turntable' : 'none');
  });
  document.getElementById('stBtnFloat')?.addEventListener('click', (e) => {
    const on = !e.currentTarget.classList.contains('active');
    setStudioPressed(e.currentTarget, on);
    setStudioPressed(document.getElementById('stBtnSpin'), false);
    relightEl.setAttribute('spin-mode', on ? 'float' : 'none');
  });
  document.getElementById('stBtnLoupe')?.addEventListener('click', (e) => {
    const on = !e.currentTarget.classList.contains('active');
    setStudioPressed(e.currentTarget, on);
    relightEl.setAttribute('loupe', on ? 'true' : 'false');
  });
  document.getElementById('stBtnGyro')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const on = !btn.classList.contains('active');
    if (on && typeof relightEl.requestGyro === 'function') {
      try { setStudioPressed(btn, Boolean(await relightEl.requestGyro())); } catch { setStudioPressed(btn, false); }
    } else {
      relightEl.setAttribute('gyro', 'false');
      setStudioPressed(btn, false);
    }
  });

  document.getElementById('stBackGrid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-back]');
    if (!btn) return;
    document.querySelectorAll('#stBackGrid .sbtn').forEach(b => setStudioPressed(b, b === btn));
    studio.backStyle = btn.dataset.back;
    relightEl.setAttribute('back-style', btn.dataset.back);
    renderStudioBack();
  });

  // Real-Time Spotlight Rig
  document.getElementById('stLightModeSeg')?.addEventListener('click', (e) => {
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
    const moves = {ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step]};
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
  lightPad?.addEventListener('pointerdown', (e) => { padDrag = true; lightPad.setPointerCapture(e.pointerId); updateLightPadFromEvent(e); });
  lightPad?.addEventListener('pointermove', (e) => { if (padDrag) updateLightPadFromEvent(e); });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    lightPad.addEventListener(event, () => { padDrag = false; });
  }

  const shaderSliders = [];
  function bindShaderSlider(slId, valId, attr, fmt) {
    const slider = document.getElementById(slId);
    shaderSliders.push(slider);
    slider.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      document.getElementById(valId).textContent = fmt(v);
      relightEl.setAttribute(attr, String(v));
    });
  }
  bindShaderSlider('stSlDepth',  'stValDepth',  'depth',           v => v.toFixed(3));
  bindShaderSlider('stSlSpread', 'stValSpread', 'layer-spread',    v => `${v.toFixed(2)}×`);
  diagnosticButton.addEventListener('click', () => {
    if (studio.layerDiagnostic) return setLayerDiagnostic(false);
    if (!studio.latest) return;
    setLayerDiagnostic(true);
    const layers = studio.latest.layersRef?.deref();
    if (layers) uploadDiagnosticAtlas(layers);
    else scheduleStudio();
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
    setStudioPressed(e.currentTarget, true);
    setStudioPressed(document.getElementById('stPresetNative'), false);
    syncStudioUI(); scheduleStudio();
  });
  document.getElementById('stPresetNative')?.addEventListener('click', (e) => {
    if (!studio.variant) return;
    studio.targetTier = studio.variant.tier;
    studio.targetElement = '';
    studio.level = api.TIER_MAX_LEVEL[studio.targetTier];
    studio.fullTree = false; studio.marqueeLevel = 0; studio.prestigeLevel = 0;
    setStudioPressed(e.currentTarget, true);
    setStudioPressed(document.getElementById('stPresetMax'), false);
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
  for (const [id, field] of [['stSlMA','marqueeLevel'],['stSlPA','prestigeLevel']]) {
    document.getElementById(id).addEventListener('input', e => {
      studio[field] = Number(e.target.value);
      syncStudioUI();
      scheduleStudio();
    });
  }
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
  gifButton.addEventListener('click', () => {
    if (gifJob) return gifJob.stop();
    if (!studio.latest || !studio.variant || !relightEl.canRelight) return;
    const filename = `sgm-holo-${studio.variant.id}-front.gif`;
    let capture, worker;
    const job = gifJob = {stop(message) {
      if (gifJob !== job) return;
      gifJob = null;
      worker?.terminate();
      capture?.release();
      gifButton.textContent = message || gifLabel;
    }};
    const fail = () => job.stop('GIF 生成失败 · 重试');
    try {
      capture = relightEl.captureFrontSequence(360,480);
      worker = new Worker('./src/card-gif-worker.mjs',{type:'module'});
      gifButton.textContent = '取消 GIF · 准备中';
      worker.onerror = worker.onmessageerror = fail;
      worker.onmessage = ({data}) => {
        if (gifJob !== job) return;
        try {
          if (data.bytes) {
            const url = URL.createObjectURL(new Blob([data.bytes],{type:'image/gif'}));
            setTimeout(()=>URL.revokeObjectURL(url),30000);
            triggerDownload(url,filename);
            return job.stop();
          }
          const pixels = capture.render(data.t);
          worker.postMessage({pixels},[pixels.buffer]);
          if (data.progress !== undefined) gifButton.textContent = `取消 GIF · ${data.progress}%`;
        } catch { fail(); }
      };
    } catch { fail(); }
  });
  document.getElementById('stBtnSave2D')?.addEventListener('click', () => {
    if (!studio.latest || !studio.variant) return;
    triggerDownload(studio.latest.png2dUrl, `sgm-2d-${studio.variant.id}-t${studio.targetTier}-lv${studio.level}.png`);
  });
  document.getElementById('stBtnSave3D')?.addEventListener('click', () => {
    if (!studio.variant || !studio.latest) return;
    const url = typeof relightEl.captureSnapshot === 'function'
      ? relightEl.captureSnapshot('image/png', undefined, { width: 720, height: 960 })
      : relightEl.shadowRoot?.querySelector('canvas')?.toDataURL('image/png');
    if (url) triggerDownload(url, `sgm-3d-holo-${studio.variant.id}.png`);
  });
  document.getElementById('stBtnSaveGbuf')?.addEventListener('click', () => {
    if (!studio.latest || !studio.variant) return;
    triggerDownload(studio.latest.gbufUrl, `sgm-gbuffer-2x2-${studio.variant.id}.png`);
  });


  // =========================================================================
  // Diamond card back data, editing and image export.
  // A new variant, edit or refresh invalidates any pending canvas render.
  let backRenderTimer;
  let backRenderId = 0;
  let backLoadId = 0;
  const backSave = document.getElementById('stBtnSaveBack');
  const backSaveQuick = document.getElementById('stBtnSaveBackQuick');
  const backFlip = document.getElementById('stBtnFlipToBack');
  const backSync = document.getElementById('stBtnSyncOpt');
  const backSource = document.getElementById('stBackSourceLabel');
  const backMini = document.getElementById('stBackSummaryMini');
  const backList = document.getElementById('stBackSlotList');
  const backInputs = ['stBackWatermark', 'stBackSerial'].map(id => document.getElementById(id));
  const backTribute = document.getElementById('stBackEasterEgg');
  const escapeOption = value => String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);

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

  function invalidateBackRender() {
    clearTimeout(backRenderTimer);
    backSave.disabled = true;
    backSaveQuick.disabled = true;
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
    if (backTribute) backTribute.value = '';
    backList.replaceChildren();
    for (const input of backInputs) {
      input.value = '';
      input.disabled = true;
    }
  }

  function scheduleBackRender() {
    const request = invalidateBackRender();
    if (studio.backBuild && studio.latest?.backContour) backRenderTimer = setTimeout(() => renderStudioBack(request), 60);
  }

  async function renderStudioBack(request = invalidateBackRender()) {
    const backApi = window.SGM_CARD_BACK;
    const front = studio.latest;
    if (!backApi || !studio.variant || !studio.backBuild || !front?.backContour) return;
    const totals = backApi.summarizeTotals(studio.backBuild);
    backMini.textContent = totals.items.slice(0, 3).map(x => x.text).join(' · ') || '无已配置词条';
    try {
      const canvas = await backApi.renderCardBackCanvas({
        variant: studio.variant, build: studio.backBuild, backStyle: studio.backStyle,
        design:{...studio.design, element:studio.targetElement},
        charCn: studio.variant.chCN || '', contour: front.backContour,
      });
      if (request !== backRenderId || !dialog.open || front !== studio.latest) return;
      const backImage = relightEl.shadowRoot?.querySelector('[part=back-image]');
      if (backImage) backImage.alt = canvas.ariaLabel || '卡背属性';
      relightEl.setAttribute('back-src', canvas.toDataURL('image/png'));
      studio.backCanvas = canvas;
      backSave.disabled = false;
      backSaveQuick.disabled = false;
      backFlip.disabled = false;
    } catch {
      if (request !== backRenderId) return;
      relightEl.removeAttribute('back-src');
      backSource.textContent = '未能生成卡背，可以重新读取方案后重试。';
    }
  }

  // Only replace summary text on edits. The focused controls and the open
  // disclosure must survive saves, preview renders and guest removal.
  function refreshBackSlotSummary(card, slot) {
    const select = card.querySelector('[data-field="moveId"]');
    card.querySelector('.back-slot-name').textContent = select.value
      ? select.selectedOptions[0].text
      : card.classList.contains('is-guest') ? '未选择客串' : '未选择招式';
    const stats = [];
    for (const sub of slot.substats || []) {
      if (!sub) continue;
      const stat = window.SGM_CARD_BACK.STAT_DEFS.find(def => def.id === sub.stat);
      if (!stat) continue;
      const item = document.createElement('span');
      item.textContent = `${stat.short} ${stat.neg ? '−' : '+'}${Math.round(sub.pct)}%`;
      stats.push(item);
    }
    card.querySelector('.back-slot-stats').replaceChildren(...stats);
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
    if (backTribute) backTribute.value = build.easterEgg || '';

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
          <input type="number" inputmode="numeric" min="0" max="99" step="1" value="${s == null ? '' : Math.round(s.pct)}" ${s == null ? 'disabled' : ''} data-slot="${idx}" data-sub="${si}" data-field="pct" aria-label="槽位 ${idx+1} 词条 ${si+1} 百分比">
        </div>
      `).join('');
      return `
        <details name="stBackSlots" class="back-slot-card${isGuest ? ' is-guest' : ''}">
          <summary class="back-slot-head">
            <span class="back-slot-badge">${isGuest ? '客串' : '招式 ' + (idx + 1)}</span>
            <span class="back-slot-name"></span>
            <span class="back-slot-stats"></span>
          </summary>
          <div class="back-slot-edit">
            <select aria-label="${isGuest ? '客串角色' : '招式 ' + (idx+1)}" data-slot="${idx}" data-field="moveId">${opts}</select>
            <div class="back-sub-grid">${subHtml}</div>
          </div>
        </details>
      `;
    }).join('');
    allSlots.forEach(({ data }, i) => refreshBackSlotSummary(listEl.children[i], data));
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
    studio.backBuild = backApi.resolveBuildForVariant(variant, catalog, allVariants, { ignoreCustom, lang: LANG });
    for (const input of backInputs) input.disabled = false;
    backSync.disabled = false;
    renderBackEditorUI();
    scheduleBackRender();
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
  backList?.addEventListener('toggle', (e) => {
    const slot = e.target;
    if (!slot.open || slot.parentElement !== backList) return;
    // Older WebViews ignore the native exclusive <details name> group.
    for (const other of backList.querySelectorAll('details[open]')) {
      if (other !== slot) other.open = false;
    }
    slot.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, true);

  function editBackSlot(e) {
    const el = e.target;
    if (!studio.backBuild || el.dataset.slot == null) return;
    if (e.type === 'input' && (el.dataset.field !== 'pct' || !el.value || !el.validity.valid)) return;
    const slotIdx = Number(el.dataset.slot);
    const target = slotIdx === 5 ? studio.backBuild.guest : studio.backBuild.moves[slotIdx];
    if (!target) return;
    const card = el.closest('.back-slot-card');
    if (el.dataset.field === 'moveId') {
      target.moveId = el.value || null;
      if (!target.moveId && slotIdx === 5) {
        target.substats = [];
        for (const field of card.querySelectorAll('[data-sub]')) {
          field.value = '';
          if (field.dataset.field === 'pct') field.disabled = true;
        }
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
        if (e.type === 'change') el.value = pct;
        if (target.substats[si].pct === pct) return;
        target.substats[si].pct = pct;
      }
    }
    refreshBackSlotSummary(card, target);
    persistAndRefreshBack();
  }
  backList?.addEventListener('input', editBackSlot);
  backList?.addEventListener('change', editBackSlot);
  document.getElementById('stBtnFlipToBack')?.addEventListener('click', () => {
    studioWorkspace.show('preview');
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
  function exportStudioBack() {
    if (!studio.backCanvas || !studio.variant) return;
    triggerDownload(studio.backCanvas.toDataURL('image/png'), `sgm-card-back-${studio.variant.id}.png`);
  }
  backSave.addEventListener('click', exportStudioBack);
  backSaveQuick.addEventListener('click', exportStudioBack);
  document.getElementById('stExportMenu').addEventListener('click', event => {
    // GIF generation is cancellable. Keep the progress button reachable.
    if (gifButton.contains(event.target)) return;
    if (!event.target.closest('.studio-export-options button:enabled')) return;
    document.getElementById('stExportMenu').open = false;
    document.getElementById('stExportSummary').focus({preventScroll: true});
  });

  // Language picker. Gallery content stays Chinese; only the shared chrome,
  // the codex tabs and the boss archive follow the chosen language.
  Locale.bindPicker(document.getElementById('langBtn'), setLanguage, () => LANG);
  if (!Locale.base.has(initialLang)) setLanguage(initialLang).catch(() => {});

  // Boot after font is ready
  Promise.all([
    document.fonts?.load('700 31px "Washington"').catch(() => {}),
    document.fonts?.ready || Promise.resolve(),
  ]).then(() => {
    renderGrid();
    const deepLink = new URLSearchParams(location.search).get('variant');
    if (!deepLink || activeCodex !== 'fighters') return;
    const match = allVariants.find(v => v.id === deepLink);
    if (match) openStudio(match);
  });
})();

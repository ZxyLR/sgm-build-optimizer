/*
 * src/gallery.js — Fighter & Boss Codex + 6-Layer True-Split 2D->3D Holographic Studio
 * Displays all 311 variants and opens a full Physical Relight Workbench (<relight-card>)
 * matching & surpassing banana-relight-card with true 6-layer interactive split inspection.
 * Custom card design lives on its own page (designer.html); this page only reads it.
 */
(function () {
  'use strict';

  const GALLERY_ASSET_QUERY = (() => {
    try { return new URL(document.currentScript?.src || location.href).search; } catch { return ''; }
  })();
  let studioScriptsPromise = null;
  let webglContextLostWired = false;
  function loadScriptOrdered(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Failed to load ' + src));
      document.head.append(s);
    });
  }
  function wireRelightContextLost() {
    if (webglContextLostWired) return;
    const canvas = relightEl?.shadowRoot?.querySelector('canvas');
    if (!canvas) return;
    webglContextLostWired = true;
    canvas.addEventListener('webglcontextlost', () => {
      loadedStudioSource = null;
      gifJob?.stop();
      gifButton.disabled = studio3DExport.disabled = true;
      setLayerDiagnostic(false);
    });
  }
  function ensureStudioScripts() {
    if (customElements.get('relight-card') && window.SGM_CARD_BACK && window.SGM_CARD_DESIGN) {
      wireRelightContextLost();
      return Promise.resolve();
    }
    if (studioScriptsPromise) return studioScriptsPromise;
    const queue = [
      !customElements.get('relight-card') && './src/relight-shaders.js',
      !customElements.get('relight-card') && './src/relight-pipeline.js',
      !customElements.get('relight-card') && './src/relight-card.js',
      !window.SGM_CARD_BACK_FILM && './src/card-back-film.js',
      !window.SGM_CARD_BACK_FRAME && './src/card-back-frame.js',
      !window.SGM_CARD_EDITION && './src/card-edition.js',
      !window.SGM_CARD_DESIGN && './src/card-design.js',
      !window.SGM_CARD_BACK && './src/card-back.js',
    ].filter(Boolean);
    studioScriptsPromise = queue.reduce(
      (p, path) => p.then(() => loadScriptOrdered(path + GALLERY_ASSET_QUERY)),
      Promise.resolve()
    ).then(() => customElements.whenDefined('relight-card'))
     .then(() => { wireRelightContextLost(); })
     .catch((err) => { studioScriptsPromise = null; throw err; });
    return studioScriptsPromise;
  }

  // Expose the lazy-load queue so tests and deep-link warmups can await the
  // same script order without opening the studio dialog first.
  window.SGM_GALLERY = { ensureStudioScripts };

  const api = window.SGM_NATIVE_CARD;
  const { mirrorCardContour } = api;
  const Locale = window.SGM_LOCALES;
  const allVariants = typeof VARIANTS !== 'undefined' ? VARIANTS.slice() : [];
  const TIER_ZH = ['铜', '银', '金', '钻'];
  const ELEM_ZH = { light: '光', dark: '暗', fire: '火', water: '水', wind: '风', neutral: '无' };
  const BANANA_GBUFFER_MAP = {
    mekaStar: { src: './data/gbuffer/mekaStar.webp', label: 'Gemini Nano Banana 3 · 3D 升级版' },
    rei: { src: './data/gbuffer/rei.webp', label: 'Gemini Nano Banana 3 · 3D 升级版' },
    sShine: { src: './data/gbuffer/sShine.webp', label: 'Gemini Nano Banana 3 · 3D 升级版' },
    tKnight: { src: './data/gbuffer/tKnight.webp', label: 'Gemini Nano Banana 3 · 3D 升级版' },
    hMetal: { src: './data/gbuffer/hMetal.webp', label: 'Gemini Nano Banana 3 · 3D 升级版' },
    sOut: { src: './data/gbuffer/sOut.webp', label: 'Gemini Nano Banana 3 · 3D 升级版' },
    dLocked: { src: './data/gbuffer/dLocked.webp', label: 'Gemini Nano Banana 3 · 3D 升级版' },
    fTrap: { src: './data/gbuffer/fTrap.webp', label: 'Gemini Nano Banana 3 · 3D 升级版' },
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

  // Language: ?lang=… and the stored choice stay in sync with the locale packs.
  const hadExplicitLang = new URLSearchParams(location.search).has('lang');
  const initialLang = Locale.initial();
  let LANG = initialLang;
  const readyAtBoot = initialLang === 'zh' || !!Locale.game(initialLang);
  let languageSequence = 0;
  let gridReady = false;
  if (readyAtBoot) {
    // persist('zh') strips ?lang=zh from the address bar; keep the explicit
    // parameter so shared links stay explicit, and only refresh storage.
    if (initialLang === 'zh' && hadExplicitLang) {
      try { localStorage.setItem('sgm_lang', 'zh'); } catch {}
    } else {
      Locale.persist(initialLang);
    }
  }
  document.documentElement.lang = Locale.langTag(initialLang);
  const ui = (key, ...values) => {
    const text = window.SGM_GALLERY_I18N.text(key, LANG) ?? window.SGM_LAYER_I18N.text(key, LANG) ?? key;
    return values.length ? Locale.fill(text, values) : text;
  };

  // Capture *only* the static UI once, before any official game text, user
  // names or saved builds are inserted. Repeated switches always use the
  // original keys, not a reverse lookup of the previous translation.
  const staticLabels = [];
  for (const el of document.querySelectorAll('#repoLink, #codexPaneFighters *, #studioDialog *')) {
    if (el.closest('[data-i18n-skip]')) continue;
    for (const attr of ['aria-label', 'data-tip', 'placeholder']) {
      const key = el.getAttribute(attr);
      if (key && window.SGM_GALLERY_I18N.text(key, 'zh')) {
        staticLabels.push(() => el.setAttribute(attr, ui(key)));
      }
    }
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE) continue;
      const original = node.data;
      const key = original.trim();
      if (key && window.SGM_GALLERY_I18N.text(key, 'zh')) {
        staticLabels.push(() => { node.data = original.replace(key, () => ui(key)); });
      }
    }
  }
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
      const label = ui(theme === 'dark' ? '浅色模式' : '深色模式');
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

  // Gallery filter state
  const search = document.getElementById('gallerySearch');
  const quickStudio = document.getElementById('openStudioQuick');
  const resetButton = document.getElementById('galleryReset');
  const empty = document.getElementById('galleryEmpty');
  const toggleCharacters = document.getElementById('toggleCharacters');
  let searchTimer;
  const filter = { query: search.value, ch: 'all', tier: 'all', elem: 'all' };
  // Sorting is always on: 战力 high-to-low by default, and every key keeps its
  // own direction so switching back and forth never loses the last choice.
  const sortState = { key: 'fs', desc: { fs: true, atk: true, hp: true } };

  // Official character mastery totems. Names live in the tooltip only.
  const CHAR_MASTERY_ICON = {
    an: 'Annie', be: 'Beowulf', bb: 'BigBand', bd: 'BlackDahlia',
    ce: 'Cerebella', db: 'Double', do: 'Double', el: 'Eliza', fi: 'Filia',
    fu: 'Fukua', ma: 'Marie', mf: 'MsFortune', pw: 'Painwheel',
    pa: 'Parasoul', pe: 'Peacock', rf: 'Robofortune', sq: 'Squigly',
    um: 'Umbrella', va: 'Valentine',
  };
  const charInfoMap = new Map(allVariants.map(v => [v.ch, v.chCN]));
  const charTip = ch => LANG === 'zh' ? charInfoMap.get(ch) || ch
    : Locale.game(LANG)?.characters?.[ch] || Locale.game('en').characters[ch] || ch;
  const variantName = v => LANG === 'zh' ? v.cn : Locale.game(LANG)?.variants?.[v.id] || v.en;
  const variantTag = v => {
    const tier = ui(TIER_ZH[v.tier] + '卡');
    const elem = ui(ELEM_ZH[v.element] + '属性');
    return (LANG === 'zh' ? '原生' : '') + tier + ' · ' + elem;
  };
  const charFilter = document.getElementById('charFilter');
  if (charFilter) {
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'chip active';
    allBtn.dataset.ch = 'all';
    allBtn.textContent = ui('全部');
    charFilter.appendChild(allBtn);
    for (const ch of charInfoMap.keys()) {
      const icon = CHAR_MASTERY_ICON[ch];
      if (!icon) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip icon-chip char-totem';
      btn.dataset.ch = ch;
      btn.dataset.tip = charTip(ch);
      btn.setAttribute('aria-label', charTip(ch));
      const img = document.createElement('img');
      img.src = `./data/art/official/${icon}_MasteryIcon.png`;
      img.alt = '';
      img.width = 28;
      img.height = 28;
      img.decoding = 'async';
      btn.appendChild(img);
      charFilter.appendChild(btn);
    }
  }

  function syncCharTotemTips() {
    if (!charFilter) return;
    charFilter.querySelector('[data-ch="all"]').textContent = ui('全部');
    for (const btn of charFilter.querySelectorAll('.char-totem')) {
      const tip = charTip(btn.dataset.ch);
      btn.dataset.tip = tip;
      btn.setAttribute('aria-label', tip);
    }
  }

  // Shared fixed tooltip for icon chips: mouse hover, keyboard focus and a
  // 360 ms mobile long-press. Labels never print inside the buttons.
  const iconTooltip = document.getElementById('iconTooltip');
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
      // The finger release must not also toggle the filter.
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

  const cardGrid = document.getElementById('cardGrid');
  const galleryCount = document.getElementById('galleryCount');
  let observer = null;

  // Sorting never narrows the list, so the count keeps reporting the full roster.
  function hasFilters() {
    return Boolean(filter.query.trim()) || filter.ch !== 'all' || filter.tier !== 'all' || filter.elem !== 'all';
  }

  // FS-descending is the default gallery order. Cache per fighter so filtering
  // and tile painting never recompute the same recorded max-level stats twice.
  const statsCache = new Map();
  function statsFor(v) {
    let stats = statsCache.get(v.id);
    if (!stats) {
      stats = api.computeFighterStats(v, { targetTier: 3, level: 60, fullTree: true, marqueeLevel: 11, prestigeLevel: 100 });
      statsCache.set(v.id, stats);
    }
    return stats;
  }

  function filteredVariants() {
    const q = filter.query.trim().toLowerCase();
    return allVariants.filter((v) => {
      if (filter.ch !== 'all' && v.ch !== filter.ch) return false;
      if (filter.tier !== 'all' && String(v.tier) !== filter.tier) return false;
      if (filter.elem !== 'all' && v.element !== filter.elem) return false;
      if (q) {
        const hay = [variantName(v), charTip(v.ch), v.cn, v.en, v.chCN, Locale.game('en').characters[v.ch], v.id].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort(compareVariants);
  }

  // Sorting borrows the same view stats the tiles print, so the order always
  // matches the numbers a visitor can read. Each key remembers its direction;
  // clicking the highlighted key flips it in place instead of leaving the key.
  function compareVariants(a, b) {
    const key = sortState.key;
    const dir = sortState.desc[key] ? -1 : 1;
    if (key !== 'fs') {
      const delta = (statsFor(a)[key] - statsFor(b)[key]) * dir;
      if (delta) return delta;
      // Stats tie: the stronger fighter still leads, whatever the direction.
      return statsFor(b).fs - statsFor(a).fs || b.tier - a.tier || a.id.localeCompare(b.id);
    }
    return (statsFor(a).fs - statsFor(b).fs) * dir || b.tier - a.tier || a.id.localeCompare(b.id);
  }

  async function paintTile(tile, variant) {
    if (tile.dataset.painted === 'max') return;
    tile.dataset.painted = 'max';
    const wrap = tile.querySelector('.tile-canvas-wrap');
    if (!wrap) return;
    const res = await api.renderModularNativeCard({
      variant, targetTier: 3, level: 60, fullTree: true, marqueeLevel: 11, prestigeLevel: 100, lang: LANG, scale: 1,
    });
    if (tile.dataset.painted !== 'max') return;
    wrap.innerHTML = '';
    wrap.appendChild(res.canvas);
  }

  // Canvas composites are heavy; keep at most three in flight so scrolling
  // 311 cards stays responsive instead of blocking on a long paint burst.
  const PAINT_CONCURRENCY = 3;
  const paintQueue = [];
  let paintActive = 0;
  let paintScheduled = false;
  function drainPaintQueue() {
    paintScheduled = false;
    while (paintActive < PAINT_CONCURRENCY && paintQueue.length) {
      const job = paintQueue.shift();
      if (!job.tile.isConnected) continue;
      paintActive++;
      paintTile(job.tile, job.variant)
        .catch(() => {})
        .finally(() => {
          paintActive--;
          if (paintQueue.length) schedulePaintDrain();
        });
    }
  }
  function schedulePaintDrain() {
    if (paintScheduled) return;
    paintScheduled = true;
    requestAnimationFrame(drainPaintQueue);
  }
  function queuePaint(tile, variant) {
    paintQueue.push({ tile, variant });
    schedulePaintDrain();
  }

  function renderGrid() {
    if (!gridReady) return;
    clearTimeout(searchTimer);
    if (observer) observer.disconnect();
    paintQueue.length = 0;
    const list = filteredVariants();
    galleryCount.textContent = hasFilters()
      ? ui('匹配 {0} / {1} 个变体', list.length, allVariants.length)
      : ui('共 {0} 个变体', allVariants.length);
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
        if (v) queuePaint(tile, v);
      }
    }, { rootMargin: '260px 0px' });

    const frag = document.createDocumentFragment();
    for (const v of list) {
      const stats = statsFor(v);

      const tile = document.createElement('article');
      tile.className = 'fighter-tile';
      tile.tabIndex = 0;
      tile.setAttribute('role', 'button');
      tile.setAttribute('aria-haspopup', 'dialog');
      const name = variantName(v);
      const character = charTip(v.ch);
      const tag = variantTag(v);
      tile.setAttribute('aria-label', [
        character, name, tag, ui('攻击') + ' ' + stats.atk, ui('生命') + ' ' + stats.hp,
        ui('战斗力') + ' ' + stats.fsExact, ui('查看卡面和技能'),
      ].join(' · '));
      tile._variant = v;
      if (hasBananaAsset(v)) tile.title = ui(BANANA_GBUFFER_MAP[v.id].label);
      tile.innerHTML = `
        <div class="tile-canvas-wrap"></div>
        <div class="tile-info">
          <div class="tile-head">
            <div class="tile-name"></div>
            <div class="tile-stats">
              <span class="tile-atk"><b>ATK</b>${stats.atk.toLocaleString('en-US')}</span>
              <span class="tile-hp"><b>HP</b>${stats.hp.toLocaleString('en-US')}</span>
            </div>
          </div>
          <span class="tile-tag"></span>
          <div class="tile-sub">
            <span class="tile-character"></span>
            <span class="tile-fs">FS ${stats.fsExact}</span>
          </div>
        </div>
      `;
      const nameSlot = tile.querySelector('.tile-name');
      nameSlot.textContent = name;
      if (LANG === 'zh' && v.en !== name) {
        const secondary = document.createElement('small');
        secondary.lang = 'en';
        secondary.textContent = v.en;
        nameSlot.append(secondary);
      }
      tile.querySelector('.tile-character').textContent = character;
      tile.querySelector('.tile-tag').textContent = tag;
      tile.addEventListener('click', () => openStudio(v));
      tile.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openStudio(v); }
      });
      observer.observe(tile);
      frag.appendChild(tile);
    }
    cardGrid.appendChild(frag);
  }

  // The plaque font may arrive after the first tiles painted. Re-observe only
  // those tiles so they repaint with Washington without blocking first paint.
  function refreshPaintedTiles() {
    if (!observer) return;
    for (const tile of cardGrid.querySelectorAll('.fighter-tile')) {
      if (!tile.dataset.painted) continue;
      tile.dataset.painted = '';
      observer.observe(tile);
    }
  }

  quickStudio.addEventListener('click', () => {
    const list = filteredVariants();
    let pick = hasFilters() ? list[0] : null;
    if (!pick && !hasFilters()) {
      let last = null;
      try { last = sessionStorage.getItem('sgm_last_variant'); } catch {}
      pick = (last && list.find(v => v.id === last)) || list.find(v => v.id === 'gGremlin') || list[0];
    }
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
    toggleCharacters.textContent = ui(expanded ? '收起' : '展开');
    if (!expanded) revealChip(charFilter.querySelector('.active'));
  }
  toggleCharacters.addEventListener('click', () => {
    expandCharacters(!charFilter.classList.contains('expanded'));
  });

  const choices = [
    ['tierFilter', 'tier'], ['elemFilter', 'elem'], ['charFilter', 'ch'],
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
  // One key per row: clicking a dimmed key selects it at its stored direction,
  // clicking the highlighted key flips that direction in place.
  const SORT_KEYS = { fs: '战力', atk: '攻击', hp: '生命' };
  const sortGroup = document.getElementById('gallerySort');
  const sortButtons = sortGroup ? [...sortGroup.querySelectorAll('button[data-sort]')] : [];
  function syncSort() {
    for (const btn of sortButtons) {
      const key = btn.dataset.sort;
      const desc = sortState.desc[key];
      btn.setAttribute('aria-pressed', String(key === sortState.key));
      const label = btn.querySelector('.sort-label');
      if (label) label.textContent = ui(SORT_KEYS[key]);
      const arrow = btn.querySelector('.sort-arrow');
      if (arrow) arrow.textContent = desc ? '↓' : '↑';
      btn.setAttribute('aria-label', ui(SORT_KEYS[key]) + ' · ' + ui(desc ? '从高到低' : '从低到高'));
    }
  }
  syncSort();
  sortGroup?.addEventListener('click', e => {
    const button = e.target.closest('button[data-sort]');
    if (!button) return;
    const key = button.dataset.sort;
    if (sortState.key === key) sortState.desc[key] = !sortState.desc[key];
    else sortState.key = key;
    syncSort();
    renderGrid();
  });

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
    staticLabels.forEach(update => update());
    syncSort();
    syncCharTotemTips();
    toggleCharacters.textContent = ui(charFilter.classList.contains('expanded') ? '收起' : '展开');
    if (tipTarget) showTooltip(tipTarget);
    renderCodexLabels();
    applyTheme(document.documentElement.dataset.theme || preferredTheme());
    syncCodexChrome();
  }

  async function setLanguage(next) {
    const seq = ++languageSequence;
    let failure;
    try { await Locale.load(next); }
    catch (error) {
      if (seq !== languageSequence) return;
      if (gridReady) throw error;
      // A cold offline deep link must still show a coherent built-in UI.
      next = 'en';
      failure = error;
    }
    if (seq !== languageSequence) return;
    LANG = next;
    // Keep the requested URL on an initial network error so a reload can
    // retry it. A user-initiated change only persists after its pack loads.
    if (!failure) Locale.persist(next);
    document.documentElement.lang = Locale.langTag(LANG);
    renderChrome();
    raidCodex.renderAll();
    studio.lang = LANG;
    if (!gifJob) gifButton.textContent = gifLabel();
    renderContent();
    if (dialog.open && studio.variant) {
      updateStudioTitle(studio.variant);
      updateStudioLinks(studio.variant);
      abilities.open(studio.variant, LANG);
      syncStudioUI();
      updateFaceLabels(relightEl.isShowingBack?.());
      requestStudioPreview();
      initStudioBack(studio.variant);
    }
    window.dispatchEvent(new CustomEvent('sgm:langchange', { detail: { lang: LANG } }));
    if (failure) throw failure;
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

  // === Status peek: ability text keeps its codex links, but inside the gallery
  // they open a small overlay so the card and the move text stay put. ===
  const peek = document.getElementById('statusPeek');
  const peekIcon = document.getElementById('peekIcon');
  const peekName = document.getElementById('peekName');
  const peekSub = document.getElementById('peekSub');
  const peekType = document.getElementById('peekType');
  const peekDesc = document.getElementById('peekDesc');
  const peekLink = document.getElementById('peekLink');
  const peekClose = document.getElementById('peekClose');
  let peekEffects = null, peekReturn = null;
  let peekTypes;

  const STATUS_SELECTOR = 'a[href*="modifiers.html"][href*="#fx-"]';
  const statusRoots = [document.getElementById('stAbilityList'), document.getElementById('codexPaneBosses')].filter(Boolean);
  const statusVocab = new Map();

  // Boss paragraphs ship as plain strings, so the same status words are turned
  // into codex links here. Reusing the ability pack's status map keeps boss text
  // in step with fighter text and with the peek data.
  function loadStatusVocab(lang) {
    if (!statusVocab.has(lang)) {
      statusVocab.set(lang, fetch('./data/abilities/' + lang + '.json', { signal: AbortSignal.timeout(5000) })
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          const map = new Map(Object.entries(data?.statuses || {}).map(([id, name]) => [String(name).toLowerCase(), id]));
          const names = [...map.keys()].sort((a, b) => b.length - a.length)
            .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
          return { map, pattern: names.length ? new RegExp(names.join('|'), 'giu') : null };
        })
        .catch(() => { statusVocab.delete(lang); return null; }));
    }
    return statusVocab.get(lang);
  }

  function linkifyStatuses(root, vocab) {
    if (!root || !vocab?.pattern) return;
    const checkWord = !['zh', 'ja', 'ko'].includes(LANG);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!node.nodeValue?.trim()) return NodeFilter.FILTER_REJECT;
        if (!parent || parent.closest('a, b, strong, script, style, .latin')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    for (const node of texts) {
      const text = node.nodeValue;
      vocab.pattern.lastIndex = 0;
      if (!vocab.pattern.test(text)) continue;
      const fragment = document.createDocumentFragment();
      let start = 0, match;
      vocab.pattern.lastIndex = 0;
      while ((match = vocab.pattern.exec(text))) {
        const part = match[0], id = vocab.map.get(part.toLowerCase());
        const before = text[match.index - 1] || '', after = text[match.index + part.length] || '';
        if (!id || (checkWord && (/\p{L}/u.test(before) || /\p{L}/u.test(after)))) continue;
        fragment.append(text.slice(start, match.index));
        const link = document.createElement('a');
        link.textContent = part;
        link.href = 'modifiers.html?lang=' + LANG + '#fx-' + id;
        link.target = '_blank';
        link.rel = 'noopener';
        fragment.append(link);
        start = match.index + part.length;
      }
      fragment.append(text.slice(start));
      node.replaceWith(fragment);
    }
  }

  // Colour the inline status words before anyone clicks: buffs green, debuffs
  // red, unknown ids left as plain codex links.
  function paintStatusLinks() {
    if (!peekTypes) return;
    for (const root of statusRoots) {
      for (const link of root.querySelectorAll(STATUS_SELECTOR)) {
        const id = (link.getAttribute('href').split('#fx-')[1] || '').trim();
        const type = peekTypes.get(id);
        if (type === 'buff' || type === 'debuff') link.dataset.fx = type;
        else delete link.dataset.fx;
      }
    }
  }

  function loadPeekEffects() {
    if (!peekEffects) {
      peekEffects = fetch('./data/modifiers.json', { signal: AbortSignal.timeout(5000) })
        .then(r => r.ok ? r.json() : null)
        .then(data => (data?.effects || []).filter(e => e && typeof e.id === 'string'))
        .then(effects => {
          peekTypes = new Map(effects.map(effect => [effect.id, effect.type]));
          paintStatusLinks();
          return effects;
        })
        .catch(() => { peekEffects = null; return []; });
    }
    return peekEffects;
  }

  async function decorateStatuses() {
    const lang = LANG;
    // The boss vocabulary lives in the fighter ability pack. Only load it
    // here when the boss pane is open, keeping fighter abilities on demand.
    const [vocab] = await Promise.all([
      codexPaneBosses.hidden ? null : loadStatusVocab(lang),
      loadPeekEffects(),
    ]);
    if (lang !== LANG) return;  // a language switch landed mid-fetch
    // Only the boss ability copy: titles and summaries hold proper nouns such
    // as the boss name 末日陈述者, which must not be split into a status link.
    if (vocab && !codexPaneBosses.hidden) {
      for (const paragraph of codexPaneBosses.querySelectorAll('.abilities p')) linkifyStatuses(paragraph, vocab);
    }
    paintStatusLinks();
  }

  async function openStatusPeek(link) {
    const id = (link.getAttribute('href').split('#fx-')[1] || '').trim();
    if (!id) return;
    const effects = await loadPeekEffects();
    const fx = effects.find(e => e.id === id);
    if (!fx) { location.href = link.href; return; }  // data unavailable: keep the plain codex hop
    const zh = LANG === 'zh';
    peekName.textContent = link.textContent.trim() || (zh ? fx.zh : fx.en);
    peekSub.textContent = zh ? fx.en || '' : '';
    peekIcon.src = fx.icon || '';
    peekIcon.hidden = !fx.icon;
    peekType.textContent = ui(fx.type === 'debuff' ? '减益' : '增益');
    peekType.className = 'peek-type ' + (fx.type === 'debuff' ? 'debuff' : 'buff');
    peekDesc.textContent = (zh ? fx.desc : fx.descEn) || fx.desc || fx.descEn || '';
    peekLink.textContent = ui('查看状态图鉴');
    peekLink.href = 'modifiers.html?lang=' + LANG + '#fx-' + fx.id;
    peekClose.setAttribute('aria-label', ui('关闭'));
    peekReturn = link;
    if (!peek.open) peek.showModal();
    peekClose.focus({ preventScroll: true });
  }

  let statusFrame = 0;
  const queueStatuses = () => {
    if (statusFrame) return;
    statusFrame = requestAnimationFrame(() => { statusFrame = 0; decorateStatuses(); });
  };
  for (const root of statusRoots) new MutationObserver(queueStatuses).observe(root, { childList: true, subtree: true });
  new MutationObserver(queueStatuses).observe(codexPaneBosses, { attributeFilter: ['hidden'] });
  decorateStatuses();

  for (const root of statusRoots) {
    root.addEventListener('click', event => {
      const link = event.target.closest(STATUS_SELECTOR);
      if (!link || !root.contains(link)) return;
      event.preventDefault();
      openStatusPeek(link);
    });
  }
  peekClose?.addEventListener('click', () => peek.close());
  peek?.addEventListener('click', e => { if (e.target === peek) peek.close(); });
  peek?.addEventListener('close', () => {
    peekReturn?.focus?.({ preventScroll: true });
    peekReturn = null;
  });

  const studioNarrow = studioWorkspace.narrow;
  const studioFrontExports = ['stBtnSave2D', 'stBtnSaveGbuf'].map(id => document.getElementById(id));
  const studio3DExport = document.getElementById('stBtnSave3D');
  const gifButton = document.getElementById('stBtnSaveGif');
  const gifLabel = () => ui('正面 GIF · 2D → 全息');
  let gifJob;
  const studioFlip = document.getElementById('stBtnFlip');
  const bananaButton = document.getElementById('stBtnBanana');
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
  function updateFaceLabels(showingBack) {
    studioFlip.textContent = ui(showingBack ? '翻回正面' : '翻转卡片');
    touchHint.textContent = ui(showingBack ? '左右拖动看镭射 · 点「卡背」切换方案或样式' : '左右拖动旋转 · 双击复位');
    const front = relightEl.shadowRoot?.querySelector('[part=front-image]');
    if (front) front.alt = ui('正面原画');
  }
  relightEl.addEventListener('facechange', ({detail}) => updateFaceLabels(detail?.showingBack));
  let loadedStudioSource = null;
  wireRelightContextLost();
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
    lang: LANG,
    colorizeBg: true,
    visibleLayers: { bg: true, topFrame: true, portrait: true, bottomFrame: true, badges: true, text: true },
    visibleParts: {},
    isAtomicDiamond: false,
    layerDiagnostic: false,
    useBanana: false,
    debugMode: 'final',
    lightMode: 'manual', // 'follow' | 'orbit' | 'manual'
    backStyle: 'gemini',
    backOptions: [],
    selectedBackId: null,
    orbitRaf: 0,
    latest: null,
    seq: 0,
  };

  function hasBananaAsset(variant) {
    return Boolean(variant && Object.hasOwn(BANANA_GBUFFER_MAP, variant.id));
  }

  function matchesFlagshipArtwork() {
    // The prepared sheet also bakes in the portrait, score and level labels.
    return hasBananaAsset(studio.variant) && !studio.design && studio.targetTier === 3 &&
      (!studio.targetElement || studio.targetElement === studio.variant.element) &&
      studio.lang === 'zh' && studio.colorizeBg && studio.compactScore &&
      studio.level === 60 && studio.fullTree && studio.marqueeLevel === 11 && studio.prestigeLevel === 100 &&
      !Object.values(studio.visibleLayers).includes(false) && !Object.values(studio.visibleParts).includes(false);
  }

  function isFlagshipBananaActive() {
    return studio.useBanana === true && !studio.layerDiagnostic && matchesFlagshipArtwork();
  }

  let flagshipSourceActive = false;
  function syncBananaRelightMode(flagshipActive, reset = false) {
    relightEl.toggleAttribute('protected-detail', true);
    relightEl.removeAttribute('material-map');
    // Keep user-adjusted sliders intact when rebuilding the same mode.
    const switching = flagshipSourceActive !== flagshipActive;
    if (!reset && !switching) return;
    if (switching) {
      flagshipSourceActive = flagshipActive;
      loadedStudioSource = null;
      relightEl.removeAttribute('src');
    }
    relightEl.toggleAttribute('banana-pbr', true);
    relightEl.setAttribute('transparent-front', '');
    relightEl.setAttribute('matched-back', '');
    relightEl.setAttribute('auto-smooth', 'false');
    relightEl.setAttribute('ambient', '0.36');
    const depth = flagshipActive ? '0.062' : '0.058';
    document.getElementById('stSlDepth').value = depth;
    document.getElementById('stValDepth').textContent = depth;
    relightEl.setAttribute('depth', depth);
  }

  function syncBananaButton() {
    bananaButton.hidden = !hasBananaAsset(studio.variant);
    const active = isFlagshipBananaActive();
    setStudioPressed(bananaButton, active);
    bananaButton.textContent = active ? '✦ Nano Banana 3D' : ui('动态 3D 对比');
    bananaButton.disabled = !matchesFlagshipArtwork();
    bananaButton.title = bananaButton.disabled
      ? ui('恢复默认满配钻卡并启用中文铭牌，即可对比 Gemini Nano Banana 3 旗舰精修')
      : ui('一键对比 Gemini Nano Banana 3 旗舰精修 G-Buffer 与全站动态刚性卡框 3D');
  }

  function updateStatusPill() {
    if (!statusPill) return;
    if (studio.latest && !relightEl.canRelight) {
      statusPill.textContent = ui('当前设备暂未启用 WebGL · 显示原画');
      statusPill.hidden = false;
      return;
    }
    if (isFlagshipBananaActive() && studio.debugMode === 'final') {
      statusPill.textContent = ui('✦ Gemini Nano Banana 3 · 旗舰 3D 精修');
      statusPill.hidden = false;
      return;
    }
    const modeMap = {
      final: '3D 闪卡', compare: '2D / 3D 对比', albedo: '2D 原图',
      clay: '白模打光', quad: '2×2 原表', depth: '深度', normal: '法线', mask: '遮罩',
    };
    if (studio.layerDiagnostic || studio.debugMode !== 'final') {
      statusPill.textContent = ui(studio.layerDiagnostic ? '分层诊断' : modeMap[studio.debugMode]);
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
        btn.title = ui(on ? '隐藏 {0}' : '显示 {0}', ui(def.group) + ' · ' + ui(def.label));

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
        meta.innerHTML = `<span>${on ? '●' : '○'} ${ui(def.label)}</span><span class="layer-z">Z${zStr}</span>`;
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
      btn.title = ui(on ? '隐藏 {0}' : '显示 {0}', ui(def.label));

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
      meta.innerHTML = `<span>${on ? '●' : '○'} ${ui(def.label)}</span><span class="layer-z">${def.z.split(' ')[0]}</span>`;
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
      statusPill.hidden = false;
      statusPill.textContent = ui('此设备无法显示分层诊断。');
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
      qW: 720, qH: 960, visibleLayers: studio.visibleLayers, transparentFront: true, bananaStyle: true,
    });
    const flagship = isFlagshipBananaActive();
    syncBananaRelightMode(flagship);
    syncBananaButton();
    const gbufUrl = flagship ? BANANA_GBUFFER_MAP[studio.variant.id].src : built.gbufCanvas.toDataURL('image/png');
    if (flagship) {
      // Canvas resampling varies by browser. Use the GPU sheet's exact Q1 for
      // the flat face and mirrored contour, including antialiased edge pixels.
      const sheet = new Image();
      sheet.crossOrigin = 'anonymous';
      sheet.src = gbufUrl;
      await sheet.decode();
      if (seq !== studio.seq) return;
      const ctx = built.albedoCanvas.getContext('2d');
      ctx.clearRect(0, 0, built.albedoCanvas.width, built.albedoCanvas.height);
      ctx.drawImage(sheet, 0, 0, sheet.naturalWidth / 2, sheet.naturalHeight / 2, 0, 0, built.albedoCanvas.width, built.albedoCanvas.height);
    }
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

    document.getElementById('stFS').textContent = res.stats.fsExact;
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
      statusPill.hidden = false;
      statusPill.textContent = ui('预览加载失败，请重新打开卡片或调整设置后重试。');
    });
  }

  function scheduleStudio() {
    invalidateFrontPreview();
    clearTimeout(stTimer);
    stTimer = setTimeout(requestStudioPreview, 35);
  }

  function resetDefaultLight() {
    studio.lightMode = 'manual';
    stopOrbitLight();
    if (typeof relightEl.setLightPosition === 'function') relightEl.setLightPosition(0.93, 0.96, 1.40, true, true);
    document.querySelectorAll('#stLightModeSeg button').forEach(b => setStudioPressed(b, b.dataset.lmode === 'manual'));
    if (lightOrb) { lightOrb.style.left = '81%'; lightOrb.style.top = '18%'; }
  }
  resetDefaultLight();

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
    syncBananaRelightMode(isFlagshipBananaActive(), true);
    studio.backStyle = 'gemini';
    relightEl.setAttribute('back-style', studio.backStyle);
    scheduleBackRender();
    relightEl.setAttribute('spin-mode', 'none');
    relightEl.setAttribute('loupe', 'false');
    resetDefaultLight();
    setStudioPressed(document.getElementById('stBtnSpin'), false);
    setStudioPressed(document.getElementById('stBtnFloat'), false);
    setStudioPressed(document.getElementById('stBtnLoupe'), false);
    updateStatusPill();
  }

  const getDesigner = () => window.SGM_CARD_DESIGN;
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
  }

  function variantHref(page, variant) {
    const target = new URL(page, location.href);
    if (variant) target.searchParams.set('variant', variant.id);
    target.searchParams.set('lang', LANG);
    return target.href;
  }

  function updateStudioTitle(variant) {
    const title = document.getElementById('studioTitle');
    title.textContent = charTip(variant.ch) + ' · ' + variantName(variant);
    if (LANG === 'zh' && variant.en !== variant.cn) {
      const en = document.createElement('span');
      en.className = 'studio-title-english';
      en.lang = 'en';
      en.textContent = ' (' + variant.en + ')';
      title.append(en);
    }
    document.getElementById('studioSub').textContent = variantTag(variant);
  }

  function updateStudioLinks(variant) {
    // Arriving from the character codex opens the custom planner directly.
    const optimize = new URL(variantHref('index.html', variant));
    optimize.searchParams.set('mode', 'custom');
    document.getElementById('stBtnOptimize').href = optimize.href;
    document.getElementById('stBackGoOptimize').href = optimize.href;
  }

  async function openStudio(variant) {
    const session = ++studioSession;
    try { sessionStorage.setItem('sgm_last_variant', variant.id); } catch {}
    await ensureStudioScripts();
    if (session !== studioSession) return;
    const design = await getDesigner()?.read(variant.id).catch(()=>null);
    if (session !== studioSession) return;
    resetDefaultLight();
    selectPreviewMode('final');
    invalidateFrontPreview();
    relightEl.setBackContour(null);
    relightEl.removeAttribute('front-src');
    clearTimeout(stTimer);
    studio.variant = variant;
    studio.useBanana = hasBananaAsset(variant);
    studio.isAtomicDiamond = false;
    updateFaceLabels(false);
    gifButton.textContent = gifLabel();
    for (const id of ['stFS', 'stATK', 'stHP']) document.getElementById(id).textContent = '—';
    layerGrid.replaceChildren();
    studio.targetTier = 3;
    studio.targetElement = '';
    studio.level = api.TIER_MAX_LEVEL[studio.targetTier];
    originalLook = {tier:studio.targetTier,level:studio.level,element:'',edge:'gemini'};
    savedDesign = design;
    applySavedDesignLook(design);
    studio.fullTree = true;
    studio.marqueeLevel = 11;
    studio.prestigeLevel = 100;
    studio.visibleLayers = { bg: true, topFrame: true, portrait: true, bottomFrame: true, badges: true, text: true };
    studio.visibleParts = {};

    syncBananaRelightMode(isFlagshipBananaActive());
    syncBananaButton();
    updateStudioTitle(variant);
    // Only gallery entries can open the studio; forward the selected entry,
    // not an arbitrary incoming query, old config hash or other URL state.
    updateStudioLinks(variant);
    abilities.open(variant, LANG);
    setStudioPressed(document.getElementById('stPresetMax'), true);
    setStudioPressed(document.getElementById('stPresetNative'), false);

    syncStudioUI();
    if (!dialog.open) dialog.showModal();
    if (typeof relightEl.showFront === 'function') relightEl.showFront();
    for (const section of dialog.querySelectorAll('.studio-fold[open]')) section.open = false;
    studioWorkspace.reset();
    updateStatusPill();
    requestStudioPreview();
    initStudioBack(variant);
  }

  document.getElementById('studioClose')?.addEventListener('click', () => { stopOrbitLight(); dialog.close(); });
  dialog?.addEventListener('click', (e) => { if (e.target === dialog) { stopOrbitLight(); dialog.close(); } });
  dialog?.addEventListener('close', () => {
    ++studioSession;
    savedDesign = studio.design = null;
    studio.useBanana = false;
    syncBananaRelightMode(false);
    syncBananaButton();
    stopOrbitLight();
    clearTimeout(stTimer);
    setLayerDiagnostic(false);
    invalidateFrontPreview();
    relightEl.setBackContour(null);
    resetStudioBack();
    // A ?variant= deep link should not force the modal open again on refresh.
    try {
      const url = new URL(location.href);
      if (url.searchParams.has('variant')) {
        url.searchParams.delete('variant');
        history.replaceState(history.state, '', url.href);
      }
    } catch {}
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
  bananaButton.addEventListener('click', () => {
    studio.useBanana = !studio.useBanana;
    if (studio.useBanana && studio.layerDiagnostic) setLayerDiagnostic(false);
    clearTimeout(stTimer);
    invalidateFrontPreview();
    syncBananaButton();
    syncBananaRelightMode(isFlagshipBananaActive());
    updateStatusPill();
    requestStudioPreview();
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

  // Real-Time Spotlight Rig
  document.getElementById('stLightModeSeg')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-lmode]');
    if (!btn) return;
    studio.lightMode = btn.dataset.lmode;
    document.querySelectorAll('#stLightModeSeg button').forEach(b => setStudioPressed(b, b === btn));
    if (studio.lightMode === 'orbit') startOrbitLight();
    else if (studio.lightMode === 'follow') {
      stopOrbitLight();
      if (typeof relightEl.setLightPosition === 'function') relightEl.setLightPosition(null, null, 1.40, false);
    } else if (studio.lightMode === 'manual') {
      setManualLight(parseFloat(lightOrb?.style.left || '81') / 100, parseFloat(lightOrb?.style.top || '18') / 100);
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
      setManualLight((parseFloat(lightOrb.style.left || '81') / 100) + dx,
        (parseFloat(lightOrb.style.top || '18') / 100) + dy);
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
    // The exploded atlas belongs to the procedural card.
    if (studio.useBanana) {
      studio.useBanana = false;
      syncBananaButton();
      syncBananaRelightMode(false);
      scheduleStudio();
      return;
    }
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
  document.getElementById('stChkZh')?.addEventListener('change', (e) => { studio.lang = e.target.checked ? 'zh' : LANG === 'zh' ? 'en' : LANG; scheduleStudio(); });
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
      gifButton.textContent = message || gifLabel();
    }};
    const fail = () => job.stop(ui('GIF 生成失败 · 重试'));
    try {
      capture = relightEl.captureFrontSequence(360,480);
      worker = new Worker('./src/card-gif-worker.mjs',{type:'module'});
      gifButton.textContent = ui('取消 GIF · 准备中');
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
          if (data.progress !== undefined) gifButton.textContent = ui('取消 GIF · {0}%', data.progress);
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
    const gExt = /\.webp(?:\?|$)/i.test(studio.latest.gbufUrl) ? 'webp' : 'png';
    triggerDownload(studio.latest.gbufUrl, `sgm-gbuffer-2x2-${studio.variant.id}.${gExt}`);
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
  const backSource = document.getElementById('stBackSourceLabel');
  const backMini = document.getElementById('stBackSummaryMini');
  const backList = document.getElementById('stBackBuildList');
  const backInputs = ['stBackWatermark', 'stBackSerial'].map(id => document.getElementById(id));
  const backTribute = document.getElementById('stBackEasterEgg');
  const backBadge = document.getElementById('stBackBadge');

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
    studio.backOptions = [];
    studio.selectedBackId = null;
    relightEl.removeAttribute('back-src');
    backMini.textContent = '';
    if (backTribute) backTribute.value = '';
    if (backBadge) backBadge.replaceChildren();
    backList.replaceChildren();
    for (const input of backInputs) {
      input.value = '';
      input.disabled = true;
    }
  }

  function scheduleBackRender() {
    const request = invalidateBackRender();
    if (studio.backBuild && studio.latest) backRenderTimer = setTimeout(() => renderStudioBack(request), 60);
  }

  async function renderStudioBack(request = invalidateBackRender()) {
    const backApi = window.SGM_CARD_BACK;
    const front = studio.latest;
    if (!backApi || !studio.variant || !studio.backBuild || !front) return;
    const totals = backApi.summarizeTotals(studio.backBuild, LANG);
    backMini.textContent = totals.items.slice(0, 3).map(x => x.text).join(' · ') || ui('无已配置词条');
    try {
      const canvas = await backApi.renderCardBackCanvas({
        variant: studio.variant, build: studio.backBuild, backStyle: studio.backStyle, lang: LANG,
        design:{...studio.design, element:studio.targetElement},
        charCn: studio.variant.chCN || '',
        contour: front.backContour,
        cardState: {
          targetTier: studio.targetTier,
          level: studio.level,
          fullTree: studio.backBuild?.source === 'optimizer'
            ? (studio.backBuild.tree !== false && studio.fullTree) : studio.fullTree,
          noCritTree: Boolean(studio.backBuild?.noCritTree),
        },
      });
      if (request !== backRenderId || !dialog.open || front !== studio.latest) return;
      const backImage = relightEl.shadowRoot?.querySelector('[part=back-image]');
      if (backImage) backImage.alt = canvas.ariaLabel || ui('卡背属性');
      relightEl.setAttribute('back-src', canvas.toDataURL('image/png'));
      studio.backCanvas = canvas;
      backSave.disabled = false;
      backSaveQuick.disabled = false;
      backFlip.disabled = false;
    } catch {
      if (request !== backRenderId) return;
      relightEl.removeAttribute('back-src');
      backSource.textContent = ui('未能生成卡背，可以重新读取方案后重试。');
    }
  }

  function backOptionById(id) {
    return (studio.backOptions || []).find(option => option.id === id) || null;
  }

  // Build tags are short enough to scan: attack/defense, tree and crit branch.
  function backBuildTags(option) {
    const tags = [];
    if (option.kind !== 'optimizer') return tags;
    tags.push(ui(option.objective === 'defense' ? '防御' : '输出'));
    if (option.tree === false) tags.push(ui('无树'));
    if (option.noCritTree) tags.push(ui('无爆'));
    return tags;
  }

  function renderBackBuildList() {
    if (!backList) return;
    const buttons = (studio.backOptions || []).map(option => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'back-build-item';
      button.dataset.buildId = option.id;
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', String(option.id === studio.selectedBackId));

      const head = document.createElement('span');
      head.className = 'back-build-head';
      const name = document.createElement('span');
      name.textContent = option.name;
      head.append(name);
      const tags = backBuildTags(option);
      if (tags.length) {
        const wrap = document.createElement('span');
        wrap.className = 'back-build-tags';
        for (const tag of tags) {
          const pill = document.createElement('span');
          pill.textContent = tag;
          wrap.append(pill);
        }
        head.append(wrap);
      }
      const stats = document.createElement('span');
      stats.className = 'back-build-stats';
      stats.textContent = option.summary;
      button.append(head, stats);
      return button;
    });
    backList.replaceChildren(...buttons);
  }

  function selectBackBuild(id, { persist = true } = {}) {
    const option = backOptionById(id);
    if (!option || !studio.variant) return;
    studio.selectedBackId = id;
    studio.backBuild = option.build;
    for (const button of backList.querySelectorAll('.back-build-item')) {
      button.setAttribute('aria-selected', String(button.dataset.buildId === id));
    }
    backSource.textContent = option.build.sourceLabel || option.name;
    backMini.textContent = option.summary;
    if (persist) window.SGM_CARD_BACK?.saveBackPrefs(studio.variant.id, { selectedBuild: id });
    scheduleBackRender();
  }

  // The settings row carries the same edition badge the export card prints,
  // built from the shared vector layers instead of a second, invented mark.
  function paintBackBadge(variant, catalog) {
    if (!backBadge) return;
    const layers = window.SGM_CARD_BACK?.badgeForVariant?.(variant, catalog);
    if (!layers) { backBadge.replaceChildren(); return; }
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    for (const layer of layers) {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', layer.d);
      if (layer.fill) path.setAttribute('fill', layer.fill === 'accent' ? 'currentColor' : layer.fill);
      if (layer.stroke) {
        path.setAttribute('stroke', layer.stroke === 'accent' ? 'currentColor' : layer.stroke);
        path.setAttribute('stroke-width', String(layer.sw ?? 1.4));
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        if (!layer.fill) path.setAttribute('fill', 'none');
      }
      svg.appendChild(path);
    }
    backBadge.replaceChildren(svg);
  }

  async function initStudioBack(variant) {
    resetStudioBack();
    const request = backLoadId;
    backSource.textContent = ui('正在加载方案…');
    const backApi = window.SGM_CARD_BACK;
    if (!backApi || !variant) return;
    const catalog = studio.backCatalog || await backApi.loadBackCatalog();
    if (request !== backLoadId || !dialog.open || studio.variant !== variant) return;
    if (!Object.keys(catalog.moves).length) {
      backSource.textContent = ui('招式数据加载失败，请重新读取。');
      return;
    }
    studio.backCatalog = catalog;
    const listed = backApi.listBuildsForVariant(variant, catalog, allVariants, { lang: LANG });
    studio.backOptions = listed.options;
    studio.selectedBackId = listed.selectedId;
    // A saved card design owns its edge; otherwise the card-back pref wins.
    if (listed.backStyle && !studio.design) {
      studio.backStyle = listed.backStyle;
      relightEl.setAttribute('back-style', listed.backStyle);
    }
    const option = backOptionById(listed.selectedId) || listed.options[0] || null;
    studio.backBuild = option ? option.build : null;
    for (const input of backInputs) input.disabled = false;
    if (backInputs[0]) backInputs[0].value = listed.watermark || '';
    if (backInputs[1]) backInputs[1].value = listed.serial || '';
    if (backTribute) backTribute.value = listed.easterEgg || '';
    paintBackBadge(variant, catalog);
    renderBackBuildList();
    backSource.textContent = option ? (option.build.sourceLabel || option.name) : ui('未找到可用方案。');
    backMini.textContent = option ? option.summary : '';
    scheduleBackRender();
  }

  // Watermark and serial are shared by every option so switching builds keeps
  // the collector's own signature.
  function syncBackField(field, value) {
    for (const option of studio.backOptions || []) option.build[field] = value;
    if (studio.backBuild) studio.backBuild[field] = value;
  }

  document.getElementById('stBackWatermark')?.addEventListener('input', (e) => {
    if (!studio.backBuild || !studio.variant) return;
    syncBackField('watermark', e.target.value);
    window.SGM_CARD_BACK?.saveBackPrefs(studio.variant.id, { watermark: e.target.value });
    scheduleBackRender();
  });
  document.getElementById('stBackSerial')?.addEventListener('input', (e) => {
    if (!studio.backBuild || !studio.variant) return;
    syncBackField('serial', e.target.value);
    window.SGM_CARD_BACK?.saveBackPrefs(studio.variant.id, { serial: e.target.value });
    scheduleBackRender();
  });

  backList?.addEventListener('click', (e) => {
    const button = e.target.closest('.back-build-item');
    if (button) selectBackBuild(button.dataset.buildId);
  });
  // A listbox keeps one tab stop: arrows, Home and End move the selection.
  backList?.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const buttons = [...backList.querySelectorAll('.back-build-item')];
    if (!buttons.length) return;
    const index = buttons.indexOf(document.activeElement);
    let next;
    switch (e.key) {
      case 'ArrowUp': next = index <= 0 ? buttons.length - 1 : index - 1; break;
      case 'ArrowDown': next = index < 0 || index === buttons.length - 1 ? 0 : index + 1; break;
      case 'Home': next = 0; break;
      case 'End': next = buttons.length - 1; break;
      default: return;
    }
    e.preventDefault();
    const button = buttons[next];
    button.focus();
    selectBackBuild(button.dataset.buildId);
  });
  document.getElementById('stBtnFlipToBack')?.addEventListener('click', () => {
    studioWorkspace.show('preview');
    if (typeof relightEl.showBack === 'function') relightEl.showBack();
    else if (typeof relightEl.flip === 'function') relightEl.flip();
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

  // Do not paint a deep link with the wrong names while a language pack loads.
  // On later switches only the grid refreshes; filters, tab and modal survive.
  function renderContent() {
    if (gridReady) return renderGrid();
    gridReady = true;
    renderGrid();
    const deepLink = new URLSearchParams(location.search).get('variant');
    if (deepLink && activeCodex === 'fighters') {
      const match = allVariants.find(v => v.id === deepLink);
      if (match) openStudio(match);
    }
    const fontReady = document.fonts?.load('700 31px "Washington"') || Promise.resolve();
    fontReady.catch(() => {}).then(() => {
      if ([...cardGrid.querySelectorAll('.fighter-tile')].some(tile => tile.dataset.painted)) {
        refreshPaintedTiles();
      }
    });
  }
  Locale.bindPicker(document.getElementById('langBtn'), setLanguage, () => LANG);
  if (readyAtBoot) renderContent();
  else {
    const picker = document.querySelector('#langBtn').closest('.locale-picker');
    picker.setAttribute('aria-busy', 'true');
    setLanguage(initialLang).catch(() => {
      // Report a first-load fallback as well as an explicit switch failure.
      const status = document.createElement('span');
      status.className = 'locale-error';
      status.role = 'status';
      status.textContent = 'Language data could not load. Try again.';
      picker.append(status);
      setTimeout(() => status.remove(), 5000);
    }).finally(() => {
      if (languageSequence === 1) picker.removeAttribute('aria-busy');
    });
  }
})();

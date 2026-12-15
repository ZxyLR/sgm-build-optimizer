/*
 * sgm-native-card.js — Modular Official Native Fighter Card + Exact Fighter Score + 3D G-Buffer Engine
 * Drop-in module for ZxyLR/sgm-build-optimizer
 *
 * Exposes window.SGM_NATIVE_CARD (and CommonJS/ESM exports):
 *   - computeFighterStats(variant, opts)
 *   - formatFighterScore(fs, compact)
 *   - renderModularNativeCard(opts) -> Promise<{ canvas, layers, stats }>
 *   - buildModularCardGBuffer(compositeCanvas, layers, opts) -> { gbufCanvas, albedoCanvas }
 */
(function (globalScope) {
  'use strict';

  const BASE_W = 395;
  const BASE_H = 504;
  const TIER_NAMES = ['bronze', 'silver', 'gold', 'diamond'];
  const TIER_PREFIX = ['Bronze', 'Silver', 'Gold', 'Diamond'];
  const TIER_MAX_LEVEL = [30, 40, 50, 60];
  const TIER_SKULL_COUNT = [1, 2, 3, 4];

  const ELEMENT_ICON_FILE = {
    light: 'ElementalIconLight.png',
    dark: 'ElementalIconDark.png',
    fire: 'ElementalIconFire.png',
    water: 'ElementalIconWater.png',
    wind: 'ElementalIconWind.png',
    neutral: 'ElementalIconNeutral.png',
  };

  // 22-entry Atomic Diamond Kit definitions (Diamond tier only)
  const ATOMIC_DIAMOND_FILES = [
    'top_sockets', 'top_rail', 'top_left_pillar', 'top_right_pillar',
    'bot_base', 'bot_right_pillar', 'bot_var_plate', 'bot_var_bezel',
    'bot_char_plate', 'bot_char_bezel', 'bot_skull_bar',
    'elem_score_plate', 'elem_score_bezel', 'elem_disc', 'elem_bezel',
    'lvl_plate', 'lvl_bezel',
  ];

  // Paper inserts and printed emblems have no foil, even inside a metal bezel.
  const MATTE_PARTS = new Set([
    'bot_var_plate', 'bot_char_plate', 'elem_score_plate', 'lvl_plate',
    'elem_disc', 'elem_icon', 'bot_skulls',
  ]);

  const ATOMIC_DIAMOND_PARTS = [
    { key: 'bg_holo',          group: '背景与立绘', label: '全息底纹',     z: -0.88, plane: 0 },
    { key: 'portrait',         group: '背景与立绘', label: '角色立绘',     z:  0.56, plane: 3 },
    { key: 'top_sockets',      group: '顶部外框',   label: '左右卡槽暗底', z:  0.00, plane: 1 },
    { key: 'top_rail',         group: '顶部外框',   label: '顶部横梁',     z:  0.00, plane: 1 },
    { key: 'top_left_pillar',  group: '顶部外框',   label: '左侧晶柱',     z:  0.08, plane: 2 },
    { key: 'top_right_pillar', group: '顶部外框',   label: '右侧短柱',     z:  0.08, plane: 2 },
    { key: 'bot_base',         group: '底部铭牌',   label: '底部底座',     z:  0.00, plane: 1 },
    { key: 'bot_right_pillar', group: '底部铭牌',   label: '右侧小钻框',   z:  0.08, plane: 2 },
    { key: 'bot_var_plate',    group: '底部铭牌',   label: '变种铭牌底',   z:  0.11, plane: 4 },
    { key: 'bot_var_bezel',    group: '底部铭牌',   label: '变种铭牌框',   z:  0.18, plane: 5 },
    { key: 'bot_char_plate',   group: '底部铭牌',   label: '角色铭牌底',   z:  0.24, plane: 6 },
    { key: 'bot_char_bezel',   group: '底部铭牌',   label: '角色铭牌框',   z:  0.30, plane: 7 },
    { key: 'bot_skull_bar',    group: '底部铭牌',   label: '骷髅头底座',   z:  0.18, plane: 5 },
    { key: 'bot_skulls',       group: '底部铭牌',   label: '4 颗骷髅头',   z:  0.36, plane: 8 },
    { key: 'elem_score_plate', group: '属性与等级', label: '战力内槽',     z:  0.11, plane: 4 },
    { key: 'elem_score_bezel', group: '属性与等级', label: '战力外框',     z:  0.18, plane: 5 },
    { key: 'elem_disc',        group: '属性与等级', label: '属性内盘',     z:  0.24, plane: 6 },
    { key: 'elem_bezel',       group: '属性与等级', label: '属性外环',     z:  0.30, plane: 7 },
    { key: 'elem_icon',        group: '属性与等级', label: '属性图标',     z:  0.36, plane: 8 },
    { key: 'lvl_plate',        group: '属性与等级', label: '等级内底',     z:  0.11, plane: 4 },
    { key: 'lvl_bezel',        group: '属性与等级', label: '等级外环',     z:  0.30, plane: 7 },
    { key: 'txt_all',          group: '浮雕文字',   label: '全部铭牌文字', z:  0.25, plane: 9 },
  ];

  const DIAMOND_SKULL_SLOTS = [
    { cx: 150.0, cy: 335.5, w: 23, h: 25 },
    { cx: 180.0, cy: 333.5, w: 29, h: 31 },
    { cx: 212.5, cy: 333.5, w: 29, h: 31 },
    { cx: 242.5, cy: 335.5, w: 23, h: 25 },
  ];

  const GRADIENT_FILE = {
    bronze: () => 'BronzeGradient.png',
    silver: () => 'SilverGradient.png',
    gold: () => 'GoldGradient.png',
    diamond: (el) => ({
      light: 'DiamondGradientLight.png',
      dark: 'DiamondGradientDark.png',
      fire: 'DiamondGradientMapFire.png',
      water: 'DiamondGradientWater.png',
      wind: 'DiamondGradientMapWind.png',
      neutral: 'DiamondGradientMapNeutralB.png',
    }[el] || 'DiamondGradientLight.png'),
  };

  // Official 6-element background gradient-map stops from Krazete/sgmcard
  const ELEMENT_BG_STOPS = {
    fire: [
      ['#301', 0], ['#c40818', 0.20], ['#f54', 0.50], ['#fb7', 1.0],
    ],
    water: [
      ['#013', 0], ['#06b', 0.20], ['#3be', 0.50], ['#40f4ff', 0.80], ['#40f4ff', 1.0],
    ],
    wind: [
      ['#010', 0], ['#208038', 0.20], ['#48c048', 0.50], ['#bf7', 1.0],
    ],
    light: [
      ['#950', 0], ['#db5', 0.20], ['#fea', 0.50], ['#fff', 1.0],
    ],
    dark: [
      ['#113', 0], ['#536', 0.20], ['#a464a4', 0.50], ['#ead', 1.0],
    ],
    neutral: [
      ['#333', 0], ['#6b6b6b', 0.20], ['#a0a0a0', 0.50], ['#eee', 1.0],
    ],
  };

  const bgLutCache = new Map();
  function colorizeBgForElement(bgGrey, element) {
    if (!bgGrey) return null;
    const key = String(element || 'neutral').toLowerCase();
    if (bgLutCache.has(key)) return bgLutCache.get(key);
    const stops = ELEMENT_BG_STOPS[key] || ELEMENT_BG_STOPS.neutral;
    const gc = document.createElement('canvas');
    gc.width = 256; gc.height = 1;
    const gCtx = gc.getContext('2d');
    const lg = gCtx.createLinearGradient(0, 0, 255, 0);
    for (const [color, pos] of stops) lg.addColorStop(pos, color);
    gCtx.fillStyle = lg;
    gCtx.fillRect(0, 0, 256, 1);
    const gData = gCtx.getImageData(0, 0, 256, 1).data;

    const w = bgGrey.naturalWidth || bgGrey.width;
    const h = bgGrey.naturalHeight || bgGrey.height;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(bgGrey, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a === 0) continue;
      const intensity = ((d[i] + d[i + 1] + d[i + 2]) / 3) | 0;
      const gi = intensity * 4;
      d[i] = gData[gi];
      d[i + 1] = gData[gi + 1];
      d[i + 2] = gData[gi + 2];
      d[i + 3] = Math.min(a, gData[gi + 3]);
    }
    ctx.putImageData(imgData, 0, 0);
    bgLutCache.set(key, c);
    return c;
  }

  const CHAR_EN_NAMES = {
    an: 'ANNIE', bb: 'BIG BAND', bd: 'BLACK DAHLIA', be: 'BEOWULF',
    ce: 'CEREBELLA', db: 'DOUBLE', do: 'DOUBLE', el: 'ELIZA', fi: 'FILIA',
    fu: 'FUKUA', ma: 'MARIE', mf: 'MS. FORTUNE', pa: 'PARASOUL',
    pe: 'PEACOCK', pw: 'PAINWHEEL', rf: 'ROBO-FORTUNE', sq: 'SQUIGLY',
    um: 'UMBRELLA', va: 'VALENTINE',
  };

  // Banker's rounding (round half to even) matching SGM v7.7.0+ evolution scaling
  function roundHalfToEven(n) {
    const f = Math.floor(n);
    const diff = n - f;
    if (Math.abs(diff - 0.5) < 1e-9) return (f % 2 === 0) ? f : f + 1;
    return Math.round(n);
  }

  /**
   * Computes exact ATK, HP, and Fighter Score (FS) using Krazete/sgm v7.7.0+ formulas.
   * Note: sgm-build-optimizer/data/variants.js stores Diamond Lv.1 base atk/hp.
   */
  function computeFighterStats(variant, {
    targetTier = 3,
    level = null,
    fullTree = true,
    noCritTree = false,
    marqueeLevel = 11,
    prestigeLevel = 100,
    isVariantDiamondBase = true,
  } = {}) {
    const tier = Math.max(0, Math.min(3, targetTier | 0));
    const maxLvl = TIER_MAX_LEVEL[tier];
    const lvl = Math.max(1, Math.min(maxLvl, level == null ? maxLvl : (level | 0)));

    let baseAtk = Number(variant?.atk || 500);
    let baseHp = Number(variant?.hp || 3000);

    if (isVariantDiamondBase) {
      // Scale down from Diamond Lv.1 base if previewing a lower tier
      const stepsDown = 3 - tier;
      for (let i = 0; i < stepsDown; i++) {
        baseAtk = roundHalfToEven(baseAtk / 1.95);
        baseHp = roundHalfToEven(baseHp / 1.95);
      }
    } else {
      // White-board OC stats live at the variant's own tier. Evolve up or
      // down to the requested tier with the in-game 1.95x step.
      const nativeTier = Math.max(0, Math.min(3, (variant?.tier ?? tier) | 0));
      const steps = tier - nativeTier;
      for (let i = 0; i < Math.abs(steps); i++) {
        baseAtk = roundHalfToEven(steps > 0 ? baseAtk * 1.95 : baseAtk / 1.95);
        baseHp = roundHalfToEven(steps > 0 ? baseHp * 1.95 : baseHp / 1.95);
      }
    }

    const atkMul = fullTree ? (noCritTree ? 1.34 : 1.5) : 1.0;
    const hpMul = fullTree ? 1.5 : 1.0;
    const lvlMul = 1 + (lvl - 1) / 5;

    const atk = Math.ceil(baseAtk * atkMul * lvlMul);
    const hp = Math.ceil(baseHp * hpMul * lvlMul);

    const treeBoost = fullTree ? 0.46 : 0;
    const ma = Math.max(0, Math.min(11, marqueeLevel | 0));
    const pa = Math.max(0, Math.min(100, prestigeLevel | 0));
    const maBoost = ma / 100;
    const paBoost = (pa + (pa > 0 ? 9 : 0) + (pa > 99 ? 9 : 0)) / 1000;
    const fsBoost = treeBoost + maBoost + paBoost;
    const fs = Math.ceil(((atk + hp / 6) * 0.7) * (1 + fsBoost));

    return {
      tier,
      tierName: TIER_NAMES[tier],
      level: lvl,
      maxLevel: maxLvl,
      atk,
      hp,
      fs,
      fsCompact: formatFighterScore(fs, true),
      fsExact: formatFighterScore(fs, false),
      fsBoost,
    };
  }

  function formatFighterScore(fs, compact = true) {
    if (!compact) return Number(fs || 0).toLocaleString('en-US');
    if (fs >= 10000) return (fs / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
    return Number(fs || 0).toLocaleString('en-US');
  }

  // Asset loader supporting window.__NATIVE_KIT_ASSETS inline map or URL base
  const imgCache = new Map();
  function loadAssetImage(path, assetBase = 'data/art/native-kit/') {
    const fullKey = path.startsWith('data:') || path.startsWith('http') || path.startsWith('data/art/')
      ? path
      : assetBase + path;
    const inlined = (globalScope.__NATIVE_KIT_ASSETS && (globalScope.__NATIVE_KIT_ASSETS[path] || globalScope.__NATIVE_KIT_ASSETS[fullKey]))
      || (globalScope.__INLINE_ASSETS && globalScope.__INLINE_ASSETS[fullKey]);
    const cacheKey = inlined ? path : fullKey;
    if (imgCache.has(cacheKey)) return imgCache.get(cacheKey);
    const p = new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      if (!inlined && /^https?:/i.test(fullKey)) img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = inlined || fullKey;
    });
    imgCache.set(cacheKey, p);
    return p;
  }

  // Exact 256-entry gradient-map LUT colorization from Krazete/sgmcard
  function colorizeWithGradient(srcImg, gradImg) {
    const w = srcImg.naturalWidth || srcImg.width;
    const h = srcImg.naturalHeight || srcImg.height;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(srcImg, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);

    const gc = document.createElement('canvas');
    gc.width = 256; gc.height = 1;
    const gCtx = gc.getContext('2d');
    gCtx.drawImage(gradImg, 0, 0, 256, 1);
    const gData = gCtx.getImageData(0, 0, 256, 1).data;

    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a === 0) continue;
      const intensity = ((d[i] + d[i + 1] + d[i + 2]) / 3) | 0;
      const gi = intensity * 4;
      d[i] = gData[gi];
      d[i + 1] = gData[gi + 1];
      d[i + 2] = gData[gi + 2];
      d[i + 3] = Math.min(a, gData[gi + 3]);
    }
    ctx.putImageData(imgData, 0, 0);
    return c;
  }

  function makeLayerCanvas(W, H) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    return c;
  }

  // Pixel-scanned true visual ink-center offset (100% immune to Android/iOS Canvas textBaseline bugs)
  const inkOffsetCache = new Map();
  function getInkCenterOffset(fontSpec, refGlyph) {
    const key = fontSpec + '|' + refGlyph;
    if (inkOffsetCache.has(key)) return inkOffsetCache.get(key);
    try {
      const sz = 128;
      const c = document.createElement('canvas');
      c.width = sz; c.height = sz;
      const ctx = c.getContext('2d');
      const baseY = 92;
      ctx.font = fontSpec;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(refGlyph, sz / 2, baseY);
      const d = ctx.getImageData(0, 0, sz, sz).data;
      let topY = sz, botY = -1;
      for (let y = 0; y < sz; y++) {
        for (let x = 0; x < sz; x++) {
          if (d[(y * sz + x) * 4 + 3] > 32) {
            if (y < topY) topY = y;
            if (y > botY) botY = y;
            break;
          }
        }
      }
      if (botY >= topY) {
        const off = baseY - (topY + botY) / 2;
        inkOffsetCache.set(key, off);
        return off;
      }
    } catch {}
    return 0;
  }

  // Per-variant official frame-clipping table (audited pixel-by-pixel across all 309 official native cards:
  // 222 pop-out over frame, 45 naturally inside, 42 explicitly clipped inside frame)
  const CLIP_INSIDE_IDS = new Set(['dDefier', 'lethalW', 'psyco', 'unholy', 'fFight', 'uDog', 'wBane', 'gMatt', 'sGiver', 'cTheory', 'sSin', 'Draccy', 'dCrypt', 'mDear', 'iThreat', 'pWeave', 'sTipper', 'eEcho', 'hBelle', 'iTwin', 'pThread', 'puppet', 'rCopy_', 'teto', 'lRegent', 'mCorpse', 'mOfHonor', 'pWrangler', 'sSeraph', 'tMystic', 'fFury', 'fur', 'bBelle', 'wBorne', 'bDrive', 'bKill', 'rAppr', 'aSent', 'nDepart', 'shriek', 'puddlePirate', 'roseTinted', 'gloom']);

  // Detect whether a cutout has a solid rectangular special-effect backdrop (e.g. dDefier, psyco, sSeraph)
  const rectBgCache = new WeakMap();
  function isRectBackdrop(img) {
    if (!img) return false;
    if (rectBgCache.has(img)) return rectBgCache.get(img);
    try {
      const s = 32;
      const c = document.createElement('canvas');
      c.width = s; c.height = s;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, s, s);
      const d = ctx.getImageData(0, 0, s, s).data;
      let topOp = 0, leftOp = 0, rightOp = 0;
      for (let x = 0; x < s; x++) if (d[(1 * s + x) * 4 + 3] > 128) topOp++;
      for (let y = 0; y < s; y++) {
        if (d[(y * s + 1) * 4 + 3] > 128) leftOp++;
        if (d[(y * s + (s - 2)) * 4 + 3] > 128) rightOp++;
      }
      const res = (topOp / s > 0.50) || (leftOp / s > 0.50 && rightOp / s > 0.50);
      rectBgCache.set(img, res);
      return res;
    } catch {
      return false;
    }
  }


  /**
   * Renders a modular official native fighter card and returns BOTH the composite canvas
   * and all separated component layer canvases for zero-halo 3D G-Buffer generation.
   */
  async function renderModularNativeCard({
    variant,
    targetTier = 3,
    targetElement = null,
    level = null,
    fullTree = true,
    noCritTree = false,
    marqueeLevel = 11,
    prestigeLevel = 100,
    compactScore = true,
    lang = 'zh',
    colorizeBg = true,
    showEnergy = false,
    design = null,
    isVariantDiamondBase = true,
    visibleLayers = null,
    visibleParts = null,
    atomicBase = 'data/art/atomic-kit/diamond',
    scale = 2, // 2x -> 790 x 1008 crisp HiDPI
    assetBase = 'data/art/native-kit/',
    cutoutBase = 'data/art/cutouts/',
    cardArtBase = 'data/art/card-art/',
    portraitBase = 'data/art/portraits/',
  } = {}) {
    const stats = computeFighterStats(variant, {
      targetTier, level, fullTree, noCritTree, marqueeLevel, prestigeLevel, isVariantDiamondBase,
    });
    const energy = design?.energy ?? (showEnergy ? 10 : 0);
    const tierName = stats.tierName;
    const tierPrefix = TIER_PREFIX[stats.tier];
    const element = (targetElement || variant?.element || 'light').toLowerCase();
    const gradFile = GRADIENT_FILE[tierName](element);
    // A blank OC card must not probe official cutouts, card art or portraits.
    const skipOfficialArt = Boolean(design?.blank || (!variant?.id && !design?.image));

    const [
      bgGrey, topImg, bottomImg, elemPlateImg, levelPlateImg,
      elemIconImg, skullImg, gradImg, cutoutImg, energyImg,
    ] = await Promise.all([
      loadAssetImage('fragment/GreyBackground.png', assetBase),
      loadAssetImage(`fragment/${tierPrefix}Top.png`, assetBase),
      loadAssetImage(`fragment/${tierPrefix}Bottom.png`, assetBase),
      loadAssetImage(`fragment/${tierPrefix}Element.png`, assetBase),
      loadAssetImage(`fragment/${tierPrefix}Level.png`, assetBase),
      loadAssetImage(`fragment/${ELEMENT_ICON_FILE[element] || ELEMENT_ICON_FILE.light}`, assetBase),
      loadAssetImage('fragment/SkullTier.png', assetBase),
      loadAssetImage(`gradient/${gradFile}`, assetBase),
      design?.image ? Promise.resolve(design.image) : (skipOfficialArt
        ? Promise.resolve(null)
        : loadAssetImage(`${cutoutBase}${variant.ch}/${variant.id}.webp`, assetBase)),
      energy ? loadAssetImage('fragment/EnergyIcon.png', assetBase) : Promise.resolve(null),
    ]);

    let usedCutout = Boolean(cutoutImg);
    let usedCardArt = false;
    let artImg = cutoutImg;
    if (!artImg && !skipOfficialArt) {
      artImg = await loadAssetImage(`${cardArtBase}${variant.ch}/${variant.id}.webp`, assetBase);
      usedCardArt = Boolean(artImg);
    }
    if (!artImg && !skipOfficialArt) {
      artImg = await loadAssetImage(`${portraitBase}${variant.ch}/${variant.id}.png`, assetBase);
    }

    const W = Math.round(BASE_W * scale);
    const H = Math.round(BASE_H * scale);

    // Colorize official grayscale fragments using the exact tier/element gradient LUT
    const bgColored = (colorizeBg && bgGrey) ? colorizeBgForElement(bgGrey, element) : bgGrey;
    const isDiamond = stats.tier === 3;
    const topArt = (isDiamond && topImg && gradImg) ? colorizeWithGradient(topImg, gradImg) : topImg;
    const bottomArt = (isDiamond && bottomImg && gradImg) ? colorizeWithGradient(bottomImg, gradImg) : bottomImg;
    const elemPlateArt = (isDiamond && elemPlateImg && gradImg) ? colorizeWithGradient(elemPlateImg, gradImg) : elemPlateImg;
    const levelPlateArt = (isDiamond && levelPlateImg && gradImg) ? colorizeWithGradient(levelPlateImg, gradImg) : levelPlateImg;
    const skullArt = (skullImg && gradImg) ? colorizeWithGradient(skullImg, gradImg) : skullImg;

    // Separated component layers (splitting TopFrame & BottomFrame for authentic SGM pop-out layering)
    const layerBg = makeLayerCanvas(W, H);
    const layerPortrait = makeLayerCanvas(W, H);
    const layerTopFrame = makeLayerCanvas(W, H);
    const layerBottomFrame = makeLayerCanvas(W, H);
    const layerBadges = makeLayerCanvas(W, H);
    const layerSkulls = makeLayerCanvas(W, H);
    const layerText = makeLayerCanvas(W, H);
    const portraitOverFrame = design?.frame === 'over' || (design?.frame !== 'inside' &&
      usedCutout && !CLIP_INSIDE_IDS.has(variant?.id) && !isRectBackdrop(artImg));

    // 1. Background diamond-chevron layer (full-bleed 299x324 tucked cleanly under outer rails)
    {
      const ctx = layerBg.getContext('2d');
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      if (bgColored) {
        ctx.drawImage(bgColored, 48, 38, 299, 324);
      }
    }

    // 2. Character illustration layer (transparent cutout or full-bleed special backdrop)
    {
      const ctx = layerPortrait.getContext('2d');
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      if (artImg && !design?.blank) {
        ctx.save();
        ctx.beginPath();
        if (portraitOverFrame) {
          ctx.rect(0, 0, BASE_W, 344);
        } else {
          ctx.rect(48, 38, 299, 324);
        }
        ctx.clip();
        if (design) globalScope.SGM_CARD_DESIGN.transform(ctx,design,BASE_W/2,181,328);
        if (design?.image) {
          globalScope.SGM_CARD_DESIGN.draw(ctx,artImg,BASE_W/2,181,328);
        } else if (usedCutout) {
          // Exact 1:1 official SGM portrait camera projection (verified across all 309 cutouts: 360x340 & 384x363)
          const pw = artImg.naturalWidth || 360;
          const ph = artImg.naturalHeight || 340;
          const targetH = 341;
          const projScale = targetH / ph;
          const dw = pw * projScale;
          const dh = targetH;
          const dx = BASE_W / 2 - dw / 2;
          const dy = 3;
          ctx.drawImage(artImg, dx, dy, dw, dh);
        } else if (usedCardArt) {
          // Fallback for variants without transparent cutout yet
          ctx.drawImage(artImg, 48, 38, 299, 324);
        } else {
          const pw = artImg.naturalWidth || 192;
          const ph = artImg.naturalHeight || 300;
          const fitScale = Math.max(295 / pw, 315 / ph) * 1.04;
          const dw = pw * fitScale;
          const dh = ph * fitScale;
          const dx = 50 + (295 - dw) / 2;
          const dy = 42 + (315 - dh) * 0.36;
          ctx.drawImage(artImg, dx, dy, dw, dh);
        }
        ctx.restore();
      }
    }

    // 3. Outer Frame layers (Top rail behind pop-out portrait; Bottom nameplate + skulls always in front)
    {
      const tCtx = layerTopFrame.getContext('2d');
      tCtx.setTransform(scale, 0, 0, scale, 0, 0);
      const topLeft = { bronze: 25, silver: 24, gold: 19, diamond: 23 }[tierName];
      if (topArt) tCtx.drawImage(topArt, topLeft, 3);

      const bCtx = layerBottomFrame.getContext('2d');
      bCtx.setTransform(scale, 0, 0, scale, 0, 0);
      const botLeft = { bronze: 17, silver: 17, gold: 18, diamond: 23 }[tierName];
      if (bottomArt) bCtx.drawImage(bottomArt, botLeft, BASE_H - 3 - bottomArt.height);
      if (energyImg) {
        for (let i = 0; i < energy; i++) {
          bCtx.drawImage(energyImg, 74 + i * 25, BASE_H - 35, 20.5, 26);
        }
      }
    }

    // Pre-measure Fighter Score width using uniform 31px Washington font (exact official sgmcard)
    // Prefer the exact client spelling, including punctuation and case. A
    // custom OC name is user-authored and must never be run through i18n.
    const game = globalScope.SGM_LOCALES?.game?.(lang);
    const vName = design?.name || (lang === 'zh' ? variant.cn : game?.variants?.[variant.id]) || variant.en || variant.cn || '';
    const cName = design?.character || (lang === 'zh' ? variant.chCN : game?.characters?.[variant.ch]) || CHAR_EN_NAMES[variant.ch] || variant.chCN || '';
    const isCjkName = ['zh','ja','ko'].includes(lang) || /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(vName + cName);
    const numFont = '"Washington", "Roboto Condensed", Impact, system-ui, sans-serif';
    const cjkFonts = {
      zh: '"Noto Sans SC", "PingFang SC", "Microsoft YaHei"',
      ja: '"Noto Sans JP", "Hiragino Sans", "Yu Gothic"',
      ko: '"Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic"',
    };
    const textFont = isCjkName ? (cjkFonts[lang] || 'system-ui') + ', sans-serif' : numFont;

    function autofitFontSize(ctx, str, maxSize, maxWidth, fontFamily, weight, minSize = 14) {
      for (let s = maxSize; s >= minSize; s--) {
        ctx.font = `${weight} ${s}px ${fontFamily}`;
        if (ctx.measureText(str).width <= maxWidth) return s;
      }
      return minSize;
    }

    const scoreText = design?.score ? String(design.score) : compactScore ? stats.fsCompact : stats.fsExact;
    let scoreFontSize = 31;
    let scoreTextWidth = 65;
    {
      const mCtx = layerText.getContext('2d');
      scoreFontSize = autofitFontSize(mCtx, scoreText, 31, 146, numFont, 700, 22);
      mCtx.font = `700 ${scoreFontSize}px ${numFont}`;
      scoreTextWidth = Math.ceil(mCtx.measureText(scoreText).width);
    }

    // 4. Badges layer (dynamic 9-slice score pill matching official sgmcard + Element Icon + Level Octagon)
    const scorePillStretchW = Math.max(46, Math.min(156, scoreTextWidth + 16));
    const scoreLeftX = tierName === 'gold' ? 18 : (tierName === 'diamond' ? 24 : 25);
    const splitX = tierName === 'gold' ? 87 : 80;
    let scorePillCenterX = 140;
    {
      const ctx = layerBadges.getContext('2d');
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      if (elemPlateArt) {
        const scoreTopY = tierName === 'diamond' ? 2 : 3;
        const pw = elemPlateArt.width;
        const ph = elemPlateArt.height;
        ctx.drawImage(elemPlateArt, 0, 0, splitX, ph, scoreLeftX, scoreTopY, splitX, ph);
        ctx.drawImage(elemPlateArt, splitX, 0, 1, ph, scoreLeftX + splitX, scoreTopY, scorePillStretchW, ph);
        const rightSrcW = pw - (splitX + 1);
        ctx.drawImage(elemPlateArt, splitX + 1, 0, rightSrcW, ph, scoreLeftX + splitX + scorePillStretchW, scoreTopY, rightSrcW, ph);
        const pillInnerLeft = 96;
        const pillInnerRight = scoreLeftX + splitX + scorePillStretchW + rightSrcW - 18;
        scorePillCenterX = (pillInnerLeft + pillInnerRight) / 2;
      }
      if (elemIconImg) {
        ctx.drawImage(elemIconImg, 37, 15, 56, 56);
      }
      if (levelPlateArt) {
        const badgePos = {
          bronze: [295, 4, 64],
          silver: [296, 5, 62],
          gold: [296, 5, 62],
          diamond: [295, 3, 64],
        }[tierName];
        ctx.drawImage(levelPlateArt, badgePos[0], badgePos[1], badgePos[2], badgePos[2]);
      }
    }

    // 5. Skulls layer: official Bronze/Silver/Gold/DiamondBottom.png already includes exact 1..4 skulls

    // 6. Typography layer (1:1 official sgmcard sizes + pixel-scanned ink-center alignment)
    {
      const ctx = layerText.getContext('2d');
      ctx.setTransform(scale, 0, 0, scale, 0, 0);

      function drawCardText(str, x, y, maxSize, align, maxW, fontFamily, isCjk, fixedSize) {
        if (!str) return;
        ctx.save();
        const weight = isCjk ? 900 : 700;
        const size = fixedSize || autofitFontSize(ctx, str, maxSize, maxW, fontFamily, weight, 14);
        const fontSpec = `${weight} ${size}px ${fontFamily}`;
        ctx.font = fontSpec;
        ctx.textAlign = align;
        ctx.textBaseline = 'alphabetic';
        const refGlyph = isCjk ? '中' : '88';
        const inkOff = getInkCenterOffset(fontSpec, refGlyph) || (size * 0.35);
        const yBase = y + inkOff;
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.strokeStyle = 'rgba(0,0,0,0.92)';
        ctx.lineWidth = Math.max(2.0, size * (isCjk ? 0.085 : 0.065));
        ctx.strokeText(str, x, yBase, maxW);
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = 'rgba(0,0,0,0.95)';
        ctx.shadowOffsetX = Math.max(1.6, size * 0.055);
        ctx.shadowOffsetY = Math.max(2.0, size * 0.065);
        ctx.shadowBlur = 0;
        ctx.fillText(str, x, yBase, maxW);
        ctx.restore();
      }

      // 1px-verified geometric centers of all 4 text plaques per tier
      const slot = {
        bronze:  { sy: 37, lx: 327, ly: 36, vy: 382, cy: 428 },
        silver:  { sy: 37, lx: 327, ly: 36, vy: 382, cy: 428 },
        gold:    { sy: 37, lx: 327, ly: 36, vy: 382, cy: 428 },
        diamond: { sy: 36, lx: 327, ly: 35, vy: 380, cy: 431 },
      }[tierName] || { sy: 36, lx: 327, ly: 35, vy: 380, cy: 431 };

      // Uniform 31px score & level across all cards; exact official sgmcard sizes for variant & character
      drawCardText(scoreText, scorePillCenterX, slot.sy, 31, 'center', 146, numFont, false, scoreFontSize);
      drawCardText(String(stats.level), slot.lx, slot.ly, 31, 'center', 42, numFont, false);

      drawCardText(vName, BASE_W / 2, slot.vy, isCjkName ? 40 : 56, 'center', isCjkName ? 314 : 320, textFont, isCjkName);
      drawCardText(cName, BASE_W / 2, slot.cy, isCjkName ? 26 : 36, 'center', isCjkName ? 246 : 250, textFont, isCjkName);
    }

    // === ATOMIC DIAMOND 20-PART DISASSEMBLY (Diamond Tier Only) ===
    let atomicParts = null;
    if (isDiamond) {
      const inlineAtomic = (typeof window !== 'undefined' && window.__SGM_ATOMIC_KIT__) || null;
      const loadedAtomic = {};
      await Promise.all(ATOMIC_DIAMOND_FILES.map(async (k) => {
        const u = (inlineAtomic && inlineAtomic[k]) ? inlineAtomic[k] : `${atomicBase}/${k}.png`;
        loadedAtomic[k] = await loadAssetImage(u, '');
      }));

      const tint = (img, skipTint) => (!img ? null : (!skipTint && gradImg ? colorizeWithGradient(img, gradImg) : img));
      const mkPart = (drawFn) => {
        const c = makeLayerCanvas(W, H);
        const cx = c.getContext('2d');
        cx.setTransform(scale, 0, 0, scale, 0, 0);
        drawFn(cx);
        return c;
      };

      const topX = 23, topY = 3;
      const botX = 23, botY = BASE_H - 3 - 222;
      const scTopY = 2;
      const drawStretched = (cx, img) => {
        if (!img) return;
        const pw = img.width, ph = img.height;
        cx.drawImage(img, 0, 0, splitX, ph, scoreLeftX, scTopY, splitX, ph);
        cx.drawImage(img, splitX, 0, 1, ph, scoreLeftX + splitX, scTopY, scorePillStretchW, ph);
        const rW = pw - (splitX + 1);
        cx.drawImage(img, splitX + 1, 0, rW, ph, scoreLeftX + splitX + scorePillStretchW, scTopY, rW, ph);
      };

      const aTopSockets = tint(loadedAtomic.top_sockets, true);
      const aTopRail    = tint(loadedAtomic.top_rail, false);
      const aTopLeft    = tint(loadedAtomic.top_left_pillar, false);
      const aTopRight   = tint(loadedAtomic.top_right_pillar, false);
      const aBotBase    = tint(loadedAtomic.bot_base, false);
      const aBotRight   = tint(loadedAtomic.bot_right_pillar, false);
      const aBotVarP    = tint(loadedAtomic.bot_var_plate, false);
      const aBotVarB    = tint(loadedAtomic.bot_var_bezel, false);
      const aBotCharP   = tint(loadedAtomic.bot_char_plate, false);
      const aBotCharB   = tint(loadedAtomic.bot_char_bezel, false);
      const aBotSkBar   = tint(loadedAtomic.bot_skull_bar, false);
      const aElScP      = tint(loadedAtomic.elem_score_plate, false);
      const aElScB      = tint(loadedAtomic.elem_score_bezel, false);
      const aElDisc     = loadedAtomic.elem_disc;
      const aElBez      = tint(loadedAtomic.elem_bezel, false);
      const aLvlP       = tint(loadedAtomic.lvl_plate, false);
      const aLvlB       = tint(loadedAtomic.lvl_bezel, false);

      const drawTextInto = (cx, str, x, y, maxSize, align, maxW, fontFamily, isCjk, fixedSize) => {
        if (!str) return;
        cx.save();
        const weight = isCjk ? 900 : 700;
        const size = fixedSize || autofitFontSize(cx, str, maxSize, maxW, fontFamily, weight, 14);
        const fontSpec = `${weight} ${size}px ${fontFamily}`;
        cx.font = fontSpec;
        cx.textAlign = align;
        cx.textBaseline = 'alphabetic';
        const refGlyph = isCjk ? '中' : '88';
        const inkOff = getInkCenterOffset(fontSpec, refGlyph) || (size * 0.35);
        const yBase = y + inkOff;
        cx.lineJoin = 'round';
        cx.miterLimit = 2;
        cx.strokeStyle = 'rgba(0,0,0,0.92)';
        cx.lineWidth = Math.max(2.0, size * (isCjk ? 0.085 : 0.065));
        cx.strokeText(str, x, yBase, maxW);
        cx.fillStyle = '#ffffff';
        cx.shadowColor = 'rgba(0,0,0,0.95)';
        cx.shadowOffsetX = Math.max(1.6, size * 0.055);
        cx.shadowOffsetY = Math.max(2.0, size * 0.065);
        cx.shadowBlur = 0;
        cx.fillText(str, x, yBase, maxW);
        cx.restore();
      };

      atomicParts = {
        bg_holo:          layerBg,
        portrait:         layerPortrait,
        top_sockets:      mkPart((cx) => { if (aTopSockets) cx.drawImage(aTopSockets, topX, topY); }),
        top_rail:         mkPart((cx) => { if (aTopRail)    cx.drawImage(aTopRail, topX, topY); }),
        top_left_pillar:  mkPart((cx) => { if (aTopLeft)    cx.drawImage(aTopLeft, topX, topY); }),
        top_right_pillar: mkPart((cx) => { if (aTopRight)   cx.drawImage(aTopRight, topX, topY); }),
        bot_base:         mkPart((cx) => {
          if (aBotBase) cx.drawImage(aBotBase, botX, botY);
          if (energyImg) {
            for (let i = 0; i < energy; i++) cx.drawImage(energyImg, 74 + i * 25, BASE_H - 35, 20.5, 26);
          }
        }),
        bot_right_pillar: mkPart((cx) => { if (aBotRight)   cx.drawImage(aBotRight, botX, botY); }),
        bot_var_plate:    mkPart((cx) => { if (aBotVarP)    cx.drawImage(aBotVarP, botX, botY); }),
        bot_var_bezel:    mkPart((cx) => { if (aBotVarB)    cx.drawImage(aBotVarB, botX, botY); }),
        bot_char_plate:   mkPart((cx) => { if (aBotCharP)   cx.drawImage(aBotCharP, botX, botY); }),
        bot_char_bezel:   mkPart((cx) => { if (aBotCharB)   cx.drawImage(aBotCharB, botX, botY); }),
        bot_skull_bar:    mkPart((cx) => { if (aBotSkBar)   cx.drawImage(aBotSkBar, botX, botY); }),
        bot_skulls:       mkPart((cx) => {
          const sk = skullImg || skullArt;
          if (!sk) return;
          for (const sl of DIAMOND_SKULL_SLOTS) {
            cx.drawImage(sk, sl.cx - sl.w / 2, sl.cy - sl.h / 2, sl.w, sl.h);
          }
        }),
        elem_score_plate: mkPart((cx) => drawStretched(cx, aElScP)),
        elem_score_bezel: mkPart((cx) => drawStretched(cx, aElScB)),
        elem_disc:        mkPart((cx) => { if (aElDisc) cx.drawImage(aElDisc, scoreLeftX, scTopY); }),
        elem_bezel:       mkPart((cx) => { if (aElBez)  cx.drawImage(aElBez, scoreLeftX, scTopY); }),
        elem_icon:        mkPart((cx) => { if (elemIconImg) cx.drawImage(elemIconImg, 37, 15, 56, 56); }),
        lvl_plate:        mkPart((cx) => { if (aLvlP) cx.drawImage(aLvlP, 295, 3, 64, 64); }),
        lvl_bezel:        mkPart((cx) => { if (aLvlB) cx.drawImage(aLvlB, 295, 3, 64, 64); }),
        txt_tier1:        mkPart((cx) => {
          drawTextInto(cx, scoreText, scorePillCenterX, 36, 31, 'center', 146, numFont, false, scoreFontSize);
          drawTextInto(cx, String(stats.level), 327, 35, 31, 'center', 42, numFont, false);
          drawTextInto(cx, vName, BASE_W / 2, 380, isCjkName ? 40 : 56, 'center', isCjkName ? 314 : 320, textFont, isCjkName);
        }),
        txt_tier2:        mkPart((cx) => {
          drawTextInto(cx, cName, BASE_W / 2, 431, isCjkName ? 26 : 36, 'center', isCjkName ? 246 : 250, textFont, isCjkName);
        }),
        txt_all:          layerText,
      };
    }

    // Use the very same visible surfaces for the 2D image and all G-buffer
    // channels. Diamond parts have independent switches, not the six generic
    // toggles left over from another tier. Keep the original part thumbnails.
    const atomicVisibility = atomicParts && visibleParts ? {
      bg: visibleParts.bg_holo !== false,
      portrait: visibleParts.portrait !== false,
      text: visibleParts.txt_all !== false,
    } : null;
    const matteParts = [];
    if (atomicVisibility) {
      const composeParts = (layer, keys) => {
        const cx = layer.getContext('2d');
        cx.resetTransform();
        cx.clearRect(0, 0, W, H);
        for (const key of keys) {
          if (visibleParts[key] === false) continue;
          cx.drawImage(atomicParts[key], 0, 0);
          if (MATTE_PARTS.has(key)) matteParts.push(atomicParts[key]);
        }
      };
      composeParts(layerTopFrame, ['top_sockets', 'top_rail', 'top_left_pillar', 'top_right_pillar']);
      composeParts(layerBottomFrame, [
        'bot_base', 'bot_right_pillar', 'bot_var_plate', 'bot_var_bezel',
        'bot_skull_bar', 'bot_char_plate', 'bot_char_bezel', 'bot_skulls',
      ]);
      composeParts(layerBadges, [
        'elem_score_plate', 'elem_score_bezel', 'elem_disc', 'elem_bezel', 'elem_icon',
        'lvl_plate', 'lvl_bezel',
      ]);
    }

    const vis = atomicVisibility || visibleLayers || {};
    const canvas = makeLayerCanvas(W, H);
    const ctx = canvas.getContext('2d');
    if (vis.bg !== false) ctx.drawImage(layerBg, 0, 0);
    if (!portraitOverFrame && vis.portrait !== false) ctx.drawImage(layerPortrait, 0, 0);
    if (vis.topFrame !== false) ctx.drawImage(layerTopFrame, 0, 0);
    if (portraitOverFrame && vis.portrait !== false) ctx.drawImage(layerPortrait, 0, 0);
    if (vis.bottomFrame !== false) ctx.drawImage(layerBottomFrame, 0, 0);
    if (vis.badges !== false) ctx.drawImage(layerBadges, 0, 0);
    if (vis.text !== false) ctx.drawImage(layerText, 0, 0);

    return {
      canvas,
      layers: {
        usedCutout, usedCardArt, portraitOverFrame,
        bg: layerBg, portrait: layerPortrait,
        topFrame: layerTopFrame, bottomFrame: layerBottomFrame,
        badges: layerBadges, skulls: layerSkulls, text: layerText,
        atomicParts, atomicVisibility, matteParts, visibleParts,
      },
      stats,
    };
  }

  // Portable separable box blur (zero ctx.filter dependency)
  function boxBlurFloat(src, w, h, radius) {
    if (radius <= 0) return new Float32Array(src);
    const tmp = new Float32Array(w * h);
    const dst = new Float32Array(w * h);
    const diam = radius * 2 + 1;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let dx = -radius; dx <= radius; dx++) sum += src[row + Math.min(w - 1, Math.max(0, dx))];
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum / diam;
        sum += src[row + Math.min(w - 1, x + radius + 1)] - src[row + Math.max(0, x - radius)];
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = -radius; dy <= radius; dy++) sum += tmp[Math.min(h - 1, Math.max(0, dy)) * w + x];
      for (let y = 0; y < h; y++) {
        dst[y * w + x] = sum / diam;
        sum += tmp[Math.min(h - 1, y + radius + 1) * w + x] - tmp[Math.max(0, y - radius) * w + x];
      }
    }
    return dst;
  }

  // The back rotates 180° about Y. Mirror the alpha without flipping the print.
  function mirrorCardContour(source) {
    const mask = makeLayerCanvas(source.width, source.height);
    const ctx = mask.getContext('2d');
    ctx.setTransform(-1, 0, 0, 1, mask.width, 0);
    ctx.drawImage(source, 0, 0);
    ctx.resetTransform();
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, mask.width, mask.height);
    return mask;
  }

  // Collector sheets use grayscale depth and packed foil, mount and ink masks. The transparent export and
  // all layer samples share the same fit, with an optional slab behind Q1.
  function buildCollectorGBuffer(compositeCanvas, {
    qW, qH, ox, oy, dw, dh, transparentFront, popOver, sBg, sPort, sTopFrame, sBotFrame, sBadges, sText, plates, crown,
  }) {
    const BG_D = 0.08, RAIL_D = 0.38, PLATE_D = 0.68, HIGH_D = 0.90;
    const len = qW * qH;
    const clamp01 = v => Math.min(1, Math.max(0, v));
    const q1Canvas = makeLayerCanvas(qW, qH);
    const q1Ctx = q1Canvas.getContext('2d');
    q1Ctx.imageSmoothingQuality = 'high';
    q1Ctx.drawImage(compositeCanvas, ox, oy, dw, dh);
    const gbuf = makeLayerCanvas(qW * 2, qH * 2);
    const gCtx = gbuf.getContext('2d');
    if (!transparentFront) {
      gCtx.fillStyle = '#070a12';
      gCtx.fillRect(0, 0, qW, qH);
    }
    gCtx.drawImage(q1Canvas, 0, 0);

    // Separable max filter. The second pass expands corners as well as edges.
    const scratch = new Float32Array(len);
    function dilate(alpha, radius) {
      const out = new Float32Array(len);
      for (let y = 0; y < qH; y++) {
        const row = y * qW;
        for (let x = 0; x < qW; x++) {
          let a = alpha[row + x];
          for (let k = 1; k <= radius; k++) {
            a = Math.max(a, alpha[row + Math.max(0, x - k)], alpha[row + Math.min(qW - 1, x + k)]);
          }
          scratch[row + x] = a;
        }
      }
      for (let i = 0; i < len; i++) {
        let a = scratch[i];
        for (let k = qW; k <= radius * qW; k += qW) {
          if (i >= k) a = Math.max(a, scratch[i - k]);
          if (i + k < len) a = Math.max(a, scratch[i + k]);
        }
        out[i] = a;
      }
      return out;
    }
    const textGuard = dilate(sText.alpha, 2);
    const portHalo = boxBlurFloat(dilate(sPort.alpha, 1), qW, qH, 2);
    const domeFine = boxBlurFloat(sPort.alpha, qW, qH, 6);
    const domeMid = boxBlurFloat(sPort.alpha, qW, qH, 18);
    const domeWide = boxBlurFloat(sPort.alpha, qW, qH, 38);
    const portVol = new Float32Array(len);
    const inkSafe = new Float32Array(len);
    const frameAlpha = new Float32Array(len);
    const frameRelief = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      portVol[i] = domeFine[i] * 0.25 + domeMid[i] * 0.45 + domeWide[i] * 0.30;
      inkSafe[i] = clamp01((sPort.luma[i] - 0.08) / 0.18);
      scratch[i] = sPort.luma[i] * inkSafe[i];
      // Source-over weights exclude hidden rails from bevels and foil.
      const badge = sBadges.alpha[i];
      const bot = sBotFrame.alpha[i] * (1 - badge);
      const top = sTopFrame.alpha[i] * (1 - badge - bot) * (popOver ? 1 - sPort.alpha[i] : 1);
      frameAlpha[i] = top + bot + badge;
      frameRelief[i] = top * sTopFrame.luma[i] + bot * sBotFrame.luma[i] + badge * sBadges.luma[i];
    }
    const portRelief = boxBlurFloat(scratch, qW, qH, 6);
    // The blur owns its output. Reuse its input for Q3/Q4 portrait coverage.
    const visiblePort = scratch;
    const bevel = boxBlurFloat(frameAlpha, qW, qH, 3);
    const depth = new Float32Array(len);
    const rigidPin = new Uint8Array(len);
    const q4 = gCtx.createImageData(qW, qH);
    for (let i = 0, p = 0; i < len; i++, p += 4) {
      const aBg = sBg.alpha[i], aPort = sPort.alpha[i], aTop = sTopFrame.alpha[i];
      const aBot = sBotFrame.alpha[i], aBadge = sBadges.alpha[i], aText = sText.alpha[i];
      const frontGap = (1 - aBot) * (1 - aBadge) * (1 - aText);
      const exposedTop = popOver ? aTop * (1 - aPort) : aTop;
      const anchor = 1 - frontGap * (1 - exposedTop);
      let mountG = 0, pin = 0;
      // Bevels change only the direction of reflected light, never the POM plane.
      frameRelief[i] = bevel[i] + 0.38 * frameRelief[i];
      if (anchor >= 0.35) {
        const raised = crown && crown[p + 3] > 96;
        const plate = !plates || plates[p + 3] > 96;
        const high = raised || aBadge > 0.35 || (aText > 0.35 && i < 0.5 * len);
        const middle = (aBot > 0.35 && plate) || aText > 0.35;
        mountG = high ? 255 : middle ? 178 : 90;
        pin = high ? HIGH_D : middle ? PLATE_D : RAIL_D;
      } else if (popOver && aPort > 0.12) {
        const protrude = clamp01(aTop + (1 - aBg));
        const portD = Math.min(0.84, Math.max(0.46,
          0.46 + portVol[i] * 0.28 + portRelief[i] * 0.08 + protrude * 0.06));
        const underD = aTop > 0.2 || aBg < 0.2 ? RAIL_D : BG_D;
        depth[i] = underD * (1 - aPort) + portD * aPort;
      } else if (!popOver && aPort > 0.12 && aTop < 0.25) {
        const portD = Math.min(0.36, Math.max(0.24, 0.24 + portVol[i] * 0.10 + portRelief[i] * 0.02));
        depth[i] = BG_D * (1 - aPort) + portD * aPort;
      } else if (aBg > 0.20) {
        depth[i] = BG_D + portHalo[i] * (popOver ? 0.08 : 0.03);
      } else {
        pin = RAIL_D;
      }
      if (pin) {
        depth[i] = pin;
        rigidPin[i] = Math.round(pin * 255);
      }

      let portraitMask = 0.84;
      if (aPort > 0 && sPort.rgba) {
        const r = sPort.rgba[p], g = sPort.rgba[p + 1], b = sPort.rgba[p + 2];
        if (r > g && g > b && r - b < 0.34 * 255 && sPort.luma[i] > 0.38) {
          portraitMask -= 0.42 * clamp01((sPort.luma[i] - 0.38) / 0.2);
        }
      }
      visiblePort[i] = (1 - aBot) * (1 - aBadge) * aPort * (popOver ? 1 : 1 - aTop);
      const mask = frameAlpha[i] * (0.94 + 0.06 * aBadge) + visiblePort[i] * portraitMask;
      q4.data[p] = Math.round(255 * Math.max(mask, aText));
      q4.data[p + 1] = mountG;
      q4.data[p + 2] = Math.round(255 * Math.min(1, textGuard[i]));
      q4.data[p + 3] = 255;
    }

    // The common fit has a transparent gutter. Only interior pixels need Sobel.
    function sobel(field, i, step, cross) {
      return field[i + step - cross] + 2 * field[i + step] + field[i + step + cross]
        - field[i - step - cross] - 2 * field[i - step] - field[i - step + cross];
    }
    const smoothDepth = boxBlurFloat(depth, qW, qH, 1);
    const q2 = gCtx.createImageData(qW, qH);
    const q3 = gCtx.createImageData(qW, qH);
    for (let i = 0, p = 0; i < len; i++, p += 4) {
      // Restore exact hardware heights after smoothing the portrait and window.
      q2.data[p] = q2.data[p + 1] = q2.data[p + 2] = rigidPin[i] || Math.round(smoothDepth[i] * 255);
      q2.data[p + 3] = 255;
      let gx = 0, gy = 0;
      if (textGuard[i] === 0 && i >= qW && i < len - qW && i % qW > 0 && i % qW < qW - 1) {
        const frame = frameAlpha[i];
        const art = visiblePort[i];
        const bg = (1 - frame - art) * sBg.alpha[i];
        if (frame > 0) {
          gx += frame * sobel(frameRelief, i, 1, qW);
          gy += frame * sobel(frameRelief, i, qW, 1);
        }
        if (art > 0) {
          const micro = 0.38 * inkSafe[i];
          gx += art * (2.0 * sobel(portVol, i, 1, qW) + micro * sobel(sPort.luma, i, 1, qW));
          gy += art * (2.0 * sobel(portVol, i, qW, 1) + micro * sobel(sPort.luma, i, qW, 1));
        }
        if (bg > 0) {
          gx += bg * 0.65 * sobel(sBg.luma, i, 1, qW);
          gy += bg * 0.65 * sobel(sBg.luma, i, qW, 1);
        }
      }
      const mag2 = gx * gx + gy * gy;
      const roll = 1 / Math.sqrt(1 + mag2 / 2.25);
      gx *= roll;
      gy *= roll;
      const inv = 1 / Math.sqrt(1 + gx * gx + gy * gy);
      q3.data[p] = Math.round((0.5 - gx * inv * 0.5) * 255);
      q3.data[p + 1] = Math.round((0.5 + gy * inv * 0.5) * 255);
      q3.data[p + 2] = Math.round((0.5 + inv * 0.5) * 255);
      q3.data[p + 3] = 255;
    }
    gCtx.putImageData(q2, qW, 0);
    gCtx.putImageData(q3, 0, qH);
    gCtx.putImageData(q4, qW, qH);
    return { gbufCanvas: gbuf, albedoCanvas: q1Canvas };
  }

  /**
   * Q1: albedo, Q2.rgb: depth / foil coverage / roughness (material-map),
   * Q1 alpha is the native cutout when transparentFront is set.
   * Q3: OpenGL normal. Q4.r: subject/foil mask,
   * Q4.g: fixed hardware and labels, Q4.b: lettering only. Use lossless PNG.
   * Default quadrant size: 720x960 (1440x1920 total — safe on 100% of mobile GPUs).
   */
  function buildModularCardGBuffer(compositeCanvas, layers, {
    qW = 720,
    qH = 960,
    visibleLayers = null,
    transparentFront = false,
    bananaStyle = false,
  } = {}) {
    const srcW = compositeCanvas.width;
    const srcH = compositeCanvas.height;
    const fitScale = Math.min((qW - 28) / srcW, (qH - 28) / srcH);
    const dw = Math.round(srcW * fitScale);
    const dh = Math.round(srcH * fitScale);
    const ox = Math.floor((qW - dw) / 2);
    const oy = Math.floor((qH - dh) / 2);

    const vis = layers.atomicVisibility || visibleLayers || {};

    function rasterize(surfaces) {
      const c = makeLayerCanvas(qW, qH);
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      for (const surface of surfaces) ctx.drawImage(surface, ox, oy, dw, dh);
      const pixels = ctx.getImageData(0, 0, qW, qH).data;
      c.width = c.height = 0;
      return pixels;
    }

    function sampleLayer(layerCanvas, enabled) {
      const len = qW * qH;
      const alpha = new Float32Array(len);
      const luma = new Float32Array(len);
      if (enabled === false || !layerCanvas) return { alpha, luma };
      const d = rasterize([layerCanvas]);
      for (let i = 0, p = 0; i < len; i++, p += 4) {
        alpha[i] = d[p + 3] / 255;
        luma[i] = (0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]) / 255;
      }
      if (bananaStyle === true && layerCanvas === layers.portrait) return { alpha, luma, rgba: d };
      return { alpha, luma };
    }

    const sBg = sampleLayer(layers.bg, vis.bg);
    const sPort = sampleLayer(layers.portrait, vis.portrait);
    const sTopFrame = sampleLayer(layers.topFrame || layers.frame, vis.topFrame);
    const sBotFrame = sampleLayer(layers.bottomFrame || layers.frame, vis.bottomFrame);
    const sBadges = sampleLayer(layers.badges, vis.badges);
    const sText = sampleLayer(layers.text, vis.text);
    // Keep the plate and its lettering on one rigid surface. Reuse the
    // visible parts, including the smaller crown sitting above the plate.
    const reliefMask = keys => layers.atomicVisibility && rasterize(keys
      .filter(key => layers.visibleParts[key] !== false).map(key => layers.atomicParts[key]));
    const plates = reliefMask(['bot_var_plate','bot_var_bezel','bot_char_plate','bot_char_bezel']);
    const crown = reliefMask(['bot_skulls','bot_skull_bar']);
    if (bananaStyle === true) {
      return buildCollectorGBuffer(compositeCanvas, {
        qW, qH, ox, oy, dw, dh, transparentFront, popOver: Boolean(layers.portraitOverFrame),
        sBg, sPort, sTopFrame, sBotFrame, sBadges, sText, plates, crown,
      });
    }
    const matte = layers.matteParts?.length ? rasterize(layers.matteParts) : null;

    // Reuse the painted silhouette, including antialiasing and any true holes.
    // Black ink/linework is not a mask. Leave legacy sheets opaque by default.
    const q1Canvas = makeLayerCanvas(qW, qH);
    const q1Ctx = q1Canvas.getContext('2d');
    if (!transparentFront) {
      const vg = q1Ctx.createRadialGradient(qW * 0.5, qH * 0.42, 18, qW * 0.5, qH * 0.5, qH * 0.62);
      vg.addColorStop(0, '#171922');
      vg.addColorStop(1, '#07080d');
      q1Ctx.fillStyle = vg;
      q1Ctx.fillRect(0, 0, qW, qH);
    }
    q1Ctx.imageSmoothingQuality = 'high';
    q1Ctx.drawImage(compositeCanvas, ox, oy, dw, dh);
    const q1Data = q1Ctx.getImageData(0, 0, qW, qH).data;
    const q1Luma = new Float32Array(qW * qH);
    for (let i = 0, p = 0; i < q1Luma.length; i++, p += 4) {
      q1Luma[i] = (0.299 * q1Data[p] + 0.587 * q1Data[p + 1] + 0.114 * q1Data[p + 2]) / 255;
    }

    // Smooth volumetric pillow domes for sculptural 3D relief & metallic bevels
    const portDome = boxBlurFloat(sPort.alpha, qW, qH, 16);
    // A broad value field gives the illustration volume without treating
    // high-contrast facial lines as sharp steps in physical depth.
    const portTone = boxBlurFloat(sPort.luma, qW, qH, 5);
    const botDome = boxBlurFloat(sBotFrame.alpha, qW, qH, 5);
    const badgeDome = boxBlurFloat(sBadges.alpha, qW, qH, 4);

    const gbuf = makeLayerCanvas(qW * 2, qH * 2);
    const gCtx = gbuf.getContext('2d');
    const q4Img = gCtx.createImageData(qW, qH);
    const q4D = q4Img.data;
    const inkGuard = boxBlurFloat(sText.alpha, qW, qH, 3);
    const depth = new Float32Array(qW * qH);
    const heroMask = new Float32Array(qW * qH);
    const visiblePort = new Float32Array(qW * qH);
    const cardCoverage = new Uint8Array(qW * qH);
    const anchor = new Float32Array(qW * qH);

    // Studio backdrop slab sits far back (0.04) with mask=0 (recessed)
    depth.fill(0.04);
    heroMask.fill(0.0);

    const popOver = Boolean(layers.portraitOverFrame);
    for (let i = 0; i < depth.length; i++) {
      const aBg = sBg.alpha[i];
      const aPort = sPort.alpha[i];
      const aTop = sTopFrame.alpha[i];
      const aBot = sBotFrame.alpha[i];
      const aBadge = sBadges.alpha[i];
      const aText = sText.alpha[i];
      // Source-over coverage, including the portrait obscuring the top rails.
      // Do not anchor any frame hidden behind a pop-out portrait.
      const frontGap = (1 - aBot) * (1 - aBadge) * (1 - aText);
      const exposedTop = popOver ? aTop * (1 - aPort) : aTop;
      anchor[i] = 1 - frontGap * (1 - exposedTop);
      visiblePort[i] = frontGap * aPort * (popOver ? 1 : 1 - aTop);
      cardCoverage[i] = 1 - frontGap * (1 - aTop) * (1 - aPort) * (1 - aBg) > 0.15;

      // Z1: Recessed diamond-chevron holographic background (mask = 0.0 -> FULL Prism / Cosmos / SAR Etch!)
      if (aBg > 0.05) {
        depth[i] = depth[i] * (1 - aBg) + (0.14 + sBg.luma[i] * 0.08) * aBg;
        heroMask[i] = heroMask[i] * (1 - aBg);
      }

      // Z2 (framed cards): Portrait tucked inside diorama window with hero mask = 0.96
      if (!popOver && aPort > 0.05) {
        const lum = portTone[i];
        const h = 0.34 + portDome[i] * 0.20 + lum * 0.05;
        depth[i] = depth[i] * (1 - aPort) + h * aPort;
        heroMask[i] = heroMask[i] * (1 - aPort) + 0.96 * aPort;
      }

      // Z2/Z3: Top & side metallic frame rails (beveled GGX metallic catch)
      if (aTop > 0.05) {
        const lum = sTopFrame.luma[i];
        const baseTopD = popOver ? 0.44 : 0.62;
        depth[i] = depth[i] * (1 - aTop) + (baseTopD + lum * 0.08) * aTop;
        heroMask[i] = heroMask[i] * (1 - aTop) + 0.88 * aTop;
      }

      // Z3 (pop-out cards): Hero character floats dramatically ABOVE holo background & top/side rails!
      if (popOver && aPort > 0.05) {
        const lum = portTone[i];
        const h = 0.60 + portDome[i] * 0.20 + lum * 0.05;
        depth[i] = depth[i] * (1 - aPort) + h * aPort;
        heroMask[i] = heroMask[i] * (1 - aPort) + 0.96 * aPort;
      }

      // The bottom support is below the plates. Only the crown and the
      // badges share the highest plane. Standard frames have one bottom piece.
      const raised = crown && crown[4 * i + 3] > 96;
      const plate = !plates || plates[4 * i + 3] > 96;
      // Q4.g stores the mounting height. Q4.b keeps a 3px guard on the
      // lettering, including the strokes that extend past a fitting.
      if (anchor[i] >= .35) {
        const high = raised || aBadge > .35 || (aText > .35 && i < .5 * qW * qH);
        const middle = (aBot > .35 && plate) || aText > .35;
        q4D[4 * i + 1] = high ? 255 : middle ? 178 : 90;
      }
      q4D[4 * i + 2] = 255 * Math.max(aText, inkGuard[i] * 2.5);
      if (aBot > 0.05) {
        const lum = sBotFrame.luma[i];
        depth[i] = depth[i] * (1 - aBot) + ((raised ? 0.92 : plate ? 0.76 : 0.50) + botDome[i] * 0.04 + lum * 0.04) * aBot;
        heroMask[i] = heroMask[i] * (1 - aBot) + 0.94 * aBot;
      }

      // Z5: Element icon, dynamic 9-slice score pill & level octagon badge (highest metallic hardware)
      if (aBadge > 0.05) {
        const lum = sBadges.luma[i];
        depth[i] = depth[i] * (1 - aBadge) + (0.84 + badgeDome[i] * 0.07 + lum * 0.05) * aBadge;
        heroMask[i] = heroMask[i] * (1 - aBadge) + 1.0 * aBadge;
      }

      // Z6: Embossed top typography
      if (aText > 0.05) {
        depth[i] = depth[i] * (1 - aText) + 0.95 * aText;
        heroMask[i] = heroMask[i] * (1 - aText) + 1.0 * aText;
      }
    }

    const smoothDepth = boxBlurFloat(depth, qW, qH, 2);

    // Assemble 1440x1920 2x2 G-Buffer (Q1 Albedo, Q2 Metric Depth, Q3 Tangent Normal, Q4 Subject/Foil Mask)
    gCtx.drawImage(q1Canvas, 0, 0);

    const q2Img = gCtx.createImageData(qW, qH);
    const q3Img = gCtx.createImageData(qW, qH);
    const q2D = q2Img.data, q3D = q3Img.data;

    for (let y = 0; y < qH; y++) {
      const ym = Math.max(0, y - 1);
      const yp = Math.min(qH - 1, y + 1);
      for (let x = 0; x < qW; x++) {
        const xm = Math.max(0, x - 1);
        const xp = Math.min(qW - 1, x + 1);
        const idx = y * qW + x;
        const p4 = idx * 4;

        const hTL = smoothDepth[ym * qW + xm], hT = smoothDepth[ym * qW + x], hTR = smoothDepth[ym * qW + xp];
        const hL  = smoothDepth[y  * qW + xm],                                 hR  = smoothDepth[y  * qW + xp];
        const hBL = smoothDepth[yp * qW + xm], hB = smoothDepth[yp * qW + x], hBR = smoothDepth[yp * qW + xp];
        const gxM = (hTR + 2 * hR + hBR) - (hTL + 2 * hL + hBL);
        const gyM = (hBL + 2 * hB + hBR) - (hTL + 2 * hT + hTR);

        const lTL = q1Luma[ym * qW + xm], lT = q1Luma[ym * qW + x], lTR = q1Luma[ym * qW + xp];
        const lL  = q1Luma[y  * qW + xm],                             lR  = q1Luma[y  * qW + xp];
        const lBL = q1Luma[yp * qW + xm], lB = q1Luma[yp * qW + x], lBR = q1Luma[yp * qW + xp];
        const gxL = (lTR + 2 * lR + lBR) - (lTL + 2 * lL + lBL);
        const gyL = (lBL + 2 * lB + lBR) - (lTL + 2 * lT + lTR);

        // Resolve only visible materials, not the albedo or a guessed depth
        // threshold. The slab and portrait must never inherit backing foil.
        const inside = cardCoverage[idx];
        const art = visiblePort[idx];
        const backing = Math.max(0, 1 - anchor[idx] - art) * sBg.alpha[idx];
        const frame = Math.max(0, anchor[idx] - sText.alpha[idx]);
        const ink = q4D[p4 + 2] / 255;
        const lum = q1Luma[idx];
        const facet = Math.min(1, (Math.abs(gxL) + Math.abs(gyL)) * 0.9);
        // Subtract (rather than multiply) the plate's fractional coverage so
        // that its antialiased edges do not become a second reflective rim.
        // Other tiers have a single frame sprite: favor its bright facets.
        const exposedMetal = matte ? Math.max(0, frame - matte[p4 + 3] / 255) : frame;
        const polish = exposedMetal * (layers.atomicVisibility
          ? Math.min(1, Math.max(0, (lum - 0.075) * 5))
          : Math.min(1, Math.max(0, (lum - 0.38) * 3 + 0.30 * facet)));
        const edgeGuard = Math.max(art, visiblePort[y * qW + xm], visiblePort[y * qW + xp],
          visiblePort[ym * qW + x], visiblePort[yp * qW + x]);
        const unprinted = Math.max(0, 1 - Math.max(edgeGuard, ink) * 1.5);
        const foil = backing * (0.78 + 0.20 * lum) + polish * (0.40 + 0.18 * lum + 0.32 * facet);
        const gloss = art * 0.25 + backing * (0.60 + 0.10 * lum)
          + frame * 0.14 + polish * (0.54 + 0.12 * facet);

        // Keep the metal facets crisp but bound steep Sobel ridges. A white
        // print stroke is flat ink, not a vertical wall that catches a light.
        const micro = 0.18 * art + 0.52 * backing + 0.24 * frame + 1.15 * polish;
        const strength = inside ? 1 - ink : 0;
        let nx = -(gxM * 4.6 + gxL * micro) * strength;
        let ny =  (gyM * 4.6 + gyL * micro) * strength;
        const limit = 0.82 + 0.95 * polish;
        const slope2 = nx * nx + ny * ny;
        const nz2 = 1 + slope2 / (limit * limit);
        const inv = 1 / Math.sqrt(slope2 + nz2);
        nx *= inv; ny *= inv;
        const nz = Math.sqrt(nz2) * inv;

        const dByte = Math.max(0, Math.min(255, Math.round((inside ? smoothDepth[idx] : 0.04) * 255)));
        const mByte = Math.max(0, Math.min(255, Math.round(heroMask[idx] * 255)));

        q2D[p4] = dByte;
        q2D[p4 + 1] = inside ? 255 * foil * unprinted : 0;
        q2D[p4 + 2] = inside ? 255 * (1 - gloss * (1 - ink)) : 255;
        q2D[p4 + 3] = 255;
        q3D[p4] = Math.round((nx * 0.5 + 0.5) * 255);
        q3D[p4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        q3D[p4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        q3D[p4 + 3] = 255;
        q4D[p4] = mByte; q4D[p4 + 3] = 255;
      }
    }

    gCtx.putImageData(q2Img, qW, 0);
    gCtx.putImageData(q3Img, 0, qH);
    gCtx.putImageData(q4Img, qW, qH);

    return { gbufCanvas: gbuf, albedoCanvas: q1Canvas };
  }

  /**
   * Packs the 6 true separated RGBA card layers into a crisp 3x2 WebGL Layer Atlas
   * for zero-tearing multi-plane 3D parallax, real inter-layer drop shadows, and per-layer holo PBR.
   * Cell layout (3 cols x 2 rows):
   *   (0,0) Z1 Background   (1,0) Z2 TopFrame      (2,0) Z3 Portrait
   *   (0,1) Z4 BottomFrame  (1,1) Z5 Badges        (2,1) Z6 Text
   */
  function buildModularLayerAtlas(layers, {
    cellW = 512,
    cellH = 680,
    visibleLayers = null,
  } = {}) {
    const atlas = makeLayerCanvas(cellW * 3, cellH * 2);
    const ctx = atlas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Exact same card framing ratio as Q1 Albedo (28/720 margin) so 2D|3D split aligns to 0px
    const margin = Math.round(cellW * (28 / 720));
    const srcW = (layers.bg || layers.topFrame || layers.portrait)?.width || BASE_W * 2;
    const srcH = (layers.bg || layers.topFrame || layers.portrait)?.height || BASE_H * 2;
    const fitScale = Math.min((cellW - margin) / srcW, (cellH - margin) / srcH);
    const dw = Math.round(srcW * fitScale);
    const dh = Math.round(srcH * fitScale);
    const ox = Math.floor((cellW - dw) / 2);
    const oy = Math.floor((cellH - dh) / 2);

    const cells = [
      { key: 'bg',          canvas: layers.bg,                          cx: 0, cy: 0, bleedBg: true },
      { key: 'topFrame',    canvas: layers.topFrame || layers.frame,    cx: 1, cy: 0 },
      { key: 'portrait',    canvas: layers.portrait,                    cx: 2, cy: 0 },
      { key: 'bottomFrame', canvas: layers.bottomFrame || layers.frame, cx: 0, cy: 1 },
      { key: 'badges',      canvas: layers.badges,                      cx: 1, cy: 1 },
      { key: 'text',        canvas: layers.text,                        cx: 2, cy: 1 },
    ];

    for (const c of cells) {
      if (visibleLayers && visibleLayers[c.key] === false) continue;
      if (!c.canvas) continue;
      if (c.bleedBg) {
        // Draw oversized (+24%) tiled/stretched background inside Z1 atlas cell so steep 3D window parallax never exposes black gaps
        const bScale = 1.24;
        const bW = dw * bScale;
        const bH = dh * bScale;
        const bOx = Math.floor((cellW - bW) / 2);
        const bOy = Math.floor((cellH - bH) / 2) - Math.round(dh * 0.04);
        ctx.save();
        ctx.beginPath();
        ctx.rect(c.cx * cellW, c.cy * cellH, cellW, cellH);
        ctx.clip();
        ctx.drawImage(c.canvas, c.cx * cellW + bOx, c.cy * cellH + bOy, bW, bH);
        ctx.restore();
      } else {
        ctx.drawImage(c.canvas, c.cx * cellW + ox, c.cy * cellH + oy, dw, dh);
      }
    }

    return {
      atlasCanvas: atlas,
      cellW,
      cellH,
      popOver: Boolean(layers.portraitOverFrame),
    };
  }

  function buildAtomicDiamondAtlas(layers, {
    cellW = 384,
    cellH = 510,
    visibleParts = null,
  } = {}) {
    const ap = layers && layers.atomicParts;
    if (!ap) return null;
    const atlas = makeLayerCanvas(cellW * 4, cellH * 3);
    const ctx = atlas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const margin = Math.round(cellW * (28 / 720));
    const srcW = (ap.bg_holo || ap.portrait)?.width || BASE_W * 2;
    const srcH = (ap.bg_holo || ap.portrait)?.height || BASE_H * 2;
    const fitScale = Math.min((cellW - margin) / srcW, (cellH - margin) / srcH);
    const dw = Math.round(srcW * fitScale);
    const dh = Math.round(srcH * fitScale);
    const ox = Math.floor((cellW - dw) / 2);
    const oy = Math.floor((cellH - dh) / 2);

    const vp = (k) => !visibleParts || visibleParts[k] !== false;
    const drawCell = (cx, cy, keys, bleedBg) => {
      for (const k of keys) {
        if (!vp(k)) continue;
        const srcC = ap[k];
        if (!srcC) continue;
        if (bleedBg) {
          const bScale = 1.24;
          const bW = dw * bScale;
          const bH = dh * bScale;
          const bOx = Math.floor((cellW - bW) / 2);
          const bOy = Math.floor((cellH - bH) / 2) - Math.round(dh * 0.04);
          ctx.save();
          ctx.beginPath();
          ctx.rect(cx * cellW, cy * cellH, cellW, cellH);
          ctx.clip();
          ctx.drawImage(srcC, cx * cellW + bOx, cy * cellH + bOy, bW, bH);
          ctx.restore();
        } else {
          ctx.drawImage(srcC, cx * cellW + ox, cy * cellH + oy, dw, dh);
        }
      }
    };

    drawCell(0, 0, ['bg_holo'], true);
    drawCell(1, 0, ['top_sockets', 'top_rail', 'bot_base'], false);
    drawCell(2, 0, ['top_left_pillar', 'top_right_pillar', 'bot_right_pillar'], false);
    drawCell(3, 0, ['portrait'], false);
    drawCell(0, 1, ['bot_var_plate', 'elem_score_plate', 'lvl_plate'], false);
    drawCell(1, 1, ['bot_var_bezel', 'elem_score_bezel', 'bot_skull_bar'], false);
    drawCell(2, 1, ['bot_char_plate', 'elem_disc'], false);
    drawCell(3, 1, ['bot_char_bezel', 'elem_bezel', 'lvl_bezel'], false);
    drawCell(0, 2, ['bot_skulls', 'elem_icon'], false);
    if (vp('txt_all')) {
      drawCell(1, 2, ['txt_tier1'], false);
      drawCell(2, 2, ['txt_tier2'], false);
    }

    return {
      atlasCanvas: atlas,
      cellW,
      cellH,
      cols: 4,
      rows: 3,
      isAtomic: true,
      popOver: Boolean(layers.portraitOverFrame),
    };
  }

  const api = {
    BASE_W,
    BASE_H,
    TIER_NAMES,
    TIER_MAX_LEVEL,
    computeFighterStats,
    formatFighterScore,
    renderModularNativeCard,
    buildModularCardGBuffer,
    mirrorCardContour,
    ATOMIC_DIAMOND_PARTS,
    buildModularLayerAtlas,
    buildAtomicDiamondAtlas,
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  globalScope.SGM_NATIVE_CARD = api;
})(typeof window !== 'undefined' ? window : globalThis);

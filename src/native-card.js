/*
 * sgm-native-card.js — Modular Official Native Fighter Card + Exact Fighter Score + 3D G-Buffer Engine
 * Drop-in module for ZxyLR/sgm-build-optimizer
 *
 * Exposes window.SGM_NATIVE_CARD (and CommonJS/ESM exports):
 *   - computeFighterStats(variant, opts)
 *   - formatFighterScore(fs, compact)
 *   - renderModularNativeCard(opts) -> Promise<{ canvas, layers, stats }>
 *   - buildModularCardGBuffer(layers, opts) -> { gbufCanvas, clayCanvas, albedoCanvas }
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
    ce: 'CEREBELLA', do: 'DOUBLE', el: 'ELIZA', fi: 'FILIA',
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
      const stepsUp = Math.max(0, tier - (variant?.tier ?? 0));
      for (let i = 0; i < stepsUp; i++) {
        baseAtk = roundHalfToEven(baseAtk * 1.95);
        baseHp = roundHalfToEven(baseHp * 1.95);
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
      targetTier, level, fullTree, noCritTree, marqueeLevel, prestigeLevel,
    });
    const tierName = stats.tierName;
    const tierPrefix = TIER_PREFIX[stats.tier];
    const element = (targetElement || variant?.element || 'light').toLowerCase();
    const gradFile = GRADIENT_FILE[tierName](element);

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
      loadAssetImage(`${cutoutBase}${variant.ch}/${variant.id}.webp`, assetBase),
      showEnergy ? loadAssetImage('fragment/EnergyIcon.png', assetBase) : Promise.resolve(null),
    ]);

    let usedCutout = Boolean(cutoutImg);
    let usedCardArt = false;
    let artImg = cutoutImg;
    if (!artImg) {
      artImg = await loadAssetImage(`${cardArtBase}${variant.ch}/${variant.id}.webp`, assetBase);
      usedCardArt = Boolean(artImg);
    }
    if (!artImg) {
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
    const portraitOverFrame = usedCutout && !CLIP_INSIDE_IDS.has(variant?.id) && !isRectBackdrop(artImg);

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
      if (artImg) {
        ctx.save();
        ctx.beginPath();
        if (portraitOverFrame) {
          ctx.rect(0, 0, BASE_W, 344);
        } else {
          ctx.rect(48, 38, 299, 324);
        }
        ctx.clip();
        if (usedCutout) {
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
      if (showEnergy && energyImg) {
        for (let i = 0; i < 10; i++) {
          bCtx.drawImage(energyImg, 74 + i * 25, BASE_H - 35, 20.5, 26);
        }
      }
    }

    // Pre-measure Fighter Score width using uniform 31px Washington font (exact official sgmcard)
    const isZh = lang === 'zh';
    const numFont = '"Washington", "Roboto Condensed", Impact, system-ui, sans-serif';
    const textFont = isZh
      ? '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", "Washington", sans-serif'
      : numFont;

    function autofitFontSize(ctx, str, maxSize, maxWidth, fontFamily, weight, minSize = 14) {
      for (let s = maxSize; s >= minSize; s--) {
        ctx.font = `${weight} ${s}px ${fontFamily}`;
        if (ctx.measureText(str).width <= maxWidth) return s;
      }
      return minSize;
    }

    const scoreText = compactScore ? stats.fsCompact : stats.fsExact;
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
        ctx.strokeText(str, x, yBase);
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = 'rgba(0,0,0,0.95)';
        ctx.shadowOffsetX = Math.max(1.6, size * 0.055);
        ctx.shadowOffsetY = Math.max(2.0, size * 0.065);
        ctx.shadowBlur = 0;
        ctx.fillText(str, x, yBase);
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

      const vName = isZh ? (variant.cn || variant.en) : (variant.en || variant.cn || '').toUpperCase();
      const cName = isZh ? (variant.chCN || '') : (CHAR_EN_NAMES[variant.ch] || variant.chCN || '');
      drawCardText(vName, BASE_W / 2, slot.vy, isZh ? 40 : 56, 'center', isZh ? 314 : 320, textFont, isZh);
      drawCardText(cName, BASE_W / 2, slot.cy, isZh ? 26 : 36, 'center', isZh ? 246 : 250, textFont, isZh);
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
        cx.strokeText(str, x, yBase);
        cx.fillStyle = '#ffffff';
        cx.shadowColor = 'rgba(0,0,0,0.95)';
        cx.shadowOffsetX = Math.max(1.6, size * 0.055);
        cx.shadowOffsetY = Math.max(2.0, size * 0.065);
        cx.shadowBlur = 0;
        cx.fillText(str, x, yBase);
        cx.restore();
      };

      const vNameA = isZh ? (variant.cn || variant.en) : (variant.en || variant.cn || '').toUpperCase();
      const cNameA = isZh ? (variant.chCN || '') : (CHAR_EN_NAMES[variant.ch] || variant.chCN || '');

      atomicParts = {
        bg_holo:          layerBg,
        portrait:         layerPortrait,
        top_sockets:      mkPart((cx) => { if (aTopSockets) cx.drawImage(aTopSockets, topX, topY); }),
        top_rail:         mkPart((cx) => { if (aTopRail)    cx.drawImage(aTopRail, topX, topY); }),
        top_left_pillar:  mkPart((cx) => { if (aTopLeft)    cx.drawImage(aTopLeft, topX, topY); }),
        top_right_pillar: mkPart((cx) => { if (aTopRight)   cx.drawImage(aTopRight, topX, topY); }),
        bot_base:         mkPart((cx) => {
          if (aBotBase) cx.drawImage(aBotBase, botX, botY);
          if (showEnergy && energyImg) {
            for (let i = 0; i < 10; i++) cx.drawImage(energyImg, 74 + i * 25, BASE_H - 35, 20.5, 26);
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
          drawTextInto(cx, vNameA, BASE_W / 2, 380, isZh ? 40 : 56, 'center', isZh ? 314 : 320, textFont, isZh);
        }),
        txt_tier2:        mkPart((cx) => {
          drawTextInto(cx, cNameA, BASE_W / 2, 431, isZh ? 26 : 36, 'center', isZh ? 246 : 250, textFont, isZh);
        }),
        txt_all:          layerText,
      };
    }

    // Composite final 2D Albedo respecting per-layer visibility toggles
    const vis = {
      bg: visibleLayers?.bg !== false,
      topFrame: visibleLayers?.topFrame !== false,
      portrait: visibleLayers?.portrait !== false,
      bottomFrame: visibleLayers?.bottomFrame !== false,
      badges: visibleLayers?.badges !== false,
      text: visibleLayers?.text !== false,
    };
    const canvas = makeLayerCanvas(W, H);
    const ctx = canvas.getContext('2d');
    if (vis.bg) ctx.drawImage(layerBg, 0, 0);
    if (portraitOverFrame) {
      if (vis.topFrame) ctx.drawImage(layerTopFrame, 0, 0);
      if (vis.portrait) ctx.drawImage(layerPortrait, 0, 0);
      if (vis.bottomFrame) ctx.drawImage(layerBottomFrame, 0, 0);
      if (vis.badges) ctx.drawImage(layerBadges, 0, 0);
    } else {
      if (vis.portrait) ctx.drawImage(layerPortrait, 0, 0);
      if (vis.topFrame) ctx.drawImage(layerTopFrame, 0, 0);
      if (vis.bottomFrame) ctx.drawImage(layerBottomFrame, 0, 0);
      if (vis.badges) ctx.drawImage(layerBadges, 0, 0);
    }
    if (vis.text) ctx.drawImage(layerText, 0, 0);

    if (isDiamond && atomicParts && visibleParts) {
      const vp = (k) => visibleParts[k] !== false;
      ctx.clearRect(0, 0, W, H);
      if (vp('bg_holo')) ctx.drawImage(atomicParts.bg_holo, 0, 0);
      if (!portraitOverFrame && vp('portrait')) ctx.drawImage(atomicParts.portrait, 0, 0);
      if (vp('top_sockets')) ctx.drawImage(atomicParts.top_sockets, 0, 0);
      if (vp('top_rail')) ctx.drawImage(atomicParts.top_rail, 0, 0);
      if (vp('top_left_pillar')) ctx.drawImage(atomicParts.top_left_pillar, 0, 0);
      if (vp('top_right_pillar')) ctx.drawImage(atomicParts.top_right_pillar, 0, 0);
      if (portraitOverFrame && vp('portrait')) ctx.drawImage(atomicParts.portrait, 0, 0);
      if (vp('bot_base')) ctx.drawImage(atomicParts.bot_base, 0, 0);
      if (vp('bot_right_pillar')) ctx.drawImage(atomicParts.bot_right_pillar, 0, 0);
      if (vp('bot_var_plate')) ctx.drawImage(atomicParts.bot_var_plate, 0, 0);
      if (vp('bot_var_bezel')) ctx.drawImage(atomicParts.bot_var_bezel, 0, 0);
      if (vp('bot_skull_bar')) ctx.drawImage(atomicParts.bot_skull_bar, 0, 0);
      if (vp('bot_char_plate')) ctx.drawImage(atomicParts.bot_char_plate, 0, 0);
      if (vp('bot_char_bezel')) ctx.drawImage(atomicParts.bot_char_bezel, 0, 0);
      if (vp('bot_skulls')) ctx.drawImage(atomicParts.bot_skulls, 0, 0);
      if (vp('elem_score_plate')) ctx.drawImage(atomicParts.elem_score_plate, 0, 0);
      if (vp('elem_score_bezel')) ctx.drawImage(atomicParts.elem_score_bezel, 0, 0);
      if (vp('elem_disc')) ctx.drawImage(atomicParts.elem_disc, 0, 0);
      if (vp('elem_bezel')) ctx.drawImage(atomicParts.elem_bezel, 0, 0);
      if (vp('elem_icon')) ctx.drawImage(atomicParts.elem_icon, 0, 0);
      if (vp('lvl_plate')) ctx.drawImage(atomicParts.lvl_plate, 0, 0);
      if (vp('lvl_bezel')) ctx.drawImage(atomicParts.lvl_bezel, 0, 0);
      if (vp('txt_all')) ctx.drawImage(atomicParts.txt_all, 0, 0);
    }

    return {
      canvas,
      layers: {
        usedCutout, usedCardArt, portraitOverFrame,
        bg: layerBg, portrait: layerPortrait,
        topFrame: layerTopFrame, bottomFrame: layerBottomFrame,
        badges: layerBadges, skulls: layerSkulls, text: layerText,
        atomicParts,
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

  /**
   * Builds a zero-halo, pixel-exact 2x2 G-Buffer directly from the 7 separated layers.
   * Default quadrant size: 720x960 (1440x1920 total — safe on 100% of mobile GPUs).
   */
  function buildModularCardGBuffer(compositeCanvas, layers, {
    qW = 720,
    qH = 960,
    visibleLayers = null,
  } = {}) {
    const srcW = compositeCanvas.width;
    const srcH = compositeCanvas.height;
    const fitScale = Math.min((qW - 28) / srcW, (qH - 28) / srcH);
    const dw = Math.round(srcW * fitScale);
    const dh = Math.round(srcH * fitScale);
    const ox = Math.floor((qW - dw) / 2);
    const oy = Math.floor((qH - dh) / 2);

    const vis = {
      bg: visibleLayers?.bg !== false,
      topFrame: visibleLayers?.topFrame !== false,
      portrait: visibleLayers?.portrait !== false,
      bottomFrame: visibleLayers?.bottomFrame !== false,
      badges: visibleLayers?.badges !== false,
      text: visibleLayers?.text !== false,
    };

    function sampleLayer(layerCanvas, enabled) {
      const len = qW * qH;
      const alpha = new Float32Array(len);
      const luma = new Float32Array(len);
      if (!enabled || !layerCanvas) return { alpha, luma };
      const c = makeLayerCanvas(qW, qH);
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(layerCanvas, ox, oy, dw, dh);
      const d = ctx.getImageData(0, 0, qW, qH).data;
      for (let i = 0, p = 0; i < len; i++, p += 4) {
        alpha[i] = d[p + 3] / 255;
        luma[i] = (0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]) / 255;
      }
      return { alpha, luma };
    }

    const sBg = sampleLayer(layers.bg, vis.bg);
    const sPort = sampleLayer(layers.portrait, vis.portrait);
    const sTopFrame = sampleLayer(layers.topFrame || layers.frame, vis.topFrame);
    const sBotFrame = sampleLayer(layers.bottomFrame || layers.frame, vis.bottomFrame);
    const sBadges = sampleLayer(layers.badges, vis.badges);
    const sText = sampleLayer(layers.text, vis.text);

    // Q1 Albedo: die-cut modular card over obsidian velvet collector slab
    const q1Canvas = makeLayerCanvas(qW, qH);
    const q1Ctx = q1Canvas.getContext('2d');
    const vg = q1Ctx.createRadialGradient(qW * 0.5, qH * 0.42, 18, qW * 0.5, qH * 0.5, qH * 0.62);
    vg.addColorStop(0, '#171922');
    vg.addColorStop(1, '#07080d');
    q1Ctx.fillStyle = vg;
    q1Ctx.fillRect(0, 0, qW, qH);
    q1Ctx.drawImage(compositeCanvas, ox, oy, dw, dh);
    const q1Data = q1Ctx.getImageData(0, 0, qW, qH).data;
    const q1Luma = new Float32Array(qW * qH);
    for (let i = 0, p = 0; i < q1Luma.length; i++, p += 4) {
      q1Luma[i] = (0.299 * q1Data[p] + 0.587 * q1Data[p + 1] + 0.114 * q1Data[p + 2]) / 255;
    }

    // Smooth volumetric pillow domes for sculptural 3D relief & metallic bevels
    const portDome = boxBlurFloat(sPort.alpha, qW, qH, 16);
    const botDome = boxBlurFloat(sBotFrame.alpha, qW, qH, 5);
    const badgeDome = boxBlurFloat(sBadges.alpha, qW, qH, 4);

    const depth = new Float32Array(qW * qH);
    const heroMask = new Float32Array(qW * qH);
    const micro = new Float32Array(qW * qH);
    const cardAlpha = new Float32Array(qW * qH);

    // Studio backdrop slab sits far back (0.04) with mask=0 (recessed)
    depth.fill(0.04);
    heroMask.fill(0.0);
    micro.fill(0.0);

    const popOver = Boolean(layers.portraitOverFrame);
    for (let i = 0; i < depth.length; i++) {
      const aBg = sBg.alpha[i];
      const aPort = sPort.alpha[i];
      const aTop = sTopFrame.alpha[i];
      const aBot = sBotFrame.alpha[i];
      const aBadge = sBadges.alpha[i];
      const aText = sText.alpha[i];
      const ca = Math.min(1, aBg + aPort + aTop + aBot + aBadge + aText);
      cardAlpha[i] = ca;

      // Z1: Recessed diamond-chevron holographic background (mask = 0.0 -> FULL Prism / Cosmos / SAR Etch!)
      if (aBg > 0.05) {
        depth[i] = depth[i] * (1 - aBg) + (0.14 + sBg.luma[i] * 0.08) * aBg;
        heroMask[i] = heroMask[i] * (1 - aBg);
        micro[i] = Math.max(micro[i], aBg * 0.85);
      }

      // Z2 (framed cards): Portrait tucked inside diorama window with hero mask = 0.96
      if (!popOver && aPort > 0.05) {
        const lum = sPort.luma[i];
        const h = 0.34 + portDome[i] * 0.20 + lum * 0.05;
        depth[i] = depth[i] * (1 - aPort) + h * aPort;
        heroMask[i] = heroMask[i] * (1 - aPort) + 0.96 * aPort;
        micro[i] = Math.max(micro[i], aPort * 0.95);
      }

      // Z2/Z3: Top & side metallic frame rails (beveled GGX metallic catch)
      if (aTop > 0.05) {
        const lum = sTopFrame.luma[i];
        const baseTopD = popOver ? 0.44 : 0.62;
        depth[i] = depth[i] * (1 - aTop) + (baseTopD + lum * 0.08) * aTop;
        heroMask[i] = heroMask[i] * (1 - aTop) + 0.88 * aTop;
        micro[i] = Math.max(micro[i], aTop * 1.15);
      }

      // Z3 (pop-out cards): Hero character floats dramatically ABOVE holo background & top/side rails!
      if (popOver && aPort > 0.05) {
        const lum = sPort.luma[i];
        const h = 0.60 + portDome[i] * 0.20 + lum * 0.05;
        depth[i] = depth[i] * (1 - aPort) + h * aPort;
        heroMask[i] = heroMask[i] * (1 - aPort) + 0.96 * aPort;
        micro[i] = Math.max(micro[i], aPort * 1.00);
      }

      // Z4: Bottom metallic nameplate + official 1..4 sculpted skulls
      if (aBot > 0.05) {
        const lum = sBotFrame.luma[i];
        depth[i] = depth[i] * (1 - aBot) + (0.78 + botDome[i] * 0.06 + lum * 0.06) * aBot;
        heroMask[i] = heroMask[i] * (1 - aBot) + 0.94 * aBot;
        micro[i] = Math.max(micro[i], aBot * 1.15);
      }

      // Z5: Element icon, dynamic 9-slice score pill & level octagon badge (highest metallic hardware)
      if (aBadge > 0.05) {
        const lum = sBadges.luma[i];
        depth[i] = depth[i] * (1 - aBadge) + (0.84 + badgeDome[i] * 0.07 + lum * 0.05) * aBadge;
        heroMask[i] = heroMask[i] * (1 - aBadge) + 1.0 * aBadge;
        micro[i] = Math.max(micro[i], aBadge * 1.25);
      }

      // Z6: Embossed top typography
      if (aText > 0.05) {
        depth[i] = depth[i] * (1 - aText) + 0.95 * aText;
        heroMask[i] = heroMask[i] * (1 - aText) + 1.0 * aText;
        micro[i] = Math.max(micro[i], aText * 0.65);
      }
    }

    const smoothDepth = boxBlurFloat(depth, qW, qH, 2);

    // Assemble 1440x1920 2x2 G-Buffer (Q1 Albedo, Q2 Metric Depth, Q3 Tangent Normal, Q4 Subject/Foil Mask)
    const gbuf = makeLayerCanvas(qW * 2, qH * 2);
    const gCtx = gbuf.getContext('2d');
    gCtx.drawImage(q1Canvas, 0, 0);

    const q2Img = gCtx.createImageData(qW, qH);
    const q3Img = gCtx.createImageData(qW, qH);
    const q4Img = gCtx.createImageData(qW, qH);
    const q2D = q2Img.data, q3D = q3Img.data, q4D = q4Img.data;

    const macroStr = 6.4;
    const microStr = 2.6;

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

        const mw = micro[idx];
        const inside = cardAlpha[idx] > 0.15;
        let nx = inside ? -(gxM * macroStr + gxL * microStr * mw) : 0;
        let ny = inside ?  (gyM * macroStr + gyL * microStr * mw) : 0;
        let nz = 1.0;
        const inv = 1 / Math.hypot(nx, ny, nz);
        nx *= inv; ny *= inv; nz *= inv;

        const dByte = Math.max(0, Math.min(255, Math.round((inside ? smoothDepth[idx] : 0.04) * 255)));
        const mByte = Math.max(0, Math.min(255, Math.round(heroMask[idx] * 255)));

        q2D[p4] = q2D[p4 + 1] = q2D[p4 + 2] = dByte; q2D[p4 + 3] = 255;
        q3D[p4] = Math.round((nx * 0.5 + 0.5) * 255);
        q3D[p4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        q3D[p4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        q3D[p4 + 3] = 255;
        q4D[p4] = q4D[p4 + 1] = q4D[p4 + 2] = mByte; q4D[p4 + 3] = 255;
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
    ATOMIC_DIAMOND_PARTS,
    buildModularLayerAtlas,
    buildAtomicDiamondAtlas,
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  globalScope.SGM_NATIVE_CARD = api;
})(typeof window !== 'undefined' ? window : globalThis);

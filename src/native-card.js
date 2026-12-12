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
    lang = 'en',
    showEnergy = false,
    scale = 2, // 2x -> 790 x 1008 crisp HiDPI
    assetBase = 'data/art/native-kit/',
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
      elemIconImg, skullImg, gradImg, portraitImg, energyImg,
    ] = await Promise.all([
      loadAssetImage('fragment/GreyBackground.png', assetBase),
      loadAssetImage(`fragment/${tierPrefix}Top.png`, assetBase),
      loadAssetImage(`fragment/${tierPrefix}Bottom.png`, assetBase),
      loadAssetImage(`fragment/${tierPrefix}Element.png`, assetBase),
      loadAssetImage(`fragment/${tierPrefix}Level.png`, assetBase),
      loadAssetImage(`fragment/${ELEMENT_ICON_FILE[element] || ELEMENT_ICON_FILE.light}`, assetBase),
      loadAssetImage('fragment/SkullTier.png', assetBase),
      loadAssetImage(`gradient/${gradFile}`, assetBase),
      loadAssetImage(`${portraitBase}${variant.ch}/${variant.id}.png`, assetBase),
      showEnergy ? loadAssetImage('fragment/EnergyIcon.png', assetBase) : Promise.resolve(null),
    ]);

    const W = Math.round(BASE_W * scale);
    const H = Math.round(BASE_H * scale);

    // Colorize official grayscale fragments using the exact tier/element gradient LUT
    const bgColored = (bgGrey && gradImg) ? colorizeWithGradient(bgGrey, gradImg) : bgGrey;
    const isDiamond = stats.tier === 3;
    const topArt = (isDiamond && topImg && gradImg) ? colorizeWithGradient(topImg, gradImg) : topImg;
    const bottomArt = (isDiamond && bottomImg && gradImg) ? colorizeWithGradient(bottomImg, gradImg) : bottomImg;
    const elemPlateArt = (isDiamond && elemPlateImg && gradImg) ? colorizeWithGradient(elemPlateImg, gradImg) : elemPlateImg;
    const levelPlateArt = (isDiamond && levelPlateImg && gradImg) ? colorizeWithGradient(levelPlateImg, gradImg) : levelPlateImg;
    const skullArt = (skullImg && gradImg) ? colorizeWithGradient(skullImg, gradImg) : skullImg;

    // 7 separated component layers
    const layerBg = makeLayerCanvas(W, H);
    const layerPortrait = makeLayerCanvas(W, H);
    const layerFrame = makeLayerCanvas(W, H);
    const layerBadges = makeLayerCanvas(W, H);
    const layerSkulls = makeLayerCanvas(W, H);
    const layerText = makeLayerCanvas(W, H);

    // 1. Background diamond-chevron layer (x: 50, y: 50, w: 295, h: 315)
    {
      const ctx = layerBg.getContext('2d');
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      if (bgColored) {
        ctx.drawImage(bgColored, 50, 42, 295, 315);
      }
    }

    // 2. Character portrait layer (clipped to inner art window, positioned naturally)
    {
      const ctx = layerPortrait.getContext('2d');
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      if (portraitImg) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(50, 42, 295, 315);
        ctx.clip();
        const pw = portraitImg.naturalWidth || 192;
        const ph = portraitImg.naturalHeight || 300;
        // Scale portrait to fill the 295x315 window cleanly with headroom
        const fitScale = Math.max(295 / pw, 315 / ph) * 1.04;
        const dw = pw * fitScale;
        const dh = ph * fitScale;
        const dx = 50 + (295 - dw) / 2;
        const dy = 42 + (315 - dh) * 0.36;
        ctx.drawImage(portraitImg, dx, dy, dw, dh);
        ctx.restore();
      }
    }

    // 3. Outer Frame layer (Top + Bottom official tier plates)
    {
      const ctx = layerFrame.getContext('2d');
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const topLeft = { bronze: 25, silver: 24, gold: 19, diamond: 23 }[tierName];
      const botLeft = { bronze: 17, silver: 17, gold: 18, diamond: 23 }[tierName];
      if (topArt) ctx.drawImage(topArt, topLeft, 3);
      if (bottomArt) ctx.drawImage(bottomArt, botLeft, BASE_H - 3 - bottomArt.height);
      if (showEnergy && energyImg) {
        for (let i = 0; i < 10; i++) {
          ctx.drawImage(energyImg, 74 + i * 25, BASE_H - 35, 20.5, 26);
        }
      }
    }

    // 4. Badges layer (9-slice expandable score pill + Element Icon + Level Octagon)
    {
      const ctx = layerBadges.getContext('2d');
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      if (elemPlateArt) {
        const scoreLeftX = tierName === 'gold' ? 18 : (tierName === 'diamond' ? 24 : 25);
        const scoreTopY = tierName === 'diamond' ? 2 : 3;
        const splitX = tierName === 'gold' ? 87 : 80;
        const stretchW = 70;
        const pw = elemPlateArt.width;
        const ph = elemPlateArt.height;
        // Left cap
        ctx.drawImage(elemPlateArt, 0, 0, splitX, ph, scoreLeftX, scoreTopY, splitX, ph);
        // Stretched 1px middle slice
        ctx.drawImage(elemPlateArt, splitX, 0, 1, ph, scoreLeftX + splitX, scoreTopY, stretchW, ph);
        // Right cap
        const rightSrcW = pw - (splitX + 1);
        ctx.drawImage(elemPlateArt, splitX + 1, 0, rightSrcW, ph, scoreLeftX + splitX + stretchW, scoreTopY, rightSrcW, ph);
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

    // 5. Skulls layer (1..4 official skulls centered cleanly above nameplate)
    {
      const ctx = layerSkulls.getContext('2d');
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      if (skullArt) {
        const count = TIER_SKULL_COUNT[stats.tier];
        const skW = 34;
        const skH = 36;
        const gap = 2;
        const totalW = count * skW + (count - 1) * gap;
        const startX = BASE_W / 2 - totalW / 2;
        const skY = 326;
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 2;
        for (let i = 0; i < count; i++) {
          ctx.drawImage(skullArt, startX + i * (skW + gap), skY, skW, skH);
        }
        ctx.restore();
      }
    }

    // 6. Typography layer (Score, Level, Variant Name, Character Name)
    {
      const ctx = layerText.getContext('2d');
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const isZh = lang === 'zh';
      const displayFont = isZh
        ? '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", "Washington", sans-serif'
        : '"Washington", "Roboto Condensed", Impact, system-ui, sans-serif';

      function drawCardText(str, x, y, size, align, maxW) {
        ctx.save();
        ctx.font = `800 ${size}px ${displayFont}`;
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = 'rgba(0,0,0,0.95)';
        ctx.shadowOffsetX = Math.max(1.5, size * 0.065);
        ctx.shadowOffsetY = Math.max(1.5, size * 0.065);
        ctx.shadowBlur = 0;
        ctx.fillText(str, x, y, maxW);
        ctx.restore();
      }

      const scoreText = compactScore ? stats.fsCompact : stats.fsExact;
      drawCardText(scoreText, 108, 41, 30, 'left', 120);
      drawCardText(String(stats.level), 327, 36, 30, 'center', 54);

      const vName = isZh ? (variant.cn || variant.en) : (variant.en || variant.cn || '').toUpperCase();
      const cName = isZh ? (variant.chCN || '') : (CHAR_EN_NAMES[variant.ch] || variant.chCN || '');
      drawCardText(vName, BASE_W / 2, BASE_H - 118, isZh ? 42 : 48, 'center', 322);
      drawCardText(cName, BASE_W / 2, BASE_H - 72, isZh ? 25 : 29, 'center', 278);
    }

    // Composite final 2D Albedo
    const canvas = makeLayerCanvas(W, H);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(layerBg, 0, 0);
    ctx.drawImage(layerPortrait, 0, 0);
    ctx.drawImage(layerFrame, 0, 0);
    ctx.drawImage(layerBadges, 0, 0);
    ctx.drawImage(layerSkulls, 0, 0);
    ctx.drawImage(layerText, 0, 0);

    return {
      canvas,
      layers: { bg: layerBg, portrait: layerPortrait, frame: layerFrame, badges: layerBadges, skulls: layerSkulls, text: layerText },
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
  function buildModularCardGBuffer(compositeCanvas, layers, { qW = 720, qH = 960 } = {}) {
    const srcW = compositeCanvas.width;
    const srcH = compositeCanvas.height;
    const fitScale = Math.min((qW - 28) / srcW, (qH - 28) / srcH);
    const dw = Math.round(srcW * fitScale);
    const dh = Math.round(srcH * fitScale);
    const ox = Math.floor((qW - dw) / 2);
    const oy = Math.floor((qH - dh) / 2);

    function sampleLayer(layerCanvas) {
      const c = makeLayerCanvas(qW, qH);
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(layerCanvas, ox, oy, dw, dh);
      const d = ctx.getImageData(0, 0, qW, qH).data;
      const alpha = new Float32Array(qW * qH);
      const luma = new Float32Array(qW * qH);
      for (let i = 0, p = 0; i < alpha.length; i++, p += 4) {
        alpha[i] = d[p + 3] / 255;
        luma[i] = (0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]) / 255;
      }
      return { alpha, luma, data: d, canvas: c };
    }

    const sBg = sampleLayer(layers.bg);
    const sPort = sampleLayer(layers.portrait);
    const sFrame = sampleLayer(layers.frame);
    const sBadges = sampleLayer(layers.badges);
    const sSkulls = sampleLayer(layers.skulls);
    const sText = sampleLayer(layers.text);

    // Q1 Albedo: die-cut modular card over obsidian velvet studio backdrop
    const q1Canvas = makeLayerCanvas(qW, qH);
    const q1Ctx = q1Canvas.getContext('2d');
    const vg = q1Ctx.createRadialGradient(qW * 0.5, qH * 0.44, 20, qW * 0.5, qH * 0.5, qH * 0.6);
    vg.addColorStop(0, '#1e2436');
    vg.addColorStop(1, '#080b13');
    q1Ctx.fillStyle = vg;
    q1Ctx.fillRect(0, 0, qW, qH);
    q1Ctx.drawImage(compositeCanvas, ox, oy, dw, dh);
    const q1Data = q1Ctx.getImageData(0, 0, qW, qH).data;
    const q1Luma = new Float32Array(qW * qH);
    for (let i = 0, p = 0; i < q1Luma.length; i++, p += 4) {
      q1Luma[i] = (0.299 * q1Data[p] + 0.587 * q1Data[p + 1] + 0.114 * q1Data[p + 2]) / 255;
    }

    // Smooth volumetric pillow domes for portrait & skulls
    const portDome = boxBlurFloat(sPort.alpha, qW, qH, 14);
    const skullDome = boxBlurFloat(sSkulls.alpha, qW, qH, 5);
    const badgeDome = boxBlurFloat(sBadges.alpha, qW, qH, 4);

    const depth = new Float32Array(qW * qH);
    const foil = new Float32Array(qW * qH);
    const micro = new Float32Array(qW * qH);
    const cardAlpha = new Float32Array(qW * qH);

    depth.fill(0.08);
    foil.fill(0.0);
    micro.fill(0.0);

    for (let i = 0; i < depth.length; i++) {
      const aBg = sBg.alpha[i];
      const aPort = sPort.alpha[i];
      const aFrame = sFrame.alpha[i];
      const aBadge = sBadges.alpha[i];
      const aSkull = sSkulls.alpha[i];
      const aText = sText.alpha[i];
      const ca = Math.min(1, aBg + aPort + aFrame + aBadge + aSkull + aText);
      cardAlpha[i] = ca;

      if (aBg > 0.05) {
        depth[i] = depth[i] * (1 - aBg) + (0.24 + sBg.luma[i] * 0.08) * aBg;
        foil[i] = foil[i] * (1 - aBg) + (0.44 + sBg.luma[i] * 0.28) * aBg;
        micro[i] = Math.max(micro[i], aBg * 0.55);
      }
      if (aPort > 0.05) {
        const lum = sPort.luma[i];
        const h = 0.54 + portDome[i] * 0.24 + lum * 0.06;
        depth[i] = depth[i] * (1 - aPort) + h * aPort;
        // Soft specular on bright highlights, matte on dark ink / skin
        const pFoil = lum > 0.68 ? (0.34 + (lum - 0.68) * 0.75) : (0.14 + lum * 0.16);
        foil[i] = foil[i] * (1 - aPort) + pFoil * aPort;
        micro[i] = Math.max(micro[i], aPort * 1.05);
      }
      if (aFrame > 0.05) {
        const lum = sFrame.luma[i];
        depth[i] = depth[i] * (1 - aFrame) + (0.74 + lum * 0.10) * aFrame;
        foil[i] = foil[i] * (1 - aFrame) + (0.86 + lum * 0.14) * aFrame;
        micro[i] = Math.max(micro[i], aFrame * 0.95);
      }
      if (aBadge > 0.05) {
        const lum = sBadges.luma[i];
        depth[i] = depth[i] * (1 - aBadge) + (0.80 + badgeDome[i] * 0.10 + lum * 0.04) * aBadge;
        foil[i] = foil[i] * (1 - aBadge) + (0.90 + lum * 0.10) * aBadge;
        micro[i] = Math.max(micro[i], aBadge * 1.10);
      }
      if (aSkull > 0.05) {
        const lum = sSkulls.luma[i];
        const eyeRecess = lum < 0.22 ? 0.12 : 0.0;
        depth[i] = depth[i] * (1 - aSkull) + (0.84 + skullDome[i] * 0.14 - eyeRecess) * aSkull;
        foil[i] = foil[i] * (1 - aSkull) + (lum < 0.22 ? 0.08 : 0.88) * aSkull;
        micro[i] = Math.max(micro[i], aSkull * 1.25);
      }
      if (aText > 0.05) {
        depth[i] = depth[i] * (1 - aText) + 0.90 * aText;
        // Keep typography razor-sharp and readable (satin luster, not blinding foil)
        foil[i] = foil[i] * (1 - aText) + 0.24 * aText;
        micro[i] = Math.max(micro[i], aText * 0.55);
      }
    }

    const smoothDepth = boxBlurFloat(depth, qW, qH, 2);

    // Assemble 1440x1920 2x2 G-Buffer
    const gbuf = makeLayerCanvas(qW * 2, qH * 2);
    const gCtx = gbuf.getContext('2d');
    gCtx.drawImage(q1Canvas, 0, 0);

    const q2Img = gCtx.createImageData(qW, qH);
    const q3Img = gCtx.createImageData(qW, qH);
    const q4Img = gCtx.createImageData(qW, qH);
    const q2D = q2Img.data, q3D = q3Img.data, q4D = q4Img.data;

    const macroStr = 5.8;
    const microStr = 2.3;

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
        const inside = cardAlpha[idx] > 0.2;
        let nx = inside ? -(gxM * macroStr + gxL * microStr * mw) : 0;
        let ny = inside ?  (gyM * macroStr + gyL * microStr * mw) : 0;
        let nz = 1.0;
        const inv = 1 / Math.hypot(nx, ny, nz);
        nx *= inv; ny *= inv; nz *= inv;

        const dByte = Math.max(0, Math.min(255, Math.round((inside ? smoothDepth[idx] : 0.08) * 255)));
        const fByte = Math.max(0, Math.min(255, Math.round(foil[idx] * 255)));

        q2D[p4] = q2D[p4 + 1] = q2D[p4 + 2] = dByte; q2D[p4 + 3] = 255;
        q3D[p4] = Math.round((nx * 0.5 + 0.5) * 255);
        q3D[p4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        q3D[p4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        q3D[p4 + 3] = 255;
        q4D[p4] = q4D[p4 + 1] = q4D[p4 + 2] = fByte; q4D[p4 + 3] = 255;
      }
    }

    gCtx.putImageData(q2Img, qW, 0);
    gCtx.putImageData(q3Img, 0, qH);
    gCtx.putImageData(q4Img, qW, qH);

    // Clay plaster relief variant
    const clayCanvas = makeLayerCanvas(qW * 2, qH * 2);
    const cCtx = clayCanvas.getContext('2d');
    const clayQ1 = cCtx.createImageData(qW, qH);
    for (let i = 0, p = 0; i < cardAlpha.length; i++, p += 4) {
      const a = cardAlpha[i];
      clayQ1.data[p]     = Math.round(14 * (1 - a) + 224 * a);
      clayQ1.data[p + 1] = Math.round(18 * (1 - a) + 228 * a);
      clayQ1.data[p + 2] = Math.round(28 * (1 - a) + 236 * a);
      clayQ1.data[p + 3] = 255;
    }
    cCtx.putImageData(clayQ1, 0, 0);
    cCtx.drawImage(gbuf, qW, 0, qW, qH, qW, 0, qW, qH);
    cCtx.drawImage(gbuf, 0, qH, qW, qH, 0, qH, qW, qH);
    cCtx.fillStyle = '#222222';
    cCtx.fillRect(qW, qH, qW, qH);

    return { gbufCanvas: gbuf, clayCanvas, albedoCanvas: q1Canvas };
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
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  globalScope.SGM_NATIVE_CARD = api;
})(typeof window !== 'undefined' ? window : globalThis);

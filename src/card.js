/* 斗士详情页风格的配装卡（对齐内环、嘉宾放大、招式名下置、阴影与胶片质感）。 */
(function () {
  const CARD_W = 1277;
  const CARD_H = 1368;
  const PANEL_BOTTOM = 628;
  const SLOT_FRAME_SIZE = 172;
  const BB_FRAME_SIZE = 194;
  const SLOT_ICON_SIZE = 116;
  const GUEST_ICON_SIZE = 172;
  const PORTRAIT_ZOOM = 1.12;
  const FONT = '"Noto Sans SC","Noto Sans CJK SC","PingFang SC","Microsoft YaHei","Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui,sans-serif';
  const DEFAULT_WATERMARK_EN = 'SGM Build Optimizer · zxylr.github.io';
  const DEFAULT_WATERMARK_ZH = 'SGM 招式配点优化器 · zxylr.github.io';
  const MAX_WATERMARK_CHARS = 28;
  const EXPORT_PRESETS = {
    preview: {
      key: 'preview',
      scale: 0.45,         // 575×616：弹窗内秒级缩略预览
      caShift: 0,
      grainContrast: 1.08,
      grainSoftLight: 0.12,
      grainOverlay: 0,
      vignette: 0.22,
    },
    sd: {
      key: 'sd',
      scale: 1.25,         // 1596×1710：适合分享的高画质 JPG
      caShift: 0,
      grainSoftLight: 0,
      grainOverlay: 0,
      vignette: 0.20,
    },
    hd: {
      key: 'hd',
      scale: 1.5,          // 1916×2052：高清锐利，PNG 体积稳定控制在 3~5MB 内
      caShift: 0.00058,    // 温和径向色相差
      grainContrast: 1.12, // 轻柔胶片颗粒，显著降低 PNG 体积与噪点
      grainSoftLight: 0.14,
      grainOverlay: 0.03,
      vignette: 0.22,
    },
    uhd: {
      key: 'uhd',
      scale: 2,            // 2554×2736：极致清晰，保留更鲜明银盐胶片质感
      caShift: 0.00088,    // 鲜明但干净的径向色相差
      grainContrast: 1.28, // 比旧版更细腻的银盐颗粒，仍保持强烈胶片质感
      grainSoftLight: 0.28,
      grainOverlay: 0.06,
      vignette: 0.26,
    },
  };
  const grainTileCache = new Map();
  const portraitCrispCache = new WeakMap();
  const caScratchCache = { canvas: null };
  const CARD_BASE = 'data/art/card/';
  const PORTRAIT_BASE = 'data/art/portraits/';
  const ICON_BASE = 'data/icons/';
  const COLORS = {
    ink: '#eff2fa', soft: '#c1cddd', quiet: '#8fa2bb', accent: '#7df268', gold: '#d6b47c',
    divider: 'rgba(127,159,198,0.22)', warning: '#ffc690',
  };
  const ELEMENT_THEMES = {
    water: {
      key: 'water', icon: 'data/art/official/ElementalIconWater.png',
      frameFilter: 'hue-rotate(-76deg) saturate(1.38) brightness(1.08)',
      nameGrad: ['#e6f6ff', '#54bfff'],
      well: ['#16395a', '#0c1b2e'],
      glow: 'rgba(56,189,248,0.48)',
      rim: ['rgba(56,189,248,0.28)', 'rgba(96,165,250,0.11)'],
      keyLight: ['rgba(165,228,255,0.22)', 'rgba(96,186,245,0.09)'],
      sheen: ['rgba(215,244,255,0.18)', 'rgba(125,211,252,0.13)'],
      border: '#54bfff',
    },
    wind: {
      key: 'wind', icon: 'data/art/official/ElementalIconWind.png',
      frameFilter: 'hue-rotate(-146deg) saturate(1.34) brightness(1.06)',
      nameGrad: ['#e3fce9', '#4ade80'],
      well: ['#153d2c', '#0b1f17'],
      glow: 'rgba(74,222,128,0.46)',
      rim: ['rgba(74,222,128,0.26)', 'rgba(52,211,153,0.10)'],
      keyLight: ['rgba(187,247,208,0.20)', 'rgba(110,231,183,0.08)'],
      sheen: ['rgba(220,252,231,0.17)', 'rgba(134,239,172,0.12)'],
      border: '#4ade80',
    },
    fire: {
      key: 'fire', icon: 'data/art/official/ElementalIconFire.png',
      frameFilter: 'hue-rotate(84deg) saturate(1.48) brightness(1.05)',
      nameGrad: ['#ffe8dc', '#fb7185'],
      well: ['#4d1d22', '#220e12'],
      glow: 'rgba(248,113,113,0.48)',
      rim: ['rgba(248,113,113,0.28)', 'rgba(251,146,60,0.11)'],
      keyLight: ['rgba(254,215,170,0.22)', 'rgba(248,113,113,0.09)'],
      sheen: ['rgba(255,237,213,0.18)', 'rgba(253,164,175,0.12)'],
      border: '#f87171',
    },
    light: {
      key: 'light', icon: 'data/art/official/ElementalIconLight.png',
      frameFilter: 'hue-rotate(132deg) saturate(1.55) brightness(1.22)',
      nameGrad: ['#fefce8', '#facc15'],
      well: ['#4a3d14', '#211b0b'],
      glow: 'rgba(250,204,21,0.48)',
      rim: ['rgba(253,224,71,0.28)', 'rgba(250,204,21,0.11)'],
      keyLight: ['rgba(254,249,195,0.24)', 'rgba(250,204,21,0.10)'],
      sheen: ['rgba(254,249,195,0.19)', 'rgba(253,224,71,0.13)'],
      border: '#facc15',
    },
    dark: {
      key: 'dark', icon: 'data/art/official/ElementalIconDark.png',
      frameFilter: 'none',
      nameGrad: ['#f3ddfa', '#ba87de'],
      well: ['#36274e', '#121a2b'],
      glow: 'rgba(176,128,242,0.46)',
      rim: ['rgba(184,142,250,0.26)', 'rgba(130,156,232,0.10)'],
      keyLight: ['rgba(246,216,156,0.20)', 'rgba(225,186,120,0.085)'],
      sheen: ['rgba(255,244,224,0.17)', 'rgba(180,210,255,0.12)'],
      border: '#ba87de',
    },
    neutral: {
      key: 'neutral', icon: 'data/art/official/ElementalIconNeutral.png',
      frameFilter: 'saturate(0.06) brightness(1.18) contrast(1.06)',
      nameGrad: ['#f8fafc', '#cbd5e1'],
      well: ['#333b48', '#151922'],
      glow: 'rgba(226,232,240,0.44)',
      rim: ['rgba(226,232,240,0.24)', 'rgba(186,230,253,0.10)'],
      keyLight: ['rgba(241,245,249,0.20)', 'rgba(203,213,225,0.09)'],
      sheen: ['rgba(255,220,240,0.16)', 'rgba(186,240,255,0.15)'],
      border: '#cbd5e1',
      rainbow: true,
    },
  };
  const ELEMENT_ALIAS = {
    water: 'water', 水: 'water', w: 'water',
    wind: 'wind', air: 'wind', 风: 'wind', a: 'wind',
    fire: 'fire', 火: 'fire', f: 'fire',
    light: 'light', 光: 'light', l: 'light',
    dark: 'dark', 暗: 'dark', d: 'dark',
    neutral: 'neutral', 无: 'neutral', n: 'neutral',
  };
  function resolveTheme(variant) {
    const raw = String(variant?.element ?? variant?.elem ?? 'dark').trim().toLowerCase();
    return ELEMENT_THEMES[ELEMENT_ALIAS[raw]] || ELEMENT_THEMES.dark;
  }
  const PORTRAIT_FALLBACK = {
    an: 'Annie', bb: 'BigBand', bd: 'BlackDahlia', be: 'Beowulf', ce: 'Cerebella',
    do: 'Double', el: 'Eliza', fi: 'Filia', fu: 'Fukua', ma: 'Marie',
    mf: 'MsFortune', pa: 'Parasoul', pe: 'Peacock', pw: 'Painwheel',
    rf: 'Robofortune', sq: 'Squigly', um: 'Umbrella', va: 'Valentine',
  };
  const PORTRAIT_MISSING = new Set(['ma/wCrimes', 'pw/rCord']);
  // 精确测量的透明内径（用于将背景底环与框体内边缘像素级对齐）
  const PORTRAIT_HOLE = { w: 640, h: 640, cx: 314, cy: 319, r: 252 };
  // 原素材上的对齐线坐标。嘉宾图标没有统一的内环。
  const SPRITE_RING = {
    portrait: { w: 192, h: 300, cx: 96.5, cy: 203.75, r: 62.75 },
    BB:       { w: 140, h: 140, cx: 47.5, cy: 92.5,   size: 85 },
    SM:       { w: 140, h: 134, cx: 56.0, cy: 72.0,   size: 102 },
  };
  const FRAMES = {
    BB1: { key: 'BB1', w: 252, h: 205, open: [56, 32, 140, 138] },
    BB2: { key: 'BB2', w: 256, h: 256, open: [57, 57, 142, 140] },
    BB3: { key: 'BB3', w: 256, h: 251, open: [57, 57, 142, 140] },
    SM: { key: 'SM', w: 256, h: 256, open: [46, 46, 164, 164] },
    Assist: { key: 'Assist', w: 223, h: 238, open: [22, 24, 178, 189] },
  };
  const KIT_FILES = {
    BB1: 'BB1.webp', BB2: 'BB2.webp', BB3: 'BB3.webp', SM: 'SM.webp',
    Assist: 'Assist.webp', Power: 'Power.webp', Health: 'Health.webp', portraitFrame: 'PortraitFrame.webp',
  };
  const imageCache = new Map();
  const loadedImages = new Map();
  const iconBoundsCache = new WeakMap();
  const isEN = () => window.SGM_I18N?.lang === 'en';
  const tr = (zh, en) => isEN() ? en : zh;
  const fmt = new Intl.NumberFormat(isEN() ? 'en-US' : 'zh-CN', { maximumFractionDigits: 1 });
  const percent = value => value == null ? '—' : `${fmt.format(value)}%`;
  const signedPercent = value => {
    if (value == null) return '—';
    const n = Number(value);
    const body = `${fmt.format(Math.abs(n))}%`;
    if (n < 0) return `-${body}`;
    return `+${body}`;
  };
  const CARD_STAT_EN = {
    '攻击': 'Attack', '生命': 'HP', '血量': 'HP', '穿透': 'Piercing', '防御': 'Defense',
    '准度': 'Accuracy', '抗性': 'Resistance', '元素增益值': 'Element Bonus', '元素减益值': 'Element Penalty',
    '元素增效值': 'Element Bonus', '元素减效值': 'Element Penalty',
    '换人冷却时间': 'Tag Cooldown', '换人冷却': 'Tag Cooldown', '特别招式冷却时间': 'Special Cooldown',
    '格挡效率+': 'Block Proficiency', '充条率': 'Meter Gain', '暴击率': 'Crit Rate',
    '暴击抗性': 'Crit Resistance', '暴击伤害': 'Crit Damage', '生命%': 'HP%',
    '攻击%': 'ATK%', 'Debuff 抗性': 'Debuff Resistance', '暴伤': 'Crit Damage',
  };
  const HUD_EN = {
    '攻击': { full: 'Attack', short: 'ATK' },
    '生命': { full: 'Health', short: 'HP' },
    '血量': { full: 'Health', short: 'HP' },
    '穿透': { full: 'Piercing', short: 'Pierce' },
    '暴击伤害': { full: 'Crit Damage', short: 'Crit DMG' },
    '暴击率': { full: 'Crit Rate', short: 'Crit Rate' },
    '防御': { full: 'Defense', short: 'Defense' },
    '暴击抗性': { full: 'Crit Resistance', short: 'Crit Res' },
    '抗性': { full: 'Resistance', short: 'Resistance' },
    '准度': { full: 'Accuracy', short: 'Accuracy' },
    '元素增益值': { full: 'Element Bonus', short: 'Elem Bonus' },
    '元素增效值': { full: 'Element Bonus', short: 'Elem Bonus' },
    '特别招式冷却时间': { full: 'Special Cooldown', short: 'Sp. CD' },
    '充条率': { full: 'Meter Gain', short: 'Meter' },
    '换人冷却时间': { full: 'Tag Cooldown', short: 'Tag CD' },
    '格挡效率+': { full: 'Block Proficiency', short: 'Block Prof.' },
  };
  const ALLOC_EN = {
    '生命%': 'HP%', '生命': 'HP', 'Debuff 抗性': 'Debuff Res', '暴击抗性': 'Crit Res',
    '暴伤': 'Crit DMG', '攻击%': 'ATK%', '元素增益值': 'Elem Bonus', '特别招式冷却时间': 'Sp. CD', '换人冷却': 'Tag CD',
  };
  const statLabel = label => isEN() ? (CARD_STAT_EN[label] || label) : label;
  const hudMeta = label => {
    const base = HUD_META[label] || { full: label, short: label, color: '#60a5fa' };
    const en = HUD_EN[label];
    return isEN() && en ? { ...base, ...en } : base;
  };
  function fitTextSize(ctx, value, size, maxWidth, weight = 650, minSize = 28) {
    ctx.save();
    let next = size;
    while (next > minSize) {
      ctx.font = `${weight} ${next}px ${FONT}`;
      if (ctx.measureText(value).width <= maxWidth) break;
      next -= 1;
    }
    ctx.restore();
    return next;
  }
  const DEFAULT_STAT_BASE = {
    '元素增益值': 20, '元素增效值': 20,
    '元素减益值': -20, '元素减效值': -20,
    '防御': 15, '暴击率': 20, '暴击伤害': 35,
  };
  function statBaseOf(label, meta) {
    if (meta) {
      if (label === '防御' && meta.defBase != null) return meta.defBase;
      if (label === '暴击率' && meta.crBase != null) return meta.crBase;
      if (label === '暴击伤害' && meta.cdBase != null) return meta.cdBase;
      if (label === '特别招式冷却时间' && meta.spBase != null) return meta.spBase;
      if ((label === '换人冷却时间' || label === '换人冷却') && meta.tagBase != null) return meta.tagBase;
    }
    return DEFAULT_STAT_BASE[label] ?? 0;
  }
  function statChanged(stat, meta) {
    if (typeof stat.changed === 'boolean') return stat.changed;
    if (stat.value == null) return false;
    const base = stat.base ?? statBaseOf(stat.label, meta);
    return Math.abs(stat.value - base) > 1e-6;
  }
  const GUEST_ELEMENT = { a: '风', d: '暗', f: '火', l: '光', n: '无', w: '水' };
  const GUEST_BACKDROP = {
    w: { core: '#9be8ff', mid: '#2ea8f5', outer: '#135596' }, // 水 · 亮冰蓝
    a: { core: '#a8ffbf', mid: '#2ed46b', outer: '#136b38' }, // 风 · 亮翠绿
    f: { core: '#ffb09e', mid: '#f24949', outer: '#8a1a22' }, // 火 · 亮炽红
    l: { core: '#fff7b2', mid: '#f5be26', outer: '#8f600b' }, // 光 · 亮明金
    d: { core: '#e3b2ff', mid: '#974dff', outer: '#481a82' }, // 暗 · 亮紫晶
    n: { core: '#f4f7fb', mid: '#a8b7cc', outer: '#4a596e' }, // 无 · 亮银白
  };
  // 精确贴合 Assist.webp (223×238) 内六边形透明孔洞，微扩 ~1.5px 藏入不透明金属框内沿，零漏边零黑角
  const ASSIST_HEX = [
    [0.4978, 0.098],
    [0.9000, 0.264],
    [0.9000, 0.732],
    [0.4978, 0.898],
    [0.0960, 0.732],
    [0.0960, 0.264],
  ];
  function guestElementCode(move) {
    const m = typeof move?.id === 'string' ? move.id.match(/_([adflnw])\d*$/i) : null;
    return m ? m[1].toLowerCase() : null;
  }
  function guestLabel(move, fallback) {
    if (!move) return fallback;
    const raw = isEN() ? (move.en || move.cn || fallback) : (move.cn || move.en || fallback);
    const parts = raw.split(/\s*·\s*/);
    const title = parts.length > 1 ? parts[parts.length - 1] : raw;
    const m = typeof move.id === 'string' ? move.id.match(/_([adflnw])\d*$/i) : null;
    const elem = m ? (isEN() ? (window.SGM_I18N?.elementName(m[1].toLowerCase()) || '') : GUEST_ELEMENT[m[1].toLowerCase()]) : '';
    return elem ? `${elem} · ${title}` : title;
  }

  function loadImage(src, timeout = 7000) {
    if (imageCache.has(src)) return imageCache.get(src);
    const promise = new Promise(resolve => {
      const image = new Image();
      const inlined = window.__INLINE_ASSETS?.[src];
      const url = inlined
        ? { href: inlined, origin: location.origin, protocol: 'data:' }
        : new URL(src, location.href);
      if (url.origin !== location.origin && /^https?:$/.test(url.protocol)) image.crossOrigin = 'anonymous';
      const timer = setTimeout(() => finish(null), timeout);
      function finish(result) {
        clearTimeout(timer);
        image.onload = image.onerror = null;
        resolve(result);
      }
      image.onload = () => { loadedImages.set(src, image); finish(image); };
      image.onerror = () => finish(null);
      image.src = url.href;
    });
    imageCache.set(src, promise);
    promise.then(image => { if (!image) imageCache.delete(src); });
    return promise;
  }

  async function loadIconWithFallback(primarySrc, fallbackSrc) {
    if (!primarySrc) return null;
    const primary = await loadImage(primarySrc);
    if (primary || !fallbackSrc || fallbackSrc === primarySrc) return primary;
    return loadImage(fallbackSrc);
  }

  async function loadPortrait(variant) {
    const own = PORTRAIT_MISSING.has(`${variant.ch}/${variant.id}`)
      ? null : await loadImage(`${PORTRAIT_BASE}${variant.ch}/${variant.id}.png`);
    if (own) return { image: own, emblem: false };
    const fallback = PORTRAIT_FALLBACK[variant.ch];
    return { image: fallback ? await loadImage(`data/art/official/${fallback}_MasteryIcon.png`) : null, emblem: true };
  }

  function text(ctx, value, x, y, size, color, {
    align = 'left', weight = 650, maxWidth, shadow = false, strokeColor, strokeWidth = 4,
  } = {}) {
    ctx.save();
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    if (shadow) {
      ctx.shadowColor = 'rgba(3,9,20,.88)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
    }
    if (strokeColor) {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokeWidth;
      ctx.lineJoin = 'round';
      if (maxWidth) ctx.strokeText(value, x, y, maxWidth);
      else ctx.strokeText(value, x, y);
    }
    if (maxWidth) ctx.fillText(value, x, y, maxWidth);
    else ctx.fillText(value, x, y);
    ctx.restore();
  }

  function line(ctx, x1, y1, x2, y2, color, width = 1) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.restore();
  }

  function tile(ctx, x, y, width, height, radius, fill, edge, elevated = false) {
    ctx.save();
    if (elevated) {
      ctx.shadowColor = 'rgba(2,7,18,.58)';
      ctx.shadowBlur = 20;
      ctx.shadowOffsetY = 8;
    }
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    if (edge) {
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    if (elevated) {
      // 顶部微妙高光边，增强 UI 立体层次
      ctx.beginPath();
      ctx.moveTo(x + radius, y + 1);
      ctx.lineTo(x + width - radius, y + 1);
      ctx.strokeStyle = 'rgba(255,255,255,.08)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  }

  const cleanFrameCache = new WeakMap();
  function cleanFrameSprite(img) {
    if (!img || !img.naturalWidth) return img;
    if (cleanFrameCache.has(img)) return cleanFrameCache.get(img);
    try {
      const w = img.naturalWidth, h = img.naturalHeight;
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      const data = g.getImageData(0, 0, w, h);
      const p = data.data;
      // 清除抠图残留的低透明度暗噪点（alpha 1..95），重映射边缘平滑抗锯齿
      for (let i = 3; i < p.length; i += 4) {
        const a = p[i];
        if (a < 95) p[i] = 0;
        else if (a < 225) p[i] = Math.min(255, Math.round((a - 95) * (255 / 130)));
      }
      g.putImageData(data, 0, 0);
      cleanFrameCache.set(img, c);
      return c;
    } catch {
      return img;
    }
  }

  function upscaleCrispPortrait(img, outW, outH) {
    const w = Math.max(1, Math.round(outW));
    const h = Math.max(1, Math.round(outH));
    const cacheKey = `${w}x${h}`;
    let bySize = portraitCrispCache.get(img);
    if (bySize?.has(cacheKey)) return bySize.get(cacheKey);
    try {
      // 两阶段高质量放大，减少单次高倍放大带来的糊边
      const midW = (img.naturalWidth + w + 1) >> 1;
      const midH = (img.naturalHeight + h + 1) >> 1;
      const mid = document.createElement('canvas');
      mid.width = midW; mid.height = midH;
      const mctx = mid.getContext('2d');
      mctx.imageSmoothingEnabled = true;
      mctx.imageSmoothingQuality = 'high';
      mctx.drawImage(img, 0, 0, midW, midH);

      const dst = document.createElement('canvas');
      dst.width = w; dst.height = h;
      const dctx = dst.getContext('2d', { willReadFrequently: true });
      dctx.imageSmoothingEnabled = true;
      dctx.imageSmoothingQuality = 'high';
      dctx.drawImage(mid, 0, 0, w, h);

      // 针对二次元赛璐璐描边的 Unsharp Mask 锐化 + 边缘 Alpha 收紧（展开内循环提速）
      const srcImg = dctx.getImageData(0, 0, w, h);
      const outImg = dctx.createImageData(w, h);
      const s = srcImg.data, o = outImg.data;
      const k = 1.15 / 6;
      const wMinus1 = w - 1, hMinus1 = h - 1;
      for (let y = 0; y < h; y++) {
        const row = y * w;
        const upRow = (y > 0 ? y - 1 : 0) * w;
        const dnRow = (y < hMinus1 ? y + 1 : hMinus1) * w;
        for (let x = 0; x < w; x++) {
          const idx = (row + x) << 2;
          const a = s[idx + 3];
          if (a < 24) { o[idx + 3] = 0; continue; }
          const up = (upRow + x) << 2;
          const dn = (dnRow + x) << 2;
          const lt = (row + (x > 0 ? x - 1 : 0)) << 2;
          const rt = (row + (x < wMinus1 ? x + 1 : wMinus1)) << 2;

          const s0 = s[idx], s1 = s[idx + 1], s2 = s[idx + 2];
          let v0 = s0 + (s0 * 4 - s[up] - s[dn] - s[lt] - s[rt]) * k;
          let v1 = s1 + (s1 * 4 - s[up + 1] - s[dn + 1] - s[lt + 1] - s[rt + 1]) * k;
          let v2 = s2 + (s2 * 4 - s[up + 2] - s[dn + 2] - s[lt + 2] - s[rt + 2]) * k;
          o[idx] = v0 <= 0 ? 0 : v0 >= 255 ? 255 : (v0 + 0.5) | 0;
          o[idx + 1] = v1 <= 0 ? 0 : v1 >= 255 ? 255 : (v1 + 0.5) | 0;
          o[idx + 2] = v2 <= 0 ? 0 : v2 >= 255 ? 255 : (v2 + 0.5) | 0;
          o[idx + 3] = a >= 230 ? 255 : ((a - 24) * 1.24 + 0.5) | 0;
        }
      }
      dctx.putImageData(outImg, 0, 0);
      if (!bySize) { bySize = new Map(); portraitCrispCache.set(img, bySize); }
      bySize.set(cacheKey, dst);
      return dst;
    } catch {
      return img;
    }
  }

  function iconBounds(icon) {
    if (iconBoundsCache.has(icon)) return iconBoundsCache.get(icon);

    const { naturalWidth: width, naturalHeight: height } = icon;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.drawImage(icon, 0, 0);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    let left = width, top = height, right = -1, bottom = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (pixels[4 * (y * width + x) + 3] < 16) continue;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
    const bounds = right < 0 ? null : { left, top, w: right - left + 1, h: bottom - top + 1 };
    iconBoundsCache.set(icon, bounds);
    return bounds;
  }

  function drawMoveIcon(ctx, icon, holeCx, holeCy, holeSize, kind) {
    if (!icon || !icon.naturalWidth) return;
    const spec = SPRITE_RING[kind];
    ctx.save();
    ctx.shadowColor = 'rgba(3,8,20,.72)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    if (spec && Math.abs(icon.naturalWidth - spec.w) <= 4 && Math.abs(icon.naturalHeight - spec.h) <= 4) {
      // 用原生对齐线定位，允许招式主体延伸到外框上。
      const scale = holeSize / spec.size;
      const drawW = icon.naturalWidth * scale;
      const drawH = icon.naturalHeight * scale;
      ctx.drawImage(icon, holeCx - spec.cx * scale, holeCy - spec.cy * scale, drawW, drawH);
    } else {
      const bounds = iconBounds(icon);
      if (bounds) {
        const { left, top, w, h } = bounds;
        const scale = (kind === 'Assist' ? GUEST_ICON_SIZE : SLOT_ICON_SIZE) / Math.max(w, h);
        const width = w * scale, height = h * scale;
        ctx.drawImage(icon, left, top, w, h, holeCx - width / 2, holeCy - height / 2, width, height);
      }
    }
    ctx.restore();
  }

  function drawBackground(ctx, theme, charTotem) {
    const base = ctx.createLinearGradient(0, 0, 0, CARD_H);
    base.addColorStop(0, '#182c46');
    base.addColorStop(.55, '#132339');
    base.addColorStop(1, '#0b1627');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // 官方角色图腾底纹（斜向错落平铺暗纹 + 中段大号主图腾水印）
    if (charTotem) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.062;
      ctx.translate(CARD_W / 2, CARD_H / 2);
      ctx.rotate(-0.28);
      const stepX = 168, stepY = 152, iconSize = 86;
      for (let row = -6; row <= 6; row++) {
        const offsetX = (row % 2 === 0) ? 0 : stepX / 2;
        for (let col = -6; col <= 6; col++) {
          const tx = col * stepX + offsetX;
          const ty = row * stepY;
          ctx.drawImage(charTotem, tx - iconSize / 2, ty - iconSize / 2, iconSize, iconSize);
        }
      }
      ctx.restore();

      // 中右大号官方角色图腾主水印
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.095;
      ctx.translate(680, 810);
      ctx.rotate(-0.14);
      const heroSize = 460;
      ctx.drawImage(charTotem, -heroSize / 2, -heroSize / 2, heroSize, heroSize);
      ctx.restore();
    }

    // 按元素色系渲染更通透的氛围光晕
    const sheen = ctx.createRadialGradient(210, 790, 24, 210, 790, 620);
    sheen.addColorStop(0, theme.rim[0]);
    sheen.addColorStop(0.55, theme.rim[1]);
    sheen.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
  }

  function drawOuterFrame(ctx) {
    const W = CARD_W, H = CARD_H;
    const o = 3;   // 外缘起点
    const t = 13;  // 金属斜面厚度
    const i = o + t;

    ctx.save();
    // 1. 金属框向卡片内凹投射的深邃内阴影（营造厚重嵌入式立体感）
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.rect(i, i, W - i * 2, H - i * 2);
    ctx.clip('evenodd');
    ctx.restore();

    // 内凹四边渐变投影
    const topShade = ctx.createLinearGradient(0, i, 0, i + 26);
    topShade.addColorStop(0, 'rgba(2,5,12,0.72)');
    topShade.addColorStop(1, 'rgba(2,5,12,0)');
    ctx.fillStyle = topShade;
    ctx.fillRect(i, i, W - i * 2, 26);

    const leftShade = ctx.createLinearGradient(i, 0, i + 22, 0);
    leftShade.addColorStop(0, 'rgba(2,5,12,0.62)');
    leftShade.addColorStop(1, 'rgba(2,5,12,0)');
    ctx.fillStyle = leftShade;
    ctx.fillRect(i, i, 22, H - i * 2);

    const rightShade = ctx.createLinearGradient(W - i, 0, W - i - 22, 0);
    rightShade.addColorStop(0, 'rgba(2,5,12,0.58)');
    rightShade.addColorStop(1, 'rgba(2,5,12,0)');
    ctx.fillStyle = rightShade;
    ctx.fillRect(W - i - 22, i, 22, H - i * 2);

    const botShade = ctx.createLinearGradient(0, H - i, 0, H - i - 24);
    botShade.addColorStop(0, 'rgba(2,5,12,0.68)');
    botShade.addColorStop(1, 'rgba(2,5,12,0)');
    ctx.fillStyle = botShade;
    ctx.fillRect(i, H - i - 24, W - i * 2, 24);

    // 2. 四面 45° 斜切 3D 锻造金属倒角（受光顶/左亮，背光右/底深）
    // 顶斜面（最强受光面）
    const gTop = ctx.createLinearGradient(0, o, W, i);
    gTop.addColorStop(0.00, '#fff5d1');
    gTop.addColorStop(0.22, '#e8c474');
    gTop.addColorStop(0.50, '#fff2c2');
    gTop.addColorStop(0.78, '#c99842');
    gTop.addColorStop(1.00, '#8f6324');
    ctx.beginPath();
    ctx.moveTo(o, o); ctx.lineTo(W - o, o);
    ctx.lineTo(W - i, i); ctx.lineTo(i, i);
    ctx.closePath();
    ctx.fillStyle = gTop;
    ctx.fill();

    // 左斜面（暖金侧受光）
    const gLeft = ctx.createLinearGradient(o, 0, i, H);
    gLeft.addColorStop(0.00, '#f7e09e');
    gLeft.addColorStop(0.32, '#c89744');
    gLeft.addColorStop(0.66, '#e5c176');
    gLeft.addColorStop(1.00, '#7c521c');
    ctx.beginPath();
    ctx.moveTo(o, o); ctx.lineTo(i, i);
    ctx.lineTo(i, H - i); ctx.lineTo(o, H - o);
    ctx.closePath();
    ctx.fillStyle = gLeft;
    ctx.fill();

    // 右斜面（深铜金背光面）
    const gRight = ctx.createLinearGradient(W - i, 0, W - o, H);
    gRight.addColorStop(0.00, '#b58436');
    gRight.addColorStop(0.38, '#6e4718');
    gRight.addColorStop(0.72, '#9a6d2b');
    gRight.addColorStop(1.00, '#472c0d');
    ctx.beginPath();
    ctx.moveTo(W - o, o); ctx.lineTo(W - o, H - o);
    ctx.lineTo(W - i, H - i); ctx.lineTo(W - i, i);
    ctx.closePath();
    ctx.fillStyle = gRight;
    ctx.fill();

    // 底斜面（最深暗金属底缘）
    const gBot = ctx.createLinearGradient(0, H - i, W, H - o);
    gBot.addColorStop(0.00, '#7d541e');
    gBot.addColorStop(0.42, '#4a2e0e');
    gBot.addColorStop(0.76, '#875c24');
    gBot.addColorStop(1.00, '#362008');
    ctx.beginPath();
    ctx.moveTo(o, H - o); ctx.lineTo(i, H - i);
    ctx.lineTo(W - i, H - i); ctx.lineTo(W - o, H - o);
    ctx.closePath();
    ctx.fillStyle = gBot;
    ctx.fill();

    // 3. 45° 斜接金属缝线、外暗边与内凹亮脊
    ctx.strokeStyle = '#090603';
    ctx.lineWidth = 3;
    ctx.strokeRect(o, o, W - o * 2, H - o * 2);

    ctx.strokeStyle = '#171007';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(i, i, W - i * 2, H - i * 2);

    // 金属中脊高亮棱线（顶+左强反光，右+底柔和反光）
    const mid = o + t * 0.48;
    ctx.beginPath();
    ctx.moveTo(mid, H - mid);
    ctx.lineTo(mid, mid);
    ctx.lineTo(W - mid, mid);
    ctx.strokeStyle = 'rgba(255,248,220,0.78)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(W - mid, mid);
    ctx.lineTo(W - mid, H - mid);
    ctx.lineTo(mid, H - mid);
    ctx.strokeStyle = 'rgba(255,224,158,0.34)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // 内侧精致 Art Deco 细金线
    ctx.strokeStyle = 'rgba(235,204,142,0.36)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(i + 6, i + 6, W - (i + 6) * 2, H - (i + 6) * 2);

    // 4. 四角锻造金属包角护片 + 浮雕铆钉
    const corners = [
      [o, o, 1, 1],
      [W - o, o, -1, 1],
      [o, H - o, 1, -1],
      [W - o, H - o, -1, -1],
    ];
    for (const [cx, cy, sx, sy] of corners) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sx, sy);

      // L 形加厚金属包角
      const cg = ctx.createLinearGradient(0, 0, 54, 54);
      cg.addColorStop(0.0, '#fff4cc');
      cg.addColorStop(0.45, '#d6a54b');
      cg.addColorStop(1.0, '#6b4517');
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(56, 0);
      ctx.lineTo(44, 15);
      ctx.lineTo(15, 15);
      ctx.lineTo(15, 44);
      ctx.lineTo(0, 56);
      ctx.closePath();
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = cg;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#140c04';
      ctx.stroke();

      // 包角边缘亮线
      ctx.beginPath();
      ctx.moveTo(3, 46); ctx.lineTo(3, 3); ctx.lineTo(46, 3);
      ctx.strokeStyle = 'rgba(255,250,232,0.72)';
      ctx.lineWidth = 1.3;
      ctx.stroke();

      // 浮雕金属铆钉
      for (const [rx, ry] of [[8, 8], [32, 7.5], [7.5, 32]]) {
        const rv = ctx.createRadialGradient(rx - 1.2, ry - 1.2, 0.5, rx, ry, 3.6);
        rv.addColorStop(0, '#fff9e6');
        rv.addColorStop(0.55, '#c9963c');
        rv.addColorStop(1, '#3b2309');
        ctx.beginPath();
        ctx.arc(rx, ry, 3.3, 0, Math.PI * 2);
        ctx.fillStyle = rv;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#140c04';
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function drawPanel(ctx, { headline, rows, meta }, kit, variant) {
    const left = 42, right = CARD_W - left, center = CARD_W / 2;
    const top = 38, headerLine = 138, bottom = PANEL_BOTTOM, rowHeight = 70;
    const surface = ctx.createLinearGradient(0, top, 0, bottom);
    surface.addColorStop(0, '#19304d');
    surface.addColorStop(.20, '#13263e');
    surface.addColorStop(1, '#0f1f35');
    tile(ctx, left, top, right - left, bottom - top, 12, surface, 'rgba(154,186,224,.24)', true);
    line(ctx, left + 18, headerLine, right - 18, headerLine, 'rgba(194,163,111,.50)');
    line(ctx, center, top + 20, center, bottom - 18, COLORS.divider);

    const fallbackBases = [
      meta?.baseAtk ?? (variant?.atk ? Math.ceil(variant.atk * 1.5 * 12.8) : null),
      meta?.baseHp ?? (variant?.hp ? Math.ceil(variant.hp * 1.5 * 12.8) : null),
    ];
    headline.forEach((stat, i) => {
      const x = i === 0 ? left : center;
      const end = (i === 0 ? center : right) - 27;
      const icon = i === 0 ? kit.Power : kit.Health;
      if (icon) {
        ctx.save();
        ctx.shadowColor = 'rgba(2,7,18,.65)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 4;
        ctx.drawImage(icon, x + 26, 59, 62, 62);
        ctx.restore();
      }
      text(ctx, statLabel(stat.label), x + (icon ? 108 : 28), 90, 36, COLORS.ink, { shadow: true });

      const baseVal = stat.base ?? fallbackBases[i];
      const bonus = baseVal != null ? Math.round(stat.value - baseVal) : 0;
      if (baseVal != null && bonus > 0) {
        const baseStr = fmt.format(Math.round(baseVal));
        const bonusStr = ` + ${fmt.format(bonus)}`;
        const maxW = 340;
        let size = 40;
        ctx.save();
        ctx.font = `800 ${size}px ${FONT}`;
        const totalW = ctx.measureText(baseStr + bonusStr).width;
        if (totalW > maxW) size = Math.max(28, Math.floor(size * (maxW / totalW)));
        ctx.font = `800 ${size}px ${FONT}`;
        const bonusW = ctx.measureText(bonusStr).width;
        ctx.restore();
        text(ctx, bonusStr, end, 90, size, COLORS.accent, { align: 'right', weight: 800, shadow: true });
        text(ctx, baseStr, end - bonusW, 90, size, COLORS.ink, { align: 'right', weight: 800, shadow: true });
      } else {
        text(ctx, fmt.format(stat.value), end, 90, 44, COLORS.ink,
          { align: 'right', weight: 800, maxWidth: 320, shadow: true });
      }
    });

    rows.forEach((pair, i) => {
      const y = headerLine + i * rowHeight;
      if (i > 0) line(ctx, left + 18, y, right - 18, y, COLORS.divider);
      pair.forEach((stat, j) => {
        const x = j === 0 ? left : center;
        const end = (j === 0 ? center : right) - 27;
        const mid = y + rowHeight / 2;
        const changed = statChanged(stat, meta);
        text(ctx, statLabel(stat.label), x + 28, mid, 31, COLORS.soft, { maxWidth: 300 });
        text(ctx, signedPercent(stat.value), end, mid, 35, changed ? COLORS.accent : COLORS.ink,
          { align: 'right', weight: 750, maxWidth: 168, shadow: true });
      });
    });
  }

  function portraitGeometry(cx, cy, radius) {
    const frameSize = radius * 2.3;
    const fx = cx - frameSize / 2;
    const fy = cy - frameSize / 2;
    const holeX = fx + (PORTRAIT_HOLE.cx / PORTRAIT_HOLE.w) * frameSize;
    const holeY = fy + (PORTRAIT_HOLE.cy / PORTRAIT_HOLE.h) * frameSize;
    const holeR = (PORTRAIT_HOLE.r / PORTRAIT_HOLE.w) * frameSize;
    return { frameSize, fx, fy, holeX, holeY, holeR };
  }

  function drawPortraitFrame(ctx, frame, theme, cx, cy, radius) {
    const { frameSize, fx, fy, holeX, holeY, holeR } = portraitGeometry(cx, cy, radius);
    const glow = ctx.createRadialGradient(holeX, holeY, 16, holeX, holeY, radius * 1.62);
    glow.addColorStop(0, theme.glow);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.fillStyle = glow;
    ctx.fillRect(cx - radius * 1.65, cy - radius * 1.65, radius * 3.3, radius * 3.3);

    ctx.beginPath();
    ctx.arc(holeX, holeY, holeR + 1, 0, Math.PI * 2);
    const well = ctx.createRadialGradient(holeX, holeY - holeR * .2, 8, holeX, holeY, holeR);
    well.addColorStop(0, theme.well[0]);
    well.addColorStop(1, theme.well[1]);
    ctx.fillStyle = well;
    ctx.fill();

    ctx.shadowColor = 'rgba(3,8,20,.68)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 9;
    if (frame) {
      ctx.save();
      if (theme.frameFilter && theme.frameFilter !== 'none') ctx.filter = theme.frameFilter;
      ctx.drawImage(frame, fx, fy, frameSize, frameSize);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(holeX, holeY, holeR, 0, Math.PI * 2);
      ctx.lineWidth = 4;
      ctx.strokeStyle = theme.border;
      ctx.stroke();
    }

    if (theme.rainbow) {
      ctx.save();
      ctx.shadowColor = 'transparent';
      const rb = ctx.createLinearGradient(holeX - holeR, holeY - holeR, holeX + holeR, holeY + holeR);
      rb.addColorStop(0.0, 'rgba(248,113,113,0.45)');
      rb.addColorStop(0.25, 'rgba(250,204,21,0.45)');
      rb.addColorStop(0.5, 'rgba(74,222,128,0.45)');
      rb.addColorStop(0.75, 'rgba(56,189,248,0.45)');
      rb.addColorStop(1.0, 'rgba(192,132,252,0.45)');
      ctx.beginPath();
      ctx.arc(holeX, holeY, holeR + 3, 0, Math.PI * 2);
      ctx.strokeStyle = rb;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawPortraitTop(ctx, portrait, elemIcon, cx, cy, radius) {
    const { holeX, holeY, holeR } = portraitGeometry(cx, cy, radius);
    if (!portrait.image) {
      text(ctx, tr('暂无头像', 'No portrait'), holeX, holeY, 28, COLORS.soft, { align: 'center' });
    } else if (portrait.emblem) {
      const size = holeR * 1.45 * PORTRAIT_ZOOM;
      ctx.save();
      ctx.shadowColor = 'rgba(4,9,22,.65)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 5;
      ctx.drawImage(portrait.image, holeX - size / 2, holeY - size / 2, size, size);
      ctx.restore();
    } else {
      const pr = SPRITE_RING.portrait;
      const scale = holeR / pr.r;
      const drawW = portrait.image.naturalWidth * scale;
      const drawH = portrait.image.naturalHeight * scale;
      const dpr = ctx.getTransform().a || 2;
      const crisp = upscaleCrispPortrait(portrait.image, drawW * dpr, drawH * dpr);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.shadowColor = 'rgba(4,9,22,.68)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 5;
      ctx.drawImage(crisp, holeX - pr.cx * scale, holeY - pr.cy * scale, drawW, drawH);
      ctx.restore();
    }

    if (elemIcon) {
      const badgeSize = 62;
      const bx = holeX;
      const by = holeY + holeR + 8;
      ctx.save();
      ctx.shadowColor = 'rgba(2,7,18,.82)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 4;
      ctx.drawImage(elemIcon, bx - badgeSize / 2, by - badgeSize / 2, badgeSize, badgeSize);
      ctx.restore();
    }
  }

  function drawPanelTail(ctx, panel) {
    // The portrait art overlaps the panel's lower-left corner. Repaint the
    // lower labels above it in both languages.
    const rows = panel?.rows || [];
    for (let index = Math.max(0, rows.length - 2); index < rows.length; index++) {
      const stat = rows[index][0];
      if (!stat) continue;
      const y = 138 + index * 70 + 35;
      text(ctx, statLabel(stat.label), 70, y, 31, COLORS.soft,
        { maxWidth: 300, strokeColor: 'rgba(2,7,18,.9)', strokeWidth: 3 });
    }
  }

  function drawProfile(ctx, variant, theme) {
    const left = 408;
    const charLabel = isEN() ? (window.SGM_I18N?.charName(variant.ch) || variant.chCN) : variant.chCN;
    const title = isEN() ? (variant.en || variant.cn) : variant.cn;
    const idGrad = ctx.createLinearGradient(0, 708, 0, 750);
    idGrad.addColorStop(0, theme.nameGrad[0]);
    idGrad.addColorStop(1, theme.border);
    const idSize = fitTextSize(ctx, charLabel, 42, 396, 650, 30);
    text(ctx, charLabel, left, 732, idSize, idGrad, { maxWidth: 396, shadow: true });
    const titleGrad = ctx.createLinearGradient(0, 766, 0, 834);
    titleGrad.addColorStop(0, theme.nameGrad[0]);
    titleGrad.addColorStop(1, theme.nameGrad[1]);
    const titleSize = fitTextSize(ctx, title, 60, 400, 800, 36);
    text(ctx, title, left - 2, 798, titleSize, titleGrad, { weight: 800, maxWidth: 400, shadow: true });

    const tiers = isEN() ? [
      { label: 'Bronze', ink: '#e7b07c', edge: 'rgba(214,148,92,.58)', bg: '#261a14' },
      { label: 'Silver', ink: '#d8e3f2', edge: 'rgba(186,204,228,.56)', bg: '#1b2433' },
      { label: 'Gold', ink: '#f8d77a', edge: 'rgba(232,190,94,.62)', bg: '#272012' },
      { label: 'Diamond', ink: '#e4c7ff', edge: 'rgba(196,148,248,.62)', bg: '#221836' },
    ] : [
      { label: '原铜', ink: '#e7b07c', edge: 'rgba(214,148,92,.58)', bg: '#261a14' },
      { label: '原银', ink: '#d8e3f2', edge: 'rgba(186,204,228,.56)', bg: '#1b2433' },
      { label: '原金', ink: '#f8d77a', edge: 'rgba(232,190,94,.62)', bg: '#272012' },
      { label: '自然钻', ink: '#e4c7ff', edge: 'rgba(196,148,248,.62)', bg: '#221836' },
    ];
    const tInfo = tiers[variant?.tier] || tiers[3];
    const pillW = isEN() ? (tInfo.label === 'Diamond' ? 112 : 96) : (tInfo.label.length > 2 ? 104 : 84);
    tile(ctx, left, 862, 212, 49, 8, '#14243a', 'rgba(221,186,127,.48)', true);
    text(ctx, tr('等级', 'Level'), left + 16, 886, 25, COLORS.gold);
    text(ctx, '60 / 60', left + 196, 886, 27, COLORS.ink, { align: 'right', weight: 750 });
    tile(ctx, left + 224, 862, pillW, 49, 8, tInfo.bg, tInfo.edge, true);
    text(ctx, tInfo.label, left + 224 + pillW / 2, 886, isEN() ? 20 : 23, tInfo.ink, { align: 'center', weight: 750, shadow: true });
  }

  const HUD_META = {
    '攻击': { full: '攻击', short: '攻击', color: '#ef4444' },
    '生命': { full: '血量', short: '血量', color: '#0ea968' },
    '血量': { full: '血量', short: '血量', color: '#0ea968' },
    '穿透': { full: '穿透', short: '穿透', color: '#f59e0b' },
    '暴击伤害': { full: '暴击伤害', short: '暴伤', color: '#9d6bff' },
    '暴击率': { full: '暴击率', short: '暴率', color: '#0ea5e9' },
    '防御': { full: '防御', short: '防御', color: '#2563eb' },
    '暴击抗性': { full: '暴击抗性', short: '暴抗', color: '#9d6bff' },
    '抗性': { full: '抗性', short: '抗性', color: '#d4a13c' },
    '准度': { full: '准度', short: '准度', color: '#38bdf8' },
    '元素增益值': { full: '元素增益', short: '元素增益', color: '#10b981' },
    '元素增效值': { full: '元素增益', short: '元素增益', color: '#10b981' },
    '特别招式冷却时间': { full: '特招冷却', short: '特招冷却', color: '#2dd4bf' },
    '充条率': { full: '充条率', short: '充条率', color: '#60a5fa' },
    '换人冷却时间': { full: '换人冷却', short: '换人冷却', color: '#a3e635' },
    '格挡效率+': { full: '格挡效率', short: '格挡效率', color: '#fb923c' },
  };
  const ALLOC_LABEL = {
    '生命%': '血量',
    '生命': '血量',
    'Debuff 抗性': '抗性',
    '暴击抗性': '爆抗',
    '暴伤': '暴击伤害',
    '攻击%': '攻击',
    '元素增益值': '元素增益',
    '特别招式冷却时间': '特招冷却',
    '换人冷却': '换人冷却',
  };

  function buildHudBars(panel, allocation, variant) {
    if (Array.isArray(panel.hud) && panel.hud.length) return panel.hud;
    const baseAtk = panel.headline?.[0]?.base ?? panel.meta?.baseAtk ?? (variant?.atk ? Math.ceil(variant.atk * 1.5 * 12.8) : 0);
    const baseHp = panel.headline?.[1]?.base ?? panel.meta?.baseHp ?? (variant?.hp ? Math.ceil(variant.hp * 1.5 * 12.8) : 0);
    const atkPct = baseAtk > 0 ? Math.max(0, Math.round(((panel.headline[0].value - baseAtk) / baseAtk) * 100)) : 0;
    const hpPct = baseHp > 0 ? Math.max(0, Math.round(((panel.headline[1].value - baseHp) / baseHp) * 100)) : 0;

    const bars = [];
    if (atkPct > 0) bars.push({ ...hudMeta('攻击'), value: atkPct });
    if (hpPct > 0) bars.push({ ...hudMeta('生命'), value: hpPct });
    for (const stat of (panel.rows || []).flat()) {
      if (!statChanged(stat, panel.meta)) continue;
      const meta = hudMeta(stat.label);
      bars.push({ ...meta, value: Math.abs(Math.round(stat.value || 0)), signed: stat.value < 0 });
    }
    return bars;
  }

  function drawBonusHud(ctx, panel, allocation, variant) {
    const allBars = buildHudBars(panel, allocation, variant);
    if (!allBars.length) return;

    const x = 832, y = 668, w = 403, h = 282;
    const bg = ctx.createLinearGradient(x, y, x, y + h);
    bg.addColorStop(0, '#162740');
    bg.addColorStop(1, '#101d32');
    tile(ctx, x, y, w, h, 12, bg, 'rgba(148,180,220,.24)', true);

    const twoCol = allBars.length > 5;
    const maxSlots = twoCol ? 10 : 5;
    const bars = allBars.slice(0, maxSlots);
    const maxVal = Math.max(100, ...bars.map(b => b.value || 0));

    if (!twoCol) {
      // ≤ 5 项：宽敞单列样式
      const padX = 22, padY = 20;
      const innerW = w - padX * 2;
      const step = (h - padY * 2) / bars.length;
      const fontSize = bars.length >= 5 ? 21 : bars.length === 4 ? 23 : 25;
      const valSize = bars.length >= 5 ? 22 : bars.length === 4 ? 24 : 26;
      const barH = bars.length >= 5 ? 9 : 11;

      bars.forEach((item, i) => {
        const top = y + padY + i * step;
        const textY = top + step * 0.30;
        const barY = top + step * 0.68;
        ctx.save();
        ctx.beginPath();
        ctx.arc(x + padX + 6, textY, 6, 0, Math.PI * 2);
        ctx.fillStyle = item.color;
        ctx.fill();
        ctx.restore();

        text(ctx, item.full || item.label, x + padX + 20, textY, fontSize, COLORS.soft, { weight: 600, maxWidth: innerW - 102 });
        const valText = `${item.signed ? '-' : ''}${fmt.format(item.value)}%`;
        text(ctx, valText, x + w - padX, textY, valSize, COLORS.ink, { align: 'right', weight: 800, shadow: true });

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x + padX, barY, innerW, barH, barH / 2);
        ctx.fillStyle = '#223552';
        ctx.fill();
        const ratio = Math.max(0.04, Math.min(1, (item.value || 0) / maxVal));
        ctx.beginPath();
        ctx.roundRect(x + padX, barY, Math.max(barH, innerW * ratio), barH, barH / 2);
        ctx.fillStyle = item.color;
        ctx.fill();
        ctx.restore();
      });
      return;
    }

    // 6 ~ 10 项：自动切换紧凑双列（每列最多 5 行，不拥挤、不重叠）
    const padX = 16, padY = 16, colGap = 16;
    const colW = (w - padX * 2 - colGap) / 2;
    const rowsPerCol = Math.ceil(bars.length / 2);
    const step = (h - padY * 2) / rowsPerCol;
    const barH = 7;

    bars.forEach((item, i) => {
      const col = i < rowsPerCol ? 0 : 1;
      const row = i < rowsPerCol ? i : i - rowsPerCol;
      const cx0 = x + padX + col * (colW + colGap);
      const top = y + padY + row * step;
      const textY = top + step * 0.30;
      const barY = top + step * 0.70;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx0 + 4.5, textY, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = item.color;
      ctx.fill();
      ctx.restore();

      text(ctx, item.short || item.label, cx0 + 14, textY, 18, COLORS.soft, { weight: 600, maxWidth: colW - 72 });
      const valText = `${item.signed ? '-' : ''}${fmt.format(item.value)}%`;
      text(ctx, valText, cx0 + colW, textY, 19, COLORS.ink, { align: 'right', weight: 800, shadow: true });

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(cx0, barY, colW, barH, barH / 2);
      ctx.fillStyle = '#223552';
      ctx.fill();
      const ratio = Math.max(0.05, Math.min(1, (item.value || 0) / maxVal));
      ctx.beginPath();
      ctx.roundRect(cx0, barY, Math.max(barH, colW * ratio), barH, barH / 2);
      ctx.fillStyle = item.color;
      ctx.fill();
      ctx.restore();
    });
  }

  function traceAssistHex(ctx, fx, fy, fw, fh) {
    ctx.beginPath();
    for (let i = 0; i < ASSIST_HEX.length; i++) {
      const px = fx + ASSIST_HEX[i][0] * fw;
      const py = fy + ASSIST_HEX[i][1] * fh;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawSlotBackdrop(ctx, x, y, w, h, round, guest, guestElem, frameRect) {
    if (guest && frameRect) {
      const gp = GUEST_BACKDROP[guestElem] || GUEST_BACKDROP.a;
      const { x: fx, y: fy, w: fw, h: fh } = frameRect;
      const cx = fx + fw * 0.5, cy = fy + fh * 0.5;
      ctx.save();
      traceAssistHex(ctx, fx, fy, fw, fh);
      ctx.clip();
      // 明亮三段元素径向光底，完整填满整个六边形内部且绝不超出金属框
      const glow = ctx.createRadialGradient(cx, cy - fh * 0.08, fw * 0.04, cx, cy, fw * 0.50);
      glow.addColorStop(0.0, gp.core);
      glow.addColorStop(0.52, gp.mid);
      glow.addColorStop(1.0, gp.outer);
      ctx.fillStyle = glow;
      ctx.fillRect(fx, fy, fw, fh);
      // 柔和顶光提亮，让元素属性一眼清晰可辨
      const sheen = ctx.createLinearGradient(fx, fy + fh * 0.10, fx, fy + fh * 0.58);
      sheen.addColorStop(0, 'rgba(255,255,255,0.28)');
      sheen.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(fx, fy, fw, fh);
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.beginPath();
    if (round) ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else ctx.roundRect(x, y, w, h, 4);
    ctx.clip();
    const glow = ctx.createRadialGradient(x + w / 2, y + h * .44, 0, x + w / 2, y + h / 2, Math.max(w, h) * .62);
    glow.addColorStop(0, '#7a5e2c');
    glow.addColorStop(1, '#241913');
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, w, h);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    if (round) ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else ctx.roundRect(x, y, w, h, 4);
    ctx.strokeStyle = 'rgba(226,192,130,.28)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  function drawMoveName(ctx, name, center, baseY) {
    const maxWidth = 182;
    if (isEN()) {
      const buildLines = (value, size) => {
        ctx.save();
        ctx.font = `650 ${size}px ${FONT}`;
        const words = String(value).split(/\s+/).filter(Boolean);
        const lines = [];
        let line = '';
        for (const word of words) {
          const candidate = line ? `${line} ${word}` : word;
          if (line && ctx.measureText(candidate).width > maxWidth) {
            lines.push(line);
            line = word;
          } else {
            line = candidate;
          }
        }
        if (line) lines.push(line);
        ctx.restore();
        return lines;
      };
      let size = 21;
      let lines = buildLines(name, size);
      if (lines.length > 2) {
        size = 18;
        lines = buildLines(name, size);
      }
      if (lines.length > 2) {
        // Very long guest names: keep two readable lines and trim the tail.
        lines = [lines[0], lines.slice(1).join(' ')];
        ctx.save();
        ctx.font = `650 ${size}px ${FONT}`;
        while (lines[1].length && ctx.measureText(`${lines[1]}…`).width > maxWidth) lines[1] = lines[1].slice(0, -1);
        ctx.restore();
        lines[1] = `${lines[1].trim()}…`;
      }
      lines.forEach((label, i) => {
        const y = (lines.length === 1 ? baseY + 11 : baseY) + i * 23;
        text(ctx, label, center, y, size, COLORS.ink, { align: 'center', shadow: true });
      });
      return;
    }

    const lines = [''];
    ctx.save();
    ctx.font = `650 23px ${FONT}`;
    for (const char of name) {
      const i = lines.length - 1;
      if (ctx.measureText(lines[i] + char).width <= maxWidth) {
        lines[i] += char;
      } else if (i === 0) {
        lines.push(char);
      } else {
        while (lines[i].length && ctx.measureText(lines[i] + '…').width > maxWidth) lines[i] = lines[i].slice(0, -1);
        lines[i] += '…';
        break;
      }
    }
    ctx.restore();
    lines.forEach((label, i) => {
      const y = (lines.length === 1 ? baseY + 11 : baseY) + i * 24;
      text(ctx, label, center, y, 23, COLORS.ink, { align: 'center', shadow: true });
    });
  }

  function drawAllocation(ctx, rows, center) {
    const left = center - 92, right = center + 92;
    tile(ctx, left, 1012, right - left, 92, 8, '#15263c', COLORS.divider, true);
    if (!rows.length) {
      text(ctx, tr('未分配', 'Unallocated'), center, 1058, isEN() ? 18 : 22, COLORS.quiet, { align: 'center' });
      return;
    }
    rows.forEach(({ label, value, points }, i) => {
      const y = 1031 + i * 26;
      const shown = isEN() ? (ALLOC_EN[label] || CARD_STAT_EN[label] || label) : (ALLOC_LABEL[label] || label);
      text(ctx, shown, left + 8, y, isEN() ? 16 : 21, COLORS.soft, { maxWidth: isEN() ? 78 : 74 });
      text(ctx, percent(value), center + (isEN() ? 38 : 36), y, isEN() ? 18 : 21, COLORS.accent, { align: 'right', maxWidth: 40 });
      text(ctx, `${fmt.format(points)} ${tr('点', 'pts')}`, right - 8, y, isEN() ? 16 : 20, COLORS.quiet, { align: 'right', maxWidth: 46 });
    });
  }

  function drawSlotFrame(ctx, kit, move, center, guest) {
    const centerY = 1206;
    if (!move) {
      tile(ctx, center - 56, centerY - 54, 112, 108, 12, 'rgba(54,76,108,.12)', COLORS.divider, true);
      text(ctx, '—', center, centerY, 35, COLORS.quiet, { align: 'center' });
      return null;
    }

    const special = move.type === 'SM';
    const def = guest ? FRAMES.Assist : special ? FRAMES.SM : (FRAMES[move.type] || FRAMES.BB1);
    const frame = kit[def.key];
    const width = guest ? SLOT_FRAME_SIZE * def.w / def.h : special ? SLOT_FRAME_SIZE : BB_FRAME_SIZE;
    const height = guest || special ? SLOT_FRAME_SIZE : width * def.h / def.w;
    const x = center - width / 2, y = centerY - height / 2;

    // 精确对齐各框体透明内边缘的底环坐标
    const [ox, oy, ow, oh] = def.open;
    const bx = x + (ox / def.w) * width;
    const by = y + (oy / def.h) * height;
    const bw = (ow / def.w) * width;
    const bh = (oh / def.h) * height;
    const holeCx = bx + bw / 2;
    const holeCy = by + bh / 2;

    // 1. 内环背景（严丝合缝对齐框体内边缘）
    drawSlotBackdrop(ctx, bx, by, bw, bh, guest || special, guest, guest ? guestElementCode(move) : null, { x, y, w: width, h: height });

    // 2. 技能框本体（带 UI 阴影）
    ctx.save();
    ctx.shadowColor = 'rgba(2,7,18,.68)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 7;
    if (frame) ctx.drawImage(cleanFrameSprite(frame), x, y, width, height);
    else tile(ctx, x, y, width, height, 8, 'rgba(14,25,43,.20)', COLORS.gold);
    ctx.restore();

    return { x: holeCx, y: holeCy, width: bw, kind: guest ? 'Assist' : special ? 'SM' : 'BB' };
  }

  function drawSkills(ctx, kit, moves, loadout, allocation) {
    const edge = ctx.createLinearGradient(42, 0, 1235, 0);
    edge.addColorStop(0, 'rgba(213,171,110,.12)');
    edge.addColorStop(.5, '#cfad74');
    edge.addColorStop(1, 'rgba(213,171,110,.12)');
    line(ctx, 42, 989, 1235, 989, edge, 2);



    const centers = moves.map((_, index) => 137 + index * 200.6);
    const openings = moves.map((move, index) => drawSlotFrame(ctx, kit, move, centers[index], index === 0));
    moves.forEach((move, index) => {
      const guest = index === 0;
      const opening = openings[index];
      const emptyName = guest ? tr('未选嘉宾', 'No Guest') : tr(`技能 ${index} · 空槽`, `Move ${index} · Empty slot`);
      let name = emptyName;
      if (opening) {
        drawMoveIcon(ctx, move.icon, opening.x, opening.y, opening.width, opening.kind);
        name = guest ? guestLabel(move, emptyName) : tr(move.cn || move.en || emptyName, move.en || move.cn || emptyName);
      }
      drawMoveName(ctx, name, centers[index], 1312);
    });
    centers.forEach((center, index) => drawAllocation(ctx, allocation[index], center));
  }

  function drawCornerWeathering(ctx, theme) {
    const W = CARD_W, H = CARD_H;
    const gIn = 18; // 高净度玻璃板内嵌边缘（紧贴锻造金属薄片内壁）

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. 高净度光学玻璃表面大斜角通透反光带（双平行窗光反射，清澈不发雾）
    ctx.save();
    ctx.beginPath();
    ctx.rect(gIn, gIn, W - gIn * 2, H - gIn * 2);
    ctx.clip();
    ctx.globalCompositeOperation = 'screen';

    // 主反光斜带
    const mainSweep = ctx.createLinearGradient(0, 0, W * 0.92, H * 0.72);
    mainSweep.addColorStop(0.00, 'rgba(255,255,255,0.00)');
    mainSweep.addColorStop(0.18, 'rgba(232,246,255,0.015)');
    mainSweep.addColorStop(0.27, 'rgba(240,250,255,0.085)');
    mainSweep.addColorStop(0.34, 'rgba(220,242,255,0.025)');
    mainSweep.addColorStop(0.41, 'rgba(248,253,255,0.055)');
    mainSweep.addColorStop(0.45, 'rgba(255,255,255,0.00)');
    mainSweep.addColorStop(0.74, 'rgba(255,255,255,0.00)');
    mainSweep.addColorStop(0.81, 'rgba(210,238,255,0.042)');
    mainSweep.addColorStop(0.88, 'rgba(255,255,255,0.00)');
    ctx.fillStyle = mainSweep;
    ctx.fillRect(gIn, gIn, W - gIn * 2, H - gIn * 2);

    // 顶部玻璃抛光曲面微弱天光反射
    const topGlass = ctx.createLinearGradient(0, gIn, 0, gIn + 140);
    topGlass.addColorStop(0, 'rgba(236,248,255,0.09)');
    topGlass.addColorStop(0.45, 'rgba(220,240,255,0.025)');
    topGlass.addColorStop(1, 'rgba(220,240,255,0)');
    ctx.fillStyle = topGlass;
    ctx.fillRect(gIn, gIn, W - gIn * 2, 140);
    ctx.restore();

    // 2. 高净度玻璃板切边折射亮线（呈现玻璃与金属薄片夹合的真实厚度）
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    // 顶边与左边玻璃切口冰白折射光
    ctx.beginPath();
    ctx.moveTo(gIn, H - gIn - 24);
    ctx.lineTo(gIn, gIn);
    ctx.lineTo(W - gIn - 24, gIn);
    ctx.strokeStyle = 'rgba(222,245,255,0.34)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // 底边与右边柔和回光折射边
    ctx.beginPath();
    ctx.moveTo(W - gIn, gIn + 24);
    ctx.lineTo(W - gIn, H - gIn);
    ctx.lineTo(gIn + 24, H - gIn);
    ctx.strokeStyle = 'rgba(245,235,212,0.20)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.restore();

    // 3. 玻璃与金属表面些许极细微划痕（克制分布于边角与玻璃表层，不干扰信息）
    function fineScratch(x1, y1, x2, y2, width = 0.85, alpha = 0.26) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x1 + 0.6, y1 + 0.7);
      ctx.lineTo(x2 + 0.6, y2 + 0.7);
      ctx.strokeStyle = `rgba(3,8,16,${(alpha * 0.95).toFixed(2)})`;
      ctx.lineWidth = width + 0.45;
      ctx.stroke();

      ctx.globalCompositeOperation = 'screen';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = `rgba(238,249,255,${alpha.toFixed(2)})`;
      ctx.lineWidth = width;
      ctx.stroke();
      ctx.restore();
    }

    // 玻璃表层细微发丝划痕
    fineScratch(W - 148, 34, W - 78, 76, 0.85, 0.28);
    fineScratch(W - 114, 24, W - 62, 54, 0.70, 0.20);
    fineScratch(34, 72, 74, 38, 0.85, 0.25);
    fineScratch(44, 86, 68, 66, 0.65, 0.18);
    fineScratch(28, H - 118, 76, H - 72, 0.80, 0.24);
    fineScratch(W - 102, H - 44, W - 46, H - 84, 0.85, 0.26);
    // 金属薄片边缘细微磨痕
    fineScratch(W - 17, 488, W - 4, 476, 1.0, 0.34);
    fineScratch(5, 652, 18, 640, 1.0, 0.30);

    // 4. 金属包角克制点状高光
    function cornerPin(cx, cy, r, alpha) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.5);
      glow.addColorStop(0, `rgba(255,252,240,${alpha})`);
      glow.addColorStop(0.35, `rgba(235,212,165,${(alpha * 0.36).toFixed(2)})`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(cx - r * 1.6, cy - r * 1.6, r * 3.2, r * 3.2);
      ctx.fillStyle = `rgba(255,254,248,${alpha})`;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.quadraticCurveTo(cx + r * 0.08, cy - r * 0.08, cx + r, cy);
      ctx.quadraticCurveTo(cx + r * 0.08, cy + r * 0.08, cx, cy + r);
      ctx.quadraticCurveTo(cx - r * 0.08, cy + r * 0.08, cx - r, cy);
      ctx.quadraticCurveTo(cx - r * 0.08, cy - r * 0.08, cx, cy - r);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    cornerPin(11, 11, 20, 0.78);
    cornerPin(W - 11, 11, 16, 0.60);
    cornerPin(W - 11, H - 11, 18, 0.65);
    ctx.restore();
  }

  function drawLightBlend(ctx, theme) {
    ctx.save();
    // 1. 右上元素主光晕（screen 柔光混合）
    ctx.globalCompositeOperation = 'screen';
    const keyLight = ctx.createRadialGradient(CARD_W * 0.86, 90, 20, CARD_W * 0.86, 90, 760);
    keyLight.addColorStop(0, theme.keyLight[0]);
    keyLight.addColorStop(0.45, theme.keyLight[1]);
    keyLight.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = keyLight;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // 2. 左中头像元素轮廓光（与头像框图腾光感呼应）
    const rimLight = ctx.createRadialGradient(196, 810, 30, 196, 810, 540);
    rimLight.addColorStop(0, theme.rim[0]);
    rimLight.addColorStop(0.6, theme.rim[1]);
    rimLight.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rimLight;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // 3. 斜向主扫光 + 细高光束（soft-light + screen 双层光感）
    ctx.globalCompositeOperation = 'soft-light';
    const sheen = ctx.createLinearGradient(0, 0, CARD_W, CARD_H * 0.85);
    sheen.addColorStop(0.0, 'rgba(255,255,255,0.00)');
    sheen.addColorStop(0.28, theme.sheen[0]);
    sheen.addColorStop(0.48, 'rgba(255,255,255,0.00)');
    sheen.addColorStop(0.74, theme.sheen[1]);
    sheen.addColorStop(1.0, 'rgba(0,0,0,0.00)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    ctx.globalCompositeOperation = 'screen';
    const beam = ctx.createLinearGradient(CARD_W * 0.12, 0, CARD_W * 0.88, CARD_H * 0.72);
    beam.addColorStop(0.0, 'rgba(255,255,255,0.00)');
    beam.addColorStop(0.42, theme.sheen[0]);
    beam.addColorStop(0.56, 'rgba(255,255,255,0.00)');
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = beam;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
    ctx.globalAlpha = 1;

    // 4. 底部与边角微弱环境暗影（multiply 压实层次）
    ctx.globalCompositeOperation = 'multiply';
    const shade = ctx.createLinearGradient(0, CARD_H * 0.62, 0, CARD_H);
    shade.addColorStop(0, 'rgba(255,255,255,1)');
    shade.addColorStop(1, 'rgba(218,226,238,1)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
    ctx.restore();
  }

  function getGrainTile(preset) {
    if (grainTileCache.has(preset.key)) return grainTileCache.get(preset.key);
    const tileSize = 256;
    const grain = document.createElement('canvas');
    grain.width = tileSize;
    grain.height = tileSize;
    const gctx = grain.getContext('2d');
    const gimg = gctx.createImageData(tileSize, tileSize);
    const gp = gimg.data;
    let seed = 20261206;
    const contrast = preset.grainContrast;
    for (let i = 0; i < gp.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n1 = (seed >>> 24) & 255;
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n2 = (seed >>> 24) & 255;
      const raw = ((n1 + n2) >> 1) - 128;
      const v = Math.min(255, Math.max(0, (128 + raw * contrast + 0.5) | 0));
      gp[i] = v < 252 ? v + 3 : 255;
      gp[i + 1] = v;
      gp[i + 2] = v > 3 ? v - 3 : 0;
      gp[i + 3] = 255;
    }
    gctx.putImageData(gimg, 0, 0);
    grainTileCache.set(preset.key, grain);
    return grain;
  }

  function applyFilmPostFX(canvas, preset) {
    const w = canvas.width, h = canvas.height;
    const ctx = canvas.getContext('2d');

    // 1. 纯 GPU 边缘径向色相差（零 getImageData/putImageData，彻底杜绝手机端主线程卡死）
    if (preset.caShift > 0) {
      const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
      if (!caScratchCache.canvas) caScratchCache.canvas = document.createElement('canvas');
      const sc = caScratchCache.canvas;
      if (sc.width !== hw || sc.height !== hh) { sc.width = hw; sc.height = hh; }
      const sctx = sc.getContext('2d');
      sctx.globalCompositeOperation = 'copy';
      sctx.drawImage(canvas, 0, 0, hw, hh);
      sctx.globalCompositeOperation = 'destination-out';
      const mask = sctx.createRadialGradient(hw * 0.5, hh * 0.5, hw * 0.22, hw * 0.5, hh * 0.5, hw * 0.68);
      mask.addColorStop(0, 'rgba(0,0,0,1)');
      mask.addColorStop(0.65, 'rgba(0,0,0,0.88)');
      mask.addColorStop(1, 'rgba(0,0,0,0)');
      sctx.fillStyle = mask;
      sctx.fillRect(0, 0, hw, hh);

      const shift = Math.max(1.5, w * preset.caShift * 1.45);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = preset.key === 'uhd' ? 0.11 : 0.07;
      ctx.drawImage(sc, -shift, 0, w + shift * 2, h);
      ctx.globalAlpha = preset.key === 'uhd' ? 0.08 : 0.05;
      ctx.drawImage(sc, shift, 0, w - shift * 2, h);
      ctx.restore();
    }

    // 2. 分级银盐胶片颗粒感。标清跳过纹理处理，保留文字锐度。
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (preset.grainSoftLight > 0 || preset.grainOverlay > 0) {
      const pat = ctx.createPattern(getGrainTile(preset), 'repeat');
      ctx.fillStyle = pat;
      if (preset.grainSoftLight > 0) {
        ctx.globalCompositeOperation = 'soft-light';
        ctx.globalAlpha = preset.grainSoftLight;
        ctx.fillRect(0, 0, w, h);
      }
      if (preset.grainOverlay > 0) {
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = preset.grainOverlay;
        ctx.fillRect(0, 0, w, h);
      }
    }

    // 柔和暗角增强电影质感
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    const vig = ctx.createRadialGradient(w * .5, h * .46, w * .34, w * .5, h * .5, w * .74);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(3,7,16,${preset.vignette})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  function normalizeWatermark(raw) {
    const fallback = isEN() ? DEFAULT_WATERMARK_EN : DEFAULT_WATERMARK_ZH;
    if (typeof raw !== 'string') return fallback;
    const clean = raw.replace(/[\r\n\t]+/g, ' ').trim();
    if (!clean || clean === DEFAULT_WATERMARK_EN || clean === DEFAULT_WATERMARK_ZH) return fallback;
    return Array.from(clean).slice(0, MAX_WATERMARK_CHARS).join('');
  }

  function preloadBuildCardAssets({ variant, loadout, movesById }) {
    if (!variant) return;
    const theme = resolveTheme(variant);
    Object.values(KIT_FILES).forEach(file => loadImage(CARD_BASE + file));
    loadPortrait(variant);
    loadImage(theme.icon);
    const totemKey = PORTRAIT_FALLBACK[variant?.ch];
    if (totemKey) loadImage(`data/art/official/${totemKey}_MasteryIcon.png`);
    if (loadout && movesById) {
      [loadout.guest, ...(loadout.slots || [])].forEach(id => {
        const meta = id && movesById[id];
        if (meta && /^[a-z0-9_.-]+\.png$/i.test(meta.icon || '')) loadImage(ICON_BASE + meta.icon);
      });
    }
  }

  async function renderBuildCard({ variant, panel, allocation, loadout, movesById, watermark, quality = 'hd' }) {
    const preset = EXPORT_PRESETS[quality] || EXPORT_PRESETS.hd;
    const theme = resolveTheme(variant);
    const kitPromise = Promise.all(Object.entries(KIT_FILES).map(async ([key, file]) => [key, await loadImage(CARD_BASE + file)]));
    const movePromises = [loadout.guest, ...loadout.slots].map(async id => {
      if (!id) return null;
      const meta = movesById[id];
      const icon = /^[a-z0-9_.-]+\.png$/i.test(meta.icon || '') ? await loadImage(ICON_BASE + meta.icon) : null;
      return { id, ...meta, icon };
    });
    const totemKey = PORTRAIT_FALLBACK[variant?.ch];
    const charTotemPromise = totemKey ? loadImage(`data/art/official/${totemKey}_MasteryIcon.png`) : Promise.resolve(null);
    const [kitEntries, portrait, elemIcon, charTotem, moves] = await Promise.all([
      kitPromise, loadPortrait(variant), loadImage(theme.icon), charTotemPromise, Promise.all(movePromises),
    ]);
    const kit = Object.fromEntries(kitEntries);
    await document.fonts?.ready;

    const canvas = document.createElement('canvas');
    const scale = preset.scale;
    canvas.width = Math.round(CARD_W * scale);
    canvas.height = Math.round(CARD_H * scale);
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.scale(scale, scale);

    drawBackground(ctx, theme, charTotem);
    drawPanel(ctx, panel, kit, variant);
    drawPortraitFrame(ctx, kit.portraitFrame, theme, 200, 814, 137);
    drawProfile(ctx, variant, theme);
    drawBonusHud(ctx, panel, allocation, variant);
    drawSkills(ctx, kit, moves, loadout, allocation);
    drawLightBlend(ctx, theme);
    drawOuterFrame(ctx);
    drawCornerWeathering(ctx, theme);
    applyFilmPostFX(canvas, preset);
    // 头像本体与底部元素图腾置于最上层，完全不受胶片颗粒与色相差影响
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawPortraitTop(ctx, portrait, elemIcon, 200, 814, 137);
    drawPanelTail(ctx, panel);
    text(ctx, normalizeWatermark(watermark), CARD_W - 28, CARD_H - 27, 15, 'rgba(235,208,152,0.30)', { align: 'right', weight: 600, maxWidth: 460 });
    return canvas;
  }

  function paintSkillSlotBadge(canvas, frameImg, iconImg, move, guest, cssSize) {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const px = Math.max(1, Math.round((cssSize || 58) * dpr));
    if (canvas.width !== px) canvas.width = px;
    if (canvas.height !== px) canvas.height = px;
    const ctx = canvas.getContext('2d');
    const VBOX = 232;
    const s = px / VBOX;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.clearRect(0, 0, VBOX, VBOX);

    if (!move && !guest) {
      const boxW = 136, boxH = 132;
      const bx = (VBOX - boxW) / 2, by = (VBOX - boxH) / 2;
      const well = ctx.createLinearGradient(0, by, 0, by + boxH);
      well.addColorStop(0, '#1b2b44');
      well.addColorStop(1, '#101a2b');
      tile(ctx, bx, by, boxW, boxH, 22, well, 'rgba(214,180,124,0.42)');
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 22);
      ctx.strokeStyle = 'rgba(214,180,124,0.42)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
      text(ctx, '—', VBOX / 2, VBOX / 2, 46, 'rgba(214,180,124,0.72)', { align: 'center', weight: 700 });
      return;
    }

    if (!move && guest) {
      const def = FRAMES.Assist;
      const height = SLOT_FRAME_SIZE;
      const width = height * def.w / def.h;
      const x = VBOX / 2 - width / 2, y = VBOX / 2 - height / 2;
      ctx.save();
      traceAssistHex(ctx, x, y, width, height);
      ctx.clip();
      const well = ctx.createRadialGradient(VBOX / 2, VBOX / 2 - height * 0.08, width * 0.04, VBOX / 2, VBOX / 2, width * 0.50);
      well.addColorStop(0, '#2d3a4f');
      well.addColorStop(1, '#131b28');
      ctx.fillStyle = well;
      ctx.fillRect(x, y, width, height);
      ctx.restore();
      ctx.save();
      ctx.shadowColor = 'rgba(2,7,18,.48)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 5;
      if (frameImg) ctx.drawImage(cleanFrameSprite(frameImg), x, y, width, height);
      else tile(ctx, x, y, width, height, 12, 'rgba(14,25,43,.25)', COLORS.gold);
      ctx.restore();
      text(ctx, '—', VBOX / 2, VBOX / 2, 44, COLORS.quiet, { align: 'center', weight: 700 });
      return;
    }

    const special = !guest && move.type === 'SM';
    const def = guest ? FRAMES.Assist : special ? FRAMES.SM : (FRAMES[move.type] || FRAMES.BB1);
    const [center, centerY] = (guest || special) ? [116, 116] : [112, 118];
    const width = guest ? SLOT_FRAME_SIZE * def.w / def.h : special ? SLOT_FRAME_SIZE : BB_FRAME_SIZE;
    const height = guest || special ? SLOT_FRAME_SIZE : width * def.h / def.w;
    const x = center - width / 2, y = centerY - height / 2;
    const [ox, oy, ow, oh] = def.open;
    const bx = x + (ox / def.w) * width;
    const by = y + (oy / def.h) * height;
    const bw = (ow / def.w) * width;
    const bh = (oh / def.h) * height;
    const holeCx = bx + bw / 2;
    const holeCy = by + bh / 2;

    drawSlotBackdrop(ctx, bx, by, bw, bh, guest || special, guest, guest ? guestElementCode(move) : null, { x, y, w: width, h: height });

    ctx.save();
    ctx.shadowColor = 'rgba(2,7,18,.48)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    if (frameImg) ctx.drawImage(cleanFrameSprite(frameImg), x, y, width, height);
    else tile(ctx, x, y, width, height, 8, 'rgba(14,25,43,.20)', COLORS.gold);
    ctx.restore();

    if (iconImg) drawMoveIcon(ctx, iconImg, holeCx, holeCy, bw, guest ? 'Assist' : special ? 'SM' : 'BB');
  }

  async function renderSkillSlotBadge(canvas, { move = null, guest = false, iconSrc = null, fallbackIconSrc = null, size = 58 } = {}) {
    if (!canvas) return;
    const seq = (canvas._slotRenderSeq = (canvas._slotRenderSeq || 0) + 1);
    const frameKey = guest ? 'Assist' : !move ? null : move.type === 'SM' ? 'SM' : (FRAMES[move.type] ? move.type : 'BB1');
    const framePath = frameKey ? CARD_BASE + KIT_FILES[frameKey] : null;
    const cachedFrame = framePath ? loadedImages.get(framePath) : null;
    const cachedIcon = iconSrc ? loadedImages.get(iconSrc) : null;
    if ((!framePath || cachedFrame) && (!iconSrc || cachedIcon)) {
      paintSkillSlotBadge(canvas, cachedFrame || null, cachedIcon || null, move, guest, size);
      return;
    }
    paintSkillSlotBadge(canvas, cachedFrame || null, null, move, guest, size);
    const [frameImg, iconImg] = await Promise.all([
      framePath ? loadImage(framePath) : null,
      iconSrc ? loadIconWithFallback(iconSrc, fallbackIconSrc) : null,
    ]);
    if (canvas._slotRenderSeq !== seq) return;
    paintSkillSlotBadge(canvas, frameImg, iconImg, move, guest, size);
  }

  function preloadSkillFrames() {
    ['SM', 'BB1', 'BB2', 'BB3', 'Assist'].forEach(key => loadImage(CARD_BASE + KIT_FILES[key]));
  }

  window.renderBuildCard = renderBuildCard;
  window.preloadBuildCardAssets = preloadBuildCardAssets;
  window.renderSkillSlotBadge = renderSkillSlotBadge;
  window.preloadSkillFrames = preloadSkillFrames;
})();

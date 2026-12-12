/* 3:4 配装卡和工作台共用官方招式框与白膜。 */
(function () {
  const CARD_W = 960;
  const CARD_H = 1280;
  // Design pixels shared by thumbnails, clipboard and all download presets.
  const GRID = Object.freeze({
    inset: 36,
    heroTop: 34, heroBottom: 366,
    portraitX: 228, portraitY: 194, portraitRadius: 126,
    identityLeft: 330, identityCenter: 620, cueBase: 290, creditBase: 316,
    keyTop: 374, hudColumns: 5, hudRowHeight: 37,
    skillInset: 27, skillDivider: 464, skillTop: 481, skillRowHeight: 286, skillColumns: 6,
    detailDivider: 778, detailTop: 790, statStep: 56,
  });
  const SKILL_ART_SIZE = 232;
  const SLOT_FRAME_SIZE = 172;
  const BB_FRAME_SIZE = 194;
  const SLOT_ICON_SIZE = 116;
  const SPECIAL_ICON_SIZE = 134;
  const SM_ICON_SCALE = 0.92; // 新金框内径更大，白膜统一收 8% 留白
  const GUEST_ICON_SIZE = 172;
  const GUEST_ART_SCALE = 1.07; // 支援嘉宾白膜与 Assist 框整体略放大
  const PORTRAIT_ZOOM = 1.12;
  const HERO_TOTEM_RADIUS = 164;
  const FONT = '"Noto Sans JP","Noto Sans KR","Noto Sans CJK JP","Noto Sans CJK KR","Noto Sans SC","Noto Sans CJK SC","PingFang SC","Microsoft YaHei","Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui,sans-serif';
  const DEFAULT_WATERMARK_EN = 'SGM Build Optimizer · zxylr.github.io';
  const DEFAULT_WATERMARK_ZH = 'SGM 招式配点优化器 · zxylr.github.io';
  const DEFAULT_WATERMARK_ES = 'Optimizador de builds de SGM · zxylr.github.io';
  const MAX_WATERMARK_CHARS = 28;
  const EXPORT_PRESETS = {
    preview: {
      key: 'preview',
      scale: 480 / CARD_W,  // 480×640 弹窗缩略图
      fast: true,           // 跳过高清头像锐化和胶片后处理，先让预览出现
      caShift: 0,
      grainContrast: 1.08,
      grainSoftLight: 0,
      grainOverlay: 0,
      vignette: 0.18,
    },
    copy: {
      key: 'copy',
      scale: 720 / CARD_H, // 540×720：剪贴板专用的 HD 720P JPG
      caShift: 0,
      grainSoftLight: 0,
      grainOverlay: 0,
      vignette: 0.20,
    },
    light: {
      key: 'light',
      scale: 1,
      fast: true,
    },
    fhd: {
      key: 'fhd',
      scale: 1.5,          // 1440×1920：FHD 2K，PNG 通常 5~8MB，上限 8MB
      caShift: 0.00058,    // 温和径向色相差
      grainContrast: 1.12, // 轻柔胶片颗粒，显著降低 PNG 体积与噪点
      grainSoftLight: 0.14,
      grainOverlay: 0.03,
      vignette: 0.22,
    },
    qhd: {
      key: 'qhd',
      scale: 3,            // 2880×3840：QHD 4K，保留完整分辨率
      caShift: 0.00088,    // 鲜明但干净的径向色相差
      grainContrast: 1.28,
      grainSoftLight: 0.28,
      grainOverlay: 0.06,
      vignette: 0.26,
    },
    uhd: {
      key: 'uhd',
      scale: 6,            // 5760×7680：UHD 8K 原尺寸输出
      caShift: 0.00088,
      grainContrast: 1.28,
      grainSoftLight: 0.28,
      grainOverlay: 0.06,
      vignette: 0.26,
    },
  };
  const grainTileCache = new Map();
  const portraitCrispCache = new WeakMap();
  const caScratchCache = { canvas: null };
  const CARD_BASE = 'data/art/card/';
  const SCENE_BASE = CARD_BASE + 'scenes/';
  const PORTRAIT_BASE = 'data/art/portraits/';
  const ICON_BASE = 'data/icons/';
  const ICON_BASE_HD = 'data/icons-hd/';
  const COLORS = {
    ink: '#eff2fa', soft: '#c1cddd', quiet: '#8fa2bb', accent: '#7df268', gold: '#d6b47c',
    divider: 'rgba(127,159,198,0.22)', warning: '#ffc690', overflow: '#ff7584',
    dimValue: '#6c778e', dimLabel: '#59647b',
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
  const ELEMENT_MATERIALS = {
    water: {
      background: ['#1c4562', '#0d304c', '#092133'],
      ledger: ['#142c42', '#0b1c2f', '#081321'],
      shelf: ['rgba(9,38,56,.84)', 'rgba(12,53,73,.56)', 'rgba(6,23,38,.92)'],
      trim: '#a5ebff',
      corner: 'M1 39 C11 38 4 16 20 8 C29 3 35 7 35 12 C31 7 21 9 17 16 C20 28 34 21 45 15 M9 44 C16 38 13 27 19 23 C30 32 43 19 56 12',
    },
    fire: {
      background: ['#473029', '#311a1c', '#250e15'],
      ledger: ['#2b2023', '#1a121a', '#100d15'],
      shelf: ['rgba(53,22,23,.86)', 'rgba(81,27,26,.56)', 'rgba(33,14,20,.92)'],
      trim: '#ffc189',
      corner: 'M2 45 L13 28 L11 18 L27 6 L22 20 L42 12 L57 15 M12 47 L17 37 L27 32 L25 25 L40 21 L47 17',
    },
    wind: {
      background: ['#214842', '#133b32', '#102824'],
      ledger: ['#182f30', '#0f2124', '#0b151c'],
      shelf: ['rgba(13,42,38,.84)', 'rgba(21,63,49,.54)', 'rgba(9,29,29,.92)'],
      trim: '#baf6da',
      corner: 'M0 44 C22 40 11 18 30 11 C40 7 57 8 73 2 M9 44 C28 30 20 22 38 15 C50 12 62 13 74 8',
    },
    light: {
      background: ['#514235', '#3c321e', '#2c2416'],
      ledger: ['#333024', '#221c16', '#151316'],
      shelf: ['rgba(53,43,24,.82)', 'rgba(90,69,32,.52)', 'rgba(36,28,17,.91)'],
      trim: '#fff1bb',
      corner: 'M2 47 V28 L28 2 H51 M10 45 V33 L33 10 H51 M15 44 L44 15 M22 47 L51 18',
    },
    dark: {
      background: ['#362d51', '#231c3b', '#171225'],
      ledger: ['#261f38', '#181328', '#100e1d'],
      shelf: ['rgba(36,24,56,.84)', 'rgba(54,30,76,.55)', 'rgba(21,15,38,.92)'],
      trim: '#e1bcff',
      corner: 'M0 45 C20 42 11 14 33 9 C45 6 56 8 67 3 M8 41 C25 33 15 19 35 14 C27 26 28 38 40 44',
    },
    neutral: {
      background: ['#4b4f61', '#303444', '#1e212e'],
      ledger: ['#323544', '#222632', '#141720'],
      shelf: ['rgba(40,43,56,.85)', 'rgba(85,89,108,.52)', 'rgba(23,27,39,.92)'],
      trim: '#e7ebf9',
      corner: 'M1 43 Q20 40 28 23 Q40 3 65 2 M9 46 C23 45 32 35 40 22 C47 10 55 10 67 8',
    },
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
    SM:       { w: 140, h: 134, cx: 56.0, cy: 72.0,   size: 86 },
  };
  const FRAMES = {
    BB1: { key: 'BB1', w: 252, h: 205, open: [56, 32, 140, 138] },
    BB2: { key: 'BB2', w: 256, h: 256, open: [57, 57, 142, 140] },
    BB3: { key: 'BB3', w: 256, h: 251, open: [57, 57, 142, 140] },
    SM: { key: 'SM', w: 256, h: 256, open: [38, 36, 180, 180] },
    Assist: { key: 'Assist', w: 223, h: 238, open: [22, 24, 178, 189] },
  };
  const KIT_FILES = {
    BB1: 'BB1.webp', BB2: 'BB2.webp', BB3: 'BB3.webp', SM: 'SM.webp',
    Assist: 'Assist.webp', Power: 'Power.webp', Health: 'Health.webp', portraitFrame: 'PortraitFrame.webp',
  };
  // HD/UHD exports use 2x PNG masters so the browser never has to stretch a
  // 256px frame across a 400px+ draw. Keep the 1x files as fallback.
  const KIT_FILES_HD = {
    BB1: 'hd/BB1.png', BB2: 'hd/BB2.png', BB3: 'hd/BB3.png', SM: 'hd/SM.png',
    Assist: 'hd/Assist.png', Power: 'Power.webp', Health: 'Health.webp', portraitFrame: 'PortraitFrame.webp',
  };
  const LEVEL_BADGE_SOURCE = 'data/art/official/DiamondLevel.png';
  const imageCache = new Map();
  const loadedImages = new Map();
  const iconBoundsCache = new WeakMap();
  const isEN = () => window.SGM_I18N?.lang === 'en';
  const isES = () => window.SGM_I18N?.lang === 'es';
  const isExtra = () => !!window.SGM_LOCALES?.get(window.SGM_I18N?.lang);
  const isIntl = () => isEN() || isES() || isExtra();
  const isLatin = () => isIntl() && !['ja','ko'].includes(window.SGM_I18N?.lang);
  const CARD_ES_TEXT = {
    '暂无头像': 'Sin retrato',
    '等级': 'Nivel',
  };
  const tr = (zh, en) => {
    if (isExtra()) return window.SGM_I18N.t(zh,en);
    if (isES()) return CARD_ES_TEXT[zh] || window.SGM_I18N?.translateText(zh) || en;
    return isEN() ? en : zh;
  };
  const formats = new Map();
  const fmt = {format(value) {
    const key = window.SGM_LOCALES?.langTag(window.SGM_I18N?.lang) || (isES() ? 'es-ES' : isEN() ? 'en-US' : 'zh-CN');
    if (!formats.has(key)) formats.set(key, new Intl.NumberFormat(key, {maximumFractionDigits:1}));
    return formats.get(key).format(value);
  }};
  const signedPercent = value => {
    if (value == null) return '—';
    const n = Number(value);
    const body = `${fmt.format(Math.abs(n))}%`;
    if (n < 0) return `-${body}`;
    return `+${body}`;
  };
  const CARD_STAT_ES = {
    '攻击加成': 'Bono de ataque', '血量加成': 'Bono de salud',
    '攻击': 'Ataque', '生命': 'Salud', '血量': 'Salud', '穿透': 'Perforación', '防御': 'Defensa',
    '准度': 'Precisión', '抗性': 'Resistencia', '元素增益值': 'Bonificación elemental', '元素减益值': 'Penalización elemental',
    '元素增效值': 'Bonificación elemental', '元素减效值': 'Penalización elemental',
    '换人冷却时间': 'Recarga de relevo', '换人冷却': 'Recarga de relevo', '特别招式冷却时间': 'Recarga de mov. especial',
    '格挡效率+': 'Eficacia de bloqueo', '充条率': 'Ganancia de medidor', '暴击率': 'Prob. de crítico',
    '暴击抗性': 'Resistencia a críticos', '暴击伤害': 'Daño crítico', '生命%': 'Salud%',
    '攻击%': 'Ataque%', 'Debuff 抗性': 'Resistencia a efectos negativos', '暴伤': 'Daño crítico',
  };
  const CARD_STAT_EN = {
    '攻击加成': 'ATK bonus', '血量加成': 'HP bonus',
    '攻击': 'Attack', '生命': 'HP', '血量': 'HP', '穿透': 'Piercing', '防御': 'Defense',
    '准度': 'Accuracy', '抗性': 'Resistance', '元素增益值': 'Element Bonus', '元素减益值': 'Element Penalty',
    '元素增效值': 'Element Bonus', '元素减效值': 'Element Penalty',
    '换人冷却时间': 'Tag Cooldown', '换人冷却': 'Tag Cooldown', '特别招式冷却时间': 'Special Cooldown',
    '格挡效率+': 'Block Proficiency', '充条率': 'Meter Gain', '暴击率': 'Crit Rate',
    '暴击抗性': 'Crit Resistance', '暴击伤害': 'Crit Damage', '生命%': 'HP%',
    '攻击%': 'ATK%', 'Debuff 抗性': 'Debuff Resistance', '暴伤': 'Crit Damage',
  };
  const CARD_SHORT_ES = {
    '攻击加成': 'Ataque', '血量加成': 'Salud', 'Debuff 抗性': 'Resistencia',
    '特别招式冷却时间': 'Rec. esp.', '特招冷却': 'Rec. esp.',
    '换人冷却时间': 'Rec. relevo', '换人冷却': 'Rec. relevo',
    '元素增益值': 'Bono elemental', '元素减益值': 'Penal. elemental',
    '暴击抗性': 'Res. críticos',
    '暴击率': 'Prob. crítico', '暴伤': 'Daño crítico',
  };
  const CARD_SHORT_ZH = {
    '攻击加成': '攻击', '血量加成': '生命', 'Debuff 抗性': '抗性',
    '元素增益值': '元素增益', '元素减益值': '元素减益',
    '换人冷却时间': '换人冷却', '特别招式冷却时间': '特招冷却',
  };
  const ALLOC_EN = {
    '攻击加成': 'ATK', '血量加成': 'HP', 'Debuff 抗性': 'Resistance',
    '生命%': 'HP%', '生命': 'HP', '暴击抗性': 'Crit Res',
    '暴伤': 'Crit DMG', '攻击%': 'ATK%', '元素增益值': 'Elem Bonus',
    '元素减益值': 'Elem Penalty', '特别招式冷却时间': 'Sp. CD', '特招冷却': 'Sp. CD',
    '换人冷却时间': 'Tag CD', '换人冷却': 'Tag CD',
  };
  const statLabel = label => isExtra() ? window.SGM_I18N.statName(label) : isES() ? (CARD_STAT_ES[label] || window.SGM_I18N?.statName(label) || label)
    : isEN() ? (CARD_STAT_EN[label] || label) : label;
  function shortStatLabel(label) {
    const local = isExtra()
      ? window.SGM_LOCALES.get(window.SGM_I18N.lang)?.cardShort
      : isES() ? CARD_SHORT_ES : isEN() ? ALLOC_EN : CARD_SHORT_ZH;
    return local?.[label] || statLabel(label);
  }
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
    return Math.abs(stat.value + (stat.overflow || 0) - base) > 1e-6;
  }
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
  function loadImage(src, timeout = 7000) {
    if (imageCache.has(src)) {
      const cached = imageCache.get(src);
      if (loadedImages.has(src) || !timeout) return cached;
      // A slow preload must not make the 480p preview wait for its own longer timeout.
      return new Promise(resolve => {
        const timer = setTimeout(() => resolve(null), timeout);
        cached.then(image => { clearTimeout(timer); resolve(image); });
      });
    }
    const promise = new Promise(resolve => {
      const image = new Image();
      image.decoding = 'async';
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

  async function loadPortrait(variant, timeout = 7000) {
    const ownSrc = `${PORTRAIT_BASE}${variant.ch}/${variant.id}.png`;
    const retryTimeout = Math.min(timeout, 1500);
    let own = PORTRAIT_MISSING.has(`${variant.ch}/${variant.id}`)
      ? null : await loadImage(ownSrc, timeout);
    if (!own && !PORTRAIT_MISSING.has(`${variant.ch}/${variant.id}`)) {
      // A transient 404/timeout should not permanently hide the portrait.
      own = await loadImage(`${ownSrc}?retry=1`, retryTimeout);
    }
    if (own) return { image: own, emblem: false };
    const fallback = PORTRAIT_FALLBACK[variant.ch];
    const fallbackSrc = fallback ? `data/art/official/${fallback}_MasteryIcon.png` : null;
    let emblem = fallbackSrc ? await loadImage(fallbackSrc, timeout) : null;
    if (!emblem && fallbackSrc) emblem = await loadImage(`${fallbackSrc}?retry=1`, retryTimeout);
    return { image: emblem, emblem: true };
  }

  function text(ctx, value, x, y, size, color, {
    align = 'left', weight = 650, maxWidth, shadow = false, strokeColor, strokeWidth = 4, baseline = 'middle',
  } = {}) {
    ctx.save();
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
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

  function chamferPath(ctx, x, y, w, h, cut) {
    const c = Math.max(0, Math.min(cut, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w - c, y);
    ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h - c);
    ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x + c, y + h);
    ctx.lineTo(x, y + h - c);
    ctx.lineTo(x, y + c);
    ctx.closePath();
  }

  function lacquerPanel(ctx, x, y, w, h, colors, { cut = 9, edge, highlight = '#fff4d1', elevated = false } = {}) {
    const bevel = edge || sceneGradient(ctx, x, y, x + w, y + h, [
      [0, 'rgba(246,222,170,.54)'], [.35, 'rgba(202,166,104,.35)'],
      [.70, 'rgba(148,176,214,.22)'], [1, 'rgba(214,178,116,.38)'],
    ]);
    ctx.save();
    if (elevated) {
      ctx.shadowColor = 'rgba(2,4,10,.70)';
      ctx.shadowBlur = 13;
      ctx.shadowOffsetY = 5;
    }
    chamferPath(ctx, x, y, w, h, cut);
    ctx.fillStyle = sceneGradient(ctx, 0, y, 0, y + h, [[0, colors[0]], [.37, colors[1]], [1, colors[2]]]);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.strokeStyle = bevel;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    chamferPath(ctx, x + 2, y + 2, w - 4, h - 4, cut - 1.5);
    ctx.strokeStyle = 'rgba(2,5,12,.78)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.clip();
    ctx.fillStyle = sceneGradient(ctx, x, y, x + w * .70, y + h * .62, [
      [0, 'rgba(255,250,236,.079)'], [.36, 'rgba(218,234,255,.028)'], [.72, 'transparent'],
    ]);
    ctx.fillRect(x, y, w, h);
    const glint = sceneGradient(ctx, x + cut, 0, x + w - cut, 0, [
      [0, 'transparent'], [.48, highlight], [1, 'transparent'],
    ]);
    ctx.globalAlpha = .47;
    line(ctx, x + cut, y + 2.8, x + w - cut, y + 2.8, glint, 1.1);
    ctx.restore();
  }

  function goldLine(ctx, left, right, y, width = 1.2) {
    const metal = sceneGradient(ctx, left, 0, right, 0, [
      [0, 'rgba(221,186,127,.12)'], [.5, 'rgba(244,216,158,.66)'], [1, 'rgba(221,186,127,.12)'],
    ]);
    line(ctx, left, y, right, y, metal, width);
    line(ctx, left, y + 1.3, right, y + 1.3, 'rgba(2,4,10,.64)', .9);
  }

  function facet(ctx, x, y, size, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(size, 0);
    ctx.lineTo(0, size);
    ctx.lineTo(-size, 0);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 5;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = .8;
    ctx.strokeStyle = 'rgba(255,249,232,.42)';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(0, 0);
    ctx.lineTo(-size, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,.45)';
    ctx.fill();
    ctx.restore();
  }

  function glassTrack(ctx, x, y, w, h, ratio, color) {
    tile(ctx, x, y, w, h, 2, '#060a12', 'rgba(220,232,250,.13)');
    for (const mark of [.25, .5, .75]) {
      line(ctx, x + w * mark, y + 1, x + w * mark, y + h - 1, 'rgba(232,243,251,.16)', .8);
    }
    if (ratio <= 0) return;
    const width = Math.max(3, w * ratio);
    const bevel = Math.min(h * .86, width * .38);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + width, y);
    ctx.lineTo(x + width - bevel, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = sceneGradient(ctx, x, y, x + width, y + h, [
      [0, 'rgba(255,255,255,.06)'], [.7, 'rgba(255,255,255,.25)'], [1, 'rgba(255,255,255,.78)'],
    ]);
    ctx.fillRect(x, y, width, h);
    ctx.fillStyle = sceneGradient(ctx, 0, y, 0, y + h * .57, [
      [0, 'rgba(255,255,255,.51)'], [1, 'transparent'],
    ]);
    ctx.fillRect(x, y, width, h * .57);
    ctx.restore();
  }

  function compassSeal(ctx, x, y, radius) {
    ctx.save();
    ctx.translate(x, y);
    for (const [r, alpha] of [[radius, .47], [radius * .72, .25]]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(232,200,138,${alpha})`;
      ctx.lineWidth = .85;
      ctx.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const reach = i % 2 === 0 ? radius : radius * .65;
      ctx.beginPath();
      ctx.moveTo(0, -reach);
      ctx.lineTo(2.3, 0);
      ctx.lineTo(-2.3, 0);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? 'rgba(238,208,148,.57)' : 'rgba(222,188,124,.32)';
      ctx.fill();
      ctx.rotate(Math.PI / 4);
    }
    facet(ctx, 0, 0, 2.5, '#f3deb0');
    ctx.restore();
  }

  function drawTrackedText(ctx, str, x, y, size, color, tracking = 3, { weight = 700, maxWidth = 380, baseline = 'middle', align = 'left' } = {}) {
    if (!str) return;
    ctx.save();
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textBaseline = baseline;
    ctx.textAlign = 'left';
    const chars = Array.from(str);
    let totalW = chars.reduce((s, ch) => s + ctx.measureText(ch).width, 0) + Math.max(0, chars.length - 1) * tracking;
    let effTrack = tracking;
    let effSize = size;
    if (totalW > maxWidth) {
      effTrack = Math.max(0.8, tracking * (maxWidth / totalW));
      totalW = chars.reduce((s, ch) => s + ctx.measureText(ch).width, 0) + Math.max(0, chars.length - 1) * effTrack;
      if (totalW > maxWidth) {
        effSize = Math.max(11, Math.floor(size * (maxWidth / totalW)));
        ctx.font = `${weight} ${effSize}px ${FONT}`;
      }
    }
    ctx.fillStyle = color;
    ctx.shadowColor = 'rgba(2,7,18,0.65)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1.5;
    const finalWidth = chars.reduce((sum, ch) => sum + ctx.measureText(ch).width, 0) + Math.max(0, chars.length - 1) * effTrack;
    let cx = align === 'center' ? x - finalWidth / 2 : x;
    for (const ch of chars) {
      ctx.fillText(ch, cx, y);
      cx += ctx.measureText(ch).width + effTrack;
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

  function alphaBounds({ width, height, data }, minAlpha = 16) {
    let left = width, top = height, right = -1, bottom = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[4 * (y * width + x) + 3] < minAlpha) continue;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
    return right < 0 ? null : { left, top, w: right - left + 1, h: bottom - top + 1 };
  }

  function iconBounds(icon) {
    if (iconBoundsCache.has(icon)) return iconBoundsCache.get(icon);
    const { naturalWidth: width, naturalHeight: height } = icon;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(icon, 0, 0);
    const bounds = alphaBounds(ctx.getImageData(0, 0, width, height));
    iconBoundsCache.set(icon, bounds);
    return bounds;
  }

  function drawMoveIcon(ctx, icon, holeCx, holeCy, holeSize, kind, alignBottom = null) {
    if (!icon || !icon.naturalWidth) return;
    const spec = SPRITE_RING[kind];
    ctx.save();
    ctx.shadowColor = 'rgba(3,8,20,.72)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    const matchesSpec = spec && Math.abs(icon.naturalWidth / icon.naturalHeight - spec.w / spec.h) < 0.015;
    const guestScale = kind === 'Assist' ? GUEST_ART_SCALE : 1;
    if (matchesSpec) {
      // 按比例识别 1× / 2× 官方白膜，统一缩放到同一视觉尺寸。
      const scale = holeSize / spec.size * (kind === 'SM' ? SM_ICON_SCALE : 1);
      ctx.drawImage(icon, 0, 0, icon.naturalWidth, icon.naturalHeight,
        holeCx - spec.cx * scale, holeCy - spec.cy * scale, spec.w * scale, spec.h * scale);
    } else {
      const bounds = iconBounds(icon);
      if (bounds) {
        const { left, top, w, h } = bounds;
        const iconSize = (kind === 'Assist' ? GUEST_ICON_SIZE : kind === 'SM' ? SPECIAL_ICON_SIZE * SM_ICON_SCALE : SLOT_ICON_SIZE) * guestScale;
        const scale = iconSize / Math.max(w, h);
        const width = w * scale, height = h * scale;
        // 嘉宾白膜底边贴住 Assist 内框底边，而不是外框底边。
        const drawY = kind === 'Assist' && Number.isFinite(alignBottom)
          ? alignBottom - height
          : holeCy - height / 2;
        ctx.drawImage(icon, left, top, w, h, holeCx - width / 2, drawY, width, height);
      }
    }
    ctx.restore();
  }

  function sceneGradient(ctx, x0, y0, x1, y1, stops) {
    const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([offset, color]) => gradient.addColorStop(offset, color));
    return gradient;
  }

  function drawElementStage(ctx, theme, scene, charTotem) {
    const x = GRID.inset, y = GRID.heroTop, w = CARD_W - 2 * x, h = GRID.heroBottom - y;
    const [top, , bottom] = ELEMENT_MATERIALS[theme.key].background;
    lacquerPanel(ctx, x, y, w, h, [top, top, bottom], { cut: 11, highlight: ELEMENT_MATERIALS[theme.key].trim });
    ctx.save();
    chamferPath(ctx, x + 3, y + 3, w - 6, h - 6, 8);
    ctx.clip();
    if (scene) {
      const crop = Math.min(scene.width, scene.height * w / h);
      ctx.drawImage(scene, 0, 0, crop, scene.height, x, y, w, h);
    }
    ctx.fillStyle = sceneGradient(ctx, x, 0, x + w, 0, [
      [0, 'rgba(5,11,19,.12)'], [.27, 'transparent'], [.60, 'rgba(5,11,19,.60)'], [1, 'rgba(5,11,19,.68)'],
    ]);
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = sceneGradient(ctx, 0, y, 0, y + h, [
      [0, 'rgba(4,9,16,.20)'], [.63, 'transparent'], [1, 'rgba(4,9,16,.57)'],
    ]);
    ctx.fillRect(x, y, w, h);
    if (charTotem) {
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = .145;
      const heroY = (GRID.heroTop + GRID.heroBottom) / 2;
      const radius = HERO_TOTEM_RADIUS;
      ctx.drawImage(charTotem, GRID.identityCenter - radius, heroY - radius, radius * 2, radius * 2);
    }
    ctx.restore();
  }

  function drawElementTrim(ctx, theme, height) {
    const material = ELEMENT_MATERIALS[theme.key];
    const corner = new Path2D(material.corner);
    for (const [x, y, sx, sy] of [[21,21,1,1],[CARD_W-21,21,-1,1],
      [21,height-21,1,-1],[CARD_W-21,height-21,-1,-1]]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sx, sy);
      ctx.lineJoin = 'round';
      ctx.globalAlpha = .64;
      ctx.strokeStyle = '#080e16';
      ctx.lineWidth = 4.8;
      ctx.stroke(corner);
      ctx.strokeStyle = material.trim;
      ctx.lineWidth = 1.9;
      ctx.stroke(corner);
      ctx.restore();
    }
  }

  function drawTotemField(ctx, charTotem, { top = 0, bottom = CARD_H, opacity = .108 } = {}) {
    if (!charTotem) return;
    const stepX = 108, stepY = 104, iconSize = 64;
    const angle = -.36, cos = Math.cos(angle), sin = Math.sin(angle);
    const reach = Math.hypot(CARD_W, CARD_H) / 2 + Math.max(stepX, stepY) * 1.5;
    const cols = Math.ceil(reach / stepX), rows = Math.ceil(reach / stepY);
    const heroY = (GRID.heroTop + GRID.heroBottom) / 2;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, CARD_W, bottom - top);
    ctx.clip();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = opacity;
    ctx.translate(CARD_W / 2, CARD_H / 2);
    ctx.rotate(angle);
    for (let row = -rows; row <= rows; row++) {
      const y = row * stepY;
      const offset = (row & 1) ? stepX / 2 : 0;
      for (let col = -cols; col <= cols; col++) {
        const x = col * stepX + offset;
        const wx = CARD_W / 2 + x * cos - y * sin;
        const wy = CARD_H / 2 + x * sin + y * cos;
        if (wx < -iconSize || wx > CARD_W + iconSize || wy < top - iconSize || wy > bottom + iconSize) continue;
        if (Math.hypot(wx - GRID.identityCenter, wy - heroY) < HERO_TOTEM_RADIUS + iconSize * .85) continue;
        ctx.drawImage(charTotem, x - iconSize / 2, y - iconSize / 2, iconSize, iconSize);
      }
    }
    ctx.restore();
  }

  function drawBackground(ctx, theme, charTotem, scene, height) {
    const [top, middle, bottom] = ELEMENT_MATERIALS[theme.key].background;
    ctx.fillStyle = sceneGradient(ctx, 0, 0, 0, height, [[0, top], [.49, middle], [1, bottom]]);
    ctx.fillRect(0, 0, CARD_W, height);

    drawElementStage(ctx, theme, scene, charTotem);
    drawTotemField(ctx, charTotem, { bottom: height });
  }

  function drawOuterFrame(ctx, theme, H) {
    const W = CARD_W;
    const o = 3;   // 外缘起点
    const t = 13;  // 金属斜面厚度
    const i = o + t; // 16

    const GEM_PALETTE = {
      water:   { hi: '#e8fbff', mid: '#38bdf8', deep: '#0e4a7a', glow: 'rgba(56,189,248,0.55)' },
      wind:    { hi: '#ecfff3', mid: '#34d399', deep: '#0d5434', glow: 'rgba(52,211,153,0.55)' },
      fire:    { hi: '#fff1e8', mid: '#fb7185', deep: '#7c1d28', glow: 'rgba(251,113,133,0.55)' },
      light:   { hi: '#fffde6', mid: '#facc15', deep: '#785208', glow: 'rgba(250,204,21,0.55)' },
      dark:    { hi: '#f6edff', mid: '#a855f7', deep: '#461b73', glow: 'rgba(168,85,247,0.55)' },
      neutral: { hi: '#ffffff', mid: '#cbd5e1', deep: '#475569', glow: 'rgba(203,213,225,0.50)' },
    };
    const gem = GEM_PALETTE[theme?.key] || GEM_PALETTE.light;

    ctx.save();
    // 1. 金属框向卡片内凹投射的多层环境光遮蔽投影（严格控制在 34px 以内，绝不侵入 35px 内景校验区）
    const topShade = ctx.createLinearGradient(0, i, 0, i + 18);
    topShade.addColorStop(0, 'rgba(2,4,10,0.82)');
    topShade.addColorStop(0.45, 'rgba(2,4,10,0.34)');
    topShade.addColorStop(1, 'rgba(2,4,10,0)');
    ctx.fillStyle = topShade;
    ctx.fillRect(i, i, W - i * 2, 18);

    const leftShade = ctx.createLinearGradient(i, 0, i + 16, 0);
    leftShade.addColorStop(0, 'rgba(2,4,10,0.72)');
    leftShade.addColorStop(0.48, 'rgba(2,4,10,0.28)');
    leftShade.addColorStop(1, 'rgba(2,4,10,0)');
    ctx.fillStyle = leftShade;
    ctx.fillRect(i, i, 16, H - i * 2);

    const rightShade = ctx.createLinearGradient(W - i, 0, W - i - 16, 0);
    rightShade.addColorStop(0, 'rgba(2,4,10,0.68)');
    rightShade.addColorStop(0.48, 'rgba(2,4,10,0.24)');
    rightShade.addColorStop(1, 'rgba(2,4,10,0)');
    ctx.fillStyle = rightShade;
    ctx.fillRect(W - i - 16, i, 16, H - i * 2);

    const botShade = ctx.createLinearGradient(0, H - i, 0, H - i - 18);
    botShade.addColorStop(0, 'rgba(2,4,10,0.76)');
    botShade.addColorStop(0.45, 'rgba(2,4,10,0.30)');
    botShade.addColorStop(1, 'rgba(2,4,10,0)');
    ctx.fillStyle = botShade;
    ctx.fillRect(i, H - i - 18, W - i * 2, 18);

    // 2. 四面 45° 斜切 24K 拉丝锻金倒角
    const gTop = ctx.createLinearGradient(0, o, W, i);
    gTop.addColorStop(0.00, '#fff8dc');
    gTop.addColorStop(0.14, '#e6be68');
    gTop.addColorStop(0.32, '#fff5cc');
    gTop.addColorStop(0.52, '#d5a347');
    gTop.addColorStop(0.70, '#fae09e');
    gTop.addColorStop(0.88, '#b8832d');
    gTop.addColorStop(1.00, '#85581b');
    ctx.beginPath();
    ctx.moveTo(o, o); ctx.lineTo(W - o, o);
    ctx.lineTo(W - i, i); ctx.lineTo(i, i);
    ctx.closePath();
    ctx.fillStyle = gTop;
    ctx.fill();

    const gLeft = ctx.createLinearGradient(o, 0, i, H);
    gLeft.addColorStop(0.00, '#fce7ad');
    gLeft.addColorStop(0.24, '#c8943c');
    gLeft.addColorStop(0.48, '#f5d98e');
    gLeft.addColorStop(0.76, '#a97426');
    gLeft.addColorStop(1.00, '#724914');
    ctx.beginPath();
    ctx.moveTo(o, o); ctx.lineTo(i, i);
    ctx.lineTo(i, H - i); ctx.lineTo(o, H - o);
    ctx.closePath();
    ctx.fillStyle = gLeft;
    ctx.fill();

    const gRight = ctx.createLinearGradient(W - i, 0, W - o, H);
    gRight.addColorStop(0.00, '#bd8935');
    gRight.addColorStop(0.32, '#694112');
    gRight.addColorStop(0.58, '#9d6d28');
    gRight.addColorStop(0.82, '#53320d');
    gRight.addColorStop(1.00, '#3c2207');
    ctx.beginPath();
    ctx.moveTo(W - o, o); ctx.lineTo(W - o, H - o);
    ctx.lineTo(W - i, H - i); ctx.lineTo(W - i, i);
    ctx.closePath();
    ctx.fillStyle = gRight;
    ctx.fill();

    const gBot = ctx.createLinearGradient(0, H - i, W, H - o);
    gBot.addColorStop(0.00, '#80551b');
    gBot.addColorStop(0.28, '#462a0b');
    gBot.addColorStop(0.56, '#966826');
    gBot.addColorStop(0.80, '#50300d');
    gBot.addColorStop(1.00, '#331d06');
    ctx.beginPath();
    ctx.moveTo(o, H - o); ctx.lineTo(i, H - i);
    ctx.lineTo(W - i, H - i); ctx.lineTo(W - o, H - o);
    ctx.closePath();
    ctx.fillStyle = gBot;
    ctx.fill();

    // 3. 金属表面微抛光高光脊与内外暗槽
    const mid = o + t * 0.46;
    const ridgeOuter = o + 2.2;
    const ridgeInner = i - 2.2;

    ctx.strokeStyle = '#090603';
    ctx.lineWidth = 2.8;
    ctx.strokeRect(o, o, W - o * 2, H - o * 2);

    ctx.strokeStyle = '#140c04';
    ctx.lineWidth = 2.2;
    ctx.strokeRect(i, i, W - i * 2, H - i * 2);

    ctx.beginPath();
    ctx.moveTo(ridgeOuter, H - ridgeOuter);
    ctx.lineTo(ridgeOuter, ridgeOuter);
    ctx.lineTo(W - ridgeOuter, ridgeOuter);
    ctx.strokeStyle = 'rgba(255,250,230,0.44)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(mid, H - mid);
    ctx.lineTo(mid, mid);
    ctx.lineTo(W - mid, mid);
    ctx.strokeStyle = 'rgba(255,250,224,0.88)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(W - mid, mid);
    ctx.lineTo(W - mid, H - mid);
    ctx.lineTo(mid, H - mid);
    ctx.strokeStyle = 'rgba(255,222,150,0.38)';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(ridgeInner, H - ridgeInner);
    ctx.lineTo(W - ridgeInner, H - ridgeInner);
    ctx.lineTo(W - ridgeInner, ridgeInner);
    ctx.strokeStyle = 'rgba(255,232,175,0.28)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(235,204,142,0.34)';
    ctx.lineWidth = 1.1;
    ctx.strokeRect(i + 6, i + 6, W - (i + 6) * 2, H - (i + 6) * 2);

    // 4. 四角 90×90px 放射金扇包角 + 切面元素宝石（严格裁切在距边 34px 以内，确保双框内景像素零差异）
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

      // 安全剪裁域：保证所有放射扇片与阴影绝不越过 (31, 31)（即画布坐标 34px < 35px）
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(90, 0);
      ctx.lineTo(90, 20);
      ctx.lineTo(31, 20);
      ctx.lineTo(31, 31);
      ctx.lineTo(20, 31);
      ctx.lineTo(20, 90);
      ctx.lineTo(0, 90);
      ctx.closePath();
      ctx.clip();

      // 90×90px 阶梯放射金扇包角主体
      const cg = ctx.createLinearGradient(0, 0, 82, 82);
      cg.addColorStop(0.00, '#fff9de');
      cg.addColorStop(0.28, '#ecc46a');
      cg.addColorStop(0.62, '#c08b32');
      cg.addColorStop(1.00, '#5e3a10');
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(88, 0);
      ctx.lineTo(74, 15.5);
      ctx.lineTo(44, 15.5);
      ctx.lineTo(34, 21.5);
      ctx.lineTo(28.5, 28.5);
      ctx.lineTo(21.5, 34);
      ctx.lineTo(15.5, 44);
      ctx.lineTo(15.5, 74);
      ctx.lineTo(0, 88);
      ctx.closePath();
      ctx.fillStyle = cg;
      ctx.fill();
      ctx.lineWidth = 1.7;
      ctx.strokeStyle = '#140c04';
      ctx.stroke();

      // 放射金扇刻纹（从角心发散的 Art Deco 扇骨高光与暗槽）
      const fanAngles = [0.12, 0.28, 0.48, 0.785, 1.09, 1.29, 1.45];
      for (const ang of fanAngles) {
        const len = (ang < 0.35 || ang > 1.22) ? 74 : 33;
        const x1 = 10 + Math.cos(ang) * 7;
        const y1 = 10 + Math.sin(ang) * 7;
        const x2 = 10 + Math.cos(ang) * len;
        const y2 = 10 + Math.sin(ang) * len;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = 'rgba(20,11,3,0.48)';
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x1 + 0.8, y1 - 0.8);
        ctx.lineTo(x2 + 0.8, y2 - 0.8);
        ctx.strokeStyle = 'rgba(255,250,228,0.62)';
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }

      // 阶梯翼端亮金高光棱线
      ctx.beginPath();
      ctx.moveTo(2.6, 80); ctx.lineTo(2.6, 2.6); ctx.lineTo(80, 2.6);
      ctx.strokeStyle = 'rgba(255,252,238,0.84)';
      ctx.lineWidth = 1.3;
      ctx.stroke();

      // 翼端微浮雕金钉
      for (const [rx, ry] of [[56, 7.5], [7.5, 56]]) {
        const rv = ctx.createRadialGradient(rx - 1, ry - 1, 0.3, rx, ry, 2.8);
        rv.addColorStop(0, '#fffbe8');
        rv.addColorStop(0.55, '#d4a042');
        rv.addColorStop(1, '#3a2208');
        ctx.beginPath();
        ctx.arc(rx, ry, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = rv;
        ctx.fill();
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = '#140c04';
        ctx.stroke();
      }

      // 角心镶嵌切面元素宝石（菱形多切面 + 金托座 + 高光面）
      const gx = 13.5, gy = 13.5, gr = 7.2;
      // 宝石金托座
      ctx.beginPath();
      ctx.moveTo(gx, gy - gr - 2);
      ctx.lineTo(gx + gr + 2, gy);
      ctx.lineTo(gx, gy + gr + 2);
      ctx.lineTo(gx - gr - 2, gy);
      ctx.closePath();
      ctx.fillStyle = '#1b1106';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = '#f5d98e';
      ctx.stroke();

      // 四象限切面（左上受光最亮、右上/左下中调、右下深邃）
      const facets = [
        [[gx, gy - gr], [gx, gy], [gx - gr, gy], gem.hi],
        [[gx, gy - gr], [gx + gr, gy], [gx, gy], gem.mid],
        [[gx - gr, gy], [gx, gy], [gx, gy + gr], gem.mid],
        [[gx, gy], [gx + gr, gy], [gx, gy + gr], gem.deep],
      ];
      for (const [p1, p2, p3, col] of facets) {
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.lineTo(p3[0], p3[1]);
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.fill();
      }
      // 宝石台面反光菱心
      const tr = gr * 0.42;
      ctx.beginPath();
      ctx.moveTo(gx, gy - tr);
      ctx.lineTo(gx + tr, gy);
      ctx.lineTo(gx, gy + tr);
      ctx.lineTo(gx - tr, gy);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.52)';
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // The main facets stay colorless; only the isolated dispersion pockets
  // pick up the element. The same fixed cuts are used at every export size.
  const DIAMOND_FIRE = {
    water: [
      ['#377cfa','#8bbcff','#69ecff','#457cee'],
      ['#7ae2f8','#39cde9','#416ce1','#b1efff'],
      ['#4baeff','#5163d8','#b8d1ff','#8179ef'],
      ['#518cf8','#89ccff','#a8eeff','#4dadd7'],
    ],
    wind: [
      ['#40c874','#a5ef78','#a9ffc4','#5cdc8f'],
      ['#63ddab','#3bb682','#40a875','#a9f5d1'],
      ['#bde25b','#e9f49a','#e4ba68','#70c34e'],
      ['#72cd51','#bff784','#9dffe0','#48bc81'],
    ],
    fire: [
      ['#ec4d5a','#ff9580','#ffbf69','#f86761'],
      ['#ffad59','#f16d42','#e84f56','#ffd791'],
      ['#f85162','#ff8d96','#ffcc83','#cc5489'],
      ['#ff744d','#ffba76','#ffe6a7','#e45c75'],
    ],
    light: [
      ['#f2c747','#fff399','#ffd56a','#e9ae40'],
      ['#ffdd70','#f0b747','#e4a54d','#fff4b7'],
      ['#e8b652','#ffd786','#fff0b8','#e7c18d'],
      ['#f3cb67','#fff2a4','#fff9cf','#e6ac52'],
    ],
    dark: [
      ['#9855e7','#ca9cff','#e4bbff','#7d68e9'],
      ['#936de7','#c47cdf','#7655c2','#d6b0fb'],
      ['#bf6de2','#db91ea','#ac80ff','#ad65c7'],
      ['#7e70ec','#a99aff','#bea1fb','#9654d3'],
    ],
    neutral: [
      ['#8972f8','#b5a2ff','#4ecfe4','#6d8cff'],
      ['#79dfd3','#56c6f0','#3879bf','#98ebdf'],
      ['#f88368','#ffba74','#fff1ab','#e29bab'],
      ['#677bf0','#99baff','#91e3e9','#b39ce9'],
    ],
  };

  function drawDiamondPrismFrame(ctx, theme, H) {
    const W = CARD_W;
    const oct = (r, c) => [[r+c,r],[W-r-c,r],[W-r,r+c],[W-r,H-r-c],
      [W-r-c,H-r],[r+c,H-r],[r,H-r-c],[r,r+c]];
    const mix = (a,b,t) => [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t];
    function contour(points) {
      ctx.moveTo(...points[0]); for (let i=1; i<points.length; i++) ctx.lineTo(...points[i]);
      ctx.closePath();
    }
    function face(points, color) {
      ctx.beginPath(); contour(points); ctx.fillStyle = color; ctx.fill();
    }
    function edge(points, color, width, close = false) {
      ctx.beginPath(); ctx.moveTo(...points[0]);
      for (let i=1; i<points.length; i++) ctx.lineTo(...points[i]);
      if (close) ctx.closePath(); ctx.strokeStyle=color; ctx.lineWidth=width; ctx.stroke();
    }
    function tint(a, b, stops) {
      const g=ctx.createLinearGradient(...a,...b);
      for (const [t,color] of stops) g.addColorStop(t,color);
      return g;
    }
    function ringClip(outer,inner) {
      ctx.beginPath(); contour(outer); contour(inner); ctx.clip('evenodd');
    }
    ctx.save();
    try {
      // No inherited screening, blur or shadow may escape into the face of the card.
      ctx.globalCompositeOperation='source-over'; ctx.globalAlpha=1;
      ctx.shadowBlur=0; ctx.shadowColor='transparent';
      ctx.lineJoin='miter'; ctx.lineCap='butt';
      // Replace the finished v82 rim only; pixels outside this clip (including
      // the original inset shadows, artwork and layout) are left untouched.
      const seat=oct(1.4,5), inside=oct(25,17);
      const outer=oct(3.7,7), inner=oct(18.65,19.5);
      ringClip([[0,0],[W,0],[W,H],[0,H]],inside);
      ctx.fillStyle='#111c2a';
      ctx.fillRect(0,0,W,H);
      edge(seat,'#050a12',2.3,true);
      edge(outer,'#697e95',2.4,true);
      edge(inner,'#aebfd0',1.55,true);
      // Clear crown / dark pavilion / culet return. Occasional transparent faces pick
      // up the actual print behind the setting rather than making a solid silver rail.
      const stones=['#151e2a','#293746','#435466','#647586','#8898a6','#b0bfcc','#d4dfe5','#edf4f5','#fffef8'];
      const glass=['rgba(172,193,204,.38)','rgba(210,224,230,.48)','rgba(118,143,158,.42)'];
      const flash = DIAMOND_FIRE[theme.key] || DIAMOND_FIRE.neutral;
      // Quantized colour changes at facet boundaries only. A quiet neutral gap
      // separates neighbouring fire pockets; nothing ramps around the perimeter.
      const pockets={0:[[.075,.082,0],[.60,.067,2]],2:[[.36,.07,3],[.86,.068,1]],
        4:[[.095,.085,2],[.67,.075,0]],6:[[.61,.082,1]]};
      const widths=[57,31,65,43,51,34,69,45,39,61,47];
      for (let k=0;k<8;k++) {
        const j=(k+1)%8,A=outer[k],B=outer[j],D=inner[k],C=inner[j];
        const p=(u,v)=>mix(mix(A,B,u),mix(D,C,u),v);
        const length=Math.hypot(B[0]-A[0],B[1]-A[1]);
        const corner=(k%2)===1, sun=k===0 || k===6 || k===7;
        // A dark diaphanous undercut also conceals subpixel seams between shared faces.
        face([A,B,C,D],sun?'rgba(64,82,98,.69)':'rgba(41,57,70,.75)');
        let count=corner?1:Math.max(1,Math.round(length/50));
        const band=Array.from({length:count},(_,i)=>widths[(i+3*k)%widths.length]);
        const total=band.reduce((a,b)=>a+b,0);
        let summed=0;
        for (let i=0;i<count;i++) {
          const lo=summed/total; summed+=band[i]; const hi=summed/total;
          const q=(x,y)=>p(lo+(hi-lo)*x,y);
          const n=(i*37+k*19+i*i*3)%23, bias=sun?1:0;
          const a=q(0,0),b=q(1,0),c=q(1,1),d=q(0,1);
          // Shared left/right breaks are sampled from the same index on adjacent cuts.
          const joint=z=>.43+((z*17+k*3)%9)*.019;
          const lm=q(0,joint(i)),rm=q(1,joint(i+1));
          const skew=(n%3-1)*.061;
          const kite=n%4===0;
          const tl=q((kite ? .19 : .12)+skew,.18+(n%4)*.048),tr=q((kite ? .68 : .86)+skew,.22+((n+2)%5)*.034);
          const bl=q((kite ? .36 : .22)-skew,.68+(n%3)*.055),br=q((kite ? .80 : .73)-skew,.67+((n+1)%3)*.065);
          const u=(lo+hi)*.5;
          const pocket=(pockets[k]||[]).find(([pos,r])=>Math.abs(pos-u)<r);
          const hue=pocket && flash[pocket[2]];
          // Planes reflect different parts of one directional environment: even
          // a very dark facet supports nearby brilliance. Reserve pure white.
          const key=stones[Math.min(8,5+bias+(n%3))],shade=stones[1+(n%3)],
            mid=stones[Math.min(7,3+bias+(n%3))], dark=stones[n%2];
          face([a,b,tr,tl],hue?hue[(i+1)%4]:key);
          face([a,tl,lm],n%4===0?stones[7]:mid);
          face([lm,tl,bl],shade);
          face([lm,bl,d],n%4===1?glass[n%3]:stones[4+(n%2)]);
          face([d,bl,br,c],hue && n%3!==1?hue[(i+3)%4]:(n%4===2?stones[7]:shade));
          face([c,br,rm],key);
          face([rm,br,tr],dark);
          face([rm,tr,b],n%3===0?glass[n%3]:mid);
          // A single internal reflection bends across the long table. Both its ends
          // stay within that facet; this is neither a perimeter wash nor rainbow foil.
          let table;
          if(k===0 && lo<.065 && hi>=.065) {
            const focus=mix(tl,tr,.42);
            table=tint(focus,mix(bl,br,.52),[[0,'#ffffff'],[.32,'#fbfeff'],[.38,'#cbf2ff'],[.78,'#8671ed'],[1,stones[1]]]);
          } else if(hue) table=tint(tl,br,[[0,stones[7]],[.22,hue[i%4]],[1,hue[(i+1)%4]]]);
          else if(n%5===0) table=glass[n%3];
          else table=tint(tl,br,[[0,stones[Math.min(8,4+bias+(n%3))]],[.55,mid],[1,stones[2+n%4]]]);
          face([tl,tr,br,bl],table);
          if((n%3)===0 || corner) edge([tl,tr],sun?'rgba(255,255,251,.82)':'rgba(235,249,255,.60)',.7);
        }
        // A short tapered highlight on a facet edge, not an extraneous star sticker.
        for (const [s,focal,half] of [[0,.064,.026],[6,.62,.013],[4,.086,.012]]) {
          if(s!==k) continue;
          const cap=q=>p(q,.21);
          face([cap(focal-half),p(focal,.12),cap(focal+half),p(focal,.32)],'#fffefb');
          edge([cap(focal-half*.48),cap(focal+half*.60)],'#ffffff',1);
        }
      }
      edge(outer,'rgba(230,242,248,.76)',.95,true);
      edge(inner,'rgba(210,231,241,.64)',.8,true);
    } finally { ctx.restore(); }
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

  function drawPortraitStageLight(ctx, theme) {
    const { holeX, holeY, holeR } = portraitGeometry(GRID.portraitX, GRID.portraitY, GRID.portraitRadius);
    const { inset: x, heroTop: y, heroBottom } = GRID;
    ctx.save();
    chamferPath(ctx, x + 3, y + 3, CARD_W - 2 * x - 6, heroBottom - y - 6, 8);
    ctx.clip();
    ctx.translate(holeX, holeY);

    const auraRadius = holeR * 1.86;
    const aura = ctx.createRadialGradient(0, 0, holeR * .84, 0, 0, auraRadius);
    aura.addColorStop(0, 'transparent');
    aura.addColorStop(.43, theme.keyLight[0]);
    aura.addColorStop(.71, theme.keyLight[1]);
    aura.addColorStop(1, 'transparent');
    ctx.fillStyle = aura;
    ctx.fillRect(-auraRadius, -auraRadius, auraRadius * 2, auraRadius * 2);

    // The original starburst sits behind the petal frame and follows its opening.
    const rayCount = 32, inner = holeR * .96;
    for (let i = 0; i < rayCount; i++) {
      const major = i % 2 === 0;
      const outer = holeR * (major ? 1.84 : 1.56);
      const halfWidth = major ? 4.2 : 2.1;
      ctx.save();
      ctx.rotate(i * Math.PI * 2 / rayCount);
      ctx.globalAlpha = major ? .65 : .37;
      ctx.fillStyle = sceneGradient(ctx, 0, -inner, 0, -outer,
        [[0, theme.nameGrad[0]], [.55, theme.keyLight[0]], [1, 'transparent']]);
      ctx.beginPath();
      ctx.moveTo(-halfWidth, -inner);
      ctx.lineTo(0, -outer);
      ctx.lineTo(halfWidth, -inner);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const innerRing = holeR * 1.17, outerRing = holeR * 1.34;
    const rim = sceneGradient(ctx, -innerRing, -innerRing, innerRing, innerRing, [
      [0, theme.nameGrad[0]], [.38, '#f6dba4'], [.72, theme.keyLight[0]], [1, theme.border],
    ]);
    for (const [radius, width, opacity] of [[innerRing, 2, .76], [outerRing, 1.1, .60]]) {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.strokeStyle = rim;
      ctx.lineWidth = width;
      ctx.globalAlpha = opacity;
      ctx.stroke();
    }
    ctx.globalAlpha = .72;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      facet(ctx, dx * outerRing, dy * outerRing, 3, '#f6dba4');
    }
    ctx.restore();
  }

  function drawPortraitFrame(ctx, frame, theme, cx, cy, radius) {
    const { frameSize, fx, fy, holeX, holeY, holeR } = portraitGeometry(cx, cy, radius);
    ctx.save();
    // 柔和大气元素光晕
    const glow = ctx.createRadialGradient(holeX, holeY, 18, holeX, holeY, radius * 1.68);
    glow.addColorStop(0.00, theme.glow);
    glow.addColorStop(0.55, 'rgba(0,0,0,0.08)');
    glow.addColorStop(1.00, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - radius * 1.72, cy - radius * 1.72, radius * 3.44, radius * 3.44);

    // 浮雕底槽环境光遮蔽暗环，让头像框呈现真实实体厚度
    const ao = ctx.createRadialGradient(holeX, holeY + 5, holeR * 0.88, holeX, holeY + 5, holeR * 1.24);
    ao.addColorStop(0.0, 'rgba(2,4,10,0.72)');
    ao.addColorStop(0.65, 'rgba(2,4,10,0.28)');
    ao.addColorStop(1.0, 'rgba(2,4,10,0)');
    ctx.fillStyle = ao;
    ctx.beginPath();
    ctx.arc(holeX, holeY + 5, holeR * 1.24, 0, Math.PI * 2);
    ctx.fill();

    // 头像内井深邃釉质底色
    ctx.beginPath();
    ctx.arc(holeX, holeY, holeR + 1, 0, Math.PI * 2);
    const well = ctx.createRadialGradient(holeX, holeY - holeR * .24, 8, holeX, holeY, holeR);
    well.addColorStop(0, theme.well[0]);
    well.addColorStop(0.75, theme.well[1]);
    well.addColorStop(1, '#050810');
    ctx.fillStyle = well;
    ctx.fill();

    ctx.shadowColor = 'rgba(2,6,16,.78)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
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

  function portraitImageRect(portrait, { holeX, holeY, holeR }) {
    if (!portrait.image) return null;
    if (portrait.emblem) {
      const size = holeR * 1.45 * PORTRAIT_ZOOM;
      return { x: holeX - size / 2, y: holeY - size / 2, w: size, h: size };
    }
    const spec = SPRITE_RING.portrait;
    const scale = holeR / spec.r;
    return {
      x: holeX - spec.cx * scale, y: holeY - spec.cy * scale,
      w: portrait.image.naturalWidth * scale, h: portrait.image.naturalHeight * scale,
    };
  }

  function portraitOverhang(portrait, rect) {
    if (!rect || rect.y >= 0) return 0;
    const bounds = iconBounds(portrait.image);
    return bounds ? Math.max(0, -rect.y - bounds.top * rect.h / portrait.image.naturalHeight) : 0;
  }

  function drawPortraitElement(ctx, elemIcon, { holeX, holeY, holeR }) {
    if (!elemIcon) return;
    const badgeSize = 46;
    // 元素图腾挂在头像正下方，居中对称。
    const bx = holeX, by = holeY + holeR * 1.12;
    ctx.save();
    ctx.shadowColor = 'rgba(2,7,18,.84)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.drawImage(elemIcon, bx - badgeSize / 2, by - badgeSize / 2, badgeSize, badgeSize);
    ctx.restore();
  }

  function drawPortraitTop(ctx, portrait, geometry, rect, fast, headroom) {
    if (!rect) {
      text(ctx, tr('暂无头像', 'No portrait'), geometry.holeX, geometry.holeY, 28, COLORS.soft, { align: 'center' });
      return;
    }
    const { x, y, w, h } = rect;
    const scale = ctx.getTransform().a;
    const sprite = fast || portrait.emblem ? portrait.image : upscaleCrispPortrait(portrait.image, w * scale, h * scale);

    ctx.save();
    if (headroom > 0) {
      ctx.beginPath();
      ctx.rect(0, 0, CARD_W, CARD_H - headroom);
      ctx.clip();
    }
    ctx.shadowColor = 'rgba(4,9,22,.74)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.drawImage(sprite, x, y, w, h);
    ctx.restore();

    // Keep the contact shadow inside the card; only the portrait enters the transparent area.
    if (headroom > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, -headroom, CARD_W, headroom);
      ctx.clip();
      ctx.drawImage(sprite, x, y, w, h);
      ctx.restore();
    }
  }

  function tintLevelBadge(badge, theme) {
    const canvas = document.createElement('canvas');
    const w = canvas.width = badge.naturalWidth, h = canvas.height = badge.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(badge, 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = sceneGradient(ctx, 0, 0, w, h, [
      [0, theme.nameGrad[0]], [.36, ELEMENT_MATERIALS[theme.key].trim], [1, theme.border],
    ]);
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(badge, 0, 0);
    return canvas;
  }

  function drawLevelFrame(ctx, badge, theme, y) {
    const x = GRID.identityCenter, size = 50, radius = size / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(2,6,15,.75)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    if (badge) ctx.drawImage(tintLevelBadge(badge, theme), x - radius, y - radius, size, size);
    else lacquerPanel(ctx, x - radius, y - radius, size, size, [theme.well[0], theme.well[1], '#050810'], {
      cut: 14, edge: theme.border, highlight: theme.nameGrad[0],
    });
    ctx.restore();
    text(ctx, tr('等级', 'Level'), x - radius - 11, y, 18, COLORS.soft, {
      align: 'right', maxWidth: 112, weight: 700, shadow: true,
    });
    text(ctx, '60', x, y, 25, COLORS.ink, { align: 'center', weight: 850, shadow: true });
    text(ctx, '/ 60', x + radius + 10, y, 20, COLORS.soft, { weight: 730, shadow: true });
  }

  function drawSubtitle(ctx, subtitle, theme, y) {
    const x = GRID.identityCenter;
    if (subtitle) {
      const size = 14, tracking = isLatin() ? 2 : 3.8;
      drawTrackedText(ctx, subtitle, x, y, size, '#f0daac', tracking, { align: 'center', maxWidth: 316 });
      ctx.save();
      ctx.font = `700 ${size}px ${FONT}`;
      const width = Math.min(316, ctx.measureText(subtitle).width + (Array.from(subtitle).length - 1) * tracking);
      ctx.restore();
      for (const dir of [-1, 1]) {
        const start = x + dir * (width / 2 + 13), end = start + dir * 57;
        const metal = sceneGradient(ctx, start, 0, end, 0, [
          [0, '#fae2a6'], [.46, 'rgba(236,204,142,.68)'], [1, 'transparent'],
        ]);
        line(ctx, start, y - 2, end, y - 2, metal, 1.6);
        line(ctx, start, y + 2, start + dir * 36, y + 2, metal, 1.1);
        line(ctx, start, y - 2, start, y + 2, '#f5da9d', 1);
      }
    }
    const rule = sceneGradient(ctx, x - 110, 0, x + 110, 0, [
      [0, 'transparent'], [.31, theme.border], [.5, '#fff4d4'], [.69, theme.border], [1, 'transparent'],
    ]);
    line(ctx, x - 110, y + 14, x + 110, y + 14, rule, 1.4);
    line(ctx, x - 92, y + 15.5, x + 92, y + 15.5, 'rgba(2,5,12,.52)');
  }

  function drawProfile(ctx, variant, theme, levelBadge) {
    const x = GRID.identityCenter;
    const width = 2 * (x - GRID.identityLeft) - 12;
    const charLabel = isIntl() ? (window.SGM_I18N?.charName(variant.ch) || variant.chCN) : variant.chCN;
    const title = isES() || isExtra() ? (window.SGM_I18N?.variantName(variant) || variant.en || variant.cn)
      : isEN() ? (variant.en || variant.cn) : variant.cn;
    const subtitle = isLatin() ? (variant.cn || '') : (variant.en || '').toUpperCase();
    const charY = 86, titleY = 139;
    const silver = sceneGradient(ctx, 0, charY - 12, 0, charY + 12,
      [[0, '#eef2f7'], [.55, '#c5cfde'], [1, '#96a2b5']]);
    text(ctx, charLabel, x, charY, 24, silver, { align: 'center', maxWidth: width, weight: 740, shadow: true });
    const titleGrad = sceneGradient(ctx, 0, titleY - 27, 0, titleY + 29,
      [[0, '#fff'], [.24, theme.nameGrad[0]], [.78, theme.nameGrad[1]], [1, theme.border]]);
    const titleSize = fitTextSize(ctx, title, 62, width, 850, 31);
    text(ctx, title, x, titleY, titleSize, titleGrad, {
      align: 'center', maxWidth: width, weight: 850, shadow: true,
      strokeColor: 'rgba(6,13,24,.67)', strokeWidth: 2.6,
    });
    drawSubtitle(ctx, subtitle, theme, titleY + 40);
    drawLevelFrame(ctx, levelBadge, theme, 228);
  }

  function drawSplitValue(ctx, x, y, value, suffix, { size, maxWidth, weight, color, suffixColor, shadow = false }) {
    ctx.save();
    ctx.font = `${weight} ${size}px ${FONT}`;
    const valueWidth = ctx.measureText(value).width;
    const suffixWidth = suffix ? ctx.measureText(suffix).width : 0;
    ctx.restore();

    const gap = suffix ? size * .25 : 0;
    const width = valueWidth + gap + suffixWidth;
    const scale = Math.min(1, maxWidth / width);
    const options = { align: 'right', weight, shadow };
    text(ctx, value, x - (gap + suffixWidth) * scale, y, size * scale, color,
      { ...options, maxWidth: valueWidth * scale });
    if (suffix) {
      text(ctx, suffix, x, y, size * scale, suffixColor, { ...options, maxWidth: suffixWidth * scale });
    }
    return width * scale;
  }

  function drawAttributeValue(ctx, stat, x, y, { overflowSuffix = false, ...options }) {
    // 总属性栏超过上限就直接写总值；顶部总览保留“上限 + 红色溢出”的写法。
    if (overflowSuffix && stat.overflow) {
      return drawSplitValue(ctx, x, y, `${fmt.format(stat.value)}%`, signedPercent(stat.overflow),
        { ...options, color: COLORS.ink, suffixColor: COLORS.overflow });
    }
    const total = stat.value + (stat.overflow || 0);
    return drawSplitValue(ctx, x, y, signedPercent(total), '', options);
  }

  function drawLedgerHeadline(ctx, panel, kit, x, y, w, h) {
    const half = w / 2, centerY = y + h / 2;
    const bases = [panel.meta?.baseAtk, panel.meta?.baseHp];
    ctx.fillStyle = sceneGradient(ctx, 0, y + 4, 0, y + h,
      [[0, 'rgba(238,208,148,.09)'], [1, 'rgba(2,5,12,.18)']]);
    ctx.fillRect(x + 7, y + 5, w - 14, h - 5);
    goldLine(ctx, x + 10, x + w - 10, y + h, .95);
    panel.headline.forEach((stat, i) => {
      const left = x + i * half;
      const icon = i === 0 ? kit.Power : kit.Health;
      if (icon) {
        const cx = left + 42, cy = centerY;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, 22, 0, Math.PI * 2);
        const well = ctx.createRadialGradient(cx, cy - 7, 4, cx, cy, 23);
        well.addColorStop(0, '#26354a');
        well.addColorStop(1, '#080f1a');
        ctx.fillStyle = well;
        ctx.fill();
        ctx.strokeStyle = 'rgba(232,202,142,.43)';
        ctx.stroke();
        ctx.shadowColor = 'rgba(2,5,14,.69)';
        ctx.shadowBlur = 8;
        ctx.drawImage(icon, cx - 19, cy - 19, 38, 38);
        ctx.restore();
      }
      const labelX = left + (icon ? 76 : 24);
      const valueX = left + half - 16;
      const base = stat.base ?? bases[i];
      const delta = stat.value - (base ?? stat.value);
      const on = Math.abs(delta) > 1e-6;
      // 没有实际增减时不画 +0，避免高亮一个并不存在的加成。
      const suffix = base == null || !on
        ? '' : `${delta < 0 ? '-' : '+'}${fmt.format(Math.abs(delta))}`;
      const width = drawSplitValue(ctx, valueX, centerY, fmt.format(base ?? stat.value), suffix, {
        size: 35, maxWidth: valueX - labelX - 104, weight: on ? 850 : 760, shadow: on,
        color: on ? COLORS.ink : COLORS.dimValue, suffixColor: COLORS.accent,
      });
      text(ctx, statLabel(stat.label), labelX, centerY, 23, on ? COLORS.soft : COLORS.dimLabel, {
        weight: 720, maxWidth: valueX - width - labelX - 12,
      });
    });
  }

  const FEATURED_STATS = ['攻击加成', '血量加成', '穿透', '暴击率', '暴击伤害'];
  const HUD_COLORS = {
    '攻击加成': '#ef4444', '血量加成': '#0ea968', '穿透': '#f59e0b',
    '暴击率': '#0ea5e9', '暴击伤害': '#9d6bff', '防御': '#2563eb',
    '暴击抗性': '#9d6bff', '准度': '#38bdf8', '抗性': '#d4a13c',
    '元素增益值': '#10b981', '元素增效值': '#10b981', '充条率': '#60a5fa',
    '特别招式冷却时间': '#2dd4bf', '换人冷却时间': '#a3e635', '格挡效率+': '#fb923c',
  };
  function featuredStats(panel) {
    const stats = panel.rows.flat();
    const bases = [panel.meta?.baseAtk, panel.meta?.baseHp];
    const bonuses = panel.headline.flatMap((stat, index) => {
      const base = stat.base ?? bases[index];
      if (!(base > 0) || stat.value <= base) return [];
      const value = Math.round((stat.value - base) / base * 100);
      return value > 0 ? [{ label: index === 0 ? '攻击加成' : '血量加成', value, changed: true }] : [];
    });
    const all = [...bonuses, ...stats];
    return [
      // 只展示真正有增减的词条，与基准持平的项不占用总览。
      ...FEATURED_STATS.flatMap(label => all.filter(stat => stat.label === label && statChanged(stat, panel.meta))),
      ...stats.filter(stat => !FEATURED_STATS.includes(stat.label) && statChanged(stat, panel.meta)),
    ];
  }

  function hudRows(stats) {
    return Math.ceil(stats.length / GRID.hudColumns);
  }

  function drawKeyStats(ctx, stats, theme) {
    if (!stats.length) return;
    const x = GRID.inset, y = GRID.keyTop, w = CARD_W - 2 * x;
    const rows = hudRows(stats), columns = Math.min(GRID.hudColumns, stats.length);
    const step = GRID.hudRowHeight, header = 27;
    const h = header + rows * step + 8;
    const column = (w - 20) / columns;
    lacquerPanel(ctx, x, y, w, h, ['#191f2f', '#121a28', '#070d17']);
    facet(ctx, x + 17, y + 15, 3.9, '#e9c889');
    text(ctx, tr('词条增益总览', 'Stat bonuses'), x + 30, y + 15, 16, '#eed398', { weight: 750 });
    goldLine(ctx, x + 11, x + w - 11, y + header, 1);
    const max = Math.max(100, ...stats.map(stat => Math.abs(stat.value)));
    stats.forEach((stat, i) => {
      const col = i % columns;
      const left = x + 10 + col * column;
      const mid = y + header + Math.floor(i / columns) * step + 14;
      const color = HUD_COLORS[stat.label] || theme.nameGrad[1];
      const valueX = left + column - 12, labelX = left + 20;
      facet(ctx, left + 11, mid, 3.4, color);
      const width = drawAttributeValue(ctx, stat, valueX, mid, {
        size: 21, maxWidth: stat.overflow ? Math.min(120, column - 84) : 65, weight: 810, color: COLORS.ink,
        overflowSuffix: true,
      });
      text(ctx, shortStatLabel(stat.label), labelX, mid, 18, COLORS.soft, {
        maxWidth: valueX - width - labelX - 7, weight: 700,
      });
      glassTrack(ctx, left + 10, mid + 12, column - 22, 7, Math.abs(stat.value) / max, color);
    });
  }

  function drawCornice(ctx, y, emblem, theme) {
    const left = GRID.inset, right = CARD_W - left, center = CARD_W / 2;
    for (const [a, b] of [[left, center - 24], [center + 24, right]]) {
      goldLine(ctx, a, b, y - 2, 1.5);
      goldLine(ctx, a + 7, b - 7, y + 3.1, .92);
    }
    const well = ctx.createRadialGradient(center, y - 5, 2, center, y, 17);
    well.addColorStop(0, '#162238');
    well.addColorStop(1, '#080d18');
    tile(ctx, center - 16.5, y - 16.5, 33, 33, 16.5, well, 'rgba(238,208,148,.60)');
    if (emblem) {
      ctx.save();
      ctx.shadowColor = theme.glow;
      ctx.shadowBlur = 7;
      ctx.drawImage(emblem, center - 13, y - 13, 26, 26);
      ctx.restore();
    }
  }

  function drawPanel(ctx, panel, kit, { theme, scene, charTotem, height }, shift) {
    const x = GRID.inset, y = GRID.detailTop + shift, w = CARD_W - 2 * x, half = w / 2;
    const count = panel.rows.length;
    const headerH = 62;
    const step = Math.min(GRID.statStep, (height - 59 - y - headerH) / Math.max(1, count));
    const h = headerH + count * step;
    const dividerY = GRID.detailDivider + shift;
    goldLine(ctx, x, x + w - 35, dividerY);
    compassSeal(ctx, x + w - 17, dividerY, 10);
    lacquerPanel(ctx, x, y, w, h, ELEMENT_MATERIALS[theme.key].ledger, { cut: 10 });
    ctx.save();
    chamferPath(ctx, x + 3, y + 3, w - 6, h - 6, 7);
    ctx.clip();
    if (scene) {
      ctx.globalAlpha = .14;
      const crop = scene.width * .49;
      ctx.drawImage(scene, crop, 0, scene.width - crop, scene.height * .83, x, y, w, h);
    }
    ctx.restore();
    drawLedgerHeadline(ctx, panel, kit, x, y, w, headerH);
    line(ctx, x + half, y + 8, x + half, y + h - 8, 'rgba(216,192,146,.29)');
    line(ctx, x + half + 1.3, y + 8, x + half + 1.3, y + h - 8, 'rgba(2,4,10,.46)');
    // 属性版块是读数区：面板实心，角色图腾只留在面板之下，不进入行内。
    panel.rows.forEach((pair, row) => {
      const top = y + headerH + row * step;
      if (row % 2 === 1) {
        ctx.fillStyle = 'rgba(248,250,255,.025)';
        ctx.fillRect(x + 8, top + 1, w - 16, step - 2);
      }
      if (row > 0) line(ctx, x + 10, top, x + w - 10, top, 'rgba(149,178,203,.17)');
    });
    panel.rows.forEach((pair, row) => {
      const top = y + headerH + row * step;
      const center = top + step / 2;
      pair.forEach((stat, column) => {
        const left = x + column * half;
        const on = statChanged(stat, panel.meta);
        if (on) {
          ctx.fillStyle = sceneGradient(ctx, left + 10, 0, left + 216, 0,
            [[0, 'rgba(125,242,104,.075)'], [1, 'transparent']]);
          ctx.fillRect(left + 10, top + 2, 206, step - 4);
          tile(ctx, left + 13, center - 6, 2.5, 12, 1.25, COLORS.accent);
        }
        const valueX = left + half - 16, labelX = left + 24;
        const width = drawAttributeValue(ctx, stat, valueX, center, {
          size: Math.min(25, step - 4), maxWidth: stat.overflow ? 178 : 108, weight: on ? 760 : 650,
          color: on ? COLORS.accent : COLORS.dimValue,
        });
        text(ctx, statLabel(stat.label), labelX, center, Math.min(22, step - 5), on ? COLORS.ink : COLORS.dimLabel, {
          maxWidth: Math.min(half - 144, valueX - width - labelX - 12), weight: on ? 690 : 600,
        });
      });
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

  function drawAllocation(ctx, rows, x, y, w, theme, guest) {
    const h = 81, right = x + w, center = x + w / 2;
    const edge = guest ? theme.border : 'rgba(230,196,134,.49)';
    const colors = [guest ? '#172236' : '#121a2b', '#0c1220', '#070b14'];
    lacquerPanel(ctx, x, y, w, h, colors, {
      cut: 8, edge, highlight: guest ? theme.nameGrad[0] : '#fff0be', elevated: true,
    });

    // The pointer belongs to this table and leads into this slot's frame.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(center - 6, y + h - 1);
    ctx.lineTo(center + 6, y + h - 1);
    ctx.lineTo(center, y + h + 7);
    ctx.closePath();
    ctx.fillStyle = guest ? theme.border : 'rgba(226,192,132,.78)';
    ctx.shadowColor = 'rgba(2,5,12,.64)';
    ctx.shadowBlur = 4;
    ctx.fill();
    ctx.restore();

    if (!rows.length) {
      text(ctx, tr('未分配', 'Unallocated'), center, y + h / 2, 17, COLORS.quiet, {
        align: 'center', maxWidth: w - 16,
      });
      return;
    }
    const step = (h - 8) / Math.max(3, rows.length);
    const pillW = 22, pillX = right - 29;
    const amountRight = pillX - 6;
    const labelX = x + 7, labelWidth = amountRight - 42 - labelX;
    rows.forEach(({ label, value, points }, i) => {
      const top = y + 4 + i * step, mid = top + step / 2;
      if (i) line(ctx, x + 7, top, right - 7, top, 'rgba(221,186,127,.145)', .85);
      const shown = shortStatLabel(label);
      const size = fitTextSize(ctx, shown, Math.min(17, step - 3), labelWidth, 630, 12);
      text(ctx, shown, labelX, mid, size, COLORS.soft, { weight: 630, maxWidth: labelWidth });
      text(ctx, signedPercent(value), amountRight, mid, Math.min(18, step - 3), '#b9d7cc', {
        align: 'right', maxWidth: 40, weight: 690,
      });
      const pillH = Math.min(22, step - 4);
      const pillY = mid - pillH / 2;
      const fill = sceneGradient(ctx, 0, pillY, 0, pillY + pillH,
        [[0, 'rgba(246,214,138,.26)'], [1, 'rgba(192,144,58,.13)']]);
      tile(ctx, pillX, pillY, pillW, pillH, 5, fill, 'rgba(246,216,142,.55)');
      text(ctx, fmt.format(points), pillX + pillW / 2, mid, Math.min(18, step - 5), '#ffefba', {
        align: 'center', maxWidth: pillW - 4, weight: 840, shadow: true,
      });
    });
  }

  function skillArtwork(kit, moves, scale) {
    // Allow tall official white masks to extend past the frame before measuring.
    const box = 300;
    const density = scale < 1 ? 1 : 2;
    const margin = (box - SKILL_ART_SIZE) / 2;
    const sprites = moves.map((move, index) => {
      if (!move) return null;
      const guest = index === 0;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = box * density;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.scale(density, density);
      ctx.translate(margin, margin);
      ctx.imageSmoothingQuality = 'high';
      const frame = kit[skillFrameKey(move, guest)];
      const opening = drawSkillArtwork(ctx, frame, move.icon, move, guest);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const bounds = alphaBounds(pixels);
      if (!bounds) return null;
      // Space the solid artwork around the opening. Soft shadows can cross a divider.
      const solid = alphaBounds(pixels, 128) || bounds;
      const openingX = (margin + opening.x) * density;
      return {
        canvas, bounds,
        anchorX: openingX - bounds.left,
        anchorY: (margin + opening.y) * density - bounds.top,
        leftExtent: openingX - solid.left,
        rightExtent: solid.left + solid.w - openingX,
      };
    });
    const visible = sprites.filter(Boolean);
    return {
      sprites,
      above: Math.max(1, ...visible.map(sprite => sprite.anchorY)),
      below: Math.max(1, ...visible.map(sprite => sprite.bounds.h - sprite.anchorY)),
      halfWidth: Math.max(1, ...visible.map(sprite => Math.max(sprite.leftExtent, sprite.rightExtent))),
      edgeWidth: Math.max(1, sprites[0]?.leftExtent ?? 0, sprites.at(-1)?.rightExtent ?? 0),
      pairWidth: Math.max(1, ...sprites.slice(1).map((sprite, i) =>
        (sprites[i]?.rightExtent ?? 0) + (sprite?.leftExtent ?? 0))),
    };
  }

  function drawShelf(ctx, x, y, w, h, column, { theme, scene, charTotem }) {
    const materials = ELEMENT_MATERIALS[theme.key];
    lacquerPanel(ctx, x, y, w, h, materials.shelf, { cut: 10, highlight: materials.trim, elevated: true });
    ctx.save();
    chamferPath(ctx, x + 3, y + 3, w - 6, h - 6, 7);
    ctx.clip();
    if (scene) {
      const crop = scene.height * .76;
      ctx.globalAlpha = .27;
      ctx.drawImage(scene, 0, crop, scene.width, scene.height - crop, x, y + 95, w, h - 95);
      ctx.globalAlpha = 1;
    }
    drawTotemField(ctx, charTotem, { top: y + 94, bottom: y + h, opacity: .09 });
    const post = sceneGradient(ctx, 0, y + 10, 0, y + h - 10, [
      [0, 'transparent'], [.22, 'rgba(221,190,131,.44)'], [.54, materials.trim], [.82, 'rgba(191,157,103,.40)'], [1, 'transparent'],
    ]);
    for (let i = 1; i < GRID.skillColumns; i++) {
      const px = x + column * i;
      line(ctx, px - 1.3, y + 10, px - 1.3, y + h - 10, 'rgba(2,4,10,.61)', 1.2);
      line(ctx, px, y + 10, px, y + h - 10, post, 1);
      line(ctx, px + 1.3, y + 10, px + 1.3, y + h - 10, 'rgba(2,4,10,.46)', 1);
    }
    ctx.restore();
  }

  // 招式铭牌：金属倒角 + 掐丝金框，压在招式台座下沿。
  function drawMovePlate(ctx, center, top, width, label, theme) {
    const h = 26, cut = 5, x = center - width / 2;
    const materials = ELEMENT_MATERIALS[theme.key];
    const gold = sceneGradient(ctx, x, top, x + width, top + h, [
      [0, 'rgba(247,231,191,.94)'], [.24, 'rgba(208,170,104,.80)'],
      [.54, materials.trim], [.79, 'rgba(146,112,59,.74)'], [1, 'rgba(230,200,143,.88)'],
    ]);
    ctx.save();
    ctx.shadowColor = 'rgba(2,4,10,.70)';
    ctx.shadowBlur = 9;
    ctx.shadowOffsetY = 3;
    chamferPath(ctx, x, top, width, h, cut);
    ctx.fillStyle = sceneGradient(ctx, 0, top, 0, top + h, [
      [0, 'rgba(27,30,39,.975)'], [.46, 'rgba(12,15,22,.975)'], [1, 'rgba(5,7,11,.985)'],
    ]);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = gold;
    ctx.lineWidth = 2;
    ctx.stroke();
    // 掐丝：内侧细金线 + 两端金丝卡箍与铆钉
    chamferPath(ctx, x + 2.6, top + 2.6, width - 5.2, h - 5.2, cut - 1.3);
    ctx.strokeStyle = 'rgba(248,231,186,.44)';
    ctx.lineWidth = .9;
    ctx.stroke();
    for (const px of [x + 9, x + width - 9]) {
      line(ctx, px, top + 5.6, px, top + h - 5.6, 'rgba(240,217,166,.58)', .9);
    }
    for (const px of [x + 5, x + width - 5]) {
      ctx.beginPath();
      ctx.moveTo(px, top + h / 2 - 2);
      ctx.lineTo(px + 2, top + h / 2);
      ctx.lineTo(px, top + h / 2 + 2);
      ctx.lineTo(px - 2, top + h / 2);
      ctx.closePath();
      ctx.fillStyle = 'rgba(246,228,184,.72)';
      ctx.fill();
    }
    ctx.restore();
    if (label) {
      // 铭牌只排一行：超长招式名自动缩字，不折行。
      const maxWidth = width - 16;
      const size = fitTextSize(ctx, label, 15.5, maxWidth, 720, 7.2);
      text(ctx, label, center, top + h / 2 + .4, size, '#f7ecd2', {
        align: 'center', maxWidth, weight: 720, shadow: true,
      });
    }
  }

  function drawSkillBay(ctx, center, y, railY, column, theme) {
    const up = ctx.createRadialGradient(center, railY - 4, 7, center, railY - 39, 82);
    up.addColorStop(0, theme.glow);
    up.addColorStop(1, 'transparent');
    ctx.save();
    ctx.fillStyle = up;
    ctx.globalAlpha = .53;
    ctx.fillRect(center - column / 2 + 2, y, column - 4, railY - y + 3);
    ctx.globalAlpha = 1;
    const contact = ctx.createRadialGradient(center, railY - 2, 5, center, railY - 2, 72);
    contact.addColorStop(0, 'rgba(2,4,10,.64)');
    contact.addColorStop(.62, 'rgba(2,4,10,.28)');
    contact.addColorStop(1, 'transparent');
    ctx.beginPath();
    ctx.ellipse(center, railY - 1, 72, 11, 0, 0, Math.PI * 2);
    ctx.fillStyle = contact;
    ctx.fill();
    ctx.restore();
  }

  function drawSkills(ctx, kit, moves, allocation, artwork, scale, shift) {
    const { theme, charTotem } = artwork;
    const x = GRID.skillInset, y = GRID.skillTop + shift, w = CARD_W - 2 * x;
    const rowH = GRID.skillRowHeight, column = w / GRID.skillColumns;
    const art = skillArtwork(kit, moves, scale);
    const tableWidth = column - 11;
    const artTop = y + 98, railY = y + rowH - 11;
    const plateH = 26, plateTop = railY - 9 - plateH;
    const availableHeight = plateTop - 7 - artTop, artHeight = art.above + art.below;
    const zoom = Math.min(availableHeight / artHeight, (column - 5) / art.pairWidth,
      (x + column / 2 - 20) / art.edgeWidth, (column / 2 + 8) / art.halfWidth);
    const frameY = artTop + art.above * zoom + (availableHeight - artHeight * zoom) * .34;
    drawShelf(ctx, x, y, w, rowH, column, artwork);
    drawCornice(ctx, GRID.skillDivider + shift, charTotem, theme);
    const rail = sceneGradient(ctx, x + 14, 0, x + w - 14, 0, [
      [0, 'transparent'], [.19, theme.rim[0]], [.5, ELEMENT_MATERIALS[theme.key].trim],
      [.81, theme.rim[0]], [1, 'transparent'],
    ]);
    line(ctx, x + 14, railY + 1, x + w - 14, railY + 1, rail, 1.35);
    line(ctx, x + 14, railY + 2.5, x + w - 14, railY + 2.5, 'rgba(2,4,10,.65)', .85);

    art.sprites.forEach((sprite, index) => {
      const center = x + column * (index + .5);
      const guest = index === 0;
      drawSkillBay(ctx, center, artTop, railY, column, theme);
      drawAllocation(ctx, allocation[index] || [], center - tableWidth / 2, y + 8, tableWidth, theme, guest);
      if (sprite) {
        const { left: sx, top: sy, w: sw, h: sh } = sprite.bounds;
        ctx.drawImage(sprite.canvas, sx, sy, sw, sh,
          center - sprite.anchorX * zoom, frameY - sprite.anchorY * zoom, sw * zoom, sh * zoom);
      } else {
        text(ctx, '—', center, frameY, 30, COLORS.quiet, { align: 'center' });
      }
      const rawLabel = window.SGM_I18N?.moveName(moves[index]) || moves[index]?.cn || moves[index]?.en || '';
      // 支援嘉宾铭牌只写招式名，去掉“历战弥坚 ·”这类前缀。
      const label = index === 0 ? rawLabel.split(/\s*·\s*/).at(-1) : rawLabel;
      drawMovePlate(ctx, center, plateTop, column - 14, label, theme);
    });
  }

  function drawCornerWeathering(ctx, theme, H) {
    const W = CARD_W;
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

  function drawLightBlend(ctx, theme, height) {
    ctx.save();
    // 1. 右上元素主光晕（screen 柔光混合）
    ctx.globalCompositeOperation = 'screen';
    const keyLight = ctx.createRadialGradient(CARD_W * 0.86, 90, 20, CARD_W * 0.86, 90, 760);
    keyLight.addColorStop(0, theme.keyLight[0]);
    keyLight.addColorStop(0.45, theme.keyLight[1]);
    keyLight.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = keyLight;
    ctx.fillRect(0, 0, CARD_W, height);

    // 2. 左中头像元素轮廓光（与头像框图腾光感呼应）
    const { portraitX, portraitY } = GRID;
    const rimLight = ctx.createRadialGradient(portraitX, portraitY, 24, portraitX, portraitY, 430);
    rimLight.addColorStop(0, theme.rim[0]);
    rimLight.addColorStop(0.6, theme.rim[1]);
    rimLight.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rimLight;
    ctx.fillRect(0, 0, CARD_W, height);

    // 3. 斜向主扫光 + 细高光束（soft-light + screen 双层光感）
    ctx.globalCompositeOperation = 'soft-light';
    const sheen = ctx.createLinearGradient(0, 0, CARD_W, height * 0.85);
    sheen.addColorStop(0.0, 'rgba(255,255,255,0.00)');
    sheen.addColorStop(0.28, theme.sheen[0]);
    sheen.addColorStop(0.48, 'rgba(255,255,255,0.00)');
    sheen.addColorStop(0.74, theme.sheen[1]);
    sheen.addColorStop(1.0, 'rgba(0,0,0,0.00)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, CARD_W, height);

    ctx.globalCompositeOperation = 'screen';
    const beam = ctx.createLinearGradient(CARD_W * 0.12, 0, CARD_W * 0.88, height * 0.72);
    beam.addColorStop(0.0, 'rgba(255,255,255,0.00)');
    beam.addColorStop(0.42, theme.sheen[0]);
    beam.addColorStop(0.56, 'rgba(255,255,255,0.00)');
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = beam;
    ctx.fillRect(0, 0, CARD_W, height);
    ctx.globalAlpha = 1;

    // 4. 底部与边角微弱环境暗影（multiply 压实层次）
    ctx.globalCompositeOperation = 'multiply';
    const shade = ctx.createLinearGradient(0, height * 0.62, 0, height);
    shade.addColorStop(0, 'rgba(255,255,255,1)');
    shade.addColorStop(1, 'rgba(218,226,238,1)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, CARD_W, height);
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

  function applyFilmPostFX(canvas, preset, top) {
    const w = canvas.width, h = canvas.height - top;
    const ctx = canvas.getContext('2d');

    // 1. 纯 GPU 边缘径向色相差（零 getImageData/putImageData，彻底杜绝手机端主线程卡死）
    if (preset.caShift > 0) {
      const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
      if (!caScratchCache.canvas) caScratchCache.canvas = document.createElement('canvas');
      const sc = caScratchCache.canvas;
      if (sc.width !== hw || sc.height !== hh) { sc.width = hw; sc.height = hh; }
      const sctx = sc.getContext('2d');
      sctx.globalCompositeOperation = 'copy';
      sctx.drawImage(canvas, 0, top, w, h, 0, 0, hw, hh);
      sctx.globalCompositeOperation = 'destination-out';
      const mask = sctx.createRadialGradient(hw * 0.5, hh * 0.5, hw * 0.22, hw * 0.5, hh * 0.5, hw * 0.68);
      mask.addColorStop(0, 'rgba(0,0,0,1)');
      mask.addColorStop(0.65, 'rgba(0,0,0,0.88)');
      mask.addColorStop(1, 'rgba(0,0,0,0)');
      sctx.fillStyle = mask;
      sctx.fillRect(0, 0, hw, hh);

      const shift = Math.max(1.5, w * preset.caShift * 1.45);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, top);
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = preset.key === 'uhd' ? 0.11 : 0.07;
      ctx.drawImage(sc, -shift, 0, w + shift * 2, h);
      ctx.globalAlpha = preset.key === 'uhd' ? 0.08 : 0.05;
      ctx.drawImage(sc, shift, 0, w - shift * 2, h);
      ctx.restore();
      if (preset.key === 'qhd' || preset.key === 'uhd') sc.width = sc.height = 0;
    }

    // 2. 分级银盐胶片颗粒感。标清跳过纹理处理，保留文字锐度。
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, top);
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

  // Original single-stroke emblems on a 24-unit grid. The catalog chooses a
  // subject, never executable drawing instructions or a third-party image.
  const EDITION_MARKS = Object.freeze({
    generic: 'M12 2L21 12 12 22 3 12ZM8 12L12 7 16 12 12 17Z',
    parasol: 'M2 12Q5 3 13 4Q21 5 22 14Q19 11 17 13Q14 10 11 12Q7 10 4 13ZM12 5Q9 8 8 11M13 5Q16 8 17 12M12 12L10 19Q9 23 6 20',
    comet: 'M2 19L10 13M3 13L12 8M5 20L13 16M12 11L18 4 22 7 19 14 13 16Z',
    clock: 'M18 5A8.8 8.8 0 1 1 11 3M12 2V5M20 12H22M12 19V22M3 12H5M12 7V12L16 14',
    halo: 'M2 8Q12 1 22 8Q12 15 2 8ZM6 14L12 21 18 14M12 12V17',
    mask: 'M2 5Q12 9 22 5L20 15Q17 19 12 21Q7 19 4 15ZM6 11L10 12M14 12L18 11M10 16H14',
    crown: 'M3 7L8 12 12 4 16 12 21 7 18 18H6ZM6 21H18',
    rose: 'M4 10L6 5 12 3 18 5 21 10 17 15 10 16 6 13ZM8 9L11 6 16 8 15 12 11 13 10 10 13 9M13 16L10 22M11 20L6 18',
    wing: 'M3 18Q9 7 22 3Q18 11 14 14L9 15M18 13Q13 19 7 20L3 18M8 16L16 9',
    moon: 'M18 4Q11 10 16 16Q19 19 22 17Q16 24 8 19Q2 15 4 9Q7 2 15 3M19 6V9M17.5 7.5H20.5',
    star: 'M12 2L14 9 22 10 16 14 18 22 12 17 6 21 8 14 2 10 10 9Z',
    flame: 'M12 2Q13 8 17 10L19 6Q25 18 14 21Q16 17 11 14Q12 18 8 20Q0 15 8 8L8 12Q12 8 12 2Z',
    bolt: 'M13 2L5 13H11L8 22 20 9H14L18 2Z',
    wave: 'M2 15Q6 6 13 6Q19 5 21 10Q15 6 14 12Q14 16 20 15M2 18Q7 20 12 17Q16 20 22 17',
    drop: 'M12 2Q11 6 6 12Q1 21 12 22Q23 21 18 12Q13 6 12 2ZM7 15Q7 18 10 19',
    snow: 'M12 2V22M3.4 7L20.6 17M3.4 17L20.6 7M9 4L12 7 15 4M9 20L12 17 15 20M4 10L8 10 7 6M17 18L16 14 20 14M4 14L8 14 7 18M17 6L16 10 20 10',
    gem: 'M2 9L7 4H17L22 9 12 21ZM2 9H22M7 4L8 9 12 21 16 9 17 4',
    eye: 'M2 12Q12 0 22 12Q12 24 2 12ZM15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12Z',
    key: 'M11 5A4 4 0 1 1 5 11A4 4 0 1 1 11 5ZM11 11L20 20M15 15L18 12M18 18L21 15',
    blade: 'M5 19L9 15M5 13L11 19M9 13L17 4 21 3 20 8 11 16M3 20L5 22',
    card: 'M3 6L13 3 15 6M7 7L18 5 21 19 10 21ZM11 14L13 10 17 13 14 17Z',
    paw: 'M5 12Q2 8 4 7Q7 6 8 10M9 8Q7 3 10 3Q13 3 12 8M14 8Q15 3 17 4Q20 5 17 10M19 11Q22 7 23 10Q23 13 20 14M6 17Q11 10 14 12Q22 17 18 20Q16 22 12 19Q7 23 5 20Z',
    gear: 'M10 2H14L15 5 18 5 20 8 19 11 22 13 21 16 18 17 17 20 13 20 11 22 8 20 6 18 3 17 3 13 5 11 4 8 7 5 10 5ZM15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12Z',
    note: 'M8 17V6L19 3V14M8 9L19 6M8 17Q7 21 3 20Q0 17 4 16Q7 15 8 17ZM19 14Q18 18 14 17Q11 15 15 13Q18 12 19 14Z',
    orbit: 'M18 12A6 6 0 1 1 6 12A6 6 0 1 1 18 12ZM3 18Q3 11 17 6Q25 4 21 10Q16 16 5 19Z',
    spiral: 'M3 12Q5 2 14 3Q23 4 21 13Q20 21 12 21Q5 20 6 13Q6 8 12 8Q18 8 17 13Q16 16 12 16Q9 15 11 12',
    cross: 'M9 3H15V9H21V15H15V21H9V15H3V9H9Z',
    screen: 'M3 5H21V17H3ZM8 21H16M12 17V21M6 9H10M6 12H8',
    mushroom: 'M2 14Q3 4 12 4Q21 4 22 14ZM9 14L8 20Q12 22 16 20L15 14M7 9L8 8M15 7L17 9',
    feather: 'M4 21L16 8M7 17Q5 11 9 7Q15 2 21 3Q20 10 16 14L12 14 12 17Z',
    bell: 'M4 17Q7 14 7 10Q7 6 11 5V3H13V5Q17 6 17 10Q17 14 20 17ZM10 20Q12 22 14 20',
    hat: 'M2 15Q6 13 8 13L9 5Q12 2 16 5L18 13Q22 13 23 15Q13 21 2 15ZM8 11L17 11M5 17Q14 21 20 17',
    ribbon: 'M2 6Q7 5 11 10L13 10Q17 5 22 6L21 14Q17 15 13 12L16 20 12 18 9 21 10 13Q6 16 3 14Z',
    heart: 'M12 21Q1 13 3 7Q6 1 12 7Q18 1 21 7Q23 13 12 21ZM6 9Q6 7 8 7',
    book: 'M12 6Q8 3 2 5V19Q8 17 12 21Q16 17 22 19V5Q16 3 12 6ZM12 6V20M5 9L8 10M16 10L19 9',
    leaf: 'M4 18Q2 5 21 3Q22 18 8 19ZM3 22L16 9M8 16V12M11 13L15 13',
    skull: 'M8 17Q3 16 3 10Q3 3 12 3Q21 3 21 10Q21 16 16 17V21H8ZM7 10L10 11 8 13ZM17 10L14 11 16 13ZM11 16L12 14 13 16M11 18V21',
    glove: 'M5 13L3 9Q3 7 5 8L8 11 7 5Q8 3 9 5L11 10 11 3Q13 2 13 4V10L15 4Q17 3 17 6L16 11 19 7Q22 6 20 10L17 16 16 20 9 22 7 17Z',
    thread: 'M3 5H14L16 8 7 17 4 15 13 6M3 4Q12 3 18 7Q23 11 19 15Q16 19 11 18Q8 18 6 21M8 9L11 9',
    shell: 'M2 15Q1 9 6 8Q7 3 12 5Q18 3 19 8Q24 9 22 15L15 20H9ZM5 10L10 17M10 7L12 17M15 7L13 17M19 10L14 17',
    tower: 'M5 21L7 9 5 8 5 3H8V6H11V3H14V6H17V3H20V8L17 9 19 21ZM10 21V16Q12 12 14 16V21',
    claw: 'M4 21Q10 13 10 4Q6 9 5 15M10 21Q16 13 16 3Q12 9 11 15M16 21Q22 13 22 5Q17 10 17 15',
    prism: 'M12 3L22 20H2ZM12 3L15 16 22 20M2 20L15 16',
    sandwich: 'M3 11L19 5Q22 5 22 8V16L5 21Q2 21 2 18V14ZM2 14L22 8M3 18L22 12M6 15L9 15 11 13 14 13 16 11',
    vacuum: 'M4 5H12Q16 5 16 9V18H4ZM7 5V3H13M7 10H13M8 14H12M16 10Q22 9 22 14V20H19M4 20H15',
    camera: 'M3 7H7L9 4H15L17 7H21V19H3ZM16 13A4 4 0 1 1 8 13A4 4 0 1 1 16 13ZM18 10H19',
    glasses: 'M2 8H9L11 10H13L15 8H22L20 16H15L13 11H11L9 16H4ZM1 9L3 7M21 7L23 9',
    zipper: 'M9 3H15V7L13 10H11L9 7ZM12 10V15M10 13H14M10 16H14M11 18L6 22M13 18L18 22M8 20L6 19M16 20L18 19',
    mallet: 'M8 5L17 2 21 5 19 11 10 14 6 11ZM9 6L12 9 20 6M12 9L10 14M10 14L6 22 3 21 7 13',
    cup: 'M5 10H17L16 17Q13 22 9 21Q6 20 5 16ZM17 11H20Q24 14 19 16H16M12 10L14 3 19 2M3 22H20',
    shield: 'M12 2L21 6V12Q20 18 12 22Q4 18 3 12V6ZM12 7L16 12 12 17 8 12Z',
    banana: 'M6 4L8 2 11 5Q10 13 19 16L22 16 23 19Q14 25 7 17Q2 11 6 4ZM8 5Q5 14 15 19',
    redring: 'M19 6A9 9 0 0 1 21 13M19 17A9 9 0 0 1 12 21M8 20A9 9 0 0 1 3 12M12 8V12M15 10A4 4 0 1 1 9 10',
    dolphin: 'M2 16Q4 12 8 13Q13 6 18 9L21 9 23 11 20 12Q17 17 11 16L6 20 6 17ZM10 12L10 7 14 10M15 15L14 19',
    chair: 'M8 2H18V13L8 15ZM8 15L4 17H16L18 13M6 17L4 22M15 17L16 22M18 4L21 6V14L19 17',
    diving: 'M5 17V11Q5 4 12 3Q19 4 19 11V17L22 19V21H2V19ZM16 11A4 4 0 1 1 8 11A4 4 0 1 1 16 11ZM6 18H18M3 12H5M19 12H21',
    scales: 'M12 3V21M7 21H17M3 7L12 5 21 7M5 7L2 14H8ZM19 7L16 14H22ZM2 14Q5 18 8 14M16 14Q19 18 22 14',
    shears: 'M3 4L12 12M21 3L11 14M12 12L18 18M11 14L6 18M8 19A3 3 0 1 1 2 19A3 3 0 1 1 8 19ZM22 19A3 3 0 1 1 16 19A3 3 0 1 1 22 19Z',
    triforce: 'M12 3L17 12H7ZM7 12L12 21H2ZM17 12L22 21H12Z',
    gamepad: 'M3 6H21L23 9V17H1V9ZM6 9V14M3.5 11.5H8.5M15 14H15.2M19 10H19.2M12 15H14',
    headset: 'M3 14V11Q3 4 12 4Q21 4 21 11V14M3 11H7V18H3ZM17 11H21V18H17ZM20 18Q20 21 13 21',
  });
  const EDITION_ALIASES = Object.freeze({ umbrella:'parasol', meteor:'comet', speed:'comet', stopwatch:'clock',
    time:'clock', watch:'clock', flower:'rose', blossom:'rose', bat:'wing', wings:'wing', crescent:'moon',
    spark:'star', fire:'flame', lightning:'bolt', ice:'snow', crystal:'gem', diamond:'gem', sword:'blade',
    dagger:'blade', cards:'card', cat:'paw', cog:'gear', music:'note', circuit:'screen', tv:'screen',
    frost:'snow', cap:'hat', bow:'ribbon', quill:'feather', spiralwave:'spiral', towerhouse:'tower',
    chain:'thread', neutral:'generic', seal:'generic', crest:'generic' });
  const EDITION_PATTERNS = ['rays','ripple','lattice','sparks','weave','orbits'];
  const EDITION_PREFERRED = { parasol:'lattice', comet:'rays', clock:'orbits', hat:'weave', wave:'ripple',
    thread:'weave', orbit:'orbits', bolt:'rays', star:'sparks', snow:'lattice', gem:'lattice', drop:'ripple' };
  const editionPaths = new Map();
  function editionAsset(file, normalize) {
    let pending;
    return () => {
      if (!pending) {
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), 2600);
        pending = Promise.resolve().then(() => fetch(file, {signal:ac.signal}))
          .then(r => r.ok ? r.json() : null)
          .then(normalize)
          .catch(() => null)
          .then(value => { if (!value) pending = null; return value; })
          .finally(() => clearTimeout(timer));
      }
      return pending;
    };
  }
  const isEditionRecord = value => value && typeof value === 'object' && !Array.isArray(value);
  const editionCatalog = editionAsset('data/variant-easter-eggs.json', x => isEditionRecord(x?.variants) ? x.variants : null);
  const editionImprints = editionAsset('data/variant-imprints.json', x =>
    x?.schema === 1 && isEditionRecord(x.works) && isEditionRecord(x.icons) ? x : null);
  const editionColor = value => typeof value === 'string' && (value === 'accent' || /^#[0-9a-f]{6}$/i.test(value));
  function editionLayers(layers) {
    if (!Array.isArray(layers) || !layers.length || layers.length > 18) return null;
    return layers.every(layer => isEditionRecord(layer)
      && typeof layer.d === 'string' && layer.d.length <= 1300 && /^M[\s\d.,+AaCcHhLlMmQqSsTtVvZzEe-]+$/.test(layer.d)
      && (editionColor(layer.fill) || editionColor(layer.stroke))
      && (layer.fill === undefined || editionColor(layer.fill))
      && (layer.stroke === undefined || editionColor(layer.stroke))
      && (layer.sw === undefined || (Number.isFinite(layer.sw) && layer.sw >= .4 && layer.sw <= 3)))
      ? layers : null;
  }
  function editionHash(s) {
    let h = 2166136261;
    for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return h >>> 0;
  }
  function editionMark(raw) {
    if (raw === 'grassBlock') return raw;
    const key = typeof raw === 'string' ? raw.toLowerCase() : '';
    const alias = Object.hasOwn(EDITION_ALIASES,key) ? EDITION_ALIASES[key] : key;
    return Object.hasOwn(EDITION_MARKS,alias) ? alias : null;
  }
  // A small-text quote/name/motif source is not evidence for a palette.
  // Keep the source title itself clean and localize the scope separately.
  const EDITION_CREDIT_SCOPES = Object.freeze({
    zh: ['名称梗：','题词：','主题：'],
    en: ['Name reference: ','Quote: ','Motif: '],
    es: ['Alusión del nombre: ','Cita: ','Motivo: '],
    ja: ['名前ネタ：','台詞：','モチーフ：'],
    ko: ['이름 모티브: ','대사: ','모티브: '],
    fr: ['Allusion du nom : ','Citation : ','Motif : '],
    de: ['Namensanspielung: ','Zitat: ','Motiv: '],
    ru: ['Отсылка в названии: ','Цитата: ','Мотив: '],
    'pt-br': ['Referência no nome: ','Citação: ','Motivo: '],
  });
  const EDITION_SCOPE_KEYS = ['name','quote','theme'];
  function editionFor(variant, catalog, lang, imprints) {
    const id = variant?.id || '?';
    const row = catalog && Object.hasOwn(catalog,id) ? catalog[id] : null;
    const direct = ['confirmed','documented','original'].includes(row?.status);
    const rawMark = direct ? row.mark : row?.neutralMark;
    const builtIn = editionMark(rawMark);
    const vector = direct && !builtIn && typeof rawMark === 'string' && /^[a-z][a-z0-9]{1,40}$/i.test(rawMark)
      && typeof row.markVector === 'string' && row.markVector.length <= 512
      && /^M[\s\d.,+AaCcHhLlMmQqSsTtVvZzEe-]+$/.test(row.markVector) ? row.markVector : '';
    const mark = builtIn || (vector ? rawMark : 'generic');
    const extra = direct ? editionMark(row.accentMark) : null;
    const accent = extra && extra !== mark ? extra : null;
    const motif = direct ? row.motif || '' : '';
    const seed = editionHash(id+':'+mark+':'+motif);
    const pattern = direct && EDITION_PATTERNS.includes(row.pattern) ? row.pattern :
      EDITION_PREFERRED[mark] || EDITION_PATTERNS[seed % EDITION_PATTERNS.length];
    const captions = direct ? row.caption : row?.neutralCaption;
    const langKey = String(lang || 'zh').toLowerCase().replaceAll('_','-');
    const isChinese = langKey === 'zh' || langKey.startsWith('zh-');
    const localized = captions && Object.hasOwn(captions,langKey) ? captions[langKey] : null;
    const phrase = direct
      ? (isChinese ? captions?.zh : row.originalText || row.signature || localized || captions?.en)
      : localized;
    const cleanText = (value,max) => typeof value === 'string'
      ? Array.from(value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu,' ').trim()).slice(0,max).join('') : '';
    const clean = cleanText(phrase,100);
    const creditKey = isChinese ? 'zh' : langKey;
    const get = (obj, key) => obj && Object.hasOwn(obj, key) ? obj[key] : null;
    const localizedCredit = (labels, max) => cleanText(get(labels, creditKey), max)
      || cleanText(get(labels, 'en'), max);
    const work = get(imprints?.works, id);
    const workTitle = localizedCredit(work, 88);
    const creditBody = clean && direct ? [
      workTitle ? `《${workTitle}》` : '',
      localizedCredit(row.characterCredit, 90),
    ].filter(Boolean).join(' · ') : '';
    const scope = EDITION_SCOPE_KEYS.indexOf(row?.creditScope);
    const scopeLabels = Object.hasOwn(EDITION_CREDIT_SCOPES,creditKey) ? EDITION_CREDIT_SCOPES[creditKey] : EDITION_CREDIT_SCOPES.en;
    const credit = creditBody && scope >= 0 ? scopeLabels[scope] + creditBody : creditBody;
    // Artwork for unsure origins must remain neutral; neither an unverified
    // moniker nor third-party asset URL is ever passed to the canvas renderer.
    const layers = direct ? editionLayers(get(imprints?.icons, id)) : null;
    return { mark, accent, seed, pattern, caption: clean, credit, ...(vector ? {vector} : {}), ...(layers ? {layers} : {}) };
  }
  function drawGrassBlock(ctx) {
    const face = (color, points) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for (const p of points.slice(1)) ctx.lineTo(...p);
      ctx.closePath();
      ctx.fill();
    };
    // Original isometric pixel artwork: turf on the top, exposed dirt sides.
    face('#855437', [[2,7],[12,12],[12,23],[2,18]]);
    face('#613e2b', [[12,12],[22,7],[22,18],[12,23]]);
    face('#80b847', [[2,7],[12,2],[22,7],[12,12]]);
    face('#a7cc54', [[5,7],[9,5],[13,7],[9,9]]);
    face('#629b3d', [[13,4],[18,6],[15,8],[11,6]]);
    face('#477b39', [[2,7],[12,12],[12,16],[9,14],[9,15],[6,13],[6,14],[2,12]]);
    face('#396434', [[12,12],[22,7],[22,11],[19,13],[19,12],[16,14],[16,16],[12,17]]);
    face('#ad7950', [[3,14],[6,15],[6,17],[3,16]]);
    face('#a36e49', [[8,18],[10,19],[10,21],[8,20]]);
    face('#8f603f', [[17,16],[20,15],[20,17],[17,18]]);
    ctx.strokeStyle = '#1d321f';
    ctx.lineWidth = .8;
    ctx.beginPath();
    ctx.moveTo(2,7);ctx.lineTo(12,2);ctx.lineTo(22,7);ctx.lineTo(22,18);
    ctx.lineTo(12,23);ctx.lineTo(2,18);ctx.closePath();ctx.stroke();
  }
  function drawEditionGlyph(ctx, mark, x, y, size, thickness = 1.55, vector = '') {
    ctx.save(); ctx.translate(x-size/2,y-size/2); ctx.scale(size/24,size/24);
    if (mark === 'grassBlock') drawGrassBlock(ctx);
    else {
      const key = vector || mark;
      if (!editionPaths.has(key)) {
        try { editionPaths.set(key,new Path2D(vector || EDITION_MARKS[mark] || EDITION_MARKS.generic)); }
        catch { editionPaths.set(key,new Path2D(EDITION_MARKS.generic)); }
      }
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = thickness;
      ctx.stroke(editionPaths.get(key));
    }
    ctx.restore();
  }
  function drawEditionSvg(ctx, layers, x, y, size, accent) {
    // Path2D consumes original SVG path commands directly at the export
    // resolution, avoiding image fetches, raster intermediates and CORS.
    ctx.save(); ctx.translate(x-size/2,y-size/2); ctx.scale(size/24,size/24);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    try {
      const paths = layers.map(({d}) => {
        if (!editionPaths.has(d)) editionPaths.set(d, new Path2D(d));
        return editionPaths.get(d);
      });
      layers.forEach(({fill,stroke,sw},i) => {
        if (fill) { ctx.fillStyle = fill === 'accent' ? accent : fill; ctx.fill(paths[i]); }
        if (stroke) {
          ctx.strokeStyle = stroke === 'accent' ? accent : stroke;
          ctx.lineWidth = sw ?? 1.4;
          ctx.stroke(paths[i]);
        }
      });
      return true;
    } catch { return false; }
    finally { ctx.restore(); }
  }
  function drawEditionImprint(ctx, e, theme) {
    if (!e.caption) return;
    const axis = GRID.identityCenter, rowWidth = 548, badgeWidth = 35, gap = 8;
    const cueY = GRID.cueBase;
    const creditY = GRID.creditBase;
    const cueWidth = rowWidth - badgeWidth - gap;
    const quoteSize = fitTextSize(ctx, e.caption, 23, cueWidth, 720, 15.5);

    ctx.save();
    ctx.font = '720 ' + quoteSize + 'px ' + FONT;
    ctx.textBaseline = 'alphabetic';
    const m = ctx.measureText(e.caption);
    const width = Math.min(m.width, cueWidth);
    const rise = (m.actualBoundingBoxAscent || quoteSize * .76);
    const drop = (m.actualBoundingBoxDescent || 0);
    const y = cueY + (drop - rise) / 2;
    const left = axis - (badgeWidth + gap + width) / 2;
    const x = left + badgeWidth / 2;

    // 无硬框：仅在文字与徽记背后铺一层羽化柔暗衬底光晕，提升易读性与景深质感
    const bandTop = cueY - rise - 8;
    const bandBot = (e.credit ? creditY + 9 : cueY + drop + 10);
    const bandH = bandBot - bandTop;
    const bandW = Math.min(rowWidth + 28, Math.max(width + badgeWidth + gap + 64, 240));
    const softBg = ctx.createRadialGradient(axis, bandTop + bandH * 0.5, 16, axis, bandTop + bandH * 0.5, bandW * 0.55);
    softBg.addColorStop(0.00, 'rgba(6,10,20,0.44)');
    softBg.addColorStop(0.65, 'rgba(6,10,20,0.18)');
    softBg.addColorStop(1.00, 'rgba(6,10,20,0.00)');
    ctx.fillStyle = softBg;
    ctx.fillRect(axis - bandW * 0.56, bandTop - 4, bandW * 1.12, bandH + 8);

    const accentColor = theme.nameGrad[0];
    ctx.shadowColor = 'rgba(2,5,14,0.82)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    const painted = e.layers && drawEditionSvg(ctx, e.layers, x, y, 32, accentColor);
    if (!painted) {
      ctx.strokeStyle = e.mark === 'redring' ? '#ff484d' : accentColor;
      drawEditionGlyph(ctx, e.mark, x, y, 30, 1.55, e.vector);
    }
    ctx.restore();

    text(ctx, e.caption, left + badgeWidth + gap + width / 2, cueY, quoteSize, '#f4ebd6', {
      align: 'center', weight: 720, baseline: 'alphabetic', maxWidth: cueWidth, shadow: true,
      strokeColor: 'rgba(3,6,14,0.72)', strokeWidth: 1.8,
    });
    if (e.credit) {
      const creditMax = 16.5, size = fitTextSize(ctx, e.credit, creditMax, rowWidth, 550, 12.5);
      text(ctx, e.credit, axis, creditY, size, 'rgba(196,208,226,0.86)', {
        align: 'center', weight: 550, baseline: 'alphabetic', maxWidth: rowWidth, shadow: true,
      });
    }
  }

  function normalizeWatermark(raw) {
    const fallback = isExtra() ? tr(DEFAULT_WATERMARK_ZH, DEFAULT_WATERMARK_EN) : isES() ? DEFAULT_WATERMARK_ES : isEN() ? DEFAULT_WATERMARK_EN : DEFAULT_WATERMARK_ZH;
    if (typeof raw !== 'string') return fallback;
    const clean = raw.replace(/[\r\n\t]+/g, ' ').trim();
    if (!clean || clean === DEFAULT_WATERMARK_EN || clean === DEFAULT_WATERMARK_ZH || clean === DEFAULT_WATERMARK_ES) return fallback;
    return Array.from(clean).slice(0, MAX_WATERMARK_CHARS).join('');
  }

  function preloadBuildCardAssets({ variant, loadout, movesById }) {
    if (!variant) return;
    editionCatalog();
    editionImprints();
    const theme = resolveTheme(variant);
    Object.values(KIT_FILES).forEach(file => loadImage(CARD_BASE + file));
    loadPortrait(variant);
    loadImage(theme.icon);
    loadImage(LEVEL_BADGE_SOURCE);
    loadImage(SCENE_BASE + theme.key + '.webp');
    const totemKey = PORTRAIT_FALLBACK[variant?.ch];
    if (totemKey) loadImage(`data/art/official/${totemKey}_MasteryIcon.png`);
    if (loadout && movesById) {
      [loadout.guest, ...(loadout.slots || [])].forEach(id => {
        const meta = id && movesById[id];
        if (meta && /^[a-z0-9_.-]+\.png$/i.test(meta.icon || '')) loadImage(ICON_BASE + meta.icon);
      });
    }
  }

  async function renderBuildCard({ variant, panel, allocation, loadout, movesById, watermark, quality = 'fhd',
    frameStyle = variant?.tier === 3 ? 'prism' : 'gold', transparent = true }) {
    const preset = EXPORT_PRESETS[quality] || EXPORT_PRESETS.fhd;
    const fast = !!preset.fast;
    const assetTimeout = fast ? 2500 : 7000;
    const loadAsset = src => loadImage(src, assetTimeout);
    const theme = resolveTheme(variant);
    const hdAssets = quality === 'fhd' || quality === 'qhd' || quality === 'uhd';
    const kitFiles = hdAssets ? KIT_FILES_HD : KIT_FILES;
    const iconBase = hdAssets ? ICON_BASE_HD : ICON_BASE;
    const kitPromise = Promise.all(Object.keys(KIT_FILES).map(async key => {
      const image = await loadAsset(CARD_BASE + kitFiles[key]);
      if (image || kitFiles[key] === KIT_FILES[key]) return [key, image];
      return [key, await loadAsset(CARD_BASE + KIT_FILES[key])];
    }));
    const movePromises = [loadout.guest, ...loadout.slots].map(async id => {
      if (!id) return null;
      const meta = movesById[id];
      if (!meta || !/^[a-z0-9_.-]+\.png$/i.test(meta.icon || '')) return { id, ...meta, icon: null };
      const iconFile = hdAssets ? meta.icon.replace(/\.png$/i, '.webp') : meta.icon;
      let icon = await loadAsset(iconBase + iconFile);
      if (!icon && hdAssets) icon = await loadAsset(ICON_BASE + meta.icon);
      return { id, ...meta, icon };
    });
    const totemKey = PORTRAIT_FALLBACK[variant?.ch];
    const charTotemPromise = totemKey ? loadAsset(`data/art/official/${totemKey}_MasteryIcon.png`) : Promise.resolve(null);
    const [kitEntries, portrait, elemIcon, charTotem, moves, catalog, imprints, scene, levelBadge] = await Promise.all([
      kitPromise, loadPortrait(variant, assetTimeout), loadAsset(theme.icon), charTotemPromise, Promise.all(movePromises), editionCatalog(), editionImprints(),
      loadAsset(SCENE_BASE + theme.key + '.webp'), loadAsset(LEVEL_BADGE_SOURCE),
    ]);
    const kit = Object.fromEntries(kitEntries);
    if (!fast) await document.fonts?.ready;

    const canvas = document.createElement('canvas');
    const scale = preset.scale;
    canvas.missingArtwork = !scene || !portrait.image || !levelBadge || moves.some(move => move && !move.icon);
    canvas.width = Math.round(CARD_W * scale);
    canvas.height = Math.round(CARD_H * scale);
    const ctx = canvas.getContext('2d', { alpha: transparent });
    if (!ctx) {
      canvas.width = canvas.height = 0;
      throw new Error('浏览器无法分配导出画布。');
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    try {
      ctx.textRendering = 'geometricPrecision';
      ctx.fontKerning = 'normal';
    } catch {}

    const geometry = portraitGeometry(GRID.portraitX, GRID.portraitY, GRID.portraitRadius);
    const portraitRect = portraitImageRect(portrait, geometry);
    const overhang = portraitOverhang(portrait, portraitRect);
    const bodyTop = overhang > 0 ? Math.ceil((overhang + 2) * scale) : 0;
    const height = (canvas.height - bodyTop) / scale;
    const artwork = { theme, scene, charTotem, height };
    if (!transparent && bodyTop > 0) {
      ctx.fillStyle = ELEMENT_MATERIALS[theme.key].background[2];
      ctx.fillRect(0, 0, canvas.width, bodyTop);
    }
    // The card body gives up only the height needed for the portrait's overhang.
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, bodyTop);
    ctx.beginPath();
    ctx.rect(0, 0, CARD_W, height);
    ctx.clip();

    const edition = editionFor(variant,catalog,window.SGM_I18N?.lang,imprints);
    const featured = featuredStats(panel);
    const shift = Math.max(0, hudRows(featured) - 1) * GRID.hudRowHeight;
    drawBackground(ctx, theme, charTotem, scene, height);
    drawPortraitStageLight(ctx, theme);
    drawPortraitFrame(ctx, kit.portraitFrame, theme, GRID.portraitX, GRID.portraitY, GRID.portraitRadius);
    drawProfile(ctx, variant, theme, levelBadge);
    drawKeyStats(ctx, featured, theme);
    drawSkills(ctx, kit, moves, allocation, artwork, scale, shift);
    drawPanel(ctx, panel, kit, artwork, shift);
    drawLightBlend(ctx, theme, height);
    drawOuterFrame(ctx, theme, height);
    drawCornerWeathering(ctx, theme, height);
    drawElementTrim(ctx, theme, height);
    if (!fast) applyFilmPostFX(canvas, preset, bodyTop);
    drawEditionImprint(ctx,edition,theme);
    if (frameStyle === 'prism') drawDiamondPrismFrame(ctx, theme, height);
    const rawWm = normalizeWatermark(watermark).replace(/\s*[·•|-]?\s*v\d+$/i, '').trim();
    const isDefaultWm = !rawWm || rawWm === DEFAULT_WATERMARK_ZH || rawWm === DEFAULT_WATERMARK_EN || rawWm === DEFAULT_WATERMARK_ES;
    const colophon = isDefaultWm ? (rawWm || 'SGM BUILD OPTIMIZER') : `SGM BUILD OPTIMIZER  ◆  ${rawWm}`;
    text(ctx, colophon, CARD_W - 43, height - 41, 13, 'rgba(236,214,166,0.56)', { align: 'right', weight: 650, maxWidth: 480, shadow: true });
    ctx.restore();
    ctx.setTransform(scale, 0, 0, scale, 0, bodyTop);
    drawPortraitTop(ctx, portrait, geometry, portraitRect, fast, bodyTop / scale);
    drawPortraitElement(ctx, elemIcon, geometry);
    return canvas;
  }

  function paintSkillSlotBadge(canvas, frameImg, iconImg, move, guest, cssSize) {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const px = Math.max(1, Math.round((cssSize || 58) * dpr));
    if (canvas.width !== px) canvas.width = px;
    if (canvas.height !== px) canvas.height = px;
    const ctx = canvas.getContext('2d');
    const s = px / SKILL_ART_SIZE;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.clearRect(0, 0, SKILL_ART_SIZE, SKILL_ART_SIZE);
    drawSkillArtwork(ctx, frameImg, iconImg, move, guest);
  }

  function skillFrameKey(move, guest) {
    return guest ? 'Assist' : !move ? null : (FRAMES[move.type] ? move.type : 'BB1');
  }

  function drawSkillArtwork(ctx, frameImg, iconImg, move, guest) {
    const VBOX = SKILL_ART_SIZE;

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
      return { x: VBOX / 2, y: VBOX / 2 };
    }

    if (!move && guest) {
      const def = FRAMES.Assist;
      const height = SLOT_FRAME_SIZE * GUEST_ART_SCALE;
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
      return { x: VBOX / 2, y: VBOX / 2 };
    }

    const special = !guest && move.type === 'SM';
    const def = FRAMES[skillFrameKey(move, guest)];
    const [center, centerY] = (guest || special) ? [116, 116] : [112, 118];
    const width = guest ? SLOT_FRAME_SIZE * def.w / def.h * GUEST_ART_SCALE : special ? SLOT_FRAME_SIZE : BB_FRAME_SIZE;
    const height = guest ? SLOT_FRAME_SIZE * GUEST_ART_SCALE : special ? SLOT_FRAME_SIZE : width * def.h / def.w;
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

    if (iconImg) drawMoveIcon(ctx, iconImg, holeCx, holeCy, bw, guest ? 'Assist' : special ? 'SM' : 'BB', guest ? by + bh : null);
    return { x: holeCx, y: holeCy };
  }

  async function renderSkillSlotBadge(canvas, { move = null, guest = false, iconSrc = null, fallbackIconSrc = null, size = 58 } = {}) {
    if (!canvas) return;
    const seq = (canvas._slotRenderSeq = (canvas._slotRenderSeq || 0) + 1);
    const frameKey = skillFrameKey(move, guest);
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

  // Permit data and offline-failure tests in Node without a DOM shim.
  if (typeof window === 'undefined') {
    if (typeof module === 'object') module.exports = { editionFor, editionCatalog, editionLayers, featuredStats, hudRows, CARD_W, CARD_H, GRID };
    return;
  }
  window.renderBuildCard = renderBuildCard;
  window.preloadBuildCardAssets = preloadBuildCardAssets;
  window.renderSkillSlotBadge = renderSkillSlotBadge;
  window.preloadSkillFrames = preloadSkillFrames;
})();

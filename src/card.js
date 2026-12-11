/* 斗士详情页风格的配装卡（对齐内环、嘉宾放大、招式名下置、阴影与胶片质感）。 */
(function () {
  const CARD_W = 1277;
  const CARD_H = 1288;
  // One print grid for the ledger, identity block and six move columns.
  // Coordinates are design pixels and remain unchanged at every export scale.
  const GRID = Object.freeze({
    inset: 36, ledgerTop: 32, ledgerHead: 132, statStep: 69,
    identityCenter: 608, characterBase: 665, titleBase: 731, subtitleBase: 761,
    ruleY: 772, badgeY: 779, portraitY: 752, portraitRadius: 137,
    hudX: 826, hudTop: 635, hudBottom: 907, cueBase: 871, creditBase: 902,
    divider: 928, allocationY: 951, slotY: 1154, moveNameBase: 1268, gutter: 12,
  });
  const PANEL_BOTTOM = GRID.ledgerHead + 7 * GRID.statStep;
  const SLOT_COL = (CARD_W - 2 * GRID.inset - 5 * GRID.gutter) / 6;
  const SLOT_FRAME_SIZE = 172;
  const BB_FRAME_SIZE = 194;
  const SLOT_ICON_SIZE = 116;
  const SPECIAL_ICON_SIZE = 134;
  const SM_ICON_SCALE = 0.92; // 新金框内径更大，白膜统一收 8% 留白
  const GUEST_ICON_SIZE = 172;
  const PORTRAIT_ZOOM = 1.12;
  const FONT = '"Noto Sans JP","Noto Sans KR","Noto Sans CJK JP","Noto Sans CJK KR","Noto Sans SC","Noto Sans CJK SC","PingFang SC","Microsoft YaHei","Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui,sans-serif';
  const DEFAULT_WATERMARK_EN = 'SGM Build Optimizer · zxylr.github.io';
  const DEFAULT_WATERMARK_ZH = 'SGM 招式配点优化器 · zxylr.github.io';
  const DEFAULT_WATERMARK_ES = 'Optimizador de builds de SGM · zxylr.github.io';
  const MAX_WATERMARK_CHARS = 28;
  const EXPORT_PRESETS = {
    preview: {
      key: 'preview',
      scale: 480 / 1277,    // 480×514：弹窗内固定 480p 缩略图
      fast: true,           // 跳过高清头像锐化和胶片后处理，先让预览出现
      caShift: 0,
      grainContrast: 1.08,
      grainSoftLight: 0,
      grainOverlay: 0,
      vignette: 0.18,
    },
    copy: {
      key: 'copy',
      scale: 720 / CARD_H, // 714×720：剪贴板专用的 HD 720P JPG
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
      scale: 1.5,          // 1916×1932：FHD 2K，PNG 通常 5~8MB，上限 8MB
      caShift: 0.00058,    // 温和径向色相差
      grainContrast: 1.12, // 轻柔胶片颗粒，显著降低 PNG 体积与噪点
      grainSoftLight: 0.14,
      grainOverlay: 0.03,
      vignette: 0.22,
    },
    qhd: {
      key: 'qhd',
      scale: 3,            // 3831×3864：QHD 4K，保留完整分辨率
      caShift: 0.00088,    // 鲜明但干净的径向色相差
      grainContrast: 1.28,
      grainSoftLight: 0.28,
      grainOverlay: 0.06,
      vignette: 0.26,
    },
    uhd: {
      key: 'uhd',
      scale: 6,            // 7662×7728：UHD 8K 原尺寸输出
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
  const PORTRAIT_BASE = 'data/art/portraits/';
  const ICON_BASE = 'data/icons/';
  const ICON_BASE_HD = 'data/icons-hd/';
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
  const ELEMENT_MATERIALS = {
    water: {
      background: ['#1c4562', '#0d304c', '#092133'],
      ledger: ['#142c42', '#0b1c2f', '#081321'],
      shelf: ['rgba(9,38,56,.84)', 'rgba(12,53,73,.56)', 'rgba(6,23,38,.92)'],
      trim: '#a5ebff',
      pattern: 'M-50 224 C160 34 320 317 539 160 S863 48 1240 143 M-20 264 C151 107 344 346 564 199 S909 106 1240 158 M17 286 C193 185 349 345 597 236 S918 135 1260 198',
      corner: 'M1 39 C11 38 4 16 20 8 C29 3 35 7 35 12 C31 7 21 9 17 16 C20 28 34 21 45 15 M9 44 C16 38 13 27 19 23 C30 32 43 19 56 12',
    },
    fire: {
      background: ['#473029', '#311a1c', '#250e15'],
      ledger: ['#2b2023', '#1a121a', '#100d15'],
      shelf: ['rgba(53,22,23,.86)', 'rgba(81,27,26,.56)', 'rgba(33,14,20,.92)'],
      trim: '#ffc189',
      pattern: 'M-15 251 L183 211 L253 154 L441 206 L540 116 L682 149 L820 65 L1006 129 L1240 64 M183 211 L216 267 L338 284 M540 116 L585 50 L654 15 M682 149 L754 213 L891 229 M1006 129 L1055 206 L1193 237',
      corner: 'M2 45 L13 28 L11 18 L27 6 L22 20 L42 12 L57 15 M12 47 L17 37 L27 32 L25 25 L40 21 L47 17',
    },
    wind: {
      background: ['#214842', '#133b32', '#102824'],
      ledger: ['#182f30', '#0f2124', '#0b151c'],
      shelf: ['rgba(13,42,38,.84)', 'rgba(21,63,49,.54)', 'rgba(9,29,29,.92)'],
      trim: '#baf6da',
      pattern: 'M-45 254 C164 320 261 86 497 140 S821 219 1240 -11 M-60 294 C159 334 261 124 496 175 S836 253 1260 39 M622 226 C858 280 946 139 1230 100',
      corner: 'M0 44 C22 40 11 18 30 11 C40 7 57 8 73 2 M9 44 C28 30 20 22 38 15 C50 12 62 13 74 8',
    },
    light: {
      background: ['#514235', '#3c321e', '#2c2416'],
      ledger: ['#333024', '#221c16', '#151316'],
      shelf: ['rgba(53,43,24,.82)', 'rgba(90,69,32,.52)', 'rgba(36,28,17,.91)'],
      trim: '#fff1bb',
      pattern: 'M110 300 L508 0 M258 300 L567 0 M403 300 L614 0 M597 300 L673 0 M787 300 L731 0 M960 300 L800 0 M1136 300 L868 0 M30 245 H1170',
      corner: 'M2 47 V28 L28 2 H51 M10 45 V33 L33 10 H51 M15 44 L44 15 M22 47 L51 18',
    },
    dark: {
      background: ['#362d51', '#231c3b', '#171225'],
      ledger: ['#261f38', '#181328', '#100e1d'],
      shelf: ['rgba(36,24,56,.84)', 'rgba(54,30,76,.55)', 'rgba(21,15,38,.92)'],
      trim: '#e1bcff',
      pattern: 'M-40 180 Q180 29 427 158 T940 162 Q1065 203 1250 133 M-20 236 C210 98 324 205 503 217 S890 201 1244 229 M17 279 Q233 205 454 257 T1174 235',
      corner: 'M0 45 C20 42 11 14 33 9 C45 6 56 8 67 3 M8 41 C25 33 15 19 35 14 C27 26 28 38 40 44',
    },
    neutral: {
      background: ['#3b4850', '#26313b', '#151e25'],
      ledger: ['#293039', '#171e27', '#101620'],
      shelf: ['rgba(28,39,48,.86)', 'rgba(62,76,85,.51)', 'rgba(19,29,39,.92)'],
      trim: '#dae5ee',
      pattern: 'M0 258 H168 L208 216 H990 L1032 258 H1200 M0 279 H191 L223 247 H974 L1006 279 H1200 M152 107 H439 M763 107 H1049 M461 107 H739',
      corner: 'M1 47 V26 L26 1 H67 M9 46 V30 L30 9 H67 M16 46 V33 L33 16 H51',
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
  const imageCache = new Map();
  const loadedImages = new Map();
  const iconBoundsCache = new WeakMap();
  const isEN = () => window.SGM_I18N?.lang === 'en';
  const isES = () => window.SGM_I18N?.lang === 'es';
  const isExtra = () => !!window.SGM_LOCALES?.get(window.SGM_I18N?.lang);
  const isIntl = () => isEN() || isES() || isExtra();
  const isLatin = () => isIntl() && !['ja','ko'].includes(window.SGM_I18N?.lang);
  const CARD_ES_TEXT = {
    '词条增益总览': 'BONIFICACIONES',
    '暂无头像': 'Sin retrato',
    '未选嘉宾': 'Sin invitado',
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
  const percent = value => value == null ? '—' : `${fmt.format(value)}%`;
  const signedPercent = value => {
    if (value == null) return '—';
    const n = Number(value);
    const body = `${fmt.format(Math.abs(n))}%`;
    if (n < 0) return `-${body}`;
    return `+${body}`;
  };
  const CARD_STAT_ES = {
    '攻击': 'Ataque', '生命': 'Salud', '血量': 'Salud', '穿透': 'Perforación', '防御': 'Defensa',
    '准度': 'Precisión', '抗性': 'Resistencia', '元素增益值': 'Bonificación elemental', '元素减益值': 'Penalización elemental',
    '元素增效值': 'Bonificación elemental', '元素减效值': 'Penalización elemental',
    '换人冷却时间': 'Recarga de relevo', '换人冷却': 'Recarga de relevo', '特别招式冷却时间': 'Recarga de mov. especial',
    '格挡效率+': 'Eficacia de bloqueo', '充条率': 'Ganancia de medidor', '暴击率': 'Prob. de crítico',
    '暴击抗性': 'Resistencia a críticos', '暴击伤害': 'Daño crítico', '生命%': 'Salud%',
    '攻击%': 'Ataque%', 'Debuff 抗性': 'Resistencia a efectos negativos', '暴伤': 'Daño crítico',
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
  const HUD_ES = {
    '攻击': { full: 'Ataque', short: 'ATQ' },
    '生命': { full: 'Salud', short: 'SAL' },
    '血量': { full: 'Salud', short: 'SAL' },
    '穿透': { full: 'Perforación', short: 'Perf.' },
    '暴击伤害': { full: 'Daño crítico', short: 'Daño crít.' },
    '暴击率': { full: 'Prob. de crítico', short: 'Prob. crít.' },
    '防御': { full: 'Defensa', short: 'Def.' },
    '暴击抗性': { full: 'Resistencia a críticos', short: 'Res. crít.' },
    '抗性': { full: 'Resistencia', short: 'Resist.' },
    '准度': { full: 'Precisión', short: 'Precisión' },
    '元素增益值': { full: 'Bonificación elemental', short: 'Bonif. elem.' },
    '元素增效值': { full: 'Bonificación elemental', short: 'Bonif. elem.' },
    '特别招式冷却时间': { full: 'Recarga de mov. especial', short: 'Rec. espec.' },
    '充条率': { full: 'Ganancia de medidor', short: 'Medidor' },
    '换人冷却时间': { full: 'Recarga de relevo', short: 'Rec. relevo' },
    '格挡效率+': { full: 'Eficacia de bloqueo', short: 'Bloqueo' },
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
  const statLabel = label => isExtra() ? window.SGM_I18N.statName(label) : isES() ? (CARD_STAT_ES[label] || window.SGM_I18N?.statName(label) || label)
    : isEN() ? (CARD_STAT_EN[label] || label) : label;
  const hudMeta = label => {
    const base = HUD_META[label] || { full: label, short: label, color: '#60a5fa' };
    if (isExtra()) {
      const full = statLabel(label);
      const short = window.SGM_LOCALES.get(window.SGM_I18N.lang)?.cardShort?.[label] || full;
      return {...base, full, short};
    }
    const en = isES() ? HUD_ES[label] : HUD_EN[label];
    return (isEN() || isES()) && en ? { ...base, ...en } : base;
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
    const raw = isES() || isExtra() ? (window.SGM_I18N?.moveName(move) || move.en || move.cn || fallback)
      : isEN() ? (move.en || move.cn || fallback) : (move.cn || move.en || fallback);
    const parts = raw.split(/\s*·\s*/);
    const title = window.SGM_I18N?.guestTitle?.(move) || (parts.length > 1 ? parts[parts.length - 1] : raw);
    const m = typeof move.id === 'string' ? move.id.match(/_([adflnw])\d*$/i) : null;
    const elem = m ? (isES() || isExtra() ? (window.SGM_I18N?.elementName(m[1].toLowerCase()) || '')
      : isEN() ? (window.SGM_I18N?.elementName(m[1].toLowerCase()) || '') : GUEST_ELEMENT[m[1].toLowerCase()]) : '';
    return elem ? `${elem} · ${title}` : title;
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

  function decoBox(ctx, x, y, w, h, cut, fill, outerEdge, innerGold = 'rgba(221,186,127,0.20)', elevated = false, topDiamond = false) {
    ctx.save();
    if (elevated) {
      ctx.shadowColor = 'rgba(2,7,18,.52)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
    }
    chamferPath(ctx, x, y, w, h, cut);
    ctx.fillStyle = fill;
    ctx.fill();
    if (outerEdge) {
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = outerEdge;
      ctx.stroke();
    }
    if (innerGold) {
      ctx.shadowColor = 'transparent';
      chamferPath(ctx, x + 3.5, y + 3.5, w - 7, h - 7, Math.max(2, cut - 2.5));
      ctx.lineWidth = 0.85;
      ctx.strokeStyle = innerGold;
      ctx.stroke();
    }
    if (topDiamond) {
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(228,196,136,0.82)';
      ctx.translate(x + w / 2, y + 0.5);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-3.4, -3.4, 6.8, 6.8);
    }
    ctx.restore();
  }

  function drawNumberWithUnit(ctx, numStr, unitStr, rightX, y, size, color, {
    weight = 800, unitScale = 0.78, unitColor = null, shadow = true, gap = 1,
  } = {}) {
    const base = y + size * 0.31;
    if (!unitStr) {
      text(ctx, numStr, rightX, base, size, color, { align: 'right', weight, shadow, baseline: 'alphabetic' });
      return;
    }
    const uSize = Math.max(10, Math.round(size * unitScale));
    ctx.save();
    ctx.font = `${Math.max(500, weight - 120)} ${uSize}px ${FONT}`;
    const uW = ctx.measureText(unitStr).width;
    ctx.restore();
    text(ctx, unitStr, rightX, base, uSize, unitColor || color, {
      align: 'right', weight: Math.max(500, weight - 120), shadow, baseline: 'alphabetic',
    });
    text(ctx, numStr, rightX - uW - gap, base, size, color, {
      align: 'right', weight, shadow, baseline: 'alphabetic',
    });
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

  function drawMoveIcon(ctx, icon, holeCx, holeCy, holeSize, kind, alignBottom = null) {
    if (!icon || !icon.naturalWidth) return;
    const spec = SPRITE_RING[kind];
    ctx.save();
    ctx.shadowColor = 'rgba(3,8,20,.72)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    const matchesSpec = spec && Math.abs(icon.naturalWidth / icon.naturalHeight - spec.w / spec.h) < 0.015;
    if (matchesSpec) {
      // 按比例识别 1× / 2× 官方白膜，统一缩放到同一视觉尺寸。
      const scale = holeSize / spec.size * (kind === 'SM' ? SM_ICON_SCALE : 1);
      ctx.drawImage(icon, 0, 0, icon.naturalWidth, icon.naturalHeight,
        holeCx - spec.cx * scale, holeCy - spec.cy * scale, spec.w * scale, spec.h * scale);
    } else {
      const bounds = iconBounds(icon);
      if (bounds) {
        const { left, top, w, h } = bounds;
        const iconSize = kind === 'Assist' ? GUEST_ICON_SIZE : kind === 'SM' ? SPECIAL_ICON_SIZE * SM_ICON_SCALE : SLOT_ICON_SIZE;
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

  function scenePath(ctx, description, fill, stroke, width = 1) {
    const path = new Path2D(description);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(path);
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke(path);
    }
  }

  function sceneDrops(ctx, drops, color) {
    ctx.fillStyle = color;
    for (const [x, y, r] of drops) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Scene coordinates are local to the identity strip. The crest and its
  // echoes can extend past the portrait frame while its sprite layers last.
  const ELEMENT_STAGE = {
    water(ctx) {
      const swell = sceneGradient(ctx, 30, 38, 234, 319, [
        [0, '#63b9dc'], [.23, '#227da8'], [.57, '#185584'], [1, '#102d4d'],
      ]);
      scenePath(ctx, `M-24 321 C47 285 35 201 54 148 C78 69 131 34 189 24
        C244 12 304 41 315 88 C300 73 270 65 242 73
        C194 89 204 149 241 183 C303 242 424 243 524 274
        C650 314 748 272 879 285 S1070 306 1220 266 L1220 331 Z`, swell);
      const face = sceneGradient(ctx, 53, 56, 256, 292, [
        [0, '#a3edff'], [.27, '#3c9dbf'], [.62, '#18668f'], [1, 'rgba(15,60,88,0)'],
      ]);
      scenePath(ctx, `M-12 306 C48 277 50 203 76 134 C106 54 177 24 229 34
        C268 41 291 58 302 82 C275 62 246 63 223 80
        C169 114 185 183 234 219 C275 252 321 268 370 280
        C271 275 219 243 182 219 C113 171 111 128 147 87
        C98 118 93 176 85 222 C72 267 41 298 -12 320 Z`, face);
      scenePath(ctx, `M48 223 C53 144 100 63 173 42 C219 27 277 49 300 77
        C294 64 287 47 264 34 C276 38 287 43 297 55
        C299 39 284 26 260 18 C269 8 248 4 236 10
        C230 -2 203 8 198 16 C184 7 157 20 154 31
        C133 27 108 44 103 57 C75 63 52 91 50 107
        C59 101 68 97 75 95 C52 136 48 178 48 223 Z`,
      sceneGradient(ctx, 61, 123, 298, 25, [
        [0, 'rgba(102,205,231,.18)'], [.45, '#c3f4ff'], [.76, '#e8fcff'], [1, '#93e4f6'],
      ]));
      scenePath(ctx, 'M22 300 C91 283 93 212 117 179 M267 209 C333 255 400 245 500 270 C591 290 658 304 746 286 M585 309 C717 292 763 307 871 301 S1044 290 1142 301',
        null, 'rgba(134,219,240,.56)', 2.3);
      scenePath(ctx, 'M28 267 C49 241 53 194 62 175 M147 47 C175 33 206 29 227 36 M232 80 C253 62 292 68 307 85 M346 269 C422 264 492 290 562 295',
        null, 'rgba(230,252,255,.76)', 2.1);
      const wash = sceneGradient(ctx, 333, 211, 587, 304, [
        [0, '#d5f9ff'], [.22, '#77c9e0'], [.61, 'rgba(49,136,181,.58)'], [1, 'rgba(14,76,118,0)'],
      ]);
      scenePath(ctx, `M280 249 C319 253 353 243 362 223 C368 208 354 197 338 202
        C356 184 391 194 389 213 C388 230 372 239 368 249
        C390 248 415 231 432 234 C416 241 414 249 419 253
        C475 263 541 268 598 301 C534 288 480 295 411 281
        C363 272 316 277 280 249 Z`, wash);
      scenePath(ctx, 'M342 203 C358 195 377 199 381 209 M368 246 C384 242 410 232 431 234 M325 258 C392 276 463 260 541 286',
        null, 'rgba(214,250,255,.74)', 2.6);
      sceneDrops(ctx, [[19,123,2],[38,107,3],[60,70,2],[95,36,3],[148,15,2],[279,9,2],[313,47,3],[323,68,2],[325,89,2],[366,187,2.5],[388,181,2],[398,196,3],[405,218,1.8],[438,227,2],[468,261,2.5]], '#c4f4ff');
    },
    fire(ctx) {
      const wall = sceneGradient(ctx, 0, -14, 170, 322, [
        [0, '#ffd189'], [.30, '#d25b37'], [.70, '#792923'], [1, '#371920'],
      ]);
      scenePath(ctx, `M-21 325 C36 273 -6 231 22 182 C41 148 33 107 25 78
        C71 99 86 142 80 181 C126 139 96 104 115 60
        C123 41 144 21 154 5 C155 56 208 77 197 128
        C255 112 271 71 267 48 C314 96 274 164 311 207
        C334 230 373 245 412 253 C504 274 546 292 638 290
        C774 288 842 323 970 288 C1094 256 1168 291 1210 251 L1210 331 Z`, wall);
      const inner = sceneGradient(ctx, 75, 58, 147, 317, [
        [0, '#fff1b6'], [.21, '#ffad59'], [.54, '#e36e39'], [1, 'rgba(155,55,40,.22)'],
      ]);
      scenePath(ctx, `M-12 313 C42 286 39 235 52 204 C67 173 62 140 55 126
        C99 146 78 205 107 223 C160 203 133 157 140 132
        C151 96 147 81 138 62 C181 86 183 133 176 161
        C211 146 239 124 254 105 C250 166 283 204 332 230
        C389 263 466 278 551 302 C448 299 369 292 294 277
        C232 265 211 247 175 244 C130 242 125 287 68 311 L-12 329 Z`, inner);
      scenePath(ctx, `M12 299 C50 271 57 223 60 194 C75 221 70 241 100 248
        C145 244 150 216 157 200 C167 226 193 242 226 247
        C193 250 174 246 140 258 C92 278 66 311 12 319 Z`,
      sceneGradient(ctx, 34, 219, 195, 321, [[0,'#ffe6a0'],[.54,'#ff9357'],[1,'rgba(253,105,63,0)']]));
      const flare = sceneGradient(ctx, 341, 126, 389, 309, [
        [0, '#ffbc6d'], [.48, '#d65f36'], [.77, '#95392d'], [1, 'rgba(143,44,36,0)'],
      ]);
      scenePath(ctx, `M276 293 C319 271 350 247 345 215 C341 184 359 162 372 143
        C367 180 402 194 394 224 C419 212 426 191 424 178
        C454 211 418 232 430 254 C442 265 477 274 496 295
        C433 279 387 308 276 293 Z`, flare);
      scenePath(ctx, `M290 298 C329 282 369 256 367 228 C367 213 366 199 371 190
        C381 219 389 228 382 248 Q412 235 415 218
        C423 238 402 252 416 267 Q433 280 450 288 Q381 282 290 298 Z`,
      sceneGradient(ctx, 367, 199, 397, 292, [[0,'#ffe2a2'],[.46,'#ff9b52'],[1,'rgba(216,69,36,0)']]));
      scenePath(ctx, 'M20 287 L47 259 L41 238 L70 221 M239 293 L280 276 L310 284 L338 266 M363 319 L398 302 L429 302 L455 290 M870 315 L916 305 L948 284 L1014 292',
        null, 'rgba(255,140,78,.56)', 2.1);
      scenePath(ctx, 'M356 148 l5 -11 M395 171 l3 -9 M433 167 l7 -11 M458 231 l7 -5 M317 179 l2 -7',
        null, 'rgba(255,195,119,.72)', 2.6);
      sceneDrops(ctx, [[16,109,2],[38,58,2],[87,88,3],[105,40,2],[228,67,2],[292,22,3],[327,108,2.4],[352,156,2],[332,169,1.5],[399,126,2.5],[449,178,2],[472,254,1.7]], '#ffd28e');
    },
    wind(ctx) {
      const ribbon = sceneGradient(ctx, 0, 76, 697, 282, [
        [0,'#bdebd6'],[.22,'#54b89d'],[.5,'rgba(85,166,149,.7)'],[1,'rgba(77,168,147,.04)'],
      ]);
      scenePath(ctx, `M-18 234 C76 250 125 187 127 138 C129 81 79 58 5 82
        C65 24 149 29 170 88 C201 174 109 238 68 257
        C173 266 292 240 414 162 C526 92 636 39 762 53
        C628 74 532 145 444 208 C305 313 122 325 -18 285 Z`, ribbon);
      scenePath(ctx, `M-18 310 C119 342 254 289 360 238 C459 189 582 143 700 158
        C588 161 504 221 398 275 C286 331 157 350 -18 331 Z`,
      sceneGradient(ctx, 0, 305, 747, 179, [[0,'#77cbb5'],[.41,'#c1f1db'],[1,'rgba(143,224,197,0)']]));
      scenePath(ctx, 'M8 74 C103 35 173 106 138 179 S46 280 1 266 M89 274 C229 282 326 231 434 158 S654 56 750 57 M152 312 C395 297 441 182 679 169 M706 275 C840 308 961 246 1099 221',
        null, 'rgba(219,255,241,.59)', 2.4);
      scenePath(ctx, 'M53 110 C70 96 91 96 109 102 C98 117 77 121 53 110 Z M319 188 C331 169 347 165 362 170 C354 185 337 187 319 188 Z M414 264 C432 248 454 248 470 256 C453 266 439 269 414 264 Z',
        'rgba(180,237,213,.56)');
    },
    light(ctx) {
      const rays = ctx.createRadialGradient(164, 145, 44, 164, 145, 520);
      rays.addColorStop(0, '#ffebaa');
      rays.addColorStop(.29, 'rgba(255,216,133,.48)');
      rays.addColorStop(.69, 'rgba(227,173,88,.18)');
      rays.addColorStop(1, 'rgba(252,219,150,0)');
      ctx.fillStyle = rays;
      for (let i = 0; i < 18; i++) {
        const direction = i * Math.PI / 9;
        const spread = i % 3 === 0 ? .21 : .09;
        ctx.beginPath();
        ctx.moveTo(164, 145);
        ctx.arc(164, 145, 510, direction - spread, direction + spread);
        ctx.closePath();
        ctx.fill();
      }
      const ring = sceneGradient(ctx, 16, 0, 339, 315, [[0,'#fff3cd'],[.38,'#c68e46'],[.68,'#fff1bb'],[1,'#8a602f']]);
      for (const [radius, width] of [[156,4],[172,1.8],[192,1]]) {
        ctx.beginPath();
        ctx.arc(164, 145, radius, 0, Math.PI * 2);
        ctx.strokeStyle = ring;
        ctx.lineWidth = width;
        ctx.stroke();
      }
      for (const [x,y,r] of [[37,67,9],[28,257,5],[289,60,8],[323,125,4],[369,86,5],[432,277,7],[575,303,4]]) {
        ctx.save();
        ctx.translate(x,y);
        ctx.scale(r,r);
        scenePath(ctx, 'M -1 0 Q 0 0 0 -1 Q 0 0 1 0 Q 0 0 0 1 Q 0 0 -1 0 Z', '#fff2c7');
        ctx.restore();
      }
    },
    dark(ctx) {
      const shadow = sceneGradient(ctx, 0, 146, 485, 310, [[0,'#140d27'],[.45,'#392550'],[1,'rgba(36,21,59,0)']]);
      scenePath(ctx, `M-8 7 C94 12 95 103 189 168 C276 228 391 192 508 235
        C385 237 350 317 198 329 L-8 329 Z M1210 16 Q1050 34 984 127
        Q1048 92 1210 146 Z`, shadow);
      const corona = ctx.createRadialGradient(203, 150, 132, 203, 150, 249);
      corona.addColorStop(0,'rgba(142,67,205,0)');
      corona.addColorStop(.28,'rgba(179,120,233,.61)');
      corona.addColorStop(.58,'rgba(125,75,169,.22)');
      corona.addColorStop(1,'rgba(108,61,151,0)');
      ctx.fillStyle = corona;
      ctx.fillRect(-46, 0, 498, 321);
      ctx.fillStyle = sceneGradient(ctx, 212, 9, 212, 311, [[0,'#1a1429'],[.62,'#171022'],[1,'#211630']]);
      ctx.beginPath();
      ctx.arc(203, 151, 151, 0, Math.PI * 2);
      ctx.fill();
      const rim = sceneGradient(ctx, 313, 34, 291, 310, [
        [0,'#f5d9ff'],[.29,'#c995f3'],[.65,'#804fb1'],[1,'rgba(123,73,176,.2)'],
      ]);
      scenePath(ctx, `M198 0 C280 -4 352 55 356 141 C362 232 291 302 199 302
        C276 282 336 223 334 145 C333 68 275 16 198 0 Z`, rim);
      scenePath(ctx, 'M29 140 C33 54 101 6 178 2 M321 41 C370 81 379 144 364 192 M245 311 C332 304 345 255 409 258 C476 263 496 309 570 308',
        null, 'rgba(222,180,250,.54)', 1.9);
      sceneDrops(ctx, [[20,69,2],[65,32,1.4],[25,187,1.7],[344,69,1.6],[376,98,2.4],[384,162,1.5],[420,209,1.3]], '#e4c1f9');
    },
    neutral(ctx) {
      const metal = sceneGradient(ctx, 30, 30, 290, 300, [
        [0,'#a7bdcb'],[.22,'#536a7a'],[.44,'#2b3d4a'],[.70,'#748a98'],[1,'#29343c'],
      ]);
      scenePath(ctx, `M77 0 H251 L336 70 V218 L251 300 H77 L-8 218 V70 Z`,
        metal, '#a9b9c5', 2);
      scenePath(ctx, `M90 20 H237 L312 84 V206 L237 278 H90 L16 206 V84 Z`,
        '#202e39', '#111e26', 4);
      scenePath(ctx, 'M73 10 H258 L325 67 M325 218 L252 288 H72 M4 210 V80 M309 97 V196 M44 274 H6 M283 271 H358 L386 294 H633',
        null, 'rgba(219,230,238,.67)', 2);
      for (let y = 46; y < 264; y += 5) {
        line(ctx, 26, y, 306, y,'rgba(172,194,209,.09)', .8);
      }
      sceneDrops(ctx, [[35,75,4],[290,75,4],[35,224,4],[290,224,4]], '#9fb4c0');
      sceneDrops(ctx, [[35,75,1.7],[290,75,1.7],[35,224,1.7],[290,224,1.7]], '#303f4a');
    },
  };

  function drawElementStage(ctx, theme, top) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(GRID.inset, top, CARD_W - GRID.inset * 2, GRID.divider - top);
    ctx.clip();
    ctx.translate(GRID.inset, top);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ELEMENT_STAGE[theme.key](ctx);
    ctx.restore();
  }

  function drawElementTexture(ctx, theme, x, y, w, h, opacity) {
    const material = ELEMENT_MATERIALS[theme.key];
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(w / 1200, h / 300);
    ctx.globalAlpha = opacity;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    scenePath(ctx, material.pattern, null, material.trim, 2.8);
    ctx.restore();
  }

  function drawElementTrim(ctx, theme) {
    const material = ELEMENT_MATERIALS[theme.key];
    for (const [x, y, sx, sy] of [[21,21,1,1],[CARD_W-21,21,-1,1],
      [21,CARD_H-21,1,-1],[CARD_W-21,CARD_H-21,-1,-1]]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sx, sy);
      ctx.lineJoin = 'round';
      ctx.globalAlpha = .64;
      scenePath(ctx, material.corner, null, '#080e16', 4.8);
      scenePath(ctx, material.corner, null, material.trim, 1.9);
      ctx.restore();
    }
  }

  function drawTotemField(ctx, charTotem, heroX, heroY, heroRadius) {
    if (!charTotem) return;
    const stepX = 132, stepY = 128, iconSize = 68;
    const angle = -.36, cos = Math.cos(angle), sin = Math.sin(angle);
    const reach = Math.hypot(CARD_W, CARD_H) / 2 + Math.max(stepX, stepY) * 1.5;
    const cols = Math.ceil(reach / stepX), rows = Math.ceil(reach / stepY);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = .058;
    ctx.translate(CARD_W / 2, CARD_H / 2);
    ctx.rotate(angle);
    for (let row = -rows; row <= rows; row++) {
      const y = row * stepY;
      const offset = (row & 1) ? stepX / 2 : 0;
      for (let col = -cols; col <= cols; col++) {
        const x = col * stepX + offset;
        const wx = CARD_W / 2 + x * cos - y * sin;
        const wy = CARD_H / 2 + x * sin + y * cos;
        if (wx < -iconSize || wx > CARD_W + iconSize || wy < -iconSize || wy > CARD_H + iconSize) continue;
        if (Math.hypot(wx - heroX, wy - heroY) < heroRadius + iconSize * 1.2) continue;
        ctx.drawImage(charTotem, x - iconSize / 2, y - iconSize / 2, iconSize, iconSize);
      }
    }
    ctx.restore();
  }

  function drawBackground(ctx, theme, charTotem) {
    const [top, middle, bottom] = ELEMENT_MATERIALS[theme.key].background;
    ctx.fillStyle = sceneGradient(ctx, 0, 0, 0, CARD_H, [[0, top], [.55, middle], [1, bottom]]);
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    const heroX = GRID.identityCenter;
    // 大图腾锚在身份文字区，不随左侧头像的上移而移动。
    const heroY = 788;
    const heroSize = 340;
    const heroRadius = heroSize / 2;
    const stageTop = PANEL_BOTTOM - 8;

    // The mastery emblem is ink in the background. A diagonal field covers the
    // whole card, but a clear halo keeps small marks off the hero emblem.
    drawTotemField(ctx, charTotem, heroX, heroY, heroRadius);

    // A quiet ink pool separates the large emblem from the lit stage behind it.
    if (charTotem) {
      const halo = ctx.createRadialGradient(heroX, heroY, heroRadius * .28, heroX, heroY, heroRadius * 1.55);
      halo.addColorStop(0, 'rgba(4,9,20,.24)');
      halo.addColorStop(.58, 'rgba(4,9,20,.13)');
      halo.addColorStop(1, 'rgba(4,9,20,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(heroX - heroRadius * 1.6, heroY - heroRadius * 1.6, heroRadius * 3.2, heroRadius * 3.2);
    }

    drawElementStage(ctx, theme, stageTop);

    // 按元素色系渲染更通透的氛围光晕
    const sheen = ctx.createRadialGradient(210, GRID.portraitY + 2, 24, 210, GRID.portraitY + 2, 620);
    sheen.addColorStop(0, theme.rim[0]);
    sheen.addColorStop(0.55, theme.rim[1]);
    sheen.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // Keep the hero emblem crisp above the lighting. Its footprint is already
    // excluded from the tile field and its own ink halo.
    if (charTotem) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = .132;
      ctx.drawImage(charTotem, GRID.identityCenter - heroRadius, heroY - heroRadius, heroSize, heroSize);
      ctx.restore();
    }
  }

  function drawOuterFrame(ctx, theme) {
    const W = CARD_W, H = CARD_H;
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

  function drawDiamondPrismFrame(ctx, theme) {
    const W = CARD_W, H = CARD_H;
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

  function drawPanel(ctx, { headline, rows, meta }, kit, variant, theme) {
    const left = GRID.inset, right = CARD_W - left, center = CARD_W / 2;
    const top = GRID.ledgerTop, headerLine = GRID.ledgerHead, bottom = PANEL_BOTTOM, rowHeight = GRID.statStep;
    const headMid = (top + headerLine) / 2;
    const pw = right - left, ph = bottom - top;

    // 1. 黑曜钢琴漆玻璃底板：深邃暗调 + 柔润斜向绸面反光
    ctx.save();
    ctx.shadowColor = 'rgba(2,4,10,0.72)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    chamferPath(ctx, left, top, pw, ph, 12);
    const [topInk, middleInk, bottomInk] = ELEMENT_MATERIALS[theme.key].ledger;
    ctx.fillStyle = sceneGradient(ctx, left, top, left, bottom, [[0, topInk], [.55, middleInk], [1, bottomInk]]);
    ctx.fill();
    ctx.restore();

    // 裁切内景：顶部缎面暖金头栏底光 + 左上微斜玻璃反光 + 柔和奇偶行纹理
    ctx.save();
    chamferPath(ctx, left + 1, top + 1, pw - 2, ph - 2, 11);
    ctx.clip();

    // 顶栏（攻击/血量）微暗香槟铜金丝绒衬底
    const headWash = ctx.createLinearGradient(left, top, left, headerLine);
    headWash.addColorStop(0, theme.keyLight[0]);
    headWash.addColorStop(0.55, theme.keyLight[1]);
    headWash.addColorStop(1, 'rgba(12,18,30,0.0)');
    ctx.fillStyle = headWash;
    ctx.fillRect(left, top, pw, headerLine - top);

    // 极轻光学玻璃斜向柔光带（纯表面质感）
    const glassSheen = ctx.createLinearGradient(left, top, left + pw * 0.58, top + ph * 0.65);
    glassSheen.addColorStop(0.00, 'rgba(255,250,240,0.055)');
    glassSheen.addColorStop(0.32, 'rgba(218,234,255,0.02)');
    glassSheen.addColorStop(0.60, 'rgba(255,255,255,0)');
    ctx.fillStyle = glassSheen;
    ctx.fillRect(left, top, pw, ph);

    drawElementTexture(ctx, theme, left, top, pw, ph, .053);

    // 柔和偶数行丝绒明暗交替
    for (let i = 0; i < rows.length; i++) {
      if (i % 2 === 1) {
        const ry = headerLine + i * rowHeight;
        ctx.fillStyle = 'rgba(255,255,255,0.022)';
        ctx.fillRect(left + 12, ry + 1, pw - 24, rowHeight - 2);
      }
    }
    ctx.restore();

    // 2. 双层微倒角锻金边框（外框丝绒金 + 内暗槽 + 顶缘微高光）
    ctx.save();
    const borderGrad = ctx.createLinearGradient(left, top, right, bottom);
    borderGrad.addColorStop(0.00, 'rgba(246,222,170,0.52)');
    borderGrad.addColorStop(0.35, 'rgba(202,166,104,0.34)');
    borderGrad.addColorStop(0.70, 'rgba(148,176,214,0.22)');
    borderGrad.addColorStop(1.00, 'rgba(214,178,116,0.36)');
    chamferPath(ctx, left, top, pw, ph, 12);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = borderGrad;
    ctx.stroke();

    chamferPath(ctx, left + 2.2, top + 2.2, pw - 4.4, ph - 4.4, 10.2);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(2,5,12,0.72)';
    ctx.stroke();

    // 顶缘受光细高光
    const topGlint = ctx.createLinearGradient(left + 16, 0, right - 16, 0);
    topGlint.addColorStop(0, 'rgba(255,248,226,0)');
    topGlint.addColorStop(0.25, 'rgba(255,248,226,0.32)');
    topGlint.addColorStop(0.50, 'rgba(255,248,226,0.48)');
    topGlint.addColorStop(0.75, 'rgba(255,248,226,0.24)');
    topGlint.addColorStop(1, 'rgba(255,248,226,0)');
    line(ctx, left + 16, top + 1.2, right - 16, top + 1.2, topGlint, 1.1);
    ctx.restore();

    // 3. 精致渐隐金丝分隔线与刻槽中轴线
    const hGold = ctx.createLinearGradient(left + 18, 0, right - 18, 0);
    hGold.addColorStop(0, 'rgba(214,180,118,0.08)');
    hGold.addColorStop(0.5, 'rgba(238,208,148,0.68)');
    hGold.addColorStop(1, 'rgba(214,180,118,0.08)');
    line(ctx, left + 18, headerLine, right - 18, headerLine, hGold, 1.5);
    line(ctx, left + 18, headerLine + 1.5, right - 18, headerLine + 1.5, 'rgba(2,4,10,0.55)', 1);

    const vDiv = ctx.createLinearGradient(0, top + 16, 0, bottom - 16);
    vDiv.addColorStop(0, 'rgba(182,198,222,0.04)');
    vDiv.addColorStop(0.16, 'rgba(216,192,146,0.26)');
    vDiv.addColorStop(0.84, 'rgba(148,176,214,0.22)');
    vDiv.addColorStop(1, 'rgba(148,176,214,0.04)');
    line(ctx, center, top + 18, center, bottom - 16, vDiv, 1.1);
    line(ctx, center + 1.1, top + 18, center + 1.1, bottom - 16, 'rgba(2,4,10,0.45)', 0.9);

    const fallbackBases = [
      meta?.baseAtk ?? (variant?.atk ? Math.ceil(variant.atk * 1.5 * 12.8) : null),
      meta?.baseHp ?? (variant?.hp ? Math.ceil(variant.hp * 1.5 * 12.8) : null),
    ];
    headline.forEach((stat, i) => {
      const x = i === 0 ? left : center;
      const end = (i === 0 ? center : right) - 28;
      const icon = i === 0 ? kit.Power : kit.Health;
      if (icon) {
        // 沉入式暗釉圆形图标槽（单圈细金高光唇边，无繁杂双环）
        const icx = x + 57, icy = headMid;
        ctx.save();
        ctx.beginPath();
        ctx.arc(icx, icy, 31, 0, Math.PI * 2);
        const wellG = ctx.createRadialGradient(icx, icy - 8, 4, icx, icy, 32);
        wellG.addColorStop(0, 'rgba(28,38,56,0.85)');
        wellG.addColorStop(1, 'rgba(6,9,16,0.94)');
        ctx.fillStyle = wellG;
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = 'rgba(232,202,142,0.34)';
        ctx.stroke();
        ctx.shadowColor = 'rgba(2,5,14,.75)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 3;
        ctx.drawImage(icon, x + 28, headMid - 29, 58, 58);
        ctx.restore();
      }
      const baseVal = stat.base ?? fallbackBases[i];
      const bonus = baseVal != null ? Math.round(stat.value - baseVal) : 0;
      const headChanged = baseVal != null && bonus > 0;
      text(ctx, statLabel(stat.label), x + (icon ? 104 : 28), headMid, 34, headChanged ? COLORS.ink : COLORS.soft, {
        weight: headChanged ? 700 : 620, shadow: headChanged,
      });

      if (headChanged) {
        const baseStr = fmt.format(Math.round(baseVal));
        const plusStr = ' + ';
        const bonusStr = fmt.format(bonus);
        const maxW = 352;
        let size = 39;
        ctx.save();
        ctx.font = `700 ${size}px ${FONT}`;
        const bW0 = ctx.measureText(baseStr).width;
        ctx.font = `650 ${Math.round(size * 0.84)}px ${FONT}`;
        const pW0 = ctx.measureText(plusStr).width;
        ctx.font = `800 ${size}px ${FONT}`;
        const nW0 = ctx.measureText(bonusStr).width;
        const totalW = bW0 + pW0 + nW0;
        if (totalW > maxW) size = Math.max(27, Math.floor(size * (maxW / totalW)));
        const pSize = Math.round(size * 0.84);
        ctx.font = `800 ${size}px ${FONT}`;
        const nW = ctx.measureText(bonusStr).width;
        ctx.font = `650 ${pSize}px ${FONT}`;
        const pW = ctx.measureText(plusStr).width;
        ctx.restore();
        text(ctx, bonusStr, end, headMid, size, COLORS.accent, { align: 'right', weight: 800, shadow: true });
        text(ctx, plusStr, end - nW, headMid, pSize, 'rgba(125,242,104,0.82)', { align: 'right', weight: 650, shadow: true });
        text(ctx, baseStr, end - nW - pW, headMid, size, COLORS.ink, { align: 'right', weight: 700, shadow: true });
      } else {
        text(ctx, fmt.format(stat.value), end, headMid, 40, COLORS.ink,
          { align: 'right', weight: 700, maxWidth: 330, shadow: false });
      }
    });

    rows.forEach((pair, i) => {
      const y = headerLine + i * rowHeight;
      if (i > 0) {
        line(ctx, left + 18, y, right - 18, y, 'rgba(164,186,216,0.12)', 0.9);
        line(ctx, left + 18, y + 0.9, right - 18, y + 0.9, 'rgba(2,4,10,0.42)', 0.8);
      }
      pair.forEach((stat, j) => {
        const x = j === 0 ? left : center;
        const end = (j === 0 ? center : right) - 28;
        const mid = y + rowHeight / 2;
        const changed = statChanged(stat, meta);
        if (changed) {
          // 柔和微发光细柱指示条 + 极轻暗翡翠底光
          ctx.save();
          const rowGlow = ctx.createLinearGradient(x + 12, 0, x + 220, 0);
          rowGlow.addColorStop(0, 'rgba(125,242,104,0.065)');
          rowGlow.addColorStop(1, 'rgba(125,242,104,0)');
          ctx.fillStyle = rowGlow;
          ctx.fillRect(x + 12, y + 2, 208, rowHeight - 4);
          ctx.beginPath();
          ctx.roundRect(x + 15, mid - 12, 3.2, 24, 1.6);
          ctx.fillStyle = COLORS.accent;
          ctx.shadowColor = 'rgba(125,242,104,0.62)';
          ctx.shadowBlur = 7;
          ctx.fill();
          ctx.restore();
        }
        const lblText = statLabel(stat.label);
        const lblSize = fitTextSize(ctx, lblText, 30, 310, changed ? 680 : 580, 23);
        const lblColor = changed ? '#ecf3ff' : COLORS.quiet;
        text(ctx, lblText, x + 28, mid, lblSize, lblColor, { weight: changed ? 680 : 580 });
        const rawPct = signedPercent(stat.value);
        const numPart = rawPct.endsWith('%') ? rawPct.slice(0, -1) : rawPct;
        const valColor = changed ? COLORS.accent : COLORS.soft;
        const unitColor = changed ? 'rgba(125,242,104,0.78)' : COLORS.quiet;
        drawNumberWithUnit(ctx, numPart, '%', end, mid, 34, valColor, {
          weight: changed ? 800 : 650, unitScale: 0.78, unitColor, shadow: changed, gap: 1.5,
        });
      });

      // 第 7 行右侧：精致压纹八芒罗盘玫瑰金印章 + 暗金微角线
      if (i === rows.length - 1 && pair.length === 1) {
        ctx.save();
        const cxSeal = right - 68, cySeal = y + rowHeight * 0.5;
        // 双同心细金压纹环
        ctx.strokeStyle = 'rgba(232,200,138,0.28)';
        ctx.lineWidth = 1.0;
        ctx.beginPath(); ctx.arc(cxSeal, cySeal, 21, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(232,200,138,0.16)';
        ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.arc(cxSeal, cySeal, 15.5, 0, Math.PI * 2); ctx.stroke();

        // 八芒星针（四正长芒 + 四斜短芒）
        for (let k = 0; k < 8; k++) {
          const ang = (k * Math.PI) / 4;
          const major = k % 2 === 0;
          const rOut = major ? 20.5 : 13.5;
          const rSide = major ? 3.2 : 2.2;
          ctx.save();
          ctx.translate(cxSeal, cySeal);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(0, -rOut);
          ctx.lineTo(rSide, 0);
          ctx.lineTo(0, rOut);
          ctx.lineTo(-rSide, 0);
          ctx.closePath();
          ctx.fillStyle = major ? 'rgba(238,208,148,0.30)' : 'rgba(222,188,124,0.18)';
          ctx.fill();
          ctx.restore();
        }
        // 中央压纹金点
        ctx.beginPath();
        ctx.arc(cxSeal, cySeal, 2.8, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(248,226,174,0.52)';
        ctx.fill();

        // 右下角克制细金角线
        const fx = right - 22, fy = y + rowHeight - 12;
        ctx.strokeStyle = 'rgba(221,186,127,0.26)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(fx - 22, fy);
        ctx.lineTo(fx, fy);
        ctx.lineTo(fx, fy - 18);
        ctx.stroke();
        ctx.restore();
      }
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

  function drawPortraitTop(ctx, portrait, elemIcon, cx, cy, radius, fast = false) {
    const { holeX, holeY, holeR } = portraitGeometry(cx, cy, radius);
    if (!portrait.image) {
      text(ctx, tr('暂无头像', 'No portrait'), holeX, holeY, 28, COLORS.soft, { align: 'center' });
    } else if (portrait.emblem) {
      const size = holeR * 1.45 * PORTRAIT_ZOOM;
      ctx.save();
      ctx.shadowColor = 'rgba(4,9,22,.72)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 6;
      ctx.drawImage(portrait.image, holeX - size / 2, holeY - size / 2, size, size);
      ctx.restore();
    } else {
      const pr = SPRITE_RING.portrait;
      const scale = holeR / pr.r;
      const drawW = portrait.image.naturalWidth * scale;
      const drawH = portrait.image.naturalHeight * scale;
      const dpr = ctx.getTransform().a || 2;
      const source = fast ? portrait.image : upscaleCrispPortrait(portrait.image, drawW * dpr, drawH * dpr);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.shadowColor = 'rgba(4,9,22,.74)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 6;
      ctx.drawImage(source, holeX - pr.cx * scale, holeY - pr.cy * scale, drawW, drawH);
      ctx.restore();
    }

    if (elemIcon) {
      const badgeSize = 62;
      const bx = holeX;
      const by = holeY + holeR + 8;
      ctx.save();
      // 极克制的接触投影，让元素徽章自然贴合在头像框下沿
      ctx.beginPath();
      ctx.arc(bx, by + 2, 24, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(2,5,12,0.58)';
      ctx.shadowColor = 'rgba(2,5,12,0.85)';
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.shadowColor = 'rgba(2,7,18,.84)';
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
      const changed = statChanged(stat, panel?.meta);
      const y = GRID.ledgerHead + (index + 0.5) * GRID.statStep;
      const lblText = statLabel(stat.label);
      const lblSize = fitTextSize(ctx, lblText, 30, 310, changed ? 680 : 580, 23);
      text(ctx, lblText, GRID.inset + 28, y, lblSize, changed ? '#e8f1ff' : COLORS.quiet,
        { weight: changed ? 680 : 580, maxWidth: 310, strokeColor: changed ? 'rgba(2,7,18,.88)' : 'rgba(2,7,18,.52)', strokeWidth: changed ? 2.6 : 1.8 });
    }
  }

  function drawProfile(ctx, variant, theme) {
    const axis = GRID.identityCenter;
    const charLabel = isIntl() ? (window.SGM_I18N?.charName(variant.ch) || variant.chCN) : variant.chCN;
    const title = isES() || isExtra() ? (window.SGM_I18N?.variantName(variant) || variant.en || variant.cn)
      : isEN() ? (variant.en || variant.cn) : variant.cn;
    const subTitle = isES() || isExtra() ? '' : isEN()
      ? (variant.cn || '').trim()
      : (variant.en || '').trim().toUpperCase();

    // 1. 角色名：始终保持克制的灰白珍珠银渐层，把视觉焦点让给下方高亮变体名
    const idGrad = ctx.createLinearGradient(0, GRID.characterBase - 36, 0, GRID.characterBase + 4);
    idGrad.addColorStop(0.00, '#eef2f7');
    idGrad.addColorStop(0.55, '#c5cfde');
    idGrad.addColorStop(1.00, '#96a2b5');
    const idSize = fitTextSize(ctx, charLabel, 34, 396, 680, 24);
    text(ctx, charLabel, axis, GRID.characterBase, idSize, idGrad, {
      align: 'center', baseline: 'alphabetic', weight: 680, maxWidth: 396, shadow: true, strokeColor: 'rgba(3,7,16,0.72)', strokeWidth: 2.0,
    });

    // 2. 变体主标题：高光元素金属质感 + 柔和元素辉光，成为视觉核心
    ctx.save();
    ctx.shadowColor = theme.glow || 'rgba(255,230,170,0.45)';
    ctx.shadowBlur = 18;
    const titleGrad = ctx.createLinearGradient(0, GRID.titleBase - 64, 0, GRID.titleBase + 4);
    titleGrad.addColorStop(0.00, '#ffffff');
    titleGrad.addColorStop(0.24, theme.nameGrad[0]);
    titleGrad.addColorStop(0.78, theme.nameGrad[1]);
    titleGrad.addColorStop(1.00, theme.border);
    const titleSize = fitTextSize(ctx, title, 64, 404, 800, 36);
    text(ctx, title, axis, GRID.titleBase, titleSize, titleGrad, {
      align: 'center', baseline: 'alphabetic', weight: 800, maxWidth: 404, shadow: true, strokeColor: 'rgba(3,7,16,0.88)', strokeWidth: 3.0,
    });
    ctx.restore();

    // 3. 副标题 + 两侧双阶梯金翼（纯直线阶梯几何）
    if (subTitle) {
      const subSize = isLatin() ? 16 : 15.5;
      const track = isLatin() ? 2 : 3.8;
      drawTrackedText(ctx, subTitle, axis, GRID.subtitleBase, subSize, 'rgba(240,218,172,0.88)', track, {
        weight: 700, maxWidth: 340, baseline: 'alphabetic', align: 'center',
      });
      ctx.save();
      ctx.font = `700 ${subSize}px ${FONT}`;
      const chars = Array.from(subTitle);
      const rawW = ctx.measureText(subTitle).width + Math.max(0, chars.length - 1) * track;
      const subW = Math.min(rawW, 340);
      const wingGap = 12;
      const availWing = Math.min(62, Math.max(0, (396 - subW) * 0.5 - wingGap));
      if (availWing >= 18) {
        const wy = GRID.subtitleBase - subSize * 0.34;
        const innerL = axis - subW * 0.5 - wingGap;
        const innerR = axis + subW * 0.5 + wingGap;
        const wTop = availWing;
        const wBot = availWing * 0.64;

        // 左双阶梯金翼
        const gL = ctx.createLinearGradient(innerL - wTop, 0, innerL, 0);
        gL.addColorStop(0, 'rgba(232,198,136,0.08)');
        gL.addColorStop(0.55, 'rgba(236,204,142,0.68)');
        gL.addColorStop(1, '#fae2a6');
        ctx.fillStyle = gL;
        ctx.fillRect(innerL - wTop, wy - 2.4, wTop, 1.6);
        ctx.fillRect(innerL - wBot, wy + 1.4, wBot, 1.2);
        // 内端微阶梯竖饰
        ctx.fillStyle = '#fae2a6';
        ctx.fillRect(innerL - 2, wy - 2.4, 2, 5.0);

        // 右双阶梯金翼
        const gR = ctx.createLinearGradient(innerR, 0, innerR + wTop, 0);
        gR.addColorStop(0, '#fae2a6');
        gR.addColorStop(0.45, 'rgba(236,204,142,0.68)');
        gR.addColorStop(1, 'rgba(232,198,136,0.08)');
        ctx.fillStyle = gR;
        ctx.fillRect(innerR, wy - 2.4, wTop, 1.6);
        ctx.fillRect(innerR, wy + 1.4, wBot, 1.2);
        ctx.fillStyle = '#fae2a6';
        ctx.fillRect(innerR, wy - 2.4, 2, 5.0);
      }
      ctx.restore();
    }

    // 极细双层渐隐刻线
    const accentRule = ctx.createLinearGradient(axis - 108, 0, axis + 108, 0);
    accentRule.addColorStop(0.00, 'rgba(255,255,255,0)');
    accentRule.addColorStop(0.32, theme.border);
    accentRule.addColorStop(0.50, '#fff4d4');
    accentRule.addColorStop(0.68, theme.border);
    accentRule.addColorStop(1.00, 'rgba(255,255,255,0)');
    ctx.fillStyle = accentRule;
    ctx.fillRect(axis - 108, GRID.ruleY, 216, 1.6);
    ctx.fillStyle = 'rgba(2,5,12,0.52)';
    ctx.fillRect(axis - 92, GRID.ruleY + 1.6, 184, 1);

    // 等级框跟随当前角色元素，强化漆面深度与金属倒角高光
    const LEVEL_FRAME = {
      water: { metal: ['#e6f8ff', '#5cc4ff', '#1b5384', '#a8e6ff'], ink: '#d2f1ff', bg: '#102436', bg2: '#07121e', gem: '#92dfff' },
      wind: { metal: ['#ecfff3', '#4ee085', '#195f3a', '#a6f2c2'], ink: '#d6f9e2', bg: '#102a1e', bg2: '#071610', gem: '#8ef0b2' },
      fire: { metal: ['#fff2eb', '#fc768a', '#7e2a36', '#ffb4a1'], ink: '#ffd9d2', bg: '#33151b', bg2: '#190a0e', gem: '#ffa096' },
      light: { metal: ['#fffce4', '#fbd020', '#75560a', '#ffed92'], ink: '#fff2b0', bg: '#30280e', bg2: '#171306', gem: '#ffe67e' },
      dark: { metal: ['#f8f0ff', '#b992e4', '#52377a', '#dfc7ff'], ink: '#eed6ff', bg: '#221738', bg2: '#110b1f', gem: '#ebd8ff' },
      neutral: { metal: ['#fafcff', '#cfd8e4', '#4b586b', '#e5ecf4'], ink: '#e6edf5', bg: '#222a36', bg2: '#10151e', gem: '#dce4ef' },
    };
    const tInfo = LEVEL_FRAME[theme.key] || LEVEL_FRAME.dark;
    const boxW = 268, boxH = 50;
    const left = axis - boxW / 2, top = GRID.badgeY - 3, right = left + boxW;

    ctx.save();
    ctx.shadowColor = 'rgba(2,5,14,.66)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 9;
    chamferPath(ctx, left, top, boxW, boxH, 9);
    const lvBg = ctx.createLinearGradient(left, top, left, top + boxH);
    lvBg.addColorStop(0, tInfo.bg);
    lvBg.addColorStop(1, tInfo.bg2);
    ctx.fillStyle = lvBg;
    ctx.fill();
    ctx.restore();

    const metal = ctx.createLinearGradient(left, top, right, top + boxH);
    metal.addColorStop(0.00, tInfo.metal[0]);
    metal.addColorStop(0.35, tInfo.metal[1]);
    metal.addColorStop(0.64, tInfo.metal[2]);
    metal.addColorStop(1.00, tInfo.metal[3]);
    ctx.save();
    chamferPath(ctx, left, top, boxW, boxH, 9);
    ctx.lineWidth = 4.0;
    ctx.strokeStyle = metal;
    ctx.stroke();
    chamferPath(ctx, left + 4.4, top + 4.4, boxW - 8.8, boxH - 8.8, 6);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(2,5,12,.72)';
    ctx.stroke();
    chamferPath(ctx, left + 6.8, top + 6.8, boxW - 13.6, boxH - 13.6, 5);
    ctx.lineWidth = 1;
    ctx.strokeStyle = metal;
    ctx.globalAlpha = .58;
    ctx.stroke();
    ctx.globalAlpha = 1;

    chamferPath(ctx, left + 3, top + 3, boxW - 6, boxH - 6, 7);
    ctx.clip();
    const sheen = ctx.createLinearGradient(left, top, left, top + boxH * .56);
    sheen.addColorStop(0, 'rgba(255,255,255,.17)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(left, top, boxW, boxH);
    ctx.restore();

    for (const gx of [left + 17, right - 17]) {
      const gy = top + boxH / 2;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(gx, gy - 4.8);
      ctx.lineTo(gx + 4.8, gy);
      ctx.lineTo(gx, gy + 4.8);
      ctx.lineTo(gx - 4.8, gy);
      ctx.closePath();
      ctx.fillStyle = tInfo.gem;
      ctx.shadowColor = tInfo.gem;
      ctx.shadowBlur = 6;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(3,8,18,.62)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    text(ctx, tr('等级', 'Level'), left + 36, top + boxH / 2 + 1, 23, tInfo.ink, { weight: 700 });
    ctx.save();
    ctx.font = `650 21px ${FONT}`;
    const denomW = ctx.measureText(' / 60').width;
    ctx.restore();
    text(ctx, ' / 60', right - 34, top + boxH / 2 + 1, 21, COLORS.quiet, { align: 'right', weight: 650 });
    text(ctx, '60', right - 34 - denomW, top + boxH / 2 + 1, 28, COLORS.ink, { align: 'right', weight: 800, shadow: true });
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
    const bars = buildHudBars(panel, allocation, variant);
    if (!bars.length) return;

    const x = GRID.hudX, y = GRID.hudTop, w = CARD_W - GRID.inset - x, h = GRID.hudBottom - y;

    // 1. 黑曜钢琴漆玻璃面板 + 深阴影
    ctx.save();
    ctx.shadowColor = 'rgba(2,4,10,0.68)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 8;
    chamferPath(ctx, x, y, w, h, 11);
    const bg = ctx.createLinearGradient(x, y, x, y + h);
    bg.addColorStop(0.00, '#131b2c');
    bg.addColorStop(0.24, '#0d1422');
    bg.addColorStop(1.00, '#070b14');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.restore();

    // 顶栏暖金丝绒底光 + 极轻玻璃斜光
    const headH = 36;
    ctx.save();
    chamferPath(ctx, x + 1, y + 1, w - 2, h - 2, 10);
    ctx.clip();
    const headWash = ctx.createLinearGradient(x, y, x, y + headH);
    headWash.addColorStop(0, 'rgba(222,188,124,0.12)');
    headWash.addColorStop(1, 'rgba(222,188,124,0.015)');
    ctx.fillStyle = headWash;
    ctx.fillRect(x, y, w, headH);

    const glassSheen = ctx.createLinearGradient(x, y, x + w * 0.7, y + h * 0.65);
    glassSheen.addColorStop(0, 'rgba(255,250,240,0.05)');
    glassSheen.addColorStop(0.5, 'rgba(255,255,255,0)');
    ctx.fillStyle = glassSheen;
    ctx.fillRect(x, y, w, h);
    ctx.restore();

    // 2. 双层微倒角金丝边框
    ctx.save();
    const bGrad = ctx.createLinearGradient(x, y, x + w, y + h);
    bGrad.addColorStop(0.0, 'rgba(246,222,170,0.50)');
    bGrad.addColorStop(0.5, 'rgba(196,162,102,0.28)');
    bGrad.addColorStop(1.0, 'rgba(224,190,128,0.40)');
    chamferPath(ctx, x, y, w, h, 11);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = bGrad;
    ctx.stroke();

    chamferPath(ctx, x + 2.2, y + 2.2, w - 4.4, h - 4.4, 9.2);
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = 'rgba(2,5,12,0.72)';
    ctx.stroke();
    ctx.restore();

    // 顶栏标题与刻槽分隔线
    ctx.save();
    ctx.fillStyle = '#e8c987';
    ctx.translate(x + 21, y + 19.5);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-3.2, -3.2, 6.4, 6.4);
    ctx.restore();
    text(ctx, tr('词条增益总览', 'STAT BONUSES'), x + 33, y + 19.5, 15, '#ebd094', { weight: 750 });
    const hLine = ctx.createLinearGradient(x + 14, 0, x + w - 14, 0);
    hLine.addColorStop(0, 'rgba(221,186,127,0.08)');
    hLine.addColorStop(0.5, 'rgba(232,200,138,0.44)');
    hLine.addColorStop(1, 'rgba(221,186,127,0.08)');
    line(ctx, x + 14, y + headH, x + w - 14, y + headH, hLine, 1.1);
    line(ctx, x + 14, y + headH + 1.1, x + w - 14, y + headH + 1.1, 'rgba(2,4,10,0.55)', 0.9);

    const twoCol = bars.length > 5;
    const maxVal = Math.max(100, ...bars.map(b => b.value || 0));
    const bodyY = y + headH + 8;
    const bodyH = h - headH - 18;

    function drawGemDot(gx, gy, r, color) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(gx, gy - r);
      ctx.lineTo(gx + r, gy);
      ctx.lineTo(gx, gy + r);
      ctx.lineTo(gx - r, gy);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 7;
      ctx.fill();
      ctx.shadowBlur = 0;
      // 左上受光切面高光
      ctx.beginPath();
      ctx.moveTo(gx, gy - r);
      ctx.lineTo(gx, gy);
      ctx.lineTo(gx - r, gy);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.48)';
      ctx.fill();
      // 细金/暗边勾勒切面
      ctx.beginPath();
      ctx.moveTo(gx, gy - r);
      ctx.lineTo(gx + r, gy);
      ctx.lineTo(gx, gy + r);
      ctx.lineTo(gx - r, gy);
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255,248,228,0.34)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.restore();
    }

    function drawBarTrack(bx, by, bw, bh, ratio, color) {
      ctx.save();
      // 1. 刻槽玻璃底轨（暗釉槽 + 25/50/75% 精工刻度刻槽）
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 2);
      ctx.fillStyle = '#060a12';
      ctx.fill();
      ctx.strokeStyle = 'rgba(220,232,250,0.11)';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      for (const tick of [0.25, 0.5, 0.75]) {
        const tx = bx + bw * tick;
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fillRect(tx, by + 0.5, 0.9, bh - 1);
      }

      // 2. 斜切末端仪表光条（右端 45° 斜切 + 液态玻璃顶高光）
      const fillW = Math.max(bh + 2, bw * ratio);
      const bevel = Math.min(bh * 0.75, fillW * 0.35);
      const grad = ctx.createLinearGradient(bx, by, bx + fillW, by);
      grad.addColorStop(0, color);
      grad.addColorStop(0.75, color);
      grad.addColorStop(1, '#ffffff');
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + fillW, by);
      ctx.lineTo(bx + fillW - bevel, by + bh);
      ctx.lineTo(bx, by + bh);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = grad;
      ctx.fill();

      // 液态玻璃顶部反光带（仅使用 createLinearGradient）
      ctx.globalAlpha = 1;
      const gloss = ctx.createLinearGradient(bx, by, bx, by + bh * 0.52);
      gloss.addColorStop(0, 'rgba(255,255,255,0.48)');
      gloss.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.beginPath();
      ctx.moveTo(bx + 0.8, by + 0.5);
      ctx.lineTo(bx + fillW - 0.5, by + 0.5);
      ctx.lineTo(bx + fillW - bevel * 0.5, by + bh * 0.48);
      ctx.lineTo(bx + 0.8, by + bh * 0.48);
      ctx.closePath();
      ctx.fillStyle = gloss;
      ctx.fill();

      // 3. 末端光钻菱星（定位在斜切前缘）
      const tipX = bx + fillW - bevel * 0.45;
      const tipY = by + bh * 0.5;
      const dr = Math.max(2.6, bh * 0.52);
      ctx.beginPath();
      ctx.moveTo(tipX, tipY - dr);
      ctx.lineTo(tipX + dr, tipY);
      ctx.lineTo(tipX, tipY + dr);
      ctx.lineTo(tipX - dr, tipY);
      ctx.closePath();
      ctx.fillStyle = '#fffdf5';
      ctx.shadowColor = color;
      ctx.shadowBlur = 7;
      ctx.fill();
      ctx.restore();
    }

    if (!twoCol) {
      const padX = 20;
      const innerW = w - padX * 2;
      const step = bodyH / bars.length;
      const fontSize = bars.length >= 5 ? 19 : bars.length === 4 ? 21 : 23;
      const valSize = bars.length >= 5 ? 20 : bars.length === 4 ? 22 : 24;
      const barH = bars.length >= 5 ? 8 : 10;

      bars.forEach((item, i) => {
        const top = bodyY + i * step;
        const textY = top + step * 0.30;
        const barY = top + step * 0.68;
        drawGemDot(x + padX + 5.5, textY, 5.4, item.color);

        const lbl = item.full || item.label;
        const fitLbl = fitTextSize(ctx, lbl, fontSize, innerW - 96, 650, 15);
        text(ctx, lbl, x + padX + 18, textY, fitLbl, COLORS.soft, { weight: 650, maxWidth: innerW - 96 });
        const valNum = `${item.signed ? '-' : ''}${fmt.format(item.value)}`;
        drawNumberWithUnit(ctx, valNum, '%', x + w - padX, textY, valSize, COLORS.ink, {
          weight: 800, unitScale: 0.78, unitColor: 'rgba(218,230,248,0.72)', shadow: true, gap: 1,
        });

        const ratio = Math.max(0.05, Math.min(1, (item.value || 0) / maxVal));
        drawBarTrack(x + padX, barY, innerW, barH, ratio, item.color);
      });
      return;
    }

    // Two balanced columns; do not discard a bonus from a diverse build.
    const padX = 16, colGap = 18;
    const colW = (w - padX * 2 - colGap) / 2;
    const rowsPerCol = Math.ceil(bars.length / 2);
    const step = bodyH / rowsPerCol;
    const dense = rowsPerCol > 5;
    const barH = dense ? 4.8 : 6.8;
    line(ctx, x + w / 2, bodyY + 2, x + w / 2, bodyY + bodyH - 4, 'rgba(182,198,224,0.14)');

    bars.forEach((item, i) => {
      const col = i < rowsPerCol ? 0 : 1;
      const row = i < rowsPerCol ? i : i - rowsPerCol;
      const cx0 = x + padX + col * (colW + colGap);
      const top = bodyY + row * step;
      const textY = top + step * 0.30;
      const barY = top + step * 0.72;

      drawGemDot(cx0 + 4.2, textY, 4.2, item.color);

      const lbl = item.short || item.label;
      const fitLbl = fitTextSize(ctx, lbl, dense ? 15 : 17, colW - 66, 650, 13);
      text(ctx, lbl, cx0 + 13, textY, fitLbl, COLORS.soft, { weight: 650, maxWidth: colW - 66 });
      const valText = `${item.signed ? '-' : ''}${fmt.format(item.value)}%`;
      text(ctx, valText, cx0 + colW, textY, dense ? 16 : 18, COLORS.ink, { align: 'right', weight: 800, shadow: true });

      const ratio = Math.max(0.06, Math.min(1, (item.value || 0) / maxVal));
      drawBarTrack(cx0, barY, colW, barH, ratio, item.color);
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

  // Keep official move names intact; every column begins on the same baseline,
  // even when the adjacent translation wraps to two or three lines.
  function moveNameLines(name, latin, measure, maxWidth) {
    const tokens = latin ? String(name).trim().split(/\s+/u) : Array.from(String(name));
    const separator = latin ? ' ' : '';
    const startSize = latin ? 21 : 23;
    for (let size = startSize; size >= 15; size--) {
      const lines = [];
      let line = '';
      for (const token of tokens) {
        const next = line ? line + separator + token : token;
        if (line && measure(next, size) > maxWidth) {
          lines.push(line); line = token;
        } else line = next;
      }
      if (line) lines.push(line);
      if ((lines.length <= 3 && lines.every(l => measure(l, size) <= maxWidth)) || size === 15) {
        if (lines.length > 3) lines.splice(2, lines.length - 2, lines.slice(2).join(separator));
        return { size, lines };
      }
    }
  }

  function drawMoveName(ctx, name, center, baseY) {
    const maxWidth = SLOT_COL - 5;
    ctx.save();
    const { size, lines } = moveNameLines(name, isLatin(), (line, point) => {
      ctx.font = `700 ${point}px ${FONT}`;
      return ctx.measureText(line).width;
    }, maxWidth);
    ctx.restore();
    lines.forEach((label, i) => text(ctx, label, center, baseY + i * 24, size, COLORS.ink, {
      align: 'center', baseline: 'alphabetic', maxWidth, weight: 700,
      shadow: true, strokeColor: 'rgba(4,10,22,0.82)', strokeWidth: 2.6,
    }));
  }

  function drawAllocation(ctx, rows, center, isGuest = false, theme = null) {
    const w = SLOT_COL, left = center - w / 2, right = center + w / 2;
    const boxY = GRID.allocationY, boxH = 96;

    // 黑曜钢琴漆玻璃小表 + 深接触影（无上方小铆钉）
    ctx.save();
    ctx.shadowColor = 'rgba(2,4,10,0.68)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 7;
    chamferPath(ctx, left, boxY, w, boxH, 8);
    const bg = ctx.createLinearGradient(left, boxY, left, boxY + boxH);
    bg.addColorStop(0.00, isGuest ? '#172236' : '#121a2b');
    bg.addColorStop(0.32, '#0c1220');
    bg.addColorStop(1.00, '#070b14');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.restore();

    // 极轻表面玻璃斜向反光
    ctx.save();
    chamferPath(ctx, left + 1, boxY + 1, w - 2, boxH - 2, 7.2);
    ctx.clip();
    const sheen = ctx.createLinearGradient(left, boxY, left + w * 0.75, boxY + boxH * 0.65);
    sheen.addColorStop(0, 'rgba(255,250,240,0.055)');
    sheen.addColorStop(0.55, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(left, boxY, w, boxH);
    ctx.restore();

    // 微倒角金丝/元素边框 + 内暗槽 + 顶缘微反光
    ctx.save();
    const outerEdge = isGuest && theme ? theme.border : 'rgba(230,196,134,0.42)';
    chamferPath(ctx, left, boxY, w, boxH, 8);
    ctx.lineWidth = 1.35;
    ctx.strokeStyle = outerEdge;
    ctx.stroke();

    chamferPath(ctx, left + 1.8, boxY + 1.8, w - 3.6, boxH - 3.6, 6.6);
    ctx.lineWidth = 0.85;
    ctx.strokeStyle = 'rgba(2,4,10,0.72)';
    ctx.stroke();

    const topGlint = ctx.createLinearGradient(left + 10, 0, right - 10, 0);
    topGlint.addColorStop(0, 'rgba(255,255,255,0)');
    topGlint.addColorStop(0.5, isGuest && theme ? theme.border : 'rgba(255,244,214,0.46)');
    topGlint.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = topGlint;
    ctx.fillRect(left + 10, boxY + 0.9, w - 20, isGuest && theme ? 2.0 : 1.1);
    ctx.restore();

    // 底部指向招式框的精巧小三角指针
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(center - 5.5, boxY + boxH - 0.5);
    ctx.lineTo(center + 5.5, boxY + boxH - 0.5);
    ctx.lineTo(center, boxY + boxH + 6.5);
    ctx.closePath();
    ctx.fillStyle = isGuest && theme ? theme.border : 'rgba(226,192,132,0.74)';
    ctx.fill();
    ctx.restore();

    if (!rows.length) {
      text(ctx, tr('未分配', 'Unallocated'), center, boxY + boxH / 2, isLatin() ? 17 : 20, COLORS.quiet, { align: 'center', weight: 600 });
      return;
    }
    rows.forEach(({ label, value, points }, i) => {
      const y = boxY + 20 + i * 28;
      if (i > 0) line(ctx, left + 10, boxY + 6 + i * 28, right - 10, boxY + 6 + i * 28, 'rgba(221,186,127,0.12)', 0.8);
      const shown = isExtra() ? hudMeta(label).short : isES() ? (CARD_STAT_ES[label] || window.SGM_I18N?.statName(label) || label)
        : isEN() ? (ALLOC_EN[label] || CARD_STAT_EN[label] || label) : (ALLOC_LABEL[label] || label);
      const lblMax = isLatin() ? 76 : 74;
      const lblSize = fitTextSize(ctx, shown, isLatin() ? 16 : 19, lblMax, 620, 12.5);
      // 词条名与百分比保持克制统一的低调灰银，不抢视觉焦点
      text(ctx, shown, left + 10, y, lblSize, 'rgba(202,214,232,0.82)', { weight: 620, maxWidth: lblMax });
      const rawPct = percent(value);
      const numPart = rawPct.endsWith('%') ? rawPct.slice(0, -1) : rawPct;
      drawNumberWithUnit(ctx, numPart, rawPct.endsWith('%') ? '%' : '', right - (isLatin() ? 45 : 44), y, isLatin() ? 16.5 : 18.5, 'rgba(182,216,198,0.84)', {
        weight: 680, unitScale: 0.76, unitColor: 'rgba(182,216,198,0.62)', shadow: false, gap: 0.8,
      });

      // 只高亮点数数字，且所有点数统一高亮（鎏金微发光胶囊 + 明亮香槟金数字）
      const ptStr = fmt.format(points);
      const pillW = 24, pillH = 20, pillX = right - 8 - pillW, pillY = y - pillH * 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, pillH, 5);
      const pillBg = ctx.createLinearGradient(pillX, pillY, pillX, pillY + pillH);
      pillBg.addColorStop(0, 'rgba(246,214,138,0.22)');
      pillBg.addColorStop(1, 'rgba(192,144,58,0.14)');
      ctx.fillStyle = pillBg;
      ctx.fill();
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = 'rgba(246,216,142,0.52)';
      ctx.stroke();

      ctx.shadowColor = 'rgba(255,216,118,0.65)';
      ctx.shadowBlur = 7;
      text(ctx, ptStr, pillX + pillW * 0.5, y + 0.5, isLatin() ? 15.5 : 17.5, '#ffefba', {
        align: 'center', weight: 800, shadow: true,
      });
      ctx.restore();
    });
  }

  function drawSlotFrame(ctx, kit, move, center, guest) {
    const centerY = GRID.slotY;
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

    return { x: holeCx, y: holeCy, width: bw, bottom: by + bh, kind: guest ? 'Assist' : special ? 'SM' : 'BB' };
  }

  function drawSkills(ctx, kit, moves, loadout, allocation, theme, charTotem) {
    const midX = CARD_W / 2, left = GRID.inset, right = CARD_W - left, y = GRID.divider;
    // 双轨金饰檐线（上主轨亮香槟金 + 中间暗刻槽 + 下副轨细金线，精致建筑感）
    const edgeL1 = ctx.createLinearGradient(left, 0, midX - 24, 0);
    edgeL1.addColorStop(0.00, 'rgba(218,182,120,0.06)');
    edgeL1.addColorStop(0.55, 'rgba(232,198,136,0.68)');
    edgeL1.addColorStop(1.00, '#fae2a6');
    const edgeL2 = ctx.createLinearGradient(left + 24, 0, midX - 24, 0);
    edgeL2.addColorStop(0.00, 'rgba(218,182,120,0.04)');
    edgeL2.addColorStop(0.60, 'rgba(224,190,128,0.42)');
    edgeL2.addColorStop(1.00, '#e4be74');
    line(ctx, left, y - 2.0, midX - 24, y - 2.0, edgeL1, 1.6);
    line(ctx, left + 10, y, midX - 24, y, 'rgba(2,4,10,0.62)', 1.2);
    line(ctx, left + 24, y + 2.4, midX - 24, y + 2.4, edgeL2, 1.0);

    const edgeR1 = ctx.createLinearGradient(midX + 24, 0, right, 0);
    edgeR1.addColorStop(0.00, '#fae2a6');
    edgeR1.addColorStop(0.45, 'rgba(232,198,136,0.68)');
    edgeR1.addColorStop(1.00, 'rgba(218,182,120,0.06)');
    const edgeR2 = ctx.createLinearGradient(midX + 24, 0, right - 24, 0);
    edgeR2.addColorStop(0.00, '#e4be74');
    edgeR2.addColorStop(0.40, 'rgba(224,190,128,0.42)');
    edgeR2.addColorStop(1.00, 'rgba(218,182,120,0.04)');
    line(ctx, midX + 24, y - 2.0, right, y - 2.0, edgeR1, 1.6);
    line(ctx, midX + 24, y, right - 10, y, 'rgba(2,4,10,0.62)', 1.2);
    line(ctx, midX + 24, y + 2.4, right - 24, y + 2.4, edgeR2, 1.0);

    // 紧凑沉入式角色图腾圆徽（半径 16.5，顶边 910.5，与上方彩蛋小字留足 >18px 呼吸空间）
    ctx.save();
    ctx.beginPath();
    ctx.arc(midX, y, 16.5, 0, Math.PI * 2);
    const medalBg = ctx.createRadialGradient(midX, y - 5, 2, midX, y, 17);
    medalBg.addColorStop(0, '#162238');
    medalBg.addColorStop(1, '#080d18');
    ctx.fillStyle = medalBg;
    ctx.shadowColor = 'rgba(2,4,10,0.75)';
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(238,208,148,0.56)';
    ctx.stroke();
    if (charTotem) {
      ctx.shadowColor = theme?.glow || 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 7;
      ctx.drawImage(charTotem, midX - 13, y - 13, 26, 26);
    }
    ctx.restore();

    const centers = moves.map((_, index) => left + SLOT_COL / 2 + index * (SLOT_COL + GRID.gutter));

    // 招式展台的底色、立柱和底轨跟随元素，保留独立的招式金框。
    const cabX = left, cabY = GRID.slotY - 96, cabW = right - left, cabH = CARD_H - 36 - cabY;
    const material = ELEMENT_MATERIALS[theme.key];
    ctx.save();
    chamferPath(ctx, cabX, cabY, cabW, cabH, 10);
    const [cabTop, cabMid, cabBottom] = material.shelf;
    ctx.fillStyle = sceneGradient(ctx, cabX, cabY, cabX, cabY + cabH, [[0, cabTop], [.45, cabMid], [1, cabBottom]]);
    ctx.fill();
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = theme.rim[0];
    ctx.stroke();

    ctx.save();
    ctx.clip();
    drawElementTexture(ctx, theme, cabX, cabY, cabW, cabH, .27);
    ctx.restore();

    const pilG = sceneGradient(ctx, 0, cabY + 12, 0, cabY + cabH - 14, [
      [0, 'transparent'], [.22, theme.rim[0]], [.50, material.trim],
      [.80, theme.rim[0]], [1, 'transparent'],
    ]);
    for (let idx = 1; idx < centers.length; idx++) {
      const px = (centers[idx - 1] + centers[idx]) * 0.5;
      line(ctx, px - 1.3, cabY + 12, px - 1.3, cabY + cabH - 14, 'rgba(2,4,10,0.58)', 1.2);
      line(ctx, px, cabY + 12, px, cabY + cabH - 14, pilG, 1);
      line(ctx, px + 1.3, cabY + 12, px + 1.3, cabY + cabH - 14, 'rgba(2,4,10,0.48)', 1.0);
    }

    const railY = GRID.slotY + 86;
    const railG = sceneGradient(ctx, cabX + 14, 0, cabX + cabW - 14, 0, [
      [0, 'transparent'], [.2, theme.rim[0]], [.5, material.trim],
      [.8, theme.rim[0]], [1, 'transparent'],
    ]);
    line(ctx, cabX + 14, railY, cabX + cabW - 14, railY, railG, 1.4);
    line(ctx, cabX + 14, railY + 1.4, cabX + cabW - 14, railY + 1.4, 'rgba(2,4,10,0.58)', 0.9);

    // 底部柔和上打光与槽位接触投影
    for (const cx of centers) {
      const up = ctx.createRadialGradient(cx, railY - 4, 8, cx, GRID.slotY + 8, 86);
      up.addColorStop(0, theme?.glow || 'rgba(232,198,136,0.18)');
      up.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = up;
      ctx.fillRect(cx - 86, GRID.slotY - 74, 172, 162);
      ctx.restore();

      const sh = ctx.createRadialGradient(cx, GRID.slotY + 72, 6, cx, GRID.slotY + 72, 74);
      sh.addColorStop(0, 'rgba(2,4,10,0.58)');
      sh.addColorStop(0.6, 'rgba(2,4,10,0.20)');
      sh.addColorStop(1, 'rgba(2,4,10,0)');
      ctx.fillStyle = sh;
      ctx.beginPath();
      ctx.ellipse(cx, GRID.slotY + 72, 74, 16, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const openings = moves.map((move, index) => drawSlotFrame(ctx, kit, move, centers[index], index === 0));
    moves.forEach((move, index) => {
      const opening = openings[index];
      if (opening) drawMoveIcon(ctx, move.icon, opening.x, opening.y, opening.width, opening.kind, opening.bottom);
    });
    centers.forEach((center, index) => drawAllocation(ctx, allocation[index], center, index === 0, theme));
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
    const rimLight = ctx.createRadialGradient(196, 774, 30, 196, 774, 540);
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
      if (preset.key === 'qhd' || preset.key === 'uhd') sc.width = sc.height = 0;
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
    const axis = GRID.identityCenter, rowWidth = 404, badgeWidth = 40, gap = 8;
    const cueY = GRID.cueBase - 11;       // 860（距等级框底 826 留足清晰呼吸空间）
    const creditY = GRID.creditBase - 14; // 888（距下方分割线图腾顶边 910.5 留足 >18px 干净间距，彻底消除重合）
    const cueWidth = rowWidth - badgeWidth - gap;
    const quoteSize = fitTextSize(ctx, e.caption, 25, cueWidth, 720, 15.5);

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
    const painted = e.layers && drawEditionSvg(ctx, e.layers, x, y, 40, accentColor);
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
    const totemKey = PORTRAIT_FALLBACK[variant?.ch];
    if (totemKey) loadImage(`data/art/official/${totemKey}_MasteryIcon.png`);
    if (loadout && movesById) {
      [loadout.guest, ...(loadout.slots || [])].forEach(id => {
        const meta = id && movesById[id];
        if (meta && /^[a-z0-9_.-]+\.png$/i.test(meta.icon || '')) loadImage(ICON_BASE + meta.icon);
      });
    }
  }

  async function renderBuildCard({ variant, panel, allocation, loadout, movesById, watermark, quality = 'fhd', frameStyle = variant?.tier === 3 ? 'prism' : 'gold' }) {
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
    const [kitEntries, portrait, elemIcon, charTotem, moves, catalog, imprints] = await Promise.all([
      kitPromise, loadPortrait(variant, assetTimeout), loadAsset(theme.icon), charTotemPromise, Promise.all(movePromises), editionCatalog(), editionImprints(),
    ]);
    const kit = Object.fromEntries(kitEntries);
    if (!fast) await document.fonts?.ready;

    const canvas = document.createElement('canvas');
    const scale = preset.scale;
    canvas.missingArtwork = !portrait.image || moves.some(move => move && !move.icon);
    canvas.width = Math.round(CARD_W * scale);
    canvas.height = Math.round(CARD_H * scale);
    const ctx = canvas.getContext('2d', { alpha: false });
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
    ctx.scale(scale, scale);

    const edition = editionFor(variant,catalog,window.SGM_I18N?.lang,imprints);
    drawBackground(ctx, theme, charTotem);
    drawPanel(ctx, panel, kit, variant, theme);
    drawPortraitFrame(ctx, kit.portraitFrame, theme, 200, GRID.portraitY, GRID.portraitRadius);
    drawProfile(ctx, variant, theme);
    drawBonusHud(ctx, panel, allocation, variant);
    drawSkills(ctx, kit, moves, loadout, allocation, theme, charTotem);
    drawLightBlend(ctx, theme);
    drawOuterFrame(ctx, theme);
    drawCornerWeathering(ctx, theme);
    drawElementTrim(ctx, theme);
    if (!fast) applyFilmPostFX(canvas, preset);
    // 头像本体与底部元素图腾置于最上层，完全不受胶片颗粒与色相差影响
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawPortraitTop(ctx, portrait, elemIcon, 200, GRID.portraitY, GRID.portraitRadius, fast);
    drawPanelTail(ctx, panel);
    drawEditionImprint(ctx,edition,theme);
    if (frameStyle === 'prism') drawDiamondPrismFrame(ctx, theme);
    const rawWm = normalizeWatermark(watermark).replace(/\s*[·•|-]?\s*v\d+$/i, '').trim();
    const isDefaultWm = !rawWm || rawWm === DEFAULT_WATERMARK_ZH || rawWm === DEFAULT_WATERMARK_EN || rawWm === DEFAULT_WATERMARK_ES;
    const colophon = isDefaultWm ? (rawWm || 'SGM BUILD OPTIMIZER') : `SGM BUILD OPTIMIZER  ◆  ${rawWm}`;
    text(ctx, colophon, CARD_W - 64, CARD_H - 13, 12, 'rgba(236,214,166,0.56)', { align: 'right', weight: 650, maxWidth: 480, shadow: true });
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

    if (iconImg) drawMoveIcon(ctx, iconImg, holeCx, holeCy, bw, guest ? 'Assist' : special ? 'SM' : 'BB', guest ? by + bh : null);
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

  // Permit data and offline-failure tests in Node without a DOM shim.
  if (typeof window === 'undefined') {
    if (typeof module === 'object') module.exports = {editionFor, editionCatalog, editionLayers, moveNameLines, drawBonusHud};
    return;
  }
  window.renderBuildCard = renderBuildCard;
  window.preloadBuildCardAssets = preloadBuildCardAssets;
  window.renderSkillSlotBadge = renderSkillSlotBadge;
  window.preloadSkillFrames = preloadSkillFrames;
})();

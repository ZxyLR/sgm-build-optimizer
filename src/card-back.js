/*
 * src/card-back.js — 3D Holographic Collectible Build Card Back Engine
 * Reads index.html Build Optimizer data (localStorage: sgm_saved_builds_v1,
 * sgm_loadouts_v1, sgm_export_watermark) and renders a 780x1170 (2:3) HiDPI
 * collector foil card back featuring:
 *   1. Identity: Variant + Fighter (concise bilingual/CN) + Element Icon + Easter Egg
 *   2. Core Stats: Diamond Lv.60 Base ATK / HP + Direct Percentage Gain Overview
 *   3. 5 Moves + 1 Guest Star: Official Icons + Name (Guest: 属性·名称) + 3 Substats/slot
 *   4. Custom Watermark + Collector Serial Number
 */
(function (globalScope) {
  'use strict';

  const SAVED_BUILDS_KEY = 'sgm_saved_builds_v1';
  const LOADOUT_KEY = 'sgm_loadouts_v1';
  const WATERMARK_KEY = 'sgm_export_watermark';
  const BACK_CUSTOM_KEY = 'sgm_card_back_custom_v1';

  const BACK_W = 780;
  const BACK_H = 1170;

  const STAT_DEFS = [
    { id: 0,  cn: '攻击',   short: '攻击',   neg: false, color: '#f87171' },
    { id: 1,  cn: '穿透',   short: '穿透',   neg: false, color: '#fb923c' },
    { id: 2,  cn: '暴伤',   short: '暴伤',   neg: false, color: '#fbbf24' },
    { id: 3,  cn: '暴击',   short: '暴击',   neg: false, color: '#facc15' },
    { id: 4,  cn: '元素',   short: '元素',   neg: false, color: '#a78bfa' },
    { id: 5,  cn: '特冷',   short: '特冷',   neg: true,  color: '#38bdf8' },
    { id: 6,  cn: '充条',   short: '充条',   neg: false, color: '#22d3ee' },
    { id: 7,  cn: '准度',   short: '准度',   neg: false, color: '#34d399' },
    { id: 9,  cn: '生命',   short: '生命',   neg: false, color: '#4ade80' },
    { id: 10, cn: '防御',   short: '防御',   neg: false, color: '#60a5fa' },
    { id: 11, cn: '暴抗',   short: '暴抗',   neg: false, color: '#818cf8' },
    { id: 12, cn: '抗性',   short: '抗性',   neg: false, color: '#c084fc' },
    { id: 13, cn: '换冷',   short: '换冷',   neg: true,  color: '#94a3b8' },
  ];
  const STAT_BY_ID = Object.fromEntries(STAT_DEFS.map(s => [s.id, s]));

  const ELEM_META = {
    fire:    { cn: '火', icon: 'ElementalIconFire.png',    accent: '#fb7185', glow: '#f43f5e', bgTop: '#241016', bgBot: '#0f080c', foil: '#fda4af' },
    water:   { cn: '水', icon: 'ElementalIconWater.png',   accent: '#38bdf8', glow: '#0ea5e9', bgTop: '#0d1e2e', bgBot: '#070e18', foil: '#7dd3fc' },
    wind:    { cn: '风', icon: 'ElementalIconWind.png',    accent: '#4ade80', glow: '#22c55e', bgTop: '#0e241b', bgBot: '#07120e', foil: '#86efac' },
    light:   { cn: '光', icon: 'ElementalIconLight.png',   accent: '#fbbf24', glow: '#f59e0b', bgTop: '#261e0e', bgBot: '#110d07', foil: '#fde68a' },
    dark:    { cn: '暗', icon: 'ElementalIconDark.png',    accent: '#c084fc', glow: '#a855f7', bgTop: '#1d122c', bgBot: '#0b0814', foil: '#e9d5ff' },
    neutral: { cn: '无', icon: 'ElementalIconNeutral.png', accent: '#cbd5e1', glow: '#94a3b8', bgTop: '#1a1e28', bgBot: '#0b0d14', foil: '#e2e8f0' },
  };

  // Match data/moves.json guest element codes (0..5 or suffix a/d/f/l/n/w)
  const GUEST_EL_NUM = { 0: 'neutral', 1: 'fire', 2: 'water', 3: 'wind', 4: 'dark', 5: 'light' };
  const GUEST_EL_CHAR = { n: 'neutral', f: 'fire', w: 'water', a: 'wind', l: 'light', d: 'dark' };

  function guestElementKey(move, moveId) {
    if (move && typeof move.element === 'number' && GUEST_EL_NUM[move.element]) {
      return GUEST_EL_NUM[move.element];
    }
    const m = /_([adflnw])\d*$/i.exec(moveId || '');
    return m ? (GUEST_EL_CHAR[m[1].toLowerCase()] || 'neutral') : 'neutral';
  }

  function guestDisplayName(move, moveId) {
    const elKey = guestElementKey(move, moveId);
    const elCn = (ELEM_META[elKey] || ELEM_META.neutral).cn;
    if (!move) return '未选择客串';
    const raw = (move.cn || move.en || moveId || '').trim();
    const parts = raw.split(/\s*[·•]\s*/);
    const shortName = parts.length > 1 ? parts[parts.length - 1] : raw;
    return `${elCn}·${shortName}`;
  }

  function linePercent(statId, points, isGuest) {
    const pts = Math.max(0, Math.round(Number(points) || 0));
    if (isGuest) return 2 * (pts + 1);
    const startsAtSix = statId === 0 || statId === 9 || statId === 11;
    return 3 * (pts + 1) + (startsAtSix ? 3 : 0);
  }

  function readJsonLS(key) {
    try {
      const raw = localStorage.getItem(key);
      const value = raw ? JSON.parse(raw) : null;
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch {
      return {};
    }
  }

  function writeJsonLS(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch {
      return false;
    }
  }

  function readWatermark() {
    try {
      const wm = (localStorage.getItem(WATERMARK_KEY) || '').trim();
      return wm || 'SGM Build Optimizer';
    } catch {
      return 'SGM Build Optimizer';
    }
  }

  // Lazy catalog loader supporting both live HTTP fetch and single-file inline preview
  let catalogPromise = null;
  function loadBackCatalog() {
    if (catalogPromise) return catalogPromise;
    catalogPromise = (async () => {
      const inline = globalScope.__SGM_BACK_DATA__ || null;
      const loadJson = async (url, fallbackKey) => {
        if (inline && inline[fallbackKey]) return inline[fallbackKey];
        try {
          const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
          if (r.ok) return await r.json();
        } catch {}
        return {};
      };
      const [moves, guides, easterEggs] = await Promise.all([
        loadJson('./data/moves.json', 'moves'),
        loadJson('./data/guides-core.json', 'guides'),
        loadJson('./data/variant-easter-eggs.json', 'easterEggs'),
      ]);
      return { moves: moves || {}, guides: guides || {}, easterEggs: easterEggs || {} };
    })();
    catalogPromise = catalogPromise.then(catalog => {
      if (!Object.keys(catalog.moves).length) catalogPromise = null;
      return catalog;
    });
    return catalogPromise;
  }

  function extractEasterEgg(variant, easterEggs) {
    const entry = easterEggs?.variants?.[variant.id];
    if (!entry) return '';
    if (Array.isArray(entry.references) && entry.references.length) {
      const ref = entry.references[0];
      const title = (ref.title || '').trim();
      const work = (ref.work || '').trim();
      if (title && work && !title.toLowerCase().includes(work.toLowerCase())) {
        return `${title}《${work}》`;
      }
      return title || work;
    }
    return entry.status === 'original' ? '官方原创配色' : '';
  }

  function defaultSerialForVariant(variant, allVariants) {
    const list = Array.isArray(allVariants) && allVariants.length ? allVariants : (globalScope.VARIANTS || []);
    const idx = list.findIndex(v => v.id === variant.id);
    const num = idx >= 0 ? idx + 1 : 1;
    const total = list.length || 1;
    return `NO. ${String(num).padStart(3, '0')} / ${total}`;
  }

  function resolveDefaultLoadout(variant, moves, guides) {
    const sets = guides.movesetsByVariant?.[variant.id];
    return globalScope.SGMLoadoutDefaults?.createDefaultLoadout(variant, moves, sets)
      || { slots: Array(5).fill(null), guest: null };
  }

  function validLoadout(loadout, variant, catalog) {
    if (!Array.isArray(loadout?.slots) || loadout.slots.length !== 5) return null;
    return {
      slots: loadout.slots.map(id => catalog[id]?.ch === variant.ch && catalog[id]?.type !== 'GUEST' ? id : null),
      guest: catalog[loadout.guest]?.type === 'GUEST' ? loadout.guest : null,
    };
  }

  function extractFromOptimizerSnapshot(snap, loadout) {
    const parseRow = (row, isGuest) => Array.from({ length: 3 }, (_, i) => {
      const stat = row?.cur?.[i];
      const points = row?.pts?.[i];
      if (!Number.isInteger(stat) || !STAT_BY_ID[stat] || !Number.isInteger(points) || points < 0) return null;
      return { stat, pct: linePercent(stat, points, isGuest) };
    });
    const guestEnabled = snap.guestOn !== false;
    return {
      source: 'optimizer',
      sourceLabel: `已读取优化器方案「${snap.name || '已保存'}」`,
      moves: loadout.slots.map((moveId, i) => ({ moveId, substats: parseRow(snap.moves[i], false) })),
      guest: { moveId: guestEnabled ? loadout.guest : null, substats: guestEnabled ? parseRow(snap.moves[5], true) : [] },
    };
  }

  function resolveBuildForVariant(variant, catalog, allVariants, { ignoreCustom = false } = {}) {
    const { moves = {}, guides = {}, easterEggs = {} } = catalog || {};
    const shared = {
      easterEgg: extractEasterEgg(variant, easterEggs),
      serial: defaultSerialForVariant(variant, allVariants),
      watermark: readWatermark(),
    };
    const c = readJsonLS(BACK_CUSTOM_KEY)[variant.id];
    const loadoutState = readJsonLS(LOADOUT_KEY)[variant.ch];
    const stored = validLoadout(loadoutState?.groups?.[loadoutState.active ?? 0], variant, moves);
    const base = stored || resolveDefaultLoadout(variant, moves, guides);
    if (!ignoreCustom && Array.isArray(c?.moves) && c.moves.length === 5 && c.guest) {
      const clean = row => Array.from({length: 3}, (_, i) => {
        const s = row?.substats?.[i];
        return STAT_BY_ID[s?.stat] && Number.isFinite(s.pct)
          ? {stat: s.stat, pct: Math.max(0, Math.min(99, s.pct))} : null;
      });
      const selected = validLoadout({ slots: c.moves.map(row => row?.moveId), guest: c.guest.moveId }, variant, moves);
      return {
        ...shared,
        source: 'custom',
        sourceLabel: '卡背自定义配置（已保存）',
        easterEgg: typeof c.easterEgg === 'string' ? c.easterEgg : shared.easterEgg,
        serial: typeof c.serial === 'string' ? c.serial : shared.serial,
        watermark: typeof c.watermark === 'string' ? c.watermark : shared.watermark,
        moves: selected.slots.map((moveId, i) => ({moveId, substats: clean(c.moves[i])})),
        guest: {moveId: selected.guest, substats: clean(c.guest)},
      };
    }

    const optList = readJsonLS(SAVED_BUILDS_KEY)[variant.id];
    const latest = Array.isArray(optList) && optList.filter(s => Array.isArray(s?.moves))
      .reduce((best, curr) => !best || Number(curr.savedAt || 0) >= Number(best.savedAt || 0) ? curr : best, null);
    if (latest) {
      const saved = validLoadout(latest.loadout, variant, moves);
      return { ...shared, ...extractFromOptimizerSnapshot(latest, saved || base) };
    }
    return {
      ...shared,
      source: stored ? 'loadout' : 'preset',
      sourceLabel: stored ? '已读取当前招式搭配 · 未保存词条' : '图鉴推荐配招 · 未配置词条',
      moves: base.slots.map(moveId => ({ moveId, substats: [] })),
      guest: { moveId: base.guest, substats: [] },
    };
  }

  // Keep visual overrides separate: editing a card must not replace optimizer loadouts.
  function saveCustomBuild(variantId, build) {
    const store = readJsonLS(BACK_CUSTOM_KEY);
    store[variantId] = {
      easterEgg: build.easterEgg, serial: build.serial, watermark: build.watermark,
      moves: build.moves, guest: build.guest,
    };
    return writeJsonLS(BACK_CUSTOM_KEY, store);
  }

  function clearCustomBuild(variantId) {
    const store = readJsonLS(BACK_CUSTOM_KEY);
    if (!(variantId in store)) return true;
    delete store[variantId];
    return writeJsonLS(BACK_CUSTOM_KEY, store);
  }

  function summarizeTotals(build) {
    const totals = new Map();
    const addSub = (s) => {
      if (!s || STAT_BY_ID[s.stat] == null) return;
      const pct = Number(s.pct) || 0;
      if (pct <= 0) return;
      totals.set(s.stat, (totals.get(s.stat) || 0) + pct);
    };
    (build.moves || []).forEach(m => (m.substats || []).forEach(addSub));
    (build.guest?.substats || []).forEach(addSub);

    const items = [];
    for (const def of STAT_DEFS) {
      const raw = totals.get(def.id) || 0;
      if (raw <= 0) continue;
      const sign = def.neg ? '-' : '+';
      items.push({
        id: def.id,
        label: def.short,
        raw,
        text: `${def.short} ${sign}${raw}%`,
        color: def.color,
      });
    }
    return {
      atkPct: totals.get(0) || 0,
      hpPct: totals.get(9) || 0,
      items,
    };
  }

  // Image cache for move icons & elemental icons
  const imgCache = new Map();
  function loadImg(url) {
    if (!url) return Promise.resolve(null);
    if (imgCache.has(url)) return imgCache.get(url);
    const p = new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    imgCache.set(url, p);
    return p;
  }

  function resolveIconUrl(iconFile) {
    if (!iconFile) return null;
    const inlineIcons = globalScope.__SGM_MOVE_ICONS__;
    if (inlineIcons && inlineIcons[iconFile]) return inlineIcons[iconFile];
    return `./data/icons/${iconFile}`;
  }

  function resolveElemIconUrl(elKey) {
    const file = (ELEM_META[elKey] || ELEM_META.neutral).icon;
    const nk = globalScope.__NATIVE_KIT_ASSETS;
    if (nk && nk[`icon/${file}`]) return nk[`icon/${file}`];
    if (nk && nk[`fragment/${file}`]) return nk[`fragment/${file}`];
    if (nk && nk[file]) return nk[file];
    return `./data/art/official/${file}`;
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function fitText(ctx, text, maxW) {
    if (!text) return '';
    if (ctx.measureText(text).width <= maxW) return text;
    let s = text;
    while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
    return s + '…';
  }

  function drawFiligreeBackground(ctx, w, h, backStyle, elem) {
    // Rich obsidian-velvet radial gradient tinted by variant element
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, elem.bgTop);
    g.addColorStop(0.52, '#0a0e1a');
    g.addColorStop(1, elem.bgBot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Subtle top elemental aura
    const aura = ctx.createRadialGradient(w * 0.5, 130, 10, w * 0.5, 130, 420);
    aura.addColorStop(0, elem.accent + '2b');
    aura.addColorStop(0.6, elem.glow + '0d');
    aura.addColorStop(1, 'transparent');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, w, h);

    // Style-specific subtle guilloché watermark behind panels
    ctx.save();
    ctx.strokeStyle = elem.foil + '18';
    ctx.lineWidth = 1.2;
    if (backStyle === 'astrolabe') {
      const cx = w / 2, cy = h * 0.48;
      for (const r of [140, 230, 320, 410]) {
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      }
      for (let a = 0; a < 12; a++) {
        const ang = (a * Math.PI) / 6;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * 90, cy + Math.sin(ang) * 90);
        ctx.lineTo(cx + Math.cos(ang) * 440, cy + Math.sin(ang) * 440);
        ctx.stroke();
      }
    } else if (backStyle === 'cyber') {
      for (let x = 36; x < w; x += 48) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      for (let y = 36; y < h; y += 48) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
    } else if (backStyle === 'sakura') {
      for (let y = 40; y < h + 60; y += 64) {
        for (let x = (y % 128 === 40 ? 0 : 48); x < w + 64; x += 96) {
          for (const r of [20, 34, 48]) {
            ctx.beginPath(); ctx.arc(x, y, r, Math.PI, Math.PI * 2); ctx.stroke();
          }
        }
      }
    } else {
      // 'gemini' diamond lattice
      const step = 54;
      for (let x = -h; x < w + h; x += step) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + h, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x + h, 0); ctx.lineTo(x, h); ctx.stroke();
      }
    }
    ctx.restore();

    // Double-beveled metallic Diamond collector border
    const pad = 20;
    const borderGrad = ctx.createLinearGradient(0, 0, w, h);
    borderGrad.addColorStop(0, elem.foil);
    borderGrad.addColorStop(0.35, '#ffffffcc');
    borderGrad.addColorStop(0.65, elem.accent);
    borderGrad.addColorStop(1, elem.foil);
    roundRect(ctx, pad, pad, w - pad * 2, h - pad * 2, 26);
    ctx.strokeStyle = borderGrad;
    ctx.lineWidth = 3.2;
    ctx.stroke();

    roundRect(ctx, pad + 8, pad + 8, w - (pad + 8) * 2, h - (pad + 8) * 2, 20);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Four corner diamond accents
    ctx.fillStyle = elem.foil;
    for (const [cx, cy] of [[42, 42], [w - 42, 42], [42, h - 42], [w - 42, h - 42]]) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 6);
      ctx.lineTo(cx + 6, cy);
      ctx.lineTo(cx, cy + 6);
      ctx.lineTo(cx - 6, cy);
      ctx.closePath();
      ctx.fill();
    }
  }

  async function renderCardBackCanvas({
    variant,
    build,
    backStyle = 'gemini',
    moves = {},
    charCn = '',
  }) {
    const canvas = document.createElement('canvas');
    canvas.width = BACK_W;
    canvas.height = BACK_H;
    const ctx = canvas.getContext('2d');
    const vEl = variant.element || variant.el || 'neutral';
    const elem = ELEM_META[vEl] || ELEM_META.neutral;

    // Preload icons in parallel
    const elemIconPromise = loadImg(resolveElemIconUrl(vEl));
    const slotMoveIds = (build.moves || []).slice(0, 5).map(m => m.moveId);
    const guestId = build.guest?.moveId || '';
    const moveIconPromises = slotMoveIds.map(id => loadImg(resolveIconUrl(moves[id]?.icon)));
    const guestIconPromise = loadImg(resolveIconUrl(moves[guestId]?.icon));
    const [elemIcon, guestIcon, ...moveIcons] = await Promise.all([
      elemIconPromise, guestIconPromise, ...moveIconPromises,
    ]);

    drawFiligreeBackground(ctx, BACK_W, BACK_H, backStyle, elem);

    const padX = 44;
    const contentW = BACK_W - padX * 2;
    const fontSans = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    const fontMono = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace';

    // =========================================================================
    // SECTION 1: 基础身份（变种名 + 角色名 + 属性小图标 + 彩蛋）
    // =========================================================================
    let y = 46;
    const headerH = build.easterEgg ? 148 : 114;
    roundRect(ctx, padX, y, contentW, headerH, 18);
    const hdrBg = ctx.createLinearGradient(padX, y, padX + contentW, y + headerH);
    hdrBg.addColorStop(0, 'rgba(18, 25, 42, 0.90)');
    hdrBg.addColorStop(1, 'rgba(11, 16, 28, 0.86)');
    ctx.fillStyle = hdrBg;
    ctx.fill();
    ctx.strokeStyle = elem.accent + '66';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Element emblem badge on left
    const badgeCx = padX + 46, badgeCy = y + 52;
    ctx.save();
    ctx.beginPath();
    ctx.arc(badgeCx, badgeCy, 32, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = elem.accent;
    ctx.stroke();
    if (elemIcon) {
      ctx.drawImage(elemIcon, badgeCx - 24, badgeCy - 24, 48, 48);
    } else {
      ctx.fillStyle = elem.accent;
      ctx.font = `800 24px ${fontSans}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(elem.cn, badgeCx, badgeCy + 1);
    }
    ctx.restore();

    // Variant CN name (bold metallic white) + Fighter & EN subtitle
    const titleX = padX + 92;
    const titleMaxW = contentW - 110;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `900 34px ${fontSans}`;
    const titleGrad = ctx.createLinearGradient(titleX, y + 20, titleX, y + 60);
    titleGrad.addColorStop(0, '#ffffff');
    titleGrad.addColorStop(1, elem.foil);
    ctx.fillStyle = titleGrad;
    ctx.fillText(fitText(ctx, variant.cn || variant.en, titleMaxW - 96), titleX, y + 50);

    // Top-right Diamond badge
    const diaTag = '✦ 钻卡档案';
    ctx.font = `700 15px ${fontSans}`;
    const diaW = ctx.measureText(diaTag).width + 20;
    roundRect(ctx, padX + contentW - diaW - 16, y + 22, diaW, 28, 14);
    ctx.fillStyle = elem.accent + '28';
    ctx.fill();
    ctx.strokeStyle = elem.accent + '99';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = elem.foil;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(diaTag, padX + contentW - diaW / 2 - 16, y + 36);

    // Fighter name + concise English
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `600 18px ${fontSans}`;
    ctx.fillStyle = '#cbd5e1';
    const subLine = `${charCn || String(variant.ch || '').toUpperCase()} · ${variant.en || ''} · ${elem.cn}属性`;
    ctx.fillText(fitText(ctx, subLine, titleMaxW), titleX, y + 80);

    // Easter egg homage pill
    if (build.easterEgg) {
      const eeY = y + 98;
      roundRect(ctx, padX + 16, eeY, contentW - 32, 34, 10);
      ctx.fillStyle = 'rgba(245, 204, 98, 0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 204, 98, 0.42)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.font = `700 16px ${fontSans}`;
      ctx.fillStyle = '#fde68a';
      ctx.textBaseline = 'middle';
      ctx.fillText(fitText(ctx, `★ 彩蛋致敬：${build.easterEgg}`, contentW - 56), padX + 28, eeY + 17);
    }

    y += headerH + 16;

    // =========================================================================
    // SECTION 2: 核心数值（钻卡 Lv.60 基础 ATK / HP + 增益总览直接显示百分比）
    // =========================================================================
    const totals = summarizeTotals(build);
    const statSecH = 196;
    roundRect(ctx, padX, y, contentW, statSecH, 18);
    ctx.fillStyle = 'rgba(13, 19, 34, 0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // Section title bar
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `800 15px ${fontSans}`;
    ctx.fillStyle = elem.foil;
    ctx.fillText('核心数值 · 钻卡 Lv.60 满树面板与词条加成', padX + 18, y + 28);

    // Base ATK & Base HP cards side by side
    const cardGap = 14;
    const statCardW = (contentW - 36 - cardGap) / 2;
    const statCardY = y + 40;
    const statCardH = 66;
    let baseAtk = Math.round(variant.dAtk || variant.atk || 0);
    let baseHp = Math.round(variant.dHp || variant.hp || 0);
    if (globalScope.SGM_NATIVE_CARD && typeof globalScope.SGM_NATIVE_CARD.computeFighterStats === 'function') {
      const lv60 = globalScope.SGM_NATIVE_CARD.computeFighterStats(variant, { targetTier: 3, level: 60, fullTree: true, marqueeLevel: 0, prestigeLevel: 0 });
      if (lv60 && lv60.atk) baseAtk = Math.round(lv60.atk);
      if (lv60 && lv60.hp) baseHp = Math.round(lv60.hp);
    }
    const finalAtk = Math.round(baseAtk * (1 + totals.atkPct / 100));
    const finalHp = Math.round(baseHp * (1 + totals.hpPct / 100));

    const drawCoreBox = (bx, label, baseVal, pct, finalVal, accent) => {
      roundRect(ctx, bx, statCardY, statCardW, statCardH, 12);
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      ctx.fill();
      ctx.strokeStyle = accent + '55';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `700 14px ${fontSans}`;
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(label, bx + 14, statCardY + 23);

      ctx.font = `900 26px ${fontMono}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(baseVal.toLocaleString('en-US'), bx + 14, statCardY + 53);

      // Right side: direct percentage badge + boosted value
      ctx.textAlign = 'right';
      ctx.font = `800 18px ${fontMono}`;
      ctx.fillStyle = accent;
      ctx.fillText(pct > 0 ? `+${pct}%` : '+0%', bx + statCardW - 14, statCardY + 28);

      ctx.font = `600 13px ${fontMono}`;
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(`→ ${finalVal.toLocaleString('en-US')}`, bx + statCardW - 14, statCardY + 52);
    };

    drawCoreBox(padX + 18, '基础 ATK', baseAtk, totals.atkPct, finalAtk, '#fb7185');
    drawCoreBox(padX + 18 + statCardW + cardGap, '基础 HP', baseHp, totals.hpPct, finalHp, '#4ade80');

    // Direct percentage gain pills (2 clean rows, up to 8 pills)
    const pillStartY = statCardY + statCardH + 12;
    const pills = totals.items.slice(0, 8);
    const cols = 4;
    const pGapX = 8, pGapY = 8;
    const pillW = (contentW - 36 - pGapX * (cols - 1)) / cols;
    const pillH = 30;
    pills.forEach((item, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const px = padX + 18 + col * (pillW + pGapX);
      const py = pillStartY + row * (pillH + pGapY);
      roundRect(ctx, px, py, pillW, pillH, 8);
      ctx.fillStyle = item.color + '1c';
      ctx.fill();
      ctx.strokeStyle = item.color + '66';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 15px ${fontSans}`;
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(item.text, px + pillW / 2, py + pillH / 2 + 0.5);
    });

    y += statSecH + 16;

    // =========================================================================
    // SECTION 3: 5 招式 + 1 客串角色（2 列 × 3 行精密槽位网格）
    // =========================================================================
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `800 15px ${fontSans}`;
    ctx.fillStyle = elem.foil;
    ctx.fillText('配装档案 · 5 招式 + 1 客串槽（每槽 3 条副词条）', padX + 4, y + 14);
    y += 24;

    const slotGapX = 14;
    const slotGapY = 14;
    const slotW = (contentW - slotGapX) / 2;
    const slotH = 196;

    const allSlots = [
      ...(build.moves || []).slice(0, 5).map((m, i) => ({
        isGuest: false,
        index: i + 1,
        moveId: m.moveId,
        move: moves[m.moveId] || null,
        icon: moveIcons[i] || null,
        substats: m.substats || [],
      })),
      {
        isGuest: true,
        index: 6,
        moveId: guestId,
        move: moves[guestId] || null,
        icon: guestIcon || null,
        substats: build.guest?.substats || [],
      },
    ];

    allSlots.forEach((slot, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const sx = padX + col * (slotW + slotGapX);
      const sy = y + row * (slotH + slotGapY);

      const guestEl = slot.isGuest ? (ELEM_META[guestElementKey(slot.move, slot.moveId)] || elem) : elem;
      const borderCol = slot.isGuest ? guestEl.accent : 'rgba(255,255,255,0.16)';

      roundRect(ctx, sx, sy, slotW, slotH, 16);
      const sBg = ctx.createLinearGradient(sx, sy, sx, sy + slotH);
      if (slot.isGuest) {
        sBg.addColorStop(0, guestEl.bgTop);
        sBg.addColorStop(1, 'rgba(11, 16, 28, 0.94)');
      } else {
        sBg.addColorStop(0, 'rgba(20, 27, 45, 0.92)');
        sBg.addColorStop(1, 'rgba(11, 16, 28, 0.92)');
      }
      ctx.fillStyle = sBg;
      ctx.fill();
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = slot.isGuest ? 2.0 : 1.3;
      ctx.stroke();

      // Top row inside slot: Official Move/Guest Icon + Title + Type Tag
      const iconBox = 58;
      const ix = sx + 14, iy = sy + 14;
      roundRect(ctx, ix, iy, iconBox, iconBox, 12);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fill();
      ctx.strokeStyle = slot.isGuest ? guestEl.accent + 'aa' : elem.accent + '66';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      if (slot.icon) {
        ctx.save();
        roundRect(ctx, ix + 2, iy + 2, iconBox - 4, iconBox - 4, 10);
        ctx.clip();
        ctx.drawImage(slot.icon, ix + 2, iy + 2, iconBox - 4, iconBox - 4);
        ctx.restore();
      } else {
        ctx.fillStyle = '#64748b';
        ctx.font = `800 18px ${fontMono}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(slot.isGuest ? 'GS' : `M${slot.index}`, ix + iconBox / 2, iy + iconBox / 2);
      }

      // Slot tag pill (e.g. BB3 / SM / 客串)
      const tx = ix + iconBox + 12;
      const maxNameW = slotW - (iconBox + 38);
      const typeLabel = slot.isGuest ? 'GUEST · 客串角色' : `${slot.move?.type || 'MOVE'} · 槽位 ${slot.index}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.font = `800 12px ${fontMono}`;
      ctx.fillStyle = slot.isGuest ? guestEl.foil : elem.accent;
      ctx.fillText(typeLabel, tx, iy + 18);

      // Move name or Guest Star "属性·名称"
      const displayTitle = slot.isGuest
        ? guestDisplayName(slot.move, slot.moveId)
        : (slot.move?.cn || slot.move?.en || '未选择招式');
      ctx.font = `800 20px ${fontSans}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(fitText(ctx, displayTitle, maxNameW), tx, iy + 48);

      // Divider line
      const divY = iy + iconBox + 10;
      ctx.strokeStyle = 'rgba(255,255,255,0.09)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx + 14, divY);
      ctx.lineTo(sx + slotW - 14, divY);
      ctx.stroke();

      // 3 Substat rows
      const subStartY = divY + 10;
      const subRowH = 29;
      const subs = (slot.substats || []).slice(0, 3);
      for (let k = 0; k < 3; k++) {
        const sub = subs[k];
        const def = sub ? STAT_BY_ID[sub.stat] : null;
        const ry = subStartY + k * (subRowH + 4);
        roundRect(ctx, sx + 14, ry, slotW - 28, subRowH, 8);
        ctx.fillStyle = 'rgba(255,255,255,0.045)';
        ctx.fill();

        if (def) {
          // Small colored dot
          ctx.beginPath();
          ctx.arc(sx + 28, ry + subRowH / 2, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = def.color;
          ctx.fill();

          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.font = `700 16px ${fontSans}`;
          ctx.fillStyle = '#e2e8f0';
          ctx.fillText(def.cn, sx + 40, ry + subRowH / 2 + 0.5);

          ctx.textAlign = 'right';
          ctx.font = `800 17px ${fontMono}`;
          ctx.fillStyle = def.color;
          const sign = def.neg ? '-' : '+';
          ctx.fillText(`${sign}${Math.round(sub.pct || 0)}%`, sx + slotW - 24, ry + subRowH / 2 + 0.5);
        } else {
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.font = `600 14px ${fontSans}`;
          ctx.fillStyle = '#64748b';
          ctx.fillText('未配置词条', sx + 26, ry + subRowH / 2);
        }
      }
    });

    // =========================================================================
    // SECTION 4: 自定义水印 + 收藏编号（底部鎏金落款栏）
    // =========================================================================
    const footY = BACK_H - 76;
    ctx.strokeStyle = elem.accent + '55';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(padX, footY - 12);
    ctx.lineTo(BACK_W - padX, footY - 12);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 18px ${fontSans}`;
    ctx.fillStyle = 'rgba(241, 245, 249, 0.86)';
    ctx.fillText(fitText(ctx, `✦ ${build.watermark || 'SGM Build Optimizer'}`, contentW * 0.56), padX + 4, footY + 14);

    ctx.textAlign = 'right';
    ctx.font = `800 18px ${fontMono}`;
    ctx.fillStyle = elem.foil;
    ctx.fillText(fitText(ctx, `${build.serial || 'NO. —'} · DIAMOND`, contentW * 0.44), BACK_W - padX - 4, footY + 14);

    return canvas;
  }

  const api = globalScope.SGM_CARD_BACK = {
    BACK_W,
    BACK_H,
    STAT_DEFS,
    STAT_BY_ID,
    ELEM_META,
    guestDisplayName,
    guestElementKey,
    loadBackCatalog,
    resolveBuildForVariant,
    saveCustomBuild,
    clearCustomBuild,
    summarizeTotals,
    renderCardBackCanvas,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

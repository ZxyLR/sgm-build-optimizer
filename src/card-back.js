/*
 * src/card-back.js — 3D Holographic Collectible Build Card Back Engine
 * Reads index.html Build Optimizer data (localStorage: sgm_saved_builds_v1,
 * sgm_loadouts_v1, sgm_export_watermark) and renders a 720x960 (3:4) HiDPI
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

  const BACK_W = 720;
  const BACK_H = 960;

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

  // Companion to src/card.js' lacquer panels, not a miniature copy of the
  // front. Keep the exact export-card print palette and a single elemental tint.
  const PRINT = {
    ink: '#eff2fa', soft: '#c1cddd', quiet: '#8fa2bb', gain: '#7df268',
    gold: '#eed398', line: 'rgba(127,159,198,0.22)',
  };
  const MATERIALS = {
    water:   { base: ['#1c4562', '#0d304c', '#092133'], ledger: ['#142c42', '#081321'], name: ['#e6f6ff', '#54bfff'] },
    fire:    { base: ['#473029', '#311a1c', '#250e15'], ledger: ['#2b2023', '#100d15'], name: ['#ffe8dc', '#fb7185'] },
    wind:    { base: ['#214842', '#133b32', '#102824'], ledger: ['#182f30', '#0b151c'], name: ['#e3fce9', '#4ade80'] },
    light:   { base: ['#514235', '#3c321e', '#2c2416'], ledger: ['#333024', '#151316'], name: ['#fefce8', '#facc15'] },
    dark:    { base: ['#362d51', '#231c3b', '#171225'], ledger: ['#261f38', '#100e1d'], name: ['#f3ddfa', '#ba87de'] },
    neutral: { base: ['#4b4f61', '#303444', '#1e212e'], ledger: ['#323544', '#141720'], name: ['#f8fafc', '#cbd5e1'] },
  };
  // Old finish keys stay valid. Their finish changes only the hairline trim,
  // never the element palette nor the readability of the data.
  const FINISHES = {
    gemini: '#cad5ed', astrolabe: '#ddbd86', cyber: '#8cd8de', sakura: '#e4a9bb',
  };
  const LEDGER_ORDER = [0, 9, 1, 10, 3, 2, 7, 12, 4, 13, 5, 6, 11];
  const LEDGER_LABELS = {
    3: '暴击率', 2: '暴击伤害', 4: '元素增益', 13: '换人冷却',
    5: '特招冷却', 6: '充条率', 11: '暴击抗性',
  };

  function chamfer(ctx, x, y, w, h, cut) {
    const c = Math.min(cut, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w - c, y); ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h - c); ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x + c, y + h); ctx.lineTo(x, y + h - c);
    ctx.lineTo(x, y + c);
    ctx.closePath();
  }

  function drawPrintStock(ctx, material, edgeInk, contour) {
    const w = BACK_W, h = BACK_H;
    const g = ctx.createLinearGradient(w * .12, 0, w * .86, h);
    g.addColorStop(0, material.base[0]);
    g.addColorStop(.46, material.base[1]);
    g.addColorStop(1, material.base[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    if (!contour) return;

    // Just one satin rim on the actual die-cut. No orbit, lattice or faux frame.
    const edge = document.createElement('canvas');
    edge.width = w; edge.height = h;
    const ec = edge.getContext('2d');
    ec.fillStyle = edgeInk;
    ec.fillRect(0, 0, w, h);
    ec.globalCompositeOperation = 'destination-out';
    ec.drawImage(contour, 0, 0);
    ctx.save();
    ctx.globalAlpha = .72;
    ctx.shadowColor = edgeInk;
    ctx.shadowBlur = 3;
    ctx.drawImage(edge, 0, 0);
    ctx.restore();
    edge.width = edge.height = 0;
  }

  async function renderCardBackCanvas({
    variant,
    build,
    backStyle = 'gemini',
    moves = {},
    charCn = '',
    contour = null,
  }) {
    const canvas = document.createElement('canvas');
    canvas.width = BACK_W;
    canvas.height = BACK_H;
    const ctx = canvas.getContext('2d');
    const vEl = variant.element || variant.el || 'neutral';
    const elem = ELEM_META[vEl] || ELEM_META.neutral;
    const material = MATERIALS[vEl] || MATERIALS.neutral;
    const edgeInk = FINISHES[backStyle] || FINISHES.gemini;

    // Keep the guest in row six even when a saved loadout has gaps.
    const slots = Array.from({ length: 6 }, (_, i) =>
      (i === 5 ? build.guest : build.moves?.[i]) || {});
    const [emblem, ...icons] = await Promise.all([
      loadImg(resolveElemIconUrl(vEl)),
      ...slots.map(async (slot, i) => {
        const move = moves[slot.moveId];
        const iconSrc = resolveIconUrl(move?.icon);
        if (move && typeof globalScope.renderSkillSlotBadge === 'function') {
          const badge = document.createElement('canvas');
          try {
            await globalScope.renderSkillSlotBadge(badge, {
              move: { ...move, id: slot.moveId }, guest: i === 5, iconSrc,
              fallbackIconSrc: move.icon ? './data/icons/' + move.icon : null,
              size: 90,
            });
            return { framed: true, image: badge };
          } catch { /* Still print the original icon if the frame fails. */ }
        }
        return { framed: false, image: await loadImg(iconSrc) };
      }),
    ]);

    drawPrintStock(ctx, material, edgeInk, contour);

    // The shoulders, badges and nameplate project past this protected print area.
    const left = 116, right = BACK_W - left, width = right - left;
    const font = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    const { ink, soft, quiet, gain: gainColor, gold } = PRINT;
    const number = n => n.toLocaleString('en-US');
    const percent = n => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2, useGrouping: false });
    function rule(x1, y1, x2, y2, color = PRINT.line) {
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
      ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.stroke();
    }
    function panel(x, y, w, h, top, bottom, cut = 8) {
      const grad = ctx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, top); grad.addColorStop(1, bottom);
      chamfer(ctx, x, y, w, h, cut);
      ctx.fillStyle = grad; ctx.fill();
      ctx.strokeStyle = PRINT.line; ctx.lineWidth = 1; ctx.stroke();
    }
    // Keep all print in its column, including long names and custom credits.
    function text(value, x, y, maxWidth, size, weight, color, align = 'left', keepValue = false) {
      let s = String(value ?? '').trim();
      if (!s) return;
      ctx.font = weight + ' ' + size + 'px ' + font;
      if (!keepValue && ctx.measureText(s).width > maxWidth) {
        const chars = Array.from(s);
        do { chars.pop(); s = chars.join('') + '…'; }
        while (chars.length && ctx.measureText(s).width > maxWidth);
      }
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(s, x, y, maxWidth);
    }

    const mid = BACK_W / 2;
    panel(left, 97, width, 93, material.ledger[0], material.ledger[1]);
    if (emblem) ctx.drawImage(emblem, left + 10, 119, 55, 55);
    else text(elem.cn, left + 37, 147, 54, 30, 750, material.name[0], 'center');
    const titleX = left + 79;
    const titleTint = ctx.createLinearGradient(titleX, 131, titleX, 167);
    titleTint.addColorStop(0, material.name[0]); titleTint.addColorStop(1, material.name[1]);
    text(charCn || variant.chCN || variant.ch, titleX, 114, width - 94, 20, 650, soft);
    text(variant.cn || variant.en, titleX, 146, width - 95, 36, 850, titleTint);
    const subtitle = variant.cn && variant.cn !== variant.en ? variant.en : '';
    text(subtitle ? subtitle.toUpperCase() : elem.cn + '属性', titleX, 175, width - 95, 17, 650, gold);

    const totals = summarizeTotals(build);
    const lv60 = globalScope.SGM_NATIVE_CARD?.computeFighterStats?.(variant, {
      targetTier: 3, level: 60, fullTree: true, marqueeLevel: 0, prestigeLevel: 0,
    });
    const baseAtk = Math.round(lv60?.atk || variant.dAtk || variant.atk || 0);
    const baseHp = Math.round(lv60?.hp || variant.dHp || variant.hp || 0);
    const statWidth = width / 2;
    panel(left, 199, width, 66, '#242839', '#141927');
    rule(mid, 207, mid, 257);
    function core(x, label, base, pct) {
      const equipped = Math.round(base * (1 + pct / 100));
      const gain = equipped - base;
      const xRight = x + statWidth - 12;
      text(label, x + 12, 215, 102, 17, 700, soft);
      text('+' + number(gain), xRight, 242, 112, 23, 850, gain > 0 ? gainColor : quiet, 'right', true);
      text(number(base), x + 12, 242, 111, 26, 850, ink, 'left', true);
      text('合计 ' + number(equipped), xRight, 215, 112, 16, 650, soft, 'right', true);
    }
    core(left, '基础 ATK', baseAtk, totals.atkPct);
    core(mid, '基础 HP', baseHp, totals.hpPct);

    // A single two-column ledger: fixed alignment, no colored pills.
    text('属性总览', left + 3, 282, 230, 19, 800, gold);
    text('钻卡 Lv.60 满树 · 词条合计', right - 3, 282, 240, 17, 650, soft, 'right');
    panel(left, 294, width, 130, material.ledger[0], material.ledger[1]);
    rule(mid, 299, mid, 419);
    const totalsById = new Map(totals.items.map(item => [item.id, item.raw]));
    LEDGER_ORDER.forEach((id, i) => {
      const def = STAT_BY_ID[id];
      const raw = totalsById.get(id) || 0;
      const row = Math.floor(i / 2), x = i % 2 ? mid : left;
      const y = 305 + row * 18;
      if (row && i % 2 === 0) rule(left + 9, y - 8, right - 9, y - 8);
      text(LEDGER_LABELS[id] || def.short, x + 12, y, 139, 16, 650, raw ? soft : quiet);
      const value = raw ? (def.neg ? '−' : '+') + percent(raw) + '%' : '0%';
      text(value, x + statWidth - 12, y, 75, 16, 800, raw ? ink : quiet, 'right', true);
    });
    text('配装槽位', left + 3, 437, 230, 19, 800, gold);
    text('5 招式 · 1 客串', right - 3, 437, 230, 17, 650, soft, 'right');

    const rowsTop = 450, rowsEnd = 821;
    panel(left, rowsTop, width, rowsEnd - rowsTop, '#201d32', '#111625');
    const rowStep = (rowsEnd - rowsTop) / 6;
    slots.forEach((slot, i) => {
      const top = Math.round(rowsTop + rowStep * i);
      const bottom = Math.round(rowsTop + rowStep * (i + 1));
      const cy = (top + bottom) / 2;
      const guest = i === 5;
      const move = moves[slot.moveId];
      const label = guest ? guestDisplayName(move, slot.moveId)
        : move?.cn || move?.en || '未选择招式';
      const tagInk = guest ? (MATERIALS[guestElementKey(move, slot.moveId)] || material).name[0] : gold;
      const statLines = Array.from({ length: 3 }, (_, j) => slot.substats?.[j]);
      if (i) rule(left + 8, top, right - 8, top);
      if (guest) {
        ctx.fillStyle = tagInk + '12';
        chamfer(ctx, left + 2, top + 1, width - 4, bottom - top - 3, 6);
        ctx.fill();
        rule(left + 3, top + 8, left + 3, bottom - 8, tagInk);
      }

      const iconCenter = left + 35;
      const graphic = icons[i];
      if (graphic.framed) {
        ctx.drawImage(graphic.image, iconCenter - 32, cy - 32, 64, 64);
      } else {
        const iconSize = 47, ix = iconCenter - iconSize / 2, iy = cy - iconSize / 2;
        panel(ix, iy, iconSize, iconSize, '#343344', '#171923', 6);
        if (graphic.image) {
          const icon = graphic.image;
          const scale = (iconSize - 6) / Math.max(icon.naturalWidth || 1, icon.naturalHeight || 1);
          const iw = (icon.naturalWidth || 1) * scale, ih = (icon.naturalHeight || 1) * scale;
          ctx.drawImage(icon, iconCenter - iw / 2, cy - ih / 2, iw, ih);
        } else text(guest ? '客' : '0' + (i + 1), iconCenter, cy, iconSize, 22, 700, quiet, 'center');
      }

      const tx = left + 74;
      const titleY = cy - 13;
      text(label, tx, titleY, width - (guest ? 202 : 178), 25, 750, move ? ink : soft);
      const tag = guest ? 'Guest Star' : (move?.type || '槽位') + ' · ' + (i + 1);
      text(tag, right - 12, titleY, guest ? 112 : 93, 17, 700, tagInk, 'right');
      statLines.forEach((s, j) => {
        const d = s && STAT_BY_ID[s.stat];
        const x = tx + j * 133;
        if (!d) {
          text('—', x, cy + 14, 45, 19, 550, quiet);
          return;
        }
        const value = (d.neg ? '−' : '+') + percent(s.pct) + '%';
        text(d.short, x, cy + 14, 43, 19, 650, soft);
        text(value, x + 47, cy + 14, 78, 20, 800, '#c9e4dc', 'left', true);
      });
    });

    // Restrained footer: optional reference on a separate line; user
    // watermark and serial always get their own predictable columns.
    if (build.easterEgg) text('致敬 · ' + build.easterEgg, mid, 835, width - 6, 17, 550, soft, 'center');
    const footY = build.easterEgg ? 865 : 848;
    rule(left, footY - 14, right, footY - 14, edgeInk + '66');
    text(build.watermark || 'SGM Build Optimizer', left + 3, footY, 258, 18, 650, soft);
    text(build.serial || 'NO. —', right - 3, footY, 210, 18, 700, gold, 'right');

    if (contour) {
      // The caller has already mirrored the front's exact Q1 alpha plane.
      // Do not mirror the print or resample the mask during export.
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(contour, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
    }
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

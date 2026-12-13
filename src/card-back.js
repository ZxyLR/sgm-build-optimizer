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

  const FINISHES = {
    gemini:    { top: '#293167', base: '#15152e', line: '#96c8ff', foil: '#f3cfff' },
    astrolabe: { top: '#28405b', base: '#13203c', line: '#e8ae59', foil: '#ffe1a1' },
    cyber:     { top: '#10484f', base: '#1c1441', line: '#5fe5f4', foil: '#acffed' },
    sakura:    { top: '#602739', base: '#2a1021', line: '#ffa2b1', foil: '#ffdc99' },
  };

  function drawFiligreeBackground(ctx, style, finish, contour) {
    const w = BACK_W, h = BACK_H;
    const g = ctx.createLinearGradient(0, 0, w * .6, h);
    g.addColorStop(0, finish.top);
    g.addColorStop(.53, '#0b1120');
    g.addColorStop(1, finish.base);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.strokeStyle = finish.line + '35';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (style === 'astrolabe') {
      const cx = w / 2, cy = h * .43;
      for (let r = 90; r <= 510; r += 34) {
        ctx.moveTo(cx + r, cy);
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
      }
      for (let i = 0; i < 24; i++) {
        const a = i * Math.PI / 12;
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + 570 * Math.cos(a), cy + 570 * Math.sin(a));
      }
    } else if (style === 'cyber') {
      for (let x = 0; x < w; x += 36) {
        ctx.moveTo(x, 0); ctx.lineTo(x, h);
      }
      for (let y = 12; y < h; y += 36) {
        ctx.moveTo(0, y); ctx.lineTo(w, y);
      }
    } else if (style === 'sakura') {
      for (let y = 0; y < h + 48; y += 36) {
        for (let x = y % 72 ? -42 : 0; x < w + 42; x += 84) {
          for (const r of [14, 28, 42]) {
            ctx.moveTo(x - r, y);
            ctx.arc(x, y, r, Math.PI, Math.PI * 2);
          }
        }
      }
    } else {
      for (let x = -h; x < w + h; x += 64) {
        ctx.moveTo(x, 0); ctx.lineTo(x + h, h);
        ctx.moveTo(x, 0); ctx.lineTo(x - h, h);
      }
    }
    ctx.stroke();

    // A metallic glint on the actual cut edge, never a second rectangular plate.
    if (contour) {
      const edge = document.createElement('canvas');
      edge.width = w; edge.height = h;
      const ec = edge.getContext('2d');
      ec.fillStyle = finish.foil;
      ec.fillRect(0, 0, w, h);
      ec.globalCompositeOperation = 'destination-out';
      ec.drawImage(contour, 0, 0);
      ctx.shadowColor = finish.line;
      ctx.shadowBlur = 6;
      ctx.drawImage(edge, 0, 0);
      edge.width = edge.height = 0;
    }
    ctx.restore();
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
    const finish = FINISHES[backStyle] || FINISHES.gemini;

    // Keep the guest in row six even when a saved loadout has gaps.
    const slots = Array.from({ length: 6 }, (_, i) =>
      (i === 5 ? build.guest : build.moves?.[i]) || {});
    const [emblem, ...icons] = await Promise.all([
      loadImg(resolveElemIconUrl(vEl)),
      ...slots.map(s => loadImg(resolveIconUrl(moves[s.moveId]?.icon))),
    ]);

    drawFiligreeBackground(ctx, backStyle, finish, contour);

    // The shoulders, badges and nameplate project past this protected print area.
    const left = 116, right = BACK_W - left, width = right - left;
    const font = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    const ink = '#f8fafc', soft = '#cbd5e1', muted = '#a9b9cf';
    const number = n => n.toLocaleString('en-US');
    function panel(x, y, w, h, color, radius = 10) {
      roundRect(ctx, x, y, w, h, radius);
      ctx.fillStyle = color;
      ctx.fill();
    }
    // Keep all print in its column, including long names and custom credits.
    function text(value, x, y, maxWidth, size, weight, color, align = 'left') {
      let s = String(value ?? '').trim();
      if (!s) return;
      ctx.font = weight + ' ' + size + 'px ' + font;
      if (ctx.measureText(s).width > maxWidth) {
        const chars = Array.from(s);
        do { chars.pop(); s = chars.join('') + '…'; }
        while (chars.length && ctx.measureText(s).width > maxWidth);
      }
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(s, x, y);
    }

    // The seal and two short rails stay above the type, clear of the contour.
    const mid = BACK_W / 2;
    ctx.fillStyle = finish.foil;
    ctx.fillRect(left + 28, 86, width / 2 - 56, 2);
    ctx.fillRect(mid + 28, 86, width / 2 - 56, 2);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 ? 5 : 17;
      ctx.lineTo(mid + r * Math.cos(i * Math.PI / 4), 87 + r * Math.sin(i * Math.PI / 4));
    }
    ctx.closePath();
    ctx.fill();

    panel(left, 109, width, 75, '#0b1223e8', 14);
    if (emblem) ctx.drawImage(emblem, left + 9, 117, 58, 58);
    else text(elem.cn, left + 38, 146, 56, 34, 800, elem.foil, 'center');
    const titleX = left + 77;
    text(variant.cn || variant.en, titleX, 132, width - 88, 35, 850, ink);
    text([charCn || variant.chCN || variant.ch, elem.cn + '属性', variant.en].filter(Boolean).join(' · '),
      titleX, 166, width - 88, 19, 550, soft);

    const totals = summarizeTotals(build);
    const lv60 = globalScope.SGM_NATIVE_CARD?.computeFighterStats?.(variant, {
      targetTier: 3, level: 60, fullTree: true, marqueeLevel: 0, prestigeLevel: 0,
    });
    const baseAtk = Math.round(lv60?.atk || variant.dAtk || variant.atk || 0);
    const baseHp = Math.round(lv60?.hp || variant.dHp || variant.hp || 0);
    const statWidth = (width - 8) / 2;
    function core(x, label, base, pct) {
      panel(x, 193, statWidth, 78, '#111b2c');
      const equipped = Math.round(base * (1 + pct / 100));
      const gain = equipped - base;
      const xRight = x + statWidth - 12;
      const gainInk = gain > 0 ? '#86efac' : muted;
      text(label, x + 12, 211, 112, 18, 750, soft);
      text('+' + number(gain), xRight, 215, 105, 25, 850, gainInk, 'right');
      text(number(base), x + 12, 239, 110, 27, 850, ink);
      text('合计 ' + number(equipped), xRight, 242, 113, 17, 650, soft, 'right');
    }
    core(left, '基础 ATK', baseAtk, totals.atkPct);
    core(left + statWidth + 8, '基础 HP', baseHp, totals.hpPct);

    // Show the complete 13-stat overview, including explicitly unraised
    // stats. Core numbers above are absolute values; this table is percent.
    text('属性总览', left + 3, 287, 230, 19, 800, finish.foil);
    text('钻卡 Lv.60 满树 · 词条合计', right - 3, 287, 240, 17, 600, soft, 'right');
    const totalsById = new Map(totals.items.map(item => [item.id, item.raw]));
    let statIndex = 0;
    [5, 4, 4].forEach((columns, row) => {
      const cellW = width / columns;
      for (let col = 0; col < columns; col++) {
        const def = STAT_DEFS[statIndex++];
        const raw = totalsById.get(def.id) || 0;
        const x = left + col * cellW;
        const y = 301 + row * 28;
        panel(x + 1, y, cellW - 3, 25, '#101a2d', 6);
        text(def.short, x + 7, y + 13, 36, 16, 650, soft);
        const value = raw ? (def.neg ? '−' : '+') + raw + '%' : '0%';
        text(value, x + cellW - 8, y + 13, cellW - 50, 16, 800, raw ? def.color : muted, 'right');
      }
    });
    text('配装槽位', left + 3, 399, 230, 19, 800, finish.foil);
    text('5 招式 · 1 客串', right - 3, 399, 230, 17, 650, soft, 'right');

    const rowsTop = 414;
    const rowStep = (819 - rowsTop) / 6;
    slots.forEach((slot, i) => {
      const top = Math.round(rowsTop + rowStep * i);
      const bottom = Math.round(rowsTop + rowStep * (i + 1)) - 5;
      const cy = (top + bottom) / 2;
      const guest = i === 5;
      const move = moves[slot.moveId];
      const label = guest ? guestDisplayName(move, slot.moveId)
        : move?.cn || move?.en || '未选择招式';
      const border = guest ? (ELEM_META[guestElementKey(move, slot.moveId)] || elem).foil : finish.foil;
      const statLines = Array.from({ length: 3 }, (_, j) => slot.substats?.[j]);
      panel(left, top, width, bottom - top, guest ? finish.base : '#0e1729f7');
      if (guest) {
        ctx.strokeStyle = border + 'b3';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      const iconSize = Math.min(bottom - top - 10, 58);
      const ix = left + 8, iy = cy - iconSize / 2;
      if (icons[i]) ctx.drawImage(icons[i], ix, iy, iconSize, iconSize);
      else text(guest ? '客' : '0' + (i + 1), ix + iconSize / 2, cy, iconSize, 24, 700, muted, 'center');

      const tx = left + 76;
      const titleY = cy - 14;
      text(label, tx, titleY, width - (guest ? 207 : 187), 24, 750, move ? ink : muted);
      const tag = guest ? 'Guest Star' : (move?.type || '槽位') + ' · ' + (i + 1);
      text(tag, right - 12, titleY, guest ? 112 : 93, 18, 700, border, 'right');
      statLines.forEach((s, j) => {
        const d = s && STAT_BY_ID[s.stat];
        const x = tx + j * 134;
        if (!d) {
          text('—', x, cy + 14, 46, 20, 550, muted);
          return;
        }
        const value = (d.neg ? '−' : '+') + Math.round(s.pct || 0) + '%';
        text(d.short, x, cy + 14, 46, 20, 600, soft);
        text(value, x + 48, cy + 14, 81, 20, 750, d.color);
      });
    });

    // Credits and serial share the last baseline, independent of the optional note.
    if (build.easterEgg) text('致敬 · ' + build.easterEgg, mid, 833, width - 6, 17, 550, soft, 'center');
    const footY = build.easterEgg ? 862 : 848;
    text(build.watermark || 'SGM Build Optimizer', left + 3, footY, 258, 18, 600, ink);
    text(build.serial || 'NO. —', right - 3, footY, 210, 18, 700, finish.foil, 'right');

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

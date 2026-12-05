/* 斗士详情页风格的配装 PNG。 */
(function () {
  const CARD_W = 1277;
  const CARD_H = 1352;
  const PANEL_BOTTOM = 628;
  const SLOT_FRAME_SIZE = 172;
  const SLOT_ICON_SIZE = 112;
  const PORTRAIT_ZOOM = 1.09;
  const FONT = '"Noto Sans SC","Noto Sans CJK SC","PingFang SC","Microsoft YaHei",sans-serif';
  const CARD_BASE = 'data/art/card/';
  const PORTRAIT_BASE = 'data/art/portraits/';
  const ICON_BASE = 'data/icons/';
  const COLORS = {
    ink: '#eff2fa', soft: '#c1cddd', quiet: '#8fa2bb', accent: '#a9ed9a', gold: '#d6b47c',
    divider: 'rgba(127,159,198,0.20)', warning: '#ffc690',
  };
  const PORTRAIT_FALLBACK = {
    an: 'Annie', bb: 'BigBand', bd: 'BlackDahlia', be: 'Beowulf', ce: 'Cerebella',
    do: 'Double', el: 'Eliza', fi: 'Filia', fu: 'Fukua', ma: 'Marie',
    mf: 'MsFortune', pa: 'Parasoul', pe: 'Peacock', pw: 'Painwheel',
    rf: 'Robofortune', sq: 'Squigly', um: 'Umbrella', va: 'Valentine',
  };
  const PORTRAIT_MISSING = new Set(['ma/wCrimes', 'pw/rCord']);
  const FRAMES = {
    BB1: { key: 'BB1', w: 252, h: 205, open: [56, 32, 138, 136] },
    BB2: { key: 'BB2', w: 256, h: 256, open: [57, 57, 140, 138] },
    BB3: { key: 'BB3', w: 256, h: 251, open: [57, 57, 140, 138] },
  };
  const KIT_FILES = {
    BB1: 'BB1.png', BB2: 'BB2.png', BB3: 'BB3.png', SM: 'SM.png',
    Assist: 'Assist.png', Power: 'Power.png', Health: 'Health.png', portraitFrame: 'PortraitFrame.webp',
  };
  const imageCache = new Map();
  const iconBoundsCache = new WeakMap();
  const fmt = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });
  const percent = value => value == null ? '—' : `${fmt.format(value)}%`;

  function loadImage(src, timeout = 7000) {
    if (imageCache.has(src)) return imageCache.get(src);
    const promise = new Promise(resolve => {
      const image = new Image();
      const url = new URL(src, location.href);
      if (url.origin !== location.origin && /^https?:$/.test(url.protocol)) image.crossOrigin = 'anonymous';
      const timer = setTimeout(() => finish(null), timeout);
      function finish(result) {
        clearTimeout(timer);
        image.onload = image.onerror = null;
        resolve(result);
      }
      image.onload = () => finish(image);
      image.onerror = () => finish(null);
      image.src = url.href;
    });
    imageCache.set(src, promise);
    // A temporary network failure should not affect future exports.
    promise.then(image => { if (!image) imageCache.delete(src); });
    return promise;
  }

  async function loadPortrait(variant) {
    const own = PORTRAIT_MISSING.has(`${variant.ch}/${variant.id}`)
      ? null : await loadImage(`${PORTRAIT_BASE}${variant.ch}/${variant.id}.png`);
    if (own) return { image: own, emblem: false };
    const fallback = PORTRAIT_FALLBACK[variant.ch];
    return { image: fallback ? await loadImage(`data/art/official/${fallback}_MasteryIcon.png`) : null, emblem: true };
  }

  function text(ctx, value, x, y, size, color, {
    align = 'left', weight = 650, maxWidth, shadow = false,
  } = {}) {
    ctx.save();
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    if (shadow) {
      ctx.shadowColor = 'rgba(4,11,24,.85)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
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

  function tile(ctx, x, y, width, height, radius, fill, edge) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    if (edge) {
      ctx.strokeStyle = edge;
      ctx.stroke();
    }
    ctx.restore();
  }

  function iconBounds(icon) {
    if (iconBoundsCache.has(icon)) return iconBoundsCache.get(icon);

    const { naturalWidth: width, naturalHeight: height } = icon;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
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

  function drawMoveIcon(ctx, icon, cx, cy) {
    const bounds = icon && iconBounds(icon);
    if (!bounds) return;

    const { left, top, w, h } = bounds;
    const scale = SLOT_ICON_SIZE / Math.max(w, h);
    const width = w * scale, height = h * scale;
    ctx.drawImage(icon, left, top, w, h, cx - width / 2, cy - height / 2, width, height);
  }

  function drawBackground(ctx) {
    const base = ctx.createLinearGradient(0, 0, 0, CARD_H);
    base.addColorStop(0, '#172a43');
    base.addColorStop(.58, '#14243a');
    base.addColorStop(1, '#0c1829');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
  }

  function drawOuterFrame(ctx) {
    const g = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    g.addColorStop(0, '#8d6231');
    g.addColorStop(.23, '#e1c593');
    g.addColorStop(.56, '#9b703b');
    g.addColorStop(.79, '#e2c69a');
    g.addColorStop(1, '#7d542a');
    ctx.save();
    ctx.strokeStyle = g;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, CARD_W - 16, CARD_H - 16);
    ctx.strokeStyle = 'rgba(235,207,154,.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(15, 15, CARD_W - 30, CARD_H - 30);
    ctx.restore();
  }

  function drawPanel(ctx, { headline, rows }, kit) {
    const left = 42, right = CARD_W - left, center = CARD_W / 2;
    const top = 38, headerLine = 138, bottom = PANEL_BOTTOM, rowHeight = 70;
    const surface = ctx.createLinearGradient(0, top, 0, bottom);
    surface.addColorStop(0, '#182d47');
    surface.addColorStop(.20, '#13263e');
    surface.addColorStop(1, '#102138');
    tile(ctx, left, top, right - left, bottom - top, 12, surface, COLORS.divider);
    line(ctx, left + 18, headerLine, right - 18, headerLine, 'rgba(194,163,111,.47)');
    line(ctx, center, top + 20, center, bottom - 18, COLORS.divider);

    headline.forEach((stat, i) => {
      const x = i === 0 ? left : center;
      const end = (i === 0 ? center : right) - 27;
      const icon = i === 0 ? kit.Power : kit.Health;
      if (icon) ctx.drawImage(icon, x + 26, 59, 62, 62);
      text(ctx, stat.label, x + (icon ? 108 : 28), 90, 36, COLORS.ink);
      text(ctx, fmt.format(stat.value), end, 90, 46, COLORS.ink,
        { align: 'right', weight: 800, maxWidth: 280 });
    });

    rows.forEach((pair, i) => {
      const y = headerLine + i * rowHeight;
      if (i > 0) line(ctx, left + 18, y, right - 18, y, COLORS.divider);
      pair.forEach((stat, j) => {
        const x = j === 0 ? left : center;
        const end = (j === 0 ? center : right) - 27;
        const mid = y + rowHeight / 2;
        text(ctx, stat.label, x + 28, mid, 31, COLORS.soft);
        text(ctx, percent(stat.value), end, mid, 35, COLORS.ink, { align: 'right', weight: 750, maxWidth: 162 });
      });
    });
  }

  function drawPortrait(ctx, portrait, frame, cx, cy, radius, character) {
    const opening = radius * .92;
    const glow = ctx.createRadialGradient(cx, cy, 12, cx, cy, radius * 1.54);
    glow.addColorStop(0, 'rgba(150,107,204,.20)');
    glow.addColorStop(1, 'rgba(150,107,204,0)');
    ctx.save();
    ctx.fillStyle = glow;
    ctx.fillRect(cx - radius * 1.54, cy - radius * 1.54, radius * 3.08, radius * 3.08);
    ctx.shadowColor = 'rgba(4,8,20,.62)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 7;
    if (frame) {
      const size = radius * 2.3;
      ctx.drawImage(frame, cx - size / 2, cy - size / 2, size, size);
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ba9ad9';
      ctx.stroke();
    }
    ctx.restore();

    if (!portrait.image) {
      text(ctx, '暂无头像', cx, cy, 28, COLORS.soft, { align: 'center' });
      return;
    }
    if (portrait.emblem) {
      const size = opening * 1.23 * PORTRAIT_ZOOM;
      ctx.drawImage(portrait.image, cx - size / 2, cy - size / 2, size, size);
      return;
    }

    // The top opening lets hair and hats break the rim. The round lower clip keeps the petals readable.
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, opening, 0, Math.PI * 2);
    const top = Math.max(PANEL_BOTTOM + 2, cy - radius * 1.36);
    ctx.rect(cx - opening * .98, top, opening * 1.96, cy - radius * .23 - top);
    ctx.clip();
    ctx.shadowColor = 'rgba(5,9,22,.62)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    const tallHat = character === 'bd';
    const width = opening * (tallHat ? 2.28 : 2.65) * PORTRAIT_ZOOM;
    const height = portrait.image.height * width / portrait.image.width;
    const anchor = tallHat ? .60 : .65;
    ctx.drawImage(portrait.image, cx - width / 2, cy + 7 - height * anchor, width, height);
    ctx.restore();
  }

  function drawProfile(ctx, variant) {
    const left = 514;
    text(ctx, variant.chCN, left, 735, 44, COLORS.soft, { maxWidth: 670 });
    const purple = ctx.createLinearGradient(0, 770, 0, 838);
    purple.addColorStop(0, '#f3ddfa');
    purple.addColorStop(1, '#ba87de');
    text(ctx, variant.cn, left - 2, 801, 64, purple, { weight: 800, maxWidth: 670, shadow: true });

    tile(ctx, left, 863, 224, 49, 8, '#14243a', 'rgba(221,186,127,.45)');
    text(ctx, '等级', left + 16, 887, 25, COLORS.gold);
    text(ctx, '60 / 60', left + 207, 887, 28, COLORS.ink, { align: 'right', weight: 750 });
    const progress = ctx.createLinearGradient(left + 244, 0, 1125, 0);
    progress.addColorStop(0, '#8d78db');
    progress.addColorStop(1, '#9abed7');
    tile(ctx, left + 244, 882, 367, 10, 5, progress);
  }

  function drawSlotBackdrop(ctx, x, y, w, h, round, guest) {
    ctx.save();
    ctx.beginPath();
    if (round) ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else ctx.roundRect(x, y, w, h, 4);
    ctx.clip();
    const glow = ctx.createRadialGradient(x + w / 2, y + h * .44, 0, x + w / 2, y + h / 2, w * .65);
    glow.addColorStop(0, guest ? '#426b45' : '#73592a');
    glow.addColorStop(1, guest ? '#142b21' : '#251b15');
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  function drawMoveName(ctx, name, center) {
    const lines = [''];
    ctx.save();
    ctx.font = `650 24px ${FONT}`;
    for (const char of name) {
      const i = lines.length - 1;
      if (ctx.measureText(lines[i] + char).width <= 175) {
        lines[i] += char;
      } else if (i === 0) {
        lines.push(char);
      } else {
        while (lines[i].length && ctx.measureText(lines[i] + '…').width > 175) lines[i] = lines[i].slice(0, -1);
        lines[i] += '…';
        break;
      }
    }
    ctx.restore();
    lines.forEach((label, i) => {
      text(ctx, label, center, (lines.length === 1 ? 1040 : 1030) + i * 22, 24, COLORS.ink, { align: 'center' });
    });
  }

  function drawAllocation(ctx, move, rows, center, index) {
    const left = center - 92, right = center + 92;
    const empty = index === 0 ? '未选嘉宾' : `技能 ${index} · 空槽`;
    tile(ctx, left, 1012, right - left, 129, 8, '#15263c', COLORS.divider);
    drawMoveName(ctx, move?.cn || move?.en || empty, center);
    line(ctx, left + 7, 1064, right - 7, 1064, COLORS.divider);
    if (!rows.length) {
      text(ctx, '未分配', center, 1100, 22, COLORS.quiet, { align: 'center' });
      return;
    }
    rows.forEach(({ label, value, points }, i) => {
      const y = 1078 + i * 23;
      text(ctx, label, left + 7, y, 21, COLORS.soft, { maxWidth: 76 });
      text(ctx, percent(value), center + 36, y, 21, COLORS.accent, { align: 'right', maxWidth: 42 });
      text(ctx, `${fmt.format(points)} 点`, right - 7, y, 20, COLORS.quiet, { align: 'right', maxWidth: 46 });
    });
  }

  function drawSlot(ctx, kit, move, center, guest) {
    const centerY = 1240;
    if (!move) {
      tile(ctx, center - 56, centerY - 54, 112, 108, 12, 'rgba(54,76,108,.10)', COLORS.divider);
      text(ctx, '—', center, centerY, 35, COLORS.quiet, { align: 'center' });
      return;
    }

    const special = move.type === 'SM';
    const def = FRAMES[move.type] || FRAMES.BB1;
    const frame = kit[guest ? 'Assist' : special ? 'SM' : def.key];
    const width = guest ? SLOT_FRAME_SIZE * 223 / 238 : SLOT_FRAME_SIZE;
    const height = guest || special ? SLOT_FRAME_SIZE : width * def.h / def.w;
    const x = center - width / 2, y = centerY - height / 2;

    if (guest) {
      drawSlotBackdrop(ctx, x + width * .17, centerY - height * .30, width * .66, height * .60, true, true);
    } else if (special) {
      drawSlotBackdrop(ctx, center - width * .33, centerY - width * .33, width * .66, width * .66, true, false);
    } else {
      const [ox, oy, ow, oh] = def.open;
      drawSlotBackdrop(ctx, x + ox / def.w * width, y + oy / def.h * height, ow / def.w * width, oh / def.h * height, false, false);
    }

    if (frame) ctx.drawImage(frame, x, y, width, height);
    else tile(ctx, x, y, width, height, 8, 'rgba(14,25,43,.20)', COLORS.gold);
    drawMoveIcon(ctx, move.icon, center, centerY);
  }

  function drawSkills(ctx, kit, moves, loadout, allocation) {
    const edge = ctx.createLinearGradient(42, 0, 1235, 0);
    edge.addColorStop(0, 'rgba(213,171,110,.12)');
    edge.addColorStop(.5, '#cfad74');
    edge.addColorStop(1, 'rgba(213,171,110,.12)');
    line(ctx, 42, 989, 1235, 989, edge, 2);

    const center = CARD_W / 2;
    const warning = loadout.points > loadout.equipmentLimit || loadout.bb3 > loadout.bb3Limit;
    tile(ctx, center - 228, 969, 456, 40, 8, '#17283e', 'rgba(227,194,141,.5)');
    text(ctx, `装备 ${loadout.points} / ${loadout.equipmentLimit}   ·   BB3 ${loadout.bb3} / ${loadout.bb3Limit}`,
      center, 989, 24, warning ? COLORS.warning : COLORS.gold, { align: 'center' });
    if (loadout.filled) {
      text(ctx, `含推荐 ${loadout.filled} 招`, 1218, 989, 21, COLORS.soft, { align: 'right' });
    }

    moves.forEach((move, i) => {
      const x = 137 + i * 200.6;
      drawAllocation(ctx, move, allocation[i], x, i);
      drawSlot(ctx, kit, move, x, i === 0);
    });
  }

  async function renderBuildCard({ variant, panel, allocation, loadout, movesById }) {
    const kitPromise = Promise.all(Object.entries(KIT_FILES).map(async ([key, file]) => [key, await loadImage(CARD_BASE + file)]));
    const movePromises = [loadout.guest, ...loadout.slots].map(async id => {
      if (!id) return null;
      const meta = movesById[id];
      const icon = /^[a-z0-9_.-]+\.png$/i.test(meta.icon || '') ? await loadImage(ICON_BASE + meta.icon) : null;
      return { ...meta, icon };
    });
    const [kitEntries, portrait, moves] = await Promise.all([kitPromise, loadPortrait(variant), Promise.all(movePromises)]);
    const kit = Object.fromEntries(kitEntries);
    await document.fonts?.ready;

    const canvas = document.createElement('canvas');
    const scale = 2;
    canvas.width = CARD_W * scale;
    canvas.height = CARD_H * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    drawBackground(ctx);
    drawPanel(ctx, panel, kit);
    drawPortrait(ctx, portrait, kit.portraitFrame, 265, 814, 137, variant.ch);
    drawProfile(ctx, variant);
    drawSkills(ctx, kit, moves, loadout, allocation);
    drawOuterFrame(ctx);
    return canvas;
  }

  window.renderBuildCard = renderBuildCard;
})();

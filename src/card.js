/* 斗士详情页风格导出卡 —— 使用 data/art 下的官方素材渲染。 */
(function () {
  const CARD_W = 1277;
  const CARD_H = 1256;
  const FONT = '"Noto Sans SC","Noto Sans CJK SC","PingFang SC","Microsoft YaHei",sans-serif';
  const CARD_BASE = 'data/art/card/';
  const PORTRAIT_BASE = 'data/art/portraits/';
  const PORTRAIT_FRAME = CARD_BASE + 'PortraitFrame.webp';
  const PORTRAIT_FALLBACK = {
    an: 'Annie', bb: 'BigBand', bd: 'BlackDahlia', be: 'Beowulf', ce: 'Cerebella',
    do: 'Double', el: 'Eliza', fi: 'Filia', fu: 'Fukua', ma: 'Marie',
    mf: 'MsFortune', pa: 'Parasoul', pe: 'Peacock', pw: 'Painwheel',
    rf: 'Robofortune', sq: 'Squigly', um: 'Umbrella', va: 'Valentine',
  };

  const PORTRAIT_MISSING = new Set(['ma/wCrimes', 'pw/rCord']);

  async function loadPortrait(variant) {
    const own = PORTRAIT_MISSING.has(`${variant.ch}/${variant.id}`)
      ? null
      : await loadImage(`${PORTRAIT_BASE}${variant.ch}/${variant.id}.png`, 7000);
    if (own) return own;
    const fallback = PORTRAIT_FALLBACK[variant.ch];
    return fallback ? loadImage(`data/art/official/${fallback}_MasteryIcon.png`, 10000) : null;
  }
  const ICON_BASE = 'data/icons/';
  const V2_BASE = 'data/art/card-v2/';
  const V2_MOVE_ART = {
    bd_last_call: 'moves/last_call.png',
    bd_stage_hazard: 'moves/stage_hazard.png',
    bd_death_pendulum: 'moves/death_pendulum.png',
    bd_girls_night: 'moves/girls_night.png',
    bd_door_mat: 'moves/door_mat.png',
  };

  const FRAMES = {
    BB1: { src: 'BB1.png', w: 252, h: 205, open: [56, 32, 138, 136] },
    BB2: { src: 'BB2.png', w: 256, h: 256, open: [57, 57, 140, 138] },
    BB3: { src: 'BB3.png', w: 256, h: 251, open: [57, 57, 140, 138] },
  };

  const imageCache = new Map();
  let kitPromise = null;
  let kit = null;

  function loadImage(src, timeout = 20000) {
    if (imageCache.has(src)) return imageCache.get(src);
    const promise = new Promise(resolve => {
      const img = new Image();
      const timer = setTimeout(() => resolve(null), timeout);
      img.onload = () => { clearTimeout(timer); resolve(img); };
      img.onerror = () => { clearTimeout(timer); resolve(null); };
      img.src = src;
    });
    imageCache.set(src, promise);
    return promise;
  }

  function loadKit() {
    if (kitPromise) return kitPromise;
    const names = ['BB1', 'BB2', 'BB3', 'SM', 'Assist', 'Star', 'Ring', 'Power', 'Health', 'Info', 'Gear', 'cost', 'heart'];
    kitPromise = Promise.all(names.map(name => loadImage(CARD_BASE + name + '.png')))
      .then(images => {
        kit = {};
        names.forEach((name, i) => { kit[name] = images[i]; });
        return kit;
      });
    return kitPromise;
  }

  async function loadV4Base() {
    return (await loadImage(V2_BASE + 'base_clean.webp?v=1', 15000))
      || loadImage(V2_BASE + 'base_clean.png?v=1', 20000);
  }

  let frameOverlayPromise;
  function loadFrameOverlay() {
    if (!frameOverlayPromise) {
      frameOverlayPromise = loadImage(V2_BASE + 'frame_overlay.webp?v=1', 15000);
    }
    return frameOverlayPromise;
  }

  function linePct(stat, points, guest) {
    if (guest) return 2 * (points + 1);
    const startsAtSix = stat === 0 || stat === 9 || stat === 11;
    return 3 * (points + 1) + (startsAtSix ? 3 : 0);
  }

  function fmt(n) {
    return Math.round(n).toLocaleString('en-US');
  }

  function fmtK(n) {
    n = Math.round(n);
    if (n >= 10000) {
      const k = n / 1000;
      return (k >= 100 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, '')) + 'k';
    }
    return fmt(n);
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

  function drawImageCover(ctx, img, x, y, w, h) {
    if (!img) return;
    const s = Math.max(w / img.width, h / img.height);
    const sw = w / s;
    const sh = h / s;
    const sx = (img.width - sw) / 2;
    const sy = (img.height - sh) / 2;
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  function text(ctx, value, x, y, size, color, align = 'left', weight = 900, stroke = 0, strokeColor = '#0a1424') {
    ctx.save();
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    if (stroke) {
      ctx.lineWidth = stroke;
      ctx.strokeStyle = strokeColor;
      ctx.strokeText(value, x, y);
    }
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
    ctx.restore();
  }

  function valueText(ctx, value, x, y, size, color) {
    text(ctx, value, x, y, size, color, 'right', 900, 3.2, '#0a1424');
  }

  function statColor(stat) {
    return [10, 12, 9, 11].includes(stat) ? '#e9f1fb' : '#8ff03c';
  }

  function statText(stat, value) {
    if (stat === 5) return `-${Math.round(value)}%`;
    return `+${Math.round(value)}%`;
  }

  function drawBackground(ctx) {
    const bg = ctx.createLinearGradient(0, 0, 0, CARD_H);
    bg.addColorStop(0, '#172a44');
    bg.addColorStop(0.3, '#12233c');
    bg.addColorStop(0.62, '#0f1e33');
    bg.addColorStop(1, '#0c192b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    const glow = ctx.createRadialGradient(CARD_W / 2, -120, 0, CARD_W / 2, -120, 900);
    glow.addColorStop(0, 'rgba(58,96,144,0.32)');
    glow.addColorStop(1, 'rgba(58,96,144,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    const sheen = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    sheen.addColorStop(0, 'rgba(255,255,255,0.045)');
    sheen.addColorStop(0.26, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.74, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(110,170,240,0.05)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
  }

  function drawOuterFrame(ctx) {
    const g = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    g.addColorStop(0, '#5e3c0f');
    g.addColorStop(0.12, '#f3dda2');
    g.addColorStop(0.28, '#bd8c36');
    g.addColorStop(0.44, '#7f5215');
    g.addColorStop(0.55, '#f6e7b6');
    g.addColorStop(0.68, '#c99a44');
    g.addColorStop(0.82, '#8a5c1a');
    g.addColorStop(0.94, '#efd89a');
    g.addColorStop(1, '#6f4611');
    ctx.save();
    ctx.strokeStyle = g;
    ctx.lineWidth = 7;
    ctx.strokeRect(4, 4, CARD_W - 8, CARD_H - 8);
    ctx.strokeStyle = 'rgba(255,236,180,0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(13, 13, CARD_W - 26, CARD_H - 26);
    ctx.lineWidth = 6;
    ctx.strokeStyle = g;
    const corners = [
      [[24, 68], [24, 24], [68, 24]],
      [[CARD_W - 68, 24], [CARD_W - 24, 24], [CARD_W - 24, 68]],
      [[CARD_W - 24, CARD_H - 68], [CARD_W - 24, CARD_H - 24], [CARD_W - 68, CARD_H - 24]],
      [[68, CARD_H - 24], [24, CARD_H - 24], [24, CARD_H - 68]],
    ];
    for (const points of corners) {
      ctx.beginPath();
      ctx.moveTo(points[0][0], points[0][1]);
      ctx.lineTo(points[1][0], points[1][1]);
      ctx.lineTo(points[2][0], points[2][1]);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHeader(ctx, x, y, w, icon, label, base, bonus) {
    ctx.save();
    const plate = ctx.createLinearGradient(0, y, 0, y + 96);
    plate.addColorStop(0, 'rgba(44,71,107,0.5)');
    plate.addColorStop(0.62, 'rgba(20,36,60,0.12)');
    plate.addColorStop(1, 'rgba(10,20,36,0)');
    ctx.fillStyle = plate;
    ctx.fillRect(x, y, w, 96);
    ctx.strokeStyle = 'rgba(5,11,21,0.7)';
    ctx.beginPath();
    ctx.moveTo(x, y + 96);
    ctx.lineTo(x + w, y + 96);
    ctx.stroke();
    if (icon) ctx.drawImage(icon, x + 50, y + 12, 68, 68);
    ctx.restore();
    text(ctx, label, x + 148, y + 50, 42, '#eef4fb', 'left', 900, 3, '#0a1424');

    const right = x + w - 21;
    if (bonus != null && bonus > 0) {
      const bonusStr = '+ ' + fmt(bonus);
      ctx.save();
      ctx.font = `900 42px ${FONT}`;
      const bonusWidth = ctx.measureText(bonusStr).width;
      ctx.restore();
      valueText(ctx, bonusStr, right, y + 48, 42, '#8ff03c');
      valueText(ctx, fmtK(base), right - bonusWidth - 8, y + 48, 42, '#f2f7fd');
    } else {
      valueText(ctx, fmtK(base), right, y + 48, 42, '#f2f7fd');
    }
  }

  function drawRows(ctx, totals) {
    const rows = [
      [1, 10], [7, 12], [4, 9], [5, 8], [13, 6], [3, 11],
    ];
    const names = {
      1: '穿透', 10: '防御', 7: '准度', 12: '抗性', 4: '元素增效值', 9: '生命%',
      5: '特别招式冷却时间', 8: '其他功能', 13: '格挡效率', 6: '充条率',
      3: '暴击率', 11: '暴击抗性', 2: '暴击伤害',
    };
    const colors = { 10: '#e9f1fb', 12: '#e9f1fb', 9: '#e9f1fb', 11: '#e9f1fb', 13: '#e9f1fb' };
    let y = 150;
    rows.forEach((pair, i) => {
      const h = 63;
      pair.forEach((stat, side) => {
        if (stat == null) return;
        const x = side === 0 ? 45 : 649;
        ctx.save();
        const g = ctx.createLinearGradient(0, y, 0, y + h);
        if (i % 2 === 0) {
          g.addColorStop(0, '#263c5a');
          g.addColorStop(0.54, '#1f3350');
          g.addColorStop(1, '#192b45');
        } else {
          g.addColorStop(0, '#20344f');
          g.addColorStop(0.54, '#1a2c46');
          g.addColorStop(1, '#16263d');
        }
        roundRect(ctx, x, y, 586, h, 3);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(4,10,19,0.6)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
        const long = names[stat].length > 5;
        text(ctx, names[stat], x + 40, y + h / 2, long ? 27 : 31, '#e6edf5', 'left', 900, 1.6, '#0a1424');
        const value = stat === 13 ? 0 : (totals[stat] || 0);
        valueText(ctx, statText(stat, value), x + 574, y + h / 2, 36, colors[stat] || '#8ff03c');
      });
      y += 67;
    });

    const h = 92;
    ctx.save();
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#20344f');
    g.addColorStop(0.54, '#1a2c46');
    g.addColorStop(1, '#16263d');
    roundRect(ctx, 45, y, 1190, h, 3);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(4,10,19,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    text(ctx, '暴击伤害', 85, y + 32, 31, '#e6edf5', 'left', 900, 1.6, '#0a1424');
    valueText(ctx, statText(2, totals[2] || 0), 1215, y + 32, 36, '#8ff03c');
  }

function drawBand(ctx) {
    const y = 646;
    const h = 352;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(22,40,66,0)');
    g.addColorStop(0.32, 'rgba(23,42,70,0.45)');
    g.addColorStop(1, 'rgba(18,35,59,0.65)');
    ctx.fillStyle = g;
    ctx.fillRect(11, y, 1255, h);

    const glow = ctx.createRadialGradient(837, y + 155, 0, 837, y + 155, 430);
    glow.addColorStop(0, 'rgba(55,95,142,0.24)');
    glow.addColorStop(1, 'rgba(55,95,142,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(430, y, 820, h);

    const line = ctx.createLinearGradient(430, 0, 1250, 0);
    line.addColorStop(0, 'rgba(220,180,100,0)');
    line.addColorStop(0.5, 'rgba(220,180,100,0.35)');
    line.addColorStop(1, 'rgba(220,180,100,0)');
    ctx.fillStyle = line;
    ctx.fillRect(430, y, 820, 1);
  }

  function drawPortrait(ctx, portrait) {
    const cx = 248;
    if (portrait) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(11, 600, 1255, 398);
      ctx.clip();
      ctx.globalAlpha = 0.16;
      ctx.filter = 'blur(16px)';
      ctx.drawImage(portrait, -60, 600, 460, 560);
      ctx.restore();
    }
    const glow = ctx.createRadialGradient(cx, 820, 20, cx, 820, 220);
    glow.addColorStop(0, 'rgba(150,80,210,0.34)');
    glow.addColorStop(0.4, 'rgba(110,60,170,0.16)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(20, 600, 460, 460);

    const ring = kit && kit.Ring;
    if (ring) ctx.drawImage(ring, 58, 640, 370, 370);

    if (portrait) {
      const pw = 280, ph = 416;
      const off = document.createElement('canvas');
      off.width = pw; off.height = ph;
      const octx = off.getContext('2d');
      octx.drawImage(portrait, 0, 40, 175, 260, 0, 0, pw, ph);
      const fade = octx.createLinearGradient(0, 352, 0, ph);
      fade.addColorStop(0, 'rgba(0,0,0,0)');
      fade.addColorStop(1, 'rgba(0,0,0,1)');
      octx.globalCompositeOperation = 'destination-out';
      octx.fillStyle = fade;
      octx.fillRect(0, 352, pw, 64);
      ctx.drawImage(off, 108, 646);
    } else {
      ctx.save();
      ctx.fillStyle = 'rgba(20,30,50,0.8)';
      ctx.beginPath();
      ctx.arc(cx, 820, 150, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      text(ctx, '暂无头像', cx, 820, 34, '#8fa6c4', 'center', 700);
    }
  }

  function drawName(ctx, variant) {
    text(ctx, variant.chCN || '', 837, 724, 58, '#ffffff', 'center', 900, 4, '#081120');

    const info = kit && kit.Info;
    if (info) ctx.drawImage(info, 1018, 712, 42, 42);

    // 变体名：紫色描边 + 渐变填充
    const y = 800;
    ctx.save();
    ctx.font = `900 72px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#b45ac8';
    ctx.strokeText(variant.cn || '', 837, y);
    const g = ctx.createLinearGradient(0, y - 45, 0, y + 45);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.36, '#fff4ff');
    g.addColorStop(0.64, '#f3d4ff');
    g.addColorStop(1, '#d79aef');
    ctx.fillStyle = g;
    ctx.fillText(variant.cn || '', 837, y);
    ctx.restore();

    // 复制图标
    ctx.save();
    ctx.strokeStyle = '#f6b6f2';
    ctx.lineWidth = 4;
    roundRect(ctx, 1042, 795, 27, 25, 3);
    ctx.stroke();
    roundRect(ctx, 1053, 786, 27, 25, 3);
    ctx.fillStyle = 'rgba(30,20,45,0.55)';
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawLevel(ctx, level, cap) {
    const x = 620, y = 839, w = 362, h = 48;
    ctx.save();
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#f3dfa4');
    g.addColorStop(0.3, '#c1903a');
    g.addColorStop(0.56, '#855715');
    g.addColorStop(0.8, '#dfba70');
    g.addColorStop(1, '#a06f24');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x + 13, y);
    ctx.lineTo(x + w - 13, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    ctx.fill();

    const inner = ctx.createLinearGradient(0, y + 3, 0, y + h);
    inner.addColorStop(0, '#1b2431');
    inner.addColorStop(0.52, '#0c1119');
    inner.addColorStop(1, '#070b11');
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.moveTo(x + 11, y + 3);
    ctx.lineTo(x + w - 11, y + 3);
    ctx.lineTo(x + w - 3, y + h - 3);
    ctx.lineTo(x + 3, y + h - 3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    text(ctx, '等级', x + 34, y + 24, 27, '#c9d3df', 'left', 900, 1.8, '#0a1424');
    valueText(ctx, `${level} / ${cap}`, x + w - 36, y + 24, 36, '#ffffff');
  }

  function drawXp(ctx) {
    const x = 480, y = 889, w = 680, h = 26;
    ctx.save();
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#caa76a');
    g.addColorStop(0.45, '#7b5318');
    g.addColorStop(0.72, '#553609');
    g.addColorStop(1, '#b98d44');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x + 7, y);
    ctx.lineTo(x + w - 7, y);
    ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x + w - 7, y + h);
    ctx.lineTo(x + 7, y + h);
    ctx.lineTo(x, y + h / 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#07101d';
    ctx.beginPath();
    ctx.moveTo(x + 6, y + 3);
    ctx.lineTo(x + w - 6, y + 3);
    ctx.lineTo(x + w - 3, y + h / 2);
    ctx.lineTo(x + w - 6, y + h - 3);
    ctx.lineTo(x + 6, y + h - 3);
    ctx.lineTo(x + 3, y + h / 2);
    ctx.closePath();
    ctx.fill();

    const fill = ctx.createLinearGradient(0, y + 3, 0, y + h - 3);
    fill.addColorStop(0, '#0d2a5c');
    fill.addColorStop(0.35, '#1d55b4');
    fill.addColorStop(0.68, '#2f7ae4');
    fill.addColorStop(1, '#1c4f9c');
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x + 6, y + 3);
    ctx.lineTo(x + w - 6, y + 3);
    ctx.lineTo(x + w - 3, y + h / 2);
    ctx.lineTo(x + w - 6, y + h - 3);
    ctx.lineTo(x + 6, y + h - 3);
    ctx.lineTo(x + 3, y + h / 2);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = fill;
    ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
    ctx.restore();

    const bright = ctx.createLinearGradient(x, 0, x + w, 0);
    bright.addColorStop(0, '#2a6fd6');
    bright.addColorStop(0.55, '#8fe6ff');
    bright.addColorStop(1, '#2f95e8');
    ctx.fillStyle = bright;
    ctx.fillRect(x + 4, y + h / 2 - 1, w - 8, 3);
    ctx.restore();
  }

  function drawCoin(ctx, used, cap, x = 530, y = 928) {
    const w = 214, h = 48;
    ctx.save();
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#f6e3ab');
    g.addColorStop(0.32, '#c4923a');
    g.addColorStop(0.58, '#7a4e12');
    g.addColorStop(0.8, '#e3bf74');
    g.addColorStop(1, '#96641c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x + 16, y);
    ctx.lineTo(x + w - 16, y);
    ctx.lineTo(x + w, y + h / 2);
    ctx.lineTo(x + w - 16, y + h);
    ctx.lineTo(x + 16, y + h);
    ctx.lineTo(x, y + h / 2);
    ctx.closePath();
    ctx.fill();

    const inner = ctx.createLinearGradient(0, y + 3, 0, y + h);
    inner.addColorStop(0, '#33465c');
    inner.addColorStop(0.55, '#1a2a3e');
    inner.addColorStop(1, '#111d2d');
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.moveTo(x + 15, y + 3);
    ctx.lineTo(x + w - 15, y + 3);
    ctx.lineTo(x + w - 3, y + h / 2);
    ctx.lineTo(x + w - 15, y + h - 3);
    ctx.lineTo(x + 15, y + h - 3);
    ctx.lineTo(x + 3, y + h / 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    const gear = kit && kit.Gear;
    if (gear) ctx.drawImage(gear, x + 10, y + 4, 40, 40);
    text(ctx, `${used} / ${cap}`, x + 58, y + 24, 25, '#ffffff', 'left', 900, 2.4, '#0a1424');
  }

  function drawPowerLine(ctx) {
    const x = 748, y = 973, w = 430;
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, 'rgba(150,200,240,0.15)');
    g.addColorStop(0.4, 'rgba(170,215,255,0.75)');
    g.addColorStop(1, 'rgba(225,245,255,0.95)');
    ctx.save();
    ctx.strokeStyle = 'rgba(80,160,255,0.28)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.stroke();
    ctx.strokeStyle = g;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(225,248,255,0.9)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.stroke();
    ctx.translate(x - 2, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#b9e6ff';
    ctx.fillRect(-5, -5, 10, 10);
    ctx.restore();
  }

  function drawArtBox(ctx, x, y, w, h, icon, guest, round) {
    const g = guest
      ? ctx.createRadialGradient(x + w / 2, y + h * 0.38, 6, x + w / 2, y + h / 2, w * 0.7)
      : ctx.createRadialGradient(x + w / 2, y + h * 0.42, 6, x + w / 2, y + h / 2, w * 0.75);
    if (guest) {
      g.addColorStop(0, '#356b2e');
      g.addColorStop(0.45, '#204a1e');
      g.addColorStop(0.8, '#102a10');
      g.addColorStop(1, '#081a08');
    } else {
      g.addColorStop(0, '#7a5626');
      g.addColorStop(0.42, '#5b3d17');
      g.addColorStop(0.78, '#2e1d09');
      g.addColorStop(1, '#1a1005');
    }
    ctx.save();
    ctx.fillStyle = g;
    if (guest || round) {
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      roundRect(ctx, x, y, w, h, 5);
      ctx.fill();
    }
    ctx.restore();
    if (icon) {
      const size = Math.min(w, h) * (guest ? 0.72 : 0.9);
      ctx.drawImage(icon, x + (w - size) / 2, y + (h - size) / 2, size, size);
    }
  }

  function drawCost(ctx, x, y, pts) {
    const badge = kit && kit.cost;
    if (badge) ctx.drawImage(badge, x, y, 58, 58);
    text(ctx, String(pts), x + 29, y + 30, 30, '#ffffff', 'center', 900, 3.2, '#0c2b06');
  }

  function drawHeart(ctx, cx, bottom) {
    const img = kit && kit.heart;
    const w = 64, h = 56;
    const x = cx - w / 2;
    const y = bottom - h;
    if (img) ctx.drawImage(img, x, y, w, h);
    text(ctx, '15', cx, y + 30, 24, '#ffffff', 'center', 900, 2.6, '#4a0505');
  }

  function drawGuestStars(ctx, cx, bottom) {
    const star = kit && kit.Star;
    if (!star) return;
    const size = 30;
    const total = size * 3 + 4;
    for (let i = 0; i < 3; i++) {
      ctx.drawImage(star, cx - total / 2 + i * (size + 2), bottom - size, size, size);
    }
  }

  function drawSlot(ctx, cx, bottom, move, isGuest, width, showBadges = true) {
    const W = width || (isGuest ? 210 : (move?.type === 'SM' ? 200 : 210));
    let frame = null;
    let H;
    if (isGuest) {
      frame = kit && kit.Assist;
      H = W * 238 / 223;
    } else if (move?.type === 'SM') {
      frame = kit && kit.SM;
      H = W;
    } else {
      const def = FRAMES[move?.type] || FRAMES.BB1;
      frame = kit && kit[def.src.replace('.png', '')];
      H = W * def.h / def.w;
    }
    const x = cx - W / 2;
    const y = bottom - H;

    if (!move) {
      if (frame) {
        ctx.drawImage(frame, x, y, W, H);
      } else {
        ctx.save();
        ctx.strokeStyle = 'rgba(220,180,100,0.5)';
        ctx.lineWidth = 3;
        roundRect(ctx, x, y, W, H, 8);
        ctx.stroke();
        ctx.restore();
      }
      text(ctx, '+', cx, y + H / 2, 46, 'rgba(228,208,160,0.48)', 'center', 700);
      return;
    }

    if (isGuest) {
      drawArtBox(ctx, x + W * 0.17, y + H * 0.15, W * 0.66, H * 0.6, move?.icon, true);
    } else if (move?.type === 'SM') {
      const r = W * 0.33;
      const cx0 = cx, cy0 = y + H / 2;
      if (move?.cardArt) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx0, cy0, r, 0, Math.PI * 2);
        ctx.clip();
        drawImageCover(ctx, move.cardArt, cx0 - r, cy0 - r, r * 2, r * 2);
        ctx.restore();
      } else {
        drawArtBox(ctx, cx0 - r, cy0 - r, r * 2, r * 2, move?.icon, false, true);
      }
    } else {
      const def = FRAMES[move?.type] || FRAMES.BB1;
      const [ox, oy, ow, oh] = def.open;
      const ax = x + ox / def.w * W;
      const ay = y + oy / def.h * H;
      const aw = ow / def.w * W;
      const ah = oh / def.h * H;
      if (move?.cardArt) {
        ctx.save();
        roundRect(ctx, ax, ay, aw, ah, 2);
        ctx.clip();
        drawImageCover(ctx, move.cardArt, ax, ay, aw, ah);
        ctx.restore();
      } else {
        drawArtBox(ctx, ax, ay, aw, ah, move?.icon, false);
      }
    }

    if (frame) {
      ctx.drawImage(frame, x, y, W, H);
    } else {
      ctx.save();
      ctx.strokeStyle = 'rgba(220,180,100,0.6)';
      ctx.lineWidth = 3;
      roundRect(ctx, x, y, W, H, 8);
      ctx.stroke();
      ctx.restore();
    }

    if (showBadges) {
      if (isGuest) {
        drawCost(ctx, x - 8, y - 10, 1);
        drawGuestStars(ctx, cx, bottom - 2);
      } else {
        drawCost(ctx, x - 8, y - 10, move?.pts ?? 0);
        drawHeart(ctx, cx, bottom - 2);
      }
    }

  }

  function drawSlots(ctx, moves) {
    const centers = [365, 560, 750, 942, 1140];
    drawSlot(ctx, 143, 1245, moves.guest, true);
    for (let i = 0; i < 5; i++) {
      drawSlot(ctx, centers[i], 1245, moves.slots[i], false);
    }
  }

  function totalsFromPlan(r) {
    const totals = Array(13).fill(0);
    const add = (arr, guest) => {
      if (!arr) return;
      for (const [stat, pts] of arr) {
        if (stat == null || pts == null) continue;
        totals[stat] += linePct(stat, pts, guest);
      }
    };
    (r.plan || []).forEach(arr => add(arr, false));
    if (r.guest) add(r.guest.arr, true);
    return totals;
  }

  /* ---- v4：斗士详情页模板底板 + 动态属性/卡槽 ---- */

  const V4_ROWS = [
    ['穿透', 1, 'green'], ['防御', 10, 'white'],
    ['准度', 7, 'green'], ['抗性', 12, 'white'],
    ['元素增益值', 4, 'green'], ['元素减益值', null, 'gray'],
    ['换人冷却时间', null, 'gray'], ['特别招式冷却时间', 5, 'green'],
    ['格挡效率+', null, 'gray'], ['充条率', 6, 'green'],
    ['暴击率', 3, 'green'], ['暴击抗性', 11, 'white'],
    ['暴击伤害', 2, 'green'],
  ];

  function v4StatValue(stat, totals) {
    if (stat == null) return '—';
    const value = Math.round(totals[stat] || 0);
    if (value === 0) return '0%';
    if (stat === 5) return `-${value}%`;
    return `+${value}%`;
  }

  function v4StatColor(kind, stat, totals) {
    if (kind === 'gray') return '#7f95b0';
    if (kind === 'white') return '#e9f1fb';
    if (stat != null && Math.round(totals[stat] || 0) === 0) return '#e9f1fb';
    return '#8ff03c';
  }

  function drawV4Panel(ctx, totals, baseAtk, bonus, hp) {
    const x = 60, y = 40, w = 1155, h = 650;
    ctx.save();
    roundRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = '#0b1c33';
    ctx.fill();
    ctx.strokeStyle = 'rgba(4,10,19,0.85)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // header plate
    ctx.fillStyle = '#0c1f38';
    ctx.fillRect(x + 2, y + 2, w - 4, 88);

    // row plates
    for (let i = 0; i < 7; i++) {
      const ry = y + 90 + i * 80;
      ctx.fillStyle = i % 2 === 0 ? '#10294a' : '#0e2440';
      ctx.fillRect(x + 2, ry, w - 4, 80);
    }

    // grid lines
    ctx.save();
    ctx.strokeStyle = '#1b385a';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 7; i++) {
      const ly = y + 90 + i * 80;
      ctx.beginPath();
      ctx.moveTo(x + 2, ly);
      ctx.lineTo(x + w - 2, ly);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(642, y + 90);
    ctx.lineTo(642, y + h);
    ctx.stroke();
    ctx.restore();

    // gold hairline on top
    ctx.fillStyle = 'rgba(178,140,68,0.85)';
    ctx.fillRect(x, y - 4, w, 2);

    // header icons + labels
    if (kit.Power) ctx.drawImage(kit.Power, 80, 52, 64, 64);
    if (kit.Health) ctx.drawImage(kit.Health, 655, 52, 64, 64);
    text(ctx, '攻击', 178, 86, 36, '#e9f1fb', 'left', 900, 2, '#0a1626');
    text(ctx, '血量', 753, 86, 36, '#e9f1fb', 'left', 900, 2, '#0a1626');
    valueText(ctx, fmtK(baseAtk), 420, 86, 36, '#f2f7fd');
    if (bonus != null && bonus > 0) {
      valueText(ctx, '+ ' + fmt(bonus), 610, 86, 36, '#8ff03c');
    }
    valueText(ctx, fmtK(hp), 1210, 86, 36, '#f2f7fd');

    // stat rows
    const centers = [170, 250, 330, 410, 490, 570, 650];
    V4_ROWS.forEach(([label, stat, kind], i) => {
      const side = i % 2;
      const cy = centers[Math.floor(i / 2)];
      const lx = side === 0 ? 100 : 682;
      const vx = side === 0 ? 612 : 1210;
      text(ctx, label, lx, cy, 34, '#e9f1fb', 'left', 900, 2, '#0a1626');
      valueText(ctx, v4StatValue(stat, totals), vx, cy, 32, v4StatColor(kind, stat, totals));
    });
  }

  function drawV4Slots(ctx, moves) {
    const g = ctx.createLinearGradient(0, 1040, 0, 1256);
    g.addColorStop(0, '#0d1d33');
    g.addColorStop(0.45, '#0a1728');
    g.addColorStop(1, '#07111d');
    ctx.fillStyle = g;
    ctx.fillRect(15, 1040, 1247, 206);
    ctx.fillStyle = 'rgba(178,140,68,0.85)';
    ctx.fillRect(15, 1040, 1247, 2);

    // 盖掉模板旧底卡的费用角标/信息钮（保留上方立绘）
    ctx.fillStyle = '#0b1a2e';
    roundRect(ctx, 94, 995, 68, 50, 6);
    ctx.fill();
    const centers = [305, 505, 705, 905, 1105];
    for (const cx of centers) {
      roundRect(ctx, cx - 46, 995, 124, 54, 6);
      ctx.fill();
    }

    drawSlot(ctx, 105, 1230, moves.guest, true, 180);
    for (let i = 0; i < 5; i++) {
      drawSlot(ctx, centers[i], 1230, moves.slots[i], false, 180);
    }
  }

  function drawV4Cost(ctx, used, cap) {
    ctx.save();
    roundRect(ctx, 540, 918, 250, 92, 8);
    ctx.fillStyle = '#0b1c33';
    ctx.fill();
    ctx.restore();
    drawCoin(ctx, used, cap, 575, 928);
  }

  function drawV4Power(ctx, label = '27.6k') {
    ctx.save();
    roundRect(ctx, 100, 930, 230, 80, 14);
    const g = ctx.createLinearGradient(0, 930, 0, 1010);
    g.addColorStop(0, '#5a2b7a');
    g.addColorStop(0.5, '#3d1a57');
    g.addColorStop(1, '#2a0f3d');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#c9a45c';
    ctx.lineWidth = 3;
    ctx.stroke();
    // crescent
    ctx.beginPath();
    ctx.arc(136, 970, 19, 0, Math.PI * 2);
    ctx.fillStyle = '#c9a6ff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(146, 964, 17, 0, Math.PI * 2);
    ctx.fillStyle = '#3d1a57';
    ctx.fill();
    ctx.font = `900 40px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#1a0a26';
    ctx.strokeText(label, 178, 972);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, 178, 972);
    ctx.restore();
  }

  async function renderUnholyCard({ variant, c, r, group, iconUrl }) {
    await loadKit();
    const [base, portrait, frame] = await Promise.all([
      loadV4Base(),
      loadPortrait(variant),
      loadImage(PORTRAIT_FRAME),
    ]);
    if (!base) throw new Error('缺少 v4 底板 data/art/card-v2/base.png');

    const moves = { slots: [], guest: null };
    const slots = (group?.slots || []).slice(0, 5);
    for (let i = 0; i < 5; i++) {
      const id = slots[i];
      const meta = id ? guideMoves[id] : null;
      if (!meta) { moves.slots.push(null); continue; }
      const icon = await loadImage(iconUrl ? iconUrl(meta.icon) : ICON_BASE + meta.icon);
      const artPath = V2_MOVE_ART[id];
      const cardArt = artPath ? await loadImage(V2_BASE + artPath) : null;
      moves.slots.push({ ...meta, icon, cardArt });
    }
    if (group?.guest && guideMoves[group.guest]) {
      const meta = guideMoves[group.guest];
      const icon = await loadImage(iconUrl ? iconUrl(meta.icon) : ICON_BASE + meta.icon);
      moves.guest = { ...meta, icon };
    }

    const totals = totalsFromPlan(r);
    const atkPct = r.atkPct || 0;
    const baseAtk = c.baseAtk || Math.ceil(variant.atk * 1.5 * 12.8);
    const baseHp = c.baseHp || Math.ceil(variant.hp * 1.5 * 12.8);
    const bonus = Math.round(baseAtk * atkPct / 100);
    const hp = Math.round(baseHp * (1 + (totals[9] || 0) / 100));
    const used = (group?.slots || []).reduce((sum, id) => sum + (guideMoves[id]?.pts || 0), 0);

    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = CARD_W * scale;
    canvas.height = CARD_H * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    ctx.fillStyle = '#0a1626';
    ctx.fillRect(0, 0, CARD_W, CARD_H);
    ctx.drawImage(base, 0, 0, CARD_W, CARD_H);
    // Clear the baked-in portrait using the plain strip beside it.
    // The polygon excludes the power plate below the portrait.
    ctx.save();
    ctx.beginPath();
    ctx.rect(67, 655, 334, 331);
    ctx.moveTo(116, 915);
    ctx.lineTo(367, 915);
    ctx.lineTo(350, 982);
    ctx.lineTo(134, 982);
    ctx.closePath();
    ctx.clip('evenodd');
    ctx.drawImage(base, 415, 655, 6, 331, 67, 655, 334, 331);
    ctx.restore();
    drawV4Ring(ctx, portrait, frame, 244, 800, 109);
    drawV4Panel(ctx, totals, baseAtk, bonus, hp);
    return canvas;
  }

  /* ---- v4 通用版：同一套详情页骨架，换角色立绘/名字/底卡 ---- */

  function drawV4Divider(ctx) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(20, 1011, 1237, 8);
    const g = ctx.createLinearGradient(20, 0, 1257, 0);
    g.addColorStop(0, 'rgba(214,169,79,0.25)');
    g.addColorStop(0.5, '#e0b968');
    g.addColorStop(1, 'rgba(214,169,79,0.25)');
    ctx.fillStyle = g;
    ctx.fillRect(20, 1014, 1237, 3);
    ctx.fillStyle = '#e8c57a';
    ctx.beginPath();
    ctx.moveTo(638, 1005);
    ctx.lineTo(650, 1015);
    ctx.lineTo(638, 1025);
    ctx.lineTo(626, 1015);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawV4Ring(ctx, portrait, frame, cx, cy, radius) {
    const opening = radius * 0.92;
    ctx.save();
    // 背景保持卡片底色，不再铺深紫圆盘

    if (portrait) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, opening, 0, Math.PI * 2);
      ctx.clip();
      const width = opening * 2.7;
      const height = portrait.height * width / portrait.width;
      // The portrait files have transparent headroom and place faces low in the image.
      ctx.drawImage(portrait, cx - width / 2, cy - height * 0.67, width, height);
      ctx.restore();
    } else {
      text(ctx, '暂无头像', cx, cy, 22, '#d7c5e9', 'center', 700);
    }

    if (frame) {
      const size = radius * 2.30;
      ctx.drawImage(frame, cx - size / 2, cy - size / 2, size, size);
    } else {
      ctx.strokeStyle = '#b096d3';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawV4Name(ctx, variant) {
    const cn = variant.chCN || '';
    const varName = variant.cn || '';
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    ctx.font = `900 46px ${FONT}`;
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#07101d';
    ctx.strokeText(cn, 650, 748);
    ctx.fillStyle = '#eadfcb';
    ctx.fillText(cn, 650, 748);

    ctx.font = `900 ${varName.length > 5 ? 36 : 42}px ${FONT}`;
    const g = ctx.createLinearGradient(0, 790, 0, 830);
    g.addColorStop(0, '#f0c4ff');
    g.addColorStop(0.55, '#d68cf0');
    g.addColorStop(1, '#9c4cc8');
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#1a0a26';
    ctx.strokeText(varName, 650, 806);
    ctx.fillStyle = g;
    ctx.fillText(varName, 650, 806);

    ctx.restore();
  }

  function drawV4Level(ctx) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(650, 890);
    ctx.lineTo(1008, 890);
    ctx.lineTo(1022, 911);
    ctx.lineTo(1008, 932);
    ctx.lineTo(650, 932);
    ctx.lineTo(636, 911);
    ctx.closePath();
    ctx.fillStyle = '#1a2534';
    ctx.fill();
    ctx.strokeStyle = '#d6a94f';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    text(ctx, '等级', 668, 911, 24, '#cbbfa9', 'left', 700);
    text(ctx, '60 / 60', 820, 911, 29, '#f4efe4', 'left', 900, 3, '#0a1424');
    ctx.restore();
  }

  function drawV4PowerBadge(ctx, power, used) {
    const cx = 615, cy = 966, r = 40;
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6 - Math.PI / 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#2d501d';
    ctx.fill();
    ctx.strokeStyle = '#a8d86b';
    ctx.lineWidth = 3;
    ctx.stroke();
    text(ctx, power, cx, cy, 25, '#f4f9ee', 'center', 900, 3, '#132407');

    ctx.beginPath();
    ctx.arc(675, cy, 16, 0, Math.PI * 2);
    ctx.fillStyle = '#6fbf2a';
    ctx.fill();
    ctx.strokeStyle = '#c9f18e';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(675, cy, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#2f5a12';
    ctx.fill();

    text(ctx, `${used} / 25`, 700, cy + 1, 27, '#e9f1fb', 'left', 800, 3, '#0a1424');
    ctx.restore();
  }

  function fallbackMoveIds(variant, group) {
    let fallback = [];
    try {
      if (typeof guides !== 'undefined') {
        const map = guides.movesetsByVariant || {};
        let ms = (map[variant.id] || [])[0];
        if (!ms) {
          const key = Object.keys(map).find(k => {
            const s = (map[k] || [])[0];
            if (!s) return false;
            const first = (s.slotOrder || s.core || [])[0];
            return first && first.startsWith(variant.ch + '_');
          });
          if (key) ms = map[key][0];
        }
        if (ms) fallback = ms.slotOrder || ms.core || [];
      }
    } catch (_) {}
    const slots = (group && group.slots) || [];
    return Array.from({ length: 5 }, (_, i) => slots[i] || fallback[i] || null);
  }

  async function renderV4GenericCard({ variant, c, r, group, iconUrl }) {
    await loadKit();
    const [base, portrait, frame, frameOverlay] = await Promise.all([
      loadV4Base(),
      loadPortrait(variant),
      loadImage(PORTRAIT_FRAME),
      loadFrameOverlay(),
    ]);
    if (!base) throw new Error('缺少 v4 底板 data/art/card-v2/base.png');

    const ids = fallbackMoveIds(variant, group);
    if (typeof guideMoves !== 'undefined') {
      const pool = Object.entries(guideMoves)
        .filter(([, m]) => m && m.ch === variant.ch && m.type !== 'GUEST')
        .map(([id]) => id);
      const ordered = pool.filter(id => /^BB/.test(guideMoves[id].type))
        .concat(pool.filter(id => guideMoves[id].type === 'SM'));
      let cursor = 0;
      for (let i = 0; i < 5; i++) {
        if (ids[i]) continue;
        while (cursor < ordered.length && ids.includes(ordered[cursor])) cursor++;
        if (cursor < ordered.length) ids[i] = ordered[cursor++];
      }
    }
    const moves = { slots: [], guest: null };
    for (let i = 0; i < 5; i++) {
      const id = ids[i];
      const meta = id ? guideMoves[id] : null;
      if (!meta) { moves.slots.push(null); continue; }
      const icon = await loadImage(iconUrl ? iconUrl(meta.icon) : ICON_BASE + meta.icon);
      const artPath = V2_MOVE_ART[id];
      const cardArt = artPath ? await loadImage(V2_BASE + artPath) : null;
      moves.slots.push({ ...meta, icon, cardArt });
    }

    let guestId = group && group.guest;
    if (!guestId && typeof guideMoves !== 'undefined') {
      guestId = Object.keys(guideMoves).find(k => guideMoves[k] && guideMoves[k].type === 'GUEST' && k.startsWith(variant.ch + 'rain_')) || null;
    }
    if (!guestId) {
      try {
        if (typeof guides !== 'undefined') {
          const map = guides.movesetsByVariant || {};
          let ms = (map[variant.id] || [])[0];
          if (!ms) {
            const key = Object.keys(map).find(k => {
              const s = (map[k] || [])[0];
              if (!s) return false;
              const first = (s.slotOrder || s.core || [])[0];
              return first && first.startsWith(variant.ch + '_');
            });
            if (key) ms = map[key][0];
          }
          if (ms && ms.guest && typeof guideMoves !== 'undefined' && guideMoves[ms.guest]) guestId = ms.guest;
        }
      } catch (_) {}
    }
    if (guestId && guideMoves[guestId]) {
      const meta = guideMoves[guestId];
      const icon = await loadImage(iconUrl ? iconUrl(meta.icon) : ICON_BASE + meta.icon);
      moves.guest = { ...meta, icon };
    }

    const totals = totalsFromPlan(r);
    const atkPct = r.atkPct || 0;
    const baseAtk = c.baseAtk || Math.ceil(variant.atk * 1.5 * 12.8);
    const baseHp = c.baseHp || Math.ceil(variant.hp * 1.5 * 12.8);
    const bonus = Math.round(baseAtk * atkPct / 100);
    const hp = Math.round(baseHp * (1 + (totals[9] || 0) / 100));
    const used = moves.slots.reduce((sum, m) => sum + (m?.pts || 0), 0) || Math.round(r.cost || 0);
    const power = fmtK(Math.round(baseAtk * 1.57));

    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = CARD_W * scale;
    canvas.height = CARD_H * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    ctx.fillStyle = '#0a1626';
    ctx.fillRect(0, 0, CARD_W, CARD_H);
    ctx.drawImage(base, 0, 0, CARD_W, CARD_H);
    drawV4Panel(ctx, totals, baseAtk, bonus, hp);

    // 盖掉模板下半部的角色专属内容，保留外金框
    ctx.save();
    ctx.beginPath();
    ctx.rect(20, 690, 1237, 546);
    ctx.clip();
    const bg = ctx.createLinearGradient(0, 690, 0, 1236);
    bg.addColorStop(0, '#182b42');
    bg.addColorStop(0.55, '#142740');
    bg.addColorStop(1, '#0d1c2f');
    ctx.fillStyle = bg;
    ctx.fillRect(20, 690, 1237, 546);
    ctx.restore();

    if (frameOverlay) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 690, CARD_W, CARD_H - 690);
      ctx.clip();
      ctx.drawImage(frameOverlay, 0, 0, CARD_W, CARD_H);
      ctx.restore();
    }

    drawV4Divider(ctx);
    drawV4Ring(ctx, portrait, frame, 205, 860, 132);
    drawV4Name(ctx, variant);
    drawV4Level(ctx);

    drawSlot(ctx, 120, 1228, moves.guest, true, 165, false);
    const centers = [330, 525, 720, 915, 1110];
    for (let i = 0; i < 5; i++) {
      drawSlot(ctx, centers[i], 1228, moves.slots[i], false, 175, false);
    }

    return canvas;
  }

  async function renderBuildCard({ variant, c, r, group, iconUrl }) {
    await loadKit();
    const portraitPath = `${PORTRAIT_BASE}${variant.ch}/${variant.id}.png`;
    const portrait = await loadImage(portraitPath);

    const moves = { slots: [], guest: null };
    const slots = (group?.slots || []).slice(0, 5);
    for (let i = 0; i < 5; i++) {
      const id = slots[i];
      const meta = id ? guideMoves[id] : null;
      if (!meta) { moves.slots.push(null); continue; }
      const icon = await loadImage(iconUrl ? iconUrl(meta.icon) : ICON_BASE + meta.icon);
      moves.slots.push({ ...meta, icon });
    }
    if (group?.guest && guideMoves[group.guest]) {
      const meta = guideMoves[group.guest];
      const icon = await loadImage(iconUrl ? iconUrl(meta.icon) : ICON_BASE + meta.icon);
      moves.guest = { ...meta, icon };
    }

    const totals = totalsFromPlan(r);
    const atkPct = r.atkPct || 0;
    const hpPct = totals[9] || 0;
    const baseAtk = c.baseAtk || Math.ceil(variant.atk * 1.5 * 12.8);
    const baseHp = c.baseHp || Math.ceil(variant.hp * 1.5 * 12.8);
    const bonus = Math.round(baseAtk * atkPct / 100);
    const hp = Math.round(baseHp * (1 + hpPct / 100));
    const used = (group?.slots || []).reduce((sum, id) => sum + (guideMoves[id]?.pts || 0), 0);

    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = CARD_W * scale;
    canvas.height = CARD_H * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    drawBackground(ctx);
    drawBand(ctx);
    drawPortrait(ctx, portrait);
    drawHeader(ctx, 45, 32, 586, kit.Power, '攻击', baseAtk, bonus);
    drawHeader(ctx, 649, 32, 586, kit.Health, '血量', hp, null);

    ctx.save();
    ctx.strokeStyle = 'rgba(190,220,255,0.26)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(639, 34);
    ctx.lineTo(639, 646);
    ctx.stroke();
    ctx.restore();

    drawRows(ctx, totals);
    drawName(ctx, variant);
    drawLevel(ctx, 60, 60);
    drawXp(ctx);
    drawCoin(ctx, used, 25);
    drawPowerLine(ctx);
    drawSlots(ctx, moves);
    drawOuterFrame(ctx);

    return canvas;
  }

  window.renderBuildCard = renderV4GenericCard;
  window.renderV4GenericCard = renderV4GenericCard;
  window.renderUnholyCard = renderUnholyCard;
})();

const EXPORT_CARD_WIDTH = 760;

function drawExportCard(ctx, data, measure = false) {
  const w = EXPORT_CARD_WIDTH;
  const inset = 23;
  const content = w - inset * 2;
  const paper = '#e8f1ef';
  const secondary = '#b1c8c7';
  const quiet = '#789597';
  const accent = '#9ce5c6';
  const copper = '#d6aa86';
  const border = '#436768';
  const fontStack = '"Noto Sans SC","Noto Sans CJK SC","PingFang SC","Microsoft YaHei",sans-serif';

  function font(size, weight) {
    return `${weight} ${size}px ${fontStack}`;
  }

  function text(value, x, y, { size = 16, weight = 500, color = paper, align = 'left', max } = {}) {
    if (measure) return;
    ctx.font = font(size, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    if (max) ctx.fillText(value, x, y, max);
    else ctx.fillText(value, x, y);
  }

  function rect(x, y, width, height, color) {
    if (measure) return;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  }

  function line(x, y, width, color = border) {
    rect(x, y, width, 1, color);
  }

  function tile(x, y, width, height, bg, edge, radius = 5) {
    if (measure) return;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fillStyle = bg;
    ctx.fill();
    if (edge) {
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  function imageContain(img, x, y, width, height) {
    if (measure || !img) return;
    const scale = Math.min(width / img.naturalWidth, height / img.naturalHeight);
    const iw = img.naturalWidth * scale;
    const ih = img.naturalHeight * scale;
    ctx.drawImage(img, x + (width - iw) / 2, y + (height - ih) / 2, iw, ih);
  }

  function wrap(value, max, size) {
    ctx.font = font(size, 500);
    const lines = [];
    let current = '';
    for (const char of value) {
      if (current && ctx.measureText(current + char).width > max) {
        lines.push(current.trimEnd());
        current = '';
      }
      if (current || char !== ' ') current += char;
    }
    if (current) lines.push(current);
    return lines;
  }

  if (!measure) {
    rect(0, 0, w, ctx.canvas.height / ctx.getTransform().d, '#0d1d1e');
    const glow = ctx.createLinearGradient(0, 0, w, 590);
    glow.addColorStop(0, '#233b3b');
    glow.addColorStop(1, '#132627');
    rect(9, 9, w - 18, 583, glow);
  }

  const colGap = 10;
  const col = (content - colGap) / 2;
  const right = inset + col + colGap;
  for (const [i, stat] of data.headline.entries()) {
    const x = i ? right : inset;
    tile(x, 23, col, 51, '#243a3b', '#385354');
    tile(x + 12, 34, 29, 29, i ? '#24574b' : '#70483c', null, 6);
    text(i ? '♥' : '↗', x + 26.5, 49.5, { size: 19, weight: 750, align: 'center' });
    text(stat.label, x + 51, 49, { size: 20, weight: 650 });
    const end = x + col - 12;
    ctx.font = font(24, 750);
    const gainWidth = Math.min(ctx.measureText(stat.gain).width, col - 206);
    if (stat.gain) text(stat.gain, end, 49, { size: 24, weight: 750, color: accent, align: 'right', max: gainWidth });
    const spacer = stat.gain ? 8 : 0;
    text(stat.value, end - gainWidth - spacer, 49, { size: 24, weight: 750, align: 'right', max: col - gainWidth - spacer - 104 });
  }

  data.statPairs.forEach((pair, i) => {
    const y = 86 + i * 43;
    for (const [j, stat] of pair.entries()) {
      const x = j ? right : inset;
      if (!stat) continue;
      rect(x, y, col, 39, i % 2 ? '#283f40' : '#1b3234');
      text(stat.label, x + 12, y + 20, { size: 18, color: secondary });
      text(stat.value, x + col - 12, y + 20, {
        size: 21, weight: 700, color: stat.bonus ? accent : stat.value === '—' ? quiet : paper,
        align: 'right', max: col - 178,
      });
    }
  });

  line(inset, 392, content);
  const portraitX = 55, portraitY = 408, portraitSize = 136;
  tile(portraitX, portraitY, portraitSize, portraitSize, '#284647', '#68908b', 11);
  if (data.portrait) imageContain(data.portrait, portraitX - 9, portraitY - 12, portraitSize + 18, portraitSize + 18);
  else text(data.characterCode, portraitX + portraitSize / 2, portraitY + portraitSize / 2, {
    size: 38, weight: 750, color: copper, align: 'center',
  });
  tile(35, 547, 176, 32, '#243f40', '#557c78', 6);
  text(data.scoreLabel, 45, 564, { size: 11, color: secondary, max: 76 });
  text(data.score, 201, 564, { size: 18, weight: 750, color: accent, align: 'right', max: 79 });

  const center = 491;
  text(data.character, center, 425, { size: 25, weight: 600, align: 'center', max: 457 });
  text(data.variant, center, 472, { size: 41, weight: 750, color: copper, align: 'center', max: 457 });
  text('等级  60 / 60', center, 516, { size: 20, weight: 650, align: 'center' });
  tile(center - 192, 537, 384, 7, '#34605d', null, 3.5);
  tile(center - 192, 537, 384, 3, accent, null, 1.5);
  text(data.mode, center, 565, { size: 13, color: secondary, align: 'center', max: 444 });

  let y = 594;
  for (const group of data.groups) {
    const h = data.showLines ? 204 : 139;
    rect(9, y, w - 18, h, '#182f31');
    line(inset, y, content);
    const alert = group.points > 50 || group.bb3 > 1;
    const groupColor = alert ? '#ffd1b3' : accent;
    tile(w / 2 - 62, y - 10, 124, 25, '#264747', border, 6);
    const equipment = group.points == null ? '词条分配' : `装备  ${group.points} / 50`;
    text(equipment, w / 2, y + 3, { size: 13, weight: 700, color: groupColor, align: 'center', max: 114 });
    text(group.name, inset + 3, y + 19, { size: 12, weight: 650, color: secondary, max: 214 });
    if (group.bb3 > 1) text(`BB3  ${group.bb3} / 1`, w - inset, y + 19, { size: 12, color: groupColor, align: 'right' });

    const slotW = content / 6;
    group.slots.forEach((slot, i) => {
      const x = inset + slotW * i;
      const mid = x + slotW / 2;
      if (i) rect(x, y + 32, 1, h - 42, '#355556');
      const iconWidth = 67, iconY = y + 30;
      const tint = { 嘉宾: '#a47962', BB1: '#6e9cb3', BB2: '#a387bd', BB3: '#c9a06d' }[slot.category] || '#5c8f88';
      tile(mid - iconWidth / 2, iconY, iconWidth, iconWidth, '#233f40', slot.name ? tint : '#385657', 9);
      if (slot.icon) imageContain(slot.icon, mid - 29.5, iconY + 4, 59, 59);
      else text(slot.category || '—', mid, iconY + 34, { size: 15, weight: 700, color: quiet, align: 'center' });
      if (slot.cost != null) {
        tile(mid - 45, iconY - 4, 23, 23, slot.guest ? '#625041' : '#315f53', tint, 5);
        text(String(slot.cost), mid - 33.5, iconY + 8, { size: 12, weight: 750, align: 'center' });
      }
      if (slot.reinforcement != null) {
        tile(mid - 27, iconY + 55, 54, 19, '#254343', '#638f85', 5);
        text(`强化 ${slot.reinforcement}`, mid, iconY + 65, { size: 11, weight: 650, color: secondary, align: 'center', max: 49 });
      }
      text(slot.name || slot.label, mid, y + 117, {
        size: 13, weight: slot.name ? 650 : 500, color: slot.name ? paper : quiet, align: 'center', max: slotW - 11,
      });
      if (data.showLines) {
        slot.lines.forEach((stat, n) => {
          text(stat, mid, y + 140 + n * 18, { size: 11, color: secondary, align: 'center', max: slotW - 11 });
        });
      }
    });
    y += h + 9;
  }

  if (data.combos.length) {
    line(inset, y, content);
    text('连招', inset, y + 25, { size: 15, weight: 700, color: copper });
    y += 44;
    for (const combo of data.combos) {
      const lines = wrap(combo.route, content - 6, 13);
      text(combo.tag, inset, y, { size: 14, weight: 700, max: 440 });
      text(combo.meta, w - inset, y, { size: 11, color: quiet, align: 'right', max: 223 });
      lines.forEach((route, i) => text(route, inset, y + 23 + i * 20, { size: 13, color: secondary }));
      y += lines.length * 20 + 34;
    }
  }

  const height = y + 6;
  if (!measure) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.strokeRect(8.5, 8.5, w - 17, height - 17);
    rect(8, 8, 18, 2, copper);
    rect(w - 26, height - 9, 18, 2, copper);
  }
  return height;
}

/* Lightweight initial-paint badge renderer.
   The full export card renderer (card.js) is loaded only when the export
   dialog is opened. Keep this file dependency-free and small. */
(function () {
  const FONT = '"Noto Sans SC","Noto Sans CJK SC","PingFang SC","Microsoft YaHei","Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui,sans-serif';
  const BADGE_BASE = 'data/art/card/badge/';
  const BADGE_LOAD_OPTIONS = { priority: true, decode: true };
  const SLOT_FRAME_SIZE = 172;
  const BB_FRAME_SIZE = 194;
  const SLOT_ICON_SIZE = 116;
  const SPECIAL_ICON_SIZE = 134;
  const GUEST_ICON_SIZE = 172;
  const COLORS = { gold: '#d6b47c', quiet: '#8fa2bb' };
  const FRAMES = {
    BB1: { key: 'BB1', w: 252, h: 205, open: [56, 32, 140, 138] },
    BB2: { key: 'BB2', w: 256, h: 256, open: [57, 57, 142, 140] },
    BB3: { key: 'BB3', w: 256, h: 251, open: [57, 57, 142, 140] },
    SM: { key: 'SM', w: 256, h: 256, open: [46, 46, 164, 164] },
    Assist: { key: 'Assist', w: 223, h: 238, open: [22, 24, 178, 189] },
  };
  const KIT_FILES = {
    BB1: 'BB1.webp', BB2: 'BB2.webp', BB3: 'BB3.webp', SM: 'SM.webp', Assist: 'Assist.webp',
  };
  const SPRITE_RING = {
    BB: { w: 140, h: 140, cx: 47.5, cy: 92.5, size: 85 },
    SM: { w: 140, h: 134, cx: 56.0, cy: 72.0, size: 86 },
  };
  const GUEST_ELEMENT = { a: '风', d: '暗', f: '火', l: '光', n: '无', w: '水' };
  const GUEST_BACKDROP = {
    w: { core: '#9be8ff', mid: '#2ea8f5', outer: '#135596' },
    a: { core: '#a8ffbf', mid: '#2ed46b', outer: '#136b38' },
    f: { core: '#ffb09e', mid: '#f24949', outer: '#8a1a22' },
    l: { core: '#fff7b2', mid: '#f5be26', outer: '#8f600b' },
    d: { core: '#e3b2ff', mid: '#974dff', outer: '#481a82' },
    n: { core: '#f4f7fb', mid: '#a8b7cc', outer: '#4a596e' },
  };
  const ASSIST_HEX = [
    [0.4978, 0.098], [0.9000, 0.264], [0.9000, 0.732],
    [0.4978, 0.898], [0.0960, 0.732], [0.0960, 0.264],
  ];
  const imageCache = new Map();
  const loadedImages = new Map();
  const iconBoundsCache = new WeakMap();
  const cleanFrameCache = new WeakMap();

  function loadImage(src, timeout = 7000, { priority = false, decode = false } = {}) {
    if (imageCache.has(src)) return imageCache.get(src);
    const promise = new Promise(resolve => {
      const image = new Image();
      image.decoding = decode ? 'sync' : 'async';
      if (priority) {
        image.fetchPriority = 'high';
        image.setAttribute('fetchpriority', 'high');
      }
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
      image.onload = async () => {
        if (decode) {
          try { await image.decode(); } catch {}
        }
        loadedImages.set(src, image);
        finish(image);
      };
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

  function text(ctx, value, x, y, size, color, { align = 'left', weight = 650 } = {}) {
    ctx.save();
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(value, x, y);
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
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();
  }

  function cleanFrameSprite(img) {
    if (!img || !img.naturalWidth) return img;
    if (cleanFrameCache.has(img)) return cleanFrameCache.get(img);
    try {
      const w = img.naturalWidth, h = img.naturalHeight;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const g = canvas.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      const data = g.getImageData(0, 0, w, h);
      const p = data.data;
      for (let i = 3; i < p.length; i += 4) {
        const a = p[i];
        if (a < 95) p[i] = 0;
        else if (a < 225) p[i] = Math.min(255, Math.round((a - 95) * (255 / 130)));
      }
      g.putImageData(data, 0, 0);
      cleanFrameCache.set(img, canvas);
      return canvas;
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
      const scale = holeSize / spec.size;
      ctx.drawImage(icon, 0, 0, icon.naturalWidth, icon.naturalHeight,
        holeCx - spec.cx * scale, holeCy - spec.cy * scale, spec.w * scale, spec.h * scale);
    } else {
      const bounds = iconBounds(icon);
      if (bounds) {
        const { left, top, w, h } = bounds;
        const iconSize = kind === 'Assist' ? GUEST_ICON_SIZE : kind === 'SM' ? SPECIAL_ICON_SIZE : SLOT_ICON_SIZE;
        const scale = iconSize / Math.max(w, h);
        const width = w * scale, height = h * scale;
        const drawY = kind === 'Assist' && Number.isFinite(alignBottom)
          ? alignBottom - height
          : holeCy - height / 2;
        ctx.drawImage(icon, left, top, w, h, holeCx - width / 2, drawY, width, height);
      }
    }
    ctx.restore();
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

  function guestElementCode(move) {
    const match = typeof move?.id === 'string' ? move.id.match(/_([adflnw])\d*$/i) : null;
    return match ? match[1].toLowerCase() : null;
  }

  function drawSlotBackdrop(ctx, x, y, w, h, round, guest, guestElem, frameRect) {
    if (guest && frameRect) {
      const palette = GUEST_BACKDROP[guestElem] || GUEST_BACKDROP.a;
      const { x: fx, y: fy, w: fw, h: fh } = frameRect;
      const cx = fx + fw * 0.5, cy = fy + fh * 0.5;
      ctx.save();
      traceAssistHex(ctx, fx, fy, fw, fh);
      ctx.clip();
      const glow = ctx.createRadialGradient(cx, cy - fh * 0.08, fw * 0.04, cx, cy, fw * 0.50);
      glow.addColorStop(0, palette.core);
      glow.addColorStop(.52, palette.mid);
      glow.addColorStop(1, palette.outer);
      ctx.fillStyle = glow;
      ctx.fillRect(fx, fy, fw, fh);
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

  function paintSkillSlotBadge(canvas, frameImg, iconImg, move, guest, cssSize) {
    canvas.dataset.frameReady = frameImg && move ? 'true' : 'false';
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

    drawSlotBackdrop(ctx, bx, by, bw, bh, guest || special, guest,
      guest ? guestElementCode(move) : null, { x, y, w: width, h: height });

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
    const framePath = frameKey ? BADGE_BASE + KIT_FILES[frameKey] : null;
    const cachedFrame = framePath ? loadedImages.get(framePath) : null;
    const cachedIcon = iconSrc ? loadedImages.get(iconSrc) : null;
    if ((!framePath || cachedFrame) && (!iconSrc || cachedIcon)) {
      paintSkillSlotBadge(canvas, cachedFrame || null, cachedIcon || null, move, guest, size);
      return;
    }
    paintSkillSlotBadge(canvas, cachedFrame || null, null, move, guest, size);
    const [frameImg, iconImg] = await Promise.all([
      framePath ? loadImage(framePath, 7000, BADGE_LOAD_OPTIONS) : null,
      iconSrc ? loadIconWithFallback(iconSrc, fallbackIconSrc) : null,
    ]);
    if (canvas._slotRenderSeq !== seq) return;
    paintSkillSlotBadge(canvas, frameImg, iconImg, move, guest, size);
  }

  function preloadSkillFrames() {
    ['SM', 'BB1', 'BB2', 'BB3', 'Assist'].forEach(key =>
      loadImage(BADGE_BASE + KIT_FILES[key], 7000, BADGE_LOAD_OPTIONS));
  }

  window.renderSkillSlotBadge = renderSkillSlotBadge;
  window.preloadSkillFrames = preloadSkillFrames;
})();

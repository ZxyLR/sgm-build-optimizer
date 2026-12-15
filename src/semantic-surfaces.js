/* Authored, back-to-front relief in the 360×340 portrait camera.
 * SVG outlines describe separate solids. Neither ink nor colour is geometry.
 * Zero part ID leaves the caller's fallback surface / section unchanged.
 */
(function (scope) {
  'use strict';

  // Absolute Bézier hulls bound our authored paths. Other legal SVG commands
  // still render through Path2D, just without the readback optimization.
  function bounds(path, qW, qH, x0, y0, sx, sy) {
    if (/[^MLCQZz0-9.,+\s-]/.test(path)) return [0, 0, qW, qH];
    const xy = path.match(/[+-]?(?:\d*\.\d+|\d+\.?)/g);
    if (!xy || xy.length % 2) return [0, 0, qW, qH];
    let l = qW, t = qH, r = 0, b = 0;
    for (let i = 0; i < xy.length; i += 2) {
      const x = x0 + sx * xy[i], y = y0 + sy * xy[i + 1];
      l = Math.min(l, x); r = Math.max(r, x);
      t = Math.min(t, y); b = Math.max(b, y);
    }
    return [Math.max(0, Math.floor(l)), Math.max(0, Math.floor(t)),
      Math.min(qW, Math.ceil(r)), Math.min(qH, Math.ceil(b))];
  }

  // Exact Euclidean distance inside each isolated silhouette. Horizontal
  // squared distances followed by a lower envelope of vertical parabolas.
  // An empty one-pixel rim also closes paths cut by the canvas boundary.
  function distance(pixels, w, h, field) {
    for (let y = 0; y < h; y++) {
      const start = y * w, stop = start + w;
      let d = 0;
      for (let i = start; i < stop; i++) {
        d = pixels[i * 4 + 3] >= 128 ? d + 1 : 0;
        field[i] = d * d;
      }
      d = 0;
      for (let i = stop - 1; i >= start; i--) {
        d = field[i] ? d + 1 : 0;
        field[i] = Math.min(field[i], d * d);
      }
    }
    const row = new Int32Array(h), cut = new Float64Array(h);
    const f = new Float32Array(h);
    let peak = 0;
    for (let x = 0; x < w; x++) {
      let k = 0;
      cut[0] = -Infinity;
      f[0] = field[x];
      for (let y = 1; y < h; y++) {
        f[y] = field[y * w + x];
        let s;
        for (;;) {
          const j = row[k];
          s = (f[y] - f[j]) / (2 * (y - j)) + (y + j) / 2;
          if (s > cut[k]) break;
          k--;
        }
        row[++k] = y;
        cut[k] = s;
      }
      const end = k;
      k = 0;
      for (let y = 0; y < h; y++) {
        while (k < end && cut[k + 1] < y) k++;
        const j = row[k];
        const d = Math.max(0, Math.sqrt(f[j] + (y - j) ** 2) - .5);
        field[y * w + x] = d;
        peak = Math.max(peak, d);
      }
    }
    return peak;
  }

  // Smooth the distance, not the composed depth: normals roll across the
  // medial ridges without sampling a different finger or the panel behind it.
  function smooth(src, dst, w, h, r) {
    let peak = 0;
    for (let y = 0; y < h; y++) {
      let sum = 0;
      for (let x = -r; x < w; x++) {
        if (x + r < w) sum += src[y * w + x + r];
        if (x > r) sum -= src[y * w + x - r - 1];
        if (x >= 0) {
          dst[x * h + y] = sum;
          peak = Math.max(peak, sum);
        }
      }
    }
    return peak;
  }

  function section(t, profile) {
    if (profile === 'plate') return 1 - (1 - t) ** 4;
    if (profile === 'bevel') return Math.min(1, t * 2.5);
    if (profile === 'soft') return t * (2 - t);
    return Math.sqrt(t * (2 - t));
  }

  function rasterize({ qW, qH, ox, oy, dw, dh, sPort, parts, base }) {
    const n = qW * qH;
    if (sPort.alpha.length !== n || (base && base.length !== n)) {
      throw new RangeError('Semantic surface field size mismatch');
    }
    const depth = new Float32Array(base || n);
    const partIds = new Uint16Array(n);
    if (!parts?.length) return { depth, partIds };

    const sx = dw / 395 * 341 / 340, sy = dh / 504 * 341 / 340;
    const x0 = ox + dw / 2 - 180 * sx, y0 = oy + 3 * dh / 504;
    const canvas = document.createElement('canvas');
    canvas.width = qW; canvas.height = qH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let field = new Float32Array(0), tmp = new Float32Array(0);
    for (let part = 0; part < parts.length; part++) {
      const { path, z, rise, profile } = parts[part];
      const [l, t, r, b] = bounds(path, qW, qH, x0, y0, sx, sy);
      if (l >= r || t >= b) continue;
      const w = r - l + 2, h = b - t + 2;
      ctx.resetTransform();
      ctx.clearRect(l - 1, t - 1, w, h);
      ctx.setTransform(sx, 0, 0, sy, x0, y0);
      ctx.fill(new Path2D(path));
      const mask = ctx.getImageData(l - 1, t - 1, w, h).data;
      if (field.length < w * h) {
        field = new Float32Array(w * h);
        tmp = new Float32Array(w * h);
      }
      const radius = distance(mask, w, h, field);
      if (!radius) continue;
      const blur = Math.max(1, Math.round(radius * .105));
      smooth(field, tmp, w, h, blur);
      const peak = smooth(tmp, field, h, w, blur);
      // Later authored parts own the pixel, even at recessed seams. Do not
      // alpha-blend two different solids, or clip the original portrait.
      for (let y = t; y < b; y++) {
        for (let x = l, i = y * qW + l, j = (y - t + 1) * w + 1; x < r; x++, i++, j++) {
          if (sPort.alpha[i] <= 0 || mask[j * 4 + 3] < 128) continue;
          const u = Math.min(1, field[j] / peak);
          depth[i] = Math.max(0, Math.min(1, z + rise * section(u, profile)));
          partIds[i] = part + 1;
        }
      }
    }
    return { depth, partIds };
  }

  scope.SGM_SEMANTIC_SURFACES = Object.freeze({ rasterize });
})(globalThis);

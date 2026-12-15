/* Pose-aware 2.5D height estimates for the native portrait layer.
   Starts at the artwork's alpha/cel contours, not the final card colour.
   Values increase towards the viewer. Occlusion is applied by the compositor. */
(function (scope) {
  'use strict';

  // Reviewed regions in the matching 360x340 cutout's local coordinates:
  // [centre x,y, half axes, angle in degrees, peak (negative = recessed)]. Never share regions
  // between variants, even ones depicting the same character.
  const poses = {
    mekaStar: [
      [103, 109, 82, 67, -8, -.49], // trailing sleeve recedes behind torso
      [185, 134, 49, 61, 8, .65],   // face and headpiece
      [135, 178, 54, 42, 8, .61],
      [75, 234, 56, 82, -32, .80],  // foreshortened knee
      [59, 222, 36, 42, -20, .86],
      [255, 170, 63, 84, 25, .71],  // upper arm behind the gauntlet
      [269, 211, 90, 78, -12, .90],
      [305, 181, 53, 20, -47, .87], // thumb
      [218, 252, 24, 32, -16, .91],
      [237, 246, 24, 36, -10, .95],
      [263, 240, 25, 39, -17, .97],
      [308, 239, 48, 44, -12, .95],
    ],
    cCyclone: [
      [107, 208, 68, 26, -10, -.50], // rear hand
      [181, 206, 29, 37, 18, .62],
      [121, 121, 75, 61, -5, .69], // horizontal sleeve
      [220, 127, 86, 66, 6, .83],  // raised open hand, not a closed fist
      [259, 140, 76, 67, 7, .87],
      [205, 107, 34, 45, 18, .94],
      [236, 89, 29, 36, -37, .96],
      [265, 84, 29, 34, -22, .96],
      [295, 78, 30, 27, 15, .93],
      [321, 100, 36, 19, 12, .88],
      [306, 171, 46, 23, -23, .91], // thumb
      [244, 260, 81, 52, 14, .73],  // lower fist
      [274, 264, 52, 47, -16, .82],
    ],
  };

  // Eight-neighbour chamfer distance. Work in two sweeps rather than
  // growing a convolution kernel with export resolution.
  function distance(field, w, h) {
    const k = Math.SQRT2;
    for (let y = 1; y < h - 1; y++) {
      for (let i = y * w + 1, stop = (y + 1) * w - 1; i < stop; i++) {
        if (field[i] > 0) field[i] = Math.min(field[i],
          1 + Math.min(field[i - 1], field[i - w]),
          k + Math.min(field[i - w - 1], field[i - w + 1]));
      }
    }
    for (let y = h - 2; y > 0; y--) {
      for (let i = (y + 1) * w - 2, stop = y * w; i > stop; i--) {
        if (field[i] > 0) field[i] = Math.min(field[i],
          1 + Math.min(field[i + 1], field[i + w]),
          k + Math.min(field[i + w + 1], field[i + w - 1]));
      }
    }
  }

  function estimate({ qW, qH, ox, oy, dw, dh, sPort, variantId, custom = false }) {
    const { alpha, luma } = sPort;
    const height = new Float32Array(qW * qH);
    const cell = new Float32Array(qW * qH);
    const scale = Math.min(dw / 395, dh / 504);
    const reach = Math.max(1, 48 * scale);
    const local = Math.max(1, 12 * scale);
    const step = Math.max(1, Math.round(scale));
    // Only large, local changes count as internal contours. A bright flat
    // swatch is not nearer than a dark swatch of the same shape.
    for (let y = step; y < qH - step; y++) {
      for (let i = y * qW + step, end = (y + 1) * qW - step; i < end; i++) {
        if (alpha[i] < .4) continue;
        height[i] = reach;
        const ink = luma[i];
        const contrast = Math.max(
          Math.abs(ink - luma[i - step]), Math.abs(ink - luma[i + step]),
          Math.abs(ink - luma[i - step * qW]), Math.abs(ink - luma[i + step * qW]));
        cell[i] = contrast > .19 ? 0 : local;
      }
    }
    distance(height, qW, qH);
    distance(cell, qW, qH);

    // A broad convex form plus a smaller bevel at each interior line.
    // Keep the two fields separate so finger lines survive the broad lobes.
    for (let i = 0; i < height.length; i++) {
      if (alpha[i] <= 0) continue;
      const t = height[i] / reach;
      height[i] = .435 + .231 * t * (2 - t);
    }
    const controls = !custom && Object.hasOwn(poses, variantId) && poses[variantId];
    if (controls) {
      // Same camera as renderModularNativeCard: centred, y=3, h=341.
      // Restrict each lobe to its rotated bounding box and actual artwork.
      const sx = dw / 395 * 341 / 340, sy = dh / 504 * 341 / 340;
      const x0 = ox + dw / 2 - 180 * sx, y0 = oy + 3 * dh / 504;
      for (const [x, y, rx, ry, angle, peak] of controls) {
        const c = Math.cos(angle * Math.PI / 180), s = Math.sin(angle * Math.PI / 180);
        const ex = Math.hypot(rx * c, ry * s), ey = Math.hypot(rx * s, ry * c);
        const l = Math.max(0, Math.floor(x0 + (x - ex) * sx));
        const r = Math.min(qW, Math.ceil(x0 + (x + ex) * sx));
        const top = Math.max(0, Math.floor(y0 + (y - ey) * sy));
        const bottom = Math.min(qH, Math.ceil(y0 + (y + ey) * sy));
        for (let py = top; py < bottom; py++) {
          const dy = (py + .5 - y0) / sy - y;
          for (let px = l; px < r; px++) {
            const i = py * qW + px;
            if (alpha[i] <= 0) continue;
            const dx = (px + .5 - x0) / sx - x;
            const u = (dx * c + dy * s) / rx, v = (dy * c - dx * s) / ry;
            const rr = u * u + v * v;
            if (rr >= 1) continue;
            const t = 1 - rr;
            const weight = t * t * (3 - 2 * t);
            const delta = Math.abs(peak) - .04 - height[i];
            height[i] += weight * (peak < 0 ? Math.min(0, delta) : Math.max(0, delta));
          }
        }
      }
    }
    for (let i = 0; i < height.length; i++) {
      const t = cell[i] / local;
      height[i] += .043 * t * (2 - t);
    }
    return height;
  }

  scope.SGM_SEMANTIC_PORTRAIT = Object.freeze({ estimate });
})(globalThis);

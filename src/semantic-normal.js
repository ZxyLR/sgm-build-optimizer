/* OpenGL tangent-space Q3 for semantic card relief. No albedo derivatives.
 * Input is row-major canvas space: +x right, +row down, height toward viewer.
 * RGB is an opaque linear UNORM vector; alpha lives only in the Q1 cutout.
 */
(function (root) {
  'use strict';

  // Difference across a single row or column. One-sided slopes retain the
  // correct sign at a cut, without treating the next object as a cliff.
  function slope(z, i, step, neg, pos) {
    if (neg && pos) return (z[i + step] - z[i - step]) * 0.5;
    if (pos) return z[i + step] - z[i];
    if (neg) return z[i] - z[i - step];
    return 0;
  }

  function writeNormals({
    qW, qH, depth, sections, textGuard, alpha, gains, strength = 64,
    out = new Uint8ClampedArray(qW * qH * 4),
  }) {
    const len = qW * qH;
    if (!Number.isInteger(qW) || !Number.isInteger(qH) || qW < 1 || qH < 1 ||
        depth?.length !== len || sections?.length !== len ||
        (textGuard && textGuard.length !== len) || (alpha && alpha.length !== len) ||
        out.length !== len * 4) {
      throw new RangeError('Semantic normal field size mismatch');
    }
    // Heights are continuous normalized floats, not quantized Q2 bytes.
    // One unit is strength pixels at reference width 720. The soft knee
    // keeps very steep bevels in the positive-Z hemisphere without clipping X/Y.
    const scale = strength * qW / 720;
    const limit2 = 1.8 * 1.8;
    for (let y = 0, i = 0, p = 0; y < qH; ++y) {
      for (let x = 0; x < qW; ++x, ++i, p += 4) {
        const id = sections[i];
        out[p] = out[p + 1] = 128;
        out[p + 2] = out[p + 3] = 255;
        if (!id || (textGuard && textGuard[i] > 0) || (alpha && alpha[i] < .5)) continue;

        const l = x > 0 && sections[i - 1] === id && (!alpha || alpha[i - 1] >= .5);
        const r = x + 1 < qW && sections[i + 1] === id && (!alpha || alpha[i + 1] >= .5);
        const u = y > 0 && sections[i - qW] === id && (!alpha || alpha[i - qW] >= .5);
        const d = y + 1 < qH && sections[i + qW] === id && (!alpha || alpha[i + qW] >= .5);
        const ul = u && l && sections[i - qW - 1] === id && (!alpha || alpha[i - qW - 1] >= .5);
        const ur = u && r && sections[i - qW + 1] === id && (!alpha || alpha[i - qW + 1] >= .5);
        const dl = d && l && sections[i + qW - 1] === id && (!alpha || alpha[i + qW - 1] >= .5);
        const dr = d && r && sections[i + qW + 1] === id && (!alpha || alpha[i + qW + 1] >= .5);

        // Masked [1 2 1] smoothing, renormalized at the outline. A diagonal
        // is admissible only if both paths to it stay on the same part.
        let dx = 2 * slope(depth, i, 1, l, r), wx = 2;
        let dy = 2 * slope(depth, i, qW, u, d), wy = 2;
        if (ul || ur) { dx += slope(depth, i - qW, 1, ul, ur); ++wx; }
        if (dl || dr) { dx += slope(depth, i + qW, 1, dl, dr); ++wx; }
        if (ul || dl) { dy += slope(depth, i - 1, qW, ul, dl); ++wy; }
        if (ur || dr) { dy += slope(depth, i + 1, qW, ur, dr); ++wy; }
        const gain = scale * (gains?.[id] ?? 1);
        dx *= gain / wx;
        dy *= gain / wy;
        const mag2 = dx * dx + dy * dy;
        if (!(mag2 > 0) || !Number.isFinite(mag2)) continue;
        // N = normalize(-dz/dx, +dz/drow, 1). UNPACK_FLIP_Y_WEBGL
        // changes texel addressing only; it must not invert green a second time.
        const nz = Math.sqrt(1 + mag2 / limit2);
        const inv = 127.5 / Math.sqrt(mag2 + nz * nz);
        out[p] = Math.round(127.5 - dx * inv);
        out[p + 1] = Math.round(127.5 + dy * inv);
        out[p + 2] = Math.round(127.5 + nz * inv);
      }
    }
    return out;
  }

  const api = Object.freeze({ writeNormals });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SGM_SEMANTIC_NORMAL = api;
})(globalThis);

/* Geometry for the native 395 x 504 card. No RGB/luma or typography samples:
 * changing the element palette or translating a name cannot emboss the ink. */
(function (scope) {
  'use strict';

  const RAIL = 1, PLATE = 2, BADGE = 3, BAR = 4, SKULL = 5;
  // Internal seams: draw the smaller plaque and element disc above their mounts.
  const NAME = 6, DISC = 7;

  // Centre and diameter of the skulls baked into each official Bottom fragment.
  // The separate diamond kit instead provides its exact draw slots and alpha.
  const slots = [
    [[196.5, 339, 24, 27]],
    [[180.5, 339, 24, 28], [212.5, 339, 24, 28]],
    [[165.5, 340, 23, 27], [197, 339, 26, 30], [229, 340, 23, 27]],
    [[150, 339, 20, 23], [180, 338, 25, 27], [212.5, 338, 25, 27], [243, 339, 20, 23]],
  ];
  const clamp = a => Math.max(0, Math.min(1, a));
  const sq = a => a * a;

  // Two-pass 8-neighbour chamfer. Distance starts at the half-pixel boundary
  // of EACH surface, even where two opaque components abut one another.
  function bevelDistances(id, out, w, h) {
    for (let pass = 0; pass < 2; pass++) {
      const sx = pass ? -1 : 1, sy = sx * w;
      for (let i = pass ? id.length - 1 : 0; i >= 0 && i < id.length; i += sx) {
        const k = id[i];
        if (!k) continue;
        if (i < w || i >= id.length - w || i % w === 0 || i % w === w - 1) {
          out[i] = 0.5;
          continue;
        }
        const j = i - sy;
        out[i] = Math.min(
          pass ? out[i] : Infinity,
          k === id[i - sx] ? out[i - sx] + 1 : 0.5,
          k === id[j] ? out[j] + 1 : 0.5,
          k === id[j - 1] ? out[j - 1] + Math.SQRT2 : Math.SQRT1_2,
          k === id[j + 1] ? out[j + 1] + Math.SQRT2 : Math.SQRT1_2
        );
      }
    }
  }

  // Approximate the four-tooth jaw only for single-image kits. Atomic parts
  // always use their real silhouettes, including hidden/removed components.
  function skullAt(row, x, y, fitted) {
    for (let n = 0; n < row.length; n++) {
      const [cx, cy, w, h] = row[n];
      const u = 2 * Math.abs(x - cx) / w, v = 2 * (y - cy) / h;
      if (fitted ? u <= 1.05 && Math.abs(v) <= 1.05 :
          sq(u) + sq((v + 0.16) / 0.84) < 1 || (u < 0.53 && v > 0.35 && v < 1)) return n;
    }
    return -1;
  }

  function skullHeight(slot, x, y, d) {
    const [cx, cy, w, h] = slot;
    const u = 2 * Math.abs(x - cx) / w, v = 2 * (y - cy) / h;
    const dome = clamp(1 - sq(u) - sq((v + 0.23) / 0.91));
    const sockets = clamp(1 - sq((u - 0.39) / 0.32) - sq((v - 0.12 + 0.25 * u) / 0.29));
    const jaw = clamp(1 - sq(u / 0.54) - sq((v - 0.65) / 0.39));
    return 0.80 + 0.052 * clamp(d / 2.4) + 0.12 * dome - 0.085 * sockets + 0.042 * jaw;
  }

  // Folded facets registered to GreyBackground.png's repeating diamond cells.
  // The broad recessed plane stays well behind both ordinary and pop-out art.
  function fold(t) {
    return Math.abs(t - Math.round(t)) * 2;
  }
  function windowHeight(x, y) {
    const a = fold(((x - 48) * 256 / 299 - 29) / 119);
    const b = fold(((y - 38) * 256 / 324 - 39) / 119);
    const edge = Math.min(x - 48, 347 - x, y - 38, 362 - y);
    return 0.056 + 0.016 * Math.abs(1 - a - b) + 0.04 * sq(clamp(1 - edge / 20));
  }

  // Inputs are sampled layer.alpha planes plus optional packed RGBA masks
  // at the SAME quadrant resolution and fit as Q1. The caller composites
  // portrait occlusion and text-only pixels, neither is baked into hardware.
  function build({
    qW, qH, ox, oy, dw, dh, sBg, sTopFrame, sBotFrame, sBadges,
    plates, crown, skulls, tier = 3, skullSlots,
  }) {
    const sections = new Uint8Array(qW * qH);
    const depth = new Float32Array(sections.length);
    const windowDepth = new Float32Array(sections.length);
    const dx = 395 / dw, dy = 504 / dh, unit = (dx + dy) / 2;
    const diamond = tier === 3;
    const row = diamond && skulls && skullSlots?.length
      ? skullSlots.map(s => [s.cx, s.cy, s.w, s.h]) : slots[tier] || slots[3];
    for (let y = 0, i = 0; y < qH; y++) {
      const v = (y + 0.5 - oy) * dy;
      for (let x = 0; x < qW; x++, i++) {
        const u = (x + 0.5 - ox) * dx, a = i * 4 + 3;
        if (sBg.alpha[i] > 0) windowDepth[i] = windowHeight(u, v);
        if (sBadges.alpha[i] > 0.35) {
          sections[i] = sq(u - 65) + sq(v - 43) < sq(36) ? DISC : BADGE;
        } else if (sBotFrame.alpha[i] > 0.35) {
          const skull = skulls ? skulls[a] > 96 :
            (!crown && v >= 317 && v < 356 && skullAt(row, u, v, false) >= 0);
          const bar = crown ? crown[a] > 96 :
            v >= 325 && v < 345 && Math.abs(u - 197) < 31 + tier * 14;
          const name = diamond
            ? v >= 405 && v < 459 && Math.abs(u - 197) < 145 - 0.82 * Math.abs(v - 432)
            : v >= 407 && v < 456 && Math.abs(u - 197) < 125 + 0.17 * (v - 407);
          const plate = plates ? plates[a] > 96 :
            name || (v >= (diamond ? 342 : 346) && v < (diamond ? 415 : 413));
          sections[i] = skull ? SKULL : bar ? BAR : plate ? (name ? NAME : PLATE) : RAIL;
        } else if (sTopFrame.alpha[i] > 0.35) {
          sections[i] = RAIL;
        }
      }
    }
    // Reuse the distance buffer for final heights. All widths below are
    // logical card units, not output pixels, to match mobile and export.
    bevelDistances(sections, depth, qW, qH);
    for (let i = 0; i < sections.length; i++) {
      const k = sections[i];
      if (!k) continue;
      const d = depth[i] * unit;
      if (k === SKULL) {
        const x = (i % qW + 0.5 - ox) * dx, y = (Math.floor(i / qW) + 0.5 - oy) * dy;
        const n = skullAt(row, x, y, true);
        depth[i] = n < 0 ? 0.80 + 0.13 * clamp(d / 6) : skullHeight(row[n], x, y, d);
      } else if (k === BAR) {
        depth[i] = 0.78 + 0.04 * clamp(d / 3);
      } else {
        // Polished inner lip with a broad planar centre to keep type readable.
        const shoulder = clamp(d / 5), ridge = clamp(1 - Math.abs(d - 5) / 3.5);
        if (k === RAIL) {
          depth[i] = 0.38 + 0.065 * shoulder + 0.033 * ridge;
        } else if (k === PLATE || k === NAME) {
          depth[i] = (k === NAME ? 0.686 : 0.65) + 0.03 * shoulder + 0.028 * ridge;
          sections[i] = PLATE;
        } else {
          depth[i] = (k === DISC ? 0.892 : 0.86) + 0.04 * shoulder + 0.019 * ridge;
          sections[i] = BADGE;
        }
      }
    }
    return { depth, windowDepth, sections };
  }

  scope.SGM_SEMANTIC_HARDWARE = { build, RAIL, PLATE, BADGE, BAR, SKULL };
})(typeof window !== 'undefined' ? window : globalThis);

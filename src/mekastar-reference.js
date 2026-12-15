/* The authored sheet's lettering, plaque widths and hardware are NOT a
 * template for localized cards. Borrow only the registered portrait relief. */
(function (scope) {
  'use strict';
  const W = 720, H = 960, ROWS = 650; // portrait ends above the title plate
  let pending;

  function eligible(res, state) {
    const { layers, stats, canvas } = res || {};
    const v = state?.variant;
    return v?.id === 'mekaStar' && v.ch === 'ce' && v.element === 'neutral' &&
      v.tier === 3 && state.targetTier === 3 && !state.design && !state.showEnergy &&
      (!state.targetElement || state.targetElement === v.element) &&
      state.colorizeBg === true && state.compactScore === true && state.level === 60 &&
      state.fullTree === true && !state.noCritTree && state.marqueeLevel === 11 &&
      state.prestigeLevel === 100 && stats?.level === 60 && stats.tier === 3 &&
      stats.fsCompact === '32.1K' && canvas?.width === 790 && canvas.height === 1008 &&
      layers?.semanticVariantId === v.id && layers.tier === 3 && layers.usedCutout &&
      !layers.usedCardArt && layers.portraitOverFrame && !!layers.atomicParts &&
      [state.visibleLayers, state.visibleParts, layers.visibleParts, layers.atomicVisibility]
        .every(group => !Object.values(group || {}).includes(false));
  }

  async function readReference() {
    const img = new Image();
    img.src = './data/gbuffer/mekaStar.png';
    await img.decode();
    if (img.naturalWidth !== 2 * W || img.naturalHeight !== 2 * H) return null;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = ROWS;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const read = (x, y) => {
      ctx.drawImage(img, x, y, W, ROWS, 0, 0, W, ROWS);
      return ctx.getImageData(0, 0, W, ROWS).data;
    };
    const rgb = read(0, 0), depth = read(W, 0), normal = read(0, H), mask = read(W, H);
    canvas.width = canvas.height = 0;
    // Reject a replaced, swapped or color-converted reference, not just a wrong size.
    if (depth[4 * (255 * W + 173)] !== 123 || depth[4 * (468 * W + 591)] !== 236 ||
        normal[4 * (480 * W + 475) + 1] !== 48) return null;
    return { rgb, depth, normal, mask };
  }

  // In a collector sheet Q4.g marks hardware; Q4.b protects the live glyphs.
  function portrait(mask, p) {
    return mask[p] >= 32 && !mask[p + 1] && !mask[p + 2];
  }

  async function apply(built, res, state) {
    const sheet = built?.gbufCanvas;
    if (sheet?.width !== 2 * W || sheet.height !== 2 * H || !eligible(res, state)) return false;
    if (!pending) pending = readReference().catch(() => { pending = undefined; return null; });
    const ref = await pending;
    if (!ref || !eligible(res, state)) return false;
    const ctx = sheet.getContext('2d');
    const rgb = ctx.getImageData(0, 0, W, ROWS).data;
    const mask = ctx.getImageData(W, H, W, ROWS).data;
    const coverage = new Uint8Array(W * ROWS);
    let union = 0, overlap = 0, matched = 0;
    for (let i = 0, p = 0; i < coverage.length; ++i, p += 4) {
      const a = portrait(ref.mask, p), b = portrait(mask, p);
      if (a || b) ++union;
      if (!a || !b) continue;
      ++overlap;
      const error = Math.max(Math.abs(rgb[p] - ref.rgb[p]),
        Math.abs(rgb[p + 1] - ref.rgb[p + 1]), Math.abs(rgb[p + 2] - ref.rgb[p + 2]));
      if (error <= 18) ++matched;
      if (error > 36) continue;
      // Feather only the antialiased rim. Skin (R=107/117) is full relief.
      coverage[i] = Math.min(rgb[p + 3], ref.rgb[p + 3], 3 * mask[p], 3 * ref.mask[p]);
    }
    // A one-pixel shift still has ~97% mask overlap, but <85% RGB agreement.
    if (!overlap || overlap < union * 0.95 || matched < overlap * 0.94) return false;

    const q2 = ctx.getImageData(W, 0, W, ROWS);
    const q3 = ctx.getImageData(0, H, W, ROWS);
    const z = q2.data, n = q3.data;
    for (let i = 0, p = 0; i < coverage.length; ++i, p += 4) {
      if (!coverage[i]) continue;
      const t = coverage[i] / 255;
      z[p] = z[p + 1] = z[p + 2] = z[p] + t * (ref.depth[p] - z[p]);
      if (t === 1) {
        n[p] = ref.normal[p]; n[p + 1] = ref.normal[p + 1]; n[p + 2] = ref.normal[p + 2];
      } else {
        const x = n[p] + t * (ref.normal[p] - n[p]) - 127.5;
        const y = n[p + 1] + t * (ref.normal[p + 1] - n[p + 1]) - 127.5;
        const h = n[p + 2] + t * (ref.normal[p + 2] - n[p + 2]) - 127.5;
        const k = 127.5 / (Math.hypot(x, y, h) || 1);
        n[p] = 127.5 + x * k; n[p + 1] = 127.5 + y * k; n[p + 2] = 127.5 + h * k;
      }
    }
    ctx.putImageData(q2, W, 0);
    ctx.putImageData(q3, 0, H);
    return true;
  }

  scope.SGM_MEKASTAR_REFERENCE = { eligible, apply };
})(typeof window !== 'undefined' ? window : globalThis);

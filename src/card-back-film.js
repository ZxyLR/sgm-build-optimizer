/* Diffraction foil for the 720 × 960 print, independent of the live tilt. */
(function (scope) {
  'use strict';

  // Position, half-width and energy of the reflected orders on the grating.
  // The brighter ones intersect the exposed shoulders and lower corners.
  const ORDERS = [
    [151, 94, .95], [351, 88, .58], [589, 138, 1],
    [785, 57, .58], [937, 92, .91],
  ];
  const SPECTRUM = [
    [0, '#477aff00'], [.17, '#1cbcfb24'], [.25, '#46fdff4e'],
    [.32, '#508fff3b'], [.4, '#ad64ff2a'], [.47, '#ff83d643'],
    [.5, '#fff6df65'], [.54, '#ffc66b45'], [.63, '#aaf98832'],
    [.72, '#22f4ca35'], [.82, '#319ffc19'], [1, '#4387ff00'],
  ];

  // Print over opaque stock, under the ledger. The caller applies the single
  // final die-cut; neither a second alpha mask nor a pixel readback is needed.
  function paintBackFilm(ctx) {
    // One scanline (~4 KiB) avoids rasterizing hundreds of card-height paths.
    const strip = typeof OffscreenCanvas === 'function'
      ? new OffscreenCanvas(1104, 1)
      : Object.assign(scope.document.createElement('canvas'), { width: 1104, height: 1 });
    const row = strip.getContext('2d');
    for (const [center, radius, power] of ORDERS) {
      const start = center - radius, end = center + radius;
      const gradient = row.createLinearGradient(start, 0, end, 0);
      for (const [offset, color] of SPECTRUM) gradient.addColorStop(offset, color);
      row.fillStyle = gradient;
      row.globalAlpha = .7 * power;
      row.fillRect(start, 0, 2 * radius, 1);

      // Narrow, parallel engraved ridges catch the same spectral light.
      row.globalAlpha = .46 * power;
      for (let x = start; x < end; x += 4.5) row.fillRect(x, 0, .85, 1);
      row.globalAlpha = power;
      row.fillRect(center - .8, 0, 1.6, 1);
      row.fillRect(center + 5, 0, .7, 1);
    }
    // Projecting the 720 × 960 card onto the grating gives x=[0,1104],
    // y=[-360,832]. Stretch only along the grooves, not across them.
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.rotate(Math.PI / 6);
    ctx.drawImage(strip, 0, -360, 1104, 1192);
    ctx.restore();
  }

  const api = scope.SGM_CARD_BACK_FILM = { paintBackFilm };
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

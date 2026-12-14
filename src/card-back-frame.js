/* Printed ornaments for the 720×960 gallery back. The front alpha, applied
 * once by card-back.js, remains the only cutout. Do not fill the card here. */
(function (root) {
  'use strict';

  // Element engravings from card.js / drawElementTrim. Keep the gallery
  // independent of the full optimizer exporter and its image preloader.
  const ENGRAVING = {
    water: ['#a5ebff', 'M1 39 C11 38 4 16 20 8 C29 3 35 7 35 12 C31 7 21 9 17 16 C20 28 34 21 45 15 M9 44 C16 38 13 27 19 23 C30 32 43 19 56 12'],
    fire: ['#ffc189', 'M2 45 L13 28 L11 18 L27 6 L22 20 L42 12 L57 15 M12 47 L17 37 L27 32 L25 25 L40 21 L47 17'],
    wind: ['#baf6da', 'M0 44 C22 40 11 18 30 11 C40 7 57 8 73 2 M9 44 C28 30 20 22 38 15 C50 12 62 13 74 8'],
    light: ['#fff1bb', 'M2 47 V28 L28 2 H51 M10 45 V33 L33 10 H51 M15 44 L44 15 M22 47 L51 18'],
    dark: ['#e1bcff', 'M0 45 C20 42 11 14 33 9 C45 6 56 8 67 3 M8 41 C25 33 15 19 35 14 C27 26 28 38 40 44'],
    neutral: ['#e7ebf9', 'M1 43 Q20 40 28 23 Q40 3 65 2 M9 46 C23 45 32 35 40 22 C47 10 55 10 67 8'],
  };

  function gradient(ctx, x, y, right, bottom, stops) {
    const g = ctx.createLinearGradient(x, y, right, bottom);
    for (const [t, color] of stops) g.addColorStop(t, color);
    return g;
  }

  function octagon(x, y, w, h, cut) {
    return [[x + cut, y], [x + w - cut, y], [x + w, y + cut], [x + w, y + h - cut],
      [x + w - cut, y + h], [x + cut, y + h], [x, y + h - cut], [x, y + cut]];
  }

  function path(ctx, points) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
    if (points.length > 2) ctx.closePath();
  }

  function stroke(ctx, points, ink, width = 1) {
    path(ctx, points);
    ctx.strokeStyle = ink; ctx.lineWidth = width; ctx.stroke();
  }

  function facet(ctx, points, ink) {
    path(ctx, points);
    ctx.fillStyle = ink; ctx.fill();
  }

  // A narrow version of the export's diamond setting. Adjacent facets share
  // endpoints. Nothing in the rail depends on time, viewport or pixel ratio.
  function prismRail(ctx, trim, edgeInk) {
    const outer = octagon(103.5, 73.5, 513, 821, 20);
    const inner = octagon(109.5, 79.5, 501, 809, 16);
    const mix = ([x, y], [u, v], t) => [x + (u - x) * t, y + (v - y) * t];
    const stone = ['#435466', '#8898a6', '#d4dfe5', '#edf4f5', '#647586'];
    const widths = [31, 19, 24, 35, 21, 29, 17];
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      const a = outer[i], b = outer[j], c = inner[j], d = inner[i];
      facet(ctx, [a, b, c, d], '#293746');
      const count = i % 2 ? 1 : Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) / 25);
      const cuts = Array.from({ length: count }, (_, k) => widths[(i + k) % widths.length]);
      const length = cuts.reduce((sum, w) => sum + w, 0);
      let at = 0;
      for (const w of cuts) {
        const lo = at / length, hi = (at + w) / length;
        const p = mix(a, b, lo), q = mix(a, b, hi), r = mix(d, c, hi), s = mix(d, c, lo);
        const n = (at + i * 13) % 17;
        const glint = mix(mix(p, q, .18 + .13 * (n % 5)), mix(s, r, .68), .35 + .12 * (n % 4));
        const flash = n === 1 || n === 7;
        facet(ctx, [p, q, glint], flash ? trim : stone[1 + n % 3]);
        facet(ctx, [p, glint, s], n % 3 ? stone[4] : stone[3]);
        facet(ctx, [s, glint, r], flash ? edgeInk : stone[n % 3]);
        if (n % 2) facet(ctx, [q, r, glint], n % 5 ? stone[2] : '#fffef8');
        at += w;
      }
    }
    stroke(ctx, outer, edgeInk, 1.2);
    stroke(ctx, inner, '#0a1123', 2.4);
    stroke(ctx, inner, gradient(ctx, 105, 74, 615, 890, [
      [0, '#fff1c9'], [.27, '#b89152'], [.46, '#f6dfb3'], [.73, '#857053'], [1, '#eed398'],
    ]), 1);
  }

  function corners(ctx, trim, svg) {
    if (typeof Path2D !== 'function') return;
    const flourish = new Path2D(svg);
    ctx.lineJoin = 'round';
    // Keep the lower tips clear of even a full-length watermark.
    for (const [x, y, sx, sy] of [[109, 79, 1, .57], [611, 79, -1, .57],
      [109, 889, 1, -.4], [611, 889, -1, -.4]]) {
      ctx.save();
      ctx.translate(x, y); ctx.scale(sx * .72, sy);
      ctx.lineWidth = 8; ctx.strokeStyle = '#080e16'; ctx.stroke(flourish);
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(251,213,145,.44)'; ctx.stroke(flourish);
      ctx.lineWidth = 2.6; ctx.strokeStyle = trim; ctx.stroke(flourish);
      ctx.restore();
    }
  }

  function pin(ctx, x, y) {
    const tip = [x, y - 3], base = [x, y + 3];
    facet(ctx, [tip, [x + 4, y], base, [x - 4, y]], '#b99355');
    facet(ctx, [tip, [x + 4, y], [x - 4, y]], '#fff1c7');
  }

  function cornice(ctx, y, emblem) {
    for (const [a, b] of [[120, 341], [379, 600]]) {
      const metal = gradient(ctx, a, 0, b, 0, [
        [0, 'rgba(221,186,127,.18)'], [.5, '#f4d89e'], [1, 'rgba(221,186,127,.22)'],
      ]);
      stroke(ctx, [[a, y - 2], [b, y - 2]], metal, 1.5);
      stroke(ctx, [[a + 7, y + 2], [b - 7, y + 2]], metal, .9);
      pin(ctx, (a + b) / 2, y - 2);
    }
    ctx.save();
    ctx.translate(360, y);
    ctx.beginPath(); ctx.arc(0, 0, 12.5, 0, 2 * Math.PI);
    ctx.fillStyle = '#0d1425'; ctx.fill();
    ctx.strokeStyle = '#d5b777'; ctx.lineWidth = 1.2; ctx.stroke();
    if (emblem) {
      ctx.drawImage(emblem, -10, -10, 20, 20);
    } else {
      for (let i = 0; i < 8; i++) {
        facet(ctx, [[0, i % 2 ? -6 : -10], [2, 0], [-2, 0]], i % 2 ? '#b89152' : '#f3deb0');
        ctx.rotate(Math.PI / 4);
      }
    }
    ctx.restore();
  }

  function ledgerEdge(ctx, { x, y, w, h, cut = 12 }, trim) {
    const bevel = gradient(ctx, x, y, x + w, y + h, [
      [0, '#ebd6a5'], [.38, '#8b714e'], [.70, '#728197'], [1, '#cdaf77'],
    ]);
    stroke(ctx, octagon(x, y, w, h, cut), bevel, 1.5);
    stroke(ctx, octagon(x + 2, y + 2, w - 4, h - 4, cut - 1), 'rgba(2,5,12,.78)');
    const glint = gradient(ctx, x + cut, y, x + w - cut, y, [
      [0, 'transparent'], [.48, trim], [1, 'transparent'],
    ]);
    stroke(ctx, [[x + cut, y + 3], [x + w - cut, y + 3]], glint);
  }

  // The shoulder sockets, stepped rails and flutes run into the metal rim.
  // Pair a dark channel with its lit lip so the recess survives downscaling.
  function engravedStock(ctx, trim, edgeInk) {
    function cut(points) {
      ctx.save();
      ctx.translate(0, 2);
      for(const [ink, width, opacity] of [[trim,1.6,.48],['#080913',2,.70]]) {
        ctx.beginPath();
        ctx.moveTo(...points[0]);
        for (let i=1; i<points.length; i++) ctx.lineTo(...points[i]);
        ctx.strokeStyle = ink; ctx.lineWidth = width; ctx.globalAlpha = opacity; ctx.stroke();
        ctx.translate(0,-2);
      }
      ctx.restore();
    }
    const alloy = gradient(ctx, 0, 45, 0, 920, [
      [0,edgeInk],[.12,'#554960'],[.28,trim],[.54,'#211c30'],[.78,edgeInk],[1,'#584756']
    ]);
    for (const mirror of [false, true]) {
      ctx.save();
      if (mirror) { ctx.translate(720, 0); ctx.scale(-1, 1); }
      // Inlaid stems follow the corners and meet at the centre of both rails.
      for (const offset of [0, 7]) {
        cut([[360,61-offset],[132,61-offset],[88-offset,105],[88-offset,855],[132,899+offset],[360,899+offset]]);
      }
      for (let y=145; y<875; y+=46) {
        cut([[57,y-17],[82,y],[102,y-14]]);
        cut([[82,y+7],[94,y+18],[82,y+29],[70,y+18],[82,y+7]]);
      }
      for (const y of [92,868]) {
        ctx.save();
        ctx.translate(125,y);
        if (y>480) ctx.scale(1,-1);
        const seat = [[-56,-4],[-27,-35],[22,-35],[43,-15],[-3,-15],[-18,0],[-18,51],[-42,27]];
        facet(ctx, seat, '#171827');
        stroke(ctx, seat, edgeInk, 2);
        for(const r of [25,19,13]) cut([[-44,3],[-44,-r+13],[-31,-r],[-8,-r]]);
        ctx.restore();
      }
      for(const y of [231,480,729]) {
        const border = [[103,y-41],[103,y+41],[65,y+14],[65,y-14]];
        facet(ctx,border,alloy);
        stroke(ctx,border,'#090a12',2);
        facet(ctx,[[101,y-31],[101,y+31],[72,y+10],[72,y-10]],'#131626');
        facet(ctx,[[78,y],[88,y-13],[98,y],[88,y+13]],edgeInk);
        facet(ctx,[[78,y],[88,y-13],[88,y+13]],'#796341');
        pin(ctx,88,y);
        stroke(ctx,[[100,y-36],[100,y+36]],edgeInk,2);
      }
      // Fine sunray engraving flanks the title without crossing the label.
      ctx.save();
      ctx.globalAlpha = .27;
      for (let i=0;i<13;i++) {
        const y=112+i*8;
        stroke(ctx,[[112,y],[205-Math.abs(6-i)*9,158+(i-6)*3]],trim,1.3);
      }
      ctx.restore();
      ctx.restore();
    }
    for (const y of [67,893]) {
      const diamond = [[320,y],[360,y-13],[400,y],[360,y+13]];
      facet(ctx,diamond,'#101425');
      stroke(ctx,diamond,edgeInk,2);
      for (let i=-2;i<=2;i++) pin(ctx,360+i*11,y);
    }
  }

  function paintCollectionFrame(ctx, { element, edgeInk = '#cad5ed', dividerY, emblem, ledger } = {}) {
    const [trim, svg] = ENGRAVING[element] || ENGRAVING.neutral;
    ctx.save();
    try {
      ctx.lineJoin = 'miter'; ctx.lineCap = 'butt';
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1; ctx.shadowColor = 'transparent';
      engravedStock(ctx, trim, edgeInk);
      prismRail(ctx, trim, edgeInk);
      if (ledger) ledgerEdge(ctx, ledger, trim);
      if (Number.isFinite(dividerY)) cornice(ctx, dividerY, emblem);
      corners(ctx, trim, svg);
    } finally { ctx.restore(); }
  }

  const api = { paintCollectionFrame };
  root.SGM_CARD_BACK_FRAME = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

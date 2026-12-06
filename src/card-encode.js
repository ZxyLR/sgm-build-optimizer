/* Build-card encoder.
 * Keeps the render loop off the main thread as much as `canvas.toBlob` allows,
 * and shrinks the bitmap only when the requested byte budget cannot be met.
 */
(function (global) {
  'use strict';

  const MAX_SHRINK_STEPS = 10;
  const MIN_SCALE = 0.35;

  function toBlob(canvas, mime, quality) {
    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob(blob => {
          if (blob) resolve(blob);
          else reject(new Error('浏览器无法生成图片数据。'));
        }, mime, quality);
      } catch (error) {
        reject(error);
      }
    });
  }

  function scaledCanvas(source, scale) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  async function encodeBuildCard(source, options = {}) {
    if (!source || typeof source.toBlob !== 'function') {
      throw new Error('没有可编码的配装卡画布。');
    }
    const mime = options.mime === 'image/jpeg' ? 'image/jpeg' : 'image/png';
    const limit = Number.isFinite(options.maxBytes) && options.maxBytes > 0
      ? options.maxBytes
      : Infinity;
    let canvas = source;
    let blob;

    if (mime === 'image/jpeg') {
      for (const quality of [0.92, 0.86, 0.8, 0.74, 0.68, 0.62]) {
        blob = await toBlob(canvas, mime, quality);
        if (blob.size <= limit) return blob;
      }
    } else {
      blob = await toBlob(canvas, mime);
      if (blob.size <= limit) return blob;
    }

    // Last resort: keep the composition but lower the pixel budget.
    let scale = 0.9;
    for (let step = 0; step < MAX_SHRINK_STEPS && scale >= MIN_SCALE; step++, scale -= 0.1) {
      canvas = scaledCanvas(source, scale);
      blob = await toBlob(canvas, mime, mime === 'image/jpeg' ? 0.72 : undefined);
      if (blob.size <= limit) return blob;
    }
    return blob;
  }

  global.encodeBuildCard = encodeBuildCard;
})(window);

async function encodeBuildCard(canvas, { mime, maxBytes = Infinity }) {
  const jpeg = mime === 'image/jpeg';
  const format = jpeg ? 'JPG' : 'PNG';
  const quality = jpeg ? 0.92 : undefined;

  async function encode(source, compression) {
    const blob = await new Promise(resolve => source.toBlob(resolve, mime, compression));
    if (!blob?.size || blob.type !== mime) throw new Error(`浏览器无法生成 ${format}。`);
    return blob;
  }

  let blob = await encode(canvas, quality);
  if (blob.size <= maxBytes) return blob;

  // Keep the original dimensions when a mild quality adjustment is enough.
  const smallerQuality = jpeg ? 0.84 : undefined;
  if (jpeg) {
    blob = await encode(canvas, smallerQuality);
    if (blob.size <= maxBytes) return blob;
  }

  // Estimate the next size from the encoded area and resample from the original.
  const resized = canvas.ownerDocument.createElement('canvas');
  const threeByFour = canvas.width * 4 === canvas.height * 3;
  let scale = 1;
  let previousWidth = canvas.width;
  let previousHeight = canvas.height;
  for (let attempt = 0; attempt < 4; attempt++) {
    scale *= Math.min(0.94, 0.97 * Math.sqrt(maxBytes / blob.size));
    const width = threeByFour ? Math.max(3, 3 * Math.floor(canvas.width * scale / 3))
      : Math.max(1, Math.round(canvas.width * scale));
    const height = threeByFour ? width / 3 * 4 : Math.max(1, Math.round(canvas.height * scale));
    if (width === previousWidth && height === previousHeight) break;
    previousWidth = resized.width = width;
    previousHeight = resized.height = height;
    const ctx = resized.getContext('2d', { alpha: !jpeg });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, 0, 0, width, height);
    blob = await encode(resized, smallerQuality);
    if (blob.size <= maxBytes) return blob;
  }

  throw new Error('图片超过大小上限，请选择更低画质后重试。');
}

if (typeof module !== 'undefined') module.exports = encodeBuildCard;

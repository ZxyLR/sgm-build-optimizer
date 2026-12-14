// One local appearance per fighter. No solver input or loadout is stored here.
(() => {
  'use strict';
  const elements = ['light','dark','fire','water','wind','neutral'];
  const bounded = (v, low, high, fallback) =>
    Number.isFinite(v) ? Math.min(high,Math.max(low,v)) : fallback;
  function clean(value = {}) {
    const label = s => typeof s === 'string' ? [...s.trim()].slice(0,32).join('') : '';
    return {
      name:label(value.name), character:label(value.character),
      score: Math.round(bounded(value.score,0,999999,0)),
      energy: Math.round(bounded(value.energy,0,10,0)),
      tier:Math.round(bounded(value.tier,0,3,3)), level:Math.round(bounded(value.level,1,60,60)),
      element:elements.includes(value.element) ? value.element : '',
      edge:['gemini','astrolabe','sakura','cyber'].includes(value.edge) ? value.edge : 'gemini',
      x:bounded(value.x,-80,80,0), y:bounded(value.y,-80,80,0),
      zoom:bounded(value.zoom,25,250,100), angle:bounded(value.angle,-180,180,0),
      frame:['inside','over'].includes(value.frame) ? value.frame : 'auto',
      blank:value.blank === true,
      photo:value.photo instanceof Blob && value.photo.type==='image/png' && value.photo.size<=5*1024*1024
        ? value.photo : null,
    };
  }

  // Use a separate database so artwork cannot crowd out localStorage builds.
  function access(id, value) {
    return new Promise((resolve,reject) => {
      const open = indexedDB.open('sgm-card-designs',1);
      open.onupgradeneeded = () => open.result.createObjectStore('designs');
      open.onerror = () => reject(open.error);
      open.onblocked = () => reject(Error('Database unavailable'));
      open.onsuccess = () => {
        const db = open.result;
        try {
          const tx = db.transaction('designs',value===undefined?'readonly':'readwrite');
          const store = tx.objectStore('designs');
          const request = value===undefined ? store.get(id) : value===null ? store.delete(id) : store.put(clean(value),id);
          tx.oncomplete = () => resolve(request.result);
          tx.onabort = () => reject(tx.error);
        } catch (error) { reject(error); }
        finally { db.close(); }
      };
    });
  }

  // Saved variant IDs only. Used by the card designer's "custom only" filter;
  // an unavailable or empty database resolves to an empty list.
  function listIds() {
    return new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') return resolve([]);
      let open;
      try { open = indexedDB.open('sgm-card-designs',1); } catch { return resolve([]); }
      open.onupgradeneeded = () => open.result.createObjectStore('designs');
      open.onerror = () => resolve([]);
      open.onblocked = () => resolve([]);
      open.onsuccess = () => {
        const db = open.result;
        try {
          const tx = db.transaction('designs','readonly');
          const request = tx.objectStore('designs').getAllKeys();
          request.onsuccess = () => resolve((request.result || []).map(String));
          request.onerror = () => resolve([]);
        } catch { resolve([]); }
        finally { db.close(); }
      };
    });
  }

  async function decode(blob) {
    const image = new Image();
    const url = URL.createObjectURL(blob);
    try { image.src=url; await image.decode(); return image; }
    finally { URL.revokeObjectURL(url); }
  }
  async function read(id) {
    const saved = await access(id);
    if (!saved) return null;
    const design = clean(saved);
    if (design.photo) design.image = await decode(design.photo);
    return design;
  }

  async function importArt(file) {
    if (!file || file.size > 12*1024*1024) throw Error('请选择小于 12 MB 的图片');
    const bytes = new Uint8Array(await file.slice(0,12).arrayBuffer());
    const tag = String.fromCharCode(...bytes);
    if (!(tag.startsWith('\x89PNG\r\n\x1a\n') || tag.startsWith('\xff\xd8\xff') ||
      (tag.startsWith('RIFF') && tag.endsWith('WEBP')))) throw Error('请选择 PNG、JPEG 或 WebP 图片');
    const src = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    try {
      const ratio = Math.min(1,1024/Math.max(src.width,src.height));
      canvas.width = Math.max(1,Math.round(src.width*ratio));
      canvas.height = Math.max(1,Math.round(src.height*ratio));
      canvas.getContext('2d').drawImage(src,0,0,canvas.width,canvas.height);
      const photo = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
      if (!photo) throw Error('无法处理这张图片');
      return {photo,image:await decode(photo)};
    } finally { src.close(); canvas.width=canvas.height=0; }
  }

  function transform(ctx,design,cx,cy,size) {
    ctx.translate(cx+size*design.x/100,cy+size*design.y/100);
    ctx.rotate(design.angle*Math.PI/180);
    ctx.scale(design.zoom/100,design.zoom/100);
    ctx.translate(-cx,-cy);
  }
  function draw(ctx,image,cx,cy,size) {
    const scale = size/Math.max(image.naturalWidth,image.naturalHeight);
    const w = image.naturalWidth*scale, h = image.naturalHeight*scale;
    ctx.drawImage(image,cx-w/2,cy-h/2,w,h);
  }

  const api = {clean,read,save:access,listIds,importArt,transform,draw};
  if (typeof module !== 'undefined') module.exports=api;
  else window.SGM_CARD_DESIGN=api;
})();

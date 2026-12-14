import {GIFEncoder, quantize, applyPalette} from './vendor/gifenc.mjs';

// Request one frame at a time. Only the four small palette samples and the
// compressed output survive across frames. A shared palette avoids flicker.
const gif = GIFEncoder();
const keys = [0, .29, .51, .74];
const samples = new Uint8Array(4 * 120 * 160 * keys.length);
let palette, index = 0, key = 0;
const count = 64;

self.onmessage = ({data:{pixels}}) => {
  const width=360, height=480;
  // WebGL starts at the bottom and has premultiplied coverage. Resolve it on
  // the same dark stock on every frame to avoid one-bit transparency halos.
  const rgba = new Uint8Array(pixels.length);
  for (let y=0;y<height;y++) {
    const shade = Math.round(8*Math.sin(Math.PI*y/height));
    for (let x=0;x<width;x++) {
      const i = ((height-1-y)*width+x)*4, j=(y*width+x)*4;
      const gap = 1-pixels[i+3]/255;
      rgba[j]=pixels[i]+(18+shade)*gap;
      rgba[j+1]=pixels[i+1]+(20+shade)*gap;
      rgba[j+2]=pixels[i+2]+(28+shade)*gap;
      rgba[j+3]=255;
    }
  }
  if (!palette) {
    let pos=key*120*160*4;
    for (let y=1;y<height;y+=3) for (let x=1;x<width;x+=3) {
      const start=(y*width+x)*4;
      samples.set(rgba.subarray(start,start+4),pos);
      pos+=4;
    }
    if (++key < keys.length) return self.postMessage({t:keys[key]});
    palette=quantize(samples,256,{format:'rgb444'});
  } else {
    const mapped=applyPalette(rgba,palette);
    gif.writeFrame(mapped,width,height,{palette:index===0 ? palette : null,delay:50,repeat:0});
    if (++index===count) {
      gif.finish();
      const bytes=gif.bytesView();
      self.postMessage({bytes},[bytes.buffer]);
      return;
    }
  }
  self.postMessage({t:index/(count-1),progress:Math.round(100*index/count)});
};
self.postMessage({t:keys[0]});

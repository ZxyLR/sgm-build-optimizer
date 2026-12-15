const { test } = require('node:test');
const assert = require('node:assert/strict');
const { writeNormals } = require('../src/semantic-normal.js');

test('semantic Q3 is unit-length OpenGL +Y and ignores unrelated height discontinuities', () => {
  const qW = 5, qH = 5, size = qW * qH;
  const sections = new Uint8Array(size).fill(1);
  // Image rows point DOWN, so a positive height ramp down the image
  // must be encoded with MORE green, not DirectX-style less green.
  const ramp = (x, y) => Float32Array.from({ length: size },
    (_, i) => .5 + x * (i % qW - 2) + y * (Math.floor(i / qW) - 2));
  const render = (depth, extra = {}) => writeNormals({
    qW, qH, depth, sections, strength: 720, ...extra,
  });
  const center = pixels => Array.from(pixels.subarray(48, 52));
  for (const [x,y] of [[.08,.09], [-.08,.09], [.08,-.09], [0,0]]) {
    const [r,g,b,a] = center(render(ramp(x,y)));
    assert.equal(a, 255);
    assert.equal(Math.sign(128-r), Math.sign(x));
    assert.equal(Math.sign(g-128), Math.sign(y));
    assert.ok(b > 128);
    const norm = Math.hypot(2*r/255-1,2*g/255-1,2*b/255-1);
    assert.ok(Math.abs(norm-1) < .008);
  }
  const flat = [128,128,255,255];
  const cliff = new Float32Array(size).fill(.2);
  for (let i = 0; i < size; ++i) if (i % qW > 2) cliff[i] = .9;
  assert.ok(center(render(cliff))[0] < 128);
  const alpha = Uint8Array.from(cliff, h => h < .5 ? 1 : 0);
  assert.deepEqual(center(render(cliff,{alpha})), flat, 'hidden pixels cannot affect the cutout');
  assert.deepEqual(center(render(cliff,{sections: Uint8Array.from(alpha, a => a+1)})), flat,
    'the background must not create a false cliff on the portrait');
  assert.deepEqual(center(render(cliff,{textGuard: new Uint8Array(size).fill(1)})), flat,
    'printed letters are not engraved as geometry');
});

const assert = require('node:assert/strict');
const test = require('node:test');
const encodeBuildCard = require('../src/card-encode.js');

function fixture(replies) {
  const encodes = [];
  const resamples = [];
  const canvas = { width: 1596, height: 1710, toBlob };
  canvas.ownerDocument = {
    createElement() {
      return {
        toBlob,
        getContext(kind, options) {
          assert.equal(kind, '2d');
          assert.deepEqual(options, { alpha: encodes[0].type === 'image/png' });
          return {
            drawImage(source, x, y, width, height) {
              assert.equal(source, canvas);
              resamples.push([x, y, width, height]);
            },
          };
        },
      };
    },
  };
  function toBlob(callback, type, quality) {
    const reply = replies.shift();
    assert.notEqual(reply, undefined, 'Unexpected extra encoding pass');
    encodes.push({ type, quality, width: this.width, height: this.height });
    queueMicrotask(() => callback(typeof reply === 'number' ? { size: reply, type } : reply));
  }
  return { canvas, encodes, resamples };
}

test('standard JPEG keeps its dimensions when the first encoding fits', async () => {
  const { canvas, encodes, resamples } = fixture([1_500_000]);
  const blob = await encodeBuildCard(canvas, { mime: 'image/jpeg', maxBytes: 1_500_000 });
  assert.equal(blob.size, 1_500_000);
  assert.deepEqual(encodes, [{ type: 'image/jpeg', quality: 0.92, width: 1596, height: 1710 }]);
  assert.deepEqual(resamples, []);
});

test('standard JPEG lowers encoding quality before changing resolution', async () => {
  const { canvas, encodes, resamples } = fixture([1_650_000, 1_450_000]);
  const blob = await encodeBuildCard(canvas, { mime: 'image/jpeg', maxBytes: 1_500_000 });
  assert.equal(blob.type, 'image/jpeg');
  assert.equal(blob.size, 1_450_000);
  assert.deepEqual(encodes.map(({ quality }) => quality), [0.92, 0.84]);
  assert.deepEqual(resamples, []);
});

test('oversized PNG is resized proportionally and encoded from the original', async () => {
  const { canvas, encodes, resamples } = fixture([8_800_000, 4_980_000]);
  canvas.width = 1440;
  canvas.height = 1920;
  const blob = await encodeBuildCard(canvas, { mime: 'image/png', maxBytes: 5_000_000 });
  assert.equal(blob.size, 4_980_000);
  assert.equal(encodes.length, 2);
  assert.ok(encodes.every(({ type }) => type === 'image/png'));
  const [[x, y, width, height]] = resamples;
  assert.equal(x, 0);
  assert.equal(y, 0);
  assert.ok(width < canvas.width);
  assert.equal(width * 4, height * 3);
});

test('a capped export never returns an oversized file', async () => {
  const { canvas, resamples } = fixture(Array(6).fill(2_250_000));
  await assert.rejects(encodeBuildCard(canvas, { mime: 'image/jpeg', maxBytes: 1_500_000 }), /超过大小上限/);
  assert.equal(resamples.length, 4);
  for (let i = 1; i < resamples.length; i++) assert.ok(resamples[i][2] < resamples[i - 1][2]);
});

test('invalid encoder output is rejected instead of changing file format silently', async () => {
  for (const reply of [null, { type: 'image/png', size: 700_000 }]) {
    const { canvas } = fixture([reply]);
    await assert.rejects(encodeBuildCard(canvas, { mime: 'image/jpeg', maxBytes: 1_500_000 }), /无法生成 JPG/);
  }
});

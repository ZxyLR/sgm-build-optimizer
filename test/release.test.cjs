const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const moduleUrl = pathToFileURL(path.resolve(__dirname, '../scripts/release.mjs')).href;

test('release bumps asset query, service worker cache, and package patch together', async () => {
  const { nextRelease } = await import(moduleUrl);
  const next = nextRelease({
    packageVersion: '57.0.0',
    html: '<script src="./src/app.js?v=20261208-v57"></script><link href="styles.css?v=20261208-v57">',
    sw: "const CACHE_NAME = CACHE_PREFIX + 'v57';",
    now: new Date(2026, 11, 9),
  });
  assert.equal(next.version, '20261209-v58');
  assert.equal(next.packageVersion, '57.0.1');
  assert.match(next.html, /\?v=20261209-v58/g);
  assert.doesNotMatch(next.html, /20261208-v57/);
  assert.match(next.sw, /'v58'/);
});

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const ROOT = path.resolve(__dirname, '..');

function readText(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function loadVariants() {
  const src = readText('data/variants.js');
  return new Function(`${src}; return VARIANTS;`)();
}

test('all JS modules and sw.js parse without syntax errors', () => {
  const jsFiles = fs.readdirSync(path.join(ROOT, 'src'))
    .filter(f => f.endsWith('.js'))
    .map(f => path.join('src', f))
    .concat(['sw.js', 'data/variants.js']);
  for (const rel of jsFiles) {
    assert.doesNotThrow(() => new vm.Script(readText(rel), { filename: rel }), `Syntax error in ${rel}`);
  }
});

test('all HTML local stylesheet/script references and sw.js CORE_ASSETS exist on disk', () => {
  for (const page of ['index.html', 'modifiers.html', 'raid.html']) {
    const html = readText(page);
    const refs = [...html.matchAll(/(?:src|href)="(\.\/[^"?#]+|[^":#?]+\.(?:css|js|json))"/g)].map(m => m[1]);
    for (const ref of refs) {
      const clean = ref.replace(/^\.\//, '');
      assert.ok(fs.existsSync(path.join(ROOT, clean)), `${page} references missing local file: ${ref}`);
    }
  }
  const sw = readText('sw.js');
  const coreMatch = sw.match(/const CORE_ASSETS = \[([\s\S]*?)\];/);
  assert.ok(coreMatch, 'sw.js must define CORE_ASSETS');
  const assets = [...coreMatch[1].matchAll(/'([^']+)'/g)].map(m => m[1]).filter(a => a !== './');
  for (const asset of assets) {
    const clean = asset.replace(/^\.\//, '');
    assert.ok(fs.existsSync(path.join(ROOT, clean)), `sw.js CORE_ASSETS references missing file: ${asset}`);
  }
});

test('every move icon in data/moves.json exists in data/icons/', () => {
  const moves = JSON.parse(readText('data/moves.json'));
  const missing = [];
  for (const [id, m] of Object.entries(moves)) {
    if (!m.icon || !fs.existsSync(path.join(ROOT, 'data/icons', m.icon))) {
      missing.push(`${id}:${m.icon || '(none)'}`);
    }
  }
  assert.deepEqual(missing, [], `Missing move icons: ${missing.join(', ')}`);
});

test('every variant has a valid element and either a portrait PNG or explicit PORTRAIT_MISSING entry', () => {
  const variants = loadVariants();
  const validElements = new Set(['water', 'wind', 'fire', 'light', 'dark', 'neutral']);
  const cardSrc = readText('src/card.js');
  const missingSetMatch = cardSrc.match(/PORTRAIT_MISSING\s*=\s*new Set\(\[([\s\S]*?)\]\)/);
  const declaredMissing = new Set(
    missingSetMatch ? [...missingSetMatch[1].matchAll(/'([^']+)'/g)].map(m => m[1]) : []
  );

  const badElement = [];
  const undeclaredMissing = [];
  for (const v of variants) {
    if (!validElements.has(v.element)) badElement.push(`${v.ch}/${v.id}:${v.element}`);
    const key = `${v.ch}/${v.id}`;
    const hasPortrait = fs.existsSync(path.join(ROOT, 'data/art/portraits', v.ch, `${v.id}.png`));
    if (!hasPortrait && !declaredMissing.has(key)) undeclaredMissing.push(key);
  }
  assert.deepEqual(badElement, [], `Invalid/missing variant elements: ${badElement.join(', ')}`);
  assert.deepEqual(undeclaredMissing, [], `Undeclared missing portraits: ${undeclaredMissing.join(', ')}`);
});

test('all KIT_FILES referenced by src/card.js exist in data/art/card/', () => {
  const cardSrc = readText('src/card.js');
  const kitMatch = cardSrc.match(/const KIT_FILES = \{([\s\S]*?)\};/);
  assert.ok(kitMatch, 'src/card.js must define KIT_FILES');
  const files = [...kitMatch[1].matchAll(/'([^']+\.(?:png|webp))'/g)].map(m => m[1]);
  const missing = files.filter(f => !fs.existsSync(path.join(ROOT, 'data/art/card', f)));
  assert.deepEqual(missing, [], `Missing card kit sprites: ${missing.join(', ')}`);
});

test('no unreferenced dead JS modules remain in src/', () => {
  const htmlAll = ['index.html', 'modifiers.html', 'raid.html'].map(readText).join('\n');
  const testAll = fs.readdirSync(path.join(ROOT, 'test'))
    .map(f => readText(path.join('test', f))).join('\n');
  const combined = htmlAll + '\n' + testAll;
  const srcFiles = fs.readdirSync(path.join(ROOT, 'src')).filter(f => f.endsWith('.js'));
  const unreferenced = srcFiles.filter(f => !combined.includes(f));
  assert.deepEqual(unreferenced, [], `Unreferenced dead JS files in src/: ${unreferenced.join(', ')}`);
});

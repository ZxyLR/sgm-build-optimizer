const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const ROOT = path.resolve(__dirname, '..');

function readText(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

const APP_MODULES = ['src/app-state.js', 'src/app-moves.js', 'src/app-solver.js', 'src/app-presets.js',
  'src/app-ui.js', 'src/app-mobile.js', 'src/app-export.js', 'src/app.js'];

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
  for (const page of ['index.html', 'gallery.html', 'designer.html', 'modifiers.html']) {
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

test('all stat inputs honor the in-game caps', () => {
  const html = readText('index.html');
  assert.match(html, /id="reqCooldown"[^>]*max="50"/);
  assert.match(html, /id="reqTagCooldown"[^>]*max="50"/);
  assert.match(html, /id="ebTarget"[^>]*max="50"/);
  assert.match(html, /id="crCust"[^>]*max="100"/);
  assert.match(html, /id="inlineCrTarget"[^>]*max="100"/);
  assert.match(html, /id="reqMeter"[^>]*max="100"/);
  assert.match(html, /id="reqBlock"[^>]*max="100"/);
  assert.match(html, /特招冷却、换人冷却与元素增益总上限均为 50%/);
  assert.match(html, /暴击伤害上限 200%，暴击率、格挡效率、充条率上限 100%/);
  assert.match(readText('src/app-solver.js'), /cap: solverEngine\.CRIT_DAMAGE_CAP/);
  assert.match(readText('src/card-model.js'), /cap: CRIT_DAMAGE_CAP/);
});

test('app.js and relight-card.js stay split by responsibility with ordered loaders', () => {
  const index = readText('index.html');
  const appNames = APP_MODULES.map(rel => path.basename(rel));
  const positions = appNames.map(name => index.indexOf(`./src/${name}?v=`));
  positions.forEach((pos, i) => assert.ok(pos >= 0, `index.html must load ${appNames[i]}`));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions,
    'optimizer modules must load in dependency order');
  for (const rel of APP_MODULES) {
    const lines = readText(rel).split('\n').length;
    assert.ok(lines < 1200, `${rel} grew back into a monolith (${lines} lines)`);
  }
  assert.ok(readText('src/app.js').split('\n').length < 250, 'src/app.js should stay a small bootstrap orchestrator');

  const relightNames = ['relight-shaders.js', 'relight-pipeline.js', 'relight-card.js'];
  const designer = readText('designer.html');
  const relightPositions = relightNames.map(name => designer.indexOf(`./src/${name}?v=`));
  relightPositions.forEach((pos, i) => assert.ok(pos >= 0, `designer.html must load ${relightNames[i]}`));
  assert.deepEqual([...relightPositions].sort((a, b) => a - b), relightPositions,
    'relight scripts must load shaders → pipeline → component');
  const gallery = readText('src/gallery.js');
  const queue = relightNames.map(name => gallery.indexOf(`./src/${name}'`));
  queue.forEach((pos, i) => assert.ok(pos >= 0, `gallery lazy loader must include ${relightNames[i]}`));
  assert.deepEqual([...queue].sort((a, b) => a - b), queue,
    'gallery lazy queue must load shaders → pipeline → component');
  const sw = readText('sw.js');
  for (const name of [...appNames, ...relightNames]) {
    assert.ok(sw.includes(`./src/${name}`), `sw.js CORE_ASSETS must cache ${name}`);
  }
  assert.ok(readText('src/relight-shaders.js').includes('SGM_RELIGHT_SHADERS'));
  assert.ok(readText('src/relight-pipeline.js').includes('SGM_RELIGHT_PIPELINE'));
});

test('all HTML ?v= cache-busting tags match each other and sw.js CACHE_NAME', () => {
  const allTags = [];
  for (const page of ['index.html', 'gallery.html', 'designer.html', 'modifiers.html']) {
    const html = readText(page);
    let assets = 0;
    for (const [tag, name] of html.matchAll(/<(script|link)\b[^>]*>/gi)) {
      const attrs = Object.fromEntries(Array.from(
        tag.matchAll(/\s([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g),
        ([, key, double, single, bare]) => [key.toLowerCase(), double ?? single ?? bare]
      ));
      const ref = name.toLowerCase() === 'script' ? attrs.src
        : attrs.rel?.toLowerCase() === 'stylesheet' ? attrs.href : undefined;
      if (!ref || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(ref) || !/^[^?#]+\.(?:css|js)(?:[?#]|$)/i.test(ref)) continue;
      assert.match(ref, /^[^?#]+\?v=[^&#]+/, `${page} is missing a cache-busting version for ${ref}`);
      assets++;
    }
    const tags = Array.from(html.matchAll(/\?v=([^"&'#\s<>]+)/g), ([, tag]) => tag);
    assert.ok(assets > 0 && tags.length > 0, `${page} must have a versioned local asset`);
    allTags.push(...tags);
  }
  assert.equal(new Set(allTags).size, 1, `Mismatched cache-busting tags: ${[...new Set(allTags)].join(', ')}`);
  const version = allTags[0].match(/-v(\d+)$/);
  assert.ok(version, `Missing trailing version number in ${allTags[0]}`);
  assert.ok(readText('sw.js').includes(`const CACHE_NAME = CACHE_PREFIX + 'v${version[1]}';`),
    `sw.js CACHE_NAME must end in v${version[1]}`);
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

test('HD export frames and move icons exist for every exported asset', () => {
  const cardSrc = readText('src/card.js');
  const hdMatch = cardSrc.match(/const KIT_FILES_HD = \{([\s\S]*?)\};/);
  assert.ok(hdMatch, 'src/card.js must define KIT_FILES_HD');
  const frames = [...hdMatch[1].matchAll(/'([^']+\.(?:png|webp))'/g)].map(m => m[1]);
  const missingFrames = frames.filter(f => !fs.existsSync(path.join(ROOT, 'data/art/card', f)));
  assert.deepEqual(missingFrames, [], `Missing HD card frames: ${missingFrames.join(', ')}`);

  const moves = JSON.parse(readText('data/moves.json'));
  const missingIcons = [];
  for (const [id, m] of Object.entries(moves)) {
    if (!m.icon) {
      missingIcons.push(`${id}:(none)`);
      continue;
    }
    const hd = m.icon.replace(/\.png$/i, '.webp');
    if (!fs.existsSync(path.join(ROOT, 'data/icons-hd', hd))) missingIcons.push(`${id}:${hd}`);
  }
  assert.deepEqual(missingIcons, [], `Missing HD move icons: ${missingIcons.join(', ')}`);
});

test('export card omits slot point suffixes and the active-count label', () => {
  const cardSrc = readText('src/card.js');
  assert.doesNotMatch(cardSrc, /项生效/);
  assert.doesNotMatch(cardSrc, /isEN\(\) \? 'p' : '点'/);
});

test('no unreferenced dead JS modules remain in src/', () => {
  const htmlAll = ['index.html', 'gallery.html', 'designer.html', 'modifiers.html'].map(readText).join('\n');
  const testAll = fs.readdirSync(path.join(ROOT, 'test'))
    .map(f => readText(path.join('test', f))).join('\n');
  const combined = htmlAll + '\n' + testAll;
  const srcFiles = fs.readdirSync(path.join(ROOT, 'src')).filter(f => f.endsWith('.js'));
  const unreferenced = srcFiles.filter(f => !combined.includes(f));
  assert.deepEqual(unreferenced, [], `Unreferenced dead JS files in src/: ${unreferenced.join(', ')}`);
});

test('createSolverEngine.toString() executes standalone in an isolated Web Worker-like VM context', () => {
  const solverSrc = readText('src/solver.js');
  const hostCtx = vm.createContext({});
  vm.runInContext(solverSrc, hostCtx, { filename: 'src/solver.js' });
  const factorySource = hostCtx.createSolverEngine.toString();

  // Execute extracted createSolverEngine source with zero Node/outer globals, mirroring Blob Worker in src/app.js
  const workerCtx = vm.createContext({});
  const isolatedSolver = vm.runInContext(`(${factorySource})()`, workerCtx, { filename: 'worker-blob.js' });
  assert.equal(typeof isolatedSolver.solve, 'function');
  assert.equal(isolatedSolver.cooldownBase(true), 15);
  assert.equal(isolatedSolver.tagCooldownBase(true), 15);

  const moves = [
    { pts: [4, 7, 3], locks: [null, null, null] },
    { pts: [4, 5, 2], locks: [null, null, null] },
    { pts: [6, 5, 6], locks: [null, null, null] },
    { pts: [0, 3, 6], locks: [null, null, null] },
    { pts: [0, 7, 6], locks: [null, null, null] },
  ];
  const res = isolatedSolver.solve(moves, null, {
    objective: 'attack', mode: 'fixed', tree: true, baseAtk: 10_000,
    enemyDef: 50, pierceTarget: 50, crTarget: 100, reqCooldown: 20, reqTagCooldown: 9,
  });
  assert.ok(res && res.feasible && res.damage > 0 && res.cooldownPct >= 20 && res.tagCooldownPct >= 9);
});

test('fused loadout/optimizer UI contract and dead-code guardrails hold', () => {
  const indexHtml = readText('index.html');
  for (const requiredId of ['id="loadoutBar"', 'id="movesBox"', 'id="movesCatalog"', 'id="reqTagCooldown"', 'id="noCritRes"',
    'id="reqHp"', 'id="reqDef"', 'id="reqBlock"', 'id="defTarget"', 'id="defReqPierce"', 'id="defReqMeter"', 'id="defReqAtk"', 'id="defReqBlock"', 'id="treeSettings"', 'id="precision"', 'id="deadeye"', 'id="ebTarget"']) {
    assert.ok(indexHtml.includes(requiredId), `index.html must contain ${requiredId}`);
  }
  for (const removedId of ['id="loadoutPanel"', 'id="guideTabs"', 'id="comboPanel"', 'id="comboNew"', 'id="comboEditor"',
    'id="conditionTabs"', 'id="modeSettings"', 'id="mobileFighterStats"', 'id="useAccuracy"', 'id="accWrap"',
    'id="enemyDef"', 'id="enemyPierce"', 'id="enemyCR"', 'id="enemyCD"', 'id="deathMark"', 'id="useEB"',
    'id="combatAtk"', 'id="enrage"', 'data-condition-part', 'data-condition=']) {
    assert.ok(!indexHtml.includes(removedId), `index.html must not contain removed ${removedId}`);
  }

  const stylesCss = readText('styles.css');
  const mobileCss = readText('mobile-workspace.css');
  for (const deadSelector of ['.move-icon', '.scene-tabs', '#loadoutPanel', '#guideTabs', '.mobile-tabs',
    '#conditionTabs', '#modeSettings', '.attack-effects', '.opponent-settings']) {
    assert.ok(!stylesCss.includes(deadSelector), `styles.css must not contain dead selector ${deadSelector}`);
    assert.ok(!mobileCss.includes(deadSelector), `mobile-workspace.css must not contain dead selector ${deadSelector}`);
  }
  assert.ok(!mobileCss.includes('.mobile-inactive'), 'mobile-workspace.css must not contain dead .mobile-inactive');
  assert.ok(stylesCss.includes('.row5'), 'styles.css must define the five-column requirement row');
  assert.ok(mobileCss.includes('.tree-settings'), 'mobile-workspace.css must style the single-page tree block');

  const appSrc = APP_MODULES.map(readText).join('\n');
  assert.ok(!/function\s+moveIcon\b/.test(appSrc), 'src/app.js must not contain dead function moveIcon');
  assert.ok(!/\bconst\s+SCENE_NAMES\b/.test(appSrc), 'src/app.js must not contain dead SCENE_NAMES');

  const cardSrc = readText('src/card.js');
  assert.ok(!/\btintedFrameCache\b/.test(cardSrc), 'src/card.js must not contain dead tintedFrameCache');
  assert.ok(!/\bouterFrameCache\b/.test(cardSrc), 'src/card.js must not contain dead outerFrameCache');
});

test('all pages opt out of machine translation and expose the v50 interaction hooks', () => {
  for (const page of ['index.html', 'gallery.html', 'designer.html', 'modifiers.html']) {
    const html = readText(page);
    assert.ok(html.includes('translate="no"'), `${page} must contain translate="no"`);
    assert.ok(html.includes('content="notranslate"'), `${page} must contain content="notranslate"`);
  }
  const indexHtml = readText('index.html');
  for (const hook of ['id="varSearchClear"', 'id="exportGroupTabs"']) {
    assert.ok(indexHtml.includes(hook), `index.html must contain ${hook}`);
  }
});

test('merged codex and standalone card designer wiring holds', () => {
  const nav = readText('src/site-nav.js');
  const order = [...nav.matchAll(/\['(optimizer|gallery|designer|modifiers)',\s*'/g)].map(m => m[1]);
  assert.deepEqual(order, ['optimizer', 'gallery', 'modifiers', 'designer'],
    'site-nav routes must be optimizer, gallery, modifiers, designer in that order');

  const gallery = readText('gallery.html');
  for (const id of ['codexTabFighters', 'codexTabBosses', 'codexPaneFighters', 'codexPaneBosses']) {
    assert.ok(gallery.includes(`id="${id}"`), `gallery.html must contain ${id}`);
  }
  for (const id of ['stDesignFields', 'stDesignFile', 'stDesignApply', 'stOpenDesigner']) {
    assert.ok(!gallery.includes(`id="${id}"`), `gallery.html must no longer host ${id}`);
  }
  assert.ok(gallery.includes('id="iconTooltip"'), 'gallery.html must contain the fixed icon tooltip');
  assert.ok(gallery.includes('./src/raid-codex.js?v='), 'gallery.html must load src/raid-codex.js');

  const designer = readText('designer.html');
  for (const id of ['designerChar', 'ocVariantName', 'ocBaseAtk', 'ocBaseHp', 'ocTierRefs', 'ocMaxReadout',
    'stDesignFields', 'stDesignFile', 'studioRelight']) {
    assert.ok(designer.includes(`id="${id}"`), `designer.html must contain ${id}`);
  }
  for (const id of ['designerVariant', 'stBackGrid', 'stFS', 'stATK', 'stHP', 'stOpenDesigner']) {
    assert.ok(!designer.includes(`id="${id}"`), `designer.html must no longer contain ${id}`);
  }
  assert.ok(!gallery.includes('id="stBackGrid"'), 'the gallery back pane no longer offers an edge picker');
  assert.ok(designer.includes('./src/designer.js?v='), 'designer.html must load src/designer.js');

  for (const page of ['src/abilities.js', 'gallery.html', 'designer.html']) {
    assert.ok(!readText(page).includes('荣耀能力'), `${page} must not contain 荣耀能力`);
  }

  const raid = readText('raid.html');
  assert.ok(raid.includes('translate="no"'), 'raid.html must contain translate="no"');
  assert.ok(raid.includes('content="notranslate"'), 'raid.html must contain content="notranslate"');
  assert.ok(raid.includes('gallery.html'), 'raid.html must redirect to gallery.html');
  assert.match(raid, /searchParams\.set\('tab', 'raid'\)/, 'raid.html must request the raid tab');
  assert.ok(!raid.includes('id="jumpBar"'), 'raid.html must stay a redirect stub');
});

test('every page swaps a moon and a sun inside the icon-only theme button', () => {
  const css = readText('page-headings.css');
  assert.ok(css.includes('.compact-head #themeBtn{width:40px'), 'the theme button must be icon-only');
  assert.match(css, /:root:not\(\[data-theme="dark"\]\) \.compact-head \.theme-moon/);
  assert.match(css, /:root\[data-theme="dark"\] \.compact-head \.theme-sun/);
  assert.ok(!css.includes('#themeBtn::before'), 'the pseudo-element icons must be gone');
  for (const page of ['index.html', 'gallery.html', 'modifiers.html', 'designer.html']) {
    const html = readText(page);
    assert.match(html, /id="themeBtn"[^>]*aria-label="[^"]+"/, `${page} needs a default label on the theme button`);
    assert.match(html, /class="theme-icon theme-moon"/, `${page} must ship the moon`);
    assert.match(html, /class="theme-icon theme-sun"/, `${page} must ship the sun`);
    assert.ok(!/>深色模式</.test(html), `${page} must not print the theme label as text`);
  }
  for (const source of [...APP_MODULES, 'src/designer.js', 'src/gallery.js']) {
    assert.ok(!readText(source).includes('themeBtn.textContent'), `${source} must not overwrite the icons`);
  }
});


test('the studio keeps the card visible while the back and tools panes scroll', () => {
  const css = readText('studio-mobile.css');
  assert.ok(!/not\(\[data-studio-view="preview"\]\) #stWorkspacePreview\s*\{\s*display:\s*none/.test(css),
    'the preview must never be swapped out for a pane');
  const compact = css.match(/\[data-studio-view="back"\], \[data-studio-view="tools"\]\) #stWorkspacePreview \{([\s\S]*?)\}/);
  assert.ok(compact, 'back and tools share one compact preview strip');
  assert.match(compact[1], /position: sticky/, 'the strip must stay on screen while panes scroll');
  assert.match(compact[1], /grid-template-areas: "art" "actions"/, 'the strip keeps the card, not the stats');
  assert.match(css, /\[data-studio-view="back"\] \.studio-quick-actions \{ display: none; \}/,
    'the back pane already repeats flip and export');
});

test('the card-back tribute row reuses the export-card badge', () => {
  const gallery = readText('gallery.html');
  const i18n = readText('src/gallery-i18n.js');
  const label = gallery.match(/<label for="stBackEasterEgg">([\s\S]*?)<\/label>/);
  assert.ok(label, 'gallery.html must keep the tribute label');
  assert.ok(!gallery.includes('与导出卡一致'), 'the parenthetical must be gone');
  assert.match(label[1], /class="back-badge-icon" id="stBackBadge"/, 'the row must open with the badge mount');
  assert.match(label[1], /<\/span>致敬彩蛋$/, 'the badge leads the label text');
  assert.ok(gallery.includes('#stPaneBack .back-field label .back-badge-icon'), 'the badge needs its style');
  assert.ok(!gallery.includes('back-egg-icon'), 'the hand-drawn egg must be gone');
  assert.ok(i18n.includes("'致敬彩蛋': ['Tribute'"), 'the label needs translations under the trimmed key');
  assert.ok(!i18n.includes('致敬彩蛋（与导出卡一致）'), 'the old key must not linger');
});

test('every flagship 2×2 sheet exists as a 1440×1920 lossless RGBA sheet', () => {
  const gallery = readText('src/gallery.js');
  const block = gallery.match(/const BANANA_GBUFFER_MAP = \{([\s\S]*?)\n  \};/);
  assert.ok(block, 'gallery.js must define BANANA_GBUFFER_MAP');
  const entries = [...block[1].matchAll(/(\w+):\s*\{\s*src:\s*'([^']+)'/g)].map(([, id, src]) => ({ id, src }));
  assert.ok(entries.length >= 4, 'flagship registry lost entries');
  for (const { id, src } of entries) {
    const file = path.join(ROOT, src.replace(/^\.\//, ''));
    assert.ok(fs.existsSync(file), `${id} references a missing sheet: ${src}`);
    const buf = fs.readFileSync(file);
    if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
      assert.equal(buf.subarray(12, 16).toString('ascii'), 'VP8L', `${src} must be lossless WebP (VP8L)`);
      assert.equal(buf[20], 0x2f, `${src} missing VP8L signature byte`);
      const bits = buf.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      const hasAlpha = Boolean((bits >> 28) & 1);
      assert.deepEqual([width, height, hasAlpha], [1440, 1920, true], `${src} must stay a 1440×1920 lossless RGBA WebP`);
      assert.ok(buf.length > 300000, `${src} looks truncated: ${buf.length} bytes`);
    } else {
      assert.equal(buf.subarray(1, 4).toString('ascii'), 'PNG', `${src} is neither lossless WebP nor PNG`);
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      const colorType = buf[25];
      assert.deepEqual([width, height, colorType], [1440, 1920, 6], `${src} must stay a 1440×1920 RGBA sheet`);
      assert.ok(buf.length > 400000, `${src} looks truncated: ${buf.length} bytes`);
    }
  }
});

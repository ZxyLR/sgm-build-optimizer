/* Node-only checks for the merged codex navigation, the raid boss module and
   the standalone card designer API. No browser or Playwright required. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const ROOT = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/* ---------- tiny DOM shim ---------- */

const VOID = new Set(['img', 'input', 'br', 'hr', 'meta', 'link', 'source', 'area', 'base', 'col', 'embed', 'param', 'track', 'wbr']);

function camel(name) {
  return name.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

function parseAttrs(text) {
  const attrs = {};
  for (const m of text.matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  }
  return attrs;
}

class El {
  constructor(tag = 'div') {
    this.nodeType = 1;
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.attrs = new Map();
    this.dataset = {};
    this.id = '';
    this._classes = new Set();
    this._text = null;
    this._html = '';
    this.listeners = {};
  }
  set className(value) { this._classes = new Set(String(value || '').split(/\s+/).filter(Boolean)); }
  get className() { return [...this._classes].join(' '); }
  get classList() {
    const set = this._classes;
    return {
      add: (...names) => names.forEach(n => set.add(n)),
      remove: (...names) => names.forEach(n => set.delete(n)),
      contains: name => set.has(name),
      toggle: (name, force) => {
        const on = force === undefined ? !set.has(name) : !!force;
        if (on) set.add(name); else set.delete(name);
        return on;
      },
    };
  }
  append(...nodes) {
    for (const node of nodes) {
      if (!node || typeof node !== 'object') continue;
      node.parentElement = this;
      this.children.push(node);
    }
  }
  add(node) { this.append(node); }
  prepend(...nodes) {
    for (const node of nodes) if (node && typeof node === 'object') node.parentElement = this;
    this.children.unshift(...nodes);
  }
  appendChild(node) { this.append(node); return node; }
  replaceChildren(...nodes) { this.children = []; this._text = null; this.append(...nodes); }
  setAttribute(key, value) { this.attrs.set(String(key).toLowerCase(), String(value)); }
  getAttribute(key) { return this.attrs.has(String(key).toLowerCase()) ? this.attrs.get(String(key).toLowerCase()) : null; }
  hasAttribute(key) { return this.attrs.has(String(key).toLowerCase()); }
  removeAttribute(key) { this.attrs.delete(String(key).toLowerCase()); }
  focus() {}
  scrollIntoView() {}
  getBoundingClientRect() { return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  closest() { return null; }
  get textContent() {
    if (this._text != null) return this._text;
    return this.children.map(node => node.nodeType === 3 ? node.nodeValue : node.textContent).join('');
  }
  set textContent(value) { this._text = String(value); this.children = []; }
  get innerHTML() { return this._html; }
  set innerHTML(value) {
    this._html = String(value);
    this._text = null;
    this.children = parseHtml(this._html);
    for (const child of this.children) child.parentElement = this;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  querySelectorAll(selector) {
    const selectors = String(selector).split(',').map(s => s.trim()).filter(Boolean);
    const found = [];
    const walk = node => {
      for (const child of node.children) {
        if (child.nodeType !== 1) continue;
        if (selectors.some(sel => matches(child, sel))) found.push(child);
        walk(child);
      }
    };
    walk(this);
    return found;
  }
}

function matches(el, selector) {
  if (selector.startsWith('#')) return el.id === selector.slice(1);
  if (selector.startsWith('.')) return el._classes.has(selector.slice(1));
  if (selector.startsWith('[')) {
    const m = selector.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/);
    if (!m) return false;
    const key = m[1].toLowerCase();
    let value = el.attrs.get(key);
    if (value === undefined && key === 'class') value = el.className;
    if (value === undefined && key.startsWith('data-')) value = el.dataset[camel(key.slice(5))];
    return m[2] === undefined ? value !== undefined : value === m[2];
  }
  return el.tagName === selector.toUpperCase();
}

function parseHtml(html) {
  const root = [];
  const stack = [{ children: root }];
  const tagRe = /<(\/?)([a-zA-Z][\w-]*)((?:\s+[^<>]*?)?)(\/?)>/g;
  let lastIndex = 0;
  for (const m of html.matchAll(tagRe)) {
    const text = html.slice(lastIndex, m.index);
    if (text.trim()) stack[stack.length - 1].children.push({ nodeType: 3, nodeValue: text, textContent: text });
    lastIndex = m.index + m[0].length;
    const [, closing, rawTag, attrText, selfClose] = m;
    const tag = rawTag.toLowerCase();
    if (closing) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const el = new El(tag);
    for (const [key, value] of Object.entries(parseAttrs(attrText))) {
      if (key === 'class') el.className = value;
      else if (key === 'id') el.id = value;
      else if (key.startsWith('data-')) el.dataset[camel(key.slice(5))] = value;
      else el.attrs.set(key, value);
    }
    stack[stack.length - 1].children.push(el);
    if (!selfClose && !VOID.has(tag)) stack.push(el);
  }
  const tail = html.slice(lastIndex);
  if (tail.trim()) stack[stack.length - 1].children.push({ nodeType: 3, nodeValue: tail, textContent: tail });
  return root;
}

function makeDocument() {
  const registry = new Map();
  const documentElement = new El('html');
  documentElement.lang = 'zh-CN';
  return {
    documentElement,
    createElement: tag => new El(tag),
    createDocumentFragment: () => new El('fragment'),
    getElementById: id => registry.get(id) || null,
    querySelector: () => null,
    querySelectorAll: () => [],
    register(el) { if (el.id) registry.set(el.id, el); return el; },
  };
}

function makeContext({ search = '', hash = '', lang = 'zh-CN', doc = makeDocument() } = {}) {
  const listeners = {};
  const sandbox = {
    console,
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    Promise,
    document: doc,
    location: {
      search,
      hash,
      href: 'http://127.0.0.1/gallery.html' + search + hash,
    },
    history: { state: null, pushState() {}, replaceState() {} },
    localStorage: { getItem: () => null, setItem() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    MutationObserver: class { observe() {} disconnect() {} },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    Option: function Option(text, value) {
      const el = new El('option');
      el.textContent = text;
      el.value = String(value);
      return el;
    },
    fetch: async url => {
      const target = typeof url === 'string' ? url : url.pathname;
      const rel = decodeURIComponent(String(target).replace(/^.*?\/(?=(data|src|test)\/)/, ''));
      return {
        ok: true,
        status: 200,
        json: async () => JSON.parse(read(rel)),
      };
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.addEventListener = (type, fn) => { (listeners[type] ||= []).push(fn); };
  sandbox.dispatch = (type, event = {}) => (listeners[type] || []).forEach(fn => fn(event));
  sandbox.scrollTo = () => {};
  doc.documentElement.lang = lang;
  const context = vm.createContext(sandbox);
  return { sandbox, context, doc, dispatch: sandbox.dispatch };
}

/* ---------- site navigation ---------- */

function mountNav({ search, lang, page = 'gallery' }) {
  const doc = makeDocument();
  const nav = new El('nav');
  nav.id = 'siteNav';
  nav.dataset.page = page;
  doc.register(nav);
  const ctx = makeContext({ search, lang, doc });
  vm.runInContext(read('src/locales.js'), ctx.context, { filename: 'src/locales.js' });
  vm.runInContext(read('src/site-nav.js'), ctx.context, { filename: 'src/site-nav.js' });
  return { nav, ...ctx };
}

const tick = () => new Promise(resolve => setTimeout(resolve, 20));

test('site-nav renders the four codex routes with the designer last', async () => {
  const { nav } = mountNav({ search: '', lang: 'zh-CN' });
  const links = nav.children;
  assert.deepEqual(links.map(link => link.id), ['optimizerTab', 'galleryTab', 'modifiersTab', 'designerTab']);
  assert.equal(links[2].dataset.page, 'modifiers');
  assert.equal(links[3].dataset.page, 'designer');
  assert.equal(links[1].dataset.page, 'gallery');
  assert.equal(links[0].querySelector('.nav-full').textContent, '配点优化器');
  assert.equal(links[1].querySelector('.nav-full').textContent, '角色与首领图鉴');
  assert.equal(links[2].querySelector('.nav-full').textContent, '状态图鉴');
  assert.equal(links[3].querySelector('.nav-full').textContent, '自定义卡面');
  assert.equal(links[1].getAttribute('aria-current'), 'page');
  assert.equal(links[3].getAttribute('aria-current'), null);
  for (const link of links) assert.equal(link.querySelectorAll('path').length, 1, 'each route needs its icon path');
});

test('site-nav preserves ?lang=es on every codex link', () => {
  const { nav } = mountNav({ search: '?lang=es', lang: 'es' });
  const links = nav.children;
  assert.equal(links.length, 4);
  for (const link of links) {
    const url = new URL(link.href);
    assert.equal(url.searchParams.get('lang'), 'es', link.id);
  }
  assert.equal(new URL(links[1].href).pathname, '/gallery.html');
  assert.equal(new URL(links[2].href).pathname, '/modifiers.html');
  assert.equal(new URL(links[3].href).pathname, '/designer.html');
  assert.equal(links[1].querySelector('.nav-short').textContent, 'Códice');
  assert.equal(links[3].querySelector('.nav-full').textContent, 'Editor de carta');
});

test('site-nav localizes an async pack and keeps ?lang=ja across all four links', async () => {
  const { nav } = mountNav({ search: '?lang=ja', lang: 'ja' });
  await tick();
  const links = nav.children;
  assert.equal(links.length, 4);
  for (const link of links) assert.equal(new URL(link.href).searchParams.get('lang'), 'ja', link.id);
  assert.equal(links[1].querySelector('.nav-short').textContent, '図鑑');
  assert.equal(links[1].querySelector('.nav-full').textContent, 'ファイター＆ボス図鑑');
  assert.equal(links[3].querySelector('.nav-short').textContent, 'カード');
  assert.equal(links[3].querySelector('.nav-full').textContent, 'カスタムカード');
});

/* ---------- raid boss codex ---------- */

function mountRaid() {
  const doc = makeDocument();
  const root = new El('section');
  for (const id of ['jumpBar', 'jumpLabel', 'jumpList', 'board', 'raidContent', 'sourceLine', 'abilityLevelLine', 'updateLine', 'topLink']) {
    const el = new El('div');
    el.id = id;
    root.append(el);
  }
  root.querySelector('#board').innerHTML = '<div class="empty" id="loading">正在读取首领档案…</div>';
  const ctx = makeContext({ doc });
  vm.runInContext(read('src/locales.js'), ctx.context, { filename: 'src/locales.js' });
  const module = { exports: {} };
  ctx.sandbox.module = module;
  ctx.sandbox.exports = module.exports;
  vm.runInContext(read('src/raid-codex.js'), ctx.context, { filename: 'src/raid-codex.js' });
  const api = module.exports;
  return { root, api, ...ctx };
}

test('raid-codex exports STR, ELEM_META and create', () => {
  const { api } = mountRaid();
  assert.equal(typeof api.create, 'function');
  assert.deepEqual(Object.keys(api.STR), ['zh', 'en', 'es']);
  assert.deepEqual(Object.keys(api.ELEM_META), ['fire', 'wind', 'light']);
  for (const key of ['pageTitle', 'pageSub', 'title', 'jump', 'loading', 'source', 'update', 'order']) {
    assert.ok(key in api.STR.es, 'missing es key ' + key);
  }
});

test('raid-codex renders all three bosses in zh, en, es and ja', async () => {
  const { root, api, sandbox } = mountRaid();
  let lang = 'zh';
  const codex = api.create(root, { getLang: () => lang, getTheme: () => 'light' });
  await codex.ensureLoaded();
  const board = root.querySelector('#board');
  const jump = root.querySelector('#jumpList');
  assert.equal(root.querySelectorAll('.boss').length, 3);
  assert.equal(jump.children.length, 3);
  assert.deepEqual(jump.children.map(button => button.dataset.jump), ['crittyKitty', 'elizaRaidBoss', 'goku']);
  assert.match(board.innerHTML, /暴击喵/);
  assert.match(board.innerHTML, /末日陈述者/);
  assert.match(board.innerHTML, /不朽者战士/);
  assert.equal(root.querySelector('#jumpLabel').textContent, '快速定位');
  assert.equal(root.querySelector('#sourceLine').innerHTML.includes('Krazete/sgm'), true);

  lang = 'en';
  codex.renderAll();
  assert.match(board.innerHTML, /Critty Kitty/);
  assert.match(board.innerHTML, /Doomsayer/);
  assert.match(board.innerHTML, /Undying Warrior/);
  assert.equal(root.querySelector('#jumpLabel').textContent, 'Jump to');

  lang = 'es';
  codex.renderAll();
  assert.match(board.innerHTML, /Gatita Crítica/);
  assert.match(board.innerHTML, /Profeta de la ruina/);
  assert.equal(root.querySelector('#jumpLabel').textContent, 'Ir a');

  await sandbox.window.SGM_LOCALES.load('ja');
  lang = 'ja';
  codex.renderAll();
  assert.match(board.innerHTML, /クリッティ・キティ/);
  assert.match(board.innerHTML, /不死身の戦士/);
  assert.equal(root.querySelector('#jumpLabel').textContent, 'クイック移動');
});

test('raid-codex switches currentBoss to goku and responds to a language change', async () => {
  const { root, api } = mountRaid();
  let lang = 'zh';
  const codex = api.create(root, { getLang: () => lang, getTheme: () => 'dark' });
  await codex.ensureLoaded();
  const jump = root.querySelector('#jumpList');
  const goku = root.querySelector('#boss-goku');
  assert.ok(root.querySelector('#boss-crittyKitty').classList.contains('current-boss'));

  codex.selectBoss('goku');
  assert.ok(goku.classList.contains('current-boss'));
  assert.equal(root.querySelector('#boss-crittyKitty').classList.contains('current-boss'), false);
  assert.equal(jump.children.find(button => button.dataset.jump === 'goku').getAttribute('aria-pressed'), 'true');
  assert.equal(jump.children.find(button => button.dataset.jump === 'crittyKitty').getAttribute('aria-pressed'), 'false');

  lang = 'en';
  codex.renderAll();
  assert.ok(root.querySelector('#boss-goku').classList.contains('current-boss'), 'selection survives a language change');
  assert.equal(codex.getCurrentBoss(), 'goku');
  const meta = codex.getMeta();
  assert.equal(meta.pageTitle, 'Raid Boss Codex');
  assert.match(meta.title, /Raid Boss Codex/);
  assert.equal(codex.getBossTitle().pageSub, meta.pageSub);
  assert.equal(root.dataset.theme, 'dark');
});

/* ---------- v142 compact card-back pane, clean stage and cross-page flow ---------- */

test('gallery card-back pane offers a build picker and an always-open style section', () => {
  const gallery = read('gallery.html');
  for (const removed of ['id="stBackSlotList"', 'id="stBtnSyncOpt"', 'id="stBackMovesTitle"', 'studio-back-moves', 'back-status-row']) {
    assert.ok(!gallery.includes(removed), `gallery.html must no longer contain ${removed}`);
  }
  for (const id of ['stBackBuildList', 'stBackBuildSection', 'stBackStyleSection', 'stBackGoOptimize', 'stBackSourceLabel']) {
    assert.ok(gallery.includes(`id="${id}"`), `gallery.html must contain ${id}`);
  }
  assert.match(gallery, /id="stBackTitle"[^>]*>卡背方案与样式</);
  assert.match(gallery, /data-studio-view="back"[\s\S]{0,220}<span>卡背<\/span>/);
  assert.match(gallery, /id="stBackBuildList"[^>]*role="listbox"/);
  assert.ok(!gallery.includes('studio-fold-content'), 'the style section must stay open, not folded');
  assert.ok(gallery.includes('font-display: swap'), 'gallery.html must not block on the plaque font');
  assert.ok(!gallery.includes('font-display: block'));
  assert.match(gallery, /<div class="stage-pill" id="stStatusPill" role="status" hidden><\/div>/);
});

test('designer keeps a clean stage and never blocks first paint on the plaque font', () => {
  const designer = read('designer.html');
  assert.ok(designer.includes('font-display: swap'));
  assert.ok(!designer.includes('font-display: block'));
  assert.match(designer, /<div class="stage-pill" id="stStatusPill" role="status" hidden><\/div>/);
});

test('the optimizer exposes both codex cross-links and boots the mobile viewport synchronously', () => {
  const indexHtml = read('index.html');
  assert.match(indexHtml, /<a class="action fighter-codex-btn" id="openVariantGallery" href="\.\/gallery\.html">角色图鉴<\/a>/);
  assert.match(indexHtml, /<a class="action mobile-codex-btn" id="mobileVariantGallery" href="\.\/gallery\.html"[^>]*>/);
  assert.ok(indexHtml.includes('<span>图鉴</span>'));
  assert.match(indexHtml, /<body class="home-page notranslate" translate="no">\s*<script>[\s\S]*?mobile-screen[\s\S]*?--app-vh[\s\S]*?<\/script>/);
  assert.match(read('navigation.css'), /height:var\(--app-vh,100dvh\)/);

  const app = ['src/app-state.js', 'src/app-moves.js', 'src/app-solver.js', 'src/app-presets.js',
    'src/app-ui.js', 'src/app-mobile.js', 'src/app-export.js', 'src/app.js'].map(read).join('\n');
  for (const hook of ['syncMobileViewport', "getItem('sgm_last_variant')", 'updateVariantCrossLinks', 'saveNavDraft']) {
    assert.ok(app.includes(hook), `src/app.js must contain ${hook}`);
  }
  assert.match(app, /requestedVariant \|\| document\.body\.dataset\.page === 'guide'/);
  assert.match(app, /visualViewport\?\.addEventListener\('resize', syncMobileViewport\)/);
});

test('the gallery prints exact fighter scores and the designer computes OC max stats', () => {
  const gallery = read('src/gallery.js');
  assert.ok(!gallery.includes('fsCompact'), 'src/gallery.js must not print the compact score twice');
  assert.match(gallery, /tile-fs">FS \$\{stats\.fsExact\}/);
  assert.match(gallery, /<div class="tile-head">[\s\S]*<div class="tile-stats">/);
  assert.match(gallery, /tile-atk"><b>ATK<\/b>\$\{stats\.atk\.toLocaleString\('en-US'\)\}/);
  assert.match(gallery, /tile-hp"><b>HP<\/b>\$\{stats\.hp\.toLocaleString\('en-US'\)\}/);
  assert.ok(gallery.includes("sessionStorage.setItem('sgm_last_variant'"), 'gallery.js must remember the last variant');

  const designer = read('src/designer.js');
  assert.ok(!designer.includes('fsCompact'), 'src/designer.js must not print the compact score');
  assert.ok(designer.includes('ocMaxFs'), 'designer.js must fill the max fighter score readout');
  assert.ok(designer.includes('isVariantDiamondBase: false'), 'OC cards evolve from white-board stats');
  assert.ok(designer.includes('blank: true'), 'the default portrait must stay blank');
  assert.ok(!designer.includes("$('stFS')"), 'the OC creator has no official FS stat strip');
});

test('the gallery paints tiles immediately and warms sibling pages once per session', () => {
  const gallery = read('src/gallery.js');
  assert.match(gallery, /renderGrid\(\);\s*const deepLink/, 'the grid must render before the font resolves');
  assert.match(gallery, /PAINT_CONCURRENCY = 3/);
  assert.ok(gallery.includes('refreshPaintedTiles'));
  const nav = read('src/site-nav.js');
  assert.ok(nav.includes('requestIdleCallback(prefetchSiblings, { timeout: 2500 })'));
  assert.ok(nav.includes("setTimeout(prefetchSiblings, 1400)"));
  assert.ok(nav.includes("fetch(target, { priority: 'low' })"));
});

/* ---------- v143 gallery totems, 天元技 and OC creator ---------- */

function mountAbilities() {
  const doc = makeDocument();
  const dialog = new El('dialog');
  const list = new El('div');
  list.id = 'stAbilityList';
  const heading = new El('h3');
  heading.id = 'stAbilitiesTitle';
  const ma = new El('input');
  ma.id = 'stSlMA';
  ma.max = '11';
  ma.value = '11';
  const pa = new El('input');
  pa.id = 'stSlPA';
  pa.max = '100';
  pa.value = '100';
  dialog.append(list, heading, ma, pa);
  for (const el of [list, heading, ma, pa]) doc.register(el);
  const ctx = makeContext({ doc });
  ctx.sandbox.SGM_LOCALES = { langTag: lang => lang === 'zh' ? 'zh-CN' : lang };
  const module = { exports: {} };
  ctx.sandbox.module = module;
  ctx.sandbox.exports = module.exports;
  vm.runInContext(read('src/abilities.js'), ctx.context, { filename: 'src/abilities.js' });
  return { dialog, list, api: module.exports };
}

test('v143 abilities rename 天元技 and fold MA, PA and CA by default', async () => {
  const { dialog, list, api } = mountAbilities();
  assert.equal(api.labels.zh[3], '天元技');
  const view = api.create(dialog);
  await view.open({ id: 'unholy', ch: 'bd' }, 'zh');
  const articles = list.querySelectorAll('article');
  assert.deepEqual(articles.map(a => a.dataset.ability), ['SA', 'MA', 'PA', 'CA']);
  const ca = articles[3];
  assert.ok(ca.className.split(' ').includes('ability-ca'), 'CA needs the compact article class');
  const fold = ca.querySelector('details');
  assert.ok(fold, 'CA must use a details fold');
  assert.equal(fold.className, 'ability-fold');
  assert.equal(fold.hasAttribute('open'), false, 'CA fold starts closed');
  const summary = fold.querySelector('summary');
  assert.equal(summary.className, 'ability-fold-summary');
  assert.match(summary.textContent, /CA · 角色能力/);
  assert.ok(summary.querySelector('div'));
  assert.ok(fold.querySelector('.ability-effects'));
  for (const [index, type, label] of [[1, 'MA', '天元技'], [2, 'PA', '威望能力']]) {
    const card = articles[index];
    assert.ok(card.className.split(' ').includes('ability-folded'), type + ' needs the compact article class');
    const detail = card.querySelector('details');
    assert.equal(detail.className, 'ability-fold', type + ' must use a details fold');
    assert.equal(detail.hasAttribute('open'), false, type + ' fold starts closed');
    const head = detail.querySelector('summary');
    assert.equal(head.className, 'ability-fold-summary');
    assert.match(head.textContent, new RegExp(type + ' · ' + label));
    const level = head.querySelector('select');
    assert.ok(level, 'the level picker must stay in the summary so it works while folded');
    assert.ok(detail.querySelector('.ability-effects'));
  }
  assert.ok(!articles[0].querySelector('details'), 'SA stays a plain article');
});

test('v143 gallery iconizes tier, element and character filters and keeps FS as the default order', () => {
  const gallery = read('gallery.html');
  const script = read('src/gallery.js');
  for (const medal of ['BronzeLevel.png', 'SilverLevel.png', 'GoldLevel.png', 'DiamondLevel.png']) {
    assert.ok(gallery.includes(`./data/art/official/${medal}`), `gallery.html must use ${medal}`);
  }
  for (const elem of ['Light', 'Dark', 'Fire', 'Water', 'Wind', 'Neutral']) {
    assert.ok(gallery.includes(`./data/art/official/ElementalIcon${elem}.png`), `gallery.html must use ElementalIcon${elem}.png`);
  }
  const chars = {
    an: 'Annie', be: 'Beowulf', bb: 'BigBand', bd: 'BlackDahlia',
    ce: 'Cerebella', db: 'Double', el: 'Eliza', fi: 'Filia',
    fu: 'Fukua', ma: 'Marie', mf: 'MsFortune', pw: 'Painwheel',
    pa: 'Parasoul', pe: 'Peacock', rf: 'Robofortune', sq: 'Squigly',
    um: 'Umbrella', va: 'Valentine',
  };
  for (const icon of Object.values(chars)) {
    assert.ok(fs.existsSync(path.join(ROOT, 'data/art/official', `${icon}_MasteryIcon.png`)),
      `missing ${icon}_MasteryIcon.png`);
  }
  for (const [ch, icon] of Object.entries(chars)) {
    assert.ok(script.includes(`${ch}: '${icon}'`), `CHAR_MASTERY_ICON must map ${ch} to ${icon}`);
  }

  // Every character that actually appears in the data needs a totem, so a
  // key mismatch (Double is 'do' in the data, not 'db') cannot silently drop
  // a chip from #charFilter.
  const variants = vm.runInNewContext(read('data/variants.js') + '; VARIANTS');
  const uniqueCh = [...new Set(variants.map(v => v.ch))];
  assert.equal(uniqueCh.length, 18);
  const masteryBlock = script.match(/const CHAR_MASTERY_ICON = \{([\s\S]*?)\};/);
  assert.ok(masteryBlock, 'src/gallery.js must declare CHAR_MASTERY_ICON');
  const mastery = vm.runInNewContext('({' + masteryBlock[1] + '})');
  for (const ch of uniqueCh) {
    const icon = mastery[ch];
    assert.ok(icon, `CHAR_MASTERY_ICON must map ${ch}`);
    assert.ok(fs.existsSync(path.join(ROOT, 'data/art/official', `${icon}_MasteryIcon.png`)),
      `missing ${icon}_MasteryIcon.png for ${ch}`);
  }

  assert.ok(gallery.includes('id="iconTooltip"'), 'gallery.html must append the fixed tooltip');
  assert.ok(script.includes("pointerType !== 'touch'"), 'hover tooltips must ignore touch pointers');
  assert.ok(script.includes('360'), 'touch long-press must use a 360 ms timer');
  assert.match(script, /\.sort\(compareVariants\)/, 'filtering feeds one shared comparator');
  assert.match(script, /function compareVariants[\s\S]{0,700}statsFor\(b\)\.fs - statsFor\(a\)\.fs/,
    'FS-descending stays the tie-break and the default order');
  assert.ok(gallery.includes('id="gallerySort"'), 'the ATK/HP arrows live in the gallery meta row');
  assert.ok(gallery.indexOf('id="gallerySort"') < gallery.indexOf('id="galleryReset"'),
    'the sort group sits to the left of 清除筛选');
  assert.ok(!gallery.includes('stOpenDesigner'));
  assert.ok(!script.includes('stOpenDesigner'));
  assert.match(script, /function linkifyStatuses/, 'boss ability copy shares the status linker');
  assert.match(script, /statusRoots = \[document\.getElementById\('stAbilityList'\), document\.getElementById\('codexPaneBosses'\)\]/,
    'fighter and boss panes share one status root list');
  for (const fx of ['buff', 'debuff']) {
    assert.ok(gallery.includes(`.raid-pane .abilities p a[data-fx="${fx}"]`),
      `gallery.html must colour boss ${fx} statuses`);
  }
});

test('v143 designer is an OC white-board creator with exact tier references', () => {
  const designer = read('designer.html');
  const script = read('src/designer.js');
  assert.equal((designer.match(/<select id="designerChar"/g) || []).length, 1);
  for (const id of ['ocVariantName', 'ocBaseAtk', 'ocBaseHp', 'ocTierRefs', 'ocMaxReadout', 'stDesignFields', 'stDesignFile']) {
    assert.ok(designer.includes(`id="${id}"`), `designer.html must contain ${id}`);
  }
  for (const text of [
    '攻 49–95', '血 300–500', '攻 104–198', '血 567–1,155',
    '攻 218–415', '血 1,191–2,426', '攻 457–872', '血 2,501–5,094',
  ]) assert.ok(designer.includes(text), `designer.html must show ${text}`);
  for (const medal of ['BronzeLevel.png', 'SilverLevel.png', 'GoldLevel.png', 'DiamondLevel.png']) {
    assert.ok(designer.includes(`./data/art/official/${medal}`), `designer.html must use ${medal}`);
  }
  for (const elem of ['Light', 'Dark', 'Fire', 'Water', 'Wind', 'Neutral']) {
    assert.ok(designer.includes(`./data/art/official/ElementalIcon${elem}.png`), `designer.html must use ElementalIcon${elem}.png`);
  }
  assert.ok(!designer.includes('原属性'), 'the OC element picker has no original-element option');
  assert.ok(!designer.includes('stBackGrid'), 'the back edge picker is gone');
  assert.ok(designer.includes('天元技 MA'), 'designer.html must label the marquee slider 天元技 MA');
  assert.ok(designer.includes('id="iconTooltip"'), 'designer.html must append the fixed tooltip');
  assert.ok(script.includes('ocMaxFs'), 'designer.js must fill the max fighter score readout');
  assert.ok(script.includes('isVariantDiamondBase: false'), 'OC cards evolve from white-board stats');
  assert.ok(script.includes('blank: true'), 'the default portrait must stay blank');
  assert.ok(script.includes('sgm_oc_draft_v1'), 'designer.js must restore the OC draft');
  assert.ok(!script.includes('fsCompact'), 'designer.js must not print the compact score');
  assert.ok(!script.includes('stFS'), 'designer.js must not reference the removed stat strip');
});

/* ---------- card designer API ---------- */

test('card-design exports listIds beside the existing API and clamps bounds safely', async () => {
  const api = require('../src/card-design.js');
  assert.deepEqual(Object.keys(api).sort(), ['clean', 'draw', 'importArt', 'listIds', 'read', 'save', 'transform']);
  assert.equal(typeof api.listIds, 'function');
  assert.deepEqual(await api.listIds(), [], 'IndexedDB is unavailable in Node');

  const clamped = api.clean({
    name: '  Test Sun  ', character: 'Sun', score: -5, energy: 99,
    tier: 9, level: 0, element: 'plasma', edge: 'nope',
    x: -999, y: 999, zoom: 1, angle: 999, frame: 'bogus', blank: 'yes',
  });
  assert.equal(clamped.name, 'Test Sun');
  assert.equal(clamped.score, 0);
  assert.equal(clamped.energy, 10);
  assert.equal(clamped.tier, 3);
  assert.equal(clamped.level, 1);
  assert.equal(clamped.element, '');
  assert.equal(clamped.edge, 'gemini');
  assert.equal(clamped.x, -80);
  assert.equal(clamped.y, 80);
  assert.equal(clamped.zoom, 25);
  assert.equal(clamped.angle, 180);
  assert.equal(clamped.frame, 'auto');
  assert.equal(clamped.blank, false);

  const overlong = api.clean({ name: '字'.repeat(80) });
  assert.equal([...overlong.name].length, 32);
});

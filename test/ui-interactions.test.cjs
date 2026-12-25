const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const ROOT = path.resolve(__dirname, '..');
const readText = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/* ---------- tiny DOM shims shared by both suites ---------- */

class FakeClassList {
  constructor(initial) {
    this.set = new Set(String(initial || '').split(/\s+/).filter(Boolean));
  }
  add(...names) { for (const name of names) this.set.add(name); }
  remove(...names) { for (const name of names) this.set.delete(name); }
  contains(name) { return this.set.has(name); }
  toggle(name, force) {
    const on = force === undefined ? !this.set.has(name) : !!force;
    if (on) this.set.add(name);
    else this.set.delete(name);
    return on;
  }
}

class FakeText {
  constructor(value) {
    this.nodeType = 3;
    this.nodeValue = String(value);
    this.parentElement = null;
  }
}

class FakeElement {
  constructor(tagName = 'div', className = '') {
    this.nodeType = 1;
    this.tagName = String(tagName).toUpperCase();
    this.childNodes = [];
    this.parentElement = null;
    this.attrs = new Map();
    this.classList = new FakeClassList(className);
    this.value = '';
    this.disabled = false;
    this.dataset = {};
    this._text = '';
  }
  append(...nodes) {
    for (const node of nodes) {
      node.parentElement = this;
      this.childNodes.push(node);
    }
    return this;
  }
  appendChild(node) { return this.append(node); }
  setAttribute(key, value) { this.attrs.set(key, String(value)); }
  getAttribute(key) { return this.attrs.has(key) ? this.attrs.get(key) : null; }
  hasAttribute(key) { return this.attrs.has(key); }
  removeAttribute(key) { this.attrs.delete(key); }
  closest() { return null; }
  get textContent() {
    if (this._text) return this._text;
    return this.childNodes.map(node => (node.nodeType === 3 ? node.nodeValue : node.textContent)).join('');
  }
  set textContent(value) {
    this._text = String(value);
    this.childNodes = [];
  }
}

/* A generic class-addressable tree used by the src/app.js contracts. */
class Node {
  constructor(className = '') {
    this.classes = new Set(String(className).split(/\s+/).filter(Boolean));
    this.children = [];
    this.attrs = new Map();
    this.dataset = {};
    this.value = '';
    this.disabled = false;
    this.textContent = '';
    this.classList = {
      contains: name => this.classes.has(name),
      add: (...names) => names.forEach(name => this.classes.add(name)),
      remove: (...names) => names.forEach(name => this.classes.delete(name)),
      toggle: (name, force) => {
        const on = force === undefined ? !this.classes.has(name) : !!force;
        if (on) this.classes.add(name);
        else this.classes.delete(name);
        return on;
      },
    };
  }
  append(...kids) {
    for (const kid of kids) this.children.push(kid);
    return this;
  }
  setAttribute(key, value) { this.attrs.set(key, String(value)); }
  getAttribute(key) { return this.attrs.has(key) ? this.attrs.get(key) : null; }
  removeAttribute(key) { this.attrs.delete(key); }
  dispatchEvent(event) { this.lastEvent = event; return true; }
  querySelectorAll(selector) {
    const wanted = selector.replace(/^\./, '');
    const out = [];
    const walk = node => {
      for (const child of node.children) {
        if (child.classes.has(wanted)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}

/* ---------- source extraction helpers ---------- */

function sliceBalanced(source, openIndex) {
  let depth = 0;
  let quote = null;
  for (let i = openIndex; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '/' && source[i + 1] === '/') {
      const end = source.indexOf('\n', i);
      if (end < 0) break;
      i = end;
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2);
      if (end < 0) break;
      i = end + 1;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(openIndex + 1, i);
    }
  }
  throw new Error('Unbalanced braces while extracting a source block');
}

function blockAfter(source, marker, from = 0) {
  const at = source.indexOf(marker, from);
  assert.notEqual(at, -1, `Expected to find marker: ${marker}`);
  const open = source.indexOf('{', at + marker.length - 1);
  assert.notEqual(open, -1, `Expected a block after marker: ${marker}`);
  return sliceBalanced(source, open);
}

function extractFunction(source, name) {
  const marker = `function ${name}(`;
  const at = source.indexOf(marker);
  assert.notEqual(at, -1, `Expected to find function ${name}`);
  const paramsEnd = source.indexOf(')', at);
  const open = source.indexOf('{', paramsEnd);
  return {
    params: source.slice(at + marker.length, paramsEnd).trim(),
    body: sliceBalanced(source, open),
  };
}

const APP_MODULES = [
  'src/app-state.js', 'src/app-moves.js', 'src/app-solver.js', 'src/app-presets.js',
  'src/app-ui.js', 'src/app-mobile.js', 'src/app-export.js', 'src/app.js',
];
const appSrc = APP_MODULES.map(readText).join('\n');
const i18nSrc = readText('src/i18n.js');

const { body: syncBody } = extractFunction(appSrc, 'syncMoveRowState');
const { body: quickBody } = extractFunction(appSrc, 'syncQuickPointRow');
const syncMoveRowState = new Function('SGM_I18N', 'MOVE_DEFS', 'STAT_NAME', 'syncUnifiedState', 'planMode',
  `function syncQuickPointRow(el, inputs) {${quickBody}}
   return function syncMoveRowState(el) {${syncBody}};`)(
  {translateText: value => value}, [{k: 'm1', label: '技能 1'}, {k: 'g', label: '支援嘉宾', guest: true}],
  ['攻击', '穿透', '暴伤'], () => {}, 'custom');

const setHardLock = (button, locked) => {
  button.setAttribute('aria-pressed', String(locked));
  button.textContent = locked ? '🔒' : '🔓';
};

/* ---------- 1. src/i18n.js in-place bidirectional switching ---------- */

function makeI18nHarness({ withEs = false } = {}) {
  const body = new FakeElement('body');
  const input = new FakeElement('input');
  input.setAttribute('placeholder', '搜索角色或变体');
  input.setAttribute('aria-label', '清空搜索');
  input.setAttribute('title', '清空搜索');
  const groupTabs = new FakeElement('div');
  groupTabs.setAttribute('aria-label', '切换导出搭配');
  const pointSum = new FakeElement('span');
  pointSum.append(new FakeText('19 / 19 点'));
  const statBadge = new FakeElement('button');
  statBadge.append(new FakeText('词条 2/3🔒'));
  body.append(input, groupTabs, pointSum, statBadge);

  const meta = new FakeElement('meta');
  meta.setAttribute('name', 'description');
  meta.setAttribute('content', readText('index.html').match(/<meta name="description" content="([^"]+)"/)[1]);

  const documentElement = new FakeElement('html');
  documentElement.lang = 'zh-CN';
  documentElement.dataset = {};

  const document = {
    body,
    documentElement,
    title: 'SGM 招式配点优化器',
    readyState: 'complete',
    createElement: tag => new FakeElement(tag),
    getElementById: () => null,
    querySelectorAll: selector => (selector === 'meta[name="description"]' ? [meta] : []),
    addEventListener: () => {},
    createTreeWalker(root, whatToShow, filter) {
      const nodes = [];
      const FILTER_REJECT = 2;
      const FILTER_SKIP = 3;
      const collect = node => {
        for (const child of node.childNodes || []) {
          const verdict = filter?.acceptNode ? filter.acceptNode(child) : 1;
          if (verdict !== FILTER_REJECT && verdict !== FILTER_SKIP) nodes.push(child);
          if (verdict !== FILTER_REJECT && child.nodeType === 1) collect(child);
        }
      };
      collect(root);
      let index = 0;
      return { nextNode: () => (index < nodes.length ? nodes[index++] : null) };
    },
  };

  const events = [];
  let hrefWrites = 0;
  const BASE = 'https://example.test/index.html';
  const location = { search: '' };
  Object.defineProperty(location, 'href', {
    get: () => BASE,
    set: () => { hrefWrites += 1; },
  });
  const historyCalls = [];
  const store = new Map();

  class CustomEvent {
    constructor(type, init) {
      this.type = type;
      this.detail = init?.detail;
    }
  }

  const sandbox = {
    document,
    location,
    history: {
      replaceState: (_state, _title, url) => { historyCalls.push(String(url)); },
    },
    localStorage: {
      getItem: key => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: key => store.delete(key),
    },
    URL,
    URLSearchParams,
    CustomEvent,
    NodeFilter: { SHOW_TEXT: 4, SHOW_ELEMENT: 1, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 },
    console,
    dispatchEvent: event => { events.push(event); },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  if (withEs) {
    vm.runInContext(readText('data/i18n/es.js'), sandbox, { filename: 'data/i18n/es.js' });
    vm.runInContext(readText('src/i18n-es.js'), sandbox, { filename: 'src/i18n-es.js' });
  }
  vm.runInContext(i18nSrc, sandbox, { filename: 'src/i18n.js' });
  return { sandbox, api: sandbox.SGM_I18N, body, input, groupTabs, pointSum, statBadge, meta, events, historyCalls, getHrefWrites: () => hrefWrites };
}

test('i18n setLanguage translates and restores text, attributes and meta in place both ways', () => {
  const h = makeI18nHarness();
  const { api } = h;
  assert.equal(api.lang, 'zh');
  assert.equal(h.input.getAttribute('placeholder'), '搜索角色或变体');
  assert.equal(h.pointSum.textContent, '19 / 19 点');
  assert.equal(h.statBadge.textContent, '词条 2/3🔒');

  api.setLanguage('en');

  assert.equal(api.lang, 'en');
  assert.equal(h.input.getAttribute('placeholder'), 'Search fighter or variant');
  assert.equal(h.input.getAttribute('aria-label'), 'Clear search');
  assert.equal(h.input.getAttribute('title'), 'Clear search');
  assert.equal(h.groupTabs.getAttribute('aria-label'), 'Switch export loadout');
  assert.equal(h.pointSum.textContent, '19 / 19 pts');
  assert.equal(h.statBadge.textContent, 'Stats 2/3🔒');
  assert.match(h.meta.getAttribute('content'), /^SGM move optimizer/);
  assert.equal(h.events.length, 1);
  assert.equal(h.events[0].type, 'sgm:langchange');
  assert.equal(h.events[0].detail.lang, 'en');
  assert.equal(h.getHrefWrites(), 0, 'setLanguage must not navigate');
  assert.match(h.historyCalls.at(-1), /lang=en/);

  api.setLanguage('zh');

  assert.equal(api.lang, 'zh');
  assert.equal(h.input.getAttribute('placeholder'), '搜索角色或变体');
  assert.equal(h.input.getAttribute('aria-label'), '清空搜索');
  assert.equal(h.input.getAttribute('title'), '清空搜索');
  assert.equal(h.groupTabs.getAttribute('aria-label'), '切换导出搭配');
  assert.equal(h.pointSum.textContent, '19 / 19 点');
  assert.equal(h.statBadge.textContent, '词条 2/3🔒');
  assert.match(h.meta.getAttribute('content'), /^SGM 招式配点优化器/);
  assert.equal(h.events.length, 2);
  assert.equal(h.events[1].detail.lang, 'zh');
  assert.equal(h.getHrefWrites(), 0, 'setLanguage must not navigate');
  assert.doesNotMatch(h.historyCalls.at(-1), /lang=/);
});

test('i18n Spanish translates UI, attributes and meta and restores Chinese', () => {
  const h = makeI18nHarness({ withEs: true });
  const { api } = h;
  assert.equal(api.nextLanguage('zh'), 'en');
  assert.equal(api.nextLanguage('en'), 'es');
  assert.equal(api.nextLanguage('es'), 'zh');

  api.setLanguage('es');

  assert.equal(api.lang, 'es');
  assert.equal(h.sandbox.document.documentElement.lang, 'es');
  assert.equal(h.input.getAttribute('placeholder'), 'Buscar personaje o variante');
  assert.equal(h.input.getAttribute('aria-label'), 'Borrar búsqueda');
  assert.equal(h.groupTabs.getAttribute('aria-label'), 'Cambiar combinación de exportación');
  assert.equal(h.pointSum.textContent, '19 / 19 pts');
  assert.equal(h.statBadge.textContent, 'Estadísticas 2/3🔒');
  assert.match(h.meta.getAttribute('content'), /^Optimizador de movimientos de SGM/);
  assert.equal(api.translateText('方式一：'), 'Método 1:');
  assert.equal(api.t('防御方案', 'Defense Build'), 'Build defensiva');
  assert.match(h.historyCalls.at(-1), /lang=es/);

  api.setLanguage('zh');

  assert.equal(h.input.getAttribute('placeholder'), '搜索角色或变体');
  assert.equal(h.input.getAttribute('aria-label'), '清空搜索');
  assert.equal(h.pointSum.textContent, '19 / 19 点');
  assert.equal(h.statBadge.textContent, '词条 2/3🔒');
  assert.doesNotMatch(h.historyCalls.at(-1), /lang=/);
});

test('i18n restoreTree falls back to childNodes traversal without createTreeWalker', () => {
  const h = makeI18nHarness();
  h.api.setLanguage('en');
  assert.equal(h.pointSum.textContent, '19 / 19 pts');
  h.sandbox.document.createTreeWalker = undefined;
  h.api.restoreTree(h.sandbox.document.body);
  assert.equal(h.pointSum.textContent, '19 / 19 点');
  assert.equal(h.statBadge.textContent, '词条 2/3🔒');
  assert.equal(h.input.getAttribute('aria-label'), '清空搜索');
  assert.equal(typeof h.sandbox.SGM_I18N.restoreTree, 'function');
});

/* ---------- 2. src/app.js interaction contracts ---------- */

function makeSlot(stat, locked = false) {
  const slot = new Node('slot-input');
  const cur = new Node('cur');
  cur.value = String(stat);
  cur.dataset.prevStat = cur.value;
  const hard = new Node('hard');
  hard.disabled = stat === '';
  setHardLock(hard, locked);
  const pt = new Node('pt');
  pt.value = '0';
  slot.append(cur, pt, hard);
  return slot;
}

function makeMoveRow(stats, locked = [], points = [0, 0, 0], guest = false) {
  const row = new Node(guest ? 'mv guest' : 'mv');
  const sum = new Node('mv-pts-sum');
  const edit = new Node('action move-edit');
  row.append(sum, edit);
  stats.forEach((stat, index) => {
    const slot = makeSlot(stat, locked[index] === true);
    slot.querySelector('.pt').value = String(points[index] ?? 0);
    row.append(slot);
  });
  return row;
}

test('move row auto-swaps an unlocked duplicate stat and flags a locked conflict', () => {
  const row = makeMoveRow([1, '', ''], [true, false, false]);
  const slots = row.querySelectorAll('.slot-input');
  const [lockedSlot, freeSlot, currentSlot] = slots;
  const body = blockAfter(appSrc, "current.addEventListener('change', () => {");
  const onChange = new Function('current', 'slot', 'slots', 'lock', 'setHardLock', 'upd', body);

  // Conflicting with the locked slot 1: nothing is swapped, both stay invalid.
  currentSlot.querySelector('.cur').value = '1';
  onChange(currentSlot.querySelector('.cur'), currentSlot, slots, currentSlot.querySelector('.hard'), setHardLock, () => syncMoveRowState(row));
  assert.equal(lockedSlot.querySelector('.cur').value, '1');
  assert.equal(currentSlot.querySelector('.cur').value, '1');
  assert.equal(lockedSlot.querySelector('.cur').getAttribute('aria-invalid'), 'true');
  assert.equal(currentSlot.querySelector('.cur').getAttribute('aria-invalid'), 'true');

  // Unlocked sibling holding the same stat is swapped back to the previous value.
  const row2 = makeMoveRow([2, '', ''], [false, false, false]);
  const slots2 = row2.querySelectorAll('.slot-input');
  const [sibling, , current2] = slots2;
  const cur2 = current2.querySelector('.cur');
  cur2.dataset.prevStat = '';
  cur2.value = '2';
  onChange(cur2, current2, slots2, current2.querySelector('.hard'), setHardLock, () => syncMoveRowState(row2));
  assert.equal(sibling.querySelector('.cur').value, '');
  assert.equal(sibling.querySelector('.cur').dataset.prevStat, '');
  assert.equal(sibling.querySelector('.hard').disabled, true);
  assert.equal(sibling.querySelector('.hard').getAttribute('aria-pressed'), 'false');
  assert.equal(cur2.value, '2');
  assert.equal(cur2.getAttribute('aria-invalid'), null);
  assert.equal(row2.classList.contains('has-entered-stats'), true);
});

test('mobile summary exposes exact points and current affix count without rewriting inputs', () => {
  const row = makeMoveRow(['', '', ''], [], [5, 5, 4]);
  row.id = 'move-m1';
  const picker = new Node('mv-pick');
  picker.value = 'mv';
  picker.selectedOptions = [{textContent: '定音鼓猛击'}];
  const name = new Node('mv-skill').append(picker);
  const numbers = new Node('mv-points-values');
  const summary = new Node('mv-affix-summary');
  const button = new Node('mv-quick-points').append(numbers, summary);
  row.append(name, button);
  syncMoveRowState(row);
  assert.equal(name.dataset.qpName, '定音鼓猛击');
  assert.equal(numbers.textContent, '5 / 5 / 4');
  assert.equal(button.getAttribute('aria-label'), '定音鼓猛击 · 点数与词条 · 5 / 5 / 4 · 录入词条 · 已锁定 0/3');
  assert.equal(summary.textContent, '录入词条');
  assert.equal(row.querySelector('.move-edit').textContent, '词条');
  assert.deepEqual(row.querySelectorAll('.pt').map(input => input.value), ['5', '5', '4']);
  row.querySelectorAll('.pt')[0].value = '';
  row.querySelectorAll('.pt')[1].value = '0';
  row.querySelectorAll('.cur')[1].value = '1';
  syncMoveRowState(row);
  assert.equal(numbers.textContent, '— / 0 / 4');
  assert.equal(summary.textContent, '穿透');
  assert.deepEqual(row.querySelectorAll('.pt').map(input => input.value), ['', '0', '4']);
});

test('move row point sum drives the guest overflow flag and the stat badge', () => {
  const row = makeMoveRow([0, 1, ''], [false, true, false], [9, 6, 5], true);
  syncMoveRowState(row);
  assert.equal(row.dataset.ptsOver, 'true');
  const sum = row.querySelector('.mv-pts-sum');
  assert.equal(sum.textContent, '20 / 19 点');
  assert.equal(sum.dataset.over, 'true');
  const edit = row.querySelector('.move-edit');
  assert.equal(edit.textContent, '词条 2/3 🔒1');
  assert.equal(edit.getAttribute('aria-label'), '词条 · 已录入 2/3 · 已锁定 1/3');
  assert.equal(edit.dataset.invalid, 'true');

  const regular = makeMoveRow([0, 1, 2], [false, false, false], [9, 6, 5]);
  syncMoveRowState(regular);
  assert.equal(regular.dataset.ptsOver, 'false');
  assert.equal(regular.querySelector('.mv-pts-sum').textContent, '20 点');
  assert.equal(regular.querySelector('.mv-pts-sum').dataset.over, 'false');
  assert.equal(regular.querySelector('.move-edit').textContent, '词条 3/3');
  assert.equal(regular.querySelector('.move-edit').dataset.invalid, 'false');
});

function makeAppHarness({ planMode = 'fixed', crMode = 'full', pieMode = 'full', objective = 'attack' } = {}) {
  const nodes = new Map();
  const segmentClicks = [];
  const calls = [];
  const CHECKBOXES = new Set([
    'tree', 'noCrit', 'guestOn', 'useEB', 'crStrict', 'allowOverflow', 'keepGuest',
    'requireRetakeTargets', 'useAccuracy', 'noCritRes', 'precision', 'deadeye', 'deathMark',
  ]);
  const SELECTS = new Set(['costMetric']);

  const makeField = id => {
    if (CHECKBOXES.has(id)) {
      return {
        id, tagName: 'INPUT', type: 'checkbox', checked: false, defaultChecked: false,
        click() { this.checked = !this.checked; },
      };
    }
    if (SELECTS.has(id)) {
      return {
        id, tagName: 'SELECT', type: 'select-one', value: 'steps', defaultValue: 'steps',
        options: [{ value: 'steps' }, { value: 'slots' }],
      };
    }
    return {
      id, tagName: 'INPUT', type: 'number', value: '0', defaultValue: '0', min: '0', max: '',
      click() {},
    };
  };
  const byId = id => {
    if (!nodes.has(id)) nodes.set(id, makeField(id));
    return nodes.get(id);
  };

  const rows = [];
  const document = {
    querySelector(selector) {
      if (selector.startsWith('#')) {
        const segment = selector.match(/^#([\w-]+)\s+button\[data-v="([^"]+)"\]$/);
        if (segment) {
          return { click: () => segmentClicks.push({ seg: segment[1], v: segment[2] }) };
        }
        const id = selector.slice(1);
        return byId(id);
      }
      return null;
    },
    querySelectorAll(selector) {
      if (selector === '.mv') return rows;
      return [];
    },
    createElement: () => new Node(),
  };

  const state = {
    planMode, crMode, pieMode, objective, planSource: 'scratch',
    lastRetake: null,
  };
  const doc = {
    document,
    $: selector => document.querySelector(selector),
    segmentClicks,
    calls,
    nodes,
    rows,
    state,
    setHardLock,
    syncMoveRowState,
    STAT_IDS: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    PLAN_MODES: ['fixed', 'retake', 'custom'],
    updateBase: () => calls.push('updateBase'),
    syncAccuracy: () => calls.push('syncAccuracy'),
    syncAttackEffects: () => calls.push('syncAttackEffects'),
    scheduleCustomLivePreview: () => calls.push('scheduleCustomLivePreview'),
    invalidateResult: () => calls.push('invalidateResult'),
    renderRetake: () => calls.push('renderRetake'),
    persistSavedBuilds: () => calls.push('persistSavedBuilds'),
    saveLoadouts: () => calls.push('saveLoadouts'),
    renderMoveLoadouts: () => calls.push('renderMoveLoadouts'),
    syncPlanMoveLabels: () => calls.push('syncPlanMoveLabels'),
    refreshPresetDropdown: () => calls.push('refreshPresetDropdown'),
    restoreCustomAutoForVariant: () => calls.push('restoreCustomAutoForVariant'),
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  };
  return doc;
}

const constBlock = names => names.map(name => {
  const match = appSrc.match(new RegExp(`const ${name} = \\[[\\s\\S]*?\\];`));
  assert.ok(match, `Missing const ${name}`);
  return match[0];
}).join('\n');

const SHARE_FIELDS = new Function(
  `${constBlock(['DEFENSE_FIELDS', 'ATTACK_EFFECT_FIELDS', 'ATTACK_REQUIREMENT_FIELDS', 'SHARE_FIELDS'])}; return SHARE_FIELDS;`
)();

test('v144 field groups cover new targets and drop removed battle-effect controls', () => {
  for (const field of ['resTarget', 'accTarget', 'defReqPierce', 'defReqMeter', 'defReqAtk', 'noCritRes']) {
    assert.ok(SHARE_FIELDS.includes(field), `SHARE_FIELDS must include ${field}`);
  }
  for (const field of ['reqCooldown', 'reqAccuracy', 'reqMeter', 'reqTagCooldown', 'reqHp']) {
    assert.ok(SHARE_FIELDS.includes(field), `SHARE_FIELDS must include ${field}`);
  }
  for (const field of ['precision', 'deadeye']) {
    assert.ok(SHARE_FIELDS.includes(field), `SHARE_FIELDS must include ${field}`);
  }
  for (const field of ['enemyDef', 'enemyPierce', 'enemyCR', 'enemyCD', 'useEB', 'combatAtk', 'enrage', 'deathMark', 'useAccuracy']) {
    assert.ok(!SHARE_FIELDS.includes(field), `SHARE_FIELDS must not include ${field}`);
  }
});

const statValues = (() => {
  const { body } = extractFunction(appSrc, 'statValues');
  return new Function('row', 'selector', body);
})();
const hardLocks = (() => {
  const { body } = extractFunction(appSrc, 'hardLocks');
  return new Function('row', body);
})();
const snapshotCurrentBuild = (() => {
  const { body } = extractFunction(appSrc, 'snapshotCurrentBuild');
  return new Function('$', 'document', 'SHARE_FIELDS', 'objective', 'planMode', 'crMode', 'pieMode',
    'statValues', 'hardLocks', 'captureLoadout', `return function snapshotCurrentBuild(name) {${body}};`);
})();
const applyBuildSnapshot = (() => {
  const { body } = extractFunction(appSrc, 'applyBuildSnapshot');
  return new Function('$', 'document', 'SHARE_FIELDS', 'PLAN_MODES', 'STAT_IDS', 'planMode', 'planSource',
    'setHardLock', 'syncMoveRowState', 'updateBase', 'syncAccuracy', 'syncAttackEffects',
    'scheduleCustomLivePreview', 'invalidateResult', 'restoreLoadout = () => {}',
    `return function applyBuildSnapshot(snap) {${body}};`);
})();

test('snapshotCurrentBuild and applyBuildSnapshot keep mode, objective and every shared field', () => {
  const h = makeAppHarness({ planMode: 'retake', crMode: 'custom', pieMode: 'none', objective: 'defense' });
  h.rows.push(
    makeMoveRow([0, 1, 2], [true, false, false], [4, 5, 6]),
    makeMoveRow([3, '', ''], [false, false, false], [7, 0, '']),
  );
  h.$('#tree').checked = true;
  h.$('#reqHp').value = '25';
  h.$('#defReqPierce').value = '18';
  h.$('#costMetric').value = 'slots';
  h.$('#accTarget').value = '40';

  const loadout = { slots: ['skill', null, null, null, null], guest: null };
  const snap = snapshotCurrentBuild(h.$, h.document, SHARE_FIELDS, 'defense', 'retake', 'custom', 'none', statValues, hardLocks, () => loadout)('Sniper');
  assert.equal(snap.version, 3);
  assert.deepEqual(snap.loadout, loadout);
  assert.equal(snap.name, 'Sniper');
  assert.equal(snap.objective, 'defense');
  assert.equal(snap.mode, 'retake');
  assert.equal(snap.crMode, 'custom');
  assert.equal(snap.pieMode, 'none');
  for (const field of SHARE_FIELDS) {
    assert.ok(Object.prototype.hasOwnProperty.call(snap, field), `snapshot must include ${field}`);
  }
  assert.equal(snap.tree, true);
  assert.equal(snap.reqHp, 25);
  assert.equal(snap.defReqPierce, 18);
  assert.equal(snap.costMetric, 'slots');
  assert.equal(snap.accTarget, 40);
  assert.equal(snap.moves.length, 2);
  assert.deepEqual(snap.moves[0].hard, [true, false, false]);
  assert.deepEqual(snap.moves[1].pts, [7, 0, null]);

  // Restoring the snapshot puts every field and loadout back.
  h.nodes.get('tree').checked = false;
  h.nodes.get('reqHp').value = '0';
  h.nodes.get('defReqPierce').value = '0';
  h.nodes.get('costMetric').value = 'steps';
  h.rows[1].querySelectorAll('.pt')[2].value = '3';
  h.segmentClicks.length = 0;
  let restoredLoadout;
  applyBuildSnapshot(h.$, h.document, SHARE_FIELDS, h.PLAN_MODES, h.STAT_IDS, 'retake', h.state.planSource,
    setHardLock, syncMoveRowState, h.updateBase, h.syncAccuracy, h.syncAttackEffects,
    h.scheduleCustomLivePreview, h.invalidateResult, value => { restoredLoadout = value; })(snap);
  assert.deepEqual(restoredLoadout, loadout);
  assert.equal(h.nodes.get('tree').checked, true);
  assert.equal(String(h.nodes.get('reqHp').value), '25');
  assert.equal(String(h.nodes.get('defReqPierce').value), '18');
  assert.equal(h.nodes.get('costMetric').value, 'slots');
  assert.equal(String(h.nodes.get('accTarget').value), '40');
  assert.deepEqual(h.segmentClicks, [
    { seg: 'objectiveSeg', v: 'defense' },
    { seg: 'modeSeg', v: 'fixed' },
    { seg: 'crSeg', v: 'custom' },
    { seg: 'pieSeg', v: 'none' },
  ]);
  assert.ok(h.calls.includes('updateBase'));
  assert.ok(h.calls.includes('syncAttackEffects'));
  assert.equal(h.calls.at(-1), 'invalidateResult');
  assert.equal(String(h.rows[0].querySelectorAll('.cur')[0].dataset.prevStat), '0');
  assert.equal(String(h.rows[1].querySelectorAll('.pt')[1].value), '0');
  assert.equal(h.rows[1].querySelectorAll('.pt')[2].value, '');
});

test('applyBuildSnapshot stays backward compatible with v1 snapshots', () => {
  const h = makeAppHarness();
  h.rows.push(makeMoveRow(['', '', ''], [false, false, false], [1, 2, 3]));
  const v1 = {
    name: 'Legacy',
    objective: 'attack',
    mode: 'fixed',
    tree: false,
    noCrit: true,
    guestOn: false,
    resTarget: 20,
    useAccuracy: true,
    accTarget: 35,
    noCritRes: true,
    reqCooldown: 5,
    reqAccuracy: 6,
    reqMeter: 7,
    reqTagCooldown: 8,
    allowOverflow: false,
    moves: [{ pts: [1, 2, 3], locks: [null, null, null], cur: [4, 5, 6], hard: [false, false, false] }],
  };
  assert.doesNotThrow(() => applyBuildSnapshot(h.$, h.document, SHARE_FIELDS, h.PLAN_MODES, h.STAT_IDS, 'fixed',
    h.state.planSource, setHardLock, syncMoveRowState, h.updateBase, h.syncAccuracy, h.syncAttackEffects,
    h.scheduleCustomLivePreview, h.invalidateResult)(v1));
  assert.equal(h.nodes.get('tree').checked, false);
  assert.equal(h.nodes.get('noCrit').checked, true);
  assert.equal(String(h.nodes.get('resTarget').value), '20');
  assert.equal(String(h.nodes.get('accTarget').value), '35');
  assert.equal(String(h.nodes.get('reqTagCooldown').value), '8');
  assert.ok(!h.segmentClicks.some(call => call.v === 'undefined'));
  assert.deepEqual(h.rows[0].querySelectorAll('.cur').map(cur => String(cur.value)), ['4', '5', '6']);

  // Old presets with the accuracy checkbox off must not inherit the 50% default.
  applyBuildSnapshot(h.$, h.document, SHARE_FIELDS, h.PLAN_MODES, h.STAT_IDS, 'fixed',
    h.state.planSource, setHardLock, syncMoveRowState, h.updateBase, h.syncAccuracy, h.syncAttackEffects,
    h.scheduleCustomLivePreview, h.invalidateResult)({ ...v1, useAccuracy: false });
  assert.equal(String(h.nodes.get('accTarget').value), '0');
});

const mergeBackup = (() => {
  const fields = extractFunction(appSrc, 'loadoutFields').body;
  const merge = extractFunction(appSrc, 'mergeNamedEntries').body;
  const backup = extractFunction(appSrc, 'mergeBackup').body;
  return new Function(`
    function loadoutFields(group) {${fields}}
    function mergeNamedEntries(current, incoming) {${merge}}
    return function mergeBackup(data, builds, drafts, loadouts) {${backup}};
  `)();
})();

test('backup import validates before merging and filters reserved keys', () => {
  const data = JSON.parse('{"version":1,"savedBuilds":{"bd":[{"name":"Old"}],"__proto__":[]},"loadoutStore":{"constructor":{}}}');
  const old = { bd: [{name: 'Old', tree: true}, {name: 'New'}] };
  const result = mergeBackup(data, old, {}, {});
  assert.deepEqual(result.builds.bd.map(item => item.name), ['Old', 'New', 'Old (2)']);
  assert.equal(Object.hasOwn(result.builds, '__proto__'), false);
  assert.equal(Object.hasOwn(result.loadouts, 'constructor'), false);
  assert.equal(mergeBackup(data, result.builds, {}, {}).added, 0);
  assert.throws(() => mergeBackup({version:1,savedBuilds:{bd:[null]}}, old, {}, {}), /Invalid saved builds/);
  assert.throws(() => mergeBackup({version:1,loadoutStore:{bd:{groups:[{}]}}}, old, {}, {}), /Invalid loadouts/);
  assert.throws(() => mergeBackup({name:'Unrelated JSON'}, old, {}, {}), /Invalid backup/);
  assert.equal(old.bd.length, 2);
});

test('retake tolerance reranks results locally; custom-mode target edits stay live', () => {
  const h = makeAppHarness({ planMode: 'retake' });
  assert.match(appSrc, /retakeTolerance'\)\.addEventListener/);
  const segBody = blockAfter(appSrc, "el.addEventListener('click', e => {", appSrc.indexOf('function bindSeg'));
  const onSegClick = new Function('e', 'el', 'onPick', 'blurActiveField', 'planMode',
    'scheduleCustomLivePreview', 'invalidateResult', segBody);
  const makeButton = on => ({
    dataset: { v: 'custom' },
    classList: { contains: () => on, toggle: () => {}, add: () => {}, remove: () => {} },
    setAttribute: () => {},
  });
  const target = makeButton(false);
  const el = { children: [makeButton(true), target] };
  const e = { target: { closest: () => target } };
  const customCalls = [];
  onSegClick(e, el, value => customCalls.push(value), () => {}, 'custom',
    () => h.calls.push('scheduleCustomLivePreview'), () => h.calls.push('invalidateResult'));
  assert.deepEqual(customCalls, ['custom']);
  assert.ok(h.calls.includes('scheduleCustomLivePreview'));
  assert.ok(!h.calls.includes('invalidateResult'));

  const { body: inputBody } = extractFunction(appSrc, 'onSolverInput');
  const onInput = new Function('event', 'planMode', 'scheduleCustomLivePreview', 'invalidateResult', inputBody);
  const inputCalls = [];
  const input = { id: 'crCust', classList: { contains: () => false }, matches: () => true, closest: () => ({}) };
  onInput({ target: input }, 'custom',
    () => inputCalls.push('scheduleCustomLivePreview'), () => inputCalls.push('invalidateResult'));
  assert.deepEqual(inputCalls, ['scheduleCustomLivePreview']);
  inputCalls.length = 0;
  onInput({ target: { ...input, id: 'retakeTolerance' } }, 'custom',
    () => inputCalls.push('scheduleCustomLivePreview'), () => inputCalls.push('invalidateResult'));
  assert.deepEqual(inputCalls, []);
});

test('best defense passes explicit 50/100 goals and the existing crit-resistance opt-out', () => {
  const body = extractFunction(appSrc, 'collect').body;
  assert.match(body, /defTarget:\s*defense \? defTarget : reqDef/);
  assert.match(body, /critResTarget:\s*defense && !noCritRes \? critResVal : 0/);
});

test('reorderMoveSlot moves equipped skill, points, current stats, and locks together', () => {
  const { body } = extractFunction(appSrc, 'reorderMoveSlot');
  const slots = ['m_a', 'm_b', 'm_c', 'm_d', 'm_e'];
  const state = { active: 0, groups: [{ name: 'G1', slots, guest: 'g1' }] };
  const makeRow = (idx, ptVals, curVals, lockVals) => {
    const pts = ptVals.map(v => ({ value: String(v) }));
    const curs = curVals.map(v => ({ value: String(v), dataset: { prevStat: String(v) } }));
    const locks = lockVals.map(on => ({
      disabled: false,
      _pressed: on,
      getAttribute(k) { return k === 'aria-pressed' ? String(this._pressed) : null; },
      setAttribute(k, v) { if (k === 'aria-pressed') this._pressed = v === 'true'; },
    }));
    const classes = new Set();
    return {
      id: `move-m${idx + 1}`,
      offsetWidth: 100,
      classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
      querySelectorAll(sel) { return sel === '.pt' ? pts : sel === '.cur' ? curs : sel === '.hard' ? locks : []; },
      _pts: pts, _curs: curs, _locks: locks,
    };
  };
  const rows = [
    makeRow(0, [8, 4, 2], ['0', '2', '3'], [true, false, false]),
    makeRow(1, [5, 5, 4], ['1', '', ''], [false, false, false]),
    makeRow(2, [6, 5, 3], ['4', '5', ''], [false, true, false]),
    makeRow(3, [7, 4, 3], ['', '', ''], [false, false, false]),
    makeRow(4, [5, 5, 4], ['2', '', ''], [false, false, false]),
  ];
  const MOVE_DEFS = [0, 1, 2, 3, 4].map(i => ({ k: `m${i + 1}` }));
  const calls = [];
  const fn = new Function(
    'fromIdx', 'toIdx', 'MOVE_DEFS', '$', 'curVariant', 'ensureLoadout', 'saveLoadouts',
    'setHardLock', 'syncMoveRowState', 'renderMoveLoadouts', 'syncPlanMoveLabels',
    'planMode', 'scheduleCustomLivePreview', 'invalidateResult', 'setTimeout',
    body
  );
  const ok = fn(
    0, 2, MOVE_DEFS,
    sel => rows.find(r => '#' + r.id === sel),
    { id: 'v1' },
    () => state,
    () => calls.push('saveLoadouts'),
    (btn, on) => btn.setAttribute('aria-pressed', String(on)),
    () => calls.push('syncMoveRowState'),
    () => calls.push('renderMoveLoadouts'),
    () => calls.push('syncPlanMoveLabels'),
    'fixed',
    () => calls.push('scheduleCustomLivePreview'),
    () => calls.push('invalidateResult'),
    () => 0
  );
  assert.equal(ok, true);
  assert.deepEqual(slots, ['m_b', 'm_c', 'm_a', 'm_d', 'm_e']);
  assert.deepEqual(rows[2]._pts.map(p => p.value), ['8', '4', '2']);
  assert.deepEqual(rows[2]._curs.map(c => c.value), ['0', '2', '3']);
  assert.deepEqual(rows[2]._locks.map(l => l._pressed), [true, false, false]);
  assert.deepEqual(rows[0]._pts.map(p => p.value), ['5', '5', '4']);
  assert.ok(calls.includes('saveLoadouts'));
  assert.ok(calls.includes('renderMoveLoadouts'));
  assert.ok(calls.includes('invalidateResult'));
});

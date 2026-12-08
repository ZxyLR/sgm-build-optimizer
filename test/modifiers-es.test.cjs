const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'data/i18n/modifiers-es.js'), 'utf8');
const modifiers = require('../data/modifiers.json');
const sandbox = { window: {} };
vm.runInNewContext(source, sandbox);
const es = sandbox.window.SGM_MODIFIERS_ES;

test('Spanish modifier overlay covers every codex effect with complete page copy', () => {
  assert.equal(Object.keys(es).length, modifiers.effects.length);
  assert.deepEqual(Object.keys(es).sort(), modifiers.effects.map((e) => e.id).sort());
  for (const effect of modifiers.effects) {
    const copy = es[effect.id];
    assert.ok(copy, `missing Spanish copy: ${effect.id}`);
    assert.ok(copy.name && copy.desc && copy.notes.length && copy.users.length, `incomplete Spanish copy: ${effect.id}`);
    assert.equal(/\{\d+(?::0%)?\}/.test([copy.name, copy.desc, ...copy.notes].join(' ')), false, `unresolved placeholder: ${effect.id}`);
  }
});

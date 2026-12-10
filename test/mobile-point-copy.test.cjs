const {test} = require('node:test');
const assert = require('node:assert/strict');
const {prepare} = require('../src/mobile-point-copy.js');

const row = (id, points = [0, 0, 0], opts = {}) => ({id, label: 'move ' + id, points, ...opts});
const source = row(0);

test('bulk points defaults: source excluded, normal rows selected, guest explicit opt-in', () => {
  const model = prepare({sourceId: '0', points: [10, 8, 1], rows: [source, row(2), row(4, [], {guest: true})]});
  assert.deepEqual(model.targets.map(t => [t.id, t.checked, t.note]), [[2, true, ''], [4, false, '']]);
  assert.equal(model.source.id, 0);
});

test('bulk copy checks guest total independently of regular moves and never clamps', () => {
  const opts = {sourceId: 0, points: [18, 2, 0], rows: [source, row(1), row('g', [4, 5, 10], {guest: true})]};
  const {targets, next} = prepare(opts);
  assert.deepEqual(next, [18, 2, 0]);
  assert.equal(targets[0].checked, true);
  assert.equal(targets[1].checked, false);
  assert.match(targets[1].note, /19/);
  assert.equal(prepare({...opts, sourceId: 'g'}), null);
  assert.ok(prepare({...opts, sourceId: 'g', points: [0, 0, 19]}));
});

test('bulk copy rejects a target on any conflicting lock, including a blank locked point', () => {
  const rows = [source,
    row(1, ['3', '0', '5'], {locks: [true, true, true]}),
    row(2, [3, 0, 4], {locks: [false, false, true]}),
    row(3, ['', '0', '5'], {locks: [true, false, false]}),
    row(4, ['', '0', '5'])];
  const {targets} = prepare({sourceId: 0, points: [3, 0, 5], rows});
  assert.deepEqual(targets.map(t => t.checked), [true, false, false, true]);
  assert.ok(targets[1].note && targets[2].note);
  assert.deepEqual(targets[2].before, [null, 0, 5]);
});

test('bulk model rejects invalid source triplets, missing source and ambiguous row IDs', () => {
  for (const points of [[0, 1], [0, 1, undefined], [0, 1, Infinity], [0, 1, -1], [0, 1, 1.1], [0, 1, 2**53], [0, 1, true]]) {
    assert.equal(prepare({sourceId: 0, rows: [source], points}), null);
  }
  assert.equal(prepare({sourceId: 5, points: [1, 1, 1], rows: [source]}), null);
  assert.equal(prepare({sourceId: 0, points: [1, 1, 1], rows: [source, row('0')]}), null);
});

test('bulk copy preserves blank points as unknown, not zero', () => {
  const model = prepare({sourceId: 0, points: ['', 0, null], rows: [source, row(1), row(2, [1, 0, 0], {locks:[true,false,false]})]});
  assert.deepEqual(model.next,[null,0,null]);
  assert.equal(model.targets[0].checked,true);
  assert.equal(model.targets[1].checked,false);
});

test('bulk previews use snapshots and cannot mutate their originating drafts', () => {
  const next = [3, 4, 7], before = [2, 3, 5];
  const model = prepare({sourceId: 0, points: next, rows: [source, row(1, before)]});
  model.next[1] = 0;
  model.targets[0].before[0] = 0;
  assert.deepEqual(next, [3, 4, 7]);
  assert.deepEqual(before, [2, 3, 5]);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectWikiBatch, translateSet, validCached } from '../scripts/build-guides.mjs';

test('preserves a Tracker moveset whose fifth slot allows any move', () => {
  const variant = { id: 'heat', ch: 'an' };
  const entries = ['one', 'two', 'three', 'four'];
  const moves = Object.fromEntries(entries.map(id => [id, { ch: 'an', type: 'SM' }]));
  const lookup = (_, name) => moves[name] ? name : undefined;
  const unmatched = [];
  const set = translateSet(variant, 'Tracker', 'Preferred Moveset', [...entries, 'Any'], lookup, unmatched);

  assert.deepEqual(set.core, entries);
  assert.deepEqual(set.flex, [null]);
  assert.deepEqual(set.slotOrder, [...entries, null]);
  assert.deepEqual(unmatched, []);
  assert.ok(validCached(set, variant.ch, moves));
  assert.equal(validCached({ ...set, slotOrder: [...entries, 'one'] }, variant.ch, moves), false);

  const preferred = translateSet(variant, 'Tracker', 'Preferred Moveset', [...entries, 'four / Any'], lookup, unmatched);
  assert.deepEqual(preferred.flex, ['four']);
  assert.deepEqual(preferred.alternatives, { 4: [null] });
  assert.ok(validCached(preferred, variant.ch, moves));
  assert.deepEqual(unmatched, []);

  assert.equal(translateSet(variant, 'Tracker', 'Preferred Moveset', [...entries, 'Typo'], lookup, unmatched), null);
  assert.deepEqual(unmatched.map(({ name }) => name), ['Typo']);
});

test('Wiki sync prioritizes unqueried variants and retries due records in date order', () => {
  const pending = ['recent-miss', 'old-miss', 'recent-error', 'new-1', 'old-error', 'new-2'].map(id => ({ id }));
  const progress = {
    'recent-miss': { checkedAt: '2026-12-04T00:00:00Z', result: 'empty' },
    'old-miss': { checkedAt: '2026-11-27T00:00:00Z', result: 'empty' },
    'recent-error': { checkedAt: '2026-12-04T13:00:00Z', result: 'error' },
    'old-error': { checkedAt: '2026-12-03T00:00:00Z', result: 'error' },
  };
  const now = Date.parse('2026-12-05T00:00:00Z');
  assert.deepEqual(selectWikiBatch(pending, progress, 3, now).map(({ id }) => id), ['new-1', 'new-2', 'old-miss']);
  assert.deepEqual(selectWikiBatch(pending, progress, 6, now).map(({ id }) => id), ['new-1', 'new-2', 'old-miss', 'old-error']);
});

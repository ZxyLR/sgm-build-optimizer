/* Deterministic default loadouts used by the move guide and export card.
 * Every playable character gets five valid move slots and one element-matched guest.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SGMLoadoutDefaults = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SLOT_COUNT = 5;
  const TYPE_ORDER = ['BB1', 'BB2', 'BB3', 'SM'];
  const ELEMENT_SUFFIX = {
    wind: 'a', dark: 'd', fire: 'f', light: 'l', neutral: 'n', water: 'w',
    风: 'a', 暗: 'd', 火: 'f', 光: 'l', 无: 'n', 水: 'w',
  };
  const GUEST_PREFIXES = [
    'bdrain_gphantasm_',
    'min_dimsum_',
    'rox_assemblyline_',
    'bdrain_hdetach_',
    'min_tgrab_',
  ];

  function owns(variant, moves, id) {
    const move = moves?.[id];
    return !!move && move.type !== 'GUEST' && (!move.ch || move.ch === variant.ch);
  }

  function orderedSet(set) {
    if (!set) return [];
    const order = Array.isArray(set.slotOrder) ? set.slotOrder : [...(set.core || []), ...(set.flex || [])];
    return order.filter(id => typeof id === 'string' && id);
  }

  function characterMoves(variant, moves) {
    return Object.entries(moves || {})
      .filter(([id, move]) => move?.type !== 'GUEST' && (!move.ch || move.ch === variant.ch) && owns(variant, moves, id))
      .sort(([idA, a], [idB, b]) => {
        const typeDiff = (TYPE_ORDER.indexOf(a.type) + 1 || 99) - (TYPE_ORDER.indexOf(b.type) + 1 || 99);
        return typeDiff || String(a.cn || a.en || idA).localeCompare(String(b.cn || b.en || idB), 'zh');
      })
      .map(([id]) => id);
  }

  function defaultGuest(variant, moves) {
    const suffix = ELEMENT_SUFFIX[String(variant?.element || '').toLowerCase()] || 'n';
    const guests = Object.entries(moves || {})
      .filter(([, move]) => move?.type === 'GUEST')
      .map(([id, move]) => ({ id, ...move }));
    const sameElement = guests.find(({ id }) => id.endsWith(`_${suffix}1`));
    const preferred = GUEST_PREFIXES
      .map(prefix => guests.find(({ id }) => id.startsWith(prefix) && id.endsWith(`_${suffix}1`)))
      .find(Boolean);
    return (preferred || sameElement || guests.find(({ id }) => id.endsWith('_n1')) || guests[0])?.id || null;
  }

  function createDefaultLoadout(variant, moves, curatedSets = []) {
    const slots = Array(SLOT_COUNT).fill(null);
    const chosen = new Set();
    let bb3 = 0;

    const add = id => {
      if (!owns(variant, moves, id) || chosen.has(id)) return false;
      const move = moves[id];
      if (move.type === 'BB3' && bb3 >= 1) return false;
      const index = slots.indexOf(null);
      if (index < 0) return false;
      slots[index] = id;
      chosen.add(id);
      if (move.type === 'BB3') bb3++;
      return true;
    };

    // Curated guide order wins when available. Invalid or duplicate entries are skipped.
    for (const set of Array.isArray(curatedSets) ? curatedSets : []) {
      for (const id of orderedSet(set)) {
        if (slots.every(Boolean)) break;
        add(id);
      }
      if (slots.every(Boolean)) break;
    }

    // Fill the rest with one blockbuster per tier, then special moves.
    const pool = characterMoves(variant, moves);
    for (const type of TYPE_ORDER) {
      if (slots.every(Boolean)) break;
      if (type !== 'SM' && slots.some(id => moves[id]?.type === type)) continue;
      const id = pool.find(candidate => moves[candidate]?.type === type && !chosen.has(candidate));
      if (id) add(id);
    }
    if (!slots.every(Boolean)) {
      for (const id of pool) {
        if (slots.every(Boolean)) break;
        if (moves[id]?.type === 'SM') add(id);
      }
    }
    // Specials may repeat in game, but only use a duplicate as a last resort.
    if (!slots.every(Boolean)) {
      for (const id of pool) {
        if (slots.every(Boolean)) break;
        if (moves[id]?.type === 'SM') {
          const index = slots.indexOf(null);
          if (index >= 0) slots[index] = id;
        }
      }
    }

    const curatedGuest = (Array.isArray(curatedSets) ? curatedSets : [])
      .map(set => set?.guestId)
      .find(id => typeof id === 'string' && moves?.[id]?.type === 'GUEST');
    return {
      slots,
      guest: curatedGuest || defaultGuest(variant, moves),
    };
  }

  return { createDefaultLoadout };
});

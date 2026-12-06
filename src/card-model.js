function createExportCardModel({ STAT_IDS, GUARD, linePercent, critBase }) {
  const MOVE_SLOTS = 5;
  const EQUIPMENT_LIMIT = 50;
  const BB3_LIMIT = 1;
  const STAT_ROWS = [
    [['穿透', 1], ['防御', GUARD.DEF]],
    [['准度', GUARD.ACC], ['抗性', GUARD.RES]],
    [['元素增益值', 4], ['元素减益值', null, -20]],
    [['换人冷却时间', null, 0], ['特别招式冷却时间', 5]],
    [['格挡效率+', null, 0], ['充条率', 6]],
    [['暴击率', 3], ['暴击抗性', GUARD.CR_RES]],
    [['暴击伤害', 2]],
  ];

  function panelStats(result, options) {
    const gear = STAT_IDS.map(() => 0);
    const add = (arr, guest) => {
      for (const [stat, points] of arr) gear[stat] += linePercent(stat, points, guest);
    };
    result.plan.forEach(arr => add(arr, false));
    if (result.guest) add(result.guest.arr, true);

    const values = gear.slice();
    const [cr, cd] = critBase(options.tree, options.noCritTree);
    values[1] = result.piercePct ?? gear[1];
    values[2] = result.cdPct ?? cd + gear[2];
    values[3] = result.crPct ?? cr + gear[3];
    values[4] = 20 + gear[4];
    values[GUARD.DEF] = result.defPct ?? Math.min(50, (options.tree ? 15 : 0) + gear[GUARD.DEF]);
    values[GUARD.RES] = result.resPct ?? Math.min(50, gear[GUARD.RES]);
    values[GUARD.ACC] = result.accPct ?? Math.min(50, gear[GUARD.ACC]);
    values[5] = gear[5] ? -gear[5] : 0;

    return {
      headline: [
        { label: '攻击', value: Math.round(options.baseAtk * (1 + gear[0] / 100)) },
        { label: '血量', value: Math.round(result.finalHp ?? options.baseHp * (1 + gear[GUARD.HP] / 100)) },
      ],
      rows: STAT_ROWS.map(pair => pair.map(([label, stat, base]) => ({
        label, value: stat == null ? base : values[stat],
      }))),
      meta: {
        baseAtk: Math.round(options.baseAtk),
        baseHp: Math.round(options.baseHp),
        defBase: options.tree ? 15 : 0,
        crBase: cr,
        cdBase: cd,
      },
    };
  }

  function skillAllocation(result, statNames) {
    const rows = (arr = [], guest = false) => arr.map(([stat, points]) => ({
      label: statNames[stat],
      value: stat === 8 ? null : linePercent(stat, points, guest) * (stat === 5 ? -1 : 1),
      points,
    }));
    return [rows(result.guest?.arr, true), ...Array.from({ length: MOVE_SLOTS }, (_, i) => rows(result.plan[i]))];
  }

  function exportLoadout(variant, group, moves, movesetsByVariant, fillRecommended = false) {
    const owns = id => typeof id === 'string' && Object.hasOwn(moves, id) && moves[id].type !== 'GUEST' &&
      (moves[id].ch ? moves[id].ch === variant.ch : id.startsWith(variant.ch + '_'));
    const seen = new Set();
    let bb3 = 0;
    const slots = Array.from({ length: MOVE_SLOTS }, (_, i) => {
      const id = group?.slots?.[i];
      if (!owns(id)) return null;
      const move = moves[id];
      // 特别招式可以重复装备；只有绝招（BB1/BB2/BB3）不能重复
      if (move.type !== 'SM' && seen.has(id)) return null;
      if (move.type === 'BB3' && bb3 >= BB3_LIMIT) return null;
      if (move.type !== 'SM') seen.add(id);
      if (move.type === 'BB3') bb3++;
      return id;
    });
    const guestId = group?.guest;
    const guest = Object.hasOwn(moves, guestId) && moves[guestId].type === 'GUEST' ? guestId : null;
    let points = slots.reduce((sum, id) => sum + (moves[id]?.pts ?? 0), 0);
    let filled = 0;

    if (fillRecommended && slots.includes(null)) {
      const ordered = set => set.slotOrder || [...(set.core || []), ...(set.flex || [])];
      const ownSets = movesetsByVariant[variant.id] || [];
      const sameCharacter = Object.entries(movesetsByVariant)
        .filter(([id]) => id !== variant.id)
        .flatMap(([, sets]) => sets.filter(set => ordered(set).some(owns)));
      const sources = [...ownSets, ...sameCharacter];
      const candidates = [...new Set(sources.flatMap(set => [
        ...ordered(set), ...Object.values(set.alternatives || {}).flat(),
      ]).filter(owns))];

      for (const [i, id] of slots.entries()) {
        if (id !== null) continue;
        const preferred = sources.flatMap(set => [ordered(set)[i], ...(set.alternatives?.[i] || [])]);
        const selected = [...preferred, ...candidates].find(candidate =>
          owns(candidate) && !slots.includes(candidate) && points + moves[candidate].pts <= EQUIPMENT_LIMIT &&
          (moves[candidate].type !== 'BB3' || bb3 < BB3_LIMIT));
        if (!selected) continue;
        slots[i] = selected;
        points += moves[selected].pts;
        if (moves[selected].type === 'BB3') bb3++;
        filled++;
      }
    }

    return { slots, guest, points, bb3, filled, equipmentLimit: EQUIPMENT_LIMIT, bb3Limit: BB3_LIMIT };
  }

  return { panelStats, skillAllocation, exportLoadout };
}

if (typeof module !== 'undefined') module.exports = createExportCardModel;

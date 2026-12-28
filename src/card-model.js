function createExportCardModel({ STAT_IDS, GUARD, linePercent, critBase, cooldownBase = tree => tree ? 15 : 0, tagCooldownBase = tree => tree ? 15 : 0, COOLDOWN_CAP = 50, TAG_COOLDOWN_CAP = 50, CRIT_DAMAGE_CAP = 200, CRIT_RATE_CAP = 100, BLOCK_CAP = 100, METER_CAP = 100 }) {
  const MOVE_SLOTS = 5;
  const BB3_LIMIT = 1;
  // Panel limits are independent of the current opponent and combat targets.
  const STAT_ROWS = [
    [{ label: '穿透', stat: 1, cap: 50 }, { label: '防御', stat: GUARD.DEF, cap: 50 }],
    [{ label: '准度', stat: GUARD.ACC, cap: 50 }, { label: '抗性', stat: GUARD.RES, cap: 50 }],
    [{ label: '元素增益值', stat: 4, cap: 50 }, { label: '元素减益值', fixed: -20 }],
    [{ label: '换人冷却时间', stat: 13, cap: -TAG_COOLDOWN_CAP }, { label: '特别招式冷却时间', stat: 5, cap: -COOLDOWN_CAP }],
    [{ label: '格挡效率+', stat: 8, cap: BLOCK_CAP }, { label: '充条率', stat: 6, cap: METER_CAP }],
    [{ label: '暴击率', stat: 3, cap: CRIT_RATE_CAP }, { label: '暴击抗性', stat: GUARD.CR_RES, cap: 100 }],
    [{ label: '暴击伤害', stat: 2, cap: CRIT_DAMAGE_CAP }],
  ];

  function panelStats(result, options) {
    const gear = STAT_IDS.map(() => 0);
    const add = (arr, guest) => {
      for (const [stat, points] of arr) gear[stat] += linePercent(stat, points, guest);
    };
    result.plan.forEach(arr => add(arr, false));
    if (result.guest) add(result.guest.arr, true);

    const baseAtk = Math.round(options.baseAtk), baseHp = Math.round(options.baseHp);
    const defBase = options.tree ? 15 : 0;
    const spBase = cooldownBase(options.tree), tagBase = tagCooldownBase(options.tree);
    const values = gear.slice();
    const [cr, cd] = critBase(options.tree, options.noCritTree);
    values[1] = result.piercePct ?? gear[1];
    values[2] = result.cdPct ?? cd + gear[2];
    values[3] = result.crPct ?? cr + gear[3];
    values[4] = 20 + gear[4];
    values[GUARD.DEF] = result.defRaw ?? Math.max(result.defPct ?? 0, defBase + gear[GUARD.DEF]);
    values[GUARD.RES] = result.resRaw ?? Math.max(result.resPct ?? 0, gear[GUARD.RES]);
    values[GUARD.ACC] = result.accRaw ?? Math.max(result.accPct ?? 0, gear[GUARD.ACC]);
    values[GUARD.CR_RES] = result.critResPct ?? gear[GUARD.CR_RES];
    values[5] = -(spBase + gear[5]);
    values[13] = -(tagBase + gear[13]);

    return {
      headline: [
        { label: '攻击', base: baseAtk, value: Math.round(options.baseAtk * (1 + gear[0] / 100)) },
        { label: '血量', base: baseHp, value: Math.round(result.finalHp ?? options.baseHp * (1 + gear[GUARD.HP] / 100)) },
      ],
      rows: STAT_ROWS.map(pair => pair.map(({ label, stat, fixed, cap }) => {
        const raw = fixed ?? values[stat];
        const value = cap == null ? raw : cap < 0 ? Math.max(raw, cap) : Math.min(raw, cap);
        const overflow = raw - value;
        return overflow ? { label, value, overflow } : { label, value };
      })),
      meta: {
        baseAtk, baseHp, defBase,
        spBase: spBase ? -spBase : 0,
        tagBase: tagBase ? -tagBase : 0,
        crBase: cr,
        cdBase: cd,
      },
    };
  }

  function skillAllocation(result, statNames) {
    const rows = (arr = [], guest = false) => arr.map(([stat, points]) => ({
      label: statNames[stat],
      value: linePercent(stat, points, guest) * (stat === 5 || stat === 13 ? -1 : 1),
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
          owns(candidate) && !slots.includes(candidate) &&
          (moves[candidate].type !== 'BB3' || bb3 < BB3_LIMIT));
        if (!selected) continue;
        slots[i] = selected;
        if (moves[selected].type === 'BB3') bb3++;
        filled++;
      }
    }

    return { slots, guest, bb3, filled, bb3Limit: BB3_LIMIT };
  }

  return { panelStats, skillAllocation, exportLoadout };
}

if (typeof module !== 'undefined') module.exports = createExportCardModel;

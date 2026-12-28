function createSolverEngine() {
  /* Stats are percentage-point contributions. Entries past the damage stats are utility slots. */
  const STAT = Object.freeze({ ATK: 0, PIE: 1, CD: 2, CR: 3, EB: 4 });
  const TAG_STAT = 13;
  const STAT_IDS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, TAG_STAT];
  const GUARD = Object.freeze({ DEF: 10, CR_RES: 11, HP: 9, RES: 12, ACC: 7 });
  const BLOCK_STAT = 8;
  const ATTACK_DIMENSIONS = [0, 1, 2, 3, 4, 5, 6, 7, TAG_STAT, GUARD.HP, GUARD.DEF, BLOCK_STAT];
  const DEFENSE_DIMENSIONS = [GUARD.DEF, GUARD.CR_RES, GUARD.HP, GUARD.RES, GUARD.ACC, STAT.PIE, 6, STAT.ATK, BLOCK_STAT];
  const MODELED_STATS = 12;
  const DAMAGE_STATS = 5;
  const PIERCE_CAP = 50;
  // Special Cooldown and Tag Cooldown are capped at 50% total, including the
  // 15% granted by the full skill tree (gear may add at most 35% then).
  const COOLDOWN_CAP = 50;
  const TAG_COOLDOWN_CAP = 50;
  // Element Bonus includes the 20% elemental-advantage baseline. The game
  // caps the total at 50%, so any moved/current bonus above 30 points is wasted.
  const ELEMENT_CAP = 50;
  const CRIT_DAMAGE_CAP = 200;
  const CRIT_RATE_CAP = 100;
  const BLOCK_CAP = 100;
  const METER_CAP = 100;
  const EPSILON = 1e-7;

  // Reusable engine-level open-addressed hash memo pool (avoids per-solve Map & TypedArray allocation)
  const HASH_BITS = 16;
  const HASH_SIZE = 1 << HASH_BITS;
  const MAX_PROBE = 8;
  // Memoization must never grow without bound: a pathological search used to
  // fill the overflow Map until V8 threw "Map maximum size exceeded".
  // Keep the fast open-addressed table, but cap its overflow cache and avoid
  // allocating the full retake budget array when the budget is large.
  const MEMO_OVERFLOW_LIMIT = 30_000;
  const MEMO_RETAKE_OVERFLOW_LIMIT = 8_000;
  const MEMO_ARRAY_MAX_COST = 24;
  const MEMO_ARRAY_VALUE_MAX = 32767;
  const memoPool = [];
  let globalStamp = 1;

  function memoSet(cache, key, value, limit) {
    if (cache.size >= limit && !cache.has(key)) {
      const oldest = cache.keys().next();
      if (!oldest.done) cache.delete(oldest.value);
    }
    cache.set(key, value);
  }

  function acquireMemo(order, arrayMemo, maxCost, useFlat) {
    globalStamp = (globalStamp + 1) | 0;
    if (globalStamp <= 0) {
      globalStamp = 1;
      for (const slot of memoPool) if (slot.stamps) slot.stamps.fill(0);
    }
    let prefixes = 1, prefixCost = 0;
    for (let i = 0; i < order.length; i++) {
      let m = memoPool[i];
      if (!m) {
        m = memoPool[i] = { stamps: null, keysLo: null, keysHi: null, fixedVals: null,
          mask: -1, retakeVals: null, retakeStride: 0, budget: 0, overflow: new Map() };
      }
      if (m.overflow.size) m.overflow.clear();
      if (!useFlat) continue; // Sparse string/cost keys only use the overflow map.
      // A depth cannot have more distinct prefixes than its Cartesian product.
      // Give the small root tables spare hash capacity; keep the same ceiling
      // and exact key comparison / overflow path for larger searches.
      let size = 1;
      const desired = Math.min(HASH_SIZE, prefixes * 4);
      while (size < desired) size *= 2;
      prefixes = Math.min(HASH_SIZE, prefixes * order[i].group.length);
      if (size > m.mask + 1) {
        m.mask = size - 1;
        m.stamps = new Int32Array(size);
        m.keysLo = new Float64Array(size);
        m.keysHi = new Float64Array(size);
        m.fixedVals = new Int32Array(size);
        m.retakeVals = null;
        m.retakeStride = 0;
      }
      if (arrayMemo) {
        // At depth i only costs incurred by the first i rows can be queried.
        m.budget = Math.min(maxCost, prefixCost);
        if (m.retakeStride <= m.budget) {
          m.retakeStride = m.budget + 1;
          m.retakeVals = new Int16Array((m.mask + 1) * m.retakeStride);
        }
        prefixCost += order[i].maxCost;
      }
    }
    return globalStamp;
  }

  function linePercent(stat, points, guest) {
    if (guest) return 2 * (points + 1);
    const startsAtSix = stat === STAT.ATK || stat === GUARD.HP || stat === GUARD.CR_RES;
    return 3 * (points + 1) + (startsAtSix ? 3 : 0);
  }

  // Only the first 50 points of Piercing affect damage. Keep a raw overcap
  // tie-breaker so equal-damage plans prefer not to waste stats above it.
  const pierceWaste = points => Math.max(0, points - PIERCE_CAP);

  function critBase(tree, noCritTree) {
    return tree && !noCritTree ? [20, 35] : [5, 20];
  }

  // 满技能树自带 15% 特招冷却缩减。求解器内部把它作为基础值，
  // 额外属性要求只计算还需要从词条/点数补足的差额。
  function cooldownBase(tree) {
    return tree ? 15 : 0;
  }

  // Full skill tree also grants 15% Tag Cooldown reduction as a base stat.
  function tagCooldownBase(tree) {
    return tree ? 15 : 0;
  }

  function retakeCostFast(c0, c1, c2, s0, s1, s2, wantSteps) {
    const e0 = c0 != null && c0 !== s0;
    const e1 = c1 != null && c1 !== s1;
    const e2 = c2 != null && c2 !== s2;
    const slots = (e0 ? 1 : 0) + (e1 ? 1 : 0) + (e2 ? 1 : 0);
    if (!wantSteps || slots < 2) return slots;
    const cycle = (e0 && e1 && c0 === s1 && c1 === s0) ||
      (e0 && e2 && c0 === s2 && c2 === s0) ||
      (e1 && e2 && c1 === s2 && c2 === s1) ||
      (e0 && e1 && e2 && ((c0 === s1 && c1 === s2 && c2 === s0) || (c0 === s2 && c2 === s1 && c1 === s0)));
    return slots + (cycle ? 1 : 0);
  }

  function retakeChanges(current, arr) {
    const c0 = current[0], c1 = current[1], c2 = current[2];
    if ((c0 != null && (c0 === c1 || c0 === c2)) || (c1 != null && c1 === c2)) {
      const edges = new Map();
      arr.forEach(([stat], i) => {
        const old = current[i];
        if (old != null && old !== stat) edges.set(old, stat);
      });
      let cycles = 0;
      const visited = new Set();
      for (const start of edges.keys()) {
        const chain = new Set();
        let stat = start;
        while (edges.has(stat) && !visited.has(stat)) {
          visited.add(stat);
          chain.add(stat);
          stat = edges.get(stat);
        }
        if (chain.has(stat)) cycles++;
      }
      return { slots: edges.size, cycles, steps: edges.size + cycles };
    }
    const s0 = arr[0][0], s1 = arr[1][0], s2 = arr[2][0];
    const slots = retakeCostFast(c0, c1, c2, s0, s1, s2, false);
    const steps = retakeCostFast(c0, c1, c2, s0, s1, s2, true);
    return { slots, cycles: steps - slots, steps };
  }

  function genConfigs(move, pool, guest, active, metric, dimensions, utilityCaps, upperLimits) {
    const current = move.cur || [null, null, null];
    const locks = metric ? current.map((stat, i) => move.locks?.[i] ? stat : null)
      : move.locks || [null, null, null];
    const configs = new Map();
    const p0 = move.pts[0], p1 = move.pts[1], p2 = move.pts[2];
    const c0 = current[0], c1 = current[1], c2 = current[2];
    const l0 = locks[0], l1 = locks[1], l2 = locks[2];
    const wantSteps = metric === 'steps';
    const hasMetric = !!metric;

    // 仅保留本招式有效词条 + 现有词条 + 至多 3 个占位功能词条，大幅缩减排列数且完全等价
    const dimOf = new Int32Array(STAT_IDS.length).fill(-1);
    const pct0 = new Float64Array(STAT_IDS.length);
    const pct1 = new Float64Array(STAT_IDS.length);
    const pct2 = new Float64Array(STAT_IDS.length);
    let maxDigit = 0;
    let wholePercent = true;
    for (let s = 0; s < STAT_IDS.length; s++) {
      const d = (dimensions || ATTACK_DIMENSIONS).indexOf(s);
      if (d >= 0 && active[d]) {
        dimOf[s] = d;
        const v0 = linePercent(s, p0, guest);
        const v1 = linePercent(s, p1, guest);
        const v2 = linePercent(s, p2, guest);
        pct0[s] = v0; pct1[s] = v1; pct2[s] = v2;
        if (![v0, v1, v2].every(v => Number.isSafeInteger(v) && v >= 0)) wholePercent = false;
        maxDigit = Math.max(maxDigit, v0, v1, v2);
      }
    }
    // A move has three distinct stat IDs and each tracks a distinct dimension.
    // Thus each digit is at most one line's contribution. Use a string key
    // when packing all dimensions would exceed the safe integer range.
    const radix = Math.max(2, maxDigit + 1);
    const smallPct = wholePercent && maxDigit < 128; // four-digit Pareto key below
    const numericConfigKey = wholePercent && Number.isSafeInteger(radix ** MODELED_STATS)
      && (!utilityCaps || utilityCaps.every(cap => !Number.isFinite(cap) || Number.isSafeInteger(cap)));
    // Clip utility contributions only at positive floors without upper bounds.
    // No-crit fillers and stats with overflow limits keep their full values.
    const bounded = upperLimits?.map(limit => limit < Infinity) || [];
    const [cap0, cap1, cap2, cap3, cap4, cap5, cap6] = (utilityCaps || []).map((cap, i) =>
      cap > 0 && !bounded[i + DAMAGE_STATS] ? cap : Infinity);

    let localPool = pool;
    if (hasMetric) {
      const keep = [];
      let fillers = 0;
      for (const s of pool) {
        if (dimOf[s] >= 0 || current.includes(s) || locks.includes(s)) keep.push(s);
        else if (fillers < 3) { keep.push(s); fillers++; }
      }
      localPool = keep;
    }
    const ch0 = l0 != null ? [l0] : (hasMetric && c0 != null && !localPool.includes(c0) ? [...localPool, c0] : localPool);
    const ch1 = l1 != null ? [l1] : (hasMetric && c1 != null && !localPool.includes(c1) ? [...localPool, c1] : localPool);
    const ch2 = l2 != null ? [l2] : (hasMetric && c2 != null && !localPool.includes(c2) ? [...localPool, c2] : localPool);

    const tb = Array(MODELED_STATS).fill(0);
    for (let i0 = 0; i0 < ch0.length; i0++) {
      const s0 = ch0[i0];
      if (l0 == null && (l1 === s0 || l2 === s0)) continue;
      const d0 = dimOf[s0];
      for (let i1 = 0; i1 < ch1.length; i1++) {
        const s1 = ch1[i1];
        if (s1 === s0) continue;
        if (l1 == null && (l0 === s1 || l2 === s1)) continue;
        const d1 = dimOf[s1];
        for (let i2 = 0; i2 < ch2.length; i2++) {
          const s2 = ch2[i2];
          if (s2 === s0 || s2 === s1) continue;
          if (l2 == null && (l0 === s2 || l1 === s2)) continue;
          const d2 = dimOf[s2];
          tb.fill(0);
          if (d0 >= 0) tb[d0] += pct0[s0];
          if (d1 >= 0) tb[d1] += pct1[s1];
          if (d2 >= 0) tb[d2] += pct2[s2];
          if (utilityCaps) {
            if (tb[5] > cap0) tb[5] = cap0;
            if (tb[6] > cap1) tb[6] = cap1;
            if (tb[7] > cap2) tb[7] = cap2;
            if (tb[8] > cap3) tb[8] = cap3;
            if (tb[9] > cap4) tb[9] = cap4;
            if (tb[10] > cap5) tb[10] = cap5;
            if (tb[11] > cap6) tb[11] = cap6;
          }
          const t0 = tb[0], t1 = tb[1], t2 = tb[2], t3 = tb[3], t4 = tb[4];
          const t5 = tb[5], t6 = tb[6], t7 = tb[7], t8 = tb[8], t9 = tb[9];
          const t10 = tb[10], t11 = tb[11];
          let key = numericConfigKey
            ? (((((((((((t0 * radix + t1) * radix + t2) * radix + t3) * radix + t4) * radix + t5) * radix + t6) * radix + t7) * radix + t8) * radix + t9) * radix + t10) * radix + t11)
            : `${t0},${t1},${t2},${t3},${t4},${t5},${t6},${t7},${t8},${t9},${t10},${t11}`;
          const cost = hasMetric ? retakeCostFast(c0, c1, c2, s0, s1, s2, wantSteps) : 0;
          const previous = configs.get(key);
          if (!previous || cost < previous.cost) {
            configs.set(key, {
              totals: [t0, t1, t2, t3, t4, t5, t6, t7, t8, t9, t10, t11],
              arr: [[s0, p0], [s1, p1], [s2, p2]],
              cost,
              _score: 0,
            });
          }
        }
      }
    }

    // For the same values in every other dimension, more crit damage or
    // defensive HP at the same cost dominates when dimension 2 is unbounded.
    const [lim0, lim1, lim2, lim3, lim4, lim5, lim6, lim7, lim8, lim9, lim10, lim11] = bounded;
    const byAPCE = new Map();
    const utilZero = !(active[5] || active[6] || active[7] || active[8] || active[9] || active[10] || active[11]);
    for (const cfg of configs.values()) {
      const t = cfg.totals;
      const pk = smallPct && utilZero
        ? ((t[0] * 128 + t[1]) * 128 + t[3]) * 128 + t[4]
        : `${t[0]},${t[1]},${t[3]},${t[4]},${t[5]},${t[6]},${t[7]},${t[8]},${t[9]},${t[10]},${t[11]}`;
      let list = byAPCE.get(pk);
      if (!list) { byAPCE.set(pk, [cfg]); continue; }
      let dominated = false;
      for (let j = list.length - 1; j >= 0; j--) {
        const o = list[j];
        if ((lim2 ? o.totals[2] === t[2] : o.totals[2] >= t[2]) && o.cost <= cfg.cost) { dominated = true; break; }
        if ((lim2 ? t[2] === o.totals[2] : t[2] >= o.totals[2]) && cfg.cost <= o.cost) list.splice(j, 1);
      }
      if (!dominated) list.push(cfg);
    }
    const out = [];
    for (const list of byAPCE.values()) for (const cfg of list) out.push(cfg);

    // At a finite upper bound, a smaller subtotal may fit alongside later
    // moves. Require equality in those dimensions when pruning.
    const frontier = [];
    for (let i = 0; i < out.length; i++) {
      const cfg = out[i], ct = cfg.totals;
      let dominated = false;
      for (let j = frontier.length - 1; j >= 0; j--) {
        const other = frontier[j], ot = other.totals;
        const noWorse =
          (lim0 ? ot[0] === ct[0] : ot[0] >= ct[0]) &&
          (lim1 ? ot[1] === ct[1] : ot[1] >= ct[1]) &&
          (lim2 ? ot[2] === ct[2] : ot[2] >= ct[2]) &&
          (lim3 ? ot[3] === ct[3] : ot[3] >= ct[3]) &&
          (lim4 ? ot[4] === ct[4] : ot[4] >= ct[4]) &&
          (lim5 ? ot[5] === ct[5] : ot[5] >= ct[5]) &&
          (lim6 ? ot[6] === ct[6] : ot[6] >= ct[6]) &&
          (lim7 ? ot[7] === ct[7] : ot[7] >= ct[7]) &&
          (lim8 ? ot[8] === ct[8] : ot[8] >= ct[8]) &&
          (lim9 ? ot[9] === ct[9] : ot[9] >= ct[9]) &&
          (lim10 ? ot[10] === ct[10] : ot[10] >= ct[10]) &&
          (lim11 ? ot[11] === ct[11] : ot[11] >= ct[11]);
        if (noWorse && other.cost <= cfg.cost) { dominated = true; break; }
        const notBetter =
          (lim0 ? ct[0] === ot[0] : ct[0] >= ot[0]) &&
          (lim1 ? ct[1] === ot[1] : ct[1] >= ot[1]) &&
          (lim2 ? ct[2] === ot[2] : ct[2] >= ot[2]) &&
          (lim3 ? ct[3] === ot[3] : ct[3] >= ot[3]) &&
          (lim4 ? ct[4] === ot[4] : ct[4] >= ot[4]) &&
          (lim5 ? ct[5] === ot[5] : ct[5] >= ot[5]) &&
          (lim6 ? ct[6] === ot[6] : ct[6] >= ot[6]) &&
          (lim7 ? ct[7] === ot[7] : ct[7] >= ot[7]) &&
          (lim8 ? ct[8] === ot[8] : ct[8] >= ot[8]) &&
          (lim9 ? ct[9] === ot[9] : ct[9] >= ot[9]) &&
          (lim10 ? ct[10] === ot[10] : ct[10] >= ot[10]) &&
          (lim11 ? ct[11] === ot[11] : ct[11] >= ot[11]);
        if (notBetter && cfg.cost <= other.cost) frontier.splice(j, 1);
      }
      if (!dominated) frontier.push(cfg);
    }
    return frontier;
  }

  function elementTotal(baseEB, e) {
    const total = baseEB + e;
    return total < ELEMENT_CAP ? total : ELEMENT_CAP;
  }

  function attackContext(opt) {
    const [panelCR, panelCD] = critBase(opt.tree, opt.noCritTree);
    const critScale = opt.deathMark ? 1.5 : 1;
    const cdGearCap = Math.max(0, CRIT_DAMAGE_CAP - panelCD);
    // Element Bonus target is the total the player wants counted, including the
    // free 20% elemental advantage. 0 disables it; 50 is the game cap.
    const ebTarget = opt.useEB ? Math.min(ELEMENT_CAP, Math.max(0, opt.ebTarget ?? ELEMENT_CAP)) : 0;
    const baseEB = Math.min(20, ebTarget);
    return {
      panelCR, panelCD, cdGearCap, cdCap: CRIT_DAMAGE_CAP,
      baseCR: opt.precision ? 100 : panelCR,
      // Apply Death Mark to the entire critical hit in the linear search formula.
      baseCD: panelCD + 100 - 100 / critScale,
      critScale, critCap: CRIT_RATE_CAP,
      baseEB,
      // Element Bonus the moves and gear may add on top of the free baseline.
      ebRoom: Math.max(0, ebTarget - baseEB),
      ebTarget,
      useEB: !!opt.useEB, combatAtk: opt.combatAtk || 0,
      enemyDef: opt.deadeye ? 0 : opt.enemyDef,
      pierceCap: opt.deadeye ? 0 : PIERCE_CAP,
    };
  }

  function damageFactor(a, p, d, c, e, ctx) {
    const effectiveCD = d < ctx.cdGearCap ? d : ctx.cdGearCap;
    return (100 + ctx.combatAtk + a) *
      (100 - ctx.enemyDef * (1 - (p < ctx.pierceCap ? p : ctx.pierceCap) / 100)) *
      (1 + critSlope(c, ctx) * (ctx.baseCD + effectiveCD)) *
      (100 + (ctx.useEB ? elementTotal(ctx.baseEB, e) : 0));
  }

  function critSlope(cr, ctx) {
    const eff = ctx.baseCR + cr;
    return (eff < ctx.critCap ? eff : ctx.critCap) * ctx.critScale / 10_000;
  }

  function evaluateAttack([atkPct, piercePct, cd, cr, eb], opt, ctx = attackContext(opt)) {
    const effectivePierce = Math.min(ctx.pierceCap, piercePct);
    const effectiveCR = Math.min(ctx.critCap, ctx.baseCR + cr);
    const effectiveCD = Math.min(ctx.cdGearCap, cd);
    const enrageMult = 1 + .2 * (opt.enrage || 0);
    return {
      damage: opt.baseAtk * enrageMult * damageFactor(atkPct, piercePct, cd, cr, eb, ctx) / 1e6,
      atkPct, piercePct, cdPct: ctx.panelCD + cd, crPct: ctx.panelCR + cr,
      effectiveCD: ctx.panelCD + effectiveCD, effectiveCR, effectivePierce, effectiveDef: ctx.enemyDef * (1 - effectivePierce / 100),
      ebPct: ctx.useEB ? elementTotal(ctx.baseEB, eb) : 0,
      ebRawPct: ctx.useEB ? ctx.baseEB + eb : 0,
      finalAtk: opt.baseAtk * (1 + (atkPct + ctx.combatAtk) / 100),
    };
  }

  function defenseContext(opt) {
    return {
      baseDef: opt.tree ? 15 : 0,
      enemyPierce: opt.enemyPierce ?? 50,
      enemyCR: opt.enemyCR ?? 100,
      enemyCD: opt.enemyCD ?? 110,
    };
  }

  /* Piercing scales the panel value down instead of cancelling it: 50% DEF
   * against 50% piercing still leaves 25% DEF. */
  function effectiveDefense(def, ctx) {
    const panel = Math.min(50, ctx.baseDef + def);
    return panel * (1 - Math.min(100, Math.max(0, ctx.enemyPierce)) / 100);
  }

  function defenseFactor(def, critRes, hp, ctx) {
    const crit = Math.max(0, ctx.enemyCR - critRes);
    return (100 + hp) / ((1 - effectiveDefense(def, ctx) / 100) * (1 + (crit / 100) * (ctx.enemyCD / 100)));
  }

  /* Give the suffix a freely transferable pool of percentage points. Account for
   * required RES/ACC first. At each DEF value the ratio is monotonic in CR resist
   * on either side of the enemy CR cap, so only the endpoints and cap neighbors
   * can maximize it. All leftover points become HP capped at suffix HP upper bound. */
  function defenseCanBeat(a, p, d, c, e, bounds, effBudget, need, ctx, step, minVal, allowTie) {
    const { min, max } = bounds;
    const [aMin, pMin, dMin, cMin, eMin] = min;
    const reqC = need[3] > c + cMin ? Math.ceil((need[3] - c - cMin) / step) * step : 0;
    const reqE = need[4] > e + eMin ? Math.ceil((need[4] - e - eMin) / step) * step : 0;
    const spendable = effBudget - aMin - pMin - dMin - cMin - eMin - reqC - reqE;
    const minSpendDef = need[0] > a + aMin ? Math.ceil((need[0] - a - aMin) / step) * step : 0;
    const minSpendCrit = need[1] > p + pMin ? Math.ceil((need[1] - p - pMin) / step) * step : 0;
    if (minSpendDef + minSpendCrit > spendable || minSpendCrit > max[1] - pMin) return false;
    const capDef = Math.max(minSpendDef, Math.ceil((50 - ctx.baseDef - a - aMin) / step) * step);
    const maxSpendDef = Math.min(spendable - minSpendCrit, max[0] - aMin, capDef);
    const baseCritRes = p + pMin;
    const belowCritCap = Math.max(0, Math.floor((ctx.enemyCR - baseCritRes) / step) * step);
    const aboveCritCap = Math.max(0, Math.ceil((ctx.enemyCR - baseCritRes) / step) * step);
    const maxHpTotal = d + max[2];
    const thresh = allowTie ? minVal - EPSILON : minVal + EPSILON;
    for (let def = minSpendDef; def <= maxSpendDef; def += step) {
      const left = spendable - def;
      const maxCrit = Math.min(left, max[1] - pMin);
      if (maxCrit < minSpendCrit) continue;
      const actualDef = a + aMin + def;
      const rawHp = d + dMin + left;
      const h0 = rawHp - minSpendCrit;
      if (defenseFactor(actualDef, baseCritRes + minSpendCrit, h0 < maxHpTotal ? h0 : maxHpTotal, ctx) > thresh) return true;
      const lower = Math.min(belowCritCap, maxCrit);
      if (lower > minSpendCrit) {
        const hl = rawHp - lower;
        if (defenseFactor(actualDef, baseCritRes + lower, hl < maxHpTotal ? hl : maxHpTotal, ctx) > thresh) return true;
      }
      if (aboveCritCap > Math.max(lower, minSpendCrit) && aboveCritCap <= maxCrit) {
        const ha = rawHp - aboveCritCap;
        if (defenseFactor(actualDef, baseCritRes + aboveCritCap, ha < maxHpTotal ? ha : maxHpTotal, ctx) > thresh) return true;
      }
    }
    return false;
  }

  function summarizeConfigs(configs) {
    const min = Array(MODELED_STATS).fill(Infinity);
    const max = Array(MODELED_STATS).fill(0);
    let budget = 0, max13 = 0, max01 = 0, max34 = 0, max034 = 0, max0134 = 0, maxUtility = 0, maxAll = 0;
    for (let i = 0; i < configs.length; i++) {
      const t = configs[i].totals;
      const t0 = t[0], t1 = t[1], t2 = t[2], t3 = t[3], t4 = t[4];
      const t5 = t[5], t6 = t[6], t7 = t[7], t8 = t[8], t9 = t[9], t10 = t[10], t11 = t[11];
      if (t0 < min[0]) min[0] = t0; if (t0 > max[0]) max[0] = t0;
      if (t1 < min[1]) min[1] = t1; if (t1 > max[1]) max[1] = t1;
      if (t2 < min[2]) min[2] = t2; if (t2 > max[2]) max[2] = t2;
      if (t3 < min[3]) min[3] = t3; if (t3 > max[3]) max[3] = t3;
      if (t4 < min[4]) min[4] = t4; if (t4 > max[4]) max[4] = t4;
      if (t5 < min[5]) min[5] = t5; if (t5 > max[5]) max[5] = t5;
      if (t6 < min[6]) min[6] = t6; if (t6 > max[6]) max[6] = t6;
      if (t7 < min[7]) min[7] = t7; if (t7 > max[7]) max[7] = t7;
      if (t8 < min[8]) min[8] = t8; if (t8 > max[8]) max[8] = t8;
      if (t9 < min[9]) min[9] = t9; if (t9 > max[9]) max[9] = t9;
      if (t10 < min[10]) min[10] = t10; if (t10 > max[10]) max[10] = t10;
      if (t11 < min[11]) min[11] = t11; if (t11 > max[11]) max[11] = t11;
      const s13 = t1 + t3; if (s13 > max13) max13 = s13;
      const s01 = t0 + t1; if (s01 > max01) max01 = s01;
      const s34 = t3 + t4; if (s34 > max34) max34 = s34;
      const s034 = t0 + s34; if (s034 > max034) max034 = s034;
      const s0134 = s034 + t1; if (s0134 > max0134) max0134 = s0134;
      const dmgTot = s0134 + t2; if (dmgTot > budget) budget = dmgTot;
      const utilTot = t5 + t6 + t7 + t8 + t9 + t10 + t11; if (utilTot > maxUtility) maxUtility = utilTot;
      const allTot = dmgTot + utilTot; if (allTot > maxAll) maxAll = allTot;
    }
    return { min, max, budget, max13, max01, max34, max034, max0134, maxUtility, maxAll };
  }

  function addBounds(a, b) {
    const min = Array(MODELED_STATS);
    const max = Array(MODELED_STATS);
    for (let s = 0; s < MODELED_STATS; s++) {
      min[s] = a.min[s] + b.min[s];
      max[s] = a.max[s] + b.max[s];
    }
    return {
      min, max,
      budget: a.budget + b.budget,
      max13: a.max13 + b.max13,
      max01: a.max01 + b.max01,
      max34: a.max34 + b.max34,
      max034: a.max034 + b.max034,
      max0134: a.max0134 + b.max0134,
      maxUtility: a.maxUtility + b.maxUtility,
      maxAll: a.maxAll + b.maxAll,
    };
  }

  function mergeBounds(a, b) {
    const min = Array(MODELED_STATS);
    const max = Array(MODELED_STATS);
    for (let s = 0; s < MODELED_STATS; s++) {
      min[s] = a.min[s] < b.min[s] ? a.min[s] : b.min[s];
      max[s] = a.max[s] > b.max[s] ? a.max[s] : b.max[s];
    }
    return {
      min, max,
      budget: a.budget > b.budget ? a.budget : b.budget,
      max13: a.max13 > b.max13 ? a.max13 : b.max13,
      max01: a.max01 > b.max01 ? a.max01 : b.max01,
      max34: a.max34 > b.max34 ? a.max34 : b.max34,
      max034: a.max034 > b.max034 ? a.max034 : b.max034,
      max0134: a.max0134 > b.max0134 ? a.max0134 : b.max0134,
      maxUtility: a.maxUtility > b.maxUtility ? a.maxUtility : b.maxUtility,
      maxAll: a.maxAll > b.maxAll ? a.maxAll : b.maxAll,
    };
  }

  /* Relax unused points into a freely divisible budget. For a fixed crit rate,
   * attack, element and crit damage become linear factors with the same slope
   * after scaling. Their product is maximized by raising the smallest first. */
  function balance(a, b, c, budget, step) {
    const twoFactors = c === Infinity;
    const low = Math.min(a, b, c);
    const high = Math.max(a, b === Infinity ? a : b, twoFactors ? low : c);
    const middle = twoFactors ? high : a + b + c - low - high;
    let level = low + budget;
    if (level > middle) level = (low + middle + budget) / 2;
    if (!twoFactors && level > high) level = (low + middle + high + budget) / 3;
    let da = Math.max(0, Math.floor((level - a) / step + 1e-9)) * step;
    let db = Math.max(0, Math.floor((level - b) / step + 1e-9)) * step;
    let dc = Math.max(0, Math.floor((level - c) / step + 1e-9)) * step;
    for (let spare = budget - da - db - dc; spare >= step; spare -= step) {
      if (a + da <= Math.min(b + db, c + dc)) da += step;
      else if (b + db <= c + dc) db += step;
      else dc += step;
    }
    // In the three-factor case b is elemental damage. If the unconstrained
    // product peaks above the cap, the best discrete split is on one of
    // its two neighboring rolls. Return the surplus to ATK and crit damage.
    if (!twoFactors && b + db > 100 + ELEMENT_CAP) {
      const cap = 100 + ELEMENT_CAP;
      const top = Math.max(0, Math.ceil((cap - b) / step)) * step;
      const capped = cap * balance(a, c, Infinity, budget - top, step);
      if (!top || b + top === cap) return capped;
      return Math.max(capped, (b + top - step) * balance(a, c, Infinity, budget - top + step, step));
    }
    return (a + da) * (b + db) * (twoFactors ? 1 : c + dc);
  }

  function balanceCont(a, b, c, budget) {
    if (c === Infinity) {
      if (b === Infinity) return a + budget;
      const low = a < b ? a : b;
      const high = a < b ? b : a;
      if (low + budget <= high) return (low + budget) * high;
      const lv = (low + high + budget) * 0.5;
      return lv * lv;
    }
    let low = a, mid = b, high = c, tmp;
    if (low > mid) { tmp = low; low = mid; mid = tmp; }
    if (mid > high) { tmp = mid; mid = high; high = tmp; }
    if (low > mid) { tmp = low; low = mid; mid = tmp; }
    if (low + budget <= mid) return (low + budget) * mid * high;
    const lv2 = (low + mid + budget) * 0.5;
    if (lv2 <= high) return lv2 * lv2 * high;
    const lv3 = (low + mid + high + budget) / 3;
    return lv3 * lv3 * lv3;
  }

  function pierceContUpper(pBase, maxDx, a, b, c, spend, defScale) {
    let f0 = a, f1 = b, f2 = c, n = 1;
    if (f1 < Infinity) n++;
    if (f2 < Infinity) {
      n++;
      if (f1 === Infinity) { f1 = f2; f2 = Infinity; }
    }
    if (n >= 2 && f0 > f1) { const t = f0; f0 = f1; f1 = t; }
    if (n === 3) {
      if (f1 > f2) { const t = f1; f1 = f2; f2 = t; }
      if (f0 > f1) { const t = f0; f0 = f1; f1 = t; }
    }
    let x0 = pBase, x1 = f0, x2 = n >= 2 ? f1 : Infinity, x3 = n === 3 ? f2 : Infinity, t;
    if (x0 > x1) { t = x0; x0 = x1; x1 = t; }
    if (n >= 2 && x1 > x2) { t = x1; x1 = x2; x2 = t; if (x0 > x1) { t = x0; x0 = x1; x1 = t; } }
    if (n === 3 && x2 > x3) {
      t = x2; x2 = x3; x3 = t;
      if (x1 > x2) { t = x1; x1 = x2; x2 = t; if (x0 > x1) { t = x0; x0 = x1; x1 = t; } }
    }
    let level = x0 + spend;
    if (level > x1) level = (x0 + x1 + spend) * 0.5;
    if (n >= 2 && level > x2) level = (x0 + x1 + x2 + spend) / 3;
    if (n === 3 && level > x3) level = (x0 + x1 + x2 + x3 + spend) * 0.25;
    const dx = level - pBase;
    if (dx <= 0) return defScale * pBase * balanceCont(a, b, c, spend) * (1 + 1e-12);
    if (dx >= maxDx) return defScale * (pBase + maxDx) * balanceCont(a, b, c, spend - maxDx) * (1 + 1e-12);
    return defScale * (pBase + dx) * balanceCont(a, b, c, spend - dx) * (1 + 1e-12);
  }

  function packGroupArrays(order) {
    for (let i = 0; i < order.length; i++) {
      const grp = order[i].group;
      const len = grp.length;
      if (!order[i].ta || order[i].ta.length !== len) {
        order[i].ta = new Float64Array(len);
        order[i].tp = new Float64Array(len);
        order[i].td = new Float64Array(len);
        order[i].tc = new Float64Array(len);
        order[i].te = new Float64Array(len);
        order[i].tq = new Float64Array(len);
        order[i].tm = new Float64Array(len);
        order[i].tr = new Float64Array(len);
        order[i].ttag = new Float64Array(len);
        order[i].th = new Float64Array(len);
        order[i].tdf = new Float64Array(len);
        order[i].tbl = new Float64Array(len);
        order[i].tcost = new Int32Array(len);
      }
      const { ta, tp, td, tc, te, tq, tm, tr, ttag, th, tdf, tbl, tcost } = order[i];
      for (let j = 0; j < len; j++) {
        const cfg = grp[j], t = cfg.totals;
        ta[j] = t[0]; tp[j] = t[1]; td[j] = t[2]; tc[j] = t[3]; te[j] = t[4];
        tq[j] = t[5]; tm[j] = t[6]; tr[j] = t[7]; ttag[j] = t[8]; th[j] = t[9];
        tdf[j] = t[10]; tbl[j] = t[11];
        tcost[j] = cfg.cost;
      }
    }
  }

  const unknownPoint = n => n == null || n === '';

  // Planning variables are not zero-valued rolls. Keep each supplied point
  // count (including 0); distribute the remainder of the per-move budget only
  // over unknown cells. Fully recorded rows retain the legacy level semantics.
  function pointChoices(row, guest, unified) {
    if (!row || !Array.isArray(row.pts) || row.pts.length !== 3) throw new RangeError('Invalid move point distribution');
    const gaps = [], pts = [...row.pts];
    let sum = 0;
    for (let k = 0; k < 3; k++) {
      if (unified && unknownPoint(pts[k])) gaps.push(k);
      else if (!Number.isSafeInteger(pts[k]) || pts[k] < 0) throw new RangeError('Invalid move point distribution');
      else sum += pts[k];
    }
    const budget = gaps.length ? row.pointBudget ?? (guest ? 19 : Math.max(14, sum)) : sum;
    if (!Number.isSafeInteger(budget) || budget < sum || !Number.isSafeInteger(18 + 3 * budget) || (guest && budget > 19))
      throw new RangeError('Invalid move point total');
    if (!gaps.length) return [pts];
    const left = budget - sum;
    // Never allocate an unbounded array for a malformed/custom budget.
    if (gaps.length > 1 && (gaps.length === 2 ? left + 1 : (left + 2) * (left + 1) / 2) > 4096)
      throw new RangeError('STRICT_RETAKE_SEARCH_LIMIT');
    const out = [];
    function split(i, n) {
      const k = gaps[i];
      if (i === gaps.length - 1) { pts[k] = n; out.push([...pts]); return; }
      for (let v = 0; v <= n; v++) { pts[k] = v; split(i + 1, n - v); }
    }
    split(0, left);
    // At equal feasibility and cost, prefer a balanced proposal; each legal
    // allocation remains in the domain, including concentrated 14/0/0 rolls.
    const spread = a => Math.max(...a) - Math.min(...a);
    out.sort((a,b) => spread(a)-spread(b) || b[0]-a[0] || b[1]-a[1]);
    return out;
  }

  // Minimum real retakes is a feasibility problem, not a damage-vs-budget
  // frontier. Search increasing budgets and stop at the FIRST provable witness.
  // Never feed a near miss, partial input or an unfinished search to the UI.
  function minimumRetakes(rows, regularCount, opt, dims, lower, upper, makePlan, canRoll, wantSteps = true) {
    let visits = 0;
    const workLimit = Number.isSafeInteger(opt.strictRetakeWorkLimit)
      ? Math.max(1, Math.min(4_000_000, opt.strictRetakeWorkLimit)) : 4_000_000;
    // All actual gear values are integers, including guest and zero-point rolls.
    lower = lower.map(Math.ceil); upper = upper.map(Math.floor);
    let baseline = null;
    const result = (status, plan = null) => ({
      retakeStatus: status, minimumSteps: plan?.cost ?? null, minimumPlan: plan,
      baseline, tiers: plan ? [...Array(plan.cost).fill(null), plan] : [],
      incomplete: status === 'incomplete', states: visits,
    });
    const unified = opt.unifiedPlanning === true;
    let incomplete = rows.length === 0;
    const distributions = [];
    let totalBound = 0;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      distributions[i] = pointChoices(row, i === regularCount, unified);
      const sum = distributions[i][0].reduce((a, b) => a + b, 0);
      totalBound += 18 + 3 * sum;
      if (!Number.isSafeInteger(totalBound) || (i === regularCount && sum > 19))
        throw new RangeError('Invalid move point total');
      const current = row.cur || [];
      if (current.length > 3 || current.some(s => s != null && !STAT_IDS.includes(s)) ||
          new Set(current.filter(s => s != null)).size !== current.filter(s => s != null).length)
        throw new RangeError('Invalid current move stats');
      if ([0, 1, 2].some(k => current[k] == null || unknownPoint(row.pts[k]))) incomplete = true;
    }
    if (incomplete && (!unified || !rows.length)) return result('incomplete');
    const within = v => lower.every((goal, d) => v[d] >= goal && v[d] <= upper[d]);
    const summarize = (arrs, cost) => {
      const totals = Array(MODELED_STATS).fill(0);
      arrs.forEach((arr, i) => arr.forEach(([s, p]) => {
        const d = dims.indexOf(s);
        if (d >= 0) totals[d] += linePercent(s, p, i === regularCount);
      }));
      return makePlan(arrs, totals, cost, within(totals));
    };
    if (!incomplete) {
      baseline = summarize(rows.map(row => row.cur.map((s,k) => [s,row.pts[k]])), 0);
      if (baseline.feasible) return result('optimal', baseline);
    }
    if (lower.some((n, d) => n > upper[d])) return result('infeasible');

    const dimFor = STAT_IDS.map(s => dims.indexOf(s));
    const required = dims.filter((s, d) => lower[d] > 0);
    // For feasibility, any newly assigned stat with no floor is just a filler.
    // Three unconstrained, distinct stats suffice to replace such fillers
    // without increasing cost or introducing a swap cycle. Retain every
    // original identity independently for actual step costs and slot locks.
    const substitutes = dims.concat(STAT_IDS).filter((s, j, arr) =>
      canRoll(s) && arr.indexOf(s) === j && (dimFor[s] < 0 || (lower[dimFor[s]] === 0 && upper[dimFor[s]] === Infinity))
    ).slice(0, 3);
    const tracked = dims.map((s, d) => d).filter(d => lower[d] > 0 || upper[d] < Infinity);
    const lo = tracked.map(d => lower[d]), hi = tracked.map(d => upper[d]);
    const size = lo.length, all = size;
    const trackedOf = STAT_IDS.map(s => tracked.indexOf(dimFor[s]));
    const groups = rows.map((row, index) => {
      const guest = index === regularCount, cur = [0,1,2].map(k => row.cur?.[k] ?? null);
      const pool = [...new Set([...cur.filter(s => s != null), ...required, ...substitutes])];
      const choices = cur.map((s, k) => s != null && (row.locks?.[k] || (guest && opt.keepGuest)) ? [s] : pool);
      const byVector = new Map();
      for (const a of choices[0]) for (const b of choices[1]) for (const c of choices[2]) {
        if (a === b || a === c || b === c) continue;
        const ids = [a,b,c], cost = retakeCostFast(...cur, a,b,c, wantSteps);
        for (const points of distributions[index]) {
          const v = Array(size).fill(0);
          for (let k = 0; k < 3; k++) {
            const s = ids[k], d = trackedOf[s];
            if (d >= 0) v[d] += linePercent(s, points[k], guest);
          }
          if (v.some((n,d) => n > hi[d])) continue;
          // Never clip upper-bounded dimensions; raw panel overflow matters.
          for (let d=0; d<size; d++) if (hi[d]===Infinity) v[d]=Math.min(v[d],lo[d]);
          const key = v.join(','), old = byVector.get(key);
          if (!old || cost < old.cost) byVector.set(key, { ids, v, cost, points });
        }
      }
      const choicesByCost = [...byVector.values()].sort((a, b) => a.cost - b.cost);
      return { index, choices: choicesByCost };
    });
    if (groups.some(g => !g.choices.length)) return result('infeasible');

    // Resolve the guest first: remaining move rolls then lie on a 3-point grid.
    groups.sort((a, b) => Number(b.index === regularCount) - Number(a.index === regularCount) ||
      a.choices.length - b.choices.length);
    const n = groups.length;
    const maxB = groups.reduce((sum, g) => sum + g.choices.at(-1).cost, 0);
    const zeros = () => Array(size + 1).fill(0);
    const blank = () => ({ min: Array(size + 1).fill(Infinity), max: Array(size + 1).fill(-Infinity) });
    // Each independent projection and the combined floor sum provide safe
    // remaining contribution bounds, conditioned on the available steps.
    const suffix = Array(n + 1);
    suffix[n] = Array.from({ length: maxB + 1 }, () => ({ min: zeros(), max: zeros() }));
    // A changed slot can end in only ONE stat. Project each stat separately,
    // charging 1 for the changed slot producing it (not the full row cost).
    // Sum these independent lower bounds: no step is charged twice. This
    // detects deficits in count-of-rolls, not just total percentage points.
    const paid = Array(n + 1);
    const caps = hi.map((h, d) => Math.ceil(h === Infinity ? lo[d] : h));
    let reachable = caps.map(cap => {
      if (cap < 0 || cap > 250) return null;
      const a = Array(cap + 1).fill(Infinity); a[0] = 0; return a;
    });
    function paidLookup(reachable) {
      return reachable.map((r, d) => {
        if (!r) return null;
        const cap = caps[d], a = [];
        for (let current = 0; current <= cap; current++) {
          let best = Infinity;
          const last = hi[d] === Infinity ? cap : Math.floor(hi[d] - current);
          for (let v = Math.max(0, Math.ceil(lo[d] - current)); v <= last; v++)
            best = Math.min(best, r[v]);
          a.push(best);
        }
        return a;
      });
    }
    paid[n] = paidLookup(reachable);
    for (let i = n - 1; i >= 0; i--) {
      const rowBounds = new Map();
      for (const q of groups[i].choices) {
        q.v[all] = q.v.reduce((sum, x, d) => sum + (lo[d] > 0 ? x : 0), 0);
        const bound = rowBounds.get(q.cost) || blank();
        for (let d = 0; d <= size; d++) {
          bound.min[d] = Math.min(bound.min[d], q.v[d]); bound.max[d] = Math.max(bound.max[d], q.v[d]);
        }
        rowBounds.set(q.cost, bound);
      }
      suffix[i] = Array.from({ length: maxB + 1 }, (_, budget) => {
        let res = null;
        for (const [cost, left] of rowBounds) {
          if (cost > budget) continue;
          const right = suffix[i + 1][budget - cost];
          if (!right) continue;
          res ||= blank();
          for (let d = 0; d <= size; d++) {
            res.min[d] = Math.min(res.min[d], left.min[d] + right.min[d]);
            res.max[d] = Math.max(res.max[d], left.max[d] + right.max[d]);
          }
        }
        return res;
      });
      reachable = reachable.map((rest, d) => {
        if (!rest) return null;
        const cap = caps[d], stat = dims[tracked[d]], group = groups[i];
        const add = new Map(), out = Array(cap + 1).fill(Infinity);
        for (const q of group.choices) {
          const slot = q.ids.indexOf(stat), v = q.v[d];
          const c = Number(slot >= 0 && rows[group.index].cur?.[slot] != null && rows[group.index].cur[slot] !== stat);
          add.set(v, Math.min(c, add.get(v) ?? Infinity));
        }
        for (const [v, c] of add) for (let k = 0; k <= cap; k++) {
          const sum = hi[d] === Infinity ? Math.min(cap, k + v) : k + v;
          if (sum <= cap) out[sum] = Math.min(out[sum], c + rest[k]);
        }
        return out;
      });
      paid[i] = paidLookup(reachable);
    }
    const path = Array(n), memo = groups.map(() => new Map());
    const levels = Array.from({ length: n + 1 }, zeros);
    function search(i, budget) {
      // A limit is not a proof of impossibility. Use the worker's explicit
      // calculation-error channel instead of returning a result or partial plan.
      if (++visits > workLimit) throw new RangeError('STRICT_RETAKE_SEARCH_LIMIT');
      const bound = suffix[i][budget];
      if (!bound) return false;
      const totals = levels[i];
      let deficit = 0, minPaid = 0;
      for (let d = 0; d < size; d++) {
        if (totals[d] + bound.max[d] < lo[d] || totals[d] + bound.min[d] > hi[d]) return false;
        if (paid[i][d]) minPaid += paid[i][d][totals[d]];
        if (minPaid > budget) return false;
        deficit += Math.max(0, lo[d] - totals[d]);
      }
      if (deficit > bound.max[all]) return false;
      if (i === n) return true;
      const key = totals.slice(0, size).join(',');
      if ((memo[i].get(key) ?? -1) >= budget) return false;
      const next = levels[i + 1];
      for (const q of groups[i].choices) {
        if (q.cost > budget) break;
        for (let d = 0; d < size; d++) {
          const val = totals[d] + q.v[d];
          next[d] = hi[d] === Infinity ? Math.min(lo[d], val) : val;
        }
        path[i] = q;
        if (search(i + 1, budget - q.cost)) return true;
      }
      // Dropping keys only loses acceleration, never completeness.
      if (memo[i].size < 32_768) memo[i].set(key, budget);
      return false;
    }
    for (let b = baseline ? 1 : 0; b <= maxB; b++) {
      if (!search(0, b)) continue;
      const solution = Array(n);
      let cost = 0;
      groups.forEach(({ index }, i) => {
        solution[index] = path[i].ids.map((s, k) => [s, path[i].points[k]]);
        const change = retakeChanges(rows[index].cur || [], solution[index]);
        cost += wantSteps ? change.steps : change.slots;
      });
      let plan = summarize(solution, cost);
      if (!plan.feasible || cost !== b) throw new Error('Invalid minimum-retake witness');
      // The feasibility projection deliberately drops all score-only stats.
      // Polish a mixed witness before displaying it: improve the score at the
      // *same proved cost*, never alter a lock, recorded point, bound or floor.
      // This is only a tie-break, not a claim of globally optimal damage/EHP.
      if (unified && incomplete) {
        const score = p => p.ehp ?? p.damage;
        for (let sweep = 0; sweep < 3; sweep++) {
          let improved = false;
          for (let i = 0; i < n; i++) {
            const row = rows[i], cur = row.cur || [], guest = i === regularCount;
            const costOf = arr => retakeCostFast(cur[0],cur[1],cur[2],arr[0][0],arr[1][0],arr[2][0],wantSteps);
            const originalCost = costOf(solution[i]);
            const tryRow = arr => {
              if (costOf(arr) !== originalCost) return;
              const previous = solution[i];
              solution[i] = arr;
              const other = summarize(solution, cost);
              if (other.feasible && score(other) > score(plan) + EPSILON) { plan = other; improved = true; }
              else solution[i] = previous;
            };
            for (const pts of distributions[i]) tryRow(solution[i].map(([id],k)=>[id,pts[k]]));
            for (let k = 0; k < 3; k++) {
              if (cur[k] != null && (row.locks?.[k] || (guest && opt.keepGuest))) continue;
              for (const id of STAT_IDS) {
                if (!canRoll(id) && !row.cur?.includes(id)) continue;
                if (solution[i].some(([s]) => s === id)) continue;
                tryRow(solution[i].map((pair,j) => j===k ? [id,pair[1]] : pair));
              }
            }
          }
          if (!improved) break;
        }
      }
      return result('optimal', plan);
    }
    return result('infeasible');
  }

  function solve(moves, guestMove, opt) {
    const unified = opt.unifiedPlanning === true;
    const strict = opt.mode === 'retake' && opt.strictRetake === true;
    const fullTargets = opt.mode === 'retake' && opt.retakeFullTargets === true;
    // An opt-in first worker phase: obtain a certified witness under exactly the
    // ladder's constraints, without searching for optimal damage or EHP.
    const mustMeetAll = fullTargets || unified;
    const minPhase = fullTargets && opt.retakePhase === 'minimum';
    const defense = opt.objective === 'defense';
    const dims = defense ? DEFENSE_DIMENSIONS : ATTACK_DIMENSIONS;
    const ctx = attackContext(opt);
    const { enemyDef } = ctx;
    const baseCR = ctx.panelCR;
    const critTarget = opt.precision ? 0 : Math.min(CRIT_RATE_CAP, Math.max(0, opt.crTarget || 0));
    const pierceGoal = !opt.deadeye && (strict || mustMeetAll || ctx.enemyDef > 0)
      ? Math.min(opt.pierceTarget || 0, PIERCE_CAP) : 0;
    // Dropping a target limits new rolls. Equipped stats still contribute to damage.
    const canRoll = stat => defense ||
      ((stat !== STAT.PIE || pierceGoal > 0) &&
       (stat !== STAT.CR || critTarget > 0) &&
       (stat !== STAT.CD || critTarget > 0 || opt.precision));
    const allowOverflow = opt.allowOverflow;
    const maxOverflow = Number.isFinite(opt.maxOverflow) && opt.maxOverflow >= 0
      ? opt.maxOverflow
      : opt.maxOverflow === Infinity
        ? Infinity
        : allowOverflow === false
          ? 0
          : allowOverflow === true
            ? Infinity
            : 3;
    const hasUpperCap = Number.isFinite(maxOverflow);
    const noOverflow = maxOverflow === 0;
    const boundedOverflow = hasUpperCap && maxOverflow > 0;
    const preferFull = !hasUpperCap;
    const guard = defenseContext(opt);
    const rawDefTarget = Math.max(0, opt.defTarget || 0);
    const rawBlockTarget = Math.max(0, opt.reqBlock || 0);
    const defTargetGear = Math.max(0, Math.min(50, rawDefTarget) - guard.baseDef);
    // The page supplies the best-defense 100% crit-resistance goal explicitly.
    // Legacy direct callers only inherited that goal in ordinary fixed / relaxed
    // retake searches; strict and full-target retakes historically left it at 0.
    const rawCritResTarget = defense && !opt.noCritRes
      ? Math.min(100, Math.max(0, opt.critResTarget ??
        (preferFull && !strict && !fullTargets ? Math.min(100, guard.enemyCR) : 0)))
      : 0;
    const rawResTarget = opt.resTarget || 0;
    const rawAccTarget = opt.useAccuracy === false ? 0
      : opt.useAccuracy === true ? (opt.accTarget ?? 50) : Math.max(0, opt.accTarget || 0);
    const reqCooldown = Math.max(0, opt.reqCooldown || 0);
    const reqMeter = Math.max(0, opt.reqMeter || 0);
    const reqAccuracy = Math.max(0, opt.reqAccuracy || 0);
    const reqTagCooldown = Math.max(0, opt.reqTagCooldown || 0);
    const reqHp = Math.max(0, opt.reqHp || 0);
    const defReqPierce = Math.max(0, opt.reqPierce || 0);
    const defReqMeter = Math.max(0, opt.reqMeter || 0);
    const defReqAtk = Math.max(0, opt.reqAtk || 0);
    const cooldownFromTree = defense ? 0 : cooldownBase(opt.tree);
    const cooldownGearCap = Math.max(0, COOLDOWN_CAP - cooldownFromTree);
    const tagCooldownFromTree = defense ? 0 : tagCooldownBase(opt.tree);
    const tagCooldownGearCap = Math.max(0, TAG_COOLDOWN_CAP - tagCooldownFromTree);
    const reqCooldownGear = Math.max(0, reqCooldown - cooldownFromTree);
    const reqTagCooldownGear = Math.max(0, reqTagCooldown - tagCooldownFromTree);
    const defMatters = defense ? (rawDefTarget > 0 || guard.enemyPierce < 100) : rawDefTarget > 0;
    const blockMatters = rawBlockTarget > 0;
    const resMatters = rawResTarget > 0;
    const accMatters = rawAccTarget > 0;
    const critResMatters = !opt.noCritRes &&
      (rawCritResTarget > 0 || (guard.enemyCR > 0 && guard.enemyCD > 0));
    const active = defense
      ? [defMatters, critResMatters, true, resMatters, accMatters, defReqPierce > 0, defReqMeter > 0, defReqAtk > 0,
          blockMatters, false, false, false]
      : [true, !opt.deadeye, true, !opt.precision, !!opt.useEB,
          reqCooldownGear > 0, reqMeter > 0, reqAccuracy > 0, reqTagCooldownGear > 0, reqHp > 0,
          rawDefTarget > 0, blockMatters];
    if (mustMeetAll && defense && opt.noCritRes) active[1] = true;
    // With the no-crit branch and the explicit "do not chase crit" target,
    // the four utility stats should absorb spare rolls instead of letting the
    // search spend them on crit rate / crit damage.  They are not hard
    // requirements: damage still wins first, utility only fills the leftovers.
    const noCritFill = !defense && !!opt.noCritTree && critTarget <= 0 && !opt.precision;
    if (noCritFill) {
      active[5] = active[6] = active[7] = active[8] = true;
    }
    const valueOf = defense ? (a, p, d) => defenseFactor(a, p, d, guard)
      : (a, p, d, c, e) => damageFactor(a, p, d, c, e, ctx);
    const retake = opt.mode === 'retake';
    const fullCritFixed = !defense && !retake && critTarget === 100;
    const metric = retake ? (opt.costMetric === 'slots' ? 'slots' : 'steps') : null;
    // Include utility and inactive stats so existing lines and zero-cost plans
    // remain representable even when those stats have no value in the model.
    const tagMatters = reqTagCooldownGear > 0;
    const pool = retake
      ? STAT_IDS.filter(stat => canRoll(stat) && (!defense || stat !== GUARD.ACC || accMatters) &&
          (stat !== TAG_STAT || tagMatters))
      : dims.filter((stat, dim) => canRoll(stat) && active[dim]);
    if (unified && !retake) {
      // Always allow three legal filler stats for strict ceilings/crowded rows.
      for (const id of STAT_IDS.filter(id => canRoll(id) && !active[dims.indexOf(id)]).slice(0,3))
        if (!pool.includes(id)) pool.push(id);
    }
    if (noCritFill) {
      // Prefer the "useful leftovers" named by the build rule: accuracy and
      // meter gain first, then the two cooldown utilities.  Equal-damage
      // configurations are generated in this order and the search keeps the
      // first one it sees, so this is the default tie-break without turning
      // the utility stats into hard requirements.
      const utilityOrder = [7, 6, 5, 8];
      pool.sort((a, b) => {
        const ia = utilityOrder.indexOf(a), ib = utilityOrder.indexOf(b);
        if (ia >= 0 || ib >= 0) return (ia >= 0 ? ia : 99) - (ib >= 0 ? ib : 99);
        return 0;
      });
    }
    const fillers = defense ? [5, 8] : [5, 6];
    for (const stat of fillers) {
      if (pool.length >= 3) break;
      if (!pool.includes(stat)) pool.push(stat);
    }
    // 有属性上限时允许使用功能词条占位，避免有效词条不足三种而被迫溢出。
    if (hasUpperCap && !retake) {
      for (const stat of fillers) {
        if (!pool.includes(stat)) pool.push(stat);
      }
    }
    const noOverflowFloor = (target, base) => {
      const delta = Math.max(0, target - base);
      if (delta <= 0) return 0;
      return guestMove ? Math.max(0, delta - 2) : Math.floor(delta / 3) * 3;
    };
    const defNeed = noOverflow
      ? (rawDefTarget > 0 ? noOverflowFloor(rawDefTarget, guard.baseDef) : 0)
      : preferFull
        ? Math.max(0, (rawDefTarget > 0 ? rawDefTarget : (defMatters ? 50 : 0)) - guard.baseDef)
        : Math.max(0, rawDefTarget - guard.baseDef);
    const resNeed = noOverflow ? noOverflowFloor(rawResTarget, 0) : rawResTarget;
    const accNeed = noOverflow ? noOverflowFloor(rawAccTarget, 0) : rawAccTarget;
    // Full CR is a numerical goal, not a separate strict-mode checkbox.
    // For fixed builds try exact/non-underflowing CR first under either switch.
    // With overflow disabled we can still return a labelled below-target preview.
    const crReq = fullCritFixed || preferFull || fullTargets || opt.crStrict
      ? Math.max(0, Math.ceil(critTarget - ctx.baseCR))
      : boundedOverflow
        ? 0
        : Math.max(0, Math.ceil(critTarget - 3.001 - ctx.baseCR));
    const pReq = preferFull || fullTargets || opt.pierceStrict
      ? Math.max(0, Math.ceil(pierceGoal))
      : boundedOverflow
        ? 0
        : Math.max(0, Math.ceil(pierceGoal - 3.001));
    const noLimits = Array(MODELED_STATS).fill(Infinity);
    const upperLimits = (!hasUpperCap ? noLimits : (defense
      ? [
          defMatters ? Math.max(0, 50 - guard.baseDef) + maxOverflow : Infinity,
          critResMatters ? Math.max(Math.min(100, guard.enemyCR), rawCritResTarget) + maxOverflow : Infinity,
          Infinity,
          resMatters ? 50 + maxOverflow : Infinity,
          accMatters ? 50 + maxOverflow : Infinity,
          Infinity, Infinity, Infinity,
          blockMatters ? Math.min(BLOCK_CAP, rawBlockTarget) + maxOverflow : Infinity,
          Infinity, Infinity, Infinity,
        ]
      : [
          Infinity,
          pierceGoal > 0 ? pierceGoal + maxOverflow : Infinity,
          Infinity,
          !opt.precision && critTarget > 0 ? Math.max(0, critTarget - ctx.baseCR) + maxOverflow : Infinity,
          ctx.useEB ? ctx.ebRoom : Infinity,
          Infinity, Infinity, Infinity, Infinity, Infinity,
          rawDefTarget > 0 ? defTargetGear + maxOverflow : Infinity,
          blockMatters ? Math.min(BLOCK_CAP, rawBlockTarget) + maxOverflow : Infinity,
        ])).slice();
    // Element Bonus is a hard damage cap in every mode, not only strict mode.
    // Under default bounded overflow (<= 3%), allow up to +maxOverflow on EB only if needed.
    if (!defense && ctx.useEB) upperLimits[4] = ctx.ebRoom;
    if (noCritFill && !retake) {
      // Utility fillers are useful only up to their in-game caps.  Without
      // these bounds a no-crit plan would happily overfill accuracy and turn
      // the "spare points" rule into visible overflow.
      // A user-specified utility requirement may be exactly at the cap (or
      // slightly above the highest reachable 3-point total).  Only apply the
      // automatic cap to dimensions that have no explicit requirement.
      if (reqCooldownGear === 0) upperLimits[5] = Math.min(upperLimits[5], cooldownGearCap);
      if (reqMeter === 0) upperLimits[6] = Math.min(upperLimits[6], METER_CAP);
      if (reqAccuracy === 0) upperLimits[7] = Math.min(upperLimits[7], 50);
      if (reqTagCooldownGear === 0) upperLimits[8] = Math.min(upperLimits[8], tagCooldownGearCap);
    }
    const critResNeed = noOverflow ? noOverflowFloor(rawCritResTarget, 0) : rawCritResTarget;
    const utilityNeeds = defense ? [defReqPierce, defReqMeter, defReqAtk, rawBlockTarget, 0, 0, 0]
      : [reqCooldownGear, reqMeter, reqAccuracy, reqTagCooldownGear, reqHp, defTargetGear, rawBlockTarget];
    const withUtility = need => [...need, ...utilityNeeds];
    const requirements = withUtility(mustMeetAll
      ? (defense
        ? [Math.max(0, rawDefTarget - guard.baseDef), rawCritResTarget, 0, rawResTarget, rawAccTarget]
        : [0, opt.deadeye ? 0 : opt.pierceTarget || 0, 0, Math.max(0, (critTarget || 0) - ctx.baseCR), 0])
      : (defense
        ? [defNeed, critResNeed, 0, resNeed, accNeed]
        : [0, pReq, 0, crReq, 0]));
    const effectiveCaps = defense
      ? [50 - guard.baseDef, 100, Infinity, 50, 50, PIERCE_CAP, METER_CAP, Infinity, BLOCK_CAP, Infinity, Infinity, Infinity]
      : [Infinity, PIERCE_CAP, Infinity, CRIT_RATE_CAP - ctx.baseCR, Infinity, cooldownGearCap, METER_CAP, 50, tagCooldownGearCap, Infinity,
          50 - guard.baseDef, BLOCK_CAP];
    const exceedsDefenseUtilityCaps = defense && (defReqPierce > PIERCE_CAP || defReqMeter > METER_CAP || rawBlockTarget > BLOCK_CAP);
    const exceedsAttackUtilityCaps = !defense && (reqCooldown > COOLDOWN_CAP || reqTagCooldown > TAG_COOLDOWN_CAP ||
      reqMeter > METER_CAP || rawBlockTarget > BLOCK_CAP);
    if (mustMeetAll && defense && opt.noCritRes) upperLimits[1] = 0;
    if ((!strict && (exceedsDefenseUtilityCaps || exceedsAttackUtilityCaps)) ||
        (mustMeetAll && requirements.some((goal, d) => goal > effectiveCaps[d] || goal > upperLimits[d]))) {
      if (minPhase) {
        const rows = moves.concat(guestMove ? [guestMove] : []);
        const incomplete = !rows.length || (!unified && rows.some(row => [0, 1, 2].some(k => row?.cur?.[k] == null)));
        return { ...emptyMinimum(incomplete ? 'incomplete' : 'infeasible'), costMetric: metric };
      }
      if (!retake) return { fixedStatus: 'infeasible', feasible: false, plan: null, states: 0, overflowFallback: false };
      return { baseline: null, tiers: [], retakeStatus: 'infeasible', incomplete: false, states: 0 };
    }
    const noRequirements = Array(MODELED_STATS).fill(0);
    const meets = (plan, need, limits = upperLimits) =>
      plan && need.every((goal, dim) => plan.totals[dim] >= goal) &&
      limits.every((lim, dim) => plan.totals[dim] <= lim);

    const guest = Array.isArray(guestMove) ? { pts: guestMove } : guestMove;
    const rows = moves.concat(guest ? [guest] : []);
    const enteredScope = unified && retake && rows.some(row =>
      [0,1,2].some(k => row.cur?.[k] == null || unknownPoint(row.pts[k])));
    const scope = enteredScope ? {costScope:'entered'} : {};
    const pointDomains = unified && !minPhase ? rows.map((row,i) => pointChoices(row,i===moves.length,true)) : null;
    const jointFreePoints = (!retake || fullTargets) && !!pointDomains?.some(domain => domain.length > 1);
    let freeRetakeProof = null;
    if (retake && jointFreePoints) {
      // Preserve the primary ranking by verified reroll cost. Only optimize
      // within that cheapest tier, across all possible point allocations.
      freeRetakeProof = solve(moves,guest,{...opt,retakePhase:'minimum',
        strictRetakeWorkLimit:opt.strictRetakeWorkLimit ?? 400_000});
      if (!freeRetakeProof.minimumPlan?.feasible) return {...freeRetakeProof,...scope};
    }
    // Bound scoring work without confusing "best found" with an exact
    // objective proof. This cap is only for the new joint point search.
    const candidateLimit = Number.isSafeInteger(opt.freePointsWorkLimit)
      ? Math.max(1, Math.min(100_000_000, opt.freePointsWorkLimit)) : 32_000_000;
    let candidatesLeft = candidateLimit;
    let objectiveLimited = false;
    function takeCandidate() {
      if (candidatesLeft > 0) { candidatesLeft--; return true; }
      objectiveLimited = true;
      return false;
    }
    // A free ordinary row with no affixes or locks is fully determined by its point budget.
    // Reuse enumeration only within this solve. Each row sorts and scores its own copies.
    const blankGroups = new Map();
    const groups = strict || minPhase ? rows.map(() => []) : rows.map((move, i) => {
      const isGuest = i === moves.length;
      const row = retake && isGuest && opt.keepGuest
        ? { ...move, locks: [0,1,2].map(k => !unified || move.cur?.[k] != null) }
        : unified && !retake && move.locks ? { ...move, locks: move.locks.map(v => Number.isInteger(v) ? v : null) } : move;
      if (retake) {
        const known = row.cur?.filter(stat => stat != null) || [];
        if (new Set(known).size !== known.length ||
            (!unified && row.locks?.some((lock, slot) => lock && row.cur?.[slot] == null))) return [];
      }
      const rowPool = retake && !defense
        ? [...pool, ...(row.cur || []).filter(stat => stat != null && !canRoll(stat))] : pool;
      // Keep clipped utility contributions on their actual grid so the search
      // can bound the remaining rolls separately for each requested stat.
      const step = isGuest ? 2 : 3;
      const caps = jointFreePoints ? utilityNeeds.map(n => Math.ceil(n / step) * step) : utilityNeeds;
      const makeConfigs = pts => genConfigs({ ...row, pts }, rowPool, isGuest, active, metric, dims, caps, upperLimits);
      const domain = pointDomains?.[i];
      const symmetric = row.pts.every(unknownPoint) && (retake
        ? !row.cur?.some(id => id != null) && !row.locks?.some(Boolean)
        : !row.locks?.some(Number.isInteger));
      const variants = symmetric ? domain?.filter(p => p[0]>=p[1] && p[1]>=p[2]) : domain;
      if (!variants || variants.length === 1) return makeConfigs(variants?.[0] || row.pts);
      const budget = symmetric && !isGuest ? variants[0].reduce((sum, n) => sum + n, 0) : null;
      const cached = blankGroups.get(budget);
      if (cached) return cached.map(cfg => ({ ...cfg }));
      const merged = new Map();
      for (const pts of variants) for (const cfg of makeConfigs(pts)) {
        const key = cfg.totals.join(','), previous = merged.get(key);
        if (!previous || cfg.cost < previous.cost) merged.set(key,cfg);
      }
      const result = [...merged.values()];
      if (budget !== null) blankGroups.set(budget, result);
      return result;
    });
    if (!strict && !minPhase && groups.some(group => !group.length)) return null;

    // Resolve the guest first. The remaining moves then share the same 3% grid.
    // Among normal moves, small groups constrain the rest of the search first.
    const order = groups.map((group, index) => ({
      group, index,
      ta: null, tp: null, td: null, tc: null, te: null, tq: null, tm: null, tr: null, ttag: null, th: null, tdf: null, tbl: null, tcost: null,
    })).sort((a, b) =>
      (a.index === moves.length ? -1 : a.group.length) -
      (b.index === moves.length ? -1 : b.group.length));
    const count = order.length;
    function emptyMinimum(status, states = 0) {
      return { ...(opt.unifiedPlanning && retake ? {costScope:'entered'} : {}), retakeStatus: status, minimumCost: null, minimumSteps: null,
        minimumPlan: null, baseline: null, tiers: [], certified: false,
        overflowFallback: false, incomplete: status === 'incomplete', states };
    }
    function fallbackLimits() {
      return defense && mustMeetAll && opt.noCritRes ? noLimits.map((n,i)=>i===1 ? 0 : n) : noLimits;
    }
    if (minPhase) {
      const wantSteps = metric === 'steps';
      const makeWitness = (arrs, totals, cost, feasible) => {
        const configs = order.map(({index}) => ({arr: arrs[index]}));
        return { ...buildPlan({configs, totals, cost, value: valueOf(...totals)}), feasible };
      };
      // The second worker phase will compute the complete score frontier even
      // when this fast proof cannot finish. Never infer impossibility or relax
      // an upper bound following a limit/timeout.
      const limit = Number.isSafeInteger(opt.strictRetakeWorkLimit)
        ? Math.max(1, Math.min(4_000_000,opt.strictRetakeWorkLimit)) : 50_000;
      let visited = 0;
      function attempt(limits, overflowFallback) {
        if (visited >= limit) return { ...emptyMinimum('unknown', visited), costMetric: metric };
        try {
          const r = minimumRetakes(rows, moves.length, { ...opt, strictRetakeWorkLimit: limit - visited },
            dims, requirements, limits, makeWitness, canRoll, wantSteps);
          visited += r.states;
          const cost = r.minimumPlan?.cost ?? null;
          return { ...r, ...scope, minimumCost: cost, minimumSteps: wantSteps ? cost : null,
            costMetric: metric, certified: r.retakeStatus === 'optimal',
            overflowFallback: overflowFallback && r.retakeStatus === 'optimal', states: visited };
        } catch (e) {
          if (!(e instanceof RangeError) || e.message !== 'STRICT_RETAKE_SEARCH_LIMIT') throw e;
          return { ...emptyMinimum('unknown', limit), costMetric: metric };
        }
      }
      const bounded = attempt(upperLimits, false);
      return bounded.retakeStatus === 'infeasible' && boundedOverflow
        ? attempt(fallbackLimits(), true) : bounded;
    }
    if (strict) {
      // Damage/EHP are reported for the witness, not extra player-selected
      // floors. In particular opponent CR is not a requested CR-resist value.
      const low = withUtility(defense ? [Math.max(0, rawDefTarget - guard.baseDef), rawCritResTarget, 0, rawResTarget, rawAccTarget]
        : [0, opt.deadeye ? 0 : opt.pierceTarget || 0, 0, Math.max(0, (critTarget || 0) - ctx.baseCR), 0]);
      const high = noLimits.slice();
      if (defense && opt.noCritRes) high[1] = 0;
      if (noOverflow && defense) {
        high[0] = 50 - guard.baseDef;
        high[1] = opt.noCritRes ? 0 : Math.max(Math.min(100, guard.enemyCR), rawCritResTarget);
        high[3] = 50; high[4] = 50;
        high[5] = PIERCE_CAP; high[6] = METER_CAP;
        high[8] = blockMatters ? rawBlockTarget : Infinity;
      } else if (noOverflow) {
        high[1] = !opt.deadeye && opt.pierceTarget > 0 ? opt.pierceTarget : PIERCE_CAP;
        // CR targets are capped at 100%; only the damage benefit caps at 100%.
        high[3] = !opt.precision && critTarget > 0 ? critTarget - baseCR : 100 - baseCR;
        if (ctx.useEB) high[4] = ctx.ebRoom;
        high[5] = cooldownGearCap; high[6] = METER_CAP; high[7] = 50; high[8] = tagCooldownGearCap;
        high[10] = rawDefTarget > 0 ? defTargetGear : Infinity;
        high[11] = blockMatters ? rawBlockTarget : Infinity;
      } else if (defense) {
        high[8] = Math.min(100, rawBlockTarget > 0 ? rawBlockTarget + 3 : Infinity);
      } else {
        if (rawDefTarget > 0) high[10] = defTargetGear + 3;
        if (blockMatters) high[11] = Math.min(BLOCK_CAP, rawBlockTarget) + 3;
      }
      // Even with raw overflow allowed, an impossible EFFECTIVE target (e.g.
      // 51 effective Piercing) must not be reported as satisfied.
      low.forEach((goal, d) => { if (goal > effectiveCaps[d]) high[d] = effectiveCaps[d]; });
      return minimumRetakes(rows, moves.length, opt, dims, low, high, (arrs, totals, cost, feasible) => {
        const configs = order.map(({ index }) => ({ arr: arrs[index] }));
        return { ...buildPlan({ configs, totals, cost, value: valueOf(...totals) }), feasible };
      }, canRoll);
    }
    const zeroBound = {
      min: Array(MODELED_STATS).fill(0), max: Array(MODELED_STATS).fill(0),
      budget: 0, max13: 0, max01: 0, max34: 0, max034: 0, max0134: 0, maxUtility: 0, maxAll: 0,
    };
    const suffix = Array(count + 1);
    suffix[count] = zeroBound;
    for (let i = count - 1; i >= 0; i--) {
      suffix[i] = addBounds(suffix[i + 1], summarizeConfigs(order[i].group));
    }
    // Condition the relaxed point budget on the number of attack lines. An
    // ordinary attack line earns 3% extra, but also commits at least 6% to ATK.
    const attackBounds = Array(count + 1);
    attackBounds[count] = [zeroBound];
    for (let i = count - 1; !defense && i >= 0; i--) {
      const { group, index } = order[i];
      const isGuest = index === moves.length;
      const next = attackBounds[i + 1];
      const bounds = [];
      for (const attack of [0, 1]) {
        const matching = group.filter(cfg => Number(!isGuest && cfg.totals[0] > 0) === attack);
        if (!matching.length) continue;
        const local = summarizeConfigs(matching);
        next.forEach((item, n) => {
          const combined = addBounds(item, local);
          const previous = bounds[n + attack];
          bounds[n + attack] = previous ? mergeBounds(combined, previous) : combined;
        });
      }
      attackBounds[i] = bounds;
    }
    const [maxA, maxP, , maxCR, maxE] = suffix[0].max;
    const pKeyCap = defense ? Math.min(maxP, critResMatters ? guard.enemyCR : 0)
      : Math.min(maxP, Math.max(pReq, Math.ceil(ctx.pierceCap)));
    // DEF can still affect EHP above a lower user goal, up to the game cap.
    const aKeyCap = defense ? Math.min(maxA, Math.max(defNeed, 50 - guard.baseDef)) : maxA;
    const eKeyCap = defense ? Math.min(maxE, accNeed) : maxE;

    const path = Array(count);
    const suffixMinCost = new Int32Array(count + 1);
    let maxRetakeCost = 0;
    let suffixByCost = null;
    if (retake) {
      for (let i = count - 1; i >= 0; i--) {
        let lo = Infinity, hi = 0;
        const grp = order[i].group;
        for (let j = 0; j < grp.length; j++) {
          const c = grp[j].cost;
          if (c < lo) lo = c;
          if (c > hi) hi = c;
        }
        suffixMinCost[i] = suffixMinCost[i + 1] + lo;
        order[i].maxCost = hi;
        maxRetakeCost += hi;
      }
      // 预计算 suffixByCost[i][c]：剩余招式 i..count-1 在最多花费 c 步重洗时的精确上下界与点数预算
      suffixByCost = Array(count + 1);
      suffixByCost[count] = Array(maxRetakeCost + 1).fill(zeroBound);
      for (let i = count - 1; i >= 0; i--) {
        const next = suffixByCost[i + 1];
        const byLocalCost = new Map();
        for (const cfg of order[i].group) {
          let arr = byLocalCost.get(cfg.cost);
          if (!arr) { arr = []; byLocalCost.set(cfg.cost, arr); }
          arr.push(cfg);
        }
        const localBounds = [...byLocalCost.entries()].map(([c, cfgs]) => [c, summarizeConfigs(cfgs)]);
        const cur = Array(maxRetakeCost + 1).fill(null);
        for (let c = 0; c <= maxRetakeCost; c++) {
          let acc = null;
          for (let li = 0; li < localBounds.length; li++) {
            const [lc, lb] = localBounds[li];
            if (lc > c) continue;
            const nb = next[c - lc];
            if (!nb) continue;
            const comb = addBounds(lb, nb);
            acc = acc ? mergeBounds(acc, comb) : comb;
          }
          cur[c] = acc;
        }
        suffixByCost[i] = cur;
      }
    }
    packGroupArrays(order);
    let states = 0;
    const bandLo = new Int32Array(64), bandHi = new Int32Array(64);
    const defBaseConst = enemyDef > 0 ? (100 - enemyDef) * 100 / enemyDef : 0;
    const defScaleConst = enemyDef / 100;

    function isBetter(value, cost, waste, cur) {
      if (!cur) return true;
      if (value > cur.value + EPSILON) return true;
      if (value < cur.value - EPSILON) return false;
      if (cost < cur.cost - EPSILON) return true;
      if (cost > cur.cost + EPSILON) return false;
      return waste < (cur.waste || 0) - EPSILON;
    }

    function canBeatThreshold(i, a, p, d, c, e, q, m, r, tag, h, df, bl, minCost, bounds, need, limits, incumbent, quick = false) {
      const { min, max, budget } = bounds;
      const needDef = need[0], needP = need[1], needCR = need[3], needAcc = need[4];
      const limA = limits[0], limP = limits[1], limCR = limits[3], limE = limits[4];
      if (p + max[1] < needP || c + max[3] < needCR || a + max[0] < needDef || e + max[4] < needAcc) return false;
      if (q + max[5] < need[5] || m + max[6] < need[6] || r + max[7] < need[7] || tag + max[8] < need[8] ||
          h + max[9] < need[9] || df + max[10] < need[10] || bl + max[11] < need[11]) return false;
      if (a + min[0] > limA || p + min[1] > limP || c + min[3] > limCR || e + min[4] > limE) return false;
      if (q + min[5] > limits[5] || m + min[6] > limits[6] || r + min[7] > limits[7] || tag + min[8] > limits[8] ||
          h + min[9] > limits[9] || df + min[10] > limits[10] || bl + min[11] > limits[11]) return false;
      const req0 = needDef - a > min[0] ? needDef - a : min[0];
      const req1 = needP - p > min[1] ? needP - p : min[1];
      const req3 = needCR - c > min[3] ? needCR - c : min[3];
      const req4 = needAcc - e > min[4] ? needAcc - e : min[4];
      const req5 = need[5] - q > min[5] ? need[5] - q : min[5];
      const req6 = need[6] - m > min[6] ? need[6] - m : min[6];
      const req7 = need[7] - r > min[7] ? need[7] - r : min[7];
      const req8 = need[8] - tag > min[8] ? need[8] - tag : min[8];
      const req9 = need[9] - h > min[9] ? need[9] - h : min[9];
      const req10 = need[10] - df > min[10] ? need[10] - df : min[10];
      const req11 = need[11] - bl > min[11] ? need[11] - bl : min[11];
      // The guest is resolved first. Ordinary lines then cost multiples of 3%.
      const step = i > 0 || !guestMove ? 3 : 1;
      const reqUtil = jointFreePoints && step === 3
        ? 3 * (Math.ceil(req5 / 3) + Math.ceil(req6 / 3) + Math.ceil(req7 / 3) + Math.ceil(req8 / 3) + Math.ceil(req9 / 3) +
            Math.ceil(req10 / 3) + Math.ceil(req11 / 3))
        : req5 + req6 + req7 + req8 + req9 + req10 + req11;
      // Clipping at fractional floors can change the addition order of these
      // sums. Keep the budget bound optimistic while checking floors exactly.
      if (reqUtil > bounds.maxUtility + EPSILON) return false;
      const effBudget = Math.min(budget, bounds.maxAll - reqUtil + EPSILON);
      if (req1 + req3 > bounds.max13 || req0 + req1 > bounds.max01 || req3 + req4 > bounds.max34 ||
          req0 + req3 + req4 > bounds.max034 || req0 + req1 + req3 + req4 > bounds.max0134 ||
          req0 + req1 + min[2] + req3 + req4 > effBudget) return false;
      if (!incumbent) return true;
      const minPierce = p + min[1];
      const requiredPierce = !quick && needP > minPierce ? Math.ceil((needP - minPierce) / step) * step : 0;
      const minWaste = pierceWaste(minPierce + requiredPierce);
      if (!isBetter(valueOf(a + max[0], p + max[1], d + max[2], c + max[3], e + max[4]), minCost, minWaste, incumbent)) {
        return false;
      }
      if (quick) return true;
      const allowTie = minCost < incumbent.cost - EPSILON || minWaste < (incumbent.waste || 0) - EPSILON;
      const thresh = allowTie ? incumbent.value - EPSILON : incumbent.value + EPSILON;
      if (defense) return defenseCanBeat(a, p, d, c, e, bounds, effBudget, need, guard, step, incumbent.value, allowTie);

      const [aMin, pMin, dMin, cMin, eMin] = min;
      const available = effBudget - aMin - pMin - dMin - cMin - eMin;
      const minRate = c + cMin;
      const low = Math.max(0, Math.ceil((needCR - minRate) / step));
      const high = Math.max(low, Math.min((max[3] - cMin) / step,
        Math.ceil((ctx.critCap - ctx.baseCR - minRate) / step)));
      const capDelta = ctx.pierceCap > minPierce ? ctx.pierceCap - minPierce : 0;
      const saturatedPierce = capDelta > 0 ? Math.ceil(capDelta / step) * step : 0;
      const maxPierce = Math.min(max[1] - pMin, saturatedPierce);
      const atkLevel = 100 + ctx.combatAtk + a + aMin;
      const elemLevel = ctx.baseEB ? 100 + ctx.baseEB + e + eMin : Infinity;
      const baseCDplusD = ctx.baseCD + d + dMin;
      const hasEB = elemLevel < Infinity;
      const ebScale = ctx.baseEB ? 1 : 100;

      // 零闭包栈式区间二分：消除每次 canBeat 分配闭包的 GC 开销
      let sp = 0;
      bandLo[0] = low;
      bandHi[0] = high;
      while (sp >= 0) {
        const lo = bandLo[sp], hi = bandHi[sp];
        sp--;
        const remaining = available - lo * step;
        if (remaining < requiredPierce) continue;
        const rate = critSlope(minRate + hi * step, ctx);
        const critLevel = rate ? 1 / rate + baseCDplusD : Infinity;
        const factorScale = (rate || 1) * ebScale;
        const fB = hasEB ? elemLevel : critLevel;
        const fC = hasEB ? critLevel : Infinity;
        const ceiling = maxPierce < remaining ? maxPierce : remaining;
        if (ceiling < requiredPierce) continue;

        let bestProd = -Infinity;
        if (requiredPierce >= capDelta || ctx.enemyDef <= 0) {
          const effP = minPierce + requiredPierce;
          const defMult = 100 - ctx.enemyDef * (1 - (effP < ctx.pierceCap ? effP : ctx.pierceCap) / 100);
          const spend = remaining - requiredPierce;
          if (hasEB && critLevel < Infinity) bestProd = defMult * balance(atkLevel, elemLevel, critLevel, spend, step) * rate;
          else if (hasEB || critLevel < Infinity) bestProd = defMult * balance(atkLevel, fB, Infinity, spend, step) * factorScale;
          else bestProd = defMult * (atkLevel + spend) * 100;
        } else {
          const maxDx = (ceiling < capDelta ? ceiling : capDelta) - requiredPierce;
          const contVal = pierceContUpper(defBaseConst + minPierce + requiredPierce, maxDx, atkLevel, fB, fC, remaining - requiredPierce, defScaleConst) * factorScale;
          if (contVal <= thresh) continue;
          for (let pierce = requiredPierce; pierce <= ceiling; pierce += step) {
            const effP = minPierce + pierce;
            const defMult = 100 - ctx.enemyDef * (1 - (effP < ctx.pierceCap ? effP : ctx.pierceCap) / 100);
            const spend = remaining - pierce;
            let val;
            if (hasEB && critLevel < Infinity) val = defMult * balance(atkLevel, elemLevel, critLevel, spend, step) * rate;
            else if (hasEB || critLevel < Infinity) val = defMult * balance(atkLevel, fB, Infinity, spend, step) * factorScale;
            else val = defMult * (atkLevel + spend) * 100;
            if (val > bestProd) bestProd = val;
          }
        }
        if (bestProd <= thresh) continue;
        if (lo === hi) return true;
        const mid = (lo + hi) >> 1;
        sp++; bandLo[sp] = mid + 1; bandHi[sp] = hi;
        sp++; bandLo[sp] = lo; bandHi[sp] = mid;
      }
      return false;
    }

    function checkAndRecordMemo(depth, keyLo, keyHi, d, usedCost, maxCost, arrayMemo, stamp, useFlat, costKeyed = false) {
      const m = memoPool[depth];
      const overflowLimit = arrayMemo ? MEMO_RETAKE_OVERFLOW_LIMIT : MEMO_OVERFLOW_LIMIT;
      if (!useFlat) {
        const cache = m.overflow;
        const sk = costKeyed ? `${keyLo}:${keyHi}:${usedCost}` : `${keyLo}:${keyHi}`;
        if (arrayMemo) {
          let bestD = cache.get(sk);
          if (bestD && bestD[usedCost] >= d) return false;
          if (!bestD) {
            bestD = new Float64Array(maxCost + 1).fill(-1);
            memoSet(cache, sk, bestD, overflowLimit);
          } else {
            cache.set(sk, bestD);
          }
          for (let k = usedCost; k <= maxCost && bestD[k] < d; k++) bestD[k] = d;
        } else {
          if ((cache.get(sk) ?? -1) >= d) return false;
          memoSet(cache, sk, d, overflowLimit);
        }
        return true;
      }
      const lo0 = keyLo | 0, hi0 = (keyLo / 4294967296) | 0;
      const lo1 = keyHi | 0, hi1 = (keyHi / 4294967296) | 0;
      const h = Math.imul((lo0 ^ hi1) + Math.imul(hi0 ^ lo1, 0x85ebca6b), 0x9e3779b1);
      const mask = m.mask;
      let idx = (h ^ (h >>> 16)) & mask;
      const { stamps, keysLo, keysHi } = m;
      for (let p = 0; p < MAX_PROBE; p++) {
        if (stamps[idx] !== stamp) {
          stamps[idx] = stamp;
          keysLo[idx] = keyLo;
          keysHi[idx] = keyHi;
          if (arrayMemo) {
            const base = idx * m.retakeStride;
            const rv = m.retakeVals;
            for (let k = 0; k < usedCost; k++) rv[base + k] = -1;
            for (let k = usedCost; k <= m.budget; k++) rv[base + k] = d;
          } else {
            m.fixedVals[idx] = d;
          }
          return true;
        }
        if (keysLo[idx] === keyLo && keysHi[idx] === keyHi) {
          if (arrayMemo) {
            const base = idx * m.retakeStride;
            const rv = m.retakeVals;
            if (rv[base + usedCost] >= d) return false;
            for (let k = usedCost; k <= m.budget && rv[base + k] < d; k++) rv[base + k] = d;
          } else {
            if (m.fixedVals[idx] >= d) return false;
            m.fixedVals[idx] = d;
          }
          return true;
        }
        idx = (idx + 1) & mask;
      }
      const cache = m.overflow;
      const sk = costKeyed
        ? `${keyLo}:${keyHi}:${usedCost}`
        : (keyHi === 0 ? keyLo : `${keyLo}:${keyHi}`);
      if (arrayMemo) {
        let bestD = cache.get(sk);
        if (bestD && bestD[usedCost] >= d) return false;
        if (!bestD) {
          bestD = new Int32Array(maxCost + 1).fill(-1);
          memoSet(cache, sk, bestD, overflowLimit);
        } else {
          cache.set(sk, bestD);
        }
        for (let k = usedCost; k <= maxCost && bestD[k] < d; k++) bestD[k] = d;
      } else {
        if ((cache.get(sk) ?? -1) >= d) return false;
        memoSet(cache, sk, d, overflowLimit);
      }
      return true;
    }


    // Every nonzero stat on a move consumes a separate affix. Project each
    // suffix onto one stat at a time and tabulate the minimum number of
    // contributing rows it needs. Their sum is a lower bound, not a proposed
    // assignment. Comparing it with the remaining slots cannot drop a witness.
    function makeSuffixSlots(need, limits) {
      const requiredDims = need.map((v, d) => v > 0 ? d : -1).filter(d => d >= 0);
      if (!mustMeetAll || requiredDims.length < 3 || count > 64) return null;
      // Production affixes have small nonnegative integer rolls. Leave all
      // legacy paths alone for custom/imported unsupported numbers.
      const valid = v => Number.isSafeInteger(v) && v >= 0 && v <= 256;
      if (rows.some((row, i) => {
        if (pointDomains) return pointDomains[i].some(pts => !pts.every(valid));
        return !Array.isArray(row.pts) || row.pts.length !== 3 || !row.pts.every(valid);
      })) return null;
      const tables = Array.from({length: count + 1}, () => []);
      // Distinct stat IDs occupy distinct slots. Each new target ID assigned
      // to a different known slot also costs at least one retake (even with
      // swap cycles, whose extra move is ignored for a conservative bound).
      const inf = 255;
      for (const dim of requiredDims) {
        const bounded = Number.isFinite(limits[dim]);
        const cap = bounded ? Math.floor(limits[dim]) : need[dim];
        if (!Number.isSafeInteger(need[dim]) || cap > 256 || cap < need[dim]) continue;
        const values = order.map(({index, group}) => {
          const items = new Map(), cur = rows[index].cur;
          for (const config of group) {
            const v = config.totals[dim];
            let cost = 0;
            if (v > 0 && retake && cur) {
              const k = config.arr.findIndex(([s]) => s === dims[dim]);
              if (k >= 0 && cur[k] != null && cur[k] !== dims[dim]) cost = 1;
            }
            if (cost < (items.get(v) ?? Infinity)) items.set(v, cost);
          }
          return items;
        });
        if (values.some(row => [...row.keys()].some(v => !Number.isSafeInteger(v) || v < 0))) continue;
        let reach = new Uint8Array(cap + 1).fill(inf);
        let paid = new Uint8Array(cap + 1).fill(inf);
        reach[0] = paid[0] = 0;
        for (let i = count; i >= 0; i--) {
          const tab = new Int32Array(cap + 1);
          for (let prefix = 0; prefix <= cap; prefix++) {
            const lo = Math.max(0, need[dim] - prefix), hi = bounded ? cap - prefix : cap;
            let n = inf, c = inf;
            for (let y = lo; y <= hi; y++) {
              if (reach[y] < n) n = reach[y];
              if (paid[y] < c) c = paid[y];
            }
            // Each lane sums at most 10 * 255 (<4096), so additions stay in their lanes.
            tab[prefix] = n + c * 4096;
          }
          tables[i][dim] = tab;
          if (!i) break;
          const next = new Uint8Array(cap + 1).fill(inf);
          const nextPaid = new Uint8Array(cap + 1).fill(inf);
          for (const [v, cost] of values[i - 1]) for (let x = 0; x <= cap; x++) {
            if (bounded && x + v > cap) continue;
            const y = Math.min(cap, x + v), n = reach[x] + Number(v > 0), c = paid[x] + cost;
            if (n < next[y]) next[y] = n;
            if (c < nextPaid[y]) nextPaid[y] = c;
          }
          reach = next;
          paid = nextPaid;
        }
      }
      const cost = (tab, v) => tab ? tab[Math.min(v, tab.length - 1)] : 0;
      const lookup = (i, a, p, c, e, q, m, r, t, h, df, bl) => {
        const x = tables[i];
        const n = cost(x[0], a) + cost(x[1], p) + cost(x[3], c) + cost(x[4], e)
          + cost(x[5], q) + cost(x[6], m) + cost(x[7], r) + cost(x[8], t) + cost(x[9], h)
          + cost(x[10], df) + cost(x[11], bl);
        return n;
      };
      // Attack and crit damage use two other distinct affixes. After reserving
      // slots needed to clear the hard goals, split the surplus between them.
      // Each stat appears at most once per move. Independent per-stat maxima
      // may double-spend the best row, which only makes this ceiling looser.
      // Row totals already use the distinct guest and regular line values.
      // Ignoring surplus affinity/utility, caps and locks here is optimistic;
      // the final feasibility test (including +overflow) is unchanged. The
      // score ceiling needs monotone attack factors; skip it outside that domain.
      if (!defense && !need[0] && !need[2] &&
          Number.isFinite(ctx.enemyDef) && ctx.enemyDef >= 0 && ctx.enemyDef <= 100 &&
          Number.isFinite(ctx.combatAtk) && ctx.combatAtk >= 0 &&
          Number.isFinite(ctx.pierceCap) && ctx.pierceCap >= 0 &&
          Number.isFinite(ctx.critCap) && ctx.critCap >= 0) {
        const tops = dim => {
          const out = Array(count), maxima = [];
          for (let i = count - 1; i >= 0; i--) {
            // suffix.max is additive across independent rows.
            maxima.push(suffix[i].max[dim] - suffix[i + 1].max[dim]);
            maxima.sort((a,b) => b-a);
            let sum = 0;
            out[i] = [0, ...maxima.map(v => sum += v)];
          }
          return out;
        };
        const atk = tops(0), cd = tops(2);
        lookup.canBeat = (i, free, a, p, d, c, e, minCost, b, inc) => {
          if (!inc || free >= 2*(count-i)) return true;
          const max = b.max, lowWaste = pierceWaste(p + b.min[1]);
          // If either stat has fewer assigned slots than this split, padding
          // with zero-use slots can only increase these nonnegative maxima.
          const hi = Math.min(free, count-i), lo = Math.max(0, free - (count-i));
          for (let k = lo; k <= hi; k++) {
            if (isBetter(valueOf(a + Math.min(max[0], atk[i][k]), p + max[1],
                d + Math.min(max[2], cd[i][free-k]), c + max[3], e + max[4]),
                minCost, lowWaste, inc)) return true;
          }
          return false;
        };
      }
      return lookup;
    }

    // If the following rows cannot reach a floor alone, the current move must
    // contribute that stat. Filter by all mandatory bits, in original group
    // order so tied plans keep their tie-break. seed() may reorder the groups;
    // each search therefore builds its own index.
    function makeRequiredIndex(need) {
      if (!mustMeetAll || need.filter(x => x > 0).length < 3) return null;
      const buckets = order.map(() => new Map());
      return (i, a, p, c, e, q, m, r, t, h, df, bl) => {
        const hi = suffix[i+1].max;
        const mask = (a+hi[0]<need[0]?1:0) | (p+hi[1]<need[1]?2:0) |
          (c+hi[3]<need[3]?8:0) | (e+hi[4]<need[4]?16:0) |
          (q+hi[5]<need[5]?32:0) | (m+hi[6]<need[6]?64:0) |
          (r+hi[7]<need[7]?128:0) | (t+hi[8]<need[8]?256:0) | (h+hi[9]<need[9]?512:0) |
          (df+hi[10]<need[10]?1024:0) | (bl+hi[11]<need[11]?2048:0);
        if (!mask) return null;
        let ids = buckets[i].get(mask);
        if (!ids) {
          ids = [];
          const group=order[i].group;
          for(let j=0;j<group.length;j++) {
            const v=group[j].totals;
            let present = 0;
            for (let d = 0; d < MODELED_STATS; d++) if (v[d] > 0) present |= 1 << d;
            if ((present & mask) === mask) ids.push(j);
          }
          buckets[i].set(mask,ids);
        }
        return ids;
      };
    }

    // Above an unbounded floor, utility cannot affect score or feasibility.
    // Keep exact subtotals for bounded stats because later moves can overflow.
    function utilityMemoCaps(need, limits) {
      return need.slice(DAMAGE_STATS).map((floor, i) => {
        const dim = i + DAMAGE_STATS;
        return Math.min(suffix[0].max[dim], limits[dim] < Infinity ? Math.ceil(limits[dim]) : floor);
      });
    }

    function search(need, seedPlan, maxCost = maxRetakeCost, limits = upperLimits) {
      const requiredIndex = makeRequiredIndex(need);
      const slotsFit = makeSuffixSlots(need, limits);
      const [needDef, needP, , needCR, needAcc, needQ, needM, needR, needT, needH, needD, needB] = need;
      const [limA, limP, , limCR, limE, limQ, limM, limR, limT, limH, limD, limB] = limits;
      let best = meets(seedPlan, need, limits) && seedPlan.cost <= maxCost
        ? { ...seedPlan, waste: pierceWaste(seedPlan.totals[1]) } : null;
      const aCap = limA < Infinity ? Math.min(maxA, Math.max(aKeyCap, Math.ceil(limA))) : aKeyCap;
      const pCap = limP < Infinity ? Math.min(maxP, Math.max(pKeyCap, Math.ceil(limP))) : pKeyCap;
      const crKeyCap = Math.min(maxCR, defense
        ? Math.max(resNeed, limCR < Infinity ? Math.ceil(limCR) : 0)
        : Math.max(needCR, Math.ceil(ctx.critCap - ctx.baseCR), limCR < Infinity ? Math.ceil(limCR) : 0, 0));
      const eCap = limE < Infinity ? Math.min(maxE, Math.max(eKeyCap, Math.ceil(limE))) : eKeyCap;
      const pMul = pCap + 1, crMul = crKeyCap + 1, eMul = eCap + 1;
      const [qCap, mCap, rCap, tCap, hCap, dCap, bCap] = utilityMemoCaps(need, limits);
      const qMul = qCap + 1, mMul = mCap + 1, rMul = rCap + 1, tMul = tCap + 1, hMul = hCap + 1, dMul = dCap + 1, bMul = bCap + 1;
      const hasUtil = qCap > 0 || mCap > 0 || rCap > 0 || tCap > 0 || hCap > 0 || dCap > 0 || bCap > 0;
      const damageNumeric = Number.isSafeInteger((aCap + 1) * pMul * crMul * eMul);
      const utilNumeric = [qMul, mMul, rMul, tMul, hMul, dMul, bMul,
        qMul * mMul * rMul * tMul * hMul * dMul * bMul].every(Number.isSafeInteger);
      // A full retake budget array is fast but costs O(HASH_SIZE * budget)
      // memory per depth. With many current affixes that can be hundreds of
      // megabytes on a phone, so switch to an exact (state, usedCost) sparse
      // memo instead. The sparse form is less powerful, never larger.
      const arrayMemo = retake && maxCost > 0 && maxCost <= MEMO_ARRAY_MAX_COST &&
        suffix[0].max[2] <= MEMO_ARRAY_VALUE_MAX;
      const costKeyed = retake && maxCost > 0 && !arrayMemo;
      const useFlat = !costKeyed && damageNumeric && utilNumeric && suffix[0].max[2] <= 0x7fffffff;
      const stamp = acquireMemo(order, arrayMemo, maxCost, useFlat);

      function visit(i, a, p, d, c, e, q, m, r, tag, h, df, bl, usedCost) {
        if (jointFreePoints && candidatesLeft === 0) { objectiveLimited = true; return; }
        let minCost = usedCost + suffixMinCost[i];
        if (minCost > maxCost) return;
        if (a > limA || p > limP || c > limCR || e > limE ||
            q > limQ || m > limM || r > limR || tag > limT || h > limH || df > limD || bl > limB) return;

        if (i === count) {
          if (p < needP || c < needCR || a < needDef || e < needAcc ||
              q < needQ || m < needM || r < needR || tag < needT || h < needH || df < needD || bl < needB) return;
          const value = valueOf(a, p, d, c, e);
          const waste = pierceWaste(p);
          if (isBetter(value, usedCost, waste, best)) {
            best = { value, totals: [a, p, d, c, e, q, m, r, tag, h, df, bl], configs: path.slice(), cost: usedCost, waste };
          }
          return;
        }
        const boundNow = retake ? suffixByCost[i][maxCost - usedCost] : suffix[i];
        if (!boundNow || !canBeatThreshold(i, a, p, d, c, e, q, m, r, tag, h, df, bl, minCost, boundNow, need, limits, best, true)) return;
        let free;
        if (slotsFit) {
          const projected = slotsFit(i,a,p,c,e,q,m,r,tag,h,df,bl);
          free = 3 * (count - i) - (projected & 4095);
          minCost = Math.max(minCost, usedCost + (projected >>> 12));
          if (free < 0 || minCost > maxCost) return;
          if (slotsFit.canBeat && !slotsFit.canBeat(i,free,a,p,d,c,e,minCost,boundNow,best)) return;
        }

        const cappedA = a < aCap ? a : aCap;
        const cappedP = p < pCap ? p : pCap;
        const cappedCR = c < crKeyCap ? c : crKeyCap;
        const cappedE = e < eCap ? e : eCap;
        const cappedQ = q < qCap ? q : qCap;
        const cappedM = m < mCap ? m : mCap;
        const cappedR = r < rCap ? r : rCap;
        const cappedT = tag < tCap ? tag : tCap;
        const cappedH = h < hCap ? h : hCap;
        const cappedD = df < dCap ? df : dCap;
        const cappedB = bl < bCap ? bl : bCap;
        const keyLo = damageNumeric
          ? ((cappedA * pMul + cappedP) * crMul + cappedCR) * eMul + cappedE
          : `${cappedA},${cappedP},${cappedCR},${cappedE}`;
        const keyHi = utilNumeric
          ? (hasUtil ? ((((((cappedQ * mMul + cappedM) * rMul + cappedR) * tMul + cappedT) * hMul + cappedH) * dMul + cappedD) * bMul + cappedB) : 0)
          : `${cappedQ},${cappedM},${cappedR},${cappedT},${cappedH},${cappedD},${cappedB}`;
        if (!checkAndRecordMemo(i, keyLo, keyHi, d, usedCost, maxCost, arrayMemo, stamp, useFlat, costKeyed)) return;

        if (i === count - 1) {
          const slot = order[i], grp = slot.group;
          const { ta, tp, td, tc, te, tq, tm, tr, ttag, th, tdf, tbl, tcost } = slot;
          const maxLocal = maxCost - usedCost;
          const ids = requiredIndex && requiredIndex(i,a,p,c,e,q,m,r,tag,h,df,bl);
          const len = ids ? ids.length : grp.length;
          for (let j = 0; j < len; j++) {
            if (jointFreePoints && !takeCandidate()) break;
            const gi = ids ? ids[j] : j;
            const cCost = tcost[gi];
            if (retake && cCost > maxLocal) continue;
            const fa = a + ta[gi], fp = p + tp[gi], fc = c + tc[gi], fe = e + te[gi];
            if (fp < needP || fc < needCR || fa < needDef || fe < needAcc) continue;
            if (fa > limA || fp > limP || fc > limCR || fe > limE) continue;
            const fq = q + tq[gi], fm = m + tm[gi], fr = r + tr[gi], ft = tag + ttag[gi], fh = h + th[gi];
            const fdf = df + tdf[gi], fbl = bl + tbl[gi];
            if (fq < needQ || fm < needM || fr < needR || ft < needT || fh < needH || fdf < needD || fbl < needB ||
                fq > limQ || fm > limM || fr > limR || ft > limT || fh > limH || fdf > limD || fbl > limB) continue;
            const fd = d + td[gi];
            const value = valueOf(fa, fp, fd, fc, fe);
            const totalCost = usedCost + cCost;
            const waste = pierceWaste(fp);
            if (isBetter(value, totalCost, waste, best)) {
              path[i] = grp[gi];
              best = { value, totals: [fa, fp, fd, fc, fe, fq, fm, fr, ft, fh, fdf, fbl], configs: path.slice(), cost: totalCost, waste };
            }
          }
          return;
        }
        if (!canBeatThreshold(i, a, p, d, c, e, q, m, r, tag, h, df, bl, minCost, boundNow, need, limits, best)) return;
        if (!defense && attackBounds[i].length > 1) {
          const ab = attackBounds[i];
          let ok = false;
          for (let bi = 0; bi < ab.length; bi++) {
            if (ab[bi] && canBeatThreshold(i, a, p, d, c, e, q, m, r, tag, h, df, bl, minCost, ab[bi], need, limits, best)) { ok = true; break; }
          }
          if (!ok) return;
        }
        states++;
        const slot = order[i], grp = slot.group;
        const { ta, tp, td, tc, te, tq, tm, tr, ttag, th, tdf, tbl, tcost } = slot;
        const maxLocalCost = maxCost - usedCost - suffixMinCost[i + 1];
        const ids = requiredIndex && requiredIndex(i,a,p,c,e,q,m,r,tag,h,df,bl);
        const len = ids ? ids.length : grp.length;
        for (let j = 0; j < len; j++) {
          if (jointFreePoints && !takeCandidate()) break;
          const gi = ids ? ids[j] : j;
          const cCost = tcost[gi];
          if (retake && cCost > maxLocalCost) continue;
          path[i] = grp[gi];
          const previous = best;
          visit(i + 1, a + ta[gi], p + tp[gi], d + td[gi], c + tc[gi], e + te[gi],
            q + tq[gi], m + tm[gi], r + tr[gi], tag + ttag[gi], h + th[gi],
            df + tdf[gi], bl + tbl[gi], usedCost + cCost);
          // Once a better child reaches this branch's ceiling, its siblings cannot improve it.
          if (jointFreePoints && previous !== best &&
              !canBeatThreshold(i, a, p, d, c, e, q, m, r, tag, h, df, bl, minCost, boundNow, need, limits, best)) break;
        }
      }

      visit(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      return best;
    }

    // 单遍多预算分支定界：一次性求解 0..maxBudget 全部阶梯，替代逐预算 k 重复搜索
    function searchMulti(need, seedsByBudget, maxBudget, limits = upperLimits) {
      const requiredIndex = makeRequiredIndex(need);
      const slotsFit = makeSuffixSlots(need, limits);
      const [needDef, needP, , needCR, needAcc, needQ, needM, needR, needT, needH, needD, needB] = need;
      const [limA, limP, , limCR, limE, limQ, limM, limR, limT, limH, limD, limB] = limits;
      const bestAt = Array(maxBudget + 1).fill(null);
      for (let k = 0; k <= maxBudget; k++) {
        const s = seedsByBudget[k];
        if (s && meets(s, need, limits) && s.cost <= k) {
          const cand = { ...s, waste: pierceWaste(s.totals[1]) };
          if (isBetter(cand.value, cand.cost, cand.waste, bestAt[k])) bestAt[k] = cand;
        }
        if (k > 0 && bestAt[k - 1] && isBetter(bestAt[k - 1].value, bestAt[k - 1].cost, bestAt[k - 1].waste, bestAt[k])) {
          bestAt[k] = bestAt[k - 1];
        }
      }
      const aCap = limA < Infinity ? Math.min(maxA, Math.max(aKeyCap, Math.ceil(limA))) : aKeyCap;
      const pCap = limP < Infinity ? Math.min(maxP, Math.max(pKeyCap, Math.ceil(limP))) : pKeyCap;
      const crKeyCap = Math.min(maxCR, defense
        ? Math.max(resNeed, limCR < Infinity ? Math.ceil(limCR) : 0)
        : Math.max(needCR, Math.ceil(ctx.critCap - ctx.baseCR), limCR < Infinity ? Math.ceil(limCR) : 0, 0));
      const eCap = limE < Infinity ? Math.min(maxE, Math.max(eKeyCap, Math.ceil(limE))) : eKeyCap;
      const pMul = pCap + 1, crMul = crKeyCap + 1, eMul = eCap + 1;
      const [qCap, mCap, rCap, tCap, hCap, dCap, bCap] = utilityMemoCaps(need, limits);
      const qMul = qCap + 1, mMul = mCap + 1, rMul = rCap + 1, tMul = tCap + 1, hMul = hCap + 1, dMul = dCap + 1, bMul = bCap + 1;
      const hasUtil = qCap > 0 || mCap > 0 || rCap > 0 || tCap > 0 || hCap > 0 || dCap > 0 || bCap > 0;
      const damageNumeric = Number.isSafeInteger((aCap + 1) * pMul * crMul * eMul);
      const utilNumeric = [qMul, mMul, rMul, tMul, hMul, dMul, bMul,
        qMul * mMul * rMul * tMul * hMul * dMul * bMul].every(Number.isSafeInteger);
      const arrayMemo = maxBudget > 0 && maxBudget <= MEMO_ARRAY_MAX_COST &&
        suffix[0].max[2] <= MEMO_ARRAY_VALUE_MAX;
      const costKeyed = maxBudget > 0 && !arrayMemo;
      const useFlat = !costKeyed && damageNumeric && utilNumeric && suffix[0].max[2] <= 0x7fffffff;
      const stamp = acquireMemo(order, arrayMemo, maxBudget, useFlat);

      function recordLeaf(value, fa, fp, fd, fc, fe, fq, fm, fr, ft, fh, fdf, fbl, totalCost, waste) {
        let planObj = null;
        for (let k = totalCost; k <= maxBudget; k++) {
          if (isBetter(value, totalCost, waste, bestAt[k])) {
            if (!planObj) {
              planObj = { value, totals: [fa, fp, fd, fc, fe, fq, fm, fr, ft, fh, fdf, fbl], configs: path.slice(), cost: totalCost, waste };
            }
            bestAt[k] = planObj;
          }
        }
      }

      function visitM(i, a, p, d, c, e, q, m, r, tag, h, df, bl, usedCost) {
        let minCost = usedCost + suffixMinCost[i];
        if (minCost > maxBudget) return;
        if (a > limA || p > limP || c > limCR || e > limE ||
            q > limQ || m > limM || r > limR || tag > limT || h > limH || df > limD || bl > limB) return;

        if (i === count) {
          if (p < needP || c < needCR || a < needDef || e < needAcc ||
              q < needQ || m < needM || r < needR || tag < needT || h < needH || df < needD || bl < needB) return;
          recordLeaf(valueOf(a, p, d, c, e), a, p, d, c, e, q, m, r, tag, h, df, bl, usedCost, pierceWaste(p));
          return;
        }
        // O(1) feasibility + upper-bound precheck using widest suffix bound [maxBudget] vs weakest incumbent [minCost]
        const bHi = suffixByCost[i][maxBudget - usedCost];
        if (!bHi) return;
        let free;
        if (slotsFit) {
          const projected = slotsFit(i,a,p,c,e,q,m,r,tag,h,df,bl);
          free = 3 * (count - i) - (projected & 4095);
          minCost = Math.max(minCost, usedCost + (projected >>> 12));
          if (free < 0 || minCost > maxBudget) return;
          if (slotsFit.canBeat && !slotsFit.canBeat(i,free,a,p,d,c,e,minCost,bHi,bestAt[minCost])) return;
        }
        if (!canBeatThreshold(i, a, p, d, c, e, q, m, r, tag, h, df, bl, minCost, bHi, need, limits, bestAt[minCost], true)) return;

        const cappedA = a < aCap ? a : aCap;
        const cappedP = p < pCap ? p : pCap;
        const cappedCR = c < crKeyCap ? c : crKeyCap;
        const cappedE = e < eCap ? e : eCap;
        const cappedQ = q < qCap ? q : qCap;
        const cappedM = m < mCap ? m : mCap;
        const cappedR = r < rCap ? r : rCap;
        const cappedT = tag < tCap ? tag : tCap;
        const cappedH = h < hCap ? h : hCap;
        const cappedD = df < dCap ? df : dCap;
        const cappedB = bl < bCap ? bl : bCap;
        const keyLo = damageNumeric
          ? ((cappedA * pMul + cappedP) * crMul + cappedCR) * eMul + cappedE
          : `${cappedA},${cappedP},${cappedCR},${cappedE}`;
        const keyHi = utilNumeric
          ? (hasUtil ? ((((((cappedQ * mMul + cappedM) * rMul + cappedR) * tMul + cappedT) * hMul + cappedH) * dMul + cappedD) * bMul + cappedB) : 0)
          : `${cappedQ},${cappedM},${cappedR},${cappedT},${cappedH},${cappedD},${cappedB}`;
        if (!checkAndRecordMemo(i, keyLo, keyHi, d, usedCost, maxBudget, arrayMemo, stamp, useFlat, costKeyed)) return;

        if (i === count - 1) {
          const slot = order[i], grp = slot.group;
          const { ta, tp, td, tc, te, tq, tm, tr, ttag, th, tdf, tbl, tcost } = slot;
          const maxLocal = maxBudget - usedCost;
          const ids = requiredIndex && requiredIndex(i,a,p,c,e,q,m,r,tag,h,df,bl);
          const len = ids ? ids.length : grp.length;
          for (let j = 0; j < len; j++) {
            const gi = ids ? ids[j] : j;
            const cCost = tcost[gi];
            if (cCost > maxLocal) continue;
            const fa = a + ta[gi], fp = p + tp[gi], fc = c + tc[gi], fe = e + te[gi];
            if (fp < needP || fc < needCR || fa < needDef || fe < needAcc) continue;
            if (fa > limA || fp > limP || fc > limCR || fe > limE) continue;
            const fq = q + tq[gi], fm = m + tm[gi], fr = r + tr[gi], ft = tag + ttag[gi], fh = h + th[gi];
            const fdf = df + tdf[gi], fbl = bl + tbl[gi];
            if (fq < needQ || fm < needM || fr < needR || ft < needT || fh < needH || fdf < needD || fbl < needB ||
                fq > limQ || fm > limM || fr > limR || ft > limT || fh > limH || fdf > limD || fbl > limB) continue;
            const fd = d + td[gi];
            const totalCost = usedCost + cCost;
            const value = valueOf(fa, fp, fd, fc, fe);
            const waste = pierceWaste(fp);
            if (isBetter(value, totalCost, waste, bestAt[totalCost])) {
              path[i] = grp[gi];
              recordLeaf(value, fa, fp, fd, fc, fe, fq, fm, fr, ft, fh, fdf, fbl, totalCost, waste);
            }
          }
          return;
        }

        let effMax = maxBudget;
        while (effMax >= minCost) {
          const inc = bestAt[effMax];
          const b = suffixByCost[i][effMax - usedCost];
          if (b && (!slotsFit?.canBeat || slotsFit.canBeat(i,free,a,p,d,c,e,minCost,b,inc)) &&
              canBeatThreshold(i, a, p, d, c, e, q, m, r, tag, h, df, bl, minCost, b, need, limits, inc)) {
            if (defense || attackBounds[i].length <= 1) break;
            const ab = attackBounds[i];
            let ok = false;
            for (let bi = 0; bi < ab.length; bi++) {
              if (ab[bi] && canBeatThreshold(i, a, p, d, c, e, q, m, r, tag, h, df, bl, minCost, ab[bi], need, limits, inc)) { ok = true; break; }
            }
            if (ok) break;
          }
          effMax--;
          while (effMax >= minCost && bestAt[effMax] === inc) effMax--;
        }
        if (effMax < minCost) return;

        states++;
        const slot = order[i], grp = slot.group;
        const { ta, tp, td, tc, te, tq, tm, tr, ttag, th, tdf, tbl, tcost } = slot;
        const maxLocalCost = effMax - usedCost - suffixMinCost[i + 1];
        const ids = requiredIndex && requiredIndex(i,a,p,c,e,q,m,r,tag,h,df,bl);
        const len = ids ? ids.length : grp.length;
        for (let j = 0; j < len; j++) {
          const gi = ids ? ids[j] : j;
          const cCost = tcost[gi];
          if (cCost > maxLocalCost) continue;
          path[i] = grp[gi];
          visitM(i + 1, a + ta[gi], p + tp[gi], d + td[gi], c + tc[gi], e + te[gi],
            q + tq[gi], m + tm[gi], r + tr[gi], tag + ttag[gi], h + th[gi],
            df + tdf[gi], bl + tbl[gi], usedCost + cCost);
        }
      }

      visitM(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      for (let k = 1; k <= maxBudget; k++) {
        if (bestAt[k - 1] && isBetter(bestAt[k - 1].value, bestAt[k - 1].cost, bestAt[k - 1].waste, bestAt[k])) {
          bestAt[k] = bestAt[k - 1];
        }
      }
      return bestAt;
    }

    // Probe with coordinate ascent for a feasible incumbent and a useful order.
    // Correctness relies on the bounds above, not on this initial candidate.
    function seed(need, limits = upperLimits, budgetCost = maxRetakeCost, baseConfigs = null, resort = true) {
      const [needDef, needP, , needCR, needAcc, needQ, needM, needR, needT, needH, needD, needB] = need;
      const [limA, limP, , limCR, limE, limQ, limM, limR, limT, limH, limD, limB] = limits;
      const configs = baseConfigs
        ? baseConfigs.slice()
        : order.map(({ group }) => {
            if (!retake) return group[0];
            let cheapest = group[0];
            for (let j = 1; j < group.length; j++) if (group[j].cost < cheapest.cost) cheapest = group[j];
            return cheapest;
          });
      const totals = Array(MODELED_STATS).fill(0);
      let curCost = 0;
      for (const cfg of configs) {
        curCost += cfg.cost;
        for (let stat = 0; stat < MODELED_STATS; stat++) totals[stat] += cfg.totals[stat];
      }
      const penalty = valueOf(...suffix[0].max.slice(0, DAMAGE_STATS)) + 1;
      function rank(a, p, d, c, e, q, m, r, tag, h, df, bl, cost) {
        const missing = Math.max(0, needP - p) + Math.max(0, needCR - c) +
          Math.max(0, needDef - a) + Math.max(0, needAcc - e) +
          Math.max(0, needQ - q) + Math.max(0, needM - m) + Math.max(0, needR - r) +
          Math.max(0, needT - tag) + Math.max(0, needH - h) +
          Math.max(0, needD - df) + Math.max(0, needB - bl);
        const overflow = Math.max(0, a - limA) + Math.max(0, p - limP) +
          Math.max(0, c - limCR) + Math.max(0, e - limE) +
          Math.max(0, q - limQ) + Math.max(0, m - limM) + Math.max(0, r - limR) +
          Math.max(0, tag - limT) + Math.max(0, h - limH) +
          Math.max(0, df - limD) + Math.max(0, bl - limB);
        const overCost = retake ? Math.max(0, cost - budgetCost) : 0;
        return valueOf(a, p, d, c, e) - (missing + overflow + overCost * 100) * penalty;
      }
      for (let round = 0; round < 8; round++) {
        let changed = false;
        for (let i = 0; i < count; i++) {
          const old = configs[i];
          const a = totals[0] - old.totals[0], p = totals[1] - old.totals[1],
                d = totals[2] - old.totals[2], c = totals[3] - old.totals[3], e = totals[4] - old.totals[4],
                q = totals[5] - old.totals[5], m = totals[6] - old.totals[6], r = totals[7] - old.totals[7],
                tag = totals[8] - old.totals[8], h = totals[9] - old.totals[9],
                df = totals[10] - old.totals[10], bl = totals[11] - old.totals[11];
          const baseC = curCost - old.cost;
          let best = old;
          let bestRank = rank(...totals, curCost);
          const grp = order[i].group;
          for (let j = 0; j < grp.length; j++) {
            const cfg = grp[j], t = cfg.totals;
            const score = rank(a + t[0], p + t[1], d + t[2], c + t[3], e + t[4],
              q + t[5], m + t[6], r + t[7], tag + t[8], h + t[9], df + t[10], bl + t[11], baseC + cfg.cost);
            if (score > bestRank + EPSILON) {
              best = cfg;
              bestRank = score;
            }
          }
          if (old === best) continue;
          curCost = baseC + best.cost;
          configs[i] = best;
          for (let stat = 0; stat < MODELED_STATS; stat++) totals[stat] += best.totals[stat] - old.totals[stat];
          changed = true;
        }
        if (!changed) break;
      }
      if (resort) {
        // Prefer configurations which improve the seed when substituted for this row.
        for (let i = 0; i < count; i++) {
          const grp = order[i].group, ot = configs[i].totals;
          const r0 = totals[0] - ot[0], r1 = totals[1] - ot[1], r2 = totals[2] - ot[2], r3 = totals[3] - ot[3], r4 = totals[4] - ot[4];
          const r5 = totals[5] - ot[5], r6 = totals[6] - ot[6], r7 = totals[7] - ot[7], r8 = totals[8] - ot[8],
                r9 = totals[9] - ot[9], r10 = totals[10] - ot[10], r11 = totals[11] - ot[11];
          const restCost = curCost - configs[i].cost;
          for (let j = 0; j < grp.length; j++) {
            const cfg = grp[j], t = cfg.totals;
            cfg._score = rank(r0 + t[0], r1 + t[1], r2 + t[2], r3 + t[3], r4 + t[4],
              r5 + t[5], r6 + t[6], r7 + t[7], r8 + t[8], r9 + t[9], r10 + t[10], r11 + t[11], restCost + cfg.cost);
          }
          grp.sort((a, b) => b._score - a._score);
          if (jointFreePoints && !defense && order[i].index === moves.length) {
            // Prefer guest splits that leave less unavoidable rounding on regular
            // moves. Stable sort preserves rank within each tie. No splits are removed.
            for (const cfg of grp) {
              let lost = 0;
              for (const k of [1, 3, 5, 6, 7, 8, 9, 10, 11]) {
                if (!need[k]) continue;
                const gap = need[k] - cfg.totals[k];
                lost += Math.max(0, Math.ceil(gap / 3)) * 3 - gap;
              }
              cfg._score = lost;
            }
            grp.sort((a, b) => a._score - b._score);
          }
        }
        packGroupArrays(order);
      }
      return {
        configs, totals, value: valueOf(...totals.slice(0, DAMAGE_STATS)),
        cost: curCost,
      };
    }

    function buildPlan(result, limits = upperLimits) {
      const plan = Array(count);
      const totals = Array(MODELED_STATS).fill(0);
      order.forEach(({ index }, i) => {
        const arr = result.configs[i].arr;
        const guest = index === moves.length;
        plan[index] = jointFreePoints ? arr.map(pair => pair.slice()) : arr;
        for (const [stat, pts] of arr) {
          const dim = dims.indexOf(stat);
          if (dim >= 0) totals[dim] += linePercent(stat, pts, guest);
        }
      });
      const kit = {
        plan: plan.slice(0, moves.length),
        guest: guestMove ? { arr: plan[moves.length] } : null,
        feasible: meets(result, requirements, limits),
        cost: result.cost,
      };
      if (defense) {
        const [def, critRes, hpPct, res, acc, pierce, meterPct, atkPct, blockRaw] = totals;
        const defRaw = guard.baseDef + def;
        return {
          ...kit, baseDef: guard.baseDef, finalHp: opt.baseHp * (1 + hpPct / 100),
          ehp: opt.baseHp * defenseFactor(def, critRes, hpPct, guard) / 100,
          defRaw, defPct: Math.min(50, defRaw), hpPct, critResPct: critRes,
          resRaw: res, resPct: Math.min(50, res), accRaw: acc, accPct: Math.min(50, acc),
          pierceRaw: pierce, piercePct: Math.min(PIERCE_CAP, pierce), meterPct, atkPct,
          blockRaw, blockPct: Math.min(BLOCK_CAP, blockRaw),
          effectiveDef: effectiveDefense(def, guard), effectiveCR: Math.max(0, guard.enemyCR - critRes),
        };
      }
      const [, , , , , cooldownPct, meterPct, accuracyPct, tagCooldownPct, hpPct, defGear, blockRaw] = totals;
      const defRaw = guard.baseDef + defGear;
      return {
        ...kit, ...evaluateAttack(totals, opt, ctx),
        cooldownPct: cooldownPct + cooldownFromTree, meterPct, accuracyPct,
        tagCooldownPct: tagCooldownPct + tagCooldownFromTree, hpPct,
        defRaw, defPct: Math.min(50, defRaw), blockRaw, blockPct: Math.min(BLOCK_CAP, blockRaw),
      };
    }

    if (freeRetakeProof) {
      const proof = freeRetakeProof;
      const limits = proof.overflowFallback ? fallbackLimits() : upperLimits;
      const cost = proof.minimumCost;
      const best = search(requirements,seed(requirements,limits,cost),cost,limits);
      const certified = !objectiveLimited && best?.cost === cost;
      const plan = best?.cost === cost && (best.value >= valueOf(...orderTotals(proof.minimumPlan)))
        ? buildPlan(best,limits) : proof.minimumPlan;
      function orderTotals(p) {
        const totals = Array(MODELED_STATS).fill(0);
        const arrs = p.plan.concat(p.guest ? [p.guest.arr] : []);
        arrs.forEach((arr,i)=>arr.forEach(([sid,pts])=>{
          const d = dims.indexOf(sid);
          if (d>=0) totals[d] += linePercent(sid,pts,i===moves.length);
        }));
        return totals;
      }
      return {...proof,...scope,baseline:null,tiers:[{...plan,objectiveCertified:certified}],
        objectiveCertified:certified, states:proof.states+states};
    }
    if (retake) {
      const baseline = search(noRequirements, null, 0, noLimits);
      if (!baseline) return null;
      const need = defense || fullTargets || opt.requireRetakeTargets ? requirements : noRequirements;
      let activeLimits = upperLimits;
      let overflowFallback = false;
      let initial = meets(baseline, need, activeLimits) ? baseline : search(need, null, 0, activeLimits);
      let probe = seed(need, activeLimits);
      let incumbent = initial && (!meets(probe, need, activeLimits) || probe.value <= initial.value + EPSILON) ? initial : probe;
      let theoretical = search(need, incumbent, maxRetakeCost, activeLimits);
      if (!theoretical && boundedOverflow && !strict) {
        activeLimits = fallbackLimits();
        initial = meets(baseline, need, activeLimits) ? baseline : search(need, null, 0, activeLimits);
        probe = seed(need, activeLimits);
        incumbent = initial && (!meets(probe, need, activeLimits) || probe.value <= initial.value + EPSILON) ? initial : probe;
        theoretical = search(need, incumbent, maxRetakeCost, activeLimits);
        overflowFallback = !!theoretical;
      }
      const tiers = [];
      if (theoretical) {
        if (theoretical.cost === 0) {
          tiers.push(buildPlan(theoretical, activeLimits));
        } else if (theoretical.cost === 1) {
          tiers.push(initial ? buildPlan(initial, activeLimits) : null);
          tiers.push(buildPlan(theoretical, activeLimits));
        } else {
          const maxB = theoretical.cost - 1;
          const seeds = Array(maxB + 1).fill(null);
          seeds[0] = initial;
          let prevCfg = initial ? initial.configs : null;
          for (let k = 1; k <= maxB; k++) {
            const p = seed(need, activeLimits, k, prevCfg, k === maxB);
            seeds[k] = p;
            if (meets(p, need, activeLimits) && p.cost <= k) prevCfg = p.configs;
          }
          const multi = searchMulti(need, seeds, maxB, activeLimits);
          for (let k = 0; k <= maxB; k++) tiers.push(multi[k] ? buildPlan(multi[k], activeLimits) : null);
          tiers.push(buildPlan(theoretical, activeLimits));
        }
      }
      return {
        baseline: enteredScope ? null : buildPlan(baseline, activeLimits), tiers, states, overflowFallback, ...scope,
        ...(fullTargets ? {retakeStatus:tiers.some(plan=>plan?.feasible)?'optimal':'infeasible'} : {}),
        incomplete: !unified && rows.some(move => [0, 1, 2].some(i => move.cur?.[i] == null)),
      };
    }

    if (unified) {
      // One workbench, one acceptance rule: never return a below-floor preview.
      let limits=upperLimits, overflowFallback=false;
      let best=search(requirements,seed(requirements,limits),maxRetakeCost,limits);
      if (!best && boundedOverflow && !objectiveLimited) {
        limits=fallbackLimits();
        best=search(requirements,seed(requirements,limits),maxRetakeCost,limits);
        overflowFallback=!!best;
      }
      if (best) return {...buildPlan(best,limits), unconstrained:null, states, overflowFallback,
        ...(jointFreePoints ? {objectiveCertified:!objectiveLimited} : {})};
      if (objectiveLimited) {
        // The independent feasibility search can still supply a verified
        // witness (or show that caps cannot be met) after scoring stopped.
        const proof=solve(moves,guest,{...opt,mode:'retake',retakeFullTargets:true,retakePhase:'minimum',
          costMetric:'steps',strictRetakeWorkLimit:400_000});
        if (proof.minimumPlan?.feasible) return {...proof.minimumPlan,unconstrained:null,
          objectiveCertified:false,states:states+proof.states,overflowFallback:proof.overflowFallback};
        return {fixedStatus:proof.retakeStatus==='infeasible'?'infeasible':'unknown',
          feasible:false,plan:null,states:states+proof.states,overflowFallback:false};
      }
      return {fixedStatus:'infeasible',feasible:false,plan:null,states,overflowFallback:false};
    }
    // Fixed mode: 先求可行解作为无约束最优解的强初值，显著收紧上界剪枝
    const hasRequirements = requirements.some(v => v > 0);
    let feasible = null;
    if (hasRequirements) {
      feasible = search(requirements, seed(requirements, upperLimits), maxRetakeCost, upperLimits);
    }
    // A failed hard-full search needs no unrestricted damage optimum. Only
    // the documented +3 upper preference can be relaxed, never the CR floor.
    let relaxedFull = false;
    if (fullCritFixed && !noOverflow && !feasible) {
      if (boundedOverflow) feasible = search(requirements, seed(requirements, noLimits), maxRetakeCost, noLimits);
      if (!feasible) return {fixedStatus:'full-crit-infeasible', feasible:false, plan:null, states, overflowFallback:false};
      relaxedFull = true;
    }
    const comparisonLimits = relaxedFull ? noLimits : upperLimits;
    const uncSeed = seed(noRequirements, comparisonLimits);
    const uncInc = feasible && (!meets(uncSeed, noRequirements, comparisonLimits) || feasible.value > uncSeed.value + EPSILON)
      ? feasible : uncSeed;
    let unconstrained = search(noRequirements, uncInc, maxRetakeCost, comparisonLimits);
    let overflowFallback = relaxedFull;
    if ((!unconstrained || (hasRequirements && !feasible && boundedOverflow)) && hasUpperCap &&
        !fullCritFixed) {
      const fbFeasible = hasRequirements ? search(requirements, seed(requirements, noLimits), maxRetakeCost, noLimits) : null;
      if (!unconstrained || fbFeasible) {
        overflowFallback = true;
        feasible = fbFeasible;
        const fbUncSeed = seed(noRequirements, noLimits);
        const fbInc = feasible && (!meets(fbUncSeed, noRequirements, noLimits) || feasible.value > fbUncSeed.value + EPSILON)
          ? feasible : fbUncSeed;
        unconstrained = search(noRequirements, fbInc, maxRetakeCost, noLimits);
      }
    }
    const activeLimits = overflowFallback ? noLimits : upperLimits;
    if (!overflowFallback && !hasRequirements) {
      feasible = unconstrained;
    } else if (!overflowFallback && meets(unconstrained, requirements, activeLimits) &&
               (!feasible || unconstrained.value > feasible.value + EPSILON)) {
      feasible = unconstrained;
    }
    // 允许溢出时若点数不足以同时拉满全部目标，逐级回退避免两项同时丢失
    if (!feasible && !overflowFallback && preferFull && !fullCritFixed) {
      const fallbackList = (defense
        ? [
            [defNeed, 0, 0, resNeed, accNeed],
            [Math.max(0, rawDefTarget - guard.baseDef), 0, 0, resNeed, accNeed],
          ]
        : [
            [0, Math.max(0, pReq - 3), 0, crReq, 0],
            [0, pReq, 0, Math.max(0, crReq - 3), 0],
            [0, Math.max(0, pReq - 3), 0, Math.max(0, crReq - 3), 0],
            [0, 0, 0, crReq, 0],
            [0, pReq, 0, 0, 0],
          ]).map(withUtility);
      for (const fallbackNeed of fallbackList) {
        if (fallbackNeed.every(v => v === 0) || fallbackNeed.every((v, idx) => v === requirements[idx])) continue;
        const found = meets(unconstrained, fallbackNeed, activeLimits)
          ? unconstrained : search(fallbackNeed, seed(fallbackNeed, activeLimits), maxRetakeCost, activeLimits);
        if (found) { feasible = found; break; }
      }
    }
    if (fullCritFixed && noOverflow && !feasible) {
      if (!unconstrained) {
        return {fixedStatus:'no-capped-plan', feasible:false, plan:null, states, overflowFallback:false};
      }
      {
        // Maximize attainable raw CR *without* breaking any upper cap, then
        // use damage as the tie-break. Keep the other floors if possible. A
        // failed probe is exhaustive; worker/resource failure instead throws.
        let floor = requirements.slice(); floor[3] = 0;
        let best = meets(unconstrained, floor, upperLimits) ? unconstrained :
          search(floor, seed(floor, upperLimits), maxRetakeCost, upperLimits);
        if (!best) { floor = noRequirements.slice(); best = unconstrained; }
        let lo = best.totals[3], hi = Math.min(maxCR, 100 - baseCR);
        while (lo < hi) {
          const trial = Math.ceil((lo + hi) / 2); floor[3] = trial;
          const found = search(floor, seed(floor, upperLimits), maxRetakeCost, upperLimits);
          if (!found) hi = trial - 1;
          else { best = found; lo = found.totals[3]; }
        }
        return {...buildPlan(best,upperLimits), feasible:false, states, overflowFallback:false,
          fixedStatus:baseCR + best.totals[3] < 100 ? 'below-full-crit' : 'other-targets-unmet',
          unconstrained:null};
      }
    }
    const strictFallback = withUtility([0, 0, 0, noOverflow ? Math.min(maxCR, upperLimits[3]) : maxCR, 0]);
    const best = feasible || (!defense && opt.crStrict && crReq > 0
      ? (search(strictFallback, seed(strictFallback, activeLimits), maxRetakeCost, activeLimits) || unconstrained)
      : unconstrained);
    return {
      ...buildPlan(best), states, feasible: !!feasible, overflowFallback,
      unconstrained: best !== unconstrained ? buildPlan(unconstrained) : null,
    };
  }

  return { solve, genConfigs, linePercent, critBase, cooldownBase, tagCooldownBase, retakeChanges, evaluateAttack, GUARD, STAT_IDS, COOLDOWN_CAP, TAG_COOLDOWN_CAP, ELEMENT_CAP, CRIT_DAMAGE_CAP, CRIT_RATE_CAP, BLOCK_CAP, METER_CAP };
}

if (typeof module !== 'undefined') module.exports = createSolverEngine();

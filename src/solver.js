function createSolverEngine() {
  /* Stats are percentage-point contributions. Entries past the damage stats are utility slots. */
  const STAT = Object.freeze({ ATK: 0, PIE: 1, CD: 2, CR: 3, EB: 4 });
  const TAG_STAT = 13;
  const STAT_IDS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, TAG_STAT];
  const GUARD = Object.freeze({ DEF: 10, CR_RES: 11, HP: 9, RES: 12, ACC: 7 });
  const GUARD_DIMENSIONS = Object.values(GUARD);
  // Attack builds model five damage dimensions plus four optional utility
  // dimensions (special cooldown, meter gain, accuracy and tag cooldown). Defense
  // keeps its five dimensions at 0..4; the extra slots stay zero.
  const MODELED_STATS = 9;
  const DAMAGE_STATS = 5;
  const PIERCE_CAP = 50;
  const EPSILON = 1e-7;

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

  function retakeChanges(current, arr) {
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

  function genConfigs(move, pool, guest, active, metric, dimensions, utilityCaps) {
    const current = move.cur || [null, null, null];
    const locks = metric ? current.map((stat, i) => move.locks?.[i] ? stat : null)
      : move.locks || [null, null, null];
    const configs = new Map();
    const stats = [null, null, null];
    const points = move.pts.slice();

    // 仅保留本招式有效词条 + 现有词条 + 至多 3 个占位功能词条，大幅缩减排列数且完全等价
    const dimOf = Array(STAT_IDS.length).fill(-1);
    for (let s = 0; s < STAT_IDS.length; s++) {
      const d = dimensions ? dimensions.indexOf(s) : (s === TAG_STAT ? 8 : s < 8 ? s : -1);
      if (d >= 0 && active[d]) dimOf[s] = d;
    }
    let localPool = pool;
    if (metric) {
      const keep = [];
      let fillers = 0;
      for (const s of pool) {
        if (dimOf[s] >= 0 || current.includes(s) || locks.includes(s)) keep.push(s);
        else if (fillers < 3) { keep.push(s); fillers++; }
      }
      localPool = keep;
    }
    const slotChoices = [0, 1, 2].map(i => {
      if (locks[i] != null) return [locks[i]];
      if (metric && current[i] != null && !localPool.includes(current[i])) return [...localPool, current[i]];
      return localPool;
    });

    function save() {
      const totals = Array(MODELED_STATS).fill(0);
      for (let i = 0; i < 3; i++) {
        const d = dimOf[stats[i]];
        if (d >= 0) totals[d] += linePercent(stats[i], points[i], guest);
      }
      if (utilityCaps) {
        for (let d = 0; d < utilityCaps.length; d++) totals[DAMAGE_STATS + d] = Math.min(totals[DAMAGE_STATS + d], utilityCaps[d]);
      }
      const key = totals.join(',');
      const arr = [[stats[0], points[0]], [stats[1], points[1]], [stats[2], points[2]]];
      const cost = metric ? retakeChanges(current, arr)[metric] : 0;
      const previous = configs.get(key);
      if (!previous || cost < previous.cost) configs.set(key, { totals, arr, cost });
    }

    function assign(i) {
      if (i === 3) {
        save();
        return;
      }
      const choices = slotChoices[i];
      for (let idx = 0; idx < choices.length; idx++) {
        const stat = choices[idx];
        if ((i > 0 && stats[0] === stat) || (i > 1 && stats[1] === stat)) continue;
        if (locks[i] == null && (locks[0] === stat || locks[1] === stat || locks[2] === stat)) continue;
        stats[i] = stat;
        assign(i + 1);
      }
    }

    assign(0);
    // 同 (a, p, c, e, 特冷, 充条, 准度, 换人冷却) 下 Pareto 剪枝：若另一方案 d >= 当前 d
    // 且 cost <= 当前 cost，则严格占优。utility 必须参与 key，否则会错误地
    // 用伤害更高的方案覆盖掉满足额外属性要求的方案。
    const byAPCE = new Map();
    for (const cfg of configs.values()) {
      const t = cfg.totals;
      const pk = `${t[0]},${t[1]},${t[3]},${t[4]},${t[5]},${t[6]},${t[7]},${t[8]}`;
      let list = byAPCE.get(pk);
      if (!list) { byAPCE.set(pk, [cfg]); continue; }
      let dominated = false;
      for (let j = list.length - 1; j >= 0; j--) {
        const o = list[j];
        if (o.totals[2] >= t[2] && o.cost <= cfg.cost) { dominated = true; break; }
        if (t[2] >= o.totals[2] && cfg.cost <= o.cost) list.splice(j, 1);
      }
      if (!dominated) list.push(cfg);
    }
    const out = [];
    for (const list of byAPCE.values()) for (const cfg of list) out.push(cfg);
    // Full Pareto filter over all modeled dimensions. If one line configuration
    // is at least as good in every damage/utility stat and no more expensive,
    // the other can never improve a plan.
    const frontier = [];
    for (const cfg of out) {
      let dominated = false;
      for (let j = frontier.length - 1; j >= 0; j--) {
        const other = frontier[j];
        const noWorse = other.totals.every((value, stat) => value >= cfg.totals[stat]);
        if (noWorse && other.cost <= cfg.cost) { dominated = true; break; }
        const notBetter = cfg.totals.every((value, stat) => value >= other.totals[stat]);
        if (notBetter && cfg.cost <= other.cost) frontier.splice(j, 1);
      }
      if (!dominated) frontier.push(cfg);
    }
    return frontier;
  }

  function damageFactor(a, p, d, c, e, ctx) {
    return (100 + ctx.combatAtk + a) *
      (100 - ctx.enemyDef * (1 - Math.min(p, ctx.pierceCap) / 100)) *
      (1 + critSlope(c, ctx) * (ctx.baseCD + d)) *
      (100 + ctx.baseEB + e);
  }

  function critSlope(cr, ctx) {
    return Math.min(ctx.critCap, ctx.baseCR + cr) * ctx.critScale / 10_000;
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
   * can maximize it. All leftover points become HP. */
  function defenseCanBeat(a, p, d, c, e, bounds, need, ctx, step, competitive) {
    const { min, max, budget } = bounds;
    const [aMin, pMin, dMin, cMin, eMin] = min;
    const required = (current, dim) => Math.max(0, Math.ceil((need[dim] - current - min[dim]) / step)) * step;
    const spendable = budget - aMin - pMin - dMin - cMin - eMin - required(c, 3) - required(e, 4);
    const minSpendDef = required(a, 0);
    const minSpendCrit = required(p, 1);
    if (minSpendDef + minSpendCrit > spendable || minSpendCrit > max[1] - pMin) return false;
    const capDef = Math.max(minSpendDef, Math.ceil((50 - ctx.baseDef - a - aMin) / step) * step);
    const maxSpendDef = Math.min(spendable - minSpendCrit, max[0] - aMin, capDef);
    const baseCritRes = p + pMin;
    const belowCritCap = Math.max(0, Math.floor((ctx.enemyCR - baseCritRes) / step) * step);
    const aboveCritCap = Math.max(0, Math.ceil((ctx.enemyCR - baseCritRes) / step) * step);
    for (let def = minSpendDef; def <= maxSpendDef; def += step) {
      const left = spendable - def;
      const maxCrit = Math.min(left, max[1] - pMin);
      if (maxCrit < minSpendCrit) continue;
      const actualDef = a + aMin + def;
      const hp = d + dMin + left;
      if (competitive(defenseFactor(actualDef, baseCritRes + minSpendCrit, hp - minSpendCrit, ctx))) return true;
      const lower = Math.min(belowCritCap, maxCrit);
      if (lower > minSpendCrit && competitive(defenseFactor(actualDef, baseCritRes + lower, hp - lower, ctx))) return true;
      if (aboveCritCap > Math.max(lower, minSpendCrit) && aboveCritCap <= maxCrit &&
          competitive(defenseFactor(actualDef, baseCritRes + aboveCritCap, hp - aboveCritCap, ctx))) return true;
    }
    return false;
  }

  function summarizeConfigs(configs) {
    const min = Array(MODELED_STATS).fill(Infinity);
    const max = Array(MODELED_STATS).fill(0);
    let budget = 0;
    for (const { totals } of configs) {
      let total = 0;
      totals.forEach((value, stat) => {
        min[stat] = Math.min(min[stat], value);
        max[stat] = Math.max(max[stat], value);
        // The relaxed damage budget only contains the five damage dimensions;
        // utility requirements must not be mistaken for free damage points.
        if (stat < DAMAGE_STATS) total += value;
      });
      budget = Math.max(budget, total);
    }
    return { min, max, budget };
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
    return (a + da) * (b + db) * (twoFactors ? 1 : c + dc);
  }

  function solve(moves, guestMove, opt) {
    const defense = opt.objective === 'defense';
    const [baseCR, baseCD] = critBase(opt.tree, opt.noCritTree);
    const critTarget = opt.precision ? 0 : opt.crTarget;
    const enemyDef = opt.deadeye ? 0 : opt.enemyDef;
    const critScale = opt.deathMark ? 1.5 : 1;
    const ctx = {
      baseCR: opt.precision ? 100 : baseCR,
      // Rewriting the marked critical hit multiplier (1 + CD / 100) × scale
      // as a bonus over a normal hit keeps the search bound linear in CD.
      baseCD: baseCD + 100 - 100 / critScale,
      critScale, critCap: opt.precision ? 100 : Math.min(100, critTarget),
      baseEB: opt.useEB ? 20 : 0, combatAtk: opt.combatAtk || 0, enemyDef,
      pierceCap: enemyDef > 0 ? Math.min(opt.pierceTarget, PIERCE_CAP) : 0,
    };
    const allowOverflow = opt.allowOverflow;
    const noOverflow = allowOverflow === false;
    const preferFull = allowOverflow === true;
    const guard = defenseContext(opt);
    const rawDefTarget = opt.defTarget ?? 0;
    const rawResTarget = opt.resTarget || 0;
    const rawAccTarget = opt.useAccuracy ? opt.accTarget ?? 50 : 0;
    const reqCooldown = Math.max(0, opt.reqCooldown || 0);
    const reqMeter = Math.max(0, opt.reqMeter || 0);
    const reqAccuracy = Math.max(0, opt.reqAccuracy || 0);
    const reqTagCooldown = Math.max(0, opt.reqTagCooldown || 0);
    const cooldownFromTree = defense ? 0 : cooldownBase(opt.tree);
    const reqCooldownGear = Math.max(0, reqCooldown - cooldownFromTree);
    const reqTagCooldownGear = reqTagCooldown;
    const defMatters = rawDefTarget > 0 || guard.enemyPierce < 100;
    const resMatters = rawResTarget > 0;
    const accMatters = rawAccTarget > 0;
    const critResMatters = !opt.noCritRes && guard.enemyCR > 0 && guard.enemyCD > 0;
    const active = defense ? [defMatters, critResMatters, true, resMatters, accMatters]
      : [true, ctx.pierceCap > 0, ctx.critCap > 0, critTarget > 0, !!opt.useEB,
          reqCooldownGear > 0, reqMeter > 0, reqAccuracy > 0, reqTagCooldownGear > 0];
    const valueOf = defense ? (a, p, d) => defenseFactor(a, p, d, guard)
      : (a, p, d, c, e) => damageFactor(a, p, d, c, e, ctx);
    const retake = opt.mode === 'retake';
    const metric = retake ? (opt.costMetric === 'slots' ? 'slots' : 'steps') : null;
    // Include utility and inactive stats so existing lines and zero-cost plans
    // remain representable even when those stats have no value in the model.
    const tagMatters = reqTagCooldownGear > 0;
    const pool = retake
      ? STAT_IDS.filter(stat => (!defense || stat !== GUARD.ACC || accMatters) &&
          (stat !== TAG_STAT || tagMatters))
      : (defense ? GUARD_DIMENSIONS : STAT_IDS).filter(stat => {
          const dim = defense ? GUARD_DIMENSIONS.indexOf(stat) : (stat === TAG_STAT ? 8 : stat < 8 ? stat : -1);
          return active[dim];
        });
    for (const stat of [5, 6]) {
      if (pool.length >= 3) break;
      pool.push(stat);
    }
    // 严格不溢出模式下允许使用功能词条占位，避免因池中词条数不足而被迫叠加已满上限的属性
    if (noOverflow && !retake) {
      for (const stat of [5, 6]) {
        if (!pool.includes(stat)) pool.push(stat);
      }
    }
    const guest = Array.isArray(guestMove) ? { pts: guestMove } : guestMove;
    const rows = moves.concat(guest ? [guest] : []);
    const groups = rows.map((move, i) => {
      const isGuest = i === moves.length;
      const row = retake && isGuest && opt.keepGuest
        ? { ...move, locks: [true, true, true] } : move;
      if (retake) {
        const known = row.cur?.filter(stat => stat != null) || [];
        if (new Set(known).size !== known.length ||
            row.locks?.some((lock, slot) => lock && row.cur?.[slot] == null)) return [];
      }
      return genConfigs(row, pool, isGuest, active, metric, defense ? GUARD_DIMENSIONS : null,
        defense ? null : [reqCooldownGear, reqMeter, reqAccuracy, reqTagCooldownGear]);
    });
    if (groups.some(group => !group.length)) return null;

    // Resolve the guest first. The remaining moves then share the same 3% grid.
    // Among normal moves, small groups constrain the rest of the search first.
    const order = groups.map((group, index) => ({ group, index })).sort((a, b) =>
      (a.index === moves.length ? -1 : a.group.length) -
      (b.index === moves.length ? -1 : b.group.length));
    const count = order.length;
    const suffix = Array(count + 1);
    suffix[count] = { min: Array(MODELED_STATS).fill(0), max: Array(MODELED_STATS).fill(0), budget: 0 };
    for (let i = count - 1; i >= 0; i--) {
      const next = suffix[i + 1];
      const local = summarizeConfigs(order[i].group);
      const min = next.min.map((value, stat) => value + local.min[stat]);
      const max = next.max.map((value, stat) => value + local.max[stat]);
      const budget = next.budget + local.budget;
      suffix[i] = { min, max, budget };
    }
    // Condition the relaxed point budget on the number of attack lines. An
    // ordinary attack line earns 3% extra, but also commits at least 6% to ATK.
    const attackBounds = Array(count + 1);
    attackBounds[count] = [suffix[count]];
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
          const min = item.min.map((value, stat) => value + local.min[stat]);
          const max = item.max.map((value, stat) => value + local.max[stat]);
          const budget = item.budget + local.budget;
          const previous = bounds[n + attack];
          bounds[n + attack] = previous
            ? { min: min.map((v, stat) => Math.min(v, previous.min[stat])),
                max: max.map((v, stat) => Math.max(v, previous.max[stat])),
                budget: Math.max(budget, previous.budget) }
            : { min, max, budget };
        });
      }
      attackBounds[i] = bounds;
    }
    const [maxA, maxP, , maxCR, maxE] = suffix[0].max;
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
    const crReq = preferFull
      ? Math.max(0, Math.ceil(critTarget - ctx.baseCR))
      : Math.max(0, Math.ceil(critTarget - (opt.crStrict ? .001 : 3.001) - ctx.baseCR));
    const pReq = preferFull
      ? Math.max(0, Math.ceil(ctx.pierceCap))
      : Math.max(0, Math.ceil(ctx.pierceCap - (opt.pierceStrict ? .001 : 3.001)));
    const noLimits = [Infinity, Infinity, Infinity, Infinity, Infinity, Infinity, Infinity, Infinity, Infinity];
    const upperLimits = !noOverflow ? noLimits : (defense
      ? [
          defMatters ? Math.max(0, 50 - guard.baseDef) : Infinity,
          critResMatters ? Math.min(100, guard.enemyCR) : Infinity,
          Infinity,
          resMatters ? 50 : Infinity,
          accMatters ? 50 : Infinity,
          Infinity, Infinity, Infinity, Infinity,
        ]
      : [
          Infinity,
          ctx.pierceCap > 0 ? ctx.pierceCap : Infinity,
          Infinity,
          !opt.precision && critTarget > 0 ? Math.max(0, critTarget - ctx.baseCR) : Infinity,
          Infinity,
          Infinity, Infinity, Infinity, Infinity,
        ]);
    const pKeyCap = defense ? Math.min(maxP, critResMatters ? guard.enemyCR : 0)
      : Math.min(maxP, Math.max(pReq, Math.ceil(ctx.pierceCap)));
    // DEF can still affect EHP above a lower user goal, up to the game cap.
    const aKeyCap = defense ? Math.min(maxA, Math.max(defNeed, 50 - guard.baseDef)) : maxA;
    const eKeyCap = defense ? Math.min(maxE, accNeed) : maxE;
    const critResNeed = preferFull && critResMatters ? Math.min(100, guard.enemyCR) : 0;
    const requirements = defense
      ? [defNeed, critResNeed, 0, resNeed, accNeed, 0, 0, 0]
      : [0, pReq, 0, crReq, 0, reqCooldownGear, reqMeter, reqAccuracy, reqTagCooldownGear];
    const noRequirements = Array(MODELED_STATS).fill(0);
    const withUtility = need => [...need, reqCooldownGear, reqMeter, reqAccuracy, reqTagCooldownGear];
    const meets = (plan, need, limits = upperLimits) =>
      plan && need.every((goal, dim) => plan.totals[dim] >= goal) &&
      limits.every((lim, dim) => plan.totals[dim] <= lim);
    const path = Array(count);
    const suffixMinCost = Array(count + 1).fill(0);
    let maxRetakeCost = 0;
    let suffixByCost = null;
    if (retake) {
      for (let i = count - 1; i >= 0; i--) {
        const costs = order[i].group.map(cfg => cfg.cost);
        suffixMinCost[i] = suffixMinCost[i + 1] + Math.min(...costs);
        maxRetakeCost += Math.max(...costs);
      }
      // 预计算 suffixByCost[i][c]：剩余招式 i..count-1 在最多花费 c 步重洗时的精确上下界与点数预算
      suffixByCost = Array(count + 1);
      const zeroBound = { min: Array(MODELED_STATS).fill(0), max: Array(MODELED_STATS).fill(0), budget: 0 };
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
          const min = Array(MODELED_STATS).fill(Infinity);
          const max = Array(MODELED_STATS).fill(0);
          let bud = 0;
          let found = false;
          for (let li = 0; li < localBounds.length; li++) {
            const [lc, lb] = localBounds[li];
            if (lc > c) continue;
            const nb = next[c - lc];
            if (!nb) continue;
            found = true;
            const lmin = lb.min, lmax = lb.max, nmin = nb.min, nmax = nb.max;
            for (let stat = 0; stat < MODELED_STATS; stat++) {
              const lo = lmin[stat] + nmin[stat];
              const hi = lmax[stat] + nmax[stat];
              if (lo < min[stat]) min[stat] = lo;
              if (hi > max[stat]) max[stat] = hi;
            }
            if (lb.budget + nb.budget > bud) bud = lb.budget + nb.budget;
          }
          if (found) cur[c] = { min, max, budget: bud };
        }
        suffixByCost[i] = cur;
      }
    }
    let states = 0;

    function search(need, seed, maxCost = maxRetakeCost, limits = upperLimits) {
      const [needDef, needP, , needCR, needAcc] = need;
      const [needQ, needM, needR, needT] = [need[5] || 0, need[6] || 0, need[7] || 0, need[8] || 0];
      const [limA, limP, , limCR, limE] = limits;
      let best = meets(seed, need, limits) && seed.cost <= maxCost
        ? { ...seed, waste: pierceWaste(seed.totals[1]) } : null;
      const memo = order.map(() => new Map());
      const bandLo = new Int32Array(64), bandHi = new Int32Array(64);
      const aCap = limA < Infinity ? Math.min(maxA, Math.max(aKeyCap, Math.ceil(limA))) : aKeyCap;
      const pCap = limP < Infinity ? Math.min(maxP, Math.max(pKeyCap, Math.ceil(limP))) : pKeyCap;
      const crKeyCap = Math.min(maxCR, defense
        ? Math.max(resNeed, limCR < Infinity ? Math.ceil(limCR) : 0)
        : Math.max(needCR, Math.ceil(ctx.critCap - ctx.baseCR), limCR < Infinity ? Math.ceil(limCR) : 0, 0));
      const eCap = limE < Infinity ? Math.min(maxE, Math.max(eKeyCap, Math.ceil(limE))) : eKeyCap;
      const utilityActive = needQ > 0 || needM > 0 || needR > 0 || needT > 0;
      const numericKeys = !utilityActive && Number.isSafeInteger((aCap + 1) * (pCap + 1) * (crKeyCap + 1) * (eCap + 1));
      const CostTable = suffix[0].max[2] <= 0x7fffffff ? Int32Array : Float64Array;

      function competitive(value, minCost, waste = null) {
        if (!best) return true;
        if (value > best.value + EPSILON) return true;
        if (value < best.value - EPSILON) {
          return minCost < best.cost && value >= best.value - EPSILON;
        }
        if (minCost < best.cost - EPSILON) return true;
        if (minCost > best.cost + EPSILON) return false;
        if (waste != null) {
          if (waste < (best.waste || 0) - EPSILON) return true;
          if (waste > (best.waste || 0) + EPSILON) return false;
        }
        return false;
      }

      function canBeat(i, a, p, d, c, e, q, m, r, tag, minCost, bounds) {
        const { min, max, budget } = bounds;
        if (p + max[1] < needP || c + max[3] < needCR || a + max[0] < needDef || e + max[4] < needAcc) return false;
        if (q + max[5] < needQ || m + max[6] < needM || r + max[7] < needR || tag + max[8] < needT) return false;
        if (a + min[0] > limA || p + min[1] > limP || c + min[3] > limCR || e + min[4] > limE) return false;
        if (!best) return true;
        if (!competitive(valueOf(a + max[0], p + max[1], d + max[2], c + max[3], e + max[4]), minCost,
          pierceWaste(p + min[1]))) return false;
        // Utility targets already change the feasible region enough; the fine
        // damage balance bound is expensive and adds little pruning here.
        if (utilityActive) return true;
        // After resolving the guest, all remaining contributions use the 3% grid.
        const step = i > 0 || !guestMove ? 3 : 1;
        if (defense) return defenseCanBeat(a, p, d, c, e, bounds, need, guard, step,
          value => competitive(value, minCost));

        const [aMin, pMin, dMin, cMin, eMin] = min;
        const available = budget - aMin - pMin - dMin - cMin - eMin;
        const minRate = c + cMin;
        const low = Math.max(0, Math.ceil((needCR - minRate) / step));
        const high = Math.max(low, Math.min((max[3] - cMin) / step,
          Math.ceil((ctx.critCap - ctx.baseCR - minRate) / step)));
        const minPierce = p + pMin;
        const requiredPierce = Math.max(0, Math.ceil((needP - minPierce) / step)) * step;
        // The first grid point above the cap can be needed to reach it.
        const saturatedPierce = Math.max(0, Math.ceil((ctx.pierceCap - minPierce) / step) * step);
        const maxPierce = Math.min(max[1] - pMin, saturatedPierce);
        const atkLevel = 100 + ctx.combatAtk + a + aMin;
        const elemLevel = ctx.baseEB ? 100 + ctx.baseEB + e + eMin : Infinity;

        // 零闭包栈式区间二分：消除每次 canBeat 分配 3 个闭包的 GC 开销
        let sp = 0;
        bandLo[0] = low;
        bandHi[0] = high;
        const baseCDplusD = ctx.baseCD + d + dMin;
        const hasEB = elemLevel < Infinity;
        const ebScale = ctx.baseEB ? 1 : 100;
        while (sp >= 0) {
          const lo = bandLo[sp], hi = bandHi[sp];
          sp--;
          const remaining = available - lo * step;
          if (remaining < requiredPierce) continue;
          const rate = critSlope(minRate + hi * step, ctx);
          const critLevel = rate ? 1 / rate + baseCDplusD : Infinity;
          const ceiling = maxPierce < remaining ? maxPierce : remaining;
          let bestProd = -Infinity;
          for (let pierce = requiredPierce; pierce <= ceiling; pierce += step) {
            const effP = minPierce + pierce;
            const defMult = 100 - ctx.enemyDef * (1 - (effP < ctx.pierceCap ? effP : ctx.pierceCap) / 100);
            const spend = remaining - pierce;
            let val;
            if (hasEB && critLevel < Infinity) {
              val = defMult * balance(atkLevel, elemLevel, critLevel, spend, step) * rate;
            } else if (hasEB || critLevel < Infinity) {
              val = defMult * balance(atkLevel, hasEB ? elemLevel : critLevel, Infinity, spend, step) * (rate || 1) * ebScale;
            } else {
              val = defMult * (atkLevel + spend) * 100;
            }
            if (val > bestProd) bestProd = val;
          }
          if (!competitive(bestProd, minCost)) continue;
          if (lo === hi) return true;
          const mid = (lo + hi) >> 1;
          sp++; bandLo[sp] = mid + 1; bandHi[sp] = hi;
          sp++; bandLo[sp] = lo; bandHi[sp] = mid;
        }
        return false;
      }

      function visit(i, a, p, d, c, e, q, m, r, tag, usedCost) {
        const minCost = usedCost + suffixMinCost[i];
        if (minCost > maxCost) return;
        if (a > limA || p > limP || c > limCR || e > limE) return;

        if (i === count) {
          if (p < needP || c < needCR || a < needDef || e < needAcc ||
              q < needQ || m < needM || r < needR || tag < needT) return;
          const value = valueOf(a, p, d, c, e);
          if (competitive(value, usedCost, pierceWaste(p))) {
            best = { value, totals: [a, p, d, c, e, q, m, r, tag], configs: path.slice(), cost: usedCost,
              waste: pierceWaste(p) };
          }
          return;
        }
        // For identical capped prefixes, higher HP% (or offensive crit damage)
        // dominates at the same or lower cost. Utility totals are kept exact so
        // a damage-heavy prefix cannot erase a prefix that meets extra targets.
        const cappedA = Math.min(aCap, a);
        const cappedP = Math.min(pCap, p);
        const cappedCR = Math.min(crKeyCap, c);
        const cappedE = Math.min(eCap, e);
        const cappedQ = Math.min(needQ, q);
        const cappedM = Math.min(needM, m);
        const cappedR = Math.min(needR, r);
        const cappedT = Math.min(needT, tag);
        const key = numericKeys
          ? ((cappedA * (pCap + 1) + cappedP) * (crKeyCap + 1) + cappedCR) * (eCap + 1) + cappedE
          : `${cappedA},${cappedP},${cappedCR},${cappedE},${cappedQ},${cappedM},${cappedR},${cappedT}`;
        const cache = memo[i];
        if (retake) {
          let bestD = cache.get(key);
          if (bestD?.[usedCost] >= d) return;
          if (!bestD) {
            bestD = new CostTable(maxCost + 1).fill(-1);
            cache.set(key, bestD);
          }
          for (let k = usedCost; k <= maxCost && bestD[k] < d; k++) bestD[k] = d;
        } else {
          if ((cache.get(key) ?? -1) >= d) return;
          cache.set(key, d);
        }
        if (i === count - 1) {
          const grp = order[i].group;
          const maxLocal = maxCost - usedCost;
          for (let gi = 0; gi < grp.length; gi++) {
            const cfg = grp[gi];
            if (retake && cfg.cost > maxLocal) continue;
            const t = cfg.totals;
            const fa = a + t[0], fp = p + t[1], fd = d + t[2], fc = c + t[3], fe = e + t[4];
            const fq = q + t[5], fm = m + t[6], fr = r + t[7], ft = tag + t[8];
            if (fp < needP || fc < needCR || fa < needDef || fe < needAcc ||
                fq < needQ || fm < needM || fr < needR || ft < needT) continue;
            if (fa > limA || fp > limP || fc > limCR || fe > limE) continue;
            const value = valueOf(fa, fp, fd, fc, fe);
            const totalCost = usedCost + cfg.cost;
            if (competitive(value, totalCost, pierceWaste(fp))) {
              path[i] = cfg;
              best = { value, totals: [fa, fp, fd, fc, fe, fq, fm, fr, ft], configs: path.slice(), cost: totalCost,
                waste: pierceWaste(fp) };
            }
          }
          return;
        }
        const boundNow = retake ? suffixByCost[i][maxCost - usedCost] : suffix[i];
        if (!boundNow || !canBeat(i, a, p, d, c, e, q, m, r, tag, minCost, boundNow)) return;
        if (!defense && attackBounds[i].length > 1 && !attackBounds[i].some(bound =>
          canBeat(i, a, p, d, c, e, q, m, r, tag, minCost, bound))) return;
        states++;
        const grp = order[i].group;
        const maxLocalCost = maxCost - usedCost - suffixMinCost[i + 1];
        for (let gi = 0; gi < grp.length; gi++) {
          const cfg = grp[gi];
          if (retake && cfg.cost > maxLocalCost) continue;
          const t = cfg.totals;
          path[i] = cfg;
          visit(i + 1, a + t[0], p + t[1], d + t[2], c + t[3], e + t[4],
            q + t[5], m + t[6], r + t[7], tag + t[8], usedCost + cfg.cost);
        }
      }

      visit(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      return best;
    }

    // Probe with coordinate ascent for a feasible incumbent and a useful order.
    // Correctness relies on the bounds above, not on this initial candidate.
    function seed(need, limits = upperLimits, budgetCost = maxRetakeCost, baseConfigs = null) {
      const [needDef, needP, , needCR, needAcc] = need;
      const [needQ, needM, needR, needT] = [need[5] || 0, need[6] || 0, need[7] || 0, need[8] || 0];
      const [limA, limP, , limCR, limE] = limits;
      const configs = baseConfigs
        ? baseConfigs.slice()
        : order.map(({ group }) => {
            if (!retake) return group[0];
            let cheapest = group[0];
            for (const cfg of group) if (cfg.cost < cheapest.cost) cheapest = cfg;
            return cheapest;
          });
      const totals = Array(MODELED_STATS).fill(0);
      let curCost = 0;
      for (const cfg of configs) {
        curCost += cfg.cost;
        for (let stat = 0; stat < MODELED_STATS; stat++) totals[stat] += cfg.totals[stat];
      }
      const penalty = valueOf(...suffix[0].max.slice(0, DAMAGE_STATS)) + 1;
      function rank(a, p, d, c, e, q, m, r, tag, cost) {
        const missing = Math.max(0, needP - p) + Math.max(0, needCR - c) +
          Math.max(0, needDef - a) + Math.max(0, needAcc - e) +
          Math.max(0, needQ - q) + Math.max(0, needM - m) + Math.max(0, needR - r) +
          Math.max(0, needT - tag);
        const overflow = Math.max(0, a - limA) + Math.max(0, p - limP) +
          Math.max(0, c - limCR) + Math.max(0, e - limE);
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
                tag = totals[8] - old.totals[8];
          const baseC = curCost - old.cost;
          let best = old;
          let bestRank = rank(totals[0], totals[1], totals[2], totals[3], totals[4], totals[5], totals[6], totals[7], totals[8], curCost);
          for (const cfg of order[i].group) {
            const t = cfg.totals;
            const score = rank(a + t[0], p + t[1], d + t[2], c + t[3], e + t[4],
              q + t[5], m + t[6], r + t[7], tag + t[8], baseC + cfg.cost);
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
      // Prefer configurations which improve the seed when substituted for this row.
      order.forEach(({ group }, i) => {
        const rest = totals.map((v, stat) => v - configs[i].totals[stat]);
        const restCost = curCost - configs[i].cost;
        const scores = new Map(group.map(cfg => [cfg, rank(
          rest[0] + cfg.totals[0], rest[1] + cfg.totals[1], rest[2] + cfg.totals[2],
          rest[3] + cfg.totals[3], rest[4] + cfg.totals[4], rest[5] + cfg.totals[5],
          rest[6] + cfg.totals[6], rest[7] + cfg.totals[7], rest[8] + cfg.totals[8], restCost + cfg.cost)]));
        group.sort((a, b) => scores.get(b) - scores.get(a));
      });
      return {
        configs, totals, value: valueOf(...totals.slice(0, DAMAGE_STATS)),
        cost: configs.reduce((sum, cfg) => sum + cfg.cost, 0),
      };
    }

    function buildPlan(result) {
      const plan = Array(count);
      const totals = Array(MODELED_STATS).fill(0);
      order.forEach(({ index }, i) => {
        const arr = result.configs[i].arr;
        const guest = index === moves.length;
        plan[index] = arr;
        for (const [stat, pts] of arr) {
          const dim = defense ? GUARD_DIMENSIONS.indexOf(stat) : stat === TAG_STAT ? 8 : stat < 8 ? stat : -1;
          if (dim >= 0 && dim < MODELED_STATS) totals[dim] += linePercent(stat, pts, guest);
        }
      });
      const kit = {
        plan: plan.slice(0, moves.length),
        guest: guestMove ? { arr: plan[moves.length] } : null,
        feasible: meets(result, requirements),
        cost: result.cost,
      };
      if (defense) {
        const [def, critRes, hpPct, res, acc] = totals;
        const defRaw = guard.baseDef + def;
        return {
          ...kit, baseDef: guard.baseDef, finalHp: opt.baseHp * (1 + hpPct / 100),
          ehp: opt.baseHp * defenseFactor(def, critRes, hpPct, guard) / 100,
          defRaw, defPct: Math.min(50, defRaw), hpPct, critResPct: critRes,
          resRaw: res, resPct: Math.min(50, res), accRaw: acc, accPct: Math.min(50, acc),
          effectiveDef: effectiveDefense(def, guard), effectiveCR: Math.max(0, guard.enemyCR - critRes),
        };
      }
      const [atkPct, piercePct, cd, cr, eb, cooldownPct, meterPct, accuracyPct, tagCooldownPct] = totals;
      const atkMult = 1 + (atkPct + ctx.combatAtk) / 100;
      const enrageMult = 1 + .2 * (opt.enrage || 0);
      return {
        damage: opt.baseAtk * enrageMult * result.value / 1e6,
        atkPct, piercePct, cdPct: baseCD + cd, crPct: baseCR + cr,
        effectiveCR: Math.min(ctx.critCap, ctx.baseCR + cr),
        effectivePierce: Math.min(PIERCE_CAP, ctx.pierceCap, piercePct),
        effectiveDef: ctx.enemyDef * (1 - Math.min(PIERCE_CAP, ctx.pierceCap, piercePct) / 100),
        ebPct: opt.useEB ? ctx.baseEB + eb : 0,
        cooldownPct: cooldownPct + cooldownFromTree, meterPct, accuracyPct, tagCooldownPct,
        ...kit, finalAtk: opt.baseAtk * atkMult,
      };
    }

    if (retake) {
      const baseline = search(noRequirements, null, 0, noLimits);
      if (!baseline) return null;
      const need = defense || opt.requireRetakeTargets ? requirements : noRequirements;
      const initial = meets(baseline, need, upperLimits) ? baseline : search(need, null, 0, upperLimits);
      const probe = seed(need, upperLimits);
      const incumbent = initial && (!meets(probe, need, upperLimits) || probe.value <= initial.value + EPSILON) ? initial : probe;
      const theoretical = search(need, incumbent, maxRetakeCost, upperLimits);
      const tiers = [];
      if (theoretical) {
        let previous = initial;
        for (let k = 0; k <= theoretical.cost; k++) {
          if (k === theoretical.cost) previous = theoretical;
          else if (k > 0) {
            const tierProbe = seed(need, upperLimits, k, previous ? previous.configs : null);
            const tierInc = previous && (!meets(tierProbe, need, upperLimits) || tierProbe.cost > k || tierProbe.value <= previous.value + EPSILON)
              ? previous : tierProbe;
            previous = search(need, tierInc, k, upperLimits);
          }
          tiers.push(previous ? buildPlan(previous) : null);
        }
      }
      return {
        baseline: buildPlan(baseline), tiers, states,
        incomplete: rows.some(move => [0, 1, 2].some(i => move.cur?.[i] == null)),
      };
    }

    let unconstrained = search(noRequirements, seed(noRequirements, upperLimits), maxRetakeCost, upperLimits);
    let overflowFallback = false;
    if (!unconstrained && noOverflow) {
      overflowFallback = true;
      unconstrained = search(noRequirements, seed(noRequirements, noLimits), maxRetakeCost, noLimits);
    }
    const activeLimits = overflowFallback ? noLimits : upperLimits;
    let feasible = !overflowFallback && (meets(unconstrained, requirements, activeLimits)
      ? unconstrained : search(requirements, seed(requirements, activeLimits), maxRetakeCost, activeLimits));
    // 允许溢出时若点数不足以同时拉满全部目标，逐级回退避免两项同时丢失
    if (!feasible && !overflowFallback && preferFull) {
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
    const strictFallback = withUtility([0, 0, 0, noOverflow ? Math.min(maxCR, upperLimits[3]) : maxCR, 0]);
    const best = feasible || (!defense && opt.crStrict && crReq > 0
      ? (search(strictFallback, seed(strictFallback, activeLimits), maxRetakeCost, activeLimits) || unconstrained)
      : unconstrained);
    return {
      ...buildPlan(best), states, feasible: !!feasible, overflowFallback,
      unconstrained: best !== unconstrained ? buildPlan(unconstrained) : null,
    };
  }

  return { solve, genConfigs, linePercent, critBase, cooldownBase, retakeChanges, GUARD, STAT_IDS };
}

if (typeof module !== 'undefined') module.exports = createSolverEngine();

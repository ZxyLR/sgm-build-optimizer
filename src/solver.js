function createSolverEngine() {
  /* Stats are percentage-point contributions. Entries past the damage stats are utility slots. */
  const STAT = Object.freeze({ ATK: 0, PIE: 1, CD: 2, CR: 3, EB: 4 });
  const STAT_IDS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const GUARD = Object.freeze({ DEF: 10, CR_RES: 11, HP: 9, RES: 12, ACC: 7 });
  const GUARD_DIMENSIONS = Object.values(GUARD);
  const MODELED_STATS = 5;
  const EPSILON = 1e-7;
  const MAX_FREE_CANDIDATES_PER_MOVE = 20_000;

  function linePercent(stat, points, guest) {
    if (guest) return 2 * (points + 1);
    const startsAtSix = stat === STAT.ATK || stat === GUARD.HP || stat === GUARD.CR_RES;
    return 3 * (points + 1) + (startsAtSix ? 3 : 0);
  }

  function critBase(tree, noCritTree) {
    return tree && !noCritTree ? [20, 35] : [5, 20];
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

  function combinations(size, count) {
    let result = 1;
    for (let i = 0; i < count; i++) result = result * (size - i) / (i + 1);
    return result;
  }

  function genConfigs(move, pool, free, guest, active, metric, dimensions) {
    const current = move.cur || [null, null, null];
    const locks = metric ? current.map((stat, i) => move.locks?.[i] ? stat : null)
      : move.locks || [null, null, null];
    const configs = new Map();
    const stats = [null, null, null];
    const points = move.pts.slice();
    const unlocked = locks.flatMap((stat, i) => stat == null ? [i] : []);
    const budget = unlocked.reduce((sum, i) => sum + points[i], 0);
    if (free && unlocked.length > 1) {
      const availableStats = pool.filter(stat => !locks.includes(stat)).length;
      const statSets = combinations(availableStats, unlocked.length);
      const distributions = combinations(budget + unlocked.length - 1, unlocked.length - 1);
      if (statSets * distributions > MAX_FREE_CANDIDATES_PER_MOVE) {
        throw new RangeError(`${move.label ?? '招式'}的自由分配组合过多，请减少强化点数、锁定词条或改用固定点数。`);
      }
    }

    function save() {
      const totals = Array(MODELED_STATS).fill(0);
      const arr = stats.map((stat, i) => [stat, points[i]]);
      for (const [stat, pts] of arr) {
        const dim = dimensions ? dimensions.indexOf(stat) : stat;
        if (active[dim]) totals[dim] += linePercent(stat, pts, guest);
      }
      const key = totals.join(',');
      const cost = metric ? retakeChanges(current, arr)[metric] : 0;
      const previous = configs.get(key);
      if (!previous || cost < previous.cost) configs.set(key, { totals, arr, cost });
    }

    function distribute(i, remaining) {
      if (i === unlocked.length) {
        if (!remaining) save();
        return;
      }
      const slot = unlocked[i];
      const start = i === unlocked.length - 1 ? remaining : 0;
      for (let pts = start; pts <= remaining; pts++) {
        points[slot] = pts;
        distribute(i + 1, remaining - pts);
      }
    }

    function assign(i, lastUnlocked = -1) {
      if (i === 3) {
        if (free) distribute(0, budget);
        else save();
        return;
      }
      // An existing line remains an option even if it is excluded from the pool.
      const choices = locks[i] != null ? [locks[i]] : metric && current[i] != null && !pool.includes(current[i])
        ? [...pool, current[i]] : pool;
      for (const stat of choices) {
        if (stats.slice(0, i).includes(stat)) continue;
        const movable = locks[i] == null;
        if (movable && (locks.includes(stat) || (free && stat <= lastUnlocked))) continue;
        stats[i] = stat;
        // Free slots can exchange both stats and points, so visit one order per set.
        assign(i + 1, movable ? stat : lastUnlocked);
      }
    }

    assign(0);
    return [...configs.values()];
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
        total += value;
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
      pierceCap: enemyDef > 0 ? Math.min(opt.pierceTarget, 100) : 0,
    };
    const allowOverflow = opt.allowOverflow;
    const noOverflow = allowOverflow === false;
    const preferFull = allowOverflow === true;
    const guard = defenseContext(opt);
    const rawDefTarget = opt.defTarget ?? 0;
    const rawResTarget = opt.resTarget || 0;
    const rawAccTarget = opt.useAccuracy ? opt.accTarget ?? 50 : 0;
    const defMatters = rawDefTarget > 0 || guard.enemyPierce < 100;
    const resMatters = rawResTarget > 0;
    const accMatters = rawAccTarget > 0;
    const critResMatters = guard.enemyCR > 0 && guard.enemyCD > 0;
    const active = defense ? [defMatters, critResMatters, true, resMatters, accMatters]
      : [true, ctx.pierceCap > 0, ctx.critCap > 0, critTarget > 0, !!opt.useEB];
    const valueOf = defense ? (a, p, d) => defenseFactor(a, p, d, guard)
      : (a, p, d, c, e) => damageFactor(a, p, d, c, e, ctx);
    const retake = opt.mode === 'retake';
    const metric = retake ? (opt.costMetric === 'slots' ? 'slots' : 'steps') : null;
    // Include utility and inactive stats so existing lines and zero-cost plans
    // remain representable even when those stats have no value in the model.
    const pool = retake
      ? STAT_IDS.filter(stat => !defense || stat !== GUARD.ACC || accMatters)
      : (defense ? GUARD_DIMENSIONS : STAT_IDS).filter((_, dim) => active[dim]);
    for (const stat of [5, 6, 8]) {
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
      return genConfigs(row, pool, !retake && opt.free, isGuest, active, metric, defense ? GUARD_DIMENSIONS : null);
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
    const noLimits = [Infinity, Infinity, Infinity, Infinity, Infinity];
    const upperLimits = !noOverflow ? noLimits : (defense
      ? [
          defMatters ? Math.max(0, 50 - guard.baseDef) : Infinity,
          critResMatters ? Math.min(100, guard.enemyCR) : Infinity,
          Infinity,
          resMatters ? 50 : Infinity,
          accMatters ? 50 : Infinity,
        ]
      : [
          Infinity,
          ctx.pierceCap > 0 ? ctx.pierceCap : Infinity,
          Infinity,
          !opt.precision && critTarget > 0 ? Math.max(0, critTarget - ctx.baseCR) : Infinity,
          Infinity,
        ]);
    const pKeyCap = defense ? Math.min(maxP, critResMatters ? guard.enemyCR : 0)
      : Math.min(maxP, Math.max(pReq, Math.ceil(ctx.pierceCap)));
    // DEF can still affect EHP above a lower user goal, up to the game cap.
    const aKeyCap = defense ? Math.min(maxA, Math.max(defNeed, 50 - guard.baseDef)) : maxA;
    const eKeyCap = defense ? Math.min(maxE, accNeed) : maxE;
    const critResNeed = preferFull && critResMatters ? Math.min(100, guard.enemyCR) : 0;
    const requirements = defense ? [defNeed, critResNeed, 0, resNeed, accNeed] : [0, pReq, 0, crReq, 0];
    const noRequirements = [0, 0, 0, 0, 0];
    const meets = (plan, need, limits = upperLimits) =>
      plan && need.every((goal, dim) => plan.totals[dim] >= goal) &&
      limits.every((lim, dim) => plan.totals[dim] <= lim);
    const path = Array(count);
    const suffixMinCost = Array(count + 1).fill(0);
    let maxRetakeCost = 0;
    if (retake) {
      for (let i = count - 1; i >= 0; i--) {
        const costs = order[i].group.map(cfg => cfg.cost);
        suffixMinCost[i] = suffixMinCost[i + 1] + Math.min(...costs);
        maxRetakeCost += Math.max(...costs);
      }
    }
    let states = 0;

    function search(need, seed, maxCost = maxRetakeCost, limits = upperLimits) {
      const [needDef, needP, , needCR, needAcc] = need;
      const [limA, limP, , limCR, limE] = limits;
      let best = meets(seed, need, limits) && seed.cost <= maxCost ? seed : null;
      const memo = order.map(() => new Map());
      const aCap = limA < Infinity ? Math.min(maxA, Math.max(aKeyCap, Math.ceil(limA))) : aKeyCap;
      const pCap = limP < Infinity ? Math.min(maxP, Math.max(pKeyCap, Math.ceil(limP))) : pKeyCap;
      const crKeyCap = Math.min(maxCR, defense
        ? Math.max(resNeed, limCR < Infinity ? Math.ceil(limCR) : 0)
        : Math.max(needCR, Math.ceil(ctx.critCap - ctx.baseCR), limCR < Infinity ? Math.ceil(limCR) : 0, 0));
      const eCap = limE < Infinity ? Math.min(maxE, Math.max(eKeyCap, Math.ceil(limE))) : eKeyCap;
      const numericKeys = Number.isSafeInteger((aCap + 1) * (pCap + 1) * (crKeyCap + 1) * (eCap + 1));
      const CostTable = suffix[0].max[2] <= 0x7fffffff ? Int32Array : Float64Array;

      function competitive(value, minCost) {
        return !best || value > best.value + EPSILON ||
          (minCost < best.cost && value >= best.value - EPSILON);
      }

      function canBeat(i, a, p, d, c, e, minCost, bounds) {
        const { min, max, budget } = bounds;
        if (p + max[1] < needP || c + max[3] < needCR || a + max[0] < needDef || e + max[4] < needAcc) return false;
        if (a + min[0] > limA || p + min[1] > limP || c + min[3] > limCR || e + min[4] > limE) return false;
        if (!best) return true;
        if (!competitive(valueOf(a + max[0], p + max[1], d + max[2], c + max[3], e + max[4]), minCost)) return false;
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

        function productAt(pierce, remaining, rate) {
          const defense = 100 - ctx.enemyDef * (1 - Math.min(ctx.pierceCap, minPierce + pierce) / 100);
          const spend = remaining - pierce;
          const critLevel = rate ? 1 / rate + ctx.baseCD + d + dMin : Infinity;
          if (elemLevel < Infinity && critLevel < Infinity) {
            return defense * balance(atkLevel, elemLevel, critLevel, spend, step) * rate;
          }
          if (elemLevel < Infinity || critLevel < Infinity) {
            const other = Math.min(elemLevel, critLevel);
            return defense * balance(atkLevel, other, Infinity, spend, step) * (rate || 1) * (ctx.baseEB ? 1 : 100);
          }
          return defense * (atkLevel + spend) * 100;
        }

        // Piercing now scales defense down instead of cancelling it point for
        // point, so it is no longer always optimal to fill it to the cap.
        // Evaluate every reachable split on the 3% grid instead.
        function bestProduct(remaining, rate) {
          const ceiling = Math.min(maxPierce, remaining);
          let best = -Infinity;
          for (let pierce = requiredPierce; pierce <= ceiling; pierce += step) {
            const value = productAt(pierce, remaining, rate);
            if (value > best) best = value;
          }
          return best;
        }

        function band(lo, hi) {
          const remaining = available - lo * step;
          if (remaining < requiredPierce) return false;
          const rate = critSlope(minRate + hi * step, ctx);
          if (!competitive(bestProduct(remaining, rate), minCost)) return false;
          if (lo === hi) return true;
          const mid = Math.floor((lo + hi) / 2);
          return band(lo, mid) || band(mid + 1, hi);
        }
        return band(low, high);
      }

      function visit(i, a, p, d, c, e, usedCost) {
        const minCost = usedCost + suffixMinCost[i];
        if (minCost > maxCost) return;
        if (a > limA || p > limP || c > limCR || e > limE) return;
        if (i === count) {
          if (p < needP || c < needCR || a < needDef || e < needAcc) return;
          const value = valueOf(a, p, d, c, e);
          if (competitive(value, usedCost)) {
            best = { value, totals: [a, p, d, c, e], configs: path.slice(), cost: usedCost };
          }
          return;
        }
        // For identical capped prefixes, higher HP% (or offensive crit damage)
        // dominates at the same or lower cost.
        const cappedA = Math.min(aCap, a);
        const cappedP = Math.min(pCap, p);
        const cappedCR = Math.min(crKeyCap, c);
        const cappedE = Math.min(eCap, e);
        const key = numericKeys
          ? ((cappedA * (pCap + 1) + cappedP) * (crKeyCap + 1) + cappedCR) * (eCap + 1) + cappedE
          : `${cappedA},${cappedP},${cappedCR},${cappedE}`;
        const cache = memo[i];
        if (retake) {
          // bestD[k] is the greatest crit damage reached with a budget of k.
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
        if (!canBeat(i, a, p, d, c, e, minCost, suffix[i])) return;
        if (!defense && attackBounds[i].length > 1 && !attackBounds[i].some(bound =>
          canBeat(i, a, p, d, c, e, minCost, bound))) return;
        states++;
        for (const cfg of order[i].group) {
          const [na, np, nd, nc, ne] = cfg.totals;
          path[i] = cfg;
          visit(i + 1, a + na, p + np, d + nd, c + nc, e + ne, usedCost + cfg.cost);
        }
      }

      visit(0, 0, 0, 0, 0, 0, 0);
      return best;
    }

    // Probe with coordinate ascent for a feasible incumbent and a useful order.
    // Correctness relies on the bounds above, not on this initial candidate.
    function seed(need, limits = upperLimits) {
      const [needDef, needP, , needCR, needAcc] = need;
      const [limA, limP, , limCR, limE] = limits;
      const configs = order.map(({ group }) => group[0]);
      const totals = Array(MODELED_STATS).fill(0);
      for (const cfg of configs) cfg.totals.forEach((v, stat) => { totals[stat] += v; });
      const penalty = valueOf(...suffix[0].max) + 1;
      function rank(a, p, d, c, e) {
        const missing = Math.max(0, needP - p) + Math.max(0, needCR - c) +
          Math.max(0, needDef - a) + Math.max(0, needAcc - e);
        const overflow = Math.max(0, a - limA) + Math.max(0, p - limP) +
          Math.max(0, c - limCR) + Math.max(0, e - limE);
        return valueOf(a, p, d, c, e) - (missing + overflow) * penalty;
      }
      for (let round = 0; round < 8; round++) {
        let changed = false;
        for (let i = 0; i < count; i++) {
          const old = configs[i];
          const [a, p, d, c, e] = totals.map((v, stat) => v - old.totals[stat]);
          let best = old;
          let bestRank = rank(...totals);
          for (const cfg of order[i].group) {
            const [na, np, nd, nc, ne] = cfg.totals;
            const score = rank(a + na, p + np, d + nd, c + nc, e + ne);
            if (score > bestRank + EPSILON) {
              best = cfg;
              bestRank = score;
            }
          }
          if (old === best) continue;
          configs[i] = best;
          best.totals.forEach((v, stat) => { totals[stat] += v - old.totals[stat]; });
          changed = true;
        }
        if (!changed) break;
      }
      // Prefer configurations which improve the seed when substituted for this row.
      order.forEach(({ group }, i) => {
        const rest = totals.map((v, stat) => v - configs[i].totals[stat]);
        const scores = new Map(group.map(cfg => [cfg, rank(...rest.map((v, j) => v + cfg.totals[j]))]));
        group.sort((a, b) => scores.get(b) - scores.get(a));
      });
      return {
        configs, totals, value: valueOf(...totals),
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
          const dim = defense ? GUARD_DIMENSIONS.indexOf(stat) : stat;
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
        return {
          ...kit, baseDef: guard.baseDef, finalHp: opt.baseHp * (1 + hpPct / 100),
          ehp: opt.baseHp * defenseFactor(def, critRes, hpPct, guard) / 100,
          defPct: Math.min(50, guard.baseDef + def), hpPct, critResPct: critRes,
          resPct: Math.min(50, res), accPct: Math.min(50, acc),
          effectiveDef: effectiveDefense(def, guard), effectiveCR: Math.max(0, guard.enemyCR - critRes),
        };
      }
      const [atkPct, piercePct, cd, cr, eb] = totals;
      const atkMult = 1 + (atkPct + ctx.combatAtk) / 100;
      const enrageMult = 1 + .2 * (opt.enrage || 0);
      return {
        damage: opt.baseAtk * enrageMult * result.value / 1e6,
        atkPct, piercePct, cdPct: baseCD + cd, crPct: baseCR + cr,
        effectiveCR: Math.min(ctx.critCap, ctx.baseCR + cr),
        effectivePierce: Math.min(ctx.pierceCap, piercePct),
        effectiveDef: ctx.enemyDef * (1 - Math.min(ctx.pierceCap, piercePct) / 100),
        ebPct: opt.useEB ? ctx.baseEB + eb : 0,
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
          else if (k > 0) previous = search(need, previous, k, upperLimits);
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
      const fallbackList = defense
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
          ];
      for (const fallbackNeed of fallbackList) {
        if (fallbackNeed.every(v => v === 0) || fallbackNeed.every((v, idx) => v === requirements[idx])) continue;
        const found = meets(unconstrained, fallbackNeed, activeLimits)
          ? unconstrained : search(fallbackNeed, seed(fallbackNeed, activeLimits), maxRetakeCost, activeLimits);
        if (found) { feasible = found; break; }
      }
    }
    const strictFallback = [0, 0, 0, noOverflow ? Math.min(maxCR, upperLimits[3]) : maxCR, 0];
    const best = feasible || (!defense && opt.crStrict && crReq > 0
      ? (search(strictFallback, seed(strictFallback, activeLimits), maxRetakeCost, activeLimits) || unconstrained)
      : unconstrained);
    return {
      ...buildPlan(best), states, feasible: !!feasible, overflowFallback,
      free: best !== unconstrained ? buildPlan(unconstrained) : null,
    };
  }

  return { solve, genConfigs, linePercent, critBase, retakeChanges, GUARD, STAT_IDS };
}

if (typeof module !== 'undefined') module.exports = createSolverEngine();

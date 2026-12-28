/* Pure result-overview view model and HTML renderer.
   Keeping this out of app.js makes the cap/overflow contract directly testable
   without evaluating the whole UI source. */
(function () {
  function renderBars(bars, fmt1) {
    const maxRef = Math.max(100, ...bars.map(bar => bar.raw ?? bar.v));
    return bars.map(b => {
      const cap = b.cap != null && b.cap > 0 ? b.cap : null;
      const raw = b.raw ?? b.v;
      const shown = cap == null ? b.v : Math.min(b.v, cap);
      const overflow = cap == null ? 0 : Math.max(0, raw - cap);
      const baseW = Math.min(100, shown / maxRef * 100);
      const overW = Math.min(100 - baseW, overflow / maxRef * 100);
      const overLabel = overflow > .001
        ? ` <span class="over">+${fmt1(overflow)}%</span>` : '';
      return `<div class="bar">
      <div class="top"><span class="k"><i style="width:7px;height:7px;border-radius:50%;background:${b.color};display:inline-block" aria-hidden="true"></i>${b.short ? `<span class="result-stat-full">${b.k}</span><span class="mobile-only result-stat-short">${b.short}</span>` : b.k}</span>
      <span class="v" style="color:var(--ink)">${fmt1(shown)}%${overLabel}</span></div>
      <div class="track"><div class="fill" style="width:${baseW}%;background:${b.color}"></div>${overW > .001 ? `<div class="fill overflow" style="width:${overW}%;background:var(--n-error)"></div>` : ''}</div>
    </div>`;
    }).join('');
  }

  // Utility stats share the same cap/overflow semantics as DEF/ELEMENT.
  // Special and tag cooldown are capped at 50% total (tree base included);
  // meter gain remains capped at 100%.
  function utilityBars(result, config, { cooldownBase = 0, tagCooldownBase = 0 } = {}) {
    return [
      ['特招冷却', result.cooldownPct, config.reqCooldown, 50, cooldownBase],
      ['换人冷却', result.tagCooldownPct, config.reqTagCooldown, 50, tagCooldownBase],
      ['准度', result.accuracyPct, config.reqAccuracy, 50, 0],
      ['充条率', result.meterPct, config.reqMeter, 100, 0],
      ['生命', result.hpPct ?? 0, config.reqHp ?? 0, null, 0],
      ['防御', result.defPct ?? 0, config.defTarget ?? 0, 50, 0],
      ['格挡效率', result.blockRaw ?? result.blockPct ?? 0, config.reqBlock ?? 0, 100, 0],
    ].map(([label, value, target, cap, base]) => ({
      label, value, target, cap, base, changed: value > base + .001,
    })).filter(row => row.target > 0 || (row.changed && row.label !== '防御'));
  }

  // A stat roll is wasteful when the current goal cannot use it and no extra
  // requirement asks for it (for example an ATK line in a best-defense plan).
  // Those points overflow the plan: flag the chip red and warn the user.
  function statUseful(stat, c = {}) {
    if (c.objective === 'defense') {
      if (stat === 10 || stat === 9) return true;           // DEF / HP drive EHP
      if (stat === 11) return !c.noCritRes;                 // Crit Resistance goal
      if (stat === 12) return (c.resTarget || 0) > 0;       // Debuff Resistance target
      if (stat === 7) return (c.accTarget || 0) > 0;        // Accuracy target
      if (stat === 1) return (c.reqPierce || 0) > 0;        // Piercing target
      if (stat === 6) return (c.reqMeter || 0) > 0;         // Meter Gain target
      if (stat === 0) return (c.reqAtk || 0) > 0;           // ATK target
      if (stat === 8) return (c.reqBlock || 0) > 0;          // Block Proficiency target
      return false;
    }
    if (stat === 0) return true;                            // ATK drives damage
    if (stat === 1) return (c.pierceTarget || 0) > 0 && !c.deadeye;
    if (stat === 2) return (c.crTarget || 0) > 0 || !!c.precision;
    if (stat === 3) return (c.crTarget || 0) > 0 && !c.precision;
    if (stat === 4) return !!c.useEB;
    if (stat === 5) return (c.reqCooldown || 0) > 0;
    if (stat === 13) return (c.reqTagCooldown || 0) > 0;
    if (stat === 6) return (c.reqMeter || 0) > 0;
    if (stat === 7) return (c.reqAccuracy || 0) > 0;
    if (stat === 9) return (c.reqHp || 0) > 0;
    if (stat === 10) return (c.defTarget || 0) > 0;
    if (stat === 8) return (c.reqBlock || 0) > 0;
    return false;
  }

  window.SGM_RESULT_VIEW = { renderBars, utilityBars, statUseful };
})();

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
  // Cooldowns are totals (base reduction included), so their ceiling is 100%.
  function utilityBars(result, config, { cooldownBase = 0, tagCooldownBase = 0 } = {}) {
    return [
      ['特招冷却', result.cooldownPct, config.reqCooldown, 100, cooldownBase],
      ['换人冷却', result.tagCooldownPct, config.reqTagCooldown, 100, tagCooldownBase],
      ['准度', result.accuracyPct, config.reqAccuracy, 50, 0],
      ['充条率', result.meterPct, config.reqMeter, 100, 0],
      ['生命', result.hpPct ?? 0, config.reqHp ?? 0, null, 0],
    ].map(([label, value, target, cap, base]) => ({
      label, value, target, cap, base, changed: value > base + .001,
    })).filter(row => row.target > 0 || row.changed);
  }

  window.SGM_RESULT_VIEW = { renderBars, utilityBars };
})();

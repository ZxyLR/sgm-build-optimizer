/*
 * src/app-solver.js — Solver invocation, result rendering, retake ladder and shareable config links.
 * Depends on shared state/helpers from app-state.js and app-moves.js.
 */

/* --- 计算 --- */
function validateBattleInputs(precision, deadeye) {
  const defense = objective === 'defense';
  const selectors = defense ? ['#defTarget', '#resTarget', '#accTarget', '#defReqPierce', '#defReqMeter', '#defReqAtk', '#defReqBlock']
    : ['#reqCooldown', '#reqTagCooldown', '#reqAccuracy', '#reqMeter', '#reqHp', '#reqDef', '#reqBlock'];
  if (!defense && !precision && crMode === 'custom') selectors.push('#crCust');
  if (!defense && !deadeye && pieMode === 'custom') selectors.push('#pieCust');
  const invalid = selectors.map($).find(input => !input.validity.valid || !Number.isFinite(+input.value));
  if (invalid) {
    const label = invalid.getAttribute('aria-label') || invalid.labels?.[0]?.textContent.trim();
    const message = SGM_I18N.t('请检查优化目标和局内加成的数值范围。', 'Check the ranges for targets and combat bonuses.');
    throw Object.assign(new Error(label ? `${message} ${label}` : message), { field: invalid });
  }
}

function collect(options = {}) {
  const customAuto = options.customAuto === true && planMode === 'custom';
  const tree = $('#tree').checked;
  const noCritTree = $('#noCrit').checked;
  const atkMul = tree ? (noCritTree ? 1.34 : 1.5) : 1;
  const baseAtk = Math.ceil(curVariant.atk * atkMul * 12.8);
  const precision = $('#precision').checked;
  const deadeye = $('#deadeye').checked;
  const enemyDef = 50;
  const crTarget = crMode === 'full' ? 100 : crMode === 'none' ? 0 : Math.min(solverEngine.CRIT_RATE_CAP, Math.max(0, +$('#crCust').value || 0));
  const pierceTarget = pieMode === 'full' ? 50 : pieMode === 'none' ? 0 : +$('#pieCust').value;
  const ebTarget = Math.min(solverEngine.ELEMENT_CAP, Math.max(0, +$('#ebTarget').value || 0));
  const coverage = enteredCoverage();
  const mode = customAuto ? 'fixed' : planMode === 'custom' ? 'custom' : coverage.names ? 'retake' : 'fixed';
  const unifiedPlanning = mode !== 'custom';
  const moves = [...document.querySelectorAll('.mv')].flatMap((el, i) => {
    const def = MOVE_DEFS[i];
    if (def.guest && !$('#guestOn').checked) return [];
    const points = [...el.querySelectorAll('.pt')];
    // Each blank is a variable within this move's point budget.
    const pts = points.map(input => input.value === '' ? null : +input.value);
    const retake = mode === 'retake';
    // Custom auto-allocates points against the affixes the user already chose;
    // fixed/retake planning reads current affixes only for retake.
    const readAffixes = retake || customAuto;
    const cur = readAffixes ? statValues(el, '.cur') : null;
    // From-scratch planning only takes the point distribution; stats are solved.
    const locks = retake ? hardLocks(el)
      : customAuto ? cur.map(stat => stat == null ? null : stat) : [null, null, null];
    const known = readAffixes ? cur.filter(x => x != null) : [];
    if (points.some(input => !input.validity.valid) || pts.some(value => value !== null && (!Number.isSafeInteger(value) || value < 0))) {
      throw new Error(formatUI('{1}的点数须为可精确表示的非负整数。', formatUI(def.label)));
    }
    if (def.guest && pts.reduce((a, b) => a + b, 0) > 19) {
      throw new Error('支援嘉宾的点数合计最多 19 点。');
    }
    if (new Set(known).size !== known.length) throw new Error(formatUI('{1}的词条有重复。', formatUI(def.label)));
    return [{ pts, cur, locks, label: def.label, guest: !!def.guest }];
  });
  // Each point adds at most 3%, plus at most 12% in initial lines per move.
  const maximumTotal = moves.reduce((sum, move) => {
    const budget = move.guest ? 19 : Math.max(14, move.pts.reduce((a, b) => a + (b ?? 0), 0));
    return sum + 12 + 3 * budget;
  }, 0);
  if (!Number.isSafeInteger(maximumTotal)) throw new Error('招式总点数超出了可精确计算的数值范围。');
  const defense = objective === 'defense';
  const critResVal = $('#critResTarget') ? Math.min(100, Math.max(0, +$('#critResTarget').value || 0)) : 100;
  const noCritRes = $('#noCritRes').checked || critResVal <= 0;
  const reqCooldown = Math.max(0, Math.min(solverEngine.COOLDOWN_CAP, +$('#reqCooldown').value || 0));
  const reqAccuracy = Math.max(0, +$('#reqAccuracy').value || 0);
  const reqMeter = Math.max(0, Math.min(solverEngine.METER_CAP, +$('#reqMeter').value || 0));
  const reqTagCooldown = Math.max(0, Math.min(solverEngine.TAG_COOLDOWN_CAP, +$('#reqTagCooldown').value || 0));
  const reqHp = Math.max(0, +$('#reqHp').value || 0);
  const resTarget = Math.max(0, +$('#resTarget').value || 0);
  const accTarget = Math.max(0, +$('#accTarget').value || 0);
  const defReqPierce = Math.max(0, +$('#defReqPierce').value || 0);
  const defReqMeter = Math.max(0, Math.min(solverEngine.METER_CAP, +$('#defReqMeter').value || 0));
  const defReqAtk = Math.max(0, +$('#defReqAtk').value || 0);
  const reqDef = Math.max(0, Math.min(50, +$('#reqDef').value || 0));
  const reqBlock = Math.max(0, Math.min(100, +$('#reqBlock').value || 0));
  const defTarget = Math.max(0, Math.min(50, +$('#defTarget').value || 0));
  const defReqBlock = Math.max(0, Math.min(100, +$('#defReqBlock').value || 0));
  validateBattleInputs(precision, deadeye);
  return {
    objective, tree, noCritTree, baseAtk, baseHp: Math.ceil(curVariant.hp * (tree ? 1.5 : 1) * 12.8),
    enemyDef, crTarget, pierceTarget, precision, deadeye, deathMark: false, moves, variant: curVariant.cn,
    enemyPierce: 50, enemyCR: 100, enemyCD: 110,
    defTarget: defense ? defTarget : reqDef, critResTarget: defense && !noCritRes ? critResVal : 0,
    resTarget, useAccuracy: accTarget > 0, accTarget,
    reqPierce: defReqPierce, reqAtk: defReqAtk,
    reqMeter: defense ? defReqMeter : reqMeter,
    reqHp: defense ? 0 : reqHp,
    reqBlock: defense ? defReqBlock : reqBlock,
    noCritRes,
    useEB: ebTarget > 0, ebTarget, mode, unifiedPlanning, coverage:coverage.kind, crStrict: strictCritTarget(crTarget), allowOverflow: $('#allowOverflow').checked,
    maxOverflow: $('#allowOverflow').checked ? 3 : 0,
    retakeFullTargets: mode === 'retake', costMetric: $('#costMetric').value === 'slots' ? 'slots' : 'steps',
    tolerance: $('#retakeTolerance').validity.valid ? +$('#retakeTolerance').value : 1, keepGuest: $('#keepGuest').checked,
    requireRetakeTargets: true,
    combatAtk: 0, enrage: 0,
    reqCooldown, reqAccuracy, reqTagCooldown,
  };
}

function statValues(row, selector) {
  return [...row.querySelectorAll(selector)].map(sel => sel.value === '' ? null : +sel.value);
}

function hardLocks(row) {
  return [...row.querySelectorAll('.hard')].map(button => button.getAttribute('aria-pressed') === 'true');
}

let lastRetake = null;
let lastPlan = '';
let lastChart = null;
let stopRun = null;
let solverWorker = null;

function createSolverWorker() {
  // A Blob worker also works when the page is opened directly from disk.
  const source = `const { solve } = (${createSolverEngine.toString()})();
    self.onmessage = ({ data: [moves, guest, options] }) => {
      try {
        if (options.retakeFullTargets) {
          // A diagnostic problem in the optional proof must not stop the
          // existing budget ladder from completing for the same inputs.
          try {
            const proof = solve(moves, guest, { ...options, retakePhase: 'minimum' });
            self.postMessage({ phase: 'minimum', proof });
            if (proof.retakeStatus === 'infeasible') {
              self.postMessage({ result: proof });
              return;
            }
          } catch {}
        }
        self.postMessage({ result: solve(moves, guest, options) });
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        self.postMessage({ error: error.message });
      }
    };`;
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  try {
    return new Worker(url);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function disposeSolverWorker() {
  if (!solverWorker) return;
  solverWorker.terminate();
  solverWorker = null;
}

function getSolverWorker() {
  if (!solverWorker) solverWorker = createSolverWorker();
  return solverWorker;
}

/* Custom mode blanks are auto-allocated against targets in a disposable worker
   so live preview and export never block the page or collide with run(). */
function solveCustomAuto(c, signal) {
  const normal = c.moves.filter(move => !move.guest);
  const guest = c.moves.find(move => move.guest) || null;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      return;
    }
    let worker;
    try {
      worker = createSolverWorker();
    } catch (error) {
      reject(error);
      return;
    }
    let settled = false;
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
      try { worker.terminate(); } catch {}
    };
    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    worker.onmessage = ({ data }) => {
      if (settled) return;
      if (data.phase === 'minimum') return;
      settled = true;
      cleanup();
      if (data.error) reject(new Error(data.error));
      else resolve(data.result);
    };
    worker.onerror = event => {
      event.preventDefault();
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(SGM_I18N?.t('后台计算失败，请检查参数后重试。', 'Background calculation failed. Check the inputs and try again.')));
    };
    worker.postMessage([normal, guest, c]);
  });
}

function knownCostLabel(cost, metric) {
  return SGM_I18N.translateText(metric === 'slots' ? `已录入词条需改动 ${cost} 格` : `已录入词条需重洗 ${cost} 步`);
}
function minimumCostLabel(cost, metric) {
  return formatUI(metric === 'slots' ? '已录入词条最少改动 {1} 格' : '已录入词条最少重洗 {1} 步', cost);
}
function planCostLabel(c, r) {
  if (c.coverage === 'partial') return knownCostLabel(r.cost, c.costMetric);
  return formatUI(c.costMetric === 'slots' ? '变动 {1} 处' : '重洗 {0} 步（含中转）', r.cost);
}
function renderRetakeMinimum(element, proof, coverage) {
  const valid = proof?.retakeStatus === 'optimal' && Number.isSafeInteger(proof.minimumCost) &&
    proof.minimumCost >= 0 && proof.minimumPlan?.feasible === true &&
    proof.minimumPlan.cost === proof.minimumCost;
  element.replaceChildren();
  element.hidden = !valid;
  if (!valid) { delete element.dataset.cost; delete element.dataset.costScope; return; }
  const entered = coverage === 'partial' || proof.costScope === 'entered';
  element.dataset.costScope = entered ? 'entered' : 'complete';
  const label = proof.costMetric === 'slots' ? '最少改动格数' : '最少重洗步数（含中转）';
  if (entered) element.append(textElement('strong', minimumCostLabel(proof.minimumCost, proof.costMetric)));
  else element.append(textElement('span', label), document.createTextNode(' · '),
    textElement('strong', fmt(proof.minimumCost)));
  element.dataset.cost = String(proof.minimumCost);
  if (proof.overflowFallback) element.append(document.createTextNode(' · '),
    textElement('span', '当前锁定/点数无法将溢出控制在 3% 内，已自动放宽上限限制。'));
}

// A completed search can have a useful explanation without an actionable plan.
// Keep that explanation reachable, but never offer actions on a stale plan.
function syncResultActions() {
  const out = $('#out');
  const stale = out.classList.contains('stale');
  const previewBusy = typeof customPreviewBusy !== 'undefined' && customPreviewBusy;
  const busy = !!stopRun || (planMode === 'custom' && (customPreviewTimer !== null || previewBusy));
  const state = busy ? 'busy' : stale ? 'stale' : lastChart ? 'ready'
    : out.style.display === 'block' ? 'blocked' : 'empty';
  const ready = state === 'ready';
  out.setAttribute('aria-busy', String(busy));
  $('#copyPlan').disabled = $('#exportPng').disabled = !ready;
  $('#saveResult').disabled = !ready || lastChart.c.mode === 'custom' || !lastChart.r.feasible;
  $('#adoptPlan').disabled = !ready || !lastRetake?.selectedPlan;
  $('#fineTunePlan').disabled = true;
  let edit = $('#editResultTargets');
  if (state === 'blocked') {
    if (!edit) {
      edit = document.createElement('button');
      edit.type = 'button';
      edit.id = 'editResultTargets';
      edit.className = 'action';
      edit.dataset.i18nSkip = '';
      edit.addEventListener('click', () => focusSetting($('#allowOverflow')));
      $('#resultNotice').append(document.createTextNode(' '), edit);
    }
    edit.textContent = workflowLabel('targets');
  } else edit?.remove();
  syncUnifiedState();
}

// Navigate to the single-page settings sheet only after an explicit submit,
// never while the user is still typing in a live custom preview.
function focusSetting(field) {
  if (!field || $('#optimizerView').hidden) return;
  if (mobileLayout.matches) {
    if ($('#resultsSheet').open) $('#resultsSheet').close();
    if ($('#presetsSheet').open) $('#presetsSheet').close();
    $('#openSettings').click();
  }
  field.focus({ preventScroll: true });
  field.scrollIntoView({ block: 'center' });
  if (!field.validity.valid) field.reportValidity();
}

function invalidateResult(validationMessage) {
  stopRun?.();
  renderRetakeMinimum($('#retakeMinimum'), null);
  const out = $('#out');
  if (!lastPlan && !lastRetake && !out.dataset.fixedStatus) return;
  if (out.classList.contains('stale') && !validationMessage) return;
  out.classList.add('stale');
  if (lastRetake || lastChart) {
    // A prior allocation is not evidence under the edited constraints.
    if (lastRetake) $('#outTitle').textContent = lastRetake.c.coverage === 'partial' ? '推荐分配' : '改动性价比阶梯';
    $('#retakeResults').dataset.status = 'stale';
    $('#retakeResults').classList.add('hidden');
    for (const id of ['resultAllocation','resultStats','resultSummary','resultConditions']) $('#'+id).classList.add('hidden');
    $('#outTag').dataset.feasible = 'unknown';
  }
  $('#outTag').textContent = validationMessage
    ? SGM_I18N.t('输入有误，预览未更新', 'Invalid input · preview not updated')
    : '参数已更新，请重新计算';
  $('#resultNotice').textContent = validationMessage || '参数已更新，请重新计算。';
  $('#fineTunePlan').disabled = true;
  $('#fineTunePlan').classList.add('hidden');
  lastChart = null;
  $('#planStatus').textContent = '';
  syncResultActions();
}

function revealSolverResult() {
  if ($('#optimizerView').hidden || document.querySelector('dialog[open]')) return;
  if (mobileLayout.matches) {
    blurActiveField();
    $('#calcBtn').focus({ preventScroll: true });
    $('#resultsSheetContent').scrollTop = 0;
    $('#resultsSheet').showModal();
  } else {
    const heading = $('#outHeading');
    const top = heading.getBoundingClientRect().top;
    if (document.activeElement === document.body || $('#workflowActions').contains(document.activeElement)) {
      heading.focus({ preventScroll: true });
    }
    if (top < 0 || top > window.innerHeight * 0.5) {
      const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
      $('#out').scrollIntoView({ behavior, block: 'start' });
    }
  }
}

// No exportable near misses when full CR is a hard requirement. A worker
// failure is explicitly unknown; only a completed exhaustive search can say no.
function renderFixedStop(c, state, message) {
  lastPlan = ''; lastChart = lastRetake = null;
  const out = $('#out'), tag = $('#outTag');
  out.style.display = 'block';
  out.classList.remove('hidden', 'stale');
  out.dataset.resultKind = c.objective; delete out.dataset.costScope; out.dataset.fixedStatus = state;
  $('#outTitle').textContent = '最优分配';
  tag.dataset.feasible = state === 'unknown' ? 'unknown' : 'no';
  tag.textContent = state === 'unknown' ? '—' : '无达标方案';
  $('#resultNotice').replaceChildren(textElement('span', message));
  for (const id of ['resultAllocation','resultStats','resultSummary','resultConditions','retakeResults','fineTunePlan','adoptPlan']) {
    $('#'+id).classList.add('hidden');
  }
  for (const id of ['planBox','barsBox','warnBox','noteBox','ladder','retakeHint','planStatus']) $('#'+id).replaceChildren();
  syncResultActions();
}

function run() {
  const status = $('#status');
  const btn = $('#calcBtn');
  if (planMode === 'custom') { scheduleCustomLivePreview(); return; }
  if (btn.disabled) return;
  status.textContent = '';
  renderRetakeMinimum($('#retakeMinimum'), null);
  let c;
  try {
    c = collect();
  } catch (error) {
    invalidateResult(error.message);
    status.textContent = error.message;
    focusSetting(error.field);
    return;
  }
  const normal = c.moves.filter(m => !m.guest);
  const guest = c.moves.find(m => m.guest);
  btn.disabled = true;
  btn.textContent = '计算中…';
  $('#cancelCalc').classList.remove('hidden');
  $('#planStatus').textContent = '';
  const started = performance.now();
  const hasUtility = c.objective === 'defense'
    ? c.accTarget > 0 || c.reqPierce > 0 || c.reqMeter > 0 || c.reqAtk > 0 || c.reqBlock > 0
    : c.reqCooldown > 0 || c.reqAccuracy > 0 || c.reqMeter > 0 || c.reqTagCooldown > 0 || c.reqHp > 0 || c.defTarget > 0 || c.reqBlock > 0;
  if (hasUtility) status.textContent = '正在搜索满足额外属性要求的方案，请稍候…';
  const progressTimer = setInterval(() => {
    if (!btn.disabled) return;
    const seconds = Math.floor((performance.now() - started) / 1000);
    btn.textContent = `计算中… ${seconds}s`;
  }, 500);

  let worker;
  let hardTimer = null;
  let minimumProof = null;
  function cancel(keepWorker = false) {
    stopRun = null;
    renderRetakeMinimum($('#retakeWorkingMinimum'), null);
    clearInterval(progressTimer);
    if (hardTimer) { clearTimeout(hardTimer); hardTimer = null; }
    if (!keepWorker) disposeSolverWorker();
    btn.disabled = false;
    syncResultActions();
    $('#cancelCalc').classList.add('hidden');
  }
  stopRun = cancel;
  syncResultActions();
  function finish(result, error) {
    if (stopRun !== cancel) return;
    cancel(!!result);
    status.textContent = '';
    if (error && /Map maximum size exceeded/i.test(error)) {
      error = SGM_I18N?.t(
        '搜索数据量超出浏览器上限，已停止。请减少已选词条或锁定数量后重试。',
        'The search exceeded the browser limit and was stopped. Reduce selected or locked stats and try again.'
      ) || error;
    }
    if (c.retakeFullTargets) {
      // A search cap is not an impossibility proof; the localized unknown
      // state explains it without displaying an internal worker error token.
      lastRetake = { result: result || { retakeStatus: 'unknown' }, c,
        error, minimumProof };
      renderRetake();
    } else if (result?.fixedStatus === 'full-crit-infeasible' || result?.fixedStatus === 'no-capped-plan') {
      renderFixedStop(c, result.fixedStatus, result.fixedStatus === 'no-capped-plan'
        ? '当前条件无法在不溢出的范围内配装。' : '无法同时满足满暴与当前配装条件。');
    } else if (!result || result.feasible !== true || !Array.isArray(result.plan)) {
      const unknown = !!error || result?.fixedStatus === 'unknown' || result?.retakeStatus === 'unknown';
      renderFixedStop(c, unknown ? 'unknown' : 'infeasible', error || (unknown
        ? '搜索未完成，无法确定最少重洗步数。' : '当前点数与锁定条件下，无法同时满足所有目标。'));
      revealSolverResult();
      return;
    } else if (result) {
      lastRetake = null;
      $('#retakeResults').classList.add('hidden');
      $('#adoptPlan').classList.add('hidden');
      render(result, c);
    } else status.textContent = error || '没有符合槽位约束的配装。';
    revealSolverResult();
  }

  try {
    worker = getSolverWorker();
    worker.onmessage = ({ data }) => {
      if (stopRun !== cancel) return;
      if (data.phase === 'minimum') {
        minimumProof = data.proof;
        renderRetakeMinimum($('#retakeWorkingMinimum'), minimumProof, c.coverage);
        return;
      }
      finish(data.result, data.error);
    };
    worker.onerror = event => {
      event.preventDefault();
      disposeSolverWorker();
      finish(null, SGM_I18N?.t('后台计算失败，请检查参数后重试。', 'Background calculation failed. Check the inputs and try again.'));
    };
    worker.postMessage([normal, guest, c]);
    // The solver is synchronous inside the worker. If a pathological search
    // ignores the memo caps and runs far too long, fail with an actionable
    // message instead of leaving the mobile button stuck on “计算中…” forever.
    hardTimer = setTimeout(() => {
      if (!btn.disabled) return;
      disposeSolverWorker();
      finish(null, SGM_I18N?.t(
        '计算超时：已选词条或锁定数量过多。请减少后重试。',
        'Calculation timed out: too many selected or locked stats. Reduce them and try again.'
      ));
    }, 60_000);
  } catch {
    disposeSolverWorker();
    finish(null, '无法启动后台计算，请使用支持 Web Worker 的浏览器。');
  }
}

function showPlanChanges(onlyChanges) {
  const toggle = $('#togglePlanRows');
  $('#planBox').classList.toggle('changes-only', onlyChanges);
  toggle.setAttribute('aria-expanded', String(!onlyChanges));
  toggle.textContent = formatUI(onlyChanges ? '查看完整配装' : '只看改动');
}
$('#togglePlanRows').addEventListener('click', () => showPlanChanges($('#togglePlanRows').getAttribute('aria-expanded') === 'true'));

function syncDiffSummary(plan, c, proof, options) {
  const changedChips = [...document.querySelectorAll('#planBox .chip.diff-changed')];
  $('#togglePlanRows').hidden = !changedChips.length;
  showPlanChanges(changedChips.length > 0);
  const changedRows = new Set(changedChips.map(chip => chip.closest('.prow')).filter(Boolean));
  const minimum = Number.isSafeInteger(proof?.minimumCost) ? proof.minimumCost
    : Number.isSafeInteger(options?.[0]?.cost) ? options[0].cost
      : Number.isSafeInteger(plan?.cost) ? plan.cost : 0;
  const planCost = Number.isSafeInteger(plan?.cost) ? plan.cost : minimum;
  const slots = c.costMetric === 'slots';
  const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  set('diffSummaryChanges', formatUI('{1} 处词条变化', changedChips.length));
  set('diffSummaryRows', formatUI('涉及 {1} 个招式', changedRows.size));
  set('diffSummaryMin', planCost > minimum
    ? formatUI(slots ? '当前方案 {1} 处（最少 {2} 处）' : '当前方案 {1} 步（最少 {2} 步）', planCost, minimum)
    : formatUI(slots ? '最少 {1} 处' : '最少 {1} 步', minimum));
  const legend = document.querySelector('.diff-legend');
  if (legend) legend.hidden = changedChips.length === 0;
}

// Restore ranking damage/EHP by the old retake-budget ladder, but never
// render, recommend or export a result that does not meet all targets.
function renderRetake(selectedCost) {
  const { result, c, error, minimumProof } = lastRetake;
  const out = $('#out');
  const score = p => p.ehp ?? p.damage;
  const byCost = new Map();
  // Even if scoring the optional ladder times out, a certified full-target
  // witness from the first worker phase can still be rendered and exported.
  const plans = [...(result.tiers || [])];
  if (minimumProof?.retakeStatus === 'optimal' && minimumProof.minimumPlan?.feasible === true &&
      (!plans.length || !!result.overflowFallback === !!minimumProof.overflowFallback)) plans.push({ ...minimumProof.minimumPlan, objectiveCertified: false });
  for (const plan of plans) {
    if (plan?.feasible !== true || !Number.isSafeInteger(plan.cost) || plan.cost < 0 || !Number.isFinite(score(plan))) continue;
    if (!byCost.has(plan.cost) || score(plan) > score(byCost.get(plan.cost))) byCost.set(plan.cost,plan);
  }
  const options = [...byCost.values()].sort((a,b)=>a.cost-b.cost);
  const peak = options.length ? Math.max(...options.map(score)) : 0;
  const input = $('#retakeTolerance');
  const tolerance = input.validity.valid ? +input.value : c.tolerance;
  // Recommend the best objective tier within tolerance in every coverage
  // state. Partial input still uses the full feasible ladder, so defaulting to
  // options[0] silently hid the strongest plan behind a click on the ladder.
  const recommended = options.find(p=>score(p)>=peak*(1-tolerance/100)-1e-7) || options.at(-1);
  const plan = byCost.get(selectedCost) || recommended;
  lastRetake.selectedPlan = plan ?? null;
  const title = $('#outTitle');
  const tag = $('#outTag');
  const notice = $('#resultNotice');
  // An exact proof is independent from the damage/EHP ladder. It remains
  // useful if the latter times out but must not certify a partial-input estimate.
  const proof = minimumProof?.retakeStatus === 'optimal' &&
    (!plan || ((!result.tiers?.length || !!result.overflowFallback === !!minimumProof.overflowFallback) && options[0].cost === minimumProof.minimumCost))
    ? minimumProof : null;
  renderRetakeMinimum($('#retakeMinimum'), proof, c.coverage);
  const status = plan ? 'optimal' : result.retakeStatus === 'infeasible' ? 'infeasible' : 'unknown';
  out.dataset.costScope = c.coverage === 'partial' ? 'entered' : 'complete';
  $('#retakeResults').dataset.status = status;
  if (!plan) {
    $('#retakeResults').classList.add('hidden');
    $('#ladder').replaceChildren();
    lastPlan = '';
    lastChart = null;
    out.style.display = 'block';
    out.classList.remove('hidden','stale');
    out.dataset.resultKind = 'retake';
    title.textContent = c.coverage === 'partial' ? '推荐分配' : '改动性价比阶梯';
    const impossible = status === 'infeasible';
    tag.textContent = impossible ? '无达标方案' : '—';
    tag.dataset.feasible = impossible ? 'no' : 'unknown';
    const message = impossible ? '当前点数与锁定条件下，无法同时满足所有目标。'
      : proof ? '阶梯搜索未完成。' : '搜索未完成，无法确定最少重洗步数。';
    notice.replaceChildren(textElement('span', message));
    if (error) notice.append(document.createTextNode(' '), textElement('span', error));
    for (const id of ['resultAllocation','resultStats','resultSummary','resultConditions']) $('#'+id).classList.add('hidden');
    for (const id of ['planBox','barsBox','warnBox','noteBox','retakeHint','planStatus']) $('#'+id).replaceChildren();
    $('#fineTunePlan').classList.add('hidden');
    $('#adoptPlan').classList.add('hidden');
    syncResultActions();
    return;
  }
  render((result.overflowFallback || (!result.tiers?.length && proof?.overflowFallback)) ? {...plan, overflowFallback:true} : plan, c);
  syncDiffSummary(plan, c, proof, options);
  const unit = c.costMetric === 'slots' ? '处' : '步';
  // No infeasible baseline or disabled near-miss options in this list.
  $('#ladder').replaceChildren(...options.map(candidate => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'action';
    button.dataset.cost = String(candidate.cost);
    button.setAttribute('aria-pressed',String(candidate === plan));
    const cost = textElement('span', String(candidate.cost)+' '+formatUI(unit));
    button.append(cost);
    if (candidate === recommended) {
      button.classList.add('on');
      button.append(document.createTextNode(' · '),textElement('small','推荐'));
    }
    return button;
  }));
  $('#retakeResults').classList.remove('hidden');
  $('#ladder').hidden = c.coverage === 'partial' && options.length <= 1;
  const baseline = result.baseline?.feasible === true && !result.incomplete && plan.cost === 0;
  const minimum = Number.isSafeInteger(proof?.minimumCost) ? proof.minimumCost
    : Number.isSafeInteger(options[0]?.cost) ? options[0].cost : plan.cost;
  const extraCost = plan.cost - minimum;
  $('#retakeHint').textContent = c.coverage === 'partial'
    ? (extraCost > 0
      ? formatUI(c.costMetric === 'slots' ? '当前方案比最少改动多 {1} 格，换取更高属性收益。' : '当前方案比最少重洗多 {1} 步，换取更高属性收益。', extraCost)
      : '')
    : baseline ? '当前配装已满足所有目标，无需重洗。'
      : c.costMetric === 'steps' ? '每次重洗计一步，互换所需的中转也计入。' : '';
  $('#adoptPlan').classList.toggle('hidden', baseline);
}

function importPlanToSlots(plan, clearLocks = false) {
  const rows = [...document.querySelectorAll('.mv')];
  const arrs = plan.guest ? [...plan.plan, plan.guest.arr] : plan.plan;
  arrs.forEach((arr, i) => {
    const row = rows[i];
    if (!row) return;
    row.querySelectorAll('.slot-input').forEach((slot, j) => {
      const cur = slot.querySelector('.cur');
      const lock = slot.querySelector('.hard');
      const stat = arr?.[j]?.[0];
      const points = arr?.[j]?.[1];
      if (cur) cur.value = STAT_IDS.includes(stat) ? String(stat) : '';
      const input = slot.querySelector('.pt');
      if (input && Number.isSafeInteger(points) && points >= 0) input.value = points;
      if (lock) {
        lock.disabled = !cur || cur.value === '';
        if (clearLocks) setHardLock(lock, false);
      }
    });
    syncMoveRowState(row);
    row.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

function adoptRetake() {
  if (!lastRetake || $('#out').classList.contains('stale')) return;
  const { selectedPlan:plan, c } = lastRetake;
  if (plan?.feasible !== true) return;
  if ($('#resultsSheet').open) $('#resultsSheet').close();
  importPlanToSlots(plan);
  invalidateResult();
  run();
  $('#status').textContent = formatUI('已将 {1} 的所选方案设为当前配装。', SGM_I18N.variantName(curVariant));
}

function equippedMoveId(index, isGuest) {
  if (!curVariant) return null;
  if (guideStatus === 'idle' || guideStatus === 'loading') return null;
  const state = ensureLoadout(curVariant);
  const group = state.groups[Math.max(0, Math.min(state.active ?? 0, state.groups.length - 1))];
  if (!group) return null;
  const id = isGuest ? group.guest : group.slots?.[index];
  return id && guideMoves[id] ? id : null;
}

function equippedMoveLabel(index, isGuest) {
  const id = equippedMoveId(index, isGuest);
  if (!id) return '';
  return isGuest ? guestDisplayName(id) : SGM_I18N.moveName({id, ...guideMoves[id]});
}

function setPlanRowIndex(idxEl, label, moveName) {
  const slot = textElement('span', label, 'idx-slot');
  idxEl.replaceChildren(slot);
  if (!moveName) return;
  const number = label.match(/^技能\s*(\d+)$/)?.[1];
  if (number) {
    const compact = textElement('span', number, 'idx-num mobile-only');
    compact.setAttribute('aria-hidden', 'true');
    slot.classList.add('has-move-number');
    idxEl.append(compact);
  }
  const name = textElement('small', moveName, 'idx-move');
  name.dataset.i18nSkip = '';
  idxEl.append(name);
}

function syncPlanMoveLabels() {
  const box = $('#planBox');
  if (!box) return;
  for (const row of box.querySelectorAll('.prow')) {
    const isGuest = row.dataset.guest === '1';
    const idx = Number(row.dataset.slotIndex);
    const baseLabel = row.dataset.slotLabel || '';
    const idxEl = row.querySelector('.idx');
    const moveId = equippedMoveId(idx, isGuest);
    if (idxEl) setPlanRowIndex(idxEl, baseLabel, equippedMoveLabel(idx, isGuest));
    renderMoveBadgeCanvas(row.querySelector('.prow-frame'), moveId, isGuest, 40);
  }
}

// Interpolate by ID before joining the share text: a whole-plan search and
// replace can change an official name or mistake repeated names for one another.
function planHeading(key, c, r) {
  const title = c.coverage === 'partial' || r.objectiveCertified === false ? '推荐分配' : PLAN_NAMES[c.mode];
  return formatUI(key, SGM_I18N.variantName(curVariant), formatUI(title));
}

function targetStats(rows) {
  return rows.filter(([, value]) => value > 0)
    .map(([stat, value]) => formatUI(stat) + ' ≥' + fmt1(value) + '%').join(' · ');
}

function render(r, c) {
  const out = $('#out');
  out.style.display = 'block';
  out.classList.remove('hidden','stale');
  delete out.dataset.fixedStatus;
  for (const id of ['resultAllocation','resultStats','resultSummary','resultConditions']) $('#'+id).classList.remove('hidden');
  $('#resultNotice').textContent = '';
  $('#saveResult').hidden = c.mode === 'custom';
  $('#fineTunePlan').disabled = true;
  lastChart = { r, c, variant: curVariant };
  syncResultActions();
  const retake = c.mode === 'retake';
  $('#fineTunePlan').classList.add('hidden');
  const defense = c.objective === 'defense';
  $('#primaryResultLabel').textContent = defense ? '最终生命 HP' : '局内攻击 ATK';
  if (defense) $('#scoreResultLabel').textContent = '有效生命值 EHP';
  $('#scoreTile').hidden = !defense;
  $('#outTitle').textContent = c.coverage === 'partial' || r.objectiveCertified === false ? '推荐分配' : retake ? '改动性价比阶梯' : defense ? '最佳防御分配' : '最优分配';
  if (retake) out.dataset.costScope = c.coverage === 'partial' ? 'entered' : 'complete';
  else delete out.dataset.costScope;
  out.dataset.resultKind = c.mode === 'custom' ? 'custom' : retake ? 'retake' : defense ? 'defense' : 'attack';
  // 最优配点（含重洗阶梯）不展示局内攻击力：对用户决策无帮助；防御保留 HP/EHP，自定义保留实时面板数值。
  out.dataset.resultSummary = !defense && c.mode !== 'custom' ? 'hidden' : 'shown';
  $('#outTag').dataset.feasible = r.feasible ? 'yes' : 'no';
  const metFullCritOnly = !defense && !retake && c.mode !== 'custom' && !c.precision &&
    c.crTarget === 100 && r.crPct >= 100 && !c.deadeye && c.enemyDef > 0 &&
    r.piercePct < Math.min(c.pierceTarget, 50);
  $('#outTag').textContent = r.fixedStatus === 'below-full-crit' ? '未达满暴'
    : r.feasible && metFullCritOnly ? '已达满暴' : r.feasible ? '已满足配装目标' : '配装目标未同时达成';
  const planBox = $('#planBox');
  planBox.innerHTML = '';
  $('#togglePlanRows').hidden = true;
  planBox.classList.remove('changes-only');
  if (!retake) $('#adoptPlan').classList.add('hidden');
  const rows = r.plan.map((arr, i) => ({ ...c.moves[i], slotIndex: i, arr }));
  if (r.guest) rows.push({ ...c.moves.find(m => m.guest), slotIndex: -1, arr: r.guest.arr });
  const allocationMeta = $('#allocationMeta');
  if (allocationMeta) {
    const totalPoints = rows.reduce((sum, row) => sum + row.arr.reduce((rowSum, [, points]) => rowSum + (Number.isFinite(points) ? points : 0), 0), 0);
    allocationMeta.textContent = formatUI('{1} 个招式 · {2} 点', rows.length, totalPoints);
  }
  const diffLegend = document.querySelector('.diff-legend');
  if (diffLegend) diffLegend.hidden = true;
  const shareRows = [];
  const overflow = [];
  for (const row of rows) {
    const el = document.createElement('div');
    el.className = 'prow';
    el.dataset.slotIndex = String(row.slotIndex);
    el.dataset.guest = row.guest ? '1' : '0';
    el.dataset.slotLabel = row.label;
    const chips = row.arr.map(([stat, pts], i) => {
      const locked = retake && row.cur[i] != null && (row.locks[i] || (row.guest && c.keepGuest));
      const pct = linePercent(stat, pts, row.guest);
      const value = pct == null ? '' : ` · ${pct}%`;
      const old = retake ? row.cur[i] : null;
      const changed = retake && old != null && old !== stat;
      const fill = c.coverage === 'partial' && (old == null || row.pts[i] == null);
      const origin = changed ? `${formatUI(STAT_NAME[old])} → ` : '';
      const text = `${origin}${formatUI(STAT_NAME[stat])} ${pts}${value}${locked ? formatUI('（锁）') : ''}`;
      const style = changed ? ' diff-changed' : fill ? ' diff-fill' : retake ? ' diff-muted' : '';
      const wasted = c.mode !== 'custom' && !window.SGM_RESULT_VIEW.statUseful(stat, c);
      return { stat, old, pts, pct, percentage: value ? value.slice(3) : '', origin, locked, fill, text, style, wasted };
    });
    for (const chip of chips) if (chip.wasted) overflow.push({ stat: chip.stat, pts: chip.pts, pct: chip.pct });
    const label = row.label;
    const moveId = equippedMoveId(row.slotIndex, !!row.guest);
    const moveName = equippedMoveLabel(row.slotIndex, !!row.guest);
    const cycles = retake ? retakeChanges(row.cur, row.arr).cycles : 0;
    const note = cycles ? formatUI('含互换 · 需中转 +{1} 步', cycles) : '';
    const shareDetail = `${chips.map(chip => chip.text).join(' / ')}${note ? `（${note}）` : ''}`;
    shareRows.push(() => {
      const name = equippedMoveLabel(row.slotIndex, !!row.guest);
      const slot = formatUI(label);
      if (SGM_I18N.lang === 'zh') return `${name ? `${slot}（${name}）` : slot}　${shareDetail}`;
      return `${slot}${name ? ` (${name})` : ''}: ${shareDetail}`;
    });
    const frameCanvas = document.createElement('canvas');
    frameCanvas.className = 'prow-frame';
    frameCanvas.width = 80;
    frameCanvas.height = 80;
    frameCanvas.setAttribute('aria-hidden', 'true');
    const idxEl = document.createElement('div');
    idxEl.className = 'idx';
    setPlanRowIndex(idxEl, label, moveName);
    const chipsEl = document.createElement('div');
    chipsEl.className = 'chips';
    for (const { stat, old, pts, percentage, origin, locked, fill, style, wasted } of chips) {
      const chip = document.createElement('span');
      chip.className = `chip${style}${wasted ? ' diff-over' : ''}`;
      if (fill) chip.dataset.recommended = '';
      const swatch = document.createElement('i');
      swatch.style.background = STAT_COLOR[stat];
      swatch.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.className = 'chip-label';
      if (origin) {
        label.append(textElement('span', formatUI(STAT_NAME[old]), 'chip-origin'));
        label.append(textElement('span', '→', 'chip-arrow'));
      }
      label.append(textElement('span', STAT_NAME[stat], 'chip-stat'));
      const measure = document.createElement('span');
      measure.className = 'chip-measure';
      const points = textElement('span', String(pts), 'chip-points');
      points.append(document.createTextNode(' '), textElement('span', '点', 'chip-unit'));
      measure.append(points);
      if (percentage) measure.append(document.createTextNode(' · '), textElement('strong', percentage, 'chip-value'));
      if (locked) measure.append(document.createTextNode(' '), textElement('small', '锁定', 'chip-lock'));
      chip.append(swatch, label, document.createTextNode(' '), measure);
      chipsEl.append(chip);
    }
    if (note) chipsEl.append(textElement('span', note, 'cycle-note'));
    el.replaceChildren(frameCanvas, idxEl, chipsEl);
    planBox.appendChild(el);
    renderMoveBadgeCanvas(frameCanvas, moveId, !!row.guest, 40);
  }

  if (defense) {
    renderDefense(r, c, shareRows, overflow);
    return;
  }

  const pieCapUsed = c.deadeye ? 0 : Math.min(c.pierceTarget, 50);
  const crCapUsed = c.precision ? 0 : Math.min(c.crTarget, solverEngine.CRIT_RATE_CAP);
  const bars = [
    { k: '攻击 ATK%', short: '攻击', v: r.atkPct, cap: null, color: 'var(--atk)' },
    { k: '穿透 Piercing（有效）', short: '有效穿透', v: r.effectivePierce, raw: r.piercePct, cap: pieCapUsed > 0 ? pieCapUsed : 0, color: 'var(--pie)' },
    { k: '暴击伤害 Crit DMG', short: '暴伤', v: r.cdPct, raw: r.cdPct, cap: solverEngine.CRIT_DAMAGE_CAP, color: 'var(--cd)' },
    { k: '暴击率 Crit Rate', short: '暴击率', v: r.crPct, raw: r.crPct, cap: crCapUsed > 0 ? crCapUsed : 0, color: 'var(--cr)' },
  ];
  if (c.unifiedPlanning || c.retakeFullTargets) {
    // Targets use panel values, even when the matchup grants no extra damage.
    bars[1] = { k: '穿透', v: r.piercePct, cap: 50, color: 'var(--pie)' };
  }
  if (r.ebPct > 0) {
    bars.push({ k: '元素增益 Element Bonus', v: r.ebPct, raw: r.ebRawPct ?? r.ebPct, cap: 50, color: 'var(--eb)' });
  }
  const utilityBars = window.SGM_RESULT_VIEW.utilityBars(r, c, {
    cooldownBase: solverEngine.cooldownBase(c.tree),
    tagCooldownBase: solverEngine.tagCooldownBase(c.tree),
  });
  for (const { label, value, target, cap } of utilityBars) {
    bars.push({
      k: target > 0 ? formatUI('{1}（目标 ≥{2}%）', formatUI(label), fmt1(target)) : label,
      v: value, raw: value, cap, color: 'var(--ink3)',
    });
  }
  renderBars(bars);

  $('#dmgAtk').textContent = fmt(r.finalAtk);

  const warns = [];
  if (r.overflowFallback) {
    warns.push(c.allowOverflow === false ? '当前锁定词条已超过属性上限，无法在严格不溢出条件下求解，已自动放宽上限限制。' : '当前锁定/点数无法将溢出控制在 3% 内，已自动放宽上限限制。');
  }
  if (overflow.length) warns.push(overflowWarning(overflow));
  const crTolerance = c.crTarget === 100 ? 0 : (c.retakeFullTargets || c.crStrict || c.allowOverflow) ? .001 : 3.001;
  const pieTolerance = c.retakeFullTargets || c.allowOverflow ? .001 : 3.001;
  if (pieCapUsed > 0 && ((c.unifiedPlanning || c.retakeFullTargets) ? r.piercePct : r.effectivePierce) < pieCapUsed - pieTolerance) {
    warns.push(formatUI('有效穿透 {1}%，低于 {2}% 的目标。', fmt1(r.effectivePierce), fmt1(pieCapUsed)));
  }
  if (!c.precision && c.crTarget > 0 && r.crPct < c.crTarget - crTolerance) {
    warns.push(formatUI('面板暴击率 {1}%，低于 {2}% 的目标。', fmt1(r.crPct), fmt1(c.crTarget)));
  }
  if (c.useEB && c.ebTarget > 0 && r.ebPct < c.ebTarget - .001) {
    warns.push(formatUI('元素增益 {1}%，低于 {2}% 的目标。', fmt1(r.ebPct), fmt1(c.ebTarget)));
  }
  for (const { label, value, target, cap } of utilityBars) {
    if (target > 0 && value < target - .001) {
      warns.push(formatUI('{1} {2}%，低于额外要求 {3}%。', formatUI(label), fmt1(value), fmt1(target)));
    }
    if (cap != null && value > cap + .001) {
      warns.push(formatUI('{1} {2}%，超出显示上限 {3}%，溢出部分无收益。', formatUI(label), fmt1(value), fmt1(cap)));
    }
  }
  renderResultWarnings(warns);
  const options = [
    c.precision ? formatUI('精准（必定暴击）') : formatUI('目标暴击率 {1}%{2}', fmt1(c.crTarget), c.crStrict ? formatUI('（严格）') : ''),
    c.deadeye ? formatUI('死亡之眼（无视防御）') : formatUI('目标穿透 {1}% · 对手 DEF {2}%', fmt1(pieCapUsed), fmt1(c.enemyDef)),
    c.combatAtk > 0 ? formatUI('局内 ATK +{1}%', fmt1(c.combatAtk)) : '',
    c.enrage > 0 ? formatUI('激怒 {1} 层', c.enrage) : '',
    c.useEB ? formatUI('元素增益 {1}%', fmt1(r.ebPct)) : '',
    targetStats([['特招冷却', c.reqCooldown], ['准度', c.reqAccuracy], ['充条率', c.reqMeter],
      ['换人冷却', c.reqTagCooldown], ['生命', c.reqHp], ['防御', c.defTarget], ['格挡效率', c.reqBlock]]),
  ];
  const panel = value => formatUI('（面板 {1}%）', fmt1(value));
  const showCritical = c.precision || Math.abs(r.effectiveCR - r.crPct) > .001 || (crCapUsed > 0 && r.effectiveCR > crCapUsed + .001);
  $('#noteBox').textContent = [
    c.deadeye ? formatUI('死亡之眼 · 对手有效防御 {1}%', fmt1(r.effectiveDef))
      : Math.abs(r.piercePct - r.effectivePierce) > .001 || (pieCapUsed > 0 && r.effectivePierce > pieCapUsed + .001)
        ? formatUI('有效穿透 {1}%{2}', fmt1(r.effectivePierce), panel(r.piercePct)) : '',
    showCritical ? formatUI('{1}有效暴击率 {2}%', c.precision ? formatUI('精准 ·').trimEnd() + ' ' : '', fmt1(r.effectiveCR)) : '',
    c.noCritTree && c.crTarget === 0 ? formatUI('无爆分支 · 暴击不作为目标，余点补功能词条') : '',
    c.useEB ? formatUI('元素增益 {1}%（含基础 20%）{2}', fmt1(r.ebPct), r.ebRawPct > r.ebPct + .001 ? panel(r.ebRawPct) : '') : '',
    formatUI(c.allowOverflow === false ? '严格不溢出' : '最多溢出 3%（优先最佳攻防）'),
  ].filter(Boolean).join(' · ');
  lastPlan = () => [
    planHeading('SGM 招式配装 · {1} · {2}', c, r),
    ...(retake ? [planCostLabel(c,r)] : []),
    formatUI(c.tree ? (c.noCritTree ? '满技能树（无爆分支，含 -15% 特招/换人冷却）' : '满技能树（含 -15% 特招/换人冷却）') : '无技能树'),
    options.filter(Boolean).join(' · '), ...shareRows.map(row => row()),
    formatUI('局内 ATK {1}', fmt(r.finalAtk)),
  ].join('\n');
}

function overflowWarning(items) {
  if (!items.length) return '';
  const groups = new Map();
  for (const item of items) {
    const label = item.pct == null
    ? formatUI('{1} {2}', formatUI(STAT_NAME[item.stat]), item.pts)
    : formatUI('{1} {2} +{3}%', formatUI(STAT_NAME[item.stat]), item.pts, item.pct);
    groups.set(label, (groups.get(label) || 0) + 1);
  }
  const detail = [...groups].map(([label, count]) => count > 1 ? `${label} × ${count}` : label).join('; ');
  return formatUI('当前方案存在点数溢出：{1}（对当前目标无收益）。', detail);
}

function renderResultWarnings(warnings, tradeoff) {
  const box = $('#warnBox');
  box.replaceChildren(...warnings.map(message => textElement('div', message, 'warn')));
  if (tradeoff) box.append(textElement('p', tradeoff, 'result-tradeoff'));
}

function renderBars(bars) {
  $('#barsBox').innerHTML = window.SGM_RESULT_VIEW.renderBars(bars, fmt1);
}

function renderDefense(r, c, rows, overflow = []) {
  const bars = [
    { k: '生命', v: r.hpPct, color: STAT_COLOR[GUARD.HP] },
    { k: '防御', v: r.defPct, raw: r.defRaw ?? r.defPct, cap: 50, color: STAT_COLOR[GUARD.DEF] },
  ];
  if (!c.noCritRes) bars.push({ k: '暴击抗性', v: r.critResPct, raw: r.critResPct, cap: 100, color: STAT_COLOR[GUARD.CR_RES] });
  if (c.resTarget || r.resPct) bars.push({ k: '抗性', v: r.resPct, raw: r.resRaw ?? r.resPct, cap: 50, color: STAT_COLOR[GUARD.RES] });
  if (c.accTarget > 0 || r.accPct) bars.push({ k: '准度', v: r.accPct, raw: r.accRaw ?? r.accPct, cap: 50, color: STAT_COLOR[GUARD.ACC] });
  if (c.reqPierce > 0 || (r.piercePct ?? 0) > 0) bars.push({ k: '穿透', v: r.piercePct ?? 0, raw: r.pierceRaw ?? r.piercePct ?? 0, cap: 50, color: 'var(--pie)' });
  if (c.reqMeter > 0 || (r.meterPct ?? 0) > 0) bars.push({ k: '充条率', v: Math.min(100, r.meterPct ?? 0), raw: r.meterPct ?? 0, cap: 100, color: 'var(--ink3)' });
  if (c.reqAtk > 0 || (r.atkPct ?? 0) > 0) bars.push({ k: '攻击', v: r.atkPct ?? 0, raw: r.atkPct ?? 0, cap: null, color: 'var(--atk)' });
  if ((c.reqBlock || 0) > 0 || (r.blockPct ?? 0) > 0) bars.push({ k: '格挡效率', v: r.blockRaw ?? r.blockPct ?? 0, raw: r.blockRaw ?? r.blockPct ?? 0, cap: 100, color: STAT_COLOR[8] });
  renderBars(bars);
  $('#dmgAtk').textContent = fmt(r.finalHp);
  $('#ehpValue').textContent = fmt(r.ehp);
  const warns = [];
  if (r.overflowFallback) {
    warns.push(c.allowOverflow === false ? '当前锁定词条已超过属性上限，无法在严格不溢出条件下求解，已自动放宽上限限制。' : '当前锁定/点数无法将溢出控制在 3% 内，已自动放宽上限限制。');
  }
  if (overflow.length) warns.push(overflowWarning(overflow));
  const defTol = c.allowOverflow === false && !c.retakeFullTargets ? 3.001 : .001;
  for (const [name, actual, target] of [
    ['防御', r.defPct, c.defTarget ?? 50],
    ['暴击抗性', r.critResPct, c.noCritRes ? 0 : (c.critResTarget ?? 100)],
    ['抗性', r.resPct, c.resTarget],
    ['准度', r.accPct, c.accTarget],
    ['穿透', r.piercePct ?? 0, c.reqPierce || 0],
    ['充条率', r.meterPct ?? 0, c.reqMeter || 0],
    ['攻击', r.atkPct ?? 0, c.reqAtk || 0],
    ['格挡效率', r.blockPct ?? 0, c.reqBlock || 0],
  ]) {
    if (target > 0 && actual < target - defTol) warns.push(formatUI('{1} {2}%，低于目标 {3}%。', formatUI(name), fmt1(actual), fmt1(target)));
  }
  const tradeoff = r.unconstrained && r.unconstrained.ehp > r.ehp * 1.002
    ? formatUI('放开最低词条目标后，EHP 可再提升 {1}%。', fmt1((r.unconstrained.ehp / r.ehp - 1) * 100)) : '';
  renderResultWarnings(warns, tradeoff);
  const targets = [
    formatUI('{1}（目标 ≥{2}%）', formatUI('防御'), fmt1(c.defTarget ?? 50)),
    c.noCritRes ? formatUI('不要暴击抗性')
      : formatUI('{1}（目标 ≥{2}%）', formatUI('暴击抗性'), fmt1(c.critResTarget ?? 100)),
  ].join(' · ');
  const effective = formatUI('有效防御 {1}% · 对手有效暴击率 {2}% · 技能树防御 {3}% · {4}{5}',
    fmt1(r.effectiveDef), fmt1(r.effectiveCR), r.baseDef,
    formatUI(c.allowOverflow === false ? '严格不溢出' : '最多溢出 3%（优先最佳攻防）'), '');
  $('#noteBox').textContent = targets + ' · ' + effective;
  const cost = c.mode === 'retake' ? planCostLabel(c,r) : '';
  lastPlan = () => [
    planHeading('SGM 防御配装 · {1} · {2}', c, r),
    ...(c.mode === 'retake' ? [cost] : []),
    formatUI('对手穿透 {1}% · 暴击率 {2}% · 暴伤 {3}%', fmt1(c.enemyPierce), fmt1(c.enemyCR), fmt1(c.enemyCD)),
    [targets, formatUI('抗性') + ' ≥' + fmt1(c.resTarget) + '%',
      targetStats([['准度', c.accTarget], ['穿透', c.reqPierce], ['充条率', c.reqMeter], ['攻击', c.reqAtk], ['格挡效率', c.reqBlock]])].filter(Boolean).join(' · '),
    ...rows.map(row => row()),
    formatUI('最终生命 {1} · EHP {2}', fmt(r.finalHp), fmt(r.ehp)),
  ].join('\n');
}

const DEFENSE_FIELDS = ['defTarget', 'critResTarget', 'resTarget', 'accTarget', 'defReqPierce', 'defReqMeter', 'defReqAtk', 'defReqBlock', 'noCritRes'];
const ATTACK_EFFECT_FIELDS = ['precision', 'deadeye'];
const ATTACK_REQUIREMENT_FIELDS = ['reqCooldown', 'reqAccuracy', 'reqMeter', 'reqTagCooldown', 'reqHp', 'reqDef', 'reqBlock'];
const SHARE_FIELDS = [
  'tree', 'noCrit', 'guestOn', 'crStrict', 'allowOverflow',
  'crCust', 'pieCust', 'ebTarget',
  'costMetric', 'retakeTolerance', 'keepGuest', 'requireRetakeTargets', ...DEFENSE_FIELDS, ...ATTACK_EFFECT_FIELDS,
  ...ATTACK_REQUIREMENT_FIELDS,
];

function configLink() {
  const settings = Object.fromEntries(SHARE_FIELDS.map(id => {
    const el = $('#' + id);
    return [id, el.type === 'checkbox' ? el.checked : el.tagName === 'SELECT' ? el.value : +el.value];
  }));
  settings.objective = objective;
  const slots = [...document.querySelectorAll('.mv')].map(el => [
    [...el.querySelectorAll('.pt')].map(input => input.value === '' ? null : +input.value),
    [null, null, null], statValues(el, '.cur'), hardLocks(el),
  ]);
  const url = new URL(location.href);
  url.hash = new URLSearchParams({ cfg: JSON.stringify([3, curVariant.id, crMode, pieMode, settings, slots, planMode, captureLoadout()]) });
  return url.href;
}

function restoreConfig(raw = new URLSearchParams(location.hash.slice(1)).get('cfg')) {
  if (!raw) return false;
  try {
    const cfg = JSON.parse(raw);
    if (!Array.isArray(cfg) || ![1, 2, 3].includes(cfg[0])) throw new Error();
    const [version, id, cr, pie, settings, slots, mode, loadout] = cfg;
    const variant = VARIANTS.find(v => v.id === id);
    const modes = ['full', 'none', 'custom'];
    const restoredMode = version === 1 || mode === 'free' ? 'fixed' : mode;
    const restoredTopMode = restoredMode === 'custom' ? 'custom' : 'fixed';
    if (!variant || !modes.includes(cr) || !modes.includes(pie) || !settings || !Array.isArray(slots) ||
        !PLAN_MODES.includes(restoredMode)) throw new Error();
    selectPlanMode(restoredTopMode);
    $('#charSel').value = variant.ch;
    buildVars(variant.ch, id);
    for (const field of SHARE_FIELDS) {
      const el = $('#' + field);
      if (!el) continue;
      const restoreDefault = DEFENSE_FIELDS.includes(field) || ATTACK_EFFECT_FIELDS.includes(field) ||
        ATTACK_REQUIREMENT_FIELDS.includes(field) || field === 'allowOverflow' || field === 'ebTarget';
      const value = settings[field] ?? (restoreDefault ? el.type === 'checkbox' ? el.defaultChecked : +el.defaultValue : undefined);
      if (el.type === 'checkbox') {
        if (typeof value === 'boolean') el.checked = value;
      } else if (el.tagName === 'SELECT') {
        if ([...el.options].some(option => option.value === value)) el.value = value;
      } else if (typeof value === 'number' && Number.isFinite(value) && value >= +el.min &&
          (!el.max || value <= +el.max)) el.value = value;
    }
    // Old links stored the accuracy opt-out in a checkbox. The new single
    // accuracy field must not silently inherit the old 50% default.
    if (settings.useAccuracy === false) {
      const accTarget = $('#accTarget');
      if (accTarget) accTarget.value = '0';
    }
    document.querySelectorAll('.mv').forEach((el, i) => {
      const slot = slots[i];
      if (!Array.isArray(slot) || !Array.isArray(slot[0]) || !Array.isArray(slot[1])) return;
      el.querySelectorAll('.pt').forEach((input, j) => {
        const value = slot[0][j];
        if (value === null) input.value = '';
        else if (Number.isSafeInteger(value) && value >= 0 && (!input.max || value <= +input.max)) input.value = value;
      });
      el.querySelectorAll('.slot-input').forEach((group, j) => {
        const value = version >= 2 ? slot[2]?.[j] : null;
        const current = group.querySelector('.cur');
        const lock = group.querySelector('.hard');
        current.value = STAT_IDS.includes(value) ? value : '';
        lock.disabled = current.value === '';
        setHardLock(lock, !lock.disabled && slot[3]?.[j] === true);
      });
      syncMoveRowState(el);
      el.dispatchEvent(new Event('change'));
    });
    const restoredObjective = settings.objective === 'defense' ? 'defense' : 'attack';
    $(`#objectiveSeg button[data-v="${restoredObjective}"]`).click();
    $(`#crSeg button[data-v="${cr}"]`).click();
    $(`#pieSeg button[data-v="${pie}"]`).click();
    updateBase();
    restoreLoadout(loadout);
    if (planMode === 'custom') scheduleCustomLivePreview();
    return true;
  } catch {
    $('#status').textContent = '配置链接无效，当前使用默认设置。';
    return false;
  }
}

async function copy(text, label, status = $('#status')) {
  const localized = SGM_I18N?.lang !== 'zh';
  // URLs and assembled localized plans must reach the clipboard verbatim.
  const shownLabel = localized ? SGM_I18N.translateText(label) : label;
  const copiedText = localized ? SGM_I18N.translateText('已复制。') : '已复制。';
  const manualText = localized ? SGM_I18N.translateText('请手动复制以下内容。') : '请手动复制以下内容。';
  try {
    if (!navigator.clipboard?.writeText) throw new Error();
    await navigator.clipboard.writeText(text);
    status.textContent = localized ? `${shownLabel}: ${copiedText}` : `${label}已复制。`;
  } catch {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('aria-label', shownLabel);
    field.style.cssText = 'position:fixed;left:12px;top:12px;width:20px;height:20px;opacity:0;';
    (status.closest('dialog[open]') || document.body).append(field);
    field.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch {}
    if (copied) {
      field.remove();
      status.textContent = localized ? `${shownLabel}: ${copiedText}` : `${label}已复制。`;
    } else {
      field.style.cssText = 'width:100%;min-height:7em;';
      status.replaceChildren(manualText, field);
      field.select();
    }
  }
}


$('#ladder').addEventListener('click', event => {
  const tier = event.target.closest('button[data-cost]');
  if (tier && lastRetake && !$('#out').classList.contains('stale')) {
    const cost = +tier.dataset.cost;
    renderRetake(cost);
    $('#ladder button[aria-pressed=true]')?.focus({preventScroll:true});
  }
});
$('#retakeTolerance').addEventListener('input', () => {
  if (lastRetake && !$('#out').classList.contains('stale')) renderRetake();
});
$('#adoptPlan').addEventListener('click', adoptRetake);

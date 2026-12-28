/*
 * src/app.js — Optimizer bootstrap orchestrator.
 * Loaded after the app-* modules; runs initial variant setup, restores shared links/drafts
 * and performs the startup sync calls in the original order.
 */

setupTargetActions();
selectPlanMode('fixed');

/* --- 初始化 --- */
const lastVariantId = (() => {
  try { return sessionStorage.getItem('sgm_last_variant'); } catch { return null; }
})();
const requestedVariant = mpVariantsById.get(new URLSearchParams(location.search).get('variant'));
const requestedCustomPlan = new URLSearchParams(location.search).get('mode') === 'custom';
const initialVariant = requestedVariant || mpVariantsById.get(lastVariantId) || mpVariantsById.get('unholy') || VARIANTS[0];
buildChars();
$('#charSel').value = initialVariant.ch;
buildVars(initialVariant.ch, initialVariant.id);
buildMoves();
setupMobileWorkspace();
renderMoveLoadouts();
window.preloadSkillFrames?.();
if (guideStatus === 'idle') loadGuides();
setupIntroGuide();
showLocationView();
SGM_I18N?.registerMoves(SAMPLE_MOVES);
$('#charSel').addEventListener('change', e => buildVars(e.target.value));
$('#varSel').addEventListener('change', onVariantChange);
$('#tree').addEventListener('change', updateBase);
$('#noCrit').addEventListener('change', () => {
  updateBase();
  syncNoCritDefaults(true);
});
$('#calcBtn').addEventListener('click', run);
$('#precision').addEventListener('change', syncAttackEffects);
$('#deadeye').addEventListener('change', syncAttackEffects);
$('#cancelCalc').addEventListener('click', () => {
  stopRun?.();
  $('#status').textContent = '已取消计算。';
});
$('#copyLink').addEventListener('click', () => {
  const status = $('#presetsSheet').open ? $('#presetStatus') : $('#status');
  try {
    collect();
    copy(configLink(), '配置链接', status);
  } catch (error) {
    status.textContent = error.message;
    focusSetting(error.field);
  }
});
$('#copyPlan').addEventListener('click', () => {
  if (lastPlan && !$('#out').classList.contains('stale')) copy(lastPlan(), '配装文本', $('#planStatus'));
});

setExportQuality(exportQuality);

function onSolverInput(event) {
  const input = event.target;
  if (input.classList.contains('mv-pick')) return;
  if (input.id === 'costMetric') syncUnifiedState();
  if (input.id === 'retakeTolerance') return;
  if (!input.matches('select,input[type=number],input[type=checkbox]') ||
      !input.closest('#fighterStats,#movesBox,#conditionPanel,#moveOptions,#retakeOptions')) return;
  if (planMode === 'custom') {
    scheduleCustomLivePreview();
    return;
  }
  invalidateResult();
}
document.addEventListener('input', onSolverInput);
document.addEventListener('change', onSolverInput);

// Shared configurations take precedence over gallery links, then the
// one-shot navigation draft. Consume a draft only after it was restored.
function applyHash() {
  const restored = restoreConfig();
  if (restored || /(?:^|#|-)auto(?:-|$)/.test(location.hash)) {
    invalidateResult();
    if (planMode === 'custom') scheduleCustomLivePreview();
    else run();
  }
  return restored;
}
window.addEventListener('hashchange', applyHash);
const navDraft = !requestedVariant && !requestedCustomPlan && readNavDraft(NAV_DRAFT_KEY);
const sharedConfig = new URLSearchParams(location.hash.slice(1)).get('cfg');
if (!sharedConfig || !applyHash()) {
  if (navDraft && restoreConfig(navDraft.raw)) {
    try { sessionStorage.removeItem(NAV_DRAFT_KEY); } catch {}
  } else {
    // A saved URL can intentionally contain blank or zero points.
    $('#movesBox').querySelectorAll('.mv').forEach((row, i) => {
      row.querySelectorAll('.pt').forEach((input, j) => { input.value = MOVE_DEFS[i].d[j]; });
      syncMoveRowState(row);
    });
  }
  if (requestedCustomPlan) {
    if (planMode !== 'custom') selectPlanMode('custom');
    scheduleCustomLivePreview();
  }
  if (!sharedConfig && /(?:^|#|-)auto(?:-|$)/.test(location.hash)) applyHash();
}
showDraftShortcut();
function clearPointInputs() {
  if (planMode === 'custom') return;
  for (const input of document.querySelectorAll('#movesBox .pt')) input.value = '';
  $('#movesBox').querySelectorAll('.mv').forEach(syncMoveRowState);
  invalidateResult();
}
document.querySelectorAll('[data-clear-points]').forEach(button => {
  button.addEventListener('click', clearPointInputs);
});


refreshPresetDropdown();
wireMobileWorkspaceControls();

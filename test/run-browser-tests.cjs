/* Cross-platform browser test entry point.
   Keeps SGM_BROWSER_TEST=1 out of package.json so Windows also works. */
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', path.join('test', 'workspace-browser.test.cjs'),
  path.join('test', 'export-frame.browser.test.cjs'), path.join('test', 'mobile-fighter-picker.browser.test.cjs'),
  path.join('test', 'mobile-points.browser.test.cjs'), path.join('test', 'v93-settings.browser.test.cjs'),
  path.join('test', 'mobile-dismiss.browser.test.cjs'), path.join('test', 'holo-studio.browser.test.cjs'), path.join('test', 'relight-pipelines.browser.test.cjs'),
  path.join('test', 'mobile-loadout-wheel.browser.test.cjs'), path.join('test', 'abilities-update-91.browser.test.cjs')], {
  cwd: ROOT,
  env: { ...process.env, SGM_BROWSER_TEST: '1' },
  stdio: 'inherit',
});
process.exit(result.status ?? 1);

/* Cross-platform test entry point.
   Explicitly enumerates test/ so an ignored _backup/ directory can never
   change what `npm test` runs. */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const files = fs.readdirSync(path.join(ROOT, 'test'))
  .filter(name => /\.test\.(?:cjs|mjs)$/.test(name))
  .sort()
  .map(name => path.join('test', name));

const result = spawnSync(process.execPath, ['--test', ...files], {
  cwd: ROOT,
  env: process.env,
  stdio: 'inherit',
});
process.exit(result.status ?? 1);

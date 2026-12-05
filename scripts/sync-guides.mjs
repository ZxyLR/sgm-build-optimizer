// Keep the original command line for existing users of the guide updater.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const limits = args.filter(arg => !['--dry-run', '--help', '--skip-wiki', '--skip-icons'].includes(arg));
if (limits.length > 1 || (limits.length && !/^\d+$/.test(limits[0]))) {
  console.error('用法：node scripts/sync-guides.mjs [正整数，默认 10] [--dry-run] [--skip-wiki] [--skip-icons]');
  process.exitCode = 1;
} else {
  const script = fileURLToPath(new URL('./build-guides.mjs', import.meta.url));
  const flags = args.filter(arg => !limits.includes(arg));
  const result = spawnSync(process.execPath, [script, `--limit=${limits[0] ?? 10}`, ...flags], { stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  process.exitCode = result.status ?? 1;
}

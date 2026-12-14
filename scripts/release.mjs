#!/usr/bin/env node
/* Bump the visible build id in one place and keep the service-worker cache,
   package version, and asset cache-busters in sync. This does not commit or
   push; the normal review/merge/push flow stays in the user's hands. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const write = (rel, value) => fs.writeFileSync(path.join(ROOT, rel), value);

export function nextRelease({ packageVersion, html, sw, now = new Date() }) {
  const currentQuery = html.match(/\?v=(\d{8})-v(\d+)/);
  if (!currentQuery) throw new Error('index.html 中未找到 ?v=YYYYMMDD-vN 版本号');
  const build = Number(currentQuery[2]) + 1;
  const date = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('');
  const version = `${date}-v${build}`;
  const [major, minor, patch] = packageVersion.split('.').map(Number);
  if (![major, minor, patch].every(Number.isSafeInteger)) throw new Error(`package.json 版本号非法: ${packageVersion}`);
  const nextPackageVersion = build > Number(currentQuery[2]) ? `${major}.${minor}.${patch + 1}` : packageVersion;
  return {
    version,
    build,
    packageVersion: nextPackageVersion,
    html: html.replaceAll(`?v=${currentQuery[1]}-v${currentQuery[2]}`, `?v=${version}`),
    sw: sw.replace(/const CACHE_NAME = CACHE_PREFIX \+ 'v\d+';/, `const CACHE_NAME = CACHE_PREFIX + 'v${build}';`),
  };
}

function main(args) {
  const dryRun = args.includes('--dry-run');
  const skipChecks = args.includes('--skip-checks');
  if (!skipChecks) {
    execFileSync('npm', ['run', 'check'], { cwd: ROOT, stdio: 'inherit' });
  }
  const packageJson = JSON.parse(read('package.json'));
  const indexHtml = read('index.html');
  const oldQuery = indexHtml.match(/\?v=([^"&'#\s<>]+)/)?.[1];
  const next = nextRelease({
    packageVersion: packageJson.version,
    html: indexHtml,
    sw: read('sw.js'),
  });
  console.log(`${dryRun ? '预演' : '发布'}版本：${next.version}（package ${next.packageVersion}）`);
  if (dryRun) return;
  packageJson.version = next.packageVersion;
  write('package.json', JSON.stringify(packageJson, null, 2) + '\n');
  if (fs.existsSync(path.join(ROOT, 'package-lock.json'))) {
    const lock = JSON.parse(read('package-lock.json'));
    lock.version = next.packageVersion;
    if (lock.packages?.['']) lock.packages[''].version = next.packageVersion;
    write('package-lock.json', JSON.stringify(lock, null, 2) + '\n');
  }
  for (const page of ['index.html', 'gallery.html', 'designer.html', 'modifiers.html']) {
    const content = read(page);
    write(page, content.replaceAll(`?v=${oldQuery}`, `?v=${next.version}`));
  }
  write('sw.js', next.sw);
  console.log('已更新 package.json、package-lock.json、全部 HTML 资源查询串、sw.js；请审阅后提交并推送。');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

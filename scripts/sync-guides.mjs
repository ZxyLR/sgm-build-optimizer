import { randomUUID } from 'node:crypto';
import { open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const htmlPath = new URL('../index.html', import.meta.url);
const guidePath = new URL('../data/guides.json', import.meta.url);
const wikiApi = 'https://skullgirlsmobile.miraheze.org/w/api.php';
const upstream = 'https://raw.githubusercontent.com/Krazete/sgm/e93dc10bf8d03b2eaa95c237aff771c4134cee4c/data/';
const wikiSource = 'Skullgirls Mobile Wiki (Miraheze)';
const delayMs = 350;
const normalize = text => text.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();

async function getJson(url) {
  let response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SGMBuildOptimizer/1.0 (https://github.com/ZxyLR/sgm-build-optimizer)',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    const detail = error.cause?.message || error.message;
    throw new Error(`${new URL(url).hostname} 请求失败（${detail}）。请检查网络或代理设置。`);
  }
  if (!response.ok) {
    const retry = response.headers.get('retry-after');
    throw new Error(`${new URL(url).hostname} 返回 HTTP ${response.status}${retry ? `（Retry-After: ${retry}）` : ''}。`);
  }
  return response.json();
}

async function loadMoveNames() {
  const [english, chinese, specials, blockbusters] = await Promise.all(
    ['en', 'zh-cn', 'sms', 'bbs'].map(file => getJson(`${upstream}${file}.json`)),
  );
  const byCharacter = new Map();
  for (const { base, title } of [...Object.values(specials), ...Object.values(blockbusters)]) {
    if (!base || !english[title] || !chinese[title]) continue;
    if (!byCharacter.has(base)) byCharacter.set(base, new Map());
    byCharacter.get(base).set(normalize(english[title]), chinese[title]);
  }
  if (!byCharacter.size) throw new Error('Krazete/sgm 招式词典为空。');
  return byCharacter;
}

function translatedMove(line, names) {
  const text = line.trim().replace(/^'''(.+?)'''/, '$1');
  const link = text.match(/^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/);
  if (link) return names.get(normalize(link[2] || link[1].split('#').at(-1)));
  return names.get(normalize(text.split(/\s+[—–-]\s+/u)[0]));
}

function parseMovesets(wikitext, names) {
  // Each explicit recommendation list or table row is a separate candidate.
  // Exact, character-specific matching avoids importing prose or a general move catalog.
  const sets = [];
  const seen = new Set();
  const headings = /^\s*(={2,6})\s*(.*?)\s*\1\s*$/;
  let sectionLevel = 0;
  let groupLabel = '';
  let list = [];
  function add(items) {
    if (items.length !== 5) return;
    const moves = items.map(item => translatedMove(item, names));
    if (moves.some(move => !move) || new Set(moves).size !== 5) return;
    const key = [...moves].sort().join('\n');
    if (seen.has(key)) return;
    seen.add(key);
    sets.push({
      scene: groupLabel ? `Wiki 推荐配招 · ${groupLabel}` : 'Wiki 推荐配招',
      moves,
      note: '自动同步自 Skullgirls Mobile Wiki，建议在游戏中复核。',
    });
  }

  for (const line of wikitext.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const heading = line.match(headings);
    if (heading) {
      add(list);
      list = [];
      const [, marker, title] = heading;
      if (sectionLevel && marker.length <= sectionLevel) {
        sectionLevel = 0;
        groupLabel = '';
      }
      if (/^(?:recommended|suggested)\s+(?:movesets?|moves?\s+sets?|builds?|loadouts?)$/i.test(title.trim())) {
        sectionLevel = marker.length;
        groupLabel = '';
      } else if (sectionLevel) {
        groupLabel = title.trim();
      }
      continue;
    }
    if (!sectionLevel) continue;
    const item = line.match(/^\s*[*#]\s*([^*#].*)$/);
    if (item) {
      list.push(item[1]);
      continue;
    }
    if (/^\s*[*#]{2}/.test(line)) continue; // Nested bullets are notes, not additional slots.
    add(list);
    list = [];
    const row = line.match(/^\s*\|(?![+}-])\s*(.*\|\|.*)$/);
    if (row) add(row[1].split('||'));
  }
  add(list);
  return sets;
}

async function fetchMovesets(variant, names) {
  const url = new URL(wikiApi);
  url.search = new URLSearchParams({
    action: 'parse', page: variant.en, redirects: '1', prop: 'wikitext', format: 'json', formatversion: '2',
  });
  const response = await getJson(url);
  if (response.error?.code === 'missingtitle') return null;
  if (response.error) throw new Error(`Wiki API 错误（${response.error.code}）。`);
  const { title, wikitext } = response.parse || {};
  if (typeof title !== 'string' || typeof wikitext !== 'string') throw new Error('Wiki API 未返回预期的页面源码。');
  if (normalize(title) !== normalize(variant.en)) return [];
  return parseMovesets(wikitext, names);
}

async function main(args) {
  const usage = '用法：node scripts/sync-guides.mjs [正整数，默认 10] [--dry-run]';
  if (args.includes('--help')) {
    console.log(usage);
    return;
  }
  const dryRun = args.includes('--dry-run');
  const limits = args.filter(arg => arg !== '--dry-run');
  const limit = Number(limits[0] ?? 10);
  if (limits.length > 1 || (limits.length && !/^\d+$/.test(limits[0])) || !Number.isSafeInteger(limit) || limit < 1) {
    throw new Error(usage);
  }

  const [html, original] = await Promise.all([readFile(htmlPath, 'utf8'), readFile(guidePath, 'utf8')]);
  const variants = html.match(/^const VARIANTS = (\[.*\]);$/m);
  if (!variants) throw new Error('未在 index.html 找到 VARIANTS。');
  const data = JSON.parse(original);
  const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);
  if (data.meta?.version !== 1 || !isRecord(data.combosByChar) || !isRecord(data.movesetsByVariant)) {
    throw new Error('无法识别 guides.json 数据结构。');
  }
  const pending = JSON.parse(variants[1])
    .filter(variant => !Object.hasOwn(data.movesetsByVariant, variant.id)).slice(0, limit);
  if (!pending.length) {
    console.log('没有待同步的变体。');
    return;
  }

  const names = await loadMoveNames();
  let added = 0;
  for (const [index, variant] of pending.entries()) {
    if (index) await sleep(delayMs);
    const dict = names.get(variant.ch);
    const sets = dict ? await fetchMovesets(variant, dict) : [];
    if (!sets?.length) {
      console.log(`[跳过] ${variant.cn}（${variant.en}）：${sets === null ? 'Wiki 无对应页面' : '未找到可校验的五槽推荐'}`);
      continue;
    }
    data.movesetsByVariant[variant.id] = sets;
    added++;
    console.log(`[${dryRun ? '预览' : '匹配'}] ${variant.cn}（${variant.en}）：${sets.length} 套配招`);
  }

  if (!dryRun && added) {
    data.meta.updatedAt = new Date().toISOString().slice(0, 10);
    data.meta.sources = [...new Set([...(data.meta.sources || []), wikiSource])];
    const destination = fileURLToPath(guidePath);
    const temporary = `${destination}.${randomUUID()}.tmp`;
    const lockPath = `${destination}.sync.lock`;
    const lock = await open(lockPath, 'wx').catch(error => {
      if (error.code === 'EEXIST') throw new Error('已有同步锁。若确认所有同步进程都已退出，请移除 data/guides.json.sync.lock 后重试。');
      throw error;
    });
    try {
      await writeFile(temporary, JSON.stringify(data, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
      if (await readFile(guidePath, 'utf8') !== original) throw new Error('攻略数据在同步期间已更新，请重新运行。');
      await rename(temporary, destination);
    } finally {
      await lock.close();
      await Promise.all([rm(lockPath, { force: true }), rm(temporary, { force: true })]);
    }
  }
  console.log(`已检查 ${pending.length} 个变体，${dryRun ? '可新增' : '新增'} ${added} 个变体配招。`);
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

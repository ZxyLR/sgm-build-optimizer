import { mkdir, mkdtemp, readFile, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import variants from '../data/variants.js';

const CONFIG = {
  krazete: 'https://raw.githubusercontent.com/Krazete/sgm/main/data/',
  krazeteIcons: 'https://raw.githubusercontent.com/Krazete/sgm/main/image/move/',
  tracker: 'https://raw.githubusercontent.com/Mattex111/sgm-roster-tracker/main/sgm_database.json',
  wiki: 'https://skullgirlsmobile.fandom.com/api.php',
  wikiDelay: 350,
  iconConcurrency: 8,
};
const USER_AGENT = 'SGMBuildOptimizer/2.0 (https://github.com/ZxyLR/sgm-build-optimizer)';
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_END = Buffer.from('0000000049454e44ae426082', 'hex');
const TRACKER = 'Mattex111/sgm-roster-tracker';
const WIKI = 'Skullgirls Mobile Wiki';
const WIKI_PROGRESS = 'scripts/wiki-progress.json';
const DAY = 24 * 60 * 60 * 1000;
const ROOT = new URL('../', import.meta.url);
const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);
const normal = text => text.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
const slug = text => text.normalize('NFKD').toLowerCase().replace(/[’']/g, '')
  .replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(new URL(path, ROOT), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT' && fallback !== undefined) return fallback;
    throw error;
  }
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': USER_AGENT,
    },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const retry = response.headers.get('retry-after');
    throw new Error(`HTTP ${response.status}${retry ? ` (Retry-After: ${retry})` : ''}`);
  }
  return response.json();
}

function isPng(buffer) {
  return buffer.length >= 45 &&
    buffer.subarray(0, PNG_MAGIC.length).equals(PNG_MAGIC) &&
    buffer.toString('ascii', 12, 16) === 'IHDR' &&
    buffer.subarray(-PNG_END.length).equals(PNG_END);
}

async function fetchIcon(filename) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await sleep(300);
    try {
      const response = await fetch(`${CONFIG.krazeteIcons}${filename}`, {
        headers: { Accept: 'image/png', 'User-Agent': USER_AGENT },
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        const retry = response.headers.get('retry-after');
        if (response.status < 500 || retry) {
          lastError = new Error(`HTTP ${response.status}${retry ? ` (Retry-After: ${retry})` : ''}`);
          break;
        }
        throw new Error(`HTTP ${response.status}${retry ? ` (Retry-After: ${retry})` : ''}`);
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      if (!isPng(buffer)) throw new Error('非完整 PNG 图片');
      return buffer;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function syncIcons(moves, { dryRun }) {
  const icons = [...new Set(
    Object.values(moves)
      .map(move => move?.icon)
      .filter(icon => typeof icon === 'string' && /^[a-z0-9_.-]+\.png$/i.test(icon)),
  )].sort(compare);
  const iconDir = new URL('data/icons/', ROOT);
  const missing = [];
  for (const filename of icons) {
    try {
      const image = await readFile(new URL(filename, iconDir));
      if (isPng(image)) continue;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    missing.push(filename);
  }
  const existing = icons.length - missing.length;
  if (dryRun || !missing.length) {
    return { total: icons.length, existing, downloaded: 0, pending: missing.length, failed: 0 };
  }
  await mkdir(iconDir, { recursive: true });
  const staging = await mkdtemp(fileURLToPath(new URL('data/.icon-sync-', ROOT)));
  let downloaded = 0;
  let failed = 0;
  let cursor = 0;
  async function worker() {
    while (cursor < missing.length) {
      const filename = missing[cursor++];
      try {
        const buffer = await fetchIcon(filename);
        const tempPath = join(staging, filename);
        await writeFile(tempPath, buffer);
        await rename(tempPath, new URL(filename, iconDir));
        downloaded++;
      } catch (error) {
        failed++;
        console.warn(`[WARN] 图标 ${filename} 抓取失败：${error.message}`);
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(CONFIG.iconConcurrency, missing.length) }, worker));
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  return { total: icons.length, existing, downloaded, pending: 0, failed };
}

async function buildMoves() {
  const [en, cn, specials, blockbusters, guests] = await Promise.all(
    ['en', 'zh-cn', 'sms', 'bbs', 'gss'].map(file => fetchJson(`${CONFIG.krazete}${file}.json`)),
  );
  if (![en, cn, specials, blockbusters, guests].every(data => isRecord(data) && Object.keys(data).length)) {
    throw new Error('Krazete 数据格式不完整');
  }
  const moves = new Map();
  function add(entries, typeOf) {
    for (const [key, item] of Object.entries(entries)) {
      const type = typeOf(item);
      if (!['SM', 'BB1', 'BB2', 'BB3', 'GUEST'].includes(type)) continue;
      const guest = type === 'GUEST';
      if (!guest && item.tier !== 2) continue;
      const name = en[item.title];
      const translated = cn[item.title];
      if (typeof name !== 'string' || !name || !item.base) continue;
      const id = guest ? slug(key) : `${item.base}_${slug(name)}`;
      const entry = {
        ch: item.base,
        en: guest && en[item.name] ? `${en[item.name]} · ${name}` : name,
        cn: guest && cn[item.name] ? `${cn[item.name]} · ${translated || name}` : translated || name,
        type,
        icon: /^[a-z0-9_.-]+\.png$/i.test(item.icon) ? item.icon : '',
      };
      // Preserve the explicit numeric affinity from client data, not the guest's shared artwork
      // or display name. Dataset provenance: Krazete/sgm@e93dc10bf8d03b2eaa95c237aff771c4134cee4c:data/gss.json.
      if (guest) {
        if (!Number.isInteger(item.element) || item.element < 0 || item.element > 5) throw Error(`Unknown guest element: ${key}`);
        entry.element = item.element;
      }
      // Use a stable representative for gold entries that share the same localized title.
      if (!moves.has(id)) moves.set(id, entry);
    }
  }
  add(specials, () => 'SM');
  add(blockbusters, item => `BB${item.strength}`);
  add(guests, () => 'GUEST');
  if (!moves.size) throw new Error('招式词典为空');
  return Object.fromEntries([...moves.entries()].sort(([a], [b]) => compare(a, b)));
}

function moveLookup(moves, aliases) {
  const byChar = new Map();
  for (const [id, move] of Object.entries(moves)) {
    if (move.type === 'GUEST') continue;
    if (!byChar.has(move.ch)) byChar.set(move.ch, new Map());
    byChar.get(move.ch).set(normal(move.en), id);
  }
  const mapAliases = entry => new Map(Object.entries(entry || {}).map(([name, value]) => [normal(name), value]));
  const globalAliases = mapAliases(aliases.global);
  const charAliases = new Map(Object.entries(aliases.byChar || {}).map(([ch, values]) => [ch, mapAliases(values)]));
  return (ch, label) => {
    const key = normal(label);
    const names = byChar.get(ch);
    const alias = charAliases.get(ch)?.get(key) ?? globalAliases.get(key);
    if (alias === 'BB3') {
      const matches = [...(names?.values() || [])].filter(id => moves[id].type === 'BB3');
      return matches.length === 1 ? matches[0] : undefined;
    }
    return names?.get(key) ?? (typeof alias === 'string' ? names?.get(normal(alias)) : undefined);
  };
}

const fingerprint = slots => slots.map(id => id ?? '').sort(compare).join('|');
const setFingerprint = set => fingerprint([...set.core, ...set.flex]);

function appendUnique(target, incoming) {
  const seen = new Set(target.map(setFingerprint));
  for (const set of incoming) {
    const key = setFingerprint(set);
    if (seen.has(key)) continue;
    seen.add(key);
    target.push(set);
  }
}

export function translateSet(variant, source, scene, row, lookup, unmatched) {
  if (!Array.isArray(row) || row.length !== 5 || row.some(slot => typeof slot !== 'string')) return null;
  const alternatives = {};
  const slots = row.map((slot, i) => {
    const ids = new Set();
    for (const name of slot.trim().split(/\s+(?:\/|or)\s+/i)) {
      if (!name) continue;
      const id = /^any(?: move)?$/i.test(name) ? null : lookup(variant.ch, name);
      if (id !== undefined) ids.add(id);
      else unmatched.push({ source, variant: variant.id, scene, slot: i + 1, name });
    }
    const options = [...ids];
    const preferred = options.find(id => id !== null) ?? options[0];
    const other = options.filter(id => id !== preferred);
    if (other.length) alternatives[i] = other;
    return preferred;
  });
  if (slots.includes(undefined) || slots.every(id => id === null)) return null;
  return {
    scene, source,
    core: slots.filter((id, i) => id !== null && !alternatives[i]),
    flex: slots.filter((id, i) => id === null || alternatives[i]),
    // Automatic sources keep their original slot order even when core and flex slots alternate.
    slotOrder: slots,
    ...(Object.keys(alternatives).length ? { alternatives } : {}),
  };
}

function wikiLabel(text) {
  return text.trim()
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, display) => display || target.split('#').at(-1))
    .replace(/'{2,3}/g, '')
    .replace(/<br\s*\/?>/gi, ' / ')
    .split(/\s+[—–-]\s+/u)[0].trim();
}

function wikiRows(wikitext) {
  const rows = [];
  let level = 0;
  let scene = '';
  let list = [];
  let cells = [];
  function flush(items) {
    if (items.length === 5) rows.push([scene, items.map(wikiLabel)]);
  }
  for (const line of wikitext.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const heading = line.match(/^[ \t]*(={2,6})[ \t]*(.*?)[ \t]*\1[ \t]*$/);
    if (heading) {
      flush(list);
      flush(cells);
      list = [];
      cells = [];
      const [, marker, label] = heading;
      if (level && marker.length <= level) level = 0;
      if (/^(?:(?:recommended|suggested|preferred|offensive|defensive|rift battles offense)\s+)?(?:movesets?|move sets?|recommended moves)$/i.test(label)) {
        level = marker.length;
        scene = label;
      } else if (level) {
        scene = label;
      }
      continue;
    }
    if (!level) continue;
    const bullet = line.match(/^\s*[*#]\s*([^*#\s].*)$/);
    if (bullet) {
      list.push(bullet[1]);
      continue;
    }
    if (/^\s*[*#]{2}/.test(line)) continue;
    flush(list);
    list = [];
    const row = line.match(/^\s*\|(?![+}-])\s*(.+)$/);
    if (row) {
      cells.push(...row[1].split('||'));
    } else {
      flush(cells);
      cells = [];
    }
  }
  flush(list);
  flush(cells);
  return rows;
}

async function readWiki(variant) {
  const url = new URL(CONFIG.wiki);
  url.search = new URLSearchParams({
    action: 'parse', page: variant.en, redirects: '1', prop: 'wikitext', format: 'json', formatversion: '2',
  });
  const body = await fetchJson(url);
  if (body.error?.code === 'missingtitle') return null;
  if (body.error || typeof body.parse?.wikitext !== 'string' || typeof body.parse.title !== 'string') {
    throw new Error(body.error?.code || '未收到有效的页面源码');
  }
  return normal(body.parse.title) === normal(variant.en) ? wikiRows(body.parse.wikitext) : [];
}

export function validCached(set, ch, moves) {
  if (!Array.isArray(set?.core) || !Array.isArray(set?.flex)) return false;
  const slots = [...set.core, ...set.flex];
  if (slots.length !== 5 || slots.every(id => id === null)) return false;
  const belongsToChar = id => typeof id === 'string' && moves[id]?.ch === ch && moves[id].type !== 'GUEST';
  const ordered = set.slotOrder;
  return set.core.every(belongsToChar) && set.flex.every(id => id === null || belongsToChar(id)) &&
    Object.values(set.alternatives || {}).flat().every(id => id === null || belongsToChar(id)) &&
    (ordered === undefined || (Array.isArray(ordered) && ordered.length === 5 &&
      ordered.every(id => id === null || belongsToChar(id)) && fingerprint(ordered) === fingerprint(slots)));
}

export function selectWikiBatch(pending, progress, limit, now = Date.now()) {
  return pending.map(variant => {
    const entry = progress[variant.id];
    const checkedAt = Date.parse(entry?.checkedAt);
    const retryAfter = (entry?.result === 'error' ? 1 : 7) * DAY;
    return { variant, checkedAt: Number.isFinite(checkedAt) ? checkedAt : -Infinity, retryAfter };
  }).filter(({ checkedAt, retryAfter }) => checkedAt + retryAfter <= now)
    .sort((a, b) => compare(a.checkedAt, b.checkedAt))
    .slice(0, limit)
    .map(({ variant }) => variant);
}

function validateManual(combos, overrides, variants, moves) {
  const byId = new Map(variants.map(variant => [variant.id, variant.ch]));
  const chars = new Set(byId.values());
  for (const [key, valid] of [['combosByChar', chars], ['combosByVariant', byId]]) {
    if (!isRecord(combos[key])) throw new Error(`手工连招缺少 ${key}`);
    for (const [id, rows] of Object.entries(combos[key])) {
      if (!valid.has(id) || !Array.isArray(rows) || !rows.length || rows.some(row =>
        !row?.tag || !Array.isArray(row.steps) || !row.steps.length ||
        row.steps.some(step => !['normal', 'cancel', 'sm', 'bb', 'bb3'].includes(step?.t) || !step.label))) {
        throw new Error(`无效手工连招：${key}/${id}`);
      }
    }
  }
  for (const ch of chars) {
    if (!combos.combosByChar[ch]) throw new Error(`缺少角色通用连招：${ch}`);
  }
  for (const [id, entry] of Object.entries(overrides)) {
    const ch = byId.get(id);
    if (!ch || !Array.isArray(entry?.movesets) || entry.movesets.some(set =>
      !set.scene || !validCached(set, ch, moves) ||
      (set.guestId && moves[set.guestId]?.type !== 'GUEST'))) {
      throw new Error(`无效手工配招：${id}，请检查招式 ID 和槽位。`);
    }
  }
}

async function writeOutputs(outputs, snapshots) {
  const lock = new URL('data/guides.json.sync.lock', ROOT);
  try {
    await mkdir(lock);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('正在同步攻略。确认同步进程均已退出后可移除 data/guides.json.sync.lock。');
    throw error;
  }
  let staging;
  try {
    const changed = [];
    for (const [index, [path, content]] of outputs.entries()) {
      const current = JSON.stringify(await readJson(path, {}));
      if (current !== JSON.stringify(snapshots[index])) {
        throw new Error('已生成数据在同步期间发生变化，请重新运行。');
      }
      if (current !== JSON.stringify(content)) changed.push([path, content, index]);
    }
    if (!changed.length) return;
    // Stage all changed artifacts before replacing the published files.
    staging = await mkdtemp(fileURLToPath(new URL('data/.guide-sync-', ROOT)));
    for (const [, content, index] of changed) {
      await writeFile(join(staging, String(index)), JSON.stringify(content, null, 2) + '\n', { encoding: 'utf8' });
    }
    for (const [path, , index] of changed) {
      await rename(join(staging, String(index)), new URL(path, ROOT));
    }
  } finally {
    if (staging) await rm(staging, { recursive: true });
    await rmdir(lock);
  }
}

async function main(args) {
  const usage = '用法：node scripts/build-guides.mjs [--limit=N] [--skip-wiki] [--skip-icons] [--dry-run]';
  if (args.includes('--help')) {
    console.log(usage);
    return;
  }
  const limits = args.filter(arg => /^--limit=\d+$/.test(arg));
  const limit = Number(limits[0]?.split('=')[1] ?? 15);
  if (limits.length > 1 || !Number.isSafeInteger(limit) || limit < 1 ||
      args.some(arg => !limits.includes(arg) && !['--skip-wiki', '--skip-icons', '--dry-run'].includes(arg))) {
    throw new Error(usage);
  }
  const [cachedMoves, cachedGuides, cachedCore, cachedCombos, combos, overrides, aliases, cachedReport, cachedWikiProgress] = await Promise.all([
    readJson('data/moves.json', {}),
    readJson('data/guides.json', {}),
    readJson('data/guides-core.json', {}),
    readJson('data/guides-combos.json', {}),
    readJson('data/manual/combos.json'),
    readJson('data/manual/overrides.json'),
    readJson('data/manual/aliases.json'),
    readJson('scripts/unmatched-report.json', {}),
    readJson(WIKI_PROGRESS, {}),
  ]);
  const wikiProgress = { ...cachedWikiProgress };

  const [moveResult, trackerResult] = await Promise.allSettled([buildMoves(), fetchJson(CONFIG.tracker)]);
  let moves = cachedMoves;
  if (moveResult.status === 'fulfilled') moves = moveResult.value;
  else console.warn(`[WARN] Krazete/sgm：${moveResult.reason.message}；使用已有招式表。`);
  if (!Object.keys(moves).length) throw new Error('没有可用的招式表，且无法从 Krazete/sgm 生成。');
  validateManual(combos, overrides, variants, moves);
  const tracker = trackerResult.status === 'fulfilled' && isRecord(trackerResult.value) &&
    Object.values(trackerResult.value).some(record => isRecord(record?.loadouts)) ? trackerResult.value : null;
  if (!tracker) {
    const reason = trackerResult.status === 'rejected' ? trackerResult.reason.message : '未识别到 loadouts 结构';
    console.warn(`[WARN] ${TRACKER}：${reason}；使用已有 Tracker 配招。`);
  }

  const lookup = moveLookup(moves, aliases);
  let unmatched = (cachedReport.items || []).filter(item => item.source === WIKI || (!tracker && item.source === TRACKER));
  const previous = cachedGuides.meta?.version === 2 ? cachedGuides.movesetsByVariant : {};
  const trackerNames = new Map(Object.entries(tracker || {}).map(([name, record]) => [normal(name), record]));
  const movesetsByVariant = {};
  const pending = [];
  for (const variant of variants) {
    const manual = overrides[variant.id];
    const sets = [...(manual?.movesets || [])];
    if (!manual?.replace) {
      const cached = (previous?.[variant.id] || []).filter(set => validCached(set, variant.ch, moves));
      if (tracker) {
        const loadouts = trackerNames.get(normal(variant.en))?.loadouts;
        const groups = Object.entries(loadouts?.movesets || {});
        if (!groups.length && Array.isArray(loadouts?.preferred_moveset) && loadouts.preferred_moveset.length) {
          groups.push(['Preferred Moveset', [loadouts.preferred_moveset]]);
        }
        for (const [scene, rows] of groups) {
          if (!Array.isArray(rows)) continue;
          for (const row of rows) {
            const translated = translateSet(variant, TRACKER, scene, row, lookup, unmatched);
            if (translated) appendUnique(sets, [translated]);
          }
        }
      } else {
        appendUnique(sets, cached.filter(set => set.source === TRACKER));
      }
      appendUnique(sets, cached.filter(set => set.source === WIKI));
      if (!sets.length) pending.push(variant);
    }
    if (sets.length) movesetsByVariant[variant.id] = sets;
  }

  let attempted = 0;
  if (!args.includes('--skip-wiki')) {
    for (const variant of selectWikiBatch(pending, wikiProgress, limit)) {
      if (attempted) await sleep(CONFIG.wikiDelay);
      attempted++;
      let rows;
      try {
        rows = await readWiki(variant);
      } catch (error) {
        wikiProgress[variant.id] = { checkedAt: new Date().toISOString(), result: 'error' };
        console.warn(`[WARN] ${WIKI}（${variant.en}）：${error.message}；停止本批 Wiki 请求，保留已有攻略。`);
        break;
      }
      unmatched = unmatched.filter(item => item.source !== WIKI || item.variant !== variant.id);
      const sets = [];
      for (const [scene, row] of rows ?? []) {
        const translated = translateSet(variant, WIKI, scene, row, lookup, unmatched);
        if (translated) appendUnique(sets, [translated]);
      }
      wikiProgress[variant.id] = { checkedAt: new Date().toISOString(), result: sets.length ? 'found' : 'empty' };
      if (sets.length) movesetsByVariant[variant.id] = sets;
    }
  }

  const presentSources = new Set(Object.values(movesetsByVariant).flat().map(set => set.source));
  const sources = ['Krazete/sgm', ...[TRACKER, WIKI].filter(source => presentSources.has(source)), 'manual'];
  const guides = {
    meta: { version: 2, updatedAt: cachedGuides.meta?.updatedAt, variantsCovered: Object.keys(movesetsByVariant).length, sources },
    combosByChar: combos.combosByChar,
    combosByVariant: combos.combosByVariant,
    movesetsByVariant: Object.fromEntries(variants
      .filter(variant => movesetsByVariant[variant.id])
      .map(variant => [variant.id, movesetsByVariant[variant.id]])),
  };
  if (JSON.stringify(guides) !== JSON.stringify(cachedGuides) || JSON.stringify(moves) !== JSON.stringify(cachedMoves)) {
    guides.meta.updatedAt = new Date().toISOString().slice(0, 10);
  }
  // The startup payload only carries movesets. Combos are fetched when the
  // guide tab is opened, so they stay out of the first-paint critical path.
  const guidesCore = {
    meta: guides.meta,
    combosByVariant: guides.combosByVariant,
    movesetsByVariant: guides.movesetsByVariant,
  };
  const guidesCombos = {
    meta: guides.meta,
    combosByChar: guides.combosByChar,
    combosByVariant: guides.combosByVariant,
  };
  const unique = new Map(unmatched.map(item => [JSON.stringify(item), item]));
  const items = [...unique].sort(([a], [b]) => compare(a, b)).map(([, item]) => item);
  const dryRun = args.includes('--dry-run');
  const iconStats = args.includes('--skip-icons')
    ? null
    : await syncIcons(moves, { dryRun });
  if (!dryRun) {
    await writeOutputs([
      ['data/moves.json', moves],
      ['data/guides.json', guides],
      ['data/guides-core.json', guidesCore],
      ['data/guides-combos.json', guidesCombos],
      ['scripts/unmatched-report.json', { count: items.length, items }],
      [WIKI_PROGRESS, wikiProgress],
    ], [cachedMoves, cachedGuides, cachedCore, cachedCombos, cachedReport, cachedWikiProgress]);
  }
  const iconSummary = iconStats
    ? (dryRun
      ? `，技能图标已有 ${iconStats.existing}/${iconStats.total}（待抓取 ${iconStats.pending}）`
      : `，技能图标 ${iconStats.existing + iconStats.downloaded}/${iconStats.total}（新抓取 ${iconStats.downloaded}，失败 ${iconStats.failed}）`)
    : '，已跳过图标抓取';
  console.log(`${dryRun ? '预览' : '生成'}：${Object.keys(moves).length} 条招式，${guides.meta.variantsCovered} 个变体有配招，尝试 ${attempted} 个 Wiki 页面${iconSummary}，${items.length} 条未匹配记录。`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

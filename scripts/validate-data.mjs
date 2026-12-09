#!/usr/bin/env node
/* Data contract and freshness checks used by CI.
   This deliberately does not fetch the network and does not rewrite files. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = rel => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const exists = rel => fs.existsSync(path.join(ROOT, rel));
const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);
const errors = [];
const warnings = [];

function check(condition, message) {
  if (!condition) errors.push(message);
}

function checkRefs(ids, known, label) {
  for (const id of ids) {
    if (id != null && !known.has(id)) errors.push(`${label}: 引用了不存在的招式 ${id}`);
  }
}

const variantsSource = fs.readFileSync(path.join(ROOT, 'data/variants.js'), 'utf8');
const variants = new Function(`${variantsSource}; return VARIANTS;`)();
const variantById = new Map(variants.map(variant => [variant.id, variant]));
const variantIds = new Set(variantById.keys());
const chars = new Set(variants.map(variant => variant.ch));
const validElements = new Set(['water', 'wind', 'fire', 'light', 'dark', 'neutral']);

check(variantIds.size === variants.length, 'data/variants.js 存在重复 id');
for (const variant of variants) {
  check(typeof variant.id === 'string' && typeof variant.ch === 'string', `变体缺少 id/ch: ${variant.id}`);
  check(validElements.has(variant.element), `变体 ${variant.id} 的元素非法: ${variant.element}`);
  check(Number.isFinite(variant.atk) && Number.isFinite(variant.hp), `变体 ${variant.id} 缺少有效基础面板`);
}

const moves = readJson('data/moves.json');
check(isRecord(moves), 'data/moves.json 必须是对象');
const moveIds = new Set(Object.keys(moves));
for (const [id, move] of Object.entries(moves)) {
  check(isRecord(move), `招式 ${id} 不是对象`);
  check(typeof move.ch === 'string' && (`${id}`.includes(move.ch) || move.type === 'GUEST'), `招式 ${id} 的 ch 与 id 不匹配`);
  check(typeof move.en === 'string' && move.en.length > 0, `招式 ${id} 缺少英文名`);
  check(typeof move.cn === 'string' && move.cn.length > 0, `招式 ${id} 缺少中文名`);
  check(['SM', 'BB1', 'BB2', 'BB3', 'GUEST'].includes(move.type), `招式 ${id} 的类型非法: ${move.type}`);
  if (move.type === 'GUEST') {
    check(Number.isInteger(move.element) && move.element >= 0 && move.element <= 5,
      `嘉宾招式 ${id} 缺少有效的客户端元素（0–5）: ${move.element}`);
  }
  check(typeof move.icon === 'string' && /^[a-z0-9_.-]+\.png$/i.test(move.icon), `招式 ${id} 的图标名非法`);
  if (typeof move.icon === 'string' && /^[a-z0-9_.-]+\.png$/i.test(move.icon)) {
    check(exists(`data/icons/${move.icon}`), `招式 ${id} 的图标不存在: ${move.icon}`);
  }
}

const guides = readJson('data/guides.json');
const core = readJson('data/guides-core.json');
const combos = readJson('data/guides-combos.json');
check(guides?.meta?.version === 2, 'data/guides.json 的 meta.version 必须为 2');
check(guides?.meta?.updatedAt && !Number.isNaN(Date.parse(guides.meta.updatedAt)), 'guides.meta.updatedAt 不是有效日期');
check(isRecord(guides?.movesetsByVariant), 'guides.movesetsByVariant 必须是对象');
check(isRecord(guides?.combosByChar), 'guides.combosByChar 必须是对象');
check(isRecord(guides?.combosByVariant), 'guides.combosByVariant 必须是对象');
check(isRecord(core?.meta) && isRecord(core?.movesetsByVariant), 'data/guides-core.json 结构不完整');
check(isRecord(combos?.combosByChar) && isRecord(combos?.combosByVariant), 'data/guides-combos.json 结构不完整');

try {
  assert.deepEqual(core, {
    meta: guides.meta,
    combosByVariant: guides.combosByVariant,
    movesetsByVariant: guides.movesetsByVariant,
  });
} catch {
  errors.push('data/guides-core.json 与 data/guides.json 的启动投影不一致，请运行 node scripts/build-guides.mjs');
}
try {
  assert.deepEqual(combos, {
    meta: guides.meta,
    combosByChar: guides.combosByChar,
    combosByVariant: guides.combosByVariant,
  });
} catch {
  errors.push('data/guides-combos.json 与 data/guides.json 的连招投影不一致，请运行 node scripts/build-guides.mjs');
}

for (const [id, sets] of Object.entries(guides.movesetsByVariant)) {
  check(variantIds.has(id), `movesetsByVariant 含未知变体: ${id}`);
  check(Array.isArray(sets), `movesetsByVariant.${id} 必须是数组`);
  if (!Array.isArray(sets)) continue;
  for (const set of sets) {
    check(isRecord(set) && typeof set.scene === 'string' && typeof set.source === 'string', `movesetsByVariant.${id} 的条目缺少 scene/source`);
    check(Array.isArray(set?.core) && Array.isArray(set?.flex), `movesetsByVariant.${id} 的 core/flex 必须是数组`);
    checkRefs([...(set?.core || []), ...(set?.flex || [])], moveIds, `movesetsByVariant.${id}`);
    checkRefs([set?.guestId], moveIds, `movesetsByVariant.${id}.guestId`);
    if (set?.guestId && moveIds.has(set.guestId)) {
      check(moves[set.guestId].type === 'GUEST', `movesetsByVariant.${id}.guestId 不是支援嘉宾`);
    }
  }
}

for (const [ch, rows] of Object.entries(guides.combosByChar)) {
  check(chars.has(ch), `combosByChar 含未知角色: ${ch}`);
  check(Array.isArray(rows), `combosByChar.${ch} 必须是数组`);
  for (const combo of rows || []) {
    check(typeof combo?.tag === 'string' && Array.isArray(combo?.steps) && combo.steps.length > 0,
      `combosByChar.${ch} 存在空连招`);
  }
}
for (const [id, rows] of Object.entries(guides.combosByVariant)) {
  check(variantIds.has(id), `combosByVariant 含未知变体: ${id}`);
  check(Array.isArray(rows), `combosByVariant.${id} 必须是数组`);
}

const modifiers = readJson('data/modifiers.json');
const effects = modifiers?.effects;
check(Array.isArray(effects), 'data/modifiers.json 的 effects 必须是数组');
const effectIds = new Set((effects || []).map(effect => effect.id));
check(effectIds.size === (effects || []).length, 'modifiers 存在重复 id');
check(effects?.length === modifiers?.meta?.counts?.total, 'modifiers.meta.counts.total 与实际数量不一致');
for (const effect of effects || []) {
  check(['buff', 'debuff'].includes(effect.type), `modifier ${effect.id} 的 type 非法`);
  check(typeof effect.icon === 'string' && exists(effect.icon), `modifier ${effect.id} 的图标不存在`);
  for (const key of ['replacedBy', 'counteredBy']) {
    for (const ref of effect[key] || []) check(effectIds.has(ref.id), `modifier ${effect.id}.${key} 指向未知 ${ref.id}`);
  }
}

const raid = readJson('data/raid-bosses.json');
check(Array.isArray(raid?.bosses), 'data/raid-bosses.json 的 bosses 必须是数组');
const bossIds = new Set((raid?.bosses || []).map(boss => boss.id));
for (const boss of raid?.bosses || []) {
  check(typeof boss.id === 'string' && typeof boss.name?.zh === 'string' && typeof boss.name?.en === 'string',
    `raid boss ${boss.id || '?'} 缺少名称`);
}
check(bossIds.size === (raid?.bosses || []).length, 'raid bosses 存在重复 id');

/* Spanish presentation data is generated from Krazete/sgm's official es.json.
   Keep the ID coverage in lockstep with the local character/variant/move tables. */
const esSource = fs.readFileSync(path.join(ROOT, 'data/i18n/es.js'), 'utf8');
const esData = new Function('window', `${esSource}; return window.SGM_ES_DATA;`)({});
check(isRecord(esData), 'data/i18n/es.js 缺少 SGM_ES_DATA');
for (const ch of chars) check(typeof esData?.characters?.[ch] === 'string' && esData.characters[ch].trim(), `西语数据缺少角色 ${ch}`);
for (const variant of variants) check(typeof esData?.variants?.[variant.id] === 'string' && esData.variants[variant.id].trim(), `西语数据缺少变体 ${variant.id}`);
for (const id of moveIds) check(typeof esData?.moves?.[id] === 'string' && esData.moves[id].trim(), `西语数据缺少招式 ${id}`);

const latestDates = [guides?.meta?.updatedAt, modifiers?.meta?.updatedAt, raid?.meta?.updatedAt]
  .filter(Boolean).map(value => Date.parse(value)).filter(value => !Number.isNaN(value));
if (latestDates.length) {
  const ageDays = (Date.now() - Math.max(...latestDates)) / 86_400_000;
  if (ageDays > 45) warnings.push(`数据已 ${Math.floor(ageDays)} 天未更新，请检查攻略/图鉴同步。`);
  if (ageDays < -1) warnings.push('数据 updatedAt 位于未来，请检查构建时钟。');
}

if (errors.length) {
  console.error(`数据校验失败（${errors.length} 项）：`);
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log(`数据校验通过：${variants.length} 个变体，${moveIds.size} 条招式，${effectIds.size} 条状态，${bossIds.size} 个 Raid Boss。`);
}
for (const warning of warnings) console.warn(`WARN ${warning}`);

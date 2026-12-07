// 合并 buff / debuff 手工数据，做引用完整性与素材检查，输出 data/modifiers.json
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(resolve(root, p), 'utf8'));

const buffs = read('data/manual/modifiers-buffs.json');
const debuffs = read('data/manual/modifiers-debuffs.json');

const errors = [];
const all = [...buffs, ...debuffs];
const ids = new Set();

const TYPES = new Set(['buff', 'debuff']);
const STACKS = new Set([0, 5]);
const REQUIRED = ['id', 'type', 'en', 'zh', 'jp', 'icon', 'desc', 'descEn', 'stack', 'replacedBy', 'counteredBy', 'notes', 'users'];

for (const e of all) {
  for (const k of REQUIRED) if (!(k in e)) errors.push(`${e.id || '?'}: 缺字段 ${k}`);
  if (ids.has(e.id)) errors.push(`${e.id}: id 重复`);
  ids.add(e.id);
  if (!TYPES.has(e.type)) errors.push(`${e.id}: type 非法 ${e.type}`);
  if (!STACKS.has(e.stack)) errors.push(`${e.id}: stack 非法 ${e.stack}`);
  if (!Array.isArray(e.users) || e.users.length === 0) errors.push(`${e.id}: users 为空`);
  if (!existsSync(resolve(root, e.icon))) errors.push(`${e.id}: 图标缺失 ${e.icon}`);
  else if (statSync(resolve(root, e.icon)).size < 500) errors.push(`${e.id}: 图标文件异常 ${e.icon}`);
  for (const key of ['replacedBy', 'counteredBy']) {
    for (const ref of e[key] || []) if (![...buffs, ...debuffs].some((x) => x.id === ref)) errors.push(`${e.id}: ${key} 指向不存在的 ${ref}`);
  }
  if (e.type === 'buff' && e.counteredBy?.length && e.id !== 'deadeye') {
    // 只有极少数 buff 会被克制，留作提醒
  }
}

if (errors.length) {
  console.error('数据校验失败：');
  for (const e of errors) console.error('  -', e);
  process.exit(1);
}

// 拥有者英译中：直接复用站点变体表的官方简中名（data/variants.js）
const variantSrc = readFileSync(resolve(root, 'data/variants.js'), 'utf8');
const variants = JSON.parse(variantSrc.slice(variantSrc.indexOf('['), variantSrc.lastIndexOf(']') + 1));
const zhOf = new Map(variants.filter((v) => v.en && v.cn).map((v) => [v.en.trim().toLowerCase(), v.cn]));
const unknown = [];

for (const e of all) {
  for (const key of ['replacedBy', 'counteredBy']) {
    e[key] = (e[key] || []).map((id) => ({ id, zh: all.find((x) => x.id === id).zh, en: all.find((x) => x.id === id).en }));
  }
  e.users = e.users.map((en) => {
    const zh = zhOf.get(en.trim().toLowerCase());
    if (!zh) unknown.push(en);
    return { en, zh: zh || en };
  });
}

if (unknown.length) {
  console.error('以下拥有者没有对应的官方简中名，请补齐 data/variants.js 或在手工数据里改名：');
  for (const u of [...new Set(unknown)]) console.error('  -', u);
  process.exit(1);
}

const out = {
  meta: {
    version: 1,
    updatedAt: new Date().toISOString().slice(0, 10),
    counts: { total: all.length, buff: buffs.length, debuff: debuffs.length, stackable: all.filter((e) => e.stack > 0).length },
    sources: [
      { id: 'fandom', name: 'Skullgirls Mobile Wiki (Fandom) / Modifiers', url: 'https://skullgirlsmobile.fandom.com/wiki/Modifiers', used: '效果数值、替换与克制关系、叠加上限、常见拥有者' },
      { id: 'wikiwiki', name: 'Skullgirls Mobile Wiki* / 特殊効果', url: 'https://wikiwiki.jp/mobarugawiki/%E7%89%B9%E6%AE%8A%E5%8A%B9%E6%9E%9C', used: '日文名、计时环与永久效果规则、逐条细则' },
      { id: 'krazete', name: 'Krazete/sgm · zh-cn.json', url: 'https://github.com/Krazete/sgm', used: '官方简体中文名（取自游戏本地化文本）' }
    ],
    notes: [
      '叠加上限 5：图标右下角显示层数，层数不延长时间，同时到期的层数一起消失。',
      '永久效果（四角带螺栓边框）不会自然消失，换人、驱散、互斥都去不掉，只有角色死亡时清空；同名普通效果与永久效果分开计数、可叠加。',
      '「替换」是双向互斥（护甲↔破甲、狂怒↔削弱、回血↔出血、加速↔减缓、自动格挡↔破除格挡）；「克制」是单方面压制（死亡之眼压自动格挡/霸体/闪避/荆棘，寂灭压薄葬/天赐祝福）。'
    ]
  },
  effects: all
};

writeFileSync(resolve(root, 'data/modifiers.json'), JSON.stringify(out, null, 2) + '\n');
console.log(`ok: ${out.meta.counts.total} 条（buff ${out.meta.counts.buff} / debuff ${out.meta.counts.debuff}，可叠加 ${out.meta.counts.stackable}）`);

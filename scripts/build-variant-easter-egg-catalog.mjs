import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import path from 'node:path';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=p=>readFileSync(path.join(root,p),'utf8');
const {variants}=JSON.parse(read('data/variant-easter-eggs.json'));
const imprints=JSON.parse(read('data/variant-imprints.json'));
const roster=runInNewContext(read('data/variants.js')+'\nVARIANTS');
const labels={confirmed:'官方明确',documented:'有出处的考据',inferred:'推测',original:'原作设定',unknown:'未确认'};
const counts=Object.fromEntries(Object.keys(labels).map(s=>[s,Object.values(variants).filter(v=>v.status===s).length]));
const clean=text=>String(text??'').replaceAll('|','\\|').replace(/[\r\n]+/g,' ').trim();
const link=(label,url)=>`[${clean(label).replace(/[\[\]]/g,'')}](<${url}>)`;
const lines=[
 '# SGM 变体彩蛋溯源图鉴', '',
 `覆盖当前优化器的 ${roster.length} 个可选变体，按角色分组。来源记录与卡面设计是两件事：前者给出证据，后者是本站自己的抽象处理，不代表发行方授权或认证。`, '',
 '- **官方明确**：发行方或开发者明确指出对应关系。**有出处的考据**：可回查的社区资料或互相印证的配色、命名线索；不等于官方确认。**原作设定**：与《骷髅女孩》自身设定有关。**推测 / 未确认**：没有足以定案的证据，导出不显示推测的外部角色或原作台词。',
 '- 同一条可区分配色、姿势、名称、技能或形态；不是每个变体都来自别的作品。见 [v77 的 71 张空署名卡片复审](easter-egg-credit-audit-v77.md)。',
 '- 中文版优先使用玩家熟悉的梗或正译；其他语言优先保留已核实的原声或作品内用语。题签用短台词、道具、招式、情节和视觉梗，不直写致敬角色、形态或作品名；没有可用台词时，以原创提示写出具体的作品细节。24×24 原创 SVG 图形采用多层配色、不加框，和题签同行，作为一组对齐名称中心线。下行小暗字采用「作品／系列 · 角色」，已能定位作品但角色未确认时只写作品。若署名源自手游原卡台词，不把它等同于配色原型。存疑的候选不进卡，完整出处保留在图鉴。底纹统一用角色图腾。',
 '',
 '证据分类：'+Object.entries(counts).map(([k,n])=>`${labels[k]} ${n}`).join('；')+'。',''
];
for(const group of Object.values(Object.groupBy(roster,x=>x.ch))){
 lines.push(`## ${group[0].chCN}（${group.length}）`,'',
  '| 变体 | 证据 | 原型与线索 | 图标 | 大字题签（中文 / 原文优先） | 下行出处（中文优先） | 考据来源 |',
  '|---|---|---|---|---|---|---|');
 for(const v of group){
   const row=variants[v.id]; if(!row)throw Error('Missing record: '+v.id);
   const refs=row.references.filter(s=>s.kind!=='roster');
   const works=[...new Set(refs.map(x=>x.work).filter(Boolean))].join(' / ');
   const evidence=(works?works+'：':'')+row.note;
   const namedWork=imprints.works[v.id];
   const attribution=[namedWork?.zh||namedWork?.en,row.characterCredit?.zh||row.characterCredit?.en].filter(Boolean).join(' · ');
   const alt={dBrawl:'一星龙珠',rei:'EVA 零号机头部',mMercury:'小手 Thing',gDanger:'草方块'};
   const glyph=alt[v.id] || (imprints.icons[v.id] ? '彩色 SVG' : '基础图形');
   const caption=(['confirmed','documented','original'].includes(row.status)?row.caption:row.neutralCaption) ?? {};
   lines.push(`| ${clean(v.cn)} · ${clean(v.en)} | ${labels[row.status]} | ${clean(evidence)} | ${glyph} | ${clean(caption.zh)} / ${clean((['confirmed','documented','original'].includes(row.status)?row.originalText||row.signature:undefined)||caption.en)} | ${clean(attribution)} | ${row.references.map((ref,i)=>link(['来源','官方','社区'][ref.kind==='official'?1:ref.kind==='community'?2:0]+(row.references.length>1?' '+(i+1):''),ref.url)).join(' · ')}${row.signatureSource?' · '+link('标志特征',row.signatureSource):''}${row.originalSource && row.originalSource!==row.signatureSource?' · '+link('原文',row.originalSource):''} |`);
 }
 lines.push('');
}
mkdirSync(path.join(root,'docs'),{recursive:true});
writeFileSync(path.join(root,'docs/variant-easter-eggs.md'),lines.join('\n').trimEnd()+'\n');

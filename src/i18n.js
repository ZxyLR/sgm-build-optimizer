/* Official-name localization layer.
 * English game names are taken from the game's own localization data
 * (Krazete/sgm en.json + zh-cn.json), not translated by hand.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'sgm_lang';
  const locales = global.SGM_LOCALES;
  const LANGS = locales ? Object.keys(locales.locales) : ['zh', 'en', 'es'];
  const extra = value => locales?.get(value || lang);
  const params = new URLSearchParams(location.search);
  const requested = params.get('lang');
  const ES_DATA = global.SGM_ES_DATA || null;
  const UI_ES = global.SGM_ES_UI || {};
  let lang = 'zh';
  try {
    const saved = LANGS.includes(requested) ? requested : localStorage.getItem(STORAGE_KEY);
    if (LANGS.includes(saved) && (!locales || locales.base.has(saved))) lang = saved;
    if (['zh', 'en', 'es'].includes(requested)) localStorage.setItem(STORAGE_KEY, requested);
  } catch {}

  const CHAR_EN = locales?.game?.('en')?.characters || {
    an: 'Annie', bb: 'Big Band', bd: 'Black Dahlia', be: 'Beowulf', ce: 'Cerebella', do: 'Double',
    el: 'Eliza', fi: 'Filia', fu: 'Fukua', ma: 'Marie', mf: 'Ms. Fortune', pa: 'Parasoul',
    pe: 'Peacock', pw: 'Painwheel', rf: 'Robo-Fortune', sq: 'Squigly', um: 'Umbrella', va: 'Valentine',
  };
  const ELEMENT_EN = {
    a: 'Air', d: 'Dark', f: 'Fire', l: 'Light', n: 'Neutral', w: 'Water',
    air: 'Air', water: 'Water', wind: 'Air', fire: 'Fire', light: 'Light', dark: 'Dark', neutral: 'Neutral',
    风: 'Air', 暗: 'Dark', 火: 'Fire', 光: 'Light', 无: 'Neutral', 水: 'Water',
  };
  const TIER_EN = ['Bronze', 'Silver', 'Gold', 'Diamond'];
  const TIER_ZH = ['铜', '银', '金', '钻'];
  const ELEMENT_ES = ES_DATA?.elements || {};
  const TIER_ES = ES_DATA?.tiers || ['Bronce', 'Plata', 'Oro', 'Diamante'];

  /* Interface copy. Game names are deliberately not listed here: they come from
     the official localization registry below. */
  const UI_EN = {
    "减半（四舍五入）": "Halve and round",
    "填满": "Set to maximum",
    "计算结果": "Results",
    "点击「计算配点」，推荐词条与本次改动会显示在这里。": "Click “Calculate points” to show recommended stats and changes here.",
    "角色与招式 · 已收起": "Fighter & moves · hidden",
    "角色与招式 · 已展开": "Fighter & moves · shown",
    "额外属性与技能树": "Extra targets & skill tree",
    "改动方案": "Change plan",
    "{1} 处词条变化": "{1} stat changes",
    "涉及 {1} 个招式": "across {1} moves",
    "最少 {1} 步": "min. {1} steps",
    "最少 {1} 处": "min. {1} changes",
    "当前方案 {1} 步（最少 {2} 步）": "this plan {1} steps (min. {2})",
    "当前方案 {1} 处（最少 {2} 处）": "this plan {1} changes (min. {2})",
    "当前方案比最少重洗多 {1} 步，换取更高属性收益。": "This plan uses {1} more retake steps than the minimum for better stats.",
    "当前方案比最少改动多 {1} 格，换取更高属性收益。": "This plan changes {1} more slots than the minimum for better stats.",
    "已录入词条最少重洗 {1} 步": "minimum retakes for entered stats: {1}",
    "已录入词条最少改动 {1} 格": "minimum entered slots to change: {1}",
    "高亮 = 本次改动": "Highlighted = changed",
    "{1} 个招式 · {2} 点": "{1} moves · {2} pts",
    "纯配点模式 · 角色与招式默认收起": "Pure allocator · fighter & moves hidden by default",
    // Dynamic optimizer copy. Template numbers match the six deferred UI packs.
    "攻击 ATK%": "ATK %",
    "暴击伤害 Crit DMG": "Crit Damage",
    "暴击率 Crit Rate": "Crit Rate",
    "元素增益 Element Bonus": "Element Bonus",
    "严格不溢出": "Strict caps",
    "（严格）": " (strict)",
    "无爆分支 · 暴击不作为目标，余点补功能词条": "No crit branch · spare points go to utility stats instead of Crit Rate",
    "{1}（目标 ≥{2}%）": "{1} (target ≥{2}%)",
    "有效穿透 {1}%，低于 {2}% 的目标。": "Effective Piercing: {1}%, below the {2}% target.",
    "面板暴击率 {1}%，低于 {2}% 的目标。": "Crit Rate: {1}%, below the {2}% target.",
    "{1} {2}%，低于额外要求 {3}%。": "{1}: {2}%, below the extra target of {3}%.",
    "{1} {2}%，超出显示上限 {3}%，溢出部分无收益。": "{1}: {2}%. Values above {3}% have no effect.",
    "当前方案存在点数溢出：{1}（对当前目标无收益）。": "Point overflow in this plan: {1} (no benefit to the current objective).",
    "目标暴击率 {1}%{2}": "Crit Rate target: {1}%{2}",
    "目标穿透 {1}% · 对手 DEF {2}%": "Piercing target: {1}% · Enemy DEF: {2}%",
    "局内 ATK +{1}%": "In-battle ATK +{1}%",
    "激怒 {1} 层": "Enrage stacks: {1}",
    "死亡之眼 · 对手有效防御 {1}%": "Deadeye · Effective enemy DEF: {1}%",
    "有效穿透 {1}%{2}": "Effective Piercing: {1}%{2}",
    "（面板 {1}%）": " (panel: {1}%)",
    "{1}有效暴击率 {2}%": "{1}Effective Crit Rate: {2}%",
    "元素增益 {1}%（含基础 20%）{2}": "Element Bonus: {1}% (includes base 20%){2}",
    "SGM 招式配装 · {1} · {2}": "SGM Move Build · {1} · {2}",
    "局内 ATK {1}": "In-Battle ATK: {1}",
    "{1} {2}%，低于目标 {3}%。": "{1}: {2}%, below the {3}% target.",
    "放开最低词条目标后，EHP 可再提升 {1}%。": "Without minimum stat targets, EHP could increase by {1}%.",
    "有效防御 {1}% · 对手有效暴击率 {2}% · 技能树防御 {3}% · {4}{5}": "Effective DEF: {1}% · Effective enemy Crit Rate: {2}% · Skill tree DEF: {3}% · {4}{5}",
    "SGM 防御配装 · {1} · {2}": "SGM Defense Build · {1} · {2}",
    "对手穿透 {1}% · 暴击率 {2}% · 暴伤 {3}%": "Enemy Piercing: {1}% · Crit Rate: {2}% · Crit Damage: {3}%",
    "最终生命 {1} · EHP {2}": "Final HP: {1} · EHP: {2}",
    "含互换 · 需中转 +{1} 步": "Swap · extra transfer steps: {1}",
    "变动 {1} 处": "Changed slots: {1}",
    "已将 {1} 的所选方案设为当前配装。": "Applied the selected build for {1}.",
    "已载入方案「{1}」。": "Loaded “{1}”.",
    "已保存方案「{1}」。": "Saved “{1}”.",
    "已删除方案「{1}」。": "Deleted “{1}”.",
    "删除「{1}」？": "Delete “{1}”?",
    "{1}的点数须为可精确表示的非负整数。": "{1}: enter a whole number of zero or more, within the supported range.",
    "{1}的词条有重复。": "{1} has duplicate stats.",
    "{1}的点数须为非负整数。": "{1}: enter a whole number of zero or more.",
    "{1}的词条有重复，请检查。": "Check {1} for duplicate stats.",
    "{1}保存失败：浏览器本地存储空间不足或被禁用，请先导出备份。": "Could not save {1}. Browser storage is full or disabled. Export a backup first.",
    "已导出 {1}": "Exported {1}",
    "生成 {1}": "Create {1}",
    "复制失败（可直接保存图片）：{1}": "Copy failed. You can save the image instead: {1}",
    "导出失败：{1}": "Export failed: {1}",
    "输入有误，预览未更新": "Invalid input · preview not updated",
    "正在搜索满足额外属性要求的方案，请稍候…": "Looking for builds that meet your extra stat targets…",
    "搜索数据量超出浏览器上限，已停止。请减少已选词条或锁定数量后重试。": "Search stopped at the browser limit. Select or lock fewer stats and try again.",
    "计算超时：已选词条或锁定数量过多。请减少后重试。": "Calculation timed out. Select or lock fewer stats and try again.",
    "当前锁定词条已超过属性上限，无法在严格不溢出条件下求解，已自动放宽上限限制。": "Locked stats exceed the caps. The solver relaxed the caps to find a build.",
    "加载中…": "Loading…",
    "自定义模式自动保存": "custom draft",
    "配装方案库": "saved builds",
    "技能配装": "move loadouts",
    "部分本地配装数据无法读取，已使用安全默认值；原数据未被覆盖，可先导出备份再检查。": "Some local builds could not be read. Defaults are in use and the originals are intact. Export a backup before checking them.",
    "防御方案": "Defense Build",
    "进攻方案": "Offense Build",
    "支援嘉宾的点数合计最多 19 点。": "Guest points are capped at 19.",
    "处": "changes",
    "步": "steps",
    "推荐": "Suggested",
    "重洗 {0} 步（含中转）": "Retake steps: {0} (incl. transfers)",
    "配点与配装": "Points and builds",
    "选好角色和目标，再编辑招式。": "Choose a fighter and your targets, then edit the moves.",
    "自动配点": "Auto allocation",
    "自动": "Auto",
    "只填点数或同时录入已有词条，都能直接计算。": "Enter just the points or add any known stats, then calculate.",
    "重洗": "Retakes",
    "录全词条后，计算满足所有目标的最少重洗步数。": "With all stats entered, find the fewest retakes needed to meet every target.",
    "重洗设置": "Retake settings",
    "SGM 招式配点优化器：自动配点、词条重洗、自定义配装与导出卡。": "SGM move optimizer: allocate points, plan stat retakes, customize builds and export cards.",
    "计算配点": "Optimize points",
    "计算方案": "Calculate build",
    "计算最少重洗": "Find fewest retakes",
    "录入词条": "Add stat",
    "推荐分配": "Suggested allocation",
    "已录入词条": "Entered stats",
    "推荐词条": "Suggested stats",
    "已录入词条需重洗 {0} 步": "Retakes for entered stats: {0}",
    "已录入词条需改动 {0} 格": "Entered slots to change: {0}",
    "相较满技能树：攻击加成少 16 个百分点，暴击率与暴伤各少 15 个百分点。": "Compared with a full skill tree: 16 percentage points less bonus ATK and 15 points less each in Crit Rate and Crit Damage.",
    "0 表示不设最低要求。": "0 means no minimum.",
    "0 表示不设最低要求，分配仍以有效生命值为目标。": "0 means no minimum. Allocation still targets effective HP.",
    "0 表示不设最低要求；元素增益 0 表示不追求（克制时自带 20% 基础）。特招冷却、换人冷却与元素增益总上限均为 50%（冷却含技能树 15%）；暴击伤害上限 200%，暴击率、格挡效率、充条率上限 100%。": "0 means no minimum; 0 for Element Bonus means not pursued (it grants 20% base on elemental advantage). Special Cooldown, Tag Cooldown and Element Bonus cap at 50% total (cooldowns include 15% from the skill tree); Crit DMG caps at 200%, and Crit Rate, Block Proficiency and Meter Gain cap at 100%.",
    "元素增益 %": "Element Bonus %",
    "元素增益目标（%）": "Element Bonus target (%)",
    "元素增益 {1}%": "Element Bonus {1}%",
    "对手属性": "Opponent stats",
    "己方局内效果": "Your combat effects",
    "已启用精准：必定暴击。": "Precision: guaranteed critical hits.",
    "已启用死亡之眼：忽略对手防御。": "Deadeye: ignores the opponent’s Defense.",
    "未录入的槽位只作估算。": "Empty slots are estimates only.",
    "无法同时满足满暴与当前配装条件。": "No build meets these conditions and reaches 100% Crit Rate.",
    "当前条件无法在不溢出的范围内配装。": "No build meets these conditions without exceeding the caps.",
    "未达满暴": "Below 100% Crit Rate",
    "元素分类": "Filter by element",
    "全部": "All",
    "选择词条": "Choose a stat",
    "进攻词条": "Offense",
    "防守词条": "Defense",
    "功能词条": "Utility",
    "其他槽位已用": "Used in another slot",
    "返回": "Back",
    "更换招式": "Change move",
    "点数与词条": "Points and stats",
    "槽 1": "Slot 1",
    "槽 2": "Slot 2",
    "槽 3": "Slot 3",
    "合计": "Total",
    "溢出 ≤3%": "Overflow ≤3%",
    "允许溢出 ≤3%": "Allow overflow ≤3%",
    "同一招式不能使用重复词条。": "Each stat can appear only once per move.",
    "解锁": "Unlock",
    "无结果": "No results",
    "当前词条": "Current stat",
    "搜索": "Search",
    "编辑点数": "Edit points",
    "排序": "Reorder",
    "结束排序": "Finish reordering",
    "已录入": "Filled",
    "已锁定": "Locked",
    "上移": "Move up",
    "下移": "Move down",
    "快速配点": "Quick point allocation",
    "保存": "Save",
    "增加点数": "Add one point",
    "减少点数": "Remove one point",
    "槽位 1": "Slot 1",
    "槽位 2": "Slot 2",
    "槽位 3": "Slot 3",
    "点数合计": "Total points",
    "复制到其他招式": "Copy to other moves",
    "复制到以下招式": "Copy to these moves",
    "当前点数": "Current points",
    "复制后": "After copying",
    "应用到所选招式": "Apply to selected moves",
    "与锁定点数冲突": "Conflicts with locked points",
    "点数须为可精确表示的非负整数。": "Enter a whole number of zero or more, within the supported range.",
    "配置已变更，请关闭后重新编辑。": "The build has changed. Close and reopen the editor.",
    'SGM 招式配点优化器': 'SGM Build Optimizer',
    '跳到配点输入': 'Skip to build inputs',
    '选择角色与变体，按招式强化点数分配词条。': 'Choose a fighter and variant, then allocate stats using your move upgrade points.',
    '查看配点说明': 'Open build guide',
    '配点说明': 'Build guide',
    '快速上手': 'Quick start',
    '选择配装方式': 'Pick a build method',
    '先选角色和变体，再按你已有的数据选择模式。': 'Choose your fighter and variant, then pick the method that matches what you have.',
    '方式一：': 'Method 1:',
    '输入每个招式的三个强化点数，由系统分配最优词条。': 'Enter three upgrade points for each move and let the system assign the best stats.',
    '方式二：': 'Method 2:',
    '录入招式词条及点数，锁定要保留的槽位，再比较重洗方案。': 'Enter move stats and points, lock the slots you want to keep, then compare retake plans.',
    '方式三：': 'Method 3:',
    '自定义招式词条及点数，然后导出你最强大的卡片用于分享。': 'Customize move stats and points, then export your strongest card to share.',
    '可随时点标题旁的问号查看本说明。': 'Reopen this guide with the question mark beside the title.',
    '开始配点': 'Start building',
    '基础面板 · 无技能树': 'Base Stats · No Tree',
    '基础面板 · 满技能树': 'Base Stats · Full Tree',
    '基础面板 · 无爆分支': 'Base Stats · No Crit Branch',
    '攻 +50% · 暴击 20% · 暴伤 35%': '+50% ATK · 20% CR · 35% CD',
    '生命 +50% · 防御 +15%': '+50% HP · +15% DEF',
    '攻 +34% · 暴击 5% · 暴伤 20%': '+34% ATK · 5% CR · 20% CD',
    '默认不追暴击；伤害目标满足后，多余点数优先补准度 / 充条 / 冷却等功能词条。': 'Crit is not targeted by default; after damage goals are met, spare points prioritize Accuracy / Meter Gain / Cooldown utility.',
    '已存方案': 'Saved Builds',
    '手填词条与点数，免计算直接导出配装卡。': 'Enter stats and points manually to export a card.',
    '重洗方式': 'Retake Cost',
    "请先补全已启用招式的当前词条，才能确定最少重洗步数。": "Enter the current stats for every enabled move to calculate the minimum retake steps.",
    "当前点数与锁定条件下，无法同时满足所有目标。": "No build meets every target with the current points and locks.",
    "搜索未完成，无法确定最少重洗步数。": "The search did not finish; the minimum retake steps are unknown.",
    "阶梯搜索未完成。": "The tier search did not finish.",
    "最少达标步数": "Minimum steps to meet all targets",
    "每次重洗计一步，互换所需的中转也计入。": "Each reroll counts as one step, including any temporary reroll needed for a swap.",
    "当前配装已满足所有目标，无需重洗。": "The current build meets every target. No retakes needed.",
    "已保留当前词条和锁定，请补全后计算。": "Your current stats and locks were kept. Fill the missing stats before calculating.",
    "招式": "Moves",
    '最少重洗步数': 'Fewest Steps',
    '最少改动格数': 'Fewest Slots',
    '距最优容差（%）': 'Tolerance from optimum (%)',
    '仅比较达标方案': 'Targets Only',
    '锁定槽位将保留词条与点数。': 'Locked slots keep their stat and points.',
    '填每招 3 个点数即可计算，支持长按拖拽技能栏换位。': 'Enter 3 points per move; long-press and drag moves to reorder.',
    '填每招 3 个点数即可计算；拖动左侧把手可调整技能顺序。': 'Enter 3 points per move; drag the left handle to reorder moves.',
    '拖动调整顺序': 'Drag to reorder',
    '已调整技能顺序': 'Move order updated',
    '微调词条': 'Fine-tune Stats',
    '已导入计算结果到现有词条，可调整后重新计算。': 'Result imported into current stats. Adjust and recalculate.',
    '数值说明': 'Formula Notes',
    '优先堆满上限（可略溢出）；取消则严格不超上限。': 'Prioritize stat caps (allows slight overflow); uncheck to stay strictly under caps.',
    '死亡标记（暴伤 +50%）': 'Death Mark (+50% CD)',
    '（上限 100%，暴伤上限 200%）': '(cap: 100% Crit Rate, 200% Crit DMG)',
    '（必须达到目标值）': '(must meet target)',
    '对手防御 %': 'Enemy DEF %',
    '不堆穿透时，对手防御全额减伤。': 'Without Piercing, enemy DEF applies in full.',
    '元素增益 {1}%，低于 {2}% 的目标。': 'Element Bonus: {1}%, below the {2}% target.',
    '（基础元素增益 +20%）': '(+20% Base Element Bonus)',
    '（每层 +20%）': ' (+20% each)',
    '最低抗性填 0 表示不限，分配仍以有效生命值为目标。': 'Set minimum Resistance to 0 for no threshold. The solver still optimizes EHP.',
    '缩略预览': 'Preview',
    '导出画质': 'Export Quality',
    '卡框样式': 'Card Frame',
    '金框': 'Gold Frame',
    '钻框': 'Diamond Frame',
    '留空使用站点水印': 'Blank uses site watermark',
    '标清 JPG': 'SD JPG',
    '高清 PNG': 'HD PNG',
    '超清 PNG': 'UHD PNG',
    '标清版': 'SD',
    '最高 1596×1710 · JPG 不超过 1.5 MB。': 'Up to 1596×1710 · JPG up to 1.5 MB.',
    '最高 1916×2052 · PNG 超过 8 MB 自动缩小。': 'Up to 1916×2052 · PNG scales down above 8 MB.',
    '2554×2736 · PNG，保留完整分辨率和胶片质感。': '2554×2736 · Full-resolution PNG with film grain.',
    '生成 JPG': 'Generate JPG',
    '复制 JPG': 'Copy JPG',
    '已复制 JPG 配装卡到剪贴板': 'Copied JPG build card to clipboard',
    '浏览器无法生成 JPG。': 'The browser could not generate a JPG.',
    '浏览器无法生成 PNG。': 'The browser could not generate a PNG.',
    '图片超过大小上限，请选择更低画质后重试。': 'The image exceeds the size limit. Choose a lower quality and try again.',
    '当前浏览器不支持复制图片，请直接保存。': 'Image copying is unavailable in this browser. Save the file instead.',
    '预览暂不可用，仍可保存图片。': 'Preview unavailable. You can still save the image.',
    '面板已实时更新，可直接导出配装卡。': 'Stats updated live. Ready to export card.',
    '钻石 60 级 ·': 'Diamond Lv. 60 ·',
    '5 技能槽 + 支援嘉宾': '5 Move Slots + Guest',
    '· 支持固定点数、配装微调与完全自定义': '· Best build (scratch or current stats) and custom builds',
    '最佳输出': 'Best Offense',
    '最佳防御': 'Best Defense',
    '输出': 'Offense',
    '深色模式': 'Dark Mode',
    '浅色模式': 'Light Mode',
    '配点优化器': 'Optimizer',
    '配招与连招指南': 'Moves & Combos',
    '状态图鉴': 'Modifiers',
    'Raid Boss 图鉴': 'Raid Boss Codex',
    'Raid Boss 图鉴：敌方数值、元素与固有能力': 'Raid Boss Codex: enemy stats, elements, and signature abilities',
    '自定义暴击率目标（%）': 'Custom crit rate target (%)',
    '自定义穿透目标（%）': 'Custom piercing target (%)',
    '优化目标': 'Optimization Objective',
    '在 GitHub 上查看并 Star 项目': 'View and Star the project on GitHub',
    '页面视图': 'Page Views',
    '攻略工作区': 'Guide workspace',
    '条件分类': 'Battle settings',
    '配点': 'Points',
    '设置': 'Settings',
    '结果': 'Results',
    '嘉宾': 'Guest',
    '属性目标': 'Targets',
    '对手': 'Opponent',
    '强化点数': 'Upgrade Points',
    '方案': 'Builds',
    '配装设置': 'Build Settings',
    '配装微调': 'Retake',
    '对局与效果': 'Battle',
    '模式选项': 'Mode Options',
    "词条分配": "Stat Allocation",
    "有效穿透": "Effective Piercing",
    '属性明细': 'Stat Breakdown',
    '属性总览': 'Stat Overview',
    '计算结果': 'Calculation Results',
    '上一招': 'Previous',
    '下一招': 'Next',
    '完成': 'Done',
    '词条': 'Stats',
    '配装方案': 'Saved builds',
    '激怒层数': 'Enrage stacks',
    '（每层 +20% 伤害）': ' (+20% damage per stack)',
    '角色与变体': 'Fighter & Variant',
    '匹配变体': 'Matching variants',
    '已保存配装方案': 'Saved builds',
    '导出全部本地配装备份 JSON': 'Export all local builds as JSON',
    '从 JSON 恢复本地配装备份': 'Restore local builds from JSON',
    '配装模式': 'Build Mode',
    '自定义导出水印': 'Custom export watermark',
    '弹窗自定义导出水印': 'Export dialog custom watermark',
    '改动预算阶梯': 'Change budget ladder',
    '配装卡缩略预览': 'Build card thumbnail',
    '快捷搜索': 'Quick Search',
    '搜索角色或变体': 'Search fighter or variant',
    '角色': 'Fighter',
    '变体': 'Variant',
    '角色属性': 'Fighter Stats',
    '钻石 60': 'Diamond 60',
    '基础属性（钻石 60 级 · 满技能树 +50%）': 'Base Stats (Diamond Lv. 60 · Full Skill Tree +50%)',
    '基础属性（钻石 60 级 · 无技能树）': 'Base Stats (Diamond Lv. 60 · No Skill Tree)',
    '基础属性（钻石 60 级 · 满技能树 · 无爆分支，攻击 +34%）': 'Base Stats (Diamond Lv. 60 · Full Skill Tree · No Crit Branch, +34% ATK)',
    'ATK 攻击': 'ATK',
    'HP 生命': 'HP',
    'DEF 防御': 'DEF',
    '满技能树': 'Full Skill Tree',
    '无技能树': 'No Skill Tree',
    '（攻击 +50% · 暴击率 20% · 暴伤 35%）': '(+50% ATK · 20% Crit Rate · 35% Crit Damage)',
    '（基础生命 +50% · 防御 +15%）': '(Base HP +50% · Defense +15%)',
    '（攻击 +34% · 暴击率 5% · 暴伤 20%）': '(+34% ATK · 5% Crit Rate · 20% Crit Damage)',
    '无爆分支': 'No Crit Branch',
    '本地配装方案（0）': 'Local Builds (0)',
    '保存方案': 'Save Build',
    '保存此结果': 'Save This Result',
    '设为当前搭配': 'Use as Current Loadout',
    '轻量 JPG': 'Light JPG',
    '生成 JPG': 'Generate JPG',
    '960×1280 · JPG，最大 1.5 MB。': '960×1280 · JPG up to 1.5 MB.',
    '1440×1920 · PNG 超过 8 MB 自动缩小。': '1440×1920 · PNG scales down above 8 MB.',
    '2880×3840 · PNG，4K 完整分辨率。': '2880×3840 · full-resolution 4K PNG.',
    '5760×7680 · PNG 可能超过 100 MB，手机优先选轻量 JPG 或 2K。': '5760×7680 · PNG can exceed 100 MB. On phones, choose Light JPG or 2K.',
    '删除': 'Delete',
    '备份': 'Backup',
    '导入': 'Import',
    '招式点数分布': 'Move Stat Distribution',
    '最优配点': 'Best Build',
    '配点起点': 'Starting Point',
    '从零开始': 'From Scratch',
    '基于现有词条': 'From Current Stats',
    '现有词条': 'Current Stats',
    '点每招「词条」录属性，锁定保留槽后计算。': 'Tap Stats to enter rolls, lock kept slots, then calculate.',
    '先录入每个槽位的当前词条；锁定槽位必须录入。未录入槽位按 0 改动补齐估算。': 'Enter each slot’s current stat. Locked slots are required; blank slots are estimated as 0 changes.',
    '固定点数': 'Fixed',
    '现有配装微调': 'Retake',
    '完全自定义': 'Custom',
    '手动设置每个技能槽的词条与点数，无需运行系统计算即可直接导出配装卡。': 'Set each move slot\'s stats and points manually. Export the build card without running the solver.',
    '直接导出配装卡': 'Export Build Card',
    '自定义水印（留空默认站点）': 'Custom watermark (blank = site default)',
    '清空词条': 'Clear Stats',
    '清空点数': 'Clear points',
    '改动成本': 'Change Cost',
    '最少重洗步数（含中转）': 'Min. Retake Steps (incl. transfers)',
    '变动槽位数': 'Changed Slots',
    '距极限的容差（%）': 'Tolerance from Ceiling (%)',
    '不动支援嘉宾': 'Keep Guest',
    '阶梯仅比较达到配装目标的方案': 'Only compare plans that meet targets',
    '每档保留点数和硬锁，按右侧防御目标筛选。现状始终可对照。': 'Each tier keeps points and hard locks, filtered by the defense targets on the right. The current build is always shown for comparison.',
    '锁定的词条会随点数一起保留。勾选达标筛选时，右侧的严格暴击率条件也会生效。': 'Locked stats are kept with their points. When target filtering is on, the strict Crit Rate condition on the right also applies.',
    '每格对应一个词条槽。展开「锁定词条」可固定该格的属性和点数，也可用功能词条占位。普通招式可填写超过 14 点的自定义分布，支援嘉宾最多 19 点。': 'Each cell is one stat slot. Expand "Lock Stats" to fix that slot\'s stat and points, or use a utility stat as a placeholder. Regular moves can exceed 14 points in custom mode; guests are capped at 19.',
    '计算口径': 'Calculation Notes',
    '基础属性': 'Base Stats',
    '按钻石 60 级计算。未点技能树时，暴击率为 5%，暴伤为 20%。': 'Calculated at Diamond Lv. 60. Without the skill tree, Crit Rate is 5% and Crit Damage is 20%.',
    '招式词条': 'Move Stats',
    '采用「初始值 + 强化点数 × 每点数值」。普通招式的攻击、生命%和暴击抗性起始 6%，其余百分比词条起始 3%，每点 +3%。支援嘉宾起始 2%，每点 +2%。': 'Each stat uses "base value + points × per-point value". For regular moves, ATK, HP%, and Crit Resistance start at 6%; other percentage stats start at 3% and gain +3% per point. Guest stats start at 2% and gain +2% per point.',
    '伤害模型': 'Damage Model',
    '以 100% 招式倍率为基准。局内 ATK% 与招式 ATK% 相加，激怒按输出乘区计算。克制时计入 20% 基础元素增益及招式加成，元素增益总上限 50%，超出部分无收益。穿透按比例削减对手防御，不是 1:1 抵扣：50% 穿透只能把 50% 防御压到 25%；有效穿透上限 50%，面板超出部分不计伤害。': 'Uses a 100% move scaling baseline. In-battle ATK% adds to move ATK%. Enrage is a separate damage multiplier. Elemental advantage adds 20% base Element Bonus plus move bonuses; total Element Bonus is capped at 50%, so excess adds no damage. Piercing reduces enemy Defense proportionally, not 1:1: 50% Piercing turns 50% Defense into 25%. Effective Piercing is capped at 50%; panel values above the cap add no damage.',
    '槽位约束': 'Slot Rules',
    '每个招式使用三种不同词条；锁定词条后，该槽位的词条与点数固定不变。': 'Each move uses three different stats. Locking a stat fixes that slot\'s stat and points.',
    '数据来源': 'Data Source',
    '为': 'from',
    '的 311 个可选变体。': '311 selectable variants.',
    '有效生命值 EHP': 'Effective HP (EHP)',
    '= 最终生命值 ÷（1 − 有效防御）÷（1 + 对手有效暴击率 × 对手暴伤）。': '= Final HP ÷ (1 − Effective Defense) ÷ (1 + Enemy Effective Crit Rate × Enemy Crit Damage).',
    '面板防御先封顶 50%，再按对手穿透的百分比削减：50% 防御遇到 50% 穿透只剩 25%，不是 1:1 抵消。暴击抗性从对手暴击率中扣除，两项最低为 0%。': 'Panel Defense is capped at 50%, then reduced by the enemy\'s Piercing percentage: 50% Defense against 50% Piercing becomes 25%, not a 1:1 trade. Crit Resistance is subtracted from the enemy\'s Crit Rate; both bottom out at 0%.',
    '默认对手': 'Default Opponent',
    '按 50% 穿透、100% 暴击率、110% 暴伤的高压进攻方估算；穿透按比例打折防御，防御仍有收益但被腰斩。': 'Assumes a high-pressure attacker with 50% Piercing, 100% Crit Rate, and 110% Crit Damage. Piercing scales Defense down proportionally, so Defense still helps but is cut in half.',
    '满技能树给基础生命 ×1.5、15% 防御。未点技能树时使用原基础生命和 0% 防御。暴击抗性、抗性和准度的基础值均为 0%。': 'The full skill tree gives ×1.5 base HP and 15% Defense. Without it, base HP and 0% Defense are used. Crit Resistance, Resistance, and Accuracy all start at 0%.',
    '普通招式生命%和暴击抗性初始 6%，防御、抗性与准度初始 3%，每点 +3%。支援嘉宾初始 2%，每点 +2%。': 'Regular moves start with 6% HP% and Crit Resistance; Defense, Resistance, and Accuracy start at 3% and gain +3% per point. Guest stats start at 2% and gain +2% per point.',
    '目标参数': 'Targets',
    "允许小幅溢出（≤ 3%）": "Allow small overflow (≤ 3%)",
    "优先在目标上限 +3 个百分点内优化；取消则按不溢出优化。": "Optimize within 3 percentage points above the cap first. Uncheck to prefer no overflow.",
    "最多溢出 3%（优先最佳攻防）": "Up to +3 percentage points",
    "当前锁定/点数无法将溢出控制在 3% 内，已自动放宽上限限制。": "No solution fits within +3 percentage points with the current points and locks; a relaxed result is shown.",
    '允许属性溢出': 'Allow Stat Overflow',
    '勾选时优先以达到满值为目标（如 100% 暴击率、50% 穿透、50% 防御、100% 暴击抗性）；取消勾选则严格不溢出属性上限。': 'When checked, the solver prioritizes reaching caps (e.g. 100% Crit Rate, 50% Piercing, 50% Defense, 100% Crit Resistance). Uncheck to strictly avoid exceeding caps.',
    '局内效果': 'In-Battle Effects',
    '精准（必定暴击）': 'Precision (guaranteed crit)',
    '死亡之眼（无视防御）': 'Deadeye (ignore Defense)',
    '死亡标记（暴击伤害 +50%）': 'Death Mark (Crit Damage +50%)',
    '暴击率目标': 'Crit Rate Target',
    '满 100%': '100%',
    '不要': 'None',
    '自定义': 'Custom',
    '%（暴击率上限 100%，暴击伤害上限 200%）': '% (Crit Rate capped at 100%, Crit DMG capped at 200%)',
    '严格达成暴击率': 'Enforce Crit Rate',
    '（有效方案的面板暴击率必须达到目标）': '(valid builds must reach the target panel Crit Rate)',
    '穿透目标': 'Piercing Target',
    '穿透 Piercing（有效）': 'Piercing (effective)',
    '穿透有效上限 50%，面板超出部分不计伤害。': 'Effective Piercing is capped at 50%; any panel value above that does not add damage.',
    '额外属性要求': 'Extra Stat Targets',
    '额外目标属性': 'Extra Target Stats',
    '（至少）': '(minimum)',
    '填 0 表示不限。至少达到这些数值，再最大化输出；四项同时填写会多花一点计算时间。': 'Set 0 for no minimum. The solver meets these values first, then maximizes damage; filling all four takes a little longer.',
    '特招冷却 %': 'Special Cooldown %',
    '换人冷却 %': 'Tag Cooldown %',
    '准度 %': 'Accuracy %',
    '充条率 %': 'Meter Gain %',
    '生命 %': 'HP %',
    '穿透 %': 'Piercing %',
    '攻击 %': 'ATK %',
    '满 50%': '50%',
    '% （按比例削减对方防御）': '% (reduces enemy Defense proportionally)',
    '对手防御 DEF（决定每点穿透的减伤收益）': 'Enemy Defense (determines value per point of Piercing)',
    '不堆穿透 ⇒ 对手防御按全额生效，伤害照扣。': 'No Piercing ⇒ enemy Defense applies in full and damage is reduced accordingly.',
    '克制时获得 20% 基础元素增益。': 'Gain 20% base Element Bonus when at an elemental advantage.',
    '局内 ATK% 加成': 'In-Battle ATK%',
    '激怒层数（每层 +20% 伤害）': 'Enrage Stacks (+20% damage each)',
    '对手穿透 %': 'Enemy Piercing %',
    '对手暴击率 %': 'Enemy Crit Rate %',
    '对手暴伤 %': 'Enemy Crit Damage %',
    '暴击率 %': 'Crit Rate %',
    '暴击抗性 %': 'Crit Resistance %',
    '抗性 %': 'Resistance %',
    '加入准度目标': 'Add Accuracy Target',
    '攻 +50% · 暴击 20% · 暴伤 35% · 特招/换人冷却 -15%': 'ATK +50% · CR 20% · CD 35% · Sp./Tag Cooldown -15%',
    '攻 +34% · 暴击 5% · 暴伤 20% · 特招/换人冷却 -15%': 'ATK +34% · CR 5% · CD 20% · Sp./Tag Cooldown -15%',
    '生命 +50% · 防御 +15% · 特招/换人冷却 -15%': 'HP +50% · DEF +15% · Sp./Tag Cooldown -15%',
    '满技能树（含 -15% 特招/换人冷却）': 'Full Skill Tree (-15% Sp./Tag Cooldown)',
    '未启用技能树': 'Skill tree off',
    '满技能树（无爆分支，含 -15% 特招/换人冷却）': 'Full Skill Tree, no-Crit branch (-15% Sp./Tag Cooldown)',
    '不要暴击抗性': 'No Crit Resistance',
    '勾选后不分配暴击抗性词条，但对手暴击仍会照常计算。': 'When checked, no Crit Resistance rolls are allocated; enemy crits still apply.',
    '最低准度 %': 'Min. Accuracy %',
    '最低目标填 0 时由求解器按 EHP 分配。抗性和准度用于达标筛选。': 'A minimum of 0 lets the solver allocate by EHP. Resistance and Accuracy are used for target filtering.',
    '计算最优分配': 'Calculate Best Build',
    '复制配置链接': 'Copy Config Link',
    '取消计算': 'Cancel',
    '最优分配': 'Best Allocation',
    '局内攻击 ATK': 'In-Battle ATK',
    '复制配装文本': 'Copy Build Text',
    '采纳为当前配装': 'Apply as Current Build',
    '导出配装卡': 'Export Build Card',
    '技能搭配': 'Move Loadout',
    '图标来源': 'Icon Source',
    '连招流程': 'Combos',
    '＋ 新搭配': '+ New Loadout',
    '重命名': 'Rename',
    '＋ 自定义连招': '+ Custom Combo',
    '全部展开': 'Expand All',
    '全部收起': 'Collapse All',
    '图标目录（相对路径或 HTTPS）': 'Icon Directory (relative path or HTTPS)',
    '测试': 'Test',
    '恢复默认': 'Reset',
    '应用': 'Apply',
    '关闭': 'Close',
    '实时缩略预览（导出时按所选画质渲染）': 'Live thumbnail (export renders at the selected quality)',
    '实时缩略预览（导出将按高清版渲染）': 'Live thumbnail (export renders in HD)',
    '实时缩略预览（导出将按超清版渲染）': 'Live thumbnail (export renders in UHD)',
    '已满足配装目标': 'All targets met',
    '补齐推荐技能': 'Fill Recommended Moves',
    '自定义水印': 'Custom Watermark',
    '画质与胶片感': 'Quality & Film Grain',
    '高清版（5~8MB 目标）': 'HD (5–8 MB target)',
    '超清版（极致清晰）': 'UHD (maximum clarity)',
    '最高 1916×2052 · 超过 8 MB 自动微缩，目标 5～8 MB。': 'Up to 1916×2052 · auto-scales above 8 MB, targeting 5–8 MB.',
    '2554×2736 · 极致清晰细节，银盐胶片质感与色相差更鲜明。': '2554×2736 · Maximum detail, stronger silver-halide grain and chromatic aberration.',
    '取消': 'Cancel',
    '复制图片': 'Copy Image',
    '生成 PNG': 'Generate PNG',
    '实时缩略预览': 'Live thumbnail',
    '高清版': 'HD',
    '高清': 'HD',
    '超清版': 'UHD',
    '超清': 'UHD',
    '当前搭配': 'Current Loadout',
    '被': 'by',
    '替换': 'Replaced by',
    '克制': 'Countered by',
    '没有符合槽位约束的配装。': 'No build satisfies the slot constraints.',
    '后台计算失败，请检查参数后重试。': 'Solver failed. Check the inputs and try again.',
    '无法启动后台计算，请使用支持 Web Worker 的浏览器。': 'Could not start the background solver. Use a browser that supports Web Worker.',
    '请检查优化目标和局内加成的数值范围。': 'Check the objective and in-battle modifier ranges.',
    '招式总点数超出了可精确计算的数值范围。': 'Total move points exceed the exactly representable range.',
    '参数已更新，请重新计算': 'Inputs changed. Recalculate.',
    '参数已更新，请重新计算。': 'Inputs changed. Recalculate.',
    '计算中…': 'Calculating…',
    '已取消计算。': 'Calculation cancelled.',
    '配置链接无效，当前使用默认设置。': 'Invalid config link. Using default settings.',
    '请手动复制以下内容。': 'Please copy the following manually.',
    '未找到匹配的角色或变体。': 'No matching fighter or variant.',
    '正在加载攻略数据…': 'Loading guide data…',
    '完整攻略暂不可用，已加载内置样例。': 'Full guide unavailable. Built-in sample loaded.',
    '当前角色暂无连招参考，可用上方「自定义连招」自行编排。': 'No combo reference for this fighter yet. Use "Custom Combo" above to build one.',
    '我的连招': 'My Combos',
    '其他': 'Other',
    '角色通用': 'Fighter',
    '变体专属': 'Variant',
    '套用推荐配点目标': 'Apply Recommended Targets',
    '连招名称，例如 版边起手一套': 'Combo name, e.g. corner starter',
    '连招分类': 'Combo Category',
    '连招顺序': 'Combo Sequence',
    '保存连招': 'Save Combo',
    '清空': 'Clear',
    '至少加入一个动作。': 'Add at least one action.',
    '已保存到「我的连招」。': 'Saved to My Combos.',
    '编辑': 'Edit',
    '复制连招': 'Copy Combo',
    '连招文本': 'Combo Text',
    '前移': 'Move left',
    '后移': 'Move right',
    '移除': 'Remove',
    '点上面的卡片加入动作，按 ◀ ▶ 调整顺序': 'Click a card above to add an action; use ◀ ▶ to reorder',
    '全角色通用动作': 'Universal Actions',
    '改动自动保存在本机': 'Changes are saved locally',
    '未选择': 'Not selected',
    '不选择': 'None',
    '未分配': 'Unallocated',
    '空槽': 'Empty slot',
    '未选嘉宾': 'No Guest',
    '原铜': 'Bronze',
    '原银': 'Silver',
    '原金': 'Gold',
    '自然钻': 'Diamond',
    '等级': 'Level',
    '未录入': 'Empty',
    '自动': 'Auto',
    '当前': 'current',
    '锁定词条': 'Lock Stats',
    '锁定': 'Lock',
    '点数': 'Points',
    '点': 'pts',
    '生命%': 'HP%',
    '攻击%': 'ATK%',
    '攻击': 'Attack',
    '生命': 'HP',
    '血量': 'HP',
    '穿透': 'Piercing',
    '防御': 'Defense',
    '暴伤': 'Crit Damage',
    '暴击伤害': 'Crit Damage',
    '暴击率': 'Crit Rate',
    '暴击抗性': 'Crit Resistance',
    '抗性': 'Resistance',
    '准度': 'Accuracy',
    '元素增益': 'Element Bonus',
    '元素增益值': 'Element Bonus',
    '元素减益值': 'Element Penalty',
    '元素增效值': 'Element Bonus',
    '元素减效值': 'Element Penalty',
    '特招冷却': 'Special Cooldown',
    '特别招式冷却时间': 'Special Cooldown',
    '充条率': 'Meter Gain',
    '换人冷却': 'Tag Cooldown',
    '换人冷却时间': 'Tag Cooldown',
    '格挡效率': 'Block Proficiency',
    '格挡效率 %': 'Block Proficiency %',
    '防御 %': 'Defense %',
    '格挡效率+': 'Block Proficiency',
    'Debuff 抗性': 'Debuff Resistance',
    '其他功能': 'Utility',
    '特招': 'Special Move',
    '一级必杀': 'Blockbuster 1',
    '二级必杀': 'Blockbuster 2',
    '三级必杀': 'Blockbuster 3',
    '必杀': 'Blockbuster',
    '支援嘉宾': 'Guest',
    '基础攻击': 'Basic Attack',
    '移动 / 取消': 'Move / Cancel',
    '地面连': 'Ground String',
    '上挑浮空': 'Launcher',
    '射击': 'Shot',
    '冲刺攻击': 'Dash Attack',
    '普通射击': 'Normal Shot',
    '任意射击': 'Any Shot',
    '任意连招': 'Any Combo',
    '任意一级必杀': 'Any Blockbuster 1',
    '等待对手落地': 'Wait for landing',
    '等待对手起身': 'Wait for wakeup',
    '若对手距离过远需微调站位': 'Adjust spacing if the opponent is too far',
    '冲刺': 'Dash',
    '二段冲刺': 'Double Dash',
    '向后冲刺': 'Back Dash',
    '浮空': 'Launch',
    '蓄力': 'Charge',
    '蓄力攻击': 'Charged Attack',
    '投技': 'Throw',
    '待机': 'Idle',
    '装弹': 'Reload',
    '头槌': 'Headbutt',
    '飞头突进': 'Head Rush',
    '飞脑冲撞': 'Brain Ram',
    '飞脑导弹弹幕': 'Brain Missile Barrage',
    '切回伊莉莎形态': 'Switch back to Eliza',
    '换入攻击': 'Tag-in Attack',
    '霸气模式': 'Hype Mode',
    '巨龙充能': 'Dragon Charge',
    '标准连招': 'Standard Combo',
    '常规连招': 'Standard Route',
    '版边连招': 'Corner Combo',
    '情境 / 版边连招': 'Situational / Corner Combo',
    '基础衔接': 'Basic Route',
    '基础连段': 'Basic Combo',
    '基础射击衔接': 'Basic Shot Route',
    '闪电弹': 'Lightning Bolt',
    '冰弹': 'Ice Shot',
    '火焰弹': 'Flame Shot',
    '霰弹': 'Shotgun',
    '扫堂腿': 'Sweep',
    '贴身前冲': 'Close Rush',
    '强化状态': 'Empowered State',
    '延迟': 'delay',
    '小体型Fighter打 2 段，大体型打 3 段': '2 hits on small fighters, 3 on big fighters',
    '小体型Fighter打 2 段, 大体型打 3 段': '2 hits on small fighters, 3 on big fighters',
    '明星魅力强化连招': 'Star Power Combo',
    '伪连（起身压制）': 'Reset (Oki Pressure)',
    '半屏连招': 'Midscreen Combo',
    '1/3 屏弹墙连招': '1/3 Screen Wall Bounce',
    '待验证连招': 'Unverified Combo',
    '有头形态连招': 'Head-On Combo',
    '无头形态连招': 'Headless Combo',
    '近战压制流': 'Melee Pressure',
    '远程弹幕流': 'Zoning / Projectile',
    '仅限竞技模式': 'Competitive Only',
    '生成中…': 'Generating…',
    '复制中…': 'Copying…',
    '预览生成中…': 'Generating preview…',
    '预览暂不可用，仍可直接生成 PNG。': 'Preview unavailable; you can still generate the PNG.',
    '当前浏览器不支持直接复制图片，请点击「生成 PNG」保存。': 'This browser cannot copy images directly. Use "Generate PNG" instead.',
    '结果已更新，请重新打开导出。': 'Results changed. Reopen the export dialog.',
    '导入失败：请选择有效的 JSON 备份文件。': 'Import failed: choose a valid JSON backup.',
    '已导出本地配装 JSON 备份。': 'Local build JSON backup exported.',
    '已成功导入配装备份。': 'Build backup imported.',
    '已清空所有自定义词条。': 'All custom stats cleared.',
    '自定义面板预览': 'Custom Panel Preview',
    '实时汇总': 'Live Summary',
    '已应用推荐目标，点击「计算最优分配」即可求解。': 'Recommended targets applied. Click "Calculate Best Build" to solve.',
    '请先选择角色与变体。': 'Select a fighter and variant first.',
    '已载入方案': 'Loaded build',
    '已保存方案': 'Saved build',
    '已删除方案': 'Deleted build',
    '请输入配装方案名称：': 'Enter a build name:',
    '本地配装方案': 'Local Builds',
    '全部 BUFF / DEBUFF 的数值、叠加与克制': 'All BUFF / DEBUFF values, stacking, and counters',
    '收起': 'Collapse',
    '展开': 'Expand',
    '已复制': 'Copied',
    '已复制。': 'Copied.',
    '配置链接': 'Config Link',
    '配装文本': 'Build Text',
    '已导出': 'Exported',
    '已保存': 'Saved',
    '已删除': 'Deleted',
    '请输入有效的相对路径或 HTTPS 图标目录。': 'Enter a valid relative path or HTTPS icon directory.',
    '正在测试图标…': 'Testing icons…',
    '测试图标加载成功。': 'Icon test succeeded.',
    '无法加载测试图标，页面会显示类别徽章。': 'Could not load the test icon; category badges will be shown.',
    '已实时更新右侧面板汇总，点击「直接导出配装卡」即可出图。': 'Live summary updated on the right. Click "Export Build Card" to render.',
    '锁定当前词条': 'Lock current stats',
    '解除锁定': 'Unlock',
    '不要（0%）': 'None (0%)',
    '0 改估算（含补齐）': '0-change estimate (with fill)',
    '当前 EHP': 'Current EHP',
    '达标 EHP 极限': 'Target EHP ceiling',
    '达标伤害极限': 'Target damage ceiling',
    '理论极限': 'Theoretical ceiling',
    '选中档位': 'Selected tier',
    '无达标方案': 'No qualifying build',
    '现状 · 0 改': 'Current · 0 changes',
    '极限 · ': 'Ceiling · ',
    ' · ★ 推荐': ' · ★ Recommended',
    ' · ≥90% 理论涨幅': ' · ≥90% of theoretical gain',
    ' · 未达标': ' · Below target',
    '当前锁定和点数下，防御目标无法同时达到。': 'With the current locks and points, the defense targets cannot all be met.',
    '当前锁定和点数下，暴击率与穿透目标无法同时达到。': 'With the current locks and points, the Crit Rate and Piercing targets cannot both be met.',
    '最终生命 HP': 'Final HP',
    '改动性价比阶梯': 'Change Value Ladder',
    '最佳防御分配': 'Best Defense Allocation',
    '配装目标未同时达成': 'Build targets not all met',
    '未录入 → ': 'Empty → ',
    '（锁）': ' (locked)',
    '中性属性': 'Neutral',
    '精准 ·': 'Precision ·',
    'BB3 超出上限': 'BB3 limit exceeded',
    '死亡标记 · 暴击伤害 ×1.5': 'Death Mark · Crit Damage ×1.5',
    '满技能树（无爆分支）': 'Full Skill Tree (No Crit Branch)',
    '生命 HP%': 'HP%',
    '面板防御 DEF': 'Panel Defense',
    '招式暴击抗性': 'Move Crit Resistance',
    '通用推荐': 'Universal Recommendation',
    '防守': 'Defense',
    '裂隙进攻': 'Rift Offense',
    '裂隙防守样例': 'Rift Defense Sample',
    '搭配名称': 'Loadout Name',
    '选择角色与变种': 'Choose fighter and variant',
    '选择搭配': 'Choose loadout',
    '当前变种': 'Current variant',
    '该角色保存的搭配': 'Loadouts saved for this fighter',
    '上下滑动选择 · 点击 ✏️ 修改对应搭配名称': 'Scroll to choose · Tap ✏️ to rename that loadout',
    '＋ 新建搭配': '+ New loadout',
    '删除当前搭配': 'Delete current loadout',
    '修改搭配名称': 'Rename loadout',
    '保存名称': 'Save name',
    '输入搭配名称…': 'Enter a loadout name…',
    '名称不能为空。': 'Name cannot be empty.',
    '删除本组': 'Delete Group',
    '技能 1': 'Move 1',
    '技能 2': 'Move 2',
    '技能 3': 'Move 3',
    '技能 4': 'Move 4',
    '技能 5': 'Move 5',
    '招式槽 1': 'Move Slot 1',
    '招式槽 2': 'Move Slot 2',
    '招式槽 3': 'Move Slot 3',
    '招式槽 4': 'Move Slot 4',
    '招式槽 5': 'Move Slot 5',
    /* v27 compact workspace and export labels */
    '基础面板': 'Base Panel',
    '暴击率上限 100%，暴击伤害上限 200%': 'Crit Rate caps at 100%; Crit DMG caps at 200%',
    /* v38 fused loadout labels */
    '招式与点数': 'Moves & Points',
    '连招指南': 'Combo Guide',
    '连招': 'Combos',
    '套用推荐目标': 'Apply Recommended Targets',
    '支援嘉宾技能': 'Guest Star Move',
    '正在加载招式列表…': 'Loading moves…',
    '清空搜索': 'Clear search',
    '切换导出搭配': 'Switch export loadout',
    /* v142 codex cross-links from the optimizer */
    '角色图鉴': 'Fighter Codex',
    '图鉴': 'Codex',
  };

  /* Longer keys first: several labels are substrings of others. */
  const TERM_PAIRS = Object.entries(UI_EN)
    .filter(([zh]) => zh.length > 1)
    .sort((a, b) => b[0].length - a[0].length);
  const TERM_PAIRS_ES = Object.entries(UI_ES)
    .filter(([zh]) => zh.length > 1)
    .sort((a, b) => b[0].length - a[0].length);

  const namePairs = new Map();
  let sortedNames = [];
  const esNamePairs = new Map();
  let sortedEsNames = [];

  function addEsName(zh, es) {
    if (typeof zh !== 'string' || typeof es !== 'string') return;
    const key = zh.trim();
    const value = es.trim();
    if (!key || !value || key === value) return;
    esNamePairs.set(key, value);
  }
  function rebuildEsNames() {
    sortedEsNames = [...esNamePairs.entries()].sort((a, b) => b[0].length - a[0].length);
  }

  function addName(zh, en) {
    if (typeof zh !== 'string' || typeof en !== 'string') return;
    const key = zh.trim();
    const value = en.trim();
    if (!key || !value || key === value) return;
    namePairs.set(key, value);
  }
  function rebuildNames() {
    sortedNames = [...namePairs.entries()].sort((a, b) => b[0].length - a[0].length);
  }
  function registerVariants(variants) {
    if (!Array.isArray(variants)) return;
    for (const v of variants) {
      addName(v.chCN, CHAR_EN[v.ch]);
      addName(v.cn, v.en);
      addEsName(v.chCN, ES_DATA?.characters?.[v.ch] || CHAR_EN[v.ch]);
      addEsName(v.cn, ES_DATA?.variants?.[v.id] || v.en);
    }
    rebuildNames();
    rebuildEsNames();
  }
  function registerMoves(moves) {
    if (!moves || typeof moves !== 'object') return;
    allMoves = moves;
    for (const [id, move] of Object.entries(moves)) {
      if (!move || typeof move !== 'object') continue;
      addName(move.cn, move.en);
      addEsName(move.cn, ES_DATA?.moves?.[id] || move.en);
      if (move.type === 'GUEST' && typeof move.cn === 'string') {
        for (const part of move.cn.split('·')) addName(part, null);
      }
    }
    // Guest parts need their official English components, which are not
    // separately present in moves.json. They are already in the full `en`.
    for (const move of Object.values(moves)) {
      if (!move || move.type !== 'GUEST') continue;
      const zhParts = String(move.cn || '').split('·');
      const enParts = String(move.en || '').split(' · ');
      if (zhParts.length === 2 && enParts.length === 2) {
        addName(zhParts[0], enParts[0]);
        addName(zhParts[1], enParts[1]);
      }
    }
    rebuildNames();
    rebuildEsNames();
  }

  let allMoves = {};
  function localizedNames(pack) {
    if (pack._names?.moves === allMoves) return pack._names;
    const names = new Map();
    function add(zh, en, localized) {
      if (!localized) return;
      if (zh) { names.set(zh, localized); if (zh.includes('·')) names.set(zh.replace(/\s*·\s*/g, '·'), localized); }
      if (en && en !== localized) names.set(en, localized);
    }
    for (const v of variantsList() || []) {
      add(v.cn, v.en, pack.game.variants?.[v.id]);
      add(v.chCN, CHAR_EN[v.ch], pack.game.characters?.[v.ch]);
    }
    for (const [id, m] of Object.entries(allMoves)) add(m.cn, m.en, pack.game.moves?.[id]);
    const tokens = new Map([...Object.entries(pack.ui).filter(([key])=>key.length>1 && key.length<32 && !/[{}<]/.test(key)), ...names]);
    const localized = new Set([...Object.values(pack.ui),...names.values(),
      ...Object.values(pack.game.guestTitles || {}),...Object.values(pack.game.elements || {}),...Object.values(pack.game.tiers || {})]
      .filter(value => typeof value === 'string' && value.length > 0));
    const hanNames = [...new Set([...tokens.keys(), ...localized])]
      .filter(key => key.length >= 2 && /\p{Script=Han}/u.test(key) && (key.length <= 100 || tokens.has(key)))
      .sort((a,b) => b.length-a.length);
    const lexical = new RegExp(hanNames.map(k=>k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|'),'gu');
    return pack._names = { choices:names, localized, moves:allMoves, lexical, tokens };
  }

  function variantsList() {
    try { return typeof VARIANTS !== 'undefined' ? VARIANTS : global.VARIANTS; } catch { return global.VARIANTS; }
  }
  function charName(ch) {
    if (extra()) return extra().game.characters?.[ch] || CHAR_EN[ch] || ch;
    if (lang === 'en') return CHAR_EN[ch] || ch;
    if (lang === 'es') return ES_DATA?.characters?.[ch] || CHAR_EN[ch] || ch;
    return variantsList()?.find(v => v.ch === ch)?.chCN || ch;
  }
  function variantName(variant) {
    if (!variant) return '';
    if (extra()) return extra().game.variants?.[variant.id] || variant.en || variant.cn;
    if (lang === 'en') return variant.en || variant.cn;
    if (lang === 'es') return ES_DATA?.variants?.[variant.id] || variant.en || variant.cn;
    return variant.cn;
  }
  function moveName(move) {
    if (!move) return '';
    if (extra()) return extra().game.moves?.[move.id] || move.en || move.cn;
    if (lang === 'en') return move.en || move.cn;
    if (lang === 'es') return ES_DATA?.moves?.[move.id] || move.en || move.cn;
    return move.cn;
  }
  function guestTitle(move) {
    if (!move) return '';
    return extra()?.game.guestTitles?.[move.id] ||
      (lang === 'es' ? ES_DATA?.guestTitles?.[move.id] : '') ||
      moveName(move).split(/\s*·\s*/u).at(-1);
  }
  function elementName(value) {
    if (lang === 'zh') return value;
    const table = extra()?.game.elements || (lang === 'es' ? ELEMENT_ES : ELEMENT_EN);
    return table[value] || table[String(value || '').toLowerCase()] || value || '';
  }
  function tierName(tier) {
    if (extra()) return extra().game.tiers?.[tier] || TIER_EN[tier] || "";
    if (lang === 'es') return TIER_ES[tier] || '';
    return lang === 'en' ? (TIER_EN[tier] || '') : (TIER_ZH[tier] || '');
  }
  // Browser, backup and export notices added after the downloadable packs.
  // UI only; game strings must be looked up by ID, never translated as prose.
  const noticeLanguages = ['en', 'es', 'pt-br', 'ja', 'ko', 'fr', 'de', 'ru'];
  const notices = {
    "均分": ["Even","Igual","Igual","均等","균등","Égal","Gleich","Поровну"],
    "清空本招": ["Clear points","Borrar puntos","Zerar pontos","点を消去","점수 지우기","Effacer pts","Pkt. leeren","Сброс очков"],
    "按现有点数配词条": ["Use entered points","Usar puntos actuales","Usar pontos atuais","入力済みで配分","입력 점수로 배분","Points saisis","Punkte nutzen","По заданным очкам"],
    "补齐空位并配词条": ["Fill empty slots","Completar huecos","Preencher lacunas","空きを埋める","빈칸 채우기","Remplir les cases","Lücken füllen","Заполнить слоты"],
    "优化已录词条 {1}/{2}": ["Optimize {1}/{2} stats","Optimizar {1}/{2}","Otimizar {1}/{2}","入力済みを最適化 {1}/{2}","옵션 최적화 {1}/{2}","Optimiser {1}/{2}","Optimieren {1}/{2}","Улучшить {1}/{2}"],
    "精准覆盖": ["Guaranteed crit","Crítico fijo","Crítico certo","確定クリティカル","확정 치명타","Crit. garanti","Krit. sicher","Крит гарант."],
    "死眼覆盖": ["DEF ignored","Ignora DEF","Ignora DEF","防御無視","방어 무시","DÉF ignorée","DEF ignoriert","Без защиты"],
    "更多设置": ["More","Más","Mais","詳細","더 보기","Plus","Mehr","Ещё"],
    "查看完整配装": ["Show full build","Ver configuración","Ver configuração","全体を表示","전체 보기","Voir la configuration","Gesamten Build zeigen","Показать всё"],
    "只看改动": ["Changes only","Solo cambios","Só mudanças","変更のみ","변경만 보기","Modifications seules","Nur Änderungen","Только изменения"],
    "载入方案": ["Load build","Cargar","Carregar","構成を読込","세팅 불러오기","Charger","Build laden","Загрузить"],
    "载入招式": ["Load moves","Cargar movimientos","Carregar golpes","技を読込","기술 불러오기","Charger les coups","Moves laden","Загрузить приёмы"],
    "空白招式": ["New move set","Nuevo conjunto","Novo conjunto","技枠を新規作成","기술 세트 추가","Nouveau jeu","Neues Set","Новый набор"],
    "完整方案": ["Build","Config.","Config.","全構成","전체","Complet","Build","Сборка"],
    "仅招式": ["Moves","Movs.","Golpes","技のみ","기술만","Coups","Moves","Приёмы"],
    "招式、点数、词条和目标一起载入": ["Loads moves, points, stats and targets together","Carga movimientos, puntos, atributos y objetivos","Carrega golpes, pontos, atributos e metas","技・ポイント・能力・目標をまとめて読み込みます","기술, 점수, 옵션과 목표를 함께 불러옵니다","Charge coups, points, attributs et objectifs","Lädt Moves, Punkte, Werte und Ziele","Загружаются приёмы, очки, характеристики и цели"],
    "只更换招式，保留点数、词条和目标": ["Changes moves only. Keeps points, stats and targets.","Solo cambia movimientos. Conserva puntos, atributos y objetivos.","Só muda golpes. Mantém pontos, atributos e metas.","技だけを変更し、ポイント・能力・目標を保持します","기술만 변경하고 점수, 옵션, 목표는 유지합니다","Seuls les coups changent. Points, attributs et objectifs conservés.","Nur Moves ändern. Punkte, Werte und Ziele bleiben erhalten.","Меняются только приёмы. Очки, характеристики и цели сохраняются."],
    "重命名方案": ["Rename build","Renombrar","Renomear","名前を変更","이름 변경","Renommer","Umbenennen","Переименовать"],
    "方案名称": ["Build name","Nombre","Nome","構成名","세팅 이름","Nom","Name","Название"],
    "方案名称已存在": ["Name already in use","Nombre ya en uso","Nome já utilizado","その名前は使用中です","이미 사용 중인 이름입니다","Nom déjà pris","Name bereits vergeben","Имя уже используется"],
    "当前招式": ["Current moves","Movs. actuales","Golpes atuais","現在の技","현재 기술","Coups actuels","Aktive Moves","Текущие приёмы"],
    "招式组 {1}": ["Moves {1}","Movs. {1}","Golpes {1}","技セット {1}","기술 세트 {1}","Coups {1}","Set {1}","Набор {1}"],
    "已达满暴": ["100% Crit Rate reached", "100 % de prob. de crítico", "Taxa crítica de 100%", "クリティカル率100%達成", "치명타 확률 100% 달성", "Taux critique de 100 % atteint", "100 % Krit-Chance erreicht", "Шанс крита достиг 100%"],
    "技能搭配保存失败。": ["Could not save the loadout.", "No se pudo guardar la combinación.", "Não foi possível salvar a combinação.", "技の組み合わせを保存できませんでした。", "기술 조합을 저장하지 못했습니다.", "Impossible d’enregistrer la combinaison.", "Set konnte nicht gespeichert werden.", "Не удалось сохранить набор приёмов."],
    "当前画质生成失败，正在尝试较低分辨率。": ["Trying a lower resolution…", "Probando una resolución inferior…", "Tentando uma resolução mais baixa…", "解像度を下げて再試行中…", "더 낮은 해상도로 다시 시도 중…", "Nouvel essai avec une résolution inférieure…", "Versuch mit niedrigerer Auflösung…", "Пробуем более низкое разрешение…"],
    "已复制 720P 配装卡到剪贴板（浏览器限制，使用 PNG）": ["Copied the 720p card as PNG (browser limit)", "Carta de 720p copiada como PNG (límite del navegador)", "Carta em 720p copiada como PNG (limite do navegador)", "ブラウザの制限により720pのカードをPNGでコピーしました", "브라우저 제한으로 720p 카드를 PNG로 복사했습니다", "Carte 720p copiée en PNG (limite du navigateur)", "720p-Karte als PNG kopiert (Browserbeschränkung)", "Карта 720p скопирована в PNG (ограничение браузера)"],
    "部分素材未加载，可导出当前预览。": ["Some artwork is missing. You can export this preview.", "Faltan imágenes. Puedes exportar esta vista previa.", "Faltam imagens. Você pode exportar esta prévia.", "一部の画像を読み込めませんでした。現在のプレビューは書き出せます。", "일부 이미지를 불러오지 못했습니다. 현재 미리보기를 내보낼 수 있습니다.", "Certaines images manquent. Cet aperçu peut être exporté.", "Einige Bilder fehlen. Die Vorschau lässt sich exportieren.", "Часть изображений не загружена. Можно экспортировать текущий вид."],
    "预览生成失败，可重试导出。": ["Preview failed. Try exporting again.", "Error en la vista previa. Vuelve a exportar.", "Falha na prévia. Tente exportar novamente.", "プレビューを生成できませんでした。もう一度書き出してください。", "미리보기 생성에 실패했습니다. 다시 내보내세요.", "Échec de l’aperçu. Relancez l’export.", "Vorschau fehlgeschlagen. Erneut exportieren.", "Ошибка предпросмотра. Повторите экспорт."],
    "导出组件加载失败，请联网后重试。": ["Export unavailable. Retry when online.", "Exportación no disponible. Reconéctate y vuelve a intentarlo.", "Exportação indisponível. Tente de novo quando estiver online.", "書き出し機能を読み込めませんでした。オンラインで再試行してください。", "내보내기를 불러오지 못했습니다. 온라인 상태에서 다시 시도하세요.", "Export indisponible. Réessayez une fois en ligne.", "Export nicht verfügbar. Online erneut versuchen.", "Экспорт недоступен. Подключитесь к сети и повторите попытку."],
    "原画质生成失败，已改用 {1} 导出 {2}": ["Original quality unavailable. Exported {2} at {1}.", "No se pudo usar la calidad original. Se ha exportado {2} en {1}.", "Qualidade original indisponível. {2} exportado em {1}.", "元の画質で生成できなかったため、{1}で{2}を書き出しました。", "원본 화질로 생성하지 못해 {2}을(를) {1}로 내보냈습니다.", "Qualité initiale indisponible. Export de {2} en {1}.", "Originalqualität nicht verfügbar. {2} in {1} exportiert.", "Исходное качество недоступно. Файл {2} экспортирован в качестве {1}."],
    "保存失败，浏览器无法写入方案。": ["Could not save this build in your browser.", "El navegador no pudo guardar la build.", "O navegador não conseguiu salvar a configuração.", "ブラウザにビルドを保存できませんでした。", "브라우저에 빌드를 저장하지 못했습니다.", "Le navigateur n’a pas pu enregistrer la configuration.", "Der Browser konnte den Build nicht speichern.", "Браузеру не удалось сохранить сборку."],
    "方案已更新，请重新选择。": ["Build changed. Select it again.", "La build ha cambiado. Vuelve a seleccionarla.", "A configuração mudou. Selecione-a novamente.", "ビルドが変更されました。選択し直してください。", "빌드가 변경되었습니다. 다시 선택하세요.", "La configuration a changé. Sélectionnez-la à nouveau.", "Build geändert. Bitte erneut auswählen.", "Сборка изменилась. Выберите её снова."],
    "删除失败，浏览器无法写入方案。": ["Could not delete this build from your browser.", "El navegador no pudo eliminar la build.", "O navegador não conseguiu excluir a configuração.", "ブラウザからビルドを削除できませんでした。", "브라우저에서 빌드를 삭제하지 못했습니다.", "Le navigateur n’a pas pu supprimer la configuration.", "Der Browser konnte den Build nicht löschen.", "Браузеру не удалось удалить сборку."],
    "导入失败：浏览器无法保存备份。": ["Import failed. The browser could not save the backup.", "Error al importar. El navegador no pudo guardar la copia.", "Falha na importação. O navegador não conseguiu salvar o backup.", "バックアップを保存できず、読み込みに失敗しました。", "브라우저에 백업을 저장할 수 없어 가져오기에 실패했습니다.", "Échec de l’import. Le navigateur n’a pas pu enregistrer la sauvegarde.", "Import fehlgeschlagen. Der Browser konnte die Sicherung nicht speichern.", "Ошибка импорта. Браузер не смог сохранить резервную копию."],
    "备份中没有新增项目。": ["No new items in this backup.", "No hay elementos nuevos en esta copia.", "Não há itens novos neste backup.", "バックアップに新しい項目はありません。", "백업에 새 항목이 없습니다.", "Aucun nouvel élément dans cette sauvegarde.", "Keine neuen Einträge in der Sicherung.", "В резервной копии нет новых данных."],
    "已合并导入 {1} 项。": ["Imported items: {1}.", "Elementos importados: {1}.", "Itens importados: {1}.", "{1}件を取り込みました。", "항목 {1}개를 가져왔습니다.", "Éléments importés : {1}.", "Importierte Einträge: {1}.", "Импортировано записей: {1}."],
    "已保留 {1} 项现有草稿。": ["Existing drafts kept: {1}.", "Borradores conservados: {1}.", "Rascunhos mantidos: {1}.", "既存の下書き{1}件を保持しました。", "기존 초안 {1}개를 유지했습니다.", "Brouillons conservés : {1}.", "Beibehaltene Entwürfe: {1}.", "Сохранено черновиков: {1}."],
  };
  function notice(key, target) {
    return notices[key]?.[noticeLanguages.indexOf(target)];
  }

  // Fill one dictionary entry at a time. Official names, custom names and
  // preformatted numbers are opaque values, including dots and braces.
  function formatUI(key, ...values) {
    const dictionary = extra()?.ui || (lang === 'es' ? UI_ES : lang === 'en' ? UI_EN : null);
    const template = dictionary?.[key] ?? notice(key, lang) ?? key;
    const offset = key.includes('{0}') ? 0 : 1;
    return template.replace(/\{(\d+)\}/g, (match, n) => values[Number(n) - offset] ?? match);
  }

  function statName(zh) {
    if (extra()) return extra().ui[zh] || UI_EN[zh] || zh;
    if (lang === 'es') return UI_ES[zh] || zh;
    return lang === 'en' ? (UI_EN[zh] || zh) : zh;
  }
  function t(zh, en) {
    const message = notice(zh, lang);
    if (message) return message;
    if (extra()) return translateCore(zh) !== zh ? translateCore(zh) : (en || zh);
    if (lang === 'es') return UI_ES[zh] || en;
    return lang === 'en' ? en : zh;
  }

  function translateVariantLabel(core) {
    const m = core.match(/^(.+?)（([铜银金钻])·(.+?)）$/);
    if (!m) return '';
    const found = variantsList()?.find(v => v.cn === m[1] || v.en === m[3]);
    if (!found) return '';
    if (lang === 'zh') return core;
    return `${found.en || m[3]} (${TIER_EN[TIER_ZH.indexOf(m[2])] || 'Diamond'})`;
  }

  function translateVariantLabelES(core) {
    const m = core.match(/^(.+?)（([铜银金钻])·(.+?)）$/);
    if (!m) return '';
    const found = variantsList()?.find(v => v.cn === m[1] || v.en === m[3]);
    if (!found) return '';
    return `${ES_DATA?.variants?.[found.id] || found.en || m[3]} (${TIER_ES[TIER_ZH.indexOf(m[2])] || 'Diamante'})`;
  }

  function translateGuidePattern(core) {
    let m;
    if ((m = core.match(/^标准连招\s*(\d+)$/))) return `Standard Combo ${m[1]}`;
    if ((m = core.match(/^情境\s*\/\s*版边连招\s*(\d+)$/))) return `Situational / Corner Combo ${m[1]}`;
    if ((m = core.match(/^版边连招\s*(\d+)$/))) return `Corner Combo ${m[1]}`;
    if ((m = core.match(/^基础衔接\s*(\d+)$/))) return `Basic Route ${m[1]}`;
    if ((m = core.match(/^常规连招\s*(\d+)$/))) return `Standard Route ${m[1]}`;
    if ((m = core.match(/^明星魅力强化连招\s*(\d+)$/))) return `Star Power Combo ${m[1]}`;
    if ((m = core.match(/^伪连（起身压制）\s*(\d+)$/))) return `Reset (Oki Pressure) ${m[1]}`;
    if ((m = core.match(/^半屏连招\s*(\d+)$/))) return `Midscreen Combo ${m[1]}`;
    if ((m = core.match(/^1\/3\s*屏弹墙连招\s*(\d+)$/))) return `1/3 Screen Wall Bounce ${m[1]}`;
    if ((m = core.match(/^待验证连招\s*(\d+)$/))) return `Unverified Combo ${m[1]}`;
    if ((m = core.match(/^有头形态连招\s*(\d+)$/))) return `Head-On Combo ${m[1]}`;
    if ((m = core.match(/^无头形态连招\s*(\d+)$/))) return `Headless Combo ${m[1]}`;
    if ((m = core.match(/^搭配\s*(\d+)$/))) return `Loadout ${m[1]}`;
    if ((m = core.match(/^技能\s*(\d+)$/))) return `Move ${m[1]}`;
    if ((m = core.match(/^角色通用\s*·\s*(.+)$/))) return `Fighter · ${m[1]}`;
    if ((m = core.match(/^难度\s*(\d+)$/))) return `Difficulty ${m[1]}`;
    if ((m = core.match(/^(\d+)\s*条\s*\/\s*(\d+)\s*类$/))) return `${m[1]} combos / ${m[2]} categories`;
    if ((m = core.match(/^(\d+)\s*\/\s*5\s*技能$/))) return `${m[1]} / 5 Moves`;
    if ((m = core.match(/^(\d+)\s*\/\s*5\s*技能\s*·\s*BB3\s*(\d+)\s*\/\s*1(.*)$/))) {
      const tail = (m[3] || '').replace('· 超限', ' · Over limit').replace(/· 补入 (\d+) 招/, ' · +$1 moves');
      return `${m[1]} / 5 Moves · BB3 ${m[2]} / 1${tail}`;
    }
    if ((m = core.match(/^有效穿透\s*([\d.]+)%\s*(?:（面板\s*([\d.]+)%）)?\s*·\s*有效暴击率\s*([\d.]+)%(?:\s*·\s*无爆分支 · 暴击不作为目标，余点补功能词条)?\s*·\s*(允许溢出（优先满值）|最多溢出 3%（优先最佳攻防）|严格不溢出)$/))) {
      return `Effective Piercing ${m[1]}%${m[2] ? ` (Panel ${m[2]}%)` : ''} · Effective Crit Rate ${m[3]}%${core.includes('无爆分支 · 暴击不作为目标') ? ' · No Crit Branch · crit is not targeted; spare points fill utility' : ''} · ${m[4] === '严格不溢出' ? 'Strict no overflow' : m[4].includes('3%') ? 'Max +3% overflow' : m[4].includes('3%') ? 'Up to +3 percentage points' : 'Allow overflow'}`;
    }
    if ((m = core.match(/^BB3\s*(\d+)\s*\/\s*1(.*)$/))) return `BB3 ${m[1]} / 1${m[2] ? m[2].replace('· 超限', ' · Over limit') : ''}`;
    if ((m = core.match(/^补入\s*(\d+)\s*招$/))) return `+${m[1]} moves`;
    if ((m = core.match(/^改动\s*(\d+)\s*处$/))) return `${m[1]} changes`;
    if ((m = core.match(/^最少重洗\s*(\d+)\s*步（含中转）$/))) return `Min. ${m[1]} retake steps (incl. transfers)`;
    if ((m = core.match(/^含互换 · 需中转 \+(\d+) 步$/))) return `with swaps · +${m[1]} transfer steps`;
    if ((m = core.match(/^角色技能\s*·\s*(.+)$/))) return `Fighter Moves · ${m[1]}`;
    return '';
  }

  function translateDynamicPattern(core) {
    let m;
    if ((m = core.match(/^(\d+)\s*\/\s*19\s*点$/))) return `${m[1]} / 19 pts`;
    if ((m = core.match(/^词条\s*(\d+\/3)(🔒)?$/))) return `Stats ${m[1]}${m[2] || ''}`;
    if ((m = core.match(/^(.+?)已复制。$/))) return `${m[1]} copied.`;
    if ((m = core.match(/^已载入方案「(.+)」。$/))) return `Loaded build "${m[1]}".`;
    if ((m = core.match(/^已保存方案「(.+)」。$/))) return `Saved build "${m[1]}".`;
    if ((m = core.match(/^已删除方案「(.+)」。$/))) return `Deleted build "${m[1]}".`;
    if ((m = core.match(/^已导出\s+(.+?)（([\d.]+) MB · ([\d.]+)s）$/))) return `Exported ${m[1]} (${m[2]} MB · ${m[3]}s)`;
    if ((m = core.match(/^已复制\s*PNG 配装卡到剪贴板（([\d.]+) MB · ([\d.]+)s）$/))) return `Copied PNG to clipboard (${m[1]} MB · ${m[2]}s)`;
    if ((m = core.match(/^导出失败：(.+)$/))) return `Export failed: ${UI_EN[m[1]] || m[1]}`;
    if ((m = core.match(/^复制失败（可直接保存图片）：(.+)$/))) return `Copy failed. You can still save the image. ${UI_EN[m[1]] || m[1]}`;
    if ((m = core.match(/^(.+?)的点数须为可精确表示的非负整数。$/))) return `${m[1]} points must be exactly representable non-negative integers.`;
    if ((m = core.match(/^(.+?)的点数须为非负整数。$/))) return `${m[1]} points must be non-negative integers.`;
    if ((m = core.match(/^(.+?)的词条有重复。$/))) return `${m[1]} has duplicate stats.`;
    if ((m = core.match(/^(.+?)的词条有重复，请检查。$/))) return `${m[1]} has duplicate stats. Check it.`;
    if ((m = core.match(/^(.+?)有锁定的槽位尚未录入词条。$/))) return `${m[1]} has a locked slot with no stat selected.`;
    if ((m = core.match(/^支援嘉宾的点数合计最多 19 点。$/))) return 'Guest points are capped at 19.';
    if ((m = core.match(/^(.+?) ([\d.]+)%，低于目标 ([\d.]+)%。$/))) return `${m[1]} ${m[2]}%, below the ${m[3]}% target.`;
    if ((m = core.match(/^推荐 (\d+) (步|处)，距极限 ([\d.]+)%(?:，拿到 ([\d.]+)% 的理论涨幅)?。$/))) {
      const unit = m[2] === '步' ? 'steps' : 'changes';
      return `Recommended ${m[1]} ${unit}, ${m[3]}% from the ceiling${m[4] ? `, capturing ${m[4]}% of the theoretical gain` : ''}.`;
    }
    if ((m = core.match(/^所选档位实际只需 (\d+) (步|处)。$/))) return `This tier only needs ${m[1]} ${m[2] === '步' ? 'steps' : 'changes'}.`;
    if ((m = core.match(/^未录入的词条按 0 改动补齐，当前( EHP|伤害)为估算值。$/))) return `Unfilled stats are treated as 0 changes; current ${m[1].trim() === 'EHP' ? 'EHP' : 'damage'} is an estimate.`;
    if ((m = core.match(/^目标暴击率 ([\d.]+)%(（严格）)?$/))) return `Crit Rate target ${m[1]}%${m[2] ? ' (strict)' : ''}`;
    if ((m = core.match(/^目标穿透 ([\d.]+)% · 对手 DEF ([\d.]+)%$/))) return `Piercing target ${m[1]}% · Enemy DEF ${m[2]}%`;
    if ((m = core.match(/^有效穿透 ([\d.]+)%$/))) return `Effective Piercing ${m[1]}%`;
    if ((m = core.match(/^有效暴击率 ([\d.]+)%$/))) return `Effective Crit Rate ${m[1]}%`;
    if ((m = core.match(/^元素增益 ([\d.]+)%（含基础 20%）$/))) return `Element Bonus ${m[1]}% (includes base 20%)`;
    if ((m = core.match(/^激怒伤害 ×([\d.]+)$/))) return `Enrage damage ×${m[1]}`;
    if ((m = core.match(/^当前锁定词条已超过属性上限，无法在严格不溢出条件下求解，已自动放宽上限限制。$/))) return 'Locked stats exceed the caps; the solver relaxed the no-overflow limit to find a build.';
    if ((m = core.match(/^当前锁定\/点数无法将溢出控制在 3% 内，已自动放宽上限限制。$/))) return 'No solution fits within +3 percentage points with the current points and locks; a relaxed result is shown.';
    if ((m = core.match(/^面板穿透 ([\d.]+)%，低于 ([\d.]+)% 的目标。$/))) return `Panel Piercing ${m[1]}%, below the ${m[2]}% target.`;
    if ((m = core.match(/^面板暴击率 ([\d.]+)%，低于 ([\d.]+)% 的目标。$/))) return `Panel Crit Rate ${m[1]}%, below the ${m[2]}% target.`;
    if ((m = core.match(/^放开最低词条目标后，EHP 可再提升 ([\d.]+)%。$/))) return `Relaxing the minimum stat targets could raise EHP by ${m[1]}%.`;
    if ((m = core.match(/^对手穿透 ([\d.]+)% · 暴击率 ([\d.]+)% · 暴伤 ([\d.]+)%$/))) return `Enemy Piercing ${m[1]}% · Crit Rate ${m[2]}% · Crit Damage ${m[3]}%`;
    if ((m = core.match(/^抗性 ([\d.]+)%(?: · 准度 ([\d.]+)%)?(?: · 不要暴击抗性)?$/))) return `Resistance ${m[1]}%${m[2] ? ` · Accuracy ${m[2]}%` : ''}${core.includes('不要暴击抗性') ? ' · No Crit Resistance' : ''}`;
    if ((m = core.match(/^最终生命 ([\d,]+) · EHP ([\d,]+)$/))) return `Final HP ${m[1]} · EHP ${m[2]}`;
    if ((m = core.match(/^有效防御 ([\d.]+)% · 对手有效暴击率 ([\d.]+)% · 技能树防御 ([\d.]+)% · (严格不溢出|最多溢出 3%（优先最佳攻防）|允许溢出（优先满值）)(?: · 不堆暴击抗性)?$/))) return `Effective Defense ${m[1]}% · Enemy Effective Crit Rate ${m[2]}% · Skill Tree Defense ${m[3]}% · ${m[4] === '严格不溢出' ? 'Strict no overflow' : m[4].includes('3%') ? 'Max +3% overflow' : m[4].includes('3%') ? 'Up to +3 percentage points' : 'Allow overflow'}${core.includes('不堆暴击抗性') ? ' · No Crit Resistance' : ''}`;
    if ((m = core.match(/^锁定词条（(\d+)）$/))) return `Lock Stats (${m[1]})`;
    if ((m = core.match(/^已存方案（(\d+)）$/))) return `Saved Builds (${m[1]})`;
    if ((m = core.match(/^缩略预览 · (高清版|超清版)$/))) return `Preview · ${m[1] === '高清版' ? 'HD' : 'UHD'}`;
    if ((m = core.match(/^槽\s*(\d+)\s*·\s*(未录入|自动)$/))) return `Slot ${m[1]} · ${m[2] === '自动' ? 'Auto' : 'Empty'}`;
    if ((m = core.match(/^技能\s*(\d+)\s*·\s*空槽$/))) return `Move ${m[1]} · Empty slot`;
    if ((m = core.match(/^(.+?)槽位\s*(\d+)\s*当前词条$/))) return `${m[1]} slot ${m[2]} current stat`;
    if ((m = core.match(/^(.+?)槽位\s*(\d+)\s*点数$/))) return `${m[1]} slot ${m[2]} points`;
    if ((m = core.match(/^(.+?)槽位\s*(\d+)\s*锁定词条$/))) return `${m[1]} slot ${m[2]} locked stats`;
    if ((m = core.match(/^(.+?)槽位\s*(\d+)\s*锁定$/))) return `${m[1]} slot ${m[2]} lock`;
    if ((m = core.match(/^技能\s*(\d+)$/))) return `Move ${m[1]}`;
    if ((m = core.match(/^(\d+)\s*点$/))) return `${m[1]} pts`;
    if ((m = core.match(/^(\d+)\s*步$/))) return `${m[1]} steps`;
    if ((m = core.match(/^(\d+)\s*层$/))) return `${m[1]} stacks`;
    if ((m = core.match(/^(.+?)\s*[x×]\s*(\d+)$/))) return `${m[1]} ×${m[2]}`;
    if ((m = core.match(/^(特招冷却|准度|充条率|换人冷却|生命)（目标 ≥([\d.]+)%）$/))) {
      const label = { '特招冷却': 'Special Cooldown', '准度': 'Accuracy', '充条率': 'Meter Gain', '换人冷却': 'Tag Cooldown', '生命': 'HP' }[m[1]];
      return `${label} (target ≥${m[2]}%)`;
    }
    if ((m = core.match(/^有效穿透 ([\d.]+)%，低于 ([\d.]+)% 的目标。$/))) {
      return `Effective Piercing ${m[1]}% is below the ${m[2]}% target.`;
    }
    if ((m = core.match(/^(特招冷却|准度|充条率|换人冷却|生命) ([\d.]+)%，低于额外要求 ([\d.]+)%。$/))) {
      const label = { '特招冷却': 'Special Cooldown', '准度': 'Accuracy', '充条率': 'Meter Gain', '换人冷却': 'Tag Cooldown', '生命': 'HP' }[m[1]];
      return `${label} ${m[2]}% is below the extra target ${m[3]}%.`;
    }
    return '';
  }

  const ES_PHRASES = [
    ['Up to +3 percentage points', 'Hasta +3 puntos porcentuales'],
    ['Situational / Corner Combo', 'Combo situacional / en esquina'],
    ['1/3 Screen Wall Bounce', 'Rebote de pared a 1/3 de pantalla'],
    ['Saved Builds', 'Builds guardadas'],
    ['Empty', 'Vacío'],
    ['current stat', 'estadística actual'],
    ['lock stats', 'bloquear estadísticas'],
    ['Lock Stats', 'Bloquear estadísticas'],
    ['Effective Crit Rate', 'Prob. de crítico efectiva'],
    ['Enemy Effective Crit Rate', 'Prob. de crítico efectiva del rival'],
    ['Effective Piercing', 'Perforación efectiva'],
    ['Effective Defense', 'Defensa efectiva'],
    ['Skill Tree Defense', 'Defensa del árbol de habilidades'],
    ['No Crit Branch', 'Sin rama de crítico'],
    ['Strict no overflow', 'Sin exceso (estricto)'],
    ['Allow overflow', 'Permitir exceso'],
    ['Standard Combo', 'Combo estándar'],
    ['Corner Combo', 'Combo en esquina'],
    ['Star Power Combo', 'Combo de Star Power'],
    ['Reset (Oki Pressure)', 'Reset (presión al levantarse)'],
    ['Midscreen Combo', 'Combo a media pantalla'],
    ['Unverified Combo', 'Combo por verificar'],
    ['Head-On Combo', 'Combo con cabeza'],
    ['Headless Combo', 'Combo sin cabeza'],
    ['Basic Route', 'Ruta básica'],
    ['Standard Route', 'Ruta estándar'],
    ['In-Battle ATK', 'Ataque en combate'],
    ['Final HP', 'Salud final'],
    ['Panel Piercing', 'Perforación del panel'],
    ['Crit Rate target', 'Objetivo de prob. de crítico'],
    ['Piercing target', 'Objetivo de perforación'],
    ['Enemy DEF', 'Defensa del rival'],
    ['Element Bonus', 'Bonificación elemental'],
    ['Enrage damage', 'Daño de ira'],
    ['Over limit', 'Sobre el límite'],
    ['retake steps', 'pasos de reajuste'],
    ['transfer steps', 'pasos de traslado'],
    ['Locked stats exceed the caps; the solver relaxed the no-overflow limit to find a build.', 'Las estadísticas bloqueadas superan los límites; el solver relajó el límite de exceso para encontrar una build.'],
    ['Relaxing the minimum stat targets could raise EHP by', 'Relajar los objetivos mínimos de estadísticas podría aumentar la EHP un'],
    ['Unfilled stats are treated as 0 changes; current', 'Las estadísticas vacías se tratan como 0 cambios; la'],
    ['Crit Rate', 'Prob. de crítico'],
    ['Crit Damage', 'Daño crítico'],
    ['Crit Resistance', 'Resistencia a críticos'],
    ['Meter Gain', 'Ganancia de medidor'],
    ['Tag Cooldown', 'Recarga de relevo'],
    ['Special Cooldown', 'Recarga de mov. especial'],
    ['Block Proficiency', 'Eficacia de bloqueo'],
    ['Debuff Resistance', 'Resistencia a efectos negativos'],
    ['Damage', 'Daño'],
    ['Defense', 'Defensa'],
    ['Health', 'Salud'],
    ['Attack', 'Ataque'],
    ['Accuracy', 'Precisión'],
    ['Resistance', 'Resistencia'],
    ['Piercing', 'Perforación'],
    ['Guest', 'Invitado'],
    ['Moves', 'Movimientos'],
    ['Move', 'Movimiento'],
    ['Loadout', 'Combinación'],
    ['Fighter', 'Personaje'],
    ['Difficulty', 'Dificultad'],
    ['Stats', 'Estadísticas'],
    ['Points', 'Puntos'],
    ['Point', 'Punto'],
    ['Slot', 'Ranura'],
    ['steps', 'pasos'],
    ['changes', 'cambios'],
    ['stacks', 'cargas'],
    ['copied', 'copiado'],
    ['per hit', 'por golpe'],
  ].sort((a, b) => b[0].length - a[0].length);

  const ELEMENT_EN_TO_ES = {
    Wind: 'Aire', Air: 'Aire', Dark: 'Oscuridad', Fire: 'Fuego', Light: 'Luz', Neutral: 'Neutral', Water: 'Agua',
    wind: 'Aire', air: 'Aire', dark: 'Oscuridad', fire: 'Fuego', light: 'Luz', neutral: 'Neutral', water: 'Agua',
  };

  function translateEnglishPhrases(text) {
    let out = text;
    for (const [en, es] of ES_PHRASES) {
      if (out.includes(en)) out = out.split(en).join(es);
    }
    return out;
  }

  function planCostCopy(core, dictionary) {
    // A partial plan counts only known slots; a selected alternative need not have the global minimum cost.
    if (!core.startsWith('已录入词条需') && !core.startsWith('重洗 ')) return null;
    const match = /\d+/.exec(core);
    if (!match) return null;
    return dictionary[core.replace(match[0], '{0}')]?.replace('{0}', match[0]) || null;
  }

  function translateCoreEN(core) {
    if (!core) return core;
    if (Object.prototype.hasOwnProperty.call(UI_EN, core)) return UI_EN[core];
    const cost = planCostCopy(core, UI_EN);
    if (cost) return cost;

    const variant = translateVariantLabel(core);
    if (variant) return variant;

    const guide = translateGuidePattern(core);
    const dynamic = translateDynamicPattern(core);
    let out = guide || dynamic || core;
    out = out.replace(/^([风暗火光水无])\s*·\s*/u, (_, e) => `${ELEMENT_EN[e] || e} · `);
    for (const [zh, en] of sortedNames) {
      if (out.includes(zh)) out = out.split(zh).join(en);
    }
    for (const [zh, en] of TERM_PAIRS) {
      if (out.includes(zh)) out = out.split(zh).join(en);
    }
    out = out
      .replace(/(\d+)\s*点/g, '$1 pts')
      .replace(/(\d+)\s*步/g, '$1 steps')
      .replace(/(\d+)\s*处/g, '$1 changes')
      .replace(/(\d+)\s*层/g, '$1 stacks')
      .replace(/(\d+)\s*条/g, '$1 entries')
      .replace(/\s*·\s*/g, ' · ')
      .replace(/（/g, ' (')
      .replace(/）/g, ')')
      .replace(/：/g, ': ')
      .replace(/，/g, ', ')
      .replace(/、/g, ', ')
      .replace(/\s{2,}/g, ' ');
    return out;
  }

  function translateCoreES(core) {
    if (!core) return core;
    if (Object.prototype.hasOwnProperty.call(UI_ES, core)) return UI_ES[core];
    // UI input is authored in Chinese. Never run English substring replacement
    // on already-localized text (e.g. Ultraviolenta -> Ultraviolentaa).
    if (!/\p{Script=Han}/u.test(core)) return core;
    const cost = planCostCopy(core, UI_ES);
    if (cost) return cost;
    const critShortfall = core.match(/^面板暴击率 ([\d.]+)%，低于 ([\d.]+)% 的目标。$/u);
    if (critShortfall) return `Prob. de crítico: ${critShortfall[1]} %, por debajo del objetivo del ${critShortfall[2]} %.`;

    const variant = translateVariantLabelES(core);
    if (variant) return variant;

    let out = translateGuidePattern(core) || translateDynamicPattern(core) || '';
    if (!out) {
      const en = translateCoreEN(core);
      out = en !== core ? en : core;
    }
    out = translateEnglishPhrases(out);
    out = out.replace(/(^|·\s*)([风暗火光水无])(?=\s*·)/gu, (_, pre, e) => `${pre}${ELEMENT_ES[e] || e}`);
    out = out.replace(/(^|·\s*)(Wind|Dark|Fire|Light|Neutral|Water)(?=\s*·)/gi,
      (_, pre, e) => `${pre}${ELEMENT_EN_TO_ES[e] || e}`);
    for (const [zh, es] of sortedEsNames) {
      const en = namePairs.get(zh);
      if (en && en.length > 2 && out.includes(en)) out = out.split(en).join(es);
      if (out.includes(zh)) out = out.split(zh).join(es);
    }
    for (const [zh, es] of TERM_PAIRS_ES) {
      if (out.includes(zh)) out = out.split(zh).join(es);
    }
    out = out
      .replace(/(\d+)\s*点/g, '$1 pts')
      .replace(/(\d+)\s*步/g, '$1 pasos')
      .replace(/(\d+)\s*处/g, '$1 cambios')
      .replace(/(\d+)\s*层/g, '$1 cargas')
      .replace(/(\d+)\s*条/g, '$1 entradas')
      .replace(/\s*·\s*/g, ' · ')
      .replace(/（/g, ' (')
      .replace(/）/g, ')')
      .replace(/：/g, ': ')
      .replace(/，/g, ', ')
      .replace(/、/g, ', ')
      .replace(/\s{2,}/g, ' ');
    return out;
  }

  function translateCore(core, target = lang) {
    if (!core) return core;
    const message = notice(core, target);
    if (message) return message;
    if (target === 'en') return translateCoreEN(core);
    if (target === 'es') return translateCoreES(core);
    const pack = extra(target);
    if (!pack) return core;
    const slot = core.match(/^槽\s*([123])\s*·\s*(未录入|自动)$/u);
    if (slot) return pack.ui['槽位 ' + slot[1]] + ' · ' + pack.ui[slot[2]];
    const {choices, localized, lexical, tokens} = localizedNames(pack);
    if (localized.has(core)) return core;
    const part = item => choices.get(item) || pack.ui[item] ||
      (item.trim() && item.length < core.length ? translateText(item,target) : item);
    const direct = choices.get(core) || pack.ui[core];
    if (direct) return direct;
    const variant = core.match(/^(.+?)（([铜银金钻])·(.+?)）$/u);
    if (variant) {
      const localizedName = choices.get(variant[1]) || variant[3];
      return `${localizedName} (${pack.game.tiers?.[TIER_ZH.indexOf(variant[2])] || variant[2]})`;
    }
    const indexed = core.match(/^(.+?)\s+(\d+)$/u);
    if (indexed && pack.ui[indexed[1]]) return `${pack.ui[indexed[1]]} ${indexed[2]}`;
    if (core.includes(' · ')) {
      const chunks = core.split(' · ');
      if (chunks.length > 1) {
        const result = chunks.map(chunk => translateCore(chunk, target)).join(' · ');
        if (result !== core) return result;
      }
    }
    const pattern = locales.translate(pack, core, part);
    if (pattern) return pattern;
    let out = core.replace(/(^|·\s*)([风暗火光水无])(?=\s*·)/gu,
      (_, pre, e) => pre + (pack.game.elements?.[e] || e));
    return out.replace(lexical, word => localized.has(word) ? word : tokens.get(word) || word);
  }

  function translateText(value, target = lang) {
    if (target === 'zh' || typeof value !== 'string' || !value) return value;
    const leading = value.match(/^\s*/)[0];
    const trailing = value.match(/\s*$/)[0];
    const core = value.trim();
    if (!core) return value;
    if (extra(target) && core.includes('\n')) return leading + core.split('\n').map(line => translateText(line,target)).join('\n') + trailing;
    const translated = translateCore(core, target);
    if (translated === core) return value;
    return leading + translated + trailing;
  }

  function translateAttr(value, target = lang) {
    if (target === 'zh' || !value) return value;
    if (extra(target)) return translateText(value, target);
    const moveSkill = value.match(/^(技能\s*\d+)技能$/);
    if (moveSkill) return `${translateText(moveSkill[1], target)} ${target === 'es' ? 'movimiento' : 'move'}`;
    const moveStats = value.match(/^(技能\s*\d+|支援嘉宾)词条$/);
    if (moveStats) return `${translateText(moveStats[1], target)} ${target === 'es' ? 'estadísticas' : 'stats'}`;
    const m = value.match(/^(技能|支援嘉宾)(?:\s*(\d+))?\s*槽位\s*(\d+)\s*(当前词条|点数|锁定词条|锁定)$/);
    if (m) {
      const es = target === 'es';
      const move = m[1] === '技能'
        ? `${es ? 'Movimiento' : 'Move'}${m[2] ? ` ${m[2]}` : ''}`
        : (es ? 'Invitado' : 'Guest');
      const kind = m[4] === '当前词条'
        ? (es ? 'estadística actual' : 'current stat')
        : m[4] === '点数'
        ? (es ? 'puntos' : 'points')
        : m[4] === '锁定'
        ? (es ? 'bloqueo' : 'lock')
        : (es ? 'bloquear estadísticas' : 'lock stats');
      return `${move} ${es ? 'ranura' : 'slot'} ${m[3]} ${kind}`;
    }
    return translateText(value, target);
  }

  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE']);
  function shouldSkip(el) {
    return !el || SKIP_TAGS.has(el.tagName) || el.closest?.('[data-i18n-skip]');
  }

  /* Reversible caches: every localization keeps the Chinese original so the
     switch back to zh can run in place instead of reloading the page. */
  const origText = new WeakMap();
  const origAttrs = new WeakMap();

  function localizeTextNode(node) {
    if (!node || !node.nodeValue || !node.nodeValue.trim()) return;
    if (shouldSkip(node.parentElement)) return;
    const old = node.nodeValue;
    if (origText.get(node)?.[lang] === old) return;
    const next = translateText(old);
    if (next !== old) {
      const entry = origText.get(node);
      if (!entry || !Object.values(entry).includes(old)) origText.set(node, { zh: old, [lang]: next });
      else entry[lang] = next;
      node.nodeValue = next;
    }
  }

  const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
  function localizeElement(el) {
    if (!el || el.nodeType !== 1 || shouldSkip(el)) return;
    for (const attr of ATTRS) {
      if (!el.hasAttribute(attr)) continue;
      const old = el.getAttribute(attr);
      if (origAttrs.get(el)?.[attr]?.[lang] === old) continue;
      const next = translateAttr(old);
      if (next === old) continue;
      let cache = origAttrs.get(el);
      if (!cache) {
        cache = {};
        origAttrs.set(el, cache);
      }
      const entry = cache[attr];
      if (!entry || !Object.values(entry).includes(old)) cache[attr] = { zh: old, [lang]: next };
      else entry[lang] = next;
      el.setAttribute(attr, next);
    }
  }

  function restoreTextNode(node) {
    const entry = origText.get(node);
    if (!entry) return;
    if (entry[lang] && node.nodeValue === entry[lang]) node.nodeValue = entry.zh;
  }

  function restoreElement(el) {
    const cache = origAttrs.get(el);
    if (!cache) return;
    for (const attr of ATTRS) {
      const entry = cache[attr];
      if (!entry) continue;
      if (entry[lang] && el.getAttribute(attr) === entry[lang]) {
        el.setAttribute(attr, entry.zh);
      }
    }
  }

  function restoreTree(root = document.body) {
    if (!root) return;
    if (root.nodeType === 3) { restoreTextNode(root); return; }
    if (root.nodeType === 1) restoreElement(root);
    if (typeof document.createTreeWalker === 'function' && global.NodeFilter) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      let node;
      while ((node = walker.nextNode())) {
        if (node.nodeType === 3) restoreTextNode(node);
        else restoreElement(node);
      }
      return;
    }
    for (const node of root.childNodes || []) restoreTree(node);
  }

  function localizeTree(root = document.body) {
    if (!root || lang === 'zh') return;
    if (root.nodeType === 3) { localizeTextNode(root); return; }
    if (root.nodeType === 1) localizeElement(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        if (node.nodeType === 1) return shouldSkip(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
        return shouldSkip(node.parentElement) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      },
    });
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeType === 3) localizeTextNode(node);
      else localizeElement(node);
    }
  }

  let scheduled = false;
  function scheduleLocalize(root) {
    if (lang === 'zh' || scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      localizeTree(root || document.body);
    });
  }

  function nextLanguage(value) {
    return value === 'zh' ? 'en' : value === 'en' ? 'es' : 'zh';
  }
  function languageChrome(value) {
    if (locales) return { label: locales.locales[value]?.[1] || '中文', aria: 'Language / 语言' };
    if (value === 'en') return { label: 'ES', aria: 'Cambiar a español' };
    if (value === 'es') return { label: '中文', aria: '切换到中文' };
    return { label: 'EN', aria: 'Switch to English' };
  }

  function applyChrome() {
    document.documentElement.lang = locales?.langTag(lang) || (lang === 'es' ? 'es' : lang === 'en' ? 'en' : 'zh-CN');
    document.documentElement.dataset.lang = lang;
    document.title = extra()?.ui['SGM 招式配点优化器'] || (lang === 'es'
      ? 'Optimizador de builds de SGM'
      : lang === 'en' ? 'SGM Build Optimizer' : 'SGM 招式配点优化器');
    const chrome = languageChrome(lang);
    const btn = document.getElementById('langBtn');
    if (btn) {
      const label = btn.querySelector('#langLabel');
      if (label) label.textContent = chrome.label;
      btn.setAttribute('aria-pressed', String(lang !== 'zh'));
      btn.setAttribute('aria-label', chrome.aria);
      btn.setAttribute('title', chrome.aria);
    }
    const introLang = document.getElementById('introLangBtn');
    if (introLang) {
      introLang.textContent = chrome.label;
      introLang.setAttribute('aria-label', chrome.aria);
      introLang.title = chrome.aria;
    }
    document.querySelectorAll('meta[name="description"]').forEach(meta => {
      meta.setAttribute('content', translateText('SGM 招式配点优化器：自动配点、词条重洗、自定义配装与导出卡。', lang));
    });
  }

  let localeSequence = 0;
  function setLanguage(next) {
    const seq = ++localeSequence;
    const value = locales?.normalize(next) || (LANGS.includes(next) ? next : 'zh');
    if (locales && !locales.base.has(value) && !extra(value)) {
      return locales.load(value).then(() => { if (seq === localeSequence) applyLanguage(value); });
    }
    return applyLanguage(value);
  }
  function applyLanguage(value) {
    try { localStorage.setItem(STORAGE_KEY, value); } catch {}
    const url = new URL(location.href);
    if (value === 'zh') url.searchParams.delete('lang');
    else url.searchParams.set('lang', value);
    try { history.replaceState(null, '', url.href); } catch {}
    stopObserver();
    if (lang !== 'zh') restoreTree(document.body);
    lang = value;
    const dispatch = detail => {
      const event = typeof CustomEvent === 'function'
        ? new CustomEvent('sgm:langchange', { detail })
        : { type: 'sgm:langchange', detail };
      global.dispatchEvent?.(event);
    };
    applyChrome();
    dispatch({ lang: value });
    if (value !== 'zh') {
      localizeTree(document.body);
      startObserver();
      localizeTree(document.body);
    }
  }

  let observer = null;
  function stopObserver() {
    observer?.disconnect();
    observer = null;
  }

  function startObserver() {
    if (lang === 'zh' || !document.body || typeof MutationObserver === 'undefined') return;
    stopObserver();
    observer = new MutationObserver(mutations => {
      for (const mutation of mutations) {
        if (mutation.type === 'characterData') localizeTextNode(mutation.target);
        else if (mutation.type === 'attributes') localizeElement(mutation.target);
        else for (const node of mutation.addedNodes) {
          if (node.nodeType === 1) {
            localizeTree(node);
          } else if (node.nodeType === 3) localizeTextNode(node);
        }
      }
    });
    observer.observe(document.body, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ['placeholder', 'aria-label', 'title', 'alt'],
    });
  }

  function boot() {
    registerVariants(variantsList());
    applyChrome();
    if (locales) {
      for (const id of ['langBtn', 'introLangBtn']) locales.bindPicker(document.getElementById(id),setLanguage,()=>lang);
      const wanted = locales.initial();
      if (wanted !== lang) Promise.resolve(setLanguage(wanted)).catch(() => {});
    }
    if (lang !== 'zh') {
      // The app has already rendered its first Chinese pass by DOMContentLoaded.
      localizeTree(document.body);
      startObserver();
    }
  }

  global.SGM_I18N = {
    get lang() { return lang; },
    CHAR_EN, ELEMENT_EN, TIER_EN, UI_EN, UI_ES, ES_DATA,
    nextLanguage,
    charName, variantName, moveName, guestTitle, elementName, tierName, statName, t, formatUI,
    translateText, translateCore, translateAttr,
    registerVariants, registerMoves,
    localize: () => scheduleLocalize(document.body),
    apply: () => localizeTree(document.body),
    restoreTree,
    setLanguage, boot,
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})(window);

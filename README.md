# SGM 招式配点优化器

SGM 招式配点与伤害对比工具。支持最佳输出、最佳防御、最优配点（从零或基于现有词条）和完全自定义，可直接部署到 GitHub Pages。

https://zxylr.github.io/sgm-build-optimizer/

## 维护命令
- 安装开发依赖：`npm ci`
- 运行单元测试与仓库不变量校验：`npm test`
- 数据契约/新鲜度检查：`npm run validate:data`
- 完整检查：`npm run check`
- 可选 Chromium 交互回归：`npm run test:browser`（首次需 `npx playwright install chromium`；也可用 `CHROMIUM_BIN` 指定浏览器路径）
- 求解器性能基线：`npm run bench -- --quick`
- 发布版本（同步 `package.json`、全部 HTML 的资源查询串和 Service Worker 缓存名）：`npm run release -- --dry-run` 预演，确认后运行 `npm run release`

`npm test` 使用 `test/run-all-tests.cjs` 显式枚举测试文件，不会误扫 `_backup/`。CI 在 `.github/workflows/test.yml` 中分单元测试和浏览器测试两个 job。

## 数据与模块分层
- 首屏只加载 `data/guides-core.json`（配招核心），连招在打开攻略页时按需加载 `data/guides-combos.json`。
- `data/guides.json` 仍是完整数据源；`node scripts/build-guides.mjs` 会同时生成 core/combos 两个投影，`npm run validate:data` 会校验三者一致。
- 首屏招式徽章由轻量 `src/skill-badge.js` 渲染；完整配装卡 `src/card.js` 只在打开导出弹窗时按需加载。
- HD/UHD 导出读取 `data/art/card/hd/` 的 2× PNG 招式框与 `data/icons-hd/` 的 2× 招式图标；高清 PNG 上限 8 MB。
- 结果总览的封顶/溢出规则集中在 `src/result-view.js`，改上限时只需改这一处并补 `test/result-view.test.cjs`。

另附「状态图鉴」`modifiers.html`：全部 39 条增益／减益的数值、叠加、替换与克制、常见拥有者。数据在 `data/manual/modifiers-*.json`，改完运行 `node scripts/build-modifiers.mjs` 生成 `data/modifiers.json`（拥有者中文名自动从 `data/variants.js` 的官方简中名匹配）。

「Raid Boss 图鉴」`raid.html`：收录暴击喵、末日陈述者、不朽者战士三名团队副本首领的敌方数值、元素、固有能力与中英文档案。数据在 `data/raid-bosses.json`，与普通 60 级配点池分离。

配招页支持按角色自建多组技能搭配（技能1-5 + 支援嘉宾，本机自动保存）、模块化连招编辑（角色技能 + 通用动作），并可把最优分配、选中的多组搭配与多个连招导出为 PNG 图表。配装卡还可导出不超过 1.5 MB 的标清 JPG。

本地方案、技能搭配和连招都保存在浏览器 localStorage；存储空间不足或被禁用时页面会提示先导出 JSON 备份，不会静默丢失。备份导入会过滤原型污染键并校验数组结构。

从零开始只填每招的 3 个点数，词条由求解器计算；结果中点「微调词条」可把该方案导入现有词条继续调整。

首次打开会显示配点说明；关闭后不再自动弹出，可点标题旁的「?」再次查看。

默认点数：普通技能 5/5/4，支援嘉宾 8/6/5。所有角色首次打开技能搭配时会自动补齐 5 个技能位与元素匹配的支援嘉宾；既有自定义技能位不会被覆盖。

## 界面语言 / Languages

支持简体中文、English、Español、日本語、한국어、Français、Deutsch、Русский、Português (Brasil)。顶部语言选择会保存在本机；也可以用 `?lang=ja`、`?lang=ko`、`?lang=fr`、`?lang=de`、`?lang=ru` 或 `?lang=pt-br` 直接打开任一页面。语言包按需从本站下载，不依赖第三方翻译服务。切换语言不会改写本地保存的搭配、连招或水印。

`data/locales/<id>.json` 包含工具文案、游戏名词、状态和首领档案。游戏名词对照 [Krazete/sgm](https://github.com/Krazete/sgm) 镜像的游戏内本地化；工具界面、攻略注释和自有说明为社区本地化，不是游戏官方文本。数值和求解器共用原有数据。语言键含 `{1}`、`{2}` 等时保留占位符，可按目标语序移动。运行 `npm run test:ci` 校验词典键、内容条数和浏览器流程。

## 变体彩蛋收藏卡

导出配装卡时，会按变体 ID 叠加一层原创几何暗纹、名牌微章及短句。数值、现有素材与分享配置不变。中文与英文使用逐条原创短句；其他语言如果没有单独短句，则使用该语言的典藏印记与稳定编号。来源未定的条目不在卡上展示猜测对象。

- [变体彩蛋溯源图鉴](docs/variant-easter-eggs.md)：逐条区分配色、命名、原作设定与未确认的说法。
- 数据：`data/variant-easter-eggs.json`。仅在打开导出时请求，读取失败不会阻断导出；卡面退回变体专属的中性纹章。
- 维护：修改溯源表后运行 `node scripts/build-variant-easter-egg-catalog.mjs` 和 `npm run test:ci`。不确定来源时标注证据级别，不使用外部立绘、标志或原作长句。

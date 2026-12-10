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
- 优化器和「招式」标签共用 `data/guides-core.json`。连招页不再提供，也不会在前台请求连招数据；旧 `?view=guide` 链接转到招式页。
- `data/guides.json` 仍是完整数据源；`node scripts/build-guides.mjs` 会同时生成 core/combos 两个投影，`npm run validate:data` 会校验三者一致。
- 首屏招式徽章由轻量 `src/skill-badge.js` 渲染，配装卡渲染器在导出时运行。首次在线访问后，离线缓存会准备基础导出资源和当前装备素材。缺失的素材会在预览中提示。
- HD/UHD 导出读取 `data/art/card/hd/` 的 2× PNG 招式框与 `data/icons-hd/` 的 2× 招式图标；高清 PNG 上限 8 MB。
- 结果总览的封顶/溢出规则集中在 `src/result-view.js`，改上限时只需改这一处并补 `test/result-view.test.cjs`。

另附「状态图鉴」`modifiers.html`：全部 39 条增益／减益的数值、叠加、替换与克制、常见拥有者。数据在 `data/manual/modifiers-*.json`，改完运行 `node scripts/build-modifiers.mjs` 生成 `data/modifiers.json`（拥有者中文名自动从 `data/variants.js` 的官方简中名匹配）。

「Raid Boss 图鉴」`raid.html`：收录暴击喵、末日陈述者、不朽者战士三名团队副本首领的敌方数值、元素、固有能力与中英文档案。数据在 `data/raid-bosses.json`，与普通 60 级配点池分离。

优化器支持按角色自建多组技能搭配（技能 1–5 + 支援嘉宾，本机自动保存），并可把最优分配和选中的技能搭配导出为 PNG 配装卡。复制配置链接和保存方案时会一起记录已选招式与嘉宾。

本地方案、技能搭配和旧连招记录都保存在浏览器 localStorage；下线连招页不删除已有记录。存储空间不足或被禁用时页面会提示先导出 JSON 备份。导入会先校验备份，再合并方案和技能组。同名不同内容会另存一份，同一变体有草稿冲突时保留本机草稿。

配点页不再区分「从零开始」和「现有词条」两个入口。可以直接计算，也可在同一招式行录入词条与点数。部分录入时无需补齐：算法为未填位置推荐合法分配，不把空白当作零点。只展示同时满足全部已选目标的方案；部分录入时只统计已录入词条的改动，未录入项不计入实际重洗步数。已证实无解和搜索未完成分开提示。

首次打开会显示配点说明；关闭后不再自动弹出，可点标题旁的「?」再次查看。

电脑和手机端首次打开都会实际填入普通技能 5/5/4、支援嘉宾 8/6/5；可编辑单格，也可用「清空点数」只清点数、不动词条或锁定。点数留空时由求解器分配。普通技能的自动预算是 14 点，支援嘉宾是 19 点；只填部分时，保留已填值（包括 0），只分配剩余点数。只选词条也能算：保留锁定词条，只对已录入词条计算重洗步数，并在最少重洗的可行方案中比较伤害或有效生命。所有结果必须满足全部目标，计算不会写回输入框。所有角色首次打开技能搭配时会自动补齐 5 个技能位与元素匹配的支援嘉宾；既有自定义技能位不会被覆盖。

嘉宾招式按客户端记录的元素筛选。默认查看已装备嘉宾的元素，未装备时显示第一个有招式的元素；「全部」始终排在最后。可在主界面或点数编辑器中更换嘉宾。

开启「允许小幅溢出」时，满暴目标（包括手填 100%）是硬下限，优先使用 100%–103% 的配装；关闭时不把低于 100% 的配装标为满暴。现有词条结果仍只列出满足全部目标的方案。

配点目标用于筛选方案。期望伤害采用实际暴击率和穿透，受游戏属性上限和已启用的局内效果影响。

## 界面语言 / Languages

支持简体中文、English、Español、日本語、한국어、Français、Deutsch、Русский、Português (Brasil)。顶部语言选择会保存在本机；也可以用 `?lang=ja`、`?lang=ko`、`?lang=fr`、`?lang=de`、`?lang=ru` 或 `?lang=pt-br` 直接打开任一页面。语言包按需从本站下载，不依赖第三方翻译服务。切换语言不会改写本地保存的搭配、连招或水印。

`data/locales/<id>.json` 包含工具文案、游戏名词、状态和首领档案。游戏名词对照 [Krazete/sgm](https://github.com/Krazete/sgm) 镜像的游戏内本地化；工具界面、攻略注释和自有说明为社区本地化，不是游戏官方文本。数值和求解器共用原有数据。语言键含 `{1}`、`{2}` 等时保留占位符，可按目标语序移动。运行 `npm run test:ci` 校验词典键、内容条数和浏览器流程。

## 变体彩蛋收藏卡

导出配装卡时，徽章和大字梗同一行居中，下行小字只印已核对的角色名称；作品名留在溯源图鉴。不确定角色或属于非角色设计时，不显示小字。题签在其他语言优先保留原声或作品用语。背景保留角色图腾。

- [变体彩蛋溯源图鉴](docs/variant-easter-eggs.md)：并列展示大字题签、下行小字与研究引用。
- 数据：`data/variant-easter-eggs.json`。只在打开导出时请求；读取失败仍可导出，且不显示推测出处。
- 彩蛋图标在 `data/variant-imprints.json`，用分层原创 SVG 路径绘制。预览约 15px 保留辨识轮廓，UHD 输出约 240px 显示材质、纹样与结构细节；只改图标造型，不改彩蛋文字、署名或卡面布局。
- 维护：修改溯源表后运行 `node scripts/build-variant-easter-egg-catalog.mjs` 和 `npm run test:ci`。不确定来源时标注证据级别，不使用外部立绘、标志或原作长句。

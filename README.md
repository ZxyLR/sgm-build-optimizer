# SGM 招式配点优化器

SGM 招式配点与伤害对比工具。支持最佳输出、最佳防御、最优配点（从零或基于现有词条）和完全自定义，可直接部署到 GitHub Pages。

https://zxylr.github.io/sgm-build-optimizer/

## 维护命令
- 运行全部测试与仓库不变量校验：`node --test test/*.test.cjs test/*.test.mjs`（`_backup/` 内旧测试不参与）
- 可选 Chromium 交互回归：安装 Playwright 和 Chromium 后运行 `SGM_BROWSER_TEST=1 node --test test/workspace-browser.test.cjs`（也可用 `CHROMIUM_BIN` 指定浏览器路径）
- 更新状态图鉴（编辑 `data/manual/modifiers-*.json` 后）：`node scripts/build-modifiers.mjs`
- 同步攻略数据：`node scripts/sync-guides.mjs`

另附「状态图鉴」`modifiers.html`：全部 39 条增益／减益的数值、叠加、替换与克制、常见拥有者。数据在 `data/manual/modifiers-*.json`，改完运行 `node scripts/build-modifiers.mjs` 生成 `data/modifiers.json`（拥有者中文名自动从 `data/variants.js` 的官方简中名匹配）。

「Raid Boss 图鉴」`raid.html`：收录暴击喵、末日陈述者、不朽者战士三名团队副本首领的敌方数值、元素、固有能力与中英文档案。数据在 `data/raid-bosses.json`，与普通 60 级配点池分离。

配招页支持按角色自建多组技能搭配（技能1-5 + 支援嘉宾，本机自动保存）、模块化连招编辑（角色技能 + 通用动作），并可把最优分配、选中的多组搭配与多个连招导出为 PNG 图表。配装卡还可导出不超过 1.5 MB 的标清 JPG。

从零开始只填每招的 3 个点数，词条由求解器计算；结果中点「微调词条」可把该方案导入现有词条继续调整。

首次打开会显示配点说明；关闭后不再自动弹出，可点标题旁的「?」再次查看。

默认点数：普通技能 5/5/4，支援嘉宾 8/6/5。所有角色首次打开技能搭配时会自动补齐 5 个技能位与元素匹配的支援嘉宾；既有自定义技能位不会被覆盖。

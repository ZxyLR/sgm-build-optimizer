# SGM 招式配点优化器

SGM 招式配点与伤害对比工具。支持最佳输出、最佳防御、固定点数、自由分配和现有配装微调，可直接部署到 GitHub Pages。

## 本地使用

在仓库根目录运行以下命令，再在浏览器打开端口 3000 的页面。

```sh
python3 -m http.server 3000 --bind 0.0.0.0
```

顶部两个视图共用同一组角色和变体。指南页可切换配招场景与摇摆位，实时查看装备点数和 BB3 数量，筛选并复制连招。一键套用只调整数值优化目标，保留招式强化点数与词条锁定。连招衔接请在训练模式中确认。

直接打开 `index.html` 也可以使用数值优化器，攻略区会显示内置样例。默认优先加载本地 `data/icons/` 技能图标，缺失时自动回退远端图标与类别徽章。可在「图标来源」里测试或切换图标目录。

## 更新攻略

日常编辑 `data/manual/`。

- `combos.json` 按角色代号和变体 ID 维护连招。
- `overrides.json` 维护人工置顶配招。`replace: true` 会排除该变体的自动条目。输出预设支持 `noCrit` 和 `enrage`，防御预设支持 `defTarget`、`resTarget`、`useAccuracy` 和 `accTarget`。
- `aliases.json` 维护英文缩写及拼写映射。

需要 Node.js 18+。编译器从 Krazete/sgm 的金阶招式及嘉宾表读取费用、类别、图标文件名和简体中文名称，从 Roster Tracker 的 `loadouts` 补充配招，最后尝试用 Wiki 填补空缺。相同五槽组合按人工、Tracker、Wiki 的优先顺序保留。脚本会将缺失的技能图标同步到 `data/icons/`（可用 `--skip-icons` 跳过），并输出 `data/moves.json`、`data/guides.json` 和 `scripts/unmatched-report.json`。

```sh
node scripts/build-guides.mjs --limit=5 --dry-run
node scripts/build-guides.mjs --limit=5
node scripts/build-guides.mjs --skip-wiki
```

`--limit` 默认 15，只限制 Wiki 请求数。Tracker 通过一个文件更新全部可解析的配招。`--skip-wiki` 复用此前导入的 Wiki 配招。云环境需要代理时，可在 Node.js 24 中使用 `NODE_USE_ENV_PROXY=1 NODE_USE_SYSTEM_CA=1`。旧的 `scripts/sync-guides.mjs` 命令仍可使用。

也可在 GitHub Actions 手动运行 **Sync SGM guides**。默认最多查询 50 个 Wiki 页面，工作流只提交生成文件。

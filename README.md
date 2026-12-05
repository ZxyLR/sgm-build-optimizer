# SGM 招式配点优化器

SGM 招式配点与伤害对比工具。支持最佳输出、最佳防御、固定点数、自由分配和现有配装微调，可直接部署到 GitHub Pages。

## 本地使用

在仓库根目录运行以下命令，再在浏览器打开端口 3000 的页面。

```sh
python3 -m http.server 3000 --bind 0.0.0.0
```

页面会加载 `data/guides.json`，其中包含 18 个角色的通用连招参考和两种大丽花变体的三套配招样例。变体推荐可一键应用优化目标，已有招式点数与锁定设置会保留。连招衔接请在训练模式中确认。

直接打开 `index.html` 也可以使用数值优化器，攻略区会显示内置样例。

## 更新攻略

`data/guides.json` 的 `combosByChar` 按角色代号维护，`movesetsByVariant` 按变体 ID 维护。手工条目可包含 `preset`。输出预设支持 `noCrit` 和 `enrage`，防御预设支持 `defTarget`、`resTarget`、`useAccuracy` 和 `accTarget`。

同步脚本需要 Node.js 18+，并访问 `skullgirlsmobile.miraheze.org` 和 `raw.githubusercontent.com`。云环境通过 HTTPS 代理访问时，使用内置的 Node.js 24 和下方的代理参数。

```sh
node scripts/sync-guides.mjs 10 --dry-run
node scripts/sync-guides.mjs 10
NODE_USE_ENV_PROXY=1 NODE_USE_SYSTEM_CA=1 node scripts/sync-guides.mjs 10 --dry-run
```

默认检查最多 10 个尚未录入配招的变体，传入 `999` 可扫描当前全部待补变体。脚本只导入 Wiki 推荐区内能用 [Krazete/sgm](https://github.com/Krazete/sgm) 对应角色词典确认的五槽配招。添加前先试跑，复核自动导入的条目，再补充适用场景和求解预设。已有变体条目和角色连招会保留。

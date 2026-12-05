# 导出卡素材库

本目录存放「斗士详情页」风格导出卡所需的素材，供站点离线使用。

## 目录

| 目录 | 内容 | 数量 | 来源 |
| --- | --- | --- | --- |
| `official/` | 官方 UI 原件：BB1/2/3 招式框、嘉宾六边形框、嘉宾星级、必杀金/银/铜环、攻击/血量/齿轮/信息图标、等级牌、元素图标、Buff 图标、卡面底板等 | 122 | `Krazete/sgm` → `image/official/` |
| `portraits/<角色>/<变体>.png` | 全角色头像章（192×300，带紫色圆环） | 315（覆盖 309/311 变体） | `Krazete/sgm` → `image/portrait/` |
| `cardkit/` | 斗士卡（Collection Card）拆件：金/银/铜/钻卡上下框、等级环、元素徽章、能量图标、骷髅、元素底纹 | 34 | `Krazete/sgmcard` → `fragment/`、`bg_reference/` |
| `card/PortraitFrame.webp` | 紫晶花瓣头像框，640×640，透明背景 | 本项目为导出卡生成 |

招式图标不在此目录：站点已有 `data/icons/`（253 个 PNG，覆盖 `data/moves.json` 全部 306 条配招）。

## 覆盖情况

- 招式图标：306/306 条配招均有图标。
- 角色头像：309/311 个变体有头像；缺 `ma/wCrimes`（玛丽·战争罪行）、`pw/rCord`（苦痛刃者·紧急脱险）。
- 官方 UI：模板需要的框、星级、心/拳、齿轮、信息钮、等级牌均已齐备。

## 仍缺的两类美术

1. **斗士详情页大立绘**（游戏资源名 `_Card`）：模板左侧那张带手臂/武器的半身像。公开仓库只有头像章（头肩），没有大立绘。
2. **彩色招式卡面**：模板底部 5 张彩色插画。公开仓库只有白色线稿图标（游戏未上色状态），彩色原图在游戏包的 `palettizedimages` 里。

这两类只存在于游戏安装包，公开网络（Fandom、Spriters Resource、APK 镜像、archive.org）在当前网络环境均不可达。若要 99% 复刻，需要提供 APK/OBB 或提取后的 `_Card`、`palettizedimages` 文件夹，用 `sgmprocessor/image_processing/gen_moves.py` 可还原彩色卡面。

## 使用约定

- 金框：`official/BB-Frame*.png` 为银色原件，站点用 CSS 滤镜或预调色版转金；`cardkit/GoldTop.png`、`GoldBottom.png` 为斗士卡金框拆件。
- 头像章：`portraits/<ch>/<id>.png` 与 `data/variants.js` 的 `ch` + `id` 一一对应。
- 素材仅用于本站导出卡渲染，不改变原仓库的授权与署名要求。

## v4 斗士详情页卡（`card-v2/`）

| 文件 | 内容 | 来源 |
| --- | --- | --- |
| `card-v2/base.png` | 1277×1256 模板底板：外框、属性面板、立绘环、名字、等级条、27.6k 战力、底部 6 卡 | 用户提供的游戏内「斗士详情页」截图 |
| `card-v2/portrait_unholy.png` | Unholy Host 半身立绘裁切（555×358） | 同上 |
| `card-v2/moves/*.png` | 5 张彩色招式卡（336×330，已去掉 wiki 自带的费用/心形角标） | wikiwiki.jp/mobarugawiki 必杀技页 |

当前 `src/card.js` 的 `renderUnholyCard` 只在 `bd/unholy` 上启用：以 `base.png` 为固定底板，重绘属性面板，底卡按当前技能搭配动态渲染。其他角色仍走通用 `renderBuildCard`，后续再逐角色补 `_Card` 立绘与彩色招式卡。

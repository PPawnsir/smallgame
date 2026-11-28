# 记忆翻牌 · Canvas 动效资产（四域统一收口）

`design/canvas-assets`：pet-rig / cards / hints / background 四类 Canvas 动效资产的
设计侧实验室与统一聚合入口。**LAB ONLY / `productionWriteback:false`** ——
本目录仅供设计看图验收，不得复制进 `miniprogram`，不得当生产包清单。

统一纪律（对齐决策笔记 `n-mwq0le9u4xw7`）：Canvas 负责运动、素材负责质感；
不序列帧化、不整张 GIF；四域共用命名/分辨率/透明边缘/锚点/时长/reducedMotion/
manifest+SHA；先设计侧看图验收，再另开生产卡接入生产。

## 目录与产物

| 路径 | 说明 |
| --- | --- |
| `build.mjs` | 聚合构建器：读四份 domain manifest（稳定顺序 pet-rig → cards → hints → background），产出下三行；确定性：同输入逐字节一致 |
| `manifest.json` | 根聚合清单：四域资产/复用源/ID/时间轴/静态终态/预览入口 + SHA 闭环实测值 |
| `index.html` | 总预览（`file://` 直接打开）：四分域导航 + 总览统计 + **嵌入各域真实交互 preview** + 每域直接打开入口 + LAB ONLY / `productionWriteback:false` 醒目标识 |
| `preview-data.js` | 总预览数据（build.mjs 生成）：`window.MM_CANVAS_OVERVIEW`，内嵌根 manifest 与导航/能力元数据 |
| `preview.js` | 总预览运行时：分页导航（#hash 深链）+ 总览统计表渲染；零网络 |
| `audit.test.mjs` | 跨域根审计（`node --test`）：见下 |
| `pet-rig/` `cards/` `hints/` `background/` | 四域产物（各自 README / manifest / generate.mjs / preview / proof / 测试），**本卡不改动** |

## 统一命名：`mm-canvas-<domain>-<id>`

- `domain ∈ pet-rig | cards | hints | background`（稳定顺序）；
- 逻辑单元：宠物 `mm-canvas-pet-rig-<pet>`、部件 `…-<pet>-<partId>`、状态
  `mm-canvas-cards-state-<key>`、精灵 `mm-canvas-hints-sprite-<name>`、
  分层 `mm-canvas-background-layer-<id>`、循环 `…-loop-<id>`；
- 资产文件：`…-<pet>-parts` / `…-<pet>-atlas` / `mm-canvas-cards-card-back-svg|png` /
  `mm-canvas-hints-atlas-png|svg` / `mm-canvas-background-static-png|svg` / 各域 `…-proof`；
- 复用源：`mm-canvas-<domain>-reuse-<路径slug>`（如 `mm-canvas-cards-reuse-fruit-apple`）；
- 时间轴条目：`mm-canvas-<domain>-timeline-<phase|flip|state|loop|…>`。

全部 ID 在根 `manifest.json` 汇总，`audit.test.mjs` 校验全域唯一、前缀与域一致。

## 共同规范（四域一致的字段口径）

- **分辨率 / sourceRect**：源坐标系统一登记（pet-rig 512² 源帧、atlas `sourceRect`；
  cards 268×316（生产最大卡 132×156 的 2×）；hints 图集 384×288 cell/src 矩形；
  background `atlas.width/height` + 每层 `sourceRect`）。PNG 尺寸逐文件实测比对（IHDR）。
- **透明边缘**：`transparentPadding` / `transparentMargin`——pet-rig 部件 8px、
  background 每层实测 ≥4px 不触边、cards 2px 透明外缘、hints 图集 8px margin；
  根审计按 PNG 实测尺寸闭环。
- **anchor / pivot / zIndex**：pet-rig 逐部件 `anchor/pivot/zIndex/initialOpacity`；
  background 逐层 `anchor/zIndex/parallax`；根清单登记、域测试复核。
- **duration / easing**：所有时间轴条目登记 `durationMs` + `easing`；
  正时长（reducedMotion 终态允许 0）+ easing 白名单（linear/sineInOut/easeInOutSine/
  easeOutCubic/easeInOutCubic/easeInOutQuad/…，见根 manifest `easingAllowlist`）。
- **reducedMotion**：四域均提供静态终态——pet-rig 相位静态终帧、cards 立即换面+状态静态
  终值、hints t=duration 语义帧、background t=0 静态合成（`static.png/svg`）。
- **原创 / 复用**：原创产物登记实测 SHA；复用源登记 `sourcePath + sha256`
  （pet-rig 三宠母版与表情/动作 SVG、cards 15 水果原图与 design tokens、
  background design tokens；verbatim 复用、母版零修改）。
- **generator SHA**：每域 `generate.mjs` 的 SHA-256 登记于根清单
  （pet-rig/cards/hints 与域声明交叉锁定；background 域未声明，根登记实测值）。

## 总预览（主窗口看图验收入口）

直接双击 `index.html`（`file://`，无需服务器）：

- 总览：四域统一清单统计（资产/复用源/ID/时间轴节选，来自 `preview-data.js`）；
- 四个分页：**iframe 嵌入该域真实交互 preview**（不是截图/复刻），并附
  「直接打开 ↗」独立入口（`target="_blank"`）；
- 醒目标识：页首双徽章 + 页脚 + 验收门禁块均为 LAB ONLY / `productionWriteback:false`。

## 生产门禁：看图选定后另开生产卡

单测通过 ≠ 动态表现验收通过。主窗口须实际查看 `index.html` 四分页交互与各域
`proof.svg`；**看图选定后另开生产卡**接入生产——包体预算、微信 Canvas 能力与
真机人工验收均由生产卡承接。本卡与四域卡一律不写回 `miniprogram`、不改首页、
不新增玩法/宠物/关卡机制。

## 硬性验收

```sh
node apps/memory-match/design/canvas-assets/build.mjs && node --test \
  apps/memory-match/design/canvas-assets/pet-rig/pet-rig.test.mjs \
  apps/memory-match/design/canvas-assets/cards/cards.test.mjs \
  apps/memory-match/design/canvas-assets/hints/hints.test.mjs \
  apps/memory-match/design/canvas-assets/background/background.test.mjs \
  apps/memory-match/design/canvas-assets/audit.test.mjs
```

根审计（`audit.test.mjs`）覆盖：精确四域与顺序；全局 ID 唯一与命名规范；
本地资产 SHA/bytes/尺寸闭环（根清单 ↔ 磁盘 ↔ 域声明三方比对）；复用源
sourcePath+SHA 闭环；时间轴正时长 + 合法 easing（与四域 motion 模块真值交叉）；
静态终态存在；无 GIF / 无网络资源 / 无生产写回（含结构性 miniprogram 闸门）；
总预览引用均存在（index.html 逐引用存在性 + 域 preview 入口 + 根文件）；
构建可复现（dry-run 复算与磁盘产物逐字节一致）。

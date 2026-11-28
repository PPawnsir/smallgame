# cards · 卡片翻面程序时间轴与状态视觉规范（B）

`design/canvas-assets/cards`：卡片正反面与程序翻面的设计侧资产与规范。
翻面由 **motion.js 的程序时间轴**驱动（横向缩放 |cos| + 中点一次换面），
**不制作整套翻牌序列帧**；素材只负责质感（统一卡背 + 复用 15 水果原图）。

## 文件清单

| 文件 | 说明 |
| --- | --- |
| `generate.mjs` | 离线确定性生成器（纯 Node：自研 PNG 编码 + SHA 登记；无网络/无浏览器） |
| `motion.js` | 可单测运动库（UMD：浏览器 classic script 与 Node require 均可加载） |
| `card-back.svg` / `card-back.png` | 统一卡背（268×316，2px 透明外缘 + 圆角 24，RGBA；由生成器产出，双格式同构） |
| `manifest.json` | 登记：正反面尺寸/圆角/透明外缘、15 水果复用清单与 SHA、时长/easing、reducedMotion、生成器与全部资产 SHA、`productionWriteback:false` |
| `preview.html` + `preview.js` + `preview-data.js` | 离线交互预览（播放/暂停/拖时间轴、切 15 水果、切四状态、中点换面对照、减少动态版；全 data URI 内嵌，零网络请求） |
| `proof.svg` | 一页汇总：正反面、时间轴（|cos| 缩放 + 中点 260ms）、四状态、reducedMotion、token 与登记 |
| `cards.test.mjs` | 13 项断言（`node --test`） |

## 运动规范（motion.js）

- **flipPose**（520ms / `easeInOutCubic`）：
  - 中点换面：线性 `progress >= 0.5` 精确换面，**全程恰好一次**（双向 back↔front 均成立）；
  - `scaleX = |cos(π·ease(t))|`（**永不为负**，中点宽度 0）；`scaleY = 1 − 0.08·sin(π·ease(t))`（整体缩放）；
  - `brightness = 0.62 + 0.38·|cos|`（明暗，中点最暗）；全部由时间推导，无查表、无序列帧。
- **statePose**（四类独立语义覆盖层，键 = 生产 `SceneFrame`/`CardViewModel` 字段）：

| 状态 | 颜色 token | ring 形状 | 图形 | 文字 | 动画 | 叠加面 |
| --- | --- | --- | --- | --- | --- | --- |
| `candidate` | cardFront #FFF9EC | 虚线角括域 | ◎ | 候选 | breath 2400ms | 背面 |
| `precise` | selected #F2B85B | 双环 | ✥ | 精准一对 | pulse 1200ms | 卡面 |
| `matched` | matched #57AA7C | 实环+圆章 | ✓ | 已配对 | pop 480ms | 卡面 |
| `mismatch` | mismatch #D88C7D | 实环+叉 | ✕ | 失配 | shake 520ms | 卡面 |

  形状 / 图形 / 文字三维度互不相同 —— **不只靠颜色区分**（色觉障碍可辨）。
- **reducedMotion**：翻面立即换面（无缩放/明暗动画）；状态取静态终值（无抖动/脉冲）。

## 资产与复用纪律

- 卡背为**本卡唯一原创图**（SVG 由 token 生成，PNG 由纯 Node zlib PNG 编码栅格化）；
- 15 个水果**复用** `design/runtime-assets/fruits` 原图（无增删、零修改），逐文件 SHA-256 嵌入 `preview-data.js` 并登记 `manifest.json`；
- 色值全部来自 `design/ui-prototype/design-tokens.json`（cardFront/cardBackTop/cardBackBottom/selected/matched/mismatch），motion.js 内联值与 JSON 交叉锁定；
- 几何：设计资产按生产最大卡 132×156 的 2× 出图（268×316），圆角 `radius.cardRegular` 12→24，卡面水果内容框 72%；
- **不回写生产**：`productionWriteback:false`，不改 `miniprogram/assets/manifest.ts` 与首页；生产接入由后续卡承接。

## 使用

```bash
node apps/memory-match/design/canvas-assets/cards/generate.mjs   # 重生成（确定性，输出逐字节一致）
node --test apps/memory-match/design/canvas-assets/cards/cards.test.mjs
# 硬性验收（连跑）：
node apps/memory-match/design/canvas-assets/cards/generate.mjs && node --test apps/memory-match/design/canvas-assets/cards/cards.test.mjs
```

预览：直接双击 `preview.html`（file:// 即可，无需服务器）。`proof.svg` 同为离线可开。

# 浮岛分层背景（D 卡 · design/canvas-assets/background）

动态背景资产与环境运动：**Canvas 负责运动，素材负责质感**；禁止整张大 GIF。
颜色沿用 [design-tokens](../../ui-prototype/design-tokens.json) 的 `skyTop/skyMiddle/skyBottom`
等 token；浮岛造型语言沿用 game-table-prototype（草穹顶 + 倒锥岩底 + 悬垂根须）。

## 文件

| 文件 | 作用 |
| --- | --- |
| `generate.mjs` | 原创离线生成器（纯 Node，零第三方依赖）：形状模型 → SVG + 自研光栅化 PNG |
| `environment.js` | 环境运动纯计算：云雾漂移、光斑呼吸、漂浮叶路径/旋转/透明度 |
| `layers.png / layers.svg` | 分层图集（1024×320，8 层：远岛/近岛/云×2/光斑/叶×3） |
| `static.png / static.svg` | reducedMotion 静态合成版（390×844，天空渐变 + 岛屿 + t=0 粒子） |
| `proof.svg` | 分层爆炸图 + 390×844 / 320×568 双视口静态证据（含安全区叠加） |
| `manifest.json` | sourceRect / anchor / zIndex / 透明边距 / 循环时长与 easing / 安全区 / SHA256 |
| `preview.html / preview.js / preview-data.js` | 离线预览：双视口、播放/暂停、速度/时间、安全区叠加、动态/静态对照 |

## 生成与验收

```bash
node apps/memory-match/design/canvas-assets/background/generate.mjs
node --test apps/memory-match/design/canvas-assets/background/background.test.mjs
```

生成是**固定种子（20261121）纯计算**：无时间戳、无随机源，重复运行输出逐字节一致
（`buildBackgroundAssets()` 供测试复用）。测试覆盖：同时间同种子一致性、reducedMotion
运动量全零、循环无缝（t 与 t+cycleMs 一致）、高对比漂浮叶不覆盖棋盘/文字安全区、
静态版不引用 GIF、图集 RGBA 透明且不触边、循环/安全区/SHA/离线引用有效。

## 预览（完全离线）

直接用浏览器打开 `preview.html`（file:// 即可，全部本地引用）：
- 视口 390×844 与 320×568 切换；
- 播放/暂停、速度 ×0.25–×2、时间轴/数值控制；
- 安全区叠加（红虚线 = 棋盘 board / 文字 text）；
- reducedMotion 勾选 = 所有运动量为零（回到 t=0 基准，即静态版画面）；
- 动态（environment.js 纯计算）与静态（t=0 / static.png）对照。

## 运行时消费契约（生产接入时）

1. 检测用户减少动态偏好：开启时**只**使用 `static.svg/static.png`，运动量为零；
2. 动态模式：Canvas 逐帧调用 `environment.js` 的 `computeEnvironmentState({ timeMs, viewport, seed })`
   （同 seed 同 time → 同结果，可复现、可回放）；天空渐变由 Canvas 直绘（同 token 色值）；
3. 图集绘制：按 `manifest.layers[].sourceRect` 裁切 `layers.png`，锚点用 `anchor`，
   层序用 `zIndex`，视差预留 `parallax`；
4. 安全区纪律：高对比漂浮叶（有效透明度 ≥ 0.35）禁入棋盘/文字安全区
   （`environment.js` 内置边带摆位 + 淡出兜底双保险）；云雾/光斑为低对比粒子。

本目录只做设计与验收资产，不改首页、不覆盖生产背景；复制到生产另行走包体与人工门槛。

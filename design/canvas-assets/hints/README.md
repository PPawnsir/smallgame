# hints · 棋盘提示统一路径/粒子时间轴（设计侧实验室）

棋盘三类提示特效（候选 / 方向 / 精准）的统一运动契约与静态语义图集。
依据设计决策 [[n-mwq0le9u4xw7]]：Canvas 负责运动、素材负责质感；藤蔓生长、
双环连接与粒子运动**全部程序化，不序列帧化**；图集只承载终态静态语义帧。

## 目录契约

| 文件 | 角色 |
| --- | --- |
| `path-motion.js` | 固定种子纯函数库（UMD：Node CJS + 浏览器经典脚本）。统一时长/相位/缓动；贝塞尔链采样、藤蔓 reveal、沿线粒子、方向脚印、精准双环 |
| `generate.mjs` | 图集生成器（幂等、零依赖）：输出 `sprites.png/svg`、`proof.svg`、`manifest.json` |
| `sprites.png` / `sprites.svg` | 384×288 静态语义图集，5 个 sprite，每个带 8px 透明边距与语义锚点 |
| `proof.svg` | 三类终态证明大图（候选叶印 / 方向八向箭头+脚印 / 精准双环连接，卡心留空） |
| `manifest.json` | 资产与源 SHA 注册表（尺寸/字节/sha256、锚点、时间轴契约） |
| `preview.html` + `preview.js` + `preview-data.js` | 离线 preview（file:// 直开）：三类场景、路径点/粒子显示、播放暂停、时间拖动、减少动态对照 |
| `hints.test.mjs` | 契约测试（node --test，13 项） |

## 时间轴契约（统一 duration / easing / resolve）

```
casting 260ms（蓄力，无演出）
→ active 800ms（藤蔓 reveal / 脚印逐枚 / 双环连线；easeOutCubic）
→ resolve 140ms（退去收尾 → 终态）
总时长 1200ms（与 canvas-stage 技能演出 effect 时长一致）
```

- `hintPhaseAt(tMs)` → `{ phase, motionProgress, resolveProgress, done }`。
- `reducedMotion: true` 时三类场景直接返回终态静态语义帧（等价 `t=duration`）。

## 输入契约（不推导、不接游戏规则）

三类场景构建器**只接受显式输入**，缺失即抛错，输出 id 永远是输入子集：

| 场景 | 显式输入 | 终态语义 |
| --- | --- | --- |
| 候选（蒲瞳） | `candidateIds: string[]` + `rects` | 叶印（复用 putong `leaf-print` 几何）；卡心留空 |
| 方向（逗号尾） | `direction`（八向键）+ `footprintCount`（1..16）+ `anchor` | 八向箭头 + 恰好 `footprintCount` 枚脚印；casting 不泄露脚印 |
| 精准（团翼仔） | `revealedIds`（恰好 2 张）+ `rects` | 只在两张目标卡上保留双环光环/连接/翼弧 |

不寻找 partner、不翻卡、不改棋盘状态；`canvas-stage` 生产代码不动。

## 图集 sprite（静态语义帧）

| sprite | 语义 | 锚点 |
| --- | --- | --- |
| `leaf-print` | 候选终态叶印（putong 几何逐字节复用，含卡缘出血） | 卡中心 (120,148) |
| `paw-print` | 逗号尾脚印：逗号主肉垫+回勾小尾+三趾垫，指向 +x | 足迹中心 (272,32) |
| `arrow` | 八向箭头，指向 +x，按方向角旋转 | 箭心 (264,96) |
| `ring-pair` | 团翼仔双环光环（内外环） | 环心 (344,40) |
| `wing-arc` | 团翼仔翼弧对 | 中心 (344,112) |

锚点均为图集坐标；`preview.js` 按锚点对齐绘制（`drawSprite` 用
`anchor - src` 偏移，不以图心居中——leaf-print 图心与卡心不重合）。

## 使用

```bash
# 生成/再生成图集（幂等，固定种子确定性）
node apps/memory-match/design/canvas-assets/hints/generate.mjs

# 契约测试
node --test apps/memory-match/design/canvas-assets/hints/hints.test.mjs

# 离线 preview：直接用浏览器打开 preview.html（file://，无需服务器）
```

Node 侧：`import PM from './path-motion.js'`（CJS 互操作默认导出）。
浏览器侧：经典脚本 `<script src="path-motion.js">` 后用 `window.PathMotion`。

## 测试锁定的契约（13 项）

1. 统一时间轴：260/800/140 相位边界、easing 单调、manifest 时长一致
2. 路径端点：`sampleBezierChain`/`pointAtFraction` 在 t=0/1 精确落在首/末控制点
3. 粒子确定性：同 seed 逐字段复现、数量精确、贴路径（点到线段距离）
4. 卡心留空：多种卡尺寸 × 多进度下藤蔓与粒子永不侵入核心区（putong CARD_CORE 比例）
5. 方向数量/角度：八向 × 数量 1..6 位置角度精确、casting 不泄露、终态全可见
6. 精准双目标：恰好两张、环心/连线端点精确、数量错误抛错
7. 显式输入：缺 candidateIds/footprintCount/direction/revealedIds 抛错
8. reducedMotion：任意时刻 == 终态静态帧
9. manifest/SHA：资产字节/哈希逐文件一致、生成器与源文件 SHA、cell 不重叠、8px 透明边距
10. leaf-print 复用 putong 几何（路径序列 + 图集平移逐坐标一致）、卡心 ≥95% 透明
11. proof.svg 三类终态 + 卡心留空标注
12. preview-data sprites 表与 manifest 逐字段同步、三场景显式输入合法
13. generate.mjs 幂等：再运行全部产物逐字节不变

## 迁移到生产（后续任务，不在本卡范围）

- `path-motion.js` 的场景构建器与 `sprites.png` 锚点表可直接被
  `miniprogram/components/canvas-stage` 的技能层消费（显式 effect 字段
  `candidateIds` / `direction+footprintCount` / `revealedIds` 与生产
  `PetSkillEffect` 一一对应）。
- 生产接入时保持本目录为设计真源：改几何 → 跑 generate → 比对 manifest SHA。

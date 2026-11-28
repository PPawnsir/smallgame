# 关卡设计清单（LEVEL_DESIGN_CHECKLIST）

未来新增关卡（含难度改版、修饰器类扩展）时，从本模板复制填写。**本文件只是字段与验收模板，不设计、不实现任何新关卡**；当前生效关卡仍以 `miniprogram/utils/challenge.ts` 的 `LEVEL_CONFIGS`（1–10 关）为唯一事实源。

## 1. definition-first 字段模板

先在卡片里填完定义，再允许写实现。字段名对齐 `LevelConfig`（`miniprogram/utils/challenge.ts`），字段即验收锚点：

```yaml
level: 11                 # LevelId：稳定关卡号，追加不重排，永不复用旧号
label: "第 11 关"          # 展示名（选关面板/结算页）
rows: 6                   # 盘面行数
columns: 5                # 盘面列数（硬上限 5，历史约束）
pairCount: 15             # 图案对数，必须满足 rows × columns === pairCount × 2
timeLimitSeconds: 170     # 限时（秒），超时判负
moveLimit: 40             # 限步，步数耗尽未通关判负
previewSeconds: 7         # 开局预览（秒），预览结束才计时/计步
modifiers: []             # 未来修饰器（见 §3），冻结期为空数组或省略
goals: []                 # 通关/评分目标（见 §4）
seedPolicy: see §5        # 种子与回放声明
```

硬性一致性（写入测试断言，不许口头承诺）：

- `rows × columns === pairCount × 2`；
- `columns <= 5`；
- `pairCount` 不超过 `SYMBOL_POOL` 15 种水果图案（`miniprogram/assets/manifest.ts`）；
- `previewSeconds` 期间不计时/计步；`timeLimitSeconds` / `moveLimit` 至少一项可完成（见 §7 可完成性）。

## 2. 稳定 ID 与协议版本

- 关卡号 `level` 是对外稳定 ID：存档 key `memory-match:challenge:progress:v1`（`CHALLENGE_PROGRESS_KEY`）与 `memory-match:challenge:levelBestScores:v1` 均按关卡号索引。**追加新关只递增，不重排、不复用**，否则旧档 `unlockedLevel` / 逐关最佳成绩语义漂移。
- 改存档结构必须：新 key（`...:v2`）+ `version` 字段 + 旧档迁移或并存，参照 `PET_META_VERSION` / `bestScoreKey` 的既有并存做法；禁止原地改写旧 key 语义。
- `LEVEL_COUNT` 与 `LevelId` 联合类型同步扩展；`isLevelId` 上界即 `LEVEL_COUNT`。

## 3. 修饰器（modifiers，冻结期只留模板）

每条修饰器字段模板（未来若解冻）：

```yaml
- id: stable-modifier-id   # 稳定 ID，snake_case，不复用
  scope: board | timer | moves | reward   # 作用面
  payload: { ... }          # 纯数据；禁止内嵌函数/动画名
```

约束：修饰器在领域层（`utils/`）以纯数据 effect 表达；表现层（`components/shared/`）只消费映射，不得在 WXML/WXSS 里按 modifier id 写分支；`isFlipped`/配对判定/提示答案不得被修饰器改写。

## 4. 目标（goals）

- 通关条件默认翻完所有对；如引入额外目标，先在卡片写「可完成性证明」（见 §7）再动手。
- 奖励字段对齐 `pets.ts`：首通碎片（`firstClearClaimedLevels` 幂等）与最佳成绩奖励（`rewardBestScores`），模板：

```yaml
firstClearReward: { fragments: 10, claimed: per-level idempotent }
bestScoreReward: { track: rewardBestScores[level], idempotent: true }
```

## 5. 种子与回放

- 关卡洗牌必须可由「种子 + 关卡 + 首卡」复现（现有语义见 `design/skill-lab/` 的确定性实验：同种子/关卡/首卡重建同一局面）。
- 卡片模板字段：

```yaml
seedSource: GameEpoch | user-input     # 洗牌随机源
replay: { inputs: [seed, level, firstCard, ...moves], assert: same end state }
```

- 回放断言进测试：同一输入序列两次执行，终局 `status` / 步数 / 得分一致；这是修改 `game.ts` 洗牌/结算时的强制回归。

## 6. 难度参考（现有 1–10 关基准）

新增关卡须先给出与下表的对比理由（更难/更易/等价的量化依据），不允许只写「感觉差不多」：

| 关 | rows×cols | 对数 | 限时s | 限步 | 预览s |
| --- | --- | --- | --- | --- | --- |
| 1 | 2×2 | 2 | 30 | 6 | 2 |
| 2 | 2×3 | 3 | 40 | 8 | 3 |
| 3 | 2×4 | 4 | 50 | 10 | 3 |
| 4 | 3×4 | 6 | 70 | 15 | 4 |
| 5 | 4×4 | 8 | 90 | 20 | 5 |
| 6 | 4×5 | 10 | 110 | 25 | 6 |
| 7 | 5×4 | 10 | 100 | 22 | 5 |
| 8 | 6×4 | 12 | 130 | 30 | 6 |
| 9 | 6×5 | 15 | 160 | 38 | 8 |
| 10 | 6×5 | 15 | 145 | 34 | 7 |

参考斜率：限时 ≈ 每对 8–10s 起步再按修饰器调整；限步 ≈ `pairCount × 2 + 20%` 余量。

## 7. 验收清单（每张关卡卡复制勾选）

单屏与布局（真实 Chrome，`node design/implementation-preview/build.mjs` + 320×568 / 390×844 实渲染）：

- [ ] 关卡在单屏内完整呈现：HUD、桌框、操作区、总高度数值断言齐备（高屏 spare 高度进桌布，不整页居中漂移）。
- [ ] CSS Grid 轨道总宽 ≤ board 容器宽（ε≤0.1rpx），含选关面板 border 的几何闭环。
- [ ] 实际截图进卡（`design/implementation-preview/*.png`），Worker/Verifier/主窗口看图。

可完成性与规则：

- [ ] `timeLimitSeconds` 与 `moveLimit` 下「全翻对」路径存在（给出一条可完成回放或证明）。
- [ ] 预览结束才计时/计步；超时判负、步数耗尽判负各有一条测试。
- [ ] 洗牌由种子复现（§5 回放断言）。

奖励幂等：

- [ ] 同一关重复结算不重复发首通碎片（`firstClearClaimedLevels` 断言）。
- [ ] 最佳成绩奖励按 `rewardBestScores` 幂等更新；旧档（progress:v1 / levelBestScores:v1）读新关不炸、不重置。

工程门禁与人工验收：

- [ ] `cd apps/memory-match && npm run check` 全绿（TS + Vitest 全量）。
- [ ] 微信开发者工具 / 真机人工验收：进关、计时/计步、胜负结算、重开、锁关与解锁（用户执行，Chrome 不冒充微信）。


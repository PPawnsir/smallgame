# 宠物 IP 设计清单（PET_IP_DESIGN_CHECKLIST）

未来新增宠物 / 扩展宠物 IP 时，从本模板复制填写。**本文件只是身份、演出、资产与验收模板，不新增任何宠物**；当前生效三宠（蒲瞳 `pu-tong` / 逗号尾 `dou-hao-wei` / 团翼仔 `tuan-yi-zai`）以生产源码为唯一事实源。

## 1. 身份字段模板（definition-first）

```yaml
id: kebab-case-pet-id        # PetId 稳定 ID；追加不复用、不重命名（存档引用它）
name: "中文名"
availability: redeemable | future   # PetAvailability
fragmentCost: 40             # 兑换价（记忆碎片）
requiredCompletedLevel: 1    # 前置通关关（LevelId）
identity:
  silhouette: "一句话轮廓（剪影可辨识，不与现有三宠同形）"
  primaryColor: "#RRGGBB"
  personality: "一句话性格"
  lines: [ "待机台词", "施法台词", "胜利台词" ]   # 数量自定，逐条可评审
skill:
  kind: candidates | direction | reveal | <未来新 kind，先裁决>
  semantics: "一句话技能语义（领域层 effect 描述，不含动画名）"
  cost: 1                     # 共鸣能量消耗
  guards: [ ownsActivePet, status==='playing', selectedIds===1, hintIds===0, skillEffect===null, !hintUsed, resonanceEnergy>=cost, anchor 有效 ]
presentation:
  petMotion: "companion 动作 token"
  staticPetMotion: "减少动态回退 token"
  boardTheme: "棋盘主题 token"
  staticBoardTheme: "静态回退 token"
  castingDurationMs: 260
  audioCue: stable-sfx-id | null   # 须在 design/skill-lab/audio/manifest.json 登记
```

既有参照：身份/兑换字段对齐 `miniprogram/utils/pets.ts`（`PET_CATALOG`、`PetDefinition`、`PET_META_STORAGE_KEY='memory-match:petMeta:v1'`、`PET_META_VERSION`）；技能语义对齐 `miniprogram/utils/pet-skills.ts`（三宠共用硬守卫 + 不可构造即拒绝且不耗能）；演出 token 对齐 `miniprogram/components/shared/skill-presentation.ts`（`SKILL_PRESENTATION_REGISTRY` 是 petId → petMotion/boardTheme/时长/静态回退的唯一事实源）。

## 2. 设计纪律

- 三宠不得只是「同一高亮换色」：新宠的 companion 动作与 board 结构/动画名必须与现有三宠结构互异，模板里写清差异点。
- 领域层只产语义 effect（`utils/pet-skills.ts`），不知道 CSS、动画名、视觉毫秒；演出时长与映射只住在 `SKILL_PRESENTATION_REGISTRY`。
- 页面 `pages/index/` 只做 casting→active→resolve 调度与清理；`companion-guide` 只消费 petMotion、`memory-board` 只消费 boardTheme/effect；WXML 不写散落 petId 分支。
- H5 适配层（`design/skill-lab/`）复用同一注册表与时长 token，不得复制第二套宠物主题映射。
- 技能语义红线：演出不得改变规则或泄露错误目标；`canUsePetSkill` / `usePetSkill` 守卫不动；真实 partner 身份不得从 candidates 效果泄露。

## 3. 资产清单

| 资产 | 路径 / 登记处 | 备注 |
| --- | --- | --- |
| PNG 立绘 | `miniprogram/assets/pets/<id>.png` | 原生运行用；风格与现有三宠同族 |
| 设计稿（剪影/转面/表情/动作） | `design/pet-ip/<id>/`（`silhouette-explorations.svg` `turnaround.svg` `expressions-actions.svg` `design-notes.md`） | 参照现有 `pu-tong/` `dou-hao-wei/` `tuan-yi-zai/` 目录结构 |
| 图鉴/阵容页 | `design/pet-ip/lineup/` | 三宠变 N 宠时同步更新 |
| 资产映射 | `miniprogram/assets/manifest.ts` 的 `PET_FILE_IDS` + `PET_IMAGE_MAP` | 与 PNG 清单一致性交叉校验（`tests/pet-assets.test.ts`） |
| SFX 试听候选 | `design/skill-lab/audio/` + `audio/manifest.json`（稳定素材 ID / 分组 / 循环标记 / SHA-256） | LAB ONLY：纯试听，不接游戏规则 |

## 4. 目录与注册表扩展步骤（按序执行）

1. **身份**：`miniprogram/utils/pets.ts` 的 `PET_CATALOG` 登记一项（id/name/availability/fragmentCost/requiredCompletedLevel），`PetId` 联合类型扩一员。
2. **技能语义**：`miniprogram/utils/pet-skills.ts` 定义 effect 构造（沿用共用硬守卫；不可构造时拒绝且不耗能）；`PET_SKILL_REGISTRY` 登记 petId → skill。
3. **演出**：`miniprogram/components/shared/skill-presentation.ts` 的 `SKILL_PRESENTATION_REGISTRY` 登记 petMotion / boardTheme / castingDurationMs / 静态回退 token；`view-models.ts` 的 `PET_SKILL_PRESENTATIONS` 补技能名。
4. **资产**：投放 `miniprogram/assets/pets/<id>.png`，更新 `manifest.ts` 的 `PET_FILE_IDS` + `PET_IMAGE_MAP`。
5. **设计稿**：按 §3 建 `design/pet-ip/<id>/` 目录并写 `design-notes.md`。
6. **H5 实验室重建**：`node design/skill-lab/build.mjs` —— tabs/名称/数量/内嵌资产/审计全部由目录自动生成，实验室骨架无需修改（`design/skill-lab/README.md` 的目录驱动约定）。
7. **测试**：扩展 `tests/pets.test.ts`、`tests/pet-skills.test.ts`、`tests/skill-presentation.test.ts`、`tests/pet-atlas.test.ts`、`tests/pet-assets.test.ts`、`tests/page-collection.test.ts` 等对应断言；`design/pet-ip/<id>/character.test.mjs` 独立 node:test。
8. **重跑四条实验室命令**（§5 验收）。

注意：以上是未来解冻后的步骤清单；本卡期间**不执行任何一步**，新增宠物属冻结范围。

## 5. 验收清单（每张宠物卡复制勾选）

工程门禁：

- [ ] `cd apps/memory-match && npm run check` 全绿（TS + Vitest 全量含新宠断言）。
- [ ] `node design/skill-lab/build.mjs` 重建成功，tabs 数量随 `PET_CATALOG` 自动 +1。
- [ ] `node design/skill-lab/chrome-audit.mjs` 真实 Chrome：新宠 tab 可选、技能可施放、截图（390×844）齐备。
- [ ] `node --test design/skill-lab/skill-lab.test.mjs` 与 `node --test design/skill-lab/skill-lab-motion.test.mjs` 通过（注册表 token 单一事实源、无 petId 复制映射）。
- [ ] `node --test design/pet-ip/<id>/character.test.mjs` 通过；`design/**` 仍被 Vitest 排除（不出现 `No test suite found`）。

演出与守卫：

- [ ] 新宠 companion 动作 / board 主题结构与现有三宠互不相同，非换皮。
- [ ] 技能前后、resolve、重开、换宠链路真实 Chrome 复核；resolve 后回 idle、演出 DOM 与两类 timer 清理有轨迹证据。
- [ ] 守卫：未拥有/未携带、非单选、已有 effect、能量不足、重复施放各有一条「拒绝且不耗能」测试。
- [ ] 减少动态：系统 `prefers-reduced-motion: reduce` 时动画全关、落 `*-static` 回退 token，最终静态提示与文字保留。
- [ ] 静音：`design/skill-lab/` 面板纯试听（无 autoplay、`play()` 仅出现在「播放」点击处理内）；生产不因新宠引入自动播放或未登记 SFX。
- [ ] audioCue 若启用：素材在 `audio/manifest.json` 有稳定 ID + SHA-256，微信侧兼容留人工试听（浏览器可解码 ≠ 微信通过）。

微信人工验收（用户执行，Chrome 不冒充微信）：

- [ ] 微信开发者工具 / 真机：图鉴出现新宠、兑换（碎片/前置关）、携带切换、施法动作与棋盘主题、减少动态设置下表现。


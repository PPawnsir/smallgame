# 稳定开发流程（memory-match）

本文件是 `apps/memory-match` 的默认开发流程基线，沉淀自 2026-11 的 10 关挑战、宠物 IP、技能实验室与 H5 预览批次。**用户已冻结新玩法扩展**：今天起的新卡先打地基、按本流程值守，不夹带新机制实现。

适用范围：`apps/memory-match` 下的代码、测试、设计稿与文档。示例路径均来自当前真实目录。

## 1. 流程总览（七步）

```
① 需求原文 / 范围冻结
        ↓
② 任务拆解（dependsOn / touches）
        ↓
③ 分层实现（领域 → 表现契约 → 页面 → 组件 → H5）
        ↓
④ 测试（Vitest 工程门禁 + design/ 独立 node:test）
        ↓
⑤ 真实 Chrome 验证（H5 预览 / 审计脚本 + 实际看图）
        ↓
⑥ 微信人工验收（开发者工具 / 真机，用户执行）
        ↓
⑦ 工作日志沉淀
```

每一步的产出与红线如下。

### ① 需求原文 / 范围冻结

- 需求卡（见 [CONTENT_REVIEW_TEMPLATE.md](./CONTENT_REVIEW_TEMPLATE.md)）必须先贴**用户原话**，再写转述。转述与原话冲突时以原话为准。
- 明确「本卡做什么 / 不做什么」。冻结期内新增玩法诉求一律上报（escalate），不得夹带实现。
- 产出：一张带验收命令的卡片，范围字段（in scope / out of scope）各至少一行。

### ② 任务拆解（dependsOn / touches）

- 大特性先建 epic 卡，再拆子卡；单卡 10–30 分钟可独立完成为宜。
- 每卡声明 `touches`（将改动的文件），并行卡不得同时编辑同一文件。历史瓶颈：单页 `pages/index/index.*` 曾是多 Worker 的文件锁，所以共享契约（`components/shared/`）先行、集成卡最后。
- 有依赖的卡用 `dependsOn` 显式声明，禁止隐式时序假设。
- 拆解前把已读关键文件写入卡片的 `contextFiles`（路径 + 行号范围），减少子代理从零 grep。

### ③ 分层实现（五层）

各层职责与既有目录一一对应，新代码不得跨层越权：

| 层 | 真实目录 / 文件 | 职责 | 禁止 |
| --- | --- | --- | --- |
| 领域层 | `miniprogram/utils/`（`game.ts` `challenge.ts` `pets.ts` `pet-skills.ts` `mobile-layout.ts`） | 纯函数与规则、存档结构、技能语义 effect | 不知道 CSS、动画名、视觉时长 |
| 表现契约层 | `miniprogram/components/shared/`（`skill-presentation.ts` `view-models.ts` `game-contract.ts` `layout-rpx.ts`） | 演出注册表、纯 VM、props/events 契约（视觉 token 基准在 `design/ui-prototype/design-tokens.json`、设计侧参考 `design/ui-prototype/theme.wxss`；生产零 WXSS，字体入口 `game/canvas-paint.ts` 的 `CANVAS_FONT_FAMILY`） | 写业务规则或第二套宠物映射 |
| 页面编排层 | `miniprogram/pages/index/` | casting→active→resolve 调度、epoch/timer、重开/换关/换宠/终局清理 | 决定具体动画名称 |
| 组件表现层 | `miniprogram/components/`（`game-hud` `game-actions` `companion-guide` `memory-board` `level-select-dialog` `result-dialog` `pet-collection-dialog`） | 只消费 VM properties，经 `triggerEvent` 抛用户意图 | 直接读写存储、自开倒计时、改游戏状态 |
| H5 适配层 | `design/implementation-preview/`（构建链冻结：其引用的旧生产 WXSS 已退役，断裂另案修复） `design/skill-lab/` `design/mobile-preview/` | 复用同一编译产物与 VM 做浏览器验证 | 复制第二套宠物主题映射、写回生产 |

补充约定：布局统一走 `mobile-layout.ts` / `layout-rpx.ts`，组件不得另写尺寸公式；固定列卡片网格用 CSS Grid（`grid-template-columns` 显式绑定），禁止回退 flex-wrap 卡片布局；动画只用 CSS transform/opacity keyframes，组件不自开 timer、不写 JS 逐帧。

### ④ 测试

工程门禁（`apps/memory-match` 下执行）：

```bash
npm run check          # = npm run typecheck && npm test（tsc --noEmit + vitest run）
```

- `tests/` 全部参与 Vitest；新增测试放进 `tests/` 或既有收集范围。
- `design/**` 由 `vitest.config.ts` 以 `exclude: [...defaultExclude, '**/design/**']` 隔离，只走各自独立 `node --test` 命令。**不得为了消除收集冲突删除、迁移或跳过设计测试**（决策 [[n-mwn6ck1ude9i]]）。
- 设计/实验室独立验收命令（按需，卡上声明哪条就跑哪条）：

```bash
node design/implementation-preview/build.mjs
node --test design/implementation-preview/preview.test.mjs
node design/skill-lab/build.mjs
node design/skill-lab/chrome-audit.mjs
node --test design/skill-lab/skill-lab.test.mjs
node --test design/skill-lab/skill-lab-motion.test.mjs
node --test design/pet-ip/pu-tong/foundation.test.mjs   # 其余 pet-ip 同款
```

- 测试红线：**不得删除运行产物（如 `design/**/preview.png`、`chrome-audit.json`）或删测试来让门禁变绿**；断言要钉住行为（数量、数值、结构、轨迹），不能只查「文件存在」。

### ⑤ 真实 Chrome 验证

- H5 预览/实验室页面用真实 headless Chrome（`chrome-audit.mjs` 走 CDP）或用户登录态 Chrome 实开，覆盖交互、DOM、截图（320×568 / 390×844 等双视口）。
- Worker、Verifier、主窗口都须**实际看图**，不能只看测试数字。Chrome 路径不在默认位置时用 `CHROME_PATH` 指定。
- 边界：真实 Chrome 只证明 H5 面，**不得把 Chrome 冒充微信模拟器或真机验证**；微信侧行为一律留给 ⑥。

### ⑥ 微信人工验收

- 组件化、视觉接入、技能演出、锁与清理等涉及运行时行为的改动，由用户在微信开发者工具 / 真机复核。
- 卡片须列出「请用户在微信里看什么」清单（具体操作 + 预期现象），不写「微信里没问题」这种空结论。
- Chrome H5 通过 ≠ 微信平台通过；音频解码通过 ≠ 听感/母带验收通过。

### ⑦ 工作日志沉淀

- 任务验收/阶段收尾时按「工作日志约定」（note kind=log，四段制：做了什么/改了什么/遗留什么/相关笔记）写日志，逐条带可验证锚点（卡 id / 文件路径 / 断言数）。

## 2. 角色职责

| 角色 | 职责 |
| --- | --- |
| direct（主窗口亲办） | 小改/裁决类；不进派发池，由主窗口直接处理 |
| Worker | 领卡执行：先复用卡片 contextFiles 调研；动笔前报计划闸口（列出将改动文件清单，与 touches 比对）；按分层写代码；跑验收命令；`board_report kind=complete` 上报（summary/changes/selfTest/diffStat） |
| Verifier | 独立复跑硬性验收命令（不许只信 Worker 自测输出）；核对分层越权、测试证据真实性、Chrome 看图；`board_verdict` 提交结论 |

通用红线（所有角色）：

1. 不把 Chrome 当微信验收；两者结论分开写。
2. 不删运行产物、不删/跳测试来修绿灯；改不了的原因写进上报。
3. 不 `git add / commit / push`；不 `git checkout / restore / reset --hard / clean`。**提交、发布一律由主窗口在验收通过后承接**——当前 `D:\smallprocess` 工作区并非 git 仓库，发布边界更显式：版本号、tag、对外分发由主窗口统一决策，Worker 工作区改动保持未提交/未发布状态交付。
4. Worker 只管自己 touches 内的文件；他人改动他人文件与本卡无关，需要干净基线时上报裁决。

## 3. 新增内容值守口诀

- 新关卡：走 [LEVEL_DESIGN_CHECKLIST.md](./LEVEL_DESIGN_CHECKLIST.md)。
- 新宠物 / 宠物 IP 扩展：走 [PET_IP_DESIGN_CHECKLIST.md](./PET_IP_DESIGN_CHECKLIST.md)。
- 任何需求卡、评审、验收记录：用 [CONTENT_REVIEW_TEMPLATE.md](./CONTENT_REVIEW_TEMPLATE.md) 的模板复制填写。


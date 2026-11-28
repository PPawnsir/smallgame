# 贡献指南（CONTRIBUTING · 根入口）

本文件是 `apps/memory-match` 的**开发说明总入口**，面向零记忆的子 Agent / 新 Worker：只读本文 + 链接的文档，就能按既有规范开发，不需要重新考古历史对话。所有路径、命令与文件名均与当前工程实际一致；与实现冲突时以源码为准并上报修正文档。

> 阅读顺序：本文 → [docs/MINIPROGRAM_ARCHITECTURE.md](./docs/MINIPROGRAM_ARCHITECTURE.md)（架构与分层铁律）→ [docs/ASSET_PIPELINE.md](./docs/ASSET_PIPELINE.md)（素材管线）→ [docs/DEVELOPMENT_WORKFLOW.md](./docs/DEVELOPMENT_WORKFLOW.md)（流程七步详解）。

## 1. 项目定位与冻结范围

- **是什么**：纯前端微信小程序「记忆翻牌」——10 关进阶限时翻牌配对 + 宠物收集（三宠技能）循环，无后端、无网络请求、无登录、无广告、无隐私接口、不涉及充值/抽奖/真实货币。
- **技术栈**：微信原生 WXML + WXSS + TypeScript；Vitest（5.x）测纯逻辑与页面回归；tsc（7.x）`--noEmit` 严格类型检查。Node ≥ 20。项目**没有小程序运行时 npm 依赖**，不需要「构建 npm」。
- **冻结范围**（决策 [[n-mwoubzr3hv6t]]）：当前处于新玩法冻结期——**不实现新关卡机制、不新增宠物、不引入后台/账号/支付**。实验室与文档可以定义未来扩展协议（见 [docs/LEVEL_DESIGN_CHECKLIST.md](./docs/LEVEL_DESIGN_CHECKLIST.md)、[docs/PET_IP_DESIGN_CHECKLIST.md](./docs/PET_IP_DESIGN_CHECKLIST.md)），但不能夹带生产玩法扩张；新玩法扩张必须等待用户明确指令，收到此类诉求一律 escalate 上报。
- 音频方向已定（仅记录，未实装）：BGM 选 `bgm-floating-morning`，其余 12 条 SFX 采用实验室候选，不选另外两首 BGM（详见 [docs/ASSET_PIPELINE.md](./docs/ASSET_PIPELINE.md) §6）。

## 2. 环境与命令

首次准备（在 `apps/memory-match` 下执行）：

```bash
npm install        # 或按锁文件复现：npm ci
```

工程门禁（每张卡硬性验收的默认命令）：

```bash
npm run check      # = npm run typecheck && npm test（tsc --noEmit + vitest run）
npm run typecheck  # 仅类型检查
npm test           # 仅 Vitest
npm run test:watch # watch 模式（交互调试用）
```

设计/实验室独立验收命令（`design/**` 被 `vitest.config.ts` 的 `exclude` 隔离，只走各自 `node --test`；按卡上声明哪条就跑哪条，**不得为消冲突删/迁/跳设计测试**）：

```bash
node design/implementation-preview/build.mjs          # 离线预览构建 + 真实 Chrome CDP 截图/审计
node --test design/implementation-preview/preview.test.mjs
node design/skill-lab/build.mjs                       # 技能实验室重建（改生产源码/PNG 后才需要）
node design/skill-lab/chrome-audit.mjs                # 真实 Chrome DOM/交互审计
node --test design/skill-lab/skill-lab.test.mjs
node --test design/skill-lab/skill-lab-motion.test.mjs
node --test design/skill-lab/audio/audio.test.mjs     # 音频候选复现与清单契约
node --test design/pet-ip/pu-tong/foundation.test.mjs # 其余 pet-ip 目录同款
```

Chrome 不在默认路径时用 `CHROME_PATH` 环境变量指定可执行文件。当前工作区 `D:\smallprocess` **不是 git 仓库**：版本号、tag、分发由主窗口统一决策，Worker 改动保持未提交状态交付。

## 3. 目录地图

```text
apps/memory-match/
├─ CONTRIBUTING.md              # 本文件：开发说明根入口
├─ README.md                    # 功能文档 + 验证记录 + 微信人工验收清单
├─ project.config.json          # 开发者工具项目配置（touristappid 占位）
├─ package.json / tsconfig.json / vitest.config.ts
├─ docs/                        # 流程与架构文档（本入口链接的全部文档）
│  ├─ DEVELOPMENT_WORKFLOW.md   # 开发流程七步详解（角色职责 + 红线）
│  ├─ LEVEL_DESIGN_CHECKLIST.md # 未来新关卡 definition-first 模板（冻结期只留模板）
│  ├─ PET_IP_DESIGN_CHECKLIST.md# 未来新宠物模板（冻结期只留模板）
│  ├─ CONTENT_REVIEW_TEMPLATE.md# 需求卡/设计评审/H5 评审模板
│  ├─ MINIPROGRAM_ARCHITECTURE.md # 架构分层与三条铁律
│  └─ ASSET_PIPELINE.md         # 素材管线与音频方向
├─ miniprogram/                 # 微信小程序包（生产代码）
│  ├─ app.ts / app.json / app.wxss / sitemap.json
│  ├─ pages/index/              # 唯一页面：状态所有权 + epoch/timer + 事件守卫
│  ├─ components/shared/        # 表现契约层：skill-presentation / view-models / game-contract / layout-rpx / theme.wxss
│  ├─ components/{game-hud,game-actions,companion-guide,memory-board,level-select-dialog,result-dialog,pet-collection-dialog}/
│  ├─ assets/                   # manifest.ts + fruits/(15 PNG) + pets/(3 PNG) + companion/(putong.png)
│  └─ utils/                    # game / challenge / pets / pet-skills / mobile-layout / pet-atlas.ts(+生成 pet-atlas.js)
├─ tests/                       # Vitest（18 个 .test.ts 文件，全量收集）
└─ design/                      # LAB ONLY 设计与验证（不进运行包，见 §5）
   ├─ implementation-preview/   # 离线 30 场景预览 + Chrome CDP 截图/DOM/交互链审计
   ├─ skill-lab/                # 独立 H5 技能实验室（file:// 直开；audio/ 内 15 条原创候选）
   ├─ pet-ip/                   # 三宠设计稿（pu-tong / dou-hao-wei / tuan-yi-zai / lineup / shared / board）
   ├─ runtime-assets/           # 运行资产母版（fruits / pets / putong-companion.svg）
   ├─ ui-prototype/             # 设计 token（design-tokens.json）
   └─ mobile-preview/           # 单屏几何预览
```

## 4. 分层依赖（新代码不得跨层越权）

| 层 | 目录 | 只做 | 禁止 |
| --- | --- | --- | --- |
| 领域层 | `miniprogram/utils/`（game/challenge/pets/pet-skills/mobile-layout） | 纯函数、规则、存档结构、语义 effect | 知道 CSS、动画名、视觉时长 |
| 表现契约层 | `miniprogram/components/shared/`（skill-presentation/view-models/game-contract/layout-rpx/theme.wxss） | 演出注册表、纯 VM、props/events 契约、视觉 token | 写业务规则或第二套宠物映射 |
| 页面编排层 | `miniprogram/pages/index/` | casting→active→resolve 调度、epoch/timer、重开/换关/换宠/终局清理、事件守卫 | 决定具体动画名称、散写 petId 分支 |
| 组件表现层 | `miniprogram/components/*`（7 组件） | 只消费 VM properties，`triggerEvent` 抛用户意图 | 读写存储、自开倒计时、改 GameState、做余额裁决 |
| H5 适配层 | `design/implementation-preview/` `design/skill-lab/` `design/mobile-preview/` | 复用同一编译产物与 VM 做浏览器验证 | 复制第二套宠物主题映射、写回生产 |

依赖方向只有「上层 import 下层」：页面/组件 → shared → utils；`design/**` 只读 `miniprogram/` 产物，绝不写回。详细职责与数据流见 [docs/MINIPROGRAM_ARCHITECTURE.md](./docs/MINIPROGRAM_ARCHITECTURE.md)。

## 5. 开发七步（原生设计 → 素材 → 实验室 → 实装 → 测试 → 微信人工验收 → 日志）

每一步的产出与红线详见 [docs/DEVELOPMENT_WORKFLOW.md](./docs/DEVELOPMENT_WORKFLOW.md)，此处为执行口诀：

1. **原生设计**：先在 `design/` 写矢量源/原型（如 `design/pet-ip/<id>/*.svg`、`design/ui-prototype/design-tokens.json`），经设计评审模板（[CONTENT_REVIEW_TEMPLATE.md](./docs/CONTENT_REVIEW_TEMPLATE.md)）定稿，不直接在 WXML 里即兴造型。
2. **素材生成**：按 [docs/ASSET_PIPELINE.md](./docs/ASSET_PIPELINE.md) 产出透明 PNG / MP3，登记 manifest（尺寸、响度、SHA-256），矢量源留在 `design/`。
3. **实验室渲染**：`node design/skill-lab/build.mjs` 或 `node design/implementation-preview/build.mjs` 重建 H5，把素材以 data URI 内嵌快照，在真实 Chrome 里看实际渲染与交互（双视口 320×568 / 390×844）；实验参数只允许出现在黄色 LAB ONLY 区域，不写回生产。
4. **实装**：按 §4 分层写生产代码——领域 effect → 注册表/VM → 页面调度 → 组件消费，一次只动一层能动的最小面。
5. **测试**：`npm run check` 全绿；新增行为同步扩断言（数量/数值/结构/轨迹，不能只查「文件存在」）；涉及 `design/` 的卡再跑各自 node:test 命令。
6. **微信人工验收**：Chrome 只证明 H5 面，**不冒充微信模拟器或真机**；卡片列「请用户在微信里看什么」清单（README 末尾有现成总清单）。
7. **日志沉淀**：按工作日志约定（note kind=log，四段制）写结论，逐条带可验证锚点。

## 6. 看板 / touches / dependsOn 纪律

- **领卡先读 context**：卡片 `contextFiles`（路径 + 行号范围）是主窗口预研结论，用 read 按行号自取，不要从零 grep。
- **动笔前报计划闸口**：调研完成后先 `board_report kind=progress`，question 以「计划改动：」开头列出将改的文件清单，与卡上 `touches` 比对，越界会被纠正。
- **touches = 文件锁**：只改卡上声明的文件；确实需要额外文件时经 `board_report kind=escalate` 上报，由主窗口仲裁扩权，不要静默越界。他人改动他人文件与本卡无关。
- **dependsOn 显式声明依赖**：单卡 10–30 分钟可独立完成为宜；大特性先建 epic 再拆子卡；共享契约（`components/shared/`）先行、集成卡最后。
- **git 红线**（当前工作区非 git 仓库时同样适用为交付纪律）：不 `git add / commit / push`，不 `git checkout / restore / reset --hard / clean`——提交、发布一律由主窗口在验收通过后承接。
- **大文件纪律**：单文件 >8KB 时先 write 骨架、再 edit 逐块（≤4KB）追加，不要单次全量输出。
- **档位自修正**：实际力度与卡上 size 档不符时，用 `board_report` 的 `sizeHint` 上报修正。

## 7. 常用验收命令速查

| 场景 | 命令（`apps/memory-match` 下） |
| --- | --- |
| 工程门禁（每卡默认硬性验收） | `npm run check` |
| 只跑类型 | `npm run typecheck` |
| 只跑 Vitest | `npm test` |
| 离线预览重建 + Chrome 截图/审计 | `node design/implementation-preview/build.mjs` |
| 预览结构复核 | `node --test design/implementation-preview/preview.test.mjs` |
| 技能实验室重建 | `node design/skill-lab/build.mjs` |
| 实验室 Chrome 审计 | `node design/skill-lab/chrome-audit.mjs` |
| 实验室结构/动效/音频 node:test | `node --test design/skill-lab/skill-lab.test.mjs`（及 `-motion` / `audio/audio` 同款） |
| 音频候选重新生成 | `python design/skill-lab/audio/generate.py` |
| pet-atlas 运行产物再生成 | 见 §8 的 tsc 命令 |

## 8. pet-atlas.ts / pet-atlas.js 与 Vitest TS 优先纪律

- **TS 是唯一逻辑源**：全部小程序源码用 TypeScript 写，不手写同名 `.js` 双源。`project.config.json` 保持 `setting.useCompilerPlugins` 含 `typescript`、`ignoreDevUnusedFiles=false`、`ignoreUploadUnusedFiles=true`。
- **`miniprogram/utils/pet-atlas.js` 是当前唯一生成型 CommonJS 例外**（因微信开发者工具编译缓存曾拒发现新增 TS 模块）：它是从 `pet-atlas.ts` 生成的运行产物，首行带 `GENERATED FROM pet-atlas.ts` 标记；**JS 不允许手改逻辑**，改 TS 后必须重新生成：

```bash
npx tsc --ignoreConfig miniprogram/utils/pet-atlas.ts --target ES2020 --module Node16 --moduleResolution node16 --outDir .tmp-pet-atlas --esModuleInterop --skipLibCheck --types miniprogram-api-typings --noEmit false
```

生成后把产物复制到 `miniprogram/utils/pet-atlas.js`（保留标记行）。
- **`tests/module-paths.test.ts`** 扫描全部 TS 的相对 import/require 并模拟微信 CommonJS 加载，锁定该产物导出与三宠数据；新增模块先过这条测试。
- **Vitest 收集范围**：`tests/` 全量参与（当前 18 个测试文件）；`design/**` 被 `vitest.config.ts` `exclude` 隔离走 node:test。新增测试放 `tests/`，不要放 `miniprogram/` 内。

## 9. 禁止事项（红线汇总）

1. **不夹带新玩法**：新关卡机制、新宠物、后台/账号/支付一律冻结（§1）；相关诉求 escalate，不在文档/实验室里夹带生产实现。
2. **不越层**：领域层不写动画名；组件不读存储、不开 timer、不做余额/拥有/前置关裁决；页面不散写 petId 分支、不决定动画名称；H5 不复制第二套宠物主题映射（详见架构文档三条铁律）。
3. **不删产物/不删测试修绿灯**：`design/**/preview.png`、`chrome-audit.json` 等运行产物与既有测试不许删除或跳过来换取门禁变绿；改不了的原因写进上报。
4. **不把 Chrome 当微信验收**；音频「可解码」≠「听感/母带/微信平台验收通过」。
5. **不 git add/commit/push、不 checkout/restore/reset --hard/clean**（§6）。
6. **不自开 timer、不写 JS 逐帧**：动画只用 CSS transform/opacity keyframes；布局统一走 `mobile-layout.ts`/`layout-rpx.ts`，固定列卡片网格用 CSS Grid，不回退 flex-wrap。
7. **不引入网络资源**：无字体 `url()`/`@font-face`、无 CDN、无外部图片/音频；实验室/预览全部 data URI 内嵌、`connect-src 'none'`。
8. **不伪造看图结论**：视觉复核必须有人**实际看图**；本运行模型若无图像读取能力（`read_image` 不可用），须在自测情况里明确声明，把逐张看图交给 Verifier / 主窗口执行——不写、也不信「所有 Worker 必须看图」这类超出实际能力的要求。
9. **不做不可逆操作 / 发布 / 隐私权限 / 付费决策**：发布上线、AppID、隐私接口、体验版分发由主窗口与用户裁决。

## 10. 文档地图

- 流程详解与角色职责：[docs/DEVELOPMENT_WORKFLOW.md](./docs/DEVELOPMENT_WORKFLOW.md)
- 架构分层与铁律：[docs/MINIPROGRAM_ARCHITECTURE.md](./docs/MINIPROGRAM_ARCHITECTURE.md)
- 素材管线与音频方向：[docs/ASSET_PIPELINE.md](./docs/ASSET_PIPELINE.md)
- 功能文档 / 验证记录 / 微信人工验收清单：[README.md](./README.md)
- 未来关卡模板：[docs/LEVEL_DESIGN_CHECKLIST.md](./docs/LEVEL_DESIGN_CHECKLIST.md)
- 未来宠物模板：[docs/PET_IP_DESIGN_CHECKLIST.md](./docs/PET_IP_DESIGN_CHECKLIST.md)
- 需求卡与评审模板：[docs/CONTENT_REVIEW_TEMPLATE.md](./docs/CONTENT_REVIEW_TEMPLATE.md)



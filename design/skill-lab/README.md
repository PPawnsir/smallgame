# 宠物技能实验室（独立 H5 · LAB ONLY）

`design/skill-lab/` 是可单独交付的完全离线实验页。它读取并实际编译、执行现有生产函数，但**绝不自动写回小程序**，也不是微信开发者工具或真机模拟器。

## 宠物目录驱动（可扩展）

实验室的宠物 tabs、宠物名称与当前数量**全部由真实领域目录生成**，页面与构建器不写死任何宠物 id：

- 宠物清单：`miniprogram/utils/pets.ts` 的 `PET_CATALOG`（id / 名称 / 顺序）；
- 技能演出：`miniprogram/components/shared/view-models.ts` 的 `PET_SKILL_PRESENTATIONS`（kind / 技能名）；
- 资产映射：`miniprogram/assets/manifest.ts` 的 `PET_IMAGE_MAP` / `PET_FILE_IDS`（PNG 路径与清单一致性交叉校验）。

**新增宠物只需扩展领域目录 / 资产 / 技能与演出注册表**（在 `PET_CATALOG`、`PET_FILE_IDS`+`PET_IMAGE_MAP`、`PET_SKILL_REGISTRY` 与 `PET_SKILL_PRESENTATIONS` 各登记一项并提供 PNG），重新运行 `node design/skill-lab/build.mjs` 即可：tabs、名称、数量、内嵌资产与审计全部随目录自动更新，实验室骨架无需修改。

## 直接打开（无需 Node、后端或构建服务）

双击已生成的 **`index.html`**，或把它拖进 Chrome / Edge。地址栏必须是：

```text
file:///.../apps/memory-match/design/skill-lab/index.html
```

运行时没有 HTTP 服务、CDN、ES module、`fetch`、XHR 或任何网络请求。HTML 内联 classic JavaScript 与 CSS。目录宠物与 15 张水果 PNG（当前快照 3 宠 + 15 水果 = 18 张）在构建时由 `build.mjs` 按 `PET_CATALOG` / `PET_IMAGE_MAP` 清单读取并整体内嵌为 `data:image/png;base64`，页面通过 `SKILL_LAB_IMAGE_DATA` 映射（逻辑路径 → data URI）统一渲染：

- 静态宠物 tabs 与 companion 的 `<img src>` 直接使用内嵌 data URI；
- 动态水果卡面（翻开/候选/精准照亮）与 companion 换宠切换统一经 `imageData(逻辑路径)` 从 `window.SKILL_LAB_IMAGE_DATA` 取值；
- 因此双击 `index.html` 走 file:// 打开时对 `miniprogram/assets/` **没有任何图片文件路径依赖**，页面可单独拷贝分发。

导出 JSON 的 `source.petImages` 仍保留 `../../miniprogram/assets/pets/*.png` 逻辑路径供审计溯源，`source.imageEmbed` 只记录内嵌条目数（当前目录 3 宠 + 15 水果 = 18，随目录扩展自动增长），不含大段 base64。CSP 的 `img-src` 允许 `data:`、`connect-src 'none'` 阻断连接；`blob:` 只用于浏览器本地下载导出文件，不发起网络请求。

只有修改生产源码或宠物/水果 PNG 之后需要重新生成页面时，才在项目依赖已安装的条件下运行 `node design/skill-lab/build.mjs`（内嵌 data URI 是构建时快照，资产变更不会自动刷新）。临时 tsc 目录会在构建结束删除。

## 音频试听（LAB ONLY · 只接试听）

入口：直接打开生成的 `index.html`，第 **05 区「音频试听」** 面板（`#audio-panel`）。面板按 **BGM / 基础 / 宠物** 三组展示全部 15 条素材，每行都标注稳定素材 ID（即 MP3 文件名去扩展名）与中文名，并提供：

- **播放 / 暂停 / 停止** 三个独立按钮：无自动播放，任何播放都只能由用户**点击「播放」**触发；**停止即暂停并归零** `currentTime`；
- **独立音量**滑杆（0–1，逐条独立生效）；
- **BGM 循环开关**（仅 3 条 BGM 提供；基础/宠物 SFX 恒不循环）；
- 面板顶部的「当前素材 / 播放状态」实时显示。

音频来源与内嵌方式：`design/skill-lab/audio/` 下第 1 卡产出的 15 条**原创候选** MP3（3 循环 BGM / 6 基础 SFX / 6 宠物演出 SFX）。`build.mjs` 构建时读取 `audio/manifest.json`（唯一逐条元数据清单），逐条校验稳定 ID、分组、循环标记、ID3 头与 SHA-256 后，以 `data:audio/mpeg;base64` 整体内嵌到独立 JSON script（`skill-lab-audio-data`），页面运行时零音频文件路径依赖。CSP 为此显式允许 `media-src data:`，`connect-src` 仍保持 `'none'`，不放松离线约束。

素材选择方式：候选的取舍以 `audio/manifest.json` 为准（逐条 ID、中文名、风格、BPM、实测时长与响度）；需要重新生成或调整候选时，在仓库根目录执行 `python apps/memory-match/design/skill-lab/audio/generate.py`（详见 `audio/ORIGINALITY.md`），再运行 `node apps/memory-match/design/skill-lab/build.mjs` 重新内嵌。选中的候选进入正式产品前，须按 ORIGINALITY.md 的边界完成人工试听、编曲/混音/母带与微信平台验证。

只接试听的原创候选边界（硬约束）：

1. 面板是**纯试听**用途：试听脚本不引用 `SkillLabProduction` / `SkillLab`，**不接游戏规则**——施放技能、翻牌、配对、胜负、兑换、切换宠物 / 重开棋盘都不会触发任何声音，也不会写回 `miniprogram`；
2. 这些素材是**原创候选 / 非专业母带 / 非最终配乐 / 未人工听感验收**，浏览器可解码不代表微信播放器兼容，不能把测试通过当作作曲或听感验收通过；
3. 页面无自动播放（无任何 autoplay 行为），`play()` 只出现在「播放」按钮的点击处理内；停止即暂停并归零；
4. 生产接入（BGM 循环策略、SFX 触发点、能量扣减联动等）属于后续生产实施任务，不允许从实验室面板直接演化出生产音频规则。

音频相关验收命令（在仓库根目录或 `apps/memory-match` 下按路径执行）：

```bash
node design/skill-lab/build.mjs
node --test design/skill-lab/audio/audio.test.mjs
node --test design/skill-lab/skill-lab.test.mjs
```

`skill-lab.test.mjs` 会复核 15 条 `data:audio/mpeg` URI（逐条 ID3 头与 SHA-256）、manifest 元数据与分组、三组面板控件、无自动播放、`media-src data:` 离线 CSP、游戏脚本零音频耦合，以及既有图片内嵌与生产源码哈希回归。

## 怎么实验

1. 选择出战宠物（tabs 由真实 `PET_CATALOG` 生成，当前为 蒲瞳 / 逗号尾 / 团翼仔）或 L1–L10；切换即建一局。
2. 输入确定性种子，选择首卡（也可直接点棋盘），点击“首翻”。同一种子、关卡、首卡可重复复现。
3. 点击“施放技能”，观察真实效果、棋盘锁和共鸣能量 `1 → 0`。
4. 点击“收尾 resolve”手动清理，或等待 LAB 定时器自动清理。重复施放会被真实守卫拒绝，重开恢复能量和技能使用标记。
5. 点击“重播”：保存首卡快照后经 `newRound` 重开并重走 `selectCard → canUsePetSkill → usePetSkill` 真实调用链，确定性复现同一 effect（慢放默认 3000ms，可选 1200/3000/6000 预设）。
6. 点击“导出 JSON”：页面显示快照，同时由 Chrome 下载真正的 `.json` 文件。

### 八方向不是“强行指定 partner”

方向按钮 / 下拉框只是 **LAB 首卡筛选器**：它根据当前真实棋盘标出可产生所选方向的 `◎` 首卡。用户仍须真实首翻，再经过 `canUsePetSkill` 与 `usePetSkill`。展示方向、位移和脚印只读取真实 `direction effect`，适配器不会改写方向或指定 partner。

当前棋盘没有对应排列时会明确提示换种子/关卡；几何上不存在方向时也明确拒绝。不会为了凑齐八方向伪造 effect。逗号尾效果只标记首卡锚点，不翻开 partner，也不把 `partnerId` 放进 effect。

## 相位与动作演出（casting / active / idle）

点击「施放技能」仍然是**同步真实结算**：`canUsePetSkill` / `usePetSkill` 立即执行，共鸣能量 `1 → 0`、技能锁即时生效；随后页面按相位渲染演出：

- **casting**：只有宠物施法动作（companion 动作层），棋盘主题与 effect 展示全部隐藏，但棋盘交互仍按真实 effect 锁定；
- **active**：开放棋盘主题演出——蒲瞳叶纹扫描（候选卡背薄荷/雾紫叶纹）、逗号尾真实方向罗盘 + 逐拍脚印（方向、行列差、步数全部读真实 direction effect）、团翼仔精准双环 + 翼形连接（reveal 一对两卡中心的装饰光带，网格几何近似定位）；
- **idle**：无演出（resolve 后回到 idle）。

动作与主题的**唯一事实源是真实编译的演出注册表**（`miniprogram/components/shared/skill-presentation.ts` 的 `SKILL_PRESENTATION_REGISTRY`，经 tsc 编译后作为 `SkillLabProduction.skillPresentation` 内联）。页面与构建器都不写 petId → 动作/主题映射：宠物动作类由 `petMotion` / `staticPetMotion` token 拼接，棋盘主题类由 `boardTheme` / `staticBoardTheme` token 拼接，三宠结构互不相同、不是同一高亮换皮。

### 时长实验语义（effect-duration = 点击到真实 resolve 的总时长）

- LAB 的「效果时长」输入仍是**点击施放到真实 `resolvePetSkill` 的总时长**：`casting = min(注册表 castingDurationMs（当前 260ms）, floor(总时长 / 4))`，剩余为 `active`；
- **300ms 实验仍在 300ms resolve**：casting 75ms + active 225ms，resolve 定时器始终按总时长触发（如 `setTimeout(..., effectDuration)`）；
- 相位只是渲染调度，**不改真实 effect**：施放前先克隆 `productionBaselineEffect`，相位链不触碰 `skillEffect`；候选数量裁剪等既有 LAB 适配照旧单独记录在 `labAdaptation`。

### 两类 timer 与演出 DOM 清理

页面维护**两类 timer**：casting 相位 timer（casting → active）与 resolve timer（总时长到点调用真实 resolve）。**重开、换宠、换关、手动 resolve、自动 resolve、重复施放**都统一经 `clearPhaseTimers` 清掉两类 timer，并移除演出 DOM（棋盘主题层/翼形连接、companion 动作层、跃起类）。每次清理都会在 `phaseTrace` 留下 `{event:'cleanup', reason, clearedCastingTimer, clearedResolveTimer, performanceDomRemoved}` 轨迹；`phase` / `phasePlan`（requestedDurationMs、castingMs、activeMs、注册表时长 token）/ `phaseTrace` 同时进入 `window.SkillLab.getState()` 运行时证据与「导出 JSON」的 `labPhase` 字段。

### keyed 局部 patch 与 src 防闪动边界

相位/候选/方向/主题更新采用 **keyed 局部 patch**：施放前保存整块棋盘的 JS 节点引用，casting/active/resolve 三点用 `===` 与 `board.children` 位置复核——棋盘、companion、动作层与全部卡片节点身份跨相位保留，不整块重建。内容变更只发生在真实 effect 触达的卡上：蒲瞳只有候选卡被缠上/退去（两条对称记录），逗号尾不修改任何卡（罗盘与脚印都在棋盘装饰层），团翼仔只动 anchor 与 partner 两卡，其余卡逐字节不变。

src 防闪动：`img.src` 只在 idle 换宠时写入，且全部为内嵌 PNG data URI；**相同宠物 data URI 零重复写入（零冗余赋值）**、演出期零 src 赋值、连续赋值必为不同宠物。三宠本体动作动画在演出期（casting/active）设置 `will-change: transform, opacity` 提升合成层，resolve 与重开后统一撤回 `auto`，不留常驻合成层负担。

### 蒲瞳原创枝桠分镜（2D 转身 · 原创矢量源）

蒲瞳 casting 为 **2D 转身蓄力**（`rotateY` 合成的 `matrix3d` 差分实测），不冒充全新背面立绘。枝桠素材来源为 `design/skill-lab/motion-assets/putong/` 的**原创矢量源**：`generate.mjs` 以固定种子程序化生成 SVG 与 PNG（同一几何模型、零外部素材、零网络），`manifest.json` 逐条登记每个文件的字节数与 SHA-256（含生成器自身哈希），`build.mjs` 将分阶段 PNG 内嵌为 data URI。分镜顺序：本体三阶段生长（萌芽 → 抽条 → 成荫）→ 候选卡藤蔓三阶段缠绕（入帧 → 缠边 → 满缠）→ 藤蔓退去留半透明叶印，卡片文字始终可读（叶印阶段 aria 可读复核）。枝桠层几何契约：中心距宠物头部 ≤3px、完整位于 companion 面板内、不被 390×844 视口裁切。

### 慢放默认与三档预设（LAB ONLY）

「效果时长」实验默认 **3000ms**，并提供 **1200/3000/6000 三档预设**按钮（同步时长输入框与选中态）。预设档位由 LAB 定时器在预设毫数附近准时触发真实 `resolvePetSkill`（如 1200ms 档实测 1206ms）。**实验室慢放不改生产**：生产注册表 `resolveAfterMs` 三宠仍为 1200、`castingDurationMs` 仍为 260，慢放只是 LAB 渲染调度参数，`productionWriteback` 恒为 false——不得据此声称生产时长已改或可变。

### 重播（真实规则链）

「重播」保存首卡快照（20 卡指纹：`cardId:卡面:是否翻开`），经 `newRound` 重开一局后**重走真实生产调用链** `selectCard → canUsePetSkill → usePetSkill`：确定性复现（同种子同关卡同首卡），重播 effect 与首次运行完全一致，共鸣能量真实 `1 → 0`，手动与 1200ms/6000ms 预设定时收尾均走统一清理链且干净。

### 动效纪律与减少动态

全部演出动画只用 **CSS transform / opacity keyframes**（`lab-*` 前缀，与小程序 memory-board / companion-guide 同族命名），组件不自开 timer、不写 JS 逐帧；装饰层绝对定位且 `pointer-events:none`，不占 Grid 几何。系统开启 `prefers-reduced-motion: reduce` 时关闭全部动画并落到注册表静态回退 token（`*-static` 结构类）：叶纹/脚印/双环/翼形连接保留静态样式，「候选」「精准一对」标签、罗盘方向文字与 `#direction-result` 文字提示全部保留，不依赖动画传达信息。

## 真实运行链

`build.mjs` 仿照 `implementation-preview`：

1. 用项目内 TypeScript 把生产入口及依赖编译到临时 CommonJS / ES2020 runtime。
2. 构建时实际执行 `createGameForLevel → endPreview → selectCard → canUsePetSkill → usePetSkill → resolvePetSkill`，并调用 shared `buildMemoryBoard / buildActionsViewModel / buildCompanionGuide / buildHudViewModel / buildLevelSelectViewModel`。
3. 将上述真实编译产物内联到单页。浏览器里的微型 CommonJS 加载器只允许解析本次编译的相对模块，不是手写技能 VM。
4. 宠物拥有 / 携带夹具由真实 `createPetMeta / applyLevelReward / redeemPet / equipPet` 构造（按当前 `PET_CATALOG` 逐只真实兑换）。
5. 目录宠物与 15 张水果 PNG 在构建时按 `PET_CATALOG` / `miniprogram/assets/manifest.ts` 清单读取并内嵌为 `data:image/png;base64`（`SKILL_LAB_IMAGE_DATA`），页面运行时零图片文件路径依赖。

页面状态和展示来自同一份真实 `GameState` 与 shared view-models。技能三态保持生产语义：

- **蒲瞳 candidates**：生产基线为至多 4 张背面候选，包含真实 partner，但不泄露其身份。
- **逗号尾 direction**：真实八方向、行列差与脚印；只有首卡翻开。
- **团翼仔 reveal**：精准临时翻开唯一 partner；真实 `resolvePetSkill` 只盖回临时翻开的卡，保留首卡选择。

## 黄色区域的实验边界

只有黄色 **LAB ONLY** 区域允许实验参数：

- **候选数量 2–4**：生产 `usePetSkill` 先产生并保留真实基线 effect；实验室适配层仅从基线候选集合确定性裁剪，仍包含真实 partner，并按棋盘顺序排列。当前背面卡不足（例如 L1 首翻后只有 3 张，却要求 4 个候选）时明确提示，不调用 `usePetSkill`、不耗能、不伪造集合。
- **效果时长 100–10000ms（默认 3000ms，预设 1200/3000/6000）**：生产领域纯函数本身不定义展示毫秒数；这个值只控制实验室何时调用真实 `resolvePetSkill`，不会写入生产 effect，也不改生产注册表时长（`resolveAfterMs` 仍为 1200）。

页面和导出同时保留 `productionBaselineEffect` 与 `labEffectiveEffect`，并有 `labAdaptation` 说明差异。实验参数不是生产配置，不能据此声称生产已支持可变候选数或时长。

## JSON 导出与审计标识

导出 schema 为 `memory-match.skill-lab.export.v1`，固定包含：

```json
{ "labOnly": true, "productionWriteback": false }
```

另含宠物、关卡、种子、真实首卡、方向筛选、LAB 参数、真实 `petMeta` / `game`、生产基线与实验效果、shared VM、真实函数调用轨迹和目录宠物 PNG 来源。导出只下载快照，**绝不自动写回小程序**。

## 验收

在 `apps/memory-match` 执行完整验收命令：

```bash
node design/skill-lab/build.mjs
node design/skill-lab/chrome-audit.mjs
node --test design/skill-lab/audio/audio.test.mjs
node --test design/skill-lab/motion-assets/putong/assets.test.mjs
node --test design/skill-lab/skill-lab.test.mjs
node --test design/skill-lab/skill-lab-motion.test.mjs
```

`chrome-audit.mjs` 启动真实 headless Chrome，通过 CDP 从 `file://` 完成点击与下载，覆盖：10 关 / 宠物 tabs（数量由当前 `PET_CATALOG` 决定）、companion 与首翻水果的内嵌 data URI `naturalWidth>0` 断言、确定性重开、各宠物技能差异、技能锁与耗能、重复施放拒绝、手动与 300ms 定时收尾、候选 4→2、L1 不可行提示、八方向几何、缺方向提示、JSON 下载、320×568 / 390×844 横向溢出、零 HTTP/HTTPS/其他外部请求、零图片文件请求（唯一 `file:` 请求是主文档本身）和零页面异常；并复核慢放/重播/性能边界新证据——**motionEvidence**（三宠本体 transform 前后差分、演出期 `will-change` 设置与撤回、跨相位节点身份 `===` 复核）、**keyed 局部 patch**（candidate/direction/reveal 只改真实 effect 触达的卡，非整块重建）、**srcProbe**（相同宠物 data URI 零重复写入、演出期零 src 赋值）、**慢放默认 3000ms 与 1200/3000/6000 三档预设**（定时真实 resolve，生产注册表 `resolveAfterMs=1200` 未改）、**重播真实调用链**（`selectCard/canUsePetSkill/usePetSkill` 逐项复核）、**putongStoryboard**（枝桠 manifest/素材/分镜顺序/叶印/候选可读/两张分镜截图）与**音频试听审计**（用户手势播放、循环回绕、音量独立持久、真实解码，不接游戏规则）。

产物：

- `chrome-audit.json`：Chrome 版本、逐项结果、八方向真实 effect、导出 JSON 与网络审计。
- `skill-lab-390x844.png`：真实 Chrome 在 390×844 视口截取的真实技能棋盘。
- `skill-lab-putong-branch-growth-390x844.png` / `skill-lab-putong-leaf-mark-390x844.png`：蒲瞳枝桠成荫与退去留叶印两张分镜截图（截图仅为相位/阶段证据，画面质量由人工复核）。
- `skill-lab.test.mjs`：node:test 复核真实函数调用链、离线资源、生产源码 SHA-256、实验边界、导出和审计（含上述 motionEvidence/keyed patch/srcProbe/慢放预设/重播/枝桠分镜/音频试听审计字段）。设计目录继续由现有 Vitest 配置隔离，不能删除或跳过本测试来代替项目 Vitest。
- `skill-lab-motion.test.mjs`：node:test 复核生成页三宠演出结构（注册表 token 单一事实源、无 petId 复制映射）、相位/时长链（min(260, 总时长/4) 与 300ms 准时 resolve）、清理链（两类 timer + 演出 DOM + phaseTrace）、减少动态静态回退（keyframes 仅 transform/opacity）、keyed reconcile、慢放默认/预设与真实重播、离线资产与真实生产源码哈希。

如本机 Chrome 不在默认安装路径，可用 `CHROME_PATH` 指定可执行文件。审计不启动替代 Web 服务。

## 后续生产实施流程

1. 在产品评审中选定导出的实验快照，明确哪些 `labOnly` 参数需要正式支持，不能把实验适配器直接复制成生产规则。
2. 另开生产实施任务，在 `miniprogram/utils/pet-skills.ts` / `game.ts` 等领域源中定义参数契约、默认值、不可行情形与兼容策略；页面展示时长应留在页面调度层。
3. 同步更新 shared view-models / WXML / WXSS，并新增生产 Vitest 与页面回归；保留现有真实基线回归，不允许用手写 effect 代替技能函数。
4. 执行 `npm run check` 和本实验室三条独立验收命令，重新生成 Chrome 审计；确认设计目录没有被 Vitest 二次收集。
5. 由负责人明确审阅并提交生产差异。实验室本身不会 `git add/commit/push`，也不会写回生产文件。
6. 最后在微信开发者工具、模拟器与真机人工验收技能锁、定时器清理、换宠/切关/重开和导出参数的实际生产行为。Chrome H5 通过不等于微信平台通过。

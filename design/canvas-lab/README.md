# 记忆翻牌 · Canvas Lab 三主题实验室（LAB ONLY）

本目录是设计侧浏览器实验室，不是微信小程序实现。**浏览器 OK 后才由用户决定是否迁移，未实装小程序**。
`productionWriteback:false`；不得把生成物复制进 `miniprogram`，也不得据此宣称微信开发者工具、真机或人工听感已通过。

## 一键验收与直接打开

```sh
cd apps/memory-match
npm run check
node design/canvas-lab/build.mjs
node design/canvas-lab/chrome-audit.mjs
node --test design/canvas-lab/*.test.mjs
```

- `build.mjs` 只编译/校验真实生产 runtime，不传 `--out`，不写生产文件。本批同时只读接入 `design/canvas-assets/pet-rig` 真实部件资产：manifest（36 部件逐条 sourceRect/localOrigin/pivot/zIndex）、三宠 atlas PNG（签名/IHDR/SHA-256/bytes 校验后内嵌 data URI）与 `motion.js` 纯函数时间轴（逐宠逐相位采样 smoke + reducedMotion 静态终态断言）。
- `chrome-audit.mjs` 先核验四域 manifest、36 个资产、23 个复用源与 90 个文件引用，再取得真实 runtime、25 张生产 PNG、13 条生产 MP3 与 PetRig 资产，重建单文件 `index.html`（内嵌 `id="canvas-lab-pet-rig"` JSON payload 与 `data-pet-rig-motion` classic script）。
- 审计只启动带临时 profile 的真实 Chrome，通过 CDP 打开 `file:///…/design/canvas-lab/index.html`；**不启动 HTTP 服务**，不使用 `--autoplay-policy` 覆盖。
- 验收后可直接双击 `index.html`。它是 classic script 单文件，无 ES Module、网络、`runtime.js`、`images.json` 或 `audio.json` 依赖。
- `page.html + app.mjs` 是源外壳；详情大预览需要生成版内嵌的原生成器 srcdoc。缺少 bundle 时会明确提示，不以占位图替代。
- 临时 Chrome profile 在 finally 清理；失败会留下 `status:"failed"` 的 `chrome-audit.json` 并非零退出，不得当作通过。
- 主动卸载 srcdoc 会产生预期的 Document `net::ERR_ABORTED` 导航取消，报告单列为 `lifecycleDocumentAborts`；图片、音频、脚本等真实资源失败仍必须恰为 0，不得借该分类掩盖。

## 三一级 Tab

默认进入 **① 关卡实装**。一级 Tab 为「关卡实装 / 演出细节 / 动态背景」，不再把四类资产细节塞进 PC 右侧栏。

| Tab | 内容与操作 |
| --- | --- |
| ① 关卡实装 | 真实关卡/自由演示、中央大 Canvas、宠物、关卡、技能、真实翻牌、胜负、营地、音频、录制双跑和诊断；另有共鸣0.5×组合演示。 |
| ② 演出细节 | 二级 Tab「宠物 PetRig / 卡片翻面 / 棋盘提示」；原始生成器大预览、播放暂停、0.25/0.5/1/2×、逐帧 +16ms、时间拖动、相位说明、资产 1/1.5/2× 和 reducedMotion。棋盘提示为舞台为主的三宠联动大预览：默认大舞台约 286×620 起、适应窗口切换、参数折叠置下（见下节）。 |
| ③ 动态背景 | 浮岛晨光、薄荷林地、星夜营地三幅大预览与三幅静态对照；分层/路径/环境动效说明、ambientMotion、安全区及 reducedMotion 对照。 |

一级和二级 Tab 均使用 `role=tablist/tab/tabpanel`、`aria-selected/aria-controls` 和 roving tabindex。Tab / Shift+Tab 按逻辑顺序访问控件，左右方向键切换，Home/End 到首尾；焦点有清晰 `:focus-visible`。弹层支持 Escape 关闭、焦点圈定与返回。技能相位、共鸣进度、场景状态和重要结果提供 `aria-live="polite"` 文本等价，Canvas 另有棋盘文字摘要。

## PetRig 真实部件演出（中央本体）

本批把真实 PetRig 资产接入浏览器 build/app/host 全链：携带宠物的主舞台中央本体不再画 `petImage` 整图，而是由 `app.mjs` 的 PetRig 驱动器按真实 `petId / skillPhase / 帧时间戳 / reducedMotion` 采样 `motion.js` 时间轴，烘焙图集打包偏移（translate = localOrigin − sourceRect + 姿势位移；pivot 平移进 atlas 像素空间）生成生产 `ScenePetRig` VM，交由真实编译 `pet-rig-renderer` 逐部件 9 参 `drawImage` 绘制；rig 缺省或 atlas 未预载时渲染器按生产契约回退整图。

- **相位与棋盘特效/音频同钟**：casting/active 相位窗口取自真实 `skillPresentation`（casting 260ms、active 940ms），rig 时间轴按窗口等比映射——蓄力恰在 active 开始时完成、关键姿势恰在 resolve 前到位；帧时间戳与翻面/技能特效共用同一 `frameNow()` 时钟，RAF 与规则共享 `timeScale`。
- **三宠关键姿势**：active 时逗号尾淡入侧身（pose-side 6 单元）、团翼仔淡入合环（pose-ring-wing 并缩小环心部件）、蒲瞳保持常规部件插值时间轴；蒲瞳旧 companion 分镜整图被部件本体接管（技能层棋盘候选扫描仍由生产 `renderPutongSkill` 以零 companion 区域保留）。
- **逐帧富化**：`BrowserStageHost` 新增 `enrichFrame` 钩子——RAF 每步推进时间戳后重采样部件 VM；`continuousExtra` 钩子声明 lab 侧连续帧需求（resolve 收尾在控制器同步回 idle 后补满 900ms，走满即渲染终态帧并停表）。
- **epoch 清理**：切宠、重开、后台、换模式都会使 epoch 失效，驱动器立即整组复位回 idle——旧姿势/旧 RAF 不跨局存活；resolve 收尾同样受 epoch 守卫。
- **资源去重**：atlas 以 data URI 为键经 `sceneImageSources` 入帧、`preloadImages` 去重，每宠恰一份、重渲染不重复加载；`reducedMotion` 忽略时间直接采样相位静态终态（侧身/合环关键姿势）并零连续 RAF。
- 演出细节 Tab 的 PetRig 大预览（原始生成器 srcdoc）保持不变；本批接入的是**关卡实装中央本体与棋盘的同步演出**，不是把 PetRig 塞回右侧小栏或只播独立 iframe。

## 施法聚焦与三宠卡片联动

本批新增生产 `ScenePetRig.destRect / spotlight / choreography` 纯 VM。浏览器驱动器只接收控制器当帧的真实 `effect / phase / timestamp`，同一 epoch 内在控制器清理 effect 后保留其只读快照到 PetRig resolve 结束，不推导答案、不创建伪效果。`scenePetRigDestRect` 以棋盘外扩 10px 为安全区，从 1.32× 目标倍率向下收敛；casting/active 适度放大，resolve 回落，idle/reducedMotion 与原 96px 布局一致。spotlight 只围绕宠物安全区，所有卡片视觉位移均不改 `cardRectAt / cardIdAtPoint`。

- **蒲瞳**：藤蔓从宠物向 `candidateIds` 的真实卡边缘按二次曲线生长，按 timestamp 逐张扫描、退去，右下角保留叶章；曲线终点在卡边缘，水果中心留空。
- **逗号尾**：逗号尾侧身踏步与宠物旁的尾罗盘同拍，罗盘蓄力并按真实 direction 定向；脚印沿 `rowDelta / columnDelta` 算出的网格路径逐个落下，目标卡轻倾/点头；宠物踏步与脚印都消费同一 active 时间轴。
- **团翼仔**：团翼仔合环后，两翼光圈先后照亮 `revealedIds` 两张卡，上缘弧线连接，双卡同步浮起呼吸；resolve 光圈收缩并落配对角章。
- **通用收尾**：真实 matched 同水果双卡轻靠拢并保留配对章；mismatch 在真实盖回窗口短促摇头，原 520ms front→back 翻面与明暗层负责柔和盖回。reducedMotion 无位移动画，但叶章/配对章、路径终态和 revealedIds 语义仍可见。
- **共鸣 0.5×**：RAF 与规则共用 timeScale；机读证据在控制器 effect 已清理、PetRig 仍为 resolve 时再次断言 timeScale=0.5 且 effect 快照保留。

## 棋盘提示三宠联动大预览（choreography-preview.mjs）

「演出细节 → 棋盘提示」不再是通用路径/粒子 iframe，而是同一大预览内三宠可切换的完整联动演出：画面同时包含宠物本体（真实 PetRig 部件）与棋盘（真实 SceneFrame + SkillRenderer 技能层）。`choreography-preview.mjs` 只管理三件事，不复制第二套效果：

- **显式 LAB fixture**：每宠一条真实 runtime 函数链产物（`createGameForLevel / endPreview / selectCard / usePetSkill`，锚点扫描取演出最丰富的真实 effect）——蒲瞳 `candidateIds`、逗号尾 `direction/footprintCount`、团翼仔 `revealedIds` 两张全部来自真实规则产物，不手抄、不推导答案；不读取也不修改当前对局与 GameState/技能规则。逗号尾 fixture 在预览侧另行接入真假足迹机制（见下节）。
- **LabClock**：lab 侧时间轴（casting 260ms → active 940ms → resolve 900ms → 循环），相位窗口取自真实 `skillPresentation` 与 motion.js；管理播放/暂停、0.25/0.5/1×（共享工具栏也提供 2×）、逐帧 +16ms、时间拖动与 reducedMotion 静态终态（退出恢复进入前时间轴）。
- **真实渲染链**：逐帧构建 SceneFrame 交真实编译 SkillRenderer/SceneFrame/PetRig 经专属 `BrowserStageHost` 绘制（渲染器与主舞台共用同一适配实例，含蒲瞳分镜零 companion 接管）；`cardRectAt/cardIdAtPoint` 命中几何不变。

三宠演出在同一面板切换：①蒲瞳候选（藤蔓逐张边缘扫描、叶章、PetRig 常规插值）；②逗号尾**真假足迹**（罗盘蓄力按真实 direction 定向；1 条真路径 + 2 条假路径共用同一 styleKey 逐格展开，揭示前外观完全一致，演完才揭示真路径；指针点中已落地脚印格可追踪/排除三态循环，逗号尾尾迹回应沿选中足迹前进，见下节）；③团翼仔精准（双翼先后照亮 `revealedIds` 两张、上缘弧线、双卡同步浮起、resolve 配对章、合环关键姿势）。舞台下方折叠栏提供效果参数、真假足迹与安全区文本（aria-live 文本等价）。

**舞台为主的布局（驳回整改后）**：画布（宠物+棋盘同帧）是面板主体，默认「大舞台」模式 CSS 高度 `clamp(620px, calc(100vh - 388px), 844px)`——1440×900 实测约 286×620（390:844 等比），绝不挤成 160px 窄条；三宠切换按钮、相位输出与「适应窗口」按钮在舞台上方工具栏常显同屏；效果参数与安全区收纳为舞台下方的 `<details>` 折叠栏（默认展开、可折叠），不再占据大宽右栏。工具栏「适应窗口」在 `data-stage=big/fit` 之间切换（`setStageMode`，写入面板 data-stage、按钮 aria-pressed/文案、`getState().stageMode` 并透出到 `app.details.stageMode`）；fit 模式舞台随窗口高度 `calc(100vh - 388px)` 收缩（下限 320px）。共享「资产缩放」按钮把画布 transform 放大 ×1.5/×2 逐格检查卡片路径。hints 域下 CSS 会收起导语副文案与共享相位行、预览区随内容自然增高（`:has(#detail-preview[data-domain="hints"])`）。窄屏（≤1099px）舞台下限降为 560px。

生命周期纪律与主外壳一致：离开 hints 域 / 离开演出细节 Tab / 页面隐藏即 suspend（取消 LabClock RAF 并停宿主），返回对表恢复；切宠立即作废旧 epoch 并重建帧；预览不创建任何 Audio 实例。三宠切换按钮为 `role=group` + `aria-pressed` + roving tabindex，左右方向键/Home/End 可切换。

## 真假足迹交互演出与真实选择（direction-lab VM）

本批把 `direction-lab.mjs` 的真假足迹纯机制接入逗号尾大预览与关卡 Lab 原型（LAB ONLY，不改生产 `pet-skills`/`GameState`；生产替换由用户另行决定）。完整演出链：**罗盘蓄力 → 真假路径逐格展开 → 玩家追踪/排除 → 正常翻第二张卡 → 真实配对/失配，逗号尾沿选中足迹回应**。

- **机制与外观**：`usePetSkill` 产出真实 `direction` effect 后建立会话（L1~L3 共 2 条、L4~L10 共 3 条足迹；真路径必达真实同伴，假路径终点为真实背面卡）；所有路径共用同一 `styleKey` 与同一套脚印/罗盘画法（样式镜像生产 `direction-renderer`），揭示前 `truePathStableId=null`、帧内 effect 净化（锚点哨兵 + 零位移），生产渲染链据此跳过单一路径脚印与目标倾斜——**真假外观一致，演完后 Lab 才揭示真路径**（高亮真路径、压暗假路径）。
- **不强制、不锁表、不惩罚**：动画内选择完全可选（不追踪也能演完并揭示）；技能展示期翻牌仍由生产 `tapCard` 守卫拒绝（不放松也不加锁）；真实倒计时**不暂停**；选错只是普通失配（`resourceImpact` 恒 `0/0`，无额外能量/步数惩罚）。
- **交互**：performing 期指针点中已落地脚印格 → 该足迹「无→追踪→排除→无」三态循环（同足迹互斥由 session 保证；点不中回落常规命中）；逗号尾尾迹回应沿选中足迹前进。揭示后点击回落翻牌——**翻真路径终点=选对（普通配对），翻假路径终点=选错（普通失配真实盖回）**。
- **入口与覆盖**：关卡 Lab 原型（`app.mjs`，`#direction-lab-banner` 横幅全程可观察：蓄力进度/展开百分比/追踪排除/揭示/二翻结果/无额外惩罚）与逗号尾大预览（`choreography-preview.mjs`，共享覆盖层 painter + `#hint-chore-direction` 参数行）。
- **支持 0.5×、拖帧、reducedMotion、清理与确定性**：演出时间轴与 RAF/规则共享 `timeScale`（0.5× 时演出同减速）；预览支持逐帧 +16ms 与时间拖动（回拨确定性重建）；`reducedMotion` 构造即静态终态并立即揭示（中途切入不回滚）；切宠/重开/换关/后台/销毁都会清理会话；同 seed 双跑 VM/揭示逐位一致（页面内与 Node 双口径）。
- **真实 Chrome 验收**：`chrome-audit.mjs` 新增 `auditDirectionLabChoice`——真实关卡 L6 逗号尾：蓄力截图 → active 期真实指针追踪/排除 → 演完揭示 → 真实选择真路径（普通配对成功）→ 另局重开再演（不追踪）真实选择假路径（普通失配真实盖回）；全程断言倒计时不暂停、`resourceImpact 0/0`、**无生产存档污染**（技能/演出/追踪/二翻期间 localStorage 生产键零写入）与页面内双跑确定性，合成 `canvas-lab-direction-prototype-1440x900.png`。

## 状态保留与隐藏清理

- 离开关卡 Tab：`GameController.hide()` 作废旧定时器、暂停音频，主 `BrowserStageHost` 取消 RAF；返回时按原有关卡、选卡、能量、暂停状态与绝对截止时刻对表恢复，不重开对局。
- 离开演出细节：先保存每个域的时间、播放、速度和缩放；pet-rig/cards 域调用原 preview 的暂停与生命周期 `suspend()` 后卸载 srcdoc（旧 iframe 的 pending RAF 必须为 0）；hints 域对联动预览 `suspend()`（取消 LabClock RAF 并停宿主，预览本体不卸载），返回后重新恢复该域状态。
- 离开动态背景：三幅动态 Host 与三幅静态 Host 全部停表；返回后恢复场景、ambientMotion、安全区和 reducedMotion。
- Chrome target 真正切后台也走同一清理链。审计分别读取主窗口和旧 iframe 的 RAF 计数，不只检查 DOM `hidden`。

## 原生成器演出细节

`asset-preview.mjs` 继续只读消费 `design/canvas-assets/manifest.json`；`chrome-audit.mjs` 逐文件核验 SHA-256/bytes 后，把原始 `preview.html + preview.js + preview-data.js + motion` 内联为同源 srcdoc。缺域、缺文件、SHA/bytes 不符或 preview 引用不全时抛出 `ASSET_INTEGRATION_BLOCKED`，不会用占位图继续。

本批不再同时挂载四套 iframe。演出页一次只挂载当前二级 Tab：

1. **PetRig**：真实三宠 atlas、36 个独立部件、idle/casting/active/resolve、pivot/bounds 和相位说明；atlas 保持可见，可随整页放大查看。
2. **卡片翻面**：15 水果、candidate/precise/matched/mismatch、520ms 中点换面与 `|cos|` 横缩。
3. **棋盘提示**：三宠联动大预览（`choreography-preview.mjs`，见上节）。原通用路径/粒子生成器 bundle 仍逐字校验并内嵌（资产完整性闸门不变），但 hints 域不再挂载其 srcdoc——大预览由真实编译渲染链与显式 LAB fixture 承接。

生成层只加生命周期适配：包装 RAF 时钟用于倍速/计数，把原生控件与 PetRig 公开 API 映射成统一播放、暂停、时间、逐帧、reducedMotion 和 suspend；进入 reducedMotion 前保存时间与播放状态，退出对照后恢复，不停留在静态终态 2400ms。原生成器脚本与绘制算法仍逐字保留，不重画替代素材。动态背景的旧浮岛资产生成器入口由第三一级 Tab 承接，主场景则使用生产 `SceneFrame`。

## 三场景不是换 label

`frameForState` 同时传入 `scene`、`ambientMotion`、`reducedMotion` 和与 RAF 同钟的 timestamp。合法 ID 严格为：

- `floating-island`：晨空多段渐变、贝塞尔云带、远/中/近三层浮岛、曲线岩底与草穹顶；云带、光尘、漂浮叶共享同一时间戳。
- `mint-forest`：薄荷天空与林地渐变、双树林曲线林冠、雾带/光尘/萤火和地面光斑；林冠、雾光与粒子共享环境时钟。
- `starry-camp`：深紫多段夜空、42 星点、远山与地平线、帐篷/篝火多层地标、火星和营地光晕；火焰、火星与星光同源呼吸。

旧 `mint-grove/starlit-camp` 会被生产归一化为 `null`，本批已全部改正。`ambientMotion=false` 时三场景为静态主题；`true` 且非 reducedMotion 时三幅动态 Host 各有且仅有一个环境 RAF。`reducedMotion=true` 在生产 `SceneFrame` 最先硬短路，保留用户的 ambient 开关但运动量与 RAF 都为 0，主图应与对应静态对照逐像素一致。

安全区叠加显示棋盘/文字区域，可独立开关。审计比较三场景 Canvas 像素签名，确认不是同图换标题。

## reducedMotion 与帧时钟

- **默认自由演示**；「慢放翻牌演示」与共鸣组合演示都保留独立入口，真实关卡由用户手动选择。
- 系统 `prefers-reduced-motion`、页面减少动态按钮、原生成器与三场景使用同一状态；不会静默覆盖系统偏好。只有用户显式点击慢放/共鸣演示按钮时才为该次演示开启动画，横幅明确从「动画已关闭（减少动态）」切到「动画已开启 · 520ms」。
- `app.mjs` 的 `frameForState` 使用 `frameNow()`，注入帧时钟优先，浏览器回落 `performance.now()`；生成层不再做帧时间戳字符串补丁。
- RAF 与规则时钟共享 `timeScale`。因此 0.5× 不只是倒计时变慢：首翻 SceneFrame 仍为 520ms，但真实墙钟约 1040ms；隐藏 Tab 冻结时钟锚点，返回不会把后台时长一次性灌入动画。

## 共鸣0.5×组合演示

「播放共鸣慢放 ×0.5」只发真实意图，不预置 `frame/skillEffect`：

1. 用户显式点击后开启动画、设置 0.5×；若局面不干净则真实 `retry`，预览结束后选择一张背面卡 `tapCard`。
2. 首翻后先保留并展示真实共鸣能量，待 0.5× 首翻完成再调用 `usePetSkill`；技能仍须满足首翻、能量和锁盘规则。
3. `usePetSkill` 真实耗能并建立 effect，依次展示 **casting → active → resolve**。控制器在 resolve 时先清理真实 effect 并发出一次可观察通知，再回落 idle；页面保留三相位历史和 `aria-live` 文本。
4. 换宠、换模式、换关、重开或启动另一种慢放会作废旧演示；切换 Tab 则冻结并在返回时对表，不让旧回调落入新局。

真实 Chrome 审计额外记录首翻逐帧轨迹：前半背面、后半正面、卡宽塌缩；墙钟时长须为 800–1800ms（目标约 1040ms），SceneFrame 时间差须为 380–650ms（目标约 520ms），同时核对技能前能量 1、施放后 0、effect 类型与完整相位。

## 既有真实回归

- L1 预览锁盘、真实指针对配对、胜利、营地兑换携带、下一关、选关/锁关、重试；三宠逐一完成真实首翻、技能 casting/active/resolve 和 effect 收尾。
- 普通首翻 back→front 的翻面中间帧（25% 旧面/75% 新面）、卡宽塌缩、卡区像素换面；失配盖回 front→back；~54% 真实中间帧冻结复核；reducedMotion 零中间帧。
- moves 失败由真实指针 6 次失配触发；time 失败由 CDP 虚拟时钟推进 31 秒触发。
- L1 真实指针序列整理为 `memory-match.canvas-lab.replay.v1`，`ReplayRunner` 以同 seed 和全新时钟/存档双跑，胜利、最终指纹、检查点和卡牌顺序完全一致。
- 320×568、390×844 与 DPR 1/2/3 backing store，以及三域/三场景系统 reducedMotion，均在真实 Chrome 逐项检查。

### 13 条生产音频

首次真实手势前保持零 `Audio` 实例。之后由真实游戏链触发 BGM、界面、翻牌、配对、失配、胜利、兑换和三宠 cast/active；探针只登记，不替换播放行为。每条须有 play、时间前进或结束、`readyState>=2`、零策略性拒绝/错误，并经 `AudioContext.decodeAudioData` 核对清单时长。切后台 pause 打断在途 play 的 AbortError 单计 `playInterrupted`，不冒充策略失败。

结果只证明加载、播放、推进、解码与零外联的技术有效性，**不冒充人工听感验收**。

### 性能硬阈值

| 项目 | 通过阈值 |
| --- | --- |
| 真实渲染帧样本 | ≥30 |
| 帧耗时 P95 | ≤16.7ms |
| 最大帧耗时 | ≤50ms |
| 连续演出 | 主 Host 1 RAF；三场景环境共 3 RAF；隐藏后 0 |
| 生产音频 | 13/13 播放与解码，零播放拒绝/错误 |
| 外部网络 / 资源失败 / 页面异常 / Canvas 图片失败 | 全部恰为 0 |

性能数字是当前真实 Chrome/CDP 环境的实验室证据，不是微信真机性能承诺。

## 四张真实 Chrome 截图与机读报告

本批只重写以下四张证据图；目录中旧七张 PNG 是历史产物，不再由本批审计重写，也不冒充当前三 Tab 画面。

| 文件 | 生成方式与画面 |
| --- | --- |
| `canvas-lab-pet-rig-polish-1440x900.png` | 逗号尾/团翼仔本体聚焦；每宠 casting、active、resolve 各取早/中/晚三张真实 `Page.captureScreenshot`，另附 reducedMotion 静态语义帧，Chrome Canvas 三列合成，宽 1440（高度按真实舞台比例）。 |
| `canvas-lab-card-choreography-1440x900.png` | 蒲瞳/逗号尾/团翼仔三宠同样九时刻 + reduced 帧，宽 1440（高度按真实舞台比例）；藤蔓扫描、真实路径脚印、双卡浮起与 resolve 落章可逐格比较。 |
| `canvas-lab-hint-choreography-1440x900.png` | 棋盘提示三宠联动大预览：**首部两行为整面板 viewport 表头**（① 默认滚动位置——大舞台 + 三宠切换工具栏 + 相位 + 适应窗口；② 同一面板滚至底部——大舞台收尾 + 折叠参数栏 + 脚注；主窗口无须开页即可核对舞台为主布局）；随后为 LabClock 暂停 + 精确 `setTime` 的确定性九时刻（casting/active/resolve × 早/中/晚）+ reduced 静态帧，截取真实 `#hint-chore-canvas` 画布（宠物本体 + 棋盘同帧，默认约 286×620），三宠 × 四相位三列合成，宽 1440。逗号尾行为真假足迹九时刻（三条同款路径、揭示前零泄露）。 |
| `canvas-lab-direction-prototype-1440x900.png` | 真假足迹关卡原型五时刻整面板合成：①罗盘蓄力（三条路径待展开、横幅=performing/计时不暂停）；②路径逐格展开 + 真实指针点中脚印格=追踪（逗号尾尾迹回应）；③演完揭示（真路径高亮、其余压暗）；④真实选择真路径→普通配对成功（无额外惩罚）；⑤另局真实选择假路径→普通失配真实盖回。真实 `Page.captureScreenshot` viewport 纵向合成，宽 1440。 |

审计统一在 1440×900 真实 viewport 中以 0.25× 延长同一技能链，仅用于留出九时刻截图窗口；0.5× 共鸣在独立真实演示链验证。每宠九张正常时刻的 PNG SHA 必须全部不同，且相位内只使用同一 epoch 的真实 effect；destRect 不进入棋盘安全区，卡片中心命中不变，reduced 采样为相位终态且零 RAF。棋盘提示联动图的九时刻改用 LabClock 暂停 + 精确 `setTime`（确定性取证，不与 RAF 竞争），同样断言九 SHA 差异、同 epoch、安全区、命中与 reduced 静态。历史三 Tab/场景/共鸣 active PNG 不在本卡 touches 内，不再重写。

测试独立复核 PNG 签名、尺寸、字节数、SHA-256 与报告一致，四图不得同字节复用。`chrome-audit.json`（schema `memory-match.canvas-lab.chrome-audit.v1`）记录全部 check、`choreography.pets[].moments` 九时刻（phase/progress/destRect/SHA/部件签名）、`hintChoreography.pets[].moments`（联动预览九时刻 + 真假足迹落地证据）、`hintChoreography.layout`（大舞台布局契约：stageMin 280×600、默认画布实测尺寸、fit 实测尺寸、切换组/相位同屏、参数折叠置下、fitToggle、zoomRouted）、`hintChoreography.composite.header`（整面板表头两行）、`directionLabChoice`（真假足迹原型：真/假路径双跑 outcome 与 `resourceImpact 0/0`、计时不暂停、不强制选择、演完揭示、真路径终点=同伴、生产存档零写入、页面内双跑确定性、五时刻合成图）、fixture 真实性、共享控制路由/键盘/Tab 生命周期、安全区与命中、reduced 静态语义、epoch、三 Tab 状态恢复、三场景像素签名、共鸣 resolve 0.5×、完整关卡、13 音频、性能、零外联和四图 SHA。

## 看图与迁移门禁

自动审计通过后仍须主窗口实际打开四张截图和 `index.html` 看图，逐格比较 casting/active/resolve 早/中/晚：宠物是否明显放大且不压棋盘、两宠本体动作是否有差异、蒲瞳藤蔓是否从宠物长到卡边缘、逗号尾脚印是否沿真实方向逐个出现、团翼仔双卡是否同拍浮起并在 resolve 落章。棋盘提示联动图先看首部两行整面板表头：①默认滚动位置——大舞台约 286×620 起、三宠切换/相位/适应窗口与舞台同屏；②滚至底部——参数栏折叠置下、无大宽右栏；再逐格确认：同一画布内宠物本体与棋盘同帧、三宠切换后 fixture/演出随之换新、逗号尾三条真假足迹样式一致且揭示前不可分辨、reduced 帧保留叶章/配对章/真假足迹静态语义。真假足迹原型图逐行核对：①蓄力期罗盘弧充能、横幅显示计时不暂停；②展开期三条同款路径脚印逐格落下、追踪标记与逗号尾尾迹回应在选中足迹上；③揭示行只有一条路径高亮、其余压暗；④真路径行第二张卡翻开配对、横幅明示 0/0；⑤假路径行两面盖回。另检查 reduced 静态语义帧、三场景多层渐变/曲线/地标、共鸣 0.5× 和切 Tab 清理。单测或截图存在不等于视觉验收通过。

## 生产迁移与共享构建链（2026-11-23）

- 上文是浏览器 Lab 的历史验收门禁，不再表示「尚未实装小程序」。生产首页已按原生外壳 + Canvas 舞台渐进接入，仍保留 game-hud、选关、game-actions、胜负弹层、营地、13 音频及可玩的原生回退；`canvas-runtime/pages/canvas-lab` 仍是位于正常页面分包中的隔离参考页，不被生产首页 import。
- 真假足迹的生产/Lab 唯一算法源是 `miniprogram/utils/footprints.js`。`build.mjs` 将该 JS 与 TypeScript 入口一起以 `--allowJs` 编译为 CommonJS（当前 20 个 runtime 模块），生产源 SHA 同时保留 TS 源的 `.ts` 键与该共享算法的 `.js` 键。
- `chrome-audit.mjs` 不再使用窄正则处理 ESM。Lab `.mjs` 在独立临时 input 目录映射为 `.js`，由项目同一份 `tsc` CLI 编译到独立 output 目录，再按原 `.mjs` 模块名加载；命名重导出/default/namespace 均由真实编译器处理，临时目录在成功或失败后都清理。
- PetRig atlas 位于 `canvas-runtime` 资源分包，`project.config.json` 的 `packOptions.include` 显式保留 `miniprogram/canvas-runtime/assets/pet-rig`，避免 `ignoreUploadUnusedFiles` 将仅由字符串引用的 PNG 剔除。
- 生产自动验收与微信人工验收是两条独立门槛。开发者工具对空 pages 资源分包的接受度、Android/iOS 真机 PetRig/三场景/真假足迹/前后台/音频与包体，仍须按 `docs/WECHAT_ACCEPTANCE.md` 的 PC1–PC10 实际回填；Chrome/Node 不代替微信，未获用户明确指令不上传或发布。



# 小程序架构说明（MINIPROGRAM_ARCHITECTURE）

本文面向零记忆子 Agent，描述 `apps/memory-match/miniprogram` 的真实分层结构与数据流。所有文件名、导出、常量与当前源码一致；引用路径均相对 `miniprogram/`。与实现冲突时以源码为准并上报修正。

## 1. 三条铁律（先背这三句）

1. **组件不读存储、不开 timer**：7 个原生 Component 只消费页面传入的 plain VM properties，用户意图一律经 `triggerEvent`（带 `detail`）抛回页面；不 `getStorageSync`/`setStorageSync`、不 `setInterval`/`setTimeout`、不直接改 GameState、不做余额/拥有/前置关裁决（状态全部来自 VM）。
2. **Page 不散写 petId**：`pages/index/index.ts` 只做 casting→active→resolve 调度、epoch/timer 与事件守卫；宠物差异经 `SKILL_PRESENTATION_REGISTRY` 取 token，**不在页面/组件 WXML 写散落的 petId 条件分支**。
3. **H5 不复制映射**：`design/implementation-preview/`、`design/skill-lab/` 等 H5 适配层复用同一份编译产物与 shared VM/注册表，**不复制第二套宠物主题映射或时长表**；实验参数只在 LAB ONLY 区域生效，不写回生产。

## 2. 领域层（`utils/`，纯函数）

| 文件 | 职责 | 关键导出 |
| --- | --- | --- |
| `utils/game.ts` | 洗牌、按关卡建局、不可变状态更新、翻牌/失配结算、提示、积分与星级 | `createGameForLevel` `endPreview` `selectCard` `resolveMismatch` `useHint` `resolvePetSkill` `tickCountdown` `calculateFinalScore` `calculateStars`；`GameState`（status: ready/preview/playing/won/lost）`PetSkillEffect`（candidates/direction/reveal 三态）`resonanceEnergy` |
| `utils/challenge.ts` | 10 关配置、解锁进度、每关最高分与总积分防刷分、旧三档只读映射 | `LEVEL_CONFIGS`（rows×columns===pairCount×2，columns≤5）、`CHALLENGE_PROGRESS_KEY` `CHALLENGE_LEVEL_BEST_SCORES_KEY`、`completeLevel` `applyLevelResult` `totalBestScore`、`legacyBestKeyChain` |
| `utils/pets.ts` | petMeta:v1 解析/原子兑换/携带/碎片奖励幂等 | `PET_CATALOG`（pu-tong 40+L1 / dou-hao-wei 110+L3 / tuan-yi-zai 240+L6）、`PET_META_STORAGE_KEY='memory-match:petMeta:v1'`、`createPetMeta` `applyLevelReward` `redeemPet` `equipPet` |
| `utils/pet-skills.ts` | 三宠技能注册表 + 共用硬守卫 | `PET_SKILL_REGISTRY`；`canUsePetSkill`（未拥有/非单选/已有 effect/能量不足等一律拒绝且不耗能）`usePetSkill`（effect 构造失败同样拒绝）`resolvePetSkill`（统一收尾） |
| `utils/mobile-layout.ts` | 视口/陪伴区/桌框 chrome/三弹层纯布局计算 | `computeGameLayout`（卡片 44~132px、热区≥44px、降档与收紧） |
| `utils/audio.ts` | 语义 cue 唯一注册表 + 音频设置纯函数（不触碰 wx） | `BASIC_AUDIO_CUES`（6）`PET_AUDIO_CUES`（cast/active）`BASIC_AUDIO_CUE_ASSET_IDS` `PET_AUDIO_ASSET_IDS` `resolveAudioCue` `parseAudioSettings` `serializeAudioSettings` `AUDIO_SETTINGS_STORAGE_KEY` |
| `utils/wechat-audio.ts` | **生产代码唯一允许触碰 wx InnerAudioContext 的位置**：BGM 单实例循环 + SFX 实例池（并发上限、同 cue 去重窗、世代释放） | `WechatAudio`：`unlockFromUserGesture` `playCue` `startMusic` `stopMusic` `pause` `resume` `stop` `destroy`（幂等） |
| `assets/audio/manifest.ts` | 生产音频运行清单：**精确 13 条**（1 BGM + 6 基础 SFX + 6 宠物 SFX），逐条 `src`（包内绝对路径）/分组/循环标记 | `AUDIO_ASSETS` `AUDIO_ASSET_IDS` `BACKGROUND_MUSIC_ASSET_ID`（`bgm-floating-morning`） |
| `utils/pet-atlas.ts`（+生成 `pet-atlas.js`） | 图鉴数据（唯一生成型 CommonJS 例外，见 CONTRIBUTING §8） | 目录与图鉴条目 |

领域层不知道 CSS、动画名称与视觉毫秒；技能语义 effect 只描述「发生了什么」。洗牌可由「种子 + 关卡 + 首卡」复现（实验室确定性实验依赖此性质）。

## 3. 表现契约层（`components/shared/`）

- `skill-presentation.ts`：**演出唯一注册表** `SKILL_PRESENTATION_REGISTRY`（`Record<PetId, SkillPresentationDefinition>`）——petId → `petMotion`（leaf-gaze / trail-leap / wing-pulse）+ `boardTheme`（leaf-scan / footprint-compass / wing-link）+ `castingDurationMs`（260）+ `resolveAfterMs`（1200）+ `staticFallback`（`*-static` 减少动态回退 token）。`getSkillPresentation(petId, phase)` 返回冻结的 `SkillPresentationVM`（phase ∈ idle/casting/active/resolve：casting 只放宠物动作、active 才开放棋盘主题、resolve/idle 撤回）。**新宠物只在此登记，页面/组件/H5 都不新增 petId 分支**。
- `view-models.ts`：纯函数生成全部组件 VM（`buildHudViewModel` `buildActionsViewModel` `buildCompanionGuide` `buildMemoryBoard` `buildLevelSelectViewModel` `buildPetCollectionViewModel`、营地 `buildPetCollectionCampProperties` / `buildCampRewardViewModel`，以及 `PET_SKILL_PRESENTATIONS` 技能名表）。
- `game-contract.ts`：锁定 7 组件的事件名与 plain VM 形状。
- `layout-rpx.ts`：`pxToRpx` / `buildLayoutRpx` 统一换算布局；组件不另写尺寸公式。
- `theme.wxss`（已退役迁出）：旧组件壳样式随生产清零 WXSS 退役——真机调试曾拒绝 `/app.wxss`，现 `miniprogram/` 内 WXML/WXSS 恒为 0（`tests/module-paths.test.ts` 门禁锁定）；token 参考迁至 `design/ui-prototype/theme.wxss`，生产字体唯一入口是 `game/canvas-paint.ts` 的 `CANVAS_FONT_FAMILY`（本地系统无衬线栈，无网络字体，三级字重 400/600/700）。

## 4. 页面编排层（`pages/index/`）——唯一状态所有者

`index.ts` 持有：GameState、progress、layout/layoutRpx、viewportDegraded、storage 读写、四类定时器、epoch 与独立 layoutEpoch、settledWinEpoch；新增 `CanvasSession` 引用与独立 attach 世代，后者只管理 Canvas 节点/资源回调，绝不替代游戏 epoch。要点：

- **epoch/timer 世代纪律**：模块级 `previewTimer`（setInterval）、`clockTimer`（setInterval）、`mismatchTimer`（setTimeout）+ 技能相位 timer 共四类；重开/切关/下一关/兑换换宠/onUnload 都 `epoch += 1` 并清理四类定时器，**旧回调先核对 `runEpoch !== epoch` 再执行**，不污染新局。resize 用独立 `layoutEpoch`，不触碰游戏 epoch。每个 epoch 至多结算一次胜局（`settledWinEpoch`），营地往返只读取结果、绝不重复发奖/解锁。
- **双阶段计时**：preview 结束 `endPreview` 盖牌、同一瞬间 `startClock` 建立截止时刻；每次翻牌/提示前 `tickClock` 先用时间戳结算倒计时（不依赖 interval 触发次数）。
- **技能相位调度**：施放经 `canUsePetSkill`/`usePetSkill`（页面不复制三宠规则），随后按 `getSkillPresentation` 的 token 推进 casting→active→resolve，到 `resolveAfterMs` 调真实 `resolvePetSkill`；页面不决定具体动作名称。
- **音频调度**：所有真实用户入口（翻牌、提示、选关、图鉴、音频设置）先同步 `unlockAudioFromGesture()`；语义 cue 唯一出口 `playAudioCue(cue, petId, runEpoch)` 先核对 `runEpoch !== epoch || pageHidden`，旧回调与后台不得发声；`pet.cast` 挂 casting 相位、`pet.active` 在 `castingDurationMs` 定时器内触发；每局建局 `resetAudioForEpoch()`（先 `stop()` 再按解锁态与设置恢复浮岛晨息）。
- **事件守卫**：组件 detail 事件适配到 `onLevelTap/onCardTap/onHintTap/onReset/onRetry/onNextLevel/onChooseLevel/onMeet/onRedeem/onCarry` 等守卫方法；伪造 `camp`/`next` 事件不能绕过胜局与营地守卫。Canvas 的 `onCardTap(id)` 也只构造同一 detail 并回到原 `onCardTap`，适配器不得直接调用 `selectCard`、改步数/能量或结算胜负。
- **渐进 Canvas**：WXML 保留 7 个原生组件，并在中间区域加入一个原生 `<canvas type="2d">` 与原生足迹按钮；`companion-guide`/`memory-board` 在首帧成功前和任何失败后均保持可玩。Canvas 只占陪伴区到主操作区之前的矩形，HUD/actions 永不被 native 画布覆盖；`canvasStageGeometry` 同时裁剪元素与平移 SceneFrame 的陪伴/桌框/棋盘坐标。触摸优先使用原生 x/y，只有 client/page 坐标时按 safeAreaTop、内容偏移和 Canvas top 换算局部命中。胜负、选关、营地、音频弹层打开时 Canvas `display:none`，不遮原生弹层。足迹三态在演出期使用 Canvas 外的原主操作区，右侧重开保留。
- （历史说明，随旧壳退役）WXSS 曾只做天空背景、页面壳与 Canvas 层级样式；现生产 `miniprogram/` 已零 WXML/WXSS（真机拒绝 `/app.wxss` 后彻底清除，见 §3 门禁），视觉全部由 Canvas 绘制承载，不再有 `app.json`/`index.json` 页面注册。

## 5. 组件表现层（7 个原生 Component）

| 组件 | 消费 | 抛出事件 |
| --- | --- | --- |
| `game-hud` | 浮岛入口/时间主焦点/轻量状态 | `openselect` |
| `game-actions` | 金色主 CTA（技能或「结识拾忆灵」）+ 紧凑重开 | `hint` `reset` `meet` |
| `companion-guide` | 宠物 PNG/空位气泡/方向章眉题；技能期只消费 `petMotion` | `meet`（仅无宠物） |
| `memory-board` | 五态卡片 + 技能态/罗盘脚印/配对进度；技能期只消费 `boardTheme`/effect | `cardtap`（`detail={id}`） |
| `level-select-dialog` | 10 关/总星光/锁关 | `close` `select`（`detail={level}`） |
| `result-dialog` | 胜负结算 | `retry` `next` `chooselevel` `camp` |
| `pet-collection-dialog` | 图鉴三模式 atlas/readonly/camp | `close` `redeem` `carry`（`detail={petId}`）`next` |

组件动画只用 CSS transform/opacity keyframes（WXSS 负责视觉）；技能装饰层绝对定位、`pointer-events:none`，不占 Grid 几何。`prefers-reduced-motion: reduce` 时落 `*-static` 回退 token，最终静态提示与文字保留。`companion-guide` 与 `memory-board` 同时是 Canvas 的原生回退实现，不注销、不复制到 Lab；其余 5 个组件及营地/音频设置始终保留原生结构。

## 6. 存档键（本地 Storage，无后端）

| key | 内容 |
| --- | --- |
| `memory-match:challenge:progress:v1` | 解锁进度（unlockedLevel 1~10） |
| `memory-match:challenge:levelBestScores:v1` | 每关历史最高分（总积分 = 求和，防刷分） |
| `memory-match:challenge:levelBestRecords:v1` | 每关最佳步数/用时 |
| `memory-match:petMeta:v1` | 六字段：版本/碎片余额/已拥有/当前携带/首通领取记录/奖励最佳基准 |
| `memory-match:audio:v1` | 音频设置：`{version:1, music:{enabled,volume}, sfx:{enabled,volume}}`（默认 0.45 / 0.8），仅由 `WechatAudio` 读写 |
| `memory-match:best:v1`、`memory-match:best:v2:<difficulty>` | 旧三档只读映射（不删除、不 `removeStorageSync`） |

坏 JSON/非法字段全部安全降级回新档或逐项清洗，绝不抛错；序列化前再走一次完整解析。写纪律：内存先更新、单条完整记录落盘，不写第二条部分数据。改存档结构必须新 key + version + 迁移并存，禁止原地改写旧 key 语义。

## 7. 音频分层、设置与生命周期（浮岛晨息）

音频四层分工，层间只经语义 cue 与设置对象通信：

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 资产清单 | `assets/audio/manifest.ts` | **精确 13 条**生产资产（1 循环 BGM + 6 基础 SFX + 6 宠物 SFX）逐条 `src`/分组/循环标记；字节级 SHA-256 由 `tests/runtime-audio-assets.test.ts` 锁定 |
| 语义层 | `utils/audio.ts` | 唯一 cue 注册表：`BASIC_AUDIO_CUES`（ui.tap/card.flip/card.match/card.mismatch/level.win/pet.redeem）+ `PET_AUDIO_CUES`（pet.cast/pet.active，须显式携带 petId）；设置解析/序列化（坏 JSON/版本不符回默认）；纯函数零 wx |
| 适配层 | `utils/wechat-audio.ts` | **生产代码唯一允许触碰 wx InnerAudioContext 的位置**：BGM 单实例循环、SFX 实例池（并发上限 3、同 cue 去重窗 90ms、世代释放），设置持久化 `memory-match:audio:v1`，`destroy()` 幂等释放全部实例与监听 |
| 页面编排 | `pages/index/index.ts` | 首次手势解锁、语义 cue 出口（epoch/前后台双守卫）、每局音频重置、前后台生命周期 |

- **首次手势解锁**：`unlockFromUserGesture()` 之前适配器不创建任何实例、不补播旧 SFX；后台（pageHidden）手势不发声。`startMusic()` 只登记意图，未解锁仍拒绝创建/播放；`resume()` 不代替手势。
- **生命周期**：`onHide → pause()`（暂停 BGM 与活跃 SFX，不申请后台播放）；`onShow → startMusic() + resume()`（前台回归对表后按设置恢复）；`onUnload → destroy()`（释放全部实例与监听）；每次建局 `resetAudioForEpoch()` 先停旧声再按设置恢复。
- **组件零音频**：`game-hud` 的音频设置层只经 `openaudio/closeaudio/audiochange` detail 事件回传意图（单频道单字段），音乐/音效开关与音量是设置意图，组件不读存储、不创建实例；`memory-board/companion-guide` 等组件对音频无感知。
- **BGM 边界**：仅 `bgm-floating-morning`（浮岛晨息）一条循环 BGM；另外两首候选 `bgm-forest-memory`/`bgm-starlit-echo` 零投放、生产代码零出现。不新增玩法/宠物/后台/账号/支付。
- **素材来源边界**：13 条 MP3 均为 `design/skill-lab/audio/generate.py` 原创程序合成候选，**非专业响度母带、非最终配乐、未人工听感验收**（详见 `miniprogram/assets/audio/ORIGINALITY.md`）；微信侧听感须人工复核，不宣称已通过。
- **减少动态与静音独立**：`prefers-reduced-motion: reduce` 时演出落 `*-static` 静态回退 token（动画关闭、结构与文字保留），与音频设置层的音乐/音效开关互不影响——关动效不等于静音，静音不影响静态回退呈现。
- 断言入口：`tests/production-integration.test.ts`（跨切片：13 资产→cue→Page 事件/相位覆盖、入口唯一、生命周期守卫）、`tests/audio.test.ts`（cue 映射/设置解析/适配器行为）、`tests/runtime-audio-assets.test.ts`（13 条精确集合与 SHA-256）。

## 8. 棋盘与布局

- `computeGameLayout` 按视口、安全区、行列数、卡数与场景计算；页面测量视口后调 `pxToRpx`，共享 `buildLayoutRpx` 产出 `layoutRpx`，组件只消费结果，不另写尺寸公式。
- 固定列卡片网格用 **CSS Grid**（`grid-template-columns` 显式绑定，2~5 列），禁止回退 flex-wrap 卡片布局。
- 卡片宽高 44~132px；主按钮与弹层关闭热区 ≥44px；`companion`/`table` 在同一入口分配，`table.paddingTop/paddingBottom` 计入桌题/内衬/安全区/配对进度 chrome。
- `fillAvailableHeight` 时高屏 spare 进网格容器与桌框（`align-content:center` 只居中固定轨道，不拉伸卡片）；空间不足先降档收紧，极端矮屏隐藏次要陪伴区，卡片与操作不跌破 44px，不隐瞒真实 `overflowY`；页面/弹层不用 `scroll-view` 或 `overflow:hidden` 伪装适配。
- 目标视口：320×568、360×640、390×844、430×932；覆盖 preview/playing/won/lost/hint/mismatch 六类状态与 320×568 + 44/34px 安全区密集降级。

## 9. 营地（关间共鸣营地）与图鉴三模式

- `pet-collection-dialog` 一个组件复用三种模式：**atlas**（普通图鉴）、**readonly**（局中只读：隐藏兑换/携带入口并明示「通关后开放」）、**camp**（关间营地：奖励摘要 + 三宠操作 + 继续下一关 CTA，VM 来自 `buildPetCollectionCampProperties`/`buildCampRewardViewModel`）。
- 营地不是第三套图鉴：复用列表/详情/确认/成功结构与结识文案；详情返回是操作区底部整行次级操作（营地「返回营地」在「继续下一关」主 CTA 上方；图鉴/只读为「返回列表」）。
- 营地兑换/携带**不重开胜利局**：只原子提交一份新的 `petMeta`（单 key 写入），新 `activePetId` 在**下一局建局时才生效**；「继续下一关」与结算「下一关」共用同一 `restartGame()` 建局入口（epoch 换代、清四类定时器、重新洗牌、能量重置 1 点）。
- 每个回合核心规则：首通碎片 `40 + 10 × (level − 1)` 只发一次；严格最佳额外 +10 且基准随发奖抬高（幂等）。

## 10. 实验室与生产适配关系（LAB ONLY）

### 10.1 生产首页 Canvas 接线与共享规则源

- 首页只 import 同目录 `canvas-session.ts`，**不 import `canvas-runtime/pages/canvas-lab`、实验控制器或实验夹具**；`app.json.pages[0]` 保持 `pages/index/index`。隔离实验室位于正常页面分包，首页仍不依赖其实例或夹具。统一会话只把真实 `GameState + petMeta + skillPhase + epoch + GameLayout` 转为 `SceneFrame`，并回传卡片/公开足迹意图。
- 规则单一事实源：翻牌/配对/倒计时/积分由 `utils/game.ts`，技能门槛与效果由 `utils/pet-skills.ts`，10 关/解锁由 `utils/challenge.ts`，奖励/携带由 `utils/pets.ts`，真假足迹由 `utils/footprints.js`（类型声明 `utils/footprints.d.ts`）与真实 `DirectionPetSkillEffect` 共同生成，`design/canvas-lab/direction-lab.mjs` 只重导出同一实现。生产首页和 Canvas Lab 不各自维护第二套算法；CanvasSession 私有会话保存揭示状态，公开 `SceneFrame`/原生按钮不携带 `footprintTruth`、endpoint 或真假样式。
- `components/canvas-stage/production-frame-driver.ts` 只生成 PetRig/翻面/卡片联动 VM；`StageHost` 独占图片、Canvas backing store 与 RAF；`CanvasSession` 独占表现会话与足迹追踪状态；Page 仍是唯一业务状态所有者。L1–L3 使用 `floating-island`，L4–L6 使用 `mint-forest`，L7–L10 使用 `starry-camp`，场景选择不影响规则。
- atlas 只从 `canvas-runtime` 正常页面分包加载：`utils/pet-rig-assets.ts` 提供三份原始 PNG 的路径/字节/SHA 与按需清单，隔离实验室迁入 `canvas-runtime/pages/canvas-lab`，主包只保留生产首页。首页 `prepareCanvasAtlas` 在真机必须以 `wx.loadSubpackage({root:'canvas-runtime'})` 成功为前提；只有开发者工具自动化宿主明确缺失全部分包 API 时才允许本地图片预加载验证，Android/iOS/未知宿主仍直接回退，绝不伪装分包成功。PNG 不复制回主包、不降分辨率、不换色、不上 CDN。
- `project.config.json` 已启用 `ignoreUploadUnusedFiles:true`，atlas 目录经 `packOptions.include[{type:'folder',value:'miniprogram/canvas-runtime/assets/pet-rig'}]` 显式保留（当前开发者工具实测要求 `value`，不是 `path`）。真机仍须核对预览包实际包含三份 atlas；未通过前停止上传/发布。
- `onHide/onShow/onUnload` 分别调用会话隐藏/恢复/销毁，resize 经原 `refreshLayout → syncCanvasFrame` 同步尺寸/DPR；restart、技能两类 timer、settledWinEpoch、preview/clock 绝对截止及 13 音频手势纪律均沿用本文件原链。节点/分包/图片/首帧失败只切回原生组件，绝不改游戏状态或用 Lab 夹具顶替生产存档。

### 10.2 离线实验室证据边界

- `design/skill-lab/`（宠物技能实验室）与 `design/implementation-preview/`（30 场景离线预览）都用项目内 tsc 把生产入口及依赖编译成临时 CommonJS/ES2020 runtime，**构建时实际执行**真实函数链（`createGameForLevel → endPreview → selectCard → canUsePetSkill → usePetSkill → resolvePetSkill` + 全部 shared VM builder），把产物内联进单页 HTML；不是手写第二套 VM。
- 实验室宠物 tabs/名称/数量由真实 `PET_CATALOG`/`PET_IMAGE_MAP`/`PET_SKILL_PRESENTATIONS` 目录驱动——**新增宠物只需扩展目录/资产/技能/注册表，实验室骨架无需修改**。
- 图片/音频在构建时按 manifest 读取并整体内嵌为 data URI（当前 3 宠 + 15 水果 = 18 张 PNG；15 条 MP3），运行时零文件路径依赖、零外部请求（CSP `connect-src 'none'`）；**内嵌是构建时快照，资产变更后须重跑 build.mjs**。
- 实验参数（候选数 2–4、效果时长 100–10000ms）只在黄色 LAB ONLY 区域生效，导出 JSON 固定 `"labOnly": true, "productionWriteback": false`；**不得把实验适配器复制成生产规则**——正式支持某参数须另开生产任务，在领域源定义契约，页面展示时长留在页面调度层。
- LAB 的 casting/active 相位语义：`casting = min(注册表 castingDurationMs, floor(效果总时长 / 4))`，resolve 定时器始终按总时长触发真实 `resolvePetSkill`；相位只是渲染调度，不改真实 effect。
- **边界**：真实 Chrome 只证明 H5 面（交互/DOM/截图/零外联），不冒充微信模拟器或真机；Page 生命周期（onShow 补结算、定时器世代清理）由 `tests/page-challenge.test.ts` 运行时链兜底；视觉复核须实际看图，本运行模型无图像能力时声明并交给 Verifier/主窗口。

## 11. 测试地图（`tests/`，Vitest 全量）

`game` `challenge` `mobile-layout` `pets` `pet-skills` `skill-presentation` `pet-atlas` `pet-assets` `runtime-assets` `runtime-audio-assets` `audio` `module-paths` `page-challenge`（Page/wx/fake-timers 运行时链与组件 detail 闭环）`page-canvas`（首页渐进切换、Stage 生命周期、原生回退与三环境人工待办静态闸）`page-layout`（数值边界 + 组件源/页面组装契约）`component-contract`（字体族/三级字重分层锚点）`hud-actions-components` `companion-board-components` `dialog-components` `pet-collection-component` `page-collection` `production-integration`（跨切片集成：演出 token→本地 PNG、13 资产→cue→Page 事件/相位、未选 BGM 与 design/ 运行引用边界、音频入口唯一与生命周期）。`design/**` 由 `vitest.config.ts` 排除，走各自 `node --test`（见 CONTRIBUTING §2/§7）。

相关流程文档：[DEVELOPMENT_WORKFLOW.md](./DEVELOPMENT_WORKFLOW.md)（七步与角色职责）、[ASSET_PIPELINE.md](./ASSET_PIPELINE.md)（素材与音频）、[PET_IP_DESIGN_CHECKLIST.md](./PET_IP_DESIGN_CHECKLIST.md)（新宠扩展步骤）、[LEVEL_DESIGN_CHECKLIST.md](./LEVEL_DESIGN_CHECKLIST.md)（新关模板）。



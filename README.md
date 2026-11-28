# 拾忆浮岛（微信小游戏）

一个适合入门的纯前端小游戏：10 关进阶的限时记忆挑战——先记住全牌预览，盖牌后在限时、限步内配对所有水果图案，赢取积分并逐关解锁。

## 开发说明（给后续开发 Agent / 新会话）

- 入口：[CONTRIBUTING.md](./CONTRIBUTING.md) —— 项目定位与冻结范围、环境命令、目录地图、分层依赖、开发七步、看板纪律、pet-atlas 生成与禁止事项。
- 架构：[docs/MINIPROGRAM_ARCHITECTURE.md](./docs/MINIPROGRAM_ARCHITECTURE.md) —— 领域/shared VM/Page epoch 与 timer/原生组件事件/存档键/棋盘布局/营地/实验室与生产适配关系。
- 素材：[docs/ASSET_PIPELINE.md](./docs/ASSET_PIPELINE.md) —— 原创矢量/PNG/MP3 管线、manifest、实验室快照与生产门禁；已选音频方向：BGM 为 [bgm-floating-morning](./design/skill-lab/audio/manifest.json)（浮岛晨息）+ 其余 12 条 SFX，共 13 条已实装进 `miniprogram/assets/audio/`（不选另外两首 BGM；原创程序合成候选、非专业母带、未人工听感验收）。
- 流程：[docs/DEVELOPMENT_WORKFLOW.md](./docs/DEVELOPMENT_WORKFLOW.md)、[docs/LEVEL_DESIGN_CHECKLIST.md](./docs/LEVEL_DESIGN_CHECKLIST.md)、[docs/PET_IP_DESIGN_CHECKLIST.md](./docs/PET_IP_DESIGN_CHECKLIST.md)、[docs/CONTENT_REVIEW_TEMPLATE.md](./docs/CONTENT_REVIEW_TEMPLATE.md)。
- 验收与体积：[docs/WECHAT_ACCEPTANCE.md](./docs/WECHAT_ACCEPTANCE.md) —— 微信开发者工具/真机人工验收记录表（本文末「手动验收清单」与「声音与生命周期」清单的逐项执行记录：可勾选步骤 + 预期 + 实际结果 + Issue 台账；Chrome/H5/单测通过不代替人工，全部条目默认待勾）。体积门禁（`tests/package-budget.test.ts` 递归统计 `miniprogram/` 真实文件字节）2026-11-21 基线：主包 1,617,143 B（1.542 MiB / 预算 2 MiB，余量 468.8 KiB）、audio 483,322 B（预算 600 KiB）、motion 37,262 B（预算 100 KiB）；后续超限应压缩或移除资产/迁移分包，不放宽预算。

## 功能总览

- 10 关进阶：L1 2×2 起步，到 L9/L10 6×5（15 对、30 张卡）；每次打开小程序默认从 L1 开始，存档只恢复解锁进度与历史成绩，不恢复半局。
- 每关开局先进入「全牌预览」：所有卡片正面朝上，倒计时可见；预览期间不计时、不计步，也不能使用提示。盖牌瞬间才建立关卡截止时刻并开始正式挑战。
- 翻牌配对；不匹配时等待 700ms 后自动翻回，期间不能翻开第三张。
- 限时 + 限步双约束：剩余时间或剩余步数归零且未通关即失败，失败面板会写明具体原因（超时 / 步数用完）。
- 连击计分：第 N 次连续配对得 `100 + 25 × (N − 1)` 分，失配清零；页面实时展示当前连击与积分。
- 宠物收集循环：新档没有宠物；通关获得**记忆碎片**，胜后进入**共鸣营地**（关间营地）兑换宠物并自动携带，再继续下一关；局内携带宠物消耗**共鸣能量**使用技能（每局 1 点、每局一次），形成更好成绩继续解锁。
- 三宠独立技能：蒲瞳「候选区域」圈出包含正确 partner 的 2～4 张背面卡但不直接翻答案；逗号尾「方向脚印」给出八方向罗盘、距离脚印与宠物朝向，不翻其他卡；团翼仔「精准照亮」临时翻开首卡的唯一 partner。首翻恰好一张后才可用，每局消耗 1 点共鸣且限一次，效果约 1.2 秒后收尾；不加步数、不动连击、不扣星光，展示期间整盘禁止翻牌。无宠物时主操作显示「结识拾忆灵」，不提供免费技能。
- 通关奖励：胜利时额外获得 `剩余秒数 × 5 + 剩余步数 × 20` 的结算加分，并解锁下一关。
- 音频（浮岛晨息）：首次用户手势解锁后才发声；循环 BGM 仅「浮岛晨息」一条；音效按语义触发——轻点、翻牌、配对、失配、胜利、兑换与三宠施放 cast/active 双相位。音乐/音效独立开关与独立音量本地保存（`memory-match:audio:v1`）；切后台暂停、回前台按设置恢复、退出销毁全部实例；音效并发上限防快速翻牌叠音；「减少动态」静态回退与静音互不影响。
- 胜利面板：1～3 星评价、含通关奖励的总星光，以及积分 / 用时 / 步数 / 最高连击四条战绩；提供「下一关 / 重试（L10 为重玩）/ 去营地 / 选关」出口，胜局额外提供「去营地」进入关间共鸣营地结识与配置宠物。
- 失败面板：按超时或步数耗尽显示标题、本局实时积分与四条战绩，提供「重试 / 选关」；失败不写任何存档、不解锁。
- 本地存档：10 关总积分（防刷分）、每关最高分、每关最佳步数/用时、解锁进度，以及宠物元数据（记忆碎片余额、已拥有/携带宠物、首通领取记录与奖励最佳基准，`petMeta:v1`）。
- 无后端、无网络请求、无登录、无广告、无隐私接口；不涉及充值、抽奖或真实货币。

## 10 关参数表

| 关 | 盘面（行×列） | 卡片数 | 对数 | 限时（秒） | 限步（步） | 预览（秒） |
| --- | --- | --- | --- | --- | --- | --- |
| L1 | 2×2 | 4 | 2 | 30 | 6 | 2 |
| L2 | 2×3 | 6 | 3 | 40 | 8 | 3 |
| L3 | 2×4 | 8 | 4 | 50 | 10 | 3 |
| L4 | 3×4 | 12 | 6 | 70 | 15 | 4 |
| L5 | 4×4 | 16 | 8 | 90 | 20 | 5 |
| L6 | 4×5 | 20 | 10 | 110 | 25 | 6 |
| L7 | 5×4 | 20 | 10 | 100 | 22 | 5 |
| L8 | 6×4 | 24 | 12 | 130 | 30 | 6 |
| L9 | 6×5 | 30 | 15 | 160 | 38 | 8 |
| L10 | 6×5 | 30 | 15 | 145 | 34 | 7 |

## 信息架构与动态单屏布局

首页以深绿浮岛游戏桌为视觉中心，不再展示常驻 10 关网格、6 张统计卡或大段规则：

- 顶部当前浮岛按钮打开唯一选关弹层；大号等宽剩余时间是主焦点，步数 / 星光 / 连击为轻量文字。
- 当前携带宠物以本地 PNG 和一句气泡文案陪伴；逗号尾另有眉题首行方向章，无宠物时为空宠物位 + 结识引导。preview 盖牌秒数也进入气泡，skill-effect / mismatch / won / lost 共用同一区域，不推挤棋盘。
- 棋盘包含深绿外框、浅绿内衬、双生纹卡背、暖白水果卡面与配对进度；金色主 CTA（宠物提示或结识拾忆灵）和紧凑「重开」位于底部。
- 选关弹层以 2 列 × 5 行完整展示 10 关，同时显示已解锁进度、总星光、各关最高分和最佳步数/用时；锁关有 🔒 与虚线样式，右上角有明确关闭热区及 dialog/aria 名称。
- 宠物图鉴弹层单列展示碎片余额与三只宠物（可结识/已拥有/已携带/碎片或前置关不足），无宠物时的主 CTA 与空位入口都指向它；同一弹层复用为三种模式——普通图鉴（atlas）、**局中只读**（readonly，隐藏兑换/携带入口并明示「通关后开放」）与**关间营地**（camp，奖励摘要 + 三宠操作 + 继续下一关 CTA）。
- 胜负面层复用同一主题。「选关」仍调用 `onChooseLevel`，只打开选关，不提前重开；合法选关后才统一进入新关预览；胜局「去营地」只打开营地，营地内的兑换/携带/继续下一关由营地链承接。

### 真实数值驱动的几何

`miniprogram/utils/mobile-layout.ts` 的 `computeGameLayout` 根据视口、安全区、行列数、卡数与场景计算布局；页面测量视口并实际调用 `pxToRpx`，共享 `buildLayoutRpx` 生成 `layoutRpx`，组件只消费计算结果：

- 卡宽、卡高、横纵间距、圆角与图案字号不使用固定卡高或百分比卡宽；卡片宽高保持 44～132px，主按钮与弹层关闭热区不小于 44px。
- `companion` 区域与 `table` 整体区域都在同一入口分配；`table.paddingTop/paddingBottom` 明确计入桌题、内衬、中央安全区和配对进度的垂直 chrome，网格仍使用 `board` 的独立几何。
- 页面传入 `fillAvailableHeight: true` 时，高屏 spare 分配给网格容器与桌框；CSS Grid `align-content:center` 只居中固定卡片轨道，不拉伸卡片。`primaryAction` 随桌框落到底部、`totalUsedHeight=availableHeight`，页面 `contentOffsetRpx` 为 0，不再靠整页 translate 制造上下留白；小屏无 spare 时保持原几何。
- 空间不足先降档并收紧间距；极端矮屏/大安全区下隐藏次要陪伴区、去掉纵向装饰间距，卡片与操作仍不跌破 44px，且不隐瞒真实 `overflowY`。
- 选关项宽度同时扣除面板 padding 与双侧 4px border，保证 320px 视口也稳定两项一行；结算几何覆盖标题、副标题、三星、总星光、四条战绩与操作。
- 页面、选关弹层和胜负面层均不使用 `scroll-view`、`overflow-y:auto` 或 `overflow:hidden` 伪装适配；数值测试直接执行真实计算。

目标移动视口为 **320×568、360×640、390×844、430×932**，覆盖 10 关及 preview/playing/won/lost/hint/mismatch 六类状态；另覆盖 320×568 + 44/34px 安全区的密集降级。

## 组件架构与事件边界

`pages/index/index.json` 注册 7 个原生 Component，页面 WXML 只负责组装，不再保留旧 HUD、卡片循环或双弹层的第二份 DOM：

| 组件目录（`miniprogram/components/`） | 职责 | 向页面抛出的事件 |
| --- | --- | --- |
| `game-hud/` | 浮岛入口、时间主焦点、轻量状态 | `openselect` |
| `game-actions/` | 金色主 CTA（当前宠物独立技能；无宠物 = 结识拾忆灵）与紧凑重开 | `hint`、`reset`、`meet` |
| `companion-guide/` | 当前宠物 PNG / 空宠物位 + 一句状态引导，逗号尾方向章位于眉题首行 | `meet`（仅无宠物时） |
| `memory-board/` | 桌框、基础五态 + 候选/方向/精准技能态、罗盘脚印与配对进度 | `cardtap`，`detail={id}` |
| `level-select-dialog/` | 10 关、总星光、最佳成绩与锁关 | `close`、`select`，后者 `detail={level}` |
| `result-dialog/` | 胜负结算与操作 | `retry`、`next`、`chooselevel`、`camp`（胜后去营地，无负载） |
| `pet-collection-dialog/` | 宠物图鉴（三模式：atlas 图鉴 / readonly 局中只读 / camp 关间营地）：碎片余额 + 三只宠物行（可结识/已拥有/已携带/碎片或前置关不足），营地另有奖励摘要与继续下一关 CTA；详情返回为操作区底部整行次级操作（薄荷浅底+细描边+弱阴影+左箭头，aria「返回宠物列表」）——营地「返回营地」叠在「继续下一关」主 CTA 上方，图鉴/只读为「返回列表」 | `close`、`redeem`、`carry`（后两者 `detail={petId}`）、`next`（营地继续下一关，与结算 next 同名同语义） |

共享 `game-contract.ts` 锁定事件和 plain VM，`view-models.ts` 纯函数生成全部组件 VM（含 `buildPetCollectionViewModel`），`layout-rpx.ts` 统一换算布局。组件不读存储、不开定时器、不直接改 GameState、不做余额/拥有/前置关裁决（状态全部来自 VM）；页面把组件 detail 事件适配到现有 `openLevelSelect/onLevelTap/onCardTap/onHintTap/onReset/onRetry/onNextLevel/onChooseLevel/onMeet/onRedeem/onCarry/onClosePetCollection` 守卫。

**页面仍是唯一状态所有者**：GameState、progress、layout/layoutRpx、viewportDegraded、storage、preview/clock/mismatch/skill-effect timers、epoch 与独立 layoutEpoch 均留在 `pages/index/index.ts`。盖牌后才计时、onShow 补结算、点击前对表、胜负存档、锁关 toast、重开清旧回调等行为不因组件化改变。

完全离线的实现预览位于 `design/implementation-preview/index.html`。构建脚本实际调用共享 VM、三宠技能状态机与 pet-atlas，内联组件 WXSS 和 `miniprogram/assets` 本地 PNG；petMeta 夹具全部经真实领域函数构造（新档、逐关首通、三宠兑换与携带），技能 effect 只经 `selectCard + canUsePetSkill/usePetSkill` 生成。30 个场景覆盖既有页面、三宠技能（含逗号尾八方向与 320 密集档）、图鉴 locked/确认/成功/已携带与营地五场景（L1 短成绩结果、营地三宠列表、营地详情「返回营地+继续下一关」双操作、蒲瞳结识成功、携带蒲瞳的 L2）；真实 Chrome CDP 按精确视口导出 30 张验收图、回写 30 份 DOM 审计，并以 `Input.dispatchMouseEvent` 真实点击驱动「结果 CTA→营地→详情→确认→成功→携带→下一关」交互链（逐步断言 40 碎片只发一次、营地操作不重建胜利局、L2 进度保留）。它们**不是微信模拟器，也不证明 WXML/WXSS 在开发者工具或真机中完全一致**；Page 生命周期（onShow 补结算、定时器世代清理等）由 `tests/page-challenge.test.ts` 运行时链测试兜底。

## 统一字体规则（字体族 + 三级字重）

全站字体只有一个来源：`shared/theme.wxss` 的 `--mm-font-family`（与 `design/ui-prototype/design-tokens.json` 的 `typography.fontFamily` 逐字一致）——本地系统无衬线栈 `-apple-system / BlinkMacSystemFont / Segoe UI / PingFang SC / Microsoft YaHei / sans-serif`，中文、英文与数字同源，**不引入任何网络字体**（全部 wxss 无 `@font-face` / 字体 `url()`）：

- `app.wxss` 不再单独维护缺少中文回退的旧 Segoe 栈，改为 `@import './components/shared/theme.wxss'` 并消费 `var(--mm-font-family)`。
- 共享继承规则兜底：`page/.mm-theme` 根及 `page text`、`page button`、`.mm-theme text`、`.mm-theme button` 全部消费 `var(--mm-font-family)`，阻断小程序原生 `button`/`text` 默认字体栈；任何组件 wxss 不写字面 `font-family` 栈（唯一合法写法是 `var(--mm-font-family)`，由 `component-contract` 测试逐条声明锁定）。
- 三级字重契约：正文 400/500（如选关主信息 500）、标签 600（眉题、按钮标签、右上声音设置按钮）、标题与关键数字 700（浮岛名、倒计时、步数/星光/连击数值、总星光、结算战绩）。旧散落的 800 字重已全部收敛降档；字号、颜色与信息层级仍由字号/颜色 token 承载，不把所有文字变成同一大小。
- 时间主焦点保留 `tabular-nums` 等宽数字与大号 700 字重，不为数字另换字体族。
- 断言入口：`tests/component-contract.test.ts`「统一字体族与三级字重」describe（app.wxss 消费变量、继承选择器、与 token 逐字一致、无网络字体、字重 ∈ {400,500,600,700}、分层锚点），`hud-actions-components` / `companion-board-components` / `dialog-components` 各自按组件再锁一遍。

## 宠物收集与记忆碎片兑换（三层资源）

核心循环：闯关获得记忆碎片 → 在宠物图鉴兑换宠物 → 开局前携带宠物 → 局内消耗共鸣能量使用宠物技能 → 更好成绩继续解锁。三层资源各司其职：

| 资源 | 定位 | 规则 |
| --- | --- | --- |
| 星光 | 本局成绩与各关最佳、总成就 | 不直接消费；总积分防刷分规则不变 |
| 记忆碎片 | 跨局持久化的宠物兑换资源 | 本地存储；仅首通与严格刷新最佳发放 |
| 共鸣能量 | 单局技能资源 | 每局固定 1 点、每局一次，不跨局累积；重开即重置 |

- **新档无宠物**：`activePetId=null`，不能使用宠物技能；界面显示空宠物位（虚线圆位 + ◇，不渲染默认蒲瞳）与「结识拾忆灵」入口，主 CTA 不显示「−1 共鸣」消耗。
- **首通奖励**：每个关卡首次通关奖励 `40 + 10 × (level − 1)` 记忆碎片（L1=40、L2=50……L10=130），每关只能领取一次。
- **严格最佳奖励**：非首通关卡，本局积分**同时严格大于**历史最高与奖励最佳基准时，额外 +10 碎片；同分或低分不发。奖励基准随发奖同步抬高，因此重开、onShow 补结算、重复结算都不会重复发奖（幂等）。
- **兑换价格与前置关**：蒲瞳 40 碎片 + 通关 L1；逗号尾 110 碎片 + 通关 L3；团翼仔 240 碎片 + 通关 L6。价格曲线与首通奖励对应：L1 首通即可兑蒲瞳；L1～L3 累计 150，扣蒲瞳 40 余 110；L1～L6 累计 390，扣前两宠 150 余 240。严格刷新最佳所得是额外结余，不是集齐三宠的必要条件。
- **原子兑换与自动携带**：兑换由 `redeemPet` 一次性裁决——余额、前置关、目录可用性、重复兑换任一不满足都原样返回；成功时扣碎片、获得宠物、设为携带宠物发生在同一次返回中，不会出现「扣了碎片却没有宠物」。营地兑换/切换携带**不重开胜利局**：只原子提交一份新的 `petMeta`（保留胜局、营地与结识成功反馈），新携带的 `activePetId` 在**下一局建局时才生效**；「营地继续下一关」与结算「下一关」共用同一 `restartGame()` 建局入口——epoch 换代、清理 preview/clock/mismatch/skill-effect 四类定时器、重新洗牌、共鸣能量重置为新局的 1 点。
- **三宠均可结识且形象真实**：蒲瞳、逗号尾、团翼仔都为 `redeemable`，图鉴按余额与各自前置关显示 locked/可结识/已拥有/已携带；三只在首页、操作区与图鉴统一使用 `miniprogram/assets/pets/{pu-tong,dou-hao-wei,tuan-yi-zai}.png`，不再使用占位美术或通用提示回退。
- **`petMeta:v1` 存档**：单 key `memory-match:petMeta:v1`，六字段（版本、碎片余额、已拥有、当前携带、首通领取记录、奖励最佳基准）。坏 JSON / 非对象 / 显式其他版本整体回新档；缺字段逐字段回默认值；未知宠物、不可兑换拥有记录、非法关卡/成绩/碎片逐项丢弃；`activePetId` 未拥有或目录不可兑换时归 null。序列化前再走一次完整解析，落盘即为干净档。
- 兑换/携带切换、领奖共用同一条「内存先更新、单条完整记录落盘」的写入纪律；写失败不回滚本会话，但绝不写第二条部分宠物数据。

## 关间营地（胜后结识与配置）与局中只读

- **胜后营地操作路径**：胜利结算面板「去营地」→ 共鸣营地（`pet-collection-dialog` 的 camp 模式）→ 本局奖励摘要（首通/刷新最佳 +N 碎片，页面经 `applyLevelReward` 结算一次后传入，营地 VM 只展示不结算）→ 三宠列表 → 详情 →「结识」→「确认兑换」→ 结识成功（自动携带）→「继续旅程」返回营地列表（蒲瞳显示已携带；已拥有未携带的宠物显示「携带」入口——切换携带与兑换共用同一营地链）→「继续下一关」建新局（与结算「下一关」同语义、同入口）。
- **局中只读操作路径**：对局进行中打开图鉴为 readonly 模式——可查看三宠价格/前置关/状态，但不渲染兑换与携带入口，状态行明示「通关后可结识 / 通关后可携带」，页脚提示「对局进行中 · 结识与携带通关后开放」；兑换/换宠绝不打断翻牌，操作明确引导到通关后。
- **下一局生效与能量复位**：营地兑换或切换携带只原子提交一份新的 `petMeta`（单 key 写入），新的 `activePetId` 在**下一局建局时才生效**，不直接热切换当前局；「继续下一关」/「下一关」统一经 `restartGame()`——epoch 换代、清理 preview/clock/mismatch/skill-effect 四类定时器与旧回调、重新洗牌、共鸣能量重置为新局 1 点。营地打开/关闭/往返不重新结算、不重复发奖、不重玩胜利局（每个 epoch 至多结算一次；伪造 `camp`/`next` 事件不能绕过胜局与营地守卫）。
- **营地不是第三套图鉴**：复用 `pet-collection-dialog` 的列表/详情/确认/成功结构与结识文案；营地标题「共鸣营地」、眉题「MEMORY CAMP」、奖励摘要与「继续下一关」CTA 来自 shared camp VM（`buildPetCollectionCampProperties` / `buildCampRewardViewModel`），几何只组合既有 petCollection 字段。
- **离线交互验收**：`design/implementation-preview` 的 `camp-result-l1` 场景内联 6 个营地交互帧，真实 Chrome CDP 以 `Input.dispatchMouseEvent` 点击驱动完整链并逐步 DOM/资源审计（详见「本地检查」一节）。

## 音频分层与设置（浮岛晨息）

四层分工，组件对音频零感知：

| 层 | 位置 | 职责 |
| --- | --- | --- |
| 资产清单 | `miniprogram/assets/audio/manifest.ts` | 精确 13 条（1 循环 BGM + 6 基础 SFX + 6 宠物 SFX）唯一运行映射；逐条字节 SHA-256 与源清单溯源由 `tests/runtime-audio-assets.test.ts` 锁定 |
| 语义层 | `utils/audio.ts` | 唯一语义 cue 注册表（`ui.tap` / `card.flip` / `card.match` / `card.mismatch` / `level.win` / `pet.redeem` + 宠物 `pet.cast` / `pet.active`）；音频设置解析/序列化；纯函数零 wx |
| 适配层 | `utils/wechat-audio.ts` | 生产代码唯一允许触碰 `wx.createInnerAudioContext` 的位置：BGM 单实例循环、SFX 实例池（并发上限、同 cue 去重、世代释放）、设置持久化、`destroy()` 幂等 |
| 页面编排 | `pages/index/index.ts` | 每个真实用户入口先 `unlockAudioFromGesture()`；语义 cue 出口带 epoch 与前后台双守卫；`pet.cast` 挂 casting 相位、`pet.active` 在注册表 `castingDurationMs` 定时器内触发；每局建局先停旧声再按设置恢复 BGM |

- **首次手势解锁**：手势前不创建任何音频实例、不补播旧音效；`startMusic()` 只登记意图，未解锁仍拒绝播放；`resume()` 不代替手势。
- **生命周期**：`onHide` 暂停（不申请后台播放）、`onShow` 前台对表后按设置恢复、`onUnload` 销毁全部实例与监听；重开/换宠/换关/下一关统一走建局音频重置，旧局回调经 epoch 守卫不得发声。
- **设置存档**：单 key `memory-match:audio:v1`（`{version:1, music:{enabled,volume}, sfx:{enabled,volume}}`，默认 0.45 / 0.8）；坏 JSON/版本不符安全回默认；仅由适配层读写，页面与组件不触碰该 key。
- **设置入口**：HUD 右上「声音设置」按钮（主文案「声音设置」+ 副文案「浮岛晨息 · 音效」，金色 ♫ 音符徽记，薄荷描边轻量按钮边界，热区 ≥44px）打开「声音设置」弹层（`game-hud` 固定层，不参与棋盘几何）：音乐/音效各自独立开关 + 独立音量滑杆，音量即时生效并本地保存；弹层明示「背景音乐仅使用『浮岛晨息』」。
- **素材来源与边界**：13 条 MP3 均为 `design/skill-lab/audio/generate.py` 原创程序合成候选（标准库振荡器/噪声，无第三方素材），manifest 与 SHA-256 可追溯；**非专业响度母带、非最终配乐、未人工听感验收**（见 `miniprogram/assets/audio/ORIGINALITY.md`）。浏览器/Chrome 可解码 ≠ 微信通过 ≠ 听感通过；微信侧听感属人工复核清单（见下方），本仓库不宣称人工听感、微信开发者工具或真机已通过。
- **减少动态与静音独立**：系统/工具开启「减弱动效」（prefers-reduced-motion）时三宠演出落静态回退 token（动画关闭、候选/方向/精准与全部文字保留）；与音乐/音效开关互不影响——减动效不静音、静音不减动效。
- **共同边界**：BGM 仅浮岛晨息；不新增玩法、宠物、后台、账号或支付。

## 解锁、失败、重试与下一关

- 解锁：新档只解锁 L1；通关第 N 关后仅解锁第 N+1 关，不跳关；重玩低关不会回退已解锁的高关；L10 通关后不再解锁新关。
- locked 关卡在选关弹层显示 🔒 和虚线半透明样式，点击弹 toast「请先通关前一关」，且不会改变当前局面，弹层保持打开。
- 失败：剩余时间归零（原因「超时」）或步数耗尽（原因「步数已用完」）即失败；盘面锁定，面板显示失败原因与本局实时积分；失败分支不写积分、不解锁、不更新任何最佳成绩。
- 重试：失败面板「重试本关」、任意时刻「重开本关」按钮，都会重新洗牌并回到全牌预览。
- 下一关：胜利面板「下一关」仅在非 L10 且已解锁时出现；L10 胜利显示「重玩本关」。重开、重试、切关、下一关全部走统一的 `restartGame()` 入口：换代（epoch）、清空四类定时器、重新洗牌、进入预览。

## 预览后计时（双阶段）

- 开局 `createGameForLevel` 把所有卡片翻开并进入 `preview` 状态；预览剩余秒数由「截止时间戳 − 当前时间」向上取整计算，不依赖 interval 触发次数。
- 预览结束（`endPreview`）把未匹配卡全部盖回，随即以同一瞬间的时间戳建立关卡截止时刻（`startClock`）——盖牌后才计时、计步。
- 每次翻牌/提示点击前都会先用时间戳结算一次倒计时（`tickClock`），避免 interval 延迟让 0 秒后的操作通关。
- 重开、切关、下一关、卸载都会换代（epoch += 1）并清理 preview/clock/mismatch/skill-effect 四类定时器；旧回调先核对世代再执行，不会污染新局。

## 积分与总积分防刷分

- 配对得分：第 N 次连续配对固定 `100 + 25 × (N − 1)`；失配后连击清零、从 100 重新累计。
- 提示不扣分：技能消耗的是共鸣能量（每局 1 点），本局星光积分不受影响。
- 通关奖励：`剩余秒数 × 5 + 剩余步数 × 20`，只在胜利结算时一次性计入。
- 总积分 = 10 关各自历史最高通关积分之和。`applyLevelResult` 只取历史最大值：低分、同分、失败、无效积分一律原样返回，因此重复刷同分/低分无法累加总积分；积分必须是正整数才合法。
- 失败永远不写积分存档，总积分只可能由更高的通关成绩抬高。

## 星级阈值

胜利时 `calculateStars(game, seconds)` 按本局对数 `pairCount` 缩放阈值：

| 星级 | 条件（两者须同时满足） |
| --- | --- |
| ★★★ | 步数 ≤ `1.5 × pairCount` 且 用时 ≤ `8 × pairCount` 秒 |
| ★★ | 步数 ≤ `2 × pairCount` 且 用时 ≤ `15 × pairCount` 秒 |
| ★ | 其余情况 |

以 L5（8 对）换算：3 星需 ≤ 12 步且 ≤ 64 秒；2 星需 ≤ 16 步且 ≤ 120 秒；其余关卡按对数等比缩放。

## 提示规则（宠物技能与共鸣能量）

- 技能必须**已拥有并携带宠物**（新档空位没有免费技能）；无宠物时主 CTA 为「结识拾忆灵」，点击打开宠物图鉴，直接调用处理器也不能绕过宠物门槛。
- **首翻恰好一张后才可用**：每局限一次、每局消耗 1 点共鸣能量（`resonanceEnergy` 初始固定 1 点）；未首翻、双选待结算、预览、技能展示中、能量 0、已使用或终局均由统一技能状态机拒绝。
- **蒲瞳 · 候选区域**：从背面未匹配卡圈出 2～4 张候选，保证包含首卡的正确 partner，但不暴露 partnerId、不直接翻开答案。
- **逗号尾 · 方向脚印**：按棋盘列数计算 partner 相对首卡的八方向，显示罗盘箭头、中文方向、曼哈顿距离脚印与宠物朝向；效果不含 partnerId，首卡保持选中，其他卡不翻开。
- **团翼仔 · 精准照亮**：记录并精准照亮首卡与唯一 partner，只有 partner 属于本次临时翻牌；收尾时只盖回该临时卡，首卡选择保留。
- 三种技能都不加步数、不动连击、不扣星光；展示 1200ms 后由 `resolvePetSkill` 统一收尾，展示期间整盘禁止翻牌。
- 重试/重开/切关/下一关/兑换/换携带/onUnload 清理旧 skill-effect 与回调；重开新局能量重置为 1，onShow 不重复扣能。页面只经 `canUsePetSkill/usePetSkill` 注册表分派，不复制三宠效果规则。

## 存档与旧数据回退

四个独立新 key（与旧 `best:v1` / `best:v2:*` 完全独立，互不影响）：

- `memory-match:challenge:progress:v1`：解锁进度（当前最高已解锁关卡 1~10）。
- `memory-match:challenge:levelBestScores:v1`：每关历史最高通关积分（10 关总积分即其求和）。
- `memory-match:challenge:levelBestRecords:v1`：每关最佳步数/用时（先比步数，步数同再比用时）。
- `memory-match:petMeta:v1`：宠物元数据（版本、记忆碎片余额、已拥有宠物、当前携带、首通领取记录、奖励最佳基准）。坏档与幂等规则见上方「宠物收集与记忆碎片兑换」。
- `memory-match:audio:v1`：音频设置（版本、音乐与音效各自的开关与音量）。仅由 `utils/wechat-audio.ts` 读写；坏 JSON / 显式其他版本整体回默认（音乐 0.45、音效 0.8）。

旧三档最佳成绩的只读映射：旧 easy/standard/hard 盘面与 L4/L5/L6 完全一致，进入页面时按 `legacyBestKeyChain` 读取旧 `best:v2:<difficulty>`（standard 缺 v2 时回退读旧 `best:v1`），经 `parseBestScore` 校验后映射到对应关卡的最佳位展示；standard 的 v1 记录仅补写一份 v2 迁移副本。旧 key 原样保留，页面代码不出现任何 `removeStorageSync`。

损坏数据回退（全部安全降级，绝不抛错）：

- 进度损坏（非对象/非法 JSON/`unlockedLevel` 缺失或越界）→ 回退为新档（仅解锁 L1）。
- 积分表损坏 → 回退为空表；表内非法关卡号（0、11、小数）与非法分数（非正整数）逐项丢弃。
- 最佳记录损坏 → 回退为空表；逐关经 `parseBestScore` 严格校验（步数正整数、用时非负整数）。
- 序列化写入前也会再走一次解析校验，损坏数据落盘即为干净新档。

## 技术栈

- 微信原生小程序：WXML + WXSS + TypeScript。
- 微信开发者工具内置 TypeScript 编译插件。
- Vitest：测试纯游戏逻辑与页面静态回归。
- TypeScript 编译器：独立执行严格类型检查。

项目没有小程序运行时 npm 依赖，因此**不需要执行“构建 npm”**。根目录的开发依赖只用于类型检查和单元测试，不会进入游戏代码包。

## 目录

```text
memory-match/
├─ project.config.json           # 开发者工具项目配置
├─ package.json                  # 测试与类型检查命令
├─ tsconfig.json
├─ miniprogram/
│  ├─ app.ts
│  ├─ app.json
│  ├─ app.wxss
│  ├─ sitemap.json
│  ├─ pages/index/
│  │  ├─ index.ts               # 唯一游戏状态/存档/计时器/epoch + 共享 VM 组装与事件守卫（含兑换/携带/结识）
│  │  ├─ index.wxml             # 仅组装 7 个组件及页面几何区域
│  │  ├─ index.wxss             # 天空背景与页面壳，不复制组件样式
│  │  └─ index.json             # usingComponents 注册 7 个组件
│  ├─ components/
│  │  ├─ shared/                # 事件/VM 契约、纯 VM builder、rpx 镜像与主题 token
│  │  ├─ game-hud/              # 时间焦点与浮岛入口
│  │  ├─ game-actions/          # 金色主 CTA（提示/结识）与紧凑重开
│  │  ├─ companion-guide/       # 三宠陪伴气泡 / 逗号尾方向章 / 空宠物位结识入口
│  │  ├─ memory-board/          # 深绿桌框与五态卡片网格
│  │  ├─ level-select-dialog/   # 2×5 十关选关
│  │  ├─ result-dialog/         # 胜负结算
│  │  └─ pet-collection-dialog/ # 宠物图鉴（碎片余额 + 三只宠物行）
│  ├─ assets/                   # manifest + 15 种水果 PNG + 三宠/蒲瞳 PNG + 蒲瞳演出分镜 PNG + audio/（13 条 MP3 + 清单）
│  └─ utils/
│     ├─ game.ts                # 可独立测试的游戏规则（配对/积分/星级/提示/共鸣能量）
│     ├─ challenge.ts           # 10 关配置、解锁进度与积分存档纯函数
│     ├─ pets.ts                # petMeta:v1 解析/兑换/携带/碎片奖励纯函数
│     ├─ pet-skills.ts          # 三宠技能注册表（候选区域 / 八方向脚印 / 精准照亮）
│     ├─ audio.ts               # 语义音频 cue 注册表与音频设置纯函数（零 wx）
│     ├─ wechat-audio.ts        # wx InnerAudioContext 唯一适配层（BGM 循环 + SFX 实例池）
│     └─ mobile-layout.ts       # 视口/陪伴区/桌框 chrome/三弹层纯布局计算
├─ design/implementation-preview/
│  ├─ build.mjs                 # 真实 shared VM/技能状态机/petMeta/pet-atlas/camp + Chrome CDP 精确导出、审计与营地交互链
│  ├─ index.html                # 内联实际组件 WXSS/VM/本地 PNG 的 30 场景预览 + Chrome/交互链审计清单
│  ├─ preview.test.mjs          # 真实函数调用、离线资源、30 场景 VM/PNG 结构、CDP DOM 与营地交互链测试
│  └─ *-*.png                   # 真实 Chrome 按精确视口导出的 30 张验收图（含 5 张营地场景）
├─ design/skill-lab/            # 独立 H5 宠物技能实验室（LAB ONLY，file:// 直开，实验参数不写回生产）
│  ├─ index.html                # 双击即用：真实编译产物内联 + 微型 CommonJS 加载器 + 目录宠物交互
│  ├─ build.mjs                 # 重新生成页面时才运行（临时 tsc 目录随构建清理）
│  ├─ chrome-audit.mjs          # 真实 Chrome DOM 审计（精确视口）
│  ├─ skill-lab.test.mjs        # node:test 结构与离线断言
│  ├─ skill-lab-motion.test.mjs # node:test 演出/分镜与生产映射断言
│  ├─ audio/                    # 原创程序合成 15 条候选 MP3 + generate.py + manifest（13 条入选生产）
│  ├─ motion-assets/putong/     # 蒲瞳原创枝桠/藤蔓分镜 SVG+PNG 源（7 张入选生产）
│  └─ README.md                 # 使用说明、实验边界与 JSON 导出 schema
└─ tests/
   ├─ game.test.ts / challenge.test.ts
   ├─ mobile-layout.test.ts     # 单屏、陪伴区、桌框与三弹层纯计算测试
   ├─ pets.test.ts / pet-skills.test.ts
   ├─ audio.test.ts             # 语义 cue 映射、设置解析与 wx 适配器行为（mock InnerAudioContext）
   ├─ runtime-audio-assets.test.ts    # 13 条生产音频精确集合、逐条 SHA-256 与溯源状态
   ├─ production-integration.test.ts  # 跨切片集成：token→本地 PNG、13 资产→cue→Page 事件/相位、运行引用边界
   ├─ page-challenge.test.ts    # Page/wx/fake-timers 运行时链与组件 detail 闭环
   ├─ page-layout.test.ts       # 数值边界 + 组件源/页面组装契约
   └─ *components.test.ts       # 七组件注册、事件、结构与视觉 token 回归
```

## 在微信开发者工具中运行

### 1. 准备工具

- 微信开发者工具稳定版，建议使用当前最新稳定版本。
- TypeScript 编译插件要求开发者工具不低于 `1.05.2109101`。
- 只有运行本地测试才需要 Node.js；要求 Node.js 20 或更高版本。

### 2. 导入正确目录

打开微信开发者工具，选择“导入项目”，项目目录选择：

```text
D:\smallprocess\apps\memory-match
```

不要只导入 `miniprogram` 子目录，因为 `project.config.json` 位于项目根目录。

公共配置使用 `touristappid` 作为测试号占位，不包含正式小程序凭据。如果需要在真机预览或使用自己的项目，请在同一目录新建 `project.private.config.json`：

```json
{
  "appid": "你的小程序AppID"
}
```

该文件已被 `.gitignore` 排除。不要使用公众号 AppID，不要填写 AppSecret。

### 3. 编译与试玩

1. 等待开发者工具完成 TypeScript 编译。
2. 首次进入默认选中 L1：全牌预览 2 秒，倒计时归零后卡片全部盖回并开始计时计步。
3. 点击顶部「L1 / 选关」打开选关弹层；点击已解锁关卡会关闭弹层、重新洗牌并预览，点击 locked 关卡会 toast「请先通关前一关」且弹层保持打开；点右上角 × 可明确关闭。
4. 连续翻开两张卡：相同则保持翻开并加分，不同则在 700ms 后翻回；期间不能翻开第三张。
5. 通关 L1~L9 后在胜利面板点「下一关」直接进入新解锁关；失败面板会写明超时或步数用完。
6. 点击「重开本关」/「重试本关」/「重玩本关」验证新一局（提示次数随之重置）。

本项目不需要服务器域名配置。预览、上传和发布属于外部操作，应使用自己的 AppID 并由你主动执行。

### 4. 外部新增 TypeScript 文件后的编译缓存

如果在开发者工具已打开项目期间从编辑器或 Agent 新增了 `.ts` 文件，旧编译缓存有时不会立即为运行包生成对应 JS，可能报 `module 'utils/xxx.js' is not defined`，随后出现 `Page "pages/index/index" has not been registered yet`。

1. 先按 `Ctrl+B`（或「工具 → 编译」）强制重编译；
2. 若仍报同一模块缺失，执行「清缓存 → 清除编译缓存」，再次 `Ctrl+B`；
3. 保持 `project.config.json` 的 `setting.useCompilerPlugins` 包含 `typescript`，不要手写同名 `.js` 独立逻辑，避免 TS 与 JS 双源不一致；
4. 项目已显式设置 `setting.ignoreDevUnusedFiles=false`，防止开发者工具依赖图未识别新模块时把它从开发包过滤。修改后重新打开项目或按 `Ctrl+B`；`ignoreUploadUnusedFiles=true` 保持不变，上传优化不受影响。

`pet-atlas.js` 是当前唯一的生成型 CommonJS 例外：强制重编译后运行包仍拒绝发现该新增 TS 文件时，用下面的本地 TypeScript CLI 从 `pet-atlas.ts` 生成产物，再复制到 `miniprogram/utils/pet-atlas.js` 并保留首行 `GENERATED FROM pet-atlas.ts` 标记。JS 不允许手改逻辑；修改 TS 后必须重新生成。

```bash
npx tsc --ignoreConfig miniprogram/utils/pet-atlas.ts --target ES2020 --module Node16 --moduleResolution node16 --outDir .tmp-pet-atlas --esModuleInterop --skipLibCheck --types miniprogram-api-typings --noEmit false
```

`tests/module-paths.test.ts` 会扫描小程序全部 TypeScript 文件的相对 `import / require`，并模拟微信 CommonJS 加载验证 `pet-atlas.js` 的实际导出与三宠数据；该测试不能替代微信开发者工具的真实编译。CLI 自动化还要求「设置 → 安全设置 → 服务端口」开启；服务端口关闭时不能用 CLI 替你触发重编译。

## 本地检查

首次安装：

```bash
npm install
```

后续使用锁文件复现：

```bash
npm ci
```

执行全部检查：

```bash
npm run check
```

也可以分别执行：

```bash
npm run typecheck
npm test
npm run test:watch
```

实现预览与结构验收（完全离线，不需要启动 HTTP 服务）：

```bash
node design/implementation-preview/build.mjs
node --test design/implementation-preview/preview.test.mjs
```

`build.mjs` 默认启动本机真实 Chrome（可用 `CHROME_PATH` 指定），通过 CDP `Emulation.setDeviceMetricsOverride` 精确设置每个场景视口，等待本地 PNG 加载后以 `Page.captureScreenshot` 导出 30 张图；所有新图先写临时目录，逐张通过 PNG 尺寸与 DOM 审计后才统一覆盖旧图。`--no-chrome` 只用于调试 HTML，不能作为最终验收。页面尾部脚本检查无滚动/横向溢出/文字与按钮碰撞、热区 ≥44px、弹层落界、computed font-family 唯一及字重 ⊆ {400,500,600,700}；30 份实际结果写入 `implementation-preview-chrome-audits`。同一 Chrome 会话随后以 `Input.dispatchMouseEvent`（真实鼠标按下/释放，非 `el.click()`）在 320×568 驱动营地交互链：结果「去营地」→ 营地列表（40 碎片 + 首通奖励摘要）→ 关闭重开（40 碎片只发一次）→ 蒲瞳详情 → 确认兑换 → 结识成功 → 返回营地（0 碎片已携带）→ 携带态详情 → 返回 →「继续下一关」→ L2 新局；每步重跑 DOM 审计并采集业务事实（碎片余额/棋盘进度/配对章/关卡/资源加载），11 步结果写入 `implementation-preview-flow-audits`，由 node:test 逐项复核。Chrome 结果只证明离线组件交互，不冒充微信模拟器；Page 生命周期由 `tests/page-challenge.test.ts` 兜底。

宠物技能实验室（独立 H5，完全离线）：已生成的 `design/skill-lab/index.html` 直接用浏览器 **file:// 打开**（双击或拖入 Chrome / Edge），无需 Node、后端或构建服务；只有修改生产源码后需要重新生成页面时才运行：

```bash
node design/skill-lab/build.mjs
node design/skill-lab/chrome-audit.mjs
node --test design/skill-lab/skill-lab.test.mjs design/skill-lab/skill-lab-motion.test.mjs
node --test design/skill-lab/motion-assets/putong/assets.test.mjs design/skill-lab/audio/audio.test.mjs
```

`chrome-audit.mjs` 会启动本机真实 Chrome（headless，可用 `CHROME_PATH` 指定）执行 53 项 DOM/交互/音频/演出审计，并重导 390×844 演出截图（蒲瞳 active、三宠 casting、逗号尾/团翼仔 active、蒲瞳枝桠生长与叶印分镜）；审计证据回写 `design/skill-lab/chrome-audit.json`。Chrome 结果只作为 H5 证据，不冒充微信模拟器或真机；逐张看图由人工/主窗口执行。`audio.test.mjs` 会重跑生成器并逐条比对 15 个 SHA-256（需要 PATH 内有 ffmpeg）。

skill-lab 复用真实 `selectCard/canUsePetSkill/usePetSkill/resolvePetSkill`、shared VM 与目录宠物 PNG——宠物 tabs、名称与数量由真实 `PET_CATALOG` / `PET_IMAGE_MAP` / `PET_SKILL_PRESENTATIONS` 动态生成，新增宠物只需扩展领域目录/资产/技能与演出注册表，实验室骨架无需修改；候选数量（2–4）与效果时长（100–10000ms）等**实验参数只在黄色 LAB ONLY 区域生效，不写回小程序生产代码**，导出 JSON 固定携带 `"labOnly": true, "productionWriteback": false`；生产规则修改仍需明确的实施与测试。详见 `design/skill-lab/README.md`。

从仓库根目录执行本次完整硬性门禁（生产集成总验收口径）：

```bash
cd apps/memory-match && npm run check && node --test design/skill-lab/motion-assets/putong/assets.test.mjs design/skill-lab/audio/audio.test.mjs && node design/skill-lab/build.mjs && node design/skill-lab/chrome-audit.mjs && node --test design/skill-lab/skill-lab.test.mjs design/skill-lab/skill-lab-motion.test.mjs
```

组件视觉预览链（`node design/implementation-preview/build.mjs && node --test design/implementation-preview/preview.test.mjs`）仍可作为 30 场景离线组件验收的补充门禁。

场景清单（30 个）：既有 `l4`、`l4-won`、`l10`、`dialog`、`dialog-440`、`result-lost`、空宠物位与图鉴双视口共 10 个；`skill-putong-320`、团翼仔精准照亮 390×844 场景；逗号尾八方向 `skill-direction-{up,up-right,right,down-right,down,down-left,left,up-left}-390` 与 `skill-direction-compact-320`；图鉴 `atlas-locked-320`、`atlas-confirm-390`、`atlas-success-390`、`atlas-carried-320`；营地 `camp-result-l1`（L1 短成绩结果 + 6 个交互帧）、`camp-list-320`（营地三宠列表）、`camp-detail-320`（营地详情：整行「返回营地」次级操作在「继续下一关」金色主 CTA 上方）、`camp-success-320`（蒲瞳结识成功）、`camp-l2-putong-320`（携带蒲瞳的 L2 新局）。query 参数形如 `index.html?scene=camp-result-l1`。Chrome 预览不是微信模拟器，node:test 与 DOM 审计也不能替代逐张看图和真机验收。

## 本次验证记录（2026-11-19）

- 环境：Node.js `v24.21.0`，npm `12.2.0`，TypeScript `7.0.2`，Vitest `5.1.0`；三张场景图均由本机真实 Chrome 按目标视口导出。
- 在 `apps/memory-match` 实际执行 `npm run check`（`tsc --noEmit` + `vitest run`）：TypeScript 严格类型检查通过；**10 个测试文件、373 个用例全部通过**：game 65、challenge 30、mobile-layout 46、page-challenge 37、page-layout 29、component-contract 41、hud-actions-components 32、companion-board-components 64、dialog-components 24、runtime-assets 5。
- 页面运行时链保留 Page/wx/fake-timers，并新增组件 `detail` 驱动完整 L1 通关、结果 VM 和 L2 解锁回归；旧单页静态断言已迁移到组件源与页面组装契约，未删除玩法、存储、计时器或布局门禁。
- 实际执行 `node --test design/implementation-preview/preview.test.mjs`：**4/4 通过**，覆盖完全离线本地 PNG、实际 shared VM/组件 WXSS 构建链、三场景、L10 三十卡、选关十关与三张 PNG 的签名/IHDR/IDAT/IEND 和精确尺寸。
- Worker 使用图像读取工具逐场景检查：L4 为 390×844，顶部从页面 padding 开始，spare 进入桌框且卡片轨道在桌面内居中，操作区落到底部；L10 为 320×568，6×5 共 30 张卡及操作完整；选关为 320×568，2×5 共 10 关、锁关、关闭热区与总星光页脚完整。选关首轮单列/溢出与高屏整页居中留白均已修正并重新导出复核。
- 上述图片只验证离线组件实现的 Chrome 视觉，**不是微信模拟器**，不验证 WXML/WXSS 的平台渲染差异。
- 当前执行环境未执行微信开发者工具编译、模拟器、真机和体验版验证；需按下方清单继续人工验收。未上传代码、未提交审核、未发布。

### 2026-11-19 字体统一（字体族 + 三级字重）

- 在 `apps/memory-match` 实际执行 `npm run check`：TypeScript 严格类型检查通过；**10 个测试文件、400 个用例全部通过**（新增统一字体族与三级字重断言后由 373 增至 400）；实际执行 `node --test design/implementation-preview/preview.test.mjs`：**6/6 通过**，六张 Chrome 导出 PNG 均为精确目标视口尺寸（390×844、390×844、320×568、320×568、440×823、411×781）且结构完整。
- Worker 在真实 Chrome 中运行 DOM 审计脚本复核六场景：全部文字元素 computed font-family 唯一（与 token 逐字一致，中文/英文/数字同源），字重集合收敛为 {500,600,700}、无 800；配对进度带不与卡片网格重叠（z 序 2<3）、操作区位于桌框之下；`level-info-best`（字重 400、本卡未改动的元素）存在 3px 文本行盒亚像素余量，与右侧 `level-state` 星标保持 8px 间隙、无碰撞无裁切，属既有亚像素现象而非本卡字重变化引入的新遮挡。
- 本次 Worker 运行模型的图像读取能力受限（`read_image` 不可用），六张 PNG 的**人工看图复核由 Verifier / 主窗口执行**；Chrome 预览与 DOM 审计**不是微信模拟器或真机验收**。
- 当前执行环境仍未执行微信开发者工具编译、模拟器、真机和体验版验证：字体族在微信环境的实际回退（iOS `-apple-system` → PingFang SC、Android → 系统无衬线）与三级字重的真机渲染仍需按下方清单人工确认。

### 2026-11-20 宠物收集离线预览、十场景 Chrome 验收与七组件文档

- 在 `apps/memory-match` 实际执行完整硬性门禁 `node design/implementation-preview/build.mjs && npm run check && node --test design/implementation-preview/preview.test.mjs`：TypeScript 严格类型检查通过；**13 个测试文件、514 个用例全部通过**（game 71、challenge 30、mobile-layout 58、page-challenge 50、page-layout 30、component-contract 57、runtime-assets 5、hud-actions-components 41、companion-board-components 80、dialog-components 28、pet-collection-component 33、pets 22、pet-skills 9）；实际执行 `node --test design/implementation-preview/preview.test.mjs`：**8/8 通过**，覆盖完全离线本地 PNG、真实 shared VM + petMeta 领域夹具（`createPetMeta` / `applyLevelReward` / `redeemPet`）构建链、十场景、空位无默认蒲瞳/无 −1 共鸣、图鉴三行与 40 价格、当时目录锁定状态、同屏边界与十张 PNG 的签名/IHDR/IDAT/IEND 和精确尺寸。
- 离线预览扩展为十个场景：既有六场景统一改用「已拥有并携带蒲瞳」夹具（主 CTA 保持宠物提示形态）；新增 `pet-empty-320/390`（新档空宠物位，320×568 / 390×844）与 `pet-collection-320/390`（L1 首通 40 碎片 + 图鉴弹层，蒲瞳可兑换、逗号尾/团翼仔在当时仍为目录锁定状态，正式三宠版见下一节）。
- 十张 PNG 均由本机真实 Chrome 157（`--headless=new` 精确 `--window-size`，覆盖旧图前先删除）导出，尺寸全部精确（390×844 ×3、320×568 ×4、440×823、411×781、390×844）且字节量正常。
- DOM 审计：真实 Chrome 会话按各场景精确 emulate 视口后读取页面尾部 `implementation-preview-audit` 结果——**十个场景全部零问题**：无页面/弹层滚动、无横向溢出、无 scrollable/overflow 裁切元素、按钮与文字无碰撞、全部按钮点击热区 ≥ 44×44、computed font-family 唯一（与 token 逐字一致）、字重 ⊆ {400,500,600,700}、弹层面板完整落界。审计脚本在弹层打开时只对弹层子树做碰撞检查（背景被遮罩压暗属分层遮盖）。
- **空态压卡缺陷修复（仲裁裁决 (a)）**：首轮审计发现 `pet-empty-320`（320×568 新档空宠物位）companion 空态气泡（眉题 + 两行长引导句 + 结识药丸）高 147.8px，超出 64px 陪伴区约 84px、药丸压住首行卡约 36px。修复经扩权直接改组件：`companion-guide` 空态气泡改为「眉题 + 结识药丸」紧凑结构（`companion-speech--empty`，垂直内边距收紧到 3xs，总高实测 69px，与带宠物气泡同量级），长引导句保留在气泡 aria-label 供读屏（读屏信息无损）；密集档（320×568 L7-L10 陪伴区 52 + 间隙 28.8）同样不越界（该缺陷修复未动 mobile-layout 几何）。回归：`companion-board-components` 新增 3 个用例（WXML `companion-text` 仅 hasPet 渲染、`--empty` 规则晚于 `--dense` 且 3xs 内边距、320×568 双档与 390×844 的空态气泡预算 ≥ 72 数值锁）；预览空态断言同步收紧（无堆叠 guide 文本、aria 保留完整句、预算锁）；十张 PNG 重导、十场景审计全部零问题。
- Worker 本次运行模型无图像读取能力（`read_image` 不可用），十张 PNG 的逐张人工看图由 Verifier / 主窗口执行；Chrome 预览与 DOM 审计**不是微信模拟器或真机验收**。
- 当前执行环境仍未执行微信开发者工具编译、模拟器、真机和体验版验证：空态紧凑气泡的微信实际渲染、图鉴行高与 44px 热区、三级字重真机渲染仍需按下方清单人工确认。

### 2026-11-20 三宠技能与图鉴交互、25 场景 Chrome/CDP 验收

- 环境：Node.js `v24.21.0`、npm `12.2.0`、TypeScript `7.0.2`、Vitest `5.1.0`、Google Chrome `157.0.8103.51`。实际执行 `cd apps/memory-match && npm run check && node design/implementation-preview/build.mjs && node --test design/implementation-preview/preview.test.mjs`：TypeScript 严格检查通过，**16 个测试文件、580/580 用例通过**；预览 **12/12 node:test 通过**。
- 离线构建真实调用 `selectCard`、`canUsePetSkill/usePetSkill`、shared VM、`createPetMeta/applyLevelReward/redeemPet` 与 `buildPetAtlasItems/buildPetAtlasSuccess`，没有手写技能 effect 或伪造结识成功对象。预览覆盖蒲瞳候选（正确 partner 在候选中但不直接翻答案）、逗号尾八方向 + 320×568 密集方向章（罗盘/脚印/朝向一致，其他卡不翻）、团翼仔精准一对，以及图鉴 locked、蒲瞳确认、逗号尾结识成功、团翼仔已携带详情。
- 25 张 PNG 均由真实 Chrome CDP 按场景精确视口导出：10 张受影响旧图全部重导，新增 15 张；先写临时目录并逐张校验尺寸/DOM 审计，再统一覆盖。320×568 与 390×844 均覆盖技能及图鉴交互，PNG 签名/IHDR/IDAT/IEND 与尺寸由 node:test 逐张复核。
- 25 份真实 Chrome DOM 审计全部零问题：无页面/弹层滚动、无横向溢出、无文字/按钮碰撞，可见热区 ≥44px，computed font-family 唯一且字重 ⊆ {400,500,600,700}。首轮 `skill-direction-up-390` 曾实测 `companion-text x companion-direction-label`；运行组件将方向章移至眉题首行后，`skill-direction-up-390` 与 `skill-direction-compact-320` 复测均无该碰撞。
- 本 Worker 已用 `read_image` 逐张查看 25 张导出图：三宠形象/候选/方向/精准照亮差异可辨，候选不泄露答案、方向场景只翻首卡、团翼仔仅精准一对；图鉴锁定原因、蒲瞳确认文案、逗号尾成功台词与团翼仔已携带状态完整，未见文字遮挡或按钮不可操作。Chrome 预览与 DOM 审计**不是微信模拟器或真机验收**；本次未执行微信开发者工具、模拟器或真机。

### 2026-11-20 微信运行包缺模块排查与路径回归

- 微信开发者工具实际报 `module 'utils/pet-atlas.js' is not defined`，但 `miniprogram/utils/pet-atlas.ts` 存在且 `useCompilerPlugins` 已启用 TypeScript；全项目 19 个 TS 文件的一次性相对模块扫描结果为 `MISSING_RELATIVE_MODULES=0`，确认不是源文件漏交付。
- 新增 `tests/module-paths.test.ts` 4 项回归：全部相对 import/require 必须解析到实际 TS/JS 文件，显式锁定 `pet-collection-dialog → ../../utils/pet-atlas`，模拟微信 CommonJS 加载验证生成产物，并断言 `ignoreDevUnusedFiles=false` / `ignoreUploadUnusedFiles=true`。最终 `npm run check` 为 **17 个测试文件、584/584 用例通过**，TypeScript 零错误。
- 用户强制重编译后仍报同一缺模块错误，因此补充 `miniprogram/utils/pet-atlas.js` 作为 TS CLI 生成的 CommonJS 运行产物；它不是手写第二套逻辑，首行有生成标记，测试锁定关键导出/文案同步。
- 本机微信 CLI 因「服务端口」关闭不能自动触发编译；未修改安全设置。实际恢复步骤为上方「外部新增 TypeScript 文件后的编译缓存」：`Ctrl+B`，若仍失败则清除编译缓存后重编译。微信端恢复结果仍以开发者工具实际运行日志为准。

### 2026-11-20 关间营地离线交互预览、29 场景与真实 Chrome 交互链

- 实际执行完整硬性门禁 `cd apps/memory-match && npm run check && node design/implementation-preview/build.mjs && node --test design/implementation-preview/preview.test.mjs`（退出码 0）：TypeScript 严格检查通过，**17 个测试文件、610/610 用例通过**；预览 **14/14 node:test 通过**。
- 离线预览扩至 **29 场景**（新增营地 4 个：`camp-result-l1`、`camp-list-320`、`camp-success-320`、`camp-l2-putong-320`，全部 320×568）；既有 25 个场景 id、视口与断言零改动。营地夹具全部经真实领域函数构造：L1 胜局（`selectCard` 逐对配对到 2/2）、首通奖励（`applyLevelReward` 的 awardedFragments=40/firstClear）、蒲瞳兑换（`redeemPet` 扣 40 自动携带）、营地 properties（`buildPetCollectionCampProperties`：共鸣营地/MEMORY CAMP/首通 +40 摘要/继续下一关）。
- 29 张 PNG 均由本机真实 Chrome CDP 按场景精确视口导出（新增 4 张营地 PNG：`camp-result-l1-320x568.png`、`camp-list-320x568.png`、`camp-success-320x568.png`、`camp-l2-putong-320x568.png`）；先写临时目录、逐张通过 PNG 尺寸与 DOM 审计再统一覆盖。
- **营地交互链（真实点击）**：同一 Chrome 会话在 320×568 以 `Input.dispatchMouseEvent`（鼠标按下/释放，非 `el.click()`）驱动 11 步：结果「去营地」→ 营地列表（40 碎片 + 首通 +40 摘要 + 继续下一关 CTA）→ 关闭回胜局 → 重开营地 → 蒲瞳详情 →「结识」→「确认兑换」→ 结识成功（已自动携带）→「继续旅程」回营地（0 碎片 + 已携带）→ 携带态详情 → 返回 →「继续下一关」→ L2 新局（HUD L2、6 卡 1/3、蒲瞳出战）。每步重跑 DOM 审计（无滚动/横溢出/碰撞、热区 ≥44px、弹层落界、字体族唯一、字重 ⊆ {400,500,600,700}）并校验本地 PNG 资源全部加载，11 步全部零问题，结果写入 `implementation-preview-flow-audits` 由 node:test 复核。
- 链上硬断言：**40 碎片只发一次**（营地打开与关闭重开余额均为 40）；**营地操作不重建胜利局**（全程 L1 棋盘 4 卡、2/2 进度与 4 枚配对勾选章原样保留）；**L2 进度保留**（最终切换到携带蒲瞳的 L2 新局，unlockedLevel=2，新局共鸣能量复位为 1）。
- 本卡未改任何运行模块：`miniprogram/` 生产代码零改动，`project.config.json`、`ignoreDevUnusedFiles=false` 与 `pet-atlas.ts/js` 兜底全部保持不变。
- 本 Worker 运行模型无图像读取能力（`read_image` 不可用），29 张 PNG 的逐张人工看图由 Verifier / 主窗口执行；Chrome 预览与 DOM 审计**不是微信模拟器或真机验收**，Page 生命周期（onShow 补结算、epoch 世代清理）由 `tests/page-challenge.test.ts` 运行时链兜底。当前执行环境仍未执行微信开发者工具、模拟器和真机验证。

### 2026-11-20 营地详情返回重排：操作区底部整行次级操作、30 场景

- 用户真机截图反馈营地详情左上白色椭圆返回按钮突兀。详情返回从卡片顶部移除（heading 只留形象与身份，关闭徽章仍在标题右上），统一重排为操作区底部整行次级操作：轻量薄荷浅底 + 薄荷细描边 + 弱阴影（0 2px 6px）+ 左箭头装饰（aria-hidden），整行宽、热区沿用 `grid.buttonHeight`（≥44px），aria-label 固定「返回宠物列表」。
- camp 详情：营地页脚改纵向叠放，「返回营地」整行次级操作在「继续下一关」金色主 CTA 上方；atlas / readonly 详情：内容区与信息页脚之间渲染「返回列表」整行操作。详情态面板高度追加 `gapY + buttonHeight`、top 同步上移同一增量（底边与列表态一致，320×568 实测 top 72−62=10、底 550 单屏）；返回复用既有 `onMaskTap` 的 `back` 动作，组件 TS/事件与兑换/营地生命周期零改动。
- 离线预览新增静态场景 `camp-detail-320`（营地详情「返回营地+继续下一关」双操作，真实 camp VM + atlas 详情 VM），场景 29→30；`camp-detail-320x568.png` 由真实 Chrome CDP 精确视口导出，30 张 PNG 与 30 份 DOM 审计全绿，11 步营地交互链（含点击底部返回回列表）逐步零问题。
- 组件静态回归新增「详情返回重排」三用例（顶部无返回/底部顺序与 aria/统一次级样式），高度公式与预算断言同步扩展详情态口径；`npm run check` 全绿（18 个测试文件、644/644），preview node:test 14/14。本 Worker 模型无图像读取能力，30 张 PNG 逐张看图与真机验收由 Verifier / 主窗口承接。

### 2026-11-21 生产集成总验收：跨切片集成回归、13 条音频→cue→Page 相位覆盖与实验室审计重建

- 在 `apps/memory-match` 实际端到端执行本次完整硬性门禁（`npm run check && node --test design/skill-lab/motion-assets/putong/assets.test.mjs design/skill-lab/audio/audio.test.mjs && node design/skill-lab/build.mjs && node design/skill-lab/chrome-audit.mjs && node --test design/skill-lab/skill-lab.test.mjs design/skill-lab/skill-lab-motion.test.mjs`，退出码 0）：TypeScript 严格检查通过，**21 个测试文件、688/688 用例通过**（含新增 `tests/production-integration.test.ts` 11 条跨切片集成回归）；原创动效与音频 node:test **14/14 通过**（`audio.test.mjs` 实际重跑生成器并逐字节比对 15 个 SHA-256、ffprobe/ffmpeg 独立核对 PCM 与 volumedetect）；实验室 **32/32 node:test 通过**；真实 Chrome CDP 审计 **53 项全部 PASS**（八方向 8/8、音频试听 15/15、三宠真实指针施放 3/3、运动差分/节点复用 3/3、HTTP=0、图片/音频文件请求=0），`chrome-audit.json` 已回写、8 张 390×844 演出截图全部真实重导。
- **新增跨切片集成回归 `tests/production-integration.test.ts`（11 条）**：三宠 petMotion/boardTheme token 的 WXML 结构分支与 WXSS 静态回退实现；蒲瞳 leaf-gaze/leaf-scan 7 张分镜为真实包内 PNG 且序列与 WXML src 逐字一致；三宠 PNG 与全部 WXML 字面 src 均为 `/assets/` 包内真实 PNG；13 条生产资产恰好经 1 条 BGM 常量 + 6 基础 cue + 6 宠物 cue 全覆盖（无孤立无主资产，宠物 cue 缺 petId/未知宠物解析为 null）；Page 基础 cue 各事件路径接线、配对/失配由真实结果差分驱动、`pet.cast/pet.active` 挂真实 casting/active 相位与注册表时长；页面 playAudioCue 字面 cue 全部在语义集合内；`createInnerAudioContext` 唯一出现在 `utils/wechat-audio.ts`、设置键由适配器独占、onLoad/onHide/onShow/onUnload/epoch 生命周期守卫；两首未选 BGM 生产零出现零投放；TS 运行代码零 `design/` 路径引用（仅音频清单溯源常量豁免）、WXML/WXSS/JSON 全零（音频 manifest 的 `source_manifest` 溯源字段豁免）。
- **真实集成漂移发现与修正（经仲裁扩权）**：重建实验室后编译 runtime 首次包含生产音频语义数据层（`utils/audio.js` + `assets/audio/manifest.js`，经 shared 依赖进入编译图；`wechat-audio.ts` 未进入），`skill-lab.test.mjs` 旧断言用裸词 `\baudio\b` 禁止 runtime 出现任何 audio 字样而被模块路径误伤。按主窗口裁决做断言精确化而非放宽：保留 `.play(` 禁令；裸词改为仅禁止浏览器 Audio 构造/元素（`new Audio`/`HTMLAudioElement`/`AudioContext`/`createElement('audio')`）；新增 `InnerAudioContext|createInnerAudioContext` 禁令锁死 wx 适配器绝不进入实验室；并新增两模块**只读性断言**（`utils/audio.js` 与 `assets/audio/manifest.js` 模块体内零播放/零音频元素/零 wx/零存储副作用），不跳过真实音频播放控制审计。
- **文档同步**：`docs/MINIPROGRAM_ARCHITECTURE.md` 新增 §7「音频分层、设置与生命周期」（四层分工表、首次手势/前后台/销毁生命周期、`memory-match:audio:v1` 存档键、组件零音频、BGM 边界、非母带声明、减少动态与静音独立），存档键表与测试地图同步；`docs/ASSET_PIPELINE.md` §6 改为「已实装生产」（13 条投放、语义 cue 映射、锁定测试、非专业母带与未人工听感验收边界、两首未选 BGM 零投放）；README 音频功能总览、专用章节、目录树、完整门禁命令与「声音与生命周期」人工复核清单（首次手势、独立开关音量、三宠 cast/active、配对/失配/胜利/兑换、前后台、重开换宠换关、卸载无残留、减少动态与静音独立）。
- 本 Worker 运行模型无图像输入（未逐张看图）：8 张 390×844 演出截图与 30 张组件预览图的**人工看图由 Verifier / 主窗口执行**；Chrome 审计与 node:test 只作为 H5 证据。当前执行环境**未执行微信开发者工具编译/模拟器/真机/体验版，未做人工听感验收**——微信侧按上方「声音与生命周期」人工清单复核；本仓库不宣称人工听感、微信或真机已通过。

## 手动验收清单（需在微信开发者工具中执行）

目标视口与单屏信息架构（320×568、360×640、390×844、430×932 均逐项执行）：

- [ ] 首页没有常驻 10 关网格、6 张统计卡或大段规则；顶部为浮岛入口与大号时间，步数/星光/连击为轻量文字，蒲瞳陪伴、深绿桌框、金色提示与紧凑重开均完整。
- [ ] 全局字体统一：中文、英文（MEMORY GROVE / FLOATING ATLAS 等）与倒计时、步数、积分等数字同一种字体风格（本地系统无衬线，含中文回退），无混入其他字体族；字重呈正文 400/500、标签 600、标题与关键数字 700 的三级层级，且字重变化未产生新的文字遮挡或溢出。
- [ ] 页面背景固定；L1 与 L10 均从首屏完整展示主要操作，无页面纵向滚动、横向溢出、内容被 `overflow:hidden` 裁掉或必须下拉才能翻牌的情况。
- [ ] 点击顶部当前关按钮打开选关弹层：2 列 × 5 行完整显示 10 关、已解锁进度、10 关总积分、各关最高分与最佳步数/用时；L7～L10 锁关样式清晰，文本不溢出，右上 × 可关闭。
- [ ] 选关弹层与胜负面层均完整位于当前视口及安全区内，无纵向滚动条、无背景滚动、无依赖裁切隐藏内容；dialog/aria 名称可由读屏工具识别，关闭热区不小于 44px。
- [ ] 点击 locked 关卡弹 toast「请先通关前一关」，当前局面不变且弹层保持打开；点击已解锁关卡（含当前关）关闭弹层并重新洗牌进入该关预览。

棋盘与动态尺寸：

- [ ] L1 为 2 列（4 张卡）、L2 为 3 列（6 张卡）、L3/L4/L5/L7/L8 为 4 列、L6/L9/L10 为 5 列；行列完整、末行位置正确，无第六列。
- [ ] 在 320×568 检查 L9/L10：6 行 × 5 列共 30 张卡全部同屏，最右列和最后一行完整可见；卡片、图案、匹配勾与操作文字不重叠、不横向溢出。
- [ ] 切换视口/关卡后，卡片宽高、间距、圆角和字号随实际计算变化；卡片不小于 44px，主按钮与弹层关闭热区仍可点击，大屏卡片不过度放大。
- [ ] preview、playing、won、lost、hint、mismatch 分别检查 HUD、状态反馈、棋盘与操作区边界；提示/失配文字出现时不得推挤棋盘出屏。

预览与计时：

- [ ] 每次开局全部卡片正面朝上，蒲瞳气泡显示盖牌秒数与「预览不计时、不计步」；倒计时递减时卡片、HUD 和操作区位置保持稳定。
- [ ] 预览期间点击卡片、点击提示按钮均无反应（按钮禁用）；倒计时归零瞬间所有卡片盖回并开始计时计步。
- [ ] 重开本关/切关/下一关后预览倒计时重新开始，无旧定时器干扰（倒计时不跳变、不错关）。

挑战与结算：

- [ ] 连续配对时「当前连击」递增、本局积分按 100、125、150… 累加；失配后连击归零。
- [ ] 首翻恰好一张后，蒲瞳候选区域包含正确 partner 但不直接翻答案；逗号尾八方向罗盘/脚印/朝向不翻其他卡；团翼仔只精准照亮首卡与 partner。三者均消耗 1 共鸣、每局一次、不加步数、不动连击，1.2 秒收尾且重开恢复。
- [ ] 剩余时间或剩余步数归零后盘面锁定，失败面板显示对应失败原因（超时 / 步数已用完）与本局实时积分；「重试本关」重新洗牌进入预览。
- [ ] 通关后停止计时，紧凑胜利面板完整显示星级、含奖励总星光及积分/用时/步数/最高连击四条战绩；非 L10 显示「下一关」且点击后直接进入新解锁关，L10 显示「重玩」。
- [ ] 通关 L1 后选关弹层 L2 解锁（🔒 变 ★）、L2 显示最高分与最佳成绩；结果面板点「选关」只打开同一弹层，合法选关后才重开；重复低分通关后总星光不增加（防刷分）。

宠物收集与记忆碎片：

- [ ] 清缓存新档：空宠物位（虚线圆位 + ◇）与「结识拾忆灵」入口出现（气泡为眉题 + 药丸紧凑结构），无默认蒲瞳；主 CTA 不显示「−1 共鸣」，点击打开宠物图鉴。
- [ ] L1 首通后碎片余额 +40；Storage 中 `memory-match:petMeta:v1` 记录首通与奖励最佳；同分重玩不再发碎片，严格更高分 +10。
- [ ] 40 碎片在图鉴兑换蒲瞳：一次点击完成扣款、获得与自动携带（不出现扣了碎片没宠物）；随后自动重开一局且共鸣能量复位为 1。
- [ ] 已拥有未携带的宠物可「携带」；兑换/换携带后旧局回调不污染新局（无错关、倒计时不跳变）。
- [ ] 胜利面板出现「去营地」：进入共鸣营地可见本局奖励摘要（首通 +40）、「继续下一关」CTA 与三宠列表；营地内兑换蒲瞳后胜利局面不变（棋盘/进度/结算面板原样）、「继续旅程」返回营地显示已携带与 0 余额；「继续下一关」进入 L2 新局，蒲瞳出战且共鸣能量为 1。营地关闭/重开/往返不重复发碎片。
- [ ] 对局进行中打开图鉴为只读模式：无兑换/携带按钮，状态行提示「通关后可结识/可携带」，页脚提示「对局进行中 · 结识与携带通关后开放」。
- [ ] 详情页返回重排（真机复验用户截图场景）：详情卡顶部无返回按钮、关闭徽章仍在标题右上；营地详情底部先「返回营地」（整行薄荷浅底+细描边+左箭头，非白色椭圆）再「继续下一关」金色主 CTA；普通图鉴/只读详情底部为「返回列表」整行操作；读屏 aria 报「返回宠物列表」，热区 ≥44px，点返回回列表且不重开对局/不重发奖励。
- [ ] 图鉴在 320×568 与 390×844 完整同屏：余额行 + 三只真实 PNG 宠物行 + 页脚，无滚动无裁切；蒲瞳 40+L1、逗号尾 110+L3、团翼仔 240+L6 的价格/前置关/锁定原因各自分行，确认、成功台词与已携带状态清晰，关闭与操作热区 ≥44px。
- [ ] 把 `memory-match:petMeta:v1` 改成非法 JSON / 错误版本 / 伪造不可兑换拥有记录后重进：安全回退新档或逐项清洗，应用不崩溃。

声音与生命周期（浮岛晨息；开发者工具与真机均执行）：

- [ ] 首次手势：刚打开小程序（预览倒计时期间）不点击任何位置——无任何声音；第一次轻点/翻牌后浮岛晨息 BGM 才开始循环，且从本轮起翻牌等操作有音效。
- [ ] 声音设置弹层：点击右上「声音设置」按钮打开「声音设置」，弹层明示「背景音乐仅使用『浮岛晨息』」；「音乐」与「音效」是两个独立开关——只关音乐时翻牌/胜利等音效仍在，只关音效时 BGM 仍在；两个音量滑杆独立生效（把音乐拉到 0 等同关音乐）；调整后杀掉小程序重新进入，开关与音量保持（Storage 出现 `memory-match:audio:v1`）。
- [ ] 基础音效触发点：翻牌一声、配对一声、失配一声、胜利结算一声、营地兑换成功一声、各弹层按钮轻点一声；快速连续翻 4+ 张牌不出现爆音叠音（SFX 并发上限）。
- [ ] 三宠 cast/active 双相位音效：分别携带蒲瞳、逗号尾、团翼仔施放技能——每次施放先后听到该宠物专属的 cast（起手）与 active（生效）两声，三宠六个音色互不相同；演出 1.2s 收尾后音效停止。
- [ ] 前后台：播放中把小程序切到后台（Home/切换会话）——BGM 与音效立即暂停且不申请后台播放；回到前台——BGM 按设置恢复（若音乐开关为关则不恢复），倒计时/预览同时补结算不卡死。
- [ ] 重开/换宠/换关：技能音效播放中点「重开本关」或换关/下一关/营地换携带——旧局声音立即停止，新局无残留杂音；预览期间使用技能的旧回调不会在新局发声。
- [ ] 卸载无残留：退出小程序（或开发者工具关闭项目）后系统无残留播放进程；卸载小程序重装，进度/宠物/音频设置全部回到新档默认（无残留存档）。
- [ ] 减少动态与静音独立：开启系统/工具「减弱动效」（prefers-reduced-motion）——三宠演出落静态呈现（候选/方向/精准与文字全保留、动画关闭）而 BGM/音效照常；再关闭音乐/音效——静态演出呈现不受影响。两条路径互不联动。
- [ ] 听感记录：在开发者工具与真机各试听一轮（BGM 循环接缝、三宠六个音色、失配提示音是否刺耳），按 [docs/CONTENT_REVIEW_TEMPLATE.md](./docs/CONTENT_REVIEW_TEMPLATE.md) 记录结论——本仓库不宣称人工听感已通过；候选进入正式产品前须另行母带/版权复核。

存档与旧数据：

- [ ] 重新编译或重新进入小程序后，解锁进度、各关最高分与最佳步数/用时仍在；每次打开仍从 L1 开始。
- [ ] 升级覆盖安装（保留缓存）：旧版 easy/standard/hard 最佳自动出现在 L4/L5/L6 的最佳位，且 Storage 面板中 `memory-match:best:v1`、`memory-match:best:v2:*` 均未被删除。
- [ ] 在 Storage 面板把 `memory-match:challenge:progress:v1` 改成 `{"unlockedLevel": 99}` 或非法 JSON 后重进，进度安全回退为仅解锁 L1，应用不崩溃。
- [ ] 清除开发者工具缓存后，进度/积分/最佳成绩全部恢复为初始值（「暂无」、总积分 0）。

## 练手时可以重点阅读

1. `utils/game.ts`：洗牌、按关卡建局、不可变状态更新、提示、积分与星级判断。
2. `utils/challenge.ts`：10 关配置、解锁进度、每关最高分与总积分防刷分、旧三档映射。
3. `tests/game.test.ts` / `tests/challenge.test.ts`：如何用固定随机数和纯函数测试游戏规则。
4. `tests/page-layout.test.ts` / `tests/page-challenge.test.ts`：组件源/页面组装契约与 Page/wx/fake-timers 运行时回归。
5. `pages/index/index.wxml` + `miniprogram/components/`：7 个组件如何接收 plain VM 并通过 detail 事件回传用户意图（含图鉴 redeem/carry 与结识 meet）。
6. `pages/index/index.ts`：唯一状态所有权、`setData`、双阶段计时、四类定时器世代清理、选关/结算/兑换分支。
7. `components/shared/` + `utils/mobile-layout.ts`：共享 VM、rpx 镜像、2～5 列固定轨道、陪伴区/桌框 spare 与紧凑三弹层。
8. `utils/pets.ts` + `utils/pet-skills.ts`：petMeta:v1 安全解析、原子兑换、碎片奖励幂等与宠物技能注册表。

## 适合下一步增加的功能

- 历史最佳成绩列表。
- 使用 `miniprogram-automator` 增加页面自动化测试。

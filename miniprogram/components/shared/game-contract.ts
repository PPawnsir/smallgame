// 共享组件契约：后续组件卡唯一依赖的类型与事件名来源。
//
// 覆盖 7 个组件：game-hud / game-actions / companion-guide / memory-board /
// level-select-dialog / result-dialog / pet-collection-dialog（第 7 个：宠物
// 图鉴共享视图，组件本体由后续卡实现，本文件只登记契约）。
// 契约边界：
// - properties 全部为 plain 可序列化数据（string / number / boolean / plain object / array），
//   组件不直接接触 GameState / LevelConfig 等领域类型；
// - 事件负载只允许本文件声明的 detail 形状（cardtap {id}；select {level}；
//   redeem / carry {petId}；audiochange 单频道单字段；均须过对应守卫，其余无负载）；
// - 严禁把 wx、存储、定时器带入组件；一切用户意图经 triggerEvent 交回页面。
// VM 构造函数见 view-models.ts（纯函数，可独立测试）。

import type { LevelId } from '../../utils/challenge';
import { isPetId, type PetId } from '../../utils/pets';
import type { GameLayout } from '../../utils/mobile-layout';
import type { PetSkillDirection } from '../../utils/game';
import type {
  BoardTheme,
  PetMotion,
  SkillPhase,
  StaticBoardTheme,
  StaticPetMotion,
} from './skill-presentation';

// ==================== 组件名 ====================

/** 共享组件名（与 components/<name>/ 目录一致）。 */
export const SHARED_COMPONENT_NAMES = [
  'game-hud',
  'game-actions',
  'companion-guide',
  'memory-board',
  'level-select-dialog',
  'result-dialog',
  'pet-collection-dialog',
] as const;

export type SharedComponentName = (typeof SHARED_COMPONENT_NAMES)[number];

// ==================== 事件契约 ====================

/** game-hud 事件：选关与轻量音频设置。 */
export const GAME_HUD_EVENTS = {
  /** 顶部关卡入口被点：页面唤醒 level-select-dialog。无负载。 */
  openSelect: 'openselect',
  /** 世界铭牌音频入口被点：打开 fixed 设置层，不改变棋盘几何。无负载。 */
  openAudio: 'openaudio',
  /** 关闭音频设置层。无负载。 */
  closeAudio: 'closeaudio',
  /** 修改音乐/音效独立开关或音量；detail = AudioSettingChangeDetail。 */
  changeAudio: 'audiochange',
} as const;

/** game-actions 事件：提示 / 重开 / 结识。 */
export const GAME_ACTIONS_EVENTS = {
  /** 当前宠物技能主 CTA（已拥有并携带宠物时）。无负载。 */
  hint: 'hint',
  /** 紧凑重开次按钮。无负载。 */
  reset: 'reset',
  /**
   * 无宠物时主 CTA「结识拾忆灵」被点：与 companion-guide 空宠物位的结识入口
   * 共用同一事件名，页面打开宠物图鉴。无负载。
   */
  meet: 'meet',
} as const;

/** companion-guide 事件：结识拾忆灵。 */
export const COMPANION_GUIDE_EVENTS = {
  /**
   * 空宠物位的「结识拾忆灵」入口被点（仅无宠物时渲染）：与 game-actions
   * 主 CTA 的结识意图同名为 meet，页面统一打开宠物图鉴。无负载。
   */
  meet: 'meet',
} as const;

/** memory-board 事件：点卡片。 */
export const MEMORY_BOARD_EVENTS = {
  /** 点击一张卡；detail = { id }（卡片 id，与 GameState.cards[].id 同源）。 */
  cardTap: 'cardtap',
} as const;

/** level-select-dialog 事件：关闭 / 选关。 */
export const LEVEL_SELECT_DIALOG_EVENTS = {
  /** 关闭弹层（关闭按钮 / 遮罩）。无负载。 */
  close: 'close',
  /** 选择一座浮岛；detail = { level }（1~10）。 */
  select: 'select',
} as const;

/** result-dialog 事件：重试 / 下一关 / 去选关 / 去营地。 */
export const RESULT_DIALOG_EVENTS = {
  /** 重开本关。无负载。 */
  retry: 'retry',
  /** 进入下一关（仅通关且非第 10 关出现）。无负载。 */
  next: 'next',
  /** 去选关弹层。无负载。 */
  chooseLevel: 'chooselevel',
  /**
   * 胜后「结识与配置」意图：进入关间营地（共鸣营地）结识宠物并配置携带。
   * 仅胜局出现；无负载。营地兑换/换宠不得重玩胜利局或重复发奖，
   * 由页面裁决（本契约只登记用户意图）。
   */
  camp: 'camp',
} as const;

/** pet-collection-dialog 事件：关闭 / 兑换 / 携带 / 下一关。 */
export const PET_COLLECTION_DIALOG_EVENTS = {
  /** 关闭弹层（关闭按钮 / 遮罩）；与 level-select-dialog 共用全局 close 事件名。无负载。 */
  close: 'close',
  /** 兑换一只可兑换宠物；detail = { petId }（须过 isPetActionDetail 守卫）。 */
  redeem: 'redeem',
  /** 切换携带宠物（仅已拥有宠物）；detail = { petId }（须过 isPetActionDetail 守卫）。 */
  carry: 'carry',
  /**
   * 关间营地（mode='camp'）的「继续下一关」CTA：与 result-dialog 的 next
   * 同名同语义（进入下一关），无负载；仅 camp 模式出现。
   */
  next: 'next',
} as const;

/** 全部事件名（16 个，测试锁定集合不漂移；close / next 为多弹层共用名，各只计一次）。 */
export const SHARED_EVENT_NAMES = [
  GAME_HUD_EVENTS.openSelect,
  GAME_HUD_EVENTS.openAudio,
  GAME_HUD_EVENTS.closeAudio,
  GAME_HUD_EVENTS.changeAudio,
  GAME_ACTIONS_EVENTS.hint,
  GAME_ACTIONS_EVENTS.reset,
  GAME_ACTIONS_EVENTS.meet,
  MEMORY_BOARD_EVENTS.cardTap,
  LEVEL_SELECT_DIALOG_EVENTS.close,
  LEVEL_SELECT_DIALOG_EVENTS.select,
  RESULT_DIALOG_EVENTS.retry,
  RESULT_DIALOG_EVENTS.next,
  RESULT_DIALOG_EVENTS.chooseLevel,
  RESULT_DIALOG_EVENTS.camp,
  PET_COLLECTION_DIALOG_EVENTS.redeem,
  PET_COLLECTION_DIALOG_EVENTS.carry,
] as const;

export type SharedEventName = (typeof SHARED_EVENT_NAMES)[number];

/** cardtap 事件负载。 */
export interface CardTapDetail {
  readonly id: string;
}

/** select 事件负载。 */
export interface LevelSelectDetail {
  readonly level: LevelId;
}

/** redeem / carry 事件负载：petId 必须是宠物目录内的合法 id。 */
export interface PetActionDetail {
  readonly petId: PetId;
}

export type AudioChannel = 'music' | 'sfx';

/** 音频设置只允许单频道单字段更新；页面仍须过守卫，不能由组件直接写存储。 */
export type AudioSettingChangeDetail =
  | { readonly channel: AudioChannel; readonly field: 'enabled'; readonly value: boolean }
  | { readonly channel: AudioChannel; readonly field: 'volume'; readonly value: number };

/** 事件名 → 负载形状映射；void 表示 triggerEvent 不携带 detail。 */
export interface SharedEventDetailMap {
  readonly openselect: void;
  readonly openaudio: void;
  readonly closeaudio: void;
  readonly audiochange: AudioSettingChangeDetail;
  readonly hint: void;
  readonly reset: void;
  readonly meet: void;
  readonly cardtap: CardTapDetail;
  readonly close: void;
  readonly select: LevelSelectDetail;
  readonly retry: void;
  readonly next: void;
  readonly chooselevel: void;
  readonly camp: void;
  readonly redeem: PetActionDetail;
  readonly carry: PetActionDetail;
}

export type SharedEventDetail<Name extends SharedEventName> = SharedEventDetailMap[Name];

/** 负载守卫：页面/组件接收事件时先校验 detail 形状，不合法直接忽略。 */
export function isCardTapDetail(value: unknown): value is CardTapDetail {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Record<string, unknown>).id === 'string' &&
    (value as Record<string, unknown>).id !== ''
  );
}

export function isLevelSelectDetail(value: unknown): value is LevelSelectDetail {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const level = (value as Record<string, unknown>).level;
  return (
    typeof level === 'number' &&
    Number.isInteger(level) &&
    level >= 1 &&
    level <= 10
  );
}

/**
 * redeem / carry 负载守卫：petId 必须是宠物目录（utils/pets PET_CATALOG）
 * 内的合法 id。合法集合单一来源于目录，后续三宠扩展无需改本守卫。
 */
export function isPetActionDetail(value: unknown): value is PetActionDetail {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  return isPetId((value as Record<string, unknown>).petId);
}

/** 只接受已知频道/字段与对应类型；音量超出 0~1 的伪造事件在页面边界拒绝。 */
export function isAudioSettingChangeDetail(value: unknown): value is AudioSettingChangeDetail {
  if (typeof value !== 'object' || value === null) return false;
  const detail = value as Record<string, unknown>;
  if (detail.channel !== 'music' && detail.channel !== 'sfx') return false;
  if (detail.field === 'enabled') return typeof detail.value === 'boolean';
  if (detail.field === 'volume') {
    return (
      typeof detail.value === 'number' &&
      Number.isFinite(detail.value) &&
      detail.value >= 0 &&
      detail.value <= 1
    );
  }
  return false;
}

// ==================== plain view-model ====================
// 以下 VM 全部是 plain 数据：页面用 view-models.ts 的纯函数产出后 setData 传入，
// 组件不感知 GameState / LevelConfig / 存档结构。

/** HUD 音频设置 plain VM；只含展示数据，不包含 WechatAudio、wx 或减少动态状态。 */
export interface AudioSettingsViewModel {
  readonly visible: boolean;
  readonly musicEnabled: boolean;
  readonly sfxEnabled: boolean;
  readonly musicVolume: number;
  readonly sfxVolume: number;
  readonly musicVolumeText: string;
  readonly sfxVolumeText: string;
}

/** game-hud properties：关卡入口 + 时间主焦点 + 轻量统计与独立音频设置。 */
export interface GameHudProperties {
  /** 当前关（1~10）。 */
  readonly level: LevelId;
  /** 关卡文案（与 LevelConfig.label 同源，如「第 4 关」）。 */
  readonly levelLabel: string;
  /** 浮岛名（原型命名，如「萤光岛」）。 */
  readonly islandName: string;
  /** 剩余时间（mm:ss，formatTime 产出）。 */
  readonly timeText: string;
  /** 步数文案（如「7 / 15」；不限步旧局为「7 / 0」由页面口径兜底）。 */
  readonly movesText: string;
  /** 星光积分文案（纯数字字符串）。 */
  readonly scoreText: string;
  /** 连击文案（如「×2」）。 */
  readonly streakText: string;
  /** 密集档视觉（compactLevel === 2 时为 true）。 */
  readonly compact: boolean;
  /** 音乐/音效独立开关与音量；visible 只控制 fixed 设置层。 */
  readonly audio: AudioSettingsViewModel;
}

/** 三宠技能种类；空串表示未携带宠物。 */
export type PetSkillKind = 'candidates' | 'direction' | 'reveal';

/** 主 CTA 的可用/禁用原因；每个原因都有独立文案，不靠颜色猜测。 */
export type HintState =
  | 'available'
  | 'no-pet'
  | 'needs-anchor'
  | 'selection-locked'
  | 'skill-active'
  | 'used'
  | 'no-energy'
  | 'not-playing'
  | 'unavailable';

/** game-actions properties：当前宠物技能主 CTA（或结识入口）+ 紧凑重开。 */
export interface GameActionsProperties {
  /** 是否已拥有并携带宠物（false = 主 CTA 切换为「结识拾忆灵」并抛 meet）。 */
  readonly hasPet: boolean;
  /** 当前宠物 id；无宠物为空串。 */
  readonly petId: PetId | '';
  /** 当前技能种类；无宠物为空串。 */
  readonly skillKind: PetSkillKind | '';
  /** 当前宠物技能 PNG（PET_IMAGE_MAP）；无宠物为空串，不渲染 image。 */
  readonly petImage: string;
  /** 可用或明确禁用原因（未首翻/已用/无能量等）。 */
  readonly hintState: HintState;
  /** 提示是否不可用（无宠物 / 状态 / 已用 / 能量 0 / 双选 / 提示展示中）。 */
  readonly hintDisabled: boolean;
  /** 剩余提示次数（每局 1 次，用掉为 0；meet 模式恒 0）。 */
  readonly hintsRemaining: number;
  /** 提示副文案（技能可用说明 / 未首翻、已用、无能量等禁用原因）。 */
  readonly hintCaption: string;
  /** 技能消耗角标文案（携带任意宠物均为「−1 共鸣」；meet 模式为空串）。 */
  readonly hintChargeText: string;
  /** 主 CTA 标题（候选区域 / 方向脚印 / 精准照亮 / 结识拾忆灵）。 */
  readonly hintLabel: string;
  /** 主 CTA 无障碍整句（含剩余次数与消耗 / 结识去向）。 */
  readonly hintAriaLabel: string;
  /** 重开按钮文案（固定「重开」）。 */
  readonly resetLabel: string;
  /** 密集档视觉。 */
  readonly compact: boolean;
}

/**
 * companion-guide properties：蒲瞳（或后续宠物）+ 一句状态引导；
 * 无宠物时为空宠物位 + 结识引导（meet 入口）。
 */
export interface CompanionGuideProperties {
  /** 是否已拥有并携带宠物（false = 空宠物位 + 结识引导）。 */
  readonly hasPet: boolean;
  /** 携带宠物 id（'pu-tong' 等；空位为 ''，供测试与三宠扩展定位）。 */
  readonly petId: string;
  /** 宠物名（空位为 ''，组件渲染「空宠物位」眉题）。 */
  readonly petName: string;
  /** 宠物 PNG 路径（PET_IMAGE_MAP；空位为 ''，不渲染 image）。 */
  readonly petImage: string;
  /** 当前技能种类；用于宠物/技能的结构化类名，空位为空串。 */
  readonly skillKind: PetSkillKind | '';
  /** 当前技能名（候选区域 / 方向脚印 / 精准照亮；空位为空串）。 */
  readonly skillName: string;
  /** 页面编排的技能相位；组件只消费，不自行推进。 */
  readonly phase: SkillPhase;
  /** 注册表产出的宠物动作 token；页面不写 petId 动作分支。 */
  readonly petMotion: PetMotion;
  /** 减少动态效果时的静态宠物回退 token。 */
  readonly staticPetMotion: StaticPetMotion;
  /** 逗号尾朝向；其方向技能生效时为八方向，其余情况为 front。 */
  readonly petFacing: 'front' | PetSkillDirection;
  /** 方向技能文案（如「右下方」）；非逗号尾方向展示时为空串。 */
  readonly directionLabel: string;
  /** 方向技能箭头；非逗号尾方向展示时为空串。 */
  readonly directionArrow: string;
  /** 一句状态引导文案（无宠物时为结识引导句）。 */
  readonly guide: string;
  /** 结识入口文案（空位为「结识拾忆灵」；携带宠物后为 ''，不渲染入口）。 */
  readonly meetLabel: string;
  /** 密集档视觉（52px 蒲瞳 + 更短气泡）。 */
  readonly compact: boolean;
}

/** 单张卡片 plain VM：selected / mismatch / matched / hint / preview 五态互斥记录。 */
export interface CardViewModel {
  /** 卡片 id（与 GameState.cards[].id 同源，cardtap 负载原样回传）。 */
  readonly id: string;
  /** emoji 符号（PNG 缺失时的回退显示与测试锚点）。 */
  readonly symbol: string;
  /** 水果 PNG 路径（manifest 映射；清单外符号为空串，回退 symbol）。 */
  readonly image: string;
  /** 是否显示卡面（isFlipped || isMatched）。 */
  readonly faceUp: boolean;
  /** 当前选中（金色描边）。 */
  readonly selected: boolean;
  /** 失配反馈中的两张卡（陶土边）。 */
  readonly mismatch: boolean;
  /** 已配对（薄荷边 + 勾选章）。 */
  readonly matched: boolean;
  /** 提示照亮中（useHint 翻开的两张）。 */
  readonly hint: boolean;
  /** 预览阶段翻开（preview 状态的牌面全亮）。 */
  readonly preview: boolean;
  /** 蒲瞳背面候选区域成员；该态强制不渲染牌面。 */
  readonly candidate: boolean;
  /** 逗号尾方向锚点（仅首卡，不标记目标卡）。 */
  readonly directionAnchor: boolean;
  /** 团翼仔精准揭示的一对之一（与候选/方向结构不同）。 */
  readonly precise: boolean;
  /** 任意真实技能的首卡锚点，用于保持选中态与结构标识。 */
  readonly skillAnchor: boolean;
}

interface BoardSkillBase {
  readonly petId: PetId;
  readonly anchorId: string;
}

/** 蒲瞳：只含背面候选 id，不含 partnerId 或目标符号。 */
export interface CandidateBoardSkill extends BoardSkillBase {
  readonly kind: 'candidates';
  readonly petId: 'pu-tong';
  readonly candidateIds: readonly string[];
  readonly label: string;
}

/** 逗号尾：罗盘方向 + 棋盘位移 + 脚印序列，不含 partnerId。 */
export interface DirectionBoardSkill extends BoardSkillBase {
  readonly kind: 'direction';
  readonly petId: 'dou-hao-wei';
  readonly direction: PetSkillDirection;
  readonly directionLabel: string;
  readonly arrow: string;
  readonly rowDelta: number;
  readonly columnDelta: number;
  readonly footprintCount: number;
  readonly footprints: readonly number[];
  readonly label: string;
}

/** 团翼仔：只有精准一对进入照亮 VM。 */
export interface RevealBoardSkill extends BoardSkillBase {
  readonly kind: 'reveal';
  readonly petId: 'tuan-yi-zai';
  readonly partnerId: string;
  readonly revealedIds: readonly string[];
  readonly label: string;
}

export type ActiveBoardSkill =
  | CandidateBoardSkill
  | DirectionBoardSkill
  | RevealBoardSkill;

export type BoardSkillViewModel =
  | { readonly kind: 'none'; readonly petId: ''; readonly anchorId: '' }
  | ActiveBoardSkill;

/** 配对进度 VM。 */
export interface MatchProgressProperties {
  /** 已配对数。 */
  readonly matchedPairs: number;
  /** 总对数（cards.length / 2）。 */
  readonly totalPairs: number;
  /** 进度文案（如「2 / 6 对共鸣」）。 */
  readonly progressText: string;
  /** 进度点（长度 = totalPairs，前 matchedPairs 个为 true）。 */
  readonly pips: readonly boolean[];
}

/** memory-board properties：统一游戏桌（深绿桌框 / 内衬 / 卡背卡面 / 配对进度）。 */
export interface MemoryBoardProperties {
  /** 卡片 plain VM 列表（顺序 = GameState.cards 顺序）。 */
  readonly cards: readonly CardViewModel[];
  /** 盘面行数（来自 rpx 布局，供网格样式）。 */
  readonly rows: number;
  /** 盘面列数。 */
  readonly columns: number;
  /** 当前是否可点（页面 locked 取反：非 playing / 双选 / 提示展示中为 false）。 */
  readonly interactive: boolean;
  /** 配对进度。 */
  readonly progress: MatchProgressProperties;
  /** 当前技能棋盘 VM；none / candidates / direction / reveal 可判别联合。 */
  readonly skill: BoardSkillViewModel;
  /** 页面编排的技能相位；casting/resolve/idle 不展示额外牌面或主题。 */
  readonly phase: SkillPhase;
  /** 注册表产出的棋盘主题 token；仅 active effect 非 none。 */
  readonly boardTheme: BoardTheme;
  /** 减少动态效果时的静态棋盘回退 token。 */
  readonly staticBoardTheme: StaticBoardTheme;
  /** rpx 布局（buildLayoutRpx 产出，board 几何与字号已换算 rpx）。 */
  readonly layoutRpx: GameLayout;
}

/** 选关弹层单个关卡项 plain VM。 */
export interface LevelItemViewModel {
  /** 关卡号。 */
  readonly level: LevelId;
  /** 关卡文案（「第 N 关」）。 */
  readonly label: string;
  /** 浮岛名。 */
  readonly islandName: string;
  /** 图案对数。 */
  readonly pairCount: number;
  /** 限时文案（如「70 秒」）。 */
  readonly timeLimitText: string;
  /** 锁关（未解锁）。 */
  readonly locked: boolean;
  /** 是否当前关。 */
  readonly active: boolean;
  /** 历史最高星光（「暂无」或纯数字）。 */
  readonly bestScoreText: string;
  /** 最佳成绩记录（「4 步 · 00:18」或「尚未抵达」）。 */
  readonly bestRecordText: string;
}

/** level-select-dialog properties：同主题 10 关 / 总星光 / 最佳成绩 / 锁关。 */
export interface LevelSelectDialogProperties {
  /** 弹层是否显示。 */
  readonly visible: boolean;
  /** 10 个关卡项（顺序 = LEVEL_CONFIGS）。 */
  readonly levels: readonly LevelItemViewModel[];
  /** 当前关。 */
  readonly activeLevel: LevelId;
  /** 已解锁关数。 */
  readonly unlockedCount: number;
  /** 头部进度文案（如「已抵达 6 / 10」）。 */
  readonly progressText: string;
  /** 总星光数值。 */
  readonly totalStarlight: number;
  /** 总星光文案（千分位，如「1,860」）。 */
  readonly totalStarlightText: string;
  /** rpx 布局（overlays.levelSelect 几何已换算 rpx）。 */
  readonly layoutRpx: GameLayout;
}

/** 胜负结算单行战绩。 */
export interface ResultStatViewModel {
  readonly label: string;
  readonly value: string;
}

/** result-dialog properties：紧凑胜负结算与操作。 */
export interface ResultDialogProperties {
  /** 弹层是否显示。 */
  readonly visible: boolean;
  /** 是否通关。 */
  readonly won: boolean;
  /** 标题（胜「浮岛共鸣！」/ 败按失败原因）。 */
  readonly title: string;
  /** 副标题（一句蒲瞳口吻收束）。 */
  readonly subtitle: string;
  /** 星级（0~3；仅胜局非 0）。 */
  readonly stars: number;
  /** 通关总分（败局为 0）。 */
  readonly finalScore: number;
  /** 总分文案。 */
  readonly finalScoreText: string;
  /** 战绩行（积分 / 用时 / 步数 / 最高连击）。 */
  readonly stats: readonly ResultStatViewModel[];
  /** 是否有下一关（胜且未到第 10 关）。 */
  readonly hasNext: boolean;
  /** rpx 布局（overlays.result 几何已换算 rpx）。 */
  readonly layoutRpx: GameLayout;
}

// ==================== 宠物图鉴共享视图（第 7 个组件：pet-collection-dialog） ====================
// 本卡只登记契约与数据 VM（buildPetCollectionViewModel，见 view-models.ts）；
// 弹层布局 / 关闭热区 / 兑换确认交互由后续组件卡实现，页面接线同样留给后续卡。

/** 图鉴单项状态：不足 / 可兑换 / 已拥有 / 已携带 / 未来（文字与 aria 语义，非仅靠颜色）。 */
export type PetCollectionItemStatus =
  | 'insufficient'
  | 'redeemable'
  | 'owned'
  | 'carried'
  | 'future';

/** 图鉴单只宠物 plain VM（状态含文字与 aria 语义）。 */
export interface PetCollectionItemViewModel {
  /** 宠物 id（与 utils/pets PET_CATALOG 同源；redeem / carry 负载原样回传）。 */
  readonly petId: PetId;
  /** 宠物名（如「蒲瞳」）。 */
  readonly name: string;
  /** 状态语义（insufficient / redeemable / owned / carried / future）。 */
  readonly status: PetCollectionItemStatus;
  /** 状态文字（「碎片不足」/「可兑换」/「已拥有」/「已携带」/「即将到来」等）。 */
  readonly statusText: string;
  /** 无障碍整句（含状态 / 兑换价 / 前置关，图鉴不只靠颜色区分状态）。 */
  readonly ariaLabel: string;
  /** 兑换价（碎片数）。 */
  readonly fragmentCost: number;
  /** 兑换价文案（如「40 碎片」）。 */
  readonly fragmentCostText: string;
  /** 前置通关关（1 / 3 / 6）。 */
  readonly requiredCompletedLevel: number;
  /** 是否携带中（冗余布尔，供样式与测试锚点）。 */
  readonly carried: boolean;
  /** 宠物 PNG 路径（统一 PET_IMAGE_MAP；三宠均为真实包内 PNG）。 */
  readonly image: string;
}

/** 宠物图鉴数据 VM（纯数据：碎片余额 + 三只宠物状态；不含布局）。 */
export interface PetCollectionViewModel {
  /** 记忆碎片余额。 */
  readonly fragments: number;
  /** 余额文案（千分位）。 */
  readonly fragmentsText: string;
  /** 宠物项（顺序 = PET_CATALOG：蒲瞳 / 逗号尾 / 团翼仔）。 */
  readonly pets: readonly PetCollectionItemViewModel[];
}

/** pet-collection-dialog properties：宠物图鉴共享视图（visible + 数据 VM + 模式）。 */
export interface PetCollectionDialogProperties {
  /** 弹层是否显示。 */
  readonly visible: boolean;
  /** 图鉴数据 VM（view-models.buildPetCollectionViewModel 产出）。 */
  readonly collection: PetCollectionViewModel;
  /** 展示模式（atlas 默认 / readonly 局中只读 / camp 关间营地）。 */
  readonly mode: PetCollectionDialogMode;
  /** 营地 VM（仅 mode='camp' 消费；其余模式忽略，可为 null）。 */
  readonly camp: PetCollectionCampProperties | null;
}

// ==================== 关间营地（camp）共享视图 ====================
// 营地不是第三套图鉴：复用 pet-collection-dialog 的三宠列表 → 详情 → 兑换确认
// → 结识成功 → 携带/切换与既有结识文案，只在展示层增加本局奖励摘要与
// 「继续下一关」CTA。局中只读（readonly）允许看详情但不可兑换/携带。

/**
 * pet-collection-dialog 展示模式：
 * - atlas（默认）：普通图鉴，现有事件与交互完全兼容；
 * - readonly：局中只读，可看详情但隐藏兑换/携带并明示「通关后操作」；
 * - camp：关间营地，atlas 全部操作 + 奖励摘要 + 继续下一关 CTA。
 */
export type PetCollectionDialogMode = 'atlas' | 'readonly' | 'camp';

/** 关间营地本局奖励摘要 plain VM（页面计算奖励后传入，组件只展示不计算）。 */
export interface CampRewardViewModel {
  /** 奖励摘要单行文案（如「本局奖励：首通 +40 记忆碎片」）。 */
  readonly summaryText: string;
  /** 奖励摘要 aria 整句（含来源类型与碎片数，不只靠颜色）。 */
  readonly ariaLabel: string;
}

/** 关间营地 properties（mode='camp' 时消费；其余模式整块忽略）。 */
export interface PetCollectionCampProperties {
  /** 营地眉题（如「MEMORY CAMP」）。 */
  readonly eyebrow: string;
  /** 营地标题（如「共鸣营地」）。 */
  readonly title: string;
  /** 本局奖励摘要（纯展示；首通/最佳由页面计算，营地不自行结算）。 */
  readonly reward: CampRewardViewModel;
  /** 是否有下一关（继续 CTA 可见性；第 10 关通关为 false）。 */
  readonly hasNext: boolean;
  /** 继续下一关 CTA 文案（如「继续下一关」）。 */
  readonly continueLabel: string;
  /** 继续下一关 CTA aria 整句。 */
  readonly continueAriaLabel: string;
}

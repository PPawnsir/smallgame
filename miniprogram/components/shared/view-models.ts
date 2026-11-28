// plain view-model 纯函数：把 GameState / LevelConfig / 进度 / 最佳成绩映射为
// game-contract.ts 声明的组件 VM。全部为无副作用纯函数：
// - 不读 wx、不碰存储、不起定时器、不改游戏状态；
// - 不修改任何入参（页面可安全复用同一 GameState 引用）；
// - 数值/文案均由 utils/game.ts 与 utils/challenge.ts 的既有纯逻辑派生。

import {
  calculateFinalScore,
  calculateStars,
  formatTime,
  resolvePetSkill,
  type BestScore,
  type GameState,
} from '../../utils/game';
import {
  LEVEL_CONFIGS,
  LEVEL_COUNT,
  getLevelBestScore,
  isLevelUnlocked,
  totalBestScore,
  type ChallengeProgress,
  type LevelBestScores,
  type LevelConfig,
  type LevelId,
} from '../../utils/challenge';
import { PET_IMAGE_MAP, symbolImage } from '../../assets/manifest';
import { canUsePetSkill } from '../../utils/pet-skills';
import {
  PET_CATALOG,
  getPetDefinition,
  type PetDefinition,
  type PetId,
  type PetMeta,
} from '../../utils/pets';
import {
  DEFAULT_AUDIO_SETTINGS,
  type AudioSettings,
} from '../../utils/audio';
import { isDenseCompact } from './layout-rpx';
import { getSkillPresentation, type SkillPhase } from './skill-presentation';
import type {
  AudioSettingsViewModel,
  BoardSkillViewModel,
  CampRewardViewModel,
  CardViewModel,
  CompanionGuideProperties,
  GameActionsProperties,
  GameHudProperties,
  HintState,
  LevelItemViewModel,
  LevelSelectDialogProperties,
  MatchProgressProperties,
  MemoryBoardProperties,
  PetCollectionCampProperties,
  PetCollectionItemStatus,
  PetCollectionItemViewModel,
  PetCollectionViewModel,
  PetSkillKind,
  ResultDialogProperties,
  ResultStatViewModel,
} from './game-contract';
import type { GameLayout } from '../../utils/mobile-layout';

// ==================== 原型命名与固定文案 ====================

/** 每关最佳步数/用时记录的显示格式（与页面 bestTextFor 一致）。 */
export function formatBestRecord(score: BestScore): string {
  return `${score.moves} 步 · ${formatTime(score.seconds)}`;
}

/** 星光千分位（如 1860 →「1,860」）；测试用固定实现，不依赖运行环境 locale。 */
export function formatStarlight(value: number): string {
  const text = String(Math.max(0, Math.trunc(value)));
  return text.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 10 座浮岛名（原型 levels 数据的正式命名，键 = 关卡号）。 */
export const LEVEL_ISLAND_NAMES: Readonly<Record<LevelId, string>> = {
  1: '初芽岛',
  2: '风铃岛',
  3: '溪流岛',
  4: '萤光岛',
  5: '蜜语岛',
  6: '云芽岛',
  7: '月桂岛',
  8: '彩虹岛',
  9: '梦境岛',
  10: '星雾岛',
};

/** 蒲瞳宠物名。 */
export const COMPANION_NAME = '蒲瞳';

/** 三宠技能统一消耗（与 pet-skills.ts 的 -1 共鸣能量一致；星光不再扣分）。 */
export const HINT_ENERGY_COST_TEXT = '−1 共鸣';

/** 无宠物结识 CTA 文案（兼容保留：局中组件已退役 meet 入口，
 *  页面与旧断言仍可消费该字段；营地才是唯一结识场景）。 */
export const MEET_CTA_TEXT = '结识拾忆灵';

/** 无宠物时 companion 的一句空态引导（读屏口径：指向通关后营地）。 */
export const COMPANION_EMPTY_GUIDE_TEXT =
  '暂无伙伴——通关后在胜后营地结识并配置出战伙伴。';

/** 无宠物时主 CTA 副文案（兼容保留：局中 game-actions 无宠物分支
 *  已改为静态状态位，不再渲染该文案）。 */
export const MEET_CAPTION_TEXT = '记忆碎片可兑换伙伴';

/** 图鉴状态文字：键 = PetCollectionItemStatus。 */
export const PET_COLLECTION_STATUS_TEXTS: Readonly<Record<PetCollectionItemStatus, string>> = {
  insufficient: '碎片不足',
  redeemable: '可兑换',
  owned: '已拥有',
  carried: '已携带',
  future: '即将到来',
};

/** 三宠 PNG 全部统一消费 PET_IMAGE_MAP；旧 COMPANION_IMAGE 仅由 manifest 自身保留兼容。 */
export function petImageOf(petId: PetId): string {
  return PET_IMAGE_MAP[petId] ?? '';
}

/**
 * 携带宠物解析：activePetId 必须是目录内合法 id 且在 ownedPetIds 中才生效
 * （防御未经 parsePetMeta 清洗的输入）；缺省 / null / 未拥有一律回 null。
 * 不把 activePetId 写死为 pu-tong——三宠共用 PET_CATALOG 与 PET_IMAGE_MAP。
 */
export function activePetDefinitionOf(petMeta?: PetMeta | null): PetDefinition | null {
  if (petMeta === null || petMeta === undefined) {
    return null;
  }
  const active = petMeta.activePetId;
  if (active === null || !petMeta.ownedPetIds.includes(active)) {
    return null;
  }
  return getPetDefinition(active);
}

/** 蒲瞳引导句：键 = 状态 + 瞬态（mismatch/hint 优先于 playing 默认句）。 */
export const COMPANION_GUIDE_TEXTS = {
  ready: '准备好了吗？翻开一张卡片，我陪你找第一对共鸣。',
  preview: '先把这些果实的轮廓记住，马上就要开始了。',
  playing: '先翻你记得的那张，我会陪你找到共鸣。',
  mismatch: '这两张不同，轮廓已经记住啦。',
  hint: '我把一对温柔照亮，趁亮记住它们的位置。',
  won: '共鸣完成！这座浮岛的记忆被点亮了。',
  lostTime: '时间先溜走了一步，下次我们再快一点点。',
  lostMoves: '步数用完了，慢慢来，记忆会回来的。',
} as const;

export type CompanionGuideKey = keyof typeof COMPANION_GUIDE_TEXTS;

/** 逗号尾独立陪伴文案：方向、罗盘和脚印不再是蒲瞳的“照亮一对”。 */
export const DOUHAOWEI_GUIDE_TEXTS: Record<CompanionGuideKey, string> = {
  ready: '先翻一张卡，我的尾巴会替你认出同伴的方向。',
  preview: '记住果实的位置，稍后跟着小脚印出发。',
  playing: '先翻你记得的那张，我用尾巴为你指路。',
  mismatch: '方向换一边，小脚印已经记下这次失配。',
  hint: '跟着罗盘与脚印走，首卡还替你保留着。',
  won: '所有脚印都连成共鸣啦，下一座岛继续出发。',
  lostTime: '时间走到终点了，下次沿最近的脚印再试试。',
  lostMoves: '步数用完了，下次先看清罗盘再迈步。',
};

/** 团翼仔独立陪伴文案：精准一对与临时照亮是第三种表现。 */
export const TUANYIZAI_GUIDE_TEXTS: Record<CompanionGuideKey, string> = {
  ready: '先翻一张卡，我会展开双翼寻找它的唯一同伴。',
  preview: '把果实轮廓收进记忆里，双翼马上陪你起飞。',
  playing: '选定一张首卡，我就能精准照亮它的同伴。',
  mismatch: '双翼记下这两张不同，下一次会更准确。',
  hint: '双翼只照亮这一首一尾，趁亮记住精准一对。',
  won: '每一对都被双翼点亮，浮岛重新闪闪发光。',
  lostTime: '时间先飞走了，下次双翼会再快一点。',
  lostMoves: '步数用完了，休整双翼后再精准出发。',
};

export interface PetSkillPresentation {
  readonly kind: PetSkillKind;
  readonly skillName: string;
  readonly actionCaption: string;
  readonly guides: Record<CompanionGuideKey, string>;
}

/** 技能名与文案单一来源：三宠不是同一“提示”换名。 */
export const PET_SKILL_PRESENTATIONS: Readonly<Record<PetId, PetSkillPresentation>> = {
  'pu-tong': {
    kind: 'candidates',
    skillName: '候选区域',
    actionCaption: '圈出背面候选区域',
    guides: COMPANION_GUIDE_TEXTS,
  },
  'dou-hao-wei': {
    kind: 'direction',
    skillName: '方向脚印',
    actionCaption: '显示罗盘方向与脚印',
    guides: DOUHAOWEI_GUIDE_TEXTS,
  },
  'tuan-yi-zai': {
    kind: 'reveal',
    skillName: '精准照亮',
    actionCaption: '精准照亮唯一一对',
    guides: TUANYIZAI_GUIDE_TEXTS,
  },
};

/** 状态 → 一句蒲瞳引导（mismatch / hint 瞬态优先；每句均为单句文案）。 */
export function companionGuideKeyForGame(game: GameState): CompanionGuideKey {
  if (game.hintIds.length > 0) {
    return 'hint';
  }
  if (game.status === 'preview') {
    return 'preview';
  }
  if (game.status === 'won') {
    return 'won';
  }
  if (game.status === 'lost') {
    return game.failureReason === 'moves' ? 'lostMoves' : 'lostTime';
  }
  if (game.status === 'playing' && mismatchedSelectedIds(game).length > 0) {
    return 'mismatch';
  }
  if (game.status === 'ready') {
    return 'ready';
  }
  return 'playing';
}

/** casting/resolve/idle 只收回展示层 effect，不改页面持有的真实 GameState。 */
function gameForSkillPhase(game: GameState, phase: SkillPhase): GameState {
  if (phase === 'active' || game.skillEffect === null) {
    return game;
  }
  const terminal = game.status === 'won' || game.status === 'lost';
  // 领域 resolver 对终局刻意 no-op；展示层仍须撤回 effect。借同一纯函数生成
  // 临时视图后恢复终局状态，不改规则、不改页面持有的真实 GameState。
  const resolved = resolvePetSkill(terminal ? { ...game, status: 'playing' } : game);
  return terminal ? { ...resolved, status: game.status } : resolved;
}

/**
 * 蒲瞳引导 properties：携带宠物时为形象 + 一句话；无宠物（缺省 / activePetId
 * null / 未拥有）为空宠物位 + 静态「暂无伙伴」提示（局中无结识点击入口，
 * 结识与携带由通关后营地承接）。meetLabel 等旧字段保留兼容（页面与既有
 * 断言仍消费）。第三参为可选宠物输入（页面传入 utils/pets 的 PetMeta 即可），
 * 兼容既有两参调用——缺省不提供免费蒲瞳技能。
 */
export function buildCompanionGuide(
  game: GameState,
  layoutRpx?: Pick<GameLayout, 'compactLevel'>,
  petMeta?: PetMeta | null,
  phase: SkillPhase = 'active',
): CompanionGuideProperties {
  const compact = layoutRpx === undefined ? false : isDenseCompact(layoutRpx);
  const pet = activePetDefinitionOf(petMeta);
  const visibleGame = gameForSkillPhase(game, phase);
  if (pet === null) {
    const skillPresentation = getSkillPresentation(null, phase);
    return {
      hasPet: false,
      petId: '',
      petName: '',
      petImage: '',
      skillKind: '',
      skillName: '',
      phase: skillPresentation.phase,
      petMotion: skillPresentation.petMotion,
      staticPetMotion: skillPresentation.staticFallback.petMotion,
      petFacing: 'front',
      directionLabel: '',
      directionArrow: '',
      guide: COMPANION_EMPTY_GUIDE_TEXT,
      meetLabel: MEET_CTA_TEXT,
      compact,
    };
  }
  const presentation = PET_SKILL_PRESENTATIONS[pet.id];
  const skillPresentation = getSkillPresentation(pet.id, phase);
  const effect = visibleGame.skillEffect?.petId === pet.id ? visibleGame.skillEffect : null;
  const direction = effect?.kind === 'direction' ? effect : null;
  let guide = presentation.guides[companionGuideKeyForGame(visibleGame)];
  if (effect?.kind === 'candidates') {
    guide = `${effect.candidateIds.length} 张背面卡组成候选区域，首卡保持翻开，答案仍藏在其中。`;
  } else if (direction !== null) {
    guide = `同伴在${direction.directionLabel}，跟着 ${direction.footprintCount} 枚小脚印与罗盘前进。`;
  } else if (effect?.kind === 'reveal') {
    guide = '双翼精准照亮首卡与唯一同伴，记住这一对的位置。';
  }
  return {
    hasPet: true,
    petId: pet.id,
    petName: pet.name,
    petImage: petImageOf(pet.id),
    skillKind: presentation.kind,
    skillName: presentation.skillName,
    phase: skillPresentation.phase,
    petMotion: skillPresentation.petMotion,
    staticPetMotion: skillPresentation.staticFallback.petMotion,
    petFacing: direction?.direction ?? 'front',
    directionLabel: direction?.directionLabel ?? '',
    directionArrow: direction?.arrow ?? '',
    guide,
    meetLabel: '',
    compact,
  };
}

// ==================== HUD / 操作 ====================

/** 音频设置只映射本频道数据；减少动态由组件 CSS 独立处理，不在此互相联动。 */
export function buildAudioSettingsViewModel(
  settings: AudioSettings = DEFAULT_AUDIO_SETTINGS,
  visible: boolean = false,
): AudioSettingsViewModel {
  return {
    visible,
    musicEnabled: settings.music.enabled,
    sfxEnabled: settings.sfx.enabled,
    musicVolume: settings.music.volume,
    sfxVolume: settings.sfx.volume,
    musicVolumeText: `${Math.round(settings.music.volume * 100)}%`,
    sfxVolumeText: `${Math.round(settings.sfx.volume * 100)}%`,
  };
}

/** game-hud properties：时间主焦点 + 轻量统计 + 独立音频设置。 */
export function buildHudViewModel(
  game: GameState,
  config: LevelConfig,
  layoutRpx?: Pick<GameLayout, 'compactLevel'>,
  audioSettings: AudioSettings = DEFAULT_AUDIO_SETTINGS,
  audioVisible: boolean = false,
): GameHudProperties {
  return {
    level: config.level,
    levelLabel: config.label,
    islandName: LEVEL_ISLAND_NAMES[config.level],
    timeText: formatTime(game.remainingSeconds ?? 0),
    movesText: `${game.moves} / ${game.moveLimit ?? 0}`,
    scoreText: String(game.score),
    streakText: `×${game.currentStreak}`,
    compact: layoutRpx === undefined ? false : isDenseCompact(layoutRpx),
    audio: buildAudioSettingsViewModel(audioSettings, audioVisible),
  };
}

/** 主 CTA 状态与真实技能守卫一致：必须先恰好首翻一张，再分派当前宠物技能。 */
export function hintStateForGame(game: GameState, petMeta?: PetMeta | null): HintState {
  if (petMeta === null || petMeta === undefined) {
    return 'no-pet';
  }
  const pet = activePetDefinitionOf(petMeta);
  if (pet === null) {
    return 'no-pet';
  }
  if (game.hintUsed) {
    return 'used';
  }
  if (game.resonanceEnergy < 1) {
    return 'no-energy';
  }
  if (game.hintIds.length > 0 || game.skillEffect !== null) {
    return 'skill-active';
  }
  if (game.status === 'preview' || game.status === 'won' || game.status === 'lost') {
    return 'not-playing';
  }
  if (game.selectedIds.length === 0) {
    return 'needs-anchor';
  }
  if (game.selectedIds.length > 1) {
    return 'selection-locked';
  }
  if (game.status !== 'playing' || !canUsePetSkill(petMeta, game)) {
    return game.status === 'playing' ? 'unavailable' : 'not-playing';
  }
  return 'available';
}

export function isHintDisabled(game: GameState, petMeta?: PetMeta | null): boolean {
  return hintStateForGame(game, petMeta) !== 'available';
}

function hintCaptionForState(game: GameState, state: HintState, actionCaption: string): string {
  switch (state) {
    case 'available':
      return `剩余 1 次 · ${actionCaption}`;
    case 'used':
      return '本局技能已使用';
    case 'no-energy':
      return '本局共鸣已用完';
    case 'needs-anchor':
      return '先翻开一张卡，再使用技能';
    case 'selection-locked':
      return '两张卡片结算后可使用';
    case 'skill-active':
      return '技能展示中 · 记住提示位置';
    case 'not-playing':
      return game.status === 'preview'
        ? '预览阶段 · 首翻后可使用'
        : '本局已结束 · 重开后可用';
    case 'unavailable':
      return '当前首卡没有可用技能目标';
    case 'no-pet':
      return MEET_CAPTION_TEXT;
  }
}

/** game-actions properties：技能名/禁用原因/1 共鸣均来自当前宠物与真实状态机。
 *  无宠物分支的 hintLabel/hintCaption/hintAriaLabel 为兼容保留字段
 *  （局中该分支渲染静态「暂无伙伴」状态位，不再消费这些文案）。 */
export function buildActionsViewModel(
  game: GameState,
  layoutRpx?: Pick<GameLayout, 'compactLevel'>,
  petMeta?: PetMeta | null,
): GameActionsProperties {
  const compact = layoutRpx === undefined ? false : isDenseCompact(layoutRpx);
  const pet = activePetDefinitionOf(petMeta);
  if (pet === null) {
    return {
      hasPet: false,
      petId: '',
      skillKind: '',
      petImage: '',
      hintState: 'no-pet',
      hintDisabled: true,
      hintsRemaining: 0,
      hintCaption: MEET_CAPTION_TEXT,
      hintChargeText: '',
      hintLabel: MEET_CTA_TEXT,
      hintAriaLabel: `${MEET_CTA_TEXT}，前往宠物图鉴`,
      resetLabel: '重开',
      compact,
    };
  }
  const presentation = PET_SKILL_PRESENTATIONS[pet.id];
  const hintState = hintStateForGame(game, petMeta);
  const hintsRemaining = game.hintUsed ? 0 : 1;
  const hintCaption = hintCaptionForState(game, hintState, presentation.actionCaption);
  const hintLabel = presentation.skillName;
  const availabilityText = hintState === 'available' ? '剩余1次' : `不可用，${hintCaption}`;
  return {
    hasPet: true,
    petId: pet.id,
    skillKind: presentation.kind,
    petImage: petImageOf(pet.id),
    hintState,
    hintDisabled: hintState !== 'available',
    hintsRemaining,
    hintCaption,
    hintChargeText: HINT_ENERGY_COST_TEXT,
    hintLabel,
    hintAriaLabel: `${pet.name}技能${hintLabel}，${availabilityText}，${HINT_ENERGY_COST_TEXT}`,
    resetLabel: '重开',
    compact,
  };
}

// ==================== 卡片五态与配对进度 ====================

/**
 * 失配反馈中的卡 id：两张已翻开且选中但符号不同（resolveMismatch 前的窗口）。
 * 与 selectCard 的语义保持一致：配对成功时 selectedIds 已被清空，不会误报。
 */
export function mismatchedSelectedIds(game: GameState): readonly string[] {
  if (game.selectedIds.length !== 2) {
    return [];
  }
  const [firstId, secondId] = game.selectedIds as [string, string];
  const first = game.cards.find((card) => card.id === firstId);
  const second = game.cards.find((card) => card.id === secondId);
  if (
    first === undefined ||
    second === undefined ||
    !first.isFlipped ||
    !second.isFlipped ||
    first.symbol === second.symbol
  ) {
    return [];
  }
  return [firstId, secondId];
}

/** 棋盘技能 VM：三种可判别结构；候选与方向都不携带 partnerId。 */
export function buildBoardSkillViewModel(game: GameState): BoardSkillViewModel {
  const effect = game.skillEffect;
  if (effect === null) {
    return { kind: 'none', petId: '', anchorId: '' };
  }
  switch (effect.kind) {
    case 'candidates':
      return {
        kind: 'candidates',
        petId: effect.petId,
        anchorId: effect.anchorId,
        candidateIds: [...effect.candidateIds],
        label: `蒲瞳候选区域，${effect.candidateIds.length} 张背面卡`,
      };
    case 'direction':
      return {
        kind: 'direction',
        petId: effect.petId,
        anchorId: effect.anchorId,
        direction: effect.direction,
        directionLabel: effect.directionLabel,
        arrow: effect.arrow,
        rowDelta: effect.rowDelta,
        columnDelta: effect.columnDelta,
        footprintCount: effect.footprintCount,
        footprints: Array.from({ length: effect.footprintCount }, (_, index) => index + 1),
        label: `逗号尾罗盘，${effect.directionLabel}，${effect.footprintCount} 枚脚印`,
      };
    case 'reveal':
      return {
        kind: 'reveal',
        petId: effect.petId,
        anchorId: effect.anchorId,
        partnerId: effect.partnerId,
        revealedIds: [...effect.revealedIds],
        label: '团翼仔精准照亮一对',
      };
  }
}

/** 卡片 plain VM 列表：基础五态 + 三宠各自独立的技能态。 */
export function buildCardViewModels(game: GameState): readonly CardViewModel[] {
  const mismatchIds = mismatchedSelectedIds(game);
  const isPreviewPhase = game.status === 'preview';
  return game.cards.map((card) => {
    const selected = game.selectedIds.includes(card.id);
    const matched = card.isMatched;
    const effect = game.skillEffect;
    const candidate =
      effect?.kind === 'candidates' && effect.candidateIds.includes(card.id);
    const directionAnchor =
      effect?.kind === 'direction' && effect.anchorId === card.id;
    const precise =
      effect?.kind === 'reveal' && effect.revealedIds.includes(card.id);
    const skillAnchor = effect !== null && effect.anchorId === card.id;
    // 旧 useHint 才进入通用 hint 态；三宠分别进入 candidate/direction/precise。
    const hint = effect === null && game.hintIds.includes(card.id);
    // 候选卡即使面对脏数据也强制保持背面，绝不因区域高亮泄露牌面。
    const faceUp = candidate ? false : card.isFlipped || matched;
    return {
      id: card.id,
      symbol: card.symbol,
      image: symbolImage(card.symbol) ?? '',
      faceUp,
      selected,
      mismatch: mismatchIds.includes(card.id),
      matched,
      hint,
      preview: isPreviewPhase && faceUp && !matched,
      candidate,
      directionAnchor,
      precise,
      skillAnchor,
    };
  });
}

/** 配对进度 VM：文本 + 进度点。 */
export function buildMatchProgress(game: GameState): MatchProgressProperties {
  const totalPairs = game.cards.length / 2;
  const matchedPairs = game.cards.filter((card) => card.isMatched).length / 2;
  return {
    matchedPairs,
    totalPairs,
    progressText: `${matchedPairs} / ${totalPairs} 对共鸣`,
    pips: Array.from({ length: totalPairs }, (_, index) => index < matchedPairs),
  };
}

/** 棋盘是否可点（页面 locked 取反：非 playing / 已双选 / 提示展示中锁定）。 */
export function isBoardInteractive(game: GameState): boolean {
  return (
    game.status === 'playing' &&
    game.selectedIds.length < 2 &&
    game.hintIds.length === 0 &&
    game.skillEffect === null
  );
}

/** memory-board properties：卡片 + 行列 + 进度 + rpx 布局。 */
export function buildMemoryBoard(
  game: GameState,
  layoutRpx: GameLayout,
  phase: SkillPhase = 'active',
): MemoryBoardProperties {
  const visibleGame = gameForSkillPhase(game, phase);
  const skillPresentation = getSkillPresentation(
    phase === 'active' ? game.skillEffect?.petId ?? null : null,
    phase,
  );
  return {
    cards: buildCardViewModels(visibleGame),
    rows: layoutRpx.rows,
    columns: layoutRpx.columns,
    // 交互仍看真实 effect：casting 只是藏起展示，绝不能提前解锁棋盘。
    interactive: isBoardInteractive(game),
    progress: buildMatchProgress(game),
    skill: buildBoardSkillViewModel(visibleGame),
    phase: skillPresentation.phase,
    boardTheme: skillPresentation.boardTheme,
    staticBoardTheme: skillPresentation.staticFallback.boardTheme,
    layoutRpx,
  };
}

// ==================== 10 关选关弹层 ====================

/** 每关最佳记录（步数/用时）；键 = 关卡号，无记录为缺项。 */
export type LevelBestRecords = Partial<Record<LevelId, BestScore>>;

/** level-select-dialog properties：10 关 + 总星光 + 锁关。 */
export function buildLevelSelectViewModel(
  progress: ChallengeProgress,
  bestScores: LevelBestScores,
  bestRecords: LevelBestRecords,
  activeLevel: LevelId,
  layoutRpx: GameLayout,
  visible: boolean = false,
): LevelSelectDialogProperties {
  const levels: LevelItemViewModel[] = LEVEL_CONFIGS.map((config) => {
    const bestScore = getLevelBestScore(bestScores, config.level);
    const record = bestRecords[config.level];
    return {
      level: config.level,
      label: config.label,
      islandName: LEVEL_ISLAND_NAMES[config.level],
      pairCount: config.pairCount,
      timeLimitText: `${config.timeLimitSeconds} 秒`,
      locked: !isLevelUnlocked(progress, config.level),
      active: config.level === activeLevel,
      bestScoreText: bestScore === null ? '暂无' : String(bestScore),
      bestRecordText: record === undefined ? '尚未抵达' : formatBestRecord(record),
    };
  });
  const unlockedCount = levels.filter((item) => !item.locked).length;
  const totalStarlight = totalBestScore(bestScores);
  return {
    visible,
    levels,
    activeLevel,
    unlockedCount,
    progressText: `已抵达 ${unlockedCount} / ${LEVEL_COUNT}`,
    totalStarlight,
    totalStarlightText: formatStarlight(totalStarlight),
    layoutRpx,
  };
}

// ==================== 胜负结算 ====================

/** 本局用时（秒）：限时 − 剩余；旧局自身无限时则回退关卡配置口径。 */
export function elapsedSecondsOfGame(game: GameState, config: LevelConfig): number {
  const timeLimit = game.timeLimitSeconds ?? config.timeLimitSeconds;
  const remaining = game.remainingSeconds;
  if (remaining === null) {
    return 0;
  }
  return Math.max(0, timeLimit - remaining);
}

/** 结算标题：胜「浮岛共鸣！」；败按失败原因。 */
export function resultTitleForGame(game: GameState): string {
  if (game.status === 'won') {
    return '浮岛共鸣！';
  }
  if (game.status === 'lost') {
    return game.failureReason === 'moves' ? '步数用完啦' : '时间溜走了';
  }
  return '';
}

/** result-dialog properties：紧凑胜负结算（标题 / 星级 / 战绩 / 操作）。 */
export function buildResultViewModel(
  game: GameState,
  config: LevelConfig,
  layoutRpx: GameLayout,
  visible: boolean = true,
): ResultDialogProperties {
  const won = game.status === 'won';
  const elapsed = elapsedSecondsOfGame(game, config);
  const finalScore = calculateFinalScore(game) ?? 0;
  const stars = won ? calculateStars(game, elapsed) : 0;
  const stats: ResultStatViewModel[] = [
    { label: '积分', value: String(game.score) },
    { label: '用时', value: formatTime(elapsed) },
    { label: '步数', value: `${game.moves} / ${config.moveLimit}` },
    { label: '最高连击', value: `×${game.maxStreak}` },
  ];
  return {
    visible,
    won,
    title: resultTitleForGame(game),
    subtitle: won
      ? '这座浮岛的记忆被点亮了'
      : game.status === 'lost'
        ? '蒲瞳陪你再来一次'
        : '',
    stars,
    finalScore,
    finalScoreText: formatStarlight(finalScore),
    stats,
    hasNext: won && config.level < LEVEL_COUNT,
    layoutRpx,
  };
}

// ==================== 宠物图鉴数据 VM（不含布局） ====================

/**
 * 宠物图鉴 properties：碎片余额 + 三只宠物的不足 / 可兑换 / 已拥有 / 已携带 /
 * 未来状态。纯数据 VM——状态带文字（statusText）与 aria 整句（ariaLabel），
 * 不只靠颜色区分；布局 / 关闭热区 / 兑换确认由 pet-collection-dialog 后续卡承担。
 * 状态规则（与 utils/pets redeemPet 守卫同源）：
 * - future 宠物恒为 future（目录标记，禁止兑换）；
 * - 已拥有：携带中 → carried，否则 owned；
 * - 未拥有：碎片足额且已通关前置关（unlockedLevel > requiredCompletedLevel）
 *   → redeemable，否则 insufficient（文字区分碎片不足 / 前置关未达标）。
 */
export function buildPetCollectionViewModel(
  petMeta: PetMeta,
  unlockedLevel: number,
): PetCollectionViewModel {
  const pets: PetCollectionItemViewModel[] = PET_CATALOG.map((definition) => {
    const owned = petMeta.ownedPetIds.includes(definition.id);
    const carried = owned && petMeta.activePetId === definition.id;
    let status: PetCollectionItemStatus;
    let statusText: string;
    if (definition.availability === 'future') {
      status = 'future';
      statusText = PET_COLLECTION_STATUS_TEXTS.future;
    } else if (carried) {
      status = 'carried';
      statusText = PET_COLLECTION_STATUS_TEXTS.carried;
    } else if (owned) {
      status = 'owned';
      statusText = PET_COLLECTION_STATUS_TEXTS.owned;
    } else if (
      petMeta.fragments >= definition.fragmentCost &&
      unlockedLevel > definition.requiredCompletedLevel
    ) {
      status = 'redeemable';
      statusText = PET_COLLECTION_STATUS_TEXTS.redeemable;
    } else {
      status = 'insufficient';
      statusText =
        petMeta.fragments < definition.fragmentCost
          ? PET_COLLECTION_STATUS_TEXTS.insufficient
          : `需先通关第 ${definition.requiredCompletedLevel} 关`;
    }
    return {
      petId: definition.id,
      name: definition.name,
      status,
      statusText,
      ariaLabel: `${definition.name}，${statusText}，兑换价 ${definition.fragmentCost} 碎片，需先通关第 ${definition.requiredCompletedLevel} 关`,
      fragmentCost: definition.fragmentCost,
      fragmentCostText: `${definition.fragmentCost} 碎片`,
      requiredCompletedLevel: definition.requiredCompletedLevel,
      carried,
      image: petImageOf(definition.id),
    };
  });
  return {
    fragments: petMeta.fragments,
    fragmentsText: formatStarlight(petMeta.fragments),
    pets,
  };
}

// ==================== 关间营地 VM（奖励摘要 / 营地 properties） ====================
// 营地复用 pet-collection-dialog 的图鉴数据 VM 与结识文案；本节只补齐营地
// 专属纯数据：奖励摘要文本与营地标题/CTA。首通与最佳奖励一律由页面调用
// utils/pets applyLevelReward 计算后传入——营地 VM 只做格式化，不自行结算。

/** 营地眉题（与图鉴「MEMORY PETS」同族的英文眉题）。 */
export const CAMP_EYEBROW_TEXT = 'MEMORY CAMP';

/** 营地标题。 */
export const CAMP_TITLE_TEXT = '共鸣营地';

/** 营地继续 CTA 文案（与 result-dialog「下一关」同语义，营地口径更长）。 */
export const CAMP_CONTINUE_TEXT = '继续下一关';

/** 局中只读提示：明示通关后操作，绝不暗示局中换宠。 */
export const PET_READONLY_HINT_TEXT = '对局进行中 · 结识与携带通关后开放';

/** 营地奖励摘要的页面输入（与 utils/pets LevelRewardResult 字段同形）。 */
export interface CampRewardInput {
  /** 本局是否通关。 */
  readonly won: boolean;
  /** 本局关卡号。 */
  readonly level: number;
  /** 本局获得的记忆碎片数。 */
  readonly awardedFragments: number;
  /** 是否首通奖励（页面已裁决）。 */
  readonly firstClear: boolean;
  /** 是否刷新最佳奖励（页面已裁决）。 */
  readonly bestScoreRewarded: boolean;
}

/**
 * 奖励摘要 plain VM：只把页面已计算的奖励结果格式化为单行文案与 aria 整句。
 * 输入零奖励 / 未通关时给明确的「无新奖励」口径，不伪造数字。
 */
export function buildCampRewardViewModel(input: CampRewardInput): CampRewardViewModel {
  if (!input.won) {
    return {
      summaryText: '本局未通关 · 暂无新奖励',
      ariaLabel: '本局未通关，暂无新奖励',
    };
  }
  if (input.firstClear) {
    return {
      summaryText: `本局奖励：首通 +${input.awardedFragments} 记忆碎片`,
      ariaLabel: `本局奖励，首次通关第 ${input.level} 关，获得 ${input.awardedFragments} 记忆碎片`,
    };
  }
  if (input.bestScoreRewarded) {
    return {
      summaryText: `本局奖励：刷新最佳 +${input.awardedFragments} 记忆碎片`,
      ariaLabel: `本局奖励，第 ${input.level} 关刷新最佳成绩，获得 ${input.awardedFragments} 记忆碎片`,
    };
  }
  return {
    summaryText: '本局奖励：无新碎片',
    ariaLabel: '本局奖励，无新碎片',
  };
}

/**
 * 关间营地 properties：标题 / 眉题 / 奖励摘要 / 继续下一关 CTA。
 * hasNext 与 result-dialog 同口径（胜且未到第 10 关），由页面传入。
 */
export function buildPetCollectionCampProperties(
  rewardInput: CampRewardInput,
  hasNext: boolean,
): PetCollectionCampProperties {
  return {
    eyebrow: CAMP_EYEBROW_TEXT,
    title: CAMP_TITLE_TEXT,
    reward: buildCampRewardViewModel(rewardInput),
    hasNext,
    continueLabel: CAMP_CONTINUE_TEXT,
    continueAriaLabel: hasNext
      ? '继续下一关，带着当前伙伴出发'
      : '已是最后一关，返回营地关闭',
  };
}

import type { LevelConfig, LevelId } from './challenge';
import type {
  FootprintDirection,
  FootprintTruth,
  FootprintVM,
} from './footprints';

export const DEFAULT_SYMBOLS: readonly string[] = [
  '🍎',
  '🍐',
  '🍊',
  '🍋',
  '🍌',
  '🍉',
  '🍇',
  '🍓',
];

// 难度建局用的图案池：前 8 项与 DEFAULT_SYMBOLS 完全一致（standard 局沿用旧版水果），
// 追加的水果供 hard 等更大盘面取用。
export const SYMBOL_POOL: readonly string[] = [
  ...DEFAULT_SYMBOLS,
  '🍍',
  '🥝',
  '🍒',
  '🥭',
  '🍑',
  '🥥',
  '🫐',
];

export type DifficultyId = 'easy' | 'standard' | 'hard';

export interface DifficultyConfig {
  id: DifficultyId;
  label: string;
  rows: number;
  columns: number;
  pairCount: number;
}

export const DIFFICULTY_CONFIGS: Readonly<Record<DifficultyId, DifficultyConfig>> = {
  easy: { id: 'easy', label: '简单', rows: 3, columns: 4, pairCount: 6 },
  standard: { id: 'standard', label: '标准', rows: 4, columns: 4, pairCount: 8 },
  hard: { id: 'hard', label: '困难', rows: 4, columns: 5, pairCount: 10 },
};

// 页面渲染难度切换用的有序清单。
export const DIFFICULTY_LIST: readonly DifficultyConfig[] = [
  DIFFICULTY_CONFIGS.easy,
  DIFFICULTY_CONFIGS.standard,
  DIFFICULTY_CONFIGS.hard,
];

export const DEFAULT_DIFFICULTY: DifficultyId = 'standard';

function requireDifficultyConfig(difficulty: DifficultyId): DifficultyConfig {
  if (
    difficulty !== 'easy' &&
    difficulty !== 'standard' &&
    difficulty !== 'hard'
  ) {
    throw new Error(`Unknown difficulty: ${String(difficulty)}`);
  }
  return DIFFICULTY_CONFIGS[difficulty];
}

export interface Card {
  id: string;
  symbol: string;
  isFlipped: boolean;
  isMatched: boolean;
}

export type GameStatus = 'ready' | 'preview' | 'playing' | 'won' | 'lost';
export type FailureReason = 'time' | 'moves';

export type PetSkillDirection = FootprintDirection;

interface PetSkillEffectBase {
  /** 首翻后保持选中的锚点卡。 */
  anchorId: string;
}

/** 蒲瞳：只给出背面候选集合，不标识其中哪张是 partner。 */
export interface CandidatePetSkillEffect extends PetSkillEffectBase {
  petId: 'pu-tong';
  kind: 'candidates';
  candidateIds: string[];
}

/** 逗号尾：公开方向/真假足迹 VM 与宿主持有的真相快照，不改普通配对规则。 */
export interface DirectionPetSkillEffect extends PetSkillEffectBase {
  petId: 'dou-hao-wei';
  kind: 'direction';
  direction: PetSkillDirection;
  directionLabel: string;
  arrow: string;
  rowDelta: number;
  columnDelta: number;
  footprintCount: number;
  /** 可公开渲染的共享 VM；旧夹具缺省时渲染器走单路径兼容回退。 */
  footprints?: FootprintVM;
  /** 仅宿主持有：绝不并入 footprints 或揭示前公开 overlay。 */
  footprintTruth?: FootprintTruth;
}

/** 团翼仔：精准揭示一对；清理时只盖回本次临时翻开的卡。 */
export interface RevealPetSkillEffect extends PetSkillEffectBase {
  petId: 'tuan-yi-zai';
  kind: 'reveal';
  partnerId: string;
  revealedIds: [string, string];
  temporaryFlipIds: string[];
}

export type PetSkillEffect =
  | CandidatePetSkillEffect
  | DirectionPetSkillEffect
  | RevealPetSkillEffect;

export interface GameState {
  cards: Card[];
  /** 当前棋盘列数，供相对方向计算；挑战局直接复制 LevelConfig.columns。 */
  columns: number;
  selectedIds: string[];
  moves: number;
  status: GameStatus;
  /** 本局当前连击（连续匹配）次数：失配清零，重开归零。 */
  currentStreak: number;
  /** 本局出现过的最高连击。 */
  maxStreak: number;
  /** 每局一次的宠物技能是否已用掉；旧提示适配层共用此标记。 */
  hintUsed: boolean;
  /** 技能展示涉及的卡 id：候选集、方向锚点或精准揭示对；亦用于锁定棋盘。 */
  hintIds: string[];
  /** 当前宠物技能效果；null 表示无技能展示，重新建局天然归零。 */
  skillEffect: PetSkillEffect | null;
  /** 本局共鸣能量：每局建局为 1，成功使用技能消耗 1 点，不跨局累积。 */
  resonanceEnergy: number;
  /** 挑战关卡；旧版自定义/兼容建局为 null。 */
  level: LevelId | null;
  /** 挑战限时与剩余秒数；null 表示旧版不限时。 */
  timeLimitSeconds: number | null;
  remainingSeconds: number | null;
  /** 挑战限步；null 表示旧版不限步。 */
  moveLimit: number | null;
  /** 实时积分：配对加分，永不为负；提示消耗共鸣能量，不再扣分。 */
  score: number;
  /** 失败原因；仅 lost 状态非空。 */
  failureReason: FailureReason | null;
}

export interface BestScore {
  moves: number;
  seconds: number;
}

export function createGame(
  symbols: readonly string[] = DEFAULT_SYMBOLS,
  random: () => number = Math.random,
): GameState {
  if (symbols.length === 0) {
    throw new Error('At least one symbol is required');
  }

  const cards: Card[] = [];
  for (let symbolIndex = 0; symbolIndex < symbols.length; symbolIndex += 1) {
    const symbol = symbols[symbolIndex]!;
    for (let copy = 0; copy < 2; copy += 1) {
      cards.push({
        id: `card-${symbolIndex * 2 + copy}`,
        symbol,
        isFlipped: false,
        isMatched: false,
      });
    }
  }

  // Fisher-Yates 洗牌，只修改本次新建的局部数组。
  for (let index = cards.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    const current = cards[index]!;
    cards[index] = cards[swapIndex]!;
    cards[swapIndex] = current;
  }

  return {
    cards,
    // 旧版自定义建局没有显式行列配置，采用最接近正方形的列数；挑战局随后覆写。
    columns: Math.ceil(Math.sqrt(cards.length)),
    selectedIds: [],
    moves: 0,
    status: 'ready',
    currentStreak: 0,
    maxStreak: 0,
    hintUsed: false,
    hintIds: [],
    skillEffect: null,
    resonanceEnergy: 1,
    level: null,
    timeLimitSeconds: null,
    remainingSeconds: null,
    moveLimit: null,
    score: 0,
    failureReason: null,
  };
}

function requireValidLevelConfig(config: LevelConfig): void {
  if (
    !Number.isInteger(config.pairCount) ||
    config.pairCount <= 0 ||
    config.rows * config.columns !== config.pairCount * 2 ||
    !Number.isInteger(config.timeLimitSeconds) ||
    config.timeLimitSeconds <= 0 ||
    !Number.isInteger(config.moveLimit) ||
    config.moveLimit <= 0 ||
    !Number.isInteger(config.previewSeconds) ||
    config.previewSeconds < 0
  ) {
    throw new Error('Invalid level config');
  }
  if (SYMBOL_POOL.length < config.pairCount) {
    throw new Error('SYMBOL_POOL does not have enough symbols for this level');
  }
}

/** 按挑战关卡建局：初始全牌可见，预览期间不计时、不计步。 */
export function createGameForLevel(
  config: LevelConfig,
  random: () => number = Math.random,
): GameState {
  requireValidLevelConfig(config);
  const game = createGame(SYMBOL_POOL.slice(0, config.pairCount), random);
  return {
    ...game,
    cards: game.cards.map((card) => ({ ...card, isFlipped: true })),
    status: 'preview',
    columns: config.columns,
    level: config.level,
    timeLimitSeconds: config.timeLimitSeconds,
    remainingSeconds: config.timeLimitSeconds,
    moveLimit: config.moveLimit,
  };
}

// 旧三档对应第 4/5/6 关。配置在本文件镜像，避免 game ↔ challenge 运行时循环依赖。
const LEGACY_LEVEL_CONFIGS: Readonly<Record<DifficultyId, LevelConfig>> = {
  easy: { level: 4, label: '第 4 关', rows: 3, columns: 4, pairCount: 6, timeLimitSeconds: 70, moveLimit: 15, previewSeconds: 4 },
  standard: { level: 5, label: '第 5 关', rows: 4, columns: 4, pairCount: 8, timeLimitSeconds: 90, moveLimit: 20, previewSeconds: 5 },
  hard: { level: 6, label: '第 6 关', rows: 4, columns: 5, pairCount: 10, timeLimitSeconds: 110, moveLimit: 25, previewSeconds: 6 },
};

export function createGameForDifficulty(
  difficulty: DifficultyId = DEFAULT_DIFFICULTY,
  random: () => number = Math.random,
): GameState {
  requireDifficultyConfig(difficulty);
  return createGameForLevel(LEGACY_LEVEL_CONFIGS[difficulty], random);
}

/** 结束全牌预览并进入正式计时/计步阶段；非 preview 状态原样返回。 */
export function endPreview(state: GameState): GameState {
  if (state.status !== 'preview') {
    return state;
  }
  return {
    ...state,
    cards: state.cards.map((card) =>
      !card.isMatched && card.isFlipped ? { ...card, isFlipped: false } : card,
    ),
    selectedIds: [],
    hintIds: [],
    skillEffect: null,
    status: 'playing',
  };
}

export function selectCard(state: GameState, id: string): GameState {
  const card = state.cards.find((candidate) => candidate.id === id);
  if (
    (state.status !== 'ready' && state.status !== 'playing') ||
    (state.moveLimit !== null && state.moves >= state.moveLimit) ||
    state.selectedIds.length >= 2 ||
    state.hintIds.length > 0 ||
    state.skillEffect !== null ||
    card === undefined ||
    card.isFlipped ||
    card.isMatched
  ) {
    return state;
  }

  if (state.selectedIds.length === 0) {
    return {
      ...state,
      cards: state.cards.map((candidate) =>
        candidate.id === id ? { ...candidate, isFlipped: true } : candidate,
      ),
      selectedIds: [id],
      status: 'playing',
    };
  }

  const firstId = state.selectedIds[0]!;
  const firstCard = state.cards.find((candidate) => candidate.id === firstId);
  if (firstCard === undefined || firstCard.id === card.id) {
    return state;
  }

  const moves = state.moves + 1;
  if (firstCard.symbol === card.symbol) {
    const cards = state.cards.map((candidate) =>
      candidate.id === firstId || candidate.id === id
        ? { ...candidate, isFlipped: true, isMatched: true }
        : candidate,
    );
    const currentStreak = state.currentStreak + 1;
    const isWon = cards.every((candidate) => candidate.isMatched);
    const isMoveLimitReached =
      state.moveLimit !== null && moves >= state.moveLimit;

    return {
      ...state,
      cards,
      selectedIds: [],
      moves,
      currentStreak,
      maxStreak: Math.max(state.maxStreak, currentStreak),
      // 第 N 次连续配对固定得 100 + 25 × (N - 1)。
      score: state.score + 100 + 25 * state.currentStreak,
      // 最后一步先判全部配对，won 优先于步数耗尽。
      status: isWon ? 'won' : isMoveLimitReached ? 'lost' : 'playing',
      failureReason: !isWon && isMoveLimitReached ? 'moves' : null,
    };
  }

  const isMoveLimitReached =
    state.moveLimit !== null && moves >= state.moveLimit;
  return {
    ...state,
    cards: state.cards.map((candidate) =>
      candidate.id === id ? { ...candidate, isFlipped: true } : candidate,
    ),
    selectedIds: [firstId, id],
    moves,
    currentStreak: 0,
    status: isMoveLimitReached ? 'lost' : 'playing',
    failureReason: isMoveLimitReached ? 'moves' : null,
  };
}

export function resolveMismatch(state: GameState): GameState {
  if (
    (state.status !== 'ready' && state.status !== 'playing') ||
    state.selectedIds.length !== 2
  ) {
    return state;
  }

  const firstId = state.selectedIds[0]!;
  const secondId = state.selectedIds[1]!;
  const firstCard = state.cards.find((candidate) => candidate.id === firstId);
  const secondCard = state.cards.find((candidate) => candidate.id === secondId);
  if (
    firstCard === undefined ||
    secondCard === undefined ||
    firstCard.symbol === secondCard.symbol
  ) {
    return state;
  }

  return {
    ...state,
    cards: state.cards.map((candidate) =>
      candidate.id === firstId || candidate.id === secondId
        ? { ...candidate, isFlipped: false }
        : candidate,
    ),
    selectedIds: [],
  };
}

/**
 * 旧通用提示的兼容适配层，仅供既有组件/页面回归夹具使用。
 * 三宠真实分派位于 pet-skills.ts，不得通过换名调用本函数冒充独立技能。
 */
export function useHint(state: GameState): GameState {
  if (
    (state.status !== 'ready' && state.status !== 'playing') ||
    state.selectedIds.length > 0 ||
    state.hintIds.length > 0 ||
    state.skillEffect !== null ||
    state.hintUsed ||
    state.resonanceEnergy <= 0
  ) {
    return state;
  }

  const firstIndex = state.cards.findIndex((candidate) => !candidate.isMatched);
  if (firstIndex === -1) {
    return state;
  }
  const first = state.cards[firstIndex]!;
  const partner = state.cards.find(
    (candidate) =>
      !candidate.isMatched &&
      candidate.id !== first.id &&
      candidate.symbol === first.symbol,
  );
  if (partner === undefined) {
    return state;
  }

  // 按当前 cards 顺序取第一对未匹配卡：翻开并记录，不加步数、不动连击。
  const hintIds = [first.id, partner.id];
  return {
    ...state,
    cards: state.cards.map((candidate) =>
      hintIds.includes(candidate.id)
        ? { ...candidate, isFlipped: true }
        : candidate,
    ),
    hintIds,
    hintUsed: true,
    // 消耗 1 点共鸣能量；星光（score）成绩保持不变。
    resonanceEnergy: state.resonanceEnergy - 1,
    // ready 时提示同样视作开局：转为 playing。
    status: 'playing',
  };
}

/** 清理当前技能效果；首卡选择与普通失配选择均不由本函数修改。 */
export function resolvePetSkill(state: GameState): GameState {
  const effect = state.skillEffect;
  if (
    (state.hintIds.length === 0 && effect === null) ||
    state.status === 'preview' ||
    state.status === 'won' ||
    state.status === 'lost'
  ) {
    return state;
  }

  // 旧适配层没有 effect，沿用 hintIds；真实技能中只有团翼仔记录临时翻牌。
  const temporaryFlipIds =
    effect === null
      ? state.hintIds
      : effect.kind === 'reveal'
        ? effect.temporaryFlipIds
        : [];
  const cards = temporaryFlipIds.length === 0
    ? state.cards
    : state.cards.map((candidate) =>
        temporaryFlipIds.includes(candidate.id) && !candidate.isMatched
          ? { ...candidate, isFlipped: false }
          : candidate,
      );

  return {
    ...state,
    cards,
    hintIds: [],
    skillEffect: null,
  };
}

/** 旧名称保留为统一技能清理入口的兼容别名。 */
export function resolveHint(state: GameState): GameState {
  return resolvePetSkill(state);
}

/** 倒计时纯函数：仅在 playing 扣秒；到 0 未胜则 lost，won/lost 的旧回调无效。 */
export function tickCountdown(
  state: GameState,
  elapsedSeconds: number = 1,
): GameState {
  if (state.status !== 'playing' || state.remainingSeconds === null) {
    return state;
  }
  const elapsed =
    Number.isFinite(elapsedSeconds) && elapsedSeconds > 0
      ? Math.floor(elapsedSeconds)
      : 0;
  const remainingSeconds = Math.max(0, state.remainingSeconds - elapsed);
  if (remainingSeconds === state.remainingSeconds && remainingSeconds > 0) {
    return state;
  }
  if (remainingSeconds > 0) {
    return { ...state, remainingSeconds };
  }
  return {
    ...state,
    remainingSeconds: 0,
    status: 'lost',
    failureReason: 'time',
  };
}

/** 剩余步数；旧版不限步返回 null。 */
export function remainingMoves(state: GameState): number | null {
  return state.moveLimit === null
    ? null
    : Math.max(0, state.moveLimit - state.moves);
}

/** 通关总分；preview/ready/playing/lost 均不生成可保存成绩。 */
export function calculateFinalScore(state: GameState): number | null {
  if (state.status !== 'won') {
    return null;
  }
  const timeBonus = Math.max(0, state.remainingSeconds ?? 0) * 5;
  const moveBonus = (remainingMoves(state) ?? 0) * 20;
  return Math.max(0, state.score + timeBonus + moveBonus);
}

export function calculateStars(state: GameState, seconds: number): 1 | 2 | 3 {
  if (state.status !== 'won') {
    throw new Error('Stars can only be calculated after the game is won');
  }

  const pairCount = state.cards.length / 2;
  if (state.moves <= Math.ceil(1.5 * pairCount) && seconds <= 8 * pairCount) {
    return 3;
  }
  if (state.moves <= 2 * pairCount && seconds <= 15 * pairCount) {
    return 2;
  }
  return 1;
}

function padTwoDigits(value: number): string {
  return value < 10 ? `0${value}` : `${value}`;
}

export function formatTime(totalSeconds: number): string {
  const normalizedSeconds =
    Number.isFinite(totalSeconds) && totalSeconds > 0
      ? Math.floor(totalSeconds)
      : 0;
  const minutes = Math.floor(normalizedSeconds / 60);
  const seconds = normalizedSeconds % 60;
  return `${padTwoDigits(minutes)}:${padTwoDigits(seconds)}`;
}

export function isBetterScore(
  candidate: BestScore,
  current?: BestScore | null,
): boolean {
  if (current === undefined || current === null) {
    return true;
  }
  if (candidate.moves !== current.moves) {
    return candidate.moves < current.moves;
  }
  return candidate.seconds < current.seconds;
}

export function parseBestScore(value: unknown): BestScore | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }

  const { moves, seconds } = value as Record<string, unknown>;
  if (
    typeof moves !== 'number' ||
    !Number.isInteger(moves) ||
    moves <= 0 ||
    typeof seconds !== 'number' ||
    !Number.isInteger(seconds) ||
    seconds < 0
  ) {
    return null;
  }

  return { moves, seconds };
}

// 旧版（v1）标准难度成绩的存储 key，供页面把历史成绩迁移到 v2 分难度 key。
export const LEGACY_BEST_SCORE_KEY = 'memory-match:best:v1';

export function bestScoreKey(difficulty: DifficultyId): string {
  requireDifficultyConfig(difficulty);
  return `memory-match:best:v2:${difficulty}`;
}

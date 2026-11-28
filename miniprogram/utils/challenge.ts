import {
  LEGACY_BEST_SCORE_KEY,
  bestScoreKey,
  type DifficultyId,
} from './game';

// ==================== 关卡配置 ====================

/** 挑战模式关卡总数。 */
export const LEVEL_COUNT = 10;

/** 合法关卡号：1~10。 */
export type LevelId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export interface LevelConfig {
  readonly level: LevelId;
  readonly label: string;
  /** 盘面行数。 */
  readonly rows: number;
  /** 盘面列数（不超过 5）。 */
  readonly columns: number;
  /** 图案对数，满足 rows × columns === pairCount × 2。 */
  readonly pairCount: number;
  /** 限时（秒），超时判负。 */
  readonly timeLimitSeconds: number;
  /** 限步，步数耗尽未通关判负。 */
  readonly moveLimit: number;
  /** 开局预览（秒），预览结束后才计时/计步。 */
  readonly previewSeconds: number;
}

/** 1~10 关有序配置，数组下标 = level - 1。 */
export const LEVEL_CONFIGS: readonly LevelConfig[] = [
  { level: 1, label: '第 1 关', rows: 2, columns: 2, pairCount: 2, timeLimitSeconds: 30, moveLimit: 6, previewSeconds: 2 },
  { level: 2, label: '第 2 关', rows: 2, columns: 3, pairCount: 3, timeLimitSeconds: 40, moveLimit: 8, previewSeconds: 3 },
  { level: 3, label: '第 3 关', rows: 2, columns: 4, pairCount: 4, timeLimitSeconds: 50, moveLimit: 10, previewSeconds: 3 },
  { level: 4, label: '第 4 关', rows: 3, columns: 4, pairCount: 6, timeLimitSeconds: 70, moveLimit: 15, previewSeconds: 4 },
  { level: 5, label: '第 5 关', rows: 4, columns: 4, pairCount: 8, timeLimitSeconds: 90, moveLimit: 20, previewSeconds: 5 },
  { level: 6, label: '第 6 关', rows: 4, columns: 5, pairCount: 10, timeLimitSeconds: 110, moveLimit: 25, previewSeconds: 6 },
  { level: 7, label: '第 7 关', rows: 5, columns: 4, pairCount: 10, timeLimitSeconds: 100, moveLimit: 22, previewSeconds: 5 },
  { level: 8, label: '第 8 关', rows: 6, columns: 4, pairCount: 12, timeLimitSeconds: 130, moveLimit: 30, previewSeconds: 6 },
  { level: 9, label: '第 9 关', rows: 6, columns: 5, pairCount: 15, timeLimitSeconds: 160, moveLimit: 38, previewSeconds: 8 },
  { level: 10, label: '第 10 关', rows: 6, columns: 5, pairCount: 15, timeLimitSeconds: 145, moveLimit: 34, previewSeconds: 7 },
];

/** 判断 value 是否为合法关卡号（1~10 的整数）。 */
export function isLevelId(value: unknown): value is LevelId {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= LEVEL_COUNT
  );
}

/** 按关卡号取配置；非法关卡号返回 null（安全回退，不抛错）。 */
export function getLevelConfig(level: number): LevelConfig | null {
  return isLevelId(level) ? LEVEL_CONFIGS[level - 1] : null;
}

/** 按关卡号取配置；非法关卡号抛错（供内部确定合法时使用）。 */
export function requireLevelConfig(level: number): LevelConfig {
  const config = getLevelConfig(level);
  if (config === null) {
    throw new Error(`Unknown challenge level: ${String(level)}`);
  }
  return config;
}

// ==================== 进度存档（逐关解锁） ====================

/** 新进度存档 key（与旧 best:v1 / best:v2:* 完全独立，互不影响）。 */
export const CHALLENGE_PROGRESS_KEY = 'memory-match:challenge:progress:v1';
/** 每关历史最高通关积分存档 key。 */
export const CHALLENGE_LEVEL_BEST_SCORES_KEY =
  'memory-match:challenge:levelBestScores:v1';

export interface ChallengeProgress {
  /** 当前最高已解锁关卡（1~10）；新档仅解锁第 1 关。 */
  readonly unlockedLevel: LevelId;
}

/** 新档进度：仅第 1 关解锁。 */
export function createChallengeProgress(): ChallengeProgress {
  return { unlockedLevel: 1 };
}

/** 关卡是否已解锁；非法关卡号一律视为未解锁。 */
export function isLevelUnlocked(
  progress: ChallengeProgress,
  level: number,
): boolean {
  return isLevelId(level) && level <= progress.unlockedLevel;
}

/**
 * 通关结算（纯函数，返回新进度，不修改入参）：
 * - 通关仅解锁「下一关」，不跳关；
 * - 已解锁的更高关卡不受低关重玩影响（不回退）；
 * - 第 10 关通关后不再解锁新关（不越界）；
 * - 非法关卡号 / 未解锁关卡：原样返回，不做任何变更。
 */
export function completeLevel(
  progress: ChallengeProgress,
  level: number,
): ChallengeProgress {
  if (!isLevelId(level) || level > progress.unlockedLevel) {
    return progress;
  }
  if (level === LEVEL_COUNT) {
    return progress;
  }
  const nextLevel = (level + 1) as LevelId;
  return nextLevel > progress.unlockedLevel
    ? { unlockedLevel: nextLevel }
    : progress;
}

/** 存储值统一解包：支持对象（wx storage 原生对象）与 JSON 字符串两种形态。 */
function unwrapStoredValue(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

function toPlainObject(value: unknown): Record<string, unknown> | null {
  const unwrapped = unwrapStoredValue(value);
  if (typeof unwrapped !== 'object' || unwrapped === null || Array.isArray(unwrapped)) {
    return null;
  }
  return unwrapped as Record<string, unknown>;
}

/**
 * 解析进度存档（安全回退）：
 * 非对象 / 非法 JSON / unlockedLevel 缺失或越界（0、11、小数、NaN、非数字）
 * 一律回退为新档（仅解锁第 1 关），绝不抛错。
 */
export function parseChallengeProgress(value: unknown): ChallengeProgress {
  const record = toPlainObject(value);
  if (record === null) {
    return createChallengeProgress();
  }
  const { unlockedLevel } = record;
  if (!isLevelId(unlockedLevel)) {
    return createChallengeProgress();
  }
  return { unlockedLevel };
}

/** 序列化进度存档（输出 JSON 字符串）；进度先经解析校验，损坏进度序列化后即新档。 */
export function serializeChallengeProgress(progress: ChallengeProgress): string {
  return JSON.stringify(parseChallengeProgress(progress));
}

// ==================== 每关最高积分 ====================

/** 每关历史最高通关积分：键为 1~10 的关卡号，值为正整数积分。 */
export type LevelBestScores = Readonly<Record<number, number>>;

/** 合法积分：正整数（NaN/Infinity/小数/0/负数均非法）。 */
export function isValidLevelScore(score: unknown): score is number {
  return (
    typeof score === 'number' &&
    Number.isInteger(score) &&
    score > 0 &&
    score < Number.MAX_SAFE_INTEGER
  );
}

/** 新档积分表：全部为空。 */
export function createLevelBestScores(): LevelBestScores {
  return {};
}

/** 读取某关历史最高积分；未通关或非法关卡号返回 null。 */
export function getLevelBestScore(
  bests: LevelBestScores,
  level: number,
): number | null {
  if (!isLevelId(level)) {
    return null;
  }
  const score: number | undefined = bests[level];
  return score !== undefined && isValidLevelScore(score) ? score : null;
}

/**
 * 结算一关的尝试结果（纯函数，返回新积分表，不修改入参）：
 * - 仅胜局（won === true）且积分合法时才可能写入；
 * - 只取历史最大值：低分 / 同分 / 失败 / 无效积分 / 非法关卡号均原样返回；
 * - 由此「重复低分或同分通关不累加」，总积分无法刷高。
 */
export function applyLevelResult(
  bests: LevelBestScores,
  level: number,
  score: number,
  won: boolean,
): LevelBestScores {
  if (!won || !isLevelId(level) || !isValidLevelScore(score)) {
    return bests;
  }
  const current: number | undefined = bests[level];
  if (current !== undefined && score <= current) {
    return bests;
  }
  return { ...bests, [level]: score };
}

/** 总积分 = 10 关各自历史最高积分之和（只统计合法关卡与合法分数）。 */
export function totalBestScore(bests: LevelBestScores): number {
  let sum = 0;
  for (let level = 1; level <= LEVEL_COUNT; level += 1) {
    const score = getLevelBestScore(bests, level);
    if (score !== null) {
      sum += score;
    }
  }
  return sum;
}

/**
 * 解析积分存档（逐项校验、安全降级）：
 * 非对象 / 非法 JSON 回退为空表；对象内非法关卡号（0、11、小数、非数字键）
 * 与非法分数（非正整数）逐项丢弃，只保留合法条目，绝不抛错。
 */
export function parseLevelBestScores(value: unknown): LevelBestScores {
  const record = toPlainObject(value);
  if (record === null) {
    return {};
  }
  const result: Record<number, number> = {};
  for (const [key, score] of Object.entries(record)) {
    const level = Number(key);
    if (isLevelId(level) && isValidLevelScore(score)) {
      result[level] = score;
    }
  }
  return result;
}

/** 序列化积分存档（输出 JSON 字符串）；仅写入 1~10 关的合法最高分。 */
export function serializeLevelBestScores(bests: LevelBestScores): string {
  const result: Record<number, number> = {};
  for (let level = 1; level <= LEVEL_COUNT; level += 1) {
    const score = getLevelBestScore(bests, level);
    if (score !== null) {
      result[level] = score;
    }
  }
  return JSON.stringify(result);
}

// ==================== 旧三档成绩对应关系（只读映射，不改旧 key） ====================

/** 旧三档难度对应的关卡号：easy→L4、standard→L5、hard→L6（盘面完全一致）。 */
export const LEGACY_DIFFICULTY_LEVEL_MAP: Readonly<Record<DifficultyId, LevelId>> = {
  easy: 4,
  standard: 5,
  hard: 6,
};

/** 旧难度对应到挑战模式的关卡号；非法难度抛错（与旧 requireDifficultyConfig 同语义）。 */
export function legacyLevelForDifficulty(difficulty: DifficultyId): LevelId {
  if (
    difficulty !== 'easy' &&
    difficulty !== 'standard' &&
    difficulty !== 'hard'
  ) {
    throw new Error(`Unknown difficulty: ${String(difficulty)}`);
  }
  return LEGACY_DIFFICULTY_LEVEL_MAP[difficulty];
}

/**
 * 旧最佳成绩的读取 key 链（按优先级排列，供挑战模式沿用旧成绩展示）：
 * easy/hard 只读 best:v2:<difficulty>；standard 在 v2 缺失时回退读旧 best:v1。
 * 旧 key 常量语义保持不变，读取方不得写入或删除这些 key。
 */
export function legacyBestKeyChain(difficulty: DifficultyId): readonly string[] {
  const keys = [bestScoreKey(difficulty)];
  if (difficulty === 'standard') {
    keys.push(LEGACY_BEST_SCORE_KEY);
  }
  return keys;
}

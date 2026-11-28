import {
  isLevelId,
  isValidLevelScore,
  type LevelId,
} from './challenge';

export const PET_META_STORAGE_KEY = 'memory-match:petMeta:v1';
export const PET_META_VERSION = 1 as const;
export const BEST_SCORE_REWARD_FRAGMENTS = 10;

export type PetId = 'pu-tong' | 'dou-hao-wei' | 'tuan-yi-zai';
export type PetAvailability = 'redeemable' | 'future';

export interface PetDefinition {
  readonly id: PetId;
  readonly name: string;
  readonly availability: PetAvailability;
  /** 已评审兑换价；兑换还需满足 requiredCompletedLevel 前置关。 */
  readonly fragmentCost: number;
  /** 需先通关的前置关；通关 L(N) 后 unlockedLevel 至少为 N+1。 */
  readonly requiredCompletedLevel: LevelId;
}

export const PET_CATALOG: readonly PetDefinition[] = [
  {
    id: 'pu-tong',
    name: '蒲瞳',
    availability: 'redeemable',
    fragmentCost: 40,
    requiredCompletedLevel: 1,
  },
  {
    id: 'dou-hao-wei',
    name: '逗号尾',
    availability: 'redeemable',
    fragmentCost: 110,
    requiredCompletedLevel: 3,
  },
  {
    id: 'tuan-yi-zai',
    name: '团翼仔',
    availability: 'redeemable',
    fragmentCost: 240,
    requiredCompletedLevel: 6,
  },
];

export interface PetMeta {
  readonly version: typeof PET_META_VERSION;
  /** 记忆碎片：非负安全整数。 */
  readonly fragments: number;
  readonly ownedPetIds: readonly PetId[];
  readonly activePetId: PetId | null;
  /** 已领取首通碎片的关卡；与奖励最佳成绩共同保证结算幂等。 */
  readonly firstClearClaimedLevels: readonly LevelId[];
  /** 最近一次首通或最佳奖励所对应的关卡成绩。 */
  readonly rewardBestScores: Readonly<Record<number, number>>;
}

export function createPetMeta(): PetMeta {
  return {
    version: PET_META_VERSION,
    fragments: 0,
    ownedPetIds: [],
    activePetId: null,
    firstClearClaimedLevels: [],
    rewardBestScores: {},
  };
}

export function getPetDefinition(value: unknown): PetDefinition | null {
  return PET_CATALOG.find((pet) => pet.id === value) ?? null;
}

export function isPetId(value: unknown): value is PetId {
  return getPetDefinition(value) !== null;
}

function toPlainObject(value: unknown): Record<string, unknown> | null {
  let unwrapped = value;
  if (typeof unwrapped === 'string') {
    try {
      unwrapped = JSON.parse(unwrapped) as unknown;
    } catch {
      return null;
    }
  }
  if (typeof unwrapped !== 'object' || unwrapped === null || Array.isArray(unwrapped)) {
    return null;
  }
  return unwrapped as Record<string, unknown>;
}

function isValidFragments(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function sanitizeOwnedPetIds(value: unknown): PetId[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const owned = new Set(
    value.filter((id): id is PetId => {
      const definition = getPetDefinition(id);
      // 未知 id 与非 redeemable 宠物的伪造拥有记录一律清洗掉。
      return definition?.availability === 'redeemable';
    }),
  );
  return PET_CATALOG.filter((pet) => owned.has(pet.id)).map((pet) => pet.id);
}

function sanitizeClaimedLevels(value: unknown): LevelId[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const claimed = new Set(value.filter(isLevelId));
  return Array.from(claimed).sort((left, right) => left - right);
}

function sanitizeRewardBestScores(value: unknown): Record<number, number> {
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

/**
 * 安全读取 v1：坏 JSON/非对象/显式其他版本回新档；缺字段逐字段回默认值。
 * 合法字段会被保留，未知宠物、非 redeemable 伪造拥有记录、非法关卡/成绩逐项丢弃；
 * activePetId 未拥有时归 null。不会修改输入对象。
 */
export function parsePetMeta(value: unknown): PetMeta {
  const record = toPlainObject(value);
  if (record === null || (record.version !== undefined && record.version !== PET_META_VERSION)) {
    return createPetMeta();
  }

  const ownedPetIds = sanitizeOwnedPetIds(record.ownedPetIds);
  const requestedActive = isPetId(record.activePetId) ? record.activePetId : null;
  const activePetId =
    requestedActive !== null && ownedPetIds.includes(requestedActive)
      ? requestedActive
      : null;

  return {
    version: PET_META_VERSION,
    fragments: isValidFragments(record.fragments) ? record.fragments : 0,
    ownedPetIds,
    activePetId,
    firstClearClaimedLevels: sanitizeClaimedLevels(record.firstClearClaimedLevels),
    rewardBestScores: sanitizeRewardBestScores(record.rewardBestScores),
  };
}

/** 只序列化经过完整 v1 清洗的六个字段，额外/损坏字段不会落盘。 */
export function serializePetMeta(value: unknown): string {
  return JSON.stringify(parsePetMeta(value));
}

export type PetRedemptionReason =
  | 'redeemed'
  | 'already-owned'
  | 'unknown-pet'
  | 'future-pet'
  | 'prerequisite-not-met'
  | 'insufficient-fragments';

export interface PetRedemptionResult {
  readonly ok: boolean;
  readonly meta: PetMeta;
  readonly reason: PetRedemptionReason;
}

function redemptionResult(
  ok: boolean,
  meta: PetMeta,
  reason: PetRedemptionReason,
): PetRedemptionResult {
  return { ok, meta, reason };
}

/**
 * 原子兑换：任一项不满足都返回原 meta；成功的一次返回中同时扣款、拥有并携带。
 * 已拥有时幂等成功，不再次检查余额或扣款。
 */
export function redeemPet(
  meta: PetMeta,
  petId: string,
  unlockedLevel: number,
): PetRedemptionResult {
  const definition = getPetDefinition(petId);
  if (definition === null) {
    return redemptionResult(false, meta, 'unknown-pet');
  }
  if (definition.availability === 'future') {
    return redemptionResult(false, meta, 'future-pet');
  }
  if (meta.ownedPetIds.includes(definition.id)) {
    return redemptionResult(true, meta, 'already-owned');
  }
  if (
    !isLevelId(unlockedLevel) ||
    unlockedLevel <= definition.requiredCompletedLevel
  ) {
    return redemptionResult(false, meta, 'prerequisite-not-met');
  }
  if (meta.fragments < definition.fragmentCost) {
    return redemptionResult(false, meta, 'insufficient-fragments');
  }

  return redemptionResult(true, {
    ...meta,
    fragments: meta.fragments - definition.fragmentCost,
    ownedPetIds: [...meta.ownedPetIds, definition.id],
    activePetId: definition.id,
  }, 'redeemed');
}

/** 仅可携带当前可兑换且已拥有的宠物；非法/未拥有/future 请求原样返回。 */
export function equipPet(meta: PetMeta, petId: string): PetMeta {
  const definition = getPetDefinition(petId);
  if (
    definition === null ||
    definition.availability !== 'redeemable' ||
    !meta.ownedPetIds.includes(definition.id) ||
    meta.activePetId === definition.id
  ) {
    return meta;
  }
  return { ...meta, activePetId: definition.id };
}

export interface LevelRewardInput {
  readonly won: boolean;
  readonly level: number;
  readonly finalScore: number;
  readonly previousBest: number | null | undefined;
}

export interface LevelRewardResult {
  readonly meta: PetMeta;
  readonly awardedFragments: number;
  readonly firstClear: boolean;
  readonly bestScoreRewarded: boolean;
}

function noReward(meta: PetMeta): LevelRewardResult {
  return {
    meta,
    awardedFragments: 0,
    firstClear: false,
    bestScoreRewarded: false,
  };
}

function addFragments(balance: number, amount: number): number {
  // 安全整数上界饱和，防止极端损坏档在领奖后产生不安全数值。
  return Math.min(Number.MAX_SAFE_INTEGER, balance + amount);
}

function withReward(
  meta: PetMeta,
  level: LevelId,
  finalScore: number,
  awardedFragments: number,
  firstClear: boolean,
): LevelRewardResult {
  const firstClearClaimedLevels = firstClear
    ? [...meta.firstClearClaimedLevels, level].sort((left, right) => left - right)
    : meta.firstClearClaimedLevels;
  return {
    meta: {
      ...meta,
      fragments: addFragments(meta.fragments, awardedFragments),
      firstClearClaimedLevels,
      rewardBestScores: { ...meta.rewardBestScores, [level]: finalScore },
    },
    awardedFragments,
    firstClear,
    bestScoreRewarded: !firstClear && awardedFragments > 0,
  };
}

/**
 * 关卡碎片结算：
 * - 首胜只发 40 + 10×(level-1)，同时记录奖励最佳基准，不叠加首次最佳 +10；
 * - 非首胜仅在 finalScore 同时严格大于 previousBest 与奖励最佳时发 +10；
 * - 奖励最佳在发奖时同步抬高，因此 onShow/重复结算使用旧 previousBest 也不会重发；
 * - 失败、非法关卡/成绩/previousBest 均返回原 meta。
 */
export function applyLevelReward(
  meta: PetMeta,
  input: LevelRewardInput,
): LevelRewardResult {
  const { won, level, finalScore, previousBest } = input;
  if (
    won !== true ||
    !isLevelId(level) ||
    !isValidLevelScore(finalScore) ||
    (previousBest !== null && previousBest !== undefined && !isValidLevelScore(previousBest))
  ) {
    return noReward(meta);
  }

  if (!meta.firstClearClaimedLevels.includes(level)) {
    return withReward(meta, level, finalScore, 40 + 10 * (level - 1), true);
  }

  const recordedBest = meta.rewardBestScores[level];
  if (!isValidLevelScore(recordedBest)) {
    // 修复“已领首通但缺最佳”的不一致档：只补基准，绝不补发首通或 +10。
    const baseline = Math.max(finalScore, previousBest ?? 0);
    return {
      meta: {
        ...meta,
        rewardBestScores: { ...meta.rewardBestScores, [level]: baseline },
      },
      awardedFragments: 0,
      firstClear: false,
      bestScoreRewarded: false,
    };
  }

  const exceedsPreviousBest =
    previousBest !== null && previousBest !== undefined && finalScore > previousBest;
  if (!exceedsPreviousBest || finalScore <= recordedBest) {
    return noReward(meta);
  }
  return withReward(
    meta,
    level,
    finalScore,
    BEST_SCORE_REWARD_FRAGMENTS,
    false,
  );
}

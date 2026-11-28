import { describe, expect, it } from 'vitest';
import {
  CHALLENGE_LEVEL_BEST_SCORES_KEY,
  CHALLENGE_PROGRESS_KEY,
  LEGACY_DIFFICULTY_LEVEL_MAP,
  LEVEL_CONFIGS,
  LEVEL_COUNT,
  applyLevelResult,
  completeLevel,
  createChallengeProgress,
  createLevelBestScores,
  getLevelBestScore,
  getLevelConfig,
  isLevelId,
  isLevelUnlocked,
  isValidLevelScore,
  legacyBestKeyChain,
  legacyLevelForDifficulty,
  parseChallengeProgress,
  parseLevelBestScores,
  requireLevelConfig,
  serializeChallengeProgress,
  serializeLevelBestScores,
  totalBestScore,
  type ChallengeProgress,
  type LevelBestScores,
} from '../miniprogram/utils/challenge';
import {
  DIFFICULTY_CONFIGS,
  LEGACY_BEST_SCORE_KEY,
  bestScoreKey,
  type DifficultyId,
} from '../miniprogram/utils/game';

// [level, rows, columns, pairCount, timeLimitSeconds, moveLimit, previewSeconds]
const LEVEL_SPEC: readonly (readonly [number, number, number, number, number, number, number])[] = [
  [1, 2, 2, 2, 30, 6, 2],
  [2, 2, 3, 3, 40, 8, 3],
  [3, 2, 4, 4, 50, 10, 3],
  [4, 3, 4, 6, 70, 15, 4],
  [5, 4, 4, 8, 90, 20, 5],
  [6, 4, 5, 10, 110, 25, 6],
  [7, 5, 4, 10, 100, 22, 5],
  [8, 6, 4, 12, 130, 30, 6],
  [9, 6, 5, 15, 160, 38, 8],
  [10, 6, 5, 15, 145, 34, 7],
];

describe('challenge level configs', () => {
  it('defines exactly 10 levels in ascending order', () => {
    expect(LEVEL_COUNT).toBe(10);
    expect(LEVEL_CONFIGS).toHaveLength(10);
    for (let index = 0; index < LEVEL_CONFIGS.length; index += 1) {
      expect(LEVEL_CONFIGS[index].level).toBe(index + 1);
      expect(LEVEL_CONFIGS[index].label).toBe(`第 ${index + 1} 关`);
    }
  });

  it('matches the required configuration for every level', () => {
    for (const [level, rows, columns, pairCount, time, moves, preview] of LEVEL_SPEC) {
      const config = getLevelConfig(level);
      expect(config).not.toBeNull();
      if (config === null) {
        continue;
      }
      expect(config.rows).toBe(rows);
      expect(config.columns).toBe(columns);
      expect(config.pairCount).toBe(pairCount);
      expect(config.timeLimitSeconds).toBe(time);
      expect(config.moveLimit).toBe(moves);
      expect(config.previewSeconds).toBe(preview);
    }
  });

  it('keeps rows × columns === pairCount × 2 and columns ≤ 5 for every level', () => {
    for (const config of LEVEL_CONFIGS) {
      expect(config.rows * config.columns).toBe(config.pairCount * 2);
      expect(config.columns).toBeLessThanOrEqual(5);
    }
  });

  it('falls back safely for invalid level ids', () => {
    for (const level of [0, -1, 11, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(isLevelId(level)).toBe(false);
      expect(getLevelConfig(level)).toBeNull();
      expect(() => requireLevelConfig(level)).toThrow(Error);
    }
    expect(getLevelConfig('3' as unknown as number)).toBeNull();
  });
});

describe('level unlocking progression', () => {
  it('unlocks only level 1 on a fresh save', () => {
    const progress = createChallengeProgress();

    expect(progress).toEqual({ unlockedLevel: 1 });
    expect(isLevelUnlocked(progress, 1)).toBe(true);
    for (let level = 2; level <= LEVEL_COUNT; level += 1) {
      expect(isLevelUnlocked(progress, level)).toBe(false);
    }
  });

  it('unlocks exactly the next level when a level is completed', () => {
    let progress = createChallengeProgress();

    progress = completeLevel(progress, 1);
    expect(progress).toEqual({ unlockedLevel: 2 });
    expect(isLevelUnlocked(progress, 2)).toBe(true);
    expect(isLevelUnlocked(progress, 3)).toBe(false);

    progress = completeLevel(progress, 2);
    expect(progress).toEqual({ unlockedLevel: 3 });
    expect(isLevelUnlocked(progress, 3)).toBe(true);
    expect(isLevelUnlocked(progress, 4)).toBe(false);
  });

  it('does not regress when an earlier unlocked level is replayed', () => {
    let progress = createChallengeProgress();
    for (let level = 1; level <= 4; level += 1) {
      progress = completeLevel(progress, level);
    }
    expect(progress).toEqual({ unlockedLevel: 5 });

    const replayed = completeLevel(progress, 2);
    expect(replayed).toEqual({ unlockedLevel: 5 });
    expect(completeLevel(replayed, 5)).toEqual({ unlockedLevel: 6 });
  });

  it('does not unlock anything for locked or invalid levels', () => {
    const progress = createChallengeProgress();

    expect(completeLevel(progress, 2)).toBe(progress);
    expect(completeLevel(progress, 10)).toBe(progress);
    for (const level of [0, -1, 11, 2.5, Number.NaN]) {
      expect(completeLevel(progress, level)).toBe(progress);
    }
    expect(completeLevel(progress, '1' as unknown as number)).toBe(progress);
  });

  it('keeps level 10 as the terminal unlock without overflowing', () => {
    let progress = createChallengeProgress();
    for (let level = 1; level <= LEVEL_COUNT; level += 1) {
      progress = completeLevel(progress, level);
    }
    expect(progress).toEqual({ unlockedLevel: 10 });

    expect(completeLevel(progress, 10)).toBe(progress);
    expect(isLevelUnlocked(progress, 10)).toBe(true);
    expect(isLevelId(11)).toBe(false);
    expect(isLevelUnlocked(progress, 11)).toBe(false);
  });
});

describe('challenge progress persistence', () => {
  it('round-trips a valid progress through serialize/parse', () => {
    const progress: ChallengeProgress = { unlockedLevel: 7 };
    const stored = serializeChallengeProgress(progress);

    expect(typeof stored).toBe('string');
    expect(parseChallengeProgress(stored)).toEqual(progress);
    expect(parseChallengeProgress({ unlockedLevel: 7 })).toEqual(progress);
  });

  it('falls back to a fresh save for corrupted data', () => {
    const fresh = createChallengeProgress();
    const corrupted = [
      null,
      undefined,
      42,
      true,
      'not json',
      '{oops',
      '[]',
      [],
      {},
      { unlockedLevel: 0 },
      { unlockedLevel: -1 },
      { unlockedLevel: 11 },
      { unlockedLevel: 2.5 },
      { unlockedLevel: Number.NaN },
      { unlockedLevel: '3' },
      { unlockedLevel: null },
      [1, 2, 3],
    ];

    for (const value of corrupted) {
      expect(parseChallengeProgress(value)).toEqual(fresh);
    }
  });

  it('sanitizes a corrupted progress when serializing', () => {
    expect(
      serializeChallengeProgress({ unlockedLevel: 99 } as unknown as ChallengeProgress),
    ).toBe('{"unlockedLevel":1}');
  });

  it('uses dedicated new keys that do not collide with legacy keys', () => {
    expect(CHALLENGE_PROGRESS_KEY).toBe('memory-match:challenge:progress:v1');
    expect(CHALLENGE_LEVEL_BEST_SCORES_KEY).toBe(
      'memory-match:challenge:levelBestScores:v1',
    );

    const allKeys = [
      CHALLENGE_PROGRESS_KEY,
      CHALLENGE_LEVEL_BEST_SCORES_KEY,
      LEGACY_BEST_SCORE_KEY,
      bestScoreKey('easy'),
      bestScoreKey('standard'),
      bestScoreKey('hard'),
    ];
    expect(new Set(allKeys).size).toBe(allKeys.length);
  });
});

describe('level best scores', () => {
  it('starts empty and reports no best for any level', () => {
    const bests = createLevelBestScores();

    expect(bests).toEqual({});
    for (let level = 1; level <= LEVEL_COUNT; level += 1) {
      expect(getLevelBestScore(bests, level)).toBeNull();
    }
    expect(getLevelBestScore(bests, 0)).toBeNull();
    expect(getLevelBestScore(bests, 11)).toBeNull();
    expect(getLevelBestScore(bests, Number.NaN)).toBeNull();
    expect(totalBestScore(bests)).toBe(0);
  });

  it('records the first win score', () => {
    const bests = applyLevelResult(createLevelBestScores(), 3, 120, true);

    expect(bests).toEqual({ 3: 120 });
    expect(getLevelBestScore(bests, 3)).toBe(120);
  });

  it('updates only with a strictly higher win score', () => {
    let bests = createLevelBestScores();
    bests = applyLevelResult(bests, 2, 100, true);

    const raised = applyLevelResult(bests, 2, 150, true);
    expect(raised).toEqual({ 2: 150 });
    expect(raised).not.toBe(bests);

    expect(applyLevelResult(raised, 2, 120, true)).toBe(raised);
    expect(applyLevelResult(raised, 2, 150, true)).toBe(raised);
  });

  it('ignores failed attempts, invalid scores and invalid levels', () => {
    const bests = applyLevelResult(createLevelBestScores(), 1, 200, true);
    const invalidScores: unknown[] = [
      0,
      -5,
      2.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER,
      '30',
      null,
      undefined,
    ];

    expect(applyLevelResult(bests, 1, 999, false)).toBe(bests);
    for (const score of invalidScores) {
      expect(applyLevelResult(bests, 1, score as number, true)).toBe(bests);
    }
    for (const level of [0, -1, 11, 2.5, Number.NaN]) {
      expect(applyLevelResult(bests, level, 999, true)).toBe(bests);
      expect(applyLevelResult(bests, level, 999, false)).toBe(bests);
    }
    expect(applyLevelResult(bests, '1' as unknown as number, 999, true)).toBe(bests);

    expect(totalBestScore(bests)).toBe(200);
  });

  it('never mutates the input best scores', () => {
    const frozen = Object.freeze({ 5: 400 }) as LevelBestScores;

    const updated = applyLevelResult(frozen, 5, 500, true);
    expect(updated).toEqual({ 5: 500 });
    expect(frozen).toEqual({ 5: 400 });
    expect(applyLevelResult(frozen, 5, 100, true)).toBe(frozen);
  });

  it('validates score values', () => {
    expect(isValidLevelScore(1)).toBe(true);
    expect(isValidLevelScore(999999)).toBe(true);
    const invalid: unknown[] = [0, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY, '5', null, true];
    for (const score of invalid) {
      expect(isValidLevelScore(score)).toBe(false);
    }
  });

  it('sums the per-level bests of all 10 levels as the total', () => {
    const scores = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    let bests = createLevelBestScores();
    for (let level = 1; level <= LEVEL_COUNT; level += 1) {
      bests = applyLevelResult(bests, level, scores[level - 1], true);
    }

    expect(getLevelBestScore(bests, 10)).toBe(100);
    expect(totalBestScore(bests)).toBe(550);
  });

  it('cannot inflate the total by replaying lower or equal scores', () => {
    let bests = createLevelBestScores();
    bests = applyLevelResult(bests, 4, 300, true);
    const before = totalBestScore(bests);

    for (let repeat = 0; repeat < 5; repeat += 1) {
      bests = applyLevelResult(bests, 4, 300, true);
      bests = applyLevelResult(bests, 4, 299, true);
      bests = applyLevelResult(bests, 4, 100, true);
      bests = applyLevelResult(bests, 4, 500, false);
    }

    expect(totalBestScore(bests)).toBe(before);
    expect(bests).toEqual({ 4: 300 });
  });
});

describe('level best scores persistence', () => {
  it('round-trips valid bests through serialize/parse', () => {
    let bests = createLevelBestScores();
    bests = applyLevelResult(bests, 1, 100, true);
    bests = applyLevelResult(bests, 10, 900, true);

    const stored = serializeLevelBestScores(bests);
    expect(typeof stored).toBe('string');
    expect(parseLevelBestScores(stored)).toEqual({ 1: 100, 10: 900 });
    expect(parseLevelBestScores({ 1: 100, 10: 900 })).toEqual({ 1: 100, 10: 900 });
  });

  it('falls back to an empty table for corrupted storage', () => {
    const corrupted = [null, undefined, 42, true, 'not json', '[]', '3', [], [1, 2]];
    for (const value of corrupted) {
      expect(parseLevelBestScores(value)).toEqual({});
    }
  });

  it('drops invalid entries and keeps valid ones when parsing', () => {
    const mixed = {
      4: 300,
      11: 999,
      0: 50,
      2: -1,
      3: 1.5,
      5: 'x',
      6: null,
      abc: 5,
      '2.5': 90,
    };

    expect(parseLevelBestScores(mixed)).toEqual({ 4: 300 });
    expect(totalBestScore(parseLevelBestScores(mixed))).toBe(300);
  });

  it('serializes only valid levels and scores', () => {
    const dirty = { 4: 300, 11: 999, 2: -1 } as unknown as LevelBestScores;

    expect(serializeLevelBestScores(dirty)).toBe('{"4":300}');
  });
});

describe('legacy difficulty mapping', () => {
  it('maps easy→L4, standard→L5, hard→L6', () => {
    expect(LEGACY_DIFFICULTY_LEVEL_MAP).toEqual({ easy: 4, standard: 5, hard: 6 });
    expect(legacyLevelForDifficulty('easy')).toBe(4);
    expect(legacyLevelForDifficulty('standard')).toBe(5);
    expect(legacyLevelForDifficulty('hard')).toBe(6);
    expect(() =>
      legacyLevelForDifficulty('impossible' as DifficultyId),
    ).toThrow(Error);
  });

  it('keeps the legacy boards identical to L4/L5/L6', () => {
    const expected: readonly (readonly [number, number, number])[] = [
      [3, 4, 6],
      [4, 4, 8],
      [4, 5, 10],
    ];
    const difficulties = ['easy', 'standard', 'hard'] as const;

    for (let index = 0; index < difficulties.length; index += 1) {
      const legacy = DIFFICULTY_CONFIGS[difficulties[index]];
      const level = requireLevelConfig(legacyLevelForDifficulty(difficulties[index]));
      const [rows, columns, pairCount] = expected[index];

      expect([level.rows, level.columns, level.pairCount]).toEqual([
        legacy.rows,
        legacy.columns,
        legacy.pairCount,
      ]);
      expect([level.rows, level.columns, level.pairCount]).toEqual([
        rows,
        columns,
        pairCount,
      ]);
    }
  });

  it('reads standard via best:v2:standard with the best:v1 fallback', () => {
    expect(legacyBestKeyChain('standard')).toEqual([
      'memory-match:best:v2:standard',
      'memory-match:best:v1',
    ]);
    expect(legacyBestKeyChain('standard')).toEqual([
      bestScoreKey('standard'),
      LEGACY_BEST_SCORE_KEY,
    ]);
  });

  it('reads easy and hard from their own v2 keys only', () => {
    expect(legacyBestKeyChain('easy')).toEqual(['memory-match:best:v2:easy']);
    expect(legacyBestKeyChain('hard')).toEqual(['memory-match:best:v2:hard']);
  });

  it('leaves the legacy key constants untouched', () => {
    expect(LEGACY_BEST_SCORE_KEY).toBe('memory-match:best:v1');
    expect(bestScoreKey('easy')).toBe('memory-match:best:v2:easy');
    expect(bestScoreKey('standard')).toBe('memory-match:best:v2:standard');
    expect(bestScoreKey('hard')).toBe('memory-match:best:v2:hard');
  });
});

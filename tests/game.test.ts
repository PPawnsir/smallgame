import { describe, expect, it } from 'vitest';
import { LEVEL_CONFIGS, type LevelConfig } from '../miniprogram/utils/challenge';
import {
  DEFAULT_DIFFICULTY,
  DEFAULT_SYMBOLS,
  DIFFICULTY_CONFIGS,
  DIFFICULTY_LIST,
  LEGACY_BEST_SCORE_KEY,
  SYMBOL_POOL,
  bestScoreKey,
  calculateFinalScore,
  calculateStars,
  createGame,
  createGameForDifficulty,
  createGameForLevel,
  endPreview,
  formatTime,
  isBetterScore,
  parseBestScore,
  remainingMoves,
  resolveHint,
  resolveMismatch,
  selectCard,
  tickCountdown,
  useHint,
  type Card,
  type DifficultyId,
  type GameState,
} from '../miniprogram/utils/game';

const deterministicRandom = () => 0;

function findCard(state: GameState, symbol: string): Card {
  const card = state.cards.find((candidate) => candidate.symbol === symbol);
  if (card === undefined) {
    throw new Error(`Missing test card for ${symbol}`);
  }
  return card;
}

function findPair(state: GameState, symbol: string): [Card, Card] {
  const pair = state.cards.filter((candidate) => candidate.symbol === symbol);
  if (pair.length !== 2) {
    throw new Error(`Expected a pair for ${symbol}`);
  }
  return [pair[0]!, pair[1]!];
}

// 找两张不同图案的卡，用于构造失配局面（提示在 selectedIds 非空时应不可用）。
function hintPairForBoard(state: GameState): [Card, Card] {
  const first = state.cards[0]!;
  const second = state.cards.find(
    (candidate) => candidate.symbol !== first.symbol,
  );
  if (second === undefined) {
    throw new Error('Expected at least two distinct symbols');
  }
  return [first, second];
}

function challengeConfig(overrides: Partial<LevelConfig> = {}): LevelConfig {
  return { ...LEVEL_CONFIGS[0]!, ...overrides };
}

function startChallenge(config: LevelConfig = LEVEL_CONFIGS[0]!): GameState {
  return endPreview(createGameForLevel(config, deterministicRandom));
}

function createLegacyPlayingGame(): GameState {
  return endPreview(createGameForDifficulty('easy', deterministicRandom));
}

describe('createGame', () => {
  it('creates two initialized cards per default symbol with unique ids', () => {
    const state = createGame(undefined, deterministicRandom);

    expect(DEFAULT_SYMBOLS).toHaveLength(8);
    expect(new Set(DEFAULT_SYMBOLS).size).toBe(8);
    expect(state.cards).toHaveLength(16);
    expect(state.columns).toBe(4);
    expect(state.skillEffect).toBeNull();
    expect(new Set(state.cards.map((card) => card.id)).size).toBe(16);
    for (const symbol of DEFAULT_SYMBOLS) {
      expect(state.cards.filter((card) => card.symbol === symbol)).toHaveLength(2);
    }
    expect(
      state.cards.every((card) => !card.isFlipped && !card.isMatched),
    ).toBe(true);
    expect(state.selectedIds).toEqual([]);
    expect(state.moves).toBe(0);
    expect(state.status).toBe('ready');
    expect(state.level).toBeNull();
    expect(state.timeLimitSeconds).toBeNull();
    expect(state.remainingSeconds).toBeNull();
    expect(state.moveLimit).toBeNull();
    expect(state.score).toBe(0);
    expect(state.resonanceEnergy).toBe(1);
    expect(state.failureReason).toBeNull();
  });

  it('uses injected randomness for a deterministic Fisher-Yates shuffle', () => {
    const state = createGame(['A', 'B'], deterministicRandom);

    expect(state.cards.map((card) => card.id)).toEqual([
      'card-1',
      'card-2',
      'card-3',
      'card-0',
    ]);
    expect(state.cards.map((card) => card.symbol)).toEqual(['A', 'B', 'B', 'A']);
  });

  it('creates exactly one pair for a single custom symbol', () => {
    const state = createGame(['A'], deterministicRandom);

    expect(state.cards).toHaveLength(2);
    expect(state.cards.map((card) => card.symbol)).toEqual(['A', 'A']);
    expect(state.cards[0]!.id).not.toBe(state.cards[1]!.id);
  });

  it('rejects an empty symbol list', () => {
    expect(() => createGame([], deterministicRandom)).toThrow(Error);
  });
});

describe('selectCard and resolveMismatch', () => {
  it('flips the first selected card without counting a move', () => {
    const state = createGame(['A', 'B'], deterministicRandom);
    const card = state.cards[0]!;

    const next = selectCard(state, card.id);

    expect(next.status).toBe('playing');
    expect(next.selectedIds).toEqual([card.id]);
    expect(next.moves).toBe(0);
    expect(next.cards.find((candidate) => candidate.id === card.id)?.isFlipped).toBe(
      true,
    );
    expect(next.cards.find((candidate) => candidate.id === card.id)?.isMatched).toBe(
      false,
    );
  });

  it('returns the same reference for an unknown id', () => {
    const state = createGame(['A'], deterministicRandom);

    expect(selectCard(state, 'missing')).toBe(state);
  });

  it('returns the same reference when the flipped card is clicked again', () => {
    const state = createGame(['A'], deterministicRandom);
    const first = selectCard(state, state.cards[0]!.id);

    expect(selectCard(first, first.selectedIds[0]!)).toBe(first);
  });

  it('matches an equal pair, clears selection, and counts one move', () => {
    const state = createGame(['A', 'B'], deterministicRandom);
    const [first, second] = findPair(state, 'A');
    const withFirst = selectCard(state, first.id);

    const matched = selectCard(withFirst, second.id);

    expect(matched.moves).toBe(1);
    expect(matched.selectedIds).toEqual([]);
    expect(matched.status).toBe('playing');
    for (const id of [first.id, second.id]) {
      const card = matched.cards.find((candidate) => candidate.id === id);
      expect(card).toMatchObject({ isFlipped: true, isMatched: true });
    }
  });

  it('keeps a mismatched pair flipped and waiting for resolution', () => {
    const state = createGame(['A', 'B'], deterministicRandom);
    const first = findCard(state, 'A');
    const second = findCard(state, 'B');

    const mismatched = selectCard(selectCard(state, first.id), second.id);

    expect(mismatched.moves).toBe(1);
    expect(mismatched.status).toBe('playing');
    expect(mismatched.selectedIds).toEqual([first.id, second.id]);
    expect(mismatched.cards.find((card) => card.id === first.id)).toMatchObject({
      isFlipped: true,
      isMatched: false,
    });
    expect(mismatched.cards.find((card) => card.id === second.id)).toMatchObject({
      isFlipped: true,
      isMatched: false,
    });
  });

  it('locks further selection while two mismatched cards await comparison', () => {
    const state = createGame(['A', 'B'], deterministicRandom);
    const first = findCard(state, 'A');
    const second = findCard(state, 'B');
    const third = state.cards.find(
      (card) => card.id !== first.id && card.id !== second.id,
    )!;
    const mismatched = selectCard(selectCard(state, first.id), second.id);

    expect(selectCard(mismatched, third.id)).toBe(mismatched);
  });

  it('flips back only the delayed mismatched pair', () => {
    const state = createGame(['A', 'B'], deterministicRandom);
    const first = findCard(state, 'A');
    const second = findCard(state, 'B');
    const mismatched = selectCard(selectCard(state, first.id), second.id);

    const resolved = resolveMismatch(mismatched);

    expect(resolved).not.toBe(mismatched);
    expect(resolved.selectedIds).toEqual([]);
    expect(resolved.moves).toBe(1);
    expect(resolved.cards.find((card) => card.id === first.id)?.isFlipped).toBe(
      false,
    );
    expect(resolved.cards.find((card) => card.id === second.id)?.isFlipped).toBe(
      false,
    );
    expect(mismatched.selectedIds).toEqual([first.id, second.id]);
    expect(mismatched.cards.find((card) => card.id === first.id)?.isFlipped).toBe(
      true,
    );
  });

  it('does not resolve a pair that has already matched', () => {
    const state = createGame(['A', 'B'], deterministicRandom);
    const [first, second] = findPair(state, 'A');
    const matched = selectCard(selectCard(state, first.id), second.id);

    expect(resolveMismatch(matched)).toBe(matched);
  });

  it('returns the original state when resolution has no two-card selection', () => {
    const state = createGame(['A'], deterministicRandom);
    const withOne = selectCard(state, state.cards[0]!.id);

    expect(resolveMismatch(state)).toBe(state);
    expect(resolveMismatch(withOne)).toBe(withOne);
  });

  it('does not allow an already matched card to be selected again', () => {
    const state = createGame(['A', 'B'], deterministicRandom);
    const [first, second] = findPair(state, 'A');
    const matched = selectCard(selectCard(state, first.id), second.id);

    expect(selectCard(matched, first.id)).toBe(matched);
  });

  it('wins after every pair is matched and locks the finished game', () => {
    const state = createGame(['A', 'B'], deterministicRandom);
    const [a1, a2] = findPair(state, 'A');
    const [b1, b2] = findPair(state, 'B');
    const afterA = selectCard(selectCard(state, a1.id), a2.id);

    const won = selectCard(selectCard(afterA, b1.id), b2.id);

    expect(won.status).toBe('won');
    expect(won.moves).toBe(2);
    expect(won.selectedIds).toEqual([]);
    expect(won.cards.every((card) => card.isMatched && card.isFlipped)).toBe(true);
    expect(selectCard(won, won.cards[0]!.id)).toBe(won);
  });

  it('updates state and cards immutably while retaining untouched card references', () => {
    const state = createGame(['A', 'B'], deterministicRandom);
    const selected = state.cards[0]!;
    const untouched = state.cards[1]!;

    const next = selectCard(state, selected.id);

    expect(next).not.toBe(state);
    expect(next.cards).not.toBe(state.cards);
    expect(next.selectedIds).not.toBe(state.selectedIds);
    expect(next.cards.find((card) => card.id === selected.id)).not.toBe(selected);
    expect(next.cards.find((card) => card.id === untouched.id)).toBe(untouched);
    expect(state.status).toBe('ready');
    expect(state.selectedIds).toEqual([]);
    expect(selected.isFlipped).toBe(false);
  });
});

describe('best scores', () => {
  it('accepts any candidate when there is no stored score', () => {
    const candidate = { moves: 10, seconds: 30 };

    expect(isBetterScore(candidate)).toBe(true);
    expect(isBetterScore(candidate, null)).toBe(true);
  });

  it('prioritizes fewer moves over elapsed time', () => {
    const current = { moves: 10, seconds: 30 };

    expect(isBetterScore({ moves: 9, seconds: 100 }, current)).toBe(true);
    expect(isBetterScore({ moves: 11, seconds: 1 }, current)).toBe(false);
  });

  it('uses shorter seconds only as the tie-breaker for equal moves', () => {
    const current = { moves: 10, seconds: 30 };

    expect(isBetterScore({ moves: 10, seconds: 29 }, current)).toBe(true);
    expect(isBetterScore({ moves: 10, seconds: 30 }, current)).toBe(false);
    expect(isBetterScore({ moves: 10, seconds: 31 }, current)).toBe(false);
  });

  it('parses a valid stored score', () => {
    expect(parseBestScore({ moves: 8, seconds: 0 })).toEqual({
      moves: 8,
      seconds: 0,
    });
  });

  it('rejects non-object stored values and arrays', () => {
    const values = [null, undefined, '8', 8, true, [], [{ moves: 8, seconds: 2 }]];

    for (const value of values) {
      expect(parseBestScore(value)).toBeNull();
    }
  });

  it('rejects missing, non-integer, or non-positive moves', () => {
    const values = [
      {},
      { seconds: 1 },
      { moves: 0, seconds: 1 },
      { moves: -1, seconds: 1 },
      { moves: 1.5, seconds: 1 },
      { moves: Number.NaN, seconds: 1 },
      { moves: Number.POSITIVE_INFINITY, seconds: 1 },
      { moves: '1', seconds: 1 },
    ];

    for (const value of values) {
      expect(parseBestScore(value)).toBeNull();
    }
  });

  it('rejects missing, negative, or non-integer seconds', () => {
    const values = [
      { moves: 1 },
      { moves: 1, seconds: -1 },
      { moves: 1, seconds: 1.5 },
      { moves: 1, seconds: Number.NaN },
      { moves: 1, seconds: Number.POSITIVE_INFINITY },
      { moves: 1, seconds: '1' },
    ];

    for (const value of values) {
      expect(parseBestScore(value)).toBeNull();
    }
  });
});

describe('formatTime', () => {
  it('formats floored seconds as zero-padded mm:ss', () => {
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(5)).toBe('00:05');
    expect(formatTime(65.9)).toBe('01:05');
    expect(formatTime(3599.9)).toBe('59:59');
  });

  it('normalizes negative and non-finite input to zero', () => {
    for (const value of [
      -1,
      -0.1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]) {
      expect(formatTime(value)).toBe('00:00');
    }
  });

  it('allows minute values greater than 99', () => {
    expect(formatTime(6000)).toBe('100:00');
    expect(formatTime(7261)).toBe('121:01');
  });
});

function wonState(pairCount: number, moves: number): GameState {
  const cards: Card[] = [];
  for (let pairIndex = 0; pairIndex < pairCount; pairIndex += 1) {
    const symbol = `symbol-${pairIndex}`;
    cards.push({ id: `a-${pairIndex}`, symbol, isFlipped: true, isMatched: true });
    cards.push({ id: `b-${pairIndex}`, symbol, isFlipped: true, isMatched: true });
  }
  return {
    cards,
    columns: 4,
    selectedIds: [],
    moves,
    status: 'won',
    currentStreak: pairCount,
    maxStreak: pairCount,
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

describe('difficulty configs', () => {
  it('defines easy, standard, and hard configs with consistent grids', () => {
    expect(DIFFICULTY_LIST.map((config) => config.id)).toEqual([
      'easy',
      'standard',
      'hard',
    ]);
    for (const config of DIFFICULTY_LIST) {
      expect(config.label.length).toBeGreaterThan(0);
      expect(config.rows * config.columns).toBe(config.pairCount * 2);
      expect(DIFFICULTY_CONFIGS[config.id]).toBe(config);
    }

    expect(DIFFICULTY_CONFIGS.easy).toEqual({
      id: 'easy',
      label: '简单',
      rows: 3,
      columns: 4,
      pairCount: 6,
    });
    expect(DIFFICULTY_CONFIGS.standard).toEqual({
      id: 'standard',
      label: '标准',
      rows: 4,
      columns: 4,
      pairCount: 8,
    });
    expect(DIFFICULTY_CONFIGS.hard).toEqual({
      id: 'hard',
      label: '困难',
      rows: 4,
      columns: 5,
      pairCount: 10,
    });
  });

  it('defaults to the standard difficulty', () => {
    expect(DEFAULT_DIFFICULTY).toBe('standard');
    expect(createGameForDifficulty(undefined, deterministicRandom)).toEqual(
      createGameForDifficulty('standard', deterministicRandom),
    );
  });

  it('extends the legacy fruit list into a pool of at least fifteen symbols', () => {
    expect(SYMBOL_POOL.length).toBeGreaterThanOrEqual(15);
    expect(new Set(SYMBOL_POOL).size).toBe(SYMBOL_POOL.length);
    expect(SYMBOL_POOL.slice(0, DEFAULT_SYMBOLS.length)).toEqual(DEFAULT_SYMBOLS);
  });
});

describe('createGameForDifficulty', () => {
  it('wraps level 4 with twelve visible preview cards and challenge limits', () => {
    const state = createGameForDifficulty('easy', deterministicRandom);

    expect(state).toEqual(createGameForLevel(LEVEL_CONFIGS[3]!, deterministicRandom));
    expect(state.cards).toHaveLength(12);
    expect(new Set(state.cards.map((card) => card.id)).size).toBe(12);
    expect(new Set(state.cards.map((card) => card.symbol))).toEqual(
      new Set(SYMBOL_POOL.slice(0, 6)),
    );
    for (const symbol of SYMBOL_POOL.slice(0, 6)) {
      expect(
        state.cards.filter((card) => card.symbol === symbol),
      ).toHaveLength(2);
    }
    expect(
      state.cards.every((card) => card.isFlipped && !card.isMatched),
    ).toBe(true);
    expect(state.status).toBe('preview');
    expect(state.columns).toBe(LEVEL_CONFIGS[3]!.columns);
    expect(state.skillEffect).toBeNull();
    expect(state.moves).toBe(0);
    expect(state.currentStreak).toBe(0);
    expect(state.maxStreak).toBe(0);
    expect(state.hintUsed).toBe(false);
    expect(state.hintIds).toEqual([]);
    expect(state.resonanceEnergy).toBe(1);
    expect(state.level).toBe(4);
    expect(state.remainingSeconds).toBe(70);
    expect(state.moveLimit).toBe(15);
    expect(state.score).toBe(0);
    expect(state.failureReason).toBeNull();
  });

  it('creates a standard board that reuses the legacy eight fruits', () => {
    const state = createGameForDifficulty('standard', deterministicRandom);

    expect(state.cards).toHaveLength(16);
    expect(new Set(state.cards.map((card) => card.symbol))).toEqual(
      new Set(DEFAULT_SYMBOLS),
    );
    for (const symbol of DEFAULT_SYMBOLS) {
      expect(
        state.cards.filter((card) => card.symbol === symbol),
      ).toHaveLength(2);
    }
  });

  it('creates a hard board of twenty cards and reproduces it deterministically', () => {
    const first = createGameForDifficulty('hard', deterministicRandom);
    const second = createGameForDifficulty('hard', deterministicRandom);

    expect(first.cards).toHaveLength(20);
    expect(new Set(first.cards.map((card) => card.symbol))).toEqual(
      new Set(SYMBOL_POOL.slice(0, 10)),
    );
    expect(first).toEqual(second);
    expect(first.cards[0]).not.toBe(second.cards[0]);
  });

  it('rejects an unknown difficulty id', () => {
    expect(() =>
      createGameForDifficulty('nightmare' as DifficultyId, deterministicRandom),
    ).toThrow(Error);
  });
});

describe('challenge level game', () => {
  it('creates fifteen distinct pairs with every card visible in preview', () => {
    const config = LEVEL_CONFIGS[8]!;
    const state = createGameForLevel(config, deterministicRandom);

    expect(state.cards).toHaveLength(30);
    expect(state.columns).toBe(config.columns);
    expect(state.skillEffect).toBeNull();
    expect(new Set(state.cards.map((card) => card.id)).size).toBe(30);
    expect(new Set(state.cards.map((card) => card.symbol))).toEqual(
      new Set(SYMBOL_POOL.slice(0, 15)),
    );
    for (const symbol of SYMBOL_POOL.slice(0, 15)) {
      expect(state.cards.filter((card) => card.symbol === symbol)).toHaveLength(2);
    }
    expect(state.cards.every((card) => card.isFlipped && !card.isMatched)).toBe(true);
    expect(state.status).toBe('preview');
    expect(state.level).toBe(9);
    expect(state.remainingSeconds).toBe(config.timeLimitSeconds);
    expect(state.moveLimit).toBe(config.moveLimit);
    expect(state.moves).toBe(0);
    expect(state.score).toBe(0);
    expect(state.resonanceEnergy).toBe(1);
    expect(state.failureReason).toBeNull();
  });

  it('ends preview immutably by hiding unmatched cards and entering playing', () => {
    const preview = createGameForLevel(LEVEL_CONFIGS[0]!, deterministicRandom);
    const playing = endPreview(preview);

    expect(playing).not.toBe(preview);
    expect(playing.status).toBe('playing');
    expect(playing.cards.every((card) => !card.isFlipped && !card.isMatched)).toBe(true);
    expect(playing.remainingSeconds).toBe(30);
    expect(playing.moves).toBe(0);
    expect(preview.status).toBe('preview');
    expect(preview.cards.every((card) => card.isFlipped)).toBe(true);
    expect(endPreview(playing)).toBe(playing);
  });

  it('rejects card selection, hints, and countdown during preview', () => {
    const preview = createGameForLevel(LEVEL_CONFIGS[0]!, deterministicRandom);

    expect(selectCard(preview, preview.cards[0]!.id)).toBe(preview);
    expect(useHint(preview)).toBe(preview);
    expect(tickCountdown(preview)).toBe(preview);
    expect(preview.hintUsed).toBe(false);
    expect(preview.score).toBe(0);
  });

  it('prioritizes winning over exhausting the move limit on the final move', () => {
    const state = startChallenge(challengeConfig({ moveLimit: 2 }));
    const [a1, a2] = findPair(state, SYMBOL_POOL[0]!);
    const [b1, b2] = findPair(state, SYMBOL_POOL[1]!);
    const afterA = selectCard(selectCard(state, a1.id), a2.id);

    const won = selectCard(selectCard(afterA, b1.id), b2.id);

    expect(afterA.score).toBe(100);
    expect(won.status).toBe('won');
    expect(won.moves).toBe(2);
    expect(won.score).toBe(225);
    expect(won.failureReason).toBeNull();
    expect(remainingMoves(won)).toBe(0);
    expect(calculateFinalScore(won)).toBe(375);
    expect(tickCountdown(won)).toBe(won);
    expect(selectCard(won, won.cards[0]!.id)).toBe(won);
    expect(useHint(won)).toBe(won);
  });
});

describe('challenge failures', () => {
  it('loses on the move limit after a non-winning match and locks the board', () => {
    const state = startChallenge(challengeConfig({ moveLimit: 1 }));
    const [a1, a2] = findPair(state, SYMBOL_POOL[0]!);

    const lost = selectCard(selectCard(state, a1.id), a2.id);

    expect(lost.status).toBe('lost');
    expect(lost.failureReason).toBe('moves');
    expect(lost.moves).toBe(1);
    expect(lost.score).toBe(100);
    expect(remainingMoves(lost)).toBe(0);
    expect(selectCard(lost, lost.cards[0]!.id)).toBe(lost);
    expect(useHint(lost)).toBe(lost);
    expect(calculateFinalScore(lost)).toBeNull();
  });

  it('keeps the final mismatch pending but rejects delayed resolution after losing', () => {
    const state = startChallenge(challengeConfig({ moveLimit: 1 }));
    const [first, second] = hintPairForBoard(state);
    const third = state.cards.find(
      (card) => card.id !== first.id && card.id !== second.id,
    )!;

    const lost = selectCard(selectCard(state, first.id), second.id);

    expect(lost.status).toBe('lost');
    expect(lost.failureReason).toBe('moves');
    expect(lost.selectedIds).toEqual([first.id, second.id]);
    expect(selectCard(lost, third.id)).toBe(lost);
    expect(useHint(lost)).toBe(lost);
    expect(resolveMismatch(lost)).toBe(lost);
    expect(calculateFinalScore(lost)).toBeNull();
  });

  it('counts down to a time failure and ignores later timer callbacks', () => {
    const state = startChallenge(
      challengeConfig({ timeLimitSeconds: 2 }),
    );
    const once = tickCountdown(state);

    expect(once.status).toBe('playing');
    expect(once.remainingSeconds).toBe(1);

    const lost = tickCountdown(once);

    expect(lost.status).toBe('lost');
    expect(lost.remainingSeconds).toBe(0);
    expect(lost.failureReason).toBe('time');
    expect(tickCountdown(lost)).toBe(lost);
    expect(selectCard(lost, lost.cards[0]!.id)).toBe(lost);
    expect(useHint(lost)).toBe(lost);
    expect(calculateFinalScore(lost)).toBeNull();
    expect(once.status).toBe('playing');
  });

  it('does not let a stale hint-resolution callback unlock a timed-out game', () => {
    const state = startChallenge();
    const hinted = useHint(state);
    const lost = tickCountdown(hinted, 30);

    expect(lost.status).toBe('lost');
    expect(lost.failureReason).toBe('time');
    expect(resolveHint(lost)).toBe(lost);
  });
});

describe('streaks', () => {
  it('increases the current and max streak on consecutive matches', () => {
    const state = createGame(['A', 'B', 'C', 'D'], deterministicRandom);
    const [a1, a2] = findPair(state, 'A');
    const [b1, b2] = findPair(state, 'B');

    const afterA = selectCard(selectCard(state, a1.id), a2.id);
    const afterB = selectCard(selectCard(afterA, b1.id), b2.id);

    expect(afterA.currentStreak).toBe(1);
    expect(afterA.maxStreak).toBe(1);
    expect(afterB.currentStreak).toBe(2);
    expect(afterB.maxStreak).toBe(2);
    expect(state.currentStreak).toBe(0);
    expect(state.maxStreak).toBe(0);
  });

  it('resets the current streak on a mismatch while keeping the max streak', () => {
    const state = createGame(['A', 'B', 'C', 'D'], deterministicRandom);
    const [a1, a2] = findPair(state, 'A');
    const [b1, b2] = findPair(state, 'B');
    const [c1, c2] = findPair(state, 'C');
    const [d1] = findPair(state, 'D');

    const afterA = selectCard(selectCard(state, a1.id), a2.id);
    const afterB = selectCard(selectCard(afterA, b1.id), b2.id);
    const mismatched = selectCard(selectCard(afterB, c1.id), d1.id);
    const resolved = resolveMismatch(mismatched);
    const afterC = selectCard(selectCard(resolved, c1.id), c2.id);

    expect(mismatched.currentStreak).toBe(0);
    expect(mismatched.maxStreak).toBe(2);
    expect(resolved.currentStreak).toBe(0);
    expect(resolved.maxStreak).toBe(2);
    expect(afterC.currentStreak).toBe(1);
    expect(afterC.maxStreak).toBe(2);
  });

  it('zeroes the streaks again when a fresh game is created', () => {
    const state = createGame(['A', 'B'], deterministicRandom);
    const [a1, a2] = findPair(state, 'A');
    const played = selectCard(selectCard(state, a1.id), a2.id);
    const restarted = createGame(['A', 'B'], deterministicRandom);

    expect(played.currentStreak).toBe(1);
    expect(played.maxStreak).toBe(1);
    expect(restarted.currentStreak).toBe(0);
    expect(restarted.maxStreak).toBe(0);
  });
});

describe('challenge scoring', () => {
  it('awards 100 + 25 × (N - 1) for streak N and resets on mismatch', () => {
    const state = startChallenge(
      challengeConfig({ rows: 2, columns: 5, pairCount: 5 }),
    );
    const [a1, a2] = findPair(state, SYMBOL_POOL[0]!);
    const [b1, b2] = findPair(state, SYMBOL_POOL[1]!);
    const [c1, c2] = findPair(state, SYMBOL_POOL[2]!);
    const [d1, d2] = findPair(state, SYMBOL_POOL[3]!);
    const [e1] = findPair(state, SYMBOL_POOL[4]!);

    const afterA = selectCard(selectCard(state, a1.id), a2.id);
    const afterB = selectCard(selectCard(afterA, b1.id), b2.id);
    const afterC = selectCard(selectCard(afterB, c1.id), c2.id);
    const mismatch = selectCard(selectCard(afterC, d1.id), e1.id);
    const resolved = resolveMismatch(mismatch);
    const afterD = selectCard(selectCard(resolved, d1.id), d2.id);

    expect(afterA.score).toBe(100);
    expect(afterB.score).toBe(225);
    expect(afterC.score).toBe(375);
    expect(afterC.currentStreak).toBe(3);
    expect(mismatch.score).toBe(375);
    expect(mismatch.currentStreak).toBe(0);
    expect(mismatch.maxStreak).toBe(3);
    expect(afterD.score).toBe(475);
    expect(afterD.currentStreak).toBe(1);
  });

  it('consumes resonance energy for a hint without touching the score', () => {
    // 0 星光 + 1 能量：旧适配层同样只消耗共鸣，成绩保持不变。
    const fresh = startChallenge();
    const zeroScoreHint = useHint(fresh);

    expect(zeroScoreHint.score).toBe(0);
    expect(zeroScoreHint.hintUsed).toBe(true);
    expect(zeroScoreHint.resonanceEnergy).toBe(0);
    expect(useHint(zeroScoreHint)).toBe(zeroScoreHint);

    const state = startChallenge();
    const [a1, a2] = findPair(state, SYMBOL_POOL[0]!);
    const afterA = selectCard(selectCard(state, a1.id), a2.id);
    const hinted = useHint(afterA);

    expect(afterA.score).toBe(100);
    expect(hinted.score).toBe(100);
    expect(hinted.resonanceEnergy).toBe(0);
    expect(hinted.moves).toBe(1);
    expect(hinted.currentStreak).toBe(1);
    expect(hinted.hintUsed).toBe(true);
  });

  it('adds remaining-time and remaining-move bonuses only to a won game', () => {
    const state = startChallenge(
      challengeConfig({
        rows: 1,
        columns: 2,
        pairCount: 1,
        timeLimitSeconds: 10,
        moveLimit: 3,
      }),
    );
    const [first, second] = findPair(state, SYMBOL_POOL[0]!);
    const won = selectCard(selectCard(state, first.id), second.id);

    expect(state.status).toBe('playing');
    expect(calculateFinalScore(state)).toBeNull();
    expect(won.status).toBe('won');
    expect(won.score).toBe(100);
    expect(remainingMoves(won)).toBe(2);
    expect(calculateFinalScore(won)).toBe(190);
    expect(
      calculateFinalScore({
        ...won,
        score: -1000,
        remainingSeconds: 0,
        moveLimit: 0,
      }),
    ).toBe(0);
  });
});

describe('calculateStars', () => {
  it('throws unless the game is won', () => {
    const ready = createGame(['A'], deterministicRandom);
    const playing = selectCard(ready, ready.cards[0]!.id);

    expect(() => calculateStars(ready, 10)).toThrow(Error);
    expect(() => calculateStars(playing, 10)).toThrow(Error);
  });

  it('awards stars from the moves and seconds thresholds for eight pairs', () => {
    expect(calculateStars(wonState(8, 12), 64)).toBe(3);
    expect(calculateStars(wonState(8, 12), 65)).toBe(2);
    expect(calculateStars(wonState(8, 13), 64)).toBe(2);
    expect(calculateStars(wonState(8, 16), 120)).toBe(2);
    expect(calculateStars(wonState(8, 16), 121)).toBe(1);
    expect(calculateStars(wonState(8, 17), 0)).toBe(1);
  });

  it('scales the star thresholds with the pair count', () => {
    expect(calculateStars(wonState(6, 9), 48)).toBe(3);
    expect(calculateStars(wonState(6, 10), 48)).toBe(2);
    expect(calculateStars(wonState(10, 15), 80)).toBe(3);
    expect(calculateStars(wonState(10, 20), 150)).toBe(2);
    expect(calculateStars(wonState(10, 20), 151)).toBe(1);
    expect(calculateStars(wonState(10, 21), 0)).toBe(1);
  });

  it('rates a real won game played through selectCard', () => {
    const state = createGame(['A', 'B'], deterministicRandom);
    const [a1, a2] = findPair(state, 'A');
    const [b1, b2] = findPair(state, 'B');
    const afterA = selectCard(selectCard(state, a1.id), a2.id);
    const won = selectCard(selectCard(afterA, b1.id), b2.id);

    expect(won.status).toBe('won');
    expect(calculateStars(won, 10)).toBe(3);
    expect(calculateStars(won, 31)).toBe(1);
  });
});

describe('legacy hint adapter (not used by pet dispatch)', () => {
  it('flips the first unmatched pair in board order and starts the game from ready', () => {
    const state = createGame(SYMBOL_POOL.slice(0, 6), deterministicRandom);
    const firstUnmatched = state.cards.find(
      (candidate) => !candidate.isMatched,
    )!;
    const expectedPartner = state.cards.find(
      (candidate) =>
        !candidate.isMatched &&
        candidate.id !== firstUnmatched.id &&
        candidate.symbol === firstUnmatched.symbol,
    )!;

    const hinted = useHint(state);

    expect(hinted.hintUsed).toBe(true);
    expect(hinted.hintIds).toEqual([firstUnmatched.id, expectedPartner.id]);
    expect(expectedPartner.symbol).toBe(firstUnmatched.symbol);
    expect(state.cards.indexOf(firstUnmatched)).toBe(0);
    for (const id of hinted.hintIds) {
      const card = hinted.cards.find((candidate) => candidate.id === id);
      expect(card).toMatchObject({ isFlipped: true, isMatched: false });
    }
    expect(hinted.moves).toBe(0);
    expect(hinted.currentStreak).toBe(0);
    expect(hinted.maxStreak).toBe(0);
    expect(hinted.status).toBe('playing');
    expect(hinted.selectedIds).toEqual([]);
  });

  it('flips back the unmatched hinted cards and clears hintIds without touching moves or streaks', () => {
    const state = createLegacyPlayingGame();
    const hinted = useHint(state);
    const before = hinted.cards.find(
      (candidate) => candidate.id === hinted.hintIds[0],
    )!;

    const resolved = resolveHint(hinted);

    expect(resolved).not.toBe(hinted);
    expect(resolved.hintIds).toEqual([]);
    expect(resolved.hintUsed).toBe(true);
    expect(resolved.moves).toBe(0);
    expect(resolved.currentStreak).toBe(0);
    expect(resolved.status).toBe('playing');
    expect(resolved.cards.find((candidate) => candidate.id === before.id)?.isFlipped).toBe(false);
    expect(hinted.hintIds.length).toBe(2);
    expect(hinted.cards.find((candidate) => candidate.id === before.id)?.isFlipped).toBe(true);
  });

  it('ignores selectCard while a hint is showing and returns the same state', () => {
    const state = createLegacyPlayingGame();
    const hinted = useHint(state);
    const outside = hinted.cards.find(
      (candidate) => !hinted.hintIds.includes(candidate.id),
    )!;

    expect(selectCard(hinted, outside.id)).toBe(hinted);
    expect(selectCard(hinted, hinted.hintIds[0]!)).toBe(hinted);
  });

  it('ignores resolveHint when no hint is showing', () => {
    const state = createLegacyPlayingGame();

    expect(resolveHint(state)).toBe(state);
  });

  it('allows only one hint per game even after the previous hint was resolved', () => {
    const state = createLegacyPlayingGame();
    const once = useHint(state);
    const resolved = resolveHint(once);

    expect(useHint(resolved)).toBe(resolved);
    expect(resolved.hintUsed).toBe(true);
    expect(useHint(once)).toBe(once);
  });

  it('ignores the hint request while two cards are selected', () => {
    const state = createLegacyPlayingGame();
    const [first, second] = hintPairForBoard(state);
    const mismatched = selectCard(selectCard(state, first.id), second.id);

    expect(useHint(mismatched)).toBe(mismatched);
  });

  it('does not offer a hint after the game is won', () => {
    const state = createGame(['A', 'B'], deterministicRandom);
    const [a1, a2] = findPair(state, 'A');
    const [b1, b2] = findPair(state, 'B');
    const won = selectCard(
      selectCard(selectCard(selectCard(state, a1.id), a2.id), b1.id),
      b2.id,
    );

    expect(won.status).toBe('won');
    expect(useHint(won)).toBe(won);
  });

  it('keeps the hinted pair matched during hint resolution on a partially matched board', () => {
    const state = createGame(['A', 'B', 'C'], deterministicRandom);
    const [a1, a2] = findPair(state, 'A');
    const afterA = selectCard(selectCard(state, a1.id), a2.id);
    const firstTwoUnmatched = afterA.cards.filter(
      (candidate) => !candidate.isMatched,
    );

    const hinted = useHint(afterA);

    expect(hinted.hintIds).toEqual([
      firstTwoUnmatched[0]!.id,
      firstTwoUnmatched[1]!.id,
    ]);
    expect(
      firstTwoUnmatched[0]!.symbol === firstTwoUnmatched[1]!.symbol
        ? 'pair'
        : 'not-pair',
    ).toBe('pair');
    const resolved = resolveHint(hinted);
    for (const id of [a1.id, a2.id]) {
      const card = resolved.cards.find((candidate) => candidate.id === id);
      expect(card).toMatchObject({ isFlipped: true, isMatched: true });
    }
  });
});

describe('pet skill effect resolution', () => {
  it('covers only temporary unmatched reveal cards and retains the first selection', () => {
    const state = createLegacyPlayingGame();
    const [anchor, partner] = findPair(state, SYMBOL_POOL[0]!);
    const selected = selectCard(state, anchor.id);
    const revealed: GameState = {
      ...selected,
      cards: selected.cards.map((card) =>
        card.id === partner.id ? { ...card, isFlipped: true } : card,
      ),
      hintUsed: true,
      hintIds: [anchor.id, partner.id],
      skillEffect: {
        petId: 'tuan-yi-zai',
        kind: 'reveal',
        anchorId: anchor.id,
        partnerId: partner.id,
        revealedIds: [anchor.id, partner.id],
        temporaryFlipIds: [partner.id],
      },
      resonanceEnergy: 0,
    };

    const resolved = resolveHint(revealed);

    expect(resolved.selectedIds).toEqual([anchor.id]);
    expect(resolved.hintIds).toEqual([]);
    expect(resolved.skillEffect).toBeNull();
    expect(resolved.cards.find((card) => card.id === anchor.id)?.isFlipped).toBe(true);
    expect(resolved.cards.find((card) => card.id === partner.id)?.isFlipped).toBe(false);

    const matchedPartner: GameState = {
      ...revealed,
      cards: revealed.cards.map((card) =>
        card.id === partner.id ? { ...card, isMatched: true } : card,
      ),
    };
    const resolvedMatch = resolveHint(matchedPartner);
    expect(resolvedMatch.cards.find((card) => card.id === partner.id)).toMatchObject({
      isFlipped: true,
      isMatched: true,
    });
  });

  it('clears candidate effects without flipping cards or clearing the anchor', () => {
    const state = createLegacyPlayingGame();
    const anchor = state.cards[0]!;
    const partner = state.cards.find(
      (card) => card.id !== anchor.id && card.symbol === anchor.symbol,
    )!;
    const selected = selectCard(state, anchor.id);
    const withEffect: GameState = {
      ...selected,
      hintUsed: true,
      hintIds: [partner.id],
      skillEffect: {
        petId: 'pu-tong',
        kind: 'candidates',
        anchorId: anchor.id,
        candidateIds: [partner.id],
      },
      resonanceEnergy: 0,
    };

    const resolved = resolveHint(withEffect);

    expect(resolved.cards).toBe(withEffect.cards);
    expect(resolved.selectedIds).toEqual([anchor.id]);
    expect(resolved.hintIds).toEqual([]);
    expect(resolved.skillEffect).toBeNull();
    expect(resolved.hintUsed).toBe(true);
    expect(resolved.resonanceEnergy).toBe(0);
  });
});

describe('resonance energy', () => {
  it('rejects the hint when the energy is exhausted even if nothing else blocks it', () => {
    const state = startChallenge();
    const drained = { ...state, resonanceEnergy: 0, hintUsed: false };

    expect(useHint(drained)).toBe(drained);
    expect(drained.status).toBe('playing');
    expect(drained.hintUsed).toBe(false);
    expect(drained.selectedIds).toEqual([]);
    expect(drained.hintIds).toEqual([]);
  });

  it('still rejects the hint when hintUsed is set even with energy left', () => {
    const state = startChallenge();
    const consumed = { ...state, hintUsed: true, resonanceEnergy: 1 };

    expect(useHint(consumed)).toBe(consumed);
    expect(consumed.resonanceEnergy).toBe(1);
  });

  it('rejects a second hint after the first one was resolved', () => {
    const state = startChallenge();
    const hinted = useHint(state);
    const resolved = resolveHint(hinted);

    expect(useHint(resolved)).toBe(resolved);
    expect(resolved.hintUsed).toBe(true);
    expect(resolved.resonanceEnergy).toBe(0);
  });

  it('resets the energy back to 1 on every createGame entry point', () => {
    const used = useHint(startChallenge());
    expect(used.resonanceEnergy).toBe(0);

    expect(createGame(['A', 'B'], deterministicRandom).resonanceEnergy).toBe(1);
    expect(
      createGameForLevel(LEVEL_CONFIGS[0]!, deterministicRandom)
        .resonanceEnergy,
    ).toBe(1);
    expect(
      createGameForDifficulty('easy', deterministicRandom).resonanceEnergy,
    ).toBe(1);

    // 重试（重新建局）后能量恢复，可再次使用提示。
    const retried = startChallenge();
    const rehinted = useHint(retried);
    expect(rehinted.resonanceEnergy).toBe(0);
    expect(rehinted.hintUsed).toBe(true);
    expect(rehinted.status).toBe('playing');
  });

  it('keeps the old ready-state behaviour: a hint starts the game and drains energy', () => {
    const state = createGame(['A', 'B'], deterministicRandom);
    const hinted = useHint(state);

    expect(state.status).toBe('ready');
    expect(hinted.status).toBe('playing');
    expect(hinted.hintUsed).toBe(true);
    expect(hinted.resonanceEnergy).toBe(0);
    expect(hinted.score).toBe(0);
    expect(hinted.moves).toBe(0);
    expect(hinted.currentStreak).toBe(0);
  });

  it('does not spend energy on rejected hint requests in non-playable states', () => {
    const preview = createGameForLevel(LEVEL_CONFIGS[0]!, deterministicRandom);
    const mismatchBoard = createLegacyPlayingGame();
    const [first, second] = hintPairForBoard(mismatchBoard);
    const withSelection = selectCard(
      selectCard(mismatchBoard, first.id),
      second.id,
    );
    const lost = startChallenge(challengeConfig({ timeLimitSeconds: 1 }));
    const lostState = tickCountdown(lost, 1);

    for (const blocked of [preview, withSelection, lostState]) {
      const before = blocked.resonanceEnergy;
      expect(useHint(blocked)).toBe(blocked);
      expect(blocked.resonanceEnergy).toBe(before);
      expect(blocked.resonanceEnergy).toBe(1);
    }
  });
});

describe('best score storage keys', () => {
  it('returns a versioned per-difficulty key', () => {
    expect(bestScoreKey('easy')).toBe('memory-match:best:v2:easy');
    expect(bestScoreKey('standard')).toBe('memory-match:best:v2:standard');
    expect(bestScoreKey('hard')).toBe('memory-match:best:v2:hard');
    expect(bestScoreKey('easy')).not.toBe(bestScoreKey('hard'));
  });

  it('rejects unknown difficulty ids', () => {
    expect(() => bestScoreKey('impossible' as DifficultyId)).toThrow(Error);
  });

  it('keeps the legacy v1 key available for standard-score migration', () => {
    expect(LEGACY_BEST_SCORE_KEY).toBe('memory-match:best:v1');
    const legacy = parseBestScore({ moves: 8, seconds: 30 });

    expect(legacy).toEqual({ moves: 8, seconds: 30 });
    if (legacy !== null) {
      expect(isBetterScore({ moves: 9, seconds: 10 }, legacy)).toBe(false);
      expect(isBetterScore({ moves: 7, seconds: 99 }, legacy)).toBe(true);
      expect(isBetterScore({ moves: 8, seconds: 29 }, legacy)).toBe(true);
    }
  });
});

describe('createGame legacy compatibility and immutability', () => {
  it('keeps createGame(symbols, random) behaviour on the default board', () => {
    const state = createGame(undefined, deterministicRandom);
    const explicit = createGame(DEFAULT_SYMBOLS, deterministicRandom);

    expect(state).toEqual(explicit);
    expect(state.cards.map((card) => card.id)).toEqual([
      'card-1',
      'card-2',
      'card-3',
      'card-4',
      'card-5',
      'card-6',
      'card-7',
      'card-8',
      'card-9',
      'card-10',
      'card-11',
      'card-12',
      'card-13',
      'card-14',
      'card-15',
      'card-0',
    ]);
  });

  it('returns a fresh state per createGame call without shared references', () => {
    const first = createGame(['A', 'B'], deterministicRandom);
    const second = createGame(['A', 'B'], deterministicRandom);

    expect(first).toEqual(second);
    expect(first).not.toBe(second);
    expect(first.cards[0]).not.toBe(second.cards[0]);
    expect(first.cards[0]!.id).toBe(second.cards[0]!.id);
  });

  it('updates streak and hint fields immutably and keeps new fields on every path', () => {
    const state = createGame(['A', 'B'], deterministicRandom);
    const [a1, a2] = findPair(state, 'A');
    const [b1, b2] = findPair(state, 'B');
    const afterA = selectCard(selectCard(state, a1.id), a2.id);
    const won = selectCard(selectCard(afterA, b1.id), b2.id);
    const hinted = useHint(state);

    expect(afterA).not.toBe(state);
    expect(afterA.cards.find((card) => card.id === a1.id)).not.toBe(a1);
    expect(afterA.cards.find((card) => card.id === b1.id)).toBe(b1);
    expect(afterA.hintIds).toEqual([]);
    expect(state.currentStreak).toBe(0);
    expect(state.maxStreak).toBe(0);
    expect(state.hintUsed).toBe(false);
    expect(won.currentStreak).toBe(2);
    expect(won.hintUsed).toBe(false);
    expect(hinted).not.toBe(state);
    expect(hinted.cards.find((card) => card.id === hinted.hintIds[0])).not.toBe(
      state.cards.find((card) => card.id === hinted.hintIds[0]),
    );
    expect(state.hintIds).toEqual([]);
    expect(state.status).toBe('ready');
  });
});

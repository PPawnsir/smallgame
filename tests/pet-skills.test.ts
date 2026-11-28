import { describe, expect, it } from 'vitest';
import { LEVEL_CONFIGS, type LevelConfig } from '../miniprogram/utils/challenge';
import {
  createGame,
  createGameForLevel,
  endPreview,
  resolvePetSkill,
  selectCard,
  type Card,
  type GameState,
} from '../miniprogram/utils/game';
import {
  DOUHAOWEI_SKILL,
  PET_SKILL_REGISTRY,
  PUTONG_SKILL,
  TUANYIZAI_SKILL,
  canUsePetSkill,
  getPetSkill,
  usePetSkill,
} from '../miniprogram/utils/pet-skills';
import {
  createPetMeta,
  type PetId,
  type PetMeta,
} from '../miniprogram/utils/pets';

const PET_IDS: readonly PetId[] = ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai'];

function metaWith(overrides: Partial<PetMeta> = {}): PetMeta {
  return { ...createPetMeta(), ...overrides };
}

function ownedActive(petId: PetId): PetMeta {
  return metaWith({ ownedPetIds: [petId], activePetId: petId });
}

function playingGame(config: LevelConfig = LEVEL_CONFIGS[0]!): GameState {
  return endPreview(createGameForLevel(config, () => 0));
}

function selectedGame(config: LevelConfig = LEVEL_CONFIGS[0]!): {
  game: GameState;
  anchor: Card;
  partner: Card;
} {
  const started = playingGame(config);
  const anchor = started.cards[0]!;
  const partner = started.cards.find(
    (card) => card.id !== anchor.id && card.symbol === anchor.symbol,
  );
  if (partner === undefined) {
    throw new Error('Expected a partner for the selected card');
  }
  return { game: selectCard(started, anchor.id), anchor, partner };
}

function expectRejected(meta: PetMeta, game: GameState): void {
  const energy = game.resonanceEnergy;
  expect(canUsePetSkill(meta, game)).toBe(false);
  expect(usePetSkill(meta, game)).toBe(game);
  expect(game.resonanceEnergy).toBe(energy);
  expect(game.hintUsed).toBe(false);
  expect(game.skillEffect).toBeNull();
}

function expectSuccessfulCommonRules(before: GameState, after: GameState): void {
  expect(after).not.toBe(before);
  expect(after.resonanceEnergy).toBe(before.resonanceEnergy - 1);
  expect(after.hintUsed).toBe(true);
  expect(after.selectedIds).toEqual(before.selectedIds);
  expect(after.moves).toBe(before.moves);
  expect(after.currentStreak).toBe(before.currentStreak);
  expect(after.maxStreak).toBe(before.maxStreak);
  expect(after.score).toBe(before.score);
  expect(before.resonanceEnergy).toBe(1);
  expect(before.hintUsed).toBe(false);
  expect(before.skillEffect).toBeNull();
}

describe('three-pet skill registry', () => {
  it('registers three distinct real handlers at cost 1', () => {
    expect(Object.keys(PET_SKILL_REGISTRY)).toEqual(PET_IDS);
    expect(PET_SKILL_REGISTRY['pu-tong']).toBe(PUTONG_SKILL);
    expect(PET_SKILL_REGISTRY['dou-hao-wei']).toBe(DOUHAOWEI_SKILL);
    expect(PET_SKILL_REGISTRY['tuan-yi-zai']).toBe(TUANYIZAI_SKILL);
    expect(new Set(PET_IDS.map((id) => PET_SKILL_REGISTRY[id].use)).size).toBe(3);
    for (const petId of PET_IDS) {
      expect(getPetSkill(petId)).toBe(PET_SKILL_REGISTRY[petId]);
      expect(PET_SKILL_REGISTRY[petId].cost).toBe(1);
    }
  });

  it('has no unknown or prototype fallback registration', () => {
    for (const petId of ['ghost', '__proto__', null, undefined]) {
      expect(getPetSkill(petId)).toBeNull();
    }
  });
});

describe('pet ownership and equipment guards', () => {
  it('rejects no pet, unowned or unequipped pets without spending energy', () => {
    const { game } = selectedGame();
    const invalidMetas = [
      createPetMeta(),
      metaWith({ ownedPetIds: ['pu-tong'] }),
      metaWith({ activePetId: 'pu-tong' }),
      metaWith({ ownedPetIds: ['dou-hao-wei'], activePetId: 'pu-tong' }),
    ];
    for (const meta of invalidMetas) {
      expectRejected(meta, game);
    }
  });

  it('does not let a directly called handler impersonate another carried pet', () => {
    const { game } = selectedGame();
    for (const skill of [PUTONG_SKILL, DOUHAOWEI_SKILL, TUANYIZAI_SKILL]) {
      const wrongPet = PET_IDS.find((id) => id !== skill.petId)!;
      const meta = ownedActive(wrongPet);
      expect(skill.canUse(meta, game)).toBe(false);
      expect(skill.use(meta, game)).toBe(game);
    }
  });
});

describe('unified skill state-machine guards', () => {
  it('allows exactly one selected card in playing and rejects every other phase or selection count', () => {
    for (const petId of PET_IDS) {
      const { game, anchor, partner } = selectedGame();
      const showing = usePetSkill(ownedActive('pu-tong'), game);
      const blocked: GameState[] = [
        { ...game, status: 'ready' },
        { ...game, status: 'preview' },
        { ...game, status: 'won' },
        { ...game, status: 'lost' },
        playingGame(),
        { ...game, selectedIds: [anchor.id, partner.id] },
        { ...game, hintIds: [partner.id] },
        { ...game, hintUsed: true },
        { ...showing, hintUsed: false, hintIds: [], resonanceEnergy: 1 },
        { ...game, selectedIds: ['missing'] },
        { ...playingGame(), selectedIds: [anchor.id] },
        {
          ...game,
          cards: game.cards.map((card) =>
            card.id === anchor.id ? { ...card, isMatched: true } : card,
          ),
        },
      ];

      for (const state of blocked) {
        const energy = state.resonanceEnergy;
        expect(canUsePetSkill(ownedActive(petId), state)).toBe(false);
        expect(usePetSkill(ownedActive(petId), state)).toBe(state);
        expect(state.resonanceEnergy).toBe(energy);
      }
      expect(canUsePetSkill(ownedActive(petId), game)).toBe(true);
    }
  });

  it('rejects exhausted or invalid energy without changing the game', () => {
    for (const petId of PET_IDS) {
      const { game } = selectedGame();
      for (const resonanceEnergy of [0, -1, 0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
        const state = { ...game, resonanceEnergy };
        expect(usePetSkill(ownedActive(petId), state)).toBe(state);
        expect(canUsePetSkill(ownedActive(petId), state)).toBe(false);
        expect(state).toMatchObject({ resonanceEnergy, hintUsed: false, skillEffect: null });
      }
    }
  });

  it('spends exactly one energy only on success and preserves score, moves, streaks and selection', () => {
    for (const petId of PET_IDS) {
      const selected = selectedGame();
      const game: GameState = {
        ...selected.game,
        score: 275,
        moves: 3,
        currentStreak: 2,
        maxStreak: 4,
      };
      const meta = ownedActive(petId);

      expect(canUsePetSkill(meta, game)).toBe(true);
      const used = usePetSkill(meta, game);
      expectSuccessfulCommonRules(game, used);
      expect(usePetSkill(meta, used)).toBe(used);
      expect(canUsePetSkill(meta, used)).toBe(false);

      const resolved = resolvePetSkill(used);
      expect(resolved.selectedIds).toEqual([selected.anchor.id]);
      expect(resolved.skillEffect).toBeNull();
      expect(resolved.hintIds).toEqual([]);
      expect(resolved.score).toBe(275);
      expect(resolved.moves).toBe(3);
      expect(resolved.currentStreak).toBe(2);
      expect(resolved.maxStreak).toBe(4);
      expect(usePetSkill(meta, resolved)).toBe(resolved);
      expect(canUsePetSkill(meta, resolved)).toBe(false);
    }
  });
});

describe('Pu Tong candidate skill', () => {
  it('creates 2-4 board-ordered back-side candidates including the partner without flipping answers', () => {
    for (const config of [LEVEL_CONFIGS[0]!, LEVEL_CONFIGS[2]!]) {
      const { game, anchor, partner } = selectedGame(config);
      const used = usePetSkill(ownedActive('pu-tong'), game);
      const effect = used.skillEffect;
      if (effect?.kind !== 'candidates') {
        throw new Error('Expected a candidate effect');
      }

      expectSuccessfulCommonRules(game, used);
      expect(effect.petId).toBe('pu-tong');
      expect(effect.anchorId).toBe(anchor.id);
      expect(effect.candidateIds.length).toBeGreaterThanOrEqual(2);
      expect(effect.candidateIds.length).toBeLessThanOrEqual(4);
      expect(new Set(effect.candidateIds).size).toBe(effect.candidateIds.length);
      expect(effect.candidateIds).toContain(partner.id);
      expect(effect.candidateIds).not.toContain(anchor.id);
      expect(effect).not.toHaveProperty('partnerId');
      expect(used.hintIds).toEqual(effect.candidateIds);
      expect(used.cards).toBe(game.cards);
      expect(effect.candidateIds).toEqual(
        [...effect.candidateIds].sort(
          (left, right) =>
            game.cards.findIndex((card) => card.id === left) -
            game.cards.findIndex((card) => card.id === right),
        ),
      );
      for (const id of effect.candidateIds) {
        expect(used.cards.find((card) => card.id === id)).toMatchObject({
          isFlipped: false,
          isMatched: false,
        });
      }
      if (config === LEVEL_CONFIGS[2]) {
        expect(effect.candidateIds).toHaveLength(4);
      }
    }
  });

  it('clears only the candidate display and leaves every card and the first selection intact', () => {
    const { game, anchor, partner } = selectedGame();
    const used = usePetSkill(ownedActive('pu-tong'), game);
    const resolved = resolvePetSkill(used);

    expect(resolved.cards).toBe(used.cards);
    expect(resolved.selectedIds).toEqual([anchor.id]);
    expect(resolved.cards.find((card) => card.id === anchor.id)?.isFlipped).toBe(true);
    expect(resolved.cards.find((card) => card.id === partner.id)?.isFlipped).toBe(false);
    expect(resolved.hintUsed).toBe(true);
    expect(resolved.resonanceEnergy).toBe(0);
  });

  it('rejects rather than inventing a second candidate when only the final partner is face down', () => {
    const started = createGame(['A'], () => 0);
    const game = selectCard(started, started.cards[0]!.id);
    expect(game.cards.filter((card) => !card.isFlipped && !card.isMatched)).toHaveLength(1);
    expectRejected(ownedActive('pu-tong'), game);
  });
});

function directionSelection(anchorId: string): { game: GameState; partner: Card } {
  const symbols = [
    'A', 'B', 'C', 'D',
    'E', 'F', 'G', 'A',
    'B', 'C', 'D', 'E',
    'H', 'H', 'G', 'F',
  ];
  const base = createGame(symbols, () => 0);
  const cards = symbols.map((symbol, index) => ({
    id: `card-${index}`,
    symbol,
    isFlipped: false,
    isMatched: false,
  }));
  const anchorIndex = cards.findIndex((card) => card.id === anchorId);
  const partner = cards.find(
    (card) => card.id !== anchorId && card.symbol === cards[anchorIndex]!.symbol,
  );
  if (partner === undefined) {
    throw new Error('Missing direction fixture partner');
  }
  const started: GameState = { ...base, cards, columns: 4, status: 'playing' };
  return { game: selectCard(started, anchorId), partner };
}

describe('Douhaowei direction and footprint skill', () => {
  it('uses board columns for relative directions and never flips or identifies the partner', () => {
    const cases = [
      { anchorId: 'card-0', direction: 'down-right', label: '右下方', arrow: '↘', rowDelta: 1, columnDelta: 3, footprintCount: 4 },
      { anchorId: 'card-7', direction: 'up-left', label: '左上方', arrow: '↖', rowDelta: -1, columnDelta: -3, footprintCount: 4 },
      { anchorId: 'card-1', direction: 'down-left', label: '左下方', arrow: '↙', rowDelta: 2, columnDelta: -1, footprintCount: 3 },
      { anchorId: 'card-6', direction: 'down', label: '下方', arrow: '↓', rowDelta: 2, columnDelta: 0, footprintCount: 2 },
    ] as const;

    for (const testCase of cases) {
      const { game, partner } = directionSelection(testCase.anchorId);
      const used = usePetSkill(ownedActive('dou-hao-wei'), game);
      const effect = used.skillEffect;
      if (effect?.kind !== 'direction') {
        throw new Error('Expected a direction effect');
      }

      expectSuccessfulCommonRules(game, used);
      expect(effect).toMatchObject({
        petId: 'dou-hao-wei',
        anchorId: testCase.anchorId,
        direction: testCase.direction,
        directionLabel: testCase.label,
        arrow: testCase.arrow,
        rowDelta: testCase.rowDelta,
        columnDelta: testCase.columnDelta,
        footprintCount: testCase.footprintCount,
      });
      expect(effect).not.toHaveProperty('partnerId');
      expect(used.hintIds).toEqual([testCase.anchorId]);
      expect(used.cards).toBe(game.cards);
      expect(used.cards.find((card) => card.id === partner.id)?.isFlipped).toBe(false);

      const resolved = resolvePetSkill(used);
      expect(resolved.cards).toBe(used.cards);
      expect(resolved.selectedIds).toEqual([testCase.anchorId]);
      expect(resolved.cards.find((card) => card.id === testCase.anchorId)?.isFlipped).toBe(true);
    }
  });

  it('rejects invalid board column metadata without spending energy', () => {
    for (const columns of [0, -4, 1.5, Number.NaN]) {
      const selected = directionSelection('card-0');
      const game = { ...selected.game, columns };
      expectRejected(ownedActive('dou-hao-wei'), game);
    }
  });

  it('builds the production true/decoy VM at the real partner calculation for every level', () => {
    LEVEL_CONFIGS.forEach((config, index) => {
      const { game, anchor, partner } = selectedGame(config);
      const first = usePetSkill(ownedActive('dou-hao-wei'), game);
      const second = usePetSkill(ownedActive('dou-hao-wei'), game);
      const effect = first.skillEffect;
      if (effect?.kind !== 'direction' || effect.footprints === undefined) {
        throw new Error('Expected shared direction footprints');
      }
      const vm = effect.footprints;
      const required = index < 3 ? 2 : 3;
      expect(vm.pathCount).toEqual({ total: required, required, shortfall: 0 });
      expect(second.skillEffect).toEqual(effect);
      expect(effect.footprintTruth?.partnerCardId).toBe(partner.id);
      expect(effect).not.toHaveProperty('partnerId');
      expect(vm.paths.filter((path) => path.endpointCardId === partner.id)).toHaveLength(1);
      expect(new Set(vm.paths.map((path) => path.styleKey)).size).toBe(1);
      expect(JSON.stringify(vm)).not.toMatch(/isReal|partnerCardId|truePathStableId/);
      for (const path of vm.paths) {
        const endpoint = game.cards.find((card) => card.id === path.endpointCardId)!;
        expect(endpoint).toMatchObject({ isFlipped: false, isMatched: false });
        expect(path.cells[0]).toEqual(vm.anchorCell);
        expect(path.footprintCount).toBe(path.cells.length - 1);
      }
      expect(first.hintIds).toEqual([anchor.id]);
    });
  });

  it('reports a real shortfall on the final pair rather than inventing a decoy', () => {
    const selected = selectedGame(LEVEL_CONFIGS[0]!);
    const game: GameState = {
      ...selected.game,
      cards: selected.game.cards.map((card) =>
        card.id === selected.anchor.id || card.id === selected.partner.id
          ? card
          : card.id === selected.game.cards.find((entry) =>
              entry.id !== selected.anchor.id && entry.id !== selected.partner.id)?.id
            ? { ...card, isMatched: true }
            : { ...card, isFlipped: true }),
    };
    const used = usePetSkill(ownedActive('dou-hao-wei'), game);
    const effect = used.skillEffect;
    if (effect?.kind !== 'direction') throw new Error('Expected direction effect');
    expect(effect.footprints?.pathCount).toEqual({ total: 1, required: 2, shortfall: 1 });
    expect(effect.footprints?.paths[0]?.endpointCardId).toBe(selected.partner.id);
  });

  it('uses the original selectCard after resolvePetSkill with no extra match/mismatch penalty', () => {
    const { game, partner } = directionSelection('card-0');
    const anchorId = game.selectedIds[0]!;
    const used = usePetSkill(ownedActive('dou-hao-wei'), game);
    const effect = used.skillEffect;
    if (effect?.kind !== 'direction' || effect.footprints === undefined) {
      throw new Error('Expected shared direction footprints');
    }
    const decoy = effect.footprints.paths.find((path) => path.endpointCardId !== partner.id)!;
    const resolved = resolvePetSkill(used);
    const matched = selectCard(resolved, partner.id);
    const mismatched = selectCard(resolved, decoy.endpointCardId);

    expect(matched.moves).toBe(resolved.moves + 1);
    expect(matched.resonanceEnergy).toBe(resolved.resonanceEnergy);
    expect(matched.score).toBe(resolved.score + 100);
    expect(matched.selectedIds).toEqual([]);
    expect(matched.cards.find((card) => card.id === partner.id)).toMatchObject({
      isFlipped: true, isMatched: true,
    });
    expect(mismatched.moves).toBe(resolved.moves + 1);
    expect(mismatched.resonanceEnergy).toBe(resolved.resonanceEnergy);
    expect(mismatched.score).toBe(resolved.score);
    expect(mismatched.selectedIds).toEqual([anchorId, decoy.endpointCardId]);
    expect(mismatched.currentStreak).toBe(0);
  });
});

describe('Tuanyizai precise reveal skill', () => {
  it('briefly flips the selected anchor and its exact partner, then covers only temporary unmatched cards', () => {
    const { game, anchor, partner } = selectedGame(LEVEL_CONFIGS[2]!);
    const unrelated = game.cards.find(
      (card) => card.id !== anchor.id && card.id !== partner.id,
    )!;
    const used = usePetSkill(ownedActive('tuan-yi-zai'), game);
    const effect = used.skillEffect;
    if (effect?.kind !== 'reveal') {
      throw new Error('Expected a reveal effect');
    }

    expectSuccessfulCommonRules(game, used);
    expect(effect).toMatchObject({
      petId: 'tuan-yi-zai',
      anchorId: anchor.id,
      partnerId: partner.id,
      revealedIds: [anchor.id, partner.id],
      temporaryFlipIds: [partner.id],
    });
    expect(used.hintIds).toEqual([anchor.id, partner.id]);
    expect(used.cards.find((card) => card.id === anchor.id)?.isFlipped).toBe(true);
    expect(used.cards.find((card) => card.id === partner.id)?.isFlipped).toBe(true);
    expect(used.cards.find((card) => card.id === unrelated.id)).toBe(unrelated);

    // 非技能临时翻开的卡即使未匹配，也不能被技能清理误盖。
    const withExternalFaceUp: GameState = {
      ...used,
      cards: used.cards.map((card) =>
        card.id === unrelated.id ? { ...card, isFlipped: true } : card,
      ),
    };
    const resolved = resolvePetSkill(withExternalFaceUp);
    expect(resolved.selectedIds).toEqual([anchor.id]);
    expect(resolved.cards.find((card) => card.id === anchor.id)?.isFlipped).toBe(true);
    expect(resolved.cards.find((card) => card.id === partner.id)?.isFlipped).toBe(false);
    expect(resolved.cards.find((card) => card.id === unrelated.id)?.isFlipped).toBe(true);

    const matchedPartner: GameState = {
      ...used,
      cards: used.cards.map((card) =>
        card.id === partner.id ? { ...card, isMatched: true } : card,
      ),
    };
    expect(
      resolvePetSkill(matchedPartner).cards.find((card) => card.id === partner.id),
    ).toMatchObject({ isFlipped: true, isMatched: true });
  });

  it('works on the final pair and still preserves the selected first card after cleanup', () => {
    const started = createGame(['A'], () => 0);
    const game = selectCard(started, started.cards[0]!.id);
    const used = usePetSkill(ownedActive('tuan-yi-zai'), game);

    expect(used.cards.every((card) => card.isFlipped && !card.isMatched)).toBe(true);
    const resolved = resolvePetSkill(used);
    expect(resolved.selectedIds).toEqual(game.selectedIds);
    expect(resolved.cards[0]?.isFlipped).toBe(true);
    expect(resolved.cards[1]?.isFlipped).toBe(false);
  });

  it('ignores stale resolution after a terminal state', () => {
    const { game } = selectedGame();
    const used = usePetSkill(ownedActive('tuan-yi-zai'), game);
    const lost: GameState = { ...used, status: 'lost' };
    expect(resolvePetSkill(lost)).toBe(lost);
  });
});

describe('skill availability and round reset', () => {
  it('rejects every pet when the selected card has no face-down unmatched partner', () => {
    const started = createGame(['A'], () => 0);
    const selected = selectCard(started, started.cards[0]!.id);
    const game: GameState = {
      ...selected,
      cards: selected.cards.map((card, index) =>
        index === 1 ? { ...card, symbol: 'B' } : card,
      ),
    };
    for (const petId of PET_IDS) {
      expectRejected(ownedActive(petId), game);
    }
  });

  it('naturally resets effect, display, usage and energy when a new round is constructed', () => {
    const { game } = selectedGame();
    const used = usePetSkill(ownedActive('tuan-yi-zai'), game);
    expect(used).toMatchObject({ resonanceEnergy: 0, hintUsed: true });

    const rebuilt = createGameForLevel(LEVEL_CONFIGS[0]!, () => 0);
    expect(rebuilt).toMatchObject({
      columns: LEVEL_CONFIGS[0]!.columns,
      resonanceEnergy: 1,
      hintUsed: false,
      hintIds: [],
      skillEffect: null,
    });
    const replay = selectCard(endPreview(rebuilt), rebuilt.cards[0]!.id);
    expect(canUsePetSkill(ownedActive('tuan-yi-zai'), replay)).toBe(true);
  });
});

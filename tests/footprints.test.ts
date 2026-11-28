import { describe, expect, it } from 'vitest';
import {
  FOOTPRINT_STYLE_KEY,
  LEVEL_GEOMETRY,
  buildFootprintVM,
  createFootprintSession,
  directionFromDelta,
  footprintLevelForBoard,
  footprintSeedForCards,
  isLegalFootprintPath,
  requiredPathCount,
  restoreFootprintSession,
  type FootprintCard,
  type FootprintInput,
} from '../miniprogram/utils/footprints.js';

function fixture(level: number, seed = 20261123, anchorIndex = 0): FootprintInput {
  const geometry = LEVEL_GEOMETRY[level]!;
  const count = geometry.rows * geometry.columns;
  const pairCount = count / 2;
  const partnerIndex = anchorIndex < pairCount ? anchorIndex + pairCount : anchorIndex - pairCount;
  const cards: FootprintCard[] = Array.from({ length: count }, (_, index) => ({
    id: `card-${index}`,
    symbol: `fruit-${index % pairCount}`,
    isFlipped: index === anchorIndex,
    isMatched: false,
  }));
  const anchorCell = { row: Math.floor(anchorIndex / geometry.columns), col: anchorIndex % geometry.columns };
  const partnerCell = { row: Math.floor(partnerIndex / geometry.columns), col: partnerIndex % geometry.columns };
  const direction = directionFromDelta(
    partnerCell.row - anchorCell.row,
    partnerCell.col - anchorCell.col,
  );
  if (direction === null) throw new Error('Fixture requires a direction');
  return {
    level,
    seed,
    selectedCard: { ...cards[anchorIndex]! },
    direction,
    partnerCardId: cards[partnerIndex]!.id,
    cards,
  };
}

function allKeys(value: unknown, keys = new Set<string>()): Set<string> {
  if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      keys.add(key);
      allKeys(child, keys);
    }
  }
  return keys;
}

describe('shared production/Lab footprint mechanism', () => {
  it('builds L1-L3 one real + one decoy and L4-L10 one real + two decoys from legal cards', () => {
    for (let level = 1; level <= 10; level += 1) {
      const input = fixture(level, 1000 + level);
      const { vm, truth } = buildFootprintVM(input);
      const required = level <= 3 ? 2 : 3;
      expect(requiredPathCount(level)).toBe(required);
      expect(vm.pathCount).toEqual({ total: required, required, shortfall: 0 });
      expect(vm.paths.filter((path) => path.endpointCardId === truth.partnerCardId)).toHaveLength(1);
      expect(new Set(vm.paths.map((path) => path.endpointCardId)).size).toBe(required);
      for (const path of vm.paths) {
        const endpoint = input.cards.find((card) => card.id === path.endpointCardId)!;
        expect(endpoint.isFlipped).toBe(false);
        expect(endpoint.isMatched).toBe(false);
        expect(path.styleKey).toBe(FOOTPRINT_STYLE_KEY);
        expect(isLegalFootprintPath(path.cells, vm.board.rows, vm.board.columns)).toBe(true);
        expect(path.footprintCount).toBe(path.cells.length - 1);
        if (path.endpointCardId !== truth.partnerCardId) {
          expect(path.endpointCardId).not.toBe(vm.anchorCardId);
        }
      }
    }
  });

  it('keeps the public VM answer-free and deterministically shuffles the real path position', () => {
    const positions = new Set<number>();
    for (let seed = 1; seed <= 40; seed += 1) {
      const input = fixture(7, seed, 4);
      const first = buildFootprintVM(input);
      const second = buildFootprintVM(JSON.parse(JSON.stringify(input)) as FootprintInput);
      expect(second.vm).toEqual(first.vm);
      const keys = allKeys(first.vm);
      for (const forbidden of ['isReal', 'partnerId', 'partnerCardId', 'truePathStableId', 'truth', 'decoy']) {
        expect(keys.has(forbidden)).toBe(false);
      }
      expect(new Set(first.vm.paths.map((path) => path.styleKey)).size).toBe(1);
      positions.add(first.vm.paths.findIndex((path) => path.stableId === first.truth.truePathStableId));
    }
    expect(positions.size).toBeGreaterThan(1);
  });

  it('reports shortfall instead of inventing cards and resolves legacy board geometry', () => {
    const input = fixture(1);
    input.cards[1]!.isMatched = true;
    input.cards[3]!.isFlipped = true;
    const { vm, truth } = buildFootprintVM(input);
    expect(vm.paths).toHaveLength(1);
    expect(vm.paths[0]!.endpointCardId).toBe(truth.partnerCardId);
    expect(vm.pathCount).toEqual({ total: 1, required: 2, shortfall: 1 });
    expect(footprintLevelForBoard(null, 16, 4)).toBe(5);
    expect(footprintLevelForBoard(6, 20, 5)).toBe(6);
    expect(footprintLevelForBoard(6, 16, 4)).toBeNull();
    expect(footprintSeedForCards(input.cards)).toBe(footprintSeedForCards([...input.cards]));
  });
});

describe('shared footprint session', () => {
  it('keeps tracking/exclusion mutually exclusive and reveals exactly once at 1200ms', () => {
    let revealCount = 0;
    const session = createFootprintSession({
      ...fixture(5),
      onReveal: () => { revealCount += 1; },
    });
    const [first, second] = session.getState().paths;
    expect(session.track(first!.stableId).ok).toBe(true);
    expect(session.exclude(first!.stableId).ok).toBe(true);
    expect(session.getState().paths[0]).toMatchObject({ tracked: false, excluded: true });
    expect(session.track(first!.stableId).ok).toBe(true);
    expect(session.exclude(second!.stableId).ok).toBe(true);
    expect(session.getState().paths[0]).toMatchObject({ tracked: true, excluded: false });
    expect(session.advance(1199)).toBe(true);
    expect(session.getState()).toMatchObject({ phase: 'performing', revealed: false, truePathStableId: null });
    expect(revealCount).toBe(0);
    session.advance(1);
    expect(session.getState()).toMatchObject({
      phase: 'complete', revealed: true,
      truePathStableId: session.getTruth().truePathStableId,
    });
    expect(revealCount).toBe(1);
    expect(session.advance(1)).toBe(false);
    expect(revealCount).toBe(1);
    const restored = restoreFootprintSession(JSON.parse(JSON.stringify(session.snapshot())));
    expect(restored.getState()).toEqual(session.getState());
  });

  it('uses an immediately revealed reduced-motion terminal state without repeat callbacks', () => {
    let revealCount = 0;
    const session = createFootprintSession({
      ...fixture(4),
      reducedMotion: true,
      onReveal: () => { revealCount += 1; },
    });
    expect(session.getState()).toMatchObject({
      phase: 'complete', animated: false, reducedMotion: true, revealed: true,
      truePathStableId: session.getTruth().truePathStableId,
    });
    expect(revealCount).toBe(1);
    expect(session.advance(1200)).toBe(false);
    expect(revealCount).toBe(1);
  });
});

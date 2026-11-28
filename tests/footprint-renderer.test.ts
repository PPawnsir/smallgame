import { describe, expect, it } from 'vitest';
import type { CardViewModel, CompanionGuideProperties, MemoryBoardProperties } from '../miniprogram/components/shared/game-contract';
import {
  buildSceneFrame,
  cardRectAt,
  createSceneDirectionOverlay,
  directionPathStableIdAtPoint,
  footprintStableIdAtPoint,
  sceneCardPerformanceAt,
  type SceneDirectionOverlay,
  type SceneFrame,
} from '../miniprogram/components/canvas-stage/scene-frame';
import { renderDirectionSkill } from '../miniprogram/components/canvas-stage/direction-renderer';
import type { Scene2DContext } from '../miniprogram/components/canvas-stage/renderer';
import { computeGameLayout } from '../miniprogram/utils/mobile-layout';
import type { PetSkillEffect } from '../miniprogram/utils/game';
import {
  buildFootprintVM,
  createFootprintSession,
  type FootprintInput,
} from '../miniprogram/utils/footprints.js';

class FakeContext {
  readonly calls: Array<{ name: string; args: readonly unknown[] }> = [];
  fillStyle = '';
  strokeStyle = '';
  lineWidth = 1;
  globalAlpha = 1;
  font = '';
  textAlign = 'start';
  textBaseline = 'alphabetic';
  private record(name: string, args: readonly unknown[] = []): void { this.calls.push({ name, args }); }
  save(): void { this.record('save'); }
  restore(): void { this.record('restore'); }
  setTransform(...args: number[]): void { this.record('setTransform', args); }
  beginPath(): void { this.record('beginPath'); }
  arc(...args: number[]): void { this.record('arc', args); }
  fill(): void { this.record('fill'); }
  stroke(): void { this.record('stroke', [this.strokeStyle, this.lineWidth]); }
  translate(...args: number[]): void { this.record('translate', args); }
  rotate(...args: number[]): void { this.record('rotate', args); }
  fillText(...args: unknown[]): void { this.record('fillText', args); }
  named(name: string): Array<{ name: string; args: readonly unknown[] }> {
    return this.calls.filter((call) => call.name === name);
  }
  asNative(): Scene2DContext { return this as unknown as Scene2DContext; }
}

const cards = Array.from({ length: 16 }, (_, index) => ({
  id: `card-${index}`,
  symbol: `fruit-${index % 8}`,
  isFlipped: index === 0,
  isMatched: false,
}));
const INPUT: FootprintInput = {
  level: 5,
  seed: 42,
  selectedCard: { ...cards[0]! },
  direction: 'down',
  partnerCardId: 'card-8',
  cards,
};
const BUILT = buildFootprintVM(INPUT);
const EFFECT: PetSkillEffect = {
  petId: 'dou-hao-wei', kind: 'direction', anchorId: 'card-0',
  direction: 'down', directionLabel: '下方', arrow: '↓',
  rowDelta: 2, columnDelta: 0, footprintCount: 2,
  footprints: BUILT.vm, footprintTruth: BUILT.truth,
};

function makeFrame(options: { overlay?: SceneDirectionOverlay; legacy?: boolean } = {}): SceneFrame {
  const effect = options.legacy === true
    ? { ...EFFECT, footprints: undefined, footprintTruth: undefined }
    : EFFECT;
  const layout = computeGameLayout({
    viewportWidth: 390, viewportHeight: 844, safeAreaTop: 20,
    rows: 4, columns: 4, cardCount: 16, scene: 'playing',
  });
  const viewCards: CardViewModel[] = cards.map((card) => ({
    id: card.id, symbol: card.symbol, image: '', faceUp: card.isFlipped,
    selected: card.id === 'card-0', mismatch: false, matched: false,
    hint: false, preview: false, candidate: false,
    directionAnchor: card.id === 'card-0', precise: false, skillAnchor: card.id === 'card-0',
  }));
  const board: MemoryBoardProperties = {
    cards: viewCards, rows: 4, columns: 4, interactive: false,
    progress: { matchedPairs: 0, totalPairs: 8, progressText: '0 / 8', pips: Array(8).fill(false) },
    skill: { kind: 'none', petId: '', anchorId: '' }, phase: 'active',
    boardTheme: 'none', staticBoardTheme: 'none', layoutRpx: layout,
  };
  const pet: CompanionGuideProperties = {
    hasPet: true, petId: 'dou-hao-wei', petName: '逗号尾', petImage: '',
    skillKind: 'direction', skillName: '真假足迹', phase: 'active',
    petMotion: 'idle', staticPetMotion: 'idle', petFacing: 'front',
    directionLabel: '下方', directionArrow: '↓', guide: '', meetLabel: '', compact: false,
  };
  return buildSceneFrame({
    board, pet, layout, phase: 'active', effect, directionOverlay: options.overlay,
    timestamp: 0, dpr: 1,
  });
}

describe('SceneFrame shared direction overlay', () => {
  it('uses the public VM by default without exposing truth or a pre-reveal stable id', () => {
    const frame = makeFrame();
    expect(frame.directionOverlay?.vm).toBe(BUILT.vm);
    expect(frame.directionOverlay?.state.truePathStableId).toBeNull();
    expect(JSON.stringify(frame.directionOverlay?.vm)).not.toContain('partnerCardId');
    expect(JSON.stringify(frame.directionOverlay?.vm)).not.toContain('isReal');
    // 新 overlay 下不能再按 rowDelta 单独推导并动画真实同伴。
    expect(sceneCardPerformanceAt(frame, BUILT.truth.partnerCardId)).toEqual({
      dx: 0, dy: 0, rotation: 0, stamp: null, scanned: false, illuminated: 0,
    });
  });

  it('hits a path by its stable public id and never by its answer identity', () => {
    const frame = makeFrame();
    const path = BUILT.vm.paths[0]!;
    const index = path.endpointCell.row * frame.board.columns + path.endpointCell.col;
    const rect = cardRectAt(frame.layout, index)!;
    const point = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    expect(directionPathStableIdAtPoint(frame, point)).toBe(path.stableId);
    expect(footprintStableIdAtPoint(frame, point)).toBe(path.stableId);
    expect(directionPathStableIdAtPoint(frame, { x: -1, y: -1 })).toBeNull();
  });
});

describe('direction-renderer unified overlay and legacy fallback', () => {
  it('draws every VM path with one style and highlights the true stable id only after reveal', () => {
    const session = createFootprintSession(INPUT);
    const performing = createSceneDirectionOverlay(BUILT.vm, {
      ...session.getState(), elapsedMs: 1200,
    });
    const before = new FakeContext();
    renderDirectionSkill(makeFrame({ overlay: performing }), before.asNative());
    const expectedPawFills = BUILT.vm.paths.reduce((sum, path) => sum + path.footprintCount * 4, 0);
    expect(before.named('fill')).toHaveLength(expectedPawFills);
    expect(before.named('stroke').filter((call) => call.args[0] === '#fff4cf')).toHaveLength(0);

    session.advance(1200);
    const revealed = createSceneDirectionOverlay(BUILT.vm, session.getState());
    const after = new FakeContext();
    renderDirectionSkill(makeFrame({ overlay: revealed }), after.asNative());
    expect(after.named('fill')).toHaveLength(expectedPawFills);
    expect(after.named('stroke').filter((call) => call.args[0] === '#fff4cf' && call.args[1] === 3)).toHaveLength(1);
  });

  it('retains the old single-path rendering when a legacy effect has no shared VM', () => {
    const frame = makeFrame({ legacy: true });
    expect(frame.directionOverlay).toBeNull();
    const context = new FakeContext();
    renderDirectionSkill(frame, context.asNative());
    expect(context.named('fillText').filter((call) => call.args[0] === '⌁')).toHaveLength(2);
    expect(context.named('fillText').some((call) => call.args[0] === '↓')).toBe(true);
  });
});

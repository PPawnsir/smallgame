import { describe, expect, it } from 'vitest';
import {
  COMPANION_EMPTY_GUIDE_TEXT,
  COMPANION_GUIDE_TEXTS,
  buildCompanionGuide,
  buildMemoryBoard,
} from '../miniprogram/components/shared/view-models';
import { buildLayoutRpx } from '../miniprogram/components/shared/layout-rpx';
import { computeGameLayout, type GameLayout } from '../miniprogram/utils/mobile-layout';
import { requireLevelConfig, type LevelConfig } from '../miniprogram/utils/challenge';
import { createPetMeta, type PetId, type PetMeta } from '../miniprogram/utils/pets';
import { COMPANION_IMAGE, PET_IMAGE_MAP, SYMBOL_IMAGE_MAP } from '../miniprogram/assets/manifest';
import { usePetSkill } from '../miniprogram/utils/pet-skills';
import {
  createGameForLevel,
  endPreview,
  resolvePetSkill,
  selectCard,
  tickCountdown,
  useHint,
  type GameState,
} from '../miniprogram/utils/game';

// 原生 companion-guide/memory-board 已退役；保留共享 VM 的技能、公平性与几何回归。
const L1 = requireLevelConfig(1);
const L2 = requireLevelConfig(2);
const L4 = requireLevelConfig(4);
const L6 = requireLevelConfig(6);
const L10 = requireLevelConfig(10);
function layoutFor(config: LevelConfig, viewportWidth: number, viewportHeight: number): GameLayout {
  return computeGameLayout({
    viewportWidth,
    viewportHeight,
    rows: config.rows,
    columns: config.columns,
    cardCount: config.rows * config.columns,
    scene: 'playing',
  });
}
const regularLayoutRpx = buildLayoutRpx(layoutFor(L4, 390, 844));
const denseLayoutRpx = buildLayoutRpx(layoutFor(L10, 320, 420));
function previewGame(): GameState { return createGameForLevel(L4, () => 0.99); }
function playingGame(): GameState { return endPreview(createGameForLevel(L4, () => 0.99)); }
function idOf(game: GameState, symbol: string, occurrence = 0): string {
  return game.cards.filter((card) => card.symbol === symbol).map((card) => card.id)[occurrence]!;
}
function pairIdsOf(game: GameState, symbol: string): [string, string] {
  const ids = game.cards.filter((card) => card.symbol === symbol).map((card) => card.id);
  return [ids[0]!, ids[1]!];
}
function wonGame(): GameState {
  const base = endPreview(createGameForLevel(L1, () => 0.99));
  const [apple1, apple2] = pairIdsOf(base, '🍎');
  const [pear1, pear2] = pairIdsOf(base, '🍐');
  return selectCard(selectCard(selectCard(selectCard(base, apple1), apple2), pear1), pear2);
}
function carriedPetMeta(petId: PetId): PetMeta {
  return { ...createPetMeta(), ownedPetIds: [petId], activePetId: petId };
}
function firstSelectedGame(): GameState {
  const game = playingGame();
  return selectCard(game, game.cards[0]!.id);
}

describe('共享陪伴 VM：六状态、三宠身份与方向文案', () => {
  it('preview/playing/hint/mismatch/won/lost 映射到六条独立单句', () => {
    const pet = carriedPetMeta('pu-tong');
    const guides = new Set<string>();
    const preview = buildCompanionGuide(previewGame(), undefined, pet).guide;
    expect(preview).toBe(COMPANION_GUIDE_TEXTS.preview);
    guides.add(preview);
    const playing = buildCompanionGuide(playingGame(), undefined, pet).guide;
    expect(playing).toBe(COMPANION_GUIDE_TEXTS.playing);
    guides.add(playing);
    const hint = buildCompanionGuide(useHint(playingGame()), undefined, pet).guide;
    expect(hint).toBe(COMPANION_GUIDE_TEXTS.hint);
    guides.add(hint);
    const mismatched = selectCard(
      selectCard(playingGame(), idOf(playingGame(), '🍎')),
      idOf(playingGame(), '🍐'),
    );
    const mismatch = buildCompanionGuide(mismatched, undefined, pet).guide;
    expect(mismatch).toBe(COMPANION_GUIDE_TEXTS.mismatch);
    guides.add(mismatch);
    const won = buildCompanionGuide(wonGame(), undefined, pet).guide;
    expect(won).toBe(COMPANION_GUIDE_TEXTS.won);
    guides.add(won);
    const lost = buildCompanionGuide(
      tickCountdown(endPreview(createGameForLevel(L1, () => 0.99)), 30),
      undefined,
      pet,
    ).guide;
    expect(lost).toBe(COMPANION_GUIDE_TEXTS.lostTime);
    guides.add(lost);
    expect(guides.size).toBe(6);
  });

  it('三宠身份/PNG/技能名来自 VM，空宠物不免费展示蒲瞳', () => {
    const expected = {
      'pu-tong': ['蒲瞳', 'candidates', '候选区域'],
      'dou-hao-wei': ['逗号尾', 'direction', '方向脚印'],
      'tuan-yi-zai': ['团翼仔', 'reveal', '精准照亮'],
    } as const;
    for (const petId of Object.keys(expected) as PetId[]) {
      const vm = buildCompanionGuide(playingGame(), regularLayoutRpx, carriedPetMeta(petId));
      const [name, kind, skillName] = expected[petId];
      expect(vm).toMatchObject({
        hasPet: true,
        petId,
        petName: name,
        petImage: PET_IMAGE_MAP[petId],
        skillKind: kind,
        skillName,
        petFacing: 'front',
      });
      expect(vm.petImage.endsWith('.svg')).toBe(false);
    }
    expect(COMPANION_IMAGE).toBe('/assets/companion/putong.png');
    const empty = buildCompanionGuide(playingGame(), regularLayoutRpx);
    expect(empty).toMatchObject({
      hasPet: false,
      petId: '',
      petName: '',
      petImage: '',
      guide: COMPANION_EMPTY_GUIDE_TEXT,
    });
    expect(buildCompanionGuide(playingGame(), denseLayoutRpx).compact).toBe(true);
  });

  it('逗号尾技能后 companion 与真实 effect 同向', () => {
    const used = usePetSkill(carriedPetMeta('dou-hao-wei'), firstSelectedGame());
    const effect = used.skillEffect;
    if (effect?.kind !== 'direction') throw new Error('Expected direction effect');
    const vm = buildCompanionGuide(used, regularLayoutRpx, carriedPetMeta('dou-hao-wei'));
    expect(vm.petFacing).toBe(effect.direction);
    expect(vm.directionLabel).toBe(effect.directionLabel);
    expect(vm.directionArrow).toBe(effect.arrow);
    expect(vm.guide).toContain(effect.directionLabel);
    expect(vm.guide).toContain(`${effect.footprintCount} 枚小脚印`);
  });
});

describe('共享棋盘 VM：三宠技能公平性与首卡保留', () => {
  it('三宠 kind 可区分，技能前后首卡 selected/faceUp 均保留', () => {
    const expected = {
      'pu-tong': 'candidates',
      'dou-hao-wei': 'direction',
      'tuan-yi-zai': 'reveal',
    } as const;
    for (const petId of Object.keys(expected) as PetId[]) {
      const selected = firstSelectedGame();
      const anchorId = selected.selectedIds[0]!;
      const used = usePetSkill(carriedPetMeta(petId), selected);
      expect(used.selectedIds).toEqual([anchorId]);
      const board = buildMemoryBoard(used, regularLayoutRpx);
      expect(board.skill.kind).toBe(expected[petId]);
      expect(board.skill.petId).toBe(petId);
      expect(board.skill.anchorId).toBe(anchorId);
      expect(board.interactive).toBe(false);
      expect(board.cards.find((card) => card.id === anchorId)).toMatchObject({
        selected: true,
        faceUp: true,
        skillAnchor: true,
      });
      const resolved = resolvePetSkill(used);
      expect(resolved.selectedIds).toEqual([anchorId]);
      expect(buildMemoryBoard(resolved, regularLayoutRpx).skill.kind).toBe('none');
      expect(buildMemoryBoard(resolved, regularLayoutRpx).cards.find((card) => card.id === anchorId))
        .toMatchObject({ selected: true, faceUp: true, skillAnchor: false });
    }
  });

  it('蒲瞳候选仅高亮背面区域，不进通用 hint，脏数据也不泄露牌面', () => {
    const used = usePetSkill(carriedPetMeta('pu-tong'), firstSelectedGame());
    const effect = used.skillEffect;
    if (effect?.kind !== 'candidates') throw new Error('Expected candidates effect');
    const board = buildMemoryBoard(used, regularLayoutRpx);
    if (board.skill.kind !== 'candidates') throw new Error('Expected candidates board VM');
    expect(board.skill.candidateIds).toEqual(effect.candidateIds);
    expect(board.skill).not.toHaveProperty('partnerId');
    const candidates = board.cards.filter((card) => card.candidate);
    expect(candidates.map((card) => card.id)).toEqual(effect.candidateIds);
    for (const card of candidates) {
      expect(card).toMatchObject({ faceUp: false, hint: false, precise: false, directionAnchor: false });
    }
    expect(board.cards.find((card) => card.id === effect.anchorId)?.candidate).toBe(false);
    const dirty: GameState = {
      ...used,
      cards: used.cards.map((card) =>
        effect.candidateIds.includes(card.id) ? { ...card, isFlipped: true } : card,
      ),
    };
    for (const card of buildMemoryBoard(dirty, regularLayoutRpx).cards.filter((item) => item.candidate)) {
      expect(card.faceUp).toBe(false);
    }
  });

  it('逗号尾只标方向锚点，团翼仔仅精准 revealedIds 一对 faceUp', () => {
    const directionGame = usePetSkill(carriedPetMeta('dou-hao-wei'), firstSelectedGame());
    const direction = directionGame.skillEffect;
    if (direction?.kind !== 'direction') throw new Error('Expected direction effect');
    const directionBoard = buildMemoryBoard(directionGame, regularLayoutRpx);
    if (directionBoard.skill.kind !== 'direction') throw new Error('Expected direction board VM');
    expect(directionBoard.skill).toMatchObject({
      direction: direction.direction,
      directionLabel: direction.directionLabel,
      arrow: direction.arrow,
      rowDelta: direction.rowDelta,
      columnDelta: direction.columnDelta,
      footprintCount: direction.footprintCount,
    });
    expect(directionBoard.skill).not.toHaveProperty('partnerId');
    expect(directionBoard.cards.filter((card) => card.directionAnchor).map((card) => card.id))
      .toEqual([direction.anchorId]);
    for (const card of directionBoard.cards.filter((item) => item.id !== direction.anchorId)) {
      expect(card).toMatchObject({ directionAnchor: false, faceUp: false, candidate: false, precise: false });
    }

    const revealGame = usePetSkill(carriedPetMeta('tuan-yi-zai'), firstSelectedGame());
    const reveal = revealGame.skillEffect;
    if (reveal?.kind !== 'reveal') throw new Error('Expected reveal effect');
    const revealBoard = buildMemoryBoard(revealGame, regularLayoutRpx);
    if (revealBoard.skill.kind !== 'reveal') throw new Error('Expected reveal board VM');
    expect(revealBoard.skill.revealedIds).toEqual(reveal.revealedIds);
    expect(revealBoard.skill.partnerId).toBe(reveal.partnerId);
    const precise = revealBoard.cards.filter((card) => card.precise);
    expect(precise.map((card) => card.id)).toEqual(reveal.revealedIds);
    expect(precise).toHaveLength(2);
    for (const card of precise) {
      expect(card).toMatchObject({ faceUp: true, hint: false, candidate: false, directionAnchor: false });
    }
    for (const card of revealBoard.cards.filter((item) => !reveal.revealedIds.includes(item.id))) {
      expect(card).toMatchObject({ precise: false, faceUp: false });
    }
  });
});

describe('共享棋盘 VM：卡片、水果、进度与几何', () => {
  it('preview 全牌 faceUp，playing 全背面，L10 三十张水果均来自 manifest', () => {
    const preview = buildMemoryBoard(previewGame(), regularLayoutRpx);
    expect(preview.interactive).toBe(false);
    expect(preview.cards.every((card) => card.faceUp && card.preview)).toBe(true);
    const playing = buildMemoryBoard(playingGame(), regularLayoutRpx);
    expect(playing.cards.every((card) => !card.faceUp && !card.preview)).toBe(true);
    const dense = buildMemoryBoard(createGameForLevel(L10, () => 0.99), denseLayoutRpx);
    expect(dense.cards).toHaveLength(30);
    for (const card of dense.cards) expect(card.image).toBe(SYMBOL_IMAGE_MAP[card.symbol] ?? '');
  });

  it('配对进度文本与 pips 同步', () => {
    const game = playingGame();
    const [apple1, apple2] = pairIdsOf(game, '🍎');
    const vm = buildMemoryBoard(selectCard(selectCard(game, apple1), apple2), regularLayoutRpx);
    expect(vm.progress).toMatchObject({ matchedPairs: 1, totalPairs: 6, progressText: '1 / 6 对共鸣' });
    expect(vm.progress.pips).toHaveLength(6);
    expect(vm.progress.pips.filter(Boolean)).toHaveLength(1);
  });

  it.each([
    ['L1', L1],
    ['L2', L2],
    ['L4', L4],
    ['L6', L6],
  ] as const)('%s：tile 恒等式、行列与 VM 牌数一致且 fits', (_name, config) => {
    const layout = buildLayoutRpx(layoutFor(config, 390, 844));
    const board = layout.board;
    expect(Math.abs(config.columns * board.cardWidth + (config.columns - 1) * board.gapX - board.width))
      .toBeLessThanOrEqual(1);
    expect(Math.abs(config.rows * board.cardHeight + (config.rows - 1) * board.gapY - board.height))
      .toBeLessThanOrEqual(1);
    expect(board.width).toBeLessThanOrEqual(layout.contentWidth + 1);
    expect(layout.fits).toBe(true);
    expect(layout.overflowY).toBe(0);
    const vm = buildMemoryBoard(endPreview(createGameForLevel(config, () => 0.99)), layout);
    expect(vm.columns).toBe(config.columns);
    expect(vm.rows).toBe(config.rows);
    expect(vm.cards).toHaveLength(config.rows * config.columns);
  });

  it('L10 小屏 30 卡完整，三宠技能复用同一 Grid/rpx 几何', () => {
    const layoutPx = layoutFor(L10, 320, 568);
    expect(layoutPx.fits).toBe(true);
    expect(layoutPx.overflowY).toBe(0);
    expect(layoutPx.board.cardWidth).toBeGreaterThanOrEqual(44);
    const expected = {
      'pu-tong': 'candidates',
      'dou-hao-wei': 'direction',
      'tuan-yi-zai': 'reveal',
    } as const;
    for (const [width, height] of [[320, 568], [390, 844]] as const) {
      const layout = buildLayoutRpx(layoutFor(L4, width, height));
      for (const petId of Object.keys(expected) as PetId[]) {
        const used = usePetSkill(carriedPetMeta(petId), firstSelectedGame());
        const board = buildMemoryBoard(used, layout);
        expect(board.skill.kind).toBe(expected[petId]);
        expect(board.layoutRpx).toBe(layout);
        const trackWidth = L4.columns * layout.board.cardWidth + (L4.columns - 1) * layout.board.gapX;
        expect(trackWidth).toBeLessThanOrEqual(layout.contentWidth + 0.1);
      }
    }
  });
});

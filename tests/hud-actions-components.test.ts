import { describe, expect, it } from 'vitest';
import {
  buildActionsViewModel,
  buildHudViewModel,
  MEET_CTA_TEXT,
} from '../miniprogram/components/shared/view-models';
import { buildLayoutRpx } from '../miniprogram/components/shared/layout-rpx';
import { computeGameLayout } from '../miniprogram/utils/mobile-layout';
import { requireLevelConfig } from '../miniprogram/utils/challenge';
import { createPetMeta, type PetId, type PetMeta } from '../miniprogram/utils/pets';
import {
  createGameForLevel,
  endPreview,
  selectCard,
  tickCountdown,
  type GameState,
} from '../miniprogram/utils/game';
import { usePetSkill } from '../miniprogram/utils/pet-skills';
import { PET_IMAGE_MAP } from '../miniprogram/assets/manifest';

// 原生 game-hud/game-actions 已退役；保留其仍被 Canvas UI 消费的共享 VM 领域回归。
const L1 = requireLevelConfig(1);
const L4 = requireLevelConfig(4);
const regularRpx = buildLayoutRpx(computeGameLayout({
  viewportWidth: 390,
  viewportHeight: 844,
  safeAreaTop: 44,
  safeAreaBottom: 34,
  rows: L4.rows,
  columns: L4.columns,
  cardCount: L4.rows * L4.columns,
  scene: 'playing',
}));
const denseRpx = buildLayoutRpx(computeGameLayout({
  viewportWidth: 320,
  viewportHeight: 420,
  rows: 6,
  columns: 5,
  cardCount: 30,
  scene: 'playing',
}));

function pairIdsOf(game: GameState, symbol: string): [string, string] {
  const ids = game.cards.filter((card) => card.symbol === symbol).map((card) => card.id);
  return [ids[0]!, ids[1]!];
}
function newPlayingGame(): GameState {
  return endPreview(createGameForLevel(L1, () => 0.99));
}
function wonGame(): GameState {
  const base = newPlayingGame();
  const [apple1, apple2] = pairIdsOf(base, '🍎');
  const [pear1, pear2] = pairIdsOf(base, '🍐');
  return selectCard(selectCard(selectCard(selectCard(base, apple1), apple2), pear1), pear2);
}
function carriedPetMeta(petId: PetId): PetMeta {
  return { ...createPetMeta(), ownedPetIds: [petId], activePetId: petId };
}

const previewGame = createGameForLevel(L1, () => 0.99);
const playingGame = newPlayingGame();
const selectedOnceGame = selectCard(playingGame, playingGame.cards[0]!.id);
const carriedPutongMeta = carriedPetMeta('pu-tong');
const actionsMeet = buildActionsViewModel(playingGame, regularRpx);
const actionsNeedsAnchor = buildActionsViewModel(playingGame, regularRpx, carriedPutongMeta);
const actionsPlaying = buildActionsViewModel(selectedOnceGame, regularRpx, carriedPutongMeta);
const actionsHinted = buildActionsViewModel(
  usePetSkill(carriedPutongMeta, selectedOnceGame),
  regularRpx,
  carriedPutongMeta,
);
const actionsNoEnergy = buildActionsViewModel(
  { ...selectedOnceGame, resonanceEnergy: 0 } as GameState,
  regularRpx,
  carriedPutongMeta,
);

describe('共享操作 VM：三宠技能、禁用与空宠物语义', () => {
  it('携带蒲瞳且已首翻：候选区域可用 + −1 共鸣 + 重开', () => {
    expect(actionsPlaying).toMatchObject({
      hasPet: true,
      petId: 'pu-tong',
      skillKind: 'candidates',
      hintState: 'available',
      hintDisabled: false,
      hintsRemaining: 1,
      hintCaption: '剩余 1 次 · 圈出背面候选区域',
      hintChargeText: '−1 共鸣',
      hintLabel: '候选区域',
      resetLabel: '重开',
      compact: false,
    });
  });

  it('缺省无宠物保留兼容结识文案但不显示 −1 共鸣', () => {
    expect(actionsMeet).toMatchObject({
      hasPet: false,
      hintLabel: MEET_CTA_TEXT,
      hintChargeText: '',
      petImage: '',
      hintsRemaining: 0,
      hintCaption: '记忆碎片可兑换伙伴',
      resetLabel: '重开',
    });
    expect(buildActionsViewModel(playingGame, regularRpx, null).hasPet).toBe(false);
    expect(buildActionsViewModel(playingGame, regularRpx, createPetMeta()).hasPet).toBe(false);
  });

  it('预览/通关/失败/未首翻/已用/能量 0 都有独立禁用原因', () => {
    expect(buildActionsViewModel(previewGame, regularRpx, carriedPutongMeta).hintDisabled).toBe(true);
    expect(buildActionsViewModel(wonGame(), regularRpx, carriedPutongMeta).hintDisabled).toBe(true);
    expect(buildActionsViewModel(
      tickCountdown(newPlayingGame(), 30),
      regularRpx,
      carriedPutongMeta,
    ).hintDisabled).toBe(true);
    expect(actionsNeedsAnchor).toMatchObject({
      hintState: 'needs-anchor',
      hintDisabled: true,
      hintCaption: '先翻开一张卡，再使用技能',
    });
    expect(actionsHinted).toMatchObject({
      hintDisabled: true,
      hintState: 'used',
      hintsRemaining: 0,
      hintCaption: '本局技能已使用',
    });
    expect(actionsNoEnergy).toMatchObject({
      hintDisabled: true,
      hintsRemaining: 1,
      hintCaption: '本局共鸣已用完',
      hintChargeText: '−1 共鸣',
    });
  });

  it('三宠技能名/kind/可用文案独立，均为 1 共鸣', () => {
    const expected = {
      'pu-tong': ['candidates', '候选区域', '圈出背面候选区域'],
      'dou-hao-wei': ['direction', '方向脚印', '显示罗盘方向与脚印'],
      'tuan-yi-zai': ['reveal', '精准照亮', '精准照亮唯一一对'],
    } as const;
    for (const petId of Object.keys(expected) as PetId[]) {
      const vm = buildActionsViewModel(selectedOnceGame, regularRpx, carriedPetMeta(petId));
      const [kind, label, caption] = expected[petId];
      expect(vm).toMatchObject({
        petId,
        skillKind: kind,
        petImage: PET_IMAGE_MAP[petId],
        hintState: 'available',
        hintDisabled: false,
        hintLabel: label,
        hintCaption: `剩余 1 次 · ${caption}`,
        hintChargeText: '−1 共鸣',
      });
    }
  });

  it('密集档 compact=true，常规档保持 false', () => {
    expect(denseRpx.compactLevel).toBe(2);
    expect(buildActionsViewModel(selectedOnceGame, denseRpx, carriedPutongMeta).compact).toBe(true);
    expect(buildHudViewModel(playingGame, L1, denseRpx).compact).toBe(true);
    expect(buildHudViewModel(playingGame, L1, regularRpx).compact).toBe(false);
    expect(buildActionsViewModel(playingGame, denseRpx).compact).toBe(true);
  });
});

describe('共享 HUD VM：时间、战绩与独立音频设置', () => {
  it('开局与配对后文本同步', () => {
    const initial = buildHudViewModel(playingGame, L1, regularRpx);
    expect(initial).toMatchObject({
      level: 1,
      levelLabel: '第 1 关',
      islandName: '初芽岛',
      timeText: '00:30',
      movesText: '0 / 6',
      scoreText: '0',
      streakText: '×0',
    });
    const [apple1, apple2] = pairIdsOf(playingGame, '🍎');
    const matched = selectCard(selectCard(playingGame, apple1), apple2);
    expect(buildHudViewModel(matched, L1, regularRpx)).toMatchObject({
      movesText: '1 / 6',
      scoreText: '100',
      streakText: '×1',
    });
  });

  it('音乐/音效独立映射开关、音量与百分比，设置层默认收起', () => {
    expect(buildHudViewModel(playingGame, L1, regularRpx).audio).toEqual({
      visible: false,
      musicEnabled: true,
      sfxEnabled: true,
      musicVolume: 0.45,
      sfxVolume: 0.8,
      musicVolumeText: '45%',
      sfxVolumeText: '80%',
    });
    const custom = buildHudViewModel(
      playingGame,
      L1,
      regularRpx,
      {
        version: 1,
        music: { enabled: false, volume: 0.25 },
        sfx: { enabled: true, volume: 0.65 },
      },
      true,
    );
    expect(custom.audio).toMatchObject({
      visible: true,
      musicEnabled: false,
      sfxEnabled: true,
      musicVolume: 0.25,
      sfxVolume: 0.65,
      musicVolumeText: '25%',
      sfxVolumeText: '65%',
    });
  });
});

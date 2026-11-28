import { describe, expect, it } from 'vitest';

// ?raw 资源导入由 Vitest/Vite 处理；项目 tsconfig types 不含 node、也未开
// resolveJsonModule，故以 @ts-expect-error 压掉模块解析报错（运行时返回文件原文）。
// @ts-expect-error 无类型声明的 ?raw 资源导入
import designThemeWxssSource from '../design/ui-prototype/theme.wxss?raw';
// @ts-expect-error 无类型声明的 ?raw 资源导入
import designTokensSource from '../design/ui-prototype/design-tokens.json?raw';
// @ts-expect-error 无类型声明的 ?raw 资源导入
import gameContractSource from '../miniprogram/components/shared/game-contract?raw';
// @ts-expect-error 无类型声明的 ?raw 资源导入
import viewModelsSource from '../miniprogram/components/shared/view-models?raw';
// @ts-expect-error 无类型声明的 ?raw 资源导入
import layoutRpxSource from '../miniprogram/components/shared/layout-rpx?raw';
// @ts-expect-error 无类型声明的 ?raw 资源导入
import manifestSource from '../miniprogram/assets/manifest?raw';

import {
  COMPANION_GUIDE_EVENTS,
  GAME_ACTIONS_EVENTS,
  GAME_HUD_EVENTS,
  LEVEL_SELECT_DIALOG_EVENTS,
  MEMORY_BOARD_EVENTS,
  PET_COLLECTION_DIALOG_EVENTS,
  RESULT_DIALOG_EVENTS,
  SHARED_COMPONENT_NAMES,
  SHARED_EVENT_NAMES,
  isAudioSettingChangeDetail,
  isCardTapDetail,
  isLevelSelectDetail,
  isPetActionDetail,
} from '../miniprogram/components/shared/game-contract';
import {
  SYMBOL_POOL,
  endPreview,
  createGameForLevel,
  selectCard,
  tickCountdown,
  useHint,
  resolveMismatch,
  type GameState,
} from '../miniprogram/utils/game';
import { requireLevelConfig } from '../miniprogram/utils/challenge';
import { createPetMeta, PET_CATALOG, type PetId, type PetMeta } from '../miniprogram/utils/pets';
import { usePetSkill } from '../miniprogram/utils/pet-skills';
import {
  COMPANION_IMAGE,
  FRUIT_FILE_NAMES,
  MANIFEST_SYMBOL_COUNT,
  PET_FILE_IDS,
  PET_IMAGE_MAP,
  SYMBOL_IMAGE_MAP,
  isManifestPetId,
  isManifestSymbol,
  petAssetImage,
  symbolImage,
} from '../miniprogram/assets/manifest';
import {
  CAMP_CONTINUE_TEXT,
  CAMP_EYEBROW_TEXT,
  CAMP_TITLE_TEXT,
  COMPANION_EMPTY_GUIDE_TEXT,
  COMPANION_GUIDE_TEXTS,
  COMPANION_NAME,
  HINT_ENERGY_COST_TEXT,
  LEVEL_ISLAND_NAMES,
  MEET_CTA_TEXT,
  PET_READONLY_HINT_TEXT,
  buildActionsViewModel,
  buildCampRewardViewModel,
  buildCardViewModels,
  buildCompanionGuide,
  buildHudViewModel,
  buildLevelSelectViewModel,
  buildMatchProgress,
  buildMemoryBoard,
  buildPetCollectionCampProperties,
  buildPetCollectionViewModel,
  buildResultViewModel,
  companionGuideKeyForGame,
  elapsedSecondsOfGame,
  formatBestRecord,
  formatStarlight,
  isBoardInteractive,
  isHintDisabled,
  mismatchedSelectedIds,
  type CampRewardInput,
} from '../miniprogram/components/shared/view-models';
import {
  buildLayoutRpx,
  isDenseCompact,
  layoutSceneForStatus,
  toRpxTree,
} from '../miniprogram/components/shared/layout-rpx';
import {
  computeGameLayout,
  pxToRpx,
  type GameLayout,
} from '../miniprogram/utils/mobile-layout';
import { getSkillPresentation } from '../miniprogram/components/shared/skill-presentation';
import { CANVAS_FONT_FAMILY } from '../miniprogram/game/canvas-paint';

// 契约测试：事件名/detail、VM/rpx 纯映射、token 消费与 15 项符号映射。
// 全部在 node 环境直接 import 共享模块——若任何模块在模块作用域触碰 wx/存储/定时器，
// import 本身即失败，这也是断言的一部分。

const L1 = requireLevelConfig(1);
const L4 = requireLevelConfig(4);

/** 固定随机（() => 0.99）下的确定局：L1 = 2 对 4 卡，可完全复现。 */
function newGame(): GameState {
  return createGameForLevel(L1, () => 0.99);
}

function playingGame(): GameState {
  return endPreview(newGame());
}

/** 已拥有并携带指定宠物的宠物档（碎片余额可选）。 */
function carriedPetMeta(petId: PetId, fragments = 0): PetMeta {
  return {
    ...createPetMeta(),
    fragments,
    ownedPetIds: [petId],
    activePetId: petId,
  };
}

function carriedPutongMeta(fragments = 0): PetMeta {
  return carriedPetMeta('pu-tong', fragments);
}

function firstSelectedGame(): GameState {
  const game = playingGame();
  return selectCard(game, game.cards[0]!.id);
}

function pairIdsOf(game: GameState, symbol: string): [string, string] {
  const ids = game.cards.filter((card) => card.symbol === symbol).map((card) => card.id);
  return [ids[0]!, ids[1]!];
}

function idOf(game: GameState, symbol: string, occurrence = 0): string {
  const ids = game.cards.filter((card) => card.symbol === symbol).map((card) => card.id);
  return ids[occurrence]!;
}

/** 常规布局（390×844 · L4 3×4 · playing → compactLevel 0）。 */
const regularLayout: GameLayout = computeGameLayout({
  viewportWidth: 390,
  viewportHeight: 844,
  safeAreaTop: 44,
  safeAreaBottom: 34,
  rows: L4.rows,
  columns: L4.columns,
  cardCount: L4.rows * L4.columns,
  scene: 'playing',
});

const regularLayoutRpx = buildLayoutRpx(regularLayout);

// ==================== 事件契约 ====================

describe('组件事件契约（7 组件 / 16 事件）', () => {
  it('组件名与事件名集合精确锁定（pet-collection-dialog 为第 7 个组件）', () => {
    expect([...SHARED_COMPONENT_NAMES]).toEqual([
      'game-hud',
      'game-actions',
      'companion-guide',
      'memory-board',
      'level-select-dialog',
      'result-dialog',
      'pet-collection-dialog',
    ]);
    expect([...SHARED_EVENT_NAMES]).toEqual([
      'openselect',
      'openaudio',
      'closeaudio',
      'audiochange',
      'hint',
      'reset',
      'meet',
      'cardtap',
      'close',
      'select',
      'retry',
      'next',
      'chooselevel',
      'camp',
      'redeem',
      'carry',
    ]);
    expect(GAME_HUD_EVENTS.openSelect).toBe('openselect');
    expect(GAME_HUD_EVENTS.openAudio).toBe('openaudio');
    expect(GAME_HUD_EVENTS.closeAudio).toBe('closeaudio');
    expect(GAME_HUD_EVENTS.changeAudio).toBe('audiochange');
    expect(GAME_ACTIONS_EVENTS.hint).toBe('hint');
    expect(GAME_ACTIONS_EVENTS.reset).toBe('reset');
    // meet：companion 空宠物位与 game-actions 主 CTA 共用同一结识意图名。
    expect(GAME_ACTIONS_EVENTS.meet).toBe('meet');
    expect(COMPANION_GUIDE_EVENTS.meet).toBe('meet');
    expect(MEMORY_BOARD_EVENTS.cardTap).toBe('cardtap');
    expect(LEVEL_SELECT_DIALOG_EVENTS.close).toBe('close');
    expect(LEVEL_SELECT_DIALOG_EVENTS.select).toBe('select');
    expect(RESULT_DIALOG_EVENTS.retry).toBe('retry');
    expect(RESULT_DIALOG_EVENTS.next).toBe('next');
    expect(RESULT_DIALOG_EVENTS.chooseLevel).toBe('chooselevel');
    // camp：result-dialog 胜后「结识与配置」意图（进关间营地）。
    expect(RESULT_DIALOG_EVENTS.camp).toBe('camp');
    expect(PET_COLLECTION_DIALOG_EVENTS.close).toBe('close');
    expect(PET_COLLECTION_DIALOG_EVENTS.redeem).toBe('redeem');
    expect(PET_COLLECTION_DIALOG_EVENTS.carry).toBe('carry');
    // next：营地「继续下一关」与结算「下一关」同名同语义（共用名只计一次）。
    expect(PET_COLLECTION_DIALOG_EVENTS.next).toBe('next');
    expect(PET_COLLECTION_DIALOG_EVENTS.next).toBe(RESULT_DIALOG_EVENTS.next);
    // 事件名不重复（close / next 为多弹层共用名，各只计一次）。
    expect(new Set(SHARED_EVENT_NAMES).size).toBe(SHARED_EVENT_NAMES.length);
  });

  it('cardtap 负载 = { id: 非空字符串 }', () => {
    expect(isCardTapDetail({ id: 'card-0' })).toBe(true);
    expect(isCardTapDetail({ id: '' })).toBe(false);
    expect(isCardTapDetail({ id: 1 })).toBe(false);
    expect(isCardTapDetail('card-0')).toBe(false);
    expect(isCardTapDetail(null)).toBe(false);
    expect(isCardTapDetail({})).toBe(false);
  });

  it('select 负载 = { level: 1~10 整数 }', () => {
    expect(isLevelSelectDetail({ level: 1 })).toBe(true);
    expect(isLevelSelectDetail({ level: 6 })).toBe(true);
    expect(isLevelSelectDetail({ level: 10 })).toBe(true);
    expect(isLevelSelectDetail({ level: 0 })).toBe(false);
    expect(isLevelSelectDetail({ level: 11 })).toBe(false);
    expect(isLevelSelectDetail({ level: 4.5 })).toBe(false);
    expect(isLevelSelectDetail({ level: '6' })).toBe(false);
    expect(isLevelSelectDetail(null)).toBe(false);
  });

  it('redeem / carry 负载 = { petId: 目录内合法 id }（守卫随 PET_CATALOG 扩展）', () => {
    // 目录内全部 id（含 future 宠物：carry/兑换请求先过守卫，再由页面按状态裁决）。
    for (const pet of PET_CATALOG) {
      expect(isPetActionDetail({ petId: pet.id })).toBe(true);
    }
    // 未知 / 伪造 id 与坏形状一律拒绝。
    expect(isPetActionDetail({ petId: 'not-a-pet' })).toBe(false);
    expect(isPetActionDetail({ petId: 'putong' })).toBe(false);
    expect(isPetActionDetail({ petId: '' })).toBe(false);
    expect(isPetActionDetail({ petId: 42 })).toBe(false);
    expect(isPetActionDetail({ petId: null })).toBe(false);
    expect(isPetActionDetail({})).toBe(false);
    expect(isPetActionDetail('pu-tong')).toBe(false);
    expect(isPetActionDetail(null)).toBe(false);
  });

  it('audiochange 只接受 music/sfx 的 enabled 布尔值或 0~1 有限音量', () => {
    expect(isAudioSettingChangeDetail({ channel: 'music', field: 'enabled', value: false })).toBe(true);
    expect(isAudioSettingChangeDetail({ channel: 'sfx', field: 'volume', value: 0.65 })).toBe(true);
    expect(isAudioSettingChangeDetail({ channel: 'music', field: 'enabled', value: 0 })).toBe(false);
    expect(isAudioSettingChangeDetail({ channel: 'sfx', field: 'enabled', value: 'true' })).toBe(false);
    for (const value of [-0.1, 1.1, Number.NaN, Number.POSITIVE_INFINITY, '0.5']) {
      expect(isAudioSettingChangeDetail({ channel: 'music', field: 'volume', value })).toBe(false);
    }
    expect(isAudioSettingChangeDetail({ channel: 'system', field: 'enabled', value: true })).toBe(false);
    expect(isAudioSettingChangeDetail({ channel: 'music', field: 'muted', value: true })).toBe(false);
    expect(isAudioSettingChangeDetail(null)).toBe(false);
  });
});

// ==================== 资源清单 ====================

describe('manifest：15 emoji ↔ PNG 唯一映射', () => {
  it('键集合与顺序严格等于 game.ts SYMBOL_POOL', () => {
    expect(Object.keys(SYMBOL_IMAGE_MAP)).toEqual([...SYMBOL_POOL]);
    expect(SYMBOL_POOL.length).toBe(15);
    expect(MANIFEST_SYMBOL_COUNT).toBe(15);
    expect(Object.keys(SYMBOL_IMAGE_MAP).length).toBe(15);
  });

  it('文件名固定为 15 个水果且路径唯一', () => {
    expect([...FRUIT_FILE_NAMES]).toEqual([
      'apple', 'pear', 'orange', 'lemon', 'banana', 'watermelon', 'grapes',
      'strawberry', 'pineapple', 'kiwi', 'cherries', 'mango', 'peach',
      'coconut', 'blueberry',
    ]);
    const values = Object.values(SYMBOL_IMAGE_MAP);
    expect(new Set(values).size).toBe(15);
    for (const value of values) {
      expect(value).toMatch(/^\/assets\/fruits\/[a-z]+\.png$/);
      expect(value.endsWith('.svg')).toBe(false);
    }
    expect(SYMBOL_IMAGE_MAP['🍎']).toBe('/assets/fruits/apple.png');
    expect(SYMBOL_IMAGE_MAP['🫐']).toBe('/assets/fruits/blueberry.png');
    expect(SYMBOL_IMAGE_MAP['🥥']).toBe('/assets/fruits/coconut.png');
  });

  it('蒲瞳 PNG 路径（不含 SVG）', () => {
    expect(COMPANION_IMAGE).toBe('/assets/companion/putong.png');
    expect(COMPANION_IMAGE.endsWith('.png')).toBe(true);
    expect(COMPANION_IMAGE.endsWith('.svg')).toBe(false);
  });

  it('三宠 PET_IMAGE_MAP 全是真实 PNG；旧 COMPANION_IMAGE 兼容路径独立保留', () => {
    expect([...PET_FILE_IDS]).toEqual(['pu-tong', 'dou-hao-wei', 'tuan-yi-zai']);
    for (const petId of PET_FILE_IDS) {
      expect(PET_IMAGE_MAP[petId]).toBe(`/assets/pets/${petId}.png`);
      expect(PET_IMAGE_MAP[petId].endsWith('.png')).toBe(true);
      expect(PET_IMAGE_MAP[petId]).not.toBe('');
      expect(petAssetImage(petId)).toBe(PET_IMAGE_MAP[petId]);
      expect(isManifestPetId(petId)).toBe(true);
    }
    expect(petAssetImage('ghost')).toBeNull();
    expect(isManifestPetId('ghost')).toBe(false);
    // 旧资源常量不删除、不改指向；三宠运行 VM 则统一走 PET_IMAGE_MAP。
    expect(COMPANION_IMAGE).toBe('/assets/companion/putong.png');
    expect(PET_IMAGE_MAP['pu-tong']).toBe('/assets/pets/pu-tong.png');
  });

  it('symbolImage / isManifestSymbol 查询与回退', () => {
    expect(symbolImage('🍎')).toBe('/assets/fruits/apple.png');
    expect(symbolImage('🐧')).toBeNull();
    expect(isManifestSymbol('🍌')).toBe(true);
    expect(isManifestSymbol('not-a-symbol')).toBe(false);
  });
});

// ==================== view-model 纯映射 ====================

describe('HUD VM：时间主焦点 + 轻量状态', () => {
  it('L1 开局 playing 映射（compact=false）', () => {
    const game = playingGame();
    const vm = buildHudViewModel(game, L1, regularLayoutRpx);
    expect(vm.level).toBe(1);
    expect(vm.levelLabel).toBe('第 1 关');
    expect(vm.islandName).toBe(LEVEL_ISLAND_NAMES[1]);
    expect(vm.timeText).toBe('00:30');
    expect(vm.movesText).toBe('0 / 6');
    expect(vm.scoreText).toBe('0');
    expect(vm.streakText).toBe('×0');
    expect(vm.compact).toBe(false);
    expect(vm.audio).toMatchObject({
      visible: false,
      musicEnabled: true,
      sfxEnabled: true,
      musicVolume: 0.45,
      sfxVolume: 0.8,
    });
  });

  it('密集档（compactLevel 2）切换 compact=true', () => {
    const vm = buildHudViewModel(playingGame(), L1, { compactLevel: 2 });
    expect(vm.compact).toBe(true);
    expect(buildCompanionGuide(playingGame(), { compactLevel: 2 }).compact).toBe(true);
    expect(buildActionsViewModel(playingGame(), { compactLevel: 0 }).compact).toBe(false);
    expect(isDenseCompact({ compactLevel: 2 })).toBe(true);
    expect(isDenseCompact({ compactLevel: 0 })).toBe(false);
    expect(isDenseCompact({ compactLevel: 1 })).toBe(false);
  });

  it('对局推进后数值同步', () => {
    const base = playingGame();
    const [apple1, apple2] = pairIdsOf(base, '🍎');
    const game = selectCard(selectCard(base, apple1), apple2);
    expect(game.status).toBe('playing');
    const vm = buildHudViewModel(game, L1, regularLayoutRpx);
    expect(vm.movesText).toBe('1 / 6');
    // 第一次匹配 100 分（连击第 1 次：100 + 25×0）。
    expect(vm.scoreText).toBe('100');
    expect(vm.streakText).toBe('×1');
  });
});

describe('操作 VM：主 CTA（携带宠物技能）+ 无宠物兼容口径 + 紧凑重开', () => {
  it('缺省（无宠物输入）VM 兼容口径：旧 meet 字段保留（局中渲染静态状态位），不显示 −1 共鸣', () => {
    const vm = buildActionsViewModel(playingGame(), regularLayoutRpx);
    expect(vm.hasPet).toBe(false);
    expect(vm.hintState).toBe('no-pet');
    expect(vm.hintLabel).toBe(MEET_CTA_TEXT);
    expect(vm.hintCaption).toBe('记忆碎片可兑换伙伴');
    expect(vm.hintChargeText).toBe('');
    expect(vm.hintAriaLabel).toBe(`${MEET_CTA_TEXT}，前往宠物图鉴`);
    expect(vm.resetLabel).toBe('重开');
    expect(vm.hintChargeText).not.toContain('星光');
    // 显式 null / 未携带同样回结识模式（不写死 activePetId）。
    expect(buildActionsViewModel(playingGame(), regularLayoutRpx, null).hasPet).toBe(false);
    expect(
      buildActionsViewModel(playingGame(), regularLayoutRpx, createPetMeta()).hasPet,
    ).toBe(false);
  });

  it('携带蒲瞳且首翻一张时可用：候选区域 + −1 共鸣', () => {
    const vm = buildActionsViewModel(firstSelectedGame(), regularLayoutRpx, carriedPutongMeta());
    expect(vm.hasPet).toBe(true);
    expect(vm.petId).toBe('pu-tong');
    expect(vm.skillKind).toBe('candidates');
    expect(vm.petImage).toBe(PET_IMAGE_MAP['pu-tong']);
    expect(vm.hintState).toBe('available');
    expect(vm.hintDisabled).toBe(false);
    expect(vm.hintsRemaining).toBe(1);
    expect(vm.hintCaption).toBe('剩余 1 次 · 圈出背面候选区域');
    expect(vm.hintChargeText).toBe(HINT_ENERGY_COST_TEXT);
    expect(vm.hintChargeText).toBe('−1 共鸣');
    expect(vm.hintLabel).toBe('候选区域');
    expect(vm.hintAriaLabel).toBe(`蒲瞳技能候选区域，剩余1次，${HINT_ENERGY_COST_TEXT}`);
    expect(vm.resetLabel).toBe('重开');
  });

  it('hintDisabled 与三宠首翻守卫一致（无宠物/未首翻/状态/已用/双选/展示中/能量 0）', () => {
    const playing = playingGame();
    const selected = firstSelectedGame();
    const pet = carriedPutongMeta();
    expect(isHintDisabled(playing)).toBe(true);
    expect(isHintDisabled(playing, pet)).toBe(true);
    expect(buildActionsViewModel(playing, regularLayoutRpx, pet).hintState).toBe('needs-anchor');
    expect(isHintDisabled(selected, pet)).toBe(false);
    // preview / 终局状态不可提示。
    expect(isHintDisabled(newGame(), pet)).toBe(true);
    expect(buildActionsViewModel(newGame(), regularLayoutRpx, pet).hintState).toBe('not-playing');
    // 真实技能已用（能量同步扣至 0），used 原因优先且文案明确。
    const hinted = usePetSkill(pet, selected);
    expect(hinted.hintUsed).toBe(true);
    expect(hinted.resonanceEnergy).toBe(0);
    expect(isHintDisabled(hinted, pet)).toBe(true);
    const hintedVm = buildActionsViewModel(hinted, regularLayoutRpx, pet);
    expect(hintedVm.hintsRemaining).toBe(0);
    expect(hintedVm.hintState).toBe('used');
    expect(hintedVm.hintCaption).toBe('本局技能已使用');
    // 能量 0（未用）有独立原因。
    const noEnergy = { ...selected, resonanceEnergy: 0 } as GameState;
    expect(isHintDisabled(noEnergy, pet)).toBe(true);
    const noEnergyVm = buildActionsViewModel(noEnergy, regularLayoutRpx, pet);
    expect(noEnergyVm.hintState).toBe('no-energy');
    expect(noEnergyVm.hintCaption).toBe('本局共鸣已用完');
    expect(noEnergyVm.hintChargeText).toBe('−1 共鸣');
    // 双选锁定。
    const twoSelected = selectCard(
      selectCard(playing, idOf(playing, '🍎')),
      idOf(playing, '🍐'),
    );
    expect(twoSelected.selectedIds.length).toBe(2);
    expect(isHintDisabled(twoSelected, pet)).toBe(true);
    expect(buildActionsViewModel(twoSelected, regularLayoutRpx, pet).hintState).toBe('selection-locked');
  });
});

describe('蒲瞳引导：一句状态文案（携带宠物）/ 空宠物位（缺省）', () => {
  it('各状态映射到固定单句', () => {
    const pet = carriedPutongMeta();
    expect(companionGuideKeyForGame(newGame())).toBe('preview');
    expect(companionGuideKeyForGame(playingGame())).toBe('playing');
    expect(buildCompanionGuide(newGame(), undefined, pet).guide).toBe(COMPANION_GUIDE_TEXTS.preview);
    expect(buildCompanionGuide(playingGame(), undefined, pet).guide).toBe(COMPANION_GUIDE_TEXTS.playing);
    // hint 瞬态优先。
    expect(companionGuideKeyForGame(useHint(playingGame()))).toBe('hint');
    // won / lost（time / moves）。
    const base = playingGame();
    const [apple1, apple2] = pairIdsOf(base, '🍎');
    const [pear1, pear2] = pairIdsOf(base, '🍐');
    const wonGame = selectCard(
      selectCard(selectCard(selectCard(base, apple1), apple2), pear1),
      pear2,
    );
    expect(wonGame.status).toBe('won');
    expect(companionGuideKeyForGame(wonGame)).toBe('won');
    const lostByTime = tickCountdown(playingGame(), 30);
    expect(lostByTime.status).toBe('lost');
    expect(lostByTime.failureReason).toBe('time');
    expect(companionGuideKeyForGame(lostByTime)).toBe('lostTime');
  });

  it('mismatch 瞬态优先于默认 playing 句', () => {
    const game = playingGame();
    const pet = carriedPutongMeta();
    const mismatched = selectCard(selectCard(game, idOf(game, '🍎')), idOf(game, '🍐'));
    expect(mismatchedSelectedIds(mismatched).length).toBe(2);
    expect(companionGuideKeyForGame(mismatched)).toBe('mismatch');
    expect(buildCompanionGuide(mismatched, undefined, pet).guide).toBe(COMPANION_GUIDE_TEXTS.mismatch);
    // 配对成功（selectedIds 已清空）不算 mismatch。
    const [apple1, apple2] = pairIdsOf(game, '🍎');
    const matched = selectCard(selectCard(game, apple1), apple2);
    expect(mismatchedSelectedIds(matched)).toEqual([]);
    expect(companionGuideKeyForGame(matched)).toBe('playing');
  });

  it('蒲瞳身份与 PNG 路径来自 manifest（携带时）', () => {
    const vm = buildCompanionGuide(playingGame(), undefined, carriedPutongMeta());
    expect(vm.hasPet).toBe(true);
    expect(vm.petId).toBe('pu-tong');
    expect(vm.petName).toBe(COMPANION_NAME);
    expect(vm.petName).toBe('蒲瞳');
    expect(vm.petImage).toBe(PET_IMAGE_MAP['pu-tong']);
    expect(vm.meetLabel).toBe('');
  });

  it('缺省 / 无宠物 / 未携带 = 空宠物位 + 静态提示引导（不给免费蒲瞳）', () => {
    // 缺省（既有两参调用兼容）：空位。
    const vm = buildCompanionGuide(playingGame(), regularLayoutRpx);
    expect(vm.hasPet).toBe(false);
    expect(vm.petId).toBe('');
    expect(vm.petName).toBe('');
    expect(vm.petImage).toBe('');
    expect(vm.guide).toBe(COMPANION_EMPTY_GUIDE_TEXT);
    expect(vm.meetLabel).toBe(MEET_CTA_TEXT);
    expect(vm.meetLabel).toBe('结识拾忆灵');
    expect(vm.compact).toBe(false);
    // 显式 null 与新档（activePetId=null）同为空位。
    expect(buildCompanionGuide(playingGame(), undefined, null).hasPet).toBe(false);
    expect(buildCompanionGuide(playingGame(), undefined, createPetMeta()).hasPet).toBe(false);
    // activePetId 未拥有（脏档形态）：回空位，不显示蒲瞳。
    const notOwned: PetMeta = { ...createPetMeta(), activePetId: 'pu-tong' };
    expect(buildCompanionGuide(playingGame(), undefined, notOwned).hasPet).toBe(false);
    // 密集档空位同样 compact。
    expect(buildCompanionGuide(playingGame(), { compactLevel: 2 }).compact).toBe(true);
    expect(buildCompanionGuide(playingGame(), { compactLevel: 2 }).meetLabel).toBe(MEET_CTA_TEXT);
  });
});

describe('技能相位组件 VM 契约', () => {
  it.each(['pu-tong', 'dou-hao-wei', 'tuan-yi-zai'] as const)(
    '%s：缺省 active 兼容旧行为，casting 不泄露 effect/额外牌面',
    (petId) => {
      const meta = carriedPetMeta(petId);
      const hinted = usePetSkill(meta, firstSelectedGame());
      const expected = getSkillPresentation(petId, 'active');
      const companion = buildCompanionGuide(hinted, regularLayoutRpx, meta);
      expect(companion).toMatchObject({
        phase: 'active',
        petMotion: expected.petMotion,
        staticPetMotion: expected.staticFallback.petMotion,
      });
      expect(companion).toEqual(
        buildCompanionGuide(hinted, regularLayoutRpx, meta, 'active'),
      );

      const castingCompanion = buildCompanionGuide(
        hinted,
        regularLayoutRpx,
        meta,
        'casting',
      );
      expect(castingCompanion).toMatchObject({
        phase: 'casting',
        petMotion: getSkillPresentation(petId, 'casting').petMotion,
        directionLabel: '',
        directionArrow: '',
        petFacing: 'front',
      });

      const activeBoard = buildMemoryBoard(hinted, regularLayoutRpx);
      expect(activeBoard).toEqual(buildMemoryBoard(hinted, regularLayoutRpx, 'active'));
      expect(activeBoard).toMatchObject({
        phase: 'active',
        boardTheme: expected.boardTheme,
        staticBoardTheme: expected.staticFallback.boardTheme,
        interactive: false,
        skill: { kind: hinted.skillEffect?.kind, petId },
      });

      for (const phase of ['casting', 'resolve', 'idle'] as const) {
        const board = buildMemoryBoard(hinted, regularLayoutRpx, phase);
        expect(board).toMatchObject({
          phase,
          boardTheme: 'none',
          staticBoardTheme: 'none',
          interactive: false,
          skill: { kind: 'none', petId: '', anchorId: '' },
        });
        expect(board.cards.every((card) => !card.candidate && !card.precise && !card.directionAnchor)).toBe(true);
        expect(board.cards.filter((card) => card.faceUp).map((card) => card.id)).toEqual([
          hinted.skillEffect?.anchorId,
        ]);
      }
    },
  );

  it('空宠物位也由注册表产生安全演出字段', () => {
    expect(buildCompanionGuide(playingGame(), regularLayoutRpx, null, 'idle')).toMatchObject({
      phase: 'idle',
      petMotion: 'idle',
      staticPetMotion: 'idle',
    });
    expect(buildMemoryBoard(playingGame(), regularLayoutRpx, 'idle')).toMatchObject({
      phase: 'idle',
      boardTheme: 'none',
      staticBoardTheme: 'none',
    });
  });
});

describe('宠物图鉴数据 VM：碎片余额 + 三宠全状态（文字与 aria 语义）', () => {
  it('新档三宠均有真实 PNG；碎片与各自前置关不足原因独立展示', () => {
    const vm = buildPetCollectionViewModel(createPetMeta(), 1);
    expect(vm.fragments).toBe(0);
    expect(vm.fragmentsText).toBe('0');
    expect(vm.pets.map((pet) => pet.petId)).toEqual([
      'pu-tong',
      'dou-hao-wei',
      'tuan-yi-zai',
    ]);
    const putong = vm.pets[0]!;
    expect(putong.name).toBe('蒲瞳');
    expect(putong.status).toBe('insufficient');
    expect(putong.statusText).toBe('碎片不足');
    expect(putong.carried).toBe(false);
    expect(putong.fragmentCost).toBe(40);
    expect(putong.fragmentCostText).toBe('40 碎片');
    expect(putong.requiredCompletedLevel).toBe(1);
    expect(putong.image).toBe(PET_IMAGE_MAP['pu-tong']);
    expect(putong.ariaLabel).toBe('蒲瞳，碎片不足，兑换价 40 碎片，需先通关第 1 关');
    for (const pet of vm.pets) {
      expect(pet.status).toBe('insufficient');
      expect(pet.carried).toBe(false);
      expect(pet.image).toBe(PET_IMAGE_MAP[pet.petId]);
      expect(pet.image).toMatch(/^\/assets\/pets\/.+\.png$/);
    }
    const rich = buildPetCollectionViewModel(
      { ...createPetMeta(), fragments: 999 },
      10,
    );
    expect(rich.pets.every((pet) => pet.status === 'redeemable')).toBe(true);
  });

  it('碎片足额且已通关前置关：蒲瞳可兑换', () => {
    const vm = buildPetCollectionViewModel({ ...createPetMeta(), fragments: 40 }, 2);
    const putong = vm.pets[0]!;
    expect(putong.status).toBe('redeemable');
    expect(putong.statusText).toBe('可兑换');
    expect(putong.ariaLabel).toBe('蒲瞳，可兑换，兑换价 40 碎片，需先通关第 1 关');
  });

  it('碎片足额但前置关未达标：不足状态带前置关文字（非仅颜色）', () => {
    const vm = buildPetCollectionViewModel({ ...createPetMeta(), fragments: 40 }, 1);
    const putong = vm.pets[0]!;
    expect(putong.status).toBe('insufficient');
    expect(putong.statusText).toBe('需先通关第 1 关');
  });

  it('已拥有未携带 → owned；已携带 → carried（状态文字互不相同）', () => {
    const ownedNotCarried = buildPetCollectionViewModel(
      { ...createPetMeta(), ownedPetIds: ['pu-tong'], activePetId: null },
      2,
    );
    expect(ownedNotCarried.pets[0]!.status).toBe('owned');
    expect(ownedNotCarried.pets[0]!.statusText).toBe('已拥有');
    expect(ownedNotCarried.pets[0]!.carried).toBe(false);
    const carried = buildPetCollectionViewModel(
      { ...createPetMeta(), ownedPetIds: ['pu-tong'], activePetId: 'pu-tong' },
      2,
    );
    expect(carried.pets[0]!.status).toBe('carried');
    expect(carried.pets[0]!.statusText).toBe('已携带');
    expect(carried.pets[0]!.carried).toBe(true);
    expect(carried.pets[0]!.ariaLabel).toBe('蒲瞳，已携带，兑换价 40 碎片，需先通关第 1 关');
  });

  it('碎片余额千分位 + 当前状态与前置关文案全集（非仅靠颜色区分）', () => {
    const vm = buildPetCollectionViewModel({ ...createPetMeta(), fragments: 1234 }, 2);
    expect(vm.fragments).toBe(1234);
    expect(vm.fragmentsText).toBe('1,234');
    const texts = new Set<string>(vm.pets.map((pet) => pet.statusText));
    // 其余状态用不同档案补齐，状态与前置关原因全部出现且互不相同。
    for (const [meta, unlocked] of [
      [createPetMeta(), 1],
      [{ ...createPetMeta(), ownedPetIds: ['pu-tong'], activePetId: null }, 2],
      [{ ...createPetMeta(), ownedPetIds: ['pu-tong'], activePetId: 'pu-tong' }, 2],
    ] as const) {
      for (const pet of buildPetCollectionViewModel(meta, unlocked).pets) {
        texts.add(pet.statusText);
      }
    }
    expect(texts).toEqual(new Set([
      '碎片不足', '可兑换', '已拥有', '已携带', '需先通关第 3 关', '需先通关第 6 关',
    ]));
    // 全部状态都有 aria 整句（含状态 / 兑换价 / 前置关）。
    for (const pet of vm.pets) {
      expect(pet.ariaLabel).toContain(pet.name);
      expect(pet.ariaLabel).toContain(pet.statusText);
      expect(pet.ariaLabel).toContain(`${pet.fragmentCost} 碎片`);
    }
  });
});

describe('关间营地 VM：奖励摘要 / 营地标题 / 继续 CTA（纯展示，不自行结算）', () => {
  const firstClearInput: CampRewardInput = {
    won: true,
    level: 1,
    awardedFragments: 40,
    firstClear: true,
    bestScoreRewarded: false,
  };

  it('首通奖励摘要：单行文案与 aria 整句（数字来自页面输入）', () => {
    const reward = buildCampRewardViewModel(firstClearInput);
    expect(reward.summaryText).toBe('本局奖励：首通 +40 记忆碎片');
    expect(reward.ariaLabel).toBe('本局奖励，首次通关第 1 关，获得 40 记忆碎片');
  });

  it('刷新最佳与无新奖励口径独立（页面已裁决，VM 只格式化）', () => {
    const best = buildCampRewardViewModel({
      won: true,
      level: 3,
      awardedFragments: 10,
      firstClear: false,
      bestScoreRewarded: true,
    });
    expect(best.summaryText).toBe('本局奖励：刷新最佳 +10 记忆碎片');
    expect(best.ariaLabel).toBe('本局奖励，第 3 关刷新最佳成绩，获得 10 记忆碎片');
    const none = buildCampRewardViewModel({
      won: true,
      level: 3,
      awardedFragments: 0,
      firstClear: false,
      bestScoreRewarded: false,
    });
    expect(none.summaryText).toBe('本局奖励：无新碎片');
    expect(none.ariaLabel).toBe('本局奖励，无新碎片');
    // 未通关明确无奖励口径，不伪造数字。
    const lost = buildCampRewardViewModel({
      won: false,
      level: 3,
      awardedFragments: 0,
      firstClear: false,
      bestScoreRewarded: false,
    });
    expect(lost.summaryText).toBe('本局未通关 · 暂无新奖励');
  });

  it('营地 properties：标题 / 眉题 / 奖励透传 / hasNext 与继续 CTA 文案', () => {
    const camp = buildPetCollectionCampProperties(firstClearInput, true);
    expect(camp.eyebrow).toBe(CAMP_EYEBROW_TEXT);
    expect(camp.eyebrow).toBe('MEMORY CAMP');
    expect(camp.title).toBe(CAMP_TITLE_TEXT);
    expect(camp.title).toBe('共鸣营地');
    expect(camp.reward).toEqual(buildCampRewardViewModel(firstClearInput));
    expect(camp.hasNext).toBe(true);
    expect(camp.continueLabel).toBe(CAMP_CONTINUE_TEXT);
    expect(camp.continueLabel).toBe('继续下一关');
    expect(camp.continueAriaLabel).toBe('继续下一关，带着当前伙伴出发');
    // hasNext=false（第 10 关通关）：CTA 文案口径仍明确，可见性由组件裁决。
    const lastCamp = buildPetCollectionCampProperties(firstClearInput, false);
    expect(lastCamp.hasNext).toBe(false);
    expect(lastCamp.continueAriaLabel).toBe('已是最后一关，返回营地关闭');
  });

  it('局中只读提示文案：明示通关后操作，不暗示局中换宠', () => {
    expect(PET_READONLY_HINT_TEXT).toBe('对局进行中 · 结识与携带通关后开放');
    expect(PET_READONLY_HINT_TEXT).not.toContain('换');
    expect(PET_READONLY_HINT_TEXT).not.toContain('携带宠物');
  });

  it('营地文案不出现旧星光扣减口径', () => {
    const camp = buildPetCollectionCampProperties(firstClearInput, true);
    expect(camp.reward.summaryText).not.toContain('星光');
    expect(camp.reward.ariaLabel).not.toContain('星光');
    expect(camp.continueLabel).not.toContain('星光');
  });
});

describe('旧文案禁用：无 −50 星光（共鸣能量替代积分扣减）', () => {
  it('共享契约与 VM 源码不再出现 −50 星光 / 50 星光口径', () => {
    expect(viewModelsSource).not.toContain('−50 星光');
    expect(viewModelsSource).not.toContain('50 星光');
    expect(gameContractSource).not.toContain('−50 星光');
    expect(gameContractSource).not.toContain('50 星光');
    expect(HINT_ENERGY_COST_TEXT).toBe('−1 共鸣');
  });

  it('操作 / 引导 VM 的消耗与结识文案均无星光字样', () => {
    const meetVm = buildActionsViewModel(playingGame(), regularLayoutRpx);
    expect(meetVm.hintChargeText).not.toContain('星光');
    const petVm = buildActionsViewModel(playingGame(), regularLayoutRpx, carriedPutongMeta());
    expect(petVm.hintChargeText).toBe('−1 共鸣');
    expect(petVm.hintChargeText).not.toContain('星光');
    const emptyGuide = buildCompanionGuide(playingGame()).guide;
    expect(emptyGuide).not.toContain('星光');
  });
});

describe('卡片五态 VM：selected / mismatch / matched / hint / preview', () => {
  it('preview 局：全牌 faceUp + preview，无选中', () => {
    const game = newGame();
    const cards = buildCardViewModels(game);
    expect(cards).toHaveLength(4);
    for (const card of cards) {
      expect(card.faceUp).toBe(true);
      expect(card.preview).toBe(true);
      expect(card.selected).toBe(false);
      expect(card.matched).toBe(false);
      expect(card.mismatch).toBe(false);
      expect(card.hint).toBe(false);
      expect(card.image).toBe(symbolImage(card.symbol));
    }
  });

  it('endPreview 后全部背面', () => {
    const cards = buildCardViewModels(playingGame());
    for (const card of cards) {
      expect(card.faceUp).toBe(false);
      expect(card.preview).toBe(false);
    }
  });

  it('选中一张：selected + faceUp', () => {
    const game = playingGame();
    const target = idOf(game, '🍎');
    const selected = selectCard(game, target);
    const vm = buildCardViewModels(selected).find((card) => card.id === target);
    expect(vm?.selected).toBe(true);
    expect(vm?.faceUp).toBe(true);
    expect(vm?.mismatch).toBe(false);
  });

  it('配对成功：matched + faceUp，selected 清空', () => {
    const game = playingGame();
    const [apple1, apple2] = pairIdsOf(game, '🍎');
    const matched = selectCard(selectCard(game, apple1), apple2);
    const cards = buildCardViewModels(matched);
    for (const id of [apple1, apple2]) {
      const vm = cards.find((card) => card.id === id);
      expect(vm?.matched).toBe(true);
      expect(vm?.faceUp).toBe(true);
      expect(vm?.selected).toBe(false);
      expect(vm?.preview).toBe(false);
    }
  });

  it('失配双选：mismatch 反馈两张', () => {
    const game = playingGame();
    const apple = idOf(game, '🍎');
    const pear = idOf(game, '🍐');
    const mismatched = selectCard(selectCard(game, apple), pear);
    const cards = buildCardViewModels(mismatched);
    expect(cards.find((card) => card.id === apple)?.mismatch).toBe(true);
    expect(cards.find((card) => card.id === pear)?.mismatch).toBe(true);
    expect(cards.find((card) => card.id === apple)?.selected).toBe(true);
    // resolveMismatch 后失配反馈消失。
    const resolved = resolveMismatch(mismatched);
    for (const card of buildCardViewModels(resolved)) {
      expect(card.mismatch).toBe(false);
      expect(card.faceUp).toBe(false);
    }
  });

  it('提示照亮：hint 两张 + faceUp', () => {
    const hinted = useHint(playingGame());
    expect(hinted.hintIds).toHaveLength(2);
    const cards = buildCardViewModels(hinted);
    const hintedCards = cards.filter((card) => card.hint);
    expect(hintedCards).toHaveLength(2);
    for (const card of hintedCards) {
      expect(card.faceUp).toBe(true);
      expect(card.selected).toBe(false);
    }
  });

  it('image 路径全部来自 manifest（15 项符号可寻址）', () => {
    for (const symbol of SYMBOL_POOL) {
      expect(symbolImage(symbol)).not.toBeNull();
    }
    const game = createGameForLevel(requireLevelConfig(9), () => 0.5);
    for (const card of buildCardViewModels(game)) {
      expect(card.image).toBe(SYMBOL_IMAGE_MAP[card.symbol]);
    }
  });
});

describe('配对进度与棋盘 VM', () => {
  it('进度文本与进度点', () => {
    const game = playingGame();
    const [apple1, apple2] = pairIdsOf(game, '🍎');
    const matched = selectCard(selectCard(game, apple1), apple2);
    const progress = buildMatchProgress(matched);
    expect(progress.totalPairs).toBe(2);
    expect(progress.matchedPairs).toBe(1);
    expect(progress.progressText).toBe('1 / 2 对共鸣');
    expect(progress.pips).toEqual([true, false]);
    expect(buildMatchProgress(playingGame()).progressText).toBe('0 / 2 对共鸣');
  });

  it('棋盘行列为 rpx 布局字段；interactive 随状态/双选/提示切换', () => {
    const game = playingGame();
    const board = buildMemoryBoard(game, regularLayoutRpx);
    expect(board.rows).toBe(regularLayoutRpx.rows);
    expect(board.columns).toBe(regularLayoutRpx.columns);
    expect(board.cards).toHaveLength(4);
    expect(board.interactive).toBe(true);
    expect(isBoardInteractive(game)).toBe(true);
    // preview 锁定。
    expect(isBoardInteractive(newGame())).toBe(false);
    // 提示展示中锁定。
    expect(isBoardInteractive(useHint(game))).toBe(false);
    // 双选锁定。
    const twoSelected = selectCard(selectCard(game, idOf(game, '🍎')), idOf(game, '🍐'));
    expect(isBoardInteractive(twoSelected)).toBe(false);
    expect(buildMemoryBoard(twoSelected, regularLayoutRpx).interactive).toBe(false);
  });
});

describe('10 关选关 VM', () => {
  it('10 项 / 解锁 / 总星光 / 最佳成绩', () => {
    const vm = buildLevelSelectViewModel(
      { unlockedLevel: 6 },
      { 1: 320, 6: 560 },
      { 1: { moves: 4, seconds: 18 } },
      6,
      regularLayoutRpx,
      true,
    );
    expect(vm.levels).toHaveLength(10);
    expect(vm.visible).toBe(true);
    expect(vm.activeLevel).toBe(6);
    expect(vm.unlockedCount).toBe(6);
    expect(vm.progressText).toBe('已抵达 6 / 10');
    expect(vm.totalStarlight).toBe(880);
    expect(vm.totalStarlightText).toBe('880');
    const level1 = vm.levels[0]!;
    expect(level1.level).toBe(1);
    expect(level1.islandName).toBe('初芽岛');
    expect(level1.locked).toBe(false);
    expect(level1.bestScoreText).toBe('320');
    expect(level1.bestRecordText).toBe('4 步 · 00:18');
    expect(formatBestRecord({ moves: 4, seconds: 18 })).toBe('4 步 · 00:18');
    const level2 = vm.levels[1]!;
    expect(level2.bestScoreText).toBe('暂无');
    expect(level2.bestRecordText).toBe('尚未抵达');
    const level6 = vm.levels[5]!;
    expect(level6.active).toBe(true);
    expect(level6.pairCount).toBe(10);
    expect(level6.timeLimitText).toBe('110 秒');
    const level7 = vm.levels[6]!;
    expect(level7.locked).toBe(true);
    expect(level7.active).toBe(false);
    // 缺省 visible = false（弹层默认收起）。
    expect(buildLevelSelectViewModel({ unlockedLevel: 1 }, {}, {}, 1, regularLayoutRpx).visible).toBe(false);
  });

  it('星光千分位（固定实现，不依赖 locale）', () => {
    expect(formatStarlight(0)).toBe('0');
    expect(formatStarlight(999)).toBe('999');
    expect(formatStarlight(1000)).toBe('1,000');
    expect(formatStarlight(1860)).toBe('1,860');
    expect(formatStarlight(1234567)).toBe('1,234,567');
  });

  it('浮岛名覆盖 1~10 关且与原型命名一致', () => {
    expect(LEVEL_ISLAND_NAMES[10]).toBe('星雾岛');
    for (let level = 1; level <= 10; level += 1) {
      expect(LEVEL_ISLAND_NAMES[level as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10]).not.toBe('');
    }
  });
});

describe('胜负结算 VM', () => {
  function wonGame(): GameState {
    const base = playingGame();
    const [apple1, apple2] = pairIdsOf(base, '🍎');
    const [pear1, pear2] = pairIdsOf(base, '🍐');
    return selectCard(selectCard(selectCard(selectCard(base, apple1), apple2), pear1), pear2);
  }

  it('L1 通关：标题/星级/总分/战绩/下一关', () => {
    const game = wonGame();
    expect(game.status).toBe('won');
    const vm = buildResultViewModel(game, L1, regularLayoutRpx, true);
    expect(vm.visible).toBe(true);
    expect(vm.won).toBe(true);
    expect(vm.title).toBe('浮岛共鸣！');
    expect(vm.subtitle).toBe('这座浮岛的记忆被点亮了');
    // 225 基础 + 时间奖励 30×5 + 步数奖励 (6-2)×20 = 455。
    expect(vm.finalScore).toBe(455);
    expect(vm.finalScoreText).toBe('455');
    expect(vm.stars).toBe(3);
    expect(vm.hasNext).toBe(true);
    expect(vm.stats.map((stat) => stat.label)).toEqual(['积分', '用时', '步数', '最高连击']);
    expect(vm.stats[1]!.value).toBe('00:00');
    expect(vm.stats[2]!.value).toBe('2 / 6');
    expect(elapsedSecondsOfGame(game, L1)).toBe(0);
  });

  it('超时失败：时间向标题与副标题', () => {
    const lost = tickCountdown(playingGame(), 30);
    const vm = buildResultViewModel(lost, L1, regularLayoutRpx, true);
    expect(vm.won).toBe(false);
    expect(vm.title).toBe('时间溜走了');
    expect(vm.subtitle).toBe('蒲瞳陪你再来一次');
    expect(vm.stars).toBe(0);
    expect(vm.finalScore).toBe(0);
    expect(vm.hasNext).toBe(false);
    expect(elapsedSecondsOfGame(lost, L1)).toBe(30);
  });

  it('步数耗尽失败：步数向标题', () => {
    let game = playingGame();
    const apple = idOf(game, '🍎');
    const pear = idOf(game, '🍐');
    for (let round = 0; round < 6; round += 1) {
      game = resolveMismatch(selectCard(selectCard(game, apple), pear));
    }
    expect(game.status).toBe('lost');
    expect(game.failureReason).toBe('moves');
    expect(companionGuideKeyForGame(game)).toBe('lostMoves');
    const vm = buildResultViewModel(game, L1, regularLayoutRpx, true);
    expect(vm.title).toBe('步数用完啦');
  });

  it('第 10 关通关无下一关', () => {
    const vm = buildResultViewModel(wonGame(), requireLevelConfig(10), regularLayoutRpx, true);
    expect(vm.hasNext).toBe(false);
  });
});

describe('VM 纯度：不修改入参', () => {
  function deepFreeze<T>(value: T): T {
    if (value !== null && typeof value === 'object') {
      for (const child of Object.values(value as Record<string, unknown>)) {
        deepFreeze(child);
      }
      Object.freeze(value);
    }
    return value;
  }

  it('全部 builder 冻结入参后照常产出且局面不变', () => {
    const game = deepFreeze(playingGame());
    const snapshot = JSON.stringify(game);
    const layout = deepFreeze(regularLayoutRpx);
    const layoutSnapshot = JSON.stringify(layout);
    const petMeta = deepFreeze(carriedPutongMeta());
    const petMetaSnapshot = JSON.stringify(petMeta);
    expect(() => {
      buildHudViewModel(game, L1, layout);
      buildActionsViewModel(game, layout);
      buildActionsViewModel(game, layout, petMeta);
      buildCompanionGuide(game, layout);
      buildCompanionGuide(game, layout, petMeta);
      buildCardViewModels(game);
      buildMatchProgress(game);
      buildMemoryBoard(game, layout);
      buildLevelSelectViewModel({ unlockedLevel: 6 }, { 1: 320 }, { 1: { moves: 4, seconds: 18 } }, 6, layout, true);
      buildResultViewModel(game, L1, layout, true);
      buildPetCollectionViewModel(petMeta, 2);
      const campInput = deepFreeze({
        won: true,
        level: 1,
        awardedFragments: 40,
        firstClear: true,
        bestScoreRewarded: false,
      });
      buildCampRewardViewModel(campInput);
      buildPetCollectionCampProperties(campInput, true);
      expect(JSON.stringify(campInput)).toBe(JSON.stringify({
        won: true,
        level: 1,
        awardedFragments: 40,
        firstClear: true,
        bestScoreRewarded: false,
      }));
    }).not.toThrow();
    expect(JSON.stringify(game)).toBe(snapshot);
    expect(JSON.stringify(layout)).toBe(layoutSnapshot);
    expect(JSON.stringify(petMeta)).toBe(petMetaSnapshot);
  });
});

// ==================== layout-rpx 映射 ====================

describe('layout-rpx：px → rpx（复用 mobile-layout，不另写尺寸公式）', () => {
  it('尺寸字段按 750/视口宽换算；计数/布尔/视口原样保留', () => {
    expect(regularLayout.viewportWidth).toBe(390);
    // 根级视口宽不是尺寸白名单字段，保持 px 原值（换算基准本身不变）。
    expect(regularLayoutRpx.viewportWidth).toBe(390);
    expect(regularLayoutRpx.viewportHeight).toBe(844);
    expect(regularLayoutRpx.rows).toBe(3);
    expect(regularLayoutRpx.columns).toBe(4);
    expect(regularLayoutRpx.cardCount).toBe(12);
    expect(regularLayoutRpx.compactLevel).toBe(0);
    expect(typeof regularLayoutRpx.compactLevel).toBe('number');
    expect(regularLayoutRpx.fits).toBe(true);
    expect(typeof regularLayoutRpx.fits).toBe('boolean');
    expect(regularLayoutRpx.board.rows).toBe(3);
    // 选关网格为固定 2 列 × 5 行（计数不换算）。
    expect(regularLayoutRpx.overlays.levelSelect.grid.rows).toBe(5);
    expect(regularLayoutRpx.overlays.levelSelect.grid.columns).toBe(2);
    // 尺寸字段换算。
    expect(regularLayoutRpx.board.cardWidth).toBe(pxToRpx(regularLayout.board.cardWidth, 390));
    expect(regularLayoutRpx.board.cardHeight).toBe(pxToRpx(regularLayout.board.cardHeight, 390));
    expect(regularLayoutRpx.board.cardFontSize).toBe(pxToRpx(regularLayout.board.cardFontSize, 390));
    expect(regularLayoutRpx.board.cardBorderRadius).toBe(
      pxToRpx(regularLayout.board.cardBorderRadius, 390),
    );
    expect(regularLayoutRpx.hud.height).toBe(pxToRpx(regularLayout.hud.height, 390));
    expect(regularLayoutRpx.overlays.result.buttonHeight).toBe(
      pxToRpx(regularLayout.overlays.result.buttonHeight, 390),
    );
    // warnings 等非数值字段原样复制。
    expect(regularLayoutRpx.warnings).toEqual(regularLayout.warnings);
  });

  it('密集档：compactLevel 仍为数字 2，不被换算', () => {
    const densePx = computeGameLayout({
      viewportWidth: 320,
      viewportHeight: 420,
      rows: 6,
      columns: 5,
      cardCount: 30,
      scene: 'playing',
    });
    expect(densePx.compactLevel).toBe(2);
    const denseRpx = buildLayoutRpx(densePx);
    expect(denseRpx.compactLevel).toBe(2);
    expect(denseRpx.board.rows).toBe(6);
    expect(denseRpx.board.columns).toBe(5);
    expect(denseRpx.board.cardWidth).toBe(pxToRpx(densePx.board.cardWidth, 320));
    expect(isDenseCompact(denseRpx)).toBe(true);
  });

  it('toRpxTree：白名单键换算，其余原样', () => {
    expect(toRpxTree(10, 'cardWidth', 200)).toBe(37.5);
    expect(toRpxTree(10, 'rows', 200)).toBe(10);
    expect(toRpxTree(10, 'fits', 200)).toBe(10);
    expect(toRpxTree(10, 'compactLevel', 200)).toBe(10);
    expect(toRpxTree('text', 'width', 200)).toBe('text');
    expect(toRpxTree(null, 'left', 200)).toBe(null);
    expect(toRpxTree(true, 'height', 200)).toBe(true);
    expect(toRpxTree([10, 20], 'gapX', 250)).toEqual([30, 60]);
    expect(
      toRpxTree({ width: 10, rows: 3, nested: [{ height: 8, id: 'x' }] }, 'layout', 250),
    ).toEqual({ width: 30, rows: 3, nested: [{ height: 24, id: 'x' }] });
  });

  it('layoutSceneForStatus：状态 → 场景（瞬态并入 playing）', () => {
    expect(layoutSceneForStatus('preview')).toBe('preview');
    expect(layoutSceneForStatus('won')).toBe('won');
    expect(layoutSceneForStatus('lost')).toBe('lost');
    expect(layoutSceneForStatus('playing')).toBe('playing');
    expect(layoutSceneForStatus('ready')).toBe('playing');
  });
});

// ==================== 统一字体族回归（生产 WXSS 退役后） ====================
// 旧统一字体契约曾锚在生产 app.wxss / shared/theme.wxss（组件层 --mm-font-family）。
// 小游戏包清零 WXSS（真机拒绝 /app.wxss）后：生产唯一字体入口是
// game/canvas-paint.ts 的 CANVAS_FONT_FAMILY——本地系统无衬线栈（含
// PingFang SC / Microsoft YaHei 中文回退），不引入网络字体；三级字重
// 400/600/700 由 CANVAS_FONT_ROLES 与 tests/game/canvas-dialogs-visual.test.ts
// 「字体角色规格」锁定。设计侧 design/ui-prototype/theme.wxss 迁自旧
// shared/theme.wxss，仅作 token 参考，须与 token 逐字同步不漂移。

describe('统一字体族回归：canvas-paint 与 design token 同源', () => {
  const normalize = (value: string): string => value.replace(/[\s'"]/g, '').toLowerCase();

  it('CANVAS_FONT_FAMILY 与 design-tokens.json 字体族逐字一致：含中文回退、无第二字体族', () => {
    const tokens = JSON.parse(designTokensSource) as { typography: Record<string, unknown> };
    const fontFamily = String(tokens.typography.fontFamily);
    expect(normalize(CANVAS_FONT_FAMILY)).toBe(normalize(fontFamily));
    // 中文回退与无衬线兜底齐备；数字与英文同源（不另设数字字体族）。
    expect(normalize(fontFamily)).toContain('pingfangsc');
    expect(normalize(fontFamily)).toContain('microsoftyahei');
    expect(normalize(fontFamily)).toContain('sans-serif');
  });

  it('设计侧 theme.wxss 的 --mm-font-family 与同一 token 同步：参考基准不漂移、无网络字体', () => {
    const tokens = JSON.parse(designTokensSource) as { typography: Record<string, unknown> };
    const fontFamily = String(tokens.typography.fontFamily);
    expect(normalize(designThemeWxssSource)).toContain(normalize(fontFamily));
    // 不引入网络字体：设计参考样式无 @font-face / 字体 url()。
    expect(designThemeWxssSource.includes('@font-face')).toBe(false);
    expect(designThemeWxssSource).not.toMatch(/font[^;]*url\s*\(/i);
  });

  it('设计侧 theme.wxss 字重不越三级契约：∈ {400,500,600,700}，旧 800 不回流', () => {
    const weights = [...designThemeWxssSource.matchAll(/font-weight\s*:\s*(\d+)/g)]
      .map((match) => Number(match[1]));
    for (const weight of weights) {
      expect([400, 500, 600, 700]).toContain(weight);
    }
    expect(designThemeWxssSource.includes('font-weight: 800')).toBe(false);
    expect(weights.length).toBeGreaterThan(0);
  });
});

// ==================== 组件纪律：不带 wx / 存储 / 定时器 ====================

describe('共享模块纪律：纯函数，无 wx / 存储 / 定时器', () => {
  const SOURCES: readonly [string, string][] = [
    ['game-contract.ts', gameContractSource],
    ['view-models.ts', viewModelsSource],
    ['layout-rpx.ts', layoutRpxSource],
    ['manifest.ts', manifestSource],
  ];

  const BANNED = [
    'getStorageSync',
    'setStorageSync',
    'setInterval',
    'setTimeout',
    'clearInterval',
    'clearTimeout',
    'Date.now',
  ] as const;

  it('源码不出现 wx.* / 存储与定时器 API（node 直连 import 也是证明）', () => {
    for (const [name, source] of SOURCES) {
      expect(source, `${name} 不应出现 wx.*`).not.toMatch(/\bwx\s*\./);
      for (const banned of BANNED) {
        expect(source.includes(banned), `${name} 不应包含 ${banned}`).toBe(false);
      }
    }
  });
});

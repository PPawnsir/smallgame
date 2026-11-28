import { describe, expect, it } from 'vitest';

import {
  buildCanvasUiScene,
  createCanvasFootprintHitRegions,
  createCanvasUI,
  renderCanvasUi,
  resizeCanvasViewport,
  type CanvasUiInput,
} from '../../miniprogram/game/canvas-ui';
import { buildCanvasDialogScene, type CanvasDialog } from '../../miniprogram/game/canvas-dialogs';
import { CanvasInputController, hitTestCanvasRegions, type CanvasIntent } from '../../miniprogram/game/canvas-input';
import {
  buildAudioSettingsViewModel,
  buildCampRewardViewModel,
  buildLevelSelectViewModel,
  buildPetCollectionCampProperties,
  buildPetCollectionViewModel,
  buildResultViewModel,
} from '../../miniprogram/components/shared/view-models';
import { DEFAULT_AUDIO_SETTINGS } from '../../miniprogram/utils/audio';
import { requireLevelConfig } from '../../miniprogram/utils/challenge';
import {
  createGameForLevel,
  endPreview,
  selectCard,
  type GameState,
} from '../../miniprogram/utils/game';
import { computeGameLayout } from '../../miniprogram/utils/mobile-layout';
import { createPetMeta, type PetMeta } from '../../miniprogram/utils/pets';

const CONFIG = requireLevelConfig(1);

function playingGame(): GameState {
  return endPreview(createGameForLevel(CONFIG, () => 0.99));
}

function wonGame(): GameState {
  let game = playingGame();
  for (const symbol of ['🍎', '🍐']) {
    const ids = game.cards.filter((card) => card.symbol === symbol).map((card) => card.id);
    game = selectCard(selectCard(game, ids[0]!), ids[1]!);
  }
  return game;
}

function petMeta(): PetMeta {
  return {
    ...createPetMeta(), fragments: 300,
    ownedPetIds: ['pu-tong'], activePetId: 'pu-tong',
  };
}

function baseInput(game = playingGame()): CanvasUiInput {
  return {
    game,
    config: CONFIG,
    layout: computeGameLayout({
      viewportWidth: 390, viewportHeight: 844, safeAreaTop: 44, safeAreaBottom: 34,
      rows: CONFIG.rows, columns: CONFIG.columns, cardCount: CONFIG.pairCount * 2,
      scene: game.status === 'won' ? 'won' : 'playing',
    }),
    petMeta: petMeta(),
    audioSettings: DEFAULT_AUDIO_SETTINGS,
  };
}

interface RecordedCall {
  readonly name: string;
  readonly args: readonly unknown[];
  readonly fillStyle?: unknown;
  readonly font?: string;
}

class RecordingContext {
  readonly calls: RecordedCall[] = [];
  fillStyle: unknown = '';
  strokeStyle: unknown = '';
  lineWidth = 1;
  font = '';
  textAlign: unknown = 'left';
  textBaseline: unknown = 'middle';

  private record(name: string, args: readonly unknown[]): void {
    this.calls.push({ name, args, fillStyle: this.fillStyle, font: this.font });
  }
  save(): void { this.record('save', []); }
  restore(): void { this.record('restore', []); }
  setTransform(...args: number[]): void { this.record('setTransform', args); }
  clearRect(...args: number[]): void { this.record('clearRect', args); }
  fillRect(...args: number[]): void { this.record('fillRect', args); }
  strokeRect(...args: number[]): void { this.record('strokeRect', args); }
  fillText(...args: unknown[]): void { this.record('fillText', args); }

  texts(): string[] {
    return this.calls.filter((call) => call.name === 'fillText').map((call) => String(call.args[0]));
  }
}

function centerOf(scene: ReturnType<typeof buildCanvasUiScene>, id: string) {
  const region = scene.regions.find((item) => item.id === id);
  if (region === undefined) throw new Error(`Missing region ${id}`);
  return { x: region.rect.x + region.rect.width / 2, y: region.rect.y + region.rect.height / 2 };
}

function tap(scene: ReturnType<typeof buildCanvasUiScene>, id: string) {
  const input = new CanvasInputController();
  input.setRegions(scene.regions);
  const point = centerOf(scene, id);
  input.start(point);
  return input.end(point)?.intent ?? null;
}

function levelDialog(input: CanvasUiInput): CanvasDialog {
  return {
    type: 'levelSelect',
    viewModel: buildLevelSelectViewModel({ unlockedLevel: 3 }, { 1: 100 }, {}, 1, input.layout, true),
  };
}

function resultDialog(input: CanvasUiInput): CanvasDialog {
  return { type: 'result', viewModel: buildResultViewModel(wonGame(), CONFIG, input.layout, true) };
}

function petDialog(input: CanvasUiInput, options: {
  mode?: 'atlas' | 'readonly' | 'camp'; selectedPetId?: string; confirmingPetId?: string;
  meta?: PetMeta;
} = {}): CanvasDialog {
  const mode = options.mode ?? 'atlas';
  return {
    type: 'pet', selectedPetId: options.selectedPetId, confirmingPetId: options.confirmingPetId,
    viewModel: {
      visible: true,
      collection: buildPetCollectionViewModel(options.meta ?? petMeta(), 7),
      mode,
      camp: mode === 'camp' ? buildPetCollectionCampProperties({
        won: true, level: 1, awardedFragments: 40, firstClear: true, bestScoreRewarded: false,
      }, input.config.level < 10) : null,
    },
  };
}

function audioDialog(): CanvasDialog {
  return { type: 'audio', viewModel: buildAudioSettingsViewModel(DEFAULT_AUDIO_SETTINGS, true) };
}

describe('全屏 HUD 与 actions 记录型渲染', () => {
  it('消费现有 VM 文案并注册棋盘/HUD/actions 统一区域', () => {
    const input = baseInput();
    const before = JSON.stringify(input.game);
    const scene = buildCanvasUiScene(input);
    const context = new RecordingContext();
    renderCanvasUi(context, scene);
    expect(context.texts()).toEqual(expect.arrayContaining(
      ['拾忆浮岛', 'L1 初芽岛 ›', '♫ 声音', '00:30', '候选区域', '↻ 重开'],
    ));
    expect(scene.regions.filter((item) => item.layer === 'board')).toHaveLength(4);
    expect(scene.regions.find((item) => item.id === 'action:hint')?.enabled).toBe(false);
    expect(tap(scene, 'action:hint')).toBeNull();
    expect(tap(scene, 'hud:level')).toEqual({ type: 'openLevelSelect' });
    expect(tap(scene, 'hud:audio')).toEqual({ type: 'openAudio' });
    expect(JSON.stringify(input.game)).toBe(before);
  });

  it('『‹ 返回浮岛』独立按钮：热区 ≥44、清晰绘制，点击只发 openLevelSelect 且不动 GameState', () => {
    const input = baseInput();
    const before = JSON.stringify(input.game);
    const scene = buildCanvasUiScene(input);
    const context = new RecordingContext();
    renderCanvasUi(context, scene);
    // 独立且清晰可见：文案绘制在 HUD 顶行，与关卡/声音入口并列。
    expect(context.texts()).toContain('‹ 返回浮岛');
    const back = scene.regions.find((item) => item.id === 'hud:back')!;
    expect(back.rect.width).toBeGreaterThanOrEqual(44);
    expect(back.rect.height).toBeGreaterThanOrEqual(44);
    expect(back.layer).toBe('hud');
    expect(back.enabled).toBe(true);
    expect(back.intent).toEqual({ type: 'openLevelSelect' });
    // 通过 CanvasInputController 断言一次点击只发一个 openLevelSelect 意图。
    const intents: CanvasIntent[] = [];
    const controller = new CanvasInputController({ onIntent: (intent) => { intents.push(intent); } });
    controller.setRegions(scene.regions);
    const point = centerOf(scene, 'hud:back');
    controller.start(point);
    const tapped = controller.end(point);
    expect(tapped?.intent).toEqual({ type: 'openLevelSelect' });
    expect(intents).toEqual([{ type: 'openLevelSelect' }]);
    // 关卡与声音入口保留，语义不变。
    expect(tap(scene, 'hud:level')).toEqual({ type: 'openLevelSelect' });
    expect(tap(scene, 'hud:audio')).toEqual({ type: 'openAudio' });
    expect(JSON.stringify(input.game)).toBe(before);
  });

  it('hud:level chip 备案品牌双行：上行『拾忆浮岛』、下行原关卡文案；双尺寸渲染与触控意图回归', () => {
    for (const viewport of [
      { width: 390, height: 844, safeAreaTop: 44, safeAreaBottom: 34 },
      { width: 320, height: 568, safeAreaTop: 20, safeAreaBottom: 0 },
    ]) {
      const game = playingGame();
      const input: CanvasUiInput = {
        game,
        config: CONFIG,
        layout: computeGameLayout({
          viewportWidth: viewport.width, viewportHeight: viewport.height,
          safeAreaTop: viewport.safeAreaTop, safeAreaBottom: viewport.safeAreaBottom,
          rows: CONFIG.rows, columns: CONFIG.columns, cardCount: CONFIG.pairCount * 2,
          scene: 'playing',
        }),
        petMeta: petMeta(),
        audioSettings: DEFAULT_AUDIO_SETTINGS,
      };
      const scene = buildCanvasUiScene(input);
      const context = new RecordingContext();
      renderCanvasUi(context, scene);
      const texts = context.texts();
      expect(texts, String(viewport.width)).toContain('拾忆浮岛');
      expect(texts, String(viewport.width)).toContain('L1 初芽岛 ›');
      const level = scene.regions.find((item) => item.id === 'hud:level')!;
      expect(level.rect.width, String(viewport.width)).toBeGreaterThanOrEqual(44);
      expect(level.rect.height, String(viewport.width)).toBeGreaterThanOrEqual(44);
      expect(level.layer).toBe('hud');
      expect(level.enabled).toBe(true);
      expect(level.intent).toEqual({ type: 'openLevelSelect' });
      expect(tap(scene, 'hud:level'), String(viewport.width)).toEqual({ type: 'openLevelSelect' });
      // 返回/声音按钮与原规则不动。
      expect(tap(scene, 'hud:back'), String(viewport.width)).toEqual({ type: 'openLevelSelect' });
      expect(tap(scene, 'hud:audio'), String(viewport.width)).toEqual({ type: 'openAudio' });
    }
  });

  it('首翻后仅发 hint/reset/cardTap 意图，UI 不自行翻牌或扣能量', () => {
    const game = playingGame();
    const first = game.cards[0]!;
    const anchored = { ...game, selectedIds: [first.id], cards: game.cards.map((card) =>
      card.id === first.id ? { ...card, isFlipped: true } : card) };
    const input = baseInput(anchored);
    const before = JSON.stringify(anchored);
    const scene = buildCanvasUiScene(input);
    expect(tap(scene, 'action:hint')).toEqual({ type: 'hint' });
    expect(tap(scene, 'action:reset')).toEqual({ type: 'reset' });
    const card = scene.regions.find((item) => item.layer === 'board' && item.enabled !== false)!;
    expect(tap(scene, card.id)).toEqual({ type: 'cardTap', cardId: card.intent?.type === 'cardTap' ? card.intent.cardId : '' });
    expect(JSON.stringify(anchored)).toBe(before);
    expect(anchored.resonanceEnergy).toBe(1);
  });

  it('所有主要按钮/卡片热区至少 44 CSS px', () => {
    const scene = buildCanvasUiScene({ ...baseInput(), dialog: levelDialog(baseInput()) });
    const decorative = new Set(['dialog:mask', 'dialog:panel', 'pet:detail']);
    for (const region of scene.regions.filter((item) => !decorative.has(item.id))) {
      expect(region.rect.width, region.id).toBeGreaterThanOrEqual(44);
      expect(region.rect.height, region.id).toBeGreaterThanOrEqual(44);
    }
  });
});

describe('选关与胜负弹层', () => {
  it('10 关同屏，锁关命中不穿透棋盘，解锁关只发 chooseLevel', () => {
    const input = baseInput();
    const scene = buildCanvasUiScene({ ...input, dialog: levelDialog(input) });
    const context = new RecordingContext();
    renderCanvasUi(context, scene);
    expect(scene.regions.filter((item) => item.id.startsWith('level:') && !item.id.endsWith(':meta'))).toHaveLength(10);
    expect(context.texts()).toContain('选择浮岛');
    expect(scene.regions.find((item) => item.id === 'level:10')?.enabled).toBe(false);
    expect(tap(scene, 'level:10')).toBeNull();
    expect(tap(scene, 'level:2')).toEqual({ type: 'chooseLevel', level: 2 });
    expect(tap(scene, 'dialog:close')).toEqual({ type: 'closeDialog' });
  });

  it('胜负层绘制战绩并提供 next/reset/camp/选关，遮罩不意外关闭', () => {
    const game = wonGame();
    const input = baseInput(game);
    const scene = buildCanvasUiScene({ ...input, dialog: resultDialog(input) });
    const context = new RecordingContext();
    renderCanvasUi(context, scene);
    expect(context.texts()).toEqual(expect.arrayContaining(['浮岛共鸣！', '积分', '步数', '下一关', '去营地']));
    expect(tap(scene, 'result:next')).toEqual({ type: 'next' });
    expect(tap(scene, 'result:reset')).toEqual({ type: 'reset' });
    expect(tap(scene, 'result:camp')).toEqual({ type: 'openCamp' });
    expect(tap(scene, 'result:levels')).toEqual({ type: 'openLevelSelect' });
    const mask = scene.regions.find((item) => item.id === 'dialog:mask')!;
    expect(mask.enabled).toBe(false);
    expect(hitTestCanvasRegions(scene.regions, { x: 1, y: 1 })?.id).toBe('dialog:mask');
    expect(tap(scene, 'dialog:mask')).toBeNull();
  });

  it('弹层绘制操作位于 HUD 之后且遮罩覆盖完整视口', () => {
    const input = baseInput();
    const scene = buildCanvasUiScene({ ...input, dialog: resultDialog(input) });
    const maskIndex = scene.operations.findIndex((item) => item.id === 'dialog:mask');
    const hudIndex = scene.operations.findIndex((item) => item.id === 'hud:level');
    expect(maskIndex).toBeGreaterThan(hudIndex);
    const mask = scene.operations[maskIndex]!;
    expect(mask.kind === 'rect' ? mask.rect : null).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  });
});

describe('宠物图鉴与关间营地', () => {
  it('三宠列表→详情→确认只发 openPetDetail/prepareRedeem/redeem，不扣碎片', () => {
    const input = baseInput();
    const before = JSON.stringify(input.petMeta);
    const list = buildCanvasUiScene({ ...input, dialog: petDialog(input) });
    expect(tap(list, 'pet:dou-hao-wei')).toEqual({ type: 'openPetDetail', petId: 'dou-hao-wei' });
    const detail = buildCanvasUiScene({ ...input,
      dialog: petDialog(input, { selectedPetId: 'dou-hao-wei' }) });
    const context = new RecordingContext();
    renderCanvasUi(context, detail);
    expect(context.texts().some((value) => value.includes('罗盘鼻'))).toBe(true);
    expect(tap(detail, 'pet:dou-hao-wei:redeem')).toEqual({ type: 'prepareRedeem', petId: 'dou-hao-wei' });
    const confirming = buildCanvasUiScene({ ...input, dialog: petDialog(input, {
      selectedPetId: 'dou-hao-wei', confirmingPetId: 'dou-hao-wei',
    }) });
    expect(tap(confirming, 'pet:dou-hao-wei:redeem')).toEqual({ type: 'redeem', petId: 'dou-hao-wei' });
    expect(tap(confirming, 'pet:dou-hao-wei:cancel')).toEqual({ type: 'cancelRedeem' });
    expect(tap(confirming, 'pet:back')).toEqual({ type: 'closePetDetail' });
    expect(JSON.stringify(input.petMeta)).toBe(before);
    expect(input.petMeta.fragments).toBe(300);
  });

  it('已拥有可 carry，已携带/只读/锁定均不可伪造操作', () => {
    const input = baseInput();
    const ownedMeta = { ...petMeta(), ownedPetIds: ['pu-tong', 'dou-hao-wei'] as const };
    const owned = buildCanvasUiScene({ ...input, dialog: petDialog(input, {
      selectedPetId: 'dou-hao-wei', meta: ownedMeta,
    }) });
    expect(tap(owned, 'pet:dou-hao-wei:carry')).toEqual({ type: 'carry', petId: 'dou-hao-wei' });
    const carried = buildCanvasUiScene({ ...input, dialog: petDialog(input, { selectedPetId: 'pu-tong' }) });
    expect(tap(carried, 'pet:pu-tong:state')).toBeNull();
    const readonly = buildCanvasUiScene({ ...input, dialog: petDialog(input, {
      mode: 'readonly', selectedPetId: 'dou-hao-wei',
    }) });
    expect(tap(readonly, 'pet:dou-hao-wei:readonly')).toBeNull();
  });

  it('营地只展示页面已计算奖励并继续 next', () => {
    const input = baseInput(wonGame());
    const scene = buildCanvasUiScene({ ...input, dialog: petDialog(input, { mode: 'camp' }) });
    const context = new RecordingContext();
    renderCanvasUi(context, scene);
    const reward = buildCampRewardViewModel({
      won: true, level: 1, awardedFragments: 40, firstClear: true, bestScoreRewarded: false,
    });
    expect(context.texts()).toContain(reward.summaryText);
    expect(tap(scene, 'pet:next')).toEqual({ type: 'next' });
  });
});

describe('音频、足迹与 DPR/resize', () => {
  it('音乐/音效独立开关与滑杆共用弹层命中', () => {
    const input = baseInput();
    const scene = buildCanvasUiScene({ ...input, dialog: audioDialog() });
    const context = new RecordingContext();
    renderCanvasUi(context, scene);
    expect(context.texts()).toEqual(expect.arrayContaining(['声音设置', '音乐 · 45%', '音效 · 80%']));
    expect(tap(scene, 'audio:music:enabled')).toEqual({
      type: 'audioChange', channel: 'music', field: 'enabled', value: false,
    });
    expect(tap(scene, 'audio:sfx:enabled')).toEqual({
      type: 'audioChange', channel: 'sfx', field: 'enabled', value: false,
    });
    const slider = scene.regions.find((item) => item.id === 'audio:music:volume')!;
    expect(slider.rect.height).toBeGreaterThanOrEqual(44);
    const controller = new CanvasInputController();
    controller.setRegions(scene.regions);
    const point = { x: slider.rect.x + slider.rect.width * 0.6, y: slider.rect.y + 20 };
    controller.start(point);
    expect(controller.end(point)?.intent).toEqual({
      type: 'audioChange', channel: 'music', field: 'volume', value: 0.6,
    });
  });

  it('足迹操作区只含 stableId/追踪状态，热区扩展且按追踪→排除→清除循环', () => {
    const source = {
      stableId: 'path-public-a', tracked: false, excluded: false,
      rect: { x: 100, y: 300, width: 20, height: 20 },
      truth: { partnerCardId: 'secret' }, endpointCardId: 'secret',
    };
    const [region] = createCanvasFootprintHitRegions([source]);
    expect(region!.rect.width).toBe(44);
    expect(region!.rect.height).toBe(44);
    expect(region!.footprint).toEqual({ stableId: 'path-public-a', tracked: false, excluded: false });
    expect(region!.footprint).not.toHaveProperty('truth');
    expect(region!.footprint).not.toHaveProperty('endpointCardId');
    expect(region!.intent).toEqual({ type: 'footprint', stableId: 'path-public-a', action: 'track' });
    expect(createCanvasFootprintHitRegions([{ ...source, tracked: true }])[0]!.intent)
      .toEqual({ type: 'footprint', stableId: 'path-public-a', action: 'exclude' });
    expect(createCanvasFootprintHitRegions([{ ...source, excluded: true }])[0]!.intent)
      .toEqual({ type: 'footprint', stableId: 'path-public-a', action: 'clear' });
  });

  it('DPR 只改变 backing store，resize 后 CSS 几何和记录坐标保持正确', () => {
    const canvas = { width: 0, height: 0 };
    expect(resizeCanvasViewport(canvas, 390, 844, 3)).toEqual({
      width: 390, height: 844, dpr: 3, pixelWidth: 1170, pixelHeight: 2532, changed: true,
    });
    expect(canvas).toEqual({ width: 1170, height: 2532 });
    expect(resizeCanvasViewport(canvas, 390, 844, 3).changed).toBe(false);
    const input = baseInput();
    const scene = buildCanvasUiScene({ ...input, dpr: 3 });
    const context = new RecordingContext();
    renderCanvasUi(context, scene, { clear: true });
    expect(context.calls.find((call) => call.name === 'setTransform')?.args).toEqual([3, 0, 0, 3, 0, 0]);
    expect(context.calls.find((call) => call.name === 'clearRect')?.args).toEqual([0, 0, 390, 844]);
    expect(scene.regions.find((item) => item.id === 'hud:level')?.rect.width).toBeLessThanOrEqual(390);
  });

  it('CanvasUI 薄组合器支持空场景、换场景与 resize', () => {
    const ui = createCanvasUI();
    const context = new RecordingContext();
    expect(ui.render(context)).toBe(false);
    ui.setScene(baseInput());
    expect(ui.getHitRegions().length).toBeGreaterThan(0);
    expect(ui.render(context)).toBe(true);
    const canvas = { width: 0, height: 0 };
    ui.resize(canvas, 320, 568, 2);
    expect(canvas).toEqual({ width: 640, height: 1136 });
  });

  it('每类弹层的主要热区均 ≥44，全部绘制几何为有限数', () => {
    const input = baseInput(wonGame());
    const dialogs: CanvasDialog[] = [
      levelDialog(input), resultDialog(input), petDialog(input),
      petDialog(input, { mode: 'camp' }),
      petDialog(input, { selectedPetId: 'dou-hao-wei', confirmingPetId: 'dou-hao-wei' }),
      audioDialog(),
    ];
    for (const dialog of dialogs) {
      const scene = buildCanvasUiScene({ ...input, dialog });
      for (const region of scene.regions) {
        if (region.id === 'dialog:mask' || region.id === 'dialog:panel' || region.id === 'pet:detail') continue;
        expect(region.rect.width, `${dialog.type}:${region.id}`).toBeGreaterThanOrEqual(44);
        expect(region.rect.height, `${dialog.type}:${region.id}`).toBeGreaterThanOrEqual(44);
      }
      for (const operation of scene.operations) {
        const values = operation.kind === 'rect' || operation.kind === 'roundRect' || operation.kind === 'image'
          ? [operation.rect.x, operation.rect.y, operation.rect.width, operation.rect.height]
          : operation.kind === 'path'
            ? operation.points.flatMap((point) => [point.x, point.y])
            : [operation.x, operation.y];
        expect(values.every(Number.isFinite), `${dialog.type}:${operation.id ?? 'paint'}`).toBe(true);
      }
    }
  });

  it('隐藏弹层不产生区域或绘制指令', () => {
    const input = baseInput();
    const dialog = audioDialog();
    if (dialog.type !== 'audio') throw new Error('audio fixture expected');
    const hidden: CanvasDialog = { ...dialog, viewModel: { ...dialog.viewModel, visible: false } };
    const scene = buildCanvasDialogScene(hidden, input.layout);
    expect(scene.regions).toEqual([]);
    expect(scene.operations).toEqual([]);
  });
});

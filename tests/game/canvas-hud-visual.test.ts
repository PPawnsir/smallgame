import { describe, expect, it } from 'vitest';
// @ts-expect-error -- node:fs 仅在 Vitest 进程使用
import { readFileSync } from 'node:fs';
// @ts-expect-error -- node:path 仅在 Vitest 进程使用
import path from 'node:path';

import {
  buildCanvasUiScene,
  createCanvasFootprintHitRegions,
  createCanvasUI,
  renderCanvasUi,
  type CanvasFootprintControl,
  type CanvasUiInput,
  type CanvasUiScene,
} from '../../miniprogram/game/canvas-ui';
import {
  hitTestCanvasRegions,
  CanvasInputController,
} from '../../miniprogram/game/canvas-input';
import {
  CANVAS_FONT_FAMILY,
  canvasFont,
  type CanvasDrawableImageLike,
} from '../../miniprogram/game/canvas-paint';
import { CANVAS_BUTTON_RADIUS } from '../../miniprogram/game/canvas-dialogs';
import {
  buildAudioSettingsViewModel,
  buildLevelSelectViewModel,
  buildPetCollectionCampProperties,
  buildPetCollectionViewModel,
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

/** 首翻已锚定（第一张卡翻起）：主技能可用，用于首翻后意图回归。 */
function anchoredGame(): GameState {
  const game = playingGame();
  const first = game.cards[0]!;
  return {
    ...game, selectedIds: [first.id],
    cards: game.cards.map((card) => card.id === first.id ? { ...card, isFlipped: true } : card),
  };
}

function petMeta(): PetMeta {
  return {
    ...createPetMeta(), fragments: 300,
    ownedPetIds: ['pu-tong'], activePetId: 'pu-tong',
  };
}

function layoutFor(width: number, height: number, game: GameState) {
  return computeGameLayout({
    viewportWidth: width, viewportHeight: height,
    safeAreaTop: width >= 390 ? 44 : 20, safeAreaBottom: width >= 390 ? 34 : 0,
    rows: CONFIG.rows, columns: CONFIG.columns, cardCount: CONFIG.pairCount * 2,
    scene: game.status === 'won' ? 'won' : 'playing',
  });
}

function baseInput(game = playingGame(), width = 390, height = 844): CanvasUiInput {
  return {
    game,
    config: CONFIG,
    layout: layoutFor(width, height, game),
    petMeta: petMeta(),
    audioSettings: DEFAULT_AUDIO_SETTINGS,
  };
}

function audioDialog() {
  return { type: 'audio' as const, viewModel: buildAudioSettingsViewModel(DEFAULT_AUDIO_SETTINGS, true) };
}

function levelDialog(input: CanvasUiInput) {
  return {
    type: 'levelSelect' as const,
    viewModel: buildLevelSelectViewModel({ unlockedLevel: 3 }, { 1: 100 }, {}, 1, input.layout, true),
  };
}

function petDialog() {
  return {
    type: 'pet' as const,
    viewModel: {
      visible: true,
      collection: buildPetCollectionViewModel(petMeta(), 7),
      mode: 'atlas' as const,
      camp: buildPetCollectionCampProperties({
        won: true, level: 1, awardedFragments: 40, firstClear: true, bestScoreRewarded: false,
      }, CONFIG.level < 10),
    },
  };
}

/** 混入 truth/endpoint 的原始控件：UI 层只允许消费公开字段。 */
const footprintSource = {
  stableId: 'path-a', tracked: false, excluded: false,
  rect: { x: 100, y: 300, width: 20, height: 20 },
  truth: { partnerCardId: 'secret-partner' },
  endpointCardId: 'secret-endpoint',
};
const footprintTracked = { ...footprintSource, stableId: 'path-b', tracked: true };
const footprintExcluded = { ...footprintSource, stableId: 'path-c', excluded: true };

interface RecordedCall {
  readonly name: string;
  readonly args: readonly unknown[];
  readonly fillStyle?: unknown;
}

/** 富 API 上下文：渐变/roundRect/路径/阴影/drawImage 全量可用。 */
class RichContext {
  readonly calls: RecordedCall[] = [];
  fillStyle: unknown = '';
  strokeStyle: unknown = '';
  lineWidth = 1;
  font = '';
  textAlign: unknown = 'left';
  textBaseline: unknown = 'middle';
  shadowColor: unknown = 'rgba(0,0,0,0)';
  shadowBlur = 0;
  shadowOffsetX = 0;
  shadowOffsetY = 0;

  private record(name: string, args: readonly unknown[]): void {
    this.calls.push({ name, args, fillStyle: this.fillStyle });
  }
  save(): void { this.record('save', []); }
  restore(): void { this.record('restore', []); }
  setTransform(...args: number[]): void { this.record('setTransform', args); }
  clearRect(...args: number[]): void { this.record('clearRect', args); }
  fillRect(...args: number[]): void { this.record('fillRect', args); }
  strokeRect(...args: number[]): void { this.record('strokeRect', args); }
  fillText(text: string, x: number, y: number): void { this.record('fillText', [text, x, y]); }
  beginPath(): void { this.record('beginPath', []); }
  closePath(): void { this.record('closePath', []); }
  moveTo(x: number, y: number): void { this.record('moveTo', [x, y]); }
  lineTo(x: number, y: number): void { this.record('lineTo', [x, y]); }
  arc(x: number, y: number, radius: number): void { this.record('arc', [x, y, radius]); }
  roundRect(x: number, y: number, w: number, h: number, r: number): void {
    this.record('roundRect', [x, y, w, h, r]);
  }
  fill(): void { this.record('fill', [this.shadowColor, this.shadowBlur]); }
  stroke(): void { this.record('stroke', []); }
  createLinearGradient(x0: number, y0: number, x1: number, y1: number) {
    this.record('createLinearGradient', [x0, y0, x1, y1]);
    return { addColorStop: (): void => undefined };
  }
  drawImage(image: unknown, dx: number, dy: number, dw: number, dh: number): void {
    this.record('drawImage', [image, dx, dy, dw, dh]);
  }
  names(): string[] { return this.calls.map((call) => call.name); }
}

/** 基础上下文：只有 rect/text 三件套 + transform，强制走共享 painter 降级路径。 */
class BasicContext {
  readonly calls: RecordedCall[] = [];
  fillStyle: unknown = '';
  strokeStyle: unknown = '';
  lineWidth = 1;
  font = '';
  textAlign: unknown = 'left';
  textBaseline: unknown = 'middle';

  private record(name: string, args: readonly unknown[]): void {
    this.calls.push({ name, args, fillStyle: this.fillStyle });
  }
  save(): void { this.record('save', []); }
  restore(): void { this.record('restore', []); }
  setTransform(...args: number[]): void { this.record('setTransform', args); }
  clearRect(...args: number[]): void { this.record('clearRect', args); }
  fillRect(...args: number[]): void { this.record('fillRect', args); }
  strokeRect(...args: number[]): void { this.record('strokeRect', args); }
  fillText(text: string, x: number, y: number): void { this.record('fillText', [text, x, y]); }
  names(): string[] { return this.calls.map((call) => call.name); }
}

function bitmap(width: number, height: number): CanvasDrawableImageLike {
  return { width, height };
}

function opIndex(scene: CanvasUiScene, id: string): number {
  const index = scene.operations.findIndex((item) => item.id === id);
  if (index < 0) throw new Error(`Missing operation ${id}`);
  return index;
}

function roundOp(scene: CanvasUiScene, id: string) {
  const operation = scene.operations.find((item) => item.id === id && item.kind === 'roundRect');
  if (operation === undefined) throw new Error(`Missing roundRect ${id}`);
  if (operation.kind !== 'roundRect') throw new Error(`${id} is not a roundRect`);
  return operation;
}

function textOp(scene: CanvasUiScene, id: string) {
  const operation = scene.operations.find((item) => item.id === id && item.kind === 'text');
  if (operation === undefined) throw new Error(`Missing text ${id}`);
  if (operation.kind !== 'text') throw new Error(`${id} is not a text`);
  return operation;
}

function centerOf(scene: CanvasUiScene, id: string) {
  const region = scene.regions.find((item) => item.id === id);
  if (region === undefined) throw new Error(`Missing region ${id}`);
  return { x: region.rect.x + region.rect.width / 2, y: region.rect.y + region.rect.height / 2 };
}

function tap(scene: CanvasUiScene, id: string) {
  const input = new CanvasInputController();
  input.setRegions(scene.regions);
  const point = centerOf(scene, id);
  input.start(point);
  return input.end(point)?.intent ?? null;
}

describe('HUD Lab 视觉层级（390×844 富指令）', () => {
  it('纸面卡片：paper 纵向渐变 + line 描边 + 柔和阴影，且最先绘制', () => {
    const input = baseInput();
    const scene = buildCanvasUiScene(input);
    const card = roundOp(scene, 'hud:card');
    expect(scene.operations[0]?.id).toBe('hud:card');
    expect(card.radius).toBe(14);
    expect(card.stroke).toBe('#c6d5cb');
    expect(card.shadow?.blur).toBeGreaterThan(0);
    expect(card.shadow?.offsetY).toBeGreaterThan(0);
    expect(card.fill).toMatchObject({
      type: 'linear',
      stops: [{ offset: 0, color: '#fffdf7' }, { offset: 1, color: '#f7f4ea' }],
    });
    expect(card.rect.height).toBe(input.layout.hud.height);
    expect(card.rect.width).toBe(input.layout.contentWidth);
    expect(opIndex(scene, 'hud:card')).toBeLessThan(opIndex(scene, 'hud:level'));
    expect(opIndex(scene, 'hud:card')).toBeLessThan(opIndex(scene, 'hud:stat-time'));
  });

  it('关卡/岛屿 chip：薄荷胶囊 + 关卡绿字；音频 chip 平时薄荷、弹层开启切金色按下态', () => {
    const scene = buildCanvasUiScene(baseInput());
    const level = roundOp(scene, 'hud:level');
    expect(level.radius).toBe(level.rect.height / 2);
    expect(level.fill).toBe('#dcefe4');
    expect(level.stroke).toBeUndefined();
    expect(textOp(scene, 'hud:level').text).toBe('L1 初芽岛 ›');
    expect(textOp(scene, 'hud:level').fill).toBe('#24705a');
    // 备案品牌双行：上行『拾忆浮岛』小字（label 9、关卡绿），下行原关卡文案；
    // 两行都在 28px 胶囊内、上行在下行之上，胶囊几何与半径不变。
    const brand = textOp(scene, 'hud:level-brand');
    expect(brand.text).toBe('拾忆浮岛');
    expect(brand.font).toBe(canvasFont('label', 9));
    expect(brand.fill).toBe('#24705a');
    const main = textOp(scene, 'hud:level');
    expect(brand.x).toBe(main.x);
    expect(brand.y).toBeLessThan(main.y);
    expect(brand.y).toBeGreaterThan(level.rect.y);
    expect(main.y).toBeLessThan(level.rect.y + level.rect.height);
    expect(level.rect.height).toBe(28);
    expect(level.radius).toBe(14);
    expect(roundOp(scene, 'hud:audio').fill).toBe('#dcefe4');
    expect(textOp(scene, 'hud:audio').text).toBe('♫ 声音');
    // 返回 chip 无品牌行，保持单行口径。
    expect(scene.operations.some((item) => item.id === 'hud:back-brand')).toBe(false);

    const audioOpen = buildCanvasUiScene({ ...baseInput(), dialog: audioDialog() });
    const audio = roundOp(audioOpen, 'hud:audio');
    expect(audio.fill).toBe('#e2b452');
    expect(audio.stroke).toBe('#b98a2e');
    expect(textOp(audioOpen, 'hud:audio').fill).toBe('#4a3510');
  });

  it('五项统计格：时间/步数/积分/连击/共鸣，surface 圆角底先于小标与数值', () => {
    const scene = buildCanvasUiScene(baseInput());
    const ids = ['time', 'moves', 'score', 'streak', 'pairs'] as const;
    for (const id of ids) {
      const cell = roundOp(scene, `hud:stat-${id}`);
      expect(cell.radius).toBe(10);
      expect(cell.fill).toBe('#f0f4ee');
      expect(opIndex(scene, `hud:stat-${id}`)).toBeLessThan(opIndex(scene, `hud:stat-${id}-label`));
      expect(opIndex(scene, `hud:stat-${id}-label`)).toBeLessThan(opIndex(scene, `hud:stat-${id}-value`));
    }
    expect(textOp(scene, 'hud:stat-time-label').text).toBe('时间');
    expect(textOp(scene, 'hud:stat-time-value').text).toBe(scene.hud.timeText);
    expect(textOp(scene, 'hud:stat-time-value').fill).toBe('#17302b');
    expect(textOp(scene, 'hud:stat-moves-value').text).toBe(scene.hud.movesText);
    expect(textOp(scene, 'hud:stat-score-value').text).toBe(scene.hud.scoreText);
    expect(textOp(scene, 'hud:stat-streak-value').text).toBe(scene.hud.streakText);
    expect(textOp(scene, 'hud:stat-pairs-value').text).toBe('0 / 2 对共鸣');
    const won = buildCanvasUiScene(baseInput(wonGame()));
    expect(textOp(won, 'hud:stat-pairs-value').text).toBe('2 / 2 对共鸣');
  });

  it('主操作区三级层级：主技能绿色渐变圆角钮白字（共享按钮家族半径）+ 消耗角标，说明 muted，重开纸面次级', () => {
    const scene = buildCanvasUiScene(baseInput(anchoredGame()));
    const hint = roundOp(scene, 'action:hint');
    // 共享材质统一圆角矩形半径家族：主技能与弹层所有动作按钮同半径，不再用胶囊。
    expect(hint.radius).toBe(CANVAS_BUTTON_RADIUS);
    expect(hint.radius).toBeLessThanOrEqual(Math.min(hint.rect.width, hint.rect.height) / 2);
    expect(hint.stroke).toBe('#24705a');
    expect(hint.shadow?.blur).toBeGreaterThan(0);
    expect(hint.fill).toMatchObject({
      type: 'linear',
      stops: [{ offset: 0, color: '#2c7a60' }, { offset: 1, color: '#24705a' }],
    });
    expect(textOp(scene, 'action:hint').fill).toBe('#ffffff');
    expect(textOp(scene, 'action:hint-charge').text).toBe('−1 共鸣');
    expect(textOp(scene, 'action:hint-charge').fill).toBe('#d7ecdf');
    expect(textOp(scene, 'action:hint-caption').fill).toBe('#5f7a72');
    expect(opIndex(scene, 'action:hint')).toBeLessThan(opIndex(scene, 'action:hint-charge'));
    expect(opIndex(scene, 'action:hint-charge')).toBeLessThan(opIndex(scene, 'action:hint-caption'));
    const reset = roundOp(scene, 'action:reset');
    expect(reset.radius).toBe(CANVAS_BUTTON_RADIUS);
    // 主/次仅以填充、描边、字色区分：形状同家族。
    expect(reset.radius).toBe(hint.radius);
    expect(reset.fill).toBe('#fffdf7');
    expect(reset.stroke).toBe('#c6d5cb');
    expect(textOp(scene, 'action:reset').text).toBe('↻ 重开');
    // 禁用态：灰底灰字，无渐变；禁用原因走说明行文案，不靠颜色猜测。
    const disabled = buildCanvasUiScene(baseInput());
    expect(roundOp(disabled, 'action:hint').fill).toBe('#d4d8d2');
    expect(roundOp(disabled, 'action:hint').radius).toBe(CANVAS_BUTTON_RADIUS);
    expect(textOp(disabled, 'action:hint').fill).toBe('#7c837d');
    expect(scene.regions.find((item) => item.id === 'action:hint')?.enabled).toBe(true);
    expect(disabled.regions.find((item) => item.id === 'action:hint')?.enabled).toBe(false);
  });
  it('品牌双行双尺寸：390/844 与 320/568 两行文案与胶囊几何一致，热区 ≥44', () => {
    for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
      const scene = buildCanvasUiScene(baseInput(playingGame(), viewport.width, viewport.height));
      const capsule = roundOp(scene, 'hud:level');
      const brand = textOp(scene, 'hud:level-brand');
      const main = textOp(scene, 'hud:level');
      expect(brand.text, String(viewport.width)).toBe('拾忆浮岛');
      expect(main.text, String(viewport.width)).toBe('L1 初芽岛 ›');
      expect(capsule.rect.height, String(viewport.width)).toBe(28);
      expect(capsule.radius, String(viewport.width)).toBe(14);
      expect(brand.y, String(viewport.width)).toBeGreaterThan(capsule.rect.y);
      expect(main.y, String(viewport.width)).toBeLessThan(capsule.rect.y + capsule.rect.height);
      expect(brand.y, String(viewport.width)).toBeLessThan(main.y);
      expect(brand.x, String(viewport.width)).toBe(main.x);
      const region = scene.regions.find((item) => item.id === 'hud:level')!;
      expect(region.rect.width, String(viewport.width)).toBeGreaterThanOrEqual(44);
      expect(region.rect.height, String(viewport.width)).toBeGreaterThanOrEqual(44);
      expect(tap(scene, 'hud:level'), String(viewport.width)).toEqual({ type: 'openLevelSelect' });
    }
  });
});

describe('足迹公开控件三态（不泄露真假）', () => {
  it('未标注=薄荷、追踪=金+金描边、排除=灰面+line 描边；文案只描述公开状态', () => {
    const scene = buildCanvasUiScene({
      ...baseInput(),
      footprints: [footprintSource, footprintTracked, footprintExcluded],
    });
    const unmarked = roundOp(scene, 'footprint:path-a');
    expect(unmarked.fill).toBe('#dcefe4');
    expect(unmarked.stroke).toBeUndefined();
    expect(textOp(scene, 'footprint:path-a').text).toBe('追踪足迹');
    expect(textOp(scene, 'footprint:path-a').fill).toBe('#24705a');
    const tracked = roundOp(scene, 'footprint:path-b');
    expect(tracked.fill).toBe('#e2b452');
    expect(tracked.stroke).toBe('#b98a2e');
    expect(textOp(scene, 'footprint:path-b').text).toBe('已追踪足迹');
    expect(textOp(scene, 'footprint:path-b').fill).toBe('#4a3510');
    const excluded = roundOp(scene, 'footprint:path-c');
    expect(excluded.fill).toBe('#f0f4ee');
    expect(excluded.stroke).toBe('#c6d5cb');
    expect(textOp(scene, 'footprint:path-c').text).toBe('已排除足迹');
    expect(textOp(scene, 'footprint:path-c').fill).toBe('#5f7a72');
    for (const id of ['footprint:path-a', 'footprint:path-b', 'footprint:path-c']) {
      const indices = scene.operations
        .map((item, index) => item.id === id ? index : -1)
        .filter((index) => index >= 0);
      expect(indices, id).toHaveLength(2);
      expect(indices[0]!, id).toBeLessThan(indices[1]!);
      expect(scene.operations[indices[0]!]?.kind, id).toBe('roundRect');
      expect(scene.operations[indices[1]!]?.kind, id).toBe('text');
    }
  });

  it('绘制指令与区域都不携带 truth/endpoint；意图按追踪→排除→清除循环', () => {
    expect(JSON.stringify(buildCanvasUiScene({
      ...baseInput(), footprints: [footprintSource, footprintTracked, footprintExcluded],
    }).operations)).not.toContain('secret');
    const regions = createCanvasFootprintHitRegions([footprintSource, footprintTracked, footprintExcluded]);
    expect(JSON.stringify(regions)).not.toContain('secret');
    for (const region of regions) {
      expect(region.footprint).not.toHaveProperty('truth');
      expect(region.footprint).not.toHaveProperty('endpointCardId');
    }
    expect(regions[0]!.intent).toEqual({ type: 'footprint', stableId: 'path-a', action: 'track' });
    expect(regions[1]!.intent).toEqual({ type: 'footprint', stableId: 'path-b', action: 'exclude' });
    expect(regions[2]!.intent).toEqual({ type: 'footprint', stableId: 'path-c', action: 'clear' });
  });
});

// __SPECS__

describe('富绘制与降级（390×844 与 320×568）', () => {
  const viewports: ReadonlyArray<{ readonly width: number; readonly height: number }> = [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ];

  it('富上下文：圆角/渐变/阴影路径全量回放，DPR 只改 setTransform', () => {
    for (const viewport of viewports) {
      const scene = buildCanvasUiScene(baseInput(playingGame(), viewport.width, viewport.height));
      const context = new RichContext();
      renderCanvasUi(context, scene, { clear: true });
      expect(context.names(), String(viewport.width)).toContain('roundRect');
      expect(context.names(), String(viewport.width)).toContain('createLinearGradient');
      expect(context.names(), String(viewport.width)).toContain('fill');
      expect(context.names()[0]).toBe('save');
      expect(context.names()[context.names().length - 1]).toBe('restore');
      expect(context.calls.find((call) => call.name === 'clearRect')?.args)
        .toEqual([0, 0, viewport.width, viewport.height]);
      expect(context.calls.find((call) => call.name === 'setTransform')?.args).toEqual([1, 0, 0, 1, 0, 0]);
    }
    const dprScene = buildCanvasUiScene({ ...baseInput(), dpr: 3 });
    const dprContext = new RichContext();
    renderCanvasUi(dprContext, dprScene);
    expect(dprContext.calls.find((call) => call.name === 'setTransform')?.args).toEqual([3, 0, 0, 3, 0, 0]);
  });

  it('基础上下文：只发 fillRect/strokeRect/fillText + transform，纸面渐变回退实色', () => {
    const allowed = new Set(['save', 'restore', 'setTransform', 'clearRect', 'fillRect', 'strokeRect', 'fillText']);
    for (const viewport of viewports) {
      const scene = buildCanvasUiScene(baseInput(playingGame(), viewport.width, viewport.height));
      const context = new BasicContext();
      expect(() => renderCanvasUi(context, scene, { clear: true })).not.toThrow();
      expect(context.names().every((name) => allowed.has(name)), String(viewport.width)).toBe(true);
      expect(context.calls.find((call) =>
        call.name === 'fillRect' && call.fillStyle === '#fffdf7'), String(viewport.width)).toBeDefined();
      const texts = context.calls
        .filter((call) => call.name === 'fillText')
        .map((call) => String(call.args[0]));
      expect(texts, String(viewport.width)).toEqual(expect.arrayContaining(
        ['拾忆浮岛', 'L1 初芽岛 ›', '♫ 声音', scene.hud.timeText, '候选区域', '↻ 重开'],
      ));
    }
  });

  it('全部绘制几何有限、主要热区 ≥44（含足迹公开控件）', () => {
    const decorative = new Set(['dialog:mask', 'dialog:panel', 'pet:detail']);
    for (const viewport of viewports) {
      const game = playingGame();
      const scene = buildCanvasUiScene({
        ...baseInput(game, viewport.width, viewport.height),
        footprints: [footprintSource, footprintTracked, footprintExcluded],
      });
      for (const operation of scene.operations) {
        const values = operation.kind === 'rect' || operation.kind === 'roundRect' || operation.kind === 'image'
          ? [operation.rect.x, operation.rect.y, operation.rect.width, operation.rect.height]
          : operation.kind === 'path'
            ? operation.points.flatMap((point) => [point.x, point.y])
            : [operation.x, operation.y];
        expect(values.every(Number.isFinite), `${viewport.width}:${operation.id ?? 'paint'}`).toBe(true);
      }
      for (const region of scene.regions) {
        if (decorative.has(region.id)) continue;
        expect(region.rect.width, `${viewport.width}:${region.id}`).toBeGreaterThanOrEqual(44);
        expect(region.rect.height, `${viewport.width}:${region.id}`).toBeGreaterThanOrEqual(44);
      }
    }
  });
});

describe('HUD→弹层顺序、VM 不变与首翻后意图回归', () => {
  it('弹层遮罩与面板操作晚于全部 HUD/主操作区指令，命中优先于 HUD', () => {
    const input = baseInput();
    const scene = buildCanvasUiScene({ ...input, dialog: levelDialog(input) });
    expect(opIndex(scene, 'dialog:mask')).toBeGreaterThan(opIndex(scene, 'hud:card'));
    expect(opIndex(scene, 'dialog:mask')).toBeGreaterThan(opIndex(scene, 'hud:stat-pairs-value'));
    expect(opIndex(scene, 'dialog:mask')).toBeGreaterThan(opIndex(scene, 'action:reset'));
    const mask = scene.operations.find((item) => item.id === 'dialog:mask');
    expect(mask?.kind === 'rect' ? mask.rect : null)
      .toEqual({ x: 0, y: 0, width: input.layout.viewportWidth, height: input.layout.viewportHeight });
    expect(hitTestCanvasRegions(scene.regions, centerOf(scene, 'hud:level'))?.id).toBe('dialog:mask');
  });

  it('VM 不变：构建与渲染前后 GameState / PetMeta 原样（含足迹输入）', () => {
    const input = {
      ...baseInput(anchoredGame()),
      footprints: [footprintSource, footprintTracked] as readonly CanvasFootprintControl[],
    };
    const before = JSON.stringify({ game: input.game, petMeta: input.petMeta });
    const scene = buildCanvasUiScene(input);
    const context = new RichContext();
    renderCanvasUi(context, scene, { clear: true });
    expect(JSON.stringify({ game: input.game, petMeta: input.petMeta })).toBe(before);
    expect(input.game.resonanceEnergy).toBe(1);
  });

  it('首翻后意图：hint/reset/cardTap 原样，主技能热区即共享材质圆角按钮区域', () => {
    const scene = buildCanvasUiScene(baseInput(anchoredGame()));
    expect(tap(scene, 'action:hint')).toEqual({ type: 'hint' });
    expect(tap(scene, 'action:reset')).toEqual({ type: 'reset' });
    const card = scene.regions.find((item) => item.layer === 'board' && item.enabled !== false)!;
    expect(tap(scene, card.id)).toEqual({
      type: 'cardTap', cardId: card.intent?.type === 'cardTap' ? card.intent.cardId : '',
    });
  });
});

describe('图片缓存透传给共享 painter（图鉴缩略图接线）', () => {
  it('renderCanvasUi 透传 resolveImage：宠物弹层 image 指令走 drawImage；缺省走占位回退', () => {
    const scene = buildCanvasUiScene({ ...baseInput(), dialog: petDialog() });
    expect(scene.operations.some((item) => item.kind === 'image')).toBe(true);
    const image = bitmap(100, 60);
    const rich = new RichContext();
    renderCanvasUi(rich, scene, { clear: true, resolveImage: () => image });
    const draws = rich.calls.filter((call) => call.name === 'drawImage');
    expect(draws.length).toBeGreaterThanOrEqual(3);
    expect(draws[0]!.args[0]).toBe(image);
    expect(draws.every((call) => Number.isFinite(Number(call.args[3])))).toBe(true);

    const noCache = new RichContext();
    renderCanvasUi(noCache, scene);
    expect(noCache.names()).not.toContain('drawImage');
    expect(noCache.calls.some((call) => call.name === 'fill')).toBe(true);
  });

  it('CanvasUI.render 同样透传；旧调用缺省 options 仍可用', () => {
    const ui = createCanvasUI({ ...baseInput(), dialog: petDialog() });
    const image = bitmap(80, 80);
    const passthrough = new RichContext();
    expect(ui.render(passthrough, { resolveImage: () => image })).toBe(true);
    expect(passthrough.calls.filter((call) => call.name === 'drawImage').length).toBeGreaterThanOrEqual(3);
    const legacy = new RichContext();
    expect(ui.render(legacy)).toBe(true);
    expect(legacy.names()).not.toContain('drawImage');
  });
});

describe('字体角色与共享按钮材质（HUD 动作口径）', () => {
  const rolePattern = /^(400|600|700) (\d+(?:\.\d+)?)px (.+)$/;

  it('HUD + 弹层组合的全部 text 指令都走角色字体串（两个视口 × 四类弹层）', () => {
    for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
      const base = baseInput(playingGame(), viewport.width, viewport.height);
      const scenes = [
        buildCanvasUiScene(base),
        buildCanvasUiScene({ ...base, footprints: [footprintSource, footprintTracked, footprintExcluded] }),
        buildCanvasUiScene({ ...base, dialog: levelDialog(base) }),
        buildCanvasUiScene({ ...base, dialog: audioDialog() }),
        buildCanvasUiScene({ ...base, dialog: petDialog() }),
      ];
      for (const scene of scenes) {
        const texts = scene.operations.filter((item) => item.kind === 'text');
        expect(texts.length, String(viewport.width)).toBeGreaterThan(0);
        for (const operation of texts) {
          if (operation.kind !== 'text') continue;
          const match = rolePattern.exec(operation.font);
          expect(match, `${viewport.width}:${operation.id ?? 'text'}:${operation.font}`).not.toBeNull();
          expect(['400', '600', '700'], `${viewport.width}:${operation.id}`).toContain(match![1]);
          expect(match![3], `${viewport.width}:${operation.id}`).toBe(CANVAS_FONT_FAMILY);
        }
      }
    }
  });

  it('HUD 字体角色锚点：chip=label(12)、统计小标=body(9)、统计数值=numeric、足迹=label', () => {
    const scene = buildCanvasUiScene({
      ...baseInput(),
      footprints: [footprintSource, footprintTracked, footprintExcluded],
    });
    expect(textOp(scene, 'hud:level').font).toBe(canvasFont('label', 12));
    expect(textOp(scene, 'hud:level-brand').font).toBe(canvasFont('label', 9));
    expect(textOp(scene, 'hud:audio').font).toBe(canvasFont('label', 12));
    expect(textOp(scene, 'hud:stat-time-label').font).toBe(canvasFont('body', 9));
    expect(textOp(scene, 'hud:stat-time-value').font).toBe(canvasFont('numeric'));
    expect(textOp(scene, 'footprint:path-a').font).toBe(canvasFont('label'));
    expect(textOp(scene, 'action:hint-caption').font)
      .toBe(canvasFont('body', Math.max(10, scene.layout.primaryAction.fontSize - 6)));
  });

  it('HUD 动作与弹层共享按钮材质：hint=primary/disabled、reset=secondary，字体一律 button 角色，半径同一家族', () => {
    const scene = buildCanvasUiScene(baseInput(anchoredGame()));
    const hintFontSize = Math.max(14, scene.layout.primaryAction.fontSize - 2);
    expect(textOp(scene, 'action:hint').font).toBe(canvasFont('button', hintFontSize));
    expect(textOp(scene, 'action:hint').fill).toBe('#ffffff');
    expect(textOp(scene, 'action:reset').font).toBe(canvasFont('button'));
    const reset = roundOp(scene, 'action:reset');
    expect(reset.radius).toBe(CANVAS_BUTTON_RADIUS);
    expect(reset.fill).toBe('#fffdf7');
    expect(reset.stroke).toBe('#c6d5cb');
    const resetRegion = scene.regions.find((item) => item.id === 'action:reset')!;
    expect(resetRegion.layer).toBe('action');
    expect(resetRegion.intent).toEqual({ type: 'reset' });
    expect(resetRegion.enabled).toBe(true);

    const disabled = buildCanvasUiScene(baseInput());
    expect(textOp(disabled, 'action:hint').font).toBe(
      canvasFont('button', Math.max(14, disabled.layout.primaryAction.fontSize - 2)),
    );
    expect(roundOp(disabled, 'action:hint').fill).toBe('#d4d8d2');
    expect(textOp(disabled, 'action:hint').fill).toBe('#7c837d');
    expect(disabled.regions.find((item) => item.id === 'action:hint')?.enabled).toBe(false);
  });

  it('全操作按钮同半径家族（两视口）：HUD hint/reset 与弹层动作按钮（关闭/下一关/返回）半径一致', () => {
    for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
      const base = baseInput(anchoredGame(), viewport.width, viewport.height);
      const playing = baseInput(playingGame(), viewport.width, viewport.height);
      const won = baseInput(wonGame(), viewport.width, viewport.height);
      const scenes = [
        buildCanvasUiScene(base),
        buildCanvasUiScene({ ...playing, dialog: levelDialog(playing) }),
        buildCanvasUiScene({ ...won, dialog: audioDialog() }),
      ];
      const radii: number[] = [];
      for (const scene of scenes) {
        for (const id of ['action:hint', 'action:reset', 'dialog:close']) {
          const shape = scene.operations.find((item) => item.id === id && item.kind === 'roundRect');
          if (shape === undefined) continue;
          if (shape.kind !== 'roundRect') continue;
          radii.push(shape.radius);
          expect(shape.radius, `${viewport.width}:${id}`)
            .toBeLessThanOrEqual(Math.min(shape.rect.width, shape.rect.height) / 2);
        }
      }
      expect(radii.length, String(viewport.width)).toBeGreaterThanOrEqual(5);
      expect(new Set(radii).size, String(viewport.width)).toBe(1);
      expect(radii[0]).toBe(CANVAS_BUTTON_RADIUS);
    }
  });

  it('源码无散落裸字体：canvas-ui 不再含 sans-serif 字面量（字体族唯一入口在 canvas-paint）', () => {
    const source = readFileSync(path.resolve('miniprogram/game/canvas-ui.ts'), 'utf8');
    expect(source).not.toContain('sans-serif');
    expect(source).not.toMatch(/\d+(?:\.\d+)?px\s+sans-serif/);
  });
});

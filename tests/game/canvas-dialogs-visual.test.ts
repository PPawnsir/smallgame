import { describe, expect, it } from 'vitest';
// @ts-expect-error -- node:fs 仅在 Vitest 进程使用
import { readFileSync } from 'node:fs';
// @ts-expect-error -- node:path 仅在 Vitest 进程使用
import path from 'node:path';

import {
  CANVAS_FONT_FAMILY,
  CANVAS_FONT_ROLES,
  capsuleRadius,
  canvasFont,
  createTextMeasurer,
  estimateTextWidth,
  paintCanvasOperations,
  truncateTextToWidth,
  verticalGradient,
  wrapTextToWidth,
  type CanvasDrawableImageLike,
  type CanvasFontRole,
  type CanvasPaintOperation,
  type CanvasTextMeasurer,
} from '../../miniprogram/game/canvas-paint';
import {
  buildCanvasDialogScene,
  CANVAS_BUTTON_RADIUS,
  drawCanvasButton,
  paintCanvasOperations as reExportedPaint,
  type CanvasButtonVariant,
  type CanvasDialog,
  type SceneBuilder,
} from '../../miniprogram/game/canvas-dialogs';
import { CanvasInputController, type CanvasRect } from '../../miniprogram/game/canvas-input';
import {
  buildAudioSettingsViewModel,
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
  tickCountdown,
  type GameState,
} from '../../miniprogram/utils/game';
import { computeGameLayout } from '../../miniprogram/utils/mobile-layout';
import { createPetMeta, type PetMeta } from '../../miniprogram/utils/pets';
import { buildPetAtlasItems } from '../../miniprogram/utils/pet-atlas';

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

/** 失败态：倒计时一次性耗尽（time 失败原因），用于胜负页 danger 变体断言。 */
function lostGame(): GameState {
  return tickCountdown(playingGame(), 9999);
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

function levelDialog(width = 390, height = 844, game = playingGame()): CanvasDialog {
  return {
    type: 'levelSelect',
    viewModel: buildLevelSelectViewModel(
      { unlockedLevel: 3 }, { 1: 100 }, {}, 1, layoutFor(width, height, game), true,
    ),
  };
}

function resultDialog(width = 390, height = 844, game = wonGame()): CanvasDialog {
  return { type: 'result', viewModel: buildResultViewModel(game, CONFIG, layoutFor(width, height, game), true) };
}

function lostResultDialog(width = 390, height = 844): CanvasDialog {
  return resultDialog(width, height, lostGame());
}

function petDialog(options: {
  width?: number; height?: number; game?: GameState; mode?: 'atlas' | 'readonly' | 'camp';
  selectedPetId?: string; confirmingPetId?: string; meta?: PetMeta;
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
      }, CONFIG.level < 10) : null,
    },
  };
}

function audioDialog(): CanvasDialog {
  return { type: 'audio', viewModel: buildAudioSettingsViewModel(DEFAULT_AUDIO_SETTINGS, true) };
}

/** 富 API 上下文：渐变 / roundRect / 路径 / 阴影 / drawImage 全量可用。 */
class RichContext {
  readonly calls: Array<{ readonly name: string; readonly args: readonly unknown[] }> = [];
  readonly gradientStops: Array<{ readonly offset: number; readonly color: string }> = [];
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
    this.calls.push({ name, args });
  }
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
  save(): void { this.record('save', []); }
  restore(): void { this.record('restore', []); }
  createLinearGradient(x0: number, y0: number, x1: number, y1: number) {
    this.record('createLinearGradient', [x0, y0, x1, y1]);
    return {
      addColorStop: (offset: number, color: string): void => {
        this.gradientStops.push({ offset, color });
      },
    };
  }
  drawImage(image: unknown, dx: number, dy: number, dw: number, dh: number): void {
    this.record('drawImage', [image, dx, dy, dw, dh]);
  }
  names(): string[] { return this.calls.map((call) => call.name); }
}

/** 基础上下文：只有 rect/text 三件套，强制走降级路径。 */
class BasicContext {
  readonly calls: Array<{ readonly name: string; readonly args: readonly unknown[] }> = [];
  fillStyle: unknown = '';
  strokeStyle: unknown = '';
  lineWidth = 1;
  font = '';
  textAlign: unknown = 'left';
  textBaseline: unknown = 'middle';
  fillRect(...args: number[]): void { this.calls.push({ name: 'fillRect', args }); }
  strokeRect(...args: number[]): void { this.calls.push({ name: 'strokeRect', args }); }
  fillText(text: string, x: number, y: number): void { this.calls.push({ name: 'fillText', args: [text, x, y] }); }
  names(): string[] { return this.calls.map((call) => call.name); }
}

function bitmap(width: number, height: number): CanvasDrawableImageLike {
  return { width, height };
}

describe('canvas-paint 材质指令：富 API 与降级回放', () => {
  it('roundRect 富路径：半径夹取成胶囊、路径填充、阴影只在填充期间生效', () => {
    const context = new RichContext();
    paintCanvasOperations(context, [{
      kind: 'roundRect', id: 'panel',
      rect: { x: 10, y: 20, width: 100, height: 40 }, radius: 999,
      fill: '#24705a', shadow: { color: 'rgba(16,45,37,0.33)', blur: 60, offsetY: 18 },
    }]);
    expect(context.names()).toContain('roundRect');
    expect(context.calls.find((call) => call.name === 'roundRect')?.args[4]).toBe(20);
    expect(context.names()).toContain('beginPath');
    expect(context.names()).toContain('fill');
    expect(context.names()).not.toContain('fillRect');
    const fill = context.calls.find((call) => call.name === 'fill')!;
    expect(fill.args).toEqual(['rgba(16,45,37,0.33)', 60]);
    expect(context.shadowColor).toBe('rgba(0,0,0,0)');
    expect(context.shadowBlur).toBe(0);
  });

  it('roundRect 降级：基础上下文回退 fillRect/strokeRect，不抛错', () => {
    const context = new BasicContext();
    paintCanvasOperations(context, [{
      kind: 'roundRect', id: 'panel',
      rect: { x: 10, y: 20, width: 100, height: 40 }, radius: 16,
      fill: '#24705a', stroke: '#c6d5cb', lineWidth: 1.5,
    }]);
    expect(context.names()).toEqual(['fillRect', 'strokeRect']);
    expect(context.fillStyle).toBe('#24705a');
    expect(context.calls[0]!.args).toEqual([10, 20, 100, 40]);
  });

  it('线性渐变：富上下文创建渐变并写入两档 stop；缺 createLinearGradient 时回退实色', () => {
    const rich = new RichContext();
    const gradient = verticalGradient(
      { x: 10, y: 20, width: 100, height: 40 }, '#fffdf7', '#f7f4ea', '#fffdf7',
    );
    paintCanvasOperations(rich, [{
      kind: 'roundRect', rect: { x: 10, y: 20, width: 100, height: 40 }, radius: 16, fill: gradient,
    }]);
    expect(rich.calls.find((call) => call.name === 'createLinearGradient')?.args)
      .toEqual([10, 20, 10, 60]);
    expect(rich.gradientStops).toEqual([
      { offset: 0, color: '#fffdf7' }, { offset: 1, color: '#f7f4ea' },
    ]);
    expect(rich.fillStyle).toBeDefined();

    const basic = new BasicContext();
    paintCanvasOperations(basic, [{
      kind: 'roundRect', rect: { x: 10, y: 20, width: 100, height: 40 }, radius: 16, fill: gradient,
    }]);
    expect(basic.fillStyle).toBe('#fffdf7');
    paintCanvasOperations(basic, [{
      kind: 'roundRect', rect: { x: 0, y: 0, width: 10, height: 10 }, radius: 4,
      fill: { type: 'linear', x0: 0, y0: 0, x1: 0, y1: 10, stops: [{ offset: 0, color: '#111111' }, { offset: 1, color: '#222222' }] },
    }]);
    expect(basic.fillStyle).toBe('#222222');
  });

  it('路径指令：多边形走 beginPath/lineTo/fill；基础上下文回退外接矩形', () => {
    const points = [
      { x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 20 }, { x: 0, y: 20 },
    ];
    const rich = new RichContext();
    paintCanvasOperations(rich, [{ kind: 'path', points, closed: true, fill: '#dcefe4' }]);
    expect(rich.names()).toContain('beginPath');
    expect(rich.calls.filter((call) => call.name === 'lineTo')).toHaveLength(3);
    expect(rich.names()).toContain('closePath');
    expect(rich.names()).toContain('fill');

    const basic = new BasicContext();
    paintCanvasOperations(basic, [{ kind: 'path', points, closed: true, fill: '#dcefe4' }]);
    expect(basic.names()).toEqual(['fillRect']);
    expect(basic.calls[0]!.args).toEqual([0, 0, 40, 20]);
  });

  it('图片指令：resolveImage 提供位图时 contain 居中适配 drawImage', () => {
    const context = new RichContext();
    paintCanvasOperations(context, [{
      kind: 'image', id: 'pet', image: '/assets/pets/dou-hao-wei.png',
      rect: { x: 0, y: 0, width: 100, height: 50 }, fit: 'contain',
    }], { resolveImage: () => bitmap(100, 100) });
    const draw = context.calls.find((call) => call.name === 'drawImage')!;
    expect(draw.args).toEqual([bitmap(100, 100), 25, 0, 50, 50]);
  });

  it('图片指令：fit=fill 直接拉伸到目标矩形', () => {
    const context = new RichContext();
    paintCanvasOperations(context, [{
      kind: 'image', image: 'pet.png', rect: { x: 5, y: 6, width: 100, height: 50 }, fit: 'fill',
    }], { resolveImage: () => bitmap(20, 100) });
    expect(context.calls.find((call) => call.name === 'drawImage')?.args.slice(1)).toEqual([5, 6, 100, 50]);
  });

  it('图片缺失回退：未提供 resolveImage / 返回 null / 零尺寸 / 宿主缺 drawImage 都走占位块', () => {
    const op: CanvasPaintOperation = {
      kind: 'image', id: 'pet', image: '/assets/pets/pu-tong.png',
      rect: { x: 0, y: 0, width: 48, height: 48 }, fit: 'contain',
      radius: 10, fallbackFill: '#dcefe4',
    };
    const noResolver = new RichContext();
    paintCanvasOperations(noResolver, [op]);
    expect(noResolver.names()).not.toContain('drawImage');
    expect(noResolver.fillStyle).toBe('#dcefe4');
    expect(noResolver.names()).toContain('fill');

    const nullImage = new RichContext();
    paintCanvasOperations(nullImage, [op], { resolveImage: () => null });
    expect(nullImage.names()).not.toContain('drawImage');
    expect(nullImage.fillStyle).toBe('#dcefe4');

    const zeroSize = new RichContext();
    paintCanvasOperations(zeroSize, [op], { resolveImage: () => bitmap(0, 100) });
    expect(zeroSize.names()).not.toContain('drawImage');
    expect(zeroSize.fillStyle).toBe('#dcefe4');

    const basicHost = new BasicContext();
    paintCanvasOperations(basicHost, [op], { resolveImage: () => bitmap(100, 100) });
    expect(basicHost.names()).toEqual(['fillRect']);
    expect(basicHost.fillStyle).toBe('#dcefe4');
  });

  it('capsuleRadius / verticalGradient 纯函数与 canvas-dialogs 兼容 re-export 同源', () => {
    expect(capsuleRadius({ x: 0, y: 0, width: 68, height: 44 })).toBe(22);
    expect(verticalGradient({ x: 1, y: 2, width: 3, height: 4 }, '#a', '#b')).toEqual({
      type: 'linear', x0: 1, y0: 2, x1: 1, y1: 6,
      stops: [{ offset: 0, color: '#a' }, { offset: 1, color: '#b' }],
    });
    expect(reExportedPaint).toBe(paintCanvasOperations);
  });

  it('estimateTextWidth：全角记 1em、半角记 0.62em 的安全估宽，字号取自角色字体串', () => {
    const font = canvasFont('body', 10);
    expect(estimateTextWidth('', font)).toBe(0);
    expect(estimateTextWidth('记忆', font)).toBeCloseTo(20, 5);
    expect(estimateTextWidth('ab', font)).toBeCloseTo(12.4, 5);
    expect(estimateTextWidth('记忆ab', font)).toBeCloseTo(32.4, 5);
    // 非法字体串回退 body 角色缺省 13px，不抛错。
    expect(estimateTextWidth('记', 'not-a-font')).toBe(13);
  });

  it('truncateTextToWidth：截断补省略号，连省略号都放不下时返回空串', () => {
    const font = canvasFont('body', 10);
    expect(truncateTextToWidth('记忆碎片', font, 100)).toBe('记忆碎片');
    expect(truncateTextToWidth('记忆碎片', font, 25)).toBe('记…');
    expect(truncateTextToWidth('记忆碎片', font, 10)).toBe('…');
    expect(truncateTextToWidth('记忆碎片', font, 9)).toBe('');
    expect(truncateTextToWidth('', font, 25)).toBe('');
  });

  it('wrapTextToWidth：CJK 逐字贪心换行、拉丁按词换行、行首空格丢弃、超宽词截断', () => {
    const font = canvasFont('body', 10);
    expect(wrapTextToWidth('罗盘鼻总朝着', font, 30)).toEqual(['罗盘鼻', '总朝着']);
    expect(wrapTextToWidth('abc def', font, 26)).toEqual(['abc', 'def']);
    expect(wrapTextToWidth('ab cd', font, 100)).toEqual(['ab cd']);
    // 单词自身超宽：截断到行宽内。
    expect(wrapTextToWidth('abcdef', font, 25)).toEqual(['ab…']);
    expect(wrapTextToWidth('', font, 30)).toEqual([]);
    expect(wrapTextToWidth('a\nb', font, 30)).toEqual(['a', 'b']);
  });

  it('createTextMeasurer：宿主真实 measureText 优先（先写字体再测），异常/缺方法回退安全估宽', () => {
    const measuring = new (class extends RichContext {
      measureText(text: string): { width: number } {
        return { width: Array.from(text).length * 12 };
      }
    })();
    const hostMeasure = createTextMeasurer(measuring);
    const font = canvasFont('label', 15);
    expect(hostMeasure('abcd', font)).toBe(48);
    expect(measuring.font).toBe(font);

    const throwing = new (class extends RichContext {
      measureText(): { width: number } { throw new Error('boom'); }
    })();
    expect(createTextMeasurer(throwing)('记忆', font)).toBeCloseTo(30, 5);

    const nanHost = new (class extends RichContext {
      measureText(): { width: number } { return { width: Number.NaN }; }
    })();
    expect(createTextMeasurer(nanHost)('记忆', font)).toBeCloseTo(30, 5);

    expect(createTextMeasurer(new BasicContext())('记忆', font)).toBeCloseTo(30, 5);
    expect(createTextMeasurer()('记忆', font)).toBeCloseTo(30, 5);
  });

  it('text 回放 maxWidth 兜底：宿主有 measureText 时超宽截断加省略号，瘦宿主保留原样收缩', () => {
    const rich = new (class extends RichContext {
      measureText(text: string): { width: number } {
        return { width: Array.from(text).length * 12 };
      }
    })();
    paintCanvasOperations(rich, [{
      kind: 'text', id: 't', text: '一二三四五六七八', x: 5, y: 6,
      font: canvasFont('body', 12), fill: '#17302b', maxWidth: 50,
    }]);
    const draw = rich.calls.find((call) => call.name === 'fillText')!;
    expect(draw.args[0]).toBe('一二三…');

    const thin = new BasicContext();
    paintCanvasOperations(thin, [{
      kind: 'text', id: 't', text: '一二三四五六七八', x: 5, y: 6,
      font: canvasFont('body', 12), fill: '#17302b', maxWidth: 50,
    }]);
    // 瘦宿主缺 measureText：不猜宽，保留原文交由 fillText 的 maxWidth 收缩。
    expect(thin.calls.find((call) => call.name === 'fillText')?.args[0]).toBe('一二三四五六七八');

    const fits = new (class extends RichContext {
      measureText(): { width: number } { return { width: 10 }; }
    })();
    paintCanvasOperations(fits, [{
      kind: 'text', id: 't', text: '文案不超宽', x: 0, y: 0,
      font: canvasFont('body', 12), fill: '#17302b', maxWidth: 50,
    }]);
    expect(fits.calls.find((call) => call.name === 'fillText')?.args[0]).toBe('文案不超宽');
  });
});

function opAt(scene: ReturnType<typeof buildCanvasDialogScene>, id: string) {
  const operation = scene.operations.find((item) => item.id === id);
  if (operation === undefined) throw new Error(`Missing operation ${id}`);
  return operation;
}

function textOf(scene: ReturnType<typeof buildCanvasDialogScene>, id: string) {
  const operation = scene.operations.find((item) => item.id === id && item.kind === 'text');
  if (operation === undefined) throw new Error(`Missing text ${id}`);
  if (operation.kind !== 'text') throw new Error(`${id} is not a text`);
  return operation;
}

function opIndex(scene: ReturnType<typeof buildCanvasDialogScene>, id: string): number {
  const index = scene.operations.findIndex((item) => item.id === id);
  if (index < 0) throw new Error(`Missing operation ${id}`);
  return index;
}

function roundRectOp(scene: ReturnType<typeof buildCanvasDialogScene>, id: string) {
  const operation = opAt(scene, id);
  if (operation.kind !== 'roundRect') throw new Error(`${id} is not a roundRect`);
  return operation;
}

describe('四类弹层高保真重绘（styles.css 令牌与绘制顺序）', () => {
  it('面板：14~16px 圆角、paper 纵向渐变、line 描边、柔和阴影；遮罩是全视口 rect', () => {
    const layout = layoutFor(390, 844, playingGame());
    const scene = buildCanvasDialogScene(levelDialog(), layout);
    const mask = scene.operations[0]!;
    expect(mask.kind).toBe('rect');
    expect(mask.kind === 'rect' ? mask.fill : '').toBe('rgba(16,45,37,0.4)');
    expect(mask.kind === 'rect' ? mask.rect : null).toEqual({ x: 0, y: 0, width: 390, height: 844 });

    const panel = roundRectOp(scene, 'dialog:panel');
    expect(panel.radius).toBeGreaterThanOrEqual(14);
    expect(panel.radius).toBeLessThanOrEqual(16);
    expect(panel.stroke).toBe('#c6d5cb');
    expect(panel.shadow?.blur).toBeGreaterThan(0);
    expect(panel.shadow?.offsetY).toBeGreaterThan(0);
    expect(panel.fill).toMatchObject({
      type: 'linear',
      stops: [{ offset: 0, color: '#fffdf7' }, { offset: 1, color: '#f7f4ea' }],
    });
    expect(opIndex(scene, 'dialog:mask')).toBeLessThan(opIndex(scene, 'dialog:panel'));
  });

  it('选关列表：surface 圆角卡、当前关金描边暖底、锁定灰底；meta 文案保留', () => {
    const layout = layoutFor(390, 844, playingGame());
    const scene = buildCanvasDialogScene(levelDialog(), layout);
    const active = scene.regions.find((item) => item.id.startsWith('level:') && item.enabled !== false && item.id !== 'level:progress');
    const activeLevel = roundRectOp(scene, active!.id);
    expect(activeLevel.radius).toBe(10);
    expect(activeLevel.fill).toBe('#fff6dc');
    expect(activeLevel.stroke).toBe('#e2b452');
    expect(roundRectOp(scene, 'level:10').fill).toBe('#eceeea');
    const texts = scene.operations.filter((item) => item.kind === 'text')
      .map((item) => (item.kind === 'text' ? item.text : ''));
    expect(texts).toContain('选择浮岛');
    expect(texts).toContain('🔒 未解锁');
  });

  it('胜负层：统计格圆角先于其文案绘制，遮罩命中不关闭', () => {
    const layout = layoutFor(390, 844, wonGame());
    const scene = buildCanvasDialogScene(resultDialog(), layout);
    expect(opIndex(scene, 'result:stat-cell:0')).toBeLessThan(opIndex(scene, 'result:stat:0'));
    expect(roundRectOp(scene, 'result:stat-cell:0').radius).toBe(8);
    expect(roundRectOp(scene, 'result:stat-cell:0').fill).toBe('#f0f4ee');
    const stars = opAt(scene, 'result:stars');
    expect(stars.kind === 'text' ? stars.fill : '').toBe('#e2b452');
    const mask = scene.regions.find((item) => item.id === 'dialog:mask')!;
    expect(mask.enabled).toBe(false);
    // 主按钮（下一关）为绿色渐变圆角按钮（同家族半径）+ 白字 + 柔和阴影。
    const next = roundRectOp(scene, 'result:next');
    expect(next.radius).toBe(CANVAS_BUTTON_RADIUS);
    expect(next.fill).toMatchObject({
      type: 'linear', stops: [{ offset: 0, color: '#2c7a60' }, { offset: 1, color: '#24705a' }],
    });
    expect(next.shadow?.blur).toBeGreaterThan(0);
  });

  it('宠物列表：图片指令用 PetAtlasItem.image，绘制顺序为行底→形象→文案', () => {
    const layout = layoutFor(390, 844, playingGame());
    const collection = buildPetCollectionViewModel(petMeta(), 7);
    const items = buildPetAtlasItems(collection);
    const scene = buildCanvasDialogScene(petDialog(), layout);
    for (const item of items) {
      const id = `pet:${item.petId}`;
      const image = opAt(scene, `${id}:image`);
      if (image.kind !== 'image') throw new Error(`${id}:image is not an image op`);
      expect(image.image).toBe(item.image);
      expect(image.fit).toBe('contain');
      expect(image.fallbackFill).toBe('#dcefe4');
      expect(opIndex(scene, id)).toBeLessThan(opIndex(scene, `${id}:image`));
      expect(opIndex(scene, `${id}:image`)).toBeLessThan(opIndex(scene, `${id}:terms`));
      expect(roundRectOp(scene, id).radius).toBe(12);
    }
    expect(items).toHaveLength(3);
  });

  it('宠物详情：详情卡圆角 + 右上形象图 + 既有文案与操作 id', () => {
    const layout = layoutFor(390, 844, playingGame());
    const scene = buildCanvasDialogScene(petDialog({ selectedPetId: 'dou-hao-wei' }), layout);
    expect(roundRectOp(scene, 'pet:detail').radius).toBe(12);
    const image = opAt(scene, 'pet:detail:image');
    const items = buildPetAtlasItems(buildPetCollectionViewModel(petMeta(), 7));
    expect(image.kind === 'image' ? image.image : '').toBe(
      items.find((item) => item.petId === 'dou-hao-wei')!.image,
    );
    const texts = scene.operations.filter((item) => item.kind === 'text')
      .map((item) => (item.kind === 'text' ? item.text : ''));
    expect(texts.some((value) => value.includes('罗盘鼻'))).toBe(true);
    expect(scene.regions.find((item) => item.id === 'pet:dou-hao-wei:redeem')?.intent)
      .toEqual({ type: 'prepareRedeem', petId: 'dou-hao-wei' });
  });

  it('营地：奖励条暖底胶囊、继续按钮为绿色主按钮', () => {
    const layout = layoutFor(390, 844, wonGame());
    const scene = buildCanvasDialogScene(petDialog({ mode: 'camp', game: wonGame() }), layout);
    expect(roundRectOp(scene, 'pet:reward-chip').fill).toBe('#fff2c9');
    const next = roundRectOp(scene, 'pet:next');
    expect(next.fill).toMatchObject({
      type: 'linear', stops: [{ offset: 0, color: '#2c7a60' }, { offset: 1, color: '#24705a' }],
    });
    expect(scene.regions.find((item) => item.id === 'pet:next')?.intent).toEqual({ type: 'next' });
  });

  it('音频：胶囊轨道 + gold 填充 + 圆旋钮，顺序为轨道→填充→旋钮→百分比', () => {
    const layout = layoutFor(390, 844, playingGame());
    const scene = buildCanvasDialogScene(audioDialog(), layout);
    const order = ['audio:music:track', 'audio:music:fill', 'audio:music:knob', 'audio:music:value']
      .map((id) => opIndex(scene, id));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    const slider = scene.regions.find((item) => item.id === 'audio:music:volume')!;
    expect(slider.slider).toEqual({ channel: 'music', step: 0.05 });
    const track = roundRectOp(scene, 'audio:music:track');
    const fill = roundRectOp(scene, 'audio:music:fill');
    expect(fill.fill).toBe('#e2b452');
    expect(fill.rect.width).toBeCloseTo(slider.rect.width * 0.45, 5);
    expect(track.radius).toBe(slider.rect.height / 2);
    const knob = roundRectOp(scene, 'audio:music:knob');
    expect(knob.radius).toBe(knob.rect.width / 2);
    expect(knob.rect.x).toBeGreaterThanOrEqual(slider.rect.x);
    expect(knob.rect.x + knob.rect.width).toBeLessThanOrEqual(slider.rect.x + slider.rect.width + 0.01);
  });

  it('基础上下文全量回放四类弹层：只发 fillRect/strokeRect/fillText 且文案齐全', () => {
    const layout = layoutFor(390, 844, wonGame());
    const dialogs: CanvasDialog[] = [
      levelDialog(), resultDialog(),
      petDialog(), petDialog({ mode: 'camp', game: wonGame() }),
      petDialog({ selectedPetId: 'dou-hao-wei' }),
      audioDialog(),
    ];
    const allowed = new Set(['fillRect', 'strokeRect', 'fillText']);
    for (const dialog of dialogs) {
      const scene = buildCanvasDialogScene(dialog, layout);
      const context = new BasicContext();
      expect(() => paintCanvasOperations(context, scene.operations)).not.toThrow();
      expect(context.names().every((name) => allowed.has(name))).toBe(true);
    }
    const petScene = buildCanvasDialogScene(petDialog(), layout);
    const petContext = new BasicContext();
    paintCanvasOperations(petContext, petScene.operations);
    const texts = petContext.calls.filter((call) => call.name === 'fillText')
      .map((call) => String(call.args[0]));
    expect(texts.some((value) => value.includes('记忆碎片'))).toBe(true);
  });
});

describe('有限几何与交互回归（320×568 / 390×844）', () => {
  const viewports: ReadonlyArray<{ readonly width: number; readonly height: number }> = [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
  ];

  function geometryOf(operation: CanvasPaintOperation): number[] {
    if (operation.kind === 'rect' || operation.kind === 'roundRect' || operation.kind === 'image') {
      return [operation.rect.x, operation.rect.y, operation.rect.width, operation.rect.height];
    }
    if (operation.kind === 'path') return operation.points.flatMap((point) => [point.x, point.y]);
    return [operation.x, operation.y];
  }

  it('两个视口下四类弹层的全部绘制几何与 stop 偏移都是有限数', () => {
    for (const viewport of viewports) {
      const game = playingGame();
      const won = wonGame();
      const dialogs: CanvasDialog[] = [
        levelDialog(viewport.width, viewport.height, game),
        resultDialog(viewport.width, viewport.height, won),
        petDialog({ width: viewport.width, height: viewport.height, game }),
        petDialog({ width: viewport.width, height: viewport.height, game: won, mode: 'camp' }),
        petDialog({ width: viewport.width, height: viewport.height, game, selectedPetId: 'dou-hao-wei' }),
        audioDialog(),
      ];
      for (const dialog of dialogs) {
        const scene = buildCanvasDialogScene(dialog, layoutFor(viewport.width, viewport.height, game));
        for (const operation of scene.operations) {
          const values = geometryOf(operation);
          expect(values.every(Number.isFinite), `${viewport.width}·${dialog.type}:${operation.id ?? 'paint'}`).toBe(true);
          if (operation.kind === 'roundRect' || operation.kind === 'path') {
            for (const stop of typeof operation.fill === 'object' && operation.fill !== null
              ? operation.fill.stops : []) {
              expect(Number.isFinite(stop.offset)).toBe(true);
            }
          }
        }
      }
    }
  });

  it('两个视口下主要热区仍 ≥44 且关键交互意图原样保留', () => {
    const decorative = new Set(['dialog:mask', 'dialog:panel', 'pet:detail']);
    for (const viewport of viewports) {
      const game = playingGame();
      const layout = layoutFor(viewport.width, viewport.height, game);
      const levelScene = buildCanvasDialogScene(levelDialog(viewport.width, viewport.height, game), layout);
      for (const region of levelScene.regions) {
        if (decorative.has(region.id)) continue;
        expect(region.rect.width, `${viewport.width}:${region.id}`).toBeGreaterThanOrEqual(44);
        expect(region.rect.height, `${viewport.width}:${region.id}`).toBeGreaterThanOrEqual(44);
      }
      expect(levelScene.regions.find((item) => item.id === 'level:2')?.intent)
        .toEqual({ type: 'chooseLevel', level: 2 });
      expect(levelScene.regions.find((item) => item.id === 'level:10')?.enabled).toBe(false);
      expect(levelScene.regions.find((item) => item.id === 'dialog:close')?.intent)
        .toEqual({ type: 'closeDialog' });

      const resultScene = buildCanvasDialogScene(
        resultDialog(viewport.width, viewport.height, wonGame()), layout,
      );
      for (const id of ['result:next', 'result:reset', 'result:camp', 'result:levels']) {
        const region = resultScene.regions.find((item) => item.id === id);
        expect(region?.rect.width, `${viewport.width}:${id}`).toBeGreaterThanOrEqual(44);
      }
      expect(resultScene.regions.find((item) => item.id === 'result:next')?.intent).toEqual({ type: 'next' });
      expect(resultScene.regions.find((item) => item.id === 'result:reset')?.intent).toEqual({ type: 'reset' });

      const audioScene = buildCanvasDialogScene(audioDialog(), layout);
      expect(audioScene.regions.find((item) => item.id === 'audio:music:enabled')?.intent)
        .toEqual({ type: 'audioChange', channel: 'music', field: 'enabled', value: false });
      const slider = audioScene.regions.find((item) => item.id === 'audio:sfx:volume')!;
      expect(slider.rect.height).toBeGreaterThanOrEqual(44);
      expect(slider.slider).toEqual({ channel: 'sfx', step: 0.05 });
    }
  });

  it('hit-region 命中链路不回归：选关卡与滑杆拖动仍产生原有意图', () => {
    const game = playingGame();
    const layout = layoutFor(390, 844, game);
    const levelScene = buildCanvasDialogScene(levelDialog(), layout);
    const controller = new CanvasInputController();
    controller.setRegions(levelScene.regions);
    const levelRegion = levelScene.regions.find((item) => item.id === 'level:2')!;
    const point = {
      x: levelRegion.rect.x + levelRegion.rect.width / 2,
      y: levelRegion.rect.y + levelRegion.rect.height / 2,
    };
    controller.start(point);
    expect(controller.end(point)?.intent).toEqual({ type: 'chooseLevel', level: 2 });

    const audioScene = buildCanvasDialogScene(audioDialog(), layout);
    controller.setRegions(audioScene.regions);
    const slider = audioScene.regions.find((item) => item.id === 'audio:music:volume')!;
    const drag = {
      x: slider.rect.x + slider.rect.width * 0.6,
      y: slider.rect.y + slider.rect.height / 2,
    };
    controller.start(drag);
    expect(controller.end(drag)?.intent).toEqual({
      type: 'audioChange', channel: 'music', field: 'volume', value: 0.6,
    });
  });

  it('弹层遮罩优先级：弹层区域在 HUD 区域之后注册，mask 覆盖完整视口', () => {
    const game = playingGame();
    const layout = layoutFor(320, 568, game);
    const scene = buildCanvasDialogScene(levelDialog(320, 568, game), layout);
    const mask = scene.regions.find((item) => item.id === 'dialog:mask')!;
    expect(mask.layer).toBe('dialog');
    expect(mask.rect).toEqual({ x: 0, y: 0, width: 320, height: 568 });
    for (const region of scene.regions) {
      expect(region.layer).toBe('dialog');
    }
  });
});

describe('字体角色规格（微信可用系统字体栈，无网络字体）', () => {
  it('canvasFont：六角色三级字重（正文 400 / 标签 600 / 标题与关键数字 700），字号可按布局覆盖', () => {
    expect(CANVAS_FONT_ROLES.display).toEqual({ weight: 700, size: 20 });
    expect(CANVAS_FONT_ROLES.title).toEqual({ weight: 700, size: 16 });
    expect(CANVAS_FONT_ROLES.body).toEqual({ weight: 400, size: 13 });
    expect(CANVAS_FONT_ROLES.label).toEqual({ weight: 600, size: 12 });
    expect(CANVAS_FONT_ROLES.numeric).toEqual({ weight: 700, size: 13 });
    expect(CANVAS_FONT_ROLES.button).toEqual({ weight: 600, size: 14 });
    expect(CANVAS_FONT_FAMILY)
      .toBe("-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif");
    for (const role of Object.keys(CANVAS_FONT_ROLES) as CanvasFontRole[]) {
      const spec = CANVAS_FONT_ROLES[role];
      expect(canvasFont(role)).toBe(`${spec.weight} ${spec.size}px ${CANVAS_FONT_FAMILY}`);
      expect([400, 600, 700]).toContain(spec.weight);
    }
    expect(canvasFont('body', 15)).toBe(`400 15px ${CANVAS_FONT_FAMILY}`);
    expect(canvasFont('label', 9)).toBe(`600 9px ${CANVAS_FONT_FAMILY}`);
    expect(canvasFont('numeric', 18)).toBe(`700 18px ${CANVAS_FONT_FAMILY}`);
  });

  it('源码无散落裸字体：canvas-ui / canvas-dialogs 不再含 sans-serif 字面量；canvas-paint 无 @font-face / 网络字体', () => {
    for (const file of ['canvas-dialogs.ts', 'canvas-ui.ts']) {
      const source = readFileSync(path.resolve('miniprogram/game', file), 'utf8');
      expect(source, file).not.toContain('sans-serif');
      expect(source, file).not.toMatch(/\d+(?:\.\d+)?px\s+sans-serif/);
    }
    const paintSource = readFileSync(path.resolve('miniprogram/game/canvas-paint.ts'), 'utf8');
    expect(paintSource).not.toContain('@font-face');
    expect(paintSource).not.toMatch(/https?:\/\/\S*(?:woff|ttf|otf|fonts)/i);
  });

  it('四类弹层全部 text 指令都走角色字体串（两个视口 × 胜负 / 营地 / 详情 / 音频 / 选关）', () => {
    const rolePattern = /^(400|600|700) (\d+(?:\.\d+)?)px (.+)$/;
    for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
      const game = playingGame();
      const won = wonGame();
      const dialogs: CanvasDialog[] = [
        levelDialog(viewport.width, viewport.height, game),
        resultDialog(viewport.width, viewport.height, won),
        lostResultDialog(viewport.width, viewport.height),
        petDialog({ width: viewport.width, height: viewport.height, game }),
        petDialog({ width: viewport.width, height: viewport.height, game: won, mode: 'camp' }),
        petDialog({ width: viewport.width, height: viewport.height, game, selectedPetId: 'dou-hao-wei' }),
        audioDialog(),
      ];
      for (const dialog of dialogs) {
        const scene = buildCanvasDialogScene(dialog, layoutFor(viewport.width, viewport.height, game));
        const texts = scene.operations.filter((item) => item.kind === 'text');
        expect(texts.length, `${viewport.width}:${dialog.type}`).toBeGreaterThan(0);
        for (const operation of texts) {
          if (operation.kind !== 'text') continue;
          const match = rolePattern.exec(operation.font);
          expect(match, `${viewport.width}:${dialog.type}:${operation.id ?? 'text'}:${operation.font}`)
            .not.toBeNull();
          expect(['400', '600', '700'], `${viewport.width}:${operation.id}`).toContain(match![1]);
          expect(Number(match![2]), `${viewport.width}:${operation.id}`).toBeGreaterThan(0);
          expect(match![3], `${viewport.width}:${operation.id}`).toBe(CANVAS_FONT_FAMILY);
        }
      }
    }
  });

  it('胜负层关键文案锁角色：display 标题 / numeric 星级与统计值 / body 副标题', () => {
    const layout = layoutFor(390, 844, wonGame());
    const scene = buildCanvasDialogScene(resultDialog(), layout);
    const overlay = layout.overlays.result;
    expect(textOf(scene, 'result:title').font)
      .toBe(canvasFont('display', overlay.titleFontSize));
    expect(textOf(scene, 'result:subtitle').font).toBe(canvasFont('body', 13));
    expect(textOf(scene, 'result:stars').font).toBe(canvasFont('numeric', 18));
    expect(textOf(scene, 'result:stat:0').font).toBe(canvasFont('body', overlay.statRowFontSize));
    expect(textOf(scene, 'result:value:0').font).toBe(canvasFont('numeric', overlay.statRowFontSize));
  });
});

describe('按钮五变体材质口径（胜负 / 营地 / 关闭 / 携带 / 返回营地 / HUD 动作共用）', () => {
  function freshBuilder(): SceneBuilder {
    return { regions: [], operations: [] };
  }

  function buttonRoundRect(builder: SceneBuilder, id: string) {
    const operation = builder.operations.find((item) => item.id === id && item.kind === 'roundRect');
    if (operation === undefined) throw new Error(`Missing roundRect ${id}`);
    if (operation.kind !== 'roundRect') throw new Error(`${id} is not a roundRect`);
    return operation;
  }

  function buttonText(builder: SceneBuilder, id: string) {
    const operation = builder.operations.find((item) => item.id === id && item.kind === 'text');
    if (operation === undefined) throw new Error(`Missing text ${id}`);
    if (operation.kind !== 'text') throw new Error(`${id} is not a text`);
    return operation;
  }

  const variants: ReadonlyArray<{ readonly variant: CanvasButtonVariant; readonly label: string }> = [
    { variant: 'primary', label: '下一关' },
    { variant: 'secondary', label: '去营地' },
    { variant: 'icon', label: '×' },
    { variant: 'danger', label: '重试' },
    { variant: 'disabled', label: '通关后开放' },
  ];

  it('drawCanvasButton 五变体材质与字色：统一圆角矩形半径家族，字重一律 button 角色，disabled 热区不可用，layer 可覆盖', () => {
    const rect = { x: 0, y: 0, width: 96, height: 44 };
    for (const { variant, label } of variants) {
      const builder = freshBuilder();
      drawCanvasButton(builder, `v:${variant}`, rect, label, { type: 'reset' }, variant, 'action');
      const shape = buttonRoundRect(builder, `v:${variant}`);
      const text = buttonText(builder, `v:${variant}`);
      expect(text.font, variant).toBe(canvasFont('button'));
      const region = builder.regions.find((item) => item.id === `v:${variant}`)!;
      expect(region.layer, variant).toBe('action');
      expect(region.enabled, variant).toBe(variant !== 'disabled');
      expect(region.intent, variant).toEqual({ type: 'reset' });
      // 同一圆角矩形半径家族：五变体不再用胶囊 vs 长方形分叉。
      expect(shape.radius, variant).toBe(CANVAS_BUTTON_RADIUS);
      expect(shape.radius, variant).toBeLessThanOrEqual(Math.min(rect.width, rect.height) / 2);
      if (variant === 'primary') {
        expect(shape.fill).toMatchObject({
          type: 'linear', stops: [{ offset: 0, color: '#2c7a60' }, { offset: 1, color: '#24705a' }],
        });
        expect(shape.stroke).toBe('#24705a');
        expect(shape.shadow?.blur).toBeGreaterThan(0);
        expect(text.fill).toBe('#ffffff');
      } else if (variant === 'secondary') {
        expect(shape.radius).toBe(CANVAS_BUTTON_RADIUS);
        expect(shape.fill).toBe('#fffdf7');
        expect(shape.stroke).toBe('#c6d5cb');
        expect(shape.shadow).toBeUndefined();
        expect(text.fill).toBe('#17302b');
      } else if (variant === 'icon') {
        expect(shape.radius).toBe(CANVAS_BUTTON_RADIUS);
        expect(shape.fill).toBe('#fffdf7');
        expect(shape.stroke).toBe('#c6d5cb');
        expect(text.fill).toBe('#17302b');
      } else if (variant === 'danger') {
        expect(shape.radius).toBe(CANVAS_BUTTON_RADIUS);
        expect(shape.fill).toBe('#fffdf7');
        expect(shape.stroke).toBe('#b5583f');
        expect(text.fill).toBe('#b5583f');
      } else {
        expect(shape.radius).toBe(CANVAS_BUTTON_RADIUS);
        expect(shape.fill).toBe('#d4d8d2');
        expect(shape.stroke).toBeUndefined();
        expect(text.fill).toBe('#7c837d');
      }
    }
    // 全家族同值断言：五变体材质半径完全一致。
    const radii = variants.map(({ variant, label }) => {
      const builder = freshBuilder();
      drawCanvasButton(builder, `v:${variant}`, rect, label, { type: 'reset' }, variant, 'action');
      return buttonRoundRect(builder, `v:${variant}`).radius;
    });
    expect(new Set(radii).size).toBe(1);
    expect(radii[0]).toBe(CANVAS_BUTTON_RADIUS);
  });

  it('按钮文案按钮宽截断：超宽标签截断加省略号且不溢出（宽桩可控测量）', () => {
    const rect = { x: 0, y: 0, width: 96, height: 44 };
    const wideStub: CanvasTextMeasurer = (text) => Array.from(text).length * 40;
    const builder = freshBuilder();
    drawCanvasButton(builder, 'v:long', rect, '很长很长的按钮文案', { type: 'reset' }, 'secondary', 'dialog', wideStub);
    const shape = buttonRoundRect(builder, 'v:long');
    const text = buttonText(builder, 'v:long');
    expect(text.text.endsWith('…')).toBe(true);
    expect(wideStub(text.text, text.font)).toBeLessThanOrEqual(rect.width - 12);
    // 不传测量器时走瘦宿主安全估宽：短标签原样保留。
    const plain = freshBuilder();
    drawCanvasButton(plain, 'v:short', rect, '去营地', { type: 'reset' }, 'secondary');
    expect(buttonText(plain, 'v:short').text).toBe('去营地');
    expect(shape.radius).toBe(CANVAS_BUTTON_RADIUS);
  });

  it('胜负页（胜）：下一关=primary 渐变圆角白字，重玩 / 去营地 / 选关=secondary 纸面描边（同半径家族）', () => {
    const layout = layoutFor(390, 844, wonGame());
    const scene = buildCanvasDialogScene(resultDialog(), layout);
    const next = roundRectOp(scene, 'result:next');
    expect(next.radius).toBe(CANVAS_BUTTON_RADIUS);
    expect(next.fill).toMatchObject({
      type: 'linear', stops: [{ offset: 0, color: '#2c7a60' }, { offset: 1, color: '#24705a' }],
    });
    expect(textOf(scene, 'result:next').fill).toBe('#ffffff');
    expect(textOf(scene, 'result:next').font).toBe(canvasFont('button'));
    for (const id of ['result:reset', 'result:camp', 'result:levels']) {
      const shape = roundRectOp(scene, id);
      expect(shape.radius, id).toBe(CANVAS_BUTTON_RADIUS);
      expect(shape.fill, id).toBe('#fffdf7');
      expect(shape.stroke, id).toBe('#c6d5cb');
      expect(textOf(scene, id).fill, id).toBe('#17302b');
      expect(textOf(scene, id).font, id).toBe(canvasFont('button'));
    }
    expect(scene.regions.find((item) => item.id === 'result:camp')?.intent).toEqual({ type: 'openCamp' });
  });

  it('胜负页（负）：重试=danger 描边红字，选关=secondary；按钮字色与字体不因胜负漂移', () => {
    const layout = layoutFor(390, 844, lostGame());
    const scene = buildCanvasDialogScene(lostResultDialog(), layout);
    const retry = roundRectOp(scene, 'result:reset');
    expect(retry.radius).toBe(CANVAS_BUTTON_RADIUS);
    expect(retry.fill).toBe('#fffdf7');
    expect(retry.stroke).toBe('#b5583f');
    expect(textOf(scene, 'result:reset').fill).toBe('#b5583f');
    expect(textOf(scene, 'result:reset').font).toBe(canvasFont('button'));
    expect(textOf(scene, 'result:reset').text).toBe('重试');
    const levels = roundRectOp(scene, 'result:levels');
    expect(levels.fill).toBe('#fffdf7');
    expect(levels.stroke).toBe('#c6d5cb');
    expect(textOf(scene, 'result:levels').fill).toBe('#17302b');
    expect(scene.regions.find((item) => item.id === 'result:reset')?.intent).toEqual({ type: 'reset' });
  });

  it('营地页：继续=primary、返回营地 / 携带=secondary、关闭=同家族小型 icon 纸面钮', () => {
    const layout = layoutFor(390, 844, wonGame());
    const campScene = buildCanvasDialogScene(petDialog({ mode: 'camp', game: wonGame() }), layout);
    expect(roundRectOp(campScene, 'pet:next').radius).toBe(CANVAS_BUTTON_RADIUS);
    expect(roundRectOp(campScene, 'pet:next').fill).toMatchObject({
      type: 'linear', stops: [{ offset: 0, color: '#2c7a60' }, { offset: 1, color: '#24705a' }],
    });
    expect(textOf(campScene, 'pet:next').fill).toBe('#ffffff');
    const close = roundRectOp(campScene, 'dialog:close');
    expect(close.radius).toBe(CANVAS_BUTTON_RADIUS);
    expect(close.fill).toBe('#fffdf7');
    expect(close.stroke).toBe('#c6d5cb');
    expect(textOf(campScene, 'dialog:close').fill).toBe('#17302b');
    expect(campScene.regions.find((item) => item.id === 'dialog:close')?.intent)
      .toEqual({ type: 'closeDialog' });

    const detailScene = buildCanvasDialogScene(
      petDialog({
        mode: 'camp', game: wonGame(), selectedPetId: 'dou-hao-wei',
        meta: {
          ...petMeta(), fragments: 300,
          ownedPetIds: ['pu-tong', 'dou-hao-wei'], activePetId: 'pu-tong',
        },
      }), layout,
    );
    const back = roundRectOp(detailScene, 'pet:back');
    expect(back.fill).toBe('#fffdf7');
    expect(back.stroke).toBe('#c6d5cb');
    expect(textOf(detailScene, 'pet:back').text).toBe('返回营地');
    expect(textOf(detailScene, 'pet:back').fill).toBe('#17302b');
    expect(detailScene.regions.find((item) => item.id === 'pet:back')?.intent)
      .toEqual({ type: 'closePetDetail' });
    const carry = roundRectOp(detailScene, 'pet:dou-hao-wei:carry');
    expect(carry.fill).toBe('#fffdf7');
    expect(carry.stroke).toBe('#c6d5cb');
    expect(textOf(detailScene, 'pet:dou-hao-wei:carry').text).toBe('携带');
    expect(textOf(detailScene, 'pet:dou-hao-wei:carry').font).toBe(canvasFont('button'));
    expect(detailScene.regions.find((item) => item.id === 'pet:dou-hao-wei:carry')?.intent)
      .toEqual({ type: 'carry', petId: 'dou-hao-wei' });
  });

  it('禁用 / 关闭状态：readonly 与未解锁宠物钮灰底灰字且热区禁用；关闭钮 icon 口径跨弹层一致', () => {
    const layout = layoutFor(390, 844, playingGame());
    const readonlyScene = buildCanvasDialogScene(
      petDialog({ mode: 'readonly', selectedPetId: 'pu-tong' }), layout,
    );
    const readonlyButton = readonlyScene.operations.find(
      (item) => item.id?.endsWith(':readonly') && item.kind === 'roundRect',
    );
    expect(readonlyButton).toBeDefined();
    if (readonlyButton?.kind === 'roundRect') {
      expect(readonlyButton.fill).toBe('#d4d8d2');
      expect(readonlyButton.stroke).toBeUndefined();
    }
    const readonlyRegion = readonlyScene.regions.find((item) => item.id.endsWith(':readonly'))!;
    expect(readonlyRegion.enabled).toBe(false);
    const readonlyText = readonlyScene.operations.find(
      (item) => item.id?.endsWith(':readonly') && item.kind === 'text',
    );
    if (readonlyText?.kind === 'text') {
      expect(readonlyText.fill).toBe('#7c837d');
      expect(readonlyText.text).toBe('通关后开放');
    }

    const lockedScene = buildCanvasDialogScene(
      petDialog({
        selectedPetId: 'tuan-yi-zai',
        meta: { ...createPetMeta(), fragments: 50, ownedPetIds: ['pu-tong'], activePetId: 'pu-tong' },
      }), layout,
    );
    const lockedRegion = lockedScene.regions.find((item) => item.id === 'pet:tuan-yi-zai:state');
    expect(lockedRegion?.enabled).toBe(false);
    const lockedShape = roundRectOp(lockedScene, 'pet:tuan-yi-zai:state');
    expect(lockedShape.fill).toBe('#d4d8d2');

    for (const dialog of [levelDialog(), audioDialog()]) {
      const scene = buildCanvasDialogScene(dialog, layout);
      const closeShape = roundRectOp(scene, 'dialog:close');
      expect(closeShape.radius, dialog.type).toBe(CANVAS_BUTTON_RADIUS);
      expect(closeShape.fill, dialog.type).toBe('#fffdf7');
      expect(textOf(scene, 'dialog:close').text).toBe('×');
    }
  });
});

// ── 文本布局几何（宿主 measureText / 安全估宽回退 + 可控测量桩） ──────

interface TextBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

function textFontSize(font: string): number {
  const match = /(\d+(?:\.\d+)?)px/.exec(font);
  return match === null ? 13 : Number(match[1]);
}

function textBoxOf(
  operation: Extract<CanvasPaintOperation, { kind: 'text' }>,
  measure: CanvasTextMeasurer = estimateTextWidth,
): TextBox {
  const width = measure(operation.text, operation.font);
  const height = textFontSize(operation.font);
  const align = operation.align ?? 'left';
  const left = align === 'center' ? operation.x - width / 2
    : align === 'right' ? operation.x - width
    : operation.x;
  return { left, right: left + width, top: operation.y - height / 2, bottom: operation.y + height / 2 };
}

function rectBoxOf(value: CanvasRect): TextBox {
  return { left: value.x, right: value.x + value.width, top: value.y, bottom: value.y + value.height };
}

function boxesIntersect(a: TextBox, b: TextBox, eps = 0.01): boolean {
  return a.left < b.right - eps && b.left < a.right - eps
    && a.top < b.bottom - eps && b.top < a.bottom - eps;
}

function imageBoxOf(
  scene: ReturnType<typeof buildCanvasDialogScene>,
  id: string,
): TextBox {
  const operation = opAt(scene, id);
  if (operation.kind !== 'image') throw new Error(`${id} is not an image`);
  return rectBoxOf(operation.rect);
}

describe('关闭按钮：≥44 热区 + 同家族小型 icon 视觉（320×568 / 390×844）', () => {
  const viewports: ReadonlyArray<{ readonly width: number; readonly height: number }> = [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
  ];

  it('热区 ≥44 且意图 closeDialog；视觉 ≤32 居中于热区、家族半径、icon 纸面材质跨弹层一致', () => {
    for (const viewport of viewports) {
      const game = playingGame();
      const layout = layoutFor(viewport.width, viewport.height, game);
      const dialogs: CanvasDialog[] = [
        levelDialog(viewport.width, viewport.height, game),
        petDialog({ width: viewport.width, height: viewport.height, game }),
        petDialog({ width: viewport.width, height: viewport.height, game: wonGame(), mode: 'camp' }),
        audioDialog(),
      ];
      for (const dialog of dialogs) {
        const scene = buildCanvasDialogScene(dialog, layout);
        const region = scene.regions.find((item) => item.id === 'dialog:close')!;
        expect(region.rect.width, `${viewport.width}:${dialog.type}`).toBeGreaterThanOrEqual(44);
        expect(region.rect.height, `${viewport.width}:${dialog.type}`).toBeGreaterThanOrEqual(44);
        expect(region.intent, `${viewport.width}:${dialog.type}`).toEqual({ type: 'closeDialog' });
        const visual = roundRectOp(scene, 'dialog:close');
        expect(visual.radius, `${viewport.width}:${dialog.type}`).toBe(CANVAS_BUTTON_RADIUS);
        expect(visual.fill, `${viewport.width}:${dialog.type}`).toBe('#fffdf7');
        expect(visual.stroke, `${viewport.width}:${dialog.type}`).toBe('#c6d5cb');
        // 小型视觉：居中且完全落在热区内。
        expect(Math.min(visual.rect.width, visual.rect.height))
          .toBeLessThanOrEqual(32);
        expect(visual.rect.x).toBeGreaterThanOrEqual(region.rect.x - 0.01);
        expect(visual.rect.y).toBeGreaterThanOrEqual(region.rect.y - 0.01);
        expect(visual.rect.x + visual.rect.width)
          .toBeLessThanOrEqual(region.rect.x + region.rect.width + 0.01);
        expect(visual.rect.y + visual.rect.height)
          .toBeLessThanOrEqual(region.rect.y + region.rect.height + 0.01);
        expect(visual.rect.x + visual.rect.width / 2)
          .toBeCloseTo(region.rect.x + region.rect.width / 2, 5);
        expect(visual.rect.y + visual.rect.height / 2)
          .toBeCloseTo(region.rect.y + region.rect.height / 2, 5);
        // × 文案画在小型视觉中心。
        const label = textOf(scene, 'dialog:close');
        expect(label.x).toBeCloseTo(visual.rect.x + visual.rect.width / 2, 5);
        expect(label.y).toBeCloseTo(visual.rect.y + visual.rect.height / 2, 5);
      }
    }
  });
});

describe('全操作按钮同半径家族（选关/胜负/宠物/音频跨弹层）', () => {
  it('所有动作按钮 roundRect 半径一致（单一家族值）且不超过短边一半', () => {
    const layout = layoutFor(390, 844, wonGame());
    const wonScene = buildCanvasDialogScene(resultDialog(), layout);
    const lostScene = buildCanvasDialogScene(lostResultDialog(), layout);
    const campScene = buildCanvasDialogScene(petDialog({ mode: 'camp', game: wonGame() }), layout);
    const detailScene = buildCanvasDialogScene(petDialog({ selectedPetId: 'dou-hao-wei' }), layout);
    const confirmingScene = buildCanvasDialogScene(
      petDialog({ selectedPetId: 'dou-hao-wei', confirmingPetId: 'dou-hao-wei' }), layout,
    );
    const readonlyScene = buildCanvasDialogScene(
      petDialog({ mode: 'readonly', selectedPetId: 'pu-tong' }), layout,
    );
    const audioScene = buildCanvasDialogScene(audioDialog(), layout);
    const levelScene = buildCanvasDialogScene(levelDialog(), layout);
    const targets: ReadonlyArray<{ readonly scene: ReturnType<typeof buildCanvasDialogScene>; readonly id: string }> = [
      { scene: wonScene, id: 'result:next' },
      { scene: wonScene, id: 'result:reset' },
      { scene: wonScene, id: 'result:camp' },
      { scene: wonScene, id: 'result:levels' },
      { scene: lostScene, id: 'result:reset' },
      { scene: lostScene, id: 'result:levels' },
      { scene: campScene, id: 'pet:next' },
      { scene: campScene, id: 'dialog:close' },
      { scene: detailScene, id: 'pet:back' },
      { scene: detailScene, id: 'pet:dou-hao-wei:redeem' },
      { scene: confirmingScene, id: 'pet:dou-hao-wei:redeem' },
      { scene: confirmingScene, id: 'pet:dou-hao-wei:cancel' },
      { scene: readonlyScene, id: 'pet:pu-tong:readonly' },
      { scene: audioScene, id: 'audio:music:enabled' },
      { scene: audioScene, id: 'audio:sfx:enabled' },
      { scene: audioScene, id: 'dialog:close' },
      { scene: levelScene, id: 'dialog:close' },
    ];
    const radii: number[] = [];
    for (const { scene, id } of targets) {
      const shape = roundRectOp(scene, id);
      radii.push(shape.radius);
      expect(shape.radius, id)
        .toBeLessThanOrEqual(Math.min(shape.rect.width, shape.rect.height) / 2);
    }
    expect(new Set(radii).size).toBe(1);
    expect(radii[0]).toBe(CANVAS_BUTTON_RADIUS);
  });
});

describe('选关卡片：主/副文案分行与按卡片可用宽截断', () => {
  const viewports: ReadonlyArray<{ readonly width: number; readonly height: number }> = [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
  ];

  it('主行 label、副行 islandName、末行 meta 分行：y 递增、行盒不交、不越卡片边界（两视口）', () => {
    for (const viewport of viewports) {
      const game = playingGame();
      const layout = layoutFor(viewport.width, viewport.height, game);
      const scene = buildCanvasDialogScene(levelDialog(viewport.width, viewport.height, game), layout);
      for (const level of [1, 2, 3, 10]) {
        const id = `level:${level}`;
        const card = roundRectOp(scene, id).rect;
        const main = textOf(scene, id);
        const sub = textOf(scene, `${id}:sub`);
        const meta = textOf(scene, `${id}:meta`);
        // 主副分行：三行 y 严格递增，副行是岛屿名（与主行 label 分离）。
        expect(main.y, `${viewport.width}:${id}`).toBeLessThan(sub.y);
        expect(sub.y, `${viewport.width}:${id}`).toBeLessThan(meta.y);
        expect(main.text, `${viewport.width}:${id}`).toMatch(/^第 \d+ 关$/);
        expect(sub.text, `${viewport.width}:${id}`).toMatch(/岛$/);
        // 相邻文本行盒不相交。
        const mainBox = textBoxOf(main);
        const subBox = textBoxOf(sub);
        const metaBox = textBoxOf(meta);
        expect(boxesIntersect(mainBox, subBox), `${viewport.width}:${id}`).toBe(false);
        expect(boxesIntersect(subBox, metaBox), `${viewport.width}:${id}`).toBe(false);
        // 各行按卡片宽截断，不越卡片左右边界。
        for (const [name, box] of [['main', mainBox], ['sub', subBox], ['meta', metaBox]] as const) {
          expect(box.left, `${viewport.width}:${id}:${name}`).toBeGreaterThanOrEqual(card.x - 0.01);
          expect(box.right, `${viewport.width}:${id}:${name}`)
            .toBeLessThanOrEqual(card.x + card.width + 0.01);
        }
      }
      // 标题与关闭钮不重叠：标题盒右缘在关闭热区左缘之前。
      const title = textOf(scene, 'level:title');
      const closeRegion = scene.regions.find((item) => item.id === 'dialog:close')!;
      expect(textBoxOf(title).right).toBeLessThanOrEqual(closeRegion.rect.x - 7.99);
    }
  });

  it('可控长文本测量桩：超宽桩触发标题与各行截断（省略号收尾、桩宽不越可用宽）；零宽桩原样保留', () => {
    const layout = layoutFor(390, 844, playingGame());
    const wideStub: CanvasTextMeasurer = (text) => Array.from(text).length * 100;
    const scene = buildCanvasDialogScene(levelDialog(), layout, { textMeasurer: wideStub });
    const title = textOf(scene, 'level:title');
    expect(title.text).not.toBe('选择浮岛');
    expect(title.text.endsWith('…')).toBe(true);
    expect(wideStub(title.text, title.font)).toBeLessThanOrEqual(title.maxWidth! + 0.01);
    for (const level of [1, 2, 10]) {
      for (const suffix of ['', ':sub', ':meta']) {
        const op = textOf(scene, `level:${level}${suffix}`);
        expect(op.text.endsWith('…'), `level:${level}${suffix}`).toBe(true);
        expect(wideStub(op.text, op.font), `level:${level}${suffix}`)
          .toBeLessThanOrEqual(op.maxWidth! + 0.01);
      }
    }
    // 零宽桩：一切文案都「放得下」，原样保留不截断。
    const narrowScene = buildCanvasDialogScene(levelDialog(), layout, {
      textMeasurer: () => 0,
    });
    expect(textOf(narrowScene, 'level:title').text).toBe('选择浮岛');
    expect(textOf(narrowScene, 'level:1').text).toBe('第 1 关');
    expect(textOf(narrowScene, 'level:1:sub').text).toBe('初芽岛');
  });
});

describe('宠物列表/详情：图片栏与文本栏互不重叠（320×568 / 390×844）', () => {
  const viewports: ReadonlyArray<{ readonly width: number; readonly height: number }> = [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
  ];

  it('列表行：形象图与两行文案互不相交，文本栏在图片栏右侧，文案不越行右缘', () => {
    for (const viewport of viewports) {
      const game = playingGame();
      const layout = layoutFor(viewport.width, viewport.height, game);
      const scene = buildCanvasDialogScene(petDialog({ width: viewport.width, height: viewport.height, game }), layout);
      const items = buildPetAtlasItems(buildPetCollectionViewModel(petMeta(), 7));
      for (const item of items) {
        const id = `pet:${item.petId}`;
        const image = imageBoxOf(scene, `${id}:image`);
        const name = textOf(scene, id);
        const terms = textOf(scene, `${id}:terms`);
        const nameBox = textBoxOf(name);
        const termsBox = textBoxOf(terms);
        expect(boxesIntersect(nameBox, image), `${viewport.width}:${id}`).toBe(false);
        expect(boxesIntersect(termsBox, image), `${viewport.width}:${id}`).toBe(false);
        // 图片栏与文本栏明确分栏：文本栏左缘在图片栏右缘之外（12px 间距）。
        expect(nameBox.left, `${viewport.width}:${id}`).toBeGreaterThanOrEqual(image.right + 11.99);
        expect(termsBox.left, `${viewport.width}:${id}`).toBeGreaterThanOrEqual(image.right + 11.99);
        // 同栏相邻文本行不相交。
        expect(boxesIntersect(nameBox, termsBox), `${viewport.width}:${id}`).toBe(false);
        // 文案不越行右缘（12px 内边距）。
        const row = roundRectOp(scene, id).rect;
        expect(nameBox.right, `${viewport.width}:${id}`)
          .toBeLessThanOrEqual(row.x + row.width - 11.99);
        expect(termsBox.right, `${viewport.width}:${id}`)
          .toBeLessThanOrEqual(row.x + row.width - 11.99);
      }
    }
  });

  it('详情：图片栏 / 文本栏 / 操作钮三区互不重叠，文本流不进入操作钮区且不越栏宽', () => {
    for (const viewport of viewports) {
      const game = playingGame();
      const layout = layoutFor(viewport.width, viewport.height, game);
      const scene = buildCanvasDialogScene(
        petDialog({ width: viewport.width, height: viewport.height, game, selectedPetId: 'dou-hao-wei' }),
        layout,
      );
      const image = imageBoxOf(scene, 'pet:detail:image');
      const actionRect = roundRectOp(scene, 'pet:dou-hao-wei:redeem').rect;
      // 操作钮与图片栏互不重叠（整块预留）。
      expect(boxesIntersect(rectBoxOf(actionRect), image)).toBe(false);
      const textOps = scene.operations.filter((op) => op.kind === 'text'
        && (op.id?.startsWith('pet:detail:') || op.id === 'pet:confirm')) as Array<
        Extract<CanvasPaintOperation, { kind: 'text' }>>;
      expect(textOps.length).toBeGreaterThanOrEqual(4);
      const card = roundRectOp(scene, 'pet:detail').rect;
      for (const op of textOps) {
        const box = textBoxOf(op);
        // 文本栏与图片栏互不重叠（水平分栏 + 12px 间距）。
        expect(boxesIntersect(box, image), `${viewport.width}:${op.id}`).toBe(false);
        expect(box.right, `${viewport.width}:${op.id}`).toBeLessThanOrEqual(image.left - 11.99);
        // 文本流在操作钮区上方整块预留（钮区上缘 8px 之前）。
        expect(box.bottom, `${viewport.width}:${op.id}`).toBeLessThanOrEqual(actionRect.y - 7.99);
        // 不越详情卡左缘。
        expect(box.left, `${viewport.width}:${op.id}`).toBeGreaterThanOrEqual(card.x + 11.99);
      }
      // 相邻文本行（按 y 排序）互不相交。
      const sorted = [...textOps].sort((a, b) => a.y - b.y);
      for (let index = 0; index + 1 < sorted.length; index += 1) {
        expect(boxesIntersect(textBoxOf(sorted[index]!), textBoxOf(sorted[index + 1]!)), sorted[index]!.id)
          .toBe(false);
      }
    }
  });

  it('可控长文本测量桩：正文按文本栏宽换行成多行、每行桩宽不越栏宽（320×568 / 390×844）', () => {
    for (const viewport of viewports) {
      const layout = layoutFor(viewport.width, viewport.height, playingGame());
      const stub: CanvasTextMeasurer = (text) => Array.from(text).length * 20;
      const scene = buildCanvasDialogScene(
        petDialog({ width: viewport.width, height: viewport.height, selectedPetId: 'dou-hao-wei' }),
        layout, { textMeasurer: stub },
      );
      const copyOps = scene.operations.filter((op) => op.kind === 'text'
        && op.id?.startsWith('pet:detail:copy')) as Array<
        Extract<CanvasPaintOperation, { kind: 'text' }>>;
      // 长正文换行为多行而非单行 maxWidth 挤压。
      expect(copyOps.length, String(viewport.width)).toBeGreaterThanOrEqual(2);
      for (const op of copyOps) {
        expect(stub(op.text, op.font), `${viewport.width}:${op.id}`)
          .toBeLessThanOrEqual(op.maxWidth! + 0.01);
      }
      // 相邻行不交。
      const sorted = [...copyOps].sort((a, b) => a.y - b.y);
      for (let index = 0; index + 1 < sorted.length; index += 1) {
        expect(boxesIntersect(textBoxOf(sorted[index]!, stub), textBoxOf(sorted[index + 1]!, stub)))
          .toBe(false);
      }
    }
  });
});

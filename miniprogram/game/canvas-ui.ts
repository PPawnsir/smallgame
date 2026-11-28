// 全屏 Canvas HUD / actions / 足迹 / 弹层组合器。棋盘仍由 SceneRenderer 绘制，
// 本层只画 UI；所有输入都以 plain VM 为边界，绝不直接改 GameState 或发奖励。
// 视觉基准为 design/canvas-lab/styles.css 的 Lab 令牌（HUD 纸面卡片、关卡/岛屿
// chip、五项统计格、薄荷/金色按钮；主操作区区分主技能/说明/重开三级层级），
// 绘制指令经共享 canvas-paint 材质层（圆角/胶囊、渐变、阴影、图片）高保真回放，
// 宿主缺富 API 时自动降级；样式值只作为数据内联，不读取 DOM 或 design 目录。

import { cardRectAt } from '../components/canvas-stage/scene-frame';
import type { GameHudProperties, GameActionsProperties } from '../components/shared/game-contract';
import {
  buildActionsViewModel,
  buildHudViewModel,
  isBoardInteractive,
} from '../components/shared/view-models';
import { DEFAULT_AUDIO_SETTINGS, type AudioSettings } from '../utils/audio';
import type { LevelConfig } from '../utils/challenge';
import type { GameState } from '../utils/game';
import type { GameLayout } from '../utils/mobile-layout';
import type { PetMeta } from '../utils/pets';
import {
  buildCanvasDialogScene,
  drawCanvasButton,
  paintCanvasButtonMaterial,
  capsuleRadius,
  paintCanvasOperations,
  verticalGradient,
  type CanvasButtonVariant,
  type Canvas2DContextLike,
  type CanvasDialog,
  type CanvasDrawableImageLike,
  type CanvasFillSource,
  type CanvasPaintOperation,
  type CanvasShadow,
} from './canvas-dialogs';
import { canvasFont } from './canvas-paint';
import {
  expandCanvasHitRect,
  type CanvasHitRegion,
  type CanvasIntent,
  type CanvasRect,
} from './canvas-input';

export interface CanvasFootprintControl {
  readonly stableId: string;
  readonly tracked: boolean;
  readonly excluded: boolean;
  readonly rect: CanvasRect;
}

export interface CanvasUiInput {
  readonly game: GameState;
  readonly config: LevelConfig;
  readonly layout: GameLayout;
  readonly petMeta: PetMeta;
  readonly audioSettings?: AudioSettings;
  readonly dialog?: CanvasDialog;
  readonly footprints?: readonly CanvasFootprintControl[];
  readonly dpr?: number;
}

export interface CanvasUiScene {
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
  readonly layout: GameLayout;
  readonly hud: GameHudProperties;
  readonly actions: GameActionsProperties;
  readonly dialog: CanvasDialog;
  readonly regions: readonly CanvasHitRegion[];
  readonly operations: readonly CanvasPaintOperation[];
}

interface UiBuilder {
  readonly regions: CanvasHitRegion[];
  readonly operations: CanvasPaintOperation[];
}

/** design/canvas-lab/styles.css 令牌（HUD/actions/足迹口径，与弹层同源）。 */
const INK = '#17302b';
const MUTED = '#5f7a72';
const PAPER = '#f7f4ea';
const PAPER_LIGHT = '#fffdf7';
const MINT = '#dcefe4';
const GREEN = '#24705a';
const GOLD = '#e2b452';
const GOLD_LINE = '#b98a2e';
const GOLD_INK = '#4a3510';
const LINE = '#c6d5cb';
const SURFACE = '#f0f4ee';
const WHITE_SOFT = '#d7ecdf';

const HUD_RADIUS = 14;
const STAT_RADIUS = 10;
const FOOTPRINT_RADIUS = 10;

/** 备案品牌名（提审游戏名，docs/MINI_PROGRAM_BRAND.md 推荐名）：仅在 HUD
 * 关卡/岛屿 chip 以小字品牌行呈现，不进入任何游戏规则与存档数据。 */
const GAME_TITLE = '拾忆浮岛';

/** 纸面卡片柔和阴影（styles.css .hud box-shadow 0 8px 26px）。 */
function hudCardShadow(): CanvasShadow {
  return { color: 'rgba(36,76,53,0.1)', blur: 26, offsetY: 8, offsetX: 0 };
}

function roundRectOp(
  target: UiBuilder,
  id: string,
  value: CanvasRect,
  radius: number,
  fill: CanvasFillSource,
  stroke?: string,
  shadow?: CanvasShadow,
): void {
  target.operations.push({
    kind: 'roundRect', id, rect: value, radius, fill, stroke,
    lineWidth: stroke === undefined ? 0 : 1.5, shadow,
  });
}

function text(target: UiBuilder, id: string, value: string, x: number, y: number,
  font: string, fill: string = INK, align: 'left' | 'center' | 'right' = 'left',
  maxWidth?: number): void {
  target.operations.push({ kind: 'text', id, text: value, x, y, font, fill, align, baseline: 'middle', maxWidth });
}

export function createCanvasBoardHitRegions(
  game: GameState,
  layout: GameLayout,
): readonly CanvasHitRegion[] {
  const interactive = isBoardInteractive(game);
  return game.cards.flatMap((card, index): CanvasHitRegion[] => {
    const value = cardRectAt(layout, index);
    if (value === null) return [];
    const enabled = interactive && !card.isFlipped && !card.isMatched;
    return [{
      id: `card:${card.id}`,
      rect: value,
      layer: 'board',
      label: `记忆卡 ${index + 1}`,
      enabled,
      intent: { type: 'cardTap', cardId: card.id },
    }];
  });
}

/** 显式挑选公开字段，调用方对象即便混有 truth/endpoint 也不会进入 UI 区域。 */
export function createCanvasFootprintHitRegions(
  controls: readonly CanvasFootprintControl[],
): readonly CanvasHitRegion[] {
  return controls.map((control) => ({
    id: `footprint:${control.stableId}`,
    rect: expandCanvasHitRect(control.rect),
    layer: 'footprint',
    label: control.tracked ? '已追踪足迹' : control.excluded ? '已排除足迹' : '追踪足迹',
    footprint: { stableId: control.stableId, tracked: control.tracked, excluded: control.excluded },
    intent: {
      type: 'footprint',
      stableId: control.stableId,
      action: control.tracked ? 'exclude' : control.excluded ? 'clear' : 'track',
    },
  }));
}

/** 五项统计格的「共鸣」口径：只读已配对卡数（公开、揭示后状态），
 * 不读任何隐藏足迹 truth；与 Lab hud-progress 同格式。 */
function hudResonanceText(game: GameState): string {
  const pairCount = Math.floor(game.cards.length / 2);
  const matchedPairs = Math.floor(game.cards.filter((card) => card.isMatched).length / 2);
  return `${matchedPairs} / ${pairCount} 对共鸣`;
}

/** 关卡/岛屿 chip（styles.css .hud-left .chip）：薄荷胶囊；音频弹层开启时
 * 音频 chip 切金色按下态（.hud-actions button[aria-pressed] 口径）。
 * 传 brand 时同一胶囊内两行：上行品牌小字（label 9）、下行原关卡/岛屿文案；
 * 胶囊 28px 高、44px 热区与按钮几何均不变（备案品牌展示，HUD 几何不动）。 */
function chip(
  target: UiBuilder,
  id: string,
  region: CanvasRect,
  label: string,
  intent: CanvasIntent,
  gold: boolean,
  brand?: string,
): void {
  const height = 28;
  const width = Math.min(region.width, label.length * 12 + 24);
  const value = {
    x: region.x + (region.width - width) / 2,
    y: region.y + (region.height - height) / 2,
    width, height,
  };
  target.regions.push({ id, rect: region, layer: 'hud', label, intent, enabled: true });
  roundRectOp(target, id, value, capsuleRadius(value), gold ? GOLD : MINT, gold ? GOLD_LINE : undefined);
  const centerX = value.x + value.width / 2;
  const ink = gold ? GOLD_INK : GREEN;
  if (brand === undefined) {
    text(target, id, label, centerX, value.y + value.height / 2,
      canvasFont('label', 12), ink, 'center');
  } else {
    text(target, `${id}-brand`, brand, centerX, value.y + 9, canvasFont('label', 9), ink, 'center');
    text(target, id, label, centerX, value.y + 20, canvasFont('label', 12), ink, 'center');
  }
}

function buildHudRegions(
  target: UiBuilder,
  layout: GameLayout,
  hud: GameHudProperties,
  game: GameState,
  audioOpen: boolean,
): void {
  const gap = Math.max(4, layout.hud.gapX);
  const top = layout.safeAreaTop + layout.paddingTop;
  const card = { x: layout.contentLeft, y: top, width: layout.contentWidth, height: layout.hud.height };
  // 纸面卡片（styles.css .hud）：paper 纵向渐变 + line 描边 + 柔和阴影。
  roundRectOp(target, 'hud:card', card, HUD_RADIUS,
    verticalGradient(card, PAPER_LIGHT, PAPER, PAPER_LIGHT), LINE, hudCardShadow());
  const padX = Math.max(6, gap);
  const padY = 6;
  // 顶行三入口：‹ 返回浮岛（独立按钮，复用 openLevelSelect 只切弹层）、
  // 当前关卡/岛屿 chip、声音 chip；三者热区均为 44 CSS px 高。
  const audioWidth = Math.max(44, Math.min(112, layout.contentWidth * 0.3));
  const backWidth = Math.max(44, Math.min(96, card.width * 0.26));
  const levelWidth = Math.max(44, Math.min(
    card.width - 2 * padX - backWidth - audioWidth - 2 * gap,
    card.width - 2 * padX,
  ));
  const rowY = card.y + padY;
  const backRegion = { x: card.x + padX, y: rowY, width: backWidth, height: 44 };
  const levelRegion = {
    x: backRegion.x + backWidth + gap, y: rowY, width: levelWidth, height: 44,
  };
  const audioRegion = { x: card.x + card.width - padX - audioWidth, y: rowY, width: audioWidth, height: 44 };
  chip(target, 'hud:back', backRegion, '‹ 返回浮岛', { type: 'openLevelSelect' }, false);
  chip(target, 'hud:level', levelRegion, `L${hud.level} ${hud.islandName} ›`,
    { type: 'openLevelSelect' }, false, GAME_TITLE);
  chip(target, 'hud:audio', audioRegion, '♫ 声音', { type: 'openAudio' }, audioOpen);
  // 五项统计格（styles.css .hud-stats .stat）：surface 圆角底 + 9px 小标 + 13px 数值。
  const statGap = Math.max(4, Math.min(6, gap));
  const statsTop = rowY + 44 + statGap;
  const statsHeight = Math.max(22, card.y + card.height - padY - statsTop);
  const statWidth = Math.max(36, (card.width - 2 * padX - 4 * statGap) / 5);
  const stats: ReadonlyArray<{ readonly id: string; readonly label: string; readonly value: string }> = [
    { id: 'time', label: '时间', value: hud.timeText },
    { id: 'moves', label: '步数', value: hud.movesText },
    { id: 'score', label: '积分', value: hud.scoreText },
    { id: 'streak', label: '连击', value: hud.streakText },
    { id: 'pairs', label: '共鸣', value: hudResonanceText(game) },
  ];
  stats.forEach((stat, index) => {
    const cell = {
      x: card.x + padX + index * (statWidth + statGap),
      y: statsTop,
      width: statWidth,
      height: statsHeight,
    };
    roundRectOp(target, `hud:stat-${stat.id}`, cell, STAT_RADIUS, SURFACE);
    text(target, `hud:stat-${stat.id}-label`, stat.label, cell.x + cell.width / 2,
      cell.y + cell.height * 0.34, canvasFont('body', 9), MUTED, 'center');
    text(target, `hud:stat-${stat.id}-value`, stat.value, cell.x + cell.width / 2,
      cell.y + cell.height * 0.72, canvasFont('numeric'), INK, 'center', cell.width - 4);
  });
}

function buildActionRegions(
  target: UiBuilder,
  layout: GameLayout,
  actions: GameActionsProperties,
): void {
  const area = layout.primaryAction;
  const top = layout.safeAreaTop + area.top;
  const gap = Math.max(8, layout.hud.gapX);
  const resetWidth = Math.max(64, Math.min(88, area.width * 0.22));
  const hint = { x: area.left, y: top, width: Math.max(44, area.width - resetWidth - gap), height: area.height };
  const reset = { x: hint.x + hint.width + gap, y: top, width: resetWidth, height: area.height };
  const enabled = actions.hasPet && !actions.hintDisabled;
  const hintLabel = actions.hasPet ? actions.hintLabel : '暂无伙伴';
  target.regions.push({
    id: 'action:hint', rect: hint, layer: 'action', label: hintLabel,
    intent: { type: 'hint' }, enabled,
  });
  // 主技能层级与弹层共享按钮材质口径（primary 绿色渐变胶囊白字 / disabled 灰底灰字）；
  // 热区覆盖整块操作区（含说明行），材质画在主体胶囊上；禁用原因由说明行承担。
  const captionHeight = Math.max(12, Math.min(14, area.height - 32));
  const body = { x: hint.x, y: top, width: hint.width, height: Math.max(32, area.height - captionHeight) };
  const hintVariant: CanvasButtonVariant = enabled ? 'primary' : 'disabled';
  paintCanvasButtonMaterial(target, 'action:hint', body, hintLabel, hintVariant,
    Math.max(14, area.fontSize - 2));
  if (enabled && actions.hintChargeText !== '') {
    text(target, 'action:hint-charge', actions.hintChargeText, body.x + body.width - 14,
      body.y + body.height / 2, canvasFont('body', 11), WHITE_SOFT, 'right');
  }
  // 说明层级（styles.css .skill-caption）：muted 小字，技能说明/禁用原因均来自 VM 文案。
  text(target, 'action:hint-caption', actions.hasPet ? actions.hintCaption : '通关后到营地配置出战伙伴',
    hint.x + 4, top + area.height - captionHeight / 2,
    canvasFont('body', Math.max(10, area.fontSize - 6)), MUTED, 'left');
  // 重开层级：与弹层共享 secondary 材质（paper 底 + line 描边），视觉权重低于主技能。
  drawCanvasButton(target, 'action:reset', reset, `↻ ${actions.resetLabel}`,
    { type: 'reset' }, 'secondary', 'action');
}

/** 足迹三态绘制：只 keyed 公开 tracked/excluded——未标注=薄荷、追踪=金色、
 * 排除=灰面 + line 描边；颜色与文案都不读 truth/endpoint，揭示前后一致，不泄真假。 */
function paintFootprintControl(target: UiBuilder, control: CanvasHitRegion): void {
  const tracked = control.footprint?.tracked === true;
  const excluded = control.footprint?.excluded === true;
  if (tracked) {
    roundRectOp(target, control.id, control.rect, FOOTPRINT_RADIUS, GOLD, GOLD_LINE);
  } else if (excluded) {
    roundRectOp(target, control.id, control.rect, FOOTPRINT_RADIUS, SURFACE, LINE);
  } else {
    roundRectOp(target, control.id, control.rect, FOOTPRINT_RADIUS, MINT);
  }
  text(target, control.id, control.label, control.rect.x + control.rect.width / 2,
    control.rect.y + control.rect.height / 2, canvasFont('label'),
    tracked ? GOLD_INK : excluded ? MUTED : GREEN, 'center');
}

function buildScene(input: CanvasUiInput): CanvasUiScene {
  const dialog = input.dialog ?? { type: 'none' };
  const audioSettings = input.audioSettings ?? DEFAULT_AUDIO_SETTINGS;
  const audioOpen = dialog.type === 'audio';
  const hud = buildHudViewModel(input.game, input.config, input.layout, audioSettings, audioOpen);
  const actions = buildActionsViewModel(input.game, input.layout, input.petMeta);
  const target: UiBuilder = { regions: [], operations: [] };
  buildHudRegions(target, input.layout, hud, input.game, audioOpen);
  buildActionRegions(target, input.layout, actions);
  const footprints = createCanvasFootprintHitRegions(input.footprints ?? []);
  for (const control of footprints) {
    paintFootprintControl(target, control);
  }
  const dialogScene = buildCanvasDialogScene(dialog, input.layout);
  const dpr = input.dpr !== undefined && Number.isFinite(input.dpr) && input.dpr > 0 ? input.dpr : 1;
  return {
    width: input.layout.viewportWidth,
    height: input.layout.viewportHeight,
    dpr,
    layout: input.layout,
    hud,
    actions,
    dialog,
    regions: [
      ...createCanvasBoardHitRegions(input.game, input.layout),
      ...footprints,
      ...target.regions,
      ...dialogScene.regions,
    ],
    operations: [...target.operations, ...dialogScene.operations],
  };
}

export function buildCanvasUiScene(input: CanvasUiInput): CanvasUiScene {
  return buildScene(input);
}

export interface Canvas2DRenderContext extends Canvas2DContextLike {
  save(): void;
  restore(): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  clearRect(x: number, y: number, width: number, height: number): void;
}

export interface CanvasSurfaceLike { width: number; height: number }

export interface CanvasViewportMetrics {
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  readonly changed: boolean;
}

function validDimension(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** backing store 与 CSS 几何分离；返回实际像素尺寸，渲染仍只使用 CSS px。 */
export function resizeCanvasViewport(
  canvas: CanvasSurfaceLike,
  width: number,
  height: number,
  dpr: number = 1,
): CanvasViewportMetrics {
  const cssWidth = validDimension(width);
  const cssHeight = validDimension(height);
  const ratio = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const pixelWidth = Math.round(cssWidth * ratio);
  const pixelHeight = Math.round(cssHeight * ratio);
  const changed = canvas.width !== pixelWidth || canvas.height !== pixelHeight;
  if (changed) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  return { width: cssWidth, height: cssHeight, dpr: ratio, pixelWidth, pixelHeight, changed };
}

/** renderCanvasUi / CanvasUI.render 可选参数：clear 之外可把图片缓存
 *  （resolveImage）透传给共享 painter，图鉴缩略图等 image 指令据此取位图；
 *  缺省不提供时图片指令走 painter 占位回退，旧调用完全兼容。 */
export interface CanvasUiRenderOptions {
  readonly clear?: boolean;
  readonly resolveImage?: (image: string) => CanvasDrawableImageLike | null;
}

export function renderCanvasUi(
  context: Canvas2DRenderContext,
  scene: CanvasUiScene,
  options: CanvasUiRenderOptions = {},
): void {
  context.save();
  context.setTransform(scene.dpr, 0, 0, scene.dpr, 0, 0);
  if (options.clear === true) context.clearRect(0, 0, scene.width, scene.height);
  paintCanvasOperations(context, scene.operations, options);
  context.restore();
}

/** 薄组合器：Page 可持有本类，但 GameState 与所有业务生命周期仍归 Page。 */
export class CanvasUI {
  private scene: CanvasUiScene | null = null;

  constructor(input?: CanvasUiInput) {
    if (input !== undefined) this.scene = buildCanvasUiScene(input);
  }

  setScene(input: CanvasUiInput): CanvasUiScene {
    this.scene = buildCanvasUiScene(input);
    return this.scene;
  }

  getScene(): CanvasUiScene | null { return this.scene; }

  getHitRegions(): readonly CanvasHitRegion[] { return this.scene?.regions ?? []; }

  resize(canvas: CanvasSurfaceLike, width: number, height: number, dpr?: number): CanvasViewportMetrics {
    return resizeCanvasViewport(canvas, width, height, dpr ?? this.scene?.dpr ?? 1);
  }

  render(context: Canvas2DRenderContext, options?: CanvasUiRenderOptions): boolean {
    if (this.scene === null) return false;
    renderCanvasUi(context, this.scene, options);
    return true;
  }
}

export function createCanvasUI(input?: CanvasUiInput): CanvasUI {
  return new CanvasUI(input);
}

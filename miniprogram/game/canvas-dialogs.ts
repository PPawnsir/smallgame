// Canvas 弹层：选关、胜负、宠物图鉴/营地、音频设置共用同一 hit-region。
// 文案来自 shared/view-models 与 pet-atlas VM；这里不结算奖励、不修改任何输入。
// 绘制指令经 canvas-paint 材质层（圆角/胶囊、渐变、阴影、路径、图片）高保真
// 重做，视觉基准为 design/canvas-lab/styles.css 的 ink/muted/paper/mint/
// green/gold/line 令牌 + 14~16px 面板圆角 + 柔和阴影；样式值只作为数据内联，
// 不读取 DOM 或 design 目录。

import type {
  AudioSettingsViewModel,
  LevelSelectDialogProperties,
  PetCollectionDialogProperties,
  ResultDialogProperties,
} from '../components/shared/game-contract';
import { PET_READONLY_HINT_TEXT } from '../components/shared/view-models';
import { buildPetAtlasItems, resolvePetAtlasItem, type PetAtlasItem } from '../utils/pet-atlas';
import type { GameLayout, OverlayLayout } from '../utils/mobile-layout';
import {
  type CanvasHitLayer,
  type CanvasHitRegion,
  type CanvasIntent,
  type CanvasRect,
} from './canvas-input';
import {
  capsuleRadius,
  canvasFont,
  createTextMeasurer,
  estimateTextWidth,
  paintCanvasOperations,
  truncateTextToWidth,
  verticalGradient,
  wrapTextToWidth,
  type Canvas2DContextLike,
  type CanvasFillSource,
  type CanvasPaintOperation,
  type CanvasRoundRectOperation,
  type CanvasShadow,
  type CanvasTextMeasurer,
} from './canvas-paint';

// 兼容 re-export：未改动的 canvas-ui / main 仍从本模块取绘制类型与回放入口。
export type {
  Canvas2DContextLike,
  CanvasDrawableImageLike,
  CanvasFillSource,
  CanvasGradientLike,
  CanvasGradientStop,
  CanvasImageOperation,
  CanvasLinearGradient,
  CanvasPaintOperation,
  CanvasPaintOptions,
  CanvasPathOperation,
  CanvasPoint,
  CanvasRectOperation,
  CanvasRoundRectOperation,
  CanvasShadow,
  CanvasTextOperation,
} from './canvas-paint';
export {
  capsuleRadius,
  paintCanvasOperations,
  verticalGradient,
} from './canvas-paint';

/** design/canvas-lab/styles.css 令牌（弹层口径）。 */
const INK = '#17302b';
const MUTED = '#5f7a72';
const PAPER = '#f7f4ea';
const PAPER_LIGHT = '#fffdf7';
const MINT = '#dcefe4';
const GREEN = '#24705a';
const GOLD = '#e2b452';
const LINE = '#c6d5cb';
/** 列表项 / 统计格底色（styles.css .level-item / .result-stats）。 */
const SURFACE = '#f0f4ee';
const SURFACE_LOCKED = '#eceeea';
const MASK = 'rgba(16,45,37,0.4)';
const DISABLED = '#d4d8d2';
const DISABLED_TEXT = '#7c837d';
const ACTIVE_SURFACE = '#fff6dc';
const CAMP_SURFACE = '#fff2c9';
const CAMP_INK = '#6b4c15';
const DANGER = '#b5583f';
const CARRIED_SURFACE = '#e9f2ff';
const CARRIED_LINE = '#9dc6e8';

const PANEL_RADIUS = 16;
const ITEM_RADIUS = 10;
const PET_ITEM_RADIUS = 12;
const STAT_RADIUS = 8;
/** 弹层按钮统一圆角矩形半径家族：primary/secondary/icon/danger/disabled
 * 共用同一半径（roundRect 自动夹到短边一半，短形自然收敛，无需胶囊分支）。 */
export const CANVAS_BUTTON_RADIUS = 10;
/** 关闭按钮小型视觉边长（热区仍 ≥44 CSS px，视觉居中收小）。 */
const CLOSE_VISUAL_PX = 32;

function softPanelShadow(): CanvasShadow {
  return { color: 'rgba(16,45,37,0.33)', blur: 60, offsetY: 18, offsetX: 0 };
}

function buttonShadow(): CanvasShadow {
  return { color: 'rgba(16,45,37,0.28)', blur: 14, offsetY: 6, offsetX: 0 };
}

export type CanvasDialog =
  | { readonly type: 'none' }
  | { readonly type: 'levelSelect'; readonly viewModel: LevelSelectDialogProperties }
  | { readonly type: 'result'; readonly viewModel: ResultDialogProperties }
  | {
      readonly type: 'pet';
      readonly viewModel: PetCollectionDialogProperties;
      readonly selectedPetId?: string;
      readonly confirmingPetId?: string;
    }
  | { readonly type: 'audio'; readonly viewModel: AudioSettingsViewModel };

export interface CanvasDialogScene {
  readonly type: CanvasDialog['type'];
  readonly regions: readonly CanvasHitRegion[];
  readonly operations: readonly CanvasPaintOperation[];
}

/** 共享场景构建器：regions + operations 的纯数组容器，HUD 层同构复用。 */
export interface SceneBuilder {
  readonly regions: CanvasHitRegion[];
  readonly operations: CanvasPaintOperation[];
}

function builder(): SceneBuilder { return { regions: [], operations: [] }; }

function rect(target: SceneBuilder, value: CanvasRect, fill: string, id?: string, stroke?: string): void {
  target.operations.push({ kind: 'rect', id, rect: value, fill, stroke, lineWidth: stroke === undefined ? 0 : 1.5 });
}

function roundRect(
  target: SceneBuilder,
  value: CanvasRect,
  radius: number,
  fill: CanvasFillSource,
  id?: string,
  stroke?: string,
  shadow?: CanvasShadow,
): void {
  const operation: CanvasRoundRectOperation = {
    kind: 'roundRect', id, rect: value, radius, fill, stroke,
    lineWidth: stroke === undefined ? 0 : 1.5, shadow,
  };
  target.operations.push(operation);
}

function text(target: SceneBuilder, value: string, x: number, y: number, font: string,
  fill: string = INK, align: 'left' | 'center' | 'right' = 'left', id?: string): void {
  target.operations.push({ kind: 'text', id, text: value, x, y, font, fill, align, baseline: 'middle' });
}

/** 预留栏内文本：按 measure（宿主真实 measureText / 瘦宿主安全估宽）截断到
 * maxWidth，不再只靠 fillText 的 maxWidth 挤压长文案；maxWidth 仍随指令下发
 * 作为回放兜底。 */
function fittedText(
  target: SceneBuilder,
  value: string,
  x: number,
  y: number,
  font: string,
  maxWidth: number,
  measure: CanvasTextMeasurer,
  fill: string = INK,
  align: 'left' | 'center' | 'right' = 'left',
  id?: string,
): void {
  const fitted = truncateTextToWidth(value, font, maxWidth, measure);
  target.operations.push({
    kind: 'text', id, text: fitted, x, y, font, fill, align, baseline: 'middle', maxWidth,
  });
}

function region(target: SceneBuilder, id: string, value: CanvasRect, label: string,
  intent?: CanvasIntent, enabled: boolean = true, slider?: { channel: 'music' | 'sfx'; step: number },
  layer: CanvasHitLayer = 'dialog'): CanvasHitRegion {
  const item: CanvasHitRegion = { id, rect: value, layer, label, intent, enabled, slider };
  target.regions.push(item);
  return item;
}

/** 按钮五变体（胜负 / 营地 / 关闭 / 携带 / 返回营地 / HUD 动作共用同一材质口径）：
 * 五变体共用同一圆角矩形半径家族（CANVAS_BUTTON_RADIUS，短形自动夹半），
 * primary=绿色纵向渐变 + green 描边 + 白字 + 柔和阴影；secondary=纸面 + line
 * 描边 + ink 字；icon=小型纸面钮（关闭等图标动作）；danger=纸面 + danger
 * 描边红字（失败重试等警示动作）；disabled=灰底灰字且 hit-region 不可用。
 * 主/次仅以填充、描边、字色区分形状，不再用胶囊 vs 长方形分叉。
 * 字体一律 button 角色（600 + 系统字体栈），文案按钮宽截断不溢出。 */
export type CanvasButtonVariant = 'primary' | 'secondary' | 'icon' | 'danger' | 'disabled';

/** 只画材质（roundRect + 文案），不建 hit-region：供 HUD 等自带热区的动作复用。
 * 文案宽度按 measure（缺省瘦宿主安全估宽）截断到钮宽内。 */
export function paintCanvasButtonMaterial(
  target: SceneBuilder,
  id: string,
  value: CanvasRect,
  label: string,
  variant: CanvasButtonVariant,
  fontSizeOverride?: number,
  measure: CanvasTextMeasurer = estimateTextWidth,
): void {
  if (variant === 'primary') {
    roundRect(target, value, CANVAS_BUTTON_RADIUS, verticalGradient(
      value, '#2c7a60', GREEN, GREEN,
    ), id, GREEN, buttonShadow());
  } else if (variant === 'icon') {
    roundRect(target, value, CANVAS_BUTTON_RADIUS, PAPER_LIGHT, id, LINE);
  } else if (variant === 'danger') {
    roundRect(target, value, CANVAS_BUTTON_RADIUS, PAPER_LIGHT, id, DANGER);
  } else if (variant === 'disabled') {
    roundRect(target, value, CANVAS_BUTTON_RADIUS, DISABLED, id);
  } else {
    roundRect(target, value, CANVAS_BUTTON_RADIUS, PAPER_LIGHT, id, LINE);
  }
  const fill = variant === 'primary' ? '#ffffff'
    : variant === 'disabled' ? DISABLED_TEXT
    : variant === 'danger' ? DANGER
    : INK;
  const font = canvasFont('button', fontSizeOverride);
  const fitted = truncateTextToWidth(
    label, font, Math.max(12, value.width - 12), measure,
  );
  text(target, fitted, value.x + value.width / 2, value.y + value.height / 2,
    font, fill, 'center', id);
}

/** 共享按钮：材质 + 同 rect 的 hit-region（dialog 层，可覆盖为 hud/action）。 */
export function drawCanvasButton(
  target: SceneBuilder,
  id: string,
  value: CanvasRect,
  label: string,
  intent?: CanvasIntent,
  variant: CanvasButtonVariant = 'secondary',
  layer: CanvasHitLayer = 'dialog',
  measure?: CanvasTextMeasurer,
): void {
  region(target, id, value, label, intent, variant !== 'disabled', undefined, layer);
  paintCanvasButtonMaterial(target, id, value, label, variant, undefined, measure);
}

function button(target: SceneBuilder, id: string, value: CanvasRect, label: string,
  intent?: CanvasIntent, variant: CanvasButtonVariant = 'secondary',
  measure?: CanvasTextMeasurer): void {
  drawCanvasButton(target, id, value, label, intent, variant, 'dialog', measure);
}

function dialogBase(target: SceneBuilder, viewport: CanvasRect, panel: CanvasRect,
  closeIntent: CanvasIntent | null): void {
  region(target, 'dialog:mask', viewport, '弹层遮罩', closeIntent ?? undefined, closeIntent !== null);
  rect(target, viewport, MASK, 'dialog:mask');
  region(target, 'dialog:panel', panel, '弹层面板');
  roundRect(target, panel, PANEL_RADIUS, verticalGradient(
    panel, PAPER_LIGHT, PAPER, PAPER_LIGHT,
  ), 'dialog:panel', LINE, softPanelShadow());
}

/** 关闭按钮：热区保持 ≥44 CSS px；视觉为同家族小型 icon 纸面材质
 * （居中 ≤32px），主/次形状不再用胶囊分叉。 */
function closeButtonAt(target: SceneBuilder, hit: CanvasRect, id = 'dialog:close'): void {
  const visualSide = Math.max(12, Math.min(CLOSE_VISUAL_PX, hit.width, hit.height));
  const visual = {
    x: hit.x + (hit.width - visualSide) / 2,
    y: hit.y + (hit.height - visualSide) / 2,
    width: visualSide,
    height: visualSide,
  };
  region(target, id, hit, '×', { type: 'closeDialog' }, true, undefined, 'dialog');
  paintCanvasButtonMaterial(target, id, visual, '×', 'icon');
}

function closeButton(target: SceneBuilder, overlay: OverlayLayout & {
  readonly headerHeight: number; readonly closeTargetPx: number;
}): void {
  const side = Math.max(44, overlay.closeTargetPx);
  const hit = { x: overlay.left + overlay.width - overlay.padding - side,
    y: overlay.top + Math.max(0, (overlay.headerHeight - side) / 2), width: side, height: side };
  closeButtonAt(target, hit);
}

/** 选关卡片（styles.css .level-item）：10px 圆角 surface 底、当前关
 * 金描边 #fff6dc、锁定降不透明度观感（灰底 + muted 字）。主/副文案分行：
 * 主行关卡名、副行岛屿名、末行 meta，各自按卡片可用宽截断。 */
function levelItem(
  target: SceneBuilder,
  id: string,
  value: CanvasRect,
  label: string,
  islandName: string,
  intent: CanvasIntent,
  locked: boolean,
  active: boolean,
  meta: string,
  mainFont: string,
  subFont: string,
  metaFont: string,
  measure: CanvasTextMeasurer,
): void {
  region(target, id, value, `${label} · ${islandName}`, intent, !locked);
  if (active) {
    roundRect(target, value, ITEM_RADIUS, ACTIVE_SURFACE, id, GOLD);
  } else if (locked) {
    roundRect(target, value, ITEM_RADIUS, SURFACE_LOCKED, id);
  } else {
    roundRect(target, value, ITEM_RADIUS, SURFACE, id);
  }
  const cx = value.x + value.width / 2;
  const maxWidth = Math.max(12, value.width - 12);
  const ink = locked ? DISABLED_TEXT : INK;
  const muted = locked ? DISABLED_TEXT : MUTED;
  fittedText(target, label, cx, value.y + value.height * 0.24,
    mainFont, maxWidth, measure, ink, 'center', id);
  fittedText(target, islandName, cx, value.y + value.height * 0.53,
    subFont, maxWidth, measure, muted, 'center', `${id}:sub`);
  fittedText(target, meta, cx, value.y + value.height * 0.82,
    metaFont, maxWidth, measure, muted, 'center', `${id}:meta`);
}

function buildLevelDialog(
  dialog: Extract<CanvasDialog, { type: 'levelSelect' }>,
  layout: GameLayout,
  viewport: CanvasRect,
  measure: CanvasTextMeasurer,
): CanvasDialogScene {
  const target = builder();
  const overlay = layout.overlays.levelSelect;
  const panel = { x: overlay.left, y: overlay.top, width: overlay.width, height: overlay.height };
  dialogBase(target, viewport, panel, { type: 'closeDialog' });
  // 标题按「标题栏减关闭热区」的实际可用宽截断，避免压到关闭按钮。
  const closeSide = Math.max(44, overlay.closeTargetPx);
  const titleMaxWidth = Math.max(24, overlay.width - 2 * overlay.padding - closeSide - 8);
  fittedText(target, '选择浮岛', overlay.left + overlay.padding,
    overlay.top + overlay.padding + overlay.headerHeight / 2,
    canvasFont('title', overlay.headerFontSize), titleMaxWidth, measure, INK, 'left', 'level:title');
  closeButton(target, overlay);
  const gridTop = overlay.top + overlay.padding + overlay.headerHeight + overlay.grid.gapY;
  const gridLeft = overlay.left + overlay.padding + 2;
  const mainFont = canvasFont('label', Math.max(12, Math.min(14, overlay.grid.itemFontSize - 2)));
  const subFont = canvasFont('body', Math.max(11, overlay.grid.itemFontSize - 4));
  const metaFont = canvasFont('body', Math.max(11, overlay.grid.itemFontSize - 2));
  dialog.viewModel.levels.forEach((level, index) => {
    const col = index % overlay.grid.columns;
    const row = Math.floor(index / overlay.grid.columns);
    const value = {
      x: gridLeft + col * (overlay.grid.itemWidth + overlay.grid.gapX),
      y: gridTop + row * (overlay.grid.itemHeight + overlay.grid.gapY),
      width: overlay.grid.itemWidth,
      height: overlay.grid.itemHeight,
    };
    const id = `level:${level.level}`;
    levelItem(
      target, id, value, level.label, level.islandName,
      { type: 'chooseLevel', level: level.level }, level.locked, level.active,
      level.locked ? '🔒 未解锁' : `${level.pairCount} 对 · ${level.timeLimitText}`,
      mainFont, subFont, metaFont, measure,
    );
  });
  return { type: dialog.type, regions: target.regions, operations: target.operations };
}

function buildResultDialog(
  dialog: Extract<CanvasDialog, { type: 'result' }>,
  layout: GameLayout,
  viewport: CanvasRect,
  measure: CanvasTextMeasurer,
): CanvasDialogScene {
  const target = builder();
  const overlay = layout.overlays.result;
  const vm = dialog.viewModel;
  const panel = { x: overlay.left, y: overlay.top, width: overlay.width, height: overlay.height };
  // 胜负层必须显式选择，点击遮罩不会误触底层或意外关闭。
  dialogBase(target, viewport, panel, null);
  const center = overlay.left + overlay.width / 2;
  text(target, vm.title, center, overlay.top + overlay.padding + overlay.titleHeight / 2,
    canvasFont('display', overlay.titleFontSize), vm.won ? CAMP_INK : DANGER, 'center', 'result:title');
  text(target, vm.subtitle, center, overlay.top + overlay.padding + overlay.titleHeight + 12,
    canvasFont('body', 13), MUTED, 'center', 'result:subtitle');
  text(target, vm.won ? `${'★'.repeat(vm.stars)}${'☆'.repeat(3 - vm.stars)} · ${vm.finalScoreText}` : '再试一次',
    center, overlay.top + overlay.padding + overlay.titleHeight + 36,
    canvasFont('numeric', 18), GOLD, 'center', 'result:stars');
  const actionCount = vm.won ? (vm.hasNext ? 4 : 3) : 2;
  const actionRows = Math.ceil(actionCount / 2);
  const gap = Math.max(8, overlay.buttonGapX);
  const actionsTop = overlay.top + overlay.height - overlay.padding -
    actionRows * overlay.buttonHeight - (actionRows - 1) * gap;
  const statsTop = overlay.top + overlay.padding + overlay.titleHeight + 56;
  const rowHeight = Math.max(16, Math.min(overlay.statRowHeight,
    (actionsTop - statsTop - gap - 3 * overlay.statGapY) / 4));
  vm.stats.forEach((stat, index) => {
    const y = statsTop + index * (rowHeight + overlay.statGapY) + rowHeight / 2;
    // 统计格（styles.css .result-stats>div）：8px 圆角 surface 底。
    roundRect(target, {
      x: overlay.left + overlay.padding, y: y - rowHeight / 2,
      width: overlay.width - 2 * overlay.padding, height: rowHeight,
    }, STAT_RADIUS, SURFACE, `result:stat-cell:${index}`);
    text(target, stat.label, overlay.left + overlay.padding + 10, y,
      canvasFont('body', overlay.statRowFontSize), MUTED, 'left', `result:stat:${index}`);
    text(target, stat.value, overlay.left + overlay.width - overlay.padding - 10, y,
      canvasFont('numeric', overlay.statRowFontSize), INK, 'right', `result:value:${index}`);
  });
  const buttonWidth = (overlay.width - 2 * overlay.padding - gap) / 2;
  // 胜负动作语义：胜利推进=primary，纸面导航=secondary，失败重试=danger。
  const actions: Array<{ id: string; label: string; intent: CanvasIntent; variant: CanvasButtonVariant }> = [];
  if (vm.won && vm.hasNext) {
    actions.push({ id: 'next', label: '下一关', intent: { type: 'next' }, variant: 'primary' });
  }
  actions.push({
    id: 'reset', label: vm.won ? '重玩' : '重试', intent: { type: 'reset' },
    variant: vm.won ? (vm.hasNext ? 'secondary' : 'primary') : 'danger',
  });
  if (vm.won) {
    actions.push({ id: 'camp', label: '去营地', intent: { type: 'openCamp' }, variant: 'secondary' });
  }
  actions.push({ id: 'levels', label: '选关', intent: { type: 'openLevelSelect' }, variant: 'secondary' });
  actions.forEach((action, index) => {
    const value = {
      x: overlay.left + overlay.padding + (index % 2) * (buttonWidth + gap),
      y: actionsTop + Math.floor(index / 2) * (overlay.buttonHeight + gap),
      width: buttonWidth, height: overlay.buttonHeight,
    };
    button(target, `result:${action.id}`, value, action.label, action.intent, action.variant, measure);
  });
  return { type: dialog.type, regions: target.regions, operations: target.operations };
}

function petPanel(layout: GameLayout, camp: boolean, detail: boolean, viewport: CanvasRect): CanvasRect {
  const overlay = layout.overlays.petCollection;
  const extra = (camp ? overlay.balanceHeight + overlay.grid.gapY + overlay.grid.buttonHeight : 0) +
    (detail ? overlay.grid.gapY + overlay.grid.buttonHeight : 0);
  const availableTop = viewport.y + layout.safeAreaTop + overlay.marginY;
  const availableBottom = viewport.y + viewport.height - layout.safeAreaBottom - overlay.marginY;
  const maxHeight = Math.max(44, availableBottom - availableTop);
  const height = Math.min(maxHeight, overlay.height + extra);
  const top = Math.max(availableTop, Math.min(overlay.top - extra / 2, availableBottom - height));
  return { x: overlay.left, y: top, width: overlay.width, height };
}

/** 宠物形象：图片指令用 PetAtlasItem.image（既有资产，不新增）；
 * 位图缺失时由 paint 层退回 mint 占位圆角块。 */
function petImage(
  target: SceneBuilder,
  id: string,
  image: string,
  value: CanvasRect,
): void {
  target.operations.push({
    kind: 'image', id: `${id}:image`, rect: value, image, fit: 'contain',
    radius: ITEM_RADIUS, fallbackFill: MINT,
  });
}

function petAction(
  target: SceneBuilder,
  item: PetAtlasItem,
  mode: 'atlas' | 'readonly' | 'camp',
  confirmingPetId: string | undefined,
  value: CanvasRect,
  measure: CanvasTextMeasurer,
): void {
  const confirming = confirmingPetId === item.petId;
  if (mode === 'readonly') {
    button(target, `pet:${item.petId}:readonly`, value, '通关后开放', undefined, 'disabled', measure);
    return;
  }
  if (item.atlasStatus === 'available') {
    button(target, `pet:${item.petId}:redeem`, value, confirming ? '确认兑换' : '结识',
      { type: confirming ? 'redeem' : 'prepareRedeem', petId: item.petId }, 'primary', measure);
    if (confirming) {
      const cancel = { x: value.x - Math.min(96, value.width) - 8, y: value.y,
        width: Math.min(96, value.width), height: value.height };
      button(target, `pet:${item.petId}:cancel`, cancel, '再想想', { type: 'cancelRedeem' }, 'secondary', measure);
    }
  } else if (item.atlasStatus === 'owned') {
    button(target, `pet:${item.petId}:carry`, value, '携带', { type: 'carry', petId: item.petId }, 'secondary', measure);
  } else {
    button(target, `pet:${item.petId}:state`, value, item.stateLabel, undefined, 'disabled', measure);
  }
}

function buildPetDialog(
  dialog: Extract<CanvasDialog, { type: 'pet' }>,
  layout: GameLayout,
  viewport: CanvasRect,
  measure: CanvasTextMeasurer,
): CanvasDialogScene {
  const target = builder();
  const overlay = layout.overlays.petCollection;
  const vm = dialog.viewModel;
  const camp = vm.mode === 'camp';
  const items = buildPetAtlasItems(vm.collection);
  const selected = dialog.selectedPetId === undefined ? null : resolvePetAtlasItem(items, dialog.selectedPetId);
  const panel = petPanel(layout, camp, selected !== null, viewport);
  dialogBase(target, viewport, panel, { type: 'closeDialog' });
  const shell = { ...overlay, top: panel.y, height: panel.height };
  const title = camp && vm.camp !== null ? vm.camp.title : '宠物图鉴';
  const eyebrow = camp && vm.camp !== null ? vm.camp.eyebrow : 'MEMORY PETS';
  // 头部标题按「面板宽减关闭热区」的实际可用宽截断，不与关闭钮重叠。
  const closeSide = Math.max(44, overlay.closeTargetPx);
  const headerMaxWidth = Math.max(24, panel.width - 2 * overlay.padding - closeSide - 8);
  fittedText(target, `${eyebrow} · ${title}`, panel.x + overlay.padding,
    panel.y + overlay.padding + overlay.headerHeight / 2,
    canvasFont('title', overlay.headerFontSize), headerMaxWidth, measure, INK, 'left', 'pet:header');
  closeButton(target, shell);
  let cursor = panel.y + overlay.padding + overlay.headerHeight;
  if (camp && vm.camp !== null) {
    // 营地奖励条（styles.css .camp-reward）：8px 圆角暖底。
    const rewardChip = {
      x: panel.x + overlay.padding, y: cursor,
      width: panel.width - 2 * overlay.padding, height: overlay.balanceHeight,
    };
    roundRect(target, rewardChip, STAT_RADIUS, CAMP_SURFACE, 'pet:reward-chip');
    fittedText(target, vm.camp.reward.summaryText, panel.x + panel.width / 2,
      cursor + overlay.balanceHeight / 2, canvasFont('body', overlay.balanceFontSize),
      Math.max(12, rewardChip.width - 24), measure, CAMP_INK, 'center', 'pet:reward');
    cursor += overlay.balanceHeight;
  }
  // 碎片余额：mint 胶囊底 + 暖金文字（胶囊为 chip 口径，非按钮家族）。
  const balanceChip = {
    x: panel.x + overlay.padding, y: cursor,
    width: panel.width - 2 * overlay.padding, height: overlay.balanceHeight,
  };
  roundRect(target, balanceChip, capsuleRadius(balanceChip), MINT, 'pet:balance-chip');
  fittedText(target, `✦ 记忆碎片 ${vm.collection.fragmentsText}`, panel.x + overlay.padding + 12,
    cursor + overlay.balanceHeight / 2, canvasFont('label', overlay.balanceFontSize),
    Math.max(12, balanceChip.width - 36), measure, CAMP_INK, 'left', 'pet:balance');
  cursor += overlay.balanceHeight + overlay.grid.gapY;
  const gridHeight = overlay.grid.rows * overlay.grid.itemHeight + (overlay.grid.rows - 1) * overlay.grid.gapY;
  if (selected === null) {
    // 宠物列表行（styles.css .pet-item）：12px 圆角 surface 底、左侧形象、
    // 携带态换蓝底（.is-carried）；文案与 hit-region id 与旧版完全一致。
    // 图片栏与文本栏互不重叠：图片固定占左栏，文本从栏右起并按栏宽截断。
    const pad = 12;
    items.forEach((item, index) => {
      const value = { x: panel.x + overlay.padding + 2, y: cursor + index * (overlay.grid.itemHeight + overlay.grid.gapY),
        width: overlay.grid.itemWidth, height: overlay.grid.itemHeight };
      region(target, `pet:${item.petId}`, value, `${item.name} · ${item.stateLabel}`,
        { type: 'openPetDetail', petId: item.petId });
      if (item.atlasStatus === 'active') {
        roundRect(target, value, PET_ITEM_RADIUS, CARRIED_SURFACE, `pet:${item.petId}`, CARRIED_LINE);
      } else if (item.atlasStatus === 'locked') {
        roundRect(target, value, PET_ITEM_RADIUS, SURFACE_LOCKED, `pet:${item.petId}`);
      } else {
        roundRect(target, value, PET_ITEM_RADIUS, SURFACE, `pet:${item.petId}`);
      }
      const imageSize = Math.min(overlay.grid.imageSize, value.height - 8);
      petImage(target, `pet:${item.petId}`, item.image,
        { x: value.x + pad, y: value.y + (value.height - imageSize) / 2, width: imageSize, height: imageSize });
      // 文本栏：图片栏右侧预留 12px 间距、行右缘留 12px 内边距。
      const textLeft = value.x + pad + imageSize + pad;
      const textWidth = Math.max(24, value.x + value.width - pad - textLeft);
      const ink = item.atlasStatus === 'locked' ? DISABLED_TEXT : INK;
      const muted = item.atlasStatus === 'locked' ? DISABLED_TEXT : MUTED;
      fittedText(target, `${item.name} · ${item.stateLabel}`, textLeft,
        value.y + value.height * 0.32, canvasFont('label', overlay.grid.itemFontSize),
        textWidth, measure, ink, 'left', `pet:${item.petId}`);
      fittedText(target, `${item.fragmentCostText} · ${item.requirementText}`,
        textLeft, value.y + value.height * 0.72, canvasFont('body', overlay.grid.statusFontSize),
        textWidth, measure, muted, 'left', `pet:${item.petId}:terms`);
    });
  } else {
    // 宠物详情：右侧预留图片栏、左侧预留文本栏，两栏互不重叠；标题/正文/
    // 条款按文本栏宽换行、按可用高截断；操作钮区整块预留，文本流不进入。
    const pad = 12;
    const detail = { x: panel.x + overlay.padding + 2, y: cursor,
      width: overlay.grid.itemWidth, height: gridHeight };
    region(target, 'pet:detail', detail, `${selected.name}详情`);
    roundRect(target, detail, PET_ITEM_RADIUS, SURFACE, 'pet:detail', LINE);
    const detailImage = Math.min(overlay.grid.imageSize, Math.max(24, gridHeight * 0.42));
    const imageX = detail.x + detail.width - detailImage - pad;
    petImage(target, 'pet:detail', selected.image, {
      x: imageX, y: detail.y + pad, width: detailImage, height: detailImage,
    });
    const actionWidth = Math.max(44, overlay.grid.actionWidth);
    const action = { x: detail.x + detail.width - actionWidth - pad,
      y: detail.y + detail.height - overlay.grid.buttonHeight - pad,
      width: actionWidth, height: overlay.grid.buttonHeight };
    const textX = detail.x + pad;
    const textWidth = Math.max(24, imageX - pad - textX);
    const textBottom = action.y - 8;
    const titleFont = canvasFont('title', overlay.grid.itemFontSize);
    const bodyFont = canvasFont('body', overlay.grid.statusFontSize);
    const titleLineHeight = Math.max(18, Math.round(overlay.grid.itemFontSize * 1.4));
    const bodyLineHeight = Math.max(17, Math.round(overlay.grid.statusFontSize * 1.5));
    let textCursor = detail.y + pad;
    const flowText = (
      value: string,
      font: string,
      fill: string,
      id: string,
      lineHeight: number,
    ): void => {
      const lines = wrapTextToWidth(value, font, textWidth, measure);
      const maxLines = Math.max(0, Math.floor((textBottom - textCursor) / lineHeight));
      if (maxLines === 0 || lines.length === 0) return;
      const shown = lines.slice(0, maxLines);
      if (shown.length < lines.length) {
        shown[shown.length - 1] = truncateTextToWidth(
          `${shown[shown.length - 1] ?? ''}…`, font, textWidth, measure,
        );
      }
      shown.forEach((line, index) => {
        target.operations.push({
          kind: 'text', id: index === 0 ? id : `${id}:${index}`,
          text: line, x: textX, y: textCursor + index * lineHeight + lineHeight / 2, font, fill,
          align: 'left', baseline: 'middle', maxWidth: textWidth,
        });
      });
      textCursor += shown.length * lineHeight;
    };
    flowText(`${selected.name} · ${selected.personality}`, titleFont, INK,
      'pet:detail:title', titleLineHeight);
    flowText(selected.detail, bodyFont, MUTED, 'pet:detail:copy', bodyLineHeight);
    flowText(`“${selected.meetLine}”`, bodyFont, MUTED, 'pet:detail:line', bodyLineHeight);
    flowText(`${selected.fragmentCostText} · ${selected.requirementText}`, bodyFont, CAMP_INK,
      'pet:detail:terms', bodyLineHeight);
    if (dialog.confirmingPetId === selected.petId) {
      flowText(`确认结识${selected.name}？`, canvasFont('title', 14), DANGER,
        'pet:confirm', 20);
    }
    petAction(target, selected, vm.mode, dialog.confirmingPetId, action, measure);
    const back = { x: detail.x, y: detail.y + detail.height + overlay.grid.gapY,
      width: detail.width, height: overlay.grid.buttonHeight };
    button(target, 'pet:back', back, camp ? '返回营地' : '返回列表', { type: 'closePetDetail' }, 'secondary', measure);
    cursor = back.y + back.height;
  }
  if (selected === null) cursor += gridHeight;
  if (camp && vm.camp?.hasNext === true) {
    const next = { x: panel.x + overlay.padding, y: panel.y + panel.height - overlay.padding - overlay.grid.buttonHeight,
      width: panel.width - 2 * overlay.padding, height: overlay.grid.buttonHeight };
    button(target, 'pet:next', next, vm.camp.continueLabel, { type: 'next' }, 'primary', measure);
  } else if (!camp && selected === null) {
    fittedText(target, vm.mode === 'readonly' ? PET_READONLY_HINT_TEXT : '首次通关与刷新最佳成绩可获得记忆碎片',
      panel.x + panel.width / 2, Math.min(panel.y + panel.height - 16, cursor + overlay.footerHeight / 2 + 8),
      canvasFont('body', overlay.footerFontSize), Math.max(12, panel.width - 2 * overlay.padding),
      measure, MUTED, 'center', 'pet:footer');
  }
  return { type: dialog.type, regions: target.regions, operations: target.operations };
}

/** 弹层场景构建选项。 */
export interface CanvasDialogSceneOptions {
  /** 文本测量器：接入宿主真实 measureText（createTextMeasurer(context)）；
   * 缺省为瘦宿主安全估宽（estimateTextWidth），保证无上下文也可构建。 */
  readonly textMeasurer?: CanvasTextMeasurer;
}

export function buildCanvasDialogScene(
  dialog: CanvasDialog,
  layout: GameLayout,
  options?: CanvasDialogSceneOptions,
): CanvasDialogScene {
  const viewport = { x: 0, y: 0, width: layout.viewportWidth, height: layout.viewportHeight };
  const measure: CanvasTextMeasurer = options?.textMeasurer ?? estimateTextWidth;
  if (dialog.type === 'none' || !dialog.viewModel.visible) {
    return { type: dialog.type, regions: [], operations: [] };
  }
  switch (dialog.type) {
    case 'levelSelect': return buildLevelDialog(dialog, layout, viewport, measure);
    case 'result': return buildResultDialog(dialog, layout, viewport, measure);
    case 'pet': return buildPetDialog(dialog, layout, viewport, measure);
    case 'audio': return buildAudioDialog(dialog, layout, viewport, measure);
  }
}

export function renderCanvasDialog(
  context: Canvas2DContextLike,
  dialog: CanvasDialog,
  layout: GameLayout,
): CanvasDialogScene {
  // 直接渲染路径接入宿主真实 measureText；瘦宿主自动回退安全估宽。
  const scene = buildCanvasDialogScene(dialog, layout, {
    textMeasurer: createTextMeasurer(context),
  });
  paintCanvasOperations(context, scene.operations);
  return scene;
}

function buildAudioDialog(
  dialog: Extract<CanvasDialog, { type: 'audio' }>,
  layout: GameLayout,
  viewport: CanvasRect,
  measure: CanvasTextMeasurer,
): CanvasDialogScene {
  const target = builder();
  const shell = layout.overlays.result;
  const width = shell.width;
  const height = Math.min(350, viewport.height - layout.safeAreaTop - layout.safeAreaBottom - 2 * shell.marginY);
  const panel = { x: shell.left, y: layout.safeAreaTop + (layout.availableHeight - height) / 2, width, height };
  dialogBase(target, viewport, panel, { type: 'closeDialog' });
  text(target, '声音设置', panel.x + shell.padding, panel.y + 28, canvasFont('display'));
  text(target, 'FLOATING MORNING · 浮岛晨息', panel.x + shell.padding, panel.y + 52,
    canvasFont('body', 11), MUTED);
  // 关闭钮：热区 44×44，视觉为同家族小型 icon 材质（与其它弹层一致）。
  const close = { x: panel.x + panel.width - shell.padding - 44, y: panel.y + 8, width: 44, height: 44 };
  closeButtonAt(target, close);
  const channels = [
    { channel: 'music' as const, label: '音乐', enabled: dialog.viewModel.musicEnabled,
      volume: dialog.viewModel.musicVolume, volumeText: dialog.viewModel.musicVolumeText },
    { channel: 'sfx' as const, label: '音效', enabled: dialog.viewModel.sfxEnabled,
      volume: dialog.viewModel.sfxVolume, volumeText: dialog.viewModel.sfxVolumeText },
  ];
  channels.forEach((item, index) => {
    const y = panel.y + 76 + index * 112;
    text(target, `${item.label} · ${item.volumeText}`, panel.x + shell.padding, y + 20,
      canvasFont('label', 15), INK, 'left', `audio:${item.channel}:label`);
    const toggle = { x: panel.x + panel.width - shell.padding - 68, y, width: 68, height: 44 };
    button(target, `audio:${item.channel}:enabled`, toggle, item.enabled ? '开启' : '关闭', {
      type: 'audioChange', channel: item.channel, field: 'enabled', value: !item.enabled,
    }, 'secondary', measure);
    const slider = { x: panel.x + shell.padding, y: y + 52,
      width: panel.width - 2 * shell.padding, height: 44 };
    region(target, `audio:${item.channel}:volume`, slider, `${item.label}音量`, undefined, true,
      { channel: item.channel, step: 0.05 });
    // 滑杆（styles.css .range-row 口径）：胶囊轨道 surface + line 描边、
    // 已调节长度为 gold 胶囊 + 圆形旋钮；几何与 hit-region 和旧版一致。
    roundRect(target, slider, capsuleRadius(slider), SURFACE, `audio:${item.channel}:track`, LINE);
    const fillWidth = Math.max(0, slider.width * item.volume);
    roundRect(target, { ...slider, width: fillWidth }, capsuleRadius(slider), GOLD,
      `audio:${item.channel}:fill`);
    const knobSize = Math.min(28, slider.height);
    const knobX = Math.max(slider.x, Math.min(
      slider.x + slider.width * item.volume - knobSize / 2,
      slider.x + slider.width - knobSize,
    ));
    roundRect(target, {
      x: knobX, y: slider.y + (slider.height - knobSize) / 2, width: knobSize, height: knobSize,
    }, knobSize / 2, PAPER_LIGHT, `audio:${item.channel}:knob`, GOLD);
    text(target, `${Math.round(item.volume * 100)}%`, slider.x + slider.width / 2, slider.y + 22,
      canvasFont('numeric', 13), INK, 'center', `audio:${item.channel}:value`);
  });
  text(target, '减少动态只影响演出，不改变声音设置。', panel.x + panel.width / 2,
    panel.y + panel.height - 18, canvasFont('body', 11), MUTED, 'center', 'audio:footer');
  return { type: dialog.type, regions: target.regions, operations: target.operations };
}

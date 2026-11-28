// 全屏 Canvas 统一触控：所有几何均为 CSS px，弹层永远优先于棋盘。
// 本模块只识别区域并返回 intent；不读取或修改 GameState、存档、音频对象。

import type { AudioChannel } from '../components/shared/game-contract';

export const CANVAS_MIN_HIT_PX = 44;

export interface CanvasPoint { readonly x: number; readonly y: number }
export interface CanvasRect extends CanvasPoint { readonly width: number; readonly height: number }

export type CanvasIntent =
  | { readonly type: 'reset' | 'hint' | 'next' | 'openLevelSelect' | 'openPetAtlas' | 'openCamp' | 'openAudio' | 'closeDialog' | 'closePetDetail' | 'cancelRedeem' }
  | { readonly type: 'chooseLevel'; readonly level: number }
  | { readonly type: 'cardTap'; readonly cardId: string }
  | { readonly type: 'redeem' | 'carry' | 'openPetDetail' | 'prepareRedeem'; readonly petId: string }
  | { readonly type: 'audioChange'; readonly channel: AudioChannel; readonly field: 'enabled'; readonly value: boolean }
  | { readonly type: 'audioChange'; readonly channel: AudioChannel; readonly field: 'volume'; readonly value: number }
  | { readonly type: 'footprint'; readonly stableId: string; readonly action: 'track' | 'exclude' | 'clear' };

export type CanvasHitLayer = 'board' | 'footprint' | 'action' | 'hud' | 'dialog';

export interface CanvasSlider {
  readonly channel: AudioChannel;
  readonly step?: number;
}

export interface CanvasHitRegion {
  readonly id: string;
  readonly rect: CanvasRect;
  readonly layer: CanvasHitLayer;
  readonly label: string;
  readonly enabled?: boolean;
  readonly intent?: CanvasIntent;
  readonly slider?: CanvasSlider;
  /** 仅允许公开 stableId 与追踪状态；禁止携带终点、truth 或 partnerId。 */
  readonly footprint?: { readonly stableId: string; readonly tracked: boolean; readonly excluded: boolean };
}

const LAYER_PRIORITY: Readonly<Record<CanvasHitLayer, number>> = {
  board: 0,
  footprint: 1,
  action: 2,
  hud: 3,
  dialog: 4,
};

export function containsCanvasPoint(rect: CanvasRect, point: CanvasPoint): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y) &&
    point.x >= rect.x && point.y >= rect.y &&
    point.x < rect.x + rect.width && point.y < rect.y + rect.height;
}

/** 小视觉图标可扩大为 44px 热区；视口边界会截断，不改变相邻区域优先级。 */
export function expandCanvasHitRect(rect: CanvasRect, viewport?: CanvasRect): CanvasRect {
  const width = Math.max(CANVAS_MIN_HIT_PX, rect.width);
  const height = Math.max(CANVAS_MIN_HIT_PX, rect.height);
  let x = rect.x - (width - rect.width) / 2;
  let y = rect.y - (height - rect.height) / 2;
  if (viewport !== undefined) {
    x = Math.max(viewport.x, Math.min(x, viewport.x + viewport.width - width));
    y = Math.max(viewport.y, Math.min(y, viewport.y + viewport.height - height));
  }
  return { x, y, width, height };
}

/** 返回视觉最上层区域，包括禁用区域；调用方不得跳过禁用项继续向下穿透。 */
export function hitTestCanvasRegions(
  regions: readonly CanvasHitRegion[],
  point: CanvasPoint,
): CanvasHitRegion | null {
  let match: CanvasHitRegion | null = null;
  let matchPriority = -1;
  let matchIndex = -1;
  for (let index = 0; index < regions.length; index += 1) {
    const region = regions[index]!;
    const priority = LAYER_PRIORITY[region.layer];
    if (!containsCanvasPoint(region.rect, point)) continue;
    if (priority > matchPriority || (priority === matchPriority && index > matchIndex)) {
      match = region;
      matchPriority = priority;
      matchIndex = index;
    }
  }
  return match;
}

export function intentForCanvasHit(region: CanvasHitRegion | null): CanvasIntent | null {
  return region === null || region.enabled === false ? null : region.intent ?? null;
}

export function canvasVolumeAtPoint(region: CanvasHitRegion, point: CanvasPoint): number {
  if (region.slider === undefined || region.rect.width <= 0) return 0;
  const step = region.slider.step !== undefined && region.slider.step > 0
    ? region.slider.step
    : 0.05;
  const raw = Math.min(1, Math.max(0, (point.x - region.rect.x) / region.rect.width));
  const quantized = Math.round(raw / step) * step;
  return Math.min(1, Math.max(0, Math.round(quantized * 1000000) / 1000000));
}

function sliderIntent(region: CanvasHitRegion, point: CanvasPoint): CanvasIntent | null {
  if (region.enabled === false || region.slider === undefined) return null;
  return {
    type: 'audioChange',
    channel: region.slider.channel,
    field: 'volume',
    value: canvasVolumeAtPoint(region, point),
  };
}

export type CanvasInputPhase = 'start' | 'move' | 'end' | 'cancel';

export interface CanvasInputResult {
  readonly phase: CanvasInputPhase;
  readonly region: CanvasHitRegion | null;
  readonly intent: CanvasIntent | null;
}

interface ActivePointer {
  readonly pointerId: number;
  readonly regionId: string;
  readonly slider: boolean;
}

export interface CanvasInputOptions {
  readonly onIntent?: (intent: CanvasIntent) => void;
}

/**
 * 一个活跃 pointer 的状态机。按钮在 end 且仍位于原区域时才发 intent；滑杆在
 * start/move/end 都发单频道音量 intent。禁用项仍独占命中，不会落到底层卡片。
 */
export class CanvasInputController {
  private regions: readonly CanvasHitRegion[] = [];
  private active: ActivePointer | null = null;
  private readonly onIntent: (intent: CanvasIntent) => void;

  constructor(options: CanvasInputOptions = {}) {
    this.onIntent = options.onIntent ?? (() => undefined);
  }

  setRegions(regions: readonly CanvasHitRegion[]): void {
    this.regions = [...regions];
    this.active = null;
  }

  getRegions(): readonly CanvasHitRegion[] { return this.regions; }

  start(point: CanvasPoint, pointerId: number = 0): CanvasInputResult | null {
    if (this.active !== null) return null;
    const region = hitTestCanvasRegions(this.regions, point);
    if (region === null) return null;
    this.active = { pointerId, regionId: region.id, slider: region.slider !== undefined };
    const intent = region.slider === undefined ? null : sliderIntent(region, point);
    if (intent !== null) this.onIntent(intent);
    return { phase: 'start', region, intent };
  }

  move(point: CanvasPoint, pointerId: number = 0): CanvasInputResult | null {
    const active = this.active;
    if (active === null || active.pointerId !== pointerId) return null;
    const region = this.regionById(active.regionId);
    if (region === null) return null;
    const intent = active.slider ? sliderIntent(region, point) : null;
    if (intent !== null) this.onIntent(intent);
    return { phase: 'move', region, intent };
  }

  end(point: CanvasPoint, pointerId: number = 0): CanvasInputResult | null {
    const active = this.active;
    if (active === null || active.pointerId !== pointerId) return null;
    this.active = null;
    const region = this.regionById(active.regionId);
    if (region === null) return null;
    let intent: CanvasIntent | null = null;
    if (active.slider) {
      intent = sliderIntent(region, point);
    } else if (containsCanvasPoint(region.rect, point)) {
      const top = hitTestCanvasRegions(this.regions, point);
      // 同 id 才可触发；遮住了起点的另一张卡/按钮绝不能“接力”触发。
      if (top?.id === region.id) intent = intentForCanvasHit(region);
    }
    if (intent !== null) this.onIntent(intent);
    return { phase: 'end', region, intent };
  }

  cancel(pointerId: number = 0): CanvasInputResult | null {
    const active = this.active;
    if (active === null || active.pointerId !== pointerId) return null;
    this.active = null;
    return { phase: 'cancel', region: this.regionById(active.regionId), intent: null };
  }

  private regionById(id: string): CanvasHitRegion | null {
    return this.regions.find((region) => region.id === id) ?? null;
  }
}

export interface CanvasTouchLike {
  readonly identifier?: number;
  readonly x?: number;
  readonly y?: number;
  readonly clientX?: number;
  readonly clientY?: number;
  readonly pageX?: number;
  readonly pageY?: number;
}

export interface CanvasTouchEventLike {
  readonly touches?: readonly CanvasTouchLike[];
  readonly changedTouches?: readonly CanvasTouchLike[];
}

export interface CanvasTouchBounds {
  readonly left?: number;
  readonly top?: number;
  /** 仅当宿主触摸值使用 backing pixel 时传入；微信 clientX/Y 保持 CSS px。 */
  readonly scaleX?: number;
  readonly scaleY?: number;
}

export interface CanvasTouchPoint extends CanvasPoint { readonly identifier: number }

export function canvasPointFromTouch(
  event: CanvasTouchEventLike | CanvasTouchLike,
  bounds: CanvasTouchBounds = {},
): CanvasTouchPoint | null {
  const wrapped = event as CanvasTouchEventLike;
  const direct = event as CanvasTouchLike;
  const touch = wrapped.changedTouches?.[0] ?? wrapped.touches?.[0] ?? direct;
  const rawX = touch.clientX ?? touch.pageX ?? touch.x;
  const rawY = touch.clientY ?? touch.pageY ?? touch.y;
  if (typeof rawX !== 'number' || typeof rawY !== 'number' ||
      !Number.isFinite(rawX) || !Number.isFinite(rawY)) return null;
  const scaleX = bounds.scaleX !== undefined && bounds.scaleX > 0 ? bounds.scaleX : 1;
  const scaleY = bounds.scaleY !== undefined && bounds.scaleY > 0 ? bounds.scaleY : 1;
  return {
    x: (rawX - (bounds.left ?? 0)) / scaleX,
    y: (rawY - (bounds.top ?? 0)) / scaleY,
    identifier: touch.identifier ?? 0,
  };
}

export function createCanvasInput(options: CanvasInputOptions = {}): CanvasInputController {
  return new CanvasInputController(options);
}

/** 事件适配保持与 start/move/end 同一状态机，方便 Page 直接接 touch* 回调。 */
export function canvasInputStartFromTouch(
  controller: CanvasInputController,
  event: CanvasTouchEventLike,
  bounds?: CanvasTouchBounds,
): CanvasInputResult | null {
  const point = canvasPointFromTouch(event, bounds);
  return point === null ? null : controller.start(point, point.identifier);
}

export function canvasInputMoveFromTouch(
  controller: CanvasInputController,
  event: CanvasTouchEventLike,
  bounds?: CanvasTouchBounds,
): CanvasInputResult | null {
  const point = canvasPointFromTouch(event, bounds);
  return point === null ? null : controller.move(point, point.identifier);
}

export function canvasInputEndFromTouch(
  controller: CanvasInputController,
  event: CanvasTouchEventLike,
  bounds?: CanvasTouchBounds,
): CanvasInputResult | null {
  const point = canvasPointFromTouch(event, bounds);
  return point === null ? null : controller.end(point, point.identifier);
}

// StageHost 是 Canvas 节点尺寸、图片加载与 RAF 的唯一所有者。
// 页面/现有展示组件只负责持有宿主、传入 SceneFrame 并接收 card id 意图。

import {
  cardIdAtPoint,
  sceneFrameNeedsContinuousFrames,
  sceneImageSources,
  scenePixelSize,
  sceneTouchToPoint,
  withSceneTimestamp,
  withSceneViewport,
  type SceneFrame,
  type SceneTouchPoint,
} from './scene-frame';
import {
  Canvas2DRenderer,
  type Scene2DContext,
  type SceneRenderer,
} from './renderer';

export type StageHostSample =
  | {
      readonly kind: 'image';
      readonly source: string;
      readonly durationMs: number;
      readonly success: boolean;
      /** 仅失败项携带完整 src 诊断；与 onResourceIssue.message 一致。 */
      readonly error?: string;
    }
  | {
      readonly kind: 'frame';
      readonly timestamp: number;
      readonly durationMs: number;
    };

export interface StageHostResourceIssue {
  readonly source: string;
  readonly message: string;
}

export interface StageHostMetrics {
  readonly imageLoads: number;
  readonly imageFailures: number;
  readonly renderedFrames: number;
  readonly lastImageLoadMs: number;
  readonly lastFrameMs: number;
  readonly maxFrameMs: number;
}

export interface StageHostState {
  readonly running: boolean;
  readonly destroyed: boolean;
  readonly scheduled: boolean;
}

export type StageFrameHook = (frame: SceneFrame) => SceneFrame | null | undefined;

export interface StageHostOptions {
  readonly canvas: WechatMiniprogram.Canvas;
  readonly renderer?: SceneRenderer;
  readonly now?: () => number;
  readonly onCardTap?: (id: string) => void;
  readonly onSample?: (sample: StageHostSample) => void;
  /** 单图失败显式上报；其他成功位图仍继续进入同一缓存并参与绘制。 */
  readonly onResourceIssue?: (issue: StageHostResourceIssue) => void;
  /** RAF 推进 timestamp 后、绘制前重算 PetRig 等纯渲染 VM；宿主不解释其语义。 */
  readonly enrichFrame?: StageFrameHook;
  /** enrich 后清理终态/离盘视觉项，再参与连续帧判定。 */
  readonly cleanupFrame?: StageFrameHook;
  /** 生产连续帧判定之外的扩展（仅如 PetRig resolve 收尾）；异常按 false 兜底。 */
  readonly continuousExtra?: (frame: SceneFrame) => boolean;
}

/** 小程序 Page Canvas 提供节点 createImage；小游戏 wx.createCanvas 则使用全局 wx.createImage。 */
function createStageImage(canvas: WechatMiniprogram.Canvas): WechatMiniprogram.Image {
  const node = canvas as WechatMiniprogram.Canvas & {
    createImage?: () => WechatMiniprogram.Image;
  };
  if (typeof node.createImage === 'function') return node.createImage();
  if (typeof wx !== 'undefined') {
    const host = wx as unknown as { createImage?: () => WechatMiniprogram.Image };
    if (typeof host.createImage === 'function') return host.createImage();
  }
  throw new Error('canvas.createImage and wx.createImage unavailable');
}

interface StageAnimationFrameHost {
  requestAnimationFrame?: (callback: (timestamp: number) => void) => number;
  cancelAnimationFrame?: (requestId: number) => void;
}

/** 小游戏 wx.createCanvas 的 RAF 在全局；Page Canvas 节点则在节点自身。 */
function animationFrameHost(canvas: WechatMiniprogram.Canvas): Required<StageAnimationFrameHost> {
  const node = canvas as StageAnimationFrameHost;
  if (
    typeof node.requestAnimationFrame === 'function' &&
    typeof node.cancelAnimationFrame === 'function'
  ) return node as Required<StageAnimationFrameHost>;
  const host = globalThis as StageAnimationFrameHost;
  if (
    typeof host.requestAnimationFrame === 'function' &&
    typeof host.cancelAnimationFrame === 'function'
  ) return host as Required<StageAnimationFrameHost>;
  throw new Error('Canvas/global requestAnimationFrame unavailable');
}

interface MutableMetrics {
  imageLoads: number;
  imageFailures: number;
  renderedFrames: number;
  lastImageLoadMs: number;
  lastFrameMs: number;
  maxFrameMs: number;
}

export class StageHost {
  private readonly canvas: WechatMiniprogram.Canvas;
  private readonly context: Scene2DContext;
  private readonly renderer: SceneRenderer;
  private readonly now: () => number;
  private readonly onCardTap: ((id: string) => void) | undefined;
  private readonly onSample: ((sample: StageHostSample) => void) | undefined;
  private readonly onResourceIssue: ((issue: StageHostResourceIssue) => void) | undefined;
  private readonly enrichFrame: StageFrameHook | null;
  private readonly cleanupFrame: StageFrameHook | null;
  private readonly continuousExtra: ((frame: SceneFrame) => boolean) | null;
  private readonly images = new Map<string, WechatMiniprogram.Image>();
  private readonly pendingImages = new Map<string, Promise<WechatMiniprogram.Image>>();
  private readonly metrics: MutableMetrics = {
    imageLoads: 0,
    imageFailures: 0,
    renderedFrames: 0,
    lastImageLoadMs: 0,
    lastFrameMs: 0,
    maxFrameMs: 0,
  };

  private frame: SceneFrame | null = null;
  private frameRevision = 0;
  private resourceGeneration = 0;
  private rafGeneration = 0;
  private rafId: number | null = null;
  private running = false;
  private destroyed = false;

  constructor(options: StageHostOptions) {
    this.canvas = options.canvas;
    this.context = options.canvas.getContext('2d');
    this.renderer = options.renderer ?? new Canvas2DRenderer();
    this.now = options.now ?? (() => Date.now());
    this.onCardTap = options.onCardTap;
    this.onSample = options.onSample;
    this.onResourceIssue = options.onResourceIssue;
    this.enrichFrame = options.enrichFrame ?? null;
    this.cleanupFrame = options.cleanupFrame ?? null;
    this.continuousExtra = options.continuousExtra ?? null;
  }

  /** 静态帧只 preload + 画一次；连续帧是否启动完全由 SceneFrame 决定。 */
  async start(frame?: SceneFrame): Promise<void> {
    if (this.destroyed) return;
    const wasRunning = this.running;
    this.running = true;
    if (frame !== undefined) {
      await this.setFrame(frame);
      return;
    }
    if (this.frame !== null && !wasRunning) {
      await this.setFrame(this.frame);
      return;
    }
    this.syncSchedule();
  }

  /** 新帧先富化并进入命中/资源模型；资源到齐且仍是当前帧时才绘制/调度。 */
  async setFrame(frame: SceneFrame): Promise<void> {
    if (this.destroyed) return;
    const nextFrame = this.applyFrameCleanup(this.applyFrameEnrichment(frame));
    this.frame = nextFrame;
    const revision = ++this.frameRevision;
    await this.preloadImages(sceneImageSources(nextFrame));
    if (this.destroyed || revision !== this.frameRevision || !this.running) return;
    this.syncCanvasSize(nextFrame);
    this.renderFrame(nextFrame);
    this.syncSchedule();
  }

  async resize(width: number, height: number, dpr: number): Promise<void> {
    if (this.destroyed || this.frame === null) return;
    await this.setFrame(withSceneViewport(this.frame, width, height, dpr));
  }

  stop(): void {
    if (this.destroyed) return;
    this.running = false;
    this.cancelScheduledFrame();
  }

  resume(): void {
    if (this.destroyed || this.running) return;
    this.running = true;
    if (this.frame === null) return;
    this.frame = this.applyFrameCleanup(this.applyFrameEnrichment(this.frame));
    this.syncCanvasSize(this.frame);
    this.renderFrame(this.frame);
    this.syncSchedule();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.running = false;
    this.frameRevision += 1;
    this.resourceGeneration += 1;
    this.cancelScheduledFrame();
    this.frame = null;
    this.images.clear();
    this.pendingImages.clear();
  }

  cardIdAtTouch(touch: SceneTouchPoint): string | null {
    if (this.destroyed || this.frame === null) return null;
    const point = sceneTouchToPoint(touch, this.frame);
    return point === null ? null : cardIdAtPoint(this.frame, point);
  }

  /** 只回传用户意图，不检查/修改游戏规则；interactive 仍由页面裁决。 */
  handleTouch(touch: SceneTouchPoint): string | null {
    const id = this.cardIdAtTouch(touch);
    if (id !== null) this.onCardTap?.(id);
    return id;
  }

  getMetrics(): StageHostMetrics {
    return { ...this.metrics };
  }

  getState(): StageHostState {
    return {
      running: this.running,
      destroyed: this.destroyed,
      scheduled: this.rafId !== null,
    };
  }

  /** 资源异常后的诊断重绘仍使用原缓存；绝不以空 Map 抹掉已成功位图。 */
  renderCurrentFrame(): void {
    if (this.destroyed || this.frame === null) return;
    this.syncCanvasSize(this.frame);
    this.renderFrame(this.frame);
  }

  private syncCanvasSize(frame: SceneFrame): void {
    const pixels = scenePixelSize(frame);
    if (this.canvas.width !== pixels.width) this.canvas.width = pixels.width;
    if (this.canvas.height !== pixels.height) this.canvas.height = pixels.height;
  }

  private renderFrame(frame: SceneFrame): void {
    const startedAt = this.now();
    this.renderer.render(frame, this.context, this.images);
    const durationMs = Math.max(0, this.now() - startedAt);
    this.metrics.renderedFrames += 1;
    this.metrics.lastFrameMs = durationMs;
    this.metrics.maxFrameMs = Math.max(this.metrics.maxFrameMs, durationMs);
    this.onSample?.({ kind: 'frame', timestamp: frame.timestamp, durationMs });
  }

  /** 富化失败不拖垮宿主：按输入帧继续渲染，petRig 缺省仍由 Renderer 回退整图。 */
  private applyFrameEnrichment(frame: SceneFrame): SceneFrame {
    if (this.enrichFrame === null) return frame;
    try {
      return this.enrichFrame(frame) ?? frame;
    } catch {
      return frame;
    }
  }

  private applyFrameCleanup(frame: SceneFrame): SceneFrame {
    if (this.cleanupFrame === null) return frame;
    try {
      return this.cleanupFrame(frame) ?? frame;
    } catch {
      return frame;
    }
  }

  private needsContinuation(frame: SceneFrame): boolean {
    if (sceneFrameNeedsContinuousFrames(frame)) return true;
    if (this.continuousExtra === null) return false;
    try {
      return this.continuousExtra(frame) === true;
    } catch {
      return false;
    }
  }

  private cancelScheduledFrame(): void {
    this.rafGeneration += 1;
    if (this.rafId === null) return;
    const requestId = this.rafId;
    this.rafId = null;
    animationFrameHost(this.canvas).cancelAnimationFrame(requestId);
  }

  private syncSchedule(): void {
    const frame = this.frame;
    if (
      this.destroyed ||
      !this.running ||
      frame === null ||
      !this.needsContinuation(frame)
    ) {
      this.cancelScheduledFrame();
      return;
    }
    if (this.rafId !== null) return;
    const generation = this.rafGeneration;
    const requestId = animationFrameHost(this.canvas).requestAnimationFrame((_timestamp: number) => {
      if (generation !== this.rafGeneration || this.rafId !== requestId) return;
      this.rafId = null;
      const current = this.frame;
      if (
        this.destroyed ||
        !this.running ||
        current === null ||
        !this.needsContinuation(current)
      ) {
        return;
      }
      // 微信 RAF 回调可能是相对启动的 DOMHighResTimeStamp，而生产 SceneFrame 使用
      // Date.now() epoch；必须使用同一 now() 推进，否则翻面进度会永久停在 0。
      const advanced = withSceneTimestamp(current, this.now());
      this.frame = this.applyFrameCleanup(this.applyFrameEnrichment(advanced));
      // enrich/cleanup 可能恰好产出终态：仍绘制这一帧，再由 syncSchedule 自然停表。
      this.renderFrame(this.frame);
      this.syncSchedule();
    });
    this.rafId = requestId;
  }

  /**
   * 相同 src 的已加载/在途 Promise 都复用，因此并发 preload 也只 createImage 一次。
   * 每个 src 独立结算：单图失败只进入诊断，不阻止其他成功位图缓存与整帧绘制。
   */
  async preloadImages(sources: readonly string[]): Promise<void> {
    if (this.destroyed) return;
    const unique = [...new Set(sources.filter((source) => source !== ''))];
    // loadImage 已按 src 上报完整错误；allSettled 保证单图失败不拖垮同批成功位图。
    await Promise.allSettled(unique.map((source) => this.loadImage(source)));
  }

  private reportResourceIssue(source: string, message: string): void {
    try {
      this.onResourceIssue?.({ source, message });
    } catch {
      // 诊断回调不能阻断图片 Promise 结算，也不能改变玩法/渲染控制流。
    }
  }

  private loadImage(source: string): Promise<WechatMiniprogram.Image> {
    const loaded = this.images.get(source);
    if (loaded !== undefined) return Promise.resolve(loaded);
    const pending = this.pendingImages.get(source);
    if (pending !== undefined) return pending;

    const generation = this.resourceGeneration;
    const startedAt = this.now();
    let resolveLoad!: (image: WechatMiniprogram.Image) => void;
    let rejectLoad!: (reason: Error) => void;
    const promise = new Promise<WechatMiniprogram.Image>((resolve, reject) => {
      resolveLoad = resolve;
      rejectLoad = reject;
    });
    this.pendingImages.set(source, promise);

    const clearPending = (): void => {
      if (this.pendingImages.get(source) === promise) this.pendingImages.delete(source);
    };
    const sample = (success: boolean, error?: string): void => {
      const durationMs = Math.max(0, this.now() - startedAt);
      this.metrics.imageLoads += 1;
      this.metrics.lastImageLoadMs = durationMs;
      if (!success) this.metrics.imageFailures += 1;
      this.onSample?.({ kind: 'image', source, durationMs, success, ...(error === undefined ? {} : { error }) });
    };
    const stale = (): boolean => this.destroyed || generation !== this.resourceGeneration;

    try {
      const image = createStageImage(this.canvas);
      image.onload = () => {
        clearPending();
        if (stale()) {
          resolveLoad(image);
          return;
        }
        this.images.set(source, image);
        sample(true);
        resolveLoad(image);
      };
      image.onerror = (error: unknown) => {
        clearPending();
        const detail = error instanceof Error ? error.message : String(error);
        const failure = new Error(`Canvas image load failed: ${source}: ${detail}`);
        if (!stale()) {
          sample(false, failure.message);
          this.reportResourceIssue(source, failure.message);
        }
        rejectLoad(failure);
      };
      image.src = source;
    } catch (error) {
      clearPending();
      const detail = error instanceof Error ? error.message : String(error);
      const failure = new Error(`Canvas image creation failed: ${source}: ${detail}`);
      if (!stale()) {
        sample(false, failure.message);
        this.reportResourceIssue(source, failure.message);
      }
      rejectLoad(failure);
    }
    return promise;
  }
}

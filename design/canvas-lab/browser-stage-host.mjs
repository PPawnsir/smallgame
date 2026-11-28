// BrowserStageHost：StageHost（miniprogram/components/canvas-stage/stage-host.ts）
// 的浏览器同族底座，所有权边界完全一致——本模块是 Canvas 节点尺寸、图片加载与
// RAF 的唯一所有者；页面只负责持有宿主、传入 SceneFrame 并接收 card id 意图。
// 差异只在平台适配层：HTMLCanvasElement backing store、new Image() 预加载、
// window.requestAnimationFrame；Renderer 与 SceneFrame 全部复用真实编译产物。
// 平台钩子（createImage / requestFrame / cancelFrame / now）可注入，
// 供 fake canvas / fake RAF / fake Image 测试替换。

export class BrowserStageHost {
  /**
   * @param {object} options
   * @param {object} options.canvas HTMLCanvasElement（或同形 fake）：getContext/width/height。
   * @param {object} options.sceneFrame 真实编译 scene-frame 模块（sceneImageSources/cardIdAtPoint/…）。
   * @param {object} options.renderer 真实 SkillRenderer（或任意 SceneRenderer）实例。
   * @param {Function} [options.skillImageSources] 真实 skillRendererImageSources：技能层额外图片。
   * @param {Function} [options.createImage] 默认 () => new Image()。
   * @param {Function} [options.requestFrame] 默认 (cb) => window.requestAnimationFrame(cb)。
   * @param {Function} [options.cancelFrame] 默认 (id) => window.cancelAnimationFrame(id)。
   * @param {Function} [options.now] 默认 () => Date.now()。
   * @param {Function} [options.onCardTap]
   * @param {Function} [options.onSample]
   * @param {Function} [options.enrichFrame] 可选逐帧富化钩子：(frame) => frame。
   *   RAF 每步推进时间戳后、绘制前调用（resume 亦然）；PetRig 部件 VM 等纯函数
   *   时间轴在此按新 timestamp 重算，宿主不解释其语义、不持有其状态。
   * @param {Function} [options.continuousExtra] 可选连续帧扩展判定：(frame) => boolean。
   *   生产 sceneFrameNeedsContinuousFrames 之外，仍需连续 RAF 的 lab 侧输入
   *   （如 PetRig resolve 收尾演出）在此声明；与生产判定取或。
   */
  constructor(options) {
    if (options === null || typeof options !== 'object') throw new TypeError('BrowserStageHost requires options');
    const { canvas, sceneFrame, renderer } = options;
    if (canvas === undefined || typeof canvas.getContext !== 'function') {
      throw new TypeError('BrowserStageHost requires an HTMLCanvasElement-like canvas');
    }
    if (sceneFrame === undefined || typeof sceneFrame.sceneImageSources !== 'function') {
      throw new TypeError('BrowserStageHost requires the real compiled scene-frame module');
    }
    if (renderer === undefined || typeof renderer.render !== 'function') {
      throw new TypeError('BrowserStageHost requires a SceneRenderer instance (real SkillRenderer)');
    }
    this.canvas = canvas;
    this.context = canvas.getContext('2d');
    if (this.context === null || this.context === undefined) {
      throw new Error('BrowserStageHost: canvas 2d context unavailable');
    }
    this.sceneFrame = sceneFrame;
    this.renderer = renderer;
    this.skillImageSources = options.skillImageSources;
    this.createImage = options.createImage
      ?? (() => (typeof Image === 'function' ? new Image() : null));
    const requestFrame = options.requestFrame
      ?? ((callback) => window.requestAnimationFrame(callback));
    const cancelFrame = options.cancelFrame
      ?? ((id) => window.cancelAnimationFrame(id));
    this.requestFrame = requestFrame;
    this.cancelFrame = cancelFrame;
    this.now = options.now ?? (() => Date.now());
    this.onCardTap = options.onCardTap;
    this.onSample = options.onSample;
    this.enrichFrame = typeof options.enrichFrame === 'function' ? options.enrichFrame : null;
    this.continuousExtra = typeof options.continuousExtra === 'function' ? options.continuousExtra : null;

    this.images = new Map();
    this.pendingImages = new Map();
    this.metrics = {
      imageLoads: 0,
      imageFailures: 0,
      renderedFrames: 0,
      lastImageLoadMs: 0,
      lastFrameMs: 0,
      maxFrameMs: 0,
    };

    this.frame = null;
    this.frameRevision = 0;
    this.resourceGeneration = 0;
    this.rafGeneration = 0;
    this.rafId = null;
    this.running = false;
    this.destroyed = false;
    // 翻面视觉层：cardId -> { cardId, startFace, startedAt, durationMs }。
    // startedAt 与 frame.timestamp 同一时钟；本层只描述渲染，不读不改 GameState。
    this.cardFlips = new Map();
  }

  /** 静态帧只 preload + 画一次；连续帧是否启动完全由 SceneFrame 决定。 */
  async start(frame) {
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

  /** 新帧先进命中模型；资源到齐且仍是当前帧时才绘制/调度。 */
  async setFrame(frame) {
    if (this.destroyed) return;
    // 翻面条目由前后帧 faceUp 差异推导（生成/更新/清理），随帧注入渲染层。
    const previous = this.frame;
    const merged = this.syncCardFlips(previous, frame);
    this.frame = merged;
    const revision = ++this.frameRevision;
    await this.preloadImages(this.frameImageSources(merged));
    if (this.destroyed || revision !== this.frameRevision || !this.running) return;
    this.syncCanvasSize(merged);
    this.renderFrame(merged);
    this.syncSchedule();
  }

  async resize(width, height, dpr) {
    if (this.destroyed || this.frame === null) return;
    await this.setFrame(this.sceneFrame.withSceneViewport(this.frame, width, height, dpr));
  }

  stop() {
    if (this.destroyed) return;
    this.running = false;
    this.cancelScheduledFrame();
  }

  resume() {
    if (this.destroyed || this.running) return;
    this.running = true;
    if (this.frame === null) return;
    this.frame = this.applyFrameEnrichment(this.frame);
    this.syncCanvasSize(this.frame);
    this.renderFrame(this.frame);
    this.syncSchedule();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.running = false;
    this.frameRevision += 1;
    this.resourceGeneration += 1;
    this.cancelScheduledFrame();
    this.frame = null;
    this.cardFlips.clear();
    this.images.clear();
    this.pendingImages.clear();
  }

  /** 逻辑坐标命中：触摸点始终按 CSS 逻辑 px 判定，与 backing store DPR 无关。 */
  cardIdAtTouch(touch) {
    if (this.destroyed || this.frame === null) return null;
    const point = this.sceneFrame.sceneTouchToPoint(touch, this.frame);
    return point === null ? null : this.sceneFrame.cardIdAtPoint(this.frame, point);
  }

  /** 只回传用户意图，不检查/修改游戏规则；interactive 仍由页面裁决。 */
  handleTouch(touch) {
    const id = this.cardIdAtTouch(touch);
    if (id !== null) this.onCardTap?.(id);
    return id;
  }

  getMetrics() {
    return { ...this.metrics };
  }

  getState() {
    return {
      running: this.running,
      destroyed: this.destroyed,
      scheduled: this.rafId !== null,
    };
  }

  /** 场景卡面/宠物图 + 技能层（蒲瞳分镜等）额外资源，入口统一去重。 */
  frameImageSources(frame) {
    const sources = [...this.sceneFrame.sceneImageSources(frame)];
    const extra = this.skillImageSources ? this.skillImageSources(frame) : [];
    const seen = new Set(sources);
    for (const source of extra) {
      if (source !== '' && !seen.has(source)) {
        seen.add(source);
        sources.push(source);
      }
    }
    return sources;
  }

  /** 相同 src 的已加载/在途 Promise 都复用，因此并发 preload 也只建一个 Image。 */
  async preloadImages(sources) {
    if (this.destroyed) return;
    const unique = [...new Set(sources.filter((source) => source !== ''))];
    await Promise.all(unique.map((source) => this.loadImage(source)));
  }

  loadImage(source) {
    const loaded = this.images.get(source);
    if (loaded !== undefined) return Promise.resolve(loaded);
    const pending = this.pendingImages.get(source);
    if (pending !== undefined) return pending;

    const generation = this.resourceGeneration;
    const startedAt = this.now();
    let resolveLoad;
    let rejectLoad;
    const promise = new Promise((resolve, reject) => {
      resolveLoad = resolve;
      rejectLoad = reject;
    });
    this.pendingImages.set(source, promise);

    const clearPending = () => {
      if (this.pendingImages.get(source) === promise) this.pendingImages.delete(source);
    };
    const sample = (success) => {
      const durationMs = Math.max(0, this.now() - startedAt);
      this.metrics.imageLoads += 1;
      this.metrics.lastImageLoadMs = durationMs;
      if (!success) this.metrics.imageFailures += 1;
      this.onSample?.({ kind: 'image', source, durationMs, success });
    };
    const stale = () => this.destroyed || generation !== this.resourceGeneration;

    try {
      const image = this.createImage();
      if (image === null || image === undefined) throw new Error('Image constructor unavailable');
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
      image.onerror = (error) => {
        clearPending();
        if (!stale()) sample(false);
        const detail = error instanceof Error ? error.message : String(error);
        rejectLoad(new Error(`Canvas image load failed: ${source}: ${detail}`));
      };
      image.src = source;
    } catch (error) {
      clearPending();
      if (!stale()) sample(false);
      const detail = error instanceof Error ? error.message : String(error);
      rejectLoad(new Error(`Canvas image creation failed: ${source}: ${detail}`));
    }
    return promise;
  }

  /** backing store 像素 = 逻辑尺寸 × DPR（唯一写入 canvas.width/height 的地方）。 */
  syncCanvasSize(frame) {
    const pixels = this.sceneFrame.scenePixelSize(frame);
    if (this.canvas.width !== pixels.width) this.canvas.width = pixels.width;
    if (this.canvas.height !== pixels.height) this.canvas.height = pixels.height;
  }

  renderFrame(frame) {
    const startedAt = this.now();
    this.renderer.render(frame, this.context, this.images);
    const durationMs = Math.max(0, this.now() - startedAt);
    this.metrics.renderedFrames += 1;
    this.metrics.lastFrameMs = durationMs;
    this.metrics.maxFrameMs = Math.max(this.metrics.maxFrameMs, durationMs);
    this.onSample?.({ kind: 'frame', timestamp: frame.timestamp, durationMs });
  }

  /** lab 侧逐帧富化（PetRig 部件 VM 等）：无钩子或异常时原帧直通。 */
  applyFrameEnrichment(frame) {
    if (this.enrichFrame === null) return frame;
    try {
      const enriched = this.enrichFrame(frame);
      return enriched === null || enriched === undefined ? frame : enriched;
    } catch {
      // 富化失败不拖垮渲染：按原帧绘制（渲染器对 petRig 缺省回退整图）。
      return frame;
    }
  }

  /** 连续帧判定：生产语义 || lab 侧扩展（如 PetRig resolve 收尾演出）。 */
  needsContinuation(frame) {
    if (this.sceneFrame.sceneFrameNeedsContinuousFrames(frame)) return true;
    if (this.continuousExtra === null) return false;
    try {
      return this.continuousExtra(frame) === true;
    } catch {
      return false;
    }
  }

  cancelScheduledFrame() {
    this.rafGeneration += 1;
    if (this.rafId === null) return;
    const requestId = this.rafId;
    this.rafId = null;
    this.cancelFrame(requestId);
  }

  // ==================== 翻面视觉层（纯渲染，不碰 GameState/配对规则） ====================

  /** 帧内卡片 id -> faceUp 快照。 */
  frameCardFaces(frame) {
    const faces = new Map();
    const cards = frame !== null && typeof frame === 'object' && frame.board !== null
      && typeof frame.board === 'object' && Array.isArray(frame.board.cards)
      ? frame.board.cards
      : [];
    for (const card of cards) {
      if (card !== null && typeof card === 'object' && typeof card.id === 'string') {
        faces.set(card.id, card.faceUp === true);
      }
    }
    return faces;
  }

  /** 翻面时长：非法值回落到共享常量（与 cards/motion.js FLIP.durationMs 一致）。 */
  cardFlipDurationMs(entry) {
    const fallback = this.sceneFrame.SCENE_CARD_FLIP_DURATION_MS ?? 520;
    return Number.isFinite(entry.durationMs) && entry.durationMs > 0 ? entry.durationMs : fallback;
  }

  /**
   * 比较前后 frame 的同 id faceUp 变化，生成/更新/清理翻面条目并写回新帧：
   * - back↔front、失配盖回、预览结束（全盘翻回）都由同一差异规则覆盖；
   * - 重开/换局（新预览盘）与销毁不继承旧动画；
   * - 减少动态清除条目：换面立即落终态；
   * - startedAt 取新帧时间戳（与 frame.timestamp 同钟），不另行取 Date.now。
   */
  syncCardFlips(previousFrame, nextFrame) {
    const durationMs = this.cardFlipDurationMs({});
    if (nextFrame.reducedMotion === true) {
      this.cardFlips.clear();
      return { ...nextFrame, cardFlips: [] };
    }
    const nextFaces = this.frameCardFaces(nextFrame);
    // 重开/换局：全新预览盘（preview 卡）不继承也不生成翻面动画。
    let freshDeal = false;
    for (const card of nextFrame.board?.cards ?? []) {
      if (card?.preview === true) {
        freshDeal = true;
        break;
      }
    }
    if (freshDeal) {
      this.cardFlips.clear();
      return { ...nextFrame, cardFlips: [] };
    }
    if (previousFrame !== null && previousFrame !== undefined) {
      const previousFaces = this.frameCardFaces(previousFrame);
      for (const [id, faceUp] of nextFaces) {
        if (previousFaces.has(id) && previousFaces.get(id) !== faceUp) {
          // 同卡再次翻转（含反向）：整条替换，startFace = 变化前的面。
          this.cardFlips.set(id, {
            cardId: id,
            startFace: previousFaces.get(id) ? 'front' : 'back',
            startedAt: nextFrame.timestamp,
            durationMs,
          });
        }
      }
    }
    this.pruneCardFlips(nextFaces, nextFrame.timestamp);
    return { ...nextFrame, cardFlips: [...this.cardFlips.values()] };
  }

  /** RAF 步进后维护条目：清理已完成/离盘项并把最新条目写回帧。 */
  retainCardFlips(frame) {
    this.pruneCardFlips(this.frameCardFaces(frame), frame.timestamp);
    return { ...frame, cardFlips: [...this.cardFlips.values()] };
  }

  /** 条目清理：卡不在盘上，或时间戳已越过 startedAt + duration（终态）。 */
  pruneCardFlips(faces, timestamp) {
    for (const [id, entry] of [...this.cardFlips]) {
      if (!faces.has(id) || timestamp >= entry.startedAt + this.cardFlipDurationMs(entry)) {
        this.cardFlips.delete(id);
      }
    }
  }

  /** 唯一 RAF 纪律：任一时刻至多一个在途回调；世代号不匹配的旧回调直接丢弃。 */
  syncSchedule() {
    const frame = this.frame;
    if (this.destroyed || !this.running || frame === null || !this.needsContinuation(frame)) {
      this.cancelScheduledFrame();
      return;
    }
    if (this.rafId !== null) return;
    const generation = this.rafGeneration;
    const requestId = this.requestFrame((timestamp) => {
      if (generation !== this.rafGeneration || this.rafId !== requestId) return;
      this.rafId = null;
      const current = this.frame;
      if (this.destroyed || !this.running || current === null || !this.needsContinuation(current)) {
        return;
      }
      let next = this.sceneFrame.withSceneTimestamp(current, timestamp);
      next = this.applyFrameEnrichment(next);
      if (this.cardFlips.size > 0) {
        next = this.retainCardFlips(next);
      }
      this.frame = next;
      if (!this.needsContinuation(next)) {
        // 翻面/PetRig 收尾刚好走完：渲染终态帧一次，随后自然停表（不再重排）。
        this.renderFrame(next);
        return;
      }
      this.renderFrame(next);
      this.syncSchedule();
    });
    this.rafId = requestId;
  }
}

export default BrowserStageHost;

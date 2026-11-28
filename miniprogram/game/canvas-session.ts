// 首页生产 Canvas 表现适配器：只把页面已有的真实状态快照转成 SceneFrame 与触摸意图。
// GameState、selectCard、配对、能量、步数、奖励、计时与技能 phase 仍全部由首页拥有；
// 本模块不 import Canvas Lab，不创建业务定时器，也不调用任何游戏规则函数。

import {
  StageHost,
  type StageHostMetrics,
} from '../components/canvas-stage/stage-host';
import {
  SkillRenderer,
  skillRendererImageSources,
} from '../components/canvas-stage/skill-renderer';
import type { SceneRenderer } from '../components/canvas-stage/renderer';
import {
  createProductionFrameDriver,
  type ProductionFrameDriver,
} from '../components/canvas-stage/production-frame-driver';
import {
  buildSceneFrame,
  cardIdAtPoint,
  cardRectAt,
  createSceneDirectionOverlay,
  footprintStableIdAtPoint,
  sceneTouchToPoint,
  type SceneFrame,
  type SceneTouchPoint,
} from '../components/canvas-stage/scene-frame';
import {
  buildCompanionGuide,
  buildMemoryBoard,
} from '../components/shared/view-models';
import {
  getSkillPresentation,
  type SkillPhase,
} from '../components/shared/skill-presentation';
import {
  createFootprintSession,
  type FootprintSession,
  type FootprintSessionState,
} from '../utils/footprints';
import type {
  DirectionPetSkillEffect,
  GameState,
  PetSkillEffect,
} from '../utils/game';
import type { PetId, PetMeta } from '../utils/pets';
import { PET_IMAGE_MAP } from '../assets/manifest';
import type { GameLayout } from '../utils/mobile-layout';
import {
  PET_RIG_ON_DEMAND_LOADS,
  type PetRigOnDemandLoad,
} from '../utils/pet-rig-assets';

/** 图鉴/营地可能展示任意三宠；启动时即预热，StageHost 按 src 复用已加载与在途请求。 */
const PET_THUMBNAIL_IMAGE_SOURCES: readonly string[] = Object.values(PET_IMAGE_MAP);

export interface CanvasSessionFrameInput {
  readonly game: GameState;
  readonly petMeta: PetMeta;
  readonly phase: SkillPhase;
  readonly epoch: number;
  readonly layout: GameLayout;
  readonly width?: number;
  readonly height?: number;
  readonly dpr?: number;
  readonly reducedMotion?: boolean;
  readonly timestamp?: number;
  readonly scene?: string;
  readonly ambientMotion?: boolean;
}

export type CanvasFootprintAction = 'track' | 'exclude' | 'clear';

export type CanvasSessionIntent =
  | {
      readonly type: 'cardTap';
      readonly cardId: string;
      /** 仅作页面接线提示；是否真正改态仍由原 onCardTap/selectCard 决定。 */
      readonly secondCard: boolean;
    }
  | {
      readonly type: 'footprint';
      readonly stableId: string;
      readonly action: CanvasFootprintAction;
    };

export interface CanvasSessionOptions {
  readonly renderer?: SceneRenderer;
  readonly now?: () => number;
  readonly frameDriver?: ProductionFrameDriver;
  readonly onCardTap?: (cardId: string) => void;
  readonly onFootprintIntent?: (stableId: string, action: CanvasFootprintAction) => void;
  readonly onIntent?: (intent: CanvasSessionIntent) => void;
  readonly onError?: (message: string) => void;
  /** 可选微信分包准备钩子；atlas 路径仍只取生产资源清单，图片 I/O 归 StageHost。 */
  readonly prepareAtlas?: (load: PetRigOnDemandLoad) => void | Promise<void>;
}

export interface CanvasSessionSnapshot {
  readonly attached: boolean;
  readonly started: boolean;
  readonly running: boolean;
  readonly hidden: boolean;
  readonly stopped: boolean;
  readonly destroyed: boolean;
  readonly scheduled: boolean;
  readonly epoch: number | null;
  readonly footprint: FootprintSessionState | null;
}

interface ActiveFootprint {
  readonly session: FootprintSession;
  readonly sourceEffect: DirectionPetSkillEffect;
  readonly epoch: number;
  readonly petId: PetId;
  readonly level: number | null;
  lastTimestamp: number | null;
  lastSelectedCount: number;
  secondCardSeen: boolean;
}

const EMPTY_METRICS: StageHostMetrics = {
  imageLoads: 0,
  imageFailures: 0,
  renderedFrames: 0,
  lastImageLoadMs: 0,
  lastFrameMs: 0,
  maxFrameMs: 0,
};

export class CanvasSession {
  private readonly renderer: SceneRenderer;
  private readonly now: () => number;
  private readonly driver: ProductionFrameDriver;
  private readonly onCardTap: (cardId: string) => void;
  private readonly onFootprintIntent: (stableId: string, action: CanvasFootprintAction) => void;
  private readonly onIntent: (intent: CanvasSessionIntent) => void;
  private readonly onError: (message: string) => void;
  private readonly prepareAtlas: ((load: PetRigOnDemandLoad) => void | Promise<void>) | null;
  private readonly atlasPreparations = new Map<PetId, Promise<void>>();
  /** 分包未就绪的宠物不得继续走 atlas；成功重试后才恢复 PetRig 富路径。 */
  private readonly unavailableAtlasPets = new Set<PetId>();

  private stage: StageHost | null = null;
  private currentFrame: SceneFrame | null = null;
  private footprint: ActiveFootprint | null = null;
  private epoch: number | null = null;
  private petId: PetId | null = null;
  private level: number | null = null;
  private frameRevision = 0;
  private resourceGeneration = 0;
  private hostStarted = false;
  private started = false;
  private stopped = false;
  private hidden = false;
  private destroyed = false;

  constructor(options: CanvasSessionOptions = {}) {
    this.renderer = options.renderer ?? new SkillRenderer();
    this.now = options.now ?? Date.now;
    this.driver = options.frameDriver ?? createProductionFrameDriver();
    this.onCardTap = options.onCardTap ?? (() => undefined);
    this.onFootprintIntent = options.onFootprintIntent ?? (() => undefined);
    this.onIntent = options.onIntent ?? (() => undefined);
    this.onError = options.onError ?? (() => undefined);
    this.prepareAtlas = options.prepareAtlas ?? null;
  }

  /** attach 可重复换 Canvas：旧宿主与在途资源先失效，旧 RAF 回调不能再绘制。 */
  async attach(canvas: WechatMiniprogram.Canvas): Promise<void> {
    if (this.destroyed) return;
    this.resourceGeneration += 1;
    this.frameRevision += 1;
    this.stage?.destroy();
    this.hostStarted = false;
    const stage = new StageHost({
      canvas,
      renderer: this.renderer,
      now: this.now,
      onResourceIssue: (issue) => this.onError(issue.message),
      enrichFrame: (frame) => this.enrichRuntimeFrame(frame),
      cleanupFrame: (frame) => this.cleanupRuntimeFrame(frame),
      continuousExtra: (frame) => this.needsExtraFrames(frame),
    });
    this.stage = stage;
    await this.syncFrame();
  }

  async start(input?: CanvasSessionFrameInput): Promise<void> {
    if (this.destroyed) return;
    this.started = true;
    this.stopped = false;
    if (input !== undefined) this.updateInput(input);
    await this.syncFrame(this.hostStarted);
  }

  /** 页面每次 syncGame/layout 后传入新快照；不在本层保存或修改 GameState。 */
  async setFrame(input: CanvasSessionFrameInput): Promise<void> {
    if (this.destroyed) return;
    this.updateInput(input);
    await this.syncFrame();
  }

  stop(): void {
    if (this.destroyed) return;
    this.stopped = true;
    this.invalidateAsync();
    this.stage?.stop();
  }

  async resume(): Promise<void> {
    if (this.destroyed || this.hidden || !this.started) return;
    this.stopped = false;
    this.refreshTimestamp();
    await this.syncFrame(true);
  }

  onHide(): void {
    if (this.destroyed || this.hidden) return;
    this.hidden = true;
    this.invalidateAsync();
    this.stage?.stop();
  }

  async onShow(): Promise<void> {
    if (this.destroyed) return;
    this.hidden = false;
    if (!this.started || this.stopped) return;
    this.refreshTimestamp();
    await this.syncFrame(true);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.invalidateAsync();
    this.clearFootprint();
    this.driver.reset();
    this.stage?.destroy();
    this.stage = null;
    this.currentFrame = null;
    this.atlasPreparations.clear();
    this.unavailableAtlasPets.clear();
    this.started = false;
    this.stopped = true;
    this.hostStarted = false;
  }

  getCurrentFrame(): SceneFrame | null {
    return this.currentFrame;
  }

  getFootprintState(): FootprintSessionState | null {
    return this.footprint?.session.getState() ?? null;
  }

  getMetrics(): StageHostMetrics {
    return this.stage?.getMetrics() ?? { ...EMPTY_METRICS };
  }

  /** 诊断重绘与正常帧共享 StageHost 原图缓存，不能另造空资源表。 */
  renderCurrentFrame(): void {
    this.stage?.renderCurrentFrame();
  }

  getState(): CanvasSessionSnapshot {
    const stage = this.stage?.getState();
    return {
      attached: this.stage !== null,
      started: this.started,
      running: stage?.running === true && !this.hidden && !this.stopped,
      hidden: this.hidden,
      stopped: this.stopped,
      destroyed: this.destroyed,
      scheduled: stage?.scheduled === true,
      epoch: this.epoch,
      footprint: this.getFootprintState(),
    };
  }

  /** 揭示前点中足迹只发 stableId 表现意图；揭示后同位置一律回落普通 cardTap。 */
  handleTouch(touch: SceneTouchPoint): CanvasSessionIntent | null {
    const frame = this.currentFrame;
    if (
      this.destroyed || this.hidden || this.stopped || !this.started ||
      this.stage === null || frame === null
    ) return null;
    const point = sceneTouchToPoint(touch, frame);
    if (point === null) return null;
    const active = this.footprint;
    if (active !== null && !active.session.getState().revealed) {
      const stableId = footprintStableIdAtPoint(frame, point);
      if (stableId !== null) return this.cycleFootprint(active, stableId);
    }
    const cardId = cardIdAtPoint(frame, point);
    if (cardId === null) return null;
    const intent: CanvasSessionIntent = {
      type: 'cardTap',
      cardId,
      secondCard: active !== null && active.lastSelectedCount === 1,
    };
    this.onIntent(intent);
    // 不解释配对、不翻牌、不扣资源；首页原 onCardTap 是唯一规则入口。
    this.onCardTap(cardId);
    return intent;
  }

  /** 供 Page 在 Canvas 局部触摸坐标之外复用时计算命中；仍只返回公开 id。 */
  cardIdAt(touch: SceneTouchPoint): string | null {
    const frame = this.currentFrame;
    if (this.destroyed || frame === null) return null;
    const point = sceneTouchToPoint(touch, frame);
    return point === null ? null : cardIdAtPoint(frame, point);
  }

  private cycleFootprint(active: ActiveFootprint, stableId: string): CanvasSessionIntent | null {
    const path = active.session.getState().paths.find((entry) => entry.stableId === stableId);
    if (path === undefined) return null;
    let action: CanvasFootprintAction = 'track';
    if (path.tracked) {
      active.session.exclude(stableId);
      action = 'exclude';
    } else if (path.excluded) {
      active.session.unexclude(stableId);
      action = 'clear';
    } else {
      active.session.track(stableId);
    }
    const intent: CanvasSessionIntent = { type: 'footprint', stableId, action };
    this.refreshFootprintOverlay();
    this.onIntent(intent);
    this.onFootprintIntent(stableId, action);
    void this.syncFrame();
    return intent;
  }

  private updateInput(input: CanvasSessionFrameInput): void {
    const petId = input.petMeta.activePetId;
    const level = input.game.level;
    const runChanged = (this.epoch !== null && this.epoch !== input.epoch) ||
      (this.petId !== null && this.petId !== petId) ||
      (this.level !== null && this.level !== level);
    if (runChanged) {
      this.clearFootprint();
      // epoch 同时也交给 driver.setFrame；换关/换宠即使调用方漏换 epoch 也不留旧演出。
      this.driver.reset();
      this.invalidateAsync();
    }
    this.epoch = input.epoch;
    this.petId = petId;
    this.level = level;
    this.reconcileFootprint(input);
    const timestamp = input.timestamp ?? this.now();
    const realEffect = input.game.skillEffect;
    const effect = this.frameEffect(realEffect);
    const board = buildMemoryBoard(input.game, input.layout, input.phase);
    const pet = buildCompanionGuide(input.game, input.layout, input.petMeta, input.phase);
    const base = buildSceneFrame({
      board,
      pet,
      layout: input.layout,
      phase: input.phase,
      effect,
      directionOverlay: this.footprint === null ? undefined : createSceneDirectionOverlay(
        this.footprint.session.getVM(), this.footprint.session.getState(), input.reducedMotion === true,
      ),
      width: input.width,
      height: input.height,
      dpr: input.dpr,
      reducedMotion: input.reducedMotion,
      timestamp,
      scene: input.scene,
      ambientMotion: input.ambientMotion,
    });
    const driven = this.driver.setFrame(base, input.epoch);
    // direction-renderer 的 idle 不绘制技能层；展示会话在首页 effect 清场后短暂以
    // resolve 外观保留 overlay。driver 已观察真实 idle，因此这不会延长 PetRig/RAF。
    const phase = this.footprint !== null && input.phase === 'idle' ? 'resolve' : input.phase;
    this.currentFrame = this.enrichRuntimeFrame({
      ...driven,
      skill: { ...driven.skill, phase },
    });
  }

  private reconcileFootprint(input: CanvasSessionFrameInput): void {
    const effect = input.game.skillEffect;
    const active = this.footprint;
    if (active !== null) {
      const effectReplaced = effect?.kind === 'direction' && effect !== active.sourceEffect;
      if (input.game.status !== 'playing' || effectReplaced) {
        this.clearFootprint();
      } else {
        const selectedCount = input.game.selectedIds.length;
        if (selectedCount >= 2) active.secondCardSeen = true;
        active.lastSelectedCount = selectedCount;
        // 配对立即清 selectedIds，失配则在真实 700ms resolver 后清空；二者都自然退场。
        if (selectedCount === 0 && (active.secondCardSeen || active.session.getState().revealed)) {
          this.clearFootprint();
        }
      }
    }
    if (this.footprint !== null || effect?.kind !== 'direction') return;
    const vm = effect.footprints;
    const truth = effect.footprintTruth;
    const anchor = input.game.cards.find((card) => card.id === effect.anchorId);
    if (
      vm === undefined || truth === undefined || anchor === undefined ||
      input.petMeta.activePetId !== 'dou-hao-wei' || input.game.status !== 'playing'
    ) return;
    const presentation = getSkillPresentation('dou-hao-wei', input.phase);
    const session = createFootprintSession({
      level: vm.level,
      seed: vm.seed,
      selectedCard: anchor,
      direction: effect.direction,
      partnerCardId: truth.partnerCardId,
      cards: input.game.cards,
      durationMs: presentation.resolveAfterMs,
      reducedMotion: input.reducedMotion === true,
    });
    this.footprint = {
      session,
      sourceEffect: effect,
      epoch: input.epoch,
      petId: 'dou-hao-wei',
      level: input.game.level,
      lastTimestamp: null,
      lastSelectedCount: input.game.selectedIds.length,
      secondCardSeen: false,
    };
  }

  private frameEffect(realEffect: PetSkillEffect | null): PetSkillEffect | null {
    const direction = realEffect?.kind === 'direction'
      ? realEffect
      : this.footprint?.sourceEffect ?? null;
    if (direction === null) return realEffect;
    // 真相只留在私有 FootprintSession；公开 SceneFrame/effect 永不携带 footprintTruth。
    return { ...direction, footprintTruth: undefined };
  }

  private clearFootprint(): void {
    this.footprint = null;
  }

  private enrichRuntimeFrame(frame: SceneFrame): SceneFrame {
    let next = this.driver.enrichFrame(frame);
    const rigPetId = next.petRig?.petId as PetId | undefined;
    if (rigPetId !== undefined && this.unavailableAtlasPets.has(rigPetId)) {
      // 分包失败是显式降级，不继续请求 atlas，也不把整图回退记作 PetRig 成功。
      next = { ...next, petRig: null };
    }
    const active = this.footprint;
    if (active !== null) {
      active.session.setReduced(next.reducedMotion);
      const timestamp = next.timestamp;
      if (active.lastTimestamp === null || timestamp < active.lastTimestamp) {
        active.lastTimestamp = timestamp;
      } else if (timestamp > active.lastTimestamp) {
        active.session.advance(timestamp - active.lastTimestamp);
        active.lastTimestamp = timestamp;
      }
      next = {
        ...next,
        directionOverlay: createSceneDirectionOverlay(
          active.session.getVM(), active.session.getState(), next.reducedMotion,
        ),
      };
    }
    if (!this.destroyed) this.currentFrame = next;
    return next;
  }

  private cleanupRuntimeFrame(frame: SceneFrame): SceneFrame {
    const next = this.driver.cleanupFrame(frame);
    if (!this.destroyed) this.currentFrame = next;
    return next;
  }

  private needsExtraFrames(frame: SceneFrame): boolean {
    if (this.driver.continuousExtra(frame)) return true;
    const active = this.footprint;
    return active !== null && !frame.reducedMotion && !active.session.getState().revealed;
  }

  private refreshFootprintOverlay(): void {
    const frame = this.currentFrame;
    const active = this.footprint;
    if (frame === null || active === null) return;
    this.currentFrame = {
      ...frame,
      directionOverlay: createSceneDirectionOverlay(
        active.session.getVM(), active.session.getState(), frame.reducedMotion,
      ),
    };
  }

  private refreshTimestamp(): void {
    const frame = this.currentFrame;
    if (frame === null) return;
    this.currentFrame = this.enrichRuntimeFrame({ ...frame, timestamp: this.now() });
  }

  private invalidateAsync(): void {
    this.frameRevision += 1;
    this.resourceGeneration += 1;
  }

  private async syncFrame(resumeAfter: boolean = false): Promise<void> {
    const stage = this.stage;
    const frame = this.currentFrame;
    if (
      this.destroyed || this.hidden || this.stopped || !this.started ||
      stage === null || frame === null
    ) return;
    const revision = ++this.frameRevision;
    const generation = this.resourceGeneration;
    const current = (): boolean => !this.destroyed && !this.hidden && !this.stopped &&
      this.started && this.stage === stage && this.frameRevision === revision &&
      this.resourceGeneration === generation;
    let nextFrame = frame;
    const petId = frame.pet.hasPet ? frame.pet.petId as PetId : null;
    try {
      await this.prepareFrameAtlas(frame);
      if (!current()) return;
      if (petId !== null) this.unavailableAtlasPets.delete(petId);
      nextFrame = this.enrichRuntimeFrame(frame);
    } catch (error) {
      if (!current()) return;
      // 分包失败只屏蔽该宠 atlas；缩略图、牌面与技能图仍按原 src 预载和复用。
      if (petId !== null) this.unavailableAtlasPets.add(petId);
      nextFrame = this.enrichRuntimeFrame(frame);
      this.onError(error instanceof Error ? error.message : String(error));
    }
    try {
      // StageHost.setFrame 继续统一预载 sceneImageSources（含牌面/当前宠物/可用 atlas）；
      // 这里只补会话级三宠缩略图与既有技能层图源，所有 src 仍由宿主去重。
      await stage.preloadImages([
        ...PET_THUMBNAIL_IMAGE_SOURCES,
        ...skillRendererImageSources(nextFrame),
      ]);
      if (!current()) return;
      const firstStart = !this.hostStarted;
      if (firstStart) await stage.start(nextFrame);
      else await stage.setFrame(nextFrame);
      if (!current()) return;
      if (firstStart) this.hostStarted = true;
      // stop/onHide 后先让最新帧完成资源预载，再恢复唯一 RAF；绝不复活隐藏前旧回调。
      if (resumeAfter) stage.resume();
    } catch (error) {
      if (current()) this.onError(error instanceof Error ? error.message : String(error));
    }
  }

  private async prepareFrameAtlas(frame: SceneFrame): Promise<void> {
    if (this.prepareAtlas === null || !frame.pet.hasPet) return;
    const petId = frame.pet.petId as PetId;
    const load = PET_RIG_ON_DEMAND_LOADS.find((entry) => entry.petId === petId);
    if (load === undefined) return;
    let pending = this.atlasPreparations.get(petId);
    if (pending === undefined) {
      const prepare = this.prepareAtlas;
      pending = Promise.resolve().then(() => prepare(load));
      this.atlasPreparations.set(petId, pending);
      try {
        await pending;
      } catch (error) {
        if (this.atlasPreparations.get(petId) === pending) this.atlasPreparations.delete(petId);
        throw error;
      }
      return;
    }
    await pending;
  }
}

/** 由足迹公开 cell 计算触摸点，测试/页面辅助命中不接触 truth。 */
export function canvasSessionFootprintPoint(
  frame: SceneFrame,
  stableId: string,
): { readonly x: number; readonly y: number } | null {
  const path = frame.directionOverlay?.vm.paths.find((entry) => entry.stableId === stableId);
  const cell = path?.cells[path.cells.length - 1];
  if (cell === undefined) return null;
  const rect = cardRectAt(frame.layout, cell.row * frame.board.columns + cell.col);
  return rect === null ? null : {
    x: rect.x + rect.width / 2,
    y: rect.y + rect.height / 2,
  };
}

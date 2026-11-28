// 微信小游戏唯一入口总装：一个 wx.createCanvas 上屏画布、真实 GameController、
// ProductionRuntime/CanvasSession、SkillRenderer 与全屏 Canvas UI。
// 本文件及其依赖不得回退到 Page/App/WXML，也不创建第二个可见画布。

import { SkillRenderer } from '../components/canvas-stage/skill-renderer';
import type {
  Scene2DContext,
  SceneImageCache,
  SceneRenderer,
} from '../components/canvas-stage/renderer';
import {
  cardRectAt,
  type SceneFrame,
} from '../components/canvas-stage/scene-frame';
import { layoutSceneForStatus } from '../components/shared/layout-rpx';
import {
  buildAudioSettingsViewModel,
  buildLevelSelectViewModel,
  buildPetCollectionCampProperties,
  buildPetCollectionViewModel,
  buildResultViewModel,
} from '../components/shared/view-models';
import type { CanvasDialog } from './canvas-dialogs';
import {
  CanvasInputController,
  type CanvasIntent,
} from './canvas-input';
import { canvasSessionFootprintPoint } from './canvas-session';
import {
  CanvasUI,
  type CanvasFootprintControl,
  type CanvasUiInput,
} from './canvas-ui';
import {
  GameController,
  type GameAudioPort,
  type GameScheduler,
  type GameSnapshot,
} from './game-controller';
import {
  createProductionRuntime,
  prepareProductionAtlas,
  type ProductionRuntime,
} from './production-runtime';
import {
  createWeChatGameHost,
  type WeChatGameHost,
  type WeChatHostTouchEvent,
} from './wechat-host';
import {
  computeGameLayout,
  type GameLayout,
} from '../utils/mobile-layout';
import type { WechatAudio } from '../utils/wechat-audio';
import type { DirectionPetSkillEffect } from '../utils/game';

/** SceneRenderer 包装器：同一 render 调用内先场景/技能，再 HUD/弹层。 */
export class GameCanvasRenderer implements SceneRenderer {
  readonly ui = new CanvasUI();
  private readonly scene = new SkillRenderer();
  private input: CanvasUiInput | null = null;

  setInput(input: CanvasUiInput): void {
    this.input = input;
  }

  getHitRegions() {
    return this.ui.getHitRegions();
  }

  render(frame: SceneFrame, context: Scene2DContext, images: SceneImageCache): void {
    const input = this.input;
    if (input !== null) {
      this.ui.setScene({ ...input, layout: frame.layout, dpr: frame.dpr });
    }
    this.scene.render(frame, context, images);
    this.ui.render(context, {
      clear: false,
      // StageHost 是唯一图片缓存所有者；图鉴/营地缩略图与舞台共用同一份位图。
      resolveImage: (source) => images.get(source) ?? null,
    });
  }

}

export interface MemoryMatchGameOptions {
  readonly api?: unknown;
  readonly audio?: WechatAudio;
  readonly now?: () => number;
  readonly random?: () => number;
  readonly scheduler?: GameScheduler;
  readonly initialLevel?: number;
  readonly autoStart?: boolean;
  readonly reducedMotion?: boolean;
  readonly onError?: (message: string) => void;
}

export interface MemoryMatchGameDiagnostics {
  readonly started: boolean;
  readonly destroyed: boolean;
  readonly resourceIssues: readonly string[];
}

function globalWx(): unknown {
  return typeof wx === 'undefined' ? undefined : wx;
}

function sceneForLevel(level: number): string {
  if (level <= 3) return 'floating-island';
  if (level <= 6) return 'mint-forest';
  return 'starry-camp';
}

function dialogForSnapshot(
  snapshot: GameSnapshot,
  layout: GameLayout,
  selectedPetId: string | undefined,
  confirmingPetId: string | undefined,
): CanvasDialog {
  if (snapshot.showAudioSettings) {
    return {
      type: 'audio',
      viewModel: buildAudioSettingsViewModel(snapshot.audioSettings, true),
    };
  }
  if (snapshot.showLevelSelect) {
    return {
      type: 'levelSelect',
      viewModel: buildLevelSelectViewModel(
        snapshot.progress,
        snapshot.levelBestScores,
        snapshot.bestRecords,
        snapshot.level,
        layout,
        true,
      ),
    };
  }
  if (snapshot.showPetCollection) {
    return {
      type: 'pet',
      selectedPetId,
      confirmingPetId,
      viewModel: {
        visible: true,
        collection: buildPetCollectionViewModel(
          snapshot.petMeta,
          snapshot.progress.unlockedLevel,
        ),
        mode: snapshot.petCollectionMode,
        camp: snapshot.petCollectionMode === 'camp'
          ? buildPetCollectionCampProperties(
              snapshot.roundReward,
              snapshot.game.status === 'won' && snapshot.level < 10,
            )
          : null,
      },
    };
  }
  if (snapshot.showResult) {
    return {
      type: 'result',
      viewModel: buildResultViewModel(snapshot.game, snapshot.config, layout, true),
    };
  }
  return { type: 'none' };
}

export class MemoryMatchGame {
  readonly host: WeChatGameHost;
  readonly renderer: GameCanvasRenderer;
  readonly runtime: ProductionRuntime;
  readonly controller: GameController;
  readonly input: CanvasInputController;

  private readonly options: MemoryMatchGameOptions;
  private readonly unsubscribers: Array<() => void> = [];
  private readonly resourceIssues: string[] = [];
  private snapshot: GameSnapshot;
  private layout: GameLayout;
  private selectedPetId: string | undefined;
  private confirmingPetId: string | undefined;
  private started = false;
  private destroyed = false;
  private starting: Promise<void> | null = null;
  private audioUnlocked = false;
  private directionEffect: DirectionPetSkillEffect | null = null;
  private directionEffectSignature = '';

  constructor(options: MemoryMatchGameOptions = {}) {
    this.options = options;
    const api = options.api === undefined ? globalWx() : options.api;
    this.host = createWeChatGameHost({ api, now: options.now });
    this.renderer = new GameCanvasRenderer();
    this.runtime = createProductionRuntime({
      api,
      audio: options.audio,
      now: options.now,
      canvasSession: {
        renderer: this.renderer,
        // 分包失败必须沿会话错误链传播；由 CanvasSession 屏蔽对应 atlas 并保留其他资源。
        prepareAtlas: (load) => prepareProductionAtlas(load, api),
        onError: (message) => this.recordResourceIssue(message),
      },
    });
    this.controller = new GameController({
      initialLevel: options.initialLevel,
      storage: this.host.storage,
      audio: this.controllerAudio(),
      random: options.random,
      now: options.now,
      scheduler: options.scheduler,
      autoStart: options.autoStart,
    });
    this.snapshot = this.controller.getSnapshot();
    this.layout = this.computeLayout(this.snapshot);
    this.input = new CanvasInputController({
      onIntent: (intent) => { this.dispatch(intent); },
    });
    this.updatePresentation();
  }

  private unlockAudio(): boolean {
    const unlocked = this.runtime.unlockFromUserGesture();
    if (unlocked) this.audioUnlocked = true;
    return unlocked;
  }

  /** 控制器与 ProductionRuntime 共用同一 WechatAudio；前后台暂停只归真实解锁状态。 */
  private controllerAudio(): GameAudioPort {
    const audio = this.runtime.audio;
    return {
      unlockFromUserGesture: () => this.unlockAudio(),
      playCue: (cue, petId) => this.runtime.playCue(cue, petId),
      startMusic: () => audio.startMusic(),
      stop: () => audio.stop(),
      pause: () => {
        // 首次手势前 onHide 不得把 WechatAudio 永久锁在 paused=true。
        if (this.audioUnlocked) audio.pause();
      },
      resume: () => this.audioUnlocked ? audio.resume() : false,
      destroy: () => audio.destroy(),
      getSettings: () => audio.getSettings(),
      setMusicEnabled: (value) => audio.setMusicEnabled(value),
      setSfxEnabled: (value) => audio.setSfxEnabled(value),
      setMusicVolume: (value) => audio.setMusicVolume(value),
      setSfxVolume: (value) => audio.setSfxVolume(value),
    };
  }

  private computeLayout(snapshot: GameSnapshot): GameLayout {
    const info = this.host.windowInfo;
    const safeAreaBottom = info.safeArea.bottom > 0
      ? Math.max(0, info.windowHeight - info.safeArea.bottom)
      : 0;
    return computeGameLayout({
      viewportWidth: info.windowWidth,
      viewportHeight: info.windowHeight,
      safeAreaTop: info.safeArea.top,
      safeAreaBottom,
      rows: snapshot.config.rows,
      columns: snapshot.config.columns,
      cardCount: snapshot.config.pairCount * 2,
      scene: layoutSceneForStatus(snapshot.game.status),
      fillAvailableHeight: true,
    });
  }

  private frameInput() {
    let game = this.snapshot.game;
    const effect = game.skillEffect;
    if (effect?.kind === 'direction') {
      const signature = JSON.stringify(effect);
      if (this.directionEffect !== null && signature === this.directionEffectSignature) {
        // GameController 的不可变快照每次都会复制 effect；CanvasSession 以引用识别同一次
        // 施法，因此这里只固定 effect 引用，牌面/选择/计时仍取最新快照。
        game = { ...game, skillEffect: this.directionEffect };
      } else {
        this.directionEffect = effect;
        this.directionEffectSignature = signature;
      }
    } else {
      this.directionEffect = null;
      this.directionEffectSignature = '';
    }
    return {
      game,
      petMeta: this.snapshot.petMeta,
      phase: this.snapshot.round.skillPhase,
      epoch: this.snapshot.epoch,
      layout: this.layout,
      width: this.host.windowInfo.windowWidth,
      height: this.host.windowInfo.windowHeight,
      dpr: this.host.dpr,
      reducedMotion: this.options.reducedMotion === true,
      timestamp: this.options.now?.() ?? Date.now(),
      scene: sceneForLevel(this.snapshot.level),
      ambientMotion: this.options.reducedMotion !== true,
    };
  }

  private footprintControls(): readonly CanvasFootprintControl[] {
    const frame = this.runtime.session.getCurrentFrame();
    const state = this.runtime.session.getFootprintState();
    const overlay = frame?.directionOverlay;
    if (frame === null || state === null || state.revealed || overlay == null) return [];
    const controls: CanvasFootprintControl[] = [];
    for (const path of overlay.vm.paths) {
      const publicPath = state.paths.find((entry) => entry.stableId === path.stableId);
      const cell = path.cells[path.cells.length - 1];
      if (publicPath === undefined || cell === undefined) continue;
      const rect = cardRectAt(frame.layout, cell.row * frame.board.columns + cell.col);
      if (rect === null) continue;
      controls.push({
        stableId: path.stableId,
        tracked: publicPath.tracked,
        excluded: publicPath.excluded,
        rect,
      });
    }
    return controls;
  }

  private footprintSignature(): string {
    return this.footprintControls().map((control) =>
      `${control.stableId}:${control.tracked ? 't' : control.excluded ? 'x' : 'u'}`
    ).join('|');
  }

  private updatePresentation(): void {
    const input: CanvasUiInput = {
      game: this.snapshot.game,
      config: this.snapshot.config,
      layout: this.layout,
      petMeta: this.snapshot.petMeta,
      audioSettings: this.snapshot.audioSettings,
      dialog: dialogForSnapshot(
        this.snapshot,
        this.layout,
        this.selectedPetId,
        this.confirmingPetId,
      ),
      footprints: this.footprintControls(),
      dpr: this.host.dpr,
    };
    this.renderer.setInput(input);
    this.renderer.ui.setScene(input);
    this.input.setRegions(this.renderer.getHitRegions());
  }

  private refresh(render: boolean = true): void {
    if (this.destroyed) return;
    this.snapshot = this.controller.getSnapshot();
    this.layout = this.computeLayout(this.snapshot);
    this.updatePresentation();
    if (render) void this.pushFrame();
  }

  private async pushFrame(): Promise<void> {
    if (this.destroyed) return;
    const before = this.footprintSignature();
    try {
      await this.runtime.setFrame(this.frameInput());
      // 新 direction effect 在 setFrame 后才生成公开 footprint session；刷新命中区，
      // 并只在可见集合变化时补一帧，避免常态双绘。
      if (!this.destroyed && this.footprintSignature() !== before) {
        this.updatePresentation();
        await this.runtime.setFrame(this.frameInput());
      }
    } catch (error) {
      this.recordResourceIssue(error);
    }
  }

  async start(): Promise<void> {
    if (this.destroyed || this.started) return;
    if (this.starting !== null) return this.starting;
    this.starting = this.boot();
    try {
      await this.starting;
    } finally {
      this.starting = null;
    }
  }

  private async boot(): Promise<void> {
    this.started = true;
    this.unsubscribers.push(
      this.controller.subscribe(() => this.refresh()),
      this.host.onResize(() => this.refresh()),
      this.host.onTouchStart((event) => this.touchStart(event)),
      this.host.onTouchMove((event) => this.touchMove(event)),
      this.host.onTouchEnd((event) => this.touchEnd(event)),
      this.host.onHide(() => {
        this.input.cancel();
        this.runtime.onHide();
        this.controller.hide();
      }),
      this.host.onShow(() => {
        void this.runtime.onShow().then(() => {
          this.controller.show();
          this.refresh();
        }).catch((error) => this.recordResourceIssue(error));
      }),
    );
    try {
      await this.runtime.attach(this.host.canvas);
      await this.runtime.start(this.frameInput());
      this.refresh();
    } catch (error) {
      // attach/start 的资源异常同样保留基本 Canvas；宿主必需 API 异常在构造期已拒绝。
      this.recordResourceIssue(error);
    }
  }

  private touchStart(event: WeChatHostTouchEvent): void {
    if (this.destroyed || this.snapshot.hidden) return;
    this.unlockAudio();
    const point = event.points[0];
    if (point !== undefined) this.input.start(point, point.id);
  }

  private touchMove(event: WeChatHostTouchEvent): void {
    if (this.destroyed || this.snapshot.hidden) return;
    const point = event.points[0];
    if (point !== undefined) this.input.move(point, point.id);
  }

  private touchEnd(event: WeChatHostTouchEvent): void {
    if (this.destroyed || this.snapshot.hidden) return;
    const point = event.points[0];
    if (point !== undefined) this.input.end(point, point.id);
  }

  /** Canvas intent → 真实控制器；弹层/HUD 的优先级由 CanvasInputController 统一裁决。 */
  dispatch(intent: CanvasIntent): boolean {
    if (this.destroyed || this.snapshot.destroyed || this.snapshot.hidden) return false;
    this.unlockAudio();
    let handled = false;
    switch (intent.type) {
      case 'cardTap':
        handled = this.controller.tapCard(intent.cardId);
        break;
      case 'footprint': {
        const frame = this.runtime.session.getCurrentFrame();
        const point = frame === null ? null : canvasSessionFootprintPoint(frame, intent.stableId);
        const result = point === null ? null : this.runtime.handleTouch(point);
        handled = result?.type === 'footprint'
          && result.stableId === intent.stableId
          && result.action === intent.action;
        if (handled) this.refresh();
        break;
      }
      case 'reset':
        this.clearPetDetail();
        handled = this.controller.retry();
        break;
      case 'hint':
        handled = this.controller.useSkill();
        break;
      case 'next':
        handled = this.snapshot.showPetCollection && this.snapshot.petCollectionMode === 'camp'
          ? this.controller.campNext()
          : this.controller.nextLevel();
        break;
      case 'chooseLevel':
        this.clearPetDetail();
        handled = this.controller.chooseLevel(intent.level);
        break;
      case 'openLevelSelect':
        handled = this.controller.openLevelSelect();
        break;
      case 'openPetAtlas':
        handled = this.controller.openPetCollection();
        break;
      case 'openCamp':
        this.clearPetDetail();
        handled = this.controller.openCamp();
        break;
      case 'openAudio':
        handled = this.controller.openAudioSettings();
        break;
      case 'closeDialog':
        handled = this.closeCurrentDialog();
        break;
      case 'openPetDetail':
        this.selectedPetId = intent.petId;
        this.confirmingPetId = undefined;
        this.refresh();
        handled = true;
        break;
      case 'closePetDetail':
        this.clearPetDetail();
        this.refresh();
        handled = true;
        break;
      case 'prepareRedeem':
        this.confirmingPetId = intent.petId;
        this.refresh();
        handled = true;
        break;
      case 'cancelRedeem':
        this.confirmingPetId = undefined;
        this.refresh();
        handled = true;
        break;
      case 'redeem':
        handled = this.controller.redeemPet(intent.petId);
        if (handled) {
          this.confirmingPetId = undefined;
          this.refresh();
        }
        break;
      case 'carry':
        handled = this.controller.equipPet(intent.petId);
        break;
      case 'audioChange':
        handled = this.controller.setAudioSetting(
          intent.channel,
          intent.field,
          intent.value,
        );
        break;
    }
    return handled;
  }

  private clearPetDetail(): void {
    this.selectedPetId = undefined;
    this.confirmingPetId = undefined;
  }

  private closeCurrentDialog(): boolean {
    this.clearPetDetail();
    if (this.snapshot.showAudioSettings) return this.controller.closeAudioSettings();
    if (this.snapshot.showLevelSelect) return this.controller.closeLevelSelect();
    if (this.snapshot.showPetCollection) return this.controller.closePetCollection();
    if (this.snapshot.showResult) return this.controller.closeResult();
    return false;
  }

  private recordResourceIssue(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    if (!this.resourceIssues.includes(message)) this.resourceIssues.push(message);
    if (this.resourceIssues.length > 32) this.resourceIssues.splice(0, this.resourceIssues.length - 32);
    try {
      this.options.onError?.(message);
    } catch {
      // 诊断回调不参与玩法裁决。
    }
    this.renderFallback();
  }

  private renderFallback(): void {
    if (this.destroyed) return;
    try {
      // 只请求宿主按当前帧重绘；StageHost 的成功位图缓存原样保留。
      this.runtime.session.renderCurrentFrame();
    } catch {
      // 记录资源失败即可；基础上下文不可用时不能伪造微信渲染成功。
    }
  }

  getSnapshot(): GameSnapshot {
    return this.controller.getSnapshot();
  }

  getLayout(): GameLayout {
    return this.layout;
  }

  getDiagnostics(): MemoryMatchGameDiagnostics {
    return {
      started: this.started,
      destroyed: this.destroyed,
      resourceIssues: [...this.resourceIssues],
    };
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const unsubscribe of this.unsubscribers.splice(0)) unsubscribe();
    this.input.cancel();
    this.controller.destroy();
    this.runtime.destroy();
    this.host.destroy();
    this.started = false;
  }
}

export function createMemoryMatchGame(options: MemoryMatchGameOptions = {}): MemoryMatchGame {
  return new MemoryMatchGame(options);
}

export async function startMemoryMatchGame(
  options: MemoryMatchGameOptions = {},
): Promise<MemoryMatchGame> {
  const game = createMemoryMatchGame(options);
  await game.start();
  return game;
}

// 简短别名便于小游戏工具与集成测试复用同一总装，不另建第二套入口。
export const createGameApp = createMemoryMatchGame;
export const startGame = startMemoryMatchGame;

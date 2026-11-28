import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CanvasSession,
  canvasSessionFootprintPoint,
  type CanvasSessionFrameInput,
  type CanvasSessionIntent,
  type CanvasSessionOptions,
} from '../miniprogram/pages/index/canvas-session';
import type { Scene2DContext } from '../miniprogram/components/canvas-stage/renderer';
import {
  createGameForLevel,
  endPreview,
  resolvePetSkill,
  selectCard,
  type GameState,
} from '../miniprogram/utils/game';
import { usePetSkill } from '../miniprogram/utils/pet-skills';
import { createPetMeta, type PetId, type PetMeta } from '../miniprogram/utils/pets';
import { requireLevelConfig, type LevelId } from '../miniprogram/utils/challenge';
import { computeGameLayout } from '../miniprogram/utils/mobile-layout';
import { PRODUCTION_PET_RIG_ATLASES } from '../miniprogram/components/canvas-stage/production-frame-driver';
import { PET_IMAGE_MAP } from '../miniprogram/assets/manifest';
import { PUTONG_CANVAS_IMAGE_SOURCES } from '../miniprogram/components/canvas-stage/putong-renderer';
import { sceneCardFlipPoseAt } from '../miniprogram/components/canvas-stage/scene-frame';

type RafCallback = (timestamp: number) => void;

class FakeImage {
  onload: () => void = () => undefined;
  onerror: (error: unknown) => void = () => undefined;
  private source = '';
  constructor(private readonly owner: FakeCanvas) {}
  get src(): string { return this.source; }
  set src(value: string) {
    this.source = value;
    if (this.owner.deferImages) this.owner.pendingImages.add(this);
    else void Promise.resolve().then(() => this.onload());
  }
}

class FakeContext {
  fillStyle: unknown = '';
  strokeStyle = '';
  lineWidth = 1;
  globalAlpha = 1;
  font = '';
  textAlign = 'start';
  textBaseline = 'alphabetic';
  clearCount = 0;
  save(): void {}
  restore(): void {}
  setTransform(..._args: number[]): void {}
  clearRect(..._args: number[]): void { this.clearCount += 1; }
  fillRect(..._args: number[]): void {}
  strokeRect(..._args: number[]): void {}
  drawImage(..._args: unknown[]): void {}
  fillText(..._args: unknown[]): void {}
  beginPath(): void {}
  closePath(): void {}
  arc(..._args: number[]): void {}
  stroke(): void {}
  fill(): void {}
  moveTo(..._args: number[]): void {}
  lineTo(..._args: number[]): void {}
  translate(..._args: number[]): void {}
  rotate(..._args: number[]): void {}
  scale(..._args: number[]): void {}
  quadraticCurveTo(..._args: number[]): void {}
  bezierCurveTo(..._args: number[]): void {}
}

class FakeCanvas {
  width = 0;
  height = 0;
  deferImages = false;
  readonly pendingImages = new Set<FakeImage>();
  readonly context = new FakeContext();
  readonly createdImages: FakeImage[] = [];
  readonly cancelled: number[] = [];
  private readonly pending = new Map<number, RafCallback>();
  private readonly all = new Map<number, RafCallback>();
  private nextId = 0;
  getContext(_type: '2d'): Scene2DContext { return this.context as unknown as Scene2DContext; }
  createImage(): FakeImage {
    const image = new FakeImage(this);
    this.createdImages.push(image);
    return image;
  }
  requestAnimationFrame(callback: RafCallback): number {
    const id = ++this.nextId;
    this.pending.set(id, callback);
    this.all.set(id, callback);
    return id;
  }
  cancelAnimationFrame(id: number): void { this.cancelled.push(id); this.pending.delete(id); }
  get pendingCount(): number { return this.pending.size; }
  get firstPendingId(): number {
    const id = this.pending.keys().next().value;
    if (typeof id !== 'number') throw new Error('No pending RAF');
    return id;
  }
  fire(id: number, timestamp: number): void {
    this.pending.delete(id);
    this.all.get(id)?.(timestamp);
  }
  flushNext(timestamp: number): void { this.fire(this.firstPendingId, timestamp); }
  resolveImages(): void {
    const images = [...this.pendingImages];
    this.pendingImages.clear();
    for (const image of images) image.onload();
  }
  asNative(): WechatMiniprogram.Canvas { return this as unknown as WechatMiniprogram.Canvas; }
}

interface SkilledFixture {
  readonly game: GameState;
  readonly petMeta: PetMeta;
}

function petMeta(petId: PetId = 'dou-hao-wei'): PetMeta {
  return { ...createPetMeta(), ownedPetIds: [petId], activePetId: petId };
}

function plainGame(level: LevelId): GameState {
  return endPreview(createGameForLevel(requireLevelConfig(level), () => 0.42));
}

function skilledGame(level: LevelId): SkilledFixture {
  const meta = petMeta();
  const initial = plainGame(level);
  const anchor = initial.cards[0];
  if (anchor === undefined) throw new Error('Missing anchor');
  const selected = selectCard(initial, anchor.id);
  const game = usePetSkill(meta, selected);
  if (game.skillEffect?.kind !== 'direction' || game.skillEffect.footprints === undefined) {
    throw new Error(`L${level} did not produce shared direction footprints`);
  }
  return { game, petMeta: meta };
}

function layoutFor(game: GameState): CanvasSessionFrameInput['layout'] {
  const level = game.level;
  if (level === null) throw new Error('Expected challenge level');
  const config = requireLevelConfig(level);
  return computeGameLayout({
    viewportWidth: 390,
    viewportHeight: 844,
    safeAreaTop: 20,
    rows: config.rows,
    columns: config.columns,
    cardCount: game.cards.length,
    scene: 'playing',
    fillAvailableHeight: true,
  });
}

async function flushImages(): Promise<void> {
  for (let index = 0; index < 16; index += 1) await Promise.resolve();
}

interface Harness {
  readonly canvas: FakeCanvas;
  readonly session: CanvasSession;
  readonly input: CanvasSessionFrameInput;
  readonly intents: CanvasSessionIntent[];
  readonly taps: string[];
  setTime(value: number): void;
  setFrame(patch?: Partial<CanvasSessionFrameInput>): Promise<void>;
}

const liveSessions: CanvasSession[] = [];

afterEach(() => {
  for (const session of liveSessions.splice(0)) session.destroy();
  vi.restoreAllMocks();
});

async function createHarness(
  level: LevelId = 5,
  options: CanvasSessionOptions = {},
): Promise<Harness> {
  const canvas = new FakeCanvas();
  const skilled = skilledGame(level);
  const intents: CanvasSessionIntent[] = [];
  const taps: string[] = [];
  let time = 0;
  const session = new CanvasSession({
    ...options,
    now: () => time,
    onIntent: (intent) => {
      intents.push(intent);
      options.onIntent?.(intent);
    },
    onCardTap: (id) => {
      taps.push(id);
      options.onCardTap?.(id);
    },
  });
  liveSessions.push(session);
  const input: CanvasSessionFrameInput = {
    game: skilled.game,
    petMeta: skilled.petMeta,
    phase: 'casting',
    epoch: 1,
    layout: layoutFor(skilled.game),
    dpr: 2,
    timestamp: 0,
  };
  await session.attach(canvas.asNative());
  await session.start(input);
  await flushImages();
  return {
    canvas,
    session,
    input,
    intents,
    taps,
    setTime(value) { time = value; },
    async setFrame(patch = {}) {
      Object.assign(input, patch);
      await session.setFrame(input);
      await flushImages();
    },
  };
}

describe('生产 CanvasSession：真实状态到统一 SceneFrame', () => {
  it.each([
    [1, 2],
    [4, 3],
    [10, 3],
  ] as const)('L%i 输出 %i 条共享足迹、真实 PetRig，且帧不携带真相', async (level, count) => {
    const harness = await createHarness(level);
    const frame = harness.session.getCurrentFrame();
    expect(frame?.directionOverlay?.vm.paths).toHaveLength(count);
    expect(frame?.directionOverlay?.state.truePathStableId).toBeNull();
    expect(frame?.petRig?.petId).toBe('dou-hao-wei');
    expect(frame?.petRig?.parts.length).toBeGreaterThan(0);
    expect(frame?.petRig?.atlasSrc).toBe(PRODUCTION_PET_RIG_ATLASES['dou-hao-wei']);
    expect(frame?.skill.effect?.kind).toBe('direction');
    if (frame?.skill.effect?.kind !== 'direction') throw new Error('Missing direction frame');
    expect(frame.skill.effect.footprintTruth).toBeUndefined();
    expect(harness.input.game.skillEffect?.kind).toBe('direction');
    if (harness.input.game.skillEffect?.kind !== 'direction') throw new Error('Missing real effect');
    expect(harness.input.game.skillEffect.footprintTruth?.partnerCardId).toBeTruthy();
    expect(harness.canvas.createdImages.map((image) => image.src)).toContain(
      PRODUCTION_PET_RIG_ATLASES['dou-hao-wei'],
    );
  });

  it('揭示前 stableId 追踪→排除→清除互斥，不改牌、不发 cardTap、不扣资源', async () => {
    const harness = await createHarness(4);
    const before = JSON.stringify(harness.input.game);
    const stableId = harness.session.getCurrentFrame()?.directionOverlay?.vm.paths[0]?.stableId;
    if (stableId === undefined) throw new Error('Missing stable id');
    const point = canvasSessionFootprintPoint(harness.session.getCurrentFrame()!, stableId);
    if (point === null) throw new Error('Missing footprint point');

    expect(harness.session.handleTouch(point)).toEqual({ type: 'footprint', stableId, action: 'track' });
    let path = harness.session.getFootprintState()?.paths.find((entry) => entry.stableId === stableId);
    expect(path).toMatchObject({ tracked: true, excluded: false });
    expect(harness.session.handleTouch(point)).toEqual({ type: 'footprint', stableId, action: 'exclude' });
    path = harness.session.getFootprintState()?.paths.find((entry) => entry.stableId === stableId);
    expect(path).toMatchObject({ tracked: false, excluded: true });
    expect(harness.session.handleTouch(point)).toEqual({ type: 'footprint', stableId, action: 'clear' });
    path = harness.session.getFootprintState()?.paths.find((entry) => entry.stableId === stableId);
    expect(path).toMatchObject({ tracked: false, excluded: false });
    expect(harness.taps).toEqual([]);
    expect(harness.intents.map((intent) => intent.type)).toEqual(['footprint', 'footprint', 'footprint']);
    expect(JSON.stringify(harness.input.game)).toBe(before);
    expect(harness.input.game.moves).toBe(0);
    expect(harness.input.game.resonanceEnergy).toBe(0);
    expect(harness.session.getFootprintState()?.resourceImpact).toEqual({ energyDelta: 0, moveDelta: 0 });
  });

  it('揭示后同一足迹位置始终回原 selectCard；普通第二卡只计原有一步', async () => {
    const harness = await createHarness(5);
    const oldGame = harness.input.game;
    await harness.setFrame({ timestamp: 1200, phase: 'idle', game: resolvePetSkill(oldGame) });
    const state = harness.session.getFootprintState();
    expect(state?.revealed).toBe(true);
    expect(state?.truePathStableId).not.toBeNull();
    expect(harness.canvas.pendingCount).toBe(0);
    expect(harness.session.getCurrentFrame()?.skill.phase).toBe('resolve');
    expect(harness.session.getCurrentFrame()?.skill.effect?.kind).toBe('direction');
    const truePath = harness.session.getCurrentFrame()?.directionOverlay?.vm.paths.find(
      (path) => path.stableId === state?.truePathStableId,
    );
    if (truePath === undefined) throw new Error('Missing revealed path');
    const point = canvasSessionFootprintPoint(harness.session.getCurrentFrame()!, truePath.stableId);
    if (point === null) throw new Error('Missing revealed point');
    const intent = harness.session.handleTouch(point);
    expect(intent).toEqual({ type: 'cardTap', cardId: truePath.endpointCardId, secondCard: true });
    expect(harness.taps).toEqual([truePath.endpointCardId]);
    expect(JSON.stringify(harness.input.game)).toBe(JSON.stringify(resolvePetSkill(oldGame)));

    // 适配器只发 id；这里由测试模拟首页原 onCardTap 调真实 selectCard。
    const second = selectCard(harness.input.game, harness.taps[0]!);
    expect(second.moves).toBe(harness.input.game.moves + 1);
    expect(second.resonanceEnergy).toBe(harness.input.game.resonanceEnergy);
    expect(second.cards.find((card) => card.id === truePath.endpointCardId)?.isMatched).toBe(true);
    await harness.setFrame({ game: second, timestamp: 1201 });
    expect(harness.session.getFootprintState()).toBeNull();
    expect(harness.session.getCurrentFrame()?.directionOverlay).toBeNull();
  });
});

describe('生产 CanvasSession：共享图片缓存与环境连续帧', () => {
  it('三宠缩略图与既有场景/技能/atlas 图源只创建一份 Image', async () => {
    const harness = await createHarness(5);
    const sources = () => harness.canvas.createdImages.map((image) => image.src);
    for (const source of Object.values(PET_IMAGE_MAP)) {
      expect(sources().filter((item) => item === source), source).toHaveLength(1);
    }
    expect(sources()).toContain(PRODUCTION_PET_RIG_ATLASES['dou-hao-wei']);

    await harness.setFrame({
      game: plainGame(5), petMeta: petMeta('pu-tong'), phase: 'idle', timestamp: 10,
    });
    for (const source of PUTONG_CANVAS_IMAGE_SOURCES) {
      expect(sources().filter((item) => item === source), source).toHaveLength(1);
    }
    expect(sources()).toContain(PRODUCTION_PET_RIG_ATLASES['pu-tong']);
    const count = harness.canvas.createdImages.length;
    await harness.setFrame({ timestamp: 20 });
    expect(harness.canvas.createdImages).toHaveLength(count);
    expect(new Set(sources()).size).toBe(sources().length);
  });

  it.each(['floating-island', 'mint-forest', 'starry-camp'])(
    '%s 非 reducedMotion 开启 ambient RAF 并逐帧推进，关闭后停表',
    async (scene) => {
      const harness = await createHarness(5);
      await harness.setFrame({
        game: plainGame(5), phase: 'idle', epoch: 2, timestamp: 0, ambientMotion: false,
      });
      expect(harness.canvas.pendingCount).toBe(0);
      harness.setTime(16);
      await harness.setFrame({ scene, ambientMotion: true, timestamp: 16 });
      expect(harness.session.getCurrentFrame()).toMatchObject({ scene, ambientMotion: true });
      expect(harness.canvas.pendingCount).toBe(1);
      const rendered = harness.session.getMetrics().renderedFrames;
      harness.setTime(32);
      harness.canvas.flushNext(32);
      expect(harness.session.getCurrentFrame()).toMatchObject({
        scene, ambientMotion: true, timestamp: 32,
      });
      expect(harness.session.getMetrics().renderedFrames).toBeGreaterThan(rendered);
      expect(harness.canvas.pendingCount).toBe(1);
      await harness.setFrame({ ambientMotion: false, timestamp: 40 });
      expect(harness.canvas.pendingCount).toBe(0);
      await harness.setFrame({ ambientMotion: true, reducedMotion: true, timestamp: 48 });
      expect(harness.canvas.pendingCount).toBe(0);
      harness.session.destroy();
    },
  );
});

describe('生产 CanvasSession：首翻与三相位连续帧', () => {
  it('首张牌翻面由同一 RAF 推进到换面并自然收尾', async () => {
    const harness = await createHarness(1);
    const plain = plainGame(1);
    await harness.setFrame({
      game: plain, phase: 'idle', epoch: 2, timestamp: 0, ambientMotion: false,
    });
    expect(harness.canvas.pendingCount).toBe(0);
    const first = plain.cards[0]!;
    const selected = selectCard(plain, first.id);
    await harness.setFrame({ game: selected, timestamp: 10 });
    expect(harness.session.getCurrentFrame()?.cardFlips).toHaveLength(1);
    expect(harness.canvas.pendingCount).toBe(1);

    harness.setTime(270);
    harness.canvas.flushNext(270);
    const middle = harness.session.getCurrentFrame();
    const pose = middle === null ? null : sceneCardFlipPoseAt(middle, first.id);
    expect(middle?.timestamp).toBe(270);
    expect(pose?.progress).toBeGreaterThan(0);
    expect(pose?.progress).toBeLessThan(1);
    expect(pose?.faceUp).toBe(true);
    expect(harness.canvas.pendingCount).toBe(1);

    harness.setTime(530);
    harness.canvas.flushNext(530);
    const settled = harness.session.getCurrentFrame();
    expect(settled?.cardFlips).toEqual([]);
    expect(settled?.board.cards.find((card) => card.id === first.id)?.faceUp).toBe(true);
    expect(harness.canvas.pendingCount).toBe(0);
  });

  it('casting/active/resolve 连续采样 PetRig 与 choreography，reducedMotion 落到静态终态', async () => {
    const harness = await createHarness(5);
    expect(harness.session.getCurrentFrame()?.petRig?.phase).toBe('casting');
    expect(harness.canvas.pendingCount).toBe(1);
    harness.setTime(130);
    harness.canvas.flushNext(130);
    expect(harness.session.getCurrentFrame()?.petRig?.timeMs).toBeGreaterThan(0);
    expect(harness.session.getCurrentFrame()?.petRig?.choreography?.timestamp).toBe(130);

    harness.setTime(260);
    await harness.setFrame({ phase: 'active', timestamp: 260 });
    expect(harness.session.getCurrentFrame()?.petRig?.phase).toBe('active');
    expect(harness.canvas.pendingCount).toBe(1);
    harness.setTime(390);
    harness.canvas.flushNext(390);
    expect(harness.session.getCurrentFrame()?.petRig?.choreography).toMatchObject({
      phase: 'active', timestamp: 390,
    });

    harness.setTime(1200);
    await harness.setFrame({ phase: 'resolve', timestamp: 1200 });
    expect(harness.session.getCurrentFrame()?.petRig?.phase).toBe('resolve');
    expect(harness.canvas.pendingCount).toBe(1);
    harness.setTime(1216);
    harness.canvas.flushNext(1216);
    expect(harness.session.getCurrentFrame()?.petRig?.choreography).toMatchObject({
      phase: 'resolve', timestamp: 1216,
    });

    await harness.setFrame({ reducedMotion: true, timestamp: 1300 });
    const reduced = harness.session.getCurrentFrame();
    expect(reduced?.petRig?.timeMs).toBe(reduced?.petRig?.durationMs);
    expect(harness.canvas.pendingCount).toBe(0);
  });
});

describe('生产 CanvasSession：减少动态与生命周期', () => {
  it('reducedMotion 构造即静态揭示，静态帧与后续揭示帧均零 RAF', async () => {
    const harness = await createHarness(1);
    await harness.setFrame({ reducedMotion: true, timestamp: 20 });
    expect(harness.session.getCurrentFrame()?.reducedMotion).toBe(true);
    expect(harness.session.getFootprintState()).toMatchObject({ revealed: true, reducedMotion: true });
    expect(harness.canvas.pendingCount).toBe(0);
    await harness.setFrame({
      game: resolvePetSkill(harness.input.game), phase: 'idle', timestamp: 30,
    });
    expect(harness.session.getCurrentFrame()?.skill.phase).toBe('resolve');
    expect(harness.canvas.pendingCount).toBe(0);
  });

  it('onHide/onShow/stop/resume/destroy 取消旧 RAF，旧回调不再绘制', async () => {
    const harness = await createHarness(5);
    expect(harness.canvas.pendingCount).toBe(1);
    const hiddenId = harness.canvas.firstPendingId;
    const hiddenClears = harness.canvas.context.clearCount;
    harness.session.onHide();
    expect(harness.canvas.pendingCount).toBe(0);
    expect(harness.session.getState().running).toBe(false);
    harness.canvas.fire(hiddenId, 16);
    expect(harness.canvas.context.clearCount).toBe(hiddenClears);

    harness.setTime(16);
    await harness.session.onShow();
    await flushImages();
    expect(harness.canvas.pendingCount).toBe(1);
    await harness.session.onShow();
    await flushImages();
    expect(harness.canvas.pendingCount).toBe(1);
    const stoppedId = harness.canvas.firstPendingId;
    harness.session.stop();
    expect(harness.canvas.pendingCount).toBe(0);
    const stoppedClears = harness.canvas.context.clearCount;
    harness.canvas.fire(stoppedId, 32);
    expect(harness.canvas.context.clearCount).toBe(stoppedClears);
    harness.setTime(32);
    await harness.session.resume();
    await flushImages();
    expect(harness.canvas.pendingCount).toBe(1);
    const destroyedId = harness.canvas.firstPendingId;
    harness.session.destroy();
    expect(harness.canvas.pendingCount).toBe(0);
    expect(harness.session.getState().destroyed).toBe(true);
    const destroyedClears = harness.canvas.context.clearCount;
    harness.canvas.fire(destroyedId, 48);
    expect(harness.canvas.context.clearCount).toBe(destroyedClears);
    expect(harness.session.handleTouch({ x: 1, y: 1 })).toBeNull();
  });

  it('重开、换关、换宠都清理足迹和旧 RAF；新 preview 静态零 RAF', async () => {
    const cases: Array<{
      name: string;
      next: (harness: Harness) => Partial<CanvasSessionFrameInput>;
    }> = [
      {
        name: 'restart',
        next: (harness) => ({ game: plainGame(5), epoch: harness.input.epoch + 1, phase: 'idle' }),
      },
      {
        name: 'level',
        next: () => ({ game: plainGame(4), phase: 'idle' }),
      },
      {
        name: 'pet',
        next: () => ({ game: plainGame(5), petMeta: petMeta('pu-tong'), phase: 'idle' }),
      },
    ];
    for (const testCase of cases) {
      const harness = await createHarness(5);
      const oldId = harness.canvas.firstPendingId;
      const patch = testCase.next(harness);
      const game = patch.game;
      if (game === undefined) throw new Error('Missing next game');
      await harness.setFrame({
        ...patch,
        game: { ...game, status: 'preview' },
        layout: layoutFor(game),
        timestamp: 10,
      });
      expect(harness.session.getFootprintState(), testCase.name).toBeNull();
      expect(harness.session.getCurrentFrame()?.directionOverlay, testCase.name).toBeNull();
      expect(harness.canvas.pendingCount, testCase.name).toBe(0);
      const oldClears = harness.canvas.context.clearCount;
      harness.canvas.fire(oldId, 20);
      expect(harness.canvas.context.clearCount, testCase.name).toBe(oldClears);
      harness.session.destroy();
    }
  });
});

describe('生产 CanvasSession：异步资源世代', () => {
  it('延迟 atlas 在 onHide 后完成不得补画；onShow 只按最新帧恢复', async () => {
    const harness = await createHarness(5);
    const nextGame = plainGame(6);
    const nextMeta = petMeta('tuan-yi-zai');
    harness.canvas.deferImages = true;
    const pending = harness.session.setFrame({
      ...harness.input,
      game: nextGame,
      petMeta: nextMeta,
      layout: layoutFor(nextGame),
      phase: 'idle',
      timestamp: 10,
    });
    // 先让 StageHost 实际注册 deferred atlas，再切后台模拟图片回调迟到。
    await flushImages();
    expect(harness.canvas.pendingImages.size).toBeGreaterThan(0);
    harness.session.onHide();
    const hiddenClears = harness.canvas.context.clearCount;
    harness.canvas.resolveImages();
    await pending;
    await flushImages();
    expect(harness.canvas.context.clearCount).toBe(hiddenClears);
    expect(harness.canvas.pendingCount).toBe(0);

    harness.setTime(20);
    harness.canvas.deferImages = false;
    await harness.session.onShow();
    await flushImages();
    expect(harness.canvas.context.clearCount).toBeGreaterThan(hiddenClears);
    expect(harness.session.getCurrentFrame()?.pet.petId).toBe('tuan-yi-zai');
    expect(harness.session.getFootprintState()).toBeNull();
    expect(harness.canvas.pendingCount).toBe(0);
  });

  it('prepareAtlas 使用生产分包清单，destroy 后迟到的准备 Promise 零渲染零 RAF', async () => {
    const canvas = new FakeCanvas();
    const fixture = skilledGame(1);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const loads: string[] = [];
    const session = new CanvasSession({
      now: () => 0,
      prepareAtlas: (load) => {
        loads.push(`${load.subpackageRoot}:${load.files.join(',')}`);
        return gate;
      },
    });
    liveSessions.push(session);
    await session.attach(canvas.asNative());
    const starting = session.start({
      game: fixture.game,
      petMeta: fixture.petMeta,
      phase: 'casting',
      epoch: 1,
      layout: layoutFor(fixture.game),
      timestamp: 0,
    });
    await flushImages();
    expect(loads).toEqual(['canvas-runtime:/canvas-runtime/assets/pet-rig/dou-hao-wei.atlas.png']);
    session.destroy();
    release();
    await starting;
    await flushImages();
    expect(canvas.context.clearCount).toBe(0);
    expect(canvas.pendingCount).toBe(0);
    expect(session.getState().destroyed).toBe(true);
  });

  it('prepareAtlas 失败显式降级且下一帧重试，成功位图与 PetRig 富路径恢复', async () => {
    let attempts = 0;
    const errors: string[] = [];
    const harness = await createHarness(5, {
      prepareAtlas: () => {
        attempts += 1;
        if (attempts === 1) return Promise.reject(new Error('subpackage denied'));
      },
      onError: (message) => errors.push(message),
    });

    expect(attempts).toBe(1);
    expect(errors).toEqual(['subpackage denied']);
    expect(harness.session.getMetrics().renderedFrames).toBeGreaterThan(0);
    expect(harness.session.getCurrentFrame()?.petRig).toBeNull();
    expect(harness.canvas.createdImages.map((image) => image.src)).toContain(
      PET_IMAGE_MAP['dou-hao-wei'],
    );
    expect(harness.canvas.createdImages.map((image) => image.src)).not.toContain(
      PRODUCTION_PET_RIG_ATLASES['dou-hao-wei'],
    );

    await harness.setFrame({ timestamp: 20 });
    expect(attempts).toBe(2);
    expect(harness.session.getCurrentFrame()?.petRig?.atlasSrc).toBe(
      PRODUCTION_PET_RIG_ATLASES['dou-hao-wei'],
    );
    expect(harness.canvas.createdImages.map((image) => image.src)).toContain(
      PRODUCTION_PET_RIG_ATLASES['dou-hao-wei'],
    );
    const imageCount = harness.canvas.createdImages.length;
    await harness.setFrame({ timestamp: 40 });
    expect(attempts).toBe(2);
    expect(harness.canvas.createdImages).toHaveLength(imageCount);
    expect(errors).toEqual(['subpackage denied']);
  });

  it('重新 attach 销毁旧 Canvas 的 RAF；新宿主不复制旧在途回调', async () => {
    const harness = await createHarness(5);
    const oldCanvas = harness.canvas;
    const oldId = oldCanvas.firstPendingId;
    const oldClears = oldCanvas.context.clearCount;
    const nextCanvas = new FakeCanvas();
    await harness.session.attach(nextCanvas.asNative());
    await flushImages();
    expect(oldCanvas.pendingCount).toBe(0);
    oldCanvas.fire(oldId, 16);
    expect(oldCanvas.context.clearCount).toBe(oldClears);
    expect(nextCanvas.pendingCount).toBe(1);
    expect(harness.session.getState().attached).toBe(true);
    harness.session.destroy();
    expect(nextCanvas.pendingCount).toBe(0);
  });
});

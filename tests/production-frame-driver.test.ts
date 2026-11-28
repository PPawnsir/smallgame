import { describe, expect, it } from 'vitest';
// @ts-expect-error -- node:module 仅在 Vitest 进程加载 design motion 母版
import { createRequire } from 'node:module';
import type { CardViewModel, CompanionGuideProperties, MemoryBoardProperties } from '../miniprogram/components/shared/game-contract';
import type { PetSkillEffect } from '../miniprogram/utils/game';
import { computeGameLayout } from '../miniprogram/utils/mobile-layout';
import { buildSceneFrame, sceneCardFlipPoseAt, withSceneTimestamp, type SceneCardFlipPose, type SceneFrame } from '../miniprogram/components/canvas-stage/scene-frame';
import type { Scene2DContext } from '../miniprogram/components/canvas-stage/renderer';
import { StageHost } from '../miniprogram/components/canvas-stage/stage-host';
import {
  createProductionFrameDriver,
  PRODUCTION_PET_RIG_ATLASES,
  productionPetRigPhaseWindows,
} from '../miniprogram/components/canvas-stage/production-frame-driver';
import { PET_RIG_MANIFEST } from '../miniprogram/components/canvas-stage/pet-rig-manifest';

const requireCjs = createRequire((import.meta as unknown as { url: string }).url);
type DesignFlipPose = Omit<SceneCardFlipPose, 'cardId' | 'durationMs'> & { readonly duration: number };
const cardMotion = requireCjs('../design/canvas-assets/cards/motion.js') as {
  readonly FLIP: { readonly durationMs: number };
  readonly flipPose: (options: {
    readonly elapsedMs: number;
    readonly durationMs?: number;
    readonly startFace: 'back' | 'front';
    readonly reducedMotion?: boolean;
  }) => DesignFlipPose;
};

function comparableFlipPose(pose: SceneCardFlipPose): DesignFlipPose {
  return {
    elapsedMs: pose.elapsedMs,
    duration: pose.durationMs,
    progress: pose.progress,
    eased: pose.eased,
    face: pose.face,
    faceUp: pose.faceUp,
    scaleX: pose.scaleX,
    scaleY: pose.scaleY,
    brightness: pose.brightness,
    faceSwapCount: pose.faceSwapCount,
    reducedMotion: pose.reducedMotion,
  };
}

const EFFECT: PetSkillEffect = {
  petId: 'pu-tong', kind: 'candidates', anchorId: 'card-0', candidateIds: ['card-1'],
};

interface FrameOptions {
  petId?: string | null;
  phase?: 'idle' | 'casting' | 'active' | 'resolve';
  effect?: PetSkillEffect | null;
  reducedMotion?: boolean;
  timestamp?: number;
  scene?: string;
  faceUpFirst?: boolean;
  preview?: boolean;
}

function makeFrame(options: FrameOptions = {}): SceneFrame {
  const petId = options.petId === undefined ? 'pu-tong' : options.petId;
  const phase = options.phase ?? 'idle';
  const layout = computeGameLayout({
    viewportWidth: 390, viewportHeight: 844, safeAreaTop: 20, safeAreaBottom: 0,
    rows: 2, columns: 2, cardCount: 4, scene: 'playing',
  });
  const cards: CardViewModel[] = Array.from({ length: 4 }, (_, index) => ({
    id: `card-${index}`, symbol: index % 2 === 0 ? '🍎' : '🍐', image: '/fruit.png',
    faceUp: index === 0 && options.faceUpFirst !== false,
    selected: index === 0 && options.faceUpFirst !== false,
    mismatch: false, matched: false, hint: false, preview: options.preview === true,
    candidate: false, directionAnchor: false, precise: false, skillAnchor: false,
  }));
  const board: MemoryBoardProperties = {
    cards, rows: 2, columns: 2, interactive: true,
    progress: { matchedPairs: 0, totalPairs: 2, progressText: '0 / 2 对共鸣', pips: [false, false] },
    skill: { kind: 'none', petId: '', anchorId: '' }, phase,
    boardTheme: 'none', staticBoardTheme: 'none', layoutRpx: layout,
  };
  const pet: CompanionGuideProperties = {
    hasPet: petId !== null, petId: petId ?? '', petName: petId ?? '暂无伙伴',
    petImage: '/pet.png', skillKind: 'candidates', skillName: '候选区域', phase,
    petMotion: 'leaf-gaze', staticPetMotion: 'leaf-gaze-static', petFacing: 'front',
    directionLabel: '', directionArrow: '', guide: '测试', meetLabel: '', compact: false,
  };
  return buildSceneFrame({
    board, pet, layout, phase, effect: options.effect,
    reducedMotion: options.reducedMotion, timestamp: options.timestamp,
    scene: options.scene,
  });
}

class FakeImage {
  width = 32;
  height = 32;
  onload: () => void = () => undefined;
  onerror: () => void = () => undefined;
  referrerPolicy = '';
  private source = '';
  get src(): string { return this.source; }
  set src(value: string) {
    this.source = value;
    void Promise.resolve().then(() => this.onload());
  }
}

class FakeContext {
  fillStyle = '';
  strokeStyle = '';
  lineWidth = 1;
  globalAlpha = 1;
  font = '';
  textAlign = 'start';
  textBaseline = 'alphabetic';
  readonly calls: Array<{ name: string; args: readonly unknown[] }> = [];
  private record(name: string, args: readonly unknown[]): void { this.calls.push({ name, args }); }
  save(): void { this.record('save', []); }
  restore(): void { this.record('restore', []); }
  setTransform(...args: number[]): void { this.record('setTransform', args); }
  translate(...args: number[]): void { this.record('translate', args); }
  rotate(...args: number[]): void { this.record('rotate', args); }
  scale(...args: number[]): void { this.record('scale', args); }
  clearRect(...args: number[]): void { this.record('clearRect', args); }
  fillRect(...args: number[]): void { this.record('fillRect', args); }
  strokeRect(...args: number[]): void { this.record('strokeRect', args); }
  drawImage(...args: unknown[]): void { this.record('drawImage', args); }
  fillText(...args: unknown[]): void { this.record('fillText', args); }
  beginPath(): void { this.record('beginPath', []); }
  closePath(): void { this.record('closePath', []); }
  arc(...args: number[]): void { this.record('arc', args); }
  stroke(): void { this.record('stroke', []); }
  fill(): void { this.record('fill', []); }
}

class FakeCanvas {
  width = 0;
  height = 0;
  readonly context = new FakeContext();
  readonly createdImages: FakeImage[] = [];
  readonly cancelled: number[] = [];
  private readonly pending = new Map<number, (timestamp: number) => void>();
  private readonly requests = new Map<number, (timestamp: number) => void>();
  private nextId = 0;
  getContext(_type: '2d'): Scene2DContext { return this.context as unknown as Scene2DContext; }
  createImage(): FakeImage { const image = new FakeImage(); this.createdImages.push(image); return image; }
  requestAnimationFrame(callback: (timestamp: number) => void): number {
    const id = ++this.nextId;
    this.pending.set(id, callback);
    this.requests.set(id, callback);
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
    this.requests.get(id)?.(timestamp);
  }
  flushNext(timestamp: number): void { this.fire(this.firstPendingId, timestamp); }
  asNative(): WechatMiniprogram.Canvas { return this as unknown as WechatMiniprogram.Canvas; }
}

describe('production PetRig/场景驱动', () => {
  it('相位窗口与三宠 atlas 只取真实资源清单', () => {
    expect(productionPetRigPhaseWindows()).toEqual({ casting: 260, active: 940, resolve: 900 });
    expect(Object.keys(PRODUCTION_PET_RIG_ATLASES).sort()).toEqual(['dou-hao-wei', 'pu-tong', 'tuan-yi-zai']);
    for (const path of Object.values(PRODUCTION_PET_RIG_ATLASES)) {
      expect(path.startsWith('/canvas-runtime/assets/pet-rig/')).toBe(true);
    }
  });

  it('三宠 casting→active→resolve 输出真实部件且切相位重置同钟起点', () => {
    for (const [petId, count] of [['pu-tong', 9], ['dou-hao-wei', 17], ['tuan-yi-zai', 10]] as const) {
      const driver = createProductionFrameDriver();
      driver.observe(petId, 'casting', 7, 100, false, EFFECT);
      const casting = driver.sample(100, false);
      expect(casting?.parts).toHaveLength(count);
      expect(casting?.phase).toBe('casting');
      expect(casting?.epoch).toBe(7);
      expect(casting?.atlasSrc).toBe(PRODUCTION_PET_RIG_ATLASES[petId]);
      driver.observe(petId, 'active', 7, 360, false, EFFECT);
      expect(driver.sample(360, false)?.phase).toBe('active');
      expect(driver.getSnapshot().startedAt).toBe(360);
      driver.observe(petId, 'resolve', 7, 1200, false, EFFECT);
      const resolved = driver.sample(1200, false);
      expect(resolved?.phase).toBe('resolve');
      expect(resolved?.choreography?.startedAt).toBe(1200);
      expect(driver.getSnapshot().effectKind).toBe('candidates');
    }
  });

  it('采样确定且非冻结；reducedMotion 返回同源静态终态', () => {
    const driver = createProductionFrameDriver();
    driver.observe('dou-hao-wei', 'active', 1, 0, false, EFFECT);
    const early = driver.sample(100, false);
    const late = driver.sample(500, false);
    expect(late?.parts).not.toEqual(early?.parts);
    expect(driver.sample(500, false)?.parts).toEqual(late?.parts);
    const reducedEarly = driver.sample(100, true);
    const reducedLate = driver.sample(500, true);
    expect(reducedLate?.parts).toEqual(reducedEarly?.parts);
    expect(driver.isOngoing(500, true)).toBe(false);
  });

  it('epoch/切宠清理旧相位，reset 与缺资源都回退 petImage', () => {
    const driver = createProductionFrameDriver();
    driver.observe('pu-tong', 'active', 1, 0, false, EFFECT);
    driver.observe('dou-hao-wei', 'active', 2, 500, false, EFFECT);
    expect(driver.getSnapshot()).toMatchObject({ petId: 'dou-hao-wei', phase: 'active', epoch: 2, startedAt: 500 });
    driver.observe('dou-hao-wei', 'idle', 2, 600, false, EFFECT);
    expect(driver.getSnapshot().phase).toBe('idle');
    expect(driver.getSnapshot().effectKind).toBeNull();
    driver.reset();
    expect(driver.getSnapshot()).toMatchObject({ petId: null, phase: 'idle', epoch: null, parts: 0, pendingFlips: 0 });
    expect(createProductionFrameDriver({ manifest: null }).setFrame(makeFrame()).petRig).toBeNull();
    expect(createProductionFrameDriver({ motion: null }).setFrame(makeFrame()).petRig).toBeNull();
    expect(createProductionFrameDriver({ atlases: {} }).setFrame(makeFrame()).petRig).toBeNull();
    expect(PET_RIG_MANIFEST.pets['pu-tong']?.parts.length).toBeGreaterThan(0);
  });

  it('三场景归一且不修改输入帧；resolve 只在窗口内延长连续帧', () => {
    const driver = createProductionFrameDriver();
    for (const scene of ['floating-island', 'mint-forest', 'starry-camp']) {
      const input = makeFrame({ scene });
      const output = driver.setFrame(input, 1);
      expect(output.scene).toBe(scene);
      expect(input.petRig).toBeNull();
    }
    expect(driver.setFrame(makeFrame({ scene: 'unknown' }), 1).scene).toBeNull();
    driver.observe('pu-tong', 'resolve', 1, 1000, false, EFFECT);
    expect(driver.isOngoing(1899, false)).toBe(true);
    expect(driver.isOngoing(1900, false)).toBe(false);
  });
});

describe('production 翻面差分与清理', () => {
  it('faceUp 变化生成 520ms 翻面，终态清理，反向使用 front', () => {
    const driver = createProductionFrameDriver();
    driver.setFrame(makeFrame({ faceUpFirst: false, timestamp: 0 }), 1);
    const flipped = driver.setFrame(makeFrame({ faceUpFirst: true, timestamp: 100 }), 1);
    expect(flipped.cardFlips).toEqual([{ cardId: 'card-0', startFace: 'back', startedAt: 100, durationMs: 520 }]);
    expect(driver.cleanupFrame(withSceneTimestamp(flipped, 619)).cardFlips).toHaveLength(1);
    expect(driver.cleanupFrame(withSceneTimestamp(flipped, 620)).cardFlips).toEqual([]);
    const reversed = driver.setFrame(makeFrame({ faceUpFirst: false, timestamp: 700 }), 1);
    expect(reversed.cardFlips?.[0]).toMatchObject({ cardId: 'card-0', startFace: 'front', startedAt: 700 });
  });

  it('0/130/260/390/520ms 同时间戳与 motion.js 逐字段一致，中途反向整条替换', () => {
    const startedAt = 1_700_000_000_000;
    for (const startFace of ['back', 'front'] as const) {
      const targetFace = startFace === 'back' ? 'front' : 'back';
      const faceUp = (face: 'back' | 'front') => face === 'front';
      const driver = createProductionFrameDriver();
      driver.setFrame(makeFrame({ petId: null, faceUpFirst: faceUp(startFace), timestamp: startedAt }), 1);
      const flipped = driver.setFrame(
        makeFrame({ petId: null, faceUpFirst: faceUp(targetFace), timestamp: startedAt }), 1,
      );
      expect(flipped.cardFlips).toEqual([
        { cardId: 'card-0', startFace, startedAt, durationMs: cardMotion.FLIP.durationMs },
      ]);
      for (const elapsedMs of [0, 130, 260, 390, 520]) {
        const sampled = driver.enrichFrame(withSceneTimestamp(flipped, startedAt + elapsedMs));
        const pose = sceneCardFlipPoseAt(sampled, 'card-0');
        expect(pose).not.toBeNull();
        expect(comparableFlipPose(pose!)).toEqual(cardMotion.flipPose({
          elapsedMs, startFace, durationMs: 520,
        }));
      }
      expect(driver.cleanupFrame(withSceneTimestamp(flipped, startedAt + 520)).cardFlips).toEqual([]);

      const reversing = createProductionFrameDriver();
      reversing.setFrame(makeFrame({ petId: null, faceUpFirst: faceUp(startFace), timestamp: startedAt }), 1);
      reversing.setFrame(makeFrame({ petId: null, faceUpFirst: faceUp(targetFace), timestamp: startedAt }), 1);
      const reversed = reversing.setFrame(
        makeFrame({ petId: null, faceUpFirst: faceUp(startFace), timestamp: startedAt + 130 }), 1,
      );
      expect(reversed.cardFlips).toEqual([
        { cardId: 'card-0', startFace: targetFace, startedAt: startedAt + 130, durationMs: 520 },
      ]);
      for (const elapsedMs of [0, 130, 260, 390, 520]) {
        const sampled = reversing.enrichFrame(withSceneTimestamp(reversed, startedAt + 130 + elapsedMs));
        const pose = sceneCardFlipPoseAt(sampled, 'card-0');
        expect(pose).not.toBeNull();
        expect(comparableFlipPose(pose!)).toEqual(cardMotion.flipPose({
          elapsedMs, startFace: targetFace, durationMs: 520,
        }));
      }
    }
  });

  it('预览新局/reducedMotion 不造翻面；epoch 与切宠清理旧条目', () => {
    const driver = createProductionFrameDriver();
    driver.setFrame(makeFrame({ faceUpFirst: false, timestamp: 0 }), 1);
    expect(driver.setFrame(makeFrame({ faceUpFirst: true, preview: true, timestamp: 10 }), 1).cardFlips).toEqual([]);
    driver.setFrame(makeFrame({ faceUpFirst: false, timestamp: 20 }), 1);
    expect(driver.setFrame(makeFrame({ faceUpFirst: true, timestamp: 30 }), 1).cardFlips).toHaveLength(1);
    expect(driver.setFrame(makeFrame({ faceUpFirst: true, timestamp: 40, reducedMotion: true }), 1).cardFlips).toEqual([]);
    driver.setFrame(makeFrame({ faceUpFirst: false, timestamp: 50 }), 1);
    expect(driver.setFrame(makeFrame({ faceUpFirst: true, timestamp: 60 }), 1).cardFlips).toHaveLength(1);
    expect(driver.setFrame(makeFrame({ faceUpFirst: true, timestamp: 70 }), 2).cardFlips).toEqual([]);
  });
});

describe('StageHost 生产钩子与唯一 RAF', () => {
  it('首帧 enrich 后即预载 atlas，动态至多一个 RAF，静态零 RAF', async () => {
    const canvas = new FakeCanvas();
    const driver = createProductionFrameDriver();
    const frame = makeFrame({ phase: 'active', effect: EFFECT, timestamp: 0 });
    driver.setFrame(frame, 1);
    let enrichCalls = 0;
    const host = new StageHost({
      canvas: canvas.asNative(),
      enrichFrame: (next) => { enrichCalls += 1; return driver.enrichFrame(next); },
      cleanupFrame: (next) => driver.cleanupFrame(next),
      continuousExtra: (next) => driver.continuousExtra(next),
    });
    await host.start(frame);
    expect(enrichCalls).toBeGreaterThan(0);
    expect(canvas.createdImages.map((image) => image.src)).toContain(PRODUCTION_PET_RIG_ATLASES['pu-tong']);
    expect(canvas.pendingCount).toBe(1);
    canvas.flushNext(16);
    expect(canvas.pendingCount).toBe(1);
    await host.setFrame(makeFrame({ phase: 'active', effect: EFFECT, timestamp: 32, reducedMotion: true }));
    expect(canvas.pendingCount).toBe(0);
    host.destroy();
  });

  it('StageHost 真实 RAF 以 epoch 同钟采样五个时刻，终态清条目并停表', async () => {
    const canvas = new FakeCanvas();
    const driver = createProductionFrameDriver();
    const startedAt = 1_700_000_000_000;
    let clock = startedAt;
    const frameTimes: number[] = [];
    const enrichedPoses: SceneCardFlipPose[] = [];
    const host = new StageHost({
      canvas: canvas.asNative(),
      now: () => clock,
      onSample: (sample) => { if (sample.kind === 'frame') frameTimes.push(sample.timestamp); },
      enrichFrame: (frame) => {
        const next = driver.enrichFrame(frame);
        const pose = sceneCardFlipPoseAt(next, 'card-0');
        if (pose !== null) enrichedPoses.push(pose);
        return next;
      },
      cleanupFrame: (frame) => driver.cleanupFrame(frame),
    });
    await host.start(driver.setFrame(
      makeFrame({ petId: null, faceUpFirst: false, timestamp: clock }), 1,
    ));
    await host.setFrame(driver.setFrame(
      makeFrame({ petId: null, faceUpFirst: true, timestamp: clock }), 1,
    ));
    expect(canvas.pendingCount).toBe(1);
    expect(enrichedPoses).toHaveLength(1);
    expect(comparableFlipPose(enrichedPoses[0]!)).toEqual(cardMotion.flipPose({
      elapsedMs: 0, startFace: 'back', durationMs: 520,
    }));
    expect(canvas.context.calls.some((call) => call.name === 'scale')).toBe(false);

    for (const elapsedMs of [130, 260, 390]) {
      clock = startedAt + elapsedMs;
      const before = canvas.context.calls.length;
      // 原生 RAF 时间戳故意使用另一时钟；StageHost 必须采用注入的 epoch now。
      canvas.flushNext(elapsedMs / 10);
      expect(canvas.pendingCount).toBe(1);
      const pose = enrichedPoses[enrichedPoses.length - 1]!;
      expect(comparableFlipPose(pose)).toEqual(cardMotion.flipPose({
        elapsedMs, startFace: 'back', durationMs: 520,
      }));
      const scales = canvas.context.calls.slice(before).filter((call) => call.name === 'scale');
      expect(scales).toEqual([{ name: 'scale', args: [pose.scaleX, pose.scaleY] }]);
    }

    clock = startedAt + 520;
    const beforeTerminal = canvas.context.calls.length;
    canvas.flushNext(52);
    expect(enrichedPoses).toHaveLength(5);
    expect(comparableFlipPose(enrichedPoses[4]!)).toEqual(cardMotion.flipPose({
      elapsedMs: 520, startFace: 'back', durationMs: 520,
    }));
    expect(driver.getSnapshot().pendingFlips).toBe(0);
    expect(canvas.pendingCount).toBe(0);
    expect(canvas.context.calls.slice(beforeTerminal).some((call) => call.name === 'scale')).toBe(false);
    expect(frameTimes).toEqual([
      startedAt, startedAt, startedAt + 130, startedAt + 260, startedAt + 390, startedAt + 520,
    ]);
    host.destroy();
  });

  it('stop/resume/destroy 取消旧 RAF；首帧富化失败仍按原帧可玩回退', async () => {
    const canvas = new FakeCanvas();
    const host = new StageHost({
      canvas: canvas.asNative(),
      enrichFrame: () => { throw new Error('enrich failed'); },
    });
    const frame = makeFrame({ phase: 'active', effect: EFFECT });
    await host.start(frame);
    expect(host.getMetrics().renderedFrames).toBe(1);
    expect(canvas.createdImages.map((image) => image.src).sort()).toEqual(['/fruit.png', '/pet.png']);
    const old = canvas.firstPendingId;
    host.stop();
    const stopped = host.getMetrics().renderedFrames;
    canvas.fire(old, 16);
    expect(host.getMetrics().renderedFrames).toBe(stopped);
    host.resume();
    expect(canvas.pendingCount).toBe(1);
    host.destroy();
    expect(host.getState()).toEqual({ running: false, destroyed: true, scheduled: false });
    expect(canvas.pendingCount).toBe(0);
  });
});

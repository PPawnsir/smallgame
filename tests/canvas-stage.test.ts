import { describe, expect, it } from 'vitest';
import type {
  CardViewModel,
  CompanionGuideProperties,
  MemoryBoardProperties,
} from '../miniprogram/components/shared/game-contract';
import type { PetSkillEffect } from '../miniprogram/utils/game';
import { computeGameLayout } from '../miniprogram/utils/mobile-layout';
import {
  buildSceneFrame,
  cardIdAtPoint,
  cardRectAt,
  SCENE_CARD_FLIP_DURATION_MS,
  SCENE_PET_RIG_SOURCE_SIZE,
  sceneCardFlipPose,
  sceneCardFlipPoseAt,
  sceneCardFlipPoseOngoing,
  sceneCardPerformanceAt,
  scenePetRigDestRect,
  sceneFrameNeedsContinuousFrames,
  sceneImageSources,
  scenePixelSize,
  scenePointToCanvasPixel,
  sceneTouchToPoint,
  withSceneTimestamp,
  type SceneCardFlip,
  type SceneFrame,
  type ScenePetRig,
  type ScenePetRigPart,
} from '../miniprogram/components/canvas-stage/scene-frame';
import type { Scene2DContext } from '../miniprogram/components/canvas-stage/renderer';
import { renderSceneFrame } from '../miniprogram/components/canvas-stage/renderer';
import { drawPetRig } from '../miniprogram/components/canvas-stage/pet-rig-renderer';
// @ts-expect-error Vitest ?raw 导入只用于锁定渲染层边界
import petRigRendererSource from '../miniprogram/components/canvas-stage/pet-rig-renderer?raw';
import {
  SCENE_THEME_IDS,
  type SceneThemeId,
} from '../miniprogram/components/canvas-stage/scene-theme';
import {
  StageHost,
  type StageHostSample,
} from '../miniprogram/components/canvas-stage/stage-host';
// @ts-expect-error Vitest ?raw 导入只用于锁定渲染层边界
import rendererSource from '../miniprogram/components/canvas-stage/renderer?raw';

type RafCallback = (timestamp: number) => void;

class FakeImage {
  width = 32;
  height = 32;
  onload: (...args: any[]) => any = () => undefined;
  onerror: (...args: any[]) => any = () => undefined;
  referrerPolicy = '';
  private source = '';

  get src(): string {
    return this.source;
  }

  set src(value: string) {
    this.source = value;
    // 与微信图片解码一样异步完成，且可控地复现 createImage 次数。
    void Promise.resolve().then(() => this.onload());
  }
}

class FakeContext {
  readonly calls: Array<{ name: string; args: readonly unknown[] }> = [];
  /** 每次 record 时记录当时的 globalAlpha，供翻面明暗叠加断言。 */
  readonly alphaAtCall: number[] = [];
  /** 每次 record 时记录当时的 fillStyle，供主题底色断言。 */
  readonly fillStyleAtCall: string[] = [];
  fillStyle = '';
  strokeStyle = '';
  lineWidth = 1;
  private alphaValue = 1;
  font = '';
  textAlign = 'start';
  textBaseline = 'alphabetic';

  get globalAlpha(): number {
    return this.alphaValue;
  }

  set globalAlpha(value: number) {
    this.alphaValue = value;
  }

  private record(name: string, args: readonly unknown[]): void {
    this.calls.push({ name, args });
    this.alphaAtCall.push(this.alphaValue);
    this.fillStyleAtCall.push(this.fillStyle);
  }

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
}

class FakeCanvas {
  width = 0;
  height = 0;
  readonly context = new FakeContext();
  readonly createdImages: FakeImage[] = [];
  readonly cancelled: number[] = [];
  private readonly pending = new Map<number, RafCallback>();
  private readonly allRequests = new Map<number, RafCallback>();
  private nextRafId = 0;

  getContext(_type: '2d'): Scene2DContext {
    return this.context as unknown as Scene2DContext;
  }

  createImage(): FakeImage {
    const image = new FakeImage();
    this.createdImages.push(image);
    return image;
  }

  requestAnimationFrame(callback: RafCallback): number {
    const id = ++this.nextRafId;
    this.pending.set(id, callback);
    this.allRequests.set(id, callback);
    return id;
  }

  cancelAnimationFrame(id: number): void {
    this.cancelled.push(id);
    this.pending.delete(id);
  }

  get pendingCount(): number {
    return this.pending.size;
  }

  get requestCount(): number {
    return this.allRequests.size;
  }

  get firstPendingId(): number {
    const id = this.pending.keys().next().value;
    if (typeof id !== 'number') throw new Error('No pending RAF');
    return id;
  }

  /** 可故意触发已取消的旧回调，验证世代守卫而非只验证 Map 删除。 */
  fire(id: number, timestamp: number): void {
    this.pending.delete(id);
    this.allRequests.get(id)?.(timestamp);
  }

  flushNext(timestamp: number): void {
    this.fire(this.firstPendingId, timestamp);
  }

  asNative(): WechatMiniprogram.Canvas {
    return this as unknown as WechatMiniprogram.Canvas;
  }
}

const EFFECT: PetSkillEffect = {
  petId: 'pu-tong',
  kind: 'candidates',
  anchorId: 'card-0',
  candidateIds: ['card-1', 'card-2'],
};

interface FrameOptions {
  phase?: 'idle' | 'casting' | 'active' | 'resolve';
  effect?: PetSkillEffect | null;
  reducedMotion?: boolean;
  dpr?: number;
  timestamp?: number;
  image?: string;
  cardFlips?: readonly SceneCardFlip[];
  scene?: string;
  ambientMotion?: boolean;
  petRig?: ScenePetRig | null;
}

function makeFrame(options: FrameOptions = {}): SceneFrame {
  const layout = computeGameLayout({
    viewportWidth: 390,
    viewportHeight: 844,
    safeAreaTop: 20,
    safeAreaBottom: 0,
    rows: 2,
    columns: 2,
    cardCount: 4,
    scene: 'playing',
  });
  const image = options.image ?? '/fruit.png';
  const cards: CardViewModel[] = Array.from({ length: 4 }, (_, index) => ({
    id: `card-${index}`,
    symbol: index % 2 === 0 ? '🍎' : '🍐',
    image,
    faceUp: index === 0,
    selected: index === 0,
    mismatch: false,
    matched: false,
    hint: false,
    preview: false,
    candidate: false,
    directionAnchor: false,
    precise: false,
    skillAnchor: false,
  }));
  const board: MemoryBoardProperties = {
    cards,
    rows: 2,
    columns: 2,
    interactive: true,
    progress: { matchedPairs: 0, totalPairs: 2, progressText: '0 / 2 对共鸣', pips: [false, false] },
    skill: { kind: 'none', petId: '', anchorId: '' },
    phase: options.phase ?? 'idle',
    boardTheme: 'none',
    staticBoardTheme: 'none',
    layoutRpx: layout,
  };
  const pet: CompanionGuideProperties = {
    hasPet: true,
    petId: 'pu-tong',
    petName: '蒲瞳',
    petImage: '/pet.png',
    skillKind: 'candidates',
    skillName: '候选区域',
    phase: options.phase ?? 'idle',
    petMotion: 'leaf-gaze',
    staticPetMotion: 'leaf-gaze-static',
    petFacing: 'front',
    directionLabel: '',
    directionArrow: '',
    guide: '测试',
    meetLabel: '',
    compact: false,
  };
  return buildSceneFrame({
    board,
    pet,
    layout,
    phase: options.phase,
    effect: options.effect,
    reducedMotion: options.reducedMotion,
    dpr: options.dpr,
    timestamp: options.timestamp,
    cardFlips: options.cardFlips,
    scene: options.scene,
    ambientMotion: options.ambientMotion,
    petRig: options.petRig,
  });
}

const RIG_ATLAS = '/pet-rig-atlas.png';

/** 测试用 rig 部件：默认 64² 切片、中心枢轴、zIndex 0、不透明。 */
function makeRigPart(
  overrides: Partial<ScenePetRigPart> & Pick<ScenePetRigPart, 'id'>,
): ScenePetRigPart {
  return {
    sourceRect: { x: 0, y: 0, width: 64, height: 64 },
    pivot: { x: 32, y: 32 },
    zIndex: 0,
    ...overrides,
  };
}

function rigOf(parts: readonly ScenePetRigPart[]): ScenePetRig {
  return { atlasSrc: RIG_ATLAS, parts };
}

describe('SceneFrame 纯构建与坐标换算', () => {
  it('DPR 只缩放 backing store，首卡与间隙命中仍使用逻辑坐标', () => {
    const frame = makeFrame({ dpr: 2.5, timestamp: 123 });
    expect(frame).toMatchObject({ width: 390, height: 844, dpr: 2.5, timestamp: 123 });
    expect(Object.getPrototypeOf(frame)).toBe(Object.prototype);
    expect(Object.getPrototypeOf(frame.skill)).toBe(Object.prototype);
    expect(scenePixelSize(frame)).toEqual({ width: 975, height: 2110 });

    const first = cardRectAt(frame.layout, 0);
    expect(first).not.toBeNull();
    if (first === null) return;
    const center = { x: first.x + first.width / 2, y: first.y + first.height / 2 };
    expect(scenePointToCanvasPixel(center, frame)).toEqual({ x: center.x * 2.5, y: center.y * 2.5 });
    expect(cardIdAtPoint(frame, center)).toBe('card-0');
    expect(sceneTouchToPoint(center, frame)).toEqual(center);
    expect(sceneTouchToPoint({ x: -1, y: center.y }, frame)).toBeNull();
    expect(sceneTouchToPoint({ x: Number.NaN, y: 0 }, frame)).toBeNull();

    const gapX = first.x + first.width + frame.layout.board.gapX / 2;
    expect(cardIdAtPoint(frame, { x: gapX, y: center.y })).toBeNull();
    expect(sceneImageSources(frame)).toEqual(['/fruit.png', '/pet.png']);
  });

  it('只有非减少动态的技能 casting/active 帧需要连续 RAF', () => {
    expect(sceneFrameNeedsContinuousFrames(makeFrame())).toBe(false);
    expect(sceneFrameNeedsContinuousFrames(makeFrame({ phase: 'active', effect: EFFECT }))).toBe(true);
    expect(sceneFrameNeedsContinuousFrames(makeFrame({ phase: 'casting', effect: EFFECT }))).toBe(true);
    expect(sceneFrameNeedsContinuousFrames(makeFrame({ phase: 'resolve', effect: EFFECT }))).toBe(false);
    expect(
      sceneFrameNeedsContinuousFrames(
        makeFrame({ phase: 'active', effect: EFFECT, reducedMotion: true }),
      ),
    ).toBe(false);
  });
});

describe('SceneFrame 翻面视觉输入与共享姿势函数', () => {
  it('缺省 cardFlips 归一为空数组，不影响既有连续帧判定与命中', () => {
    const frame = makeFrame();
    expect(frame.cardFlips).toEqual([]);
    expect(sceneFrameNeedsContinuousFrames(frame)).toBe(false);
    expect(sceneCardFlipPoseAt(frame, 'card-0')).toBeNull();
  });

  it('520ms easeInOutCubic：中点恰好换面一次、scaleX=|cos|、终态复位', () => {
    const flip: SceneCardFlip = { cardId: 'card-1', startFace: 'back', startedAt: 0 };
    expect(SCENE_CARD_FLIP_DURATION_MS).toBe(520);

    const start = sceneCardFlipPose(flip, 0, false);
    expect(start.durationMs).toBe(520);
    expect(start.progress).toBe(0);
    expect(start.eased).toBe(0);
    expect(start.face).toBe('back');
    expect(start.faceUp).toBe(false);
    expect(start.faceSwapCount).toBe(0);
    expect(start.scaleX).toBeCloseTo(1, 12);
    expect(start.scaleY).toBeCloseTo(1, 12);
    expect(start.brightness).toBeCloseTo(1, 12);
    expect(sceneCardFlipPoseOngoing(start)).toBe(true);

    // progress=0.25（elapsed=130）：未到中点，仍是起始面，缩放按 |cos(pi*ease)|。
    const quarter = sceneCardFlipPose(flip, 130, false);
    expect(quarter.progress).toBeCloseTo(0.25, 12);
    expect(quarter.eased).toBeCloseTo(4 * 0.25 * 0.25 * 0.25, 12);
    expect(quarter.face).toBe('back');
    expect(quarter.faceSwapCount).toBe(0);
    expect(quarter.scaleX).toBeCloseTo(Math.abs(Math.cos(Math.PI * quarter.eased)), 12);
    expect(quarter.scaleY).toBeCloseTo(1 - 0.08 * Math.sin(Math.PI * quarter.eased), 12);
    expect(quarter.brightness).toBeCloseTo(0.62 + 0.38 * quarter.scaleX, 12);

    // 中点（elapsed=260，progress=0.5）：恰好换面一次。
    const mid = sceneCardFlipPose(flip, 260, false);
    expect(mid.progress).toBe(0.5);
    expect(mid.eased).toBe(0.5);
    expect(mid.face).toBe('front');
    expect(mid.faceUp).toBe(true);
    expect(mid.faceSwapCount).toBe(1);
    expect(mid.scaleX).toBeCloseTo(0, 12);
    expect(mid.brightness).toBeCloseTo(0.62, 12);
    expect(sceneCardFlipPose(flip, 259.999, false).face).toBe('back');
    expect(sceneCardFlipPose(flip, 260.001, false).face).toBe('front');

    // 全程逐毫秒扫描：恰好换面一次（双向都成立）。
    for (const startFace of ['back', 'front'] as const) {
      const lineFlip: SceneCardFlip = { cardId: 'card-1', startFace, startedAt: 0 };
      let swaps = 0;
      let previous: string | null = null;
      for (let t = 0; t <= 520; t += 1) {
        const face = sceneCardFlipPose(lineFlip, t, false).face;
        if (previous !== null && face !== previous) swaps += 1;
        previous = face;
      }
      expect(swaps).toBe(1);
    }

    // progress=0.75 与终态：后半程是目标面，520ms 复位。
    const threeQuarters = sceneCardFlipPose(flip, 390, false);
    expect(threeQuarters.progress).toBeCloseTo(0.75, 12);
    expect(threeQuarters.eased).toBeCloseTo(1 - Math.pow(-2 * 0.75 + 2, 3) / 2, 12);
    expect(threeQuarters.face).toBe('front');
    const end = sceneCardFlipPose(flip, 520, false);
    expect(end.progress).toBe(1);
    expect(end.scaleX).toBeCloseTo(1, 12);
    expect(end.scaleY).toBeCloseTo(1, 12);
    expect(end.brightness).toBeCloseTo(1, 12);
    expect(sceneCardFlipPoseOngoing(end)).toBe(false);
    expect(sceneCardFlipPose(flip, 600, false).progress).toBe(1);
  });

  it('反向翻面（front→back）与 reducedMotion 立即终态', () => {
    const reverse: SceneCardFlip = { cardId: 'card-2', startFace: 'front', startedAt: 10 };
    expect(sceneCardFlipPose(reverse, 10, false).face).toBe('front');
    expect(sceneCardFlipPose(reverse, 10, false).faceSwapCount).toBe(0);
    // 中点 = startedAt + 260 = 270：此刻精确换到背面。
    expect(sceneCardFlipPose(reverse, 269.999, false).face).toBe('front');
    expect(sceneCardFlipPose(reverse, 270, false).face).toBe('back');
    expect(sceneCardFlipPose(reverse, 270, false).faceUp).toBe(false);
    expect(sceneCardFlipPose(reverse, 270, false).faceSwapCount).toBe(1);
    expect(sceneCardFlipPose(reverse, 270.001, false).face).toBe('back');

    // reducedMotion：elapsed=0 即目标面，无缩放/明暗动画。
    const reduced = sceneCardFlipPose(reverse, 10, true);
    expect(reduced.face).toBe('back');
    expect(reduced.faceUp).toBe(false);
    expect(reduced.scaleX).toBe(1);
    expect(reduced.scaleY).toBe(1);
    expect(reduced.brightness).toBe(1);
    expect(reduced.reducedMotion).toBe(true);
    expect(sceneCardFlipPoseOngoing(reduced)).toBe(false);

    // 非法 durationMs 回落到 520；时间倒流按 0 处理（不产生负进度）。
    expect(sceneCardFlipPose({ ...reverse, durationMs: -5 }, 130, false).durationMs).toBe(520);
    expect(sceneCardFlipPose(reverse, 5, false).elapsedMs).toBe(0);
  });

  it('sceneFrameNeedsContinuousFrames：有效翻面与技能效果都为 true', () => {
    const flip: SceneCardFlip = { cardId: 'card-1', startFace: 'back', startedAt: 0 };
    expect(sceneFrameNeedsContinuousFrames(makeFrame({ cardFlips: [flip], timestamp: 0 }))).toBe(true);
    expect(sceneFrameNeedsContinuousFrames(makeFrame({ cardFlips: [flip], timestamp: 519 }))).toBe(true);
    // 翻面已走完：不再需要连续帧。
    expect(sceneFrameNeedsContinuousFrames(makeFrame({ cardFlips: [flip], timestamp: 520 }))).toBe(false);
    // reducedMotion 立即终态。
    expect(
      sceneFrameNeedsContinuousFrames(makeFrame({ cardFlips: [flip], timestamp: 0, reducedMotion: true })),
    ).toBe(false);
    // 技能收尾（resolve）后翻面仍驱动连续帧：两者共存。
    expect(
      sceneFrameNeedsContinuousFrames(
        makeFrame({ phase: 'resolve', effect: EFFECT, cardFlips: [flip], timestamp: 100 }),
      ),
    ).toBe(true);
    expect(
      sceneFrameNeedsContinuousFrames(makeFrame({ phase: 'resolve', effect: EFFECT, timestamp: 100 })),
    ).toBe(false);
  });

  it('buildSceneFrame 透传 cardFlips，withSceneTimestamp 只推进时间并保留条目', () => {
    const flips: readonly SceneCardFlip[] = [
      { cardId: 'card-1', startFace: 'front', startedAt: 40, durationMs: 300 },
    ];
    const frame = makeFrame({ cardFlips: flips, timestamp: 60 });
    expect(frame.cardFlips).toEqual(flips);
    const pose = sceneCardFlipPoseAt(frame, 'card-1');
    expect(pose).not.toBeNull();
    expect(pose?.durationMs).toBe(300);
    expect(pose?.elapsedMs).toBe(20);
    expect(pose?.face).toBe('front');
    // 缺省（未声明 durationMs）的条目按 520 计。
    expect(sceneCardFlipPoseAt(makeFrame({ cardFlips: [{ cardId: 'card-1', startFace: 'back', startedAt: 0 }] }), 'card-1')?.durationMs).toBe(520);

    const advanced = withSceneTimestamp(frame, 200);
    expect(advanced.cardFlips).toEqual(flips);
    expect(sceneCardFlipPoseAt(advanced, 'card-1')?.progress).toBeCloseTo(160 / 300, 12);
    expect(sceneCardFlipPoseAt(advanced, 'card-0')).toBeNull();
  });
});

describe('Renderer 翻面中间面、卡心缩放与明暗', () => {
  const images = new Map<string, FakeImage>([
    ['/fruit.png', new FakeImage()],
    ['/pet.png', new FakeImage()],
  ]);
  const fruit = images.get('/fruit.png')!;
  const pet = images.get('/pet.png')!;

  function render(frame: SceneFrame): FakeContext {
    const context = new FakeContext();
    renderSceneFrame(frame, context as unknown as Scene2DContext, images);
    return context;
  }

  function dimRects(context: FakeContext): Array<readonly unknown[]> {
    return context.calls
      .map((call, index) => ({ call, alpha: context.alphaAtCall[index] ?? 1 }))
      .filter(({ call, alpha }) => call.name === 'fillRect' && alpha < 1)
      .map(({ call }) => call.args);
  }

  function fruitDraws(context: FakeContext): Array<{ name: string; args: readonly unknown[] }> {
    return context.calls.filter((call) => call.name === 'drawImage' && call.args[0] === fruit);
  }

  it('缺 cardFlips / 空数组：调用序列与旧原生渲染完全一致', () => {
    const plain = render(makeFrame({ timestamp: 130 }));
    const emptyFlips = render(makeFrame({ timestamp: 130, cardFlips: [] }));
    expect(emptyFlips.calls).toEqual(plain.calls);
    expect(dimRects(plain)).toHaveLength(0);
    expect(dimRects(emptyFlips)).toHaveLength(0);
    // 正面卡与宠物图都按整卡/整域几何绘制（未被缩放）。
    expect(fruitDraws(plain)).toHaveLength(1);
    expect(plain.calls.some((call) => call.name === 'drawImage' && call.args[0] === pet)).toBe(true);
  });

  it('前半程绘制起始面：卡心 translate+scale，原尺寸卡面后再压暗', () => {
    // card-0 的 VM faceUp=true（selected）；progress=0.25 < 0.5 仍画背面。
    const frame = makeFrame({
      timestamp: 130,
      cardFlips: [{ cardId: 'card-0', startFace: 'back', startedAt: 0 }],
    });
    const context = render(frame);
    expect(fruitDraws(context)).toHaveLength(0);
    expect(context.calls.filter((call) => call.name === 'fillText')).toHaveLength(0);

    const pose = sceneCardFlipPoseAt(frame, 'card-0');
    expect(pose).not.toBeNull();
    if (pose === null) return;
    const rect = cardRectAt(frame.layout, 0);
    if (rect === null) throw new Error('Missing first card');
    const translate = context.calls.findIndex((call) => call.name === 'translate'
      && call.args[0] === rect.x + rect.width / 2 && call.args[1] === rect.y + rect.height / 2);
    expect(translate).toBeGreaterThan(0);
    expect(context.calls[translate - 1]).toEqual({ name: 'save', args: [] });
    expect(context.calls[translate + 1]).toEqual({
      name: 'scale', args: [pose.scaleX, pose.scaleY],
    });
    // 明暗叠加与原尺寸卡面共用同一变换；不可按缩放矩形重算卡背标记/图片 padding。
    const dim = context.calls
      .map((call, index) => ({ call, alpha: context.alphaAtCall[index] ?? 1 }))
      .filter(({ call, alpha }) => call.name === 'fillRect' && alpha < 1);
    expect(dim).toHaveLength(1);
    expect(dim[0]!.call.args).toEqual([-rect.width / 2, -rect.height / 2, rect.width, rect.height]);
    expect(dim[0]!.alpha).toBeCloseTo(1 - pose.brightness, 12);
    expect(context.calls.some((call, index) => index > translate && call.name === 'restore')).toBe(true);
  });

  it('后半程绘制目标面：图片保持原几何参数，由 context scale 完成中间帧缩放', () => {
    const frame = makeFrame({
      timestamp: 390,
      cardFlips: [{ cardId: 'card-0', startFace: 'back', startedAt: 0 }],
    });
    const context = render(frame);
    const draws = fruitDraws(context);
    expect(draws).toHaveLength(1);
    const plainDraws = fruitDraws(render(makeFrame({ timestamp: 390 })));
    expect(plainDraws).toHaveLength(1);
    const rect = cardRectAt(frame.layout, 0)!;
    const side = plainDraws[0]!.args[3] as number;
    // 与 Lab 卡片母版一致：保留原尺寸与 padding，卡心坐标系由 translate+scale 提供。
    expect(draws[0]!.args).toEqual([
      fruit,
      -rect.width / 2 + (rect.width - side) / 2,
      -rect.height / 2 + (rect.height - side) / 2,
      side,
      side,
    ]);
    const pose = sceneCardFlipPoseAt(frame, 'card-0')!;
    const drawIndex = context.calls.indexOf(draws[0]!);
    const scales = context.calls.filter((call, index) => index < drawIndex && call.name === 'scale');
    expect(scales).toEqual([{ name: 'scale', args: [pose.scaleX, pose.scaleY] }]);
    expect(dimRects(context)).toEqual([[-rect.width / 2, -rect.height / 2, rect.width, rect.height]]);
  });

  it('260ms 精确换面一次且中点最暗；520ms 绘制序列回到原生终态', () => {
    const flip: SceneCardFlip = { cardId: 'card-0', startFace: 'back', startedAt: 0 };
    const midpointFrame = makeFrame({ timestamp: 260, cardFlips: [flip] });
    const midpoint = render(midpointFrame);
    expect(fruitDraws(midpoint)).toHaveLength(1);
    const midpointPose = sceneCardFlipPoseAt(midpointFrame, 'card-0')!;
    expect(midpointPose.faceSwapCount).toBe(1);
    expect(midpointPose.brightness).toBeCloseTo(0.62, 12);
    expect(midpoint.calls).toContainEqual({
      name: 'scale', args: [midpointPose.scaleX, midpointPose.scaleY],
    });
    expect(midpoint.alphaAtCall.some((alpha) => Math.abs(alpha - 0.38) < 1e-12)).toBe(true);

    const terminal = render(makeFrame({ timestamp: 520, cardFlips: [flip] }));
    const plain = render(makeFrame({ timestamp: 520 }));
    expect(terminal.calls).toEqual(plain.calls);
    expect(dimRects(terminal)).toHaveLength(0);
  });

  it('reducedMotion 翻面立即终态：整卡几何、无明暗叠加，序列等同无翻面', () => {
    const plain = render(makeFrame({ timestamp: 130 }));
    const reduced = render(makeFrame({
      timestamp: 130,
      reducedMotion: true,
      cardFlips: [{ cardId: 'card-0', startFace: 'back', startedAt: 0 }],
    }));
    expect(reduced.calls).toEqual(plain.calls);
    expect(dimRects(reduced)).toHaveLength(0);
  });
});

describe('SceneFrame petRig 输入与图源', () => {
  it('缺省归一为 null；rig 透传（含部件数组与变换）；withSceneTimestamp 保留；图源追加 atlasSrc', () => {
    expect(makeFrame().petRig).toBeNull();
    expect(makeFrame({ petRig: null }).petRig).toBeNull();
    const parts: readonly ScenePetRigPart[] = [
      makeRigPart({ id: 'shadow', zIndex: 0, opacity: 0.9 }),
      makeRigPart({ id: 'body', zIndex: 10, translate: { x: 4, y: -9 }, rotate: 3, scale: { x: 1.03, y: 0.97 } }),
    ];
    const rig: ScenePetRig = { atlasSrc: RIG_ATLAS, parts };
    const frame = makeFrame({ petRig: rig, timestamp: 60 });
    expect(frame.petRig).toEqual(rig);
    expect(frame.petRig?.parts).toEqual(parts);
    expect(Object.getPrototypeOf(frame)).toBe(Object.prototype);
    // 时间推进不丢 rig（适配器逐帧换新 VM，帧本身只透传）。
    expect(withSceneTimestamp(frame, 200).petRig).toEqual(rig);
    // 图源：卡图 + 旧 petImage 整图（回退需要）+ rig atlas。
    expect(sceneImageSources(frame)).toEqual(['/fruit.png', '/pet.png', RIG_ATLAS]);
    expect(sceneImageSources(makeFrame())).toEqual(['/fruit.png', '/pet.png']);
    expect(SCENE_PET_RIG_SOURCE_SIZE).toBe(512);
  });
});

describe('Renderer petRig 部件绘制与整图回退', () => {
  const rigImages = new Map<string, FakeImage>([
    ['/fruit.png', new FakeImage()],
    ['/pet.png', new FakeImage()],
    [RIG_ATLAS, new FakeImage()],
  ]);
  const atlas = rigImages.get(RIG_ATLAS)!;
  const pet = rigImages.get('/pet.png')!;
  const fruit = rigImages.get('/fruit.png')!;

  function render(frame: SceneFrame, images: ReadonlyMap<string, FakeImage> = rigImages): FakeContext {
    const context = new FakeContext();
    renderSceneFrame(frame, context as unknown as Scene2DContext, images);
    return context;
  }

  function rigDraws(context: FakeContext): Array<{ name: string; args: readonly unknown[] }> {
    return context.calls.filter((call) => call.name === 'drawImage' && call.args[0] === atlas);
  }

  function petDraws(context: FakeContext): Array<{ name: string; args: readonly unknown[] }> {
    return context.calls.filter((call) => call.name === 'drawImage' && call.args[0] === pet);
  }

  function fruitDraws(context: FakeContext): Array<{ name: string; args: readonly unknown[] }> {
    return context.calls.filter((call) => call.name === 'drawImage' && call.args[0] === fruit);
  }

  function dimRects(context: FakeContext): Array<readonly unknown[]> {
    return context.calls
      .map((call, index) => ({ call, alpha: context.alphaAtCall[index] ?? 1 }))
      .filter(({ call, alpha }) => call.name === 'fillRect' && alpha < 1)
      .map(({ call }) => call.args);
  }

  it('无 rig / parts 为空 / atlas 未预加载：调用序列与旧整图渲染完全一致（deepEqual）', () => {
    const plain = render(makeFrame({ timestamp: 130 }));
    expect(petDraws(plain)).toHaveLength(1);

    // parts 为空：rig 判定不可用，回退整图。
    const emptyRig = render(makeFrame({ timestamp: 130, petRig: rigOf([]) }));
    expect(emptyRig.calls).toEqual(plain.calls);
    expect(petDraws(emptyRig)).toHaveLength(1);

    // atlas 未预加载：有部件也整体回退整图（生产上图片迟到不空白）。
    const withoutAtlas = new Map(rigImages);
    withoutAtlas.delete(RIG_ATLAS);
    const missing = render(
      makeFrame({ timestamp: 130, petRig: rigOf([makeRigPart({ id: 'body', zIndex: 10 })]) }),
      withoutAtlas,
    );
    expect(missing.calls).toEqual(plain.calls);
    expect(petDraws(missing)).toHaveLength(1);
    expect(rigDraws(missing)).toHaveLength(0);
  });

  it('drawPetRig 直接调用：空部件或 atlas 缺失返回 false（回退信号）且零指令', () => {
    const context = new FakeContext();
    const frame = makeFrame();
    expect(drawPetRig(rigOf([]), frame, context as unknown as Scene2DContext, rigImages)).toBe(false);
    expect(
      drawPetRig(
        rigOf([makeRigPart({ id: 'body' })]),
        frame,
        context as unknown as Scene2DContext,
        new Map<string, FakeImage>(),
      ),
    ).toBe(false);
    expect(context.calls).toHaveLength(0);
  });

  it('按 zIndex 升序绘制、同值保持 VM 数组顺序；id（含 pose-side/pose-ring-wing）不参与过滤', () => {
    const parts: ScenePetRigPart[] = [
      makeRigPart({ id: 'head', zIndex: 20, sourceRect: { x: 300, y: 0, width: 64, height: 64 } }),
      makeRigPart({ id: 'shadow', zIndex: 0, sourceRect: { x: 0, y: 0, width: 64, height: 64 } }),
      makeRigPart({ id: 'tail-b', zIndex: 10, sourceRect: { x: 200, y: 0, width: 64, height: 64 } }),
      makeRigPart({ id: 'pose-ring-wing-left', zIndex: 5, sourceRect: { x: 100, y: 0, width: 64, height: 64 } }),
      makeRigPart({ id: 'tail-a', zIndex: 10, sourceRect: { x: 150, y: 0, width: 64, height: 64 } }),
    ];
    const context = render(makeFrame({ timestamp: 130, petRig: rigOf(parts) }));
    // 顺序 = shadow(0) → pose-ring-wing-left(5) → tail-b/tail-a(同 10，按 VM 数组序) → head(20)。
    expect(rigDraws(context).map((call) => call.args[1])).toEqual([0, 100, 200, 150, 300]);
    // rig 命中：不再画旧 petImage 整图。
    expect(petDraws(context)).toHaveLength(0);
  });

  it('枢轴几何：translate 到 (translate+pivot)*k、切片偏移 (sourceRect-pivot)*k、绕枢轴 rotate/scale', () => {
    const frame = makeFrame({
      timestamp: 130,
      petRig: rigOf([
        makeRigPart({
          id: 'tail',
          zIndex: 10,
          sourceRect: { x: 182, y: 0, width: 64, height: 63 },
          pivot: { x: 214, y: 30 },
          translate: { x: -8, y: 12 },
          rotate: -14,
          scale: { x: 1.04, y: 0.96 },
          opacity: 0.8,
        }),
      ]),
    });
    const context = render(frame);
    const region = frame.layout.companion;
    const side = Math.min(region.width, region.height, 96);
    const k = side / SCENE_PET_RIG_SOURCE_SIZE;
    const destX = region.left + (region.width - side) / 2;
    const destY = frame.layout.safeAreaTop + region.top + (region.height - side) / 2;

    // 9 参 drawImage：atlas + 源切片 + 目标几何；切片偏移不含 translate——
    // 枢轴与切片同时平移，偏移相抵（与设计侧 pivot 变换语义逐位等价）。
    const draws = rigDraws(context);
    expect(draws).toHaveLength(1);
    expect(draws[0]!.args).toEqual([
      atlas,
      182,
      0,
      64,
      63,
      (182 - 214) * k,
      (0 - 30) * k,
      64 * k,
      63 * k,
    ]);
    const translate = context.calls.find((call) => call.name === 'translate');
    expect(translate).toBeDefined();
    expect(translate!.args).toEqual([destX + (-8 + 214) * k, destY + (12 + 30) * k]);
    expect(context.calls.find((call) => call.name === 'rotate')?.args).toEqual([
      (-14 * Math.PI) / 180,
    ]);
    expect(context.calls.find((call) => call.name === 'scale')?.args).toEqual([1.04, 0.96]);
    // drawImage 当时的 globalAlpha 即部件透明度。
    const drawIndex = context.calls.indexOf(draws[0]!);
    expect(context.alphaAtCall[drawIndex]).toBe(0.8);
    // 每部件 save/restore 成对：变换不外溢到技能环等后续绘制。
    expect(context.calls.filter((call) => call.name === 'save')).toHaveLength(2);
    expect(context.calls.filter((call) => call.name === 'restore')).toHaveLength(2);
  });

  it('不同枢轴改变变换中心；切片偏移随枢轴联动', () => {
    const rect = { x: 182, y: 0, width: 64, height: 63 };
    const context = render(makeFrame({
      timestamp: 130,
      petRig: rigOf([
        makeRigPart({ id: 'center', zIndex: 10, sourceRect: rect, pivot: { x: 214, y: 31 }, rotate: 6 }),
        makeRigPart({ id: 'corner', zIndex: 11, sourceRect: rect, pivot: { x: 182, y: 0 }, rotate: 6 }),
      ]),
    }));
    const frame = makeFrame();
    const region = frame.layout.companion;
    const side = Math.min(region.width, region.height, 96);
    const k = side / SCENE_PET_RIG_SOURCE_SIZE;
    const destX = region.left + (region.width - side) / 2;
    const destY = frame.layout.safeAreaTop + region.top + (region.height - side) / 2;
    const translates = context.calls.filter((call) => call.name === 'translate');
    expect(translates).toHaveLength(2);
    expect(translates[0]!.args).toEqual([destX + 214 * k, destY + 31 * k]);
    expect(translates[1]!.args).toEqual([destX + 182 * k, destY + 0 * k]);
    // 同一切片绕不同枢轴：目标偏移相应不同。
    expect(rigDraws(context)[0]!.args.slice(5)).toEqual([(182 - 214) * k, (0 - 31) * k, 64 * k, 63 * k]);
    expect(rigDraws(context)[1]!.args.slice(5)).toEqual([(182 - 182) * k, (0 - 0) * k, 64 * k, 63 * k]);
  });

  it('opacity<=0 的部件不绘制（关键姿势淡出即隐藏）；>1 钳制为 1；identity 不产生 rotate/scale', () => {
    const context = render(makeFrame({
      timestamp: 130,
      petRig: rigOf([
        makeRigPart({ id: 'body', zIndex: 10, sourceRect: { x: 0, y: 0, width: 64, height: 64 } }),
        makeRigPart({ id: 'pose-side-body', zIndex: 5, opacity: 0, sourceRect: { x: 100, y: 0, width: 64, height: 64 } }),
        makeRigPart({ id: 'head', zIndex: 20, opacity: 2, sourceRect: { x: 200, y: 0, width: 64, height: 64 } }),
      ]),
    }));
    expect(rigDraws(context).map((call) => call.args[1])).toEqual([0, 200]);
    const headIndex = context.calls.indexOf(rigDraws(context)[1]!);
    expect(context.alphaAtCall[headIndex]).toBe(1);
    expect(context.calls.some((call) => call.name === 'rotate')).toBe(false);
    expect(context.calls.some((call) => call.name === 'scale')).toBe(false);
  });

  it('关键姿势：逗号尾 pose-side 淡入、团翼仔 pose-ring-wing 淡入、蒲瞳表情独立替换均按 VM 绘制', () => {
    // 逗号尾 active：常规部件淡出（opacity 0 不画），pose-side-* 淡入。
    const douHaoWei = render(makeFrame({
      timestamp: 500,
      petRig: rigOf([
        makeRigPart({ id: 'body', zIndex: 10, opacity: 0, sourceRect: { x: 0, y: 0, width: 64, height: 64 } }),
        makeRigPart({ id: 'pose-side-body', zIndex: 10, sourceRect: { x: 100, y: 0, width: 64, height: 64 } }),
        makeRigPart({ id: 'pose-side-shadow', zIndex: 0, opacity: 0.8, sourceRect: { x: 200, y: 0, width: 64, height: 64 } }),
      ]),
    }));
    expect(rigDraws(douHaoWei).map((call) => call.args[1])).toEqual([200, 100]);

    // 团翼仔 active：常规翼淡出、合环翼淡入（0.86 初始缩放），环心部件缩至 0.48。
    const tuanYiZai = render(makeFrame({
      timestamp: 500,
      petRig: rigOf([
        makeRigPart({ id: 'wing-left', zIndex: 8, opacity: 0, sourceRect: { x: 0, y: 0, width: 64, height: 64 } }),
        makeRigPart({ id: 'wing-right', zIndex: 8, opacity: 0, sourceRect: { x: 50, y: 0, width: 64, height: 64 } }),
        makeRigPart({ id: 'pose-ring-wing-left', zIndex: 8, scale: { x: 0.86, y: 0.86 }, sourceRect: { x: 100, y: 0, width: 64, height: 64 } }),
        makeRigPart({ id: 'pose-ring-wing-right', zIndex: 8, scale: { x: 0.86, y: 0.86 }, sourceRect: { x: 150, y: 0, width: 64, height: 64 } }),
        makeRigPart({ id: 'body', zIndex: 10, translate: { x: 1.5, y: 79.5 }, scale: { x: 0.48, y: 0.48 }, sourceRect: { x: 200, y: 0, width: 64, height: 64 } }),
      ]),
    }));
    expect(rigDraws(tuanYiZai).map((call) => call.args[1])).toEqual([100, 150, 200]);
    expect(tuanYiZai.calls.filter((call) => call.name === 'scale').map((call) => call.args)).toEqual([
      [0.86, 0.86],
      [0.86, 0.86],
      [0.48, 0.48],
    ]);

    // 蒲瞳 resolve：头淡出、开心表情独立部件同帧淡入。
    const puTong = render(makeFrame({
      timestamp: 500,
      petRig: rigOf([
        makeRigPart({ id: 'head', zIndex: 20, opacity: 0, sourceRect: { x: 0, y: 0, width: 64, height: 64 } }),
        makeRigPart({ id: 'expression-joy', zIndex: 21, sourceRect: { x: 100, y: 0, width: 64, height: 64 } }),
      ]),
    }));
    expect(rigDraws(puTong).map((call) => call.args[1])).toEqual([100]);
  });

  it('reducedMotion 帧消费静态终态 VM：宠物绘制与普通帧逐指令一致', () => {
    const rig = rigOf([
      makeRigPart({ id: 'shadow', zIndex: 0, opacity: 0.9 }),
      makeRigPart({ id: 'body', zIndex: 10, translate: { x: 0, y: -12 }, scale: { x: 1.03, y: 0.97 } }),
      makeRigPart({ id: 'expression-joy', zIndex: 21 }),
    ]);
    const normal = render(makeFrame({ timestamp: 500, petRig: rig }));
    const reduced = render(makeFrame({ timestamp: 500, petRig: rig, reducedMotion: true }));
    expect(reduced.calls).toEqual(normal.calls);
    expect(reduced.alphaAtCall).toEqual(normal.alphaAtCall);
    expect(reduced.fillStyleAtCall).toEqual(normal.fillStyleAtCall);
  });

  it('非法部件几何（非有限/非正宽高/枢轴非有限）单个跳过，不拖垮其余部件', () => {
    const context = render(makeFrame({
      timestamp: 130,
      petRig: rigOf([
        makeRigPart({ id: 'bad-rect', zIndex: 5, sourceRect: { x: Number.NaN, y: 0, width: 64, height: 64 } }),
        makeRigPart({ id: 'zero-rect', zIndex: 6, sourceRect: { x: 0, y: 0, width: 0, height: 64 } }),
        makeRigPart({ id: 'bad-pivot', zIndex: 7, pivot: { x: Number.POSITIVE_INFINITY, y: 0 } }),
        makeRigPart({ id: 'good', zIndex: 10, sourceRect: { x: 100, y: 0, width: 64, height: 64 } }),
      ]),
    }));
    expect(rigDraws(context).map((call) => call.args[1])).toEqual([100]);
  });

  it('与翻面/主题共存：卡面与背景指令不受 rig 影响，宠物段替换为部件指令', () => {
    const flip: SceneCardFlip = { cardId: 'card-0', startFace: 'back', startedAt: 0 };
    const rig = rigOf([
      makeRigPart({ id: 'shadow', zIndex: 0 }),
      makeRigPart({ id: 'body', zIndex: 10, translate: { x: 0, y: -12 } }),
    ]);

    // 翻面中：卡面图几何与明暗叠加逐位一致（rig 只动宠物段）。
    const plainFlip = render(makeFrame({ timestamp: 390, cardFlips: [flip] }));
    const rigFlip = render(makeFrame({ timestamp: 390, cardFlips: [flip], petRig: rig }));
    expect(fruitDraws(rigFlip)).toEqual(fruitDraws(plainFlip));
    expect(dimRects(rigFlip)).toEqual(dimRects(plainFlip));
    expect(petDraws(rigFlip)).toHaveLength(0);
    expect(rigDraws(rigFlip)).toHaveLength(2);

    // 主题共存：背景 fillRect 条数不变（rig 不加填充指令）、卡面一致、命中几何不变。
    const themedFrame = makeFrame({ timestamp: 390, scene: 'starry-camp', petRig: rig });
    const themedPlain = render(makeFrame({ timestamp: 390, scene: 'starry-camp' }));
    const themedRig = render(themedFrame);
    const fillCount = (context: FakeContext) => context.calls.filter((call) => call.name === 'fillRect').length;
    expect(fillCount(themedRig)).toBe(fillCount(themedPlain));
    expect(fruitDraws(themedRig)).toEqual(fruitDraws(themedPlain));
    expect(petDraws(themedRig)).toHaveLength(0);
    expect(rigDraws(themedRig)).toHaveLength(2);
    const first = cardRectAt(themedFrame.layout, 0);
    if (first === null) throw new Error('Missing first card');
    expect(cardIdAtPoint(themedFrame, { x: first.x + 2, y: first.y + 2 })).toBe('card-0');

    // 同一帧重复渲染逐指令确定。
    expect(render(themedFrame).calls).toEqual(themedRig.calls);
  });
});

describe('SceneFrame scene 主题输入与环境动效门槛', () => {
  it('缺省/空/未知 scene 归一为 null，ambientMotion 缺省 false，withSceneTimestamp 保留两者', () => {
    expect(makeFrame().scene).toBeNull();
    expect(makeFrame().ambientMotion).toBe(false);
    expect(makeFrame({ scene: 'unknown-theme' }).scene).toBeNull();
    expect(makeFrame({ scene: '' }).scene).toBeNull();
    for (const id of SCENE_THEME_IDS) {
      expect(makeFrame({ scene: id }).scene).toBe(id);
    }
    const motion = makeFrame({ scene: 'starry-camp', ambientMotion: true, timestamp: 40 });
    expect(motion.ambientMotion).toBe(true);
    const advanced = withSceneTimestamp(motion, 200);
    expect(advanced.scene).toBe('starry-camp');
    expect(advanced.ambientMotion).toBe(true);
  });

  it('只有 scene + ambientMotion 才需要环境连续 RAF；reducedMotion 恒 false', () => {
    expect(sceneFrameNeedsContinuousFrames(makeFrame({ scene: 'mint-forest' }))).toBe(false);
    expect(sceneFrameNeedsContinuousFrames(makeFrame({ ambientMotion: true }))).toBe(false);
    expect(
      sceneFrameNeedsContinuousFrames(makeFrame({ scene: 'mint-forest', ambientMotion: true })),
    ).toBe(true);
    expect(
      sceneFrameNeedsContinuousFrames(
        makeFrame({ scene: 'mint-forest', ambientMotion: true, reducedMotion: true }),
      ),
    ).toBe(false);
    // 与既有翻面/技能连续帧互不干扰（叠加仍为 true）。
    const flip: SceneCardFlip = { cardId: 'card-1', startFace: 'back', startedAt: 0 };
    expect(
      sceneFrameNeedsContinuousFrames(
        makeFrame({ phase: 'active', effect: EFFECT, scene: 'starry-camp', ambientMotion: true }),
      ),
    ).toBe(true);
    expect(
      sceneFrameNeedsContinuousFrames(
        makeFrame({ scene: 'starry-camp', cardFlips: [flip], timestamp: 0 }),
      ),
    ).toBe(true);
  });
});

describe('StageHost 节点、资源与命中', () => {
  it('统一设置节点 DPR，真实首翻触摸返回 card id 且只抛意图', async () => {
    const canvas = new FakeCanvas();
    const taps: string[] = [];
    const host = new StageHost({ canvas: canvas.asNative(), onCardTap: (id) => taps.push(id) });
    const base = makeFrame({ dpr: 2 });
    const frame: SceneFrame = {
      ...base,
      board: {
        ...base.board,
        cards: base.board.cards.map((card) => ({ ...card, faceUp: false })),
      },
    };
    await host.start(frame);

    expect(canvas.width).toBe(780);
    expect(canvas.height).toBe(1688);
    expect(canvas.context.calls).toContainEqual({ name: 'setTransform', args: [2, 0, 0, 2, 0, 0] });
    const first = cardRectAt(frame.layout, 0);
    if (first === null) throw new Error('Missing first card');
    const touch = { x: first.x + 2, y: first.y + 2 };
    expect(host.cardIdAtTouch(touch)).toBe('card-0');
    expect(host.handleTouch(touch)).toBe('card-0');
    expect(taps).toEqual(['card-0']);
    expect(host.cardIdAtTouch({ x: 0, y: 0 })).toBeNull();
    expect(frame.board.cards[0]?.faceUp).toBe(false);
    expect(host.getState()).toEqual({ running: true, destroyed: false, scheduled: false });
    host.destroy();
  });

  it('同图已加载与在途均只 createImage 一次，逐帧只复用预加载图片', async () => {
    const canvas = new FakeCanvas();
    const host = new StageHost({ canvas: canvas.asNative() });
    await host.start(makeFrame({ phase: 'active', effect: EFFECT }));
    expect(canvas.createdImages.map((image) => image.src).sort()).toEqual(['/fruit.png', '/pet.png']);
    expect(canvas.pendingCount).toBe(1);

    await Promise.all([
      host.preloadImages(['/fruit.png', '/fruit.png', '/pet.png']),
      host.preloadImages(['/fruit.png']),
    ]);
    expect(canvas.createdImages).toHaveLength(2);
    const drawsBefore = canvas.context.calls.filter((call) => call.name === 'drawImage').length;
    expect(drawsBefore).toBeGreaterThan(0);
    canvas.flushNext(16);
    canvas.flushNext(32);
    expect(canvas.requestCount).toBe(3);
    expect(canvas.createdImages).toHaveLength(2);
    expect(canvas.context.calls.filter((call) => call.name === 'drawImage').length).toBeGreaterThan(drawsBefore);
    host.destroy();

    const concurrentCanvas = new FakeCanvas();
    const concurrentHost = new StageHost({ canvas: concurrentCanvas.asNative() });
    await Promise.all([
      concurrentHost.preloadImages(['/same.png']),
      concurrentHost.preloadImages(['/same.png']),
    ]);
    expect(concurrentCanvas.createdImages).toHaveLength(1);
    concurrentHost.destroy();
  });

  it('空闲和减少动态只事件驱动单帧，切回动态才保留一个 RAF', async () => {
    const canvas = new FakeCanvas();
    const host = new StageHost({ canvas: canvas.asNative() });
    await host.start(makeFrame());
    expect(canvas.pendingCount).toBe(0);
    expect(host.getMetrics().renderedFrames).toBe(1);

    await host.setFrame(makeFrame({ phase: 'active', effect: EFFECT, reducedMotion: true }));
    expect(canvas.pendingCount).toBe(0);
    expect(host.getMetrics().renderedFrames).toBe(2);

    await host.setFrame(makeFrame({ phase: 'active', effect: EFFECT }));
    expect(canvas.pendingCount).toBe(1);
    await host.setFrame(makeFrame({ phase: 'active', effect: EFFECT, reducedMotion: true }));
    expect(canvas.pendingCount).toBe(0);
    expect(host.getMetrics().renderedFrames).toBe(4);
    host.destroy();
  });

  it('stop/resume/destroy 幂等，取消后的旧 RAF 永远不能复活时间轴', async () => {
    const canvas = new FakeCanvas();
    const host = new StageHost({ canvas: canvas.asNative() });
    await host.start(makeFrame({ phase: 'active', effect: EFFECT }));
    const oldId = canvas.firstPendingId;
    host.stop();
    host.stop();
    expect(canvas.cancelled).toEqual([oldId]);
    expect(canvas.pendingCount).toBe(0);
    const stoppedFrames = host.getMetrics().renderedFrames;
    canvas.fire(oldId, 16);
    expect(host.getMetrics().renderedFrames).toBe(stoppedFrames);
    expect(canvas.requestCount).toBe(1);

    host.resume();
    host.resume();
    expect(canvas.pendingCount).toBe(1);
    expect(canvas.requestCount).toBe(2);
    const resumedId = canvas.firstPendingId;
    expect(resumedId).not.toBe(oldId);
    host.destroy();
    host.destroy();
    expect(canvas.cancelled).toEqual([oldId, resumedId]);
    const destroyedFrames = host.getMetrics().renderedFrames;
    canvas.fire(resumedId, 32);
    expect(host.getMetrics().renderedFrames).toBe(destroyedFrames);
    expect(canvas.requestCount).toBe(2);

    await host.start(makeFrame({ phase: 'active', effect: EFFECT }));
    await host.resize(320, 568, 3);
    expect(host.handleTouch({ x: 1, y: 1 })).toBeNull();
    expect(host.getState()).toEqual({ running: false, destroyed: true, scheduled: false });
    expect(host.getMetrics().renderedFrames).toBe(destroyedFrames);
  });

  it('输出图片加载与逐帧耗时采样，并提供累计指标', async () => {
    const canvas = new FakeCanvas();
    const samples: StageHostSample[] = [];
    let clock = 0;
    const host = new StageHost({
      canvas: canvas.asNative(),
      now: () => {
        clock += 5;
        return clock;
      },
      onSample: (sample) => samples.push(sample),
    });
    await host.start(makeFrame({ phase: 'active', effect: EFFECT }));
    canvas.flushNext(100);
    const metrics = host.getMetrics();
    expect(metrics.imageLoads).toBe(2);
    expect(metrics.imageFailures).toBe(0);
    expect(metrics.renderedFrames).toBe(2);
    expect(metrics.lastImageLoadMs).toBeGreaterThan(0);
    expect(metrics.lastFrameMs).toBeGreaterThan(0);
    expect(metrics.maxFrameMs).toBeGreaterThanOrEqual(metrics.lastFrameMs);
    expect(samples.filter((sample) => sample.kind === 'image')).toHaveLength(2);
    expect(samples.filter((sample) => sample.kind === 'frame')).toHaveLength(2);
    expect(samples.every((sample) => sample.durationMs >= 0)).toBe(true);
    host.destroy();
  });

  it('RAF 用 StageHost.now 推进 epoch 时间轴，忽略原生相对 timestamp', async () => {
    const canvas = new FakeCanvas();
    const samples: StageHostSample[] = [];
    let clock = 1_700_000_000_000;
    const host = new StageHost({
      canvas: canvas.asNative(),
      now: () => clock,
      onSample: (sample) => samples.push(sample),
    });
    await host.start(makeFrame({
      timestamp: clock,
      cardFlips: [{ cardId: 'card-0', startFace: 'back', startedAt: clock - 130 }],
    }));
    clock += 130;
    // 原生 RAF 只给 16ms 相对值；帧时间必须仍是 epoch，不得倒退导致 progress=0。
    canvas.flushNext(16);
    const frameSamples = samples.filter((sample) => sample.kind === 'frame');
    expect(frameSamples[frameSamples.length - 1]).toMatchObject({ kind: 'frame', timestamp: clock });
    host.destroy();
  });
});

describe('Renderer 三主题背景、环境动效确定性与兼容', () => {
  const themeImages = new Map<string, FakeImage>([
    ['/fruit.png', new FakeImage()],
    ['/pet.png', new FakeImage()],
  ]);

  function render(frame: SceneFrame): FakeContext {
    const context = new FakeContext();
    renderSceneFrame(frame, context as unknown as Scene2DContext, themeImages);
    return context;
  }

  function fillRects(context: FakeContext): Array<{ name: string; args: readonly unknown[] }> {
    return context.calls.filter((call) => call.name === 'fillRect');
  }

  function backgroundIndex(context: FakeContext): number {
    const index = context.calls.findIndex((call) => call.name === 'fillRect');
    if (index < 0) throw new Error('No background fillRect');
    return index;
  }

  const themeFrames: Record<SceneThemeId, SceneFrame> = {
    'floating-island': makeFrame({ scene: 'floating-island', timestamp: 0 }),
    'mint-forest': makeFrame({ scene: 'mint-forest', timestamp: 0 }),
    'starry-camp': makeFrame({ scene: 'starry-camp', timestamp: 0 }),
  };

  it('缺省 scene：背景仍是 #edf5ed 整幅一次填充，fillRect 总数与旧实现一致', () => {
    const context = render(makeFrame({ timestamp: 130 }));
    const bg = backgroundIndex(context);
    expect(context.fillStyleAtCall[bg]).toBe('#edf5ed');
    expect(context.calls[bg]!.args).toEqual([0, 0, 390, 844]);
    expect(fillRects(context)).toHaveLength(12);
  });

  it('三主题底色与背景结构显著不同（指令规模两两不等、序列两两不等）', () => {
    const contexts = new Map<SceneThemeId, FakeContext>();
    for (const id of SCENE_THEME_IDS) {
      contexts.set(id, render(themeFrames[id]));
    }
    expect(contexts.get('floating-island')!.fillStyleAtCall[
      backgroundIndex(contexts.get('floating-island')!)
    ]).toBe('#cfe8f5');
    expect(
      contexts.get('mint-forest')!.fillStyleAtCall[backgroundIndex(contexts.get('mint-forest')!)],
    ).toBe('#d8f3e5');
    expect(
      contexts.get('starry-camp')!.fillStyleAtCall[backgroundIndex(contexts.get('starry-camp')!)],
    ).toBe('#241540');
    // 背景结构规模：晨空 23 条 / 树林 56 条 / 星空 30 条（替换缺省底色后叠加在 11 条棋盘基线之上）。
    expect(fillRects(contexts.get('floating-island')!)).toHaveLength(34);
    expect(fillRects(contexts.get('mint-forest')!)).toHaveLength(67);
    expect(fillRects(contexts.get('starry-camp')!)).toHaveLength(41);
    for (let i = 0; i < SCENE_THEME_IDS.length; i += 1) {
      for (let j = i + 1; j < SCENE_THEME_IDS.length; j += 1) {
        expect(contexts.get(SCENE_THEME_IDS[i]!)!.calls).not.toEqual(
          contexts.get(SCENE_THEME_IDS[j]!)!.calls,
        );
      }
    }
  });

  it('环境动效确定性：同一 timestamp 逐指令、逐 alpha、逐颜色完全一致', () => {
    for (const id of SCENE_THEME_IDS) {
      const first = render(makeFrame({ scene: id, ambientMotion: true, timestamp: 500 }));
      const second = render(makeFrame({ scene: id, ambientMotion: true, timestamp: 500 }));
      expect(second.calls).toEqual(first.calls);
      expect(second.alphaAtCall).toEqual(first.alphaAtCall);
      expect(second.fillStyleAtCall).toEqual(first.fillStyleAtCall);
    }
  });

  it('ambientMotion=true：不同 timestamp 云叶漂移/林冠摆动/星与光晕明暗变化', () => {
    const floatingEarly = render(makeFrame({ scene: 'floating-island', ambientMotion: true, timestamp: 0 }));
    const floatingLate = render(makeFrame({ scene: 'floating-island', ambientMotion: true, timestamp: 5000 }));
    expect(floatingLate.calls).not.toEqual(floatingEarly.calls);

    const mintEarly = render(makeFrame({ scene: 'mint-forest', ambientMotion: true, timestamp: 0 }));
    const mintLate = render(makeFrame({ scene: 'mint-forest', ambientMotion: true, timestamp: 5000 }));
    expect(mintLate.calls).not.toEqual(mintEarly.calls);

    // starry-camp 星点/光晕几何固定，呼吸体现在 alpha（指令序列本身不变）。
    const starryEarly = render(makeFrame({ scene: 'starry-camp', ambientMotion: true, timestamp: 0 }));
    const starryLate = render(makeFrame({ scene: 'starry-camp', ambientMotion: true, timestamp: 5000 }));
    expect(starryLate.calls).toEqual(starryEarly.calls);
    expect(starryLate.alphaAtCall).not.toEqual(starryEarly.alphaAtCall);
  });

  it('ambientMotion=false 与 reducedMotion：任意 timestamp 均为同一静态画面', () => {
    for (const id of SCENE_THEME_IDS) {
      const staticEarly = render(makeFrame({ scene: id, timestamp: 0 }));
      const staticLate = render(makeFrame({ scene: id, timestamp: 9999 }));
      expect(staticLate.calls).toEqual(staticEarly.calls);
      expect(staticLate.alphaAtCall).toEqual(staticEarly.alphaAtCall);

      const reduced = render(
        makeFrame({ scene: id, ambientMotion: true, reducedMotion: true, timestamp: 9999 }),
      );
      expect(reduced.calls).toEqual(staticEarly.calls);
      expect(reduced.alphaAtCall).toEqual(staticEarly.alphaAtCall);
    }
  });

  it('主题只增背景指令：桌面/卡片/宠物/技能与翻牌绘制序列逐位保持', () => {
    // 主题 N 条 fillRect 整体替换缺省底色的那 1 条，并插在 clearRect 之后、桌面之前：
    // 其余指令与无主题帧完全一致（slice(4) 起为桌面/卡片/宠物序列）。
    const plain = render(makeFrame({ timestamp: 390 }));
    const themed = render(makeFrame({ scene: 'starry-camp', timestamp: 390 }));
    expect(fillRects(themed)).toHaveLength(41);
    expect(themed.calls.slice(0, 3)).toEqual(plain.calls.slice(0, 3));
    expect(themed.calls.slice(3 + 30)).toEqual(plain.calls.slice(4));

    // 翻牌中卡面/明暗叠加兼容。
    const flip: SceneCardFlip = { cardId: 'card-0', startFace: 'back', startedAt: 0 };
    const plainFlip = render(makeFrame({ timestamp: 390, cardFlips: [flip] }));
    const themedFlip = render(makeFrame({ scene: 'mint-forest', timestamp: 390, cardFlips: [flip] }));
    expect(fillRects(themedFlip)).toHaveLength(68);
    expect(themedFlip.calls.slice(3 + 56)).toEqual(plainFlip.calls.slice(4));

    // 技能环与宠物绘制兼容。
    const plainSkill = render(makeFrame({ phase: 'active', effect: EFFECT, timestamp: 390 }));
    const themedSkill = render(
      makeFrame({ scene: 'floating-island', phase: 'active', effect: EFFECT, timestamp: 390 }),
    );
    expect(fillRects(themedSkill)).toHaveLength(34);
    expect(themedSkill.calls.slice(3 + 23)).toEqual(plainSkill.calls.slice(4));

    // 命中几何不受主题影响。
    const frame = makeFrame({ scene: 'starry-camp', ambientMotion: true });
    const first = cardRectAt(frame.layout, 0);
    if (first === null) throw new Error('Missing first card');
    expect(cardIdAtPoint(frame, { x: first.x + 2, y: first.y + 2 })).toBe('card-0');
  });
});

describe('StageHost 环境动效调度', () => {
  it('scene+ambientMotion 保持连续 RAF 自续；关闭或 reducedMotion 回到事件单帧', async () => {
    const canvas = new FakeCanvas();
    const host = new StageHost({ canvas: canvas.asNative() });
    await host.start(makeFrame({ scene: 'starry-camp' }));
    expect(canvas.pendingCount).toBe(0);
    expect(host.getMetrics().renderedFrames).toBe(1);

    await host.setFrame(makeFrame({ scene: 'starry-camp', ambientMotion: true }));
    expect(canvas.pendingCount).toBe(1);
    expect(host.getMetrics().renderedFrames).toBe(2);
    canvas.flushNext(16);
    // 连续帧回调渲染后仍需要环境动效 → 自续一个 RAF。
    expect(canvas.pendingCount).toBe(1);
    expect(host.getMetrics().renderedFrames).toBe(3);

    await host.setFrame(makeFrame({ scene: 'starry-camp', reducedMotion: true }));
    expect(canvas.pendingCount).toBe(0);
    expect(host.getMetrics().renderedFrames).toBe(4);
    host.destroy();
  });
});

describe('施法聚焦与三宠卡片联动 VM', () => {
  function focusedRig(effect: PetSkillEffect, phase: 'casting' | 'active' | 'resolve', timeMs: number): ScenePetRig {
    return { atlasSrc: RIG_ATLAS, parts: [makeRigPart({ id: 'body' })], phase, timeMs, durationMs: 1000,
      choreography: { effect, phase, startedAt: 100, timestamp: 100 + timeMs, durationMs: 1000 } };
  }

  it('casting/active 放大且不侵入棋盘安全区，idle/reduced 保持原布局', () => {
    const idle = scenePetRigDestRect(makeFrame({ petRig: rigOf([makeRigPart({ id: 'body' })]) }));
    const frame = makeFrame({ phase: 'active', effect: EFFECT, petRig: focusedRig(EFFECT, 'active', 500) });
    const active = scenePetRigDestRect(frame);
    expect(active.width).toBeGreaterThan(idle.width * 1.2);
    const board = frame.layout.board;
    const safe = { left: board.left - 10, right: board.left + board.width + 10,
      top: frame.layout.safeAreaTop + board.top - 10,
      bottom: frame.layout.safeAreaTop + board.top + board.height + 10 };
    expect(active.x + active.width <= safe.left || active.x >= safe.right
      || active.y + active.height <= safe.top || active.y >= safe.bottom).toBe(true);
    expect(scenePetRigDestRect(makeFrame({ reducedMotion: true, petRig: focusedRig(EFFECT, 'active', 500) }))).toEqual(idle);
  });

  it('蒲瞳逐张扫描并留叶章，reducedMotion 直接给全部静态语义', () => {
    const frame = makeFrame({ petRig: focusedRig(EFFECT, 'active', 1000) });
    expect(sceneCardPerformanceAt(frame, 'card-1')).toMatchObject({ stamp: 'leaf', scanned: true });
    expect(sceneCardPerformanceAt(frame, 'card-2')).toMatchObject({ stamp: 'leaf', scanned: true });
    expect(sceneCardPerformanceAt(frame, 'card-3').stamp).toBeNull();
    const early = makeFrame({ petRig: focusedRig(EFFECT, 'active', 200) });
    expect(sceneCardPerformanceAt(early, 'card-2').scanned).toBe(false);
    expect(sceneCardPerformanceAt(makeFrame({ reducedMotion: true, petRig: focusedRig(EFFECT, 'active', 1) }), 'card-2').stamp).toBe('leaf');
  });

  it('逗号尾只倾斜真实 row/column 目标，团翼仔双卡同拍浮起并在 resolve 落配对章', () => {
    const direction: PetSkillEffect = { petId: 'dou-hao-wei', kind: 'direction', anchorId: 'card-0', direction: 'down',
      directionLabel: '下', arrow: '↓', rowDelta: 1, columnDelta: 0, footprintCount: 1 };
    const directionFrame = makeFrame({ petRig: focusedRig(direction, 'active', 400) });
    expect(sceneCardPerformanceAt(directionFrame, 'card-2').rotation).not.toBe(0);
    expect(sceneCardPerformanceAt(directionFrame, 'card-1').rotation).toBe(0);
    const reveal: PetSkillEffect = { petId: 'tuan-yi-zai', kind: 'reveal', anchorId: 'card-0', partnerId: 'card-1',
      revealedIds: ['card-0', 'card-1'], temporaryFlipIds: ['card-1'] };
    const wingFrame = makeFrame({ petRig: focusedRig(reveal, 'active', 400) });
    expect(sceneCardPerformanceAt(wingFrame, 'card-0').dy).toBe(sceneCardPerformanceAt(wingFrame, 'card-1').dy);
    expect(sceneCardPerformanceAt(wingFrame, 'card-0').illuminated).toBe(1);
    expect(sceneCardPerformanceAt(wingFrame, 'card-1').illuminated).toBe(2);
    const resolving = makeFrame({ petRig: focusedRig(reveal, 'resolve', 700) });
    expect(sceneCardPerformanceAt(resolving, 'card-0').stamp).toBe('pair');
    expect(sceneCardPerformanceAt(resolving, 'card-1').stamp).toBe('pair');
  });

  it('联动位移不修改 cardRectAt 与命中几何', () => {
    const frame = makeFrame({ petRig: focusedRig(EFFECT, 'active', 600) });
    const rect = cardRectAt(frame.layout, 1)!;
    expect(sceneCardPerformanceAt(frame, 'card-1').scanned).toBe(true);
    expect(cardIdAtPoint(frame, { x: rect.x + 2, y: rect.y + 2 })).toBe('card-1');
    expect(cardRectAt(frame.layout, 1)).toEqual(rect);
  });
});

describe('Renderer 隔离边界', () => {
  it('不 import Page/GameState/技能规则，也不拥有图片或 RAF 创建能力', () => {
    const imports = rendererSource
      .split('\n')
      .filter((line: string) => line.includes('import '))
      .join('\n');
    expect(imports).toContain("from './scene-frame'");
    expect(imports).not.toMatch(/pages|utils\/game|pet-skills|storage/);
    expect(rendererSource).not.toContain('.createImage(');
    expect(rendererSource).not.toContain('.requestAnimationFrame(');
    expect(rendererSource).not.toContain('setInterval(');
    expect(rendererSource).not.toContain('setTimeout(');
  });
});

describe('pet-rig-renderer 隔离边界', () => {
  it('不 import design/canvas-assets/技能规则，也不拥有图片或 RAF 创建能力', () => {
    const imports = petRigRendererSource
      .split('\n')
      .filter((line: string) => line.includes('import '))
      .join('\n');
    expect(imports).toContain("from './scene-frame'");
    expect(imports).toContain("from './renderer'");
    expect(imports).not.toMatch(/design|canvas-assets|manifest|pages|utils\/game|pet-skills|skill|storage/);
    expect(petRigRendererSource).not.toContain('.createImage(');
    expect(petRigRendererSource).not.toContain('.requestAnimationFrame(');
    expect(petRigRendererSource).not.toContain('setInterval(');
    expect(petRigRendererSource).not.toContain('setTimeout(');
  });
});

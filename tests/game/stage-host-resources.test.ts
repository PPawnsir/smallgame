import { afterEach, describe, expect, it } from 'vitest';
import {
  StageHost,
  type StageHostResourceIssue,
  type StageHostSample,
} from '../../miniprogram/components/canvas-stage/stage-host';
import type {
  Scene2DContext,
  SceneImageCache,
} from '../../miniprogram/components/canvas-stage/renderer';
import {
  buildSceneFrame,
  type SceneFrame,
} from '../../miniprogram/components/canvas-stage/scene-frame';
import { computeGameLayout } from '../../miniprogram/utils/mobile-layout';

class FakeImage {
  onload: () => void = () => undefined;
  onerror: (error: unknown) => void = () => undefined;
  private source = '';
  constructor(private readonly canvas: FakeCanvas) {}
  get src(): string { return this.source; }
  set src(value: string) {
    this.source = value;
    void Promise.resolve().then(() => {
      if (this.canvas.deferred) {
        this.canvas.pending.add(this);
        return;
      }
      this.settle();
    });
  }
  settle(): void {
    if (this.canvas.failAlways.has(this.source)) {
      this.onerror(new Error(`missing ${this.source}`));
      return;
    }
    if (this.canvas.failOnce.delete(this.source)) {
      this.onerror(new Error(`first attempt ${this.source}`));
      return;
    }
    this.onload();
  }
}

class FakeCanvas {
  width = 0;
  height = 0;
  deferred = false;
  readonly failOnce = new Set<string>();
  readonly failAlways = new Set<string>();
  readonly images: FakeImage[] = [];
  readonly pending = new Set<FakeImage>();
  createImage(): FakeImage {
    const image = new FakeImage(this);
    this.images.push(image);
    return image;
  }
  getContext(): Scene2DContext { return {} as Scene2DContext; }
  requestAnimationFrame(): number { return 1; }
  cancelAnimationFrame(): void {}
  asNative(): WechatMiniprogram.Canvas { return this as unknown as WechatMiniprogram.Canvas; }
}

function makeFrame(
  cardImages: readonly string[] = ['/fruit.png'],
  atlasSrc: string | null = '/atlas.png',
): SceneFrame {
  const layout = computeGameLayout({
    viewportWidth: 390,
    viewportHeight: 844,
    safeAreaTop: 20,
    rows: 1,
    columns: cardImages.length,
    cardCount: cardImages.length,
    scene: 'playing',
  });
  const cards = cardImages.map((image, index) => ({
    id: `card-${index}`, symbol: '🍎', image, faceUp: true,
    selected: false, mismatch: false, matched: false, hint: false, preview: false,
    candidate: false, directionAnchor: false, precise: false, skillAnchor: false,
  }));
  const board = { cards, phase: 'idle' } as unknown as SceneFrame['board'];
  const pet = {
    hasPet: true, petId: 'dou-hao-wei', petImage: '/pet.png', phase: 'idle',
  } as SceneFrame['pet'];
  return buildSceneFrame({
    board,
    pet,
    layout,
    timestamp: 0,
    petRig: atlasSrc === null ? null : { atlasSrc, petId: 'dou-hao-wei', parts: [] },
  });
}

interface RenderCapture {
  readonly frame: SceneFrame;
  readonly images: Map<string, WechatMiniprogram.Image>;
}

function renderer(renders: RenderCapture[]) {
  return {
    render(frame: SceneFrame, _context: Scene2DContext, images: SceneImageCache): void {
      renders.push({ frame, images: new Map(images) });
    },
  };
}

const scope = globalThis as Record<string, unknown>;
const originalWx = scope.wx;
const originalRequestFrame = scope.requestAnimationFrame;
const originalCancelFrame = scope.cancelAnimationFrame;
const hosts: StageHost[] = [];
function makeHost(
  canvas: FakeCanvas,
  renders: RenderCapture[],
  issues: StageHostResourceIssue[],
  samples: StageHostSample[] = [],
) {
  const host = new StageHost({
    canvas: canvas.asNative(),
    renderer: renderer(renders),
    onResourceIssue: (issue) => issues.push(issue),
    onSample: (sample) => samples.push(sample),
  });
  hosts.push(host);
  return host;
}

afterEach(() => {
  for (const host of hosts.splice(0)) host.destroy();
  if (originalWx === undefined) delete scope.wx;
  else scope.wx = originalWx;
  if (originalRequestFrame === undefined) delete scope.requestAnimationFrame;
  else scope.requestAnimationFrame = originalRequestFrame;
  if (originalCancelFrame === undefined) delete scope.cancelAnimationFrame;
  else scope.cancelAnimationFrame = originalCancelFrame;
});

describe('StageHost 生产资源缓存与部分失败', () => {
  it('三宠缩略图、牌面、petImage 与 atlas 以完全相同的 src 键复用', async () => {
    const canvas = new FakeCanvas();
    const renders: RenderCapture[] = [];
    const issues: StageHostResourceIssue[] = [];
    const host = makeHost(canvas, renders, issues);
    const thumbnails = ['/pets/pu-tong.png', '/pets/dou-hao-wei.png', '/pets/tuan-yi-zai.png'];
    await host.preloadImages(thumbnails);
    await host.start(makeFrame());

    const cache = renders[renders.length - 1]?.images;
    expect([...(cache?.keys() ?? [])].sort()).toEqual([
      '/atlas.png', '/fruit.png', '/pet.png', ...thumbnails,
    ].sort());
    for (const source of ['/atlas.png', '/pet.png', ...thumbnails]) {
      const created = canvas.images.find((image) => image.src === source);
      expect(created, source).toBeDefined();
      expect(cache?.get(source), source).toBe(created);
    }
    expect(renders[renders.length - 1]?.frame.petRig?.atlasSrc).toBe('/atlas.png');
    expect(issues).toEqual([]);
    const count = canvas.images.length;
    await host.setFrame(makeFrame());
    expect(canvas.images).toHaveLength(count);
  });

  it('单图 onerror 不拖垮整帧，成功位图仍入缓存且失败 src 可诊断', async () => {
    const canvas = new FakeCanvas();
    canvas.failAlways.add('/missing.png');
    const renders: RenderCapture[] = [];
    const issues: StageHostResourceIssue[] = [];
    const samples: StageHostSample[] = [];
    const host = makeHost(canvas, renders, issues, samples);
    await host.start(makeFrame(['/fruit.png', '/missing.png']));

    expect(renders).toHaveLength(1);
    const cache = renders[0]?.images;
    expect(cache?.has('/fruit.png')).toBe(true);
    expect(cache?.has('/pet.png')).toBe(true);
    expect(cache?.has('/atlas.png')).toBe(true);
    expect(cache?.has('/missing.png')).toBe(false);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ source: '/missing.png' });
    expect(issues[0]?.message).toContain('missing /missing.png');
    const failedSample = samples.find((sample) => sample.kind === 'image' && !sample.success);
    expect(failedSample).toMatchObject({
      kind: 'image', source: '/missing.png', success: false, error: issues[0]?.message,
    });
    expect(host.getMetrics()).toMatchObject({ imageLoads: 4, imageFailures: 1, renderedFrames: 1 });
  });

  it('全资源失败仍完成基本帧，失败后显式重试可恢复原 src 富路径', async () => {
    const canvas = new FakeCanvas();
    for (const source of ['/fruit.png', '/pet.png', '/atlas.png']) canvas.failAlways.add(source);
    const renders: RenderCapture[] = [];
    const issues: StageHostResourceIssue[] = [];
    const host = makeHost(canvas, renders, issues);
    await host.start(makeFrame());
    expect(renders).toHaveLength(1);
    expect(renders[0]?.images.size).toBe(0);
    expect(issues.map((issue) => issue.source).sort()).toEqual(['/atlas.png', '/fruit.png', '/pet.png']);

    canvas.failAlways.clear();
    canvas.failOnce.add('/atlas.png');
    await host.setFrame(makeFrame());
    expect(renders[renders.length - 1]?.images.has('/atlas.png')).toBe(false);
    await host.setFrame(makeFrame());
    expect(renders[renders.length - 1]?.images.has('/atlas.png')).toBe(true);
    expect(renders[renders.length - 1]?.frame.petRig?.atlasSrc).toBe('/atlas.png');
    expect(canvas.images.filter((image) => image.src === '/atlas.png')).toHaveLength(3);
  });

  it('小游戏 Canvas 节点无 createImage 时走真实 wx.createImage 同源契约', async () => {
    const node = new FakeCanvas();
    Object.defineProperty(node, 'createImage', { value: undefined });
    const factory = new FakeCanvas();
    factory.failAlways.add('/missing.png');
    scope.wx = { createImage: () => factory.createImage() };
    const renders: RenderCapture[] = [];
    const issues: StageHostResourceIssue[] = [];
    const host = makeHost(node, renders, issues);
    await host.start(makeFrame(['/fruit.png', '/missing.png']));

    expect(node.images).toHaveLength(0);
    expect(factory.images.map((image) => image.src).sort()).toEqual([
      '/atlas.png', '/fruit.png', '/missing.png', '/pet.png',
    ]);
    expect(renders[0]?.images.has('/atlas.png')).toBe(true);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.source).toBe('/missing.png');
  });

  it('小游戏节点缺少 RAF 时使用全局同一对 request/cancel，不再记录假资源错误', async () => {
    const node = new FakeCanvas();
    Object.defineProperties(node, {
      createImage: { value: undefined },
      requestAnimationFrame: { value: undefined },
      cancelAnimationFrame: { value: undefined },
    });
    const factory = new FakeCanvas();
    scope.wx = { createImage: () => factory.createImage() };
    const callbacks = new Map<number, (timestamp: number) => void>();
    const cancelled: number[] = [];
    scope.requestAnimationFrame = (callback: (timestamp: number) => void) => {
      callbacks.set(1, callback);
      return 1;
    };
    scope.cancelAnimationFrame = (id: number) => {
      cancelled.push(id);
      callbacks.delete(id);
    };
    const renders: RenderCapture[] = [];
    const issues: StageHostResourceIssue[] = [];
    const host = makeHost(node, renders, issues);
    await host.start({
      ...makeFrame(), scene: 'floating-island', ambientMotion: true,
    });
    expect(callbacks.size).toBe(1);
    expect(host.getState().scheduled).toBe(true);
    expect(issues).toEqual([]);
    host.destroy();
    expect(cancelled).toEqual([1]);
    expect(callbacks.size).toBe(0);
  });

  it('销毁世代后的迟到 onload/onerror 不写缓存、不补画、不伪造诊断', async () => {
    const canvas = new FakeCanvas();
    canvas.deferred = true;
    const renders: RenderCapture[] = [];
    const issues: StageHostResourceIssue[] = [];
    const host = makeHost(canvas, renders, issues);
    const starting = host.start(makeFrame());
    for (let index = 0; index < 8; index += 1) await Promise.resolve();
    expect(canvas.pending.size).toBeGreaterThan(0);
    host.destroy();
    for (const image of canvas.pending) image.onload();
    await starting;
    expect(renders).toHaveLength(0);
    expect(issues).toEqual([]);
    expect(host.getMetrics().renderedFrames).toBe(0);
  });
});

// @ts-expect-error -- Node 仅用于静态入口契约检查
import fs from 'node:fs';
// @ts-expect-error -- Node 仅用于静态入口契约检查
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createMemoryMatchGame,
  type MemoryMatchGame,
} from '../../miniprogram/game/main';
import { AUDIO_ASSETS } from '../../miniprogram/assets/audio/manifest';
import { PET_IMAGE_MAP } from '../../miniprogram/assets/manifest';
import { BASIC_AUDIO_CUES } from '../../miniprogram/utils/audio';
import { PET_META_STORAGE_KEY, createPetMeta, serializePetMeta } from '../../miniprogram/utils/pets';

const scope = globalThis as Record<string, unknown>;
const originalWx = scope.wx;
const originalApp = scope.App;
const originalPage = scope.Page;
const activeGames: MemoryMatchGame[] = [];

interface PaintCall { readonly name: string; readonly args: readonly unknown[] }
interface MockImage {
  onload: (() => void) | null;
  onerror: ((error: unknown) => void) | null;
  src: string;
  width: number;
  height: number;
}
interface MockAudio {
  autoplay: boolean;
  obeyMuteSwitch: boolean;
  loop: boolean;
  volume: number;
  src: string;
  playCalls: number;
  pauseCalls: number;
  stopCalls: number;
  destroyCalls: number;
  play(): void;
  pause(): void;
  stop(): void;
  destroy(): void;
  onEnded(listener: () => void): void;
  offEnded(listener: () => void): void;
  onStop(listener: () => void): void;
  offStop(listener: () => void): void;
  onError(listener: () => void): void;
  offError(listener: () => void): void;
}

function recordingContext(calls: PaintCall[]): unknown {
  const target: Record<string, unknown> = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1,
    font: '', textAlign: 'left', textBaseline: 'middle',
  };
  const record = (name: string, args: readonly unknown[]): void => {
    calls.push({ name, args });
  };
  return new Proxy(target, {
    get(object, property: string): unknown {
      if (property in object) return object[property];
      if (property === 'createLinearGradient' || property === 'createRadialGradient') {
        return (...args: unknown[]) => {
          record(property, args);
          return { addColorStop: (...stop: unknown[]) => record('addColorStop', stop) };
        };
      }
      if (property === 'measureText') {
        return (text: unknown) => ({ width: String(text).length * 8 });
      }
      return (...args: unknown[]) => record(property, args);
    },
    set(object, property: string, value: unknown): boolean {
      object[property] = value;
      return true;
    },
  });
}

interface MockHostOptions {
  readonly failImages?: boolean;
  readonly failImageSources?: readonly string[];
  readonly failSubpackage?: boolean;
}

function createMockHost(options: MockHostOptions = {}) {
  const canvases: Array<Record<string, unknown>> = [];
  const calls: PaintCall[] = [];
  const audio: MockAudio[] = [];
  const audioSources: string[] = [];
  const images: MockImage[] = [];
  const storage = new Map<string, unknown>();
  const listeners: Record<string, Array<(payload: unknown) => void>> = {
    show: [], hide: [], resize: [], touchStart: [], touchMove: [], touchEnd: [],
  };
  let width = 390;
  let height = 844;
  let dpr = 2;
  const context = recordingContext(calls);
  let rafSequence = 0;
  let rafRequests = 0;
  const rafCallbacks = new Map<number, (timestamp: number) => void>();

  const canvas = {
    width: 0,
    height: 0,
    getContext: (kind: string) => kind === '2d' ? context : null,
    createImage(): MockImage {
      let source = '';
      const image: MockImage = {
        onload: null,
        onerror: null,
        width: 256,
        height: 256,
        get src() { return source; },
        set src(value: string) {
          source = value;
          Promise.resolve().then(() => {
            if (options.failImages || options.failImageSources?.includes(value)) {
              image.onerror?.(new Error(`missing ${value}`));
            } else image.onload?.();
          });
        },
      };
      images.push(image);
      return image;
    },
    requestAnimationFrame(callback: (timestamp: number) => void): number {
      const id = ++rafSequence;
      rafRequests += 1;
      rafCallbacks.set(id, callback);
      return id;
    },
    cancelAnimationFrame(id: number): void {
      rafCallbacks.delete(id);
    },
  };
  canvases.push(canvas as unknown as Record<string, unknown>);

  const wx = {
    createCanvas: () => canvas,
    getWindowInfo: () => ({
      windowWidth: width,
      windowHeight: height,
      pixelRatio: dpr,
      statusBarHeight: 47,
      safeArea: { top: 47, bottom: height - 34, left: 0, right: width },
    }),
    onShow: (callback: (payload: unknown) => void) => listeners.show.push(callback),
    offShow: (callback: (payload: unknown) => void) => {
      listeners.show = listeners.show.filter((item) => item !== callback);
    },
    onHide: (callback: (payload: unknown) => void) => listeners.hide.push(callback),
    offHide: (callback: (payload: unknown) => void) => {
      listeners.hide = listeners.hide.filter((item) => item !== callback);
    },
    onWindowResize: (callback: (payload: unknown) => void) => listeners.resize.push(callback),
    offWindowResize: (callback: (payload: unknown) => void) => {
      listeners.resize = listeners.resize.filter((item) => item !== callback);
    },
    onTouchStart: (callback: (payload: unknown) => void) => listeners.touchStart.push(callback),
    offTouchStart: (callback: (payload: unknown) => void) => {
      listeners.touchStart = listeners.touchStart.filter((item) => item !== callback);
    },
    onTouchMove: (callback: (payload: unknown) => void) => listeners.touchMove.push(callback),
    offTouchMove: (callback: (payload: unknown) => void) => {
      listeners.touchMove = listeners.touchMove.filter((item) => item !== callback);
    },
    onTouchEnd: (callback: (payload: unknown) => void) => listeners.touchEnd.push(callback),
    offTouchEnd: (callback: (payload: unknown) => void) => {
      listeners.touchEnd = listeners.touchEnd.filter((item) => item !== callback);
    },
    getStorageSync: (key: string) => storage.get(key) ?? '',
    setStorageSync: (key: string, value: unknown) => { storage.set(key, value); },
    setInnerAudioOption: () => undefined,
    showToast: () => undefined,
    loadSubpackage: (request: { success: () => void; fail: (error: unknown) => void }) => {
      Promise.resolve().then(() => {
        if (options.failSubpackage) request.fail({ errMsg: 'subpackage unavailable' });
        else request.success();
      });
    },
    createInnerAudioContext(): MockAudio {
      let source = '';
      const ended = new Set<() => void>();
      const stopped = new Set<() => void>();
      const errors = new Set<() => void>();
      const item: MockAudio = {
        autoplay: false, obeyMuteSwitch: false, loop: false, volume: 1,
        get src() { return source; },
        set src(value: string) { source = value; audioSources.push(value); },
        playCalls: 0, pauseCalls: 0, stopCalls: 0, destroyCalls: 0,
        play: () => { item.playCalls += 1; },
        pause: () => { item.pauseCalls += 1; },
        stop: () => { item.stopCalls += 1; },
        destroy: () => { item.destroyCalls += 1; },
        onEnded: (listener) => ended.add(listener),
        offEnded: (listener) => ended.delete(listener),
        onStop: (listener) => stopped.add(listener),
        offStop: (listener) => stopped.delete(listener),
        onError: (listener) => errors.add(listener),
        offError: (listener) => errors.delete(listener),
      };
      audio.push(item);
      return item;
    },
  };

  return {
    wx, canvas, calls, audio, audioSources, images, storage, canvases,
    get pendingRafCount(): number { return rafCallbacks.size; },
    get rafRequestCount(): number { return rafRequests; },
    stepFrame(timestamp: number = Date.now()): boolean {
      const next = rafCallbacks.entries().next().value as
        | [number, (frameTimestamp: number) => void]
        | undefined;
      if (next === undefined) return false;
      rafCallbacks.delete(next[0]);
      next[1](timestamp);
      return true;
    },
    emit(kind: keyof typeof listeners, payload: unknown): void {
      for (const listener of [...listeners[kind]]) listener(payload);
    },
    resize(nextWidth: number, nextHeight: number): void {
      width = nextWidth;
      height = nextHeight;
      this.emit('resize', { size: { windowWidth: width, windowHeight: height } });
    },
  };
}

type MockHost = ReturnType<typeof createMockHost>;
let host: MockHost;

beforeEach(() => {
  vi.useFakeTimers();
  host = createMockHost();
  scope.wx = host.wx;
  scope.App = vi.fn(() => { throw new Error('native shell is forbidden'); });
  scope.Page = vi.fn(() => { throw new Error('native shell is forbidden'); });
});

afterEach(() => {
  for (const game of activeGames.splice(0)) game.destroy();
  if (originalWx === undefined) delete scope.wx; else scope.wx = originalWx;
  if (originalApp === undefined) delete scope.App; else scope.App = originalApp;
  if (originalPage === undefined) delete scope.Page; else scope.Page = originalPage;
  vi.useRealTimers();
  vi.resetModules();
});

async function flush(): Promise<void> {
  for (let index = 0; index < 16; index += 1) await Promise.resolve();
}

async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await flush();
}

async function tap(game: MemoryMatchGame, regionId: string): Promise<void> {
  const region = game.renderer.getHitRegions().find((item) => item.id === regionId);
  if (region === undefined) throw new Error(`Missing hit region ${regionId}`);
  const point = {
    identifier: 1,
    clientX: region.rect.x + region.rect.width / 2,
    clientY: region.rect.y + region.rect.height / 2,
  };
  host.emit('touchStart', { touches: [point], timeStamp: Date.now() });
  host.emit('touchEnd', { touches: [], changedTouches: [point], timeStamp: Date.now() });
  await flush();
}

function seedDirectionPet(): void {
  host.storage.set(PET_META_STORAGE_KEY, serializePetMeta({
    ...createPetMeta(),
    ownedPetIds: ['dou-hao-wei'],
    activePetId: 'dou-hao-wei',
  }));
}

async function bootFromEntry(): Promise<MemoryMatchGame> {
  seedDirectionPet();
  const entry = await import('../../miniprogram/game');
  const game = await entry.gameReady;
  activeGames.push(game);
  await flush();
  return game;
}

function texts(): string[] {
  return host.calls.filter((call) => call.name === 'fillText').map((call) => String(call.args[0]));
}

describe('小游戏入口与静态边界', () => {
  it('project.config/game.json 锁定 game、appid、portrait 与 canvas-runtime 分包', () => {
    const project = JSON.parse(fs.readFileSync(path.resolve('project.config.json'), 'utf8')) as {
      compileType: string; appid: string;
    };
    const config = JSON.parse(fs.readFileSync(path.resolve('miniprogram/game.json'), 'utf8')) as {
      deviceOrientation: string;
      subpackages: Array<{ name: string; root: string }>;
    };
    expect(project.compileType).toBe('game');
    expect(project.appid).toBe('wx1fffb68bc94665b0');
    expect(config.deviceOrientation).toBe('portrait');
    expect(config.subpackages).toEqual([
      { name: 'canvas-runtime', root: 'canvas-runtime', pages: [] },
    ]);
  });

  it('canvas-runtime 分包入口存在且无第二 Canvas/第二游戏入口', () => {
    const entry = fs.readFileSync(path.resolve('miniprogram/canvas-runtime/game.js'), 'utf8') as string;
    expect(entry).not.toContain('createCanvas');
    expect(entry).not.toContain('startMemoryMatchGame');
    expect(entry).not.toContain('loadSubpackage');
    expect(entry).not.toContain('game/main');
    expect(entry).toContain('module.exports');
  });

  it('game.ts 调用 game/main.ts，入口链无原生页面/查询节点/WXML 回退', () => {
    const entry = fs.readFileSync(path.resolve('miniprogram/game.ts'), 'utf8') as string;
    const main = fs.readFileSync(path.resolve('miniprogram/game/main.ts'), 'utf8') as string;
    expect(entry).toContain("from './game/main'");
    expect(entry).toContain('startMemoryMatchGame()');
    for (const source of [entry, main]) {
      expect(source).not.toMatch(/\b(?:Page|App)\s*\(/);
      expect(source).not.toContain('createSelectorQuery');
      expect(source).not.toMatch(/from\s+['"][^'"]*\.wxml['"]/);
    }
  });
});

describe('从 game 入口启动的真实小游戏纵切', () => {
  it('一个可见 Canvas，同帧先场景技能再 HUD，首翻/足迹技能/选关/胜负/营地全通', async () => {
    const game = await bootFromEntry();
    expect(host.canvases).toHaveLength(1);
    expect(scope.App).not.toHaveBeenCalled();
    expect(scope.Page).not.toHaveBeenCalled();
    expect(game.host.canvas).toBe(host.canvas);
    expect(game.getSnapshot().game.status).toBe('preview');
    expect(texts()).toEqual(expect.arrayContaining(['L1 初芽岛 ›', '♫ 声音']));

    const firstClear = host.calls.findIndex((call) => call.name === 'clearRect');
    const hud = host.calls.findIndex((call) => call.name === 'fillText' && call.args[0] === 'L1 初芽岛 ›');
    expect(firstClear).toBeGreaterThanOrEqual(0);
    expect(hud).toBeGreaterThan(firstClear);
    expect(host.canvas.width).toBe(780);
    expect(host.canvas.height).toBe(1688);

    await advance(game.getSnapshot().config.previewSeconds * 1000 + 250);
    expect(game.getSnapshot().game.status).toBe('playing');
    const first = game.getSnapshot().game.cards[0]!;
    await tap(game, `card:${first.id}`);
    expect(game.getSnapshot().game.selectedIds).toEqual([first.id]);
    expect(game.getSnapshot().game.cards.find((card) => card.id === first.id)?.isFlipped).toBe(true);
    expect(host.audioSources).toContain('/assets/audio/card-flip.mp3');

    await tap(game, 'action:hint');
    expect(game.getSnapshot().game.skillEffect?.kind).toBe('direction');
    const footprints = game.renderer.getHitRegions().filter((region) => region.layer === 'footprint');
    expect(footprints.length).toBe(2);
    await tap(game, footprints[0]!.id);
    expect(game.runtime.session.getFootprintState()?.paths.some((path) => path.tracked)).toBe(true);
    await advance(1400);
    expect(game.getSnapshot().game.skillEffect).toBeNull();

    const partner = game.getSnapshot().game.cards.find((card) =>
      card.id !== first.id && card.symbol === first.symbol,
    )!;
    await tap(game, `card:${partner.id}`);
    expect(game.getSnapshot().game.moves).toBe(1);
    expect(game.getSnapshot().game.cards.filter((card) => card.isMatched)).toHaveLength(2);

    const remaining = game.getSnapshot().game.cards.filter((card) => !card.isMatched);
    await tap(game, `card:${remaining[0]!.id}`);
    await tap(game, `card:${remaining[1]!.id}`);
    expect(game.getSnapshot().showWin).toBe(true);
    expect(game.getSnapshot().progress.unlockedLevel).toBe(2);
    expect(game.renderer.getHitRegions().some((region) => region.id === 'result:camp')).toBe(true);

    await tap(game, 'result:camp');
    expect(game.getSnapshot().petCollectionMode).toBe('camp');
    await tap(game, 'pet:pu-tong');
    await tap(game, 'pet:pu-tong:redeem');
    await tap(game, 'pet:pu-tong:redeem');
    expect(game.getSnapshot().petMeta.ownedPetIds).toContain('pu-tong');
    expect(game.getSnapshot().petMeta.activePetId).toBe('pu-tong');
    expect(game.getSnapshot().petMeta.fragments).toBe(0);
    expect(host.audioSources).toContain('/assets/audio/redeem.mp3');

    await tap(game, 'pet:next');
    expect(game.getSnapshot().level).toBe(2);
    await tap(game, 'hud:level');
    expect(game.getSnapshot().showLevelSelect).toBe(true);
    expect(game.renderer.getHitRegions().find((region) => region.id === 'level:10')?.enabled).toBe(false);
    await tap(game, 'level:1');
    expect(game.getSnapshot().level).toBe(1);
    expect(game.getSnapshot().showLevelSelect).toBe(false);

    await advance(game.getSnapshot().config.previewSeconds * 1000 + 250);
    await advance((game.getSnapshot().config.timeLimitSeconds + 1) * 1000);
    expect(game.getSnapshot().showLoss).toBe(true);
    expect(game.renderer.getHitRegions().some((region) => region.id === 'result:reset')).toBe(true);
    await tap(game, 'result:reset');
    expect(game.getSnapshot().game.status).toBe('preview');
    expect(game.getSnapshot().showResult).toBe(false);
  });

  it('『‹ 返回浮岛』只开/关选关弹层，首翻后的原局进度逐项保持不变', async () => {
    const game = await bootFromEntry();
    await advance(game.getSnapshot().config.previewSeconds * 1000 + 250);
    expect(game.getSnapshot().game.status).toBe('playing');
    expect(texts()).toContain('‹ 返回浮岛');

    const first = game.getSnapshot().game.cards[0]!;
    await tap(game, `card:${first.id}`);
    // 首翻后锚定原局状态（cards/selectedIds/moves/score/epoch/progress）。
    const anchored = game.getSnapshot();
    const before = {
      cards: anchored.game.cards,
      selectedIds: anchored.game.selectedIds,
      moves: anchored.game.moves,
      score: anchored.game.score,
      epoch: anchored.epoch,
      progress: anchored.progress,
    };
    expect(before.selectedIds).toEqual([first.id]);
    expect(before.moves).toBe(0);

    const retrySpy = vi.spyOn(game.controller, 'retry');
    const chooseSpy = vi.spyOn(game.controller, 'chooseLevel');

    await tap(game, 'hud:back');
    expect(game.getSnapshot().showLevelSelect).toBe(true);
    await tap(game, 'dialog:close');
    expect(game.getSnapshot().showLevelSelect).toBe(false);

    // 打开选关再关闭后逐项一致：没有 retry/startLevel，没有重置原局进度。
    const after = game.getSnapshot();
    expect(after.game.cards).toEqual(before.cards);
    expect(after.game.selectedIds).toEqual(before.selectedIds);
    expect(after.game.moves).toBe(before.moves);
    expect(after.game.score).toBe(before.score);
    expect(after.epoch).toBe(before.epoch);
    expect(after.progress).toEqual(before.progress);
    expect(after.game.status).toBe('playing');
    expect(after.level).toBe(anchored.level);
    expect(retrySpy).not.toHaveBeenCalled();
    expect(chooseSpy).not.toHaveBeenCalled();

    // 实际选择关卡仍走原逻辑：chooseLevel → startLevel（epoch 递增、回到 preview）。
    await tap(game, 'hud:level');
    expect(game.getSnapshot().showLevelSelect).toBe(true);
    await tap(game, 'level:1');
    expect(game.getSnapshot().showLevelSelect).toBe(false);
    expect(chooseSpy).toHaveBeenCalledWith(1);
    expect(retrySpy).not.toHaveBeenCalled();
    expect(game.getSnapshot().epoch).toBeGreaterThan(before.epoch);
    expect(game.getSnapshot().game.status).toBe('preview');
  });

  it('StageHost 图片缓存直供 CanvasUI，三宠缩略图预载且全局去重', async () => {
    const game = await bootFromEntry();
    const sources = host.images.map((image) => image.src);
    for (const source of Object.values(PET_IMAGE_MAP)) {
      expect(sources.filter((item) => item === source), source).toHaveLength(1);
    }
    expect(new Set(sources).size).toBe(sources.length);
    expect(game.runtime.session.getCurrentFrame()).toMatchObject({
      scene: 'floating-island', ambientMotion: true, reducedMotion: false,
    });
    expect(host.pendingRafCount).toBe(1);

    expect(game.dispatch({ type: 'openPetAtlas' })).toBe(true);
    await flush();
    const imageOperations = game.renderer.ui.getScene()?.operations.filter(
      (operation) => operation.kind === 'image',
    ) ?? [];
    expect(new Set(imageOperations.map((operation) => operation.image))).toEqual(
      new Set(Object.values(PET_IMAGE_MAP)),
    );
    const imageCount = host.images.length;
    const callCount = host.calls.length;
    expect(host.stepFrame()).toBe(true);
    const frameCalls = host.calls.slice(callCount);
    for (const source of Object.values(PET_IMAGE_MAP)) {
      const loaded = host.images.find((image) => image.src === source);
      expect(loaded).toBeDefined();
      expect(frameCalls.some((call) => call.name === 'drawImage' && call.args[0] === loaded)).toBe(true);
    }
    expect(host.images).toHaveLength(imageCount);
    expect(host.pendingRafCount).toBe(1);
  });

  it('reducedMotion 保留富场景静态终态且从零开始就没有 RAF', async () => {
    seedDirectionPet();
    const game = createMemoryMatchGame({ reducedMotion: true });
    activeGames.push(game);
    await game.start();
    await flush();
    const frame = game.runtime.session.getCurrentFrame();
    expect(frame).toMatchObject({
      scene: 'floating-island', ambientMotion: false, reducedMotion: true,
    });
    expect(frame?.petRig?.timeMs).toBe(frame?.petRig?.durationMs);
    expect(host.pendingRafCount).toBe(0);
    expect(host.rafRequestCount).toBe(0);
    expect(host.stepFrame()).toBe(false);
  });

  it('统一 resize/DPR/onShow/onHide，13 条语义音频全部接到生产 WechatAudio', async () => {
    const game = await bootFromEntry();
    host.resize(320, 568);
    await flush();
    expect(game.host.dpr).toBe(2);
    expect(game.getLayout().viewportWidth).toBe(320);
    expect(game.getLayout().viewportHeight).toBe(568);
    expect(game.getLayout().fits).toBe(true);
    expect(game.getLayout().companion.height).toBeGreaterThanOrEqual(44);
    expect(game.getLayout().board.cardWidth).toBeGreaterThanOrEqual(44);
    expect(game.getLayout().board.cardHeight).toBeGreaterThanOrEqual(44);
    expect(game.getLayout().primaryAction.height).toBeGreaterThanOrEqual(44);
    expect(host.canvas.width).toBe(640);
    expect(host.canvas.height).toBe(1136);

    await advance(game.getSnapshot().config.previewSeconds * 1000 + 250);
    const first = game.getSnapshot().game.cards[0]!;
    await tap(game, `card:${first.id}`);
    expect(game.getSnapshot().game.selectedIds).toEqual([first.id]);
    expect(host.pendingRafCount).toBe(1);

    host.emit('hide', {});
    expect(game.getSnapshot().hidden).toBe(true);
    expect(game.runtime.getState().hidden).toBe(true);
    expect(host.pendingRafCount).toBe(0);
    host.emit('hide', {});
    expect(host.pendingRafCount).toBe(0);
    host.emit('show', {});
    await flush();
    expect(game.getSnapshot().hidden).toBe(false);
    expect(game.runtime.getState().hidden).toBe(false);
    expect(host.pendingRafCount).toBe(1);
    const requestsAfterShow = host.rafRequestCount;
    host.emit('show', {});
    await flush();
    expect(host.pendingRafCount).toBe(1);
    expect(host.rafRequestCount).toBe(requestsAfterShow);

    game.runtime.unlockFromUserGesture();
    for (const cue of BASIC_AUDIO_CUES) game.runtime.playCue(cue);
    for (const petId of ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai'] as const) {
      game.runtime.playCue('pet.cast', petId);
      game.runtime.playCue('pet.active', petId);
    }
    expect(new Set(host.audioSources)).toEqual(new Set(AUDIO_ASSETS.map((asset) => asset.src)));
    expect(AUDIO_ASSETS).toHaveLength(13);
  });

  it('单张缩略图失败不清空缓存，其他缩略图与当前 PetRig atlas 仍真实绘制', async () => {
    const failedSource = PET_IMAGE_MAP['pu-tong'];
    host = createMockHost({ failImageSources: [failedSource] });
    scope.wx = host.wx;
    seedDirectionPet();
    const game = createMemoryMatchGame();
    activeGames.push(game);
    await game.start();
    await flush();

    const atlasSource = game.runtime.session.getCurrentFrame()?.petRig?.atlasSrc;
    expect(atlasSource).toContain('/canvas-runtime/assets/pet-rig/dou-hao-wei');
    const atlas = host.images.find((image) => image.src === atlasSource);
    expect(atlas).toBeDefined();
    expect(host.calls.some((call) => call.name === 'drawImage' && call.args[0] === atlas)).toBe(true);
    expect(game.getDiagnostics().resourceIssues.some((message) => message.includes(failedSource))).toBe(true);

    game.dispatch({ type: 'openPetAtlas' });
    await flush();
    for (const source of Object.values(PET_IMAGE_MAP)) {
      if (source === failedSource) continue;
      const loaded = host.images.find((image) => image.src === source);
      expect(loaded, source).toBeDefined();
      expect(
        host.calls.some((call) => call.name === 'drawImage' && call.args[0] === loaded),
        source,
      ).toBe(true);
    }
  });

  it('分包失败不继续请求 atlas，显式降级但保留三宠缩略图与基本 Canvas', async () => {
    host = createMockHost({ failSubpackage: true });
    scope.wx = host.wx;
    seedDirectionPet();
    const game = createMemoryMatchGame();
    activeGames.push(game);
    await game.start();
    await flush();

    expect(game.getDiagnostics().resourceIssues.some((message) =>
      message.includes('Canvas atlas subpackage failed: subpackage unavailable'))).toBe(true);
    expect(game.runtime.session.getCurrentFrame()?.petRig).toBeNull();
    expect(host.images.some((image) => image.src.includes('/canvas-runtime/assets/pet-rig/'))).toBe(false);
    for (const source of Object.values(PET_IMAGE_MAP)) {
      expect(host.images.filter((image) => image.src === source), source).toHaveLength(1);
    }
    expect(texts()).toEqual(expect.arrayContaining(['L1 初芽岛 ›', '♫ 声音']));
  });

  it('图片与 atlas 分包失败只降级表现，基本 Canvas 与真实首翻仍可玩', async () => {
    host = createMockHost({ failImages: true, failSubpackage: true });
    scope.wx = host.wx;
    const errors: string[] = [];
    const game = createMemoryMatchGame({ onError: (message) => errors.push(message) });
    activeGames.push(game);
    await game.start();
    await flush();
    expect(host.canvases).toHaveLength(1);
    expect(game.getDiagnostics().resourceIssues.length).toBeGreaterThan(0);
    expect(errors.length).toBeGreaterThan(0);
    expect(texts()).toEqual(expect.arrayContaining(['L1 初芽岛 ›', '♫ 声音']));

    await advance(game.getSnapshot().config.previewSeconds * 1000 + 250);
    const first = game.getSnapshot().game.cards[0]!;
    await tap(game, `card:${first.id}`);
    expect(game.getSnapshot().game.selectedIds).toEqual([first.id]);
    expect(game.getSnapshot().game.cards[0]?.isFlipped).toBe(true);
    expect(game.getSnapshot().destroyed).toBe(false);
  });
});

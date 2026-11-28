// @ts-expect-error -- node:fs 仅在 Vitest 进程使用
import fs from 'node:fs';
// @ts-expect-error -- node:path 仅在 Vitest 进程使用
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CanvasSession,
  canvasSessionFootprintPoint,
} from '../../miniprogram/game/canvas-session';
import {
  createProductionAtlasPreparer,
  createProductionRuntime,
  prepareProductionAtlas,
  type ProductionRuntime,
} from '../../miniprogram/game/production-runtime';
import {
  CanvasSession as LegacyCanvasSession,
  canvasSessionFootprintPoint as legacyCanvasSessionFootprintPoint,
} from '../../miniprogram/pages/index/canvas-session';
import {
  PET_RIG_ON_DEMAND_LOADS,
  PET_RIG_SUBPACKAGE_ROOT,
} from '../../miniprogram/utils/pet-rig-assets';

const LOAD = PET_RIG_ON_DEMAND_LOADS[0];
if (LOAD === undefined) throw new Error('Missing production atlas load');

describe('生产 CanvasSession 迁移单一实现', () => {
  it('旧首页路径与新路径是同一类/函数，旧文件只保留纯 re-export', () => {
    expect(LegacyCanvasSession).toBe(CanvasSession);
    expect(legacyCanvasSessionFootprintPoint).toBe(canvasSessionFootprintPoint);
    const legacy = fs.readFileSync(
      path.resolve('miniprogram/pages/index/canvas-session.ts'), 'utf8',
    ) as string;
    expect(legacy).toContain("export * from '../../game/canvas-session'");
    expect(legacy).not.toContain('class CanvasSession');
    expect(legacy).not.toContain('createFootprintSession');
  });

  it('迁移后的 StageHost 与会话共用注入 now，保留 RAF epoch 修复', () => {
    const source = fs.readFileSync(
      path.resolve('miniprogram/game/canvas-session.ts'), 'utf8',
    ) as string;
    expect(source).toContain('now: this.now');
    expect(source).toContain('createProductionFrameDriver');
    expect(source).toContain('createFootprintSession');
  });
});

describe('生产 PetRig atlas 按需分包', () => {
  it('同时传 canvas-runtime root+name，成功回调后才完成准备', async () => {
    let complete!: () => void;
    const gate = new Promise<void>((resolve) => { complete = resolve; });
    const loadSubpackage = vi.fn((options: {
      root: string; name: string; success: () => void; fail: (error: unknown) => void;
    }) => { void gate.then(options.success); });
    let settled = false;
    const preparing = prepareProductionAtlas(LOAD, { loadSubpackage }).then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(loadSubpackage).toHaveBeenCalledWith(expect.objectContaining({
      root: 'canvas-runtime',
      name: 'canvas-runtime',
    }));
    expect(PET_RIG_SUBPACKAGE_ROOT).toBe('canvas-runtime');
    complete();
    await preparing;
    expect(settled).toBe(true);
  });

  it('真实分包 fail/同步抛错均拒绝；非生产根不触碰 wx', async () => {
    const failed = vi.fn((options: { fail: (error: unknown) => void }) => {
      options.fail({ errMsg: 'network denied' });
    });
    await expect(prepareProductionAtlas(LOAD, { loadSubpackage: failed })).rejects.toThrow(
      'Canvas atlas subpackage failed: network denied',
    );
    await expect(prepareProductionAtlas(LOAD, {
      loadSubpackage: () => { throw new Error('sync denied'); },
      getSystemInfoSync: () => ({ platform: 'devtools' }),
    })).rejects.toThrow('Canvas atlas subpackage failed: sync denied');
    const loadSubpackage = vi.fn();
    await expect(prepareProductionAtlas(
      { ...LOAD, subpackageRoot: 'main' }, { loadSubpackage },
    )).rejects.toThrow('root mismatch');
    expect(loadSubpackage).not.toHaveBeenCalled();
  });

  it('devtools 缺失真实 loadSubpackage 同样拒绝，不用本地图片冒充分包成功', async () => {
    await expect(createProductionAtlasPreparer({
      getSystemInfoSync: () => ({ platform: 'devtools' }),
    })(LOAD)).rejects.toThrow('wx.loadSubpackage unavailable on devtools');
  });

  it.each(['android', 'ios', 'windows', '', 'DEVTOOLS'])(
    'API 缺失时 %s 宿主必须真实失败',
    async (platform) => {
      await expect(prepareProductionAtlas(LOAD, {
        getSystemInfoSync: () => ({ platform }),
      })).rejects.toThrow('wx.loadSubpackage unavailable');
    },
  );

  it('平台未知/读取失败/API 存在但 fail 均不走 devtools 绕过', async () => {
    await expect(prepareProductionAtlas(LOAD, {})).rejects.toThrow('unavailable');
    await expect(prepareProductionAtlas(LOAD, {
      getSystemInfoSync: () => { throw new Error('unknown host'); },
    })).rejects.toThrow('unavailable');
    await expect(prepareProductionAtlas(LOAD, {
      loadSubpackage: (options: { fail: (error: unknown) => void }) => options.fail('real fail'),
      getSystemInfoSync: () => ({ platform: 'devtools' }),
    })).rejects.toThrow('Canvas atlas subpackage failed');
  });
});

class MockInnerAudioContext {
  autoplay = false;
  obeyMuteSwitch = false;
  loop = false;
  src = '';
  volume = 1;
  playCalls = 0;
  pauseCalls = 0;
  stopCalls = 0;
  destroyCalls = 0;
  readonly endedListeners = new Set<() => void>();
  readonly stopListeners = new Set<() => void>();
  readonly errorListeners = new Set<() => void>();
  play(): void { this.playCalls += 1; }
  pause(): void { this.pauseCalls += 1; }
  stop(): void { this.stopCalls += 1; }
  destroy(): void { this.destroyCalls += 1; }
  onEnded(listener: () => void): void { this.endedListeners.add(listener); }
  offEnded(listener: () => void): void { this.endedListeners.delete(listener); }
  onStop(listener: () => void): void { this.stopListeners.add(listener); }
  offStop(listener: () => void): void { this.stopListeners.delete(listener); }
  onError(listener: () => void): void { this.errorListeners.add(listener); }
  offError(listener: () => void): void { this.errorListeners.delete(listener); }
}

const scope = globalThis as Record<string, unknown>;
let originalWx: unknown;
let contexts: MockInnerAudioContext[];
let runtimes: ProductionRuntime[];

beforeEach(() => {
  originalWx = scope.wx;
  contexts = [];
  runtimes = [];
  const storage = new Map<string, unknown>();
  scope.wx = {
    createInnerAudioContext: (): MockInnerAudioContext => {
      const context = new MockInnerAudioContext();
      contexts.push(context);
      return context;
    },
    getStorageSync: (key: string): unknown => storage.get(key) ?? '',
    setStorageSync: (key: string, value: unknown): void => { storage.set(key, value); },
    setInnerAudioOption: () => undefined,
  };
});

afterEach(() => {
  for (const runtime of runtimes.splice(0)) runtime.destroy();
  if (originalWx === undefined) delete scope.wx;
  else scope.wx = originalWx;
  vi.restoreAllMocks();
});

function makeRuntime(): ProductionRuntime {
  const runtime = createProductionRuntime({
    api: { getSystemInfoSync: () => ({ platform: 'devtools' }) },
    now: () => 1000,
  });
  runtimes.push(runtime);
  return runtime;
}

describe('生产运行时复用现有 WechatAudio', () => {
  it('首次手势前零实例零播放；真实触摸解锁且音频失败不阻断会话意图', () => {
    const runtime = makeRuntime();
    expect(contexts).toHaveLength(0);
    expect(runtime.playCue('ui.tap')).toBe(false);
    expect(runtime.audio.startMusic()).toBe(false);
    expect(contexts).toHaveLength(0);

    // 尚未 attach 时会话不命中，但触摸本身仍是合法首次手势。
    expect(runtime.handleTouch({ x: 0, y: 0 })).toBeNull();
    expect(contexts).toHaveLength(1);
    const bgm = contexts[0]!;
    expect(bgm).toMatchObject({
      src: '/assets/audio/bgm-floating-morning.mp3',
      loop: true,
      autoplay: false,
      obeyMuteSwitch: true,
      playCalls: 1,
    });
    expect(runtime.handleTouch({ x: 0, y: 0 })).toBeNull();
    expect(contexts).toHaveLength(1);
    expect(bgm.playCalls).toBe(1);

    expect(runtime.playCue('card.flip')).toBe(true);
    expect(runtime.playCue('pet.cast', 'pu-tong')).toBe(true);
    expect(contexts.slice(1).map((context) => context.src)).toEqual([
      '/assets/audio/card-flip.mp3',
      '/assets/audio/putong-cast.mp3',
    ]);
  });

  it('手势前后台往返不锁死解锁，恢复也不代替首次手势', async () => {
    const runtime = makeRuntime();
    runtime.onHide();
    expect(runtime.unlockFromUserGesture()).toBe(false);
    expect(contexts).toHaveLength(0);
    await runtime.onShow();
    expect(contexts).toHaveLength(0);
    expect(runtime.unlockFromUserGesture()).toBe(true);
    expect(contexts).toHaveLength(1);
    expect(contexts[0]?.playCalls).toBe(1);
  });

  it('onHide 暂停 BGM/SFX，onShow 恢复，destroy 幂等释放全部实例和监听', async () => {
    const runtime = makeRuntime();
    expect(runtime.unlockFromUserGesture()).toBe(true);
    expect(runtime.playCue('ui.tap')).toBe(true);
    const bgm = contexts[0]!;
    const sfx = contexts[1]!;

    runtime.onHide();
    runtime.onHide();
    expect(runtime.getState()).toEqual({ hidden: true, destroyed: false });
    expect(runtime.session.getState().hidden).toBe(true);
    expect(bgm.pauseCalls).toBe(1);
    expect(sfx.pauseCalls).toBe(1);
    const count = contexts.length;
    expect(runtime.playCue('card.flip')).toBe(false);
    expect(contexts).toHaveLength(count);

    await runtime.onShow();
    expect(runtime.getState().hidden).toBe(false);
    expect(runtime.session.getState().hidden).toBe(false);
    expect(bgm.playCalls).toBe(2);
    expect(sfx.playCalls).toBe(2);

    runtime.destroy();
    runtime.destroy();
    expect(runtime.getState()).toEqual({ hidden: true, destroyed: true });
    expect(runtime.session.getState().destroyed).toBe(true);
    for (const context of contexts) {
      expect(context.destroyCalls).toBe(1);
      expect(context.endedListeners.size).toBe(0);
      expect(context.stopListeners.size).toBe(0);
      expect(context.errorListeners.size).toBe(0);
    }
    expect(runtime.playCue('level.win')).toBe(false);
    expect(runtime.unlockFromUserGesture()).toBe(false);
    await runtime.onShow();
    expect(bgm.playCalls).toBe(2);
  });
});

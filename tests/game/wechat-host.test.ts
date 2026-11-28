// 微信小游戏宿主适配层测试：全部通过注入的 mock wx 驱动，
// 覆盖监听注册与解绑、触控坐标、DPR/窗口尺寸变化、前后台与存储异常；
// 必需 API 缺失或失败必须显式抛错，不允许伪装成微信环境运行通过。

import { describe, expect, it, vi } from 'vitest';
import {
  createWeChatGameHost,
  createWeChatHostClock,
  missingRequiredWeChatApis,
  type WeChatHostDiagnostic,
  type WeChatHostResizeEvent,
  type WeChatHostTouchPoint,
  type WeChatHostWindowInfo,
  type WeChatTouchEventLike,
  type WeChatWindowInfoSource,
} from '../../miniprogram/game/wechat-host';

const BASE_WINDOW_INFO: WeChatWindowInfoSource = {
  windowWidth: 375,
  windowHeight: 667,
  pixelRatio: 2,
  statusBarHeight: 44,
  safeArea: { top: 44, bottom: 667, left: 0, right: 375 },
};

type MockListener = (payload: unknown) => void;

interface MockWxState {
  readonly createdCanvases: unknown[];
  /** 每个 wx.onXxx 注册到底层一次的处理器（按事件名）。 */
  readonly registered: Record<string, MockListener[]>;
  readonly offCalls: Array<{ api: string; handler: MockListener }>;
  readonly showToastCalls: Array<{ title: string; icon?: string; duration?: number }>;
  readonly storage: Map<string, unknown>;
  emit(kind: 'show' | 'hide' | 'resize' | 'touchStart' | 'touchMove' | 'touchEnd', payload: unknown): void;
}

interface MockWxOptions {
  readonly windowInfo?: WeChatWindowInfoSource;
  /** 用 getSystemInfoSync 替代 getWindowInfo（旧基础库回退路径）。 */
  readonly useSystemInfoSync?: boolean;
  /** 需要从 mock wx 上剔除的 API 名（模拟缺失）。 */
  readonly without?: readonly string[];
  readonly storageReadError?: Error;
  readonly storageWriteError?: Error;
  readonly showToastError?: Error;
  readonly createCanvasError?: Error;
  readonly createCanvasReturnsNull?: boolean;
  readonly onShowError?: Error;
}

interface MockWx {
  createCanvas(): unknown;
  getWindowInfo(): WeChatWindowInfoSource;
  getSystemInfoSync(): WeChatWindowInfoSource;
  onShow(callback: MockListener): void;
  offShow(callback: MockListener): void;
  onHide(callback: MockListener): void;
  offHide(callback: MockListener): void;
  onWindowResize(callback: MockListener): void;
  offWindowResize(callback: MockListener): void;
  onTouchStart(callback: (event: WeChatTouchEventLike) => void): void;
  offTouchStart(callback: (event: WeChatTouchEventLike) => void): void;
  onTouchMove(callback: (event: WeChatTouchEventLike) => void): void;
  offTouchMove(callback: (event: WeChatTouchEventLike) => void): void;
  onTouchEnd(callback: (event: WeChatTouchEventLike) => void): void;
  offTouchEnd(callback: (event: WeChatTouchEventLike) => void): void;
  getStorageSync(key: string): unknown;
  setStorageSync(key: string, value: unknown): void;
  showToast(options: { title: string; icon?: string; duration?: number }): void;
}

function createMockWx(options: MockWxOptions = {}): { wx: MockWx; state: MockWxState } {
  const createdCanvases: unknown[] = [];
  const registered: Record<string, MockListener[]> = {
    show: [], hide: [], resize: [], touchStart: [], touchMove: [], touchEnd: [],
  };
  const offCalls: Array<{ api: string; handler: MockListener }> = [];
  const showToastCalls: Array<{ title: string; icon?: string; duration?: number }> = [];
  const storage = new Map<string, unknown>();
  const windowInfo = options.windowInfo ?? BASE_WINDOW_INFO;

  const on = (kind: keyof typeof registered): MockListener[] => registered[kind];

  const wx: MockWx = {
    createCanvas(): unknown {
      if (options.createCanvasError) throw options.createCanvasError;
      if (options.createCanvasReturnsNull) return null;
      const canvas = { width: 0, height: 0 };
      createdCanvases.push(canvas);
      return canvas;
    },
    getWindowInfo(): WeChatWindowInfoSource {
      return windowInfo;
    },
    getSystemInfoSync(): WeChatWindowInfoSource {
      return windowInfo;
    },
    onShow(callback: MockListener): void {
      if (options.onShowError) throw options.onShowError;
      on('show').push(callback);
    },
    offShow(callback: MockListener): void {
      offCalls.push({ api: 'offShow', handler: callback });
    },
    onHide(callback: MockListener): void {
      on('hide').push(callback);
    },
    offHide(callback: MockListener): void {
      offCalls.push({ api: 'offHide', handler: callback });
    },
    onWindowResize(callback: MockListener): void {
      on('resize').push(callback);
    },
    offWindowResize(callback: MockListener): void {
      offCalls.push({ api: 'offWindowResize', handler: callback });
    },
    onTouchStart(callback: (event: WeChatTouchEventLike) => void): void {
      on('touchStart').push(callback as MockListener);
    },
    offTouchStart(callback: (event: WeChatTouchEventLike) => void): void {
      offCalls.push({ api: 'offTouchStart', handler: callback as MockListener });
    },
    onTouchMove(callback: (event: WeChatTouchEventLike) => void): void {
      on('touchMove').push(callback as MockListener);
    },
    offTouchMove(callback: (event: WeChatTouchEventLike) => void): void {
      offCalls.push({ api: 'offTouchMove', handler: callback as MockListener });
    },
    onTouchEnd(callback: (event: WeChatTouchEventLike) => void): void {
      on('touchEnd').push(callback as MockListener);
    },
    offTouchEnd(callback: (event: WeChatTouchEventLike) => void): void {
      offCalls.push({ api: 'offTouchEnd', handler: callback as MockListener });
    },
    getStorageSync(key: string): unknown {
      if (options.storageReadError) throw options.storageReadError;
      return storage.has(key) ? storage.get(key) : '';
    },
    setStorageSync(key: string, value: unknown): void {
      if (options.storageWriteError) throw options.storageWriteError;
      storage.set(key, value);
    },
    showToast(options2: { title: string; icon?: string; duration?: number }): void {
      if (options.showToastError) throw options.showToastError;
      showToastCalls.push(options2);
    },
  };

  for (const name of options.without ?? []) {
    delete (wx as unknown as Record<string, unknown>)[name];
  }
  if (options.useSystemInfoSync) {
    delete (wx as unknown as Record<string, unknown>).getWindowInfo;
  }

  const state: MockWxState = {
    createdCanvases,
    registered,
    offCalls,
    showToastCalls,
    storage,
    emit(kind, payload): void {
      for (const handler of [...registered[kind]]) handler(payload);
    },
  };
  return { wx, state };
}

const NOW = vi.fn(() => 1_000_000);

function createHost(options: MockWxOptions = {}): {
  host: ReturnType<typeof createWeChatGameHost>;
  state: MockWxState;
} {
  const { wx, state } = createMockWx(options);
  const host = createWeChatGameHost({ api: wx, now: NOW });
  return { host, state };
}

describe('微信小游戏宿主：创建、首画布与窗口信息', () => {
  it('wx.createCanvas 只调用一次，宿主持有首个上屏画布', () => {
    const { host, state } = createHost();
    expect(state.createdCanvases).toHaveLength(1);
    expect(host.canvas).toBe(state.createdCanvases[0]);
  });

  it('windowInfo 暴露窗口尺寸、DPR 与安全区', () => {
    const { host } = createHost();
    const info: WeChatHostWindowInfo = host.windowInfo;
    expect(info.windowWidth).toBe(375);
    expect(info.windowHeight).toBe(667);
    expect(info.dpr).toBe(2);
    expect(info.safeArea).toEqual({ top: 44, bottom: 667, left: 0, right: 375 });
    expect(host.dpr).toBe(2);
  });

  it('clock 契约可注入，默认时钟跟随 Date.now', () => {
    const { host } = createHost();
    expect(host.clock.now()).toBe(1_000_000);
    const defaultClock = createWeChatHostClock();
    expect(Math.abs(defaultClock.now() - Date.now())).toBeLessThan(5_000);
  });

  it('getWindowInfo 缺失时回退 getSystemInfoSync，来源如实记录', () => {
    const { host } = createHost({ useSystemInfoSync: true });
    expect(host.windowInfo.windowWidth).toBe(375);
    expect(host.windowInfo.safeArea.top).toBe(44);
    expect(host.capabilities.windowInfoSource).toBe('wx.getSystemInfoSync');
  });

  it('安全区缺失时用 statusBarHeight 兜底，越界值被钳制', () => {
    const { host } = createHost({
      windowInfo: {
        windowWidth: 320,
        windowHeight: 568,
        pixelRatio: 3,
        statusBarHeight: 20,
      },
    });
    expect(host.windowInfo.safeArea.top).toBe(20);
    expect(host.windowInfo.safeArea).toEqual({ top: 20, bottom: 0, left: 0, right: 0 });
  });

  it('构造后状态为前台、未销毁、无订阅', () => {
    const { host } = createHost();
    expect(host.getState()).toEqual({
      visible: true,
      destroyed: false,
      windowWidth: 375,
      windowHeight: 667,
      dpr: 2,
      activeListeners: 0,
    });
  });
});

describe('微信小游戏宿主：API 缺失或失败拒绝伪装', () => {
  it('api 为空时 missingRequiredWeChatApis 返回 wx 并抛错', () => {
    expect(missingRequiredWeChatApis(null)).toEqual(['wx']);
    expect(missingRequiredWeChatApis(undefined)).toEqual(['wx']);
    expect(() => createWeChatGameHost({ api: null })).toThrow(/wx/);
  });

  it('必需 API 缺失时聚合列出全部缺失项', () => {
    const { wx } = createMockWx({ without: ['onTouchMove', 'setStorageSync'] });
    expect(missingRequiredWeChatApis(wx)).toEqual(['wx.onTouchMove', 'wx.setStorageSync']);
    expect(() => createWeChatGameHost({ api: wx })).toThrow(
      /wx\.onTouchMove、wx\.setStorageSync/,
    );
  });

  it('窗口信息来源同时缺失时点名并拒绝', () => {
    const { wx } = createMockWx({ without: ['getWindowInfo'] });
    delete (wx as unknown as Record<string, unknown>).getSystemInfoSync;
    expect(missingRequiredWeChatApis(wx)).toContain('wx.getWindowInfo|wx.getSystemInfoSync');
    expect(() => createWeChatGameHost({ api: wx })).toThrow(
      /wx\.getWindowInfo\|wx\.getSystemInfoSync/,
    );
  });

  it('createCanvas 失败或返回空值时显式抛错', () => {
    const { wx: throwingWx } = createMockWx({ createCanvasError: new Error('boom') });
    expect(() => createWeChatGameHost({ api: throwingWx })).toThrow(
      /微信宿主创建画布失败：boom/,
    );
    const { wx: nullWx } = createMockWx({ createCanvasReturnsNull: true });
    expect(() => createWeChatGameHost({ api: nullWx })).toThrow(/wx\.createCanvas 返回空值/);
  });

  it('getWindowInfo 抛错/非法时创建失败而非静默兜底', () => {
    const { wx } = createMockWx({
      windowInfo: { windowWidth: 0, windowHeight: 667, pixelRatio: 2 },
    });
    expect(() => createWeChatGameHost({ api: wx })).toThrow(/窗口信息非法/);
    const { wx: badDpr } = createMockWx({
      windowInfo: { windowWidth: 375, windowHeight: 667, pixelRatio: 0 },
    });
    expect(() => createWeChatGameHost({ api: badDpr })).toThrow(/像素密度非法/);
  });

  it('生命周期监听注册抛错时创建失败并点名 API', () => {
    const { wx } = createMockWx({ onShowError: new Error('callback taken') });
    expect(() => createWeChatGameHost({ api: wx })).toThrow(
      /注册 wx\.onShow 失败：callback taken/,
    );
  });
});

describe('微信小游戏宿主：前后台生命周期', () => {
  it('onHide/onShow 派发给订阅者并维护可见状态', () => {
    const { host, state } = createHost();
    const hides: number[] = [];
    const shows: number[] = [];
    host.onHide(() => hides.push(1));
    host.onShow(() => shows.push(1));

    state.emit('hide', {});
    expect(hides).toHaveLength(1);
    expect(host.getState().visible).toBe(false);

    state.emit('show', {});
    expect(shows).toHaveLength(1);
    expect(host.getState().visible).toBe(true);
  });

  it('解绑后不再派发，activeListeners 同步回落', () => {
    const { host, state } = createHost();
    const hides: number[] = [];
    const unbind = host.onHide(() => hides.push(1));
    expect(host.getState().activeListeners).toBe(1);

    unbind();
    expect(host.getState().activeListeners).toBe(0);
    state.emit('hide', {});
    expect(hides).toHaveLength(0);
  });
});

describe('微信小游戏宿主：触控坐标与订阅', () => {
  it('touchStart/move/end 派发逻辑坐标点，end 取 changedTouches', () => {
    const { host, state } = createHost();
    const starts: Array<readonly WeChatHostTouchPoint[]> = [];
    const moves: Array<readonly WeChatHostTouchPoint[]> = [];
    const ends: Array<readonly WeChatHostTouchPoint[]> = [];
    host.onTouchStart((event) => starts.push(event.points));
    host.onTouchMove((event) => moves.push(event.points));
    host.onTouchEnd((event) => ends.push(event.points));

    state.emit('touchStart', {
      touches: [{ identifier: 7, clientX: 120.5, clientY: 40.25 }],
      timeStamp: 123,
    });
    state.emit('touchMove', {
      touches: [{ identifier: 7, clientX: 121, clientY: 41 }],
    });
    // 微信 touchEnd 时 touches 为空，changedTouches 携带离屏触点。
    state.emit('touchEnd', {
      touches: [],
      changedTouches: [{ identifier: 9, clientX: 3, clientY: 4 }],
    });

    expect(starts).toEqual([[{ id: 7, x: 120.5, y: 40.25 }]]);
    expect(moves).toEqual([[{ id: 7, x: 121, y: 41 }]]);
    expect(ends).toEqual([[{ id: 9, x: 3, y: 4 }]]);
  });

  it('touchOffsetX/Y 生效：触点换算到画布坐标系', () => {
    const { wx, state } = createMockWx();
    const host = createWeChatGameHost({ api: wx, now: NOW, touchOffsetX: 10, touchOffsetY: 20 });
    const points: Array<readonly WeChatHostTouchPoint[]> = [];
    host.onTouchStart((event) => points.push(event.points));

    state.emit('touchStart', {
      touches: [{ identifier: 1, clientX: 110, clientY: 70 }],
    });
    expect(points).toEqual([[{ id: 1, x: 100, y: 50 }]]);
  });

  it('clientX 缺失回退 pageX，非有限坐标与缺 id 触点被清洗', () => {
    const { host, state } = createHost();
    const points: Array<readonly WeChatHostTouchPoint[]> = [];
    host.onTouchStart((event) => points.push(event.points));

    state.emit('touchStart', {
      touches: [
        { pageX: 50, pageY: 60 },
        { clientX: Number.NaN, clientY: 10 },
        { clientX: 5 },
        { identifier: 3, clientX: 8, clientY: 9 },
      ],
    });
    // 第二点 NaN、第三点 y 缺失被剔除；第一点回退 pageX 且 id 回退序号 0。
    expect(points).toEqual([
      [
        { id: 0, x: 50, y: 60 },
        { id: 3, x: 8, y: 9 },
      ],
    ]);
  });

  it('多订阅者共享一次底层注册；逐个解绑后底层注册保持单次', () => {
    const { host, state } = createHost();
    const a: number[] = [];
    const b: number[] = [];
    const unbindA = host.onTouchStart((event) => a.push(event.points.length));
    host.onTouchStart((event) => b.push(event.points.length));

    state.emit('touchStart', { touches: [{ identifier: 1, clientX: 1, clientY: 2 }] });
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(1);
    expect(state.registered.touchStart).toHaveLength(1);

    unbindA();
    state.emit('touchStart', { touches: [{ identifier: 1, clientX: 1, clientY: 2 }] });
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(2);
    expect(state.registered.touchStart).toHaveLength(1);
  });

  it('touchEnd 解绑调用 wx.offTouchEnd 且与注册时为同一函数引用', () => {
    const { host, state } = createHost();
    const unbind = host.onTouchEnd(() => undefined);
    unbind();
    // 订阅解绑只清内部订阅集合，不动底层 wx 监听（宿主销毁时统一 off）。
    expect(state.offCalls).toEqual([]);
    expect(state.registered.touchEnd).toHaveLength(1);

    host.destroy();
    expect(state.offCalls).toHaveLength(6);
    const offTouchEnd = state.offCalls.find((call) => call.api === 'offTouchEnd');
    expect(offTouchEnd).toBeDefined();
    expect(offTouchEnd?.handler).toBe(state.registered.touchEnd[0]);
  });
});

describe('微信小游戏宿主：DPR 与窗口尺寸变化', () => {
  it('resize 派发新尺寸，DPR 保持不变，windowInfo 同步更新', () => {
    const { host, state } = createHost();
    const events: WeChatHostResizeEvent[] = [];
    host.onResize((event) => events.push(event));

    state.emit('resize', { size: { windowWidth: 812, windowHeight: 375 } });
    expect(events).toHaveLength(1);
    expect(events[0]?.width).toBe(812);
    expect(events[0]?.height).toBe(375);
    expect(events[0]?.dpr).toBe(2);
    expect(events[0]?.windowInfo.windowWidth).toBe(812);
    expect(events[0]?.windowInfo.safeArea.top).toBe(44);
    expect(host.windowInfo.windowWidth).toBe(812);
    expect(host.getState()).toMatchObject({ windowWidth: 812, windowHeight: 375, dpr: 2 });
  });

  it('旧字段形态（无 size 包裹）也能解析', () => {
    const { host, state } = createHost();
    const widths: number[] = [];
    host.onResize((event) => widths.push(event.width));
    state.emit('resize', { windowWidth: 400, windowHeight: 700 });
    expect(widths).toEqual([400]);
  });

  it('非法 resize 尺寸拒绝派发并留诊断', () => {
    const { host, state } = createHost();
    const events: WeChatHostResizeEvent[] = [];
    host.onResize((event) => events.push(event));

    state.emit('resize', { size: { windowWidth: 0, windowHeight: 700 } });
    state.emit('resize', { size: {} });
    expect(events).toHaveLength(0);
    expect(host.getState().windowWidth).toBe(375);
    const diagnostics: readonly WeChatHostDiagnostic[] = host.getDiagnostics();
    expect(diagnostics).toHaveLength(2);
    expect(diagnostics.every((item) => item.kind === 'resize-invalid')).toBe(true);
    expect(diagnostics[0]?.api).toBe('wx.onWindowResize');
    expect(diagnostics[0]?.at).toBe(1_000_000);
  });

  it('resize 解绑后不再派发', () => {
    const { host, state } = createHost();
    const events: WeChatHostResizeEvent[] = [];
    const unbind = host.onResize((event) => events.push(event));
    unbind();
    state.emit('resize', { size: { windowWidth: 812, windowHeight: 375 } });
    expect(events).toHaveLength(0);
  });
});

describe('微信小游戏宿主：存储端口', () => {
  it('getStorageSync/setStorageSync 透传 mock 存储（GameController 鸭子面）', () => {
    const { host, state } = createHost();
    // 复刻 GameController.readStorage/writeStorage 的鸭子探测逻辑，
    // 证明 storage 端口可直接作为控制器注入件。
    const readStorage = (storage: unknown, key: string): string | null => {
      const port = storage as { getStorageSync?: (k: string) => unknown };
      if (typeof port?.getStorageSync === 'function') return port.getStorageSync(key) as string | null;
      return null;
    };
    const writeStorage = (storage: unknown, key: string, value: string): boolean => {
      const port = storage as { setStorageSync?: (k: string, v: unknown) => void };
      if (typeof port?.setStorageSync === 'function') {
        port.setStorageSync(key, value);
        return true;
      }
      return false;
    };

    expect(writeStorage(host.storage, 'mm:best', '{"level":4}')).toBe(true);
    expect(state.storage.get('mm:best')).toBe('{"level":4}');
    expect(readStorage(host.storage, 'mm:best')).toBe('{"level":4}');
    expect(host.storage.getStorageSync('mm:missing')).toBeNull();
    // 写入空串同样按缺键语义归一为 null。
    expect(host.storage.tryWriteText('mm:empty', '')).toBe(true);
    expect(host.storage.getStorageSync('mm:empty')).toBeNull();
  });

  it('读取异常抛错并留 storage-read 诊断；tryReadText 安全返回 null', () => {
    const { host } = createHost({
      storageReadError: new Error('quota broken'),
    });
    expect(() => host.storage.getStorageSync('mm:best')).toThrow('quota broken');
    expect(host.storage.tryReadText('mm:best')).toBeNull();
    // 每次真实失败的尝试各留一条诊断：两次尝试 = 两条 storage-read。
    const diagnostics = host.getDiagnostics();
    expect(diagnostics).toHaveLength(2);
    for (const item of diagnostics) {
      expect(item).toMatchObject({
        kind: 'storage-read',
        api: 'wx.getStorageSync',
        detail: 'quota broken',
      });
    }
  });

  it('写入异常抛错并留 storage-write 诊断；tryWriteText 安全返回 false', () => {
    const { host, state } = createHost({
      storageWriteError: new Error('disk full'),
    });
    expect(() => host.storage.setStorageSync('mm:best', 'x')).toThrow('disk full');
    expect(host.storage.tryWriteText('mm:best', 'x')).toBe(false);
    expect(state.storage.has('mm:best')).toBe(false);
    // 每次真实失败的尝试各留一条诊断：两次尝试 = 两条 storage-write。
    const diagnostics = host.getDiagnostics();
    expect(diagnostics).toHaveLength(2);
    for (const item of diagnostics) {
      expect(item).toMatchObject({
        kind: 'storage-write',
        api: 'wx.setStorageSync',
        detail: 'disk full',
      });
    }
  });

  it('非字符串存储值按 null 处理，不伪装成文本', () => {
    const { host, state } = createHost();
    state.storage.set('mm:weird', 12345);
    expect(host.storage.getStorageSync('mm:weird')).toBeNull();
  });

  it('诊断队列按 diagnosticsLimit 截尾保留最新', () => {
    const { wx } = createMockWx({ storageReadError: new Error('again') });
    const host = createWeChatGameHost({
      api: wx,
      now: NOW,
      diagnosticsLimit: 2,
    });
    for (let index = 0; index < 4; index += 1) {
      try {
        host.storage.getStorageSync(`k${index}`);
      } catch {
        // 抛错是预期路径
      }
    }
    const diagnostics = host.getDiagnostics();
    expect(diagnostics).toHaveLength(2);
    expect(diagnostics.map((item) => item.detail)).toEqual(['again', 'again']);
  });
});

describe('微信小游戏宿主：toast', () => {
  it('toast 成功调用 wx.showToast 并返回 true', () => {
    const { host, state } = createHost();
    expect(host.toast('本关失败')).toBe(true);
    expect(state.showToastCalls).toEqual([
      { title: '本关失败', icon: 'none', duration: 2000 },
    ]);
    expect(host.getDiagnostics()).toEqual([]);
  });

  it('showToast 缺失时返回 false 并留 api-missing 诊断', () => {
    const { host } = createHost({ without: ['showToast'] });
    expect(host.capabilities.toast).toBe(false);
    expect(host.toast('提示')).toBe(false);
    expect(host.getDiagnostics()[0]).toMatchObject({
      kind: 'api-missing',
      api: 'wx.showToast',
    });
  });

  it('showToast 抛错时返回 false 并留 api-error 诊断', () => {
    const { host } = createHost({ showToastError: new Error('toast denied') });
    expect(host.toast('提示')).toBe(false);
    expect(host.getDiagnostics()[0]).toMatchObject({
      kind: 'api-error',
      api: 'wx.showToast',
      detail: 'toast denied',
    });
  });
});

describe('微信小游戏宿主：销毁与解绑边界', () => {
  it('destroy 解绑全部底层监听且函数引用与注册时一致，事件不再派发', () => {
    const { host, state } = createHost();
    const shows: number[] = [];
    const touches: number[] = [];
    host.onShow(() => shows.push(1));
    host.onTouchStart((event) => touches.push(event.points.length));

    host.destroy();
    expect(host.getState()).toMatchObject({
      destroyed: true,
      visible: true,
      activeListeners: 0,
    });

    state.emit('show', {});
    state.emit('touchStart', { touches: [{ clientX: 1, clientY: 2 }] });
    expect(shows).toHaveLength(0);
    expect(touches).toHaveLength(0);

    expect(state.offCalls.map((call) => call.api)).toEqual([
      'offShow',
      'offHide',
      'offWindowResize',
      'offTouchStart',
      'offTouchMove',
      'offTouchEnd',
    ]);
    const offApiByKind = {
      show: 'offShow',
      hide: 'offHide',
      resize: 'offWindowResize',
      touchStart: 'offTouchStart',
      touchMove: 'offTouchMove',
      touchEnd: 'offTouchEnd',
    } as const;
    for (const [kind, offApi] of Object.entries(offApiByKind)) {
      const offCall = state.offCalls.find((call) => call.api === offApi);
      expect(offCall?.handler).toBe(
        state.registered[kind as keyof typeof state.registered][0],
      );
    }
  });

  it('destroy 幂等：重复销毁不再产生 off 调用', () => {
    const { host, state } = createHost();
    host.destroy();
    host.destroy();
    expect(state.offCalls).toHaveLength(6);
  });

  it('销毁后拒绝继续订阅', () => {
    const { host } = createHost();
    host.destroy();
    expect(() => host.onShow(() => undefined)).toThrow(/已销毁/);
  });

  it('off API 缺失时 destroy 清空订阅并留 api-missing 诊断，不静默吞掉', () => {
    const { host, state } = createHost({
      without: ['offShow', 'offWindowResize', 'offTouchEnd'],
    });
    expect(host.capabilities.detachLifecycle).toBe(false);
    expect(host.capabilities.detachResize).toBe(false);
    expect(host.capabilities.detachTouch).toBe(false);

    host.destroy();
    expect(state.offCalls.map((call) => call.api)).toEqual([
      'offHide',
      'offTouchStart',
      'offTouchMove',
    ]);
    const diagnostics = host.getDiagnostics();
    expect(diagnostics.map((item) => item.api)).toEqual([
      'wx.offShow',
      'wx.offWindowResize',
      'wx.offTouchEnd',
    ]);
    expect(diagnostics.every((item) => item.kind === 'api-missing')).toBe(true);
  });
});




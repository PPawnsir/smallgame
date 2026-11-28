// 微信小游戏宿主、生命周期与触控适配层。
// 本模块不依赖 Page/App/WXML/DOM：只通过注入的 wx 兼容对象工作，
// 向 Canvas Lab 控制器与生产总装暴露可注入的 host/clock 契约。
// 红线：必需 API 缺失或调用失败时显式失败（抛错或诊断留痕），
// 绝不降级伪装成「微信环境运行通过」。

export type WeChatHostUnsubscribe = () => void;

/** 可注入时钟：生产默认 Date.now()，测试/回放可替换为受控时间源。 */
export interface WeChatHostClock {
  now(): number;
}

export function createWeChatHostClock(now?: () => number): WeChatHostClock {
  return { now: now ?? (() => Date.now()) };
}

export interface WeChatHostSafeArea {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

export interface WeChatHostWindowInfo {
  readonly windowWidth: number;
  readonly windowHeight: number;
  readonly dpr: number;
  readonly safeArea: WeChatHostSafeArea;
}

export interface WeChatHostTouchPoint {
  /** 触点 identifier；缺失时按触点序号回退。 */
  readonly id: number;
  /** 画布逻辑坐标（clientX - touchOffsetX），与 SceneFrame 命中坐标系一致。 */
  readonly x: number;
  readonly y: number;
}

export interface WeChatHostTouchEvent {
  readonly points: readonly WeChatHostTouchPoint[];
  readonly timeStamp: number | null;
}

export interface WeChatHostResizeEvent {
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
  readonly windowInfo: WeChatHostWindowInfo;
}

export type WeChatHostDiagnosticKind =
  | 'api-missing'
  | 'api-error'
  | 'storage-read'
  | 'storage-write'
  | 'resize-invalid';

export interface WeChatHostDiagnostic {
  readonly kind: WeChatHostDiagnosticKind;
  /** 失败 API 名，如 'wx.showToast'。 */
  readonly api: string;
  readonly detail: string;
  readonly at: number;
}

export interface WeChatHostCapabilities {
  readonly windowInfoSource: 'wx.getWindowInfo' | 'wx.getSystemInfoSync';
  readonly detachLifecycle: boolean;
  readonly detachResize: boolean;
  readonly detachTouch: boolean;
  readonly toast: boolean;
}

export interface WeChatHostState {
  readonly visible: boolean;
  readonly destroyed: boolean;
  readonly windowWidth: number;
  readonly windowHeight: number;
  readonly dpr: number;
  readonly activeListeners: number;
}

/** wx 触摸事件的原始结构（小游戏 TouchEvent 的最小面）。 */
export interface WeChatTouchDetailLike {
  readonly identifier?: number;
  readonly clientX?: number;
  readonly clientY?: number;
  readonly pageX?: number;
  readonly pageY?: number;
}

export interface WeChatTouchEventLike {
  readonly touches?: readonly WeChatTouchDetailLike[];
  readonly changedTouches?: readonly WeChatTouchDetailLike[];
  readonly timeStamp?: number;
}

/** 窗口信息来源的最小结构面（getWindowInfo / getSystemInfoSync 共用）。 */
export interface WeChatWindowInfoSource {
  readonly windowWidth?: number;
  readonly windowHeight?: number;
  readonly pixelRatio?: number;
  readonly statusBarHeight?: number;
  readonly safeArea?: {
    readonly top?: number;
    readonly bottom?: number;
    readonly left?: number;
    readonly right?: number;
  } | null;
}

/** 本宿主实际消费的 wx 结构面；真实 wx 以 unknown 传入并经结构校验。 */
export interface WeChatGameHostApi {
  createCanvas(): WechatMiniprogram.Canvas;
  getWindowInfo?(): WeChatWindowInfoSource;
  getSystemInfoSync?(): WeChatWindowInfoSource;
  onShow(callback: () => void): void;
  offShow?(callback: () => void): void;
  onHide(callback: () => void): void;
  offHide?(callback: () => void): void;
  onWindowResize(callback: (result: unknown) => void): void;
  offWindowResize?(callback: (result: unknown) => void): void;
  onTouchStart(callback: (event: WeChatTouchEventLike) => void): void;
  offTouchStart?(callback: (event: WeChatTouchEventLike) => void): void;
  onTouchMove(callback: (event: WeChatTouchEventLike) => void): void;
  offTouchMove?(callback: (event: WeChatTouchEventLike) => void): void;
  onTouchEnd(callback: (event: WeChatTouchEventLike) => void): void;
  offTouchEnd?(callback: (event: WeChatTouchEventLike) => void): void;
  getStorageSync(key: string): unknown;
  setStorageSync(key: string, value: unknown): void;
  showToast?(options: { title: string; icon?: string; duration?: number }): void;
}

export interface WeChatGameHostOptions {
  /** wx 全局或等价 mock；结构校验失败会抛错而不是静默降级。 */
  readonly api: unknown;
  readonly now?: () => number;
  /** 触点 → 画布坐标偏移（首画布铺满屏幕时为 0）。 */
  readonly touchOffsetX?: number;
  readonly touchOffsetY?: number;
  readonly diagnosticsLimit?: number;
}

const REQUIRED_WECHAT_API_NAMES: readonly string[] = [
  'createCanvas',
  'onShow',
  'onHide',
  'onWindowResize',
  'onTouchStart',
  'onTouchMove',
  'onTouchEnd',
  'getStorageSync',
  'setStorageSync',
];

/**
 * 结构校验：返回缺失的必需 wx API 全名列表（'wx.' 前缀）。
 * 供总装在启动前自查；空数组表示宿主可创建。
 */
export function missingRequiredWeChatApis(api: unknown): string[] {
  if (api === null || api === undefined || typeof api !== 'object') {
    return ['wx'];
  }
  const source = api as Record<string, unknown>;
  const missing = REQUIRED_WECHAT_API_NAMES.filter(
    (name) => typeof source[name] !== 'function',
  ).map((name) => `wx.${name}`);
  const hasWindowInfoSource =
    typeof source.getWindowInfo === 'function' || typeof source.getSystemInfoSync === 'function';
  if (!hasWindowInfoSource) missing.push('wx.getWindowInfo|wx.getSystemInfoSync');
  return missing;
}

function firstFinite(...values: readonly (number | undefined)[]): number | null {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return null;
}

function clampSafeAreaEdge(value: number | null, windowWidthOrHeight: number): number {
  if (value === null || value < 0) return 0;
  return Math.min(value, windowWidthOrHeight);
}

function readWindowInfo(raw: WeChatWindowInfoSource): WeChatHostWindowInfo {
  const windowWidth = firstFinite(raw.windowWidth);
  const windowHeight = firstFinite(raw.windowHeight);
  const dpr = firstFinite(raw.pixelRatio);
  if (windowWidth === null || windowWidth <= 0 || windowHeight === null || windowHeight <= 0) {
    throw new Error(
      `微信宿主窗口信息非法：windowWidth=${String(raw.windowWidth)} windowHeight=${String(raw.windowHeight)}`,
    );
  }
  if (dpr === null || dpr <= 0) {
    throw new Error(`微信宿主像素密度非法：pixelRatio=${String(raw.pixelRatio)}`);
  }
  const safeArea = raw.safeArea ?? null;
  const statusBarHeight = firstFinite(raw.statusBarHeight);
  const fallbackTop = statusBarHeight !== null && statusBarHeight > 0 ? statusBarHeight : 0;
  return {
    windowWidth,
    windowHeight,
    dpr,
    safeArea: {
      top: clampSafeAreaEdge(firstFinite(safeArea?.top) ?? fallbackTop, windowHeight),
      bottom: clampSafeAreaEdge(firstFinite(safeArea?.bottom) ?? 0, windowHeight),
      left: clampSafeAreaEdge(firstFinite(safeArea?.left) ?? 0, windowWidth),
      right: clampSafeAreaEdge(firstFinite(safeArea?.right) ?? 0, windowWidth),
    },
  };
}

/** 控制器存储端口：getStorageSync/setStorageSync 鸭子面与 GameController 兼容。 */
export interface WeChatHostStoragePort {
  getStorageSync(key: string): string | null;
  setStorageSync(key: string, value: unknown): void;
}

export interface WeChatHostStorage extends WeChatHostStoragePort {
  /** 安全读：失败返回 null 并留诊断，不抛错（用于可降级读取）。 */
  tryReadText(key: string): string | null;
  /** 安全写：失败返回 false 并留诊断，不抛错。 */
  tryWriteText(key: string, value: string): boolean;
}

type ShowListener = () => void;
type HideListener = () => void;
type ResizeListener = (event: WeChatHostResizeEvent) => void;
type TouchListener = (event: WeChatHostTouchEvent) => void;

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const DEFAULT_DIAGNOSTICS_LIMIT = 32;

export class WeChatGameHost {
  readonly canvas: WechatMiniprogram.Canvas;
  readonly clock: WeChatHostClock;
  readonly storage: WeChatHostStorage;
  readonly capabilities: WeChatHostCapabilities;

  private readonly api: WeChatGameHostApi;
  private readonly touchOffsetX: number;
  private readonly touchOffsetY: number;
  private readonly diagnosticsLimit: number;
  private readonly diagnostics: WeChatHostDiagnostic[] = [];
  private readonly showListeners = new Set<ShowListener>();
  private readonly hideListeners = new Set<HideListener>();
  private readonly resizeListeners = new Set<ResizeListener>();
  private readonly touchStartListeners = new Set<TouchListener>();
  private readonly touchMoveListeners = new Set<TouchListener>();
  private readonly touchEndListeners = new Set<TouchListener>();

  private windowInfoValue: WeChatHostWindowInfo;
  private visibleValue = true;
  private destroyedValue = false;

  private readonly wxShowHandler = (): void => {
    if (this.destroyedValue) return;
    this.visibleValue = true;
    for (const listener of this.showListeners) listener();
  };

  private readonly wxHideHandler = (): void => {
    if (this.destroyedValue) return;
    this.visibleValue = false;
    for (const listener of this.hideListeners) listener();
  };

  private readonly wxResizeHandler = (result: unknown): void => {
    if (this.destroyedValue) return;
    const record = result as { size?: { windowWidth?: unknown; windowHeight?: unknown } } | null;
    const size = record?.size ?? (result as { windowWidth?: unknown; windowHeight?: unknown } | null);
    const width = Number(size?.windowWidth);
    const height = Number(size?.windowHeight);
    if (
      !Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0
    ) {
      this.recordDiagnostic('resize-invalid', 'wx.onWindowResize', `非法尺寸 ${JSON.stringify(result)}`);
      return;
    }
    this.windowInfoValue = {
      ...this.windowInfoValue,
      windowWidth: width,
      windowHeight: height,
    };
    const event: WeChatHostResizeEvent = {
      width,
      height,
      dpr: this.windowInfoValue.dpr,
      windowInfo: { ...this.windowInfoValue, safeArea: { ...this.windowInfoValue.safeArea } },
    };
    for (const listener of this.resizeListeners) listener(event);
  };

  private readonly wxTouchStartHandler = (event: WeChatTouchEventLike): void => {
    this.dispatchTouch(this.touchStartListeners, 'start', event);
  };

  private readonly wxTouchMoveHandler = (event: WeChatTouchEventLike): void => {
    this.dispatchTouch(this.touchMoveListeners, 'move', event);
  };

  private readonly wxTouchEndHandler = (event: WeChatTouchEventLike): void => {
    this.dispatchTouch(this.touchEndListeners, 'end', event);
  };

  constructor(options: WeChatGameHostOptions) {
    if (options === null || typeof options !== 'object') {
      throw new TypeError('微信小游戏宿主需要 options 对象');
    }
    const missing = missingRequiredWeChatApis(options.api);
    if (missing.length > 0) {
      throw new TypeError(
        `微信小游戏宿主缺少必需 API：${missing.join('、')}；拒绝在非微信小游戏环境运行`,
      );
    }
    this.api = options.api as WeChatGameHostApi;
    this.clock = createWeChatHostClock(options.now);
    this.touchOffsetX = options.touchOffsetX ?? 0;
    this.touchOffsetY = options.touchOffsetY ?? 0;
    this.diagnosticsLimit =
      typeof options.diagnosticsLimit === 'number' && options.diagnosticsLimit > 0
        ? Math.floor(options.diagnosticsLimit)
        : DEFAULT_DIAGNOSTICS_LIMIT;

    try {
      this.canvas = this.api.createCanvas();
    } catch (error) {
      throw new Error(`微信宿主创建画布失败：${describeError(error)}`);
    }
    if (this.canvas === null || this.canvas === undefined) {
      throw new Error('微信宿主创建画布失败：wx.createCanvas 返回空值');
    }

    if (typeof this.api.getWindowInfo === 'function') {
      try {
        this.windowInfoValue = readWindowInfo(this.api.getWindowInfo() ?? {});
      } catch (error) {
        throw new Error(`微信宿主读取 wx.getWindowInfo 失败：${describeError(error)}`);
      }
    } else {
      try {
        this.windowInfoValue = readWindowInfo(this.api.getSystemInfoSync?.() ?? {});
      } catch (error) {
        throw new Error(`微信宿主读取 wx.getSystemInfoSync 失败：${describeError(error)}`);
      }
    }

    this.capabilities = {
      windowInfoSource:
        typeof this.api.getWindowInfo === 'function' ? 'wx.getWindowInfo' : 'wx.getSystemInfoSync',
      detachLifecycle:
        typeof this.api.offShow === 'function' && typeof this.api.offHide === 'function',
      detachResize: typeof this.api.offWindowResize === 'function',
      detachTouch:
        typeof this.api.offTouchStart === 'function'
        && typeof this.api.offTouchMove === 'function'
        && typeof this.api.offTouchEnd === 'function',
      toast: typeof this.api.showToast === 'function',
    };

    this.storage = this.createStoragePort();
    this.registerWxHandlers();
  }

  /** 注册失败即创建失败：监听面不完整的宿主不允许进入运行。 */
  private registerWxHandlers(): void {
    const registrations: ReadonlyArray<{
      readonly apiName: string;
      readonly register: () => void;
    }> = [
      { apiName: 'wx.onShow', register: () => this.api.onShow(this.wxShowHandler) },
      { apiName: 'wx.onHide', register: () => this.api.onHide(this.wxHideHandler) },
      { apiName: 'wx.onWindowResize', register: () => this.api.onWindowResize(this.wxResizeHandler) },
      { apiName: 'wx.onTouchStart', register: () => this.api.onTouchStart(this.wxTouchStartHandler) },
      { apiName: 'wx.onTouchMove', register: () => this.api.onTouchMove(this.wxTouchMoveHandler) },
      { apiName: 'wx.onTouchEnd', register: () => this.api.onTouchEnd(this.wxTouchEndHandler) },
    ];
    for (const { apiName, register } of registrations) {
      try {
        register();
      } catch (error) {
        throw new Error(`微信宿主注册 ${apiName} 失败：${describeError(error)}`);
      }
    }
  }

  private dispatchTouch(
    listeners: ReadonlySet<TouchListener>,
    kind: 'start' | 'move' | 'end',
    event: WeChatTouchEventLike,
  ): void {
    if (this.destroyedValue) return;
    const source = kind === 'end'
      ? (event.changedTouches ?? event.touches ?? [])
      : (event.touches ?? []);
    const points: WeChatHostTouchPoint[] = [];
    source.forEach((touch, index) => {
      const rawX = firstFinite(touch?.clientX, touch?.pageX);
      const rawY = firstFinite(touch?.clientY, touch?.pageY);
      if (rawX === null || rawY === null) return;
      const x = rawX - this.touchOffsetX;
      const y = rawY - this.touchOffsetY;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      points.push({
        id: typeof touch?.identifier === 'number' && Number.isFinite(touch.identifier)
          ? touch.identifier
          : index,
        x,
        y,
      });
    });
    const timeStamp = firstFinite(event?.timeStamp);
    const payload: WeChatHostTouchEvent = { points, timeStamp };
    for (const listener of listeners) listener(payload);
  }

  get windowInfo(): WeChatHostWindowInfo {
    return this.windowInfoValue;
  }

  get dpr(): number {
    return this.windowInfoValue.dpr;
  }

  onShow(listener: ShowListener): WeChatHostUnsubscribe {
    this.assertAlive();
    this.showListeners.add(listener);
    return () => {
      this.showListeners.delete(listener);
    };
  }

  onHide(listener: HideListener): WeChatHostUnsubscribe {
    this.assertAlive();
    this.hideListeners.add(listener);
    return () => {
      this.hideListeners.delete(listener);
    };
  }

  onResize(listener: ResizeListener): WeChatHostUnsubscribe {
    this.assertAlive();
    this.resizeListeners.add(listener);
    return () => {
      this.resizeListeners.delete(listener);
    };
  }

  onTouchStart(listener: TouchListener): WeChatHostUnsubscribe {
    this.assertAlive();
    this.touchStartListeners.add(listener);
    return () => {
      this.touchStartListeners.delete(listener);
    };
  }

  onTouchMove(listener: TouchListener): WeChatHostUnsubscribe {
    this.assertAlive();
    this.touchMoveListeners.add(listener);
    return () => {
      this.touchMoveListeners.delete(listener);
    };
  }

  onTouchEnd(listener: TouchListener): WeChatHostUnsubscribe {
    this.assertAlive();
    this.touchEndListeners.add(listener);
    return () => {
      this.touchEndListeners.delete(listener);
    };
  }

  /**
   * toast：成功调用 wx.showToast 返回 true；
   * 缺失或抛错返回 false 并留诊断，不伪装成功。
   */
  toast(title: string, duration = 2000): boolean {
    if (typeof this.api.showToast !== 'function') {
      this.recordDiagnostic('api-missing', 'wx.showToast', '宿主环境无 toast 能力');
      return false;
    }
    try {
      this.api.showToast({ title, icon: 'none', duration });
      return true;
    } catch (error) {
      this.recordDiagnostic('api-error', 'wx.showToast', describeError(error));
      return false;
    }
  }

  getDiagnostics(): readonly WeChatHostDiagnostic[] {
    return [...this.diagnostics];
  }

  getState(): WeChatHostState {
    return {
      visible: this.visibleValue,
      destroyed: this.destroyedValue,
      windowWidth: this.windowInfoValue.windowWidth,
      windowHeight: this.windowInfoValue.windowHeight,
      dpr: this.windowInfoValue.dpr,
      activeListeners:
        this.showListeners.size
        + this.hideListeners.size
        + this.resizeListeners.size
        + this.touchStartListeners.size
        + this.touchMoveListeners.size
        + this.touchEndListeners.size,
    };
  }

  /**
   * 注销宿主：清空订阅者并调用 wx.off* 解绑内部处理器。
   * off API 缺失或抛错不静默吞掉：留诊断（事件面已停止派发，但底层监听可能残留）。
   */
  destroy(): void {
    if (this.destroyedValue) return;
    this.destroyedValue = true;
    this.showListeners.clear();
    this.hideListeners.clear();
    this.resizeListeners.clear();
    this.touchStartListeners.clear();
    this.touchMoveListeners.clear();
    this.touchEndListeners.clear();
    const detachments: ReadonlyArray<{
      readonly apiName: string;
      readonly available: boolean;
      readonly detach: () => void;
    }> = [
      {
        apiName: 'wx.offShow',
        available: typeof this.api.offShow === 'function',
        detach: () => this.api.offShow?.(this.wxShowHandler),
      },
      {
        apiName: 'wx.offHide',
        available: typeof this.api.offHide === 'function',
        detach: () => this.api.offHide?.(this.wxHideHandler),
      },
      {
        apiName: 'wx.offWindowResize',
        available: typeof this.api.offWindowResize === 'function',
        detach: () => this.api.offWindowResize?.(this.wxResizeHandler),
      },
      {
        apiName: 'wx.offTouchStart',
        available: typeof this.api.offTouchStart === 'function',
        detach: () => this.api.offTouchStart?.(this.wxTouchStartHandler),
      },
      {
        apiName: 'wx.offTouchMove',
        available: typeof this.api.offTouchMove === 'function',
        detach: () => this.api.offTouchMove?.(this.wxTouchMoveHandler),
      },
      {
        apiName: 'wx.offTouchEnd',
        available: typeof this.api.offTouchEnd === 'function',
        detach: () => this.api.offTouchEnd?.(this.wxTouchEndHandler),
      },
    ];
    for (const { apiName, available, detach } of detachments) {
      if (!available) {
        this.recordDiagnostic('api-missing', apiName, '宿主销毁时无法解绑底层监听');
        continue;
      }
      try {
        detach();
      } catch (error) {
        this.recordDiagnostic('api-error', apiName, describeError(error));
      }
    }
  }

  private assertAlive(): void {
    if (this.destroyedValue) {
      throw new Error('微信小游戏宿主已销毁，拒绝继续订阅');
    }
  }

  private recordDiagnostic(
    kind: WeChatHostDiagnosticKind,
    api: string,
    detail: string,
  ): void {
    this.diagnostics.push({ kind, api, detail, at: this.clock.now() });
    if (this.diagnostics.length > this.diagnosticsLimit) {
      this.diagnostics.splice(0, this.diagnostics.length - this.diagnosticsLimit);
    }
  }

  private createStoragePort(): WeChatHostStorage {
    const read = (key: string): string | null => {
      try {
        const value = this.api.getStorageSync(key);
        // wx.getStorageSync 对缺键约定返回空串；端口把空串归一为 null。
        return typeof value === 'string' && value !== '' ? value : null;
      } catch (error) {
        this.recordDiagnostic('storage-read', 'wx.getStorageSync', describeError(error));
        throw error;
      }
    };
    const write = (key: string, value: unknown): void => {
      try {
        this.api.setStorageSync(key, value);
      } catch (error) {
        this.recordDiagnostic('storage-write', 'wx.setStorageSync', describeError(error));
        throw error;
      }
    };
    return {
      getStorageSync: read,
      setStorageSync: write,
      tryReadText: (key: string): string | null => {
        try {
          return read(key);
        } catch {
          return null;
        }
      },
      tryWriteText: (key: string, value: string): boolean => {
        try {
          write(key, value);
          return true;
        } catch {
          return false;
        }
      },
    };
  }
}

export function createWeChatGameHost(options: WeChatGameHostOptions): WeChatGameHost {
  return new WeChatGameHost(options);
}


// 生产运行时总装：唯一 CanvasSession、PetRig 原生分包与既有 WechatAudio。
// 本层不拥有 GameState、不复制会话/玩法算法，也不定义或转写任何音频 cue。

import type { SceneTouchPoint } from '../components/canvas-stage/scene-frame';
import type { SemanticAudioCue } from '../utils/audio';
import {
  PET_RIG_SUBPACKAGE_ROOT,
  type PetRigOnDemandLoad,
} from '../utils/pet-rig-assets';
import type { PetId } from '../utils/pets';
import { WechatAudio, type WechatAudioOptions } from '../utils/wechat-audio';
import {
  CanvasSession,
  type CanvasSessionFrameInput,
  type CanvasSessionIntent,
  type CanvasSessionOptions,
} from './canvas-session';

interface LoadSubpackageOptions {
  readonly root: string;
  /** 当前微信小游戏基础库要求 name 与 root 同时提供，缺失会返回 parameter error。 */
  readonly name: string;
  readonly success: () => void;
  readonly fail: (error: unknown) => void;
}

/** 只声明运行时实际消费的同名 wx API；注入仅用于宿主核对与可控测试。 */
export interface ProductionAtlasHost {
  loadSubpackage?(options: LoadSubpackageOptions): void;
  getSystemInfoSync?(): { readonly platform?: string };
}

function currentWx(): unknown {
  return typeof wx === 'undefined' ? undefined : wx;
}

function errorDetail(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'errMsg' in error) {
    return String((error as { errMsg?: unknown }).errMsg);
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * atlas 必须先由真实 canvas-runtime 分包就绪，再交给 StageHost 按帧预载图片。
 * devtools 同样必须返回真实 loadSubpackage 成功；API 缺失或加载失败均显式拒绝，
 * 绝不把平台猜测或本地图片可读当成分包成功。
 */
export async function prepareProductionAtlas(
  load: PetRigOnDemandLoad,
  api: unknown = currentWx(),
): Promise<void> {
  if (load.subpackageRoot !== PET_RIG_SUBPACKAGE_ROOT) {
    throw new Error(`Canvas atlas subpackage root mismatch: ${load.subpackageRoot}`);
  }
  const host = api as ProductionAtlasHost | null | undefined;
  if (typeof host?.loadSubpackage !== 'function') {
    let platform: unknown;
    try {
      platform = host?.getSystemInfoSync?.().platform;
    } catch {
      platform = undefined;
    }
    const suffix = typeof platform === 'string' && platform !== '' ? ` on ${platform}` : '';
    throw new Error(`wx.loadSubpackage unavailable${suffix}`);
  }
  await new Promise<void>((resolve, reject) => {
    try {
      host.loadSubpackage?.({
        root: PET_RIG_SUBPACKAGE_ROOT,
        name: PET_RIG_SUBPACKAGE_ROOT,
        success: resolve,
        fail: (error) => reject(new Error(`Canvas atlas subpackage failed: ${errorDetail(error)}`)),
      });
    } catch (error) {
      reject(new Error(`Canvas atlas subpackage failed: ${errorDetail(error)}`));
    }
  });
}

/** 生成可直接注入 CanvasSession 的按需准备钩子；不在模块加载时触碰 wx。 */
export function createProductionAtlasPreparer(
  api?: unknown,
): (load: PetRigOnDemandLoad) => Promise<void> {
  return (load) => prepareProductionAtlas(load, api === undefined ? currentWx() : api);
}

export interface ProductionRuntimeOptions {
  /** 会话算法仍只有 game/canvas-session.ts；这里只注入展示回调。 */
  readonly canvasSession?: CanvasSessionOptions;
  readonly audio?: WechatAudio;
  readonly audioOptions?: WechatAudioOptions;
  /** atlas 的 wx 兼容宿主；音频始终复用 utils/wechat-audio.ts 的全局 wx 契约。 */
  readonly api?: unknown;
  readonly now?: () => number;
}

export interface ProductionRuntimeState {
  readonly hidden: boolean;
  readonly destroyed: boolean;
}

/** 生产展示/音频生命周期门面；所有玩法意图仍交给原 CanvasSession/Page。 */
export class ProductionRuntime {
  readonly session: CanvasSession;
  readonly audio: WechatAudio;
  private hidden = false;
  private destroyed = false;
  private unlocked = false;

  constructor(options: ProductionRuntimeOptions = {}) {
    const sessionOptions = options.canvasSession ?? {};
    this.session = new CanvasSession({
      ...sessionOptions,
      now: options.now ?? sessionOptions.now,
      prepareAtlas: sessionOptions.prepareAtlas
        ?? createProductionAtlasPreparer(options.api),
    });
    this.audio = options.audio ?? new WechatAudio({
      ...options.audioOptions,
      now: options.now ?? options.audioOptions?.now,
    });
  }

  attach(canvas: WechatMiniprogram.Canvas): Promise<void> {
    return this.session.attach(canvas);
  }

  start(input?: CanvasSessionFrameInput): Promise<void> {
    return this.session.start(input);
  }

  setFrame(input: CanvasSessionFrameInput): Promise<void> {
    return this.session.setFrame(input);
  }

  /** 真实触摸先同步解锁音频；音频拒绝解锁不得阻断卡片/足迹意图。 */
  handleTouch(touch: SceneTouchPoint): CanvasSessionIntent | null {
    if (this.destroyed || this.hidden) return null;
    this.unlockFromUserGesture();
    return this.session.handleTouch(touch);
  }

  unlockFromUserGesture(): boolean {
    if (this.destroyed || this.hidden) return false;
    const unlocked = this.audio.unlockFromUserGesture();
    if (unlocked) this.unlocked = true;
    return unlocked;
  }

  playCue(cue: SemanticAudioCue, petId?: PetId): boolean {
    if (this.destroyed || this.hidden) return false;
    return this.audio.playCue(cue, petId);
  }

  onHide(): void {
    if (this.destroyed || this.hidden) return;
    this.hidden = true;
    this.session.onHide();
    if (this.unlocked) this.audio.pause();
  }

  async onShow(): Promise<void> {
    if (this.destroyed) return;
    this.hidden = false;
    this.audio.startMusic();
    if (this.unlocked) this.audio.resume();
    await this.session.onShow();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.hidden = true;
    this.session.destroy();
    this.audio.destroy();
  }

  getState(): ProductionRuntimeState {
    return { hidden: this.hidden, destroyed: this.destroyed };
  }
}

export function createProductionRuntime(
  options: ProductionRuntimeOptions = {},
): ProductionRuntime {
  return new ProductionRuntime(options);
}

import {
  BACKGROUND_MUSIC_ASSET_ID,
  getAudioAsset,
  type AudioAssetId,
} from '../assets/audio/manifest';
import {
  AUDIO_SETTINGS_STORAGE_KEY,
  parseAudioSettings,
  resolveAudioCue,
  serializeAudioSettings,
  type AudioSettings,
  type SemanticAudioCue,
} from './audio';
import type { PetId } from './pets';

/** 本文件是生产代码唯一允许触碰 wx InnerAudioContext 的位置。 */
interface InnerAudioContextLike {
  autoplay: boolean;
  obeyMuteSwitch: boolean;
  loop: boolean;
  src: string;
  volume: number;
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

interface WxAudioHost {
  createInnerAudioContext(): InnerAudioContextLike;
  getStorageSync(key: string): unknown;
  setStorageSync(key: string, value: string): void;
  setInnerAudioOption?(options: { obeyMuteSwitch: boolean; mixWithOther: boolean }): unknown;
}

interface SlotHandlers {
  readonly ended: () => void;
  readonly stopped: () => void;
  readonly error: () => void;
}

interface SfxSlot {
  readonly context: InnerAudioContextLike;
  active: boolean;
  assetId: AudioAssetId | null;
  startedAt: number;
  generation: number;
  handlers: SlotHandlers | null;
}

export interface WechatAudioOptions {
  /** 同时发声的 SFX 上限；实例池总大小也不超过它。 */
  readonly maxConcurrentSfx?: number;
  /** 同一素材结束后仍抑制重复触发的时间窗（毫秒）。 */
  readonly sameCueDedupMs?: number;
  readonly now?: () => number;
}

function positiveInteger(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(8, Math.max(1, Math.floor(value)))
    : fallback;
}

function nonNegative(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(1000, Math.max(0, value))
    : fallback;
}

function ignoreWxError(operation: () => void): void {
  try {
    operation();
  } catch {
    // 音频是增强体验；宿主拒绝操作不能中断翻牌与结算。
  }
}

export class WechatAudio {
  private readonly host: WxAudioHost;
  private readonly slots: SfxSlot[] = [];
  private readonly lastCueStartedAt = new Map<AudioAssetId, number>();
  private readonly maxConcurrentSfx: number;
  private readonly sameCueDedupMs: number;
  private readonly now: () => number;
  private settings: AudioSettings;
  private bgm: InnerAudioContextLike | null = null;
  private bgmActive = false;
  private musicWanted = true;
  private unlocked = false;
  private paused = false;
  private destroyed = false;

  constructor(options: WechatAudioOptions = {}) {
    this.host = wx as unknown as WxAudioHost;
    this.maxConcurrentSfx = positiveInteger(options.maxConcurrentSfx, 3);
    this.sameCueDedupMs = nonNegative(options.sameCueDedupMs, 90);
    this.now = options.now ?? Date.now;
    this.settings = this.readSettings();
    this.configureMuteSwitch();
  }

  private readSettings(): AudioSettings {
    try {
      return parseAudioSettings(this.host.getStorageSync(AUDIO_SETTINGS_STORAGE_KEY));
    } catch {
      return parseAudioSettings(null);
    }
  }

  private configureMuteSwitch(): void {
    ignoreWxError(() => {
      this.host.setInnerAudioOption?.({ obeyMuteSwitch: true, mixWithOther: true });
    });
  }

  getSettings(): AudioSettings {
    return {
      version: this.settings.version,
      music: { ...this.settings.music },
      sfx: { ...this.settings.sfx },
    };
  }

  private commitSettings(value: unknown): void {
    this.settings = parseAudioSettings(value);
    ignoreWxError(() => {
      this.host.setStorageSync(
        AUDIO_SETTINGS_STORAGE_KEY,
        serializeAudioSettings(this.settings),
      );
    });
    if (this.destroyed) return;
    if (this.bgm !== null) this.bgm.volume = this.settings.music.volume;
    for (const slot of this.slots) slot.context.volume = this.settings.sfx.volume;
    if (!this.settings.sfx.enabled || this.settings.sfx.volume === 0) {
      this.stopSfx();
      this.lastCueStartedAt.clear();
    }
    if (!this.settings.music.enabled || this.settings.music.volume === 0) {
      this.pauseBgm();
    } else {
      this.playBgmIfAllowed();
    }
  }

  setMusicEnabled(enabled: boolean): void {
    this.commitSettings({ ...this.settings, music: { ...this.settings.music, enabled } });
  }

  setMusicVolume(volume: number): void {
    this.commitSettings({ ...this.settings, music: { ...this.settings.music, volume } });
  }

  setSfxEnabled(enabled: boolean): void {
    this.commitSettings({ ...this.settings, sfx: { ...this.settings.sfx, enabled } });
  }

  setSfxVolume(volume: number): void {
    this.commitSettings({ ...this.settings, sfx: { ...this.settings.sfx, volume } });
  }

  /** 必须由首次真实用户手势同步调用；手势前不创建实例、不补播旧 SFX。 */
  unlockFromUserGesture(): boolean {
    if (this.destroyed) return false;
    if (!this.unlocked) {
      this.unlocked = true;
      this.configureMuteSwitch();
    }
    this.playBgmIfAllowed();
    return true;
  }

  startMusic(): boolean {
    if (this.destroyed) return false;
    this.musicWanted = true;
    return this.playBgmIfAllowed();
  }

  stopMusic(): void {
    this.musicWanted = false;
    this.bgmActive = false;
    if (this.bgm !== null) ignoreWxError(() => this.bgm?.stop());
  }

  private ensureBgm(): InnerAudioContextLike | null {
    if (this.bgm !== null) return this.bgm;
    const asset = getAudioAsset(BACKGROUND_MUSIC_ASSET_ID);
    if (asset === null) return null;
    try {
      const context = this.host.createInnerAudioContext();
      context.autoplay = false;
      context.obeyMuteSwitch = true;
      context.loop = true;
      context.src = asset.src;
      context.volume = this.settings.music.volume;
      this.bgm = context;
      return context;
    } catch {
      return null;
    }
  }

  private playBgmIfAllowed(): boolean {
    if (
      this.destroyed ||
      !this.unlocked ||
      this.paused ||
      !this.musicWanted ||
      !this.settings.music.enabled ||
      this.settings.music.volume === 0
    ) {
      return false;
    }
    if (this.bgmActive) return true;
    const context = this.ensureBgm();
    if (context === null) return false;
    context.volume = this.settings.music.volume;
    try {
      context.play();
      this.bgmActive = true;
      return true;
    } catch {
      this.bgmActive = false;
      return false;
    }
  }

  private pauseBgm(): void {
    if (!this.bgmActive) return;
    this.bgmActive = false;
    if (this.bgm !== null) ignoreWxError(() => this.bgm?.pause());
  }

  playCue(cue: SemanticAudioCue, petId?: PetId): boolean {
    if (
      this.destroyed ||
      !this.unlocked ||
      this.paused ||
      !this.settings.sfx.enabled ||
      this.settings.sfx.volume === 0
    ) {
      return false;
    }
    const asset = resolveAudioCue(cue, petId);
    if (asset === null || asset.group === 'bgm' || asset.loop) return false;
    if (this.slots.some((slot) => slot.active && slot.assetId === asset.id)) return false;
    const startedAt = this.now();
    const previous = this.lastCueStartedAt.get(asset.id);
    if (
      previous !== undefined &&
      startedAt >= previous &&
      startedAt - previous < this.sameCueDedupMs
    ) {
      return false;
    }
    const slot = this.acquireSlot(startedAt);
    if (slot === null) return false;
    slot.active = true;
    slot.assetId = asset.id;
    slot.startedAt = startedAt;
    slot.context.autoplay = false;
    slot.context.obeyMuteSwitch = true;
    slot.context.loop = false;
    slot.context.src = asset.src;
    slot.context.volume = this.settings.sfx.volume;
    this.attachSlotHandlers(slot);
    try {
      slot.context.play();
      this.lastCueStartedAt.set(asset.id, startedAt);
      return true;
    } catch {
      this.releaseSlot(slot);
      return false;
    }
  }

  private acquireSlot(startedAt: number): SfxSlot | null {
    const idle = this.slots.find((slot) => !slot.active);
    if (idle !== undefined) return idle;
    if (this.slots.length < this.maxConcurrentSfx) {
      try {
        const context = this.host.createInnerAudioContext();
        context.autoplay = false;
        context.obeyMuteSwitch = true;
        context.loop = false;
        context.volume = this.settings.sfx.volume;
        const slot: SfxSlot = {
          context,
          active: false,
          assetId: null,
          startedAt,
          generation: 0,
          handlers: null,
        };
        this.slots.push(slot);
        return slot;
      } catch {
        return null;
      }
    }
    const oldest = this.slots.reduce((left, right) =>
      left.startedAt <= right.startedAt ? left : right,
    );
    this.stopSlot(oldest);
    return oldest;
  }

  private attachSlotHandlers(slot: SfxSlot): void {
    this.detachSlotHandlers(slot);
    slot.generation += 1;
    const generation = slot.generation;
    const release = (): void => {
      if (slot.generation === generation) this.releaseSlot(slot);
    };
    slot.handlers = { ended: release, stopped: release, error: release };
    slot.context.onEnded(release);
    slot.context.onStop(release);
    slot.context.onError(release);
  }

  private detachSlotHandlers(slot: SfxSlot): void {
    const handlers = slot.handlers;
    if (handlers === null) return;
    slot.handlers = null;
    slot.generation += 1;
    ignoreWxError(() => slot.context.offEnded(handlers.ended));
    ignoreWxError(() => slot.context.offStop(handlers.stopped));
    ignoreWxError(() => slot.context.offError(handlers.error));
  }

  private releaseSlot(slot: SfxSlot): void {
    this.detachSlotHandlers(slot);
    slot.active = false;
    slot.assetId = null;
  }

  private stopSlot(slot: SfxSlot): void {
    this.detachSlotHandlers(slot);
    slot.active = false;
    slot.assetId = null;
    ignoreWxError(() => slot.context.stop());
  }

  private stopSfx(): void {
    for (const slot of this.slots) {
      if (slot.active || slot.handlers !== null) this.stopSlot(slot);
    }
  }

  /** onHide 可调用：只暂停当前实例，不申请或模拟后台播放。 */
  pause(): void {
    if (this.destroyed || this.paused) return;
    this.paused = true;
    this.pauseBgm();
    for (const slot of this.slots) {
      if (slot.active) ignoreWxError(() => slot.context.pause());
    }
  }

  /** onShow 可调用：恢复暂停前仍有效的实例；不会代替首次手势解锁。 */
  resume(): boolean {
    if (this.destroyed || !this.unlocked || !this.paused) return false;
    this.paused = false;
    this.playBgmIfAllowed();
    if (this.settings.sfx.enabled && this.settings.sfx.volume > 0) {
      for (const slot of this.slots) {
        if (slot.active) ignoreWxError(() => slot.context.play());
      }
    }
    return true;
  }

  /** 停止全部声音并清除待播意图；保留设置、解锁状态和可复用实例。 */
  stop(): void {
    if (this.destroyed) return;
    this.paused = false;
    this.stopMusic();
    this.stopSfx();
    this.lastCueStartedAt.clear();
  }

  /** 幂等释放本适配器创建过的全部实例与监听；销毁后所有播放操作均无效。 */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.musicWanted = false;
    this.bgmActive = false;
    this.paused = true;
    for (const slot of this.slots) {
      this.detachSlotHandlers(slot);
      slot.active = false;
      slot.assetId = null;
      ignoreWxError(() => slot.context.stop());
      ignoreWxError(() => slot.context.destroy());
    }
    this.slots.length = 0;
    if (this.bgm !== null) {
      ignoreWxError(() => this.bgm?.stop());
      ignoreWxError(() => this.bgm?.destroy());
    }
    this.bgm = null;
    this.lastCueStartedAt.clear();
  }
}

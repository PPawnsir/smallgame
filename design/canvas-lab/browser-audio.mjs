// HTMLAudioElement 适配器：生产 13 条资产 + 真实 resolveAudioCue。
// 构造与首次真实手势前均不创建 Audio；手势前 SFX 直接丢弃，绝不排队补播。
export const BROWSER_AUDIO_ASSET_COUNT = 13;

function clampInteger(value, fallback, minimum, maximum) {
  return Number.isFinite(value)
    ? Math.min(maximum, Math.max(minimum, Math.floor(value)))
    : fallback;
}

function readStorage(storage, key) {
  if (storage === null || storage === undefined) return null;
  try {
    if (typeof storage.getItem === 'function') return storage.getItem(key);
    if (typeof storage.getStorageSync === 'function') return storage.getStorageSync(key);
    if (typeof storage.get === 'function') return storage.get(key) ?? null;
    return Object.hasOwn(storage, key) ? storage[key] : null;
  } catch {
    return null;
  }
}

function writeStorage(storage, key, value) {
  if (storage === null || storage === undefined) return false;
  try {
    if (typeof storage.setItem === 'function') storage.setItem(key, value);
    else if (typeof storage.setStorageSync === 'function') storage.setStorageSync(key, value);
    else if (typeof storage.set === 'function') storage.set(key, value);
    else storage[key] = value;
    return true;
  } catch {
    return false;
  }
}

function ignoreAudioError(operation) {
  try {
    return operation();
  } catch {
    return undefined;
  }
}

function eventOn(element, name, listener) {
  if (typeof element.addEventListener === 'function') element.addEventListener(name, listener);
  else element[`on${name}`] = listener;
}

function eventOff(element, name, listener) {
  if (typeof element.removeEventListener === 'function') element.removeEventListener(name, listener);
  else if (element[`on${name}`] === listener) element[`on${name}`] = null;
}

export class BrowserAudio {
  constructor(options = {}) {
    const runtime = options.runtime ?? options.api;
    if (!runtime?.audio || !runtime?.audioManifest) {
      throw new TypeError('BrowserAudio requires the real compiled audio runtime');
    }
    this.audioUtils = runtime.audio;
    this.manifest = runtime.audioManifest;
    const ids = this.manifest.AUDIO_ASSET_IDS;
    if (!Array.isArray(ids) || ids.length !== BROWSER_AUDIO_ASSET_COUNT || new Set(ids).size !== ids.length) {
      throw new Error('BrowserAudio requires exactly 13 unique production audio assets');
    }
    this.sources = options.sources ?? options.audioSources ?? {};
    this.storage = options.storage ?? null;
    this.createAudio = options.createAudio ?? (() => new Audio());
    this.now = options.now ?? (() => Date.now());
    this.maxConcurrentSfx = clampInteger(options.maxConcurrentSfx, 3, 1, 8);
    this.sameCueDedupMs = clampInteger(options.sameCueDedupMs, 90, 0, 1000);
    const stored = options.settings !== undefined
      ? options.settings
      : readStorage(this.storage, this.audioUtils.AUDIO_SETTINGS_STORAGE_KEY);
    this.settings = this.audioUtils.parseAudioSettings(stored);
    this.slots = [];
    this.lastCueStartedAt = new Map();
    this.bgm = null;
    this.bgmActive = false;
    this.bgmGeneration = 0;
    this.musicWanted = true;
    this.unlocked = false;
    this.paused = false;
    this.destroyed = false;
    this.counters = {
      createdInstances: 0, destroyedInstances: 0, playedCues: 0,
      dedupedCues: 0, rejectedCues: 0, stolenSlots: 0, playFailures: 0,
    };
  }

  getSettings() {
    return {
      version: this.settings.version,
      music: { ...this.settings.music },
      sfx: { ...this.settings.sfx },
    };
  }

  sourceFor(asset) {
    if (this.sources instanceof Map) return this.sources.get(asset.id) ?? asset.src;
    return this.sources[asset.id] ?? asset.src;
  }

  createElement(asset, channel) {
    const element = this.createAudio();
    if (!element || typeof element.play !== 'function' || typeof element.pause !== 'function') {
      throw new TypeError('createAudio must return an HTMLAudioElement-like instance');
    }
    element.autoplay = false;
    element.preload = 'auto';
    element.loop = channel === 'music';
    element.volume = this.settings[channel].volume;
    if (asset) element.src = this.sourceFor(asset);
    this.counters.createdInstances += 1;
    return element;
  }

  commitSettings(value) {
    this.settings = this.audioUtils.parseAudioSettings(value);
    writeStorage(
      this.storage,
      this.audioUtils.AUDIO_SETTINGS_STORAGE_KEY,
      this.audioUtils.serializeAudioSettings(this.settings),
    );
    if (this.destroyed) return;
    if (this.bgm) this.bgm.volume = this.settings.music.volume;
    for (const slot of this.slots) slot.element.volume = this.settings.sfx.volume;
    if (!this.settings.sfx.enabled || this.settings.sfx.volume === 0) {
      this.stopSfx();
      this.lastCueStartedAt.clear();
    }
    if (!this.settings.music.enabled || this.settings.music.volume === 0) this.pauseBgm();
    else this.playBgmIfAllowed();
  }

  setMusicEnabled(enabled) {
    this.commitSettings({ ...this.settings, music: { ...this.settings.music, enabled: enabled === true } });
  }

  setMusicVolume(volume) {
    this.commitSettings({ ...this.settings, music: { ...this.settings.music, volume } });
  }

  setSfxEnabled(enabled) {
    this.commitSettings({ ...this.settings, sfx: { ...this.settings.sfx, enabled: enabled === true } });
  }

  setSfxVolume(volume) {
    this.commitSettings({ ...this.settings, sfx: { ...this.settings.sfx, volume } });
  }

  unlockFromUserGesture() {
    if (this.destroyed) return false;
    this.unlocked = true;
    this.playBgmIfAllowed();
    return true;
  }

  startMusic() {
    if (this.destroyed) return false;
    this.musicWanted = true;
    return this.playBgmIfAllowed();
  }

  stopMusic() {
    this.musicWanted = false;
    this.bgmGeneration += 1;
    this.bgmActive = false;
    if (this.bgm) ignoreAudioError(() => this.stopElement(this.bgm));
  }

  ensureBgm() {
    if (this.bgm) return this.bgm;
    const asset = this.manifest.getAudioAsset(this.manifest.BACKGROUND_MUSIC_ASSET_ID);
    if (!asset) return null;
    try {
      this.bgm = this.createElement(asset, 'music');
      return this.bgm;
    } catch {
      this.counters.playFailures += 1;
      return null;
    }
  }

  playPromise(element, rejected) {
    try {
      const result = element.play();
      if (result && typeof result.then === 'function') {
        void Promise.resolve(result).catch(rejected);
      }
      return true;
    } catch {
      rejected();
      return false;
    }
  }

  playBgmIfAllowed() {
    if (
      this.destroyed || !this.unlocked || this.paused || !this.musicWanted ||
      !this.settings.music.enabled || this.settings.music.volume === 0
    ) return false;
    if (this.bgmActive) return true;
    const element = this.ensureBgm();
    if (!element) return false;
    element.volume = this.settings.music.volume;
    const generation = ++this.bgmGeneration;
    const rejected = () => {
      if (generation !== this.bgmGeneration) return;
      this.bgmActive = false;
      this.counters.playFailures += 1;
    };
    this.bgmActive = this.playPromise(element, rejected);
    return this.bgmActive;
  }

  pauseBgm() {
    this.bgmGeneration += 1;
    if (!this.bgmActive) return;
    this.bgmActive = false;
    if (this.bgm) ignoreAudioError(() => this.bgm.pause());
  }

  stopElement(element) {
    element.pause();
    try {
      element.currentTime = 0;
    } catch {
      // 某些浏览器在无可寻址资源时拒绝写 currentTime；pause 仍必须生效。
    }
  }

  playCue(cue, petId) {
    if (
      this.destroyed || !this.unlocked || this.paused ||
      !this.settings.sfx.enabled || this.settings.sfx.volume === 0
    ) {
      this.counters.rejectedCues += 1;
      return false;
    }
    // 唯一的语义映射入口；本类不维护 petId/cue → 文件名的第二份表。
    const asset = this.audioUtils.resolveAudioCue(cue, petId);
    if (!asset || asset.group === 'bgm' || asset.loop || !this.manifest.AUDIO_ASSET_IDS.includes(asset.id)) {
      this.counters.rejectedCues += 1;
      return false;
    }
    if (this.slots.some((slot) => slot.active && slot.assetId === asset.id)) {
      this.counters.dedupedCues += 1;
      return false;
    }
    const startedAt = this.now();
    const previous = this.lastCueStartedAt.get(asset.id);
    if (previous !== undefined && startedAt >= previous && startedAt - previous < this.sameCueDedupMs) {
      this.counters.dedupedCues += 1;
      return false;
    }
    const slot = this.acquireSlot(startedAt);
    if (!slot) {
      this.counters.rejectedCues += 1;
      return false;
    }
    slot.active = true;
    slot.paused = false;
    slot.assetId = asset.id;
    slot.startedAt = startedAt;
    const element = slot.element;
    element.autoplay = false;
    element.loop = false;
    element.volume = this.settings.sfx.volume;
    element.src = this.sourceFor(asset);
    ignoreAudioError(() => { element.currentTime = 0; });
    this.attachSlotHandlers(slot);
    const generation = slot.generation;
    const played = this.playPromise(element, () => {
      if (slot.generation !== generation) return;
      this.counters.playFailures += 1;
      this.releaseSlot(slot);
    });
    if (!played) return false;
    this.lastCueStartedAt.set(asset.id, startedAt);
    this.counters.playedCues += 1;
    return true;
  }

  acquireSlot(startedAt) {
    const idle = this.slots.find((slot) => !slot.active);
    if (idle) return idle;
    if (this.slots.length < this.maxConcurrentSfx) {
      try {
        const element = this.createElement(null, 'sfx');
        const slot = {
          element, active: false, paused: false, assetId: null,
          startedAt, generation: 0, handlers: null,
        };
        this.slots.push(slot);
        return slot;
      } catch {
        this.counters.playFailures += 1;
        return null;
      }
    }
    const oldest = this.slots.reduce((left, right) => left.startedAt <= right.startedAt ? left : right);
    this.counters.stolenSlots += 1;
    this.stopSlot(oldest);
    return oldest;
  }

  attachSlotHandlers(slot) {
    this.detachSlotHandlers(slot);
    slot.generation += 1;
    const generation = slot.generation;
    const release = () => {
      if (slot.generation === generation) this.releaseSlot(slot);
    };
    slot.handlers = { ended: release, error: release };
    eventOn(slot.element, 'ended', release);
    eventOn(slot.element, 'error', release);
  }

  detachSlotHandlers(slot) {
    if (!slot.handlers) return;
    const handlers = slot.handlers;
    slot.handlers = null;
    slot.generation += 1;
    ignoreAudioError(() => eventOff(slot.element, 'ended', handlers.ended));
    ignoreAudioError(() => eventOff(slot.element, 'error', handlers.error));
  }

  releaseSlot(slot) {
    this.detachSlotHandlers(slot);
    slot.active = false;
    slot.paused = false;
    slot.assetId = null;
  }

  stopSlot(slot) {
    this.detachSlotHandlers(slot);
    slot.active = false;
    slot.paused = false;
    slot.assetId = null;
    ignoreAudioError(() => this.stopElement(slot.element));
  }

  stopSfx() {
    for (const slot of this.slots) {
      if (slot.active || slot.handlers) this.stopSlot(slot);
    }
  }

  pause() {
    if (this.destroyed || this.paused) return false;
    this.paused = true;
    this.pauseBgm();
    for (const slot of this.slots) {
      if (!slot.active) continue;
      slot.paused = true;
      ignoreAudioError(() => slot.element.pause());
    }
    return true;
  }

  resume() {
    if (this.destroyed || !this.unlocked || !this.paused) return false;
    this.paused = false;
    this.playBgmIfAllowed();
    if (this.settings.sfx.enabled && this.settings.sfx.volume > 0) {
      for (const slot of this.slots) {
        if (!slot.active) continue;
        slot.paused = false;
        const generation = slot.generation;
        this.playPromise(slot.element, () => {
          if (slot.generation !== generation) return;
          this.counters.playFailures += 1;
          this.releaseSlot(slot);
        });
      }
    }
    return true;
  }

  stop() {
    if (this.destroyed) return;
    this.paused = false;
    this.stopMusic();
    this.stopSfx();
    this.lastCueStartedAt.clear();
  }

  destroyElement(element) {
    ignoreAudioError(() => this.stopElement(element));
    ignoreAudioError(() => {
      if (typeof element.removeAttribute === 'function') element.removeAttribute('src');
    });
    ignoreAudioError(() => {
      if (typeof element.load === 'function') element.load();
    });
    this.counters.destroyedInstances += 1;
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.paused = true;
    this.musicWanted = false;
    this.bgmActive = false;
    this.bgmGeneration += 1;
    for (const slot of this.slots) {
      this.detachSlotHandlers(slot);
      slot.active = false;
      slot.paused = false;
      slot.assetId = null;
      this.destroyElement(slot.element);
    }
    this.slots.length = 0;
    if (this.bgm) this.destroyElement(this.bgm);
    this.bgm = null;
    this.lastCueStartedAt.clear();
  }

  getDiagnostics() {
    const instances = [];
    if (this.bgm) {
      instances.push({
        kind: 'music', assetId: this.manifest.BACKGROUND_MUSIC_ASSET_ID,
        active: this.bgmActive, paused: this.paused || !this.bgmActive,
        loop: true, src: this.bgm.src,
      });
    }
    for (const [index, slot] of this.slots.entries()) {
      instances.push({
        kind: 'sfx', slot: index, assetId: slot.assetId,
        active: slot.active, paused: slot.paused, loop: false, src: slot.element.src,
      });
    }
    return {
      productionAssetCount: this.manifest.AUDIO_ASSET_IDS.length,
      productionAssetIds: [...this.manifest.AUDIO_ASSET_IDS],
      unlocked: this.unlocked,
      paused: this.paused,
      destroyed: this.destroyed,
      musicWanted: this.musicWanted,
      bgmActive: this.bgmActive,
      maxConcurrentSfx: this.maxConcurrentSfx,
      activeSfx: this.slots.filter((slot) => slot.active).length,
      sfxInstances: this.slots.length,
      totalInstances: instances.length,
      ...this.counters,
      settings: this.getSettings(),
      instances,
    };
  }

  getInstanceDiagnostics() {
    return this.getDiagnostics();
  }

}

export default BrowserAudio;

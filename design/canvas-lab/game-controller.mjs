// 完整关卡的纯业务控制器：不依赖视图平台，规则只调用注入的真实编译 runtime。
// 时钟、scheduler、存储、随机数与音频均为端口；所有异步回调绑定 epoch。
export const MISMATCH_DELAY_MS = 700;
export const PREVIEW_TICK_MS = 200;
export const COUNTDOWN_TICK_MS = 200;
export const CHALLENGE_BEST_RECORDS_KEY = 'memory-match:challenge:levelBestRecords:v1';
export const GAME_MODE_REAL = 'real';
export const GAME_MODE_FREE = 'free';
export const DEFAULT_FREE_SCENE = 'floating-island';

export function isGameMode(value) {
  return value === GAME_MODE_REAL || value === GAME_MODE_FREE || value === 'demo' || value === 'lab'
    || value === 'free-demo' || value === 'freeDemo' || value === 'lab-only' || value === 'challenge';
}

export function normalizeGameMode(value) {
  return value === GAME_MODE_FREE || value === 'demo' || value === 'lab' || value === 'free-demo'
    || value === 'freeDemo' || value === 'lab-only' ? GAME_MODE_FREE : GAME_MODE_REAL;
}

/**
 * LAB ONLY fixture：用真实奖励、兑换与携带函数构造三宠已拥有档案。
 * 不读取或写入生产存档，也不触碰 GameState.skillEffect；技能仍须首翻与能量。
 */
export function createFreeDemoPetMeta(runtime, activePetId = 'pu-tong') {
  const { pets } = runtime;
  let meta = pets.createPetMeta();
  for (let level = 1; level <= runtime.challenge.LEVEL_COUNT; level += 1) {
    meta = pets.applyLevelReward(meta, {
      won: true, level, finalScore: 500 + level, previousBest: null,
    }).meta;
  }
  for (const pet of pets.PET_CATALOG) {
    const redemption = pets.redeemPet(meta, pet.id, runtime.challenge.LEVEL_COUNT);
    if (!redemption.ok) throw new Error(`自由演示宠物夹具失败：${pet.id}/${redemption.reason}`);
    meta = redemption.meta;
  }
  const equipped = pets.equipPet(meta, activePetId);
  if (equipped.activePetId === null) return pets.equipPet(meta, pets.PET_CATALOG[0].id);
  return equipped;
}

function readStorage(storage, key) {
  if (!storage) return null;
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
  if (!storage) return false;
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

function defaultScheduler() {
  return {
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
  };
}

function emptyReward(level) {
  return { won: false, level, awardedFragments: 0, firstClear: false, bestScoreRewarded: false };
}

export class GameController {
  constructor(options = {}) {
    const runtime = options.runtime ?? options.api;
    const required = [
      runtime?.game?.createGameForLevel, runtime?.game?.endPreview,
      runtime?.game?.selectCard, runtime?.game?.resolveMismatch,
      runtime?.game?.tickCountdown, runtime?.petSkills?.usePetSkill,
      runtime?.petSkills?.resolvePetSkill, runtime?.challenge?.completeLevel,
      runtime?.challenge?.applyLevelResult, runtime?.pets?.applyLevelReward,
      runtime?.pets?.redeemPet, runtime?.pets?.equipPet,
      runtime?.viewModels?.buildMemoryBoard,
    ];
    if (required.some((fn) => typeof fn !== 'function')) {
      throw new TypeError('GameController requires the real compiled game runtime');
    }
    this.runtime = runtime;
    this.random = options.random ?? Math.random;
    this.realNow = options.now ?? (() => Date.now());
    this.timeScale = Number.isFinite(options.timeScale ?? options.playbackSpeed) && (options.timeScale ?? options.playbackSpeed) > 0
      ? (options.timeScale ?? options.playbackSpeed) : 1;
    this.timeAnchorReal = this.realNow();
    this.timeAnchorVirtual = this.timeAnchorReal;
    this.paused = false;
    // 所有规则截止时刻使用同一条可倍速时钟；默认 ×1 与原行为完全一致。
    this.now = () => this.paused
      ? this.timeAnchorVirtual
      : this.timeAnchorVirtual + (this.realNow() - this.timeAnchorReal) * this.timeScale;
    this.scheduler = options.scheduler ?? defaultScheduler();
    this.storage = options.storage ?? null;
    this.audio = options.audio ?? null;
    this.listeners = new Set();
    if (typeof options.onChange === 'function') this.listeners.add(options.onChange);

    const { challenge, pets, game } = runtime;
    const realProgress = challenge.parseChallengeProgress(readStorage(this.storage, challenge.CHALLENGE_PROGRESS_KEY));
    const realLevelBestScores = challenge.parseLevelBestScores(readStorage(this.storage, challenge.CHALLENGE_LEVEL_BEST_SCORES_KEY));
    const realPetMeta = pets.parsePetMeta(readStorage(this.storage, pets.PET_META_STORAGE_KEY));
    const realBestRecords = this.parseBestRecords(readStorage(this.storage, CHALLENGE_BEST_RECORDS_KEY));
    const realLevel = challenge.isLevelId(options.initialLevel) && challenge.isLevelUnlocked(realProgress, options.initialLevel)
      ? options.initialLevel : 1;
    this.mode = normalizeGameMode(options.mode ?? (options.freeDemo === true || options.labOnly === true ? 'free' : 'real'));
    this.scene = typeof (options.scene ?? options.sceneId) === 'string' && (options.scene ?? options.sceneId) !== ''
      ? (options.scene ?? options.sceneId) : DEFAULT_FREE_SCENE;
    // 环境动效是独立的展示输入，绝不改变规则时钟；reducedMotion 在 SceneFrame 再硬短路。
    this.ambientMotion = options.ambientMotion === true;
    this.realState = {
      progress: realProgress, levelBestScores: realLevelBestScores,
      petMeta: realPetMeta, bestRecords: realBestRecords, level: realLevel,
    };
    this.freeState = null;
    this.progress = realProgress;
    this.levelBestScores = realLevelBestScores;
    this.petMeta = realPetMeta;
    this.bestRecords = realBestRecords;
    this.level = realLevel;
    if (this.mode === GAME_MODE_FREE) {
      this.freeState = this.createFreeState(options.initialLevel, options.initialPet ?? options.initialPetId);
      this.applyModeState(this.freeState);
    }
    this.game = null;
    this.epoch = 0;
    this.skillPhase = 'idle';
    this.skillPetId = null;
    this.previewRemainingSeconds = 0;
    this.previewEndsAt = 0;
    this.clockDeadlineAt = 0;
    this.mismatchEndsAt = 0;
    this.skillActiveAt = 0;
    this.skillResolveAt = 0;
    this.elapsedSeconds = 0;
    this.roundReward = emptyReward(this.level);
    this.finalScore = 0;
    this.settled = false;
    this.showResult = false;
    this.showLevelSelect = false;
    this.showPetCollection = false;
    this.petCollectionMode = 'atlas';
    this.showAudioSettings = false;
    this.reducedMotion = options.reducedMotion === true;
    this.hidden = false;
    this.destroyed = false;
    this.storageFailed = false;
    this.timers = new Map();
    if (options.autoStart === false) {
      this.game = game.createGameForLevel(this.config(), this.random);
      this.previewRemainingSeconds = this.config().previewSeconds;
    } else {
      this.startLevel(this.level);
    }
  }

  createFreeState(level, activePetId = 'pu-tong') {
    const { challenge } = this.runtime;
    const selected = challenge.isLevelId(level) ? level : 1;
    return {
      progress: challenge.parseChallengeProgress({ unlockedLevel: challenge.LEVEL_COUNT }),
      levelBestScores: {},
      petMeta: createFreeDemoPetMeta(this.runtime, activePetId),
      bestRecords: {},
      level: selected,
    };
  }

  applyModeState(snapshot) {
    this.progress = snapshot.progress;
    this.levelBestScores = snapshot.levelBestScores;
    this.petMeta = snapshot.petMeta;
    this.bestRecords = snapshot.bestRecords;
    this.level = snapshot.level;
  }

  captureModeState() {
    return {
      progress: this.progress, levelBestScores: this.levelBestScores,
      petMeta: this.petMeta, bestRecords: this.bestRecords, level: this.level,
    };
  }

  setMode(mode) {
    if (!isGameMode(mode)) return false;
    const next = normalizeGameMode(mode);
    if (this.destroyed || next === this.mode) return false;
    // 先由真实 resolver 收尾旧技能，再换局；不允许把旧 effect 带到另一模式。
    this.game = this.runtime.petSkills.resolvePetSkill(this.game);
    if (next === GAME_MODE_FREE) {
      this.realState = this.captureModeState();
      if (this.freeState === null) this.freeState = this.createFreeState(this.level);
      this.mode = GAME_MODE_FREE;
      this.applyModeState(this.freeState);
    } else {
      this.freeState = this.captureModeState();
      this.mode = GAME_MODE_REAL;
      this.applyModeState(this.realState);
    }
    this.paused = false;
    this.timeAnchorReal = this.realNow();
    this.timeAnchorVirtual = this.timeAnchorReal;
    return this.startLevel(this.level);
  }

  switchMode(mode) {
    return this.setMode(mode);
  }

  /** 自由演示专用：真实 equipPet + 新局，旧 phase/timer/audio/RAF 全部失效。 */
  switchPet(petId) {
    if (this.destroyed || this.mode !== GAME_MODE_FREE || !this.runtime.pets.isPetId(petId)) return false;
    if (this.petMeta.activePetId === petId && this.game.status === 'preview') return true;
    this.game = this.runtime.petSkills.resolvePetSkill(this.game);
    const next = this.runtime.pets.equipPet(this.petMeta, petId);
    if (next === this.petMeta) return false;
    this.petMeta = next;
    this.paused = false;
    return this.startLevel(this.level);
  }

  selectPet(petId) {
    return this.switchPet(petId);
  }

  setPet(petId) {
    return this.switchPet(petId);
  }

  setScene(scene) {
    if (this.destroyed || typeof scene !== 'string' || scene.trim() === '') return false;
    const next = scene.trim().slice(0, 64);
    if (next === this.scene) return false;
    // 场景只改变展示上下文；旧技能由真实 resolver 收尾，倒计时按原截止时刻续上。
    this.invalidateEpoch({ clearDeadlines: false });
    this.game = this.runtime.petSkills.resolvePetSkill(this.game);
    this.skillActiveAt = 0;
    this.skillResolveAt = 0;
    this.scene = next;
    this.reconcile();
    this.emit();
    return true;
  }

  chooseScene(scene) {
    return this.setScene(scene);
  }

  setAmbientMotion(enabled) {
    const next = enabled === true;
    if (this.destroyed || next === this.ambientMotion) return false;
    this.ambientMotion = next;
    this.emit();
    return true;
  }

  setPaused(paused) {
    const next = paused === true;
    if (this.destroyed || next === this.paused) return false;
    const current = this.now();
    this.timeAnchorVirtual = current;
    this.timeAnchorReal = this.realNow();
    this.paused = next;
    this.epoch += 1; // 使已入队的旧回调失效，但不重置技能相位或截止时刻。
    this.clearTimers(false);
    if (next) this.audio?.pause?.();
    else {
      this.reconcile();
      this.audio?.resume?.();
      this.audio?.startMusic?.();
    }
    this.emit();
    return true;
  }

  togglePause() {
    return this.setPaused(!this.paused);
  }

  pause() {
    return this.setPaused(true);
  }

  play() {
    return this.setPaused(false);
  }

  setTimeScale(value) {
    if (this.destroyed || !Number.isFinite(value) || value <= 0) return false;
    const next = Math.max(0.05, Math.min(16, value));
    if (next === this.timeScale) return false;
    const current = this.now();
    this.timeAnchorVirtual = current;
    this.timeAnchorReal = this.realNow();
    this.timeScale = next;
    this.epoch += 1;
    this.clearTimers(false);
    this.reconcile();
    this.emit();
    return true;
  }

  setSpeed(value) {
    return this.setTimeScale(value);
  }

  setPlaybackSpeed(value) {
    return this.setTimeScale(value);
  }

  setPlayback(paused) {
    return typeof paused === 'object' && paused !== null
      ? this.setPaused(paused.paused === true)
      : this.setPaused(paused);
  }

  togglePlayback() {
    return this.togglePause();
  }

  isFreeDemo() {
    return this.mode === GAME_MODE_FREE;
  }

  getMode() {
    return this.mode;
  }

  config() {
    return this.runtime.challenge.requireLevelConfig(this.level);
  }

  parseBestRecords(value) {
    let unwrapped = value;
    if (typeof unwrapped === 'string') {
      try { unwrapped = JSON.parse(unwrapped); } catch { return {}; }
    }
    if (!unwrapped || typeof unwrapped !== 'object' || Array.isArray(unwrapped)) return {};
    const records = {};
    for (const config of this.runtime.challenge.LEVEL_CONFIGS) {
      const record = this.runtime.game.parseBestScore(unwrapped[String(config.level)]);
      if (record) records[config.level] = record;
    }
    return records;
  }

  getAudioSettings() {
    if (typeof this.audio?.getSettings === 'function') return this.audio.getSettings();
    return this.runtime.audio.parseAudioSettings(readStorage(
      this.storage, this.runtime.audio.AUDIO_SETTINGS_STORAGE_KEY,
    ));
  }

  getState() {
    return {
      epoch: this.epoch, level: this.level, config: this.config(), game: this.game,
      progress: this.progress, levelBestScores: this.levelBestScores,
      bestRecords: this.bestRecords, petMeta: this.petMeta,
      skillPhase: this.skillPhase, previewRemainingSeconds: this.previewRemainingSeconds,
      elapsedSeconds: this.elapsedSeconds, roundReward: this.roundReward,
      finalScore: this.finalScore, settled: this.settled,
      showResult: this.showResult, showLevelSelect: this.showLevelSelect,
      showPetCollection: this.showPetCollection, petCollectionMode: this.petCollectionMode,
      showAudioSettings: this.showAudioSettings, reducedMotion: this.reducedMotion,
      hidden: this.hidden, destroyed: this.destroyed, storageFailed: this.storageFailed,
      mode: this.mode, isFreeDemo: this.mode === GAME_MODE_FREE,
      labOnly: this.mode === GAME_MODE_FREE, scene: this.scene,
      ambientMotion: this.ambientMotion,
      paused: this.paused, timeScale: this.timeScale,
      audioSettings: this.getAudioSettings(),
    };
  }

  subscribe(listener) {
    if (typeof listener !== 'function') throw new TypeError('listener must be a function');
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit() {
    const snapshot = this.getState();
    for (const listener of [...this.listeners]) listener(snapshot, this);
    return snapshot;
  }

  getViewModel(layout) {
    if (!layout || typeof layout !== 'object') throw new TypeError('getViewModel requires a shared GameLayout');
    const vm = this.runtime.viewModels;
    const config = this.config();
    const campInput = this.roundReward;
    const camp = vm.buildPetCollectionCampProperties(
      campInput, this.game.status === 'won' && this.level < this.runtime.challenge.LEVEL_COUNT,
    );
    return {
      hud: vm.buildHudViewModel(this.game, config, layout, this.getAudioSettings(), this.showAudioSettings),
      actions: vm.buildActionsViewModel(this.game, layout, this.petMeta),
      companion: vm.buildCompanionGuide(this.game, layout, this.petMeta, this.skillPhase),
      board: vm.buildMemoryBoard(this.game, layout, this.skillPhase),
      levelSelect: vm.buildLevelSelectViewModel(
        this.progress, this.levelBestScores, this.bestRecords, this.level, layout, this.showLevelSelect,
      ),
      result: vm.buildResultViewModel(this.game, config, layout, this.showResult),
      petCollection: vm.buildPetCollectionViewModel(this.petMeta, this.progress.unlockedLevel),
      petCamp: this.showPetCollection && this.petCollectionMode === 'camp' ? camp : null,
      skill: this.runtime.skillPresentation.getSkillPresentation(
        this.skillPhase === 'idle' ? null : this.skillPetId, this.skillPhase,
      ),
      previewRemainingSeconds: this.previewRemainingSeconds,
      reducedMotion: this.reducedMotion,
    };
  }

  unlockAudio() {
    if (this.hidden || this.destroyed || !this.audio) return false;
    return this.audio.unlockFromUserGesture?.() ?? false;
  }

  playCue(cue, petId, runEpoch = this.epoch) {
    if (runEpoch !== this.epoch || this.hidden || this.destroyed || !this.audio) return false;
    return this.audio.playCue?.(cue, petId) ?? false;
  }

  resetAudioForEpoch() {
    if (!this.audio) return;
    this.audio.stop?.();
    if (this.hidden) this.audio.pause?.();
    else this.audio.startMusic?.();
  }

  setAudioSetting(channel, field, value) {
    this.unlockAudio();
    if (!this.audio || (channel !== 'music' && channel !== 'sfx')) return false;
    const method = field === 'enabled'
      ? (channel === 'music' ? 'setMusicEnabled' : 'setSfxEnabled')
      : field === 'volume'
        ? (channel === 'music' ? 'setMusicVolume' : 'setSfxVolume')
        : null;
    if (!method || typeof this.audio[method] !== 'function') return false;
    this.audio[method](value);
    this.emit();
    this.playCue('ui.tap');
    return true;
  }

  setReducedMotion(reduced) {
    if (this.destroyed || this.reducedMotion === (reduced === true)) return false;
    this.reducedMotion = reduced === true;
    this.emit();
    return true;
  }

  setTimer(name, callback, delay, repeating = false) {
    this.clearTimer(name);
    const runEpoch = this.epoch;
    const wrapped = () => {
      if (runEpoch !== this.epoch || this.destroyed || this.hidden || this.paused) return;
      if (!repeating) this.timers.delete(name);
      callback(runEpoch);
    };
    const realDelay = Math.max(0, delay) / this.timeScale;
    const id = repeating
      ? this.scheduler.setInterval(wrapped, realDelay)
      : this.scheduler.setTimeout(wrapped, realDelay);
    this.timers.set(name, { id, repeating });
    return id;
  }

  clearTimer(name) {
    const timer = this.timers.get(name);
    if (!timer) return;
    this.timers.delete(name);
    if (timer.repeating) this.scheduler.clearInterval(timer.id);
    else this.scheduler.clearTimeout(timer.id);
  }

  clearTimers(resetPhase = true) {
    for (const name of [...this.timers.keys()]) this.clearTimer(name);
    if (resetPhase) {
      this.skillPhase = 'idle';
      this.skillPetId = null;
    }
  }

  invalidateEpoch({ resetAudio = true, clearDeadlines = true, resetPhase = true } = {}) {
    this.epoch += 1;
    this.clearTimers(resetPhase);
    if (clearDeadlines) {
      this.previewEndsAt = 0;
      this.clockDeadlineAt = 0;
      this.mismatchEndsAt = 0;
      this.skillActiveAt = 0;
      this.skillResolveAt = 0;
    }
    if (resetAudio) this.resetAudioForEpoch();
  }

  store(key, value) {
    // 自由演示永远不落生产 key；真实关卡仍沿用原有持久化链。
    if (this.mode === GAME_MODE_FREE || !this.storage) return true;
    const written = writeStorage(this.storage, key, value);
    if (!written) this.storageFailed = true;
    return written;
  }

  startLevel(level) {
    if (this.destroyed || !this.runtime.challenge.isLevelId(level) ||
      !this.runtime.challenge.isLevelUnlocked(this.progress, level)) return false;
    this.invalidateEpoch();
    this.level = level;
    this.game = this.runtime.game.createGameForLevel(this.config(), this.random);
    this.settled = false;
    this.showResult = false;
    this.showLevelSelect = false;
    this.showPetCollection = false;
    this.petCollectionMode = 'atlas';
    this.showAudioSettings = false;
    this.roundReward = emptyReward(level);
    this.finalScore = 0;
    this.elapsedSeconds = 0;
    this.previewRemainingSeconds = this.config().previewSeconds;
    this.emit();
    this.startPreview();
    return true;
  }

  start(level = this.level) {
    this.unlockAudio();
    const started = this.startLevel(level);
    if (started) this.playCue('ui.tap');
    return started;
  }

  retry() {
    return this.start(this.level);
  }

  restart() {
    return this.retry();
  }

  startPreview() {
    if (this.destroyed || this.game.status !== 'preview') return;
    const seconds = this.config().previewSeconds;
    this.previewRemainingSeconds = seconds;
    this.previewEndsAt = this.now() + seconds * 1000;
    if (seconds === 0) {
      this.finishPreview(this.epoch);
      return;
    }
    if (!this.paused) this.setTimer('preview', (runEpoch) => this.tickPreview(runEpoch), PREVIEW_TICK_MS, true);
    this.emit();
  }

  tickPreview(runEpoch = this.epoch) {
    if (runEpoch !== this.epoch || this.destroyed || this.hidden || this.paused || this.game.status !== 'preview') return;
    const remaining = Math.max(0, Math.ceil((this.previewEndsAt - this.now()) / 1000));
    if (remaining === 0) {
      this.finishPreview(runEpoch);
      return;
    }
    if (remaining !== this.previewRemainingSeconds) {
      this.previewRemainingSeconds = remaining;
      this.emit();
    }
  }

  finishPreview(runEpoch = this.epoch) {
    if (runEpoch !== this.epoch || this.destroyed || this.game.status !== 'preview') return false;
    this.clearTimer('preview');
    this.previewEndsAt = 0;
    this.previewRemainingSeconds = 0;
    this.game = this.runtime.game.endPreview(this.game);
    this.startClock();
    this.emit();
    return true;
  }

  startClock() {
    this.clearTimer('countdown');
    this.clockDeadlineAt = this.now() + (this.game.timeLimitSeconds ?? 0) * 1000;
    if (!this.paused) this.setTimer('countdown', (runEpoch) => this.tickClock(runEpoch), COUNTDOWN_TICK_MS, true);
  }

  tickClock(runEpoch = this.epoch) {
    if (runEpoch !== this.epoch || this.destroyed || this.hidden || this.paused || this.game.status !== 'playing') return;
    const remaining = Math.max(0, Math.ceil((this.clockDeadlineAt - this.now()) / 1000));
    const previous = this.game.remainingSeconds ?? remaining;
    this.game = this.runtime.game.tickCountdown(this.game, Math.max(0, previous - remaining));
    if (this.game.status === 'lost') {
      this.finishLoss();
      return;
    }
    if (previous !== remaining) this.emit();
  }

  stopClock() {
    this.clearTimer('countdown');
    this.clockDeadlineAt = 0;
    this.elapsedSeconds = this.runtime.viewModels.elapsedSecondsOfGame(this.game, this.config());
  }

  finishWin() {
    if (this.destroyed || this.game.status !== 'won' || this.settled) return false;
    this.invalidateEpoch();
    this.stopClock();
    this.game = this.runtime.petSkills.resolvePetSkill(this.game);
    const { challenge, pets, game } = this.runtime;
    const finalScore = game.calculateFinalScore(this.game) ?? this.game.score;
    const previousBest = challenge.getLevelBestScore(this.levelBestScores, this.level);
    const reward = pets.applyLevelReward(this.petMeta, {
      won: true, level: this.level, finalScore, previousBest,
    });
    this.roundReward = {
      won: true, level: this.level, awardedFragments: reward.awardedFragments,
      firstClear: reward.firstClear, bestScoreRewarded: reward.bestScoreRewarded,
    };
    if (reward.meta !== this.petMeta) {
      this.petMeta = reward.meta;
      this.store(pets.PET_META_STORAGE_KEY, pets.serializePetMeta(this.petMeta));
    }
    const candidate = { moves: this.game.moves, seconds: this.elapsedSeconds };
    if (game.isBetterScore(candidate, this.bestRecords[this.level] ?? null)) {
      this.bestRecords = { ...this.bestRecords, [this.level]: candidate };
      this.store(CHALLENGE_BEST_RECORDS_KEY, this.bestRecords);
    }
    const nextBestScores = challenge.applyLevelResult(this.levelBestScores, this.level, finalScore, true);
    if (nextBestScores !== this.levelBestScores) {
      this.levelBestScores = nextBestScores;
      this.store(challenge.CHALLENGE_LEVEL_BEST_SCORES_KEY, challenge.serializeLevelBestScores(nextBestScores));
    }
    const nextProgress = challenge.completeLevel(this.progress, this.level);
    if (nextProgress !== this.progress) {
      this.progress = nextProgress;
      this.store(challenge.CHALLENGE_PROGRESS_KEY, challenge.serializeChallengeProgress(nextProgress));
    }
    this.finalScore = finalScore;
    this.settled = true;
    this.showResult = true;
    this.showPetCollection = false;
    this.petCollectionMode = 'atlas';
    this.emit();
    this.playCue('card.flip');
    this.playCue('card.match');
    this.playCue('level.win');
    return true;
  }

  finishLoss() {
    if (this.destroyed || this.game.status !== 'lost' || this.settled) return false;
    this.invalidateEpoch();
    this.stopClock();
    this.game = this.runtime.petSkills.resolvePetSkill(this.game);
    this.finalScore = this.game.score;
    this.settled = true;
    this.showResult = true;
    this.showPetCollection = false;
    this.petCollectionMode = 'atlas';
    this.emit();
    return true;
  }

  closeResult() {
    if (this.destroyed || !this.showResult) return false;
    this.showResult = false;
    this.emit();
    return true;
  }

  tapCard(id) {
    this.unlockAudio();
    if (this.destroyed || this.hidden || this.paused || this.game.status !== 'playing' ||
      this.game.selectedIds.length >= 2 || this.game.hintIds.length > 0 || this.game.skillEffect !== null) return false;
    this.tickClock(this.epoch);
    if (this.game.status !== 'playing') return false;
    const previousMatched = this.game.cards.filter((card) => card.isMatched).length;
    const previousMoves = this.game.moves;
    const next = this.runtime.game.selectCard(this.game, id);
    if (next === this.game) return false;
    this.game = next;
    const matched = this.game.cards.filter((card) => card.isMatched).length > previousMatched;
    const mismatched = !matched && this.game.moves > previousMoves;
    if (this.game.status === 'won') {
      this.emit();
      return this.finishWin();
    }
    if (this.game.status === 'lost') {
      this.emit();
      this.finishLoss();
      this.playCue('card.flip');
      if (matched) this.playCue('card.match');
      else if (mismatched) this.playCue('card.mismatch');
      return true;
    }
    this.playCue('card.flip');
    if (matched) this.playCue('card.match');
    else if (mismatched) this.playCue('card.mismatch');
    this.emit();
    if (this.game.selectedIds.length === 2) {
      this.mismatchEndsAt = this.now() + MISMATCH_DELAY_MS;
      this.setTimer('mismatch', (runEpoch) => this.resolveMismatch(runEpoch), MISMATCH_DELAY_MS);
    }
    return true;
  }

  selectCard(id) {
    return this.tapCard(id);
  }

  onCardTap(event) {
    return this.tapCard(event?.detail?.id);
  }

  resolveMismatch(runEpoch = this.epoch) {
    if (runEpoch !== this.epoch || this.destroyed || this.hidden || this.paused) return false;
    this.clearTimer('mismatch');
    this.mismatchEndsAt = 0;
    const next = this.runtime.game.resolveMismatch(this.game);
    if (next === this.game) return false;
    this.game = next;
    this.emit();
    return true;
  }

  useSkill() {
    this.unlockAudio();
    if (this.destroyed || this.hidden || this.paused || this.game.status !== 'playing') return false;
    this.tickClock(this.epoch);
    if (this.game.status !== 'playing') return false;
    const petId = this.petMeta.activePetId;
    if (petId === null) return false;
    const next = this.runtime.petSkills.usePetSkill(this.petMeta, this.game);
    if (next === this.game) return false;
    this.game = next;
    this.skillPetId = petId;
    this.skillPhase = 'casting';
    const presentation = this.runtime.skillPresentation.getSkillPresentation(petId, 'casting');
    const startedAt = this.now();
    this.skillActiveAt = startedAt + presentation.castingDurationMs;
    this.skillResolveAt = startedAt + presentation.resolveAfterMs;
    this.setTimer('casting', (runEpoch) => this.activateSkill(runEpoch), presentation.castingDurationMs);
    this.setTimer('skillResolve', (runEpoch) => this.resolveSkill(runEpoch), presentation.resolveAfterMs);
    this.playCue('pet.cast', petId);
    this.emit();
    return true;
  }

  usePetSkill() {
    return this.useSkill();
  }

  onHintTap() {
    return this.useSkill();
  }

  activateSkill(runEpoch = this.epoch, audible = true) {
    if (runEpoch !== this.epoch || this.destroyed || this.hidden || this.paused || this.skillPhase !== 'casting' ||
      this.game.skillEffect === null) return false;
    this.clearTimer('casting');
    this.skillPhase = 'active';
    this.skillActiveAt = 0;
    if (audible) this.playCue('pet.active', this.skillPetId, runEpoch);
    this.emit();
    return true;
  }

  resolveSkill(runEpoch = this.epoch) {
    if (runEpoch !== this.epoch || this.destroyed || this.hidden || this.paused ||
      (this.skillPhase !== 'casting' && this.skillPhase !== 'active')) return false;
    this.clearTimer('casting');
    this.clearTimer('skillResolve');
    this.skillPhase = 'resolve';
    // resolve 是用户可感知相位：真实 effect 已清理，先发通知，再回落 idle。
    this.game = this.runtime.petSkills.resolvePetSkill(this.game);
    this.emit();
    this.skillPhase = 'idle';
    this.skillPetId = null;
    this.skillActiveAt = 0;
    this.skillResolveAt = 0;
    this.emit();
    return true;
  }

  openLevelSelect() {
    this.unlockAudio();
    if (this.destroyed || this.hidden) return false;
    this.showLevelSelect = true;
    this.showResult = false;
    this.showPetCollection = false;
    this.showAudioSettings = false;
    this.emit();
    this.playCue('ui.tap');
    return true;
  }

  closeLevelSelect() {
    this.unlockAudio();
    if (this.destroyed) return false;
    this.showLevelSelect = false;
    this.showResult = this.game.status === 'won' || this.game.status === 'lost';
    this.emit();
    this.playCue('ui.tap');
    return true;
  }

  chooseLevel(level) {
    this.unlockAudio();
    if (this.destroyed || !this.runtime.challenge.isLevelId(level) ||
      !this.runtime.challenge.isLevelUnlocked(this.progress, level)) return false;
    const started = this.startLevel(level);
    if (started) this.playCue('ui.tap');
    return started;
  }

  selectLevel(level) {
    return this.chooseLevel(level);
  }

  nextLevel() {
    this.unlockAudio();
    if (this.destroyed || this.game.status !== 'won' || this.level >= this.runtime.challenge.LEVEL_COUNT) return false;
    const next = this.level + 1;
    if (!this.runtime.challenge.isLevelUnlocked(this.progress, next)) return false;
    const started = this.startLevel(next);
    if (started) this.playCue('ui.tap');
    return started;
  }

  campNext() {
    if (!this.showPetCollection || this.petCollectionMode !== 'camp') return false;
    return this.nextLevel();
  }

  openCamp() {
    this.unlockAudio();
    if (this.destroyed || this.game.status !== 'won' || !this.settled || !this.showResult) return false;
    this.showPetCollection = true;
    this.petCollectionMode = 'camp';
    this.showResult = false;
    this.showLevelSelect = false;
    this.showAudioSettings = false;
    this.emit();
    this.playCue('ui.tap');
    return true;
  }

  openPetCollection() {
    this.unlockAudio();
    if (this.destroyed || this.hidden) return false;
    this.showPetCollection = true;
    this.petCollectionMode = 'readonly';
    this.showResult = false;
    this.showLevelSelect = false;
    this.showAudioSettings = false;
    this.emit();
    this.playCue('ui.tap');
    return true;
  }

  closePetCollection() {
    this.unlockAudio();
    if (this.destroyed) return false;
    this.showPetCollection = false;
    this.petCollectionMode = 'atlas';
    this.showResult = this.game.status === 'won' || this.game.status === 'lost';
    this.emit();
    this.playCue('ui.tap');
    return true;
  }

  openAudioSettings() {
    this.unlockAudio();
    if (this.destroyed || this.hidden) return false;
    this.showAudioSettings = true;
    this.emit();
    this.playCue('ui.tap');
    return true;
  }

  closeAudioSettings() {
    this.unlockAudio();
    if (this.destroyed) return false;
    this.showAudioSettings = false;
    this.emit();
    this.playCue('ui.tap');
    return true;
  }

  commitCampPetMeta(nextMeta) {
    this.invalidateEpoch();
    this.game = this.runtime.petSkills.resolvePetSkill(this.game);
    this.petMeta = nextMeta;
    this.store(this.runtime.pets.PET_META_STORAGE_KEY, this.runtime.pets.serializePetMeta(nextMeta));
    this.emit();
  }

  redeemPet(petId) {
    if (this.destroyed || this.game.status !== 'won' || !this.showPetCollection ||
      this.petCollectionMode !== 'camp') return false;
    this.unlockAudio();
    const redemption = this.runtime.pets.redeemPet(this.petMeta, petId, this.progress.unlockedLevel);
    if (!redemption.ok || redemption.meta === this.petMeta) return false;
    this.commitCampPetMeta(redemption.meta);
    this.playCue('pet.redeem');
    return true;
  }

  equipPet(petId) {
    if (this.destroyed || this.game.status !== 'won' || !this.showPetCollection ||
      this.petCollectionMode !== 'camp') return false;
    this.unlockAudio();
    const next = this.runtime.pets.equipPet(this.petMeta, petId);
    if (next === this.petMeta) return false;
    this.commitCampPetMeta(next);
    this.playCue('ui.tap');
    return true;
  }

  hide() {
    if (this.destroyed || this.hidden) return false;
    this.hidden = true;
    // 只冻结调度，不改绝对截止时刻；后台经过的时间在 show 对表补算。
    this.invalidateEpoch({ resetAudio: false, clearDeadlines: false, resetPhase: false });
    this.audio?.pause?.();
    this.emit();
    return true;
  }

  show() {
    if (this.destroyed || !this.hidden) return false;
    this.hidden = false;
    this.invalidateEpoch({ resetAudio: false, clearDeadlines: false, resetPhase: false });
    this.reconcile();
    this.audio?.startMusic?.();
    this.audio?.resume?.();
    this.emit();
    return true;
  }

  onHide() {
    return this.hide();
  }

  onShow() {
    return this.show();
  }

  reconcile() {
    if (this.destroyed || this.hidden || this.paused) return;
    const now = this.now();
    if (this.game.status === 'preview') {
      if (now >= this.previewEndsAt) this.finishPreview(this.epoch);
      else {
        this.previewRemainingSeconds = Math.max(0, Math.ceil((this.previewEndsAt - now) / 1000));
        this.setTimer('preview', (runEpoch) => this.tickPreview(runEpoch), PREVIEW_TICK_MS, true);
      }
    }
    if (this.game.status !== 'playing') return;
    this.tickClock(this.epoch);
    if (this.game.status !== 'playing') return;
    if (!this.timers.has('countdown')) {
      this.setTimer('countdown', (runEpoch) => this.tickClock(runEpoch), COUNTDOWN_TICK_MS, true);
    }
    if (this.game.selectedIds.length === 2 && this.mismatchEndsAt > 0) {
      const delay = this.mismatchEndsAt - now;
      if (delay <= 0) this.resolveMismatch(this.epoch);
      else this.setTimer('mismatch', (runEpoch) => this.resolveMismatch(runEpoch), delay);
    }
    if (this.game.skillEffect !== null && this.skillResolveAt > 0) {
      const resolveDelay = this.skillResolveAt - now;
      if (resolveDelay <= 0) {
        this.resolveSkill(this.epoch);
      } else {
        if (this.skillPhase === 'casting' && now >= this.skillActiveAt) {
          // 后台错过的 active 只补状态，不补播一条过期音效。
          this.activateSkill(this.epoch, false);
        }
        if (this.skillPhase === 'casting') {
          this.setTimer('casting', (runEpoch) => this.activateSkill(runEpoch), this.skillActiveAt - now);
        }
        this.setTimer('skillResolve', (runEpoch) => this.resolveSkill(runEpoch), resolveDelay);
      }
    }
  }

  destroy() {
    if (this.destroyed) return false;
    this.epoch += 1;
    this.clearTimers();
    this.previewEndsAt = 0;
    this.clockDeadlineAt = 0;
    this.mismatchEndsAt = 0;
    this.skillActiveAt = 0;
    this.skillResolveAt = 0;
    this.game = this.runtime.petSkills.resolvePetSkill(this.game);
    this.audio?.destroy?.();
    this.hidden = true;
    this.destroyed = true;
    this.listeners.clear();
    return true;
  }

  getDiagnostics() {
    return {
      epoch: this.epoch,
      hidden: this.hidden,
      destroyed: this.destroyed,
      settled: this.settled,
      reducedMotion: this.reducedMotion,
      timers: [...this.timers.keys()],
      previewEndsAt: this.previewEndsAt,
      clockDeadlineAt: this.clockDeadlineAt,
      mismatchEndsAt: this.mismatchEndsAt,
      skillActiveAt: this.skillActiveAt,
      skillResolveAt: this.skillResolveAt,
      storageFailed: this.storageFailed,
      mode: this.mode,
      scene: this.scene,
      ambientMotion: this.ambientMotion,
      paused: this.paused,
      timeScale: this.timeScale,
      labOnly: this.mode === GAME_MODE_FREE,
    };
  }

}

export default GameController;

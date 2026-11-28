import {
  CHALLENGE_LEVEL_BEST_SCORES_KEY,
  CHALLENGE_PROGRESS_KEY,
  LEVEL_CONFIGS,
  LEVEL_COUNT,
  applyLevelResult,
  completeLevel,
  getLevelBestScore,
  isLevelId,
  isLevelUnlocked,
  legacyBestKeyChain,
  legacyLevelForDifficulty,
  parseChallengeProgress,
  parseLevelBestScores,
  requireLevelConfig,
  serializeChallengeProgress,
  serializeLevelBestScores,
  type ChallengeProgress,
  type LevelBestScores,
  type LevelConfig,
  type LevelId,
} from '../utils/challenge';
import {
  LEGACY_BEST_SCORE_KEY,
  bestScoreKey,
  calculateFinalScore,
  calculateStars,
  isBetterScore,
  parseBestScore,
  type BestScore,
  type DifficultyId,
  type GameState,
} from '../utils/game';
import {
  PET_META_STORAGE_KEY,
  applyLevelReward,
  equipPet,
  parsePetMeta,
  redeemPet,
  serializePetMeta,
  type PetId,
  type PetMeta,
} from '../utils/pets';
import {
  AUDIO_SETTINGS_STORAGE_KEY,
  parseAudioSettings,
  type AudioSettings,
  type SemanticAudioCue,
} from '../utils/audio';
import {
  RoundController,
  type RoundEvent,
  type RoundScheduler,
  type RoundSnapshot,
} from './round-controller';

export const CHALLENGE_BEST_RECORDS_KEY = 'memory-match:challenge:levelBestRecords:v1';
export type LevelBestRecords = Partial<Record<LevelId, BestScore>>;
export type PetCollectionMode = 'atlas' | 'readonly' | 'camp';

export interface StoragePort {
  getItem?(key: string): unknown;
  setItem?(key: string, value: unknown): unknown;
  getStorageSync?(key: string): unknown;
  setStorageSync?(key: string, value: unknown): unknown;
  get?(key: string): unknown;
  set?(key: string, value: unknown): unknown;
}

export interface GameAudioPort {
  unlockFromUserGesture?(): boolean;
  playCue?(cue: SemanticAudioCue, petId?: PetId): boolean;
  startMusic?(): boolean;
  stop?(): void;
  pause?(): void;
  resume?(): boolean;
  destroy?(): void;
  getSettings?(): AudioSettings;
  setMusicEnabled?(value: boolean): void;
  setSfxEnabled?(value: boolean): void;
  setMusicVolume?(value: number): void;
  setSfxVolume?(value: number): void;
}

export interface GameScheduler extends RoundScheduler { now?(): number }

export interface RoundReward {
  readonly won: boolean;
  readonly level: LevelId;
  readonly awardedFragments: number;
  readonly firstClear: boolean;
  readonly bestScoreRewarded: boolean;
}

export interface GameSnapshot {
  readonly epoch: number;
  readonly level: LevelId;
  readonly config: LevelConfig;
  readonly round: RoundSnapshot;
  readonly game: GameState;
  readonly progress: ChallengeProgress;
  readonly levelBestScores: LevelBestScores;
  readonly bestRecords: LevelBestRecords;
  readonly petMeta: PetMeta;
  readonly finalScore: number;
  readonly completionBonus: number;
  readonly elapsedSeconds: number;
  readonly stars: 0 | 1 | 2 | 3;
  readonly settled: boolean;
  readonly roundReward: RoundReward;
  readonly showResult: boolean;
  readonly showWin: boolean;
  readonly showLoss: boolean;
  readonly showLevelSelect: boolean;
  readonly showPetCollection: boolean;
  readonly petCollectionMode: PetCollectionMode;
  readonly showAudioSettings: boolean;
  readonly audioSettings: AudioSettings;
  readonly hidden: boolean;
  readonly destroyed: boolean;
  readonly storageFailed: boolean;
}

export type GameListener = (snapshot: GameSnapshot) => void;

export interface GameControllerOptions {
  readonly initialLevel?: number;
  readonly storage?: StoragePort | null;
  readonly audio?: GameAudioPort | null;
  readonly random?: () => number;
  readonly now?: () => number;
  readonly scheduler?: GameScheduler;
  readonly autoStart?: boolean;
  readonly onChange?: GameListener;
  readonly onStorageError?: (key: string) => void;
}

export type GameIntent =
  | { readonly type: 'start'; readonly level?: number }
  | { readonly type: 'retry' | 'next' | 'camp.next' | 'show' | 'hide' | 'destroy' }
  | { readonly type: 'card.tap'; readonly id: string }
  | { readonly type: 'skill.use' | 'atlas.open' | 'atlas.close' | 'camp.open' }
  | { readonly type: 'levels.open' | 'levels.close' | 'result.close' }
  | { readonly type: 'level.select'; readonly level: number }
  | { readonly type: 'pet.redeem' | 'pet.equip'; readonly petId: string }
  | { readonly type: 'audio.open' | 'audio.close' }
  | {
      readonly type: 'audio.setting';
      readonly channel: 'music' | 'sfx';
      readonly field: 'enabled' | 'volume';
      readonly value: boolean | number;
    };

const LEGACY_DIFFICULTIES: readonly DifficultyId[] = ['easy', 'standard', 'hard'];

function emptyReward(level: LevelId): RoundReward {
  return {
    won: false,
    level,
    awardedFragments: 0,
    firstClear: false,
    bestScoreRewarded: false,
  };
}

export function parseBestRecords(value: unknown): LevelBestRecords {
  let unwrapped = value;
  if (typeof unwrapped === 'string') {
    try { unwrapped = JSON.parse(unwrapped) as unknown; } catch { return {}; }
  }
  if (typeof unwrapped !== 'object' || unwrapped === null || Array.isArray(unwrapped)) return {};
  const stored = unwrapped as Record<string, unknown>;
  const result: LevelBestRecords = {};
  for (const config of LEVEL_CONFIGS) {
    const score = parseBestScore(stored[String(config.level)]);
    if (score !== null) result[config.level] = score;
  }
  return result;
}

function readStorage(storage: StoragePort | null, key: string): { value: unknown; failed: boolean } {
  if (storage === null) return { value: null, failed: false };
  try {
    if (typeof storage.getItem === 'function') return { value: storage.getItem(key), failed: false };
    if (typeof storage.getStorageSync === 'function') return { value: storage.getStorageSync(key), failed: false };
    if (typeof storage.get === 'function') return { value: storage.get(key) ?? null, failed: false };
    const record = storage as Record<string, unknown>;
    return {
      value: Object.prototype.hasOwnProperty.call(record, key) ? record[key] : null,
      failed: false,
    };
  } catch {
    return { value: null, failed: true };
  }
}

function writeStorage(storage: StoragePort | null, key: string, value: unknown): boolean {
  if (storage === null) return true;
  try {
    if (typeof storage.setItem === 'function') storage.setItem(key, value);
    else if (typeof storage.setStorageSync === 'function') storage.setStorageSync(key, value);
    else if (typeof storage.set === 'function') storage.set(key, value);
    else (storage as Record<string, unknown>)[key] = value;
    return true;
  } catch {
    return false;
  }
}

function immutableCopy<T>(value: T): T {
  if (Array.isArray(value)) return Object.freeze(value.map((item) => immutableCopy(item))) as T;
  if (typeof value === 'object' && value !== null) {
    const copy: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      copy[key] = immutableCopy(item);
    }
    return Object.freeze(copy) as T;
  }
  return value;
}

export class GameController {
  private readonly storage: StoragePort | null;
  private readonly audio: GameAudioPort | null;
  private readonly random: () => number;
  private readonly now: () => number;
  private readonly scheduler: GameScheduler;
  private readonly onStorageError?: (key: string) => void;
  private readonly listeners = new Set<GameListener>();
  private readonly round: RoundController;
  private level: LevelId;
  private progress: ChallengeProgress;
  private levelBestScores: LevelBestScores;
  private bestRecords: LevelBestRecords;
  private petMeta: PetMeta;
  private epoch = 0;
  private settled = false;
  private finalScore = 0;
  private completionBonus = 0;
  private elapsedSeconds = 0;
  private stars: 0 | 1 | 2 | 3 = 0;
  private roundReward: RoundReward;
  private showResult = false;
  private showLevelSelect = false;
  private showPetCollection = false;
  private petCollectionMode: PetCollectionMode = 'atlas';
  private showAudioSettings = false;
  private hidden = false;
  private destroyed = false;
  private storageFailed = false;

  constructor(options: GameControllerOptions = {}) {
    this.storage = options.storage ?? null;
    this.audio = options.audio ?? null;
    this.random = options.random ?? Math.random;
    this.scheduler = options.scheduler ?? {
      setTimeout: (callback, delay) => globalThis.setTimeout(callback, delay),
      clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
      setInterval: (callback, delay) => globalThis.setInterval(callback, delay),
      clearInterval: (id) => globalThis.clearInterval(id as ReturnType<typeof setInterval>),
    };
    this.now = options.now ?? this.scheduler.now?.bind(this.scheduler) ?? Date.now;
    this.onStorageError = options.onStorageError;

    const storedProgress = this.read(CHALLENGE_PROGRESS_KEY);
    this.progress = parseChallengeProgress(storedProgress);
    this.levelBestScores = parseLevelBestScores(this.read(CHALLENGE_LEVEL_BEST_SCORES_KEY));
    this.petMeta = parsePetMeta(this.read(PET_META_STORAGE_KEY));
    this.bestRecords = parseBestRecords(this.read(CHALLENGE_BEST_RECORDS_KEY));
    this.migrateLegacyBestRecords();
    this.level = isLevelId(options.initialLevel) &&
      isLevelUnlocked(this.progress, options.initialLevel)
      ? options.initialLevel
      : 1;
    this.roundReward = emptyReward(this.level);
    this.round = new RoundController({
      config: this.config(),
      petMeta: this.petMeta,
      random: this.random,
      now: this.now,
      scheduler: this.scheduler,
      autoStart: options.autoStart !== false,
    });
    this.round.subscribe((snapshot, events) => { this.handleRound(snapshot, events); });
    if (options.onChange !== undefined) this.listeners.add(options.onChange);
    if (options.autoStart !== false) this.resetAudioForEpoch();
  }

  private config(): LevelConfig { return requireLevelConfig(this.level); }

  private read(key: string): unknown {
    const result = readStorage(this.storage, key);
    if (result.failed) this.failStorage(key);
    return result.value;
  }

  private failStorage(key: string): void {
    this.storageFailed = true;
    try { this.onStorageError?.(key); } catch { /* 通知失败不回滚业务状态。 */ }
  }

  private store(key: string, value: unknown): boolean {
    const written = writeStorage(this.storage, key, value);
    if (!written) this.failStorage(key);
    return written;
  }

  private migrateLegacyBestRecords(): void {
    for (const difficulty of LEGACY_DIFFICULTIES) {
      const targetLevel = legacyLevelForDifficulty(difficulty);
      for (const key of legacyBestKeyChain(difficulty)) {
        const legacy = parseBestScore(this.read(key));
        if (legacy === null) continue;
        const current = this.bestRecords[targetLevel] ?? null;
        if (isBetterScore(legacy, current)) this.bestRecords[targetLevel] = legacy;
        if (difficulty === 'standard' && key === LEGACY_BEST_SCORE_KEY) {
          // 只补写 standard v2；绝不删除或覆盖旧 key。
          this.store(bestScoreKey('standard'), legacy);
        }
        break;
      }
    }
  }

  getSnapshot(): GameSnapshot {
    const round = this.round.getSnapshot();
    const snapshot: GameSnapshot = {
      epoch: this.epoch,
      level: this.level,
      config: this.config(),
      round,
      game: round.game,
      progress: this.progress,
      levelBestScores: this.levelBestScores,
      bestRecords: this.bestRecords,
      petMeta: this.petMeta,
      finalScore: this.finalScore,
      completionBonus: this.completionBonus,
      elapsedSeconds: this.elapsedSeconds,
      stars: this.stars,
      settled: this.settled,
      roundReward: this.roundReward,
      showResult: this.showResult,
      showWin: this.showResult && round.game.status === 'won',
      showLoss: this.showResult && round.game.status === 'lost',
      showLevelSelect: this.showLevelSelect,
      showPetCollection: this.showPetCollection,
      petCollectionMode: this.petCollectionMode,
      showAudioSettings: this.showAudioSettings,
      audioSettings: this.getAudioSettings(),
      hidden: this.hidden,
      destroyed: this.destroyed,
      storageFailed: this.storageFailed,
    };
    return immutableCopy(snapshot);
  }

  getState(): GameSnapshot { return this.getSnapshot(); }
  get game(): GameState { return this.round.getSnapshot().game; }
  get currentLevel(): LevelId { return this.level; }
  get skillPhase(): RoundSnapshot['skillPhase'] { return this.round.getSnapshot().skillPhase; }

  subscribe(listener: GameListener): () => void {
    if (typeof listener !== 'function') throw new TypeError('listener must be a function');
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  private emit(): GameSnapshot {
    const snapshot = this.getSnapshot();
    for (const listener of [...this.listeners]) listener(snapshot);
    return snapshot;
  }

  dispatch(intent: GameIntent): boolean {
    switch (intent.type) {
      case 'start': return this.start(intent.level);
      case 'retry': return this.retry();
      case 'next': return this.nextLevel();
      case 'camp.next': return this.campNext();
      case 'card.tap': return this.tapCard(intent.id);
      case 'skill.use': return this.useSkill();
      case 'level.select': return this.chooseLevel(intent.level);
      case 'levels.open': return this.openLevelSelect();
      case 'levels.close': return this.closeLevelSelect();
      case 'result.close': return this.closeResult();
      case 'atlas.open': return this.openPetCollection();
      case 'atlas.close': return this.closePetCollection();
      case 'camp.open': return this.openCamp();
      case 'pet.redeem': return this.redeemPet(intent.petId);
      case 'pet.equip': return this.equipPet(intent.petId);
      case 'audio.open': return this.openAudioSettings();
      case 'audio.close': return this.closeAudioSettings();
      case 'audio.setting':
        return this.setAudioSetting(intent.channel, intent.field, intent.value);
      case 'show': return this.show();
      case 'hide': return this.hide();
      case 'destroy': return this.destroy();
    }
  }

  intent(intent: GameIntent): boolean { return this.dispatch(intent); }

  private unlockAudio(): boolean {
    if (this.hidden || this.destroyed || this.audio === null) return false;
    try { return this.audio.unlockFromUserGesture?.() ?? false; } catch { return false; }
  }

  private playCue(cue: SemanticAudioCue, petId?: PetId): boolean {
    if (this.hidden || this.destroyed || this.audio === null) return false;
    try { return this.audio.playCue?.(cue, petId) ?? false; } catch { return false; }
  }

  private resetAudioForEpoch(): void {
    if (this.audio === null) return;
    try { this.audio.stop?.(); } catch { /* 音频不得阻断建局。 */ }
    if (this.hidden) {
      try { this.audio.pause?.(); } catch { /* ignore */ }
    } else {
      try { this.audio.startMusic?.(); } catch { /* 手势前仅登记意图。 */ }
    }
  }

  getAudioSettings(): AudioSettings {
    if (this.audio?.getSettings !== undefined) {
      try { return this.audio.getSettings(); } catch { /* 回退到独立设置存档。 */ }
    }
    return parseAudioSettings(this.read(AUDIO_SETTINGS_STORAGE_KEY));
  }

  private startLevel(level: number): boolean {
    if (
      this.destroyed || !isLevelId(level) || !isLevelUnlocked(this.progress, level)
    ) return false;
    this.epoch += 1;
    this.level = level;
    this.settled = false;
    this.finalScore = 0;
    this.completionBonus = 0;
    this.elapsedSeconds = 0;
    this.stars = 0;
    this.roundReward = emptyReward(level);
    this.showResult = false;
    this.showLevelSelect = false;
    this.showPetCollection = false;
    this.petCollectionMode = 'atlas';
    this.showAudioSettings = false;
    this.resetAudioForEpoch();
    const started = this.round.start(this.config(), this.petMeta);
    if (started) this.emit();
    return started;
  }

  start(level: number = this.level): boolean {
    if (this.hidden) return false;
    this.unlockAudio();
    const started = this.startLevel(level);
    if (started) this.playCue('ui.tap');
    return started;
  }

  retry(): boolean { return this.start(this.level); }
  restart(): boolean { return this.retry(); }

  tapCard(id: string): boolean {
    if (this.hidden || this.destroyed) return false;
    this.unlockAudio();
    return this.round.tapCard(id);
  }

  selectCard(id: string): boolean { return this.tapCard(id); }

  useSkill(): boolean {
    if (this.hidden || this.destroyed) return false;
    if (this.petMeta.activePetId === null) return this.openPetCollection();
    this.unlockAudio();
    return this.round.useSkill();
  }

  usePetSkill(): boolean { return this.useSkill(); }
  onHintTap(): boolean { return this.useSkill(); }

  private handleRound(_snapshot: RoundSnapshot, events: readonly RoundEvent[]): void {
    const terminal = events.some((event) => event.type === 'level.won' || event.type === 'level.lost');
    if (events.some((event) => event.type === 'level.won')) this.settleWin();
    if (events.some((event) => event.type === 'level.lost')) this.settleLoss();
    if (terminal) this.resetAudioForEpoch();
    this.emit();
    for (const event of events) {
      if (event.type === 'pet.active' && !event.audible) continue;
      if (event.type === 'level.won') this.playCue('level.win');
      else if (event.type === 'level.lost') continue;
      else if (event.type === 'pet.cast' || event.type === 'pet.active') {
        this.playCue(event.type, event.petId);
      } else this.playCue(event.type);
    }
  }

  private settleWin(): boolean {
    const game = this.round.getSnapshot().game;
    if (this.destroyed || game.status !== 'won' || this.settled) return false;
    this.settled = true;
    this.epoch += 1;
    this.elapsedSeconds = this.round.getSnapshot().elapsedSeconds;
    this.finalScore = calculateFinalScore(game) ?? game.score;
    this.completionBonus = Math.max(0, this.finalScore - game.score);
    this.stars = calculateStars(game, this.elapsedSeconds);
    const candidate: BestScore = { moves: game.moves, seconds: this.elapsedSeconds };
    const previousBest = getLevelBestScore(this.levelBestScores, this.level);
    const reward = applyLevelReward(this.petMeta, {
      won: true,
      level: this.level,
      finalScore: this.finalScore,
      previousBest,
    });
    this.roundReward = {
      won: true,
      level: this.level,
      awardedFragments: reward.awardedFragments,
      firstClear: reward.firstClear,
      bestScoreRewarded: reward.bestScoreRewarded,
    };
    if (reward.meta !== this.petMeta) {
      this.petMeta = reward.meta;
      this.store(PET_META_STORAGE_KEY, serializePetMeta(this.petMeta));
    }
    if (isBetterScore(candidate, this.bestRecords[this.level] ?? null)) {
      this.bestRecords = { ...this.bestRecords, [this.level]: candidate };
      this.store(CHALLENGE_BEST_RECORDS_KEY, this.bestRecords);
    }
    const nextBests = applyLevelResult(this.levelBestScores, this.level, this.finalScore, true);
    if (nextBests !== this.levelBestScores) {
      this.levelBestScores = nextBests;
      this.store(CHALLENGE_LEVEL_BEST_SCORES_KEY, serializeLevelBestScores(nextBests));
    }
    const nextProgress = completeLevel(this.progress, this.level);
    if (nextProgress !== this.progress) {
      this.progress = nextProgress;
      this.store(CHALLENGE_PROGRESS_KEY, serializeChallengeProgress(nextProgress));
    }
    this.showResult = true;
    this.showPetCollection = false;
    this.petCollectionMode = 'atlas';
    this.showLevelSelect = false;
    this.showAudioSettings = false;
    return true;
  }

  finishWin(): boolean {
    const settled = this.settleWin();
    if (!settled) return false;
    this.resetAudioForEpoch();
    this.emit();
    this.playCue('level.win');
    return true;
  }

  private settleLoss(): boolean {
    const round = this.round.getSnapshot();
    if (this.destroyed || round.game.status !== 'lost' || this.settled) return false;
    this.settled = true;
    this.epoch += 1;
    this.elapsedSeconds = round.elapsedSeconds;
    this.finalScore = round.game.score;
    this.completionBonus = 0;
    this.stars = 0;
    this.showResult = true;
    this.showPetCollection = false;
    this.petCollectionMode = 'atlas';
    this.showLevelSelect = false;
    this.showAudioSettings = false;
    return true;
  }

  finishLoss(): boolean {
    const settled = this.settleLoss();
    if (!settled) return false;
    this.resetAudioForEpoch();
    this.emit();
    return true;
  }

  closeResult(): boolean {
    if (this.destroyed || !this.showResult) return false;
    this.showResult = false;
    this.emit();
    return true;
  }

  openLevelSelect(): boolean {
    if (this.destroyed || this.hidden) return false;
    this.unlockAudio();
    this.showLevelSelect = true;
    this.showResult = false;
    this.showPetCollection = false;
    this.showAudioSettings = false;
    this.emit();
    this.playCue('ui.tap');
    return true;
  }

  closeLevelSelect(): boolean {
    if (this.destroyed || !this.showLevelSelect) return false;
    this.unlockAudio();
    this.showLevelSelect = false;
    this.emit();
    this.playCue('ui.tap');
    return true;
  }

  chooseLevel(level: number): boolean {
    if (this.hidden || this.destroyed) return false;
    this.unlockAudio();
    if (!isLevelId(level) || !isLevelUnlocked(this.progress, level)) return false;
    const started = this.startLevel(level);
    if (started) this.playCue('ui.tap');
    return started;
  }

  selectLevel(level: number): boolean { return this.chooseLevel(level); }

  nextLevel(): boolean {
    if (this.hidden || this.destroyed) return false;
    this.unlockAudio();
    if (this.game.status !== 'won' || this.level >= LEVEL_COUNT) return false;
    const next = this.level + 1;
    if (!isLevelUnlocked(this.progress, next)) return false;
    const started = this.startLevel(next);
    if (started) this.playCue('ui.tap');
    return started;
  }

  campNext(): boolean {
    if (!this.showPetCollection || this.petCollectionMode !== 'camp') return false;
    return this.nextLevel();
  }

  openPetCollection(): boolean {
    if (this.destroyed || this.hidden) return false;
    this.unlockAudio();
    this.showPetCollection = true;
    this.petCollectionMode = 'readonly';
    this.showResult = false;
    this.showLevelSelect = false;
    this.showAudioSettings = false;
    this.emit();
    this.playCue('ui.tap');
    return true;
  }

  openCamp(): boolean {
    if (this.destroyed || this.hidden) return false;
    this.unlockAudio();
    if (this.game.status !== 'won' || !this.settled || !this.showResult) return false;
    this.showPetCollection = true;
    this.petCollectionMode = 'camp';
    this.showResult = false;
    this.showLevelSelect = false;
    this.showAudioSettings = false;
    this.emit();
    this.playCue('ui.tap');
    return true;
  }

  closePetCollection(): boolean {
    if (this.destroyed || !this.showPetCollection) return false;
    this.unlockAudio();
    this.showPetCollection = false;
    this.petCollectionMode = 'atlas';
    this.showResult = this.game.status === 'won' || this.game.status === 'lost';
    this.emit();
    this.playCue('ui.tap');
    return true;
  }

  private commitCampPetMeta(nextMeta: PetMeta): void {
    this.epoch += 1;
    this.petMeta = nextMeta;
    // 宠物余额、拥有与携带只写同一份原子记录；失败不回滚当前会话。
    this.store(PET_META_STORAGE_KEY, serializePetMeta(nextMeta));
    this.resetAudioForEpoch();
    this.emit();
  }

  redeemPet(petId: string): boolean {
    if (
      this.destroyed || this.hidden || this.game.status !== 'won' || !this.settled ||
      !this.showPetCollection || this.petCollectionMode !== 'camp'
    ) return false;
    this.unlockAudio();
    const redemption = redeemPet(this.petMeta, petId, this.progress.unlockedLevel);
    if (!redemption.ok || redemption.meta === this.petMeta) return false;
    this.commitCampPetMeta(redemption.meta);
    this.playCue('pet.redeem');
    return true;
  }

  equipPet(petId: string): boolean {
    if (
      this.destroyed || this.hidden || this.game.status !== 'won' || !this.settled ||
      !this.showPetCollection || this.petCollectionMode !== 'camp'
    ) return false;
    this.unlockAudio();
    const next = equipPet(this.petMeta, petId);
    if (next === this.petMeta) return false;
    this.commitCampPetMeta(next);
    this.playCue('ui.tap');
    return true;
  }

  openAudioSettings(): boolean {
    if (this.destroyed || this.hidden) return false;
    this.unlockAudio();
    this.showAudioSettings = true;
    this.emit();
    this.playCue('ui.tap');
    return true;
  }

  closeAudioSettings(): boolean {
    if (this.destroyed || !this.showAudioSettings) return false;
    this.unlockAudio();
    this.showAudioSettings = false;
    this.emit();
    this.playCue('ui.tap');
    return true;
  }

  setAudioSetting(
    channel: 'music' | 'sfx',
    field: 'enabled' | 'volume',
    value: boolean | number,
  ): boolean {
    if (this.destroyed || this.hidden || this.audio === null) return false;
    if (field === 'enabled' && typeof value !== 'boolean') return false;
    if (field === 'volume' && typeof value !== 'number') return false;
    this.unlockAudio();
    const method = field === 'enabled'
      ? channel === 'music' ? 'setMusicEnabled' : 'setSfxEnabled'
      : channel === 'music' ? 'setMusicVolume' : 'setSfxVolume';
    try {
      if (method === 'setMusicEnabled') this.audio.setMusicEnabled?.(value as boolean);
      else if (method === 'setSfxEnabled') this.audio.setSfxEnabled?.(value as boolean);
      else if (method === 'setMusicVolume') this.audio.setMusicVolume?.(value as number);
      else this.audio.setSfxVolume?.(value as number);
    } catch {
      return false;
    }
    this.emit();
    this.playCue('ui.tap');
    return true;
  }

  hide(): boolean {
    if (this.destroyed || this.hidden) return false;
    this.hidden = true;
    this.epoch += 1;
    this.round.hide();
    try { this.audio?.pause?.(); } catch { /* ignore */ }
    this.emit();
    return true;
  }

  show(): boolean {
    if (this.destroyed) return false;
    const wasHidden = this.hidden;
    this.hidden = false;
    if (wasHidden) this.epoch += 1;
    // 重复 onShow 也按绝对截止时刻对表；结算幂等，不会二次发奖。
    this.round.show();
    try { this.audio?.startMusic?.(); } catch { /* 手势前不创建实例。 */ }
    try { this.audio?.resume?.(); } catch { /* ignore */ }
    this.emit();
    return wasHidden;
  }

  onHide(): boolean { return this.hide(); }
  onShow(): boolean { return this.show(); }

  reconcile(): void {
    if (this.destroyed || this.hidden) return;
    this.round.reconcile();
    this.emit();
  }

  destroy(): boolean {
    if (this.destroyed) return false;
    this.destroyed = true;
    this.hidden = true;
    this.epoch += 1;
    this.round.destroy();
    try { this.audio?.destroy?.(); } catch { /* ignore */ }
    this.listeners.clear();
    return true;
  }

  getDiagnostics(): {
    readonly epoch: number;
    readonly roundEpoch: number;
    readonly timers: readonly string[];
    readonly settled: boolean;
    readonly storageFailed: boolean;
    readonly hidden: boolean;
    readonly destroyed: boolean;
    readonly previewEndsAt: number;
    readonly clockDeadlineAt: number;
    readonly mismatchEndsAt: number;
    readonly skillActiveAt: number;
    readonly skillResolveAt: number;
  } {
    const round = this.round.getDiagnostics();
    return {
      epoch: this.epoch,
      roundEpoch: round.epoch,
      timers: round.timers,
      settled: this.settled,
      storageFailed: this.storageFailed,
      hidden: this.hidden,
      destroyed: this.destroyed,
      previewEndsAt: round.previewEndsAt,
      clockDeadlineAt: round.clockDeadlineAt,
      mismatchEndsAt: round.mismatchEndsAt,
      skillActiveAt: round.skillActiveAt,
      skillResolveAt: round.skillResolveAt,
    };
  }
}

export default GameController;

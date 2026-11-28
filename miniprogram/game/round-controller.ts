import {
  createGameForLevel,
  endPreview,
  resolveMismatch,
  selectCard,
  tickCountdown,
  type GameState,
} from '../utils/game';
import {
  canUsePetSkill,
  resolvePetSkill,
  usePetSkill,
} from '../utils/pet-skills';
import {
  requireLevelConfig,
  type LevelConfig,
  type LevelId,
} from '../utils/challenge';
import {
  createPetMeta,
  type PetId,
  type PetMeta,
} from '../utils/pets';
import {
  getSkillPresentation,
  type SkillPhase,
} from '../components/shared/skill-presentation';

export const MISMATCH_DELAY_MS = 700;
export const PREVIEW_TICK_MS = 200;
export const COUNTDOWN_TICK_MS = 200;

export interface RoundScheduler {
  setTimeout(callback: () => void, delayMs: number): unknown;
  clearTimeout(id: unknown): void;
  setInterval(callback: () => void, delayMs: number): unknown;
  clearInterval(id: unknown): void;
}

export type RoundEvent =
  | { readonly type: 'card.flip' | 'card.match' | 'card.mismatch' }
  | { readonly type: 'level.won' | 'level.lost'; readonly level: LevelId }
  | { readonly type: 'pet.cast'; readonly petId: PetId }
  | { readonly type: 'pet.active'; readonly petId: PetId; readonly audible: boolean };

export interface RoundSnapshot {
  readonly epoch: number;
  readonly config: LevelConfig;
  readonly game: GameState;
  readonly petMeta: PetMeta;
  readonly skillPhase: SkillPhase;
  readonly skillPetId: PetId | null;
  readonly previewRemainingSeconds: number;
  readonly elapsedSeconds: number;
  readonly started: boolean;
  readonly hidden: boolean;
  readonly destroyed: boolean;
  readonly canUseSkill: boolean;
  readonly previewEndsAt: number;
  readonly clockDeadlineAt: number;
  readonly mismatchEndsAt: number;
  readonly skillActiveAt: number;
  readonly skillResolveAt: number;
}

export type RoundListener = (
  snapshot: RoundSnapshot,
  events: readonly RoundEvent[],
) => void;

export interface RoundControllerOptions {
  readonly config?: LevelConfig;
  readonly level?: LevelId;
  readonly petMeta?: PetMeta;
  readonly random?: () => number;
  readonly now?: () => number;
  readonly scheduler?: RoundScheduler;
  readonly autoStart?: boolean;
  readonly onChange?: RoundListener;
}

export type RoundIntent =
  | { readonly type: 'card.tap'; readonly id: string }
  | { readonly type: 'skill.use' | 'tick' | 'show' | 'hide' | 'restart' };

type TimerName = 'preview' | 'countdown' | 'mismatch' | 'casting' | 'skillResolve';
interface TimerEntry { readonly id: unknown; readonly repeating: boolean }

function defaultScheduler(): RoundScheduler {
  return {
    setTimeout: (callback, delay) => globalThis.setTimeout(callback, delay),
    clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
    setInterval: (callback, delay) => globalThis.setInterval(callback, delay),
    clearInterval: (id) => globalThis.clearInterval(id as ReturnType<typeof setInterval>),
  };
}

/** 快照逐层复制并冻结，视图不能借引用改写控制器内部状态。 */
function immutableCopy<T>(value: T): T {
  if (Array.isArray(value)) {
    return Object.freeze(value.map((item) => immutableCopy(item))) as T;
  }
  if (typeof value === 'object' && value !== null) {
    const copy: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      copy[key] = immutableCopy(item);
    }
    return Object.freeze(copy) as T;
  }
  return value;
}

export class RoundController {
  private config: LevelConfig;
  private petMeta: PetMeta;
  private game: GameState;
  private readonly random: () => number;
  private readonly now: () => number;
  private readonly scheduler: RoundScheduler;
  private readonly listeners = new Set<RoundListener>();
  private readonly timers = new Map<TimerName, TimerEntry>();
  private epoch = 0;
  private skillPhase: SkillPhase = 'idle';
  private skillPetId: PetId | null = null;
  private previewRemainingSeconds: number;
  private elapsedSeconds = 0;
  private previewEndsAt = 0;
  private clockDeadlineAt = 0;
  private mismatchEndsAt = 0;
  private skillActiveAt = 0;
  private skillResolveAt = 0;
  private started: boolean;
  private hidden = false;
  private destroyed = false;

  constructor(options: RoundControllerOptions = {}) {
    this.config = options.config ?? requireLevelConfig(options.level ?? 1);
    this.petMeta = options.petMeta ?? createPetMeta();
    this.random = options.random ?? Math.random;
    this.now = options.now ?? Date.now;
    this.scheduler = options.scheduler ?? defaultScheduler();
    if (options.onChange !== undefined) this.listeners.add(options.onChange);
    this.game = createGameForLevel(this.config, this.random);
    this.previewRemainingSeconds = this.config.previewSeconds;
    this.started = options.autoStart !== false;
    if (this.started) this.beginPreview();
  }

  getSnapshot(): RoundSnapshot {
    return immutableCopy({
      epoch: this.epoch,
      config: this.config,
      game: this.game,
      petMeta: this.petMeta,
      skillPhase: this.skillPhase,
      skillPetId: this.skillPetId,
      previewRemainingSeconds: this.previewRemainingSeconds,
      elapsedSeconds: this.elapsedSeconds,
      started: this.started,
      hidden: this.hidden,
      destroyed: this.destroyed,
      canUseSkill: canUsePetSkill(this.petMeta, this.game),
      previewEndsAt: this.previewEndsAt,
      clockDeadlineAt: this.clockDeadlineAt,
      mismatchEndsAt: this.mismatchEndsAt,
      skillActiveAt: this.skillActiveAt,
      skillResolveAt: this.skillResolveAt,
    });
  }

  getState(): RoundSnapshot { return this.getSnapshot(); }

  subscribe(listener: RoundListener): () => void {
    if (typeof listener !== 'function') throw new TypeError('listener must be a function');
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  private emit(events: readonly RoundEvent[] = []): RoundSnapshot {
    const snapshot = this.getSnapshot();
    for (const listener of [...this.listeners]) listener(snapshot, events);
    return snapshot;
  }

  dispatch(intent: RoundIntent): boolean {
    switch (intent.type) {
      case 'card.tap': return this.tapCard(intent.id);
      case 'skill.use': return this.useSkill();
      case 'tick': this.reconcile(); return true;
      case 'show': return this.show();
      case 'hide': return this.hide();
      case 'restart': return this.start();
    }
  }

  intent(intent: RoundIntent): boolean { return this.dispatch(intent); }

  private setTimer(
    name: TimerName,
    callback: (runEpoch: number) => void,
    delayMs: number,
    repeating: boolean = false,
  ): void {
    this.clearTimer(name);
    const runEpoch = this.epoch;
    const wrapped = (): void => {
      if (runEpoch !== this.epoch || this.destroyed || this.hidden) return;
      if (!repeating) this.timers.delete(name);
      callback(runEpoch);
    };
    const id = repeating
      ? this.scheduler.setInterval(wrapped, Math.max(0, delayMs))
      : this.scheduler.setTimeout(wrapped, Math.max(0, delayMs));
    this.timers.set(name, { id, repeating });
  }

  private clearTimer(name: TimerName): void {
    const timer = this.timers.get(name);
    if (timer === undefined) return;
    this.timers.delete(name);
    if (timer.repeating) this.scheduler.clearInterval(timer.id);
    else this.scheduler.clearTimeout(timer.id);
  }

  private clearTimers(resetPhase: boolean = true): void {
    for (const name of [...this.timers.keys()]) this.clearTimer(name);
    if (resetPhase) {
      this.skillPhase = 'idle';
      this.skillPetId = null;
    }
  }

  private clearDeadlines(): void {
    this.previewEndsAt = 0;
    this.clockDeadlineAt = 0;
    this.mismatchEndsAt = 0;
    this.skillActiveAt = 0;
    this.skillResolveAt = 0;
  }

  private invalidateEpoch(clearDeadlines: boolean = true, resetPhase: boolean = true): void {
    this.epoch += 1;
    this.clearTimers(resetPhase);
    if (clearDeadlines) this.clearDeadlines();
  }

  start(config: LevelConfig = this.config, petMeta: PetMeta = this.petMeta): boolean {
    if (this.destroyed) return false;
    this.invalidateEpoch();
    this.config = config;
    this.petMeta = petMeta;
    this.game = createGameForLevel(config, this.random);
    this.previewRemainingSeconds = config.previewSeconds;
    this.elapsedSeconds = 0;
    this.started = true;
    this.emit();
    this.beginPreview();
    return true;
  }

  restart(): boolean { return this.start(); }

  private beginPreview(): void {
    if (this.destroyed || this.game.status !== 'preview') return;
    const seconds = this.config.previewSeconds;
    this.previewRemainingSeconds = seconds;
    this.previewEndsAt = this.now() + seconds * 1000;
    if (seconds === 0) {
      this.finishPreview(this.epoch);
      return;
    }
    if (!this.hidden) {
      this.setTimer('preview', (runEpoch) => { this.tickPreview(runEpoch); }, PREVIEW_TICK_MS, true);
    }
    this.emit();
  }

  tickPreview(runEpoch: number = this.epoch): boolean {
    if (
      runEpoch !== this.epoch || this.destroyed || this.hidden ||
      !this.started || this.game.status !== 'preview'
    ) return false;
    const remaining = Math.max(0, Math.ceil((this.previewEndsAt - this.now()) / 1000));
    if (remaining === 0) return this.finishPreview(runEpoch);
    if (remaining === this.previewRemainingSeconds) return false;
    this.previewRemainingSeconds = remaining;
    this.emit();
    return true;
  }

  finishPreview(runEpoch: number = this.epoch): boolean {
    if (
      runEpoch !== this.epoch || this.destroyed || this.hidden ||
      this.game.status !== 'preview'
    ) return false;
    this.clearTimer('preview');
    this.previewEndsAt = 0;
    this.previewRemainingSeconds = 0;
    this.game = endPreview(this.game);
    this.startClock();
    this.emit();
    return true;
  }

  private startClock(): void {
    this.clearTimer('countdown');
    this.clockDeadlineAt = this.now() + (this.game.timeLimitSeconds ?? 0) * 1000;
    if (!this.hidden) {
      this.setTimer('countdown', (runEpoch) => { this.tickClock(runEpoch); }, COUNTDOWN_TICK_MS, true);
    }
  }

  tickClock(runEpoch: number = this.epoch): boolean {
    if (
      runEpoch !== this.epoch || this.destroyed || this.hidden ||
      this.game.status !== 'playing'
    ) return false;
    const remaining = Math.max(0, Math.ceil((this.clockDeadlineAt - this.now()) / 1000));
    const previous = this.game.remainingSeconds ?? remaining;
    this.game = tickCountdown(this.game, Math.max(0, previous - remaining));
    this.elapsedSeconds = Math.max(0, (this.game.timeLimitSeconds ?? 0) - remaining);
    if (this.game.status === 'lost') {
      this.finishTerminal();
      this.emit([{ type: 'level.lost', level: this.config.level }]);
      return true;
    }
    if (previous === remaining) return false;
    this.emit();
    return true;
  }

  private finishTerminal(): void {
    // 终局也换代：已入队但尚未执行的 preview/clock/mismatch/skill 旧回调一律失效。
    this.epoch += 1;
    const timeLimit = this.game.timeLimitSeconds;
    if (this.clockDeadlineAt > 0 && timeLimit !== null) {
      const remaining = Math.max(0, Math.ceil((this.clockDeadlineAt - this.now()) / 1000));
      this.game = { ...this.game, remainingSeconds: remaining };
      this.elapsedSeconds = Math.max(0, timeLimit - remaining);
    }
    this.clearTimers();
    this.clearDeadlines();
    this.game = resolvePetSkill(this.game);
  }

  tapCard(id: string): boolean {
    if (
      this.destroyed || this.hidden || !this.started ||
      this.game.status !== 'playing' || this.game.selectedIds.length >= 2 ||
      this.game.hintIds.length > 0 || this.game.skillEffect !== null
    ) return false;
    this.tickClock(this.epoch);
    if (this.game.status !== 'playing') return false;
    const previousMatched = this.game.cards.filter((card) => card.isMatched).length;
    const previousMoves = this.game.moves;
    const next = selectCard(this.game, id);
    if (next === this.game) return false;
    this.game = next;
    const matched = this.game.cards.filter((card) => card.isMatched).length > previousMatched;
    const mismatched = !matched && this.game.moves > previousMoves;
    const events: RoundEvent[] = [{ type: 'card.flip' }];
    if (matched) events.push({ type: 'card.match' });
    else if (mismatched) events.push({ type: 'card.mismatch' });
    if (this.game.status === 'won' || this.game.status === 'lost') {
      this.finishTerminal();
      events.push({
        type: this.game.status === 'won' ? 'level.won' : 'level.lost',
        level: this.config.level,
      });
    } else if (this.game.selectedIds.length === 2) {
      this.mismatchEndsAt = this.now() + MISMATCH_DELAY_MS;
      this.setTimer(
        'mismatch',
        (runEpoch) => { this.resolveMismatch(runEpoch); },
        MISMATCH_DELAY_MS,
      );
    }
    this.emit(events);
    return true;
  }

  selectCard(id: string): boolean { return this.tapCard(id); }

  resolveMismatch(runEpoch: number = this.epoch): boolean {
    if (runEpoch !== this.epoch || this.destroyed || this.hidden) return false;
    this.clearTimer('mismatch');
    this.mismatchEndsAt = 0;
    const next = resolveMismatch(this.game);
    if (next === this.game) return false;
    this.game = next;
    this.emit();
    return true;
  }

  useSkill(): boolean {
    if (this.destroyed || this.hidden || this.game.status !== 'playing') return false;
    this.tickClock(this.epoch);
    if (this.game.status !== 'playing') return false;
    const petId = this.petMeta.activePetId;
    if (petId === null) return false;
    const next = usePetSkill(this.petMeta, this.game);
    if (next === this.game) return false;
    this.game = next;
    this.skillPetId = petId;
    this.skillPhase = 'casting';
    const presentation = getSkillPresentation(petId, 'casting');
    const startedAt = this.now();
    this.skillActiveAt = startedAt + presentation.castingDurationMs;
    this.skillResolveAt = startedAt + presentation.resolveAfterMs;
    this.setTimer('casting', (runEpoch) => { this.activateSkill(runEpoch); }, presentation.castingDurationMs);
    this.setTimer(
      'skillResolve',
      (runEpoch) => { this.resolveSkill(runEpoch); },
      presentation.resolveAfterMs,
    );
    this.emit([{ type: 'pet.cast', petId }]);
    return true;
  }

  usePetSkill(): boolean { return this.useSkill(); }

  activateSkill(runEpoch: number = this.epoch, audible: boolean = true): boolean {
    if (
      runEpoch !== this.epoch || this.destroyed || this.hidden ||
      this.skillPhase !== 'casting' || this.game.skillEffect === null ||
      this.skillPetId === null
    ) return false;
    this.clearTimer('casting');
    this.skillPhase = 'active';
    this.skillActiveAt = 0;
    this.emit([{ type: 'pet.active', petId: this.skillPetId, audible }]);
    return true;
  }

  resolveSkill(runEpoch: number = this.epoch): boolean {
    if (
      runEpoch !== this.epoch || this.destroyed || this.hidden ||
      (this.skillPhase !== 'casting' && this.skillPhase !== 'active')
    ) return false;
    this.clearTimer('casting');
    this.clearTimer('skillResolve');
    this.skillPhase = 'resolve';
    this.game = resolvePetSkill(this.game);
    this.emit();
    this.skillPhase = 'idle';
    this.skillPetId = null;
    this.skillActiveAt = 0;
    this.skillResolveAt = 0;
    this.emit();
    return true;
  }

  hide(): boolean {
    if (this.destroyed || this.hidden) return false;
    this.hidden = true;
    this.invalidateEpoch(false, false);
    this.emit();
    return true;
  }

  show(): boolean {
    if (this.destroyed) return false;
    const wasHidden = this.hidden;
    if (wasHidden) {
      this.hidden = false;
      this.invalidateEpoch(false, false);
    }
    this.reconcile();
    this.emit();
    return wasHidden;
  }

  onHide(): boolean { return this.hide(); }
  onShow(): boolean { return this.show(); }

  reconcile(): void {
    if (this.destroyed || this.hidden || !this.started) return;
    const now = this.now();
    if (this.game.status === 'preview') {
      if (now >= this.previewEndsAt) this.finishPreview(this.epoch);
      else {
        const remaining = Math.max(0, Math.ceil((this.previewEndsAt - now) / 1000));
        if (remaining !== this.previewRemainingSeconds) {
          this.previewRemainingSeconds = remaining;
          this.emit();
        }
        if (!this.timers.has('preview')) {
          this.setTimer('preview', (runEpoch) => { this.tickPreview(runEpoch); }, PREVIEW_TICK_MS, true);
        }
      }
    }
    if (this.game.status !== 'playing') return;
    this.tickClock(this.epoch);
    if (this.game.status !== 'playing') return;
    if (!this.timers.has('countdown')) {
      this.setTimer('countdown', (runEpoch) => { this.tickClock(runEpoch); }, COUNTDOWN_TICK_MS, true);
    }
    if (this.game.selectedIds.length === 2 && this.mismatchEndsAt > 0) {
      const delay = this.mismatchEndsAt - now;
      if (delay <= 0) this.resolveMismatch(this.epoch);
      else this.setTimer('mismatch', (runEpoch) => { this.resolveMismatch(runEpoch); }, delay);
    }
    if (this.game.skillEffect !== null && this.skillResolveAt > 0) {
      const resolveDelay = this.skillResolveAt - now;
      if (resolveDelay <= 0) {
        this.resolveSkill(this.epoch);
      } else {
        if (this.skillPhase === 'casting' && now >= this.skillActiveAt) {
          this.activateSkill(this.epoch, false);
        }
        if (this.skillPhase === 'casting' && !this.timers.has('casting')) {
          this.setTimer(
            'casting',
            (runEpoch) => { this.activateSkill(runEpoch); },
            this.skillActiveAt - now,
          );
        }
        if (!this.timers.has('skillResolve')) {
          this.setTimer('skillResolve', (runEpoch) => { this.resolveSkill(runEpoch); }, resolveDelay);
        }
      }
    }
  }

  destroy(): boolean {
    if (this.destroyed) return false;
    this.invalidateEpoch();
    this.game = resolvePetSkill(this.game);
    this.hidden = true;
    this.destroyed = true;
    this.started = false;
    this.listeners.clear();
    return true;
  }

  getDiagnostics(): {
    readonly epoch: number;
    readonly timers: TimerName[];
    readonly previewEndsAt: number;
    readonly clockDeadlineAt: number;
    readonly mismatchEndsAt: number;
    readonly skillActiveAt: number;
    readonly skillResolveAt: number;
    readonly hidden: boolean;
    readonly destroyed: boolean;
  } {
    return {
      epoch: this.epoch,
      timers: [...this.timers.keys()],
      previewEndsAt: this.previewEndsAt,
      clockDeadlineAt: this.clockDeadlineAt,
      mismatchEndsAt: this.mismatchEndsAt,
      skillActiveAt: this.skillActiveAt,
      skillResolveAt: this.skillResolveAt,
      hidden: this.hidden,
      destroyed: this.destroyed,
    };
  }

}

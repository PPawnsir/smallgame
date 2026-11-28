import { describe, expect, it } from 'vitest';
import {
  CHALLENGE_BEST_RECORDS_KEY,
  GameController,
  type GameScheduler,
  type StoragePort,
} from '../../miniprogram/game/game-controller';
import {
  CHALLENGE_LEVEL_BEST_SCORES_KEY,
  CHALLENGE_PROGRESS_KEY,
  LEVEL_COUNT,
  serializeChallengeProgress,
  type LevelId,
} from '../../miniprogram/utils/challenge';
import {
  LEGACY_BEST_SCORE_KEY,
  bestScoreKey,
  calculateFinalScore,
} from '../../miniprogram/utils/game';
import {
  PET_CATALOG,
  PET_META_STORAGE_KEY,
  applyLevelReward,
  createPetMeta,
  equipPet,
  redeemPet,
  serializePetMeta,
  type PetId,
} from '../../miniprogram/utils/pets';
import { DEFAULT_AUDIO_SETTINGS, type SemanticAudioCue } from '../../miniprogram/utils/audio';

interface Task { id: number; at: number; delay: number; repeating: boolean }
class ControlledScheduler implements GameScheduler {
  private clock = 10000;
  private sequence = 0;
  readonly tasks = new Map<number, Task>();
  private readonly callbacks = new Map<number, () => void>();
  now(): number { return this.clock; }
  private add(callback: () => void, delay: number, repeating: boolean): number {
    const id = ++this.sequence;
    const normalized = Math.max(0, delay);
    this.tasks.set(id, { id, at: this.clock + normalized, delay: normalized, repeating });
    this.callbacks.set(id, callback);
    return id;
  }
  setTimeout(callback: () => void, delay: number): number { return this.add(callback, delay, false); }
  setInterval(callback: () => void, delay: number): number { return this.add(callback, delay, true); }
  clearTimeout(id: unknown): void { this.tasks.delete(id as number); }
  clearInterval(id: unknown): void { this.tasks.delete(id as number); }
  invoke(id: number): void { this.callbacks.get(id)?.(); }
  latest(delay?: number): number {
    const tasks = [...this.tasks.values()].filter((task) => delay === undefined || task.delay === delay);
    return tasks[tasks.length - 1]!.id;
  }
  advance(ms: number): void {
    const target = this.clock + ms;
    while (true) {
      const next = [...this.tasks.values()]
        .filter((task) => task.at <= target)
        .sort((left, right) => left.at - right.at || left.id - right.id)[0];
      if (next === undefined) break;
      this.clock = next.at;
      if (next.repeating) next.at += next.delay;
      else this.tasks.delete(next.id);
      this.callbacks.get(next.id)?.();
    }
    this.clock = target;
  }
}

class FakeAudio {
  unlocked = false;
  destroyed = false;
  readonly cues: { cue: SemanticAudioCue; petId?: PetId }[] = [];
  readonly calls: string[] = [];
  settings = DEFAULT_AUDIO_SETTINGS;
  unlockFromUserGesture(): boolean { this.unlocked = true; this.calls.push('unlock'); return true; }
  playCue(cue: SemanticAudioCue, petId?: PetId): boolean { this.cues.push({ cue, petId }); return true; }
  startMusic(): boolean { this.calls.push('startMusic'); return this.unlocked; }
  stop(): void { this.calls.push('stop'); }
  pause(): void { this.calls.push('pause'); }
  resume(): boolean { this.calls.push('resume'); return true; }
  destroy(): void { this.destroyed = true; this.calls.push('destroy'); }
  getSettings() { return this.settings; }
  setMusicEnabled(value: boolean): void { this.settings = { ...this.settings, music: { ...this.settings.music, enabled: value } }; }
  setSfxEnabled(value: boolean): void { this.settings = { ...this.settings, sfx: { ...this.settings.sfx, enabled: value } }; }
  setMusicVolume(value: number): void { this.settings = { ...this.settings, music: { ...this.settings.music, volume: value } }; }
  setSfxVolume(value: number): void { this.settings = { ...this.settings, sfx: { ...this.settings.sfx, volume: value } }; }
}

function ownedMeta(petId: PetId) {
  let meta = createPetMeta();
  for (let level = 1; level <= LEVEL_COUNT; level += 1) {
    meta = applyLevelReward(meta, {
      won: true, level, finalScore: 500 + level, previousBest: null,
    }).meta;
  }
  for (const pet of PET_CATALOG) meta = redeemPet(meta, pet.id, LEVEL_COUNT).meta;
  return equipPet(meta, petId);
}

interface HarnessOptions {
  storage?: Map<string, unknown>;
  initialLevel?: number;
  petId?: PetId;
  autoStart?: boolean;
  onStorageError?: (key: string) => void;
}
function harness(options: HarnessOptions = {}) {
  const scheduler = new ControlledScheduler();
  const audio = new FakeAudio();
  const storage = options.storage ?? new Map<string, unknown>();
  if (options.petId !== undefined) {
    storage.set(PET_META_STORAGE_KEY, serializePetMeta(ownedMeta(options.petId)));
  }
  const controller = new GameController({
    storage,
    audio,
    scheduler,
    now: () => scheduler.now(),
    random: () => 0.42,
    initialLevel: options.initialLevel,
    autoStart: options.autoStart,
    onStorageError: options.onStorageError,
  });
  return { controller, scheduler, audio, storage };
}

function finishPreview(h: ReturnType<typeof harness>): void {
  h.scheduler.advance(h.controller.getSnapshot().config.previewSeconds * 1000);
  expect(h.controller.game.status).toBe('playing');
}

function winCurrent(h: ReturnType<typeof harness>): void {
  const groups = new Map<string, string[]>();
  for (const card of h.controller.game.cards) {
    const ids = groups.get(card.symbol) ?? [];
    ids.push(card.id);
    groups.set(card.symbol, ids);
  }
  for (const ids of groups.values()) {
    expect(h.controller.tapCard(ids[0]!)).toBe(true);
    expect(h.controller.tapCard(ids[1]!)).toBe(true);
  }
  expect(h.controller.game.status).toBe('won');
}

function mismatchOnce(h: ReturnType<typeof harness>): void {
  const cards = h.controller.game.cards.filter((card) => !card.isMatched && !card.isFlipped);
  const first = cards[0]!;
  const second = cards.find((card) => card.symbol !== first.symbol)!;
  expect(h.controller.tapCard(first.id)).toBe(true);
  expect(h.controller.tapCard(second.id)).toBe(true);
}

function unlockedStorage(level: LevelId, petId?: PetId): Map<string, unknown> {
  const storage = new Map<string, unknown>();
  storage.set(CHALLENGE_PROGRESS_KEY, serializeChallengeProgress({ unlockedLevel: level }));
  if (petId !== undefined) storage.set(PET_META_STORAGE_KEY, serializePetMeta(ownedMeta(petId)));
  return storage;
}

describe('GameController 真实关卡纵切', () => {
  it('L1 胜利→幂等结算→营地兑换携带→L2，最佳/奖励/解锁只写一份规则结果', () => {
    const h = harness();
    const { controller: c, storage, audio } = h;
    expect(c.game.status).toBe('preview');
    expect(audio.unlocked).toBe(false);
    finishPreview(h);
    winCurrent(h);
    const state = c.getSnapshot();
    const expected = calculateFinalScore(c.game)!;
    expect(state.finalScore).toBe(expected);
    expect(state.progress.unlockedLevel).toBe(2);
    expect(state.levelBestScores[1]).toBe(expected);
    expect(state.bestRecords[1]).toEqual({ moves: 2, seconds: 0 });
    expect(state.petMeta.fragments).toBe(40);
    expect(state.roundReward).toMatchObject({ firstClear: true, awardedFragments: 40 });
    expect(state.showResult).toBe(true);
    expect(state.showWin).toBe(true);
    expect(JSON.parse(storage.get(CHALLENGE_PROGRESS_KEY) as string)).toEqual({ unlockedLevel: 2 });
    expect(JSON.parse(storage.get(CHALLENGE_LEVEL_BEST_SCORES_KEY) as string)['1']).toBe(expected);
    expect((storage.get(CHALLENGE_BEST_RECORDS_KEY) as Record<number, unknown>)[1]).toEqual({ moves: 2, seconds: 0 });
    expect(audio.cues.filter((entry) => entry.cue === 'level.win')).toHaveLength(1);

    expect(c.finishWin()).toBe(false);
    expect(c.onShow()).toBe(false);
    expect(c.onShow()).toBe(false);
    expect(c.getSnapshot().petMeta.fragments).toBe(40);
    expect(c.openCamp()).toBe(true);
    expect(c.redeemPet('pu-tong')).toBe(true);
    expect(c.getSnapshot().petMeta).toMatchObject({ activePetId: 'pu-tong', fragments: 0 });
    expect(c.getSnapshot().petMeta.ownedPetIds).toContain('pu-tong');
    expect(c.redeemPet('pu-tong')).toBe(false);
    expect(audio.cues.filter((entry) => entry.cue === 'pet.redeem')).toHaveLength(1);
    expect(c.campNext()).toBe(true);
    expect(c.getSnapshot()).toMatchObject({ level: 2, petCollectionMode: 'atlas', showPetCollection: false });
    expect(c.game.status).toBe('preview');
    expect(c.game.cards).toHaveLength(6);
    expect(c.getSnapshot().petMeta.activePetId).toBe('pu-tong');
    c.destroy();
  });

  it('锁关/选关/重试遵守进度，低分重玩不回退最佳且不重发首通', () => {
    const h = harness();
    const { controller: c } = h;
    finishPreview(h);
    winCurrent(h);
    const best = c.getSnapshot().finalScore;
    const record = c.getSnapshot().bestRecords[1];
    expect(c.chooseLevel(3)).toBe(false);
    expect(c.getSnapshot().level).toBe(1);
    expect(c.retry()).toBe(true);
    finishPreview(h);
    h.scheduler.advance(5000);
    mismatchOnce(h);
    h.scheduler.advance(700);
    winCurrent(h);
    expect(c.getSnapshot().finalScore).toBeLessThan(best);
    expect(c.getSnapshot().levelBestScores[1]).toBe(best);
    expect(c.getSnapshot().bestRecords[1]).toEqual(record);
    expect(c.getSnapshot().petMeta.fragments).toBe(40);
    expect(c.getSnapshot().roundReward.awardedFragments).toBe(0);
    expect(c.getSnapshot().progress.unlockedLevel).toBe(2);
    expect(c.openLevelSelect()).toBe(true);
    expect(c.dispatch({ type: 'level.select', level: 2 })).toBe(true);
    expect(c.getSnapshot().level).toBe(2);
    expect(c.getSnapshot().showLevelSelect).toBe(false);
    c.destroy();
  });

  it('坏档安全降级，L4/L5/L6 迁移旧最佳且 standard v1 只补写 v2 不删旧档', () => {
    const legacyEasy = { moves: 8, seconds: 20 };
    const legacyStandard = { moves: 9, seconds: 30 };
    const legacyHard = { moves: 12, seconds: 40 };
    const storage = new Map<string, unknown>([
      [CHALLENGE_PROGRESS_KEY, '{bad'],
      [CHALLENGE_LEVEL_BEST_SCORES_KEY, JSON.stringify({ 1: -5, 2: 200 })],
      [PET_META_STORAGE_KEY, JSON.stringify({ version: 99, fragments: 999 })],
      [bestScoreKey('easy'), legacyEasy],
      [LEGACY_BEST_SCORE_KEY, legacyStandard],
      [bestScoreKey('hard'), legacyHard],
    ]);
    const h = harness({ storage, autoStart: false });
    const state = h.controller.getSnapshot();
    expect(state.progress.unlockedLevel).toBe(1);
    expect(state.levelBestScores).toEqual({ 2: 200 });
    expect(state.petMeta.fragments).toBe(0);
    expect(state.bestRecords[4]).toEqual(legacyEasy);
    expect(state.bestRecords[5]).toEqual(legacyStandard);
    expect(state.bestRecords[6]).toEqual(legacyHard);
    expect(storage.get(bestScoreKey('standard'))).toEqual(legacyStandard);
    expect(storage.get(LEGACY_BEST_SCORE_KEY)).toEqual(legacyStandard);
    expect(h.scheduler.tasks.size).toBe(0);
    expect(h.controller.start()).toBe(true);
    expect(h.scheduler.tasks.size).toBeGreaterThan(0);
    h.controller.destroy();
  });
});

describe('GameController 存储失败与失败结算', () => {
  it('写盘失败不回滚内存解锁/最佳/奖励，重复结算和营地写失败也不重复发奖', () => {
    const values = new Map<string, unknown>();
    const errors: string[] = [];
    const storage: StoragePort = {
      get: (key) => values.get(key),
      set: () => { throw new Error('quota'); },
    };
    const h = harness({ storage: values, onStorageError: (key) => { errors.push(key); } });
    // 用失败端口替换 harness 默认 Map 行为，保留同一个可控时钟/音频。
    h.controller.destroy();
    const scheduler = new ControlledScheduler();
    const audio = new FakeAudio();
    const c = new GameController({
      storage, audio, scheduler, now: () => scheduler.now(), random: () => 0.42,
      onStorageError: (key) => { errors.push(key); },
    });
    const failing = { controller: c, scheduler, audio, storage: values };
    finishPreview(failing);
    winCurrent(failing);
    expect(c.getSnapshot().storageFailed).toBe(true);
    expect(c.getSnapshot().progress.unlockedLevel).toBe(2);
    expect(c.getSnapshot().petMeta.fragments).toBe(40);
    expect(c.getSnapshot().levelBestScores[1]).toBeGreaterThan(0);
    const errorCount = errors.length;
    expect(c.finishWin()).toBe(false);
    expect(errors).toHaveLength(errorCount);
    expect(c.openCamp()).toBe(true);
    expect(c.redeemPet('pu-tong')).toBe(true);
    expect(c.getSnapshot().petMeta.activePetId).toBe('pu-tong');
    expect(c.getSnapshot().petMeta.fragments).toBe(0);
    expect(c.nextLevel()).toBe(true);
    expect(c.getSnapshot().level).toBe(2);
    expect(values.size).toBe(0);
    c.destroy();
  });

  it('time/moves 失败只结算展示，不写奖励、最佳或进度，重复 finishLoss 无效', () => {
    const timeout = harness();
    finishPreview(timeout);
    timeout.scheduler.advance(30000);
    expect(timeout.controller.game).toMatchObject({ status: 'lost', failureReason: 'time' });
    expect(timeout.controller.getSnapshot()).toMatchObject({
      showLoss: true, finalScore: 0, settled: true,
    });
    expect(timeout.controller.getSnapshot().progress.unlockedLevel).toBe(1);
    expect(timeout.storage.size).toBe(0);
    expect(timeout.controller.finishLoss()).toBe(false);
    expect(timeout.controller.openCamp()).toBe(false);
    timeout.controller.destroy();

    const moves = harness();
    finishPreview(moves);
    for (let move = 1; move <= 6; move += 1) {
      mismatchOnce(moves);
      if (move < 6) moves.scheduler.advance(700);
    }
    expect(moves.controller.game).toMatchObject({ status: 'lost', failureReason: 'moves' });
    expect(moves.controller.getSnapshot().showLoss).toBe(true);
    expect(moves.storage.size).toBe(0);
    expect(moves.controller.retry()).toBe(true);
    expect(moves.controller.game.moves).toBe(0);
    moves.controller.destroy();
  });
});

describe('GameController 图鉴与营地守卫', () => {
  it('普通图鉴只读且不停表；伪造兑换/携带/营地 next 均不能越权', () => {
    const h = harness();
    const { controller: c } = h;
    expect(c.openCamp()).toBe(false);
    expect(c.redeemPet('pu-tong')).toBe(false);
    expect(c.openPetCollection()).toBe(true);
    expect(c.getSnapshot().petCollectionMode).toBe('readonly');
    const deadline = c.getSnapshot().round.previewEndsAt;
    h.scheduler.advance(1000);
    expect(c.getSnapshot().round.previewEndsAt).toBe(deadline);
    expect(c.redeemPet('pu-tong')).toBe(false);
    expect(c.equipPet('pu-tong')).toBe(false);
    expect(c.campNext()).toBe(false);
    expect(c.getSnapshot().petMeta.fragments).toBe(0);
    expect(c.closePetCollection()).toBe(true);
    expect(c.getSnapshot().showResult).toBe(false);
    finishPreview(h);
    winCurrent(h);
    expect(c.closeResult()).toBe(true);
    expect(c.openCamp()).toBe(false);
    expect(c.openPetCollection()).toBe(true);
    expect(c.equipPet('pu-tong')).toBe(false);
    expect(c.closePetCollection()).toBe(true);
    expect(c.getSnapshot().showResult).toBe(true);
    expect(c.openCamp()).toBe(true);
    const wonGame = c.game;
    const reward = c.getSnapshot().roundReward;
    expect(c.equipPet('not-owned')).toBe(false);
    expect(c.game).toEqual(wonGame);
    expect(c.getSnapshot().roundReward).toEqual(reward);
    c.destroy();
  });

  it('L10 胜后没有越界下一关，营地仍只允许已结算胜局', () => {
    const h = harness({ storage: unlockedStorage(10), initialLevel: 10 });
    expect(h.controller.getSnapshot().level).toBe(10);
    finishPreview(h);
    winCurrent(h);
    expect(h.controller.getSnapshot().roundReward.awardedFragments).toBe(130);
    expect(h.controller.nextLevel()).toBe(false);
    expect(h.controller.openCamp()).toBe(true);
    expect(h.controller.campNext()).toBe(false);
    expect(h.controller.getSnapshot().level).toBe(10);
    expect(h.controller.getSnapshot().progress.unlockedLevel).toBe(10);
    h.controller.destroy();
  });
});

describe('GameController 注入音频与生命周期', () => {
  for (const petId of ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai'] as const) {
    it(`${petId} 只在真实 casting/active 相位发出对应语义 cue`, () => {
      const h = harness({ storage: unlockedStorage(10, petId), petId, initialLevel: 6 });
      const { controller: c, audio } = h;
      finishPreview(h);
      c.tapCard(c.game.cards[0]!.id);
      expect(c.useSkill()).toBe(true);
      expect(audio.cues.filter((entry) => entry.cue === 'pet.cast')).toEqual([
        { cue: 'pet.cast', petId },
      ]);
      h.scheduler.advance(259);
      expect(audio.cues.some((entry) => entry.cue === 'pet.active')).toBe(false);
      h.scheduler.advance(1);
      expect(audio.cues.filter((entry) => entry.cue === 'pet.active')).toEqual([
        { cue: 'pet.active', petId },
      ]);
      h.scheduler.advance(940);
      expect(c.skillPhase).toBe('idle');
      expect(c.game.skillEffect).toBeNull();
      c.destroy();
    });
  }

  it('后台错过的 active 不补播，隐藏页旧回调无声；重复 onShow 不重复结算', () => {
    const h = harness({ storage: unlockedStorage(10, 'pu-tong'), petId: 'pu-tong', initialLevel: 6 });
    const { controller: c, audio } = h;
    finishPreview(h);
    c.tapCard(c.game.cards[0]!.id);
    c.useSkill();
    const staleActive = h.scheduler.latest(260);
    const staleResolve = h.scheduler.latest(1200);
    const unlocks = audio.calls.filter((call) => call === 'unlock').length;
    expect(c.hide()).toBe(true);
    h.scheduler.advance(500);
    h.scheduler.invoke(staleActive);
    h.scheduler.invoke(staleResolve);
    expect(audio.cues.some((entry) => entry.cue === 'pet.active')).toBe(false);
    expect(c.show()).toBe(true);
    expect(c.skillPhase).toBe('active');
    expect(audio.cues.some((entry) => entry.cue === 'pet.active')).toBe(false);
    expect(audio.calls.filter((call) => call === 'unlock')).toHaveLength(unlocks);
    h.scheduler.advance(700);
    expect(c.skillPhase).toBe('idle');
    c.destroy();
    expect(c.show()).toBe(false);
    expect(audio.destroyed).toBe(true);
  });

  it('手势解锁不伪造：autoStart/onShow 不解锁，设置与显式 intent 才解锁并播 ui.tap', () => {
    const h = harness({ autoStart: false });
    const { controller: c, audio } = h;
    expect(audio.unlocked).toBe(false);
    expect(c.show()).toBe(false);
    expect(audio.unlocked).toBe(false);
    expect(c.dispatch({ type: 'start' })).toBe(true);
    expect(audio.unlocked).toBe(true);
    expect(c.openAudioSettings()).toBe(true);
    expect(c.setAudioSetting('music', 'enabled', false)).toBe(true);
    expect(c.setAudioSetting('sfx', 'volume', 0.3)).toBe(true);
    expect(c.getAudioSettings().music.enabled).toBe(false);
    expect(c.getAudioSettings().sfx.volume).toBe(0.3);
    expect(c.dispatch({ type: 'audio.setting', channel: 'music', field: 'enabled', value: 1 })).toBe(false);
    expect(c.closeAudioSettings()).toBe(true);
    expect(audio.cues.filter((entry) => entry.cue === 'ui.tap').length).toBeGreaterThanOrEqual(4);
    const cueCount = audio.cues.length;
    c.hide();
    expect(c.tapCard('card-0')).toBe(false);
    expect(c.useSkill()).toBe(false);
    expect(audio.cues).toHaveLength(cueCount);
    expect(c.destroy()).toBe(true);
    expect(c.destroy()).toBe(false);
  });
});

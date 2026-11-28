import { describe, expect, it } from 'vitest';
import {
  CHALLENGE_BEST_RECORDS_KEY,
  GameController,
  type GameScheduler,
} from '../miniprogram/game/game-controller';
import {
  CHALLENGE_LEVEL_BEST_SCORES_KEY,
  CHALLENGE_PROGRESS_KEY,
  LEVEL_COUNT,
  serializeChallengeProgress,
  type LevelId,
} from '../miniprogram/utils/challenge';
import {
  PET_CATALOG,
  PET_META_STORAGE_KEY,
  applyLevelReward,
  createPetMeta,
  equipPet,
  parsePetMeta,
  redeemPet,
  serializePetMeta,
  type PetId,
} from '../miniprogram/utils/pets';
import { DEFAULT_AUDIO_SETTINGS, type SemanticAudioCue } from '../miniprogram/utils/audio';

// 旧 pages/index Page/WXML 已退役。本文件保留其中有独立价值的领域运行时回归，
// 统一驱动真实 GameController/RoundController；纯 Page 结构断言由 Canvas UI 测试取代。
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
  readonly cues: { cue: SemanticAudioCue; petId?: PetId }[] = [];
  settings = DEFAULT_AUDIO_SETTINGS;
  unlockFromUserGesture(): boolean { this.unlocked = true; return true; }
  playCue(cue: SemanticAudioCue, petId?: PetId): boolean { this.cues.push({ cue, petId }); return true; }
  startMusic(): boolean { return this.unlocked; }
  stop(): void {}
  pause(): void {}
  resume(): boolean { return true; }
  destroy(): void {}
  getSettings() { return this.settings; }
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

describe('迁移领域回归：首通、最佳奖励与存档幂等', () => {
  it('同分/低分不重发奖励，严格刷新历史最佳才额外发 10 并抬高奖励基准', () => {
    const h = harness();
    finishPreview(h);
    h.scheduler.advance(3000);
    winCurrent(h);
    const firstScore = h.controller.getSnapshot().petMeta.rewardBestScores[1]!;
    expect(firstScore).toBeLessThan(455);
    expect(h.controller.getSnapshot().petMeta.fragments).toBe(40);

    expect(h.controller.retry()).toBe(true);
    finishPreview(h);
    winCurrent(h);
    expect(h.controller.getSnapshot().roundReward).toMatchObject({
      firstClear: false,
      bestScoreRewarded: true,
      awardedFragments: 10,
    });
    expect(h.controller.getSnapshot().petMeta).toMatchObject({
      fragments: 50,
      firstClearClaimedLevels: [1],
      rewardBestScores: { 1: 455 },
    });

    for (const delay of [0, 4000]) {
      expect(h.controller.retry()).toBe(true);
      finishPreview(h);
      h.scheduler.advance(delay);
      winCurrent(h);
      expect(h.controller.getSnapshot().roundReward.awardedFragments).toBe(0);
      expect(h.controller.getSnapshot().petMeta.fragments).toBe(50);
      expect(h.controller.getSnapshot().petMeta.rewardBestScores[1]).toBe(455);
    }
    expect(h.storage.get(CHALLENGE_BEST_RECORDS_KEY)).toBeDefined();
    expect(h.storage.get(CHALLENGE_LEVEL_BEST_SCORES_KEY)).toBeDefined();
    h.controller.destroy();
  });

  it('纯首通到 L1/L3/L6 的碎片恰好依次结识三宠，无需刷新最佳奖励', () => {
    let meta = createPetMeta();
    const expectedAt = new Map<number, PetId>([[1, 'pu-tong'], [3, 'dou-hao-wei'], [6, 'tuan-yi-zai']]);
    for (let level = 1; level <= 6; level += 1) {
      const reward = applyLevelReward(meta, {
        won: true, level, finalScore: 100 + level, previousBest: null,
      });
      meta = reward.meta;
      expect(reward.awardedFragments).toBe(40 + 10 * (level - 1));
      const petId = expectedAt.get(level);
      if (petId !== undefined) {
        const redemption = redeemPet(meta, petId, level + 1);
        expect(redemption.ok).toBe(true);
        expect(redemption.reason).toBe('redeemed');
        expect(redemption.meta.fragments).toBe(0);
        expect(redemption.meta.activePetId).toBe(petId);
        meta = redemption.meta;
      }
    }
    expect(meta.ownedPetIds).toEqual(['pu-tong', 'dou-hao-wei', 'tuan-yi-zai']);
    expect(meta.firstClearClaimedLevels).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('迁移领域回归：营地三宠、恢复与守卫', () => {
  it('三宠经同一 GameController 兑换，逐只扣价并自动携带；重进控制器完整恢复', () => {
    const storage = unlockedStorage(7);
    storage.set(PET_META_STORAGE_KEY, serializePetMeta({
      ...createPetMeta(),
      fragments: 390,
      firstClearClaimedLevels: [1],
      rewardBestScores: { 1: 455 },
    }));
    const h = harness({ storage });
    finishPreview(h);
    winCurrent(h);
    expect(h.controller.openCamp()).toBe(true);
    const expectedBalances = [350, 240, 0];
    for (const [index, petId] of (['pu-tong', 'dou-hao-wei', 'tuan-yi-zai'] as const).entries()) {
      expect(h.controller.redeemPet(petId)).toBe(true);
      expect(h.controller.getSnapshot().petMeta.fragments).toBe(expectedBalances[index]);
      expect(h.controller.getSnapshot().petMeta.activePetId).toBe(petId);
      expect(h.controller.game.status).toBe('won');
      expect(h.controller.getSnapshot().petCollectionMode).toBe('camp');
      expect(h.controller.redeemPet(petId)).toBe(false);
      expect(h.controller.getSnapshot().petMeta.fragments).toBe(expectedBalances[index]);
    }
    const saved = storage.get(PET_META_STORAGE_KEY);
    expect(parsePetMeta(saved)).toMatchObject({
      fragments: 0,
      ownedPetIds: ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai'],
      activePetId: 'tuan-yi-zai',
    });
    h.controller.destroy();

    const reopened = harness({ storage, autoStart: false });
    expect(reopened.controller.getSnapshot().petMeta).toMatchObject({
      fragments: 0,
      ownedPetIds: ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai'],
      activePetId: 'tuan-yi-zai',
    });
    expect(reopened.scheduler.tasks.size).toBe(0);
    reopened.controller.destroy();
  });

  it('空宠物技能只打开只读图鉴；锁关不建局且弹层/本局预览保持不动', () => {
    const empty = harness();
    const before = empty.controller.game;
    expect(empty.controller.useSkill()).toBe(true);
    expect(empty.controller.getSnapshot()).toMatchObject({
      showPetCollection: true,
      petCollectionMode: 'readonly',
    });
    expect(empty.controller.game).toEqual(before);
    expect(empty.controller.getSnapshot().petMeta.fragments).toBe(0);
    expect(empty.controller.redeemPet('pu-tong')).toBe(false);
    expect(empty.controller.closePetCollection()).toBe(true);
    empty.controller.destroy();

    const locked = harness();
    locked.scheduler.advance(1600);
    expect(locked.controller.openLevelSelect()).toBe(true);
    const preview = locked.controller.game;
    const remaining = locked.controller.getSnapshot().round.previewRemainingSeconds;
    expect(locked.controller.chooseLevel(5)).toBe(false);
    expect(locked.controller.getSnapshot().showLevelSelect).toBe(true);
    expect(locked.controller.getSnapshot().level).toBe(1);
    expect(locked.controller.game).toEqual(preview);
    expect(locked.controller.getSnapshot().round.previewRemainingSeconds).toBe(remaining);
    locked.scheduler.advance(400);
    expect(locked.controller.game.status).toBe('playing');
    expect(locked.controller.getSnapshot().showLevelSelect).toBe(true);
    locked.controller.destroy();
  });

  it('失败局即使余额与拥有关系满足也拒绝兑换/携带，失败胜局均不被营地操作重开', () => {
    const storage = unlockedStorage(7, 'pu-tong');
    storage.set(PET_META_STORAGE_KEY, serializePetMeta({
      ...ownedMeta('pu-tong'),
      fragments: 1000,
    }));
    const h = harness({ storage });
    finishPreview(h);
    h.scheduler.advance(30000);
    expect(h.controller.game.status).toBe('lost');
    const lost = h.controller.game;
    expect(h.controller.openCamp()).toBe(false);
    expect(h.controller.redeemPet('dou-hao-wei')).toBe(false);
    expect(h.controller.equipPet('dou-hao-wei')).toBe(false);
    expect(h.controller.game).toEqual(lost);
    expect(h.controller.getSnapshot().showLoss).toBe(true);
    h.controller.destroy();
  });
});

describe('迁移领域回归：三宠技能不加步数且真实配对仍只计一步', () => {
  for (const [petId, kind] of [
    ['pu-tong', 'candidates'],
    ['dou-hao-wei', 'direction'],
    ['tuan-yi-zai', 'reveal'],
  ] as const) {
    it(`${petId}：首翻→技能→1200ms 收尾→再翻 partner，不加额外步数且连击为 1`, () => {
      const h = harness({ storage: unlockedStorage(10, petId), petId, initialLevel: 6 });
      finishPreview(h);
      const anchor = h.controller.game.cards[0]!;
      const partner = h.controller.game.cards.find(
        (card) => card.id !== anchor.id && card.symbol === anchor.symbol,
      )!;
      expect(h.controller.tapCard(anchor.id)).toBe(true);
      expect(h.controller.useSkill()).toBe(true);
      expect(h.controller.getSnapshot().round.skillPhase).toBe('casting');
      expect(h.controller.game.skillEffect?.kind).toBe(kind);
      expect(h.controller.game).toMatchObject({ moves: 0, currentStreak: 0, score: 0, resonanceEnergy: 0 });
      h.scheduler.advance(260);
      expect(h.controller.getSnapshot().round.skillPhase).toBe('active');
      h.scheduler.advance(940);
      expect(h.controller.getSnapshot().round.skillPhase).toBe('idle');
      expect(h.controller.game.skillEffect).toBeNull();
      expect(h.controller.game.selectedIds).toEqual([anchor.id]);
      expect(h.controller.game.cards.find((card) => card.id === partner.id)?.isFlipped).toBe(false);
      expect(h.controller.game).toMatchObject({ moves: 0, currentStreak: 0, score: 0 });

      expect(h.controller.tapCard(partner.id)).toBe(true);
      expect(h.controller.game.cards.find((card) => card.id === anchor.id)?.isMatched).toBe(true);
      expect(h.controller.game.cards.find((card) => card.id === partner.id)?.isMatched).toBe(true);
      expect(h.controller.game).toMatchObject({
        moves: 1,
        currentStreak: 1,
        score: 100,
        resonanceEnergy: 0,
        hintUsed: true,
      });
      h.controller.destroy();
    });
  }
});

describe('迁移领域回归：语义音频由真实事件差分驱动', () => {
  it('翻牌/失配/配对/单次 win 各就其位，重开旧失配回调无声', () => {
    const h = harness();
    finishPreview(h);
    mismatchOnce(h);
    expect(h.audio.cues.filter((entry) => entry.cue === 'card.flip')).toHaveLength(2);
    expect(h.audio.cues.filter((entry) => entry.cue === 'card.mismatch')).toHaveLength(1);
    expect(h.audio.cues.some((entry) => entry.cue === 'card.match')).toBe(false);
    const staleMismatch = h.scheduler.latest(700);
    expect(h.controller.retry()).toBe(true);
    const mismatchCount = h.audio.cues.filter((entry) => entry.cue === 'card.mismatch').length;
    h.scheduler.invoke(staleMismatch);
    expect(h.audio.cues.filter((entry) => entry.cue === 'card.mismatch')).toHaveLength(mismatchCount);

    finishPreview(h);
    winCurrent(h);
    expect(h.audio.cues.filter((entry) => entry.cue === 'card.match')).toHaveLength(2);
    expect(h.audio.cues.filter((entry) => entry.cue === 'level.win')).toHaveLength(1);
    expect(h.controller.finishWin()).toBe(false);
    expect(h.controller.onShow()).toBe(false);
    expect(h.audio.cues.filter((entry) => entry.cue === 'level.win')).toHaveLength(1);
    h.controller.destroy();
  });
});

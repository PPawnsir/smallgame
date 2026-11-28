import { describe, expect, it } from 'vitest';
import {
  MISMATCH_DELAY_MS,
  RoundController,
  type RoundEvent,
  type RoundScheduler,
} from '../../miniprogram/game/round-controller';
import { LEVEL_COUNT, type LevelId } from '../../miniprogram/utils/challenge';
import {
  PET_CATALOG,
  applyLevelReward,
  createPetMeta,
  equipPet,
  redeemPet,
  type PetId,
} from '../../miniprogram/utils/pets';

interface Task { id: number; at: number; delay: number; repeating: boolean }
class ControlledScheduler implements RoundScheduler {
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

function ownedMeta(petId: PetId) {
  let meta = createPetMeta();
  for (let level = 1; level <= LEVEL_COUNT; level += 1) {
    meta = applyLevelReward(meta, {
      won: true,
      level,
      finalScore: 500 + level,
      previousBest: null,
    }).meta;
  }
  for (const pet of PET_CATALOG) meta = redeemPet(meta, pet.id, LEVEL_COUNT).meta;
  return equipPet(meta, petId);
}

function harness(options: { level?: LevelId; petId?: PetId; autoStart?: boolean } = {}) {
  const scheduler = new ControlledScheduler();
  const events: RoundEvent[] = [];
  const round = new RoundController({
    level: options.level ?? 1,
    petMeta: options.petId === undefined ? createPetMeta() : ownedMeta(options.petId),
    scheduler,
    now: () => scheduler.now(),
    random: () => 0.42,
    autoStart: options.autoStart,
    onChange: (_snapshot, emitted) => { events.push(...emitted); },
  });
  return { scheduler, round, events };
}

function finishPreview(h: ReturnType<typeof harness>): void {
  h.scheduler.advance(h.round.getSnapshot().config.previewSeconds * 1000);
  expect(h.round.getSnapshot().game.status).toBe('playing');
}

function mismatchOnce(h: ReturnType<typeof harness>): void {
  const cards = h.round.getSnapshot().game.cards.filter((card) => !card.isMatched && !card.isFlipped);
  const first = cards[0]!;
  const second = cards.find((card) => card.symbol !== first.symbol)!;
  expect(h.round.tapCard(first.id)).toBe(true);
  expect(h.round.tapCard(second.id)).toBe(true);
}

describe('RoundController 双阶段绝对时钟', () => {
  it('preview/倒计时由真实时钟推进，后台旧回调无效且重复 show 只 reconciliation', () => {
    const h = harness();
    expect(h.round.getSnapshot().game.status).toBe('preview');
    expect(h.round.getSnapshot().game.cards.every((card) => card.isFlipped)).toBe(true);
    expect(h.round.getSnapshot().previewRemainingSeconds).toBe(2);
    h.scheduler.advance(1000);
    expect(h.round.getSnapshot().previewRemainingSeconds).toBe(1);
    const stalePreview = h.scheduler.latest(200);
    expect(h.round.hide()).toBe(true);
    h.scheduler.advance(10000);
    h.scheduler.invoke(stalePreview);
    expect(h.round.getSnapshot().game.status).toBe('preview');
    expect(h.round.getSnapshot().previewRemainingSeconds).toBe(1);

    expect(h.round.show()).toBe(true);
    expect(h.round.getSnapshot().game.status).toBe('playing');
    expect(h.round.getSnapshot().game.cards.every((card) => !card.isFlipped)).toBe(true);
    expect(h.round.getSnapshot().game.remainingSeconds).toBe(30);
    expect(h.round.getSnapshot().clockDeadlineAt).toBe(h.scheduler.now() + 30000);
    expect(h.round.show()).toBe(false);
    expect(h.round.getSnapshot().game.remainingSeconds).toBe(30);

    const staleClock = h.scheduler.latest(200);
    h.round.hide();
    h.scheduler.advance(31000);
    h.scheduler.invoke(staleClock);
    expect(h.round.getSnapshot().game.status).toBe('playing');
    h.round.show();
    expect(h.round.getSnapshot().game).toMatchObject({
      status: 'lost', failureReason: 'time', remainingSeconds: 0,
    });
    expect(h.round.getSnapshot().elapsedSeconds).toBe(30);
    expect(h.round.getDiagnostics().timers).toEqual([]);
    expect(h.events.filter((event) => event.type === 'level.lost')).toHaveLength(1);
    h.round.destroy();
  });

  it('点击先对表，截止后不能靠迟到的 interval 通关', () => {
    const h = harness();
    finishPreview(h);
    h.scheduler.advance(30000);
    const pair = h.round.getSnapshot().game.cards[0]!;
    expect(h.round.tapCard(pair.id)).toBe(false);
    expect(h.round.getSnapshot().game.status).toBe('lost');
    expect(h.round.getSnapshot().game.moves).toBe(0);
    h.round.destroy();
  });
});

describe('RoundController 翻牌与失配', () => {
  it('真实 selectCard/resolveMismatch 在 700ms 盖回，重开与销毁使旧回调失效', () => {
    const h = harness();
    finishPreview(h);
    mismatchOnce(h);
    expect(h.round.getSnapshot().game.selectedIds).toHaveLength(2);
    expect(h.events.some((event) => event.type === 'card.mismatch')).toBe(true);
    h.scheduler.advance(MISMATCH_DELAY_MS - 1);
    expect(h.round.getSnapshot().game.selectedIds).toHaveLength(2);
    h.scheduler.advance(1);
    expect(h.round.getSnapshot().game.selectedIds).toEqual([]);
    expect(h.round.getSnapshot().game.cards.every((card) => !card.isFlipped)).toBe(true);

    mismatchOnce(h);
    const stale = h.scheduler.latest(MISMATCH_DELAY_MS);
    h.round.restart();
    const fresh = h.round.getSnapshot().game;
    h.scheduler.invoke(stale);
    expect(h.round.getSnapshot().game).toEqual(fresh);
    expect(h.round.getSnapshot().game.status).toBe('preview');
    finishPreview(h);
    mismatchOnce(h);
    const beforeDestroy = h.round.getSnapshot().game;
    const staleDestroy = h.scheduler.latest(MISMATCH_DELAY_MS);
    expect(h.round.destroy()).toBe(true);
    expect(h.round.destroy()).toBe(false);
    h.scheduler.invoke(staleDestroy);
    expect(h.round.getSnapshot().game).toEqual(beforeDestroy);
    expect(h.scheduler.tasks.size).toBe(0);
  });

  it('限步耗尽保留终局失配反馈，胜利只发一次终局事件并清空计时器', () => {
    const loss = harness();
    finishPreview(loss);
    for (let move = 1; move <= 6; move += 1) {
      mismatchOnce(loss);
      expect(loss.round.getSnapshot().game.moves).toBe(move);
      if (move < 6) loss.scheduler.advance(MISMATCH_DELAY_MS);
    }
    expect(loss.round.getSnapshot().game).toMatchObject({
      status: 'lost', failureReason: 'moves', moves: 6,
    });
    expect(loss.round.getSnapshot().game.selectedIds).toHaveLength(2);
    expect(loss.round.getDiagnostics().timers).toEqual([]);
    loss.round.destroy();

    const win = harness();
    finishPreview(win);
    const groups = new Map<string, string[]>();
    for (const card of win.round.getSnapshot().game.cards) {
      const ids = groups.get(card.symbol) ?? [];
      ids.push(card.id);
      groups.set(card.symbol, ids);
    }
    for (const ids of groups.values()) {
      expect(win.round.tapCard(ids[0]!)).toBe(true);
      expect(win.round.tapCard(ids[1]!)).toBe(true);
    }
    expect(win.round.getSnapshot().game.status).toBe('won');
    expect(win.round.getSnapshot().game.moves).toBe(2);
    expect(win.events.filter((event) => event.type === 'level.won')).toHaveLength(1);
    expect(win.events.filter((event) => event.type === 'card.flip')).toHaveLength(4);
    expect(win.events.filter((event) => event.type === 'card.match')).toHaveLength(2);
    expect(win.round.getDiagnostics().timers).toEqual([]);
    win.round.destroy();
  });
});

describe('RoundController 三宠技能相位', () => {
  for (const [petId, kind] of [
    ['pu-tong', 'candidates'],
    ['dou-hao-wei', 'direction'],
    ['tuan-yi-zai', 'reveal'],
  ] as const) {
    it(`${petId} 复用真实技能并走 casting→active→resolve→idle`, () => {
      const h = harness({ level: 6, petId });
      finishPreview(h);
      expect(h.round.useSkill()).toBe(false);
      expect(h.round.tapCard(h.round.getSnapshot().game.cards[0]!.id)).toBe(true);
      expect(h.round.useSkill()).toBe(true);
      expect(h.round.getSnapshot().game.skillEffect?.kind).toBe(kind);
      expect(h.round.getSnapshot().game.resonanceEnergy).toBe(0);
      expect(h.round.getSnapshot().skillPhase).toBe('casting');
      h.scheduler.advance(259);
      expect(h.round.getSnapshot().skillPhase).toBe('casting');
      h.scheduler.advance(1);
      expect(h.round.getSnapshot().skillPhase).toBe('active');
      h.scheduler.advance(939);
      expect(h.round.getSnapshot().skillPhase).toBe('active');
      h.scheduler.advance(1);
      expect(h.round.getSnapshot().skillPhase).toBe('idle');
      expect(h.round.getSnapshot().game.skillEffect).toBeNull();
      expect(h.round.getSnapshot().game.hintIds).toEqual([]);
      expect(h.events.filter((event) => event.type === 'pet.cast')).toHaveLength(1);
      expect(h.events.filter((event) => event.type === 'pet.active')).toEqual([
        { type: 'pet.active', petId, audible: true },
      ]);
      h.round.destroy();
    });
  }

  it('技能重开/后台旧回调不污染新局，回前台不补播过期 active', () => {
    const h = harness({ level: 6, petId: 'pu-tong' });
    finishPreview(h);
    h.round.tapCard(h.round.getSnapshot().game.cards[0]!.id);
    h.round.useSkill();
    const staleCasting = h.scheduler.latest(260);
    const staleResolve = h.scheduler.latest(1200);
    h.round.restart();
    const fresh = h.round.getSnapshot().game;
    h.scheduler.invoke(staleCasting);
    h.scheduler.invoke(staleResolve);
    expect(h.round.getSnapshot().game).toEqual(fresh);
    expect(h.round.getSnapshot().skillPhase).toBe('idle');

    finishPreview(h);
    h.round.tapCard(h.round.getSnapshot().game.cards[0]!.id);
    h.round.useSkill();
    h.scheduler.advance(260);
    const activeCount = h.events.filter((event) => event.type === 'pet.active').length;
    const staleBackground = h.scheduler.latest(1200);
    h.round.hide();
    h.scheduler.advance(5000);
    h.scheduler.invoke(staleBackground);
    expect(h.round.getSnapshot().skillPhase).toBe('active');
    h.round.show();
    expect(h.round.getSnapshot().skillPhase).toBe('idle');
    expect(h.round.getSnapshot().game.skillEffect).toBeNull();
    expect(h.events.filter((event) => event.type === 'pet.active')).toHaveLength(activeCount);
    h.round.destroy();
  });

  it('后台错过 casting 只补 active 且 audible=false，错过 resolve 则直接清理', () => {
    const h = harness({ level: 6, petId: 'dou-hao-wei' });
    finishPreview(h);
    h.round.tapCard(h.round.getSnapshot().game.cards[0]!.id);
    h.round.useSkill();
    h.round.hide();
    h.scheduler.advance(500);
    h.round.show();
    expect(h.round.getSnapshot().skillPhase).toBe('active');
    expect(h.events[h.events.length - 1]).toEqual({ type: 'pet.active', petId: 'dou-hao-wei', audible: false });
    h.scheduler.advance(700);
    expect(h.round.getSnapshot().skillPhase).toBe('idle');
    h.round.destroy();
  });
});

describe('RoundController 快照与 intent 边界', () => {
  it('返回深冻结副本，autoStart=false 不挂 timer，销毁后 intent 无效', () => {
    const h = harness({ autoStart: false });
    expect(h.scheduler.tasks.size).toBe(0);
    expect(h.round.getSnapshot().started).toBe(false);
    const snapshot = h.round.getSnapshot();
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.game)).toBe(true);
    expect(Object.isFrozen(snapshot.game.cards)).toBe(true);
    expect(Object.isFrozen(snapshot.game.cards[0])).toBe(true);
    const mutable = snapshot.game.cards[0]! as { isFlipped: boolean };
    expect(() => { mutable.isFlipped = false; }).toThrow();
    expect(h.round.getSnapshot().game.cards[0]!.isFlipped).toBe(true);
    expect(h.round.dispatch({ type: 'tick' })).toBe(true);
    expect(h.round.getSnapshot().game.status).toBe('preview');
    expect(h.round.intent({ type: 'restart' })).toBe(true);
    expect(h.scheduler.tasks.size).toBeGreaterThan(0);
    expect(h.round.destroy()).toBe(true);
    expect(h.round.dispatch({ type: 'card.tap', id: 'card-0' })).toBe(false);
  });
});

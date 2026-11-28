import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCanvasLab } from './build.mjs';
import { GameController, CHALLENGE_BEST_RECORDS_KEY } from './game-controller.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const build = await buildCanvasLab();
const api = build.api;

function randomFor(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function createScheduler() {
  let now = 10000;
  let sequence = 0;
  const tasks = new Map();
  const callbacks = new Map();
  const add = (callback, delay, repeating) => {
    sequence += 1;
    const task = { id: sequence, at: now + Math.max(0, delay), delay: Math.max(0, delay), repeating };
    tasks.set(sequence, task);
    callbacks.set(sequence, callback);
    return sequence;
  };
  return {
    now: () => now,
    setTimeout: (callback, delay) => add(callback, delay, false),
    setInterval: (callback, delay) => add(callback, delay, true),
    clearTimeout: (id) => tasks.delete(id),
    clearInterval: (id) => tasks.delete(id),
    advance(ms) {
      const target = now + ms;
      while (true) {
        const next = [...tasks.values()]
          .filter((task) => task.at <= target)
          .sort((left, right) => left.at - right.at || left.id - right.id)[0];
        if (!next) break;
        now = next.at;
        if (next.repeating) next.at += next.delay;
        else tasks.delete(next.id);
        callbacks.get(next.id)?.();
      }
      now = target;
    },
    invoke(id) { callbacks.get(id)?.(); },
    pending: () => tasks.size,
    tasks,
  };
}

function createAudioPort() {
  return {
    unlocked: false, paused: false, destroyed: false,
    cues: [], calls: [],
    unlockFromUserGesture() { this.unlocked = true; this.calls.push('unlock'); return true; },
    startMusic() { this.calls.push('startMusic'); return this.unlocked && !this.paused; },
    stop() { this.calls.push('stop'); this.paused = false; },
    pause() { this.calls.push('pause'); this.paused = true; },
    resume() { this.calls.push('resume'); this.paused = false; return true; },
    playCue(cue, petId) { this.cues.push({ cue, petId }); return true; },
    destroy() { this.destroyed = true; this.calls.push('destroy'); },
    getSettings() { return api.audio.parseAudioSettings(null); },
  };
}

function harness(options = {}) {
  const scheduler = createScheduler();
  const audio = createAudioPort();
  const storage = options.storage ?? new Map();
  const controller = new GameController({
    runtime: api,
    random: options.random ?? randomFor(options.seed ?? 20261121),
    scheduler,
    now: scheduler.now,
    storage,
    audio,
    initialLevel: options.initialLevel,
    initialPet: options.initialPet,
    mode: options.mode,
    scene: options.scene,
    ambientMotion: options.ambientMotion,
    timeScale: options.timeScale,
    autoStart: options.autoStart,
    reducedMotion: options.reducedMotion,
  });
  return { controller, scheduler, audio, storage };
}

function finishPreview(h) {
  h.scheduler.advance(h.controller.config().previewSeconds * 1000);
  assert.equal(h.controller.game.status, 'playing');
}

function winCurrent(h) {
  const groups = new Map();
  for (const card of h.controller.game.cards) {
    if (!groups.has(card.symbol)) groups.set(card.symbol, []);
    groups.get(card.symbol).push(card.id);
  }
  for (const ids of groups.values()) {
    assert.equal(h.controller.tapCard(ids[0]), true);
    assert.equal(h.controller.tapCard(ids[1]), true);
  }
  assert.equal(h.controller.game.status, 'won');
}

function mismatchOnce(h) {
  const cards = h.controller.game.cards.filter((card) => !card.isMatched && !card.isFlipped);
  const first = cards[0];
  const second = cards.find((card) => card.symbol !== first.symbol);
  assert.ok(first && second);
  assert.equal(h.controller.tapCard(first.id), true);
  assert.equal(h.controller.tapCard(second.id), true);
}

function layoutFor(controller) {
  const config = controller.config();
  return api.mobileLayout.computeGameLayout({
    viewportWidth: 390, viewportHeight: 844, safeAreaTop: 47,
    rows: config.rows, columns: config.columns, fillAvailableHeight: true,
  });
}

test('真实 runtime 完整纵切：L1 预览胜利→最佳/奖励/解锁→营地兑换携带→L2', () => {
  const h = harness();
  const { controller: c, storage, audio } = h;
  assert.equal(c.game.status, 'preview');
  assert.equal(c.previewRemainingSeconds, 2);
  assert.equal(audio.unlocked, false, '建局不伪造用户手势');
  finishPreview(h);
  assert.equal(c.game.remainingSeconds, 30);
  winCurrent(h);
  const expectedScore = api.game.calculateFinalScore(c.game);
  assert.equal(c.finalScore, expectedScore);
  assert.equal(c.progress.unlockedLevel, 2);
  assert.equal(c.levelBestScores[1], expectedScore);
  assert.deepEqual(c.bestRecords[1], { moves: 2, seconds: 0 });
  assert.equal(c.petMeta.fragments, 40);
  assert.deepEqual(c.petMeta.firstClearClaimedLevels, [1]);
  assert.equal(c.roundReward.firstClear, true);
  assert.equal(c.roundReward.awardedFragments, 40);
  assert.equal(c.showResult, true);
  assert.equal(c.settled, true);
  assert.deepEqual(JSON.parse(storage.get(api.challenge.CHALLENGE_PROGRESS_KEY)), { unlockedLevel: 2 });
  assert.equal(JSON.parse(storage.get(api.challenge.CHALLENGE_LEVEL_BEST_SCORES_KEY))['1'], expectedScore);
  assert.deepEqual(storage.get(CHALLENGE_BEST_RECORDS_KEY)['1'], { moves: 2, seconds: 0 });
  assert.equal(c.finishWin(), false, '重复结算不重复发奖/解锁');
  assert.equal(c.petMeta.fragments, 40);
  assert.ok(audio.cues.some((entry) => entry.cue === 'level.win'));

  const resultVm = c.getViewModel(layoutFor(c));
  assert.equal(resultVm.result.visible, true);
  assert.equal(resultVm.result.won, true);
  assert.equal(resultVm.result.finalScore, expectedScore);
  assert.equal(resultVm.levelSelect.levels[1].locked, false);
  assert.equal(resultVm.board.cards.length, 4);
  assert.equal(c.openCamp(), true);
  assert.equal(c.petCollectionMode, 'camp');
  assert.equal(c.getViewModel(layoutFor(c)).petCamp.reward.summaryText, '本局奖励：首通 +40 记忆碎片');
  assert.equal(c.redeemPet('pu-tong'), true);
  assert.equal(c.petMeta.activePetId, 'pu-tong');
  assert.ok(c.petMeta.ownedPetIds.includes('pu-tong'));
  assert.equal(c.petMeta.fragments, 0);
  assert.equal(c.redeemPet('pu-tong'), false, '重复拥有不扣款');
  assert.equal(c.petMeta.fragments, 0);
  assert.equal(c.campNext(), true);
  assert.equal(c.level, 2);
  assert.equal(c.game.status, 'preview');
  assert.equal(c.game.cards.length, 6);
  assert.equal(c.petMeta.activePetId, 'pu-tong', '下一关沿用营地携带');
  assert.equal(c.showPetCollection, false);
  c.destroy();
});

test('重玩低分不回退最佳、不重复首通奖励；重试和逐关选关遵守锁关', () => {
  const h = harness();
  finishPreview(h);
  winCurrent(h);
  const best = h.controller.finalScore;
  const bestRecord = h.controller.bestRecords[1];
  assert.equal(h.controller.chooseLevel(3), false, '未解锁关不能建局');
  assert.equal(h.controller.level, 1);
  assert.equal(h.controller.retry(), true);
  finishPreview(h);
  h.scheduler.advance(5000);
  mismatchOnce(h);
  h.scheduler.advance(700);
  winCurrent(h);
  assert.ok(h.controller.finalScore < best);
  assert.equal(h.controller.levelBestScores[1], best);
  assert.deepEqual(h.controller.bestRecords[1], bestRecord);
  assert.equal(h.controller.petMeta.fragments, 40);
  assert.equal(h.controller.roundReward.awardedFragments, 0);
  assert.equal(h.controller.roundReward.firstClear, false);
  assert.equal(h.controller.progress.unlockedLevel, 2);
  h.controller.openLevelSelect();
  assert.equal(h.controller.chooseLevel(2), true);
  assert.equal(h.controller.level, 2);
  assert.equal(h.controller.showLevelSelect, false);
  assert.equal(h.controller.game.status, 'preview');
  h.controller.destroy();
});

test('time 失败：后台冻结回调且按绝对截止时刻对表，失败不写奖励/最佳/解锁', () => {
  const h = harness();
  const { controller: c, scheduler } = h;
  scheduler.advance(1000);
  assert.equal(c.previewRemainingSeconds, 1);
  const stalePreview = c.timers.get('preview').id;
  assert.equal(c.hide(), true);
  scheduler.advance(10000);
  assert.equal(c.game.status, 'preview', '后台旧 preview 回调不得推进状态');
  assert.equal(c.previewRemainingSeconds, 1);
  scheduler.invoke(stalePreview);
  assert.equal(c.game.status, 'preview');
  assert.equal(c.show(), true);
  assert.equal(c.game.status, 'playing', '回前台先补完预览，再从同一时刻起算关卡计时');
  assert.equal(c.game.remainingSeconds, 30);
  assert.equal(c.hide(), true);
  scheduler.advance(31000);
  assert.equal(c.game.status, 'playing');
  assert.equal(c.show(), true);
  assert.equal(c.game.status, 'lost');
  assert.equal(c.game.failureReason, 'time');
  assert.equal(c.game.remainingSeconds, 0);
  assert.equal(c.showResult, true);
  assert.equal(c.progress.unlockedLevel, 1);
  assert.deepEqual(c.levelBestScores, {});
  assert.equal(c.petMeta.fragments, 0);
  assert.equal(c.getDiagnostics().timers.length, 0);
  assert.equal(c.finishLoss(), false);
  assert.equal(c.retry(), true);
  assert.equal(c.game.status, 'preview');
  c.destroy();
});

test('moves 失败：每次失配都由真实 resolver 盖回，限步耗尽只展示失败', () => {
  const h = harness();
  const { controller: c, scheduler, audio } = h;
  finishPreview(h);
  for (let move = 1; move <= 6; move += 1) {
    mismatchOnce(h);
    assert.equal(c.game.moves, move);
    if (move < 6) {
      assert.equal(c.game.selectedIds.length, 2);
      scheduler.advance(700);
      assert.equal(c.game.selectedIds.length, 0);
      assert.ok(c.game.cards.every((card) => !card.isFlipped));
    }
  }
  assert.equal(c.game.status, 'lost');
  assert.equal(c.game.failureReason, 'moves');
  assert.equal(c.game.selectedIds.length, 2, '终局保留失配反馈，不伪造额外配对');
  assert.equal(c.showResult, true);
  assert.equal(c.finalScore, 0);
  assert.equal(c.progress.unlockedLevel, 1);
  assert.equal(c.petMeta.fragments, 0);
  assert.ok(audio.cues.filter((entry) => entry.cue === 'card.mismatch').length >= 6);
  assert.equal(c.getDiagnostics().timers.length, 0);
  const vm = c.getViewModel(layoutFor(c));
  assert.equal(vm.result.won, false);
  assert.equal(vm.result.title, '步数用完啦');
  assert.equal(c.retry(), true);
  assert.equal(c.game.moves, 0);
  c.destroy();
});

test('失配待翻回时重开/卸载使旧回调失效，后台到点回前台只结算一次', () => {
  const h = harness();
  const { controller: c, scheduler } = h;
  finishPreview(h);
  mismatchOnce(h);
  const stale = c.timers.get('mismatch').id;
  assert.equal(c.hide(), true);
  scheduler.advance(5000);
  assert.equal(c.game.selectedIds.length, 2);
  scheduler.invoke(stale);
  assert.equal(c.game.selectedIds.length, 2);
  c.show();
  assert.equal(c.game.selectedIds.length, 0);
  mismatchOnce(h);
  const staleAfterRestart = c.timers.get('mismatch').id;
  c.retry();
  const freshGame = c.game;
  scheduler.invoke(staleAfterRestart);
  assert.equal(c.game, freshGame);
  assert.equal(c.game.status, 'preview');
  mismatchOnceAfterPreview(h);
  const beforeDestroy = c.game;
  c.destroy();
  assert.equal(c.destroy(), false);
  assert.equal(h.audio.destroyed, true);
  assert.equal(scheduler.pending(), 0);
  assert.equal(c.game, beforeDestroy);
  c.destroy();
});

function mismatchOnceAfterPreview(h) {
  finishPreview(h);
  mismatchOnce(h);
}

function ownedMeta(petId) {
  let meta = api.pets.createPetMeta();
  for (let level = 1; level <= 10; level += 1) {
    meta = api.pets.applyLevelReward(meta, {
      won: true, level, finalScore: 500 + level, previousBest: null,
    }).meta;
  }
  for (const pet of api.pets.PET_CATALOG) {
    const redeemed = api.pets.redeemPet(meta, pet.id, 10);
    assert.equal(redeemed.ok, true);
    meta = redeemed.meta;
  }
  return api.pets.equipPet(meta, petId);
}

function petHarness(petId) {
  const storage = new Map();
  storage.set(api.challenge.CHALLENGE_PROGRESS_KEY, api.challenge.serializeChallengeProgress({ unlockedLevel: 10 }));
  storage.set(api.pets.PET_META_STORAGE_KEY, api.pets.serializePetMeta(ownedMeta(petId)));
  return harness({ storage, initialLevel: 6, seed: 20261122 });
}

test('三宠真实技能 casting→active→resolve、相位 cue 与减少动态共享 VM', async (t) => {
  const expectations = [
    ['pu-tong', 'candidates'], ['dou-hao-wei', 'direction'], ['tuan-yi-zai', 'reveal'],
  ];
  for (const [petId, kind] of expectations) {
    await t.test(`${petId}/${kind}`, () => {
      const h = petHarness(petId);
      const { controller: c, scheduler, audio } = h;
      finishPreview(h);
      assert.equal(c.setReducedMotion(true), true);
      assert.equal(c.tapCard(c.game.cards[0].id), true);
      assert.equal(c.useSkill(), true);
      assert.equal(c.game.skillEffect.kind, kind);
      assert.equal(c.skillPhase, 'casting');
      assert.equal(audio.cues.at(-1).cue, 'pet.cast');
      assert.equal(audio.cues.at(-1).petId, petId);
      scheduler.advance(259);
      assert.equal(c.skillPhase, 'casting');
      scheduler.advance(1);
      assert.equal(c.skillPhase, 'active');
      assert.equal(audio.cues.at(-1).cue, 'pet.active');
      assert.equal(audio.cues.at(-1).petId, petId);
      const vm = c.getViewModel(layoutFor(c));
      assert.equal(vm.reducedMotion, true);
      assert.equal(vm.skill.phase, 'active');
      assert.notEqual(vm.skill.staticFallback.boardTheme, 'none');
      assert.equal(vm.board.skill.kind, kind);
      scheduler.advance(939);
      assert.equal(c.skillPhase, 'active');
      scheduler.advance(1);
      assert.equal(c.skillPhase, 'idle');
      assert.equal(c.game.skillEffect, null);
      assert.deepEqual(c.game.hintIds, []);
      assert.equal(c.getDiagnostics().timers.includes('casting'), false);
      assert.equal(c.getDiagnostics().timers.includes('skillResolve'), false);
      c.destroy();
    });
  }
});

test('技能重开/后台无旧 active/resolve 回调，回前台不补播过期 active SFX', () => {
  const h = petHarness('pu-tong');
  const { controller: c, scheduler, audio } = h;
  finishPreview(h);
  c.tapCard(c.game.cards[0].id);
  c.useSkill();
  const staleCasting = c.timers.get('casting').id;
  const staleResolve = c.timers.get('skillResolve').id;
  c.retry();
  const fresh = c.game;
  scheduler.invoke(staleCasting);
  scheduler.invoke(staleResolve);
  assert.equal(c.game, fresh);
  assert.equal(c.skillPhase, 'idle');
  assert.equal(audio.cues.filter((entry) => entry.cue === 'pet.active').length, 0);

  finishPreview(h);
  c.tapCard(c.game.cards[0].id);
  c.useSkill();
  scheduler.advance(260);
  assert.equal(c.skillPhase, 'active');
  assert.equal(audio.cues.filter((entry) => entry.cue === 'pet.active').length, 1);
  const staleBackground = c.timers.get('skillResolve').id;
  c.hide();
  scheduler.advance(5000);
  assert.equal(c.skillPhase, 'active');
  scheduler.invoke(staleBackground);
  assert.equal(c.game.skillEffect.kind, 'candidates');
  c.show();
  assert.equal(c.skillPhase, 'idle');
  assert.equal(c.game.skillEffect, null);
  assert.equal(audio.cues.filter((entry) => entry.cue === 'pet.active').length, 1);
  c.destroy();
});

test('后台错过 casting 时只补 active 相位不补音效，resolve 截止后则直接清理', () => {
  const first = petHarness('dou-hao-wei');
  finishPreview(first);
  first.controller.tapCard(first.controller.game.cards[0].id);
  first.controller.useSkill();
  first.controller.hide();
  first.scheduler.advance(500);
  first.controller.show();
  assert.equal(first.controller.skillPhase, 'active');
  assert.equal(first.audio.cues.filter((entry) => entry.cue === 'pet.active').length, 0);
  first.scheduler.advance(700);
  assert.equal(first.controller.skillPhase, 'idle');
  first.controller.destroy();

  const second = petHarness('tuan-yi-zai');
  finishPreview(second);
  second.controller.tapCard(second.controller.game.cards[0].id);
  second.controller.useSkill();
  second.controller.hide();
  second.scheduler.advance(1300);
  second.controller.show();
  assert.equal(second.controller.skillPhase, 'idle');
  assert.equal(second.controller.game.skillEffect, null);
  assert.equal(second.audio.cues.filter((entry) => entry.cue === 'pet.active').length, 0);
  second.controller.destroy();
});

test('营地 equipPet 只换携带与音频世代，不重开胜局、不重复结算奖励', () => {
  const storage = new Map();
  let meta = ownedMeta('dou-hao-wei');
  storage.set(api.pets.PET_META_STORAGE_KEY, api.pets.serializePetMeta(meta));
  const h = harness({ storage });
  const { controller: c } = h;
  finishPreview(h);
  winCurrent(h);
  const wonGame = c.game;
  const reward = c.roundReward;
  const fragments = c.petMeta.fragments;
  c.openCamp();
  assert.equal(c.equipPet('pu-tong'), true);
  assert.equal(c.petMeta.activePetId, 'pu-tong');
  assert.equal(c.game, wonGame);
  assert.equal(c.game.status, 'won');
  assert.equal(c.roundReward, reward);
  assert.equal(c.petMeta.fragments, fragments);
  assert.equal(c.settled, true);
  assert.equal(c.petCollectionMode, 'camp');
  const epoch = c.epoch;
  c.openPetCollection();
  assert.equal(c.equipPet('dou-hao-wei'), false, '只读图鉴不得换宠');
  assert.equal(c.epoch, epoch);
  c.destroy();
});

test('控制器无平台全局依赖，autoStart=false 可显式启动，坏存档安全回新档', () => {
  const source = readFileSync(path.join(root, 'game-controller.mjs'), 'utf8');
  assert.doesNotMatch(source, /\b(?:wx|document|window|localStorage|HTMLAudioElement)\b/);
  assert.throws(() => new GameController({ runtime: {} }), /real compiled/);
  const storage = new Map([
    [api.challenge.CHALLENGE_PROGRESS_KEY, '{bad'],
    [api.challenge.CHALLENGE_LEVEL_BEST_SCORES_KEY, JSON.stringify({ 1: -5, 2: 200 })],
    [api.pets.PET_META_STORAGE_KEY, JSON.stringify({ version: 99, fragments: 999 })],
  ]);
  const h = harness({ storage, autoStart: false });
  assert.equal(h.controller.progress.unlockedLevel, 1);
  assert.deepEqual(h.controller.levelBestScores, { 2: 200 });
  assert.equal(h.controller.petMeta.fragments, 0);
  assert.equal(h.controller.game.status, 'preview');
  assert.equal(h.scheduler.pending(), 0);
  assert.equal(h.controller.start(), true);
  assert.equal(h.controller.game.status, 'preview');
  assert.ok(h.scheduler.pending() > 0);
  const diagnostics = h.controller.getDiagnostics();
  assert.deepEqual(diagnostics.timers, ['preview']);
  assert.equal(diagnostics.reducedMotion, false);
  h.controller.destroy();
  assert.equal(h.scheduler.pending(), 0);
});

test('自由演示 fixture：三宠真实首翻+能量技能，换宠清 phase/effect/timer/audio 且不写生产存档', () => {
  const storage = new Map([
    [api.challenge.CHALLENGE_PROGRESS_KEY, api.challenge.serializeChallengeProgress({ unlockedLevel: 2 })],
  ]);
  const h = harness({ mode: 'free', storage });
  const { controller: c, scheduler, audio } = h;
  assert.equal(c.mode, 'free');
  assert.equal(c.petMeta.ownedPetIds.length, 3);
  assert.equal(c.petMeta.activePetId, 'pu-tong');
  assert.equal(c.progress.unlockedLevel, 10, '实验室 fixture 仅内存全关开放');
  const beforeStorage = [...storage.entries()];
  const expected = new Map([['pu-tong', 'candidates'], ['dou-hao-wei', 'direction'], ['tuan-yi-zai', 'reveal']]);
  for (const [petId, kind] of expected) {
    if (c.petMeta.activePetId !== petId) assert.equal(c.switchPet(petId), true);
    finishPreview(h);
    assert.equal(c.game.resonanceEnergy, 1, '每个换宠新局都从真实初始能量开始');
    assert.equal(c.tapCard(c.game.cards[0].id), true, '技能前必须真实首翻');
    assert.equal(c.usePetSkill(), true);
    assert.equal(c.game.skillEffect.kind, kind);
    assert.equal(c.game.resonanceEnergy, 0);
    assert.equal(c.skillPhase, 'casting');
    const stale = c.timers.get('skillResolve')?.id;
    const nextPet = petId === 'pu-tong' ? 'dou-hao-wei' : petId === 'dou-hao-wei' ? 'tuan-yi-zai' : 'pu-tong';
    assert.equal(c.switchPet(nextPet), true);
    assert.equal(c.game.status, 'preview');
    assert.equal(c.skillPhase, 'idle');
    assert.equal(c.game.skillEffect, null);
    assert.equal(c.game.selectedIds.length, 0);
    if (stale !== undefined) scheduler.invoke(stale);
    assert.equal(c.game.skillEffect, null, '旧技能回调不得污染新宠');
  }
  assert.ok(audio.calls.includes('stop'), '换宠清理旧音频');
  assert.deepEqual([...storage.entries()], beforeStorage, '自由演示不写生产 key');
  c.destroy();
});

test('模式隔离：自由胜负不改真实进度，切回真实关卡保留营地/解锁规则', () => {
  const storage = new Map();
  const real = harness({ storage });
  finishPreview(real);
  winCurrent(real);
  assert.equal(real.controller.progress.unlockedLevel, 2);
  const realMeta = real.controller.petMeta;
  const realBest = real.controller.levelBestScores;
  assert.equal(real.controller.setMode('free'), true);
  assert.equal(real.controller.petMeta.ownedPetIds.length, 3);
  finishPreview(real);
  winCurrent(real);
  assert.equal(real.controller.progress.unlockedLevel, 10);
  assert.equal(real.controller.setMode('real'), true);
  assert.equal(real.controller.progress.unlockedLevel, 2);
  assert.deepEqual(real.controller.levelBestScores, realBest);
  assert.deepEqual(real.controller.petMeta, realMeta);
  assert.equal(real.controller.chooseLevel(3), false, '真实锁关不被自由模式打开');
  real.controller.destroy();
});

test('场景切换与播放暂停/速度仍走原规则时钟', () => {
  const h = harness({ mode: 'free' });
  const { controller: c, scheduler } = h;
  assert.equal(c.setScene('mint-forest'), true);
  assert.equal(c.scene, 'mint-forest');
  finishPreview(h);
  const remaining = c.game.remainingSeconds;
  assert.equal(c.pause(), true);
  const frozenNow = c.now();
  scheduler.advance(5000);
  assert.equal(c.now(), frozenNow);
  assert.equal(c.game.remainingSeconds, remaining);
  assert.equal(c.tapCard(c.game.cards[0].id), false, '暂停锁盘');
  assert.equal(c.play(), true);
  assert.equal(c.setSpeed(2), true);
  assert.equal(c.timeScale, 2);
  assert.equal(c.tapCard(c.game.cards[0].id), true);
  c.destroy();
});

test('ambientMotion 是独立可恢复状态，减少动态不伪造开关变化', () => {
  const h = harness({ mode: 'free', ambientMotion: false });
  const { controller: c } = h;
  assert.equal(c.getState().ambientMotion, false);
  assert.equal(c.setAmbientMotion(true), true);
  assert.equal(c.getState().ambientMotion, true);
  assert.equal(c.setAmbientMotion(true), false, '同值幂等');
  assert.equal(c.setReducedMotion(true), true);
  assert.equal(c.getState().ambientMotion, true, 'reducedMotion 由帧层硬短路，不改写用户开关');
  assert.equal(c.hide(), true);
  assert.equal(c.show(), true);
  assert.equal(c.getState().ambientMotion, true);
  c.destroy();
});

test('resolve 先发出可观察相位再回落 idle；结算弹层可关闭', () => {
  const h = harness({ mode: 'free' });
  const { controller: c, scheduler } = h;
  finishPreview(h);
  assert.equal(c.tapCard(c.game.cards[0].id), true);
  assert.equal(c.usePetSkill(), true);
  const phases = [];
  c.subscribe((state) => phases.push({ phase: state.skillPhase, effect: state.game.skillEffect }));
  const presentation = api.skillPresentation.getSkillPresentation(c.petMeta.activePetId, 'casting');
  scheduler.advance(presentation.resolveAfterMs + 10);
  const distinctPhases = phases.map((entry) => entry.phase).filter((phase, index, all) => index === 0 || phase !== all[index - 1]);
  assert.deepEqual(distinctPhases, ['active', 'resolve', 'idle']);
  assert.equal(phases.find((entry) => entry.phase === 'resolve').effect, null,
    'resolve 通知时真实 effect 已清理，下一拍才回落 idle');
  assert.equal(c.game.skillEffect, null);
  assert.equal(c.retry(), true, '结算弹层测试使用干净新局，避免技能首翻残留');
  finishPreview(h);
  winCurrent(h);
  assert.equal(c.showResult, true);
  assert.equal(c.closeResult(), true);
  assert.equal(c.showResult, false);
  assert.equal(c.closeResult(), false);
  c.destroy();
});



import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCanvasLab } from './build.mjs';
import { BrowserAudio } from './browser-audio.mjs';
import { GameController } from './game-controller.mjs';

const build = await buildCanvasLab();
const api = build.api;

class FakeAudioElement {
  constructor(factory) {
    this.factory = factory;
    this.autoplay = true;
    this.preload = '';
    this.loop = false;
    this.src = '';
    this.volume = 1;
    this.currentTime = 0;
    this.paused = true;
    this.playCalls = 0;
    this.pauseCalls = 0;
    this.loadCalls = 0;
    this.removedAttributes = [];
    this.listeners = new Map();
  }

  addEventListener(name, listener) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set());
    this.listeners.get(name).add(listener);
  }

  removeEventListener(name, listener) {
    this.listeners.get(name)?.delete(listener);
  }

  play() {
    this.playCalls += 1;
    if (this.factory.throwOnPlay) throw new Error('fake play rejected');
    this.paused = false;
    this.factory.playedSources.push(this.src);
    return Promise.resolve();
  }

  pause() {
    this.pauseCalls += 1;
    this.paused = true;
  }

  load() {
    this.loadCalls += 1;
  }

  removeAttribute(name) {
    this.removedAttributes.push(name);
    if (name === 'src') this.src = '';
  }

  emit(name) {
    for (const listener of [...(this.listeners.get(name) ?? [])]) listener();
  }

  listenerCount() {
    return [...this.listeners.values()].reduce((sum, listeners) => sum + listeners.size, 0);
  }
}

function harness(options = {}) {
  const factory = {
    instances: [],
    playedSources: [],
    throwOnPlay: false,
    createAudio() {
      const element = new FakeAudioElement(factory);
      factory.instances.push(element);
      return element;
    },
  };
  let now = 1000;
  const storage = options.storage ?? new Map();
  const audio = new BrowserAudio({
    runtime: api,
    sources: build.audio.uris,
    createAudio: factory.createAudio,
    storage,
    now: () => now,
    ...options,
  });
  return {
    audio, factory, storage,
    advance(ms) { now += ms; },
    bgm() { return factory.instances.find((element) => element.loop); },
    sfx() { return factory.instances.filter((element) => !element.loop); },
  };
}

test('生产清单精确 13 条，13 个内嵌源与候选 15 条严格隔离', () => {
  assert.deepEqual(api.audioManifest.AUDIO_ASSET_IDS, [
    'bgm-floating-morning', 'ui-tap', 'card-flip', 'match', 'mismatch', 'win', 'redeem',
    'putong-cast', 'putong-active', 'douhaowei-cast', 'douhaowei-active',
    'tuanyizai-cast', 'tuanyizai-active',
  ]);
  assert.equal(Object.keys(build.audio.uris).length, 13);
  assert.ok(!api.audioManifest.AUDIO_ASSET_IDS.includes('bgm-forest-memory'));
  assert.ok(!api.audioManifest.AUDIO_ASSET_IDS.includes('bgm-starlit-echo'));
  for (const id of api.audioManifest.AUDIO_ASSET_IDS) {
    assert.match(build.audio.uris[id], /^data:audio\/mpeg;base64,/);
  }
  assert.throws(() => new BrowserAudio({ runtime: {}, createAudio: () => ({}) }), /real compiled/);
});

test('首次真实手势前零实例零播放，旧 SFX 不补播，BGM 只建一个实例', () => {
  const h = harness();
  assert.equal(h.factory.instances.length, 0);
  assert.equal(h.audio.playCue('ui.tap'), false);
  assert.equal(h.audio.startMusic(), false);
  assert.equal(h.audio.resume(), false);
  assert.equal(h.factory.instances.length, 0);
  assert.equal(h.audio.unlockFromUserGesture(), true);
  assert.equal(h.factory.instances.length, 1, '首次手势只创建 BGM，不补播此前的 ui.tap');
  assert.equal(h.bgm().src, build.audio.uris['bgm-floating-morning']);
  assert.equal(h.bgm().autoplay, false);
  assert.equal(h.bgm().loop, true);
  assert.equal(h.bgm().volume, 0.45);
  assert.equal(h.bgm().playCalls, 1);
  h.audio.unlockFromUserGesture();
  assert.equal(h.factory.instances.length, 1);
  assert.equal(h.bgm().playCalls, 1);
  assert.equal(h.audio.playCue('ui.tap'), true);
  assert.equal(h.factory.instances.length, 2);
  assert.equal(h.sfx()[0].src, build.audio.uris['ui-tap']);
  assert.equal(h.sfx()[0].loop, false);
  h.audio.destroy();
});

test('6 基础语义 + 三宠 cast/active 共 12 SFX，加 BGM 覆盖全部 13 资产', () => {
  const h = harness({ sameCueDedupMs: 0 });
  h.audio.setMusicEnabled(false);
  assert.equal(h.audio.unlockFromUserGesture(), true);
  assert.equal(h.factory.instances.length, 0, '音乐关闭时首次手势不创建 BGM');
  const played = [];
  const play = (cue, petId) => {
    const asset = api.audio.resolveAudioCue(cue, petId);
    assert.ok(asset, `${cue}/${petId} 必须由真实 resolver 解析`);
    assert.equal(h.audio.playCue(cue, petId), true, `${cue}/${petId}`);
    const element = h.sfx()[0];
    assert.equal(element.src, build.audio.uris[asset.id]);
    assert.equal(element.volume, 0.8);
    played.push(asset.id);
    element.emit('ended');
  };
  for (const cue of ['ui.tap', 'card.flip', 'card.match', 'card.mismatch', 'level.win', 'pet.redeem']) play(cue);
  for (const petId of ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai']) {
    play('pet.cast', petId);
    play('pet.active', petId);
  }
  assert.equal(played.length, 12);
  assert.equal(new Set(played).size, 12);
  assert.deepEqual(new Set([...played, 'bgm-floating-morning']), new Set(api.audioManifest.AUDIO_ASSET_IDS));
  assert.equal(h.factory.instances.length, 1, 'ended 后复用同一个 SFX 实例');
  assert.equal(h.audio.playCue('pet.cast'), false, '宠物 cue 缺 petId 不播放');
  h.audio.destroy();
});

test('并发池上限、最旧槽回收、活跃/时间窗去重与实例诊断', () => {
  const h = harness({ maxConcurrentSfx: 2, sameCueDedupMs: 90 });
  h.audio.unlockFromUserGesture();
  assert.equal(h.audio.playCue('ui.tap'), true);
  assert.equal(h.audio.playCue('ui.tap'), false, '同资产活跃期去重');
  h.advance(10);
  assert.equal(h.audio.playCue('card.flip'), true);
  h.advance(10);
  assert.equal(h.audio.playCue('card.match'), true, '满载回收最旧槽');
  assert.equal(h.sfx().length, 2);
  assert.equal(h.factory.instances.length, 3, '1 BGM + 2 SFX 封顶');
  const diagnostics = h.audio.getDiagnostics();
  assert.equal(diagnostics.activeSfx, 2);
  assert.equal(diagnostics.sfxInstances, 2);
  assert.equal(diagnostics.stolenSlots, 1);
  assert.equal(diagnostics.productionAssetCount, 13);
  assert.equal(diagnostics.instances.length, 3);
  const flip = h.sfx().find((element) => element.src === build.audio.uris['card-flip']);
  flip.emit('ended');
  assert.equal(h.audio.playCue('card.flip'), false, '结束后 90ms 内仍去重');
  h.advance(91);
  assert.equal(h.audio.playCue('card.flip'), true);
  assert.equal(h.sfx().length, 2, '复用池实例不扩容');
  assert.deepEqual(h.audio.getInstanceDiagnostics(), h.audio.getDiagnostics());
  h.audio.destroy();
});

test('音乐/音效设置独立持久化，关闭频道只停止本频道', () => {
  const storage = new Map();
  const h = harness({ storage });
  h.audio.setMusicVolume(0.2);
  h.audio.setSfxVolume(0.3);
  h.audio.unlockFromUserGesture();
  h.audio.playCue('ui.tap');
  assert.equal(h.bgm().volume, 0.2);
  assert.equal(h.sfx()[0].volume, 0.3);
  h.audio.setMusicVolume(0.6);
  h.audio.setSfxVolume(0.55);
  assert.equal(h.bgm().volume, 0.6);
  assert.equal(h.sfx()[0].volume, 0.55);
  const bgmPauses = h.bgm().pauseCalls;
  h.audio.setSfxEnabled(false);
  assert.equal(h.sfx()[0].pauseCalls, 1);
  assert.equal(h.sfx()[0].currentTime, 0);
  assert.equal(h.bgm().pauseCalls, bgmPauses, '关闭 SFX 不影响 BGM');
  assert.equal(h.audio.playCue('card.flip'), false);
  h.audio.setMusicEnabled(false);
  assert.equal(h.bgm().pauseCalls, bgmPauses + 1);
  h.audio.setMusicEnabled(true);
  assert.equal(h.bgm().playCalls, 2);
  const stored = JSON.parse(storage.get(api.audio.AUDIO_SETTINGS_STORAGE_KEY));
  assert.deepEqual(stored, {
    version: 1, music: { enabled: true, volume: 0.6 }, sfx: { enabled: false, volume: 0.55 },
  });
  const restored = harness({ storage });
  assert.deepEqual(restored.audio.getSettings(), stored);
  restored.audio.unlockFromUserGesture();
  assert.equal(restored.audio.playCue('level.win'), false);
  h.audio.destroy();
  restored.audio.destroy();
});

test('pause/resume 恢复当前实例；stop 清旧 SFX；destroy 释放监听和 src 且幂等', () => {
  const h = harness();
  h.audio.unlockFromUserGesture();
  h.audio.playCue('ui.tap');
  const bgm = h.bgm();
  const sfx = h.sfx()[0];
  assert.equal(h.audio.pause(), true);
  assert.equal(bgm.pauseCalls, 1);
  assert.equal(sfx.pauseCalls, 1);
  assert.equal(h.audio.playCue('card.flip'), false);
  assert.equal(h.audio.resume(), true);
  assert.equal(bgm.playCalls, 2);
  assert.equal(sfx.playCalls, 2);
  assert.equal(h.audio.resume(), false);
  h.audio.stop();
  assert.equal(bgm.pauseCalls, 2);
  assert.equal(sfx.pauseCalls, 2);
  assert.equal(bgm.currentTime, 0);
  assert.equal(sfx.currentTime, 0);
  assert.equal(h.audio.getDiagnostics().activeSfx, 0, 'stop 后没有可恢复旧 SFX');
  assert.equal(h.audio.startMusic(), true);
  assert.equal(bgm.playCalls, 3);
  h.audio.playCue('card.flip');
  const created = h.factory.instances.length;
  h.audio.destroy();
  assert.equal(h.audio.getDiagnostics().destroyed, true);
  assert.equal(h.audio.getDiagnostics().destroyedInstances, created);
  for (const element of h.factory.instances) {
    assert.equal(element.listenerCount(), 0);
    assert.equal(element.src, '');
    assert.ok(element.loadCalls >= 1);
    assert.equal(element.paused, true);
  }
  h.audio.destroy();
  assert.equal(h.audio.getDiagnostics().destroyedInstances, created);
  assert.equal(h.audio.playCue('level.win'), false);
  assert.equal(h.audio.unlockFromUserGesture(), false);
  assert.equal(h.factory.instances.length, created);
});

test('控制器 + BrowserAudio 真实组合：L1 胜利 cue→营地 redeem→L2，共享同一手势门槛', () => {
  const h = harness({ maxConcurrentSfx: 4 });
  let sequence = 0;
  const callbacks = new Map();
  const scheduler = {
    setTimeout(callback) { sequence += 1; callbacks.set(sequence, callback); return sequence; },
    setInterval(callback) { sequence += 1; callbacks.set(sequence, callback); return sequence; },
    clearTimeout(id) { callbacks.delete(id); },
    clearInterval(id) { callbacks.delete(id); },
  };
  const controller = new GameController({
    runtime: api, audio: h.audio, scheduler, now: () => 1000,
    random: () => 0.25, storage: new Map(), autoStart: false,
  });
  assert.equal(h.factory.instances.length, 0);
  assert.equal(controller.start(), true);
  assert.equal(h.audio.getDiagnostics().unlocked, true);
  assert.ok(h.factory.instances.length >= 1);
  assert.equal(controller.finishPreview(), true);
  const groups = new Map();
  for (const card of controller.game.cards) {
    if (!groups.has(card.symbol)) groups.set(card.symbol, []);
    groups.get(card.symbol).push(card.id);
  }
  for (const ids of groups.values()) {
    controller.tapCard(ids[0]);
    controller.tapCard(ids[1]);
  }
  assert.equal(controller.game.status, 'won');
  assert.ok(h.factory.playedSources.includes(build.audio.uris.win), '真实 level.win 语义进入 HTMLAudioElement');
  assert.equal(controller.openCamp(), true);
  assert.equal(controller.redeemPet('pu-tong'), true);
  assert.ok(h.factory.playedSources.includes(build.audio.uris.redeem));
  assert.equal(controller.campNext(), true);
  assert.equal(controller.level, 2);
  assert.equal(controller.game.status, 'preview');
  assert.equal(controller.petMeta.activePetId, 'pu-tong');
  controller.destroy();
  assert.equal(h.audio.getDiagnostics().destroyed, true);
  assert.equal(callbacks.size, 0);
});

test('同步 play 异常不中断业务，失败槽可复用并计入诊断', () => {
  const h = harness();
  h.audio.unlockFromUserGesture();
  h.factory.throwOnPlay = true;
  assert.equal(h.audio.playCue('ui.tap'), false);
  assert.equal(h.audio.getDiagnostics().activeSfx, 0);
  assert.equal(h.audio.getDiagnostics().playFailures, 1);
  h.factory.throwOnPlay = false;
  assert.equal(h.audio.playCue('card.flip'), true);
  assert.equal(h.sfx().length, 1, '失败后复用已有槽');
  h.audio.destroy();
});


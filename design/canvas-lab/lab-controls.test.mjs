// lab-controls.test.mjs：确定性实验室（replay.mjs）与诊断面板（lab-controls.mjs）。
// 覆盖：坏 JSON 拒绝、同录制双跑指纹一致、逐帧不偷跑、暂停不推进、
// 重放不重复结算奖励、旧 RAF/timer 失效，以及面板挂载/实时诊断/统一清时间轴。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCanvasLab } from './build.mjs';
import {
  LabHarness, ReplayRunner, RecordingFormatError, parseRecording,
  RECORDING_SCHEMA, FRAME_MS, INTENT_TYPES,
} from './replay.mjs';
import { LabControls, LAB_VIEWPORT_PRESETS, LAB_DPR_PRESETS } from './lab-controls.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const build = await buildCanvasLab();
const api = build.api;

// ---------- fake DOM / fake RAF ----------

function createFakeElement(tag = 'div', id = null) {
  const el = {
    tagName: String(tag).toUpperCase(),
    id,
    children: [],
    textContent: '',
    className: '',
    dataset: {},
    listeners: {},
    attrs: {},
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    addEventListener(type, fn) {
      (this.listeners[type] ??= []).push(fn);
    },
    removeEventListener(type, fn) {
      const list = this.listeners[type];
      if (list) {
        const index = list.indexOf(fn);
        if (index >= 0) list.splice(index, 1);
      }
    },
    setAttribute(key, value) {
      this.attrs[key] = String(value);
      if (key === 'id') this.id = String(value);
    },
  };
  return el;
}

function createFakeDocument() {
  const byId = new Map();
  const labRoot = createFakeElement('div', 'lab-controls');
  byId.set('lab-controls', labRoot);
  return {
    createElement: (tag) => createFakeElement(tag),
    getElementById: (id) => byId.get(id) ?? null,
    body: createFakeElement('body'),
    register: (el) => byId.set(el.id, el),
  };
}

function findElements(node, predicate) {
  const found = [];
  const walk = (el) => {
    if (predicate(el)) found.push(el);
    for (const child of el.children ?? []) walk(child);
  };
  if (node) walk(node);
  return found;
}

function buttons(root, action) {
  return findElements(root, (el) => el.dataset?.action === action);
}

function stat(root, key) {
  return findElements(root, (el) => el.dataset?.stat === key)[0];
}

function click(el) {
  for (const fn of el.listeners.click ?? []) fn();
}

function createFakeRAF() {
  let next = 1;
  const pending = new Map();
  const every = new Map();
  return {
    requestFrame: (callback) => {
      const id = next;
      next += 1;
      pending.set(id, callback);
      every.set(id, callback);
      return id;
    },
    cancelFrame: (id) => pending.delete(id),
    pendingIds: () => [...pending.keys()],
    pendingCount: () => pending.size,
    fireNext: (timestamp) => {
      const [id] = [...pending.keys()];
      if (id === undefined) return false;
      pending.delete(id);
      every.get(id)(timestamp);
      return true;
    },
    invokeRaw: (id, timestamp) => {
      const callback = every.get(id);
      if (callback === undefined) return false;
      callback(timestamp);
      return true;
    },
  };
}

// ---------- play helpers ----------

function stepUntilPlaying(lab, limit = 400) {
  let frames = 0;
  while (lab.controller.game.status === 'preview' && frames < limit) {
    lab.stepFrame(1);
    frames += 1;
  }
  assert.equal(lab.controller.game.status, 'playing');
  return frames;
}

function symbolGroups(lab) {
  const groups = new Map();
  for (const card of lab.controller.game.cards) {
    if (!groups.has(card.symbol)) groups.set(card.symbol, []);
    groups.get(card.symbol).push(card.id);
  }
  return [...groups.values()];
}

function playWin(lab) {
  stepUntilPlaying(lab);
  for (const ids of symbolGroups(lab)) {
    assert.equal(lab.dispatch('tapCard', { cardId: ids[0] }).ok, true);
    assert.equal(lab.dispatch('tapCard', { cardId: ids[1] }).ok, true);
  }
  assert.equal(lab.controller.game.status, 'won');
}

function recordWinPlay({ seed = 20261121 } = {}) {
  const lab = new LabHarness({ runtime: api, seed });
  lab.startRecording();
  playWin(lab);
  return lab;
}

function mismatchOnce(lab) {
  const cards = lab.controller.game.cards.filter((card) => !card.isMatched && !card.isFlipped);
  const first = cards[0];
  const second = cards.find((card) => card.symbol !== first.symbol);
  assert.ok(first && second);
  lab.dispatch('tapCard', { cardId: first.id });
  lab.dispatch('tapCard', { cardId: second.id });
}

function createControls(lab, overrides = {}) {
  const doc = createFakeDocument();
  const raf = createFakeRAF();
  const controls = new LabControls({
    lab,
    document: doc,
    requestFrame: raf.requestFrame,
    cancelFrame: raf.cancelFrame,
    ...overrides,
  });
  return { controls, doc, raf };
}

// ---------- replay.mjs：录制格式与坏 JSON 拒绝 ----------

test('坏 JSON/坏录制一律拒绝（schema/seed/level/pet/viewport/dpr/timeScale/events）', () => {
  const lab = recordWinPlay();
  const recording = lab.stopRecording();
  assert.equal(recording.schema, RECORDING_SCHEMA);
  assert.equal(recording.pet, null);
  assert.equal(recording.events.length, 4);
  assert.ok(INTENT_TYPES.includes('tapCard'));
  assert.deepEqual(parseRecording(recording), recording);
  assert.deepEqual(parseRecording(JSON.stringify(recording)), recording);
  assert.match(lab.fingerprint(), /^fnv1a32:[0-9a-f]{8}$/);

  const rejects = (value, pattern) => assert.throws(
    () => parseRecording(value),
    (error) => error instanceof RecordingFormatError && pattern.test(error.message),
  );
  rejects('{bad json', /JSON 解析失败/);
  rejects('null', /须为 JSON 对象/);
  rejects('[]', /须为 JSON 对象/);
  rejects(42, /须为 JSON 对象/);
  rejects(JSON.stringify({ ...recording, schema: 'memory-match.canvas-lab.replay.v2' }), /schema 不符/);
  rejects(JSON.stringify({ ...recording, seed: -1 }), /seed/);
  rejects(JSON.stringify({ ...recording, seed: 1.5 }), /seed/);
  rejects(JSON.stringify({ ...recording, level: 0 }), /level/);
  rejects(JSON.stringify({ ...recording, pet: 7 }), /pet/);
  rejects(JSON.stringify({ ...recording, viewport: { width: 0, height: 844 } }), /viewport/);
  rejects(JSON.stringify({ ...recording, dpr: 0 }), /dpr/);
  rejects(JSON.stringify({ ...recording, timeScale: -1 }), /timeScale/);
  rejects(JSON.stringify({ ...recording, events: 'nope' }), /events 须为数组/);
  rejects(JSON.stringify({ ...recording, unknownKey: 1 }), /未知字段：unknownKey/);
  const missing = { ...recording };
  delete missing.dpr;
  rejects(JSON.stringify(missing), /缺字段：dpr/);
  rejects(JSON.stringify({ ...recording, events: [...recording.events, { at: 4000, type: 'cheat' }] }), /意图类型未知/);
  rejects(JSON.stringify({ ...recording, events: [...recording.events, { at: -1, type: 'retry' }] }), /at 须为非负/);
  rejects(JSON.stringify({ ...recording, events: [...recording.events, { at: 5, type: 'retry' }] }), /非降序/);
  rejects(JSON.stringify({ ...recording, events: [...recording.events, { at: 4000, type: 'tapCard' }] }), /cardId 非法/);
  rejects(JSON.stringify({ ...recording, events: [...recording.events, { at: 4000, type: 'retry', extra: 1 }] }), /未知字段/);
});

// ---------- 确定性：同录制双跑指纹一致 ----------

test('同录制双跑指纹一致（含录制侧检查点与帧数）', () => {
  const labA = new LabHarness({ runtime: api, seed: 77 });
  const labB = new LabHarness({ runtime: api, seed: 77 });
  assert.deepEqual(
    labA.controller.game.cards.map((card) => card.symbol),
    labB.controller.game.cards.map((card) => card.symbol),
    '固定 seed 生成同一副牌',
  );

  const lab = recordWinPlay();
  const recording = lab.stopRecording();
  const first = new ReplayRunner({ runtime: api, recording }).run();
  const second = new ReplayRunner({ runtime: api, recording }).run();
  assert.equal(first.fingerprint, second.fingerprint, '同录制双跑终态指纹一致');
  assert.deepEqual(first.checkpoints, second.checkpoints);
  assert.deepEqual(first.checkpoints, lab.checkpoints, '回放逐检查点复现录制侧指纹');
  assert.equal(first.dispatched, recording.events.length);
  assert.equal(first.harness.controller.game.status, 'won');
  assert.equal(first.harness.controller.settled, true);
  assert.equal(first.frames, lab.clock.frameTimestamps.length);
  assert.match(first.fingerprint, /^fnv1a32:[0-9a-f]{8}$/);

  // 导出→导入 roundtrip 后仍一致
  const roundtrip = new ReplayRunner({ runtime: api, recording: lab.exportRecording() }).run();
  assert.equal(roundtrip.fingerprint, first.fingerprint);
});

// ---------- 逐帧不偷跑 ----------

test('逐帧推进不偷跑：步长精确、700ms 失配不提前、事件不提前派发', () => {
  const lab = new LabHarness({ runtime: api, seed: 20261121 });
  const before = lab.clock.now();
  lab.stepFrame(1);
  assert.ok(Math.abs(lab.clock.now() - before - FRAME_MS) < 1e-9);
  lab.stepFrame(3);
  assert.ok(Math.abs(lab.clock.now() - before - 4 * FRAME_MS) < 1e-9);
  assert.equal(lab.clock.frameTimestamps.length, 4);

  stepUntilPlaying(lab);
  mismatchOnce(lab);
  assert.equal(lab.controller.game.selectedIds.length, 2);
  lab.stepFrame(40); // ~666.7ms < 700ms
  assert.equal(lab.controller.game.selectedIds.length, 2, '700ms 失配定时器不得提前翻回');
  lab.stepFrame(5); // 至 ~750ms
  assert.equal(lab.controller.game.selectedIds.length, 0, '到点后翻回一次');
  assert.ok(lab.controller.game.cards.every((card) => !card.isFlipped));

  const firstCardId = new LabHarness({ runtime: api, seed: 20261121 }).controller.game.cards[0].id;
  const recording = parseRecording({
    schema: RECORDING_SCHEMA,
    seed: 20261121,
    level: 1,
    pet: null,
    viewport: { width: 390, height: 844 },
    dpr: 2,
    timeScale: 1,
    events: [{ at: 2500, type: 'tapCard', cardId: firstCardId }],
  });
  const early = new ReplayRunner({ runtime: api, recording }).run({ frameLimit: 149 }); // ~2483ms
  assert.equal(early.dispatched, 0, 'at=2500 的事件在 149 帧内不得派发');
  assert.equal(early.harness.controller.game.moves, 0);
  assert.equal(early.frames, 149);
  const full = new ReplayRunner({ runtime: api, recording }).run();
  assert.equal(full.dispatched, 1);
  assert.deepEqual(full.harness.controller.game.selectedIds, [firstCardId], '到点后事件恰好派发一次');
  assert.equal(full.harness.controller.game.moves, 0, '单次 tap 不计整对 moves');
});

// ---------- 重放不重复结算奖励 ----------

test('重放不重复结算奖励：同录制重放共享存档，奖励/解锁只结算一次', () => {
  const lab = recordWinPlay();
  const recording = lab.stopRecording();
  const storage = new Map();
  const first = new ReplayRunner({ runtime: api, recording, storage }).run();
  const c1 = first.harness.controller;
  assert.equal(c1.game.status, 'won');
  assert.equal(c1.settled, true);
  assert.equal(c1.petMeta.fragments, 40);
  assert.equal(c1.roundReward.firstClear, true);
  assert.equal(c1.progress.unlockedLevel, 2);
  assert.equal(c1.finishWin(), false, '单局内重复结算被 settled 拦截');

  const second = new ReplayRunner({ runtime: api, recording, storage }).run();
  const c2 = second.harness.controller;
  assert.equal(c2.game.status, 'won');
  assert.equal(c2.settled, true);
  assert.equal(c2.roundReward.awardedFragments, 0, '重放不重复发首通奖励');
  assert.equal(c2.roundReward.firstClear, false);
  assert.equal(c2.roundReward.bestScoreRewarded, false, '同分不重复发最佳奖励');
  assert.equal(c2.petMeta.fragments, 40);
  assert.equal(c2.progress.unlockedLevel, 2);
  assert.equal(c2.finalScore, c1.finalScore);
});

// ---------- 暂停不推进 ----------

test('暂停不推进：RAF 心跳照旧但虚拟时钟与游戏状态冻结', () => {
  const lab = new LabHarness({ runtime: api, seed: 20261121 });
  const { controls, raf } = createControls(lab);
  controls.start();
  assert.ok(raf.fireNext(0));
  assert.ok(raf.fireNext(1500));
  // RAF 心跳按整帧量化推进：1500ms 实际落 89 帧（虚拟时间 = 89 × FRAME_MS）。
  assert.equal(lab.clock.frameTimestamps.length, 89);
  assert.ok(Math.abs(lab.clock.now() - 89 * FRAME_MS) < 1e-6);
  assert.equal(lab.controller.game.status, 'preview');
  assert.equal(lab.controller.previewRemainingSeconds, 1);

  controls.setPaused(true);
  const frozen = lab.clock.now();
  const frozenPreview = lab.controller.previewRemainingSeconds;
  assert.ok(raf.fireNext(2000));
  assert.ok(raf.fireNext(2600));
  assert.equal(lab.clock.now(), frozen, '暂停期间虚拟时钟不动');
  assert.equal(lab.controller.previewRemainingSeconds, frozenPreview);
  assert.equal(lab.controller.game.status, 'preview');
  assert.equal(controls.frameSamples.length, 0);

  controls.setPaused(false);
  assert.ok(raf.fireNext(3000)); // ~1900ms：仍在预览
  assert.ok(raf.fireNext(3400)); // ~2300ms：预览结束
  assert.equal(lab.controller.game.status, 'playing');
  assert.ok(controls.eventLog.some((entry) => entry.text.includes('preview → playing')));
  controls.destroy();
  assert.equal(raf.pendingCount(), 0);
});

// ---------- 旧 RAF/timer 失效 ----------

test('旧 timer 失效：重开后旧回调不得推进新时间轴', () => {
  const lab = new LabHarness({ runtime: api, seed: 20261121 });
  stepUntilPlaying(lab);
  mismatchOnce(lab);
  const staleMismatch = lab.controller.timers.get('mismatch').id;
  const staleCountdown = lab.controller.timers.get('countdown').id;
  assert.ok(lab.clock.pending() > 0);

  assert.equal(lab.dispatch('retry').ok, true);
  const freshGame = lab.controller.game;
  assert.equal(lab.controller.game.status, 'preview');
  assert.equal(lab.clock.invoke(staleMismatch), true, '旧 mismatch 回调仍可被强行触发');
  assert.equal(lab.clock.invoke(staleCountdown), true, '旧 countdown 回调仍可被强行触发');
  assert.equal(lab.controller.game, freshGame, 'epoch 守卫使旧回调零副作用');
  assert.equal(lab.controller.game.status, 'preview');
  assert.equal(lab.controller.game.selectedIds.length, 0);
  assert.equal(lab.controller.game.moves, 0);
});

test('旧 RAF 失效：重开清旧时间轴并作废在途回调', () => {
  const lab = new LabHarness({ runtime: api, seed: 20261121 });
  const { controls, raf, doc } = createControls(lab);
  controls.start();
  assert.ok(raf.fireNext(0));
  controls.observeFrameSample({ timestamp: 1, durationMs: 8 });
  controls.observeFrameSample({ timestamp: 2, durationMs: 12 });
  assert.ok(raf.fireNext(100));
  assert.equal(controls.frameSamples.length, 2);
  const pendingId = raf.pendingIds()[0];
  assert.notEqual(pendingId, undefined);
  const before = lab.clock.now();

  click(buttons(doc.getElementById('lab-controls'), 'restart')[0]);
  assert.equal(controls.timelineGeneration, 1, '重开统一清旧时间轴');
  assert.equal(controls.frameSamples.length, 0);
  assert.equal(controls.eventLog.length, 1);
  assert.match(controls.eventLog[0].text, /时间轴已重置（重开/);
  assert.equal(lab.controller.game.status, 'preview');
  assert.equal(raf.pendingCount(), 1, '旧 RAF 已取消并重新武装');
  const newPending = raf.pendingIds()[0];
  assert.notEqual(newPending, pendingId);

  assert.ok(raf.invokeRaw(pendingId, before + 500));
  assert.equal(lab.clock.now(), before, '旧 RAF 回调不得推进虚拟时钟');
  controls.destroy();
  assert.equal(raf.pendingCount(), 0);
});

// ---------- 面板：挂载、实时诊断、预设与导出 ----------

test('面板挂载 id=lab-controls 并实时展示 phase/RAF/帧耗时/音频/资源失败', () => {
  const lab = new LabHarness({ runtime: api, seed: 20261121 });
  let rafActive = true;
  let audioInstances = 3;
  const { controls, doc } = createControls(lab, {
    diagnostics: {
      getActiveRAF: () => rafActive,
      getAudioInstances: () => audioInstances,
    },
  });
  const panel = doc.getElementById('lab-controls');
  assert.ok(panel.children.length > 0);
  assert.equal(stat(panel, 'phase').textContent, '阶段：preview');
  assert.equal(stat(panel, 'raf').textContent, 'activeRAF：on');
  assert.equal(stat(panel, 'audio').textContent, '音频实例：3');

  controls.observeFrameSample({ timestamp: 1, durationMs: 100 });
  for (let index = 0; index < 19; index += 1) {
    controls.observeFrameSample({ timestamp: 2 + index, durationMs: 5 });
  }
  const frameText = stat(panel, 'frame').textContent;
  assert.match(frameText, /最近 5\.0ms/);
  assert.match(frameText, /P95 5\.0ms/);
  assert.match(frameText, /最大 100\.0ms/);
  assert.match(frameText, /20 帧/);

  rafActive = false;
  audioInstances = 1;
  controls.render();
  assert.equal(stat(panel, 'raf').textContent, 'activeRAF：off');
  assert.equal(stat(panel, 'audio').textContent, '音频实例：1');

  controls.observeResourceFailure({ source: 'pet/pu-tong.png' });
  assert.match(stat(panel, 'failures').textContent, /资源失败：1/);
  assert.ok(controls.eventLog.some((entry) => entry.text.includes('pu-tong.png')));

  const framesBefore = lab.clock.frameTimestamps.length;
  click(buttons(panel, 'step')[0]);
  assert.equal(lab.clock.frameTimestamps.length, framesBefore + 1);
  controls.destroy();
});

test('视口/DPR 预设与诊断导出', () => {
  const lab = new LabHarness({ runtime: api, seed: 20261121 });
  const exports = [];
  const { controls, doc } = createControls(lab, {
    onExport: (kind, payload) => exports.push({ kind, payload }),
  });
  const panel = doc.getElementById('lab-controls');
  const presetButtons = buttons(panel, 'viewport');
  assert.equal(presetButtons.length, LAB_VIEWPORT_PRESETS.length);
  click(presetButtons[1]);
  assert.deepEqual(lab.viewport, {
    width: LAB_VIEWPORT_PRESETS[1].width,
    height: LAB_VIEWPORT_PRESETS[1].height,
  });
  assert.equal(lab.dpr, LAB_VIEWPORT_PRESETS[1].dpr);

  const dprButtons = buttons(panel, 'dpr');
  assert.equal(dprButtons.length, LAB_DPR_PRESETS.length);
  click(dprButtons[2]);
  assert.equal(lab.dpr, 3);
  assert.deepEqual(lab.viewport, {
    width: LAB_VIEWPORT_PRESETS[1].width,
    height: LAB_VIEWPORT_PRESETS[1].height,
  });

  const diagnostics = JSON.parse(controls.exportDiagnostics());
  assert.equal(diagnostics.schema, 'memory-match.canvas-lab.diagnostics.v1');
  assert.equal(diagnostics.phase, 'preview');
  assert.equal(diagnostics.timelineGeneration, 0);
  assert.ok(Array.isArray(diagnostics.events) && diagnostics.events.length > 0);

  click(buttons(panel, 'export-diagnostics')[0]);
  assert.equal(exports.length, 1);
  assert.equal(exports[0].kind, 'diagnostics');
  assert.equal(JSON.parse(exports[0].payload).schema, 'memory-match.canvas-lab.diagnostics.v1');
  controls.destroy();
});

// ---------- 面板：录制/导出/导入/回放校验闭环 ----------

test('录制→回放校验→导出→导入→再校验闭环：指纹一致', () => {
  const lab = new LabHarness({ runtime: api, seed: 20261121 });
  const exports = [];
  const { controls, doc } = createControls(lab, {
    onExport: (kind, payload) => exports.push({ kind, payload }),
  });
  const panel = doc.getElementById('lab-controls');

  click(buttons(panel, 'record')[0]);
  assert.equal(lab.isRecording(), true);
  playWin(lab);
  click(buttons(panel, 'record')[0]);
  assert.equal(lab.isRecording(), false);
  assert.ok(controls.lastRecording);
  assert.equal(controls.lastRecording.events.length, 4);

  click(buttons(panel, 'verify')[0]);
  assert.equal(controls.lastReplayResult.ok, true, '录制侧基线 + 双跑一致');
  assert.ok(controls.eventLog.some((entry) => entry.text.includes('回放校验通过')));

  click(buttons(panel, 'export-recording')[0]);
  assert.equal(exports.length, 1);
  assert.equal(exports[0].kind, 'recording');
  const roundtrip = parseRecording(exports[0].payload);
  assert.deepEqual(roundtrip, controls.lastRecording);

  const bad = controls.importRecording('{"schema":"nope"}');
  assert.equal(bad.ok, false);
  assert.ok(controls.eventLog.some((entry) => entry.text.includes('导入录制被拒绝')));

  const imported = controls.importRecording(exports[0].payload);
  assert.equal(imported.ok, true);
  click(buttons(panel, 'verify')[0]);
  assert.equal(controls.lastReplayResult.ok, true, '导入录制双跑一致');
  assert.ok(controls.eventLog.some((entry) => entry.text.includes('回放校验通过')));
  controls.destroy();
});

// ---------- 换关/换宠/前后台统一清旧时间轴 ----------

test('换关/换宠/前后台统一清旧时间轴（epoch 监听单一出口）', () => {
  // 换关
  const levelStorage = new Map();
  levelStorage.set(
    api.challenge.CHALLENGE_PROGRESS_KEY,
    api.challenge.serializeChallengeProgress({ unlockedLevel: 2 }),
  );
  const levelLab = new LabHarness({ runtime: api, seed: 20261121, storage: levelStorage });
  const levelPanel = createControls(levelLab);
  levelPanel.controls.observeFrameSample({ timestamp: 1, durationMs: 9 });
  levelLab.dispatch('chooseLevel', { level: 2 });
  assert.equal(levelPanel.controls.timelineGeneration, 1);
  assert.equal(levelPanel.controls.frameSamples.length, 0);
  assert.ok(levelPanel.controls.eventLog.at(-1).text.includes('换关'));
  assert.equal(levelLab.controller.level, 2);
  levelPanel.controls.destroy();

  // 前后台
  const hiddenLab = new LabHarness({ runtime: api, seed: 20261121 });
  const hiddenPanel = createControls(hiddenLab);
  hiddenLab.dispatch('hide');
  assert.equal(hiddenPanel.controls.timelineGeneration, 1);
  assert.ok(hiddenPanel.controls.eventLog.at(-1).text.includes('前后台'));
  hiddenLab.dispatch('show');
  assert.equal(hiddenPanel.controls.timelineGeneration, 2);
  assert.ok(hiddenPanel.controls.eventLog.at(-1).text.includes('前后台'));
  hiddenPanel.controls.destroy();

  // 换宠：胜局 → 营地 → 兑换携带
  const petLab = new LabHarness({ runtime: api, seed: 20261121 });
  const petPanel = createControls(petLab);
  playWin(petLab);
  const generationAfterWin = petPanel.controls.timelineGeneration;
  assert.ok(generationAfterWin >= 1, '胜局结算也清旧时间轴');
  petLab.dispatch('openCamp');
  petLab.dispatch('redeemPet', { petId: 'pu-tong' });
  assert.equal(petLab.controller.petMeta.activePetId, 'pu-tong');
  assert.equal(petPanel.controls.timelineGeneration, generationAfterWin + 1);
  assert.equal(petPanel.controls.frameSamples.length, 0);
  assert.ok(petPanel.controls.eventLog.at(-1).text.includes('换宠'));
  petPanel.controls.destroy();
});

// ---------- 只读挂载边界与模块纪律 ----------

test('lab.mount() 只读挂载：getState/dispatch/subscribe，表外意图零副作用', () => {
  const lab = new LabHarness({ runtime: api, seed: 20261121 });
  const mount = lab.mount();
  assert.equal(mount, lab.mount(), '挂载口幂等');
  assert.equal(typeof mount.getState, 'function');
  assert.equal(typeof mount.dispatch, 'function');
  assert.equal(typeof mount.subscribe, 'function');
  assert.equal(mount.getState().level, 1);

  const unknown = mount.dispatch('cheat', { fragments: 9999 });
  assert.equal(unknown.ok, false);
  assert.equal(unknown.reason, 'unknown-intent');
  assert.equal(mount.getState().petMeta.fragments, 0, '表外意图不得改状态');

  let notified = 0;
  const off = mount.subscribe(() => { notified += 1; });
  stepUntilPlaying(lab);
  assert.ok(notified >= 1, '订阅者在预览结束等状态变化时被通知');
  off();
});

test('模块纪律：replay 纯净无平台全局，面板不触碰只读边界之外', () => {
  const replaySource = readFileSync(path.join(root, 'replay.mjs'), 'utf8');
  assert.doesNotMatch(replaySource, /\b(?:wx|document|window|localStorage|requestAnimationFrame)\b/);
  assert.doesNotMatch(replaySource, /controller\.game\s*=/, '回放不得直写游戏状态');
  assert.doesNotMatch(replaySource, /this\.game\s*=/);

  const controlsSource = readFileSync(path.join(root, 'lab-controls.mjs'), 'utf8');
  assert.doesNotMatch(controlsSource, /\.controller\b/, '面板只经只读挂载 API，不碰内部字段');
  assert.doesNotMatch(controlsSource, /\.petMeta\s*=/, '面板不得直写宠物元数据');
});

test('PC 快捷翻牌与工作台诊断字段仍只经只读意图边界', () => {
  const lab = new LabHarness({ runtime: api, seed: 20261121 });
  const { controls, doc } = createControls(lab);
  const panel = doc.getElementById('lab-controls');
  assert.equal(stat(panel, 'mode').textContent, '模式：real');
  assert.equal(stat(panel, 'scene').textContent, '场景：floating-island');
  assert.ok(buttons(panel, 'mode').length >= 2);
  assert.ok(buttons(panel, 'pet').length >= 3);
  assert.ok(buttons(panel, 'scene').length >= 3);
  stepUntilPlaying(lab);
  click(buttons(panel, 'first-flip')[0]);
  assert.equal(lab.controller.game.selectedIds.length, 1);
  lab.dispatch('retry');
  stepUntilPlaying(lab);
  click(buttons(panel, 'mismatch')[0]);
  assert.equal(lab.controller.game.moves, 1);
  assert.equal(lab.controller.game.selectedIds.length, 2);
  const diagnostics = JSON.parse(controls.exportDiagnostics());
  assert.equal(diagnostics.mode, 'real');
  assert.equal(diagnostics.scene, 'floating-island');
  controls.destroy();
});

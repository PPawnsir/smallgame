// 确定性实验室核心（replay.mjs）：注入时钟 + 意图事件录制/回放 + 指纹验证。
// 纯模块，不引用任何平台全局：只通过第 2 卡 GameController 的注入端口
// （scheduler/now/random/storage/audio）驱动真实编译 runtime；第 3 卡页面经
// mount() 取只读 getState/dispatch/subscribe 挂载边界。回放只重放「意图事件」，
// 从不直接写游戏状态——奖励/最佳/解锁一律由真实结算链重演并受 settled 单次
// 结算保护；确定性以「规范化游戏状态 + phase + 帧时间戳」指纹度量。

import { GameController } from './game-controller.mjs';

export const RECORDING_SCHEMA = 'memory-match.canvas-lab.replay.v1';
export const FRAME_MS = 1000 / 60;
export const REPLAY_TAIL_FRAMES = 360;

export class RecordingFormatError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RecordingFormatError';
  }
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isCardId(value) {
  // 真实 runtime 的卡牌 id 形如 'card-0'（见 utils/game.ts createGameForLevel）。
  return typeof value === 'string' && value.length > 0 && value.length <= 64;
}

function isLevelId(value) {
  return Number.isInteger(value) && value >= 1 && value <= 99;
}

function isPetId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 64;
}

function isBoolean(value) {
  return typeof value === 'boolean';
}

// 意图词表：录制、校验与回放共用的唯一出口；表外类型/字段一律拒绝。
export const INTENT_SPECS = {
  tapCard: { fields: { cardId: isCardId } },
  useSkill: { fields: {} },
  retry: { fields: {} },
  chooseLevel: { fields: { level: isLevelId } },
  nextLevel: { fields: {} },
  hide: { fields: {} },
  show: { fields: {} },
  openCamp: { fields: {} },
  openLevelSelect: { fields: {} },
  closeLevelSelect: { fields: {} },
  openPetCollection: { fields: {} },
  closePetCollection: { fields: {} },
  redeemPet: { fields: { petId: isPetId } },
  equipPet: { fields: { petId: isPetId } },
  setReducedMotion: { fields: { value: isBoolean } },
};

export const INTENT_TYPES = Object.keys(INTENT_SPECS);

const HEADER_KEYS = ['schema', 'seed', 'level', 'pet', 'viewport', 'dpr', 'timeScale', 'events'];

function eventPayload(type, payload) {
  const picked = {};
  const fields = Object.keys(INTENT_SPECS[type].fields);
  for (const field of fields) picked[field] = payload[field];
  return picked;
}

/**
 * 校验并归一化一份录制（字符串先 JSON.parse，对象直接校验）。
 * 坏 JSON、未知 schema、缺字段/未知字段、越界数值、表外意图、乱序事件
 * 一律抛 RecordingFormatError——导入与回放共用同一闸门。
 */
export function parseRecording(input) {
  let value = input;
  if (typeof input === 'string') {
    try {
      value = JSON.parse(input);
    } catch (error) {
      throw new RecordingFormatError(`录制 JSON 解析失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new RecordingFormatError('录制须为 JSON 对象');
  }
  for (const key of HEADER_KEYS) {
    if (!Object.hasOwn(value, key)) throw new RecordingFormatError(`录制缺字段：${key}`);
  }
  for (const key of Object.keys(value)) {
    if (!HEADER_KEYS.includes(key)) throw new RecordingFormatError(`录制含未知字段：${key}`);
  }
  if (value.schema !== RECORDING_SCHEMA) {
    throw new RecordingFormatError(`录制 schema 不符：须为 ${RECORDING_SCHEMA}`);
  }
  if (!Number.isInteger(value.seed) || value.seed < 0 || value.seed > 0xffffffff) {
    throw new RecordingFormatError('seed 须为 0..4294967295 的整数');
  }
  if (!isLevelId(value.level)) throw new RecordingFormatError('level 须为 1..99 的整数');
  if (value.pet !== null && !isPetId(value.pet)) {
    throw new RecordingFormatError('pet 须为非空字符串或 null');
  }
  if (value.viewport === null || typeof value.viewport !== 'object' || Array.isArray(value.viewport)
    || !isFiniteNumber(value.viewport.width) || value.viewport.width <= 0
    || !isFiniteNumber(value.viewport.height) || value.viewport.height <= 0) {
    throw new RecordingFormatError('viewport 须含正的 width/height');
  }
  if (!isFiniteNumber(value.dpr) || value.dpr <= 0) throw new RecordingFormatError('dpr 须为正数');
  if (!isFiniteNumber(value.timeScale) || value.timeScale <= 0) {
    throw new RecordingFormatError('timeScale 须为正数');
  }
  if (!Array.isArray(value.events)) throw new RecordingFormatError('events 须为数组');
  let previousAt = 0;
  const events = value.events.map((event, index) => {
    if (event === null || typeof event !== 'object' || Array.isArray(event)) {
      throw new RecordingFormatError(`事件 #${index} 须为对象`);
    }
    const spec = INTENT_SPECS[event.type];
    if (!spec) throw new RecordingFormatError(`事件 #${index} 意图类型未知：${String(event.type)}`);
    if (!isFiniteNumber(event.at) || event.at < 0) {
      throw new RecordingFormatError(`事件 #${index} 的 at 须为非负有限数`);
    }
    if (index > 0 && event.at < previousAt) {
      throw new RecordingFormatError(`事件 #${index} 的 at 须非降序`);
    }
    previousAt = event.at;
    const allowed = ['at', 'type', ...Object.keys(spec.fields)];
    for (const key of Object.keys(event)) {
      if (!allowed.includes(key)) throw new RecordingFormatError(`事件 #${index} 含未知字段：${key}`);
    }
    for (const [field, validate] of Object.entries(spec.fields)) {
      if (!validate(event[field])) {
        throw new RecordingFormatError(`事件 #${index}(${event.type}) 字段 ${field} 非法`);
      }
    }
    return Object.freeze({ at: event.at, type: event.type, ...eventPayload(event.type, event) });
  });
  return Object.freeze({
    schema: RECORDING_SCHEMA,
    seed: value.seed,
    level: value.level,
    pet: value.pet,
    viewport: Object.freeze({ width: value.viewport.width, height: value.viewport.height }),
    dpr: value.dpr,
    timeScale: value.timeScale,
    events: Object.freeze(events),
  });
}

/** 与各卡一致的 LCG 种子随机：同 seed 同序列。 */
export function createSeededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

/**
 * 注入时钟：虚拟时间 + 确定性 scheduler。任务按 (at, id) 序触发；
 * stepFrame 只整帧推进并记录帧时间戳（指纹的帧序列来源）。
 * invoke(id) 无论任务是否已被清除都会重放其回调——用于验证旧回调
 * 经 GameController epoch 守卫后不再有副作用。
 */
export class LabClock {
  constructor({ origin = 0 } = {}) {
    this.time = isFiniteNumber(origin) ? origin : 0;
    this.sequence = 0;
    this.tasks = new Map();
    this.callbacks = new Map();
    this.frameTimestamps = [];
  }

  now() {
    return this.time;
  }

  schedule(callback, delay, repeating) {
    const safeDelay = Math.max(0, delay);
    this.sequence += 1;
    const task = { id: this.sequence, at: this.time + safeDelay, delay: safeDelay, repeating, callback };
    this.tasks.set(task.id, task);
    this.callbacks.set(task.id, callback);
    return task.id;
  }

  setTimeout(callback, delay) {
    return this.schedule(callback, delay, false);
  }

  setInterval(callback, delay) {
    return this.schedule(callback, delay, true);
  }

  clearTimeout(id) {
    this.tasks.delete(id);
  }

  clearInterval(id) {
    this.tasks.delete(id);
  }

  advance(ms) {
    const target = this.time + Math.max(0, ms);
    while (true) {
      let next = null;
      for (const task of this.tasks.values()) {
        if (task.at > target) continue;
        if (next === null || task.at < next.at || (task.at === next.at && task.id < next.id)) next = task;
      }
      if (next === null) break;
      this.time = next.at;
      if (next.repeating) next.at += next.delay;
      else this.tasks.delete(next.id);
      next.callback();
    }
    this.time = target;
    return this.time;
  }

  stepFrame(count = 1) {
    const total = Number.isFinite(count) ? Math.floor(count) : 0;
    const steps = Math.max(0, total);
    for (let index = 0; index < steps; index += 1) {
      this.advance(FRAME_MS);
      this.frameTimestamps.push(this.time);
    }
    return this.time;
  }

  invoke(id) {
    const callback = this.callbacks.get(id);
    if (callback === undefined) return false;
    callback();
    return true;
  }

  pending() {
    return this.tasks.size;
  }
}

/** 实验室 phase：技能相位优先，否则对局状态。 */
export function labPhase(state) {
  if (state === null || typeof state !== 'object') return 'unknown';
  if (typeof state.skillPhase === 'string' && state.skillPhase !== 'idle') return state.skillPhase;
  return state.game?.status ?? 'unknown';
}

/** 规范化游戏状态：剔除环境相关字段（持久化读取/音频设置/关卡配置）。 */
export function normalizeLabState(state) {
  const game = state?.game ?? {};
  const cards = Array.isArray(game.cards) ? game.cards : [];
  const reward = state?.roundReward ?? null;
  return {
    level: state?.level ?? 0,
    status: game.status ?? null,
    failureReason: game.failureReason ?? null,
    moves: game.moves ?? 0,
    score: game.score ?? 0,
    remainingSeconds: game.remainingSeconds ?? null,
    selectedIds: Array.isArray(game.selectedIds) ? [...game.selectedIds] : [],
    hintIds: Array.isArray(game.hintIds) ? [...game.hintIds] : [],
    flippedIds: cards.filter((card) => card.isFlipped).map((card) => card.id),
    matchedIds: cards.filter((card) => card.isMatched).map((card) => card.id),
    skillEffect: game.skillEffect === null || game.skillEffect === undefined ? null : game.skillEffect.kind,
    skillPhase: state?.skillPhase ?? 'idle',
    previewRemainingSeconds: state?.previewRemainingSeconds ?? 0,
    elapsedSeconds: state?.elapsedSeconds ?? 0,
    settled: state?.settled === true,
    showResult: state?.showResult === true,
    showLevelSelect: state?.showLevelSelect === true,
    showPetCollection: state?.showPetCollection === true,
    finalScore: state?.finalScore ?? 0,
    roundReward: reward === null ? null : {
      won: reward.won === true,
      level: reward.level ?? 0,
      awardedFragments: reward.awardedFragments ?? 0,
      firstClear: reward.firstClear === true,
      bestScoreRewarded: reward.bestScoreRewarded === true,
    },
    reducedMotion: state?.reducedMotion === true,
    hidden: state?.hidden === true,
    epoch: state?.epoch ?? 0,
  };
}

/** 确定性指纹：规范化状态 + phase + 帧时间戳的规范 JSON 做 FNV-1a 32 位哈希。 */
export function computeFingerprint(state, phase, frameTimestamps) {
  const payload = JSON.stringify({
    state: normalizeLabState(state),
    phase,
    frames: Array.isArray(frameTimestamps) ? frameTimestamps.slice() : [],
  });
  let hash = 0x811c9dc5;
  for (let index = 0; index < payload.length; index += 1) {
    hash ^= payload.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `fnv1a32:${hash.toString(16).padStart(8, '0')}`;
}

// 意图路由：只调用 GameController 公有方法，绝不直写游戏状态。
const DISPATCH_TABLE = {
  tapCard: (controller, payload) => controller.tapCard(payload.cardId),
  useSkill: (controller) => controller.useSkill(),
  retry: (controller) => controller.retry(),
  chooseLevel: (controller, payload) => controller.chooseLevel(payload.level),
  nextLevel: (controller) => controller.nextLevel(),
  hide: (controller) => controller.hide(),
  show: (controller) => controller.show(),
  openCamp: (controller) => controller.openCamp(),
  openLevelSelect: (controller) => controller.openLevelSelect(),
  closeLevelSelect: (controller) => controller.closeLevelSelect(),
  openPetCollection: (controller) => controller.openPetCollection(),
  closePetCollection: (controller) => controller.closePetCollection(),
  redeemPet: (controller, payload) => controller.redeemPet(payload.petId),
  equipPet: (controller, payload) => controller.equipPet(payload.petId),
  setReducedMotion: (controller, payload) => controller.setReducedMotion(payload.value),
};

// pet 非空且未显式传 storage 时的初始存档播种（真实 pets API 重演）。
function petSeededStorage(runtime, petId) {
  const { challenge, pets } = runtime;
  const storage = new Map();
  storage.set(challenge.CHALLENGE_PROGRESS_KEY, challenge.serializeChallengeProgress({ unlockedLevel: 10 }));
  let meta = pets.createPetMeta();
  for (let level = 1; level <= 10; level += 1) {
    meta = pets.applyLevelReward(meta, { won: true, level, finalScore: 500 + level, previousBest: null }).meta;
  }
  const redemption = pets.redeemPet(meta, petId, 10);
  if (!redemption.ok) {
    throw new Error(`实验室宠物初始状态不可用：${petId}/${String(redemption.reason)}`);
  }
  storage.set(pets.PET_META_STORAGE_KEY, pets.serializePetMeta(redemption.meta));
  return storage;
}

function readViewport(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return { width: 390, height: 844 };
  if (!isFiniteNumber(value.width) || value.width <= 0 || !isFiniteNumber(value.height) || value.height <= 0) {
    return { width: 390, height: 844 };
  }
  return { width: value.width, height: value.height };
}

/**
 * 确定性实验室 harness：LabClock + 种子随机 + 真实 runtime 的 GameController。
 * - dispatch(type, payload)：唯一意图入口（录制与回放共用），只路由到控制器
 *   公有方法；每次派发追加一枚指纹检查点。
 * - mount()：第 3 卡约定的只读挂载 API（getState/dispatch/subscribe）。
 * - startRecording/stopRecording/exportRecording：意图事件录制与导出。
 * - pet 非空且未显式传 storage 时播种「已拥有+已携带」初始存档，保证
 *   录制与回放的初始状态一致。
 */
export class LabHarness {
  constructor(options = {}) {
    if (options === null || typeof options !== 'object') throw new TypeError('LabHarness requires options');
    const runtime = options.runtime ?? options.api;
    if (typeof runtime?.game?.createGameForLevel !== 'function') {
      throw new TypeError('LabHarness requires the real compiled game runtime');
    }
    this.runtime = runtime;
    this.seed = Number.isInteger(options.seed) && options.seed >= 0 && options.seed <= 0xffffffff
      ? options.seed : 20261121;
    const requestedLevel = options.initialLevel ?? options.level ?? 1;
    this.initialLevel = isLevelId(requestedLevel) ? requestedLevel : 1;
    this.pet = isPetId(options.pet) ? options.pet : null;
    this.viewport = readViewport(options.viewport);
    this.dpr = isFiniteNumber(options.dpr) && options.dpr > 0 ? options.dpr : 2;
    this.timeScale = isFiniteNumber(options.timeScale) && options.timeScale > 0 ? options.timeScale : 1;
    this.clock = new LabClock();
    this.storage = options.storage ?? (this.pet !== null ? petSeededStorage(runtime, this.pet) : new Map());
    this.controller = new GameController({
      runtime,
      random: createSeededRandom(this.seed),
      scheduler: this.clock,
      now: () => this.clock.now(),
      storage: this.storage,
      audio: options.audio ?? null,
      initialLevel: this.initialLevel,
      reducedMotion: options.reducedMotion === true,
    });
    this.recorder = null;
    this.lastRecording = null;
    this.checkpoints = [];
    this.mountFacade = null;
  }

  phase() {
    return labPhase(this.controller.getState());
  }

  isSettled() {
    return this.controller.settled === true;
  }

  isRecording() {
    return this.recorder !== null;
  }

  stepFrame(count = 1) {
    return this.clock.stepFrame(count);
  }

  setViewport(width, height, dpr) {
    if (!isFiniteNumber(width) || width <= 0 || !isFiniteNumber(height) || height <= 0) return false;
    if (dpr !== undefined && (!isFiniteNumber(dpr) || dpr <= 0)) return false;
    this.viewport = { width, height };
    if (dpr !== undefined) this.dpr = dpr;
    return true;
  }

  setTimeScale(timeScale) {
    if (!isFiniteNumber(timeScale) || timeScale <= 0) return false;
    this.timeScale = timeScale;
    return true;
  }

  dispatch(type, payload = {}) {
    const route = DISPATCH_TABLE[type];
    if (!route) return { ok: false, reason: 'unknown-intent', type };
    const result = route(this.controller, payload);
    const at = this.clock.now();
    if (this.recorder !== null) {
      this.recorder.events.push({ at, type, ...eventPayload(type, payload) });
    }
    const state = this.controller.getState();
    this.checkpoints.push({
      at,
      type,
      fingerprint: computeFingerprint(state, labPhase(state), this.clock.frameTimestamps),
    });
    return { ok: result === true, result };
  }

  /** 第 3 卡只读挂载 API：读状态、派意图、订阅；无任何直写通道。 */
  mount() {
    if (this.mountFacade === null) {
      const harness = this;
      this.mountFacade = Object.freeze({
        getState: () => harness.controller.getState(),
        dispatch: (type, payload) => harness.dispatch(type, payload),
        subscribe: (listener) => harness.controller.subscribe(listener),
      });
    }
    return this.mountFacade;
  }

  startRecording() {
    if (this.recorder !== null) return false;
    this.recorder = { events: [] };
    this.checkpoints = [];
    return true;
  }

  stopRecording() {
    if (this.recorder === null) return null;
    const events = this.recorder.events.map((event) => Object.freeze({ ...event }));
    this.recorder = null;
    const recording = Object.freeze({
      schema: RECORDING_SCHEMA,
      seed: this.seed,
      level: this.initialLevel,
      pet: this.pet,
      viewport: Object.freeze({ ...this.viewport }),
      dpr: this.dpr,
      timeScale: this.timeScale,
      events: Object.freeze(events),
    });
    this.lastRecording = recording;
    return recording;
  }

  exportRecording() {
    return this.lastRecording === null ? null : JSON.stringify(this.lastRecording, null, 2);
  }

  fingerprint() {
    const state = this.controller.getState();
    return computeFingerprint(state, labPhase(state), this.clock.frameTimestamps);
  }

  replayRecording(recording, options = {}) {
    return new ReplayRunner({
      runtime: this.runtime,
      recording: parseRecording(recording),
      storage: options.storage ?? null,
      audio: options.audio ?? null,
      tailFrames: options.tailFrames,
    }).run({ frameLimit: options.frameLimit });
  }
}

/**
 * 确定性回放：按录制头部（seed/level/pet/viewport/dpr/timeScale）重建全新
 * harness，逐帧推进虚拟时钟，事件在其录制时刻（帧边界）依序派发；全部
 * 派发且结算完成后停止。frameLimit 可提前截断（验证逐帧不偷跑）。
 */
export class ReplayRunner {
  constructor({ runtime, recording, storage = null, audio = null, tailFrames = REPLAY_TAIL_FRAMES } = {}) {
    if (typeof runtime?.game?.createGameForLevel !== 'function') {
      throw new TypeError('ReplayRunner requires the real compiled game runtime');
    }
    this.runtime = runtime;
    this.recording = parseRecording(recording);
    this.storage = storage;
    this.audio = audio;
    this.tailFrames = Number.isInteger(tailFrames) && tailFrames >= 0 ? tailFrames : REPLAY_TAIL_FRAMES;
  }

  run({ frameLimit } = {}) {
    const events = this.recording.events;
    const harness = new LabHarness({
      runtime: this.runtime,
      seed: this.recording.seed,
      level: this.recording.level,
      pet: this.recording.pet,
      viewport: this.recording.viewport,
      dpr: this.recording.dpr,
      timeScale: this.recording.timeScale,
      storage: this.storage ?? undefined,
      audio: this.audio ?? null,
    });
    let dispatched = 0;
    let frames = 0;
    const cap = Number.isInteger(frameLimit) && frameLimit >= 0
      ? frameLimit
      : Math.ceil((events.length === 0 ? 0 : events[events.length - 1].at) / FRAME_MS) + this.tailFrames;
    while (true) {
      const now = harness.clock.now();
      while (dispatched < events.length && events[dispatched].at <= now) {
        const event = events[dispatched];
        harness.dispatch(event.type, event);
        dispatched += 1;
      }
      if (frames >= cap) break;
      if (dispatched >= events.length && harness.isSettled()) break;
      harness.stepFrame(1);
      frames += 1;
    }
    return {
      fingerprint: harness.fingerprint(),
      checkpoints: harness.checkpoints.map((checkpoint) => ({ ...checkpoint })),
      frames,
      dispatched,
      harness,
    };
  }
}

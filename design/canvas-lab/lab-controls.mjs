// 实验室诊断与控制面板（lab-controls.mjs）：自包含挂载到 id=lab-controls。
// 边界纪律：本面板只通过第 3 卡约定的只读挂载 API（getState/dispatch/
// subscribe）读游戏、以意图 dispatch 下发重开/前后台；暂停/慢放/逐帧只调
// 实验室时钟的步进节奏；帧耗时/资源失败/音频实例由页面经观察器或只读
// provider 喂入。重开/换关/换宠/前后台/结算都会抬升 GameController 的
// epoch——面板统一监听 epoch 变化走同一条 resetTimeline：帧样本、事件
// 日志、资源失败计数与在途 RAF 全部作废重来（清旧时间轴）。
import { FRAME_MS, parseRecording, labPhase } from './replay.mjs';

export const LAB_VIEWPORT_PRESETS = [
  { name: 'iPhone 14 Pro', width: 393, height: 852, dpr: 3 },
  { name: 'iPhone SE', width: 375, height: 667, dpr: 2 },
  { name: 'Pixel 7', width: 412, height: 915, dpr: 2.625 },
  { name: 'iPad Mini', width: 768, height: 1024, dpr: 2 },
];
export const LAB_DPR_PRESETS = [1, 2, 3];
export const LAB_TIME_SCALE_STEPS = [1, 0.5, 0.25];
export const LAB_MODE_PRESETS = Object.freeze([
  Object.freeze({ id: 'free', label: '自由演示' }),
  Object.freeze({ id: 'real', label: '真实关卡' }),
]);
export const LAB_SCENE_PRESETS = Object.freeze([
  Object.freeze({ id: 'floating-island', label: '浮岛晨光' }),
  Object.freeze({ id: 'mint-grove', label: '薄荷林地' }),
  Object.freeze({ id: 'starlit-camp', label: '星夜营地' }),
]);
export const LAB_DIAGNOSTICS_SCHEMA = 'memory-match.canvas-lab.diagnostics.v1';

const EVENT_LOG_LIMIT = 60;
const FRAME_SAMPLE_LIMIT = 240;
const MAX_FRAMES_PER_TICK = 240;

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function percentile95(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1);
  return sorted[index];
}

function fmtMs(value) {
  return value === null || value === undefined ? '—' : `${value.toFixed(1)}ms`;
}

function snapshotReference(state) {
  return {
    epoch: state?.epoch ?? 0,
    level: state?.level ?? 0,
    activePetId: state?.petMeta?.activePetId ?? null,
    hidden: state?.hidden === true,
    settled: state?.settled === true,
    mode: state?.mode ?? 'real',
    scene: state?.scene ?? 'floating-island',
  };
}

function timelineResetReason(previous, next) {
  if (previous.hidden !== next.hidden) return '前后台';
  if (previous.level !== next.level) return '换关';
  if (previous.activePetId !== next.activePetId) return '换宠';
  if (previous.settled !== next.settled) return '结算';
  if (previous.mode !== next.mode) return '模式切换';
  if (previous.scene !== next.scene) return '换场景';
  return '重开';
}

export class LabControls {
  /**
   * @param {object} options
   * @param {object} options.lab 实验室 harness（须提供只读 mount() 与步进端口）。
   * @param {Element|string} [options.target] 挂载点，默认 id=lab-controls。
   * @param {object} [options.document] DOM 实现（测试可注入 fake）。
   * @param {Function} [options.requestFrame] / [options.cancelFrame] RAF 实现。
   * @param {Function} [options.now] 真实时间源（默认 Date.now）。
   * @param {Array} [options.viewportPresets] / [options.dprPresets] / [options.timeScaleSteps]
   * @param {object} [options.diagnostics] 只读 provider：getActiveRAF/getImageFailures/getAudioInstances。
   * @param {Function} [options.onExport] (kind, json) 导出钩子。
   */
  constructor(options = {}) {
    if (options === null || typeof options !== 'object') throw new TypeError('LabControls requires options');
    const lab = options.lab;
    if (lab === null || typeof lab !== 'object' || typeof lab.mount !== 'function') {
      throw new TypeError('LabControls requires a lab providing mount()');
    }
    this.lab = lab;
    this.mount = lab.mount();
    if (typeof this.mount.getState !== 'function' || typeof this.mount.dispatch !== 'function'
      || typeof this.mount.subscribe !== 'function') {
      throw new TypeError('LabControls requires the read-only mount API (getState/dispatch/subscribe)');
    }
    this.doc = options.document ?? (typeof document === 'undefined' ? null : document);
    if (this.doc === null || typeof this.doc.createElement !== 'function') {
      throw new TypeError('LabControls requires a DOM document');
    }
    this.requestFrame = typeof options.requestFrame === 'function' ? options.requestFrame
      : (typeof globalThis.requestAnimationFrame === 'function'
        ? (callback) => globalThis.requestAnimationFrame(callback) : null);
    this.cancelFrame = typeof options.cancelFrame === 'function' ? options.cancelFrame
      : (typeof globalThis.cancelAnimationFrame === 'function'
        ? (id) => globalThis.cancelAnimationFrame(id) : null);
    this.viewportPresets = Array.isArray(options.viewportPresets) ? options.viewportPresets : LAB_VIEWPORT_PRESETS;
    this.dprPresets = Array.isArray(options.dprPresets) ? options.dprPresets : LAB_DPR_PRESETS;
    this.timeScaleSteps = Array.isArray(options.timeScaleSteps) && options.timeScaleSteps.length > 0
      ? options.timeScaleSteps : LAB_TIME_SCALE_STEPS;
    this.providers = {
      activeRAF: typeof options.diagnostics?.getActiveRAF === 'function' ? options.diagnostics.getActiveRAF : null,
      imageFailures: typeof options.diagnostics?.getImageFailures === 'function' ? options.diagnostics.getImageFailures : null,
      audioInstances: typeof options.diagnostics?.getAudioInstances === 'function' ? options.diagnostics.getAudioInstances : null,
    };
    this.onExport = typeof options.onExport === 'function' ? options.onExport : null;

    this.destroyed = false;
    this.paused = false;
    this.timeScaleIndex = 0;
    this.loopRunning = false;
    this.rafGeneration = 0;
    this.rafId = null;
    this.lastTimestamp = null;
    this.accumulator = 0;
    this.frameSamples = [];
    this.imageFailures = 0;
    this.activeRAFOverride = null;
    this.audioInstancesOverride = null;
    this.eventLog = [];
    this.timelineGeneration = 0;
    this.lastRecording = null;
    this.lastRecordedCheckpoints = null;
    this.pendingRecording = null;
    this.lastReplayResult = null;
    this.actionButtons = new Map();

    this.resolveRoot(options.target ?? options.root ?? 'lab-controls');
    this.buildDom();
    this.reference = snapshotReference(this.mount.getState());
    this.lastPhase = labPhase(this.mount.getState());
    this.logEvent(`实验室面板已挂载（phase=${this.lastPhase}）`);
    this.unsubscribe = this.mount.subscribe((state) => this.handleState(state));
    this.render();
  }

  resolveRoot(target) {
    let root = null;
    if (target !== null && typeof target === 'object' && typeof target.appendChild === 'function') {
      root = target;
    } else {
      const id = typeof target === 'string' && target !== '' ? target : 'lab-controls';
      root = typeof this.doc.getElementById === 'function' ? this.doc.getElementById(id) : null;
      if (root === null || root === undefined) {
        root = this.doc.createElement('div');
        root.id = id;
        if (this.doc.body && typeof this.doc.body.appendChild === 'function') {
          this.doc.body.appendChild(root);
        }
      }
    }
    this.root = root;
    if (typeof root.className === 'string') root.className = 'lab-controls';
  }

  buildDom() {
    const doc = this.doc;
    const section = (name, title) => {
      const el = doc.createElement('section');
      el.className = `lab-controls-${name}`;
      const heading = doc.createElement('h3');
      heading.textContent = title;
      el.appendChild(heading);
      this.root.appendChild(el);
      return el;
    };
    this.statEls = {};
    const stats = section('stats', '实时诊断');
    for (const key of ['phase', 'epoch', 'raf', 'failures', 'frame', 'audio', 'timescale', 'recording', 'mode', 'scene']) {
      const el = doc.createElement('div');
      el.dataset.stat = key;
      stats.appendChild(el);
      this.statEls[key] = el;
    }
    const controls = section('controls', '实验室控制');
    const button = (label, action, dataset = {}) => {
      const el = doc.createElement('button');
      el.textContent = label;
      el.dataset.action = action;
      for (const [key, value] of Object.entries(dataset)) el.dataset[key] = String(value);
      el.addEventListener('click', () => this.onAction(action, el.dataset));
      controls.appendChild(el);
      const list = this.actionButtons.get(action) ?? [];
      list.push(el);
      this.actionButtons.set(action, list);
      return el;
    };
    button('暂停', 'pause');
    button('慢放 ×1', 'slow');
    button('逐帧', 'step');
    button('重开', 'restart');
    button('后台', 'hide');
    button('前台', 'show');
    this.viewportPresets.forEach((preset, index) => {
      button(`${preset.name} ${preset.width}×${preset.height}@${preset.dpr}`, 'viewport', { preset: String(index) });
    });
    this.dprPresets.forEach((dpr) => button(`DPR ${dpr}`, 'dpr', { dpr: String(dpr) }));
    button('开始录制', 'record');
    button('导出录制', 'export-recording');
    button('回放校验', 'verify');
    button('导出诊断', 'export-diagnostics');
    const workbench = section('workbench', 'PC 工作台快捷操作');
    for (const mode of LAB_MODE_PRESETS) {
      const el = doc.createElement('button');
      el.textContent = mode.label;
      el.dataset.action = 'mode';
      el.dataset.mode = mode.id;
      el.addEventListener('click', () => this.onAction('mode', el.dataset));
      workbench.appendChild(el);
    }
    for (const pet of ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai']) {
      const el = doc.createElement('button');
      el.textContent = `切换 ${pet}`;
      el.dataset.action = 'pet';
      el.dataset.petId = pet;
      el.addEventListener('click', () => this.onAction('pet', el.dataset));
      workbench.appendChild(el);
    }
    for (const scene of LAB_SCENE_PRESETS) {
      const el = doc.createElement('button');
      el.textContent = scene.label;
      el.dataset.action = 'scene';
      el.dataset.scene = scene.id;
      el.addEventListener('click', () => this.onAction('scene', el.dataset));
      workbench.appendChild(el);
    }
    button('首翻一张', 'first-flip');
    button('失配演示（真实两翻）', 'mismatch');
    const log = section('log', '事件日志');
    this.logEl = doc.createElement('pre');
    this.logEl.dataset.role = 'log';
    log.appendChild(this.logEl);
  }

  onAction(action, dataset = {}) {
    if (this.destroyed) return;
    switch (action) {
      case 'pause': this.setPaused(!this.paused); break;
      case 'slow': this.cycleTimeScale(); break;
      case 'step': this.stepOneFrame(); break;
      case 'restart':
        this.logEvent('请求重开');
        this.mount.dispatch('retry');
        this.render();
        break;
      case 'hide':
        this.logEvent('请求后台');
        this.mount.dispatch('hide');
        this.render();
        break;
      case 'show':
        this.logEvent('请求前台');
        this.mount.dispatch('show');
        this.render();
        break;
      case 'viewport': this.applyViewportPreset(this.viewportPresets[Number(dataset.preset)]); break;
      case 'dpr': this.applyDpr(Number(dataset.dpr)); break;
      case 'record': this.toggleRecording(); break;
      case 'export-recording': this.exportRecordingFromPanel(); break;
      case 'verify': this.verifyReplay(); break;
      case 'export-diagnostics': this.exportDiagnosticsFromPanel(); break;
      case 'mode':
        this.mount.dispatch('set-mode', { mode: dataset.mode });
        this.render();
        break;
      case 'pet':
        this.mount.dispatch('switch-pet', { petId: dataset.petId });
        this.render();
        break;
      case 'scene':
        this.mount.dispatch('set-scene', { scene: dataset.scene });
        this.render();
        break;
      case 'first-flip': this.firstFlip(); break;
      case 'mismatch': this.mismatchDemo(); break;
      default: break;
    }
  }

  dispatchCard(id) {
    // LabHarness 使用 camelCase 意图；页面只读 facade 使用 kebab-case。
    const isHarness = typeof this.lab.dispatch === 'function';
    return this.mount.dispatch(isHarness ? 'tapCard' : 'tap-card', isHarness ? { cardId: id } : { id });
  }

  firstFlip() {
    const game = this.mount.getState().game;
    const card = game?.cards?.find((entry) => !entry.isMatched && !entry.isFlipped);
    if (!card) return false;
    return this.dispatchCard(card.id);
  }

  mismatchDemo() {
    const game = this.mount.getState().game;
    const cards = game?.cards?.filter((entry) => !entry.isMatched && !entry.isFlipped) ?? [];
    const first = cards[0];
    const second = cards.find((entry) => entry.symbol !== first?.symbol);
    if (!first || !second) return false;
    this.dispatchCard(first.id);
    return this.dispatchCard(second.id);
  }

  start() {
    if (this.destroyed || this.loopRunning) return false;
    this.loopRunning = true;
    this.lastTimestamp = null;
    this.accumulator = 0;
    this.ensureLoop();
    return true;
  }

  ensureLoop() {
    if (this.destroyed || !this.loopRunning || this.rafId !== null) return;
    if (typeof this.requestFrame !== 'function') return;
    const generation = this.rafGeneration;
    this.rafId = this.requestFrame((timestamp) => this.tick(timestamp, generation));
  }

  /** RAF 心跳：世代号不匹配的旧回调直接丢弃；暂停时只心跳不步进。 */
  tick(timestamp, generation) {
    if (this.destroyed || generation !== this.rafGeneration) return;
    this.rafId = null;
    if (this.lastTimestamp === null) this.lastTimestamp = timestamp;
    const delta = Math.max(0, timestamp - this.lastTimestamp);
    this.lastTimestamp = timestamp;
    if (!this.paused && typeof this.lab.stepFrame === 'function') {
      this.accumulator += delta * this.currentTimeScale();
      let stepped = 0;
      while (this.accumulator >= FRAME_MS && stepped < MAX_FRAMES_PER_TICK) {
        this.lab.stepFrame(1);
        this.accumulator -= FRAME_MS;
        stepped += 1;
      }
      if (stepped >= MAX_FRAMES_PER_TICK) this.accumulator = 0; // 丢弃积压，不追帧
    }
    this.render();
    this.ensureLoop();
  }

  currentTimeScale() {
    return this.timeScaleSteps[this.timeScaleIndex] ?? 1;
  }

  setPaused(paused) {
    const next = paused === true;
    if (this.paused === next) return false;
    this.paused = next;
    this.logEvent(next ? '已暂停：虚拟时钟停走' : '已继续');
    this.render();
    this.ensureLoop();
    return true;
  }

  cycleTimeScale() {
    this.timeScaleIndex = (this.timeScaleIndex + 1) % this.timeScaleSteps.length;
    const scale = this.currentTimeScale();
    if (typeof this.lab.setTimeScale === 'function') this.lab.setTimeScale(scale);
    this.logEvent(`慢放切换：×${scale}`);
    this.render();
  }

  stepOneFrame() {
    if (this.destroyed || typeof this.lab.stepFrame !== 'function') return null;
    const now = this.lab.stepFrame(1);
    this.logEvent(`逐帧推进：now=${Math.round(now)}ms`);
    this.render();
    return now;
  }

  handleState(state) {
    if (this.destroyed) return;
    const next = snapshotReference(state);
    if (next.epoch !== this.reference.epoch) {
      this.resetTimeline(timelineResetReason(this.reference, next));
    }
    this.reference = next;
    const phase = labPhase(state);
    if (phase !== this.lastPhase) {
      this.logEvent(`阶段变化：${this.lastPhase} → ${phase}`);
      this.lastPhase = phase;
    }
    this.render();
  }

  /** 统一清旧时间轴：重开/换关/换宠/前后台/结算的唯一出口。 */
  resetTimeline(reason) {
    this.timelineGeneration += 1;
    this.frameSamples = [];
    this.imageFailures = 0;
    this.eventLog = [];
    this.rafGeneration += 1; // 旧 RAF 回调即刻作废
    if (this.rafId !== null && typeof this.cancelFrame === 'function') {
      this.cancelFrame(this.rafId);
    }
    this.rafId = null;
    this.logEvent(`时间轴已重置（${reason}，gen=${this.timelineGeneration}）`);
    this.ensureLoop();
    this.render();
  }

  applyViewportPreset(preset) {
    if (preset === null || preset === undefined) return;
    const applied = typeof this.lab.setViewport === 'function'
      ? this.lab.setViewport(preset.width, preset.height, preset.dpr) : false;
    this.logEvent(`视口预设：${preset.name} ${preset.width}×${preset.height}@${preset.dpr}${applied ? '' : '（不可用）'}`);
    this.render();
  }

  applyDpr(dpr) {
    if (!isFiniteNumber(dpr) || dpr <= 0) return;
    const viewport = this.lab.viewport ?? { width: 390, height: 844 };
    const applied = typeof this.lab.setViewport === 'function'
      ? this.lab.setViewport(viewport.width, viewport.height, dpr) : false;
    this.logEvent(`DPR 切换：${dpr}${applied ? '' : '（不可用）'}`);
    this.render();
  }

  toggleRecording() {
    if (typeof this.lab.isRecording === 'function' && this.lab.isRecording()) {
      const recording = typeof this.lab.stopRecording === 'function' ? this.lab.stopRecording() : null;
      if (recording !== null && recording !== undefined) {
        this.lastRecording = recording;
        this.lastRecordedCheckpoints = Array.isArray(this.lab.checkpoints)
          ? this.lab.checkpoints.map((checkpoint) => ({ ...checkpoint })) : null;
        this.logEvent(`录制停止：${recording.events.length} 个意图事件`);
      }
    } else if (typeof this.lab.startRecording === 'function') {
      this.lab.startRecording();
      this.logEvent('录制开始');
    }
    this.render();
  }

  exportRecordingFromPanel() {
    const json = typeof this.lab.exportRecording === 'function' ? this.lab.exportRecording() : null;
    if (json === null || json === undefined) {
      this.logEvent('导出录制：暂无录制');
    } else {
      if (this.onExport) this.onExport('recording', json);
      this.logEvent('录制已导出');
    }
    this.render();
  }

  /** 导入录制：坏 JSON/坏 schema 在此被拒绝并写入事件日志。 */
  importRecording(text) {
    try {
      const recording = parseRecording(text);
      this.pendingRecording = recording;
      this.logEvent(`导入录制成功：${recording.events.length} 事件，seed=${recording.seed}`);
      this.render();
      return { ok: true, recording };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logEvent(`导入录制被拒绝：${message}`);
      this.render();
      return { ok: false, error: message };
    }
  }

  /** 回放校验：同录制双跑指纹一致；有录制侧基线时逐检查点比对。 */
  verifyReplay() {
    const recording = this.pendingRecording ?? this.lastRecording;
    if (recording === null || recording === undefined) {
      this.logEvent('回放校验：暂无录制');
      this.render();
      return;
    }
    try {
      const first = this.lab.replayRecording(recording);
      const second = this.lab.replayRecording(recording);
      let ok = first.fingerprint === second.fingerprint
        && JSON.stringify(first.checkpoints) === JSON.stringify(second.checkpoints);
      let detail = `双跑一致，${first.checkpoints.length} 检查点，${first.frames} 帧`;
      if (recording === this.lastRecording && this.lastRecordedCheckpoints !== null) {
        const reference = this.lastRecordedCheckpoints;
        const checkpointsMatch = reference.length === first.checkpoints.length
          && reference.every((checkpoint, index) => checkpoint.at === first.checkpoints[index].at
            && checkpoint.type === first.checkpoints[index].type
            && checkpoint.fingerprint === first.checkpoints[index].fingerprint);
        ok = ok && checkpointsMatch;
        detail += checkpointsMatch ? '，录制侧基线一致' : '，录制侧基线不一致';
      }
      this.lastReplayResult = {
        ok,
        fingerprint: first.fingerprint,
        checkpoints: first.checkpoints.length,
        frames: first.frames,
      };
      this.logEvent(ok ? `回放校验通过：${detail}` : `回放校验失败：${detail}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logEvent(`回放校验失败：${message}`);
    }
    this.render();
  }

  observeFrameSample(sample = {}) {
    if (this.destroyed || !isFiniteNumber(sample?.durationMs) || sample.durationMs < 0) return false;
    this.frameSamples.push({ timestamp: sample.timestamp, durationMs: sample.durationMs });
    if (this.frameSamples.length > FRAME_SAMPLE_LIMIT) this.frameSamples.shift();
    this.render();
    return true;
  }

  observeResourceFailure(detail = {}) {
    if (this.destroyed) return this.imageFailures;
    this.imageFailures += 1;
    this.logEvent(`资源加载失败：${String(detail.source ?? 'unknown')}`);
    this.render();
    return this.imageFailures;
  }

  setActiveRAF(active) {
    this.activeRAFOverride = active === true;
    this.render();
  }

  setAudioInstances(count) {
    this.audioInstancesOverride = Number.isFinite(count) ? count : null;
    this.render();
  }

  logEvent(text) {
    const at = typeof this.lab.clock?.now === 'function' ? this.lab.clock.now() : 0;
    this.eventLog.push({ at, text });
    while (this.eventLog.length > EVENT_LOG_LIMIT) this.eventLog.shift();
  }

  getActiveRAF() {
    if (this.providers.activeRAF) return this.providers.activeRAF() === true;
    return this.activeRAFOverride === true;
  }

  getImageFailures() {
    if (this.providers.imageFailures) return this.providers.imageFailures();
    return this.imageFailures;
  }

  getAudioInstances() {
    if (this.providers.audioInstances) {
      const value = this.providers.audioInstances();
      return value === null || value === undefined ? null : value;
    }
    return this.audioInstancesOverride;
  }

  frameStats() {
    const durations = this.frameSamples.map((sample) => sample.durationMs);
    return {
      count: durations.length,
      recent: durations.length === 0 ? null : durations[durations.length - 1],
      p95: percentile95(durations),
      max: durations.length === 0 ? null : Math.max(...durations),
    };
  }

  exportDiagnostics() {
    const state = this.mount.getState();
    return JSON.stringify({
      schema: LAB_DIAGNOSTICS_SCHEMA,
      timelineGeneration: this.timelineGeneration,
      phase: labPhase(state),
      epoch: state.epoch ?? 0,
      level: state.level ?? 0,
      mode: state.mode ?? 'real',
      scene: state.scene ?? 'floating-island',
      paused: this.paused,
      timeScale: this.currentTimeScale(),
      activeRAF: this.getActiveRAF(),
      imageFailures: this.getImageFailures(),
      audioInstances: this.getAudioInstances(),
      frame: this.frameStats(),
      clockNow: typeof this.lab.clock?.now === 'function' ? this.lab.clock.now() : null,
      events: this.eventLog.slice(),
      recording: this.lastRecording === null ? null : {
        schema: this.lastRecording.schema,
        events: this.lastRecording.events.length,
      },
      replay: this.lastReplayResult,
    }, null, 2);
  }

  exportDiagnosticsFromPanel() {
    const json = this.exportDiagnostics();
    if (this.onExport) this.onExport('diagnostics', json);
    this.logEvent('诊断已导出');
    this.render();
  }

  render() {
    if (this.destroyed) return;
    const state = this.mount.getState();
    const recording = typeof this.lab.isRecording === 'function' && this.lab.isRecording();
    this.setStat('phase', `阶段：${labPhase(state)}`);
    this.setStat('epoch', `epoch：${String(state.epoch ?? 0)}`);
    this.setStat('raf', `activeRAF：${this.getActiveRAF() ? 'on' : 'off'}`);
    this.setStat('failures', `资源失败：${String(this.getImageFailures())}`);
    const stats = this.frameStats();
    this.setStat('frame', `帧耗时：最近 ${fmtMs(stats.recent)} / P95 ${fmtMs(stats.p95)} / 最大 ${fmtMs(stats.max)}（${stats.count} 帧）`);
    const audio = this.getAudioInstances();
    this.setStat('audio', `音频实例：${audio === null || audio === undefined ? '—' : String(audio)}`);
    this.setStat('timescale', `倍速：×${this.currentTimeScale()}${this.paused ? '（已暂停）' : ''}`);
    this.setStat('recording', `录制：${recording ? '进行中' : this.lastRecording ? `${this.lastRecording.events.length} 事件` : '空闲'}`);
    this.setStat('mode', `模式：${state.mode ?? 'real'}`);
    this.setStat('scene', `场景：${state.scene ?? 'floating-island'}`);
    this.logEl.textContent = this.eventLog
      .map((entry) => `[${Math.round(entry.at)}ms] ${entry.text}`)
      .join('\n');
    const pauseButton = this.actionButtons.get('pause')?.[0];
    if (pauseButton) pauseButton.textContent = this.paused ? '继续' : '暂停';
    const slowButton = this.actionButtons.get('slow')?.[0];
    if (slowButton) slowButton.textContent = `慢放 ×${this.currentTimeScale()}`;
    const recordButton = this.actionButtons.get('record')?.[0];
    if (recordButton) recordButton.textContent = recording ? '停止录制' : '开始录制';
  }

  setStat(key, text) {
    const el = this.statEls[key];
    if (el) el.textContent = text;
  }

  destroy() {
    if (this.destroyed) return false;
    this.destroyed = true;
    this.loopRunning = false;
    this.rafGeneration += 1;
    if (this.rafId !== null && typeof this.cancelFrame === 'function') this.cancelFrame(this.rafId);
    this.rafId = null;
    if (typeof this.unsubscribe === 'function') this.unsubscribe();
    return true;
  }
}

/** 便捷挂载：页面直接 mountLabControls({ lab }) 即获得 id=lab-controls 面板。 */
export function mountLabControls(options = {}) {
  return new LabControls(options);
}

export default LabControls;

// 三宠棋盘提示联动预览测试：显式 LAB fixture、LabClock、RAF 生命周期、
// 切宠清 RAF、reducedMotion 静态终态、安全区与命中。
// 验收命令：cd apps/memory-match && node --test design/canvas-lab/choreography-preview.test.mjs
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCanvasLab } from './build.mjs';
import { createPetRigDriver, petRigPhaseWindows, createPetRigDecorator } from './app.mjs';
import {
  CANVAS_LAB_CHOREOGRAPHY_PETS,
  buildChoreographyFixtures,
  createChoreographyPreview,
  DIRECTION_LAB_ANCHOR_SENTINEL,
} from './choreography-preview.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const outputDir = mkdtempSync(path.join(tmpdir(), 'canvas-lab-choreography-'));
const build = await buildCanvasLab({ outputDir });
const api = build.api;

after(() => {
  rmSync(outputDir, { recursive: true, force: true });
});

// ==================== fake DOM：仅面板所需元素（id 来自 page.html） ====================

class FakeElement {
  constructor(document, tagName) {
    this.ownerDocument = document;
    this.tagName = String(tagName).toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.textContent = '';
    this.hidden = false;
    this.disabled = false;
    this.className = '';
    this.value = '';
    this.tabIndex = 0;
    this.id = '';
    this.dataset = {};
    this.attributes = new Map();
    this.listeners = new Map();
    this.focusCalls = 0;
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name === 'id') this.id = String(value);
  }
  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(listener);
  }
  removeEventListener(type, listener) {
    this.listeners.get(type)?.delete(listener);
  }
  emit(type, event) {
    return [...(this.listeners.get(type) ?? [])].map((listener) => listener(event));
  }
  click() {
    this.focus();
    return this.emit('click', {});
  }
  focus() {
    if (this.ownerDocument) this.ownerDocument.activeElement = this;
    this.focusCalls += 1;
  }
  listenerCount(type) {
    return this.listeners.get(type)?.size ?? 0;
  }
}

class FakeCanvasElement extends FakeElement {
  constructor(document) {
    super(document, 'canvas');
    this.width = 390;
    this.height = 844;
    this.contextOps = [];
    this.context = new Proxy({}, {
      get: (_target, prop) => {
        if (typeof prop !== 'string') return undefined;
        return (...args) => {
          this.contextOps.push({ op: prop, args });
          return undefined;
        };
      },
      set: (_target, prop, value) => {
        this.contextOps.push({ op: `set:${String(prop)}`, args: [value] });
        return true;
      },
    });
  }
  getContext(type) {
    assert.equal(type, '2d');
    return this.context;
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 390, height: 844, right: 390, bottom: 844 };
  }
}

function createPanelDocument() {
  const doc = new FakeElement(null, '#document');
  const registry = new Map();
  doc.createElement = (tag) => new FakeElement(doc, tag);
  doc.getElementById = (id) => registry.get(id) ?? null;
  doc.register = (id, element) => {
    element.id = id;
    element.setAttribute('id', id);
    registry.set(id, element);
  };
  doc.visibilityState = 'visible';
  const html = readFileSync(path.join(root, 'page.html'), 'utf8');
  const tagPattern = /<([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g;
  let match = tagPattern.exec(html);
  while (match !== null) {
    const [, tag, attrs] = match;
    const idMatch = /\bid="([^"]+)"/.exec(attrs);
    if (idMatch !== null && (idMatch[1].startsWith('hint-'))) {
      doc.register(idMatch[1], tag.toLowerCase() === 'canvas'
        ? new FakeCanvasElement(doc)
        : doc.createElement(tag));
    }
    match = tagPattern.exec(html);
  }
  return { doc, registry };
}

// ==================== fake 端口 ====================

function createImageHarness() {
  const pending = [];
  const createImage = () => {
    const image = { onload: null, onerror: null, naturalWidth: 256, naturalHeight: 256 };
    let assigned = '';
    Object.defineProperty(image, 'src', {
      get: () => assigned,
      set: (value) => { assigned = String(value); pending.push(image); },
      configurable: true,
      enumerable: true,
    });
    return image;
  };
  const flush = async () => {
    while (pending.length > 0) {
      const batch = pending.splice(0, pending.length);
      for (const image of batch) image.onload?.();
      await new Promise((resolve) => setImmediate(resolve));
    }
  };
  return { createImage, flush };
}

function createFakeRaf() {
  let sequence = 0;
  const scheduled = new Map();
  return {
    requestFrame: (callback) => {
      sequence += 1;
      scheduled.set(sequence, callback);
      return sequence;
    },
    cancelFrame: (id) => scheduled.delete(id),
    tick: (timestamp) => {
      const batch = [...scheduled.values()];
      for (const id of [...scheduled.keys()]) scheduled.delete(id);
      for (const callback of batch) callback(timestamp);
      return scheduled.size;
    },
    size: () => scheduled.size,
  };
}

function createPreviewHarness(options = {}) {
  const { doc } = createPanelDocument();
  const raf = createFakeRaf();
  const imageHarness = createImageHarness();
  let clock = 0;
  const preview = createChoreographyPreview({
    document: doc,
    window: options.window ?? {},
    runtime: api,
    images: build.images,
    seed: options.seed,
    initialPetId: options.initialPetId,
    stageMode: options.stageMode,
    playing: options.playing,
    speed: options.speed,
    petRigAssets: build.petRig,
    createPetRigDriver,
    phaseWindows: petRigPhaseWindows(api, build.petRig.motion),
    decoratePetRig: createPetRigDecorator(api),
    createImage: imageHarness.createImage,
    requestFrame: raf.requestFrame,
    cancelFrame: raf.cancelFrame,
    now: () => clock,
    onState: options.onState,
  });
  return { preview, doc, raf, imageHarness };
}

async function settle(h) {
  await h.imageHarness.flush();
  await new Promise((resolve) => setImmediate(resolve));
}

// ==================== 显式 LAB fixture ====================

test('面板静态契约：page.html 携带三宠联动预览全部 id', () => {
  const html = readFileSync(path.join(root, 'page.html'), 'utf8');
  for (const id of ['hint-choreography', 'hint-chore-canvas', 'hint-pet-switcher',
    'hint-pet-pu-tong', 'hint-pet-dou-hao-wei', 'hint-pet-tuan-yi-zai',
    'hint-chore-phase', 'hint-chore-params', 'hint-chore-safe', 'hint-chore-description',
    'hint-chore-fit', 'hint-chore-details']) {
    assert.ok(html.includes(`id="${id}"`), `page.html 缺少 #${id}`);
  }
  assert.ok(html.includes('data-stage="big"'), 'page.html 默认大舞台模式');
  const css = readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.ok(css.includes('.hint-choreography'));
  assert.ok(css.includes('.hint-pet-switcher'));
  assert.ok(css.includes('#hint-chore-canvas'));
  assert.ok(css.includes('#hint-chore-fit'), 'styles.css 缺少适应窗口按钮样式');
  assert.ok(css.includes('clamp(620px,calc(100vh - 388px),844px)'), 'styles.css 缺少默认大舞台下限 620px');
  assert.ok(css.includes('.hint-choreography[data-stage="fit"]'), 'styles.css 缺少适应窗口模式');
  assert.ok(css.includes('.hint-chore-toolbar'), 'styles.css 缺少舞台工具栏样式');
  assert.ok(existsSync(path.join(root, 'choreography-preview.mjs')));
});

test('显式 LAB fixture：三宠 effect 全部来自真实 usePetSkill 函数链', () => {
  const fixtures = buildChoreographyFixtures({ runtime: api, seed: 20261121 });
  assert.deepEqual([...fixtures.keys()], CANVAS_LAB_CHOREOGRAPHY_PETS.map((pet) => pet.id));
  for (const definition of CANVAS_LAB_CHOREOGRAPHY_PETS) {
    const fixture = fixtures.get(definition.id);
    const cardIds = fixture.game.cards.map((card) => card.id);
    const effect = fixture.effect;
    assert.equal(fixture.petId, definition.id);
    assert.equal(effect.petId, definition.id);
    assert.equal(effect.kind, definition.kind);
    assert.equal(fixture.game.skillEffect, effect, 'effect 必须是真实 GameState 的一部分');
    assert.equal(fixture.game.hintUsed, true, '真实耗用技能');
    assert.equal(fixture.game.resonanceEnergy, 0, 'usePetSkill 真实耗能');
    assert.equal(fixture.game.selectedIds.length, 1, '真实首翻锚点');
    if (effect.kind === 'candidates') {
      assert.ok(effect.candidateIds.length >= 2 && effect.candidateIds.length <= 4,
        '蒲瞳候选数量须在真实 2..4 区间');
      for (const id of effect.candidateIds) {
        assert.ok(cardIds.includes(id), `candidateIds 须为真实卡 ${id}`);
        assert.notEqual(id, effect.anchorId, '候选不含锚点');
      }
      const anchor = fixture.game.cards.find((card) => card.id === effect.anchorId);
      assert.equal(anchor.isFlipped, true, '锚点真实首翻保持翻开');
    }
    if (effect.kind === 'direction') {
      assert.equal(effect.footprintCount, Math.abs(effect.rowDelta) + Math.abs(effect.columnDelta),
        'footprintCount = |Δ行|+|Δ列|');
      assert.ok(effect.footprintCount >= 1, '路径至少 1 步');
      assert.ok(['up', 'down', 'left', 'right', 'up-left', 'up-right', 'down-left', 'down-right']
        .includes(effect.direction), 'direction 须为真实八方向');
      const anchorIndex = cardIds.indexOf(effect.anchorId);
      const targetIndex = anchorIndex + effect.rowDelta * fixture.game.columns + effect.columnDelta;
      assert.ok(targetIndex >= 0 && targetIndex < cardIds.length, '方向目标须落在真实棋盘内');
    }
    if (effect.kind === 'reveal') {
      assert.equal(effect.revealedIds.length, 2, 'revealedIds 恰两张');
      assert.notEqual(effect.revealedIds[0], effect.revealedIds[1]);
      for (const id of effect.revealedIds) assert.ok(cardIds.includes(id));
      const partner = fixture.game.cards.find((card) => card.id === effect.revealedIds[1]);
      assert.equal(partner.isFlipped, true, '团翼仔真实临时翻牌');
      assert.equal(partner.symbol, fixture.game.cards.find((card) => card.id === effect.anchorId).symbol,
        'revealedIds 必须是同水果真实配对');
    }
  }
});

test('fixture 确定性：同 seed 两次构建逐字一致', () => {
  const first = buildChoreographyFixtures({ runtime: api, seed: 20261121 });
  const second = buildChoreographyFixtures({ runtime: api, seed: 20261121 });
  for (const definition of CANVAS_LAB_CHOREOGRAPHY_PETS) {
    assert.equal(JSON.stringify(first.get(definition.id).effect),
      JSON.stringify(second.get(definition.id).effect));
    assert.equal(first.get(definition.id).game.cards.map((card) => card.id + ':' + card.symbol).join(','),
      second.get(definition.id).game.cards.map((card) => card.id + ':' + card.symbol).join(','));
  }
});

// ==================== LabClock / 预览控制器 ====================

test('LabClock：真实相位窗口、casting→active→resolve、循环回 casting', async () => {
  const h = createPreviewHarness({ playing: false });
  const { preview, raf } = h;
  await settle(h);
  const windows = preview.phaseWindows();
  const presentation = api.skillPresentation.getSkillPresentation('pu-tong', 'casting');
  assert.equal(windows.casting, presentation.castingDurationMs, 'casting 窗口来自真实 skillPresentation');
  assert.equal(windows.active, presentation.resolveAfterMs - presentation.castingDurationMs,
    'active 窗口来自真实 resolveAfterMs');
  assert.equal(windows.resolve, build.petRig.motion.PHASES.resolve.durationMs, 'resolve 窗口来自 motion.js');
  assert.equal(windows.total, windows.casting + windows.active + windows.resolve);

  preview.play();
  assert.equal(raf.size(), 1, '播放时唯一 RAF');
  const epochBefore = preview.getState().epoch;
  raf.tick(1000); // 基线，不推进
  assert.equal(preview.getState().timeMs, 0);
  raf.tick(1000 + windows.casting - 1);
  assert.equal(preview.getState().phase, 'casting');
  raf.tick(1000 + windows.casting);
  assert.equal(preview.getState().phase, 'active', 'active 从真实 castingDurationMs 后开始');
  raf.tick(1000 + windows.casting + windows.active - 1);
  assert.equal(preview.getState().phase, 'active');
  raf.tick(1000 + windows.casting + windows.active);
  assert.equal(preview.getState().phase, 'resolve', 'resolve 从 resolveAfterMs 开始');
  // 走满循环：回到 casting 且 epoch 作废（新周期）。
  raf.tick(1000 + windows.casting + windows.active + windows.resolve - 1);
  assert.equal(preview.getState().phase, 'resolve');
  raf.tick(1000 + windows.casting + windows.active + windows.resolve + 5);
  assert.equal(preview.getState().phase, 'casting', '走满循环回到 casting');
  assert.equal(preview.getState().timeMs, 5, '循环只保留溢出部分');
  assert.equal(preview.getState().epoch, epochBefore + 1, '循环作废旧 epoch');
  preview.pause();
  assert.equal(raf.size(), 0);
  preview.destroy();
});

test('倍速/逐帧/时间拖动：LabClock 与帧时间戳严格一致', async () => {
  const h = createPreviewHarness({ playing: true, speed: 1 });
  const { preview, raf } = h;
  await settle(h);
  assert.equal(preview.setSpeed(0.5), true);
  raf.tick(2000);
  raf.tick(2100); // 100ms 原始墙钟 × 0.5 = 50ms LabClock。
  assert.equal(preview.getState().timeMs, 50);
  assert.equal(preview.getState().speed, 0.5);
  // 逐帧 +16ms：暂停并推进一帧。
  preview.step();
  assert.equal(preview.getState().timeMs, 66);
  assert.equal(preview.getState().playing, false);
  assert.equal(raf.size(), 0);
  // 时间拖动：任意相位内精确落点，帧 timestamp 同步。
  preview.setTime(1200);
  await settle(h);
  assert.equal(preview.getState().timeMs, 1200);
  assert.equal(preview.getFrame().timestamp, 1200, '帧时间戳与 LabClock 同钟');
  preview.setTime(999999); // 超界回绕。
  assert.equal(preview.getState().timeMs, 999999 % preview.phaseWindows().total);
  assert.equal(preview.setTime(-5), false, '负时间拒绝');
  preview.destroy();
});

test('三宠切换：旧 epoch 作废、帧内 rig/effect 同步换新、RAF 不泄漏', async () => {
  const h = createPreviewHarness({ playing: true });
  const { preview, raf, doc } = h;
  await settle(h);
  const firstEpoch = preview.getState().epoch;
  doc.getElementById('hint-pet-dou-hao-wei').click();
  await settle(h);
  const state = preview.getState();
  assert.equal(state.petId, 'dou-hao-wei');
  assert.equal(state.effectKind, 'direction');
  assert.equal(state.epoch, firstEpoch + 1, '切宠作废旧 epoch');
  assert.equal(preview.getFrame().petRig.petId, 'dou-hao-wei');
  assert.equal(preview.getFrame().petRig.choreography.effect.kind, 'direction');
  assert.ok(raf.size() <= 1, '切宠后至多一个在途 RAF');
  assert.equal(doc.getElementById('hint-pet-dou-hao-wei').getAttribute('aria-pressed'), 'true');
  assert.equal(doc.getElementById('hint-pet-pu-tong').getAttribute('aria-pressed'), 'false');

  doc.getElementById('hint-pet-tuan-yi-zai').click();
  await settle(h);
  assert.equal(preview.getState().effectKind, 'reveal');
  const revealFrame = preview.getFrame();
  assert.equal(revealFrame.petRig.choreography.effect.kind, 'reveal');
  assert.equal(revealFrame.petRig.choreography.effect.revealedIds.length, 2);

  doc.getElementById('hint-pet-pu-tong').click();
  await settle(h);
  assert.equal(preview.getState().effectKind, 'candidates');
  const candidatesFrame = preview.getFrame();
  assert.ok(candidatesFrame.petRig.choreography.effect.candidateIds.length >= 2);
  assert.equal(raf.size(), 1, '播放中恰一个 RAF');
  preview.destroy();
  assert.equal(raf.size(), 0, '销毁清 RAF');
});

test('键盘切换：方向键 roving tabindex 切宠', async () => {
  const h = createPreviewHarness({ playing: false });
  const { preview, doc } = h;
  await settle(h);
  const group = doc.getElementById('hint-pet-switcher');
  const puTong = doc.getElementById('hint-pet-pu-tong');
  group.emit('keydown', { target: puTong, key: 'ArrowRight', preventDefault() {} });
  assert.equal(preview.getState().petId, 'dou-hao-wei', 'ArrowRight 切下一宠');
  assert.equal(doc.activeElement, doc.getElementById('hint-pet-dou-hao-wei'));
  group.emit('keydown', { target: doc.getElementById('hint-pet-dou-hao-wei'), key: 'ArrowLeft', preventDefault() {} });
  assert.equal(preview.getState().petId, 'pu-tong');
  group.emit('keydown', { target: puTong, key: 'End', preventDefault() {} });
  assert.equal(preview.getState().petId, 'tuan-yi-zai');
  group.emit('keydown', { target: doc.getElementById('hint-pet-tuan-yi-zai'), key: 'Home', preventDefault() {} });
  assert.equal(preview.getState().petId, 'pu-tong');
  preview.destroy();
});

test('reducedMotion：相位静态终态、零 RAF、退出恢复进入前时间轴', async () => {
  const h = createPreviewHarness({ playing: true });
  const { preview, raf, doc } = h;
  await settle(h);
  const windows = preview.phaseWindows();
  preview.pause();
  preview.setTime(windows.casting + 300); // active 中段
  await settle(h);
  assert.equal(preview.setReduced(true), true);
  const reduced = preview.getState();
  assert.equal(reduced.reducedMotion, true);
  assert.equal(reduced.pendingRaf, 0, 'reduced 零 RAF');
  assert.equal(reduced.resumeTimeMs, windows.casting + 300, '保留进入对照前时间');
  const rig = preview.getFrame().petRig;
  assert.equal(rig.timeMs, rig.durationMs, 'rig 采样为相位静态终态');
  assert.ok(rig.choreography, 'reduced 保留静态语义（effect/路径终态）');
  assert.equal(preview.getFrame().reducedMotion, true);
  // 面板文本与 aria-live 等价存在。
  assert.ok(doc.getElementById('hint-chore-params').textContent.includes('candidateIds'));
  assert.ok(doc.getElementById('hint-chore-safe').textContent.includes('安全区'));
  assert.ok(doc.getElementById('hint-chore-description').textContent.length > 0);
  assert.equal(preview.setReduced(false), true);
  const restored = preview.getState();
  assert.equal(restored.reducedMotion, false);
  assert.equal(restored.timeMs, windows.casting + 300, '退出对照回到原时间');
  preview.destroy();
});

test('suspend/resume：离开 hints 域停表停宿主，返回对表恢复', async () => {
  const h = createPreviewHarness({ playing: true });
  const { preview, raf } = h;
  await settle(h);
  preview.setTime(700);
  await settle(h);
  assert.equal(preview.suspend(), true);
  assert.equal(preview.getState().pendingRaf, 0);
  assert.equal(preview.host.getState().running, false, '宿主停表');
  assert.equal(raf.size(), 0);
  const suspendedTime = preview.getState().timeMs;
  raf.tick(99000); // 挂起期间任何回调都不得推进 LabClock。
  raf.tick(99500);
  assert.equal(preview.getState().timeMs, suspendedTime, '挂起冻结时间轴');
  assert.equal(preview.resume(), true);
  assert.equal(preview.host.getState().running, true);
  assert.equal(preview.getState().timeMs, suspendedTime, '返回对表恢复');
  preview.pause();
  preview.destroy();
});

test('安全区与命中：active 聚焦不入棋盘安全区，命中几何不变', async () => {
  const h = createPreviewHarness({ playing: true });
  const { preview } = h;
  await settle(h);
  const windows = preview.phaseWindows();
  preview.pause();
  preview.setTime(windows.casting + windows.active / 2);
  await settle(h);
  const frame = preview.getFrame();
  const rig = frame.petRig;
  assert.ok(rig.destRect, 'active 须有聚焦 destRect');
  const board = frame.layout.board;
  const boardTop = frame.layout.safeAreaTop + board.top;
  const dest = rig.destRect;
  assert.ok(dest.x + dest.width <= board.left - 10 || dest.x >= board.left + board.width + 10
    || dest.y + dest.height <= boardTop - 10 || dest.y >= boardTop + board.height + 10,
    '宠物聚焦不得进入棋盘外扩 10px 安全区');
  const rect = api.sceneFrame.cardRectAt(frame.layout, 0);
  const hit = api.sceneFrame.cardIdAtPoint(frame, { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
  assert.equal(hit, frame.board.cards[0].id, '联动预览不得改变命中');
  const fixtureConfig = preview.fixtures.get('pu-tong').config;
  assert.equal(frame.board.cards.length, fixtureConfig.rows * fixtureConfig.columns,
    '棋盘卡数与真实关卡配置一致');
  preview.destroy();
});

test('destroy：宿主销毁、DOM 监听移除', async () => {
  const h = createPreviewHarness({ playing: true });
  const { preview, doc } = h;
  await settle(h);
  const button = doc.getElementById('hint-pet-pu-tong');
  const before = button.listenerCount('click');
  assert.equal(preview.destroy(), true);
  assert.equal(preview.host.getState().destroyed, true);
  button.click();
  assert.equal(preview.getState().petId, 'pu-tong', '销毁后点击不再切宠');
  assert.equal(button.listenerCount('click'), before - 1, '监听已移除');
});

test('舞台模式：默认 big 大舞台，适应窗口往返切换 dataset/aria/getState，非法值拒绝，销毁后失效', async () => {
  const h = createPreviewHarness({ playing: false });
  const { preview, doc } = h;
  await settle(h);
  const mount = doc.getElementById('hint-choreography');
  const fit = doc.getElementById('hint-chore-fit');
  assert.equal(preview.getState().stageMode, 'big', '默认大舞台模式');
  assert.equal(mount.getAttribute('data-stage'), 'big', '面板 data-stage=big');
  assert.equal(fit.getAttribute('aria-pressed'), 'false', '适应窗口默认未按下');
  assert.equal(fit.textContent, '适应窗口');
  assert.equal(preview.setStageMode('fit'), true);
  assert.equal(preview.getState().stageMode, 'fit');
  assert.equal(mount.getAttribute('data-stage'), 'fit', '切换写入 data-stage=fit');
  assert.equal(fit.getAttribute('aria-pressed'), 'true', '适应窗口按下态');
  assert.equal(fit.textContent, '恢复大舞台', '按钮文案随模式切换');
  assert.equal(preview.setStageMode('fit'), false, '重复同值拒绝');
  assert.equal(preview.setStageMode('huge'), false, '非法模式拒绝');
  assert.equal(fit.textContent, '恢复大舞台', '非法值不改文案');
  fit.click();
  assert.equal(preview.getState().stageMode, 'big', '点击往返恢复大舞台');
  assert.equal(mount.getAttribute('data-stage'), 'big');
  assert.equal(fit.textContent, '适应窗口');
  preview.destroy();
  fit.click();
  assert.equal(preview.getState().stageMode, 'big', '销毁后点击不再切换舞台模式');
  assert.equal(fit.listenerCount('click'), 0, '监听已移除');
});

test('舞台模式初始值：options.stageMode=fit 直接进入适应窗口', async () => {
  const h = createPreviewHarness({ playing: false, stageMode: 'fit' });
  const { preview, doc } = h;
  await settle(h);
  assert.equal(preview.getState().stageMode, 'fit');
  assert.equal(doc.getElementById('hint-choreography').getAttribute('data-stage'), 'fit');
  preview.destroy();
});

// ==================== 真假足迹（direction-lab VM）大预览接入 ====================

/** payload 路径合法性：单位步、不重复、首格=锚点、footprintCount=|Δ行|+|Δ列|。 */
function assertLegalOverlayPaths(overlay, columns) {
  const anchorCell = overlay.paths[0].cells[0];
  for (const path of overlay.paths) {
    const cells = path.cells;
    assert.ok(cells.length >= 2, `${path.stableId} 至少 2 格`);
    assert.deepEqual(cells[0], anchorCell, `${path.stableId} 首格须为锚点`);
    assert.equal(path.footprintCount,
      Math.abs(cells[cells.length - 1].row - cells[0].row) + Math.abs(cells[cells.length - 1].col - cells[0].col),
      `${path.stableId} footprintCount = |Δ行|+|Δ列|`);
    assert.equal(cells.length - 1, path.footprintCount, `${path.stableId} 步数=格数-1`);
    for (let index = 1; index < cells.length; index += 1) {
      const step = Math.abs(cells[index].row - cells[index - 1].row)
        + Math.abs(cells[index].col - cells[index - 1].col);
      assert.equal(step, 1, `${path.stableId} 相邻格须单位步`);
      assert.ok(cells[index].row >= 0 && cells[index].row * columns + cells[index].col < 30,
        `${path.stableId} 须在棋盘内`);
    }
  }
}

test('真假足迹预览契约：L6 三条路径、样式一致、净化帧 effect、揭示前零泄露', async () => {
  const h = createPreviewHarness({ playing: false });
  const { preview, doc } = h;
  await settle(h);
  doc.getElementById('hint-pet-dou-hao-wei').click();
  await settle(h);
  const windows = preview.phaseWindows();

  // casting 中段：罗盘蓄力，零脚印。
  preview.setTime(Math.round(windows.casting * 0.5));
  await settle(h);
  let overlay = preview.getFrame().directionLab;
  assert.ok(overlay, '逗号尾帧须携带真假足迹 overlay');
  assert.equal(overlay.phase, 'casting');
  assert.ok(overlay.paths.every((path) => path.landed === 0), 'casting 期零脚印');
  assert.ok(overlay.chargeProgress > 0 && overlay.chargeProgress < 1, '蓄力进度可观察');

  // active 早/中段：三条路径逐格展开。
  const earlyTime = windows.casting + windows.active * 0.3;
  preview.setTime(Math.round(earlyTime));
  await settle(h);
  overlay = preview.getFrame().directionLab;
  assert.equal(overlay.phase, 'performing');
  assert.equal(overlay.paths.length, 3, 'L6 须 3 条足迹（1 真 + 2 假）');
  assert.equal(overlay.pathCount.total, 3);
  assert.equal(new Set(overlay.paths.map((path) => path.stableId)).size, 3, 'stableId 不重复');
  assert.equal(new Set(overlay.paths.map((path) => path.styleKey)).size, 1, '真假共用同一 styleKey');
  assertLegalOverlayPaths(overlay, preview.getFrame().board.columns);
  assert.equal(overlay.truePathStableId, null, '揭示前不得暴露真路径 id');
  assert.equal(overlay.revealed, false);
  assert.ok(overlay.paths.some((path) => path.landed >= 1), 'active 早期已有脚印落地');
  const earlyLanded = overlay.paths.map((path) => path.landed);
  preview.setTime(Math.round(windows.casting + windows.active * 0.85));
  await settle(h);
  overlay = preview.getFrame().directionLab;
  assert.ok(overlay.paths.some((path, index) => path.landed > earlyLanded[index]),
    '脚印须逐格落下（early→late 递增）');

  // 净化帧 effect：anchorId 哨兵 + 零位移；真实 fixture effect 原样保留。
  const frame = preview.getFrame();
  assert.equal(frame.skill.effect.kind, 'direction');
  assert.equal(frame.skill.effect.anchorId, DIRECTION_LAB_ANCHOR_SENTINEL, '帧内锚点须哨兵化');
  assert.equal(frame.skill.effect.rowDelta, 0, '帧内 Δ行须归零（不定位同伴）');
  assert.equal(frame.skill.effect.columnDelta, 0, '帧内 Δ列须归零（不定位同伴）');
  assert.equal(frame.petRig.choreography.effect, frame.skill.effect, 'rig 联动只读同一净化 effect');
  const fixture = preview.fixtures.get('dou-hao-wei');
  assert.equal(fixture.effect.footprintCount,
    Math.abs(fixture.effect.rowDelta) + Math.abs(fixture.effect.columnDelta), '真实 fixture effect 不被改写');
  assert.equal(overlay.announcedFootprintCount, fixture.effect.footprintCount, '公告步数来自真实 effect');

  // 揭示前卡片几何演出全静止（目标卡不倾斜——真假外观一致的硬证据）。
  for (const card of frame.board.cards) {
    const performance = api.sceneFrame.sceneCardPerformanceAt(frame, card.id);
    assert.equal(performance.rotation, 0, `${card.id} 揭示前不得定向倾斜`);
    assert.equal(performance.dy, 0, `${card.id} 揭示前不得定向浮起`);
  }

  // 演完揭示：走满 casting+active → 揭示一次，resolve 相位静态回看。
  preview.setTime(windows.casting + windows.active);
  await settle(h);
  overlay = preview.getFrame().directionLab;
  assert.equal(overlay.phase, 'revealed');
  assert.equal(overlay.revealed, true);
  const truth = preview.directionLab.getTruth();
  assert.ok(truth, '宿主持有地面真相（检视出口）');
  assert.equal(overlay.truePathStableId, truth.truePathStableId, '揭示标记与真相一致');
  assert.ok(overlay.paths.every((path) => path.landed === path.footprintCount), '揭示后全部落地');
  // 面板文本：真假足迹行存在且不提前泄真。
  const facts = doc.getElementById('hint-chore-direction').textContent;
  assert.ok(facts.includes('3 条'), `真假足迹参数行（实际 ${facts}）`);
  assert.ok(facts.includes('真路径'), '揭示后参数行给出真路径');
  preview.destroy();
});

test('真假足迹交互：指针点中已落地脚印格三态循环（追踪→排除→清除）', async () => {
  const h = createPreviewHarness({ playing: false });
  const { preview, doc } = h;
  await settle(h);
  doc.getElementById('hint-pet-dou-hao-wei').click();
  await settle(h);
  const windows = preview.phaseWindows();
  preview.setTime(Math.round(windows.casting + windows.active * 0.9));
  await settle(h);
  const frame = preview.getFrame();
  const overlay = frame.directionLab;
  const target = overlay.paths.find((path) => path.landed >= 1);
  assert.ok(target, '须存在已落地足迹');
  const cell = target.cells[target.landed];
  const rect = api.sceneFrame.cardRectAt(frame.layout, cell.row * frame.board.columns + cell.col);
  const point = { clientX: rect.x + rect.width / 2, clientY: rect.y + rect.height / 2 };
  const canvas = doc.getElementById('hint-chore-canvas');
  canvas.emit('pointerdown', point);
  await settle(h);
  assert.equal(preview.directionLab.getState().paths.find((entry) => entry.stableId === target.stableId).tracked,
    true, '首次点中=追踪');
  let current = preview.getFrame().directionLab;
  assert.equal(current.response.stableId, target.stableId, '逗号尾尾迹回应沿选中足迹');
  assert.ok(current.response.headIndex >= 1, '回应头在足迹上');
  canvas.emit('pointerdown', point);
  await settle(h);
  assert.equal(preview.directionLab.getState().paths.find((entry) => entry.stableId === target.stableId).excluded,
    true, '第二次点中=排除（互斥清追踪）');
  canvas.emit('pointerdown', point);
  await settle(h);
  const cleared = preview.directionLab.getState().paths.find((entry) => entry.stableId === target.stableId);
  assert.equal(cleared.tracked, false, '第三次点中=清除');
  assert.equal(cleared.excluded, false, '第三次点中=清除');
  // 未点中（棋盘外）：不拦截、不改状态。
  canvas.emit('pointerdown', { clientX: 2, clientY: 2 });
  assert.equal(preview.directionLab.getState().paths.filter((entry) => entry.tracked || entry.excluded).length, 0);
  preview.destroy();
});

test('真假足迹确定性：同 seed 双跑 payload 逐位一致；时间回拨确定性重建', async () => {
  const first = createPreviewHarness({ playing: false, seed: 20261121 });
  const second = createPreviewHarness({ playing: false, seed: 20261121 });
  await settle(first);
  await settle(second);
  for (const harness of [first, second]) {
    harness.doc.getElementById('hint-pet-dou-hao-wei').click();
    await settle(harness);
    const windows = harness.preview.phaseWindows();
    harness.preview.setTime(Math.round(windows.casting + windows.active * 0.6));
    await settle(harness);
  }
  assert.equal(
    JSON.stringify(first.preview.getFrame().directionLab.paths),
    JSON.stringify(second.preview.getFrame().directionLab.paths),
    '同 seed 双跑足迹 VM 逐位一致',
  );
  assert.equal(
    first.preview.directionLab.getTruth().truePathStableId,
    second.preview.directionLab.getTruth().truePathStableId,
    '双跑真路径一致',
  );
  // 时间回拨：同输入重建（追踪状态复位、VM 逐位一致）。
  first.preview.directionLab.cycle('fp-0');
  first.preview.setTime(Math.round(first.preview.phaseWindows().casting + 60));
  await settle(first);
  assert.equal(first.preview.getFrame().directionLab.paths.length, 3, '回拨后会话重建');
  assert.equal(first.preview.directionLab.getState().paths.every((entry) => !entry.tracked && !entry.excluded),
    true, '回拨重建清除追踪状态');
  assert.equal(
    JSON.stringify(first.preview.directionLab.getVM()),
    JSON.stringify(second.preview.directionLab.getVM()),
    '回拨重建 VM 逐位一致（确定性）',
  );
  first.preview.destroy();
  second.preview.destroy();
});

test('真假足迹 reducedMotion：构造即静态终态并立即揭示；循环新周期重建会话', async () => {
  const h = createPreviewHarness({ playing: false });
  const { preview, doc } = h;
  await settle(h);
  doc.getElementById('hint-pet-dou-hao-wei').click();
  await settle(h);
  preview.setReduced(true);
  await settle(h);
  const overlay = preview.getFrame().directionLab;
  assert.equal(overlay.phase, 'revealed', 'reducedMotion 静态语义：构造即揭示终态');
  assert.equal(overlay.revealed, true);
  assert.ok(overlay.paths.every((path) => path.landed === path.footprintCount), '终态全部落地');
  preview.setReduced(false);
  await settle(h);
  // 循环走满（LabClock RAF 播放推进，epoch+1）→ 新周期确定性重建：
  // 追踪复位、揭示状态复位、重新演出。
  const epochBefore = preview.getState().epoch;
  preview.directionLab.cycle('fp-1');
  preview.play();
  h.raf.tick(100000); // 基线（不推进）
  const total = preview.phaseWindows().total;
  h.raf.tick(100000 + total + 40); // 走满循环 + 溢出 40ms → 新周期
  await settle(h);
  assert.equal(preview.getState().epoch, epochBefore + 1, '走满循环进入新周期');
  assert.equal(preview.getState().timeMs, 40, '循环只保留溢出部分');
  const state = preview.directionLab.getState();
  assert.equal(state.revealed, false, '新周期重新演出（未演完不揭示）');
  assert.equal(state.paths.every((entry) => !entry.tracked && !entry.excluded), true, '新周期追踪复位');
  preview.destroy();
});

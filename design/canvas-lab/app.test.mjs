// Canvas 完整关卡外壳测试：临时目录构建 + fake DOM/端口全链路。
// 验收命令：cd apps/memory-match && node --test design/canvas-lab/app.test.mjs
// 纪律：不用静态按钮演示冒充规则——胜负/解锁/营地/技能全部由真实编译 runtime
// 经 GameController 结算；fake DOM 外壳直接解析 page.html 的真实 id 集合构建。
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCanvasLab } from './build.mjs';
import { createCanvasLabApp, bootCanvasLabPage, CANVAS_LAB_APP_VERSION,
  createPetRigDriver, petRigPhaseWindows } from './app.mjs';
import { DIRECTION_LAB_ANCHOR_SENTINEL } from './choreography-preview.mjs';
import { ReplayRunner } from './replay.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const outputDir = mkdtempSync(path.join(tmpdir(), 'canvas-lab-app-'));
const build = await buildCanvasLab({ outputDir });
const api = build.api;

after(() => {
  rmSync(outputDir, { recursive: true, force: true });
});

const pagePath = path.join(root, 'page.html');
const cssPath = path.join(root, 'styles.css');
const appPath = path.join(root, 'app.mjs');

// ==================== fake DOM：外壳元素直接来自 page.html ====================

function classListFor(el) {
  const read = () => String(el.className ?? '').split(/\s+/).filter(Boolean);
  return {
    add(...names) {
      const set = new Set(read());
      for (const name of names) if (name) set.add(name);
      el.className = [...set].join(' ');
    },
    remove(...names) {
      const set = new Set(read());
      for (const name of names) set.delete(name);
      el.className = [...set].join(' ');
    },
    toggle(name, force) {
      const set = new Set(read());
      const next = force === undefined ? !set.has(name) : force === true;
      if (next) set.add(name);
      else set.delete(name);
      el.className = [...set].join(' ');
      return next === true;
    },
    contains(name) {
      return read().includes(name);
    },
  };
}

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
    this.checked = false;
    this.type = '';
    this.src = '';
    this.alt = '';
    this.style = {};
    this.dataset = {};
    this.id = '';
    this.attributes = new Map();
    this.listeners = new Map();
    this.classList = classListFor(this);
  }

  appendChild(child) {
    if (child.parentElement !== null && child.parentElement !== undefined) {
      child.parentElement.removeChild(child);
    }
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  removeChild(child) {
    const index = this.children.indexOf(child);
    if (index >= 0) this.children.splice(index, 1);
    child.parentElement = null;
    return child;
  }

  replaceChildren(...children) {
    for (const child of this.children) child.parentElement = null;
    this.children = [...children];
    for (const child of children) child.parentElement = this;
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

  click(event) {
    this.focus();
    return this.emit('click', event ?? {});
  }

  focus() {
    if (this.ownerDocument) this.ownerDocument.activeElement = this;
    this.focusCalls = (this.focusCalls ?? 0) + 1;
  }

  listenerCount(type) {
    return this.listeners.get(type)?.size ?? 0;
  }

  descendants(test) {
    const found = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (test(child)) found.push(child);
        walk(child);
      }
    };
    walk(this);
    return found;
  }
}

class FakeCanvasElement extends FakeElement {
  constructor(document) {
    super(document, 'canvas');
    this.width = 300;
    this.height = 150;
    // CSS 布局盒：默认与逻辑 SceneFrame 同尺寸（换算恒等）；测试可改写以
    // 模拟窄屏等比缩小 / 非 1:1 缩放 / 页面偏移。
    this.boundingRect = { left: 0, top: 0, right: 390, bottom: 844, width: 390, height: 844, x: 0, y: 0 };
    this.contextOps = [];
    this.contextProperties = {};
    this.contextMethods = new Map();
    this.getContextCalls = 0;
    this.context = new Proxy({}, {
      get: (_target, prop) => {
        if (typeof prop !== 'string') return undefined;
        if (Object.prototype.hasOwnProperty.call(this.contextProperties, prop)) {
          return this.contextProperties[prop];
        }
        if (!this.contextMethods.has(prop)) {
          this.contextMethods.set(prop, (...args) => {
            this.contextOps.push({ op: prop, args });
            // 多层主题背景使用真实渐变对象；fake Canvas 返回可记录的渐变而非 undefined。
            if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
              return { addColorStop: (...stop) => this.contextOps.push({ op: 'addColorStop', args: stop }) };
            }
            return undefined;
          });
        }
        return this.contextMethods.get(prop);
      },
      set: (_target, prop, value) => {
        this.contextProperties[prop] = value;
        this.contextOps.push({ op: `set:${String(prop)}`, args: [value] });
        return true;
      },
    });
  }

  getContext(type) {
    assert.equal(type, '2d');
    this.getContextCalls += 1;
    return this.context;
  }

  getBoundingClientRect() {
    return { ...this.boundingRect };
  }
}

function createFakeDocument() {
  const doc = new FakeElement(null, '#document');
  const registry = new Map();
  doc.body = new FakeElement(doc, 'body');
  doc.createElement = (tag) => new FakeElement(doc, tag);
  doc.getElementById = (id) => registry.get(id) ?? null;
  doc.register = (id, element) => {
    element.id = id;
    element.setAttribute('id', id);
    registry.set(id, element);
  };
  doc.visibilityState = 'visible';
  return { doc, registry };
}

/** 解析 page.html：以其真实 id 集合构建 fake DOM 外壳（防外壳与页面漂移）。 */
function parseShellFromPage() {
  const html = readFileSync(pagePath, 'utf8');
  const { doc } = createFakeDocument();
  const tagPattern = /<([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g;
  let match = tagPattern.exec(html);
  while (match !== null) {
    const [, tag, attrs] = match;
    const idMatch = /\bid="([^"]+)"/.exec(attrs);
    if (idMatch !== null) {
      const element = tag.toLowerCase() === 'canvas'
        ? new FakeCanvasElement(doc)
        : doc.createElement(tag);
      doc.register(idMatch[1], element);
    }
    match = tagPattern.exec(html);
  }
  return { doc, html };
}

/** 收集元素树里全部 BUTTON（弹层列表项操作按钮用）。 */
function buttonsIn(element) {
  return element.descendants((child) => child.tagName === 'BUTTON');
}

// ==================== fake 端口：调度 / 随机 / 图片 / RAF / 音频 ====================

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
    pending: () => tasks.size,
  };
}

function createImageHarness() {
  const created = [];
  const pending = [];
  const createImage = () => {
    let assigned = '';
    const image = { onload: null, onerror: null, naturalWidth: 48, naturalHeight: 48 };
    Object.defineProperty(image, 'src', {
      get: () => assigned,
      set: (value) => {
        assigned = String(value);
        pending.push(image);
      },
      configurable: true,
      enumerable: true,
    });
    created.push(image);
    return image;
  };
  const flush = async () => {
    while (pending.length > 0) {
      const batch = pending.splice(0, pending.length);
      for (const image of batch) image.onload?.();
      await new Promise((resolve) => setImmediate(resolve));
    }
  };
  return { createImage, flush, created, pending };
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
    if (name === 'src') this.src = '';
  }
}

function createAudioFactory() {
  const factory = {
    instances: [],
    playedSources: [],
    createAudio() {
      const element = new FakeAudioElement(factory);
      factory.instances.push(element);
      return element;
    },
  };
  return factory;
}

// ==================== 组装被测 app ====================

function createAppHarness(options = {}) {
  const { doc } = parseShellFromPage();
  const scheduler = createScheduler();
  const imageHarness = createImageHarness();
  const raf = createFakeRaf();
  const audioFactory = createAudioFactory();
  const storage = options.storage ?? new Map();
  const app = createCanvasLabApp({
    document: doc,
    window: options.window ?? {},
    runtime: api,
    images: options.images ?? build.images,
    audioSources: options.audioSources ?? build.audio.uris,
    petRigAssets: options.petRigAssets ?? build.petRig,
    scheduler,
    now: scheduler.now,
    frameNow: options.frameNow,
    storage,
    random: options.random ?? randomFor(options.seed ?? 20261121),
    dpr: options.dpr ?? 2,
    createImage: imageHarness.createImage,
    requestFrame: raf.requestFrame,
    cancelFrame: raf.cancelFrame,
    createAudio: audioFactory.createAudio,
    initialLevel: options.initialLevel,
    initialPet: options.initialPet,
    mode: options.mode,
    scene: options.scene,
    ambientMotion: options.ambientMotion,
    primaryTab: options.primaryTab,
    detailDomain: options.detailDomain,
    timeScale: options.timeScale,
    viewport: options.viewport,
    seed: options.seed,
    replayRunnerFactory: options.replayRunnerFactory,
    onExport: options.onExport,
    reducedMotion: options.reducedMotion,
    optionalModules: options.optionalModules,
  });
  return { app, doc, scheduler, imageHarness, raf, audioFactory, storage };
}

async function settleStage(h) {
  await h.imageHarness.flush();
  await new Promise((resolve) => setImmediate(resolve));
}

/** 指针命中：逻辑卡心 → CSS client 坐标（按 canvas 布局盒换算）→ 页面监听器
 *  经 getBoundingClientRect 反换算回 SceneFrame 逻辑坐标 → cardIdAtPoint → tapCard。
 *  换算链与真实浏览器完全一致：fake 布局盒默认恒等（390×844 @ 0,0）。 */
function tapAt(h, cardId) {
  const frame = h.app.host.frame;
  assert.ok(frame, '指针命中前舞台必须已有真实 SceneFrame');
  const index = frame.board.cards.findIndex((card) => card.id === cardId);
  assert.ok(index >= 0, `帧内找不到卡 ${String(cardId)}`);
  const rect = api.sceneFrame.cardRectAt(frame.layout, index);
  const canvas = h.doc.getElementById('stage-canvas');
  const bounds = canvas.getBoundingClientRect();
  return canvas.emit('pointerdown', {
    clientX: bounds.left + (rect.x + rect.width / 2) * bounds.width / frame.width,
    clientY: bounds.top + (rect.y + rect.height / 2) * bounds.height / frame.height,
  });
}

function finishPreview(h) {
  h.scheduler.advance(h.app.controller.config().previewSeconds * 1000);
  assert.equal(h.app.controller.game.status, 'playing');
}

function pairGroupsOf(h) {
  const groups = new Map();
  for (const card of h.app.controller.game.cards) {
    if (!groups.has(card.symbol)) groups.set(card.symbol, []);
    groups.get(card.symbol).push(card.id);
  }
  return [...groups.values()];
}

function mismatchOnce(h) {
  const cards = h.app.controller.game.cards.filter((card) => !card.isMatched && !card.isFlipped);
  const first = cards[0];
  const second = cards.find((card) => card.symbol !== first.symbol);
  assert.ok(first && second, '须存在可失配的两张牌');
  assert.equal(h.app.dispatch('tap-card', first.id), true);
  assert.equal(h.app.dispatch('tap-card', second.id), true);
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

function ownedPetStorage(petId, unlockedLevel = 10) {
  const storage = new Map();
  storage.set(api.challenge.CHALLENGE_PROGRESS_KEY,
    api.challenge.serializeChallengeProgress({ unlockedLevel }));
  storage.set(api.pets.PET_META_STORAGE_KEY, api.pets.serializePetMeta(ownedMeta(petId)));
  return storage;
}

// ==================== 构建 + 页面静态契约 ====================

test('临时目录构建产物与页面外壳静态契约：app 消费的 id 全部真实存在', () => {
  // 临时目录四产物与内存构建一致（真实 runtime + 25 PNG + 13 MP3 内嵌）。
  assert.equal(readFileSync(path.join(outputDir, 'runtime.js'), 'utf8'), build.runtimeSource);
  const imagesFile = JSON.parse(readFileSync(path.join(outputDir, 'images.json'), 'utf8'));
  assert.equal(Object.keys(imagesFile).length, 25);
  const audioFile = JSON.parse(readFileSync(path.join(outputDir, 'audio.json'), 'utf8'));
  assert.equal(Object.keys(audioFile).length, 13);

  assert.ok(existsSync(pagePath) && existsSync(cssPath) && existsSync(appPath));
  const html = readFileSync(pagePath, 'utf8');
  const css = readFileSync(cssPath, 'utf8');
  const source = readFileSync(appPath, 'utf8');

  // app.mjs 引用的每个外壳 id 都必须真实出现在 page.html。
  const referenced = new Set();
  const idPattern = /(?:\b(?:element|bind|bindInput|setText|setHidden|getElementById)\(\s*')([a-zA-Z0-9-]+)'/g;
  let match = idPattern.exec(source);
  while (match !== null) {
    referenced.add(match[1]);
    match = idPattern.exec(source);
  }
  assert.ok(referenced.size >= 40, `静态契约至少覆盖 40 个外壳 id（实际 ${referenced.size}）`);
  for (const id of referenced) {
    assert.ok(html.includes(`id="${id}"`), `page.html 缺少 app.mjs 消费的 #${id}`);
  }
  // 两个可选挂载点 + 真实模块引导。
  assert.ok(html.includes('id="lab-controls"'));
  assert.ok(html.includes('id="asset-preview"'));
  assert.ok(html.includes('src="./runtime.js"'));
  assert.ok(html.includes('src="./app.mjs"'));
  assert.ok(html.includes('href="./styles.css"'));
  for (const selector of ['.hud', '.stage-canvas', '.overlay', '.lab-mount', '.preview-banner', '.level-list', '.pet-list', '.motion-status']) {
    assert.ok(css.includes(selector), `styles.css 缺少 ${selector}`);
  }
  // 动画可观察性契约：状态横幅 + 慢放翻牌演示按钮（减少动态不静默）。
  assert.ok(html.includes('id="motion-status"'), 'page.html 缺少动画状态横幅 #motion-status');
  assert.ok(html.includes('id="button-slow-flip-demo"'), 'page.html 缺少慢放翻牌演示按钮');
  assert.ok(css.includes('.motion-status.is-off'), '减少动态关闭态须有醒目样式');
  // 响应式舞台契约（真机驳回修复项）：恒 390:844 等比，绝无固定 px 高度
  //（只缩宽不缩高会变形），窄屏由 max-width/max-height 等比收缩。
  assert.ok(css.includes('aspect-ratio:390/844'), '舞台必须显式锁定 390:844 比例');
  assert.ok(css.includes('max-width:min(100%,390px)'), '舞台宽度约束：不超容器也不超逻辑宽');
  assert.ok(css.includes('max-height:max(160px,min(844px,calc(100vh - 140px)))'),
    '舞台高度约束：视口相关封顶且不为负');
  assert.doesNotMatch(css, /height:844px/, '禁止固定 844px 高（变形根因）');
  assert.doesNotMatch(css, /\.stage-canvas\{[^}]*width:390px/, '禁止固定 390px 宽');
  // 指针坐标换算契约：CSS 坐标必须经 getBoundingClientRect 换算成逻辑坐标，
  // 不允许把 offsetX/Y（CSS 显示坐标）直接当逻辑坐标用（缩放后会点错卡）。
  assert.ok(source.includes('getBoundingClientRect'), '指针命中必须经布局盒换算');
  assert.ok(source.includes('clientX') && source.includes('clientY'));
  assert.doesNotMatch(source, /offset[XY]/, '外壳不得再消费未换算的 offsetX/Y');
  assert.doesNotMatch(source, /style\.width|style\.height/,
    '不得写内联 px 宽高顶掉 CSS 响应式约束');
  // 规则零实现：外壳不自带结算/延时/配对常量与评分，只装配真实模块并转交意图。
  for (const forbidden of [
    /MISMATCH_DELAY_MS|PREVIEW_TICK_MS|COUNTDOWN_TICK_MS/,
    /calculateFinalScore|applyLevelReward|completeLevel|resolveMismatch\s*\(/,
    /\bwx\./,
  ]) {
    assert.doesNotMatch(source, forbidden);
  }
  assert.ok(source.includes("from './game-controller.mjs'"));
  assert.ok(source.includes("from './browser-audio.mjs'"));
  assert.ok(source.includes("from './browser-stage-host.mjs'"));
  assert.ok(source.includes("from './choreography-preview.mjs'"), 'app.mjs 须接入三宠联动预览模块');
  // 棋盘提示三宠联动大预览：外壳 id 与样式静态契约（舞台为主布局）。
  for (const id of ['hint-choreography', 'hint-chore-canvas', 'hint-pet-switcher',
    'hint-pet-pu-tong', 'hint-pet-dou-hao-wei', 'hint-pet-tuan-yi-zai',
    'hint-chore-phase', 'hint-chore-params', 'hint-chore-safe', 'hint-chore-description',
    'hint-chore-fit', 'hint-chore-details']) {
    assert.ok(html.includes(`id="${id}"`), `page.html 缺少联动预览 #${id}`);
  }
  assert.ok(html.includes('data-stage="big"'), 'page.html 联动预览默认大舞台');
  assert.ok(css.includes('.hint-choreography'), 'styles.css 缺少 .hint-choreography');
  assert.ok(css.includes('.hint-pet-switcher'), 'styles.css 缺少 .hint-pet-switcher');
  assert.ok(css.includes('#hint-chore-canvas'), 'styles.css 缺少 #hint-chore-canvas');
  assert.ok(css.includes('#hint-chore-fit'), 'styles.css 缺少适应窗口控件样式');
  assert.ok(css.includes('clamp(620px,calc(100vh - 388px),844px)'), 'styles.css 缺少默认大舞台 620px 下限');
  assert.ok(css.includes('.hint-choreography[data-stage="fit"]'), 'styles.css 缺少适应窗口模式规则');
  assert.ok(css.includes(':has(#detail-preview[data-domain="hints"])'), 'styles.css 缺少 hints 域舞台优先收纳规则');
  // 帧时钟锚点：frameForState 必须用与 RAF 同钟的 frameNow()，禁止回退常量 0
  //（startedAt=0 与 RAF 大时间戳脱钩 → 翻面在首个 RAF tick 即被 prune，瞬跳）。
  assert.ok(source.includes('const timestamp = frameNow();'), 'app.mjs 帧时间戳锚点缺失');
  assert.ok(source.includes('petRig,\n      timestamp,'), 'PetRig 部件须与帧时间戳同钟入帧');
  assert.doesNotMatch(source, /timestamp:\s*0,/, 'app.mjs 不得回退常量 0 帧时间戳');
  assert.ok(source.includes('controller.tapCard'));
  assert.ok(source.includes('handleTouch'));
  assert.ok(source.includes('buildSceneFrame'));
});

test('三一级 Tab 静态契约：关卡/演出/背景、ARIA、键盘与真实场景 ID', () => {
  const html = readFileSync(pagePath, 'utf8');
  const css = readFileSync(cssPath, 'utf8');
  for (const id of ['primary-tabs', 'tab-game', 'tab-details', 'tab-background', 'panel-game', 'panel-details', 'panel-background', 'workbench-stage', 'left-sidebar', 'right-sidebar', 'detail-tabs', 'detail-preview', 'detail-play', 'detail-speed', 'detail-step', 'detail-time', 'detail-zoom', 'scene-grid', 'button-resonance-demo', 'resonance-status', 'button-ambient-motion', 'background-safe-area']) {
    assert.ok(html.includes(`id="${id}"`), `三 Tab 外壳缺少 #${id}`);
  }
  assert.match(html, /id="primary-tabs"[^>]*role="tablist"/);
  assert.equal((html.match(/role="tab"/g) ?? []).length, 6, '三一级 + 三二级 tab');
  assert.ok((html.match(/role="tabpanel"/g) ?? []).length >= 4);
  assert.ok(html.indexOf('id="panel-game"') < html.indexOf('id="panel-details"')
    && html.indexOf('id="panel-details"') < html.indexOf('id="panel-background"'));
  for (const id of ['floating-island', 'mint-forest', 'starry-camp']) {
    assert.ok(html.includes(`id="scene-canvas-${id}"`));
    assert.ok(html.includes(`id="scene-static-${id}"`));
  }
  assert.doesNotMatch(html, /mint-grove|starlit-camp/, '旧场景别名会被 SceneFrame 归一为 null');
  for (const domain of ['pet-rig', 'cards', 'hints', 'background']) assert.ok(html.includes(`data-asset-domain="${domain}"`));
  assert.ok(css.includes('.detail-preview') && css.includes('.scene-grid') && css.includes(':focus-visible'));
  assert.ok(css.includes('@media (prefers-reduced-motion:reduce)'));
});

test('PC 1440×900 与 1280×800：逻辑画布等比、侧栏可达且自由宠物切换清旧局', async () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }]) {
    const h = createAppHarness({ mode: 'free', viewport, dpr: 2 });
    await settleStage(h);
    const { app, doc } = h;
    assert.equal(app.getState().mode, 'free');
    assert.deepEqual(app.getState().app.viewport, { width: viewport.width, height: viewport.height, safeAreaTop: 47 });
    assert.equal(app.host.frame.width, 390);
    assert.equal(app.host.frame.height, 844);
    assert.equal(doc.getElementById('stage-canvas').width, 780);
    assert.ok(doc.getElementById('left-sidebar') && doc.getElementById('right-sidebar'));
    const expected = new Map([['pu-tong', 'candidates'], ['dou-hao-wei', 'direction'], ['tuan-yi-zai', 'reveal']]);
    for (const [petId, kind] of expected) {
      doc.getElementById(`pet-choice-${petId}`).click();
      assert.equal(app.controller.petMeta.activePetId, petId);
      assert.equal(app.controller.game.status, 'preview');
      assert.equal(app.controller.game.skillEffect, null);
      assert.equal(app.controller.skillPhase, 'idle');
      assert.equal(app.host.getState().scheduled, false);
      finishPreview(h);
      doc.getElementById('button-first-flip').click();
      assert.equal(app.controller.game.selectedIds.length, 1);
      doc.getElementById('button-skill').click();
      assert.equal(app.controller.game.skillEffect.kind, kind);
      assert.equal(app.controller.game.resonanceEnergy, 0);
    }
    assert.equal(app.dispatch('set-dpr', { dpr: 3 }), true);
    await settleStage(h);
    assert.equal(doc.getElementById('stage-canvas').width, 1170);
    assert.equal(app.dispatch('set-scene', { scene: 'starry-camp' }), true);
    assert.equal(doc.body.dataset.scene, 'starry-camp');
    assert.equal(app.host.frame.scene, 'starry-camp', '场景必须进入真实 SceneFrame，不能只改 label');
    assert.equal(app.dispatch('set-mode', { mode: 'real' }), true);
    assert.equal(app.controller.mode, 'real');
    assert.equal(app.controller.petMeta.activePetId, null);
    app.destroy();
  }
});

// ==================== 完整关卡链：L1 首翻→配对→结算→营地→解锁→选关 ====================

test('完整链 L1：预览锁盘→指针真实命中配对→胜负结算→营地兑换→解锁选关→L2 携带', async () => {
  const h = createAppHarness();
  const { app, doc, scheduler, audioFactory, storage, imageHarness } = h;
  await settleStage(h);
  const canvas = doc.getElementById('stage-canvas');

  // 首帧：预览横幅 + DPR backing store + 真实图片加载（L1 = 2 对 → 2 张水果 data URI）。
  assert.equal(app.controller.game.status, 'preview');
  assert.equal(doc.getElementById('preview-banner').hidden, false);
  assert.equal(doc.getElementById('preview-seconds').textContent, '2');
  assert.equal(canvas.width, 780, 'backing store = 390 × DPR2');
  assert.equal(canvas.height, 1688);
  assert.ok(app.host.getMetrics().renderedFrames >= 1);
  assert.equal(imageHarness.created.length, 2);
  assert.ok(imageHarness.created.every((image) => image.src.startsWith('data:image/png;base64,')));
  assert.ok(doc.getElementById('hud-level-label').textContent.endsWith('第 1 关'));
  assert.equal(doc.getElementById('hud-island').textContent, '初芽岛');
  assert.equal(doc.getElementById('hud-time').textContent, '00:30', '预览期即显示限时口径');
  assert.equal(doc.getElementById('hud-moves').textContent,
    `0 / ${api.challenge.requireLevelConfig(1).moveLimit}`);
  assert.equal(doc.getElementById('hud-progress').textContent, '0 / 2 对共鸣');
  assert.equal(doc.getElementById('companion-image').hidden, true, '新档无宠物');

  // 预览阶段锁盘：dispatch 与指针都被真实规则拒绝。
  const previewCardId = app.controller.game.cards[0].id;
  assert.equal(app.dispatch('tap-card', previewCardId), false);
  tapAt(h, previewCardId);
  assert.equal(app.controller.game.selectedIds.length, 0);

  // 预览结束 → 计时开始（真实 tickCountdown 推进 HUD）。
  scheduler.advance(2000);
  await settleStage(h);
  assert.equal(app.controller.game.status, 'playing');
  assert.equal(doc.getElementById('hud-time').textContent, '00:30');
  assert.equal(doc.getElementById('preview-banner').hidden, true);
  assert.equal(doc.getElementById('button-skill').disabled, true, '无宠物技能按钮禁用');

  // 首翻 + 配对：指针 → cardIdAtPoint → tapCard 真实链。
  const groups = pairGroupsOf(h);
  tapAt(h, groups[0][0]);
  assert.equal(app.controller.game.selectedIds.length, 1);
  assert.equal(audioFactory.playedSources.includes(build.audio.uris['card-flip']), true, '首翻翻牌音效');
  tapAt(h, groups[0][1]);
  assert.equal(app.controller.game.cards.filter((card) => card.isMatched).length, 2);
  assert.equal(doc.getElementById('hud-progress').textContent, '1 / 2 对共鸣');
  assert.equal(audioFactory.playedSources.includes(build.audio.uris.match), true, '配对音效');

  // 第二对用 dispatch 意图入口完成胜利。
  assert.equal(app.dispatch('tap-card', groups[1][0]), true);
  assert.equal(app.dispatch('tap-card', groups[1][1]), true);
  assert.equal(app.controller.game.status, 'won');
  await settleStage(h);

  // 胜负结算：shared result VM → DOM。
  assert.equal(doc.getElementById('result-overlay').hidden, false);
  assert.equal(doc.getElementById('result-title').textContent, '浮岛共鸣！');
  assert.equal(doc.getElementById('result-subtitle').textContent, '这座浮岛的记忆被点亮了');
  const finalScore = app.controller.finalScore;
  assert.equal(doc.getElementById('result-final-score').textContent,
    String(finalScore).replace(/\B(?=(\d{3})+(?!\d))/g, ','));
  assert.ok(doc.getElementById('result-stars').textContent.includes('★'));
  assert.equal(doc.getElementById('button-result-next').disabled, false);
  assert.equal(doc.getElementById('button-result-camp').disabled, false);
  assert.ok(audioFactory.playedSources.includes(build.audio.uris.win), '胜利音效');
  assert.deepEqual(
    JSON.parse(storage.get(api.challenge.CHALLENGE_PROGRESS_KEY)), { unlockedLevel: 2 });

  // 营地：首通奖励 + 兑换蒲瞳 + 携带。
  assert.equal(app.dispatch('open-camp'), true);
  assert.equal(doc.getElementById('pet-collection-overlay').hidden, false);
  assert.equal(doc.getElementById('pet-collection-title').textContent, '共鸣营地');
  assert.equal(doc.getElementById('pet-camp-reward').hidden, false);
  assert.equal(doc.getElementById('pet-camp-reward').textContent, '本局奖励：首通 +40 记忆碎片');
  assert.equal(doc.getElementById('pet-fragments').textContent, '40');
  const petList = doc.getElementById('pet-collection-list');
  assert.equal(petList.children.length, 3);
  const putongItem = petList.children.find((li) => li.dataset.petId === 'pu-tong');
  assert.ok(putongItem.className.includes('is-redeemable'));
  buttonsIn(putongItem)[0].click();
  assert.equal(app.controller.petMeta.fragments, 0);
  assert.equal(app.controller.petMeta.activePetId, 'pu-tong');
  const carriedItem = doc.getElementById('pet-collection-list')
    .children.find((li) => li.dataset.petId === 'pu-tong');
  assert.ok(carriedItem.className.includes('is-carried'), '兑换后即携带');
  assert.ok(audioFactory.playedSources.includes(build.audio.uris.redeem), '兑换音效');

  // 营地继续 → L2 预览（6 卡 + 携带宠物图预载 + companion 显示内嵌蒲瞳）。
  assert.equal(doc.getElementById('button-pet-camp-next').hidden, false);
  assert.equal(app.dispatch('camp-next'), true);
  await settleStage(h);
  assert.equal(app.controller.level, 2);
  assert.equal(app.controller.game.status, 'preview');
  assert.equal(app.controller.game.cards.length, 6);
  assert.equal(doc.getElementById('result-overlay').hidden, true);
  assert.equal(doc.getElementById('companion-image').hidden, false);
  assert.equal(doc.getElementById('companion-image').src, build.images['/assets/pets/pu-tong.png']);
  assert.equal(doc.getElementById('companion-name').textContent, '蒲瞳');
  // L1 2 水果 + L2 3 水果 + 蒲瞳宠物图 + 技能层 7 张蒲瞳分镜（skillImageSources
  // 对携带蒲瞳的帧常备预载——真实生产行为）+ PetRig 蒲瞳 atlas data URI
  // （rig 入帧即预载，切宠前只此一份）= 12 个真实 Image 实例。
  assert.equal(imageHarness.created.length, 12);
  assert.ok(imageHarness.created.some((image) => image.src === build.images['/assets/pets/pu-tong.png']));

  // 锁关：未解锁关不得建局。
  assert.equal(app.dispatch('choose-level', 3), false);
  assert.equal(app.controller.level, 2);

  // 选关弹层：shared level-select VM → 列表 + 锁关态。
  assert.equal(app.dispatch('open-level-select'), true);
  assert.equal(doc.getElementById('level-select-overlay').hidden, false);
  assert.ok(doc.getElementById('level-select-progress').textContent.includes('已抵达 2 / 10'));
  const levelList = doc.getElementById('level-select-list');
  assert.equal(levelList.children.length, 10);
  const level3 = levelList.children.find((li) => li.dataset.level === '3');
  assert.ok(level3.className.includes('is-locked'));
  assert.equal(buttonsIn(level3)[0].disabled, true);
  buttonsIn(level3)[0].click();
  assert.equal(app.controller.level, 2, '锁关按钮点击不建局');
  const level1 = levelList.children.find((li) => li.dataset.level === '1');
  buttonsIn(level1)[0].click();
  assert.equal(app.controller.level, 1);
  assert.equal(app.controller.game.status, 'preview');
  assert.equal(doc.getElementById('level-select-overlay').hidden, true);

  // 只读口径：浅冻结快照 + 挂载三件套。
  const state = app.getState();
  assert.ok(Object.isFrozen(state));
  assert.equal(state.app.version, CANVAS_LAB_APP_VERSION);
  assert.deepEqual(state.mountedOptionalModules, []);
  assert.equal(state.stage.running, true);
  assert.equal(state.view.hud.level, 1);
  app.destroy();
});

// ==================== 指针坐标换算：CSS 缩放 / DPR / 四角命中 ====================

test('指针换算：非 1:1 宽高缩放 + 页面偏移 + DPR=2 下四角命中，指针打完 L1→营地→L2', async () => {
  const h = createAppHarness({ dpr: 2 });
  const { app, doc, scheduler, storage } = h;
  await settleStage(h);
  const canvas = doc.getElementById('stage-canvas');

  // backing store = 逻辑 390×844 × DPR2 = 780×1688；CSS 布局盒却显示 300×700
  // 且带 (40,25) 页面偏移：x 轴 0.769、y 轴 0.829（刻意非 1:1）。
  // 换算只依赖布局盒与逻辑尺寸：DPR backing store 不参与命中。
  assert.equal(canvas.width, 780);
  assert.equal(canvas.height, 1688);
  canvas.boundingRect = { left: 40, top: 25, right: 340, bottom: 725, width: 300, height: 700, x: 40, y: 25 };
  const tapCardByPointer = (cardId) => {
    const frame = app.host.frame;
    const index = frame.board.cards.findIndex((card) => card.id === cardId);
    assert.ok(index >= 0, `帧内找不到卡 ${String(cardId)}`);
    const rect = api.sceneFrame.cardRectAt(frame.layout, index);
    canvas.emit('pointerdown', {
      clientX: 40 + (rect.x + rect.width / 2) * 300 / frame.width,
      clientY: 25 + (rect.y + rect.height / 2) * 700 / frame.height,
    });
  };

  // 预览期指针换算后仍被真实规则拒绝（锁盘）。
  const previewCardId = app.controller.game.cards[0].id;
  tapCardByPointer(previewCardId);
  assert.equal(app.controller.game.selectedIds.length, 0);
  finishPreview(h);

  // 四角命中：L1 为 2×2 = 4 张牌（棋盘四角）。捕获 onCardTap 验证每次点击
  // 命中的都是各自真实 cardId（若用未换算的 CSS 坐标必然点错卡）。
  const frame = app.host.frame;
  const originalOnCardTap = app.host.onCardTap;
  const hits = [];
  app.host.onCardTap = (id) => { hits.push(id); return originalOnCardTap(id); };
  const expectedCornerIds = [];
  for (let index = 0; index < frame.board.cards.length; index += 1) {
    const rect = api.sceneFrame.cardRectAt(frame.layout, index);
    expectedCornerIds.push(frame.board.cards[index].id);
    canvas.emit('pointerdown', {
      clientX: 40 + (rect.x + rect.width / 2) * 300 / frame.width,
      clientY: 25 + (rect.y + rect.height / 2) * 700 / frame.height,
    });
  }
  assert.deepEqual(hits, expectedCornerIds, '非 1:1 缩放 + DPR2 下四角各自命中真实 cardId');
  app.host.onCardTap = originalOnCardTap;

  // 失配窗口若被四连点触发，等真实 resolver 盖回后按配对组指针打完 L1。
  scheduler.advance(700);
  const groups = pairGroupsOf(h);
  for (const pair of groups) {
    const card = app.controller.game.cards.find((entry) => entry.id === pair[0]);
    if (card.isMatched) continue;
    tapCardByPointer(pair[0]);
    tapCardByPointer(pair[1]);
  }
  assert.equal(app.controller.game.status, 'won', '换算链下指针打完 L1');
  await settleStage(h);
  assert.equal(doc.getElementById('result-overlay').hidden, false);
  assert.deepEqual(
    JSON.parse(storage.get(api.challenge.CHALLENGE_PROGRESS_KEY)), { unlockedLevel: 2 });

  // 营地 → L2：新帧新布局，指针换算继续命中（L2 6 张 2×3）。
  assert.equal(app.dispatch('open-camp'), true);
  assert.equal(app.dispatch('camp-next'), true);
  await settleStage(h);
  assert.equal(app.controller.level, 2);
  assert.equal(app.controller.game.status, 'preview');
  finishPreview(h);
  const l2Groups = pairGroupsOf(h);
  tapCardByPointer(l2Groups[0][0]);
  assert.deepEqual(app.controller.game.selectedIds, [l2Groups[0][0]], 'L2 换算链首翻命中目标卡');
  tapCardByPointer(l2Groups[0][1]);
  assert.equal(app.controller.game.cards.filter((card) => card.isMatched).length, 2);
  app.destroy();
});

test('指针换算：窄屏等比缩小（0.71×）与放大（1.2×）布局盒下完整可玩', async () => {
  // 320×568 窄屏：舞台等比缩到 ~278×601（0.713×）；布局盒仍居中带边距。
  for (const bounds of [
    { left: 21, top: 260, right: 299, bottom: 861, width: 278, height: 601, x: 21, y: 260 },
    { left: -12, top: -30, right: 456, bottom: 985, width: 468, height: 1015, x: -12, y: -30 },
  ]) {
    const h = createAppHarness({ dpr: 2 });
    await settleStage(h);
    const canvas = h.doc.getElementById('stage-canvas');
    canvas.boundingRect = { ...bounds };
    finishPreview(h);
    const groups = pairGroupsOf(h);
    for (const pair of groups) {
      h.doc.getElementById('stage-canvas'); // 保持引用明确
      const frame = h.app.host.frame;
      for (const cardId of pair) {
        const index = frame.board.cards.findIndex((card) => card.id === cardId);
        const rect = api.sceneFrame.cardRectAt(frame.layout, index);
        canvas.emit('pointerdown', {
          clientX: bounds.left + (rect.x + rect.width / 2) * bounds.width / frame.width,
          clientY: bounds.top + (rect.y + rect.height / 2) * bounds.height / frame.height,
        });
      }
    }
    assert.equal(h.app.controller.game.status, 'won', `布局盒 ${bounds.width}×${bounds.height} 下指针完整通关`);
    h.app.destroy();
  }
});

// ==================== 锁关 / 锁盘：规则拒绝而非按钮演示 ====================

test('锁盘三态：预览、双选失配窗口、技能展示期都拒绝翻牌（含指针路径）', async () => {
  const h = createAppHarness();
  const { app, scheduler } = h;
  await settleStage(h);

  // 锁关：进度只有 L1，L2 不能建局。
  assert.equal(app.dispatch('choose-level', 2), false);
  assert.equal(app.controller.level, 1);

  // 预览锁盘。
  finishPreview(h);

  // 失配双选窗口锁盘：第三张 dispatch 与指针均被拒绝。
  mismatchOnce(h);
  assert.equal(app.controller.game.selectedIds.length, 2);
  const candidates = app.controller.game.cards.filter((card) => !card.isMatched && !card.isFlipped);
  const thirdId = candidates[0].id;
  assert.equal(app.dispatch('tap-card', thirdId), false);
  tapAt(h, thirdId);
  assert.equal(app.controller.game.selectedIds.length, 2, '指针同样走 tapCard 守卫');
  assert.equal(app.controller.game.moves, 1);
  scheduler.advance(700);
  assert.equal(app.controller.game.selectedIds.length, 0, '失配由真实 resolver 700ms 盖回');
  assert.ok(app.controller.game.cards.every((card) => !card.isFlipped));

  // 技能展示期锁盘（蒲瞳候选区域展示中）。
  const pet = createAppHarness({ storage: ownedPetStorage('pu-tong'), initialLevel: 6 });
  await settleStage(pet);
  finishPreview(pet);
  assert.equal(pet.app.dispatch('tap-card', pet.app.controller.game.cards[0].id), true);
  assert.equal(pet.app.dispatch('use-skill'), true);
  assert.notEqual(pet.app.controller.game.skillEffect, null);
  const otherId = pet.app.controller.game.cards.find((card) => !card.isFlipped && !card.isMatched).id;
  assert.equal(pet.app.dispatch('tap-card', otherId), false, '技能展示期翻牌被拒');
  pet.scheduler.advance(1300);
  assert.equal(pet.app.controller.game.skillEffect, null, '技能 resolve 后解锁');
  assert.equal(pet.app.dispatch('tap-card', otherId), true);
  app.destroy();
  pet.app.destroy();
});

// ==================== 技能连续帧 + 减少动态 + 资源真实绘制 ====================

test('三宠技能帧：真实 SceneFrame 交给宿主、蒲瞳分镜 data URI 预载与绘制、连续 RAF', async () => {
  const h = createAppHarness({ storage: ownedPetStorage('pu-tong'), initialLevel: 6 });
  const { app, doc, imageHarness, raf, audioFactory } = h;
  await settleStage(h);
  const canvas = doc.getElementById('stage-canvas');
  assert.equal(canvas.width, 780);
  // L6 = 10 对 → 10 水果 + 蒲瞳宠物图 + 技能层 7 张蒲瞳分镜（skillImageSources
  // 对携带蒲瞳的帧常备预载）+ PetRig 蒲瞳 atlas data URI（rig 部件渲染预载）
  // = 19 个真实 Image（全部 data URI）。
  assert.equal(imageHarness.created.length, 19);
  assert.ok(imageHarness.created.every((image) => image.src.startsWith('data:image/png;base64,')));
  // 真实绘制：drawImage 消费的都是内嵌 data URI 图片。
  const drawnBefore = canvas.contextOps.filter((entry) => entry.op === 'drawImage');
  assert.ok(drawnBefore.length >= 10, '预览期全牌面真实绘制');
  assert.ok(drawnBefore.every((entry) => entry.args[0].src.startsWith('data:image/png;base64,')));

  finishPreview(h);
  app.dispatch('tap-card', app.controller.game.cards[0].id);
  assert.equal(app.dispatch('use-skill'), true);
  await settleStage(h);
  assert.equal(app.controller.skillPhase, 'casting');
  assert.equal(app.host.frame.skill.effect.kind, 'candidates');
  assert.ok(app.host.frame.skill.effect.candidateIds.length > 0);
  assert.equal(raf.size(), 1, 'casting 技能帧调度唯一连续 RAF');
  assert.ok(audioFactory.playedSources.includes(build.audio.uris['putong-cast']), '施放音效');

  // 蒲瞳 7 张分镜仍以 data URI 预载（skillImageSources 重映射，active 期棋盘候选
  // 扫描消费）；PetRig 接管中央本体后 companion 分镜整图不再覆盖部件。
  const putongSources = api.putongRenderer.PUTONG_CANVAS_IMAGE_SOURCES
    .map((source) => build.images[source]);
  assert.equal(putongSources.length, 7);
  for (const source of putongSources) {
    assert.ok(imageHarness.created.some((image) => image.src === source), `分镜预载：${source.slice(0, 48)}`);
  }
  const drawnSources = canvas.contextOps
    .filter((entry) => entry.op === 'drawImage')
    .map((entry) => entry.args[0].src);
  // 部件切片（9 参 drawImage 消费 atlas data URI）真实绘制。
  const rigSlices = canvas.contextOps
    .filter((entry) => entry.op === 'drawImage' && entry.args.length === 9
      && entry.args[0].src === build.petRig.atlases['pu-tong']);
  assert.ok(rigSlices.length >= 5, `蒲瞳部件切片须真实绘制（实际 ${rigSlices.length}）`);
  assert.ok(drawnSources.every((source) => !putongSources.includes(source)),
    'PetRig 接管期不得再用蒲瞳 companion 分镜整图覆盖部件本体');

  // RAF tick：连续帧推进（时间戳来自 RAF）。
  const framesBefore = app.host.getMetrics().renderedFrames;
  raf.tick(120);
  assert.equal(app.host.getMetrics().renderedFrames, framesBefore + 1);
  assert.equal(raf.size(), 1, '渲染后仍恰一个在途回调');

  // 减少动态：关按钮切换 → 帧带 reducedMotion → 撤回连续 RAF。
  doc.getElementById('button-reduced-motion').click();
  assert.equal(app.controller.reducedMotion, true);
  await settleStage(h);
  assert.equal(raf.size(), 0, 'reducedMotion 技能帧不连续渲染');
  assert.equal(doc.getElementById('button-reduced-motion').getAttribute('aria-pressed'), 'true');
  assert.ok(doc.body.classList.contains('is-reduced'));
  assert.equal(app.host.frame.reducedMotion, true);
  doc.getElementById('button-reduced-motion').click();
  assert.equal(app.controller.reducedMotion, false);
  await settleStage(h);
  assert.equal(raf.size(), 1, '恢复动态重新调度连续帧');

  // 技能 resolve（真实 1200ms）→ 控制器回 idle；PetRig resolve 收尾补满 900ms
  // 连续帧（同一宿主 RAF、同一帧时钟），走满后停表。
  h.scheduler.advance(1300);
  assert.equal(app.controller.skillPhase, 'idle');
  assert.equal(app.controller.game.skillEffect, null);
  await settleStage(h);
  assert.equal(app.getState().app.petRig.phase, 'resolve', '控制器回 idle 后驱动器补 resolve 收尾');
  assert.equal(app.host.frame.petRig.choreography.effect.kind, 'candidates', 'resolve 只保留同 epoch 的真实 effect 快照');
  assert.equal(app.host.frame.petRig.choreography.phase, 'resolve');
  assert.equal(raf.size(), 1, 'resolve 收尾演出保持唯一连续 RAF');
  raf.tick(h.scheduler.now() + 1000);
  assert.equal(raf.size(), 0, 'resolve 收尾走满 900ms 后停表');
  assert.equal(app.host.frame.petRig.phase, 'resolve', '终态帧保留 resolve 收尾姿势');
  app.destroy();
});

// ==================== PetRig 真实部件演出（build/app/host 全链接入） ====================

test('PetRig 驱动器与 frameForState 部件快照：烘焙坐标、相位窗口同钟、确定性', async () => {
  const manifest = build.petRig.manifest;
  const motion = build.petRig.motion;
  // 相位窗口从真实 skillPresentation 读取：宠物演出与技能/棋盘/音频同钟。
  const windows = petRigPhaseWindows(api, motion);
  const presentation = api.skillPresentation.getSkillPresentation('pu-tong', 'casting');
  assert.equal(windows.casting, presentation.castingDurationMs);
  assert.equal(windows.active, presentation.resolveAfterMs - presentation.castingDurationMs);
  assert.equal(windows.resolve, motion.PHASES.resolve.durationMs);

  // 纯驱动器：同 (petId, phase, timestamp, reducedMotion) 采样逐字节一致。
  const driver = createPetRigDriver({
    manifest, atlases: build.petRig.atlases, motion, phaseWindows: windows,
  });
  driver.observe('pu-tong', 'active', 7, 500, false);
  const first = driver.sample(500, false);
  const second = driver.sample(500, false);
  assert.equal(JSON.stringify(first), JSON.stringify(second), '采样必须纯函数确定');
  assert.equal(first.petId, 'pu-tong');
  assert.equal(first.phase, 'active');
  assert.equal(first.parts.length, manifest.pets['pu-tong'].parts.length);
  // 烘焙坐标契约（与 pet-rig preview.js 逐位等价）：translate=localOrigin-sourceRect+姿势，
  // pivot=pivot-localOrigin+sourceRect（atlas 像素枢轴）。
  const part = manifest.pets['pu-tong'].parts.find((entry) => entry.id === 'body');
  const pose = motion.sampleTimeline(
    motion.buildTimeline(manifest, 'pu-tong', 'active'), first.timeMs, {}).parts.body;
  const vm = first.parts.find((entry) => entry.id === 'body');
  assert.equal(vm.translate.x, part.localOrigin.x - part.sourceRect.x + pose.translate.x);
  assert.equal(vm.translate.y, part.localOrigin.y - part.sourceRect.y + pose.translate.y);
  assert.equal(vm.pivot.x, part.pivot.x - part.localOrigin.x + part.sourceRect.x);
  assert.equal(vm.pivot.y, part.pivot.y - part.localOrigin.y + part.sourceRect.y);
  assert.deepEqual(vm.sourceRect, part.sourceRect);
  assert.equal(vm.zIndex, part.zIndex);
  // reducedMotion：忽略传入时间，直接返回相位静态终态。
  const reduced = driver.sample(1, true);
  assert.equal(reduced.timeMs, motion.PHASES.active.durationMs);
  const terminal = driver.sample(500 + windows.active + 100, false);
  assert.equal(terminal.timeMs, motion.PHASES.active.durationMs, '活动窗口走满即 rig 终态');
  assert.equal(JSON.stringify(reduced.parts), JSON.stringify(terminal.parts));

  // frameForState 快照：idle 即部件化入帧（携带宠物时），atlas 随帧预载。
  const h = createAppHarness({ mode: 'free', initialPet: 'pu-tong' });
  const { app } = h;
  await settleStage(h);
  const frame = app.host.frame;
  assert.ok(frame.petRig, '携带宠物的主舞台必须部件化');
  assert.equal(frame.petRig.atlasSrc, build.petRig.atlases['pu-tong']);
  assert.equal(frame.petRig.phase, 'idle');
  assert.equal(frame.petRig.parts.length, manifest.pets['pu-tong'].parts.length);
  assert.equal(app.getState().app.petRig.petId, 'pu-tong');
  // casting 相位随控制器真实切换入帧。
  finishPreview(h);
  app.dispatch('tap-card', app.controller.game.cards[0].id);
  assert.equal(app.dispatch('use-skill'), true);
  await settleStage(h);
  assert.equal(app.host.frame.petRig.phase, 'casting');
  assert.equal(app.host.frame.skill.phase, 'casting', 'PetRig 相位与技能帧同相位同钟');
  app.destroy();
});

test('三宠 active 部件演出：逗号尾侧身/团翼仔合环/蒲瞳部件时间轴，非静态整图', async () => {
  const manifest = build.petRig.manifest;
  const activeTerminal = {
    'pu-tong': { key: 'body', moving: (vm) => vm.translate.y !== 0 || vm.rotate !== 0 },
    'dou-hao-wei': { key: 'pose-side-body', moving: (vm) => vm.translate.y !== 0 || vm.rotate !== 0 },
    'tuan-yi-zai': { key: 'body', moving: (vm) => vm.scale.x !== 1 },
  };
  for (const petId of ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai']) {
    const h = createAppHarness({ mode: 'free', initialPet: petId });
    const { app, scheduler, raf, imageHarness } = h;
    await settleStage(h);
    // 资源去重：该宠 atlas 恰预载一份；后续重渲染/推帧不再新建 Image。
    const atlas = build.petRig.atlases[petId];
    const atlasLoads = () => imageHarness.created.filter((image) => image.src === atlas).length;
    assert.equal(atlasLoads(), 1, `${petId} atlas 须恰预载一份`);
    finishPreview(h);
    app.dispatch('tap-card', app.controller.game.cards[0].id);
    assert.equal(app.dispatch('use-skill'), true);
    await settleStage(h);
    scheduler.advance(300); // 真实 castingDurationMs=260 → active
    await settleStage(h);
    const frame = app.host.frame;
    assert.equal(frame.skill.phase, 'active');
    assert.equal(frame.petRig.petId, petId);
    assert.equal(frame.petRig.phase, 'active');
    assert.equal(frame.petRig.parts.length, manifest.pets[petId].parts.length);
    assert.ok(frame.skill.effect !== null, '棋盘特效与部件演出同帧同步');
    assert.equal(frame.petRig.choreography.effect, frame.skill.effect, '卡片联动只读同一真实 effect');
    const idleSide = Math.min(frame.layout.companion.width, frame.layout.companion.height, 96);
    assert.ok(frame.petRig.destRect.width > idleSide * 1.2, `${petId} active 适度放大`);
    assert.ok(frame.petRig.spotlight.radius > frame.petRig.destRect.width / 2, '聚焦 spotlight 入 VM');
    const board = frame.layout.board;
    const safe = { left: board.left - 10, right: board.left + board.width + 10,
      top: frame.layout.safeAreaTop + board.top - 10, bottom: frame.layout.safeAreaTop + board.top + board.height + 10 };
    const dest = frame.petRig.destRect;
    assert.ok(dest.x + dest.width <= safe.left || dest.x >= safe.right || dest.y + dest.height <= safe.top || dest.y >= safe.bottom,
      `${petId} 放大不得进入棋盘安全区`);
    // 非静态整图：RAF 逐帧富化推进部件时间轴（两个时间戳的部件快照不同）。
    assert.equal(raf.size(), 1, 'active 期唯一连续 RAF');
    const before = JSON.stringify(app.host.frame.petRig.parts);
    raf.tick(scheduler.now() + 300);
    const after = JSON.stringify(app.host.frame.petRig.parts);
    assert.notEqual(before, after, `${petId} active 部件须逐帧变化（非静态整图）`);
    assert.equal(atlasLoads(), 1, '重渲染不得重复加载 atlas（资源去重）');
    // 活动终态（控制器真实 1200ms resolve 前夕，窗口走满映射到 rig 终态）：
    // 关键姿势到位（逗号尾侧身 / 团翼仔合环 / 蒲瞳部件插值终态）。
    scheduler.advance(890);
    await settleStage(h);
    raf.tick(scheduler.now()); // RAF 逐帧富化推进到当前虚拟时刻
    const terminal = app.host.frame.petRig;
    assert.equal(terminal.phase, 'active');
    assert.ok(terminal.timeMs >= motionDurationOf(petId) * 0.97, '活动窗口走满映射到 rig 终态');
    const pose = terminal.parts.find((entry) => entry.id === activeTerminal[petId].key);
    assert.ok(activeTerminal[petId].moving(pose), `${petId} 终态部件须有真实变换`);
    if (petId === 'dou-hao-wei') {
      const body = terminal.parts.find((entry) => entry.id === 'body');
      assert.equal(body.opacity, 0, '逗号尾常规身体在侧身终态淡出');
      const side = terminal.parts.find((entry) => entry.id === 'pose-side-body');
      assert.ok(side && side.opacity === 1, '逗号尾侧身关键姿势可见');
    }
    if (petId === 'tuan-yi-zai') {
      const body = terminal.parts.find((entry) => entry.id === 'body');
      assert.equal(body.opacity, 1);
      // 新连续时间轴：32% 合环、active 中段保持环心，末段展开；不能再把终态锁成 0.48。
      const ringMid = build.petRig.motion.sampleMotion(manifest, petId, 'active',
        build.petRig.motion.PHASES.active.durationMs * 0.5, { reducedMotion: false });
      assert.ok(ringMid.parts.body.scale.x >= 0.45 && ringMid.parts.body.scale.x < 0.5, '团翼仔 active 中段合环缩小环心部件');
      const ring = terminal.parts.find((entry) => entry.id === 'pose-ring-wing-left');
      assert.ok(ring && ring.opacity === 1, '团翼仔合环翼可见');
      assert.ok(ring.scale.x > 1.1, 'active 末段环翼须展开上抬');
      const wing = terminal.parts.find((entry) => entry.id === 'wing-left');
      assert.equal(wing.opacity, 0, '常规括翼在合环终态淡出');
    }
    app.destroy();
  }
  function motionDurationOf(petId) {
    return build.petRig.motion.PHASES.active.durationMs;
  }
});

test('PetRig 生命周期：切宠/重开/后台按 epoch 清理、reducedMotion 静态终态、resolve 旧 RAF 清理', async () => {
  const h = createAppHarness({ mode: 'free', initialPet: 'dou-hao-wei' });
  const { app, doc, scheduler, raf } = h;
  await settleStage(h);
  finishPreview(h);
  app.dispatch('tap-card', app.controller.game.cards[0].id);
  assert.equal(app.dispatch('use-skill'), true);
  await settleStage(h);
  scheduler.advance(300);
  await settleStage(h);
  assert.equal(app.host.frame.petRig.phase, 'active');
  assert.equal(raf.size(), 1);

  // 演出中重开：epoch 失效 → rig 立即回 idle，旧 RAF 清零（无旧姿势跨局存活）。
  assert.equal(app.dispatch('retry'), true);
  await settleStage(h);
  assert.equal(app.getState().app.petRig.phase, 'idle');
  assert.equal(app.getState().app.petRig.petId, 'dou-hao-wei');
  assert.equal(raf.size(), 0, '重开后旧 RAF 未清理');

  // 演出中切宠：换宠清旧局 → rig 复位到新宠 idle。
  finishPreview(h);
  app.dispatch('tap-card', app.controller.game.cards[0].id);
  assert.equal(app.dispatch('use-skill'), true);
  await settleStage(h);
  scheduler.advance(300);
  await settleStage(h);
  assert.equal(app.host.frame.petRig.phase, 'active');
  assert.equal(app.dispatch('switch-pet', { petId: 'tuan-yi-zai' }), true);
  await settleStage(h);
  assert.equal(app.getState().app.petRig.petId, 'tuan-yi-zai');
  assert.equal(app.getState().app.petRig.phase, 'idle');
  assert.equal(raf.size(), 0, '切宠后旧 RAF 未清理');

  // 演出中后台：隐藏冻结 → rig 清理、RAF 清零。
  finishPreview(h);
  app.dispatch('tap-card', app.controller.game.cards[0].id);
  assert.equal(app.dispatch('use-skill'), true);
  await settleStage(h);
  scheduler.advance(300);
  await settleStage(h);
  assert.equal(app.host.frame.petRig.phase, 'active');
  app.dispatch('hide');
  await settleStage(h);
  assert.equal(app.getState().hidden, true);
  assert.equal(raf.size(), 0, '后台冻结须清 RAF');
  app.dispatch('show');
  await settleStage(h);

  // reducedMotion：active 采样直接静态终态（侧身关键姿势），无连续 RAF。
  const reduced = createAppHarness({ mode: 'free', initialPet: 'dou-hao-wei', reducedMotion: true });
  await settleStage(reduced);
  finishPreview(reduced);
  reduced.app.dispatch('tap-card', reduced.app.controller.game.cards[0].id);
  assert.equal(reduced.app.dispatch('use-skill'), true);
  await settleStage(reduced);
  reduced.scheduler.advance(300);
  await settleStage(reduced);
  const rig = reduced.app.host.frame.petRig;
  assert.equal(reduced.app.host.frame.reducedMotion, true);
  assert.equal(rig.phase, 'active');
  assert.equal(rig.timeMs, build.petRig.motion.PHASES.active.durationMs, 'reducedMotion 须相位静态终态');
  const body = rig.parts.find((entry) => entry.id === 'body');
  const side = rig.parts.find((entry) => entry.id === 'pose-side-body');
  assert.equal(body.opacity, 0, 'reduced 终态：常规身体淡出');
  assert.ok(side && side.opacity === 1, 'reduced 终态：侧身关键姿势可见');
  assert.equal(reduced.raf.size(), 0, 'reducedMotion 无连续 RAF');
  reduced.app.destroy();
  app.destroy();
});

// ==================== 帧时钟与翻面 RAF 同钟回归（源码根因闭合） ====================

test('frameForState 帧时钟：时间戳非零且与注入 now 同轴（无 performance 回落注入时钟）', async () => {
  const h = createAppHarness();
  const { app, scheduler } = h;
  await settleStage(h);
  const frame = app.host.frame;
  assert.ok(Number.isFinite(frame.timestamp) && frame.timestamp > 0, '帧时间戳必须非零（常量 0 回归）');
  assert.ok(frame.timestamp >= 10000 && frame.timestamp <= scheduler.now(),
    '帧时间戳须与注入 now（虚拟时钟）同轴');

  // 预览结束翻回 + 状态变化重推帧：时间戳跟随虚拟时钟前进。
  finishPreview(h);
  await settleStage(h);
  const before = scheduler.now();
  const cardId = app.controller.game.cards[0].id;
  assert.equal(app.dispatch('tap-card', cardId), true);
  const entry = app.host.frame.cardFlips.find((flip) => flip.cardId === cardId);
  assert.ok(entry, '首翻必须产生翻面条目');
  assert.equal(entry.startFace, 'back', '首翻从背面开始');
  assert.ok(entry.startedAt >= before && entry.startedAt <= scheduler.now(),
    'startedAt 取自当前虚拟时钟（RAF 同钟推导，不再是常量 0）');
  assert.equal(entry.startedAt, app.host.frame.timestamp, 'startedAt 与帧时间戳同钟');
  app.destroy();
});

test('首翻翻面不被首个 RAF tick 清理：同钟时间轴、中间帧 progress∈(0,1)、终态=GameState', async () => {
  const h = createAppHarness();
  const { app, scheduler, raf } = h;
  await settleStage(h);
  finishPreview(h);
  await settleStage(h);
  // 预览结束全盘翻回：同钟推导的翻面条目在首个 RAF tick（同轴大时间戳）后仍在。
  assert.equal(raf.size(), 1, '翻回动画启动连续 RAF');
  const tickBase = scheduler.now();
  raf.tick(tickBase + 16);
  assert.ok(app.host.frame.cardFlips.length > 0,
    '同钟首个 RAF tick 不得清掉翻面条目（旧 bug：startedAt=0 与 RAF 大时间戳脱钩即 prune）');
  assert.equal(raf.size(), 1, '翻回未走完仍唯一连续 RAF');
  // 走完翻回动画（520ms），停表得到干净全背面局面。
  raf.tick(tickBase + 600);
  assert.equal(app.host.frame.cardFlips.length, 0, '翻回动画按 520ms 走完清理');
  assert.equal(raf.size(), 0, '翻回走完停表');
  scheduler.advance(700);

  // 首翻 back→front：条目不被首个同钟 RAF tick 清理，中间帧进度真实推进。
  const cardId = app.controller.game.cards.find((card) => !card.isMatched).id;
  assert.equal(app.dispatch('tap-card', cardId), true);
  await settleStage(h);
  const entry = app.host.frame.cardFlips.find((flip) => flip.cardId === cardId);
  assert.ok(entry, '首翻条目存在');
  assert.equal(entry.startFace, 'back');
  const startedAt = entry.startedAt;
  assert.equal(raf.size(), 1, '首翻动画调度唯一连续 RAF');
  raf.tick(startedAt + 16);
  let pose = api.sceneFrame.sceneCardFlipPoseAt(app.host.frame, cardId);
  assert.ok(pose, '首个 RAF tick 后翻面条目仍在（不被首帧清理）');
  assert.ok(pose.progress > 0 && pose.progress < 1, `中间帧进度须在 (0,1)：${pose.progress}`);
  assert.equal(pose.face, 'back', '前半仍是旧面（背面）');
  raf.tick(startedAt + 300);
  pose = api.sceneFrame.sceneCardFlipPoseAt(app.host.frame, cardId);
  assert.ok(pose && pose.progress > 0.5, '中段进度已过中点');
  assert.equal(pose.face, 'front', '中点后换到新面（正面）');
  assert.ok(pose.scaleX < 1, '中段卡宽塌缩（真实中间帧）');
  // 终态（+560ms ≥ startedAt+520）：条目清理、停表、终态与 GameState 一致。
  raf.tick(startedAt + 560);
  assert.equal(app.host.frame.cardFlips.filter((flip) => flip.cardId === cardId).length, 0,
    '终态条目清理');
  assert.equal(raf.size(), 0, '翻面走完停表');
  assert.equal(app.controller.game.cards.find((card) => card.id === cardId).isFlipped, true,
    '终态与 GameState 一致（isFlipped=true）');
  assert.equal(app.host.frame.board.cards.find((card) => card.id === cardId).faceUp, true,
    '帧内终态翻面朝上');
  app.destroy();
});

test('帧时钟优先级：win.performance.now 优先于注入 now，显式 frameNow 最高', async () => {
  const performanceHarness = createAppHarness({ window: { performance: { now: () => 4321 } } });
  await settleStage(performanceHarness);
  assert.equal(performanceHarness.app.host.frame.timestamp, 4321,
    'win.performance 存在时帧时钟必须优先 performance.now（浏览器中与 RAF 时间戳同钟）');
  performanceHarness.app.destroy();

  const injected = createAppHarness({
    window: { performance: { now: () => 4321 } },
    frameNow: () => 777,
  });
  await settleStage(injected);
  assert.equal(injected.app.host.frame.timestamp, 777, '显式注入 frameNow 优先级最高');
  injected.app.destroy();
});

// ==================== 动画状态横幅与慢放翻牌演示（可观察性） ====================

test('动画状态横幅：reducedMotion 明确可读（关闭给原因、开启给真实时长），不静默', async () => {
  const durationMs = api.sceneFrame.SCENE_CARD_FLIP_DURATION_MS ?? 520;
  const h = createAppHarness({ reducedMotion: true });
  await settleStage(h);
  const { app, doc } = h;
  // 系统减少动态偏好被尊重：加载即关闭动画，横幅明确告知（绝不静默覆盖）。
  assert.equal(app.controller.reducedMotion, true);
  assert.equal(doc.getElementById('motion-status').textContent, '动画已关闭（减少动态）');
  assert.ok(doc.getElementById('motion-status').classList.contains('is-off'));
  assert.equal(app.host.frame.reducedMotion, true);
  // 手势前慢放按钮不改变动画状态（gestureOnly）。
  assert.equal(app.controller.timeScale, 1);
  assert.equal(app.getState().app.slowFlipDemo.gestureOnly, true);
  // 经真实按钮切换开启动画：横幅切换为开启 + 真实翻面时长。
  doc.getElementById('button-reduced-motion').click();
  await settleStage(h);
  assert.equal(doc.getElementById('motion-status').textContent, `动画已开启 · ${durationMs}ms`);
  assert.equal(doc.getElementById('motion-status').classList.contains('is-off'), false);
  app.destroy();
});

test('慢放翻牌演示：用户手势开启动画+降速0.5+干净局面立即真实首翻（中间帧可观察）', async () => {
  const durationMs = api.sceneFrame.SCENE_CARD_FLIP_DURATION_MS ?? 520;
  const h = createAppHarness({ reducedMotion: true });
  await settleStage(h);
  const { app, doc, raf } = h;
  finishPreview(h);
  await settleStage(h);
  // 手势前：动画保持关闭、速度不变——按钮不自动开启动画。
  assert.equal(app.controller.reducedMotion, true);
  assert.equal(app.controller.timeScale, 1);
  assert.equal(app.getState().app.slowFlipDemo.pending, false);
  assert.equal(doc.getElementById('motion-status').textContent, '动画已关闭（减少动态）');
  // 用户显式点击：开启动画 + 降速 0.5 + 立即真实首翻（干净局面无需重开）。
  doc.getElementById('button-slow-flip-demo').click();
  assert.equal(app.controller.reducedMotion, false, '手势后动画开启');
  assert.equal(app.controller.timeScale, 0.5, '慢放降速 0.5');
  assert.equal(app.controller.game.selectedIds.length, 1, '干净局面直接真实 tap-card 首翻');
  assert.equal(app.getState().app.slowFlipDemo.pending, false);
  assert.equal(doc.getElementById('motion-status').textContent, `动画已开启 · ${durationMs}ms`);
  assert.equal(doc.getElementById('button-slow-flip-demo').getAttribute('aria-pressed'), 'true');
  await settleStage(h); // setFrame 的资源预载/调度是异步链，先落定再断言 RAF。
  const flipped = app.controller.game.selectedIds[0];
  const entry = app.host.frame.cardFlips.find((flip) => flip.cardId === flipped);
  assert.ok(entry, '首翻产生真实翻面条目');
  assert.equal(entry.startFace, 'back');
  assert.equal(raf.size(), 1, '首翻动画调度唯一连续 RAF');
  // 中间帧：进度真实推进 (0,1)、前半背面、后半正面、卡宽塌缩（明显可观察翻牌）。
  raf.tick(entry.startedAt + 16);
  let pose = api.sceneFrame.sceneCardFlipPoseAt(app.host.frame, flipped);
  assert.ok(pose && pose.progress > 0 && pose.progress < 1,
    `中间帧进度须在 (0,1)：${pose && pose.progress}`);
  assert.equal(pose.face, 'back', '前半仍是旧面（背面）');
  // 0.5×：真实墙钟 780ms 才对应 SceneFrame 390ms（75% 相位）。
  raf.tick(entry.startedAt + Math.round(durationMs * 1.5));
  pose = api.sceneFrame.sceneCardFlipPoseAt(app.host.frame, flipped);
  assert.ok(pose && pose.progress > 0.5, '后半已过中点');
  assert.equal(pose.face, 'front', '中点后换到新面（正面）');
  assert.ok(pose.scaleX < 1, '中段卡宽塌缩（真实中间帧）');
  // 终态：条目清理、停表、GameState 一致（全程经 GameController，无 frame 直赋）。
  // 真实墙钟 1040ms 才对应完整 520ms 首翻。
  raf.tick(entry.startedAt + durationMs * 2 + 60);
  assert.equal(app.host.frame.cardFlips.filter((flip) => flip.cardId === flipped).length, 0, '终态条目清理');
  assert.equal(app.controller.game.cards.find((card) => card.id === flipped).isFlipped, true);
  app.destroy();
});

test('慢放翻牌演示：非干净局面先重开当前局，预览结束后自动真实首翻', async () => {
  const h = createAppHarness({ reducedMotion: true });
  await settleStage(h);
  const { app, doc, scheduler } = h;
  const previewSeconds = app.controller.config().previewSeconds;
  finishPreview(h);
  // 已选一张卡 → 非干净局面：慢放演示须先重开当前局（真实 retry 意图）。
  app.dispatch('tap-card', app.controller.game.cards.find((card) => !card.isFlipped).id);
  assert.equal(app.controller.game.selectedIds.length, 1);
  doc.getElementById('button-slow-flip-demo').click();
  assert.equal(app.controller.reducedMotion, false);
  assert.equal(app.controller.timeScale, 0.5);
  assert.equal(app.controller.game.status, 'preview', '重开当前局进入新预览盘');
  assert.equal(app.controller.game.selectedIds.length, 0, '重开清空已选卡');
  assert.equal(app.getState().app.slowFlipDemo.pending, true, '首翻等待干净局面');
  assert.match(doc.getElementById('button-slow-flip-demo').textContent, /等待干净局面/);
  assert.match(doc.getElementById('flip-status').textContent, /慢放演示待发/);
  // 预览在 0.5× 时钟下走完（真实调度）→ pending 自动发出真实首翻。
  scheduler.advance(Math.ceil((previewSeconds * 1000) / 0.5) + 100);
  assert.equal(app.controller.game.status, 'playing');
  assert.equal(app.controller.game.selectedIds.length, 1, '预览结束自动真实首翻');
  assert.equal(app.getState().app.slowFlipDemo.pending, false);
  const flipped = app.controller.game.selectedIds[0];
  const entry = app.host.frame.cardFlips.find((flip) => flip.cardId === flipped);
  assert.ok(entry && entry.startFace === 'back', '自动首翻产生 back→front 翻面条目');
  assert.equal(app.controller.game.cards.find((card) => card.id === flipped).isFlipped, true,
    '真实 tap-card 已落 GameState');
  assert.doesNotMatch(doc.getElementById('button-slow-flip-demo').textContent, /等待干净局面/);
  app.destroy();
});

// ==================== 音频设置：真实 BrowserAudio + 独立持久化 ====================

test('音频设置：弹层 VM、开关/音量经 BrowserAudio 持久化并停止对应频道', async () => {
  const h = createAppHarness();
  const { app, doc, audioFactory, storage } = h;
  await settleStage(h);

  assert.equal(doc.getElementById('audio-settings-overlay').hidden, true);
  assert.equal(app.dispatch('open-audio-settings'), true);
  assert.equal(doc.getElementById('audio-settings-overlay').hidden, false);
  // 打开设置即首次手势解锁（真实门槛）→ BGM 实例创建。
  assert.ok(audioFactory.instances.some((element) => element.loop));
  const bgm = audioFactory.instances.find((element) => element.loop);
  assert.equal(bgm.src, build.audio.uris['bgm-floating-morning']);
  assert.equal(doc.getElementById('audio-music-enabled').checked, true);
  assert.equal(doc.getElementById('audio-music-volume-text').textContent, '45%');
  assert.equal(doc.getElementById('audio-sfx-enabled').checked, true);

  // 关音乐：BGM 暂停、设置持久化、DOM 同步。
  assert.equal(app.dispatch('set-audio-setting', { channel: 'music', field: 'enabled', value: false }), true);
  assert.equal(app.audio.getSettings().music.enabled, false);
  assert.equal(bgm.pauseCalls, 1);
  assert.equal(doc.getElementById('audio-music-enabled').checked, false);
  const stored = JSON.parse(storage.get(api.audio.AUDIO_SETTINGS_STORAGE_KEY));
  assert.equal(stored.music.enabled, false);

  // 输入控件直连：checkbox change 与 range input 都走 dispatch。
  const musicEnabled = doc.getElementById('audio-music-enabled');
  musicEnabled.checked = true;
  musicEnabled.emit('change');
  assert.equal(app.audio.getSettings().music.enabled, true);
  assert.equal(bgm.playCalls, 2, '重开音乐续播 BGM');
  const musicVolume = doc.getElementById('audio-music-volume');
  musicVolume.value = '0.2';
  musicVolume.emit('input');
  assert.equal(app.audio.getSettings().music.volume, 0.2);
  assert.equal(bgm.volume, 0.2);
  assert.equal(doc.getElementById('audio-music-volume-text').textContent, '20%');

  // 音效音量 + 关音效：cue 被拒；跨过 90ms 去重窗后重开按新音量播放。
  const sfxVolume = doc.getElementById('audio-sfx-volume');
  sfxVolume.value = '0.1';
  sfxVolume.emit('input');
  assert.equal(app.audio.getSettings().sfx.volume, 0.1);
  assert.equal(doc.getElementById('audio-sfx-volume-text').textContent, '10%');
  assert.equal(app.dispatch('set-audio-setting', { channel: 'sfx', field: 'enabled', value: false }), true);
  assert.equal(app.audio.playCue('ui.tap'), false, '音效关闭时 cue 拒绝');
  h.scheduler.advance(100);
  assert.equal(app.dispatch('set-audio-setting', { channel: 'sfx', field: 'enabled', value: true }), true);
  const sfx = audioFactory.instances.find((element) => !element.loop);
  assert.equal(sfx.src, build.audio.uris['ui-tap']);
  assert.equal(sfx.volume, 0.1);

  // 关闭弹层；关闭 BGM 只停本频道（音效实例仍可复用）。
  assert.equal(app.dispatch('close-audio-settings'), true);
  assert.equal(doc.getElementById('audio-settings-overlay').hidden, true);
  const restored = JSON.parse(storage.get(api.audio.AUDIO_SETTINGS_STORAGE_KEY));
  assert.deepEqual(restored, {
    version: 1,
    music: { enabled: true, volume: 0.2 },
    sfx: { enabled: true, volume: 0.1 },
  });
  app.destroy();
});

// ==================== 页面生命周期：隐藏/显示冻结与销毁清理 ====================

test('visibilitychange 冻结与恢复；destroy 清空监听/定时器/舞台/音频/模块', async () => {
  const teardownCalls = [];
  const h = createAppHarness({
    optionalModules: {
      labControls: () => () => teardownCalls.push('labControls'),
    },
  });
  const { app, doc, scheduler, audioFactory } = h;
  await settleStage(h);
  let emissions = 0;
  app.subscribe(() => { emissions += 1; });

  finishPreview(h);
  assert.equal(app.dispatch('tap-card', app.controller.game.cards[0].id), true);

  // 页面隐藏：controller 冻结 + 舞台停连续渲染；后台时间不推进状态。
  doc.visibilityState = 'hidden';
  doc.emit('visibilitychange');
  assert.equal(app.controller.getState().hidden, true);
  assert.equal(app.host.getState().running, false);
  const frozenMoves = app.controller.game.moves;
  scheduler.advance(10000);
  assert.equal(app.controller.game.status, 'playing');
  assert.equal(app.controller.game.moves, frozenMoves);

  // 回前台：对表补算（真实 reconcile），舞台恢复。
  doc.visibilityState = 'visible';
  doc.emit('visibilitychange');
  assert.equal(app.controller.getState().hidden, false);
  assert.equal(app.host.getState().running, true);
  await settleStage(h);
  assert.ok(app.host.getMetrics().renderedFrames >= 1);

  // 销毁清理：一次性收敛。
  assert.equal(teardownCalls.length, 0);
  assert.equal(app.destroy(), true);
  assert.equal(app.destroy(), false, '幂等');
  assert.deepEqual(teardownCalls, ['labControls'], '可选模块 teardown 被调用');
  assert.equal(scheduler.pending(), 0, '定时器全清');
  assert.deepEqual(app.host.getState(), { running: false, destroyed: true, scheduled: false });
  assert.equal(app.audio.getDiagnostics().destroyed, true);
  const canvas = doc.getElementById('stage-canvas');
  assert.equal(canvas.listenerCount('pointerdown'), 0, 'canvas 指针监听移除');
  for (const id of ['button-restart', 'button-skill', 'button-reduced-motion', 'button-level-select', 'button-slow-flip-demo']) {
    assert.equal(doc.getElementById(id).listenerCount('click'), 0, `${id} 点击监听移除`);
  }
  assert.equal(doc.listenerCount('visibilitychange'), 0);
  assert.ok(emissions >= 3, 'subscribe 侧真实收到状态流');

  // 销毁后一切入口拒绝；指针与 dispatch 都不再驱动规则。
  assert.equal(app.dispatch('retry'), false);
  assert.equal(app.dispatch('tap-card', 'card-0'), false);
  canvas.emit('pointerdown', { clientX: 100, clientY: 100 });
  assert.equal(app.controller.game.status, 'playing');
  assert.equal(app.controller.getState().destroyed, true);
  assert.equal(app.getState().app.destroyed, true);
});

// ==================== 可选模块：存在才挂载，缺失/异常不阻塞关卡 ====================

test('可选模块：lab-controls 获得只读三件套并可驱动真实规则；asset-preview 缺失不阻塞', async () => {
  const contexts = [];
  const teardownCalls = [];
  const h = createAppHarness({
    optionalModules: {
      labControls: (context) => {
        contexts.push(context);
        context.mount.appendChild(context.document.createElement('div'));
        return () => teardownCalls.push('labControls');
      },
      // assetPreview 故意缺失。
    },
  });
  const { app, doc } = h;
  await settleStage(h);

  assert.equal(contexts.length, 1);
  const context = contexts[0];
  assert.equal(context.mount, doc.getElementById('lab-controls'));
  assert.equal(context.mount.children.length, 1, '模块真实写入挂载点');
  assert.ok(Object.isFrozen(context.app));
  assert.equal(typeof context.app.getState, 'function');
  assert.equal(typeof context.app.dispatch, 'function');
  assert.equal(typeof context.app.subscribe, 'function');
  // 只读口径驱动真实规则：实验室用 dispatch 打开选关，页面真实响应。
  assert.equal(context.app.dispatch('open-level-select'), true);
  assert.equal(doc.getElementById('level-select-overlay').hidden, false);
  assert.equal(context.app.getState().showLevelSelect, true);
  const snapshot = context.app.getState();
  assert.equal(snapshot.mountedOptionalModules.length, 1);
  assert.equal(snapshot.mountedOptionalModules[0], 'labControls');
  assert.equal(snapshot.optionalModuleErrors.length, 0);

  // 模块挂载不改变关卡可玩性：预览→配对照常。
  assert.equal(app.dispatch('close-level-select'), true);
  finishPreview(h);
  const groups = pairGroupsOf(h);
  assert.equal(app.dispatch('tap-card', groups[0][0]), true);
  assert.equal(app.dispatch('tap-card', groups[0][1]), true);
  assert.equal(app.controller.game.cards.filter((card) => card.isMatched).length, 2);

  app.destroy();
  assert.deepEqual(teardownCalls, ['labControls']);
});

test('模块异常被隔离记录；无注册表时完整关卡照常', async () => {
  const broken = createAppHarness({
    optionalModules: {
      labControls: () => { throw new Error('boom'); },
    },
  });
  await settleStage(broken);
  const state = broken.app.getState();
  assert.equal(state.optionalModuleErrors.length, 1);
  assert.equal(state.optionalModuleErrors[0].module, 'labControls');
  assert.match(state.optionalModuleErrors[0].message, /boom/);
  assert.equal(state.mountedOptionalModules.length, 0);
  finishPreview(broken);
  const groups = pairGroupsOf(broken);
  for (const pair of groups) {
    broken.app.dispatch('tap-card', pair[0]);
    broken.app.dispatch('tap-card', pair[1]);
  }
  assert.equal(broken.app.controller.game.status, 'won', '模块崩溃不阻塞完整关卡');
  broken.app.destroy();

  // 无注册表：零挂载零错误，L1 全流程可玩。
  const plain = createAppHarness();
  await settleStage(plain);
  assert.deepEqual(plain.app.getState().mountedOptionalModules, []);
  finishPreview(plain);
  const plainGroups = pairGroupsOf(plain);
  for (const pair of plainGroups) {
    plain.app.dispatch('tap-card', pair[0]);
    plain.app.dispatch('tap-card', pair[1]);
  }
  assert.equal(plain.app.controller.game.status, 'won');
  assert.equal(plain.app.getState().optionalModuleErrors.length, 0);
  plain.app.destroy();
});

test('PC 快捷操作：真实失配、暂停、录制导出与 ReplayRunner 双跑校验', async () => {
  const h = createAppHarness({
    replayRunnerFactory: (recording) => new ReplayRunner({ runtime: api, recording }),
  });
  await settleStage(h);
  const { app, doc, scheduler } = h;
  finishPreview(h);
  doc.getElementById('button-mismatch-demo').click();
  assert.equal(app.controller.game.moves, 1);
  assert.equal(app.controller.game.selectedIds.length, 2);
  scheduler.advance(700);
  assert.equal(app.controller.game.selectedIds.length, 0);
  doc.getElementById('button-playback-toggle').click();
  assert.equal(app.controller.paused, true);
  const remaining = app.controller.game.remainingSeconds;
  scheduler.advance(3000);
  assert.equal(app.controller.game.remainingSeconds, remaining);
  doc.getElementById('button-playback-toggle').click();
  assert.equal(app.controller.paused, false);
  assert.equal(app.startRecording(), true);
  assert.equal(app.dispatch('tap-card', app.controller.game.cards[0].id), true);
  const recording = app.stopRecording();
  assert.equal(recording.events.length, 1);
  const exported = app.exportRecording();
  assert.match(exported, /memory-match\.canvas-lab\.replay\.v1/);
  assert.equal(app.verifyReplay(), true);
  assert.match(app.getState().replayStatus, /回放校验通过/);
  for (const domain of ['pet-rig', 'cards', 'hints', 'background']) assert.equal(app.dispatch('open-assets', { domain }), true);
  app.destroy();
});

// ==================== 三一级 Tab / 原始 preview 生命周期 ====================

function fakePreviewApi(domain) {
  let timeMs = 0;
  let playing = true;
  let reducedMotion = false;
  let speed = 1;
  let reducedBackup = null;
  const durationMs = domain === 'pet-rig' ? 2400 : domain === 'cards' ? 520 : 1200;
  const api = {
    suspendCalls: 0,
    play() { if (!reducedMotion) playing = true; return true; },
    pause() { playing = false; return true; },
    setTime(value) { timeMs = Math.max(0, Math.min(durationMs, Number(value))); playing = false; },
    setReduced(value) {
      const next = value === true;
      if (next === reducedMotion) return;
      if (next) {
        reducedBackup = { timeMs, playing };
        reducedMotion = true;
        playing = false;
        timeMs = durationMs;
      } else {
        reducedMotion = false;
        if (reducedBackup) {
          timeMs = reducedBackup.timeMs;
          playing = reducedBackup.playing;
          reducedBackup = null;
        }
      }
    },
    setSpeed(value) { speed = value; return true; },
    suspend() { api.suspendCalls += 1; playing = false; return true; },
    getState() {
      return { domain, timeMs, durationMs, playing, reducedMotion, speed,
        resumeTimeMs: reducedBackup?.timeMs ?? null, resumePlaying: reducedBackup?.playing ?? null,
        pendingRaf: playing && !reducedMotion ? 1 : 0,
        phase: domain === 'pet-rig' ? 'idle' : domain === 'cards' ? 'back→front' : 'casting→active→resolve',
        phaseDescription: `${domain} 原始生成器相位说明` };
    },
  };
  return api;
}

function loadFakePreview(h, domain, api = fakePreviewApi(domain)) {
  const frame = h.doc.getElementById('detail-frame');
  frame.contentWindow = { __CANVAS_LAB_PREVIEW__: api };
  frame.emit('load');
  return api;
}

function previewWindow() {
  return { CanvasAssetPreviewBundles: { 'pet-rig': '<html>pet</html>', cards: '<html>cards</html>', hints: '<html>hints</html>' } };
}

test('一级/二级 Tab：默认关卡、方向键、roving tabindex、状态保留与旧 preview suspend', async () => {
  const h = createAppHarness({ window: previewWindow() });
  const { app, doc } = h;
  await settleStage(h);
  assert.equal(app.getState().app.primaryTab, 'game');
  assert.equal(doc.getElementById('panel-game').hidden, false);
  doc.getElementById('primary-tabs').emit('keydown', {
    target: doc.getElementById('tab-game'), key: 'ArrowRight', preventDefault() {},
  });
  assert.equal(app.getState().app.primaryTab, 'details');
  assert.equal(doc.activeElement, doc.getElementById('tab-details'));
  assert.equal(doc.getElementById('tab-game').tabIndex, -1);
  assert.equal(doc.getElementById('tab-details').tabIndex, 0);
  assert.equal(app.controller.hidden, true, '隐藏关卡冻结规则回调');
  assert.equal(app.host.getState().running, false);
  const pet = loadFakePreview(h, 'pet-rig');
  assert.equal(app.getState().app.details.ready, true);
  doc.getElementById('detail-time').value = '300';
  doc.getElementById('detail-time').emit('input');
  assert.equal(app.getState().app.details.timeMs, 300);
  doc.getElementById('detail-tabs').emit('keydown', {
    target: doc.getElementById('detail-tab-pet-rig'), key: 'ArrowRight', preventDefault() {},
  });
  assert.equal(app.getState().app.details.domain, 'cards');
  assert.equal(pet.suspendCalls, 1, '旧 PetRig 在换域时停回调');
  const cards = loadFakePreview(h, 'cards');
  assert.equal(doc.activeElement, doc.getElementById('detail-tab-cards'));
  doc.getElementById('tab-game').click();
  assert.equal(cards.suspendCalls, 1, '离开演出细节卸载卡片回调');
  assert.equal(app.controller.hidden, false);
  assert.equal(app.host.getState().running, true);
  doc.getElementById('tab-details').click();
  const restored = loadFakePreview(h, 'cards');
  assert.equal(app.getState().app.details.domain, 'cards', '二级 Tab 状态保留');
  assert.equal(restored.getState().timeMs, 0, '每个域保存自己的时间轴');
  doc.getElementById('detail-tab-pet-rig').click();
  loadFakePreview(h, 'pet-rig');
  assert.equal(app.getState().app.details.timeMs, 300, '返回 PetRig 恢复时间轴');
  app.destroy();
});

test('reducedMotion 对照中跨二级 Tab：保存进入前时间，不以静态终态覆盖原时间轴', async () => {
  const h = createAppHarness({ window: previewWindow() });
  const { app, doc } = h;
  doc.getElementById('tab-details').click();
  const pet = loadFakePreview(h, 'pet-rig');
  doc.getElementById('detail-time').value = '300';
  doc.getElementById('detail-time').emit('input');
  doc.getElementById('button-reduced-motion').click();
  assert.equal(pet.getState().timeMs, 2400, '原 preview 显示静态终态');
  assert.equal(pet.getState().resumeTimeMs, 300, '适配层保留进入对照前时间');
  doc.getElementById('detail-tab-cards').click();
  loadFakePreview(h, 'cards');
  doc.getElementById('detail-tab-pet-rig').click();
  const restored = loadFakePreview(h, 'pet-rig');
  assert.equal(restored.getState().resumeTimeMs, 300, '重新挂载先恢复时间再进入 reduced');
  doc.getElementById('button-reduced-motion').click();
  assert.equal(app.getState().app.details.timeMs, 300, '退出对照回到原时间而非 2400ms');
  app.destroy();
});

// ==================== 棋盘提示三宠联动大预览 ====================

test('棋盘提示三宠联动：hints 域挂载、共享控制路由、切宠清 RAF、离开 Tab 停表返回恢复', async () => {
  const h = createAppHarness({ primaryTab: 'details', detailDomain: 'hints' });
  const { app, doc, raf } = h;
  await settleStage(h);
  const details = app.getState().app.details;
  assert.equal(details.domain, 'hints');
  assert.equal(details.ready, true);
  assert.equal(details.error, null);
  assert.equal(details.petId, 'pu-tong');
  assert.equal(details.effectKind, 'candidates');
  assert.ok(details.durationMs > 2000, 'LabClock 时长 = casting+active+resolve');
  assert.equal(raf.size(), 1, '联动预览默认播放恰一个 RAF（主舞台已停表）');

  // 共享工具栏路由：暂停、逐帧、倍速、时间拖动。
  doc.getElementById('detail-play').click();
  assert.equal(app.getState().app.details.playing, false);
  assert.equal(raf.size(), 0, '暂停后零 RAF');
  doc.getElementById('detail-step').click();
  assert.equal(app.getState().app.details.timeMs, 16, '逐帧 +16ms 路由到 LabClock');
  doc.getElementById('detail-speed').click();
  assert.equal(app.getState().app.details.speed, 0.5, '倍速路由');
  doc.getElementById('detail-play').click();
  assert.equal(app.getState().app.details.playing, true);
  const slider = doc.getElementById('detail-time');
  slider.value = '600';
  slider.emit('input');
  assert.equal(app.getState().app.details.timeMs, 600, '时间拖动路由');
  assert.equal(app.getState().app.details.playing, false, '拖动即暂停（与原 hints 语义一致）');

  // 面板文本：效果参数与安全区文本真实存在。
  assert.ok(doc.getElementById('hint-chore-params').textContent.includes('candidateIds'));
  assert.ok(doc.getElementById('hint-chore-params').textContent.includes('anchor'));
  assert.ok(doc.getElementById('hint-chore-safe').textContent.includes('安全区'));
  assert.ok(doc.getElementById('hint-chore-description').textContent.length > 0, 'aria-live 文本等价');

  // 舞台模式：app.details 透出 stageMode，工具栏按钮往返切换（big 默认大舞台）。
  assert.equal(app.getState().app.details.stageMode, 'big', '默认大舞台');
  assert.equal(doc.getElementById('hint-choreography').getAttribute('data-stage'), 'big');
  doc.getElementById('hint-chore-fit').click();
  assert.equal(app.getState().app.details.stageMode, 'fit', '适应窗口路由到预览舞台模式');
  assert.equal(doc.getElementById('hint-choreography').getAttribute('data-stage'), 'fit');
  assert.equal(doc.getElementById('hint-chore-fit').getAttribute('aria-pressed'), 'true');
  doc.getElementById('hint-chore-fit').click();
  assert.equal(app.getState().app.details.stageMode, 'big', '恢复大舞台');
  assert.equal(doc.getElementById('hint-chore-fit').textContent, '适应窗口');

  // 切宠：真实 fixture effect 与 rig 同帧换新。
  doc.getElementById('hint-pet-dou-hao-wei').click();
  await settleStage(h);
  const direction = app.getState().app.details;
  assert.equal(direction.petId, 'dou-hao-wei');
  assert.equal(direction.effectKind, 'direction');
  assert.equal(app.hintPreview.getFrame().petRig.choreography.effect.kind, 'direction');
  assert.ok(raf.size() <= 1, '切宠后不泄漏旧 RAF');
  doc.getElementById('hint-pet-tuan-yi-zai').click();
  await settleStage(h);
  assert.equal(app.getState().app.details.effectKind, 'reveal');
  assert.equal(app.hintPreview.getFrame().petRig.choreography.effect.revealedIds.length, 2);

  // 全局 reducedMotion 同步：静态终态 + 零 RAF。
  doc.getElementById('button-reduced-motion').click();
  await settleStage(h);
  const reduced = app.getState().app.details;
  assert.equal(reduced.reducedMotion, true);
  assert.equal(reduced.pendingRaf, 0, 'reduced 零 RAF');
  const rig = app.hintPreview.getFrame().petRig;
  assert.equal(rig.timeMs, rig.durationMs, 'reduced 相位静态终态');
  doc.getElementById('button-reduced-motion').click();
  await settleStage(h);
  assert.equal(app.getState().app.details.reducedMotion, false);

  // 离开演出细节：LabClock RAF 与宿主全部停表；返回对表恢复。
  doc.getElementById('detail-play').click(); // 先恢复播放，验证挂起清 RAF。
  await settleStage(h);
  assert.equal(app.getState().app.details.playing, true);
  doc.getElementById('tab-game').click();
  await settleStage(h);
  assert.equal(app.hintPreview.getState().pendingRaf, 0, '离开细节 Tab 清 RAF');
  assert.equal(app.hintPreview.host.getState().running, false, '离开细节 Tab 停宿主');
  const frozen = app.hintPreview.getState().timeMs;
  doc.getElementById('tab-details').click();
  await settleStage(h);
  assert.equal(app.getState().app.details.domain, 'hints');
  assert.equal(app.getState().app.details.ready, true);
  assert.equal(app.hintPreview.host.getState().running, true, '返回复跑宿主');
  assert.equal(app.hintPreview.getState().timeMs, frozen, '返回对表恢复时间轴');
  assert.ok(raf.size() <= 1, '返回后至多一个预览 RAF');
  app.destroy();
  assert.equal(app.hintPreview, null, '销毁释放预览');
});

test('动态背景：scene/ambientMotion 真实入帧，三 RAF、reducedMotion、隐藏清理与返回恢复', async () => {
  const h = createAppHarness({ mode: 'free', ambientMotion: false });
  const { app, doc, raf, audioFactory } = h;
  await settleStage(h);
  finishPreview(h);
  assert.equal(app.dispatch('tap-card', app.controller.game.cards[0].id), true);
  await settleStage(h);
  doc.getElementById('tab-background').click();
  await settleStage(h);
  assert.equal(app.controller.hidden, true);
  assert.equal(app.host.getState().running, false);
  assert.equal(raf.size(), 0, '主关卡旧翻面 RAF 已取消，ambient=false 三场景静态');
  assert.ok(audioFactory.instances.every((element) => element.paused), '隐藏关卡暂停音频');
  for (const id of ['floating-island', 'mint-forest', 'starry-camp']) {
    const entry = app.sceneHosts.get(id);
    assert.equal(entry.dynamic.frame.scene, id, 'scene 必须使用真实规范 ID');
    assert.equal(entry.dynamic.frame.ambientMotion, false);
    assert.equal(entry.static.frame.reducedMotion, true);
    assert.equal(entry.static.frame.ambientMotion, false);
    assert.ok(entry.dynamic.getMetrics().renderedFrames > 0);
    assert.ok(entry.static.getMetrics().renderedFrames > 0);
  }
  doc.getElementById('button-ambient-motion').click();
  await settleStage(h);
  assert.equal(app.controller.ambientMotion, true);
  assert.equal(raf.size(), 3, '三场景环境各一个 RAF');
  assert.ok([...app.sceneHosts.values()].every((entry) => entry.dynamic.frame.ambientMotion && entry.dynamic.getState().scheduled));
  doc.getElementById('button-reduced-motion').click();
  await settleStage(h);
  assert.equal(raf.size(), 0, 'reducedMotion 硬短路，保留 ambient 用户开关但不排 RAF');
  assert.equal(app.controller.ambientMotion, true);
  assert.ok([...app.sceneHosts.values()].every((entry) => entry.dynamic.frame.reducedMotion));
  doc.getElementById('tab-game').click();
  assert.ok([...app.sceneHosts.values()].every((entry) => !entry.dynamic.getState().running && !entry.dynamic.getState().scheduled));
  assert.equal(app.controller.hidden, false);
  doc.getElementById('tab-background').click();
  doc.getElementById('button-reduced-motion').click();
  await settleStage(h);
  assert.equal(raf.size(), 3, '返回后 ambient 状态恢复');
  const safe = doc.getElementById('background-safe-area');
  safe.checked = false;
  safe.emit('change');
  assert.equal(app.getState().app.background.safeArea, false);
  app.destroy();
  assert.ok([...app.sceneHosts.values()].every((entry) => entry.dynamic.getState().destroyed && entry.static.getState().destroyed));
});

test('共鸣0.5×：真实首翻与能量门控后 usePetSkill，casting→active→resolve 全部可观察', async () => {
  const h = createAppHarness({ reducedMotion: true, mode: 'free' });
  const { app, doc, scheduler } = h;
  await settleStage(h);
  finishPreview(h);
  const phases = [];
  app.subscribe((state) => phases.push(state.skillPhase));
  doc.getElementById('button-resonance-demo').click();
  assert.equal(app.controller.reducedMotion, false);
  assert.equal(app.controller.timeScale, 0.5);
  assert.equal(app.controller.game.selectedIds.length, 1);
  assert.equal(app.controller.game.resonanceEnergy, 1, '技能前保留真实首翻能量');
  assert.equal(app.getState().app.resonanceDemo.stage, 'flip');
  await settleStage(h);
  const cardId = app.controller.game.selectedIds[0];
  assert.ok(app.host.frame.cardFlips.some((entry) => entry.cardId === cardId && entry.startFace === 'back'));
  scheduler.advance(1039);
  assert.equal(app.controller.skillPhase, 'idle', '真实 1040ms 前不得越过首翻直接使用技能');
  scheduler.advance(1);
  assert.equal(app.controller.skillPhase, 'casting');
  assert.equal(app.controller.game.resonanceEnergy, 0, 'usePetSkill 真实耗能');
  assert.equal(app.controller.game.skillEffect.kind, 'candidates');
  const presentation = api.skillPresentation.getSkillPresentation('pu-tong', 'casting');
  scheduler.advance(Math.ceil(presentation.castingDurationMs / 0.5) + 1);
  assert.equal(app.controller.skillPhase, 'active');
  scheduler.advance(Math.ceil((presentation.resolveAfterMs - presentation.castingDurationMs) / 0.5) + 20);
  assert.equal(app.controller.skillPhase, 'idle');
  assert.equal(app.controller.game.skillEffect, null);
  assert.equal(app.controller.timeScale, 0.5, '0.5× 在 PetRig resolve 收尾期仍保持');
  assert.equal(app.host.frame.petRig.phase, 'resolve');
  assert.equal(app.host.frame.petRig.choreography.effect.kind, 'candidates');
  assert.ok(phases.includes('resolve'), '控制器必须真实发一次 resolve 状态');
  assert.deepEqual(app.getState().app.resonanceDemo.phases, ['casting', 'active', 'resolve']);
  assert.equal(app.getState().app.resonanceDemo.active, false);
  assert.match(doc.getElementById('resonance-status').textContent, /完成/);
  assert.match(doc.getElementById('skill-phase-status').textContent, /能量 0/);
  app.destroy();
});

test('弹层 Escape 关闭并返回焦点；一级 Tab 返回不丢失对局', async () => {
  const h = createAppHarness();
  const { app, doc } = h;
  await settleStage(h);
  const opener = doc.getElementById('button-audio-settings');
  opener.click();
  assert.equal(doc.getElementById('audio-settings-overlay').hidden, false);
  doc.emit('keydown', { key: 'Escape', preventDefault() {} });
  assert.equal(doc.getElementById('audio-settings-overlay').hidden, true);
  assert.equal(doc.activeElement, opener, '焦点返回打开弹层的按钮');
  finishPreview(h);
  const cardId = app.controller.game.cards[0].id;
  app.dispatch('tap-card', cardId);
  doc.getElementById('tab-details').click();
  doc.getElementById('tab-game').click();
  assert.deepEqual(app.controller.game.selectedIds, [cardId], 'Tab 切换不重开或清空对局');
  app.destroy();
});


// ==================== 浏览器引导 boot ====================

test('bootCanvasLabPage：缺 runtime 时给出状态提示；注入 runtime/端口时创建并挂到 window', async () => {
  // 缺 runtime：返回 null，#app-status 展示指引。
  const missing = parseShellFromPage();
  const missingApp = await bootCanvasLabPage({ document: missing.doc, window: {} });
  assert.equal(missingApp, null);
  const status = missing.doc.getElementById('app-status');
  assert.equal(status.hidden, false);
  assert.match(status.textContent, /runtime/);

  // 注入 runtime 与端口：真实创建（images 缺省 {} → 卡面回退文字符号，不阻塞）。
  const shell = parseShellFromPage();
  const win = { CanvasLabProduction: api };
  const imageHarness = createImageHarness();
  const scheduler = createScheduler();
  const raf = createFakeRaf();
  const app = await bootCanvasLabPage({
    document: shell.doc,
    window: win,
    runtime: api,
    scheduler,
    now: scheduler.now,
    random: randomFor(20261121),
    createImage: imageHarness.createImage,
    requestFrame: raf.requestFrame,
    cancelFrame: raf.cancelFrame,
    createAudio: createAudioFactory().createAudio,
    dpr: 2,
  });
  assert.ok(app);
  assert.equal(win.CanvasLabApp, app);
  assert.equal(app.controller.game.status, 'preview');
  assert.equal(app.mode, 'free', '浏览器缺省进入自由演示');
  assert.equal(app.controller.petMeta.ownedPetIds.length, 3);
  // images 为空：remapSource → ''，零图片预载，渲染走文字符号回退。
  await imageHarness.flush();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(imageHarness.created.length, 0);
  assert.ok(shell.doc.getElementById('app-status').hidden === false, '数据缺失给出降级提示');
  assert.match(shell.doc.getElementById('app-status').textContent, /images\.json/);
  assert.ok(app.host.getMetrics().renderedFrames >= 1, '无图片数据帧仍真实渲染（文字回退）');
  assert.equal(shell.doc.getElementById('stage-canvas').width, 780);
  app.destroy();

  // 注入 viewport 不再自动切真实关卡：默认仍是自由演示（真实关卡由用户手动选择）。
  const shellViewport = parseShellFromPage();
  const viewportScheduler = createScheduler();
  const viewportRaf = createFakeRaf();
  const viewportImages = createImageHarness();
  const freeWithViewport = await bootCanvasLabPage({
    document: shellViewport.doc,
    window: { CanvasLabProduction: api },
    runtime: api,
    scheduler: viewportScheduler,
    now: viewportScheduler.now,
    random: randomFor(20261121),
    createImage: viewportImages.createImage,
    requestFrame: viewportRaf.requestFrame,
    cancelFrame: viewportRaf.cancelFrame,
    createAudio: createAudioFactory().createAudio,
    viewport: { width: 1440, height: 900 },
    dpr: 2,
  });
  assert.equal(freeWithViewport.mode, 'free', '注入 viewport 的浏览器缺省仍为自由演示');
  assert.deepEqual(freeWithViewport.getState().app.viewport,
    { width: 1440, height: 900, safeAreaTop: 47 });
  freeWithViewport.destroy();
  const realExplicit = await bootCanvasLabPage({
    document: shellViewport.doc,
    window: { CanvasLabProduction: api },
    runtime: api,
    scheduler: viewportScheduler,
    now: viewportScheduler.now,
    random: randomFor(20261121),
    createImage: viewportImages.createImage,
    requestFrame: viewportRaf.requestFrame,
    cancelFrame: viewportRaf.cancelFrame,
    createAudio: createAudioFactory().createAudio,
    viewport: { width: 1440, height: 900 },
    dpr: 2,
    mode: 'real',
  });
  assert.equal(realExplicit.mode, 'real', '显式 mode:"real" 仍可进入真实关卡');
  realExplicit.destroy();
});

// ==================== 真假足迹关卡原型（direction-lab VM 接入） ====================

/** 逗号尾真实技能相位窗口（casting/active 来自生产 skillPresentation）。 */
function directionLabWindows() {
  const presentation = api.skillPresentation.getSkillPresentation('dou-hao-wei', 'casting');
  return {
    castingMs: presentation.castingDurationMs,
    activeMs: presentation.resolveAfterMs - presentation.castingDurationMs,
    resolveAfterMs: presentation.resolveAfterMs,
  };
}

/** 宿主 RAF 以注入虚拟时钟时刻步进一帧（帧时钟/会话推进）。 */
function rafTick(h) {
  h.raf.tick(h.scheduler.now());
}

/** 指针点中 overlay 足迹格：逻辑格心 → client 坐标 → 页面监听器换算回逻辑命中。 */
function tapPathCell(h, cell) {
  const frame = h.app.host.frame;
  const index = cell.row * frame.board.columns + cell.col;
  const rect = api.sceneFrame.cardRectAt(frame.layout, index);
  const canvas = h.doc.getElementById('stage-canvas');
  const bounds = canvas.getBoundingClientRect();
  return canvas.emit('pointerdown', {
    clientX: bounds.left + (rect.x + rect.width / 2) * bounds.width / frame.width,
    clientY: bounds.top + (rect.y + rect.height / 2) * bounds.height / frame.height,
  });
}

/** 建局到真假足迹 performing 中段（首格脚印已落地）：返回 { anchor }。 */
async function setupDirectionLabPerforming(h) {
  await settleStage(h);
  finishPreview(h);
  const anchor = h.app.controller.game.cards[0];
  assert.equal(h.app.dispatch('tap-card', anchor.id), true);
  assert.equal(h.app.dispatch('use-skill'), true);
  await settleStage(h);
  const { castingMs, activeMs } = directionLabWindows();
  h.scheduler.advance(Math.ceil(castingMs) + Math.ceil(activeMs * 0.45)); // casting + active 45%
  await settleStage(h);
  h.raf.tick(h.scheduler.now());
  await settleStage(h);
  return { anchor };
}

test('真假足迹原型·真路径：usePetSkill 建会话、净化帧零泄露、计时不暂停、揭示后普通配对', async () => {
  const h = createAppHarness({ mode: 'free', initialPet: 'dou-hao-wei', initialLevel: 6 });
  const { app, doc, scheduler, raf } = h;
  const windows = directionLabWindows();
  await settleStage(h);
  finishPreview(h);
  const anchor = app.controller.game.cards[0];
  const partner = app.controller.game.cards.find((card) =>
    card.id !== anchor.id && card.symbol === anchor.symbol && !card.isMatched && !card.isFlipped);
  assert.ok(partner, '须存在真实同伴（faceDownPartner 语义）');
  assert.equal(app.dispatch('tap-card', anchor.id), true);
  const remainingAtFlip = app.controller.game.remainingSeconds;
  assert.equal(app.dispatch('use-skill'), true);
  await settleStage(h);

  // 会话建立：L6 三条足迹、揭示前零泄露。
  let lab = app.getState().app.directionLab;
  assert.equal(lab.active, true, 'usePetSkill 后建立真假足迹会话');
  assert.equal(lab.pathCount.total, 3, 'L6 须 1 真 + 2 假共 3 条');
  assert.equal(lab.revealed, false);
  assert.equal(lab.truePathStableId, null, '揭示前不暴露真路径 id');
  assert.equal(lab.resourceImpact.energyDelta, 0, '机制本身不额外扣能量');
  assert.equal(lab.resourceImpact.moveDelta, 0, '机制本身不额外扣步数');
  assert.equal(app.controller.game.resonanceEnergy, 0, '能量消耗只来自真实 usePetSkill');

  // 净化帧：帧内 effect 哨兵化 + 零位移；真实 GameState.skillEffect 原样。
  let frame = app.host.frame;
  assert.ok(frame.directionLab, '帧须携带真假足迹 overlay');
  assert.equal(frame.skill.effect.kind, 'direction');
  assert.equal(frame.skill.effect.anchorId, DIRECTION_LAB_ANCHOR_SENTINEL, '帧内锚点哨兵化');
  assert.equal(frame.skill.effect.rowDelta, 0, '帧内 Δ行归零（不定位同伴）');
  assert.equal(frame.skill.effect.columnDelta, 0, '帧内 Δ列归零（不定位同伴）');
  assert.equal(frame.petRig.choreography.effect, frame.skill.effect, 'rig 联动读同一净化 effect');
  assert.equal(app.controller.game.skillEffect.anchorId, anchor.id, '真实局锚点未被改写');
  const realEffect = app.controller.game.skillEffect;
  assert.equal(realEffect.footprintCount,
    Math.abs(realEffect.rowDelta) + Math.abs(realEffect.columnDelta), '真实 effect 保持生产语义');
  // 净化帧卡片几何演出全静止（真假外观一致的硬证据：目标卡不倾斜）。
  for (const card of frame.board.cards) {
    const performance = api.sceneFrame.sceneCardPerformanceAt(frame, card.id);
    assert.equal(performance.rotation, 0, `${card.id} 演出期不得定向倾斜`);
    assert.equal(performance.dy, 0, `${card.id} 演出期不得定向浮起`);
  }
  // 路径契约：样式键一致、footprintCount=|Δ行|+|Δ列|、单位步、终点互不重复且背面。
  const overlay = frame.directionLab;
  assert.equal(new Set(overlay.paths.map((path) => path.styleKey)).size, 1, '真假共用同一 styleKey');
  assert.equal(new Set(overlay.paths.map((path) => path.endpointCardId)).size, 3, '终点互不重复');
  assert.ok(overlay.paths.every((path) => path.endpointCardId !== anchor.id), '终点不含锚点');
  assert.ok(overlay.paths.every((path) => {
    const cells = path.cells;
    return path.footprintCount === Math.abs(cells[cells.length - 1].row - cells[0].row)
      + Math.abs(cells[cells.length - 1].col - cells[0].col);
  }), '每条足迹 footprintCount=|Δ行|+|Δ列|');
  // 横幅：performing 期可观察。
  const banner = doc.getElementById('direction-lab-banner');
  assert.equal(banner.hidden, false);
  assert.ok(banner.textContent.includes('真假足迹'), `横幅文案（实际 ${banner.textContent}）`);

  // 演出推进：casting→active，脚印逐格落下。
  scheduler.advance(Math.ceil(windows.castingMs));
  await settleStage(h);
  raf.tick(scheduler.now());
  await settleStage(h);
  frame = app.host.frame;
  assert.equal(frame.directionLab.phase, 'performing', 'casting 结束进入路径展开');
  const midLanded = frame.directionLab.paths.map((path) => path.landed);
  scheduler.advance(Math.ceil(windows.activeMs * 0.6));
  await settleStage(h);
  raf.tick(scheduler.now());
  await settleStage(h);
  frame = app.host.frame;
  assert.ok(frame.directionLab.paths.some((path, index) => path.landed > midLanded[index]),
    'active 期脚印逐格落下');

  // 演完：controller resolve 回 idle、会话揭示一次；演出期间真实倒计时不暂停。
  scheduler.advance(Math.ceil(windows.activeMs) + 100);
  await settleStage(h);
  raf.tick(scheduler.now());
  await settleStage(h);
  assert.ok(app.controller.game.remainingSeconds < remainingAtFlip, '演出期真实倒计时不暂停');
  assert.equal(app.controller.skillPhase, 'idle');
  assert.equal(app.controller.game.skillEffect, null, '真实技能收尾清 effect');
  lab = app.getState().app.directionLab;
  assert.equal(lab.revealed, true, '演完自动揭示');
  assert.ok(lab.truePathStableId, '揭示后给出真路径 id');
  frame = app.host.frame;
  assert.equal(frame.directionLab.phase, 'revealed');
  assert.equal(frame.directionLab.truePathStableId, lab.truePathStableId);
  const truePath = frame.directionLab.paths.find(
    (path) => path.stableId === lab.truePathStableId);
  assert.equal(truePath.endpointCardId, partner.id, '真路径终点=真实同伴（机制契约）');
  assert.ok(frame.directionLab.paths.every((path) => path.landed === path.footprintCount),
    '揭示后全部落地');
  assert.ok(banner.textContent.includes('揭示'), '横幅揭示文案');

  // 正常翻第二张卡（真路径终点=同伴）→ 真实普通配对，无额外惩罚。
  const movesBefore = app.controller.game.moves;
  const scoreBefore = app.controller.game.score;
  assert.equal(app.dispatch('tap-card', partner.id), true);
  const settled = app.controller.game;
  assert.equal(settled.cards.filter((card) => card.isMatched).length, 2, '真实配对成功');
  assert.equal(settled.moves, movesBefore + 1, '步数只按普通配对 +1');
  assert.ok(settled.score > scoreBefore, '积分按普通配对规则增长');
  lab = app.getState().app.directionLab;
  assert.equal(lab.active, false, '配对结算后会话退场');
  assert.equal(lab.lastOutcomeText.includes('普通配对成功'), true, '结果文案保留');
  assert.ok(banner.textContent.includes('普通配对成功'), '横幅二翻结果');
  assert.ok(banner.textContent.includes('0/0'), '横幅明示无额外惩罚');
  app.destroy();
});

test('真假足迹原型·假路径：揭示后翻假路径终点→普通失配真实盖回→无额外惩罚', async () => {
  const h = createAppHarness({ mode: 'free', initialPet: 'dou-hao-wei', initialLevel: 6 });
  const { app, doc, scheduler } = h;
  const windows = directionLabWindows();
  await settleStage(h);
  finishPreview(h);
  const anchor = app.controller.game.cards[0];
  app.dispatch('tap-card', anchor.id);
  assert.equal(app.dispatch('use-skill'), true);
  // 演出中不追踪（不强制动画内选择）：直接等演完揭示。
  scheduler.advance(windows.resolveAfterMs + 100);
  await settleStage(h);
  rafTick(h);
  await settleStage(h);
  const lab = app.getState().app.directionLab;
  assert.equal(lab.revealed, true, '演完揭示');
  const overlay = app.host.frame.directionLab;
  const falsePath = overlay.paths.find((path) => path.stableId !== lab.truePathStableId);
  const falseEndpoint = app.controller.game.cards.find(
    (card) => card.id === falsePath.endpointCardId);
  assert.notEqual(falseEndpoint.symbol, anchor.symbol, '假路径终点非同伴（机制契约）');

  const movesBefore = app.controller.game.moves;
  const energyBefore = app.controller.game.resonanceEnergy;
  assert.equal(app.dispatch('tap-card', falseEndpoint.id), true);
  assert.equal(app.controller.game.selectedIds.length, 2, '普通失配进入双选窗口');
  assert.equal(app.controller.game.moves, movesBefore + 1, '失配按普通规则计步');
  let outcome = app.getState().app.directionLab.outcome;
  assert.equal(outcome.outcome, 'mismatch', '二翻解释为普通失配');
  assert.deepEqual(outcome.resourceImpact, { energyDelta: 0, moveDelta: 0 }, '失配无额外惩罚');

  // 真实 700ms 失配 resolver 盖回；会话随之退场，结果文案保留。
  scheduler.advance(700);
  await settleStage(h);
  assert.equal(app.controller.game.selectedIds.length, 0, '失配由真实 resolver 盖回');
  assert.ok(app.controller.game.cards.every((card) => !card.isFlipped), '两面都盖回');
  assert.equal(app.controller.game.resonanceEnergy, energyBefore, '失配不额外扣能量');
  const after = app.getState().app.directionLab;
  assert.equal(after.active, false, '失配结算后会话退场');
  assert.ok(after.lastOutcomeText.includes('普通失配'), '结果文案保留');
  assert.ok(doc.getElementById('direction-lab-banner').textContent.includes('普通失配'),
    '横幅失配结果');
  app.destroy();
});

test('真假足迹原型·交互：performing 期指针点足迹格三态循环，点不中回落常规命中（被生产守卫拒绝）', async () => {
  const h = createAppHarness({ mode: 'free', initialPet: 'dou-hao-wei', initialLevel: 6 });
  const { app, scheduler } = h;
  const { anchor } = await setupDirectionLabPerforming(h);
  const overlay = app.host.frame.directionLab;
  if (process.env.DIRECTION_LAB_DEBUG) {
    console.log('DEBUG phase', overlay.phase, 'progress', overlay.progress,
      'elapsed', app.getState().app.directionLab.elapsedMs,
      'paths', overlay.paths.map((p) => [p.stableId, p.footprintCount, p.landed]),
      'skillPhase', app.controller.skillPhase, 'moves', app.controller.game.moves);
  }
  assert.equal(overlay.phase, 'performing');
  const movesBefore = app.controller.game.moves;
  const target = overlay.paths.find((path) => path.landed >= 1);
  assert.ok(target, 'active 期已有落地足迹');
  // 点中：追踪（不发出 tap-card——步数不动）。
  tapPathCell(h, target.cells[target.landed]);
  await settleStage(h);
  let lab = app.getState().app.directionLab;
  assert.equal(lab.paths.find((entry) => entry.stableId === target.stableId).tracked, true, '首次点中=追踪');
  assert.equal(app.controller.game.moves, movesBefore, '追踪交互不产生翻牌步数');
  assert.ok(app.host.frame.directionLab.response.stableId === target.stableId, '逗号尾沿选中足迹回应');
  // 再点：排除（互斥）；三点：清除。
  tapPathCell(h, target.cells[target.landed]);
  await settleStage(h);
  lab = app.getState().app.directionLab;
  assert.equal(lab.paths.find((entry) => entry.stableId === target.stableId).excluded, true, '第二次点中=排除');
  tapPathCell(h, target.cells[target.landed]);
  await settleStage(h);
  lab = app.getState().app.directionLab;
  const cleared = lab.paths.find((entry) => entry.stableId === target.stableId);
  assert.equal(cleared.tracked, false, '第三次点中=清除');
  assert.equal(cleared.excluded, false, '第三次点中=清除');
  // 点不中（非足迹格的背面卡）：回落 host.handleTouch → tap-card 被生产守卫拒绝。
  const outsideCard = app.controller.game.cards.find(
    (card) => !card.isFlipped && !card.isMatched
      && !overlay.paths.some((path) => path.cells.some((cell) => {
        const index = cell.row * app.host.frame.board.columns + cell.col;
        return app.host.frame.board.cards[index].id === card.id;
      })));
  if (outsideCard !== undefined) {
    tapAt(h, outsideCard.id);
    assert.equal(app.controller.game.moves, movesBefore, '技能展示期翻牌仍被生产守卫拒绝');
  }
  scheduler.advance(1);
  app.destroy();
  assert.ok(anchor);
});

test('真假足迹原型·清理与降级：切宠/重开/后台清理会话；reducedMotion 构造即揭示；0.5× 演出减速', async () => {
  // 切宠清理。
  const petH = createAppHarness({ mode: 'free', initialPet: 'dou-hao-wei', initialLevel: 6 });
  await setupDirectionLabPerforming(petH);
  assert.equal(petH.app.getState().app.directionLab.active, true);
  petH.app.dispatch('switch-pet', { petId: 'tuan-yi-zai' });
  await settleStage(petH);
  assert.equal(petH.app.getState().app.directionLab.active, false, '切宠清理会话');
  petH.app.destroy();

  // 重开清理。
  const retryH = createAppHarness({ mode: 'free', initialPet: 'dou-hao-wei', initialLevel: 6 });
  await setupDirectionLabPerforming(retryH);
  retryH.app.dispatch('retry');
  await settleStage(retryH);
  assert.equal(retryH.app.getState().app.directionLab.active, false, '重开清理会话');
  retryH.app.destroy();

  // 后台清理。
  const hideH = createAppHarness({ mode: 'free', initialPet: 'dou-hao-wei', initialLevel: 6 });
  await setupDirectionLabPerforming(hideH);
  hideH.app.dispatch('hide');
  await settleStage(hideH);
  assert.equal(hideH.app.getState().app.directionLab.active, false, '后台清理会话');
  hideH.app.dispatch('show');
  await settleStage(hideH);
  hideH.app.destroy();

  // reducedMotion：usePetSkill 即静态终态并揭示（零 RAF）。
  const reducedH = createAppHarness({ mode: 'free', initialPet: 'dou-hao-wei',
    initialLevel: 6, reducedMotion: true });
  await settleStage(reducedH);
  finishPreview(reducedH);
  reducedH.app.dispatch('tap-card', reducedH.app.controller.game.cards[0].id);
  assert.equal(reducedH.app.dispatch('use-skill'), true);
  await settleStage(reducedH);
  const reducedLab = reducedH.app.getState().app.directionLab;
  assert.equal(reducedLab.revealed, true, 'reducedMotion 构造即静态终态并揭示');
  const reducedOverlay = reducedH.app.host.frame.directionLab;
  assert.equal(reducedOverlay.phase, 'revealed');
  assert.ok(reducedOverlay.paths.every((path) => path.landed === path.footprintCount), '静态终态全部落地');
  assert.equal(reducedH.raf.size(), 0, 'reducedMotion 零连续 RAF');
  reducedH.app.destroy();

  // 0.5×：演出按 timeScale 减速（frameClock 已折算；预览计时也按 0.5× 放慢）。
  const slowH = createAppHarness({ mode: 'free', initialPet: 'dou-hao-wei', initialLevel: 6,
    timeScale: 0.5 });
  const windows = directionLabWindows();
  await settleStage(slowH);
  slowH.scheduler.advance(slowH.app.controller.config().previewSeconds * 2000 + 60);
  assert.equal(slowH.app.controller.game.status, 'playing', '0.5× 预览计时也减速');
  slowH.app.dispatch('tap-card', slowH.app.controller.game.cards[0].id);
  assert.equal(slowH.app.dispatch('use-skill'), true);
  await settleStage(slowH);
  const elapsedAtCast = slowH.app.getState().app.directionLab.elapsedMs;
  slowH.scheduler.advance(400);
  await settleStage(slowH);
  slowH.raf.tick(slowH.scheduler.now());
  await settleStage(slowH);
  const elapsedAfter = slowH.app.getState().app.directionLab.elapsedMs;
  assert.ok(elapsedAfter - elapsedAtCast <= 220 && elapsedAfter - elapsedAtCast >= 180,
    `0.5× 时 400ms 墙钟只推进约 200ms 演出（实际 ${elapsedAfter - elapsedAtCast}ms）`);
  assert.ok(elapsedAfter < windows.resolveAfterMs, '0.5× 演出未提前演完');
  slowH.app.destroy();
});

test('真假足迹原型·双跑确定性：同 seed 两次完整演出会话/VM/揭示逐位一致', async () => {
  const run = async () => {
    const h = createAppHarness({ mode: 'free', initialPet: 'dou-hao-wei', initialLevel: 6,
      seed: 20261121 });
    await setupDirectionLabPerforming(h);
    const windows = directionLabWindows();
    h.scheduler.advance(windows.resolveAfterMs);
    await settleStage(h);
    rafTick(h);
    await settleStage(h);
    const lab = h.app.getState().app.directionLab;
    const overlay = h.app.host.frame.directionLab;
    const result = {
      paths: overlay.paths.map((path) => ({
        stableId: path.stableId, footprintCount: path.footprintCount,
        endpointCardId: path.endpointCardId, cells: path.cells,
      })),
      truePathStableId: lab.truePathStableId,
      pathCount: lab.pathCount,
    };
    h.app.destroy();
    return result;
  };
  assert.deepEqual(await run(), await run(), '同 seed 双跑会话与揭示逐位一致');
});

test('真假足迹页面契约：page.html 携带横幅与预览真假足迹参数行 id', () => {
  const html = readFileSync(pagePath, 'utf8');
  assert.ok(html.includes('id="direction-lab-banner"'), 'page.html 缺少 #direction-lab-banner');
  assert.ok(html.includes('id="hint-chore-direction"'), 'page.html 缺少 #hint-chore-direction');
  const css = readFileSync(cssPath, 'utf8');
  assert.ok(css.includes('.direction-lab-banner'), 'styles.css 缺少横幅样式');
});





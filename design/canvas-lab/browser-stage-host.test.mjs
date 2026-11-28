// BrowserStageHost 底座测试：fake canvas / fake RAF / fake Image。
// 验收命令：cd apps/memory-match && node --test design/canvas-lab/browser-stage-host.test.mjs
// 帧夹具全部由真实编译生产函数现场构建（requireLevelConfig/computeGameLayout/
// createGameForLevel/endPreview/selectCard/usePetSkill/buildMemoryBoard/
// buildCompanionGuide/buildSceneFrame），不手抄 fixture。
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildCanvasLab } from './build.mjs';
import { BrowserStageHost } from './browser-stage-host.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const settle = () => new Promise((resolve) => setImmediate(resolve));

// ---------- 构建一次（临时目录输出），全部测试共享 ----------
const outputDir = mkdtempSync(path.join(tmpdir(), 'canvas-lab-build-'));
const build = await buildCanvasLab({ outputDir });
const api = build.api;
const putongSources = [...api.putongRenderer.PUTONG_CANVAS_IMAGE_SOURCES];

after(() => {
  rmSync(outputDir, { recursive: true, force: true });
});

// ---------- 真实帧夹具（生产函数现场执行） ----------
function randomFor(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function ownedMeta(petId) {
  let meta = api.pets.createPetMeta();
  for (let level = 1; level <= 10; level += 1) {
    meta = api.pets.applyLevelReward(meta, {
      won: true, level, finalScore: 500 + level, previousBest: null,
    }).meta;
  }
  for (const pet of api.pets.PET_CATALOG) {
    const result = api.pets.redeemPet(meta, pet.id, 10);
    assert.ok(result.ok, `宠物夹具失败：${pet.id}/${result.reason}`);
    meta = result.meta;
  }
  return api.pets.equipPet(meta, petId);
}

function realSkillFixture(petId, { dpr = 2, phase = 'active', seed = 20261121 } = {}) {
  const config = api.challenge.requireLevelConfig(6);
  const layout = api.mobileLayout.computeGameLayout({
    viewportWidth: 390, viewportHeight: 844, safeAreaTop: 47,
    rows: config.rows, columns: config.columns, fillAvailableHeight: true,
  });
  const meta = ownedMeta(petId);
  const playing = api.game.endPreview(api.game.createGameForLevel(config, randomFor(seed)));
  const selected = api.game.selectCard(playing, playing.cards[0].id);
  const used = api.petSkills.usePetSkill(meta, selected);
  const effect = used.skillEffect;
  assert.notEqual(effect, null, `${petId} 必须产生真实技能效果`);
  assert.equal(effect.kind, api.viewModels.PET_SKILL_PRESENTATIONS[petId].kind);
  const board = api.viewModels.buildMemoryBoard(used, layout, phase);
  const pet = api.viewModels.buildCompanionGuide(used, layout, meta, phase);
  const frame = api.sceneFrame.buildSceneFrame({
    board, pet, layout, phase, effect, dpr, timestamp: 0,
  });
  const staticFrame = api.sceneFrame.buildSceneFrame({
    board: api.viewModels.buildMemoryBoard(api.petSkills.resolvePetSkill(used), layout, 'idle'),
    pet: api.viewModels.buildCompanionGuide(api.petSkills.resolvePetSkill(used), layout, meta, 'idle'),
    layout, phase: 'idle', effect: null, dpr, timestamp: 0,
  });
  return { config, layout, meta, used, effect, board, pet, frame, staticFrame };
}

const fixtures = new Map(api.pets.PET_CATALOG.map((pet) => [pet.id, realSkillFixture(pet.id)]));
const petByKind = Object.fromEntries([...fixtures.values()].map((fixture) => [fixture.effect.kind, fixture]));

// ---------- fake Image：src 赋值入队，测试显式 flush ----------
function createImageHarness({ failing = [] } = {}) {
  const failSet = new Set(failing);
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
      for (const image of batch) {
        if (failSet.has(image.src)) image.onerror?.(new Error(`fake load fail: ${image.src}`));
        else image.onload?.();
      }
      await settle();
    }
  };
  return { createImage, flush, created, pending };
}

// ---------- fake canvas：Proxy 记录 2D 方法调用与属性赋值 ----------
function createFakeCanvas(initialWidth = 300, initialHeight = 150) {
  const contextOps = [];
  const properties = {};
  const methods = new Map();
  const context = new Proxy({}, {
    get(_target, prop) {
      if (typeof prop !== 'string') return undefined;
      if (Object.prototype.hasOwnProperty.call(properties, prop)) return properties[prop];
      if (!methods.has(prop)) {
        methods.set(prop, (...args) => {
          contextOps.push({ op: prop, args });
        });
      }
      return methods.get(prop);
    },
    set(_target, prop, value) {
      properties[prop] = value;
      contextOps.push({ op: `set:${String(prop)}`, args: [value] });
      return true;
    },
  });
  const canvas = {
    width: initialWidth,
    height: initialHeight,
    getContextCalls: 0,
    contextOps,
    getContext(type) {
      assert.equal(type, '2d');
      canvas.getContextCalls += 1;
      return context;
    },
  };
  return canvas;
}

// ---------- fake RAF：单线程时钟队列，tick 只触发当批回调 ----------
function createFakeRaf() {
  let sequence = 0;
  const scheduled = new Map();
  const requestFrame = (callback) => {
    sequence += 1;
    scheduled.set(sequence, callback);
    return sequence;
  };
  const cancelFrame = (id) => {
    scheduled.delete(id);
  };
  const tick = (timestamp) => {
    const batch = [...scheduled.values()];
    for (const id of [...scheduled.keys()]) scheduled.delete(id);
    for (const callback of batch) callback(timestamp);
    return scheduled.size;
  };
  return {
    requestFrame, cancelFrame, tick,
    size: () => scheduled.size,
    callbackOf: (id) => scheduled.get(id),
    pendingIds: () => [...scheduled.keys()],
  };
}

// ---------- 组装被测宿主：一个 stage = canvas + image harness + raf ----------
function createStage({ failing, now, onCardTap, onSample, skillImageSources,
  enrichFrame, continuousExtra } = {}) {
  const canvas = createFakeCanvas();
  const harness = createImageHarness({ failing });
  const raf = createFakeRaf();
  const host = new BrowserStageHost({
    canvas,
    sceneFrame: api.sceneFrame,
    renderer: new api.skillRenderer.SkillRenderer(),
    skillImageSources: skillImageSources === undefined
      ? api.skillRenderer.skillRendererImageSources
      : skillImageSources,
    createImage: harness.createImage,
    requestFrame: raf.requestFrame,
    cancelFrame: raf.cancelFrame,
    now,
    onCardTap,
    onSample,
    enrichFrame,
    continuousExtra,
  });
  return { host, canvas, harness, raf };
}

// flush 先行：setFrame / preloadImages 的 Promise 要等 fake Image 的 onload 才
// resolve，而 onload 只在 flush 里触发——因此必须「先发起 → flush → 再 await
// 发起 Promise」，否则会等一个永远不会自己完成的加载。
async function frameSet(host, harness, frame) {
  const starting = host.start(frame);
  await harness.flush();
  await starting;
}

async function imagePreload(host, harness, sources) {
  const loading = host.preloadImages(sources);
  void loading.catch(() => {});
  await harness.flush();
  await loading;
}

async function imagePreloadRejects(host, harness, sources, pattern) {
  const loading = host.preloadImages(sources);
  void loading.catch(() => {});
  await harness.flush();
  await assert.rejects(() => loading, pattern);
}

async function frameSetRejects(host, harness, frame, pattern) {
  const starting = host.start(frame);
  void starting.catch(() => {});
  await harness.flush();
  await assert.rejects(() => starting, pattern);
}

// ==================== 构建产物 ====================

test('构建产物：真实 runtime + 25 PNG + 13 MP3 内嵌 + 生产源 SHA + 临时目录输出', () => {
  const evidence = build.evidence;
  assert.equal(evidence.labOnly, true);
  assert.equal(evidence.productionWriteback, false);
  assert.equal(evidence.imageData.entries, 25);
  assert.deepEqual(
    [evidence.imageData.pets, evidence.imageData.fruits, evidence.imageData.putongMotion],
    [3, 15, 7],
    'Canvas 舞台图片 = 3 宠 + 15 水果 + 7 蒲瞳分镜',
  );
  assert.equal(evidence.audio.entries, 13);
  assert.deepEqual(evidence.audio.groups, { bgm: 1, 'sfx-basic': 6, 'sfx-pet': 6 });
  assert.equal(evidence.audio.loopable, 1, '仅 1 条 BGM 可循环');
  assert.equal(evidence.indexHtml, 'not-written-by-this-card', '本卡不写生成版 index.html');

  // 生产源只读 + SHA-256 留痕：13 个入口 + 依赖闭包（layout-rpx/game-contract/双 manifest）。
  const hashes = evidence.productionSourceSha256;
  const expectedSources = [
    'miniprogram/utils/game.ts',
    'miniprogram/utils/challenge.ts',
    'miniprogram/utils/pets.ts',
    'miniprogram/utils/pet-skills.ts',
    'miniprogram/utils/audio.ts',
    'miniprogram/utils/mobile-layout.ts',
    'miniprogram/components/shared/view-models.ts',
    'miniprogram/components/shared/skill-presentation.ts',
    'miniprogram/components/shared/layout-rpx.ts',
    'miniprogram/components/shared/game-contract.ts',
    'miniprogram/components/canvas-stage/scene-frame.ts',
    'miniprogram/components/canvas-stage/renderer.ts',
    'miniprogram/components/canvas-stage/skill-renderer.ts',
    'miniprogram/components/canvas-stage/putong-renderer.ts',
    'miniprogram/components/canvas-stage/direction-renderer.ts',
    'miniprogram/assets/manifest.ts',
    'miniprogram/assets/audio/manifest.ts',
  ];
  for (const source of expectedSources) {
    assert.match(hashes[source], /^[0-9a-f]{64}$/, `缺少生产源 SHA：${source}`);
  }
  assert.ok(!Object.keys(hashes).includes('miniprogram/components/canvas-stage/stage-host.ts'),
    '本卡不编译 StageHost（浏览器底座在 design/canvas-lab 另行实现）');

  // 浏览器 runtime 源：微型加载器 + 真实模块，window.CanvasLabProduction 唯一出口。
  assert.ok(build.runtimeSource.includes('window.CanvasLabProduction'));
  for (const moduleId of [
    'utils/game.js', 'utils/mobile-layout.js', 'components/shared/view-models.js',
    'components/canvas-stage/scene-frame.js', 'components/canvas-stage/renderer.js',
    'components/canvas-stage/skill-renderer.js', 'components/canvas-stage/putong-renderer.js',
    'components/canvas-stage/direction-renderer.js',
  ]) {
    assert.ok(build.runtimeSource.includes(`${JSON.stringify(moduleId)}:function`),
      `runtime 源缺少模块：${moduleId}`);
  }

  // 临时目录输出：四个产物齐备且内容与内存构建一致。
  const output = build.output;
  assert.equal(output.dir, outputDir);
  assert.equal(readFileSync(output.runtime, 'utf8'), build.runtimeSource);
  const imagesFile = JSON.parse(readFileSync(output.images, 'utf8'));
  assert.equal(Object.keys(imagesFile).length, 25);
  for (const uri of Object.values(imagesFile)) {
    assert.match(uri, /^data:image\/png;base64,[A-Za-z0-9+/=]+$/);
  }
  const audioFile = JSON.parse(readFileSync(output.audio, 'utf8'));
  assert.equal(Object.keys(audioFile).length, 13);
  for (const [id, uri] of Object.entries(audioFile)) {
    assert.match(uri, /^data:audio\/mpeg;base64,[A-Za-z0-9+/=]+$/, `${id} 须为 MP3 data URI`);
    assert.equal(Buffer.from(uri.split(',')[1], 'base64').subarray(0, 3).toString('latin1'), 'ID3');
  }
  const evidenceFile = JSON.parse(readFileSync(output.evidence, 'utf8'));
  assert.equal(evidenceFile.imageData.entries, 25);
  assert.equal(evidenceFile.audio.entries, 13);

  // 内嵌图片映射覆盖蒲瞳 7 分镜（SkillRenderer 的真实资源清单）。
  for (const source of putongSources) {
    assert.ok(build.images[source], `内嵌映射缺少蒲瞳分镜：${source}`);
  }
  // 三类技能资源枚举：candidates 有分镜、direction/reveal 为空（真实生产函数）。
  const candidates = fixtures.get('pu-tong');
  assert.equal(api.skillRenderer.skillRendererImageSources(candidates.frame).length, 7);
  assert.equal(api.skillRenderer.skillRendererImageSources(petByKind.direction.frame).length, 0);
  assert.equal(api.skillRenderer.skillRendererImageSources(petByKind.reveal.frame).length, 0);
});

test('构建 smoke 证据：三宠效果链真实执行且各自独立', () => {
  const effects = build.evidence.effects;
  assert.equal(effects.length, 3);
  assert.deepEqual(effects.map((entry) => entry.effectKind).sort(), ['candidates', 'direction', 'reveal']);
  for (const entry of effects) {
    assert.equal(entry.boardCards, 20, 'L6 = 20 卡');
    assert.equal(entry.continuous, true, 'active 相位须连续帧');
    assert.equal(entry.dpr, 2);
    assert.equal(entry.pixelWidth, 780);
    assert.equal(entry.pixelHeight, 1688);
  }
});

// ==================== 构造守卫 ====================

test('构造守卫：缺 canvas/sceneFrame/renderer 直接拒绝', () => {
  const renderer = new api.skillRenderer.SkillRenderer();
  assert.throws(() => new BrowserStageHost({}), TypeError);
  assert.throws(() => new BrowserStageHost({ canvas: createFakeCanvas() }), TypeError);
  assert.throws(() => new BrowserStageHost({
    canvas: createFakeCanvas(), sceneFrame: api.sceneFrame,
  }), TypeError);
  assert.throws(() => new BrowserStageHost({
    canvas: { getContext: () => null }, sceneFrame: api.sceneFrame, renderer,
  }), /context unavailable/);
  const host = new BrowserStageHost({
    canvas: createFakeCanvas(), sceneFrame: api.sceneFrame, renderer,
    createImage: () => ({}),
  });
  assert.equal(host.getState().running, false);
});

// ==================== DPR 与逻辑坐标 ====================

test('DPR：backing store = 逻辑 × DPR，命中永远用逻辑坐标，渲染 setTransform(dpr)', async () => {
  const { host, canvas, harness, raf } = createStage();
  const frame = fixtures.get('pu-tong').frame;
  assert.equal(frame.dpr, 2);
  assert.equal(frame.width, 390);
  assert.equal(frame.height, 844);
  await frameSet(host, harness, frame);
  assert.equal(canvas.width, 780, 'backing store 宽 = 390 × 2');
  assert.equal(canvas.height, 1688, 'backing store 高 = 844 × 2');
  const transform = canvas.contextOps.find((entry) => entry.op === 'setTransform');
  assert.deepEqual(transform.args, [2, 0, 0, 2, 0, 0], '渲染须按 DPR 缩放坐标系');

  // 逻辑坐标命中：卡 0 中心（CSS px，与 backing store 无关）。
  const rect = api.sceneFrame.cardRectAt(fixtures.get('pu-tong').layout, 0);
  const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  const card0 = frame.board.cards[0];
  assert.equal(host.cardIdAtTouch(center), card0.id);
  // 越界 / 非有限值返回 null（不做 DPR 二次缩放）。
  assert.equal(host.cardIdAtTouch({ x: frame.width + 5, y: 10 }), null);
  assert.equal(host.cardIdAtTouch({ x: Number.NaN, y: 10 }), null);
  // 卡间隙（非卡面）不命中。
  const gapTouch = { x: rect.x + rect.width + 1, y: rect.y + 1 };
  const gapRect = api.sceneFrame.cardRectAt(fixtures.get('pu-tong').layout, 1);
  if (gapTouch.x < gapRect.x) {
    assert.equal(host.cardIdAtTouch(gapTouch), null);
  }
  // handleTouch 回传意图并触发 onCardTap。
  const taps = [];
  const interactive = createStage({ onCardTap: (id) => taps.push(id) });
  await frameSet(interactive.host, interactive.harness, frame);
  assert.equal(interactive.host.handleTouch(center), card0.id);
  assert.deepEqual(taps, [card0.id]);
  // 静止帧无连续 RAF；技能帧尚未进入（本帧为 active，应有唯一 RAF）。
  assert.ok(raf.size() <= 1);
  const dprChange = await host.resize(320, 568, 3);
  assert.equal(dprChange, undefined);
  await harness.flush();
  assert.equal(canvas.width, 960, 'resize 后 backing store = 320 × 3');
  assert.equal(canvas.height, 1704);
  const transformAfter = canvas.contextOps.filter((entry) => entry.op === 'setTransform');
  assert.deepEqual(transformAfter[transformAfter.length - 1].args, [3, 0, 0, 3, 0, 0]);
  host.stop();
});

// ==================== 三类技能资源 ====================

test('三类技能资源：candidates 预载 7 分镜；direction/reveal 只载卡面与宠物图', async () => {
  const expectations = [
    { petId: 'pu-tong', kind: 'candidates', putongCount: 7 },
    { petId: 'dou-hao-wei', kind: 'direction', putongCount: 0 },
    { petId: 'tuan-yi-zai', kind: 'reveal', putongCount: 0 },
  ];
  for (const expected of expectations) {
    const { host, harness } = createStage();
    const fixture = fixtures.get(expected.petId);
    await frameSet(host, harness, fixture.frame);
    const loaded = harness.created.map((image) => image.src);
    const putongLoaded = loaded.filter((src) => putongSources.includes(src));
    assert.equal(putongLoaded.length, expected.putongCount,
      `${expected.petId}（${expected.kind}）分镜资源数量`);
    // 卡面水果按当盘真实符号去重（L6 = 10 对 → 10 张水果）+ 宠物图始终预载
    // （sceneImageSources 真实枚举）。
    const fruitLoaded = loaded.filter((src) => src.startsWith('/assets/fruits/'));
    assert.equal(fruitLoaded.length, 10, `${expected.petId} 当盘水果卡面去重预载`);
    assert.ok(loaded.includes(`/assets/pets/${expected.petId}.png`), `${expected.petId} 宠物图`);
    // 同一逻辑图只建一个 Image。
    assert.equal(new Set(loaded).size, loaded.length, `${expected.petId} 无重复加载`);
    assert.equal(loaded.length, 10 + 1 + expected.putongCount);
    // 真实渲染已发生：蒲瞳分镜/方向罗盘/精准双环各自出现在绘制指令里。
    assert.ok(host.getMetrics().renderedFrames >= 1);
  }
  // 蒲瞳 casting 相位同样预载分镜并连续渲染。
  const casting = createStage();
  const castingFixture = realSkillFixture('pu-tong', { phase: 'casting', seed: 20261122 });
  await frameSet(casting.host, casting.harness, castingFixture.frame);
  assert.ok(casting.raf.size() === 1, 'casting 相位须启动连续 RAF');
  casting.host.stop();
});

test('三类技能渲染真实执行：分镜 drawImage / 罗盘与脚印 / 精准双环', async () => {
  // candidates：蒲瞳枝桠 + 候选藤蔓（drawImage 消费分镜图）。
  const putong = createStage();
  await frameSet(putong.host, putong.harness, fixtures.get('pu-tong').frame);
  const drawnSources = putong.canvas.contextOps
    .filter((entry) => entry.op === 'drawImage')
    .map((entry) => entry.args[0].src);
  assert.ok(drawnSources.some((src) => src.startsWith('/assets/motion/putong/leaf-gaze-')),
    '蒲瞳枝桠分镜须被真实绘制');
  assert.ok(drawnSources.some((src) => src.startsWith('/assets/motion/putong/leaf-scan-')
    || src.startsWith('/assets/motion/putong/leaf-print')), '候选藤蔓分镜须被真实绘制');
  assert.ok(putong.canvas.contextOps.some((entry) => entry.op === 'fillText' && entry.args[0] === '候选'));

  // direction：罗盘圆环 + 箭头 + 步数说明（无图片资源，纯矢量）。
  const direction = createStage();
  const directionFixture = fixtures.get('dou-hao-wei');
  await frameSet(direction.host, direction.harness, directionFixture.frame);
  const directionOps = direction.canvas.contextOps;
  assert.ok(directionOps.some((entry) => entry.op === 'arc'), '罗盘圆环');
  assert.ok(directionOps.some((entry) => entry.op === 'fillText' && entry.args[0] === directionFixture.effect.arrow),
    '罗盘箭头取真实 effect.arrow');
  const directionText = directionOps.find((entry) => entry.op === 'fillText'
    && typeof entry.args[0] === 'string' && entry.args[0].includes('步'));
  assert.ok(directionText, '步数说明文案');

  // reveal：精准一对两卡各双环 + 中心连线（纯矢量）。
  const reveal = createStage();
  const revealFixture = fixtures.get('tuan-yi-zai');
  await frameSet(reveal.host, reveal.harness, revealFixture.frame);
  const revealOps = reveal.canvas.contextOps;
  const arcs = revealOps.filter((entry) => entry.op === 'arc');
  assert.ok(arcs.length >= 4, '两张精准卡 × 双环 ≥ 4 次圆弧');
  assert.ok(revealOps.some((entry) => entry.op === 'moveTo')
    && revealOps.some((entry) => entry.op === 'lineTo'), '精准一对中心连线');
});

// ==================== 图片缓存去重 ====================

test('图片缓存去重：同 src 不重建 Image；并发 preload 复用在途 Promise', async () => {
  const { host, harness } = createStage();
  await imagePreload(host, harness, ['/cache/a.png', '/cache/a.png', '/cache/b.png']);
  assert.equal(harness.created.length, 2, '同 src 去重后只建 2 个 Image');
  // 已加载路径直接命中缓存：不 flush 也不新建。
  await host.preloadImages(['/cache/a.png', '/cache/b.png']);
  assert.equal(harness.created.length, 2);
  // 并发两批同 src 请求：只建一个 Image（在途 Promise 复用）。
  const first = host.preloadImages(['/cache/c.png']);
  const second = host.preloadImages(['/cache/c.png']);
  assert.equal(harness.created.length, 3, '在途去重：并发只建 1 个');
  await harness.flush();
  await first;
  await second;
  assert.equal(harness.created.length, 3);
  // 同帧重复 setFrame：不新建、不重复计数。
  const frameHost = createStage();
  const frame = fixtures.get('tuan-yi-zai').frame;
  await frameSet(frameHost.host, frameHost.harness, frame);
  const createdAfterFirst = frameHost.harness.created.length;
  await frameSet(frameHost.host, frameHost.harness, frame);
  assert.equal(frameHost.harness.created.length, createdAfterFirst, '重复帧零新建 Image');
  // metrics：imageLoads 只按真实加载计数（缓存命中不计）。
  const metrics = host.getMetrics();
  assert.equal(metrics.imageLoads, 3);
  assert.equal(metrics.imageFailures, 0);
});

// ==================== 事件单帧 vs 技能连续 RAF ====================

test('静态帧事件单帧：无 effect 或 resolve 相位或 reducedMotion 不启动 RAF', async () => {
  const { host, harness, raf } = createStage();
  const fixture = fixtures.get('dou-hao-wei');
  await frameSet(host, harness, fixture.staticFrame);
  assert.equal(host.getMetrics().renderedFrames, 1, '静态帧只画一次');
  assert.equal(raf.size(), 0, '静态帧不调度 RAF');
  // 再次 setFrame 静态帧：仍是单帧重绘。
  await frameSet(host, harness, fixture.staticFrame);
  assert.equal(host.getMetrics().renderedFrames, 2);
  assert.equal(raf.size(), 0);
  // reducedMotion 的技能帧：单帧、无 RAF（sceneFrameNeedsContinuousFrames 真实判定）。
  const reduced = api.sceneFrame.withSceneViewport(
    { ...fixture.frame, reducedMotion: true }, 390, 844, 2,
  );
  await frameSet(host, harness, reduced);
  assert.equal(raf.size(), 0, 'reducedMotion 不连续渲染');
  // resolve 相位技能帧：单帧、无 RAF。
  const resolvedFrame = api.sceneFrame.buildSceneFrame({
    board: fixture.board, pet: fixture.pet, layout: fixture.layout,
    phase: 'resolve', effect: fixture.effect, dpr: 2, timestamp: 0,
  });
  await frameSet(host, harness, resolvedFrame);
  assert.equal(raf.size(), 0, 'resolve 相位撤回连续渲染');
});

test('技能连续 RAF：唯一在途回调、时间戳推进、切静态帧即取消', async () => {
  const samples = [];
  const stage = createStage({ onSample: (sample) => samples.push(sample) });
  const fixture = fixtures.get('pu-tong');
  await frameSet(stage.host, stage.harness, fixture.frame);
  assert.ok(api.sceneFrame.sceneFrameNeedsContinuousFrames(fixture.frame));
  assert.equal(stage.raf.size(), 1, 'active 技能帧调度唯一 RAF');

  // tick：回调渲染 + 立即重排（仍是唯一在途回调），帧时间戳来自 RAF 时间戳。
  const frameSamples = () => samples.filter((sample) => sample.kind === 'frame');
  assert.equal(frameSamples().length, 1, 'start 初始渲染一帧');
  const pendingAfter = stage.raf.tick(100);
  assert.equal(pendingAfter, 1, '渲染后仍恰有一个在途回调');
  assert.equal(frameSamples().length, 2);
  assert.equal(frameSamples()[frameSamples().length - 1].timestamp, 100, '帧时间戳 = RAF 时间戳');
  assert.ok(frameSamples()[frameSamples().length - 1].durationMs >= 0);
  stage.raf.tick(200);
  assert.equal(frameSamples().length, 3);

  // 世代切换：换静态帧 → 取消 RAF；残留旧回调手动触发也不复活。
  const staleCallback = stage.raf.callbackOf(stage.raf.pendingIds()[0]);
  assert.ok(typeof staleCallback === 'function');
  await frameSet(stage.host, stage.harness, fixture.staticFrame);
  assert.equal(stage.raf.size(), 0, '静态帧取消连续 RAF');
  const framesBefore = stage.host.getMetrics().renderedFrames;
  staleCallback(9999);
  assert.equal(stage.host.getMetrics().renderedFrames, framesBefore, '旧回调不渲染');
  assert.equal(stage.raf.size(), 0, '旧回调不重排');
});

// ==================== stop / resume / destroy ====================

test('stop：唯一 RAF 取消；旧回调不复活；resume 重绘并重新调度', async () => {
  const { host, harness, raf } = createStage();
  const fixture = fixtures.get('tuan-yi-zai');
  await frameSet(host, harness, fixture.frame);
  assert.equal(raf.size(), 1);
  const staleCallback = raf.callbackOf(raf.pendingIds()[0]);
  const framesBeforeStop = host.getMetrics().renderedFrames;

  host.stop();
  assert.deepEqual(host.getState(), { running: false, destroyed: false, scheduled: false });
  assert.equal(raf.size(), 0, 'stop 取消在途回调');

  // 旧 RAF 回调在 stop 之后被平台触发：世代号不匹配 → 不渲染、不重排。
  staleCallback(5000);
  assert.equal(host.getMetrics().renderedFrames, framesBeforeStop, 'stop 后旧 RAF 不复活');
  assert.equal(raf.size(), 0);

  // resume：静态化前先恢复连续帧——重绘一次并重新调度唯一 RAF。
  host.resume();
  assert.deepEqual(host.getState(), { running: true, destroyed: false, scheduled: true });
  assert.equal(host.getMetrics().renderedFrames, framesBeforeStop + 1, 'resume 单帧重绘');
  assert.equal(raf.size(), 1, 'resume 恢复连续调度');
  raf.tick(300);
  assert.equal(host.getMetrics().renderedFrames, framesBeforeStop + 2, 'RAF 继续推进');

  // stop→resume→stop 循环不产生第二个在途回调。
  host.stop();
  host.resume();
  host.stop();
  assert.equal(raf.size(), 0);
});

test('destroy：清空缓存；旧回调不复活；setFrame 与 preload 不再生效', async () => {
  const { host, harness, raf } = createStage();
  const fixture = fixtures.get('dou-hao-wei');
  await frameSet(host, harness, fixture.frame);
  assert.equal(raf.size(), 1);
  const staleCallback = raf.callbackOf(raf.pendingIds()[0]);
  const imagesBefore = host.getMetrics().imageLoads;
  const framesBefore = host.getMetrics().renderedFrames;

  host.destroy();
  assert.deepEqual(host.getState(), { running: false, destroyed: true, scheduled: false });
  assert.equal(raf.size(), 0);
  const createdBefore = harness.created.length;

  // 旧回调触发：destroyed 守卫直接丢弃。
  staleCallback(6000);
  assert.equal(host.getMetrics().renderedFrames, framesBefore, 'destroy 后旧 RAF 不复活');
  assert.equal(raf.size(), 0);

  // destroy 后 setFrame / start / resize / preload 全部 no-op。
  await host.setFrame(fixture.frame);
  await harness.flush();
  await host.start(fixture.frame);
  await host.resize(320, 568, 2);
  await host.preloadImages(['/after-destroy.png']);
  await harness.flush();
  assert.equal(harness.created.length, createdBefore, 'destroy 后不再创建 Image');
  assert.equal(host.getMetrics().renderedFrames, framesBefore, 'destroy 后不再渲染');
  assert.equal(host.getMetrics().imageLoads, imagesBefore, 'destroy 后不再计数加载');
  assert.equal(host.cardIdAtTouch({ x: 10, y: 10 }), null, 'destroy 后命中返回 null');
  host.stop();
  host.resume();
  host.destroy();
  assert.equal(host.getState().destroyed, true);
});

// ==================== 资源失败与帧耗时指标 ====================

test('资源失败：loadImage 拒绝、失败指标与采样、后续正常帧不受污染', async () => {
  const { host, harness } = createStage({ failing: ['/bad.png'] });
  await imagePreloadRejects(host, harness, ['/bad.png', '/good.png'],
    /Canvas image load failed: \/bad\.png/);
  const metrics = host.getMetrics();
  assert.equal(metrics.imageFailures, 1);
  assert.equal(metrics.imageLoads, 2, '成败各计一次采样');
  // 失败来源不进缓存：重试会再次创建 Image（2 + 1 = 3）。
  await imagePreloadRejects(host, harness, ['/bad.png'], /Canvas image load failed/);
  assert.equal(harness.created.length, 3, '失败后重试可再次创建（缓存不收失败项）');
  // 失败资源所在帧：setFrame 抛出且不渲染。
  const frame = fixtures.get('tuan-yi-zai').frame;
  const hostile = createStage({ failing: [frame.board.cards[0].image] });
  await frameSetRejects(hostile.host, hostile.harness, frame, /Canvas image load failed/);
  assert.equal(hostile.host.getMetrics().renderedFrames, 0, '资源失败不绘制');
  assert.equal(hostile.host.getMetrics().imageFailures, 1);
});

test('帧耗时与图片耗时指标：now 注入驱动 lastFrameMs 与 maxFrameMs', async () => {
  const clock = { now: 1000, step: 0 };
  const now = () => {
    const value = clock.now;
    clock.now += clock.step;
    return value;
  };
  const { host, harness } = createStage({ now });
  const fixture = fixtures.get('tuan-yi-zai');
  // step=0：加载与渲染耗时均为 0。
  await frameSet(host, harness, fixture.frame);
  assert.equal(host.getMetrics().lastFrameMs, 0);
  // step=7：每个 now() 调用推进 7ms——图片加载耗时与帧耗时均可测。
  clock.step = 7;
  host.stop();
  host.resume();
  assert.equal(host.getMetrics().lastFrameMs, 7, 'resume 单帧耗时 = now 差值');
  assert.equal(host.getMetrics().maxFrameMs, 7);
  host.stop();
  // 加载耗时：新图在 step=7 下计 7ms（startedAt 与 sample 两次 now() 之差）。
  const loads = createStage({ now });
  clock.step = 7;
  await imagePreload(loads.host, loads.harness, ['/metric/new.png']);
  assert.equal(loads.host.getMetrics().lastImageLoadMs, 7, '图片加载耗时 = now 差值');
  // 更慢帧刷新 maxFrameMs：先装入静态帧（step=0），再以 step=12 重绘。
  clock.step = 0;
  await frameSet(loads.host, loads.harness, fixtures.get('tuan-yi-zai').staticFrame);
  clock.step = 12;
  loads.host.stop();
  loads.host.resume();
  assert.equal(loads.host.getMetrics().lastFrameMs, 12);
  assert.equal(loads.host.getMetrics().maxFrameMs, 12);
  // onSample 采样完整：image 成败 + frame 耗时。
  clock.step = 0;
  const seen = [];
  const sampled = createStage({ onSample: (sample) => seen.push(sample), now });
  await frameSet(sampled.host, sampled.harness, fixtures.get('pu-tong').frame);
  assert.ok(seen.some((sample) => sample.kind === 'image' && sample.success === true
    && typeof sample.durationMs === 'number'));
  assert.ok(seen.some((sample) => sample.kind === 'frame' && typeof sample.durationMs === 'number'
    && typeof sample.timestamp === 'number'));
  sampled.host.stop();
  loads.host.stop();
});

test('并发 setFrame 世代取消：旧帧资源晚到也不绘制旧帧', async () => {
  const { host, harness } = createStage();
  const first = fixtures.get('pu-tong').frame;
  const second = fixtures.get('dou-hao-wei').frame;
  const firstStart = host.start(first);
  void firstStart.catch(() => {});
  const secondStart = host.start(second);
  void secondStart.catch(() => {});
  await harness.flush();
  await firstStart;
  await secondStart;
  // 两次并发：只有最后一次世代存活（frameRevision 守卫）。
  assert.equal(host.getMetrics().renderedFrames, 1, '并发 setFrame 只绘制最新帧');
  assert.equal(harness.created.filter((image) => image.src.startsWith('/assets/pets/dou-hao-wei')).length, 1);
  // 再补一次串行 setFrame，正常绘制。
  await frameSet(host, harness, first);
  assert.equal(host.getMetrics().renderedFrames, 2);
});

// ==================== 翻面动画：共享姿势函数与宿主条目生命周期 ====================

// 设计侧 motion.js（生成器预览同一实现）与生产共享函数交叉锁定。
const require_ = createRequire(import.meta.url);
const motion = require_('../canvas-assets/cards/motion.js');

test('翻面共享函数与 cards/motion.js 样本一致（0/0.25/0.5/0.75/1、双向、多时长）', () => {
  assert.equal(api.sceneFrame.SCENE_CARD_FLIP_DURATION_MS, motion.FLIP.durationMs);
  const approx = (a, b) => Math.abs(a - b) <= 1e-12;
  for (const durationMs of [undefined, 520, 300]) {
    for (const startFace of ['back', 'front']) {
      for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
        const duration = durationMs ?? motion.FLIP.durationMs;
        const elapsedMs = duration * fraction;
        const scene = api.sceneFrame.sceneCardFlipPose(
          { cardId: 'card-0', startFace, startedAt: 0, durationMs },
          elapsedMs,
          false,
        );
        const design = motion.flipPose({ elapsedMs, durationMs, startFace });
        assert.equal(scene.durationMs, design.duration, `duration ${durationMs}`);
        assert.ok(approx(scene.progress, design.progress), `progress ${durationMs}/${fraction}`);
        assert.ok(approx(scene.eased, design.eased), `eased ${durationMs}/${fraction}`);
        assert.equal(scene.face, design.face, `face ${durationMs}/${startFace}/${fraction}`);
        assert.equal(scene.faceUp, design.faceUp);
        assert.equal(scene.faceSwapCount, design.faceSwapCount);
        assert.ok(approx(scene.scaleX, design.scaleX), `scaleX ${durationMs}/${fraction}`);
        assert.ok(approx(scene.scaleY, design.scaleY), `scaleY ${durationMs}/${fraction}`);
        assert.ok(approx(scene.brightness, design.brightness), `brightness ${durationMs}/${fraction}`);
        assert.equal(scene.reducedMotion, design.reducedMotion);
      }
      // reducedMotion 立即终态样本：换面、scale=1、brightness=1。
      const sceneReduced = api.sceneFrame.sceneCardFlipPose(
        { cardId: 'card-0', startFace, startedAt: 7 },
        7,
        true,
      );
      const designReduced = motion.flipPose({
        elapsedMs: 0, durationMs, startFace, reducedMotion: true,
      });
      assert.equal(sceneReduced.face, designReduced.face);
      assert.equal(sceneReduced.faceUp, designReduced.faceUp);
      assert.equal(sceneReduced.faceSwapCount, designReduced.faceSwapCount);
      assert.equal(sceneReduced.scaleX, designReduced.scaleX);
      assert.equal(sceneReduced.scaleY, designReduced.scaleY);
      assert.equal(sceneReduced.brightness, designReduced.brightness);
      assert.equal(sceneReduced.reducedMotion, designReduced.reducedMotion);
    }
  }
  // 中点精确换面（与 motion.js 同一规则）。
  const flip = { cardId: 'card-0', startFace: 'back', startedAt: 0 };
  assert.equal(api.sceneFrame.sceneCardFlipPose(flip, 259.999, false).face, 'back');
  assert.equal(api.sceneFrame.sceneCardFlipPose(flip, 260, false).face, 'front');
  assert.equal(api.sceneFrame.sceneCardFlipPose(flip, 260.001, false).face, 'front');
});

/** 构造只改某张卡 faceUp 的同布局帧（其余 VM 原样保留）。 */
function boardWithFace(frame, id, faceUp) {
  return {
    ...frame,
    board: {
      ...frame.board,
      cards: frame.board.cards.map((card) => (card.id === id ? { ...card, faceUp } : card)),
    },
  };
}

function fruitDrawCount(canvas, source) {
  return canvas.contextOps
    .filter((entry) => entry.op === 'drawImage' && entry.args[0]?.src === source)
    .length;
}

function dimOverlayCount(canvas) {
  return canvas.contextOps
    .filter((entry) => entry.op === 'set:globalAlpha'
      && typeof entry.args[0] === 'number' && entry.args[0] > 1e-6 && entry.args[0] < 1)
    .length;
}

/** 中间帧必须与 cards/preview.js 同序：save → 卡心 translate → 原尺寸 scale → 卡面/明暗。 */
function assertFlipTransformSequence(stage, startOp, cardIndex, pose) {
  const ops = stage.canvas.contextOps.slice(startOp);
  const rect = api.sceneFrame.cardRectAt(stage.host.frame.layout, cardIndex);
  const translate = ops.findIndex((entry) => entry.op === 'translate'
    && entry.args[0] === rect.x + rect.width / 2
    && entry.args[1] === rect.y + rect.height / 2);
  assert.ok(translate > 0, '中间帧必须先平移到未缩放卡心');
  assert.equal(ops[translate - 1].op, 'save');
  assert.deepEqual(ops[translate + 1], { op: 'scale', args: [pose.scaleX, pose.scaleY] });
  assert.ok(ops.some((entry) => entry.op === 'fillRect'
    && entry.args.length === 4
    && entry.args[0] === -rect.width / 2 && entry.args[1] === -rect.height / 2
    && entry.args[2] === rect.width && entry.args[3] === rect.height),
  '明暗层保持原尺寸，不能按缩放矩形重算内部几何');
}

test('翻面生命周期 back→front：生成条目、中点换面绘制、520ms 终态停表', async () => {
  const stage = createStage();
  const base = fixtures.get('dou-hao-wei').staticFrame;
  // 洗牌后 id 顺序不定：选中亮卡按 id 解析（staticFrame 恰有唯一 faceUp 卡）。
  const upCard = base.board.cards.find((card) => card.faceUp === true);
  assert.notEqual(upCard, undefined, 'staticFrame 必须有选中亮卡');
  const upId = upCard.id;
  const upIndex = base.board.cards.findIndex((card) => card.id === upId);
  const upImage = upCard.image;

  await frameSet(stage.host, stage.harness, boardWithFace(base, upId, false));
  assert.equal(stage.raf.size(), 0, '起始静态帧无 RAF');
  assert.equal(fruitDrawCount(stage.canvas, upImage), 0);

  // 翻起：亮卡 faceUp false→true，宿主生成条目并注入帧。
  await frameSet(stage.host, stage.harness, boardWithFace(base, upId, true));
  assert.deepEqual(stage.host.frame.cardFlips, [
    { cardId: upId, startFace: 'back', startedAt: 0, durationMs: 520 },
  ]);
  assert.equal(stage.host.cardFlips.size, 1);
  assert.ok(api.sceneFrame.sceneFrameNeedsContinuousFrames(stage.host.frame), '有效翻面驱动连续帧');
  assert.equal(stage.raf.size(), 1, '翻面启动唯一 RAF');
  // 起始面（背面）绘制：进度 0 时无缩放无明暗、无卡面图。
  assert.equal(fruitDrawCount(stage.canvas, upImage), 0);
  assert.equal(dimOverlayCount(stage.canvas), 0);

  // 130ms（progress 0.25）：仍画背面，卡心缩放与原尺寸明暗叠加各一次。
  let frameStart = stage.canvas.contextOps.length;
  stage.raf.tick(130);
  assert.equal(stage.raf.size(), 1, '翻面进行中保持唯一 RAF');
  assert.equal(fruitDrawCount(stage.canvas, upImage), 0, '中点前画起始面（背面）');
  assert.equal(dimOverlayCount(stage.canvas), 1, '明暗压暗叠加恰好一次');
  const pose130 = api.sceneFrame.sceneCardFlipPoseAt(stage.host.frame, upId);
  assertFlipTransformSequence(stage, frameStart, upIndex, pose130);

  // 260ms（线性中点）：恰好换到目标面，scaleX≈0、brightness=0.62。
  frameStart = stage.canvas.contextOps.length;
  stage.raf.tick(260);
  const pose260 = api.sceneFrame.sceneCardFlipPoseAt(stage.host.frame, upId);
  assert.equal(pose260.face, 'front');
  assert.equal(pose260.faceSwapCount, 1);
  assert.equal(pose260.brightness, 0.62);
  assert.equal(fruitDrawCount(stage.canvas, upImage), 1, '中点精确画目标面');
  assertFlipTransformSequence(stage, frameStart, upIndex, pose260);

  // 390ms（progress 0.75）：继续目标面，仍只有一组卡心变换。
  frameStart = stage.canvas.contextOps.length;
  stage.raf.tick(390);
  assert.equal(fruitDrawCount(stage.canvas, upImage), 2, '中点后画目标面（正面）');
  const pose390 = api.sceneFrame.sceneCardFlipPoseAt(stage.host.frame, upId);
  assertFlipTransformSequence(stage, frameStart, upIndex, pose390);
  const dimAfter390 = dimOverlayCount(stage.canvas);

  // 520ms 精确终点：条目清理、原生终态帧渲染、RAF 停止。
  const framesBeforeEnd = stage.host.getMetrics().renderedFrames;
  frameStart = stage.canvas.contextOps.length;
  stage.raf.tick(520);
  assert.equal(stage.raf.size(), 0, '翻面走完停止连续 RAF');
  assert.equal(stage.host.cardFlips.size, 0, '条目已清理');
  assert.equal(stage.host.frame.cardFlips.length, 0, '帧内翻面输入已清空');
  assert.equal(stage.host.getMetrics().renderedFrames, framesBeforeEnd + 1, '终态帧渲染一次');
  assert.equal(fruitDrawCount(stage.canvas, upImage), 3, '终态帧整卡正面');
  assert.equal(dimOverlayCount(stage.canvas), dimAfter390, '终态帧不再有明暗叠加');
  assert.equal(stage.canvas.contextOps.slice(frameStart).filter((entry) => entry.op === 'scale').length, 0,
    '终态绘制序列不残留中间帧 scale');
  // 停表后再 tick 无任何回调。
  stage.raf.tick(700);
  assert.equal(stage.host.getMetrics().renderedFrames, framesBeforeEnd + 1);
});

test('真实 RAF 五时刻对拍：0/130/260/390/520ms 同姿势与同绘制序列', async () => {
  const samples = [];
  const stage = createStage({ onSample: (sample) => samples.push(sample) });
  const base = fixtures.get('dou-hao-wei').staticFrame;
  const upCard = base.board.cards.find((card) => card.faceUp === true);
  assert.notEqual(upCard, undefined);
  const upId = upCard.id;
  const upImage = upCard.image;
  await frameSet(stage.host, stage.harness, boardWithFace(base, upId, false));
  let opOffset = stage.canvas.contextOps.length;
  await frameSet(stage.host, stage.harness, boardWithFace(base, upId, true));
  assert.equal(stage.raf.size(), 1);

  const faces = [];
  const readSample = (elapsedMs) => {
    assert.equal(stage.host.frame.timestamp, elapsedMs);
    const pose = api.sceneFrame.sceneCardFlipPoseAt(stage.host.frame, upId);
    assert.notEqual(pose, null);
    const design = motion.flipPose({ elapsedMs, startFace: 'back', durationMs: 520 });
    assert.equal(pose.durationMs, design.duration);
    for (const key of ['elapsedMs', 'progress', 'eased', 'face', 'faceUp', 'scaleX', 'scaleY',
      'brightness', 'faceSwapCount', 'reducedMotion']) {
      assert.equal(pose[key], design[key], `${elapsedMs}ms ${key} 与 motion.js 不一致`);
    }
    const ops = stage.canvas.contextOps.slice(opOffset);
    opOffset = stage.canvas.contextOps.length;
    faces.push(pose.face);
    return { pose, ops };
  };

  const initial = readSample(0);
  assert.equal(initial.ops.filter((entry) => entry.op === 'scale').length, 0, '起点不做缩放');
  assert.equal(initial.ops.filter((entry) => entry.op === 'drawImage' && entry.args[0]?.src === upImage).length, 0);

  for (const elapsedMs of [130, 260, 390]) {
    stage.raf.tick(elapsedMs);
    const { pose, ops } = readSample(elapsedMs);
    const scales = ops.filter((entry) => entry.op === 'scale');
    assert.deepEqual(scales.map((entry) => entry.args), [[pose.scaleX, pose.scaleY]],
      `${elapsedMs}ms 必须以卡心 Canvas scale 绘制`);
    const scaleIndex = ops.indexOf(scales[0]);
    assert.equal(ops[scaleIndex - 1].op, 'translate', 'scale 前必须 translate 到卡心');
    assert.equal(ops[scaleIndex - 2].op, 'save', '翻面变换必须局部 save/restore');
    const dark = 1 - pose.brightness;
    assert.ok(ops.some((entry) => entry.op === 'set:globalAlpha' && entry.args[0] === dark),
      `${elapsedMs}ms 明暗 alpha 必须与 motion.js 一致`);
    const fruits = ops.filter((entry) => entry.op === 'drawImage' && entry.args[0]?.src === upImage);
    assert.equal(fruits.length, elapsedMs < 260 ? 0 : 1, '中点恰好切换卡面图一次');
    assert.equal(stage.raf.size(), 1, '进行中至多一个 RAF');
  }
  assert.deepEqual(faces, ['back', 'back', 'front', 'front'], '五个时刻中只在 260ms 换面');

  stage.raf.tick(520);
  const terminalOps = stage.canvas.contextOps.slice(opOffset);
  assert.equal(stage.host.frame.timestamp, 520);
  assert.equal(stage.host.cardFlips.size, 0, '520ms 条目终态清理');
  assert.equal(stage.host.frame.cardFlips.length, 0);
  assert.equal(stage.raf.size(), 0, '520ms 自然停表');
  assert.equal(terminalOps.filter((entry) => entry.op === 'scale').length, 0, '终态无残留缩放');
  assert.equal(terminalOps.filter((entry) => entry.op === 'drawImage' && entry.args[0]?.src === upImage).length, 1);
  assert.deepEqual(samples.filter((sample) => sample.kind === 'frame').map((sample) => sample.timestamp),
    [0, 0, 130, 260, 390, 520], '真实 RAF 帧采样必须同时间戳');
  stage.host.destroy();
});

test('反向翻面与失配盖回：front→back 中点前仍画正面，双卡同时盖回', async () => {
  const stage = createStage();
  const base = fixtures.get('dou-hao-wei').staticFrame;
  const upCard = base.board.cards.find((card) => card.faceUp === true);
  assert.notEqual(upCard, undefined);
  const otherCard = base.board.cards.find((card) => card.id !== upCard.id && card.image !== upCard.image);
  assert.notEqual(otherCard, undefined, '必须存在另一张不同卡面的背面卡');
  assert.notEqual(upCard.image, otherCard.image, '两张失配卡必须是不同卡面');

  const withFaces = (firstFaceUp, secondFaceUp) => ({
    ...base,
    board: {
      ...base.board,
      cards: base.board.cards.map((card) => {
        if (card.id === upCard.id) return { ...card, faceUp: firstFaceUp };
        if (card.id === otherCard.id) return { ...card, faceUp: secondFaceUp };
        return card;
      }),
    },
  });

  // 失配序列：双卡背面 → 双卡亮出（back→front）→ 同时盖回（front→back）。
  await frameSet(stage.host, stage.harness, withFaces(false, false));
  assert.equal(stage.raf.size(), 0);
  await frameSet(stage.host, stage.harness, withFaces(true, true));
  assert.deepEqual(
    stage.host.frame.cardFlips.map((entry) => [entry.cardId, entry.startFace]).sort(),
    [[otherCard.id, 'back'], [upCard.id, 'back']],
    '双卡翻起各生成一条 back→front',
  );
  assert.equal(stage.raf.size(), 1, '双卡翻面仍只有一个在途回调');
  stage.raf.tick(130);
  assert.equal(fruitDrawCount(stage.canvas, upCard.image), 0, '翻起中点前画背面');
  assert.equal(fruitDrawCount(stage.canvas, otherCard.image), 0);

  // 盖回：两条整条替换为 front 起始。
  await frameSet(stage.host, stage.harness, withFaces(false, false));
  assert.deepEqual(
    stage.host.frame.cardFlips.map((entry) => [entry.cardId, entry.startFace]).sort(),
    [[otherCard.id, 'front'], [upCard.id, 'front']],
    '失配盖回整条替换为 front→back',
  );
  assert.equal(stage.host.cardFlips.size, 2, '同卡替换不新增条目');
  // 盖回起始面（正面）绘制。
  assert.equal(fruitDrawCount(stage.canvas, upCard.image), 1, '进度 0：起始面（正面）');
  assert.equal(fruitDrawCount(stage.canvas, otherCard.image), 1);
  stage.raf.tick(130);
  assert.equal(fruitDrawCount(stage.canvas, upCard.image), 2, '中点前仍是正面');
  assert.equal(fruitDrawCount(stage.canvas, otherCard.image), 2);
  stage.raf.tick(390);
  assert.equal(fruitDrawCount(stage.canvas, upCard.image), 2, '中点后翻到背面');
  assert.equal(fruitDrawCount(stage.canvas, otherCard.image), 2);
  stage.raf.tick(600);
  assert.equal(stage.raf.size(), 0);
  assert.equal(stage.host.cardFlips.size, 0);
});

test('翻面更新：中途反向时整条替换，startFace 取变化前的面', async () => {
  const stage = createStage();
  const base = fixtures.get('dou-hao-wei').staticFrame;
  const downCard = base.board.cards.find((card) => card.faceUp !== true);
  assert.notEqual(downCard, undefined);
  const downId = downCard.id;

  await frameSet(stage.host, stage.harness, boardWithFace(base, downId, false));
  await frameSet(stage.host, stage.harness, boardWithFace(base, downId, true));
  assert.deepEqual(stage.host.frame.cardFlips, [
    { cardId: downId, startFace: 'back', startedAt: 0, durationMs: 520 },
  ]);
  stage.raf.tick(100);
  assert.equal(stage.host.cardFlips.size, 1);

  // 100ms 处反向盖回：条目替换为 front 起始、startedAt = 新帧时间戳。
  const reverseFrame = { ...boardWithFace(base, downId, false), timestamp: 120 };
  await frameSet(stage.host, stage.harness, reverseFrame);
  assert.deepEqual(stage.host.frame.cardFlips, [
    { cardId: downId, startFace: 'front', startedAt: 120, durationMs: 520 },
  ]);
  assert.equal(stage.host.cardFlips.size, 1, '同卡不产生第二条');
  assert.equal(stage.raf.size(), 1);
  // 反向翻面从 120ms 起算：120+520 才终态。
  stage.raf.tick(600);
  assert.equal(stage.host.cardFlips.size, 1, '600ms 时反向翻面尚未走完');
  stage.raf.tick(641);
  assert.equal(stage.host.cardFlips.size, 0, '641ms ≥ 120+520 终态清理');
  assert.equal(stage.raf.size(), 0);
});

test('预览结束全盘翻回；重开/换局（新预览盘）不继承也不生成旧动画', async () => {
  const stage = createStage();
  const fixture = fixtures.get('pu-tong');
  const config = api.challenge.requireLevelConfig(6);
  const previewGame = api.game.createGameForLevel(config, randomFor(20261123));
  const previewBoard = api.viewModels.buildMemoryBoard(previewGame, fixture.layout, 'idle');
  const playingBoard = api.viewModels.buildMemoryBoard(
    api.game.endPreview(previewGame), fixture.layout, 'idle',
  );
  const frameOf = (board) => api.sceneFrame.buildSceneFrame({
    board, pet: fixture.staticFrame.pet, layout: fixture.layout,
    phase: 'idle', effect: null, dpr: 2, timestamp: 0,
  });

  await frameSet(stage.host, stage.harness, frameOf(playingBoard));
  assert.equal(stage.raf.size(), 0);

  // 重开/换局：进入全新预览盘（preview 卡全亮）。不生成翻面动画。
  await frameSet(stage.host, stage.harness, frameOf(previewBoard));
  assert.equal(stage.host.cardFlips.size, 0, '重开不生成翻面条目');
  assert.equal(stage.host.frame.cardFlips.length, 0);
  assert.equal(stage.raf.size(), 0, '重开无旧动画、无 RAF');
  assert.ok(previewBoard.cards.every((card) => card.preview === true && card.faceUp === true));

  // 预览结束：全盘 20 张 front→back 翻回。
  await frameSet(stage.host, stage.harness, frameOf(playingBoard));
  assert.equal(stage.host.frame.cardFlips.length, 20, '预览结束全盘翻回 20 条');
  assert.ok(stage.host.frame.cardFlips.every((entry) => entry.startFace === 'front'));
  assert.equal(stage.raf.size(), 1);
  stage.raf.tick(260);
  assert.equal(stage.raf.size(), 1, '全盘翻面进行中');
  stage.raf.tick(600);
  assert.equal(stage.raf.size(), 0, '全盘翻面结束停表');
  assert.equal(stage.host.cardFlips.size, 0);
});

test('减少动态：换面直接终态，条目清除且无 RAF', async () => {
  const stage = createStage();
  const base = fixtures.get('dou-hao-wei').staticFrame;
  const upCard = base.board.cards.find((card) => card.faceUp === true);
  assert.notEqual(upCard, undefined);
  const upId = upCard.id;
  const upImage = upCard.image;

  await frameSet(stage.host, stage.harness, boardWithFace(base, upId, false));
  // 同帧翻起 + reducedMotion：无条目、无 RAF，画面立即终态正面。
  const flipReduced = { ...boardWithFace(base, upId, true), reducedMotion: true };
  await frameSet(stage.host, stage.harness, flipReduced);
  assert.equal(stage.host.cardFlips.size, 0, '减少动态清除翻面条目');
  assert.equal(stage.host.frame.cardFlips.length, 0);
  assert.equal(stage.raf.size(), 0, '减少动态不连续渲染');
  assert.equal(fruitDrawCount(stage.canvas, upImage), 1, '立即绘制终态正面');
  assert.equal(dimOverlayCount(stage.canvas), 0, '无明暗动画');

  // 动画进行中切换到减少动态帧：条目随即清除。
  const active = createStage();
  await frameSet(active.host, active.harness, boardWithFace(base, upId, false));
  await frameSet(active.host, active.harness, boardWithFace(base, upId, true));
  assert.equal(active.host.cardFlips.size, 1);
  active.raf.tick(130);
  assert.equal(active.raf.size(), 1);
  await frameSet(active.host, active.harness, flipReduced);
  assert.equal(active.host.cardFlips.size, 0, '切到减少动态帧清除条目');
  assert.equal(active.raf.size(), 0, '并停止连续 RAF');
});

test('destroy 中途销毁：翻面条目与 RAF 一并清理', async () => {
  const stage = createStage();
  const base = fixtures.get('dou-hao-wei').staticFrame;
  const upCard = base.board.cards.find((card) => card.faceUp === true);
  assert.notEqual(upCard, undefined);
  await frameSet(stage.host, stage.harness, boardWithFace(base, upCard.id, false));
  await frameSet(stage.host, stage.harness, boardWithFace(base, upCard.id, true));
  assert.equal(stage.host.cardFlips.size, 1);
  assert.equal(stage.raf.size(), 1);
  const framesBefore = stage.host.getMetrics().renderedFrames;
  const staleCallback = stage.raf.callbackOf(stage.raf.pendingIds()[0]);

  stage.host.destroy();
  assert.equal(stage.host.cardFlips.size, 0, '销毁清空翻面条目');
  assert.equal(stage.raf.size(), 0);
  staleCallback(600);
  assert.equal(stage.host.getMetrics().renderedFrames, framesBefore, '销毁后旧回调不复活');
});

test('翻面与技能共存：共用唯一 RAF，翻面走完技能仍在，技能收尾全部停表', async () => {
  const stage = createStage();
  const fixture = fixtures.get('pu-tong');
  await frameSet(stage.host, stage.harness, fixture.frame);
  assert.equal(stage.raf.size(), 1, '技能帧先启动 RAF');

  // 选一张非候选、非正面、卡面图与已亮卡不同的卡翻起。
  const flipCard = fixture.board.cards.find((card) =>
    !card.faceUp && !card.candidate && card.image !== fixture.board.cards[0].image);
  assert.notEqual(flipCard, undefined, '必须存在可翻的背面卡');
  const flipped = boardWithFace(fixture.frame, flipCard.id, true);
  await frameSet(stage.host, stage.harness, flipped);
  assert.equal(stage.host.cardFlips.size, 1, '技能进行中照样生成翻面条目');
  assert.equal(stage.raf.size(), 1, '技能与翻面共用唯一 RAF');

  // 中点前后中间面切换（该卡卡面图在 390ms 才出现）。
  stage.raf.tick(130);
  assert.equal(fruitDrawCount(stage.canvas, flipCard.image), 0, '中点前画背面');
  assert.equal(stage.raf.size(), 1);
  stage.raf.tick(390);
  assert.ok(fruitDrawCount(stage.canvas, flipCard.image) >= 1, '中点后画正面');

  // 翻面走完：条目清理但技能仍驱动连续帧。
  stage.raf.tick(600);
  assert.equal(stage.host.cardFlips.size, 0);
  assert.equal(stage.raf.size(), 1, '技能仍在，RAF 不因翻面结束而停');

  // 技能收尾（effect 清空、卡面保持）：全部停表，且不生成新翻面。
  const settled = { ...flipped, skill: { phase: 'idle', effect: null } };
  await frameSet(stage.host, stage.harness, settled);
  assert.equal(stage.host.cardFlips.size, 0);
  assert.equal(stage.raf.size(), 0, '技能收尾停表');
});

// ==================== PetRig 逐帧富化与连续帧扩展（钩子契约） ====================

test('enrichFrame/continuousExtra：静态帧按 lab 侧判定调度 RAF，逐帧按新时间戳富化后停表', async () => {
  const enrichTimestamps = [];
  const staticFrame = { ...fixtures.get('pu-tong').staticFrame, timestamp: 1000 };
  assert.equal(api.sceneFrame.sceneFrameNeedsContinuousFrames(staticFrame), false, '夹具须为非连续静态帧');
  const rigMarker = { atlasSrc: 'data:image/png;base64,AA==', petId: 'pu-tong', phase: 'resolve', parts: [] };
  const stage = createStage({
    enrichFrame: (frame) => {
      enrichTimestamps.push(frame.timestamp);
      return { ...frame, petRig: { ...rigMarker, atTimestamp: frame.timestamp } };
    },
    // 模拟 PetRig resolve 收尾：1000 起补满 300ms（1300 后不再需要连续帧）。
    continuousExtra: (frame) => frame.timestamp < 1300,
  });
  await frameSet(stage.host, stage.harness, staticFrame);
  assert.equal(stage.raf.size(), 1, '生产判定之外的 lab 侧连续帧需求必须调度 RAF');
  stage.raf.tick(1160);
  assert.deepEqual(enrichTimestamps, [1160], 'RAF 每步以推进后的时间戳富化');
  assert.equal(stage.host.frame.timestamp, 1160);
  assert.equal(stage.host.frame.petRig.atTimestamp, 1160, '富化产物入帧');
  assert.equal(stage.raf.size(), 1, '收尾未走满仍唯一 RAF');
  stage.raf.tick(1400);
  assert.deepEqual(enrichTimestamps, [1160, 1400]);
  assert.equal(stage.raf.size(), 0, '收尾走满后渲染终态帧并停表');
  assert.equal(stage.host.frame.petRig.atTimestamp, 1400, '终态帧保留富化产物');
  const frames = stage.host.getMetrics().renderedFrames;
  stage.raf.tick(1600);
  assert.equal(stage.host.getMetrics().renderedFrames, frames, '停表后旧回调不复活');
  stage.host.destroy();
});

test('enrichFrame 异常不拖垮渲染：按原帧绘制并保持调度纪律', async () => {
  const staticFrame = { ...fixtures.get('pu-tong').staticFrame, timestamp: 1000 };
  const stage = createStage({
    enrichFrame: () => { throw new Error('enrich boom'); },
    continuousExtra: () => true,
  });
  await frameSet(stage.host, stage.harness, staticFrame);
  const frames = stage.host.getMetrics().renderedFrames;
  stage.raf.tick(1100);
  assert.equal(stage.host.getMetrics().renderedFrames, frames + 1, '富化异常时仍按原帧绘制');
  assert.equal(stage.host.frame.petRig, null, '原帧未被异常富化污染');
  assert.equal(stage.raf.size(), 1, '连续帧调度不受富化异常影响');
  // continuousExtra 异常同样兜底为 false（不调度）。
  const broken = createStage({ continuousExtra: () => { throw new Error('extra boom'); } });
  await frameSet(broken.host, broken.harness, staticFrame);
  assert.equal(broken.raf.size(), 0, '连续帧扩展判定异常时按生产语义停表');
  stage.host.destroy();
  broken.host.destroy();
});

test('resume 亦按当前帧富化；无钩子宿主行为不变（petRig 缺省回退整图）', async () => {
  const rigMarker = { atlasSrc: 'data:image/png;base64,AA==', parts: [], phase: 'resolve' };
  const staticFrame = { ...fixtures.get('pu-tong').staticFrame, timestamp: 1000 };
  const stage = createStage({
    enrichFrame: (frame) => ({ ...frame, petRig: { ...rigMarker, atTimestamp: frame.timestamp } }),
  });
  await frameSet(stage.host, stage.harness, staticFrame);
  assert.equal(stage.raf.size(), 0, '无 continuousExtra 的静态帧不调度');
  stage.host.stop();
  stage.host.resume();
  assert.equal(stage.host.frame.petRig.atTimestamp, 1000, 'resume 重渲染前先富化当前帧');
  stage.host.destroy();

  const plain = createStage();
  await frameSet(plain.host, plain.harness, staticFrame);
  assert.equal(plain.host.enrichFrame, null);
  assert.equal(plain.host.continuousExtra, null);
  assert.equal(plain.raf.size(), 0);
  assert.equal(plain.host.frame.petRig, null, '无钩子帧不被改写');
  plain.host.destroy();
});




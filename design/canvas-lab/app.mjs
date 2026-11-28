// Canvas 完整关卡浏览器外壳（design/canvas-lab · LAB ONLY）。
// 「DOM 原生外壳 + Canvas 舞台」：本文件不实现任何游戏规则——预览/倒计时/
// 配对/失配/胜负/解锁/奖励/营地/技能相位全部由 GameController 驱动真实编译
// runtime 结算；Canvas 帧由真实 SceneFrame/SkillRenderer 经 BrowserStageHost
// 绘制；指针命中走真实 sceneTouchToPoint/cardIdAtPoint，再转交 tapCard，
// 页面不二次裁决规则（按钮/输入只发 dispatch 意图）。
// 对外只读挂载口径：getState / dispatch / subscribe（实验室可选模块消费）。

import { GameController } from './game-controller.mjs';
import { BrowserAudio } from './browser-audio.mjs';
import { BrowserStageHost } from './browser-stage-host.mjs';
import { createChoreographyPreview, createDirectionLabOverlayPainter,
  sanitizeDirectionEffectForLab, buildDirectionLabOverlayPayload } from './choreography-preview.mjs';
import { createDirectionLabSession } from './direction-lab.mjs';

export const CANVAS_LAB_APP_VERSION = '1.4.0';
export const CANVAS_LAB_VIEWPORT_PRESETS = Object.freeze([
  Object.freeze({ name: 'PC 1440×900', width: 1440, height: 900 }),
  Object.freeze({ name: 'PC 1280×800', width: 1280, height: 800 }),
  Object.freeze({ name: 'Mobile 390×844', width: 390, height: 844 }),
  Object.freeze({ name: 'Mobile 320×568', width: 320, height: 568 }),
]);
export const CANVAS_LAB_SCENES = Object.freeze([
  Object.freeze({ id: 'floating-island', label: '浮岛晨光', layers: '晨空 / 远岛 / 云叶', motion: '四朵云叶水平正弦漂移' }),
  Object.freeze({ id: 'mint-forest', label: '薄荷林地', layers: '薄荷天空 / 双树林 / 柔光', motion: '林冠轻摆与五片林叶路径' }),
  Object.freeze({ id: 'starry-camp', label: '星夜营地', layers: '深紫夜空 / 星点 / 营地光晕', motion: '24 星点与三层营火呼吸' }),
]);
export const CANVAS_LAB_PRIMARY_TABS = Object.freeze(['game', 'details', 'background']);
export const CANVAS_LAB_DETAIL_DOMAINS = Object.freeze(['pet-rig', 'cards', 'hints']);
export const CANVAS_LAB_DETAIL_SPEEDS = Object.freeze([1, 0.5, 0.25, 2]);
export const CANVAS_LAB_DETAIL_ZOOMS = Object.freeze([1, 1.5, 2]);
export const CANVAS_LAB_SPEED_STEPS = Object.freeze([1, 0.5, 0.25, 2]);
/** 慢放翻牌演示：用户显式点击后降到的游戏速度（真实 timeScale）。 */
export const CANVAS_LAB_SLOW_FLIP_SPEED = 0.5;

// ==================== PetRig 部件演出驱动（lab 侧 motion 适配器） ====================
// 消费 build.mjs 已校验的真实 pet-rig 资产（manifest / 三宠 atlas data URI /
// motion.js 纯函数时间轴）：按真实 petId / skillPhase / 帧时间戳 / reducedMotion
// 采样部件状态，烘焙图集打包偏移后生成生产 ScenePetRig VM，交由真实编译
// pet-rig-renderer 逐部件绘制（rig 缺省/未预载时渲染器回退 petImage 整图）。
// 相位窗口与 GameController 真实技能时钟对齐（casting=castingDurationMs，
// active=resolveAfterMs-castingDurationMs，resolve=motion 时长）：rig 时间轴
// 按窗口等比映射，宠物演出与棋盘特效/音频同钟；resolve 相位在控制器同步回落
// idle 后由本驱动按 epoch 守卫补满 900ms 收尾演出。
export const CANVAS_LAB_PET_RIG_PHASES = Object.freeze(['idle', 'casting', 'active', 'resolve']);

/** 控制器相位窗口（虚拟时钟 ms）：从真实 skillPresentation 读取，读取失败回退 1:1。 */
export function petRigPhaseWindows(runtime, motion) {
  const windows = {};
  try {
    const petId = runtime?.pets?.PET_CATALOG?.[0]?.id ?? 'pu-tong';
    const presentation = runtime.skillPresentation.getSkillPresentation(petId, 'casting');
    if (Number.isFinite(presentation.castingDurationMs) && presentation.castingDurationMs > 0) {
      windows.casting = presentation.castingDurationMs;
    }
    if (Number.isFinite(presentation.resolveAfterMs)
      && presentation.resolveAfterMs > presentation.castingDurationMs) {
      windows.active = presentation.resolveAfterMs - presentation.castingDurationMs;
    }
  } catch {
    // 真实 presentation 不可读时保持缺省：rig 时间轴 1:1 走自己的毫秒。
  }
  const resolveMs = motion?.PHASES?.resolve?.durationMs;
  if (Number.isFinite(resolveMs) && resolveMs > 0) windows.resolve = resolveMs;
  return windows;
}

/**
 * PetRig 驱动器：纯采样 + 状态观察，不创建 Image/RAF/定时器。
 * observe 在每次 frameForState（状态流渲染）时喂入控制器快照；sample 在
 * 推帧与宿主 RAF 逐帧富化时按帧时间戳采样。epoch 变化（切宠/重开/后台/
 * 暂停）即整组清理回 idle——旧姿势不跨局存活。
 */
export function createPetRigDriver(options = {}) {
  const manifest = options.manifest ?? null;
  const atlases = options.atlases ?? null;
  const motion = options.motion ?? null;
  const windows = options.phaseWindows ?? {};
  const usable = manifest !== null && atlases !== null && motion !== null
    && typeof motion.buildTimeline === 'function'
    && typeof motion.sampleTimeline === 'function'
    && manifest.pets !== null && typeof manifest.pets === 'object';
  const timelines = new Map();
  const current = { epoch: null, petId: null, phase: 'idle', startedAt: null, effect: null };
  let resolveSettled = false;
  let lastSample = null;

  function phaseDuration(phase) {
    return motion?.PHASES?.[phase]?.durationMs ?? 0;
  }
  function windowOf(phase) {
    if (phase === 'resolve') return windows.resolve ?? phaseDuration('resolve');
    if (phase === 'casting') return windows.casting ?? null;
    if (phase === 'active') return windows.active ?? null;
    return null;
  }
  function timelineFor(petId, phase) {
    const key = `${petId}:${phase}`;
    if (!timelines.has(key)) timelines.set(key, motion.buildTimeline(manifest, petId, phase));
    return timelines.get(key);
  }
  function reset() {
    current.phase = 'idle';
    current.startedAt = null;
    current.effect = null;
    resolveSettled = false;
  }
  function elapsedAt(timestamp) {
    return current.startedAt === null ? 0 : Math.max(0, Number(timestamp) - current.startedAt);
  }
  /** resolve 收尾是否已走满窗口（此后不再驱动连续帧）。 */
  function resolveHoldExpired(timestamp) {
    if (current.phase !== 'resolve') return false;
    const window = windowOf('resolve');
    return window === null ? false : elapsedAt(timestamp) >= window;
  }
  /** rig 采样时间：casting/active 按控制器窗口等比映射（与棋盘特效/音频同钟），
   * resolve 1:1 走满；idle 以帧时间戳取模循环（无连续 RAF 时即静态）。 */
  function rigTimeAt(timestamp) {
    if (current.phase === 'idle') {
      const duration = phaseDuration('idle');
      return duration > 0 ? Math.max(0, Number(timestamp)) % duration : 0;
    }
    const duration = phaseDuration(current.phase);
    const window = windowOf(current.phase);
    const elapsed = elapsedAt(timestamp);
    if (window === null || !Number.isFinite(window) || window <= 0) {
      return Math.min(elapsed, duration);
    }
    return Math.min(duration, (elapsed / window) * duration);
  }

  function observe(petId, phase, epoch, timestamp, reducedMotion, effect = null) {
    if (current.epoch !== null && epoch !== current.epoch) reset();
    current.epoch = epoch;
    if (petId !== current.petId) {
      current.petId = petId;
      reset();
    }
    const next = CANVAS_LAB_PET_RIG_PHASES.includes(phase) ? phase : 'idle';
    if (next !== 'idle') {
      if (current.phase !== next) {
        current.phase = next;
        current.startedAt = Number(timestamp);
      }
      // 只接收控制器当帧真实 effect；不根据宠物或卡牌答案另行构造。
      if (effect !== null && typeof effect === 'object') current.effect = effect;
      return;
    }
    // 控制器回 idle：resolve 收尾按窗口继续补满（epoch 守卫），其余相位立即清理。
    if (current.phase === 'resolve') {
      // reducedMotion 也保留一张静态 resolve 语义帧；时间到或下一次状态变更才清理。
      if (resolveHoldExpired(timestamp)) reset();
      return;
    }
    if (current.phase !== 'idle') reset();
  }

  function sample(timestamp, reducedMotion) {
    if (!usable || current.petId === null) return null;
    const pet = manifest.pets[current.petId];
    const atlasSrc = atlases[current.petId];
    if (pet === null || pet === undefined || typeof atlasSrc !== 'string' || atlasSrc === '') return null;
    // resolve 收尾过期：第一次返回终态姿势（终帧渲染一次），此后复位回 idle。
    if (current.phase === 'resolve' && resolveHoldExpired(timestamp)) {
      if (resolveSettled) reset();
      else resolveSettled = true;
    }
    const phase = current.phase;
    const timeMs = rigTimeAt(timestamp);
    const sampled = motion.sampleTimeline(
      timelineFor(current.petId, phase), timeMs, { reducedMotion: reducedMotion === true });
    const parts = [];
    for (const part of pet.parts) {
      const state = sampled.parts[part.id];
      if (state === undefined) continue;
      const origin = part.localOrigin;
      const rect = part.sourceRect;
      const pivot = part.pivot;
      parts.push({
        id: part.id,
        zIndex: part.zIndex,
        sourceRect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        // atlas 像素枢轴：源坐标 pivot 平移进图集空间（-localOrigin+sourceRect）。
        pivot: { x: pivot.x - origin.x + rect.x, y: pivot.y - origin.y + rect.y },
        // 平移烘焙：图集打包偏移（localOrigin-sourceRect）+ 姿势位移（motion 采样）。
        translate: {
          x: origin.x - rect.x + state.translate.x,
          y: origin.y - rect.y + state.translate.y,
        },
        rotate: state.rotate,
        scale: { x: state.scale.x, y: state.scale.y },
        opacity: state.opacity,
      });
    }
    lastSample = {
      petId: current.petId, phase, timeMs: sampled.timeMs, durationMs: sampled.durationMs,
      reducedMotion: sampled.reducedMotion === true, parts: parts.length,
      effectKind: current.effect?.kind ?? null,
    };
    return {
      atlasSrc, petId: current.petId, phase, timeMs: sampled.timeMs,
      durationMs: sampled.durationMs, parts, epoch: current.epoch,
      choreography: current.effect === null || current.startedAt === null ? undefined : {
        effect: current.effect, phase, startedAt: current.startedAt, timestamp: Number(timestamp),
        durationMs: windowOf(current.phase) ?? sampled.durationMs,
      },
    };
  }

  /** 连续帧扩展：仅 resolve 收尾未走满且未减少动态时需要 lab 侧 RAF。 */
  function isOngoing(timestamp, reducedMotion) {
    if (!usable || reducedMotion === true) return false;
    if (current.phase !== 'resolve') return false;
    return !resolveHoldExpired(timestamp);
  }

  function getSnapshot() {
    return {
      available: usable,
      petId: current.petId,
      phase: current.phase,
      startedAt: current.startedAt,
      epoch: current.epoch,
      ...(lastSample ?? { timeMs: null, durationMs: null, reducedMotion: null, parts: 0 }),
    };
  }

  return { observe, sample, isOngoing, getSnapshot };
}

/**
 * PetRig 装饰器工厂：destRect（棋盘外扩 10px 安全区收敛）+ 施法聚焦 spotlight。
 * 主舞台与棋盘提示联动预览共用同一装饰逻辑（DI 注入，避免第二套实现）。
 */
export function createPetRigDecorator(runtime) {
  return function decoratePetRig(frame, rig) {
    if (rig === null) return null;
    const staged = { ...frame, petRig: rig };
    const destRect = runtime.sceneFrame.scenePetRigDestRect(staged);
    const focused = rig.phase === 'casting' || rig.phase === 'active' || rig.phase === 'resolve';
    return { ...rig, destRect,
      spotlight: focused && !frame.reducedMotion ? {
        x: destRect.x + destRect.width / 2, y: destRect.y + destRect.height / 2,
        radius: Math.max(destRect.width, destRect.height) * 0.62,
        alpha: rig.phase === 'resolve' ? 0.18 : 0.38,
      } : undefined };
  };
}

function defaultScheduler() {
  return {
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
  };
}

function browserStorage(win) {
  try {
    if (win && typeof win.localStorage?.getItem === 'function') return win.localStorage;
  } catch {
    // file:// 或隐私模式可能拒绝访问 localStorage：降级为无持久化。
  }
  return null;
}

function normalizeViewport(viewport) {
  const value = viewport ?? {};
  const positive = (candidate, fallback) =>
    Number.isFinite(candidate) && candidate > 0 ? candidate : fallback;
  const nonNegative = (candidate, fallback) =>
    Number.isFinite(candidate) && candidate >= 0 ? candidate : fallback;
  return {
    width: positive(value.width, 390),
    height: positive(value.height, 844),
    safeAreaTop: nonNegative(value.safeAreaTop, 47),
  };
}

export function createCanvasLabApp(options = {}) {
  if (options === null || typeof options !== 'object') {
    throw new TypeError('createCanvasLabApp requires an options object');
  }
  const doc = options.document ?? (typeof document === 'undefined' ? null : document);
  if (doc === null || typeof doc.getElementById !== 'function') {
    throw new TypeError('createCanvasLabApp requires a document with getElementById');
  }
  const win = options.window ?? (typeof window === 'undefined' ? {} : window);
  const runtime = options.runtime ?? win.CanvasLabProduction ?? null;
  if (runtime === null || typeof runtime.game?.createGameForLevel !== 'function') {
    throw new TypeError('createCanvasLabApp requires the real compiled runtime (window.CanvasLabProduction)');
  }
  const canvas = options.canvas ?? doc.getElementById('stage-canvas');
  if (canvas === null || canvas === undefined || typeof canvas.getContext !== 'function') {
    throw new TypeError('createCanvasLabApp requires the #stage-canvas canvas element');
  }

  let dpr = options.dpr ?? (Number.isFinite(win.devicePixelRatio) && win.devicePixelRatio > 0
    ? win.devicePixelRatio : 1);
  let viewport = normalizeViewport(options.viewport);
  const initialViewport = { ...viewport };
  const initialDpr = dpr;
  const seed = Number.isInteger(options.seed) ? options.seed : 20261121;
  const images = options.images ?? win.CanvasLabImages ?? {};
  const audioSources = options.audioSources ?? win.CanvasLabAudioSources ?? {};
  const scheduler = options.scheduler ?? defaultScheduler();
  const now = options.now ?? (() => Date.now());
  // 帧时钟：与 RAF 时间戳同轴。RAF 回调时间戳取 performance.now（DOMHighResTimeStamp，
  // time origin 起），因此 SceneFrame.timestamp 必须同钟，BrowserStageHost.syncCardFlips
  // 推导的翻面 startedAt 才不会与 RAF 步进脱钩（否则首个 RAF tick 即被 prune，翻面瞬跳）。
  // 优先注入 frameNow；无 win.performance 的环境（node 测试 window:{}）回落注入 now，
  // 与测试虚拟时钟/raf.tick 传参同轴，保持确定性。
  const framePerformance = win.performance ?? null;
  const rawFrameNow = options.frameNow
    ?? (framePerformance !== null && typeof framePerformance.now === 'function'
      ? () => framePerformance.now()
      : now);
  // RAF 与规则共用 timeScale：0.5× 时首翻持续 1040ms，而非只慢倒计时。
  // 隐藏 Tab 冻结锚点，返回时不把后台真实时长一次性灌入动画。
  let frameClockReal = null;
  let frameClockVirtual = null;
  let frameClockSpeed = 1;
  function frameTimestamp(timestamp) {
    const raw = Number(timestamp);
    if (!Number.isFinite(raw)) return frameClockVirtual ?? 0;
    const speed = controller.timeScale;
    if (frameClockVirtual === null) frameClockVirtual = raw;
    else if (frameClockReal !== null) frameClockVirtual += Math.max(0, raw - frameClockReal) * frameClockSpeed;
    frameClockReal = raw;
    frameClockSpeed = speed;
    return frameClockVirtual;
  }
  function frameNow() { return frameTimestamp(rawFrameNow()); }
  function freezeFrameClock() { frameClockReal = null; }
  const storage = options.storage ?? browserStorage(win);
  const random = options.random ?? Math.random;

  // PetRig 真实部件资产（build.mjs 校验过的 manifest/三 atlas data URI/motion.js）：
  // 注入优先，其次生成页 window.CanvasLabPetRig；缺失时驱动器为 null，渲染器
  // 按生产契约回退 petImage 整图路径（不阻塞关卡）。
  const petRigAssets = options.petRigAssets ?? win.CanvasLabPetRig ?? null;
  const petRigDriver = petRigAssets !== null && typeof petRigAssets === 'object'
    && petRigAssets.manifest && petRigAssets.atlases && petRigAssets.motion
    ? createPetRigDriver({
      manifest: petRigAssets.manifest,
      atlases: petRigAssets.atlases,
      motion: petRigAssets.motion,
      phaseWindows: petRigPhaseWindows(runtime, petRigAssets.motion),
    })
    : null;

  // 音频走 BrowserAudio（真实 13 资产清单 + 语义 cue 解析）；也可整体注入实例。
  const audio = options.audio ?? new BrowserAudio({
    runtime,
    sources: audioSources,
    storage,
    createAudio: options.createAudio,
    now,
    maxConcurrentSfx: options.maxConcurrentSfx,
    sameCueDedupMs: options.sameCueDedupMs,
  });

  // 规则唯一所有者：GameController（真实编译 runtime）。
  const controller = new GameController({
    runtime,
    random,
    scheduler,
    now,
    storage,
    audio,
    initialLevel: options.initialLevel,
    initialPet: options.initialPet ?? options.initialPetId,
    mode: options.mode ?? (options.freeDemo === true || options.labOnly === true ? 'free' : 'real'),
    scene: options.scene ?? options.sceneId,
    ambientMotion: options.ambientMotion,
    timeScale: options.timeScale ?? options.playbackSpeed,
    autoStart: options.autoStart,
    reducedMotion: options.reducedMotion === true,
  });

  // Canvas 舞台唯一所有者：BrowserStageHost（节点尺寸/图片/RAF）。
  // 资源重映射只发生在适配层，不改真实 Renderer/SceneFrame：
  // - 帧内卡面/宠物图与蒲瞳分镜都换成内嵌 data URI（逻辑路径在浏览器 404）；
  // - 蒲瞳分镜在渲染器内部仍以逻辑路径为键查询缓存，因此包一层缓存键
  //   翻译 Renderer（只拦截 .get，逻辑键 → 已预载的 data URI 键）；
  // - 未知来源映射为 ''：渲染器按自身契约回退文字符号，预载不会 404。
  const realRenderer = new runtime.skillRenderer.SkillRenderer();
  const putongRigTakeover = typeof runtime.renderer?.renderSceneFrame === 'function'
    && typeof runtime.putongRenderer?.renderPutongSkill === 'function';
  const translatingRenderer = {
    render(frame, context, imageCache) {
      if (imageCache === null || imageCache === undefined || typeof imageCache.get !== 'function') {
        realRenderer.render(frame, context, imageCache);
        return;
      }
      const translated = {
        get(key) {
          const direct = imageCache.get(key);
          if (direct !== undefined) return direct;
          if (typeof key !== 'string') return undefined;
          const mapped = images[key];
          return mapped === undefined || mapped === key ? undefined : imageCache.get(mapped);
        },
      };
      // PetRig 部件演出接管蒲瞳中央本体：基础层（renderSceneFrame，含 rig 逐
      // 部件绘制与整图回退）照常；技能层以零 companion 区域调用生产
      // renderPutongSkill——棋盘候选扫描/标注原样保留，companion 分镜整图
      // （旧整图演出，会盖住部件本体）按其自身 side>0 守卫跳过。逗号尾/团翼仔
      // 技能层只画棋盘区，无需适配。
      if (putongRigTakeover && frame.petRig !== null && frame.pet.petId === 'pu-tong'
        && frame.skill.effect !== null && frame.skill.effect.kind === 'candidates') {
        runtime.renderer.renderSceneFrame(frame, context, translated);
        runtime.putongRenderer.renderPutongSkill({
          ...frame,
          layout: { ...frame.layout, companion: { ...frame.layout.companion, width: 0, height: 0 } },
        }, context, translated);
        return;
      }
      realRenderer.render(frame, context, translated);
    },
  };
  const skillImageSources = options.skillImageSources ?? ((frame) =>
    runtime.skillRenderer.skillRendererImageSources(frame).map(remapSource));
  const decoratePetRig = createPetRigDecorator(runtime);

  // 真假足迹覆盖层 painter（direction-lab VM · LAB ONLY）：主舞台渲染器在真实
  // 渲染后按 frame.directionLab 追加绘制（罗盘/真假脚印/标记/揭示/尾迹回应）。
  // 翻译层 translatingRenderer 保持纯净化（预览/背景宿主复用，overlay 由各自
  // 消费方负责：预览自带包装、主舞台用 stageRenderer）。
  const directionLabPainter = createDirectionLabOverlayPainter(runtime.sceneFrame.cardRectAt);
  const stageRenderer = {
    render(frame, context, imageCache) {
      translatingRenderer.render(frame, context, imageCache);
      if (frame.directionLab !== null && frame.directionLab !== undefined) {
        directionLabPainter.paint(frame, context);
      }
    },
  };

  // PetRig 逐帧富化：RAF 每步推进时间戳后按新 timestamp 重采样部件 VM（与
  // 翻面/技能特效同一宿主 RAF，同一帧时钟）；resolve 收尾未走满时声明 lab 侧
  // 连续帧需求（生产 sceneFrameNeedsContinuousFrames 之外）。
  // 真假足迹会话同帧富化：按帧时钟推进 session 并刷新 overlay payload。
  const petRigEnrich = petRigDriver === null ? undefined : (frame) => {
    const rig = petRigDriver.sample(frame.timestamp, frame.reducedMotion === true);
    return rig === null && frame.petRig === null ? frame : { ...frame, petRig: decoratePetRig(frame, rig) };
  };
  const stageEnrich = (frame) => {
    let next = frame;
    if (petRigEnrich !== undefined) {
      const enriched = petRigEnrich(next);
      if (enriched !== null && enriched !== undefined) next = enriched;
    }
    if (directionLabSession() !== null) {
      const payload = directionLabPayloadFor(next.timestamp, controller.getState());
      if (payload !== null) {
        next = { ...next, directionLab: payload };
        if (payload.phase !== directionLabBannerPhase) {
          // RAF 富化流中的相位跃迁（揭示等）无状态流 emit：直接刷新横幅文本。
          directionLabBannerPhase = payload.phase;
          renderDirectionLabBanner(controller.getState());
        }
      }
    }
    return next;
  };
  const stageContinuous = (frame) => {
    if (petRigDriver !== null
      && petRigDriver.isOngoing(frame.timestamp, frame.reducedMotion === true)) return true;
    const lab = directionLabSession();
    return lab !== null && lab.session.getState().phase === 'performing'
      && frame.reducedMotion !== true;
  };
  const host = new BrowserStageHost({
    canvas,
    sceneFrame: runtime.sceneFrame,
    renderer: stageRenderer,
    skillImageSources,
    createImage: options.createImage,
    requestFrame: (callback) => {
      const request = options.requestFrame ?? ((next) => win.requestAnimationFrame(next));
      return request((timestamp) => callback(frameTimestamp(timestamp)));
    },
    cancelFrame: options.cancelFrame ?? ((id) => win.cancelAnimationFrame(id)),
    now,
    onSample: (sample) => observeStageSample(sample),
    enrichFrame: stageEnrich,
    continuousExtra: stageContinuous,
    // 只回传用户意图：规则仍由 tapCard 全权裁决。
    onCardTap: (id) => dispatch('tap-card', { id }),
  });

  // 动态背景 Tab：三幅实时帧 + 三幅 reducedMotion 静态对照，各自独立 Host。
  // 未进入 Tab 前只创建轻量宿主，不加载图片、不启动 RAF。
  const sceneHosts = new Map();
  const createSceneHost = (canvasId) => new BrowserStageHost({
    canvas: doc.getElementById(canvasId), sceneFrame: runtime.sceneFrame, renderer: translatingRenderer,
    skillImageSources, createImage: options.createImage,
    requestFrame: (callback) => {
      const request = options.requestFrame ?? ((next) => win.requestAnimationFrame(next));
      return request((timestamp) => callback(frameTimestamp(timestamp)));
    },
    cancelFrame: options.cancelFrame ?? ((id) => win.cancelAnimationFrame(id)),
    now, onSample: (sample) => observeStageSample(sample),
  });
  for (const scene of CANVAS_LAB_SCENES) {
    sceneHosts.set(scene.id, {
      dynamic: createSceneHost(`scene-canvas-${scene.id}`),
      static: createSceneHost(`scene-static-${scene.id}`),
      dynamicStarted: false, staticStarted: false,
    });
  }

  // ---------- 内部状态 ----------
  const ui = new Map(); // id -> element|null 懒缓存（静态外壳元素）
  const disposables = [];
  const mountedModules = new Map(); // key -> teardown|null
  const moduleErrors = [];
  const layoutCache = new Map();
  let destroyed = false;
  let stageStarted = false;
  let lastFrameError = null;
  let currentView = null;
  let lastRenderedEpoch = -1;
  let speedIndex = 0;
  // 慢放翻牌演示的在途标记：重开当前局后等预览结束自动发出真实首翻。
  // null = 无在途演示；非 null = 已请求、等干净可翻局面。
  let slowFlipPending = null;
  const frameSamples = [];
  const eventLog = [];
  let resourceFailures = 0;
  let recording = null;
  let lastRecording = null;
  let replayStatus = '尚未录制';
  const replayRunnerFactory = options.replayRunnerFactory ?? null;
  let primaryTab = CANVAS_LAB_PRIMARY_TABS.includes(options.primaryTab) ? options.primaryTab : 'game';
  let detailDomain = CANVAS_LAB_DETAIL_DOMAINS.includes(options.detailDomain) ? options.detailDomain : 'pet-rig';
  let detailSpeedIndex = 0;
  let detailZoomIndex = 0;
  let detailTimeMs = 0;
  let detailPlaying = true;
  let detailReady = false;
  let detailError = null;
  let detailSerial = 0;
  const detailSessions = new Map();
  // 棋盘提示三宠联动大预览（choreography-preview.mjs）：懒创建、跨域/跨 Tab 持久。
  let hintPreview = null;
  // 真假足迹会话（direction-lab VM · LAB ONLY）：usePetSkill 产出真实 direction
  // effect 后建立；纯 lab 视图（帧内 effect 净化 + overlay 绘制），不改
  // GameState/pet-skills；二翻结果只按普通配对规则解释（无额外惩罚）。
  // null = 无会话；非 null = { session, epoch, petId, sanitizedEffect, ... }。
  let directionLab = null;
  let directionLabLastOutcomeText = null;
  // 横幅相位跟踪：会话相位在 RAF 富化流中推进（可能无状态流 emit），
  // casting→performing→revealed 相变时即时刷新横幅（aria-live 文本等价）。
  let directionLabBannerPhase = null;
  let backgroundSafeArea = true;
  let resonancePending = null;
  let resonanceStatus = '待演示 · 不预置效果';
  let resonancePhaseHistory = [];
  let lastA11yPhase = '';
  let activeOverlay = null;
  let overlayReturnFocus = null;

  const element = (id) => {
    if (!ui.has(id)) ui.set(id, doc.getElementById(id));
    return ui.get(id) ?? null;
  };
  const on = (target, type, listener) => {
    target.addEventListener(type, listener);
    disposables.push(() => target.removeEventListener(type, listener));
  };
  const bind = (id, type, handler) => {
    const target = element(id);
    if (target === null || typeof target.addEventListener !== 'function') return;
    on(target, type, (event) => {
      if (typeof event?.preventDefault === 'function') event.preventDefault();
      handler(event, target);
    });
  };
  const bindInput = (id, type, handler) => {
    bind(id, type, (event, target) => handler(target, event));
  };

  function logEvent(text) {
    eventLog.push({ at: now(), text: String(text) });
    while (eventLog.length > 60) eventLog.shift();
  }

  function observeStageSample(sample = {}) {
    if (sample.kind === 'frame' && Number.isFinite(sample.durationMs)) {
      frameSamples.push({ timestamp: sample.timestamp, durationMs: Math.max(0, sample.durationMs) });
      while (frameSamples.length > 240) frameSamples.shift();
    } else if (sample.kind === 'image' && sample.success === false) {
      resourceFailures += 1;
      logEvent(`资源失败：${sample.source ?? 'unknown'}`);
    }
    if (!destroyed) renderDiagnostics(controller.getState());
  }

  // ---------- 真假足迹会话（direction-lab VM · LAB ONLY） ----------
  function directionLabSession() {
    return directionLab;
  }

  /** usePetSkill 成功且产出真实 direction effect 后建立会话（同输入确定性）。 */
  function syncDirectionLabSession() {
    const state = controller.getState();
    const effect = state.game?.skillEffect ?? null;
    if (directionLab !== null || effect === null || effect.kind !== 'direction') return;
    const game = state.game;
    const anchor = game.cards.find((card) => card.id === effect.anchorId);
    if (anchor === undefined) return;
    // 真实同伴：faceDownPartner 语义（同图案、背面、未配对）——只读推导，不改局。
    const partner = game.cards.find((card) => card.id !== anchor.id
      && card.symbol === anchor.symbol && !card.isMatched && !card.isFlipped);
    if (partner === undefined) return;
    const windows = petRigPhaseWindows(runtime, petRigAssets?.motion ?? null);
    const durationMs = (Number.isFinite(windows.casting) ? windows.casting : 260)
      + (Number.isFinite(windows.active) ? windows.active : 680);
    const session = createDirectionLabSession({
      level: state.level,
      seed,
      selectedCard: anchor,
      direction: effect.direction,
      partnerCardId: partner.id,
      cards: game.cards,
      durationMs,
      reducedMotion: state.reducedMotion === true,
    });
    directionLab = {
      session,
      epoch: state.epoch,
      petId: state.petMeta?.activePetId ?? null,
      sanitizedEffect: sanitizeDirectionEffectForLab(effect),
      announcedFootprintCount: effect.footprintCount,
      castingMs: Number.isFinite(windows.casting) ? windows.casting : 260,
      activeMs: Number.isFinite(windows.active) ? windows.active : 680,
      lastFrameTs: null,
      outcome: null,
    };
    directionLabLastOutcomeText = null;
    directionLabBannerPhase = null;
    logEvent(`真假足迹会话建立：L${state.level} · ${session.getVM().paths.length} 条足迹 · 演出 ${Math.round(durationMs)}ms 后揭示`);
  }

  /** 帧时钟推进（RAF 同钟，timeScale 已由 frameTimestamp 折算）+ payload 构建。 */
  function directionLabPayloadFor(frameTimestamp, state) {
    const lab = directionLab;
    if (lab === null) return null;
    if (state.reducedMotion === true) lab.session.setReduced(true);
    else if (lab.session.getState().reducedMotion === true) lab.session.setReduced(false);
    if (lab.lastFrameTs === null) lab.lastFrameTs = frameTimestamp;
    else if (frameTimestamp > lab.lastFrameTs) {
      lab.session.advance(frameTimestamp - lab.lastFrameTs);
      lab.lastFrameTs = frameTimestamp;
    }
    const sessionState = lab.session.getState();
    const phase = state.skillPhase === 'casting' && !sessionState.revealed ? 'casting' : 'performing';
    const performProgress = sessionState.revealed ? 1
      : Math.max(0, Math.min(1, (sessionState.elapsedMs - lab.castingMs) / Math.max(1, lab.activeMs)));
    const chargeProgress = Math.max(0, Math.min(1, sessionState.elapsedMs / Math.max(1, lab.castingMs)));
    return buildDirectionLabOverlayPayload({
      session: lab.session,
      phase,
      progress: performProgress,
      chargeProgress,
      announcedFootprintCount: lab.announcedFootprintCount,
    });
  }

  /** 追踪/排除三态循环：无→追踪→排除→无（互斥由 session 保证）。 */
  function cycleDirectionLabPath(stableId) {
    const lab = directionLab;
    if (lab === null) return { ok: false, reason: 'no-session' };
    const pathState = lab.session.getState().paths.find((entry) => entry.stableId === stableId);
    if (pathState === undefined) return { ok: false, reason: 'unknown-stable-id' };
    if (pathState.tracked) {
      lab.session.exclude(stableId);
      return { ok: true, stableId, flag: 'excluded' };
    }
    if (pathState.excluded) {
      lab.session.unexclude(stableId);
      return { ok: true, stableId, flag: 'cleared' };
    }
    lab.session.track(stableId);
    return { ok: true, stableId, flag: 'tracked' };
  }

  /** 会话清理（切宠/重开/换关/后台/销毁）；keepOutcome 保留结果文案供横幅回看。 */
  function clearDirectionLab(reason, keepOutcome = false) {
    if (directionLab === null) return false;
    directionLab = null;
    directionLabBannerPhase = null;
    if (!keepOutcome) directionLabLastOutcomeText = null;
    logEvent(`真假足迹会话清理：${reason}`);
    return true;
  }

  /** 二翻结果解释（普通配对规则，resourceImpact 恒 0/0）+ 会话自然退场。 */
  function recordDirectionLabOutcome(cardId) {
    const lab = directionLab;
    if (lab === null || lab.outcome !== null) return;
    const explanation = lab.session.explainSecondCardSelection(cardId);
    if (explanation.ok !== true) return;
    lab.outcome = {
      cardId: explanation.cardId,
      outcome: explanation.outcome,
      resourceImpact: explanation.resourceImpact,
      message: explanation.message,
    };
    logEvent(`真假足迹二翻：${explanation.outcome} · 额外能量/步数 0/0`);
  }

  function resolveDirectionLabOutcome(state) {
    const lab = directionLab;
    if (lab === null || lab.outcome !== null || state.game === null) return;
    const selected = state.game.selectedIds;
    if (selected.length === 2) {
      const explanation = lab.session.explainSecondCardSelection(selected[1]);
      if (explanation.ok === true) {
        lab.outcome = {
          cardId: explanation.cardId,
          outcome: explanation.outcome,
          resourceImpact: explanation.resourceImpact,
          message: explanation.message,
        };
        logEvent(`真假足迹二翻：${explanation.outcome} · 额外能量/步数 0/0`);
      }
    }
  }

  function settleDirectionLabOutcome(state) {
    const lab = directionLab;
    if (lab === null || lab.outcome === null || state.game === null) return;
    // 失配 resolver 盖回（真实 700ms）或配对结算后 selectedIds 离开双选窗口：
    // 揭示图随真实翻牌结果自然退场，结果文案保留在横幅（下次技能/重开清除）。
    if (state.game.selectedIds.length < 2) {
      const impact = lab.outcome.resourceImpact;
      directionLabLastOutcomeText = `真假足迹 · 第二张 ${lab.outcome.cardId}：`
        + (lab.outcome.outcome === 'match' ? '普通配对成功' : '普通失配 · 真实规则翻回')
        + ` · 额外能量/步数 ${impact.energyDelta}/${impact.moveDelta}（无额外惩罚）`;
      clearDirectionLab('二翻结算完成', true);
    }
  }

  function directionLabSnapshot() {
    const lab = directionLab;
    if (lab === null) return null;
    const sessionState = lab.session.getState();
    return Object.freeze({
      active: true,
      phase: sessionState.phase,
      elapsedMs: sessionState.elapsedMs,
      durationMs: sessionState.durationMs,
      revealed: sessionState.revealed,
      truePathStableId: sessionState.truePathStableId,
      paths: Object.freeze(sessionState.paths.map((entry) => Object.freeze({ ...entry }))),
      pathCount: Object.freeze({ ...sessionState.pathCount }),
      resourceImpact: Object.freeze({ ...sessionState.resourceImpact }),
      outcome: lab.outcome === null ? null : Object.freeze({ ...lab.outcome }),
    });
  }

  function renderDirectionLabBanner(state) {
    const banner = element('direction-lab-banner');
    if (banner === null) return;
    let text = null;
    let mode = '';
    const lab = directionLab;
    if (lab !== null) {
      const sessionState = lab.session.getState();
      const tracked = sessionState.paths.filter((entry) => entry.tracked).map((entry) => entry.stableId);
      const excluded = sessionState.paths.filter((entry) => entry.excluded).map((entry) => entry.stableId);
      const marks = `追踪 ${tracked.length ? tracked.join('/') : '无'} · 排除 ${excluded.length ? excluded.join('/') : '无'}`;
      if (lab.outcome !== null) {
        const impact = lab.outcome.resourceImpact;
        text = `真假足迹 · 第二张 ${lab.outcome.cardId}：`
          + (lab.outcome.outcome === 'match' ? '普通配对成功' : '普通失配 · 真实规则翻回')
          + ` · 额外能量/步数 ${impact.energyDelta}/${impact.moveDelta}`;
        mode = 'is-outcome';
      } else if (sessionState.revealed) {
        text = `真假足迹 · 演完揭示：真路径 ${sessionState.truePathStableId}（其余压暗） · ${marks} · 请正常翻第二张卡`;
        mode = 'is-revealed';
      } else if (state.skillPhase === 'casting') {
        text = `真假足迹 · 罗盘蓄力 ${Math.round(sessionState.elapsedMs)}/${Math.round(sessionState.durationMs)}ms · 计时不暂停 · 揭示前真假外观一致`;
        mode = 'is-performing';
      } else {
        text = `真假足迹 · 路径逐格展开 ${Math.round(Math.max(0, Math.min(1,
          (sessionState.elapsedMs - lab.castingMs) / Math.max(1, lab.activeMs))) * 100)}% · ${marks} · 点足迹格可追踪/排除 · 计时不暂停`;
        mode = 'is-performing';
      }
    } else if (directionLabLastOutcomeText !== null) {
      text = directionLabLastOutcomeText;
      mode = 'is-outcome';
    }
    if (text === null) {
      banner.hidden = true;
      banner.textContent = '';
      return;
    }
    banner.hidden = false;
    banner.textContent = text;
    if (typeof banner.className === 'string') {
      banner.className = `direction-lab-banner ${mode}`;
    }
  }

  // ---------- 布局与 SceneFrame（真实函数链） ----------
  function sceneViewport() {
    // PC 工作台的外框可以是 1440×900，但真实 SceneFrame 仍保持 390×844
    // 逻辑比例；视口预设只改变工作台，不把棋盘拉成横向变形。
    if (viewport.width >= 1100) return { width: 390, height: 844, safeAreaTop: 47 };
    return viewport;
  }

  function layoutForLevel(level) {
    const logical = sceneViewport();
    const key = `${level}:${logical.width}x${logical.height}:${logical.safeAreaTop}`;
    if (!layoutCache.has(key)) {
      const config = runtime.challenge.requireLevelConfig(level);
      layoutCache.set(key, runtime.mobileLayout.computeGameLayout({
        viewportWidth: logical.width,
        viewportHeight: logical.height,
        safeAreaTop: logical.safeAreaTop,
        rows: config.rows,
        columns: config.columns,
        fillAvailableHeight: true,
      }));
    }
    return layoutCache.get(key);
  }

  function scenePreviewLayout(level) {
    const key = `scene-preview:${level}`;
    if (!layoutCache.has(key)) {
      const config = runtime.challenge.requireLevelConfig(level);
      layoutCache.set(key, runtime.mobileLayout.computeGameLayout({
        viewportWidth: 390, viewportHeight: 620, safeAreaTop: 24,
        rows: config.rows, columns: config.columns, fillAvailableHeight: true,
      }));
    }
    return layoutCache.get(key);
  }

  /** 逻辑路径 → 内嵌 data URI；未知来源回 ''（渲染器按契约回退文字符号）。 */
  function remapSource(source) {
    if (typeof source !== 'string' || source === '') return '';
    if (typeof images[source] === 'string') return images[source];
    if (source.startsWith('data:')) return source;
    return '';
  }

  /** DOM <img> 的宽容版：无映射时保留原路径（不拖垮页面其余部分）。 */
  function domSource(source) {
    return typeof source === 'string' && typeof images[source] === 'string' ? images[source] : source;
  }

  function frameForState(overrides = {}) {
    const state = controller.getState();
    const layout = overrides.layout ?? layoutForLevel(state.level);
    const view = controller.getViewModel(layout);
    const board = {
      ...view.board,
      cards: view.board.cards.map((card) => ({ ...card, image: remapSource(card.image) })),
    };
    const pet = { ...view.companion, petImage: remapSource(view.companion.petImage) };
    const reducedMotion = overrides.reducedMotion ?? state.reducedMotion;
    // 帧时间戳与 RAF 同钟（frameNow，见上）：常量 0 会让翻面 startedAt 与 RAF
    // 大时间戳脱钩，翻面条目在首个 RAF tick 即被 prune（瞬跳）。PetRig 部件
    // 采样与翻面/棋盘特效共用同一时间戳（同钟）。
    const timestamp = frameNow();
    // 真假足迹会话激活时帧内 effect 净化：真实 GameState.skillEffect 不动，
    // 生产渲染链（单一路径脚印/目标倾斜）据此提前返回，真假路径由 overlay 统一
    // 绘制；petRig 观察与 sceneFrame 消费同一净化对象（联动断言仍相等）。
    const realEffect = state.game === null ? null : state.game.skillEffect ?? null;
    const labOverlay = directionLab !== null && overrides.ambientOnly !== true;
    const frameEffect = labOverlay && realEffect !== null && realEffect.kind === 'direction'
      ? directionLab.sanitizedEffect : realEffect;
    let petRig = null;
    if (petRigDriver !== null && overrides.ambientOnly !== true) {
      petRigDriver.observe(
        state.petMeta?.activePetId ?? null, state.skillPhase, state.epoch, timestamp, reducedMotion,
        frameEffect,
      );
      petRig = petRigDriver.sample(timestamp, reducedMotion);
    }
    const frame = runtime.sceneFrame.buildSceneFrame({
      board,
      pet,
      layout,
      phase: overrides.ambientOnly === true ? 'idle' : state.skillPhase,
      effect: overrides.ambientOnly === true ? null : frameEffect,
      dpr,
      reducedMotion,
      petRig,
      timestamp,
      scene: overrides.scene ?? state.scene,
      ambientMotion: overrides.ambientMotion ?? state.ambientMotion,
    });
    let composed = { ...frame, petRig: decoratePetRig(frame, petRig) };
    if (labOverlay) {
      const payload = directionLabPayloadFor(timestamp, state);
      if (payload !== null) composed = { ...composed, directionLab: payload };
    }
    return { frame: composed, view, state, layout };
  }

  function pushFrame(frame) {
    const run = stageStarted
      ? host.setFrame(frame)
      : (() => { stageStarted = true; return host.start(frame); })();
    if (run && typeof run.catch === 'function') {
      run.catch((error) => {
        lastFrameError = error instanceof Error ? error.message : String(error);
      });
    }
  }

  function pushSceneHost(entry, key, frame) {
    const host = entry[key];
    const startedKey = `${key}Started`;
    const run = entry[startedKey] ? host.setFrame(frame) : (() => {
      entry[startedKey] = true;
      return host.start(frame);
    })();
    if (run && typeof run.catch === 'function') run.catch((error) => {
      lastFrameError = error instanceof Error ? error.message : String(error);
    });
  }

  function stopScenePreviews() {
    for (const entry of sceneHosts.values()) {
      entry.dynamic.stop();
      entry.static.stop();
    }
  }

  function renderScenePreviews() {
    const state = controller.getState();
    const active = primaryTab === 'background' && doc.visibilityState !== 'hidden' && !destroyed;
    if (!active) { stopScenePreviews(); return; }
    for (const scene of CANVAS_LAB_SCENES) {
      const entry = sceneHosts.get(scene.id);
      if (entry.dynamicStarted && !entry.dynamic.getState().running) entry.dynamic.resume();
      if (entry.staticStarted && !entry.static.getState().running) entry.static.resume();
      pushSceneHost(entry, 'dynamic', frameForState({
        layout: scenePreviewLayout(state.level), scene: scene.id, ambientOnly: true,
        ambientMotion: state.ambientMotion, reducedMotion: state.reducedMotion,
      }).frame);
      pushSceneHost(entry, 'static', frameForState({
        layout: scenePreviewLayout(state.level), scene: scene.id, ambientOnly: true,
        ambientMotion: false, reducedMotion: true,
      }).frame);
      setText(`scene-frame-${scene.id}`, `${scene.id} · ambient=${state.ambientMotion && !state.reducedMotion}`);
    }
  }

  // ---------- 状态 → shared VM → DOM / Canvas ----------
  function render() {
    if (destroyed) return;
    const state = controller.getState();
    // 真假足迹：二翻结果解释 + 结算退场（状态流唯一入口，emit 链安全）。
    resolveDirectionLabOutcome(state);
    settleDirectionLabOutcome(state);
    if (state.epoch !== lastRenderedEpoch) {
      // epoch 是换宠/换场景/重开/模式切换的统一清 RAF 闸门。
      host.cancelScheduledFrame();
      lastRenderedEpoch = state.epoch;
      clearDirectionLab('epoch 变化（换宠/重开/换模式/换场景）');
    }
    const { frame, view } = frameForState();
    currentView = view;
    const gameActive = primaryTab === 'game' && !state.hidden && doc.visibilityState !== 'hidden';
    if (!gameActive) {
      host.stop(); // 隐藏一级 Tab：不推新帧、停连续渲染与音频（controller 同步冻结）。
    } else {
      if (stageStarted && !host.getState().running) host.resume();
      pushFrame(frame);
      if (canvas.style) {
        // 只同步宽高比，不写内联 px 宽高：CSS（aspect-ratio + max-width/
        // max-height）负责响应式等比缩放；内联 390×844 px 会顶掉 CSS 约束，
        // 窄屏只缩宽不缩高导致画布变形（真机驳回修复项）。
        canvas.style.aspectRatio = `${frame.width} / ${frame.height}`;
      }
    }
    renderHud(view, state);
    renderDirectionLabBanner(state);
    renderCompanion(view);
    renderActions(view);
    renderResult(view, state);
    renderLevelSelect(view);
    renderPetCollection(view, state);
    renderAudioSettings(view, state);
    renderWorkbench(view, state);
    renderPrimaryTabs();
    renderDetails();
    renderScenePreviews();
    renderDiagnostics(state);
    syncOverlayFocus();
  }

  function setText(id, text) {
    const el = element(id);
    if (el) el.textContent = String(text);
  }
  function setHidden(id, hidden) {
    const el = element(id);
    if (el) el.hidden = hidden === true;
  }

  function renderHud(view, state) {
    setText('hud-level-label', `${view.hud.levelLabel} · 第 ${view.hud.level} 关`);
    setText('hud-island', view.hud.islandName);
    setText('hud-time', view.hud.timeText);
    setText('hud-moves', view.hud.movesText);
    setText('hud-score', view.hud.scoreText);
    setText('hud-streak', view.hud.streakText);
    setText('hud-progress', view.board.progress.progressText);
    const previewing = state.game?.status === 'preview';
    setHidden('preview-banner', !previewing);
    setText('preview-seconds', String(state.previewRemainingSeconds));
    const reduced = element('button-reduced-motion');
    if (reduced) {
      reduced.setAttribute('aria-pressed', state.reducedMotion ? 'true' : 'false');
      reduced.classList.toggle('is-on', state.reducedMotion);
      reduced.textContent = state.reducedMotion ? '减少动态 · 开' : '减少动态';
    }
    // 动画状态横幅：reducedMotion 可观察（不静默）。关闭时明确告知原因，
    // 开启时给出真实翻面时长（与 cards/motion.js、SceneFrame 共享常量同源）。
    const motion = element('motion-status');
    if (motion) {
      const durationMs = runtime.sceneFrame.SCENE_CARD_FLIP_DURATION_MS ?? 520;
      motion.textContent = state.reducedMotion
        ? '动画已关闭（减少动态）'
        : `动画已开启 · ${durationMs}ms`;
      motion.classList.toggle('is-off', state.reducedMotion);
    }
    if (doc.body?.classList?.toggle) doc.body.classList.toggle('is-reduced', state.reducedMotion);
  }

  function renderCompanion(view) {
    const image = element('companion-image');
    if (image) {
      if (view.companion.hasPet) {
        image.src = domSource(view.companion.petImage);
        image.alt = view.companion.petName;
        image.hidden = false;
      } else {
        image.src = '';
        image.alt = '';
        image.hidden = true;
      }
    }
    setText('companion-name', view.companion.hasPet ? view.companion.petName : '暂无伙伴');
    setText('companion-guide', view.companion.guide);
    const root = element('companion');
    if (root?.classList?.toggle) root.classList.toggle('has-pet', view.companion.hasPet);
  }

  function renderActions(view) {
    const skill = element('button-skill');
    if (skill) {
      skill.textContent = view.actions.hasPet ? view.actions.hintLabel : '暂无伙伴';
      skill.disabled = view.actions.hintDisabled;
      if (typeof view.actions.hintAriaLabel === 'string') {
        skill.setAttribute('aria-label', view.actions.hintAriaLabel);
      }
    }
    setText('skill-caption', view.actions.hintCaption);
  }

  function renderResult(view, state) {
    const result = view.result;
    setHidden('result-overlay', !result.visible);
    if (!result.visible) return;
    setText('result-title', result.title);
    setText('result-subtitle', result.subtitle);
    setText('result-stars', result.won
      ? `${'★'.repeat(result.stars)}${'☆'.repeat(Math.max(0, 3 - result.stars))}`
      : '···');
    setText('result-final-score', result.finalScoreText);
    const stats = element('result-stats');
    if (stats) {
      stats.replaceChildren(...result.stats.map((entry) => {
        const row = doc.createElement('div');
        const dt = doc.createElement('dt');
        dt.textContent = entry.label;
        const dd = doc.createElement('dd');
        dd.textContent = entry.value;
        row.appendChild(dt);
        row.appendChild(dd);
        return row;
      }));
    }
    const next = element('button-result-next');
    if (next) next.disabled = !result.hasNext;
    const camp = element('button-result-camp');
    if (camp) camp.disabled = !(result.won && state.settled);
  }

  function renderLevelSelect(view) {
    const levelSelect = view.levelSelect;
    setHidden('level-select-overlay', !levelSelect.visible);
    if (!levelSelect.visible) return;
    setText('level-select-progress',
      `${levelSelect.progressText} · 总星光 ${levelSelect.totalStarlightText}`);
    const list = element('level-select-list');
    if (!list) return;
    list.replaceChildren(...levelSelect.levels.map((item) => {
      const li = doc.createElement('li');
      li.className = ['level-item', item.locked ? 'is-locked' : '', item.active ? 'is-active' : '']
        .filter(Boolean).join(' ');
      li.dataset.level = String(item.level);
      const title = doc.createElement('strong');
      title.textContent = `${item.label} · ${item.islandName}`;
      const meta = doc.createElement('span');
      meta.textContent = `${item.pairCount} 对 · ${item.timeLimitText}`;
      const best = doc.createElement('small');
      best.textContent = item.locked
        ? '未解锁'
        : `最佳 ${item.bestScoreText} 星光 · ${item.bestRecordText}`;
      const button = doc.createElement('button');
      button.type = 'button';
      button.textContent = item.locked ? '未解锁' : item.active ? '本关进行中' : '进入';
      button.disabled = item.locked;
      button.dataset.level = String(item.level);
      button.addEventListener('click', () => dispatch('choose-level', { level: item.level }));
      li.appendChild(title);
      li.appendChild(meta);
      li.appendChild(best);
      li.appendChild(button);
      return li;
    }));
  }

  function renderPetCollection(view, state) {
    const visible = state.showPetCollection === true;
    setHidden('pet-collection-overlay', !visible);
    if (!visible) return;
    const camp = view.petCamp;
    const isCamp = camp !== null && camp !== undefined;
    setText('pet-collection-eyebrow', isCamp ? camp.eyebrow : 'MEMORY PETS');
    setText('pet-collection-title', isCamp ? camp.title : '宠物图鉴');
    const reward = element('pet-camp-reward');
    if (reward) {
      reward.hidden = !isCamp;
      reward.textContent = isCamp ? camp.reward.summaryText : '';
    }
    const hint = element('pet-readonly-hint');
    if (hint) hint.hidden = state.petCollectionMode !== 'readonly';
    setText('pet-fragments', view.petCollection.fragmentsText);
    const list = element('pet-collection-list');
    if (!list) return;
    list.replaceChildren(...view.petCollection.pets.map((pet) => {
      const li = doc.createElement('li');
      li.className = `pet-item is-${pet.status}`;
      li.dataset.petId = pet.petId;
      const image = doc.createElement('img');
      image.src = domSource(pet.image);
      image.alt = pet.name;
      const info = doc.createElement('div');
      info.className = 'pet-info';
      const name = doc.createElement('strong');
      name.textContent = pet.name;
      const statusText = doc.createElement('span');
      statusText.textContent = pet.statusText;
      const cost = doc.createElement('small');
      cost.textContent = pet.fragmentCostText;
      info.appendChild(name);
      info.appendChild(statusText);
      info.appendChild(cost);
      li.appendChild(image);
      li.appendChild(info);
      if (isCamp) {
        if (pet.status === 'redeemable') {
          const redeem = doc.createElement('button');
          redeem.type = 'button';
          redeem.textContent = '兑换';
          redeem.dataset.petId = pet.petId;
          redeem.addEventListener('click', () => dispatch('redeem-pet', { petId: pet.petId }));
          li.appendChild(redeem);
        } else if (pet.status === 'owned' || pet.status === 'carried') {
          const equip = doc.createElement('button');
          equip.type = 'button';
          equip.textContent = pet.status === 'carried' ? '已携带' : '携带出战';
          equip.dataset.petId = pet.petId;
          equip.disabled = pet.status === 'carried';
          equip.addEventListener('click', () => dispatch('equip-pet', { petId: pet.petId }));
          li.appendChild(equip);
        }
      }
      return li;
    }));
    const campNext = element('button-pet-camp-next');
    if (campNext) campNext.hidden = !(isCamp && camp.hasNext);
  }

  function renderAudioSettings(view, state) {
    setHidden('audio-settings-overlay', state.showAudioSettings !== true);
    if (state.showAudioSettings !== true) return;
    const audioView = view.hud.audio;
    const musicEnabled = element('audio-music-enabled');
    if (musicEnabled) musicEnabled.checked = audioView.musicEnabled === true;
    const musicVolume = element('audio-music-volume');
    if (musicVolume) musicVolume.value = String(audioView.musicVolume);
    setText('audio-music-volume-text', audioView.musicVolumeText);
    const sfxEnabled = element('audio-sfx-enabled');
    if (sfxEnabled) sfxEnabled.checked = audioView.sfxEnabled === true;
    const sfxVolume = element('audio-sfx-volume');
    if (sfxVolume) sfxVolume.value = String(audioView.sfxVolume);
    setText('audio-sfx-volume-text', audioView.sfxVolumeText);
  }

  function detailApi() {
    // hints 域：三宠联动预览控制器与原 iframe 生命周期 API 同形。
    if (detailDomain === 'hints' && hintPreview !== null) return hintPreview;
    const frame = element('detail-frame');
    return frame?.contentWindow?.__CANVAS_LAB_PREVIEW__ ?? null;
  }

  /** 懒创建三宠联动预览：真实 runtime/renderer/PetRig，显式 LAB fixture。 */
  function ensureHintPreview() {
    if (hintPreview !== null || destroyed) return hintPreview;
    const mountTarget = element('hint-choreography');
    if (mountTarget === null) return null;
    try {
      hintPreview = createChoreographyPreview({
        document: doc,
        window: win,
        runtime,
        mount: mountTarget,
        images,
        seed,
        petRigAssets,
        createPetRigDriver,
        phaseWindows: petRigAssets !== null && typeof petRigAssets === 'object' && petRigAssets.motion
          ? petRigPhaseWindows(runtime, petRigAssets.motion)
          : petRigPhaseWindows(runtime, null),
        decoratePetRig,
        renderer: translatingRenderer,
        skillImageSources,
        createImage: options.createImage,
        requestFrame: options.requestFrame,
        cancelFrame: options.cancelFrame,
        now,
        onState: () => {
          if (!destroyed) renderDetails();
        },
      });
    } catch (error) {
      hintPreview = null;
      detailError = error instanceof Error ? error.message : String(error);
      return null;
    }
    return hintPreview;
  }

  function saveDetailSession() {
    if (detailDomain === 'hints' && hintPreview !== null) {
      // 预览本体跨域/跨 Tab 持久（不卸载），快照只用于外壳口径对表。
      const snapshot = hintPreview.getState();
      detailTimeMs = snapshot.reducedMotion && Number.isFinite(snapshot.resumeTimeMs)
        ? snapshot.resumeTimeMs : snapshot.timeMs;
      detailPlaying = snapshot.reducedMotion && typeof snapshot.resumePlaying === 'boolean'
        ? snapshot.resumePlaying : snapshot.playing;
    } else {
      const api = detailApi();
      if (detailReady && api) {
        const snapshot = api.getState();
        detailTimeMs = snapshot.reducedMotion && Number.isFinite(snapshot.resumeTimeMs)
          ? snapshot.resumeTimeMs : snapshot.timeMs;
        detailPlaying = snapshot.reducedMotion && typeof snapshot.resumePlaying === 'boolean'
          ? snapshot.resumePlaying : snapshot.playing;
      }
    }
    detailSessions.set(detailDomain, {
      timeMs: detailTimeMs, playing: detailPlaying, speedIndex: detailSpeedIndex, zoomIndex: detailZoomIndex,
    });
  }

  function restoreDetailSession() {
    const saved = detailSessions.get(detailDomain);
    if (!saved) return;
    detailTimeMs = saved.timeMs;
    detailPlaying = saved.playing;
    detailSpeedIndex = saved.speedIndex;
    detailZoomIndex = saved.zoomIndex;
  }

  function teardownDetailPreview() {
    saveDetailSession();
    detailSerial += 1;
    detailReady = false;
    if (detailDomain === 'hints') {
      // 联动预览不卸载：suspend 即取消 LabClock RAF 并停宿主，返回时对表恢复。
      try { hintPreview?.suspend?.(); } catch { /* suspend 异常不扩散。 */ }
      return;
    }
    const api = detailApi();
    try { api?.suspend?.(); } catch { /* 旧 iframe 随即卸载，异常不扩散。 */ }
    const frame = element('detail-frame');
    if (frame) frame.srcdoc = '';
  }

  function mountDetailPreview() {
    restoreDetailSession();
    detailSerial += 1;
    detailReady = false;
    detailError = null;
    const frame = element('detail-frame');
    const hintPanel = element('hint-choreography');
    if (detailDomain === 'hints') {
      const preview = ensureHintPreview();
      if (preview === null) {
        if (frame) frame.hidden = true;
        if (hintPanel) hintPanel.hidden = true;
        if (detailError === null) detailError = '三宠联动预览创建失败（缺少 #hint-choreography 画布）';
        renderDetails();
        return false;
      }
      if (frame) frame.hidden = true;
      if (hintPanel) hintPanel.hidden = false;
      // 先解除挂起（host 复跑 + 清 suspended），再对表恢复时间轴/播放/倍速。
      preview.resume();
      preview.restoreSession({
        timeMs: detailTimeMs,
        playing: detailPlaying,
        speed: CANVAS_LAB_DETAIL_SPEEDS[detailSpeedIndex],
      });
      detailReady = true;
      renderDetails();
      return true;
    }
    if (hintPanel) hintPanel.hidden = true;
    const bundles = win.CanvasAssetPreviewBundles ?? null;
    if (!frame || typeof bundles?.[detailDomain] !== 'string') {
      if (frame) frame.hidden = true;
      detailError = '真实生成器 bundle 未交付；请打开重建后的 file:// index.html';
      renderDetails();
      return false;
    }
    frame.hidden = false;
    frame.dataset.domain = detailDomain;
    frame.dataset.serial = String(detailSerial);
    frame.title = `${detailDomain} 原始生成器大预览`;
    frame.srcdoc = bundles[detailDomain];
    return true;
  }

  function onDetailFrameLoad() {
    const frame = element('detail-frame');
    if (!frame || primaryTab !== 'details' || Number(frame.dataset.serial) !== detailSerial) return;
    const api = detailApi();
    if (!api) {
      detailError = '原始 preview 生命周期 API 未就绪';
      renderDetails();
      return;
    }
    try {
      api.setSpeed(CANVAS_LAB_DETAIL_SPEEDS[detailSpeedIndex]);
      api.setTime(detailTimeMs);
      if (detailPlaying) api.play();
      // 先恢复进入 reduced 前的时间/播放状态，再开启静态对照，退出时才能回到原处。
      api.setReduced(controller.getState().reducedMotion);
      if (!detailPlaying) api.pause();
      detailReady = true;
      detailError = null;
    } catch (error) {
      detailError = error instanceof Error ? error.message : String(error);
    }
    renderDetails();
  }

  function renderPrimaryTabs() {
    const state = controller.getState();
    for (const tab of CANVAS_LAB_PRIMARY_TABS) {
      const button = element(`tab-${tab}`);
      const selected = tab === primaryTab;
      if (button) {
        button.setAttribute('aria-selected', String(selected));
        button.tabIndex = selected ? 0 : -1;
      }
      setHidden(`panel-${tab}`, !selected);
    }
    for (const domain of CANVAS_LAB_DETAIL_DOMAINS) {
      const button = element(`detail-tab-${domain}`);
      const selected = domain === detailDomain;
      if (button) {
        button.setAttribute('aria-selected', String(selected));
        button.tabIndex = selected ? 0 : -1;
      }
    }
    const detailPanel = element('detail-preview-panel');
    if (detailPanel) detailPanel.setAttribute('aria-labelledby', `detail-tab-${detailDomain}`);
    if (doc.body?.dataset) doc.body.dataset.primaryTab = primaryTab;
    const ambient = element('button-ambient-motion');
    if (ambient) {
      ambient.setAttribute('aria-pressed', String(state.ambientMotion));
      ambient.textContent = state.ambientMotion ? '环境动效 · 开' : '环境动效 · 关';
    }
    setText('background-motion-status', state.reducedMotion
      ? 'reducedMotion=true · 环境动效硬短路，三场景静态'
      : `ambientMotion=${state.ambientMotion} · ${state.ambientMotion ? '三场景连续 RAF' : '三场景静态'}`);
    if (typeof doc.querySelectorAll === 'function') {
      for (const overlay of doc.querySelectorAll('.scene-safe-overlay')) overlay.hidden = !backgroundSafeArea;
    }
  }

  function renderDetails() {
    const panel = element('panel-details');
    if (panel?.classList) {
      panel.classList.toggle('is-loading', primaryTab === 'details' && !detailReady && !detailError);
      panel.classList.toggle('has-error', detailError !== null);
    }
    const preview = element('detail-preview');
    if (preview?.dataset) {
      preview.dataset.domain = detailDomain;
      preview.dataset.zoom = String(CANVAS_LAB_DETAIL_ZOOMS[detailZoomIndex]);
    }
    setText('detail-zoom', `资产缩放 ×${CANVAS_LAB_DETAIL_ZOOMS[detailZoomIndex]}`);
    setText('detail-speed', `速度 ×${CANVAS_LAB_DETAIL_SPEEDS[detailSpeedIndex]}`);
    const status = element('detail-status');
    if (status?.classList) status.classList.toggle('ready', detailReady);
    const hintsLabel = detailDomain === 'hints' ? '三宠联动预览' : '真实 preview';
    setText('detail-status', detailError ?? (detailReady
      ? `${detailDomain} · ${hintsLabel} READY`
      : `正在加载 ${detailDomain} ${hintsLabel}…`));
    const api = detailApi();
    if (detailReady && api) {
      let snapshot = api.getState();
      const reduced = controller.getState().reducedMotion;
      if (snapshot.reducedMotion !== reduced) {
        // hints 域由联动预览的 setReduced 内部保存/恢复时间轴；其余域走原 iframe 适配。
        api.setReduced(reduced);
        if (reduced) detailPlaying = false;
        snapshot = api.getState();
      }
      detailTimeMs = snapshot.timeMs;
      detailPlaying = snapshot.playing;
      setText('detail-phase', snapshot.phaseDescription ?? snapshot.phase);
      setText('detail-motion', `reducedMotion=${snapshot.reducedMotion} · ${snapshot.playing ? 'playing' : 'paused'} · pendingRAF=${snapshot.pendingRaf}`);
      const slider = element('detail-time');
      if (slider) {
        slider.max = String(snapshot.durationMs);
        slider.value = String(Math.round(snapshot.timeMs));
      }
      setText('detail-time-output', `${Math.round(snapshot.timeMs)} / ${snapshot.durationMs}ms`);
    }
    const play = element('detail-play');
    if (play) {
      play.textContent = detailPlaying ? '暂停' : '播放';
      play.setAttribute('aria-pressed', String(detailPlaying));
      play.disabled = !detailReady || controller.getState().reducedMotion;
    }
    const step = element('detail-step');
    if (step) step.disabled = !detailReady;
  }

  function syncOverlayFocus() {
    const state = controller.getState();
    const next = state.showAudioSettings ? 'audio-settings-overlay'
      : state.showPetCollection ? 'pet-collection-overlay'
        : state.showLevelSelect ? 'level-select-overlay'
          : state.showResult ? 'result-overlay' : null;
    if (next === activeOverlay) return;
    if (activeOverlay === null && next !== null) overlayReturnFocus = doc.activeElement ?? null;
    activeOverlay = next;
    if (next === null) {
      const target = overlayReturnFocus;
      overlayReturnFocus = null;
      if (target && typeof target.focus === 'function') target.focus();
      return;
    }
    const overlay = element(next);
    const focusTarget = overlay?.querySelector?.('.panel') ?? overlay?.querySelector?.('button,input,select');
    if (focusTarget && typeof focusTarget.focus === 'function') focusTarget.focus();
  }

  function onOverlayKeydown(event) {
    if (!activeOverlay || destroyed) return;
    if (event.key === 'Escape') {
      event.preventDefault?.();
      const action = {
        'result-overlay': 'close-result',
        'level-select-overlay': 'close-level-select',
        'pet-collection-overlay': 'close-pet-collection',
        'audio-settings-overlay': 'close-audio-settings',
      }[activeOverlay];
      if (action) dispatch(action);
      return;
    }
    if (event.key !== 'Tab') return;
    const overlay = element(activeOverlay);
    const focusable = [...(overlay?.querySelectorAll?.('button:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex="0"]') ?? [])]
      .filter((node) => !node.hidden);
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!focusable.includes(doc.activeElement)) {
      event.preventDefault?.();
      (event.shiftKey ? last : first).focus?.();
    } else if (event.shiftKey && doc.activeElement === first) { event.preventDefault?.(); last.focus?.(); }
    else if (!event.shiftKey && doc.activeElement === last) { event.preventDefault?.(); first.focus?.(); }
  }

  function renderWorkbench(view, state) {
    if (!view || !state) return;
    const free = state.mode === 'free';
    setText('skill-phase-status', `技能相位：${state.skillPhase} · 能量 ${state.game.resonanceEnergy ?? 0}${state.game.hintUsed ? ' · 本局已耗能' : ''}`);
    setText('resonance-status', resonanceStatus);
    const resonanceButton = element('button-resonance-demo');
    if (resonanceButton) {
      resonanceButton.disabled = state.hidden || primaryTab !== 'game' || resonancePending?.stage === 'skill';
      resonanceButton.textContent = resonancePending ? '共鸣演示进行中…' : '播放共鸣慢放 ×0.5';
    }
    if (typeof doc.querySelectorAll === 'function') {
      for (const item of doc.querySelectorAll('#resonance-phase-track [data-phase]')) {
        const phase = item.dataset.phase;
        item.classList.toggle('is-active', state.skillPhase === phase);
        item.classList.toggle('is-done', resonancePhaseHistory.includes(phase) && state.skillPhase !== phase);
      }
    }
    const a11yKey = `${state.game.status}:${state.skillPhase}:${state.game.selectedIds.length}:${view.board.progress.progressText}`;
    if (a11yKey !== lastA11yPhase) {
      lastA11yPhase = a11yKey;
      setText('stage-description', `关卡 ${state.level}，${state.game.status}，技能相位 ${state.skillPhase}，已选 ${state.game.selectedIds.length} 张，${view.board.progress.progressText}`);
    }
    setText('workbench-mode-label', free ? '自由演示 · LAB ONLY' : '真实关卡 · 生产进度');
    setText('pet-mode-hint', free
      ? '自由演示：三宠随时切换，换宠清理旧局并开启新局。'
      : '真实关卡：宠物只能在胜后营地兑换/携带，解锁与进度按真实规则保存。');
    setText('scene-status', CANVAS_LAB_SCENES.find((item) => item.id === state.scene)?.label ?? state.scene);
    setText('level-rail-progress', free ? '实验室全关开放（不写进度）' : view.levelSelect.progressText);
    const modeSelect = element('mode-select');
    if (modeSelect) modeSelect.value = state.mode;
    const viewportSelect = element('viewport-select');
    if (viewportSelect) viewportSelect.value = `${viewport.width}x${viewport.height}`;
    const dprSelect = element('dpr-select');
    if (dprSelect) dprSelect.value = String(dpr);
    const play = element('button-playback-toggle');
    if (play) {
      play.textContent = state.paused ? '播放' : '暂停';
      play.setAttribute('aria-pressed', state.paused ? 'true' : 'false');
    }
    const speed = element('button-speed');
    if (speed) speed.textContent = `速度 ×${state.timeScale}`;
    if (doc.body?.dataset) {
      doc.body.dataset.mode = state.mode;
      doc.body.dataset.scene = state.scene;
    }
    const wrap = element('stage-wrap');
    if (wrap?.dataset) wrap.dataset.scene = state.scene;
    for (const pet of runtime.pets.PET_CATALOG) {
      const button = element(`pet-choice-${pet.id}`);
      if (!button) continue;
      const active = state.petMeta.activePetId === pet.id;
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      button.dataset.active = active ? 'true' : 'false';
      button.title = free ? `切换${pet.name}（新局）` : '真实关卡请通过营地携带';
    }
    for (const scene of CANVAS_LAB_SCENES) {
      const button = element(`scene-choice-${scene.id}`);
      if (button) button.setAttribute('aria-pressed', scene.id === state.scene ? 'true' : 'false');
    }
    for (const item of view.levelSelect.levels) {
      const button = element(`level-choice-${item.level}`);
      if (!button) continue;
      button.disabled = item.locked;
      button.classList.toggle('is-active', item.active);
      button.classList.toggle('is-locked', item.locked);
      button.setAttribute('aria-label', `${item.label} · ${item.islandName}${item.locked ? ' · 未解锁' : ''}`);
    }
    const first = element('button-first-flip');
    const mismatch = element('button-mismatch-demo');
    const canFlip = !state.paused && !state.hidden && state.game.status === 'playing'
      && state.game.selectedIds.length === 0 && state.game.hintIds.length === 0 && state.game.skillEffect === null;
    if (first) first.disabled = !canFlip;
    if (mismatch) mismatch.disabled = !canFlip;
    // 慢放演示自管局面（必要时重开当前局），不随 canFlip 禁用；仅后台冻结时禁用。
    const slow = element('button-slow-flip-demo');
    if (slow) {
      const demoActive = state.reducedMotion === false && state.timeScale === CANVAS_LAB_SLOW_FLIP_SPEED;
      slow.setAttribute('aria-pressed', demoActive ? 'true' : 'false');
      slow.textContent = slowFlipPending !== null
        ? '慢放翻牌演示 · 等待干净局面…'
        : demoActive ? '慢放翻牌演示 · 动画已开启 ×0.5' : `慢放翻牌演示 ×${CANVAS_LAB_SLOW_FLIP_SPEED}`;
      slow.disabled = state.hidden === true;
    }
    setText('flip-status', `首翻：${state.game.selectedIds.length} 张已选 · 能量 ${state.game.resonanceEnergy ?? 0}${slowFlipPending !== null ? ' · 慢放演示待发' : ''}`);
    setText('audio-summary', `音乐 ${state.audioSettings.music.enabled ? '开' : '关'} · 音效 ${state.audioSettings.sfx.enabled ? '开' : '关'}`);
    const record = element('button-record');
    if (record) {
      record.textContent = recording ? '停止录制' : '开始录制';
      record.setAttribute('aria-pressed', recording ? 'true' : 'false');
    }
    setText('replay-status', replayStatus);
    const camp = element('button-camp');
    if (camp) camp.disabled = !(state.game.status === 'won' && state.settled);
  }

  function frameStats() {
    const values = frameSamples.map((sample) => sample.durationMs).sort((a, b) => a - b);
    if (values.length === 0) return { recent: null, p95: null, max: null, count: 0 };
    return {
      recent: frameSamples[frameSamples.length - 1]?.durationMs ?? null,
      p95: values[Math.min(values.length - 1, Math.ceil(values.length * 0.95) - 1)],
      max: values[values.length - 1], count: values.length,
    };
  }

  function renderDiagnostics(state) {
    const phase = state.skillPhase !== 'idle' ? state.skillPhase : state.game?.status ?? 'unknown';
    setText('diag-mode', `模式：${state.mode ?? 'real'}${state.mode === 'free' ? ' · lab-only' : ''}`);
    setText('diag-scene', `场景：${state.scene ?? 'floating-island'}`);
    setText('diag-phase', `阶段：${phase}${state.paused ? ' · 已暂停' : ''}`);
    setText('diag-epoch', `epoch：${state.epoch}`);
    setText('diag-raf', `activeRAF：${host.getState().scheduled ? 'on' : 'off'}`);
    const stats = frameStats();
    const format = (value) => value === null ? '—' : `${value.toFixed(1)}ms`;
    setText('diag-frame', `帧耗时：最近 ${format(stats.recent)} / P95 ${format(stats.p95)} / 最大 ${format(stats.max)}（${stats.count} 帧）`);
    const audioState = typeof audio.getDiagnostics === 'function' ? audio.getDiagnostics() : {};
    setText('diag-audio', `音频实例：${audioState.createdInstances ?? audioState.activeSfx ?? '—'}`);
    setText('diag-resources', `资源失败：${Math.max(resourceFailures, host.getMetrics().imageFailures ?? 0)}`);
    setText('diag-events', eventLog.slice(-8).map((entry) => `[${Math.round(entry.at)}ms] ${entry.text}`).join('\\n'));
  }

  function syncControllerActivity() {
    const shouldHide = primaryTab !== 'game' || doc.visibilityState === 'hidden';
    if (shouldHide) {
      freezeFrameClock();
      if (!controller.hidden) controller.hide();
      else { host.stop(); audio.pause?.(); }
    } else if (controller.hidden) controller.show();
  }

  function setPrimaryTab(next, moveFocus = false) {
    if (!CANVAS_LAB_PRIMARY_TABS.includes(next) || destroyed) return false;
    if (next === primaryTab) {
      if (moveFocus) element(`tab-${next}`)?.focus?.();
      return true;
    }
    if (primaryTab === 'details') teardownDetailPreview();
    if (primaryTab === 'background') stopScenePreviews();
    primaryTab = next;
    if (next === 'details') mountDetailPreview();
    syncControllerActivity();
    render();
    logEvent(`一级 Tab：${next}；隐藏预览已停表`);
    if (moveFocus) element(`tab-${next}`)?.focus?.();
    return true;
  }

  function selectDetailDomain(next, moveFocus = false) {
    if (!CANVAS_LAB_DETAIL_DOMAINS.includes(next) || destroyed) return false;
    if (next !== detailDomain) {
      teardownDetailPreview();
      detailDomain = next;
      detailTimeMs = 0;
      detailPlaying = true;
      detailSpeedIndex = 0;
      detailZoomIndex = 0;
      if (primaryTab === 'details') mountDetailPreview();
      logEvent(`演出细节：${next}；旧 iframe 已卸载`);
    }
    renderPrimaryTabs();
    renderDetails();
    if (moveFocus) element(`detail-tab-${next}`)?.focus?.();
    return true;
  }

  function setBackgroundSafeArea(value) {
    backgroundSafeArea = value === true;
    renderPrimaryTabs();
    return true;
  }

  function onDocumentVisibility() {
    if (destroyed) return;
    if (doc.visibilityState === 'hidden') {
      if (primaryTab === 'details') teardownDetailPreview();
      if (primaryTab === 'background') stopScenePreviews();
    }
    syncControllerActivity();
    if (doc.visibilityState !== 'hidden' && primaryTab === 'details') mountDetailPreview();
    render();
  }

  // ---------- dispatch：唯一意图入口（规则在 controller/runtime） ----------
  const payloadField = (payload, field) =>
    (typeof payload === 'object' && payload !== null ? payload[field] : payload);
  /** 技能意图成功后同步真假足迹会话（仅真实 direction effect 建会话）。 */
  function withDirectionLabSync(useSkillAction) {
    const used = useSkillAction();
    if (used) {
      syncDirectionLabSession();
      // 会话建立即重推帧：首个 overlay 帧（罗盘蓄力）无需等下一次状态流。
      if (directionLab !== null) render();
    }
    return used;
  }
  const interruptsDirectionLab = new Set([
    'set-mode', 'switch-mode', 'switch-pet', 'select-pet', 'set-pet',
    'set-scene', 'choose-scene', 'switch-scene', 'retry', 'restart', 'start',
    'choose-level', 'next-level', 'hide', 'slow-flip-demo', 'resonance-demo',
  ]);
  function setViewport(next) {
    const candidate = typeof next === 'string'
      ? (() => { const [width, height] = next.split('x').map(Number); return { width, height }; })()
      : next ?? {};
    const width = Number(candidate.width);
    const height = Number(candidate.height);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return false;
    viewport = normalizeViewport({ width, height, safeAreaTop: candidate.safeAreaTop ?? viewport.safeAreaTop });
    layoutCache.clear();
    logEvent(`视口切换：${viewport.width}×${viewport.height}`);
    render();
    return true;
  }

  function setDpr(value) {
    const next = Number(value);
    if (!Number.isFinite(next) || next <= 0) return false;
    dpr = next;
    logEvent(`DPR 切换：${dpr}`);
    render();
    return true;
  }

  function firstAvailableCards() {
    return controller.game.cards.filter((card) => !card.isMatched && !card.isFlipped);
  }

  function firstFlip() {
    const card = firstAvailableCards()[0];
    return card ? dispatch('tap-card', { id: card.id }) : false;
  }

  function mismatchDemo() {
    const cards = firstAvailableCards();
    const first = cards[0];
    const second = cards.find((card) => card.symbol !== first?.symbol);
    if (!first || !second) return false;
    const one = dispatch('tap-card', { id: first.id });
    const two = dispatch('tap-card', { id: second.id });
    return one === true && two === true;
  }

  // ---------- 慢放翻牌演示：用户显式手势 → 开动画 → 降速 → 真实 tapCard 首翻 ----------
  // 纪律：只经 dispatch 意图（set-reduced-motion / set-time-scale / retry / tap-card）
  // 驱动 GameController；绝不直接赋 frame/skillEffect，也绝不静默覆盖系统减少动态
  // 偏好——动画只在用户点击本按钮后才开启。
  function slowFlipCanStart(state) {
    return state.paused !== true && state.hidden !== true && state.game !== null
      && state.game.status === 'playing'
      && state.game.selectedIds.length === 0
      && state.game.hintIds.length === 0
      && state.game.skillEffect === null;
  }

  function slowFlipDemo() {
    if (slowFlipPending !== null) return false; // 在途演示不重复触发。
    dispatch('set-reduced-motion', { reduced: false });
    dispatch('set-time-scale', { value: CANVAS_LAB_SLOW_FLIP_SPEED });
    let state = controller.getState();
    if (state.paused === true) {
      dispatch('set-paused', false);
      state = controller.getState();
    }
    if (slowFlipCanStart(state)) {
      slowFlipPending = null;
      logEvent('慢放翻牌演示：当前局干净，直接真实首翻');
      return firstFlip() === true;
    }
    // 局面不干净（预览中/已选卡/技能在途）：重开当前局，预览结束后自动真实首翻。
    slowFlipPending = { requestedAt: now(), level: state.level };
    logEvent(`慢放翻牌演示：重开第 ${state.level} 关，预览结束后自动真实首翻`);
    const restarted = dispatch('retry');
    if (restarted !== true) {
      slowFlipPending = null;
      return false;
    }
    return true;
  }

  /** 状态流回调：重开后的预览一结束（干净可翻局面）就发出真实首翻。 */
  function resolveSlowFlipPending() {
    if (slowFlipPending === null || destroyed) return;
    const state = controller.getState();
    if (state.game === null || state.game.status === 'won' || state.game.status === 'lost') {
      slowFlipPending = null; // 局面已终结：放弃本次演示，等用户再次点击。
      return;
    }
    if (slowFlipCanStart(state)) {
      slowFlipPending = null;
      logEvent('慢放翻牌演示：真实 tap-card 首翻已发出');
      firstFlip(); // → emit → render（横幅/按钮状态随状态流同步）。
    }
  }

  function fireResonanceSkill() {
    if (!resonancePending || resonancePending.stage !== 'flip') return false;
    const state = controller.getState();
    if (state.hidden || state.paused || !state.game.selectedIds.includes(resonancePending.cardId)) return false;
    controller.clearTimer('resonanceDemo');
    resonancePending.stage = 'skill';
    resonancePending.epoch = state.epoch;
    resonancePhaseHistory = [];
    resonanceStatus = `真实首翻完成 · 能量 ${state.game.resonanceEnergy} → 0 · 调用 usePetSkill`;
    const used = dispatch('use-pet-skill');
    if (!used) {
      resonanceStatus = '技能未满足真实使用条件，演示停止（未改写能量/效果）';
      resonancePending = null;
      return false;
    }
    resonancePhaseHistory = ['casting'];
    resonanceStatus = '真实首翻完成 · 能量已消耗 · casting 蓄力';
    return true;
  }

  function armResonanceSkill() {
    if (!resonancePending || resonancePending.stage !== 'flip' || controller.hidden) return;
    const delay = Math.max(0, resonancePending.skillAt - controller.now());
    resonancePending.epoch = controller.epoch;
    controller.setTimer('resonanceDemo', () => fireResonanceSkill(), delay);
  }

  function beginResonanceFirstFlip() {
    const card = firstAvailableCards()[0];
    if (!card) { resonancePending = null; resonanceStatus = '没有可首翻的背面卡'; return false; }
    resonancePending = { stage: 'starting', cardId: card.id };
    const flipped = dispatch('tap-card', { id: card.id });
    if (!flipped) { resonancePending = null; resonanceStatus = '真实首翻被规则拒绝'; return false; }
    const durationMs = runtime.sceneFrame.SCENE_CARD_FLIP_DURATION_MS ?? 520;
    resonancePending = {
      stage: 'flip', cardId: card.id, skillAt: controller.now() + durationMs, epoch: controller.epoch,
    };
    resonancePhaseHistory = [];
    resonanceStatus = `0.5× 真实首翻 ${card.id} · ${durationMs * 2}ms · 能量 ${controller.game.resonanceEnergy}`;
    armResonanceSkill();
    return true;
  }

  function resonanceDemo() {
    const state = controller.getState();
    if (primaryTab !== 'game' || state.hidden || resonancePending?.stage === 'skill') return false;
    slowFlipPending = null;
    dispatch('set-reduced-motion', { reduced: false });
    dispatch('set-time-scale', { value: CANVAS_LAB_SLOW_FLIP_SPEED });
    if (controller.getState().paused) dispatch('set-paused', false);
    resonancePhaseHistory = [];
    resonanceStatus = '准备干净局面 · 仅使用真实规则';
    if (slowFlipCanStart(controller.getState())) return beginResonanceFirstFlip();
    resonancePending = { stage: 'await-board', level: controller.level };
    resonanceStatus = '重开当前局，预览结束后自动真实首翻';
    const restarted = dispatch('retry');
    if (restarted !== true) { resonancePending = null; return false; }
    return true;
  }

  function resolveResonancePending() {
    if (!resonancePending || destroyed) return;
    const state = controller.getState();
    if (resonancePending.stage === 'await-board') {
      if (state.game.status === 'won' || state.game.status === 'lost') {
        resonancePending = null;
        resonanceStatus = '本局已终结，请重新播放共鸣演示';
      } else if (slowFlipCanStart(state)) beginResonanceFirstFlip();
      return;
    }
    if (resonancePending.stage === 'flip') {
      if (!state.game.selectedIds.includes(resonancePending.cardId)) {
        controller.clearTimer('resonanceDemo');
        resonancePending = null;
        resonanceStatus = '首翻状态已改变，演示停止';
        return;
      }
      if (state.hidden || state.paused) return;
      if (resonancePending.epoch !== state.epoch) armResonanceSkill();
      if (controller.now() >= resonancePending.skillAt) fireResonanceSkill();
      return;
    }
    if (resonancePending.stage !== 'skill') return;
    const phase = state.skillPhase;
    if (phase !== 'idle') {
      if (!resonancePhaseHistory.includes(phase)) resonancePhaseHistory.push(phase);
      const copy = {
        casting: 'casting 蓄力 · 技能效果已由真实 usePetSkill 建立',
        active: 'active 生效 · 真实提示层与宠物演出进行中',
        resolve: 'resolve 收尾 · 真实 resolver 清理技能效果',
      }[phase];
      if (copy) resonanceStatus = copy;
      return;
    }
    if (resonancePhaseHistory.includes('resolve')) {
      resonanceStatus = '完成 · 0.5× 首翻 → 耗能 → casting → active → resolve';
      resonancePending = null;
      controller.clearTimer('resonanceDemo');
    }
  }

  function openAssets(domain) {
    if (domain === 'background') return setPrimaryTab('background', true);
    if (!CANVAS_LAB_DETAIL_DOMAINS.includes(domain)) return false;
    setPrimaryTab('details');
    selectDetailDomain(domain, true);
    logEvent(`打开真实生成器大预览：${domain}`);
    return true;
  }

  function detailTogglePlay() {
    const api = detailApi();
    if (!detailReady || !api) return false;
    if (detailPlaying) { api.pause(); detailPlaying = false; }
    else {
      if (controller.getState().reducedMotion) return false;
      api.play();
      detailPlaying = true;
    }
    renderDetails();
    return true;
  }

  function detailCycleSpeed() {
    detailSpeedIndex = (detailSpeedIndex + 1) % CANVAS_LAB_DETAIL_SPEEDS.length;
    const api = detailApi();
    if (detailReady && api) api.setSpeed(CANVAS_LAB_DETAIL_SPEEDS[detailSpeedIndex]);
    saveDetailSession();
    renderDetails();
    return true;
  }

  function detailStepFrame() {
    const api = detailApi();
    if (!detailReady || !api) return false;
    api.pause();
    const snapshot = api.getState();
    detailTimeMs = Math.min(snapshot.durationMs, snapshot.timeMs + 16);
    api.setTime(detailTimeMs);
    detailPlaying = false;
    saveDetailSession();
    renderDetails();
    return true;
  }

  function detailSetTime(value) {
    const api = detailApi();
    const timeMs = Number(value);
    if (!detailReady || !api || !Number.isFinite(timeMs)) return false;
    api.pause();
    api.setTime(timeMs);
    detailTimeMs = api.getState().timeMs;
    detailPlaying = false;
    saveDetailSession();
    renderDetails();
    return true;
  }

  function detailCycleZoom() {
    detailZoomIndex = (detailZoomIndex + 1) % CANVAS_LAB_DETAIL_ZOOMS.length;
    saveDetailSession();
    renderDetails();
    return true;
  }

  function recordingType(type) {
    return ({
      'tap-card': 'tapCard', 'use-skill': 'useSkill', 'use-pet-skill': 'useSkill', retry: 'retry',
      'choose-level': 'chooseLevel', 'next-level': 'nextLevel', hide: 'hide', show: 'show',
      'open-camp': 'openCamp', 'open-level-select': 'openLevelSelect', 'close-level-select': 'closeLevelSelect',
      'open-pet-collection': 'openPetCollection', 'close-pet-collection': 'closePetCollection',
      'redeem-pet': 'redeemPet', 'equip-pet': 'equipPet', 'set-reduced-motion': 'setReducedMotion',
    })[type] ?? null;
  }

  function startRecording() {
    if (recording) return false;
    recording = { startedAt: now(), events: [], level: controller.level, pet: controller.petMeta.activePetId };
    replayStatus = '录制中：所有真实翻牌/技能意图都会记录';
    logEvent('开始录制');
    renderWorkbench(currentView, controller.getState());
    return true;
  }

  function stopRecording() {
    if (!recording) return null;
    const current = recording;
    recording = null;
    lastRecording = {
      schema: 'memory-match.canvas-lab.replay.v1', seed, level: current.level, pet: current.pet,
      viewport: { width: initialViewport.width, height: initialViewport.height }, dpr: initialDpr,
      timeScale: controller.timeScale, events: current.events,
    };
    replayStatus = `录制完成：${lastRecording.events.length} 个意图，可回放校验`;
    logEvent(`停止录制：${lastRecording.events.length} 个意图`);
    renderWorkbench(currentView, controller.getState());
    return lastRecording;
  }

  function exportRecording() {
    if (recording) stopRecording();
    if (!lastRecording) return null;
    const json = JSON.stringify(lastRecording, null, 2);
    replayStatus = json;
    if (typeof options.onExport === 'function') options.onExport('recording', json);
    renderWorkbench(currentView, controller.getState());
    return json;
  }

  function verifyReplay() {
    if (recording) stopRecording();
    if (!lastRecording) { replayStatus = '回放校验：暂无录制'; renderWorkbench(currentView, controller.getState()); return false; }
    try {
      let factory = replayRunnerFactory;
      if (!factory && typeof win.CanvasLabModules?.require === 'function') {
        const module = win.CanvasLabModules.require('replay.mjs');
        factory = (record) => new module.ReplayRunner({ runtime, recording: record });
      }
      if (!factory) {
        replayStatus = '录制已导出；当前宿主未注册 replay.mjs，无法伪造回放结果';
      } else {
        const first = factory(lastRecording).run();
        const second = factory(lastRecording).run();
        const ok = first.fingerprint === second.fingerprint
          && JSON.stringify(first.checkpoints) === JSON.stringify(second.checkpoints);
        replayStatus = `${ok ? '回放校验通过' : '回放校验失败'}：${first.fingerprint} · ${first.frames} 帧`;
        logEvent(replayStatus);
        renderWorkbench(currentView, controller.getState());
        return ok;
      }
    } catch (error) {
      replayStatus = `回放校验失败：${error instanceof Error ? error.message : String(error)}`;
    }
    renderWorkbench(currentView, controller.getState());
    return false;
  }

  const actions = {
    'select-primary-tab': (payload) => setPrimaryTab(payloadField(payload, 'tab') ?? payloadField(payload, 'value')),
    'primary-tab': (payload) => setPrimaryTab(payloadField(payload, 'tab') ?? payloadField(payload, 'value')),
    'select-detail-tab': (payload) => selectDetailDomain(payloadField(payload, 'domain') ?? payloadField(payload, 'value')),
    'detail-play': () => detailTogglePlay(),
    'detail-speed': () => detailCycleSpeed(),
    'detail-step': () => detailStepFrame(),
    'detail-time': (payload) => detailSetTime(payloadField(payload, 'value') ?? payloadField(payload, 'timeMs') ?? payload),
    'detail-zoom': () => detailCycleZoom(),
    'resonance-demo': () => resonanceDemo(),
    'set-ambient-motion': (payload) => controller.setAmbientMotion(typeof payload === 'boolean' ? payload : payload?.enabled === true || payload?.value === true),
    'set-background-safe-area': (payload) => setBackgroundSafeArea(typeof payload === 'boolean' ? payload : payload?.enabled === true),
    'close-result': () => controller.closeResult(),
    start: (payload) => controller.start(payloadField(payload, 'level')),
    retry: () => controller.retry(),
    restart: () => controller.restart(),
    'set-mode': (payload) => controller.setMode(payloadField(payload, 'mode')),
    setMode: (payload) => controller.setMode(payloadField(payload, 'mode')),
    'switch-mode': (payload) => controller.setMode(payloadField(payload, 'mode')),
    switchMode: (payload) => controller.setMode(payloadField(payload, 'mode')),
    'switch-pet': (payload) => controller.switchPet(payloadField(payload, 'petId')),
    switchPet: (payload) => controller.switchPet(payloadField(payload, 'petId')),
    'select-pet': (payload) => controller.switchPet(payloadField(payload, 'petId')),
    selectPet: (payload) => controller.switchPet(payloadField(payload, 'petId')),
    'set-pet': (payload) => controller.switchPet(payloadField(payload, 'petId')),
    setPet: (payload) => controller.switchPet(payloadField(payload, 'petId')),
    'set-scene': (payload) => controller.setScene(payloadField(payload, 'scene')),
    setScene: (payload) => controller.setScene(payloadField(payload, 'scene')),
    'choose-scene': (payload) => controller.setScene(payloadField(payload, 'scene')),
    'switch-scene': (payload) => controller.setScene(payloadField(payload, 'scene')),
    'set-viewport': (payload) => setViewport(payload),
    setViewport: (payload) => setViewport(payload),
    'set-dpr': (payload) => setDpr(payloadField(payload, 'dpr')),
    setDpr: (payload) => setDpr(payloadField(payload, 'dpr')),
    'set-time-scale': (payload) => controller.setTimeScale(Number(payloadField(payload, 'value') ?? payloadField(payload, 'timeScale'))),
    setTimeScale: (payload) => controller.setTimeScale(Number(payloadField(payload, 'value') ?? payloadField(payload, 'timeScale'))),
    'set-speed': (payload) => controller.setTimeScale(Number(payloadField(payload, 'value') ?? payloadField(payload, 'speed'))),
    'set-paused': (payload) => controller.setPaused(typeof payload === 'boolean' ? payload : payload?.paused === true),
    'toggle-pause': () => controller.togglePause(),
    togglePlayback: () => controller.togglePause(),
    pause: () => controller.pause(),
    play: () => controller.play(),
    'first-flip': () => firstFlip(),
    'mismatch-demo': () => mismatchDemo(),
    'slow-flip-demo': () => slowFlipDemo(),
    slowFlipDemo: () => slowFlipDemo(),
    'start-recording': () => startRecording(),
    'stop-recording': () => stopRecording() !== null,
    'export-recording': () => exportRecording() !== null,
    'verify-replay': () => verifyReplay(),
    'open-assets': (payload) => openAssets(payloadField(payload, 'domain')),
    'tap-card': (payload) => {
      const cardId = payloadField(payload, 'id');
      // 真假足迹第二张卡：配对成功时 selectedIds 即时清空（emit 前不可观测），
      // 因此在 dispatch 口径记录二翻解释（普通配对规则，无额外惩罚）。
      const isSecondCard = directionLab !== null && directionLab.outcome === null
        && controller.getState().game?.selectedIds.length === 1;
      const tapped = controller.tapCard(cardId);
      if (tapped && isSecondCard) {
        recordDirectionLabOutcome(cardId);
        // 配对成功的结算发生在 tapCard 内部 emit 之前：补一次渲染让结果解释、
        // 横幅与会话退场即时可见（render 只读状态，无重入风险）。
        render();
      }
      return tapped;
    },
    'use-skill': () => withDirectionLabSync(() => controller.useSkill()),
    'use-pet-skill': () => withDirectionLabSync(() => controller.usePetSkill()),
    'open-level-select': () => controller.openLevelSelect(),
    'close-level-select': () => controller.closeLevelSelect(),
    'choose-level': (payload) => controller.chooseLevel(payloadField(payload, 'level')),
    'next-level': () => controller.nextLevel(),
    'camp-next': () => controller.campNext(),
    'open-camp': () => controller.openCamp(),
    'open-pet-collection': () => controller.openPetCollection(),
    'close-pet-collection': () => controller.closePetCollection(),
    'redeem-pet': (payload) => controller.redeemPet(payloadField(payload, 'petId')),
    'equip-pet': (payload) => controller.equipPet(payloadField(payload, 'petId')),
    'open-audio-settings': () => controller.openAudioSettings(),
    'close-audio-settings': () => controller.closeAudioSettings(),
    'set-audio-setting': (payload) =>
      controller.setAudioSetting(payload?.channel, payload?.field, payload?.value),
    'set-reduced-motion': (payload) =>
      controller.setReducedMotion(typeof payload === 'boolean' ? payload : payload?.reduced === true),
    hide: () => controller.hide(),
    show: () => controller.show(),
  };

  function dispatch(type, payload) {
    if (destroyed || typeof type !== 'string') return false;
    const action = actions[type];
    if (typeof action !== 'function') return false;
    if (recording && recordingType(type)) {
      const event = { at: Math.max(0, now() - recording.startedAt), type: recordingType(type) };
      if (type === 'tap-card') event.cardId = payloadField(payload, 'id');
      if (type === 'choose-level') event.level = payloadField(payload, 'level');
      if (type === 'redeem-pet' || type === 'equip-pet') event.petId = payloadField(payload, 'petId');
      if (type === 'set-reduced-motion') event.value = typeof payload === 'boolean' ? payload : payload?.reduced === true;
      recording.events.push(event);
    }
    const interruptsResonance = ['set-mode', 'switch-mode', 'switch-pet', 'select-pet', 'set-pet', 'set-scene', 'choose-scene', 'switch-scene', 'slow-flip-demo'].includes(type)
      || (['retry', 'restart', 'start', 'choose-level', 'next-level'].includes(type) && resonancePending?.stage !== 'await-board')
      || (type === 'tap-card' && resonancePending && !['starting', 'await-board'].includes(resonancePending.stage));
    if (resonancePending && interruptsResonance) {
      controller.clearTimer('resonanceDemo');
      resonancePending = null;
      resonanceStatus = '演示已被新操作取消';
    }
    // 真假足迹会话随会改变局面/局面的意图一并清理（切宠/重开/换关/后台）。
    if (directionLab !== null && interruptsDirectionLab.has(type)) {
      clearDirectionLab(`操作中断（${type}）`);
    }
    const result = action(payload);
    if (['switch-pet', 'select-pet', 'set-pet', 'set-mode', 'switch-mode', 'set-scene', 'choose-scene', 'switch-scene'].includes(type)) {
      logEvent(`${type}：${JSON.stringify(payload ?? {})}`);
    }
    return result;
  }

  // ---------- 只读挂载口径 ----------
  function getState() {
    // 浅冻结快照：引用型字段（game/view 等）内容不在本层改写，冻结顶层防误增删。
    const state = controller.getState();
    const detailSnapshot = detailReady ? detailApi()?.getState?.() ?? null : null;
    const scenePreview = Object.fromEntries([...sceneHosts].map(([id, entry]) => [id, {
      scene: entry.dynamic.frame?.scene ?? null,
      ambientMotion: entry.dynamic.frame?.ambientMotion ?? false,
      reducedMotion: entry.dynamic.frame?.reducedMotion ?? false,
      running: entry.dynamic.getState().running,
      scheduled: entry.dynamic.getState().scheduled,
      staticScheduled: entry.static.getState().scheduled,
    }]));
    return Object.freeze({
      ...state,
      app: Object.freeze({
        version: CANVAS_LAB_APP_VERSION,
        destroyed,
        dpr,
        viewport: Object.freeze({ ...viewport }),
        mode: state.mode,
        scene: state.scene,
        paused: state.paused,
        timeScale: state.timeScale,
        petRig: Object.freeze(petRigDriver === null
          ? { available: false }
          : {
            ...petRigDriver.getSnapshot(),
            ongoing: petRigDriver.isOngoing(
              host.frame?.timestamp ?? 0, state.reducedMotion === true,
            ),
            drawn: (host.frame?.petRig ?? null) !== null,
          }),
        slowFlipDemo: Object.freeze({
          pending: slowFlipPending !== null,
          speed: CANVAS_LAB_SLOW_FLIP_SPEED,
          gestureOnly: true,
        }),
        directionLab: directionLabSnapshot() === null ? Object.freeze({
          active: false,
          lastOutcomeText: directionLabLastOutcomeText,
        }) : directionLabSnapshot(),
        workbench: Object.freeze({ leftSidebar: 'left-sidebar', rightSidebar: 'right-sidebar', stage: 'workbench-stage', minPcWidth: 1100 }),
        primaryTab,
        details: Object.freeze({
          domain: detailDomain, ready: detailReady, error: detailError,
          timeMs: detailSnapshot?.timeMs ?? detailTimeMs,
          durationMs: detailSnapshot?.durationMs ?? null,
          playing: detailSnapshot?.playing ?? detailPlaying,
          speed: CANVAS_LAB_DETAIL_SPEEDS[detailSpeedIndex],
          zoom: CANVAS_LAB_DETAIL_ZOOMS[detailZoomIndex],
          pendingRaf: detailSnapshot?.pendingRaf ?? 0,
          phase: detailSnapshot?.phase ?? null,
          reducedMotion: detailSnapshot?.reducedMotion ?? controller.getState().reducedMotion,
          ...(detailDomain === 'hints' ? {
            petId: detailSnapshot?.petId ?? null,
            effectKind: detailSnapshot?.effectKind ?? null,
            stageMode: detailSnapshot?.stageMode ?? null,
            epoch: detailSnapshot?.epoch ?? null,
          } : {}),
          serial: detailSerial,
        }),
        background: Object.freeze({ safeArea: backgroundSafeArea, scenes: Object.freeze(scenePreview) }),
        resonanceDemo: Object.freeze({
          active: resonancePending !== null,
          stage: resonancePending?.stage ?? 'complete',
          status: resonanceStatus,
          phases: Object.freeze(resonancePhaseHistory.slice()),
        }),
      }),
      recording: Object.freeze({ active: recording !== null, events: recording?.events.length ?? lastRecording?.events.length ?? 0, lastRecording }),
      replayStatus,
      diagnostics: Object.freeze({ resourceFailures, frameSamples: Object.freeze(frameSamples.slice()), events: Object.freeze(eventLog.slice()) }),
      stage: Object.freeze({ ...host.getState() }),
      stageMetrics: Object.freeze({ ...host.getMetrics() }),
      view: currentView === null ? null : Object.freeze({ ...currentView }),
      mountedOptionalModules: Object.freeze([...mountedModules.keys()]),
      optionalModuleErrors: Object.freeze([...moduleErrors]),
      lastFrameError,
    });
  }

  function subscribe(listener) {
    if (destroyed) return () => {};
    return controller.subscribe(listener);
  }

  const labApi = Object.freeze({
    mount: () => labApi,
    getState: () => getState(),
    dispatch: (type, payload) => dispatch(type, payload),
    subscribe: (listener) => subscribe(listener),
  });
  const labAdapter = {
    mount: () => labApi,
    startRecording,
    stopRecording,
    exportRecording,
    isRecording: () => recording !== null,
    replayRecording: (record) => {
      if (!replayRunnerFactory) throw new Error('当前宿主未注册 ReplayRunner');
      return replayRunnerFactory(record).run();
    },
    setTimeScale: (value) => controller.setTimeScale(value),
    setViewport: (width, height, nextDpr) => {
      const changed = setViewport({ width, height });
      if (nextDpr !== undefined) setDpr(nextDpr);
      return changed;
    },
    get viewport() { return { width: viewport.width, height: viewport.height }; },
    get dpr() { return dpr; },
    get checkpoints() { return []; },
  };

  // ---------- 可选实验室/资产模块：存在才挂载，失败/缺失不阻塞关卡 ----------
  function mountOptionalModules() {
    const registry = options.optionalModules ?? win.CanvasLabOptionalModules ?? null;
    if (registry === null || typeof registry !== 'object') return;
    // 原四域总览不再同时挂载（会常驻四套 RAF）；演出细节由本外壳按需单iframe驱动。
    const mounts = [['labControls', 'lab-controls']];
    for (const [key, id] of mounts) {
      const mount = registry[key];
      const target = doc.getElementById(id);
      if (typeof mount !== 'function' || target === null || target === undefined) continue;
      try {
        const teardown = mount({ mount: target, app: labApi, lab: labAdapter, document: doc });
        mountedModules.set(key, typeof teardown === 'function' ? teardown : null);
      } catch (error) {
        moduleErrors.push({
          module: key,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  function destroy() {
    if (destroyed) return false;
    destroyed = true;
    controller.clearTimer('resonanceDemo');
    resonancePending = null;
    clearDirectionLab('app 销毁');
    teardownDetailPreview();
    try { hintPreview?.destroy?.(); } catch { /* 销毁必须收敛。 */ }
    hintPreview = null;
    stopScenePreviews();
    for (const entry of sceneHosts.values()) {
      entry.dynamic.destroy();
      entry.static.destroy();
    }
    for (const [key, teardown] of [...mountedModules]) {
      if (typeof teardown === 'function') {
        try {
          teardown();
        } catch (error) {
          moduleErrors.push({
            module: key,
            message: `teardown: ${error instanceof Error ? error.message : String(error)}`,
          });
        }
      }
      mountedModules.delete(key);
    }
    for (const dispose of disposables.splice(0)) {
      try {
        dispose();
      } catch {
        // 清理失败不再放大：销毁必须收敛。
      }
    }
    host.destroy();
    controller.destroy(); // 连带 audio.destroy() 与全部定时器清理。
    return true;
  }

  // ---------- 原生控件绑定：全部只发意图 ----------
  bind('button-restart', 'click', () => dispatch('retry'));
  bind('button-restart-top', 'click', () => dispatch('retry'));
  bind('button-playback-toggle', 'click', () => dispatch('toggle-pause'));
  bind('button-speed', 'click', () => {
    const current = controller.getState().timeScale;
    const index = CANVAS_LAB_SPEED_STEPS.findIndex((value) => value === current);
    speedIndex = index < 0 ? 0 : (index + 1) % CANVAS_LAB_SPEED_STEPS.length;
    dispatch('set-time-scale', { value: CANVAS_LAB_SPEED_STEPS[speedIndex] });
  });
  bindInput('mode-select', 'change', (el) => dispatch('set-mode', { mode: el.value }));
  bindInput('viewport-select', 'change', (el) => {
    const [width, height] = String(el.value).split('x').map(Number);
    dispatch('set-viewport', { width, height });
  });
  bindInput('dpr-select', 'change', (el) => dispatch('set-dpr', { dpr: Number(el.value) }));
  bind('button-first-flip', 'click', () => dispatch('first-flip'));
  bind('button-mismatch-demo', 'click', () => dispatch('mismatch-demo'));
  bind('button-slow-flip-demo', 'click', () => dispatch('slow-flip-demo'));
  bind('button-record', 'click', () => dispatch(recording ? 'stop-recording' : 'start-recording'));
  bind('button-export-recording', 'click', () => dispatch('export-recording'));
  bind('button-replay', 'click', () => dispatch('verify-replay'));
  bind('button-resonance-demo', 'click', () => dispatch('resonance-demo'));
  bind('button-ambient-motion', 'click', () => dispatch('set-ambient-motion', { enabled: !controller.getState().ambientMotion }));
  bindInput('background-safe-area', 'change', (el) => dispatch('set-background-safe-area', { enabled: el.checked === true }));
  for (const tab of CANVAS_LAB_PRIMARY_TABS) bind(`tab-${tab}`, 'click', () => dispatch('select-primary-tab', { tab }));
  for (const domain of CANVAS_LAB_DETAIL_DOMAINS) bind(`detail-tab-${domain}`, 'click', () => dispatch('select-detail-tab', { domain }));
  bind('detail-frame', 'load', onDetailFrameLoad);
  bind('detail-play', 'click', () => dispatch('detail-play'));
  bind('detail-speed', 'click', () => dispatch('detail-speed'));
  bind('detail-step', 'click', () => dispatch('detail-step'));
  bind('detail-zoom', 'click', () => dispatch('detail-zoom'));
  bindInput('detail-time', 'input', (el) => dispatch('detail-time', { value: Number(el.value) }));
  bind('button-camp', 'click', () => dispatch('open-camp'));
  for (const pet of runtime.pets.PET_CATALOG) {
    bind(`pet-choice-${pet.id}`, 'click', () => {
      if (controller.getState().mode === 'free') dispatch('switch-pet', { petId: pet.id });
      else dispatch('open-pet-collection');
    });
  }
  for (const scene of CANVAS_LAB_SCENES) {
    bind(`scene-choice-${scene.id}`, 'click', () => dispatch('set-scene', { scene: scene.id }));
  }
  for (let level = 1; level <= runtime.challenge.LEVEL_COUNT; level += 1) {
    bind(`level-choice-${level}`, 'click', () => dispatch('choose-level', { level }));
  }
  for (const domain of ['pet-rig', 'cards', 'hints', 'background']) {
    bind(`asset-entry-${domain}`, 'click', () => dispatch('open-assets', { domain }));
  }
  bind('button-skill', 'click', () => dispatch('use-skill'));
  bind('button-reduced-motion', 'click', () => dispatch('set-reduced-motion', {
    reduced: !controller.getState().reducedMotion,
  }));
  bind('button-audio-settings', 'click', () => dispatch('open-audio-settings'));
  bind('button-audio-settings-close', 'click', () => dispatch('close-audio-settings'));
  bind('button-level-select', 'click', () => dispatch('open-level-select'));
  bind('button-level-select-close', 'click', () => dispatch('close-level-select'));
  bind('button-result-retry', 'click', () => dispatch('retry'));
  bind('button-result-next', 'click', () => dispatch('next-level'));
  bind('button-result-camp', 'click', () => dispatch('open-camp'));
  bind('button-pet-collection', 'click', () => dispatch('open-pet-collection'));
  bind('button-pet-collection-close', 'click', () => dispatch('close-pet-collection'));
  bind('button-pet-camp-next', 'click', () => dispatch('camp-next'));
  bindInput('audio-music-enabled', 'change', (el) => dispatch('set-audio-setting', {
    channel: 'music', field: 'enabled', value: el.checked === true,
  }));
  bindInput('audio-music-volume', 'input', (el) => dispatch('set-audio-setting', {
    channel: 'music', field: 'volume', value: Number(el.value),
  }));
  bindInput('audio-sfx-enabled', 'change', (el) => dispatch('set-audio-setting', {
    channel: 'sfx', field: 'enabled', value: el.checked === true,
  }));
  bindInput('audio-sfx-volume', 'input', (el) => dispatch('set-audio-setting', {
    channel: 'sfx', field: 'volume', value: Number(el.value),
  }));

  function bindTabKeyboard(listId, ids, activate) {
    const list = element(listId);
    if (!list) return;
    on(list, 'keydown', (event) => {
      const current = ids.indexOf(event.target?.id);
      if (current < 0) return;
      let next = null;
      if (event.key === 'ArrowRight') next = (current + 1) % ids.length;
      if (event.key === 'ArrowLeft') next = (current + ids.length - 1) % ids.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = ids.length - 1;
      if (next === null) return;
      event.preventDefault?.();
      activate(ids[next], true);
    });
  }
  bindTabKeyboard('primary-tabs', CANVAS_LAB_PRIMARY_TABS.map((tab) => `tab-${tab}`),
    (tab, focus) => setPrimaryTab(tab.replace('tab-', ''), focus));
  bindTabKeyboard('detail-tabs', CANVAS_LAB_DETAIL_DOMAINS.map((domain) => `detail-tab-${domain}`),
    (id, focus) => selectDetailDomain(id.replace('detail-tab-', ''), focus));
  if (typeof doc.addEventListener === 'function') on(doc, 'keydown', onOverlayKeydown);

  // 指针命中：pointer 的 CSS 显示坐标 → canvas.getBoundingClientRect() 换算 →
  // SceneFrame 逻辑坐标（0 ≤ x < frame.width），再走真实 sceneTouchToPoint/
  // cardIdAtPoint → tapCard。CSS 等比缩放（窄屏）与 DPR backing store 都不参与
  // 命中：换算只依赖 rect 尺寸与逻辑尺寸，各轴独立比例（允许非 1:1 缩放）。
  function pointerToLogicalFrame(event) {
    if (event === null || typeof event !== 'object') return null;
    if (typeof canvas.getBoundingClientRect !== 'function') return null;
    const rect = canvas.getBoundingClientRect();
    if (rect === null || typeof rect !== 'object') return null;
    const rectLeft = Number(rect.left);
    const rectTop = Number(rect.top);
    const rectWidth = Number(rect.width);
    const rectHeight = Number(rect.height);
    const clientX = Number(event.clientX);
    const clientY = Number(event.clientY);
    if (![rectLeft, rectTop, rectWidth, rectHeight, clientX, clientY]
      .every((value) => Number.isFinite(value))) return null;
    if (rectWidth <= 0 || rectHeight <= 0) return null;
    const frame = host.frame;
    const logicalWidth = frame !== null && Number.isFinite(frame.width) && frame.width > 0
      ? frame.width : viewport.width;
    const logicalHeight = frame !== null && Number.isFinite(frame.height) && frame.height > 0
      ? frame.height : viewport.height;
    const x = (clientX - rectLeft) * (logicalWidth / rectWidth);
    const y = (clientY - rectTop) * (logicalHeight / rectHeight);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x, y };
  }

  on(canvas, 'pointerdown', (event) => {
    if (destroyed) return;
    const touch = pointerToLogicalFrame(event);
    if (touch === null) return;
    // 真假足迹交互（不强制、不锁牌）：performing 相位点中已落地脚印格 → 该足迹
    // 追踪/排除三态循环；点不中或已揭示 → 正常回落 host.handleTouch（揭示后
    // 点终点卡即真实二翻选择；技能展示期翻牌仍由生产 tapCard 守卫拒绝）。
    if (directionLab !== null) {
      const stableId = directionLabPainter.hitPath(touch, host.frame);
      if (stableId !== null) {
        cycleDirectionLabPath(stableId);
        render();
        return;
      }
    }
    host.handleTouch(touch);
  });

  if (typeof doc.addEventListener === 'function') {
    on(doc, 'visibilitychange', onDocumentVisibility);
  }
  if (typeof win.addEventListener === 'function') {
    on(win, 'resize', () => {
      if (!destroyed) render();
    });
  }

  // ---------- 装配与首帧 ----------
  /** 状态流唯一入口：先按状态渲染，再结算慢放演示的待发首翻（emit 链安全，无重入）。 */
  function onStateChange() {
    render();
    resolveSlowFlipPending();
    resolveResonancePending();
    if (currentView) renderWorkbench(currentView, controller.getState());
  }
  controller.subscribe(onStateChange);
  mountOptionalModules();
  if (primaryTab !== 'game' || doc.visibilityState === 'hidden') syncControllerActivity();
  if (primaryTab === 'details') mountDetailPreview();
  render();

  return {
    getState,
    dispatch,
    subscribe,
    destroy,
    labApi,
    controller,
    host,
    audio,
    runtime,
    version: CANVAS_LAB_APP_VERSION,
    startRecording,
    stopRecording,
    exportRecording,
    verifyReplay,
    setViewport,
    setDpr,
    setMode: (mode) => dispatch('set-mode', { mode }),
    setPrimaryTab: (tab) => dispatch('select-primary-tab', { tab }),
    selectDetailDomain: (domain) => dispatch('select-detail-tab', { domain }),
    resonanceDemo: () => dispatch('resonance-demo'),
    setAmbientMotion: (enabled) => dispatch('set-ambient-motion', { enabled }),
    sceneHosts,
    slowFlipDemo: () => dispatch('slow-flip-demo'),
    switchPet: (petId) => dispatch('switch-pet', { petId }),
    setScene: (scene) => dispatch('set-scene', { scene }),
    togglePause: () => dispatch('toggle-pause'),
    setTimeScale: (value) => dispatch('set-time-scale', { value }),
    get mode() { return controller.mode; },
    get primaryTab() { return primaryTab; },
    get detailDomain() { return detailDomain; },
    get hintPreview() { return hintPreview; },
    get scene() { return controller.scene; },
    get paused() { return controller.paused; },
    get timeScale() { return controller.timeScale; },
    get viewport() { return { ...viewport }; },
    get dpr() { return dpr; },
  };
}

// ---------- 浏览器页面引导（可注入覆盖，供测试/宿主复用） ----------
async function fetchJson(win, file) {
  if (typeof win?.fetch !== 'function') return null;
  try {
    const response = await win.fetch(file);
    if (!response || typeof response.ok !== 'boolean' || !response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

export async function bootCanvasLabPage(overrides = {}) {
  const win = overrides.window ?? (typeof window === 'undefined' ? null : window);
  const doc = overrides.document ?? (typeof document === 'undefined' ? null : document);
  const status = doc?.getElementById?.('app-status') ?? null;
  const fail = (message) => {
    if (status) {
      status.hidden = false;
      status.textContent = message;
    }
    return null;
  };
  if (win === null || doc === null) return fail('bootCanvasLabPage 缺少 window/document。');
  const runtime = overrides.runtime ?? win.CanvasLabProduction ?? null;
  if (runtime === null || typeof runtime.game?.createGameForLevel !== 'function') {
    return fail('缺少真实编译 runtime：请先在本目录运行 node build.mjs --out <本目录> 生成 runtime.js，并通过 http 服务打开本页（file:// 无法加载 ES 模块）。');
  }
  const images = overrides.images ?? win.CanvasLabImages ?? await fetchJson(win, 'images.json') ?? {};
  const audioSources = overrides.audioSources
    ?? win.CanvasLabAudioSources ?? await fetchJson(win, 'audio.json') ?? {};
  if (Object.keys(images).length === 0 || Object.keys(audioSources).length === 0) {
    // 数据缺失不阻塞完整关卡：卡面回退文字符号、音频回退清单路径。
    if (status) {
      status.hidden = false;
      status.textContent = '提示：未找到 images.json / audio.json（运行 node build.mjs --out <本目录> 并经 http 打开可获得完整内嵌数据）。当前卡面将回退文字符号，音频可能不可用。';
    }
  }
  const app = createCanvasLabApp({
    ...overrides,
    document: overrides.document ?? doc,
    window: overrides.window ?? win,
    runtime: overrides.runtime ?? runtime,
    images: overrides.images ?? images,
    audioSources: overrides.audioSources ?? audioSources,
    petRigAssets: overrides.petRigAssets ?? win.CanvasLabPetRig ?? null,
    // 浏览器默认始终进入自由演示（不再因注入 viewport 自动切真实关卡——
    // 旧验收 harness 曾据此把生成页默默切到 real，造成「看不到翻牌」误解）。
    // 真实关卡仍可由用户经顶栏 #mode-select 手动选择；需要 real 的宿主显式传
    // mode:'real' 即可。
    mode: overrides.mode ?? 'free',
  });
  win.CanvasLabApp = app;
  return app;
}

// 浏览器页面自动引导：仅当真实页面 DOM 与 runtime 都在时执行（Node 测试导入不触发）。
const shouldAutoBoot = typeof document !== 'undefined'
  && typeof window !== 'undefined'
  && typeof window.CanvasLabNoAutoBoot !== 'boolean'
  && document.getElementById('stage-canvas') !== null;
if (shouldAutoBoot) {
  void bootCanvasLabPage().catch((error) => {
    const status = document.getElementById('app-status');
    if (status) {
      status.hidden = false;
      status.textContent = `启动失败：${error instanceof Error ? error.message : String(error)}`;
    }
  });
}

export default createCanvasLabApp;






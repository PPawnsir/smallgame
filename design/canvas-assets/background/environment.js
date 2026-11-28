// environment.js — 浮岛动态背景「环境运动」纯计算模块（D 卡）
// 纪律（与 manifest.json 一致，generate.mjs 负责同步）：
//   1. 纯函数：无 Date / Math.random / DOM / 网络 / 文件访问。
//      同 seed + 同 timeMs + 同 viewport → 输出逐字段一致（可复现）。
//   2. reducedMotion=true：t 固定为 0，全部粒子 motion（dx/dy/rotationDelta/
//      opacityDelta/scaleDelta）为 0，渲染端改用 static.svg / static.png。
//   3. 云雾/光斑是低对比粒子（透明度上限见 CONTRAST_RULES）；
//      漂浮叶是高对比粒子：有效透明度 ≥ leafOpacityHighContrast 时，
//      其矩形不得与棋盘/文字安全区相交（带安全区淡出兜底）。
//   4. 全部运动以 sin/cos 环路表达（easing = easeInOutSine），
//      每个粒子的 cycleMs 记录在输出里，t 与 t+cycleMs 状态一致（无缝循环）。
//   5. 禁止整张大 GIF：运动由 Canvas 依据本模块逐帧计算，素材只是分层图集。

export const ENVIRONMENT_SEED = 20261121;

// 安全区（viewport 分数坐标 0..1）：高对比粒子禁入。
export const SAFE_ZONES = {
  board: {
    id: 'board', x: 0.10, y: 0.24, w: 0.80, h: 0.54,
    note: '游戏桌与卡片网格区：允许低对比云雾/光斑掠过，高对比漂浮叶禁入。',
  },
  text: {
    id: 'text', x: 0.06, y: 0.04, w: 0.88, h: 0.15,
    note: 'HUD 文字区（关卡/时间/步数等真实文本）。',
  },
};

// 循环定义（写入 manifest.environment.loops；时长单位 ms）。
export const LOOP_DEFS = [
  { id: 'cloud-drift-a', kind: 'cloud', durationMs: 96000, easing: 'easeInOutSine', amplitude: { x: 0.020, y: 0.006 } },
  { id: 'cloud-drift-b', kind: 'cloud', durationMs: 120000, easing: 'easeInOutSine', amplitude: { x: 0.014, y: 0.005 } },
  { id: 'light-breathe', kind: 'light', durationMs: 9000, easing: 'easeInOutSine', amplitude: { opacity: 0.06, scale: 0.06 } },
  { id: 'leaf-float-a', kind: 'leaf', durationMs: 15000, easing: 'easeInOutSine', amplitude: { path: 0.016, envelope: 0.45 } },
  { id: 'leaf-float-b', kind: 'leaf', durationMs: 18000, easing: 'easeInOutSine', amplitude: { path: 0.014, envelope: 0.45 } },
  { id: 'leaf-float-c', kind: 'leaf', durationMs: 21000, easing: 'easeInOutSine', amplitude: { path: 0.012, envelope: 0.45 } },
];

// 对比度纪律：漂浮叶超过阈值即视为高对比粒子。
export const CONTRAST_RULES = {
  leafOpacityHighContrast: 0.35,
  cloudMaxOpacity: 0.55,
  lightMaxOpacity: 0.26,
  safeZoneFade: { start: 0.0, full: 0.30 },
  note: '云雾 ≤ cloudMaxOpacity、光斑 ≤ lightMaxOpacity（低对比，允许掠过安全区）；漂浮叶有效透明度 ≥ leafOpacityHighContrast 时不得与安全区相交。',
};

export const REDUCED_MOTION_NOTE =
  'reducedMotion=true：t 固定为 0，全部粒子回到基准位，dx/dy/rotationDelta/opacityDelta/scaleDelta 均为 0；渲染端使用 static.svg / static.png 静态合成，不加载任何 GIF。';

const TAU = Math.PI * 2;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fnv1a(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function loopPhase(t, cycleMs) {
  return (((t / cycleMs) % 1) + 1) % 1;
}

// 云配置：分数坐标（fy ∈ 0.02..0.28 天空带）+ 尺寸/透明度（低对比）。
function buildCloudConfigs(seed) {
  const rng = mulberry32(fnv1a('clouds:' + String(seed)));
  const base = [
    { fx: 0.16, fy: 0.055 }, { fx: 0.54, fy: 0.115 },
    { fx: 0.80, fy: 0.045 }, { fx: 0.38, fy: 0.205 },
  ];
  return base.map((p, i) => ({
    id: 'cloud-' + i,
    layerId: i % 2 === 0 ? 'cloud-a' : 'cloud-b',
    loopId: i % 2 === 0 ? 'cloud-drift-a' : 'cloud-drift-b',
    phase: rng() * TAU,
    phaseY: rng() * TAU,
    sizeFraction: 0.34 + rng() * 0.22,
    baseOpacity: 0.40 + rng() * 0.14,
    fx: p.fx, fy: p.fy,
  }));
}

// 光斑配置：金暖色软光，呼吸透明度 ≤ lightMaxOpacity。
function buildLightConfigs(seed) {
  const rng = mulberry32(fnv1a('lights:' + String(seed)));
  const base = [
    { fx: 0.10, fy: 0.30 }, { fx: 0.90, fy: 0.24 }, { fx: 0.50, fy: 0.88 },
  ];
  return base.map((p, i) => ({
    id: 'light-' + i,
    layerId: 'light-spot',
    loopId: 'light-breathe',
    phase: rng() * TAU,
    sizeFraction: 0.30 + rng() * 0.10,
    baseOpacity: 0.16 + rng() * 0.04,
    fx: p.fx, fy: p.fy,
  }));
}

// 漂浮叶配置：基准位只落在侧边/底部边带（不进入棋盘与文字安全区），
// 路径振幅 ≤ 0.016，尺寸 ≤ 0.07×min(viewport)，另叠加安全区淡出兜底。
const LEAF_BANDS = ['left', 'right', 'bottom', 'left', 'right', 'bottom'];

function buildLeafConfigs(seed) {
  const rng = mulberry32(fnv1a('leaves:' + String(seed)));
  const layerIds = ['leaf-a', 'leaf-b', 'leaf-c'];
  const loopIds = ['leaf-float-a', 'leaf-float-b', 'leaf-float-c'];
  return LEAF_BANDS.map((band, i) => {
    let fx; let fy;
    if (band === 'left') { fx = 0.014 + rng() * 0.024; fy = 0.30 + rng() * 0.42; }
    else if (band === 'right') { fx = 0.962 + rng() * 0.024; fy = 0.30 + rng() * 0.42; }
    else { fx = 0.12 + rng() * 0.76; fy = 0.866 + rng() * 0.07; }
    return {
      id: 'leaf-' + i,
      band,
      layerId: layerIds[i % 3],
      loopId: loopIds[i % 3],
      phaseX: rng() * TAU,
      phaseY: rng() * TAU,
      fadePhase: rng() * TAU,
      rot0: rng() * TAU,
      turns: 1 + Math.floor(rng() * 2), // 整圈数 → 循环无缝
      ampX: 0.006 + rng() * 0.010,
      ampY: 0.006 + rng() * 0.010,
      sizeFraction: 0.055 + rng() * 0.015,
      baseOpacity: 0.82 + rng() * 0.13,
      fx, fy,
    };
  });
}

// 粒子矩形（px）。
function leafRect(x, y, sizePx) {
  return { x: x - sizePx / 2, y: y - sizePx / 2, w: sizePx, h: sizePx };
}

// 安全区淡出兜底：与任一安全区的重叠面积占比超过阈值时透明度平滑归零。
function safeOpacityFactor(rect, zones) {
  let factor = 1;
  for (const zone of zones) {
    const ix = Math.max(0, Math.min(rect.x + rect.w, zone.x + zone.w) - Math.max(rect.x, zone.x));
    const iy = Math.max(0, Math.min(rect.y + rect.h, zone.y + zone.h) - Math.max(rect.y, zone.y));
    const overlap = ix > 0 && iy > 0 ? ix * iy : 0;
    const frac = overlap / (rect.w * rect.h);
    const local = 1 - smoothstep(
      CONTRAST_RULES.safeZoneFade.start,
      CONTRAST_RULES.safeZoneFade.full,
      frac,
    );
    if (local < factor) factor = local;
  }
  return factor;
}

function motionOf(dx, dy, rotationDelta, opacityDelta, scaleDelta) {
  return { dx, dy, rotationDelta, opacityDelta, scaleDelta };
}

/**
 * 计算环境状态（纯函数）。
 * @param {object} options
 *   timeMs        时间（ms，≥0；reducedMotion 时忽略）
 *   seed          种子（默认 ENVIRONMENT_SEED）
 *   viewport      { width, height }，默认 390×844
 *   reducedMotion true → t=0，所有运动量为零
 *   safeZones     安全区数组，默认 [SAFE_ZONES.board, SAFE_ZONES.text]
 * @returns 完整状态：clouds / lightSpots / leaves（含 motion 与 cycleMs）。
 */
export function computeEnvironmentState(options = {}) {
  const seed = options.seed ?? ENVIRONMENT_SEED;
  const viewport = options.viewport ?? { width: 390, height: 844 };
  const safeZones = options.safeZones ?? [SAFE_ZONES.board, SAFE_ZONES.text];
  const reducedMotion = options.reducedMotion === true;
  const requested = Number.isFinite(options.timeMs) ? Math.max(0, options.timeMs) : 0;
  const t = reducedMotion ? 0 : requested;
  const w = viewport.width;
  const h = viewport.height;
  const minDim = Math.min(w, h);

  const loopById = {};
  for (const def of LOOP_DEFS) loopById[def.id] = def;

  // —— 云雾漂移（低对比，sin 环路 → 无缝）——
  const clouds = buildCloudConfigs(seed).map((cfg) => {
    const def = loopById[cfg.loopId];
    const sX = Math.sin(TAU * loopPhase(t, def.durationMs) + cfg.phase);
    const sY = Math.sin(TAU * loopPhase(t, def.durationMs) + cfg.phaseY);
    const sX0 = Math.sin(cfg.phase);
    const sY0 = Math.sin(cfg.phaseY);
    const x = cfg.fx * w + def.amplitude.x * w * sX;
    const y = cfg.fy * h + def.amplitude.y * h * sY;
    const x0 = cfg.fx * w + def.amplitude.x * w * sX0;
    const y0 = cfg.fy * h + def.amplitude.y * h * sY0;
    return {
      id: cfg.id, kind: 'cloud', layerId: cfg.layerId, loopId: def.id,
      cycleMs: def.durationMs, x, y, sizePx: cfg.sizeFraction * w,
      scale: 1, opacity: cfg.baseOpacity,
      motion: motionOf(x - x0, y - y0, 0, 0, 0),
    };
  });

  // —— 光斑呼吸（低对比，cos 环路）——
  const lightSpots = buildLightConfigs(seed).map((cfg) => {
    const def = loopById[cfg.loopId];
    const breath = 0.5 - 0.5 * Math.cos(TAU * loopPhase(t, def.durationMs) + cfg.phase);
    const breath0 = 0.5 - 0.5 * Math.cos(cfg.phase);
    const opacity = cfg.baseOpacity + def.amplitude.opacity * breath;
    const scale = 1 + def.amplitude.scale * (breath - 0.5);
    const opacity0 = cfg.baseOpacity + def.amplitude.opacity * breath0;
    const scale0 = 1 + def.amplitude.scale * (breath0 - 0.5);
    return {
      id: cfg.id, kind: 'light', layerId: cfg.layerId, loopId: def.id,
      cycleMs: def.durationMs, x: cfg.fx * w, y: cfg.fy * h,
      sizePx: cfg.sizeFraction * w * scale, scale,
      opacity,
      motion: motionOf(0, 0, 0, opacity - opacity0, scale - scale0),
    };
  });

  // —— 漂浮叶：路径/旋转/透明度包络 + 安全区淡出兜底 ——
  const leaves = buildLeafConfigs(seed).map((cfg) => {
    const def = loopById[cfg.loopId];
    const s = loopPhase(t, def.durationMs);
    const sizePx = cfg.sizeFraction * minDim;
    const x = cfg.fx * w + cfg.ampX * w * Math.sin(TAU * s + cfg.phaseX);
    const y = cfg.fy * h + cfg.ampY * h * Math.sin(TAU * s + cfg.phaseY);
    const rotation = cfg.rot0 + TAU * cfg.turns * s;
    const envelope = 0.55 + 0.45 * (0.5 - 0.5 * Math.cos(TAU * s + cfg.fadePhase));
    const rect = leafRect(x, y, sizePx);
    const factor = safeOpacityFactor(rect, safeZones);
    const opacity = cfg.baseOpacity * envelope * factor;
    const x0 = cfg.fx * w + cfg.ampX * w * Math.sin(cfg.phaseX);
    const y0 = cfg.fy * h + cfg.ampY * h * Math.sin(cfg.phaseY);
    const rotation0 = cfg.rot0;
    const rect0 = leafRect(x0, y0, sizePx);
    const factor0 = safeOpacityFactor(rect0, safeZones);
    const envelope0 = 0.55 + 0.45 * (0.5 - 0.5 * Math.cos(cfg.fadePhase));
    const opacity0 = cfg.baseOpacity * envelope0 * factor0;
    return {
      id: cfg.id, kind: 'leaf', layerId: cfg.layerId, loopId: def.id,
      cycleMs: def.durationMs, x, y, rotation, sizePx, scale: 1,
      opacity, rawOpacity: cfg.baseOpacity * envelope,
      safeFactor: factor, rect,
      motion: motionOf(x - x0, y - y0, rotation - rotation0, opacity - opacity0, 0),
    };
  });

  return {
    seed, timeMs: t, requestedTimeMs: requested, reducedMotion,
    viewport: { width: w, height: h }, safeZones,
    motionActive: !reducedMotion,
    clouds, lightSpots, leaves,
  };
}

// 浏览器预览包（preview-data.js）会剥掉本文件全部 export 行后注入 new Function，
// 因此 MMEnvironment 必须在无 export 环境下可用。
const MMEnvironment = {
  ENVIRONMENT_SEED, SAFE_ZONES, LOOP_DEFS, CONTRAST_RULES, REDUCED_MOTION_NOTE,
  computeEnvironmentState,
};

export default MMEnvironment;

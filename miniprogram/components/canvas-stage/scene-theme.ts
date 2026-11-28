// SceneFrame 的三套可选 scene-theme：只负责背景视觉（晨空/浮岛/林线/星空/营地
// 地标与环境粒子），不触碰棋盘、卡片命中或技能语义。
//
// 富渲染路径（宿主 2D context 具备渐变/路径 API，微信 Canvas 2D 均具备）：
//   渐变天空 + 贝塞尔/弧线多层地标 + 固定种子粒子；环境状态是 timestamp 的纯函数
//   （mulberry32 + fnv1a 固定种子），同一 timestamp 永远得到同一画面；
//   ambientMotion=false 或 reducedMotion 时环境时钟恒为 0，同一渲染源输出静态终态。
//   规则与 design/canvas-assets/background/environment.js 同源（seed / 安全区 /
//   循环 easeInOutSine / 对比度上限），常量是渲染层契约镜像而非运行时读取
//   （与 scene-frame 的 SCENE_CARD_FLIP_DURATION_MS 镜像 motion.js 同款纪律）。
// 降级路径（宿主缺渐变/路径 API）：沿用旧版 silhouette 简笔渲染，保证任何宿主
//   都有稳定背景（指令序列与旧实现逐位一致）。
//
// 棋盘/文字安全区：富路径在环境绘制完成后叠加稳定对比底板（不随时间变化的
// 半透明渐变板），背景不抢卡片；高对比粒子另叠加安全区淡出兜底。

import type { SceneFrame } from './scene-frame';
import type { Scene2DContext } from './renderer';

export type SceneThemeId = 'floating-island' | 'mint-forest' | 'starry-camp';

export const SCENE_THEME_IDS: readonly SceneThemeId[] = [
  'floating-island',
  'mint-forest',
  'starry-camp',
];

/** scene 输入归一化：未声明或未知值 → null（null = 既有 #edf5ed 渲染路径）。 */
export function normalizeSceneTheme(value: string | null | undefined): SceneThemeId | null {
  if (value === null || value === undefined || value === '') return null;
  return (SCENE_THEME_IDS as readonly string[]).includes(value) ? (value as SceneThemeId) : null;
}

// ===== 与 environment.js 同源的契约常量（渲染层镜像，运行时不读 design 目录） =====

/** 环境种子：与 design/canvas-assets/background/environment.js ENVIRONMENT_SEED 一致。 */
export const SCENE_AMBIENT_SEED = 20261121;

/** 安全区（viewport 分数坐标 0..1）：高对比粒子禁入，底板保证棋盘/文字对比。 */
export interface SceneSafeZone {
  readonly id: 'board' | 'text';
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export const SCENE_SAFE_ZONES: readonly SceneSafeZone[] = [
  { id: 'board', x: 0.10, y: 0.24, w: 0.80, h: 0.54 },
  { id: 'text', x: 0.06, y: 0.04, w: 0.88, h: 0.15 },
];

/** 对比度纪律：与 environment.js CONTRAST_RULES 同源。 */
export const SCENE_CONTRAST_RULES = {
  /** 超过该透明度即视为高对比粒子：不得与安全区相交（带淡出兜底）。 */
  highContrastOpacity: 0.35,
  /** 云雾/烟等低对比粒子的透明度上限。 */
  cloudMaxOpacity: 0.55,
  /** 光尘/萤火等发光粒子的透明度上限。 */
  lightMaxOpacity: 0.26,
  /** 安全区淡出兜底：重叠面积占比从 start 到 full 平滑归零。 */
  safeZoneFade: { start: 0.0, full: 0.30 },
} as const;

/**
 * 环境循环时长（ms，easeInOutSine 正弦环路）：cloud/light/leaf 与 environment.js
 * LOOP_DEFS 逐条一致；其余主题循环沿用同款无缝环路纪律。
 */
export const SCENE_LOOP_MS = {
  cloudDriftA: 96000,
  cloudDriftB: 120000,
  lightBreathe: 9000,
  leafFloatA: 15000,
  leafFloatB: 18000,
  leafFloatC: 21000,
  mistDrift: 34000,
  canopySway: 16000,
  fireflyBlink: 4200,
  starTwinkle: 2600,
  emberRise: 3600,
  smokeRise: 9000,
  flameFlicker: 1100,
  glowPulse: 1300,
  islandBob: 15000,
} as const;

// ===== 环境粒子纯计算（timestamp 的纯函数，固定种子可复现） =====

export type SceneAmbientKind =
  | 'cloud'
  | 'mist'
  | 'light'
  | 'leaf'
  | 'star'
  | 'firefly'
  | 'ember'
  | 'smoke';

export interface SceneAmbientRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface SceneAmbientElement {
  readonly id: string;
  readonly kind: SceneAmbientKind;
  /** 绘制层（升序）：10 光效 / 20 云 / 30 雾 / 50 烟 / 55 余烬 / 60 叶 / 70 前景叶。 */
  readonly layer: number;
  readonly x: number;
  readonly y: number;
  readonly sizePx: number;
  readonly rotation: number;
  readonly opacity: number;
  readonly cycleMs: number;
  readonly rect: SceneAmbientRect;
  /** 相对 t=0 基准位的运动量（reducedMotion / 静态时恒为 0）。 */
  readonly motion: {
    readonly dx: number;
    readonly dy: number;
    readonly rotationDelta: number;
    readonly opacityDelta: number;
  };
}

export interface SceneAmbientState {
  readonly theme: SceneThemeId;
  readonly seed: number;
  readonly timeMs: number;
  readonly motionActive: boolean;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly elements: readonly SceneAmbientElement[];
}

export interface SceneAmbientOptions {
  readonly timeMs?: number;
  readonly viewport?: { width: number; height: number };
  readonly reducedMotion?: boolean;
  readonly seed?: number;
}

/** 与 environment.js 同款 PRNG（mulberry32 + fnv1a 标签散列）。 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function next(): number {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fnv1a(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const TAU = Math.PI * 2;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function loopPhase(t: number, cycleMs: number): number {
  return (((t / cycleMs) % 1) + 1) % 1;
}

/** 安全区淡出兜底：重叠面积占比超阈值时透明度平滑归零（高对比粒子专用）。
 * rect 与 zones 均为同一视口的 px 坐标。 */
function safeOpacityFactor(rect: SceneAmbientRect, zones: readonly SceneAmbientRect[]): number {
  let factor = 1;
  for (const zone of zones) {
    const ix = Math.max(0, Math.min(rect.x + rect.w, zone.x + zone.w) - Math.max(rect.x, zone.x));
    const iy = Math.max(0, Math.min(rect.y + rect.h, zone.y + zone.h) - Math.max(rect.y, zone.y));
    const overlap = ix > 0 && iy > 0 ? ix * iy : 0;
    const frac = overlap / (rect.w * rect.h);
    const local = 1 - smoothstep(
      SCENE_CONTRAST_RULES.safeZoneFade.start,
      SCENE_CONTRAST_RULES.safeZoneFade.full,
      frac,
    );
    if (local < factor) factor = local;
  }
  return factor;
}

// ===== 粒子配置（视口无关的分数参数；同种子 → 同配置 → 同状态） =====

interface ElementCfg {
  readonly id: string;
  readonly kind: SceneAmbientKind;
  readonly layer: number;
  /** 基准位（viewport 分数）。 */
  readonly fx: number;
  readonly fy: number;
  /** 尺寸分数：sizeBase 决定乘 w 还是乘 min(w,h)。 */
  readonly sizeFraction: number;
  readonly sizeBase: 'width' | 'minDim';
  /** 水平/垂直位移振幅（分数；rise 粒子的 ampX 用作上升摆动幅度）。 */
  readonly ampX: number;
  readonly ampY: number;
  /** 上升高度（h 分数；> 0 表示 ember/smoke 类上升粒子）。 */
  readonly riseFraction: number;
  readonly phaseX: number;
  readonly phaseY: number;
  readonly fadePhase: number;
  /** 初始旋转（rad）。 */
  readonly rot0: number;
  /** 每循环整圈数（leaf 自旋 / rise 摆动），保证无缝循环。 */
  readonly turns: number;
  readonly cycleMs: number;
  /** 基准透明度。 */
  readonly baseOpacity: number;
  /** 呼吸幅度（star/light/firefly：base + amp·breath）。 */
  readonly opacityAmp: number;
  /** 包络深度（leaf/ember/smoke：opacity ×（env + (1-env)·cos 包络)）。 */
  readonly envelope: number;
  /** 碰撞矩形形状。 */
  readonly rectShape: 'square' | 'wide' | 'band';
}

const LEAF_BANDS: readonly ('left' | 'right' | 'bottom')[] = [
  'left', 'right', 'bottom', 'left', 'right', 'bottom',
];

/** 浮岛晨光：4 云（云雾漂移，与 environment.js 同款双循环）+ 7 光尘（呼吸）
 * + 6 漂浮叶（侧边/底带，禁入安全区）。 */
function floatingElementCfgs(seed: number): ElementCfg[] {
  const rng = mulberry32(fnv1a('scene:floating-island:' + seed));
  const cfgs: ElementCfg[] = [];
  const cloudBase = [
    { fx: 0.16, fy: 0.055 },
    { fx: 0.54, fy: 0.115 },
    { fx: 0.80, fy: 0.045 },
    { fx: 0.38, fy: 0.205 },
  ];
  cloudBase.forEach((base, i) => {
    const driftA = i % 2 === 0;
    cfgs.push({
      id: 'cloud-' + i,
      kind: 'cloud',
      layer: 20,
      fx: base.fx,
      fy: base.fy,
      sizeFraction: 0.30 + rng() * 0.20,
      sizeBase: 'width',
      ampX: driftA ? 0.020 : 0.014,
      ampY: driftA ? 0.006 : 0.005,
      riseFraction: 0,
      phaseX: rng() * TAU,
      phaseY: rng() * TAU,
      fadePhase: 0,
      rot0: 0,
      turns: 0,
      cycleMs: driftA ? SCENE_LOOP_MS.cloudDriftA : SCENE_LOOP_MS.cloudDriftB,
      baseOpacity: 0.40 + rng() * 0.14,
      opacityAmp: 0,
      envelope: 0,
      rectShape: 'wide',
    });
  });
  for (let i = 0; i < 7; i += 1) {
    cfgs.push({
      id: 'dust-' + i,
      kind: 'light',
      layer: 40,
      fx: 0.06 + rng() * 0.88,
      fy: 0.06 + rng() * 0.50,
      sizeFraction: 0.004 + rng() * 0.005,
      sizeBase: 'minDim',
      ampX: 0.003,
      ampY: 0.002,
      riseFraction: 0,
      phaseX: rng() * TAU,
      phaseY: rng() * TAU,
      fadePhase: rng() * TAU,
      rot0: 0,
      turns: 0,
      cycleMs: SCENE_LOOP_MS.lightBreathe,
      baseOpacity: 0.14 + rng() * 0.05,
      opacityAmp: 0.06,
      envelope: 0,
      rectShape: 'square',
    });
  }
  LEAF_BANDS.forEach((band, i) => {
    let fx: number;
    let fy: number;
    if (band === 'left') { fx = 0.014 + rng() * 0.024; fy = 0.30 + rng() * 0.42; }
    else if (band === 'right') { fx = 0.962 + rng() * 0.024; fy = 0.30 + rng() * 0.42; }
    else { fx = 0.12 + rng() * 0.76; fy = 0.866 + rng() * 0.07; }
    const cycleMs = [SCENE_LOOP_MS.leafFloatA, SCENE_LOOP_MS.leafFloatB, SCENE_LOOP_MS.leafFloatC][i % 3];
    cfgs.push({
      id: 'leaf-' + i,
      kind: 'leaf',
      layer: 60,
      fx,
      fy,
      sizeFraction: 0.055 + rng() * 0.015,
      sizeBase: 'minDim',
      ampX: 0.006 + rng() * 0.010,
      ampY: 0.006 + rng() * 0.010,
      riseFraction: 0,
      phaseX: rng() * TAU,
      phaseY: rng() * TAU,
      fadePhase: rng() * TAU,
      rot0: rng() * TAU,
      turns: 1 + Math.floor(rng() * 2),
      cycleMs,
      baseOpacity: 0.82 + rng() * 0.13,
      opacityAmp: 0,
      envelope: 0.55,
      rectShape: 'square',
    });
  });
  return cfgs;
}

/** 薄荷林地：2 透光光带 + 3 雾带（低对比漂移）+ 8 萤火（呼吸明灭）
 * + 4 前景叶（侧边/底带，禁入安全区）。 */
function mintElementCfgs(seed: number): ElementCfg[] {
  const rng = mulberry32(fnv1a('scene:mint-forest:' + seed));
  const cfgs: ElementCfg[] = [];
  const shaftBase = [
    { fx: 0.24, fy: 0.05 },
    { fx: 0.55, fy: 0.03 },
  ];
  shaftBase.forEach((base, i) => {
    cfgs.push({
      id: 'shaft-' + i,
      kind: 'light',
      layer: 10,
      fx: base.fx,
      fy: base.fy,
      sizeFraction: 0.30 + rng() * 0.06,
      sizeBase: 'width',
      ampX: 0,
      ampY: 0,
      riseFraction: 0,
      phaseX: 0,
      phaseY: 0,
      fadePhase: rng() * TAU,
      rot0: 0,
      turns: 0,
      cycleMs: SCENE_LOOP_MS.lightBreathe,
      baseOpacity: 0.12 + rng() * 0.04,
      opacityAmp: 0.06,
      envelope: 0,
      rectShape: 'band',
    });
  });
  const mistBase = [
    { fx: 0.50, fy: 0.135 },
    { fx: 0.42, fy: 0.315 },
    { fx: 0.58, fy: 0.545 },
  ];
  mistBase.forEach((base, i) => {
    cfgs.push({
      id: 'mist-' + i,
      kind: 'mist',
      layer: 30,
      fx: base.fx,
      fy: base.fy,
      sizeFraction: 0.74 + rng() * 0.18,
      sizeBase: 'width',
      ampX: 0.018 + rng() * 0.008,
      ampY: 0.004,
      riseFraction: 0,
      phaseX: rng() * TAU,
      phaseY: rng() * TAU,
      fadePhase: 0,
      rot0: 0,
      turns: 0,
      cycleMs: SCENE_LOOP_MS.mistDrift,
      baseOpacity: 0.20 + rng() * 0.08,
      opacityAmp: 0,
      envelope: 0,
      rectShape: 'band',
    });
  });
  for (let i = 0; i < 8; i += 1) {
    cfgs.push({
      id: 'firefly-' + i,
      kind: 'firefly',
      layer: 50,
      fx: 0.08 + rng() * 0.84,
      fy: 0.16 + rng() * 0.46,
      sizeFraction: 0.006 + rng() * 0.004,
      sizeBase: 'minDim',
      ampX: 0.004,
      ampY: 0.003,
      riseFraction: 0,
      phaseX: rng() * TAU,
      phaseY: rng() * TAU,
      fadePhase: rng() * TAU,
      rot0: 0,
      turns: 0,
      cycleMs: SCENE_LOOP_MS.fireflyBlink,
      baseOpacity: 0.05 + rng() * 0.06,
      opacityAmp: 0.15,
      envelope: 0,
      rectShape: 'square',
    });
  }
  const fgBands: readonly ('left' | 'right' | 'bottom')[] = ['left', 'right', 'bottom', 'bottom'];
  fgBands.forEach((band, i) => {
    let fx: number;
    let fy: number;
    // 边带 + 振幅 + 半尺寸的包络保证不进棋盘/文字安全区（淡出仅为兜底）。
    if (band === 'left') { fx = 0.018 + rng() * 0.014; fy = 0.32 + rng() * 0.30; }
    else if (band === 'right') { fx = 0.965 + rng() * 0.015; fy = 0.34 + rng() * 0.26; }
    else { fx = 0.16 + rng() * 0.68; fy = 0.89 + rng() * 0.05; }
    cfgs.push({
      id: 'fg-leaf-' + i,
      kind: 'leaf',
      layer: 70,
      fx,
      fy,
      sizeFraction: 0.07 + rng() * 0.02,
      sizeBase: 'minDim',
      ampX: 0.008,
      ampY: 0.005,
      riseFraction: 0,
      phaseX: rng() * TAU,
      phaseY: rng() * TAU,
      fadePhase: rng() * TAU,
      rot0: rng() * TAU,
      turns: 1,
      cycleMs: SCENE_LOOP_MS.leafFloatB + i * 1500,
      baseOpacity: 0.55 + rng() * 0.15,
      opacityAmp: 0,
      envelope: 0.6,
      rectShape: 'square',
    });
  });
  return cfgs;
}

/** 星夜营地：42 星点（含星带富集区，呼吸明灭，星点视作低对比天幕纹理，
 * 透明度 ≤ cloudMaxOpacity）+ 3 轻烟（上升）+ 6 火星（上升，顶点不越棋盘
 * 安全区底边）。 */
function starryElementCfgs(seed: number): ElementCfg[] {
  const rng = mulberry32(fnv1a('scene:starry-camp:' + seed));
  const cfgs: ElementCfg[] = [];
  // 星带（对角富集带）：沿 fy = 0.24 + 0.16·(0.9−fx) 的带状散布 + 全天上散布。
  const starCount = 42;
  for (let i = 0; i < starCount; i += 1) {
    const inBand = i % 5 < 3;
    const fx = 0.03 + rng() * 0.94;
    const bandY = 0.24 + 0.16 * (0.9 - fx) + (rng() - 0.5) * 0.10;
    const fy = inBand ? Math.min(0.58, Math.max(0.20, bandY)) : 0.20 + rng() * 0.40;
    cfgs.push({
      id: 'star-' + i,
      kind: 'star',
      layer: 5,
      fx,
      fy,
      sizeFraction: 0.0022 + rng() * 0.0035,
      sizeBase: 'minDim',
      ampX: 0,
      ampY: 0,
      riseFraction: 0,
      phaseX: 0,
      phaseY: 0,
      fadePhase: rng() * TAU,
      rot0: 0,
      turns: 0,
      cycleMs: SCENE_LOOP_MS.starTwinkle,
      baseOpacity: 0.28 + rng() * 0.18,
      opacityAmp: 0.09,
      envelope: 0,
      rectShape: 'square',
    });
  }
  for (let i = 0; i < 6; i += 1) {
    cfgs.push({
      id: 'ember-' + i,
      kind: 'ember',
      layer: 55,
      fx: 0.52 + (rng() - 0.5) * 0.05,
      fy: 0.945 - rng() * 0.012,
      sizeFraction: 0.0028 + rng() * 0.0022,
      sizeBase: 'minDim',
      ampX: 0.010,
      ampY: 0,
      riseFraction: 0.15,
      phaseX: rng() * TAU,
      phaseY: 0,
      fadePhase: rng() * TAU,
      rot0: 0,
      turns: 2,
      cycleMs: SCENE_LOOP_MS.emberRise + i * 400,
      baseOpacity: 0.78 + rng() * 0.15,
      opacityAmp: 0,
      envelope: 0.15,
      rectShape: 'square',
    });
  }
  for (let i = 0; i < 3; i += 1) {
    cfgs.push({
      id: 'smoke-' + i,
      kind: 'smoke',
      layer: 50,
      fx: 0.52 + (rng() - 0.5) * 0.03,
      fy: 0.90 - rng() * 0.02,
      sizeFraction: 0.05 + rng() * 0.03,
      sizeBase: 'width',
      ampX: 0.008,
      ampY: 0,
      riseFraction: 0.16,
      phaseX: rng() * TAU,
      phaseY: 0,
      fadePhase: rng() * TAU,
      rot0: 0,
      turns: 1,
      cycleMs: SCENE_LOOP_MS.smokeRise + i * 2200,
      baseOpacity: 0.16 + rng() * 0.05,
      opacityAmp: 0,
      envelope: 0.35,
      rectShape: 'square',
    });
  }
  return cfgs;
}

const THEME_ELEMENT_CFGS: Record<SceneThemeId, (seed: number) => ElementCfg[]> = {
  'floating-island': floatingElementCfgs,
  'mint-forest': mintElementCfgs,
  'starry-camp': starryElementCfgs,
};

interface ElementSample {
  readonly x: number;
  readonly y: number;
  readonly rotation: number;
  readonly opacity: number;
  readonly sizePx: number;
  readonly rect: SceneAmbientRect;
}

function elementRect(
  cfg: ElementCfg,
  x: number,
  y: number,
  sizePx: number,
  h: number,
): SceneAmbientRect {
  if (cfg.rectShape === 'wide') {
    return { x: x - sizePx / 2, y: y - sizePx * 0.2, w: sizePx, h: sizePx * 0.4 };
  }
  if (cfg.rectShape === 'band') {
    return { x: x - sizePx / 2, y: y - h * 0.03, w: sizePx, h: h * 0.06 };
  }
  return { x: x - sizePx / 2, y: y - sizePx / 2, w: sizePx, h: sizePx };
}

/** 单粒子在时刻 t 的采样（纯函数；t=0 即静态基准位/静态终态）。 */
function sampleElement(cfg: ElementCfg, t: number, w: number, h: number, minDim: number): ElementSample {
  const s = loopPhase(t, cfg.cycleMs);
  const sizePx = cfg.sizeBase === 'width' ? cfg.sizeFraction * w : cfg.sizeFraction * minDim;
  let x: number;
  let y: number;
  let rotation: number;
  let opacity: number;
  if (cfg.riseFraction > 0) {
    // 上升粒子（火星/轻烟）：y 沿上升高度线性爬升，x 正弦摆动整圈数（无缝），
    // 透明度随高度衰减（包络深度 → 顶端归零，视觉无跳变）。
    x = cfg.fx * w + cfg.ampX * w * Math.sin(TAU * cfg.turns * s + cfg.phaseX);
    y = cfg.fy * h - cfg.riseFraction * h * s;
    rotation = 0;
    const fade = 1 - s;
    opacity = cfg.baseOpacity * (cfg.envelope + (1 - cfg.envelope) * fade);
  } else {
    x = cfg.fx * w + cfg.ampX * w * Math.sin(TAU * s + cfg.phaseX);
    y = cfg.fy * h + cfg.ampY * h * Math.sin(TAU * s + cfg.phaseY);
    rotation = cfg.rot0 + TAU * cfg.turns * s;
    let local = cfg.baseOpacity;
    if (cfg.opacityAmp > 0) {
      local += cfg.opacityAmp * (0.5 - 0.5 * Math.cos(TAU * s + cfg.fadePhase));
    }
    if (cfg.envelope > 0) {
      local *= cfg.envelope + (1 - cfg.envelope) * (0.5 - 0.5 * Math.cos(TAU * s + cfg.fadePhase));
    }
    opacity = local;
  }
  const rect = elementRect(cfg, x, y, sizePx, h);
  // 高对比运动粒子（漂浮叶/火星，environment.js 漂浮叶同款规则）叠加安全区淡出兜底；
  // 云雾/光尘/星点等低对比或静态天幕元素可掠过安全区（对比度上限已保证不抢读）。
  if ((cfg.kind === 'leaf' || cfg.kind === 'ember') && opacity > SCENE_CONTRAST_RULES.highContrastOpacity) {
    opacity *= safeOpacityFactor(rect, pxSafeZones(w, h));
  }
  return { x, y, rotation, opacity, sizePx, rect };
}

function pxSafeZones(w: number, h: number): SceneAmbientRect[] {
  return SCENE_SAFE_ZONES.map((zone) => ({
    x: zone.x * w,
    y: zone.y * h,
    w: zone.w * w,
    h: zone.h * h,
  }));
}

/**
 * 计算某主题的环境粒子状态（纯函数，无 Date/Math.random/DOM）。
 * 同 seed + 同 timeMs + 同 viewport → 输出逐字段一致；reducedMotion 时 t=0 且
 * 全部运动量为 0（静态终态与动态 t=0 同源）。
 */
export function computeSceneAmbient(
  theme: SceneThemeId,
  options: SceneAmbientOptions = {},
): SceneAmbientState {
  const seed = options.seed ?? SCENE_AMBIENT_SEED;
  const viewport = options.viewport ?? { width: 390, height: 844 };
  const reducedMotion = options.reducedMotion === true;
  const requested = options.timeMs !== undefined && Number.isFinite(options.timeMs)
    ? Math.max(0, options.timeMs)
    : 0;
  const t = reducedMotion ? 0 : requested;
  const w = viewport.width;
  const h = viewport.height;
  const minDim = Math.min(w, h);
  const elements = THEME_ELEMENT_CFGS[theme](seed).map((cfg) => {
    const now = sampleElement(cfg, t, w, h, minDim);
    const base = sampleElement(cfg, 0, w, h, minDim);
    return {
      id: cfg.id,
      kind: cfg.kind,
      layer: cfg.layer,
      x: now.x,
      y: now.y,
      sizePx: now.sizePx,
      rotation: now.rotation,
      opacity: now.opacity,
      cycleMs: cfg.cycleMs,
      rect: now.rect,
      motion: {
        dx: now.x - base.x,
        dy: now.y - base.y,
        rotationDelta: now.rotation - base.rotation,
        opacityDelta: now.opacity - base.opacity,
      },
    };
  });
  return {
    theme,
    seed,
    timeMs: t,
    motionActive: !reducedMotion,
    viewport: { width: w, height: h },
    elements,
  };
}

// ===== 环境动效时钟与富渲染绘图工具 =====

/**
 * 环境动效时钟：只有用户显式 ambientMotion=true 且非 reducedMotion 才使用真实 timestamp；
 * 否则恒为 0（静态主题——任何 timestamp 渲染结果完全一致，与动态 t=0 同源）。
 */
function ambientClockMs(frame: SceneFrame): number {
  if (frame.ambientMotion !== true || frame.reducedMotion === true) return 0;
  return Number.isFinite(frame.timestamp) ? frame.timestamp : 0;
}

/** 小数部分（确定性伪随机的备用散布来源）。 */
function frac(value: number): number {
  return value - Math.floor(value);
}

function rgbaFromHex(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** 纵向渐变满幅填充（天空/地面）。 */
function paintVerticalGradient(
  context: Scene2DContext,
  w: number,
  top: number,
  bottom: number,
  stops: readonly (readonly [number, string])[],
): void {
  const grad = context.createLinearGradient(0, top, 0, bottom);
  for (const [offset, color] of stops) grad.addColorStop(offset, color);
  context.fillStyle = grad;
  context.fillRect(0, top, w, bottom - top);
}

/** 径向柔光（太阳/月亮/篝火光晕/萤火光斑）。 */
function paintGlow(
  context: Scene2DContext,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  alpha: number,
): void {
  const grad = context.createRadialGradient(cx, cy, 0, cx, cy, radius);
  grad.addColorStop(0, rgbaFromHex(color, alpha));
  grad.addColorStop(1, rgbaFromHex(color, 0));
  context.fillStyle = grad;
  context.beginPath();
  context.arc(cx, cy, radius, 0, TAU);
  context.closePath();
  context.fill();
}

/** 多圆并集单次填充（云朵/林冠团：单一 fill → 并集透明度均匀，无叠加深化）。 */
function fillPuffUnion(
  context: Scene2DContext,
  puffs: readonly (readonly [number, number, number])[],
  color: string,
  alpha: number,
): void {
  context.fillStyle = rgbaFromHex(color, alpha);
  context.beginPath();
  for (const [cx, cy, r] of puffs) {
    context.moveTo(cx + r, cy);
    context.arc(cx, cy, r, 0, TAU);
  }
  context.fill();
}

/** 拉伸并集填充（雾带/烟团：scale 拉伸后的圆并集）。 */
function fillStretchedPuffs(
  context: Scene2DContext,
  cx: number,
  cy: number,
  scaleX: number,
  scaleY: number,
  puffs: readonly (readonly [number, number, number])[],
  color: string,
  alpha: number,
): void {
  context.save();
  context.translate(cx, cy);
  context.scale(scaleX, scaleY);
  context.fillStyle = rgbaFromHex(color, alpha);
  context.beginPath();
  for (const [px, py, r] of puffs) {
    context.moveTo(px + r, py);
    context.arc(px, py, r, 0, TAU);
  }
  context.fill();
  context.restore();
}

/** 贝塞尔叶片（含叶脉）：绕 (x,y) 旋转 size×size 的叶形。 */
function fillLeaf(
  context: Scene2DContext,
  x: number,
  y: number,
  size: number,
  rotation: number,
  bodyColor: string,
  veinColor: string,
  alpha: number,
): void {
  context.save();
  context.translate(x, y);
  context.rotate(rotation);
  context.globalAlpha = alpha;
  const s = size / 2;
  context.fillStyle = bodyColor;
  context.beginPath();
  context.moveTo(0, -s);
  context.bezierCurveTo(s * 0.74, -s * 0.52, s * 0.74, s * 0.55, 0, s);
  context.bezierCurveTo(-s * 0.74, s * 0.55, -s * 0.74, -s * 0.52, 0, -s);
  context.closePath();
  context.fill();
  context.strokeStyle = veinColor;
  context.lineWidth = Math.max(0.6, size * 0.05);
  context.beginPath();
  context.moveTo(0, -s * 0.78);
  context.quadraticCurveTo(s * 0.14, 0, 0, s * 0.78);
  context.stroke();
  context.restore();
}

// ===== 浮岛晨光：晨空渐变、太阳光晕、三层浮岛、云带、光尘、漂浮叶 =====

interface IslandPalette {
  readonly grass: string;
  readonly grassLight: string;
  readonly grassDeep: string;
  readonly rock: string;
  readonly rockLight: string;
  readonly rockDeep: string;
  readonly leaf: string;
}

const FLOATING_PALETTES: readonly IslandPalette[] = [
  // 远（大气透视：最浅）
  { grass: '#b7d9c0', grassLight: '#d3ecdd', grassDeep: '#9cc4ac', rock: '#cfc0da', rockLight: '#e0d6e8', rockDeep: '#b3a3c4', leaf: '#a8cdb6' },
  // 中
  { grass: '#8fc9a4', grassLight: '#a9dbbc', grassDeep: '#6faf8a', rock: '#b39a8b', rockLight: '#cab4a6', rockDeep: '#8f776b', leaf: '#7cc49c' },
  // 近（最饱和）
  { grass: '#6db887', grassLight: '#8fce9c', grassDeep: '#4f9a6c', rock: '#8d6e5c', rockLight: '#a5897a', rockDeep: '#6b5245', leaf: '#5fae85' },
];

/** 云朵并集形状（相对 sizePx 的 [dx, dy, r] 表）。 */
const CLOUD_PUFFS: readonly (readonly [number, number, number])[] = [
  [-0.30, 0.10, 0.20],
  [0.02, -0.06, 0.26],
  [0.28, 0.04, 0.20],
  [-0.10, 0.12, 0.18],
  [0.14, 0.13, 0.17],
];

function drawCloudElement(
  context: Scene2DContext,
  x: number,
  y: number,
  sizePx: number,
  opacity: number,
): void {
  context.globalAlpha = opacity;
  fillPuffUnion(
    context,
    CLOUD_PUFFS.map(([dx, dy, r]) => [x + dx * sizePx, y + dy * sizePx, r * sizePx] as const),
    '#ffffff',
    1,
  );
  context.globalAlpha = 1;
}

/**
 * 单座浮岛：草穹顶（双层）+ 倒锥岩底（渐变）+ 右侧暗面 + 垂落藤蔓与叶尖。
 * 近岛额外带一棵小树。bob 为环境轻浮沉位移（islandBob 循环）。
 */
function drawFloatingIsland(
  context: Scene2DContext,
  cx: number,
  baseY: number,
  rx: number,
  palette: IslandPalette,
  bob: number,
  withTree: boolean,
): void {
  const y = baseY + bob;
  // —— 倒锥岩底（垂直渐变 + 贝塞尔折线）——
  const rockGrad = context.createLinearGradient(0, y, 0, y + rx * 1.4);
  rockGrad.addColorStop(0, palette.rockLight);
  rockGrad.addColorStop(0.5, palette.rock);
  rockGrad.addColorStop(1, palette.rockDeep);
  context.fillStyle = rockGrad;
  context.beginPath();
  context.moveTo(cx - rx, y + rx * 0.1);
  context.bezierCurveTo(cx - rx * 0.72, y + rx * 0.55, cx - rx * 0.44, y + rx * 0.92, cx - rx * 0.16, y + rx * 1.18);
  context.bezierCurveTo(cx - rx * 0.06, y + rx * 1.29, cx + rx * 0.02, y + rx * 1.35, cx + rx * 0.08, y + rx * 1.35);
  context.bezierCurveTo(cx + rx * 0.24, y + rx * 1.12, cx + rx * 0.5, y + rx * 0.8, cx + rx * 0.78, y + rx * 0.5);
  context.bezierCurveTo(cx + rx * 0.9, y + rx * 0.34, cx + rx, y + rx * 0.22, cx + rx, y + rx * 0.1);
  context.closePath();
  context.fill();
  // 右侧暗面（体积感）
  context.fillStyle = rgbaFromHex(palette.rockDeep, 0.32);
  context.beginPath();
  context.moveTo(cx + rx * 0.08, y + rx * 1.35);
  context.bezierCurveTo(cx + rx * 0.24, y + rx * 1.12, cx + rx * 0.5, y + rx * 0.8, cx + rx * 0.78, y + rx * 0.5);
  context.bezierCurveTo(cx + rx * 0.9, y + rx * 0.34, cx + rx, y + rx * 0.22, cx + rx, y + rx * 0.1);
  context.lineTo(cx + rx * 0.46, y + rx * 0.1);
  context.bezierCurveTo(cx + rx * 0.4, y + rx * 0.5, cx + rx * 0.26, y + rx * 0.9, cx + rx * 0.08, y + rx * 1.35);
  context.closePath();
  context.fill();
  // —— 草穹顶（双层贝塞尔拱）——
  const grassGrad = context.createLinearGradient(0, y - rx * 0.55, 0, y + rx * 0.06);
  grassGrad.addColorStop(0, palette.grassLight);
  grassGrad.addColorStop(1, palette.grass);
  context.fillStyle = grassGrad;
  context.beginPath();
  context.moveTo(cx - rx, y);
  context.bezierCurveTo(cx - rx * 0.85, y - rx * 0.34, cx - rx * 0.38, y - rx * 0.52, cx, y - rx * 0.5);
  context.bezierCurveTo(cx + rx * 0.55, y - rx * 0.48, cx + rx * 0.9, y - rx * 0.3, cx + rx, y);
  context.closePath();
  context.fill();
  context.fillStyle = rgbaFromHex(palette.grassLight, 0.5);
  context.beginPath();
  context.moveTo(cx - rx * 0.72, y - rx * 0.02);
  context.bezierCurveTo(cx - rx * 0.6, y - rx * 0.3, cx - rx * 0.2, y - rx * 0.42, cx + rx * 0.1, y - rx * 0.4);
  context.bezierCurveTo(cx - rx * 0.16, y - rx * 0.2, cx - rx * 0.4, y - rx * 0.08, cx - rx * 0.72, y - rx * 0.02);
  context.closePath();
  context.fill();
  // —— 垂落藤蔓（贝塞尔悬垂 + 叶尖圆点）——
  context.strokeStyle = palette.grassDeep;
  context.lineWidth = Math.max(1, rx * 0.045);
  const vines: readonly (readonly [number, number, number, number, number, number])[] = [
    [cx - rx * 0.38, y + rx * 0.22, cx - rx * 0.52, y + rx * 0.58, cx - rx * 0.4, y + rx * 0.92],
    [cx + rx * 0.3, y + rx * 0.3, cx + rx * 0.42, y + rx * 0.6, cx + rx * 0.32, y + rx * 0.88],
  ];
  for (const [x0, y0, c1x, c1y, x1, y1] of vines) {
    context.beginPath();
    context.moveTo(x0, y0);
    context.bezierCurveTo(c1x, c1y, c1x, c1y, x1, y1);
    context.stroke();
    context.fillStyle = palette.leaf;
    context.beginPath();
    context.arc(x1, y1 + rx * 0.05, Math.max(1.4, rx * 0.075), 0, TAU);
    context.fill();
  }
  if (withTree) {
    // 近岛小树：树干 + 三团林冠并集。
    context.strokeStyle = '#8d6e52';
    context.lineWidth = Math.max(1.2, rx * 0.06);
    context.beginPath();
    context.moveTo(cx - rx * 0.1, y - rx * 0.16);
    context.quadraticCurveTo(cx - rx * 0.12, y - rx * 0.34, cx - rx * 0.08, y - rx * 0.46);
    context.stroke();
    fillPuffUnion(
      context,
      [
        [cx - rx * 0.08, y - rx * 0.56, rx * 0.17],
        [cx - rx * 0.24, y - rx * 0.48, rx * 0.13],
        [cx + rx * 0.08, y - rx * 0.5, rx * 0.12],
      ],
      palette.grassDeep,
      0.92,
    );
  }
}

function drawFloatingIslandScene(
  frame: SceneFrame,
  context: Scene2DContext,
  state: SceneAmbientState,
  clock: number,
): void {
  const w = frame.width;
  const h = frame.height;
  // 1) 晨空渐变（顶部晨蓝 → 中部浅蓝 → 地平线暖金）。
  paintVerticalGradient(context, w, 0, h, [
    [0, '#a9d9f2'],
    [0.42, '#cfe8f5'],
    [0.72, '#eaf6fd'],
    [1, '#ffe9c4'],
  ]);
  // 2) 太阳与光晕（轻呼吸，light-breathe 同源循环）。
  const sunX = w * 0.78;
  const sunY = h * 0.13;
  const breathe = 0.5 + 0.5 * Math.sin((TAU * clock) / SCENE_LOOP_MS.lightBreathe);
  paintGlow(context, sunX, sunY, w * 0.17, '#ffe9a8', 0.42 + 0.1 * breathe);
  paintGlow(context, sunX, sunY, w * 0.06, '#fff6c9', 0.75);
  context.fillStyle = '#fffbe0';
  context.beginPath();
  context.arc(sunX, sunY, w * 0.035, 0, TAU);
  context.fill();
  // 3) 远岛 → 云带 → 中岛 → 近岛（景深层级；岛体随 islandBob 轻浮沉）。
  const bobPhase = (TAU * clock) / SCENE_LOOP_MS.islandBob;
  drawFloatingIsland(context, w * 0.64, h * 0.225, w * 0.082, FLOATING_PALETTES[0], Math.sin(bobPhase) * h * 0.0025, false);
  for (const element of state.elements) {
    if (element.kind !== 'cloud') continue;
    drawCloudElement(context, element.x, element.y, element.sizePx, element.opacity);
  }
  drawFloatingIsland(context, w * 0.18, h * 0.335, w * 0.125, FLOATING_PALETTES[1], Math.sin(bobPhase + 2.1) * h * 0.004, false);
  drawFloatingIsland(context, w * 0.72, h * 0.48, w * 0.185, FLOATING_PALETTES[2], Math.sin(bobPhase + 4.2) * h * 0.005, true);
  // 4) 光尘（晨光尘埃，低对比呼吸辉光）。
  for (const element of state.elements) {
    if (element.kind !== 'light') continue;
    paintGlow(context, element.x, element.y, element.sizePx * 3.2, '#fff3c4', element.opacity);
  }
  // 5) 漂浮叶（高对比前景，安全区禁入 + 淡出兜底已在纯计算层完成）。
  const leafColors: readonly (readonly [string, string])[] = [
    ['#55B698', '#2f6b55'],
    ['#F4C66D', '#a87c2a'],
    ['#B9A8DA', '#6f5e9c'],
  ];
  let leafIndex = 0;
  for (const element of state.elements) {
    if (element.kind !== 'leaf') continue;
    const [body, vein] = leafColors[leafIndex % leafColors.length];
    leafIndex += 1;
    fillLeaf(context, element.x, element.y, element.sizePx, element.rotation, body, vein, element.opacity);
  }
}

// ===== 薄荷林地：远景林线、中景树干林冠、前景叶、雾带、透光与萤火 =====

const MINT_PALETTE = {
  trunk: '#7d5f45',
  canopyDeep: '#4f9a6f',
  canopy: '#6fb98d',
  canopyLight: '#9edcb4',
  farLineA: '#a9cfba',
  farLineB: '#93c2a8',
  mist: '#ffffff',
  shaft: '#fff3c4',
  firefly: '#ffe98a',
  fgLeaf: '#2f7a58',
  fgVein: '#1d4f38',
  ground: '#2f7a58',
} as const;

/** 远景林线：连绵贝塞尔树冠拱 + 底幕。 */
function fillTreeLine(
  context: Scene2DContext,
  w: number,
  h: number,
  baseY: number,
  color: string,
  alpha: number,
  bumps: readonly number[],
): void {
  context.fillStyle = rgbaFromHex(color, alpha);
  context.beginPath();
  context.moveTo(0, baseY);
  const seg = w / bumps.length;
  bumps.forEach((bh, i) => {
    const x0 = i * seg;
    const x1 = (i + 1) * seg;
    context.bezierCurveTo(x0 + seg * 0.22, baseY - bh, (x0 + x1) / 2, baseY - bh, x1, baseY - bh * 0.16);
  });
  context.lineTo(w, baseY + h * 0.14);
  context.lineTo(0, baseY + h * 0.14);
  context.closePath();
  context.fill();
}

/** 中景树：锥形树干 + 双色三层林冠并集（sway = 林冠摆动位移）。 */
function fillForestTree(
  context: Scene2DContext,
  cx: number,
  baseY: number,
  height: number,
  sway: number,
): void {
  const trunkTop = baseY - height * 0.58;
  const tw = Math.max(3, height * 0.07);
  context.fillStyle = MINT_PALETTE.trunk;
  context.beginPath();
  context.moveTo(cx - tw, baseY);
  context.lineTo(cx - tw * 0.45, trunkTop);
  context.lineTo(cx + tw * 0.45, trunkTop);
  context.lineTo(cx + tw, baseY);
  context.closePath();
  context.fill();
  fillPuffUnion(
    context,
    [
      [cx + sway, trunkTop - height * 0.16, height * 0.30],
      [cx - height * 0.22 + sway * 0.8, trunkTop + height * 0.02, height * 0.22],
      [cx + height * 0.24 + sway * 0.9, trunkTop - height * 0.03, height * 0.20],
    ],
    MINT_PALETTE.canopyDeep,
    0.95,
  );
  fillPuffUnion(
    context,
    [
      [cx - height * 0.06 + sway, trunkTop - height * 0.2, height * 0.2],
      [cx - height * 0.24 + sway * 0.85, trunkTop - height * 0.06, height * 0.14],
    ],
    MINT_PALETTE.canopyLight,
    0.65,
  );
  // 树根投影
  fillStretchedPuffs(
    context,
    cx,
    baseY,
    2.4,
    0.5,
    [[0, 0, height * 0.2]],
    MINT_PALETTE.canopyDeep,
    0.18,
  );
}

/** 透光光柱：斜置梯形 + 沿柱渐隐（alpha ≤ lightMaxOpacity 纪律在纯计算层保证）。 */
function fillLightShaft(
  context: Scene2DContext,
  x: number,
  y: number,
  sizePx: number,
  h: number,
  opacity: number,
): void {
  const length = h * 0.46;
  const topW = sizePx * 0.20;
  const bottomW = sizePx * 0.55;
  context.save();
  context.translate(x, y);
  context.rotate(-0.52);
  const grad = context.createLinearGradient(0, 0, 0, length);
  grad.addColorStop(0, rgbaFromHex(MINT_PALETTE.shaft, opacity));
  grad.addColorStop(1, rgbaFromHex(MINT_PALETTE.shaft, 0));
  context.fillStyle = grad;
  context.beginPath();
  context.moveTo(-topW / 2, 0);
  context.lineTo(topW / 2, 0);
  context.lineTo(bottomW / 2, length);
  context.lineTo(-bottomW / 2, length);
  context.closePath();
  context.fill();
  context.restore();
}

function drawMintForestScene(
  frame: SceneFrame,
  context: Scene2DContext,
  state: SceneAmbientState,
  clock: number,
): void {
  const w = frame.width;
  const h = frame.height;
  // 1) 薄荷天空渐变 + 左上暖光。
  paintVerticalGradient(context, w, 0, h, [
    [0, '#f2fbf5'],
    [0.5, '#dcf5e8'],
    [1, '#bfe6d2'],
  ]);
  paintGlow(context, w * 0.18, h * 0.1, w * 0.34, '#fff6d8', 0.2);
  // 2) 双排远景林线（大气透视：浅 → 深）。
  fillTreeLine(context, w, h, h * 0.215, MINT_PALETTE.farLineA, 0.8, [
    h * 0.03, h * 0.044, h * 0.026, h * 0.05, h * 0.034, h * 0.042, h * 0.028,
  ]);
  fillTreeLine(context, w, h, h * 0.27, MINT_PALETTE.farLineB, 0.9, [
    h * 0.04, h * 0.028, h * 0.046, h * 0.03, h * 0.05, h * 0.026, h * 0.038,
  ]);
  // 3) 透光光柱（斜射晨光，呼吸由纯计算层给出）。
  for (const element of state.elements) {
    if (element.kind !== 'light') continue;
    fillLightShaft(context, element.x, element.y, element.sizePx, h, element.opacity);
  }
  // 4) 中景树（林冠随 canopySway 轻摆）。
  const treeXs = [0.1, 0.3, 0.52, 0.74, 0.92];
  const swayPhase = (TAU * clock) / SCENE_LOOP_MS.canopySway;
  treeXs.forEach((fx, i) => {
    const sway = Math.sin(swayPhase + i * 1.3) * w * 0.006;
    fillForestTree(context, fx * w, h * (0.4 + (i % 2) * 0.02), h * (0.14 + (i % 3) * 0.016), sway);
  });
  // 5) 雾带（低对比横向拉伸并集，缓慢漂移）。
  for (const element of state.elements) {
    if (element.kind !== 'mist') continue;
    fillStretchedPuffs(
      context,
      element.x,
      element.y,
      2.0,
      0.28,
      [
        [-element.sizePx * 0.14, 0, element.sizePx * 0.18],
        [0, element.sizePx * 0.03, element.sizePx * 0.2],
        [element.sizePx * 0.14, -element.sizePx * 0.02, element.sizePx * 0.16],
      ],
      MINT_PALETTE.mist,
      element.opacity,
    );
  }
  // 6) 萤火（低对比呼吸辉光 + 微小光核）。
  for (const element of state.elements) {
    if (element.kind !== 'firefly') continue;
    paintGlow(context, element.x, element.y, element.sizePx * 3.6, MINT_PALETTE.firefly, element.opacity);
    if (element.opacity > 0.12) {
      context.globalAlpha = Math.min(1, element.opacity * 1.6);
      context.fillStyle = '#fff7c4';
      context.beginPath();
      context.arc(element.x, element.y, Math.max(1, element.sizePx * 0.6), 0, TAU);
      context.fill();
      context.globalAlpha = 1;
    }
  }
  // 7) 前景叶（深薄荷大叶，安全区禁入 + 淡出兜底已在纯计算层完成）。
  for (const element of state.elements) {
    if (element.kind !== 'leaf') continue;
    fillLeaf(
      context,
      element.x,
      element.y,
      element.sizePx,
      element.rotation,
      MINT_PALETTE.fgLeaf,
      MINT_PALETTE.fgVein,
      element.opacity,
    );
  }
  // 8) 地面薄暮渐变（收束底部视觉）。
  paintVerticalGradient(context, w, h * 0.8, h, [
    [0, rgbaFromHex(MINT_PALETTE.ground, 0)],
    [1, rgbaFromHex(MINT_PALETTE.ground, 0.16)],
  ]);
}

// ===== 星夜营地：星空渐变、月亮与星带、远山、帐篷、篝火/火星/轻烟 =====

const STARRY_PALETTE = {
  skyTop: '#0b0722',
  skyUpper: '#1c1038',
  skyLower: '#2c1b4e',
  horizon: '#45285e',
  horizonGlow: '#6a4a7a',
  moon: '#f6efdc',
  moonShade: '#b9ad8f',
  star: '#e9e4ff',
  mountainFar: '#2e2052',
  mountainNear: '#241744',
  snow: '#cfc4ff',
  ground: '#1c1233',
  groundLit: '#241540',
  tentLight: '#caa36b',
  tentDeep: '#8f6b42',
  tentDoor: '#17102b',
  tentRope: '#6e4f2f',
  log: '#5d3f26',
  stone: '#4a3d5e',
  flameOuter: '#f2823f',
  flameMid: '#f6a94a',
  flameCore: '#ffe9b0',
  glow: '#f4c06a',
  ember: '#ffb257',
  smoke: '#cfd4e6',
} as const;

/** 远山剪影：贝塞尔山脊 + 底幕；near 山脊带雪线小三角。 */
function fillMountainRange(
  context: Scene2DContext,
  w: number,
  h: number,
  baseY: number,
  color: string,
  withSnow: boolean,
): void {
  context.fillStyle = color;
  context.beginPath();
  context.moveTo(0, baseY);
  const peaks: readonly (readonly [number, number])[] = [
    [0.16, 0.075], [0.30, 0.05], [0.47, 0.09], [0.63, 0.06], [0.80, 0.08], [0.95, 0.045],
  ];
  context.lineTo(w * 0.06, baseY - h * 0.03);
  for (const [fx, fh] of peaks) {
    context.bezierCurveTo(
      w * (fx - 0.07), baseY - h * fh * 0.9,
      w * (fx - 0.03), baseY - h * fh,
      w * fx, baseY - h * fh,
    );
    context.bezierCurveTo(
      w * (fx + 0.02), baseY - h * fh * 0.85,
      w * (fx + 0.05), baseY - h * fh * 0.4,
      w * (fx + 0.09), baseY - h * fh * 0.15,
    );
  }
  context.lineTo(w, baseY + h * 0.2);
  context.lineTo(0, baseY + h * 0.2);
  context.closePath();
  context.fill();
  if (!withSnow) return;
  context.fillStyle = rgbaFromHex(STARRY_PALETTE.snow, 0.22);
  for (const [fx, fh] of peaks) {
    const px = w * fx;
    const py = baseY - h * fh;
    context.beginPath();
    context.moveTo(px, py);
    context.lineTo(px + w * 0.012, py + h * fh * 0.22);
    context.lineTo(px - w * 0.004, py + h * fh * 0.2);
    context.closePath();
    context.fill();
  }
}

/** 帐篷：渐变帐身 + 暗门 + 脊线/拉绳 + 门口暖光。 */
function drawTent(context: Scene2DContext, cx: number, baseY: number, w: number, h: number): void {
  const halfW = w * 0.075;
  const peak = h * 0.095;
  const bodyGrad = context.createLinearGradient(0, baseY - peak, 0, baseY);
  bodyGrad.addColorStop(0, STARRY_PALETTE.tentLight);
  bodyGrad.addColorStop(1, STARRY_PALETTE.tentDeep);
  context.fillStyle = bodyGrad;
  context.beginPath();
  context.moveTo(cx - halfW, baseY);
  context.bezierCurveTo(cx - halfW * 0.55, baseY - peak * 0.62, cx - halfW * 0.18, baseY - peak * 0.95, cx, baseY - peak);
  context.bezierCurveTo(cx + halfW * 0.22, baseY - peak * 0.92, cx + halfW * 0.6, baseY - peak * 0.58, cx + halfW, baseY);
  context.closePath();
  context.fill();
  // 暗门 + 门口暖光
  paintGlow(context, cx, baseY - h * 0.015, w * 0.03, STARRY_PALETTE.glow, 0.3);
  context.fillStyle = STARRY_PALETTE.tentDoor;
  context.beginPath();
  context.moveTo(cx - w * 0.019, baseY);
  context.lineTo(cx, baseY - h * 0.052);
  context.lineTo(cx + w * 0.019, baseY);
  context.closePath();
  context.fill();
  // 脊线 + 拉绳
  context.strokeStyle = STARRY_PALETTE.tentRope;
  context.lineWidth = Math.max(1, w * 0.003);
  context.beginPath();
  context.moveTo(cx - halfW, baseY);
  context.bezierCurveTo(cx - halfW * 0.18, baseY - peak * 0.95, cx, baseY - peak, cx, baseY - peak);
  context.stroke();
  context.beginPath();
  context.moveTo(cx, baseY - peak);
  context.lineTo(cx - halfW * 1.35, baseY);
  context.moveTo(cx, baseY - peak);
  context.lineTo(cx + halfW * 1.3, baseY);
  context.stroke();
}

/** 篝火：石圈 + 交叉木柴 + 三层贝塞尔火焰（flicker 摆动）+ 呼吸光晕。 */
function drawCampfire(
  context: Scene2DContext,
  cx: number,
  baseY: number,
  w: number,
  h: number,
  clock: number,
): void {
  const flicker = (TAU * clock) / SCENE_LOOP_MS.flameFlicker;
  const pulse = 0.5 + 0.5 * Math.sin((TAU * clock) / SCENE_LOOP_MS.glowPulse);
  // 光晕（呼吸）
  paintGlow(context, cx, baseY - h * 0.02, w * 0.16, STARRY_PALETTE.glow, 0.16 + 0.1 * pulse);
  // 石圈
  context.fillStyle = STARRY_PALETTE.stone;
  const stones: readonly (readonly [number, number, number])[] = [
    [-0.05, 0.004, 0.011], [-0.028, 0.008, 0.009], [0.0, 0.009, 0.010],
    [0.028, 0.008, 0.009], [0.05, 0.004, 0.011],
  ];
  for (const [dx, dy, r] of stones) {
    context.beginPath();
    context.arc(cx + dx * w, baseY + dy * h, r * w, 0, TAU);
    context.fill();
  }
  // 交叉木柴（圆头粗线）
  context.strokeStyle = STARRY_PALETTE.log;
  context.lineWidth = Math.max(2.5, w * 0.012);
  context.lineCap = 'round';
  context.beginPath();
  context.moveTo(cx - w * 0.035, baseY + h * 0.004);
  context.lineTo(cx + w * 0.035, baseY - h * 0.012);
  context.moveTo(cx + w * 0.035, baseY + h * 0.004);
  context.lineTo(cx - w * 0.035, baseY - h * 0.012);
  context.stroke();
  // 三层火焰（外橙 / 中琥珀 / 内亮芯，尖端随 flicker 摆动）：[半径, 高度, 摆相位, 色]
  const flames: readonly (readonly [number, number, number, string])[] = [
    [0.022, 0.05, 0, STARRY_PALETTE.flameOuter],
    [0.015, 0.036, 2.1, STARRY_PALETTE.flameMid],
    [0.008, 0.02, 4.2, STARRY_PALETTE.flameCore],
  ];
  for (const [rF, hF, phase, color] of flames) {
    const sway = Math.sin(flicker + phase) * w * 0.006;
    const r = rF * w;
    const fh = hF * h;
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(cx - r, baseY - h * 0.012);
    context.bezierCurveTo(cx - r, baseY - fh * 0.45, cx - r * 0.3 + sway * 0.5, baseY - fh * 0.75, cx + sway, baseY - h * 0.012 - fh);
    context.bezierCurveTo(cx + r * 0.3 + sway * 0.5, baseY - fh * 0.75, cx + r, baseY - fh * 0.45, cx + r, baseY - h * 0.012);
    context.closePath();
    context.fill();
  }
}

function drawStarryCampScene(
  frame: SceneFrame,
  context: Scene2DContext,
  state: SceneAmbientState,
  clock: number,
): void {
  const w = frame.width;
  const h = frame.height;
  // 1) 星空渐变（顶部深 → 地平线微亮）+ 地平线余晖。
  paintVerticalGradient(context, w, 0, h, [
    [0, STARRY_PALETTE.skyTop],
    [0.45, STARRY_PALETTE.skyUpper],
    [0.78, STARRY_PALETTE.skyLower],
    [1, STARRY_PALETTE.horizon],
  ]);
  paintGlow(context, w * 0.5, h * 0.62, w * 0.55, STARRY_PALETTE.horizonGlow, 0.16);
  // 2) 星带辉光（沿对角带的一抹薄雾，与星点富集带同位）。
  context.save();
  context.translate(w * 0.5, h * 0.33);
  context.rotate(-0.24);
  const bandGrad = context.createLinearGradient(-w * 0.5, 0, w * 0.5, 0);
  bandGrad.addColorStop(0, rgbaFromHex(STARRY_PALETTE.star, 0));
  bandGrad.addColorStop(0.5, rgbaFromHex(STARRY_PALETTE.star, 0.09));
  bandGrad.addColorStop(1, rgbaFromHex(STARRY_PALETTE.star, 0));
  context.fillStyle = bandGrad;
  context.fillRect(-w * 0.5, -h * 0.07, w, h * 0.14);
  context.restore();
  // 3) 星点（呼吸明灭；每第 7 颗为四芒钻面）。
  let starIndex = 0;
  for (const element of state.elements) {
    if (element.kind !== 'star') continue;
    const bright = element.opacity;
    if (starIndex % 7 === 3) {
      const s = element.sizePx * 1.6;
      context.globalAlpha = bright;
      context.fillStyle = STARRY_PALETTE.star;
      context.beginPath();
      context.moveTo(element.x, element.y - s * 2.2);
      context.lineTo(element.x + s * 0.75, element.y);
      context.lineTo(element.x, element.y + s * 2.2);
      context.lineTo(element.x - s * 0.75, element.y);
      context.closePath();
      context.fill();
      context.globalAlpha = 1;
    } else {
      paintGlow(context, element.x, element.y, element.sizePx * 2.4, STARRY_PALETTE.star, bright);
    }
    starIndex += 1;
  }
  // 4) 月亮（满月 + 环形山 + 光晕）。
  const moonX = w * 0.8;
  const moonY = h * 0.14;
  paintGlow(context, moonX, moonY, w * 0.13, STARRY_PALETTE.moon, 0.32);
  context.fillStyle = STARRY_PALETTE.moon;
  context.beginPath();
  context.arc(moonX, moonY, w * 0.042, 0, TAU);
  context.fill();
  context.fillStyle = rgbaFromHex(STARRY_PALETTE.moonShade, 0.35);
  const craters: readonly (readonly [number, number, number])[] = [
    [-0.014, -0.008, 0.008], [0.01, 0.012, 0.006], [0.016, -0.012, 0.005],
  ];
  for (const [dx, dy, r] of craters) {
    context.beginPath();
    context.arc(moonX + dx * w, moonY + dy * h, r * w, 0, TAU);
    context.fill();
  }
  // 5) 远山（两重剪影，近山带雪线）。
  fillMountainRange(context, w, h, h * 0.40, STARRY_PALETTE.mountainFar, false);
  fillMountainRange(context, w, h, h * 0.47, STARRY_PALETTE.mountainNear, true);
  // 6) 地面渐变 + 篝火暖染。
  paintVerticalGradient(context, w, h * 0.72, h, [
    [0, rgbaFromHex(STARRY_PALETTE.ground, 0)],
    [0.4, rgbaFromHex(STARRY_PALETTE.ground, 0.85)],
    [1, STARRY_PALETTE.groundLit],
  ]);
  // 7) 轻烟（低对比上升烟团）。
  for (const element of state.elements) {
    if (element.kind !== 'smoke') continue;
    fillStretchedPuffs(
      context,
      element.x,
      element.y,
      1.1,
      1.25,
      [
        [-element.sizePx * 0.3, 0, element.sizePx * 0.42],
        [element.sizePx * 0.25, -element.sizePx * 0.22, element.sizePx * 0.34],
        [0, element.sizePx * 0.2, element.sizePx * 0.3],
      ],
      STARRY_PALETTE.smoke,
      element.opacity,
    );
  }
  // 8) 帐篷（左下）+ 篝火（中下：木柴/火焰/石圈/光晕）。
  drawTent(context, w * 0.17, h * 0.9, w, h);
  drawCampfire(context, w * 0.52, h * 0.945, w, h, clock);
  // 9) 火星（上升明灭；禁入安全区由纯计算层保证）。
  for (const element of state.elements) {
    if (element.kind !== 'ember') continue;
    paintGlow(context, element.x, element.y, element.sizePx * 2.6, STARRY_PALETTE.ember, element.opacity);
  }
}

// ===== 安全区稳定对比底板（不随时间变化；压住环境粒子，保证棋盘/文字可读） =====

interface PlatePalette {
  readonly veil: string;
  readonly textAlpha: number;
  readonly boardAlpha: number;
}

const PLATE_PALETTES: Record<SceneThemeId, PlatePalette> = {
  'floating-island': { veil: '#ffffff', textAlpha: 0.34, boardAlpha: 0.12 },
  'mint-forest': { veil: '#ffffff', textAlpha: 0.34, boardAlpha: 0.12 },
  'starry-camp': { veil: '#180e30', textAlpha: 0.38, boardAlpha: 0.14 },
};

function paintSafeZonePlates(context: Scene2DContext, theme: SceneThemeId, w: number, h: number): void {
  const palette = PLATE_PALETTES[theme];
  const text = SCENE_SAFE_ZONES[1];
  const textGrad = context.createLinearGradient(0, text.y * h, 0, (text.y + text.h) * h);
  textGrad.addColorStop(0, rgbaFromHex(palette.veil, palette.textAlpha));
  textGrad.addColorStop(1, rgbaFromHex(palette.veil, palette.textAlpha * 0.25));
  context.fillStyle = textGrad;
  context.fillRect(text.x * w, text.y * h, text.w * w, text.h * h);
  const board = SCENE_SAFE_ZONES[0];
  const boardGrad = context.createLinearGradient(0, board.y * h, 0, (board.y + board.h) * h);
  boardGrad.addColorStop(0, rgbaFromHex(palette.veil, 0));
  boardGrad.addColorStop(0.12, rgbaFromHex(palette.veil, palette.boardAlpha));
  boardGrad.addColorStop(0.88, rgbaFromHex(palette.veil, palette.boardAlpha));
  boardGrad.addColorStop(1, rgbaFromHex(palette.veil, 0));
  context.fillStyle = boardGrad;
  context.fillRect(board.x * w, board.y * h, board.w * w, board.h * h);
}

// ===== 宿主能力探测与降级路径 =====

/**
 * 富渲染能力探测：渐变/路径 API 齐备才走精修路径。微信 Canvas 2D 均具备；
 * 缺失时（降级宿主/测试替身）回落 silhouette 简笔渲染，指令序列与旧实现
 * 逐位一致，保证任何宿主都有稳定背景。
 */
function supportsRichScene(context: Scene2DContext): boolean {
  return (
    typeof context.createLinearGradient === 'function' &&
    typeof context.createRadialGradient === 'function' &&
    typeof context.beginPath === 'function' &&
    typeof context.bezierCurveTo === 'function' &&
    typeof context.arc === 'function'
  );
}

/**
 * floating-island 降级剪影：晨空（浅蓝 + 晨光带）、三座远岛剪影、四朵漂移云叶。
 */
function drawFloatingIslandLegacy(frame: SceneFrame, context: Scene2DContext, clock: number): void {
  const w = frame.width;
  const h = frame.height;
  context.globalAlpha = 1;
  context.fillStyle = '#cfe8f5';
  context.fillRect(0, 0, w, h);
  context.fillStyle = '#eaf6fd';
  context.fillRect(0, 0, w, h * 0.2);
  const islandColors = ['#8db8a8', '#7aa995', '#689a83'];
  for (let i = 0; i < 3; i += 1) {
    const cx = w * (0.18 + i * 0.32);
    const baseY = h * (0.36 + i * 0.012);
    const iw = w * (0.26 - i * 0.03);
    const ih = h * (0.05 + i * 0.008);
    context.fillStyle = islandColors[i];
    context.fillRect(cx - iw / 2, baseY - ih, iw, ih * 0.55);
    context.fillRect(cx - iw * 0.36, baseY - ih * 0.5, iw * 0.72, ih * 0.5);
    context.fillRect(cx - iw * 0.1, baseY, iw * 0.2, h * 0.012);
  }
  for (let i = 0; i < 4; i += 1) {
    const drift = Math.sin(clock / 2800 + i * 1.7) * w * 0.035;
    const baseX = w * (0.1 + i * 0.24) + drift;
    const y = h * (0.06 + (i % 2) * 0.07);
    const cw = w * 0.13;
    context.globalAlpha = 0.9;
    context.fillStyle = '#ffffff';
    context.fillRect(baseX, y, cw, h * 0.014);
    context.fillRect(baseX + cw * 0.18, y - h * 0.008, cw * 0.64, h * 0.01);
    context.fillRect(baseX + cw * 0.42, y + h * 0.012, cw * 0.5, h * 0.009);
  }
  context.globalAlpha = 1;
}

/**
 * mint-forest 降级剪影：薄荷底色、两排薄荷树林（林冠轻摆）、飘落林叶与半透明柔光斑。
 */
function drawMintForestLegacy(frame: SceneFrame, context: Scene2DContext, clock: number): void {
  const w = frame.width;
  const h = frame.height;
  context.globalAlpha = 1;
  context.fillStyle = '#d8f3e5';
  context.fillRect(0, 0, w, h);
  context.globalAlpha = 0.3;
  context.fillStyle = '#fdf6d8';
  context.fillRect(w * 0.06, h * 0.04, w * 0.3, h * 0.1);
  context.fillRect(w * 0.58, h * 0.1, w * 0.32, h * 0.08);
  const rows = [
    { base: h * 0.34, color: '#7cc49c', offset: 0 },
    { base: h * 0.4, color: '#57a87f', offset: w * 0.08 },
  ];
  for (let row = 0; row < rows.length; row += 1) {
    const info = rows[row];
    for (let j = 0; j < 6; j += 1) {
      const sway = Math.sin(clock / 2600 + j * 0.9 + row * 0.5) * 2.4;
      const cx = w * (0.09 + j * 0.165) + info.offset + sway;
      context.globalAlpha = 1;
      context.fillStyle = '#8d6e52';
      context.fillRect(cx - w * 0.006, info.base - h * 0.025, w * 0.012, h * 0.025);
      context.fillStyle = info.color;
      context.fillRect(cx - w * 0.037, info.base - h * 0.07, w * 0.075, h * 0.022);
      context.fillRect(cx - w * 0.03, info.base - h * 0.085, w * 0.06, h * 0.018);
      context.fillRect(cx - w * 0.022, info.base - h * 0.098, w * 0.045, h * 0.015);
    }
  }
  for (let i = 0; i < 5; i += 1) {
    const lx = w * (0.12 + i * 0.19) + Math.sin(clock / 2300 + i) * w * 0.015;
    const ly =
      h * (0.16 + (i % 3) * 0.06) + Math.sin(clock / 2100 + i * 1.3) * h * 0.018;
    context.globalAlpha = 0.85;
    context.fillStyle = '#3f8f68';
    context.fillRect(lx, ly, w * 0.028, h * 0.012);
  }
  context.globalAlpha = 1;
}

/**
 * starry-camp 降级剪影：深紫夜空（顶部更深）、24 颗确定性星点（呼吸明暗）、
 * 底部营地三层光晕与火心（光晕脉动）。
 */
function drawStarryCampLegacy(frame: SceneFrame, context: Scene2DContext, clock: number): void {
  const w = frame.width;
  const h = frame.height;
  context.globalAlpha = 1;
  context.fillStyle = '#241540';
  context.fillRect(0, 0, w, h);
  context.fillStyle = '#180e30';
  context.fillRect(0, 0, w, h * 0.18);
  for (let i = 0; i < 24; i += 1) {
    const sx = frac(i * 0.6180339887 + 0.13) * w;
    const sy = frac(i * 0.3178 + 0.05) * h * 0.55;
    const size = 2 + (i % 3);
    const twinkle = 0.5 + ((Math.sin(clock / 1700 + i * 0.9) + 1) / 2) * 0.35;
    context.globalAlpha = clock === 0 ? 0.8 : twinkle;
    context.fillStyle = '#e9e4ff';
    context.fillRect(sx, sy, size, size);
  }
  const campX = w * 0.5;
  const campY = h * 0.97;
  const pulse = clock === 0 ? 0.85 : 0.75 + 0.25 * Math.sin(clock / 1300);
  const glow = [
    { gw: w * 0.34, gh: h * 0.12, alpha: 0.18 },
    { gw: w * 0.22, gh: h * 0.08, alpha: 0.3 },
    { gw: w * 0.12, gh: h * 0.045, alpha: 0.45 },
  ];
  context.fillStyle = '#f4c06a';
  for (const layer of glow) {
    context.globalAlpha = layer.alpha * pulse;
    context.fillRect(campX - layer.gw / 2, campY - layer.gh, layer.gw, layer.gh);
  }
  context.globalAlpha = 1;
  context.fillStyle = '#f2823f';
  context.fillRect(campX - w * 0.017, campY - h * 0.018, w * 0.035, h * 0.018);
}

const RICH_SCENE_DRAWERS: Record<SceneThemeId, (
  frame: SceneFrame,
  context: Scene2DContext,
  state: SceneAmbientState,
  clock: number,
) => void> = {
  'floating-island': drawFloatingIslandScene,
  'mint-forest': drawMintForestScene,
  'starry-camp': drawStarryCampScene,
};

/** 统一入口：先画满幅天空底色，再叠加主题结构；只改视觉，不返回任何状态。 */
export function drawSceneTheme(
  theme: SceneThemeId,
  frame: SceneFrame,
  context: Scene2DContext,
): void {
  const clock = ambientClockMs(frame);
  if (supportsRichScene(context)) {
    const state = computeSceneAmbient(theme, {
      timeMs: clock,
      viewport: { width: frame.width, height: frame.height },
    });
    context.globalAlpha = 1;
    RICH_SCENE_DRAWERS[theme](frame, context, state, clock);
    context.globalAlpha = 1;
    paintSafeZonePlates(context, theme, frame.width, frame.height);
    return;
  }
  if (theme === 'floating-island') {
    drawFloatingIslandLegacy(frame, context, clock);
    return;
  }
  if (theme === 'mint-forest') {
    drawMintForestLegacy(frame, context, clock);
    return;
  }
  drawStarryCampLegacy(frame, context, clock);
}

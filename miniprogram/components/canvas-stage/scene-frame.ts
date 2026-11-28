// Canvas 舞台的唯一帧输入：页面/展示组件先把业务状态转成 plain VM，
// 本模块只组合 VM、布局与帧参数，并提供无副作用的几何换算。

import type {
  CompanionGuideProperties,
  MemoryBoardProperties,
} from '../shared/game-contract';
import type { SkillPhase } from '../shared/skill-presentation';
import type { PetSkillEffect } from '../../utils/game';
import type {
  FootprintSessionState,
  FootprintVM,
} from '../../utils/footprints';
import type { GameLayout } from '../../utils/mobile-layout';
import { normalizeSceneTheme, type SceneThemeId } from './scene-theme';

export interface SceneSkillFrame {
  readonly phase: SkillPhase;
  /** 已完成的技能语义快照；Renderer 只读，不推进、不结算。 */
  readonly effect: PetSkillEffect | null;
}

/** 统一真假足迹覆盖层：公开 VM 与会话状态由宿主持有，Renderer 不推导答案。 */
export interface SceneDirectionOverlay {
  readonly vm: FootprintVM;
  readonly state: FootprintSessionState;
}

/** 旧 effect 没有会话时也能公开多路径；揭示身份只能来自真实会话 state。 */
export function createSceneDirectionOverlay(
  vm: FootprintVM,
  state?: FootprintSessionState,
  reducedMotion: boolean = false,
): SceneDirectionOverlay {
  if (state !== undefined) return { vm, state };
  return {
    vm,
    state: {
      phase: 'performing',
      elapsedMs: 0,
      durationMs: 1200,
      animated: !reducedMotion,
      reducedMotion,
      revealed: false,
      truePathStableId: null,
      paths: vm.paths.map((path) => ({
        stableId: path.stableId,
        tracked: false,
        excluded: false,
      })),
      pathCount: vm.pathCount,
      resourceImpact: { energyDelta: 0, moveDelta: 0 },
    },
  };
}

/** 卡面朝向：翻面动画的起始/目标面（与 design/canvas-assets/cards/motion.js 语义一致）。 */
export type SceneCardFace = 'back' | 'front';

/**
 * 可选翻面视觉输入：纯渲染层数据，不进入 GameState、不参与配对规则。
 * startedAt 与 frame.timestamp 属同一时钟（RAF 时间戳或页面提供的帧时间戳），
 * 不允许用 Date.now 另行取时，避免进度漂移。
 */
export interface SceneCardFlip {
  readonly cardId: string;
  readonly startFace: SceneCardFace;
  readonly startedAt: number;
  readonly durationMs?: number;
}

/** 翻面姿势：由时间推导的纯函数产物，字段与 motion.js flipPose 一一对应。 */
export interface SceneCardFlipPose {
  readonly cardId: string;
  readonly elapsedMs: number;
  readonly durationMs: number;
  /** 线性进度 0..1（中点换面按它判定）。 */
  readonly progress: number;
  readonly eased: number;
  readonly face: SceneCardFace;
  readonly faceUp: boolean;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly brightness: number;
  readonly faceSwapCount: 0 | 1;
  readonly reducedMotion: boolean;
}

/** 翻面时长契约：与 design/canvas-assets/cards/motion.js FLIP.durationMs 一致。 */
export const SCENE_CARD_FLIP_DURATION_MS = 520;

/** 中点换面分数：线性 progress >= 0.5 恰好换一次面。 */
const SCENE_CARD_FLIP_MIDPOINT = 0.5;

export interface SceneFrame {
  readonly board: MemoryBoardProperties;
  readonly pet: CompanionGuideProperties;
  readonly skill: SceneSkillFrame;
  /** 真假足迹统一 overlay；null 时 direction-renderer 保留旧单路径回退。 */
  readonly directionOverlay: SceneDirectionOverlay | null;
  readonly layout: GameLayout;
  /** 舞台逻辑尺寸（CSS px），不是 backing store 像素。 */
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
  readonly reducedMotion: boolean;
  /** RAF 时间戳或调用方提供的静态帧时间戳（ms）。 */
  readonly timestamp: number;
  /**
   * 归一化后的可选主题（floating-island / mint-forest / starry-camp）；
   * null = 缺省，走既有 #edf5ed 背景渲染。只改视觉，不影响棋盘/命中/技能语义。
   */
  readonly scene: SceneThemeId | null;
  /**
   * 环境动效开关：true 才允许主题环境连续 RAF；
   * false 或 reducedMotion 时主题恒静态（任意 timestamp 渲染结果一致）。
   */
  readonly ambientMotion: boolean;
  /** 可选翻面视觉输入；缺省（undefined/空数组）不改变既有渲染。 */
  readonly cardFlips?: readonly SceneCardFlip[];
  /**
   * 可选 PetRig 部件渲染输入（已计算 VM）；null = 缺省，走既有 petImage 整图路径。
   * 纯渲染层数据，不进入 GameState、不影响命中几何与技能结算。
   */
  readonly petRig: ScenePetRig | null;
}

export interface SceneFrameInput {
  readonly board: MemoryBoardProperties;
  readonly pet: CompanionGuideProperties;
  readonly layout: GameLayout;
  readonly phase?: SkillPhase;
  readonly effect?: PetSkillEffect | null;
  /** 显式会话 overlay；缺省且 effect 带 footprints 时生成不泄题的公开静态输入。 */
  readonly directionOverlay?: SceneDirectionOverlay | null;
  readonly width?: number;
  readonly height?: number;
  readonly dpr?: number;
  readonly reducedMotion?: boolean;
  readonly timestamp?: number;
  /** 可选主题名：合法值见 scene-theme.ts SCENE_THEME_IDS，缺省/未知走既有渲染。 */
  readonly scene?: string;
  /** 环境动效开关：缺省 false（纯静态主题）。 */
  readonly ambientMotion?: boolean;
  readonly cardFlips?: readonly SceneCardFlip[];
  /** 可选 PetRig 部件 VM；缺省/空部件由 Renderer 回退 petImage 整图。 */
  readonly petRig?: ScenePetRig | null;
}

export interface ScenePoint {
  readonly x: number;
  readonly y: number;
}

/** 新版 Canvas 触摸对象的 x/y 原点是 Canvas 左上角，单位仍是逻辑 px。 */
export type SceneTouchPoint = Pick<WechatMiniprogram.TouchCanvasDetail, 'x' | 'y'>;

export interface SceneRect extends ScenePoint {
  readonly width: number;
  readonly height: number;
}

/**
 * PetRig 部件渲染 VM：页面/浏览器 motion 适配器把已计算的部件状态转成 plain 数据，
 * Renderer 只消费、不推导——不读 design 图集清单、不推进姿势时间轴、不解释技能语义。
 * reducedMotion 由适配器以「静态终态 VM」表达（直接给终态 translate/rotate/scale/opacity）。
 */

/** rig 源坐标系边长（px）：与 design/canvas-assets/pet-rig manifest sourceFrame 的 512² 一致；
 * 部件 atlas 几何按该正方形映射到宠物绘制区（渲染层契约常量，非运行时读取）。 */
export const SCENE_PET_RIG_SOURCE_SIZE = 512;

/** 单部件变换：全部相对枢轴；translate 为 atlas/rig px（适配器需烘焙图集打包偏移）。 */
export interface ScenePetRigTransform {
  /** atlas/rig px 平移（含 localOrigin 打包偏移 + 姿势位移，由适配器合成）。 */
  readonly translate?: ScenePoint;
  /** 绕 pivot 的旋转角（度，顺时针）。 */
  readonly rotate?: number;
  /** 绕 pivot 的 x/y 缩放。 */
  readonly scale?: ScenePoint;
  /** 0..1 透明度；<=0 的部件不绘制（关键姿势淡出即隐藏）。 */
  readonly opacity?: number;
}

/**
 * 单个已计算部件：sourceRect 与 pivot 均为 atlas 像素坐标。
 * id 只是标识，Renderer 不按 id 过滤——逗号尾 pose-side、团翼仔 pose-ring-wing、
 * 蒲瞳常规部件/表情等一视同仁，画不画完全由 opacity 说了算。
 */
export interface ScenePetRigPart extends ScenePetRigTransform {
  readonly id: string;
  /** atlas 内的透明切片（px）。 */
  readonly sourceRect: SceneRect;
  /** 旋转/缩放枢轴（atlas px）。 */
  readonly pivot: ScenePoint;
  /** 绘制层级：升序绘制，同值保持 VM 数组顺序（稳定排序）。 */
  readonly zIndex: number;
}

/** 施法期间保留的真实效果快照；只在同一 epoch 的演出 VM 中存活。 */
export interface SceneCardChoreography {
  readonly effect: PetSkillEffect;
  readonly phase: SkillPhase;
  readonly startedAt: number;
  readonly timestamp: number;
  readonly durationMs: number;
}

export interface ScenePetSpotlight {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly alpha: number;
}

/** 可选 PetRig 绘制输入：atlas 图、已计算部件与适配器生成的聚焦/联动 VM。 */
export interface ScenePetRig {
  readonly atlasSrc: string;
  readonly parts: readonly ScenePetRigPart[];
  readonly petId?: string;
  readonly phase?: SkillPhase;
  readonly timeMs?: number;
  readonly durationMs?: number;
  readonly epoch?: number;
  readonly destRect?: SceneRect;
  readonly spotlight?: ScenePetSpotlight;
  readonly choreography?: SceneCardChoreography;
}

export interface SceneCardPerformance {
  readonly dx: number;
  readonly dy: number;
  readonly rotation: number;
  readonly stamp: 'leaf' | 'pair' | null;
  readonly scanned: boolean;
  readonly illuminated: 0 | 1 | 2;
}

function rectCenter(rect: SceneRect): ScenePoint {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

/** 宠物放大只改 destRect，不改 companion/棋盘/命中几何；安全区含 10px 缓冲。 */
export function scenePetRigDestRect(frame: SceneFrame): SceneRect {
  const region = frame.layout.companion;
  const side = Math.min(region.width, region.height, 96);
  const base = {
    x: region.left + (region.width - side) / 2,
    y: frame.layout.safeAreaTop + region.top + (region.height - side) / 2,
    width: side, height: side,
  };
  const rig = frame.petRig;
  if (rig === null || rig.destRect !== undefined) return rig?.destRect ?? base;
  if (frame.reducedMotion || (rig.phase !== 'casting' && rig.phase !== 'active' && rig.phase !== 'resolve')) return base;
  const duration = Math.max(1, rig.durationMs ?? 1);
  const progress = Math.min(1, Math.max(0, (rig.timeMs ?? 0) / duration));
  const scale = rig.phase === 'resolve' ? 1 + 0.28 * (1 - progress) : 1.26 + 0.06 * Math.sin(progress * Math.PI);
  const center = rectCenter(base);
  const board = frame.layout.board;
  const safe = {
    left: board.left - 10, right: board.left + board.width + 10,
    top: frame.layout.safeAreaTop + board.top - 10,
    bottom: frame.layout.safeAreaTop + board.top + board.height + 10,
  };
  // 从目标倍率向下收敛，确保 rotation/scale 前的外接框也不侵入棋盘安全区。
  let safeScale = 1;
  for (let step = 32; step >= 0; step -= 1) {
    const candidate = 1 + (scale - 1) * step / 32;
    const width = side * candidate;
    const rect = { x: center.x - width / 2, y: center.y - width / 2, width, height: width };
    if (rect.x + rect.width <= safe.left || rect.x >= safe.right
      || rect.y + rect.height <= safe.top || rect.y >= safe.bottom) {
      safeScale = candidate;
      break;
    }
  }
  return { x: center.x - side * safeScale / 2, y: center.y - side * safeScale / 2,
    width: side * safeScale, height: side * safeScale };
}

function positive(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}

function finite(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? value : fallback;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** easeInOutCubic：与 motion.js 唯一内置缓动逐位一致。 */
function easeInOutCubic(progress: number): number {
  const t = clamp01(progress);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function flipDuration(durationMs: number | undefined): number {
  return durationMs !== undefined && Number.isFinite(durationMs) && durationMs > 0
    ? durationMs
    : SCENE_CARD_FLIP_DURATION_MS;
}

/** 纯构建：不读取 GameState、不查询节点、不创建图片或 RAF。 */
export function buildSceneFrame(input: SceneFrameInput): SceneFrame {
  const effect = input.effect ?? null;
  const directionOverlay = input.directionOverlay !== undefined
    ? input.directionOverlay
    : effect?.kind === 'direction' && effect.footprints !== undefined
      ? createSceneDirectionOverlay(effect.footprints, undefined, input.reducedMotion === true)
      : null;
  return {
    board: input.board,
    pet: input.pet,
    skill: {
      phase: input.phase ?? input.board.phase,
      effect,
    },
    directionOverlay,
    layout: input.layout,
    width: positive(input.width, input.layout.viewportWidth),
    height: positive(input.height, input.layout.viewportHeight),
    dpr: positive(input.dpr, 1),
    reducedMotion: input.reducedMotion === true,
    timestamp: finite(input.timestamp, 0),
    scene: normalizeSceneTheme(input.scene),
    ambientMotion: input.ambientMotion === true,
    cardFlips: input.cardFlips ?? [],
    petRig: input.petRig ?? null,
  };
}

/** 帧更新同样保持不可变输入约定。 */
export function withSceneTimestamp(frame: SceneFrame, timestamp: number): SceneFrame {
  return { ...frame, timestamp: finite(timestamp, frame.timestamp) };
}

export function withSceneViewport(
  frame: SceneFrame,
  width: number,
  height: number,
  dpr: number,
): SceneFrame {
  return {
    ...frame,
    width: positive(width, frame.width),
    height: positive(height, frame.height),
    dpr: positive(dpr, frame.dpr),
  };
}

export function scenePixelSize(frame: SceneFrame): { width: number; height: number } {
  return {
    width: Math.max(1, Math.round(frame.width * frame.dpr)),
    height: Math.max(1, Math.round(frame.height * frame.dpr)),
  };
}

/** 逻辑坐标 ↔ backing store 像素；触摸命中永远使用前者，避免 DPR 二次缩放。 */
export function scenePointToCanvasPixel(point: ScenePoint, frame: SceneFrame): ScenePoint {
  return { x: point.x * frame.dpr, y: point.y * frame.dpr };
}

export function sceneTouchToPoint(touch: SceneTouchPoint, frame: SceneFrame): ScenePoint | null {
  if (!Number.isFinite(touch.x) || !Number.isFinite(touch.y)) return null;
  if (touch.x < 0 || touch.y < 0 || touch.x >= frame.width || touch.y >= frame.height) {
    return null;
  }
  return { x: touch.x, y: touch.y };
}

/** 棋盘几何直接复用 GameLayout，y 加上原生 shell 的 safeAreaTop。 */
export function cardRectAt(layout: GameLayout, index: number): SceneRect | null {
  const board = layout.board;
  if (!Number.isInteger(index) || index < 0 || index >= board.cardCount) return null;
  const column = index % board.columns;
  const row = Math.floor(index / board.columns);
  return {
    x: board.left + column * (board.cardWidth + board.gapX),
    y: layout.safeAreaTop + board.top + row * (board.cardHeight + board.gapY),
    width: board.cardWidth,
    height: board.cardHeight,
  };
}

export function cardIdAtPoint(frame: SceneFrame, point: ScenePoint): string | null {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  for (let index = 0; index < frame.board.cards.length; index += 1) {
    const rect = cardRectAt(frame.layout, index);
    if (rect === null) continue;
    if (
      point.x >= rect.x &&
      point.x < rect.x + rect.width &&
      point.y >= rect.y &&
      point.y < rect.y + rect.height
    ) {
      return frame.board.cards[index]?.id ?? null;
    }
  }
  return null;
}

/** 足迹命中返回公开 stableId，不返回 endpointCardId、truth 或真假标记。 */
export function directionPathStableIdAtPoint(
  frame: SceneFrame,
  point: ScenePoint,
): string | null {
  const overlay = frame.directionOverlay;
  if (overlay === null || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  for (const path of overlay.vm.paths) {
    // 共同锚点属于所有路径，不作为某条路径的排他命中区。
    for (let cellIndex = 1; cellIndex < path.cells.length; cellIndex += 1) {
      const cell = path.cells[cellIndex]!;
      const rect = cardRectAt(frame.layout, cell.row * frame.board.columns + cell.col);
      if (rect === null) continue;
      const centerX = rect.x + rect.width / 2;
      const centerY = rect.y + rect.height / 2;
      const radius = Math.max(12, Math.min(rect.width, rect.height) * 0.38);
      if (Math.hypot(point.x - centerX, point.y - centerY) <= radius) {
        return path.stableId;
      }
    }
  }
  return null;
}

/** 语义别名：调用方可按 footprint 命名，不维护第二套命中算法。 */
export const footprintStableIdAtPoint = directionPathStableIdAtPoint;

/** 预加载当前及后续翻牌可能使用的全部图片；Set 去重但不发起任何 I/O。 */
export function sceneImageSources(frame: SceneFrame): readonly string[] {
  const sources = new Set<string>();
  for (const card of frame.board.cards) {
    if (card.image !== '') sources.add(card.image);
  }
  if (frame.pet.hasPet && frame.pet.petImage !== '') sources.add(frame.pet.petImage);
  // rig 存在时也预取 atlas（回退整图仍需要 petImage，两者都进图源清单）。
  if (frame.petRig !== null && frame.petRig.atlasSrc !== '') sources.add(frame.petRig.atlasSrc);
  return [...sources];
}

/**
 * 翻面姿势（纯函数，全部由 timestamp 推导，与 motion.js flipPose 同语义）：
 * 520ms easeInOutCubic、scaleX = |cos(pi * ease)|、线性 progress >= 0.5 恰好换一次面；
 * reducedMotion 立即终态：直接换到目标面、无缩放/明暗动画。
 */
export function sceneCardFlipPose(
  flip: SceneCardFlip,
  timestamp: number,
  reducedMotion: boolean,
): SceneCardFlipPose {
  const duration = flipDuration(flip.durationMs);
  const startFace: SceneCardFace = flip.startFace === 'front' ? 'front' : 'back';
  const rawElapsed = timestamp - flip.startedAt;
  const elapsed = Number.isFinite(rawElapsed) ? Math.max(0, rawElapsed) : 0;
  const progress = clamp01(elapsed / duration);
  const eased = easeInOutCubic(progress);
  const reduced = reducedMotion === true;
  const swapped = reduced || progress >= SCENE_CARD_FLIP_MIDPOINT;
  const face: SceneCardFace = swapped ? (startFace === 'back' ? 'front' : 'back') : startFace;
  const faceSwapCount: 0 | 1 = swapped ? 1 : 0;
  if (reduced) {
    return {
      cardId: flip.cardId,
      elapsedMs: elapsed,
      durationMs: duration,
      progress,
      eased,
      face,
      faceUp: face === 'front',
      scaleX: 1,
      scaleY: 1,
      brightness: 1,
      faceSwapCount,
      reducedMotion: true,
    };
  }
  const scaleX = Math.abs(Math.cos(Math.PI * eased));
  return {
    cardId: flip.cardId,
    elapsedMs: elapsed,
    durationMs: duration,
    progress,
    eased,
    face,
    faceUp: face === 'front',
    scaleX,
    scaleY: 1 - 0.08 * Math.sin(Math.PI * eased),
    brightness: 0.62 + 0.38 * scaleX,
    faceSwapCount,
    reducedMotion: false,
  };
}

/** 取某张卡当前的翻面姿势；无条目返回 null（缺 cardFlips 即原生渲染路径）。 */
export function sceneCardFlipPoseAt(frame: SceneFrame, cardId: string): SceneCardFlipPose | null {
  const flips = frame.cardFlips;
  if (flips === undefined) return null;
  for (const flip of flips) {
    if (flip.cardId === cardId) {
      return sceneCardFlipPose(flip, frame.timestamp, frame.reducedMotion);
    }
  }
  return null;
}

/** 翻面是否仍在驱动动画：未走完且非减少动态（终态帧按事件单帧收尾）。 */
export function sceneCardFlipPoseOngoing(pose: SceneCardFlipPose): boolean {
  return !pose.reducedMotion && pose.progress < 1;
}

/** 三宠卡片几何演出：仅视觉 VM，cardRectAt/cardIdAtPoint 始终使用原布局。 */
export function sceneCardPerformanceAt(frame: SceneFrame, cardId: string): SceneCardPerformance {
  const still = { dx: 0, dy: 0, rotation: 0, stamp: null, scanned: false, illuminated: 0 } as const;
  const index = frame.board.cards.findIndex((card) => card.id === cardId);
  const card = frame.board.cards[index];
  if (card === undefined) return still;
  // 通用配对只读真实 board.matched：同水果双卡轻靠拢并保留角章，命中矩形不变。
  if (card.matched) {
    const partnerIndex = frame.board.cards.findIndex((entry, otherIndex) => otherIndex !== index
      && entry.matched && entry.symbol === card.symbol);
    if (partnerIndex >= 0) return { dx: partnerIndex < index ? -2.5 : 2.5, dy: 0,
      rotation: 0, stamp: 'pair', scanned: true, illuminated: 0 };
  }
  const choreography = frame.petRig?.choreography;
  if (choreography === undefined) return still;
  const { effect, phase } = choreography;
  if (phase === 'idle') return still;
  const progress = frame.reducedMotion ? 1 : Math.min(1, Math.max(0,
    (choreography.timestamp - choreography.startedAt) / Math.max(1, choreography.durationMs)));
  let scanned = false;
  let illuminated: 0 | 1 | 2 = 0;
  let target = false;
  if (effect.kind === 'candidates') {
    const candidateIndex = effect.candidateIds.indexOf(cardId);
    if (candidateIndex < 0) return still;
    const scan = progress * Math.max(1, effect.candidateIds.length);
    scanned = phase === 'resolve' || candidateIndex < Math.floor(scan + 0.0001);
    target = candidateIndex === Math.min(effect.candidateIds.length - 1, Math.floor(scan));
    return { dx: 0, dy: target && !frame.reducedMotion ? -2 : 0,
      rotation: target && !frame.reducedMotion ? (candidateIndex % 2 ? -0.025 : 0.025) : 0,
      stamp: scanned ? 'leaf' : null, scanned, illuminated: 0 };
  }
  if (effect.kind === 'direction') {
    // 多路径 overlay 只画公开 VM；禁止再用 rowDelta 反推并单独动画真实同伴。
    if (frame.directionOverlay !== null) return still;
    if (cardId !== effect.anchorId) {
      const anchorIndex = frame.board.cards.findIndex((entry) => entry.id === effect.anchorId);
      const targetIndex = anchorIndex + effect.rowDelta * frame.board.columns + effect.columnDelta;
      if (index !== targetIndex) return still;
    }
    target = cardId !== effect.anchorId;
    return { dx: 0, dy: target && !frame.reducedMotion ? -3 * Math.sin(progress * Math.PI) : 0,
      rotation: target && !frame.reducedMotion
        ? Math.sign(effect.columnDelta || effect.rowDelta) * 0.055 * Math.sin(progress * Math.PI * 2) : 0,
      stamp: null, scanned: false, illuminated: 0 };
  }
  const revealIndex = effect.revealedIds.indexOf(cardId);
  if (revealIndex < 0) return still;
  illuminated = phase === 'casting' && progress < 0.2 && revealIndex === 1 ? 0 : revealIndex === 0 ? 1 : 2;
  const resolving = phase === 'resolve';
  const pair = resolving || card.matched;
  return { dx: pair && !frame.reducedMotion ? (revealIndex === 0 ? 3 : -3) : 0,
    dy: frame.reducedMotion ? 0 : -4 * Math.sin(progress * Math.PI),
    rotation: 0, stamp: pair ? 'pair' : null, scanned: true, illuminated };
}

/** 失配的短促摇头只消费 board.mismatch；原翻面链负责真正盖回。 */
export function sceneCardMismatchOffset(frame: SceneFrame, cardId: string): number {
  if (frame.reducedMotion) return 0;
  const card = frame.board.cards.find((entry) => entry.id === cardId);
  if (card?.mismatch !== true) return 0;
  return Math.sin(frame.timestamp / 38) * 2.2;
}

/**
 * 只有进行中的技能演出、未完成的翻面或显式开启的环境动效需要连续 RAF；
 * 静态棋盘与减少动态均按事件单帧重绘（reducedMotion 恒 false，不破坏原 RAF=0 门槛）。
 */
export function sceneFrameNeedsContinuousFrames(frame: SceneFrame): boolean {
  if (frame.reducedMotion) return false;
  if (frame.scene !== null && frame.ambientMotion) return true;
  if (
    frame.skill.effect !== null &&
    (frame.skill.phase === 'casting' || frame.skill.phase === 'active')
  ) {
    return true;
  }
  const flips = frame.cardFlips;
  if (flips === undefined) return false;
  for (const flip of flips) {
    if (sceneCardFlipPoseOngoing(sceneCardFlipPose(flip, frame.timestamp, false))) {
      return true;
    }
  }
  return false;
}

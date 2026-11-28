// 生产逐帧驱动：把真实 SceneFrame 快照转换为 PetRig/卡片翻面纯渲染 VM。
// 不读取或修改 GameState，不创建 Image、RAF 或定时器；资源与调度仍全部归 StageHost。
// 时间轴复用 design/canvas-lab/app.mjs createPetRigDriver 的语义，翻面差分复用
// browser-stage-host.mjs 的规则，但两类易失状态都集中在本适配器，宿主不解释业务相位。

import * as petRigMotion from './pet-rig-motion';
import {
  getSkillPresentation,
  type SkillPhase,
} from '../shared/skill-presentation';
import {
  SCENE_CARD_FLIP_DURATION_MS,
  scenePetRigDestRect,
  type SceneCardFlip,
  type SceneFrame,
  type ScenePetRig,
  type ScenePetRigPart,
} from './scene-frame';
import { normalizeSceneTheme } from './scene-theme';
import {
  PET_RIG_MANIFEST,
  type PetRigManifest,
} from './pet-rig-manifest';
import { PET_RIG_ATLAS_ASSETS } from '../../utils/pet-rig-assets';
import type { PetSkillEffect } from '../../utils/game';

export interface ProductionPetRigMotion {
  readonly PHASES: typeof petRigMotion.PHASES;
  readonly buildTimeline: typeof petRigMotion.buildTimeline;
  readonly sampleTimeline: typeof petRigMotion.sampleTimeline;
}

export type ProductionAnimatedPhase = Exclude<SkillPhase, 'idle'>;

export interface ProductionPetRigPhaseWindows {
  readonly casting: number;
  readonly active: number;
  readonly resolve: number;
}

export interface ProductionFrameDriverOptions {
  readonly manifest?: PetRigManifest | null;
  /** key = petId，value = SceneImageCache/atlasSrc 共用的加载路径。 */
  readonly atlases?: Readonly<Record<string, string>> | null;
  readonly motion?: ProductionPetRigMotion | null;
  readonly phaseWindows?: Partial<ProductionPetRigPhaseWindows>;
  readonly flipDurationMs?: number;
}

export interface ProductionFrameDriverSnapshot {
  readonly available: boolean;
  readonly petId: string | null;
  readonly phase: SkillPhase;
  readonly startedAt: number | null;
  readonly epoch: number | null;
  readonly timeMs: number | null;
  readonly durationMs: number | null;
  readonly reducedMotion: boolean | null;
  readonly parts: number;
  readonly effectKind: PetSkillEffect['kind'] | null;
  readonly pendingFlips: number;
}

export interface ProductionFrameDriver {
  /** 与 Lab createPetRigDriver 同形的状态观察入口；不构造或猜测 effect。 */
  observe(
    petId: string | null,
    phase: SkillPhase,
    epoch: number,
    timestamp: number,
    reducedMotion: boolean,
    effect?: PetSkillEffect | null,
  ): void;
  /** 只采样当前已观察状态；不读取图片缓存。 */
  sample(timestamp: number, reducedMotion: boolean): ScenePetRig | null;
  /** 状态流推帧入口：观察相位/epoch、比较 faceUp 并生成完整渲染帧。 */
  setFrame(frame: SceneFrame, epoch?: number): SceneFrame;
  /** StageHost enrichFrame：RAF 推进 timestamp 后重采样，不重新观察业务状态。 */
  enrichFrame(frame: SceneFrame): SceneFrame;
  /** StageHost cleanupFrame：清理翻面终态/离盘项，在调度判定前执行。 */
  cleanupFrame(frame: SceneFrame): SceneFrame;
  /** resolve 收尾是 sceneFrameNeedsContinuousFrames 之外的唯一扩展。 */
  isOngoing(timestamp: number, reducedMotion: boolean): boolean;
  continuousExtra(frame: SceneFrame): boolean;
  reset(): void;
  getSnapshot(): ProductionFrameDriverSnapshot;
}

export const PRODUCTION_PET_RIG_PHASES: readonly SkillPhase[] = [
  'idle',
  'casting',
  'active',
  'resolve',
];

/** 三宠 atlas 路径只来自生产资源分包清单，不读取 design，也不复制进主包。 */
export const PRODUCTION_PET_RIG_ATLASES: Readonly<Record<string, string>> = Object.freeze(
  PET_RIG_ATLAS_ASSETS.reduce<Record<string, string>>((paths, asset) => {
    paths[asset.petId] = asset.path;
    return paths;
  }, {}),
);

/** casting=260ms、active=940ms、resolve=900ms；与真实技能演出和 motion.js 同钟。 */
export function productionPetRigPhaseWindows(
  motion: ProductionPetRigMotion = petRigMotion,
): ProductionPetRigPhaseWindows {
  const presentation = getSkillPresentation('pu-tong', 'casting');
  return {
    casting: presentation.castingDurationMs,
    active: presentation.resolveAfterMs - presentation.castingDurationMs,
    resolve: motion.PHASES.resolve.durationMs,
  };
}

function finiteTimestamp(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function normalizedPhase(phase: SkillPhase): SkillPhase {
  return PRODUCTION_PET_RIG_PHASES.includes(phase) ? phase : 'idle';
}

function validWindow(value: number | null): value is number {
  return value !== null && Number.isFinite(value) && value > 0;
}

function frameCardFaces(frame: SceneFrame): ReadonlyMap<string, boolean> {
  const faces = new Map<string, boolean>();
  for (const card of frame.board.cards) faces.set(card.id, card.faceUp === true);
  return faces;
}

function isFreshDeal(frame: SceneFrame): boolean {
  return frame.board.cards.some((card) => card.preview === true);
}

/** 聚焦/放大仅产生 ScenePetRig VM，不改 companion、棋盘或命中布局。 */
export function decorateProductionPetRig(
  frame: SceneFrame,
  rig: ScenePetRig | null,
): ScenePetRig | null {
  if (rig === null) return null;
  const destRect = scenePetRigDestRect({ ...frame, petRig: rig });
  const focused = rig.phase === 'casting' || rig.phase === 'active' || rig.phase === 'resolve';
  return {
    ...rig,
    destRect,
    spotlight: focused && !frame.reducedMotion
      ? {
          x: destRect.x + destRect.width / 2,
          y: destRect.y + destRect.height / 2,
          radius: Math.max(destRect.width, destRect.height) * 0.62,
          alpha: rig.phase === 'resolve' ? 0.18 : 0.38,
        }
      : undefined,
  };
}

export function createProductionFrameDriver(
  options: ProductionFrameDriverOptions = {},
): ProductionFrameDriver {
  const manifest = options.manifest === undefined ? PET_RIG_MANIFEST : options.manifest;
  const atlases = options.atlases === undefined ? PRODUCTION_PET_RIG_ATLASES : options.atlases;
  const motion = options.motion === undefined ? petRigMotion : options.motion;
  const windows = productionPetRigPhaseWindows(motion ?? petRigMotion);
  const configuredWindows = options.phaseWindows ?? {};
  const flipDurationMs = options.flipDurationMs !== undefined
    && Number.isFinite(options.flipDurationMs)
    && options.flipDurationMs > 0
    ? options.flipDurationMs
    : SCENE_CARD_FLIP_DURATION_MS;
  const usable = manifest !== null && atlases !== null && motion !== null
    && typeof motion.buildTimeline === 'function'
    && typeof motion.sampleTimeline === 'function'
    && manifest.pets !== null && typeof manifest.pets === 'object';
  const timelines = new Map<string, petRigMotion.PetRigTimeline>();
  const cardFlips = new Map<string, SceneCardFlip>();
  const current: {
    epoch: number | null;
    petId: string | null;
    phase: SkillPhase;
    startedAt: number | null;
    effect: PetSkillEffect | null;
  } = { epoch: null, petId: null, phase: 'idle', startedAt: null, effect: null };
  let previousFrame: SceneFrame | null = null;
  let resolveSettled = false;
  let lastSample: Pick<
    ProductionFrameDriverSnapshot,
    'timeMs' | 'durationMs' | 'reducedMotion' | 'parts' | 'effectKind'
  > = { timeMs: null, durationMs: null, reducedMotion: null, parts: 0, effectKind: null };

  function phaseDuration(phase: SkillPhase): number {
    return motion?.PHASES[phase]?.durationMs ?? 0;
  }

  function windowOf(phase: SkillPhase): number | null {
    if (phase === 'resolve') return configuredWindows.resolve ?? windows.resolve;
    if (phase === 'casting') return configuredWindows.casting ?? windows.casting;
    if (phase === 'active') return configuredWindows.active ?? windows.active;
    return null;
  }

  function timelineFor(petId: string, phase: SkillPhase): petRigMotion.PetRigTimeline {
    if (manifest === null || motion === null) throw new Error('PetRig motion is unavailable');
    const key = `${petId}:${phase}`;
    const cached = timelines.get(key);
    if (cached !== undefined) return cached;
    const timeline = motion.buildTimeline(manifest, petId, phase);
    timelines.set(key, timeline);
    return timeline;
  }

  function resetPerformance(): void {
    current.phase = 'idle';
    current.startedAt = null;
    current.effect = null;
    resolveSettled = false;
  }

  function elapsedAt(timestamp: number): number {
    if (current.startedAt === null) return 0;
    return Math.max(0, finiteTimestamp(timestamp) - current.startedAt);
  }

  function resolveHoldExpired(timestamp: number): boolean {
    if (current.phase !== 'resolve') return false;
    const duration = windowOf('resolve');
    return validWindow(duration) && elapsedAt(timestamp) >= duration;
  }

  function rigTimeAt(timestamp: number): number {
    if (current.phase === 'idle') {
      const duration = phaseDuration('idle');
      return duration > 0 ? Math.max(0, finiteTimestamp(timestamp)) % duration : 0;
    }
    const duration = phaseDuration(current.phase);
    const window = windowOf(current.phase);
    const elapsed = elapsedAt(timestamp);
    if (!validWindow(window)) return Math.min(elapsed, duration);
    return Math.min(duration, (elapsed / window) * duration);
  }

  function observe(
    petId: string | null,
    phase: SkillPhase,
    epoch: number,
    timestamp: number,
    reducedMotion: boolean,
    effect: PetSkillEffect | null = null,
  ): void {
    // reducedMotion 只改变采样终态与连续帧判定，不改变真实业务相位观察。
    void reducedMotion;
    if (current.epoch !== null && epoch !== current.epoch) resetPerformance();
    current.epoch = epoch;
    if (petId !== current.petId) {
      current.petId = petId;
      resetPerformance();
    }
    const next = normalizedPhase(phase);
    if (next !== 'idle') {
      if (current.phase !== next) {
        current.phase = next;
        current.startedAt = finiteTimestamp(timestamp);
      }
      if (effect !== null) current.effect = effect;
      return;
    }
    // 控制器先回 idle 时，仅 resolve 可在同 epoch 内补满收尾；其余相位立即撤回。
    if (current.phase === 'resolve') {
      if (resolveHoldExpired(timestamp)) resetPerformance();
      return;
    }
    if (current.phase !== 'idle') resetPerformance();
  }

  function sample(timestamp: number, reducedMotion: boolean): ScenePetRig | null {
    if (!usable || manifest === null || atlases === null || current.petId === null) return null;
    const pet = manifest.pets[current.petId];
    const atlasSrc = atlases[current.petId];
    if (pet === undefined || typeof atlasSrc !== 'string' || atlasSrc === '') return null;
    // 收尾越过窗口时保留一张终态 resolve；再次采样才回 idle，避免最后一帧跳变。
    if (current.phase === 'resolve' && resolveHoldExpired(timestamp)) {
      if (resolveSettled) resetPerformance();
      else resolveSettled = true;
    }
    const phase = current.phase;
    const sampled = motion!.sampleTimeline(
      timelineFor(current.petId, phase),
      rigTimeAt(timestamp),
      { reducedMotion: reducedMotion === true },
    );
    const parts: ScenePetRigPart[] = [];
    for (const part of pet.parts) {
      const state = sampled.parts[part.id];
      if (state === undefined) continue;
      const origin = part.localOrigin;
      const rect = part.sourceRect;
      const pivot = part.pivot;
      parts.push({
        id: part.id,
        zIndex: part.zIndex,
        sourceRect: { ...rect },
        pivot: {
          x: pivot.x - origin.x + rect.x,
          y: pivot.y - origin.y + rect.y,
        },
        translate: {
          x: origin.x - rect.x + state.translate.x,
          y: origin.y - rect.y + state.translate.y,
        },
        rotate: state.rotate,
        scale: { ...state.scale },
        opacity: state.opacity,
      });
    }
    lastSample = {
      timeMs: sampled.timeMs,
      durationMs: sampled.durationMs,
      reducedMotion: sampled.reducedMotion === true,
      parts: parts.length,
      effectKind: current.effect?.kind ?? null,
    };
    return {
      atlasSrc,
      petId: current.petId,
      phase,
      timeMs: sampled.timeMs,
      durationMs: sampled.durationMs,
      epoch: current.epoch ?? undefined,
      parts,
      choreography: current.effect === null || current.startedAt === null ? undefined : {
        effect: current.effect,
        phase,
        startedAt: current.startedAt,
        timestamp: finiteTimestamp(timestamp),
        durationMs: windowOf(current.phase) ?? sampled.durationMs,
      },
    };
  }

  function pruneCardFlips(frame: SceneFrame): void {
    const faces = frameCardFaces(frame);
    const timestamp = finiteTimestamp(frame.timestamp);
    for (const [id, entry] of cardFlips) {
      // 与 BrowserStageHost.cardFlipDurationMs(entry) 同口径：条目时长优先，
      // 非法/缺省才回落驱动默认值（正常翻面仍为 520ms），避免错配终态清理时刻。
      const durationMs = entry.durationMs !== undefined && Number.isFinite(entry.durationMs)
        && entry.durationMs > 0 ? entry.durationMs : flipDurationMs;
      if (!faces.has(id) || timestamp >= entry.startedAt + durationMs) cardFlips.delete(id);
    }
  }

  function syncCardFlips(previous: SceneFrame | null, next: SceneFrame): void {
    if (next.reducedMotion || isFreshDeal(next)) {
      cardFlips.clear();
      return;
    }
    const nextFaces = frameCardFaces(next);
    if (previous !== null) {
      const previousFaces = frameCardFaces(previous);
      for (const [id, faceUp] of nextFaces) {
        const oldFace = previousFaces.get(id);
        if (oldFace !== undefined && oldFace !== faceUp) {
          // 同卡中途反向也整条替换；startedAt 只取新 SceneFrame 的同钟 timestamp。
          cardFlips.set(id, {
            cardId: id,
            startFace: oldFace ? 'front' : 'back',
            startedAt: finiteTimestamp(next.timestamp),
            durationMs: flipDurationMs,
          });
        }
      }
    }
    pruneCardFlips(next);
  }

  function composeFrame(frame: SceneFrame): SceneFrame {
    const rig = decorateProductionPetRig(
      frame,
      sample(frame.timestamp, frame.reducedMotion),
    );
    return {
      ...frame,
      scene: normalizeSceneTheme(frame.scene),
      cardFlips: [...cardFlips.values()],
      // 资源不可用/atlas 路径缺失时明确回退现有 petImage 整图路径。
      petRig: rig,
    };
  }

  function setFrame(frame: SceneFrame, epoch?: number): SceneFrame {
    const nextEpoch = epoch ?? current.epoch ?? 0;
    const petId = frame.pet.hasPet && frame.pet.petId !== '' ? frame.pet.petId : null;
    const epochChanged = current.epoch !== null && current.epoch !== nextEpoch;
    const petChanged = previousFrame !== null && previousFrame.pet.petId !== frame.pet.petId;
    observe(petId, frame.skill.phase, nextEpoch, frame.timestamp, frame.reducedMotion, frame.skill.effect);
    if (epochChanged || petChanged) cardFlips.clear();
    syncCardFlips(epochChanged || petChanged ? null : previousFrame, frame);
    previousFrame = frame;
    return composeFrame(frame);
  }

  function enrichFrame(frame: SceneFrame): SceneFrame {
    if (frame.reducedMotion) cardFlips.clear();
    return composeFrame(frame);
  }

  function cleanupFrame(frame: SceneFrame): SceneFrame {
    if (frame.reducedMotion) cardFlips.clear();
    else pruneCardFlips(frame);
    return { ...frame, cardFlips: [...cardFlips.values()] };
  }

  function isOngoing(timestamp: number, reducedMotion: boolean): boolean {
    if (!usable || reducedMotion || current.phase !== 'resolve') return false;
    return !resolveHoldExpired(timestamp);
  }

  function reset(): void {
    resetPerformance();
    current.epoch = null;
    current.petId = null;
    previousFrame = null;
    cardFlips.clear();
    lastSample = { timeMs: null, durationMs: null, reducedMotion: null, parts: 0, effectKind: null };
  }

  function getSnapshot(): ProductionFrameDriverSnapshot {
    return {
      available: usable,
      petId: current.petId,
      phase: current.phase,
      startedAt: current.startedAt,
      epoch: current.epoch,
      ...lastSample,
      pendingFlips: cardFlips.size,
    };
  }

  return {
    observe,
    sample,
    setFrame,
    enrichFrame,
    cleanupFrame,
    isOngoing,
    continuousExtra: (frame) => isOngoing(frame.timestamp, frame.reducedMotion),
    reset,
    getSnapshot,
  };
}

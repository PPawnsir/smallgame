// PetRig 动作模块类型声明（task-mwskygv0）：
// 本声明描述 components/canvas-stage/pet-rig-motion.js 的完整公共 API——
// 该文件是 design/canvas-assets/pet-rig/motion.js 的逐字节原样副本
// （SHA256 84f669faaf265a5c7c6d9276a773bf911333dd2549e94e45ff695621cec20947），
// 动作数据一律不改写；运行时契约以 design 侧 pet-rig.test.mjs 与
// tests/pet-rig-motion.test.ts 共同锁定。
//
// 运行形态：CommonJS `module.exports = api`（键集与下方命名导出一一对应），
// 浏览器侧另挂 root.PetRigMotion 全局；微信运行包按 CommonJS 加载，
// Vitest 经 createRequire 消费，均与 esModuleInterop 兼容。
// motion 本体保持纯函数（无 DOM/计时器/图片/副作用），manifest 数据由
// pet-rig-manifest.ts 提供（PetRigManifest 结构满足 PetRigMotionManifest）。

/** 平移通道（源像素）。 */
export interface PetRigTranslate {
  x: number;
  y: number;
}

/** 缩放通道（x/y 独立）。 */
export interface PetRigScale {
  x: number;
  y: number;
}

/** 单部件完整变换状态：motion 采样输出的唯一四个通道。 */
export interface PetRigPartState {
  translate: PetRigTranslate;
  rotate: number;
  scale: PetRigScale;
  opacity: number;
}

/** 关键帧补丁：缺省字段沿用 baseState（initialOpacity 等）。 */
export interface PetRigStatePatch {
  translate?: Partial<PetRigTranslate>;
  rotate?: number;
  scale?: Partial<PetRigScale>;
  opacity?: number;
}

/** 相位名（与 motion.js PHASES 键一致，顺序 idle→casting→active→resolve）。 */
export type PetRigPhaseName = 'idle' | 'casting' | 'active' | 'resolve';

/** 单相位规格。 */
export interface PetRigPhaseSpec {
  /** 相位时长（毫秒）。 */
  durationMs: number;
  /** 仅 idle 为 true：循环取模；其余相位单次播放。 */
  loop: boolean;
  /** 轨道默认缓动名（EASINGS 键）。 */
  easing: string;
}

/** 缓动函数：t∈[0,1] → 映射后的进度。 */
export type PetRigEasingFn = (t: number) => number;

/** 单部件单相位的轨道。 */
export interface PetRigTrack {
  /** 与所属相位时长一致。 */
  durationMs: number;
  easing: string;
  /** 按 timeMs 升序；首帧恒在 0、末帧恒在 durationMs。 */
  keyframes: PetRigKeyframe[];
}

/** 关键帧：时刻 + 完整状态 + 可选帧级缓动覆盖。 */
export interface PetRigKeyframe {
  timeMs: number;
  state: PetRigPartState;
  easing?: string;
}

/** buildTimeline 读取的 manifest 最小投影（id/role/keyPose/initialOpacity）。 */
export interface PetRigMotionManifestPart {
  id: string;
  role?: string;
  keyPose?: boolean;
  initialOpacity: number;
}

/** buildTimeline/sampleMotion 的 manifest 入参形状。 */
export interface PetRigMotionManifest {
  pets: Readonly<Record<string, { parts: ReadonlyArray<PetRigMotionManifestPart> }>>;
}

/** buildTimeline 产物：逐部件轨道表。 */
export interface PetRigTimeline {
  petId: string;
  phase: PetRigPhaseName;
  durationMs: number;
  loop: boolean;
  easing: string;
  tracks: Record<string, PetRigTrack>;
}

/** sampleTimeline/sampleMotion 选项。 */
export interface PetRigSampleOptions {
  /** true：忽略 timeMs 直接取相位静态终态（reducedMotion 契约）。 */
  reducedMotion?: boolean;
}

/** 采样结果：某时刻所有部件的状态快照。 */
export interface PetRigSample {
  petId: string;
  phase: PetRigPhaseName;
  durationMs: number;
  timeMs: number;
  progress: number;
  reducedMotion: boolean;
  parts: Record<string, PetRigPartState>;
}

/** 四相位规格表（idle 2400 / casting 900 / active 1200 / resolve 900）。 */
export const PHASES: Readonly<Record<PetRigPhaseName, PetRigPhaseSpec>>;

/** 内置缓动表（linear / sineInOut / easeOutCubic / easeInOutCubic）。 */
export const EASINGS: Readonly<Record<string, PetRigEasingFn>>;

/** 构建时间轴；未知相位或未知 petId 抛错。纯函数，不改 manifest。 */
export function buildTimeline(
  manifest: PetRigMotionManifest,
  petId: string,
  phase: PetRigPhaseName,
): PetRigTimeline;

/** 单轨道采样（timeMs 钳制到 0..durationMs，含关键帧插值与缓动）。 */
export function sampleTrack(track: PetRigTrack, timeMs: number): PetRigPartState;

/** 整条时间轴采样；reducedMotion 时取终态；loop 相位对 timeMs 取模。 */
export function sampleTimeline(
  timeline: PetRigTimeline,
  timeMs: number,
  options?: PetRigSampleOptions,
): PetRigSample;

/** 便捷入口：buildTimeline + sampleTimeline。 */
export function sampleMotion(
  manifest: PetRigMotionManifest,
  petId: string,
  phase: PetRigPhaseName,
  timeMs: number,
  options?: PetRigSampleOptions,
): PetRigSample;

// UMD 全局挂载（浏览器 root.PetRigMotion；小程序/Node 走 module.exports）。
declare global {
  // eslint-disable-next-line no-var
  var PetRigMotion: {
    PHASES: typeof PHASES;
    EASINGS: typeof EASINGS;
    buildTimeline: typeof buildTimeline;
    sampleTrack: typeof sampleTrack;
    sampleTimeline: typeof sampleTimeline;
    sampleMotion: typeof sampleMotion;
  };
}

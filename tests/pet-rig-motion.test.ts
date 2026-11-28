// PetRig 共享动作与生产部件清单验收（task-mwskygv0）：
// 1) components/canvas-stage/pet-rig-motion.js 必须是 design 母版 motion.js 的
//    逐字节副本（整段 Buffer + SHA256 锁定，不得重写动作）；
// 2) pet-rig-manifest.ts 必须由真实 design manifest.json 投影生成（本测试现场
//    重新推导同样投影并逐字段 deep equal，手抄/漂移当场失败），atlas 路径与
//    task-mwrsgjvn-3 的 utils/pet-rig-assets 契约逐项兼容；
// 3) PHASES / 三宠 casting·active·resolve 采样 / 逗号尾连续动作 / 团翼仔合环 /
//    reducedMotion 终态全部用这份生产副本 + 生产清单驱动（不 import design）。
// @ts-expect-error -- node:crypto 仅在 Vitest 进程使用
import { createHash } from 'node:crypto';
// @ts-expect-error -- node:fs 仅在 Vitest 进程使用
import fs from 'node:fs';
// @ts-expect-error -- node:module 仅在 Vitest 进程使用
import { createRequire } from 'node:module';
// @ts-expect-error -- node:path 仅在 Vitest 进程使用
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PET_RIG_MANIFEST,
  PET_RIG_MANIFEST_SOURCE,
  PET_RIG_PART_TOTAL,
  PET_RIG_PET_IDS,
  getPetRigPet,
} from '../miniprogram/components/canvas-stage/pet-rig-manifest';
import type {
  PetRigPhaseName,
  PetRigSample,
  PetRigSampleOptions,
} from '../miniprogram/components/canvas-stage/pet-rig-motion';
import { getPetRigAtlasAsset } from '../miniprogram/utils/pet-rig-assets';

// UMD/CJS 动作副本用 createRequire 加载（与 design 侧 pet-rig.test.mjs 同口径），
// 不依赖打包器对 UMD 文件的互操作猜测；类型取自同目录 pet-rig-motion.d.ts。
// import.meta.url 的类型来自 Node/DOM 运行环境（tsconfig lib 仅 ES2020），此处窄化断言。
const requireCjs = createRequire((import.meta as unknown as { url: string }).url);
const motion = requireCjs('../miniprogram/components/canvas-stage/pet-rig-motion.js') as
  typeof import('../miniprogram/components/canvas-stage/pet-rig-motion');

const APP_ROOT = path.resolve('.');
const MINIPROGRAM_ROOT = path.join(APP_ROOT, 'miniprogram');
const DESIGN_ROOT = path.join(APP_ROOT, 'design', 'canvas-assets', 'pet-rig');
const RUNTIME_MOTION_PATH = path.join(
  MINIPROGRAM_ROOT, 'components', 'canvas-stage', 'pet-rig-motion.js',
);
const DESIGN_MOTION_PATH = path.join(DESIGN_ROOT, 'motion.js');
const DESIGN_MOTION_SHA256 = '84f669faaf265a5c7c6d9276a773bf911333dd2549e94e45ff695621cec20947';

// node:crypto 未装 @types/node：以 any 参与运行期计算，字节事实由断言锁死。
const sha256 = (buffer: Uint8Array): string =>
  (createHash('sha256') as { update(data: Uint8Array): { digest(enc: string): string } })
    .update(buffer)
    .digest('hex');

const PET_IDS = ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai'] as const;
const PHASE_NAMES = ['idle', 'casting', 'active', 'resolve'] as const;
const PHASE_DURATIONS: Readonly<Record<PetRigPhaseName, number>> = {
  idle: 2400, casting: 900, active: 1200, resolve: 900,
};
const momentTime = (phase: PetRigPhaseName, progress: number): number =>
  Math.round(progress * PHASE_DURATIONS[phase]);
const sample = (
  petId: string,
  phase: PetRigPhaseName,
  timeMs: number,
  options?: PetRigSampleOptions,
): PetRigSample => motion.sampleMotion(PET_RIG_MANIFEST, petId, phase, timeMs, options);

describe('pet-rig-motion.js 是 design 母版 motion.js 的逐字节副本', () => {
  it('字节长度、整段 Buffer 与 SHA256 完全相等（不重写动作）', () => {
    const runtime = fs.readFileSync(RUNTIME_MOTION_PATH);
    const design = fs.readFileSync(DESIGN_MOTION_PATH);
    expect(runtime.length).toBe(design.length);
    expect(runtime.equals(design)).toBe(true);
    expect(sha256(runtime)).toBe(sha256(design));
    expect(sha256(runtime)).toBe(DESIGN_MOTION_SHA256);
  });

  it('保持纯函数契约：无 RAF/计时器/DOM/网络/图片能力', () => {
    const source = fs.readFileSync(RUNTIME_MOTION_PATH, 'utf8') as string;
    expect(source).not.toMatch(
      /requestAnimationFrame|setTimeout|setInterval|document\.|new Image|fetch\(|XMLHttpRequest/,
    );
  });
});

describe('PHASES 与 EASINGS 契约', () => {
  it('四相位键序、时长、循环与缓动名', () => {
    expect(Object.keys(motion.PHASES)).toEqual(['idle', 'casting', 'active', 'resolve']);
    for (const phase of PHASE_NAMES) {
      expect(motion.PHASES[phase].durationMs).toBe(PHASE_DURATIONS[phase]);
      expect(motion.PHASES[phase].loop).toBe(phase === 'idle');
      expect(typeof motion.EASINGS[motion.PHASES[phase].easing]).toBe('function');
    }
  });

  it('内置缓动端点保号：恒等映射与 0/1 端点', () => {
    expect(Object.keys(motion.EASINGS).sort()).toEqual([
      'easeInOutCubic', 'easeOutCubic', 'linear', 'sineInOut',
    ]);
    expect(motion.EASINGS.linear(0.25)).toBe(0.25);
    expect(motion.EASINGS.sineInOut(0)).toBe(0);
    expect(motion.EASINGS.sineInOut(1)).toBe(1);
    expect(motion.EASINGS.sineInOut(0.5)).toBeCloseTo(0.5, 10);
    expect(motion.EASINGS.easeOutCubic(0)).toBe(0);
    expect(motion.EASINGS.easeOutCubic(1)).toBe(1);
    expect(motion.EASINGS.easeInOutCubic(0.5)).toBe(0.5);
  });
});

describe('三宠 casting/active/resolve 时间轴与采样（生产副本 + 生产清单驱动）', () => {
  it('buildTimeline：时长/循环/轨道键集与部件 id 完全一致，关键帧单调夹住时长', () => {
    for (const petId of PET_IDS) {
      const partIds = PET_RIG_MANIFEST.pets[petId].parts.map((part) => part.id);
      for (const phase of ['casting', 'active', 'resolve'] as const) {
        const timeline = motion.buildTimeline(PET_RIG_MANIFEST, petId, phase);
        expect(timeline.petId).toBe(petId);
        expect(timeline.phase).toBe(phase);
        expect(timeline.durationMs).toBe(PHASE_DURATIONS[phase]);
        expect(timeline.loop).toBe(false);
        expect(Object.keys(timeline.tracks).sort()).toEqual([...partIds].sort());
        for (const track of Object.values(timeline.tracks)) {
          expect(track.durationMs).toBe(PHASE_DURATIONS[phase]);
          expect(track.keyframes.length).toBeGreaterThanOrEqual(2);
          expect(track.keyframes[0].timeMs).toBe(0);
          expect(track.keyframes[track.keyframes.length - 1].timeMs).toBe(PHASE_DURATIONS[phase]);
          for (let i = 1; i < track.keyframes.length; i += 1) {
            expect(track.keyframes[i].timeMs).toBeGreaterThan(track.keyframes[i - 1].timeMs);
          }
          for (const frame of track.keyframes) {
            for (const channel of ['translate', 'rotate', 'scale', 'opacity']) {
              expect(frame.state[channel as keyof typeof frame.state]).toBeDefined();
            }
            expect(frame.state.opacity).toBeGreaterThanOrEqual(0);
            expect(frame.state.opacity).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  });

  it('采样通道白名单、数值有限、opacity 合法、时间钳制与确定性', () => {
    for (const petId of PET_IDS) {
      for (const phase of ['casting', 'active', 'resolve'] as const) {
        const duration = PHASE_DURATIONS[phase];
        for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
          const parts = sample(petId, phase, momentTime(phase, progress)).parts;
          expect(Object.keys(parts).length).toBe(PET_RIG_MANIFEST.pets[petId].parts.length);
          for (const [partId, state] of Object.entries(parts)) {
            expect(Object.keys(state).sort()).toEqual(['opacity', 'rotate', 'scale', 'translate']);
            expect(Number.isFinite(state.translate.x)).toBe(true);
            expect(Number.isFinite(state.translate.y)).toBe(true);
            expect(Number.isFinite(state.rotate)).toBe(true);
            expect(Number.isFinite(state.scale.x)).toBe(true);
            expect(Number.isFinite(state.scale.y)).toBe(true);
            expect(state.opacity).toBeGreaterThanOrEqual(0);
            expect(state.opacity).toBeLessThanOrEqual(1);
            expect(partId.length).toBeGreaterThan(0);
          }
        }
        expect(sample(petId, phase, 123)).toEqual(sample(petId, phase, 123));
        expect(sample(petId, phase, duration).timeMs).toBe(duration);
        expect(sample(petId, phase, 99999).timeMs).toBe(duration);
        expect(sample(petId, phase, -5).timeMs).toBe(0);
      }
    }
  });

  it('idle 循环取模：整周期钳制-取模语义（2400 与越界时刻都回 0），正弦呼吸在 600ms 到达 -6', () => {
    for (const petId of PET_IDS) {
      // motion.js 语义：先 clamp 到 [0, duration] 再取模，故 2400 与越界值都回到 0 时刻。
      expect(sample(petId, 'idle', 2400).timeMs).toBe(0);
      expect(sample(petId, 'idle', 2400 + 123).timeMs).toBe(0);
      expect(sample(petId, 'idle', 0).parts).toEqual(sample(petId, 'idle', 2400).parts);
      expect(sample(petId, 'idle', 0).parts).toEqual(sample(petId, 'idle', 2523).parts);
      expect(sample(petId, 'idle', 0).parts.body.translate.y).toBe(0);
      expect(sample(petId, 'idle', 600).parts.body.translate.y).toBe(-6);
    }
  });

  it('采样全程不改动 manifest（含 pivot/zIndex 契约）', () => {
    const before = JSON.stringify(PET_RIG_MANIFEST);
    for (const petId of PET_IDS) {
      for (const phase of PHASE_NAMES) {
        for (let t = 0; t <= PHASE_DURATIONS[phase]; t += 25) sample(petId, phase, t);
        sample(petId, phase, 321, { reducedMotion: true });
      }
    }
    expect(JSON.stringify(PET_RIG_MANIFEST)).toBe(before);
  });

  it('未知相位/未知宠物抛错，不静默产出空时间轴', () => {
    const bogusPhase = 'bogus' as unknown as PetRigPhaseName;
    expect(() => motion.buildTimeline(PET_RIG_MANIFEST, 'pu-tong', bogusPhase)).toThrow(
      /Unknown PetRig phase/,
    );
    expect(() => motion.sampleMotion(PET_RIG_MANIFEST, 'ghost', 'idle', 0)).toThrow(
      /Unknown PetRig pet/,
    );
  });
});

describe('逗号尾连续动作：蓄力 casting、侧身连续 active、开心回落 resolve', () => {
  const dou = (phase: PetRigPhaseName, progress: number) =>
    sample('dou-hao-wei', phase, momentTime(phase, progress)).parts;

  it('casting：中段蓄力压低（y≥9、纵向压缩、尾/双鳍卷起），终态保持预备', () => {
    const charge = dou('casting', 0.55);
    expect(charge.body.translate.y).toBeGreaterThanOrEqual(9);
    expect(charge.body.scale.y).toBeLessThanOrEqual(0.93);
    expect(charge.tail.rotate).toBeLessThanOrEqual(-20);
    expect(charge['fin-left'].rotate).toBeLessThanOrEqual(-18);
    expect(charge['fin-right'].rotate).toBeGreaterThanOrEqual(18);
    expect(dou('casting', 0.8).body.translate.y).toBeLessThan(charge.body.translate.y);
    expect(dou('casting', 1).body.translate.y).toBeGreaterThanOrEqual(7);
    expect(dou('casting', 1).tail.rotate).toBeLessThanOrEqual(-15);
  });

  it('active：侧身序列 ≥6 显著节拍（身体/摆尾/鳍/头/踏步/阴影联动）', () => {
    const timeline = motion.buildTimeline(PET_RIG_MANIFEST, 'dou-hao-wei', 'active');
    const beats = (
      partId: string,
      metric: 'translate' | 'rotate' | 'scale',
      min: number,
    ): number => {
      const frames = timeline.tracks[partId].keyframes.filter((frame) => frame.timeMs >= 264);
      let count = 0;
      for (let i = 1; i < frames.length; i += 1) {
        const a = frames[i - 1].state;
        const b = frames[i].state;
        const delta = metric === 'translate'
          ? Math.abs(a.translate.y - b.translate.y) + Math.abs(a.translate.x - b.translate.x)
          : metric === 'rotate'
            ? Math.abs(a.rotate - b.rotate)
            : Math.abs(a.scale.x - b.scale.x) + Math.abs(a.scale.y - b.scale.y);
        if (delta >= min) count += 1;
      }
      return count;
    };
    expect(beats('pose-side-body', 'translate', 5)).toBeGreaterThanOrEqual(6);
    expect(beats('pose-side-tail', 'rotate', 5)).toBeGreaterThanOrEqual(6);
    expect(beats('pose-side-fins', 'rotate', 4)).toBeGreaterThanOrEqual(6);
    expect(beats('pose-side-head', 'translate', 3)).toBeGreaterThanOrEqual(5);
    expect(beats('pose-side-feet', 'translate', 4)).toBeGreaterThanOrEqual(6);
    expect(beats('pose-side-shadow', 'scale', 0.03)).toBeGreaterThanOrEqual(5);
  });

  it('active：摆尾方向持续左右交替、前视图淡出侧身接管、终态落地', () => {
    const rotates = [0.5, 0.6, 0.7, 0.8, 0.9].map((p) => dou('active', p)['pose-side-tail'].rotate);
    let swings = 0;
    for (let i = 1; i + 1 < rotates.length; i += 1) {
      if ((rotates[i] - rotates[i - 1]) * (rotates[i + 1] - rotates[i]) < 0) swings += 1;
    }
    expect(swings).toBeGreaterThanOrEqual(2);
    expect(dou('active', 0.1).body.opacity).toBeGreaterThan(0);
    expect(dou('active', 0.24).body.opacity).toBe(0);
    expect(dou('active', 0.24)['pose-side-body'].opacity).toBe(1);
    const terminal = dou('active', 1)['pose-side-body'];
    expect(terminal.opacity).toBe(1);
    expect(terminal.translate.y).toBeLessThanOrEqual(3);
  });

  it('resolve：开心回落弹跳归位、开心表情接管、侧身姿势全部退场', () => {
    const bodies = [0.3, 0.45, 0.62, 1].map((p) => dou('resolve', p).body);
    expect(bodies[1].translate.y).toBeLessThan(bodies[0].translate.y - 10);
    expect(bodies[2].translate.y).toBeGreaterThan(bodies[1].translate.y);
    expect(bodies[3].translate.y).toBe(0);
    expect(bodies[3].scale.x).toBe(1);
    const end = dou('resolve', 1);
    expect(end['expression-joy'].opacity).toBe(1);
    expect(end.head.opacity).toBe(0);
    expect(end['pose-side-body'].opacity).toBe(0);
    expect(end['pose-side-tail'].opacity).toBe(0);
    expect(end['pose-side-shadow'].opacity).toBe(0);
  });
});

describe('团翼仔合环：active 合环环动、resolve 双翼展开退场', () => {
  const tuan = (phase: PetRigPhaseName, progress: number) =>
    sample('tuan-yi-zai', phase, momentTime(phase, progress)).parts;

  it('active：0.32 双翼淡出、合环姿势接管，合环后仍有节拍关键帧', () => {
    expect(tuan('active', 0.3)['wing-left'].opacity).toBeGreaterThan(0);
    expect(tuan('active', 0.32)['wing-left'].opacity).toBe(0);
    expect(tuan('active', 0.32)['wing-right'].opacity).toBe(0);
    expect(tuan('active', 0.32)['pose-ring-wing-left'].opacity).toBe(1);
    expect(tuan('active', 0.32)['pose-ring-wing-right'].opacity).toBe(1);
    const timeline = motion.buildTimeline(PET_RIG_MANIFEST, 'tuan-yi-zai', 'active');
    for (const partId of ['pose-ring-wing-left', 'pose-ring-wing-right']) {
      const frames = timeline.tracks[partId].keyframes.filter((frame) => frame.timeMs >= 384);
      expect(frames.length).toBeGreaterThanOrEqual(7);
    }
  });

  it('active：左右翼交替节拍、环姿脉动、本体持续浮动、末段展开上抬', () => {
    expect(Math.abs(tuan('active', 0.42)['pose-ring-wing-left'].translate.x)).toBeGreaterThan(
      Math.abs(tuan('active', 0.42)['pose-ring-wing-right'].translate.x) + 1,
    );
    expect(Math.abs(tuan('active', 0.52)['pose-ring-wing-right'].translate.x)).toBeGreaterThan(
      Math.abs(tuan('active', 0.52)['pose-ring-wing-left'].translate.x) + 1,
    );
    const scales = [0.4, 0.5, 0.6].map((p) => tuan('active', p)['pose-ring-wing-left'].scale.x);
    expect(Math.max(...scales) - Math.min(...scales)).toBeGreaterThanOrEqual(0.04);
    const bodyY = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map((p) => tuan('active', p).body.translate.y);
    expect(Math.max(...bodyY) - Math.min(...bodyY)).toBeGreaterThanOrEqual(3);
    const terminalLeft = tuan('active', 1)['pose-ring-wing-left'];
    expect(terminalLeft.scale.x).toBeGreaterThanOrEqual(1.1);
    expect(terminalLeft.translate.x).toBeLessThanOrEqual(-8);
    const bodyYEnd = tuan('active', 1).body.translate.y;
    expect(bodyYEnd).toBeLessThan(75);
    expect(bodyYEnd).toBeGreaterThan(70);
  });

  it('casting：左右对称展翼、节拍非单调（外展-回收-再外展）、终态保持展开', () => {
    const wide = tuan('casting', 0.78);
    expect(wide['wing-left'].rotate).toBeLessThanOrEqual(-24);
    expect(wide['wing-right'].rotate).toBeGreaterThanOrEqual(24);
    expect(tuan('casting', 0.55)['wing-left'].rotate).toBeGreaterThan(
      tuan('casting', 0.28)['wing-left'].rotate,
    );
    expect(tuan('casting', 1)['wing-left'].rotate).toBeLessThanOrEqual(-16);
    expect(tuan('casting', 1)['wing-right'].rotate).toBeGreaterThanOrEqual(16);
  });

  it('resolve：合环退场、双翼重新展开开心扇动、开心表情接管面部', () => {
    const burst = tuan('resolve', 0.3);
    expect(burst['wing-left'].rotate).toBeLessThanOrEqual(-18);
    expect(burst['wing-right'].rotate).toBeGreaterThanOrEqual(18);
    const end = tuan('resolve', 1);
    expect(end['wing-left'].rotate).toBeLessThanOrEqual(-10);
    expect(end['wing-right'].rotate).toBeGreaterThanOrEqual(10);
    expect(end['expression-joy'].opacity).toBe(1);
    expect(end.head.opacity).toBe(0);
    expect(end['pose-ring-wing-left'].opacity).toBe(0);
    expect(end['pose-ring-wing-right'].opacity).toBe(0);
  });
});

describe('reducedMotion：任意时刻都是当前相位静态终态', () => {
  it('reduced(0) === reduced(456) === terminal(duration)，时间与进度钉在终态', () => {
    for (const petId of PET_IDS) {
      for (const phase of PHASE_NAMES) {
        const reducedZero = sample(petId, phase, 0, { reducedMotion: true });
        const reducedMid = sample(petId, phase, 456, { reducedMotion: true });
        const terminal = sample(petId, phase, PHASE_DURATIONS[phase]);
        expect(reducedZero.reducedMotion).toBe(true);
        expect(reducedZero.progress).toBe(1);
        expect(reducedZero.timeMs).toBe(PHASE_DURATIONS[phase]);
        expect(reducedZero.parts).toEqual(reducedMid.parts);
        expect(reducedZero.parts).toEqual(terminal.parts);
      }
    }
  });

  it('关键姿势的静态终态：逗号尾侧身、团翼仔合环、resolve 开心表情', () => {
    const dou = sample('dou-hao-wei', 'active', 0, { reducedMotion: true }).parts;
    expect(dou.body.opacity).toBe(0);
    expect(dou['pose-side-body'].opacity).toBe(1);
    expect(dou['pose-side-head'].opacity).toBe(1);
    const tuan = sample('tuan-yi-zai', 'active', 0, { reducedMotion: true }).parts;
    expect(tuan['wing-left'].opacity).toBe(0);
    expect(tuan['pose-ring-wing-left'].opacity).toBe(1);
    expect(tuan['pose-ring-wing-right'].opacity).toBe(1);
    expect(tuan.body.scale.x).toBeLessThan(0.5);
    expect(tuan.body.translate.y).toBeGreaterThan(70);
    for (const petId of PET_IDS) {
      const resolved = sample(petId, 'resolve', 0, { reducedMotion: true }).parts;
      expect(resolved['expression-joy'].opacity).toBe(1);
      expect(resolved.head.opacity).toBe(0);
      for (const part of PET_RIG_MANIFEST.pets[petId].parts.filter((item) => item.keyPose)) {
        expect(resolved[part.id].opacity).toBe(0);
      }
    }
  });
});

describe('pet-rig-manifest.ts 生成契约（禁止手抄漂移）', () => {
  interface DesignJsonMap {
    readonly [key: string]: unknown;
  }
  const designRaw = fs.readFileSync(path.join(DESIGN_ROOT, 'manifest.json'));
  const designManifest = JSON.parse(designRaw.toString('utf8')) as {
    readonly schema: string;
    readonly pets: Readonly<Record<string, {
      readonly name: string;
      readonly atlas: DesignJsonMap;
      readonly parts: ReadonlyArray<DesignJsonMap>;
    }>>;
  };

  // 与生成器同口径的现场重推导：任何手抄/漂移在这里逐字段 deep equal 失败。
  const expectedPets: Record<string, unknown> = {};
  for (const petId of PET_IDS) {
    const pet = designManifest.pets[petId];
    expectedPets[petId] = {
      petId,
      name: pet.name,
      atlas: {
        file: pet.atlas.file,
        path: getPetRigAtlasAsset(petId)?.path,
        width: pet.atlas.width,
        height: pet.atlas.height,
        bytes: pet.atlas.bytes,
        sha256: pet.atlas.sha256,
      },
      parts: pet.parts.map((part) => ({
        id: part.id,
        role: part.role,
        symbol: part.symbol,
        zIndex: part.zIndex,
        keyPose: part.keyPose,
        initialOpacity: part.initialOpacity,
        sourceRect: part.sourceRect,
        bounds: part.bounds,
        localOrigin: part.localOrigin,
        pivot: part.pivot,
      })),
    };
  }

  it('生成来源与 SHA：溯源两段拼回真实 design 母版 manifest，头注释记录完整路径', () => {
    expect(PET_RIG_MANIFEST_SOURCE.sourceRoot).toBe('design');
    expect(PET_RIG_MANIFEST_SOURCE.file).toBe('canvas-assets/pet-rig/manifest.json');
    expect(`${PET_RIG_MANIFEST_SOURCE.sourceRoot}/${PET_RIG_MANIFEST_SOURCE.file}`).toBe(
      'design/canvas-assets/pet-rig/manifest.json',
    );
    expect(PET_RIG_MANIFEST_SOURCE.schema).toBe(designManifest.schema);
    expect(PET_RIG_MANIFEST_SOURCE.schema).toBe('memory-match.pet-rig.v1');
    expect(PET_RIG_MANIFEST_SOURCE.sha256).toBe(sha256(designRaw));
    // 头注释（人类可读溯源）必须记录完整来源路径与同一 SHA。
    const sourceText = fs.readFileSync(
      path.join(MINIPROGRAM_ROOT, 'components', 'canvas-stage', 'pet-rig-manifest.ts'),
      'utf8',
    ) as string;
    expect(sourceText).toContain('design/canvas-assets/pet-rig/manifest.json');
    expect(sourceText).toContain(PET_RIG_MANIFEST_SOURCE.sha256);
    // 运行代码零 design/ 路径字面量（与 production-integration 生产边界同口径的自我锁定）。
    const stripped = sourceText
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    expect(stripped.includes('design/')).toBe(false);
  });

  it('整棵清单与 design manifest 的现场重推导逐字段一致（含 atlas 路径）', () => {
    expect(Object.keys(PET_RIG_MANIFEST.pets)).toEqual([...PET_RIG_PET_IDS]);
    expect(PET_RIG_MANIFEST.pets).toEqual(expectedPets);
  });

  it('三宠 36 部件：id 唯一、计数 9/17/10、keyPose 计数 0/6/2、必备部件齐备', () => {
    const required: Readonly<Record<string, readonly string[]>> = {
      'pu-tong': [
        'body', 'head', 'ear-left', 'ear-right', 'tail',
        'foot-left', 'foot-right', 'expression-joy',
      ],
      'dou-hao-wei': [
        'body', 'head', 'fin-left', 'fin-right', 'tail',
        'foot-rear-left', 'foot-rear-right', 'foot-front-left', 'foot-front-right',
        'expression-joy', 'pose-side-body', 'pose-side-head', 'pose-side-tail',
      ],
      'tuan-yi-zai': [
        'body', 'head', 'wing-left', 'wing-right', 'foot-left', 'foot-right',
        'expression-joy', 'pose-ring-wing-left', 'pose-ring-wing-right',
      ],
    };
    expect(PET_RIG_PART_TOTAL).toBe(36);
    const partCounts: Record<string, number> = {};
    const keyPoseCounts: Record<string, number> = {};
    let total = 0;
    for (const petId of PET_IDS) {
      const parts = PET_RIG_MANIFEST.pets[petId].parts;
      partCounts[petId] = parts.length;
      keyPoseCounts[petId] = parts.filter((part) => part.keyPose).length;
      total += parts.length;
      const ids = parts.map((part) => part.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const partId of required[petId]) expect(ids).toContain(partId);
    }
    expect(total).toBe(36);
    expect(partCounts).toEqual({ 'pu-tong': 9, 'dou-hao-wei': 17, 'tuan-yi-zai': 10 });
    expect(keyPoseCounts).toEqual({ 'pu-tong': 0, 'dou-hao-wei': 6, 'tuan-yi-zai': 2 });
  });

  it('部件几何契约：pivot 有限且等于 anchor、sourceRect 不越界且含 8px 边衬', () => {
    for (const petId of PET_IDS) {
      const atlas = PET_RIG_MANIFEST.pets[petId].atlas;
      const designParts = designManifest.pets[petId].parts;
      for (const part of PET_RIG_MANIFEST.pets[petId].parts) {
        const designPart = designParts.find((item) => item.id === part.id) as DesignJsonMap;
        const anchor = designPart.anchor as { x: number; y: number };
        expect(Number.isFinite(part.pivot.x)).toBe(true);
        expect(Number.isFinite(part.pivot.y)).toBe(true);
        expect(part.pivot).toEqual(anchor);
        expect(Number.isFinite(part.zIndex)).toBe(true);
        expect(part.sourceRect.x).toBeGreaterThanOrEqual(0);
        expect(part.sourceRect.y).toBeGreaterThanOrEqual(0);
        expect(part.sourceRect.x + part.sourceRect.width).toBeLessThanOrEqual(atlas.width);
        expect(part.sourceRect.y + part.sourceRect.height).toBeLessThanOrEqual(atlas.height);
        expect(part.sourceRect.width).toBe(part.bounds.width + 16);
        expect(part.sourceRect.height).toBe(part.bounds.height + 16);
        expect(part.localOrigin.x).toBe(part.bounds.x - 8);
        expect(part.localOrigin.y).toBe(part.bounds.y - 8);
        expect(part.initialOpacity === 0 || part.initialOpacity === 1).toBe(true);
      }
    }
  });
});

describe('atlas 契约：与 task-mwrsgjvn-3 的 pet-rig-assets 路径逐项兼容', () => {
  it('path/bytes/sha256/尺寸与 PET_RIG_ATLAS_ASSETS 完全一致，分包文件真实存在', () => {
    for (const petId of PET_IDS) {
      const pet = PET_RIG_MANIFEST.pets[petId];
      const asset = getPetRigAtlasAsset(petId);
      expect(asset, `${petId}: pet-rig-assets 必须声明该宠`).toBeDefined();
      expect(pet.atlas.path).toBe(asset?.path);
      expect(pet.atlas.path).toMatch(/^\/canvas-runtime\/assets\/pet-rig\/[a-z-]+\.atlas\.png$/);
      expect(pet.atlas.path).not.toMatch(/^https?:/);
      expect(pet.atlas.bytes).toBe(asset?.bytes);
      expect(pet.atlas.sha256).toBe(asset?.sha256);
      expect(pet.atlas.width).toBe(asset?.width);
      expect(pet.atlas.height).toBe(asset?.height);
      const file = path.join(MINIPROGRAM_ROOT, pet.atlas.path.slice(1));
      expect(fs.existsSync(file), `${petId}: 分包内 atlas 必须真实存在`).toBe(true);
      const bytes = fs.readFileSync(file);
      expect(bytes.length).toBe(pet.atlas.bytes);
      expect(sha256(bytes)).toBe(pet.atlas.sha256);
    }
  });

  it('getPetRigPet 查询：已知三宠返回清单，未知返回 null', () => {
    for (const petId of PET_IDS) {
      expect(getPetRigPet(petId)?.petId).toBe(petId);
      expect(getPetRigPet(petId)?.parts.length).toBe(PET_RIG_MANIFEST.pets[petId].parts.length);
    }
    expect(getPetRigPet('ghost')).toBeNull();
    expect(getPetRigPet('')).toBeNull();
  });
});

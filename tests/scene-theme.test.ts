// scene-theme 独立测试：富渲染路径（渐变/贝塞尔/弧线/多层地标）+ 环境粒子纯计算。
// 与 tests/canvas-stage.test.ts（整合卡负责的旧指令序列断言）解耦：本文件使用
// 具备完整 Canvas2D 能力的 RichContext 激活富路径，另用最小 LegacyContext 验证
// 降级路径不抛错且保持剪影简笔。
import { describe, expect, it } from 'vitest';
import type {
  CardViewModel,
  CompanionGuideProperties,
  MemoryBoardProperties,
} from '../miniprogram/components/shared/game-contract';
import { computeGameLayout } from '../miniprogram/utils/mobile-layout';
import {
  buildSceneFrame,
  cardIdAtPoint,
  cardRectAt,
  type SceneFrame,
} from '../miniprogram/components/canvas-stage/scene-frame';
import type { Scene2DContext } from '../miniprogram/components/canvas-stage/renderer';
import { renderSceneFrame } from '../miniprogram/components/canvas-stage/renderer';
import {
  SCENE_AMBIENT_SEED,
  SCENE_CONTRAST_RULES,
  SCENE_SAFE_ZONES,
  SCENE_THEME_IDS,
  computeSceneAmbient,
  drawSceneTheme,
  normalizeSceneTheme,
  type SceneAmbientElement,
  type SceneAmbientState,
  type SceneThemeId,
} from '../miniprogram/components/canvas-stage/scene-theme';

// ===== 测试替身：富 Canvas2D（记录全部调用与调用时的 alpha/fillStyle） =====

class FakeGradient {
  readonly stops: Array<{ offset: number; color: string }> = [];

  addColorStop(offset: number, color: string): void {
    this.stops.push({ offset, color });
  }
}

interface RecordedCall {
  name: string;
  args: readonly unknown[];
}

class RichContext {
  readonly calls: RecordedCall[] = [];
  readonly alphaAtCall: number[] = [];
  readonly fillStyleAtCall: unknown[] = [];
  readonly gradients: FakeGradient[] = [];
  fillStyle: string | FakeGradient = '';
  strokeStyle = '';
  lineWidth = 1;
  lineCap = 'butt';
  font = '';
  textAlign = 'start';
  textBaseline = 'alphabetic';
  private alphaValue = 1;

  get globalAlpha(): number {
    return this.alphaValue;
  }

  set globalAlpha(value: number) {
    this.alphaValue = value;
  }

  private record(name: string, args: readonly unknown[]): void {
    this.calls.push({ name, args });
    this.alphaAtCall.push(this.alphaValue);
    this.fillStyleAtCall.push(this.fillStyle);
  }

  save(): void { this.record('save', []); }
  restore(): void { this.record('restore', []); }
  setTransform(...args: number[]): void { this.record('setTransform', args); }
  translate(...args: number[]): void { this.record('translate', args); }
  rotate(...args: number[]): void { this.record('rotate', args); }
  scale(...args: number[]): void { this.record('scale', args); }
  clearRect(...args: number[]): void { this.record('clearRect', args); }
  fillRect(...args: number[]): void { this.record('fillRect', args); }
  strokeRect(...args: number[]): void { this.record('strokeRect', args); }
  drawImage(...args: unknown[]): void { this.record('drawImage', args); }
  fillText(...args: unknown[]): void { this.record('fillText', args); }
  beginPath(): void { this.record('beginPath', []); }
  closePath(): void { this.record('closePath', []); }
  moveTo(...args: number[]): void { this.record('moveTo', args); }
  lineTo(...args: number[]): void { this.record('lineTo', args); }
  bezierCurveTo(...args: number[]): void { this.record('bezierCurveTo', args); }
  quadraticCurveTo(...args: number[]): void { this.record('quadraticCurveTo', args); }
  arc(...args: number[]): void { this.record('arc', args); }
  fill(): void { this.record('fill', []); }
  stroke(): void { this.record('stroke', []); }

  createLinearGradient(...args: number[]): FakeGradient {
    const gradient = new FakeGradient();
    this.gradients.push(gradient);
    this.record('createLinearGradient', args);
    return gradient;
  }

  createRadialGradient(...args: number[]): FakeGradient {
    const gradient = new FakeGradient();
    this.gradients.push(gradient);
    this.record('createRadialGradient', args);
    return gradient;
  }

  asContext(): Scene2DContext {
    return this as unknown as Scene2DContext;
  }

  count(name: string): number {
    return this.calls.filter((call) => call.name === name).length;
  }
}

/** 最小 Context（无渐变/路径 API）：触发降级剪影路径。 */
class LegacyContext {
  readonly calls: RecordedCall[] = [];
  readonly fillStyleAtCall: unknown[] = [];
  fillStyle = '';
  strokeStyle = '';
  lineWidth = 1;
  font = '';
  textAlign = 'start';
  textBaseline = 'alphabetic';
  globalAlpha = 1;

  private record(name: string, args: readonly unknown[]): void {
    this.calls.push({ name, args });
    this.fillStyleAtCall.push(this.fillStyle);
  }

  save(): void { this.record('save', []); }
  restore(): void { this.record('restore', []); }
  setTransform(...args: number[]): void { this.record('setTransform', args); }
  clearRect(...args: number[]): void { this.record('clearRect', args); }
  fillRect(...args: number[]): void { this.record('fillRect', args); }
  strokeRect(...args: number[]): void { this.record('strokeRect', args); }
  drawImage(...args: unknown[]): void { this.record('drawImage', args); }
  fillText(...args: unknown[]): void { this.record('fillText', args); }

  asContext(): Scene2DContext {
    return this as unknown as Scene2DContext;
  }
}

// ===== 帧构造（与 canvas-stage.test.ts 同款 VM 形态） =====

interface FrameOptions {
  scene?: string;
  ambientMotion?: boolean;
  reducedMotion?: boolean;
  timestamp?: number;
}

function makeFrame(options: FrameOptions = {}): SceneFrame {
  const layout = computeGameLayout({
    viewportWidth: 390,
    viewportHeight: 844,
    safeAreaTop: 20,
    safeAreaBottom: 0,
    rows: 2,
    columns: 2,
    cardCount: 4,
    scene: 'playing',
  });
  const cards: CardViewModel[] = Array.from({ length: 4 }, (_, index) => ({
    id: `card-${index}`,
    symbol: index % 2 === 0 ? '🍎' : '🍐',
    image: '/fruit.png',
    faceUp: index === 0,
    selected: index === 0,
    mismatch: false,
    matched: false,
    hint: false,
    preview: false,
    candidate: false,
    directionAnchor: false,
    precise: false,
    skillAnchor: false,
  }));
  const board: MemoryBoardProperties = {
    cards,
    rows: 2,
    columns: 2,
    interactive: true,
    progress: { matchedPairs: 0, totalPairs: 2, progressText: '0 / 2 对共鸣', pips: [false, false] },
    skill: { kind: 'none', petId: '', anchorId: '' },
    phase: 'idle',
    boardTheme: 'none',
    staticBoardTheme: 'none',
    layoutRpx: layout,
  };
  const pet: CompanionGuideProperties = {
    hasPet: true,
    petId: 'pu-tong',
    petName: '蒲瞳',
    petImage: '/pet.png',
    skillKind: 'candidates',
    skillName: '候选区域',
    phase: 'idle',
    petMotion: 'leaf-gaze',
    staticPetMotion: 'leaf-gaze-static',
    petFacing: 'front',
    directionLabel: '',
    directionArrow: '',
    guide: '测试',
    meetLabel: '',
    compact: false,
  };
  return buildSceneFrame({
    board,
    pet,
    layout,
    effect: null,
    reducedMotion: options.reducedMotion,
    timestamp: options.timestamp,
    scene: options.scene,
    ambientMotion: options.ambientMotion,
  });
}

const THEME_IMAGES = new Map<string, unknown>([
  ['/fruit.png', { width: 32, height: 32 }],
  ['/pet.png', { width: 32, height: 32 }],
]);

function renderRich(frame: SceneFrame): RichContext {
  const context = new RichContext();
  renderSceneFrame(frame, context.asContext(), THEME_IMAGES as never);
  return context;
}

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
];

const BASE_COLORS: Record<SceneThemeId, string> = {
  'floating-island': '#cfe8f5',
  'mint-forest': '#d8f3e5',
  'starry-camp': '#241540',
};

const ELEMENTS = (state: SceneAmbientState, kind: string): SceneAmbientElement[] =>
  state.elements.filter((element) => element.kind === kind);

// ============ 环境粒子纯计算：确定性 / 静态终态 / 循环 / 对比度 / 安全区 ============

describe('computeSceneAmbient 纯计算', () => {
  it('同 seed + 同 timeMs + 同 viewport → 状态逐字段一致；换 seed 结果不同', () => {
    for (const theme of SCENE_THEME_IDS) {
      for (const viewport of VIEWPORTS) {
        for (const t of [0, 1, 4321, 60000, 999999]) {
          const a = computeSceneAmbient(theme, { timeMs: t, viewport });
          const b = computeSceneAmbient(theme, { timeMs: t, viewport });
          expect(b).toEqual(a);
        }
      }
      const seeded = computeSceneAmbient(theme, { timeMs: 7000 });
      const reseeded = computeSceneAmbient(theme, { timeMs: 7000, seed: 12345 });
      expect(reseeded.elements).not.toEqual(seeded.elements);
    }
  });

  it('ambientMotion 时不同 timestamp 状态不同；reducedMotion = 动态 t=0 同源静态终态', () => {
    for (const theme of SCENE_THEME_IDS) {
      const early = computeSceneAmbient(theme, { timeMs: 0 });
      const late = computeSceneAmbient(theme, { timeMs: 5000 });
      expect(late.elements).not.toEqual(early.elements);

      const reducedLate = computeSceneAmbient(theme, { timeMs: 987654, reducedMotion: true });
      expect(reducedLate.timeMs).toBe(0);
      expect(reducedLate.motionActive).toBe(false);
      expect(reducedLate.elements).toEqual(early.elements);
      for (const element of reducedLate.elements) {
        expect(element.motion).toEqual({ dx: 0, dy: 0, rotationDelta: 0, opacityDelta: 0 });
      }
    }
  });

  it('循环无缝：t 与 t+cycleMs 的每个元素逐字段一致', () => {
    for (const theme of SCENE_THEME_IDS) {
      for (const viewport of VIEWPORTS) {
        const base = computeSceneAmbient(theme, { timeMs: 0, viewport });
        for (const element of base.elements) {
          const after = computeSceneAmbient(theme, { timeMs: element.cycleMs, viewport });
          const again = after.elements.find((item) => item.id === element.id);
          expect(again).toBeDefined();
          expect(again).toEqual(element);
        }
      }
    }
  });

  it('对比度纪律：云雾/烟 ≤ cloudMax；光尘/萤火 ≤ lightMax；粒子数量齐备', () => {
    const expectCounts: Record<SceneThemeId, Record<string, number>> = {
      'floating-island': { cloud: 4, light: 7, leaf: 6 },
      'mint-forest': { mist: 3, light: 2, firefly: 8, leaf: 4 },
      'starry-camp': { star: 42, smoke: 3, ember: 6 },
    };
    for (const theme of SCENE_THEME_IDS) {
      for (const viewport of VIEWPORTS) {
        for (const t of [0, 12345, 67890]) {
          const state = computeSceneAmbient(theme, { timeMs: t, viewport });
          for (const kind of ['cloud', 'mist', 'smoke']) {
            for (const p of ELEMENTS(state, kind)) {
              expect(p.opacity).toBeLessThanOrEqual(SCENE_CONTRAST_RULES.cloudMaxOpacity + 1e-9);
            }
          }
          for (const kind of ['light', 'firefly']) {
            for (const p of ELEMENTS(state, kind)) {
              expect(p.opacity).toBeLessThanOrEqual(SCENE_CONTRAST_RULES.lightMaxOpacity + 1e-9);
            }
          }
          for (const kind of ['star']) {
            for (const p of ELEMENTS(state, kind)) {
              expect(p.opacity).toBeLessThanOrEqual(SCENE_CONTRAST_RULES.cloudMaxOpacity + 1e-9);
            }
          }
        }
      }
      const state = computeSceneAmbient(theme, { viewport: VIEWPORTS[0] });
      for (const [kind, count] of Object.entries(expectCounts[theme])) {
        expect(ELEMENTS(state, kind), `${theme} ${kind} 数量`).toHaveLength(count);
      }
    }
  });

  it('安全区纪律：高对比粒子（leaf/ember，opacity ≥ 阈值）不与棋盘/文字安全区相交', () => {
    for (const theme of SCENE_THEME_IDS) {
      for (const viewport of VIEWPORTS) {
        for (let t = 0; t <= 24000; t += 500) {
          const state = computeSceneAmbient(theme, { timeMs: t, viewport });
          const zones = SCENE_SAFE_ZONES.map((zone) => ({
            id: zone.id,
            x: zone.x * viewport.width,
            y: zone.y * viewport.height,
            w: zone.w * viewport.width,
            h: zone.h * viewport.height,
          }));
          for (const kind of ['leaf', 'ember']) {
            for (const p of ELEMENTS(state, kind)) {
              if (p.opacity < SCENE_CONTRAST_RULES.highContrastOpacity) continue;
              for (const zone of zones) {
                const overlapX = Math.min(p.rect.x + p.rect.w, zone.x + zone.w) - Math.max(p.rect.x, zone.x);
                const overlapY = Math.min(p.rect.y + p.rect.h, zone.y + zone.h) - Math.max(p.rect.y, zone.y);
                expect(
                  !(overlapX > 0 && overlapY > 0),
                  `${theme} t=${t} ${p.id} opacity=${p.opacity.toFixed(2)} 覆盖 ${zone.id}`,
                ).toBe(true);
              }
            }
          }
        }
      }
    }
  });
});

// ============ 富渲染路径：能力探测 / 指令构成 / 底板 / 确定性 / 兼容 ============

describe('drawSceneTheme 富渲染路径', () => {
  it('RichContext（微信 Canvas 同款 API）走精修路径：渐变 + 贝塞尔 + 弧线，fillRect 只用于底板/满幅', () => {
    for (const theme of SCENE_THEME_IDS) {
      const context = new RichContext();
      drawSceneTheme(theme, makeFrame({ scene: theme, ambientMotion: true, timestamp: 500 }), context.asContext());
      expect(context.count('createLinearGradient') + context.count('createRadialGradient'))
        .toBeGreaterThanOrEqual(6);
      expect(context.count('bezierCurveTo')).toBeGreaterThanOrEqual(10);
      expect(context.count('arc')).toBeGreaterThanOrEqual(8);
      expect(context.count('fill')).toBeGreaterThanOrEqual(10);
      expect(context.count('fillRect')).toBeLessThanOrEqual(6);
    }
  });

  it('最小 Context（无渐变/路径 API）降级为剪影简笔：不抛错、全 fillRect、底色与旧版一致', () => {
    for (const theme of SCENE_THEME_IDS) {
      const context = new LegacyContext();
      expect(() => {
        drawSceneTheme(theme, makeFrame({ scene: theme }), context.asContext());
      }).not.toThrow();
      for (const call of context.calls) {
        expect(['save', 'restore', 'setTransform', 'clearRect', 'fillRect', 'strokeRect', 'drawImage', 'fillText'])
          .toContain(call.name);
      }
      const background = context.calls.find((call) => call.name === 'fillRect');
      expect(background).toBeDefined();
      expect(context.fillStyleAtCall[context.calls.indexOf(background as never)]).toBe(BASE_COLORS[theme]);
    }
  });

  it('富路径确定性：同一 timestamp 逐指令、逐 alpha、逐 fillStyle 完全一致', () => {
    for (const theme of SCENE_THEME_IDS) {
      const first = renderRich(makeFrame({ scene: theme, ambientMotion: true, timestamp: 500 }));
      const second = renderRich(makeFrame({ scene: theme, ambientMotion: true, timestamp: 500 }));
      expect(second.calls).toEqual(first.calls);
      expect(second.alphaAtCall).toEqual(first.alphaAtCall);
      expect(second.fillStyleAtCall.map(String)).toEqual(first.fillStyleAtCall.map(String));
    }
  });

  it('ambientMotion=true：不同 timestamp 云叶漂移/雾带/星光/火焰变化', () => {
    for (const theme of SCENE_THEME_IDS) {
      const early = renderRich(makeFrame({ scene: theme, ambientMotion: true, timestamp: 0 }));
      const late = renderRich(makeFrame({ scene: theme, ambientMotion: true, timestamp: 5000 }));
      const changed =
        late.calls.some((call, index) => call.name !== early.calls[index]?.name) ||
        late.calls.some((call, index) =>
          call.name !== 'fillRect' && String(call.args) !== String(early.calls[index]?.args)) ||
        late.alphaAtCall.some((alpha, index) => alpha !== early.alphaAtCall[index]);
      expect(changed, `${theme} 应随 timestamp 变化`).toBe(true);
    }
  });

  it('ambientMotion=false 与 reducedMotion：任意 timestamp 均为同一静态画面（同源静态终态）', () => {
    for (const theme of SCENE_THEME_IDS) {
      const staticEarly = renderRich(makeFrame({ scene: theme, timestamp: 0 }));
      const staticLate = renderRich(makeFrame({ scene: theme, timestamp: 9999 }));
      expect(staticLate.calls).toEqual(staticEarly.calls);
      expect(staticLate.alphaAtCall).toEqual(staticEarly.alphaAtCall);

      const dynamicBase = renderRich(makeFrame({ scene: theme, ambientMotion: true, timestamp: 0 }));
      expect(dynamicBase.calls).toEqual(staticEarly.calls);
      expect(dynamicBase.alphaAtCall).toEqual(staticEarly.alphaAtCall);

      const reduced = renderRich(
        makeFrame({ scene: theme, ambientMotion: true, reducedMotion: true, timestamp: 9999 }),
      );
      expect(reduced.calls).toEqual(staticEarly.calls);
      expect(reduced.alphaAtCall).toEqual(staticEarly.alphaAtCall);
    }
  });

  it('安全区稳定底板：文字/棋盘区末段各有一块渐变 fillRect，且 alpha 不随时间变化', () => {
    const frame = makeFrame({ scene: 'starry-camp', ambientMotion: true, timestamp: 500 });
    for (const theme of SCENE_THEME_IDS) {
      const early = renderRich(makeFrame({ scene: theme, ambientMotion: true, timestamp: 500 }));
      const late = renderRich(makeFrame({ scene: theme, ambientMotion: true, timestamp: 9500 }));
      for (const zone of SCENE_SAFE_ZONES) {
        const findPlate = (context: RichContext): number => {
          for (let i = context.calls.length - 1; i >= 0; i -= 1) {
            const call = context.calls[i];
            if (call.name !== 'fillRect') continue;
            const [x, y, w, h] = call.args as number[];
            if (
              Math.abs(x - zone.x * frame.width) < 0.5 &&
              Math.abs(y - zone.y * frame.height) < 0.5 &&
              Math.abs(w - zone.w * frame.width) < 0.5 &&
              Math.abs(h - zone.h * frame.height) < 0.5
            ) {
              return i;
            }
          }
          return -1;
        };
        const earlyIndex = findPlate(early);
        const lateIndex = findPlate(late);
        expect(earlyIndex, `${theme} ${zone.id} 底板缺失`).toBeGreaterThanOrEqual(0);
        expect(lateIndex, `${theme} ${zone.id} 底板缺失（late）`).toBeGreaterThanOrEqual(0);
        expect(early.fillStyleAtCall[earlyIndex]).toBeInstanceOf(FakeGradient);
        expect(early.alphaAtCall[earlyIndex]).toBe(1);
        expect(late.alphaAtCall[lateIndex]).toBe(1);
      }
    }
  });

  it('背景不抢卡片：主题绘制后桌面/卡片照常绘制，命中几何不受影响', () => {
    const frame = makeFrame({ scene: 'floating-island', ambientMotion: true, timestamp: 300 });
    const context = renderRich(frame);
    // 桌面描边（strokeRect）与卡片填充（fillRect × 4 卡 + 桌面）在主题指令之后照常出现。
    expect(context.count('strokeRect')).toBeGreaterThanOrEqual(5);
    const firstCard = cardRectAt(frame.layout, 0);
    expect(firstCard).not.toBeNull();
    const point = { x: firstCard!.x + 2, y: firstCard!.y + 2 };
    expect(cardIdAtPoint(frame, point)).toBe('card-0');
    // 主题不位移画布：所有 translate/rotate 都包裹在 save/restore 配对中。
    let depth = 0;
    let balanced = true;
    for (const call of context.calls) {
      if (call.name === 'save') depth += 1;
      if (call.name === 'restore') depth -= 1;
      if (depth < 0) balanced = false;
    }
    expect(balanced && depth === 0).toBe(true);
  });
});

// ============ 主题输入归一化（与旧测试互补的独立覆盖） ============

describe('normalizeSceneTheme 输入归一化', () => {
  it('合法三主题保留，缺省/空/未知归 null', () => {
    for (const id of SCENE_THEME_IDS) {
      expect(normalizeSceneTheme(id)).toBe(id);
    }
    expect(normalizeSceneTheme(null)).toBeNull();
    expect(normalizeSceneTheme(undefined)).toBeNull();
    expect(normalizeSceneTheme('')).toBeNull();
    expect(normalizeSceneTheme('mint-grove')).toBeNull();
    expect(SCENE_AMBIENT_SEED).toBe(20261121);
  });
});

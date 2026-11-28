import { describe, expect, it } from 'vitest';

import {
  computeGameLayout,
  computeLevelSelectOverlay,
  computePetCollectionOverlay,
  computeResultOverlay,
  pxToRpx,
  LAYOUT_LIMITS,
  TABLE_FRAME_CHROME_RPX,
  type GameLayout,
  type OverlayLayout,
  type PageScene,
} from '../miniprogram/utils/mobile-layout';

// 数值边界测试：直接调用纯计算函数做 px 级断言，不依赖 wx/DOM。
// 目标视口取自决策笔记：320×568 / 360×640 / 390×844 / 430×932。
// L1=2×2（4 卡）、L10=6×5（30 卡）对应 challenge.ts LEVEL_CONFIGS。

interface ViewportCase {
  name: string;
  width: number;
  height: number;
  safeTop: number;
  safeBottom: number;
}

const VIEWPORTS: ViewportCase[] = [
  { name: '320x568', width: 320, height: 568, safeTop: 0, safeBottom: 0 },
  { name: '360x640', width: 360, height: 640, safeTop: 24, safeBottom: 0 },
  { name: '390x844', width: 390, height: 844, safeTop: 44, safeBottom: 34 },
  { name: '430x932', width: 430, height: 932, safeTop: 44, safeBottom: 34 },
];

const SCENES: PageScene[] = [
  'preview',
  'playing',
  'won',
  'lost',
  'hint',
  'mismatch',
];

const MIN_TAP = LAYOUT_LIMITS.MIN_TAPPABLE_PX;
const MIN_CARD = LAYOUT_LIMITS.MIN_CARD_PX;

function expectAllNumbersFinite(value: unknown, path = 'layout'): void {
  if (typeof value === 'number') {
    expect(Number.isFinite(value), `${path} 必须是有限数，实际 ${String(value)}`).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => expectAllNumbersFinite(item, `${path}[${index}]`));
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      expectAllNumbersFinite(child, `${path}.${key}`);
    }
  }
}

/** 单屏主页面：完整放进可用高度、无横向溢出、卡与按钮不小于最小可点区域。 */
function expectMainScreenFits(layout: GameLayout, vp: ViewportCase): void {
  expectAllNumbersFinite(layout);
  expect(layout.fits, `${vp.name} 应单屏放下`).toBe(true);
  expect(layout.overflowY).toBe(0);
  expect(layout.availableHeight).toBeCloseTo(
    vp.height - vp.safeTop - vp.safeBottom,
    2,
  );

  const { board, primaryAction } = layout;
  // 棋盘纵向在可用高度内，起点在 HUD 之后。
  expect(board.top).toBeGreaterThan(0);
  expect(board.top + board.height).toBeLessThanOrEqual(
    layout.availableHeight + 0.01,
  );
  // 无横向溢出：棋盘整体留在视口内。
  expect(board.left).toBeGreaterThanOrEqual(0);
  expect(board.left + board.width).toBeLessThanOrEqual(vp.width + 0.01);
  // 几何一致性：宽高确实由行列 × 卡尺寸 + 间距构成。
  expect(board.width).toBeCloseTo(
    board.columns * board.cardWidth + (board.columns - 1) * board.gapX,
    1,
  );
  expect(board.height).toBeCloseTo(
    board.rows * board.cardHeight + (board.rows - 1) * board.gapY,
    1,
  );
  // 卡片可点下限。
  expect(board.cardWidth).toBeGreaterThanOrEqual(MIN_CARD);
  expect(board.cardHeight).toBeGreaterThanOrEqual(MIN_CARD);
  expect(board.cardFontSize).toBeGreaterThanOrEqual(14);
  // 陪伴区与桌框 chrome 均由同一入口分配：网格、桌框、操作不得互相覆盖。
  expect(layout.table.left).toBeGreaterThanOrEqual(0);
  expect(layout.table.left + layout.table.width).toBeLessThanOrEqual(vp.width + 0.01);
  expect(layout.table.height).toBeCloseTo(
    layout.table.paddingTop + board.height + layout.table.paddingBottom,
    2,
  );
  expect(board.top).toBeCloseTo(layout.table.top + layout.table.paddingTop, 2);
  expect(primaryAction.top).toBeGreaterThanOrEqual(layout.table.top + layout.table.height - 0.01);
  if (layout.companion.height > 0) {
    expect(layout.companion.top + layout.companion.height).toBeLessThanOrEqual(layout.table.top + 0.01);
  } else {
    expect(layout.compactLevel).toBe(2);
    expect(layout.availableHeight).toBeLessThan(560);
  }
  // 主操作区在可用高度内且可点。
  expect(primaryAction.height).toBeGreaterThanOrEqual(MIN_TAP);
  expect(primaryAction.width).toBeGreaterThan(0);
  expect(primaryAction.fontSize).toBeGreaterThanOrEqual(14);
  expect(primaryAction.top + primaryAction.height).toBeLessThanOrEqual(
    layout.availableHeight + 0.01,
  );
  // 总账对得上：区块之和不超过可用高度。
  expect(layout.totalUsedHeight).toBeLessThanOrEqual(
    layout.availableHeight + 0.01,
  );
}

/** 弹层：完整放进视口（含安全区），不靠滚动，控件不小于最小可点区域。 */
function expectOverlayFits(
  overlay: OverlayLayout,
  vp: ViewportCase,
): void {
  expectAllNumbersFinite(overlay);
  expect(overlay.fits, `${vp.name} 弹层应完整放下`).toBe(true);
  expect(overlay.top).toBeGreaterThanOrEqual(vp.safeTop - 0.01);
  expect(overlay.top + overlay.height).toBeLessThanOrEqual(
    vp.height - vp.safeBottom + 0.01,
  );
  expect(overlay.left).toBeGreaterThanOrEqual(0);
  expect(overlay.left + overlay.width).toBeLessThanOrEqual(vp.width + 0.01);
  expect(overlay.width).toBeGreaterThanOrEqual(MIN_TAP);
  expect(overlay.height).toBeGreaterThan(0);
}

describe('目标视口 x L1/L10 x 全场景单屏可用', () => {
  for (const vp of VIEWPORTS) {
    for (const level of [
      { name: 'L1(2x2)', rows: 2, columns: 2, cardCount: 4 },
      { name: 'L10(6x5)', rows: 6, columns: 5, cardCount: 30 },
    ]) {
      it(`${vp.name} ${level.name} 六个场景均单屏可用`, () => {
        for (const scene of SCENES) {
          const layout = computeGameLayout({
            viewportWidth: vp.width,
            viewportHeight: vp.height,
            safeAreaTop: vp.safeTop,
            safeAreaBottom: vp.safeBottom,
            rows: level.rows,
            columns: level.columns,
            cardCount: level.cardCount,
            scene,
          });
          expect(layout.warnings, `${vp.name} ${level.name} ${scene} 不应有警告`).toEqual([]);
          expect(layout.cardCount).toBe(level.cardCount);
          expectMainScreenFits(layout, vp);

          const { levelSelect, result, petCollection } = layout.overlays;
          expectOverlayFits(levelSelect, vp);
          expectOverlayFits(result, vp);
          // 宠物图鉴弹层：三只宠物行完整放进视口，操作热区达标。
          expectOverlayFits(petCollection, vp);
          expect(petCollection.grid.rows * petCollection.grid.columns).toBe(3);
          expect(petCollection.grid.itemHeight).toBeGreaterThanOrEqual(MIN_TAP);
          expect(petCollection.grid.buttonHeight).toBeGreaterThanOrEqual(MIN_TAP);
          expect(petCollection.grid.actionWidth).toBeGreaterThanOrEqual(MIN_TAP);
          expect(petCollection.closeTargetPx).toBeGreaterThanOrEqual(MIN_TAP);
          expect(petCollection.balanceHeight).toBeGreaterThan(0);
          // 10 关弹层是 2×5 网格，共 10 项，每项可点。
          expect(levelSelect.grid.rows * levelSelect.grid.columns).toBe(10);
          expect(levelSelect.grid.itemWidth).toBeGreaterThanOrEqual(MIN_TAP);
          expect(
            2 * levelSelect.grid.itemWidth + levelSelect.grid.gapX,
            `${vp.name} 两个关卡项 + 间距必须放进扣除 padding/border 的内容宽`,
          ).toBeLessThanOrEqual(levelSelect.width - 2 * levelSelect.padding - 4 + 0.01);
          expect(levelSelect.grid.itemHeight).toBeGreaterThanOrEqual(MIN_TAP);
          expect(levelSelect.closeTargetPx).toBeGreaterThanOrEqual(MIN_TAP);
          // 胜负面层双按钮可点。
          expect(result.buttonHeight).toBeGreaterThanOrEqual(MIN_TAP);
        }
      });
    }
  }
});

describe('高屏剩余空间分配到桌框而非整页平移', () => {
  for (const level of [
    { name: 'L1 高屏', rows: 2, columns: 2, cardCount: 4 },
    { name: 'L4 高屏', rows: 3, columns: 4, cardCount: 12 },
  ]) {
    it(`${level.name}：table 从原位置开始，spare 进入网格/桌框且操作落到底部`, () => {
      const input = {
        viewportWidth: 390,
        viewportHeight: 844,
        safeAreaTop: 44,
        safeAreaBottom: 34,
        rows: level.rows,
        columns: level.columns,
        cardCount: level.cardCount,
        scene: 'playing' as const,
      };
      const base = computeGameLayout(input);
      const filled = computeGameLayout({ ...input, fillAvailableHeight: true });
      const spare = filled.availableHeight - base.totalUsedHeight;
      expect(spare).toBeGreaterThan(0);
      expect(filled.fits).toBe(true);
      expect(filled.overflowY).toBe(0);
      expect(filled.table.top).toBe(base.table.top);
      expect(filled.table.top).toBeGreaterThanOrEqual(filled.paddingTop + filled.hud.height);
      expect(filled.board.height).toBeCloseTo(base.board.height + spare, 2);
      expect(filled.table.height).toBeCloseTo(base.table.height + spare, 2);
      expect(filled.board.top).toBeCloseTo(base.board.top + spare / 2, 2);
      expect(filled.primaryAction.top).toBeCloseTo(base.primaryAction.top + spare, 2);
      expect(filled.totalUsedHeight).toBeCloseTo(filled.availableHeight, 2);
      expect(filled.primaryAction.top + filled.primaryAction.height + filled.paddingBottom)
        .toBeCloseTo(filled.availableHeight, 2);
      expect(filled.board.cardWidth).toBe(base.board.cardWidth);
      expect(filled.board.cardHeight).toBe(base.board.cardHeight);
      expect(filled.board.height - spare).toBeCloseTo(
        filled.rows * filled.board.cardHeight + (filled.rows - 1) * filled.board.gapY,
        2,
      );
      expect(filled.board.top + (filled.board.height - spare)).toBeLessThanOrEqual(
        filled.table.top + filled.table.paddingTop + filled.board.height + 0.01,
      );
    });
  }

  it('L10 小屏无可见 spare：列数/卡片/紧凑档不变，行为不拉伸', () => {
    const input = {
      viewportWidth: 320, viewportHeight: 568, rows: 6, columns: 5, cardCount: 30,
      scene: 'playing' as const,
    };
    const base = computeGameLayout(input);
    const filled = computeGameLayout({ ...input, fillAvailableHeight: true });
    expect(filled.availableHeight - base.totalUsedHeight).toBeLessThanOrEqual(0.02);
    expect(filled.board.cardWidth).toBe(base.board.cardWidth);
    expect(filled.board.cardHeight).toBe(base.board.cardHeight);
    expect(filled.board.height - (filled.availableHeight - base.totalUsedHeight))
      .toBeCloseTo(base.board.height, 2);
    expect(filled.columns).toBe(5);
    expect(filled.compactLevel).toBe(2);
    expect(filled.totalUsedHeight).toBeCloseTo(filled.availableHeight, 2);
  });
});

describe('390×844 / 320×568 双尺寸竖屏舞台构图', () => {
  for (const testCase of [
    { name: '390x844', width: 390, height: 844, safeTop: 44, safeBottom: 34, companion: 64, compact: 0 },
    { name: '320x568', width: 320, height: 568, safeTop: 47, safeBottom: 34, companion: 44, compact: 2 },
  ] as const) {
    it(`${testCase.name} 保留纵向紧凑陪伴区，不缩 44px 卡片/操作也不套三栏`, () => {
      const layout = computeGameLayout({
        viewportWidth: testCase.width,
        viewportHeight: testCase.height,
        safeAreaTop: testCase.safeTop,
        safeAreaBottom: testCase.safeBottom,
        rows: 6,
        columns: 5,
        cardCount: 30,
        scene: 'playing',
        fillAvailableHeight: true,
      });
      expect(layout.fits).toBe(true);
      expect(layout.overflowY).toBe(0);
      expect(layout.compactLevel).toBe(testCase.compact);
      expect(layout.companion.height).toBe(testCase.companion);
      expect(layout.companion.width).toBe(layout.contentWidth);
      expect(layout.table.width).toBe(layout.contentWidth);
      expect(layout.companion.top + layout.companion.height)
        .toBeLessThanOrEqual(layout.table.top + 0.01);
      expect(layout.table.top + layout.table.height)
        .toBeLessThanOrEqual(layout.primaryAction.top + 0.01);
      expect(layout.board.cardWidth).toBeGreaterThanOrEqual(MIN_CARD);
      expect(layout.board.cardHeight).toBeGreaterThanOrEqual(MIN_CARD);
      expect(layout.primaryAction.height).toBeGreaterThanOrEqual(MIN_TAP);
      expect(layout.primaryAction.top + layout.primaryAction.height)
        .toBeLessThanOrEqual(layout.availableHeight + 0.01);
    });
  }
});

describe('行列边界 2..6 行 x 2..5 列', () => {
  const gridCases: Array<{ rows: number; columns: number }> = [];
  for (let rows = LAYOUT_LIMITS.MIN_ROWS; rows <= LAYOUT_LIMITS.MAX_ROWS; rows += 1) {
    for (let columns = LAYOUT_LIMITS.MIN_COLUMNS; columns <= LAYOUT_LIMITS.MAX_COLUMNS; columns += 1) {
      gridCases.push({ rows, columns });
    }
  }
  it('共 20 个组合且覆盖 2x2 与 6x5 两角', () => {
    expect(gridCases).toHaveLength(20);
    expect(gridCases[0]).toEqual({ rows: 2, columns: 2 });
    expect(gridCases[gridCases.length - 1]).toEqual({ rows: 6, columns: 5 });
  });

  for (const vp of [
    VIEWPORTS[0], // 320×568 最紧视口
    VIEWPORTS[3], // 430×932 最大视口（验证内容宽度约束）
  ]) {
    it(`${vp.name} 全部行列组合单屏可用且无横向溢出`, () => {
      for (const grid of gridCases) {
        const layout = computeGameLayout({
          viewportWidth: vp.width,
          viewportHeight: vp.height,
          safeAreaTop: vp.safeTop,
          safeAreaBottom: vp.safeBottom,
          rows: grid.rows,
          columns: grid.columns,
          cardCount: grid.rows * grid.columns,
        });
        expectMainScreenFits(layout, vp);
        // 卡数与行列一致，且不超 30 上限。
        expect(layout.board.rows).toBe(grid.rows);
        expect(layout.board.columns).toBe(grid.columns);
        expect(layout.cardCount).toBeLessThanOrEqual(
          LAYOUT_LIMITS.MAX_CARD_COUNT,
        );
        // 大屏内容宽度受约束，不盲目放大。
        expect(layout.board.cardWidth).toBeLessThanOrEqual(
          LAYOUT_LIMITS.MAX_CARD_PX + 0.01,
        );
      }
    });
  }

  it('320x568 加满安全区（44/34）后 6x5 仍单屏可用', () => {
    const layout = computeGameLayout({
      viewportWidth: 320,
      viewportHeight: 568,
      safeAreaTop: 44,
      safeAreaBottom: 34,
      rows: 6,
      columns: 5,
      cardCount: 30,
    });
    expectMainScreenFits(layout, {
      name: '320x568+safe',
      width: 320,
      height: 568,
      safeTop: 44,
      safeBottom: 34,
    });
  });
});

describe('30 张卡上限', () => {
  for (const vp of VIEWPORTS) {
    it(`${vp.name} 6x5=30 卡完整单屏`, () => {
      const layout = computeGameLayout({
        viewportWidth: vp.width,
        viewportHeight: vp.height,
        safeAreaTop: vp.safeTop,
        safeAreaBottom: vp.safeBottom,
        rows: 6,
        columns: 5,
        cardCount: 30,
      });
      expect(layout.cardCount).toBe(30);
      expect(layout.board.cardCount).toBe(30);
      expectMainScreenFits(layout, vp);
    });
  }
});

describe('场景差异与横幅', () => {
  const vp = VIEWPORTS[2];
  it('preview/hint/mismatch 有状态排版指标且不再推挤桌框，playing/won/lost 无', () => {
    const tableTops: number[] = [];
    for (const scene of SCENES) {
      const layout = computeGameLayout({
        viewportWidth: vp.width,
        viewportHeight: vp.height,
        safeAreaTop: vp.safeTop,
        safeAreaBottom: vp.safeBottom,
        rows: 4,
        columns: 4,
        scene,
      });
      if (scene === 'preview' || scene === 'hint' || scene === 'mismatch') {
        expect(layout.statusBar.height).toBeGreaterThan(0);
        expect(layout.statusBar.fontSize).toBeGreaterThan(0);
      } else {
        expect(layout.statusBar.height).toBe(0);
      }
      expectMainScreenFits(layout, vp);
      tableTops.push(layout.table.top);
    }
    // 状态文案进入陪伴气泡，preview/hint/mismatch 与正式局共用同一垂直几何。
    expect(new Set(tableTops).size).toBe(1);
  });
});

describe('空间不足先压缩次要区域', () => {
  it('320x470 上 6x5：先压 HUD/间距保住 44px 最小卡，不靠滚动', () => {
    const layout = computeGameLayout({
      viewportWidth: 320,
      viewportHeight: 470,
      rows: 6,
      columns: 5,
      cardCount: 30,
    });
    expect(layout.fits).toBe(true);
    expect(layout.compactLevel).toBeGreaterThanOrEqual(1);
    expect(layout.board.cardHeight).toBeGreaterThanOrEqual(MIN_CARD);
    expect(layout.board.cardWidth).toBeGreaterThanOrEqual(MIN_CARD);
    // 双行 HUD 从舒适档 100 收紧到 96；更次要陪伴区在极端矮屏隐藏。
    expect(layout.hud.height).toBeLessThan(100);
    expect(layout.companion.height).toBe(0);
    expect(layout.board.gapY).toBe(0);
  });

  it('紧凑档单调：视口越小档位越紧', () => {
    const loose = computeGameLayout({
      viewportWidth: 390,
      viewportHeight: 844,
      safeAreaTop: 44,
      safeAreaBottom: 34,
      rows: 6,
      columns: 5,
      cardCount: 30,
    });
    const tight = computeGameLayout({
      viewportWidth: 320,
      viewportHeight: 470,
      rows: 6,
      columns: 5,
      cardCount: 30,
    });
    expect(tight.compactLevel).toBeGreaterThan(loose.compactLevel);
  });

  it('HUD 高度随档位收紧：dense 档 HUD 比舒适档矮', () => {
    const comfortable = computeGameLayout({
      viewportWidth: 390,
      viewportHeight: 844,
      rows: 2,
      columns: 2,
    });
    const tight = computeGameLayout({
      viewportWidth: 240,
      viewportHeight: 400,
      rows: 6,
      columns: 5,
    });
    expect(comfortable.compactLevel).toBe(0);
    expect(tight.compactLevel).toBe(2);
    expect(tight.hud.height).toBeLessThan(comfortable.hud.height);
  });
});

describe('非法输入安全降级', () => {
  const illegalViewports: Array<[string, number, number]> = [
    ['NaN 宽', Number.NaN, 568],
    ['0 宽', 0, 568],
    ['负高', 320, -5],
    ['Infinity 高', 320, Number.POSITIVE_INFINITY],
  ];
  for (const [name, width, height] of illegalViewports) {
    it(`视口 ${name}：回退 320x568 且可计算`, () => {
      const layout = computeGameLayout({
        viewportWidth: width,
        viewportHeight: height,
        rows: 2,
        columns: 2,
      });
      expect(layout.viewportWidth).toBe(
        LAYOUT_LIMITS.FALLBACK_VIEWPORT_WIDTH_PX,
      );
      expect(layout.viewportHeight).toBe(
        LAYOUT_LIMITS.FALLBACK_VIEWPORT_HEIGHT_PX,
      );
      expect(layout.warnings.length).toBeGreaterThan(0);
      // 回退视口上 2x2 必须仍然单屏可用。
      expect(layout.fits).toBe(true);
      expect(layout.overflowY).toBe(0);
      expectMainScreenFits(layout, {
        name: 'fallback',
        width: 320,
        height: 568,
        safeTop: 0,
        safeBottom: 0,
      });
    });
  }

  it('行列越界被收敛：rows 1->2 / 7->6，columns 1->2 / 6->5', () => {
    const cases: Array<{
      rows: number;
      columns: number;
      wantRows: number;
      wantColumns: number;
    }> = [
      { rows: 1, columns: 3, wantRows: 2, wantColumns: 3 },
      { rows: 7, columns: 3, wantRows: 6, wantColumns: 3 },
      { rows: 3, columns: 1, wantRows: 3, wantColumns: 2 },
      { rows: 3, columns: 6, wantRows: 3, wantColumns: 5 },
      { rows: 0, columns: 0, wantRows: 2, wantColumns: 2 },
    ];
    for (const c of cases) {
      const layout = computeGameLayout({
        viewportWidth: 390,
        viewportHeight: 844,
        rows: c.rows,
        columns: c.columns,
      });
      expect(layout.rows).toBe(c.wantRows);
      expect(layout.columns).toBe(c.wantColumns);
      expect(layout.warnings.length).toBeGreaterThan(0);
      expect(layout.fits).toBe(true);
    }
  });

  it('rows/columns 非数字回退默认 4x4 并警告', () => {
    const layout = computeGameLayout({
      viewportWidth: 390,
      viewportHeight: 844,
      rows: Number.NaN,
      columns: 'not-a-number' as unknown as number,
    });
    expect(layout.rows).toBe(4);
    expect(layout.columns).toBe(4);
    expect(layout.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('cardCount 超上限收敛为 30，非法值回退 rows×columns', () => {
    const over = computeGameLayout({
      viewportWidth: 430,
      viewportHeight: 932,
      rows: 6,
      columns: 5,
      cardCount: 100,
    });
    expect(over.cardCount).toBe(30);
    expect(over.warnings.join('; ')).toContain('cardCount');

    const invalid = computeGameLayout({
      viewportWidth: 430,
      viewportHeight: 932,
      rows: 4,
      columns: 4,
      cardCount: Number.NaN,
    });
    expect(invalid.cardCount).toBe(16);
  });

  it('非法场景回退 playing 并警告', () => {
    const layout = computeGameLayout({
      viewportWidth: 390,
      viewportHeight: 844,
      scene: 'bogus' as PageScene,
    });
    expect(layout.scene).toBe('playing');
    expect(layout.warnings.join('; ')).toContain('scene');
  });

  it('安全区非法/超限收敛：负数按 0，超过 25% 截断', () => {
    const negative = computeGameLayout({
      viewportWidth: 390,
      viewportHeight: 844,
      safeAreaTop: -10,
      safeAreaBottom: Number.NaN,
    });
    expect(negative.safeAreaTop).toBe(0);
    expect(negative.safeAreaBottom).toBe(0);
    expect(negative.warnings.length).toBeGreaterThanOrEqual(2);

    const huge = computeGameLayout({
      viewportWidth: 390,
      viewportHeight: 844,
      safeAreaTop: 500,
    });
    expect(huge.safeAreaTop).toBeLessThanOrEqual(844 * 0.25 + 0.01);
    expect(huge.availableHeight).toBeGreaterThan(0);
  });
});

describe('极小视口：不抛错、不跌破最小可点', () => {
  it('240x400 上 6x5：如实报告溢出，卡片仍 >= 44px', () => {
    const layout = computeGameLayout({
      viewportWidth: 240,
      viewportHeight: 400,
      rows: 6,
      columns: 5,
      cardCount: 30,
    });
    expectAllNumbersFinite(layout);
    // 极小但合法：不应触发输入回退警告。
    expect(layout.warnings).toEqual([]);
    // 240x400 放不下 30 张 >=44px 的卡：允许 fits=false，但必须如实报溢出量。
    if (!layout.fits) {
      expect(layout.overflowY).toBeGreaterThan(0);
    }
    // 最小可点区域是硬下限，任何情况下不跌破。
    expect(layout.board.cardWidth).toBeGreaterThanOrEqual(MIN_CARD);
    expect(layout.board.cardHeight).toBeGreaterThanOrEqual(MIN_CARD);
    expect(layout.primaryAction.height).toBeGreaterThanOrEqual(MIN_TAP);
    expect(layout.compactLevel).toBe(2);
  });

  it('200x240 极限视口不抛错且输出有限数', () => {
    const layout = computeGameLayout({
      viewportWidth: 200,
      viewportHeight: 240,
      rows: 6,
      columns: 5,
      scene: 'preview',
    });
    expectAllNumbersFinite(layout);
    expect(layout.board.cardWidth).toBeGreaterThanOrEqual(MIN_CARD);
    expect(layout.board.cardHeight).toBeGreaterThanOrEqual(MIN_CARD);
    expect(layout.fits).toBe(false);
    expect(layout.overflowY).toBeGreaterThan(0);
  });
});

describe('选关弹层独立计算', () => {
  for (const vp of VIEWPORTS) {
    it(`${vp.name} 10 关弹层完整放下且全项可点`, () => {
      const overlay = computeLevelSelectOverlay({
        viewportWidth: vp.width,
        viewportHeight: vp.height,
        safeAreaTop: vp.safeTop,
        safeAreaBottom: vp.safeBottom,
      });
      expectOverlayFits(overlay, vp);
      expect(overlay.grid.rows * overlay.grid.columns).toBe(10);
      expect(overlay.grid.itemWidth).toBeGreaterThanOrEqual(MIN_TAP);
      expect(overlay.grid.itemHeight).toBeGreaterThanOrEqual(MIN_TAP);
      expect(overlay.closeTargetPx).toBeGreaterThanOrEqual(MIN_TAP);
    });
  }

  it('240x400 极小视口：弹层压到密集档并隐藏次要页脚', () => {
    const overlay = computeLevelSelectOverlay({
      viewportWidth: 240,
      viewportHeight: 400,
    });
    expect(overlay.compactLevel).toBe(2);
    expect(overlay.footerHeight).toBe(0);
    expect(overlay.fits).toBe(true);
    expect(overlay.grid.itemHeight).toBeGreaterThanOrEqual(MIN_TAP);
  });

  it('非法视口回退 320x568 后弹层仍可用', () => {
    const overlay = computeLevelSelectOverlay({
      viewportWidth: Number.NaN,
      viewportHeight: 0,
    });
    expect(overlay.fits).toBe(true);
    expect(overlay.width).toBeGreaterThan(0);
    expect(overlay.left).toBeGreaterThanOrEqual(0);
    expect(overlay.left + overlay.width).toBeLessThanOrEqual(320.01);
  });
});

describe('选关 2×5 完整同屏（440×823 / 320×568 实机回归）', () => {
  // 440×823 实机截图：两列轨道经 px→rpx→px 往返舍入后恰好压线，第二列
  // 回卷单列且 L10 贴底。本组锁定：固定 2×5、轨道合计留出亚像素余量、
  // rpx 往返后仍不越线、面板含页脚完整落在视口内。
  const REGRESSION_VIEWPORTS: ViewportCase[] = [
    { name: '440x823', width: 440, height: 823, safeTop: 0, safeBottom: 0 },
    { name: '320x568', width: 320, height: 568, safeTop: 0, safeBottom: 0 },
  ];

  for (const vp of REGRESSION_VIEWPORTS) {
    it(`${vp.name}：固定 2 列 × 5 行、轨道留亚像素余量、含页脚完整同屏`, () => {
      const overlay = computeLevelSelectOverlay({
        viewportWidth: vp.width,
        viewportHeight: vp.height,
      });
      expectOverlayFits(overlay, vp);
      expect(overlay.grid.columns).toBe(2);
      expect(overlay.grid.rows).toBe(5);
      expect(overlay.compactLevel).toBe(0);
      expect(overlay.footerHeight).toBeGreaterThan(0);
      // 高度就是 2 列几何（非 10 行单列），页脚完整计入。
      expect(overlay.height).toBeCloseTo(
        2 * overlay.padding +
          overlay.headerHeight +
          overlay.grid.gapY +
          5 * overlay.grid.itemHeight +
          4 * overlay.grid.gapY +
          overlay.padding +
          overlay.footerHeight,
        2,
      );
      // 轨道合计（两列 + 列距）严格小于内容宽，且余量 ≥ 每项 ε 之和。
      const contentWidth = overlay.width - 2 * overlay.padding - 4;
      const trackTotal = 2 * overlay.grid.itemWidth + overlay.grid.gapX;
      expect(trackTotal).toBeLessThanOrEqual(contentWidth);
      expect(contentWidth - trackTotal).toBeGreaterThanOrEqual(0.25);
      // rpx 往返闭环：内联 rpx 值渲染回 px 后，轨道合计仍不越过内容宽。
      const toRpx = (value: number) => pxToRpx(value, vp.width);
      const backToPx = (value: number) => (value * vp.width) / 750;
      const trackTotalRtx =
        2 * backToPx(toRpx(overlay.grid.itemWidth)) +
        backToPx(toRpx(overlay.grid.gapX));
      const contentWidthRtx =
        backToPx(toRpx(overlay.width)) -
        2 * backToPx(toRpx(overlay.padding)) -
        4;
      expect(trackTotalRtx).toBeLessThan(contentWidthRtx);
    });
  }

  it('411x781 败局面层完整放下且结果按钮热区达标', () => {
    const overlay = computeResultOverlay({
      viewportWidth: 411,
      viewportHeight: 781,
    });
    expectOverlayFits(overlay, {
      name: '411x781', width: 411, height: 781, safeTop: 0, safeBottom: 0,
    });
    expect(overlay.buttonHeight).toBeGreaterThanOrEqual(MIN_TAP);
  });
});

describe('胜负面层独立计算', () => {
  for (const vp of VIEWPORTS) {
    it(`${vp.name} 胜负面层完整放下且按钮可点`, () => {
      const overlay = computeResultOverlay({
        viewportWidth: vp.width,
        viewportHeight: vp.height,
        safeAreaTop: vp.safeTop,
        safeAreaBottom: vp.safeBottom,
      });
      expectOverlayFits(overlay, vp);
      expect(overlay.buttonHeight).toBeGreaterThanOrEqual(MIN_TAP);
      expect(overlay.titleFontSize).toBeGreaterThanOrEqual(14);
      expect(overlay.statRowFontSize).toBeGreaterThanOrEqual(12);
    });
  }
});

describe('独立配对进度区：桌框底部几何（2026-11 遮挡修复）', () => {
  const bottomChromeRpx =
    TABLE_FRAME_CHROME_RPX.safePaddingBottom +
    TABLE_FRAME_CHROME_RPX.progressGapTop +
    TABLE_FRAME_CHROME_RPX.progressHeight +
    TABLE_FRAME_CHROME_RPX.progressGapBottom;
  const topChromeRpx =
    TABLE_FRAME_CHROME_RPX.captionBand + TABLE_FRAME_CHROME_RPX.safePaddingTop;

  it('chrome 常量闭环：上=桌题+安全上padding；下=安全下padding+进度上间距+高度+下沿间距', () => {
    // 数值锁定（memory-board/index.wxss 同数值静态实现，组件不复制公式）。
    expect(TABLE_FRAME_CHROME_RPX.captionBand).toBe(30);
    expect(TABLE_FRAME_CHROME_RPX.safePaddingTop).toBe(28);
    expect(TABLE_FRAME_CHROME_RPX.safePaddingBottom).toBe(30);
    expect(TABLE_FRAME_CHROME_RPX.progressGapTop).toBe(12);
    expect(TABLE_FRAME_CHROME_RPX.progressHeight).toBe(44);
    expect(TABLE_FRAME_CHROME_RPX.progressGapBottom).toBe(10);
    expect(topChromeRpx).toBe(58);
    expect(bottomChromeRpx).toBe(96);
    // 进度区与 felt 下沿、桌框下沿均有正间距（387~390 实机不贴边不挤压）。
    expect(TABLE_FRAME_CHROME_RPX.progressGapTop).toBeGreaterThan(0);
    expect(TABLE_FRAME_CHROME_RPX.progressGapBottom).toBeGreaterThan(0);
    // 进度区高度容纳暖白文本行：390 视口换算 ≥ 18px。
    expect((TABLE_FRAME_CHROME_RPX.progressHeight * 390) / 750).toBeGreaterThanOrEqual(18);
    // 320 视口换算也 ≥ 密集档文本行（11px 字号 × 1.2 行高）。
    expect((TABLE_FRAME_CHROME_RPX.progressHeight * 320) / 750).toBeGreaterThanOrEqual(13.2);
  });

  it('table.paddingBottom 计入独立进度区并随视口缩放（rpx 唯一入口换算）', () => {
    for (const [width, expectedBottom] of [
      [390, 49.92],
      [320, 40.96],
      [430, 55.04],
    ] as const) {
      const layout = computeGameLayout({
        viewportWidth: width,
        viewportHeight: width === 320 ? 568 : 844,
        rows: 3,
        columns: 4,
        cardCount: 12,
        scene: 'playing',
      });
      expect(layout.table.paddingBottom, `${width} 宽底部 chrome`).toBeCloseTo(
        (bottomChromeRpx * width) / 750,
        2,
      );
      expect(layout.table.paddingBottom).toBe(expectedBottom);
      // 桌框整体高度 = 上 chrome + 网格 + 下 chrome（进度区几何被完整计入）。
      expect(layout.table.height).toBeCloseTo(
        layout.table.paddingTop + layout.board.height + layout.table.paddingBottom,
        2,
      );
    }
  });

  it('进度区三条垂直分离带在目标视口均为正 px（不与 felt/桌沿/操作区相叠）', () => {
    const layout = computeGameLayout({
      viewportWidth: 390,
      viewportHeight: 844,
      safeAreaTop: 44,
      safeAreaBottom: 34,
      rows: 3,
      columns: 4,
      cardCount: 12,
      scene: 'playing',
      fillAvailableHeight: true,
    });
    const scale = 390 / 750;
    // felt 下沿 → 进度区上沿（≥ 6px）。
    expect(TABLE_FRAME_CHROME_RPX.progressGapTop * scale).toBeGreaterThanOrEqual(6);
    // 进度区高度（≥ 22px，暖白文本垂直居中）。
    expect(TABLE_FRAME_CHROME_RPX.progressHeight * scale).toBeGreaterThanOrEqual(22);
    // 进度区下沿 → 桌框下沿（≥ 5px，不贴桌沿）。
    expect(TABLE_FRAME_CHROME_RPX.progressGapBottom * scale).toBeGreaterThanOrEqual(5);
    // 操作区在桌框之外：与进度区之间隔着 gapBoardAction。
    expect(layout.primaryAction.top).toBeGreaterThanOrEqual(
      layout.table.top + layout.table.height - 0.01,
    );
    // 单屏闭合：桌框 + 操作区完整留在可用高度内（含底部安全区）。
    expect(layout.primaryAction.top + layout.primaryAction.height).toBeLessThanOrEqual(
      layout.availableHeight + 0.01,
    );
  });
});

describe('pxToRpx 换算', () => {
  it('750rpx = 视口宽', () => {
    expect(pxToRpx(160, 320)).toBe(375);
    expect(pxToRpx(100, 375)).toBe(200);
    expect(pxToRpx(0, 390)).toBe(0);
  });
  it('非法输入返回 0 而不是抛错', () => {
    expect(pxToRpx(Number.NaN, 320)).toBe(0);
    expect(pxToRpx(100, 0)).toBe(0);
    expect(pxToRpx(100, Number.NaN)).toBe(0);
  });
});

// ==================== 宠物图鉴弹层（petCollection overlay） ====================

describe('宠物图鉴弹层独立计算：320×568 / 390×844（含安全区）三行完整同屏', () => {
  const PET_CASES: ViewportCase[] = [
    { name: '320x568', width: 320, height: 568, safeTop: 0, safeBottom: 0 },
    { name: '390x844-无安全区', width: 390, height: 844, safeTop: 0, safeBottom: 0 },
    { name: '390x844-安全区44/34', width: 390, height: 844, safeTop: 44, safeBottom: 34 },
  ];

  for (const vp of PET_CASES) {
    it(`${vp.name}：三只宠物行 + 余额行 + 页脚完整同屏且热区达标`, () => {
      const overlay = computePetCollectionOverlay({
        viewportWidth: vp.width,
        viewportHeight: vp.height,
        safeAreaTop: vp.safeTop,
        safeAreaBottom: vp.safeBottom,
      });
      expectOverlayFits(overlay, vp);
      // 单列三行（三只宠物），主页面同视口同样单屏。
      expect(overlay.grid.columns).toBe(1);
      expect(overlay.grid.rows).toBe(3);
      expect(overlay.compactLevel).toBe(0);
      expect(overlay.footerHeight).toBeGreaterThan(0);
      // 行高 / 操作按钮 / 关闭热区全部 ≥44px。
      expect(overlay.grid.itemHeight).toBeGreaterThanOrEqual(MIN_TAP);
      expect(overlay.grid.buttonHeight).toBeGreaterThanOrEqual(MIN_TAP);
      expect(overlay.grid.actionWidth).toBeGreaterThanOrEqual(MIN_TAP);
      expect(overlay.grid.imageSize).toBeGreaterThan(0);
      expect(overlay.closeTargetPx).toBeGreaterThanOrEqual(MIN_TAP);
      expect(overlay.balanceHeight).toBeGreaterThan(0);
      expect(overlay.headerFontSize).toBeGreaterThanOrEqual(14);
      expect(overlay.grid.statusFontSize).toBeGreaterThanOrEqual(12);
      // 高度就是数值闭环：padding×2 + 头部 + 余额行 + 间距 + 3 行 + 2 间距 + 页脚距 + 页脚。
      const footerGap = overlay.footerHeight > 0 ? overlay.padding : 0;
      expect(overlay.height).toBeCloseTo(
        2 * overlay.padding +
          overlay.headerHeight +
          overlay.balanceHeight +
          overlay.grid.gapY +
          3 * overlay.grid.itemHeight +
          2 * overlay.grid.gapY +
          footerGap +
          overlay.footerHeight,
        2,
      );
      // 三行网格底部仍在面板内（面板高度即上面闭合账）。
      const gridBottom =
        overlay.top +
        overlay.padding +
        overlay.headerHeight +
        overlay.balanceHeight +
        overlay.grid.gapY +
        3 * overlay.grid.itemHeight +
        2 * overlay.grid.gapY;
      expect(gridBottom).toBeLessThanOrEqual(overlay.top + overlay.height + 0.01);
      // 单列轨道合计不超内容宽（扣 padding 与 2px 双侧 border）。
      const contentWidth = overlay.width - 2 * overlay.padding - 4;
      expect(overlay.grid.itemWidth).toBeLessThanOrEqual(contentWidth);
      expect(contentWidth - overlay.grid.itemWidth).toBeGreaterThanOrEqual(0.25);
      // rpx 往返闭环：内联 rpx 渲染回 px 后轨道仍不越线。
      const toRpx = (value: number) => pxToRpx(value, vp.width);
      const backToPx = (value: number) => (value * vp.width) / 750;
      const trackTotalRtx = backToPx(toRpx(overlay.grid.itemWidth));
      const contentWidthRtx =
        backToPx(toRpx(overlay.width)) -
        2 * backToPx(toRpx(overlay.padding)) -
        4;
      expect(trackTotalRtx).toBeLessThan(contentWidthRtx);
      // 同视口主页面（computeGameLayout 挂载的同一 overlay）也完整同屏。
      const layout = computeGameLayout({
        viewportWidth: vp.width,
        viewportHeight: vp.height,
        safeAreaTop: vp.safeTop,
        safeAreaBottom: vp.safeBottom,
        rows: 4,
        columns: 4,
        scene: 'playing',
      });
      expect(layout.fits).toBe(true);
      expect(layout.overflowY).toBe(0);
      expect(layout.overlays.petCollection).toEqual(overlay);
    });
  }

  it('240x400 极小视口：压到密集档并隐藏次要页脚，行高/按钮仍 ≥44px', () => {
    const overlay = computePetCollectionOverlay({
      viewportWidth: 240,
      viewportHeight: 400,
    });
    expect(overlay.compactLevel).toBe(2);
    expect(overlay.footerHeight).toBe(0);
    expect(overlay.fits).toBe(true);
    expect(overlay.grid.itemHeight).toBeGreaterThanOrEqual(MIN_TAP);
    expect(overlay.grid.buttonHeight).toBeGreaterThanOrEqual(MIN_TAP);
    expect(overlay.grid.actionWidth).toBeGreaterThanOrEqual(MIN_TAP);
  });

  it('非法视口回退 320x568 后弹层仍可用', () => {
    const overlay = computePetCollectionOverlay({
      viewportWidth: Number.NaN,
      viewportHeight: 0,
    });
    expect(overlay.fits).toBe(true);
    expect(overlay.width).toBeGreaterThan(0);
    expect(overlay.left).toBeGreaterThanOrEqual(0);
    expect(overlay.left + overlay.width).toBeLessThanOrEqual(320.01);
    expect(overlay.grid.rows).toBe(3);
  });

  it('平衡余额行字号与状态字号随档位收紧但不低于下限', () => {
    const regular = computePetCollectionOverlay({ viewportWidth: 390, viewportHeight: 844 });
    const dense = computePetCollectionOverlay({ viewportWidth: 240, viewportHeight: 400 });
    expect(regular.balanceFontSize).toBeGreaterThan(dense.balanceFontSize);
    expect(regular.grid.itemFontSize).toBeGreaterThan(dense.grid.itemFontSize);
    expect(dense.grid.statusFontSize).toBeGreaterThanOrEqual(12);
    expect(dense.balanceFontSize).toBeGreaterThanOrEqual(12);
  });
});

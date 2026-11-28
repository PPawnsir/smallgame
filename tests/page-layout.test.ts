import { describe, expect, it } from 'vitest';
import { LEVEL_CONFIGS } from '../miniprogram/utils/challenge';
import {
  LAYOUT_LIMITS,
  computeGameLayout,
  pxToRpx,
  type PageScene,
} from '../miniprogram/utils/mobile-layout';

// 旧 Page/WXML 结构断言已退役；10 关六状态的真实纯几何回归原样保留。
const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
] as const;
const SCENES: readonly PageScene[] = ['preview', 'playing', 'won', 'lost', 'hint', 'mismatch'];

describe('真实数值单屏布局（10 关 × 目标视口 × 六状态）', () => {
  it('10 关保持 2～6 行、2～5 列且最多 30 张卡', () => {
    expect(LEVEL_CONFIGS).toHaveLength(10);
    expect([...new Set(LEVEL_CONFIGS.map((item) => item.columns))]).toEqual([2, 3, 4, 5]);
    for (const config of LEVEL_CONFIGS) {
      expect(config.rows).toBeGreaterThanOrEqual(2);
      expect(config.rows).toBeLessThanOrEqual(6);
      expect(config.columns).toBeGreaterThanOrEqual(2);
      expect(config.columns).toBeLessThanOrEqual(5);
      expect(config.rows * config.columns).toBe(config.pairCount * 2);
      expect(config.rows * config.columns).toBeLessThanOrEqual(30);
    }
  });

  for (const viewport of VIEWPORTS) {
    it(`${viewport.width}×${viewport.height}：全部关卡与 preview/playing/won/lost/hint/mismatch 均无横纵溢出`, () => {
      for (const config of LEVEL_CONFIGS) {
        for (const scene of SCENES) {
          const layout = computeGameLayout({
            viewportWidth: viewport.width,
            viewportHeight: viewport.height,
            rows: config.rows,
            columns: config.columns,
            cardCount: config.rows * config.columns,
            scene,
          });
          const label = `${viewport.width}×${viewport.height} L${config.level} ${scene}`;
          expect(layout.fits, label).toBe(true);
          expect(layout.overflowY, label).toBe(0);
          expect(layout.totalUsedHeight, label).toBeLessThanOrEqual(layout.availableHeight + 0.01);
          expect(layout.board.cardCount, label).toBe(config.rows * config.columns);
          expect(layout.board.left, label).toBeGreaterThanOrEqual(0);
          expect(layout.board.left + layout.board.width, label).toBeLessThanOrEqual(viewport.width + 0.01);
          expect(layout.board.cardWidth, label).toBeGreaterThanOrEqual(LAYOUT_LIMITS.MIN_CARD_PX);
          expect(layout.board.cardHeight, label).toBeGreaterThanOrEqual(LAYOUT_LIMITS.MIN_CARD_PX);
          expect(layout.board.cardWidth, label).toBeLessThanOrEqual(LAYOUT_LIMITS.MAX_CARD_PX);
          expect(layout.board.cardFontSize, label).toBeCloseTo(
            Math.min(30, Math.max(14, layout.board.cardWidth * 0.4)),
            2,
          );
          expect(layout.primaryAction.height, label).toBeGreaterThanOrEqual(LAYOUT_LIMITS.MIN_TAPPABLE_PX);
        }
      }
    });
  }

  it('preview/hint/mismatch 分配状态区，playing/won/lost 收起状态区且棋盘不重叠', () => {
    for (const scene of SCENES) {
      const layout = computeGameLayout({ viewportWidth: 320, viewportHeight: 568, rows: 6, columns: 5, cardCount: 30, scene });
      const shouldShowBanner = scene === 'preview' || scene === 'hint' || scene === 'mismatch';
      expect(layout.statusBar.height > 0, scene).toBe(shouldShowBanner);
      expect(layout.board.top).toBeGreaterThanOrEqual(layout.paddingTop + layout.hud.height);
      expect(layout.primaryAction.top).toBeGreaterThanOrEqual(layout.board.top + layout.board.height);
    }
  });

  it('选关 2×5 网格、关闭热区与结算四条战绩/按钮均落在已计算面板内', () => {
    for (const viewport of VIEWPORTS) {
      const layout = computeGameLayout({ viewportWidth: viewport.width, viewportHeight: viewport.height, rows: 6, columns: 5, cardCount: 30, scene: 'preview' });
      const select = layout.overlays.levelSelect;
      const result = layout.overlays.result;
      expect(select.fits).toBe(true);
      expect(select.grid.rows).toBe(5);
      expect(select.grid.columns).toBe(2);
      expect(select.grid.rows * select.grid.columns).toBe(10);
      expect(select.closeTargetPx).toBeGreaterThanOrEqual(44);
      expect(select.top + select.height).toBeLessThanOrEqual(viewport.height + 0.01);
      expect(select.left + select.width).toBeLessThanOrEqual(viewport.width + 0.01);
      const selectContentHeight =
        select.padding * 2 + select.headerHeight + select.grid.gapY +
        select.grid.rows * select.grid.itemHeight + (select.grid.rows - 1) * select.grid.gapY +
        (select.footerHeight > 0 ? select.padding + select.footerHeight : 0);
      expect(select.height).toBeCloseTo(selectContentHeight, 2);
      expect(result.fits).toBe(true);
      expect(result.buttonHeight).toBeGreaterThanOrEqual(44);
      expect(result.top + result.height).toBeLessThanOrEqual(viewport.height + 0.01);
      const resultContentHeight =
        result.padding * 2 + result.titleHeight +
        (result.statRowFontSize * 1.4 + 4) + (27 + 8) +
        (result.statRowHeight + 16 + 8) +
        (4 * result.statRowHeight + 3 * result.statGapY + 10) +
        12 + result.buttonHeight;
      expect(result.height).toBeCloseTo(resultContentHeight, 2);
    }
  });

  it('安全区真实参与计算：L10 小屏仍完整，弹层不越过安全边界', () => {
    const layout = computeGameLayout({
      viewportWidth: 320, viewportHeight: 568, safeAreaTop: 20, safeAreaBottom: 20,
      rows: 6, columns: 5, cardCount: 30, scene: 'preview',
    });
    expect(layout.availableHeight).toBe(528);
    expect(layout.fits).toBe(true);
    expect(layout.overflowY).toBe(0);
    for (const overlay of [layout.overlays.levelSelect, layout.overlays.result]) {
      expect(overlay.top).toBeGreaterThanOrEqual(20);
      expect(overlay.top + overlay.height).toBeLessThanOrEqual(548.01);
    }
  });

  it('px/rpx 使用同一视口换算', () => {
    expect(pxToRpx(48, 320)).toBe(112.5);
    expect(pxToRpx(62, 390)).toBeCloseTo(119.23, 2);
  });
});

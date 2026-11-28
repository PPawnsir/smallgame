import { describe, expect, it } from 'vitest';
import { buildPetCollectionViewModel } from '../miniprogram/components/shared/view-models';
import { buildLayoutRpx } from '../miniprogram/components/shared/layout-rpx';
import { computeGameLayout, pxToRpx, type GameLayout } from '../miniprogram/utils/mobile-layout';
import { createPetMeta, PET_CATALOG } from '../miniprogram/utils/pets';

// 原生 pet-collection-dialog 已退役；保留 Canvas 图鉴继续消费的 VM 与 overlay 几何回归。
const view390: GameLayout = computeGameLayout({
  viewportWidth: 390,
  viewportHeight: 844,
  safeAreaTop: 44,
  safeAreaBottom: 34,
  rows: 3,
  columns: 4,
  cardCount: 12,
  scene: 'playing',
});
const view320: GameLayout = computeGameLayout({
  viewportWidth: 320,
  viewportHeight: 568,
  rows: 4,
  columns: 4,
  scene: 'playing',
});
const layoutRpx390 = buildLayoutRpx(view390);
const layoutRpx320 = buildLayoutRpx(view320);

describe('宠物图鉴共享 VM：余额、前置关、拥有与携带状态', () => {
  it('新档三宠均 insufficient，碎片与前置关各自独立展示', () => {
    const vm = buildPetCollectionViewModel(createPetMeta(), 1);
    expect(vm.pets.map((pet) => pet.petId)).toEqual(PET_CATALOG.map((pet) => pet.id));
    expect(vm.pets.every((pet) => pet.status === 'insufficient')).toBe(true);
    expect(vm.pets.map((pet) => pet.requiredCompletedLevel)).toEqual([1, 3, 6]);
    expect(vm.pets.map((pet) => pet.fragmentCost)).toEqual([40, 110, 240]);
  });

  it('余额足额但前置不足仍拒绝；已拥有与已携带状态独立', () => {
    expect(buildPetCollectionViewModel({ ...createPetMeta(), fragments: 999 }, 2).pets)
      .toMatchObject([
        { status: 'redeemable' },
        { status: 'insufficient', statusText: '需先通关第 3 关' },
        { status: 'insufficient', statusText: '需先通关第 6 关' },
      ]);
    const owned = buildPetCollectionViewModel({
      ...createPetMeta(), ownedPetIds: ['pu-tong'], activePetId: null,
    }, 2);
    expect(owned.pets[0]).toMatchObject({ status: 'owned', carried: false });
    const carried = buildPetCollectionViewModel({
      ...createPetMeta(), ownedPetIds: ['pu-tong'], activePetId: 'pu-tong',
    }, 2);
    expect(carried.pets[0]).toMatchObject({ status: 'carried', carried: true });
  });
});

describe('layoutRpx 数值布局：双视口完整同屏与 rpx 镜像', () => {
  const CASES: readonly [string, GameLayout, ReturnType<typeof buildLayoutRpx>][] = [
    ['320x568', view320, layoutRpx320],
    ['390x844(44/34)', view390, layoutRpx390],
  ];
  for (const [name, px, rpx] of CASES) {
    it(`${name}：主页面 fits / overflowY=0，图鉴 overlay fits 且三行在视口内`, () => {
      expect(px.fits).toBe(true);
      expect(px.overflowY).toBe(0);
      const overlay = px.overlays.petCollection;
      expect(overlay.fits).toBe(true);
      expect(overlay.top).toBeGreaterThanOrEqual(px.safeAreaTop - 0.01);
      expect(overlay.top + overlay.height).toBeLessThanOrEqual(px.viewportHeight - px.safeAreaBottom + 0.01);
      expect(overlay.left).toBeGreaterThanOrEqual(0);
      expect(overlay.left + overlay.width).toBeLessThanOrEqual(px.viewportWidth + 0.01);
      expect(overlay.grid.rows * overlay.grid.columns).toBe(3);
      expect(overlay.grid.itemHeight).toBeGreaterThanOrEqual(44);
      expect(overlay.grid.buttonHeight).toBeGreaterThanOrEqual(44);
      expect(overlay.grid.actionWidth).toBeGreaterThanOrEqual(44);
      expect(overlay.closeTargetPx).toBeGreaterThanOrEqual(44);
    });

    it(`${name}：rpx 镜像只换算尺寸字段，计数/布尔/视口原样保留`, () => {
      const overlayPx = px.overlays.petCollection;
      const overlayRpx = rpx.overlays.petCollection;
      expect(rpx.viewportWidth).toBe(px.viewportWidth);
      expect(overlayRpx.grid.rows).toBe(3);
      expect(overlayRpx.grid.columns).toBe(1);
      expect(overlayRpx.compactLevel).toBe(overlayPx.compactLevel);
      expect(overlayRpx.fits).toBe(true);
      const width = px.viewportWidth;
      expect(overlayRpx.width).toBe(pxToRpx(overlayPx.width, width));
      expect(overlayRpx.height).toBe(pxToRpx(overlayPx.height, width));
      expect(overlayRpx.top).toBe(pxToRpx(overlayPx.top, width));
      expect(overlayRpx.padding).toBe(pxToRpx(overlayPx.padding, width));
      expect(overlayRpx.headerHeight).toBe(pxToRpx(overlayPx.headerHeight, width));
      expect(overlayRpx.balanceHeight).toBe(pxToRpx(overlayPx.balanceHeight, width));
      expect(overlayRpx.closeTargetPx).toBe(pxToRpx(overlayPx.closeTargetPx, width));
      expect(overlayRpx.grid.itemWidth).toBe(pxToRpx(overlayPx.grid.itemWidth, width));
      expect(overlayRpx.grid.itemHeight).toBe(pxToRpx(overlayPx.grid.itemHeight, width));
      expect(overlayRpx.grid.imageSize).toBe(pxToRpx(overlayPx.grid.imageSize, width));
      expect(overlayRpx.grid.actionWidth).toBe(pxToRpx(overlayPx.grid.actionWidth, width));
      expect(overlayRpx.grid.buttonHeight).toBe(pxToRpx(overlayPx.grid.buttonHeight, width));
      expect(overlayRpx.grid.statusFontSize).toBe(pxToRpx(overlayPx.grid.statusFontSize, width));
    });
  }

  it('rpx 往返闭环：单列轨道渲染回 px 后仍不越内容宽', () => {
    for (const [name, px, rpx] of CASES) {
      const backToPx = (value: number) => (value * px.viewportWidth) / 750;
      const trackTotalRtx = backToPx(rpx.overlays.petCollection.grid.itemWidth);
      const contentWidthRtx =
        backToPx(rpx.overlays.petCollection.width) -
        2 * backToPx(rpx.overlays.petCollection.padding) - 4;
      expect(trackTotalRtx, `${name} 轨道合计应小于内容宽`).toBeLessThan(contentWidthRtx);
      expect(backToPx(rpx.overlays.petCollection.grid.itemHeight)).toBeGreaterThanOrEqual(44 - 0.01);
      expect(backToPx(rpx.overlays.petCollection.grid.buttonHeight)).toBeGreaterThanOrEqual(44 - 0.01);
    }
  });
});

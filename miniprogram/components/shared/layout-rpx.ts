// 共享布局 rpx 契约：Canvas 与 VM 统一复用 buildLayoutRpx / layoutSceneForStatus。
//
// 规则（与页面现有实现逐行等价，禁止另写尺寸公式）：
// - 尺寸类字段经 mobile-layout.pxToRpx 换算（750rpx = 视口宽）；
// - rows / columns / compactLevel 等计数与布尔（fits / viewportDegraded 等）原样保留；
// - 换算白名单 RPX_KEYS 与页面保持同一份语义。
// 本模块为纯函数，不引入 wx / 存储 / 定时器；后续组件卡与集成卡统一从这里导入。

import { pxToRpx, type GameLayout, type PageScene } from '../../utils/mobile-layout';
import type { GameStatus } from '../../utils/game';

/** rpx 换算白名单：只换算尺寸类字段；rows/columns 等计数与布尔原样保留。 */
export const RPX_KEYS: ReadonlySet<string> = new Set([
  'top',
  'left',
  'width',
  'height',
  'padding',
  'paddingTop',
  'paddingBottom',
  'marginX',
  'marginY',
  'availableHeight',
  'contentWidth',
  'contentLeft',
  'overflowY',
  'cardWidth',
  'cardHeight',
  'gapX',
  'gapY',
  'cardFontSize',
  'cardBorderRadius',
  'primaryFontSize',
  'secondaryFontSize',
  'fontSize',
  'itemWidth',
  'itemHeight',
  'itemFontSize',
  'headerHeight',
  'headerFontSize',
  'closeTargetPx',
  'footerHeight',
  'footerFontSize',
  'titleHeight',
  'titleFontSize',
  'statRowHeight',
  'statRowFontSize',
  'statGapY',
  'buttonHeight',
  'buttonFontSize',
  'buttonGapX',
  // 宠物图鉴 overlay（petCollection）新增尺寸键：余额行 / 状态字号 / 形象边长 /
  // 操作宽。计数（rows/columns）与布尔（fits）仍不在白名单，原样保留。
  'balanceHeight',
  'balanceFontSize',
  'statusFontSize',
  'imageSize',
  'actionWidth',
]);

/** 递归镜像布局树：白名单内数值字段经 pxToRpx 换算，其余字段原样复制。 */
export function toRpxTree(node: unknown, key: string, width: number): unknown {
  if (typeof node === 'number') {
    return RPX_KEYS.has(key) ? pxToRpx(node, width) : node;
  }
  if (Array.isArray(node)) {
    return node.map((item) => toRpxTree(item, key, width));
  }
  if (typeof node === 'object' && node !== null) {
    const result: Record<string, unknown> = {};
    for (const [childKey, value] of Object.entries(node)) {
      result[childKey] = toRpxTree(value, childKey, width);
    }
    return result;
  }
  return node;
}

/**
 * 把 mobile-layout 的 px 布局镜像为 rpx 布局（结构与 GameLayout 完全同构，
 * 尺寸字段值为 rpx，计数/布尔/文案字段不变）。组件卡消费 rpx 值写内联样式。
 */
export function buildLayoutRpx(layout: GameLayout): GameLayout {
  return toRpxTree(layout, 'layout', layout.viewportWidth) as GameLayout;
}

/** 状态 → 布局场景；hint/mismatch 瞬态并入 playing，横幅档位由纯计算决定。 */
export function layoutSceneForStatus(status: GameStatus): PageScene {
  if (status === 'preview') return 'preview';
  if (status === 'won') return 'won';
  if (status === 'lost') return 'lost';
  return 'playing';
}

/** 密集档判定：compactLevel === 2 时组件切换 dense 视觉（压缩陪伴文案与辅助字）。 */
export function isDenseCompact(layout: Pick<GameLayout, 'compactLevel'>): boolean {
  return layout.compactLevel === 2;
}

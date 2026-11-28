// 移动端单屏与弹层纯布局计算（无 wx / DOM 副作用）。
//
// 目标：主游戏页与弹层在目标移动视口（320×568 ~ 430×932）内完整可用，
// 不靠页面级滚动，也不用 overflow 裁切伪装适配。输入视口/安全区/行列与场景，
// 输出全部 px 数值；空间不足时先压缩次要区域（HUD/横幅/间距），卡片与按钮
// 永远不小于最小可点区域。空间真的不够时如实报告 overflow，绝不把卡高缩到
// 不可点。本模块只做计算，后续卡片负责把结果接到 Page/WXML。

// ==================== 常量与限制 ====================

/** 布局硬限制（px）。导出供测试与后续集成卡直接引用。 */
export const LAYOUT_LIMITS = {
  /** 最小卡片可点尺寸（宽高下限）。 */
  MIN_CARD_PX: 44,
  /** 最大卡片宽高（大屏不盲目放大）。 */
  MAX_CARD_PX: 132,
  /** 卡片期望高宽比（高 = 宽 × 比例，受可用高度约束）。 */
  CARD_ASPECT: 1.18,
  /** 主内容最大宽度（大屏限制内容宽度）。 */
  MAX_CONTENT_WIDTH_PX: 440,
  /** 最小可点按钮尺寸（主操作、弹层按钮、关卡项）。 */
  MIN_TAPPABLE_PX: 44,
  /** 弹层最大宽度。 */
  OVERLAY_MAX_WIDTH_PX: 360,
  /** 行列合法范围。 */
  MIN_ROWS: 2,
  MAX_ROWS: 6,
  MIN_COLUMNS: 2,
  MAX_COLUMNS: 5,
  /** 单盘最大卡数。 */
  MAX_CARD_COUNT: 30,
  /** 非法视口输入的安全回退（iPhone SE 逻辑分辨率）。 */
  FALLBACK_VIEWPORT_WIDTH_PX: 320,
  FALLBACK_VIEWPORT_HEIGHT_PX: 568,
  /** 安全区占视口比例上限（防异常安全区吃掉整个屏幕）。 */
  MAX_SAFE_AREA_RATIO: 0.25,
  /** 视口合法下限（低于此值仍计算但大概率报 overflow，不抛错）。 */
  MIN_VIEWPORT_WIDTH_PX: 200,
  MIN_VIEWPORT_HEIGHT_PX: 240,
} as const;

/** 主页面场景。 */
export type PageScene =
  | 'preview'
  | 'playing'
  | 'won'
  | 'lost'
  | 'hint'
  | 'mismatch';

const SCENES: readonly PageScene[] = [
  'preview',
  'playing',
  'won',
  'lost',
  'hint',
  'mismatch',
];

/** 判断是否为合法场景值。 */
export function isPageScene(value: unknown): value is PageScene {
  return (
    typeof value === 'string' && (SCENES as readonly string[]).includes(value)
  );
}

// ==================== 输入 / 输出类型 ====================

/** 计算输入；除宽高外全部可选，非法值会被归一化并记入 warnings。 */
export interface GameLayoutInput {
  /** 视口宽（px，逻辑分辨率）。 */
  viewportWidth: number;
  /** 视口高（px，逻辑分辨率）。 */
  viewportHeight: number;
  /** 顶部安全区（px，默认 0）。 */
  safeAreaTop?: number;
  /** 底部安全区（px，默认 0）。 */
  safeAreaBottom?: number;
  /** 盘面行数（2~6，默认 4）。 */
  rows?: number;
  /** 盘面列数（2~5，默认 4）。 */
  columns?: number;
  /** 卡片数（默认 rows × columns，上限 30）。 */
  cardCount?: number;
  /** 场景（默认 playing）。 */
  scene?: PageScene;
  /** 页面集成开启：高屏剩余空间分配给桌框/网格，而非整页外部 translate。 */
  fillAvailableHeight?: boolean;
}

/** 棋盘计算结果（px）。 */
export interface BoardLayout {
  /** 棋盘相对内容区左上角的纵向起点（不含安全区）。 */
  top: number;
  /** 相对视口左边缘的水平起点（内容宽内居中）。 */
  left: number;
  width: number;
  /** 网格容器高度；fillAvailableHeight 时包含 spare，轨道由 align-content:center 居中。 */
  height: number;
  rows: number;
  columns: number;
  cardCount: number;
  cardWidth: number;
  cardHeight: number;
  /** 卡片水平/垂直间距。 */
  gapX: number;
  gapY: number;
  /** 卡片图案字号。 */
  cardFontSize: number;
  cardBorderRadius: number;
}

/** 顶部 HUD（次要区域，空间不足先被压缩）。 */
export interface HudLayout {
  height: number;
  primaryFontSize: number;
  secondaryFontSize: number;
  gapX: number;
}

/** 场景横幅（预览倒计时 / 提示 / 失配提示）。 */
export interface StatusBarLayout {
  height: number;
  fontSize: number;
}

/** 主操作区（提示/重试/下一关等主按钮所在行）。 */
export interface PrimaryActionLayout {
  top: number;
  left: number;
  width: number;
  height: number;
  fontSize: number;
}

/** 蒲瞳陪伴区（形象 + 一句状态气泡），几何由主入口统一分配。 */
export interface CompanionRegionLayout {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** 桌框整体区域；board 仅描述网格，table 额外计入真实垂直 chrome。 */
export interface TableFrameLayout {
  top: number;
  left: number;
  width: number;
  height: number;
  /** 桌题、内衬上边距与安全区上 padding；网格 top = table.top + paddingTop。 */
  paddingTop: number;
  /** 安全区下 padding + 独立配对进度区（上间距 + 高度 + 桌框下沿间距）。 */
  paddingBottom: number;
}

/** 弹层关卡网格（选关弹层内的 10 个关卡项）。 */
export interface LevelGridLayout {
  rows: number;
  columns: number;
  itemWidth: number;
  itemHeight: number;
  gapX: number;
  gapY: number;
  itemFontSize: number;
}

/** 弹层通用几何（px，相对视口）。 */
export interface OverlayLayout {
  left: number;
  top: number;
  width: number;
  height: number;
  /** 弹层距视口边缘的最小保留边距。 */
  marginX: number;
  marginY: number;
  padding: number;
  /** 弹层是否完整放进可用高度（不含滚动）。 */
  fits: boolean;
}

/** 选关弹层（10 关网格 + 次要页脚，页脚在 dense 档被压缩掉）。 */
export interface LevelSelectOverlayLayout extends OverlayLayout {
  headerHeight: number;
  headerFontSize: number;
  closeTargetPx: number;
  grid: LevelGridLayout;
  /** 次要页脚高度（dense 档为 0 表示隐藏）。 */
  footerHeight: number;
  footerFontSize: number;
  compactLevel: CompactLevel;
}

/** 宠物图鉴网格（图鉴弹层内的宠物行：单列三行，行内含形象/文案/操作）。 */
export interface PetCollectionGridLayout {
  rows: number;
  columns: number;
  itemWidth: number;
  itemHeight: number;
  gapX: number;
  gapY: number;
  /** 宠物名字号。 */
  itemFontSize: number;
  /** 状态/价格次级文案字号。 */
  statusFontSize: number;
  /** 宠物形象边长。 */
  imageSize: number;
  /** 兑换/携带按钮宽（操作热区之一，≥44px）。 */
  actionWidth: number;
  /** 兑换/携带按钮高（键名与 result 面层 buttonHeight 同名，共享 rpx 白名单）。 */
  buttonHeight: number;
  /** 兑换/携带按钮字号（同上共享白名单）。 */
  buttonFontSize: number;
}

/** 宠物图鉴弹层（碎片余额行 + 宠物行网格 + 次要页脚）。 */
export interface PetCollectionOverlayLayout extends OverlayLayout {
  headerHeight: number;
  headerFontSize: number;
  closeTargetPx: number;
  /** 碎片余额行高度（键名进 layout-rpx 尺寸白名单）。 */
  balanceHeight: number;
  balanceFontSize: number;
  grid: PetCollectionGridLayout;
  /** 次要页脚高度（dense 档为 0 表示隐藏）。 */
  footerHeight: number;
  footerFontSize: number;
  compactLevel: CompactLevel;
}

/** 胜负面层（标题 + 战绩行 + 双按钮）。 */
export interface ResultOverlayLayout extends OverlayLayout {
  titleHeight: number;
  titleFontSize: number;
  statRowHeight: number;
  statRowFontSize: number;
  statGapY: number;
  buttonHeight: number;
  buttonFontSize: number;
  buttonGapX: number;
  compactLevel: CompactLevel;
}

/** 紧凑级别：0 舒适 / 1 紧凑 / 2 密集。 */
export type CompactLevel = 0 | 1 | 2;

/** 单屏主页面完整布局（px）。 */
export interface GameLayout {
  /** 实际采用的视口（非法输入回退到 320×568）。 */
  viewportWidth: number;
  viewportHeight: number;
  safeAreaTop: number;
  safeAreaBottom: number;
  /** 安全区扣除后的可用高度。 */
  availableHeight: number;
  /** 扣除水平内边距后的内容宽度（受大屏上限约束）。 */
  contentWidth: number;
  contentLeft: number;
  scene: PageScene;
  rows: number;
  columns: number;
  cardCount: number;
  compactLevel: CompactLevel;
  /** 页面垂直内边距（上/下）。 */
  paddingTop: number;
  paddingBottom: number;
  hud: HudLayout;
  statusBar: StatusBarLayout;
  companion: CompanionRegionLayout;
  /** 桌框整体（含网格外的垂直装饰与进度区域）。 */
  table: TableFrameLayout;
  board: BoardLayout;
  primaryAction: PrimaryActionLayout;
  /** 所有区块总占用高度（含上下内边距，不含安全区）。 */
  totalUsedHeight: number;
  /** 是否完整放进可用高度（无纵向滚动）。 */
  fits: boolean;
  /** 纵向溢出量（px，≥0；fits 为 true 时为 0）。 */
  overflowY: number;
  /** 输入被归一化/回退时非空的警告清单。 */
  warnings: string[];
  overlays: {
    levelSelect: LevelSelectOverlayLayout;
    result: ResultOverlayLayout;
    petCollection: PetCollectionOverlayLayout;
  };
}

// ==================== 紧凑档位预设 ====================
// 三档预设按「舒适 → 紧凑 → 密集」逐级压缩次要区域：HUD、横幅、内边距、
// 间距与弹层页脚先缩，卡片与按钮只在最后才逼近最小可点尺寸。

interface MainPreset {
  paddingX: number;
  paddingTop: number;
  paddingBottom: number;
  hudHeight: number;
  hudFontPrimary: number;
  hudFontSecondary: number;
  hudGapX: number;
  gapHudCompanion: number;
  gapCompanionBoard: number;
  gapBoardAction: number;
  bannerHeight: number;
  bannerFont: number;
  actionHeight: number;
  actionFont: number;
  cardGapX: number;
  cardGapY: number;
}

const MAIN_PRESETS: readonly MainPreset[] = [
  {
    paddingX: 16,
    paddingTop: 12,
    paddingBottom: 16,
    // HUD 实际为 44px 关卡行 + gap + 44px 时间行，不再沿用旧单行 48px。
    hudHeight: 100,
    hudFontPrimary: 17,
    hudFontSecondary: 13,
    hudGapX: 12,
    gapHudCompanion: 10,
    gapCompanionBoard: 12,
    gapBoardAction: 14,
    bannerHeight: 32,
    bannerFont: 15,
    actionHeight: 52,
    actionFont: 17,
    cardGapX: 12,
    cardGapY: 12,
  },
  {
    paddingX: 12,
    paddingTop: 8,
    paddingBottom: 12,
    hudHeight: 98,
    hudFontPrimary: 15,
    hudFontSecondary: 12,
    hudGapX: 10,
    gapHudCompanion: 8,
    gapCompanionBoard: 8,
    gapBoardAction: 10,
    bannerHeight: 26,
    bannerFont: 13,
    actionHeight: 48,
    actionFont: 16,
    cardGapX: 8,
    cardGapY: 8,
  },
  {
    paddingX: 10,
    paddingTop: 4,
    paddingBottom: 4,
    hudHeight: 96,
    hudFontPrimary: 14,
    hudFontSecondary: 11,
    hudGapX: 8,
    gapHudCompanion: 4,
    gapCompanionBoard: 4,
    // 密集档桌框下移出独立进度区（+3.6px chrome）后收紧 1px 操作间距，
    // 320×568 三十卡仍单屏放下且无可见 spare。
    gapBoardAction: 5,
    bannerHeight: 22,
    bannerFont: 12,
    actionHeight: 44,
    actionFont: 15,
    cardGapX: 6,
    cardGapY: 4,
  },
];

/** memory-board/index.wxss 的真实垂直 chrome（rpx 口径）；统一在这里换算，
 * 页面不复制公式。组件 WXSS 以相同数值静态实现，测试据此做数值闭环。
 * 2026-11 遮挡修复：配对进度区移出浅绿 felt，成为桌框深绿底上的独立区域
 * （felt margin-bottom 归零，进度区自带明确高度与上下分离间距）。 */
export const TABLE_FRAME_CHROME_RPX = {
  /** 桌题带（felt margin-top，桌题眉题不压内衬）。 */
  captionBand: 30,
  /** 安全区上 padding（网格与 felt 上沿间距）。 */
  safePaddingTop: 28,
  /** 安全区下 padding（网格与 felt 下沿间距）。 */
  safePaddingBottom: 30,
  /** 进度区与 felt 下沿的分离间距（进度区在 felt 之外）。 */
  progressGapTop: 12,
  /** 进度区明确高度（暖白文本行在深绿底上垂直居中，不再贴 felt 下沿）。 */
  progressHeight: 44,
  /** 进度区与桌框下沿的分离间距。 */
  progressGapBottom: 10,
} as const;

const TABLE_CHROME_TOP_RPX =
  TABLE_FRAME_CHROME_RPX.captionBand + TABLE_FRAME_CHROME_RPX.safePaddingTop;
const TABLE_CHROME_BOTTOM_RPX =
  TABLE_FRAME_CHROME_RPX.safePaddingBottom +
  TABLE_FRAME_CHROME_RPX.progressGapTop +
  TABLE_FRAME_CHROME_RPX.progressHeight +
  TABLE_FRAME_CHROME_RPX.progressGapBottom;
const COMPANION_REGULAR_PX = 64;
const COMPANION_DENSE_PX = 52;
/** 竖屏密集档仍保留可辨的舞台主角；只为真正极矮的视口才隐藏陪伴区。 */
const COMPANION_PORTRAIT_PX = 44;
const PORTRAIT_HUD_PX = 88;
const PORTRAIT_TABLE_CHROME_SCALE = 0.68;
/** 6×5 全部卡片 ≥44px 时，紧凑舞台档可闭合的最小可用高度。 */
const PORTRAIT_STAGE_MIN_AVAILABLE_PX = 486;

/** 选关网格亚像素余量（px）：逐项预留，吸收 px→rpx→px 往返与渲染端舍入，
 *  防止两列轨道 + 间距 + 双侧 padding + 4px 面板描边恰好压线时第二列回卷单列
 *  （440×823 实机回归：10 关退单列且 L10 贴底）。 */
const LEVEL_GRID_SUBPIXEL_EPS_PX = 0.25;

/** 宠物图鉴行数：与 utils/pets PET_CATALOG 三只目录同源（纯计算不 import 目录）。 */
const PET_COLLECTION_GRID_ROWS = 3;

interface OverlayPreset {
  marginX: number;
  marginY: number;
  padding: number;
  headerHeight: number;
  headerFontSize: number;
  itemHeight: number;
  itemGapX: number;
  itemGapY: number;
  itemFontSize: number;
  footerHeight: number;
  footerFontSize: number;
  titleHeight: number;
  titleFontSize: number;
  statRowHeight: number;
  statRowFontSize: number;
  statGapY: number;
  buttonHeight: number;
  buttonFontSize: number;
  buttonGapX: number;
  /** 宠物图鉴行高（含形象/双行文案/右侧操作，不小于按钮高）。 */
  petRowHeight: number;
  /** 宠物图鉴形象边长。 */
  petImageSize: number;
  /** 宠物图鉴兑换/携带按钮宽（操作热区之一，≥44px）。 */
  petActionWidth: number;
  /** 宠物图鉴状态/价格次级文案字号。 */
  petStatusFontSize: number;
}

const OVERLAY_PRESETS: readonly OverlayPreset[] = [
  {
    marginX: 8,
    marginY: 24,
    padding: 12,
    headerHeight: 52,
    headerFontSize: 18,
    itemHeight: 52,
    itemGapX: 12,
    itemGapY: 12,
    itemFontSize: 16,
    footerHeight: 22,
    footerFontSize: 13,
    titleHeight: 40,
    titleFontSize: 20,
    statRowHeight: 26,
    statRowFontSize: 14,
    statGapY: 6,
    buttonHeight: 50,
    buttonFontSize: 16,
    buttonGapX: 12,
    petRowHeight: 84,
    petImageSize: 56,
    petActionWidth: 96,
    petStatusFontSize: 14,
  },
  {
    marginX: 20,
    marginY: 16,
    padding: 16,
    headerHeight: 48,
    headerFontSize: 16,
    itemHeight: 48,
    itemGapX: 10,
    itemGapY: 10,
    itemFontSize: 15,
    footerHeight: 18,
    footerFontSize: 12,
    titleHeight: 34,
    titleFontSize: 18,
    statRowHeight: 22,
    statRowFontSize: 13,
    statGapY: 4,
    buttonHeight: 46,
    buttonFontSize: 15,
    buttonGapX: 10,
    petRowHeight: 76,
    petImageSize: 52,
    petActionWidth: 88,
    petStatusFontSize: 13,
  },
  {
    marginX: 16,
    marginY: 12,
    padding: 12,
    headerHeight: 44,
    headerFontSize: 15,
    itemHeight: 44,
    itemGapX: 8,
    itemGapY: 8,
    itemFontSize: 14,
    footerHeight: 0,
    footerFontSize: 12,
    titleHeight: 30,
    titleFontSize: 16,
    statRowHeight: 20,
    statRowFontSize: 12,
    statGapY: 4,
    buttonHeight: 44,
    buttonFontSize: 14,
    buttonGapX: 8,
    petRowHeight: 64,
    petImageSize: 44,
    petActionWidth: 76,
    petStatusFontSize: 12,
  },
];

// ==================== 工具函数 ====================

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** px → rpx（750rpx = 视口宽）。供后续集成卡把 px 结果写成 rpx 内联样式。 */
export function pxToRpx(px: number, viewportWidth: number): number {
  if (!isFiniteNumber(px) || !isFiniteNumber(viewportWidth) || viewportWidth <= 0) {
    return 0;
  }
  return round2((px * 750) / viewportWidth);
}

/** 归一化后的输入。 */
interface NormalizedInput {
  viewportWidth: number;
  viewportHeight: number;
  safeAreaTop: number;
  safeAreaBottom: number;
  rows: number;
  columns: number;
  cardCount: number;
  scene: PageScene;
  fillAvailableHeight: boolean;
  warnings: string[];
  /** 视口非法并回退到默认值。 */
  viewportFellBack: boolean;
}

function clampInt(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
  label: string,
  warnings: string[],
): number {
  if (!isFiniteNumber(value) || !Number.isInteger(value)) {
    warnings.push(`${label} 非法（${String(value)}），回退 ${fallback}`);
    return fallback;
  }
  const clamped = clamp(Math.trunc(value), min, max);
  if (clamped !== value) {
    warnings.push(`${label}=${String(value)} 超出 [${min},${max}]，收敛为 ${clamped}`);
  }
  return clamped;
}

function normalizeSafeArea(
  value: unknown,
  viewportSpan: number,
  label: string,
  warnings: string[],
): number {
  if (!isFiniteNumber(value) || value < 0) {
    warnings.push(`${label} 非法（${String(value)}），按 0 处理`);
    return 0;
  }
  const cap = viewportSpan * LAYOUT_LIMITS.MAX_SAFE_AREA_RATIO;
  const clamped = Math.min(value, cap);
  if (clamped !== value) {
    warnings.push(`${label}=${String(value)} 超过视口 25%，收敛为 ${round2(clamped)}`);
  }
  return round2(clamped);
}

/** 归一化全部输入：视口/安全区/行列/场景，非法值安全降级并记录 warnings。 */
function normalizeInput(input: GameLayoutInput): NormalizedInput {
  const warnings: string[] = [];
  let viewportWidth = input.viewportWidth;
  let viewportHeight = input.viewportHeight;
  let viewportFellBack = false;
  if (
    !isFiniteNumber(viewportWidth) ||
    !isFiniteNumber(viewportHeight) ||
    viewportWidth <= 0 ||
    viewportHeight <= 0
  ) {
    warnings.push(
      `视口 ${viewportWidth}×${viewportHeight} 非法，回退 ${LAYOUT_LIMITS.FALLBACK_VIEWPORT_WIDTH_PX}×${LAYOUT_LIMITS.FALLBACK_VIEWPORT_HEIGHT_PX}`,
    );
    viewportWidth = LAYOUT_LIMITS.FALLBACK_VIEWPORT_WIDTH_PX;
    viewportHeight = LAYOUT_LIMITS.FALLBACK_VIEWPORT_HEIGHT_PX;
    viewportFellBack = true;
  }

  const rows =
    input.rows === undefined
      ? 4
      : clampInt(input.rows, LAYOUT_LIMITS.MIN_ROWS, LAYOUT_LIMITS.MAX_ROWS, 4, 'rows', warnings);
  const columns =
    input.columns === undefined
      ? 4
      : clampInt(
          input.columns,
          LAYOUT_LIMITS.MIN_COLUMNS,
          LAYOUT_LIMITS.MAX_COLUMNS,
          4,
          'columns',
          warnings,
        );
  const naturalCount = rows * columns;
  let cardCount = naturalCount;
  if (input.cardCount !== undefined) {
    if (!isFiniteNumber(input.cardCount) || input.cardCount <= 0) {
      warnings.push(`cardCount 非法（${String(input.cardCount)}），按 rows×columns 处理`);
      cardCount = naturalCount;
    } else {
      cardCount = Math.min(Math.trunc(input.cardCount), LAYOUT_LIMITS.MAX_CARD_COUNT);
      if (cardCount !== input.cardCount) {
        warnings.push(
          `cardCount=${String(input.cardCount)} 收敛为 ${cardCount}（上限 ${LAYOUT_LIMITS.MAX_CARD_COUNT}）`,
        );
      }
    }
  }

  const scene = isPageScene(input.scene) ? input.scene : 'playing';
  if (input.scene !== undefined && !isPageScene(input.scene)) {
    warnings.push(`scene=${String(input.scene)} 非法，按 playing 处理`);
  }

  const safeAreaTop = normalizeSafeArea(
    input.safeAreaTop ?? 0,
    viewportHeight,
    'safeAreaTop',
    warnings,
  );
  const safeAreaBottom = normalizeSafeArea(
    input.safeAreaBottom ?? 0,
    viewportHeight,
    'safeAreaBottom',
    warnings,
  );

  return {
    viewportWidth: round2(viewportWidth),
    viewportHeight: round2(viewportHeight),
    safeAreaTop,
    safeAreaBottom,
    rows,
    columns,
    cardCount,
    scene,
    fillAvailableHeight: input.fillAvailableHeight === true,
    warnings,
    viewportFellBack,
  };
}

/** 棋盘是否需要场景横幅（预览/提示/失配）。 */
function sceneBannerHeight(preset: MainPreset, scene: PageScene): number {
  return scene === 'preview' || scene === 'hint' || scene === 'mismatch'
    ? preset.bannerHeight
    : 0;
}

/** 用单档预设构建主页面布局（不做档位选择，只算这一档的结果）。 */
function buildMainLayout(
  preset: MainPreset,
  compactLevel: CompactLevel,
  input: NormalizedInput,
): Omit<GameLayout, 'overlays'> {
  const availableHeight = round2(
    input.viewportHeight - input.safeAreaTop - input.safeAreaBottom,
  );
  const rawContentWidth = Math.min(
    input.viewportWidth - preset.paddingX * 2,
    LAYOUT_LIMITS.MAX_CONTENT_WIDTH_PX,
  );
  const contentWidth = round2(Math.max(rawContentWidth, 0));
  const contentLeft = round2((input.viewportWidth - contentWidth) / 2);

  const banner = sceneBannerHeight(preset, input.scene);
  // 密集竖屏不照搬桌面三栏，也不直接删掉宠物：486~559px 可用高度采用
  // 「紧凑 HUD + 44px 纵向舞台 + 精简桌框 chrome」，卡片/按钮仍不小于 44px。
  // 只有更矮且确实无法闭合 6×5 最小卡高的视口才隐藏次要陪伴区。
  const compactPortrait = compactLevel === 2 && availableHeight < 560;
  const portraitStage = compactPortrait && availableHeight >= PORTRAIT_STAGE_MIN_AVAILABLE_PX;
  const ultraDense = compactPortrait && !portraitStage;
  const paddingTop = compactPortrait ? 0 : preset.paddingTop;
  const paddingBottom = compactPortrait ? 0 : preset.paddingBottom;
  const gapHudCompanion = compactPortrait ? 0 : preset.gapHudCompanion;
  const gapCompanionBoard = compactPortrait ? 0 : preset.gapCompanionBoard;
  const gapBoardAction = compactPortrait ? 0 : preset.gapBoardAction;
  const cardGapY = compactPortrait ? 0 : preset.cardGapY;
  const hudHeight = portraitStage ? PORTRAIT_HUD_PX : preset.hudHeight;
  const hud: HudLayout = {
    height: hudHeight,
    primaryFontSize: preset.hudFontPrimary,
    secondaryFontSize: preset.hudFontSecondary,
    gapX: preset.hudGapX,
  };
  const statusBar: StatusBarLayout = {
    height: banner,
    fontSize: banner > 0 ? preset.bannerFont : 0,
  };

  const companionHeight = ultraDense
    ? 0
    : portraitStage
      ? COMPANION_PORTRAIT_PX
      : compactLevel === 2
        ? COMPANION_DENSE_PX
        : COMPANION_REGULAR_PX;
  const companion: CompanionRegionLayout = {
    top: round2(paddingTop + hudHeight + gapHudCompanion),
    left: contentLeft,
    width: contentWidth,
    height: companionHeight,
  };
  // rpx 装饰随视口缩放；网格预算必须扣除桌框 chrome，不能把桌框实际高度藏在页面里。
  // 底部 chrome = 安全区下 padding + 独立进度区（上间距 + 明确高度 + 下沿间距），
  // 进度文本行已包含在 progressHeight 内，不再叠加不随视口缩放的固定行高。
  const chromeScale = portraitStage ? PORTRAIT_TABLE_CHROME_SCALE : 1;
  const chromeTop = round2((TABLE_CHROME_TOP_RPX * input.viewportWidth * chromeScale) / 750);
  const chromeBottom = round2(
    (TABLE_CHROME_BOTTOM_RPX * input.viewportWidth * chromeScale) / 750,
  );

  // 状态文案并入陪伴气泡，不再另占一排；statusBar 仅保留排版指标，避免推挤棋盘。
  const fixedAboveTable =
    paddingTop + hudHeight + gapHudCompanion + companionHeight + gapCompanionBoard;
  const fixedBelowTable = gapBoardAction + preset.actionHeight + paddingBottom;
  // 留 0.02px 舍入余量，fits/overflowY 与 totalUsedHeight 不在边界互相矛盾。
  const boardBudget =
    availableHeight - fixedAboveTable - chromeTop - chromeBottom - fixedBelowTable - 0.02;

  // 卡宽：由内容宽度推出，永远先满足「不横向溢出 + ≥ 最小可点」。
  const cardColumns = Math.max(input.columns, 1);
  const cardRows = Math.max(input.rows, 1);
  const rawCardWidth =
    (contentWidth - preset.cardGapX * (cardColumns - 1)) / cardColumns;
  // 上限防大屏失控，下限保最小可点（极窄视口宁可横向溢出也不做不可点卡片）。
  const finalCardWidth = round2(
    clamp(rawCardWidth, LAYOUT_LIMITS.MIN_CARD_PX, LAYOUT_LIMITS.MAX_CARD_PX),
  );

  // 卡高：期望 = 宽 × 比例；上限 = 高度预算均分；下限 = 最小可点。
  const desiredHeight = finalCardWidth * LAYOUT_LIMITS.CARD_ASPECT;
  const maxCardHeight =
    (boardBudget - cardGapY * (cardRows - 1)) / cardRows;
  const cardHeight = round2(
    Math.max(
      Math.min(desiredHeight, Math.max(maxCardHeight, 0)),
      LAYOUT_LIMITS.MIN_CARD_PX,
    ),
  );

  const boardWidth = round2(
    cardColumns * finalCardWidth + preset.cardGapX * (cardColumns - 1),
  );
  const tileHeight = round2(
    cardRows * cardHeight + cardGapY * (cardRows - 1),
  );
  const boardLeft = round2(
    contentLeft + Math.max((contentWidth - boardWidth) / 2, 0),
  );
  const baseTableHeight = round2(chromeTop + tileHeight + chromeBottom);
  const baseTotalUsedHeight = round2(fixedAboveTable + baseTableHeight + fixedBelowTable);
  const fits = baseTotalUsedHeight <= availableHeight + 0.01;
  // 高屏 spare 进入网格容器与桌框，CSS Grid align-content:center 只移动轨道、不拉卡片。
  const spare = input.fillAvailableHeight && fits
    ? round2(Math.max(availableHeight - baseTotalUsedHeight, 0))
    : 0;
  const boardHeight = round2(tileHeight + spare);

  const board: BoardLayout = {
    top: round2(fixedAboveTable + chromeTop + spare / 2),
    left: boardLeft,
    width: boardWidth,
    height: boardHeight,
    rows: input.rows,
    columns: input.columns,
    cardCount: input.cardCount,
    cardWidth: finalCardWidth,
    cardHeight,
    gapX: preset.cardGapX,
    gapY: cardGapY,
    cardFontSize: round2(
      clamp(finalCardWidth * 0.4, 14, 30),
    ),
    cardBorderRadius: round2(clamp(finalCardWidth * 0.16, 6, 18)),
  };

  const table: TableFrameLayout = {
    top: round2(fixedAboveTable),
    left: contentLeft,
    width: contentWidth,
    height: round2(chromeTop + boardHeight + chromeBottom),
    paddingTop: chromeTop,
    paddingBottom: chromeBottom,
  };
  const primaryAction: PrimaryActionLayout = {
    top: round2(fixedAboveTable + table.height + gapBoardAction),
    left: contentLeft,
    width: contentWidth,
    height: preset.actionHeight,
    fontSize: preset.actionFont,
  };

  const totalUsedHeight = round2(baseTotalUsedHeight + spare);
  const overflowY = round2(
    Math.max(baseTotalUsedHeight - availableHeight, 0),
  );

  return {
    viewportWidth: input.viewportWidth,
    viewportHeight: input.viewportHeight,
    safeAreaTop: input.safeAreaTop,
    safeAreaBottom: input.safeAreaBottom,
    availableHeight,
    contentWidth,
    contentLeft,
    scene: input.scene,
    rows: input.rows,
    columns: input.columns,
    cardCount: input.cardCount,
    compactLevel,
    paddingTop,
    paddingBottom,
    hud,
    statusBar,
    companion,
    table,
    board,
    primaryAction,
    totalUsedHeight,
    fits,
    overflowY,
    warnings: input.warnings,
  };
}

// ==================== 弹层计算 ====================

/** 弹层计算输入：只需视口与安全区。 */
export interface ViewportGeometry {
  viewportWidth: number;
  viewportHeight: number;
  safeAreaTop?: number;
  safeAreaBottom?: number;
}

function overlayGeometry(
  preset: OverlayPreset,
  viewport: NormalizedInput,
): { left: number; top: number; width: number; maxHeight: number; availableHeight: number } {
  const availableHeight = round2(
    viewport.viewportHeight - viewport.safeAreaTop - viewport.safeAreaBottom,
  );
  const width = round2(
    Math.min(
      viewport.viewportWidth - preset.marginX * 2,
      LAYOUT_LIMITS.OVERLAY_MAX_WIDTH_PX,
    ),
  );
  const safeWidth = round2(Math.max(width, LAYOUT_LIMITS.MIN_TAPPABLE_PX * 2 + preset.buttonGapX));
  const left = round2(Math.max((viewport.viewportWidth - safeWidth) / 2, 0));
  const maxHeight = round2(
    Math.max(availableHeight - preset.marginY * 2, 0),
  );
  return { left, top: 0, width: safeWidth, maxHeight, availableHeight };
}

/** 选关弹层：10 关 2×5 网格；高度不够时逐档压缩次要区域直至 dense。 */
export function computeLevelSelectOverlay(
  viewport: ViewportGeometry,
): LevelSelectOverlayLayout {
  const normalized = normalizeInput({
    viewportWidth: viewport.viewportWidth,
    viewportHeight: viewport.viewportHeight,
    safeAreaTop: viewport.safeAreaTop,
    safeAreaBottom: viewport.safeAreaBottom,
  });
  for (let level = 0; level < OVERLAY_PRESETS.length; level += 1) {
    const preset = OVERLAY_PRESETS[level];
    const compactLevel = level as CompactLevel;
    const geo = overlayGeometry(preset, normalized);
    const gridColumns = 2;
    const gridRows = 5;
    const itemWidth = round2(
      Math.max(
        // level-panel 的 2px 双侧 border 也占内容宽；扣除后才能稳定两项一行。
        // 再逐项扣亚像素 ε：rpx 往返舍入下轨道合计恰压线时，第二列会被
        // 挤回单列（440×823 实机回归），ε 保证轨道合计严格小于内容宽。
        (geo.width - preset.padding * 2 - 4 - preset.itemGapX * (gridColumns - 1)) /
          gridColumns -
          LEVEL_GRID_SUBPIXEL_EPS_PX,
        LAYOUT_LIMITS.MIN_TAPPABLE_PX,
      ),
    );
    const footerGap = preset.footerHeight > 0 ? preset.padding : 0;
    const height = round2(
      preset.padding * 2 +
        preset.headerHeight +
        preset.itemGapY +
        gridRows * preset.itemHeight +
        (gridRows - 1) * preset.itemGapY +
        footerGap +
        preset.footerHeight,
    );
    const fits = height <= geo.maxHeight + 0.01;
    const finalHeight = fits ? height : round2(Math.min(height, geo.maxHeight));
    const layout: LevelSelectOverlayLayout = {
      left: geo.left,
      top: round2(
        normalized.safeAreaTop +
          Math.max((geo.availableHeight - finalHeight) / 2, preset.marginY),
      ),
      width: geo.width,
      height: finalHeight,
      marginX: preset.marginX,
      marginY: preset.marginY,
      padding: preset.padding,
      fits,
      headerHeight: preset.headerHeight,
      headerFontSize: preset.headerFontSize,
      closeTargetPx: Math.max(preset.headerHeight, LAYOUT_LIMITS.MIN_TAPPABLE_PX),
      grid: {
        rows: gridRows,
        columns: gridColumns,
        itemWidth,
        itemHeight: preset.itemHeight,
        gapX: preset.itemGapX,
        gapY: preset.itemGapY,
        itemFontSize: preset.itemFontSize,
      },
      footerHeight: preset.footerHeight,
      footerFontSize: preset.footerFontSize,
      compactLevel,
    };
    if (fits || level === OVERLAY_PRESETS.length - 1) {
      return layout;
    }
  }
  // 循环必有返回；此行仅为类型完备。
  throw new Error('unreachable overlay preset');
}

/** 胜负面层：标题 + 三行战绩 + 双按钮，压缩后仍超出则如实报 fits=false。 */
export function computeResultOverlay(
  viewport: ViewportGeometry,
): ResultOverlayLayout {
  const normalized = normalizeInput({
    viewportWidth: viewport.viewportWidth,
    viewportHeight: viewport.viewportHeight,
    safeAreaTop: viewport.safeAreaTop,
    safeAreaBottom: viewport.safeAreaBottom,
  });
  for (let level = 0; level < OVERLAY_PRESETS.length; level += 1) {
    const preset = OVERLAY_PRESETS[level];
    const compactLevel = level as CompactLevel;
    const geo = overlayGeometry(preset, normalized);
    // result-dialog 真实结构：标题/副标题/三星/总星光/四条战绩/操作。
    // 胜局总星光区域也常驻计入预算，保证同一几何同时覆盖胜负两种分支。
    const subtitleHeight = round2(preset.statRowFontSize * 1.4 + 4);
    const starsHeight = 27 + 8;
    const scoreHeight = preset.statRowHeight + 16 + 8;
    const statBlockHeight =
      4 * preset.statRowHeight + 3 * preset.statGapY + 10;
    const height = round2(
      preset.padding * 2 +
        preset.titleHeight +
        subtitleHeight +
        starsHeight +
        scoreHeight +
        statBlockHeight +
        12 +
        preset.buttonHeight,
    );
    const fits = height <= geo.maxHeight + 0.01;
    const finalHeight = fits ? height : round2(Math.min(height, geo.maxHeight));
    const layout: ResultOverlayLayout = {
      left: geo.left,
      top: round2(
        normalized.safeAreaTop +
          Math.max((geo.availableHeight - finalHeight) / 2, preset.marginY),
      ),
      width: geo.width,
      height: finalHeight,
      marginX: preset.marginX,
      marginY: preset.marginY,
      padding: preset.padding,
      fits,
      titleHeight: preset.titleHeight,
      titleFontSize: preset.titleFontSize,
      statRowHeight: preset.statRowHeight,
      statRowFontSize: preset.statRowFontSize,
      statGapY: preset.statGapY,
      buttonHeight: preset.buttonHeight,
      buttonFontSize: preset.buttonFontSize,
      buttonGapX: preset.buttonGapX,
      compactLevel,
    };
    if (fits || level === OVERLAY_PRESETS.length - 1) {
      return layout;
    }
  }
  throw new Error('unreachable overlay preset');
}

/** 宠物图鉴弹层：碎片余额行 + 三只宠物行（单列 CSS Grid）+ 次要页脚。
 * 宠物行数与 utils/pets PET_CATALOG 的三只目录同源（本模块保持纯计算，
 * 不 import 目录）；高度不够时逐档压缩直至 dense（页脚隐藏），仍放不下
 * 则如实报 fits=false——按钮与行高永远不跌破最小可点区域。
 */
export function computePetCollectionOverlay(
  viewport: ViewportGeometry,
): PetCollectionOverlayLayout {
  const normalized = normalizeInput({
    viewportWidth: viewport.viewportWidth,
    viewportHeight: viewport.viewportHeight,
    safeAreaTop: viewport.safeAreaTop,
    safeAreaBottom: viewport.safeAreaBottom,
  });
  for (let level = 0; level < OVERLAY_PRESETS.length; level += 1) {
    const preset = OVERLAY_PRESETS[level];
    const compactLevel = level as CompactLevel;
    const geo = overlayGeometry(preset, normalized);
    const gridRows = PET_COLLECTION_GRID_ROWS;
    const gridColumns = 1;
    // 面板 2px 双侧 border 也占内容宽（与选关网格同口径），再逐项扣亚像素 ε。
    const itemWidth = round2(
      Math.max(
        (geo.width - preset.padding * 2 - 4 - preset.itemGapX * (gridColumns - 1)) /
          gridColumns -
          LEVEL_GRID_SUBPIXEL_EPS_PX,
        LAYOUT_LIMITS.MIN_TAPPABLE_PX,
      ),
    );
    // 行高不跌破按钮高（按钮在行内垂直居中，热区完整落在行内）。
    const actionHeight = Math.max(preset.buttonHeight, LAYOUT_LIMITS.MIN_TAPPABLE_PX);
    const rowHeight = round2(Math.max(preset.petRowHeight, actionHeight));
    const footerGap = preset.footerHeight > 0 ? preset.padding : 0;
    // 余额行 → 网格的分离间距复用 itemGapY，与选关网格头部口径一致。
    const height = round2(
      preset.padding * 2 +
        preset.headerHeight +
        preset.statRowHeight +
        preset.itemGapY +
        gridRows * rowHeight +
        (gridRows - 1) * preset.itemGapY +
        footerGap +
        preset.footerHeight,
    );
    const fits = height <= geo.maxHeight + 0.01;
    const finalHeight = fits ? height : round2(Math.min(height, geo.maxHeight));
    const layout: PetCollectionOverlayLayout = {
      left: geo.left,
      top: round2(
        normalized.safeAreaTop +
          Math.max((geo.availableHeight - finalHeight) / 2, preset.marginY),
      ),
      width: geo.width,
      height: finalHeight,
      marginX: preset.marginX,
      marginY: preset.marginY,
      padding: preset.padding,
      fits,
      headerHeight: preset.headerHeight,
      headerFontSize: preset.headerFontSize,
      closeTargetPx: Math.max(preset.headerHeight, LAYOUT_LIMITS.MIN_TAPPABLE_PX),
      balanceHeight: preset.statRowHeight,
      balanceFontSize: preset.statRowFontSize,
      grid: {
        rows: gridRows,
        columns: gridColumns,
        itemWidth,
        itemHeight: rowHeight,
        gapX: preset.itemGapX,
        gapY: preset.itemGapY,
        itemFontSize: preset.itemFontSize,
        statusFontSize: preset.petStatusFontSize,
        imageSize: preset.petImageSize,
        actionWidth: preset.petActionWidth,
        buttonHeight: actionHeight,
        buttonFontSize: preset.buttonFontSize,
      },
      footerHeight: preset.footerHeight,
      footerFontSize: preset.footerFontSize,
      compactLevel,
    };
    if (fits || level === OVERLAY_PRESETS.length - 1) {
      return layout;
    }
  }
  throw new Error('unreachable overlay preset');
}

// ==================== 主入口 ====================

/**
 * 单屏主页面布局计算。逐档尝试舒适/紧凑/密集预设，取第一个完整放进
 * 可用高度的档位；三档都放不下时用密集档并如实报告 overflowY——
 * 卡片与按钮尺寸永远不跌破最小可点区域。
 */
export function computeGameLayout(input: GameLayoutInput): GameLayout {
  const normalized = normalizeInput(input);
  let chosen: Omit<GameLayout, 'overlays'> | undefined;
  for (let level = 0; level < MAIN_PRESETS.length; level += 1) {
    const built = buildMainLayout(
      MAIN_PRESETS[level],
      level as CompactLevel,
      normalized,
    );
    if (built.fits) {
      chosen = built;
      break;
    }
    chosen = built;
  }
  const main = chosen as Omit<GameLayout, 'overlays'>;
  return {
    ...main,
    overlays: {
      levelSelect: computeLevelSelectOverlay(normalized),
      result: computeResultOverlay(normalized),
      petCollection: computePetCollectionOverlay(normalized),
    },
  };
}


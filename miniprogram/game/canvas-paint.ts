// 共享 Canvas 材质绘制层：纯数据绘制指令 + 能力探测降级。
// 只声明回放所需的 Canvas 2D 能力形状，不依赖 DOM / wx / design 运行时；
// 宿主上下文缺少富 API（createLinearGradient / roundRect / 路径 / 阴影 /
// drawImage）时自动退回 fillRect / strokeRect / fillText 基础绘制，
// 保证同一份指令在微信 Canvas 2D、测试记录型上下文、任何瘦宿主都可回放。

import type { CanvasRect } from './canvas-input';

export interface CanvasPoint {
  readonly x: number;
  readonly y: number;
}

export interface CanvasGradientStop {
  readonly offset: number;
  readonly color: string;
}

/** 线性渐变描述：纯数据，回放时才向上下文请求 createLinearGradient。 */
export interface CanvasLinearGradient {
  readonly type: 'linear';
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly stops: readonly CanvasGradientStop[];
  /** 宿主缺 createLinearGradient 时的实色回退；缺省取末档 stop 颜色。 */
  readonly fallback?: string;
}

export type CanvasFillSource = string | CanvasLinearGradient;

/** 柔和阴影（作用于 roundRect / path）；宿主缺 shadow 属性时自动忽略。 */
export interface CanvasShadow {
  readonly color: string;
  readonly blur: number;
  readonly offsetX?: number;
  readonly offsetY?: number;
}

export interface CanvasRectOperation {
  readonly kind: 'rect';
  readonly id?: string;
  readonly rect: CanvasRect;
  readonly fill?: string;
  readonly stroke?: string;
  readonly lineWidth?: number;
}

export interface CanvasTextOperation {
  readonly kind: 'text';
  readonly id?: string;
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly font: string;
  readonly fill: string;
  readonly align?: 'left' | 'center' | 'right';
  readonly baseline?: 'top' | 'middle' | 'bottom';
  readonly maxWidth?: number;
}

/** 圆角矩形；radius 被夹到边长一半以内，等于一半时即胶囊形。 */
export interface CanvasRoundRectOperation {
  readonly kind: 'roundRect';
  readonly id?: string;
  readonly rect: CanvasRect;
  readonly radius: number;
  readonly fill?: CanvasFillSource;
  readonly stroke?: string;
  readonly lineWidth?: number;
  readonly shadow?: CanvasShadow;
}

/** 多边形路径（非矩形材质，如徽章底、箭头等）。 */
export interface CanvasPathOperation {
  readonly kind: 'path';
  readonly id?: string;
  readonly points: readonly CanvasPoint[];
  readonly closed?: boolean;
  readonly fill?: CanvasFillSource;
  readonly stroke?: string;
  readonly lineWidth?: number;
  readonly shadow?: CanvasShadow;
}

/** 图片指令：image 为解析键（宠物图直接用 PetAtlasItem.image 路径）。
 * 回放方通过 resolveImage 提供已加载位图；位图缺失或宿主缺 drawImage 时
 * 退回 fallbackFill 圆角占位块，布局不塌、不引入任何 DOM 依赖。 */
export interface CanvasImageOperation {
  readonly kind: 'image';
  readonly id?: string;
  readonly rect: CanvasRect;
  readonly image: string;
  readonly fit?: 'contain' | 'fill';
  readonly radius?: number;
  readonly fallbackFill?: string;
}

export type CanvasPaintOperation =
  | CanvasRectOperation
  | CanvasTextOperation
  | CanvasRoundRectOperation
  | CanvasPathOperation
  | CanvasImageOperation;

export interface CanvasGradientLike {
  addColorStop(offset: number, color: string): void;
}

/** 宿主 measureText 返回形状的最小契约（只消费 width）。 */
export interface CanvasTextMetricsLike {
  readonly width: number;
}

/** 回放端可解析的位图（只需自然宽高用于 contain 适配）。 */
export interface CanvasDrawableImageLike {
  readonly width: number;
  readonly height: number;
}

export interface Canvas2DContextLike {
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  font: string;
  textAlign: unknown;
  textBaseline: unknown;
  shadowColor?: unknown;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  fillRect(x: number, y: number, width: number, height: number): void;
  strokeRect(x: number, y: number, width: number, height: number): void;
  fillText(text: string, x: number, y: number, maxWidth?: number): void;
  beginPath?(): void;
  closePath?(): void;
  moveTo?(x: number, y: number): void;
  lineTo?(x: number, y: number): void;
  arc?(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    counterclockwise?: boolean,
  ): void;
  roundRect?(
    x: number,
    y: number,
    width: number,
    height: number,
    radii?: number | readonly number[],
  ): void;
  fill?(): void;
  stroke?(): void;
  save?(): void;
  restore?(): void;
  createLinearGradient?(x0: number, y0: number, x1: number, y1: number): CanvasGradientLike;
  /** 宿主真实文本测量：存在时文本回放按其截断 maxWidth 超宽文案；
   * 瘦宿主缺省时回退 fillText 自带的 maxWidth 收缩，不额外猜宽。 */
  measureText?(text: string): CanvasTextMetricsLike;
  /** image 形参保持 unknown：方法双变下同时兼容宿主 CanvasImageSource
   * 与测试位图桩，paint 层内部只依赖 resolveImage 给出的宽高。 */
  drawImage?(image: unknown, dx: number, dy: number, dw: number, dh: number): void;
}

export interface CanvasPaintOptions {
  /** 图片指令的位图解析器；未提供时全部图片指令走占位回退。 */
  readonly resolveImage?: (image: string) => CanvasDrawableImageLike | null;
}

/** 便捷构造：沿矩形纵向（上→下）的线性渐变。 */
export function verticalGradient(
  rect: CanvasRect,
  from: string,
  to: string,
  fallback?: string,
): CanvasLinearGradient {
  return {
    type: 'linear',
    x0: rect.x,
    y0: rect.y,
    x1: rect.x,
    y1: rect.y + rect.height,
    stops: [
      { offset: 0, color: from },
      { offset: 1, color: to },
    ],
    fallback,
  };
}

/** 胶囊半径：短边的一半（配合 roundRect 的自动夹取即胶囊形）。 */
export function capsuleRadius(rect: CanvasRect): number {
  return Math.min(rect.width, rect.height) / 2;
}

// ── 字体角色规格（微信可用系统字体栈；不下载、不引入网络字体） ───────

/** 微信 / 测试宿主都能解析的系统字体栈：与组件层 --mm-font-family 同源，
 * 只用随宿主内置的系统字体（PingFang SC / Microsoft YaHei 等），
 * 不下载、不引入任何网络字体，也不出现散落的裸 sans-serif。 */
export const CANVAS_FONT_FAMILY =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif";

export type CanvasFontRole = 'display' | 'title' | 'body' | 'label' | 'numeric' | 'button';

export interface CanvasFontRoleSpec {
  /** 三级字重契约：正文 400 / 标签 600 / 标题与关键数字 700。 */
  readonly weight: 400 | 600 | 700;
  readonly size: number;
}

/** 角色缺省规格：display 700/20、title 700/16、body 400/13、label 600/12、
 * numeric 700/13、button 600/14；字号可按布局覆盖，字重与字体族只由角色决定。 */
export const CANVAS_FONT_ROLES: Readonly<Record<CanvasFontRole, CanvasFontRoleSpec>> = {
  display: { weight: 700, size: 20 },
  title: { weight: 700, size: 16 },
  body: { weight: 400, size: 13 },
  label: { weight: 600, size: 12 },
  numeric: { weight: 700, size: 13 },
  button: { weight: 600, size: 14 },
};

/** 生成角色字体串：`<weight> <size>px <系统字体栈>`。
 * 尺寸可覆盖（跟随布局 token），weight 与 font-family 恒由角色规格决定，
 * canvas-ui / canvas-dialogs 不得再手写裸字体串。 */
export function canvasFont(role: CanvasFontRole, sizeOverride?: number): string {
  const spec = CANVAS_FONT_ROLES[role];
  const size = sizeOverride !== undefined && Number.isFinite(sizeOverride) && sizeOverride > 0
    ? sizeOverride
    : spec.size;
  return `${spec.weight} ${size}px ${CANVAS_FONT_FAMILY}`;
}

// ── 文本测量：宿主真实 measureText + 瘦宿主安全估宽回退 ──────────────

/** 文本宽度测量器：(text, font) => 宽度 px。 */
export type CanvasTextMeasurer = (text: string, font: string) => number;

/** 从角色字体串解析 px 字号；非法字体串回退 body 角色缺省 13。 */
function fontSizeOf(font: string): number {
  const match = /(\d+(?:\.\d+)?)px/.exec(font);
  const size = match === null ? Number.NaN : Number(match[1]);
  return Number.isFinite(size) && size > 0 ? size : CANVAS_FONT_ROLES.body.size;
}

/** 全角/CJK/emoji 记 1em 的字符判定；箭头与杂符号（★♫✦）按全角保守估。 */
function isWideCodePoint(code: number): boolean {
  if (code >= 0x1f300 && code <= 0x1faff) return true; // emoji（🔒 等）
  if (code >= 0x20000 && code <= 0x3fffd) return true; // CJK 扩展区
  if (code >= 0xac00 && code <= 0xd7a3) return true; // 谚文
  if (code >= 0x2e80 && code <= 0xa4cf) return true; // CJK / 全角区
  if (code >= 0xf900 && code <= 0xfaff) return true; // CJK 兼容表意
  if (code >= 0xfe30 && code <= 0xfe6f) return true; // CJK 兼容形式
  if (code >= 0xff00 && code <= 0xff60) return true; // 全角 ASCII
  if (code >= 0xffe0 && code <= 0xffe6) return true; // 全角符号
  if (code >= 0x2000 && code <= 0x206f) return true; // 通用标点（…、— 按全角估）
  if (code >= 0x2190 && code <= 0x2bff) return true; // 箭头 / 杂符号（↻★♫✦）
  return false;
}

/** 瘦宿主安全估宽：全角记 1em、半角记 0.62em，宁可偏宽也不让文本溢出
 * 预留栏；宿主提供真实 measureText 时由 createTextMeasurer 接管。 */
export function estimateTextWidth(text: string, font: string): number {
  const size = fontSizeOf(font);
  let units = 0;
  for (const char of text) {
    units += isWideCodePoint(char.codePointAt(0) ?? 0) ? 1 : 0.62;
  }
  return units * size;
}

/** 从宿主上下文创建测量器：有真实 measureText 就用真实值（字体先写入
 * 上下文再测量），抛错 / 非有限值 / 缺方法时回退安全估宽。 */
export function createTextMeasurer(context?: Canvas2DContextLike): CanvasTextMeasurer {
  if (context === undefined || typeof context.measureText !== 'function') {
    return estimateTextWidth;
  }
  const measureText = context.measureText;
  return (text: string, font: string): number => {
    try {
      context.font = font;
      const width = measureText.call(context, text)?.width;
      if (typeof width === 'number' && Number.isFinite(width) && width >= 0) {
        return width;
      }
    } catch {
      // 宿主 measureText 异常：走安全回退，绝不中断绘制。
    }
    return estimateTextWidth(text, font);
  };
}

const TEXT_ELLIPSIS = '…';

/** 按可用宽度截断：超宽时保留最长前缀并补省略号；连省略号都放不下时
 * 返回空串。已满足宽度时原样返回（含空串）。 */
export function truncateTextToWidth(
  text: string,
  font: string,
  maxWidth: number,
  measure: CanvasTextMeasurer = estimateTextWidth,
): string {
  if (text === '') return '';
  if (!Number.isFinite(maxWidth) || maxWidth <= 0) return '';
  if (measure(text, font) <= maxWidth) return text;
  if (measure(TEXT_ELLIPSIS, font) > maxWidth) return '';
  const chars = Array.from(text);
  let best = 0;
  let low = 0;
  let high = chars.length;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (measure(chars.slice(0, mid).join('') + TEXT_ELLIPSIS, font) <= maxWidth) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return chars.slice(0, best).join('') + TEXT_ELLIPSIS;
}

/** 文本分词：全角字符各自成词、半角连续串（含内部标点）成一个词、
 * 空格单独成词；换行保持为独立段落边界。 */
function textTokens(paragraph: string): string[] {
  const tokens: string[] = [];
  let narrow = '';
  for (const char of paragraph) {
    const code = char.codePointAt(0) ?? 0;
    if (isWideCodePoint(code)) {
      if (narrow !== '') { tokens.push(narrow); narrow = ''; }
      tokens.push(char);
    } else if (char === ' ') {
      if (narrow !== '') { tokens.push(narrow); narrow = ''; }
      tokens.push(' ');
    } else {
      narrow += char;
    }
  }
  if (narrow !== '') tokens.push(narrow);
  return tokens;
}

/** 按可用宽度换行：贪心装行，行首空格丢弃，单词自身超宽时截断；
 * 返回行数组（空文本返回空数组）。 */
export function wrapTextToWidth(
  text: string,
  font: string,
  maxWidth: number,
  measure: CanvasTextMeasurer = estimateTextWidth,
): string[] {
  if (text === '' || !Number.isFinite(maxWidth) || maxWidth <= 0) return [];
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (paragraph === '') { lines.push(''); continue; }
    let line = '';
    const pushLine = (): void => {
      lines.push(line.replace(/ +$/u, ''));
      line = '';
    };
    for (const token of textTokens(paragraph)) {
      if (line === '' && token === ' ') continue;
      if (measure(line + token, font) <= maxWidth) {
        line += token;
        continue;
      }
      if (line !== '') pushLine();
      if (token === ' ') continue;
      line = measure(token, font) <= maxWidth
        ? token
        : truncateTextToWidth(token, font, maxWidth, measure);
    }
    pushLine();
  }
  return lines;
}

// ── 能力探测与降级回放 ────────────────────────────────────────────────

function clampRadius(rect: CanvasRect, radius: number): number {
  if (!Number.isFinite(radius) || radius <= 0) return 0;
  const limit = Math.min(rect.width, rect.height) / 2;
  return Math.min(radius, limit);
}

function hasManualArcPath(context: Canvas2DContextLike): boolean {
  return context.beginPath !== undefined && context.moveTo !== undefined
    && context.lineTo !== undefined && context.arc !== undefined
    && context.fill !== undefined;
}

/** 圆角路径能否以路径方式描画（roundRect 原生或 arc 手拼）。 */
function canTraceRoundRect(context: Canvas2DContextLike): boolean {
  if (context.roundRect !== undefined && context.beginPath !== undefined
    && context.fill !== undefined) return true;
  return hasManualArcPath(context);
}

function traceRoundRect(context: Canvas2DContextLike, rect: CanvasRect, radius: number): boolean {
  if (!canTraceRoundRect(context)) return false;
  const r = clampRadius(rect, radius);
  context.beginPath?.();
  if (context.roundRect !== undefined) {
    context.roundRect(rect.x, rect.y, rect.width, rect.height, r);
  } else {
    const { x, y } = rect;
    const w = rect.width;
    const h = rect.height;
    context.moveTo?.(x + r, y);
    context.lineTo?.(x + w - r, y);
    context.arc?.(x + w - r, y + r, r, -Math.PI / 2, 0);
    context.lineTo?.(x + w, y + h - r);
    context.arc?.(x + w - r, y + h - r, r, 0, Math.PI / 2);
    context.lineTo?.(x + r, y + h);
    context.arc?.(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    context.lineTo?.(x, y + r);
    context.arc?.(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    context.closePath?.();
  }
  return true;
}

function canTracePolygon(context: Canvas2DContextLike): boolean {
  return context.beginPath !== undefined && context.moveTo !== undefined
    && context.lineTo !== undefined && context.fill !== undefined;
}

function tracePolygon(
  context: Canvas2DContextLike,
  points: readonly CanvasPoint[],
  closed: boolean,
): boolean {
  if (!canTracePolygon(context) || points.length < 2) return false;
  context.beginPath?.();
  context.moveTo?.(points[0]!.x, points[0]!.y);
  for (let index = 1; index < points.length; index += 1) {
    context.lineTo?.(points[index]!.x, points[index]!.y);
  }
  if (closed) context.closePath?.();
  return true;
}

function resolveFillSource(context: Canvas2DContextLike, fill: CanvasFillSource): unknown {
  if (typeof fill === 'string') return fill;
  const last = fill.stops[fill.stops.length - 1];
  const gradient = context.createLinearGradient;
  if (gradient === undefined) return fill.fallback ?? last?.color ?? '#f0f4ee';
  const canvasGradient = gradient.call(
    context, fill.x0, fill.y0, fill.x1, fill.y1,
  );
  for (const stop of fill.stops) {
    canvasGradient.addColorStop(Math.min(1, Math.max(0, stop.offset)), stop.color);
  }
  return canvasGradient;
}

function applyShadow(context: Canvas2DContextLike, shadow: CanvasShadow | undefined): void {
  if (shadow === undefined) return;
  context.shadowColor = shadow.color;
  context.shadowBlur = shadow.blur;
  context.shadowOffsetX = shadow.offsetX ?? 0;
  context.shadowOffsetY = shadow.offsetY ?? 0;
}

function clearShadow(context: Canvas2DContextLike): void {
  context.shadowColor = 'rgba(0,0,0,0)';
  context.shadowBlur = 0;
  context.shadowOffsetX = 0;
  context.shadowOffsetY = 0;
}

function finiteRect(rect: CanvasRect): CanvasRect {
  const x = Number.isFinite(rect.x) ? rect.x : 0;
  const y = Number.isFinite(rect.y) ? rect.y : 0;
  const width = Number.isFinite(rect.width) && rect.width > 0 ? rect.width : 0;
  const height = Number.isFinite(rect.height) && rect.height > 0 ? rect.height : 0;
  return { x, y, width, height };
}

function paintRoundRect(
  context: Canvas2DContextLike,
  operation: CanvasRoundRectOperation,
): void {
  const rect = finiteRect(operation.rect);
  const traced = traceRoundRect(context, rect, operation.radius);
  if (operation.fill !== undefined) {
    applyShadow(context, operation.shadow);
    context.fillStyle = resolveFillSource(context, operation.fill);
    if (traced) context.fill?.();
    else context.fillRect(rect.x, rect.y, rect.width, rect.height);
    clearShadow(context);
  }
  if (operation.stroke !== undefined) {
    context.strokeStyle = operation.stroke;
    context.lineWidth = operation.lineWidth ?? 1;
    if (traced) context.stroke?.();
    else context.strokeRect(rect.x, rect.y, rect.width, rect.height);
  }
}

function paintPath(context: Canvas2DContextLike, operation: CanvasPathOperation): void {
  const xs = operation.points.map((point) => (Number.isFinite(point.x) ? point.x : 0));
  const ys = operation.points.map((point) => (Number.isFinite(point.y) ? point.y : 0));
  const box = {
    x: xs.length > 0 ? Math.min(...xs) : 0,
    y: ys.length > 0 ? Math.min(...ys) : 0,
    width: xs.length > 0 ? Math.max(...xs) - Math.min(...xs) : 0,
    height: ys.length > 0 ? Math.max(...ys) - Math.min(...ys) : 0,
  };
  const traced = tracePolygon(context, operation.points, operation.closed ?? true);
  if (operation.fill !== undefined) {
    applyShadow(context, operation.shadow);
    context.fillStyle = resolveFillSource(context, operation.fill);
    if (traced) context.fill?.();
    else context.fillRect(box.x, box.y, box.width, box.height);
    clearShadow(context);
  }
  if (operation.stroke !== undefined) {
    context.strokeStyle = operation.stroke;
    context.lineWidth = operation.lineWidth ?? 1;
    if (traced) context.stroke?.();
    else context.strokeRect(box.x, box.y, box.width, box.height);
  }
}

/** contain 适配：保持位图比例居中放进目标矩形。 */
function containFit(
  rect: CanvasRect,
  image: CanvasDrawableImageLike,
): CanvasRect {
  const scale = Math.min(rect.width / image.width, rect.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return {
    x: rect.x + (rect.width - width) / 2,
    y: rect.y + (rect.height - height) / 2,
    width,
    height,
  };
}

function paintImage(
  context: Canvas2DContextLike,
  operation: CanvasImageOperation,
  options: CanvasPaintOptions | undefined,
): void {
  const rect = finiteRect(operation.rect);
  const image = options?.resolveImage?.(operation.image) ?? null;
  if (image !== null && image.width > 0 && image.height > 0 && context.drawImage !== undefined) {
    const fit = operation.fit === 'fill' ? rect : containFit(rect, image);
    context.drawImage(image, fit.x, fit.y, fit.width, fit.height);
    return;
  }
  // 位图缺失 / 宿主缺 drawImage：圆角占位块兜底，布局不塌。
  paintRoundRect(context, {
    kind: 'roundRect',
    rect,
    radius: operation.radius ?? 8,
    fill: operation.fallbackFill ?? '#f0f4ee',
  });
}

/** maxWidth 兜底截断：宿主有真实 measureText 且实测超宽时截断加省略号；
 * 瘦宿主缺 measureText 时保留 fillText 自带的 maxWidth 收缩回退，不猜宽。 */
function fitTextToMaxWidth(
  context: Canvas2DContextLike,
  operation: CanvasTextOperation,
): string {
  const maxWidth = operation.maxWidth;
  if (maxWidth === undefined || !Number.isFinite(maxWidth) || maxWidth <= 0) {
    return operation.text;
  }
  if (typeof context.measureText !== 'function') return operation.text;
  const measure = createTextMeasurer(context);
  if (measure(operation.text, operation.font) <= maxWidth) return operation.text;
  return truncateTextToWidth(operation.text, operation.font, maxWidth, measure);
}

/**
 * 回放一列绘制指令。rect/text 走基础 API；roundRect/path/image 优先富 API，
 * 缺失时逐条降级到 fillRect / strokeRect，绝不抛错；text 的 maxWidth 超宽
 * 兜底只在宿主提供真实 measureText 时启用（瘦宿主保留收缩回退）。
 */
export function paintCanvasOperations(
  context: Canvas2DContextLike,
  operations: readonly CanvasPaintOperation[],
  options?: CanvasPaintOptions,
): void {
  for (const operation of operations) {
    switch (operation.kind) {
      case 'rect': {
        if (operation.fill !== undefined) {
          context.fillStyle = operation.fill;
          context.fillRect(
            operation.rect.x, operation.rect.y, operation.rect.width, operation.rect.height,
          );
        }
        if (operation.stroke !== undefined) {
          context.strokeStyle = operation.stroke;
          context.lineWidth = operation.lineWidth ?? 1;
          context.strokeRect(
            operation.rect.x, operation.rect.y, operation.rect.width, operation.rect.height,
          );
        }
        break;
      }
      case 'text': {
        context.font = operation.font;
        context.fillStyle = operation.fill;
        context.textAlign = operation.align ?? 'left';
        context.textBaseline = operation.baseline ?? 'middle';
        context.fillText(
          fitTextToMaxWidth(context, operation), operation.x, operation.y, operation.maxWidth,
        );
        break;
      }
      case 'roundRect':
        paintRoundRect(context, operation);
        break;
      case 'path':
        paintPath(context, operation);
        break;
      case 'image':
        paintImage(context, operation, options);
        break;
    }
  }
}

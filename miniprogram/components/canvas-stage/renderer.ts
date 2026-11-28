// 原生 Canvas2D 纯渲染器：只读 SceneFrame、2D context 与预加载图片。
// 不知道 Page/GameState/存档，不创建 Image/RAF，也不解释或结算技能规则。

import { cardRectAt, sceneCardFlipPoseAt, sceneCardMismatchOffset, sceneCardPerformanceAt, scenePetRigDestRect, type SceneFrame, type SceneRect } from './scene-frame';
import { drawPetRig } from './pet-rig-renderer';
import { drawSceneTheme } from './scene-theme';

export type Scene2DContext = WechatMiniprogram.CanvasRenderingContext.CanvasRenderingContext2D;
export type SceneImageCache = ReadonlyMap<string, WechatMiniprogram.Image>;

export interface SceneRenderer {
  render(frame: SceneFrame, context: Scene2DContext, images: SceneImageCache): void;
}

function drawTable(frame: SceneFrame, context: Scene2DContext): void {
  const table = frame.layout.table;
  context.fillStyle = '#355e58';
  context.fillRect(
    table.left,
    frame.layout.safeAreaTop + table.top,
    table.width,
    table.height,
  );
  context.strokeStyle = '#c9b477';
  context.lineWidth = 2;
  context.strokeRect(
    table.left + 1,
    frame.layout.safeAreaTop + table.top + 1,
    Math.max(0, table.width - 2),
    Math.max(0, table.height - 2),
  );
}

function cardFill(frame: SceneFrame, index: number, faceUp: boolean): string {
  const card = frame.board.cards[index];
  if (faceUp) return '#fffaf0';
  if (card?.candidate === true) return '#426f68';
  return '#274f52';
}

function cardStroke(frame: SceneFrame, index: number): string {
  const card = frame.board.cards[index];
  if (card?.mismatch === true) return '#c9836f';
  if (card?.matched === true) return '#9ed7b4';
  if (card?.selected === true || card?.skillAnchor === true) return '#e2bd68';
  if (card?.candidate === true || card?.precise === true || card?.hint === true) {
    return '#b8e2ca';
  }
  return '#73968b';
}

function drawCardImage(
  context: Scene2DContext,
  images: SceneImageCache,
  source: string,
  rect: SceneRect,
): boolean {
  const image = images.get(source);
  if (image === undefined) return false;
  const padding = Math.max(4, Math.min(rect.width, rect.height) * 0.14);
  const side = Math.max(0, Math.min(rect.width, rect.height) - padding * 2);
  context.drawImage(
    image,
    rect.x + (rect.width - side) / 2,
    rect.y + (rect.height - side) / 2,
    side,
    side,
  );
  return true;
}

/** 翻面中的明暗压暗色：以 1-brightness 的透明度叠加在卡面上。 */
const CARD_FLIP_DIM_FILL = '#1d3430';

/**
 * 单卡绘制：faceUp 由调用方决定（翻面中按姿势的中间面传入，否则用 VM faceUp）。
 * rect 为卡面局部绘制矩形；中间帧由调用方先建立卡心变换，再传原尺寸卡心坐标。
 */
function drawCardFace(
  frame: SceneFrame,
  context: Scene2DContext,
  images: SceneImageCache,
  index: number,
  rect: SceneRect,
  faceUp: boolean,
): void {
  const card = frame.board.cards[index];
  if (card === undefined) return;
  context.globalAlpha = 1;
  context.fillStyle = cardFill(frame, index, faceUp);
  context.fillRect(rect.x, rect.y, rect.width, rect.height);
  context.strokeStyle = cardStroke(frame, index);
  context.lineWidth = card.selected || card.skillAnchor ? 3 : 2;
  context.strokeRect(rect.x + 1, rect.y + 1, Math.max(0, rect.width - 2), Math.max(0, rect.height - 2));

  if (faceUp) {
    const drawn = card.image !== '' && drawCardImage(context, images, card.image, rect);
    if (!drawn) {
      context.fillStyle = '#294b48';
      context.font = `${Math.max(16, frame.layout.board.cardFontSize)}px sans-serif`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(card.symbol, rect.x + rect.width / 2, rect.y + rect.height / 2);
    }
  } else {
    context.fillStyle = '#9fc2ae';
    const mark = Math.max(3, Math.min(rect.width, rect.height) * 0.07);
    context.fillRect(rect.x + rect.width / 2 - mark * 2, rect.y + rect.height / 2 - mark / 2, mark, mark);
    context.fillRect(rect.x + rect.width / 2 + mark, rect.y + rect.height / 2 - mark / 2, mark, mark);
  }
}

/** 角章避开水果中心；配对/扫描语义在 reducedMotion 也保留。 */
export function drawCardStamp(context: Scene2DContext, rect: SceneRect, kind: 'leaf' | 'pair'): void {
  const x = rect.x + rect.width - 10;
  const y = rect.y + rect.height - 10;
  context.save();
  context.globalAlpha = 0.96;
  context.fillStyle = kind === 'leaf' ? '#b8e2ca' : '#f2d78c';
  context.strokeStyle = '#294b48';
  context.lineWidth = 1.5;
  context.beginPath();
  context.arc(x, y, 7, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.fillStyle = '#294b48';
  context.font = 'bold 10px sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(kind === 'leaf' ? '⌁' : '✓', x, y + 0.5);
  context.restore();
}

function drawCards(frame: SceneFrame, context: Scene2DContext, images: SceneImageCache): void {
  for (let index = 0; index < frame.board.cards.length; index += 1) {
    const card = frame.board.cards[index];
    const rect = cardRectAt(frame.layout, index);
    if (card === undefined || rect === null) continue;
    const pose = sceneCardFlipPoseAt(frame, card.id);
    const uniform = pose === null || (pose.scaleX === 1 && pose.scaleY === 1);
    const scaled: SceneRect = uniform ? rect : {
      x: rect.x + (rect.width - rect.width * pose!.scaleX) / 2,
      y: rect.y + (rect.height - rect.height * pose!.scaleY) / 2,
      width: rect.width * pose!.scaleX, height: rect.height * pose!.scaleY,
    };
    const performance = sceneCardPerformanceAt(frame, card.id);
    const dx = performance.dx + sceneCardMismatchOffset(frame, card.id);
    const moved = dx !== 0 || performance.dy !== 0 || performance.rotation !== 0;
    const transformed = moved || !uniform;
    if (transformed) {
      context.save();
      context.translate(rect.x + rect.width / 2 + dx, rect.y + rect.height / 2 + performance.dy);
      if (performance.rotation !== 0) context.rotate(performance.rotation);
      if (!uniform) context.scale(pose!.scaleX, pose!.scaleY);
    }
    // 与 cards/preview.js 一致：卡面/图片/padding/明暗都按原尺寸绘制，
    // 中间帧只通过卡心 Canvas 变换缩放，避免逐帧重算内部几何造成手感抖动。
    const local = transformed
      ? { ...rect, x: -rect.width / 2, y: -rect.height / 2 }
      : rect;
    drawCardFace(frame, context, images, index, local, pose?.faceUp ?? card.faceUp === true);
    if (pose !== null && pose.brightness < 1) {
      context.globalAlpha = 1 - pose.brightness;
      context.fillStyle = CARD_FLIP_DIM_FILL;
      context.fillRect(local.x, local.y, local.width, local.height);
      context.globalAlpha = 1;
    }
    if (transformed) context.restore();
    if (performance.stamp !== null) drawCardStamp(context, scaled, performance.stamp);
  }
}

function drawPet(frame: SceneFrame, context: Scene2DContext, images: SceneImageCache): void {
  const region = frame.layout.companion;
  if (!frame.pet.hasPet || region.width <= 0 || region.height <= 0) return;
  // 优先 PetRig 部件渲染（已计算 VM）；rig 缺省/无部件/atlas 未预加载返回 false，
  // 立即回退既有 petImage 整图路径——旧调用与旧几何逐位保持。
  if (frame.petRig !== null && drawPetRig(frame.petRig, frame, context, images)) return;
  const image = images.get(frame.pet.petImage);
  if (image === undefined) return;
  const destination = scenePetRigDestRect(frame);
  const side = Math.min(destination.width, destination.height);
  const moving = !frame.reducedMotion && frame.pet.petMotion !== 'idle'
    && (frame.skill.phase === 'casting' || frame.skill.phase === 'active');
  const offsetY = moving ? Math.sin(frame.timestamp / 180) * 2 : 0;
  context.globalAlpha = 1;
  context.drawImage(image, destination.x, destination.y + offsetY, side, side);
}

function drawSkillFrame(frame: SceneFrame, context: Scene2DContext): void {
  if (frame.skill.effect === null || frame.skill.phase !== 'active') return;
  const board = frame.layout.board;
  context.globalAlpha = frame.reducedMotion
    ? 0.55
    : 0.45 + (Math.sin(frame.timestamp / 160) + 1) * 0.15;
  context.strokeStyle = '#d8cb83';
  context.lineWidth = 3;
  context.strokeRect(
    board.left - 2,
    frame.layout.safeAreaTop + board.top - 2,
    board.width + 4,
    board.height + 4,
  );
  context.globalAlpha = 1;
}

/** 每次调用只画一帧；节点像素尺寸由 StageHost 统一设置。 */
export function renderSceneFrame(
  frame: SceneFrame,
  context: Scene2DContext,
  images: SceneImageCache,
): void {
  context.save();
  context.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
  context.clearRect(0, 0, frame.width, frame.height);
  // scene=null（缺省/未知）：保持既有 #edf5ed 背景逐位一致；否则画主题天空与结构。
  // 主题只改背景视觉，桌面/卡片/宠物/技能绘制与命中几何不受影响。
  if (frame.scene === null) {
    context.fillStyle = '#edf5ed';
    context.fillRect(0, 0, frame.width, frame.height);
  } else {
    drawSceneTheme(frame.scene, frame, context);
  }
  drawTable(frame, context);
  drawCards(frame, context, images);
  drawPet(frame, context, images);
  drawSkillFrame(frame, context);
  context.restore();
}

export class Canvas2DRenderer implements SceneRenderer {
  render(frame: SceneFrame, context: Scene2DContext, images: SceneImageCache): void {
    renderSceneFrame(frame, context, images);
  }
}

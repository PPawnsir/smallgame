// 蒲瞳 Canvas 演出：只消费 SceneFrame 与既有七张 PNG，不推导候选答案。
import {
  PUTONG_LEAF_GAZE_SEQUENCE,
  PUTONG_LEAF_SCAN_SEQUENCE,
} from '../../assets/manifest';
import { cardRectAt, scenePetRigDestRect, type SceneFrame, type SceneRect } from './scene-frame';
import type { Scene2DContext, SceneImageCache } from './renderer';

export const PUTONG_CANVAS_IMAGE_SOURCES: readonly string[] = [
  ...PUTONG_LEAF_GAZE_SEQUENCE,
  ...PUTONG_LEAF_SCAN_SEQUENCE,
];

function sequenceIndex(frame: SceneFrame, length: number, stepMs: number): number {
  if (frame.reducedMotion) return length - 1;
  return Math.floor(Math.max(0, frame.timestamp) / stepMs) % length;
}

function drawContainedImage(
  context: Scene2DContext,
  images: SceneImageCache,
  source: string,
  rect: SceneRect,
): void {
  const image = images.get(source);
  if (image === undefined) return;
  context.drawImage(image, rect.x, rect.y, rect.width, rect.height);
}

function choreographyProgress(frame: SceneFrame): number {
  const choreography = frame.petRig?.choreography;
  if (frame.reducedMotion) return 1;
  if (choreography === undefined) return frame.skill.phase === 'active' ? 0.72 : 0.12;
  return Math.min(1, Math.max(0, (choreography.timestamp - choreography.startedAt)
    / Math.max(1, choreography.durationMs)));
}

function cardEdge(rect: SceneRect, from: { x: number; y: number }): { x: number; y: number } {
  const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  const dx = from.x - center.x;
  const dy = from.y - center.y;
  const scale = Math.min(
    dx === 0 ? Infinity : rect.width * 0.42 / Math.abs(dx),
    dy === 0 ? Infinity : rect.height * 0.42 / Math.abs(dy),
  );
  return { x: center.x + dx * scale, y: center.y + dy * scale };
}

/** 宠物发起→真实 candidateIds 逐张边缘生长→扫描退去→角章；不遮水果中心。 */
export function renderPutongSkill(
  frame: SceneFrame,
  context: Scene2DContext,
  images: SceneImageCache,
): void {
  const effect = frame.skill.effect;
  if (effect?.kind !== 'candidates') return;
  const phase = frame.skill.phase;
  if (phase !== 'casting' && phase !== 'active' && phase !== 'resolve') return;

  context.save();
  context.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
  context.globalAlpha = frame.reducedMotion ? 1 : 0.92;

  const companion = frame.layout.companion;
  const side = Math.min(companion.width, companion.height, 112);
  if (side > 0) {
    const gazeSource = PUTONG_LEAF_GAZE_SEQUENCE[
      sequenceIndex(frame, PUTONG_LEAF_GAZE_SEQUENCE.length, 180)
    ];
    drawContainedImage(context, images, gazeSource, {
      x: companion.left + (companion.width - side) / 2,
      y: frame.layout.safeAreaTop + companion.top + (companion.height - side) / 2,
      width: side,
      height: side,
    });
  }

  // 未接入新版 choreography VM 的旧生产调用保持原七帧分镜契约。
  if (frame.petRig?.choreography === undefined) {
    if (phase === 'active') {
      const scanSource = PUTONG_LEAF_SCAN_SEQUENCE[sequenceIndex(frame, PUTONG_LEAF_SCAN_SEQUENCE.length, 220)];
      const candidates = new Set(effect.candidateIds);
      for (let index = 0; index < frame.board.cards.length; index += 1) {
        const card = frame.board.cards[index];
        const rect = cardRectAt(frame.layout, index);
        if (card === undefined || rect === null || !candidates.has(card.id)) continue;
        drawContainedImage(context, images, scanSource, rect);
        context.globalAlpha = 1;
        context.strokeStyle = '#b8e2ca'; context.lineWidth = 2;
        context.strokeRect(rect.x + 3, rect.y + 3, rect.width - 6, rect.height - 6);
        context.fillStyle = '#edf5ed'; context.font = '12px sans-serif';
        context.textAlign = 'right'; context.textBaseline = 'bottom';
        context.fillText('候选', rect.x + rect.width - 6, rect.y + rect.height - 5);
      }
    }
    context.restore();
    return;
  }
  if (phase === 'active' || phase === 'resolve' || frame.petRig?.choreography?.phase === 'resolve') {
    const pet = scenePetRigDestRect(frame);
    const from = { x: pet.x + pet.width / 2, y: pet.y + pet.height * 0.25 };
    const progress = choreographyProgress(frame);
    for (let order = 0; order < effect.candidateIds.length; order += 1) {
      const index = frame.board.cards.findIndex((card) => card.id === effect.candidateIds[order]);
      const rect = cardRectAt(frame.layout, index);
      if (rect === null) continue;
      const local = Math.min(1, Math.max(0, progress * effect.candidateIds.length - order));
      if (local <= 0) continue;
      const end = cardEdge(rect, from);
      const bend = (order % 2 ? -1 : 1) * Math.min(48, Math.abs(end.x - from.x) * 0.25 + 16);
      const control = { x: (from.x + end.x) / 2 + bend, y: (from.y + end.y) / 2 - 18 };
      // 二次贝塞尔按真实时间只绘制到 local；末点为候选卡边缘而非水果中心。
      const points: Array<{ x: number; y: number }> = [];
      for (let step = 0; step <= 20; step += 1) {
        const t = local * step / 20;
        points.push({ x: (1 - t) ** 2 * from.x + 2 * (1 - t) * t * control.x + t ** 2 * end.x,
          y: (1 - t) ** 2 * from.y + 2 * (1 - t) * t * control.y + t ** 2 * end.y });
      }
      context.globalAlpha = frame.reducedMotion ? 0.65 : (local >= 1 ? 0.34 + 0.5 * (1 - progress) : 0.95);
      context.strokeStyle = order % 2 ? '#8fcf9e' : '#c0e3a8';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(points[0]!.x, points[0]!.y);
      for (const point of points.slice(1)) context.lineTo(point.x, point.y);
      context.stroke();
      // 每株两片小叶只落在路径边缘，不盖卡心。
      context.fillStyle = '#b8e2ca';
      for (const t of [0.45, 0.72]) {
        const point = points[Math.min(points.length - 1, Math.floor(t * local * 20))]!;
        context.beginPath();
        context.arc(point.x, point.y, 3.5, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 0.9;
      context.strokeStyle = '#b8e2ca';
      context.lineWidth = 1.5;
      context.strokeRect(rect.x + 3, rect.y + 3, rect.width - 6, rect.height - 6);
    }
  }
  context.restore();
}

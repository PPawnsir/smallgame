// 三宠统一 Canvas Renderer：基础棋盘复用 Canvas2DRenderer，技能层只读真实 effect。
import { cardRectAt, scenePetRigDestRect, type SceneFrame, type SceneRect } from './scene-frame';
import {
  renderSceneFrame,
  type Scene2DContext,
  type SceneImageCache,
  type SceneRenderer,
} from './renderer';
import { PUTONG_CANVAS_IMAGE_SOURCES, renderPutongSkill } from './putong-renderer';
import { renderDirectionSkill } from './direction-renderer';

export function skillRendererImageSources(frame: SceneFrame): readonly string[] {
  return frame.pet.petId === 'pu-tong' || frame.skill.effect?.petId === 'pu-tong'
    ? PUTONG_CANVAS_IMAGE_SOURCES
    : [];
}

function ringCenter(rect: SceneRect): { x: number; y: number } {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

/** 两翼先后照亮 revealedIds；弧线走卡上缘，双卡同步浮起由 sceneCardPerformanceAt 驱动。 */
export function renderWingSkill(frame: SceneFrame, context: Scene2DContext): void {
  const effect = frame.skill.effect;
  if (effect?.kind !== 'reveal' || !['casting', 'active', 'resolve'].includes(frame.skill.phase)) return;
  if (frame.petRig?.choreography === undefined) {
    if (frame.skill.phase !== 'active') return;
    const revealed = new Set(effect.revealedIds);
    const rects: SceneRect[] = [];
    for (let index = 0; index < frame.board.cards.length; index += 1) {
      const card = frame.board.cards[index]; const rect = cardRectAt(frame.layout, index);
      if (card !== undefined && rect !== null && revealed.has(card.id)) rects.push(rect);
    }
    context.save(); context.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
    const pulse = frame.reducedMotion ? 0.9 : 0.75 + Math.sin(frame.timestamp / 170) * 0.15;
    for (const rect of rects) {
      const center = ringCenter(rect); context.globalAlpha = pulse;
      context.strokeStyle = '#e8d68e'; context.lineWidth = 2;
      for (const inset of [4, 9]) {
        context.beginPath(); context.arc(center.x, center.y,
          Math.max(8, Math.min(rect.width, rect.height) / 2 - inset), 0, Math.PI * 2); context.stroke();
      }
    }
    if (rects.length === 2) {
      const first = ringCenter(rects[0]!); const second = ringCenter(rects[1]!);
      context.globalAlpha = frame.reducedMotion ? 0.45 : pulse * 0.5;
      context.beginPath(); context.moveTo(first.x, first.y); context.lineTo(second.x, second.y); context.stroke();
    }
    context.restore();
    return;
  }
  const revealed = new Set(effect.revealedIds);
  const rects: SceneRect[] = [];
  for (let index = 0; index < frame.board.cards.length; index += 1) {
    const card = frame.board.cards[index];
    const rect = cardRectAt(frame.layout, index);
    if (card !== undefined && rect !== null && revealed.has(card.id)) rects.push(rect);
  }
  const choreography = frame.petRig?.choreography;
  const progress = frame.reducedMotion ? 1 : choreography === undefined ? 0.65 : Math.min(1, Math.max(0,
    (choreography.timestamp - choreography.startedAt) / Math.max(1, choreography.durationMs)));
  const resolving = frame.skill.phase === 'resolve';
  context.save();
  context.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
  const pet = scenePetRigDestRect(frame);
  const origin = ringCenter(pet);
  context.strokeStyle = '#f3dfa0';
  context.lineWidth = 3;
  for (const side of [-1, 1]) {
    context.globalAlpha = frame.reducedMotion ? 0.65 : 0.55 + 0.25 * Math.sin(progress * Math.PI);
    context.beginPath();
    context.arc(origin.x + side * pet.width * 0.24, origin.y, pet.width * 0.16, 0, Math.PI * 2);
    context.stroke();
  }
  for (let index = 0; index < rects.length; index += 1) {
    const rect = rects[index]!;
    const center = ringCenter(rect);
    const lit = frame.reducedMotion || progress >= (index === 0 ? 0.12 : 0.32);
    if (!lit) continue;
    const shrink = resolving ? Math.max(0.35, 1 - progress * 0.65) : 1;
    context.globalAlpha = 0.88;
    context.strokeStyle = index === 0 ? '#f3dfa0' : '#bfe8e0';
    context.lineWidth = 2.5;
    // 只画边缘光圈与两翼小弧，水果中心不覆盖。
    for (const inset of [4, 9]) {
      context.beginPath();
      context.arc(center.x, center.y, Math.max(8, (Math.min(rect.width, rect.height) / 2 - inset) * shrink), 0, Math.PI * 2);
      context.stroke();
    }
    const wingY = rect.y + 8;
    for (const side of [-1, 1]) {
      context.beginPath();
      context.arc(center.x + side * rect.width * 0.24, wingY, 5, 0, Math.PI * 2);
      context.stroke();
    }
  }
  if (rects.length === 2) {
    const first = rects[0]!;
    const second = rects[1]!;
    context.globalAlpha = frame.reducedMotion ? 0.65 : 0.45 + progress * 0.35;
    context.strokeStyle = '#e8d68e';
    context.lineWidth = 2;
    context.beginPath();
    const from = { x: first.x + first.width / 2, y: first.y + 4 };
    const to = { x: second.x + second.width / 2, y: second.y + 4 };
    const control = { x: (from.x + to.x) / 2, y: Math.min(first.y, second.y) - 24 };
    context.moveTo(from.x, from.y);
    for (let step = 1; step <= 16; step += 1) {
      const t = step / 16;
      context.lineTo((1 - t) ** 2 * from.x + 2 * (1 - t) * t * control.x + t ** 2 * to.x,
        (1 - t) ** 2 * from.y + 2 * (1 - t) * t * control.y + t ** 2 * to.y);
    }
    context.stroke();
  }
  context.restore();
}

export class SkillRenderer implements SceneRenderer {
  render(frame: SceneFrame, context: Scene2DContext, images: SceneImageCache): void {
    renderSceneFrame(frame, context, images);
    const choreography = frame.petRig?.choreography;
    const skillFrame = frame.skill.effect !== null || choreography === undefined ? frame : {
      ...frame, skill: { effect: choreography.effect, phase: choreography.phase },
    };
    switch (skillFrame.skill.effect?.kind) {
      case 'candidates':
        renderPutongSkill(skillFrame, context, images);
        break;
      case 'direction':
        renderDirectionSkill(skillFrame, context);
        break;
      case 'reveal':
        renderWingSkill(skillFrame, context);
        break;
      default:
        break;
    }
  }
}

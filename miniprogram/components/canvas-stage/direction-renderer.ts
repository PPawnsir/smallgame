// 逗号尾 Canvas 演出：方向、位移与脚印数量全部读取真实 effect。
import type { PetSkillDirection } from '../../utils/game';
import { cardRectAt, scenePetRigDestRect, type SceneFrame } from './scene-frame';
import type { Scene2DContext } from './renderer';

const DIRECTION_GEOMETRY: Readonly<Record<PetSkillDirection, { x: number; y: number; angle: number }>> = {
  up: { x: 0, y: -1, angle: -Math.PI / 2 },
  down: { x: 0, y: 1, angle: Math.PI / 2 },
  left: { x: -1, y: 0, angle: Math.PI },
  right: { x: 1, y: 0, angle: 0 },
  'up-left': { x: -Math.SQRT1_2, y: -Math.SQRT1_2, angle: -Math.PI * 0.75 },
  'up-right': { x: Math.SQRT1_2, y: -Math.SQRT1_2, angle: -Math.PI / 4 },
  'down-left': { x: -Math.SQRT1_2, y: Math.SQRT1_2, angle: Math.PI * 0.75 },
  'down-right': { x: Math.SQRT1_2, y: Math.SQRT1_2, angle: Math.PI / 4 },
};

export function directionGeometry(direction: PetSkillDirection): { x: number; y: number; angle: number } {
  return { ...DIRECTION_GEOMETRY[direction] };
}

function directionCellCenter(frame: SceneFrame, row: number, col: number) {
  const rect = cardRectAt(frame.layout, row * frame.board.columns + col);
  if (rect === null) return null;
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, rect };
}

function drawOverlayPaw(
  context: Scene2DContext,
  x: number,
  y: number,
  angle: number,
  alpha: number,
): void {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  context.globalAlpha = alpha;
  // 所有路径共用同一绘制样式；tracked/excluded 只改用户明确设置的透明度。
  context.fillStyle = '#f1d38a';
  context.beginPath(); context.arc(0, 2, 4.5, 0, Math.PI * 2); context.fill();
  for (const toe of [-3, 0, 3]) {
    context.beginPath(); context.arc(toe, -5, 1.6, 0, Math.PI * 2); context.fill();
  }
  context.restore();
}

/** 统一 overlay 只消费共享 VM + 会话状态，绝不读取 truth 或由位移推导真实终点。 */
function renderDirectionOverlay(frame: SceneFrame, context: Scene2DContext): void {
  const effect = frame.skill.effect;
  const overlay = frame.directionOverlay;
  if (effect?.kind !== 'direction' || overlay === null) return;
  const { vm, state } = overlay;
  const pet = scenePetRigDestRect(frame);
  const compassX = pet.x + pet.width / 2;
  const compassY = pet.y + pet.height / 2;
  const progress = frame.reducedMotion || state.phase === 'complete'
    ? 1
    : Math.min(1, Math.max(0, state.elapsedMs / Math.max(1, state.durationMs)));
  context.save();
  context.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
  context.textAlign = 'center'; context.textBaseline = 'middle';
  context.globalAlpha = 0.95; context.strokeStyle = '#d8cb83'; context.lineWidth = 2;
  context.beginPath(); context.arc(compassX, compassY, Math.min(25, pet.width * 0.24),
    -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.15, progress)); context.stroke();
  context.fillStyle = '#fff4cf'; context.font = '15px sans-serif';
  context.fillText(effect.arrow, compassX, compassY);

  if (frame.skill.phase !== 'casting') {
    for (const path of vm.paths) {
      const pathState = state.paths.find((entry) => entry.stableId === path.stableId);
      const alpha = pathState?.excluded === true ? 0.2 : pathState?.tracked === true ? 1 : 0.82;
      const landed = frame.reducedMotion || state.phase === 'complete'
        ? path.footprintCount
        : Math.min(path.footprintCount, Math.floor(progress * (path.footprintCount + 0.5)));
      for (let step = 1; step <= landed; step += 1) {
        const previous = path.cells[step - 1]!;
        const cell = path.cells[step]!;
        const from = directionCellCenter(frame, previous.row, previous.col);
        const to = directionCellCenter(frame, cell.row, cell.col);
        if (from === null || to === null) continue;
        drawOverlayPaw(context, to.x, to.y, Math.atan2(to.y - from.y, to.x - from.x) + Math.PI / 2, alpha);
      }
      const endpoint = directionCellCenter(frame, path.endpointCell.row, path.endpointCell.col);
      if (endpoint !== null) {
        const revealed = state.revealed && state.truePathStableId === path.stableId;
        context.globalAlpha = alpha;
        context.strokeStyle = revealed ? '#fff4cf' : '#f1d38a';
        context.lineWidth = revealed ? 3 : 2;
        context.beginPath();
        context.arc(endpoint.x, endpoint.y - endpoint.rect.height * 0.39, revealed ? 8 : 6,
          0, Math.PI * 2);
        context.stroke();
      }
    }
  }
  context.globalAlpha = 1; context.font = '11px sans-serif'; context.fillStyle = '#edf5ed';
  context.fillText(`${effect.directionLabel} · ${effect.footprintCount}步`,
    compassX, compassY + pet.height * 0.38);
  context.restore();
}

/** 罗盘从宠物蓄力定向，脚印沿 rowDelta/columnDelta 的真实网格路径逐个落下。 */
export function renderDirectionSkill(frame: SceneFrame, context: Scene2DContext): void {
  const effect = frame.skill.effect;
  if (effect?.kind !== 'direction' || !['casting', 'active', 'resolve'].includes(frame.skill.phase)) return;
  if (frame.directionOverlay !== null) {
    renderDirectionOverlay(frame, context);
    return;
  }
  // 旧单路径 effect 的兼容回退；生产共享 VM 永不进入此答案几何分支。
  if (frame.petRig?.choreography === undefined) {
    if (frame.skill.phase !== 'active') return;
    const anchorIndex = frame.board.cards.findIndex((card) => card.id === effect.anchorId);
    const anchor = cardRectAt(frame.layout, anchorIndex);
    if (anchor === null) return;
    const vector = directionGeometry(effect.direction);
    const centerX = anchor.x + anchor.width / 2;
    const centerY = anchor.y + anchor.height / 2;
    const stride = Math.max(18, Math.min(anchor.width, anchor.height) * 0.3);
    context.save(); context.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
    context.textAlign = 'center'; context.textBaseline = 'middle';
    for (let index = 0; index < effect.footprintCount; index += 1) {
      const distance = stride * (index + 1);
      const pulse = frame.reducedMotion ? 1 : 0.65 + Math.sin(frame.timestamp / 160 - index) * 0.25;
      context.globalAlpha = Math.max(0.25, pulse); context.fillStyle = '#f1d38a';
      context.font = `${Math.max(18, stride * 0.65)}px sans-serif`;
      context.save(); context.translate(centerX + vector.x * distance, centerY + vector.y * distance);
      context.rotate(vector.angle); context.fillText('⌁', 0, 0); context.restore();
    }
    const board = frame.layout.board;
    const compassX = board.left + board.width - 30;
    const compassY = frame.layout.safeAreaTop + board.top + 30;
    context.globalAlpha = frame.reducedMotion ? 0.95 : 0.75 + Math.sin(frame.timestamp / 180) * 0.15;
    context.strokeStyle = '#d8cb83'; context.lineWidth = 2;
    context.beginPath(); context.arc(compassX, compassY, 23, 0, Math.PI * 2); context.stroke();
    context.fillStyle = '#fff4cf'; context.font = '22px sans-serif'; context.fillText(effect.arrow, compassX, compassY);
    context.globalAlpha = 1; context.font = '12px sans-serif'; context.textAlign = 'right'; context.fillStyle = '#edf5ed';
    context.fillText(`${effect.directionLabel} · ${effect.footprintCount}步 · Δ行${effect.rowDelta} Δ列${effect.columnDelta}`,
      board.left + board.width - 6, frame.layout.safeAreaTop + board.top + 62);
    context.restore();
    return;
  }
  const anchorIndex = frame.board.cards.findIndex((card) => card.id === effect.anchorId);
  const targetIndex = anchorIndex + effect.rowDelta * frame.board.columns + effect.columnDelta;
  const anchor = cardRectAt(frame.layout, anchorIndex);
  const target = cardRectAt(frame.layout, targetIndex);
  if (anchor === null || target === null) return;
  const choreography = frame.petRig?.choreography;
  const progress = frame.reducedMotion ? 1 : choreography === undefined ? 0.72 : Math.min(1, Math.max(0,
    (choreography.timestamp - choreography.startedAt) / Math.max(1, choreography.durationMs)));
  const vector = directionGeometry(effect.direction);
  const pet = scenePetRigDestRect(frame);
  const compassX = pet.x + pet.width / 2;
  const compassY = pet.y + pet.height / 2;
  context.save();
  context.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  // 罗盘指针只在宠物安全区内旋转；蓄力时外弧逐步充能。
  context.globalAlpha = 0.95;
  context.strokeStyle = '#d8cb83';
  context.lineWidth = 2;
  context.beginPath();
  context.arc(compassX, compassY, Math.min(25, pet.width * 0.24), -Math.PI / 2,
    -Math.PI / 2 + Math.PI * 2 * Math.max(0.15, progress));
  context.stroke();
  context.save();
  context.translate(compassX, compassY);
  context.rotate(vector.angle);
  context.fillStyle = '#fff4cf';
  context.beginPath();
  context.moveTo(18, 0); context.lineTo(5, -6); context.lineTo(5, 6); context.lineTo(18, 0); context.fill();
  context.restore();
  context.fillStyle = '#fff4cf'; context.font = '15px sans-serif';
  context.fillText(effect.arrow, compassX, compassY);

  if (frame.skill.phase !== 'casting') {
    const from = { x: anchor.x + anchor.width / 2, y: anchor.y + anchor.height / 2 };
    const to = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const landed = frame.reducedMotion || frame.skill.phase === 'resolve'
      ? effect.footprintCount : Math.min(effect.footprintCount, Math.floor(progress * (effect.footprintCount + 0.5)));
    for (let index = 0; index < landed; index += 1) {
      const t = (index + 1) / (effect.footprintCount + 1);
      const x = from.x + dx * t;
      const y = from.y + dy * t;
      context.save();
      context.translate(x, y);
      context.rotate(Math.atan2(dy, dx) + Math.PI / 2);
      context.globalAlpha = 0.9;
      context.fillStyle = '#f1d38a';
      context.beginPath(); context.arc(0, 2, 4.5, 0, Math.PI * 2); context.fill();
      for (const toe of [-3, 0, 3]) {
        context.beginPath(); context.arc(toe, -5, 1.6, 0, Math.PI * 2); context.fill();
      }
      context.restore();
    }
    context.globalAlpha = 0.8;
    context.strokeStyle = '#f1d38a';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(to.x, to.y - target.height * 0.39, 6, 0, Math.PI * 2);
    context.stroke();
  }
  context.globalAlpha = 1;
  context.font = '11px sans-serif';
  context.fillStyle = '#edf5ed';
  context.fillText(`${effect.directionLabel} · ${effect.footprintCount}步`, compassX, compassY + pet.height * 0.38);
  context.restore();
}

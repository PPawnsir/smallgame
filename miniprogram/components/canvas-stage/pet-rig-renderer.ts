// PetRig 部件渲染器：只消费 SceneFrame 中已计算的 petRig 绘制 VM。
// 不引用 design/canvas-assets/manifest，不读 GameState 或技能规则，
// 不推导姿势时间轴，也不创建 Image/RAF；reducedMotion 由适配器以静态终态
// VM 表达——这里逐部件按 zIndex 升序画透明切片，画什么完全由 VM 说了算。

import { SCENE_PET_RIG_SOURCE_SIZE, scenePetRigDestRect, type SceneFrame, type ScenePetRig, type ScenePetRigPart } from './scene-frame';
import type { Scene2DContext, SceneImageCache } from './renderer';

function finite(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? value : fallback;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** zIndex 升序稳定排序：同值保持 VM 数组顺序。 */
function orderedByZIndex(parts: readonly ScenePetRigPart[]): readonly ScenePetRigPart[] {
  return [...parts].sort((a, b) => a.zIndex - b.zIndex);
}

/**
 * 画一组透明部件。绘制基准与旧 drawPet 整图一致：companion 区域内
 * 边长 min(width, height, 96) 的居中正方形；rig 源 512² 正方形按比例映射进去。
 *
 * 坐标契约：sourceRect 与 pivot 均为 atlas 像素；translate 已由适配器烘焙
 * 图集打包偏移（localOrigin）与姿势位移。每个部件：
 * 1. translate 到枢轴目的地 = dest 原点 + (translate + pivot) * k；
 * 2. 绕该点 rotate（度）/scale；
 * 3. 9 参 drawImage 画切片，切片左上相对枢轴偏移 = (sourceRect - pivot) * k
 *    （translate 同时平移切片与枢轴，故在偏移中抵消——与设计侧
 *    「先移到 pivot+translate，旋转缩放，再移回」逐位等价）。
 *
 * 返回 false（无部件/atlas 未预加载/区域不可用）时调用方回退 petImage 整图。
 * 部件几何非法（非有限/非正宽高/枢轴非有限）单个跳过，不拖垮整只宠物。
 */
export function drawPetRig(
  rig: ScenePetRig,
  frame: SceneFrame,
  context: Scene2DContext,
  images: SceneImageCache,
): boolean {
  const region = frame.layout.companion;
  if (region.width <= 0 || region.height <= 0) return false;
  const destination = rig.destRect ?? scenePetRigDestRect(frame);
  if (destination.width <= 0 || destination.height <= 0) return false;
  const parts = rig.parts;
  if (parts.length === 0) return false;
  const atlas = images.get(rig.atlasSrc);
  if (atlas === undefined) return false;

  const side = Math.min(destination.width, destination.height);
  if (side <= 0) return false;
  const destX = destination.x;
  const destY = destination.y;
  const k = side / SCENE_PET_RIG_SOURCE_SIZE;
  if (rig.spotlight !== undefined && !frame.reducedMotion) {
    const light = rig.spotlight;
    context.save();
    context.strokeStyle = '#f5d891';
    context.lineWidth = 2;
    context.globalAlpha = Math.max(0, Math.min(0.65, light.alpha));
    for (const factor of [1, 0.82]) {
      context.beginPath();
      context.arc(light.x, light.y, light.radius * factor, 0, Math.PI * 2);
      context.stroke();
    }
    context.restore();
  }

  for (const part of orderedByZIndex(parts)) {
    const opacity = clamp01(finite(part.opacity, 1));
    if (opacity <= 0) continue;
    const rect = part.sourceRect;
    if (
      !Number.isFinite(rect.x) ||
      !Number.isFinite(rect.y) ||
      !Number.isFinite(rect.width) ||
      !Number.isFinite(rect.height) ||
      rect.width <= 0 ||
      rect.height <= 0
    ) {
      continue;
    }
    const pivot = part.pivot;
    if (!Number.isFinite(pivot.x) || !Number.isFinite(pivot.y)) continue;
    const translateX = finite(part.translate?.x, 0);
    const translateY = finite(part.translate?.y, 0);
    const rotateDeg = finite(part.rotate, 0);
    const scaleX = finite(part.scale?.x, 1);
    const scaleY = finite(part.scale?.y, 1);

    context.save();
    context.translate(destX + (translateX + pivot.x) * k, destY + (translateY + pivot.y) * k);
    if (rotateDeg !== 0) context.rotate((rotateDeg * Math.PI) / 180);
    if (scaleX !== 1 || scaleY !== 1) context.scale(scaleX, scaleY);
    context.globalAlpha = opacity;
    context.drawImage(
      atlas,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      (rect.x - pivot.x) * k,
      (rect.y - pivot.y) * k,
      rect.width * k,
      rect.height * k,
    );
    context.restore();
  }
  context.globalAlpha = 1;
  return true;
}

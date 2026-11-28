import { describe, expect, it, vi } from 'vitest';

import {
  CANVAS_MIN_HIT_PX,
  CanvasInputController,
  canvasInputEndFromTouch,
  canvasInputMoveFromTouch,
  canvasInputStartFromTouch,
  canvasPointFromTouch,
  canvasVolumeAtPoint,
  containsCanvasPoint,
  expandCanvasHitRect,
  hitTestCanvasRegions,
  intentForCanvasHit,
  type CanvasHitRegion,
  type CanvasIntent,
} from '../../miniprogram/game/canvas-input';

function region(
  id: string,
  layer: CanvasHitRegion['layer'],
  rect = { x: 0, y: 0, width: 100, height: 100 },
  enabled = true,
): CanvasHitRegion {
  const intents: Record<string, CanvasIntent> = {
    board: { type: 'cardTap', cardId: 'card-0' },
    footprint: { type: 'footprint', stableId: 'path-a', action: 'track' },
    action: { type: 'hint' },
    hud: { type: 'openLevelSelect' },
    dialog: { type: 'closeDialog' },
  };
  return { id, layer, rect, label: id, enabled, intent: intents[layer] };
}

describe('统一 hit-region 遮挡与禁用语义', () => {
  it('弹层 > HUD > actions > 足迹 > 棋盘，同层后绘制者优先', () => {
    const layers = ['board', 'footprint', 'action', 'hud', 'dialog'] as const;
    for (let index = 0; index < layers.length; index += 1) {
      const winner = layers[index]!;
      const regions = layers.slice(0, index + 1).map((layer) => region(layer, layer));
      expect(hitTestCanvasRegions(regions, { x: 50, y: 50 })?.layer).toBe(winner);
    }
    const sameLayer = [region('first', 'dialog'), region('second', 'dialog')];
    expect(hitTestCanvasRegions(sameLayer, { x: 50, y: 50 })?.id).toBe('second');
  });

  it('禁用弹层按钮仍吃掉命中，绝不穿透触发卡片', () => {
    const disabled = region('locked-level', 'dialog', { x: 20, y: 20, width: 60, height: 60 }, false);
    const card = region('card', 'board');
    const hit = hitTestCanvasRegions([card, disabled], { x: 50, y: 50 });
    expect(hit?.id).toBe('locked-level');
    expect(intentForCanvasHit(hit)).toBeNull();
    expect(intentForCanvasHit(card)).toEqual({ type: 'cardTap', cardId: 'card-0' });
  });

  it('矩形边界为左闭右开，44px 扩展可限制在视口内', () => {
    const rect = { x: 10, y: 10, width: 20, height: 20 };
    expect(containsCanvasPoint(rect, { x: 10, y: 10 })).toBe(true);
    expect(containsCanvasPoint(rect, { x: 30, y: 30 })).toBe(false);
    const expanded = expandCanvasHitRect(rect, { x: 0, y: 0, width: 40, height: 40 });
    expect(expanded).toEqual({ x: 0, y: 0, width: CANVAS_MIN_HIT_PX, height: CANVAS_MIN_HIT_PX });
  });
});

describe('CanvasInputController 按钮与滑杆状态机', () => {
  it('按钮只在原区域抬起时发一次 intent，移出/取消均不发', () => {
    const onIntent = vi.fn();
    const input = new CanvasInputController({ onIntent });
    input.setRegions([region('reset', 'action', { x: 10, y: 10, width: 80, height: 44 })]);
    expect(input.start({ x: 20, y: 20 })?.intent).toBeNull();
    expect(input.end({ x: 20, y: 20 })?.intent).toEqual({ type: 'hint' });
    expect(onIntent).toHaveBeenCalledTimes(1);

    input.start({ x: 20, y: 20 });
    expect(input.end({ x: 200, y: 200 })?.intent).toBeNull();
    input.start({ x: 20, y: 20 });
    expect(input.cancel()?.phase).toBe('cancel');
    expect(input.end({ x: 20, y: 20 })).toBeNull();
    expect(onIntent).toHaveBeenCalledTimes(1);
  });

  it('第二 pointer 与陈旧区域更新不能接力触发', () => {
    const input = new CanvasInputController();
    input.setRegions([region('one', 'action')]);
    expect(input.start({ x: 10, y: 10 }, 1)).not.toBeNull();
    expect(input.start({ x: 10, y: 10 }, 2)).toBeNull();
    input.setRegions([region('two', 'action')]);
    expect(input.end({ x: 10, y: 10 }, 1)).toBeNull();
    expect(input.start({ x: 10, y: 10 }, 2)?.region?.id).toBe('two');
  });

  it('音量 start/move/end 连续输出 step=0.05 的单频道 intent 并夹紧 0..1', () => {
    const intents: CanvasIntent[] = [];
    const slider: CanvasHitRegion = {
      id: 'music-volume', layer: 'dialog', label: '音乐音量',
      rect: { x: 100, y: 20, width: 200, height: 44 },
      slider: { channel: 'music', step: 0.05 },
    };
    const input = new CanvasInputController({ onIntent: (intent) => intents.push(intent) });
    input.setRegions([slider]);
    expect(input.start({ x: 150, y: 30 })?.intent).toEqual({
      type: 'audioChange', channel: 'music', field: 'volume', value: 0.25,
    });
    expect(input.move({ x: 250, y: 500 })?.intent).toEqual({
      type: 'audioChange', channel: 'music', field: 'volume', value: 0.75,
    });
    expect(input.end({ x: 999, y: 30 })?.intent).toEqual({
      type: 'audioChange', channel: 'music', field: 'volume', value: 1,
    });
    expect(intents).toHaveLength(3);
    expect(canvasVolumeAtPoint(slider, { x: -100, y: 0 })).toBe(0);
  });

  it('禁用滑杆不发音频变化，抬起后状态完整清理', () => {
    const onIntent = vi.fn();
    const input = new CanvasInputController({ onIntent });
    input.setRegions([{
      id: 'sfx-volume', layer: 'dialog', label: '音效音量', enabled: false,
      rect: { x: 0, y: 0, width: 100, height: 44 }, slider: { channel: 'sfx' },
    }]);
    expect(input.start({ x: 50, y: 20 })?.intent).toBeNull();
    expect(input.move({ x: 80, y: 20 })?.intent).toBeNull();
    expect(input.end({ x: 80, y: 20 })?.intent).toBeNull();
    expect(onIntent).not.toHaveBeenCalled();
  });
});

describe('微信 touch 坐标适配', () => {
  it('changedTouches 优先，client CSS px 去偏移；显式 scale 才换算 backing pixel', () => {
    expect(canvasPointFromTouch({
      touches: [{ clientX: 999, clientY: 999 }],
      changedTouches: [{ identifier: 7, clientX: 140, clientY: 180 }],
    }, { left: 40, top: 80 })).toEqual({ x: 100, y: 100, identifier: 7 });
    expect(canvasPointFromTouch({ x: 200, y: 120, identifier: 2 },
      { left: 10, top: 10, scaleX: 2, scaleY: 2 })).toEqual({ x: 95, y: 55, identifier: 2 });
    expect(canvasPointFromTouch({ clientX: Number.NaN, clientY: 2 })).toBeNull();
  });

  it('触摸适配器与直接 start/move/end 使用同一状态机', () => {
    const input = new CanvasInputController();
    input.setRegions([{
      id: 'sfx', layer: 'dialog', label: '音效音量',
      rect: { x: 0, y: 0, width: 100, height: 44 }, slider: { channel: 'sfx' },
    }]);
    expect(canvasInputStartFromTouch(input, {
      touches: [{ identifier: 3, clientX: 109, clientY: 70 }],
    }, { left: 10, top: 50 })?.intent).toEqual({
      type: 'audioChange', channel: 'sfx', field: 'volume', value: 1,
    });
    expect(canvasInputMoveFromTouch(input, {
      touches: [{ identifier: 3, clientX: 35, clientY: 70 }],
    }, { left: 10, top: 50 })?.intent).toEqual({
      type: 'audioChange', channel: 'sfx', field: 'volume', value: 0.25,
    });
    expect(canvasInputEndFromTouch(input, {
      changedTouches: [{ identifier: 3, clientX: 60, clientY: 70 }],
    }, { left: 10, top: 50 })?.intent).toEqual({
      type: 'audioChange', channel: 'sfx', field: 'volume', value: 0.5,
    });
  });
});

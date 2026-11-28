/* PetRig pure motion: no DOM, timers, image sequences or side effects. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PetRigMotion = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const PHASES = {
    idle: { durationMs: 2400, loop: true, easing: 'sineInOut' },
    casting: { durationMs: 900, loop: false, easing: 'easeOutCubic' },
    active: { durationMs: 1200, loop: false, easing: 'easeInOutCubic' },
    resolve: { durationMs: 900, loop: false, easing: 'easeOutCubic' },
  };
  const EASINGS = {
    linear: (t) => t,
    sineInOut: (t) => 0.5 - Math.cos(Math.PI * t) / 2,
    easeOutCubic: (t) => 1 - Math.pow(1 - t, 3),
    easeInOutCubic: (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  };
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const mix = (a, b, t) => a + (b - a) * t;
  function baseState(part) {
    return { translate: { x: 0, y: 0 }, rotate: 0, scale: { x: 1, y: 1 }, opacity: part.initialOpacity };
  }
  function patched(base, patch) {
    return {
      translate: { ...base.translate, ...(patch.translate || {}) },
      rotate: patch.rotate === undefined ? base.rotate : patch.rotate,
      scale: { ...base.scale, ...(patch.scale || {}) },
      opacity: patch.opacity === undefined ? base.opacity : patch.opacity,
    };
  }
  function buildTimeline(manifest, petId, phase) {
    const spec = PHASES[phase];
    const pet = manifest && manifest.pets && manifest.pets[petId];
    if (!spec) throw new Error(`Unknown PetRig phase: ${phase}`);
    if (!pet) throw new Error(`Unknown PetRig pet: ${petId}`);
    const tracks = {};
    for (const part of pet.parts) {
      const state = baseState(part);
      tracks[part.id] = { durationMs: spec.durationMs, easing: spec.easing,
        keyframes: [{ timeMs: 0, state }, { timeMs: spec.durationMs, state }] };
    }
    const set = (ids, frames) => {
      for (const id of Array.isArray(ids) ? ids : [ids]) {
        if (!tracks[id]) continue;
        const part = pet.parts.find((item) => item.id === id);
        const base = baseState(part);
        tracks[id].keyframes = frames.map(([at, patch, easing]) => ({
          timeMs: Math.round(at * spec.durationMs), state: patched(base, patch),
          ...(easing ? { easing } : {}),
        })).sort((a, b) => a.timeMs - b.timeMs);
      }
    };
    const frontIds = pet.parts.filter((p) => !p.keyPose && p.role !== 'expression').map((p) => p.id);
    const pose = (name) => pet.parts.filter((p) => p.id.startsWith(name)).map((p) => p.id);
    const body = ['body'];
    const head = ['head', 'expression-joy'];
    const ears = ['ear-left', 'ear-right', 'fin-left', 'fin-right', 'wing-left', 'wing-right'];
    const feet = pet.parts.filter((p) => p.role === 'foot' && !p.keyPose).map((p) => p.id);
    if (phase === 'idle') {
      set(body, [[0, {}], [0.25, { translate: { y: -6 }, scale: { x: 1.01, y: 0.99 } }], [0.5, {}], [0.75, { translate: { y: 3 } }], [1, {}]]);
      set(head, [[0, {}], [0.25, { translate: { y: -7 }, rotate: -2 }], [0.5, {}], [0.75, { translate: { y: 2 }, rotate: 2 }], [1, {}]]);
      set(['ear-left', 'fin-left', 'wing-left'], [[0, {}], [0.25, { rotate: -5 }], [0.5, {}], [0.75, { rotate: 3 }], [1, {}]]);
      set(['ear-right', 'fin-right', 'wing-right'], [[0, {}], [0.25, { rotate: 5 }], [0.5, {}], [0.75, { rotate: -3 }], [1, {}]]);
      set('tail', [[0, {}], [0.25, { rotate: -6 }], [0.5, {}], [0.75, { rotate: 6 }], [1, {}]]);
      set(feet, [[0, {}], [0.25, { translate: { y: 2 } }], [0.5, {}], [0.75, { translate: { y: -2 } }], [1, {}]]);
      set('shadow', [[0, {}], [0.25, { scale: { x: 0.9, y: 0.9 }, opacity: 0.75 }], [0.5, {}], [0.75, { scale: { x: 1.03, y: 1.03 } }], [1, {}]]);
    }
    if (phase === 'casting') {
      set(body, [[0, {}], [0.7, { translate: { y: -12 }, scale: { x: 1.04, y: 0.96 } }], [1, { translate: { y: -10 }, scale: { x: 1.03, y: 0.97 } }]]);
      set(head, [[0, {}], [1, { translate: { y: -12 }, rotate: -4 }]]);
      set(['ear-left', 'fin-left', 'wing-left'], [[0, {}], [1, { rotate: -14 }]]);
      set(['ear-right', 'fin-right', 'wing-right'], [[0, {}], [1, { rotate: 14 }]]);
      set('tail', [[0, {}], [0.65, { rotate: -14 }], [1, { rotate: -9 }]]);
      set(feet, [[0, {}], [1, { translate: { y: -5 } }]]);
      set('shadow', [[0, {}], [1, { scale: { x: 0.84, y: 0.84 }, opacity: 0.7 }]]);
    }
    if (phase === 'casting' && petId === 'dou-hao-wei') {
      // 蓄力压低：身体下压蓄力（下沉+纵向压缩），尾巴卷起、双鳍抬起进入起跳预备
      set('body', [[0, {}], [0.25, { translate: { y: 7 }, scale: { x: 1.05, y: 0.94 } }], [0.55, { translate: { y: 10 }, scale: { x: 1.07, y: 0.92 } }], [0.8, { translate: { y: 4 }, scale: { x: 1.02, y: 0.98 } }], [1, { translate: { y: 8 }, scale: { x: 1.05, y: 0.95 } }]]);
      set('head', [[0, {}], [0.25, { translate: { y: 5 }, rotate: 4 }], [0.55, { translate: { y: 8 }, rotate: 6 }], [0.8, { translate: { y: 3 }, rotate: 2 }], [1, { translate: { y: 5 }, rotate: 3 }]]);
      set('fin-left', [[0, {}], [0.3, { rotate: -12 }], [0.55, { rotate: -20 }], [0.8, { rotate: -10 }], [1, { rotate: -16 }]]);
      set('fin-right', [[0, {}], [0.3, { rotate: 12 }], [0.55, { rotate: 20 }], [0.8, { rotate: 10 }], [1, { rotate: 16 }]]);
      set('tail', [[0, {}], [0.3, { rotate: -12 }], [0.55, { rotate: -24 }], [0.8, { rotate: -8 }], [1, { rotate: -18 }]]);
      set(feet, [[0, {}], [0.55, { translate: { y: 3 } }], [1, { translate: { y: 1 } }]]);
      set('shadow', [[0, {}], [0.55, { scale: { x: 1.08, y: 1.04 }, opacity: 0.85 }], [1, { scale: { x: 1.05, y: 1.02 }, opacity: 0.88 }]]);
    }
    if (phase === 'casting' && petId === 'tuan-yi-zai') {
      // 左右展翼：双翼对称「外展-回收-再外展」预备节拍，本体随展翼上浮
      set('wing-left', [[0, {}], [0.28, { rotate: -22, scale: { x: 1.06, y: 1.06 } }], [0.55, { rotate: -10, scale: { x: 1, y: 1 } }], [0.78, { rotate: -27, scale: { x: 1.09, y: 1.09 } }], [1, { rotate: -19, scale: { x: 1.04, y: 1.04 } }]]);
      set('wing-right', [[0, {}], [0.28, { rotate: 22, scale: { x: 1.06, y: 1.06 } }], [0.55, { rotate: 10, scale: { x: 1, y: 1 } }], [0.78, { rotate: 27, scale: { x: 1.09, y: 1.09 } }], [1, { rotate: 19, scale: { x: 1.04, y: 1.04 } }]]);
      set('body', [[0, {}], [0.28, { translate: { y: -6 } }], [0.55, { translate: { y: -2 } }], [0.78, { translate: { y: -10 } }], [1, { translate: { y: -7 } }]]);
      set('head', [[0, {}], [0.28, { rotate: -3 }], [0.55, { rotate: 2 }], [0.78, { rotate: -4 }], [1, { rotate: -2 }]]);
      set(feet, [[0, {}], [0.28, { translate: { y: -3 } }], [0.55, { translate: { y: -1 } }], [0.78, { translate: { y: -5 } }], [1, { translate: { y: -4 } }]]);
      set('shadow', [[0, {}], [0.28, { scale: { x: 0.9, y: 0.9 }, opacity: 0.8 }], [0.55, { scale: { x: 0.96, y: 0.96 }, opacity: 0.9 }], [0.78, { scale: { x: 0.82, y: 0.82 }, opacity: 0.7 }], [1, { scale: { x: 0.88, y: 0.88 }, opacity: 0.78 }]]);
    }
    if (phase === 'active' && petId === 'pu-tong') {
      set(body, [[0, {}], [0.45, { translate: { y: -9 }, rotate: 3, scale: { x: 1.02, y: 0.98 } }], [1, { translate: { y: -5 }, rotate: 2 }]]);
      set(head, [[0, {}], [0.45, { translate: { y: -11 }, rotate: 6 }], [1, { translate: { y: -6 }, rotate: 4 }]]);
      set('ear-left', [[0, {}], [0.5, { rotate: -13 }], [1, { rotate: -8 }]]);
      set('ear-right', [[0, {}], [0.5, { rotate: 13 }], [1, { rotate: 8 }]]);
      set('tail', [[0, {}], [0.35, { rotate: 17 }], [0.7, { rotate: -8 }], [1, { rotate: 9 }]]);
      set(feet, [[0, {}], [0.5, { translate: { y: -7 } }], [1, { translate: { y: -3 } }]]);
      set('shadow', [[0, {}], [1, { scale: { x: 0.88, y: 0.88 }, opacity: 0.78 }]]);
    }
    if (phase === 'active' && petId === 'dou-hao-wei') {
      // 0→0.24 前视图蓄力起跳并交叉淡化到侧身；0.24 之后连续侧身踏步（≥6 个显著节拍）、
      // 左右摆尾、头/脚/鳍/阴影随每次腾身-落地联动，末段落地收势。
      set(frontIds, [[0, {}], [0.12, { translate: { y: -5 } }], [0.24, { opacity: 0 }], [1, { opacity: 0 }]]);
      set(pose('pose-side-'), [[0, {}], [0.24, { opacity: 1 }], [1, { opacity: 1 }]]);
      set('pose-side-body', [
        [0, { translate: { y: 4 } }],
        [0.24, { translate: { x: 2, y: -4 }, opacity: 1 }],
        [0.3, { translate: { x: 8, y: -13 }, rotate: 2, opacity: 1 }],
        [0.38, { translate: { x: 13, y: 3 }, rotate: -1, scale: { x: 1.03, y: 0.97 }, opacity: 1 }],
        [0.46, { translate: { x: 17, y: -2 }, opacity: 1 }],
        [0.54, { translate: { x: 23, y: -15 }, rotate: -2, opacity: 1 }],
        [0.62, { translate: { x: 28, y: 4 }, rotate: 1, scale: { x: 1.04, y: 0.96 }, opacity: 1 }],
        [0.7, { translate: { x: 31, y: -1 }, opacity: 1 }],
        [0.78, { translate: { x: 36, y: -17 }, rotate: 3, opacity: 1 }],
        [0.88, { translate: { x: 40, y: 5 }, scale: { x: 1.05, y: 0.95 }, opacity: 1 }],
        [1, { translate: { x: 38, y: 2 }, opacity: 1 }],
      ]);
      set('pose-side-tail', [
        [0, {}],
        [0.24, { rotate: -12, opacity: 1 }],
        [0.31, { rotate: 16, opacity: 1 }],
        [0.38, { rotate: -7, opacity: 1 }],
        [0.46, { rotate: 17, opacity: 1 }],
        [0.54, { rotate: -13, opacity: 1 }],
        [0.62, { rotate: 18, opacity: 1 }],
        [0.7, { rotate: -14, opacity: 1 }],
        [0.78, { rotate: 12, opacity: 1 }],
        [0.86, { rotate: -11, opacity: 1 }],
        [0.93, { rotate: 3, opacity: 1 }],
        [1, { rotate: -7, opacity: 1 }],
      ]);
      set('pose-side-head', [
        [0, {}],
        [0.24, { translate: { y: -3 }, rotate: 3, opacity: 1 }],
        [0.37, { translate: { y: -8 }, rotate: 6, opacity: 1 }],
        [0.52, { translate: { y: 2 }, rotate: 0, opacity: 1 }],
        [0.67, { translate: { y: -7 }, rotate: 5, opacity: 1 }],
        [0.82, { translate: { y: 2 }, rotate: 0, opacity: 1 }],
        [1, { translate: { y: -2 }, rotate: 2, opacity: 1 }],
      ]);
      set('pose-side-fins', [
        [0, {}],
        [0.24, { rotate: 6, opacity: 1 }],
        [0.36, { rotate: -13, opacity: 1 }],
        [0.44, { rotate: 10, opacity: 1 }],
        [0.52, { rotate: -12, opacity: 1 }],
        [0.62, { rotate: 11, opacity: 1 }],
        [0.72, { rotate: -13, opacity: 1 }],
        [0.82, { rotate: 16, opacity: 1 }],
        [0.92, { rotate: -10, opacity: 1 }],
        [1, { rotate: -4, opacity: 1 }],
      ]);
      set('pose-side-feet', [
        [0, {}],
        [0.24, { translate: { x: 3 }, opacity: 1 }],
        [0.3, { translate: { x: 8, y: -4 }, opacity: 1 }],
        [0.38, { translate: { x: 13, y: 2 }, opacity: 1 }],
        [0.46, { translate: { x: 18, y: -1 }, opacity: 1 }],
        [0.54, { translate: { x: 24, y: -5 }, opacity: 1 }],
        [0.62, { translate: { x: 28, y: 3 }, opacity: 1 }],
        [0.7, { translate: { x: 31, y: -1 }, opacity: 1 }],
        [0.78, { translate: { x: 36, y: -6 }, opacity: 1 }],
        [0.88, { translate: { x: 41, y: 4 }, opacity: 1 }],
        [1, { translate: { x: 38, y: 1 }, opacity: 1 }],
      ]);
      set('pose-side-shadow', [
        [0, {}],
        [0.24, { translate: { x: 2 }, scale: { x: 0.96, y: 0.96 }, opacity: 0.85 }],
        [0.3, { translate: { x: 7 }, scale: { x: 0.86, y: 0.9 }, opacity: 0.6 }],
        [0.38, { translate: { x: 12 }, scale: { x: 1.06, y: 1 }, opacity: 0.9 }],
        [0.46, { translate: { x: 17 }, scale: { x: 0.97, y: 0.97 }, opacity: 0.8 }],
        [0.54, { translate: { x: 22 }, scale: { x: 0.84, y: 0.88 }, opacity: 0.55 }],
        [0.62, { translate: { x: 27 }, scale: { x: 1.07, y: 1 }, opacity: 0.92 }],
        [0.7, { translate: { x: 31 }, scale: { x: 0.96, y: 0.96 }, opacity: 0.8 }],
        [0.78, { translate: { x: 36 }, scale: { x: 0.83, y: 0.87 }, opacity: 0.5 }],
        [0.88, { translate: { x: 41 }, scale: { x: 1.08, y: 1 }, opacity: 0.95 }],
        [1, { translate: { x: 38 }, scale: { x: 1.02, y: 0.98 }, opacity: 0.8 }],
      ]);
    }
    if (phase === 'active' && petId === 'tuan-yi-zai') {
      // 0→0.32 双翼外拍后收拢合环；合环后左右翼交替脉动、环姿呼吸缩放、
      // 本体（身/头/足）持续浮动，末段环体整体展开上抬，不再恒定保持到结束。
      set('wing-left', [[0, {}], [0.12, { rotate: -12, scale: { x: 1.08, y: 1.08 } }], [0.32, { opacity: 0 }], [1, { opacity: 0 }]]);
      set('wing-right', [[0, {}], [0.12, { rotate: 12, scale: { x: 1.08, y: 1.08 } }], [0.32, { opacity: 0 }], [1, { opacity: 0 }]]);
      set('pose-ring-wing-left', [
        [0, { scale: { x: 0.86, y: 0.86 } }],
        [0.32, { opacity: 1, scale: { x: 1, y: 1 } }],
        [0.42, { opacity: 1, translate: { x: -5, y: -3 }, rotate: -5, scale: { x: 1.07, y: 1.07 } }],
        [0.52, { opacity: 1, translate: { x: -3, y: -1 }, scale: { x: 1.02, y: 1.02 } }],
        [0.62, { opacity: 1, translate: { x: -8, y: -3 }, rotate: -6, scale: { x: 1.08, y: 1.08 } }],
        [0.72, { opacity: 1, translate: { x: -5, y: -1 }, scale: { x: 1.02, y: 1.02 } }],
        [0.82, { opacity: 1, translate: { x: -11, y: -3 }, rotate: -5, scale: { x: 1.06, y: 1.06 } }],
        [0.92, { opacity: 1, translate: { x: -7, y: -2 }, scale: { x: 1.03, y: 1.03 } }],
        [1, { opacity: 1, translate: { x: -10, y: -5 }, rotate: -4, scale: { x: 1.13, y: 1.13 } }],
      ]);
      set('pose-ring-wing-right', [
        [0, { scale: { x: 0.86, y: 0.86 } }],
        [0.32, { opacity: 1, scale: { x: 1, y: 1 } }],
        [0.42, { opacity: 1, translate: { x: 3, y: -1 }, scale: { x: 1.02, y: 1.02 } }],
        [0.52, { opacity: 1, translate: { x: 6, y: -3 }, rotate: 5, scale: { x: 1.07, y: 1.07 } }],
        [0.62, { opacity: 1, translate: { x: 5, y: -1.5 }, scale: { x: 1.02, y: 1.02 } }],
        [0.72, { opacity: 1, translate: { x: 8, y: -3 }, rotate: 6, scale: { x: 1.08, y: 1.08 } }],
        [0.82, { opacity: 1, translate: { x: 7, y: -2 }, scale: { x: 1.02, y: 1.02 } }],
        [0.92, { opacity: 1, translate: { x: 9, y: -3 }, rotate: 4, scale: { x: 1.05, y: 1.05 } }],
        [1, { opacity: 1, translate: { x: 10, y: -5 }, rotate: 4, scale: { x: 1.13, y: 1.13 } }],
      ]);
      const ringFloat = (y, s) => ({ translate: { x: 1.5, y }, scale: { x: s, y: s } });
      set(['body', 'head', 'expression-joy'], [
        [0, {}],
        [0.32, ringFloat(79.5, 0.48)],
        [0.47, ringFloat(74, 0.465)],
        [0.62, ringFloat(79, 0.478)],
        [0.77, ringFloat(73.5, 0.462)],
        [0.92, ringFloat(78, 0.475)],
        [1, ringFloat(71.5, 0.45)],
      ]);
      set('foot-left', [
        [0, {}],
        [0.32, { translate: { x: -21.9, y: 155.94 }, scale: { x: 0.48, y: 0.48 } }],
        [0.47, { translate: { x: -21.5, y: 149 }, scale: { x: 0.465, y: 0.465 } }],
        [0.62, { translate: { x: -21.2, y: 155 }, scale: { x: 0.478, y: 0.478 } }],
        [0.77, { translate: { x: -20.8, y: 148 }, scale: { x: 0.462, y: 0.462 } }],
        [0.92, { translate: { x: -20.4, y: 154 }, scale: { x: 0.475, y: 0.475 } }],
        [1, { translate: { x: -20, y: 147 }, scale: { x: 0.45, y: 0.45 } }],
      ]);
      set('foot-right', [
        [0, {}],
        [0.32, { translate: { x: 27.5, y: 155.94 }, scale: { x: 0.48, y: 0.48 } }],
        [0.47, { translate: { x: 27.1, y: 149 }, scale: { x: 0.465, y: 0.465 } }],
        [0.62, { translate: { x: 26.8, y: 155 }, scale: { x: 0.478, y: 0.478 } }],
        [0.77, { translate: { x: 26.4, y: 148 }, scale: { x: 0.462, y: 0.462 } }],
        [0.92, { translate: { x: 26, y: 154 }, scale: { x: 0.475, y: 0.475 } }],
        [1, { translate: { x: 25.5, y: 147 }, scale: { x: 0.45, y: 0.45 } }],
      ]);
      set('shadow', [
        [0, {}],
        [0.32, { translate: { y: 64 }, scale: { x: 0.7, y: 0.7 }, opacity: 0.7 }],
        [0.47, { translate: { y: 58 }, scale: { x: 0.6, y: 0.6 }, opacity: 0.5 }],
        [0.62, { translate: { y: 66 }, scale: { x: 0.76, y: 0.76 }, opacity: 0.82 }],
        [0.77, { translate: { y: 57 }, scale: { x: 0.58, y: 0.58 }, opacity: 0.46 }],
        [0.92, { translate: { y: 64.5 }, scale: { x: 0.72, y: 0.72 }, opacity: 0.76 }],
        [1, { translate: { y: 54 }, scale: { x: 0.55, y: 0.55 }, opacity: 0.42 }],
      ]);
    }
    if (phase === 'resolve' && petId === 'dou-hao-wei') {
      // 开心回落：侧身姿势从 active 终态位退场，前视图带着落地弹跳、
      // 开心摆尾/鳍片扇动与开心表情回落归位
      set(frontIds, [[0, { opacity: 0 }], [0.3, { opacity: 1 }], [0.68, { opacity: 1 }], [1, {}]]);
      set(pose('pose-side-'), [[0, { opacity: 1 }], [0.3, { opacity: 0 }], [1, { opacity: 0 }]]);
      set('pose-side-body', [[0, { translate: { x: 38, y: 2 }, opacity: 1 }], [0.3, { translate: { x: 6 }, opacity: 0 }], [1, { opacity: 0 }]]);
      set('pose-side-shadow', [[0, { translate: { x: 38 }, scale: { x: 1.02, y: 0.98 }, opacity: 0.8 }], [0.3, { translate: { x: 4 }, opacity: 0 }], [1, { opacity: 0 }]]);
      set('pose-side-tail', [[0, { rotate: -7, opacity: 1 }], [0.3, { opacity: 0 }], [1, { opacity: 0 }]]);
      set('pose-side-head', [[0, { rotate: 2, opacity: 1 }], [0.3, { opacity: 0 }], [1, { opacity: 0 }]]);
      set('pose-side-fins', [[0, { rotate: -4, opacity: 1 }], [0.3, { opacity: 0 }], [1, { opacity: 0 }]]);
      set('pose-side-feet', [[0, { translate: { x: 38, y: 1 }, opacity: 1 }], [0.3, { translate: { x: 4 }, opacity: 0 }], [1, { opacity: 0 }]]);
      set('body', [[0, { opacity: 0, translate: { y: 3 } }], [0.3, { opacity: 1, translate: { y: 6 }, scale: { x: 1.04, y: 0.96 } }], [0.45, { opacity: 1, translate: { y: -9 }, scale: { x: 1.01, y: 0.99 } }], [0.62, { opacity: 1, translate: { y: 3 }, scale: { x: 1.03, y: 0.97 } }], [0.8, { opacity: 1, translate: { y: -4 } }], [1, {}]]);
      set('head', [[0, { opacity: 0 }], [0.3, { opacity: 1, translate: { y: 4 }, rotate: 3 }], [0.45, { opacity: 1, translate: { y: -7 }, rotate: -3 }], [0.6, { opacity: 1, translate: { y: 2 }, rotate: 2 }], [0.72, { opacity: 0 }], [1, { opacity: 0 }]]);
      set('expression-joy', [[0, { opacity: 0 }], [0.45, { opacity: 0 }], [0.62, { opacity: 1 }], [1, { opacity: 1 }]]);
      set('tail', [[0, { opacity: 0 }], [0.3, { opacity: 1, rotate: -10 }], [0.45, { opacity: 1, rotate: 12 }], [0.6, { opacity: 1, rotate: -8 }], [0.75, { opacity: 1, rotate: 10 }], [0.88, { opacity: 1, rotate: -4 }], [1, {}]]);
      set('fin-left', [[0, { opacity: 0 }], [0.3, { opacity: 1, rotate: -9 }], [0.45, { opacity: 1, rotate: 10 }], [0.6, { opacity: 1, rotate: -7 }], [0.75, { opacity: 1, rotate: 8 }], [0.88, { opacity: 1, rotate: -3 }], [1, {}]]);
      set('fin-right', [[0, { opacity: 0 }], [0.3, { opacity: 1, rotate: 9 }], [0.45, { opacity: 1, rotate: -10 }], [0.6, { opacity: 1, rotate: 7 }], [0.75, { opacity: 1, rotate: -8 }], [0.88, { opacity: 1, rotate: 3 }], [1, {}]]);
      set(feet, [[0, { opacity: 0 }], [0.3, { opacity: 1 }], [0.45, { opacity: 1, translate: { y: -4 } }], [0.62, { opacity: 1, translate: { y: 2 } }], [1, {}]]);
      set('shadow', [[0, { opacity: 0 }], [0.3, { opacity: 1, scale: { x: 1.05, y: 1 } }], [0.45, { opacity: 1, scale: { x: 0.88, y: 0.92 } }], [0.62, { opacity: 1, scale: { x: 1.06, y: 1 } }], [1, {}]]);
    }
    if (phase === 'resolve' && petId === 'tuan-yi-zai') {
      // 合环退场：环翼从展开终态淡出，双翼重新展开并开心扇动，
      // 本体弹跳回落归位，末段露出开心表情
      const ringStart = { translate: { x: 1.5, y: 71.5 }, scale: { x: 0.45, y: 0.45 } };
      const ringMid = { translate: { x: 1.5, y: 79.5 }, scale: { x: 0.48, y: 0.48 } };
      set('pose-ring-wing-left', [[0, { opacity: 1, translate: { x: -10, y: -5 }, rotate: -4, scale: { x: 1.13, y: 1.13 } }], [0.35, { opacity: 0 }], [1, { opacity: 0 }]]);
      set('pose-ring-wing-right', [[0, { opacity: 1, translate: { x: 10, y: -5 }, rotate: 4, scale: { x: 1.13, y: 1.13 } }], [0.35, { opacity: 0 }], [1, { opacity: 0 }]]);
      set('wing-left', [[0, { opacity: 0 }], [0.3, { opacity: 1, rotate: -20, scale: { x: 1.07, y: 1.07 } }], [0.5, { opacity: 1, rotate: -8, scale: { x: 1.02, y: 1.02 } }], [0.68, { opacity: 1, rotate: -15 }], [0.85, { opacity: 1, rotate: -9 }], [1, { opacity: 1, rotate: -13 }]]);
      set('wing-right', [[0, { opacity: 0 }], [0.3, { opacity: 1, rotate: 20, scale: { x: 1.07, y: 1.07 } }], [0.5, { opacity: 1, rotate: 8, scale: { x: 1.02, y: 1.02 } }], [0.68, { opacity: 1, rotate: 15 }], [0.85, { opacity: 1, rotate: 9 }], [1, { opacity: 1, rotate: 13 }]]);
      set('body', [[0, ringStart], [0.3, ringMid], [0.5, { translate: { y: -6 }, scale: { x: 1.02, y: 0.98 } }], [0.65, { translate: { y: 2 }, scale: { x: 0.99, y: 1.01 } }], [0.85, { translate: { y: -3 } }], [1, {}]]);
      set('head', [[0, { ...ringStart, opacity: 1 }], [0.3, { ...ringMid, opacity: 1 }], [0.5, { translate: { y: -6 }, scale: { x: 1.02, y: 0.98 }, opacity: 1 }], [0.62, { opacity: 0 }], [1, { opacity: 0 }]]);
      set('expression-joy', [[0, { ...ringStart, opacity: 0 }], [0.3, { ...ringMid, opacity: 0 }], [0.55, { opacity: 0 }], [0.65, { opacity: 1 }], [1, { opacity: 1 }]]);
      set('foot-left', [[0, { translate: { x: -20, y: 147 }, scale: { x: 0.45, y: 0.45 } }], [0.3, { translate: { x: -21.9, y: 155.94 }, scale: { x: 0.48, y: 0.48 } }], [0.55, {}], [0.7, { translate: { y: 3 } }], [1, {}]]);
      set('foot-right', [[0, { translate: { x: 25.5, y: 147 }, scale: { x: 0.45, y: 0.45 } }], [0.3, { translate: { x: 27.5, y: 155.94 }, scale: { x: 0.48, y: 0.48 } }], [0.55, {}], [0.7, { translate: { y: 3 } }], [1, {}]]);
      set('shadow', [[0, { translate: { y: 54 }, scale: { x: 0.55, y: 0.55 }, opacity: 0.42 }], [0.3, { translate: { y: 64 }, scale: { x: 0.7, y: 0.7 }, opacity: 0.7 }], [0.5, { translate: { y: 68 }, scale: { x: 0.85, y: 0.85 }, opacity: 0.85 }], [0.65, { scale: { x: 1.05, y: 1 }, opacity: 0.9 }], [1, {}]]);
    }
    if (phase === 'resolve' && petId === 'pu-tong') {
      set('head', [[0, { opacity: 1 }], [0.6, { opacity: 0 }], [1, { opacity: 0 }]]);
      set('expression-joy', [[0, { opacity: 0 }], [0.6, { opacity: 1 }], [1, { opacity: 1 }]]);
      set(body, [[0, { translate: { y: -5 } }], [0.55, { translate: { y: -10 }, scale: { x: 1.03, y: 0.97 } }], [1, {}]]);
      set(['ear-left', 'ear-right'], [[0, {}], [0.55, { rotate: 9 }], [1, {}]]);
      set('ear-left', [[0, {}], [0.55, { rotate: -9 }], [1, {}]]);
      set('tail', [[0, { rotate: 8 }], [0.55, { rotate: -10 }], [1, {}]]);
    }
    return { petId, phase, durationMs: spec.durationMs, loop: spec.loop, easing: spec.easing, tracks };
  }
  function sampleTrack(track, timeMs) {
    const frames = track.keyframes;
    const time = clamp(Number.isFinite(timeMs) ? timeMs : 0, 0, track.durationMs);
    if (time <= frames[0].timeMs) return patched(baseState({ initialOpacity: 1 }), frames[0].state);
    let right = 1;
    while (right < frames.length && frames[right].timeMs < time) right += 1;
    if (right >= frames.length) return patched(baseState({ initialOpacity: 1 }), frames[frames.length - 1].state);
    const b = frames[right];
    if (time === b.timeMs) return patched(baseState({ initialOpacity: 1 }), b.state);
    const a = frames[right - 1];
    const linear = clamp((time - a.timeMs) / (b.timeMs - a.timeMs || 1), 0, 1);
    const easing = EASINGS[b.easing || track.easing] || EASINGS.linear;
    const t = easing(linear);
    return {
      translate: { x: mix(a.state.translate.x, b.state.translate.x, t), y: mix(a.state.translate.y, b.state.translate.y, t) },
      rotate: mix(a.state.rotate, b.state.rotate, t),
      scale: { x: mix(a.state.scale.x, b.state.scale.x, t), y: mix(a.state.scale.y, b.state.scale.y, t) },
      opacity: clamp(mix(a.state.opacity, b.state.opacity, t), 0, 1),
    };
  }
  function sampleTimeline(timeline, timeMs, options) {
    const reducedMotion = Boolean(options && options.reducedMotion);
    const duration = timeline.durationMs;
    let time = reducedMotion ? duration : clamp(Number.isFinite(timeMs) ? timeMs : 0, 0, duration);
    if (!reducedMotion && timeline.loop && duration > 0) time %= duration;
    const parts = {};
    for (const [id, track] of Object.entries(timeline.tracks)) parts[id] = sampleTrack(track, time);
    return { petId: timeline.petId, phase: timeline.phase, durationMs: duration,
      timeMs: time, progress: duration ? time / duration : 1, reducedMotion, parts };
  }
  function sampleMotion(manifest, petId, phase, timeMs, options) {
    return sampleTimeline(buildTimeline(manifest, petId, phase), timeMs, options);
  }
  return { PHASES, EASINGS, buildTimeline, sampleTrack, sampleTimeline, sampleMotion };
}));

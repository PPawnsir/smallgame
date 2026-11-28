// 卡片翻面程序时间轴与状态视觉规范（design/canvas-assets/cards）。
//
// 本文件是纯函数运动库，无 DOM / Canvas / IO 依赖，可直接被 node --test 单测。
// 加载方式（UMD 风格，双端可用）：
//   - 浏览器 classic <script>：挂到 window.CardMotion（preview.html 离线预览用）；
//   - Node CJS require：module.exports；
//   - Node ESM 动态副作用导入后读 globalThis.CardMotion（generate.mjs / cards.test.mjs 用）。
//
// 语义字段与生产 SceneFrame（miniprogram/components/canvas-stage，CardViewModel）一一对应：
//   faceUp  -> CardViewModel.faceUp     candidate -> CardViewModel.candidate
//   precise -> CardViewModel.precise    matched   -> CardViewModel.matched
//   mismatch-> CardViewModel.mismatch
// 状态是独立语义覆盖层（ring 样式 / 图形符号 / 文字标签 / 动画各不相同），
// 不允许只靠颜色区分（无障碍：色觉障碍下仍可辨别）。

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.CardMotion = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // 色值来源：design/ui-prototype/design-tokens.json（color.cardFront / cardBackTop /
  // cardBackBottom / selected / matched / mismatch）。此处内联为常量，
  // cards.test.mjs 与 JSON 交叉锁定，防止漂移。
  var TOKENS = {
    cardFront: '#FFF9EC',
    cardBackTop: '#527D88',
    cardBackBottom: '#345765',
    selected: '#F2B85B',
    matched: '#57AA7C',
    mismatch: '#D88C7D',
  };

  // SceneFrame（CardViewModel）字段名对应表：状态键即生产 VM 字段名。
  var SCENE_FRAME_FIELDS = {
    faceUp: 'CardViewModel.faceUp',
    candidate: 'CardViewModel.candidate',
    precise: 'CardViewModel.precise',
    matched: 'CardViewModel.matched',
    mismatch: 'CardViewModel.mismatch',
  };

  // 翻面时间轴常量：横向缩放 |cos(pi*p)|，中点（p=0.5）宽度为 0 并换面。
  var FLIP = {
    durationMs: 520,
    easing: 'easeInOutCubic',
    midpointSwapFraction: 0.5,
    scaleX: 'abs(cos(pi * ease(progress)))',
    scaleY: '1 - 0.08 * sin(pi * ease(progress))',
    brightness: '0.62 + 0.38 * abs(cos(pi * ease(progress)))',
    reducedMotion: {
      durationMs: 0,
      faceSwap: 'immediate',
      scale: 1,
      brightness: 1,
    },
  };

  var FACES = ['back', 'front'];

  function clamp01(v) {
    if (!Number.isFinite(v)) return 0;
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  /** easeInOutCubic：与 FLIP.easing 声明一致的唯一内置缓动。 */
  function easeInOutCubic(p) {
    var t = clamp01(p);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  /**
   * 翻面姿势（纯函数，全部由时间推导）。
   * options: { elapsedMs, durationMs?, startFace?, reducedMotion? }
   * 返回：{
   *   elapsedMs, duration, progress(线性 0..1), eased,
   *   face 'back'|'front', faceUp(= face==='front'),
   *   scaleX(>=0), scaleY, brightness(0..1], faceSwapCount(0|1),
   *   reducedMotion
   * }
   * 中点换面规则：线性 progress >= 0.5 即换为目标面，且整个过程恰好换一次；
   * reducedMotion=true 时立即换面、无缩放/明暗动画。
   */
  function flipPose(options) {
    var o = options || {};
    var duration = Number.isFinite(o.durationMs) && o.durationMs > 0 ? o.durationMs : FLIP.durationMs;
    var startFace = o.startFace === 'front' ? 'front' : 'back';
    var reduced = o.reducedMotion === true;
    var elapsed = Number.isFinite(o.elapsedMs) ? Math.max(0, o.elapsedMs) : 0;
    var progress = clamp01(elapsed / duration);
    var eased = easeInOutCubic(progress);
    var swapAt = FLIP.midpointSwapFraction;
    // 中点换面：线性 progress >= 0.5 才换；reducedMotion 则 elapsed>=0 立即换到目标面。
    var swapped = reduced ? true : progress >= swapAt;
    var face = swapped ? (startFace === 'back' ? 'front' : 'back') : startFace;
    var faceSwapCount = swapped ? 1 : 0;
    if (reduced) {
      return {
        elapsedMs: elapsed,
        duration: duration,
        progress: progress,
        eased: eased,
        face: face,
        faceUp: face === 'front',
        scaleX: 1,
        scaleY: 1,
        brightness: 1,
        faceSwapCount: faceSwapCount,
        reducedMotion: true,
      };
    }
    var scaleX = Math.abs(Math.cos(Math.PI * eased));
    var scaleY = 1 - 0.08 * Math.sin(Math.PI * eased);
    var brightness = 0.62 + 0.38 * Math.abs(Math.cos(Math.PI * eased));
    return {
      elapsedMs: elapsed,
      duration: duration,
      progress: progress,
      eased: eased,
      face: face,
      faceUp: face === 'front',
      scaleX: scaleX,
      scaleY: scaleY,
      brightness: brightness,
      faceSwapCount: faceSwapCount,
      reducedMotion: false,
    };
  }

  // 四类独立语义状态覆盖层（键 = CardViewModel 字段名）。
  // 每态必含：ring 样式（形状差异）+ 图形符号 glyph + 文字标签 label + 动画（时间驱动），
  // 颜色仅是辅助维度；facePolicy 决定覆盖层叠在哪一面。
  var STATE_CONFIG = {
    candidate: {
      key: 'candidate',
      sceneFrameField: SCENE_FRAME_FIELDS.candidate,
      label: '候选',
      glyph: '◎',
      ringColor: TOKENS.cardFront,
      ringStyle: 'corner-brackets-dashed',
      ringWidth: 3,
      facePolicy: 'back',
      animation: { kind: 'breath', periodMs: 2400 },
      note: '蒲瞳候选区域：保持背面，奶油色虚线角括域 + 双圈徽标呼吸光。',
    },
    precise: {
      key: 'precise',
      sceneFrameField: SCENE_FRAME_FIELDS.precise,
      label: '精准一对',
      glyph: '✥',
      ringColor: TOKENS.selected,
      ringStyle: 'double-ring',
      ringWidth: 3,
      facePolicy: 'front',
      animation: { kind: 'pulse', periodMs: 1200 },
      note: '团翼仔精准揭示：金色双环脉冲 + 星芒符号。',
    },
    matched: {
      key: 'matched',
      sceneFrameField: SCENE_FRAME_FIELDS.matched,
      label: '已配对',
      glyph: '✓',
      ringColor: TOKENS.matched,
      ringStyle: 'solid-ring-badge',
      ringWidth: 4,
      facePolicy: 'front',
      animation: { kind: 'pop', durationMs: 480 },
      note: '配对成功：薄荷实环 + 圆章勾选 + 弹性回落。',
    },
    mismatch: {
      key: 'mismatch',
      sceneFrameField: SCENE_FRAME_FIELDS.mismatch,
      label: '失配',
      glyph: '✕',
      ringColor: TOKENS.mismatch,
      ringStyle: 'solid-ring-cross',
      ringWidth: 4,
      facePolicy: 'front',
      animation: { kind: 'shake', durationMs: 520 },
      note: '失配反馈：陶土实环 + 叉号 + 衰减横向抖动（不翻回，翻回由 flipPose 反向负责）。',
    },
  };
  var STATE_KEYS = ['candidate', 'precise', 'matched', 'mismatch'];

  function breath(t, periodMs) {
    var phase = (t % periodMs) / periodMs;
    return 0.5 + 0.5 * Math.sin(2 * Math.PI * phase);
  }

  /**
   * 状态覆盖层姿势（纯函数，动画量由 elapsedMs 推导）。
   * stateKey: 'candidate' | 'precise' | 'matched' | 'mismatch'
   * options: { elapsedMs?, reducedMotion? }
   * 返回叠加在卡片之上的覆盖层参数；reducedMotion 时全部静态终值。
   */
  function statePose(stateKey, options) {
    var cfg = STATE_CONFIG[stateKey];
    if (!cfg) return null;
    var o = options || {};
    var reduced = o.reducedMotion === true;
    var t = Number.isFinite(o.elapsedMs) ? Math.max(0, o.elapsedMs) : 0;
    var glowAlpha = 0.22;
    var offsetX = 0;
    var scale = 1;
    var brightness = 1;
    if (!reduced) {
      var anim = cfg.animation;
      if (anim.kind === 'breath') {
        var phaseB = breath(t, anim.periodMs);
        glowAlpha = 0.14 + 0.16 * phaseB;
      } else if (anim.kind === 'pulse') {
        var phaseP = breath(t, anim.periodMs);
        glowAlpha = 0.3 + 0.24 * phaseP;
        scale = 1 + 0.016 * phaseP;
      } else if (anim.kind === 'pop') {
        var p = clamp01(t / anim.durationMs);
        var decay = Math.exp(-t / 260);
        scale = 1 + 0.08 * decay * Math.cos(t / 90) * (1 - 0.4 * p);
        brightness = 1 + 0.05 * decay;
        glowAlpha = 0.3 + 0.2 * (1 - p);
      } else if (anim.kind === 'shake') {
        var q = clamp01(t / anim.durationMs);
        offsetX = Math.sin(t / 26) * 6 * Math.exp(-t / 210) * (1 - 0.3 * q);
        brightness = 0.94 + 0.06 * q;
        glowAlpha = 0.26 + 0.1 * (1 - q);
      }
    } else {
      glowAlpha = 0.25;
    }
    return {
      state: stateKey,
      label: cfg.label,
      glyph: cfg.glyph,
      note: cfg.note,
      ringColor: cfg.ringColor,
      ringStyle: cfg.ringStyle,
      ringWidth: cfg.ringWidth,
      facePolicy: cfg.facePolicy,
      animation: cfg.animation,
      glowAlpha: clamp01(glowAlpha),
      offsetX: reduced ? 0 : offsetX,
      scale: reduced ? 1 : scale,
      brightness: reduced ? 1 : brightness,
      reducedMotion: reduced,
      elapsedMs: t,
    };
  }

  return {
    TOKENS: TOKENS,
    FLIP: FLIP,
    FACES: FACES,
    STATE_KEYS: STATE_KEYS,
    STATE_CONFIG: STATE_CONFIG,
    SCENE_FRAME_FIELDS: SCENE_FRAME_FIELDS,
    easeInOutCubic: easeInOutCubic,
    flipPose: flipPose,
    statePose: statePose,
  };
});

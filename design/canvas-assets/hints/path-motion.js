// 棋盘提示统一路径/粒子时间轴 —— 固定种子纯函数库（UMD：Node CJS + 浏览器经典脚本）
//
// 契约（见 design 决策 n-mwq0le9u4xw7 与任务 task-mwq0m0ta-3）：
//   - 只消费显式输入：candidateIds / direction+footprintCount / revealedIds。
//     不推导答案、不接游戏规则、不读棋盘状态；缺显式输入一律抛错。
//   - 藤蔓生长、连接、粒子运动全部程序化（贝塞尔路径采样 + 时间轴插值），
//     不做任何序列帧；图集（sprites.png/svg）只承载静态语义帧。
//   - 统一 duration / easing / resolve 阶段：
//       casting 260ms → active 800ms → resolve 140ms，总时长 1200ms。
//   - 减少动态（reducedMotion）直接返回终态静态语义帧：
//       候选=叶印、方向=八向箭头+指定数量脚印、精准=双目标光环/连接。
//   - 几何复用 motion-assets/putong 的 VINE_CTRL 藤蔓中心线与 CARD_CORE
//     卡心留空比例，保证候选演出永不遮住卡心与文字安全区。
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  else { root.PathMotion = api; }
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  // ---------- 时间轴契约 ----------
  var HINT_DURATION_MS = 1200;
  var HINT_CASTING_MS = 260;
  var HINT_RESOLVE_MS = 140;
  var HINT_ACTIVE_MS = HINT_DURATION_MS - HINT_CASTING_MS - HINT_RESOLVE_MS;
  var HINT_PHASES = ['casting', 'active', 'resolve'];

  function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }

  function easeOutCubic(x) {
    var t = clamp(x, 0, 1);
    return 1 - Math.pow(1 - t, 3);
  }
  function easeInOutQuad(x) {
    var t = clamp(x, 0, 1);
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  /**
   * 时间轴相位：casting(蓄力) → active(展开) → resolve(收尾/终态)。
   * 返回 { phase, t, phaseProgress, rawProgress, motionProgress, resolveProgress, done }。
   * motionProgress：运动插值主轴（casting=0，active 内 easeOutCubic 0→1，resolve 及以后=1）。
   * resolveProgress：收尾轴（resolve 前=0，resolve 内 easeOutCubic 0→1，done=1）。
   */
  function hintPhaseAt(tMs) {
    var t = clamp(Number(tMs) || 0, 0, HINT_DURATION_MS);
    var phase, start, end;
    if (t < HINT_CASTING_MS) { phase = 'casting'; start = 0; end = HINT_CASTING_MS; }
    else if (t < HINT_CASTING_MS + HINT_ACTIVE_MS) { phase = 'active'; start = HINT_CASTING_MS; end = HINT_CASTING_MS + HINT_ACTIVE_MS; }
    else { phase = 'resolve'; start = HINT_CASTING_MS + HINT_ACTIVE_MS; end = HINT_DURATION_MS; }
    var raw = (t - start) / (end - start);
    var phaseProgress = phase === 'casting' ? easeInOutQuad(raw) : easeOutCubic(raw);
    var motionProgress = phase === 'casting' ? 0 : (phase === 'active' ? phaseProgress : 1);
    var resolveProgress = phase === 'resolve' ? phaseProgress : 0;
    return {
      phase: phase, t: t,
      phaseStart: start, phaseEnd: end,
      rawProgress: raw, phaseProgress: phaseProgress,
      motionProgress: motionProgress, resolveProgress: resolveProgress,
      done: t >= HINT_DURATION_MS,
    };
  }

  // ---------- 确定性随机（固定种子） ----------
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- 贝塞尔几何（与 motion-assets/putong 同一模型） ----------
  function cubicPt(p0, p1, p2, p3, t) {
    var u = 1 - t;
    var a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    return { x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
             y: a * p0.y + b * p1.y + c * p2.y + d * p3.y };
  }
  function sampleCubic(p0, p1, p2, p3, n) {
    var out = [];
    for (var i = 0; i <= n; i++) out.push(cubicPt(p0, p1, p2, p3, i / n));
    return out;
  }
  // 链式贝塞尔控制点：[P0, C1,C2,P1, C1,C2,P2, ...] → 折线
  function chainPoints(ctrl, seg) {
    var pts = [];
    for (var i = 0; i + 3 < ctrl.length; i += 3) {
      var s = sampleCubic(ctrl[i], ctrl[i + 1], ctrl[i + 2], ctrl[i + 3], seg);
      if (i === 0) pts.push(s[0]);
      for (var j = 1; j < s.length; j++) pts.push(s[j]);
    }
    return pts;
  }
  function polylineInfo(pts) {
    var cum = [0];
    for (var i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    }
    return cum;
  }
  function truncateAt(pts, cum, frac) {
    var total = cum[cum.length - 1];
    var target = total * clamp(frac, 0, 1);
    var out = [pts[0]];
    for (var i = 1; i < pts.length; i++) {
      if (cum[i] <= target) out.push(pts[i]);
      else {
        var t = (target - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
        out.push({ x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t,
                   y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t });
        break;
      }
    }
    return out;
  }
  /** 折线上按弧长比例取点：f=0 → 起点（精确等于首个控制点）；f=1 → 终点（精确等于末控制点）。 */
  function pointAtFraction(pts, cum, f) {
    var n = pts.length;
    if (n === 0) return null;
    if (n === 1 || f <= 0) {
      return { x: pts[0].x, y: pts[0].y,
               angle: n > 1 ? Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x) : 0 };
    }
    var total = cum[n - 1];
    if (f >= 1) {
      return { x: pts[n - 1].x, y: pts[n - 1].y,
               angle: Math.atan2(pts[n - 1].y - pts[n - 2].y, pts[n - 1].x - pts[n - 2].x) };
    }
    var d = total * f;
    var i = 1;
    while (i < n - 1 && cum[i] < d) i++;
    var t = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    var p = pts[i - 1], q = pts[i];
    return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t,
             angle: Math.atan2(q.y - p.y, q.x - p.x) };
  }
  /** 路径对象：{ pts, cum, length } —— 一切路径采样的统一载体。 */
  function pathPolyline(ctrl, segPerCurve) {
    var seg = segPerCurve || 16;
    var pts = chainPoints(ctrl, seg);
    var cum = polylineInfo(pts);
    return { ctrl: ctrl, pts: pts, cum: cum, length: cum[cum.length - 1] };
  }
  /** 贝塞尔链按弧长比例采样：t=0/1 精确落在首/末控制点（端点契约）。 */
  function sampleBezierChain(ctrl, t, segPerCurve) {
    var poly = pathPolyline(ctrl, segPerCurve);
    var p = pointAtFraction(poly.pts, poly.cum, clamp(t, 0, 1));
    return { x: p.x, y: p.y, angle: p.angle, length: poly.length };
  }

  // ---------- 卡心留空（与 motion-assets/putong CARD_CORE 同一比例） ----------
  // putong 192×256 卡片上核心区 (52,68)-(140,186)：卡面内容/文字安全区，
  // 藤蔓、粒子、叶印一律不得侵入。
  var CARD_CORE_FRACTIONS = { x0: 52 / 192, x1: 140 / 192, y0: 68 / 256, y1: 186 / 256 };
  function cardCoreRect(rect) {
    return {
      x: rect.x + rect.w * CARD_CORE_FRACTIONS.x0,
      y: rect.y + rect.h * CARD_CORE_FRACTIONS.y0,
      w: rect.w * (CARD_CORE_FRACTIONS.x1 - CARD_CORE_FRACTIONS.x0),
      h: rect.h * (CARD_CORE_FRACTIONS.y1 - CARD_CORE_FRACTIONS.y0),
    };
  }
  function pointInRect(p, r) {
    return p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h;
  }

  // putong 候选卡藤蔓中心线（192×256 设计空间）：自卡底入帧贴边绕整圈，
  // 始终让开卡心；坐标按目标卡 rect 等比缩放，贴边关系保持不变。
  var VINE_CTRL_192 = [
    { x: 96, y: 250 },
    { x: 70, y: 246 }, { x: 42, y: 236 }, { x: 26, y: 212 },
    { x: 12, y: 184 }, { x: 12, y: 120 }, { x: 22, y: 76 },
    { x: 30, y: 46 }, { x: 46, y: 24 }, { x: 78, y: 18 },
    { x: 112, y: 13 }, { x: 142, y: 17 }, { x: 162, y: 30 },
    { x: 180, y: 44 }, { x: 182, y: 88 }, { x: 174, y: 124 },
    { x: 168, y: 158 }, { x: 152, y: 186 }, { x: 128, y: 198 },
  ];
  /** 候选卡藤蔓控制点：把 putong 192×256 中心线等比映射到任意卡 rect。 */
  function candidatesVineCtrl(rect) {
    var sx = rect.w / 192, sy = rect.h / 256;
    return VINE_CTRL_192.map(function (p) {
      return { x: rect.x + p.x * sx, y: rect.y + p.y * sy };
    });
  }
  function candidatesVinePath(rect, segPerCurve) {
    return pathPolyline(candidatesVineCtrl(rect), segPerCurve || 12);
  }

  // ---------- 藤蔓 reveal / 沿线粒子（程序化，非序列帧） ----------
  /** 藤蔓生长：按 progress 截断折线（0 → 只有起点，1 → 完整中心线）。 */
  function vineRevealPts(poly, progress) {
    var f = clamp(progress, 0, 1);
    if (f <= 0) return poly.pts.slice(0, 1);
    return truncateAt(poly.pts, poly.cum, easeInOutQuad(f));
  }

  var PARTICLE_MAX_LATERAL = 2.5; // 粒子最大法向偏移（不侵入卡心的安全上限）
  /**
   * 沿线粒子（固定种子确定性）：
   * 每个粒子在路径上有固定驻点（弧长比例 + 微抖动），随 progress 从路径
   * 尾部流向驻点并淡入；侧向偏移、尺寸由 seed 决定，同 seed 完全可复现。
   */
  function particlesAlongPath(poly, count, progress, seed) {
    if (!poly || !poly.pts || poly.pts.length < 2) return [];
    var n = Math.max(0, Math.floor(count));
    var rng = mulberry32((seed >>> 0) || 1);
    var out = [];
    var eased = easeOutCubic(progress);
    for (var i = 0; i < n; i++) {
      var targetF = (i + 0.5) / n;
      var jitter = (rng() - 0.5) * (0.5 / n);
      var lateral = (rng() - 0.5) * 2 * PARTICLE_MAX_LATERAL;
      var size = 2.2 + rng() * 1.6;
      var f = clamp(targetF + jitter - (1 - eased) * 0.38, 0, 1);
      var p = pointAtFraction(poly.pts, poly.cum, f);
      var nx = -Math.sin(p.angle) * lateral;
      var ny = Math.cos(p.angle) * lateral;
      var revealFrom = (i / n) * 0.85;
      var local = clamp((progress - revealFrom) / 0.3, 0, 1);
      out.push({
        index: i,
        x: p.x + nx, y: p.y + ny,
        angle: p.angle, size: size,
        lateral: lateral, targetF: targetF + jitter,
        visible: local > 0,
        alpha: local * (0.55 + 0.45 * local),
      });
    }
    return out;
  }

  // ---------- 显式输入校验（不推导、不接游戏规则） ----------
  function fail(msg) { throw new Error('[hints/path-motion] ' + msg); }
  function requireRect(rect, what) {
    if (!rect || typeof rect.x !== 'number' || typeof rect.y !== 'number' ||
        typeof rect.w !== 'number' || typeof rect.h !== 'number' ||
        !(rect.w > 0) || !(rect.h > 0)) fail(what + ' 缺有效矩形 {x,y,w,h}');
    return rect;
  }
  function rectById(rects, id) {
    for (var i = 0; i < rects.length; i++) {
      if (rects[i] && rects[i].id === id) return rects[i];
    }
    return null;
  }

  // ---------- 场景一：候选（candidates）----------
  var CANDIDATE_PARTICLE_COUNT = 7;
  /**
   * 候选场景（蒲瞳语义）：只对显式 candidateIds 的卡片贴藤蔓。
   * casting 蓄力（无藤蔓）→ active 藤蔓沿 putong 中心线 reveal + 沿线粒子
   * → resolve 藤蔓退去、叶印淡入 → 终态只保留叶印（卡心留空）。
   * input: { candidateIds: string[]（必填、非空）, rects: {id,x,y,w,h}[]（必填）,
   *          seed?: number, particleCount?: number, reducedMotion?: boolean }
   */
  function buildCandidatesScene(input, tMs) {
    if (!input || !Array.isArray(input.candidateIds) || input.candidateIds.length === 0) {
      fail('candidates 场景需要显式非空 candidateIds（不推导答案）');
    }
    if (!Array.isArray(input.rects)) fail('candidates 场景需要 rects（卡矩形表）');
    var seed = input.seed === undefined ? 7717 : input.seed;
    var pCount = input.particleCount === undefined ? CANDIDATE_PARTICLE_COUNT : input.particleCount;
    var tl = hintPhaseAt(tMs);
    var terminal = tl.done || input.reducedMotion === true;
    var vineProgress = terminal ? 0 : tl.motionProgress * (1 - tl.resolveProgress);
    var leafPrintAlpha = terminal ? 1 : tl.resolveProgress;
    var cards = [];
    for (var i = 0; i < input.candidateIds.length; i++) {
      var id = input.candidateIds[i];
      var rect = rectById(input.rects, id);
      if (!rect) continue; // 不在矩形表里的 id 不绘制，也绝不补充别的卡
      requireRect(rect, 'candidates 卡片 ' + id);
      var poly = candidatesVinePath(rect);
      var vine = terminal ? [] : vineRevealPts(poly, vineProgress);
      var particles = terminal ? [] : particlesAlongPath(poly, pCount, vineProgress, seed + i * 131);
      cards.push({
        id: id, rect: { x: rect.x, y: rect.y, w: rect.w, h: rect.h },
        core: cardCoreRect(rect),
        vine: vine,
        particles: particles,
      });
    }
    return {
      kind: 'candidates',
      phase: terminal ? 'resolve' : tl.phase,
      tMs: tl.t, done: tl.done, reducedMotion: input.reducedMotion === true,
      vineProgress: vineProgress, leafPrint: leafPrintAlpha >= 1,
      leafPrintAlpha: leafPrintAlpha,
      cards: cards,
      decoratedIds: cards.map(function (c) { return c.id; }),
    };
  }

  // ---------- 场景二：方向（direction，逗号尾语义） ----------
  // 八方向几何与 canvas-stage/direction-renderer 完全一致。
  var DIRECTIONS = {
    up: { x: 0, y: -1, angle: -Math.PI / 2 },
    down: { x: 0, y: 1, angle: Math.PI / 2 },
    left: { x: -1, y: 0, angle: Math.PI },
    right: { x: 1, y: 0, angle: 0 },
    'up-left': { x: -Math.SQRT1_2, y: -Math.SQRT1_2, angle: -Math.PI * 0.75 },
    'up-right': { x: Math.SQRT1_2, y: -Math.SQRT1_2, angle: -Math.PI / 4 },
    'down-left': { x: -Math.SQRT1_2, y: Math.SQRT1_2, angle: Math.PI * 0.75 },
    'down-right': { x: Math.SQRT1_2, y: Math.SQRT1_2, angle: Math.PI / 4 },
  };
  var DEFAULT_STRIDE = 30;
  /**
   * 方向场景（逗号尾语义）：只读显式 direction / footprintCount，
   * 从锚点中心沿方向向量摆恰好 footprintCount 枚脚印，绝不寻找 partner。
   * casting 不泄露脚印；active 逐枚错峰浮现；终态保留八向箭头与全部脚印。
   * input: { direction: 八向键（必填）, footprintCount: 1..16（必填）,
   *          anchor: {x,y} 锚点中心（必填）, stride?: 步距, reducedMotion?: boolean }
   */
  function buildDirectionScene(input, tMs) {
    if (!input || !Object.prototype.hasOwnProperty.call(DIRECTIONS, input.direction)) {
      fail('direction 场景需要显式 direction（八向键之一）');
    }
    var count = input.footprintCount;
    if (typeof count !== 'number' || !isFinite(count) || Math.floor(count) !== count ||
        count < 1 || count > 16) {
      fail('direction 场景需要显式 footprintCount（1..16 整数）');
    }
    if (!input.anchor || typeof input.anchor.x !== 'number' || typeof input.anchor.y !== 'number') {
      fail('direction 场景需要显式锚点中心 anchor {x,y}');
    }
    var stride = typeof input.stride === 'number' && input.stride > 0 ? input.stride : DEFAULT_STRIDE;
    var geo = DIRECTIONS[input.direction];
    var tl = hintPhaseAt(tMs);
    var terminal = tl.done || input.reducedMotion === true;
    var motion = terminal ? 1 : tl.motionProgress;
    var footprints = [];
    for (var i = 0; i < count; i++) {
      var distance = stride * (i + 1);
      var revealFrom = (i / count) * 0.7;
      var local = terminal ? 1 : clamp((motion - revealFrom) / 0.3, 0, 1);
      footprints.push({
        index: i,
        x: input.anchor.x + geo.x * distance,
        y: input.anchor.y + geo.y * distance,
        distance: distance,
        angle: geo.angle,
        direction: input.direction,
        visible: local > 0,
        alpha: local > 0 ? 0.4 + 0.55 * local : 0,
      });
    }
    return {
      kind: 'direction',
      phase: terminal ? 'resolve' : tl.phase,
      tMs: tl.t, done: tl.done, reducedMotion: input.reducedMotion === true,
      direction: input.direction, footprintCount: count,
      anchor: { x: input.anchor.x, y: input.anchor.y },
      arrowAngle: geo.angle,
      arrowAlpha: terminal ? 0.95 : 0.35 + 0.6 * clamp(motion * 1.4, 0, 1),
      footprints: footprints,
    };
  }

  // ---------- 场景三：精准（reveal，团翼仔语义） ----------
  /**
   * 精准场景（团翼仔语义）：只对显式 revealedIds（恰好两张）的卡片画
   * 双环光环与两心连线 + 翼弧；其它任何卡不出现，绝不推导配对。
   * casting 双环从 0.6 缩放淡入 → active 连线按弧长绘制、翼弧浮现
   * → 终态双环/连接完整保留。
   * input: { revealedIds: [a, b]（必填、恰好 2）, rects（必填）, reducedMotion?: boolean }
   */
  function buildRevealScene(input, tMs) {
    if (!input || !Array.isArray(input.revealedIds) || input.revealedIds.length !== 2) {
      fail('reveal 场景需要显式 revealedIds（恰好两张卡，不推导配对）');
    }
    if (!Array.isArray(input.rects)) fail('reveal 场景需要 rects（卡矩形表）');
    var tl = hintPhaseAt(tMs);
    var terminal = tl.done || input.reducedMotion === true;
    var motion = terminal ? 1 : tl.motionProgress;
    var targets = [];
    for (var i = 0; i < input.revealedIds.length; i++) {
      var id = input.revealedIds[i];
      var rect = rectById(input.rects, id);
      if (!rect) fail('reveal 目标 ' + id + ' 不在 rects 中（精准终态只在显式目标上绘制）');
      requireRect(rect, 'reveal 卡片 ' + id);
      var cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
      var half = Math.min(rect.w, rect.h) / 2;
      targets.push({
        id: id, cx: cx, cy: cy,
        rOuter: Math.max(8, half - 4),
        rInner: Math.max(5, half - 9),
      });
    }
    var a = targets[0], b = targets[1];
    var linkF = terminal ? 1 : clamp((motion - 0.45) / 0.4, 0, 1);
    return {
      kind: 'reveal',
      phase: terminal ? 'resolve' : tl.phase,
      tMs: tl.t, done: tl.done, reducedMotion: input.reducedMotion === true,
      ringScale: terminal ? 1 : 0.6 + 0.4 * easeOutCubic(clamp(motion / 0.55, 0, 1)),
      ringAlpha: terminal ? 0.9 : 0.3 + 0.6 * clamp(motion / 0.5, 0, 1),
      link: {
        x0: a.cx, y0: a.cy, x1: b.cx, y1: b.cy,
        drawF: linkF,
        alpha: terminal ? 0.45 : 0.2 + 0.3 * linkF,
        angle: Math.atan2(b.cy - a.cy, b.cx - a.cx),
      },
      wingAlpha: terminal ? 0.85 : 0.25 + 0.6 * clamp((motion - 0.55) / 0.35, 0, 1),
      targets: targets,
      decoratedIds: input.revealedIds.slice(),
    };
  }

  return {
    // 时间轴契约
    HINT_DURATION_MS: HINT_DURATION_MS,
    HINT_CASTING_MS: HINT_CASTING_MS,
    HINT_ACTIVE_MS: HINT_ACTIVE_MS,
    HINT_RESOLVE_MS: HINT_RESOLVE_MS,
    HINT_PHASES: HINT_PHASES,
    hintPhaseAt: hintPhaseAt,
    easeOutCubic: easeOutCubic,
    easeInOutQuad: easeInOutQuad,
    clamp: clamp,
    // 几何与随机
    mulberry32: mulberry32,
    cubicPt: cubicPt,
    sampleCubic: sampleCubic,
    chainPoints: chainPoints,
    polylineInfo: polylineInfo,
    truncateAt: truncateAt,
    pointAtFraction: pointAtFraction,
    pathPolyline: pathPolyline,
    sampleBezierChain: sampleBezierChain,
    // 卡心留空 / 藤蔓 / 粒子
    CARD_CORE_FRACTIONS: CARD_CORE_FRACTIONS,
    PARTICLE_MAX_LATERAL: PARTICLE_MAX_LATERAL,
    CANDIDATE_PARTICLE_COUNT: CANDIDATE_PARTICLE_COUNT,
    cardCoreRect: cardCoreRect,
    pointInRect: pointInRect,
    candidatesVineCtrl: candidatesVineCtrl,
    candidatesVinePath: candidatesVinePath,
    vineRevealPts: vineRevealPts,
    particlesAlongPath: particlesAlongPath,
    // 方向几何
    DIRECTIONS: DIRECTIONS,
    DEFAULT_STRIDE: DEFAULT_STRIDE,
    // 三类场景（只消费显式输入）
    buildCandidatesScene: buildCandidatesScene,
    buildDirectionScene: buildDirectionScene,
    buildRevealScene: buildRevealScene,
  };
});







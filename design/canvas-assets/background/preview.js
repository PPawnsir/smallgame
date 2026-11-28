// preview.js — 浮岛动态背景离线预览（纯本地：layers.png + preview-data.js）
// 不访问网络；动态画面逐帧调用 window.__MM_ENVIRONMENT（= environment.js
// 剥离 export 后的同一份纯计算逻辑），静态面板 = t=0 基准。
(function () {
  'use strict';
  const data = window.__MM_BACKGROUND_DATA;
  const env = window.__MM_ENVIRONMENT;
  const manifest = data.manifest;
  const layerById = {};
  for (const layer of manifest.layers) layerById[layer.id] = layer;

  const MAX_TIME = Math.max.apply(null, manifest.environment.loops.map((l) => l.durationMs));
  const dynamicCanvas = document.getElementById('dynamic-canvas');
  const staticCanvas = document.getElementById('static-canvas');
  const dynamicCtx = dynamicCanvas.getContext('2d');
  const staticCtx = staticCanvas.getContext('2d');
  const playBtn = document.getElementById('play-btn');
  const speedSelect = document.getElementById('speed-select');
  const viewportSelect = document.getElementById('viewport-select');
  const timeSlider = document.getElementById('time-slider');
  const timeNumber = document.getElementById('time-number');
  const safeCheck = document.getElementById('safe-check');
  const reducedCheck = document.getElementById('reduced-check');
  const statusEl = document.getElementById('status');

  document.getElementById('meta-line').textContent =
    'seed=' + manifest.environment.seed + ' · 视口 ' +
    manifest.preview.viewports.map((v) => v.width + '×' + v.height).join(' / ') +
    ' · loops ' + manifest.environment.loops.length + ' · 全本地引用';

  const state = { viewportIndex: 0, playing: false, speed: 1, timeMs: 0, reduced: false, showSafe: true };

  const atlasImage = new Image();
  let atlasReady = false;
  atlasImage.onload = function () { atlasReady = true; setStatus('READY（图集已加载）'); renderAll(); };
  atlasImage.onerror = function () { setStatus('错误：无法加载 layers.png（离线引用失效）'); };
  atlasImage.src = data.atlasImage;

  function setStatus(text) { statusEl.textContent = text; }
  function viewport() { return manifest.preview.viewports[state.viewportIndex]; }

  function drawSky(ctx, vp) {
    const grad = ctx.createLinearGradient(0, 0, 0, vp.height);
    for (const stop of manifest.sky.gradient) grad.addColorStop(stop.offset, stop.color);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, vp.width, vp.height);
  }

  function drawLayerCell(ctx, layerId, cx, cy, sizePx, alpha, rot) {
    if (!atlasReady) return;
    const layer = layerById[layerId];
    const r = layer.sourceRect;
    const s = sizePx / r.w;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(cx, cy);
    if (rot) ctx.rotate(rot);
    ctx.drawImage(atlasImage, r.x, r.y, r.w, r.h, -layer.anchor.x * s, -layer.anchor.y * s, r.w * s, r.h * s);
    ctx.restore();
  }

  function drawSafeZones(ctx, vp) {
    const zones = [manifest.environment.safeZones.board, manifest.environment.safeZones.text];
    ctx.save();
    for (const z of zones) {
      const x = z.x * vp.width; const y = z.y * vp.height;
      const w = z.w * vp.width; const h = z.h * vp.height;
      ctx.fillStyle = 'rgba(216,90,90,0.06)';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#D85A5A';
      ctx.lineWidth = 2;
      ctx.setLineDash([9, 6]);
      ctx.strokeRect(x, y, w, h);
      ctx.setLineDash([]);
      ctx.fillStyle = '#B03A3A';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(z.id + ' 安全区', x + 6, y + 15);
    }
    ctx.restore();
  }

  function drawScene(ctx, vp, timeMs, reduced) {
    drawSky(ctx, vp);
    const st = env.computeEnvironmentState({
      timeMs: timeMs, viewport: vp, reducedMotion: reduced, seed: manifest.environment.seed,
    });
    for (const pl of manifest.static.placements) {
      drawLayerCell(ctx, pl.layerId, pl.center.x * vp.width, pl.center.y * vp.height,
        pl.widthFraction * vp.width, 1, 0);
    }
    for (const cloud of st.clouds) {
      drawLayerCell(ctx, cloud.layerId, cloud.x, cloud.y, cloud.sizePx, cloud.opacity, 0);
    }
    for (const light of st.lightSpots) {
      drawLayerCell(ctx, light.layerId, light.x, light.y, light.sizePx, light.opacity, 0);
    }
    for (const leaf of st.leaves) {
      drawLayerCell(ctx, leaf.layerId, leaf.x, leaf.y, leaf.sizePx, leaf.opacity, leaf.rotation);
    }
    if (state.showSafe) drawSafeZones(ctx, vp);
  }

  function applyViewport() {
    const vp = viewport();
    for (const canvas of [dynamicCanvas, staticCanvas]) {
      canvas.width = vp.width; canvas.height = vp.height;
    }
  }

  function renderDynamic() {
    const vp = viewport();
    drawScene(dynamicCtx, vp, state.timeMs, state.reduced);
    const t = state.reduced ? 0 : state.timeMs;
    setStatus((state.playing && !state.reduced ? '▶ 播放中 ' : '⏸ 已暂停 ') +
      't=' + Math.round(t) + 'ms / ' + MAX_TIME + 'ms · ' +
      (state.reduced ? 'reducedMotion（运动量=0）' : '动态'));
  }

  function renderStatic() {
    const vp = viewport();
    drawScene(staticCtx, vp, 0, false);
  }

  function renderAll() { renderDynamic(); renderStatic(); }

  let lastTick = 0;
  function tick(now) {
    const dt = lastTick ? now - lastTick : 0;
    lastTick = now;
    if (state.playing && !state.reduced) {
      state.timeMs = (state.timeMs + dt * state.speed) % MAX_TIME;
      timeSlider.value = Math.round(state.timeMs);
      timeNumber.value = Math.round(state.timeMs);
      renderDynamic();
    }
    requestAnimationFrame(tick);
  }

  playBtn.addEventListener('click', function () {
    state.playing = !state.playing;
    playBtn.textContent = state.playing ? '⏸ 暂停' : '▶ 播放';
    playBtn.className = state.playing ? '' : 'paused';
  });
  speedSelect.addEventListener('change', function () { state.speed = Number(speedSelect.value); });
  viewportSelect.addEventListener('change', function () {
    state.viewportIndex = Number(viewportSelect.value);
    applyViewport();
    renderAll();
  });
  function setTime(t) {
    state.timeMs = Math.max(0, Math.min(MAX_TIME, t));
    timeSlider.value = Math.round(state.timeMs);
    timeNumber.value = Math.round(state.timeMs);
    renderDynamic();
  }
  timeSlider.addEventListener('input', function () { setTime(Number(timeSlider.value)); });
  timeNumber.addEventListener('change', function () { setTime(Number(timeNumber.value)); });
  safeCheck.addEventListener('change', function () { state.showSafe = safeCheck.checked; renderAll(); });
  reducedCheck.addEventListener('change', function () {
    state.reduced = reducedCheck.checked;
    if (state.reduced) { state.playing = false; playBtn.textContent = '▶ 播放'; playBtn.className = 'paused'; }
    renderAll();
  });

  applyViewport();
  renderAll();
  requestAnimationFrame(tick);
})();

// ============================================================================
// 三主题精修预览（scene-theme 富渲染的预览镜像）
// 常量/PRNG/循环/安全区/对比度公式与
// miniprogram/components/canvas-stage/scene-theme.ts 同源（seed=20261121）；
// ambientMotion 复选框驱动时间轴，reducedMotion 勾选回 t=0 静态终态。
// 整合卡收编后，本镜像由 canvas-lab 编译产物替代（避免长期双份维护）。
// ============================================================================
(function () {
  'use strict';
  var TAU = Math.PI * 2;
  var SEED = 20261121;
  var LOOP = {
    cloudDriftA: 96000, cloudDriftB: 120000, lightBreathe: 9000,
    leafFloatA: 15000, leafFloatB: 18000, leafFloatC: 21000,
    mistDrift: 34000, canopySway: 16000, fireflyBlink: 4200, starTwinkle: 2600,
    emberRise: 3600, smokeRise: 9000, flameFlicker: 1100, glowPulse: 1300, islandBob: 15000,
  };
  var SAFE_ZONES = [
    { id: 'board', x: 0.10, y: 0.24, w: 0.80, h: 0.54 },
    { id: 'text', x: 0.06, y: 0.04, w: 0.88, h: 0.15 },
  ];
  var CONTRAST = { high: 0.35, cloudMax: 0.55, lightMax: 0.26 };

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function fnv1a(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function smoothstep(e0, e1, x) {
    var t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  }
  function loopPhase(t, cycleMs) { return (((t / cycleMs) % 1) + 1) % 1; }
  function safeFactor(rect, w, h) {
    var factor = 1;
    for (var i = 0; i < SAFE_ZONES.length; i += 1) {
      var z = SAFE_ZONES[i];
      var zx = z.x * w, zy = z.y * h, zw = z.w * w, zh = z.h * h;
      var ix = Math.max(0, Math.min(rect.x + rect.w, zx + zw) - Math.max(rect.x, zx));
      var iy = Math.max(0, Math.min(rect.y + rect.h, zy + zh) - Math.max(rect.y, zy));
      var overlap = ix > 0 && iy > 0 ? ix * iy : 0;
      var frac = overlap / (rect.w * rect.h);
      var local = 1 - smoothstep(0, 0.30, frac);
      if (local < factor) factor = local;
    }
    return factor;
  }

  var LEAF_BANDS = ['left', 'right', 'bottom', 'left', 'right', 'bottom'];

  function floatingCfgs() {
    var rng = mulberry32(fnv1a('scene:floating-island:' + SEED));
    var cfgs = [];
    [{ fx: 0.16, fy: 0.055 }, { fx: 0.54, fy: 0.115 }, { fx: 0.80, fy: 0.045 }, { fx: 0.38, fy: 0.205 }].forEach(function (base, i) {
      var driftA = i % 2 === 0;
      cfgs.push({ id: 'cloud-' + i, kind: 'cloud', fx: base.fx, fy: base.fy, sizeFraction: 0.30 + rng() * 0.20, sizeBase: 'width', ampX: driftA ? 0.020 : 0.014, ampY: driftA ? 0.006 : 0.005, rise: 0, phaseX: rng() * TAU, phaseY: rng() * TAU, fade: 0, rot0: 0, turns: 0, cycleMs: driftA ? LOOP.cloudDriftA : LOOP.cloudDriftB, base: 0.40 + rng() * 0.14, amp: 0, env: 0, shape: 'wide' });
    });
    for (var i = 0; i < 7; i += 1) cfgs.push({ id: 'dust-' + i, kind: 'light', fx: 0.06 + rng() * 0.88, fy: 0.06 + rng() * 0.50, sizeFraction: 0.004 + rng() * 0.005, sizeBase: 'minDim', ampX: 0.003, ampY: 0.002, rise: 0, phaseX: rng() * TAU, phaseY: rng() * TAU, fade: rng() * TAU, rot0: 0, turns: 0, cycleMs: LOOP.lightBreathe, base: 0.14 + rng() * 0.05, amp: 0.06, env: 0, shape: 'square' });
    LEAF_BANDS.forEach(function (band, i) {
      var fx, fy;
      if (band === 'left') { fx = 0.014 + rng() * 0.024; fy = 0.30 + rng() * 0.42; }
      else if (band === 'right') { fx = 0.962 + rng() * 0.024; fy = 0.30 + rng() * 0.42; }
      else { fx = 0.12 + rng() * 0.76; fy = 0.866 + rng() * 0.07; }
      cfgs.push({ id: 'leaf-' + i, kind: 'leaf', fx: fx, fy: fy, sizeFraction: 0.055 + rng() * 0.015, sizeBase: 'minDim', ampX: 0.006 + rng() * 0.010, ampY: 0.006 + rng() * 0.010, rise: 0, phaseX: rng() * TAU, phaseY: rng() * TAU, fade: rng() * TAU, rot0: rng() * TAU, turns: 1 + Math.floor(rng() * 2), cycleMs: [LOOP.leafFloatA, LOOP.leafFloatB, LOOP.leafFloatC][i % 3], base: 0.82 + rng() * 0.13, amp: 0, env: 0.55, shape: 'square' });
    });
    return cfgs;
  }

  function mintCfgs() {
    var rng = mulberry32(fnv1a('scene:mint-forest:' + SEED));
    var cfgs = [];
    [{ fx: 0.24, fy: 0.05 }, { fx: 0.55, fy: 0.03 }].forEach(function (base, i) {
      cfgs.push({ id: 'shaft-' + i, kind: 'light', fx: base.fx, fy: base.fy, sizeFraction: 0.30 + rng() * 0.06, sizeBase: 'width', ampX: 0, ampY: 0, rise: 0, phaseX: 0, phaseY: 0, fade: rng() * TAU, rot0: 0, turns: 0, cycleMs: LOOP.lightBreathe, base: 0.12 + rng() * 0.04, amp: 0.06, env: 0, shape: 'band' });
    });
    [{ fx: 0.50, fy: 0.135 }, { fx: 0.42, fy: 0.315 }, { fx: 0.58, fy: 0.545 }].forEach(function (base, i) {
      cfgs.push({ id: 'mist-' + i, kind: 'mist', fx: base.fx, fy: base.fy, sizeFraction: 0.74 + rng() * 0.18, sizeBase: 'width', ampX: 0.018 + rng() * 0.008, ampY: 0.004, rise: 0, phaseX: rng() * TAU, phaseY: rng() * TAU, fade: 0, rot0: 0, turns: 0, cycleMs: LOOP.mistDrift, base: 0.20 + rng() * 0.08, amp: 0, env: 0, shape: 'band' });
    });
    for (var i = 0; i < 8; i += 1) cfgs.push({ id: 'firefly-' + i, kind: 'firefly', fx: 0.08 + rng() * 0.84, fy: 0.16 + rng() * 0.46, sizeFraction: 0.006 + rng() * 0.004, sizeBase: 'minDim', ampX: 0.004, ampY: 0.003, rise: 0, phaseX: rng() * TAU, phaseY: rng() * TAU, fade: rng() * TAU, rot0: 0, turns: 0, cycleMs: LOOP.fireflyBlink, base: 0.05 + rng() * 0.06, amp: 0.15, env: 0, shape: 'square' });
    ['left', 'right', 'bottom', 'bottom'].forEach(function (band, i) {
      var fx, fy;
      if (band === 'left') { fx = 0.018 + rng() * 0.014; fy = 0.32 + rng() * 0.30; }
      else if (band === 'right') { fx = 0.965 + rng() * 0.015; fy = 0.34 + rng() * 0.26; }
      else { fx = 0.16 + rng() * 0.68; fy = 0.89 + rng() * 0.05; }
      cfgs.push({ id: 'fg-leaf-' + i, kind: 'leaf', fx: fx, fy: fy, sizeFraction: 0.07 + rng() * 0.02, sizeBase: 'minDim', ampX: 0.008, ampY: 0.005, rise: 0, phaseX: rng() * TAU, phaseY: rng() * TAU, fade: rng() * TAU, rot0: rng() * TAU, turns: 1, cycleMs: LOOP.leafFloatB + i * 1500, base: 0.55 + rng() * 0.15, amp: 0, env: 0.6, shape: 'square' });
    });
    return cfgs;
  }

  function starryCfgs() {
    var rng = mulberry32(fnv1a('scene:starry-camp:' + SEED));
    var cfgs = [];
    for (var i = 0; i < 42; i += 1) {
      var inBand = i % 5 < 3;
      var fx = 0.03 + rng() * 0.94;
      var bandY = 0.24 + 0.16 * (0.9 - fx) + (rng() - 0.5) * 0.10;
      var fy = inBand ? Math.min(0.58, Math.max(0.20, bandY)) : 0.20 + rng() * 0.40;
      cfgs.push({ id: 'star-' + i, kind: 'star', fx: fx, fy: fy, sizeFraction: 0.0022 + rng() * 0.0035, sizeBase: 'minDim', ampX: 0, ampY: 0, rise: 0, phaseX: 0, phaseY: 0, fade: rng() * TAU, rot0: 0, turns: 0, cycleMs: LOOP.starTwinkle, base: 0.28 + rng() * 0.18, amp: 0.09, env: 0, shape: 'square' });
    }
    for (var e = 0; e < 6; e += 1) cfgs.push({ id: 'ember-' + e, kind: 'ember', fx: 0.52 + (rng() - 0.5) * 0.05, fy: 0.945 - rng() * 0.012, sizeFraction: 0.0028 + rng() * 0.0022, sizeBase: 'minDim', ampX: 0.010, ampY: 0, rise: 0.15, phaseX: rng() * TAU, phaseY: 0, fade: rng() * TAU, rot0: 0, turns: 2, cycleMs: LOOP.emberRise + e * 400, base: 0.78 + rng() * 0.15, amp: 0, env: 0.15, shape: 'square' });
    for (var s = 0; s < 3; s += 1) cfgs.push({ id: 'smoke-' + s, kind: 'smoke', fx: 0.52 + (rng() - 0.5) * 0.03, fy: 0.90 - rng() * 0.02, sizeFraction: 0.05 + rng() * 0.03, sizeBase: 'width', ampX: 0.008, ampY: 0, rise: 0.16, phaseX: rng() * TAU, phaseY: 0, fade: rng() * TAU, rot0: 0, turns: 1, cycleMs: LOOP.smokeRise + s * 2200, base: 0.16 + rng() * 0.05, amp: 0, env: 0.35, shape: 'square' });
    return cfgs;
  }

  var CFGS = { 'floating-island': floatingCfgs, 'mint-forest': mintCfgs, 'starry-camp': starryCfgs };

  function sample(cfg, t, w, h, minDim) {
    var s = loopPhase(t, cfg.cycleMs);
    var sizePx = cfg.sizeBase === 'width' ? cfg.sizeFraction * w : cfg.sizeFraction * minDim;
    var x, y, rot, opacity;
    if (cfg.rise > 0) {
      x = cfg.fx * w + cfg.ampX * w * Math.sin(TAU * cfg.turns * s + cfg.phaseX);
      y = cfg.fy * h - cfg.rise * h * s;
      rot = 0;
      opacity = cfg.base * (cfg.env + (1 - cfg.env) * (1 - s));
    } else {
      x = cfg.fx * w + cfg.ampX * w * Math.sin(TAU * s + cfg.phaseX);
      y = cfg.fy * h + cfg.ampY * h * Math.sin(TAU * s + cfg.phaseY);
      rot = cfg.rot0 + TAU * cfg.turns * s;
      opacity = cfg.base;
      if (cfg.amp > 0) opacity += cfg.amp * (0.5 - 0.5 * Math.cos(TAU * s + cfg.fade));
      if (cfg.env > 0) opacity *= cfg.env + (1 - cfg.env) * (0.5 - 0.5 * Math.cos(TAU * s + cfg.fade));
    }
    var rect;
    if (cfg.shape === 'wide') rect = { x: x - sizePx / 2, y: y - sizePx * 0.2, w: sizePx, h: sizePx * 0.4 };
    else if (cfg.shape === 'band') rect = { x: x - sizePx / 2, y: y - h * 0.03, w: sizePx, h: h * 0.06 };
    else rect = { x: x - sizePx / 2, y: y - sizePx / 2, w: sizePx, h: sizePx };
    if ((cfg.kind === 'leaf' || cfg.kind === 'ember') && opacity > CONTRAST.high) opacity *= safeFactor(rect, w, h);
    return { kind: cfg.kind, x: x, y: y, sizePx: sizePx, rot: rot, opacity: opacity };
  }

  function computeAmbient(theme, t, w, h) {
    var minDim = Math.min(w, h);
    return CFGS[theme]().map(function (cfg) { return sample(cfg, t, w, h, minDim); });
  }

  // —— 绘图工具（与 scene-theme.ts 富路径同款几何） ——
  function rgba(hex, alpha) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }
  function sky(ctx, w, top, bottom, stops) {
    var g = ctx.createLinearGradient(0, top, 0, bottom);
    stops.forEach(function (s) { g.addColorStop(s[0], s[1]); });
    ctx.fillStyle = g;
    ctx.fillRect(0, top, w, bottom - top);
  }
  function glow(ctx, cx, cy, r, color, alpha) {
    var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, rgba(color, alpha));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.closePath();
    ctx.fill();
  }
  function puffs(ctx, list, color, alpha) {
    ctx.fillStyle = rgba(color, alpha);
    ctx.beginPath();
    list.forEach(function (p) { ctx.moveTo(p[0] + p[2], p[1]); ctx.arc(p[0], p[1], p[2], 0, TAU); });
    ctx.fill();
  }
  function stretched(ctx, cx, cy, sx, sy, list, color, alpha) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sx, sy);
    ctx.fillStyle = rgba(color, alpha);
    ctx.beginPath();
    list.forEach(function (p) { ctx.moveTo(p[0] + p[2], p[1]); ctx.arc(p[0], p[1], p[2], 0, TAU); });
    ctx.fill();
    ctx.restore();
  }
  function leaf(ctx, x, y, size, rot, body, vein, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.globalAlpha = alpha;
    var s = size / 2;
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.bezierCurveTo(s * 0.74, -s * 0.52, s * 0.74, s * 0.55, 0, s);
    ctx.bezierCurveTo(-s * 0.74, s * 0.55, -s * 0.74, -s * 0.52, 0, -s);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = vein;
    ctx.lineWidth = Math.max(0.6, size * 0.05);
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.78);
    ctx.quadraticCurveTo(s * 0.14, 0, 0, s * 0.78);
    ctx.stroke();
    ctx.restore();
  }

  var CLOUD_PUFFS = [[-0.30, 0.10, 0.20], [0.02, -0.06, 0.26], [0.28, 0.04, 0.20], [-0.10, 0.12, 0.18], [0.14, 0.13, 0.17]];
  var ISLANDS = [
    { cx: 0.64, baseY: 0.225, rx: 0.082, tree: false, pal: { grass: '#b7d9c0', grassLight: '#d3ecdd', grassDeep: '#9cc4ac', rock: '#cfc0da', rockLight: '#e0d6e8', rockDeep: '#b3a3c4', leaf: '#a8cdb6' }, bob: 0.0025, phase: 0 },
    { cx: 0.18, baseY: 0.335, rx: 0.125, tree: false, pal: { grass: '#8fc9a4', grassLight: '#a9dbbc', grassDeep: '#6faf8a', rock: '#b39a8b', rockLight: '#cab4a6', rockDeep: '#8f776b', leaf: '#7cc49c' }, bob: 0.004, phase: 2.1 },
    { cx: 0.72, baseY: 0.48, rx: 0.185, tree: true, pal: { grass: '#6db887', grassLight: '#8fce9c', grassDeep: '#4f9a6c', rock: '#8d6e5c', rockLight: '#a5897a', rockDeep: '#6b5245', leaf: '#5fae85' }, bob: 0.005, phase: 4.2 },
  ];

  function drawIsland(ctx, cx, baseY, rx, pal, bob, withTree) {
    var y = baseY + bob;
    var rockGrad = ctx.createLinearGradient(0, y, 0, y + rx * 1.4);
    rockGrad.addColorStop(0, pal.rockLight);
    rockGrad.addColorStop(0.5, pal.rock);
    rockGrad.addColorStop(1, pal.rockDeep);
    ctx.fillStyle = rockGrad;
    ctx.beginPath();
    ctx.moveTo(cx - rx, y + rx * 0.1);
    ctx.bezierCurveTo(cx - rx * 0.72, y + rx * 0.55, cx - rx * 0.44, y + rx * 0.92, cx - rx * 0.16, y + rx * 1.18);
    ctx.bezierCurveTo(cx - rx * 0.06, y + rx * 1.29, cx + rx * 0.02, y + rx * 1.35, cx + rx * 0.08, y + rx * 1.35);
    ctx.bezierCurveTo(cx + rx * 0.24, y + rx * 1.12, cx + rx * 0.5, y + rx * 0.8, cx + rx * 0.78, y + rx * 0.5);
    ctx.bezierCurveTo(cx + rx * 0.9, y + rx * 0.34, cx + rx, y + rx * 0.22, cx + rx, y + rx * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rgba(pal.rockDeep, 0.32);
    ctx.beginPath();
    ctx.moveTo(cx + rx * 0.08, y + rx * 1.35);
    ctx.bezierCurveTo(cx + rx * 0.24, y + rx * 1.12, cx + rx * 0.5, y + rx * 0.8, cx + rx * 0.78, y + rx * 0.5);
    ctx.bezierCurveTo(cx + rx * 0.9, y + rx * 0.34, cx + rx, y + rx * 0.22, cx + rx, y + rx * 0.1);
    ctx.lineTo(cx + rx * 0.46, y + rx * 0.1);
    ctx.bezierCurveTo(cx + rx * 0.4, y + rx * 0.5, cx + rx * 0.26, y + rx * 0.9, cx + rx * 0.08, y + rx * 1.35);
    ctx.closePath();
    ctx.fill();
    var grassGrad = ctx.createLinearGradient(0, y - rx * 0.55, 0, y + rx * 0.06);
    grassGrad.addColorStop(0, pal.grassLight);
    grassGrad.addColorStop(1, pal.grass);
    ctx.fillStyle = grassGrad;
    ctx.beginPath();
    ctx.moveTo(cx - rx, y);
    ctx.bezierCurveTo(cx - rx * 0.85, y - rx * 0.34, cx - rx * 0.38, y - rx * 0.52, cx, y - rx * 0.5);
    ctx.bezierCurveTo(cx + rx * 0.55, y - rx * 0.48, cx + rx * 0.9, y - rx * 0.3, cx + rx, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rgba(pal.grassLight, 0.5);
    ctx.beginPath();
    ctx.moveTo(cx - rx * 0.72, y - rx * 0.02);
    ctx.bezierCurveTo(cx - rx * 0.6, y - rx * 0.3, cx - rx * 0.2, y - rx * 0.42, cx + rx * 0.1, y - rx * 0.4);
    ctx.bezierCurveTo(cx - rx * 0.16, y - rx * 0.2, cx - rx * 0.4, y - rx * 0.08, cx - rx * 0.72, y - rx * 0.02);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = pal.grassDeep;
    ctx.lineWidth = Math.max(1, rx * 0.045);
    [[cx - rx * 0.38, y + rx * 0.22, cx - rx * 0.52, y + rx * 0.58, cx - rx * 0.4, y + rx * 0.92],
     [cx + rx * 0.3, y + rx * 0.3, cx + rx * 0.42, y + rx * 0.6, cx + rx * 0.32, y + rx * 0.88]].forEach(function (v) {
      ctx.beginPath();
      ctx.moveTo(v[0], v[1]);
      ctx.bezierCurveTo(v[2], v[3], v[2], v[3], v[4], v[5]);
      ctx.stroke();
      ctx.fillStyle = pal.leaf;
      ctx.beginPath();
      ctx.arc(v[4], v[5] + rx * 0.05, Math.max(1.4, rx * 0.075), 0, TAU);
      ctx.fill();
    });
    if (withTree) {
      ctx.strokeStyle = '#8d6e52';
      ctx.lineWidth = Math.max(1.2, rx * 0.06);
      ctx.beginPath();
      ctx.moveTo(cx - rx * 0.1, y - rx * 0.16);
      ctx.quadraticCurveTo(cx - rx * 0.12, y - rx * 0.34, cx - rx * 0.08, y - rx * 0.46);
      ctx.stroke();
      puffs(ctx, [[cx - rx * 0.08, y - rx * 0.56, rx * 0.17], [cx - rx * 0.24, y - rx * 0.48, rx * 0.13], [cx + rx * 0.08, y - rx * 0.5, rx * 0.12]], pal.grassDeep, 0.92);
    }
  }

  function drawFloating(ctx, w, h, clock) {
    sky(ctx, w, 0, h, [[0, '#a9d9f2'], [0.42, '#cfe8f5'], [0.72, '#eaf6fd'], [1, '#ffe9c4']]);
    var sunX = w * 0.78, sunY = h * 0.13;
    var breathe = 0.5 + 0.5 * Math.sin((TAU * clock) / LOOP.lightBreathe);
    glow(ctx, sunX, sunY, w * 0.17, '#ffe9a8', 0.42 + 0.1 * breathe);
    glow(ctx, sunX, sunY, w * 0.06, '#fff6c9', 0.75);
    ctx.fillStyle = '#fffbe0';
    ctx.beginPath();
    ctx.arc(sunX, sunY, w * 0.035, 0, TAU);
    ctx.fill();
    var elements = computeAmbient('floating-island', clock, w, h);
    var bobPhase = (TAU * clock) / LOOP.islandBob;
    drawIsland(ctx, w * ISLANDS[0].cx, h * ISLANDS[0].baseY, w * ISLANDS[0].rx, ISLANDS[0].pal, Math.sin(bobPhase) * h * ISLANDS[0].bob, false);
    elements.forEach(function (e) {
      if (e.kind !== 'cloud') return;
      ctx.globalAlpha = e.opacity;
      puffs(ctx, CLOUD_PUFFS.map(function (p) { return [e.x + p[0] * e.sizePx, e.y + p[1] * e.sizePx, p[2] * e.sizePx]; }), '#ffffff', 1);
      ctx.globalAlpha = 1;
    });
    drawIsland(ctx, w * ISLANDS[1].cx, h * ISLANDS[1].baseY, w * ISLANDS[1].rx, ISLANDS[1].pal, Math.sin(bobPhase + 2.1) * h * ISLANDS[1].bob, false);
    drawIsland(ctx, w * ISLANDS[2].cx, h * ISLANDS[2].baseY, w * ISLANDS[2].rx, ISLANDS[2].pal, Math.sin(bobPhase + 4.2) * h * ISLANDS[2].bob, true);
    elements.forEach(function (e) {
      if (e.kind !== 'light') return;
      glow(ctx, e.x, e.y, e.sizePx * 3.2, '#fff3c4', e.opacity);
    });
    var leafColors = [['#55B698', '#2f6b55'], ['#F4C66D', '#a87c2a'], ['#B9A8DA', '#6f5e9c']];
    var leafIndex = 0;
    elements.forEach(function (e) {
      if (e.kind !== 'leaf') return;
      var c = leafColors[leafIndex % leafColors.length];
      leafIndex += 1;
      leaf(ctx, e.x, e.y, e.sizePx, e.rot, c[0], c[1], e.opacity);
    });
    return elements;
  }

  function drawMint(ctx, w, h, clock) {
    sky(ctx, w, 0, h, [[0, '#f2fbf5'], [0.5, '#dcf5e8'], [1, '#bfe6d2']]);
    glow(ctx, w * 0.18, h * 0.1, w * 0.34, '#fff6d8', 0.2);
    function treeLine(baseY, color, alpha, bumps) {
      ctx.fillStyle = rgba(color, alpha);
      ctx.beginPath();
      ctx.moveTo(0, baseY);
      var seg = w / bumps.length;
      bumps.forEach(function (bh, i) {
        var x0 = i * seg, x1 = (i + 1) * seg;
        ctx.bezierCurveTo(x0 + seg * 0.22, baseY - bh, (x0 + x1) / 2, baseY - bh, x1, baseY - bh * 0.16);
      });
      ctx.lineTo(w, baseY + h * 0.14);
      ctx.lineTo(0, baseY + h * 0.14);
      ctx.closePath();
      ctx.fill();
    }
    treeLine(h * 0.215, '#a9cfba', 0.8, [h * 0.03, h * 0.044, h * 0.026, h * 0.05, h * 0.034, h * 0.042, h * 0.028]);
    treeLine(h * 0.27, '#93c2a8', 0.9, [h * 0.04, h * 0.028, h * 0.046, h * 0.03, h * 0.05, h * 0.026, h * 0.038]);
    var elements = computeAmbient('mint-forest', clock, w, h);
    elements.forEach(function (e) {
      if (e.kind !== 'light') return;
      var length = h * 0.46, topW = e.sizePx * 0.20, bottomW = e.sizePx * 0.55;
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(-0.52);
      var g = ctx.createLinearGradient(0, 0, 0, length);
      g.addColorStop(0, rgba('#fff3c4', e.opacity));
      g.addColorStop(1, rgba('#fff3c4', 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-topW / 2, 0);
      ctx.lineTo(topW / 2, 0);
      ctx.lineTo(bottomW / 2, length);
      ctx.lineTo(-bottomW / 2, length);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    });
    var swayPhase = (TAU * clock) / LOOP.canopySway;
    [0.1, 0.3, 0.52, 0.74, 0.92].forEach(function (fx, i) {
      var cx = fx * w, baseY = h * (0.4 + (i % 2) * 0.02), height = h * (0.14 + (i % 3) * 0.016);
      var sway = Math.sin(swayPhase + i * 1.3) * w * 0.006;
      var trunkTop = baseY - height * 0.58;
      var tw = Math.max(3, height * 0.07);
      ctx.fillStyle = '#7d5f45';
      ctx.beginPath();
      ctx.moveTo(cx - tw, baseY);
      ctx.lineTo(cx - tw * 0.45, trunkTop);
      ctx.lineTo(cx + tw * 0.45, trunkTop);
      ctx.lineTo(cx + tw, baseY);
      ctx.closePath();
      ctx.fill();
      puffs(ctx, [[cx + sway, trunkTop - height * 0.16, height * 0.30], [cx - height * 0.22 + sway * 0.8, trunkTop + height * 0.02, height * 0.22], [cx + height * 0.24 + sway * 0.9, trunkTop - height * 0.03, height * 0.20]], '#4f9a6f', 0.95);
      puffs(ctx, [[cx - height * 0.06 + sway, trunkTop - height * 0.2, height * 0.2], [cx - height * 0.24 + sway * 0.85, trunkTop - height * 0.06, height * 0.14]], '#9edcb4', 0.65);
      stretched(ctx, cx, baseY, 2.4, 0.5, [[0, 0, height * 0.2]], '#4f9a6f', 0.18);
    });
    elements.forEach(function (e) {
      if (e.kind !== 'mist') return;
      stretched(ctx, e.x, e.y, 2.0, 0.28, [[-e.sizePx * 0.14, 0, e.sizePx * 0.18], [0, e.sizePx * 0.03, e.sizePx * 0.2], [e.sizePx * 0.14, -e.sizePx * 0.02, e.sizePx * 0.16]], '#ffffff', e.opacity);
    });
    elements.forEach(function (e) {
      if (e.kind !== 'firefly') return;
      glow(ctx, e.x, e.y, e.sizePx * 3.6, '#ffe98a', e.opacity);
      if (e.opacity > 0.12) {
        ctx.globalAlpha = Math.min(1, e.opacity * 1.6);
        ctx.fillStyle = '#fff7c4';
        ctx.beginPath();
        ctx.arc(e.x, e.y, Math.max(1, e.sizePx * 0.6), 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    });
    elements.forEach(function (e) {
      if (e.kind !== 'leaf') return;
      leaf(ctx, e.x, e.y, e.sizePx, e.rot, '#2f7a58', '#1d4f38', e.opacity);
    });
    sky(ctx, w, h * 0.8, h, [[0, rgba('#2f7a58', 0)], [1, rgba('#2f7a58', 0.16)]]);
    return elements;
  }

  function drawStarry(ctx, w, h, clock) {
    sky(ctx, w, 0, h, [[0, '#0b0722'], [0.45, '#1c1038'], [0.78, '#2c1b4e'], [1, '#45285e']]);
    glow(ctx, w * 0.5, h * 0.62, w * 0.55, '#6a4a7a', 0.16);
    ctx.save();
    ctx.translate(w * 0.5, h * 0.33);
    ctx.rotate(-0.24);
    var bandGrad = ctx.createLinearGradient(-w * 0.5, 0, w * 0.5, 0);
    bandGrad.addColorStop(0, rgba('#e9e4ff', 0));
    bandGrad.addColorStop(0.5, rgba('#e9e4ff', 0.09));
    bandGrad.addColorStop(1, rgba('#e9e4ff', 0));
    ctx.fillStyle = bandGrad;
    ctx.fillRect(-w * 0.5, -h * 0.07, w, h * 0.14);
    ctx.restore();
    var elements = computeAmbient('starry-camp', clock, w, h);
    var starIndex = 0;
    elements.forEach(function (e) {
      if (e.kind !== 'star') return;
      if (starIndex % 7 === 3) {
        var s = e.sizePx * 1.6;
        ctx.globalAlpha = e.opacity;
        ctx.fillStyle = '#e9e4ff';
        ctx.beginPath();
        ctx.moveTo(e.x, e.y - s * 2.2);
        ctx.lineTo(e.x + s * 0.75, e.y);
        ctx.lineTo(e.x, e.y + s * 2.2);
        ctx.lineTo(e.x - s * 0.75, e.y);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        glow(ctx, e.x, e.y, e.sizePx * 2.4, '#e9e4ff', e.opacity);
      }
      starIndex += 1;
    });
    var moonX = w * 0.8, moonY = h * 0.14;
    glow(ctx, moonX, moonY, w * 0.13, '#f6efdc', 0.32);
    ctx.fillStyle = '#f6efdc';
    ctx.beginPath();
    ctx.arc(moonX, moonY, w * 0.042, 0, TAU);
    ctx.fill();
    ctx.fillStyle = rgba('#b9ad8f', 0.35);
    [[-0.014, -0.008, 0.008], [0.01, 0.012, 0.006], [0.016, -0.012, 0.005]].forEach(function (c) {
      ctx.beginPath();
      ctx.arc(moonX + c[0] * w, moonY + c[1] * h, c[2] * w, 0, TAU);
      ctx.fill();
    });
    function mountains(baseY, color, withSnow) {
      var peaks = [[0.16, 0.075], [0.30, 0.05], [0.47, 0.09], [0.63, 0.06], [0.80, 0.08], [0.95, 0.045]];
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, baseY);
      ctx.lineTo(w * 0.06, baseY - h * 0.03);
      peaks.forEach(function (p) {
        ctx.bezierCurveTo(w * (p[0] - 0.07), baseY - h * p[1] * 0.9, w * (p[0] - 0.03), baseY - h * p[1], w * p[0], baseY - h * p[1]);
        ctx.bezierCurveTo(w * (p[0] + 0.02), baseY - h * p[1] * 0.85, w * (p[0] + 0.05), baseY - h * p[1] * 0.4, w * (p[0] + 0.09), baseY - h * p[1] * 0.15);
      });
      ctx.lineTo(w, baseY + h * 0.2);
      ctx.lineTo(0, baseY + h * 0.2);
      ctx.closePath();
      ctx.fill();
      if (!withSnow) return;
      ctx.fillStyle = rgba('#cfc4ff', 0.22);
      peaks.forEach(function (p) {
        var px = w * p[0], py = baseY - h * p[1];
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + w * 0.012, py + h * p[1] * 0.22);
        ctx.lineTo(px - w * 0.004, py + h * p[1] * 0.2);
        ctx.closePath();
        ctx.fill();
      });
    }
    mountains(h * 0.40, '#2e2052', false);
    mountains(h * 0.47, '#241744', true);
    sky(ctx, w, h * 0.72, h, [[0, rgba('#1c1233', 0)], [0.4, rgba('#1c1233', 0.85)], [1, '#241540']]);
    elements.forEach(function (e) {
      if (e.kind !== 'smoke') return;
      stretched(ctx, e.x, e.y, 1.1, 1.25, [[-e.sizePx * 0.3, 0, e.sizePx * 0.42], [e.sizePx * 0.25, -e.sizePx * 0.22, e.sizePx * 0.34], [0, e.sizePx * 0.2, e.sizePx * 0.3]], '#cfd4e6', e.opacity);
    });
    // 帐篷
    var tx = w * 0.17, tbase = h * 0.9, halfW = w * 0.075, peak = h * 0.095;
    glow(ctx, tx, tbase - h * 0.015, w * 0.03, '#f4c06a', 0.3);
    var tentGrad = ctx.createLinearGradient(0, tbase - peak, 0, tbase);
    tentGrad.addColorStop(0, '#caa36b');
    tentGrad.addColorStop(1, '#8f6b42');
    ctx.fillStyle = tentGrad;
    ctx.beginPath();
    ctx.moveTo(tx - halfW, tbase);
    ctx.bezierCurveTo(tx - halfW * 0.55, tbase - peak * 0.62, tx - halfW * 0.18, tbase - peak * 0.95, tx, tbase - peak);
    ctx.bezierCurveTo(tx + halfW * 0.22, tbase - peak * 0.92, tx + halfW * 0.6, tbase - peak * 0.58, tx + halfW, tbase);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#17102b';
    ctx.beginPath();
    ctx.moveTo(tx - w * 0.019, tbase);
    ctx.lineTo(tx, tbase - h * 0.052);
    ctx.lineTo(tx + w * 0.019, tbase);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#6e4f2f';
    ctx.lineWidth = Math.max(1, w * 0.003);
    ctx.beginPath();
    ctx.moveTo(tx - halfW, tbase);
    ctx.bezierCurveTo(tx - halfW * 0.18, tbase - peak * 0.95, tx, tbase - peak, tx, tbase - peak);
    ctx.moveTo(tx, tbase - peak);
    ctx.lineTo(tx - halfW * 1.35, tbase);
    ctx.moveTo(tx, tbase - peak);
    ctx.lineTo(tx + halfW * 1.3, tbase);
    ctx.stroke();
    // 篝火
    var cx = w * 0.52, baseY = h * 0.945;
    var flicker = (TAU * clock) / LOOP.flameFlicker;
    var pulse = 0.5 + 0.5 * Math.sin((TAU * clock) / LOOP.glowPulse);
    glow(ctx, cx, baseY - h * 0.02, w * 0.16, '#f4c06a', 0.16 + 0.1 * pulse);
    ctx.fillStyle = '#4a3d5e';
    [[-0.05, 0.004, 0.011], [-0.028, 0.008, 0.009], [0, 0.009, 0.01], [0.028, 0.008, 0.009], [0.05, 0.004, 0.011]].forEach(function (st) {
      ctx.beginPath();
      ctx.arc(cx + st[0] * w, baseY + st[1] * h, st[2] * w, 0, TAU);
      ctx.fill();
    });
    ctx.strokeStyle = '#5d3f26';
    ctx.lineWidth = Math.max(2.5, w * 0.012);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.035, baseY + h * 0.004);
    ctx.lineTo(cx + w * 0.035, baseY - h * 0.012);
    ctx.moveTo(cx + w * 0.035, baseY + h * 0.004);
    ctx.lineTo(cx - w * 0.035, baseY - h * 0.012);
    ctx.stroke();
    [[0.022, 0.05, 0, '#f2823f'], [0.015, 0.036, 2.1, '#f6a94a'], [0.008, 0.02, 4.2, '#ffe9b0']].forEach(function (f) {
      var sway = Math.sin(flicker + f[2]) * w * 0.006;
      var r = f[0] * w, fh = f[1] * h;
      ctx.fillStyle = f[3];
      ctx.beginPath();
      ctx.moveTo(cx - r, baseY - h * 0.012);
      ctx.bezierCurveTo(cx - r, baseY - fh * 0.45, cx - r * 0.3 + sway * 0.5, baseY - fh * 0.75, cx + sway, baseY - h * 0.012 - fh);
      ctx.bezierCurveTo(cx + r * 0.3 + sway * 0.5, baseY - fh * 0.75, cx + r, baseY - fh * 0.45, cx + r, baseY - h * 0.012);
      ctx.closePath();
      ctx.fill();
    });
    elements.forEach(function (e) {
      if (e.kind !== 'ember') return;
      glow(ctx, e.x, e.y, e.sizePx * 2.6, '#ffb257', e.opacity);
    });
    return elements;
  }

  function drawPlates(ctx, theme, w, h) {
    var dark = theme === 'starry-camp';
    var veil = dark ? '#180e30' : '#ffffff';
    var textA = dark ? 0.38 : 0.34;
    var boardA = dark ? 0.14 : 0.12;
    var text = SAFE_ZONES[1];
    var tg = ctx.createLinearGradient(0, text.y * h, 0, (text.y + text.h) * h);
    tg.addColorStop(0, rgba(veil, textA));
    tg.addColorStop(1, rgba(veil, textA * 0.25));
    ctx.fillStyle = tg;
    ctx.fillRect(text.x * w, text.y * h, text.w * w, text.h * h);
    var board = SAFE_ZONES[0];
    var bg = ctx.createLinearGradient(0, board.y * h, 0, (board.y + board.h) * h);
    bg.addColorStop(0, rgba(veil, 0));
    bg.addColorStop(0.12, rgba(veil, boardA));
    bg.addColorStop(0.88, rgba(veil, boardA));
    bg.addColorStop(1, rgba(veil, 0));
    ctx.fillStyle = bg;
    ctx.fillRect(board.x * w, board.y * h, board.w * w, board.h * h);
  }

  var THEME_DRAWERS = { 'floating-island': drawFloating, 'mint-forest': drawMint, 'starry-camp': drawStarry };
  var THEME_TITLES = { 'floating-island': '浮岛晨光', 'mint-forest': '薄荷林地', 'starry-camp': '星夜营地' };
  var state = { playing: false, timeMs: 0 };
  var canvases = {};
  ['floating-island', 'mint-forest', 'starry-camp'].forEach(function (theme) {
    var canvas = document.getElementById('theme-canvas-' + theme);
    if (!canvas) return;
    canvas.width = 390;
    canvas.height = 844;
    canvases[theme] = canvas;
  });
  var playBtn = document.getElementById('theme-play-btn');
  var reducedCheck = document.getElementById('theme-reduced-check');
  var safeCheck = document.getElementById('theme-safe-check');
  var statusEl = document.getElementById('theme-status');

  function renderTheme(theme, t) {
    var canvas = canvases[theme];
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    THEME_DRAWERS[theme](ctx, canvas.width, canvas.height, t);
    drawPlates(ctx, theme, canvas.width, canvas.height);
    if (safeCheck && safeCheck.checked) {
      ctx.save();
      SAFE_ZONES.forEach(function (z) {
        ctx.strokeStyle = '#D85A5A';
        ctx.lineWidth = 2;
        ctx.setLineDash([9, 6]);
        ctx.strokeRect(z.x * canvas.width, z.y * canvas.height, z.w * canvas.width, z.h * canvas.height);
        ctx.setLineDash([]);
      });
      ctx.restore();
    }
  }

  function renderAllThemes() {
    var reduced = reducedCheck && reducedCheck.checked;
    var t = state.playing && !reduced ? state.timeMs : 0;
    Object.keys(canvases).forEach(function (theme) { renderTheme(theme, t); });
    if (statusEl) {
      statusEl.textContent = (state.playing && !reduced ? '▶ 动效中 t=' + Math.round(state.timeMs) + 'ms' : '⏸ 静态终态（t=0）') +
        ' · ' + Object.keys(canvases).map(function (theme) { return THEME_TITLES[theme]; }).join(' / ');
    }
  }

  var lastTick = 0;
  function tick(now) {
    var dt = lastTick ? now - lastTick : 0;
    lastTick = now;
    if (state.playing && !(reducedCheck && reducedCheck.checked)) {
      state.timeMs = (state.timeMs + dt) % 120000;
      renderAllThemes();
    }
    requestAnimationFrame(tick);
  }

  if (playBtn) {
    playBtn.addEventListener('click', function () {
      state.playing = !state.playing;
      playBtn.textContent = state.playing ? '⏸ 暂停三主题' : '▶ 播放三主题';
      playBtn.className = state.playing ? '' : 'paused';
      renderAllThemes();
    });
  }
  if (reducedCheck) reducedCheck.addEventListener('change', renderAllThemes);
  if (safeCheck) safeCheck.addEventListener('change', renderAllThemes);
  renderAllThemes();
  requestAnimationFrame(tick);
})();

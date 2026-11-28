// 离线交互预览（design/canvas-assets/cards）：只消费 preview-data.js 的内嵌 data URI
// 与 motion.js 的纯函数（flipPose / statePose），无任何网络请求与外部依赖。
(function () {
  'use strict';
  var data = window.__CARDS_PREVIEW_DATA__;
  var M = window.CardMotion;
  var canvas = document.getElementById('stage');
  var ctx = canvas.getContext('2d');
  var DURATION = M.FLIP.durationMs;

  var ui = {
    play: document.getElementById('play'),
    reset: document.getElementById('reset'),
    beforeMid: document.getElementById('beforeMid'),
    atMid: document.getElementById('atMid'),
    timeline: document.getElementById('timeline'),
    tLabel: document.getElementById('tLabel'),
    reduced: document.getElementById('reduced'),
    startFace: document.getElementById('startFace'),
    fruits: document.getElementById('fruits'),
    states: document.getElementById('states'),
    stateNote: document.getElementById('stateNote'),
    readout: document.getElementById('readout'),
  };

  var state = {
    t: 0,
    playing: false,
    lastTs: 0,
    fruit: data.fruits[0] ? data.fruits[0].id : 'apple',
    overlay: 'none',
    reduced: false,
    startFace: 'back',
  };

  // ---------- 图片预载（全部来自 preview-data.js 的 data URI） ----------
  var images = { back: null, fruits: {} };
  function loadImage(uri) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('image load failed')); };
      img.src = uri;
    });
  }
  var ready = Promise.all([
    loadImage(data.cardBack.pngDataUri).then(function (img) { images.back = img; }),
  ].concat(data.fruits.map(function (f) {
    return loadImage(f.svgDataUri).then(function (img) { images.fruits[f.id] = img; });
  })));

  // ---------- 控件 ----------
  function setT(t, pause) {
    state.t = Math.max(0, Math.min(DURATION, t));
    ui.timeline.value = String(Math.round(state.t));
    if (pause) setPlaying(false);
    draw();
  }
  function setPlaying(on) {
    state.playing = on;
    ui.play.textContent = on ? '暂停' : '播放';
    if (on) { state.lastTs = 0; requestAnimationFrame(tick); }
  }
  function tick(ts) {
    if (!state.playing) return;
    if (state.lastTs) {
      var dt = ts - state.lastTs;
      var t = state.t + dt;
      // 播完末态停留 600ms 后循环。
      state.t = t > DURATION + 600 ? 0 : Math.min(t, DURATION);
      ui.timeline.value = String(Math.round(state.t));
    }
    state.lastTs = ts;
    draw();
    requestAnimationFrame(tick);
  }
  ui.play.addEventListener('click', function () { setPlaying(!state.playing); });
  ui.reset.addEventListener('click', function () { setT(0, true); });
  ui.beforeMid.addEventListener('click', function () { setT(DURATION / 2 - 1, true); });
  ui.atMid.addEventListener('click', function () { setT(DURATION / 2, true); });
  ui.timeline.addEventListener('input', function () {
    setT(Number(ui.timeline.value), true);
  });
  ui.reduced.addEventListener('change', function () {
    state.reduced = ui.reduced.checked;
    draw();
  });
  ui.startFace.addEventListener('change', function () {
    state.startFace = ui.startFace.value;
    draw();
  });

  data.fruits.forEach(function (f) {
    var b = document.createElement('button');
    b.textContent = f.name;
    b.title = f.id + ' · ' + f.sha256.slice(0, 12);
    b.dataset.fruit = f.id;
    if (f.id === state.fruit) b.classList.add('on');
    b.addEventListener('click', function () {
      state.fruit = f.id;
      Array.prototype.forEach.call(ui.fruits.children, function (c) {
        c.classList.toggle('on', c.dataset.fruit === f.id);
      });
      draw();
    });
    ui.fruits.appendChild(b);
  });
  Array.prototype.forEach.call(ui.states.children, function (b) {
    b.addEventListener('click', function () {
      state.overlay = b.dataset.state;
      Array.prototype.forEach.call(ui.states.children, function (c) {
        c.classList.toggle('on', c === b);
      });
      var note = state.overlay === 'none'
        ? '状态为独立语义覆盖层：ring 形状 + 图形符号 + 文字标签，不只靠颜色。'
        : (function (cfg) { return cfg.glyph + ' ' + cfg.label + '：' + cfg.note; })(stateOverlayCfg());
      ui.stateNote.textContent = note;
      draw();
    });
  });
  function stateOverlayCfg() {
    return data.states.filter(function (s) { return s.key === state.overlay; })[0] || null;
  }

  // ---------- 绘制 ----------
  var CW = 920;
  var CH = 600;
  var dpr = Math.max(1, window.devicePixelRatio || 1);
  canvas.width = CW * dpr;
  canvas.height = CH * dpr;

  function roundRectPath(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  // 卡面（程序正面）：暖白渐变 + cardEdge 描边 + 内细线 + 72% 水果内容框。
  function drawFrontFace(c, w, h) {
    var grad = c.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    grad.addColorStop(0, '#FFFCF3');
    grad.addColorStop(1, data.cardFront.background);
    roundRectPath(c, -w / 2, -h / 2, w, h, w * 0.091);
    c.fillStyle = grad;
    c.fill();
    c.lineWidth = Math.max(3, w * 0.03);
    c.strokeStyle = data.cardFront.border;
    c.stroke();
    roundRectPath(c, -w / 2 + w * 0.055, -h / 2 + h * 0.05, w * 0.89, h * 0.9, w * 0.06);
    c.lineWidth = Math.max(1, w * 0.012);
    c.strokeStyle = 'rgba(199,179,139,.26)';
    c.stroke();
    var side = Math.min(w, h) * data.cardFront.fruitContentBox;
    var img = images.fruits[state.fruit];
    if (img) {
      c.drawImage(img, -side / 2, -side / 2, side, side);
    } else {
      c.fillStyle = data.cardFront.ink;
      c.font = '700 ' + Math.round(side * 0.3) + 'px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(state.fruit, 0, 0);
    }
  }

  // 卡背：统一 card-back 资产（透明外缘 + 圆角已含在 PNG 内）。
  function drawBackFace(c, w, h) {
    if (images.back) {
      c.drawImage(images.back, -w / 2, -h / 2, w, h);
    } else {
      roundRectPath(c, -w / 2, -h / 2, w, h, w * 0.091);
      c.fillStyle = data.tokens.cardBackTop;
      c.fill();
    }
  }

  // 状态覆盖层：ring 形状 + 图形徽标（各态形状不同，不只靠颜色）。
  function drawOverlay(c, pose, w, h) {
    c.save();
    // 呼吸/脉冲光晕（宽描边低透明度）。
    c.globalAlpha = pose.glowAlpha;
    c.lineWidth = pose.ringWidth * 2.6;
    c.strokeStyle = pose.ringColor;
    roundRectPath(c, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, w * 0.08);
    c.stroke();
    c.restore();
    c.lineWidth = pose.ringWidth;
    c.strokeStyle = pose.ringColor;
    if (pose.ringStyle === 'corner-brackets-dashed') {
      var L = w * 0.2;
      c.setLineDash([w * 0.05, w * 0.036]);
      c.beginPath();
      c.moveTo(-w / 2 + 4 + L, -h / 2 + 4); c.lineTo(-w / 2 + 4, -h / 2 + 4); c.lineTo(-w / 2 + 4, -h / 2 + 4 + L);
      c.moveTo(w / 2 - 4 - L, -h / 2 + 4); c.lineTo(w / 2 - 4, -h / 2 + 4); c.lineTo(w / 2 - 4, -h / 2 + 4 + L);
      c.moveTo(-w / 2 + 4 + L, h / 2 - 4); c.lineTo(-w / 2 + 4, h / 2 - 4); c.lineTo(-w / 2 + 4, h / 2 - 4 - L);
      c.moveTo(w / 2 - 4 - L, h / 2 - 4); c.lineTo(w / 2 - 4, h / 2 - 4); c.lineTo(w / 2 - 4, h / 2 - 4 - L);
      c.stroke();
      c.setLineDash([]);
    } else if (pose.ringStyle === 'double-ring') {
      c.stroke();
      c.lineWidth = Math.max(1.5, pose.ringWidth * 0.66);
      c.globalAlpha = 0.7;
      roundRectPath(c, -w / 2 + 9, -h / 2 + 9, w - 18, h - 18, w * 0.06);
      c.stroke();
      c.globalAlpha = 1;
    } else {
      c.stroke();
    }
    // 图形徽标（右上角圆徽 + 符号）：matched 实心章，其余描边章。
    var bx = w / 2 - 4;
    var by = -h / 2 + 12;
    var br = w * 0.07;
    c.beginPath();
    c.arc(bx, by, br, 0, Math.PI * 2);
    if (pose.state === 'matched') {
      c.fillStyle = pose.ringColor;
      c.fill();
      c.fillStyle = '#FFFFFF';
    } else {
      c.fillStyle = 'rgba(255,252,243,.92)';
      c.fill();
      c.fillStyle = pose.ringColor;
    }
    c.font = '700 ' + Math.round(br * 1.25) + 'px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(pose.glyph, bx, by + br * 0.06);
  }

  function fmt(n, d) { return Number(n).toFixed(d === undefined ? 3 : d); }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, CW, CH);
    ctx.fillStyle = '#F6F4F9';
    ctx.fillRect(0, 0, CW, CH);
    ctx.textBaseline = 'alphabetic';

    var pose = M.flipPose({
      elapsedMs: state.t,
      startFace: state.startFace,
      reducedMotion: state.reduced,
    });
    var overlay = state.overlay === 'none'
      ? null
      : M.statePose(state.overlay, { elapsedMs: state.t, reducedMotion: state.reduced });
    // 状态 facePolicy 强制覆盖层所在面（candidate 恒背面，其余恒卡面）。
    var face = overlay
      ? (overlay.facePolicy === 'back' ? 'back' : 'front')
      : pose.face;

    // ---- 主卡（左） ----
    var w = 210;
    var h = 248;
    var cx = 180;
    var cy = 270;
    var offX = overlay ? overlay.offsetX : 0;
    ctx.save();
    ctx.translate(cx + offX, cy);
    ctx.scale(pose.scaleX * (overlay ? overlay.scale : 1), pose.scaleY * (overlay ? overlay.scale : 1));
    if (face === 'back') drawBackFace(ctx, w, h);
    else drawFrontFace(ctx, w, h);
    // 明暗（时间推导）：中点最暗 0.62。
    var dark = 1 - (overlay ? overlay.brightness : pose.brightness);
    if (dark > 0.001) {
      ctx.globalAlpha = dark;
      ctx.fillStyle = '#142D32';
      roundRectPath(ctx, -w / 2, -h / 2, w, h, w * 0.091);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (overlay) drawOverlay(ctx, overlay, w, h);
    ctx.restore();

    // 状态文字标签（卡下方胶囊；shake 位移同步）。
    if (overlay) {
      var pillY = cy + h / 2 + 30;
      var label = overlay.glyph + ' ' + overlay.label + (state.reduced ? '（减少动态）' : '');
      ctx.font = '700 13px "Microsoft YaHei", sans-serif';
      var tw = ctx.measureText(label).width + 22;
      roundRectPath(ctx, cx - tw / 2, pillY - 13, tw, 26, 13);
      ctx.fillStyle = overlay.ringColor;
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.fillText(label, cx, pillY + 5);
    }
    // 卡注（当前面与换面次数）。
    ctx.fillStyle = '#75708A';
    ctx.font = '12px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      (state.reduced ? '减少动态：立即换面' : face === 'back' ? '背面（双生纹卡背）' : '卡面（' + state.fruit + '）')
        + ' · 换面次数 ' + pose.faceSwapCount,
      cx, cy + h / 2 + 68,
    );

    // ---- 时间轴（右上） ----
    var ax = 480;
    var ay = 96;
    var aw = 400;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#344A52';
    ctx.font = '700 15px "Microsoft YaHei", sans-serif';
    ctx.fillText('翻面时间轴 · ' + DURATION + 'ms · ' + M.FLIP.easing, ax, ay - 26);
    // 背面区 / 卡面区 + 中点标线。
    ctx.fillStyle = 'rgba(82,125,136,.25)';
    ctx.fillRect(ax, ay, aw / 2, 14);
    ctx.fillStyle = 'rgba(255,249,236,.9)';
    ctx.fillRect(ax + aw / 2, ay, aw / 2, 14);
    ctx.strokeStyle = '#DED8E9';
    ctx.strokeRect(ax, ay, aw, 14);
    ctx.strokeStyle = '#C77F45';
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(ax + aw / 2, ay - 8);
    ctx.lineTo(ax + aw / 2, ay + 34);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#C77F45';
    ctx.textAlign = 'center';
    ctx.font = '700 12px "Microsoft YaHei", sans-serif';
    ctx.fillText('中点 ' + (DURATION / 2) + 'ms · 恰好换面一次', ax + aw / 2, ay + 50);
    ctx.fillStyle = '#527D88';
    ctx.fillText('背面', ax + aw / 4, ay + 30);
    ctx.fillStyle = '#8B7B4F';
    ctx.fillText('卡面', ax + aw * 0.75, ay + 30);
    // 当前 t 游标。
    var px = ax + (state.t / DURATION) * aw;
    ctx.fillStyle = '#55B698';
    ctx.beginPath();
    ctx.moveTo(px, ay - 6);
    ctx.lineTo(px - 6, ay - 15);
    ctx.lineTo(px + 6, ay - 15);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#55B698';
    ctx.beginPath();
    ctx.moveTo(px, ay);
    ctx.lineTo(px, ay + 14);
    ctx.stroke();
    // scaleX 曲线（|cos|）。
    ctx.strokeStyle = 'rgba(85,182,152,.8)';
    ctx.beginPath();
    for (var i = 0; i <= 80; i += 1) {
      var p = i / 80;
      var sx = M.flipPose({ elapsedMs: p * DURATION, startFace: state.startFace }).scaleX;
      var qy = ay + 110 - sx * 44;
      if (i === 0) ctx.moveTo(ax + p * aw, qy);
      else ctx.lineTo(ax + p * aw, qy);
    }
    ctx.stroke();
    ctx.fillStyle = '#75708A';
    ctx.textAlign = 'left';
    ctx.font = '11px "Microsoft YaHei", sans-serif';
    ctx.fillText('横向缩放 scaleX = |cos(π·ease(t))|（永不为负，中点为 0）', ax, ay + 128);

    // ---- 四状态对照条（底部，当前水果） ----
    var stripY = 470;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#344A52';
    ctx.font = '700 15px "Microsoft YaHei", sans-serif';
    ctx.fillText('四类状态覆盖层（SceneFrame 字段 · ' + (state.reduced ? '减少动态静态版' : '动画进行中 t=' + Math.round(state.t) + 'ms') + '）', 40, stripY - 14);
    var keys = ['none'].concat(M.STATE_KEYS);
    keys.forEach(function (key, i) {
      var sx0 = 40 + i * 172;
      var sw = 132;
      var sh = 156 * (sw / 132) * (132 / 156);
      var poseO = key === 'none' ? null : M.statePose(key, { elapsedMs: state.t, reducedMotion: state.reduced });
      ctx.save();
      ctx.translate(sx0 + sw / 2, stripY + 78 + (poseO ? poseO.offsetX : 0));
      if (poseO && poseO.facePolicy === 'back') drawBackFace(ctx, sw, sw * 156 / 132);
      else drawFrontFace(ctx, sw, sw * 156 / 132);
      if (poseO) {
        var dO = 1 - poseO.brightness;
        if (dO > 0.001) {
          ctx.globalAlpha = dO;
          ctx.fillStyle = '#142D32';
          roundRectPath(ctx, -sw / 2, -sw * 156 / 132 / 2, sw, sw * 156 / 132, sw * 0.091);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        drawOverlay(ctx, poseO, sw, sw * 156 / 132);
      }
      ctx.restore();
      ctx.fillStyle = key === 'none' ? '#75708A' : (poseO ? poseO.ringColor : '#75708A');
      ctx.font = '700 12px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      var cap = key === 'none' ? '无状态（纯翻面）' : poseO.glyph + ' ' + poseO.label + ' · ' + key;
      ctx.fillText(cap, sx0 + sw / 2, stripY + 196);
    });

    updateReadout(pose, overlay);
  }

  function updateReadout(pose, overlay) {
    var rows = [
      ['t', Math.round(state.t) + 'ms'],
      ['progress（线性）', fmt(pose.progress)],
      ['eased（easeInOutCubic）', fmt(pose.eased)],
      ['face（faceUp）', pose.face + (pose.faceUp ? '（true）' : '（false）')],
      ['faceSwapCount', String(pose.faceSwapCount)],
      ['scaleX（横缩）', fmt(pose.scaleX)],
      ['scaleY（整体缩放）', fmt(pose.scaleY)],
      ['brightness（明暗）', fmt(pose.brightness)],
      ['reducedMotion', String(state.reduced)],
    ];
    if (overlay) {
      rows.push(['overlay.state', overlay.state]);
      rows.push(['overlay.ringStyle', overlay.ringStyle]);
      rows.push(['overlay.glowAlpha', fmt(overlay.glowAlpha, 3)]);
      rows.push(['overlay.offsetX（shake）', fmt(overlay.offsetX, 2)]);
      rows.push(['overlay.scale', fmt(overlay.scale)]);
    }
    ui.readout.innerHTML = rows.map(function (r) {
      return '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>';
    }).join('');
    ui.tLabel.textContent = Math.round(state.t) + 'ms';
  }

  ready.then(function () { draw(); }).catch(function (e) {
    ui.stateNote.textContent = 'ERROR: ' + (e && e.message);
  });
  draw();
})();

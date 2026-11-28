// hints 离线 preview 渲染器（经典脚本）：Canvas 程序化运动 + 图集静态语义帧
// 只消费 preview-data.js 的显式输入与 path-motion.js 的纯函数输出。
(function (root) {
  'use strict';
  var PM = root.PathMotion;
  var DATA = root.PreviewData;
  var DURATION = PM.HINT_DURATION_MS;
  var HOLD_MS = 600; // 终态停留后自动重播

  var canvas = document.getElementById('board');
  var ctx = canvas.getContext('2d');
  var statusEl = document.getElementById('status');
  var tlabelEl = document.getElementById('tlabel');
  var playBtn = document.getElementById('play');
  var scrub = document.getElementById('scrub');
  var showPathEl = document.getElementById('show-path');
  var showParticlesEl = document.getElementById('show-particles');
  var reducedEl = document.getElementById('reduced-motion');

  var state = {
    scenario: 0,
    playing: true,
    tMs: 0,
    lastTs: 0,
    atlas: null,
  };

  var atlasImg = new Image();
  atlasImg.onload = function () { state.atlas = atlasImg; render(); };
  atlasImg.src = 'sprites.png';

  function scenario() { return DATA.scenarios[state.scenario]; }
  function anchorCenter(sc) {
    var id = sc.input.anchorId;
    for (var i = 0; i < DATA.cards.length; i++) {
      if (DATA.cards[i].id === id) {
        var r = DATA.cards[i];
        return { x: r.x + r.w / 2, y: r.y + r.h / 2, rect: r };
      }
    }
    return null;
  }

  // ---------- 播放循环 ----------
  function tick(ts) {
    if (!state.playing) { state.lastTs = ts; requestAnimationFrame(tick); return; }
    if (state.lastTs) {
      var dt = Math.min(64, ts - state.lastTs);
      if (!reducedEl.checked) {
        state.tMs += dt;
        if (state.tMs > DURATION + HOLD_MS) state.tMs = 0;
        scrub.value = String(Math.round(Math.min(state.tMs, DURATION)));
      }
    }
    state.lastTs = ts;
    render();
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // ---------- 控件 ----------
  playBtn.addEventListener('click', function () {
    state.playing = !state.playing;
    if (state.playing && state.tMs >= DURATION) state.tMs = 0;
    syncPlayButton();
  });
  function syncPlayButton() {
    playBtn.textContent = state.playing ? '⏸ 暂停' : '▶ 播放';
    playBtn.classList.toggle('playing', state.playing);
  }
  scrub.addEventListener('input', function () {
    state.tMs = Number(scrub.value);
    state.playing = false;
    syncPlayButton();
    render();
  });
  [showPathEl, showParticlesEl, reducedEl].forEach(function (el) {
    el.addEventListener('change', render);
  });

  var buttonsHost = document.getElementById('scenario-buttons');
  DATA.scenarios.forEach(function (sc, i) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.innerHTML = sc.title + '<span class="sub">' + sc.hint + '</span>';
    btn.addEventListener('click', function () {
      state.scenario = i;
      state.tMs = 0;
      state.playing = true;
      syncPlayButton();
      syncScenarioButtons();
      render();
    });
    buttonsHost.appendChild(btn);
  });
  function syncScenarioButtons() {
    var btns = buttonsHost.querySelectorAll('button');
    btns.forEach(function (b, i) { b.classList.toggle('active', i === state.scenario); });
  }
  syncScenarioButtons();
  syncPlayButton();

  // ---------- 绘制工具 ----------
  // 锚点对齐绘制：sprite 的语义锚点（manifest 登记）落在 (cx,cy)，再旋转缩放
  function drawSprite(id, cx, cy, angle, scale, alpha) {
    if (!state.atlas) return;
    var sp = DATA.sprites[id];
    var ax = sp.anchor.x - sp.src.x;
    var ay = sp.anchor.y - sp.src.y;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(cx, cy);
    if (angle) ctx.rotate(angle);
    ctx.drawImage(state.atlas, sp.src.x, sp.src.y, sp.src.w, sp.src.h,
      -ax * scale, -ay * scale, sp.src.w * scale, sp.src.h * scale);
    ctx.restore();
  }
  function strokePoly(pts, color, width, alpha) {
    if (!pts || pts.length < 2) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.restore();
  }
  function drawBoard(showPath) {
    ctx.save();
    for (var i = 0; i < DATA.cards.length; i++) {
      var c = DATA.cards[i];
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#b9c8b4';
      ctx.lineWidth = 1.5;
      roundRect(c.x, c.y, c.w, c.h, 8);
      ctx.fill();
      ctx.stroke();
      // 卡心留空参考（红虚线）
      var core = PM.cardCoreRect(c);
      ctx.strokeStyle = 'rgba(217,83,79,0.35)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(core.x, core.y, core.w, core.h);
      ctx.setLineDash([]);
      ctx.fillStyle = '#8d9c8d';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(c.id, c.x + 6, c.y + 4);
    }
    ctx.restore();
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function drawPathPoints(pts, alpha) {
    if (!pts || pts.length < 2) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#88978a';
    for (var i = 0; i < pts.length; i += 2) {
      ctx.beginPath();
      ctx.arc(pts[i].x, pts[i].y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  function drawParticles(particles) {
    ctx.save();
    ctx.fillStyle = '#6fae66';
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      if (!p.visible || p.alpha <= 0) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha));
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------- 三类场景渲染 ----------
  function renderCandidates(sc, tMs, reduced, showPath, showParticles) {
    var input = {
      candidateIds: sc.input.candidateIds,
      rects: DATA.cards,
      seed: sc.input.seed,
      reducedMotion: reduced,
    };
    var scene = PM.buildCandidatesScene(input, tMs);
    for (var i = 0; i < scene.cards.length; i++) {
      var card = scene.cards[i];
      var poly = PM.candidatesVinePath(card.rect);
      if (showPath) drawPathPoints(poly.pts, 0.4);
      // 藤蔓（双层描边）
      strokePoly(card.vine, '#2f5c2c', 3.6, 0.85);
      strokePoly(card.vine, '#3e763a', 2.0, 0.95);
      if (showParticles) drawParticles(card.particles);
      // 终态叶印（静态语义帧）
      if (scene.leafPrintAlpha > 0) {
        drawSprite('leaf-print', card.rect.x + card.rect.w / 2, card.rect.y + card.rect.h / 2,
          0, card.rect.w / 192, scene.leafPrintAlpha);
      }
      ctx.save();
      ctx.fillStyle = '#4a7a46';
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText('候选', card.rect.x + card.rect.w - 6, card.rect.y + card.rect.h - 6);
      ctx.restore();
    }
    return scene;
  }

  function renderDirection(sc, tMs, reduced, showPath) {
    var anchor = anchorCenter(sc);
    if (!anchor) return null;
    var input = {
      direction: sc.input.direction,
      footprintCount: sc.input.footprintCount,
      anchor: { x: anchor.x, y: anchor.y },
      stride: sc.input.stride,
      reducedMotion: reduced,
    };
    var scene = PM.buildDirectionScene(input, tMs);
    var geo = PM.DIRECTIONS[scene.direction];
    if (showPath) {
      ctx.save();
      ctx.strokeStyle = 'rgba(216,203,131,0.7)';
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(anchor.x, anchor.y);
      var end = scene.footprints[scene.footprints.length - 1];
      ctx.lineTo(end.x + geo.x * 26, end.y + geo.y * 26);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    // 脚印（逗号尾 paw-print 旋转到方向角）
    var pawScale = (sc.input.stride * 1.25) / 48;
    for (var i = 0; i < scene.footprints.length; i++) {
      var fp = scene.footprints[i];
      if (!fp.visible) continue;
      drawSprite('paw-print', fp.x, fp.y, fp.angle, pawScale, fp.alpha);
    }
    // 锚点旁八向箭头
    drawSprite('arrow', anchor.x + geo.x * 15, anchor.y + geo.y * 15, scene.arrowAngle, 0.9, scene.arrowAlpha);
    // 罗盘（右上角）
    var compassX = 342, compassY = 22;
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = '#d8cb83';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(compassX, compassY, 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    drawSprite('arrow', compassX, compassY, scene.arrowAngle, 0.55, 0.95);
    ctx.save();
    ctx.fillStyle = '#5d6b5d';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(scene.direction + ' · ' + scene.footprintCount + ' 枚脚印', compassX + 30, compassY + 4);
    ctx.restore();
    return scene;
  }

  function renderReveal(sc, tMs, reduced, showPath) {
    var input = {
      revealedIds: sc.input.revealedIds,
      rects: DATA.cards,
      reducedMotion: reduced,
    };
    var scene = PM.buildRevealScene(input, tMs);
    if (showPath) {
      ctx.save();
      ctx.strokeStyle = 'rgba(232,214,142,0.5)';
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(scene.link.x0, scene.link.y0);
      ctx.lineTo(scene.link.x1, scene.link.y1);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
    // 双环（sprite 缩放到目标卡：sprite 外环 r=27.5 → rOuter）
    for (var i = 0; i < scene.targets.length; i++) {
      var t = scene.targets[i];
      drawSprite('ring-pair', t.cx, t.cy, 0, t.rOuter / 27.5, scene.ringAlpha);
    }
    // 连接（按 drawF 绘制）
    if (scene.link.alpha > 0 && scene.link.drawF > 0) {
      var mx = scene.link.x0 + (scene.link.x1 - scene.link.x0) * scene.link.drawF;
      var my = scene.link.y0 + (scene.link.y1 - scene.link.y0) * scene.link.drawF;
      ctx.save();
      ctx.globalAlpha = scene.link.alpha;
      ctx.strokeStyle = '#e8d68e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(scene.link.x0, scene.link.y0);
      ctx.lineTo(mx, my);
      ctx.stroke();
      ctx.restore();
      // 翼弧（连接两端）
      if (scene.wingAlpha > 0) {
        drawSprite('wing-arc', scene.link.x0 + 34, scene.link.y0, scene.link.angle, 0.62, scene.wingAlpha);
        drawSprite('wing-arc', scene.link.x1 - 34, scene.link.y1, scene.link.angle + Math.PI, 0.62, scene.wingAlpha);
      }
    }
    return scene;
  }

  // ---------- 主渲染 ----------
  function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    var sc = scenario();
    var reduced = reducedEl.checked;
    var tMs = reduced ? DURATION : state.tMs;
    drawBoard();
    var scene = null;
    if (sc.id === 'candidates') {
      scene = renderCandidates(sc, tMs, reduced, showPathEl.checked, showParticlesEl.checked);
    } else if (sc.id === 'direction') {
      scene = renderDirection(sc, tMs, reduced, showPathEl.checked);
    } else if (sc.id === 'reveal') {
      scene = renderReveal(sc, tMs, reduced, showPathEl.checked);
    }
    var phase = scene ? (reduced ? 'resolve（静态终态）' : scene.phase) : '—';
    statusEl.textContent = '场景 ' + sc.id + ' · 相位 ' + phase +
      (reduced ? '' : ' · t=' + Math.round(Math.min(state.tMs, DURATION)) + 'ms / ' + DURATION + 'ms') +
      (reduced ? ' · reducedMotion：直接绘制静态语义帧' : '');
    tlabelEl.textContent = (reduced ? DURATION : Math.round(Math.min(state.tMs, DURATION))) + 'ms';
  }
})(typeof self !== 'undefined' ? self : globalThis);



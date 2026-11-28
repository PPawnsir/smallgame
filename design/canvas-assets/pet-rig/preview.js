/* Offline PetRig Canvas preview; classic script, no fetch or module imports. */
(function () {
  'use strict';
  const data = window.PET_RIG_DATA;
  const motion = window.PetRigMotion;
  if (!data || !motion) throw new Error('PetRig preview data or motion runtime missing');
  const $ = (id) => document.getElementById(id);
  const canvas = $('stage');
  const ctx = canvas.getContext('2d');
  const manifest = data.manifest;
  const images = {};
  const descriptions = {
    idle: ['idle · 呼吸漂浮', '身体、头组、叶耳/鳍/翼、尾巴与足各自循环；阴影反向缩放。'],
    casting: ['casting · 蓄力校准', '常规刚体变换完成蓄力，不切换整套动作位图。'],
    active: ['active · 技能关键姿势', '蒲瞳使用部件插值；逗号尾侧身、团翼仔合环使用母版关键姿势单元。'],
    resolve: ['resolve · 开心归位', '关键姿势退出，开心表情淡入，部件回到统一源坐标。'],
  };
  let petId = 'pu-tong';
  let phase = 'idle';
  let timeMs = 0;
  let playing = true;
  let raf = 0;
  let previous = 0;
  const systemReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  $('reduced').checked = systemReduced.matches;
  if (systemReduced.matches) playing = false;
  function reduced() { return $('reduced').checked; }
  function duration() { return motion.PHASES[phase].durationMs; }
  function currentSample() {
    return motion.sampleMotion(manifest, petId, phase, timeMs, { reducedMotion: reduced() });
  }
  function pointFor(part, state, point) {
    const dx = point.x - part.pivot.x;
    const dy = point.y - part.pivot.y;
    const angle = state.rotate * Math.PI / 180;
    const x = dx * state.scale.x;
    const y = dy * state.scale.y;
    return { x: part.pivot.x + state.translate.x + x * Math.cos(angle) - y * Math.sin(angle),
      y: part.pivot.y + state.translate.y + x * Math.sin(angle) + y * Math.cos(angle) };
  }
  function drawPart(part, state) {
    const image = images[petId];
    if (!image || state.opacity <= 0.002) return;
    const r = part.sourceRect;
    ctx.save();
    ctx.translate(part.pivot.x + state.translate.x, part.pivot.y + state.translate.y);
    ctx.rotate(state.rotate * Math.PI / 180);
    ctx.scale(state.scale.x, state.scale.y);
    ctx.translate(-part.pivot.x, -part.pivot.y);
    ctx.globalAlpha = state.opacity;
    ctx.drawImage(image, r.x, r.y, r.width, r.height,
      part.localOrigin.x, part.localOrigin.y, r.width, r.height);
    ctx.restore();
  }
  function drawGuides(part, state) {
    if (state.opacity <= 0.04) return;
    const b = part.bounds;
    const pivot = pointFor(part, state, part.pivot);
    if ($('layers').checked) {
      const points = [{ x: b.x, y: b.y }, { x: b.x + b.width, y: b.y },
        { x: b.x + b.width, y: b.y + b.height }, { x: b.x, y: b.y + b.height }]
        .map((point) => pointFor(part, state, point));
      ctx.beginPath();
      points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
      ctx.closePath();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = part.keyPose ? 'rgba(198,83,90,.85)' : 'rgba(66,126,111,.65)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#526c78';
      ctx.font = '10px ui-monospace, monospace';
      ctx.fillText(`z${part.zIndex} ${part.id}`, points[0].x + 3, points[0].y - 4);
    }
    if ($('anchors').checked) {
      ctx.strokeStyle = '#C6535A';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(pivot.x - 7, pivot.y); ctx.lineTo(pivot.x + 7, pivot.y);
      ctx.moveTo(pivot.x, pivot.y - 7); ctx.lineTo(pivot.x, pivot.y + 7);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(pivot.x, pivot.y, 3, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#9C4250';
      ctx.font = '9px ui-monospace, monospace';
      ctx.fillText(`${part.pivot.x},${part.pivot.y}`, pivot.x + 8, pivot.y - 7);
    }
  }
  function draw() {
    const sample = currentSample();
    ctx.clearRect(0, 0, 512, 512);
    const parts = [...manifest.pets[petId].parts].sort((a, b) => a.zIndex - b.zIndex || a.id.localeCompare(b.id));
    for (const part of parts) drawPart(part, sample.parts[part.id]);
    for (const part of parts) drawGuides(part, sample.parts[part.id]);
    const shownTime = reduced() ? duration() : timeMs;
    $('time').value = String(Math.round(shownTime));
    $('time-output').textContent = `${Math.round(shownTime)} / ${duration()} ms`;
    $('stage-status').textContent = reduced() ? 'STATIC TERMINAL' : (playing ? 'PLAYING' : 'PAUSED');
    $('play').textContent = playing ? '暂停' : '播放';
    $('play').setAttribute('aria-label', playing ? '暂停演出' : '播放演出');
  }
  function updatePartList() {
    const parts = [...manifest.pets[petId].parts].sort((a, b) => a.zIndex - b.zIndex);
    $('part-count').textContent = `${parts.length} units`;
    $('parts').replaceChildren();
    for (const part of parts) {
      const row = document.createElement('div');
      row.className = 'part-row';
      const id = document.createElement('span');
      id.className = `part-id${part.keyPose ? ' key' : ''}`;
      id.textContent = part.id;
      const z = document.createElement('span');
      z.className = 'z'; z.textContent = `z${part.zIndex}`;
      const meta = document.createElement('span');
      meta.className = 'part-meta';
      meta.textContent = `pivot(${part.pivot.x},${part.pivot.y}) · ${part.bounds.width}×${part.bounds.height} · ${part.role}`;
      row.append(id, z, meta);
      $('parts').append(row);
    }
  }
  function updatePhaseUI() {
    document.querySelectorAll('[data-phase]').forEach((button) => {
      const active = button.dataset.phase === phase;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    $('phase-name').textContent = descriptions[phase][0];
    $('phase-description').textContent = descriptions[phase][1];
    $('easing').textContent = motion.PHASES[phase].easing;
    $('time').max = String(duration());
    $('time').value = String(reduced() ? duration() : timeMs);
    $('stage-title').textContent = `${manifest.pets[petId].name} · ${phase}`;
  }
  function updatePetUI() {
    $('atlas-image').src = data.atlases[petId];
    const atlas = manifest.pets[petId].atlas;
    $('atlas-meta').textContent = `${atlas.width}×${atlas.height} · ${atlas.bytes} B · SHA ${atlas.sha256.slice(0, 12)}…`;
    updatePartList();
    updatePhaseUI();
  }
  function schedule() {
    if (!raf && playing && !reduced()) raf = requestAnimationFrame(tick);
  }
  function tick(now) {
    raf = 0;
    if (!playing || reduced()) return;
    const delta = previous ? Math.min(now - previous, 80) : 0;
    previous = now;
    timeMs += delta;
    if (timeMs >= duration()) {
      if (motion.PHASES[phase].loop) timeMs %= duration();
      else { timeMs = duration(); playing = false; previous = 0; }
    }
    draw();
    schedule();
  }
  function pause() {
    playing = false;
    previous = 0;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }
  function play() {
    if (reduced()) return;
    if (timeMs >= duration() && !motion.PHASES[phase].loop) timeMs = 0;
    playing = true;
    previous = 0;
    draw();
    schedule();
  }
  function setPhase(next) {
    pause();
    phase = next;
    timeMs = reduced() ? duration() : 0;
    playing = !reduced();
    updatePhaseUI();
    draw();
    schedule();
  }
  function setPet(next) {
    pause();
    petId = next;
    timeMs = reduced() ? duration() : 0;
    playing = !reduced();
    updatePetUI();
    draw();
    schedule();
  }
  $('pet-select').addEventListener('change', (event) => setPet(event.target.value));
  document.querySelectorAll('[data-phase]').forEach((button) => button.addEventListener('click', () => setPhase(button.dataset.phase)));
  $('play').addEventListener('click', () => playing ? (pause(), draw()) : play());
  $('terminal').addEventListener('click', () => { pause(); timeMs = duration(); draw(); });
  $('time').addEventListener('input', (event) => {
    pause();
    timeMs = Number(event.target.value);
    if (reduced()) { $('reduced').checked = false; }
    draw();
  });
  $('anchors').addEventListener('change', draw);
  $('layers').addEventListener('change', draw);
  $('reduced').addEventListener('change', () => {
    if (reduced()) { pause(); timeMs = duration(); }
    draw();
  });
  const reducedChanged = (event) => {
    if (event.matches) { $('reduced').checked = true; pause(); timeMs = duration(); draw(); }
  };
  if (systemReduced.addEventListener) systemReduced.addEventListener('change', reducedChanged);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  for (const id of Object.keys(manifest.pets)) {
    const image = new Image();
    image.onload = () => { if (id === petId) draw(); };
    image.onerror = () => { $('stage-status').textContent = `ATLAS LOAD ERROR: ${id}`; };
    image.src = data.atlases[id];
    images[id] = image;
  }
  if (reduced()) timeMs = duration();
  updatePetUI();
  draw();
  schedule();
  window.__PET_RIG_PREVIEW__ = {
    draw, setPet, setPhase,
    setTime(value) { pause(); timeMs = Math.max(0, Math.min(duration(), Number(value))); draw(); },
    getState() { return { petId, phase, timeMs, playing, reducedMotion: reduced(), sample: currentSample() }; },
  };

}());

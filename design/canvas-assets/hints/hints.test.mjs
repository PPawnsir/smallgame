// hints 棋盘提示路径/粒子契约测试（node --test）
// 验收命令（工作区根目录）：
//   node apps/memory-match/design/canvas-assets/hints/generate.mjs &&
//   node --test apps/memory-match/design/canvas-assets/hints/hints.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const PM = await import('./path-motion.js').then(m => m.default ?? m);
const manifest = JSON.parse(readFileSync(join(HERE, 'manifest.json'), 'utf8'));

function sha256Of(buf) { return createHash('sha256').update(buf).digest('hex'); }

// ---------- PNG 解码（含 chunk CRC 校验） ----------
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c;
  }
  return t;
})();
function crc32(buf, start, end) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function decodePng(file) {
  const buf = readFileSync(join(HERE, file));
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < 8; i++) assert.equal(buf[i], sig[i], `${file}: PNG 签名损坏`);
  let off = 8, w = 0, h = 0;
  const idat = [];
  let sawIhdr = false, sawIend = false;
  while (off < buf.length) {
    assert.ok(off + 8 <= buf.length, `${file}: chunk 头越界`);
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    assert.equal(buf.readUInt32BE(off + 8 + len), crc32(buf, off + 4, off + 8 + len),
      `${file}: chunk ${type} CRC 不符`);
    if (type === 'IHDR') {
      sawIhdr = true;
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      assert.equal(data[8], 8, `${file}: 位深须为 8`);
      assert.equal(data[9], 6, `${file}: 颜色类型须为 RGBA(6)`);
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') sawIend = true;
    off += 12 + len;
  }
  assert.ok(sawIhdr && sawIend, `${file}: 缺 IHDR/IEND`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * 4 + 1;
  assert.equal(raw.length, stride * h, `${file}: IDAT 解压长度不符`);
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    assert.equal(raw[y * stride], 0, `${file}: 仅支持 filter 0`);
    raw.copy(data, y * w * 4, y * stride + 1, (y + 1) * stride);
  }
  return { file, w, h, data };
}

// ---------- 像素工具 ----------
function alphaAt(im, x, y) { return im.data[(y * im.w + x) * 4 + 3]; }
function regionTransparentRatio(im, x0, y0, x1, y1) {
  let t = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    n++; if (alphaAt(im, x, y) < 16) t++;
  }
  return t / n;
}
function occupiedPixels(im, sx, sy, sw, sh) {
  let c = 0;
  for (let y = sy; y < sy + sh; y++) for (let x = sx; x < sx + sw; x++) {
    if (alphaAt(im, x, y) >= 16) c++;
  }
  return c;
}
function distToSeg(a, b, p) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
function minDistToPoly(pts, p) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const d = distToSeg(pts[i - 1], pts[i], p);
    if (d < best) best = d;
  }
  return best;
}

// ---------- 1. 统一时长 / easing / resolve 阶段契约 ----------
test('统一时间轴：casting 260 → active 800 → resolve 140，总 1200ms，easing 单调', () => {
  assert.equal(PM.HINT_DURATION_MS, 1200);
  assert.equal(PM.HINT_CASTING_MS, 260);
  assert.equal(PM.HINT_ACTIVE_MS, 800);
  assert.equal(PM.HINT_RESOLVE_MS, 140);
  assert.equal(PM.HINT_CASTING_MS + PM.HINT_ACTIVE_MS + PM.HINT_RESOLVE_MS, PM.HINT_DURATION_MS);
  assert.deepEqual(PM.HINT_PHASES, ['casting', 'active', 'resolve']);
  assert.equal(manifest.timeline.duration_ms, PM.HINT_DURATION_MS);
  assert.equal(manifest.timeline.casting_ms, PM.HINT_CASTING_MS);
  assert.equal(manifest.timeline.resolve_ms, PM.HINT_RESOLVE_MS);

  assert.equal(PM.hintPhaseAt(0).phase, 'casting');
  assert.equal(PM.hintPhaseAt(259.9).phase, 'casting');
  assert.equal(PM.hintPhaseAt(260).phase, 'active');
  assert.equal(PM.hintPhaseAt(1059.9).phase, 'active');
  assert.equal(PM.hintPhaseAt(1060).phase, 'resolve');
  assert.equal(PM.hintPhaseAt(1200).phase, 'resolve');
  assert.ok(PM.hintPhaseAt(1200).done, 't=duration 须为终态');
  assert.ok(PM.hintPhaseAt(5000).done, 't>duration 钳制为终态');
  assert.ok(PM.hintPhaseAt(-10).t === 0, '负时间钳制到 0');

  // casting 蓄力：运动进度为 0
  assert.equal(PM.hintPhaseAt(100).motionProgress, 0);
  // active 内运动进度单调不减且 < 1（起点为 0）
  let prev = 0;
  for (let t = 260; t < 1060; t += 60) {
    const p = PM.hintPhaseAt(t).motionProgress;
    assert.ok(p >= prev, 'motionProgress 须随 t 单调不减');
    assert.ok(p < 1, 'active 内 motionProgress < 1');
    prev = p;
  }
  assert.ok(PM.hintPhaseAt(1000).motionProgress > PM.hintPhaseAt(320).motionProgress,
    'active 内运动进度须整体增长');
  assert.equal(PM.hintPhaseAt(1060).motionProgress, 1);
  // resolve 内 resolveProgress 单调递增至 1
  prev = 0;
  for (let t = 1060; t <= 1200; t += 20) {
    const r = PM.hintPhaseAt(t).resolveProgress;
    assert.ok(r >= prev);
    prev = r;
  }
  assert.equal(PM.hintPhaseAt(1200).resolveProgress, 1);
  // easing 值域与单调
  assert.equal(PM.easeOutCubic(0), 0);
  assert.equal(PM.easeOutCubic(1), 1);
  assert.equal(PM.easeInOutQuad(0), 0);
  assert.equal(PM.easeInOutQuad(1), 1);
  for (let x = 0; x < 1; x += 0.05) {
    assert.ok(PM.easeOutCubic(x) <= PM.easeOutCubic(Math.min(1, x + 0.05)) + 1e-12);
    assert.ok(PM.easeInOutQuad(x) <= PM.easeInOutQuad(Math.min(1, x + 0.05)) + 1e-12);
  }
});

// ---------- 2. 贝塞尔路径端点契约 ----------
test('路径端点：t=0/1 精确落在首/末控制点', () => {
  // 链式契约：[P0, C1,C2,P1, C1',C2',P2] —— 相邻段共享端点
  const ctrl = [
    { x: 10, y: 20 }, { x: 60, y: 0 }, { x: 110, y: 60 }, { x: 160, y: 20 },
    { x: 200, y: 80 }, { x: 220, y: 10 }, { x: 240, y: 40 },
  ];
  const p0 = PM.sampleBezierChain(ctrl, 0);
  assert.ok(Math.abs(p0.x - 10) < 1e-9 && Math.abs(p0.y - 20) < 1e-9);
  const p1 = PM.sampleBezierChain(ctrl, 1);
  assert.ok(Math.abs(p1.x - 240) < 1e-9 && Math.abs(p1.y - 40) < 1e-9, 't=1 须精确落在链末控制点');
  // 折线版端点同样精确
  const poly = PM.pathPolyline(ctrl, 12);
  const s0 = PM.pointAtFraction(poly.pts, poly.cum, 0);
  assert.ok(Math.abs(s0.x - 10) < 1e-9 && Math.abs(s0.y - 20) < 1e-9);
  const s1 = PM.pointAtFraction(poly.pts, poly.cum, 1);
  assert.ok(Math.abs(s1.x - 240) < 1e-9 && Math.abs(s1.y - 40) < 1e-9);
  // 中点必须落在路径包围范围内且弧长比例可逆
  for (const f of [0.25, 0.5, 0.75]) {
    const p = PM.pointAtFraction(poly.pts, poly.cum, f);
    assert.ok(p.x >= 10 - 1e-9 && p.x <= 240 + 1e-9);
    assert.ok(p.y >= 0 - 1e-9 && p.y <= 80 + 1e-9);
    assert.ok(minDistToPoly(poly.pts, p) < 3, '采样点须贴近折线');
  }
});

// ---------- 3. 粒子确定性 ----------
test('沿线粒子固定种子确定性：同种子逐字段复现，数量精确，贴路径', () => {
  const rect = { x: 100, y: 100, w: 80, h: 100 };
  const poly = PM.candidatesVinePath(rect);
  const a = PM.particlesAlongPath(poly, 7, 0.6, 1234);
  const b = PM.particlesAlongPath(poly, 7, 0.6, 1234);
  assert.deepEqual(b, a, '同 seed/progress 两次调用须完全一致');
  assert.equal(a.length, 7, '粒子数量须精确等于请求值');

  for (const p of a) {
    assert.ok(minDistToPoly(poly.pts, p) <= 5,
      `粒子须贴近路径（dist=${minDistToPoly(poly.pts, p).toFixed(2)}）`);
    assert.ok(p.size >= 2.2 && p.size <= 3.8);
    assert.ok(p.alpha >= 0 && p.alpha <= 1);
  }
  // 不同种子 → 位置/参数不同
  const c = PM.particlesAlongPath(poly, 7, 0.6, 4321);
  assert.notDeepEqual(c, a, '不同种子须产生不同粒子序列');
  // 不同进度 → 至少有粒子移动
  const d = PM.particlesAlongPath(poly, 7, 0.15, 1234);
  assert.notDeepEqual(d, a, '进度不同粒子状态须不同');
  // progress=1：全部可见
  const full = PM.particlesAlongPath(poly, 7, 1, 1234);
  for (const p of full) assert.ok(p.visible);
});

// ---------- 4. 候选卡核心区留空 ----------
test('候选藤蔓与粒子永不侵入卡心核心区（多尺寸/多进度）', () => {
  const sizes = [
    { w: 80, h: 100 }, { w: 192, h: 256 }, { w: 96, h: 120 }, { w: 60, h: 76 },
  ];
  for (const size of sizes) {
    const rect = { x: 40, y: 30, w: size.w, h: size.h };
    const core = PM.cardCoreRect(rect);
    // 核心区比例与 putong CARD_CORE 一致
    assert.ok(Math.abs(core.w / rect.w - (140 - 52) / 192) < 1e-9);
    assert.ok(Math.abs(core.h / rect.h - (186 - 68) / 256) < 1e-9);
    const poly = PM.candidatesVinePath(rect);
    for (const f of [0.15, 0.3, 0.55, 0.8, 1]) {
      const vine = PM.vineRevealPts(poly, f);
      for (const p of vine) {
        assert.ok(!PM.pointInRect(p, core),
          `藤蔓点 (${p.x.toFixed(1)},${p.y.toFixed(1)}) 侵入卡心 (progress=${f})`);
      }
    }
    for (const f of [0.2, 0.5, 0.8, 1]) {
      const particles = PM.particlesAlongPath(poly, 8, f, 7717);
      for (const p of particles) {
        assert.ok(!PM.pointInRect(p, core),
          `粒子 (${p.x.toFixed(1)},${p.y.toFixed(1)}) 侵入卡心 (progress=${f})`);
      }
    }
  }
});

// ---------- 5. 方向数量 / 角度 ----------
test('方向脚印：八向角度精确、数量恰为显式 footprintCount、casting 不泄露', () => {
  const anchor = { x: 200, y: 150 };
  for (const key of Object.keys(PM.DIRECTIONS)) {
    for (let n = 1; n <= 6; n++) {
      const s = PM.buildDirectionScene(
        { direction: key, footprintCount: n, anchor, stride: 30 }, 900);
      assert.equal(s.footprints.length, n, `${key} 脚印数量须恰为 ${n}`);
      const geo = PM.DIRECTIONS[key];
      s.footprints.forEach((fp, i) => {
        assert.ok(Math.abs(fp.angle - geo.angle) < 1e-9, `${key} 脚印角度须等于八向几何角`);
        const ex = anchor.x + geo.x * 30 * (i + 1);
        const ey = anchor.y + geo.y * 30 * (i + 1);
        assert.ok(Math.hypot(fp.x - ex, fp.y - ey) < 0.5,
          `${key} 脚印 ${i} 位置须在方向射线上（步距 30×${i + 1}）`);
        assert.ok(fp.visible, 'active 相位脚印须已浮现');
        assert.ok(fp.alpha > 0.3);
      });
      assert.ok(Math.abs(s.arrowAngle - geo.angle) < 1e-9);
    }
  }
  // casting 相位不泄露脚印（与 canvas-stage 同纪律）
  const cast = PM.buildDirectionScene(
    { direction: 'up', footprintCount: 2, anchor: { x: 0, y: 0 } }, 100);
  for (const fp of cast.footprints) assert.equal(fp.visible, false, 'casting 不得提前泄露脚印');
  // 终态：全部可见且醒目
  const term = PM.buildDirectionScene(
    { direction: 'up', footprintCount: 4, anchor: { x: 0, y: 0 } }, 1200);
  assert.equal(term.footprints.length, 4);
  for (const fp of term.footprints) {
    assert.ok(fp.visible && fp.alpha > 0.9, '终态脚印须全部可见');
  }
  assert.ok(term.arrowAlpha > 0.9, '终态保留八向箭头');
});

// ---------- 6. 精准双目标 ----------
test('精准双环：只在两个 revealedIds 上，环心/连线端点精确，数量错误即抛错', () => {
  const rects = [];
  for (let i = 0; i < 12; i++) {
    rects.push({ id: 'card-' + i, x: (i % 4) * 92, y: Math.floor(i / 4) * 112, w: 80, h: 100 });
  }
  const s = PM.buildRevealScene({ revealedIds: ['card-3', 'card-10'], rects }, 1200);
  assert.deepEqual(s.decoratedIds, ['card-3', 'card-10']);
  assert.equal(s.targets.length, 2);
  const a = rects[3], b = rects[10];
  assert.ok(Math.abs(s.targets[0].cx - (a.x + 40)) < 1e-9);
  assert.ok(Math.abs(s.targets[0].cy - (a.y + 50)) < 1e-9);
  assert.ok(Math.abs(s.targets[1].cx - (b.x + 40)) < 1e-9);
  assert.ok(Math.abs(s.targets[1].cy - (b.y + 50)) < 1e-9);
  for (const t of s.targets) {
    assert.ok(Math.abs(t.rOuter - (Math.min(80, 100) / 2 - 4)) < 1e-9, '外环半径=卡短边/2-4');
    assert.ok(Math.abs(t.rInner - (Math.min(80, 100) / 2 - 9)) < 1e-9, '内环半径=卡短边/2-9');
    assert.ok(t.rOuter > t.rInner, '双环须为内外两环');
  }
  assert.equal(s.link.x0, s.targets[0].cx);
  assert.equal(s.link.y0, s.targets[0].cy);
  assert.equal(s.link.x1, s.targets[1].cx);
  assert.equal(s.link.y1, s.targets[1].cy);
  assert.equal(s.link.drawF, 1, '终态连接完整');
  assert.equal(s.ringAlpha, 0.9, '终态双环全亮');
  // 输入纪律：恰好两张；缺目标抛错；数量错误抛错
  assert.throws(() => PM.buildRevealScene({ revealedIds: ['card-3'], rects }, 0), /revealedIds/);
  assert.throws(() => PM.buildRevealScene(
    { revealedIds: ['card-3', 'card-4', 'card-5'], rects }, 0), /revealedIds/);
  assert.throws(() => PM.buildRevealScene(
    { revealedIds: ['card-3', 'ghost'], rects }, 0), /ghost/);
});

// ---------- 7. 显式输入契约（不推导、不接游戏规则） ----------
test('只接受显式 candidateIds / direction+footprintCount / revealedIds，缺失即抛错', () => {
  const rects = [{ id: 'a', x: 0, y: 0, w: 80, h: 100 }, { id: 'b', x: 200, y: 0, w: 80, h: 100 }];
  assert.throws(() => PM.buildCandidatesScene({ rects }, 0), /candidateIds/);
  assert.throws(() => PM.buildCandidatesScene({ candidateIds: [], rects }, 0), /candidateIds/);
  assert.throws(() => PM.buildCandidatesScene({ candidateIds: ['a'] }, 0), /rects/);
  assert.throws(() => PM.buildDirectionScene({ direction: 'up' }, 0), /footprintCount/);
  assert.throws(() => PM.buildDirectionScene({ footprintCount: 2 }, 0), /direction/);
  assert.throws(() => PM.buildDirectionScene(
    { direction: 'north', footprintCount: 2, anchor: { x: 0, y: 0 } }, 0), /direction/);
  assert.throws(() => PM.buildDirectionScene(
    { direction: 'up', footprintCount: 0, anchor: { x: 0, y: 0 } }, 0), /footprintCount/);
  assert.throws(() => PM.buildDirectionScene(
    { direction: 'up', footprintCount: 2.5, anchor: { x: 0, y: 0 } }, 0), /footprintCount/);
  assert.throws(() => PM.buildRevealScene({ rects }, 0), /revealedIds/);
  // 不在 rects 的 id 不绘制，也绝不补充其它卡
  const s = PM.buildCandidatesScene({ candidateIds: ['a', 'zz'], rects }, 700);
  assert.deepEqual(s.decoratedIds, ['a'], 'decoratedIds 须是 candidateIds 与 rects 的显式交集');
  assert.ok(rects.every(r => s.decoratedIds.includes(r.id) || r.id === 'b'));
});

// ---------- 8. reducedMotion 直接绘制静态终态语义帧 ----------
test('reducedMotion：任意时刻直接等于终态静态语义帧（叶印/脚印/双环）', () => {
  const rects = [{ id: 'a', x: 0, y: 0, w: 80, h: 100 }];
  const base = { candidateIds: ['a'], rects };
  const rm = PM.buildCandidatesScene({ ...base, reducedMotion: true }, 5);
  const term = PM.buildCandidatesScene(base, 1200);
  assert.equal(rm.leafPrint, true, 'reducedMotion 候选直接呈叶印终态');
  assert.equal(rm.leafPrintAlpha, term.leafPrintAlpha);
  assert.deepEqual(rm.cards[0].vine, term.cards[0].vine, '终态藤蔓已退去（空/仅起点）');
  assert.deepEqual(rm.cards[0].particles, term.cards[0].particles);

  const dBase = { direction: 'up-right', footprintCount: 3, anchor: { x: 50, y: 60 } };
  const drm = PM.buildDirectionScene({ ...dBase, reducedMotion: true }, 10);
  const dterm = PM.buildDirectionScene(dBase, 1200);
  assert.deepEqual(drm.footprints, dterm.footprints, 'reducedMotion 脚印=终态全可见');
  assert.equal(drm.arrowAlpha, dterm.arrowAlpha);

  const rRects = [
    { id: 'x', x: 0, y: 0, w: 80, h: 100 },
    { id: 'y', x: 200, y: 0, w: 80, h: 100 },
  ];
  const rrm = PM.buildRevealScene({ revealedIds: ['x', 'y'], rects: rRects, reducedMotion: true }, 10);
  const rterm = PM.buildRevealScene({ revealedIds: ['x', 'y'], rects: rRects }, 1200);
  assert.equal(rrm.ringScale, rterm.ringScale);
  assert.equal(rrm.ringAlpha, rterm.ringAlpha);
  assert.equal(rrm.link.drawF, rterm.link.drawF);
  assert.equal(rrm.wingAlpha, rterm.wingAlpha);
});

// ---------- 9. manifest / 图集 / SHA 注册 ----------
test('manifest 登记资产与源 SHA：字节数/哈希逐文件一致，图集尺寸与 PNG 一致', () => {
  assert.equal(manifest.schema, 'memory-match.hints.atlas.v1');
  assert.equal(manifest.atlas.width, 384);
  assert.equal(manifest.atlas.height, 288);
  assert.equal(manifest.atlas.margin, 8);
  for (const [f, a] of Object.entries(manifest.assets)) {
    const buf = readFileSync(join(HERE, f));
    assert.equal(buf.length, a.bytes, `${f} 字节数不符`);
    assert.equal(sha256Of(buf), a.sha256, `${f} sha256 不符`);
  }
  assert.equal(manifest.generator_sha256,
    sha256Of(readFileSync(join(HERE, 'generate.mjs'))), 'generator 源 SHA 不符');
  assert.ok(manifest.sources['path-motion.js'], 'path-motion.js 须登记源 SHA');
  assert.equal(manifest.sources['path-motion.js'].sha256,
    sha256Of(readFileSync(join(HERE, 'path-motion.js'))), 'path-motion 源 SHA 不符');
  assert.ok(manifest.sources['hints.test.mjs'], '测试自身须登记源 SHA');

  const atlas = decodePng('sprites.png');
  assert.equal(atlas.w, manifest.atlas.width);
  assert.equal(atlas.h, manifest.atlas.height);

  const entries = Object.entries(manifest.atlas.sprites);
  assert.equal(entries.length, 5, '图集须含 5 个静态语义 sprite');
  const roles = entries.map(([, s]) => s.role).sort();
  assert.deepEqual(roles, ['candidate-final', 'direction-arrow', 'direction-footprint',
    'reveal-ring', 'reveal-wing'].sort());
  // cell 在图集内且互不重叠；src 在 cell 内且四周留 8px 透明边距
  for (const [id, sp] of entries) {
    const { cell, src } = sp;
    assert.ok(cell.x >= 0 && cell.y >= 0 && cell.x + cell.w <= atlas.w && cell.y + cell.h <= atlas.h,
      `${id} cell 越出图集`);
    assert.ok(src.x - cell.x >= 8 && src.y - cell.y >= 8 &&
      cell.x + cell.w - (src.x + src.w) >= 8 && cell.y + cell.h - (src.y + src.h) >= 8,
      `${id} 须带 ≥8px 透明边距`);
    assert.ok(occupiedPixels(atlas, src.x, src.y, src.w, src.h) >= 200,
      `${id} sprite 前景像素过少`);
    // 锚点落在 sprite 源区内
    assert.ok(sp.anchor.x >= src.x && sp.anchor.x < src.x + src.w &&
      sp.anchor.y >= src.y && sp.anchor.y < src.y + src.h, `${id} 锚点须在 sprite 内`);
  }
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i][1].cell, b = entries[j][1].cell;
      const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      assert.ok(!overlap, `${entries[i][0]} 与 ${entries[j][0]} cell 不得重叠`);
    }
  }
  // 透明边距：cell 与 src 之间的环形区域完全透明
  for (const [id, sp] of entries) {
    const { cell, src } = sp;
    assert.equal(regionTransparentRatio(atlas, cell.x, cell.y, src.x, cell.y + src.h), 1,
      `${id} 左边距须全透明`);
    assert.equal(regionTransparentRatio(atlas, src.x + src.w, cell.y, cell.x + cell.w, cell.y + cell.h), 1,
      `${id} 右边距须全透明`);
    assert.equal(regionTransparentRatio(atlas, cell.x, cell.y, cell.x + cell.w, src.y), 1,
      `${id} 上边距须全透明`);
    assert.equal(regionTransparentRatio(atlas, cell.x, src.y + src.h, cell.x + cell.w, cell.y + cell.h), 1,
      `${id} 下边距须全透明`);
  }
});

// ---------- 10. 候选叶印：复用 putong leaf-print 几何 + 卡心留空 ----------
test('leaf-print 复用 putong 几何（同路径序列+图集内平移），卡心留空 ≥95% 透明', () => {
  const putongPath = join(HERE, '..', '..', 'skill-lab', 'motion-assets', 'putong', 'leaf-print.svg');
  const putongSvg = readFileSync(putongPath, 'utf8');
  const atlasSvg = readFileSync(join(HERE, 'sprites.svg'), 'utf8');
  const putongPaths = [...putongSvg.matchAll(/<path d="([^"]+)"[^>]*fill=/g)].map(m => m[1]);
  const group = atlasSvg.match(/<g id="leaf-print"[^>]*>([\s\S]*?)<\/g>/);
  assert.ok(group, 'sprites.svg 须有 leaf-print sprite 分组');
  const myPaths = [...group[1].matchAll(/<path d="([^"]+)"/g)].map(m => m[1]);
  assert.equal(myPaths.length, putongPaths.length, 'leaf-print 形状序列长度须与 putong 一致');
  assert.ok(myPaths.length >= 40, '叶印须为完整多形状序列');
  const sp = manifest.atlas.sprites['leaf-print'];
  const offX = sp.src.x + sp.geomOffset.x;
  const offY = sp.src.y + sp.geomOffset.y;
  const toNums = (d) => d.replace(/[MLZ]/g, ' ').trim().split(/\s+/).map(Number);
  for (let i = 0; i < myPaths.length; i++) {
    const mine = toNums(myPaths[i]);
    const theirs = toNums(putongPaths[i]);
    assert.equal(mine.length, theirs.length, `第 ${i} 形坐标数不一致`);
    for (let k = 0; k < mine.length; k++) {
      const want = theirs[k] + (k % 2 === 0 ? offX : offY);
      assert.ok(Math.abs(mine[k] - want) < 0.11,
        `leaf-print 第 ${i} 形第 ${k} 坐标须与 putong 几何一致（平移 ${offX},${offY}）`);
    }
  }
  // 图集上的叶印：卡心核心区保持透明（卡面内容/文字安全区）
  const atlas = decodePng('sprites.png');
  const fx0 = offX + Math.round(52), fy0 = offY + Math.round(68);
  const fx1 = offX + Math.round(140), fy1 = offY + Math.round(186);
  const ratio = regionTransparentRatio(atlas, fx0, fy0, fx1, fy1);
  assert.ok(ratio >= 0.95, `leaf-print 卡心透明度 ${(ratio * 100).toFixed(1)}%（须 ≥95%）`);
  // 锚点=卡中心：src + geomOffset + (96,128)
  assert.equal(sp.anchor.x, offX + 96);
  assert.equal(sp.anchor.y, offY + 128);
  // 前景非空：半透明叶印像素充足
  assert.ok(occupiedPixels(atlas, sp.src.x, sp.src.y, sp.src.w, sp.src.h) >= 1200,
    '叶印前景像素过少（空轮廓）');
});

// ---------- 11. proof.svg：三类终态与卡心留空 ----------
test('proof.svg 展示三类终态及卡心留空', () => {
  const proof = readFileSync(join(HERE, 'proof.svg'), 'utf8');
  assert.ok(proof.includes('viewBox="0 0 900 340"'), 'proof 尺寸契约');
  assert.ok(proof.includes('候选终态'), '须含候选终态面板');
  assert.ok(proof.includes('方向终态'), '须含方向终态面板');
  assert.ok(proof.includes('精准终态'), '须含精准终态面板');
  assert.ok(proof.includes('卡心留空'), '须标注卡心留空');
  assert.ok(proof.includes('stroke-dasharray'), '卡心留空须以虚线标注');
  assert.ok(proof.includes('path-motion.js'), '须注明运动为程序化非序列帧');
  assert.ok((proof.match(/<path d=/g) || []).length >= 100, 'proof 须含真实矢量形状');
  assert.ok(manifest.assets['proof.svg'], 'proof.svg 须登记 SHA');
});

// ---------- 12. preview-data 与 manifest 图集同步 ----------
test('preview-data.js 的 sprites 表与 manifest atlas 逐字段同步，三场景输入显式合法', () => {
  const code = readFileSync(join(HERE, 'preview-data.js'), 'utf8');
  const fn = new Function(code + '\n;return (typeof self !== "undefined" ? self : globalThis).PreviewData;');
  const data = fn();
  try {
    const spriteIds = Object.keys(data.sprites).sort();
    assert.deepEqual(spriteIds, Object.keys(manifest.atlas.sprites).sort(),
      'preview sprites 键集须与 manifest 一致');
    for (const id of spriteIds) {
      assert.deepEqual(data.sprites[id].cell, manifest.atlas.sprites[id].cell, `${id} cell 不同步`);
      assert.deepEqual(data.sprites[id].src, manifest.atlas.sprites[id].src, `${id} src 不同步`);
      assert.deepEqual(data.sprites[id].anchor, manifest.atlas.sprites[id].anchor, `${id} anchor 不同步`);
    }
    const ids = data.scenarios.map(s => s.id);
    assert.deepEqual(ids, ['candidates', 'direction', 'reveal'], 'preview 须覆盖三类场景');
    const candidates = data.scenarios[0];
    assert.ok(Array.isArray(candidates.input.candidateIds) && candidates.input.candidateIds.length > 0,
      '候选场景须显式 candidateIds');
    const cardIds = new Set(data.cards.map(c => c.id));
    for (const id of candidates.input.candidateIds) assert.ok(cardIds.has(id));
    const direction = data.scenarios[1];
    assert.ok(Object.prototype.hasOwnProperty.call(PM.DIRECTIONS, direction.input.direction),
      '方向场景 direction 须为八向键');
    assert.equal(direction.input.footprintCount, 3, '方向场景须显式 footprintCount');
    assert.ok(cardIds.has(direction.input.anchorId));
    const reveal = data.scenarios[2];
    assert.equal(reveal.input.revealedIds.length, 2, '精准场景 revealedIds 须恰好两张');
    for (const id of reveal.input.revealedIds) assert.ok(cardIds.has(id));
  } finally {
    delete globalThis.PreviewData;
  }
});

// ---------- 13. 幂等再生成（确定性 + SHA 稳定） ----------
test('generate.mjs 幂等：再运行后全部产物逐字节不变', () => {
  const files = ['sprites.png', 'sprites.svg', 'proof.svg', 'manifest.json'];
  const before = files.map(f => sha256Of(readFileSync(join(HERE, f))));
  const run = spawnSync(process.execPath, [join(HERE, 'generate.mjs')], { encoding: 'utf8' });
  assert.equal(run.status, 0, `generate.mjs 再运行失败: ${run.stderr}`);
  const after = files.map(f => sha256Of(readFileSync(join(HERE, f))));
  assert.deepEqual(after, before, '再生成产物须逐字节一致（固定种子确定性）');
});



#!/usr/bin/env node
// 蒲瞳（putong）枝桠生长原创素材与分镜契约生成器
//
// 契约（见 design 决策：n-mwp0a4cfvyog）：
//   petMotion = leaf-gaze   —— 宠物转身蓄力时，周围枝桠 3 阶段生长（真实枝杈/卷须/多层叶片）
//   boardTheme = leaf-scan  —— 候选卡边缘藤蔓 3 阶段缠绕，最终退去留叶印，卡心始终透亮
//
// 产出：
//   *.svg  矢量源（与 PNG 同一几何模型，可再编辑/再栅格化）
//   *.png  透明 RGBA PNG（纯 Node 扫描线填充 + 4x 超采样抗锯齿，零外部依赖）
//   manifest.json  登记 petMotion/boardTheme 序列、阶段时长比例、素材尺寸/透明度/哈希
//
// 全部几何为程序化原创（固定种子，确定性、幂等），不下载任何素材。

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));

// ---------- 画布 ----------
const PET_W = 256;   // leaf-gaze：宠物周围枝桠
const PET_H = 256;
const BOARD_W = 192; // leaf-scan：候选卡藤蔓
const BOARD_H = 256;
const SS = 4;        // 超采样倍率（抗锯齿）

// ---------- 调色板（蒲瞳森绿系，原创） ----------
const PAL = {
  stemDark:  [46, 92, 44, 255],   // 茎干深色
  stem:      [62, 118, 58, 255],   // 茎干亮芯
  leafDark:  [58, 120, 54, 255],   // 叶底层
  leafMid:   [86, 154, 80, 255],   // 叶中层
  leafLight: [124, 192, 116, 255], // 叶面浅层
  leafTop:   [164, 216, 152, 255], // 叶尖高光层
  tendril:   [98, 162, 94, 255],   // 卷须
  printLeaf: [132, 178, 128, 176], // 叶印（半透明）
  printVein: [100, 144, 96, 176],  // 叶印叶脉
};

// ---------- 留空区（演出不能遮挡的本体/信息） ----------
const PET_HOLLOW = { x: 128, y: 146, r: 60 };              // 蒲瞳本体所在圆
const CARD_CORE = { x0: 52, y0: 68, x1: 140, y1: 186 };    // 候选卡文字/图案核心区

// ---------- 分镜阶段参数 ----------
const GAZE_STAGES = [
  { stemFrac: 0.42, branches: 1, leafEvery: 34, leafScale: 0.55, tendrils: 1, widthScale: 0.7,
    note: '萌芽：两株短枝自宠物左右探出，嫩叶初展，卷须轻探' },
  { stemFrac: 0.72, branches: 3, leafEvery: 26, leafScale: 0.82, tendrils: 2, widthScale: 0.88,
    note: '抽条：枝桠攀高分出侧杈，多层叶簇渐成，卷须成螺' },
  { stemFrac: 1.0, branches: 5, leafEvery: 20, leafScale: 1.0, tendrils: 3, widthScale: 1.0,
    note: '成荫：枝桠绕过顶端合抱成环，叶簇最盛，宠物居中透出' },
];
const SCAN_STAGES = [
  { frac: 0.24, leafEvery: 30, leafScale: 0.7, tendrils: 1,
    note: '入帧：藤蔓自卡底钻入，贴边攀出第一道弯' },
  { frac: 0.62, leafEvery: 24, leafScale: 0.85, tendrils: 2,
    note: '缠边：藤蔓绕左缘上行翻过顶角，叶芽沿线绽开' },
  { frac: 1.0, leafEvery: 19, leafScale: 1.0, tendrils: 3,
    note: '满缠：藤蔓合拢整圈边框，卡心始终透亮可读' },
];

// ---------- 序列时长比例 / 叠加透明度（分镜契约数值） ----------
const GAZE_SEQ = { totalMs: 1500, stages: [
  { id: 'leaf-gaze-stage-1', durationRatio: 0.20, opacity: 0.92 },
  { id: 'leaf-gaze-stage-2', durationRatio: 0.32, opacity: 0.96 },
  { id: 'leaf-gaze-stage-3', durationRatio: 0.48, opacity: 1.0 },
] };
const SCAN_SEQ = { totalMs: 1800, stages: [
  { id: 'leaf-scan-stage-1', durationRatio: 0.18, opacity: 0.90 },
  { id: 'leaf-scan-stage-2', durationRatio: 0.28, opacity: 0.95 },
  { id: 'leaf-scan-stage-3', durationRatio: 0.30, opacity: 1.0 },
], final: { id: 'leaf-print', durationRatio: 0.24, opacity: 0.90,
  note: '退去：藤蔓隐没，沿线留下半透明叶印，卡片恢复可读' } };

// ---------- 确定性随机 ----------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- 贝塞尔 ----------
function cubicPt(p0, p1, p2, p3, t) {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return { x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
           y: a * p0.y + b * p1.y + c * p2.y + d * p3.y };
}
function sampleCubic(p0, p1, p2, p3, n) {
  const out = [];
  for (let i = 0; i <= n; i++) out.push(cubicPt(p0, p1, p2, p3, i / n));
  return out;
}
// 链式贝塞尔控制点：[P0, C1,C2,P1, C1,C2,P2, ...] → 折线
function chainPoints(ctrl, seg) {
  const pts = [];
  for (let i = 0; i + 3 < ctrl.length; i += 3) {
    const s = sampleCubic(ctrl[i], ctrl[i + 1], ctrl[i + 2], ctrl[i + 3], seg);
    if (i === 0) pts.push(s[0]);
    for (let j = 1; j < s.length; j++) pts.push(s[j]);
  }
  return pts;
}

// ---------- 折线工具 ----------
function polylineInfo(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  }
  return cum;
}
function truncateAt(pts, cum, frac) {
  const total = cum[cum.length - 1];
  const target = total * frac;
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (cum[i] <= target) out.push(pts[i]);
    else {
      const t = (target - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
      out.push({ x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t,
                 y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t });
      break;
    }
  }
  return out;
}
function pointAtDist(pts, cum, dist) {
  const total = cum[cum.length - 1];
  const d = Math.max(0, Math.min(total - 0.001, dist));
  let i = 1;
  while (i < cum.length - 1 && cum[i] < d) i++;
  const t = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
  const p = pts[i - 1], q = pts[i];
  return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t,
           angle: Math.atan2(q.y - p.y, q.x - p.x) };
}
// 变径描边：沿折线法线偏移出的闭合带状多边形（w0→w1 渐细）
function ribbon(pts, w0, w1) {
  const n = pts.length;
  if (n < 2) return pts.slice();
  const left = [], right = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b.x - a.x, dy = b.y - a.y;
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    const w = (w0 + (w1 - w0) * (i / (n - 1))) / 2;
    left.push({ x: pts[i].x - dy * w, y: pts[i].y + dx * w });
    right.push({ x: pts[i].x + dy * w, y: pts[i].y - dx * w });
  }
  return left.concat(right.reverse());
}
function transformPts(pts, cx, cy, angle, scale = 1) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return pts.map(p => ({ x: cx + (p.x * c - p.y * s) * scale,
                         y: cy + (p.x * s + p.y * c) * scale }));
}
function centroidOf(pts) {
  let x = 0, y = 0;
  for (const p of pts) { x += p.x; y += p.y; }
  return { x: x / pts.length, y: y / pts.length };
}
function inHollow(sh) {
  const c = centroidOf(sh.pts);
  return Math.hypot(c.x - PET_HOLLOW.x, c.y - PET_HOLLOW.y) < PET_HOLLOW.r + 7;
}
function inCardCore(sh) {
  const c = centroidOf(sh.pts);
  return c.x > CARD_CORE.x0 - 5 && c.x < CARD_CORE.x1 + 5 &&
         c.y > CARD_CORE.y0 - 5 && c.y < CARD_CORE.y1 + 5;
}

// ---------- 叶片（多层轮廓 + 叶脉） ----------
function leafOutline(len, wid) {
  const top = sampleCubic({ x: 0, y: 0 }, { x: len * 0.26, y: -wid },
    { x: len * 0.74, y: -wid * 0.86 }, { x: len, y: 0 }, 12);
  const bot = sampleCubic({ x: len, y: 0 }, { x: len * 0.72, y: wid * 0.74 },
    { x: len * 0.3, y: wid * 0.9 }, { x: 0, y: 0 }, 12);
  return top.concat(bot);
}
function midveinPts(len) {
  return sampleCubic({ x: len * 0.06, y: 0 }, { x: len * 0.35, y: len * 0.015 },
    { x: len * 0.7, y: -len * 0.01 }, { x: len * 0.94, y: 0 }, 6);
}
function sideVeinLocal(len, wid, t, s) {
  const x0 = len * t;
  return [
    { x: x0, y: 0 },
    { x: x0 + 0.45 * wid, y: 0.52 * wid * s },
    { x: x0 + 0.95 * wid, y: 0.98 * wid * s },
  ];
}
// mode: 'full' —— 深底/中/浅/叶尖高光 4 层轮廓 + 主脉 + 3 对侧脉
// mode: 'print' —— 叶印：单层半透明剪影 + 主脉 + 2 侧脉
function buildLeaf(cx, cy, angle, len, wid, mode = 'full') {
  const out = [];
  const outline = leafOutline(len, wid);
  if (mode === 'print') {
    out.push({ pts: transformPts(outline, cx, cy, angle), color: PAL.printLeaf });
    out.push({ pts: ribbon(transformPts(midveinPts(len), cx, cy, angle), 1.6, 0.5), color: PAL.printVein });
    for (const t of [0.34, 0.56]) {
      out.push({ pts: ribbon(transformPts(sideVeinLocal(len, wid, t, 1), cx, cy, angle), 0.9, 0.3), color: PAL.printVein });
    }
    return out;
  }
  const rot = (pts, s, dx = 0) =>
    transformPts(pts.map(p => ({ x: p.x * s + dx, y: p.y * s })), cx, cy, angle);
  out.push({ pts: rot(outline, 1.0), color: PAL.leafDark });
  out.push({ pts: rot(outline, 0.8), color: PAL.leafMid });
  out.push({ pts: rot(outline, 0.55), color: PAL.leafLight });
  out.push({ pts: rot(outline, 0.3, len * 0.45), color: PAL.leafTop });
  out.push({ pts: ribbon(transformPts(midveinPts(len), cx, cy, angle), 1.3, 0.45), color: PAL.stemDark });
  for (const [t, s] of [[0.32, 1], [0.52, -1], [0.72, 1]]) {
    out.push({ pts: ribbon(transformPts(sideVeinLocal(len, wid, t, s), cx, cy, angle), 0.85, 0.3), color: PAL.leafDark });
  }
  return out;
}

// ---------- 卷须（先直伸后角速度渐增收敛成螺旋） ----------
function tendrilChain(x, y, angle, len, curl) {
  const pts = [];
  const straight = len * 0.4;
  const dx = Math.cos(angle), dy = Math.sin(angle);
  for (let s = 0; s <= straight; s += 3.5) pts.push({ x: x + dx * s, y: y + dy * s });
  let px = x + dx * straight, py = y + dy * straight, th = angle;
  const steps = Math.round(30 + (len / 30) * 18);
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    th += curl * 0.16 * (0.5 + t * 1.6);
    const adv = 3.4 * (1 - t * 0.55);
    px += Math.cos(th) * adv; py += Math.sin(th) * adv;
    pts.push({ x: px, y: py });
  }
  return pts;
}
function tendrilShape(x, y, angle, len, curl, ws = 1) {
  return { pts: ribbon(tendrilChain(x, y, angle, len, curl), 2.2 * ws, 0.5 * ws), color: PAL.tendril };
}

// ---------- 宠物周围枝桠（leaf-gaze） ----------
// 主茎贝塞尔链：从底部角落绕开宠物留空区向上合抱（side=-1 左株，+1 为镜像右株）
function plantChain(side) {
  const left = [
    { x: 28, y: 250 },
    { x: 12, y: 208 }, { x: 14, y: 158 }, { x: 32, y: 118 },
    { x: 50, y: 84 }, { x: 76, y: 58 }, { x: 106, y: 44 },
    { x: 130, y: 36 }, { x: 150, y: 40 }, { x: 158, y: 52 },
  ];
  return side < 0 ? left : left.map(p => ({ x: PET_W - p.x, y: p.y }));
}
function branchChain(base, angle, len, bend) {
  return [
    base,
    { x: base.x + Math.cos(angle - bend * 0.3) * len * 0.35,
      y: base.y + Math.sin(angle - bend * 0.3) * len * 0.35 },
    { x: base.x + Math.cos(angle + bend) * len * 0.7,
      y: base.y + Math.sin(angle + bend) * len * 0.7 },
    { x: base.x + Math.cos(angle + bend * 1.6) * len,
      y: base.y + Math.sin(angle + bend * 1.6) * len },
  ];
}
// 远离宠物留空区的方位符号：主茎切向 × (节点-留空中心) 的叉积符号
function outwardSign(node) {
  const vx = node.x - PET_HOLLOW.x, vy = node.y - PET_HOLLOW.y;
  return Math.sign(Math.cos(node.angle) * vy - Math.sin(node.angle) * vx) || 1;
}
function buildPlant(cfg, side, seed) {
  const rng = mulberry32(seed);
  const shapes = [];
  const fullPts = chainPoints(plantChain(side), 18);
  const cum = polylineInfo(fullPts);
  const stemPts = truncateAt(fullPts, cum, cfg.stemFrac);
  const stemCum = polylineInfo(stemPts);
  const stemLen = stemCum[stemCum.length - 1];
  const ws = cfg.widthScale;
  // 双层茎（深色轮廓 + 亮芯）
  shapes.push({ pts: ribbon(stemPts, 5.4 * ws, 2.0 * ws), color: PAL.stemDark });
  shapes.push({ pts: ribbon(stemPts, 3.4 * ws, 1.1 * ws), color: PAL.stem });
  // 主茎叶片：外向大叶 / 内向小叶交替
  let d = 16, li = 0;
  while (d < stemLen - 6) {
    const n = pointAtDist(stemPts, stemCum, d);
    const s = outwardSign(n);
    const outward = li % 2 === 0;
    const ang = n.angle + (outward ? s : -s) * (0.6 + rng() * 0.3);
    const len = 30 * cfg.leafScale * (outward ? 1 : 0.66) * (0.9 + rng() * 0.25);
    shapes.push(...buildLeaf(n.x, n.y, ang, len, len * 0.42));
    d += cfg.leafEvery; li++;
  }
  // 侧杈（枝杈结构）
  const branchTips = [];
  for (let bi = 0; bi < cfg.branches; bi++) {
    const frac = cfg.branches === 1 ? 0.55 : 0.28 + 0.6 * (bi / (cfg.branches - 1));
    const bd = stemLen * (frac + (rng() - 0.5) * 0.08);
    const n = pointAtDist(stemPts, stemCum, Math.min(bd, stemLen - 4));
    const s = outwardSign(n);
    const baseAng = n.angle + s * (0.35 + rng() * 0.3);
    const bend = (0.5 + rng() * 0.4) * s;
    const blen = (46 + rng() * 22) * cfg.leafScale;
    const bpts = chainPoints(branchChain({ x: n.x, y: n.y }, baseAng, blen, bend), 10);
    shapes.push({ pts: ribbon(bpts, 2.6 * ws, 0.9 * ws), color: PAL.stemDark });
    const bcum = polylineInfo(bpts);
    const bl = bcum[bcum.length - 1];
    let dd = 9, ali = 0;
    while (dd < bl - 5) {
      const m = pointAtDist(bpts, bcum, dd);
      const ba = m.angle + (ali % 2 ? 1 : -1) * (0.7 + rng() * 0.25);
      const ll = 24 * cfg.leafScale * (0.85 + rng() * 0.3);
      shapes.push(...buildLeaf(m.x, m.y, ba, ll, ll * 0.4));
      dd += 16; ali++;
    }
    const tip = bpts[bpts.length - 1];
    shapes.push(...buildLeaf(tip.x, tip.y, baseAng + bend * 1.4,
      26 * cfg.leafScale * (0.9 + rng() * 0.2), 11 * cfg.leafScale));
    branchTips.push({ x: tip.x, y: tip.y, angle: baseAng + bend * 1.6 });
  }
  // 卷须：优先绑在杈尖，不足时绑主茎上部节点
  const anchors = branchTips.slice();
  while (anchors.length < cfg.tendrils) {
    const n = pointAtDist(stemPts, stemCum, stemLen * (0.5 + rng() * 0.45));
    anchors.push({ x: n.x, y: n.y, angle: n.angle });
  }
  for (let ti = 0; ti < cfg.tendrils; ti++) {
    const a = anchors[ti % anchors.length];
    shapes.push(tendrilShape(a.x, a.y, a.angle + (rng() - 0.5) * 0.6,
      30 + rng() * 16, rng() > 0.5 ? 1 : -1, ws));
  }
  return shapes;
}
// 小草簇（stage≥2 底部点缀）
function tuft(x, y, scale) {
  const out = [];
  for (const a of [-1.95, -1.57, -1.2]) {
    out.push(...buildLeaf(x, y, a, 20 * scale, 8.5 * scale));
  }
  return out;
}
// 顶端叶簇（stage 3 合抱）
function cluster(x, y, baseAng, scale) {
  const out = [];
  for (const da of [-0.5, -0.05, 0.42]) {
    out.push(...buildLeaf(x, y, baseAng + da, 27 * scale, 11 * scale));
  }
  return out;
}
function buildLeafGaze(stage) {
  const cfg = GAZE_STAGES[stage - 1];
  const shapes = [];
  shapes.push(...buildPlant(cfg, -1, 7717 + stage * 101));
  shapes.push(...buildPlant(cfg, +1, 9923 + stage * 101));
  if (stage >= 2) {
    shapes.push(...tuft(70, 252, 0.75 * cfg.leafScale));
    shapes.push(...tuft(186, 252, 0.75 * cfg.leafScale));
  }
  if (stage === 3) {
    shapes.push(...cluster(104, 44, Math.PI * 0.62, cfg.leafScale));
    shapes.push(...cluster(152, 42, Math.PI * 0.38, cfg.leafScale));
  }
  return shapes.filter(sh => !inHollow(sh));
}

// ---------- 候选卡藤蔓（leaf-scan） ----------
// 藤蔓中心线：自卡底中央入帧，贴边绕整圈（始终让开卡心核心区）
const VINE_CTRL = [
  { x: 96, y: 250 },
  { x: 70, y: 246 }, { x: 42, y: 236 }, { x: 26, y: 212 },
  { x: 12, y: 184 }, { x: 12, y: 120 }, { x: 22, y: 76 },
  { x: 30, y: 46 }, { x: 46, y: 24 }, { x: 78, y: 18 },
  { x: 112, y: 13 }, { x: 142, y: 17 }, { x: 162, y: 30 },
  { x: 180, y: 44 }, { x: 182, y: 88 }, { x: 174, y: 124 },
  { x: 168, y: 158 }, { x: 152, y: 186 }, { x: 128, y: 198 },
];
const CARD_CENTER = { x: BOARD_W / 2, y: BOARD_H / 2 };
// 选叶尖离卡心更远的一侧
function leafSideAway(n, len) {
  const d = (a) => Math.hypot(n.x + Math.cos(a) * len - CARD_CENTER.x,
    n.y + Math.sin(a) * len - CARD_CENTER.y);
  return d(n.angle + 0.62) >= d(n.angle - 0.62) ? 1 : -1;
}
function vineFullPts() {
  return chainPoints(VINE_CTRL, 16);
}
function buildVine(stage) {
  const cfg = SCAN_STAGES[stage - 1];
  const rng = mulberry32(5501 + stage * 131);
  const shapes = [];
  const full = vineFullPts();
  const cum = polylineInfo(full);
  const vinePts = truncateAt(full, cum, cfg.frac);
  const vcum = polylineInfo(vinePts);
  const vlen = vcum[vcum.length - 1];
  // 双层藤蔓
  shapes.push({ pts: ribbon(vinePts, 4.4, 2.2), color: PAL.stemDark });
  shapes.push({ pts: ribbon(vinePts, 2.8, 1.2), color: PAL.stem });
  // 沿线叶片（朝外侧绽开）
  let d = 18, i = 0;
  while (d < vlen - 10) {
    const n = pointAtDist(vinePts, vcum, d);
    const len = 26 * cfg.leafScale * (0.85 + rng() * 0.3);
    const side = leafSideAway(n, len);
    const ang = n.angle + side * (0.55 + rng() * 0.25);
    shapes.push(...buildLeaf(n.x, n.y, ang, len, len * 0.42));
    if (i % 4 === 3) { // 偶发对生小叶
      shapes.push(...buildLeaf(n.x, n.y, ang - side * 1.1, len * 0.6, len * 0.26));
    }
    d += cfg.leafEvery; i++;
  }
  // 角落叶簇（stage≥2 顶左角 / stage3 顶右角 + 底右）
  if (stage >= 2) {
    for (const da of [-0.5, -0.05, 0.42]) {
      shapes.push(...buildLeaf(38, 30, Math.PI * 0.75 + da, 25 * cfg.leafScale, 10 * cfg.leafScale));
    }
  }
  if (stage === 3) {
    for (const da of [-0.45, 0, 0.4]) {
      shapes.push(...buildLeaf(158, 36, Math.PI * 0.25 + da, 25 * cfg.leafScale, 10 * cfg.leafScale));
      shapes.push(...buildLeaf(150, 220, -Math.PI * 0.35 + da, 23 * cfg.leafScale, 9.5 * cfg.leafScale));
    }
  }
  // 卷须
  for (let ti = 0; ti < cfg.tendrils; ti++) {
    const td = vlen * (0.3 + 0.55 * ((ti + 0.5) / cfg.tendrils)) * (0.9 + rng() * 0.2);
    const n = pointAtDist(vinePts, vcum, Math.min(td, vlen - 6));
    const side = leafSideAway(n, 30);
    shapes.push(tendrilShape(n.x, n.y, n.angle + side * 0.7,
      26 + rng() * 14, side, 1));
  }
  // 末梢小卷
  const tip = vinePts[vinePts.length - 1];
  const tipAng = Math.atan2(tip.y - vinePts[vinePts.length - 2].y, tip.x - vinePts[vinePts.length - 2].x);
  shapes.push(tendrilShape(tip.x, tip.y, tipAng, 24, 1, 0.9));
  return shapes.filter(sh => !inCardCore(sh));
}
// ---------- 叶印（藤蔓退去后的最终画面） ----------
function buildLeafPrint() {
  const rng = mulberry32(4242);
  const shapes = [];
  const pts = vineFullPts();
  const cum = polylineInfo(pts);
  const total = cum[cum.length - 1];
  const marks = 9;
  for (let k = 0; k < marks; k++) {
    const d = total * (k + 0.7) / marks;
    const n = pointAtDist(pts, cum, d);
    const len = 30 + rng() * 8;
    const side = leafSideAway(n, len);
    const ang = n.angle + side * (0.5 + rng() * 0.3);
    shapes.push(...buildLeaf(n.x, n.y, ang, len, len * 0.44, 'print'));
    if (k % 3 === 1) {
      shapes.push(...buildLeaf(n.x, n.y, ang + side * 0.9, len * 0.6, len * 0.26, 'print'));
    }
  }
  return shapes.filter(sh => !inCardCore(sh));
}

// ---------- 栅格化（扫描线填充 + 4x 超采样，预乘 alpha 混合） ----------
function fillPolygon(buf, W, H, sh) {
  const pts = sh.pts;
  const n = pts.length;
  if (n < 3) return;
  let ymin = Infinity, ymax = -Infinity;
  const edges = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    if (p.y === q.y) continue;
    edges.push([p, q, 1 / (q.y - p.y)]);
    if (p.y < ymin) ymin = p.y;
    if (p.y > ymax) ymax = p.y;
  }
  if (!edges.length) return;
  const [r, g, b, a] = sh.color;
  const sa = a / 255;
  const y0 = Math.max(0, Math.floor(ymin));
  const y1 = Math.min(H - 1, Math.ceil(ymax));
  const xs = [];
  for (let y = y0; y <= y1; y++) {
    const yc = y + 0.5;
    xs.length = 0;
    for (const [p, q, inv] of edges) {
      if ((p.y <= yc && q.y > yc) || (q.y <= yc && p.y > yc)) {
        xs.push(p.x + (yc - p.y) * (q.x - p.x) * inv);
      }
    }
    if (xs.length < 2) continue;
    xs.sort((u, v) => u - v);
    const row = y * W * 4;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      let x0 = Math.ceil(xs[k] - 0.5);
      let x1 = Math.floor(xs[k + 1] - 0.5);
      if (x1 < x0) continue;
      x0 = Math.max(0, x0); x1 = Math.min(W - 1, x1);
      for (let x = x0; x <= x1; x++) {
        const idx = row + x * 4;
        const k1 = 1 - buf[idx + 3]; // 目标 alpha（0..1）的补
        buf[idx] += r * sa * k1;
        buf[idx + 1] += g * sa * k1;
        buf[idx + 2] += b * sa * k1;
        buf[idx + 3] += sa * k1;
      }
    }
  }
}
function rasterize(shapes, w, h) {
  const W = w * SS, H = h * SS;
  const buf = new Float64Array(W * H * 4);
  // 多边形坐标是画布单位，先放大到超采样网格
  for (const sh of shapes) {
    const scaled = { color: sh.color, pts: sh.pts.map(p => ({ x: p.x * SS, y: p.y * SS })) };
    fillPolygon(buf, W, H, scaled);
  }
  const out = Buffer.alloc(w * h * 4);
  const area = SS * SS;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let ra = 0, ga = 0, ba = 0, aa = 0;
      for (let dy = 0; dy < SS; dy++) {
        const row = ((y * SS + dy) * W + x * SS) * 4;
        for (let dx = 0; dx < SS; dx++) {
          const idx = row + dx * 4;
          ra += buf[idx]; ga += buf[idx + 1]; ba += buf[idx + 2]; aa += buf[idx + 3];
        }
      }
      const o = (y * w + x) * 4;
      const A = aa / area;
      out[o + 3] = Math.max(0, Math.min(255, Math.round(A * 255)));
      if (aa > 1e-6) {
        out[o] = Math.max(0, Math.min(255, Math.round(ra / aa)));
        out[o + 1] = Math.max(0, Math.min(255, Math.round(ga / aa)));
        out[o + 2] = Math.max(0, Math.min(255, Math.round(ba / aa)));
      }
    }
  }
  return out;
}

// ---------- PNG 编码（RGBA8，filter 0，zlib） ----------
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c;
  }
  return t;
})();
function crc32(buf, start = 0, end = buf.length) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out, 4, 8 + data.length), 8 + data.length);
  return out;
}
function encodePNG(rgba, w, h) {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0; // filter type 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // color type RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- SVG 矢量源（与 PNG 同一几何） ----------
function fmtNum(n) {
  return (Math.round(n * 10) / 10).toString();
}
function svgOf(shapes, w, h, title) {
  const body = shapes.map(sh => {
    const [r, g, b, a] = sh.color;
    const d = 'M' + sh.pts.map(p => `${fmtNum(p.x)} ${fmtNum(p.y)}`).join('L') + 'Z';
    const op = a < 255 ? ` fill-opacity="${(a / 255).toFixed(3)}"` : '';
    return `  <path d="${d}" fill="rgb(${r},${g},${b})"${op}/>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <title>${title}</title>
${body}
</svg>
`;
}

// ---------- 产出计划 ----------
const PLAN = [
  { id: 'leaf-gaze-stage-1', kind: 'gaze', stage: 1 },
  { id: 'leaf-gaze-stage-2', kind: 'gaze', stage: 2 },
  { id: 'leaf-gaze-stage-3', kind: 'gaze', stage: 3 },
  { id: 'leaf-scan-stage-1', kind: 'scan', stage: 1 },
  { id: 'leaf-scan-stage-2', kind: 'scan', stage: 2 },
  { id: 'leaf-scan-stage-3', kind: 'scan', stage: 3 },
  { id: 'leaf-print', kind: 'print', stage: 0 },
];
function sha256Of(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

// ---------- 主流程 ----------
function main() {
  mkdirSync(HERE, { recursive: true });
  // 幂等清理：删除不属于本契约的陈旧产物
  const keep = new Set(PLAN.flatMap(p => [`${p.id}.png`, `${p.id}.svg`]).concat(['manifest.json']));
  for (const f of readdirSync(HERE)) {
    if ((f.endsWith('.png') || f.endsWith('.svg')) && !keep.has(f)) {
      rmSync(join(HERE, f));
      console.log(`cleaned stale: ${f}`);
    }
  }
  const stats = {};
  for (const item of PLAN) {
    const shapes = item.kind === 'gaze' ? buildLeafGaze(item.stage)
      : item.kind === 'scan' ? buildVine(item.stage)
      : buildLeafPrint();
    const w = item.kind === 'gaze' ? PET_W : BOARD_W;
    const h = item.kind === 'gaze' ? PET_H : BOARD_H;
    const png = encodePNG(rasterize(shapes, w, h), w, h);
    writeFileSync(join(HERE, `${item.id}.png`), png);
    writeFileSync(join(HERE, `${item.id}.svg`), svgOf(shapes, w, h, item.id));
    stats[item.id] = { shapes: shapes.length, w, h, bytes: png.length };
    console.log(`built ${item.id}.png/.svg  ${w}x${h}  shapes=${shapes.length}  png=${png.length}B`);
  }
  // 逐文件资产登记（尺寸/字节数/sha256），与序列引用一一对应
  const assets = {};
  for (const item of PLAN) {
    const w = item.kind === 'gaze' ? PET_W : BOARD_W;
    const h = item.kind === 'gaze' ? PET_H : BOARD_H;
    const role = item.kind === 'gaze' ? 'leaf-gaze' : (item.kind === 'scan' ? 'leaf-scan' : 'leaf-scan-final');
    for (const ext of ['png', 'svg']) {
      const buf = readFileSync(join(HERE, `${item.id}.${ext}`));
      assets[`${item.id}.${ext}`] = {
        width: w, height: h, bytes: buf.length, sha256: sha256Of(buf),
        kind: ext, role,
      };
    }
  }
  const manifest = {
    schema: 'memory-match.putong.motion-assets.v1',
    pet: 'putong',
    petMotion: 'leaf-gaze',
    boardTheme: 'leaf-scan',
    source_policy: '程序化原创矢量几何（固定种子确定性生成）；零外部素材、零网络下载；SVG 与 PNG 出自同一几何模型',
    render: {
      rasterizer: 'pure-node scanline fill + 4x supersampling (premultiplied alpha)',
      png: 'RGBA8 / zlib deflate / filter 0',
      supersample: SS,
    },
    embed_hint: 'build.mjs 内嵌时读取本目录 *.png 以 base64 data URI 注入；*.svg 为同几何矢量源，供重编辑或再栅格化',
    generator: 'generate.mjs',
    generator_sha256: sha256Of(readFileSync(fileURLToPath(import.meta.url))),
    assets,
    sequences: {
      'leaf-gaze': {
        role: 'petMotion',
        canvas: { width: PET_W, height: PET_H },
        total_ms: GAZE_SEQ.totalMs,
        loop: false,
        align: '以宠物节点为中心覆盖；中心 r=60 圆内保持透明，留出蒲瞳本体',
        stage_count: GAZE_SEQ.stages.length,
        stages: GAZE_SEQ.stages.map((st, i) => ({
          id: st.id, file: `${st.id}.png`, svg: `${st.id}.svg`,
          durationRatio: st.durationRatio, opacity: st.opacity,
          note: GAZE_STAGES[i].note,
          ...assetStats(stats, st.id, PET_W, PET_H),
        })),
      },
      'leaf-scan': {
        role: 'boardTheme',
        canvas: { width: BOARD_W, height: BOARD_H },
        total_ms: SCAN_SEQ.totalMs,
        loop: false,
        align: '铺满候选卡四周；卡心矩形 (52,68)-(140,186) 保持透明，卡片文字与图案始终可读',
        stage_count: SCAN_SEQ.stages.length,
        stages: SCAN_SEQ.stages.map((st, i) => ({
          id: st.id, file: `${st.id}.png`, svg: `${st.id}.svg`,
          durationRatio: st.durationRatio, opacity: st.opacity,
          note: SCAN_STAGES[i].note,
          ...assetStats(stats, st.id, BOARD_W, BOARD_H),
        })),
        final: {
          id: 'leaf-print', file: 'leaf-print.png', svg: 'leaf-print.svg',
          durationRatio: SCAN_SEQ.final.durationRatio, opacity: SCAN_SEQ.final.opacity,
          note: SCAN_SEQ.final.note,
          ...assetStats(stats, 'leaf-print', BOARD_W, BOARD_H),
        },
      },
    },
  };
  writeFileSync(join(HERE, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log('wrote manifest.json');
  const total = Object.values(stats).reduce((s, v) => s + v.bytes, 0);
  console.log(`putong motion-assets: ${PLAN.length * 2} files + manifest, png total ${total}B`);
}
function assetStats(stats, id, w, h) {
  const s = stats[id];
  return { width: w, height: h, png_bytes: s.bytes, shape_count: s.shapes };
}
main();

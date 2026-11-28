#!/usr/bin/env node
// 棋盘提示（hints）静态语义图集生成器 —— Canvas 质感素材 + path-motion 程序化运动
//
// 契约（见 design 决策 n-mwq0le9u4xw7 与任务 task-mwq0m0ta-3）：
//   - 复用 motion-assets/putong 的 leaf-print 几何（同一 VINE_CTRL 中心线、
//     同一叶形/叶脉模型、同一种子 4242、同一卡心留空过滤）→ 候选终态叶印。
//   - 逗号尾 paw-print：逗号形主肉垫（带回勾小尾）+ 三趾垫，暖杏黄/可可棕。
//   - 团翼仔双环/翼弧：同心双环光环 + 一对翼弧，金箔色系。
//   - 只生成静态语义帧：叶印、爪印、八向箭头、双环、翼弧。
//     藤蔓生长、连接绘制、粒子运动一律不序列帧化 —— 由 path-motion.js
//     固定种子纯函数在 Canvas 上逐帧驱动。
//   - 图集带透明边距（每 sprite 8px）与语义锚点，manifest 登记 SHA。
//
// 产出：sprites.svg / sprites.png（384×288 图集）、proof.svg（三类终态证明
// 大图，卡心留空）、manifest.json（资产/源 SHA 注册表）。
// 全部几何程序化原创（固定种子，确定性、幂等），零外部素材、零网络下载。

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import PM from './path-motion.js';

const HERE = dirname(fileURLToPath(import.meta.url));

// ---------- 图集布局 ----------
const ATLAS_W = 384;
const ATLAS_H = 288;
const MARGIN = 8;      // 每个 sprite 四周的透明边距
const SS = 4;          // 超采样倍率（抗锯齿）

// sprite：cell（图集占位格）/ src（sprite 源区）/ geomOffset（局部几何在 src 内的
// 绘制原点；leaf-print 卡几何含 -10..206 的出血，需内缩放余量）/ anchor（图集坐标锚点）
const SPRITES = {
  'leaf-print': {
    cell: { x: 0, y: 0, w: 240, h: 288 },
    src: { x: 8, y: 8, w: 224, h: 272 },
    geomOffset: { x: 16, y: 12 },   // 卡空间 (0,0,192,256) 在 src 内的落点（含出血余量）
    anchor: { x: 120, y: 148 },     // 卡片中心（卡中心 (96,128) + src + geomOffset）
    role: 'candidate-final',
    note: '候选终态叶印：复用 putong leaf-print 几何（含卡缘出血），锚点=卡中心，卡心留空',
  },
  'paw-print': {
    cell: { x: 240, y: 0, w: 64, h: 64 },
    src: { x: 248, y: 8, w: 48, h: 48 },
    geomOffset: { x: 0, y: 0 },
    anchor: { x: 272, y: 32 },      // 爪印足迹中心（旋转轴）
    role: 'direction-footprint',
    note: '逗号尾脚印：逗号主肉垫+三趾垫，指向 +x，用时按方向角旋转',
  },
  'arrow': {
    cell: { x: 240, y: 72, w: 48, h: 48 },
    src: { x: 248, y: 80, w: 32, h: 32 },
    geomOffset: { x: 0, y: 0 },
    anchor: { x: 264, y: 96 },      // 箭头中心（旋转轴）
    role: 'direction-arrow',
    note: '八向箭头：指向 +x，八方向旋转后使用',
  },
  'ring-pair': {
    cell: { x: 304, y: 0, w: 80, h: 80 },
    src: { x: 312, y: 8, w: 64, h: 64 },
    geomOffset: { x: 0, y: 0 },
    anchor: { x: 344, y: 40 },      // 双环中心（对齐卡中心）
    role: 'reveal-ring',
    note: '团翼仔精准双环光环：内外双环，圈住目标卡边缘',
  },
  'wing-arc': {
    cell: { x: 304, y: 88, w: 80, h: 48 },
    src: { x: 312, y: 96, w: 64, h: 32 },
    geomOffset: { x: 0, y: 0 },
    anchor: { x: 344, y: 112 },     // 翼弧对中心
    role: 'reveal-wing',
    note: '团翼仔翼弧：一对翼形弧光，置于连接两端',
  },
};

// ---------- 调色板（原创，角色语义色系） ----------
const PAL = {
  // putong 叶印（与 motion-assets/putong printLeaf/printVein 一致）
  printLeaf: [132, 178, 128, 176],
  printVein: [100, 144, 96, 176],
  // 逗号尾：暖杏黄 + 可可棕
  pawHalo: [241, 211, 138, 64],
  pawEdge: [216, 169, 92, 255],
  pawFill: [246, 220, 150, 255],
  pawLight: [249, 231, 184, 255],
  pawTail: [233, 196, 120, 255],
  // 八向箭头（与脚印同族）
  arrowEdge: [216, 169, 92, 255],
  arrowFill: [246, 220, 150, 255],
  arrowTip: [255, 244, 207, 255],
  // 团翼仔：金箔色系
  ringOuter: [232, 214, 142, 255],
  ringInner: [245, 230, 174, 255],
  wingMain: [232, 214, 142, 255],
  wingLight: [245, 230, 174, 255],
};

// ---------- 几何工具（图集专用；路径采样复用 path-motion.js） ----------
function ellipsePts(cx, cy, rx, ry, n = 28) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const th = (i / n) * Math.PI * 2;
    out.push({ x: cx + Math.cos(th) * rx, y: cy + Math.sin(th) * ry });
  }
  return out;
}
// 圆环（环带）多边形：外圈正序 + 内圈逆序（水平切口边由填充器跳过）
function annulusPts(cx, cy, r0, r1, n = 48) {
  const outer = [], inner = [];
  for (let i = 0; i < n; i++) {
    const th = (i / n) * Math.PI * 2;
    outer.push({ x: cx + Math.cos(th) * r1, y: cy + Math.sin(th) * r1 });
    inner.push({ x: cx + Math.cos(th) * r0, y: cy + Math.sin(th) * r0 });
  }
  return outer.concat(inner.reverse());
}
// 变径描边：沿折线法线偏移的闭合带状多边形（与 putong 同一实现）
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
// 局部坐标 → 绕 (cx,cy) 旋转缩放（与 putong transformPts 同一实现）
function transformPts(pts, cx, cy, angle, scale = 1) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return pts.map(p => ({ x: cx + (p.x * c - p.y * s) * scale,
                         y: cy + (p.x * s + p.y * c) * scale }));
}
function translatePts(pts, dx, dy) {
  return pts.map(p => ({ x: p.x + dx, y: p.y + dy }));
}
function centroidOf(pts) {
  let x = 0, y = 0;
  for (const p of pts) { x += p.x; y += p.y; }
  return { x: x / pts.length, y: y / pts.length };
}

// ---------- 叶片几何（与 putong 同一模型：轮廓/主脉/侧脉） ----------
function leafOutline(len, wid) {
  const top = PM.sampleCubic({ x: 0, y: 0 }, { x: len * 0.26, y: -wid },
    { x: len * 0.74, y: -wid * 0.86 }, { x: len, y: 0 }, 12);
  const bot = PM.sampleCubic({ x: len, y: 0 }, { x: len * 0.72, y: wid * 0.74 },
    { x: len * 0.3, y: wid * 0.9 }, { x: 0, y: 0 }, 12);
  return top.concat(bot);
}
function midveinPts(len) {
  return PM.sampleCubic({ x: len * 0.06, y: 0 }, { x: len * 0.35, y: len * 0.015 },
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
// 叶印模式：单层半透明剪影 + 主脉 + 2 侧脉（与 putong buildLeaf('print') 一致）
function buildLeafPrintOne(cx, cy, angle, len, wid) {
  const out = [];
  out.push({ pts: transformPts(leafOutline(len, wid), cx, cy, angle), color: PAL.printLeaf });
  out.push({ pts: ribbon(transformPts(midveinPts(len), cx, cy, angle), 1.6, 0.5), color: PAL.printVein });
  for (const t of [0.34, 0.56]) {
    out.push({ pts: ribbon(transformPts(sideVeinLocal(len, wid, t, 1), cx, cy, angle), 0.9, 0.3), color: PAL.printVein });
  }
  return out;
}

// ---------- 候选终态叶印（复用 putong leaf-print：同中心线/种子/卡心过滤） ----------
// 192×256 设计空间；VINE_CTRL 与卡心矩形比例来自 motion-assets/putong。
const LEAF_PRINT_SPACE = { w: 192, h: 256 };
const CARD_CORE_192 = { x0: 52, y0: 68, x1: 140, y1: 186 };
function inCardCore192(sh) {
  const c = centroidOf(sh.pts);
  return c.x > CARD_CORE_192.x0 - 5 && c.x < CARD_CORE_192.x1 + 5 &&
         c.y > CARD_CORE_192.y0 - 5 && c.y < CARD_CORE_192.y1 + 5;
}
function leafPrintVinePts() {
  // putong 的 VINE_CTRL 等比映射到 (0,0,192,256) 即还原原坐标
  return PM.chainPoints(PM.candidatesVineCtrl({ x: 0, y: 0, w: 192, h: 256 }), 16);
}
function buildLeafPrintShapes() {
  const rng = PM.mulberry32(4242); // 与 putong buildLeafPrint 同种子
  const shapes = [];
  const pts = leafPrintVinePts();
  const cum = PM.polylineInfo(pts);
  const total = cum[cum.length - 1];
  const marks = 9;
  for (let k = 0; k < marks; k++) {
    const d = total * (k + 0.7) / marks;
    const n = PM.pointAtFraction(pts, cum, d / total);
    const len = 30 + rng() * 8;
    const side = leafSideAway(n, len);
    const ang = n.angle + side * (0.5 + rng() * 0.3);
    shapes.push(...buildLeafPrintOne(n.x, n.y, ang, len, len * 0.44));
    if (k % 3 === 1) {
      shapes.push(...buildLeafPrintOne(n.x, n.y, ang + side * 0.9, len * 0.6, len * 0.26));
    }
  }
  return shapes.filter(sh => !inCardCore192(sh));
}
function leafSideAway(n, len) {
  const cx = LEAF_PRINT_SPACE.w / 2, cy = LEAF_PRINT_SPACE.h / 2;
  const d = (a) => Math.hypot(n.x + Math.cos(a) * len - cx, n.y + Math.sin(a) * len - cy);
  return d(n.angle + 0.62) >= d(n.angle - 0.62) ? 1 : -1;
}

// ---------- 逗号尾 paw-print（48×48，指向 +x） ----------
// 主肉垫为豆形 + 回勾逗号小尾；三趾垫朝 +x 扇形排布（行走方向）。
const PAW_SPACE = { w: 48, h: 48 };
function pawToeCenters() {
  const cx = 17, cy = 28, r = 13.5;
  return [-0.55, 0, 0.55].map(a => ({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }));
}
function pawCommaTailChain() {
  return PM.chainPoints([
    { x: 13, y: 23 }, { x: 11, y: 21.5 }, { x: 8, y: 18 }, { x: 6.5, y: 13.5 },
  ], 8);
}
function buildPawPrintShapes() {
  const shapes = [];
  const toes = pawToeCenters();
  // 柔光晕（低透明大轮廓）
  shapes.push({ pts: ellipsePts(17, 28, 11.6, 9.5), color: PAL.pawHalo });
  for (const t of toes) shapes.push({ pts: ellipsePts(t.x, t.y, 6.4, 6.4), color: PAL.pawHalo });
  // 可可棕底缘（略大一圈）
  shapes.push({ pts: ribbon(pawCommaTailChain(), 4.4, 1.2), color: PAL.pawEdge });
  shapes.push({ pts: ellipsePts(17, 28, 8.9, 7.1), color: PAL.pawEdge });
  for (const t of toes) shapes.push({ pts: ellipsePts(t.x, t.y, 4.4, 4.4), color: PAL.pawEdge });
  // 逗号小尾（回勾收细）
  shapes.push({ pts: ribbon(pawCommaTailChain(), 3.4, 0.8), color: PAL.pawTail });
  // 主肉垫 + 趾垫（暖杏黄）
  shapes.push({ pts: ellipsePts(17, 28, 8.4, 6.7), color: PAL.pawFill });
  for (const t of toes) shapes.push({ pts: ellipsePts(t.x, t.y, 4.0, 4.0), color: PAL.pawFill });
  // 高光
  shapes.push({ pts: ellipsePts(15.6, 26.4, 4.4, 3.2), color: PAL.pawLight });
  for (const t of toes) shapes.push({ pts: ellipsePts(t.x - 0.8, t.y - 0.8, 1.7, 1.7), color: PAL.pawLight });
  return shapes;
}

// ---------- 八向箭头（32×32，指向 +x） ----------
const ARROW_SPACE = { w: 32, h: 32 };
function buildArrowShapes() {
  return [
    { pts: [
      { x: 3, y: 11.5 }, { x: 17, y: 11.5 }, { x: 17, y: 4.5 }, { x: 29.5, y: 16 },
      { x: 17, y: 27.5 }, { x: 17, y: 20.5 }, { x: 3, y: 20.5 },
    ], color: PAL.arrowEdge },
    { pts: [
      { x: 4.5, y: 13 }, { x: 17, y: 13 }, { x: 17, y: 7.5 }, { x: 26, y: 16 },
      { x: 17, y: 24.5 }, { x: 17, y: 19 }, { x: 4.5, y: 19 },
    ], color: PAL.arrowFill },
    { pts: [{ x: 23, y: 14 }, { x: 26.8, y: 16 }, { x: 23, y: 18 }], color: PAL.arrowTip },
  ];
}

// ---------- 团翼仔双环光环（64×64，中心 32,32） ----------
const RING_SPACE = { w: 64, h: 64 };
function buildRingPairShapes() {
  return [
    { pts: annulusPts(32, 32, 24.5, 27.5), color: PAL.ringOuter },
    { pts: annulusPts(32, 32, 16, 18.2), color: PAL.ringInner },
  ];
}

// ---------- 团翼仔翼弧（64×32，一对相向翼形弧光） ----------
const WING_SPACE = { w: 64, h: 32 };
function buildWingArcShapes() {
  const shapes = [];
  const mirror = (pts) => pts.map(p => ({ x: WING_SPACE.w - p.x, y: p.y }));
  for (const flip of [false, true]) {
    const main = PM.sampleCubic({ x: 12, y: 28 }, { x: 7, y: 18 }, { x: 9, y: 9 }, { x: 22, y: 5 }, 10)
      .concat(PM.sampleCubic({ x: 22, y: 5 }, { x: 14, y: 10 }, { x: 13, y: 18 }, { x: 16, y: 26 }, 10));
    const light = PM.sampleCubic({ x: 13, y: 24 }, { x: 9.5, y: 17 }, { x: 11, y: 10 }, { x: 20, y: 7 }, 8)
      .concat(PM.sampleCubic({ x: 20, y: 7 }, { x: 14.5, y: 11 }, { x: 14.5, y: 17 }, { x: 15.5, y: 21.5 }, 8));
    shapes.push({ pts: flip ? mirror(main) : main, color: PAL.wingMain });
    shapes.push({ pts: flip ? mirror(light) : light, color: PAL.wingLight });
  }
  return shapes;
}

// ---------- sprite 注册表（局部坐标 → 图集坐标由装配阶段平移） ----------
const SPRITE_BUILDERS = {
  'leaf-print': buildLeafPrintShapes,
  'paw-print': buildPawPrintShapes,
  'arrow': buildArrowShapes,
  'ring-pair': buildRingPairShapes,
  'wing-arc': buildWingArcShapes,
};

// ---------- 栅格化（扫描线填充 + 4x 超采样，预乘 alpha 混合；与 putong 同一实现） ----------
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
function rasterizeAtlas(shapeGroups) {
  const W = ATLAS_W * SS, H = ATLAS_H * SS;
  const buf = new Float64Array(W * H * 4);
  for (const [dx, dy, shapes] of shapeGroups) {
    for (const sh of shapes) {
      const scaled = { color: sh.color, pts: sh.pts.map(p => ({ x: (p.x + dx) * SS, y: (p.y + dy) * SS })) };
      fillPolygon(buf, W, H, scaled);
    }
  }
  const out = Buffer.alloc(ATLAS_W * ATLAS_H * 4);
  const area = SS * SS;
  for (let y = 0; y < ATLAS_H; y++) {
    for (let x = 0; x < ATLAS_W; x++) {
      let ra = 0, ga = 0, ba = 0, aa = 0;
      for (let dy = 0; dy < SS; dy++) {
        const row = ((y * SS + dy) * W + x * SS) * 4;
        for (let dx = 0; dx < SS; dx++) {
          const idx = row + dx * 4;
          ra += buf[idx]; ga += buf[idx + 1]; ba += buf[idx + 2]; aa += buf[idx + 3];
        }
      }
      const o = (y * ATLAS_W + x) * 4;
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

// ---------- PNG 编码（RGBA8，filter 0，zlib；与 putong 同一实现） ----------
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

// ---------- SVG 输出 ----------
function fmtNum(n) {
  return (Math.round(n * 10) / 10).toString();
}
function pathD(pts) {
  return 'M' + pts.map(p => `${fmtNum(p.x)} ${fmtNum(p.y)}`).join('L') + 'Z';
}
function svgPathOf(sh) {
  const [r, g, b, a] = sh.color;
  const op = a < 255 ? ` fill-opacity="${(a / 255).toFixed(3)}"` : '';
  return `  <path d="${pathD(sh.pts)}" fill="rgb(${r},${g},${b})"${op}/>`;
}

// ---------- 图集装配 ----------
function buildAtlasShapes() {
  const groups = []; // [dx, dy, shapes(局部坐标)]
  const svgGroups = [];
  const meta = {};
  for (const [id, spec] of Object.entries(SPRITES)) {
    const shapes = SPRITE_BUILDERS[id]();
    const dx = spec.src.x + spec.geomOffset.x;
    const dy = spec.src.y + spec.geomOffset.y;
    groups.push([dx, dy, shapes]);
    const body = shapes.map(sh => svgPathOf({
      color: sh.color,
      pts: translatePts(sh.pts, dx, dy),
    })).join('\n');
    svgGroups.push(
      `  <g id="${id}" data-role="${spec.role}" data-anchor="${spec.anchor.x},${spec.anchor.y}" ` +
      `data-cell="${spec.cell.x},${spec.cell.y},${spec.cell.w},${spec.cell.h}" ` +
      `data-src="${spec.src.x},${spec.src.y},${spec.src.w},${spec.src.h}" ` +
      `data-geom-offset="${spec.geomOffset.x},${spec.geomOffset.y}">\n` +
      `    <title>${spec.note}</title>\n${body}\n  </g>`);
    meta[id] = {
      cell: { ...spec.cell },
      src: { ...spec.src },
      geomOffset: { ...spec.geomOffset },
      anchor: { ...spec.anchor },
      role: spec.role,
      note: spec.note,
      shape_count: shapes.length,
    };
  }
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${ATLAS_W}" height="${ATLAS_H}" viewBox="0 0 ${ATLAS_W} ${ATLAS_H}">
  <title>memory-match hints 静态语义图集（候选叶印/方向脚印箭头/精准双环翼弧）</title>
${svgGroups.join('\n')}
</svg>
`;
  return { groups, svg, meta };
}

// ---------- proof.svg（三类终态证明大图，卡心留空） ----------
const PROOF_W = 900, PROOF_H = 340;
function proofTitle(x, text) {
  return `  <text x="${x}" y="30" font-size="16" font-weight="bold" fill="#3c4a52" font-family="sans-serif">${text}</text>`;
}
function proofLabel(x, y, text, fill = '#6b7a72', size = 12) {
  return `  <text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-family="sans-serif">${text}</text>`;
}
function proofShapes(shapes) {
  return shapes.map(sh => svgPathOf(sh)).join('\n');
}
function buildProofSvg(meta) {
  const parts = [];
  parts.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${PROOF_W}" height="${PROOF_H}" viewBox="0 0 ${PROOF_W} ${PROOF_H}">`);
  parts.push(`  <title>hints 三类终态证明：候选叶印 / 方向八向箭头+脚印 / 精准双环连接（卡心留空）</title>`);
  parts.push(`  <rect width="${PROOF_W}" height="${PROOF_H}" fill="#f7faf5"/>`);

  // —— 面板一：候选终态 · 叶印（缩放 0.625 的 192×256 卡）——
  const card1 = { x: 28, y: 60, w: 120, h: 160 };
  const s1 = card1.w / 192;
  const leafShapes = buildLeafPrintShapes().map(sh => ({
    color: sh.color, pts: sh.pts.map(p => ({ x: card1.x + p.x * s1, y: card1.y + p.y * s1 })),
  }));
  parts.push(proofTitle(28, '① 候选终态 · 叶印（putong 几何复用）'));
  parts.push(`  <rect x="${card1.x}" y="${card1.y}" width="${card1.w}" height="${card1.h}" rx="8" fill="#eef6ee" stroke="#9db8a6" stroke-width="2"/>`);
  parts.push(proofShapes(leafShapes));
  const core1 = PM.cardCoreRect(card1);
  parts.push(`  <rect x="${fmtNum(core1.x)}" y="${fmtNum(core1.y)}" width="${fmtNum(core1.w)}" height="${fmtNum(core1.h)}" fill="none" stroke="#d9534f" stroke-width="1.2" stroke-dasharray="4 3"/>`);
  parts.push(proofLabel(core1.x + core1.w / 2 - 24, core1.y + core1.h / 2 + 4, '卡心留空', '#d9534f'));
  parts.push(proofLabel(card1.x, card1.y + card1.h + 20, `sprite: leaf-print ${meta['leaf-print'].shape_count} 形 · 锚点(${meta['leaf-print'].anchor.x},${meta['leaf-print'].anchor.y})`));
  parts.push(proofLabel(card1.x, card1.y + card1.h + 36, '藤蔓生长/粒子运动由 path-motion.js 程序化，不序列帧'));

  // —— 面板二：方向终态 · 八向箭头 + 3 枚脚印（up-right）——
  const card2 = { x: 320, y: 70, w: 96, h: 120 };
  const anchor = { x: card2.x + card2.w / 2, y: card2.y + card2.h / 2 };
  const geo = PM.DIRECTIONS['up-right'];
  const stride = 36, count = 3, pawScale = 36 / 48;
  parts.push(proofTitle(320, '② 方向终态 · 八向箭头 + 3 枚脚印'));
  parts.push(`  <rect x="${card2.x}" y="${card2.y}" width="${card2.w}" height="${card2.h}" rx="8" fill="#eef6ee" stroke="#9db8a6" stroke-width="2"/>`);
  parts.push(proofLabel(card2.x + 8, card2.y + 18, '首卡(锚)'));
  // 方向虚线射线（不标 partner）
  const rayEnd = { x: anchor.x + geo.x * stride * (count + 0.8), y: anchor.y + geo.y * stride * (count + 0.8) };
  parts.push(`  <line x1="${fmtNum(anchor.x)}" y1="${fmtNum(anchor.y)}" x2="${fmtNum(rayEnd.x)}" y2="${fmtNum(rayEnd.y)}" stroke="#d8cb83" stroke-width="1.2" stroke-dasharray="3 4"/>`);
  // 脚印（逗号尾 paw-print 旋转到方向角）
  for (let i = 0; i < count; i++) {
    const d = stride * (i + 1);
    const fp = { x: anchor.x + geo.x * d, y: anchor.y + geo.y * d };
    parts.push(proofShapes(buildPawPrintShapes().map(sh => ({
      color: sh.color, pts: transformPts(sh.pts, fp.x, fp.y, geo.angle, pawScale),
    }))));
  }
  // 八向箭头（锚点旁，按方向角旋转）
  const arrowAt = { x: anchor.x + geo.x * 14, y: anchor.y + geo.y * 14 };
  parts.push(proofShapes(buildArrowShapes().map(sh => ({
    color: sh.color, pts: transformPts(sh.pts, arrowAt.x, arrowAt.y, geo.angle, 0.9),
  }))));
  // 罗盘小图（终端语义：八向刻度 + 当前方向箭头）
  const compass = { x: 320, y: 70 + card2.h + 40 };
  parts.push(`  <circle cx="${compass.x}" cy="${compass.y}" r="24" fill="none" stroke="#d8cb83" stroke-width="2"/>`);
  for (const key of Object.keys(PM.DIRECTIONS)) {
    const g = PM.DIRECTIONS[key];
    const tx = compass.x + g.x * 17, ty = compass.y + g.y * 17;
    parts.push(`  <circle cx="${fmtNum(tx)}" cy="${fmtNum(ty)}" r="1.6" fill="#b8c4ba"/>`);
  }
  parts.push(proofShapes(buildArrowShapes().map(sh => ({
    color: sh.color, pts: transformPts(sh.pts, compass.x, compass.y, geo.angle, 0.55),
  }))));
  parts.push(proofLabel(compass.x + 32, compass.y + 4, '罗盘 · up-right（八向）· 3 枚脚印 = footprintCount'));

  // —— 面板三：精准终态 · 双环 + 连接（只在两个 revealedIds）——
  const card3a = { x: 620, y: 70, w: 96, h: 120 };
  const card3b = { x: 786, y: 70, w: 96, h: 120 };
  const ca = { x: card3a.x + card3a.w / 2, y: card3a.y + card3a.h / 2 };
  const cb = { x: card3b.x + card3b.w / 2, y: card3b.y + card3b.h / 2 };
  parts.push(proofTitle(620, '③ 精准终态 · 双环连接（团翼仔）'));
  parts.push(`  <rect x="${card3a.x}" y="${card3a.y}" width="${card3a.w}" height="${card3a.h}" rx="8" fill="#eef6ee" stroke="#9db8a6" stroke-width="2"/>`);
  parts.push(`  <rect x="${card3b.x}" y="${card3b.y}" width="${card3b.w}" height="${card3b.h}" rx="8" fill="#eef6ee" stroke="#9db8a6" stroke-width="2"/>`);
  parts.push(proofLabel(card3a.x + 8, card3a.y + 18, 'revealed[0]'));
  parts.push(proofLabel(card3b.x + 8, card3b.y + 18, 'revealed[1]'));
  // 双环（绕卡缘，不遮卡心：环圈在卡边）
  for (const c of [ca, cb]) {
    const half = Math.min(card3a.w, card3a.h) / 2;
    parts.push(proofShapes([
      { pts: annulusPts(c.x, c.y, half - 6.8, half - 4), color: PAL.ringOuter },
      { pts: annulusPts(c.x, c.y, half - 11.2, half - 9), color: PAL.ringInner },
    ]));
  }
  // 连接（两心连线）
  parts.push(`  <line x1="${ca.x}" y1="${ca.y}" x2="${cb.x}" y2="${cb.y}" stroke="rgb(232,214,142)" stroke-width="2" stroke-opacity="0.55"/>`);
  // 翼弧（连接两端，朝向连线方向）
  const wingScale = 0.6;
  parts.push(proofShapes(buildWingArcShapes().map(sh => ({
    color: sh.color, pts: transformPts(sh.pts, ca.x + 30, ca.y, 0, wingScale),
  }))));
  parts.push(proofShapes(buildWingArcShapes().map(sh => ({
    color: sh.color, pts: transformPts(sh.pts, cb.x - 30, cb.y, Math.PI, wingScale),
  }))));
  parts.push(proofLabel(620, 70 + card3a.h + 20, '双环 + 连接只画在显式 revealedIds 两卡上，其余卡不动'));
  parts.push(proofLabel(620, 70 + card3a.h + 36, '环圈绕卡缘，卡心内容保持可读'));
  parts.push(`</svg>`);
  return parts.join('\n') + '\n';
}

// ---------- SHA / 文件注册 ----------
function sha256Of(buf) {
  return createHash('sha256').update(buf).digest('hex');
}
function shaOfFile(name) {
  try { return sha256Of(readFileSync(join(HERE, name))); } catch { return null; }
}
function fileStat(name) {
  const buf = readFileSync(join(HERE, name));
  return { bytes: buf.length, sha256: sha256Of(buf) };
}

// ---------- 主流程 ----------
function main() {
  mkdirSync(HERE, { recursive: true });
  // 幂等清理：只保留本契约产物（不动任何源码/预览文件）
  const keep = new Set(['sprites.png', 'sprites.svg', 'proof.svg', 'manifest.json']);
  for (const f of readdirSync(HERE)) {
    if ((f.endsWith('.png') || f.endsWith('.svg')) && !keep.has(f)) {
      rmSync(join(HERE, f));
      console.log(`cleaned stale: ${f}`);
    }
  }

  // 1) 图集
  const { groups, svg, meta } = buildAtlasShapes();
  const rgba = rasterizeAtlas(groups);
  const png = encodePNG(rgba, ATLAS_W, ATLAS_H);
  writeFileSync(join(HERE, 'sprites.png'), png);
  writeFileSync(join(HERE, 'sprites.svg'), svg);
  console.log(`built sprites.png/svg  ${ATLAS_W}x${ATLAS_H}  sprites=${Object.keys(meta).length}  png=${png.length}B`);

  // 2) 终态证明大图
  const proof = buildProofSvg(meta);
  writeFileSync(join(HERE, 'proof.svg'), proof);
  console.log(`built proof.svg  ${PROOF_W}x${PROOF_H}`);

  // 3) manifest（资产 + 源 SHA 注册表）
  const assets = {};
  for (const f of ['sprites.png', 'sprites.svg', 'proof.svg']) {
    const st = fileStat(f);
    assets[f] = {
      ...st,
      kind: f.endsWith('.png') ? 'png' : 'svg',
      role: f === 'proof.svg' ? 'proof' : 'atlas',
    };
  }
  const sources = {};
  for (const f of ['path-motion.js', 'preview.html', 'preview.js', 'preview-data.js', 'hints.test.mjs', 'README.md']) {
    const sha = shaOfFile(f);
    if (sha) sources[f] = { sha256: sha };
  }
  const manifest = {
    schema: 'memory-match.hints.atlas.v1',
    dir: 'apps/memory-match/design/canvas-assets/hints',
    source_policy: '程序化原创矢量几何（固定种子确定性生成）；复用 motion-assets/putong 的 leaf-print 几何与卡心留空比例；零外部素材、零网络下载；SVG 与 PNG 出自同一几何模型',
    motion_policy: '藤蔓生长、双环连接、粒子运动一律由 path-motion.js 固定种子纯函数在 Canvas 上程序化驱动，不序列帧化；图集只承载静态语义帧（叶印/脚印/箭头/双环/翼弧）',
    input_policy: '只消费显式 candidateIds / direction+footprintCount / revealedIds；不推导答案、不接游戏规则；输入缺失一律抛错',
    generator: 'generate.mjs',
    generator_sha256: sha256Of(readFileSync(fileURLToPath(import.meta.url))),
    render: {
      rasterizer: 'pure-node scanline fill + 4x supersampling (premultiplied alpha)',
      png: 'RGBA8 / zlib deflate / filter 0',
      supersample: SS,
    },
    atlas: {
      file: 'sprites.png', svg: 'sprites.svg',
      width: ATLAS_W, height: ATLAS_H, margin: MARGIN,
      sprites: meta,
    },
    timeline: {
      module: 'path-motion.js',
      duration_ms: PM.HINT_DURATION_MS,
      casting_ms: PM.HINT_CASTING_MS,
      active_ms: PM.HINT_ACTIVE_MS,
      resolve_ms: PM.HINT_RESOLVE_MS,
      phases: PM.HINT_PHASES,
      easing: 'casting=easeInOutQuad, active/resolve=easeOutCubic',
    },
    terminal_semantics: {
      candidates: {
        sprite: 'leaf-print',
        note: '候选终态保留叶印（putong 几何）；casting 蓄力 → active 藤蔓 reveal+沿线粒子 → resolve 退去留叶印；卡心留空',
      },
      direction: {
        sprites: ['arrow', 'paw-print'],
        note: '方向终态保留八向箭头与指定数量脚印（footprintCount 枚，恰为显式输入）；casting 不泄露脚印；不寻找 partner',
      },
      reveal: {
        sprites: ['ring-pair', 'wing-arc'],
        note: '精准终态只在两个 revealedIds 上保留双环光环/连接/翼弧；恰好两张，不推导配对',
      },
      reduced_motion: 'reducedMotion=true 直接绘制上述静态语义帧（等价 t=duration 终态）',
    },
    proof: { file: 'proof.svg', note: '三类终态与卡心留空的静态证明大图' },
    sources,
    assets,
  };
  writeFileSync(join(HERE, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log('wrote manifest.json');
  console.log(`hints atlas: ${Object.keys(meta).length} sprites, ${Object.keys(assets).length} assets, ` +
    `${Object.keys(sources).length} sources registered, png ${png.length}B`);
}
main();






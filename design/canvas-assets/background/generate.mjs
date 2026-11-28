#!/usr/bin/env node
// generate.mjs — 浮岛分层背景资产生成器（D 卡，原创、离线、可复现）
// 用法：node apps/memory-match/design/canvas-assets/background/generate.mjs
// 产出（全部写入本目录）：
//   layers.svg / layers.png  分层图集（远岛、近岛、云雾、光斑、漂浮叶，
//                             manifest 记录 sourceRect/anchor/zIndex/透明边距）
//   static.svg / static.png  reducedMotion 静态合成版（390×844，含天空渐变）
//   proof.svg                已验收三主题手作设计源：读取/校验/登记，绝不覆盖
//   manifest.json            图集/循环/安全区/SHA256 清单
//   preview-data.js          离线预览数据（manifest + 剥离 export 的 environment 源）
// 纪律：颜色沿用 design-tokens 的 skyTop/skyMiddle/skyBottom 等；浮岛造型语言
// 沿用 game-table-prototype（草穹顶+倒锥岩底的浮岛）；不用 GIF；纯 Node
// （zlib/cryto 内建，零第三方依赖）自研光栅化 → 输出逐字节可复现（无时间戳）。
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';
import {
  ENVIRONMENT_SEED, LOOP_DEFS, SAFE_ZONES, CONTRAST_RULES, REDUCED_MOTION_NOTE,
  computeEnvironmentState,
} from './environment.js';

const here = dirname(fileURLToPath(import.meta.url));
const TOKENS = JSON.parse(readFileSync(join(here, '../../ui-prototype/design-tokens.json'), 'utf8'));
const T = TOKENS.color;

// ============ 小工具 ============
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function fnv1a(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function hexRGBA(color, alpha = 255) {
  const n = parseInt(color.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, alpha];
}
function mixRGBA(c1, c2, k) {
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * k),
    Math.round(c1[1] + (c2[1] - c1[1]) * k),
    Math.round(c1[2] + (c2[2] - c1[2]) * k),
    Math.round(c1[3] + (c2[3] - c1[3]) * k),
  ];
}
const WHITE = [255, 255, 255, 255];
const SKY_TOP = hexRGBA(T.skyTop);
const SKY_MIDDLE = hexRGBA(T.skyMiddle);
const SKY_BOTTOM = hexRGBA(T.skyBottom);

// 调色板：全部由 design-tokens 派生（沿用 token，不新造主色）。
const PAL = {
  skyTop: { color: SKY_TOP, token: 'color.skyTop' },
  skyMiddle: { color: SKY_MIDDLE, token: 'color.skyMiddle' },
  skyBottom: { color: SKY_BOTTOM, token: 'color.skyBottom' },
  farGrass: mixRGBA(hexRGBA(T.mint), mixRGBA(SKY_MIDDLE, WHITE, 0.5), 0.55),
  farSoil: mixRGBA(hexRGBA(T.lavender), WHITE, 0.30),
  grass: mixRGBA(hexRGBA(T.mint), WHITE, 0.12),
  grassLight: hexRGBA(T.mintLight),
  grassDeep: mixRGBA(hexRGBA(T.mint), hexRGBA(T.ink), 0.18),
  soil: mixRGBA(hexRGBA(T.tableEdge), WHITE, 0.18),
  soilLight: mixRGBA(hexRGBA(T.tableRim), WHITE, 0.22),
  soilDeep: mixRGBA(hexRGBA(T.tableEdge), hexRGBA(T.ink), 0.16),
  trunk: mixRGBA(hexRGBA(T.tableEdge), hexRGBA(T.ink), 0.28),
  canopy: mixRGBA(hexRGBA(T.mint), WHITE, 0.06),
  gold: hexRGBA(T.gold),
  goldCore: hexRGBA(T.cream),
  leafMint: hexRGBA(T.mint),
  leafMintVein: mixRGBA(hexRGBA(T.mint), hexRGBA(T.ink), 0.30),
  leafGold: hexRGBA(T.gold),
  leafGoldVein: hexRGBA(T.goldDeep),
  leafLavender: hexRGBA(T.lavender),
  leafLavenderVein: mixRGBA(hexRGBA(T.lavender), hexRGBA(T.ink), 0.32),
};

// ============ 图集布局（atlas 1024×320，cell 内四周 ≥8px 透明边距） ============
const ATLAS = { width: 1024, height: 320 };
const CELLS = {
  'far-island': { x: 16, y: 16, w: 288, h: 192 },
  'near-island': { x: 320, y: 16, w: 360, h: 288 },
  'cloud-a': { x: 696, y: 16, w: 200, h: 112 },
  'cloud-b': { x: 696, y: 144, w: 200, h: 112 },
  'light-spot': { x: 912, y: 16, w: 96, h: 96 },
  'leaf-a': { x: 16, y: 224, w: 64, h: 64 },
  'leaf-b': { x: 96, y: 224, w: 64, h: 64 },
  'leaf-c': { x: 176, y: 224, w: 64, h: 64 },
};
const LAYERS = [
  { id: 'far-island', zIndex: -40, anchor: { x: 144, y: 96 }, parallax: 0.15, tags: ['island', 'far'] },
  { id: 'near-island', zIndex: -30, anchor: { x: 180, y: 96 }, parallax: 0.35, tags: ['island', 'near'] },
  { id: 'cloud-a', zIndex: -20, anchor: { x: 100, y: 66 }, parallax: 0.50, tags: ['cloud'] },
  { id: 'cloud-b', zIndex: -18, anchor: { x: 100, y: 66 }, parallax: 0.50, tags: ['cloud'] },
  { id: 'light-spot', zIndex: -10, anchor: { x: 48, y: 48 }, parallax: 0.20, tags: ['glow'] },
  { id: 'leaf-a', zIndex: 10, anchor: { x: 32, y: 32 }, parallax: 0.85, tags: ['particle', 'leaf'] },
  { id: 'leaf-b', zIndex: 11, anchor: { x: 32, y: 32 }, parallax: 0.85, tags: ['particle', 'leaf'] },
  { id: 'leaf-c', zIndex: 12, anchor: { x: 32, y: 32 }, parallax: 0.85, tags: ['particle', 'leaf'] },
];
// 岛屿静态摆位（分数坐标；粒子摆位由 environment.js t=0 状态给出）。
const ISLAND_PLACEMENTS = [
  { layerId: 'far-island', center: { x: 0.12, y: 0.17 }, widthFraction: 0.40 },
  { layerId: 'far-island', center: { x: 0.88, y: 0.13 }, widthFraction: 0.30 },
  { layerId: 'far-island', center: { x: 0.62, y: 0.075 }, widthFraction: 0.22 },
  { layerId: 'near-island', center: { x: 0.70, y: 0.80 }, widthFraction: 0.78 },
  { layerId: 'near-island', center: { x: 0.14, y: 0.66 }, widthFraction: 0.34 },
];

// ============ 形状模型（同一份模型 → SVG 与 PNG 双输出） ============
// poly    多边形实心 [r,g,b,a]
// ellipse 椭圆实心
// puff    径向软渐变（中心 alpha→边缘 0，云雾/光斑）
// sky     垂直渐变矩形（静态合成用）
function rotatePoly(pts, cx, cy, rad) {
  const c = Math.cos(rad); const s = Math.sin(rad);
  return pts.map(([x, y]) => {
    const dx = x - cx; const dy = y - cy;
    return [cx + dx * c - dy * s, cy + dx * s + dy * c];
  });
}
function rockCone(cx, topY, halfW, tipX, tipY, rng) {
  const depth = tipY - topY;
  const left = [cx - halfW, topY + 2];
  const right = [cx + halfW, topY + 2];
  const jag = (k) => (rng() - 0.5) * k;
  return [
    left,
    [cx - halfW * 0.62, topY + depth * 0.42 + jag(10)],
    [cx - halfW * 0.30, topY + depth * 0.74 + jag(8)],
    [tipX, tipY],
    [cx + halfW * 0.34, topY + depth * 0.70 + jag(8)],
    [cx + halfW * 0.66, topY + depth * 0.40 + jag(10)],
    right,
  ];
}
function leafPoly() {
  // 叶形（cell 64×64，所有点距中心 (32,32) ≤25 → 任意旋转不触边）。
  return [[32, 7], [43, 15], [50, 26], [46, 47], [38, 55], [32, 57], [26, 55], [18, 47], [14, 26], [21, 15]];
}
function veinPoly() {
  return [[31, 12], [33, 12], [33, 52], [31, 52]];
}

function buildFarIslandShapes() {
  const rng = mulberry32(fnv1a('layer:far-island:' + ENVIRONMENT_SEED));
  const shapes = [];
  const island = (cx, baseY, rx, coneH) => {
    const soil = rockCone(cx, baseY + rx * 0.22, rx * 0.94, cx + (rng() - 0.5) * 8, baseY + coneH, rng);
    shapes.push({ type: 'poly', pts: soil, fill: PAL.farSoil });
    shapes.push({ type: 'ellipse', cx, cy: baseY, rx, ry: rx * 0.34, fill: PAL.farGrass });
    // 远岛雾罩（低对比）：白色 puff 轻覆。
    shapes.push({ type: 'puff', cx, cy: baseY - rx * 0.10, rx: rx * 1.18, ry: rx * 0.72, fill: [...WHITE.slice(0, 3), 128] });
  };
  island(88, 58, 52, 122);
  island(210, 108, 40, 48);
  return shapes;
}

function buildNearIslandShapes() {
  const rng = mulberry32(fnv1a('layer:near-island:' + ENVIRONMENT_SEED));
  const shapes = [];
  const cx = 180; const baseY = 96; const rx = 132;
  // 岩锥（倒锥岩底 + 悬垂根须）
  shapes.push({ type: 'poly', pts: rockCone(cx, baseY + 6, rx, 182, 248, rng), fill: PAL.soil });
  shapes.push({ type: 'poly', pts: rockCone(cx - rx * 0.45, baseY + 10, rx * 0.5, cx - rx * 0.3, 236, rng), fill: PAL.soilLight });
  shapes.push({ type: 'poly', pts: rockCone(cx + rx * 0.30, baseY + 12, rx * 0.45, cx + rx * 0.5, 232, rng), fill: PAL.soilDeep });
  shapes.push({ type: 'poly', pts: [[cx - 14, 226], [cx - 10, 226], [cx - 13, 264], [cx - 17, 264]], fill: [...PAL.soilDeep.slice(0, 3), 165] });
  shapes.push({ type: 'poly', pts: [[cx + 22, 218], [cx + 26, 218], [cx + 26, 252], [cx + 22, 252]], fill: [...PAL.soilDeep.slice(0, 3), 150] });
  // 草穹顶（双层：底色 + 高光）
  shapes.push({ type: 'ellipse', cx, cy: baseY, rx, ry: rx * 0.30, fill: PAL.grass });
  shapes.push({ type: 'ellipse', cx: cx - rx * 0.22, cy: baseY - rx * 0.06, rx: rx * 0.62, ry: rx * 0.20, fill: [...PAL.grassLight.slice(0, 3), 185] });
  shapes.push({ type: 'ellipse', cx: cx + rx * 0.58, cy: baseY + rx * 0.10, rx: rx * 0.30, ry: rx * 0.10, fill: [...PAL.grassDeep.slice(0, 3), 150] });
  // 小树（干 + 三团蓬叶）与草丛
  shapes.push({ type: 'poly', pts: [[250, 62], [256, 62], [254, 96], [248, 96]], fill: PAL.trunk });
  shapes.push({ type: 'puff', cx: 252, cy: 52, rx: 24, ry: 20, fill: [...PAL.canopy.slice(0, 3), 235] });
  shapes.push({ type: 'puff', cx: 232, cy: 62, rx: 16, ry: 13, fill: [...PAL.canopy.slice(0, 3), 220] });
  shapes.push({ type: 'puff', cx: 272, cy: 64, rx: 15, ry: 12, fill: [...PAL.canopy.slice(0, 3), 210] });
  shapes.push({ type: 'ellipse', cx: 86, cy: 104, rx: 20, ry: 9, fill: PAL.canopy });
  shapes.push({ type: 'ellipse', cx: 292, cy: 110, rx: 15, ry: 7, fill: [...PAL.grassDeep.slice(0, 3), 220] });
  // 草面微光点
  shapes.push({ type: 'ellipse', cx: 150, cy: 82, rx: 7, ry: 3.4, fill: [...WHITE.slice(0, 3), 150] });
  shapes.push({ type: 'ellipse', cx: 214, cy: 74, rx: 5, ry: 2.6, fill: [...WHITE.slice(0, 3), 130] });
  return shapes;
}

function buildCloudShapes(variant) {
  const rng = mulberry32(fnv1a('layer:cloud-' + variant + ':' + ENVIRONMENT_SEED));
  const shapes = [];
  const puff = (cx, cy, rx, ry, a = 215) => shapes.push({ type: 'puff', cx, cy, rx, ry, fill: [...WHITE.slice(0, 3), a] });
  if (variant === 'a') {
    puff(58, 66, 42, 28); puff(100, 52, 52, 34); puff(148, 68, 38, 24);
    puff(80, 80, 46, 18, 200); shapes.push({ type: 'ellipse', cx: 102, cy: 86, rx: 72, ry: 12, fill: [...WHITE.slice(0, 3), 205] });
  } else {
    puff(66, 58, 36, 24); puff(112, 46, 44, 30); puff(156, 60, 30, 19);
    puff(90, 74, 40, 15, 195); shapes.push({ type: 'ellipse', cx: 112, cy: 80, rx: 60, ry: 10, fill: [...WHITE.slice(0, 3), 200] });
  }
  rng(); // 保持与变体 a 相同的调用次数结构（可复现性注释用）
  return shapes;
}

function buildLightSpotShapes() {
  return [
    { type: 'puff', cx: 48, cy: 48, rx: 40, ry: 40, fill: [...PAL.gold.slice(0, 3), 230] },
    { type: 'puff', cx: 48, cy: 48, rx: 17, ry: 17, fill: [...PAL.goldCore.slice(0, 3), 200] },
  ];
}

function buildLeafShapes(id) {
  const rng = mulberry32(fnv1a('layer:' + id + ':' + ENVIRONMENT_SEED));
  const rot0 = rng() * Math.PI * 2;
  const table = {
    'leaf-a': [PAL.leafMint, PAL.leafMintVein],
    'leaf-b': [PAL.leafGold, PAL.leafGoldVein],
    'leaf-c': [PAL.leafLavender, PAL.leafLavenderVein],
  }[id];
  return [
    { type: 'poly', pts: rotatePoly(leafPoly(), 32, 32, rot0), fill: table[0] },
    { type: 'poly', pts: rotatePoly(veinPoly(), 32, 32, rot0), fill: table[1] },
  ];
}

const LAYER_SHAPES = {
  'far-island': buildFarIslandShapes(),
  'near-island': buildNearIslandShapes(),
  'cloud-a': buildCloudShapes('a'),
  'cloud-b': buildCloudShapes('b'),
  'light-spot': buildLightSpotShapes(),
  'leaf-a': buildLeafShapes('leaf-a'),
  'leaf-b': buildLeafShapes('leaf-b'),
  'leaf-c': buildLeafShapes('leaf-c'),
};

// ============ 光栅化器（纯 Node，超采样 + 预乘平均降采样） ============
class Raster {
  constructor(w, h, supersample) {
    this.w = w; this.h = h; this.S = supersample;
    this.sw = w * supersample; this.sh = h * supersample;
    this.data = new Uint8ClampedArray(this.sw * this.sh * 4);
  }
  blend(xi, yi, fill) {
    if (xi < 0 || yi < 0 || xi >= this.sw || yi >= this.sh) return;
    const i = (yi * this.sw + xi) * 4;
    const a = fill[3] / 255;
    const d = this.data;
    if (a >= 1) { d[i] = fill[0]; d[i + 1] = fill[1]; d[i + 2] = fill[2]; d[i + 3] = 255; return; }
    if (a <= 0) return;
    const da = d[i + 3] / 255;
    const oa = a + da * (1 - a);
    if (oa <= 0) return;
    d[i] = (fill[0] * a + d[i] * da * (1 - a)) / oa;
    d[i + 1] = (fill[1] * a + d[i + 1] * da * (1 - a)) / oa;
    d[i + 2] = (fill[2] * a + d[i + 2] * da * (1 - a)) / oa;
    d[i + 3] = oa * 255;
  }
  drawPoly(shape) {
    const S = this.S;
    const xs = shape.pts.map((p) => p[0]); const ys = shape.pts.map((p) => p[1]);
    const y0 = Math.max(0, Math.floor(Math.min(...ys) * S));
    const y1 = Math.min(this.sh - 1, Math.ceil(Math.max(...ys) * S));
    const pts = shape.pts; const n = pts.length;
    for (let yi = y0; yi <= y1; yi += 1) {
      const yc = (yi + 0.5) / S;
      const xs = [];
      for (let e = 0; e < n; e += 1) {
        const a = pts[e]; const b = pts[(e + 1) % n];
        if ((a[1] <= yc) !== (b[1] <= yc)) {
          xs.push(a[0] + (yc - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
        }
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = Math.round(xs[k] * S); const xb = Math.round(xs[k + 1] * S);
        for (let xi = xa; xi < xb; xi += 1) this.blend(xi, yi, shape.fill);
      }
    }
  }
  drawEllipse(shape) {
    const S = this.S;
    const y0 = Math.max(0, Math.floor((shape.cy - shape.ry) * S));
    const y1 = Math.min(this.sh - 1, Math.ceil((shape.cy + shape.ry) * S));
    for (let yi = y0; yi <= y1; yi += 1) {
      const dy = (yi + 0.5) / S - shape.cy;
      if (Math.abs(dy) >= shape.ry) continue;
      const half = shape.rx * Math.sqrt(1 - (dy * dy) / (shape.ry * shape.ry));
      const xa = Math.round((shape.cx - half) * S); const xb = Math.round((shape.cx + half) * S);
      for (let xi = xa; xi < xb; xi += 1) this.blend(xi, yi, shape.fill);
    }
  }
  drawPuff(shape) {
    const S = this.S;
    const x0 = Math.max(0, Math.floor((shape.cx - shape.rx) * S));
    const x1 = Math.min(this.sw - 1, Math.ceil((shape.cx + shape.rx) * S));
    const y0 = Math.max(0, Math.floor((shape.cy - shape.ry) * S));
    const y1 = Math.min(this.sh - 1, Math.ceil((shape.cy + shape.ry) * S));
    const a0 = shape.fill[3] / 255;
    for (let yi = y0; yi <= y1; yi += 1) {
      for (let xi = x0; xi <= x1; xi += 1) {
        const dx = ((xi + 0.5) / S - shape.cx) / shape.rx;
        const dy = ((yi + 0.5) / S - shape.cy) / shape.ry;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d >= 1) continue;
        this.blend(xi, yi, [shape.fill[0], shape.fill[1], shape.fill[2], Math.round(a0 * (1 - d) * 255)]);
      }
    }
  }
  drawSky(shape) {
    const S = this.S;
    const stops = shape.stops;
    const y0 = Math.max(0, Math.floor(shape.y * S));
    const y1 = Math.min(this.sh - 1, Math.ceil((shape.y + shape.h) * S));
    const xa = Math.round(shape.x * S); const xb = Math.round((shape.x + shape.w) * S);
    for (let yi = y0; yi <= y1; yi += 1) {
      const fy = (yi + 0.5) / S / shape.h;
      let lo = stops[0]; let hi = stops[stops.length - 1];
      for (let s = 0; s + 1 < stops.length; s += 1) {
        if (fy >= stops[s].offset && fy <= stops[s + 1].offset) { lo = stops[s]; hi = stops[s + 1]; break; }
      }
      const span = hi.offset - lo.offset || 1;
      const k = Math.min(1, Math.max(0, (fy - lo.offset) / span));
      const fill = mixRGBA(lo.color, hi.color, k);
      for (let xi = xa; xi < xb; xi += 1) this.blend(xi, yi, fill);
    }
  }
  draw(shape) {
    if (shape.type === 'poly') this.drawPoly(shape);
    else if (shape.type === 'ellipse') this.drawEllipse(shape);
    else if (shape.type === 'puff') this.drawPuff(shape);
    else if (shape.type === 'sky') this.drawSky(shape);
    else throw new Error('未知形状类型: ' + shape.type);
  }
  // 预乘平均降采样 → Uint8ClampedArray(w*h*4)
  downsample() {
    const S = this.S; const w = this.w; const h = this.h;
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        let pr = 0; let pg = 0; let pb = 0; let pa = 0; let count = 0;
        for (let sy = 0; sy < S; sy += 1) {
          for (let sx = 0; sx < S; sx += 1) {
            const i = ((y * S + sy) * this.sw + (x * S + sx)) * 4;
            const a = this.data[i + 3] / 255;
            pr += this.data[i] * a; pg += this.data[i + 1] * a; pb += this.data[i + 2] * a; pa += a;
            count += 1;
          }
        }
        const o = (y * w + x) * 4;
        const aAvg = pa / count;
        out[o + 3] = Math.round(aAvg * 255);
        if (aAvg > 0) {
          out[o] = Math.round((pr / count) / aAvg);
          out[o + 1] = Math.round((pg / count) / aAvg);
          out[o + 2] = Math.round((pb / count) / aAvg);
        }
      }
    }
    return out;
  }
}

// ============ PNG 编解码（RGBA8，零依赖） ============
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function encodePng(w, h, rgba) {
  const stride = w * 4 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y += 1) {
    raw[y * stride] = 0; // filter: None
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * stride + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
// 供测试解码（支持全部 5 种过滤器；生成器只写 filter 0）。
export function decodePng(buf) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!buf.subarray(0, 8).equals(sig)) throw new Error('PNG 签名无效');
  let pos = 8; let w = 0; let h = 0; let colorType = -1; let bitDepth = -1;
  const idatParts = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9];
      if (bitDepth !== 8 || colorType !== 6) throw new Error('仅支持 8bit RGBA PNG');
    } else if (type === 'IDAT') idatParts.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idatParts));
  const stride = w * 4 + 1;
  const out = new Uint8ClampedArray(w * h * 4);
  const paeth = (a, b, c) => {
    const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < h; y += 1) {
    const filter = raw[y * stride];
    const row = raw.subarray(y * stride + 1, (y + 1) * stride);
    const prev = y > 0 ? out.subarray((y - 1) * w * 4, y * w * 4) : null;
    for (let x = 0; x < w * 4; x += 1) {
      const left = x >= 4 ? out[y * w * 4 + x - 4] : 0;
      const up = prev ? prev[x] : 0;
      const upLeft = prev && x >= 4 ? prev[x - 4] : 0;
      let v = row[x];
      if (filter === 1) v += left;
      else if (filter === 2) v += up;
      else if (filter === 3) v += Math.floor((left + up) / 2);
      else if (filter === 4) v += paeth(left, up, upLeft);
      else if (filter !== 0) throw new Error('未知 PNG filter: ' + filter);
      out[y * w * 4 + x] = v & 255;
    }
  }
  return { width: w, height: h, colorType, bitDepth, data: out };
}

// ============ 变换（摆位：绕 anchor 缩放/旋转 + 可选整体透明度） ============
function transformShape(shape, m) {
  const map = ([x, y]) => {
    let px = (x - m.anchor.x) * m.s;
    let py = (y - m.anchor.y) * m.s;
    if (m.rot) {
      const c = Math.cos(m.rot); const sn = Math.sin(m.rot);
      const nx = px * c - py * sn; const ny = px * sn + py * c;
      px = nx; py = ny;
    }
    return [px + m.cx, py + m.cy];
  };
  const alpha = m.alpha ?? 1;
  const scaled = (fill) => [fill[0], fill[1], fill[2], Math.round(fill[3] * alpha)];
  if (shape.type === 'poly') {
    return { type: 'poly', pts: shape.pts.map(map), fill: scaled(shape.fill) };
  }
  if (shape.type === 'ellipse' || shape.type === 'puff') {
    if (m.rot) throw new Error('ellipse/puff 不支持旋转变换（预览摆位需旋转请用 poly）');
    const [cx, cy] = map([shape.cx, shape.cy]);
    return {
      type: shape.type, cx, cy, rx: shape.rx * m.s, ry: shape.ry * m.s, fill: scaled(shape.fill),
    };
  }
  if (shape.type === 'sky') {
    return {
      type: 'sky', x: m.cx, y: m.cy, w: shape.w * m.s, h: shape.h * m.s, stops: shape.stops,
    };
  }
  throw new Error('未知形状类型: ' + shape.type);
}

// ============ SVG 序列化（与光栅化共用同一份形状模型） ============
function svgNum(n) { return String(Math.round(n * 100) / 100); }
function fillAttrs(fill) {
  const a = fill[3] / 255;
  return `fill="rgb(${fill[0]},${fill[1]},${fill[2]})"` + (a < 1 ? ` fill-opacity="${a.toFixed(3)}"` : '');
}
function shapeToSvg(shape, defs) {
  if (shape.type === 'poly') {
    return `<polygon points="${shape.pts.map((p) => svgNum(p[0]) + ',' + svgNum(p[1])).join(' ')}" ${fillAttrs(shape.fill)}/>`;
  }
  if (shape.type === 'ellipse') {
    return `<ellipse cx="${svgNum(shape.cx)}" cy="${svgNum(shape.cy)}" rx="${svgNum(shape.rx)}" ry="${svgNum(shape.ry)}" ${fillAttrs(shape.fill)}/>`;
  }
  if (shape.type === 'puff') {
    const id = 'puff' + (defs.counter += 1);
    defs.parts.push(
      `<radialGradient id="${id}"><stop offset="0" stop-color="rgb(${shape.fill[0]},${shape.fill[1]},${shape.fill[2]})" stop-opacity="${(shape.fill[3] / 255).toFixed(3)}"/><stop offset="1" stop-color="rgb(${shape.fill[0]},${shape.fill[1]},${shape.fill[2]})" stop-opacity="0"/></radialGradient>`,
    );
    return `<ellipse cx="${svgNum(shape.cx)}" cy="${svgNum(shape.cy)}" rx="${svgNum(shape.rx)}" ry="${svgNum(shape.ry)}" fill="url(#${id})"/>`;
  }
  if (shape.type === 'sky') {
    const id = 'sky' + (defs.counter += 1);
    defs.parts.push(
      `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">` +
      shape.stops.map((s) => `<stop offset="${s.offset}" stop-color="rgb(${s.color[0]},${s.color[1]},${s.color[2]})"/>`).join('') +
      `</linearGradient>`,
    );
    return `<rect x="${svgNum(shape.x)}" y="${svgNum(shape.y)}" width="${svgNum(shape.w)}" height="${svgNum(shape.h)}" fill="url(#${id})"/>`;
  }
  throw new Error('未知形状类型: ' + shape.type);
}
function shapesToSvgInner(shapes, defs) {
  return shapes.map((s) => shapeToSvg(s, defs)).join('\n');
}
function svgDocument(w, h, inner, defs) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n` +
    `<defs>\n${defs.parts.join('\n')}\n</defs>\n${inner}\n</svg>\n`;
}

// layers.svg：图集矢量版（每层一个 <g>，data-* 记录 layerId/zIndex/sourceRect/anchor）。
function buildLayersSvg(paddings) {
  const defs = { parts: [], counter: 0 };
  const groups = LAYERS.map((layer) => {
    const cell = CELLS[layer.id];
    return `<g id="layer-${layer.id}" data-layer-id="${layer.id}" data-z-index="${layer.zIndex}" ` +
      `data-source-rect="${cell.x},${cell.y},${cell.w},${cell.h}" data-anchor="${layer.anchor.x},${layer.anchor.y}" ` +
      `transform="translate(${cell.x},${cell.y})">\n${shapesToSvgInner(LAYER_SHAPES[layer.id], defs)}\n</g>`;
  }).join('\n');
  // 透明边距注记（只读信息，不绘制内容）
  const notes = LAYERS.map((layer) => `<!-- ${layer.id}: padding ${JSON.stringify(paddings[layer.id])} -->`).join('\n');
  return svgDocument(ATLAS.width, ATLAS.height, notes + '\n' + groups, defs);
}

// ============ 静态合成（sky + 岛屿摆位 + environment t=0 粒子） ============
const SKY_STOPS = [
  { offset: 0, color: SKY_TOP, token: 'color.skyTop' },
  { offset: 0.55, color: SKY_MIDDLE, token: 'color.skyMiddle' },
  { offset: 1, color: SKY_BOTTOM, token: 'color.skyBottom' },
];
function buildStaticShapes(viewport) {
  const w = viewport.width; const h = viewport.height;
  const shapes = [{ type: 'sky', x: 0, y: 0, w, h, stops: SKY_STOPS }];
  // 岛屿（z -40/-30）
  for (const pl of ISLAND_PLACEMENTS) {
    const layer = LAYERS.find((l) => l.id === pl.layerId);
    const cell = CELLS[pl.layerId];
    const s = (pl.widthFraction * w) / cell.w;
    for (const shape of LAYER_SHAPES[pl.layerId]) {
      shapes.push(transformShape(shape, {
        anchor: layer.anchor, s, cx: pl.center.x * w, cy: pl.center.y * h, rot: 0, alpha: 1,
      }));
    }
  }
  // t=0 粒子状态（静态版=动态版的时间基准；两视口各自计算）
  const state = computeEnvironmentState({ timeMs: 0, viewport, seed: ENVIRONMENT_SEED });
  const drawLayer = (layerId, cx, cy, sizePx, alpha, rot) => {
    const layer = LAYERS.find((l) => l.id === layerId);
    const cell = CELLS[layerId];
    const s = sizePx / cell.w;
    for (const shape of LAYER_SHAPES[layerId]) {
      shapes.push(transformShape(shape, { anchor: layer.anchor, s, cx, cy, rot, alpha }));
    }
  };
  for (const cloud of state.clouds) {
    drawLayer(cloud.layerId, cloud.x, cloud.y, cloud.sizePx, cloud.opacity, 0);
  }
  for (const light of state.lightSpots) {
    drawLayer(light.layerId, light.x, light.y, light.sizePx, light.opacity, 0);
  }
  for (const leaf of state.leaves) {
    drawLayer(leaf.layerId, leaf.x, leaf.y, leaf.sizePx, leaf.opacity, leaf.rotation);
  }
  return shapes;
}

// ============ proof.svg（分层爆炸图 + 两视口静态证据） ============
const INK = [52, 74, 82, 255];
const MUTED = [117, 112, 138, 255];
function svgText(x, y, size, fill, text, weight) {
  return `<text x="${x}" y="${y}" font-size="${size}" ${weight ? `font-weight="${weight}"` : ''} fill="rgb(${fill[0]},${fill[1]},${fill[2]})" font-family="Segoe UI, PingFang SC, Microsoft YaHei, sans-serif">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`;
}
function buildProofSvg(paddings) {
  const defs = { parts: [], counter: 0 };
  const W = 1180;
  const parts = [];
  parts.push(svgText(40, 46, 26, INK, '浮岛分层背景 · proof（分层爆炸图 + 双视口静态证据）', 'bold'));
  parts.push(svgText(40, 72, 13, MUTED, `seed=${ENVIRONMENT_SEED} · atlas ${ATLAS.width}×${ATLAS.height} · 禁 GIF · 运动由 environment.js 纯计算 · 安全区虚线框为棋盘/文字区`));
  parts.push(`<rect x="24" y="24" width="${W - 48}" height="1032" fill="none" stroke="rgb(222,216,233)" stroke-width="1.5" rx="10"/>`);

  // —— 面板 A：分层爆炸图（zIndex 自底向上）——
  parts.push(svgText(40, 104, 15, INK, 'A · 分层爆炸图（zIndex 升序 = 由远到近）', 'bold'));
  let y = 124;
  const S = 0.75;
  const sorted = [...LAYERS].sort((a, b) => a.zIndex - b.zIndex);
  for (const layer of sorted) {
    const cell = CELLS[layer.id];
    const pad = paddings[layer.id];
    const gh = cell.h * S;
    parts.push(svgText(40, y + 14, 13, INK, `${layer.id}`, 'bold'));
    parts.push(svgText(330, y + 14, 12, MUTED, `sourceRect(${cell.x},${cell.y},${cell.w},${cell.h}) anchor(${layer.anchor.x},${layer.anchor.y}) zIndex ${layer.zIndex} 透明边距 T${pad.top} R${pad.right} B${pad.bottom} L${pad.left}`));
    parts.push(`<rect x="40" y="${y + 22}" width="${cell.w * S}" height="${gh}" fill="none" stroke="rgb(136,170,143)" stroke-width="1" stroke-dasharray="5 4"/>`);
    const inner = LAYER_SHAPES[layer.id].map((shape) => shapeToSvg(transformShape(shape, {
      anchor: { x: 0, y: 0 }, s: S, cx: 40, cy: y + 22, rot: 0, alpha: 1,
    }), defs)).join('\n');
    parts.push(`<g transform="translate(0,0)">${inner}</g>`);
    y += 22 + gh + 16;
  }

  // —— 面板 B/C：两视口静态证据（含安全区叠加）——
  const viewports = [
    { width: 390, height: 844, label: 'B · 静态证据 390×844（static.png 同源）', x: 760 },
    { width: 320, height: 568, label: 'C · 静态证据 320×568', x: 930 },
  ];
  let py = 124;
  for (const vp of viewports) {
    const SS = 0.32;
    const shapes = buildStaticShapes(vp);
    parts.push(svgText(vp.x, py + 14, 13, INK, vp.label, 'bold'));
    const inner = shapes.map((s) => shapeToSvg(s, defs)).join('\n');
    const safe = [SAFE_ZONES.board, SAFE_ZONES.text].map((z) =>
      `<rect x="${svgNum(z.x * vp.width)}" y="${svgNum(z.y * vp.height)}" width="${svgNum(z.w * vp.width)}" height="${svgNum(z.h * vp.height)}" fill="rgba(216,60,60,0.06)" stroke="rgb(216,90,90)" stroke-width="4" stroke-dasharray="10 7"/>`).join('');
    parts.push(`<g transform="translate(${vp.x},${py + 22}) scale(${SS})">${inner}${safe}</g>`);
    parts.push(`<rect x="${vp.x}" y="${py + 22}" width="${vp.width * SS}" height="${vp.height * SS}" fill="none" stroke="rgb(120,140,160)" stroke-width="1"/>`);
    py += 22 + vp.height * SS + 46;
  }
  parts.push(svgText(760, py + 6, 12, MUTED, '红虚线 = 棋盘/文字安全区（高对比漂浮叶禁入）'));
  parts.push(svgText(760, py + 26, 12, MUTED, `静态合成：sky 渐变（skyTop/skyMiddle/skyBottom）+ 岛屿摆位 + environment t=0 粒子`));
  const H = Math.max(y, py + 50) + 24;
  return svgDocument(W, H, parts.join('\n'), defs);
}

// ============ 资产总装（内存构建 → 逐字节可复现） ============
/** 已验收三主题 proof 是手作设计源，不再由旧 environment 形状覆盖。 */
function readAuthoredProof() {
  const proof = readFileSync(join(here, 'proof.svg'));
  const text = proof.toString('utf8');
  for (const marker of ['手作设计源', '浮岛晨光', '薄荷林地', '星夜营地', 'seed=20261121', '390×844']) {
    if (!text.includes(marker)) throw new Error(`手作 proof.svg 缺少标记 ${marker}`);
  }
  const gradients = (text.match(/<(linear|radial)Gradient\b/g) ?? []).length;
  const curves = (text.match(/C-?[\d.]+,/g) ?? []).length;
  if (gradients < 20 || curves < 40) throw new Error(`手作 proof.svg 细节不足：渐变 ${gradients} / 曲线 ${curves}`);
  return proof;
}

function measurePaddings(atlasRGBA) {
  const paddings = {};
  const W = ATLAS.width;
  for (const layer of LAYERS) {
    const cell = CELLS[layer.id];
    let minX = cell.w; let minY = cell.h; let maxX = -1; let maxY = -1;
    for (let y = cell.y; y < cell.y + cell.h; y += 1) {
      for (let x = cell.x; x < cell.x + cell.w; x += 1) {
        if (atlasRGBA[(y * W + x) * 4 + 3] > 0) {
          const lx = x - cell.x; const ly = y - cell.y;
          if (lx < minX) minX = lx;
          if (lx > maxX) maxX = lx;
          if (ly < minY) minY = ly;
          if (ly > maxY) maxY = ly;
        }
      }
    }
    if (maxX < 0) throw new Error(`图层 ${layer.id} 内容为空`);
    paddings[layer.id] = { top: minY, right: cell.w - 1 - maxX, bottom: cell.h - 1 - maxY, left: minX };
    const minPad = Math.min(minY, cell.w - 1 - maxX, cell.h - 1 - maxY, minX);
    if (minPad < 4) throw new Error(`图层 ${layer.id} 透明边距不足（${minPad}px < 4px）`);
  }
  return paddings;
}

export function transformEnvironmentSource(src) {
  const stripped = src
    // export default … → 整行丢弃
    .replace(/^export\s+default\s+.*$/gm, '')
    // export { a, b }; → 整行丢弃
    .replace(/^export\s*\{[^}]*\}\s*;?\s*$/gm, '')
    // export const/function/class → 保留声明本身
    .replace(/^export\s+(const|let|var|function|class)\b/gm, '$1');
  if (stripped.includes('</script')) throw new Error('environment.js 源码包含 </script，无法内联预览包');
  if (/\bexport\b/.test(stripped.replace(/\/\/[^\n]*/g, ''))) {
    throw new Error('environment.js 仍残留 export 语法，无法内联预览包');
  }
  return stripped;
}

function hexStr(rgba) {
  return '#' + [rgba[0], rgba[1], rgba[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/**
 * 构建全部背景资产（不写盘）。固定种子 + 无时间戳 → 两次调用结果逐字节一致。
 * @returns {{ manifest: object, files: Record<string, Buffer> }}
 */
export function buildBackgroundAssets() {
  // 1) 分层图集（PNG + 透明边距实测）
  const raster = new Raster(ATLAS.width, ATLAS.height, 3);
  for (const layer of LAYERS) {
    const cell = CELLS[layer.id];
    for (const shape of LAYER_SHAPES[layer.id]) {
      raster.draw(transformShape(shape, { anchor: { x: 0, y: 0 }, s: 1, cx: cell.x, cy: cell.y, rot: 0, alpha: 1 }));
    }
  }
  const atlasRGBA = raster.downsample();
  const layersPng = encodePng(ATLAS.width, ATLAS.height, atlasRGBA);
  const paddings = measurePaddings(atlasRGBA);
  const layersSvg = buildLayersSvg(paddings);

  // 2) 静态合成（390×844：sky + 岛屿 + environment t=0 粒子）
  const staticViewport = { width: 390, height: 844 };
  const staticShapes = buildStaticShapes(staticViewport);
  const staticRaster = new Raster(390, 844, 2);
  for (const shape of staticShapes) staticRaster.draw(shape);
  const staticPng = encodePng(390, 844, staticRaster.downsample());
  const staticDefs = { parts: [], counter: 0 };
  const staticSvg = svgDocument(390, 844, shapesToSvgInner(staticShapes, staticDefs), staticDefs);

  // 3) proof.svg：已验收三主题手作设计源，读取并校验；构建与 CLI 均原样保留。
  const proofSvg = readAuthoredProof();

  // 4) manifest
  const manifest = {
    meta: {
      name: 'memory-isles-background',
      version: '1.0.0',
      generator: 'generate.mjs',
      seed: ENVIRONMENT_SEED,
      tokensSource: '../../ui-prototype/design-tokens.json',
      tokensUsed: { skyTop: T.skyTop, skyMiddle: T.skyMiddle, skyBottom: T.skyBottom },
      style: '浮岛造型语言沿用 game-table-prototype：草穹顶 + 倒锥岩底 + 悬垂根须。',
      gifPolicy: '禁止整张大 GIF；运动全部由 environment.js 以固定种子+时间纯计算，Canvas 逐帧绘制。',
      determinism: '固定种子纯计算、无时间戳；手作 proof.svg 作为设计源读取校验，generate.mjs 重复运行输出逐字节一致。',
    },
    sky: {
      gradient: SKY_STOPS.map((s) => ({ offset: s.offset, color: hexStr(s.color), token: s.token })),
      note: '静态合成与预览的天空底；运行时亦可用 Canvas 直绘（同色值）。',
    },
    atlas: {
      image: 'layers.png', svg: 'layers.svg',
      width: ATLAS.width, height: ATLAS.height, layerCount: LAYERS.length,
      transparentPadding: '每层 sourceRect 内四周透明边距见 layers[].transparentPadding（实测 ≥4px，不触边）',
    },
    layers: LAYERS.map((l) => ({
      id: l.id, sourceRect: { ...CELLS[l.id] }, anchor: { ...l.anchor },
      zIndex: l.zIndex, parallax: l.parallax, tags: [...l.tags],
      transparentPadding: { ...paddings[l.id] },
    })),
    environment: {
      module: 'environment.js',
      seed: ENVIRONMENT_SEED,
      safeZones: SAFE_ZONES,
      loops: LOOP_DEFS,
      particleCounts: { clouds: 4, lightSpots: 3, leaves: 6 },
      contrast: CONTRAST_RULES,
      reducedMotion: REDUCED_MOTION_NOTE,
      pureComputation: '同 seed 同 timeMs 同 viewport → 状态逐字段一致；无 Date/Math.random/DOM/网络。',
    },
    static: {
      image: 'static.png', svg: 'static.svg', viewport: { width: 390, height: 844 },
      placements: ISLAND_PLACEMENTS,
      note: '静态合成 = sky 渐变 + 岛屿摆位 + environment t=0 粒子基准位；不引用任何 GIF。',
    },
    preview: {
      html: 'preview.html', script: 'preview.js', data: 'preview-data.js',
      viewports: [{ width: 390, height: 844 }, { width: 320, height: 568 }],
      controls: ['play/pause', 'speed', 'time', 'safe-zone-overlay', 'reducedMotion', 'dynamic-vs-static'],
      offlineOnly: true,
    },
    proof: { svg: 'proof.svg', source: 'hand-authored', bytes: proofSvg.length,
      contains: ['浮岛晨光', '薄荷林地', '星夜营地', '多层渐变/曲线/地标', '390×844 静态证据'] },
  };

  // 5) SHA256（只登记资产本体；manifest.json/preview-data.js 内嵌 manifest，不做自引用哈希）
  const sha = (buf) => createHash('sha256').update(buf).digest('hex');
  const svgBuffers = {
    'layers.svg': Buffer.from(layersSvg, 'utf8'),
    'static.svg': Buffer.from(staticSvg, 'utf8'),
    'proof.svg': Buffer.from(proofSvg, 'utf8'),
  };
  manifest.outputs = {
    sha256: {
      'layers.png': sha(layersPng),
      'layers.svg': sha(svgBuffers['layers.svg']),
      'static.png': sha(staticPng),
      'static.svg': sha(svgBuffers['static.svg']),
      'proof.svg': sha(svgBuffers['proof.svg']),
    },
    note: 'SHA256 按当前设计源实测登记于 manifest.outputs.sha256；proof.svg 手作源 bytes+SHA 同步登记且永不覆盖。',
  };

  // 6) 离线预览数据（manifest + 剥离 export 的 environment 源 → file:// 可用）
  const envSource = transformEnvironmentSource(readFileSync(join(here, 'environment.js'), 'utf8'));
  const previewDataJs = [
    '// 由 generate.mjs 自动生成——请勿手改；改动请回到 generate.mjs / environment.js。',
    '// preview-data.js = manifest + environment.js 剥离 export 的源码（new Function 求值），',
    '// 保证预览与测试使用同一份纯计算逻辑；全部本地引用（layers.png / static.png）。',
    'window.__MM_BACKGROUND_DATA = ' + JSON.stringify({
      manifest, atlasImage: 'layers.png', staticImage: 'static.png', envSource,
    }) + ';',
    'window.__MM_ENVIRONMENT = (new Function(' +
      'window.__MM_BACKGROUND_DATA.envSource + "; return MMEnvironment;"))();',
    '',
  ].join('\n');

  const files = {
    'layers.png': layersPng,
    'layers.svg': svgBuffers['layers.svg'],
    'static.png': staticPng,
    'static.svg': svgBuffers['static.svg'],
    'proof.svg': svgBuffers['proof.svg'],
    'manifest.json': Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8'),
    'preview-data.js': Buffer.from(previewDataJs, 'utf8'),
  };
  return { manifest, files };
}

// ============ CLI 入口 ============
function main() {
  const { manifest, files } = buildBackgroundAssets();
  for (const [name, buf] of Object.entries(files)) {
    writeFileSync(join(here, name), buf);
  }
  const kb = (buf) => (buf.length / 1024).toFixed(1);
  console.log('[background] 生成完成（seed=' + ENVIRONMENT_SEED + '）：');
  for (const name of Object.keys(files)) console.log(`  ${name}  ${kb(files[name])} KB`);
  console.log('[background] layers=' + manifest.layers.length +
    ' loops=' + manifest.environment.loops.length +
    ' safeZones=' + Object.keys(manifest.environment.safeZones).join('/') +
    '（棋盘+文字）');
}
const invokedScript = process.argv[1] ? resolve(process.argv[1]) : '';
const thisFile = fileURLToPath(import.meta.url);
if (invokedScript && invokedScript.toLowerCase() === thisFile.toLowerCase()) {
  main();
}







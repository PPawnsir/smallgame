#!/usr/bin/env node
// B · 卡片翻面程序时间轴与状态视觉规范 —— 离线确定性生成器（无网络、无浏览器）。
//
// 只原创生成统一卡背 card-back.svg / card-back.png（纯 Node 自研 PNG 编码），
// 并把 15 个固定水果 SVG（复用 design/runtime-assets/fruits 原图，不改不动）
// 与源 SHA-256 嵌入 preview-data.js；另产出 proof.svg 与 manifest.json。
// 禁止制作整套翻牌序列帧：翻面由 motion.js 的程序时间轴（flipPose）驱动。
// 所有输出确定性：不含时间戳，重跑逐字节一致（SHA 可复算锁定）。
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const require_ = createRequire(import.meta.url);
const motion = require_('./motion.js'); // UMD：Node CJS 语义加载

const readJson = (rel) => JSON.parse(readFileSync(join(here, rel), 'utf8'));
const tokens = readJson('../../ui-prototype/design-tokens.json');

// motion.js 内联色值必须与 design-tokens.json 一一相等（防漂移，测试再交叉锁定）。
for (const [key, value] of Object.entries(motion.TOKENS)) {
  if (tokens.color[key] !== value) {
    throw new Error(`motion.js TOKENS.${key}(${value}) 与 design-tokens.json(${tokens.color[key]}) 不一致`);
  }
}

// 15 个固定水果（与 miniprogram/assets/manifest.ts FRUIT_FILE_NAMES 同序；复用原图）。
const FRUIT_FILE_NAMES = [
  'apple', 'pear', 'orange', 'lemon', 'banana', 'watermelon', 'grapes',
  'strawberry', 'pineapple', 'kiwi', 'cherries', 'mango', 'peach', 'coconut', 'blueberry',
];
const FRUIT_DIR = join(here, '../../runtime-assets/fruits');

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function scanFruits() {
  const actual = readdirSync(FRUIT_DIR).filter((n) => n.endsWith('.svg')).map((n) => n.replace(/\.svg$/, '')).sort();
  const expected = [...FRUIT_FILE_NAMES].sort();
  if (actual.length !== expected.length || actual.some((n, i) => n !== expected[i])) {
    throw new Error(`runtime-assets/fruits 与固定 15 水果清单不符：${actual.join(',')}`);
  }
  return FRUIT_FILE_NAMES.map((id) => {
    const raw = readFileSync(join(FRUIT_DIR, `${id}.svg`));
    const text = raw.toString('utf8');
    const label = /<svg\b[^>]*aria-label="([^"]+)"/.exec(text);
    return {
      id,
      name: label ? label[1] : id,
      sha256: sha256(raw),
      svg: text,
    };
  });
}

// 卡片几何：设计资产按生产最大卡 132×156（mobile-layout MAX_CARD_PX 132、CARD_ASPECT 1.18）
// 的 2x 出图；圆角 radius.cardRegular 12 → 24；透明外缘 2px 防缩放裁边。
const GEOMETRY = {
  cardWidth: 264,
  cardHeight: 312,
  radius: 24,
  transparentMargin: 2,
  borderWidth: 4,
  innerLineInset: 7,
  fruitContentBox: 0.72,
  pngWidth: 268,
  pngHeight: 316,
  runtimeMaxCard: { width: 132, height: 156 },
};

const hexToRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// ---------- PNG 编码（colorType 6 / RGBA8 / filter 0，zlib deflate） ----------
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: None
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- 卡背栅格（深色双生纹：145° 渐变 + 顶部高光 + 双生点标） ----------
function roundedRectSDF(lx, ly, x0, y0, w, h, r) {
  const qx = Math.abs(lx - (x0 + w / 2)) - (w / 2 - r);
  const qy = Math.abs(ly - (y0 + h / 2)) - (h / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
function renderCardBackPng() {
  const { cardWidth: W, cardHeight: H, radius: R, transparentMargin: M } = GEOMETRY;
  const pw = GEOMETRY.pngWidth;
  const ph = GEOMETRY.pngHeight;
  const top = hexToRgb(tokens.color.cardBackTop);
  const bottom = hexToRgb(tokens.color.cardBackBottom);
  // CSS 145° 渐变轴：方向向量（sin145°, -cos145°），模长恰为 1。
  const gx = Math.sin((145 * Math.PI) / 180);
  const gy = -Math.cos((145 * Math.PI) / 180);
  const projLen = W * gx + H * gy;
  // 顶部高光：circle at 22% 14%，transparent 28%（半径 = 中心到最远角距离 × 0.28）。
  const hx = 0.22 * W;
  const hy = 0.14 * H;
  const hlR = 0.28 * Math.max(
    Math.hypot(hx, hy), Math.hypot(W - hx, hy),
    Math.hypot(hx, H - hy), Math.hypot(W - hx, H - hy),
  );
  const rgba = new Uint8Array(pw * ph * 4);
  for (let y = 0; y < ph; y += 1) {
    for (let x = 0; x < pw; x += 1) {
      const lx = x - M;
      const ly = y - M;
      const d = roundedRectSDF(lx, ly, 0, 0, W, H, R);
      const alpha = clamp(0.5 - d, 0, 1);
      if (alpha <= 0) continue;
      const t = clamp((lx * gx + ly * gy) / projLen, 0, 1);
      let r = lerp(top[0], bottom[0], t);
      let g = lerp(top[1], bottom[1], t);
      let b = lerp(top[2], bottom[2], t);
      const dh = Math.hypot(lx - hx, ly - hy);
      if (dh < hlR) {
        const add = 0.18 * (1 - dh / hlR);
        r = lerp(r, 255, add);
        g = lerp(g, 255, add);
        b = lerp(b, 255, add);
      }
      // 内侧细描线（inset 7，宽 2，rgba(240,226,181,.32)）。
      const dIn = roundedRectSDF(lx, ly, 7, 7, W - 14, H - 14, R - 7);
      const lineCov = clamp(1.5 - Math.abs(dIn), 0, 1) * 0.32;
      if (lineCov > 0) {
        r = lerp(r, 240, lineCov);
        g = lerp(g, 226, lineCov);
        b = lerp(b, 181, lineCov);
      }
      // 双生点标：中央双圆环（r=34，间距 30，宽 5，#F2D89D α.85）+ 外缘弱圈（r=56，α.18）。
      const cx = W / 2;
      const cy = H / 2;
      const dF = Math.hypot(lx - cx, ly - cy);
      const faintCov = clamp(1.5 - Math.abs(dF - 56), 0, 1) * 0.18;
      if (faintCov > 0) {
        r = lerp(r, 232, faintCov);
        g = lerp(g, 222, faintCov);
        b = lerp(b, 180, faintCov);
      }
      const dA = Math.hypot(lx - (cx - 15), ly - cy);
      const dB = Math.hypot(lx - (cx + 15), ly - cy);
      const markCov = Math.max(
        clamp(2.5 - Math.abs(dA - 34) + 0.5, 0, 1),
        clamp(2.5 - Math.abs(dB - 34) + 0.5, 0, 1),
      ) * 0.85;
      if (markCov > 0) {
        r = lerp(r, 242, markCov);
        g = lerp(g, 216, markCov);
        b = lerp(b, 157, markCov);
      }
      // 深色描边（宽 4，与卡背底色同源 cardBackBottom）。
      const borderCov = clamp(0.5 + (d + GEOMETRY.borderWidth), 0, 1);
      if (borderCov > 0) {
        r = lerp(r, bottom[0], borderCov);
        g = lerp(g, bottom[1], borderCov);
        b = lerp(b, bottom[2], borderCov);
      }
      const i = (y * pw + x) * 4;
      rgba[i] = Math.round(r);
      rgba[i + 1] = Math.round(g);
      rgba[i + 2] = Math.round(b);
      rgba[i + 3] = Math.round(alpha * 255);
    }
  }
  return encodePng(pw, ph, rgba);
}

// ---------- card-back.svg（与 PNG 同构的矢量版，渐变/高光/双生点标同源 token） ----------
function buildCardBackSvg() {
  const { cardWidth: W, cardHeight: H, radius: R, transparentMargin: M, pngWidth: PW, pngHeight: PH } = GEOMETRY;
  const gx = Math.sin((145 * Math.PI) / 180).toFixed(4);
  const gy = (-Math.cos((145 * Math.PI) / 180)).toFixed(4);
  const cx = W / 2 + M;
  const cy = H / 2 + M;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${PW}" height="${PH}" viewBox="0 0 ${PW} ${PH}" role="img" aria-label="记忆翻牌卡背双生纹">`,
    `<title>卡背 · 深色双生纹（cardBackTop→cardBackBottom 145° + 双生点标）</title>`,
    '<defs>',
    `<linearGradient id="back" x1="${(0.5 - gx / 2).toFixed(4)}" y1="${(0.5 - gy / 2).toFixed(4)}" x2="${(0.5 + gx / 2).toFixed(4)}" y2="${(0.5 + gy / 2).toFixed(4)}">`,
    `<stop offset="0" stop-color="${tokens.color.cardBackTop}"/>`,
    `<stop offset="1" stop-color="${tokens.color.cardBackBottom}"/>`,
    '</linearGradient>',
    `<radialGradient id="hl" cx="0.22" cy="0.14" r="0.33">`,
    '<stop offset="0" stop-color="#FFFFFF" stop-opacity="0.18"/>',
    '<stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>',
    '</radialGradient>',
    `<clipPath id="card"><rect x="${M}" y="${M}" width="${W}" height="${H}" rx="${R}" ry="${R}"/></clipPath>`,
    '</defs>',
    `<g clip-path="url(#card)">`,
    `<rect x="${M}" y="${M}" width="${W}" height="${H}" rx="${R}" ry="${R}" fill="url(#back)"/>`,
    `<rect x="${M}" y="${M}" width="${W}" height="${H}" rx="${R}" ry="${R}" fill="url(#hl)"/>`,
    `<circle cx="${cx}" cy="${cy}" r="56" fill="none" stroke="#E8DEB4" stroke-opacity="0.18" stroke-width="2"/>`,
    `<circle cx="${cx - 15}" cy="${cy}" r="34" fill="none" stroke="#F2D89D" stroke-opacity="0.85" stroke-width="5"/>`,
    `<circle cx="${cx + 15}" cy="${cy}" r="34" fill="none" stroke="#F2D89D" stroke-opacity="0.85" stroke-width="5"/>`,
    `<rect x="${M + 7}" y="${M + 7}" width="${W - 14}" height="${H - 14}" rx="${R - 7}" ry="${R - 7}" fill="none" stroke="#F0E2B5" stroke-opacity="0.32" stroke-width="2"/>`,
    '</g>',
    `<rect x="${M}" y="${M}" width="${W}" height="${H}" rx="${R}" ry="${R}" fill="none" stroke="${tokens.color.cardBackBottom}" stroke-width="${GEOMETRY.borderWidth}" clip-path="url(#card)"/>`,
    '</svg>',
    '',
  ];
  return parts.join('\n');
}

// ---------- proof.svg（正反面 + 四状态一页汇总，离线矢量证据） ----------
function fruitDataUri(fruit) {
  return `data:image/svg+xml;base64,${Buffer.from(fruit.svg, 'utf8').toString('base64')}`;
}

function buildProofSvg(fruits, backSvgText, backPngBuffer) {
  const C = tokens.color;
  const backUri = `data:image/svg+xml;base64,${Buffer.from(backSvgText, 'utf8').toString('base64')}`;
  const backPngUri = `data:image/png;base64,${backPngBuffer.toString('base64')}`;
  const states = motion.STATE_KEYS.map((k) => motion.STATE_CONFIG[k]);
  const samples = ['apple', 'grapes', 'watermelon'];
  const sampleFruits = samples.map((id) => fruits.find((f) => f.id === id));
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const out = [];
  out.push('<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="980" viewBox="0 0 1280 980" font-family="\'Microsoft YaHei\',\'PingFang SC\',Arial,sans-serif">');
  out.push('<title>卡片翻面规范 proof · 正反面与四状态</title>');
  out.push(`<rect width="1280" height="980" fill="#F6F4F9"/>`);
  out.push(`<text x="48" y="54" font-size="26" font-weight="700" fill="#344A52">卡片翻面程序时间轴与状态视觉规范 · proof</text>`);
  out.push(`<text x="48" y="82" font-size="14" fill="#75708A">Canvas 程序翻面（${motion.FLIP.durationMs}ms / ${motion.FLIP.easing} / 中点 0.5 精确换面一次）· 四状态独立语义覆盖层 · 禁止序列帧</text>`);
  // 行 1：卡背（SVG 与 PNG 同图）+ 卡面（3 个样例水果）。
  out.push(`<text x="48" y="128" font-size="16" font-weight="700" fill="#344A52">卡背 card-back（${GEOMETRY.pngWidth}×${GEOMETRY.pngHeight}，透明外缘 ${GEOMETRY.transparentMargin}px，圆角 ${GEOMETRY.radius}）</text>`);
  out.push(`<image x="48" y="140" width="132" height="156" href="${backPngUri}"/>`);
  out.push(`<image x="200" y="140" width="132" height="156" href="${backUri}"/>`);
  out.push(`<text x="48" y="316" font-size="12" fill="#75708A">PNG（RGBA 透明）</text>`);
  out.push(`<text x="200" y="316" font-size="12" fill="#75708A">SVG（同源矢量）</text>`);
  out.push(`<text x="420" y="128" font-size="16" font-weight="700" fill="#344A52">卡面 cardFront（${C.cardFront} + ${C.cardEdge} 描边，水果 72% 内容框）</text>`);
  sampleFruits.forEach((f, i) => {
    const fx = 420 + i * 156;
    out.push(`<rect x="${fx}" y="140" width="132" height="156" rx="12" fill="#FFFCF3" stroke="${C.cardEdge}" stroke-width="4"/>`);
    out.push(`<rect x="${fx + 8}" y="148" width="116" height="140" rx="8" fill="none" stroke="#C7B38B" stroke-opacity="0.26" stroke-width="2"/>`);
    out.push(`<image x="${fx + 19}" y="162" width="95" height="95" href="${fruitDataUri(f)}"/>`);
    out.push(`<text x="${fx + 66}" y="284" font-size="12" fill="#75708A" text-anchor="middle">${esc(f.name)} · ${f.id}</text>`);
  });
  out.push(`<text x="936" y="128" font-size="16" font-weight="700" fill="#344A52">时间轴（横向缩放 |cos|）</text>`);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  ticks.forEach((p, i) => {
    const tx = 936 + i * 64;
    const eased = motion.easeInOutCubic(p);
    const w = Math.max(2, 44 * Math.abs(Math.cos(Math.PI * eased)));
    out.push(`<rect x="${tx + 22 - w / 2}" y="${190 - 26 * (1 - 0.08 * Math.sin(Math.PI * eased)) / 1}" width="${w.toFixed(1)}" height="${(52 * (1 - 0.08 * Math.sin(Math.PI * eased))).toFixed(1)}" rx="6" fill="${p < 0.5 ? C.cardBackTop : C.cardFront}" stroke="${p < 0.5 ? C.cardBackBottom : C.cardEdge}" stroke-width="2"/>`);
    out.push(`<text x="${tx + 22}" y="272" font-size="11" fill="#75708A" text-anchor="middle">${Math.round(p * motion.FLIP.durationMs)}ms</text>`);
  });
  out.push(`<text x="958" y="316" font-size="12" font-weight="700" fill="#C77F45" text-anchor="middle">↑ 260ms 中点：宽度 0 · 恰好换面一次</text>`);
  // 行 2：四状态覆盖层。
  out.push(`<text x="48" y="368" font-size="16" font-weight="700" fill="#344A52">四类状态覆盖层（键 = SceneFrame/CardViewModel 字段；ring 样式 + 图形 + 文字，不只靠颜色）</text>`);
  states.forEach((s, i) => {
    const sx = 48 + i * 300;
    const isBack = s.facePolicy === 'back';
    out.push(`<image x="${sx}" y="386" width="132" height="156" href="${isBack ? backPngUri : buildFrontDataUri(sampleFruits[0])}"/>`);
    drawStateOverlayInSvg(out, sx, 386, 132, 156, s);
    out.push(`<text x="${sx}" y="570" font-size="14" font-weight="700" fill="${s.ringColor}">${esc(s.glyph)} ${esc(s.label)} · ${s.key}</text>`);
    out.push(`<text x="${sx}" y="592" font-size="11" fill="#75708A">${esc(s.ringStyle)} / ${s.animation.kind} ${s.animation.periodMs || s.animation.durationMs}ms / 叠于${isBack ? '背面' : '卡面'}</text>`);
    out.push(`<text x="${sx}" y="610" font-size="11" fill="#75708A">${esc(s.note)}</text>`);
  });
  // 行 3：减少动态。
  out.push(`<text x="48" y="664" font-size="16" font-weight="700" fill="#344A52">reducedMotion（减少动态）</text>`);
  out.push(`<rect x="48" y="678" width="1200" height="64" rx="10" fill="#FFFFFF" stroke="#DED8E9"/>`);
  out.push(`<text x="68" y="706" font-size="13" fill="#344A52">翻面：立即换面（durationMs=0），无横向缩放/明暗动画；状态：静态终值（无抖动/脉冲，glow 固定 0.25，亮度 1）——语义仍由 ring 形状 + 图形 + 文字传达。</text>`);
  out.push(`<text x="68" y="730" font-size="12" fill="#75708A">preview.html 勾选「减少动态」可对照查看；与生产 SceneFrame.reducedMotion 字段同义。</text>`);
  // 底部登记。
  out.push(`<text x="48" y="778" font-size="16" font-weight="700" fill="#344A52">复用水果清单（15，无增删，原图未改）</text>`);
  out.push(`<text x="48" y="804" font-size="12" fill="#55756D">${fruits.map((f) => `${f.name}(${f.id})`).join(' · ')}</text>`);
  out.push(`<text x="48" y="838" font-size="16" font-weight="700" fill="#344A52">色值（ui-prototype/design-tokens.json）</text>`);
  out.push(`<text x="48" y="864" font-size="12" fill="#55756D">cardFront ${C.cardFront} · cardBackTop ${C.cardBackTop} · cardBackBottom ${C.cardBackBottom} · selected ${C.selected} · matched ${C.matched} · mismatch ${C.mismatch}</text>`);
  out.push(`<text x="48" y="898" font-size="16" font-weight="700" fill="#344A52">登记</text>`);
  out.push(`<text x="48" y="924" font-size="12" fill="#55756D">productionWriteback:false（设计侧验收，不回写生产 manifest/首页）· 生成器 generate.mjs（确定性，无时间戳）· 详见 manifest.json（含全部 SHA-256）</text>`);
  out.push('</svg>');
  return out.join('\n');
}

function buildFrontDataUri(fruit) {
  const C = tokens.color;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="132" height="156" viewBox="0 0 132 156">`,
    `<rect x="0" y="0" width="132" height="156" rx="12" fill="#FFFCF3" stroke="${C.cardEdge}" stroke-width="4"/>`,
    `<rect x="8" y="8" width="116" height="140" rx="8" fill="none" stroke="#C7B38B" stroke-opacity="0.26" stroke-width="2"/>`,
    `<image x="19" y="31" width="95" height="95" href="${fruitDataUri(fruit)}"/>`,
    `</svg>`,
  ].join('');
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

function drawStateOverlayInSvg(out, x, y, w, h, s) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const col = s.ringColor;
  if (s.ringStyle === 'corner-brackets-dashed') {
    const L = 26;
    [[x + 4, y + 4, 1, 1], [x + w - 4, y + 4, -1, 1], [x + 4, y + h - 4, 1, -1], [x + w - 4, y + h - 4, -1, -1]].forEach(([bx, by, sx, sy]) => {
      out.push(`<path d="M ${bx + sx * L} ${by} L ${bx} ${by} L ${bx} ${by + sy * L}" fill="none" stroke="${col}" stroke-width="${s.ringWidth}" stroke-dasharray="7 5"/>`);
    });
    out.push(`<text x="${cx}" y="${cy + 8}" font-size="30" text-anchor="middle" fill="${col}" font-weight="700">${s.glyph}</text>`);
  } else if (s.ringStyle === 'double-ring') {
    out.push(`<rect x="${x + 3}" y="${y + 3}" width="${w - 6}" height="${h - 6}" rx="12" fill="none" stroke="${col}" stroke-width="${s.ringWidth}"/>`);
    out.push(`<rect x="${x + 9}" y="${y + 9}" width="${w - 18}" height="${h - 18}" rx="8" fill="none" stroke="${col}" stroke-width="2" stroke-opacity="0.7"/>`);
    out.push(`<text x="${cx}" y="${cy + 10}" font-size="30" text-anchor="middle" fill="${col}" font-weight="700">${s.glyph}</text>`);
  } else if (s.ringStyle === 'solid-ring-badge') {
    out.push(`<rect x="${x + 3}" y="${y + 3}" width="${w - 6}" height="${h - 6}" rx="12" fill="none" stroke="${col}" stroke-width="${s.ringWidth}"/>`);
    out.push(`<circle cx="${x + w - 8}" cy="${y + 10}" r="13" fill="${col}" stroke="#F4F3D9" stroke-width="3"/>`);
    out.push(`<text x="${x + w - 8}" y="${y + 16}" font-size="16" text-anchor="middle" fill="#FFFFFF" font-weight="700">✓</text>`);
    out.push(`<text x="${cx}" y="${cy + 72}" font-size="13" text-anchor="middle" fill="${col}" font-weight="700">${s.label}</text>`);
  } else {
    out.push(`<rect x="${x + 3}" y="${y + 3}" width="${w - 6}" height="${h - 6}" rx="12" fill="none" stroke="${col}" stroke-width="${s.ringWidth}"/>`);
    out.push(`<text x="${cx}" y="${cy + 12}" font-size="34" text-anchor="middle" fill="${col}" font-weight="700">${s.glyph}</text>`);
    out.push(`<text x="${cx}" y="${cy + 72}" font-size="13" text-anchor="middle" fill="${col}" font-weight="700">${s.label}</text>`);
  }
}

// ---------- preview-data.js（离线预览数据：卡背 + 15 水果 + token，全 data URI 内嵌） ----------
function buildPreviewData(fruits, backSvgText, backPngBuffer) {
  const payload = {
    meta: {
      name: 'cards-preview',
      generator: 'generate.mjs',
      productionWriteback: false,
      offline: true,
      fruitCount: fruits.length,
      note: '由 generate.mjs 确定性生成，勿手改；重跑生成器覆盖。',
    },
    cardBack: {
      svgDataUri: `data:image/svg+xml;base64,${Buffer.from(backSvgText, 'utf8').toString('base64')}`,
      pngDataUri: `data:image/png;base64,${backPngBuffer.toString('base64')}`,
      width: GEOMETRY.pngWidth,
      height: GEOMETRY.pngHeight,
      radius: GEOMETRY.radius,
      transparentMargin: GEOMETRY.transparentMargin,
    },
    cardFront: {
      backgroundTop: '#FFFCF3',
      background: tokens.color.cardFront,
      border: tokens.color.cardEdge,
      innerLine: 'rgba(199,179,139,.26)',
      ink: tokens.color.cardInk,
      fruitContentBox: GEOMETRY.fruitContentBox,
    },
    fruits: fruits.map((f) => ({
      id: f.id,
      name: f.name,
      sha256: f.sha256,
      svgDataUri: fruitDataUri(f),
    })),
    tokens: {
      cardFront: tokens.color.cardFront,
      cardBackTop: tokens.color.cardBackTop,
      cardBackBottom: tokens.color.cardBackBottom,
      cardEdge: tokens.color.cardEdge,
      selected: tokens.color.selected,
      matched: tokens.color.matched,
      mismatch: tokens.color.mismatch,
    },
    geometry: GEOMETRY,
    flip: motion.FLIP,
    states: motion.STATE_KEYS.map((k) => {
      const c = motion.STATE_CONFIG[k];
      return {
        key: c.key,
        sceneFrameField: c.sceneFrameField,
        label: c.label,
        glyph: c.glyph,
        ringColor: c.ringColor,
        ringStyle: c.ringStyle,
        ringWidth: c.ringWidth,
        facePolicy: c.facePolicy,
        animation: c.animation,
        note: c.note,
      };
    }),
  };
  return [
    '// 由 generate.mjs 确定性生成 —— 勿手改；重跑生成器会覆盖本文件。',
    '// 内嵌：统一卡背（SVG/PNG data URI）+ 15 个复用水果 SVG（原图未改，附源 SHA-256）+ token。',
    '(function (global) {',
    `  global.__CARDS_PREVIEW_DATA__ = ${JSON.stringify(payload, null, 2)};`,
    '})(typeof window !== \'undefined\' ? window : globalThis);',
    '',
  ].join('\n');
}

// ---------- manifest.json（登记正反面尺寸/边界/复用清单/时长/SHA，不回写生产） ----------
const STATE_COLOR_TOKEN = {
  candidate: 'cardFront',
  precise: 'selected',
  matched: 'matched',
  mismatch: 'mismatch',
};
function buildManifest(fruits, backSvgSha, backPngSha, proofSha, previewDataSha) {
  return {
    meta: {
      name: 'cards',
      kind: 'design/canvas-assets/cards',
      spec: 'B · 卡片翻面程序时间轴与状态视觉规范',
      generator: 'generate.mjs',
      generatorSha256: sha256(readFileSync(join(here, 'generate.mjs'))),
      motion: 'motion.js',
      motionSha256: sha256(readFileSync(join(here, 'motion.js'))),
      productionWriteback: false,
      deterministic: true,
      sequenceFrames: false,
      note: '翻面由 motion.js 程序时间轴驱动；禁止制作整套翻牌序列帧。生产 manifest 与首页不受本卡影响。',
    },
    geometry: GEOMETRY,
    cardBack: {
      svg: { file: 'card-back.svg', sha256: backSvgSha },
      png: {
        file: 'card-back.png',
        sha256: backPngSha,
        width: GEOMETRY.pngWidth,
        height: GEOMETRY.pngHeight,
        colorType: 6,
        bitDepth: 8,
        filter: 0,
        transparentOutside: '圆角外 + 2px 透明外缘全透明，卡体不透明',
      },
    },
    cardFront: {
      background: `linear-gradient(145deg, #FFFCF3 0%, ${tokens.color.cardFront} 100%)`,
      border: { color: tokens.color.cardEdge, width: GEOMETRY.borderWidth },
      innerLine: { inset: GEOMETRY.innerLineInset, color: 'rgba(199,179,139,.26)' },
      fruitContentBox: GEOMETRY.fruitContentBox,
      fruits: {
        count: fruits.length,
        dir: '../../runtime-assets/fruits',
        files: fruits.map((f) => f.id),
        sha256: Object.fromEntries(fruits.map((f) => [f.id, f.sha256])),
        reuseOnly: '复用固定 15 水果原图（无增删、未修改），禁止重新绘制水果',
      },
    },
    tokens: {
      source: '../../ui-prototype/design-tokens.json',
      color: {
        cardFront: tokens.color.cardFront,
        cardBackTop: tokens.color.cardBackTop,
        cardBackBottom: tokens.color.cardBackBottom,
        cardEdge: tokens.color.cardEdge,
        selected: tokens.color.selected,
        matched: tokens.color.matched,
        mismatch: tokens.color.mismatch,
      },
    },
    flip: motion.FLIP,
    states: Object.fromEntries(motion.STATE_KEYS.map((k) => {
      const c = motion.STATE_CONFIG[k];
      return [k, {
        sceneFrameField: c.sceneFrameField,
        label: c.label,
        glyph: c.glyph,
        colorToken: STATE_COLOR_TOKEN[k],
        ringColor: c.ringColor,
        ringStyle: c.ringStyle,
        ringWidth: c.ringWidth,
        facePolicy: c.facePolicy,
        animation: c.animation,
        note: c.note,
      }];
    })),
    sceneFrameMapping: motion.SCENE_FRAME_FIELDS,
    reducedMotion: {
      flip: '立即换面（durationMs=0，无横向缩放/整体缩放/明暗动画）',
      states: '静态终值（offsetX=0、scale=1、brightness=1、glow 固定 0.25），语义仍由形状+图形+文字传达',
      field: 'SceneFrame.reducedMotion',
    },
    preview: {
      entry: 'preview.html',
      files: ['preview.html', 'preview.js', 'preview-data.js', 'motion.js'],
      offline: true,
      capabilities: ['播放/暂停', '拖动时间轴', '切换 15 水果', '切换四类状态', '中点换面对照', '减少动态版'],
      data: { file: 'preview-data.js', sha256: previewDataSha },
    },
    proof: { file: 'proof.svg', sha256: proofSha },
    tests: {
      file: 'cards.test.mjs',
      command: 'node apps/memory-match/design/canvas-assets/cards/generate.mjs && node --test apps/memory-match/design/canvas-assets/cards/cards.test.mjs',
      asserts: ['15 水果无增删', '恰好中点换面一次', '缩放不为负', '状态视觉参数完整', 'SHA 一致', '透明 PNG', '离线预览有效'],
    },
  };
}

// ---------- main ----------
const fruits = scanFruits();
const backSvg = buildCardBackSvg();
const backPng = renderCardBackPng();
const proofSvg = buildProofSvg(fruits, backSvg, backPng);
const previewData = buildPreviewData(fruits, backSvg, backPng);

writeFileSync(join(here, 'card-back.svg'), backSvg, 'utf8');
writeFileSync(join(here, 'card-back.png'), backPng);
writeFileSync(join(here, 'proof.svg'), proofSvg, 'utf8');
writeFileSync(join(here, 'preview-data.js'), previewData, 'utf8');

const manifest = buildManifest(
  fruits,
  sha256(Buffer.from(backSvg, 'utf8')),
  sha256(backPng),
  sha256(Buffer.from(proofSvg, 'utf8')),
  sha256(Buffer.from(previewData, 'utf8')),
);
writeFileSync(join(here, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

console.log('card-back.svg:', `${GEOMETRY.pngWidth}x${GEOMETRY.pngHeight}`, `${Buffer.byteLength(backSvg, 'utf8')}B`);
console.log('card-back.png:', `${backPng.length}B`, `sha256=${sha256(backPng).slice(0, 16)}…`);
console.log('proof.svg:', `${Buffer.byteLength(proofSvg, 'utf8')}B`);
console.log('preview-data.js:', `${Buffer.byteLength(previewData, 'utf8')}B`, `fruits=${fruits.length}`);
console.log('manifest.json written (productionWriteback=false)');

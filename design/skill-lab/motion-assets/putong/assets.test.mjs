// 蒲瞳枝桠生长素材契约测试（node --test）
// 验收命令：cd apps/memory-match && node design/skill-lab/motion-assets/putong/generate.mjs && node --test design/skill-lab/motion-assets/putong/assets.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(readFileSync(join(HERE, 'manifest.json'), 'utf8'));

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
const cache = new Map();
function img(file) {
  if (!cache.has(file)) cache.set(file, decodePng(file));
  return cache.get(file);
}

// ---------- 像素统计工具 ----------
function stats(im) {
  const n = im.w * im.h;
  let transparent = 0, opaque = 0, semi = 0, green = 0, maxA = 0;
  const buckets = new Set();
  for (let i = 0; i < n; i++) {
    const o = i * 4, a = im.data[o + 3];
    if (a > maxA) maxA = a;
    if (a === 0) transparent++;
    else if (a > 200) {
      opaque++;
      buckets.add(`${im.data[o] >> 4},${im.data[o + 1] >> 4},${im.data[o + 2] >> 4}`);
      if (im.data[o + 1] > im.data[o] && im.data[o + 1] > im.data[o + 2]) green++;
    } else semi++;
  }
  return { transparent, opaque, semi, green, maxA, colorBuckets: buckets.size,
    occupied: opaque + semi, coverage: (opaque + semi) / n,
    transparentRatio: transparent / n };
}
function regionTransparent(im, x0, y0, x1, y1) {
  let t = 0, n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    n++; if (im.data[(y * im.w + x) * 4 + 3] < 16) t++;
  }
  return t / n;
}
function circleTransparent(im, cx, cy, r) {
  let t = 0, n = 0;
  for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
    if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > r * r) continue;
    n++; if (im.data[(y * im.w + x) * 4 + 3] < 16) t++;
  }
  return t / n;
}
function diffRatio(a, b) {
  assert.equal(a.w, b.w); assert.equal(a.h, b.h);
  let d = 0;
  const n = a.w * a.h;
  for (let i = 0; i < n; i++) {
    const oa = a.data[i * 4 + 3] > 16, ob = b.data[i * 4 + 3] > 16;
    if (oa !== ob) d++;
    else if (oa) {
      const dr = Math.abs(a.data[i * 4] - b.data[i * 4]) +
        Math.abs(a.data[i * 4 + 1] - b.data[i * 4 + 1]) +
        Math.abs(a.data[i * 4 + 2] - b.data[i * 4 + 2]);
      if (dr > 40) d++;
    }
  }
  return d / n;
}

// 序列素材清单（来自 manifest 契约）
const gazeStages = manifest.sequences['leaf-gaze'].stages;
const scanStages = manifest.sequences['leaf-scan'].stages;
const scanFinal = manifest.sequences['leaf-scan'].final;
const allStageFiles = [
  ...gazeStages.map(s => s.file),
  ...scanStages.map(s => s.file),
  scanFinal.file,
];

// ---------- 1. 分镜契约字段 ----------
test('manifest 登记 petMotion=leaf-gaze / boardTheme=leaf-scan 分镜契约', () => {
  assert.equal(manifest.pet, 'putong');
  assert.equal(manifest.petMotion, 'leaf-gaze');
  assert.equal(manifest.boardTheme, 'leaf-scan');
  assert.equal(manifest.sequences['leaf-gaze'].role, 'petMotion');
  assert.equal(manifest.sequences['leaf-scan'].role, 'boardTheme');
  assert.equal(gazeStages.length, 3, 'leaf-gaze 须有 3 个生长阶段');
  assert.equal(scanStages.length, 3, 'leaf-scan 须有 3 个缠绕阶段');
  assert.ok(scanFinal, 'leaf-scan 须有最终叶印');
  assert.equal(manifest.sequences['leaf-gaze'].canvas.width, 256);
  assert.equal(manifest.sequences['leaf-scan'].canvas.width, 192);
  // 阶段时长比例：每条序列合计为 1（leaf-scan 含 final）
  const sum = (arr) => arr.reduce((s, x) => s + x.durationRatio, 0);
  assert.ok(Math.abs(sum(gazeStages) - 1) < 1e-6, 'leaf-gaze 时长比例和须为 1');
  assert.ok(Math.abs(sum([...scanStages, scanFinal]) - 1) < 1e-6, 'leaf-scan 时长比例和须为 1');
  for (const st of [...gazeStages, ...scanStages, scanFinal]) {
    assert.ok(st.durationRatio > 0, `${st.id} durationRatio 须为正`);
    assert.ok(st.opacity > 0 && st.opacity <= 1, `${st.id} opacity 须在 (0,1]`);
    assert.ok(typeof st.note === 'string' && st.note.length >= 4, `${st.id} 须有分镜说明`);
  }
});

// ---------- 2. manifest 与素材文件一一对应（尺寸/字节数/sha256） ----------
test('manifest assets 与目录文件一一对应，尺寸/字节/哈希一致', () => {
  const onDisk = readdirSync(HERE).filter(f => f.endsWith('.png') || f.endsWith('.svg'));
  assert.equal(onDisk.length, Object.keys(manifest.assets).length,
    '目录 .png/.svg 数量须与 manifest.assets 一致');
  for (const f of onDisk) assert.ok(manifest.assets[f], `目录文件 ${f} 未登记进 manifest`);
  for (const [f, a] of Object.entries(manifest.assets)) {
    const buf = readFileSync(join(HERE, f));
    assert.equal(buf.length, a.bytes, `${f} 字节数不符`);
    assert.equal(createHash('sha256').update(buf).digest('hex'), a.sha256, `${f} sha256 不符`);
  }
  // 序列引用与 assets 登记闭环
  for (const st of [...gazeStages, ...scanStages, scanFinal]) {
    assert.ok(manifest.assets[st.file], `${st.id} 的 png 未登记`);
    assert.ok(manifest.assets[st.svg], `${st.id} 的 svg 未登记`);
    assert.equal(manifest.assets[st.file].role, st.id.startsWith('leaf-gaze') ? 'leaf-gaze'
      : (st.id === 'leaf-print' ? 'leaf-scan-final' : 'leaf-scan'));
  }
});

// ---------- 3. PNG 结构与 manifest 尺寸一致 ----------
test('PNG 可解码且尺寸与 manifest 登记一致', () => {
  for (const [f, a] of Object.entries(manifest.assets)) {
    if (!f.endsWith('.png')) continue;
    const im = img(f);
    assert.equal(im.w, a.width, `${f} 宽度不符`);
    assert.equal(im.h, a.height, `${f} 高度不符`);
  }
});

// ---------- 4. 透明 PNG：背景透空、前景非空、绿意与多层色阶 ----------
test('PNG 为透明素材：背景透空、植物轮廓非空、绿色主导且多色阶', () => {
  for (const f of allStageFiles) {
    const s = stats(img(f));
    assert.ok(s.transparentRatio >= 0.5, `${f} 透明区占比 ${s.transparentRatio} 过低`);
    assert.ok(s.occupied >= 1200, `${f} 前景像素 ${s.occupied} 过少（空轮廓）`);
    assert.ok(s.opaque >= 500, `${f} 实心像素 ${s.opaque} 过少`);
    assert.ok(s.green / s.opaque >= 0.9, `${f} 不透明像素须以绿色为主导`);
    assert.ok(s.colorBuckets >= 4, `${f} 色阶仅 ${s.colorBuckets} 桶（须多层叶色）`);
  }
});

// ---------- 5. 阶段差异：生长递进且画面明显不同 ----------
test('同序列相邻阶段画面明显不同，且生长递进', () => {
  for (const stages of [gazeStages, scanStages]) {
    const st = stages.map(s => img(s.file));
    for (let i = 0; i + 1 < st.length; i++) {
      const d = diffRatio(st[i], st[i + 1]);
      assert.ok(d >= 0.05, `${stages[i].id} → ${stages[i + 1].id} 差异仅 ${(d * 100).toFixed(2)}%（须 ≥5%）`);
    }
    assert.ok(diffRatio(st[0], st[st.length - 1]) >= 0.10, '首末阶段差异须 ≥10%');
    for (let i = 0; i + 1 < st.length; i++) {
      const a = stats(st[i]).occupied, b = stats(st[i + 1]).occupied;
      assert.ok(b > a * 1.4, `${stages[i + 1].id} 覆盖未显著增长（${a} → ${b}）`);
    }
  }
});

// ---------- 6. 中心留空：宠物区透亮 / 卡心可读 ----------
test('宠物留空区与候选卡核心区保持透明（不遮本体/不遮卡）', () => {
  for (const st of gazeStages) {
    const t = circleTransparent(img(st.file), 128, 146, 55);
    assert.ok(t >= 0.95, `${st.id} 宠物中心透明度 ${(t * 100).toFixed(1)}%（须 ≥95%）`);
  }
  for (const st of [...scanStages, scanFinal]) {
    const t = regionTransparent(img(st.file), 56, 72, 136, 184);
    assert.ok(t >= 0.95, `${st.id} 卡心透明度 ${(t * 100).toFixed(1)}%（须 ≥95%）`);
  }
});

// ---------- 7. 退去留叶印：叶印比满缠更轻且呈半透明 ----------
test('leaf-print 为退去后的半透明叶印，轻于满缠阶段', () => {
  const print = stats(img(scanFinal.file));
  const full = stats(img(scanStages[2].file));
  assert.ok(print.coverage < 0.6 * full.coverage,
    `叶印覆盖率 ${(print.coverage * 100).toFixed(1)}% 须明显低于满缠 ${(full.coverage * 100).toFixed(1)}%`);
  let soft = 0;
  const im = img(scanFinal.file);
  for (let i = 0; i < im.w * im.h; i++) {
    const a = im.data[i * 4 + 3];
    if (a >= 40 && a <= 220) soft++;
  }
  assert.ok(soft >= 1200, `半透明叶印像素 ${soft} 过少（须 ≥1200）`);
});

// ---------- 8. 矢量源与 PNG 同几何（SVG 存在且为多边形矢量） ----------
test('每个 PNG 均有同名 SVG 矢量源且含真实多边形轮廓', () => {
  for (const f of allStageFiles) {
    const svgFile = f.replace('.png', '.svg');
    const svg = readFileSync(join(HERE, svgFile), 'utf8');
    assert.ok(svg.includes('<svg') && svg.includes('viewBox'), `${svgFile} 结构不符`);
    const paths = [...svg.matchAll(/<path d="([^"]+)"[^>]*fill="rgb\(/g)];
    assert.ok(paths.length >= 20, `${svgFile} 多边形数量 ${paths.length} 过少`);
    // 轮廓须有真实起伏：单条 path 至少 12 个顶点（非两条直线/圆环）
    let complex = 0;
    for (const m of paths) {
      const pts = m[1].match(/[ML]/g);
      if (pts && pts.length >= 12) complex++;
    }
    assert.ok(complex >= 5, `${svgFile} 复杂轮廓 ${complex} 条过少（须真实枝叶轮廓）`);
    // SVG 声明尺寸与 manifest 一致
    const vb = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
    assert.ok(vb, `${svgFile} 缺 viewBox`);
    assert.equal(Number(vb[1]), manifest.assets[svgFile].width);
    assert.equal(Number(vb[2]), manifest.assets[svgFile].height);
  }
});

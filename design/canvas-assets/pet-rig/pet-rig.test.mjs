import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { createRequire } from 'node:module';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../../..');
const require = createRequire(import.meta.url);
const motion = require('./motion.js');
const manifest = JSON.parse(readFileSync(join(HERE, 'manifest.json'), 'utf8'));
const PET_IDS = ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai'];
const GENERATED = ['manifest.json', 'proof.svg', 'preview-data.js',
  ...PET_IDS.flatMap((id) => [`${id}.parts.svg`, `${id}.atlas.png`])];
const sha = (buffer) => createHash('sha256').update(buffer).digest('hex');
const read = (file) => readFileSync(join(HERE, file));
const text = (file) => read(file).toString('utf8');
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();
function crc32(buffer, start, end) {
  let c = 0xffffffff;
  for (let i = start; i < end; i += 1) c = CRC_TABLE[(c ^ buffer[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
function decodePng(file) {
  const buffer = read(file);
  assert.deepEqual([...buffer.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${file}: signature`);
  let offset = 8, width = 0, height = 0, iend = false;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    assert.equal(buffer.readUInt32BE(offset + 8 + length), crc32(buffer, offset + 4, offset + 8 + length), `${file}: ${type} CRC`);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      assert.equal(data[8], 8, `${file}: 8-bit`);
      assert.equal(data[9], 6, `${file}: RGBA color type`);
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') iend = true;
    offset += length + 12;
  }
  assert.ok(iend && width > 0 && height > 0 && idat.length, `${file}: complete PNG`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  assert.equal(raw.length, (stride + 1) * height, `${file}: inflated size`);
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    assert.ok(filter >= 0 && filter <= 4, `${file}: valid row filter`);
    for (let x = 0; x < stride; x += 1) {
      const left = x >= 4 ? pixels[y * stride + x - 4] : 0;
      const up = y ? pixels[(y - 1) * stride + x] : 0;
      const upperLeft = y && x >= 4 ? pixels[(y - 1) * stride + x - 4] : 0;
      const predictor = filter === 1 ? left : filter === 2 ? up : filter === 3 ? Math.floor((left + up) / 2) : filter === 4 ? paeth(left, up, upperLeft) : 0;
      pixels[y * stride + x] = (raw[y * (stride + 1) + 1 + x] + predictor) & 255;
    }
  }
  return { width, height, pixels };
}
function alphaStats(image, rect) {
  let occupied = 0, minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
  for (let y = rect.y; y < rect.y + rect.height; y += 1) for (let x = rect.x; x < rect.x + rect.width; x += 1) {
    if (image.pixels[(y * image.width + x) * 4 + 3] > 8) {
      occupied += 1; minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
  }
  return { occupied, minX, minY, maxX, maxY };
}
test('三宠必备真实部件、统一源坐标、anchor/pivot/zIndex 与原始来源 SHA 完整', () => {
  assert.equal(manifest.schema, 'memory-match.pet-rig.v1');
  assert.equal(manifest.labOnly, true);
  assert.deepEqual(manifest.sourceFrame, { width: 512, height: 512, origin: 'top-left', units: 'source-pixel' });
  assert.deepEqual(Object.keys(manifest.pets), PET_IDS);
  const required = {
    'pu-tong': ['body', 'head', 'ear-left', 'ear-right', 'tail', 'foot-left', 'foot-right', 'expression-joy'],
    'dou-hao-wei': ['body', 'head', 'fin-left', 'fin-right', 'tail', 'foot-rear-left', 'foot-rear-right', 'foot-front-left', 'foot-front-right', 'expression-joy', 'pose-side-body', 'pose-side-head', 'pose-side-tail'],
    'tuan-yi-zai': ['body', 'head', 'wing-left', 'wing-right', 'foot-left', 'foot-right', 'expression-joy', 'pose-ring-wing-left', 'pose-ring-wing-right'],
  };
  let total = 0;
  for (const id of PET_IDS) {
    const pet = manifest.pets[id];
    const ids = pet.parts.map((part) => part.id);
    total += ids.length;
    assert.equal(new Set(ids).size, ids.length, `${id}: unique part ids`);
    for (const partId of required[id]) assert.ok(ids.includes(partId), `${id}: missing ${partId}`);
    for (const part of pet.parts) {
      assert.ok(Number.isFinite(part.pivot.x) && Number.isFinite(part.pivot.y), `${id}/${part.id}: finite pivot`);
      assert.deepEqual(part.anchor, part.pivot);
      assert.ok(Number.isFinite(part.zIndex), `${id}/${part.id}: zIndex`);
      for (const key of ['x', 'y', 'width', 'height']) assert.ok(Number.isFinite(part.bounds[key]), `${id}/${part.id}: bounds.${key}`);
      assert.ok(part.bounds.width > 4 && part.bounds.height > 4, `${id}/${part.id}: real geometry`);
      assert.equal(part.transparentPadding, 8);
      assert.equal(part.sourceRect.width, part.bounds.width + 16);
      assert.equal(part.sourceRect.height, part.bounds.height + 16);
      assert.equal(part.localOrigin.x, part.bounds.x - 8);
      assert.equal(part.localOrigin.y, part.bounds.y - 8);
      assert.equal(part.origin.kind, 'reused-source-geometry');
      assert.equal(part.origin.sha256, part.sourceSha256);
      assert.match(part.origin.reuse, /verbatim SVG path data/);
      assert.equal(sha(readFileSync(join(ROOT, part.source))), part.sourceSha256, `${id}/${part.id}: source SHA`);
      assert.ok(part.occupiedPixels > 20, `${id}/${part.id}: non-empty source unit`);
    }
  }
  assert.equal(total, 36);
  assert.equal(manifest.pets['pu-tong'].parts.filter((part) => part.keyPose).length, 0, '常规蒲瞳不得增加关键姿势序列');
  assert.equal(manifest.pets['dou-hao-wei'].parts.filter((part) => part.keyPose).length, 6);
  assert.equal(manifest.pets['tuan-yi-zai'].parts.filter((part) => part.keyPose).length, 2);
});

test('parts.svg 每单元保留母版曲线路径与独立 symbol，零外部资源', () => {
  for (const id of PET_IDS) {
    const pet = manifest.pets[id];
    const svg = text(pet.partsSvg);
    assert.ok(!/https?:\/\//.test(svg.replace('http://www.w3.org/2000/svg', '')), `${id}: no network SVG`);
    assert.ok(!/<image\b/.test(svg), `${id}: vector paths, not raster rectangles`);
    for (const part of pet.parts) assert.ok(svg.includes(`<symbol id="${part.symbol}" viewBox="0 0 512 512">`), `${id}/${part.id}: symbol`);
    const front = readFileSync(join(ROOT, `design/runtime-assets/pets/${id}.svg`), 'utf8');
    const bodyPath = new RegExp('<path data-part="body-shell" d="([^"]+)"').exec(front);
    assert.ok(bodyPath && svg.includes(`d="${bodyPath[1]}"`), `${id}: exact body path from runtime SVG`);
    assert.ok((svg.match(/<path\b/g) || []).length >= 25, `${id}: substantial original path geometry`);
    const joySymbol = new RegExp('<symbol id="part-expression-joy"[\\s\\S]*?</symbol>').exec(svg);
    assert.ok(joySymbol, `${id}: independent joy expression symbol`);
    if (id === 'pu-tong') assert.ok(joySymbol[0].includes('href="#pu-tong-twin-sprout"'), '蒲瞳 resolve 开心头组必须保留双芽');
  }
  const dou = text('dou-hao-wei.parts.svg');
  assert.ok(dou.includes('M92 246C54 250 26 228 18 195'), '逗号尾侧身真实曲线路径');
  const tuan = text('tuan-yi-zai.parts.svg');
  assert.ok(tuan.includes('M150 40C73 40 10 116 10 210'), '团翼仔合环真实曲线路径');
});
test('motion.js 四相位逐部件 tracks、时长、easing 与 Canvas 插值纯函数', () => {
  assert.deepEqual(Object.keys(motion.PHASES), ['idle', 'casting', 'active', 'resolve']);
  const durations = { idle: 2400, casting: 900, active: 1200, resolve: 900 };
  const before = JSON.stringify(manifest);
  for (const id of PET_IDS) for (const phase of Object.keys(durations)) {
    const timeline = motion.buildTimeline(manifest, id, phase);
    assert.equal(timeline.durationMs, durations[phase]);
    assert.equal(timeline.loop, phase === 'idle');
    assert.ok(motion.EASINGS[timeline.easing], `${id}/${phase}: easing exists`);
    assert.deepEqual(Object.keys(timeline.tracks).sort(), manifest.pets[id].parts.map((part) => part.id).sort());
    for (const [partId, track] of Object.entries(timeline.tracks)) {
      assert.equal(track.durationMs, durations[phase]);
      assert.ok(track.keyframes.length >= 2, `${id}/${phase}/${partId}: keyframes`);
      for (const frame of track.keyframes) {
        for (const channel of ['translate', 'rotate', 'scale', 'opacity']) assert.ok(frame.state[channel] !== undefined, `${partId}: ${channel}`);
        assert.ok(frame.state.opacity >= 0 && frame.state.opacity <= 1);
      }
    }
    const a = motion.sampleMotion(manifest, id, phase, 123);
    const b = motion.sampleMotion(manifest, id, phase, 123);
    assert.deepEqual(a, b, `${id}/${phase}: deterministic pure sample`);
  }
  assert.equal(JSON.stringify(manifest), before, 'motion must not mutate manifest');
  assert.equal(motion.sampleMotion(manifest, 'pu-tong', 'idle', 0).parts.body.translate.y, 0);
  assert.equal(motion.sampleMotion(manifest, 'pu-tong', 'idle', 600).parts.body.translate.y, -6);
  assert.notDeepEqual(motion.sampleMotion(manifest, 'pu-tong', 'idle', 0).parts['ear-left'], motion.sampleMotion(manifest, 'pu-tong', 'idle', 600).parts['ear-left']);
});

test('reducedMotion 永远是当前相位静态终态，关键姿势只在必要宠物 active 出现', () => {
  for (const id of PET_IDS) for (const phase of Object.keys(motion.PHASES)) {
    const zero = motion.sampleMotion(manifest, id, phase, 0, { reducedMotion: true });
    const arbitrary = motion.sampleMotion(manifest, id, phase, 456, { reducedMotion: true });
    const terminal = motion.sampleMotion(manifest, id, phase, motion.PHASES[phase].durationMs);
    assert.equal(zero.progress, 1);
    assert.equal(zero.reducedMotion, true);
    assert.deepEqual(zero.parts, arbitrary.parts);
    assert.deepEqual(zero.parts, terminal.parts, `${id}/${phase}: reduced = terminal`);
  }
  const dou = motion.sampleMotion(manifest, 'dou-hao-wei', 'active', 0, { reducedMotion: true }).parts;
  assert.equal(dou.body.opacity, 0);
  assert.equal(dou['pose-side-body'].opacity, 1);
  assert.equal(dou['pose-side-head'].opacity, 1);
  const tuan = motion.sampleMotion(manifest, 'tuan-yi-zai', 'active', 0, { reducedMotion: true }).parts;
  assert.equal(tuan['wing-left'].opacity, 0);
  assert.equal(tuan['pose-ring-wing-left'].opacity, 1);
  assert.equal(tuan['pose-ring-wing-right'].opacity, 1);
  assert.ok(tuan.body.scale.x < 0.5 && tuan.body.translate.y > 70, '环心身体使用统一 pivot 缩小归位');
  for (const id of PET_IDS) {
    const resolved = motion.sampleMotion(manifest, id, 'resolve', 0, { reducedMotion: true }).parts;
    assert.equal(resolved['expression-joy'].opacity, 1);
    assert.equal(resolved.head.opacity, 0);
    for (const part of manifest.pets[id].parts.filter((item) => item.keyPose)) assert.equal(resolved[part.id].opacity, 0);
  }
});
test('atlas.png 真实 RGBA 解码：每单元非空、四边透明、sourceRect 不越界', () => {
  for (const id of PET_IDS) {
    const pet = manifest.pets[id];
    const image = decodePng(pet.atlas.file);
    assert.equal(image.width, pet.atlas.width);
    assert.equal(image.height, pet.atlas.height);
    const whole = alphaStats(image, { x: 0, y: 0, width: image.width, height: image.height });
    assert.ok(whole.occupied > 5000, `${id}: atlas non-empty`);
    assert.ok(whole.occupied / (image.width * image.height) < 0.85, `${id}: transparent atlas, not a flattened opaque frame`);
    for (const part of pet.parts) {
      const r = part.sourceRect;
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= image.width && r.y + r.height <= image.height, `${id}/${part.id}: sourceRect in atlas`);
      const stats = alphaStats(image, r);
      assert.ok(stats.occupied > 20, `${id}/${part.id}: non-empty pixels`);
      assert.ok(stats.minX > r.x && stats.minY > r.y && stats.maxX < r.x + r.width - 1 && stats.maxY < r.y + r.height - 1, `${id}/${part.id}: alpha never touches cell edge`);
      assert.ok(stats.minX - r.x >= 7 && stats.minY - r.y >= 7, `${id}/${part.id}: left/top transparent padding`);
      assert.ok(r.x + r.width - 1 - stats.maxX >= 7 && r.y + r.height - 1 - stats.maxY >= 7, `${id}/${part.id}: right/bottom transparent padding`);
    }
  }
});

test('manifest/生成器/产物 SHA 闭环，离线重跑逐字节复现', () => {
  assert.equal(manifest.generator.sha256, sha(text('generate.mjs')));
  for (const [file, asset] of Object.entries(manifest.assets)) {
    assert.equal(asset.bytes, read(file).length, `${file}: bytes`);
    assert.equal(asset.sha256, sha(read(file)), `${file}: sha256`);
  }
  for (const id of PET_IDS) {
    assert.equal(manifest.pets[id].atlas.sha256, sha(read(`${id}.atlas.png`)));
    assert.equal(manifest.pets[id].atlas.bytes, read(`${id}.atlas.png`).length);
  }
  const before = Object.fromEntries(GENERATED.map((file) => [file, sha(read(file))]));
  const run = spawnSync(process.execPath, ['generate.mjs'], { cwd: HERE, encoding: 'utf8', timeout: 120000 });
  assert.equal(run.status, 0, `generator stdout:\n${run.stdout}\nstderr:\n${run.stderr}`);
  for (const file of GENERATED) assert.equal(sha(read(file)), before[file], `${file}: deterministic regeneration`);
  assert.match(run.stdout, /PetRig generated: 3 pets, 36 independently addressable units/);
});
test('preview 完全离线：本地 classic scripts、data URI atlas、四相位/选宠/播放/拖动/锚点/layers/reducedMotion 控件', () => {
  const html = text('preview.html');
  const js = text('preview.js');
  assert.ok(!/https?:\/\//.test(html), 'preview HTML zero network URLs');
  assert.ok(!/\bfetch\s*\(|XMLHttpRequest|type=["']module|\.gif\b/i.test(html + js), 'no fetch/module/GIF');
  for (const file of ['preview-data.js', 'motion.js', 'preview.js']) {
    assert.ok(existsSync(join(HERE, file)), `${file}: exists`);
    assert.ok(html.includes(`<script src="${file}"></script>`), `${file}: classic local script`);
  }
  for (const id of ['pet-select', 'play', 'time', 'anchors', 'layers', 'reduced', 'terminal']) assert.ok(html.includes(`id="${id}"`), `control #${id}`);
  for (const phase of Object.keys(motion.PHASES)) assert.ok(html.includes(`data-phase="${phase}"`), `phase button ${phase}`);
  const data = text('preview-data.js');
  assert.ok(data.startsWith('/* Generated by generate.mjs'));
  assert.ok(!/\bfetch\s*\(|https?:\/\//.test(data), 'embedded preview data has no network');
  for (const id of PET_IDS) {
    assert.ok(data.includes(`data:image/png;base64,${read(`${id}.atlas.png`).toString('base64')}`), `${id}: exact atlas data URI`);
  }
  assert.ok(js.includes('motion.sampleMotion(manifest, petId, phase, timeMs'), 'Canvas consumes pure motion sampler');
  assert.ok(js.includes('ctx.drawImage(image, r.x, r.y, r.width, r.height'), 'Canvas crops individual atlas units');
  assert.ok(js.includes('requestAnimationFrame(tick)'), 'normal motion interpolated by Canvas');
});

test('proof.svg 三宠爆炸图、8 个关键姿势单元和四相位证据均为内嵌离线资源', () => {
  const proof = text('proof.svg');
  assert.ok(!/https?:\/\//.test(proof.replace('http://www.w3.org/2000/svg', '')), 'proof zero external links');
  assert.equal((proof.match(/class="part-name"/g) || []).length, 36);
  assert.equal((proof.match(/ · KEY POSE/g) || []).length, 8);
  for (const id of PET_IDS) {
    assert.ok(proof.includes(`id="proof-atlas-${id}"`), `${id}: atlas evidence`);
    assert.ok(proof.includes(`id="proof-front-${id}"`), `${id}: assembled reference`);
    assert.ok(proof.includes(`data:image/png;base64,${read(`${id}.atlas.png`).toString('base64')}`), `${id}: exact embedded atlas`);
  }
  for (const phase of Object.keys(motion.PHASES)) assert.ok(proof.includes(phase), `proof timeline ${phase}`);
  assert.ok(proof.includes('reducedMotion = 当前相位静态终态'));
});

test('生成器只写 pet-rig 目录，运动契约禁止整套序列帧/GIF', () => {
  const generator = text('generate.mjs');
  assert.ok(!/miniprogram/.test(generator), 'generator never targets production miniprogram');
  assert.ok(!/writeFileSync\((?!join\(HERE|html,)/.test(generator), 'writes are confined to HERE except temporary render.html');
  assert.equal(manifest.motion.sequenceFrames, false);
  assert.equal(manifest.motion.gif, false);
  assert.equal(manifest.motion.reducedMotion, 'phase-terminal-static-frame');
  const readme = text('README.md');
  assert.ok(readme.includes('node design/canvas-assets/pet-rig/generate.mjs'));
  assert.ok(readme.includes('不得复制到 miniprogram'));
});

const MOTION_PETS = ['dou-hao-wei', 'tuan-yi-zai'];
const PROOF_MOMENTS = [0, 0.2, 0.4, 0.6, 0.8, 1];
const ACTIVE_WATCH = {
  'dou-hao-wei': ['pose-side-body', 'pose-side-tail', 'pose-side-head', 'pose-side-fins', 'pose-side-feet', 'pose-side-shadow'],
  'tuan-yi-zai': ['pose-ring-wing-left', 'pose-ring-wing-right', 'body', 'head', 'foot-left', 'shadow'],
};
const momentTime = (phase, progress) => Math.round(progress * motion.PHASES[phase].durationMs);
function partDelta(a, b) {
  return {
    translate: Math.abs(a.translate.x - b.translate.x) + Math.abs(a.translate.y - b.translate.y),
    rotate: Math.abs(a.rotate - b.rotate),
    scale: Math.abs(a.scale.x - b.scale.x) + Math.abs(a.scale.y - b.scale.y),
    opacity: Math.abs(a.opacity - b.opacity),
  };
}
const significantMove = (delta) => delta.translate >= 1.5 || delta.rotate >= 3 || delta.scale >= 0.02 || delta.opacity >= 0.12;

test('两宠 active 六时刻 0/20/40/60/80/100% 部件显著不同（连续节拍，非单点换姿势）', () => {
  for (const petId of MOTION_PETS) {
    const watched = ACTIVE_WATCH[petId];
    const snapshots = PROOF_MOMENTS.map((p) => motion.sampleMotion(manifest, petId, 'active', momentTime('active', p)).parts);
    for (let i = 0; i < snapshots.length; i += 1) {
      for (let j = i + 1; j < snapshots.length; j += 1) {
        assert.notDeepEqual(snapshots[i], snapshots[j], `${petId}: active ${PROOF_MOMENTS[i]}/${PROOF_MOMENTS[j]} 整体姿态必须不同`);
      }
    }
    for (let i = 0; i + 1 < snapshots.length; i += 1) {
      for (const partId of watched) {
        const delta = partDelta(snapshots[i][partId], snapshots[i + 1][partId]);
        assert.ok(significantMove(delta),
          `${petId} active ${PROOF_MOMENTS[i]}→${PROOF_MOMENTS[i + 1]}: ${partId} 未显著变化 ${JSON.stringify(delta)}`);
      }
    }
  }
});

test('逗号尾 active ≥6 显著节拍：连续侧身踏步、左右摆尾与头/脚/鳍/阴影落地联动', () => {
  const timeline = motion.buildTimeline(manifest, 'dou-hao-wei', 'active');
  const beatCount = (partId, metric, min) => {
    const frames = timeline.tracks[partId].keyframes.filter((frame) => frame.timeMs >= 264);
    let count = 0;
    for (let i = 1; i < frames.length; i += 1) {
      const a = frames[i - 1].state;
      const b = frames[i].state;
      const delta = metric === 'translate'
        ? Math.abs(a.translate.y - b.translate.y) + Math.abs(a.translate.x - b.translate.x)
        : metric === 'rotate'
          ? Math.abs(a.rotate - b.rotate)
          : Math.abs(a.scale.x - b.scale.x) + Math.abs(a.scale.y - b.scale.y);
      if (delta >= min) count += 1;
    }
    return count;
  };
  assert.ok(beatCount('pose-side-body', 'translate', 5) >= 6, '身体腾身/踏步节拍 ≥6');
  assert.ok(beatCount('pose-side-tail', 'rotate', 5) >= 6, '左右摆尾节拍 ≥6');
  assert.ok(beatCount('pose-side-fins', 'rotate', 4) >= 6, '鳍片扇动节拍 ≥6');
  assert.ok(beatCount('pose-side-head', 'translate', 3) >= 5, '头部联动节拍 ≥5');
  assert.ok(beatCount('pose-side-feet', 'translate', 4) >= 6, '侧身连续踏步节拍 ≥6');
  assert.ok(beatCount('pose-side-shadow', 'scale', 0.03) >= 5, '阴影随腾身/落地联动 ≥5');
  const tailRotates = [0.5, 0.6, 0.7, 0.8, 0.9].map((p) => motion.sampleMotion(manifest, 'dou-hao-wei', 'active', momentTime('active', p)).parts['pose-side-tail'].rotate);
  let swings = 0;
  for (let i = 1; i + 1 < tailRotates.length; i += 1) {
    if ((tailRotates[i] - tailRotates[i - 1]) * (tailRotates[i + 1] - tailRotates[i]) < 0) swings += 1;
  }
  assert.ok(swings >= 2, '摆尾方向持续左右交替');
  const terminal = motion.sampleMotion(manifest, 'dou-hao-wei', 'active', 1200).parts['pose-side-body'];
  assert.equal(terminal.opacity, 1, 'active 终态侧身可见');
  assert.ok(terminal.translate.y <= 3, 'active 终态落地贴近地面');
});

test('团翼仔 active 合环后：左右翼交替节拍、环姿脉动、本体浮动与末段展开', () => {
  const timeline = motion.buildTimeline(manifest, 'tuan-yi-zai', 'active');
  for (const partId of ['pose-ring-wing-left', 'pose-ring-wing-right']) {
    const frames = timeline.tracks[partId].keyframes.filter((frame) => frame.timeMs >= 384);
    assert.ok(frames.length >= 7, `${partId}: 合环后仍有节拍关键帧`);
  }
  const at = (p) => motion.sampleMotion(manifest, 'tuan-yi-zai', 'active', momentTime('active', p)).parts;
  // 左右交替：0.42 左翼外张更强，0.52 右翼外张更强
  assert.ok(Math.abs(at(0.42)['pose-ring-wing-left'].translate.x) > Math.abs(at(0.42)['pose-ring-wing-right'].translate.x) + 1, '0.42 左翼节拍');
  assert.ok(Math.abs(at(0.52)['pose-ring-wing-right'].translate.x) > Math.abs(at(0.52)['pose-ring-wing-left'].translate.x) + 1, '0.52 右翼节拍');
  // 环姿脉动：翼展缩放非单调
  const leftScale = [0.4, 0.5, 0.6].map((p) => at(p)['pose-ring-wing-left'].scale.x);
  assert.ok(Math.max(...leftScale) - Math.min(...leftScale) >= 0.04, '环翼缩放脉动');
  // 本体浮动：y 在合环后持续上下浮动，非恒定
  const bodyY = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map((p) => at(p).body.translate.y);
  assert.ok(Math.max(...bodyY) - Math.min(...bodyY) >= 3, '本体持续浮动');
  assert.notEqual(at(1).body.translate.y, 79.5, '不再恒定保持旧 ringBody 到结束');
  // 末段展开：环翼外扩放大
  const terminalLeft = at(1)['pose-ring-wing-left'];
  assert.ok(terminalLeft.scale.x >= 1.1 && terminalLeft.translate.x <= -8, '末段环体整体展开');
  assert.ok(at(1).body.translate.y < 75 && at(1).body.translate.y > 70, '本体末段上抬仍在环心语义内');
});

test('casting 预备：逗号尾蓄力压低+尾/鳍卷起，团翼仔左右对称展翼', () => {
  const dou = (p) => motion.sampleMotion(manifest, 'dou-hao-wei', 'casting', momentTime('casting', p)).parts;
  const charge = dou(0.55);
  assert.ok(charge.body.translate.y >= 9, 'casting 中段蓄力压低（y≥9）');
  assert.ok(charge.body.scale.y <= 0.93, '蓄力纵向压缩');
  assert.ok(charge.tail.rotate <= -20, '尾巴卷起预备');
  assert.ok(charge['fin-left'].rotate <= -18 && charge['fin-right'].rotate >= 18, '双鳍抬起预备');
  assert.ok(dou(0.8).body.translate.y < charge.body.translate.y, '0.8 处微回收（蓄力非单调）');
  const douEnd = dou(1);
  assert.ok(douEnd.body.translate.y >= 7 && douEnd.tail.rotate <= -15, 'casting 终态保持蓄力预备');
  const tuan = (p) => motion.sampleMotion(manifest, 'tuan-yi-zai', 'casting', momentTime('casting', p)).parts;
  const wide = tuan(0.78);
  assert.ok(wide['wing-left'].rotate <= -24 && wide['wing-right'].rotate >= 24, 'casting 左右对称展翼');
  assert.ok(tuan(0.55)['wing-left'].rotate > tuan(0.28)['wing-left'].rotate, '展翼节拍非单调（外展-回收-再外展）');
  const tuanEnd = tuan(1);
  assert.ok(tuanEnd['wing-left'].rotate <= -16 && tuanEnd['wing-right'].rotate >= 16, 'casting 终态保持展开预备');
});

test('resolve 收势：逗号尾开心回落弹跳，团翼仔双翼展开开心终态', () => {
  const dou = (p) => motion.sampleMotion(manifest, 'dou-hao-wei', 'resolve', momentTime('resolve', p)).parts;
  const douBody = [dou(0.3).body, dou(0.45).body, dou(0.62).body, dou(1).body];
  assert.ok(douBody[1].translate.y < douBody[0].translate.y - 10, '回落先压低再弹起');
  assert.ok(douBody[2].translate.y > douBody[1].translate.y, '弹起后回落（开心弹跳）');
  assert.equal(douBody[3].translate.y, 0, '终态回位');
  assert.equal(douBody[3].scale.x, 1, '终态恢复原比例');
  assert.equal(dou(1)['expression-joy'].opacity, 1, '终态开心表情');
  const tailRotates = [dou(0.45).tail.rotate, dou(0.6).tail.rotate, dou(0.75).tail.rotate];
  assert.ok(Math.max(...tailRotates) - Math.min(...tailRotates) >= 15, '开心摆尾幅度');
  const tuan = (p) => motion.sampleMotion(manifest, 'tuan-yi-zai', 'resolve', momentTime('resolve', p)).parts;
  const burst = tuan(0.3);
  assert.ok(burst['wing-left'].rotate <= -18 && burst['wing-right'].rotate >= 18, 'resolve 双翼重新展开');
  const tuanEnd = tuan(1);
  assert.ok(tuanEnd['wing-left'].rotate <= -10 && tuanEnd['wing-right'].rotate >= 10, '终态保持展翼');
  assert.equal(tuanEnd['expression-joy'].opacity, 1, '团翼仔开心终态');
  assert.equal(tuanEnd.head.opacity, 0, '开心表情接管面部');
  assert.equal(tuanEnd['pose-ring-wing-left'].opacity, 0, '合环姿势完全退场');
});

test('运动契约：输出通道白名单、枢轴语义不变、opacity 合法、reduced=终态', () => {
  assert.ok(!/pivot/i.test(text('motion.js')), 'motion.js 不读取/改写 pivot：枢轴语义完全由 manifest 契约承载');
  const before = JSON.stringify(manifest);
  for (const petId of PET_IDS) {
    for (const phase of Object.keys(motion.PHASES)) {
      const duration = motion.PHASES[phase].durationMs;
      for (let t = 0; t <= duration; t += 25) {
        const parts = motion.sampleMotion(manifest, petId, phase, t).parts;
        for (const [partId, state] of Object.entries(parts)) {
          assert.deepEqual(Object.keys(state).sort(), ['opacity', 'rotate', 'scale', 'translate'], `${petId}/${phase}/${partId}: 只输出四个变换通道`);
          assert.ok(Number.isFinite(state.translate.x) && Number.isFinite(state.translate.y) && Number.isFinite(state.rotate)
            && Number.isFinite(state.scale.x) && Number.isFinite(state.scale.y), `${petId}/${phase}/${partId}: 数值有限`);
          assert.ok(state.opacity >= 0 && state.opacity <= 1, `${petId}/${phase}/${partId}: opacity 合法`);
        }
      }
      const reduced = motion.sampleMotion(manifest, petId, phase, 321, { reducedMotion: true }).parts;
      const terminal = motion.sampleMotion(manifest, petId, phase, duration).parts;
      assert.deepEqual(reduced, terminal, `${petId}/${phase}: reducedMotion = 静态终态`);
    }
  }
  assert.equal(JSON.stringify(manifest), before, '采样不得改动 manifest（含 anchor/pivot 契约）');
});

test('preview 多时刻 proof：两宠三相位六时刻直接纯函数采样渲染', () => {
  const html = text('preview.html');
  assert.ok(html.includes('id="proof-strip"'), '多时刻 proof 容器');
  assert.ok(html.includes('[0, 0.2, 0.4, 0.6, 0.8, 1]'), '六时刻 0/20/40/60/80/100%');
  assert.ok(html.includes("petId: 'dou-hao-wei'") && html.includes("petId: 'tuan-yi-zai'"), '逗号尾与团翼仔均为 proof 主体');
  assert.ok(html.includes("var PHASES = ['casting', 'active', 'resolve']"), '三相位覆盖');
  assert.ok(html.includes('motion.sampleMotion(manifest,'), 'proof 直接消费纯函数采样');
  assert.ok(html.includes('ctx.drawImage(image, r.x, r.y, r.width, r.height'), 'Canvas 逐部件裁剪绘制');
  assert.ok(!/https?:\/\//.test(html), 'proof 内联脚本零网络');
});


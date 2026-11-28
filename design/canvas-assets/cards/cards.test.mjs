// B · 卡片翻面程序时间轴与状态视觉规范 —— 设计侧资产测试（node --test）。
// 硬性验收：node apps/memory-match/design/canvas-assets/cards/generate.mjs &&
//           node --test apps/memory-match/design/canvas-assets/cards/cards.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const require_ = createRequire(import.meta.url);
const motion = require_('./motion.js'); // UMD：与生产/预览同一实现
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const read = (name) => fs.readFileSync(path.join(here, name));
const readText = (name) => read(name).toString('utf8');
const manifest = JSON.parse(readText('manifest.json'));
const tokens = JSON.parse(
  fs.readFileSync(path.join(here, '../../ui-prototype/design-tokens.json'), 'utf8'),
);
const FRUIT_DIR = path.join(here, '../../runtime-assets/fruits');
const FRUIT_FILE_NAMES = [
  'apple', 'pear', 'orange', 'lemon', 'banana', 'watermelon', 'grapes',
  'strawberry', 'pineapple', 'kiwi', 'cherries', 'mango', 'peach', 'coconut', 'blueberry',
];

// ---------- 1. 水果复用：15 个无增删 ----------
test('fruits：15 个水果无增删（目录 / manifest / preview-data 三方一致）', () => {
  const dirFiles = fs.readdirSync(FRUIT_DIR)
    .filter((n) => n.endsWith('.svg'))
    .map((n) => n.replace(/\.svg$/, ''))
    .sort();
  assert.equal(dirFiles.length, 15, 'fruits 目录必须恰好 15 个 SVG');
  assert.deepEqual(dirFiles, [...FRUIT_FILE_NAMES].sort(), '水果文件名集合与固定清单一致（无增删）');

  assert.equal(manifest.cardFront.fruits.count, 15);
  assert.deepEqual([...manifest.cardFront.fruits.files].sort(), [...FRUIT_FILE_NAMES].sort());
  for (const id of FRUIT_FILE_NAMES) {
    const sha = sha256(fs.readFileSync(path.join(FRUIT_DIR, `${id}.svg`)));
    assert.equal(manifest.cardFront.fruits.sha256[id], sha, `${id}.svg SHA-256 与 manifest 登记一致（原图未改）`);
  }

  const sandbox = {};
  const data = new Function('window', `${readText('preview-data.js')}\nreturn window.__CARDS_PREVIEW_DATA__;`)(sandbox);
  assert.equal(data.fruits.length, 15, 'preview-data 嵌入 15 个水果');
  assert.deepEqual(data.fruits.map((f) => f.id), FRUIT_FILE_NAMES, 'preview-data 水果清单与固定顺序一致');
  for (const f of data.fruits) {
    assert.equal(f.sha256, manifest.cardFront.fruits.sha256[f.id], `preview-data ${f.id} SHA 与 manifest 一致`);
    assert.ok(f.svgDataUri.startsWith('data:image/svg+xml;base64,'), `${f.id} 内嵌 data URI`);
  }
});

// ---------- 2. 翻面：恰好中点换面且只换一次 ----------
test('flipPose：恰好中点精确换面且只换一次（双向、多时长）', () => {
  for (const duration of [520, 300, 1000]) {
    for (const startFace of ['back', 'front']) {
      const target = startFace === 'back' ? 'front' : 'back';
      let swaps = 0;
      let prev = null;
      for (let t = 0; t <= duration; t += 1) {
        const face = motion.flipPose({ elapsedMs: t, durationMs: duration, startFace }).face;
        if (prev !== null && face !== prev) swaps += 1;
        prev = face;
      }
      assert.equal(swaps, 1, `duration=${duration} start=${startFace} 全程恰好换面一次`);
      const half = duration / 2;
      assert.equal(motion.flipPose({ elapsedMs: half - 0.001, durationMs: duration, startFace }).face, startFace, '中点前 0.001ms 仍是起始面');
      assert.equal(motion.flipPose({ elapsedMs: half, durationMs: duration, startFace }).face, target, '中点时刻精确换到目标面');
      assert.equal(motion.flipPose({ elapsedMs: half + 0.001, durationMs: duration, startFace }).face, target, '中点后是目标面');
      assert.equal(motion.flipPose({ elapsedMs: 0, durationMs: duration, startFace }).faceSwapCount, 0, '起点 faceSwapCount=0');
      assert.equal(motion.flipPose({ elapsedMs: duration, durationMs: duration, startFace }).faceSwapCount, 1, '终点 faceSwapCount=1');
      assert.equal(motion.FLIP.midpointSwapFraction, 0.5, '中点分数登记为 0.5');
    }
  }
});

test('flipPose：中点宽度为 0（|cos| 过零），换面瞬间边缘正对', () => {
  const pose = motion.flipPose({ elapsedMs: 260 });
  assert.ok(pose.scaleX < 0.001, `中点 scaleX≈0，实际 ${pose.scaleX}`);
});

// ---------- 3. 缩放不出现负宽度 / 明暗区间 ----------
test('flipPose：缩放永不为负、明暗有限且在区间内', () => {
  for (let t = 0; t <= 520; t += 1) {
    const p = motion.flipPose({ elapsedMs: t });
    assert.ok(Number.isFinite(p.scaleX) && p.scaleX >= 0, `t=${t} scaleX=${p.scaleX} 不得为负`);
    assert.ok(p.scaleX <= 1 + 1e-9, `t=${t} scaleX<=1`);
    assert.ok(p.scaleY > 0 && p.scaleY <= 1, `t=${t} scaleY=${p.scaleY} 在 (0,1]`);
    assert.ok(p.brightness >= 0.6 && p.brightness <= 1.0001, `t=${t} brightness=${p.brightness} 在 [0.6,1]`);
  }
});

// ---------- 4. reducedMotion ----------
test('flipPose：reducedMotion 立即换面、无缩放/明暗动画', () => {
  for (const t of [0, 1, 100, 260, 520]) {
    const p = motion.flipPose({ elapsedMs: t, reducedMotion: true });
    assert.equal(p.face, 'front', `t=${t} 减少动态立即换到卡面`);
    assert.equal(p.scaleX, 1);
    assert.equal(p.scaleY, 1);
    assert.equal(p.brightness, 1);
    assert.equal(p.reducedMotion, true);
  }
});

// ---------- 5. 状态覆盖层：视觉参数完整且不只靠颜色 ----------
test('statePose：四状态视觉参数完整（颜色 + 图形 + 文字 + ring 形状 + 动画）', () => {
  const expectedColor = {
    candidate: tokens.color.cardFront,
    precise: tokens.color.selected,
    matched: tokens.color.matched,
    mismatch: tokens.color.mismatch,
  };
  const expectedToken = {
    candidate: 'cardFront',
    precise: 'selected',
    matched: 'matched',
    mismatch: 'mismatch',
  };
  assert.deepEqual(motion.STATE_KEYS, ['candidate', 'precise', 'matched', 'mismatch']);
  const glyphs = new Set();
  const labels = new Set();
  const styles = new Set();
  for (const key of motion.STATE_KEYS) {
    const cfg = motion.STATE_CONFIG[key];
    assert.equal(cfg.ringColor, expectedColor[key], `${key} ringColor 复用 design-tokens 色值`);
    assert.ok(cfg.glyph && cfg.glyph.length > 0, `${key} 有图形符号`);
    assert.ok(cfg.label && cfg.label.length > 0, `${key} 有文字标签`);
    assert.ok(cfg.ringStyle && cfg.ringStyle.length > 0, `${key} 有 ring 形状`);
    assert.ok(cfg.ringWidth > 0, `${key} ringWidth>0`);
    assert.ok(cfg.animation.kind && (cfg.animation.periodMs > 0 || cfg.animation.durationMs > 0), `${key} 有时间驱动动画`);
    assert.ok(['back', 'front'].includes(cfg.facePolicy), `${key} facePolicy 合法`);
    glyphs.add(cfg.glyph);
    labels.add(cfg.label);
    styles.add(cfg.ringStyle);
    // statePose 数值健全。
    for (const t of [0, 120, 260, 600, 2400]) {
      const p = motion.statePose(key, { elapsedMs: t });
      assert.ok(p !== null && Number.isFinite(p.glowAlpha) && Number.isFinite(p.offsetX), `${key} t=${t} pose 有限`);
      assert.ok(Number.isFinite(p.scale) && p.scale > 0, `${key} t=${t} scale 为正`);
      assert.ok(Number.isFinite(p.brightness), `${key} t=${t} brightness 有限`);
    }
    // manifest 登记与实现一致。
    assert.equal(manifest.states[key].ringColor, cfg.ringColor);
    assert.equal(manifest.states[key].glyph, cfg.glyph);
    assert.equal(manifest.states[key].label, cfg.label);
    assert.equal(manifest.states[key].ringStyle, cfg.ringStyle);
    assert.equal(manifest.states[key].colorToken, expectedToken[key], `${key} colorToken 登记`);
  }
  // 非颜色维度去重：四态的图形/标签/ring 形状互不相同 → 无障碍可辨。
  assert.equal(glyphs.size, 4, '四状态图形符号互不相同');
  assert.equal(labels.size, 4, '四状态文字标签互不相同');
  assert.equal(styles.size, 4, '四状态 ring 形状互不相同');
});

test('statePose：reducedMotion 为静态终值（无抖动/脉冲）', () => {
  for (const key of motion.STATE_KEYS) {
    for (const t of [0, 200, 1000]) {
      const p = motion.statePose(key, { elapsedMs: t, reducedMotion: true });
      assert.equal(p.offsetX, 0, `${key} 无抖动位移`);
      assert.equal(p.scale, 1, `${key} 无缩放动画`);
      assert.equal(p.brightness, 1, `${key} 亮度恒 1`);
      assert.equal(p.reducedMotion, true);
    }
  }
  assert.equal(typeof manifest.reducedMotion.flip, 'string');
  assert.equal(typeof manifest.reducedMotion.states, 'string');
});

// ---------- 6. SceneFrame 字段命名对应 ----------
test('sceneFrameMapping：状态键与生产 SceneFrame/CardViewModel 字段对应', () => {
  assert.deepEqual(motion.SCENE_FRAME_FIELDS, manifest.sceneFrameMapping);
  for (const key of ['faceUp', 'candidate', 'precise', 'matched', 'mismatch']) {
    assert.ok(motion.SCENE_FRAME_FIELDS[key].startsWith('CardViewModel.'), `${key} 映射到 CardViewModel 字段`);
  }
});

// ---------- 7. manifest 关键登记 ----------
test('manifest：关键登记完整（尺寸/边界/时长/复用/回写关闭）', () => {
  assert.equal(manifest.meta.productionWriteback, false, 'productionWriteback 必须为 false');
  assert.equal(manifest.meta.sequenceFrames, false, '禁止序列帧');
  assert.equal(manifest.geometry.cardWidth, 264);
  assert.equal(manifest.geometry.cardHeight, 312);
  assert.equal(manifest.geometry.radius, 24);
  assert.equal(manifest.geometry.transparentMargin, 2, '登记卡背透明外缘');
  assert.equal(manifest.geometry.pngWidth, 268);
  assert.equal(manifest.geometry.pngHeight, 316);
  assert.equal(manifest.geometry.fruitContentBox, 0.72);
  assert.equal(manifest.cardBack.png.width, 268);
  assert.equal(manifest.cardBack.png.height, 316);
  assert.equal(manifest.cardBack.png.colorType, 6, 'PNG 为 RGBA');
  assert.equal(manifest.flip.durationMs, 520);
  assert.equal(manifest.flip.easing, 'easeInOutCubic');
  assert.equal(manifest.flip.midpointSwapFraction, 0.5);
  assert.equal(manifest.tokens.source, '../../ui-prototype/design-tokens.json');
  assert.equal(manifest.tokens.color.cardFront, tokens.color.cardFront);
  assert.equal(manifest.tokens.color.cardBackTop, tokens.color.cardBackTop);
  assert.equal(manifest.tokens.color.selected, tokens.color.selected);
  assert.equal(manifest.tokens.color.matched, tokens.color.matched);
  assert.equal(manifest.tokens.color.mismatch, tokens.color.mismatch);
  assert.equal(manifest.preview.offline, true);
  assert.equal(manifest.preview.entry, 'preview.html');
  assert.equal(manifest.tests.file, 'cards.test.mjs');
  assert.ok(manifest.tests.command.includes('generate.mjs'));
  assert.ok(manifest.tests.command.includes('node --test'));
});

// ---------- 8. SHA 一致（生成器 / motion / 资产 / proof / preview-data） ----------
test('manifest：生成器与资产 SHA-256 全部可复算一致', () => {
  assert.equal(manifest.meta.generatorSha256, sha256(read('generate.mjs')), '生成器 SHA');
  assert.equal(manifest.meta.motionSha256, sha256(read('motion.js')), 'motion.js SHA');
  assert.equal(manifest.cardBack.svg.sha256, sha256(read('card-back.svg')), 'card-back.svg SHA');
  assert.equal(manifest.cardBack.png.sha256, sha256(read('card-back.png')), 'card-back.png SHA');
  assert.equal(manifest.proof.sha256, sha256(read('proof.svg')), 'proof.svg SHA');
  assert.equal(manifest.preview.data.sha256, sha256(read('preview-data.js')), 'preview-data.js SHA');
});

// ---------- 9. card-back.png：透明 PNG 结构与圆角/外缘 ----------
test('card-back.png：RGBA 透明 PNG（圆角外与 2px 外缘全透明、卡体不透明）', () => {
  const buf = read('card-back.png');
  assert.ok(buf.slice(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'PNG 签名');
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  assert.equal(w, 268);
  assert.equal(h, 316);
  assert.equal(buf[24], 8, 'bit depth 8');
  assert.equal(buf[25], 6, 'colorType 6（RGBA，含 alpha 通道）');
  // 解码（生成器只用 filter 0，这里同样只支持 0 以核对）。
  let p = 8;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('ascii', p + 4, p + 8);
    if (type === 'IDAT') idat.push(buf.subarray(p + 8, p + 8 + len));
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * 4;
  assert.equal(raw.length, (stride + 1) * h, '解压尺寸吻合');
  const alpha = (x, y) => raw[y * (stride + 1) + 1 + x * 4 + 3];
  for (let y = 0; y < h; y += 1) {
    assert.equal(raw[y * (stride + 1)], 0, `第 ${y} 行 filter=0`);
  }
  // 透明外缘（2px 边距）与四角圆角外全透明。
  for (const [x, y] of [[0, 0], [267, 0], [0, 315], [267, 315], [134, 0], [134, 315], [0, 158], [267, 158], [4, 4], [263, 311]]) {
    assert.equal(alpha(x, y), 0, `(${x},${y}) 应为全透明（外缘/圆角外）`);
  }
  // 卡体不透明。
  assert.equal(alpha(134, 158), 255, '中心不透明');
  assert.equal(alpha(20, 20), 255, '卡体左上（圆角内）不透明');
  let transparent = 0;
  let opaque = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const a = alpha(x, y);
      if (a === 0) transparent += 1;
      else if (a === 255) opaque += 1;
    }
  }
  assert.ok(transparent > 2000, `透明像素应覆盖外缘+圆角（实际 ${transparent}）`);
  assert.ok(opaque / (w * h) > 0.9, `卡体不透明占比 >90%（实际 ${(100 * opaque / (w * h)).toFixed(1)}%）`);
});

// ---------- 10. 离线预览有效 ----------
test('preview：三件离线文件有效（无外部网络引用、data URI 内嵌、脚本齐全）', () => {
  const html = readText('preview.html');
  const js = readText('preview.js');
  const dataJs = readText('preview-data.js');
  const backSvg = readText('card-back.svg');
  const proofSvg = readText('proof.svg');
  // 真实外部引用判定：先剔除 xmlns 命名空间声明（非网络资源，仅为 SVG 命名空间 URI），
  // 剩余的完整 http(s) URL 与协议相对 // 的 src/href/url 目标都视为外部引用。
  const stripNamespaces = (t) => t.replace(/xmlns(?::[a-z]+)?\s*=\s*["']https?:\/\/[^"']*["']/g, '');
  const externalRef = /https?:\/\/|(?:src|href|url)\s*[=(]\s*["']?(?:https?:)?\/\/[a-z0-9.-]+/i;
  for (const [name, text] of [['preview.html', html], ['preview.js', js], ['preview-data.js', dataJs], ['card-back.svg', backSvg], ['proof.svg', proofSvg]]) {
    assert.equal(externalRef.test(stripNamespaces(text)), false, `${name} 不得含外部 http(s)/协议相对引用`);
  }
  for (const src of ['preview-data.js', 'motion.js', 'preview.js']) {
    assert.ok(html.includes(`src="${src}"`), `preview.html 引用本地脚本 ${src}`);
    assert.ok(fs.existsSync(path.join(here, src)), `${src} 存在`);
  }
  assert.ok(html.includes('id="stage"') && html.includes('id="timeline"') && html.includes('id="reduced"'), '播放/拖时间/减少动态控件存在');
  assert.ok(html.includes('id="fruits"') && html.includes('id="states"'), '水果与四状态切换控件存在');
  assert.ok(js.includes('flipPose') && js.includes('statePose'), 'preview.js 消费 motion 纯函数');
  // preview-data 内嵌卡背 PNG 与磁盘文件逐字节一致。
  const sandbox = {};
  const data = new Function('window', `${dataJs}\nreturn window.__CARDS_PREVIEW_DATA__;`)(sandbox);
  const pngB64 = data.cardBack.pngDataUri.split(',')[1];
  assert.equal(sha256(Buffer.from(pngB64, 'base64')), sha256(read('card-back.png')), '内嵌卡背 PNG 与文件一致');
  assert.equal(data.meta.offline, true);
  assert.equal(data.meta.productionWriteback, false);
  assert.equal(data.states.length, 4);
});

// ---------- 11. proof.svg 汇总正反面与四状态 ----------
test('proof.svg：汇总正反面、时间轴与四状态', () => {
  const svg = readText('proof.svg');
  assert.ok(svg.includes('卡片翻面程序时间轴与状态视觉规范'), '标题');
  for (const key of ['candidate', 'precise', 'matched', 'mismatch']) {
    assert.ok(svg.includes(`data-state="${key}"`) || svg.includes(key), `含状态 ${key}`);
  }
  for (const label of ['候选', '精准一对', '已配对', '失配']) {
    assert.ok(svg.includes(label), `含状态标签 ${label}`);
  }
  assert.ok(svg.includes('reducedMotion'), '含减少动态说明');
  assert.ok(svg.includes('productionWriteback:false'), '含回写关闭登记');
  assert.ok((svg.match(/<image /g) || []).length >= 5, '内嵌正反面/水果图（data URI）');
});


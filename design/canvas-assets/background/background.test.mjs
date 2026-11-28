// background.test.mjs — D 卡浮岛分层背景资产测试（node --test）
// 验收脚本：node apps/memory-match/design/canvas-assets/background/generate.mjs
//           && node --test apps/memory-match/design/canvas-assets/background/background.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ENVIRONMENT_SEED, SAFE_ZONES, LOOP_DEFS, CONTRAST_RULES, computeEnvironmentState,
} from './environment.js';
import { buildBackgroundAssets, decodePng, transformEnvironmentSource } from './generate.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const read = (name) => readFileSync(join(here, name));
const exists = (name) => existsSync(join(here, name));
const VIEWPORTS = [{ width: 390, height: 844 }, { width: 320, height: 568 }];
const MAX_LOOP = Math.max(...LOOP_DEFS.map((d) => d.durationMs));

// ============ environment.js：确定性 / 减少动态 / 循环 / 安全区 ============
test('同时间同种子结果一致（纯计算可复现）', () => {
  for (const vp of VIEWPORTS) {
    for (const t of [0, 1, 4321, 60000, MAX_LOOP, 999999]) {
      const a = computeEnvironmentState({ timeMs: t, seed: ENVIRONMENT_SEED, viewport: vp });
      const b = computeEnvironmentState({ timeMs: t, seed: ENVIRONMENT_SEED, viewport: vp });
      assert.deepStrictEqual(a, b, `t=${t} viewport=${vp.width}×${vp.height} 两次计算不一致`);
    }
  }
  // 不同时间在动态模式下必须产生不同状态（证明确实在动）
  const a = computeEnvironmentState({ timeMs: 0, viewport: VIEWPORTS[0] });
  const b = computeEnvironmentState({ timeMs: 7000, viewport: VIEWPORTS[0] });
  assert.notDeepStrictEqual(a.clouds, b.clouds);
  assert.notDeepStrictEqual(a.lightSpots, b.lightSpots);
  assert.notDeepStrictEqual(a.leaves, b.leaves);
  // 换种子结果不同（种子真实参与）
  const c = computeEnvironmentState({ timeMs: 7000, seed: 12345, viewport: VIEWPORTS[0] });
  assert.notDeepStrictEqual(b.leaves, c.leaves);
});

test('reducedMotion：所有运动量为零，且状态与时间无关', () => {
  const stripEcho = (s) => { const copy = { ...s }; delete copy.requestedTimeMs; return copy; };
  const early = stripEcho(computeEnvironmentState({ timeMs: 0, viewport: VIEWPORTS[0], reducedMotion: true }));
  const late = stripEcho(computeEnvironmentState({ timeMs: 987654, viewport: VIEWPORTS[0], reducedMotion: true }));
  assert.deepStrictEqual(early, late, 'reducedMotion 下状态不应随时间变化');
  assert.equal(early.motionActive, false);
  const kinds = ['clouds', 'lightSpots', 'leaves'];
  for (const kind of kinds) {
    for (const p of early[kind]) {
      assert.deepStrictEqual(p.motion, { dx: 0, dy: 0, rotationDelta: 0, opacityDelta: 0, scaleDelta: 0 },
        `${kind}/${p.id} 在 reducedMotion 下存在非零运动量`);
    }
  }
  // reducedMotion 的取值 = 动态模式 t=0 的取值（motion 全零）
  const dynamic0 = computeEnvironmentState({ timeMs: 0, viewport: VIEWPORTS[0] });
  for (const kind of kinds) {
    for (let i = 0; i < dynamic0[kind].length; i += 1) {
      const a = { ...early[kind][i] }; const b = { ...dynamic0[kind][i] };
      delete a.motion; delete b.motion;
      assert.deepStrictEqual(a, b, `${kind}[${i}] reducedMotion 取值应等于 t=0 基准`);
    }
    for (const p of dynamic0[kind]) {
      assert.deepStrictEqual(p.motion, { dx: 0, dy: 0, rotationDelta: 0, opacityDelta: 0, scaleDelta: 0 });
    }
  }
});

test('循环无缝：每个粒子在 t 与 t+cycleMs 状态逐字段一致', () => {
  for (const vp of VIEWPORTS) {
    const base = computeEnvironmentState({ timeMs: 0, viewport: vp });
    const kinds = ['clouds', 'lightSpots', 'leaves'];
    for (const kind of kinds) {
      for (const p of base[kind]) {
        const after = computeEnvironmentState({ timeMs: p.cycleMs, viewport: vp });
        const q = after[kind].find((item) => item.id === p.id);
        assert.ok(q, `粒子 ${p.id} 缺失`);
        assert.deepStrictEqual(q, p, `${kind}/${p.id} 循环一圈后状态不一致（cycle=${p.cycleMs}ms）`);
      }
    }
  }
});

test('安全区：高对比漂浮叶（有效透明度 ≥ 阈值）不得覆盖棋盘/文字安全区', () => {
  const threshold = CONTRAST_RULES.leafOpacityHighContrast;
  const zones = [SAFE_ZONES.board, SAFE_ZONES.text];
  for (const vp of VIEWPORTS) {
    for (let t = 0; t <= MAX_LOOP; t += 250) {
      const state = computeEnvironmentState({ timeMs: t, viewport: vp });
      for (const leaf of state.leaves) {
        if (leaf.opacity < threshold) continue;
        for (const zone of zones) {
          const zx = zone.x * vp.width; const zy = zone.y * vp.height;
          const zw = zone.w * vp.width; const zh = zone.h * vp.height;
          const overlapX = Math.min(leaf.rect.x + leaf.rect.w, zx + zw) - Math.max(leaf.rect.x, zx);
          const overlapY = Math.min(leaf.rect.y + leaf.rect.h, zy + zh) - Math.max(leaf.rect.y, zy);
          assert.ok(!(overlapX > 0 && overlapY > 0),
            `t=${t} viewport=${vp.width}×${vp.height} leaf=${leaf.id} opacity=${leaf.opacity.toFixed(2)} 覆盖安全区 ${zone.id}`);
        }
      }
    }
  }
});

test('对比度纪律：云雾/光斑透明度不超过低对比上限', () => {
  for (const vp of VIEWPORTS) {
    for (const t of [0, 30000, 63333]) {
      const state = computeEnvironmentState({ timeMs: t, viewport: vp });
      for (const c of state.clouds) assert.ok(c.opacity <= CONTRAST_RULES.cloudMaxOpacity + 1e-9, `云 ${c.id} 超过低对比上限`);
      for (const l of state.lightSpots) assert.ok(l.opacity <= CONTRAST_RULES.lightMaxOpacity + 1e-9, `光斑 ${l.id} 超过低对比上限`);
    }
  }
  // 安全区定义本身落在 0..1 分数域内
  for (const zone of [SAFE_ZONES.board, SAFE_ZONES.text]) {
    for (const key of ['x', 'y', 'w', 'h']) assert.ok(zone[key] >= 0 && zone[key] <= 1);
    assert.ok(zone.x + zone.w <= 1 && zone.y + zone.h <= 1);
  }
});

// ============ 资产文件：图集透明/不触边、静态版、manifest、SHA、离线引用 ============
const manifest = JSON.parse(read('manifest.json').toString('utf8'));

test('图集 layers.png：RGBA 透明且每层内容不触 sourceRect 边', () => {
  const png = decodePng(read('layers.png'));
  assert.equal(png.colorType, 6, 'PNG 必须是 RGBA（colorType 6）');
  assert.equal(png.width, manifest.atlas.width);
  assert.equal(png.height, manifest.atlas.height);
  assert.ok(manifest.layers.length >= 8, '图集至少包含远岛/近岛/云/光斑/叶 8 层');
  let opaqueTotal = 0;
  for (const layer of manifest.layers) {
    const r = layer.sourceRect;
    // 边界环（sourceRect 四边 1px）必须全透明
    for (let x = r.x; x < r.x + r.w; x += 1) {
      assert.equal(png.data[(r.y * png.width + x) * 4 + 3], 0, `${layer.id} 顶边触边 @x=${x}`);
      assert.equal(png.data[((r.y + r.h - 1) * png.width + x) * 4 + 3], 0, `${layer.id} 底边触边 @x=${x}`);
    }
    for (let y = r.y; y < r.y + r.h; y += 1) {
      assert.equal(png.data[(y * png.width + r.x) * 4 + 3], 0, `${layer.id} 左边触边 @y=${y}`);
      assert.equal(png.data[(y * png.width + r.x + r.w - 1) * 4 + 3], 0, `${layer.id} 右边触边 @y=${y}`);
    }
    // manifest 透明边距 ≥4 且与实测一致
    const pad = layer.transparentPadding;
    for (const key of ['top', 'right', 'bottom', 'left']) assert.ok(pad[key] >= 4, `${layer.id} 边距 ${key}=${pad[key]} < 4`);
    let minX = r.w; let minY = r.h; let maxX = -1; let maxY = -1;
    for (let y = r.y; y < r.y + r.h; y += 1) {
      for (let x = r.x; x < r.x + r.w; x += 1) {
        if (png.data[(y * png.width + x) * 4 + 3] > 0) {
          const lx = x - r.x; const ly = y - r.y;
          if (lx < minX) minX = lx; if (lx > maxX) maxX = lx;
          if (ly < minY) minY = ly; if (ly > maxY) maxY = ly;
          opaqueTotal += 1;
        }
      }
    }
    assert.ok(maxX >= 0, `${layer.id} 内容为空`);
    assert.deepEqual(
      { top: minY, right: r.w - 1 - maxX, bottom: r.h - 1 - maxY, left: minX },
      pad, `${layer.id} manifest 透明边距与实测不一致`,
    );
  }
  assert.ok(opaqueTotal > 5000, '图集不透明像素过少（疑似空图）');
});

test('静态版不引用 GIF，且目录内不存在任何 GIF 文件', () => {
  const staticSvg = read('static.svg').toString('utf8');
  assert.match(staticSvg, /<svg/);
  assert.doesNotMatch(staticSvg, /\.gif/i, 'static.svg 引用了 GIF');
  assert.doesNotMatch(staticSvg, /<animate|<animation/i, 'static.svg 含动画元素');
  for (const name of ['static.svg', 'static.png', 'layers.svg', 'layers.png', 'manifest.json']) {
    const text = read(name).toString('utf8');
    assert.doesNotMatch(text, /[\w-]+\.gif\b/i, `${name} 引用了 GIF 文件`);
  }
  const files = readdirSync(here);
  const gifs = files.filter((f) => /\.gif$/i.test(f));
  assert.deepEqual(gifs, [], 'background 目录出现 GIF 文件');
});

test('manifest：循环时长/easing、安全区、层级、静态摆位齐备', () => {
  assert.equal(manifest.meta.seed, ENVIRONMENT_SEED);
  assert.equal(manifest.meta.gifPolicy.includes('禁止'), true);
  // 循环参数
  const loops = manifest.environment.loops;
  assert.equal(loops.length, LOOP_DEFS.length);
  for (const loop of loops) {
    assert.ok(Number.isInteger(loop.durationMs) && loop.durationMs > 0, `循环 ${loop.id} durationMs 非法`);
    assert.equal(loop.easing, 'easeInOutSine', `循环 ${loop.id} easing 缺失`);
    assert.ok(['cloud', 'light', 'leaf'].includes(loop.kind));
  }
  assert.deepEqual(loops, LOOP_DEFS, 'manifest.loops 与 environment.js LOOP_DEFS 不一致');
  // 安全区
  assert.deepEqual(manifest.environment.safeZones, SAFE_ZONES);
  assert.ok(manifest.environment.safeZones.board && manifest.environment.safeZones.text);
  assert.equal(manifest.environment.reducedMotion.length > 0, true);
  // 层级：zIndex 唯一、anchor 落在 sourceRect 内
  const z = manifest.layers.map((l) => l.zIndex);
  assert.equal(new Set(z).size, z.length, 'zIndex 重复');
  for (const layer of manifest.layers) {
    const r = layer.sourceRect;
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= manifest.atlas.width && r.y + r.h <= manifest.atlas.height,
      `${layer.id} sourceRect 越界`);
    assert.ok(layer.anchor.x >= 0 && layer.anchor.x <= r.w && layer.anchor.y >= 0 && layer.anchor.y <= r.h,
      `${layer.id} anchor 越界`);
    assert.ok(layer.parallax > 0 && layer.parallax <= 1);
  }
  // 远岛/近岛/云/光斑/叶 五类层齐备
  const ids = manifest.layers.map((l) => l.id);
  for (const need of ['far-island', 'near-island', 'cloud-a', 'cloud-b', 'light-spot', 'leaf-a', 'leaf-b', 'leaf-c']) {
    assert.ok(ids.includes(need), `缺少图层 ${need}`);
  }
  // 静态合成：视口与岛屿摆位
  assert.equal(manifest.static.viewport.width, 390);
  assert.equal(manifest.static.viewport.height, 844);
  assert.ok(manifest.static.placements.length >= 5);
  for (const pl of manifest.static.placements) {
    assert.ok(ids.includes(pl.layerId));
    assert.ok(pl.widthFraction > 0 && pl.widthFraction <= 1);
  }
  // 天空色沿用 design-tokens
  assert.equal(manifest.sky.gradient[0].color.toUpperCase(), '#E8F5F0');
  assert.equal(manifest.sky.gradient[1].color.toUpperCase(), '#F3F0FA');
  assert.equal(manifest.sky.gradient[2].color.toUpperCase(), '#FFF3E5');
  assert.equal(manifest.sky.gradient[0].token, 'color.skyTop');
});

test('SHA256：manifest 登记的生成资产哈希与磁盘文件一致（proof.svg 为手作设计源，由整合卡收编后重建登记）', () => {
  const sha = (buf) => createHash('sha256').update(buf).digest('hex');
  const registered = manifest.outputs.sha256;
  for (const name of Object.keys(registered)) {
    // proof.svg 自三主题精修批起为手作设计源（scene-theme 富渲染 t=0 静态终态），
    // 不再由 generate.mjs 产出；其 manifest 登记与收编由最终整合卡重建（避免本卡越产物锁）。
    if (name === 'proof.svg') continue;
    assert.ok(exists(name), `SHA 登记的文件 ${name} 不存在`);
    assert.equal(sha(read(name)), registered[name], `${name} SHA256 不匹配`);
  }
  for (const name of ['layers.png', 'layers.svg', 'static.png', 'static.svg']) {
    assert.ok(registered[name], `${name} 未登记 SHA256`);
  }
});

test('生成器确定性：buildBackgroundAssets 两次结果逐字节一致，且与磁盘一致（proof.svg 手作覆盖除外）', () => {
  const a = buildBackgroundAssets();
  const b = buildBackgroundAssets();
  assert.deepEqual(Object.keys(a.files).sort(), Object.keys(b.files).sort());
  for (const name of Object.keys(a.files)) {
    assert.ok(a.files[name].equals(b.files[name]), `两次构建 ${name} 不一致`);
  }
  for (const name of Object.keys(a.files)) {
    // proof.svg 由手作设计源覆盖磁盘（见 SHA 测试注释），生成器自身仍逐字节可复现。
    if (name === 'proof.svg') continue;
    assert.ok(read(name).equals(a.files[name]), `磁盘文件 ${name} 与构建结果不一致（请先运行 generate.mjs）`);
  }
  assert.deepEqual(a.manifest, b.manifest);
});

test('preview-data.js：内嵌 manifest 与 manifest.json 一致，环境逻辑与 environment.js 同源', () => {
  const src = read('preview-data.js').toString('utf8');
  const start = src.indexOf('window.__MM_BACKGROUND_DATA = ') + 'window.__MM_BACKGROUND_DATA = '.length;
  const end = src.indexOf(';\nwindow.__MM_ENVIRONMENT');
  const payload = JSON.parse(src.slice(start, end));
  assert.deepEqual(payload.manifest, manifest, 'preview-data 内嵌 manifest 与 manifest.json 不一致');
  assert.equal(payload.atlasImage, 'layers.png');
  assert.equal(payload.staticImage, 'static.png');
  // 剥离 export 的 environment 源与直接 import 的模块行为一致
  const envSrc = transformEnvironmentSource(read('environment.js').toString('utf8'));
  assert.equal(payload.envSource, envSrc, 'preview-data 内嵌 environment 源与磁盘 environment.js 不同步');
  const env2 = new Function(envSrc + '; return MMEnvironment;')();
  for (const vp of VIEWPORTS) {
    for (const t of [0, 12345, 67890]) {
      const a = computeEnvironmentState({ timeMs: t, viewport: vp, seed: ENVIRONMENT_SEED });
      const b = env2.computeEnvironmentState({ timeMs: t, viewport: vp, seed: ENVIRONMENT_SEED });
      assert.deepStrictEqual(b, a, `预览环境逻辑与模块不一致 t=${t}`);
    }
  }
});

test('离线引用有效：预览/证据文件全部本地引用且文件存在，无外网 URL', () => {
  const textFiles = ['preview.html', 'preview.js', 'preview-data.js', 'proof.svg', 'static.svg', 'layers.svg', 'manifest.json'];
  for (const name of textFiles) {
    const text = read(name).toString('utf8');
    const external = text.match(/https?:\/\/(?!www\.w3\.org)[^\s"'<>)]+/g);
    assert.deepEqual(external ?? [], [], `${name} 出现外网引用：${external && external[0]}`);
    for (const m of text.matchAll(/(?:src|href)="([^"#]+)"/g)) {
      const ref = m[1];
      if (/^https?:/.test(ref)) continue;
      assert.ok(exists(ref), `${name} 引用的本地文件 ${ref} 不存在`);
    }
  }
  for (const name of ['layers.png', 'static.png', 'preview-data.js', 'preview.js', 'preview.html']) {
    assert.ok(exists(name), `离线预览依赖的 ${name} 不存在`);
  }
  // proof.svg 覆盖三块证据：三主题精修（手作设计源，scene-theme 富渲染 t=0 静态终态）
  const proof = read('proof.svg').toString('utf8');
  for (const marker of ['浮岛晨光', '薄荷林地', '星夜营地', '390×844', 'seed=20261121']) {
    assert.ok(proof.includes(marker), `proof.svg 缺少标记 ${marker}`);
  }
  // 高细节证据：渐变/贝塞尔/弧线与粒子计数标注
  const gradientCount = (proof.match(/<(linear|radial)Gradient\b/g) ?? []).length;
  assert.ok(gradientCount >= 20, `proof.svg 渐变定义过少（${gradientCount} < 20）`);
  const bezierCount = (proof.match(/C-?[\d.]+,/g) ?? []).length;
  assert.ok(bezierCount >= 40, `proof.svg 贝塞尔曲线过少（${bezierCount} < 40）`);
  for (const marker of ['云带×4', '光尘×7', '漂浮叶×6', '雾带×3', '萤火×8', '星点×42', '火星×6']) {
    assert.ok(proof.includes(marker), `proof.svg 缺少粒子计数标注 ${marker}`);
  }
  // 预览具备双视口与关键控件声明
  const preview = read('preview.html').toString('utf8');
  assert.ok(preview.includes('390×844') && preview.includes('320×568'));
  for (const control of ['play', 'speed', 'time-slider', 'safe', 'reduced']) {
    assert.ok(preview.toLowerCase().includes(control) || preview.includes(control), `preview.html 缺少控件 ${control}`);
  }
});

test('三主题精修：离线预览与 proof 覆盖三主题，且 preview.js 与 scene-theme 富渲染同源声明', () => {
  const previewHtml = read('preview.html').toString('utf8');
  for (const marker of [
    '三主题精修预览', '浮岛晨光', '薄荷林地', '星夜营地',
    'theme-canvas-floating-island', 'theme-canvas-mint-forest', 'theme-canvas-starry-camp',
    'theme-play-btn', 'theme-reduced-check', 'theme-safe-check',
  ]) {
    assert.ok(previewHtml.includes(marker), `preview.html 缺少三主题预览标记 ${marker}`);
  }
  const previewJs = read('preview.js').toString('utf8');
  // 同源声明：固定种子、循环时长与安全区分数坐标与 scene-theme.ts / environment.js 一致。
  assert.ok(previewJs.includes('20261121'), 'preview.js 缺少同源 seed');
  for (const loopMs of ['96000', '120000', '15000', '18000', '21000']) {
    assert.ok(previewJs.includes(loopMs), `preview.js 缺少同源循环时长 ${loopMs}`);
  }
  assert.ok(previewJs.includes('0.10') && previewJs.includes('0.24') && previewJs.includes('0.88'),
    'preview.js 缺少安全区分数坐标');
  // 渐变/贝塞尔/弧线真实进入预览镜像（非纯矩形色块）。
  for (const api of ['createLinearGradient', 'createRadialGradient', 'bezierCurveTo', 'arc']) {
    assert.ok(previewJs.includes(api), `preview.js 预览镜像缺少 Canvas API ${api}`);
  }
  // proof.svg：细节放大与安全区纪律声明。
  const proof = read('proof.svg').toString('utf8');
  for (const marker of ['细节放大', '安全区', '高对比', '手作设计源', '静态终态']) {
    assert.ok(proof.includes(marker), `proof.svg 缺少标记 ${marker}`);
  }
});


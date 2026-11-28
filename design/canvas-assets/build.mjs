#!/usr/bin/env node
// 整合构建器（design/canvas-assets 根 · 任务 task-mwq0m0ta-5）。
//
// 读取 pet-rig / cards / hints / background 四份 domain manifest（稳定顺序），
// 聚合为根 manifest.json 与 preview-data.js，并生成可直接 file:// 打开的 index.html
// 总预览页（四分域导航 + 嵌入各域真实交互 preview + 直接打开入口 + LAB ONLY 标识）。
//
// 纪律（对齐决策笔记 n-mwq0le9u4xw7 与本卡描述）：
//   - 只聚合、只校验，不重制任何四域业务素材；不改四域文件、miniprogram、首页。
//   - LAB ONLY / productionWriteback:false；本目录产物不得复制进生产包。
//   - 输出确定性：同输入 → 逐字节一致（audit.test.mjs 以 dry-run 复算锁定）。
//
// 用法：
//   node apps/memory-match/design/canvas-assets/build.mjs
// （audit.test.mjs 会 import 本模块做 dry-run 复算，因此 main 以 isMain 守卫。）

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url)); // .../design/canvas-assets
const MM_ROOT = path.resolve(ROOT, '..', '..'); // apps/memory-match（复用源相对基）
const cjsRequire = createRequire(import.meta.url);

// 稳定域顺序：四分域导航与聚合清单的唯一顺序来源。
const DOMAIN_ORDER = ['pet-rig', 'cards', 'hints', 'background'];

// 合法 easing 白名单（四域 motion 模块实际使用的并集；audit 同表复核）。
const EASING_ALLOWLIST = new Set([
  'linear', 'sineInOut', 'easeInOutSine', 'easeOutSine', 'easeInSine',
  'easeInCubic', 'easeOutCubic', 'easeInOutCubic',
  'easeInQuad', 'easeOutQuad', 'easeInOutQuad',
]);

function fail(msg) {
  throw new Error(`[mm-canvas-build] ${msg}`);
}

function sha256File(absPath) {
  const h = createHash('sha256');
  h.update(readFileSync(absPath));
  return h.digest('hex');
}

function readJson(absPath) {
  return JSON.parse(readFileSync(absPath, 'utf8'));
}

function mustExist(absPath, label) {
  if (!existsSync(absPath)) fail(`${label || '文件'}不存在: ${absPath}`);
  return absPath;
}

function toPosix(p) {
  return String(p).split(path.sep).join('/');
}

function posixRel(from, to) {
  return toPosix(path.relative(from, to));
}

/** 解析根目录相对路径（assets 基 = canvas-assets 根）。 */
function resolveRoot(rel) {
  return path.resolve(ROOT, rel);
}

/** 解析复用源路径（reusedSources 基 = apps/memory-match）。 */
function resolveMm(rel) {
  return path.resolve(MM_ROOT, rel);
}

/** 读取 PNG IHDR 尺寸（不引第三方依赖）。 */
function pngSize(absPath) {
  const b = readFileSync(absPath);
  if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47) fail(`不是 PNG: ${absPath}`);
  if (b.readUInt32BE(12) !== 0x49484452) fail(`PNG 缺少 IHDR: ${absPath}`);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

function isPositiveDuration(n) {
  return Number.isFinite(n) && n > 0;
}

/** 时间轴条目闸门：正时长（reducedMotion 终态允许 0）+ 合法 easing。 */
function checkTimelineEntry(entry) {
  const durationOk = entry.reduced
    ? Number.isFinite(entry.durationMs) && entry.durationMs >= 0
    : isPositiveDuration(entry.durationMs);
  if (!durationOk) fail(`时间轴时长非法: ${JSON.stringify(entry)}`);
  if (entry.easing != null && !EASING_ALLOWLIST.has(entry.easing)) {
    fail(`非法 easing: ${entry.easing} (${entry.id})`);
  }
  return entry;
}

/**
 * 资产登记（本地资产 SHA/bytes/尺寸闭环）：
 * 逐文件实测 sha256/bytes；PNG 读 IHDR 实测尺寸；与 domain manifest 声明值逐一比对。
 */
function assetEntry(rootRel, props) {
  const abs = mustExist(resolveRoot(rootRel), `资产 ${props.id}`);
  const entry = {
    id: props.id,
    file: toPosix(rootRel),
    role: props.role || 'asset',
    bytes: statSync(abs).size,
    sha256: sha256File(abs),
  };
  if (props.declaredSha256 != null && props.declaredSha256 !== entry.sha256) {
    fail(`SHA 不一致: ${rootRel} 声明=${props.declaredSha256} 实测=${entry.sha256}`);
  }
  if (props.declaredBytes != null && props.declaredBytes !== entry.bytes) {
    fail(`字节数不一致: ${rootRel} 声明=${props.declaredBytes} 实测=${entry.bytes}`);
  }
  if (/\.png$/i.test(rootRel)) {
    const { width, height } = pngSize(abs);
    entry.width = width;
    entry.height = height;
    if (props.declaredWidth != null && props.declaredWidth !== width) {
      fail(`PNG 宽不一致: ${rootRel} 声明=${props.declaredWidth} 实测=${width}`);
    }
    if (props.declaredHeight != null && props.declaredHeight !== height) {
      fail(`PNG 高不一致: ${rootRel} 声明=${props.declaredHeight} 实测=${height}`);
    }
  }
  return entry;
}

/** 复用源登记（原创/复用 sourcePath+SHA 闭环）：path 为 apps/memory-match 相对。 */
function reusedEntry(abs, displayPath, props) {
  mustExist(abs, `复用源 ${props.id}`);
  const entry = {
    id: props.id,
    path: toPosix(displayPath),
    sha256: sha256File(abs),
  };
  if (props.declaredSha256 != null && props.declaredSha256 !== entry.sha256) {
    fail(`复用源 SHA 不一致: ${displayPath} 声明=${props.declaredSha256} 实测=${entry.sha256}`);
  }
  if (props.note) entry.note = props.note;
  return entry;
}

/** 复用源 ID：mm-canvas-<domain>-reuse-<path 去标点串>。 */
function reuseId(domain, mmRelPath) {
  const slug = toPosix(mmRelPath).replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `mm-canvas-${domain}-reuse-${slug}`;
}

function sanitizeIdSegment(s) {
  return String(s).replace(/[^a-zA-Z0-9-]+/g, '-');
}

// ---------------------------------------------------------------------------
// 域收集器：每个收集器只读该域 manifest 与文件（零写入四域），产出聚合记录。
// ---------------------------------------------------------------------------

function collectPetRig() {
  const dir = 'pet-rig';
  const mAbs = path.resolve(ROOT, dir, 'manifest.json');
  const m = readJson(mAbs);
  if (m.labOnly !== true) fail('pet-rig manifest.labOnly 必须为 true');

  const genRel = `${dir}/${m.generator.file}`;
  const generator = {
    file: toPosix(genRel),
    sha256: sha256File(mustExist(resolveRoot(genRel), 'pet-rig 生成器')),
    declared: true,
  };
  if (generator.sha256 !== m.generator.sha256) {
    fail(`pet-rig generator SHA 不一致: 声明=${m.generator.sha256} 实测=${generator.sha256}`);
  }

  // 时间轴：直接 require 该域 UMD motion 模块，读 PHASES 真值（不信转写）。
  const Motion = cjsRequire(resolveRoot(`${dir}/motion.js`));
  const timelineEntries = [];
  for (const [phase, spec] of Object.entries(Motion.PHASES)) {
    timelineEntries.push(checkTimelineEntry({
      id: `mm-canvas-pet-rig-timeline-phase-${sanitizeIdSegment(phase)}`,
      scope: `phase:${phase}`,
      durationMs: spec.durationMs,
      easing: spec.easing,
      loop: Boolean(spec.loop),
    }));
  }

  const assets = [];
  const ids = [];
  const reusedMap = new Map();

  assets.push(assetEntry(`${dir}/proof.svg`, {
    id: 'mm-canvas-pet-rig-proof',
    role: 'proof',
    declaredSha256: m.assets['proof.svg'].sha256,
    declaredBytes: m.assets['proof.svg'].bytes,
  }));

  for (const [petId, pet] of Object.entries(m.pets)) {
    const partsRel = `${dir}/${pet.partsSvg}`;
    const declaredParts = m.assets[pet.partsSvg];
    assets.push(assetEntry(partsRel, {
      id: `mm-canvas-pet-rig-${petId}-parts`,
      role: 'parts-svg',
      declaredSha256: declaredParts.sha256,
      declaredBytes: declaredParts.bytes,
    }));
    ids.push(`mm-canvas-pet-rig-${petId}`);

    const atlasRel = `${dir}/${pet.atlas.file}`;
    assets.push(assetEntry(atlasRel, {
      id: `mm-canvas-pet-rig-${petId}-atlas`,
      role: 'atlas-png',
      declaredSha256: pet.atlas.sha256,
      declaredBytes: pet.atlas.bytes,
      declaredWidth: pet.atlas.width,
      declaredHeight: pet.atlas.height,
    }));

    for (const part of pet.parts) {
      ids.push(`mm-canvas-pet-rig-${petId}-${sanitizeIdSegment(part.id)}`);
      // 复用源闭环：origin.file（apps/memory-match 相对）+ origin.sha256 逐一实测。
      const srcAbs = resolveMm(part.origin.file);
      const disp = posixRel(MM_ROOT, srcAbs);
      const key = `${disp}|${part.origin.sha256}`;
      if (!reusedMap.has(key)) {
        reusedMap.set(key, reusedEntry(srcAbs, disp, {
          id: reuseId('pet-rig', disp),
          declaredSha256: part.origin.sha256,
          note: `verbatim path data; master untouched（${part.origin.reuse}）`,
        }));
      }
    }
  }

  // 离线预览文件（存在性 + 实测 SHA 进根清单，供总预览引用闭环）。
  for (const f of ['preview.html', 'preview.js', 'preview-data.js', 'motion.js']) {
    const rel = `${dir}/${f}`;
    assets.push(assetEntry(rel, {
      id: `mm-canvas-pet-rig-${f.replace(/\.([a-z]+)$/, '-$1')}`,
      role: 'preview',
    }));
  }

  return {
    domain: 'pet-rig',
    dir,
    title: '三宠 PetRig · 部件图集与四相位时间轴',
    description: '三宠（蒲瞳/逗号尾/团翼仔）独立部件图集 + idle/casting/active/resolve 四相位程序时间轴；看图验收枢轴旋转、表情交叠、逗号尾侧身与团翼仔合环。',
    schema: m.schema,
    manifest: { file: `${dir}/manifest.json`, sha256: sha256File(mAbs) },
    productionWriteback: false,
    productionWritebackEvidence: 'manifest.labOnly === true（lab-only 设计实验室，不得复制进 miniprogram）',
    generator,
    assets,
    reusedSources: [...reusedMap.values()],
    ids,
    timeline: {
      module: `${dir}/motion.js`,
      phases: m.motion.phases,
      reducedMotion: m.motion.reducedMotion,
      entries: timelineEntries,
    },
    staticTerminal: {
      files: [`${dir}/proof.svg`],
      via: `reducedMotion=${m.motion.reducedMotion}（相位静态终帧）+ proof.svg 部件爆炸图`,
    },
    preview: {
      entry: `${dir}/preview.html`,
      files: ['preview.html', 'preview.js', 'preview-data.js', 'motion.js'].map((f) => `${dir}/${f}`),
    },
  };
}

function collectCards() {
  const dir = 'cards';
  const mAbs = path.resolve(ROOT, dir, 'manifest.json');
  const m = readJson(mAbs);
  if (m.meta.productionWriteback !== false) {
    fail('cards manifest.meta.productionWriteback 必须为 false');
  }

  const genRel = `${dir}/${m.meta.generator}`;
  const generator = {
    file: toPosix(genRel),
    sha256: sha256File(mustExist(resolveRoot(genRel), 'cards 生成器')),
    declared: true,
  };
  if (generator.sha256 !== m.meta.generatorSha256) {
    fail(`cards generator SHA 不一致: 声明=${m.meta.generatorSha256} 实测=${generator.sha256}`);
  }

  // 时间轴：require motion.js 读 FLIP 真值，与 manifest.flip 交叉锁定。
  const Motion = cjsRequire(resolveRoot(`${dir}/motion.js`));
  const timelineEntries = [];
  timelineEntries.push(checkTimelineEntry({
    id: 'mm-canvas-cards-timeline-flip',
    scope: 'flip',
    durationMs: Motion.FLIP.durationMs,
    easing: Motion.FLIP.easing,
    midpointSwapFraction: Motion.FLIP.midpointSwapFraction,
  }));
  timelineEntries.push(checkTimelineEntry({
    id: 'mm-canvas-cards-timeline-flip-reduced',
    scope: 'flip:reducedMotion',
    durationMs: Motion.FLIP.reducedMotion.durationMs,
    reduced: true,
  }));
  for (const [stateKey, cfg] of Object.entries(m.states)) {
    const anim = cfg.animation || {};
    const durationMs = anim.durationMs != null ? anim.durationMs : anim.periodMs;
    timelineEntries.push(checkTimelineEntry({
      id: `mm-canvas-cards-timeline-state-${sanitizeIdSegment(stateKey)}`,
      scope: `state:${stateKey}`,
      kind: anim.kind,
      durationMs,
    }));
  }
  if (Motion.FLIP.durationMs !== m.flip.durationMs || Motion.FLIP.easing !== m.flip.easing) {
    fail('cards motion.js FLIP 与 manifest.flip 不一致');
  }

  const assets = [];
  const ids = [];
  const reusedSources = [];

  assets.push(assetEntry(`${dir}/${m.cardBack.svg.file}`, {
    id: 'mm-canvas-cards-card-back-svg',
    role: 'card-back-svg',
    declaredSha256: m.cardBack.svg.sha256,
  }));
  ids.push('mm-canvas-cards-card-back');
  assets.push(assetEntry(`${dir}/${m.cardBack.png.file}`, {
    id: 'mm-canvas-cards-card-back-png',
    role: 'card-back-png',
    declaredSha256: m.cardBack.png.sha256,
    declaredWidth: m.cardBack.png.width,
    declaredHeight: m.cardBack.png.height,
  }));
  assets.push(assetEntry(`${dir}/${m.proof.file}`, {
    id: 'mm-canvas-cards-proof',
    role: 'proof',
    declaredSha256: m.proof.sha256,
  }));
  ids.push('mm-canvas-cards-flip');
  for (const stateKey of Object.keys(m.states)) ids.push(`mm-canvas-cards-state-${stateKey}`);

  // 预览与运动模块（声明 SHA 的逐一复核）。
  assets.push(assetEntry(`${dir}/${m.meta.motion}`, {
    id: 'mm-canvas-cards-preview-motion',
    role: 'motion',
    declaredSha256: m.meta.motionSha256,
  }));
  assets.push(assetEntry(`${dir}/preview.html`, { id: 'mm-canvas-cards-preview-html', role: 'preview' }));
  assets.push(assetEntry(`${dir}/preview.js`, { id: 'mm-canvas-cards-preview-js', role: 'preview' }));
  assets.push(assetEntry(`${dir}/${m.preview.data.file}`, {
    id: 'mm-canvas-cards-preview-data',
    role: 'preview',
    declaredSha256: m.preview.data.sha256,
  }));

  // 复用源：15 水果原图（无增删、零修改）+ design tokens。
  const fruitsDirAbs = path.resolve(ROOT, dir, m.cardFront.fruits.dir);
  mustExist(fruitsDirAbs, 'cards 水果复用目录');
  for (const name of m.cardFront.fruits.files) {
    const abs = path.join(fruitsDirAbs, `${name}.svg`);
    const disp = posixRel(MM_ROOT, abs);
    reusedSources.push(reusedEntry(abs, disp, {
      id: `mm-canvas-cards-reuse-fruit-${name}`,
      declaredSha256: m.cardFront.fruits.sha256[name],
      note: '复用固定 15 水果原图（无增删、未修改）',
    }));
    ids.push(`mm-canvas-cards-fruit-${name}`);
  }
  const tokensAbs = path.resolve(ROOT, dir, m.tokens.source);
  reusedSources.push(reusedEntry(tokensAbs, posixRel(MM_ROOT, tokensAbs), {
    id: 'mm-canvas-cards-reuse-design-tokens',
    note: '色值 token 来源（design/ui-prototype/design-tokens.json）',
  }));

  return {
    domain: 'cards',
    dir,
    title: '卡片翻面程序时间轴与四状态视觉',
    description: '520ms easeInOutCubic 程序翻面（|cos| 横缩 + 中点恰一次换面）+ candidate/precise/matched/mismatch 四状态语义覆盖层；不制作整套翻牌序列帧。',
    schema: m.meta.kind,
    manifest: { file: `${dir}/manifest.json`, sha256: sha256File(mAbs) },
    productionWriteback: false,
    productionWritebackEvidence: 'manifest.meta.productionWriteback === false',
    generator,
    assets,
    reusedSources,
    ids,
    timeline: {
      module: `${dir}/motion.js`,
      reducedMotion: m.reducedMotion.flip,
      entries: timelineEntries,
    },
    staticTerminal: {
      files: [`${dir}/proof.svg`],
      via: 'reducedMotion 翻面立即换面 + 四状态静态终值（形状/图形/文字三维度传达语义）',
    },
    preview: {
      entry: `${dir}/preview.html`,
      files: ['preview.html', 'preview.js', 'preview-data.js', 'motion.js'].map((f) => `${dir}/${f}`),
    },
  };
}

function collectHints() {
  const dir = 'hints';
  const mAbs = path.resolve(ROOT, dir, 'manifest.json');
  const m = readJson(mAbs);

  const genRel = `${dir}/${m.generator}`;
  const generator = {
    file: toPosix(genRel),
    sha256: sha256File(mustExist(resolveRoot(genRel), 'hints 生成器')),
    declared: true,
  };
  if (generator.sha256 !== m.generator_sha256) {
    fail(`hints generator SHA 不一致: 声明=${m.generator_sha256} 实测=${generator.sha256}`);
  }

  // 时间轴：require path-motion.js 读常量真值，与 manifest.timeline 交叉锁定。
  const PathMotion = cjsRequire(resolveRoot(`${dir}/path-motion.js`));
  const phaseEasing = { casting: 'easeInOutQuad', active: 'easeOutCubic', resolve: 'easeOutCubic' };
  const phaseMs = {
    casting: PathMotion.HINT_CASTING_MS,
    active: PathMotion.HINT_ACTIVE_MS,
    resolve: PathMotion.HINT_RESOLVE_MS,
  };
  if (PathMotion.HINT_DURATION_MS !== m.timeline.duration_ms
    || phaseMs.casting !== m.timeline.casting_ms
    || phaseMs.active !== m.timeline.active_ms
    || phaseMs.resolve !== m.timeline.resolve_ms) {
    fail('hints path-motion.js 常量与 manifest.timeline 不一致');
  }
  const timelineEntries = [
    checkTimelineEntry({
      id: 'mm-canvas-hints-timeline-total',
      scope: 'total',
      durationMs: PathMotion.HINT_DURATION_MS,
      easing: 'linear',
    }),
  ];
  for (const phase of PathMotion.HINT_PHASES) {
    timelineEntries.push(checkTimelineEntry({
      id: `mm-canvas-hints-timeline-phase-${phase}`,
      scope: `phase:${phase}`,
      durationMs: phaseMs[phase],
      easing: phaseEasing[phase],
    }));
  }

  const assets = [];
  const ids = ['mm-canvas-hints-atlas', 'mm-canvas-hints-timeline'];

  // 图集资产（PNG 尺寸与 manifest.atlas 交叉锁定）。
  assets.push(assetEntry(`${dir}/${m.atlas.file}`, {
    id: 'mm-canvas-hints-atlas-png',
    role: 'atlas-png',
    declaredSha256: m.assets[m.atlas.file].sha256,
    declaredBytes: m.assets[m.atlas.file].bytes,
    declaredWidth: m.atlas.width,
    declaredHeight: m.atlas.height,
  }));
  assets.push(assetEntry(`${dir}/${m.atlas.svg}`, {
    id: 'mm-canvas-hints-atlas-svg',
    role: 'atlas-svg',
    declaredSha256: m.assets[m.atlas.svg].sha256,
    declaredBytes: m.assets[m.atlas.svg].bytes,
  }));
  assets.push(assetEntry(`${dir}/${m.proof.file}`, {
    id: 'mm-canvas-hints-proof',
    role: 'proof',
    declaredSha256: m.assets[m.proof.file].sha256,
    declaredBytes: m.assets[m.proof.file].bytes,
  }));

  // 语义精灵 ID（候选叶印 / 脚印 / 八向箭头 / 精准双环 / 翼弧）。
  for (const [name, sprite] of Object.entries(m.atlas.sprites)) {
    ids.push(`mm-canvas-hints-sprite-${sanitizeIdSegment(name)}`);
    const cell = sprite.cell;
    if (!(cell.w > 0 && cell.h > 0)) fail(`hints sprite cell 非法: ${name}`);
  }

  // sources 里声明 SHA 的本地文件（path-motion.js / preview 三件套 / 测试 / README）。
  for (const [file, decl] of Object.entries(m.sources)) {
    const rel = `${dir}/${file}`;
    const role = file.endsWith('test.mjs') ? 'test' : (file === 'README.md' ? 'doc' : (file.startsWith('preview') ? 'preview' : 'motion'));
    assets.push(assetEntry(rel, {
      id: `mm-canvas-hints-src-${file.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`,
      role,
      declaredSha256: decl.sha256,
    }));
  }

  return {
    domain: 'hints',
    dir,
    title: '棋盘提示 · 路径/粒子时间轴与语义图集',
    description: 'casting 260ms → active 800ms → resolve 140ms 程序时间轴（藤蔓 reveal、沿线粒子、八向箭头与脚印、精准双环）；图集只承载静态语义帧，卡心留空。',
    schema: m.schema,
    manifest: { file: `${dir}/manifest.json`, sha256: sha256File(mAbs) },
    productionWriteback: false,
    productionWritebackEvidence: 'manifest.source_policy 零外部素材/零网络；产物全部位于 design 目录（audit 结构性验证无路径落入 miniprogram/）',
    generator,
    assets,
    reusedSources: [], // 程序化原创矢量几何；motion-assets/putong 仅几何复用，非文件级复用
    ids,
    timeline: {
      module: `${dir}/path-motion.js`,
      reducedMotion: m.terminal_semantics.reduced_motion,
      entries: timelineEntries,
    },
    staticTerminal: {
      files: [`${dir}/proof.svg`],
      via: 'terminal_semantics 三类静态语义帧（reducedMotion = t=duration 终态）',
    },
    preview: {
      entry: `${dir}/preview.html`,
      files: ['preview.html', 'preview.js', 'preview-data.js', 'path-motion.js'].map((f) => `${dir}/${f}`),
    },
  };
}

async function collectBackground() {
  const dir = 'background';
  const mAbs = path.resolve(ROOT, dir, 'manifest.json');
  const m = readJson(mAbs);

  const genRel = `${dir}/${m.meta.generator}`;
  const genAbs = mustExist(resolveRoot(genRel), 'background 生成器');
  const generator = {
    file: toPosix(genRel),
    sha256: sha256File(genAbs),
    declared: false, // background manifest 未声明生成器 SHA；根清单登记实测值
  };

  // 时间轴：import environment.js 读 LOOP_DEFS 真值，与 manifest.environment.loops 交叉锁定。
  const envUrl = new URL(`./${dir}/environment.js`, import.meta.url).href;
  const env = await import(envUrl);
  const loopsById = new Map(env.LOOP_DEFS.map((l) => [l.id, l]));
  for (const loop of m.environment.loops) {
    const live = loopsById.get(loop.id);
    if (!live) fail(`background loop 未见于 environment.js: ${loop.id}`);
    if (live.durationMs !== loop.durationMs || live.easing !== loop.easing) {
      fail(`background loop 与 environment.js 不一致: ${loop.id}`);
    }
  }
  if (env.ENVIRONMENT_SEED !== m.environment.seed) fail('background seed 与 environment.js 不一致');
  const timelineEntries = m.environment.loops.map((loop) => checkTimelineEntry({
    id: `mm-canvas-background-timeline-loop-${sanitizeIdSegment(loop.id)}`,
    scope: `loop:${loop.kind}`,
    durationMs: loop.durationMs,
    easing: loop.easing,
    loop: true,
  }));

  const assets = [];
  const ids = ['mm-canvas-background-atlas', 'mm-canvas-background-static'];

  assets.push(assetEntry(`${dir}/${m.atlas.image}`, {
    id: 'mm-canvas-background-atlas-png',
    role: 'atlas-png',
    declaredSha256: m.outputs.sha256[m.atlas.image],
    declaredWidth: m.atlas.width,
    declaredHeight: m.atlas.height,
  }));
  assets.push(assetEntry(`${dir}/${m.atlas.svg}`, {
    id: 'mm-canvas-background-atlas-svg',
    role: 'atlas-svg',
    declaredSha256: m.outputs.sha256[m.atlas.svg],
  }));
  assets.push(assetEntry(`${dir}/${m.static.image}`, {
    id: 'mm-canvas-background-static-png',
    role: 'static-png',
    declaredSha256: m.outputs.sha256[m.static.image],
    declaredWidth: m.static.viewport.width,
    declaredHeight: m.static.viewport.height,
  }));
  assets.push(assetEntry(`${dir}/${m.static.svg}`, {
    id: 'mm-canvas-background-static-svg',
    role: 'static-svg',
    declaredSha256: m.outputs.sha256[m.static.svg],
  }));
  assets.push(assetEntry(`${dir}/proof.svg`, {
    id: 'mm-canvas-background-proof',
    role: 'proof',
    declaredSha256: m.outputs.sha256['proof.svg'],
  }));

  // 分层与循环 ID。
  for (const layer of m.layers) ids.push(`mm-canvas-background-layer-${sanitizeIdSegment(layer.id)}`);
  for (const loop of m.environment.loops) ids.push(`mm-canvas-background-loop-${sanitizeIdSegment(loop.id)}`);

  // 预览与环境模块（实测 SHA 进根清单）。
  for (const f of ['preview.html', 'preview.js', 'preview-data.js', 'environment.js']) {
    assets.push(assetEntry(`${dir}/${f}`, {
      id: `mm-canvas-background-${f.replace(/\.([a-z]+)$/, '-$1')}`,
      role: f === 'environment.js' ? 'motion' : 'preview',
    }));
  }

  // 复用源：design tokens（色值）。
  const tokensAbs = path.resolve(ROOT, dir, m.meta.tokensSource);
  const reusedSources = [reusedEntry(tokensAbs, posixRel(MM_ROOT, tokensAbs), {
    id: 'mm-canvas-background-reuse-design-tokens',
    note: '天空渐变 token 来源（design/ui-prototype/design-tokens.json）',
  })];

  return {
    domain: 'background',
    dir,
    title: '浮岛动态背景 · 分层图集与环境纯计算',
    description: '8 层透明图集 + 云雾/光斑/漂浮叶固定种子纯计算运动（同 seed 同 timeMs 逐字段一致）；安全区纪律 + reducedMotion 静态合成；无整张 GIF。',
    schema: 'memory-match.background.v1',
    manifest: { file: `${dir}/manifest.json`, sha256: sha256File(mAbs) },
    productionWriteback: false,
    productionWritebackEvidence: 'manifest.meta.gifPolicy 禁 GIF、纯计算运动；产物全部位于 design 目录（audit 结构性验证无路径落入 miniprogram/）',
    generator,
    assets,
    reusedSources,
    ids,
    timeline: {
      module: `${dir}/environment.js`,
      reducedMotion: m.environment.reducedMotion,
      entries: timelineEntries,
    },
    staticTerminal: {
      files: [`${dir}/static.png`, `${dir}/static.svg`, `${dir}/proof.svg`],
      via: 'reducedMotion t=0 静态合成（static.png / static.svg）+ proof.svg 分层爆炸图',
    },
    preview: {
      entry: `${dir}/preview.html`,
      files: ['preview.html', 'preview.js', 'preview-data.js', 'environment.js'].map((f) => `${dir}/${f}`),
    },
  };
}

// ---------------------------------------------------------------------------
// 总预览 UI 元数据（导航/能力清单；随 index.html 与 preview-data.js 一起生成）。
// ---------------------------------------------------------------------------

const DOMAIN_NAV = {
  'pet-rig': '① PetRig 三宠',
  cards: '② 卡片翻面',
  hints: '③ 棋盘提示',
  background: '④ 动态背景',
};

const DOMAIN_CAPS = {
  'pet-rig': [
    '选择三宠 × idle/casting/active/resolve 四相位',
    '播放/暂停 · 跳到终态 · 拖动毫秒时间轴',
    'pivot/anchor 与 bounds/zIndex 可视化',
    'reducedMotion 静态终态（响应系统减少动态设置）',
    '查看当前 atlas 与逐部件 role/pivot/zIndex',
  ],
  cards: [
    '播放/暂停 · 复位 · 中点前一帧/换面帧',
    '拖动 0–520ms 时间轴',
    '切换 15 水果（复用原图）',
    '切换 candidate/precise/matched/mismatch 四状态',
    '翻面方向 back↔front 对照',
    '减少动态 reducedMotion 版',
  ],
  hints: [
    '三类提示场景（候选藤蔓/方向脚印/精准双环）',
    '播放/暂停 · 拖动 0–1200ms 时间轴',
    '显式输入参数（candidateIds/方向+脚印数/revealedIds）',
    '卡心留空与静态语义帧对照',
    '减少动态 reducedMotion 终态',
  ],
  background: [
    'play/pause · speed · time 拖动',
    'safe-zone-overlay 安全区叠加',
    'reducedMotion 静态合成',
    'dynamic-vs-static 动静对照',
    '390×844 / 320×568 双视口',
  ],
};

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 生成 index.html（file:// 可开：无 fetch/ES module/CDN；数据与脚本全同目录）。 */
function renderIndex(domainRecords) {
  const sections = domainRecords.map((d) => {
    const caps = DOMAIN_CAPS[d.domain].map((c) => `<li>${escapeHtml(c)}</li>`).join('');
    return [
      `  <section id="tab-${d.domain}" class="tab">`,
      `    <div class="dom-head">`,
      `      <h2>${escapeHtml(DOMAIN_NAV[d.domain])} · ${escapeHtml(d.title)}</h2>`,
      `      <span class="sub">${escapeHtml(d.description)}</span>`,
      `      <a class="open-link" href="${d.preview.entry}" target="_blank" rel="noopener">直接打开 ${escapeHtml(d.domain)} 交互预览 ↗</a>`,
      `    </div>`,
      `    <div class="frame-wrap"><iframe src="${d.preview.entry}" title="${escapeHtml(d.domain)} 真实交互预览（嵌入 ${d.preview.entry}）"></iframe></div>`,
      `    <ul class="caps">${caps}</ul>`,
      `  </section>`,
    ].join('\n');
  }).join('\n');

  const navButtons = ['overview', ...DOMAIN_ORDER]
    .map((key) => {
      const label = key === 'overview' ? '总览' : DOMAIN_NAV[key];
      const cls = key === 'overview' ? ' on' : '';
      return `  <button data-tab="${key}"${cls}>${escapeHtml(label)}</button>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>记忆翻牌 · Canvas 动效资产总预览（LAB ONLY）</title>
<style>
:root{color-scheme:light;--ink:#2c3e44;--muted:#71807b;--line:#d9e3dd;--paper:#f3f7f5;--mint:#3f9c7f;--mintdark:#1d6a50}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:14px/1.6 "Microsoft YaHei","PingFang SC",system-ui,sans-serif}
header{background:#fff;border-bottom:1px solid var(--line);padding:20px 28px 16px}
.badges{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.badge{font-size:12px;font-weight:700;border-radius:999px;padding:4px 12px;border:1px solid}
.badge.lab{color:#8a4b16;border-color:#e3b98a;background:#fdf3e5}
.badge.nowrite{color:#7c3a2e;border-color:#dda69a;background:#fbeeea}
h1{font-size:22px;margin:0 0 6px}
header p{margin:0;color:var(--muted);font-size:12.5px}
nav{display:flex;gap:8px;flex-wrap:wrap;padding:12px 28px;background:#fff;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:5}
nav button{font:inherit;font-size:13.5px;padding:6px 16px;border-radius:999px;border:1px solid var(--line);background:#fff;color:var(--ink);cursor:pointer}
nav button.on{background:var(--mint);border-color:var(--mint);color:#fff;font-weight:700}
main{max-width:1280px;margin:0 auto;padding:20px 24px 48px}
section.tab{display:none}
section.tab.on{display:block}
h2{font-size:18px;margin:6px 0 10px}
.sub{color:var(--muted);font-size:12.5px}
.dom-head{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:baseline;margin:8px 0 14px}
.dom-head h2{margin:0}
.dom-head .sub{flex:1 1 340px}
.open-link{font-size:13px;font-weight:700;color:var(--mintdark);text-decoration:none;border:1px solid #b9dcc9;background:#eaf6f0;border-radius:8px;padding:6px 12px;white-space:nowrap}
.frame-wrap{background:#fff;border:1px solid var(--line);border-radius:14px;padding:10px}
.frame-wrap iframe{display:block;width:100%;height:860px;border:0;border-radius:8px;background:#fff}
ul.caps{margin:10px 0 0;padding:0;list-style:none;color:var(--muted);font-size:12.5px}
ul.caps li{display:inline-block;margin:2px 12px 2px 0}
ul.caps li::before{content:"·";margin-right:5px;color:var(--mint)}
.gate{margin-top:22px;background:#fff;border:1px solid #e3d5b0;border-left:5px solid #d9b64f;border-radius:12px;padding:14px 18px}
.gate h3{margin:0 0 6px;font-size:14.5px}
.gate p{margin:0;font-size:12.5px;color:var(--muted)}
footer{padding:18px 28px 26px;color:var(--muted);font-size:12px;border-top:1px solid var(--line);background:#fff}
footer p{margin:4px 0}
</style>
</head>
<body>
<header>
  <div class="badges">
    <span class="badge lab">LAB ONLY · 设计实验室（非生产资产）</span>
    <span class="badge nowrite">productionWriteback:false · 不回写生产</span>
  </div>
  <h1>记忆翻牌 · 四类 Canvas 动效资产总预览</h1>
  <p>pet-rig / cards / hints / background 四域聚合（build.mjs 确定性生成根 manifest.json 与 preview-data.js）· 本页 file:// 直接打开 · 每个分页嵌入该域真实交互 preview 并提供直接打开入口</p>
</header>
<nav id="nav">
${navButtons}
</nav>
<main>
  <section id="tab-overview" class="tab on">
    <h2>四域统一清单 · 总览</h2>
    <p class="sub">下表由 preview.js 从 preview-data.js（build.mjs 聚合产物）渲染；每域资产/复用源/ID 的 SHA 闭环由 audit.test.mjs 独立复核。本页零网络请求、零 GIF。</p>
    <div id="stats">（预览数据未加载：请先运行 node build.mjs 生成 preview-data.js）</div>
    <div class="gate">
      <h3>验收与生产门禁</h3>
      <p>LAB ONLY：本目录资产仅供设计侧看图验收，不得复制进 miniprogram 生产包。主窗口须实际查看各分页嵌入交互与 proof.svg；单测通过不代表动态表现验收通过。<strong>看图选定后另开生产卡</strong>接入生产（包体预算、微信 Canvas 能力与真机验收均由生产卡承接）；本卡与四域卡一律 productionWriteback:false。</p>
    </div>
  </section>
${sections}
</main>
<footer>
  <p>LAB ONLY · productionWriteback:false —— 本页与四域 preview 全部离线可开（file://，零网络、零 GIF、零生产写回）。</p>
  <p>生成：node apps/memory-match/design/canvas-assets/build.mjs（确定性：同输入逐字节一致）· 审计：node --test apps/memory-match/design/canvas-assets/audit.test.mjs</p>
</footer>
<script src="preview-data.js"></script>
<script src="preview.js"></script>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// 聚合与写出
// ---------------------------------------------------------------------------

const ID_PATTERN = /^mm-canvas-(pet-rig|cards|hints|background)-[a-z0-9]+(-[a-z0-9]+)*$/;

function assertNoProductionPath(absPath, label) {
  const segments = absPath.split(path.sep);
  if (segments.includes('miniprogram')) {
    fail(`${label} 指向生产目录 miniprogram/，违反 productionWriteback:false: ${absPath}`);
  }
}

/** dry-run 聚合：读取四域 manifest + 实测文件，返回全部输出物（不写盘）。 */
export async function buildAll() {
  const domainRecords = [
    collectPetRig(),
    collectCards(),
    collectHints(),
    await collectBackground(),
  ];
  if (JSON.stringify(domainRecords.map((d) => d.domain)) !== JSON.stringify(DOMAIN_ORDER)) {
    fail(`域顺序必须精确为 ${DOMAIN_ORDER.join('/')}`);
  }

  // 全局 ID 唯一 + 命名规范（mm-canvas-<domain>-<id>；含时间轴条目 ID）。
  const seen = new Map();
  for (const d of domainRecords) {
    const idEntries = [
      ...d.ids.map((id) => ({ id, kind: 'logical' })),
      ...d.assets.map((a) => ({ id: a.id, kind: 'asset' })),
      ...d.reusedSources.map((r) => ({ id: r.id, kind: 'reusedSource' })),
      ...d.timeline.entries.map((e) => ({ id: e.id, kind: 'timeline' })),
    ];
    for (const { id, kind } of idEntries) {
      if (!ID_PATTERN.test(id)) fail(`ID 命名不合规: ${id}`);
      if (seen.has(id)) fail(`ID 冲突: ${id}（${seen.get(id)} 与 ${d.domain}/${kind}）`);
      seen.set(id, d.domain);
    }
  }

  // 总预览引用存在性 + 生产写回结构性闸门。
  for (const d of domainRecords) {
    for (const f of [d.preview.entry, ...d.preview.files, ...d.staticTerminal.files]) {
      mustExist(resolveRoot(f), `总预览引用 ${f}`);
    }
    for (const f of d.preview.files) assertNoProductionPath(resolveRoot(f), '预览文件');
    for (const entry of d.reusedSources) assertNoProductionPath(resolveMm(entry.path), '复用源');
  }

  const rootManifest = {
    schema: 'memory-match.canvas-assets.v1',
    name: 'mm-canvas-assets-root',
    labOnly: true,
    productionWriteback: false,
    note: '四域（pet-rig/cards/hints/background）统一聚合清单。LAB ONLY：设计侧看图验收资产，看图选定后另开生产卡接入生产；不得复制进 miniprogram。',
    generatedBy: {
      file: 'build.mjs',
      sha256: sha256File(fileURLToPath(import.meta.url)),
    },
    namingConvention: 'mm-canvas-<domain>-<id>（domain ∈ pet-rig|cards|hints|background；资产/复用源/时间轴/状态/部件/分层 ID 全域唯一）',
    easingAllowlist: [...EASING_ALLOWLIST],
    domainsBase: '.',
    reusedSourcesBase: '../..',
    domains: domainRecords,
    overview: {
      entry: 'index.html',
      files: [
        'index.html', 'preview.js', 'preview-data.js',
        'manifest.json', 'README.md', 'build.mjs', 'audit.test.mjs',
      ],
      domainPreviews: domainRecords.map((d) => d.preview.entry),
    },
    totals: {
      domains: domainRecords.length,
      assets: domainRecords.reduce((n, d) => n + d.assets.length, 0),
      reusedSources: domainRecords.reduce((n, d) => n + d.reusedSources.length, 0),
      ids: seen.size,
    },
  };

  // 总预览根文件存在性（README / audit / 根脚本与本构建产物本身）。
  for (const f of rootManifest.overview.files) {
    mustExist(resolveRoot(f), `总预览根文件 ${f}`);
  }

  const previewData = {
    manifest: rootManifest,
    ui: {
      navLabels: DOMAIN_NAV,
      caps: DOMAIN_CAPS,
      badges: ['LAB ONLY · 设计实验室（非生产资产）', 'productionWriteback:false · 不回写生产'],
    },
  };

  return {
    manifest: rootManifest,
    previewDataJs: `window.MM_CANVAS_OVERVIEW = ${JSON.stringify(previewData, null, 2)};\n`,
    indexHtml: renderIndex(domainRecords),
  };
}

/** 写出三个生成物（manifest.json / preview-data.js / index.html）。 */
export async function writeOutputs() {
  const out = await buildAll();
  writeFileSync(resolveRoot('manifest.json'), `${JSON.stringify(out.manifest, null, 2)}\n`);
  writeFileSync(resolveRoot('preview-data.js'), out.previewDataJs);
  writeFileSync(resolveRoot('index.html'), out.indexHtml);
  return out;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const out = await writeOutputs();
  const t = out.manifest.totals;
  console.log(`[mm-canvas-build] 聚合完成：${t.domains} 域 / ${t.assets} 资产 / ${t.reusedSources} 复用源 / ${t.ids} 唯一 ID`);
  console.log(`[mm-canvas-build] manifest.json · preview-data.js · index.html 已写出（LAB ONLY, productionWriteback:false）`);
}

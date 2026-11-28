// 跨域根审计（design/canvas-assets 根 · 任务 task-mwq0m0ta-5）。
//
// 在四域各自测试之上做统一收口审计（只读，不改任何文件）：
//   1. 精确四域（pet-rig/cards/hints/background）与根 manifest 结构；
//   2. 全局 ID 唯一且符合 mm-canvas-<domain>-<id> 命名；
//   3. 所有本地资产 SHA/bytes/尺寸闭环（根清单 ↔ 磁盘实测 ↔ 域 manifest 声明）；
//   4. 复用源 sourcePath+SHA 闭环（pet-rig 母版 / cards 15 水果 / design tokens）；
//   5. 时间轴正时长 + 合法 easing（并与四域 motion 模块真值交叉锁定）；
//   6. 静态终态存在（每域 reducedMotion 终态 / 静态合成 / proof.svg）；
//   7. 无 GIF / 无网络资源 / 无生产写回（LAB ONLY / productionWriteback:false）；
//   8. 总预览引用闭环（index.html / preview-data.js / 域 preview 入口均存在）；
//   9. 构建可复现（build.mjs dry-run 复算与磁盘产物逐字节一致）。
//
// 硬性验收（根构建 + 四域测试 + 本审计连跑）：
//   node apps/memory-match/design/canvas-assets/build.mjs && \
//   node --test apps/memory-match/design/canvas-assets/pet-rig/pet-rig.test.mjs \
//     apps/memory-match/design/canvas-assets/cards/cards.test.mjs \
//     apps/memory-match/design/canvas-assets/hints/hints.test.mjs \
//     apps/memory-match/design/canvas-assets/background/background.test.mjs \
//     apps/memory-match/design/canvas-assets/audit.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url)); // .../design/canvas-assets
const MM_ROOT = path.resolve(ROOT, '..', '..'); // apps/memory-match（复用源基）
const cjsRequire = createRequire(import.meta.url);

const DOMAIN_ORDER = ['pet-rig', 'cards', 'hints', 'background'];
const ID_PATTERN = /^mm-canvas-(pet-rig|cards|hints|background)-[a-z0-9]+(-[a-z0-9]+)*$/;

const rootManifest = JSON.parse(readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
const domainManifests = {};
for (const d of DOMAIN_ORDER) {
  domainManifests[d] = JSON.parse(readFileSync(path.join(ROOT, d, 'manifest.json'), 'utf8'));
}

function sha256(abs) {
  const h = createHash('sha256');
  h.update(readFileSync(abs));
  return h.digest('hex');
}

function pngSize(abs) {
  const b = readFileSync(abs);
  assert.equal(b.readUInt32BE(0), 0x89504e47, `${abs} 不是 PNG`);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

/** 收集根 manifest 中全部 ID（逻辑 ID + 资产 + 复用源 + 时间轴条目）。 */
function collectAllIds() {
  const rows = [];
  for (const d of rootManifest.domains) {
    for (const id of d.ids) rows.push({ id, domain: d.domain, kind: 'logical' });
    for (const a of d.assets) rows.push({ id: a.id, domain: d.domain, kind: 'asset' });
    for (const r of d.reusedSources) rows.push({ id: r.id, domain: d.domain, kind: 'reusedSource' });
    for (const e of d.timeline.entries) rows.push({ id: e.id, domain: d.domain, kind: 'timeline' });
  }
  return rows;
}

test('根 manifest：精确四域（顺序固定）、LAB ONLY、无生产写回', () => {
  assert.equal(rootManifest.schema, 'memory-match.canvas-assets.v1');
  assert.equal(rootManifest.labOnly, true);
  assert.equal(rootManifest.productionWriteback, false);
  assert.deepEqual(rootManifest.domains.map((d) => d.domain), DOMAIN_ORDER);
  assert.equal(rootManifest.domains.length, 4);
  assert.ok(rootManifest.note.includes('LAB ONLY'));
  assert.ok(rootManifest.namingConvention.startsWith('mm-canvas-<domain>-<id>'));
  // totals 与明细一致
  assert.equal(rootManifest.totals.domains, 4);
  assert.equal(
    rootManifest.totals.assets,
    rootManifest.domains.reduce((n, d) => n + d.assets.length, 0),
  );
  assert.equal(
    rootManifest.totals.reusedSources,
    rootManifest.domains.reduce((n, d) => n + d.reusedSources.length, 0),
  );
  assert.equal(rootManifest.totals.ids, collectAllIds().length);
  // 每域均登记 productionWriteback:false 及其证据
  for (const d of rootManifest.domains) {
    assert.equal(d.productionWriteback, false, `${d.domain} productionWriteback`);
    assert.ok(d.productionWritebackEvidence.length > 0, `${d.domain} 缺写回证据说明`);
    assert.ok(d.generator.file.endsWith('generate.mjs'));
    assert.match(d.generator.sha256, /^[0-9a-f]{64}$/);
  }
});

test('四域目录与域测试文件齐备（验收命令可独立复跑）', () => {
  for (const d of DOMAIN_ORDER) {
    assert.ok(existsSync(path.join(ROOT, d, 'manifest.json')), `${d}/manifest.json`);
    assert.ok(existsSync(path.join(ROOT, d, 'generate.mjs')), `${d}/generate.mjs`);
    assert.ok(existsSync(path.join(ROOT, d, `${d}.test.mjs`)), `${d}/${d}.test.mjs`);
    assert.ok(existsSync(path.join(ROOT, d, 'preview.html')), `${d}/preview.html`);
  }
});

test('全局 ID 唯一且符合 mm-canvas-<domain>-<id> 命名', () => {
  const rows = collectAllIds();
  assert.ok(rows.length >= 100, `ID 总量异常: ${rows.length}`);
  const seen = new Map();
  for (const { id, domain, kind } of rows) {
    assert.match(id, ID_PATTERN, `ID 命名不合规: ${id}`);
    // 前缀域名必须与所属域一致
    assert.ok(id.startsWith(`mm-canvas-${domain}-`), `ID 域前缀不匹配: ${id} ∈ ${domain}/${kind}`);
    assert.ok(!seen.has(id), `ID 冲突: ${id}（${seen.get(id)} 与 ${domain}/${kind}）`);
    seen.set(id, domain);
  }
  // 域间无裸 ID 串扰：pet-rig 的部件/图集 ID 不出现在其他域
  const petPartIds = domainManifests['pet-rig'].pets['pu-tong'].parts.map((p) => `mm-canvas-pet-rig-pu-tong-${p.id}`);
  for (const id of petPartIds) assert.ok(seen.has(id), `缺少部件 ID: ${id}`);
});

test('本地资产 SHA/bytes/尺寸闭环（根清单 ↔ 磁盘实测 ↔ 域声明）', () => {
  let checked = 0;
  for (const d of rootManifest.domains) {
    for (const a of d.assets) {
      const abs = path.join(ROOT, a.file);
      assert.ok(existsSync(abs), `资产不存在: ${a.file}`);
      assert.equal(a.bytes, statSync(abs).size, `bytes 不一致: ${a.file}`);
      assert.equal(a.sha256, sha256(abs), `SHA 不一致: ${a.file}`);
      if (/\.png$/i.test(a.file)) {
        const { width, height } = pngSize(abs);
        assert.equal(a.width, width, `PNG 宽不一致: ${a.file}`);
        assert.equal(a.height, height, `PNG 高不一致: ${a.file}`);
      }
      checked += 1;
    }
  }
  assert.ok(checked >= 30, `资产闭环数量异常: ${checked}`);

  // 域 manifest 侧的声明值独立复核（不经根清单转述）：
  const pr = domainManifests['pet-rig'];
  for (const [file, decl] of Object.entries(pr.assets)) {
    assert.equal(decl.sha256, sha256(path.join(ROOT, 'pet-rig', file)), `pet-rig 声明 SHA 漂移: ${file}`);
  }
  for (const pet of Object.values(pr.pets)) {
    assert.equal(pet.atlas.sha256, sha256(path.join(ROOT, 'pet-rig', pet.atlas.file)));
    const size = pngSize(path.join(ROOT, 'pet-rig', pet.atlas.file));
    assert.equal(pet.atlas.width, size.width);
    assert.equal(pet.atlas.height, size.height);
  }
  assert.equal(pr.generator.sha256, sha256(path.join(ROOT, 'pet-rig', 'generate.mjs')));

  const ca = domainManifests.cards;
  assert.equal(ca.meta.generatorSha256, sha256(path.join(ROOT, 'cards', 'generate.mjs')));
  assert.equal(ca.meta.motionSha256, sha256(path.join(ROOT, 'cards', 'motion.js')));
  assert.equal(ca.cardBack.svg.sha256, sha256(path.join(ROOT, 'cards', 'card-back.svg')));
  assert.equal(ca.cardBack.png.sha256, sha256(path.join(ROOT, 'cards', 'card-back.png')));
  assert.equal(ca.proof.sha256, sha256(path.join(ROOT, 'cards', 'proof.svg')));
  assert.equal(ca.preview.data.sha256, sha256(path.join(ROOT, 'cards', 'preview-data.js')));

  const hi = domainManifests.hints;
  assert.equal(hi.generator_sha256, sha256(path.join(ROOT, 'hints', 'generate.mjs')));
  for (const [file, decl] of Object.entries(hi.assets)) {
    assert.equal(decl.sha256, sha256(path.join(ROOT, 'hints', file)), `hints 声明 SHA 漂移: ${file}`);
  }
  for (const [file, decl] of Object.entries(hi.sources)) {
    assert.equal(decl.sha256, sha256(path.join(ROOT, 'hints', file)), `hints sources SHA 漂移: ${file}`);
  }

  const bg = domainManifests.background;
  for (const [file, shaVal] of Object.entries(bg.outputs.sha256)) {
    assert.equal(shaVal, sha256(path.join(ROOT, 'background', file)), `background 声明 SHA 漂移: ${file}`);
  }
  // 已验收三主题手作 proof 是生成链输入，不允许旧 environment 输出覆盖。
  assert.equal(bg.proof.source, 'hand-authored');
  assert.equal(bg.proof.bytes, statSync(path.join(ROOT, 'background/proof.svg')).size);
  assert.equal(bg.outputs.sha256['proof.svg'], sha256(path.join(ROOT, 'background/proof.svg')));
  assert.ok(bg.proof.contains.includes('薄荷林地') && bg.proof.contains.includes('星夜营地'));
  assert.equal(
    rootManifest.domains.find((d) => d.domain === 'background').generator.sha256,
    sha256(path.join(ROOT, 'background', 'generate.mjs')),
  );
});

test('复用源 sourcePath+SHA 闭环（pet-rig 母版 / cards 15 水果 / tokens）', () => {
  for (const d of rootManifest.domains) {
    for (const r of d.reusedSources) {
      const abs = path.join(MM_ROOT, r.path);
      assert.ok(existsSync(abs), `复用源不存在: ${r.path}`);
      assert.equal(r.sha256, sha256(abs), `复用源 SHA 不一致: ${r.path}`);
      // 复用源必须在 design 侧，禁止指向生产 miniprogram/
      const segs = abs.split(path.sep);
      assert.ok(!segs.includes('miniprogram'), `复用源指向生产目录: ${r.path}`);
      assert.ok(segs.includes('design'), `复用源不在 design 侧: ${r.path}`);
    }
  }

  // pet-rig：逐部件 origin.file + origin.sha256 实测闭环
  const pr = domainManifests['pet-rig'];
  for (const pet of Object.values(pr.pets)) {
    for (const part of pet.parts) {
      const abs = path.join(MM_ROOT, part.origin.file);
      assert.ok(existsSync(abs), `pet-rig 部件源不存在: ${part.origin.file}`);
      assert.equal(part.origin.sha256, sha256(abs), `pet-rig 部件源 SHA 漂移: ${pet.partsSvg}#${part.id}`);
    }
  }

  // cards：15 水果无增删、零修改（逐文件 SHA）
  const ca = domainManifests.cards;
  const fruitsDir = path.join(ROOT, 'cards', ca.cardFront.fruits.dir);
  for (const name of ca.cardFront.fruits.files) {
    const abs = path.join(fruitsDir, `${name}.svg`);
    assert.ok(existsSync(abs), `水果缺失: ${name}.svg`);
    assert.equal(ca.cardFront.fruits.sha256[name], sha256(abs), `水果 SHA 漂移: ${name}.svg`);
  }
  assert.equal(ca.cardFront.fruits.count, 15);
  assert.equal(ca.cardFront.fruits.files.length, 15);
  // tokens 两个域均闭环
  for (const [d, rel] of [['cards', ca.tokens.source], ['background', domainManifests.background.meta.tokensSource]]) {
    const abs = path.join(ROOT, d, rel);
    assert.ok(existsSync(abs), `design tokens 缺失（${d}）`);
  }
});

test('时间轴：正时长 + 合法 easing（与四域 motion 模块真值交叉）', async () => {
  const allowlist = new Set(rootManifest.easingAllowlist);
  const byDomain = new Map(rootManifest.domains.map((d) => [d.domain, d]));
  let positive = 0;
  for (const d of rootManifest.domains) {
    assert.ok(d.timeline.entries.length > 0, `${d.domain} 无时间轴条目`);
    for (const e of d.timeline.entries) {
      assert.ok(Number.isFinite(e.durationMs), `${e.id} durationMs 非数值`);
      if (e.reduced) {
        assert.ok(e.durationMs >= 0, `${e.id} reducedMotion 时长为负`);
      } else {
        assert.ok(e.durationMs > 0, `${e.id} 时长非正`);
        positive += 1;
      }
      if (e.easing != null) {
        assert.ok(allowlist.has(e.easing), `非法 easing: ${e.id} → ${e.easing}`);
      }
    }
  }
  assert.ok(positive >= 10, `正向时间轴条目数量异常: ${positive}`);

  // pet-rig：PHASES 真值交叉
  const PetRigMotion = cjsRequire(path.join(ROOT, 'pet-rig', 'motion.js'));
  const prEntry = (id) => byDomain.get('pet-rig').timeline.entries.find((e) => e.id === id);
  for (const [phase, spec] of Object.entries(PetRigMotion.PHASES)) {
    const e = prEntry(`mm-canvas-pet-rig-timeline-phase-${phase}`);
    assert.ok(e, `缺少 pet-rig 相位条目: ${phase}`);
    assert.equal(e.durationMs, spec.durationMs);
    assert.equal(e.easing, spec.easing);
    assert.equal(e.loop, Boolean(spec.loop));
  }
  assert.deepEqual(PetRigMotion.PHASES.idle, { durationMs: 2400, loop: true, easing: 'sineInOut' });

  // cards：FLIP 真值交叉
  const CardMotion = cjsRequire(path.join(ROOT, 'cards', 'motion.js'));
  const flip = byDomain.get('cards').timeline.entries.find((e) => e.id === 'mm-canvas-cards-timeline-flip');
  assert.equal(flip.durationMs, CardMotion.FLIP.durationMs);
  assert.equal(flip.easing, CardMotion.FLIP.easing);
  assert.equal(flip.durationMs, 520);
  const flipReduced = byDomain.get('cards').timeline.entries.find((e) => e.id === 'mm-canvas-cards-timeline-flip-reduced');
  assert.equal(flipReduced.durationMs, CardMotion.FLIP.reducedMotion.durationMs);
  assert.equal(flipReduced.reduced, true);
  for (const stateKey of Object.keys(domainManifests.cards.states)) {
    const e = byDomain.get('cards').timeline.entries.find((x) => x.id === `mm-canvas-cards-timeline-state-${stateKey}`);
    assert.ok(e, `缺少 cards 状态时间轴: ${stateKey}`);
    assert.ok(e.durationMs > 0);
  }

  // hints：常量真值交叉
  const PathMotion = cjsRequire(path.join(ROOT, 'hints', 'path-motion.js'));
  const hiTotal = byDomain.get('hints').timeline.entries.find((e) => e.id === 'mm-canvas-hints-timeline-total');
  assert.equal(hiTotal.durationMs, PathMotion.HINT_DURATION_MS);
  assert.equal(hiTotal.durationMs, domainManifests.hints.timeline.duration_ms);
  for (const phase of PathMotion.HINT_PHASES) {
    const e = byDomain.get('hints').timeline.entries.find((x) => x.id === `mm-canvas-hints-timeline-phase-${phase}`);
    assert.ok(e, `缺少 hints 相位条目: ${phase}`);
    assert.ok(e.durationMs > 0);
  }

  // background：environment.js LOOP_DEFS 真值交叉
  const envUrl = new URL('./background/environment.js', import.meta.url).href;
  const env = await import(envUrl);
  for (const loop of env.LOOP_DEFS) {
    const e = byDomain.get('background').timeline.entries
      .find((x) => x.id === `mm-canvas-background-timeline-loop-${loop.id}`);
    assert.ok(e, `缺少 background 循环条目: ${loop.id}`);
    assert.equal(e.durationMs, loop.durationMs);
    assert.equal(e.easing, loop.easing);
    assert.equal(e.easing, 'easeInOutSine');
  }
});

test('静态终态存在（每域 reducedMotion 终态 / 静态合成 / proof）', () => {
  for (const d of rootManifest.domains) {
    assert.ok(d.staticTerminal.files.length > 0, `${d.domain} 无静态终态文件`);
    assert.ok(d.staticTerminal.via.length > 0, `${d.domain} 缺静态终态说明`);
    for (const f of d.staticTerminal.files) {
      const abs = path.join(ROOT, f);
      assert.ok(existsSync(abs), `静态终态缺失: ${f}`);
      assert.ok(statSync(abs).size > 0, `静态终态为空: ${f}`);
    }
    // reducedMotion 说明必须登记
    assert.ok(String(d.timeline.reducedMotion).length > 0, `${d.domain} 缺 reducedMotion 说明`);
  }
  // background 必须有静态合成双格式（静态版背景）
  assert.ok(existsSync(path.join(ROOT, 'background', 'static.png')));
  assert.ok(existsSync(path.join(ROOT, 'background', 'static.svg')));
});

test('无 GIF / 无网络资源 / 无生产写回', () => {
  // 1) 根四个生成物 + 被嵌入的四域 preview.html：零 http(s)、零 .gif
  const scanFiles = [
    'index.html', 'preview.js', 'preview-data.js', 'manifest.json',
    ...DOMAIN_ORDER.map((d) => `${d}/preview.html`),
  ];
  for (const f of scanFiles) {
    const abs = path.join(ROOT, f);
    assert.ok(existsSync(abs), `待扫描文件缺失: ${f}`);
    const text = readFileSync(abs, 'utf8');
    assert.doesNotMatch(text, /https?:\/\//i, `${f} 含网络资源引用`);
    assert.doesNotMatch(text, /\.gif\b/i, `${f} 含 GIF 引用`);
  }
  // 2) 四域 manifest 同样零 GIF
  for (const d of DOMAIN_ORDER) {
    const text = readFileSync(path.join(ROOT, d, 'manifest.json'), 'utf8');
    assert.doesNotMatch(text, /\.gif\b/i, `${d}/manifest.json 含 GIF 引用`);
  }
  // 3) 生产写回标志位
  assert.equal(rootManifest.productionWriteback, false);
  assert.equal(rootManifest.labOnly, true);
  assert.equal(domainManifests['pet-rig'].labOnly, true);
  assert.equal(domainManifests.cards.meta.productionWriteback, false);
  // 4) 结构性闸门：根清单引用的任何文件都不得落入 miniprogram/
  for (const d of rootManifest.domains) {
    for (const a of d.assets) {
      assert.ok(!a.file.split('/').includes('miniprogram'), `资产落入生产目录: ${a.file}`);
    }
    for (const r of d.reusedSources) {
      assert.ok(!r.path.split('/').includes('miniprogram'), `复用源落入生产目录: ${r.path}`);
    }
    for (const f of [...d.preview.files, d.preview.entry, ...d.staticTerminal.files]) {
      assert.ok(!f.split('/').includes('miniprogram'), `预览/终态落入生产目录: ${f}`);
    }
  }
});

test('总预览引用闭环（index.html 引用 / 域 preview 入口 / 根文件）', () => {
  const indexHtml = readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  // index.html 里全部本地 src/href 引用存在
  const refs = [...indexHtml.matchAll(/(?:src|href)="([^"]+)"/g)].map((mm) => mm[1])
    .filter((u) => !u.startsWith('#') && !/^https?:/i.test(u));
  assert.ok(refs.length >= 8, `index.html 引用数量异常: ${refs.length}`);
  for (const ref of refs) {
    assert.ok(existsSync(path.join(ROOT, ref)), `index.html 引用不存在: ${ref}`);
  }

  // 每域：iframe 嵌入 + 直接打开入口（双入口）
  for (const d of DOMAIN_ORDER) {
    assert.ok(indexHtml.includes(`iframe src="${d}/preview.html"`), `缺 iframe 嵌入: ${d}`);
    assert.ok(indexHtml.includes(`href="${d}/preview.html"`), `缺直接打开入口: ${d}`);
  }
  // 根脚本顺序：preview-data.js 先于 preview.js
  const dataIdx = indexHtml.indexOf('src="preview-data.js"');
  const jsIdx = indexHtml.indexOf('src="preview.js"');
  assert.ok(dataIdx >= 0 && jsIdx > dataIdx, '总预览脚本加载顺序错误');

  // 根 manifest 登记的总预览文件全部存在
  for (const f of rootManifest.overview.files) {
    assert.ok(existsSync(path.join(ROOT, f)), `根 overview 文件缺失: ${f}`);
  }
  // 域 preview 入口与其依赖文件全部存在
  for (const d of rootManifest.domains) {
    assert.ok(existsSync(path.join(ROOT, d.preview.entry)), `域 preview 入口缺失: ${d.preview.entry}`);
    for (const f of d.preview.files) {
      assert.ok(existsSync(path.join(ROOT, f)), `域 preview 依赖缺失: ${f}`);
    }
  }

  // preview-data.js 内嵌数据覆盖四域 preview 入口
  const previewData = readFileSync(path.join(ROOT, 'preview-data.js'), 'utf8');
  assert.ok(previewData.startsWith('window.MM_CANVAS_OVERVIEW ='));
  for (const entry of rootManifest.overview.domainPreviews) {
    assert.ok(previewData.includes(entry), `preview-data.js 缺域入口: ${entry}`);
  }
});

test('总预览页醒目标识：LAB ONLY / productionWriteback:false', () => {
  const indexHtml = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('LAB ONLY'), '缺 LAB ONLY 标识');
  assert.ok(indexHtml.includes('productionWriteback:false'), '缺 productionWriteback:false 标识');
  // 首屏 badges 与页脚均出现（醒目）
  assert.ok(indexHtml.includes('badge lab'));
  assert.ok(indexHtml.includes('badge nowrite'));
  // 门禁文案：看图选定后另开生产卡
  assert.ok(indexHtml.includes('看图选定后另开生产卡'), '缺生产门禁文案');
});

test('构建可复现：dry-run 复算与磁盘产物逐字节一致', async () => {
  const buildUrl = new URL('./build.mjs', import.meta.url).href;
  const build = await import(buildUrl);
  const out = await build.buildAll();
  assert.equal(
    `${JSON.stringify(out.manifest, null, 2)}\n`,
    readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'),
    'manifest.json 与 dry-run 复算不一致',
  );
  assert.equal(
    out.previewDataJs,
    readFileSync(path.join(ROOT, 'preview-data.js'), 'utf8'),
    'preview-data.js 与 dry-run 复算不一致',
  );
  assert.equal(
    out.indexHtml,
    readFileSync(path.join(ROOT, 'index.html'), 'utf8'),
    'index.html 与 dry-run 复算不一致',
  );
});

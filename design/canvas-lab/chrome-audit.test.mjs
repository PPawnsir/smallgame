import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  ASSET_DOMAINS, DEFAULT_ASSET_CONFIG, validateCanvasAssetManifest,
} from './asset-preview.mjs';
import {
  auditAssetsOnDisk, inlineOriginalPreview, renderOfflineIndex,
} from './chrome-audit.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const readJson = (name) => JSON.parse(readFileSync(path.join(root, name), 'utf8'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('四域资产磁盘闭环：36 资产/23 复用源/162 ID，90 个引用逐一 SHA/bytes 核验', () => {
  const result = auditAssetsOnDisk();
  assert.deepEqual(result.summary, {
    schema: 'memory-match.canvas-lab.asset-preview.v1',
    domains: ['pet-rig', 'cards', 'hints', 'background'],
    assets: 36, reusedSources: 23, ids: 162, verifiedFiles: 90,
  });
  assert.equal(result.manifest.labOnly, true);
  assert.equal(result.manifest.productionWriteback, false);
});

test('资产未交付/manifest 不完整明确 blocked，禁止静默占位', () => {
  const manifest = auditAssetsOnDisk().manifest;
  const broken = structuredClone(manifest);
  delete broken.domains[0].assets[0].sha256;
  assert.throws(() => validateCanvasAssetManifest(broken), (error) => {
    assert.equal(error.code, 'ASSET_INTEGRATION_BLOCKED');
    assert.match(error.message, /SHA 不完整/);
    return true;
  });
  const missing = structuredClone(manifest);
  missing.domains.pop();
  assert.throws(() => validateCanvasAssetManifest(missing), /ASSET_INTEGRATION_BLOCKED/);
});

test('四区 srcdoc 逐字整合原 preview 脚本/生成器数据，零外链脚本与 HTTP 资源', () => {
  const { manifest } = auditAssetsOnDisk();
  for (const domain of ASSET_DOMAINS) {
    const html = inlineOriginalPreview(manifest, domain);
    assert.match(html, /data-original-source="preview\.js"/);
    assert.doesNotMatch(html, /<script\s+src=/i);
    assert.doesNotMatch(html, /(?:src|href)=["']https?:/i);
    assert.match(html, /data-integration-only/);
    const original = readFileSync(path.join(root, '../canvas-assets', domain, 'preview.js'), 'utf8');
    assert.ok(html.includes(original.slice(0, 120)), `${domain} 未保留原 preview.js`);
  }
});

test('生成版 index 为 file:// classic 单文件：真实 runtime/图片/音频/四域 bundle/PetRig 资产全内嵌', () => {
  const { manifest } = auditAssetsOnDisk();
  const bundles = Object.fromEntries(ASSET_DOMAINS.map((domain) => [domain, inlineOriginalPreview(manifest, domain)]));
  const html = renderOfflineIndex({
    runtimeSource: 'window.CanvasLabProduction={};', images: { '/a.png': 'data:image/png;base64,AA==' },
    audio: { 'ui-tap': 'data:audio/mpeg;base64,AA==' }, manifest, bundles,
    petRig: {
      manifest: { schema: 'memory-match.pet-rig.v1', pets: {} },
      atlases: { 'pu-tong': 'data:image/png;base64,AA==' },
      motionSource: '(function(root){root.PetRigMotion={PHASES:{}};}(this));',
    },
  });
  assert.doesNotMatch(html, /<script\s+src=/i);
  assert.doesNotMatch(html, /<script\s+type="module"/i);
  assert.doesNotMatch(html, /(?:src|href)=["']https?:/i);
  assert.match(html, /CanvasLabModules/);
  assert.match(html, /CanvasAssetPreviewBundles/);
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /浏览器 OK 后由用户决定是否迁移，未实装小程序/);
  // PetRig 真实资产内嵌：manifest+atlas JSON payload 与 motion.js classic script，
  // 引导层装配 window.CanvasLabPetRig（manifest/atlases/motion）。
  assert.match(html, /id="canvas-lab-pet-rig"/, '生成页须内嵌 PetRig JSON payload');
  assert.match(html, /data-pet-rig-motion/, '生成页须内嵌 motion.js 源码');
  assert.match(html, /PetRigMotion/, 'motion.js 注入 window.PetRigMotion');
  assert.match(html, /window\.CanvasLabPetRig=/, '引导层须装配 CanvasLabPetRig');
  // 帧时钟（源码级）：app.mjs frameForState 用 frameNow()（win.performance.now
  // 与 RAF 同钟）；生成层零字符串补丁，仅源锚点守卫断言。PetRig 部件采样共享
  // 同一时间戳（棋盘特效/音频/部件同钟）。
  assert.match(html, /const timestamp = frameNow\(\);/, '生成页须携带源码级帧时钟，翻面动画才能按 520ms 播放');
  assert.doesNotMatch(html, /timestamp:\s*0,/, '生成页不得残留常量 0 帧时间戳');
  assert.doesNotMatch(html, /timestamp:\s*now\(\),/, '生成页不得依赖生成层字符串补丁');
  // 动画可观察性：状态横幅 + 慢放翻牌演示按钮随外壳内嵌（默认自由演示）。
  assert.match(html, /id="motion-status"/, '生成页须内嵌动画状态横幅');
  assert.match(html, /id="button-slow-flip-demo"/, '生成页须内嵌慢放翻牌演示按钮');
  assert.match(html, /id="tab-game"[\s\S]*id="tab-details"[\s\S]*id="tab-background"/, '生成页须内嵌三一级 Tab');
  assert.match(html, /data-integration-raf/, '原始 preview 必须携带 RAF 生命周期探针');
  assert.match(html, /data-integration-controls/, '原始 preview 必须携带统一时间轴控制');
  assert.match(html, /reducedBackup/, 'reducedMotion 对照后必须恢复进入前的时间轴/播放状态');
  assert.match(html, /ambientMotion: overrides\.ambientMotion \?\? state\.ambientMotion/, 'scene/ambientMotion 必须真实入帧');
  // 棋盘提示三宠联动大预览：面板标记 + 模块进 CanvasLabModules 微加载器。
  assert.match(html, /id="hint-choreography"/, '生成页须内嵌三宠联动预览面板');
  assert.match(html, /id="hint-chore-canvas"/, '生成页须内嵌联动预览画布');
  assert.match(html, /id="hint-pet-switcher"/, '生成页须内嵌三宠切换组');
  assert.match(html, /choreography-preview\.mjs/, '联动预览模块必须进入 CanvasLabModules');
  assert.match(html, /direction-lab\.mjs/, '真假足迹机制模块必须进入 CanvasLabModules');
  assert.match(html, /id="direction-lab-banner"/, '生成页须内嵌真假足迹横幅');
  assert.match(html, /id="hint-chore-direction"/, '生成页须内嵌预览真假足迹参数行');
  assert.match(html, /三宠联动预览/, '二级 Tab 与面板文案须标识联动升级');
});

test('真实 Chrome 机读证据：完整链/三宠/双失败/双跑/性能/零外联全部通过', () => {
  const report = readJson('chrome-audit.json');
  assert.equal(report.schema, 'memory-match.canvas-lab.chrome-audit.v1');
  assert.equal(report.status, 'passed');
  assert.equal(report.ok, true);
  assert.equal(report.labOnly, true);
  assert.equal(report.productionWriteback, false);
  assert.equal(report.miniprogramImplemented, false);
  assert.equal(report.migration.userDecisionRequired, true);
  assert.match(report.fileUrl, /^file:\/\//);
  assert.equal(report.browser.httpServer, false);
  assert.equal(report.browser.autoplayPolicyOverride, false);
  assert.equal(report.seed, DEFAULT_ASSET_CONFIG.seed);
  assert.equal(report.completeFlow.firstWin.status, 'won');
  assert.equal(report.completeFlow.firstWin.progress.unlockedLevel, 2);
  assert.equal(report.completeFlow.firstWin.roundReward.awardedFragments, 40);
  assert.deepEqual(report.skills.map((entry) => entry.effectKind), ['candidates', 'direction', 'reveal']);
  assert.ok(report.skills.every((entry) => entry.casting && entry.active && entry.resolved));
  assert.deepEqual(new Set([report.failures.moves.failureReason, report.failures.time.failureReason]),
    new Set(['moves', 'time']));
  assert.equal(report.replay.fingerprintRun1, report.replay.fingerprintRun2);
  assert.equal(report.replay.identical, true);
  assert.equal(report.replay.status, 'won');
  assert.equal(report.lifecycle.backgroundCancelled, true);
  assert.equal(report.lifecycle.restartNoOldRaf, true);
  assert.ok(report.performance.samples >= report.performance.thresholds.minimumSamples);
  assert.ok(report.performance.p95Ms <= report.performance.thresholds.p95Ms);
  assert.ok(report.performance.maxMs <= report.performance.thresholds.maxMs);
  assert.deepEqual(report.resourceFailures, []);
  assert.deepEqual(report.pageExceptions, []);
  assert.equal(report.network.external, 0);
  assert.ok(report.network.lifecycleDocumentAborts >= 1, '按需卸载 srcdoc 的 Document 导航取消须单列留痕');
  assert.ok(report.lifecycleDocumentAborts.every((entry) => entry.type === 'Document' && entry.canceled === true));
  // 完整关卡/三宠/翻面/双失败/双跑保留，三Tab、场景与共鸣新增独立检查。
  assert.ok(report.checks.length >= 25, `检查数不足（实际 ${report.checks.length}）`);
  assert.ok(report.checks.every((entry) => entry.ok === true));
});

test('13 条生产音频均有真实 play/前进证据，且 Chrome 解码时长有效', () => {
  const report = readJson('chrome-audit.json');
  const playback = Object.values(report.audio.playback);
  assert.equal(playback.length, 13);
  assert.equal(new Set(playback.map((entry) => entry.id)).size, 13);
  for (const row of playback) {
    assert.ok(row.playCalls >= 1, `${row.id} playCalls`);
    assert.equal(row.playRejected, 0, `${row.id} playRejected`);
    assert.equal(row.errors, 0, `${row.id} errors`);
    assert.equal(row.srcEmbedded, true, `${row.id} srcEmbedded`);
    assert.ok(row.maxCurrentTime > 0 || row.ended > 0, `${row.id} 未播放前进`);
    assert.ok(row.readyStateMax >= 2, `${row.id} readyState`);
  }
  assert.equal(report.audio.decode.length, 13);
  for (const row of report.audio.decode) {
    assert.ok(row.duration > 0);
    assert.ok(row.channels >= 1);
    assert.ok(row.sampleRate > 0);
  }
  assert.match(report.audio.claimScope, /不冒充人工听感验收/);
});

test('四张真实 Chrome 多时刻合成 PNG：两宠聚焦、三宠卡片联动、三宠棋盘提示联动与真假足迹原型，尺寸/字节/SHA一致', () => {
  const report = readJson('chrome-audit.json');
  const expected = new Set(['canvas-lab-pet-rig-polish-1440x900.png', 'canvas-lab-card-choreography-1440x900.png', 'canvas-lab-hint-choreography-1440x900.png', 'canvas-lab-direction-prototype-1440x900.png']);
  assert.equal(report.screenshots.length, 4);
  const hashes = new Set();
  for (const entry of report.screenshots) {
    assert.ok(expected.has(entry.file), `额外截图 ${entry.file}`);
    assert.equal(entry.width, 1440);
    assert.ok(entry.height > 2000, `${entry.file} 多时刻合成高度异常`);
    const bytes = readFileSync(path.join(root, entry.file));
    assert.equal(bytes.length, entry.bytes);
    assert.equal(sha256(bytes), entry.sha256);
    assert.equal(bytes.subarray(1, 4).toString('ascii'), 'PNG');
    assert.equal(bytes.readUInt32BE(16), entry.width);
    assert.equal(bytes.readUInt32BE(20), entry.height);
    assert.ok(bytes.length > 5000, `${entry.file} 疑似空图`);
    assert.match(entry.composition, /Page\.captureScreenshot/);
    hashes.add(entry.sha256);
  }
  assert.equal(hashes.size, 4, '四张合成图不得同字节复用');
  assert.deepEqual(report.choreography.rigComposite.panels, ['dou-hao-wei', 'tuan-yi-zai']);
  assert.deepEqual(report.choreography.cardComposite.panels, ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai']);
  assert.deepEqual(report.hintChoreography.composite.panels, ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai']);
  assert.equal(report.hintChoreography.composite.file, 'canvas-lab-hint-choreography-1440x900.png');
  const header = report.hintChoreography.composite.header;
  assert.ok(header, '联动合成图须带整面板表头行（默认布局证据）');
  assert.equal(header.cssWidth, 1440);
  assert.equal(header.cssHeight, 900);
  assert.equal(header.rows, 2, '表头须含两行：默认滚动位置 + 滚至参数栏');
  assert.match(header.label, /默认布局/);
  assert.match(header.composition, /整面板 viewport/);
});

test('棋盘提示三宠联动大预览证据：真实fixture、LabClock九时刻、安全区、reduced、epoch与控制路由', () => {
  const report = readJson('chrome-audit.json');
  const hint = report.hintChoreography;
  assert.ok(hint, 'chrome-audit.json 缺少三宠联动预览证据');
  assert.deepEqual(hint.pets.map((entry) => entry.petId), ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai']);
  assert.deepEqual(hint.pets.map((entry) => entry.effectKind), ['candidates', 'direction', 'reveal']);
  assert.equal(new Set(hint.pets.map((entry) => entry.epoch)).size, 3, '三宠各自独立 epoch');
  for (const pet of hint.pets) {
    assert.equal(pet.fixtureReal, true, `${pet.petId} fixture 须为真实 usePetSkill 产物`);
    assert.equal(pet.reducedStatic, true, `${pet.petId} reduced 静态终态`);
    assert.equal(pet.safeArea, true, `${pet.petId} destRect 不入棋盘安全区`);
    assert.equal(pet.hitPreserved, true, `${pet.petId} 命中不变`);
    assert.equal(pet.moments.length, 9, `${pet.petId} 九时刻`);
    assert.equal(new Set(pet.moments.map((entry) => entry.sha256)).size, 9, `${pet.petId} 九时刻视觉差异`);
    assert.deepEqual([...new Set(pet.moments.map((entry) => entry.phase))], ['casting', 'active', 'resolve']);
    assert.ok(pet.moments.filter((entry) => entry.phase === 'active')
      .every((entry) => entry.destRect.width > entry.baseSide * 1.2), `${pet.petId} active 聚焦放大`);
  }
  const douhao = hint.pets.find((entry) => entry.petId === 'dou-hao-wei');
  const active = douhao.moments.filter((entry) => entry.phase === 'active');
  const landedSum = (moment) => moment.footprintsLanded
    ? String(moment.footprintsLanded).split('/').reduce((sum, value) => sum + Number(value), 0) : 0;
  assert.ok(landedSum(active[0]) < landedSum(active[2]), '逗号尾真假路径脚印须逐格落下');
  // 真假足迹关卡原型真实选择验收：真/假路径双跑、无额外惩罚、无生产存档污染。
  const choice = report.directionLabChoice;
  assert.ok(choice, 'chrome-audit.json 缺少真假足迹原型证据');
  assert.equal(choice.level, 6);
  assert.equal(choice.pathCount, 3, 'L6 三条足迹');
  assert.equal(choice.trueChoice.outcome, 'match', '真实选择真路径=普通配对成功');
  assert.deepEqual(choice.trueChoice.resourceImpact, { energyDelta: 0, moveDelta: 0 });
  assert.equal(choice.falseChoice.outcome, 'mismatch', '真实选择假路径=普通失配');
  assert.deepEqual(choice.falseChoice.resourceImpact, { energyDelta: 0, moveDelta: 0 }, '失配无额外惩罚');
  assert.equal(choice.timerNotPaused, true, '演出期计时不暂停');
  assert.equal(choice.notForcedToChoose, true, '不强制动画内选择');
  assert.equal(choice.revealAfterPerformance, true, '演完后才揭示真路径');
  assert.equal(choice.trueEndpointIsPartner, true, '真路径终点=真实同伴');
  assert.equal(choice.storageWrites, 0, '生产存档零写入');
  assert.equal(choice.inPageDeterminism, true, '页面内双跑确定性');
  assert.equal(choice.labOnly, true, 'lab-only');
  assert.equal(choice.productionWriteback, false, '不写回生产');
  assert.equal(choice.composite.file, 'canvas-lab-direction-prototype-1440x900.png');
  assert.ok(choice.composite.panels.length >= 5, '原型合成图须含蓄力/展开/揭示/配对/失配多时刻');
  assert.match(choice.composite.composition, /Page\.captureScreenshot/);
  assert.equal(hint.controlsRouted, true, '共享播放/倍速/逐帧/拖动须路由到 LabClock');
  assert.equal(hint.keyboardRoving, true, '方向键 roving tabindex 切宠');
  assert.equal(hint.tabLifecycle, true, '离开细节 Tab 清 RAF、返回对表恢复');
  // 驳回整改布局契约：舞台为主、默认大舞台 ≥280×600、切换组同屏、参数折叠置下、适应窗口/放大控件。
  const layout = hint.layout;
  assert.ok(layout, 'chrome-audit.json 缺少大预览布局证据');
  assert.deepEqual(layout.stageMin, { width: 280, height: 600 }, '大舞台下限口径');
  assert.ok(layout.measured.width >= 280, `默认画布宽实测 ${layout.measured.width} 须 ≥280`);
  assert.ok(layout.measured.height >= 600, `默认画布高实测 ${layout.measured.height} 须 ≥600`);
  assert.ok(layout.fitted.height >= 300 && layout.fitted.height < layout.measured.height,
    `适应窗口画布 ${layout.fitted.height} 须小于大舞台且保留可读下限`);
  assert.equal(layout.switcherInview, true, '三宠切换组与舞台同屏');
  assert.equal(layout.phaseInview, true, '相位输出与舞台同屏');
  assert.equal(layout.paramsBelowStage, true, '参数栏置于舞台下方');
  assert.equal(layout.paramsCollapsible, true, '参数栏可折叠');
  assert.equal(layout.fitToggle, true, '适应窗口控件往返切换');
  assert.equal(layout.zoomRouted, true, '共享资产缩放放大画布');
  assert.ok(report.checks.some((entry) => entry.name.includes('棋盘提示三宠联动大预览')));
  assert.ok(report.checks.some((entry) => entry.name.includes('大舞台布局')), '须通过大舞台布局契约 check');
});

test('三宠卡片联动真实九时刻证据：相位/effect/timestamp、安全区、reduced与epoch', () => {
  const report = readJson('chrome-audit.json');
  const choreography = report.choreography;
  assert.ok(choreography, '缺三宠卡片联动证据');
  assert.deepEqual(choreography.pets.map((entry) => entry.petId), ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai']);
  assert.equal(new Set(choreography.pets.map((entry) => entry.epoch)).size, 3);
  for (const pet of choreography.pets) {
    assert.equal(pet.moments.length, 9);
    assert.equal(new Set(pet.moments.map((entry) => entry.sha256)).size, 9, `${pet.petId} 九时刻视觉差异`);
    assert.deepEqual([...new Set(pet.moments.map((entry) => entry.phase))], ['casting', 'active', 'resolve']);
    assert.equal(pet.reducedStatic, true);
    assert.equal(pet.safeArea, true);
    assert.equal(pet.hitPreserved, true);
    assert.ok(pet.moments.filter((entry) => entry.phase === 'active').every((entry) => entry.destRect.width > entry.baseSide * 1.2));
  }
});

test('PetRig 三宠部件演出证据：casting/active/resolve 与棋盘同帧、非静态整图、reduced终态、epoch清理', () => {
  const report = readJson('chrome-audit.json');
  const petRig = report.petRigLive;
  assert.ok(petRig, 'chrome-audit.json 缺少 PetRig 演出证据');
  assert.deepEqual(petRig.injected.pets, ['dou-hao-wei', 'pu-tong', 'tuan-yi-zai']);
  assert.deepEqual(petRig.injected.parts, [9, 10, 17]);
  assert.deepEqual(petRig.pets.map((entry) => entry.petId), ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai']);
  assert.deepEqual(petRig.pets.map((entry) => entry.effectKind), ['candidates', 'direction', 'reveal']);
  for (const entry of petRig.pets) {
    assert.equal(entry.casting, true, `${entry.petId} casting`);
    assert.ok(entry.activeParts >= 9, `${entry.petId} active 部件数`);
    assert.ok(entry.activeDistinctSignatures >= 8, `${entry.petId} active 部件快照须逐帧变化（非静态整图）`);
    assert.ok(entry.activeFrames >= 8, `${entry.petId} active 真实连续渲染帧`);
    assert.ok(entry.activeFrames >= entry.activeDistinctSignatures, `${entry.petId} 快照签名数不超过真实渲染帧数`);
    assert.equal(entry.resolve, true, `${entry.petId} resolve`);
    assert.equal(entry.resolveSettled, true, `${entry.petId} resolve 收尾走满停表`);
  }
  assert.equal(petRig.reducedMotionTerminal, true, 'reducedMotion 须相位静态终态');
  assert.equal(petRig.switchEpochCleanup.from, 'pu-tong');
  assert.equal(petRig.switchEpochCleanup.to, 'tuan-yi-zai');
  assert.equal(petRig.composite, null, '历史 active 单图不在本卡文件边界内重写');
  assert.ok(report.checks.some((entry) => entry.name.includes('PetRig 真实资产接入')));
  assert.ok(report.checks.some((entry) => entry.name.includes('三宠 PetRig 真实部件演出')));
  assert.ok(report.checks.some((entry) => entry.name.includes('PetRig 演出中切宠')));
});

test('真实翻面中间帧证据：25%/75% 采样换面、宽度/像素显著变化、失配盖回、reducedMotion 零中间帧', () => {
  const report = readJson('chrome-audit.json');
  const flip = report.flip;
  assert.equal(flip.durationMs, 520);
  assert.match(flip.clock, /performance\.now/);

  const first = flip.firstFlip;
  assert.ok(first.samples >= 6, '首翻中间帧样本不足');
  assert.ok(first.quarter.progress > 0 && first.quarter.progress < 0.5, 'quarter 必须在前半');
  assert.equal(first.quarter.face, 'back', '前半必须是旧面（背面）');
  assert.ok(first.threeQuarter.progress > 0.5 && first.threeQuarter.progress < 1, 'threeQuarter 必须在后半');
  assert.equal(first.threeQuarter.face, 'front', '后半必须是新面（正面）');
  assert.ok(first.scaleXRange[1] >= 0.95, '翻面从整卡宽度开始');
  assert.ok(first.scaleXRange[0] <= 0.35, '翻面卡宽必须显著塌缩');
  assert.ok(Math.abs(first.quarter.meanLum - first.threeQuarter.meanLum) >= 25, '前后半像素必须显著变化');
  assert.ok(Math.abs(first.settledMeanLum - first.threeQuarter.meanLum) <= 45, '终态像素=新面');
  assert.ok(Math.abs(first.settledMeanLum - first.quarter.meanLum) >= 25, '终态不得停留旧面');
  assert.equal(first.isFlipped, true, '终态与 GameState 一致（首翻保持翻开）');

  const cover = flip.coverBack;
  assert.ok(cover.samples >= 6, '盖回中间帧样本不足');
  assert.ok(cover.quarter.progress < 0.5 && cover.threeQuarter.progress > 0.5);
  assert.equal(cover.quarter.face, 'front', '盖回前半仍是旧面（正面）');
  assert.equal(cover.threeQuarter.face, 'back', '盖回后半换成新面（背面）');
  assert.ok(cover.scaleXMin <= 0.35, '盖回卡宽必须显著塌缩');
  assert.ok(Math.abs(cover.quarter.meanLum - cover.threeQuarter.meanLum) >= 20, '盖回前后半像素必须显著变化');
  assert.equal(cover.isFlipped, false, '盖回终态与 GameState 一致（isFlipped=false）');

  const reduced = flip.reducedMotion;
  assert.equal(reduced.poseSamples, 0, 'reducedMotion 不得产生翻面中间帧');
  assert.ok(reduced.renderedFramesDelta <= 5, 'reducedMotion 渲染帧数受控');

  const frozen = flip.frozenScreenshot;
  assert.equal(frozen.file, null, '本批只写三Tab/场景/技能三张新图，不重写 touches 外旧翻面图');
  assert.ok(frozen.pose.progress > 0.5 && frozen.pose.progress < 1, '冻结帧必须是真实中间帧（0<进度<1）');
  assert.equal(frozen.pose.face, 'front');
  assert.equal(frozen.pose.faceUp, true);
  assert.ok(frozen.pose.scaleX <= 0.65, '冻结帧卡宽须可见塌缩');
  assert.ok(report.checks.some((entry) => entry.name.includes('真实翻面中间帧')));
  assert.ok(report.checks.some((entry) => entry.name.includes('失配盖回 front→back')));
  assert.ok(report.checks.some((entry) => entry.name.includes('reducedMotion 真实首翻无中间帧')));
});

test('慢放翻牌演示与动画状态横幅证据：默认 free、手势开启、真实首翻中间帧', () => {
  const report = readJson('chrome-audit.json');
  const demo = report.slowFlipDemo;
  assert.ok(demo, 'chrome-audit.json 缺少慢放翻牌演示证据');
  assert.equal(demo.defaultMode, 'free', '生成页默认须为自由演示');
  assert.equal(report.pc.defaultMode, 'free', 'PC 工作台重载后默认须为自由演示');
  assert.equal(demo.timeScale, 0.5, '慢放演示须降速到 0.5');
  assert.equal(demo.gestureOnly, true, '动画只能经用户手势开启');
  assert.equal(demo.systemReducedRespected, true, '系统减少动态须被尊重（未静默覆盖）');
  assert.match(demo.banner.before, /动画已关闭（减少动态）/, '手势前状态横幅须明确动画关闭');
  assert.match(demo.banner.after, /动画已开启 · 520ms/, '手势后状态横幅须明确动画开启');
  assert.ok(demo.samples >= 4, '慢放首翻中间帧样本不足');
  assert.ok(demo.early.progress < 0.5 && demo.early.face === 'back', '慢放首翻前半须仍是背面');
  assert.ok(demo.late.progress > 0.5 && demo.late.face === 'front', '慢放首翻后半须已是正面');
  assert.equal(demo.isFlipped, true, '慢放首翻终态与 GameState 一致');
  assert.ok(report.checks.some((entry) => entry.name.includes('慢放翻牌演示真实生效')));
});

test('三一级/二级Tab与动态背景证据：大预览、状态恢复、三场景差异、隐藏零RAF', () => {
  const report = readJson('chrome-audit.json');
  const tabs = report.tabs;
  assert.deepEqual(tabs.viewport, { width: 1440, height: 900 });
  assert.equal(tabs.defaultTab, 'game');
  assert.equal(tabs.defaultMode, 'free');
  assert.equal(tabs.tabs.length, 3);
  assert.equal(tabs.detail.domain, 'pet-rig');
  assert.equal(tabs.detail.speed, 0.5);
  assert.equal(tabs.detail.zoom, 1);
  assert.ok(tabs.detail.timeMs >= 290);
  assert.deepEqual(tabs.scenes.ids, ['floating-island', 'mint-forest', 'starry-camp']);
  assert.equal(new Set(tabs.scenes.signatures.map((entry) => entry.signature)).size, 3);
  assert.equal(tabs.scenes.ambientRaf, 3);
  assert.equal(tabs.scenes.hiddenRaf, 0);
  assert.deepEqual(tabs.scenes.reducedMotionPixelsEqual, [true, true, true]);
  assert.equal(tabs.scenes.safeAreaToggle, true);
  assert.equal(tabs.scenes.stateRestored, true);
  assert.equal(tabs.scenes.reducedMotionPixelsEqual.every(Boolean), true, '三场景静态对照保留真实像素证据');
  assert.ok(report.checks.some((entry) => entry.name.includes('三一级/二级 Tab')));
  assert.ok(report.checks.some((entry) => entry.name.includes('动态背景三场景真实合成')));
});

test('共鸣active证据：0.5×真实首翻、能量消耗、usePetSkill与casting→active→resolve', () => {
  const report = readJson('chrome-audit.json');
  const demo = report.resonance;
  assert.equal(demo.timeScale, 0.5);
  assert.equal(demo.energyBeforeSkill, 1);
  assert.equal(demo.energyAfterUse, 0);
  assert.equal(demo.effectKind, 'direction');
  assert.deepEqual(demo.phases, ['casting', 'active', 'resolve']);
  assert.equal(demo.resolved, true);
  assert.ok(demo.flip.samples >= 6);
  assert.ok(demo.flip.wallDurationMs >= 800 && demo.flip.wallDurationMs <= 1800);
  assert.ok(demo.flip.scaledDurationMs >= 380 && demo.flip.scaledDurationMs <= 650);
  assert.equal(demo.flip.earlyFace, 'back');
  assert.equal(demo.flip.lateFace, 'front');
  assert.ok(demo.flip.minScaleX <= 0.5);
  assert.equal(demo.resolveTimeScale, 0.5, '0.5× 保持到 PetRig resolve 收尾');
  assert.ok(report.checks.some((entry) => entry.name.includes('共鸣0.5×演示')));
});

test('README 明确操作/阈值/阻塞与迁移门禁；生成版 index 已真实落地', () => {
  const readme = readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.match(readme, /node design\/canvas-lab\/chrome-audit\.mjs/);
  assert.match(readme, /P95.*16\.7ms/);
  assert.match(readme, /最大帧耗时.*50ms/);
  assert.match(readme, /ASSET_INTEGRATION_BLOCKED/);
  assert.match(readme, /浏览器 OK 后才由用户决定是否迁移/);
  assert.match(readme, /未实装小程序/);
  assert.match(readme, /不启动 HTTP 服务/);
  assert.match(readme, /13 条/);
  assert.match(readme, /两张/);
  assert.match(readme, /三一级 Tab/);
  assert.match(readme, /PetRig 真实部件演出/);
  assert.match(readme, /canvas-lab-pet-rig-polish-1440x900\.png/);
  assert.match(readme, /canvas-lab-card-choreography-1440x900\.png/);
  assert.match(readme, /canvas-lab-hint-choreography-1440x900\.png/);
  assert.match(readme, /棋盘提示三宠联动/);
  assert.match(readme, /choreography-preview\.mjs/);
  assert.match(readme, /LabClock/);
  assert.match(readme, /显式 LAB fixture/);
  assert.match(readme, /早\/中\/晚/);
  assert.match(readme, /destRect/);
  assert.match(readme, /逗号尾侧身/);
  assert.match(readme, /团翼仔合环/);
  assert.match(readme, /epoch 清理/);
  assert.match(readme, /enrichFrame/);
  assert.match(readme, /ambientMotion/);
  assert.match(readme, /共鸣0\.5×/);
  assert.match(readme, /翻面中间帧/);
  assert.match(readme, /1440×900/);
  assert.match(readme, /帧时间戳/);
  assert.match(readme, /慢放翻牌演示/);
  assert.match(readme, /默认自由演示/);
  assert.match(readme, /动画已关闭（减少动态）/);
  assert.match(readme, /动画已开启 · 520ms/);
  const html = readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /window\.__CANVAS_LAB_READY__=true/);
  assert.match(html, /data-original-source=/);
  assert.doesNotMatch(html, /<script\s+src=/i);
});

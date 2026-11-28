import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(root, '../..');
const html = readFileSync(path.join(root, 'index.html'), 'utf8');
const buildSource = readFileSync(path.join(root, 'build.mjs'), 'utf8');
const auditSource = readFileSync(path.join(root, 'chrome-audit.mjs'), 'utf8');
const readme = readFileSync(path.join(root, 'README.md'), 'utf8');
const audit = JSON.parse(readFileSync(path.join(root, 'chrome-audit.json'), 'utf8'));
const audioManifest = JSON.parse(readFileSync(path.join(root, 'audio', 'manifest.json'), 'utf8'));
const audioText = html.match(/<script id="skill-lab-audio-data" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
assert.ok(audioText, 'SKILL_LAB_AUDIO_DATA 映射必须内嵌');
const audioData = JSON.parse(audioText);
// 内联经典脚本恰为 3 个：真实编译 runtime / 实验室主脚本 / 音频试听脚本（顺序固定）。
const classicScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
assert.equal(classicScripts.length, 3, '应恰有 3 个内联经典脚本（runtime / 实验室 / 音频试听）');
const [runtimeScript, labScript, audioScript] = classicScripts;
const audioPanelMarkup = html.split('<script')[0];
const evidenceText = html.match(/<script id="skill-lab-build-evidence" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
assert.ok(evidenceText, 'build evidence must be embedded');
const evidence = JSON.parse(evidenceText);
// 宠物目录单一事实源：build 时由真实 PET_CATALOG + PET_SKILL_PRESENTATIONS + PET_IMAGE_MAP
// 生成并嵌入 evidence.petCatalog；测试不写死任何宠物 id / 名称 / 数量，全部与目录动态比对。
const catalog = evidence.petCatalog;
assert.ok(Array.isArray(catalog) && catalog.length >= 1, 'build evidence must embed petCatalog generated from real PET_CATALOG');
const candidatesPet = catalog.find((pet) => pet.kind === 'candidates');
const directionPet = catalog.find((pet) => pet.kind === 'direction');
const revealPet = catalog.find((pet) => pet.kind === 'reveal');
assert.ok(candidatesPet && directionPet && revealPet, '当前目录须覆盖 candidates/direction/reveal 三类技能');
const directions = ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'];
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const fruitFiles = [
  'apple', 'pear', 'orange', 'lemon', 'banana', 'watermelon', 'grapes', 'strawberry',
  'pineapple', 'kiwi', 'cherries', 'mango', 'peach', 'coconut', 'blueberry',
];
const petLogicalImages = catalog.map((pet) => pet.image);

test('单页完全离线：无 ES module/外部脚本/网络 API，目录宠物与 15 张水果 PNG 全部内嵌 data URI', () => {
  assert.doesNotMatch(html, /<script[^>]+src=|<script[^>]+type=["']module|<link\s|<iframe\s|https?:\/\//i);
  assert.doesNotMatch(html, /\bfetch\s*\(|XMLHttpRequest|EventSource\s*\(|navigator\.sendBeacon/);
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /img-src[^;]*data:/, 'CSP img-src 必须允许 data:');
  assert.match(html, /<h1>宠物技能实验室<\/h1>/, '用户可见名称统一为宠物技能实验室');
  assert.doesNotMatch(html, /三宠技能实验室/, '不得再出现三宠技能实验室称呼');
  const scripts = [...html.matchAll(/<script(?![^>]*application\/json)[^>]*>/g)];
  assert.ok(scripts.length >= 2, 'compiled runtime and lab must be inline classic scripts');
  // 只扫描首个 <script> 之前的静态标记，避免误抓内联 JS 字符串里的 '<img src="'+uri+'"'。
  const markup = html.split('<script')[0];
  const references = [...markup.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(references.length >= catalog.length + 1, '静态 img（宠物 tabs + companion）必须存在');
  for (const reference of references) {
    assert.match(reference, /^data:image\/png;base64,[A-Za-z0-9+/=]+$/, `静态资源必须内嵌 data URI：${reference.slice(0, 40)}`);
  }
  assert.doesNotMatch(markup, /(?:src|href)="(?:\.\.\/|\/|file:|https?:|blob:)/, '不得再引用任何图片文件路径');
  // 宠物 tabs 顺序与内容须由 PET_CATALOG + 演出注册表动态生成，不写死三宠列表。
  const petTabIds = [...markup.matchAll(/data-pet="([^"]+)" aria-pressed="false"/g)].map((match) => match[1]);
  assert.deepEqual(petTabIds, catalog.map((pet) => pet.id), '宠物 tabs 须按 PET_CATALOG 顺序生成');
  for (const pet of catalog) {
    assert.ok(markup.includes(`<b>${pet.name}</b>`), `tabs 缺少宠物名：${pet.name}`);
    assert.ok(markup.includes(`<small>${pet.skillName}</small>`), `tabs 缺少技能名：${pet.skillName}`);
  }
  const imageText = html.match(/<script id="skill-lab-image-data" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(imageText, 'SKILL_LAB_IMAGE_DATA 映射必须内嵌');
  const images = JSON.parse(imageText);
  const expected = [...petLogicalImages, ...fruitFiles.map((name) => `/assets/fruits/${name}.png`)];
  assert.deepEqual(Object.keys(images).sort(), [...expected].sort(), '内嵌映射须覆盖目录宠物 + 15 水果');
  for (const [logical, uri] of Object.entries(images)) {
    assert.match(uri, /^data:image\/png;base64,[A-Za-z0-9+/=]+$/, `${logical} 必须是 PNG data URI`);
    const png = Buffer.from(uri.slice('data:image/png;base64,'.length), 'base64');
    assert.ok(png.subarray(0, 8).equals(pngSignature), `内嵌 base64 解码后 PNG 签名错误：${logical}`);
    assert.equal(png.subarray(12, 16).toString('ascii'), 'IHDR', `内嵌 base64 解码后缺少 IHDR：${logical}`);
    assert.ok(png.length > 100, `内嵌 PNG 过小：${logical}`);
  }
  assert.match(html, /SKILL_LAB_IMAGE_DATA/);
  assert.match(html, /window\.SkillLabProduction/);
  assert.match(html, /LAB ONLY/);
  assert.match(html, /productionWriteback/);
  assert.deepEqual(evidence.imageData, { inline: true, scheme: 'data:image/png;base64', pets: catalog.length, fruits: 15, entries: catalog.length + 15 });
  assert.equal(evidence.imageData.entries, 18, '当前目录快照资产验收：3 宠 + 15 水果 = 18');
});

test('15 条 MP3 内嵌 data:audio/mpeg URI：逐条 ID3/SHA-256 校验、manifest 元数据与 evidence 一致', () => {
  assert.equal(Object.keys(audioData).length, 15, '音频 data URI 映射须恰好 15 条');
  assert.deepEqual(Object.keys(audioData).sort(), audioManifest.assets.map((entry) => entry.id).sort(), '音频 data URI 键须与清单稳定 ID 一一对应');
  for (const entry of audioManifest.assets) {
    const uri = audioData[entry.id];
    assert.match(uri, /^data:audio\/mpeg;base64,[A-Za-z0-9+/=]+$/, `${entry.id} 必须是 MP3 data URI`);
    const bytes = Buffer.from(uri.slice('data:audio/mpeg;base64,'.length), 'base64');
    assert.equal(bytes.subarray(0, 3).toString('latin1'), 'ID3', `${entry.id} data URI 解码后缺少 ID3 头`);
    assert.ok(bytes.length > 1000, `${entry.id} 内嵌 MP3 过小`);
    assert.equal(
      createHash('sha256').update(bytes).digest('hex'),
      entry.sha256,
      `${entry.id} data URI 与磁盘 MP3 须逐字节一致（构建时已按 manifest 校验）`,
    );
  }
  const audioEvidence = evidence.audio;
  assert.ok(audioEvidence, 'build evidence 必须内嵌 audio 元数据');
  assert.equal(audioEvidence.inline, true);
  assert.equal(audioEvidence.scheme, 'data:audio/mpeg;base64');
  assert.equal(audioEvidence.source, 'design/skill-lab/audio/manifest.json');
  assert.equal(audioEvidence.schema, 'memory-match.audio-candidates.v1');
  assert.equal(audioEvidence.entries, 15);
  assert.deepEqual(audioEvidence.groups, { bgm: 3, 'sfx-basic': 6, 'sfx-pet': 6 }, '三组数量须为 3 BGM / 6 基础 / 6 宠物');
  assert.equal(audioEvidence.loopable, 3, '仅 3 条 BGM 可循环');
  assert.equal(audioEvidence.userGestureOnly, true, '播放只能由用户手势触发');
  assert.equal(audioEvidence.playbackPolicy, 'click-to-play');
  assert.equal(audioEvidence.wiredToGameRules, false, '试听面板不得接游戏规则');
  assert.deepEqual(audioEvidence.catalog.map((item) => item.id), audioManifest.assets.map((entry) => entry.id));
  for (const [item, entry] of audioEvidence.catalog.map((value, index) => [value, audioManifest.assets[index]])) {
    assert.equal(item.group, entry.group);
    assert.equal(item.nameZh, entry.name_zh, `${item.id} 中文名须来自 manifest`);
    assert.equal(item.loop, entry.loop);
    assert.ok(Math.abs(item.durationSeconds - entry.duration_seconds) < 1e-9, `${item.id} 时长须来自 manifest`);
    assert.equal((item.group === 'bgm'), item.loop, '循环标记须与分组一致（仅 BGM 循环）');
  }
  assert.match(buildSource, /function audioDataManifest\(/, '构建器必须实现音频清单校验与内嵌');
  assert.match(buildSource, /data:audio\/mpeg;base64/);
  assert.match(buildSource, /ID3_SIGNATURE/, '构建时必须校验 MP3 ID3 头');
  assert.match(buildSource, /音频 SHA-256 与清单不一致/, '构建时必须校验 MP3 SHA-256');
});

test('音频试听面板：三组分组/每条控件/BGM 循环/状态显示，无自动播放且与游戏脚本零耦合', () => {
  assert.match(html, /media-src data:/, 'CSP 必须显式允许 media-src data:（音频 data URI）');
  assert.match(html, /connect-src 'none'/, 'connect-src 须保持 none（不放松离线约束）');
  assert.match(html, /img-src[^;]*data:/, 'CSP img-src 仍须允许 data:');
  assert.doesNotMatch(html, /autoplay/i, '整页不得出现任何形式的 autoplay');
  assert.ok(audioPanelMarkup.includes('id="audio-panel"'), '试听面板容器必须存在');
  assert.ok(audioPanelMarkup.includes('id="audio-now-id"'), '当前素材 ID 显示必须存在');
  assert.ok(audioPanelMarkup.includes('id="audio-now-state"'), '当前播放状态显示必须存在');
  assert.ok(audioPanelMarkup.includes('音频试听'), '面板标题必须为音频试听');
  assert.ok(audioPanelMarkup.includes('无自动播放'), '面板须明示无自动播放边界');
  // 三组行数由静态标记统计（排除 CSS/JS 内的选择器字面量）。
  const grouped = { bgm: 0, 'sfx-basic': 0, 'sfx-pet': 0 };
  for (const row of audioPanelMarkup.matchAll(/<div class="audio-item" data-audio-id="([^"]+)" data-audio-group="([^"]+)"/g)) {
    assert.ok(grouped[row[2]] !== undefined, `未知音频分组：${row[2]}`);
    grouped[row[2]] += 1;
  }
  assert.deepEqual(grouped, { bgm: 3, 'sfx-basic': 6, 'sfx-pet': 6 }, '面板三组条目数须为 3/6/6');
  assert.equal(audioPanelMarkup.match(/<button type="button" data-audio-action="play">/g)?.length, 15, '每条素材必须有播放按钮');
  assert.equal(audioPanelMarkup.match(/<button type="button" data-audio-action="pause">/g)?.length, 15, '每条素材必须有暂停按钮');
  assert.equal(audioPanelMarkup.match(/<button type="button" data-audio-action="stop">/g)?.length, 15, '每条素材必须有停止按钮');
  assert.equal(audioPanelMarkup.match(/data-audio-volume/g)?.length, 15, '每条素材必须有独立音量控制');
  assert.equal(audioPanelMarkup.match(/<input type="checkbox" data-audio-loop-toggle[^>]*>/g)?.length, 3, '循环开关只提供给 3 条 BGM');
  for (const entry of audioManifest.assets) {
    assert.ok(audioPanelMarkup.includes(`<code>${entry.id}</code>`), `面板缺少稳定 ID：${entry.id}`);
    assert.ok(audioPanelMarkup.includes(`<b>${entry.name_zh}</b>`), `面板缺少中文名：${entry.name_zh}`);
  }
  // 游戏与生产脚本不得出现任何音频播放 API：切换宠物/重开棋盘/技能与耗能结算都不会发声。
  // 生产语义音频层（utils/audio 纯函数 + assets/audio/manifest 资产清单）随 shared 依赖进入编译图，
  // 属只读语义/资产数据；此处禁止的仍是音频元素创建与播放，并明确锁死 wx 适配器绝不进入实验室编译图。
  for (const [name, script] of [['runtime', runtimeScript], ['lab', labScript]]) {
    assert.doesNotMatch(script, /\.play\s*\(/, `${name} 脚本不得触发音频播放`);
    assert.doesNotMatch(script, /\bnew Audio\b|HTMLAudioElement|AudioContext|createElement\(['"]audio['"]\)/, `${name} 脚本不得创建或引用音频元素`);
    assert.doesNotMatch(script, /InnerAudioContext|createInnerAudioContext/, `${name} 脚本不得触碰 wx 音频实例（wechat-audio 不得进入实验室编译图）`);
  }
  // 语义数据层只读性：utils/audio.js 与 assets/audio/manifest.js 进入编译图后仅作为只读数据存在，
  // 不得出现播放、音频元素、wx 实例或存储副作用（防止借断言精确化跳过真实播放控制审计）。
  for (const moduleName of ['utils/audio.js', 'assets/audio/manifest.js']) {
    const moduleStart = runtimeScript.indexOf(`"${moduleName}":function`);
    assert.ok(moduleStart >= 0, `编译图必须包含只读语义音频模块：${moduleName}`);
    const moduleEnd = runtimeScript.indexOf('},\n"', moduleStart + 1);
    const moduleBody = runtimeScript.slice(moduleStart, moduleEnd > moduleStart ? moduleEnd + 1 : runtimeScript.length);
    assert.doesNotMatch(
      moduleBody,
      /\.play\s*\(|\bnew Audio\b|HTMLAudioElement|AudioContext|InnerAudioContext|createInnerAudioContext|\bwx\b|setStorageSync|getStorageSync/,
      `${moduleName} 必须保持只读语义/资产数据，不得出现播放或存储副作用`,
    );
  }
  // 试听脚本不接游戏规则：不引用生产 runtime / 实验室 API。
  assert.doesNotMatch(audioScript, /SkillLabProduction|window\.SkillLab\b|usePetSkill|selectCard|newRound/, '试听脚本不得调用游戏规则');
  assert.match(audioScript, /data-audio-action/, '试听脚本必须按控件动作分发');
  assert.match(audioScript, /new Audio\(/, '试听脚本须用内嵌 data URI 创建音频元素');
  assert.match(audioScript, /preload='none'/, '音频元素不得预加载');
  assert.match(audioScript, /currentTime=0/, '停止必须暂停并归零 currentTime');
  assert.match(audioScript, /wiredToGameRules:false/);
  // 唯一的 play() 调用必须落在「播放」按钮的 click 事件处理内（click 注册先于 input 注册）。
  const playCalls = [...audioScript.matchAll(/\.play\s*\(/g)];
  assert.equal(playCalls.length, 1, 'play() 全页只能出现一次');
  const clickIndex = audioScript.indexOf("addEventListener('click'");
  const inputIndex = audioScript.indexOf("addEventListener('input'");
  assert.ok(clickIndex >= 0, '试听面板必须有点击事件处理');
  assert.ok(inputIndex > clickIndex, 'input 处理须在 click 处理之后注册（用于界定 click 代码块）');
  assert.ok(playCalls[0].index > clickIndex && playCalls[0].index < inputIndex, 'play() 必须且只能位于用户点击处理函数内');
});

test('tsc 临时 runtime 与构建 smoke 真实覆盖指定生产/shared 函数', () => {
  assert.match(buildSource, /'--module', 'commonjs'/);
  assert.match(buildSource, /mkdtempSync\(path\.join\(root, '\.runtime-'\)/);
  for (const name of [
    'createGameForLevel', 'endPreview', 'selectCard', 'canUsePetSkill', 'usePetSkill',
    'resolvePetSkill', 'buildMemoryBoard', 'buildActionsViewModel', 'buildCompanionGuide',
    'buildHudViewModel', 'buildLevelSelectViewModel',
  ]) {
    assert.ok(evidence.functions.includes(name), `build smoke missing ${name}`);
    assert.ok(buildSource.includes(`.${name}(`), `builder must actually call ${name}`);
  }
  assert.equal(evidence.baselineEffect.kind, catalog[0].kind);
  assert.equal(evidence.baselineEffect.petId, catalog[0].id);
  assert.equal(evidence.energyAfterUse, 0);
  assert.equal(evidence.resolved, true);
  assert.deepEqual(evidence.vm, { boardKind: catalog[0].kind, actionKind: catalog[0].kind, companionPet: catalog[0].id, level: 6, levelOptions: 10 });
  assert.equal(evidence.labOnly, true);
  assert.equal(evidence.productionWriteback, false);
  for (const signature of [
    'function createGameForLevel(', 'function endPreview(', 'function selectCard(',
    'function canUsePetSkill(', 'function usePetSkill(', 'function resolvePetSkill(',
    'function buildMemoryBoard(', 'function buildActionsViewModel(',
  ]) assert.ok(html.includes(signature), `compiled production source missing ${signature}`);
});

test('生产源码哈希与构建时一致：实验室不修改 miniprogram 文件', () => {
  const hashes = evidence.productionSourceSha256;
  assert.ok(Object.keys(hashes).length >= 8);
  for (const [relative, expected] of Object.entries(hashes)) {
    const actual = createHash('sha256').update(readFileSync(path.join(project, relative))).digest('hex');
    assert.equal(actual, expected, `${relative} changed after lab build`);
  }
  assert.doesNotMatch(buildSource, /writeFileSync\([^,]*miniprogram|copyFileSync\([^,]*miniprogram/);
  assert.match(readme, /绝不自动写回/);
  assert.match(readme, /productionWriteback/);
});

test('真实 Chrome CDP 从 file:// 审计各宠物技能差异、技能锁、能量、收尾与重开', () => {
  assert.equal(audit.ok, true, audit.error);
  assert.equal(audit.labOnly, true);
  assert.equal(audit.productionWriteback, false);
  assert.match(audit.fileUrl, /^file:\/\/\//);
  assert.match(audit.chrome.product, /Chrome\//);
  assert.equal(audit.petTrials.length, catalog.length);
  assert.deepEqual(audit.petTrials.map((trial) => trial.petId), catalog.map((pet) => pet.id));
  assert.deepEqual(audit.petTrials.map((trial) => trial.kind), catalog.map((pet) => pet.kind));
  for (const trial of audit.petTrials) {
    assert.equal(trial.effect.petId, trial.petId);
    assert.equal(trial.energyAfterUse, 0);
    assert.equal(trial.rejectedSecondUse, true);
    assert.equal(trial.resolved, true);
    assert.equal(trial.reset, true);
  }
  const [candidates, direction, reveal] = audit.petTrials;
  assert.equal(candidates.effect.partnerId, undefined);
  assert.ok(candidates.effect.candidateIds.length >= 2 && candidates.effect.candidateIds.length <= 4);
  assert.equal(direction.effect.partnerId, undefined);
  assert.ok(directions.includes(direction.effect.direction));
  assert.equal(direction.effect.footprintCount, Math.abs(direction.effect.rowDelta) + Math.abs(direction.effect.columnDelta));
  assert.ok(reveal.effect.partnerId);
  assert.deepEqual(reveal.effect.revealedIds, [reveal.effect.anchorId, reveal.effect.partnerId]);
  assert.deepEqual(reveal.effect.temporaryFlipIds, [reveal.effect.partnerId]);
  for (const cdpCall of [
    'Target.createTarget', 'Target.attachToTarget', 'Page.navigate', 'Runtime.evaluate',
    'Network.enable', 'Browser.setDownloadBehavior', 'Page.captureScreenshot',
    'Input.dispatchMouseEvent', 'Emulation.setEmulatedMedia', 'Emulation.setScriptExecutionDisabled',
  ]) assert.ok(auditSource.includes(cdpCall), `CDP audit must call ${cdpCall}`);
});

test('八方向全部来自真实 effect，几何/排列不可行有提示且不伪造 partner', () => {
  assert.deepEqual(audit.directions.trials.map((trial) => trial.direction), directions);
  assert.equal(new Set(audit.directions.trials.map((trial) => trial.direction)).size, 8);
  for (const trial of audit.directions.trials) {
    assert.equal(trial.effect.kind, 'direction');
    assert.equal(trial.effect.petId, directionPet.id);
    assert.equal(trial.effect.direction, trial.direction);
    assert.equal(trial.effect.partnerId, undefined);
    assert.equal(trial.effect.anchorId, trial.anchorId);
    assert.deepEqual([trial.effect.rowDelta, trial.effect.columnDelta], [trial.rowDelta, trial.columnDelta]);
    assert.equal(trial.effect.footprintCount, Math.abs(trial.rowDelta) + Math.abs(trial.columnDelta));
    assert.equal(trial.partnerStayedDown, true);
    assert.ok(Number.isInteger(trial.seed));
  }
  assert.match(audit.directions.unavailableNotice, /不会伪造方向/);
  assert.match(audit.parameters.impossibleL1.message, /只有 3 张背面卡/);
  assert.equal(audit.parameters.impossibleL1.energy, 1);
});

test('LAB 候选数量/时长与生产基线分离，JSON 下载含真实状态参数及审计标识', () => {
  assert.deepEqual(audit.parameters.narrowed, { production: 4, lab: 2, partnerIncluded: true });
  assert.equal(audit.parameters.timedResolveMs, 300);
  assert.equal(audit.parameters.impossibleL1.requested, 4);
  assert.equal(audit.parameters.impossibleL1.hidden, 3);
  const exported = audit.export.document;
  assert.equal(audit.export.fileName.endsWith('.json'), true);
  assert.equal(exported.schema, 'memory-match.skill-lab.export.v1');
  assert.equal(exported.labOnly, true);
  assert.equal(exported.productionWriteback, false);
  assert.equal(exported.parameters.petId, revealPet.id);
  assert.equal(exported.parameters.level, 6);
  assert.equal(exported.parameters.seed, 20261120);
  assert.equal(exported.parameters.labOnly.effectDurationMs, 10000);
  assert.equal(exported.game.skillEffect.kind, revealPet.kind);
  assert.equal(exported.game.resonanceEnergy, 0);
  assert.equal(exported.productionBaselineEffect.kind, revealPet.kind);
  assert.equal(exported.sharedViewModels.board.skill.kind, revealPet.kind);
  for (const name of ['createGameForLevel', 'endPreview', 'selectCard', 'canUsePetSkill', 'usePetSkill']) {
    assert.ok(exported.callLog.some((call) => call.name === name), `export callLog missing ${name}`);
  }
  assert.deepEqual(exported.source.petImages, catalog.map((pet) => `../../miniprogram${pet.image}`));
  assert.deepEqual(exported.source.imageEmbed, { entries: catalog.length + 15, pets: catalog.length, fruits: 15, scheme: 'data:image/png;base64', note: '导出仅保留逻辑路径供审计，不内嵌 base64' });
  assert.doesNotMatch(JSON.stringify(exported), /data:image\/png;base64,[A-Za-z0-9+/]{50}/, '导出 JSON 不得内嵌大段 base64');
});

test('零网络/零页面异常/零图片文件路径依赖，内嵌 naturalWidth 与真实 PNG 证据完整', () => {
  assert.deepEqual(audit.network.httpRequests, []);
  assert.deepEqual(audit.network.otherRequests, []);
  assert.deepEqual(audit.network.fileImageRequests, []);
  assert.ok(audit.network.localFileRequests.length >= 1, 'file: 请求至少包含主文档');
  assert.ok(audit.network.localFileRequests.every((url) => url.startsWith('file:') && !/\.(?:png|jpe?g|svg|webp|gif|mp3)$/i.test(url)), 'file: 请求不得含图片或音频文件（音频同样必须内嵌）');
  assert.ok(Array.isArray(audit.network.dataUriRequests));
  // 本卡不伪造 Chrome 音频审计结果：白名单扩展为内嵌 PNG 或 MP3，
  // 既有审计快照只含 PNG；重跑 chrome-audit 后试听产生的 data:audio/mpeg 请求同样合法。
  assert.ok(audit.network.dataUriRequests.every((url) => /^data:(?:image\/png|audio\/mpeg);base64,/.test(url)), 'data: 请求只允许内嵌 PNG 或 MP3');
  assert.equal(audit.embeddedImages.petTabs, catalog.length);
  assert.equal(audit.embeddedImages.companion, 1);
  assert.ok(audit.embeddedImages.flippedFruits >= 1, '首翻水果必须以内嵌 PNG 渲染');
  assert.deepEqual(audit.exceptions, []);
  assert.ok(audit.checks.length >= 14);
  assert.ok(audit.checks.every((check) => check.ok));
  assert.ok(audit.checks.some((check) => /320×568 与 390×844/.test(check.name)));
  assert.ok(audit.checks.some((check) => /零 HTTP\/HTTPS/.test(check.name)));
  assert.ok(audit.checks.some((check) => /naturalWidth/.test(check.name)), '审计须覆盖内嵌图片 naturalWidth 断言');
  const screenshot = path.join(root, audit.screenshot.fileName);
  const png = readFileSync(screenshot);
  assert.ok(png.length > 10000);
  assert.ok(png.subarray(0, 8).equals(pngSignature));
  assert.equal(png.readUInt32BE(8), 13);
  assert.equal(png.subarray(12, 16).toString('ascii'), 'IHDR');
  assert.equal(png.readUInt32BE(16), 390);
  assert.equal(png.readUInt32BE(20), 844);
  assert.ok(png.includes(Buffer.from('IDAT')));
  assert.equal(png.subarray(-8, -4).toString('ascii'), 'IEND');
});

test('真实 Chrome 三宠指针施放：casting 动作生效且主题不提前泄露，active 三套结构与动画各自出现', () => {
  const motion = audit.motion;
  const presentation = evidence.skillPresentation;
  assert.ok(presentation, 'build evidence 须内嵌 skillPresentation');
  // 浏览器内读到的注册表与构建时编译的注册表逐只一致：页面消费的是同一编译产物，
  // 没有复制第二套 petId → 动作/主题映射。
  assert.equal(audit.presentation.pets.length, catalog.length);
  for (const pet of audit.presentation.pets) {
    const compiled = presentation.pets.find((entry) => entry.petId === pet.petId);
    assert.ok(compiled, `构建演出证据缺少 ${pet.petId}`);
    assert.equal(pet.kind, compiled.kind);
    assert.equal(pet.registry.petMotion, compiled.phaseViews.casting.petMotion);
    assert.equal(pet.registry.boardTheme, compiled.phaseViews.active.boardTheme);
    assert.equal(pet.registry.staticPetMotion, compiled.phaseViews.casting.staticPetMotion);
    assert.equal(pet.registry.staticBoardTheme, compiled.phaseViews.active.staticBoardTheme);
    assert.equal(pet.registry.castingDurationMs, compiled.castingDurationMs);
    assert.equal(pet.registry.resolveAfterMs, compiled.resolveAfterMs);
    // 浏览器 VM 相位门控：casting 只动作不开主题，active 全开，idle/resolve 全收。
    assert.equal(pet.views.casting.petMotion, pet.registry.petMotion);
    assert.equal(pet.views.casting.boardTheme, 'none');
    assert.equal(pet.views.active.petMotion, pet.registry.petMotion);
    assert.equal(pet.views.active.boardTheme, pet.registry.boardTheme);
    assert.equal(pet.views.idle.petMotion, 'idle');
    assert.equal(pet.views.idle.boardTheme, 'none');
    assert.equal(pet.views.resolve.petMotion, 'idle');
    assert.equal(pet.views.resolve.boardTheme, 'none');
  }
  assert.equal(motion.pointer.startsWith('Input.dispatchMouseEvent'), true, '施放必须走真实 Chrome 指针动作');
  assert.equal(motion.trials.length, catalog.length, '动作审计须按目录遍历全部宠物');
  for (const trial of motion.trials) {
    const pet = catalog.find((entry) => entry.id === trial.petId);
    const registry = audit.presentation.pets.find((entry) => entry.petId === trial.petId).registry;
    assert.equal(trial.kind, pet.kind);
    // casting：动作动画真实运行、computed transform 生效、棋盘主题尚未提前泄露。
    assert.equal(trial.casting.phase, 'casting');
    assert.equal(trial.casting.castingTimerActive, true);
    assert.equal(trial.casting.timerActive, true);
    assert.equal(trial.casting.phasePlan.castingMs, Math.min(registry.castingDurationMs, Math.max(1, Math.floor(10000 / 4))));
    assert.deepEqual(trial.casting.motionTokens.filter((token) => !token.endsWith('-static')), [registry.petMotion], `${trial.petId} 动作结构类须来自注册表 token`);
    assert.deepEqual(trial.casting.motionTokens.filter((token) => token.endsWith('-static')), [registry.staticPetMotion], `${trial.petId} 静态回退类须来自注册表 token`);
    assert.ok(trial.casting.animatedMotionNodes.length >= 1, `${trial.petId} casting 须有运行中的动作动画`);
    for (const node of trial.casting.animatedMotionNodes) {
      assert.match(node.cs.animationName, /^lab-/, `${trial.petId} 动作动画名须为 lab- 家族`);
      assert.equal(node.cs.animationPlayState, 'running', `${trial.petId} 动作须处于运行态`);
    }
    assert.ok(trial.casting.animatedMotionNodes.some((node) => /^matrix\(/.test(node.cs.transform)), `${trial.petId} 动作 computed transform 须生效`);
    assert.ok(trial.casting.boardThemeTokens.every((token) => token === 'none'), `${trial.petId} casting 棋盘主题类须全部为 none`);
    assert.ok(trial.casting.boardClass.includes('board--phase-casting'), `${trial.petId} 棋盘须带 casting 相位类`);
    assert.equal(trial.casting.themeLayerCount, 0, `${trial.petId} casting 不得出现主题层`);
    assert.equal(trial.casting.candidateCards, 0, `${trial.petId} casting 不得提前泄露候选区域`);
    assert.equal(trial.casting.preciseCards, 0, `${trial.petId} casting 不得提前泄露精准一对`);
    assert.equal(trial.casting.compassCount, 0, `${trial.petId} casting 不得提前泄露方向罗盘`);
    assert.equal(trial.casting.footprintCount, 0, `${trial.petId} casting 不得提前泄露脚印`);
    if (trial.kind === 'reveal') assert.equal(trial.casting.partnerFaceUp, false, `${trial.petId} casting 期间 partner 不得提前翻开`);
    // active：主题类来自注册表 token（动态 + 静态回退）。
    assert.equal(trial.active.phase, 'active');
    assert.ok(trial.active.boardClass.includes(`board-theme--${registry.boardTheme}`), `${trial.petId} active 棋盘须带注册表主题类`);
    assert.ok(trial.active.boardClass.includes(`board-theme--${registry.staticBoardTheme}`), `${trial.petId} active 棋盘须带静态回退主题类`);
    assert.ok(trial.active.boardClass.includes('board--phase-active'), `${trial.petId} 棋盘须带 active 相位类`);
    // resolve 后无残留。
    assert.equal(trial.residueAfterResolve.phase, 'idle');
    assert.equal(trial.residueAfterResolve.themeLayerCount, 0);
    assert.equal(trial.residueAfterResolve.motionClass, 'companion-motion');
    assert.equal(trial.residueAfterResolve.motionChildCount, 0);
    assert.equal(trial.residueAfterResolve.leaping, false);
  }
  // 三套结构各自出现：叶纹扫描（candidates）、八方向罗盘+脚印（direction）、精准双环/翼形连接（reveal）。
  const candidates = motion.trials.find((trial) => trial.kind === 'candidates');
  const direction = motion.trials.find((trial) => trial.kind === 'direction');
  const reveal = motion.trials.find((trial) => trial.kind === 'reveal');
  assert.ok(candidates && direction && reveal, '目录须覆盖 candidates/direction/reveal 三类演出');
  assert.ok(candidates.active.candidates.count >= 2, '叶纹扫描候选区域须出现');
  assert.deepEqual(candidates.active.candidates.tags, Array.from({ length: candidates.active.candidates.count }, () => '候选'));
  assert.equal(candidates.active.candidates.leafscanDisplay, 'block', '叶纹扫描层须显示');
  assert.equal(candidates.active.candidates.veinAnimation, 'lab-leafscan-sweep', '叶纹扫描须用 leafscan-sweep 动画');
  assert.equal(candidates.active.candidates.veinPlayState, 'running');
  assert.ok(direction.active.compass, '方向罗盘须出现');
  assert.ok(directions.includes(direction.active.compass.direction), '罗盘方向须为真实八方向');
  assert.ok(direction.active.compass.footprintCount >= 1, '八方向脚印须出现');
  assert.match(direction.active.compass.copy, /步/, '罗盘方向文字须保留');
  assert.match(direction.active.directionResult, /枚真实脚印/, '方向结果文字须保留');
  assert.equal(direction.active.compass.ringAnimation, 'lab-compass-breath', '罗盘须用 compass-breath 动画');
  assert.equal(direction.active.compass.footprintAnimation, 'lab-footprint-stamp', '脚印须用 footprint-stamp 动画');
  assert.match(direction.active.compass.needleTransform, /^matrix\(/, '罗盘指针须按真实方向旋转');
  assert.equal(reveal.active.precise.count, 2, '精准一对须恰好两卡');
  assert.deepEqual(reveal.active.precise.tags, ['精准一对', '精准一对']);
  assert.equal(reveal.active.precise.winglinkDisplay, 'block', '精准双环层须显示');
  assert.equal(reveal.active.precise.ringCount, 2, '须有内外精准双环');
  assert.equal(reveal.active.precise.wingCount, 2, '须有一对翼形');
  assert.equal(reveal.active.precise.ringAnimation, 'lab-winglink-pulse', '双环须用 winglink-pulse 动画');
  assert.equal(reveal.active.precise.beamAnimation, 'lab-winglink-beam', '连接须用 winglink-beam 动画');
  assert.ok(reveal.active.bridge, '翼形连接 bridge 须出现');
  assert.match(reveal.active.bridge.style, /rotate\(/, 'bridge 须按两卡几何旋转');
  assert.equal(reveal.active.bridge.animationName, 'lab-winglink-beam');
  assert.equal(reveal.active.partnerFaceUp, true, 'active 后 partner 须已照亮');
  // 三宠不得共用换皮：token、动画家族、companion 结构两两不同。
  assert.equal(motion.distinctness.petMotionTokens.length, catalog.length, '动作 token 须三套独立');
  assert.equal(motion.distinctness.boardThemeTokens.length, catalog.length, '主题 token 须三套独立');
  const families = motion.distinctness.castingAnimationFamilies;
  assert.equal(families.length, catalog.length);
  for (let a = 0; a < families.length; a += 1) {
    for (let b = a + 1; b < families.length; b += 1) {
      assert.deepEqual(families[a].filter((name) => families[b].includes(name)), [], `${motion.trials[a].petId} 与 ${motion.trials[b].petId} 动画名不得共用`);
    }
  }
  assert.equal(new Set(motion.distinctness.castingStructures.map((structure) => structure.join('+'))).size, catalog.length, 'companion 动作 DOM 结构须三套不同');
});

test('300ms 相位链实际时序、重开/换宠无残留与 reduced-motion 静态回退均来自真实 Chrome 证据', () => {
  const timing = audit.phaseTiming;
  const registry = audit.presentation.pets.find((entry) => entry.petId === timing.petId).registry;
  assert.equal(timing.requestedDurationMs, 300);
  assert.equal(timing.phasePlan.castingMs, Math.min(registry.castingDurationMs, Math.max(1, Math.floor(300 / 4))));
  assert.equal(timing.phasePlan.castingMs, 75, '300ms 实验的 casting 须为 75ms');
  assert.equal(timing.phasePlan.activeMs, 225, '300ms 实验的 active 须为 225ms');
  assert.equal(timing.phasePlan.castingMs + timing.phasePlan.activeMs, 300, '相位链不得改变总时长');
  assert.equal(timing.phasePlan.castingDurationMsToken, registry.castingDurationMs);
  assert.equal(timing.measured.resolveTrigger, 'LAB_ONLY.timer', '300ms 到点须由 LAB 定时器调用真实 resolvePetSkill');
  assert.ok(timing.measured.activeGapMs >= 70 && timing.measured.activeGapMs <= 250, `casting→active 实际间隔异常：${timing.measured.activeGapMs}ms`);
  assert.ok(timing.measured.resolveGapMs >= 300 && timing.measured.resolveGapMs <= 600, `casting→resolve 实际间隔异常：${timing.measured.resolveGapMs}ms`);
  assert.ok(timing.observedPhases.includes('active'), '轮询须实际观察到 active 相位');
  assert.ok(timing.observedPhases.includes('idle'), '轮询须观察到 resolve 后回到 idle');
  assert.ok(timing.samples.length >= 3, '时序采样须来自真实轮询');
  assert.equal(timing.residue.phase, 'idle', '300ms 自动 resolve 后须无残留');
  assert.equal(timing.residue.themeLayerCount, 0);
  assert.equal(timing.residue.timerActive, false);
  assert.equal(timing.residue.castingTimerActive, false);
  // 重开与换宠后：演出 DOM、两类 timer、相位全部无残留，清理链留痕。
  const cleanup = audit.cleanup;
  for (const [label, residue] of [['重开', cleanup.restart], ['换宠', cleanup.petSwitch.residue]]) {
    assert.equal(residue.phase, 'idle', `${label}后相位须回到 idle`);
    assert.equal(residue.timerActive, false, `${label}后 resolve timer 须清理`);
    assert.equal(residue.castingTimerActive, false, `${label}后 casting timer 须清理`);
    assert.equal(residue.themeLayerCount, 0, `${label}后主题层须移除`);
    assert.deepEqual(residue.boardThemeClasses, [], `${label}后不得残留主题类`);
    assert.equal(residue.candidateCards, 0, `${label}后不得残留候选结构`);
    assert.equal(residue.preciseCards, 0, `${label}后不得残留精准结构`);
    assert.equal(residue.compassCount, 0, `${label}后不得残留罗盘`);
    assert.equal(residue.footprintCount, 0, `${label}后不得残留脚印`);
    assert.equal(residue.motionClass, 'companion-motion', `${label}后动作层须复位`);
    assert.equal(residue.motionChildCount, 0, `${label}后动作节点须清空`);
    assert.equal(residue.leaping, false, `${label}后跃起类须移除`);
    assert.equal(residue.lastCleanup.reason, 'restart', `${label}走统一 restart 清理链`);
    assert.equal(residue.lastCleanup.performanceDomRemoved, true, `${label}须实际移除演出 DOM`);
  }
  assert.ok(catalog.some((pet) => pet.id === cleanup.petSwitch.toPetId), '换宠目标须为目录宠物');
  assert.notEqual(cleanup.petSwitch.toPetId, catalog[0].id, '换宠须切换到另一只宠物');
  // setEmulatedMedia reduced-motion：animationName=none，但静态高亮与文字全部保留。
  const reduced = audit.reducedMotion;
  assert.equal(reduced.emulated, 'reduce');
  assert.equal(reduced.pets.length, catalog.length, 'reduced-motion 审计须覆盖全部宠物');
  for (const pet of reduced.pets) {
    assert.equal(pet.matchMedia, true, `${pet.petId} 页面须实际进入 reduce`);
    const theme = pet.theme;
    if (pet.kind === 'candidates') {
      assert.equal(theme.candidates.veinAnimation, 'none', `${pet.petId} 叶纹扫描动画须为 none`);
      assert.equal(theme.candidates.count, 4, `${pet.petId} 候选区域须保留`);
      assert.deepEqual(theme.candidates.tags, Array.from({ length: theme.candidates.count }, () => '候选'), `${pet.petId} 候选文字须保留`);
      assert.equal(theme.candidates.leafscanDisplay, 'block', `${pet.petId} 静态高亮须保留`);
      assert.notEqual(theme.candidates.veinMintTransform, 'none', `${pet.petId} 静态叶纹须保持静态位移`);
    } else if (pet.kind === 'direction') {
      assert.ok(theme.compass, `${pet.petId} 罗盘须保留`);
      assert.ok(theme.compass.footprintCount >= 1, `${pet.petId} 脚印结构须保留`);
      assert.equal(theme.compass.ringAnimation, 'none', `${pet.petId} 罗盘动画须为 none`);
      assert.equal(theme.compass.footprintAnimation, 'none', `${pet.petId} 脚印动画须为 none`);
      assert.match(theme.compass.copy, /步/, `${pet.petId} 罗盘文字须保留`);
      assert.match(theme.directionResult, /枚真实脚印/, `${pet.petId} 方向结果文字须保留`);
    } else {
      assert.equal(theme.precise.count, 2, `${pet.petId} 精准一对须保留`);
      assert.deepEqual(theme.precise.tags, ['精准一对', '精准一对'], `${pet.petId} 精准文字须保留`);
      assert.equal(theme.precise.winglinkDisplay, 'block', `${pet.petId} 静态双环须保留`);
      assert.equal(theme.precise.ringAnimation, 'none', `${pet.petId} 双环动画须为 none`);
      assert.equal(theme.precise.beamAnimation, 'none', `${pet.petId} 连接动画须为 none`);
      assert.ok(theme.bridge, `${pet.petId} 翼形连接须保留`);
      assert.match(theme.bridge.style, /rotate\(/, `${pet.petId} 连接几何须保留`);
      assert.notEqual(theme.precise.wingATransform, 'none', `${pet.petId} 静态翼形须保持静态位移`);
      assert.equal(theme.partnerFaceUp, true, `${pet.petId} 照亮结果须保留`);
    }
  }
  assert.equal(reduced.restored.matchMedia, false, '媒体仿真须已清除');
  assert.ok(reduced.restored.animatedMotionNodeCount >= 1, '清除 reduce 后动作动画须回归');
});

test('演出截图真实产物：蒲瞳 active 既有图 + 三宠 casting + 逗号尾/团翼仔 active 全部 390×844', () => {
  const shots = audit.motionScreenshots.shots;
  assert.equal(audit.motionScreenshots.device, '390×844');
  assert.equal(audit.motionScreenshots.phaseProof.includes('setScriptExecutionDisabled 冻结页面脚本'), true, 'casting 截图须以脚本冻结方式钉住相位');
  assert.equal(audit.motionScreenshots.phaseProof.includes('phase===active'), true, '首图须以 active 相位前后双验方式采集');
  // 蒲瞳 active 既有图（skill-lab-390x844.png）作为证据首图 + 三宠 casting + 其余两宠 active，共 6 张。
  const expectedKeys = [
    ...catalog.map((pet) => `${pet.id}:casting`),
    ...catalog.map((pet) => `${pet.id}:active`),
  ].sort();
  assert.deepEqual(shots.map((shot) => `${shot.petId}:${shot.phase}`).sort(), expectedKeys, '截图须覆盖全部宠物 casting 与 active');
  // 回归（驳回教训）：motionScreenshots 首图 phase 不得为 casting，且与同宠 casting 图相位不同。
  const first = shots[0];
  assert.equal(first.phase, 'active', 'motionScreenshots 首图 phase 不得为 casting');
  assert.equal(first.fileName, 'skill-lab-390x844.png', '蒲瞳 active 既有图须为证据首图');
  assert.equal(first.relativePath, 'design/skill-lab/skill-lab-390x844.png', '蒲瞳 active 首图路径须与登记一致');
  const samePetCasting = shots.find((shot) => shot.petId === first.petId && shot.phase === 'casting');
  assert.ok(samePetCasting, '蒲瞳 casting 截图须存在');
  assert.notEqual(first.phase, samePetCasting.phase, '蒲瞳 active 首图与 casting 图不得同相位');
  // 首图 DOM/computed-style 证据：候选卡与叶纹扫描主题在采集时真实出现。
  assert.ok(first.dom, '首图须带 DOM/computed-style 相位证据');
  assert.equal(first.dom.phase, 'active', '首图采集时相位须为 active');
  assert.equal(first.dom.phaseVerifiedAfterCapture, 'active', '首图采集完成后相位须复核为 active（不得为 casting）');
  assert.ok(first.dom.candidateCards >= 2, '首图须实际出现候选卡');
  assert.deepEqual(first.dom.candidateTags, Array.from({ length: first.dom.candidateCards }, () => '候选'), '首图候选文字标签须保留');
  assert.equal(first.dom.leafscanDisplay, 'block', '首图叶纹扫描层须显示');
  assert.equal(first.dom.veinAnimation, 'lab-leafscan-sweep', '首图叶纹扫描动画须为 leafscan-sweep');
  assert.equal(first.dom.veinPlayState, 'running', '首图叶纹扫描须处于运行态');
  const firstRegistry = audit.presentation.pets.find((entry) => entry.petId === first.petId).registry;
  assert.ok(first.dom.boardThemeTokens.includes(firstRegistry.boardTheme), '首图棋盘须带注册表叶纹主题类');
  assert.ok(first.dom.boardThemeTokens.includes(firstRegistry.staticBoardTheme), '首图棋盘须带静态回退主题类');
  assert.ok(first.dom.boardThemeTokens.some((token) => token !== 'none'), '首图棋盘主题不得全部为 none');
  // 首宠 casting 落在 design/skill-lab 目录内，其余四张按登记路径直接落在 design 目录。
  const slug = (petId) => petId.replace(/-/g, '');
  assert.equal(shots.find((shot) => shot.petId === catalog[0].id && shot.phase === 'casting').relativePath, `design/skill-lab/skill-lab-${slug(catalog[0].id)}-casting-390x844.png`);
  for (const pet of catalog.slice(1)) {
    for (const phase of ['casting', 'active']) {
      const shot = shots.find((entry) => entry.petId === pet.id && entry.phase === phase);
      assert.ok(shot, `缺少 ${pet.id} ${phase} 截图`);
      assert.equal(shot.relativePath, `design/skill-lab-${slug(pet.id)}-${phase}-390x844.png`, `${pet.id} ${phase} 截图路径须与登记一致`);
    }
  }
  for (const shot of shots) {
    const filePath = path.join(project, shot.relativePath);
    assert.ok(existsSync(filePath), `缺少截图文件 ${shot.relativePath}`);
    const png = readFileSync(filePath);
    assert.ok(png.subarray(0, 8).equals(pngSignature), `${shot.relativePath} PNG 签名错误`);
    assert.equal(png.subarray(12, 16).toString('ascii'), 'IHDR', `${shot.relativePath} 缺少 IHDR`);
    assert.equal(png.readUInt32BE(16), 390, `${shot.relativePath} 宽须为 390`);
    assert.equal(png.readUInt32BE(20), 844, `${shot.relativePath} 高须为 844`);
    assert.ok(png.includes(Buffer.from('IDAT')), `${shot.relativePath} 缺少 IDAT`);
    assert.ok(png.length > 10000, `${shot.relativePath} 截图过小`);
    assert.equal(png.length, shot.bytes, `${shot.relativePath} 字节数须与审计记录一致`);
    assert.equal(shot.width, 390);
    assert.equal(shot.height, 844);
  }
  // 蒲瞳既有 active 截图（audit.screenshot）保持原文件名并仍被真实核验；相位证据必须为 active。
  assert.equal(audit.screenshot.fileName, 'skill-lab-390x844.png');
  assert.equal(audit.screenshot.phase, 'active', '蒲瞳既有首图审计相位须为 active（不得为 casting）');
  assert.ok(audit.screenshot.dom, 'audit.screenshot 须带首图 DOM/computed-style 相位证据');
  assert.equal(audit.screenshot.dom.phase, 'active');
  assert.equal(audit.screenshot.dom.phaseVerifiedAfterCapture, 'active');
  assert.ok(audit.screenshot.dom.candidateCards >= 2, 'audit.screenshot 首图须实际出现候选卡');
  assert.equal(audit.screenshot.dom.leafscanDisplay, 'block');
  assert.equal(audit.screenshot.dom.veinAnimation, 'lab-leafscan-sweep');
  assert.equal(audit.screenshot.width, 390);
  assert.equal(audit.screenshot.height, 844);
  assert.ok(audit.screenshot.bytes > 10000);
  assert.equal(audit.screenshot.bytes, first.bytes, 'audit.screenshot 与 motionScreenshots 首图须为同一真实文件');
});

test('真实 Chrome motionEvidence：三宠本体 transform 前后差分、演出期 will-change 与跨相位节点身份保留', () => {
  const motionEvidence = audit.motionEvidence;
  assert.equal(motionEvidence.effectDurationMs, 3000, '本体差分审计须在 LAB 默认 3000ms 档采集');
  assert.ok(motionEvidence.transformThreshold > 0 && motionEvidence.transformThreshold < 1, 'transform 差分阈值须为正小数');
  assert.match(motionEvidence.method, /getComputedStyle[^\n]*transform/i, '差分方法须声明 getComputedStyle transform 双点采样');
  assert.equal(motionEvidence.trials.length, catalog.length, '本体差分审计须按目录遍历全部宠物');
  for (const trial of motionEvidence.trials) {
    const pet = catalog.find((entry) => entry.id === trial.petId);
    assert.ok(pet, `未知宠物：${trial.petId}`);
    assert.equal(trial.kind, pet.kind);
    // 三宠本体 casting/active 两相位前后差分均须超过阈值：本体动作真实在动，不是只换高亮。
    for (const phase of ['casting', 'active']) {
      const transform = trial.transform[phase];
      assert.equal(transform.samples.length, 2, `${trial.petId} ${phase} 须采前后两个 transform 样本`);
      assert.ok(transform.samples.every((sample) => /^matrix\(/.test(sample)), `${trial.petId} ${phase} 样本须为 computed matrix`);
      assert.ok(transform.at[0] < transform.at[1], `${trial.petId} ${phase} 采样时序须递增`);
      assert.ok(transform.delta > motionEvidence.transformThreshold, `${trial.petId} ${phase} 本体 transform 前后差分须超过阈值`);
    }
    assert.match(trial.transform.animationName, /^lab-/, `${trial.petId} 本体动画名须为 lab- 家族`);
    // will-change：仅在演出期（casting/active）设置为 transform/opacity，resolve 与重开后撤回 auto。
    assert.equal(trial.willChange.casting, 'transform, opacity', `${trial.petId} casting 须设置 will-change`);
    assert.equal(trial.willChange.active, 'transform, opacity', `${trial.petId} active 须保持 will-change`);
    assert.equal(trial.willChange.afterResolve, 'auto', `${trial.petId} resolve 后 will-change 须撤回 auto`);
    assert.equal(trial.willChange.afterRestart, 'auto', `${trial.petId} 重开后 will-change 须撤回 auto`);
    // 跨相位节点身份：棋盘/本体/动作层/全部卡与顺序在 casting/active/resolve 三点为同一批节点。
    const reuse = trial.nodeReuse;
    assert.ok(reuse.cardCount >= 20, `${trial.petId} 审计须覆盖整块棋盘卡数`);
    for (const key of ['board', 'companion', 'motion', 'allCards', 'order']) {
      assert.equal(reuse.identity[key], true, `${trial.petId} 跨相位 ${key} 节点身份须保留`);
    }
    assert.match(reuse.identityCheckedBy, /===/, `${trial.petId} 身份复核须用 JS 节点引用 === 比较`);
    // 演出期零 src 赋值：本体动作不得靠重写 img.src 实现。
    assert.equal(trial.srcAssignmentsDuringPerformance, 0, `${trial.petId} 演出期不得写 img.src`);
  }
});

test('keyed 局部 patch 审计：candidate/direction/reveal 只改真实 effect 触达的卡，非整块重建', () => {
  for (const trial of audit.motionEvidence.trials) {
    const pet = catalog.find((entry) => entry.id === trial.petId);
    const effectTrial = audit.petTrials.find((entry) => entry.petId === trial.petId);
    const mutations = trial.nodeReuse.contentMutations;
    const changedIds = Object.keys(mutations.changed);
    assert.deepEqual(changedIds.slice().sort(), mutations.allowed.slice().sort(), `${trial.petId} 实际内容变化的卡须与允许集合一致`);
    assert.equal(mutations.unchangedCards + changedIds.length, trial.nodeReuse.cardCount, `${trial.petId} 未变卡数 + 变化卡数须守恒为总卡数`);
    if (pet.kind === 'candidates') {
      assert.deepEqual(mutations.allowed.slice().sort(), effectTrial.effect.candidateIds.slice().sort(), 'candidates 只有候选卡可被藤蔓缠上');
      for (const [cardId, record] of Object.entries(mutations.changed)) {
        assert.equal(record.count, 2, `${cardId} 须恰有缠上与退去两条变更记录`);
        assert.equal(record.records.length, 2, `${cardId} 变更记录须成对`);
      }
    } else if (pet.kind === 'direction') {
      assert.deepEqual(mutations.allowed, [], 'direction 演出不得修改任何卡内容（罗盘与脚印都在棋盘装饰层）');
      assert.equal(mutations.unchangedCards, trial.nodeReuse.cardCount, 'direction 全部卡内容须不变');
    } else {
      // reveal：只有 anchor 与 partner 两卡受影响，未涉及的卡严格不变。
      assert.deepEqual(mutations.allowed, [effectTrial.effect.anchorId, effectTrial.effect.partnerId], 'reveal 只允许 anchor 与 partner 变化');
      assert.equal(mutations.unchangedCards, trial.nodeReuse.cardCount - 2, 'reveal 未影响卡片须全部不变');
    }
  }
});

test('src 防闪动边界：相同宠物 data URI 零重复写入、演出期零赋值、换宠赋值全为内嵌 PNG', () => {
  const probe = audit.srcProbe;
  assert.match(probe.probe, /defineProperty/, '须用只读计数包装真实探测 img.src 赋值');
  assert.equal(probe.behaviorUnchanged, true, '探测不得改变 img.src 原行为');
  assert.equal(probe.redundantAssignments, 0, '相同宠物 data URI 不得重复写入 src（零冗余赋值）');
  assert.equal(probe.duringPerformanceAssignments, 0, '演出期间不得写 img.src');
  assert.equal(probe.distinctConsecutiveValues, true, '连续赋值须指向不同宠物（无同值回写）');
  assert.ok(probe.log.length >= 1, 'src 赋值须留有真实轨迹');
  for (const entry of probe.log) {
    assert.equal(entry.sameAsCurrent, false, `第 ${entry.at}ms 赋值不得与当前值相同`);
    assert.equal(entry.phase, 'idle', 'img.src 赋值只允许发生在 idle 换宠');
    assert.match(entry.valueHash, /BORw0KGgo/, '写入值须为 PNG data URI 内容');
    assert.ok(entry.valueLength > 1000, '写入值须为完整内嵌 data URI');
  }
  // 换宠轨迹覆盖目录全部宠物：同一宠物可被切回，但每次都伴随真实换宠，从不与当前值重复。
  assert.equal(new Set(probe.log.map((entry) => entry.valueHash)).size, catalog.length, '换宠赋值须覆盖目录全部宠物');
});

test('LAB 慢放默认 3000ms 与 1200/3000/6000 三档预设：定时真实 resolve、生产注册表 1200 未改、重播走真实调用链', () => {
  const replay = audit.replay;
  assert.equal(replay.defaultEffectDurationMs, 3000, 'LAB 慢放默认效果时长须为 3000ms');
  assert.deepEqual(replay.presets.map((preset) => preset.ms), [1200, 6000, 3000], '预设须为 1200/6000/3000 三档');
  for (const preset of replay.presets) {
    assert.equal(preset.effectDuration, preset.ms, `${preset.ms} 预设须真实写入效果时长`);
    assert.equal(preset.ariaPressed, 'true', `${preset.ms} 预设按钮须处于选中态`);
    assert.equal(preset.input, String(preset.ms), `${preset.ms} 预设须同步时长输入框`);
  }
  // 预设档位由 LAB 定时器在预设毫数附近触发真实 resolvePetSkill。
  for (const timed of replay.timed) {
    assert.ok(replay.presets.some((preset) => preset.ms === timed.presetMs), `定时收尾须对应真实预设档：${timed.presetMs}`);
    assert.equal(timed.requestedDurationMs, timed.presetMs);
    assert.equal(timed.resolveTrigger, 'LAB_ONLY.timer');
    assert.ok(
      timed.resolveGapMs >= timed.presetMs && timed.resolveGapMs <= timed.presetMs + 60,
      `${timed.presetMs}ms 预设须在 60ms 容差内准时真实 resolve：实际 ${timed.resolveGapMs}ms`,
    );
  }
  // 慢放只属于 LAB：生产注册表 resolveAfterMs 三宠仍为 1200，与构建时编译产物逐字一致。
  for (const pet of audit.presentation.pets) {
    const compiled = evidence.skillPresentation.pets.find((entry) => entry.petId === pet.petId);
    assert.ok(compiled, `编译演出证据缺少 ${pet.petId}`);
    assert.equal(pet.registry.resolveAfterMs, 1200, `${pet.petId} 生产注册表 resolveAfterMs 须保持 1200（LAB 慢放不得改动生产时长）`);
    assert.equal(pet.registry.resolveAfterMs, compiled.resolveAfterMs, `${pet.petId} 页面注册表须与编译注册表一致`);
  }
  // 重播真实调用链：保存首卡快照后经 newRound 重走 selectCard/canUsePetSkill/usePetSkill。
  const run = replay.replay;
  assert.ok(catalog.some((pet) => pet.id === run.petId), '重播宠物须来自目录');
  assert.equal(run.deterministic, true, '重播须确定性复现');
  assert.equal(run.effectIdenticalToFirstRun, true, '重播 effect 须与首次运行完全一致');
  assert.ok(Number.isInteger(run.level) && run.level >= 1, '重播关卡须为真实关卡');
  assert.ok(Number.isInteger(run.seed), '重播种子须为整数');
  const fingerprintEntries = run.fingerprint.split('|');
  assert.equal(fingerprintEntries.length, audit.motionEvidence.trials[0].nodeReuse.cardCount, '重播指纹须覆盖整块棋盘');
  for (const entry of fingerprintEntries) {
    assert.match(entry, /^card-\d+:[^:]+:(?:true|false)$/, `指纹条目格式错误：${entry}`);
  }
  assert.ok(fingerprintEntries[0].startsWith(`${run.firstCardId}:`), '指纹首条须为重播首卡');
  assert.ok(fingerprintEntries[0].endsWith(':true'), '首卡须真实翻开');
  assert.ok(fingerprintEntries.slice(1).every((entry) => entry.endsWith(':false')), '其余卡须保持背面');
  const trace = run.callTrace;
  assert.equal(trace.selectCard.id, run.firstCardId, '重播须真实调用 selectCard');
  assert.equal(trace.selectCard.changed, true, '重播首翻须真实改变局面');
  assert.deepEqual(trace.selectCard.selectedIds, [run.firstCardId], '重播选中集须只含首卡');
  assert.equal(trace.canUsePetSkill.petId, run.petId, '重播须真实调用 canUsePetSkill');
  assert.equal(trace.canUsePetSkill.result, true, '重播施放前守卫须放行');
  assert.equal(trace.usePetSkill.petId, run.petId, '重播须真实调用 usePetSkill');
  assert.equal(trace.usePetSkill.changed, true, '重播施放须真实生效');
  assert.equal(trace.usePetSkill.energyBefore, 1, '重播施放前能量须为 1');
  assert.equal(trace.usePetSkill.energyAfter, 0, '重播施放须真实耗尽能量');
  const replayPet = catalog.find((pet) => pet.id === run.petId);
  assert.equal(trace.usePetSkill.effectKind, replayPet.kind, '重播 effect 类型须与目录一致');
  assert.ok(trace.replayEvents.includes('start'), '重播须发出 start 事件');
  assert.deepEqual(run.energy, { before: 1, after: 0 }, '重播须真实耗尽共鸣能量');
  assert.equal(run.cleanup.manual.reason, 'resolve:manual', '手动收尾须走真实 resolve 清理链');
  assert.equal(run.cleanup.manual.clean, true, '手动收尾后须干净');
  assert.equal(run.cleanup.automatic.trigger, 'LAB_ONLY.timer', '自动收尾须由 LAB 定时器触发真实 resolve');
  assert.equal(run.cleanup.automatic.clean, true, '自动收尾后须干净');
});

test('蒲瞳原创枝桠分镜审计：manifest 与磁盘素材逐字节复核、分镜顺序、藤蔓退去留叶印、候选可读与两张新截图', () => {
  const story = audit.putongStoryboard;
  assert.equal(story.petId, candidatesPet.id, '枝桠分镜须属于 candidates 宠物');
  assert.equal(story.kind, 'candidates');
  assert.match(story.storyboard, /转身/);
  assert.match(story.storyboard, /枝桠/);
  assert.match(story.storyboard, /缠绕/);
  assert.match(story.storyboard, /叶印/);
  // 分镜 manifest 与磁盘清单逐字比对：阶段 id/透明度/时长占比全部一致。
  const slug = story.petId.replace(/-/g, '');
  let manifestText = readFileSync(path.join(root, 'motion-assets', slug, 'manifest.json'), 'utf8');
  if (manifestText.charCodeAt(0) === 0xFEFF) manifestText = manifestText.slice(1);
  const manifest = JSON.parse(manifestText);
  assert.equal(story.manifest.relativePath, `design/skill-lab/motion-assets/${slug}`);
  assert.equal(story.manifest.petMotion, manifest.petMotion);
  assert.equal(story.manifest.boardTheme, manifest.boardTheme);
  const petSequence = manifest.sequences[manifest.petMotion];
  const boardSequence = manifest.sequences[manifest.boardTheme];
  const petStages = petSequence.stages;
  const boardStages = [...boardSequence.stages, boardSequence.final];
  assert.equal(story.manifest.petStages.length, petStages.length, '本体生长须为三阶段');
  assert.equal(story.manifest.boardStages.length, boardStages.length, '藤蔓缠绕须为三阶段 + 退去留叶印');
  for (const [storyStage, manifestStage] of [
    ...story.manifest.petStages.map((stage, index) => [stage, petStages[index]]),
    ...story.manifest.boardStages.map((stage, index) => [stage, boardStages[index]]),
  ]) {
    assert.equal(storyStage.id, manifestStage.id, `阶段 id 须一致：${manifestStage.id}`);
    assert.equal(storyStage.opacity, manifestStage.opacity, `${manifestStage.id} 透明度须一致`);
    assert.equal(storyStage.durationRatio, manifestStage.durationRatio, `${manifestStage.id} 时长占比须一致`);
  }
  assert.match(story.manifest.assetIntegrity, /SHA-256/, '审计须声明逐字节 SHA-256 复核');
  // 素材真实存在且与 manifest 逐字节一致：PNG（页面内嵌）与 SVG（同几何矢量源）都复核。
  for (const [name, meta] of Object.entries(manifest.assets)) {
    const filePath = path.join(root, 'motion-assets', slug, name);
    assert.ok(existsSync(filePath), `缺少素材文件：${name}`);
    const bytes = readFileSync(filePath);
    assert.equal(bytes.length, meta.bytes, `${name} 字节数须与 manifest 一致`);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), meta.sha256, `${name} SHA-256 须与 manifest 一致`);
    assert.match(meta.kind, /^(png|svg)$/);
  }
  // 原创矢量源：生成器哈希与 manifest 登记一致，SVG 与 PNG 出自同一几何模型、零外部素材。
  const generatorPath = path.join(root, 'motion-assets', slug, manifest.generator);
  assert.ok(existsSync(generatorPath), '缺少矢量生成器 generate.mjs');
  assert.equal(
    createHash('sha256').update(readFileSync(generatorPath)).digest('hex'),
    manifest.generator_sha256,
    'generate.mjs SHA-256 须与 manifest 登记一致',
  );
  assert.match(manifest.source_policy, /零外部素材|零网络/);
  // 分镜顺序：三阶段本体生长 → 三阶段藤蔓缠绕 → 退去留叶印。
  assert.deepEqual(story.stageOrder.petMotion, petStages.map((stage) => stage.id));
  assert.deepEqual(story.stageOrder.boardTheme, boardStages.map((stage) => stage.id));
  assert.equal(story.stageOrder.boardTheme.at(-1), 'leaf-print', '分镜末阶段须为退去留叶印');
  // 成荫阶段 + 真实 2D 转身（matrix3d rotateY 合成，不冒充新背面立绘）。
  const growth = story.growth;
  assert.equal(growth.stageId, petStages.at(-1).id, '生长审计须取成荫末阶段');
  assert.equal(growth.stageOpacity, petStages.at(-1).opacity);
  assert.equal(growth.natural.width, petSequence.canvas.width);
  assert.equal(growth.natural.height, petSequence.canvas.height);
  assert.equal(growth.turn.matrix3d, true, '转身须为 matrix3d 2D rotateY 合成');
  assert.ok(growth.turn.samples.length >= 2, '转身须有前后样本');
  assert.ok(growth.turn.samples.every((sample) => sample.startsWith('matrix3d(')), '转身样本须为 matrix3d');
  assert.ok(growth.turn.delta > audit.motionEvidence.transformThreshold, '转身前后差分须超过阈值');
  assert.equal(growth.srcMatchesManifest, true, '成荫阶段页面展示 src 须与磁盘 PNG 逐字节一致');
  assert.ok(growth.candidates.count >= 2, '成荫阶段候选区域须出现');
  assert.deepEqual(growth.candidates.tags, Array.from({ length: growth.candidates.count }, () => '候选'));
  assert.equal(growth.candidates.vineStageId, boardStages[2].id, '候选卡藤蔓须处于满缠阶段');
  // 藤蔓退去留半透明叶印，候选卡保持可读。
  const leafMark = story.leafMark;
  assert.equal(leafMark.stageId, 'leaf-print', '退去阶段须为 leaf-print');
  assert.equal(leafMark.stageOpacity, boardSequence.final.opacity, '叶印须为半透明');
  assert.equal(leafMark.natural.width, boardSequence.canvas.width);
  assert.equal(leafMark.srcMatchesManifest, true, '叶印阶段页面展示 src 须与磁盘 PNG 逐字节一致');
  assert.ok(leafMark.candidates.count >= 2, '叶印阶段候选区域须保留');
  assert.equal(leafMark.candidates.ariaReadable, true, '叶印阶段候选卡须保持可读');
  // 几何契约：层锚回宠物头部、完整位于面板内、无负坐标、不被视口裁切、层尺寸铺满演出层。
  for (const layer of [growth, leafMark]) {
    const geometry = layer.geometry;
    assert.ok(
      Math.abs(geometry.centerDelta.dx) <= 3 && Math.abs(geometry.centerDelta.dy) <= 3,
      `${layer.stageId} 枝桠层中心须锚回宠物头部（≤3px）`,
    );
    assert.equal(geometry.insidePanel, true, `${layer.stageId} 枝桠层须完整位于 companion 面板内`);
    assert.equal(geometry.nonNegative, true, `${layer.stageId} 枝桠层不得有负坐标`);
    assert.equal(geometry.unclipped, true, `${layer.stageId} 枝桠层不得被视口裁切`);
    assert.ok(geometry.branch.width >= 88 && geometry.branch.height >= 88, `${layer.stageId} 枝桠层尺寸须铺满演出层（≥88px）`);
  }
  assert.match(story.geometryContract, /≤3px/, '几何契约须登记中心偏差上限');
  // 两张新截图：枝桠生长与叶印，均为 390×844 真实 PNG 且字节数与审计一致。
  assert.equal(story.shots.length, 2);
  const expectedShots = ['branch-growth', 'leaf-mark'];
  for (const [shot, label] of story.shots.map((value, index) => [value, expectedShots[index]])) {
    assert.equal(shot.petId, story.petId);
    assert.equal(shot.phase, 'active', `${label} 截图须在 active 相位采集`);
    assert.equal(shot.fileName, `skill-lab-${slug}-${label}-390x844.png`);
    assert.equal(shot.relativePath, `design/skill-lab/${shot.fileName}`);
    assert.equal(shot.width, 390);
    assert.equal(shot.height, 844);
    const filePath = path.join(root, shot.fileName);
    assert.ok(existsSync(filePath), `缺少分镜截图：${shot.fileName}`);
    const png = readFileSync(filePath);
    assert.ok(png.subarray(0, 8).equals(pngSignature), `${shot.fileName} PNG 签名错误`);
    assert.equal(png.subarray(12, 16).toString('ascii'), 'IHDR', `${shot.fileName} 缺少 IHDR`);
    assert.equal(png.readUInt32BE(16), 390, `${shot.fileName} 宽须为 390`);
    assert.equal(png.readUInt32BE(20), 844, `${shot.fileName} 高须为 844`);
    assert.ok(png.includes(Buffer.from('IDAT')), `${shot.fileName} 缺少 IDAT`);
    assert.ok(png.length > 10000, `${shot.fileName} 截图过小`);
    assert.equal(png.length, shot.bytes, `${shot.fileName} 字节数须与审计记录一致`);
  }
  assert.match(story.residue, /无残留/, '分镜结束后须无演出残留');
  assert.match(story.visualReview, /人工复核/, '审计须声明画面质量由人工复核');
});

test('真实 Chrome 音频试听审计：用户手势播放、BGM 循环回绕、音量独立持久、可解码且不接游戏规则', () => {
  const audioAudit = audit.audio;
  assert.equal(audioAudit.labOnly, true);
  assert.equal(audioAudit.wiredToGameRules, false, '音频面板不得接入游戏规则');
  assert.match(audioAudit.userGesture, /^Input\.dispatchMouseEvent/, '播放须由真实 Chrome 指针事件触发');
  assert.match(audioAudit.autoplayPolicyOverride, /未使用/, '不得用 autoplay 策略参数绕过手势要求');
  const before = audioAudit.noAudioBeforeUserClick;
  assert.deepEqual(before.playingIds, [], '用户点击前不得有任何播放中的音频');
  assert.equal(before.currentId, null, '用户点击前不得有当前素材');
  assert.equal(before.audioElementsAfterGameInteractions, 0, '游戏交互（翻牌/施放技能/重开）不得产生音频元素');
  assert.equal(audioAudit.trials.length, 15, '试听审计须覆盖全部 15 条素材');
  for (const trial of audioAudit.trials) {
    const entry = audioManifest.assets.find((item) => item.id === trial.id);
    assert.ok(entry, `未知试听素材：${trial.id}`);
    assert.equal(trial.group, entry.group);
    assert.equal(trial.srcMatchesEmbed, true, `${trial.id} 播放 src 须与页面内嵌 data URI 一致`);
    assert.match(trial.srcPrefix, /^data:audio\/mpeg;base64,SUQz/, `${trial.id} src 前缀须为内嵌 MP3（ID3 头）`);
    assert.equal(trial.error, null, `${trial.id} 播放不得报错`);
    assert.equal(trial.readyState, 4, `${trial.id} 须解码就绪`);
    assert.ok(Math.abs(trial.duration - entry.duration_seconds) < 1e-3, `${trial.id} 时长须与 manifest 一致`);
    assert.ok(trial.advanced.to > trial.advanced.from, `${trial.id} 播放须真实推进`);
    assert.equal(trial.pausedStable.stable, true, `${trial.id} 暂停须稳定`);
    assert.equal(trial.stopped.paused, true, `${trial.id} 停止须暂停`);
    assert.equal(trial.stopped.currentTime, 0, `${trial.id} 停止须归零 currentTime`);
    assert.equal(trial.currentIdTracked, true, `${trial.id} 面板状态须跟踪`);
    assert.equal(trial.userGesture, 'Input.dispatchMouseEvent', `${trial.id} 须由指针手势触发`);
  }
  // BGM 循环回绕与 15 条音量独立持久。
  const loopWrap = audioAudit.loopWrap;
  assert.equal(loopWrap.wrapped, true, 'BGM 循环须真实回绕');
  assert.ok(loopWrap.currentTimeAfterWrap < 1, '回绕后 currentTime 须从头开始');
  assert.equal(loopWrap.stoppedAfterWrap, true, '回绕后停止须干净');
  assert.equal(audioAudit.volumePersistence.length, 15);
  for (const volume of audioAudit.volumePersistence) {
    assert.equal(volume.actualVolume, volume.expectedVolume, `${volume.id} 音量须独立持久生效`);
    assert.equal(volume.paused, true, `${volume.id} 审计结束时须已暂停`);
    assert.equal(volume.currentTime, 0, `${volume.id} 审计结束时须归零`);
  }
  const decode = audioAudit.decode;
  assert.match(decode.engine, /decodeAudioData/, '解码须走真实 WebAudio 管线');
  assert.equal(decode.entries.length, 15, '全部素材须真实解码');
  for (const decoded of decode.entries) {
    assert.ok(decoded.bytes > 1000, `${decoded.id} 解码字节数须为真实 MP3`);
    assert.ok(decoded.duration > 0, `${decoded.id} 解码时长须为正`);
    assert.ok(decoded.sampleRate >= 8000, `${decoded.id} 采样率须真实`);
  }
  assert.match(audioAudit.claimScope, /听感/, '审计须声明听感与配乐选择由用户决定');
});

test('README 写明慢放/重播/性能边界：keyed 局部 patch、src 防闪动、will-change、预设与生产 1200 未改', () => {
  for (const text of [
    'keyed', '局部 patch', 'src 防闪动', '零冗余赋值', '演出期',
    'will-change', 'auto', '3000ms', '1200/3000/6000', '预设',
    '重播', 'newRound', 'selectCard', 'canUsePetSkill', 'usePetSkill',
    'resolveAfterMs', '1200', '不改生产', '枝桠', '矢量源', '背面立绘',
    'node --test design/skill-lab/motion-assets/putong/assets.test.mjs',
    'node --test design/skill-lab/skill-lab-motion.test.mjs',
  ]) assert.ok(readme.includes(text), `README missing ${text}`);
  assert.match(readme, /实验室慢放[\s\S]{0,60}不改生产|慢放[\s\S]{0,40}不(?:会|得)改变?生产/, 'README 须明确 LAB 慢放不改生产时长');
  assert.doesNotMatch(readme, /慢放[\s\S]{0,40}生产(已|会)(支持|改成|变为)/, '不得声称实验室慢放已改变生产时长');
  assert.doesNotMatch(readme, /音频面板[^\n]{0,40}接入游戏/, '不得声称把音频面板接入游戏');
});

test('README 写明音频试听入口、素材选择方式与只接试听的原创候选边界', () => {
  for (const text of [
    '音频试听', 'data:audio/mpeg', 'media-src data:', 'audio/manifest.json',
    'audio/generate.py', 'node --test design/skill-lab/audio/audio.test.mjs',
    '原创候选', '不接游戏规则', '无自动播放', '点击「播放」', '停止即暂停并归零',
    'node design/skill-lab/build.mjs', 'node --test design/skill-lab/skill-lab.test.mjs',
  ]) assert.ok(readme.includes(text), `README missing ${text}`);
});

test('README 写明直接打开、实验边界、验收命令和后续生产实施流程', () => {
  for (const text of [
    'file://', 'index.html', 'labOnly', 'productionWriteback', '绝不自动写回',
    '候选数量', '效果时长', 'usePetSkill', 'resolvePetSkill', 'node design/skill-lab/build.mjs',
    'node design/skill-lab/chrome-audit.mjs', 'node --test design/skill-lab/skill-lab.test.mjs',
    '生产实施流程', 'Vitest', '微信开发者工具',
  ]) assert.ok(readme.includes(text), `README missing ${text}`);
  assert.doesNotMatch(readme, /自动写回小程序后/);
});


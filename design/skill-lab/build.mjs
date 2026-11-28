// 独立 H5 宠物技能实验室构建器。
// 宠物 tabs / 名称 / 数量全部由真实 PET_CATALOG（utils/pets.ts）+
// PET_SKILL_PRESENTATIONS（演出注册表）+ PET_IMAGE_MAP（assets/manifest.ts）生成，
// 构建器与页面均不写死任何宠物 id；新增宠物只需扩展领域目录/资产/技能与演出注册表。
// 只读取 miniprogram 源码；tsc 输出和全部写入均限制在 design/skill-lab。
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(root, '../..');
const require = createRequire(import.meta.url);
const ENTRY = 'miniprogram/components/shared/view-models.ts';

function compileRuntime() {
  const runtime = mkdtempSync(path.join(root, '.runtime-'));
  const tsc = path.join(project, 'node_modules/typescript/bin/tsc');
  const entries = [
    ENTRY,
    'miniprogram/utils/game.ts',
    'miniprogram/utils/pet-skills.ts',
    'miniprogram/utils/pets.ts',
    'miniprogram/utils/challenge.ts',
  ].map((file) => path.join(project, file));
  const result = spawnSync(process.execPath, [
    tsc, ...entries, '--ignoreConfig', '--target', 'ES2020', '--module', 'commonjs',
    '--outDir', runtime, '--skipLibCheck', '--esModuleInterop',
  ], { cwd: project, stdio: 'inherit' });
  if (result.status !== 0) {
    rmSync(runtime, { recursive: true, force: true });
    throw new Error(`真实 runtime 编译失败（tsc exit ${String(result.status)}）`);
  }
  return {
    runtime,
    game: require(path.join(runtime, 'utils/game.js')),
    petSkills: require(path.join(runtime, 'utils/pet-skills.js')),
    pets: require(path.join(runtime, 'utils/pets.js')),
    challenge: require(path.join(runtime, 'utils/challenge.js')),
    viewModels: require(path.join(runtime, 'components/shared/view-models.js')),
    skillPresentation: require(path.join(runtime, 'components/shared/skill-presentation.js')),
  };
}

function randomFor(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function ownedMeta(api, petId) {
  let meta = api.pets.createPetMeta();
  for (let level = 1; level <= 10; level += 1) {
    meta = api.pets.applyLevelReward(meta, {
      won: true, level, finalScore: 500 + level, previousBest: null,
    }).meta;
  }
  for (const pet of api.pets.PET_CATALOG) {
    const result = api.pets.redeemPet(meta, pet.id, 10);
    if (!result.ok) throw new Error(`真实宠物夹具失败：${pet.id}/${result.reason}`);
    meta = result.meta;
  }
  return api.pets.equipPet(meta, petId);
}

// 构建时也真实执行生产函数，证据随页面嵌入；不是手抄 fixture。
function smokeProduction(api) {
  const config = api.challenge.requireLevelConfig(6);
  const initial = api.game.endPreview(api.game.createGameForLevel(config, randomFor(20261120)));
  const anchored = api.game.selectCard(initial, initial.cards[0].id);
  const meta = ownedMeta(api, api.pets.PET_CATALOG[0].id);
  if (!api.petSkills.canUsePetSkill(meta, anchored)) throw new Error('构建 smoke：技能不可用');
  const used = api.petSkills.usePetSkill(meta, anchored);
  if (!used.skillEffect || used.resonanceEnergy !== 0) throw new Error('构建 smoke：效果/耗能异常');
  const layout = { compactLevel: 0, rows: config.rows, columns: config.columns };
  const board = api.viewModels.buildMemoryBoard(used, layout);
  const actions = api.viewModels.buildActionsViewModel(used, layout, meta);
  const companion = api.viewModels.buildCompanionGuide(used, layout, meta);
  const hud = api.viewModels.buildHudViewModel(used, config, layout);
  const levels = api.viewModels.buildLevelSelectViewModel({ unlockedLevel: 10 }, {}, {}, 6, layout, true);
  const resolved = api.petSkills.resolvePetSkill(used);
  if (resolved.skillEffect !== null || resolved.hintIds.length !== 0) throw new Error('构建 smoke：收尾异常');
  return {
    compiler: 'typescript/commonjs/ES2020',
    functions: ['createGameForLevel', 'endPreview', 'selectCard', 'canUsePetSkill', 'usePetSkill', 'resolvePetSkill', 'buildMemoryBoard', 'buildActionsViewModel', 'buildCompanionGuide', 'buildHudViewModel', 'buildLevelSelectViewModel', 'getSkillPresentation'],
    baselineEffect: used.skillEffect,
    energyAfterUse: used.resonanceEnergy,
    resolved: resolved.skillEffect === null && resolved.hintIds.length === 0,
    vm: { boardKind: board.skill.kind, actionKind: actions.skillKind, companionPet: companion.petId, level: hud.level, levelOptions: levels.levels.length },
  };
}

// 构建时也真实执行技能演出注册表（skill-presentation.ts）：三宠动作/主题/
// 时长 token 与 casting→active→resolve 相位链全部来自真实编译 VM 并留证据；
// 实验室与页面均不复制第二套 petId → 动作/主题映射。
function smokePresentation(api) {
  const phases = ['casting', 'active', 'resolve', 'idle'];
  const pets = api.pets.PET_CATALOG.map((pet) => {
    const views = Object.fromEntries(phases.map((phase) => {
      const vm = api.skillPresentation.getSkillPresentation(pet.id, phase);
      return [phase, {
        petMotion: vm.petMotion,
        boardTheme: vm.boardTheme,
        staticPetMotion: vm.staticFallback.petMotion,
        staticBoardTheme: vm.staticFallback.boardTheme,
      }];
    }));
    const casting = api.skillPresentation.getSkillPresentation(pet.id, 'casting');
    return {
      petId: pet.id,
      kind: api.viewModels.PET_SKILL_PRESENTATIONS[pet.id].kind,
      petMotion: casting.petMotion,
      boardTheme: views.active.boardTheme,
      castingDurationMs: casting.castingDurationMs,
      resolveAfterMs: casting.resolveAfterMs,
      staticFallback: casting.staticFallback,
      phaseViews: views,
    };
  });
  for (const pet of pets) {
    if (pet.phaseViews.casting.boardTheme !== 'none') {
      throw new Error(`构建 smoke：casting 相位不得开放棋盘主题：${pet.petId}`);
    }
    if (pet.phaseViews.casting.petMotion === 'idle') {
      throw new Error(`构建 smoke：casting 相位缺少宠物动作：${pet.petId}`);
    }
    if (pet.phaseViews.active.petMotion === 'idle' || pet.phaseViews.active.boardTheme === 'none') {
      throw new Error(`构建 smoke：active 相位缺少动作/主题：${pet.petId}`);
    }
    if (pet.phaseViews.resolve.petMotion !== 'idle' || pet.phaseViews.resolve.boardTheme !== 'none') {
      throw new Error(`构建 smoke：resolve 相位必须撤回演出：${pet.petId}`);
    }
    if (!(pet.castingDurationMs > 0 && pet.castingDurationMs < pet.resolveAfterMs)) {
      throw new Error(`构建 smoke：相位时长链异常（casting 须在 resolve 前）：${pet.petId}`);
    }
  }
  if (new Set(pets.map((pet) => pet.petMotion)).size !== pets.length
    || new Set(pets.map((pet) => pet.boardTheme)).size !== pets.length) {
    throw new Error('构建 smoke：三宠动作/主题不得共用换皮');
  }
  return {
    source: 'miniprogram/components/shared/skill-presentation.ts',
    registry: 'SKILL_PRESENTATION_REGISTRY',
    phaseMachine: ['idle', 'casting', 'active', 'resolve'],
    labCastingRule: 'casting = min(注册表 castingDurationMs, floor(effectDuration / 4))；active = effectDuration - casting；真实 resolve 仍在 effectDuration 总时长触发',
    pets,
  };
}

function javascriptFiles(directory, prefix = '') {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relative = `${prefix}${entry.name}`;
    const absolute = path.join(directory, entry.name);
    return entry.isDirectory() ? javascriptFiles(absolute, `${relative}/`) : [relative];
  }).filter((file) => file.endsWith('.js'));
}

function browserRuntime(runtime) {
  const modules = javascriptFiles(runtime).map((file) => {
    const source = readFileSync(path.join(runtime, file), 'utf8');
    return `${JSON.stringify(file)}:function(require,module,exports){\n${source}\n}`;
  }).join(',\n');
  return `(function(){
var definitions={${modules}},cache={};
function normalize(id){var out=[];id.split('/').forEach(function(part){if(!part||part==='.')return;if(part==='..')out.pop();else out.push(part);});return out.join('/');}
function resolve(from,request){if(request.charAt(0)!=='.')throw new Error('external module forbidden: '+request);var id=normalize(from.split('/').slice(0,-1).join('/')+'/'+request);if(!/\\.js$/.test(id))id+='.js';return id;}
function load(id){if(cache[id])return cache[id].exports;var definition=definitions[id];if(!definition)throw new Error('missing compiled module: '+id);var module={exports:{}};cache[id]=module;definition(function(request){return load(resolve(id,request));},module,module.exports);return module.exports;}
window.SkillLabProduction={game:load('utils/game.js'),petSkills:load('utils/pet-skills.js'),pets:load('utils/pets.js'),challenge:load('utils/challenge.js'),viewModels:load('components/shared/view-models.js'),skillPresentation:load('components/shared/skill-presentation.js'),manifest:load('assets/manifest.js')};
})();`;
}

function productionHashes(runtime) {
  return Object.fromEntries(javascriptFiles(runtime).map((file) => {
    const source = path.join(project, 'miniprogram', file.replace(/\.js$/, '.ts'));
    return [`miniprogram/${file.replace(/\.js$/, '.ts')}`, existsSync(source)
      ? createHash('sha256').update(readFileSync(source)).digest('hex') : null];
  }).filter((entry) => entry[1] !== null));
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const ID3_SIGNATURE = Buffer.from('ID3');

// 构建时读取目录宠物 + 15 张水果 PNG（当前快照 3 宠 + 15 水果 = 18），内嵌为 data:image/png;base64。
// 页面运行时（含 file:// 双击直开）零图片文件路径依赖；逻辑路径只保留在映射键与导出 JSON。
function imageDataManifest(manifest, petCount) {
  const logical = [
    ...manifest.PET_FILE_IDS.map((id) => `${manifest.PET_ASSET_DIR}/${id}.png`),
    ...manifest.FRUIT_FILE_NAMES.map((name) => `${manifest.FRUIT_ASSET_DIR}/${name}.png`),
  ];
  const images = {};
  for (const logicalPath of logical) {
    const absolute = path.join(project, 'miniprogram', logicalPath);
    if (!existsSync(absolute)) throw new Error(`内嵌图片缺失：${absolute}`);
    const png = readFileSync(absolute);
    if (!png.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error(`非 PNG 文件：${logicalPath}`);
    if (png.subarray(12, 16).toString('ascii') !== 'IHDR') throw new Error(`PNG 缺少 IHDR：${logicalPath}`);
    images[logicalPath] = `data:image/png;base64,${png.toString('base64')}`;
  }
  const expected = petCount + manifest.FRUIT_FILE_NAMES.length;
  if (Object.keys(images).length !== expected) {
    throw new Error(`内嵌图片数量异常（须为 ${petCount} 宠 + ${manifest.FRUIT_FILE_NAMES.length} 水果 = ${expected}）`);
  }
  return images;
}

// 构建时读取第 1 卡产出的音频候选清单（design/skill-lab/audio/manifest.json）与 15 个 MP3：
// 逐条校验 schema / 稳定 ID / 分组 / 循环标记 / ID3 头与 SHA-256 后，整体内嵌为
// data:audio/mpeg;base64。页面运行时（含 file:// 双击直开）零音频文件路径依赖；
// 试听面板只做试听，不接游戏规则（技能/棋盘/耗能均不触发声音）。
function audioDataManifest() {
  const manifestPath = path.join(root, 'audio', 'manifest.json');
  if (!existsSync(manifestPath)) throw new Error(`音频清单缺失：${manifestPath}`);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (manifest.schema !== 'memory-match.audio-candidates.v1') {
    throw new Error(`音频清单 schema 异常：${String(manifest.schema)}`);
  }
  const assets = manifest.assets;
  if (!Array.isArray(assets) || assets.length !== 15) {
    throw new Error(`音频素材须为 15 条（实际 ${Array.isArray(assets) ? assets.length : '非数组'}）`);
  }
  const groups = { bgm: [], 'sfx-basic': [], 'sfx-pet': [] };
  const uris = {};
  const catalog = [];
  for (const entry of assets) {
    if (!entry.id || entry.file !== `${entry.id}.mp3`) {
      throw new Error(`音频稳定 ID / 文件名不一致：${JSON.stringify(entry.id)}`);
    }
    if (!Object.hasOwn(groups, entry.group)) throw new Error(`音频分组未知：${entry.id}/${String(entry.group)}`);
    if (entry.codec !== 'mp3') throw new Error(`音频编码须为 mp3：${entry.id}`);
    if (typeof entry.name_zh !== 'string' || !entry.name_zh) throw new Error(`音频中文名缺失：${entry.id}`);
    const absolute = path.join(root, 'audio', entry.file);
    if (!existsSync(absolute)) throw new Error(`内嵌音频缺失：${absolute}`);
    const mp3 = readFileSync(absolute);
    if (!mp3.subarray(0, 3).equals(ID3_SIGNATURE)) throw new Error(`非 ID3 MP3 文件：${entry.id}`);
    const sha256 = createHash('sha256').update(mp3).digest('hex');
    if (sha256 !== entry.sha256) throw new Error(`音频 SHA-256 与清单不一致：${entry.id}`);
    uris[entry.id] = `data:audio/mpeg;base64,${mp3.toString('base64')}`;
    groups[entry.group].push(entry.id);
    catalog.push({
      id: entry.id,
      group: entry.group,
      nameZh: entry.name_zh,
      style: entry.style,
      loop: entry.loop === true,
      durationSeconds: entry.duration_seconds,
      bpm: entry.bpm ?? null,
      sampleRate: entry.sample_rate,
      channels: entry.channels,
    });
  }
  if (groups.bgm.length !== 3 || groups['sfx-basic'].length !== 6 || groups['sfx-pet'].length !== 6) {
    throw new Error(`音频分组数量异常（须 3 BGM + 6 基础 + 6 宠物）：bgm=${groups.bgm.length} sfx-basic=${groups['sfx-basic'].length} sfx-pet=${groups['sfx-pet'].length}`);
  }
  for (const item of catalog) {
    if ((item.group === 'bgm') !== item.loop) {
      throw new Error(`循环标记与分组不符（仅 BGM 可循环）：${item.id}`);
    }
  }
  return { manifest, uris, catalog, groups };
}

// 原创分镜素材由 motion-assets/*/manifest.json 目录驱动发现。只按注册表
// petMotion/boardTheme token 建立序列，不引入 petId 映射；PNG 单独内嵌，核心 18 图清单不变。
function motionDataManifest() {
  const base = path.join(root, 'motion-assets');
  if (!existsSync(base)) throw new Error(`分镜素材目录缺失：${base}`);
  const sequences = {};
  const embedded = new Set();
  const manifests = [];
  const directories = readdirSync(base, { withFileTypes: true })
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  for (const directory of directories) {
    const manifestPath = path.join(base, directory, 'manifest.json');
    if (!existsSync(manifestPath)) continue;
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (!/^memory-match\..+\.motion-assets\.v1$/.test(manifest.schema)) {
      throw new Error(`分镜素材 schema 异常：${directory}`);
    }
    manifests.push(`${directory}/manifest.json`);
    for (const [token, sequence] of Object.entries(manifest.sequences || {})) {
      if (sequences[token]) throw new Error(`分镜 token 重复：${token}`);
      if (!['petMotion', 'boardTheme'].includes(sequence.role)) throw new Error(`分镜 role 异常：${token}`);
      const declared = [...(sequence.stages || []), sequence.final].filter(Boolean);
      if (!declared.length) throw new Error(`分镜没有阶段：${token}`);
      const ratio = declared.reduce((sum, step) => sum + Number(step.durationRatio || 0), 0);
      if (Math.abs(ratio - 1) > 0.0001) throw new Error(`分镜阶段比例须为 1：${token}/${ratio}`);
      const steps = declared.map((step) => {
        const asset = manifest.assets?.[step.file];
        const absolute = path.join(base, directory, step.file);
        if (!asset || asset.kind !== 'png' || !existsSync(absolute)) throw new Error(`分镜 PNG 未登记：${token}/${step.file}`);
        const png = readFileSync(absolute);
        if (!png.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error(`分镜不是 PNG：${step.file}`);
        const sha256 = createHash('sha256').update(png).digest('hex');
        if (sha256 !== asset.sha256 || png.length !== asset.bytes) throw new Error(`分镜素材校验失败：${step.file}`);
        embedded.add(`${directory}/${step.file}`);
        return {
          id: step.id, durationRatio: Number(step.durationRatio), opacity: Number(step.opacity ?? 1),
          src: `data:image/png;base64,${png.toString('base64')}`,
        };
      });
      sequences[token] = { role: sequence.role, totalMs: sequence.total_ms, loop: sequence.loop === true, steps };
    }
  }
  if (!manifests.length || !Object.keys(sequences).length) throw new Error('未发现可用分镜 manifest/sequence');
  return {
    sequences,
    evidence: { source: 'design/skill-lab/motion-assets', manifests, pngEntries: embedded.size, tokens: Object.keys(sequences) },
  };
}

// 宠物目录视图：tabs / 名称 / 数量 / 技能名的唯一来源是真实
// PET_CATALOG + PET_SKILL_PRESENTATIONS + PET_IMAGE_MAP，并交叉校验
// PET_FILE_IDS 与目录同源（新增宠物须同步扩展领域目录/资产/技能与演出注册表）。
function petCatalogView(api, manifest) {
  const fileIds = [...manifest.PET_FILE_IDS];
  const catalog = api.pets.PET_CATALOG.map((pet) => {
    const presentation = api.viewModels.PET_SKILL_PRESENTATIONS[pet.id];
    const image = manifest.PET_IMAGE_MAP[pet.id];
    if (!presentation) throw new Error(`PET_SKILL_PRESENTATIONS 缺少宠物：${pet.id}`);
    if (!image) throw new Error(`PET_IMAGE_MAP 缺少宠物：${pet.id}`);
    return {
      id: pet.id,
      name: pet.name,
      kind: presentation.kind,
      skillName: presentation.skillName,
      image,
    };
  });
  if (
    fileIds.length !== catalog.length
    || fileIds.some((id, index) => id !== catalog[index].id)
  ) {
    throw new Error('PET_FILE_IDS 与 PET_CATALOG 不一致（资产与目录须同源扩展）');
  }
  return catalog;
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function inline(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, (char) => `\\u${char.charCodeAt(0).toString(16)}`);
}

// 音频试听面板静态标记：三组（BGM / 基础 / 宠物）由音频清单驱动生成，
// 每条展示稳定 ID 与中文名，并提供 播放/暂停/停止 + 独立音量；BGM 额外提供循环开关。
// 面板不含任何 src/href 资源引用（音频 data URI 由试听脚本按稳定 ID 从内嵌 JSON 取用）。
const AUDIO_GROUP_VIEWS = [
  { group: 'bgm', legend: '背景音乐 BGM', hint: '可循环 · 提供循环开关' },
  { group: 'sfx-basic', legend: '基础音效', hint: '界面 / 翻牌 / 配对 / 胜负 / 兑换' },
  { group: 'sfx-pet', legend: '宠物音效', hint: '施放 / 生效 · 逐宠物配对' },
];

function audioDuration(seconds) {
  return `${Number(seconds).toFixed(1)}s`;
}

function audioItemView(item) {
  const isBgm = item.group === 'bgm';
  return `<div class="audio-item" data-audio-id="${esc(item.id)}" data-audio-group="${item.group}"${isBgm ? ' data-audio-loopable="true"' : ''}>
<div class="audio-item-head"><code>${esc(item.id)}</code><b>${esc(item.nameZh)}</b><span class="audio-item-state" data-audio-state>未播放</span></div>
<p class="audio-item-style">${esc(item.style)} · ${audioDuration(item.durationSeconds)} · 22050Hz 单声道${isBgm && item.bpm ? ` · ${item.bpm}BPM` : ''}</p>
<div class="audio-controls"><button type="button" data-audio-action="play">▶ 播放</button><button type="button" data-audio-action="pause">⏸ 暂停</button><button type="button" data-audio-action="stop">⏹ 停止</button><label class="audio-volume">音量<input type="range" min="0" max="1" step="0.01" value="0.8" data-audio-volume aria-label="${esc(item.nameZh)}试听音量"></label>${isBgm ? `<label class="audio-loop"><input type="checkbox" data-audio-loop-toggle${item.loop ? ' checked' : ''}>循环</label>` : ''}</div>
</div>`;
}

function audioPanelSection(audio) {
  const groups = AUDIO_GROUP_VIEWS.map((view) => {
    const items = audio.catalog.filter((item) => item.group === view.group);
    return `<fieldset><legend>${view.legend} · ${items.length} 条</legend><small class="audio-group-hint">${view.hint}</small>${items.map(audioItemView).join('')}</fieldset>`;
  }).join('');
  return `<section class="panel audio-panel" id="audio-panel" aria-label="音频试听"><div class="section-title"><span>05</span><h2>音频试听</h2><small>原创候选 · 仅试听 · 不接游戏规则</small></div>
<p class="audio-note">15 条原创候选 MP3（3 BGM / 6 基础 / 6 宠物）已在构建时校验清单并整体内嵌为 data:audio/mpeg。无自动播放：播放只能由用户点击触发；停止即暂停并归零；切换宠物 / 重开棋盘不会发声。</p>
<div class="audio-status"><div><small>当前素材</small><strong id="audio-now-id">—</strong></div><div><small>播放状态</small><strong id="audio-now-state">未播放（等待用户点击）</strong></div></div>
<div class="audio-groups">${groups}</div></section>`;
}

function renderHtml(runtimeSource, evidence, images, pets, audio, motion) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file: data: blob:; media-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; font-src 'self' file:;"><title>宠物技能实验室 · LAB ONLY</title><style>
${css()}
</style></head><body>
<header class="hero"><div><p class="eyebrow">MEMORY ISLES / OFFLINE RUNTIME</p><h1>宠物技能实验室</h1><p>真实生产函数 · 独立 file:// 单页 · 无网络 · 无构建服务</p></div><div class="lab-stamp"><strong>LAB ONLY</strong><span>绝不自动写回小程序</span></div></header>
<main class="layout"><section class="panel controls" aria-label="实验参数"><div class="section-title"><span>01</span><h2>实验台</h2><small>黄色项仅属于实验室适配层</small></div>
<fieldset><legend>出战宠物（切换即重开）</legend><div class="pet-tabs" id="pet-tabs">${pets.map((pet) => `<button type="button" data-pet="${pet.id}" aria-pressed="false"><img src="${images[pet.image]}" alt="${esc(pet.name)}"><b>${esc(pet.name)}</b><small>${esc(pet.skillName)}</small></button>`).join('')}</div></fieldset>
<div class="form-grid"><label>关卡<select id="level">${Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}"${i === 5 ? ' selected' : ''}>L${i + 1} · ${[2, 3, 4, 6, 8, 10, 10, 12, 15, 15][i]} 对</option>`).join('')}</select></label><label>确定性种子<input id="seed" type="number" min="1" max="2147483647" value="20261120"></label><label>首卡（点击棋盘亦可）<select id="anchor"></select></label><label>目标方向（选择真实首卡）<select id="direction"><option value="">不限方向</option>${['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'].map((id) => `<option value="${id}">${id}</option>`).join('')}</select></label></div>
<div class="direction-pad" id="direction-pad" aria-label="八方向选择">${['up-left', 'up', 'up-right', 'left', '', 'right', 'down-left', 'down', 'down-right'].map((id) => id ? `<button type="button" data-direction="${id}" title="选择${id}并点选相容首卡">${{ up: '↑', down: '↓', left: '←', right: '→', 'up-left': '↖', 'up-right': '↗', 'down-left': '↙', 'down-right': '↘' }[id]}</button>` : '<span>方向</span>').join('')}</div>
<div class="lab-params"><label>候选数量 <input id="candidate-count" type="number" min="2" max="4" step="1" value="4"><span>LAB ONLY · 生产基线固定至多 4</span></label><label>效果时长（ms）<input id="effect-duration" type="number" min="100" max="10000" step="100" value="3000"><span>LAB ONLY · 点击到真实 resolve 的总时长（casting/active 相位链）</span></label></div>
<div class="duration-presets" role="group" aria-label="LAB 慢放快捷预设"><span>慢放预设</span><button type="button" data-effect-duration="1200" aria-pressed="false">1200ms</button><button type="button" data-effect-duration="3000" aria-pressed="true" class="active">3000ms · 默认</button><button type="button" data-effect-duration="6000" aria-pressed="false">6000ms</button></div>
<div class="actions"><button id="restart" class="secondary">↻ 重开 / 应用参数</button><button id="replay-performance" class="secondary">▶ 重播演出</button><button id="first-flip">① 首翻</button><button id="use-skill" class="primary">② 施放技能</button><button id="resolve-skill">③ 收尾 resolve</button><button id="export-json" class="dark">导出 JSON</button></div>
<div id="notice" class="notice" role="status" aria-live="polite"></div></section>
<section class="panel game"><div class="section-title"><span>02</span><h2>真实棋盘</h2><small id="round-fingerprint"></small></div>
<div class="game-status"><div><small>当前宠物</small><strong id="active-pet"></strong></div><div><small>共鸣能量</small><strong id="energy" class="energy">1</strong></div><div><small>技能状态</small><strong id="skill-state">待首翻</strong></div><div><small>演出相位</small><strong id="phase-state">idle</strong></div><div><small>配对</small><strong id="progress">0 / 0</strong></div></div>
<div class="companion" id="companion-root"><div class="companion-perch"><img id="companion-image" src="${images[pets[0].image]}" alt="当前宠物"><div id="companion-motion" class="companion-motion" aria-hidden="true"></div></div><div><strong id="companion-name"></strong><p id="companion-guide"></p><span id="direction-result"></span></div></div>
<div id="board" class="board" role="group" aria-label="真实生产状态棋盘"></div>
<p class="board-help">先翻一张，再施放。点击施放立即真实结算（能量 1→0、技能锁），演出按 casting → active 相位呈现，总时长到达即真实 resolve。方向按钮只筛选相容首卡；不会指定 partner，也不会代替真实技能。</p></section>
<aside class="panel inspector"><div class="section-title"><span>03</span><h2>运行时证据</h2><small>生产基线 ≠ 实验覆盖</small></div>
<dl class="audit-flags"><div><dt>labOnly</dt><dd>true</dd></div><div><dt>productionWriteback</dt><dd>false</dd></div><div><dt>网络请求</dt><dd>CSP connect-src 'none'</dd></div></dl>
<h3>生产基线 effect</h3><pre id="baseline-effect">null</pre><h3>当前实际 effect（可能经 LAB 适配）</h3><pre id="effective-effect">null</pre><h3>shared view-models</h3><pre id="vm-evidence"></pre><h3>真实函数调用轨迹</h3><ol id="call-log" class="call-log"></ol></aside></main>
<section class="panel export-panel"><div class="section-title"><span>04</span><h2>导出快照</h2><small>含真实状态、参数、基线与实验差异</small></div><textarea id="export-output" readonly placeholder="点击「导出 JSON」：既显示快照，也下载本地 JSON 文件。"></textarea></section>
${audioPanelSection(audio)}
<footer>生产源码只读编译 · 目录宠物与 15 张水果 PNG 构建时内嵌 data URI（双击 file:// 零图片文件路径依赖） · 15 条原创候选 MP3 构建时内嵌 data:audio/mpeg（试听零音频文件依赖、无自动播放） · 本页不是微信模拟器</footer>
<script id="skill-lab-build-evidence" type="application/json">${inline(evidence)}</script>
<script id="skill-lab-image-data" type="application/json">${inline(images)}</script>
<script id="skill-lab-motion-assets" type="application/json">${inline(motion.sequences)}</script>
<script id="skill-lab-audio-data" type="application/json">${inline(audio.uris)}</script>
<script>
${runtimeSource}
</script>
<script>
${browserJs()}
</script>
<script>
${audioJs()}
</script></body></html>`;
}

function css() {
  return `:root{color-scheme:light;--ink:#173b35;--muted:#60766f;--paper:#f6f3e9;--mint:#d9eee4;--green:#24705a;--gold:#e9ad42;--line:#c9d7ce}*{box-sizing:border-box}html{background:#dfe9e2}body{margin:0;color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;background:radial-gradient(circle at 15% 0,#f7f2dc 0,transparent 28%),#e4ede6}button,input,select,textarea{font:inherit}button{cursor:pointer}button:disabled{cursor:not-allowed;opacity:.48}.hero{max-width:1440px;margin:auto;padding:28px 30px 20px;display:flex;justify-content:space-between;gap:20px;align-items:center}.eyebrow{font-size:11px;letter-spacing:2px;font-weight:700;color:var(--green);margin:0 0 7px}.hero h1{font-size:32px;margin:0 0 5px;letter-spacing:1px}.hero p{margin:0;color:var(--muted)}.lab-stamp{border:2px solid #b37717;background:#fff2c9;padding:12px 18px;transform:rotate(-2deg);display:grid;text-align:center;box-shadow:4px 4px 0 #b3771730}.lab-stamp strong{font-size:20px;letter-spacing:2px}.lab-stamp span{font-size:11px}.layout{max-width:1440px;margin:auto;padding:0 30px 20px;display:grid;grid-template-columns:330px minmax(360px,1fr) 340px;gap:18px;align-items:start}.panel{background:#fffdf7;border:1px solid #b8c9bc;border-radius:18px;padding:18px;box-shadow:0 8px 30px #244c3510}.section-title{display:flex;align-items:center;gap:8px;border-bottom:1px solid var(--line);padding-bottom:10px;margin-bottom:14px}.section-title>span{display:grid;place-items:center;background:var(--ink);color:white;border-radius:50%;width:27px;height:27px;font-size:11px}.section-title h2{font-size:17px;margin:0}.section-title small{margin-left:auto;color:var(--muted);font-size:10px;text-align:right}fieldset{border:0;padding:0;margin:0 0 13px}legend,label{font-size:12px;font-weight:650}.pet-tabs{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:6px;margin-top:8px}.pet-tabs button{border:1px solid var(--line);background:#f3f6ef;border-radius:12px;padding:7px 3px;color:var(--ink)}.pet-tabs button[aria-pressed=true]{border:2px solid var(--green);background:var(--mint);box-shadow:inset 0 0 0 2px white}.pet-tabs img{width:54px;height:54px;object-fit:contain;margin:auto}.pet-tabs b,.pet-tabs small{display:block}.pet-tabs small{font-size:9px;color:var(--muted);margin-top:2px}.form-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.form-grid label{display:grid;gap:5px}input,select{width:100%;min-height:38px;border:1px solid #a9bdb0;border-radius:8px;background:white;color:var(--ink);padding:6px 8px}.direction-pad{display:grid;grid-template-columns:repeat(3,38px);justify-content:center;gap:5px;margin:14px}.direction-pad button{height:38px;border:1px solid #91aa9b;border-radius:8px;background:#eff6f0;color:var(--green);font-size:20px}.direction-pad button.active{background:var(--green);color:white}.direction-pad span{display:grid;place-items:center;font-size:10px;color:var(--muted)}.lab-params{padding:10px;border:2px dashed #c58b29;background:#fff6d9;border-radius:10px;display:grid;gap:10px}.lab-params label{display:grid;grid-template-columns:1fr 90px;gap:4px}.lab-params span{grid-column:1/-1;font-size:9px;color:#8a5c14;font-weight:500}.actions{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:13px}.actions button{min-height:42px;border:1px solid #8da698;border-radius:9px;background:white;color:var(--ink);font-weight:650}.actions .primary{background:var(--green);color:white;border-color:var(--green)}.actions .secondary{background:var(--mint)}.actions .dark{background:var(--ink);color:white}.notice{font-size:12px;line-height:1.5;margin-top:12px;padding:9px;background:#edf4ef;border-left:4px solid var(--green);min-height:38px}.notice.warn{background:#fff0d3;border-color:#b67815}.game-status{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}.game-status>div{background:#eef3ec;padding:8px;border-radius:8px;text-align:center}.game-status small,.game-status strong{display:block}.game-status small{font-size:9px;color:var(--muted)}.game-status strong{margin-top:3px;font-size:14px}.energy{font-size:21px!important;color:var(--green)}
.companion{display:flex;align-items:center;gap:12px;margin:12px 0;padding:10px 12px;background:var(--mint);border-radius:12px;min-height:82px}.companion img{width:66px;height:66px;object-fit:contain}.companion p{font-size:12px;margin:4px 0;color:#36594e;line-height:1.4}.companion span{font-size:12px;font-weight:750;color:var(--green)}.board{--columns:5;display:grid;grid-template-columns:repeat(var(--columns),minmax(0,1fr));gap:7px;padding:13px;background:#2f6552;border:7px solid #244c3e;border-radius:18px;box-shadow:inset 0 0 30px #102d2540}.card{position:relative;aspect-ratio:4/5;min-width:0;border:2px solid #d5e0d5;border-radius:10px;background: repeating-linear-gradient(45deg,#eff1dc,#eff1dc 6px,#e4ead2 6px,#e4ead2 12px);color:var(--ink);padding:3px;overflow:hidden}.card.face-up{background:#fffdf4;border-color:#e2b452}.card.selected{outline:3px solid #ffd269;outline-offset:2px}.card.candidate{border:3px dashed #e9ad42;background:#fff0ba}.card.precise{box-shadow:0 0 0 3px #8be1b4,0 0 18px #8be1b4}.card.direction-anchor{box-shadow:0 0 0 3px #7dc6e8}.card.lab-direction::after{content:'◎';position:absolute;right:2px;top:1px;border-radius:50%;background:#173b35;color:#fff;width:18px;height:18px;display:grid;place-items:center;font-size:12px}.card img{width:100%;height:100%;object-fit:contain}.card .back{font-size:25px;color:#73907c}.card .tag{position:absolute;left:2px;bottom:2px;background:#fff8db;border-radius:4px;padding:1px 3px;font-size:8px}.board-help{font-size:11px;line-height:1.5;color:var(--muted);margin:10px 2px 0}.inspector pre{white-space:pre-wrap;word-break:break-word;max-height:180px;overflow:auto;background:#142e29;color:#d9eee4;padding:10px;border-radius:8px;font:10px/1.45 Consolas,monospace}.inspector h3{font-size:11px;margin:13px 0 5px}.audit-flags{margin:0;display:grid;gap:5px}.audit-flags>div{display:flex;justify-content:space-between;background:#f0f3ed;padding:6px 8px}.audit-flags dt{font:11px Consolas,monospace}.audit-flags dd{margin:0;font-size:10px;color:var(--green)}.call-log{max-height:160px;overflow:auto;padding-left:22px;font:10px/1.55 Consolas,monospace}.export-panel{max-width:1380px;margin:0 auto 20px}.export-panel textarea{width:100%;height:130px;resize:vertical;font:11px/1.5 Consolas,monospace}footer{text-align:center;padding:5px 20px 25px;color:var(--muted);font-size:11px}@media(max-width:1120px){.layout{grid-template-columns:310px 1fr}.inspector{grid-column:1/-1}.inspector pre{max-height:130px}}@media(max-width:720px){.hero{padding:18px 14px 12px;align-items:flex-start}.hero h1{font-size:25px}.hero p{font-size:11px}.lab-stamp{padding:7px 9px}.lab-stamp strong{font-size:14px}.layout{display:flex;flex-direction:column;padding:0 10px 12px;gap:10px}.panel{width:100%;padding:13px;border-radius:13px}.controls{order:1}.game{order:2}.inspector{order:3}.export-panel{margin:0 10px 12px;width:auto}.pet-tabs img{width:45px;height:45px}.form-grid{grid-template-columns:1fr 1fr}.direction-pad{display:flex;flex-wrap:wrap;gap:5px}.direction-pad span{width:100%}.board{gap:5px;padding:8px;border-width:5px}.game-status{gap:4px}.game-status>div{padding:6px 2px}.companion{margin:8px 0}.actions button{min-height:44px}.section-title{margin-bottom:10px}.inspector pre{max-height:110px}}
.duration-presets{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:10px 0 12px;padding:8px;border:1px dashed #c79b45;border-radius:10px;background:#fff8df}.duration-presets>span{font-size:11px;font-weight:750;color:#805b16;margin-right:auto}.duration-presets button{border:1px solid #c79b45;background:#fffdf7;color:#654a18;border-radius:999px;padding:4px 9px;font-size:11px}.duration-presets button.active{background:#805b16;color:#fff;border-color:#805b16}
.audio-panel{margin:18px auto 0;max-width:1440px}
.audio-note{font-size:12px;line-height:1.6;color:#36594e;background:var(--mint);border-radius:10px;padding:9px 12px;margin:0 0 12px}
.audio-status{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px}
.audio-status>div{flex:1;min-width:150px;background:#f0f3ed;border-radius:10px;padding:7px 10px;display:grid;gap:2px}
.audio-status small{font-size:10px;color:var(--muted);letter-spacing:1px}
.audio-status strong{font-size:13px;word-break:break-all}
.audio-groups{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}
.audio-groups fieldset{border:1px dashed var(--line);border-radius:12px;padding:10px;margin:0}
.audio-group-hint{display:block;font-size:10px;color:var(--muted);margin:2px 0 8px}
.audio-item{background:#f4f7f0;border:1px solid var(--line);border-radius:10px;padding:9px 10px;margin-bottom:8px}
.audio-item:last-child{margin-bottom:0}
.audio-item-head{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}
.audio-item-head code{font:11px Consolas,monospace;background:#e7efe3;padding:1px 5px;border-radius:4px}
.audio-item-head b{font-size:13px}
.audio-item-state{margin-left:auto;font-size:11px;color:var(--green);font-weight:750}
.audio-item-style{font-size:11px;color:var(--muted);margin:4px 0 8px;line-height:1.5}
.audio-controls{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.audio-controls button{border:1px solid var(--green);background:#fff;border-radius:8px;padding:4px 11px;font-size:12px}
.audio-controls button[data-audio-action="play"]{background:var(--green);color:#fff}
.audio-controls button[data-audio-action="stop"]{border-color:#8b4a2f}
.audio-volume{display:flex;align-items:center;gap:5px;font-size:11px;color:var(--muted)}
.audio-volume input{width:88px;accent-color:var(--green)}
.audio-loop{display:flex;align-items:center;gap:4px;font-size:11px;color:var(--muted)}
.audio-loop input{accent-color:var(--green)}
/* ===== LAB 动作/主题演出（与小程序同族，仅 transform/opacity keyframes）=====
   页面把注册表 token 写成结构类：companion-motion--{petMotion} +
   companion-motion--{staticPetMotion}；board-theme--{boardTheme} +
   board-theme--{staticBoardTheme}。JS 不写死任何动作/主题名。 */
.board{position:relative}
.skill-theme-layer{position:absolute;inset:0;pointer-events:none;z-index:3}
.companion-perch{position:relative;flex:0 0 auto}
.companion-motion{position:absolute;inset:0;pointer-events:none}
#companion-image{position:relative;z-index:1;transform-origin:center center}
#companion-image.companion-pet--leaf-gaze{animation:lab-leaf-gaze-body 3s ease-in-out infinite}
#companion-image.companion-pet--trail-leap{animation:lab-trail-leap 3s ease-in-out infinite}
#companion-image.companion-pet--leaping{animation:lab-trail-leap 3s ease-in-out infinite}
#companion-image.companion-pet--wing-pulse{animation:lab-wing-pulse-body 3s ease-in-out infinite}
.companion-motion--leaf-gaze{inset:-10px -12px}
/* 枝桠层选择器带 #companion-motion 提权：通用 .companion img{width:66px;height:66px}
   特异度(0,1,1)会压过单类(0,1,0)，曾把枝桠图压成 66px 并钉在偏移层左上角——
   枝桠因此跑到页面左上被裁切、未环绕蒲瞳。提权后枝桠层铺满演出层，
   透明中心与 companion-image 中心自动对齐；层 inset 收到 -10px -12px，
   使 90px 枝桠环完整落在 companion 面板内（无负坐标、不被视口裁切）。 */
#companion-motion .companion-branch-stage{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0;pointer-events:none;transform-origin:center;animation:lab-branch-breathe 2.8s ease-in-out infinite}
/* 蒲瞳 leaf-gaze：真实透明枝桠序列 + 叶耳轻摇，光圈仅作辅助而非替代。
   叶耳以 calc(50%±) 锚回宠物本体头部（层放大后 left/right:6px、top:-2px 会外飘）。 */
.companion-motion--leaf-gaze .companion-gaze-ear{position:absolute;top:calc(50% - 37px);width:14px;height:24px;border-radius:80% 80% 55% 55%;background:radial-gradient(circle at 50% 30%,#cdeedd,#8fc7a8);opacity:.92;animation:lab-leaf-ear 1.4s ease-in-out infinite}
.companion-motion--leaf-gaze .companion-gaze-ear--a{left:calc(50% - 27px);transform-origin:bottom center}
.companion-motion--leaf-gaze .companion-gaze-ear--b{right:calc(50% - 27px);transform-origin:bottom center;animation-delay:.18s}
.companion-motion--leaf-gaze .companion-gaze-ring{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;border:2px solid #79b499;border-radius:50%;opacity:.85;animation:lab-gaze-ring 1.5s ease-in-out infinite}
.companion-motion--leaf-gaze .companion-gaze-ring--outer{width:70px;height:70px;margin:-35px 0 0 -35px;border-color:#b9a7d8;animation-delay:.22s}
/* 逗号尾 trail-leap：跃起转向影 + 逐拍小脚印 */
.companion-motion--trail-leap .companion-leap-shadow{position:absolute;left:50%;bottom:-4px;width:52px;height:10px;margin-left:-26px;border-radius:50%;background:#2f6552;opacity:.28;animation:lab-leap-shadow 1.1s ease-in-out infinite}
.companion-motion--trail-leap .companion-trail-steps{position:absolute;right:-18px;bottom:2px;opacity:.95}
.companion-motion--trail-leap .companion-trail-step{display:block;font-style:normal;color:#24705a;font-size:13px;animation:lab-trail-step 1.1s ease-out infinite}
.companion-motion--trail-leap .companion-trail-step--2{animation-delay:.16s}
.companion-motion--trail-leap .companion-trail-step--3{animation-delay:.32s}
/* 团翼仔 wing-pulse：双翼合环脉冲 + 共鸣光环 */
.companion-motion--wing-pulse .companion-wing{position:absolute;top:50%;width:26px;height:16px;margin-top:-9px;border-radius:60% 60% 45% 45%;background:linear-gradient(120deg,#dff0e6,#9ed4bb);opacity:.9;animation:lab-wing-close 1.2s ease-in-out infinite}
.companion-motion--wing-pulse .companion-wing--left{left:-8px;transform-origin:right center}
.companion-motion--wing-pulse .companion-wing--right{right:-8px;transform-origin:left center;animation-name:lab-wing-close-mirror}
.companion-motion--wing-pulse .companion-wing-halo{position:absolute;left:50%;top:50%;width:74px;height:74px;margin:-37px 0 0 -37px;border:2px dashed #e9ad42;border-radius:50%;opacity:.55;animation:lab-wing-halo 1.2s ease-in-out infinite}
/* ===== 棋盘主题：叶纹扫描（蒲瞳，仅候选卡背） ===== */
.card .board-leafscan{display:none;position:absolute;inset:0;overflow:hidden;pointer-events:none}
.board-theme--leaf-scan .card.candidate .board-leafscan{display:block}
.board-leafscan-stage{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;opacity:0;pointer-events:none;transform-origin:center;animation:lab-vine-embrace 2.8s ease-in-out infinite}
.board-leafscan-vein{position:absolute;left:0;width:100%;height:52%;opacity:0;animation:lab-leafscan-sweep 2.6s ease-in-out infinite}
.board-leafscan-vein--mint{background:linear-gradient(180deg,transparent,#d9eee4 45%,#9ed4bb 55%,transparent)}
.board-leafscan-vein--mist{background:linear-gradient(0deg,transparent,#e7e0f2 45%,#b9a7d8 55%,transparent);animation-delay:1.3s}
/* ===== 棋盘主题：真实方向罗盘 + 逐拍脚印（逗号尾） ===== */
.board-direction-compass{position:absolute;right:8px;top:6px;display:flex;align-items:center;gap:8px;padding:5px 9px;background:#142e29;border-radius:10px;box-shadow:0 3px 12px #102d2580;z-index:4}
.board-compass-ring{position:relative;display:grid;place-items:center;width:44px;height:44px;border:2px solid #7dc6e8;border-radius:50%;background:#0f2620;animation:lab-compass-breath 1.8s ease-in-out infinite}
.board-compass-needle{position:absolute;color:#8be1b4;font-size:14px;transform-origin:center;transition:transform .2s}
.board-direction-compass[data-direction="up"] .board-compass-needle{transform:rotate(0deg)}
.board-direction-compass[data-direction="up-right"] .board-compass-needle{transform:rotate(45deg)}
.board-direction-compass[data-direction="right"] .board-compass-needle{transform:rotate(90deg)}
.board-direction-compass[data-direction="down-right"] .board-compass-needle{transform:rotate(135deg)}
.board-direction-compass[data-direction="down"] .board-compass-needle{transform:rotate(180deg)}
.board-direction-compass[data-direction="down-left"] .board-compass-needle{transform:rotate(225deg)}
.board-direction-compass[data-direction="left"] .board-compass-needle{transform:rotate(270deg)}
.board-direction-compass[data-direction="up-left"] .board-compass-needle{transform:rotate(315deg)}
.board-compass-arrow{color:#ffd269;font-size:15px}
.board-direction-copy{display:grid;color:#d9eee4;font-size:11px;line-height:1.35}
.board-direction-copy b{color:#8be1b4;font-size:12px}
.board-footprint-trail{display:flex;gap:2px}
.board-compass--footprint-compass .board-footprint{color:#8be1b4;font-size:13px;opacity:0;animation:lab-footprint-stamp 1.8s ease-out infinite}
.board-trail--footprint-compass .board-footprint:nth-child(2){animation-delay:.18s}
.board-trail--footprint-compass .board-footprint:nth-child(3){animation-delay:.36s}
.board-trail--footprint-compass .board-footprint:nth-child(4){animation-delay:.54s}
.board-trail--footprint-compass .board-footprint:nth-child(5){animation-delay:.72s}
.board-trail--footprint-compass .board-footprint:nth-child(n+6){animation-delay:.9s}
/* ===== 棋盘主题：精准双环 / 翼形连接（团翼仔，仅精准一对） ===== */
.card .board-winglink{display:none;position:absolute;inset:-2px;pointer-events:none}
.board-theme--wing-link .card.precise .board-winglink{display:block}
.board-winglink-ring{position:absolute;inset:0;border:2px solid #e9ad42;border-radius:12px;opacity:.9;animation:lab-winglink-pulse 1.5s ease-in-out infinite}
.board-winglink-ring--outer{inset:-5px;border-color:#8be1b4;animation-delay:.25s}
.board-winglink-wing{position:absolute;top:-7px;width:20px;height:12px;border-radius:60% 60% 45% 45%;background:linear-gradient(120deg,#fff8db,#e9d98f);opacity:.9;animation:lab-wing-close 1.5s ease-in-out infinite}
.board-winglink-wing--a{left:4%;transform-origin:left center}
.board-winglink-wing--b{right:4%;transform-origin:right center;animation-name:lab-wing-close-mirror}
.board-winglink-beam{position:absolute;left:12%;right:12%;top:50%;height:3px;margin-top:-1px;border-radius:2px;background:linear-gradient(90deg,transparent,#ffd269,transparent);opacity:.5;animation:lab-winglink-beam 1.5s ease-in-out infinite}
.winglink-bridge{position:absolute;height:4px;margin-top:-2px;border-radius:2px;background:linear-gradient(90deg,#ffd269cc,#8be1b4cc);transform-origin:left center;opacity:.6;animation:lab-winglink-beam 1.5s ease-in-out infinite}
/* ===== keyframes：仅 transform / opacity ===== */
@keyframes lab-leaf-ear{0%,100%{transform:rotate(-6deg);opacity:.92}50%{transform:rotate(8deg);opacity:1}}
@keyframes lab-gaze-ring{0%,100%{transform:scale(.94);opacity:.55}50%{transform:scale(1.06);opacity:.9}}
@keyframes lab-leaf-gaze-body{0%,100%{transform:translate3d(0,0,0) scale(1) rotate(0deg) rotateY(0deg);opacity:1}25%{transform:translate3d(4px,2px,0) scale(1.05,.96) rotate(3deg) rotateY(0deg);opacity:.96}48%{transform:translate3d(2px,1px,0) scale(.96,1.03) rotate(-2deg) rotateY(160deg);opacity:.92}64%{transform:translate3d(0,1px,0) scale(.98,1.02) rotate(1deg) rotateY(190deg);opacity:.94}82%{transform:translate3d(3px,0,0) scale(1.03,.98) rotate(2deg) rotateY(360deg);opacity:1}}
@keyframes lab-trail-leap{0%,100%{transform:translate3d(0,0,0) scale(1.08,.92) rotate(0deg);opacity:1}12%{transform:translate3d(0,2px,0) scale(1.12,.88) rotate(0deg);opacity:.98}36%{transform:translate3d(0,-18px,0) scale(.92,1.1) rotate(-7deg);opacity:1}58%{transform:translate3d(2px,-9px,0) scale(.98,1.04) rotate(4deg);opacity:.96}76%{transform:translate3d(0,1px,0) scale(1.1,.9) rotate(0deg);opacity:1}}
@keyframes lab-wing-pulse-body{0%,100%{transform:translate3d(0,0,0) scale(1);opacity:1}28%{transform:translate3d(0,-4px,0) scale(1.025,.99);opacity:.96}52%{transform:translate3d(0,-6px,0) scale(.94,1.055);opacity:.9}74%{transform:translate3d(0,-3px,0) scale(1.035,.985);opacity:1}}
@keyframes lab-branch-breathe{0%,100%{transform:scale(.985) rotate(-.6deg)}50%{transform:scale(1.015) rotate(.6deg)}}
@keyframes lab-vine-embrace{0%,100%{transform:scale(.99)}50%{transform:scale(1.01)}}
@keyframes lab-leap-shadow{0%,100%{transform:scale(1);opacity:.28}30%{transform:scale(.66);opacity:.14}55%{transform:scale(.88);opacity:.22}}
@keyframes lab-trail-step{0%{transform:translateX(6px);opacity:0}25%,70%{transform:translateX(0);opacity:1}100%{transform:translateX(-2px);opacity:0}}
@keyframes lab-wing-close{0%,100%{transform:translateX(0) scaleX(1);opacity:.9}50%{transform:translateX(9px) scaleX(.82);opacity:1}}
@keyframes lab-wing-close-mirror{0%,100%{transform:translateX(0) scaleX(1);opacity:.9}50%{transform:translateX(-9px) scaleX(.82);opacity:1}}
@keyframes lab-wing-halo{0%,100%{transform:scale(.96) rotate(0deg);opacity:.4}50%{transform:scale(1.05) rotate(8deg);opacity:.7}}
@keyframes lab-leafscan-sweep{0%{transform:translateY(-56%);opacity:0}18%{opacity:.85}50%{transform:translateY(48%);opacity:.85}82%{opacity:0}100%{transform:translateY(56%);opacity:0}}
@keyframes lab-compass-breath{0%,100%{transform:scale(1);opacity:.9}50%{transform:scale(1.07);opacity:1}}
@keyframes lab-footprint-stamp{0%{transform:translateY(-6px) scale(.6);opacity:0}20%,75%{transform:translateY(0) scale(1);opacity:1}100%{transform:translateY(2px) scale(.9);opacity:0}}
@keyframes lab-winglink-pulse{0%,100%{transform:scale(1);opacity:.9}50%{transform:scale(1.05);opacity:1}}
@keyframes lab-winglink-beam{0%,100%{opacity:.35}50%{opacity:.85}}
/* ===== prefers-reduced-motion：关闭全部动画，保留静态结构与文字提示 ===== */
@media (prefers-reduced-motion:reduce){
  #companion-image,.companion-motion *,.board-leafscan-stage,.board-leafscan-vein,.board-compass-ring,.board-footprint,.board-winglink-ring,.board-winglink-wing,.board-winglink-beam,.winglink-bridge{animation:none!important}
  #companion-image{will-change:auto!important}
  .companion-motion--leaf-gaze-static .companion-gaze-ear{transform:rotate(0);opacity:.95}
  .companion-motion--leaf-gaze-static .companion-gaze-ring--inner{transform:scale(1);opacity:.7}
  .companion-motion--leaf-gaze-static .companion-gaze-ring--outer{transform:scale(1);opacity:.5}
  .companion-motion--trail-leap-static .companion-leap-shadow{transform:scale(1);opacity:.25}
  .companion-motion--trail-leap-static .companion-trail-step{transform:none;opacity:.9}
  .companion-motion--wing-pulse-static .companion-wing--left{transform:translateX(4px);opacity:.85}
  .companion-motion--wing-pulse-static .companion-wing--right{transform:translateX(-4px);opacity:.85}
  .companion-motion--wing-pulse-static .companion-wing-halo{transform:none;opacity:.5}
  .board-theme--leaf-scan-static .board-leafscan-vein--mint{transform:translateY(18%);opacity:.5}
  .board-theme--leaf-scan-static .board-leafscan-vein--mist{transform:translateY(-18%);opacity:.35}
  .board-theme--footprint-compass-static .board-compass-ring{transform:scale(1);opacity:1}
  .board-theme--footprint-compass-static .board-footprint{transform:none;opacity:.9}
  .board-theme--wing-link-static .board-winglink-ring,.board-theme--wing-link-static .board-winglink-beam{transform:none;opacity:.85}
  .board-theme--wing-link-static .board-winglink-wing--a{transform:translateX(5px)}
  .board-theme--wing-link-static .board-winglink-wing--b{transform:translateX(-5px)}
  .board-theme--wing-link-static .winglink-bridge{opacity:.55}
}
`;
}

function browserJs() {
  return `(function(){
'use strict';
var P=window.SkillLabProduction;
var DIRECTIONS=['up','up-right','right','down-right','down','down-left','left','up-left'];
var LABELS={up:'上方 ↑','up-right':'右上 ↗',right:'右方 →','down-right':'右下 ↘',down:'下方 ↓','down-left':'左下 ↙',left:'左方 ←','up-left':'左上 ↖'};
// 宠物名称与当前技能 kind 全部来自真实 PET_CATALOG 与 PET_SKILL_PRESENTATIONS；
// 页面不写死任何宠物 id / 名称 / 数量。
var PET_NAMES={};P.pets.PET_CATALOG.forEach(function(pet){PET_NAMES[pet.id]=pet.name;});
function ACTIVE_KIND(petId){var presentation=P.viewModels.PET_SKILL_PRESENTATIONS[petId];return presentation?presentation.kind:'';}
var state={level:6,seed:20261120,petId:P.pets.PET_CATALOG[0].id,requestedDirection:'',candidateCount:4,effectDuration:3000,game:null,meta:null,config:null,timer:null,castingTimer:null,timelineTimers:[],motionStages:{},phase:'idle',phasePlan:null,phaseTrace:[],performanceDom:false,baselineEffect:null,effectiveEffect:null,lastPerformance:null,callLog:[],notice:'',noticeWarn:false,adaptation:null};
function $(id){return document.getElementById(id);}
// 统一图片映射：逻辑路径 → 构建时内嵌的 data URI；页面无任何图片文件路径依赖。
window.SKILL_LAB_IMAGE_DATA=JSON.parse(document.getElementById('skill-lab-image-data').textContent);
window.SKILL_LAB_MOTION_ASSETS=JSON.parse(document.getElementById('skill-lab-motion-assets').textContent);
function imageData(logicalPath){return window.SKILL_LAB_IMAGE_DATA[logicalPath]||null;}
function motionSequence(token,role){var sequence=window.SKILL_LAB_MOTION_ASSETS[token];return sequence&&sequence.role===role?sequence:null;}
function reducedMotion(){return !!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);}
function clone(value){return value===undefined?undefined:JSON.parse(JSON.stringify(value));}
function record(name,detail){state.callLog.push({sequence:state.callLog.length+1,name:name,detail:clone(detail)});if(state.callLog.length>100)state.callLog.shift();}
function randomFor(seed){var value=seed>>>0;return function(){value=(value*1664525+1013904223)>>>0;return value/4294967296;};}
function makeMeta(petId){var meta=P.pets.createPetMeta();for(var level=1;level<=10;level+=1){meta=P.pets.applyLevelReward(meta,{won:true,level:level,finalScore:500+level,previousBest:null}).meta;}P.pets.PET_CATALOG.forEach(function(pet){var result=P.pets.redeemPet(meta,pet.id,10);if(!result.ok)throw new Error('真实宠物创建失败 '+result.reason);meta=result.meta;});return P.pets.equipPet(meta,petId);}
function clearEffectTimer(){if(state.timer!==null){clearTimeout(state.timer);state.timer=null;}}
// 演出 DOM 清理：移除棋盘主题层/翼形连接与 companion 动作层；重开/换宠/换关/
// 手动/自动 resolve 都必须调用，保证不留残余动画节点。
function clearMotionTimelines(){state.timelineTimers.forEach(function(timer){clearTimeout(timer);});state.timelineTimers=[];state.motionStages={};}
function clearPerformanceDom(){var board=$('board');if(board){Array.prototype.forEach.call(board.querySelectorAll('.skill-theme-layer'),function(node){node.remove();});}var motion=$('companion-motion');if(motion){motion.className='companion-motion';motion.innerHTML='';motion.removeAttribute('data-motion-token');}var image=$('companion-image');if(image){var previous=image.getAttribute('data-pet-motion');if(previous)image.classList.remove('companion-pet--'+previous);image.classList.remove('companion-pet--leaping');image.removeAttribute('data-pet-motion');image.style.willChange='';image.style.animationDuration='';}var had=state.performanceDom;state.performanceDom=false;return had;}
// 统一清两类 timer（casting 相位 timer + resolve timer）并落清理轨迹。
function clearPhaseTimers(reason){clearMotionTimelines();var casting=state.castingTimer!==null,resolve=state.timer!==null;clearEffectTimer();if(state.castingTimer!==null){clearTimeout(state.castingTimer);state.castingTimer=null;}var dom=clearPerformanceDom();var from=state.phase;state.phase='idle';if(casting||resolve||dom||from!=='idle'){state.phaseTrace.push({at:new Date().toISOString(),event:'cleanup',reason:reason,fromPhase:from,clearedCastingTimer:casting,clearedResolveTimer:resolve,performanceDomRemoved:dom});if(state.phaseTrace.length>60)state.phaseTrace.shift();}}
function notify(message,warn){state.notice=message;state.noticeWarn=warn===true;}
function layout(){return {compactLevel:0,rows:state.config.rows,columns:state.config.columns};}
function currentBoard(phase){return P.viewModels.buildMemoryBoard(state.game,layout(),phase||'active');}
function partnerFor(game,card){return game.cards.find(function(other){return other.id!==card.id&&other.symbol===card.symbol&&!other.isMatched;})||null;}
// LAB ONLY：仅用于给方向按钮寻找可试首卡，绝不写入 effect，也不调用技能。
function labDirectionBetween(game,anchor,partner){var ai=game.cards.indexOf(anchor),pi=game.cards.indexOf(partner);var rd=Math.floor(pi/game.columns)-Math.floor(ai/game.columns);var cd=(pi%game.columns)-(ai%game.columns);var vertical=rd<0?'up':rd>0?'down':'';var horizontal=cd<0?'left':cd>0?'right':'';return vertical?(horizontal?vertical+'-'+horizontal:vertical):horizontal;}
function geometryProblem(direction){if(!direction)return '';var rows=state.config.rows,columns=state.config.columns;if(rows<2&&/up|down/.test(direction))return '当前关卡只有一行，几何上不存在纵向或斜向：'+LABELS[direction]+'。未伪造方向、未耗能。';if(columns<2&&/left|right/.test(direction))return '当前关卡只有一列，几何上不存在横向或斜向：'+LABELS[direction]+'。未伪造方向、未耗能。';return '';}
function compatibleAnchorIds(direction){if(!direction||state.game.selectedIds.length||state.game.skillEffect)return [];var problem=geometryProblem(direction);if(problem)return [];return state.game.cards.filter(function(card){if(card.isMatched||card.isFlipped)return false;var partner=partnerFor(state.game,card);return partner&&!partner.isFlipped&&labDirectionBetween(state.game,card,partner)===direction;}).map(function(card){return card.id;});}
function directionNotice(direction){if(!direction){notify('已取消方向筛选。仍须真实首翻与 usePetSkill。');return;}var problem=geometryProblem(direction);if(problem){notify(problem,true);return;}var count=compatibleAnchorIds(direction).length;if(!count){notify('当前确定性棋盘没有可产生 '+LABELS[direction]+' 的首卡。请换种子/关卡；不会伪造方向。',true);}else{notify('已选择 '+LABELS[direction]+'：棋盘 ◎ 标出 '+count+' 张相容首卡。请真实首翻后再施放。');}}
function newRound(reason){state.phaseTrace=[];state.phasePlan=null;clearPhaseTimers('restart');state.level=Number($('level').value);state.seed=Number($('seed').value);state.candidateCount=Number($('candidate-count').value);state.effectDuration=Number($('effect-duration').value);state.config=P.challenge.requireLevelConfig(state.level);state.meta=makeMeta(state.petId);state.baselineEffect=null;state.effectiveEffect=null;state.adaptation=null;state.callLog=[];var preview=P.game.createGameForLevel(state.config,randomFor(state.seed));record('createGameForLevel',{level:state.level,seed:state.seed,status:preview.status});state.game=P.game.endPreview(preview);record('endPreview',{status:state.game.status,cards:state.game.cards.length});notify((reason||'已重开')+'：L'+state.level+' / seed '+state.seed+'，棋盘与首卡可确定性复现。');render();}
function firstFlip(id){clearPhaseTimers('first-flip');var chosen=id||$('anchor').value;var before=state.game;var next=P.game.selectCard(before,chosen);record('selectCard',{id:chosen,changed:next!==before,selectedIds:next.selectedIds});state.game=next;if(next===before){notify('首翻被真实 selectCard 守卫拒绝（已双选、技能锁或该卡不可翻）。',true);}else{var card=next.cards.find(function(item){return item.id===chosen;});var partner=partnerFor(next,card);var actual=partner?labDirectionBetween(next,card,partner):'';if(state.requestedDirection&&actual!==state.requestedDirection){notify('真实首卡产生的是 '+(LABELS[actual]||actual)+'，不是所选 '+LABELS[state.requestedDirection]+'。可重开并选择 ◎ 首卡。',true);}else{notify('真实首翻完成：'+chosen+(state.requestedDirection?'，几何符合 '+LABELS[actual]:'')+'。现在可施放。');}}render();}
// LAB ONLY：只裁剪真实 candidateEffect 的展示集合；保留原始 effect，绝不创造 partner。
function adaptCandidates(used,baseline,count){var anchor=used.cards.find(function(card){return card.id===baseline.anchorId;});var partner=used.cards.find(function(card){return card.id!==anchor.id&&card.symbol===anchor.symbol&&!card.isMatched;});if(!partner)throw new Error('真实候选基线缺少 partner');var pool=baseline.candidateIds.slice();if(count>pool.length)return null;var picked=pool.slice(0,count);if(picked.indexOf(partner.id)<0){var replace=-1;for(var i=picked.length-1;i>=0;i-=1){if(picked[i]!==partner.id){replace=i;break;}}if(replace<0)return null;picked[replace]=partner.id;}var order=new Map(used.cards.map(function(card,index){return [card.id,index];}));picked.sort(function(a,b){return order.get(a)-order.get(b);});var effect=Object.assign({},baseline,{candidateIds:picked});return Object.assign({},used,{skillEffect:effect,hintIds:picked.slice()});}
function useSkill(){var can=P.petSkills.canUsePetSkill(state.meta,state.game);record('canUsePetSkill',{petId:state.petId,result:can});if(!can){var rejected=P.petSkills.usePetSkill(state.meta,state.game);record('usePetSkill',{rejected:true,unchanged:rejected===state.game});state.game=rejected;notify('真实技能守卫拒绝：需要 playing + 恰好首翻一张 + 未使用 + 有能量 + 无技能锁。状态与能量不变。',true);render();return;}
if(ACTIVE_KIND(state.petId)==='candidates'){var hidden=state.game.cards.filter(function(card){return state.game.selectedIds.indexOf(card.id)<0&&!card.isMatched&&!card.isFlipped;});if(!Number.isInteger(state.candidateCount)||state.candidateCount<2||state.candidateCount>4||state.candidateCount>hidden.length){notify('实验参数不可行：L'+state.level+' 当前首翻后只有 '+hidden.length+' 张背面卡，无法精确给出 '+state.candidateCount+' 个候选。未调用 usePetSkill、未耗能；请改为 2–'+Math.min(4,hidden.length)+'。',true);render();return;}}
if(!Number.isFinite(state.effectDuration)||state.effectDuration<100||state.effectDuration>10000){notify('LAB 效果时长须为 100–10000ms；未施放、未耗能。',true);render();return;}
var before=state.game;var used=P.petSkills.usePetSkill(state.meta,before);record('usePetSkill',{petId:state.petId,changed:used!==before,energyBefore:before.resonanceEnergy,energyAfter:used.resonanceEnergy,effectKind:used.skillEffect&&used.skillEffect.kind});if(used===before||!used.skillEffect){notify('真实 usePetSkill 未产生效果，能量不变。',true);render();return;}state.baselineEffect=clone(used.skillEffect);var effective=used;state.adaptation={candidateCount:{requested:state.candidateCount,production:used.skillEffect.kind==='candidates'?used.skillEffect.candidateIds.length:null,applied:false},effectDurationMs:{requested:state.effectDuration,productionDomainValue:null,applied:true}};
if(used.skillEffect.kind==='candidates'&&used.skillEffect.candidateIds.length!==state.candidateCount){effective=adaptCandidates(used,used.skillEffect,state.candidateCount);if(!effective){notify('LAB 候选适配不可行；保留真实基线且本次状态不提交、不耗能。',true);render();return;}state.adaptation.candidateCount.applied=true;record('LAB_ONLY.adaptCandidateCount',{baseline:used.skillEffect.candidateIds.length,requested:state.candidateCount});}
// LAB 相位时长：casting = min(注册表 castingDurationMs, floor(总时长/4))，
// 剩余为 active；真实 resolve 仍在总时长（effect-duration）触发。
// 300ms 实验即 casting 75ms + active 225ms，300ms 准时 resolve。
var presentationToken=P.skillPresentation.getSkillPresentation(state.petId,'casting');
var castingMs=Math.min(presentationToken.castingDurationMs,Math.max(1,Math.floor(state.effectDuration/4)));
var activeMs=Math.max(0,state.effectDuration-castingMs);
state.game=effective;state.lastPerformance={petId:state.petId,level:state.level,seed:state.seed,candidateCount:state.candidateCount,effectDuration:state.effectDuration,requestedDirection:state.requestedDirection,firstCardId:before.selectedIds[0]||null};state.effectiveEffect=clone(effective.skillEffect);if(state.requestedDirection&&effective.skillEffect.kind==='direction'&&effective.skillEffect.direction!==state.requestedDirection){notify('真实 effect 为 '+LABELS[effective.skillEffect.direction]+'，与筛选目标不同；未篡改 effect。',true);}else{notify('真实技能已施放：能量 1 → 0，技能锁同步生效。LAB 相位链 casting '+castingMs+'ms → active '+activeMs+'ms；总 '+state.effectDuration+'ms 时由 LAB 定时器调用真实 resolvePetSkill（effect-duration = 点击到真实 resolve 的总时长）。');}clearPhaseTimers('re-cast');state.phase='casting';state.phasePlan={labOnly:true,requestedDurationMs:state.effectDuration,castingMs:castingMs,activeMs:activeMs,castingDurationMsToken:presentationToken.castingDurationMs,resolveAfterMsToken:presentationToken.resolveAfterMs};state.phaseTrace.push({at:new Date().toISOString(),event:'phase',from:'idle',to:'casting',requestedDurationMs:state.effectDuration,castingMs:castingMs,activeMs:activeMs});state.castingTimer=setTimeout(function(){if(state.phase!=='casting'||state.game.skillEffect===null){state.castingTimer=null;return;}state.castingTimer=null;state.phase='active';state.phaseTrace.push({at:new Date().toISOString(),event:'phase',from:'casting',to:'active'});render();startBoardMotionTimeline();},castingMs);state.timer=setTimeout(function(){resolveSkill(true);},state.effectDuration);record('LAB_ONLY.phasePlan',{labOnly:true,requestedDurationMs:state.effectDuration,castingMs:castingMs,activeMs:activeMs,castingDurationMsToken:presentationToken.castingDurationMs,resolveAfterMsToken:presentationToken.resolveAfterMs});render();startPerformanceTimelines();}
function resolveSkill(automatic){var fromPhase=state.phase;var trigger=automatic?'LAB_ONLY.timer':'manual';clearPhaseTimers('resolve:'+(automatic?'auto':'manual'));var before=state.game;var resolved=P.petSkills.resolvePetSkill(before);record('resolvePetSkill',{trigger:trigger,changed:resolved!==before,hadEffect:!!before.skillEffect,hintIdsBefore:before.hintIds.length,hintIdsAfter:resolved.hintIds.length});state.game=resolved;state.phaseTrace.push({at:new Date().toISOString(),event:'resolve',trigger:trigger,fromPhase:fromPhase});if(before.skillEffect&&before.skillEffect.kind==='reveal'){state.effectiveEffect=clone(before.skillEffect);}notify(resolved===before?'真实 resolvePetSkill 无需收尾：当前无活动效果。':'真实 resolvePetSkill 收尾完成：清除技能锁；首卡保留，临时翻开的 partner 盖回；本局能量仍为 0（相位与两类 timer 已随收尾清理）。');render();}
function replayPerformance(){var snapshot=clone(state.lastPerformance);if(!snapshot||!snapshot.firstCardId){notify('尚无可重播演出：请先完成一次真实首翻与技能施放。',true);render();return false;}state.petId=snapshot.petId;$('level').value=String(snapshot.level);$('seed').value=String(snapshot.seed);$('candidate-count').value=String(snapshot.candidateCount);$('effect-duration').value=String(snapshot.effectDuration);state.requestedDirection=snapshot.requestedDirection||'';$('direction').value=state.requestedDirection;newRound('重播演出');record('LAB_ONLY.replay',{event:'start',snapshot:snapshot});firstFlip(snapshot.firstCardId);if(state.game.selectedIds.length!==1||state.game.selectedIds[0]!==snapshot.firstCardId){record('LAB_ONLY.replay',{event:'rejected',reason:'firstFlip',firstCardId:snapshot.firstCardId});notify('重播首卡未通过真实 selectCard；未施放、未耗能。',true);render();return false;}useSkill();var started=!!state.game.skillEffect;record('LAB_ONLY.replay',{event:started?'started':'rejected',reason:started?'real-firstFlip-useSkill':'useSkill',firstCardId:snapshot.firstCardId,effectDuration:snapshot.effectDuration});notify(started?'重播演出已启动：保存的 pet/level/seed/candidate/direction/首卡已经 newRound 复位，并重新走真实 firstFlip/selectCard 与 canUsePetSkill/usePetSkill。':'重播被真实技能守卫拒绝；未伪造 effect。',!started);render();return started;}
function exportDocument(){var documentData={schema:'memory-match.skill-lab.export.v1',labOnly:true,productionWriteback:false,exportedAt:new Date().toISOString(),source:{entry:'miniprogram/components/shared/view-models.ts',compiler:'typescript/commonjs/ES2020',runtime:'real compiled production functions',petImages:P.pets.PET_CATALOG.map(function(pet){return '../../miniprogram'+P.manifest.PET_IMAGE_MAP[pet.id];}),imageEmbed:{entries:Object.keys(window.SKILL_LAB_IMAGE_DATA).length,pets:P.pets.PET_CATALOG.length,fruits:P.manifest.FRUIT_FILE_NAMES.length,scheme:'data:image/png;base64',note:'导出仅保留逻辑路径供审计，不内嵌 base64'}},parameters:{petId:state.petId,level:state.level,seed:state.seed,firstCardId:state.game.selectedIds[0]||null,requestedDirection:state.requestedDirection||null,labOnly:{candidateCount:state.candidateCount,effectDurationMs:state.effectDuration}},petMeta:clone(state.meta),game:clone(state.game),productionBaselineEffect:clone(state.baselineEffect),labEffectiveEffect:clone(state.effectiveEffect),labAdaptation:clone(state.adaptation),labPhase:{phase:state.phase,semantics:'effect-duration = 点击到真实 resolve 的总时长；casting/active 只影响演出渲染，不改真实 effect',requestedDurationMs:state.effectDuration,castingMs:state.phasePlan?state.phasePlan.castingMs:null,activeMs:state.phasePlan?state.phasePlan.activeMs:null,castingDurationMsToken:state.phasePlan?state.phasePlan.castingDurationMsToken:null,resolveAfterMsToken:state.phasePlan?state.phasePlan.resolveAfterMsToken:null,phasePlan:clone(state.phasePlan),phaseTrace:clone(state.phaseTrace),timersActive:{casting:state.castingTimer!==null,resolve:state.timer!==null}},sharedViewModels:{board:P.viewModels.buildMemoryBoard(state.game,layout()),actions:P.viewModels.buildActionsViewModel(state.game,layout(),state.meta),companion:P.viewModels.buildCompanionGuide(state.game,layout(),state.meta),hud:P.viewModels.buildHudViewModel(state.game,state.config,layout())},callLog:clone(state.callLog),notices:state.notice};return documentData;}
function exportJson(){var data=exportDocument();var text=JSON.stringify(data,null,2);$('export-output').value=text;window.__lastSkillLabExport=clone(data);var blob=new Blob([text],{type:'application/json'});var url=URL.createObjectURL(blob);var link=document.createElement('a');link.href=url;link.download='skill-lab-L'+state.level+'-seed-'+state.seed+'.json';document.body.appendChild(link);link.click();link.remove();setTimeout(function(){URL.revokeObjectURL(url);},1000);notify('JSON 已导出：labOnly=true、productionWriteback=false；仅下载快照，不写回任何生产文件。');render();}
function cardContent(card){if(!card.faceUp)return '<span class="back" aria-hidden="true">✦</span>';if(card.image){var uri=imageData(card.image);if(uri)return '<img src="'+uri+'" alt="已翻开的果实">';}return '<span>'+card.symbol+'</span>';}
// 主题层：只按棋盘 VM 的真实 skill 结构生成；类名全部来自注册表 token
// （boardTheme / staticBoardTheme），方向罗盘与脚印读真实 direction effect。
function boardThemeLayer(board){
if(board.skill.kind==='direction'){
var footprints=board.skill.footprints.map(function(){return '<i class="board-footprint">⌁</i>';}).join('');
return '<div class="skill-theme-layer"><div class="board-direction-compass board-compass--'+board.boardTheme+'" data-direction="'+board.skill.direction+'" data-row-delta="'+board.skill.rowDelta+'" data-column-delta="'+board.skill.columnDelta+'" role="img" aria-label="'+board.skill.label+'"><span class="board-compass-ring"><i class="board-compass-needle">▲</i><b class="board-compass-arrow">'+board.skill.arrow+'</b></span><span class="board-direction-copy"><b>'+board.skill.directionLabel+'</b><span>'+board.skill.footprintCount+' 步</span></span><span class="board-footprint-trail board-trail--'+board.boardTheme+'">'+footprints+'</span></div></div>';
}
if(board.skill.kind==='reveal'){
// 翼形连接：精准一对两卡中心连一条装饰光带（网格几何近似定位，
// transform 由渲染时一次性计算，动画仅 opacity）。
var anchorIndex=-1,partnerIndex=-1;
board.cards.forEach(function(card,index){if(card.id===board.skill.anchorId)anchorIndex=index;if(card.id===board.skill.partnerId)partnerIndex=index;});
var bridge='';
if(anchorIndex>=0&&partnerIndex>=0&&board.columns>0&&board.rows>0){
var ax=(anchorIndex%board.columns+0.5)/board.columns*100,ay=(Math.floor(anchorIndex/board.columns)+0.5)/board.rows*100;
var bx=(partnerIndex%board.columns+0.5)/board.columns*100,by=(Math.floor(partnerIndex/board.columns)+0.5)/board.rows*100;
var dx=bx-ax,dy=by-ay;
var length=Math.sqrt(dx*dx+dy*dy);
var angle=Math.atan2(dy,dx)*180/Math.PI;
bridge='<i class="winglink-bridge" style="left:'+ax.toFixed(2)+'%;top:'+ay.toFixed(2)+'%;width:'+length.toFixed(2)+'%;transform:rotate('+angle.toFixed(2)+'deg)"></i>';
}
return '<div class="skill-theme-layer">'+bridge+'</div>';
}
return '';
}
function motionStageImage(token,className,role){var sequence=motionSequence(token,role);if(!sequence)return '';return '<img class="'+className+'" data-motion-role="'+token+'" data-motion-stage="" src="'+sequence.steps[0].src+'" alt="">';}
function cardDecoration(card,board){if(card.candidate){var leafDecoration='<span class="board-leafscan" aria-hidden="true">'+motionStageImage(board.boardTheme,'board-leafscan-stage','boardTheme')+'<i class="board-leafscan-vein board-leafscan-vein--mint"></i><i class="board-leafscan-vein board-leafscan-vein--mist"></i></span>';return leafDecoration+'<span class="tag">候选</span>';}if(card.precise){var wingDecoration='<span class="board-winglink" aria-hidden="true"><i class="board-winglink-ring board-winglink-ring--inner"></i><i class="board-winglink-ring board-winglink-ring--outer"></i><i class="board-winglink-wing board-winglink-wing--a"></i><i class="board-winglink-wing board-winglink-wing--b"></i><i class="board-winglink-beam"></i></span>';return wingDecoration+'<span class="tag">精准一对</span>';}return '';}
function createCardNode(card){var node=document.createElement('button');node.type='button';node.dataset.cardId=card.id;return node;}
function patchCard(node,card,index,board,compatible){var isCompatible=compatible.indexOf(card.id)>=0;node.className=['card',card.faceUp?'face-up':'',card.selected?'selected':'',card.candidate?'candidate':'',card.precise?'precise':'',card.directionAnchor?'direction-anchor':'',isCompatible?'lab-direction':''].filter(Boolean).join(' ');node.dataset.labDirections=isCompatible?state.requestedDirection:'';node.setAttribute('aria-label',['第 '+(index+1)+' 张',card.faceUp?'已翻开':'背面',card.candidate?((PET_NAMES[state.petId]||'宠物')+'候选'):card.precise?'精准照亮':card.directionAnchor?'方向锚点':'',isCompatible?'相容方向首卡':''].filter(Boolean).join('，'));node.disabled=!board.interactive;var signature=JSON.stringify([card.faceUp,card.image,card.symbol,card.candidate,card.precise,(card.candidate||card.precise)?board.boardTheme:'']);if(node._skillLabContent!==signature){node.innerHTML=cardContent(card)+cardDecoration(card,board);node._skillLabContent=signature;}}
function patchBoardThemeLayer(board){var html=boardThemeLayer(board);var layer=null;Array.prototype.forEach.call($('board').children,function(node){if(node.classList&&node.classList.contains('skill-theme-layer'))layer=node;});if(!html){if(layer)layer.remove();return;}var signature=JSON.stringify([board.boardTheme,board.staticBoardTheme,board.rows,board.columns,board.skill]);if(layer&&layer._skillLabTheme===signature)return;if(!layer){$('board').insertAdjacentHTML('beforeend',html);layer=$('board').querySelector('.skill-theme-layer');}else{layer.innerHTML=html.replace(/^<div class="skill-theme-layer">|<\/div>$/g,'');}layer._skillLabTheme=signature;}
function renderBoard(board){var compatible=compatibleAnchorIds(state.requestedDirection);var boardNode=$('board');boardNode.style.setProperty('--columns',board.columns);boardNode.className='board board--phase-'+board.phase+' board-theme--'+board.boardTheme+' board-theme--'+board.staticBoardTheme;var existing=Object.create(null),used=Object.create(null);Array.prototype.forEach.call(boardNode.children,function(node){if(node.dataset&&node.dataset.cardId)existing[node.dataset.cardId]=node;});board.cards.forEach(function(card,index){var node=existing[card.id]||createCardNode(card);used[card.id]=true;patchCard(node,card,index,board,compatible);var current=boardNode.children[index];if(current!==node)boardNode.insertBefore(node,current||null);});Object.keys(existing).forEach(function(id){if(!used[id])existing[id].remove();});patchBoardThemeLayer(board);}
// companion 施法动作层：结构与类名全部来自注册表 token（petMotion /
// staticPetMotion，经 buildCompanionGuide 相位 VM 产出），不写 petId 分支。
function companionMotionMarkup(token){if(token==='leaf-gaze'){return motionStageImage(token,'companion-branch-stage','petMotion')+'<i class="companion-gaze-ear companion-gaze-ear--a"></i><i class="companion-gaze-ear companion-gaze-ear--b"></i><i class="companion-gaze-ring companion-gaze-ring--inner"></i><i class="companion-gaze-ring companion-gaze-ring--outer"></i>';}if(token==='trail-leap'){return '<i class="companion-leap-shadow"></i><span class="companion-trail-steps"><i class="companion-trail-step companion-trail-step--1">⌁</i><i class="companion-trail-step companion-trail-step--2">⌁</i><i class="companion-trail-step companion-trail-step--3">⌁</i></span>';}if(token==='wing-pulse'){return '<i class="companion-wing companion-wing--left"></i><i class="companion-wing companion-wing--right"></i><i class="companion-wing-halo"></i>';}return '';}
function applyCompanionMotion(companion){
var node=$('companion-motion');var image=$('companion-image');
var classes=['companion-motion'];
if(companion.petMotion&&companion.petMotion!=='idle'){classes.push('companion-motion--'+companion.petMotion);}
if(companion.staticPetMotion&&companion.staticPetMotion!=='idle'){classes.push('companion-motion--'+companion.staticPetMotion);}
node.className=classes.join(' ');
var token=companion.petMotion&&companion.petMotion!=='idle'?companion.petMotion:'';
if(node.getAttribute('data-motion-token')!==token){node.innerHTML=companionMotionMarkup(token);node.setAttribute('data-motion-token',token);}
var previous=image.getAttribute('data-pet-motion')||'';
if(previous!==token){if(previous)image.classList.remove('companion-pet--'+previous);image.classList.remove('companion-pet--leaping');if(token){image.classList.add('companion-pet--'+token);if(token==='trail-leap')image.classList.add('companion-pet--leaping');image.setAttribute('data-pet-motion',token);}else{image.removeAttribute('data-pet-motion');}}
var duration=state.effectDuration+'ms';if(token&&image.style.animationDuration!==duration)image.style.animationDuration=duration;if(!token)image.style.animationDuration='';image.style.willChange=token&&!reducedMotion()?'transform, opacity':'';
}
function applyMotionStage(token,role,index){var sequence=motionSequence(token,role);if(!sequence||!sequence.steps[index])return;var step=sequence.steps[index];state.motionStages[role+':'+token]=index;Array.prototype.forEach.call(document.querySelectorAll('[data-motion-role="'+token+'"]'),function(node){if(node.getAttribute('src')!==step.src)node.setAttribute('src',step.src);node.style.opacity=String(step.opacity);node.setAttribute('data-motion-stage',step.id);});state.phaseTrace.push({at:new Date().toISOString(),event:'motionStage',role:role,token:token,stageId:step.id,stageIndex:index});if(state.phaseTrace.length>60)state.phaseTrace.shift();}
function startMotionTimeline(token,role,durationMs){var sequence=motionSequence(token,role);if(!sequence||!(durationMs>0))return;if(reducedMotion()){applyMotionStage(token,role,sequence.steps.length-1);return;}applyMotionStage(token,role,0);var elapsed=0;var schedule=function(index,delay){var timer=setTimeout(function(){state.timelineTimers=state.timelineTimers.filter(function(item){return item!==timer;});applyMotionStage(token,role,index);},Math.max(0,delay));state.timelineTimers.push(timer);};for(var index=1;index<sequence.steps.length;index+=1){elapsed+=sequence.steps[index-1].durationRatio*durationMs;schedule(index,elapsed);}}
function startPerformanceTimelines(){var token=$('companion-motion').getAttribute('data-motion-token');startMotionTimeline(token,'petMotion',state.effectDuration);}
function startBoardMotionTimeline(){var board=currentBoard(state.phase);var duration=state.phasePlan?state.phasePlan.activeMs:state.effectDuration;startMotionTimeline(board.boardTheme,'boardTheme',duration);}
function render(){var phaseForVm=state.phase;var board=currentBoard(phaseForVm);var actions=P.viewModels.buildActionsViewModel(state.game,layout(),state.meta);var companion=P.viewModels.buildCompanionGuide(state.game,layout(),state.meta,phaseForVm);var hud=P.viewModels.buildHudViewModel(state.game,state.config,layout());document.querySelectorAll('[data-pet]').forEach(function(button){button.setAttribute('aria-pressed',String(button.dataset.pet===state.petId));});document.querySelectorAll('[data-direction]').forEach(function(button){button.classList.toggle('active',button.dataset.direction===state.requestedDirection);});document.querySelectorAll('[data-effect-duration]').forEach(function(button){var active=Number(button.dataset.effectDuration)===state.effectDuration;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});$('active-pet').textContent=PET_NAMES[state.petId]||state.petId;$('energy').textContent=state.game.resonanceEnergy;$('skill-state').textContent=actions.hintState;$('progress').textContent=board.progress.matchedPairs+' / '+board.progress.totalPairs;$('round-fingerprint').textContent='L'+state.level+' · '+state.config.rows+'×'+state.config.columns+' · seed '+state.seed;var companionImage=$('companion-image');var companionSrc=imageData(companion.petImage)||'';if(companionImage.src!==companionSrc)companionImage.src=companionSrc;companionImage.alt=companion.petName;$('companion-name').textContent=companion.petName+' · '+companion.skillName;$('companion-guide').textContent=companion.guide;$('direction-result').textContent=state.game.skillEffect&&state.game.skillEffect.kind==='direction'?LABELS[state.game.skillEffect.direction]+' · '+state.game.skillEffect.footprintCount+' 枚真实脚印':'';$('phase-state').textContent=state.phase+(state.phasePlan?' · casting '+state.phasePlan.castingMs+'ms / active '+state.phasePlan.activeMs+'ms':'');applyCompanionMotion(companion);state.performanceDom=(board.boardTheme&&board.boardTheme!=='none')||(companion.petMotion&&companion.petMotion!=='idle');$('baseline-effect').textContent=JSON.stringify(state.baselineEffect,null,2);$('effective-effect').textContent=JSON.stringify(state.game.skillEffect||state.effectiveEffect,null,2);$('vm-evidence').textContent=JSON.stringify({hud:hud,actions:actions,boardSkill:board.skill},null,2);$('call-log').innerHTML=state.callLog.map(function(call){return '<li><b>'+call.name+'</b> '+String(JSON.stringify(call.detail)).replace(/[&<>]/g,function(char){return {'&':'&amp;','<':'&lt;','>':'&gt;'}[char];})+'</li>';}).join('');$('notice').textContent=state.notice;$('notice').classList.toggle('warn',state.noticeWarn);$('use-skill').disabled=actions.hintDisabled;$('resolve-skill').disabled=!state.game.skillEffect;$('first-flip').disabled=!board.interactive||state.game.selectedIds.length!==0;$('anchor').disabled=state.game.selectedIds.length!==0;renderBoard(board);if(document.activeElement!==$('anchor')){var selected=state.game.selectedIds[0]||$('anchor').value;$('anchor').innerHTML=state.game.cards.map(function(card,index){return '<option value="'+card.id+'">第 '+(index+1)+' 张 · '+card.id+'</option>';}).join('');if(selected)$('anchor').value=selected;}}
function setEffectDuration(value){state.effectDuration=Number(value);$('effect-duration').value=String(state.effectDuration);notify('LAB 效果时长已更新为 '+state.effectDuration+'ms；作为下一次施放「点击到真实 resolve」的总时长，按 casting/active 相位链分配，不改生产领域。');render();}
function chooseDirection(direction){state.requestedDirection=direction||'';$('direction').value=state.requestedDirection;directionNotice(state.requestedDirection);render();}
$('board').addEventListener('click',function(event){var button=event.target.closest('[data-card-id]');if(button&&$('board').contains(button)&&!button.disabled)firstFlip(button.dataset.cardId);});
document.querySelectorAll('[data-pet]').forEach(function(button){button.addEventListener('click',function(){state.petId=button.dataset.pet;state.requestedDirection='';$('direction').value='';newRound(PET_NAMES[state.petId]+' 已上场');});});
document.querySelectorAll('[data-direction]').forEach(function(button){button.addEventListener('click',function(){chooseDirection(button.dataset.direction);});});
document.querySelectorAll('[data-effect-duration]').forEach(function(button){button.addEventListener('click',function(){setEffectDuration(Number(button.dataset.effectDuration));});});
$('level').addEventListener('change',function(){newRound('关卡已切换');});$('seed').addEventListener('change',function(){newRound('种子已应用');});$('candidate-count').addEventListener('change',function(){newRound('LAB 候选参数已应用并重开');});$('effect-duration').addEventListener('change',function(){setEffectDuration(Number($('effect-duration').value));});$('direction').addEventListener('change',function(){chooseDirection($('direction').value);});$('anchor').addEventListener('change',function(){if(state.game.selectedIds.length)newRound('首卡选择变化，已重开');});$('restart').addEventListener('click',function(){newRound('手动重开');});$('replay-performance').addEventListener('click',replayPerformance);$('first-flip').addEventListener('click',function(){firstFlip();});$('use-skill').addEventListener('click',useSkill);$('resolve-skill').addEventListener('click',function(){resolveSkill(false);});$('export-json').addEventListener('click',exportJson);
window.SkillLab={getState:function(){return clone({labOnly:true,productionWriteback:false,petId:state.petId,level:state.level,seed:state.seed,requestedDirection:state.requestedDirection,candidateCount:state.candidateCount,effectDuration:state.effectDuration,game:state.game,baselineEffect:state.baselineEffect,effectiveEffect:state.effectiveEffect,adaptation:state.adaptation,callLog:state.callLog,notice:state.notice,phase:state.phase,phasePlan:state.phasePlan,phaseTrace:state.phaseTrace,lastPerformance:state.lastPerformance,motionStages:state.motionStages,timelineTimerCount:state.timelineTimers.length,timerActive:state.timer!==null,castingTimerActive:state.castingTimer!==null});},firstFlip:firstFlip,useSkill:useSkill,resolveSkill:function(){resolveSkill(false);},restart:function(){newRound('API 重开');},chooseDirection:chooseDirection,exportDocument:exportDocument,compatibleAnchorIds:compatibleAnchorIds,replayPerformance:replayPerformance};window.replayPerformance=replayPerformance;
newRound('实验室就绪');window.__SKILL_LAB_READY__=true;
})();`;
}

// 音频试听脚本：独立内联脚本块，不引用 SkillLabProduction / SkillLab（游戏规则零耦合）。
// 无自动播放：唯一的 play() 调用位于「播放」按钮的 click 事件处理内；
// 停止 = 暂停并归零 currentTime；每条素材独立音量；BGM 循环开关实时生效。
function audioJs() {
  return `(function(){
'use strict';
var DATA=JSON.parse(document.getElementById('skill-lab-audio-data').textContent);
var players={};
var currentId=null;
function panel(){return document.getElementById('audio-panel');}
function itemNode(id){return panel().querySelector('.audio-item[data-audio-id="'+id+'"]');}
function player(id){
  if(!players[id]){
    var audio=new Audio(DATA[id]);
    audio.preload='none';
    var loopToggle=itemNode(id).querySelector('[data-audio-loop-toggle]');
    audio.loop=!!(loopToggle&&loopToggle.checked);
    var volume=itemNode(id).querySelector('[data-audio-volume]');
    if(volume)audio.volume=Math.min(1,Math.max(0,Number(volume.value)||0));
    players[id]={id:id,audio:audio};
    ['play','pause','ended','timeupdate'].forEach(function(name){audio.addEventListener(name,function(){refresh(id);});});
  }
  return players[id].audio;
}
function stateOf(id){
  var a=player(id);
  if(a.paused){return a.ended?'已播完':(a.currentTime===0?'未播放':'已暂停');}
  return '播放中'+(a.loop?'（循环）':'');
}
function refresh(id){
  var node=itemNode(id);
  if(node){var badge=node.querySelector('[data-audio-state]');if(badge)badge.textContent=stateOf(id);}
  refreshGlobal();
}
function playingIds(){return Object.keys(players).filter(function(id){return !players[id].audio.paused;});}
function refreshGlobal(){
  var playing=playingIds();
  var idElement=document.getElementById('audio-now-id');
  var stateElement=document.getElementById('audio-now-state');
  if(playing.length){idElement.textContent=playing.join('、');stateElement.textContent='播放中';}
  else if(currentId){idElement.textContent=currentId;stateElement.textContent=stateOf(currentId);}
  else{idElement.textContent='—';stateElement.textContent='未播放（等待用户点击）';}
}
// 唯一的播放入口：用户点击「播放」按钮。切换/重开棋盘、宠物技能与能量结算均不会走到这里。
panel().addEventListener('click',function(event){
  var button=event.target.closest('[data-audio-action]');
  if(!button)return;
  var node=button.closest('.audio-item');
  if(!node)return;
  var id=node.getAttribute('data-audio-id');
  var audio=player(id);
  currentId=id;
  var action=button.getAttribute('data-audio-action');
  if(action==='play'){
    var volume=node.querySelector('[data-audio-volume]');
    if(volume)audio.volume=Math.min(1,Math.max(0,Number(volume.value)||0));
    var loopToggle=node.querySelector('[data-audio-loop-toggle]');
    if(loopToggle)audio.loop=loopToggle.checked;
    var started=audio.play();
    if(started&&typeof started.catch==='function'){started.catch(function(){refresh(id);});}
  }else if(action==='pause'){
    audio.pause();
  }else if(action==='stop'){
    audio.pause();
    audio.currentTime=0;
  }
  refresh(id);
});
panel().addEventListener('input',function(event){
  var node=event.target.closest('.audio-item');
  if(!node)return;
  var id=node.getAttribute('data-audio-id');
  if(event.target.hasAttribute('data-audio-volume')){
    player(id).volume=Math.min(1,Math.max(0,Number(event.target.value)||0));
    refreshGlobal();
  }else if(event.target.hasAttribute('data-audio-loop-toggle')){
    player(id).loop=event.target.checked;
    refreshGlobal();
  }
});
window.SkillLabAudio={
  labOnly:true,
  wiredToGameRules:false,
  materialCount:Object.keys(DATA).length,
  playOnlyByUserClick:true,
  getState:function(){
    return {labOnly:true,wiredToGameRules:false,materialCount:Object.keys(DATA).length,playOnlyByUserClick:true,currentId:currentId,playingIds:playingIds(),states:Object.keys(players).map(function(id){return {id:id,state:stateOf(id),volume:players[id].audio.volume,loop:players[id].audio.loop,currentTime:players[id].audio.currentTime};})};
  }
};
window.__SKILL_LAB_AUDIO_READY__=true;
refreshGlobal();
})();`;
}

let api;
try {
  api = compileRuntime();
  const manifest = require(path.join(api.runtime, 'assets/manifest.js'));
  const pets = petCatalogView(api, manifest);
  const images = imageDataManifest(manifest, pets.length);
  const audio = audioDataManifest();
  const motion = motionDataManifest();
  const evidence = smokeProduction(api);
  evidence.skillPresentation = smokePresentation(api);
  evidence.motionAssets = motion.evidence;
  evidence.productionSourceSha256 = productionHashes(api.runtime);
  evidence.output = 'design/skill-lab/index.html';
  evidence.labOnly = true;
  evidence.productionWriteback = false;
  evidence.petCatalog = pets;
  evidence.imageData = { inline: true, scheme: 'data:image/png;base64', pets: pets.length, fruits: manifest.FRUIT_FILE_NAMES.length, entries: Object.keys(images).length };
  evidence.audio = {
    inline: true,
    scheme: 'data:audio/mpeg;base64',
    source: 'design/skill-lab/audio/manifest.json',
    schema: audio.manifest.schema,
    entries: Object.keys(audio.uris).length,
    groups: { bgm: audio.groups.bgm.length, 'sfx-basic': audio.groups['sfx-basic'].length, 'sfx-pet': audio.groups['sfx-pet'].length },
    loopable: audio.catalog.filter((item) => item.loop).length,
    userGestureOnly: true,
    playbackPolicy: 'click-to-play',
    wiredToGameRules: false,
    catalog: audio.catalog,
  };
  const runtimeSource = browserRuntime(api.runtime);
  const output = path.join(root, 'index.html');
  writeFileSync(output, renderHtml(runtimeSource, evidence, images, pets, audio, motion), 'utf8');
  console.log(`真实 tsc runtime：${evidence.functions.length} 个生产/shared 函数已实际执行`);
  console.log(`演出注册表：${evidence.skillPresentation.pets.length} 只宠物相位链已真实执行（casting ${evidence.skillPresentation.pets.map((pet) => `${pet.petId}/${pet.petMotion}/${pet.boardTheme}/${pet.castingDurationMs}ms`).join('、')}），动作/主题 token 复用编译产物，未复制第二套映射`);
  console.log(`宠物目录：${pets.length} 只（${pets.map((pet) => `${pet.name}/${pet.kind}`).join('、')}）由真实 PET_CATALOG/PET_IMAGE_MAP/PET_SKILL_PRESENTATIONS 生成`);
  console.log(`生产 smoke：effect=${evidence.baselineEffect.kind}，energy=${evidence.energyAfterUse}，resolved=${evidence.resolved}，VM=${evidence.vm.boardKind}/${evidence.vm.levelOptions}关`);
  console.log(`已内嵌 ${evidence.imageData.entries} 张 PNG（目录 ${pets.length} 宠 + 15 水果）为 data URI：页面零图片文件路径依赖`);
  console.log(`原创分镜：${motion.evidence.pngEntries} 张透明 PNG 已按 ${motion.evidence.tokens.join('、')} 序列内嵌（目录 manifest 驱动）`);
  console.log(`已内嵌 ${evidence.audio.entries} 条 MP3（${evidence.audio.groups.bgm} BGM + ${evidence.audio.groups['sfx-basic']} 基础 + ${evidence.audio.groups['sfx-pet']} 宠物）为 data:audio/mpeg：清单/SHA-256/ID3 已校验，试听零音频文件路径依赖、无自动播放`);
  console.log(`已生成 ${output}（内联 classic JS/CSS，无 ES module、无网络）`);
  console.log(`直接打开 ${pathToFileURL(output).href}`);
} finally {
  if (api?.runtime) rmSync(api.runtime, { recursive: true, force: true });
}


// 独立 Canvas 实验室构建器（design/canvas-lab）。
// 参考 design/skill-lab/build.mjs 的 tsc→CommonJS→内联微型加载器：
// 只读取 miniprogram 生产源码；tsc 输出落在临时目录，全部产物写入由调用方
// 指定的输出目录（默认不写任何文件）。本卡不写生成版 index.html（后续卡承接），
// 只产出可复用的构建 API：真实编译 runtime 模块、图片/音频内嵌映射、
// 构建证据（含生产源 SHA-256）与浏览器 runtime 源码文本。
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(root, '../..');
const require = createRequire(import.meta.url);

// 真实生产入口（只读编译）：领域 + shared VM + 布局 + Canvas 舞台全链路。
// assets/manifest 与 assets/audio/manifest 作为依赖闭包一并编译。
const RUNTIME_ENTRIES = [
  'miniprogram/utils/game.ts',
  'miniprogram/utils/challenge.ts',
  'miniprogram/utils/pets.ts',
  'miniprogram/utils/pet-skills.ts',
  'miniprogram/utils/footprints.js',
  'miniprogram/utils/audio.ts',
  'miniprogram/utils/mobile-layout.ts',
  'miniprogram/components/shared/view-models.ts',
  'miniprogram/components/shared/skill-presentation.ts',
  'miniprogram/components/canvas-stage/scene-frame.ts',
  'miniprogram/components/canvas-stage/renderer.ts',
  'miniprogram/components/canvas-stage/skill-renderer.ts',
  'miniprogram/components/canvas-stage/putong-renderer.ts',
  'miniprogram/components/canvas-stage/direction-renderer.ts',
];

// 浏览器全局名：真实编译模块的唯一出口（后续卡把 runtimeSource 内联进页面）。
const BROWSER_GLOBAL = 'CanvasLabProduction';

function compileRuntime() {
  const runtime = mkdtempSync(path.join(root, '.runtime-'));
  const tsc = path.join(project, 'node_modules/typescript/bin/tsc');
  const entries = RUNTIME_ENTRIES.map((file) => path.join(project, file));
  const result = spawnSync(process.execPath, [
    tsc, ...entries, '--ignoreConfig', '--target', 'ES2020', '--module', 'commonjs',
    '--allowJs', '--outDir', runtime, '--skipLibCheck', '--esModuleInterop',
    // 与项目 tsconfig 的 types 对齐：canvas-stage 源码引用 WechatMiniprogram
    // 命名空间（TouchCanvasDetail/Canvas/Image 等 ambient 类型，纯类型、零运行时）。
    '--types', 'miniprogram-api-typings',
  ], { cwd: project, stdio: 'inherit' });
  if (result.status !== 0) {
    rmSync(runtime, { recursive: true, force: true });
    throw new Error(`真实 runtime 编译失败（tsc exit ${String(result.status)}）`);
  }
  return runtime;
}

// 模块加载只面向 tsc 输出（临时目录）；生产源码全程只读。
function loadApi(runtime) {
  return {
    runtime,
    game: require(path.join(runtime, 'utils/game.js')),
    challenge: require(path.join(runtime, 'utils/challenge.js')),
    pets: require(path.join(runtime, 'utils/pets.js')),
    petSkills: require(path.join(runtime, 'utils/pet-skills.js')),
    audio: require(path.join(runtime, 'utils/audio.js')),
    mobileLayout: require(path.join(runtime, 'utils/mobile-layout.js')),
    viewModels: require(path.join(runtime, 'components/shared/view-models.js')),
    skillPresentation: require(path.join(runtime, 'components/shared/skill-presentation.js')),
    sceneFrame: require(path.join(runtime, 'components/canvas-stage/scene-frame.js')),
    renderer: require(path.join(runtime, 'components/canvas-stage/renderer.js')),
    skillRenderer: require(path.join(runtime, 'components/canvas-stage/skill-renderer.js')),
    putongRenderer: require(path.join(runtime, 'components/canvas-stage/putong-renderer.js')),
    directionRenderer: require(path.join(runtime, 'components/canvas-stage/direction-renderer.js')),
    manifest: require(path.join(runtime, 'assets/manifest.js')),
    audioManifest: require(path.join(runtime, 'assets/audio/manifest.js')),
  };
}

function javascriptFiles(directory, prefix = '') {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relative = `${prefix}${entry.name}`;
    const absolute = path.join(directory, entry.name);
    return entry.isDirectory() ? javascriptFiles(absolute, `${relative}/`) : [relative];
  }).filter((file) => file.endsWith('.js'));
}

// 内联微型加载器：与 skill-lab 同族——CommonJS 定义表 + 归一化解析 + 模块缓存，
// 外部依赖一律禁止（编译闭包内不允许出现 wx/网络引用）。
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
window.${BROWSER_GLOBAL}={game:load('utils/game.js'),challenge:load('utils/challenge.js'),pets:load('utils/pets.js'),petSkills:load('utils/pet-skills.js'),audio:load('utils/audio.js'),mobileLayout:load('utils/mobile-layout.js'),viewModels:load('components/shared/view-models.js'),skillPresentation:load('components/shared/skill-presentation.js'),sceneFrame:load('components/canvas-stage/scene-frame.js'),renderer:load('components/canvas-stage/renderer.js'),skillRenderer:load('components/canvas-stage/skill-renderer.js'),putongRenderer:load('components/canvas-stage/putong-renderer.js'),directionRenderer:load('components/canvas-stage/direction-renderer.js'),manifest:load('assets/manifest.js'),audioManifest:load('assets/audio/manifest.js')};
})();`;
}

// 生产源码只读：对每个编译产物记录对应 miniprogram TS 源的 SHA-256（证据留痕）。
function productionHashes(runtime) {
  return Object.fromEntries(javascriptFiles(runtime).map((file) => {
    const typescriptSource = path.join(project, 'miniprogram', file.replace(/\.js$/, '.ts'));
    const javascriptSource = path.join(project, 'miniprogram', file);
    const source = existsSync(typescriptSource) ? typescriptSource : javascriptSource;
    const evidencePath = existsSync(typescriptSource)
      ? `miniprogram/${file.replace(/\.js$/, '.ts')}`
      : `miniprogram/${file}`;
    return [evidencePath, existsSync(source)
      ? createHash('sha256').update(readFileSync(source)).digest('hex') : null];
  }).filter((entry) => entry[1] !== null));
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const ID3_SIGNATURE = Buffer.from('ID3');

// Canvas 舞台实际消费的全部 PNG：三宠（pet.petImage）+ 15 水果（卡面 image）+
// 蒲瞳 7 张分镜（PUTONG_CANVAS_IMAGE_SOURCES）。构建时逐张校验签名并内嵌为
// data:image/png;base64；页面运行时零图片文件路径依赖，逻辑路径只保留在映射键。
function imageDataManifest(manifest) {
  const logical = [
    ...manifest.PET_FILE_IDS.map((id) => `${manifest.PET_ASSET_DIR}/${id}.png`),
    ...manifest.FRUIT_FILE_NAMES.map((name) => `${manifest.FRUIT_ASSET_DIR}/${name}.png`),
    ...Object.values(manifest.PUTONG_MOTION_IMAGE_MAP),
  ];
  if (new Set(logical).size !== logical.length) throw new Error('内嵌图片逻辑路径重复');
  const images = {};
  const sha256 = {};
  for (const logicalPath of logical) {
    const absolute = path.join(project, 'miniprogram', logicalPath);
    if (!existsSync(absolute)) throw new Error(`内嵌图片缺失：${absolute}`);
    const png = readFileSync(absolute);
    if (!png.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error(`非 PNG 文件：${logicalPath}`);
    if (png.subarray(12, 16).toString('ascii') !== 'IHDR') throw new Error(`PNG 缺少 IHDR：${logicalPath}`);
    images[logicalPath] = `data:image/png;base64,${png.toString('base64')}`;
    sha256[logicalPath] = createHash('sha256').update(png).digest('hex');
  }
  const expected = manifest.PET_FILE_IDS.length + manifest.FRUIT_FILE_NAMES.length
    + Object.keys(manifest.PUTONG_MOTION_IMAGE_MAP).length;
  if (Object.keys(images).length !== expected) {
    throw new Error(`内嵌图片数量异常（须为 ${expected}，实际 ${Object.keys(images).length}）`);
  }
  return {
    images,
    sha256,
    counts: {
      pets: manifest.PET_FILE_IDS.length,
      fruits: manifest.FRUIT_FILE_NAMES.length,
      putongMotion: Object.keys(manifest.PUTONG_MOTION_IMAGE_MAP).length,
      entries: expected,
    },
  };
}

// 生产 13 条 MP3：以编译产物 assets/audio/manifest.js（AUDIO_ASSETS）为唯一运行
// 映射，与 miniprogram/assets/audio/manifest.json 交叉校验（id 集合一致、逐条
// ID3 头 + SHA-256 一致、分组 1 BGM + 6 基础 + 6 宠物、仅 BGM 循环），整体内嵌为
// data:audio/mpeg;base64。
function audioDataManifest(audioManifest) {
  const manifestPath = path.join(project, 'miniprogram/assets/audio/manifest.json');
  if (!existsSync(manifestPath)) throw new Error(`生产音频清单缺失：${manifestPath}`);
  const declared = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (declared.schema !== 'memory-match.audio-runtime.v1') {
    throw new Error(`生产音频清单 schema 异常：${String(declared.schema)}`);
  }
  const runtimeIds = audioManifest.AUDIO_ASSET_IDS;
  const declaredIds = declared.assets.map((entry) => entry.id);
  if (runtimeIds.length !== 13) {
    throw new Error(`生产音频须为 13 条（实际 ${runtimeIds.length}）`);
  }
  if (new Set(runtimeIds).size !== runtimeIds.length) throw new Error('生产音频稳定 ID 重复');
  for (const id of runtimeIds) {
    if (!declaredIds.includes(id)) throw new Error(`运行映射与生产清单不同步：${id}`);
  }
  if (declaredIds.length !== runtimeIds.length) throw new Error('生产清单存在运行映射外的条目');
  const groups = { bgm: [], 'sfx-basic': [], 'sfx-pet': [] };
  const uris = {};
  const catalog = [];
  for (const asset of audioManifest.AUDIO_ASSETS) {
    const entry = declared.assets.find((item) => item.id === asset.id);
    if (!Object.hasOwn(groups, asset.group)) throw new Error(`音频分组未知：${asset.id}`);
    const file = path.basename(asset.src);
    if (file !== entry.file) throw new Error(`音频文件名与清单不一致：${asset.id}`);
    const absolute = path.join(project, 'miniprogram/assets/audio', file);
    if (!existsSync(absolute)) throw new Error(`内嵌音频缺失：${absolute}`);
    const mp3 = readFileSync(absolute);
    if (!mp3.subarray(0, 3).equals(ID3_SIGNATURE)) throw new Error(`非 ID3 MP3 文件：${asset.id}`);
    const sha256 = createHash('sha256').update(mp3).digest('hex');
    if (sha256 !== entry.sha256) throw new Error(`音频 SHA-256 与清单不一致：${asset.id}`);
    if ((asset.group === 'bgm') !== asset.loop) {
      throw new Error(`循环标记与分组不符（仅 BGM 可循环）：${asset.id}`);
    }
    uris[asset.id] = `data:audio/mpeg;base64,${mp3.toString('base64')}`;
    groups[asset.group].push(asset.id);
    catalog.push({
      id: asset.id,
      group: asset.group,
      nameZh: entry.name_zh,
      loop: asset.loop,
      durationSeconds: entry.duration_seconds,
      bytes: mp3.length,
    });
  }
  if (groups.bgm.length !== 1 || groups['sfx-basic'].length !== 6 || groups['sfx-pet'].length !== 6) {
    throw new Error(`音频分组数量异常（须 1 BGM + 6 基础 + 6 宠物）：bgm=${groups.bgm.length} sfx-basic=${groups['sfx-basic'].length} sfx-pet=${groups['sfx-pet'].length}`);
  }
  return { uris, catalog, groups, source: 'miniprogram/assets/audio/manifest.json' };
}

// 真实 PetRig 部件资产（design/canvas-assets/pet-rig，lab-only 设计验收资产）：
// manifest + 三宠 atlas PNG（内嵌 data URI）+ motion.js 纯函数时间轴。构建时逐条
// 校验 schema/PNG 签名/IHDR/SHA-256/bytes，并真实执行 motion.js 采样 smoke，
// 供浏览器 build/app/host 按真实 petId/phase/timestamp/reducedMotion 生成 rig VM。
const PET_RIG_DIR = path.resolve(project, 'design/canvas-assets/pet-rig');
const PET_RIG_PHASES = ['idle', 'casting', 'active', 'resolve'];

function petRigDataAssets() {
  const manifestPath = path.join(PET_RIG_DIR, 'manifest.json');
  if (!existsSync(manifestPath)) throw new Error(`PetRig manifest 缺失：${manifestPath}`);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (manifest.schema !== 'memory-match.pet-rig.v1') {
    throw new Error(`PetRig manifest schema 异常：${String(manifest.schema)}`);
  }
  if (manifest.labOnly !== true) throw new Error('PetRig manifest 必须保持 lab-only');
  const motionSource = readFileSync(path.join(PET_RIG_DIR, 'motion.js'), 'utf8');
  const motion = require(path.join(PET_RIG_DIR, 'motion.js'));
  for (const api of ['buildTimeline', 'sampleTimeline', 'sampleMotion', 'PHASES']) {
    if (motion[api] === undefined) throw new Error(`PetRig motion.js 缺少 ${api}`);
  }
  const phases = Object.keys(motion.PHASES);
  if (phases.length !== PET_RIG_PHASES.length || !PET_RIG_PHASES.every((phase) => motion.PHASES[phase])) {
    throw new Error(`PetRig motion 相位异常：${phases.join(',')}`);
  }
  const petIds = Object.keys(manifest.pets);
  if (petIds.length !== 3) throw new Error(`PetRig 必须为三宠（实际 ${petIds.length}）`);
  const atlases = {};
  const catalog = [];
  let partCount = 0;
  for (const petId of petIds) {
    const pet = manifest.pets[petId];
    if (!Array.isArray(pet.parts) || pet.parts.length === 0) throw new Error(`PetRig 部件缺失 ${petId}`);
    for (const part of pet.parts) {
      for (const field of ['id', 'sourceRect', 'localOrigin', 'pivot', 'zIndex']) {
        if (part[field] === undefined) throw new Error(`PetRig 部件字段缺失 ${petId}/${part.id ?? '?'}/${field}`);
      }
    }
    partCount += pet.parts.length;
    const absolute = path.join(PET_RIG_DIR, pet.atlas.file);
    if (!existsSync(absolute)) throw new Error(`PetRig atlas 缺失：${absolute}`);
    const png = readFileSync(absolute);
    if (!png.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error(`PetRig 非 PNG：${petId}`);
    if (png.subarray(12, 16).toString('ascii') !== 'IHDR') throw new Error(`PetRig PNG 缺 IHDR：${petId}`);
    const sha = createHash('sha256').update(png).digest('hex');
    if (sha !== pet.atlas.sha256) throw new Error(`PetRig atlas SHA 不符 ${petId}`);
    if (png.length !== pet.atlas.bytes) throw new Error(`PetRig atlas bytes 不符 ${petId}`);
    if (png.readUInt32BE(16) !== pet.atlas.width || png.readUInt32BE(20) !== pet.atlas.height) {
      throw new Error(`PetRig atlas IHDR 尺寸不符 ${petId}`);
    }
    atlases[petId] = `data:image/png;base64,${png.toString('base64')}`;
    // motion smoke：逐宠逐相位真实采样（0 与终态），部件状态数与 manifest 一致，
    // reducedMotion 静态终态 = 终态采样（不引入时间依赖）。
    for (const phase of PET_RIG_PHASES) {
      const durationMs = motion.PHASES[phase].durationMs;
      const sample = motion.sampleMotion(manifest, petId, phase, durationMs / 2, {});
      if (Object.keys(sample.parts).length !== pet.parts.length) {
        throw new Error(`PetRig 采样部件数不符 ${petId}/${phase}`);
      }
      const terminal = motion.sampleMotion(manifest, petId, phase, 0, { reducedMotion: true });
      const atEnd = motion.sampleMotion(manifest, petId, phase, durationMs, {});
      if (JSON.stringify(terminal.parts) !== JSON.stringify(atEnd.parts)) {
        throw new Error(`PetRig reducedMotion 非静态终态 ${petId}/${phase}`);
      }
      if (sample.parts[pet.parts[0].id] === undefined) {
        throw new Error(`PetRig 首部件未采样 ${petId}/${phase}`);
      }
    }
    catalog.push({
      petId, name: pet.name, parts: pet.parts.length,
      atlas: { file: pet.atlas.file, width: pet.atlas.width, height: pet.atlas.height,
        bytes: pet.atlas.bytes, sha256: pet.atlas.sha256 },
    });
  }
  if (partCount !== 36) throw new Error(`PetRig 部件总数须为 36（实际 ${partCount}）`);
  return { manifest, atlases, motionSource, motion, catalog, partCount };
}

function randomFor(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

// 构建时也真实执行生产函数链（技能施放 → VM → SceneFrame → 渲染器资源枚举），
// 证据随构建返回；不是手抄 fixture。
function smokeSceneRuntime(api) {
  const config = api.challenge.requireLevelConfig(6);
  const layout = api.mobileLayout.computeGameLayout({
    viewportWidth: 390, viewportHeight: 844, safeAreaTop: 47,
    rows: config.rows, columns: config.columns, fillAvailableHeight: true,
  });
  let meta = api.pets.createPetMeta();
  for (let level = 1; level <= 10; level += 1) {
    meta = api.pets.applyLevelReward(meta, {
      won: true, level, finalScore: 500 + level, previousBest: null,
    }).meta;
  }
  for (const pet of api.pets.PET_CATALOG) {
    const result = api.pets.redeemPet(meta, pet.id, 10);
    if (!result.ok) throw new Error(`构建 smoke：真实宠物夹具失败 ${pet.id}/${result.reason}`);
    meta = result.meta;
  }
  const effects = api.pets.PET_CATALOG.map((pet) => {
    const equipped = api.pets.equipPet(meta, pet.id);
    const preview = api.game.createGameForLevel(config, randomFor(20261121));
    const playing = api.game.endPreview(preview);
    const selected = api.game.selectCard(playing, playing.cards[0].id);
    if (!api.petSkills.canUsePetSkill(equipped, selected)) {
      throw new Error(`构建 smoke：技能不可用 ${pet.id}`);
    }
    const used = api.petSkills.usePetSkill(equipped, selected);
    const effect = used.skillEffect;
    if (effect === null) throw new Error(`构建 smoke：无技能效果 ${pet.id}`);
    const kind = api.viewModels.PET_SKILL_PRESENTATIONS[pet.id].kind;
    if (effect.kind !== kind) throw new Error(`构建 smoke：效果类型与目录不符 ${pet.id}`);
    const frame = api.sceneFrame.buildSceneFrame({
      board: api.viewModels.buildMemoryBoard(used, layout, 'active'),
      pet: api.viewModels.buildCompanionGuide(used, layout, equipped, 'active'),
      layout,
      phase: 'active',
      effect,
      dpr: 2,
      timestamp: 1000,
    });
    const sources = [...api.sceneFrame.sceneImageSources(frame)];
    const skillSources = api.skillRenderer.skillRendererImageSources(frame);
    for (const source of skillSources) if (!sources.includes(source)) sources.push(source);
    if (!api.sceneFrame.sceneFrameNeedsContinuousFrames(frame)) {
      throw new Error(`构建 smoke：active 技能帧须连续渲染 ${pet.id}`);
    }
    const resolved = api.petSkills.resolvePetSkill(used);
    if (resolved.skillEffect !== null) throw new Error(`构建 smoke：收尾异常 ${pet.id}`);
    const pixel = api.sceneFrame.scenePixelSize(frame);
    return {
      petId: pet.id, effectKind: effect.kind,
      boardCards: frame.board.cards.length,
      continuous: true,
      imageSources: sources.length,
      putongSources: skillSources.length,
      dpr: frame.dpr, pixelWidth: pixel.width, pixelHeight: pixel.height,
    };
  });
  const kinds = new Set(effects.map((entry) => entry.effectKind));
  if (kinds.size !== effects.length) throw new Error('构建 smoke：三宠效果类型不得重复');
  const rendererInstance = new api.skillRenderer.SkillRenderer();
  if (typeof rendererInstance.render !== 'function') throw new Error('构建 smoke：SkillRenderer 缺少 render');
  if (typeof api.renderer.Canvas2DRenderer !== 'function') throw new Error('构建 smoke：Canvas2DRenderer 缺失');
  if (typeof api.putongRenderer.PUTONG_CANVAS_IMAGE_SOURCES?.length !== 'number') {
    throw new Error('构建 smoke：蒲瞳分镜资源缺失');
  }
  return {
    compiler: 'typescript/commonjs/ES2020',
    sceneChain: [
      'requireLevelConfig', 'computeGameLayout', 'createGameForLevel', 'endPreview',
      'selectCard', 'canUsePetSkill', 'usePetSkill', 'resolvePetSkill',
      'buildMemoryBoard', 'buildCompanionGuide', 'buildSceneFrame',
      'sceneImageSources', 'skillRendererImageSources', 'sceneFrameNeedsContinuousFrames',
    ],
    renderers: { base: 'renderer.Canvas2DRenderer', skill: 'skillRenderer.SkillRenderer' },
    effects,
    putongImageSources: api.putongRenderer.PUTONG_CANVAS_IMAGE_SOURCES.length,
  };
}

function inline(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, (char) => `\\u${char.charCodeAt(0).toString(16)}`);
}

/**
 * 构建 API：编译真实 runtime、校验并内嵌图片/音频、记录生产源 SHA。
 * - options.outputDir：可选输出目录（临时目录或调用方指定），写入
 *   runtime.js / images.json / audio.json / evidence.json 四个产物；
 * - 不传 outputDir 时为纯内存构建（本卡不写任何生成文件，不写 index.html）。
 * 返回 { api, evidence, images, audio, runtimeSource, output }。
 */
export async function buildCanvasLab(options = {}) {
  const outputDir = typeof options.outputDir === 'string' ? options.outputDir : null;
  let runtime;
  try {
    runtime = compileRuntime();
    const api = loadApi(runtime);
    const images = imageDataManifest(api.manifest);
    const audio = audioDataManifest(api.audioManifest);
    const petRig = petRigDataAssets();
    const evidence = smokeSceneRuntime(api);
    evidence.labOnly = true;
    evidence.productionWriteback = false;
    evidence.browserGlobal = BROWSER_GLOBAL;
    evidence.indexHtml = 'not-written-by-this-card';
    evidence.runtimeModules = javascriptFiles(runtime);
    evidence.productionSourceSha256 = productionHashes(runtime);
    evidence.imageData = {
      inline: true,
      scheme: 'data:image/png;base64',
      pets: images.counts.pets,
      fruits: images.counts.fruits,
      putongMotion: images.counts.putongMotion,
      entries: images.counts.entries,
      sha256: images.sha256,
    };
    evidence.audio = {
      inline: true,
      scheme: 'data:audio/mpeg;base64',
      source: audio.source,
      entries: Object.keys(audio.uris).length,
      groups: { bgm: audio.groups.bgm.length, 'sfx-basic': audio.groups['sfx-basic'].length, 'sfx-pet': audio.groups['sfx-pet'].length },
      loopable: audio.catalog.filter((item) => item.loop).length,
      catalog: audio.catalog,
    };
    evidence.petRig = {
      inline: true,
      scheme: 'data:image/png;base64',
      source: 'design/canvas-assets/pet-rig',
      pets: petRig.catalog.length,
      partCount: petRig.partCount,
      phases: PET_RIG_PHASES,
      motionApi: ['buildTimeline', 'sampleTimeline', 'sampleMotion', 'PHASES'],
      catalog: petRig.catalog,
    };
    const runtimeSource = browserRuntime(runtime);
    const result = {
      api, evidence,
      images: images.images,
      audio: { uris: audio.uris, catalog: audio.catalog, groups: audio.groups },
      petRig: {
        manifest: petRig.manifest,
        atlases: petRig.atlases,
        motionSource: petRig.motionSource,
        motion: petRig.motion,
        catalog: petRig.catalog,
      },
      runtimeSource,
      output: null,
    };
    if (outputDir !== null) {
      mkdirSync(outputDir, { recursive: true });
      const write = (name, content) => {
        const file = path.join(outputDir, name);
        writeFileSync(file, content, 'utf8');
        return file;
      };
      result.output = {
        dir: outputDir,
        runtime: write('runtime.js', runtimeSource),
        images: write('images.json', `${inline(images.images)}\n`),
        audio: write('audio.json', `${inline(audio.uris)}\n`),
        evidence: write('evidence.json', `${inline(evidence)}\n`),
      };
    }
    return result;
  } finally {
    if (runtime) rmSync(runtime, { recursive: true, force: true });
  }
}

export { BROWSER_GLOBAL, RUNTIME_ENTRIES };

// CLI：node build.mjs [--out <dir>]。--out 指定输出目录（支持临时目录）；
// 缺省只做编译 + 校验 + smoke 并打印证据摘要，不写任何文件。
const isMain = process.argv[1] !== undefined
  && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const outIndex = process.argv.indexOf('--out');
  const outputDir = outIndex >= 0 && process.argv[outIndex + 1]
    ? path.resolve(process.argv[outIndex + 1])
    : null;
  const result = await buildCanvasLab({ outputDir });
  const evidence = result.evidence;
  console.log(`真实 tsc runtime：${evidence.runtimeModules.length} 个编译模块（生产源只读，SHA-256 已记录 ${Object.keys(evidence.productionSourceSha256).length} 条）`);
  console.log(`场景 smoke：三宠效果 ${evidence.effects.map((entry) => `${entry.petId}/${entry.effectKind}`).join('、')}；SceneFrame/VM/布局全链路真实执行`);
  console.log(`已校验 ${evidence.imageData.entries} 张 PNG（${evidence.imageData.pets} 宠 + ${evidence.imageData.fruits} 水果 + ${evidence.imageData.putongMotion} 蒲瞳分镜）为 data URI 映射`);
  console.log(`已校验生产 ${evidence.audio.entries} 条 MP3（${evidence.audio.groups.bgm} BGM + ${evidence.audio.groups['sfx-basic']} 基础 + ${evidence.audio.groups['sfx-pet']} 宠物）：ID3/SHA-256/分组/循环标记全部通过`);
  console.log(`已校验 PetRig 真实部件资产：${evidence.petRig.pets} 宠 / ${evidence.petRig.partCount} 部件 / ${evidence.petRig.phases.length} 相位，3 份 atlas data URI + motion.js 采样 smoke 通过`);
  if (result.output) {
    console.log(`产物已写入 ${result.output.dir}（runtime.js / images.json / audio.json / evidence.json）`);
  } else {
    console.log('未指定 --out：纯内存构建，未写任何文件（本卡不产出 index.html）');
  }
}


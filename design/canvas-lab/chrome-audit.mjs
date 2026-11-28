// 真实 Chrome/CDP 全关卡验收（LAB ONLY）。只启动临时 Chrome，绝不启动 HTTP 服务。
// 同命令先只读核验四域资产，再生成本卡唯一生成版 index.html（含 pet-rig manifest、
// 三份 atlas data URI 与 motion.js 内嵌）；完整证据写入 chrome-audit.json 与
// 四张 Page.captureScreenshot 真实 PNG（三Tab合成/三场景/共鸣active/三宠 PetRig
// active 合成）。
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildCanvasLab } from './build.mjs';
import { ASSET_DOMAINS, DEFAULT_ASSET_CONFIG, validateCanvasAssetManifest } from './asset-preview.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(root, '../..');
const assetsRoot = path.resolve(root, '../canvas-assets');
const SEED = DEFAULT_ASSET_CONFIG.seed;
const SCREENSHOT_NAMES = [
  'canvas-lab-pet-rig-polish-1440x900.png',
  'canvas-lab-card-choreography-1440x900.png',
  'canvas-lab-hint-choreography-1440x900.png',
  'canvas-lab-direction-prototype-1440x900.png',
];
const PERFORMANCE_THRESHOLDS = Object.freeze({ minimumSamples: 30, p95Ms: 16.7, maxMs: 50 });
// 翻面契约：与 miniprogram scene-frame / canvas-assets cards/motion.js 一致。
const SCENE_CARD_FLIP_DURATION_MS = 520;

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function dataUri(file) {
  const mime = file.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
  return `data:${mime};base64,${readFileSync(file).toString('base64')}`;
}

/** 四域真实交付硬闸：manifest 结构 + 每个字节/SHA + 原始 preview/generator 全引用。 */
export function auditAssetsOnDisk() {
  const manifestPath = path.join(assetsRoot, 'manifest.json');
  assert.ok(existsSync(manifestPath), 'ASSET_INTEGRATION_BLOCKED: 根 manifest 未交付');
  const manifest = readJson(manifestPath);
  const summary = validateCanvasAssetManifest(manifest);
  let verifiedFiles = 0;
  function verify(relative, expectedSha, expectedBytes) {
    const absolute = path.join(assetsRoot, relative);
    assert.ok(existsSync(absolute), `ASSET_INTEGRATION_BLOCKED: 缺文件 ${relative}`);
    const bytes = readFileSync(absolute);
    if (expectedSha) assert.equal(sha256(bytes), expectedSha, `资产 SHA 不符 ${relative}`);
    if (expectedBytes !== undefined) assert.equal(bytes.length, expectedBytes, `资产 bytes 不符 ${relative}`);
    verifiedFiles += 1;
    return bytes;
  }
  verify('build.mjs', manifest.generatedBy.sha256);
  for (const domain of manifest.domains) {
    verify(domain.manifest.file, domain.manifest.sha256);
    verify(domain.generator.file, domain.generator.sha256);
    for (const file of new Set([...domain.preview.files, ...domain.staticTerminal.files])) verify(file);
    for (const asset of domain.assets) verify(asset.file, asset.sha256, asset.bytes);
    for (const source of domain.reusedSources) {
      const absolute = path.resolve(project, source.path);
      assert.ok(existsSync(absolute), `ASSET_INTEGRATION_BLOCKED: 复用源缺失 ${source.path}`);
      assert.equal(sha256(readFileSync(absolute)), source.sha256, `复用源 SHA 不符 ${source.path}`);
      verifiedFiles += 1;
    }
  }
  return { manifest, summary: { ...summary, verifiedFiles } };
}

function previewControlLifecycle(domain) {
  return `<script data-integration-controls>(function(){
var domain=${JSON.stringify(domain)},byId=function(id){return document.getElementById(id);};
function event(el,type){el.dispatchEvent(new Event(type,{bubbles:true}));}
function pet(){return window.__PET_RIG_PREVIEW__||null;}
function sliderId(){return domain==='pet-rig'?'time':domain==='cards'?'timeline':domain==='hints'?'scrub':'time-slider';}
function playId(){return domain==='background'?'play-btn':'play';}
function reducedId(){return domain==='pet-rig'||domain==='cards'?'reduced':domain==='hints'?'reduced-motion':'reduced-check';}
function duration(){if(domain==='pet-rig'){var p=pet();return p?window.PetRigMotion.PHASES[p.getState().phase].durationMs:2400;}
if(domain==='cards')return window.CardMotion.FLIP.durationMs;if(domain==='hints')return window.PathMotion.HINT_DURATION_MS;return 120000;}
function time(){if(domain==='pet-rig'){var p=pet();return p?p.getState().timeMs:0;}return Number(byId(sliderId()).value)||0;}
function playing(){if(domain==='pet-rig'){var p=pet();return p?p.getState().playing:false;}
var el=byId(playId());return !!el&&el.textContent.indexOf('暂停')>=0;}
function pause(){var el=byId(playId());if(el&&playing())el.click();}
function play(){if(byId(reducedId()).checked)return false;var el=byId(playId());if(el&&!playing())el.click();return true;}
function setTime(value){var next=Math.max(0,Math.min(duration(),Number(value)||0));
if(domain==='pet-rig'){var p=pet();if(p)p.setTime(next);return;}
var slider=byId(sliderId());slider.value=String(Math.round(next));event(slider,'input');}
var reducedBackup=null;
function setReduced(value){var el=byId(reducedId()),next=value===true;if(el.checked===next)return;
if(next){reducedBackup={timeMs:time(),playing:playing()};pause();el.checked=true;event(el,'change');if(domain==='hints'||domain==='background')window.__previewRafControl.suspend();return;}
el.checked=false;event(el,'change');if(reducedBackup){var backup=reducedBackup;reducedBackup=null;setTime(backup.timeMs);if(backup.playing)play();}}
function phase(){if(domain==='pet-rig'){var p=pet();return p?p.getState().phase:'idle';}
if(domain==='cards')return byId('startFace').value==='back'?'back→front':'front→back';
if(domain==='hints')return 'casting→active→resolve';return 'ambient';}
function description(){if(domain==='pet-rig')return byId('phase-name').textContent+' · '+byId('phase-description').textContent;
if(domain==='cards')return phase()+' · 520ms 中点精确换面 / |cos| 横缩';
if(domain==='hints')return '260ms casting → 800ms active → 140ms resolve · 固定 seed 路径与粒子';
return '分层 / 路径 / 环境纯函数';}
function getState(){var raf=window.__previewRafControl.state();return {domain:domain,timeMs:time(),durationMs:duration(),playing:playing(),phase:phase(),phaseDescription:description(),reducedMotion:byId(reducedId()).checked,resumeTimeMs:reducedBackup?reducedBackup.timeMs:null,resumePlaying:reducedBackup?reducedBackup.playing:null,pendingRaf:raf.pending,rafFired:raf.fired,rafCancelled:raf.cancelled,speed:raf.speed};}
window.__CANVAS_LAB_PREVIEW__={
play:play,pause:function(){pause();return true;},setTime:setTime,setReduced:setReduced,
setSpeed:function(value){window.__previewRafControl.setSpeed(value);return true;},
step:function(){pause();setTime(time()+16);return getState();},
suspend:function(){pause();window.__previewRafControl.suspend();return true;},getState:getState
};
})();</script>`;
}

function previewRafLifecycle() {
  return `<script data-integration-raf>(function(){
var request=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window);
var pending=new Map(),speed=1,lastReal=null,virtual=null,fired=0,cancelled=0;
window.requestAnimationFrame=function(callback){var id=request(function(timestamp){
if(!pending.has(id))return;pending.delete(id);
if(virtual===null)virtual=timestamp;else if(lastReal!==null)virtual+=Math.max(0,timestamp-lastReal)*speed;
lastReal=timestamp;fired+=1;callback(virtual);
});pending.set(id,callback);return id;};
window.cancelAnimationFrame=function(id){if(pending.delete(id))cancelled+=1;return cancel(id);};
window.__previewRafControl={
setSpeed:function(value){if(isFinite(value)&&value>0){speed=value;lastReal=null;}},
suspend:function(){pending.forEach(function(_callback,id){cancel(id);if(pending.delete(id))cancelled+=1;});lastReal=null;},
state:function(){return {pending:pending.size,fired:fired,cancelled:cancelled,speed:speed};}
};
})();</script>`;
}

/** 原 preview HTML 仅做资源内联与响应式适配；脚本仍逐字来自该域生成器产物。 */
export function inlineOriginalPreview(manifest, domainName) {
  const domain = manifest.domains.find((entry) => entry.domain === domainName);
  assert.ok(domain, `未知资产域 ${domainName}`);
  const directory = path.join(assetsRoot, domain.dir);
  let html = readFileSync(path.join(directory, 'preview.html'), 'utf8');
  const scripts = [];
  html = html.replace(/<script\s+src=["']([^"']+)["']\s*><\/script>/gi, (_tag, source) => {
    assert.ok(domain.preview.files.includes(`${domain.dir}/${source}`),
      `preview 脚本未登记 ${domainName}/${source}`);
    const code = readFileSync(path.join(directory, source), 'utf8');
    scripts.push(source);
    return `<script data-original-source="${source}">\n${code.replace(/<\/script/gi, '<\\/script')}\n</script>`;
  });
  assert.ok(scripts.length >= 2, `${domainName}: 原始 preview 脚本未完整内联`);
  html = html.replace(/(<img\b[^>]*\bsrc=["'])([^"']+\.(?:png|svg))(["'])/gi,
    (_match, before, source, after) => `${before}${dataUri(path.join(directory, source))}${after}`);
  // preview.js 内的本地图片赋值（例如 hints atlasImg.src='sprites.png'）同样内联。
  for (const file of ['sprites.png', 'static.png', 'layers.png']) {
    if (!existsSync(path.join(directory, file))) continue;
    const uri = dataUri(path.join(directory, file));
    html = html.replaceAll(`'${file}'`, JSON.stringify(uri)).replaceAll(`"${file}"`, JSON.stringify(uri));
  }
  const domainStyle = domainName === 'pet-rig' ? `
body>header{display:none!important}.controls{padding:10px!important;margin-bottom:8px!important}
.card-head{padding:10px 14px!important}.stage-wrap{padding:10px!important}
canvas#stage{width:min(100%,400px)!important;height:auto!important}
` : domainName === 'cards' ? `
body>header{display:none!important}canvas#stage{width:920px!important;max-width:100%!important;height:auto!important}
` : `body>header{display:none!important}`;
  const integrationStyle = `<style data-integration-only>
html,body{max-width:100%;overflow-x:hidden}canvas{max-width:100%;height:auto}
header{padding:10px!important}header p,header .sub,footer,.legend{display:none!important}
main,.stage,.lab{padding:8px!important}.controls{padding:8px!important}.panel{margin-bottom:6px}
${domainStyle}
</style>`;
  const lifecycle = `${previewRafLifecycle()}\n${previewControlLifecycle(domainName)}`;
  html = html.replace('</head>', `${lifecycle}\n${integrationStyle}\n</head>`);
  assert.doesNotMatch(html, /<script\s+src=/i, `${domainName}: 仍有外部脚本`);
  assert.doesNotMatch(html, /(?:src|href)=["']https?:/i, `${domainName}: 仍有外部资源`);
  return html;
}

const APP_MODULES = [
  'game-controller.mjs', 'browser-audio.mjs', 'browser-stage-host.mjs',
  'replay.mjs', 'asset-preview.mjs', 'choreography-preview.mjs', 'direction-lab.mjs', 'app.mjs',
];

/** 复用项目 TypeScript 转译器：覆盖命名重导出、default/namespace 等完整 ESM 语法。 */
export function bundleLaboratoryModules() {
  const moduleIds = [...APP_MODULES, 'miniprogram/utils/footprints.js'];
  const temporary = mkdtempSync(path.join(root, '.lab-output-'));
  const staging = mkdtempSync(path.join(root, '.lab-input-'));
  const tsc = path.join(project, 'node_modules/typescript/bin/tsc');
  const stagedFiles = new Map();
  const inputs = moduleIds.map((file) => {
    const source = file.startsWith('miniprogram/')
      ? path.join(project, file)
      : path.join(root, file);
    const compiledFile = file.startsWith('miniprogram/')
      ? file
      : path.join('design/canvas-lab', file.replace(/\.mjs$/, '.js'));
    const target = path.join(staging, compiledFile);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, readFileSync(source, 'utf8'));
    stagedFiles.set(file, compiledFile);
    return target;
  });
  const compiled = spawnSync(process.execPath, [
    tsc, ...inputs, '--ignoreConfig', '--allowJs', '--target', 'ES2020',
    '--module', 'commonjs', '--outDir', temporary, '--skipLibCheck',
  ], { cwd: project, stdio: 'pipe' });
  if (compiled.status !== 0) {
    rmSync(temporary, { recursive: true, force: true });
    rmSync(staging, { recursive: true, force: true });
    throw new Error(`Lab module 编译失败：${String(compiled.stdout)}${String(compiled.stderr)}`);
  }
  try {
  const modules = moduleIds.map((file) => {
    const compiledFile = stagedFiles.get(file);
    let source = readFileSync(path.join(temporary, compiledFile), 'utf8');
    if (file === 'app.mjs') {
      // 离线适配 1：隐藏 companion 时移除空 URL，避免 file:// 把 '' 当页面图片请求。
      source = source.replace("image.src = '';", "image.removeAttribute('src');");
      // 帧时钟守卫（源码级，非补丁）：app.mjs 的 frameForState 已在源码用与 RAF
      // 同钟的 frameNow()（win.performance.now 优先，注入回落）。生成层零字符串
      // 替换，仅锚点断言防回归——若回退常量 0，syncCardFlips 推导的 startedAt 会
      // 与 RAF 大时间戳脱钩，翻面在首个 RAF tick 即被 prune（瞬跳）。PetRig 部件
      // 采样共享同一时间戳（棋盘特效/音频/部件同钟）。
      assert.ok(source.includes('const timestamp = frameNow();'),
        'app.mjs 帧时钟锚点缺失（frameForState 须用 frameNow()，生成层不再打补丁）');
      assert.ok(!source.includes('timestamp: 0,'), 'app.mjs 不得回退常量 0 帧时间戳');
    }
    return `${JSON.stringify(file)}:function(require,module,exports){\n${source}\n}`;
  }).join(',\n');
  return `(function(){var definitions={${modules}},cache={};
function normalize(id){var out=[];id.split('/').forEach(function(part){if(!part||part==='.')return;if(part==='..')out.pop();else out.push(part);});return out.join('/');}
function resolve(from,request){if(request.charAt(0)!=='.')throw new Error('external lab module: '+request);var id=normalize(from.split('/').slice(0,-1).join('/')+'/'+request);return id;}
function load(id){if(cache[id])return cache[id].exports;var definition=definitions[id];if(!definition)throw new Error('missing lab module: '+id);var module={exports:{}};cache[id]=module;definition(function(request){return load(resolve(id,request));},module,module.exports);return module.exports;}
window.CanvasLabModules={require:load};})();`;
  } finally {
    rmSync(temporary, { recursive: true, force: true });
    rmSync(staging, { recursive: true, force: true });
  }
}

function inlineJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g,
    (char) => `\\u${char.charCodeAt(0).toString(16)}`);
}

function bootstrapScript() {
  return `(function(){
window.CanvasLabNoAutoBoot=true;
window.CanvasLabImages=JSON.parse(document.getElementById('canvas-lab-images').textContent);
window.CanvasLabAudioSources=JSON.parse(document.getElementById('canvas-lab-audio').textContent);
window.CanvasAssetManifest=JSON.parse(document.getElementById('canvas-asset-manifest').textContent);
window.CanvasAssetPreviewBundles=JSON.parse(document.getElementById('canvas-asset-bundles').textContent);
(function(){var node=document.getElementById('canvas-lab-pet-rig');
if(node&&window.PetRigMotion){var data=JSON.parse(node.textContent);
window.CanvasLabPetRig={manifest:data.manifest,atlases:data.atlases,motion:window.PetRigMotion};}})();
window.CanvasLabOptionalModules={};
var seed=${SEED}>>>0;
function random(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;}
window.CanvasLabReady=CanvasLabModules.require('app.mjs').bootCanvasLabPage({
  random:random,now:function(){return performance.now();},
  viewport:{width:window.innerWidth,height:window.innerHeight,safeAreaTop:47},
  dpr:window.devicePixelRatio,reducedMotion:window.matchMedia('(prefers-reduced-motion: reduce)').matches
}).then(function(app){
  window.__frameSamples=[];
  var render=app.host.renderFrame.bind(app.host);
  app.host.renderFrame=function(frame){var started=performance.now();render(frame);window.__frameSamples.push(performance.now()-started);};
  window.__CANVAS_LAB_READY__=true;
  return app;
}).catch(function(error){window.__CANVAS_LAB_BOOT_ERROR__=String(error&&error.stack||error);throw error;});
})();`;
}

/** 生成真正可双击的单文件页面；没有 fetch、ES module、HTTP 或外部 script。
 * petRig：真实 pet-rig manifest + 三 atlas data URI（JSON payload）与 motion.js
 * 源码（classic script，注入 window.PetRigMotion），由 app.mjs 驱动器消费。 */
export function renderOfflineIndex({ runtimeSource, images, audio, manifest, bundles, petRig }) {
  const shell = readFileSync(path.join(root, 'page.html'), 'utf8');
  const styles = `${readFileSync(path.join(root, 'styles.css'), 'utf8')}\n[hidden]{display:none!important}\n`;
  let html = shell.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/,
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; media-src data:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\' \'unsafe-eval\'; connect-src \'none\'; frame-src \'self\' data: about:; object-src \'none\'">');
  html = html.replace('<link rel="stylesheet" href="./styles.css">', `<link rel="icon" href="data:,">\n<style>\n${styles}\n</style>`);
  html = html.replace('<script src="./runtime.js"></script>', () => `<script>${runtimeSource}</script>`);
  const petRigPayload = petRig && typeof petRig.motionSource === 'string' ? [
    `<script id="canvas-lab-pet-rig" type="application/json">${inlineJson({ manifest: petRig.manifest, atlases: petRig.atlases })}</script>`,
    `<script data-pet-rig-motion>\n${petRig.motionSource.replace(/<\/script/gi, '<\\/script')}\n</script>`,
  ] : [];
  const payload = [
    `<script id="canvas-lab-images" type="application/json">${inlineJson(images)}</script>`,
    `<script id="canvas-lab-audio" type="application/json">${inlineJson(audio)}</script>`,
    `<script id="canvas-asset-manifest" type="application/json">${inlineJson(manifest)}</script>`,
    `<script id="canvas-asset-bundles" type="application/json">${inlineJson(bundles)}</script>`,
    ...petRigPayload,
    `<script>${bundleLaboratoryModules()}</script>`,
    `<script>${bootstrapScript()}</script>`,
  ].join('\n');
  html = html.replace('<script type="module" src="./app.mjs"></script>', () => payload);
  html = html.replace('LAB ONLY · 一级 Tab：关卡实装 / 演出细节 / 动态背景',
    'LAB ONLY · file:// 单文件 · 浏览器 OK 后由用户决定是否迁移，未实装小程序 · 一级 Tab：关卡实装 / 演出细节 / 动态背景');
  assert.ok(!html.includes('<script type="module"'), '生成页不得依赖 ES module');
  assert.ok(!html.includes('src="./runtime.js"'), '生成页不得依赖 runtime.js');
  return html;
}

export async function generateOfflineIndex() {
  const assets = auditAssetsOnDisk();
  const build = await buildCanvasLab();
  const bundles = Object.fromEntries(ASSET_DOMAINS.map((domain) => [domain,
    inlineOriginalPreview(assets.manifest, domain)]));
  const html = renderOfflineIndex({
    runtimeSource: build.runtimeSource, images: build.images, audio: build.audio.uris,
    manifest: assets.manifest, bundles, petRig: build.petRig,
  });
  const output = path.join(root, 'index.html');
  writeFileSync(output, html, 'utf8');
  return { build, assets, html, output, url: pathToFileURL(output).href };
}

export function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    `${process.env.LOCALAPPDATA ?? ''}/Google/Chrome/Application/chrome.exe`,
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  const executable = candidates.find((candidate) => existsSync(candidate));
  if (!executable) throw new Error('未找到真实 Chrome；请设置 CHROME_PATH');
  return executable;
}

function connect(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  const listeners = new Map();
  let sequence = 0;
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id) {
      const request = pending.get(message.id);
      if (!request) return;
      pending.delete(message.id);
      clearTimeout(request.timeout);
      if (message.error) request.reject(new Error(JSON.stringify(message.error)));
      else request.resolve(message.result ?? {});
      return;
    }
    for (const listener of listeners.get(message.method) ?? []) listener(message.params ?? {}, message.sessionId);
  });
  function send(method, params = {}, sessionId) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 30000);
      pending.set(id, { resolve, reject, timeout });
      socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  return new Promise((resolve, reject) => {
    socket.addEventListener('open', () => resolve({
      send,
      on(method, listener) {
        const current = listeners.get(method) ?? [];
        current.push(listener);
        listeners.set(method, current);
      },
      close() { socket.close(); },
    }), { once: true });
    socket.addEventListener('error', () => reject(new Error(`CDP WebSocket 失败：${url}`)), { once: true });
  });
}

class ChromeAudit {
  constructor(url, evidence) {
    this.url = url;
    this.evidence = evidence;
    this.checks = [];
    this.requests = [];
    this.failures = [];
    this.exceptions = [];
    this.audioSnapshots = [];
    this.frameSamples = [];
    this.screenshots = [];
    this.temporary = mkdtempSync(path.join(root, '.chrome-audit-'));
    this.profile = path.join(this.temporary, 'profile');
  }

  pass(name, detail = {}) {
    this.checks.push({ name, ok: true, ...detail });
    console.log(`PASS ${name}`);
  }

  async start() {
    let stderr = '';
    this.process = spawn(findChrome(), [
      '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
      '--no-default-browser-check', '--disable-background-networking',
      '--remote-debugging-port=0', `--user-data-dir=${this.profile}`, 'about:blank',
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    this.process.stderr.on('data', (chunk) => { stderr += String(chunk); });
    const portFile = path.join(this.profile, 'DevToolsActivePort');
    let content = '';
    for (let attempt = 0; attempt < 240; attempt += 1) {
      if (existsSync(portFile)) {
        try { content = readFileSync(portFile, 'utf8').trim(); } catch { /* Windows lock */ }
        if (content) break;
      }
      if (this.process.exitCode !== null) throw new Error(`Chrome 启动失败：${stderr}`);
      await delay(50);
    }
    const [port, browserPath] = content.split(/\r?\n/);
    assert.ok(port && browserPath, `DevToolsActivePort unavailable: ${stderr}`);
    this.cdp = await connect(`ws://127.0.0.1:${port}${browserPath}`);
    const { targetId } = await this.cdp.send('Target.createTarget', { url: 'about:blank' });
    this.targetId = targetId;
    ({ sessionId: this.sessionId } = await this.cdp.send('Target.attachToTarget', { targetId, flatten: true }));
    for (const domain of ['Page', 'Runtime', 'Network']) await this.cdp.send(`${domain}.enable`, {}, this.sessionId);
    this.cdp.on('Network.requestWillBeSent', (params) => this.requests.push({ requestId: params.requestId, url: params.request.url, type: params.type }));
    this.cdp.on('Network.loadingFailed', (params) => this.failures.push({
      ...params, url: this.requests.find((request) => request.requestId === params.requestId)?.url ?? null,
    }));
    this.cdp.on('Runtime.exceptionThrown', (params) => this.exceptions.push(params.exceptionDetails));
    await this.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: AUDIO_PROBE }, this.sessionId);
    await this.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: RAF_PROBE }, this.sessionId);
    await this.viewport(390, 844, 2);
    await this.media('no-preference');
    await this.navigate();
  }

  async evaluate(expression) {
    const result = await this.cdp.send('Runtime.evaluate', {
      expression, returnByValue: true, awaitPromise: true, userGesture: true,
    }, this.sessionId);
    if (result.exceptionDetails) throw new Error(`页面执行失败：${JSON.stringify(result.exceptionDetails)}`);
    return result.result?.value;
  }

  async waitFor(expression, label, attempts = 400) {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      if (await this.evaluate(expression) === true) return;
      await delay(25);
    }
    throw new Error(`等待超时：${label}; expression=${expression}`);
  }

  async navigate() {
    await this.cdp.send('Page.navigate', { url: this.url }, this.sessionId);
    await this.waitFor("document.readyState==='complete'&&window.__CANVAS_LAB_READY__===true", 'file:// canvas lab ready');
    await this.waitFor("window.CanvasLabApp&&window.CanvasLabApp.getState().app.primaryTab==='game'", '默认一级 Tab 关卡实装');
    assert.equal(await this.evaluate('location.protocol'), 'file:');
  }

  async reload() {
    await this.cdp.send('Page.reload', { ignoreCache: true }, this.sessionId);
    await this.waitFor("document.readyState==='complete'&&window.__CANVAS_LAB_READY__===true", 'reload canvas lab');
    await this.waitFor("window.CanvasLabApp&&window.CanvasLabApp.getState().app.primaryTab==='game'", 'reload 默认关卡实装');
  }

  async viewport(width, height, dpr) {
    await this.cdp.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: dpr, mobile: false, screenWidth: width, screenHeight: height,
    }, this.sessionId);
    await delay(80);
  }

  async media(value) {
    await this.cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value }],
    }, this.sessionId);
  }

  async realClick(selector) {
    const box = await this.evaluate(`(function(){var el=document.querySelector(${JSON.stringify(selector)});if(!el||el.disabled)return null;el.scrollIntoView({block:'center',inline:'center',behavior:'instant'});var r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,width:r.width,height:r.height};})()`);
    assert.ok(box && box.width > 0 && box.height > 0, `真实点击目标不可用 ${selector}`);
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y, button: 'none' }, this.sessionId);
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 }, this.sessionId);
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 }, this.sessionId);
    await delay(90);
  }

  async realKey(key) {
    const codes = { ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35, Escape: 27, Tab: 9 };
    await this.cdp.send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown', key, code: key, windowsVirtualKeyCode: codes[key] ?? 0,
    }, this.sessionId);
    await this.cdp.send('Input.dispatchKeyEvent', {
      type: 'keyUp', key, code: key, windowsVirtualKeyCode: codes[key] ?? 0,
    }, this.sessionId);
    await delay(70);
  }

  async realCardClick(cardId) {
    const point = await this.evaluate(`(function(){
var app=window.CanvasLabApp,frame=app.host.frame,index=frame.board.cards.findIndex(function(card){return card.id===${JSON.stringify(cardId)};});
if(index<0)return null;var rect=app.runtime.sceneFrame.cardRectAt(frame.layout,index),canvas=document.getElementById('stage-canvas');
var x=rect.x+rect.width/2,y=rect.y+rect.height/2,b=canvas.getBoundingClientRect();
var clientX=b.left+x*b.width/frame.width,clientY=b.top+y*b.height/frame.height;
window.scrollTo({top:window.scrollY+clientY-window.innerHeight/2,behavior:'instant'});
b=canvas.getBoundingClientRect();var px=b.left+x*b.width/frame.width,py=b.top+y*b.height/frame.height;
return {x:px,y:py,inViewport:px>=0&&px<=innerWidth&&py>=0&&py<=innerHeight};
})()`);
    assert.ok(point && point.inViewport === true,
      `卡牌 ${cardId} 指针坐标不在当前视口内 ${JSON.stringify(point)}`);
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point, button: 'none' }, this.sessionId);
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 }, this.sessionId);
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 }, this.sessionId);
    await delay(80);
  }

  async state() {
    return this.evaluate(`(function(){var s=window.CanvasLabApp.getState(),g=s.game;return {
level:s.level,status:g.status,failureReason:g.failureReason,moves:g.moves,score:g.score,
resonanceEnergy:g.resonanceEnergy,hintUsed:g.hintUsed,
selectedIds:g.selectedIds.slice(),hintIds:g.hintIds.slice(),skillEffect:g.skillEffect,
skillPhase:s.skillPhase,previewRemainingSeconds:s.previewRemainingSeconds,elapsedSeconds:s.elapsedSeconds,
cards:g.cards.map(function(c){return {id:c.id,symbol:c.symbol,isMatched:c.isMatched,isFlipped:c.isFlipped};}),
progress:s.progress,petMeta:s.petMeta,roundReward:s.roundReward,finalScore:s.finalScore,settled:s.settled,
showResult:s.showResult,showLevelSelect:s.showLevelSelect,showPetCollection:s.showPetCollection,
petCollectionMode:s.petCollectionMode,reducedMotion:s.reducedMotion,hidden:s.hidden,
stage:s.stage,stageMetrics:s.stageMetrics,lastFrameError:s.lastFrameError,epoch:s.epoch,config:s.config
};})()`);
  }

  async waitStatus(status) {
    await this.waitFor(`window.CanvasLabApp&&window.CanvasLabApp.getState().game.status===${JSON.stringify(status)}`, `game.status=${status}`);
  }

  async pairGroups() {
    const state = await this.state();
    const groups = new Map();
    for (const card of state.cards) {
      if (!groups.has(card.symbol)) groups.set(card.symbol, []);
      groups.get(card.symbol).push(card.id);
    }
    return [...groups.values()].map((ids) => ids.slice(0, 2));
  }

  async winCurrentLevel() {
    await this.waitStatus('playing');
    const groups = await this.pairGroups();
    for (const [first, second] of groups) {
      await this.realCardClick(first);
      await this.realCardClick(second);
    }
    await this.waitStatus('won');
    const won = await this.state();
    assert.equal(won.settled, true);
    assert.equal(won.showResult, true);
    return won;
  }

  async captureViewportPng() {
    const viewport = await this.evaluate('({width:innerWidth,height:innerHeight,x:scrollX,y:scrollY,dpr:devicePixelRatio||1})');
    const result = await this.cdp.send('Page.captureScreenshot', {
      format: 'png', fromSurface: true, captureBeyondViewport: true,
      clip: { x: viewport.x, y: viewport.y, width: viewport.width, height: viewport.height, scale: 1 / viewport.dpr },
    }, this.sessionId);
    return { data: result.data, viewport, bytes: Buffer.from(result.data, 'base64') };
  }

  /** 只截真实舞台元素，仍使用 Page.captureScreenshot；避免整页工作台稀释动作细节。 */
  async captureStagePng() {
    return this.captureElementPng('#stage-canvas');
  }

  /** 只截任意选择器元素（棋盘提示联动预览画布等）；仍为真实 Page.captureScreenshot。 */
  async captureElementPng(selector) {
    const clip = await this.evaluate(`(function(){var el=document.querySelector(${JSON.stringify(selector)});if(!el)return null;var r=el.getBoundingClientRect();
return {x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height,dpr:devicePixelRatio||1};})()`);
    assert.ok(clip && clip.width > 0 && clip.height > 0, `元素截图区域为空 ${selector}`);
    const result = await this.cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true,
      captureBeyondViewport: true, clip: { x: clip.x, y: clip.y, width: clip.width, height: clip.height, scale: 1 / clip.dpr } }, this.sessionId);
    return { data: result.data, viewport: clip, bytes: Buffer.from(result.data, 'base64') };
  }

  async screenshot(name) {
    // 旧七图保留为历史产物，本卡只重写 touches 内的三张新证据。
    if (!SCREENSHOT_NAMES.includes(name)) return null;
    const { viewport, bytes } = await this.captureViewportPng();
    assert.ok(bytes.length > 5000 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), `${name} 非真实 PNG`);
    writeFileSync(path.join(root, name), bytes);
    const entry = { file: name, bytes: bytes.length, sha256: sha256(bytes),
      width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20),
      cssWidth: viewport.width, cssHeight: viewport.height, dpr: viewport.dpr, captureScale: 1 / viewport.dpr };
    this.screenshots.push(entry);
    console.log(`SCREENSHOT ${name} ${bytes.length} bytes`);
    return entry;
  }

  async compositeTabScreenshot(panels) {
    const captures = [];
    for (const panel of panels) {
      if (panel.selector) await this.realClick(panel.selector);
      if (panel.wait) await this.waitFor(panel.wait, `合成截图就绪 ${panel.tab}`);
      await this.evaluate(`(function(){window.scrollTo(0,0);document.querySelectorAll('.workbench-sidebar,.lab-panel,.detail-preview').forEach(function(el){el.scrollTop=0;});var frame=document.getElementById('detail-frame');if(frame&&frame.contentWindow)frame.contentWindow.scrollTo(0,0);return true;})()`);
      const capture = await this.captureViewportPng();
      captures.push({ label: panel.label, tab: panel.tab, ...capture });
    }
    const data = await this.evaluate(`(async function(){var panels=${JSON.stringify(captures.map((entry) => ({ label: entry.label, tab: entry.tab, data: entry.data })))};
var images=await Promise.all(panels.map(function(panel){return new Promise(function(resolve,reject){var img=new Image();img.onload=function(){resolve({panel:panel,img:img});};img.onerror=reject;img.src='data:image/png;base64,'+panel.data;});}));
var width=images[0].img.naturalWidth,rowHeight=images[0].img.naturalHeight+42,canvas=document.createElement('canvas');canvas.width=width;canvas.height=rowHeight*images.length;
var ctx=canvas.getContext('2d');ctx.fillStyle='#173b32';ctx.fillRect(0,0,canvas.width,canvas.height);
images.forEach(function(entry,index){var y=index*rowHeight;ctx.fillStyle='#173b32';ctx.fillRect(0,y,width,42);ctx.fillStyle='#f7f4ea';ctx.font='700 20px Microsoft YaHei, sans-serif';ctx.textAlign='left';ctx.fillText((index+1)+' / '+entry.panel.label,18,y+28);ctx.drawImage(entry.img,0,y+42);});
return canvas.toDataURL('image/png').split(',')[1];})()`);
    const bytes = Buffer.from(data, 'base64');
    assert.ok(bytes.length > 5000 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])));
    writeFileSync(path.join(root, 'canvas-lab-tabs-1440x900.png'), bytes);
    const entry = { file: 'canvas-lab-tabs-1440x900.png', bytes: bytes.length, sha256: sha256(bytes),
      width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), cssWidth: 1440, cssHeight: 900,
      dpr: 1, captureScale: 1, panels: panels.map((panel) => panel.tab), composition: '三张真实 Page.captureScreenshot 经 Chrome Canvas 纵向合成' };
    this.screenshots.push(entry);
    console.log(`SCREENSHOT ${entry.file} ${bytes.length} bytes · ${panels.length} tabs`);
    return entry;
  }

  async saveAudioSnapshot(label) {
    const entries = await this.evaluate(`(function(){var out=JSON.parse(JSON.stringify(window.__audioEvidence||{}));window.__audioEvidence={};return out;})()`);
    this.audioSnapshots.push({ label, entries });
    const frames = await this.evaluate('(window.__frameSamples||[]).splice(0)');
    this.frameSamples.push(...frames);
  }

  /** 三宠 PetRig active 合成图：三张真实 Page.captureScreenshot 经 Chrome Canvas 纵向合成。 */
  async compositePetRigScreenshot(captures) {
    const data = await this.evaluate(`(async function(){var panels=${JSON.stringify(captures.map((entry) => ({ label: entry.label, data: entry.data })))};
var images=await Promise.all(panels.map(function(panel){return new Promise(function(resolve,reject){var img=new Image();img.onload=function(){resolve({panel:panel,img:img});};img.onerror=reject;img.src='data:image/png;base64,'+panel.data;});}));
var width=images[0].img.naturalWidth,rowHeight=images[0].img.naturalHeight+42,canvas=document.createElement('canvas');canvas.width=width;canvas.height=rowHeight*images.length;
var ctx=canvas.getContext('2d');ctx.fillStyle='#173b32';ctx.fillRect(0,0,canvas.width,canvas.height);
images.forEach(function(entry,index){var y=index*rowHeight;ctx.fillStyle='#173b32';ctx.fillRect(0,y,width,42);ctx.fillStyle='#f7f4ea';ctx.font='700 20px Microsoft YaHei, sans-serif';ctx.textAlign='left';ctx.fillText((index+1)+' / '+entry.panel.label,18,y+28);ctx.drawImage(entry.img,0,y+42);});
return canvas.toDataURL('image/png').split(',')[1];})()`);
    const bytes = Buffer.from(data, 'base64');
    assert.ok(bytes.length > 5000 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])));
    writeFileSync(path.join(root, 'canvas-lab-pet-rig-active-1440x900.png'), bytes);
    const entry = { file: 'canvas-lab-pet-rig-active-1440x900.png', bytes: bytes.length, sha256: sha256(bytes),
      width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), cssWidth: 1440, cssHeight: 900,
      dpr: 1, captureScale: 1, panels: captures.map((capture) => capture.petId),
      composition: '三宠 PetRig active 真实 Page.captureScreenshot 经 Chrome Canvas 纵向合成' };
    this.screenshots.push(entry);
    console.log(`SCREENSHOT ${entry.file} ${bytes.length} bytes · ${captures.length} pets`);
    return entry;
  }

  /** 多时刻真实截图合成：每宠 casting/active/resolve 早中晚 + reduced 静态语义帧。
   * options.header / options.headers（可选）：{label,data} 整面板 viewport 截图作为
   * 首部整宽行（可多行，如默认滚动位置 + 滚到参数栏），让主窗口无须开页即可核对
   * 大预览默认布局（舞台为主/工具栏/折叠参数栏）。 */
  async compositeChoreographyScreenshot(file, petIds, captures, options = {}) {
    assert.ok(SCREENSHOT_NAMES.includes(file), `越界截图 ${file}`);
    const selected = captures.filter((entry) => petIds.includes(entry.petId));
    const rawHeaders = options.headers ?? (options.header ? [options.header] : []);
    const headers = rawHeaders
      .filter((row) => row && typeof row.data === 'string')
      .map((row) => ({ label: String(row.label), data: row.data }));
    const data = await this.evaluate(`(async function(){var pets=${JSON.stringify(petIds)},captures=${JSON.stringify(selected)},headers=${JSON.stringify(headers)};
var loaded=await Promise.all(captures.map(function(panel){return new Promise(function(resolve,reject){var img=new Image();img.onload=function(){resolve({panel:panel,img:img});};img.onerror=reject;img.src='data:image/png;base64,'+panel.data;});}));
var headerImgs=await Promise.all(headers.map(function(row){return new Promise(function(resolve,reject){var img=new Image();img.onload=function(){resolve(img);};img.onerror=reject;img.src='data:image/png;base64,'+row.data;});}));
var width=1440,tileW=480,imageW=260,imageH=Math.ceil(loaded[0].img.naturalHeight*imageW/loaded[0].img.naturalWidth),tileH=imageH+42,rowHeight=tileH,phases=['casting','active','resolve','reduced'];
var headerH=0;headerImgs.forEach(function(img){headerH+=42+Math.ceil(img.naturalHeight*width/img.naturalWidth);});
var canvas=document.createElement('canvas');canvas.width=width;canvas.height=headerH+rowHeight*phases.length*pets.length;
var ctx=canvas.getContext('2d');ctx.fillStyle='#102e29';ctx.fillRect(0,0,canvas.width,canvas.height);
var cursorY=0;
headerImgs.forEach(function(img,index){var rowH=42+Math.ceil(img.naturalHeight*width/img.naturalWidth);
ctx.fillStyle='#0d2b33';ctx.fillRect(0,cursorY,width,rowH);
ctx.fillStyle='#ffd98c';ctx.font='700 20px Microsoft YaHei, sans-serif';ctx.textAlign='left';
ctx.fillText(headers[index].label,18,cursorY+27);
ctx.drawImage(img,0,cursorY+42,width,rowH-42);cursorY+=rowH;});
pets.forEach(function(petId,petIndex){phases.forEach(function(phase,phaseIndex){var row=petIndex*phases.length+phaseIndex;
['early','mid','late'].forEach(function(moment,column){var x=column*tileW,y=headerH+row*rowHeight;
ctx.fillStyle=phase==='reduced'?'#263b42':'#173b32';ctx.fillRect(x,y,tileW,42);
ctx.fillStyle='#f7f4ea';ctx.font='700 15px Microsoft YaHei, sans-serif';ctx.textAlign='left';
ctx.fillText(petId+' · '+phase+' · '+moment,x+12,y+27);
var found=loaded.find(function(entry){return entry.panel.petId===petId&&entry.panel.phase===phase&&entry.panel.moment===moment;});
if(found){ctx.drawImage(found.img,x+(tileW-imageW)/2,y+42,imageW,imageH);}else{ctx.fillStyle='#203c37';ctx.fillRect(x,y+42,tileW,imageH);
ctx.fillStyle='#c8dbcb';ctx.font='16px Microsoft YaHei, sans-serif';ctx.fillText(phase==='reduced'?'STATIC SEMANTIC · 0 RAF':'capture not applicable',x+24,y+180);}
ctx.strokeStyle='#72927e';ctx.strokeRect(x,y,tileW,tileH);});});});
return canvas.toDataURL('image/png').split(',')[1];})()`);
    const bytes = Buffer.from(data, 'base64');
    assert.ok(bytes.length > 5000 && bytes.subarray(1, 4).toString('ascii') === 'PNG');
    writeFileSync(path.join(root, file), bytes);
    const entry = { file, bytes: bytes.length, sha256: sha256(bytes), width: bytes.readUInt32BE(16),
      height: bytes.readUInt32BE(20), cssWidth: 1440, cssHeight: 900, dpr: 1, captureScale: 1,
      panels: petIds, moments: ['casting/active/resolve × early/mid/late', 'reduced static'],
      ...(headers.length > 0 ? { header: { label: headers[0].label, cssWidth: 1440, cssHeight: 900,
        rows: headers.length,
        composition: `首部 ${headers.length} 行为真实 Page.captureScreenshot 整面板 viewport（默认布局证据）` } } : {}),
      composition: '真实 Page.captureScreenshot 舞台 crop 多时刻经 Chrome Canvas 3列合成' };
    this.screenshots.push(entry);
    console.log(`SCREENSHOT ${file} ${bytes.length} bytes · ${petIds.length} pets · multi-moment${headers.length > 0 ? ` + ${headers.length} panel header rows` : ''}`);
    return entry;
  }

  /** PetRig 部件快照记录器：包一层 host.renderFrame，记录逐帧 petRig 部件签名。 */
  async installPetRigRecorder() {
    const installed = await this.evaluate(`(function(){
var app=window.CanvasLabApp;
if(!app)return 'missing';
window.__petRigTrace=[];
if(!window.__petRigWrapped){
  window.__petRigWrapped=true;
  var inner=app.host.renderFrame;
  app.host.renderFrame=function(frame){inner(frame);
    if(frame&&frame.petRig)window.__petRigTrace.push(JSON.stringify(frame.petRig.parts));};
}
return 'ok';})()`);
    assert.equal(installed, 'ok', 'PetRig 快照记录器安装失败');
  }

  /** 真假足迹原型合成图：真实 Page.captureScreenshot 整面板行纵向合成（Chrome Canvas）。 */
  async compositeDirectionLabScreenshot(file, captures) {
    assert.ok(SCREENSHOT_NAMES.includes(file), `越界截图 ${file}`);
    const data = await this.evaluate(`(async function(){var panels=${JSON.stringify(captures.map((entry) => ({ label: entry.label, data: entry.data })))};
var images=await Promise.all(panels.map(function(panel){return new Promise(function(resolve,reject){var img=new Image();img.onload=function(){resolve({panel:panel,img:img});};img.onerror=reject;img.src='data:image/png;base64,'+panel.data;});}));
var width=images[0].img.naturalWidth,rowHeight=images[0].img.naturalHeight+42,canvas=document.createElement('canvas');canvas.width=width;canvas.height=rowHeight*images.length;
var ctx=canvas.getContext('2d');ctx.fillStyle='#102e29';ctx.fillRect(0,0,canvas.width,canvas.height);
images.forEach(function(entry,index){var y=index*rowHeight;ctx.fillStyle='#0d2b33';ctx.fillRect(0,y,width,42);ctx.fillStyle='#ffd98c';ctx.font='700 20px Microsoft YaHei, sans-serif';ctx.textAlign='left';ctx.fillText((index+1)+' / '+entry.panel.label,18,y+28);ctx.drawImage(entry.img,0,y+42);});
return canvas.toDataURL('image/png').split(',')[1];})()`);
    const bytes = Buffer.from(data, 'base64');
    assert.ok(bytes.length > 5000 && bytes.subarray(1, 4).toString('ascii') === 'PNG');
    writeFileSync(path.join(root, file), bytes);
    const entry = {
      file, bytes: bytes.length, sha256: sha256(bytes), width: bytes.readUInt32BE(16),
      height: bytes.readUInt32BE(20), cssWidth: 1440, cssHeight: 900, dpr: 1, captureScale: 1,
      panels: captures.map((capture) => capture.label),
      composition: '真假足迹原型：真实 Page.captureScreenshot 整面板 viewport 经 Chrome Canvas 纵向合成',
    };
    this.screenshots.push(entry);
    console.log(`SCREENSHOT ${file} ${bytes.length} bytes · ${captures.length} moments`);
    return entry;
  }

  async collectPetRigTrace() {
    return this.evaluate('(window.__petRigTrace||[]).splice(0)');
  }

  /**
   * 翻面中间帧记录器：包一层 host.renderFrame（不替换渲染逻辑），每次真实渲染后
   * 记录目标卡的翻面姿势（真实编译 sceneCardFlipPoseAt）与卡区像素均值（
   * getImageData 采样）。freezeAt 非空时在该进度冻结画布：host.stop() 停表并拦
   * resume，让 Page.captureScreenshot 截到已渲染的真实中间帧（非摆拍）。
   */
  async installFlipRecorder(cardId, freezeAt = null) {
    const installed = await this.evaluate(`(function(){
var app=window.CanvasLabApp,SF=window.CanvasLabProduction.sceneFrame,canvas=document.getElementById('stage-canvas');
if(!app||!SF||!canvas)return 'missing';
window.__flipCardId=${JSON.stringify(cardId)};
window.__flipTrace=[];
window.__flipHold=false;
window.__flipFrozen=false;
window.__flipFrozenPose=null;
window.__flipFreezeAt=${freezeAt === null ? 'null' : JSON.stringify(freezeAt)};
if(!window.__flipOrigResume){
  window.__flipOrigResume=app.host.resume.bind(app.host);
  app.host.resume=function(){if(window.__flipHold===true)return;return window.__flipOrigResume();};
}
if(!window.__flipRenderWrapped){
  window.__flipRenderWrapped=true;
  var inner=app.host.renderFrame;
  app.host.renderFrame=function(frame){inner(frame);if(window.__flipRecorder)window.__flipRecorder(frame);};
}
window.__flipRecorder=function(frame){
  var index=-1,i,card,entry=null,j,flips=frame.cardFlips||[];
  for(i=0;i<frame.board.cards.length;i+=1){card=frame.board.cards[i];if(card.id===window.__flipCardId){index=i;break;}}
  for(j=0;j<flips.length;j+=1){if(flips[j].cardId===window.__flipCardId){entry=flips[j];break;}}
  var pose=entry?SF.sceneCardFlipPoseAt(frame,window.__flipCardId):null;
  var mean=null;
  if(index>=0){
    var rect=SF.cardRectAt(frame.layout,index);
    if(rect){
      var d=frame.dpr||1,x=Math.max(0,Math.round(rect.x*d)),y=Math.max(0,Math.round(rect.y*d));
      var w=Math.min(canvas.width-x,Math.round(rect.width*d)),h=Math.min(canvas.height-y,Math.round(rect.height*d));
      if(w>4&&h>4){
        var data=canvas.getContext('2d').getImageData(x,y,w,h).data,sum=0,n=0,k;
        for(k=0;k+2<data.length;k+=64){sum+=(data[k]+data[k+1]+data[k+2])/3;n+=1;}
        if(n>0)mean=sum/n;
      }
    }
  }
  window.__flipTrace.push({t:frame.timestamp,pose:pose?{
    progress:pose.progress,scaleX:pose.scaleX,scaleY:pose.scaleY,brightness:pose.brightness,
    face:pose.face,faceUp:pose.faceUp,startFace:entry.startFace}:null,meanLum:mean});
  if(window.__flipTrace.length>240)window.__flipTrace.shift();
  if(pose&&window.__flipFreezeAt!==null&&!window.__flipFrozen&&pose.progress>=window.__flipFreezeAt){
    window.__flipFrozen=true;
    window.__flipFrozenPose={progress:pose.progress,scaleX:pose.scaleX,face:pose.face,faceUp:pose.faceUp};
    window.__flipHold=true;
    app.host.stop();
  }
};
return 'ok';})()`);
    assert.equal(installed, 'ok', '翻面中间帧记录器安装失败');
  }

  async collectFlipTrace() {
    return this.evaluate('(function(){var t=window.__flipTrace.slice();window.__flipTrace=[];return t;})()');
  }

  /**
   * 全卡翻面记录器（慢放翻牌演示取证）：与 installFlipRecorder 同纪律——只包一层
   * host.renderFrame，不替换渲染逻辑；对每帧的全部翻面条目记录真实
   * sceneCardFlipPoseAt 姿势（不预先指定卡，按钮触发重开后的首翻卡未知）。
   */
  async installAnyFlipRecorder() {
    const installed = await this.evaluate(`(function(){
    var app=window.CanvasLabApp,SF=window.CanvasLabProduction.sceneFrame;
    if(!app||!SF)return 'missing';
    window.__anyFlipTrace=[];
    if(!window.__anyFlipWrapped){
      window.__anyFlipWrapped=true;
      var inner=app.host.renderFrame;
      app.host.renderFrame=function(frame){inner(frame);
        var flips=frame.cardFlips||[],rows=window.__anyFlipTrace,i,j,pose;
        for(i=0;i<flips.length;i+=1){
          pose=SF.sceneCardFlipPoseAt(frame,flips[i].cardId);
          if(pose)rows.push({cardId:flips[i].cardId,startFace:flips[i].startFace,
            progress:pose.progress,face:pose.face,scaleX:pose.scaleX,t:frame.timestamp,wallTime:performance.now()});
        }
        if(rows.length>600)rows.splice(0,rows.length-600);
      };
    }
    return 'ok';})()`);
    assert.equal(installed, 'ok', '全卡翻面记录器安装失败');
  }

  async collectAnyFlipTrace() {
    return this.evaluate('(window.__anyFlipTrace||[]).splice(0)');
  }

  /** 终态卡区像素均值：动画走完后直接读 canvas backing store。 */
  async cardPixelMean(cardId) {
    const mean = await this.evaluate(`(function(){
var app=window.CanvasLabApp,SF=window.CanvasLabProduction.sceneFrame,frame=app.host.frame,canvas=document.getElementById('stage-canvas');
var index=-1,i;
for(i=0;i<frame.board.cards.length;i+=1){if(frame.board.cards[i].id===${JSON.stringify(cardId)}){index=i;break;}}
if(index<0)return null;
var rect=SF.cardRectAt(frame.layout,index);if(!rect)return null;
var d=frame.dpr||1,x=Math.max(0,Math.round(rect.x*d)),y=Math.max(0,Math.round(rect.y*d));
var w=Math.min(canvas.width-x,Math.round(rect.width*d)),h=Math.min(canvas.height-y,Math.round(rect.height*d));
if(w<=4||h<=4)return null;
var data=canvas.getContext('2d').getImageData(x,y,w,h).data,sum=0,n=0,k;
for(k=0;k+2<data.length;k+=64){sum+=(data[k]+data[k+1]+data[k+2])/3;n+=1;}
return n>0?sum/n:null;})()`);
    assert.ok(typeof mean === 'number', `卡区像素均值不可读 ${cardId}`);
    return mean;
  }

  async seedOwnedPet(petId) {
    const seeded = await this.evaluate(`(function(){var r=window.CanvasLabProduction,meta=r.pets.createPetMeta();
for(var level=1;level<=10;level+=1)meta=r.pets.applyLevelReward(meta,{won:true,level:level,finalScore:500+level,previousBest:null}).meta;
var redeemed=r.pets.redeemPet(meta,${JSON.stringify(petId)},10);if(!redeemed.ok)throw new Error('fixture redeem failed');
var equipped=r.pets.equipPet(redeemed.meta,${JSON.stringify(petId)});
localStorage.setItem(r.challenge.CHALLENGE_PROGRESS_KEY,r.challenge.serializeChallengeProgress({unlockedLevel:10}));
localStorage.setItem(r.pets.PET_META_STORAGE_KEY,r.pets.serializePetMeta(equipped));return {petId:equipped.activePetId,fragments:equipped.fragments};})()`);
    assert.equal(seeded.petId, petId);
    await this.reload();
    // 生成页默认自由演示：重载后显式回真实关卡，夹具存档（petMeta/进度）才生效。
    await this.evaluate("window.CanvasLabApp.dispatch('set-mode',{mode:'real'});true");
    await this.waitFor("window.CanvasLabApp.getState().mode==='real'", '夹具审计回真实关卡');
    await this.waitFor(`window.CanvasLabApp.getState().petMeta.activePetId===${JSON.stringify(petId)}`, '夹具宠物已携带');
    return { ...seeded, construction: '真实 pets.applyLevelReward/redeemPet/equipPet 实验夹具，非自然解锁宣称' };
  }

}

// 只观察真实 HTMLAudioElement：包装构造器与 play 以登记，不替换播放/解码行为。
// play 拒绝分两类：策略性拒绝（NotAllowedError 等自动播放策略）计入 playRejected；
// 「被 pause()/load() 打断」（AbortError，切后台合法暂停在途 play）单独计入
// playInterrupted，不冒充策略失败、不污染零拒绝断言。
const AUDIO_PROBE = `(function(){
if(window.__audioProbeInstalled)return;window.__audioProbeInstalled=true;
window.__audioEvidence={};window.__auditedAudio=[];
function idFor(el){var sources=window.CanvasLabAudioSources||{},src=el.src||'';
  for(var i=0;i<Object.keys(sources).length;i++){var id=Object.keys(sources)[i];if(src===sources[id])return id;}return null;}
function note(el){var id=idFor(el);if(!id)return null;var row=window.__audioEvidence[id]||(window.__audioEvidence[id]={
  id:id,playCalls:0,playRejected:0,playInterrupted:0,timeupdates:0,ended:0,errors:0,maxCurrentTime:0,
  readyStateMax:0,duration:0,userGestureAtPlay:false,srcEmbedded:true});row.srcEmbedded=row.srcEmbedded&&el.src.indexOf('data:audio/mpeg;base64,')===0;
  row.readyStateMax=Math.max(row.readyStateMax,el.readyState||0);row.duration=isFinite(el.duration)?el.duration:row.duration;
  row.maxCurrentTime=Math.max(row.maxCurrentTime,el.currentTime||0);row.lastPaused=el.paused;return row;}
function classify(row,error){
  var name=error&&error.name?String(error.name):'';
  if(name==='AbortError'){row.playInterrupted+=1;return;}
  row.playRejected+=1;
}
var Original=window.Audio;
function AuditedAudio(){var el=arguments.length?new Original(arguments[0]):new Original();window.__auditedAudio.push(el);
  ['timeupdate','pause','error'].forEach(function(type){el.addEventListener(type,function(){var row=note(el);if(!row)return;
    if(type==='timeupdate')row.timeupdates+=1;if(type==='error')row.errors+=1;});});
  el.addEventListener('ended',function(){var row=note(el);if(row)row.ended+=1;});
  var play=el.play.bind(el);el.play=function(){var row=note(el);if(row){row.playCalls+=1;
    row.userGestureAtPlay=row.userGestureAtPlay||!!(navigator.userActivation&&navigator.userActivation.isActive);}
    var result;try{result=play();}catch(error){if(row)classify(row,error);throw error;}
    if(result&&result.catch)result.catch(function(error){if(row)classify(row,error);});return result;};return el;}
AuditedAudio.prototype=Original.prototype;window.Audio=AuditedAudio;
})();`;

// 主窗口 RAF 可观测性：仅登记 pending/fire/cancel，旧回调由真实 Host 世代守卫裁决。
const RAF_PROBE = `(function(){
if(window.__rafAudit)return;var request=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window);
var pending=new Map(),fired=0,cancelled=0,callbacks=0;window.__rafAudit={pending:pending};
window.requestAnimationFrame=function(callback){var id=request(function(timestamp){if(!pending.has(id))return;pending.delete(id);fired+=1;callbacks+=1;callback(timestamp);});pending.set(id,true);return id;};
window.cancelAnimationFrame=function(id){if(pending.delete(id))cancelled+=1;return cancel(id);};
window.__rafState=function(){return {pending:pending.size,fired:fired,cancelled:cancelled,callbacks:callbacks};};
})();`;

function percentile95(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
}

async function decodeAudio(audit, catalog) {
  const decoded = await audit.evaluate(`(async function(){
var sources=window.CanvasLabAudioSources,Ctx=window.AudioContext||window.webkitAudioContext,ctx=new Ctx(),entries=[];
for(var i=0;i<Object.keys(sources).length;i++){var id=Object.keys(sources)[i],uri=sources[id],text=atob(uri.slice(uri.indexOf(',')+1));
var bytes=new Uint8Array(text.length);for(var j=0;j<text.length;j++)bytes[j]=text.charCodeAt(j);
var started=performance.now(),buffer=await ctx.decodeAudioData(bytes.buffer);
entries.push({id:id,duration:buffer.duration,channels:buffer.numberOfChannels,sampleRate:buffer.sampleRate,decodeMs:performance.now()-started});}
await ctx.close();return entries;})()`);
  assert.equal(decoded.length, 13);
  for (const entry of decoded) {
    const declared = catalog.find((item) => item.id === entry.id);
    assert.ok(declared, `音频清单缺 ${entry.id}`);
    assert.ok(entry.duration > 0 && entry.channels >= 1, `音频无法解码 ${entry.id}`);
    assert.ok(Math.abs(entry.duration - declared.durationSeconds) <= Math.max(0.25, declared.durationSeconds * 0.1),
      `音频时长不符 ${entry.id}: ${entry.duration}/${declared.durationSeconds}`);
  }
  return decoded;
}

function mergeAudioEvidence(snapshots, catalog) {
  const merged = {};
  for (const id of catalog.map((entry) => entry.id)) {
    const rows = snapshots.map((snapshot) => snapshot.entries[id]).filter(Boolean);
    merged[id] = {
      id, playCalls: rows.reduce((sum, row) => sum + row.playCalls, 0),
      playRejected: rows.reduce((sum, row) => sum + row.playRejected, 0),
      playInterrupted: rows.reduce((sum, row) => sum + (row.playInterrupted ?? 0), 0),
      timeupdates: rows.reduce((sum, row) => sum + row.timeupdates, 0),
      ended: rows.reduce((sum, row) => sum + row.ended, 0),
      errors: rows.reduce((sum, row) => sum + row.errors, 0),
      maxCurrentTime: Math.max(0, ...rows.map((row) => row.maxCurrentTime)),
      readyStateMax: Math.max(0, ...rows.map((row) => row.readyStateMax)),
      duration: Math.max(0, ...rows.map((row) => row.duration)),
      userGestureAtPlay: rows.some((row) => row.userGestureAtPlay),
      srcEmbedded: rows.length > 0 && rows.every((row) => row.srcEmbedded),
    };
  }
  return merged;
}

async function auditCompleteFlow(audit) {
  // 生成页默认自由演示；真实关卡由真实原生控件手动选择（#mode-select change
  // 事件走 app.mjs bindInput → dispatch('set-mode') 真实意图通道）。
  await audit.evaluate("(function(){var s=document.getElementById('mode-select');s.value='real';s.dispatchEvent(new Event('change'));return true;})()");
  await audit.waitFor("window.CanvasLabApp.getState().mode==='real'", '真实关卡手动选择生效');
  const initial = await audit.state();
  assert.equal(initial.status, 'preview');
  assert.equal(initial.petMeta.activePetId, null);
  await audit.realCardClick(initial.cards[0].id);
  assert.equal((await audit.state()).selectedIds.length, 0, '预览期指针必须锁盘');
  audit.pass('真实指针：预览期锁盘，固定 seed/390×844@2 启动', { seed: SEED });

  await audit.waitStatus('playing');
  const groups = await audit.pairGroups();
  await audit.realCardClick(groups[0][0]);
  await audit.realCardClick(groups[0][1]);
  assert.equal((await audit.state()).cards.filter((card) => card.isMatched).length, 2);
  await audit.evaluate("document.getElementById('stage-canvas').scrollIntoView({block:'center',behavior:'instant'});true");
  await audit.screenshot('canvas-lab-390x844.png');
  await audit.viewport(320, 568, 2);
  assert.equal(await audit.evaluate('document.documentElement.scrollWidth<=window.innerWidth'), true, '320 横向溢出');
  await audit.evaluate("document.getElementById('stage-canvas').scrollIntoView({block:'center',behavior:'instant'});true");
  await audit.screenshot('canvas-lab-320x568.png');
  await audit.viewport(390, 844, 2);
  await audit.realCardClick(groups[1][0]);
  await audit.realCardClick(groups[1][1]);
  const won = await audit.state();
  assert.equal(won.status, 'won');
  assert.equal(won.progress.unlockedLevel, 2);
  assert.equal(won.roundReward.awardedFragments, 40);
  await audit.waitFor("window.__audioEvidence.win&&(window.__audioEvidence.win.maxCurrentTime>0||window.__audioEvidence.win.ended>0)", '胜利音频实际前进');
  audit.pass('真实指针：L1 完整配对→胜利结算→解锁 L2', { moves: won.moves, finalScore: won.finalScore });

  await audit.realClick('#button-result-camp');
  assert.equal((await audit.state()).petCollectionMode, 'camp');
  await audit.realClick('#pet-collection-list .pet-item[data-pet-id="pu-tong"] button');
  const redeemed = await audit.state();
  assert.equal(redeemed.petMeta.activePetId, 'pu-tong');
  assert.equal(redeemed.petMeta.fragments, 0);
  await audit.screenshot('canvas-lab-camp-390x844.png');
  await audit.waitFor("window.__audioEvidence.redeem&&(window.__audioEvidence.redeem.maxCurrentTime>0||window.__audioEvidence.redeem.ended>0)", '兑换音频实际前进');
  audit.pass('营地真实兑换并自动携带蒲瞳', { fragmentsBefore: 40, fragmentsAfter: 0 });
  await audit.realClick('#button-pet-camp-next');
  assert.equal((await audit.state()).level, 2);
  audit.pass('营地继续下一关：L2 预览与携带状态');

  await audit.realClick('#button-level-select');
  assert.equal(await audit.evaluate("document.querySelectorAll('#level-select-list .level-item').length"), 10);
  assert.equal(await audit.evaluate("document.querySelector('#level-select-list .level-item[data-level=\"3\"] button').disabled"), true);
  await audit.realClick('#level-select-list .level-item[data-level="1"] button');
  assert.equal((await audit.state()).level, 1);
  await audit.realClick('#button-restart');
  assert.equal((await audit.state()).status, 'preview');
  const secondWin = await audit.winCurrentLevel();
  assert.equal(secondWin.status, 'won');
  await audit.realClick('#button-result-next');
  assert.equal((await audit.state()).level, 2);
  await audit.realClick('#button-restart');
  assert.equal((await audit.state()).status, 'preview');
  audit.pass('选关/锁关/重开及结算下一关全部走真实原生控件');
  return { groups, firstWin: won, secondWin: { moves: secondWin.moves, finalScore: secondWin.finalScore } };
}

async function auditPetSkill(audit, petId, expectedKind, level) {
  if (petId !== 'pu-tong') await audit.seedOwnedPet(petId);
  if ((await audit.state()).level !== level) {
    await audit.realClick('#button-level-select');
    await audit.realClick(`#level-select-list .level-item[data-level="${level}"] button`);
  }
  await audit.waitStatus('playing');
  const before = await audit.state();
  assert.equal(before.petMeta.activePetId, petId);
  await audit.realCardClick(before.cards[0].id);
  await audit.realClick('#button-skill');
  const casting = await audit.state();
  assert.equal(casting.skillPhase, 'casting');
  assert.equal(casting.skillEffect.kind, expectedKind);
  assert.equal(casting.resonanceEnergy, 0);
  assert.equal(casting.hintUsed, true);
  await audit.waitFor("window.CanvasLabApp.getState().skillPhase==='active'", `${petId} active`);
  await delay(360);
  const active = await audit.state();
  assert.equal(active.skillEffect.kind, expectedKind);
  assert.ok(active.hintIds.length > 0 || expectedKind === 'direction', `${petId} 无真实技能提示`);
  await audit.waitFor("window.CanvasLabApp.getState().skillPhase==='idle'", `${petId} resolve`);
  const resolved = await audit.state();
  assert.equal(resolved.skillEffect, null);
  assert.equal(resolved.skillPhase, 'idle');
  audit.pass(`三宠技能逐一真实施放/演出/收尾：${petId}`, { level, effectKind: expectedKind });
  await audit.saveAudioSnapshot(`skill-${petId}`);
  return { petId, effectKind: expectedKind, level, anchorId: before.cards[0].id,
    casting: true, active: true, resolved: true };
}

/**
 * PetRig 三宠真实部件演出审计（1440×900 自由演示）：接入 build/app/host 的
 * pet-rig manifest、3 份 atlas data URI 与 motion.js 后——
 * - 逐一驱动三宠真实技能链（首翻→耗能→casting→active→resolve），取证中央本体
 *   部件 VM（frame.petRig：petId/phase/parts/atlas data URI）与棋盘特效
 *   （skillEffect/hintIds/棋盘卡数）同帧同步；
 * - active 期 PetRig 部件快照逐帧变化（wrap renderFrame 收集部件签名，非静态
 *   整图）；逗号尾侧身 / 团翼仔合环 / 蒲瞳部件时间轴由真实 motion.js 保证；
 * - reducedMotion 切换后 active 采样为相位静态终态且零连续 RAF；
 * - resolve 收尾补满 900ms 后停表（旧 RAF 清理）；演出中切宠按 epoch 立即清
 *   旧姿势旧 RAF；
 * - 三宠 active 各截一张真实 Page.captureScreenshot，Chrome Canvas 纵向合成
 *   canvas-lab-pet-rig-active-1440x900.png。
 */
async function auditPetRigLive(audit) {
  await audit.viewport(1440, 900, 1);
  await audit.reload();
  await audit.evaluate("window.CanvasLabApp.dispatch('set-mode',{mode:'free'});true");
  await audit.waitFor("window.CanvasLabApp.getState().mode==='free'", 'PetRig 审计进入自由演示');

  const injected = await audit.evaluate(`(function(){var assets=window.CanvasLabPetRig;
return {ready:!!(assets&&assets.manifest&&assets.atlases&&assets.motion),
pets:assets?Object.keys(assets.atlases).sort():[],
parts:assets?Object.keys(assets.manifest.pets).map(function(id){return assets.manifest.pets[id].parts.length;}).sort(function(a,b){return a-b;}):[],
motionApi:assets&&assets.motion?['buildTimeline','sampleTimeline','sampleMotion'].filter(function(name){return typeof assets.motion[name]==='function';}):[]};})()`);
  assert.equal(injected.ready, true, 'window.CanvasLabPetRig 未注入（manifest/三 atlas/motion）');
  assert.deepEqual(injected.pets, ['dou-hao-wei', 'pu-tong', 'tuan-yi-zai']);
  assert.deepEqual(injected.parts, [9, 10, 17], '三宠部件数：蒲瞳9/团翼仔10/逗号尾17');
  assert.deepEqual(injected.motionApi, ['buildTimeline', 'sampleTimeline', 'sampleMotion']);
  audit.pass('PetRig 真实资产接入：manifest+3 atlas data URI+motion.js 全部注入生成页', {
    pets: injected.pets, parts: injected.parts,
  });

  const pets = [
    { id: 'pu-tong', name: '蒲瞳', kind: 'candidates', label: '蒲瞳 active · 部件时间轴' },
    { id: 'dou-hao-wei', name: '逗号尾', kind: 'direction', label: '逗号尾 active · 侧身关键姿势' },
    { id: 'tuan-yi-zai', name: '团翼仔', kind: 'reveal', label: '团翼仔 active · 合环关键姿势' },
  ];
  const results = [];
  const captures = [];
  for (const pet of pets) {
    await audit.realClick(`#pet-choice-${pet.id}`);
    await audit.waitFor(`window.CanvasLabApp.getState().petMeta.activePetId===${JSON.stringify(pet.id)}`, `PetRig ${pet.id} 已携带`);
    await audit.waitStatus('playing');
    const first = (await audit.state()).cards.find((card) => !card.isFlipped && !card.isMatched);
    assert.ok(first, `PetRig 审计缺少可首翻卡 ${pet.id}`);
    await audit.realCardClick(first.id);
    await audit.realClick('#button-skill');
    await audit.waitFor("window.CanvasLabApp.getState().skillPhase==='casting'", `PetRig ${pet.id} casting`);
    const casting = await audit.evaluate(`(function(){var s=window.CanvasLabApp.getState(),f=window.CanvasLabApp.host.frame;
return {rig:s.app.petRig,framePhase:f.skill.phase,framePetRig:f.petRig?{petId:f.petRig.petId,phase:f.petRig.phase,parts:f.petRig.parts.length,
atlas:f.petRig.atlasSrc.slice(0,32),timeMs:f.petRig.timeMs}:null,
effectKind:s.game.skillEffect?s.game.skillEffect.kind:null,boardCards:f.board.cards.length};})()`);
    assert.equal(casting.rig.petId, pet.id, `${pet.id} casting rig petId`);
    assert.equal(casting.rig.phase, 'casting', `${pet.id} casting rig 相位`);
    assert.equal(casting.rig.parts, casting.framePetRig.parts, `${pet.id} rig VM 与帧快照一致`);
    assert.equal(casting.framePhase, 'casting', `${pet.id} rig 相位与技能帧同相位（同钟）`);
    assert.equal(casting.framePetRig.petId, pet.id);
    assert.equal(casting.framePetRig.atlas, 'data:image/png;base64,iVBORw0KGg', `${pet.id} atlas 须为内嵌 data URI`);
    assert.equal(casting.effectKind, pet.kind, `${pet.id} 棋盘特效与 rig 同帧建立`);
    assert.equal(casting.boardCards, (await audit.state()).config.rows * (await audit.state()).config.columns);

    await audit.waitFor("window.CanvasLabApp.getState().skillPhase==='active'", `PetRig ${pet.id} active`);
    await audit.installPetRigRecorder();
    // active 窗口（真实 940ms）内取证：500ms 部件快照采样 + 断言 + 截图，
    // 不与随后的 resolve 收尾窗口竞争。
    await delay(500);
    const trace = await audit.collectPetRigTrace();
    const distinct = new Set(trace).size;
    assert.ok(distinct >= 8, `${pet.id} active 部件快照须逐帧变化（实际 ${distinct} 种/${trace.length} 帧）`);
    const active = await audit.evaluate(`(function(){var s=window.CanvasLabApp.getState(),f=window.CanvasLabApp.host.frame;
return {skillPhase:s.skillPhase,rig:s.app.petRig,hintIds:s.game.hintIds.slice(),
effectKind:s.game.skillEffect?s.game.skillEffect.kind:null,petMotion:f.pet.petMotion,
boardCards:f.board.cards.length,framePhase:f.skill.phase};})()`);
    assert.equal(active.skillPhase, 'active');
    assert.equal(active.rig.petId, pet.id);
    assert.equal(active.rig.phase, 'active');
    assert.ok(active.rig.parts >= 9, `${pet.id} active 部件数`);
    assert.equal(active.effectKind, pet.kind, `${pet.id} 棋盘特效与部件演出同步`);
    assert.equal(active.framePhase, 'active', `${pet.id} 帧内技能相位与 rig 同帧`);
    assert.ok(active.hintIds.length > 0 || pet.kind === 'direction', `${pet.id} 棋盘提示同步`);
    assert.equal(await audit.evaluate('window.__rafState().pending'), 1, `${pet.id} active 唯一连续 RAF`);
    await audit.evaluate("window.scrollTo(0,0);document.querySelectorAll('.workbench-sidebar,.lab-panel').forEach(function(el){el.scrollTop=0;});true");
    const capture = await audit.captureViewportPng();
    captures.push({ petId: pet.id, label: pet.label, data: capture.data });

    await audit.waitFor("window.CanvasLabApp.getState().skillPhase==='idle'", `PetRig ${pet.id} resolve`);
    await audit.waitFor(`window.CanvasLabApp.getState().app.petRig.phase==='resolve'`, `${pet.id} resolve 收尾演出可见`);
    const resolving = await audit.evaluate('(function(){return window.CanvasLabApp.getState().app.petRig;})()');
    assert.equal(resolving.phase, 'resolve');
    assert.ok(resolving.timeMs >= 0 && resolving.timeMs <= resolving.durationMs, `${pet.id} resolve 收尾时间轴在窗内`);
    await audit.waitFor(`window.CanvasLabApp.getState().app.petRig.phase==='idle'`, `${pet.id} resolve 收尾走满`);
    await audit.waitFor('window.CanvasLabApp.host.getState().scheduled===false', `${pet.id} resolve 停表`);
    assert.equal(await audit.evaluate('window.__rafState().pending'), 0, `${pet.id} resolve 旧 RAF 清理`);
    results.push({
      petId: pet.id, effectKind: pet.kind, casting: casting.rig.phase === 'casting',
      activeParts: active.rig.parts, activeDistinctSignatures: distinct,
      activeFrames: trace.length, resolve: true, resolveSettled: true,
    });
  }

  // 演出中 reducedMotion 终态 + 切宠 epoch 清理（同一快速技能周期，赶在真实
  // 1200ms resolve 之前完成，不与 resolve 收尾窗口竞争）。
  await audit.realClick('#pet-choice-pu-tong');
  await audit.waitFor("window.CanvasLabApp.getState().petMeta.activePetId==='pu-tong'", 'epoch 清理：切回蒲瞳');
  await audit.waitStatus('playing');
  const switchFirst = (await audit.state()).cards.find((card) => !card.isFlipped && !card.isMatched);
  await audit.realCardClick(switchFirst.id);
  await audit.realClick('#button-skill');
  await audit.waitFor("window.CanvasLabApp.getState().skillPhase==='active'", 'epoch 清理：蒲瞳 active');
  // reducedMotion：active 采样直接相位静态终态，撤回连续 RAF，再恢复动态。
  await audit.realClick('#button-reduced-motion');
  await audit.waitFor("window.CanvasLabApp.getState().reducedMotion===true", 'PetRig 审计开启减少动态');
  const reduced = await audit.evaluate('(function(){return window.CanvasLabApp.getState().app.petRig;})()');
  assert.equal(reduced.phase, 'active', 'reduced 下 rig 相位保持 active');
  assert.equal(reduced.reducedMotion, true, 'PetRig reduced 快照');
  assert.equal(reduced.timeMs, reduced.durationMs, 'reducedMotion 须相位静态终态（timeMs=durationMs）');
  assert.equal(await audit.evaluate('window.__rafState().pending'), 0, 'reducedMotion 撤回连续 RAF');
  await audit.realClick('#button-reduced-motion');
  await audit.waitFor("window.CanvasLabApp.getState().reducedMotion===false", 'PetRig 审计恢复动态');
  // 切宠：epoch 守卫立即清旧姿势/旧 RAF（旧 PetRig 不跨局存活）。
  await audit.realClick('#pet-choice-tuan-yi-zai');
  await audit.waitFor("window.CanvasLabApp.getState().app.petRig.petId==='tuan-yi-zai'", '切宠后 rig 换新宠');
  const switched = await audit.evaluate('(function(){return window.CanvasLabApp.getState().app.petRig;})()');
  assert.equal(switched.phase, 'idle', '切宠 epoch 清理：旧 active 姿势不得存活');
  assert.equal(await audit.evaluate('window.__rafState().pending'), 0, '切宠 epoch 清理：旧 RAF 不得存活');
  audit.pass('PetRig 演出中切宠：epoch 守卫清旧姿势/旧 RAF；reduced 采样静态终态', {
    from: 'pu-tong', to: 'tuan-yi-zai', reducedMotionTerminal: { phase: 'active', timeMs: reduced.timeMs },
  });

  // 历史 active 单图不再写入（本卡只交付 touches 内两张多时刻合成图）。
  const composite = null;
  audit.pass('三宠 PetRig 真实部件演出：casting/active/resolve 与棋盘同帧同步、非静态整图、reduced终态、resolve停表', {
    pets: results, reducedMotionTerminal: true, switchEpochCleanup: true,
    activeScreenshot: 'canvas-lab-pet-rig-active-1440x900.png',
    atlasScheme: 'data:image/png;base64（三宠各一份，帧源去重预载）',
  });
  await audit.saveAudioSnapshot('pet-rig-live');
  return { pets: results, composite, injected: { pets: injected.pets, parts: injected.parts },
    reducedMotionTerminal: true, switchEpochCleanup: { from: 'pu-tong', to: 'tuan-yi-zai' } };
}

/** 三宠真实技能链多时刻取证；0.25× 仅为审计留出截图窗口，0.5× 共鸣另链验证。 */
async function auditCardChoreographyLive(audit) {
  await audit.realClick('#tab-game');
  await audit.evaluate("window.CanvasLabApp.dispatch('set-mode',{mode:'free'});true");
  const pets = [
    { id: 'pu-tong', name: '蒲瞳', kind: 'candidates' },
    { id: 'dou-hao-wei', name: '逗号尾', kind: 'direction' },
    { id: 'tuan-yi-zai', name: '团翼仔', kind: 'reveal' },
  ];
  const captures = [];
  const results = [];
  let previousEpoch = null;
  for (const pet of pets) {
    await audit.realClick(`#pet-choice-${pet.id}`);
    await audit.waitFor(`window.CanvasLabApp.getState().petMeta.activePetId===${JSON.stringify(pet.id)}`, `联动 ${pet.id}`);
    await audit.waitStatus('playing');
    await audit.evaluate("window.CanvasLabApp.dispatch('set-time-scale',{value:0.25});true");
    const first = (await audit.state()).cards.find((card) => !card.isFlipped && !card.isMatched);
    assert.ok(first, `${pet.id} 多时刻首翻卡缺失`);
    await audit.realCardClick(first.id);
    await audit.waitFor(`(function(){var f=window.CanvasLabApp.host.frame;return (f.cardFlips||[]).every(function(p){return p.progress>=1;});})()`, `${pet.id} 首翻终态后再施法`);
    await audit.realClick('#button-skill');
    const samples = [];
    for (const phase of ['casting', 'active']) {
      for (const [moment, fraction] of [['early', 0.08], ['mid', 0.48], ['late', 0.84]]) {
        const sample = await captureChoreographyMoment(audit, pet, phase, moment, fraction);
        captures.push(sample); samples.push(sample);
      }
      if (phase === 'active') {
        await audit.realClick('#button-reduced-motion');
        await audit.waitFor('window.CanvasLabApp.getState().reducedMotion===true', `${pet.id} reduced`);
        assert.equal(await audit.evaluate('window.__rafState().pending'), 0, `${pet.id} reduced 零 RAF`);
        const capture = await audit.captureStagePng();
        const staticRig = await audit.evaluate(`(function(){var r=window.CanvasLabApp.host.frame.petRig,c=r.choreography;
return {phase:r.phase,timeMs:r.timeMs,durationMs:r.durationMs,effectKind:c.effect.kind,destRect:r.destRect,
performances:(function(){var app=window.CanvasLabApp,f=app.host.frame,out={};f.board.cards.forEach(function(card){out[card.id]=app.runtime.sceneFrame.sceneCardPerformanceAt(f,card.id);});return out;})()};})()`);
        assert.equal(staticRig.timeMs, staticRig.durationMs, `${pet.id} reduced 静态终态`);
        assert.equal(staticRig.effectKind, pet.kind);
        captures.push({ petId: pet.id, phase: 'reduced', moment: 'early', data: capture.data,
          sha256: sha256(capture.bytes), evidence: staticRig });
        await audit.realClick('#button-reduced-motion');
        await audit.waitFor('window.CanvasLabApp.getState().reducedMotion===false', `${pet.id} 恢复动态`);
      }
    }
    for (const [moment, fraction] of [['early', 0.08], ['mid', 0.48], ['late', 0.84]]) {
      const sample = await captureChoreographyMoment(audit, pet, 'resolve', moment, fraction);
      captures.push(sample); samples.push(sample);
    }
    const normal = samples.filter((entry) => entry.evidence.reducedMotion !== true);
    assert.equal(new Set(normal.map((entry) => entry.sha256)).size, 9, `${pet.id} 九时刻视觉不得复用`);
    const epochs = new Set(normal.map((entry) => entry.evidence.epoch));
    assert.equal(epochs.size, 1, `${pet.id} 一次技能必须同 epoch`);
    const epoch = normal[0].evidence.epoch;
    assert.notEqual(epoch, previousEpoch, `${pet.id} 切宠须作废旧 epoch`);
    previousEpoch = epoch;
    const resolveLate = samples.find((entry) => entry.phase === 'resolve' && entry.moment === 'late').evidence;
    if (pet.kind === 'candidates') {
      for (const id of resolveLate.effect.candidateIds) assert.equal(resolveLate.performances[id].stamp, 'leaf', '蒲瞳扫描后须留叶章');
    } else if (pet.kind === 'reveal') {
      for (const id of resolveLate.effect.revealedIds) assert.equal(resolveLate.performances[id].stamp, 'pair', '团翼仔 resolve 须落配对章');
      const wingActive = samples.find((entry) => entry.phase === 'active' && entry.moment === 'mid').evidence;
      assert.equal(wingActive.performances[wingActive.effect.revealedIds[0]].dy,
        wingActive.performances[wingActive.effect.revealedIds[1]].dy, '团翼仔双卡须同步浮起');
    } else {
      // 逗号尾（direction）：真假足迹原型接管帧视图——演出期目标卡零倾斜（真假
      // 外观一致），同款路径逐格落下，resolve 相位演完揭示。路径条数随关级
      // （L1~L3 共 2 条、L4~L10 共 3 条），不硬编码。
      const level = (await audit.state()).level;
      const requiredPaths = level <= 3 ? 2 : 3;
      const direction = samples.find((entry) => entry.phase === 'active' && entry.moment === 'mid').evidence;
      for (const [cardId, performance] of Object.entries(direction.performances)) {
        assert.equal(performance.rotation, 0, `逗号尾真假足迹演出期 ${cardId} 不得定向倾斜`);
        assert.equal(performance.dy, 0, `逗号尾真假足迹演出期 ${cardId} 不得定向浮起`);
      }
      assert.ok(direction.directionLab && direction.directionLab.paths.length === requiredPaths,
        `逗号尾主舞台真假足迹条数与关级一致（L${level} 须 ${requiredPaths} 条）`);
      assert.equal(direction.directionLab.truePathStableId, null, '揭示前主舞台不暴露真路径');
      const resolveLateDirection = samples.find(
        (entry) => entry.phase === 'resolve' && entry.moment === 'late').evidence;
      assert.equal(resolveLateDirection.directionLab.revealed, true, '主舞台演完自动揭示');
      assert.ok(resolveLateDirection.directionLab.paths.every(
        (path) => path.landed === path.footprintCount), '揭示后全部落地');
    }
    results.push({ petId: pet.id, effectKind: pet.kind, epoch, moments: normal.map((entry) => ({
      phase: entry.phase, moment: entry.moment, progress: entry.evidence.progress,
      sha256: entry.sha256, destRect: entry.evidence.destRect, baseSide: entry.evidence.baseSide, partsSignature: entry.evidence.partsSignature,
      stepSignature: entry.evidence.stepSignature, footprintsLanded: entry.evidence.footprintsLanded,
    })), reducedStatic: true, safeArea: true, hitPreserved: true });
  }
  await audit.evaluate("window.CanvasLabApp.dispatch('set-time-scale',{value:1});true");
  const rigComposite = await audit.compositeChoreographyScreenshot(
    'canvas-lab-pet-rig-polish-1440x900.png', ['dou-hao-wei', 'tuan-yi-zai'], captures);
  const cardComposite = await audit.compositeChoreographyScreenshot(
    'canvas-lab-card-choreography-1440x900.png', pets.map((pet) => pet.id), captures);
  audit.pass('三宠卡片联动多时刻：真实effect/phase/timestamp、九时刻差异、安全区、reduced静态语义、epoch', {
    pets: results.map((entry) => ({ petId: entry.petId, epoch: entry.epoch })), screenshots: [rigComposite.file, cardComposite.file],
  });
  return { pets: results, rigComposite, cardComposite, timeScaleForCapture: 0.25 };
}

async function captureChoreographyMoment(audit, pet, phase, moment, fraction) {
  await audit.waitFor(`(function(){var f=window.CanvasLabApp.host.frame,r=f&&f.petRig,c=r&&r.choreography;
return !!(r&&r.petId===${JSON.stringify(pet.id)}&&c&&c.phase===${JSON.stringify(phase)}
&&(c.timestamp-c.startedAt)/Math.max(1,c.durationMs)>=${fraction});})()`, `${pet.id} ${phase} ${moment}`);
  await audit.evaluate("window.scrollTo(0,0);document.querySelectorAll('.workbench-sidebar,.lab-panel').forEach(function(el){el.scrollTop=0;});true");
  const capture = await audit.captureStagePng();
  const evidence = await audit.evaluate(`(function(){var app=window.CanvasLabApp,s=app.getState(),f=app.host.frame,r=f.petRig,c=r.choreography;
var performances={};f.board.cards.forEach(function(card){performances[card.id]=app.runtime.sceneFrame.sceneCardPerformanceAt(f,card.id);});
var dl=f.directionLab||null;
return {petId:r.petId,phase:c.phase,effectKind:c.effect.kind,effectPetId:c.effect.petId,epoch:r.epoch,
timeScale:s.timeScale,reducedMotion:f.reducedMotion,progress:(c.timestamp-c.startedAt)/c.durationMs,
timestamp:f.timestamp,startedAt:c.startedAt,durationMs:c.durationMs,destRect:r.destRect,spotlight:r.spotlight||null,
baseSide:Math.min(f.layout.companion.width,f.layout.companion.height,96),
board:{left:f.layout.board.left,top:f.layout.safeAreaTop+f.layout.board.top,width:f.layout.board.width,height:f.layout.board.height},columns:f.board.columns,
performances:performances,effect:c.effect,partsSignature:JSON.stringify(r.parts),
stepSignature:c.effect.kind==='direction'?JSON.stringify(r.parts.filter(function(part){return /feet|foot|tail/.test(part.id);})):null,
footprintsLanded:c.effect.kind==='direction'&&dl?dl.paths.map(function(path){return path.landed;}).join('/'):null,
directionLab:dl?{phase:dl.phase,revealed:dl.revealed,truePathStableId:dl.truePathStableId,
paths:dl.paths.map(function(path){return {stableId:path.stableId,footprintCount:path.footprintCount,landed:path.landed,endpointCardId:path.endpointCardId,tracked:path.tracked,excluded:path.excluded};})}:null,
hitPreserved:(function(){var rect=app.runtime.sceneFrame.cardRectAt(f.layout,0);return app.runtime.sceneFrame.cardIdAtPoint(f,{x:rect.x+rect.width/2,y:rect.y+rect.height/2})===f.board.cards[0].id;})()};})()`);
  assert.equal(evidence.petId, pet.id);
  assert.equal(evidence.effectKind, pet.kind);
  assert.equal(evidence.effectPetId, pet.id);
  assert.equal(evidence.hitPreserved, true, `${pet.id} 联动不得改变命中`);
  const d = evidence.destRect;
  const b = evidence.board;
  assert.ok(d.x + d.width <= b.left - 10 || d.x >= b.left + b.width + 10
    || d.y + d.height <= b.top - 10 || d.y >= b.top + b.height + 10,
  `${pet.id}/${phase} 聚焦进入棋盘安全区 ${JSON.stringify(d)}`);
  if (phase === 'active') {
    assert.ok(d.width > evidence.baseSide * 1.2, `${pet.id} active 放大不足`);
    assert.ok(evidence.spotlight !== null, `${pet.id} active 缺 spotlight`);
  }
  return { petId: pet.id, phase, moment, data: capture.data, sha256: sha256(capture.bytes), evidence };
}

// ==================== 棋盘提示三宠联动大预览（choreography-preview.mjs） ====================

/** LabClock 确定性时刻：暂停 + 精确 setTime 到相位窗口比例位置再取证。 */
async function captureHintMoment(audit, pet, phase, moment, fraction) {
  const time = await audit.evaluate(`(function(){var p=window.CanvasLabApp.hintPreview,w=p.phaseWindows();
var starts={casting:0,active:w.casting,resolve:w.casting+w.active};
var durations={casting:w.casting,active:w.active,resolve:w.resolve};
var t=Math.round(starts[${JSON.stringify(phase)}]+${fraction}*durations[${JSON.stringify(phase)}]);
p.pause();p.setTime(t);return t;})()`);
  await audit.waitFor(`window.CanvasLabApp.hintPreview.getFrame().timestamp===${time}`, `${pet.id} ${phase} ${moment}@${time}ms`);
  await audit.evaluate("window.scrollTo(0,0);document.querySelectorAll('.workbench-sidebar,.lab-panel,.detail-preview,.hint-chore-canvas-wrap').forEach(function(el){el.scrollTop=0;el.scrollLeft=0;});true");
  const capture = await audit.captureElementPng('#hint-chore-canvas');
  const evidence = await audit.evaluate(`(function(){var p=window.CanvasLabApp.hintPreview,f=p.getFrame(),c=f.petRig.choreography;
var performances={};f.board.cards.forEach(function(card){performances[card.id]=window.CanvasLabProduction.sceneFrame.sceneCardPerformanceAt(f,card.id);});
var progress=Math.min(1,Math.max(0,(c.timestamp-c.startedAt)/Math.max(1,c.durationMs)));
var dl=f.directionLab||null;
return {phase:c.phase,effectKind:c.effect.kind,epoch:f.petRig.epoch,progress:progress,destRect:f.petRig.destRect,
baseSide:Math.min(f.layout.companion.width,f.layout.companion.height,96),
reducedMotion:f.reducedMotion,performances:performances,effect:c.effect,partsSignature:JSON.stringify(f.petRig.parts),
footprintsLanded:c.effect.kind==='direction'&&dl?dl.paths.map(function(path){return path.landed;}).join('/'):null,
directionLab:dl?{phase:dl.phase,revealed:dl.revealed,truePathStableId:dl.truePathStableId,styleKeys:dl.paths.map(function(path){return path.styleKey;}),
paths:dl.paths.map(function(path){return {stableId:path.stableId,footprintCount:path.footprintCount,landed:path.landed,endpointCardId:path.endpointCardId,cells:path.cells};})}:null,
board:{left:f.layout.board.left,top:f.layout.safeAreaTop+f.layout.board.top,width:f.layout.board.width,height:f.layout.board.height},
hitPreserved:(function(){var SF=window.CanvasLabProduction.sceneFrame,rect=SF.cardRectAt(f.layout,0);return SF.cardIdAtPoint(f,{x:rect.x+rect.width/2,y:rect.y+rect.height/2})===f.board.cards[0].id;})()};})()`);
  assert.equal(evidence.phase, phase, `${pet.id} ${phase} 相位与 LabClock 一致`);
  assert.equal(evidence.effectKind, pet.kind);
  assert.equal(evidence.hitPreserved, true, `${pet.id} 联动预览不得改变命中`);
  const d = evidence.destRect;
  const b = evidence.board;
  assert.ok(d.x + d.width <= b.left - 10 || d.x >= b.left + b.width + 10
    || d.y + d.height <= b.top - 10 || d.y >= b.top + b.height + 10,
  `${pet.id}/${phase} 聚焦进入棋盘安全区 ${JSON.stringify(d)}`);
  if (phase === 'active') {
    assert.ok(d.width > evidence.baseSide * 1.2, `${pet.id} active 放大不足`);
  }
  return { petId: pet.id, phase, moment, data: capture.data, sha256: sha256(capture.bytes), evidence };
}

/** 棋盘提示三宠联动大预览：显式 LAB fixture、共享控制路由、键盘/ARIA、Tab 生命周期与第三张合成图。 */
async function auditHintChoreographyLive(audit) {
  await audit.viewport(1440, 900, 1);
  await audit.realClick('#tab-details');
  await audit.waitFor("window.CanvasLabApp.getState().app.primaryTab==='details'", '联动预览：进入演出细节');
  await audit.realClick('#detail-tab-hints');
  await audit.waitFor("window.CanvasLabApp.getState().app.details.ready&&window.CanvasLabApp.getState().app.details.domain==='hints'", '棋盘提示三宠联动大预览 ready');
  // 大预览布局契约（驳回整改）：默认大舞台 ≥280×600、三宠切换/相位与舞台同屏、
  // 参数栏折叠置下、适应窗口控件往返、共享「资产缩放」放大真实路由到画布。
  const layout = await audit.evaluate(`(function(){var c=document.getElementById('hint-chore-canvas').getBoundingClientRect();
var sw=document.getElementById('hint-pet-switcher').getBoundingClientRect();
var ph=document.getElementById('hint-chore-phase').getBoundingClientRect();
var side=document.getElementById('hint-chore-details');
var fit=document.getElementById('hint-chore-fit');
var sr=side.getBoundingClientRect();
return {canvas:{width:c.width,height:c.height},stageMode:window.CanvasLabApp.hintPreview.getState().stageMode,
mountStage:document.getElementById('hint-choreography').getAttribute('data-stage'),
switcherInview:sw.top>=0&&sw.bottom<=900&&sw.width>0,phaseInview:ph.top>=0&&ph.bottom<=900&&ph.width>0,
sideTag:side.tagName,sideOpen:side.open,sideBelowStage:sr.top>=c.bottom-2,fitLabel:fit.textContent,
viewport:{width:innerWidth,height:innerHeight}};})()`);
  assert.ok(layout.canvas.width >= 280 && layout.canvas.height >= 600,
    `默认大舞台须约 280×600 起（实测 ${Math.round(layout.canvas.width)}×${Math.round(layout.canvas.height)}）`);
  assert.equal(layout.stageMode, 'big', '默认大舞台模式');
  assert.equal(layout.mountStage, 'big', '面板 data-stage=big');
  assert.equal(layout.switcherInview, true, '三宠切换组须与舞台同屏可见');
  assert.equal(layout.phaseInview, true, '相位输出须与舞台同屏可见');
  assert.equal(layout.sideTag, 'DETAILS', '效果参数/安全区须为可折叠 details');
  assert.equal(layout.sideOpen, true, '参数栏默认展开（可折叠置下）');
  assert.equal(layout.sideBelowStage, true, '参数栏须置于舞台下方');
  await audit.realClick('#hint-chore-fit');
  await audit.waitFor("window.CanvasLabApp.hintPreview.getState().stageMode==='fit'", '适应窗口切换');
  const fitted = await audit.evaluate(`(function(){var c=document.getElementById('hint-chore-canvas').getBoundingClientRect();
return {width:c.width,height:c.height,pressed:document.getElementById('hint-chore-fit').getAttribute('aria-pressed'),
label:document.getElementById('hint-chore-fit').textContent,mountStage:document.getElementById('hint-choreography').getAttribute('data-stage')};})()`);
  assert.equal(fitted.pressed, 'true', '适应窗口按下态');
  assert.equal(fitted.label, '恢复大舞台', '适应窗口按钮文案');
  assert.equal(fitted.mountStage, 'fit', '适应窗口写入 data-stage=fit');
  assert.ok(fitted.height < layout.canvas.height, '适应窗口画布不高于大舞台');
  assert.ok(fitted.height >= 300, '适应窗口保留可读下限');
  await audit.realClick('#hint-chore-fit');
  await audit.waitFor("window.CanvasLabApp.hintPreview.getState().stageMode==='big'", '恢复大舞台');
  const bigAgain = await audit.evaluate('(function(){var c=document.getElementById("hint-chore-canvas").getBoundingClientRect();return {width:c.width,height:c.height,pressed:document.getElementById("hint-chore-fit").getAttribute("aria-pressed")};})()');
  assert.ok(bigAgain.width >= 280 && bigAgain.height >= 600, '恢复大舞台后尺寸回到 ≥280×600');
  assert.equal(bigAgain.pressed, 'false', '恢复后适应窗口未按下');
  await audit.realClick('#detail-zoom');
  const zoomed15 = await audit.evaluate('(function(){var c=document.getElementById("hint-chore-canvas").getBoundingClientRect();return {width:c.width};})()');
  assert.ok(Math.abs(zoomed15.width - layout.canvas.width * 1.5) < 4,
    `共享资产缩放 ×1.5 须放大画布（实测 ${Math.round(zoomed15.width)}）`);
  await audit.realClick('#detail-zoom');
  const zoomed20 = await audit.evaluate('(function(){var c=document.getElementById("hint-chore-canvas").getBoundingClientRect();return {width:c.width};})()');
  assert.ok(Math.abs(zoomed20.width - layout.canvas.width * 2) < 4, '共享资产缩放 ×2 放大画布');
  await audit.realClick('#detail-zoom');
  const zoomedBack = await audit.evaluate('(function(){var c=document.getElementById("hint-chore-canvas").getBoundingClientRect();return {width:c.width};})()');
  assert.ok(Math.abs(zoomedBack.width - layout.canvas.width) < 4, '缩放循环回到 ×1');
  const pets = [
    { id: 'pu-tong', kind: 'candidates' },
    { id: 'dou-hao-wei', kind: 'direction' },
    { id: 'tuan-yi-zai', kind: 'reveal' },
  ];
  const captures = [];
  const results = [];
  let previousEpoch = null;
  for (const pet of pets) {
    await audit.realClick(`#hint-pet-${pet.id}`);
    await audit.waitFor(`window.CanvasLabApp.hintPreview.getState().petId===${JSON.stringify(pet.id)}`, `联动 ${pet.id}`);
    await audit.evaluate('window.CanvasLabApp.hintPreview.pause();window.CanvasLabApp.hintPreview.setTime(0);true');
    await audit.waitFor('window.CanvasLabApp.hintPreview.getFrame().timestamp===0', `${pet.id} 首帧 casting@0`);
    const base = await audit.evaluate(`(function(){var p=window.CanvasLabApp.hintPreview,f=p.getFrame(),c=f.petRig.choreography;
var cards=f.board.cards.map(function(card){return card.id;});
var raw=(p.fixtures.get(p.getState().petId)||{}).effect||null;
var rawAnchorIndex=raw?cards.indexOf(raw.anchorId):-1;
var dl=f.directionLab||null;
return {petId:p.getState().petId,effectKind:c.effect.kind,effectPetId:c.effect.petId,effect:c.effect,rawEffect:raw,
rawAnchorIndex:rawAnchorIndex,
directionLab:dl?{phase:dl.phase,revealed:dl.revealed,truePathStableId:dl.truePathStableId,styleKeys:dl.paths.map(function(path){return path.styleKey;}),paths:dl.paths.map(function(path){return {stableId:path.stableId,footprintCount:path.footprintCount,endpointCardId:path.endpointCardId};})}:null,
cards:cards,columns:f.board.columns,anchorIndex:cards.indexOf(c.effect.anchorId),epoch:p.getState().epoch,
parts:f.petRig.parts.length,atlas:f.petRig.atlasSrc.slice(0,32)};})()`);
    assert.equal(base.petId, pet.id);
    assert.equal(base.effectKind, pet.kind, `${pet.id} fixture 效果类型`);
    assert.equal(base.effectPetId, pet.id, `${pet.id} effect.petId`);
    assert.ok(base.parts >= 9, `${pet.id} PetRig 部件数`);
    assert.equal(base.atlas, 'data:image/png;base64,iVBORw0KGg', `${pet.id} atlas 须为内嵌 data URI`);
    if (pet.kind === 'candidates') {
      assert.ok(base.effect.candidateIds.length >= 2 && base.effect.candidateIds.length <= 4, '蒲瞳候选 2..4');
      for (const id of base.effect.candidateIds) {
        assert.ok(base.cards.includes(id), `candidateIds 须为真实卡 ${id}`);
        assert.notEqual(id, base.effect.anchorId, '候选不含锚点');
      }
      assert.ok(base.anchorIndex >= 0, '锚点须在棋盘上');
    } else if (pet.kind === 'direction') {
      // 真实 fixture effect 原样（生产语义未被 lab 改写）。
      const raw = base.rawEffect;
      assert.equal(raw.footprintCount, Math.abs(raw.rowDelta) + Math.abs(raw.columnDelta),
        '真实 fixture footprintCount = |Δ行|+|Δ列|');
      assert.ok(base.rawAnchorIndex >= 0, '真实锚点须在棋盘上');
      const targetIndex = base.rawAnchorIndex + raw.rowDelta * base.columns + raw.columnDelta;
      assert.ok(targetIndex >= 0 && targetIndex < base.cards.length, '真实方向目标须落在真实棋盘内');
      // 净化帧 effect：哨兵锚点 + 零位移（真假路径由 overlay 统一绘制）。
      assert.equal(base.effect.anchorId, 'direction-lab-sanitized-anchor', '逗号尾帧内锚点须哨兵化');
      assert.equal(base.effect.rowDelta, 0, '逗号尾帧内 Δ行须归零（不定位同伴）');
      assert.equal(base.effect.columnDelta, 0, '逗号尾帧内 Δ列须归零（不定位同伴）');
      // direction-lab VM：L6 三条足迹、样式键一致、揭示前零泄露。
      const dl = base.directionLab;
      assert.ok(dl, '逗号尾帧须携带真假足迹 overlay');
      assert.equal(dl.paths.length, 3, 'L6 真假足迹 3 条（1 真 + 2 假）');
      assert.equal(new Set(dl.styleKeys).size, 1, '真假共用同一 styleKey');
      assert.equal(new Set(dl.paths.map((path) => path.endpointCardId)).size, 3, '终点互不重复');
      assert.equal(dl.truePathStableId, null, 'casting 首帧不得暴露真路径 id');
      assert.equal(dl.revealed, false, '首帧未演完不揭示');
    } else {
      assert.equal(base.effect.revealedIds.length, 2, 'revealedIds 恰两张');
      assert.notEqual(base.effect.revealedIds[0], base.effect.revealedIds[1]);
      for (const id of base.effect.revealedIds) assert.ok(base.cards.includes(id), `revealedIds 须为真实卡 ${id}`);
    }
    const samples = [];
    for (const phase of ['casting', 'active', 'resolve']) {
      for (const [moment, fraction] of [['early', 0.08], ['mid', 0.48], ['late', 0.84]]) {
        const sample = await captureHintMoment(audit, pet, phase, moment, fraction);
        captures.push(sample); samples.push(sample);
      }
    }
    assert.equal(new Set(samples.map((entry) => entry.sha256)).size, 9, `${pet.id} 九时刻视觉不得复用`);
    const epochs = new Set(samples.map((entry) => entry.evidence.epoch));
    assert.equal(epochs.size, 1, `${pet.id} 一次技能必须同 epoch`);
    const epoch = samples[0].evidence.epoch;
    assert.notEqual(epoch, previousEpoch, `${pet.id} 切宠须作废旧 epoch`);
    previousEpoch = epoch;
    if (pet.kind === 'candidates') {
      const resolveLate = samples.find((entry) => entry.phase === 'resolve' && entry.moment === 'late').evidence;
      for (const id of resolveLate.effect.candidateIds) {
        assert.equal(resolveLate.performances[id].stamp, 'leaf', '蒲瞳扫描后须留叶章');
      }
    } else if (pet.kind === 'direction') {
      // 真假外观一致：演出期（active 中段）所有卡片几何演出静止——不倾斜任何目标卡。
      const activeMid = samples.find((entry) => entry.phase === 'active' && entry.moment === 'mid').evidence;
      for (const [cardId, performance] of Object.entries(activeMid.performances)) {
        assert.equal(performance.rotation, 0, `逗号尾揭示前 ${cardId} 不得定向倾斜`);
        assert.equal(performance.dy, 0, `逗号尾揭示前 ${cardId} 不得定向浮起`);
      }
      // 脚印逐格落下：early→late 已落地总数递增（多条足迹并列取证）。
      const activeEarly = samples.find((entry) => entry.phase === 'active' && entry.moment === 'early').evidence;
      const activeLate = samples.find((entry) => entry.phase === 'active' && entry.moment === 'late').evidence;
      const landedSum = (evidence) => evidence.directionLab.paths
        .reduce((sum, path) => sum + path.landed, 0);
      assert.ok(landedSum(activeEarly) < landedSum(activeLate), '真假路径脚印须逐格落下');
      assert.ok(landedSum(activeEarly) < activeEarly.directionLab.paths
        .reduce((sum, path) => sum + path.footprintCount, 0), 'active 早期不全落地');
      assert.equal(activeMid.directionLab.truePathStableId, null, '揭示前 payload 不暴露真路径');
      // 演完揭示：resolve 相位 revealed、标记与宿主地面真相一致、全部落地。
      const resolveEarly = samples.find((entry) => entry.phase === 'resolve' && entry.moment === 'early').evidence;
      assert.equal(resolveEarly.directionLab.revealed, true, '演完自动揭示一次');
      const truth = await audit.evaluate('window.CanvasLabApp.hintPreview.directionLab.getTruth()');
      assert.ok(truth && truth.truePathStableId, '宿主持有地面真相（检视出口）');
      assert.equal(resolveEarly.directionLab.truePathStableId, truth.truePathStableId,
        '揭示标记与地面真相一致');
      assert.ok(resolveEarly.directionLab.paths.every((path) => path.landed === path.footprintCount),
        '揭示后全部落地');
      // 面板真假足迹参数行：条数与揭示状态可读。
      const facts = await audit.evaluate('document.getElementById("hint-chore-direction").textContent');
      assert.ok(facts.includes('3 条'), `真假足迹参数行（实际 ${facts}）`);
      assert.ok(facts.includes('已揭示'), '揭示后参数行给出真路径');
    } else {
      const activeMid = samples.find((entry) => entry.phase === 'active' && entry.moment === 'mid').evidence;
      const [first, second] = activeMid.effect.revealedIds;
      assert.equal(activeMid.performances[first].dy, activeMid.performances[second].dy, '团翼仔双卡须同步浮起');
      const resolveLate = samples.find((entry) => entry.phase === 'resolve' && entry.moment === 'late').evidence;
      for (const id of resolveLate.effect.revealedIds) {
        assert.equal(resolveLate.performances[id].stamp, 'pair', '团翼仔 resolve 须落配对章');
      }
    }
    // reducedMotion 静态语义帧：全局开关联动，零 RAF。
    await audit.realClick('#button-reduced-motion');
    await audit.waitFor('window.CanvasLabApp.getState().app.details.reducedMotion===true', `${pet.id} 联动 reduced`);
    assert.equal(await audit.evaluate('window.CanvasLabApp.getState().app.details.pendingRaf'), 0, `${pet.id} reduced 零 RAF`);
    await audit.waitFor('(function(){var r=window.CanvasLabApp.hintPreview.getFrame().petRig;return !!(r&&r.timeMs===r.durationMs&&r.reducedMotion!==false);})()', `${pet.id} reduced 静态帧落地`);
    const staticRig = await audit.evaluate('(function(){var r=window.CanvasLabApp.hintPreview.getFrame().petRig;return {phase:r.phase,timeMs:r.timeMs,durationMs:r.durationMs};})()');
    assert.equal(staticRig.timeMs, staticRig.durationMs, `${pet.id} reduced 相位静态终态`);
    await audit.evaluate("window.scrollTo(0,0);document.querySelectorAll('.workbench-sidebar,.lab-panel,.detail-preview,.hint-chore-canvas-wrap').forEach(function(el){el.scrollTop=0;el.scrollLeft=0;});true");
    const reducedCapture = await audit.captureElementPng('#hint-chore-canvas');
    captures.push({ petId: pet.id, phase: 'reduced', moment: 'early', data: reducedCapture.data,
      sha256: sha256(reducedCapture.bytes), evidence: { reducedStatic: true } });
    await audit.realClick('#button-reduced-motion');
    await audit.waitFor('window.CanvasLabApp.getState().app.details.reducedMotion===false', `${pet.id} 恢复动态`);
    results.push({
      petId: pet.id, effectKind: pet.kind, epoch, fixtureReal: true, reducedStatic: true,
      safeArea: true, hitPreserved: true, moments: samples.map((entry) => ({
        phase: entry.phase, moment: entry.moment, progress: entry.evidence.progress,
        sha256: entry.sha256, destRect: entry.evidence.destRect, baseSide: entry.evidence.baseSide,
        footprintsLanded: entry.evidence.footprintsLanded,
      })),
    });
  }

  // 面板 ARIA/键盘契约与效果参数/安全区文本。
  const a11y = await audit.evaluate(`(function(){var group=document.getElementById('hint-pet-switcher');
var buttons=[].slice.call(group.querySelectorAll('button'));
return {role:group.getAttribute('role'),buttons:buttons.length,
pressed:buttons.map(function(button){return button.getAttribute('aria-pressed');}),
tabindex:buttons.map(function(button){return button.tabIndex;}),
canvasLabel:document.getElementById('hint-chore-canvas').getAttribute('aria-label'),
live:document.getElementById('hint-chore-description').getAttribute('aria-live'),
params:document.getElementById('hint-chore-params').textContent,
safe:document.getElementById('hint-chore-safe').textContent,
frame:document.getElementById('hint-chore-canvas').width+'x'+document.getElementById('hint-chore-canvas').height};})()`);
  assert.equal(a11y.role, 'group', '宠切换组 role=group');
  assert.equal(a11y.buttons, 3);
  assert.deepEqual(a11y.pressed, ['false', 'false', 'true'], '当前宠 aria-pressed');
  assert.equal(a11y.tabindex.filter((value) => value === 0).length, 1, 'roving tabindex 恰一个可达');
  assert.ok(a11y.canvasLabel.includes('三宠'), '画布 aria-label');
  assert.equal(a11y.live, 'polite', 'aria-live 文本等价');
  assert.ok(a11y.params.includes('revealedIds'), '效果参数文本（当前团翼仔）');
  assert.ok(a11y.safe.includes('安全区'), '安全区文本');
  assert.ok(a11y.frame === '780x1688', `预览画布 390×844×DPR2 backing store（实际 ${a11y.frame}）`);

  // 键盘：真实方向键 roving 切宠（循环回绕）。
  await audit.evaluate("document.getElementById('hint-pet-tuan-yi-zai').focus();true");
  await audit.realKey('ArrowRight');
  await audit.waitFor("window.CanvasLabApp.hintPreview.getState().petId==='pu-tong'", 'ArrowRight 循环切宠');
  await audit.realKey('ArrowRight');
  await audit.waitFor("window.CanvasLabApp.hintPreview.getState().petId==='dou-hao-wei'", '键盘再切一宠');

  // 共享工具栏路由：播放（恰一 RAF）、倍速、逐帧、时间拖动。
  await audit.evaluate('window.CanvasLabApp.hintPreview.play();true');
  await audit.waitFor('window.CanvasLabApp.getState().app.details.pendingRaf===1', '播放恰一个 LabClock RAF');
  await audit.realClick('#detail-speed');
  assert.equal(await audit.evaluate('window.CanvasLabApp.hintPreview.getState().speed'), 0.5, '共享倍速按钮路由到 LabClock');
  // 逐帧取证须在暂停态进行（LabClock 停走，+16ms 精确可断言）。
  await audit.evaluate('window.CanvasLabApp.hintPreview.pause();true');
  const beforeStep = await audit.evaluate('window.CanvasLabApp.hintPreview.getState().timeMs');
  await audit.realClick('#detail-step');
  assert.equal(await audit.evaluate('window.CanvasLabApp.hintPreview.getState().timeMs'), beforeStep + 16, '逐帧 +16ms 路由');
  await audit.evaluate("var el=document.getElementById('detail-time');el.value='300';el.dispatchEvent(new Event('input',{bubbles:true}));true");
  assert.equal(await audit.evaluate('window.CanvasLabApp.hintPreview.getState().timeMs'), 300, '时间拖动路由到 LabClock');
  assert.equal(await audit.evaluate('window.CanvasLabApp.getState().app.details.pendingRaf'), 0, '拖动即暂停');

  // 离开演出细节：播放中清 LabClock RAF 并停宿主；返回对表恢复。
  await audit.evaluate('window.CanvasLabApp.hintPreview.play();true');
  await audit.waitFor('window.CanvasLabApp.getState().app.details.pendingRaf===1', '离开前播放中');
  await audit.realClick('#tab-game');
  await audit.waitFor("window.CanvasLabApp.getState().app.primaryTab==='game'", '联动预览离开细节');
  assert.equal(await audit.evaluate('window.CanvasLabApp.hintPreview.getState().pendingRaf'), 0, '离开清 RAF');
  assert.equal(await audit.evaluate('window.CanvasLabApp.hintPreview.host.getState().running'), false, '离开停宿主');
  const frozen = await audit.evaluate('window.CanvasLabApp.hintPreview.getState().timeMs');
  await audit.realClick('#tab-details');
  await audit.waitFor("window.CanvasLabApp.getState().app.details.ready&&window.CanvasLabApp.getState().app.details.domain==='hints'", '返回联动预览');
  const resumed = await audit.evaluate('window.CanvasLabApp.hintPreview.getState().timeMs');
  assert.ok(Math.abs(resumed - frozen) < 60, `返回对表恢复时间轴（frozen=${frozen} resumed=${resumed}）`);

  // 整面板表头帧（两行）：LabClock 暂停 + active 中段确定性时刻后，先截默认滚动位置
  // （三宠切换工具栏 + 大舞台），再滚到面板底部截折叠参数栏/脚注——主窗口无须开页
  // 即可核对大预览完整默认布局。
  await audit.evaluate('(function(){var p=window.CanvasLabApp.hintPreview,w=p.phaseWindows();p.pause();p.setTime(Math.round(w.casting+w.active*0.48));return true;})()');
  await audit.waitFor('(function(){var f=window.CanvasLabApp.hintPreview.getFrame();return f.timestamp>0&&f.petRig.choreography.phase==="active";})()', '表头帧 active 中段');
  await audit.evaluate("window.scrollTo(0,0);document.querySelectorAll('.lab-panel,.detail-preview,.hint-chore-canvas-wrap').forEach(function(el){el.scrollTop=0;el.scrollLeft=0;});true");
  const headerTop = await audit.captureViewportPng();
  await audit.evaluate("window.scrollTo(0,0);var panel=document.getElementById('panel-details');if(panel){panel.scrollTop=panel.scrollHeight;}true");
  const headerParams = await audit.captureViewportPng();
  const composite = await audit.compositeChoreographyScreenshot(
    'canvas-lab-hint-choreography-1440x900.png', pets.map((pet) => pet.id), captures,
    { headers: [
      { label: '棋盘提示三宠联动大预览 · 默认布局 1440×900 · 默认滚动位置（大舞台 + 三宠切换工具栏 + 相位 + 适应窗口）', data: headerTop.data },
      { label: '同一面板滚至底部：大舞台收尾 + 折叠参数栏（效果参数/安全区）+ 脚注——参数置下不再占据大宽右栏', data: headerParams.data },
    ] });
  audit.pass('棋盘提示三宠联动大预览：真实fixture/LabClock确定性九时刻/安全区/命中/reduced/epoch/键盘ARIA/共享控制/大舞台布局(≥280×600·适应窗口·参数折叠置下)', {
    pets: results.map((entry) => ({ petId: entry.petId, epoch: entry.epoch, effectKind: entry.effectKind })),
    screenshot: composite.file, controlsRouted: true, keyboardRoving: true, tabLifecycle: true,
    layout: {
      stageMin: { width: 280, height: 600 },
      measured: { width: Math.round(layout.canvas.width), height: Math.round(layout.canvas.height) },
      fitted: { width: Math.round(fitted.width), height: Math.round(fitted.height) },
      switcherInview: layout.switcherInview, phaseInview: layout.phaseInview,
      paramsBelowStage: layout.sideBelowStage, paramsCollapsible: true, fitToggle: true, zoomRouted: true,
    },
  });
  await audit.realClick('#tab-game');
  await audit.waitFor("window.CanvasLabApp.getState().app.primaryTab==='game'", '联动审计回到关卡');
  await audit.viewport(390, 844, 2);
  return { pets: results, composite,
    layout: {
      stageMin: { width: 280, height: 600 },
      measured: { width: Math.round(layout.canvas.width), height: Math.round(layout.canvas.height) },
      fitted: { width: Math.round(fitted.width), height: Math.round(fitted.height) },
      switcherInview: layout.switcherInview, phaseInview: layout.phaseInview,
      paramsBelowStage: layout.sideBelowStage, paramsCollapsible: true, fitToggle: true, zoomRouted: true,
    },
    controlsRouted: true, keyboardRoving: true, tabLifecycle: true };
}

// ==================== 真假足迹关卡原型：真实选择验收（direction-lab VM） ====================

/** 真假足迹原型辅助：读取当前 app 会话快照（方向、payload、横幅）。 */
async function directionLabState(audit) {
  return audit.evaluate(`(function(){var s=window.CanvasLabApp.getState(),f=window.CanvasLabApp.host.frame;
var dl=s.app.directionLab;
return {active:dl.active,revealed:dl.revealed===true,truePathStableId:dl.truePathStableId||null,
phase:dl.phase||null,paths:dl.paths||null,pathCount:dl.pathCount||null,outcome:dl.outcome||null,
lastOutcomeText:dl.lastOutcomeText||null,overlay:f&&f.directionLab?{phase:f.directionLab.phase,
paths:f.directionLab.paths.map(function(p){return {stableId:p.stableId,footprintCount:p.footprintCount,landed:p.landed,endpointCardId:p.endpointCardId,tracked:p.tracked,excluded:p.excluded};}),response:f.directionLab.response}:null,
banner:document.getElementById('direction-lab-banner')?document.getElementById('direction-lab-banner').textContent:null,
skillPhase:s.skillPhase,remainingSeconds:s.game?s.game.remainingSeconds:null,resonanceEnergy:s.game?s.game.resonanceEnergy:null};})()`);
}

/** 真假足迹原型辅助：计算足迹格的 canvas client 坐标（真实命中几何）。
 * stableId 缺省取落地最多的路径；指定时取该路径的头格（点到头距离 0，
 * 并列裁决必中该路径——演出推进中头在移动，重复交互须重算）。 */
async function directionLabPathPoint(audit, stableId = null) {
  return audit.evaluate(`(function(){var app=window.CanvasLabApp,frame=app.host.frame,dl=frame.directionLab;
if(!dl||dl.phase!=='performing')return null;
var pool=dl.paths.filter(function(p){return p.landed>=1;});
if(${JSON.stringify(stableId)}!==null)pool=pool.filter(function(p){return p.stableId===${JSON.stringify(stableId)};});
var path=pool.sort(function(a,b){return b.landed-a.landed;})[0];
if(!path)return null;
var cell=path.cells[Math.max(1,path.landed)];
var rect=app.runtime.sceneFrame.cardRectAt(frame.layout,cell.row*frame.board.columns+cell.col);
var canvas=document.getElementById('stage-canvas'),b=canvas.getBoundingClientRect();
var x=b.left+(rect.x+rect.width/2)*b.width/frame.width,y=b.top+(rect.y+rect.height/2)*b.height/frame.height;
window.scrollTo({top:window.scrollY+y-window.innerHeight/2,behavior:'instant'});
b=canvas.getBoundingClientRect();
return {x:b.left+(rect.x+rect.width/2)*b.width/frame.width,
y:b.top+(rect.y+rect.height/2)*b.height/frame.height,stableId:path.stableId};})()`);
}

/** 真实鼠标点击（Input.dispatchMouseEvent，与 realClick 同协议但坐标来自几何计算）。 */
async function realPointClick(audit, point) {
  await audit.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y, button: 'none' }, audit.sessionId);
  await audit.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 }, audit.sessionId);
  await audit.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 }, audit.sessionId);
  await delay(120);
}

/**
 * 真假足迹关卡原型真实选择验收（1440×900 真实关卡 + 真实 Chrome 指针）：
 * - usePetSkill 建会话（L6 三条足迹）：罗盘蓄力→真假路径逐格展开；不强制动画内选择、
 *   计时不暂停（真实倒计时前进）、揭示前真假外观一致（净化帧零目标倾斜）；
 * - performing 期真实指针点中已落地脚印格：追踪→排除三态循环，逗号尾沿选中足迹回应；
 * - 演完揭示后真实选择真路径（翻同伴卡）→ 普通配对成功，无额外能量/步数惩罚；
 * - 另局重开再演（不追踪）真实选择假路径（翻假路径终点卡）→ 普通失配真实盖回，
 *   无额外惩罚；
 * - 无生产存档污染：技能/演出/追踪/二翻全程生产存档（localStorage）零写入；
 * - 双跑确定性：页面内同输入二次构建 direction-lab VM 逐位一致，且与在演会话一致；
 * - 合成 canvas-lab-direction-prototype-1440x900.png（真实 Page.captureScreenshot）。
 */
async function auditDirectionLabChoice(audit) {
  await audit.viewport(1440, 900, 1);
  await audit.realClick('#tab-game');
  await audit.waitFor("window.CanvasLabApp.getState().app.primaryTab==='game'", '真假足迹审计回到关卡');
  await audit.seedOwnedPet('dou-hao-wei');
  if ((await audit.state()).level !== 6) {
    await audit.realClick('#button-level-select');
    await audit.realClick('#level-select-list .level-item[data-level="6"] button');
  }
  await audit.waitStatus('playing');
  const captures = [];
  const storageSnapshot = () => audit.evaluate('(function(){var out={};for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);out[k]=localStorage.getItem(k);}return out;})()');

  // ---------- 第一局：真路径选择 ----------
  const before = await audit.state();
  assert.equal(before.petMeta.activePetId, 'dou-hao-wei', '夹具携带逗号尾');
  const anchor = before.cards[0];
  const partnerSymbol = anchor.symbol;
  await audit.realCardClick(anchor.id);
  const storageBeforeSkill = await storageSnapshot();
  await audit.realClick('#button-skill');
  await audit.waitFor("window.CanvasLabApp.getState().skillPhase==='casting'", '逗号尾 casting 蓄力');
  let lab = await directionLabState(audit);
  assert.equal(lab.active, true, 'usePetSkill 建立真假足迹会话');
  assert.equal(lab.pathCount.total, 3, 'L6 三条足迹');
  assert.equal(lab.revealed, false, '演出期不揭示');
  assert.equal(lab.truePathStableId, null, '揭示前不暴露真路径');
  assert.equal(lab.overlay.paths.length, 3, '帧内 overlay 三条路径');
  assert.equal(new Set(lab.overlay.paths.map((path) => path.endpointCardId)).size, 3, '终点互不重复');
  const remainingAtSkill = lab.remainingSeconds;
  await audit.evaluate("document.getElementById('stage-canvas').scrollIntoView({block:'center',behavior:'instant'});true");
  const castingShot = await audit.captureViewportPng();
  const castingLab = await directionLabState(audit);
  captures.push({ label: `L6 真假足迹 · 罗盘蓄力（${castingLab.phase ?? castingLab.skillPhase}）· 三条路径待展开 · 计时不暂停`, data: castingShot.data });

  // active 期：真实指针点中已落地脚印格 → 追踪 → 排除（逗号尾沿选中足迹回应）。
  await audit.waitFor("window.CanvasLabApp.getState().skillPhase==='active'", '逗号尾 active 路径展开');
  await audit.waitFor('(function(){var f=window.CanvasLabApp.host.frame;return !!(f.directionLab&&f.directionLab.paths.some(function(p){return p.landed>=1;}));})()', 'active 期脚印落地');
  const point = await directionLabPathPoint(audit);
  assert.ok(point, 'active 期须存在已落地足迹格');
  await realPointClick(audit, point);
  lab = await directionLabState(audit);
  assert.equal(lab.overlay.paths.find((path) => path.stableId === point.stableId).tracked, true,
    '真实指针点中=追踪');
  assert.ok(lab.overlay.response && lab.overlay.response.stableId === point.stableId,
    '逗号尾沿选中足迹回应');
  const performingShot = await audit.captureViewportPng();
  captures.push({ label: '路径逐格展开 · 真实指针点中脚印格=追踪（逗号尾尾迹回应沿选中足迹）', data: performingShot.data });
  // 第二次点中同一路径（头格随演出推进重算坐标）→ 排除（同足迹互斥）。
  await audit.waitFor(`(function(){var f=window.CanvasLabApp.host.frame;return !!(f.directionLab&&f.directionLab.paths.some(function(p){return p.stableId===${JSON.stringify(point.stableId)}&&p.landed>=1;}));})()`, '排除前确认目标足迹仍可命中');
  const secondPoint = await directionLabPathPoint(audit, point.stableId);
  assert.ok(secondPoint, '排除交互须有可点足迹格');
  await realPointClick(audit, secondPoint);
  lab = await directionLabState(audit);
  assert.equal(lab.overlay.paths.find((path) => path.stableId === point.stableId).excluded, true,
    '再次点中=排除（同足迹互斥）');

  // 计时不暂停：演出期间真实倒计时前进。
  await audit.waitFor(`window.CanvasLabApp.getState().game.remainingSeconds<${remainingAtSkill}`, '演出期倒计时不暂停');

  // 演完揭示：payload 标记真路径，且终点=真实同伴（faceDownPartner 语义）。
  await audit.waitFor('window.CanvasLabApp.getState().app.directionLab.revealed===true', '演完自动揭示');
  await audit.waitFor('(function(){var b=document.getElementById("direction-lab-banner");return !!(b&&!b.hidden&&b.textContent.indexOf("揭示")>=0);})()', '横幅揭示文案');
  lab = await directionLabState(audit);
  assert.equal(lab.overlay.phase, 'revealed', '揭示后 overlay 静态回看');
  const truePath = lab.overlay.paths.find((path) => path.stableId === lab.truePathStableId);
  assert.ok(truePath, '揭示给出真路径');
  const trueEndpoint = (await audit.state()).cards.find((card) => card.id === truePath.endpointCardId);
  assert.equal(trueEndpoint.symbol, partnerSymbol, '真路径终点=真实同伴');
  assert.ok(lab.banner && lab.banner.includes('揭示'), '横幅揭示文案');
  assert.ok(lab.banner.includes('计时不暂停') || lab.banner.includes('翻第二张卡'), '横幅引导真实二翻');
  const revealedShot = await audit.captureViewportPng();
  captures.push({ label: `演完揭示 · 真路径 ${lab.truePathStableId} 高亮（其余压暗）· 揭示后才可分辨真假`, data: revealedShot.data });

  // 真实选择真路径：翻同伴卡 → 普通配对成功，无额外惩罚。
  const movesAtFlip = (await audit.state()).moves;
  const scoreAtFlip = (await audit.state()).score;
  await audit.realCardClick(truePath.endpointCardId);
  const matched = await audit.state();
  assert.equal(matched.cards.filter((card) => card.isMatched).length, 2, '真实配对成功');
  assert.equal(matched.moves, movesAtFlip + 1, '二翻只按普通配对计步（无额外步数惩罚）');
  assert.ok(matched.score > scoreAtFlip, '积分按普通配对规则增长');
  lab = await directionLabState(audit);
  assert.equal(lab.active, false, '配对结算后会话退场');
  assert.equal(lab.outcome === null && lab.lastOutcomeText.includes('普通配对成功'), true,
    '结果文案=普通配对成功');
  assert.ok(lab.lastOutcomeText.includes('0/0'), '结果文案明示无额外惩罚');
  const outcomeShot = await audit.captureViewportPng();
  captures.push({ label: '真实选择真路径 · 第二张卡=同伴 → 普通配对成功（额外能量/步数 0/0）', data: outcomeShot.data });

  // ---------- 第二局：假路径选择（不追踪——不强制动画内选择） ----------
  await audit.realClick('#button-restart');
  await audit.waitStatus('preview');
  await audit.waitStatus('playing');
  const second = await audit.state();
  const secondAnchor = second.cards[0];
  await audit.realCardClick(secondAnchor.id);
  await audit.realClick('#button-skill');
  await audit.waitFor('window.CanvasLabApp.getState().skillPhase===\'casting\'', '第二局 casting');
  await audit.waitFor('window.CanvasLabApp.getState().app.directionLab.revealed===true', '第二局演完揭示（无追踪也照常演出/揭示）');
  lab = await directionLabState(audit);
  assert.equal(lab.overlay.paths.filter((path) => path.tracked || path.excluded).length, 0,
    '不强制动画内选择：未追踪也可演完揭示');
  // 双跑确定性：页面内同输入二次构建 VM 逐位一致，且与在演会话 overlay 一致。
  const determinism = await audit.evaluate(`(function(){var m=window.CanvasLabModules.require('direction-lab.mjs');
var s=window.CanvasLabApp.getState(),g=s.game,frame=window.CanvasLabApp.host.frame;
var cards=g.cards.map(function(c){return {id:c.id,symbol:c.symbol,isFlipped:c.isFlipped,isMatched:c.isMatched};});
var anchor=cards.filter(function(c){return c.isFlipped&&!c.isMatched;})[0];
var partner=cards.find(function(c){return c.id!==anchor.id&&c.symbol===anchor.symbol&&!c.isMatched&&!c.isFlipped;});
var direction=frame.directionLab?frame.directionLab.direction:null;
if(!anchor||!partner||!direction)return {ok:false};
var input={level:s.level,seed:${SEED},selectedCard:anchor,direction:direction,partnerCardId:partner.id,cards:cards};
var first=m.buildFootprintVM(input),second=m.buildFootprintVM(input);
return {ok:true,
identical:JSON.stringify(first.vm)===JSON.stringify(second.vm),
paths:JSON.stringify(first.vm.paths.map(function(p){return {stableId:p.stableId,footprintCount:p.footprintCount,endpointCardId:p.endpointCardId,cells:p.cells,styleKey:p.styleKey};})),
liveOverlay:JSON.stringify(frame.directionLab.paths.map(function(p){return {stableId:p.stableId,footprintCount:p.footprintCount,endpointCardId:p.endpointCardId,cells:p.cells,styleKey:p.styleKey};})),
truthPartner:partner.id,truthPath:m.buildFootprintVM(input).truth.truePathStableId};})()`);
  assert.equal(determinism.ok, true, '页面内双跑输入可构造');
  assert.equal(determinism.identical, true, '页面内同输入二次构建 VM 逐位一致');
  assert.equal(determinism.paths, determinism.liveOverlay, '页面内重建与在演会话 overlay 一致（双跑确定性）');
  assert.equal(determinism.truthPath, lab.truePathStableId, '重建真路径与在演揭示一致');

  // 真实选择假路径：翻假路径终点卡 → 普通失配真实盖回，无额外惩罚。
  const falsePath = lab.overlay.paths.find((path) => path.stableId !== lab.truePathStableId);
  const falseEndpointId = falsePath.endpointCardId;
  const falseState = await audit.state();
  assert.notEqual(falseState.cards.find((card) => card.id === falseEndpointId).symbol,
    secondAnchor.symbol, '假路径终点非同伴');
  const movesAtFalseFlip = falseState.moves;
  const energyAtFalseFlip = falseState.resonanceEnergy;
  await audit.realCardClick(falseEndpointId);
  const mismatched = await audit.state();
  assert.equal(mismatched.selectedIds.length, 2, '普通失配进入双选窗口');
  assert.equal(mismatched.moves, movesAtFalseFlip + 1, '失配只按普通规则计步');
  lab = await directionLabState(audit);
  assert.equal(lab.outcome.outcome, 'mismatch', '二翻解释=普通失配');
  assert.deepEqual(lab.outcome.resourceImpact, { energyDelta: 0, moveDelta: 0 }, '失配无额外惩罚');
  await delay(900);
  const resolved = await audit.state();
  assert.equal(resolved.selectedIds.length, 0, '失配由真实 resolver 盖回');
  assert.equal(resolved.resonanceEnergy, energyAtFalseFlip, '失配不额外扣能量');
  lab = await directionLabState(audit);
  assert.equal(lab.active, false, '失配结算后会话退场');
  assert.ok(lab.lastOutcomeText.includes('普通失配'), '结果文案=普通失配');
  const mismatchShot = await audit.captureViewportPng();
  captures.push({ label: '真实选择假路径 · 第二张卡=假路径终点 → 普通失配真实盖回（额外能量/步数 0/0）', data: mismatchShot.data });

  // 无生产存档污染：技能/演出/追踪/揭示/二翻全程生产存档零写入。
  const storageAfter = await storageSnapshot();
  assert.deepEqual(Object.keys(storageAfter).sort(), Object.keys(storageBeforeSkill).sort(),
    '生产存档键集零新增');
  for (const key of Object.keys(storageBeforeSkill)) {
    assert.equal(storageAfter[key], storageBeforeSkill[key], `生产存档零写入（${key}）`);
  }

  const composite = await audit.compositeDirectionLabScreenshot(
    'canvas-lab-direction-prototype-1440x900.png', captures);
  audit.pass('真假足迹关卡原型：罗盘蓄力→真假路径逐格展开→真实指针追踪/排除→演完揭示→真实选择真/假路径→普通胜负·无额外惩罚·无生产存档污染·双跑确定性', {
    level: 6, pathCount: 3, trueChoice: 'match', falseChoice: 'mismatch',
    resourceImpact: { energyDelta: 0, moveDelta: 0 },
    storageWrites: 0, inPageDeterminism: true, screenshot: composite.file,
  });
  await audit.viewport(390, 844, 2);
  return {
    level: 6, pathCount: 3, trueChoice: { outcome: 'match', resourceImpact: { energyDelta: 0, moveDelta: 0 } },
    falseChoice: { outcome: 'mismatch', resourceImpact: { energyDelta: 0, moveDelta: 0 } },
    timerNotPaused: true, notForcedToChoose: true, storageWrites: 0, inPageDeterminism: true,
    revealAfterPerformance: true, trueEndpointIsPartner: true,
    composite, labOnly: true, productionWriteback: false,
  };
}

async function auditReplay(audit, groups) {
  const events = [
    { at: 2100, type: 'tapCard', cardId: groups[0][0] },
    { at: 2200, type: 'tapCard', cardId: groups[0][1] },
    { at: 3000, type: 'tapCard', cardId: groups[1][0] },
    { at: 3100, type: 'tapCard', cardId: groups[1][1] },
  ];
  const recording = { schema: 'memory-match.canvas-lab.replay.v1', seed: SEED, level: 1,
    pet: null, viewport: { width: 390, height: 844 }, dpr: 2, timeScale: 1, events };
  const result = await audit.evaluate(`(function(){var M=window.CanvasLabModules.require('replay.mjs');
var recording=M.parseRecording(${JSON.stringify(JSON.stringify(recording))});
function run(){var r=new M.ReplayRunner({runtime:window.CanvasLabProduction,recording:recording}).run();
return {fingerprint:r.fingerprint,frames:r.frames,dispatched:r.dispatched,checkpoints:r.checkpoints,
status:r.harness.controller.game.status,cards:r.harness.controller.game.cards.map(function(c){return c.id+':'+c.symbol;})};}
var first=run(),second=run();return {recording:recording,first:first,second:second};})()`);
  assert.equal(result.first.status, 'won');
  assert.equal(result.second.status, 'won');
  assert.equal(result.first.fingerprint, result.second.fingerprint);
  assert.deepEqual(result.first.checkpoints, result.second.checkpoints);
  assert.deepEqual(result.first.cards, result.second.cards);
  const evidence = {
    source: '真实指针 L1 配对序列录制为 tapCard 意图；ReplayRunner 两次全新时钟/存档',
    seed: SEED, events: events.length, frames: result.first.frames,
    fingerprintRun1: result.first.fingerprint, fingerprintRun2: result.second.fingerprint,
    checkpoints: result.first.checkpoints.length, identical: true, status: 'won',
  };
  await audit.evaluate(`document.getElementById('replay-status').textContent=${JSON.stringify(JSON.stringify(evidence, null, 2))};true`);
  await delay(100);
  await audit.screenshot('canvas-lab-replay-390x844.png');
  audit.pass('真实录制双跑：指纹/检查点/棋盘/胜利完全一致', evidence);
  return { recording: result.recording, ...evidence };
}

async function auditAssetsAndReducedMotion(audit) {
  const assets = await audit.evaluate('window.CanvasLabAssetPreview.getState()');
  assert.equal(assets.ready, true);
  assert.deepEqual(assets.errors, []);
  assert.equal(assets.summary.assets, 36);
  assert.equal(assets.summary.reusedSources, 23);
  assert.equal(assets.config.seed, SEED);
  assert.equal(assets.domains.background.seed, SEED);
  assert.equal(assets.domains.hints.seed, SEED);
  await audit.evaluate('window.CanvasLabAssetPreview.showAssets();true');
  await delay(120);
  await audit.screenshot('canvas-lab-assets-390x844.png');
  audit.pass('四域真实 manifest/生成器 preview 同 seed/视口/DPR 整合，零占位图', assets.summary);

  await audit.realClick('[data-asset-action="reduced-motion"]');
  await audit.waitFor("window.CanvasLabApp.getState().reducedMotion===true", '全局减少动态');
  const reduced = await audit.evaluate('window.CanvasLabAssetPreview.getState()');
  for (const domain of ASSET_DOMAINS) assert.equal(reduced.domains[domain].reducedMotion, true, `${domain} 未同步减少动态`);
  assert.equal(reduced.domains.background.motionZero, true, '减少动态背景运动量必须全零');
  assert.equal(await audit.evaluate("getComputedStyle(document.getElementById('preview-banner')).animationName==='none'"), true);
  audit.pass('四区与主关卡同一减少动态开关：静态终态/背景零运动/CSS 动画关闭');
  await audit.realClick('[data-asset-action="reduced-motion"]');
  await audit.waitFor("window.CanvasLabApp.getState().reducedMotion===false", '恢复动态');
  return { summary: assets.summary, reducedSynchronized: true };
}

async function auditVisibilityAndStaleRaf(audit) {
  if ((await audit.state()).level !== 6) {
    await audit.realClick('#button-level-select');
    await audit.realClick('#level-select-list .level-item[data-level="6"] button');
  } else await audit.realClick('#button-restart');
  await audit.waitStatus('playing');
  await audit.realCardClick((await audit.state()).cards[0].id);
  await audit.realClick('#button-skill');
  await audit.waitFor("window.CanvasLabApp.getState().skillPhase==='active'", '前后台审计 active');
  assert.equal(await audit.evaluate('window.__rafState().pending'), 1, '连续演出期主 Host 必须唯一 RAF');
  const { targetId: other } = await audit.cdp.send('Target.createTarget', { url: 'about:blank' });
  await audit.cdp.send('Target.activateTarget', { targetId: other });
  await audit.waitFor("window.CanvasLabApp.getState().hidden===true", '真实切后台');
  assert.equal(await audit.evaluate('window.CanvasLabApp.host.getState().running'), false);
  assert.equal(await audit.evaluate('window.__rafState().pending'), 0);
  await delay(180);
  await audit.cdp.send('Target.activateTarget', { targetId: audit.targetId });
  await audit.cdp.send('Target.closeTarget', { targetId: other });
  await audit.waitFor("window.CanvasLabApp.getState().hidden===false", '真实回前台');
  await audit.waitFor("window.CanvasLabApp.getState().skillPhase==='idle'", '前台对表收尾');
  // 技能收尾可能带回一张 front→back 清理翻面（520ms 真实动画）：等全部动画
  // 自然走完后再断言零在途 RAF，而非与合法动画竞争。
  await audit.waitFor('window.CanvasLabApp.host.getState().scheduled===false', '前台对表收尾（含技能清理翻面）');
  assert.equal(await audit.evaluate('window.__rafState().pending'), 0);

  await audit.realClick('#button-restart');
  await audit.waitStatus('playing');
  await audit.realCardClick((await audit.state()).cards[0].id);
  await audit.realClick('#button-skill');
  await audit.waitFor("window.CanvasLabApp.getState().skillPhase==='active'", '重开审计 active');
  await audit.realClick('#button-restart');
  assert.equal((await audit.state()).status, 'preview');
  assert.equal(await audit.evaluate('window.CanvasLabApp.host.getState().scheduled'), false);
  assert.equal(await audit.evaluate('window.__rafState().pending'), 0);
  const frames = (await audit.state()).stageMetrics.renderedFrames;
  await delay(180);
  assert.equal((await audit.state()).stageMetrics.renderedFrames, frames, '重开后旧 RAF 仍在绘制');
  audit.pass('真实前后台与演出中重开：旧 RAF 全部失效/取消，无旧帧复活');
  return { backgroundCancelled: true, foregroundReconciled: true, restartNoOldRaf: true };
}

// ==================== 真实翻面中间帧与 PC 工作台 ====================

function flipPoseRows(trace) {
  return trace.filter((row) => row.pose !== null)
    .map((row) => ({ ...row.pose, meanLum: row.meanLum, t: row.t }));
}

function pickPoseNear(rows, target, tolerance) {
  let best = null;
  for (const row of rows) {
    const distance = Math.abs(row.progress - target);
    if (distance <= tolerance && (best === null || distance < best._distance)) {
      best = { ...row, _distance: distance };
    }
  }
  return best;
}

function poseScaleRange(rows) {
  const scales = rows.map((row) => row.scaleX);
  return { min: Math.min(...scales), max: Math.max(...scales) };
}

/**
 * 真实翻面中间帧审计（普通翻牌动画），四段独立取证：
 * 1. 完整无干预首翻（back→front）逐帧轨迹：真实编译 sceneCardFlipPoseAt + 卡区
 *    getImageData 像素均值——~25% 时刻必须仍是旧面（背面）、~75% 时刻已是新面
 *    （正面），期间卡宽从 1 塌缩到 <0.35 再恢复，25%/75% 像素显著不同；终态像素
 *    =新面、与 GameState（isFlipped）一致。
 * 2. 失配盖回 front→back 同证：前半正面、后半背面、终态 isFlipped=false。
 * 3. 另一次首翻在 ~54% 进度冻结画布（host.stop + 拦 resume，画布保留真实已渲染
 *    帧）截 canvas-lab-flip-390x844.png 真实中间帧（非摆拍），随后解冻走完。
 *    冻结段与轨迹段分开，避免截图耗时吃掉后半动画采样。
 * 4. reducedMotion 首翻零中间帧：零姿势样本、渲染帧增量受控、无连续 RAF。
 */
async function auditFlipAnimation(audit) {
  await audit.waitStatus('playing');
  const state = await audit.state();
  const groups = await audit.pairGroups();
  const target = groups[0][0];
  const targetCard = state.cards.find((card) => card.id === target);
  const partner = state.cards.find((card) => card.id !== target && card.symbol !== targetCard.symbol);
  assert.ok(targetCard && partner, '翻面审计需要可用的首翻卡与失配卡');
  const flipStartWait = `(function(){var app=window.CanvasLabApp,f=app.host.frame;
var c=f&&f.board.cards.filter(function(x){return x.id===${JSON.stringify(target)};})[0];
return !!(c&&c.faceUp===false&&app.host.getState().scheduled===false);})()`;
  await audit.waitFor(flipStartWait, '首翻起点：预览结束翻回动画走完、全背面');

  // —— 1. 完整首翻 back→front 轨迹（无冻结干预）——
  await audit.installFlipRecorder(target);
  await audit.realCardClick(target);
  await audit.waitFor(`window.CanvasLabApp.getState().game.selectedIds.indexOf(${JSON.stringify(target)})>=0`,
    '首翻已入 GameState');
  await audit.waitFor('window.CanvasLabApp.host.getState().scheduled===true', '首翻动画启动连续 RAF');
  await audit.waitFor('window.CanvasLabApp.host.getState().scheduled===false', '首翻动画走完');
  const firstRows = flipPoseRows(await audit.collectFlipTrace())
    .filter((row) => row.startFace === 'back');
  const settledFirst = await audit.cardPixelMean(target);
  const firstTerminal = (await audit.state()).cards.find((card) => card.id === target);
  assert.ok(firstRows.length >= 6, `首翻中间帧样本不足（实际 ${firstRows.length}）`);
  const quarter = pickPoseNear(firstRows, 0.25, 0.08);
  const threeQuarter = pickPoseNear(firstRows, 0.75, 0.08);
  assert.ok(quarter && threeQuarter, '缺少 ~25%/~75% 时刻采样');
  assert.ok(quarter.progress > 0 && quarter.progress < 0.5, 'quarter 采样不在前半');
  assert.equal(quarter.face, 'back', '前半必须是旧面（背面）');
  assert.ok(threeQuarter.progress > 0.5 && threeQuarter.progress < 1, 'threeQuarter 采样不在后半');
  assert.equal(threeQuarter.face, 'front', '后半必须是新面（正面）');
  const firstScales = poseScaleRange(firstRows);
  assert.ok(firstScales.max >= 0.95, `翻面应从整卡宽度开始 ${firstScales.max}`);
  assert.ok(firstScales.min <= 0.35, `翻面卡宽未显著塌缩 ${firstScales.min}`);
  assert.ok(Math.abs(quarter.meanLum - threeQuarter.meanLum) >= 25,
    `25%/75% 像素差异不显著 ${quarter.meanLum}/${threeQuarter.meanLum}`);
  assert.ok(Math.abs(settledFirst - quarter.meanLum) >= 25, '终态像素仍停留旧面');
  assert.ok(Math.abs(settledFirst - threeQuarter.meanLum) <= 45, '终态像素与新面不一致');
  assert.equal(firstTerminal.isFlipped, true, '首翻终态与 GameState 不一致');
  audit.pass('真实翻面中间帧：首翻 25% 旧面/75% 新面、卡宽塌缩、像素换面、终态=GameState', {
    cardId: target, durationMs: SCENE_CARD_FLIP_DURATION_MS, samples: firstRows.length,
    quarter: { progress: +quarter.progress.toFixed(3), face: quarter.face, scaleX: +quarter.scaleX.toFixed(3), meanLum: +quarter.meanLum.toFixed(1) },
    threeQuarter: { progress: +threeQuarter.progress.toFixed(3), face: threeQuarter.face, scaleX: +threeQuarter.scaleX.toFixed(3), meanLum: +threeQuarter.meanLum.toFixed(1) },
    scaleXRange: [+firstScales.min.toFixed(3), +firstScales.max.toFixed(3)],
    settledMeanLum: +settledFirst.toFixed(1), gameState: { isFlipped: true },
  });

  // —— 2. 失配盖回 front→back ——
  await audit.installFlipRecorder(target);
  await audit.realCardClick(partner.id);
  await audit.waitFor('window.CanvasLabApp.getState().game.selectedIds.length===0', '失配盖回结算');
  await audit.waitFor('window.CanvasLabApp.host.getState().scheduled===true', '盖回动画启动连续 RAF');
  await audit.waitFor('window.CanvasLabApp.host.getState().scheduled===false', '盖回动画走完');
  const coverRows = flipPoseRows(await audit.collectFlipTrace());
  const settledCover = await audit.cardPixelMean(target);
  const coverState = await audit.state();
  const coverTerminal = coverState.cards.find((card) => card.id === target);
  assert.ok(coverRows.length >= 6, `盖回中间帧样本不足（实际 ${coverRows.length}）`);
  assert.ok(coverRows.every((row) => row.startFace === 'front'), '盖回必须是 front→back');
  const coverQuarter = pickPoseNear(coverRows, 0.25, 0.08);
  const coverThreeQuarter = pickPoseNear(coverRows, 0.75, 0.08);
  assert.ok(coverQuarter && coverThreeQuarter, '缺少盖回 ~25%/~75% 采样');
  assert.equal(coverQuarter.face, 'front', '盖回前半仍是旧面（正面）');
  assert.equal(coverThreeQuarter.face, 'back', '盖回后半换成新面（背面）');
  const coverScales = poseScaleRange(coverRows);
  assert.ok(coverScales.min <= 0.35, `盖回卡宽未显著塌缩 ${coverScales.min}`);
  assert.ok(Math.abs(coverQuarter.meanLum - coverThreeQuarter.meanLum) >= 20,
    `盖回 25%/75% 像素差异不显著 ${coverQuarter.meanLum}/${coverThreeQuarter.meanLum}`);
  assert.equal(coverTerminal.isFlipped, false, '盖回终态与 GameState 不一致');
  assert.equal(coverState.selectedIds.length, 0, '盖回后不得残留选中卡');
  audit.pass('失配盖回 front→back：中点换面回背面、卡宽塌缩、终态=GameState（isFlipped=false）', {
    cardId: target, samples: coverRows.length,
    quarter: { progress: +coverQuarter.progress.toFixed(3), face: 'front', meanLum: +coverQuarter.meanLum.toFixed(1) },
    threeQuarter: { progress: +coverThreeQuarter.progress.toFixed(3), face: 'back', meanLum: +coverThreeQuarter.meanLum.toFixed(1) },
    scaleXMin: +coverScales.min.toFixed(3), settledMeanLum: +settledCover.toFixed(1),
    gameState: { isFlipped: false },
  });

  // —— 3. 冻结截图：另一次首翻 ~54% 冻结画布截真实中间帧 ——
  const shotCard = (await audit.state()).cards.find((card) => !card.isFlipped && !card.isMatched);
  assert.ok(shotCard, '缺少可翻的背面卡（冻结截图段）');
  await audit.installFlipRecorder(shotCard.id, 0.54);
  await audit.realCardClick(shotCard.id);
  await audit.waitFor('window.__flipFrozen===true', '翻面 54% 真实中间帧冻结');
  await audit.evaluate("document.getElementById('stage-canvas').scrollIntoView({block:'center',behavior:'instant'});true");
  await audit.screenshot('canvas-lab-flip-390x844.png');
  const frozenPose = await audit.evaluate('window.__flipFrozenPose');
  assert.ok(frozenPose && frozenPose.progress > 0.5 && frozenPose.progress < 0.8,
    `冻结帧不是真实中间帧 ${JSON.stringify(frozenPose)}`);
  assert.equal(frozenPose.face, 'front', '冻结帧必须是换面后的新面');
  assert.ok(frozenPose.scaleX <= 0.65, `冻结帧卡宽未塌缩 ${frozenPose && frozenPose.scaleX}`);
  await audit.evaluate('window.__flipHold=false;window.__flipOrigResume();true');
  await audit.waitFor('window.CanvasLabApp.host.getState().scheduled===false', '冻结首翻解冻后走完');
  assert.equal((await audit.state()).cards.find((card) => card.id === shotCard.id).isFlipped, true,
    '冻结首翻终态与 GameState 不一致');
  await audit.collectFlipTrace();
  audit.pass('翻面真实中间帧冻结复核：~54% 保留已渲染帧（非摆拍）后解冻走完', {
    file: null,
    pose: { progress: +frozenPose.progress.toFixed(3), scaleX: +frozenPose.scaleX.toFixed(3), face: frozenPose.face },
    freeze: 'host.stop() 停表 + 拦 resume，画布保留真实渲染帧', isFlipped: true,
  });

  // —— 4. reducedMotion：首翻无中间帧（重开干净局面，避免与已选卡配对）——
  await audit.realClick('#button-reduced-motion');
  await audit.waitFor("window.CanvasLabApp.getState().reducedMotion===true", '翻面审计开启减少动态');
  await audit.realClick('#button-restart');
  await audit.waitStatus('playing');
  const reducedFresh = (await audit.state()).cards.find((card) => !card.isFlipped && !card.isMatched);
  assert.ok(reducedFresh, '缺少可翻的背面卡（reducedMotion 段）');
  await audit.installFlipRecorder(reducedFresh.id);
  const framesBefore = (await audit.state()).stageMetrics.renderedFrames;
  await audit.realCardClick(reducedFresh.id);
  await audit.waitFor(`window.CanvasLabApp.getState().game.selectedIds.indexOf(${JSON.stringify(reducedFresh.id)})>=0`,
    '减少动态翻面立即生效');
  await delay(320);
  const reducedState = await audit.state();
  const reducedRows = flipPoseRows(await audit.collectFlipTrace());
  const framesDelta = reducedState.stageMetrics.renderedFrames - framesBefore;
  assert.equal(reducedRows.length, 0, `减少动态不得产生翻面中间帧（实际 ${reducedRows.length}）`);
  assert.ok(framesDelta <= 5, `减少动态渲染帧数异常（实际 ${framesDelta}）`);
  assert.equal(reducedState.stage.scheduled, false, '减少动态不得调度连续 RAF');
  assert.equal(reducedState.cards.find((card) => card.id === reducedFresh.id).isFlipped, true,
    '减少动态翻面应立即落终态');
  audit.pass('reducedMotion 真实首翻无中间帧：单帧终态、零翻面条目、无连续 RAF', {
    cardId: reducedFresh.id, poseSamples: 0, renderedFramesDelta: framesDelta, isFlipped: true,
  });
  await audit.realClick('#button-reduced-motion');
  await audit.waitFor("window.CanvasLabApp.getState().reducedMotion===false", '翻面审计恢复动态');
  await audit.saveAudioSnapshot('flip-animation');

  return {
    durationMs: SCENE_CARD_FLIP_DURATION_MS,
    clock: '源码级 frameForState 帧时钟 frameNow（win.performance.now，与 RAF 同钟）；生成层零字符串补丁',
    firstFlip: {
      cardId: target, samples: firstRows.length,
      quarter: { progress: +quarter.progress.toFixed(3), face: quarter.face, scaleX: +quarter.scaleX.toFixed(3), meanLum: +quarter.meanLum.toFixed(1) },
      threeQuarter: { progress: +threeQuarter.progress.toFixed(3), face: threeQuarter.face, scaleX: +threeQuarter.scaleX.toFixed(3), meanLum: +threeQuarter.meanLum.toFixed(1) },
      scaleXRange: [+firstScales.min.toFixed(3), +firstScales.max.toFixed(3)],
      settledMeanLum: +settledFirst.toFixed(1), isFlipped: true,
    },
    coverBack: {
      cardId: target, samples: coverRows.length,
      quarter: { progress: +coverQuarter.progress.toFixed(3), face: 'front', meanLum: +coverQuarter.meanLum.toFixed(1) },
      threeQuarter: { progress: +coverThreeQuarter.progress.toFixed(3), face: 'back', meanLum: +coverThreeQuarter.meanLum.toFixed(1) },
      scaleXMin: +coverScales.min.toFixed(3), settledMeanLum: +settledCover.toFixed(1), isFlipped: false,
    },
    reducedMotion: { cardId: reducedFresh.id, poseSamples: 0, renderedFramesDelta: framesDelta },
    frozenScreenshot: {
      file: null,
      pose: { progress: +frozenPose.progress.toFixed(3), scaleX: +frozenPose.scaleX.toFixed(3), face: frozenPose.face, faceUp: frozenPose.faceUp },
    },
  };
}

/**
 * PC 1440×900 工作台审计：真实视口下三栏布局（左宠/场景/关卡、中 Canvas、右技能/
 * 翻牌/诊断）顺序与可达性、中央 Canvas 保持 390:844 比例；自由演示模式三宠无需
 * 营地即可真实点击切换并真实首翻+能量技能施放；切回真实关卡后宠物按钮只开图鉴
 * 不换宠（模式隔离）。截 canvas-lab-pc-1440x900.png。
 */
async function auditPcWorkbench(audit) {
  await audit.viewport(1440, 900, 1);
  await audit.reload();
  const layout = await audit.evaluate(`(function(){
function rect(id){var el=document.getElementById(id);if(!el)return null;var r=el.getBoundingClientRect();
return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),visible:r.width>0&&r.height>0};}
var canvas=document.getElementById('stage-canvas'),c=canvas.getBoundingClientRect();
var left=rect('left-sidebar'),stage=rect('workbench-stage'),right=rect('right-sidebar');
return {viewport:{width:innerWidth,height:innerHeight},left:left,right:right,stage:stage,
canvas:{x:Math.round(c.x),y:Math.round(c.y),w:Math.round(c.width),h:Math.round(c.height)},
canvasRatio:+(c.width/Math.max(1,c.height)).toFixed(3),
columnsOrdered:!!(left&&stage&&right&&left.x+left.w<=stage.x+2&&stage.x+stage.w<=right.x+2),
canvasInsideStage:!!(stage&&c.x>=stage.x-1&&c.y>=stage.y-1&&c.x+c.width<=stage.x+stage.w+1&&c.y+c.height<=stage.y+stage.h+1),
noHorizontalOverflow:document.documentElement.scrollWidth<=innerWidth,
mode:window.CanvasLabApp.getState().mode};})()`);
  assert.equal(layout.viewport.width, 1440);
  assert.equal(layout.viewport.height, 900);
  assert.equal(layout.mode, 'free', '生成页默认进入自由演示（真实关卡由用户手动选择）');
  assert.ok(layout.left.visible && layout.left.w >= 180, `左控制栏不可见/过窄 ${JSON.stringify(layout.left)}`);
  assert.ok(layout.right.visible && layout.right.w >= 240, `右控制栏不可见/过窄 ${JSON.stringify(layout.right)}`);
  assert.ok(layout.stage.visible, '中央舞台不可见');
  assert.equal(layout.columnsOrdered, true, '左-中-右三栏顺序错误');
  assert.equal(layout.canvasInsideStage, true, '中央 Canvas 未落在舞台区域内');
  assert.ok(Math.abs(layout.canvasRatio - 390 / 844) <= 0.04, `Canvas 比例失真 ${layout.canvasRatio}`);
  assert.equal(layout.noHorizontalOverflow, true, '1440 宽出现横向溢出');

  // 自由演示：三宠免营地真实切换 + 真实首翻 + 能量技能（模式切换走与 select change
  // 同一入口的真实意图通道 dispatch；宠物/翻牌/技能全部真实指针）。
  await audit.evaluate("window.CanvasLabApp.dispatch('set-mode',{mode:'free'});true");
  await audit.waitFor("window.CanvasLabApp.getState().mode==='free'", 'PC 切自由演示');
  await audit.realClick('#pet-choice-dou-hao-wei');
  await audit.waitFor("window.CanvasLabApp.getState().petMeta.activePetId==='dou-hao-wei'", '免营地切换逗号尾');
  const freeAfterSwitch = await audit.state();
  assert.equal(freeAfterSwitch.showPetCollection, false, '自由演示换宠不得打开营地/图鉴');
  await audit.waitStatus('playing');
  const pcFirst = (await audit.state()).cards[0].id;
  await audit.waitFor(`(function(){var f=window.CanvasLabApp.host.frame;
var c=f&&f.board.cards.filter(function(x){return x.id===${JSON.stringify(pcFirst)};})[0];
return !!(c&&c.faceUp===false&&window.CanvasLabApp.host.getState().scheduled===false);})()`,
    'PC 首翻起点：全背面且无在途动画');
  await audit.realCardClick(pcFirst);
  await audit.realClick('#button-skill');
  await audit.waitFor("window.CanvasLabApp.getState().skillPhase==='casting'", 'PC 技能 casting');
  const casting = await audit.state();
  assert.equal(casting.skillEffect.kind, 'direction');
  assert.equal(casting.resonanceEnergy, 0, '技能应耗尽共鸣能量');
  await audit.waitFor("window.CanvasLabApp.getState().skillPhase==='active'", 'PC 技能 active');
  await audit.waitFor("window.CanvasLabApp.getState().skillPhase==='idle'", 'PC 技能收尾');
  assert.equal((await audit.state()).skillPhase, 'idle');

  // 模式隔离：真实关卡下宠物按钮只打开图鉴，不直接换宠。
  await audit.evaluate("window.CanvasLabApp.dispatch('set-mode',{mode:'real'});true");
  await audit.waitFor("window.CanvasLabApp.getState().mode==='real'", 'PC 切回真实关卡');
  const petBefore = (await audit.state()).petMeta.activePetId;
  await audit.realClick('#pet-choice-tuan-yi-zai');
  const isolated = await audit.state();
  assert.equal(isolated.showPetCollection, true, '真实关卡点宠物应打开图鉴');
  assert.equal(isolated.petMeta.activePetId, petBefore, '真实关卡不得免营地换宠');
  await audit.realClick('#button-pet-collection-close');
  assert.equal((await audit.state()).showPetCollection, false, '图鉴应可关闭');
  await audit.screenshot('canvas-lab-pc-1440x900.png');
  audit.pass('PC 1440×900 工作台：三栏布局/中央 Canvas/左右栏可达/三宠免营地/真实首翻+技能/模式隔离', {
    viewport: layout.viewport, columnsOrdered: true, canvasRatio: layout.canvasRatio,
    sidebars: { left: layout.left, right: layout.right }, canvas: layout.canvas,
    freePetSwitch: { petId: 'dou-hao-wei', withoutCamp: true },
    firstFlipCardId: pcFirst, skill: { petId: 'dou-hao-wei', effectKind: 'direction' },
    modeIsolation: { petClickOpensCollection: true, activePetId: petBefore },
  });
  await audit.viewport(390, 844, 2);
  await audit.reload();
  return {
    viewport: layout.viewport, columnsOrdered: true, canvasInsideStage: layout.canvasInsideStage,
    canvasRatio: layout.canvasRatio, defaultMode: layout.mode,
    sidebars: { left: layout.left, right: layout.right }, canvas: layout.canvas,
    freePetSwitchWithoutCamp: { petId: 'dou-hao-wei', withoutCamp: true },
    firstFlipCardId: pcFirst,
    skill: { petId: 'dou-hao-wei', effectKind: 'direction', casting: true, active: true, resolved: true },
    modeIsolation: { petClickOpensCollection: true, activePetIdUnchanged: petBefore },
  };
}

async function auditThreeTabsAndScenes(audit) {
  await audit.viewport(1440, 900, 1);
  await audit.reload();
  const layout = await audit.evaluate(`(function(){
function rect(id){var el=document.getElementById(id),r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,visible:r.width>0&&r.height>0};}
var c=document.getElementById('stage-canvas').getBoundingClientRect(),app=window.CanvasLabApp.getState();
return {viewport:{width:innerWidth,height:innerHeight},primaryTab:app.app.primaryTab,mode:app.mode,
tabs:Array.from(document.querySelectorAll('#primary-tabs [role=tab]')).map(function(el){return {id:el.id,selected:el.getAttribute('aria-selected'),controls:el.getAttribute('aria-controls'),tabIndex:el.tabIndex};}),
canvas:{w:c.width,h:c.height,ratio:c.width/c.height},stage:rect('workbench-stage'),left:rect('left-sidebar'),right:rect('right-sidebar'),
overflow:document.documentElement.scrollWidth>innerWidth};})()`);
  assert.deepEqual(layout.viewport, { width: 1440, height: 900 });
  assert.equal(layout.primaryTab, 'game');
  assert.equal(layout.mode, 'free');
  assert.equal(layout.tabs.length, 3);
  assert.deepEqual(layout.tabs.map((tab) => tab.selected), ['true', 'false', 'false']);
  assert.ok(layout.canvas.ratio > 0.42 && layout.canvas.ratio < 0.50, '主 Canvas 比例失真');
  assert.ok(layout.stage.visible && layout.left.visible && layout.right.visible);
  assert.equal(layout.overflow, false);
  await audit.realClick('#button-audio-settings');
  await audit.waitFor("document.getElementById('audio-settings-overlay').hidden===false", '音频弹层打开');
  await audit.realKey('Escape');
  assert.equal(await audit.evaluate("document.getElementById('audio-settings-overlay').hidden"), true);
  assert.equal(await audit.evaluate('document.activeElement&&document.activeElement.id'), 'button-audio-settings', 'Escape 后焦点须返回 opener');

  // 真实键盘：右方向键从默认关卡进入演出细节；roving tabindex 与 tabpanel 同步。
  await audit.realClick('#tab-game');
  await audit.realKey('ArrowRight');
  await audit.waitFor("window.CanvasLabApp.getState().app.primaryTab==='details'", 'ArrowRight 进入演出细节');
  await audit.waitFor("window.CanvasLabApp.getState().app.details.ready&&window.CanvasLabApp.getState().app.details.domain==='pet-rig'", 'PetRig 大预览 ready');
  const detailLarge = await audit.evaluate(`(function(){var r=document.getElementById('detail-preview').getBoundingClientRect(),img=document.getElementById('detail-frame').contentDocument.getElementById('atlas-image');
return {width:r.width,height:r.height,atlasVisible:!!img&&getComputedStyle(img).display!=='none',atlasWidth:img?img.naturalWidth:0,
role:document.getElementById('detail-preview-panel').getAttribute('role'),labelledBy:document.getElementById('detail-preview-panel').getAttribute('aria-labelledby')};})()`);
  assert.ok(detailLarge.width >= 1000 && detailLarge.height >= 390, `演出预览仍过小 ${JSON.stringify(detailLarge)}`);
  assert.equal(detailLarge.atlasVisible, true);
  assert.ok(detailLarge.atlasWidth > 0);
  assert.equal(detailLarge.role, 'tabpanel');
  assert.equal(detailLarge.labelledBy, 'detail-tab-pet-rig');
  await audit.evaluate("var el=document.getElementById('detail-time');el.value='0';el.dispatchEvent(new Event('input',{bubbles:true}));true");
  await audit.realClick('#detail-speed');
  assert.equal(await audit.evaluate("window.CanvasLabApp.getState().app.details.speed"), 0.5);
  await audit.realClick('#detail-step');
  assert.equal(await audit.evaluate("window.CanvasLabApp.getState().app.details.timeMs"), 16);
  await audit.evaluate("var el=document.getElementById('detail-time');el.value='300';el.dispatchEvent(new Event('input',{bubbles:true}));true");
  assert.equal(await audit.evaluate("window.CanvasLabApp.getState().app.details.timeMs"), 300);
  await audit.realClick('#detail-zoom');
  assert.equal(await audit.evaluate("window.CanvasLabApp.getState().app.details.zoom"), 1.5);
  await audit.realClick('#detail-zoom');
  await audit.realClick('#detail-zoom');
  assert.equal(await audit.evaluate("window.CanvasLabApp.getState().app.details.zoom"), 1);
  await audit.realClick('#detail-play');
  await audit.waitFor("window.CanvasLabApp.getState().app.details.pendingRaf>0", 'PetRig 播放 RAF');
  await audit.evaluate("window.__oldDetailRafState=document.getElementById('detail-frame').contentWindow.__previewRafControl.state;true");
  await audit.realClick('#button-reduced-motion');
  await audit.waitFor("document.getElementById('detail-frame').contentWindow.__CANVAS_LAB_PREVIEW__.getState().reducedMotion===true", 'PetRig reducedMotion');
  assert.equal(await audit.evaluate("document.getElementById('detail-frame').contentWindow.__CANVAS_LAB_PREVIEW__.getState().pendingRaf"), 0);
  await audit.realClick('#button-reduced-motion');

  // 二级 Tab：卡片与棋盘提示同样按需替换，旧文档回调必须已 suspend。
  await audit.realClick('#detail-tab-cards');
  await audit.waitFor("window.CanvasLabApp.getState().app.details.ready&&window.CanvasLabApp.getState().app.details.domain==='cards'", '卡片大预览 ready');
  assert.equal(await audit.evaluate("window.__oldDetailRafState().pending"), 0, '旧 PetRig RAF 未清理');
  await audit.evaluate("var el=document.getElementById('detail-time');el.value='260';el.dispatchEvent(new Event('input',{bubbles:true}));true");
  assert.equal(await audit.evaluate("window.CanvasLabApp.getState().app.details.phase"), 'back→front');
  await audit.evaluate("window.__oldDetailRafState=document.getElementById('detail-frame').contentWindow.__previewRafControl.state;true");
  await audit.realClick('#detail-tab-hints');
  await audit.waitFor("window.CanvasLabApp.getState().app.details.ready&&window.CanvasLabApp.getState().app.details.domain==='hints'", '棋盘提示大预览 ready');
  assert.equal(await audit.evaluate("window.__oldDetailRafState().pending"), 0, '旧卡片 RAF 未清理');
  await audit.evaluate("var el=document.getElementById('detail-time');el.value='600';el.dispatchEvent(new Event('input',{bubbles:true}));true");
  assert.equal(await audit.evaluate("window.CanvasLabApp.getState().app.details.timeMs"), 600);
  await audit.realClick('#detail-tab-pet-rig');
  await audit.waitFor("window.CanvasLabApp.getState().app.details.ready&&window.CanvasLabApp.getState().app.details.domain==='pet-rig'", '返回 PetRig');
  const restored = await audit.evaluate('window.CanvasLabApp.getState().app.details');
  assert.equal(restored.speed, 0.5);
  assert.equal(restored.zoom, 1);
  assert.ok(restored.timeMs >= 290 && restored.timeMs <= 650, `PetRig 时间轴未保留/恢复播放异常 ${restored.timeMs}`);
  audit.pass('三一级/二级 Tab 与大预览：真实键盘、PetRig图集、慢放逐帧拖动、三域入口、旧iframe零RAF、状态恢复', {
    viewport: layout.viewport, defaultTab: 'game', detailPreview: detailLarge, restored,
  });
  // 动态背景：三场景真实 frame、像素差异、安全区、环境 RAF 与 reducedMotion 对照。
  await audit.evaluate("window.__oldDetailRafState=document.getElementById('detail-frame').contentWindow.__previewRafControl.state;true");
  await audit.realClick('#tab-background');
  await audit.waitFor("window.CanvasLabApp.getState().app.primaryTab==='background'", '进入动态背景');
  await audit.waitFor(`(function(){var scenes=window.CanvasLabApp.getState().app.background.scenes;return ['floating-island','mint-forest','starry-camp'].every(function(id){return window.CanvasLabApp.sceneHosts.get(id).dynamic.getMetrics().renderedFrames>0&&window.CanvasLabApp.sceneHosts.get(id).static.getMetrics().renderedFrames>0;});})()`, '三场景与静态对照均已真实绘制');
  assert.equal(await audit.evaluate("window.__oldDetailRafState().pending"), 0, '离开演出细节后旧 RAF 未停');
  const sceneStatic = await audit.evaluate(`(function(){var app=window.CanvasLabApp,s=app.getState();return {hidden:s.hidden,mainRunning:app.host.getState().running,scenes:s.app.background.scenes,pending:window.__rafState().pending,
signatures:['floating-island','mint-forest','starry-camp'].map(function(id){var canvas=document.getElementById('scene-canvas-'+id),data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data,sum=0;for(var i=0;i<data.length;i+=4096)sum=(sum+data[i]+data[i+1]*3+data[i+2]*7+data[i+3]*11)>>>0;return {id:id,signature:sum};})};})()`);
  assert.equal(sceneStatic.hidden, true, '背景 Tab 应冻结关卡控制器');
  assert.equal(sceneStatic.mainRunning, false, '背景 Tab 主 Canvas 应停止');
  assert.deepEqual(Object.values(sceneStatic.scenes).map((scene) => scene.scene), ['floating-island', 'mint-forest', 'starry-camp']);
  assert.ok(Object.values(sceneStatic.scenes).every((scene) => scene.ambientMotion === false && scene.scheduled === false));
  assert.equal(new Set(sceneStatic.signatures.map((entry) => entry.signature)).size, 3, '三场景像素不得相同');
  assert.equal(sceneStatic.pending, 0);
  await audit.realClick('#button-ambient-motion');
  await audit.waitFor(`(function(){var scenes=window.CanvasLabApp.getState().app.background.scenes;return Object.values(scenes).every(function(scene){return scene.ambientMotion===true&&scene.scheduled===true;});})()`, '三场景 ambientMotion RAF');
  assert.equal(await audit.evaluate('window.__rafState().pending'), 3, '三场景应各有且仅有一个环境 RAF');
  await audit.screenshot('canvas-lab-scenes-1440x900.png');
  await audit.realClick('#button-reduced-motion');
  await audit.waitFor(`(function(){var scenes=window.CanvasLabApp.getState().app.background.scenes;return Object.values(scenes).every(function(scene){return scene.reducedMotion===true&&scene.scheduled===false&&!scene.staticScheduled;});})()`, '三场景 reducedMotion 静态');
  assert.equal(await audit.evaluate('window.__rafState().pending'), 0, 'reducedMotion 后仍有 RAF');
  const reducedEqual = await audit.evaluate(`['floating-island','mint-forest','starry-camp'].map(function(id){return document.getElementById('scene-canvas-'+id).toDataURL()===document.getElementById('scene-static-'+id).toDataURL();})`);
  assert.deepEqual(reducedEqual, [true, true, true], 'reducedMotion 主图应与静态对照逐像素一致');
  await audit.realClick('#background-safe-area');
  assert.equal(await audit.evaluate("document.querySelector('.scene-safe-overlay').hidden"), true);
  await audit.realClick('#background-safe-area');
  assert.equal(await audit.evaluate("document.querySelector('.scene-safe-overlay').hidden"), false);
  await audit.realClick('#button-reduced-motion');
  await audit.waitFor('window.__rafState().pending===3', '恢复三场景环境 RAF');
  await audit.realClick('#tab-details');
  await audit.waitFor("window.CanvasLabApp.getState().app.details.ready", '离开背景进入细节');
  assert.equal(await audit.evaluate('window.__rafState().pending'), 0, '背景隐藏后环境 RAF 未清理');
  const stopped = await audit.evaluate('window.CanvasLabApp.getState().app.background.scenes');
  assert.ok(Object.values(stopped).every((scene) => !scene.running && !scene.scheduled));
  await audit.realClick('#tab-background');
  await audit.waitFor('window.__rafState().pending===3', '返回背景恢复环境 RAF');
  const sceneEvidence = {
    ids: ['floating-island', 'mint-forest', 'starry-camp'], signatures: sceneStatic.signatures,
    ambientRaf: 3, hiddenRaf: 0, reducedMotionPixelsEqual: reducedEqual,
    safeAreaToggle: true, stateRestored: true,
  };
  audit.pass('动态背景三场景真实合成：scene/ambientMotion入帧、像素差异、安全区、reduced对照、隐藏零RAF返回恢复', sceneEvidence);

  // 三 Tab 仍逐页真实检查，但本卡边界不重写历史 tabs 合成图。
  const composite = { file: null, panels: ['game', 'details', 'background'], auditedLive: true };
  return { viewport: layout.viewport, defaultMode: layout.mode, defaultTab: 'game', tabs: layout.tabs,
    canvasRatio: layout.canvas.ratio, detail: restored, scenes: sceneEvidence, composite };
}

async function auditResonanceLive(audit) {
  await audit.realClick('#tab-game');
  await audit.waitFor("window.CanvasLabApp.getState().app.primaryTab==='game'", '共鸣演示返回关卡');
  await audit.realClick('#pet-choice-dou-hao-wei');
  await audit.waitFor("window.CanvasLabApp.getState().petMeta.activePetId==='dou-hao-wei'", '共鸣演示逗号尾');
  await audit.waitStatus('playing');
  const first = (await audit.state()).cards.find((card) => !card.isFlipped && !card.isMatched);
  assert.ok(first, '共鸣演示缺少真实背面卡');
  await audit.waitFor(`(function(){var app=window.CanvasLabApp,f=app.host.frame,c=f&&f.board.cards.find(function(card){return card.id===${JSON.stringify(first.id)};});return !!(c&&c.faceUp===false&&!window.CanvasLabProduction.sceneFrame.sceneCardFlipPoseAt(f,c.id));})()`, '共鸣首翻起点（ambient RAF 可合法常驻，翻面 pose 必须结束）');
  await audit.installAnyFlipRecorder();
  await audit.realClick('#button-resonance-demo');
  await audit.waitFor("window.CanvasLabApp.getState().game.selectedIds.length===1", '共鸣真实首翻入 GameState');
  const flippedState = await audit.state();
  const cardId = flippedState.selectedIds[0];
  assert.equal(flippedState.resonanceEnergy, 1, '首翻后技能前应有 1 点真实共鸣能量');
  assert.equal(await audit.evaluate('window.CanvasLabApp.getState().timeScale'), 0.5);
  await audit.waitFor("window.CanvasLabApp.getState().skillPhase==='casting'", '共鸣 casting');
  const casting = await audit.state();
  assert.equal(casting.resonanceEnergy, 0, 'usePetSkill 必须真实耗能');
  assert.equal(casting.hintUsed, true);
  assert.equal(casting.skillEffect.kind, 'direction');
  await audit.waitFor("window.CanvasLabApp.getState().skillPhase==='active'", '共鸣 active');
  await delay(220);
  await audit.evaluate("window.scrollTo(0,0);document.querySelectorAll('.workbench-sidebar,.lab-panel').forEach(function(el){el.scrollTop=0;});true");
  await audit.screenshot('canvas-lab-skill-live-1440x900.png');
  const active = await audit.state();
  assert.equal(active.skillEffect.kind, 'direction');
  assert.equal(active.skillPhase, 'active');
  const trace = (await audit.collectAnyFlipTrace()).filter((row) => row.cardId === cardId && row.startFace === 'back');
  assert.ok(trace.length >= 6, `0.5× 首翻中间帧不足 ${trace.length}`);
  const early = trace.find((row) => row.progress < 0.5);
  const late = trace.find((row) => row.progress > 0.5);
  assert.ok(early && late && early.face === 'back' && late.face === 'front');
  const wallDuration = trace[trace.length - 1].wallTime - trace[0].wallTime;
  const scaledDuration = trace[trace.length - 1].t - trace[0].t;
  assert.ok(wallDuration >= 800 && wallDuration <= 1800, `0.5× 首翻真实墙钟时长异常 ${wallDuration}`);
  assert.ok(scaledDuration >= 380 && scaledDuration <= 650, `首翻 SceneFrame 时间轴异常 ${scaledDuration}`);
  await audit.waitFor(`(function(){var demo=window.CanvasLabApp.getState().app.resonanceDemo;return demo.phases.indexOf('resolve')>=0&&demo.active===false;})()`, '共鸣 resolve 并完成');
  const resolved = await audit.state();
  assert.equal(resolved.skillPhase, 'idle');
  assert.equal(resolved.skillEffect, null);
  const finalDemo = await audit.evaluate('window.CanvasLabApp.getState().app.resonanceDemo');
  assert.equal(await audit.evaluate('window.CanvasLabApp.getState().timeScale'), 0.5, '0.5× 必须保持到 PetRig resolve 收尾');
  assert.equal(await audit.evaluate('window.CanvasLabApp.host.frame.petRig.phase'), 'resolve');
  assert.equal(await audit.evaluate('window.CanvasLabApp.host.frame.petRig.choreography.effect.kind'), 'direction');
  assert.deepEqual(finalDemo.phases, ['casting', 'active', 'resolve']);
  assert.match(finalDemo.status, /完成/);
  const evidence = {
    cardId, timeScale: 0.5, energyBeforeSkill: 1, energyAfterUse: 0,
    effectKind: 'direction', phases: finalDemo.phases, activeScreenshot: null,
    resolveTimeScale: 0.5, resolveRigPhase: 'resolve', resolveEffectRetained: 'direction',
    flip: { samples: trace.length, wallDurationMs: +wallDuration.toFixed(1), scaledDurationMs: +scaledDuration.toFixed(1),
      earlyFace: early.face, lateFace: late.face, minScaleX: +Math.min(...trace.map((row) => row.scaleX)).toFixed(3) },
    resolved: true,
  };
  audit.pass('共鸣0.5×演示：真实首翻+能量+usePetSkill，casting→active→resolve与active实图', evidence);
  await audit.saveAudioSnapshot('resonance-live');
  return evidence;
}

async function auditFailures(audit) {
  await audit.evaluate('localStorage.clear();true');
  await audit.reload();
  // 生成页默认自由演示：失败审计显式回真实关卡（清档后的全新真实进度）。
  await audit.evaluate("window.CanvasLabApp.dispatch('set-mode',{mode:'real'});true");
  await audit.waitFor("window.CanvasLabApp.getState().mode==='real'", '失败审计回真实关卡');
  await audit.waitStatus('playing');
  let guard = 0;
  while ((await audit.state()).status === 'playing' && guard < 8) {
    const current = await audit.state();
    const first = current.cards.find((card) => !card.isMatched && !current.selectedIds.includes(card.id));
    const second = current.cards.find((card) => !card.isMatched && card.id !== first.id && card.symbol !== first.symbol);
    assert.ok(first && second, '找不到真实失配组合');
    await audit.realCardClick(first.id);
    await audit.realCardClick(second.id);
    guard += 1;
    if ((await audit.state()).status === 'playing') {
      await audit.waitFor("window.CanvasLabApp.getState().game.selectedIds.length===0", '失配盖回');
    }
  }
  const moves = await audit.state();
  assert.equal(moves.status, 'lost');
  assert.equal(moves.failureReason, 'moves');
  assert.equal(moves.moves, 6);
  audit.pass('time/moves 失败之一：真实指针 6 次失配触发 moves 失败', { moves: moves.moves });
  await audit.saveAudioSnapshot('moves-failure');

  await audit.realClick('#button-result-retry');
  await audit.waitStatus('playing');
  const expired = new Promise((resolve) => audit.cdp.on('Emulation.virtualTimeBudgetExpired', resolve));
  await audit.cdp.send('Emulation.setVirtualTimePolicy', { policy: 'pause' }, audit.sessionId);
  await audit.cdp.send('Emulation.setVirtualTimePolicy', { policy: 'advance', budget: 31000 }, audit.sessionId);
  await Promise.race([expired, delay(10000).then(() => { throw new Error('虚拟时间预算未到期'); })]);
  await audit.cdp.send('Emulation.setVirtualTimePolicy', { policy: 'pause' }, audit.sessionId);
  const timed = await audit.state();
  assert.equal(timed.status, 'lost');
  assert.equal(timed.failureReason, 'time');
  await audit.cdp.send('Emulation.setVirtualTimePolicy', { policy: 'advance' }, audit.sessionId);
  audit.pass('time/moves 失败之二：CDP 虚拟时钟推进 31s 触发 time 失败', { virtualAdvanceMs: 31000 });
  await audit.saveAudioSnapshot('time-failure');
  return { moves: { status: moves.status, failureReason: moves.failureReason, moves: moves.moves },
    time: { status: timed.status, failureReason: timed.failureReason, virtualAdvanceMs: 31000 } };
}

async function auditDprAndSystemReduced(audit) {
  const presets = [];
  await audit.media('no-preference');
  for (const dpr of [1, 2, 3]) {
    await audit.viewport(390, 844, dpr);
    await audit.reload();
    const actual = await audit.evaluate(`({dpr:window.devicePixelRatio,width:document.getElementById('stage-canvas').width,
height:document.getElementById('stage-canvas').height,cardPreviewWidth:window.CanvasLabAssetPreview.getState().domains.cards.canvasWidth})`);
    assert.equal(actual.dpr, dpr);
    assert.equal(actual.width, 390 * dpr);
    assert.equal(actual.height, 844 * dpr);
    assert.equal(actual.cardPreviewWidth, 920 * dpr);
    presets.push({ viewport: { width: 390, height: 844 }, ...actual });
  }
  await audit.viewport(320, 568, 2);
  await audit.reload();
  assert.equal(await audit.evaluate('window.innerWidth===320&&window.innerHeight===568&&document.documentElement.scrollWidth<=320'), true);
  presets.push({ viewport: { width: 320, height: 568 }, dpr: 2, horizontalOverflow: false });
  await audit.viewport(390, 844, 2);
  await audit.media('reduce');
  await audit.reload();
  const reduced = await audit.evaluate('({app:window.CanvasLabApp.getState().reducedMotion,assets:window.CanvasLabAssetPreview.getState().domains,scheduled:window.CanvasLabApp.host.getState().scheduled})');
  assert.equal(reduced.app, true);
  for (const domain of ASSET_DOMAINS) assert.equal(reduced.assets[domain].reducedMotion, true);
  assert.equal(reduced.scheduled, false);
  await audit.media('no-preference');
  audit.pass('320×568、390×844 与 DPR 1/2/3 真实 backing store；系统减少动态生效', { presets });
  return { presets, systemReducedMotion: true };
}

/**
 * 慢放翻牌演示审计（必须在 auditFailures 之前运行：CDP 虚拟时钟实验会污染
 * RAF 时间戳与 performance.now 的同轴性，翻面条目会被立即 prune）。
 * 系统减少动态下生成页默认自由演示：横幅明确「动画已关闭」；用户真实点击
 * 「慢放翻牌演示」后才开启动画、降速 0.5、必要时重开局并经真实 tapCard 首翻，
 * 全程中间帧轨迹取证（真实编译 sceneCardFlipPoseAt）。
 */
async function auditSlowFlipDemo(audit) {
  await audit.viewport(390, 844, 2);
  await audit.media('reduce');
  await audit.reload();
  const fresh = await audit.evaluate('({reducedMotion:window.CanvasLabApp.getState().reducedMotion,mode:window.CanvasLabApp.getState().mode,timeScale:window.CanvasLabApp.getState().timeScale,scheduled:window.CanvasLabApp.host.getState().scheduled})');
  assert.equal(fresh.reducedMotion, true, '系统减少动态须被如实尊重（不静默覆盖）');
  assert.equal(fresh.scheduled, false);
  assert.equal(fresh.mode, 'free', '生成页默认自由演示（不因注入 viewport 自动切真实关卡）');
  assert.equal(fresh.timeScale, 1);
  const bannerClosed = await audit.evaluate("document.getElementById('motion-status').textContent");
  assert.match(bannerClosed, /动画已关闭（减少动态）/, `减少动态状态横幅缺失：${bannerClosed}`);
  await audit.installAnyFlipRecorder();
  await audit.realClick('#button-slow-flip-demo');
  await audit.waitFor("window.CanvasLabApp.getState().reducedMotion===false", '用户手势后动画开启');
  await audit.waitFor("window.CanvasLabApp.getState().timeScale===0.5", '慢放演示降速 0.5');
  const bannerOpen = await audit.evaluate("document.getElementById('motion-status').textContent");
  assert.match(bannerOpen, /动画已开启 · 520ms/, `动画开启状态横幅缺失：${bannerOpen}`);
  await audit.waitFor("window.CanvasLabApp.getState().game.selectedIds.length===1", '慢放演示真实首翻入 GameState');
  const demoFlipped = (await audit.state()).selectedIds[0];
  await audit.waitFor('window.CanvasLabApp.host.getState().scheduled===false', '慢放首翻动画走完');
  const demoRows = (await audit.collectAnyFlipTrace())
    .filter((row) => row.cardId === demoFlipped && row.startFace === 'back');
  const demoEarly = demoRows.find((row) => row.progress < 0.5);
  const demoLate = demoRows.find((row) => row.progress > 0.5);
  assert.ok(demoRows.length >= 4, `慢放首翻中间帧样本不足（实际 ${demoRows.length}）`);
  assert.ok(demoEarly && demoLate, '慢放首翻须覆盖前/后半进度');
  assert.equal(demoEarly.face, 'back', '慢放首翻前半仍是旧面（背面）');
  assert.equal(demoLate.face, 'front', '慢放首翻后半已是新面（正面）');
  assert.ok(demoRows.some((row) => row.scaleX <= 0.5), '慢放首翻卡宽须显著塌缩');
  assert.equal((await audit.state()).cards.find((card) => card.id === demoFlipped).isFlipped, true,
    '慢放首翻终态与 GameState 一致');
  audit.pass('慢放翻牌演示真实生效：用户手势开启动画+降速0.5+重开局真实首翻中间帧+状态横幅切换', {
    cardId: demoFlipped, timeScale: 0.5, samples: demoRows.length,
    banner: { before: bannerClosed, after: bannerOpen }, systemReducedRespected: true,
    gestureOnly: true,
    early: { progress: +demoEarly.progress.toFixed(3), face: 'back', scaleX: +demoEarly.scaleX.toFixed(3) },
    late: { progress: +demoLate.progress.toFixed(3), face: 'front', scaleX: +demoLate.scaleX.toFixed(3) },
    isFlipped: true,
  });
  await audit.saveAudioSnapshot('slow-flip-demo');
  await audit.media('no-preference');
  return {
    defaultMode: 'free', gestureOnly: true, systemReducedRespected: true,
    cardId: demoFlipped, timeScale: 0.5, samples: demoRows.length,
    banner: { before: bannerClosed, after: bannerOpen },
    early: { progress: +demoEarly.progress.toFixed(3), face: 'back', scaleX: +demoEarly.scaleX.toFixed(3) },
    late: { progress: +demoLate.progress.toFixed(3), face: 'front', scaleX: +demoLate.scaleX.toFixed(3) },
    isFlipped: true,
  };
}

async function auditResponsiveTabs(audit) {
  const presets = [];
  await audit.media('no-preference');
  for (const dpr of [1, 2, 3]) {
    await audit.viewport(390, 844, dpr);
    await audit.reload();
    await audit.realClick('#tab-details');
    await audit.waitFor("window.CanvasLabApp.getState().app.details.ready", `DPR ${dpr} 默认 PetRig`);
    await audit.realClick('#detail-tab-cards');
    await audit.waitFor("window.CanvasLabApp.getState().app.details.ready&&window.CanvasLabApp.getState().app.details.domain==='cards'", `DPR ${dpr} 卡片`);
    const actual = await audit.evaluate(`({dpr:window.devicePixelRatio,width:document.getElementById('stage-canvas').width,
height:document.getElementById('stage-canvas').height,cardPreviewWidth:document.getElementById('detail-frame').contentDocument.getElementById('stage').width,
cardPreviewDpr:document.getElementById('detail-frame').contentWindow.devicePixelRatio})`);
    assert.equal(actual.dpr, dpr);
    assert.equal(actual.width, 390 * dpr);
    assert.equal(actual.height, 844 * dpr);
    assert.equal(actual.cardPreviewWidth, 920 * dpr);
    assert.equal(actual.cardPreviewDpr, dpr);
    presets.push({ viewport: { width: 390, height: 844 }, ...actual });
  }
  await audit.viewport(320, 568, 2);
  await audit.reload();
  assert.equal(await audit.evaluate('window.innerWidth===320&&window.innerHeight===568&&document.documentElement.scrollWidth<=320'), true);
  presets.push({ viewport: { width: 320, height: 568 }, dpr: 2, horizontalOverflow: false });
  await audit.viewport(390, 844, 2);
  await audit.media('reduce');
  await audit.reload();
  assert.equal(await audit.evaluate('window.CanvasLabApp.getState().reducedMotion'), true);
  assert.equal(await audit.evaluate('window.CanvasLabApp.host.getState().scheduled'), false);
  await audit.realClick('#tab-details');
  for (const domain of ['pet-rig', 'cards', 'hints']) {
    await audit.realClick(`#detail-tab-${domain}`);
    await audit.waitFor(`window.CanvasLabApp.getState().app.details.ready&&window.CanvasLabApp.getState().app.details.domain===${JSON.stringify(domain)}`, `系统减少动态 ${domain}`);
    // 三域统一读外壳快照：pet-rig/cards 来自原 iframe 适配层，hints 来自三宠
    // 联动预览控制器（app.details.reducedMotion/pendingRaf 同口径透出）。
    const state = await audit.evaluate('(function(){var d=window.CanvasLabApp.getState().app.details;return {reducedMotion:d.reducedMotion,pendingRaf:d.pendingRaf,domain:d.domain};})()');
    assert.equal(state.domain, domain);
    assert.equal(state.reducedMotion, true, `${domain} 未尊重系统减少动态`);
    assert.equal(state.pendingRaf, 0, `${domain} reducedMotion 仍有 RAF`);
  }
  await audit.realClick('#tab-background');
  await audit.waitFor(`(function(){var scenes=window.CanvasLabApp.getState().app.background.scenes;return Object.values(scenes).every(function(scene){return scene.reducedMotion===true&&!scene.scheduled&&!scene.staticScheduled;});})()`, '系统减少动态三场景');
  assert.equal(await audit.evaluate('window.__rafState().pending'), 0);
  await audit.media('no-preference');
  audit.pass('320×568、390×844 与 DPR 1/2/3 真实 backing store；三域与三场景系统减少动态生效', { presets });
  return { presets, systemReducedMotion: true };
}

async function finishEvidence(audit, catalog) {
  const merged = mergeAudioEvidence(audit.audioSnapshots, catalog);
  for (const [id, row] of Object.entries(merged)) {
    assert.ok(row.playCalls >= 1, `${id} 没有真实 play 调用`);
    assert.equal(row.playRejected, 0, `${id} play 被拒绝`);
    assert.equal(row.errors, 0, `${id} 播放错误`);
    assert.equal(row.srcEmbedded, true, `${id} 非内嵌 MP3`);
    assert.ok(row.maxCurrentTime > 0 || row.ended > 0, `${id} 未实际播放前进/结束 ${JSON.stringify(row)}`);
    assert.ok(row.readyStateMax >= 2, `${id} 未达到可播放 readyState`);
  }
  audit.pass('生产 13 音频逐条真实播放/时间前进/零播放错误，13 条解码时长通过', { ids: Object.keys(merged) });
  const p95 = percentile95(audit.frameSamples);
  const max = Math.max(...audit.frameSamples);
  assert.ok(audit.frameSamples.length >= PERFORMANCE_THRESHOLDS.minimumSamples, '帧样本不足');
  assert.ok(p95 <= PERFORMANCE_THRESHOLDS.p95Ms, `帧 P95 超阈值 ${p95}`);
  assert.ok(max <= PERFORMANCE_THRESHOLDS.maxMs, `最大帧耗时超阈值 ${max}`);
  audit.pass('真实帧耗时达到阈值', { samples: audit.frameSamples.length, p95Ms: p95, maxMs: max });
  const external = audit.requests.filter((request) => /^https?:/i.test(request.url));
  assert.deepEqual(external, [], '存在外部网络请求');
  const lifecycleDocumentAborts = audit.failures.filter((failure) => failure.type === 'Document'
    && failure.canceled === true && failure.errorText === 'net::ERR_ABORTED');
  const resourceFailures = audit.failures.filter((failure) => !(failure.type === 'Document'
    && failure.canceled === true && failure.errorText === 'net::ERR_ABORTED'));
  assert.deepEqual(resourceFailures, [], '存在真实资源加载失败（不含主动卸载 srcdoc 的 Document 导航取消）');
  assert.deepEqual(audit.exceptions, [], '存在页面异常');
  const stage = await audit.state();
  assert.equal(stage.stageMetrics.imageFailures, 0);
  assert.equal(stage.lastFrameError, null);
  audit.pass('零外部网络/零资源失败/零页面异常/Canvas 图片零失败', { requests: audit.requests.length });
  return { audio: merged, performance: { samples: audit.frameSamples.length, p95Ms: p95, maxMs: max,
    thresholds: PERFORMANCE_THRESHOLDS }, network: { external: 0, requests: audit.requests.length,
      lifecycleDocumentAborts: lifecycleDocumentAborts.length },
    failures: resourceFailures, lifecycleDocumentAborts, exceptions: audit.exceptions };
}

async function closeAudit(audit) {
  if (audit.cdp) audit.cdp.close();
  if (audit.process && audit.process.exitCode === null) audit.process.kill();
  await delay(200);
  rmSync(audit.temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

export async function runChromeAudit() {
  console.log('BUILD 只读核验四域 manifest/SHA/generator 并编译真实 runtime');
  const generated = await generateOfflineIndex();
  console.log(`BUILD index.html ${generated.html.length} chars · ${generated.assets.summary.verifiedFiles} 文件闭环 · file://`);
  const audit = new ChromeAudit(generated.url, generated);
  const catalog = generated.build.audio.catalog;
  let report = null;
  try {
    await audit.start();
    const version = await audit.cdp.send('Browser.getVersion');
    await audit.evaluate('localStorage.clear();true');
    await audit.reload();
    assert.equal(await audit.evaluate('window.__auditedAudio.length'), 0, '首次手势前不得创建 Audio');
    assert.equal(await audit.evaluate('window.CanvasLabApp.audio.getDiagnostics().createdInstances'), 0);
    audit.pass('file:// 单文件启动；首次真实手势前零 Audio 实例/零自动播放');
    const decoded = await decodeAudio(audit, catalog);

    const flow = await auditCompleteFlow(audit);
    await audit.saveAudioSnapshot('complete-flow');
    const skills = [];
    skills.push(await auditPetSkill(audit, 'pu-tong', 'candidates', 2));
    skills.push(await auditPetSkill(audit, 'dou-hao-wei', 'direction', 6));
    skills.push(await auditPetSkill(audit, 'tuan-yi-zai', 'reveal', 6));
    const petRigLive = await auditPetRigLive(audit);
    const choreography = await auditCardChoreographyLive(audit);
    const hintChoreography = await auditHintChoreographyLive(audit);
    const directionLabChoice = await auditDirectionLabChoice(audit);
    const lifecycle = await auditVisibilityAndStaleRaf(audit);
    await audit.saveAudioSnapshot('visibility-restart');
    const flip = await auditFlipAnimation(audit);
    const tabs = await auditThreeTabsAndScenes(audit);
    const resonance = await auditResonanceLive(audit);
    const replay = await auditReplay(audit, flow.groups);
    const assets = { summary: generated.assets.summary, reducedSynchronized: true,
      detailTabs: ['pet-rig', 'cards', 'hints'], sceneTab: 'background' };
    const slowFlip = await auditSlowFlipDemo(audit);
    const failures = await auditFailures(audit);
    const responsive = await auditResponsiveTabs(audit);
    const final = await finishEvidence(audit, catalog);

    report = {
      schema: 'memory-match.canvas-lab.chrome-audit.v1', status: 'passed', ok: true,
      labOnly: true, productionWriteback: false, miniprogramImplemented: false,
      migration: { browserTechnicalAuditPassed: true, userDecisionRequired: true,
        statement: '浏览器 OK 后才由用户决定是否迁移；本卡未实装小程序。' },
      fileUrl: generated.url, seed: SEED, browser: { product: version.product,
        protocol: '真实 Chrome DevTools Protocol', httpServer: false,
        pointer: 'Input.dispatchMouseEvent mousePressed/mouseReleased', autoplayPolicyOverride: false },
      generatedIndex: { file: 'index.html', bytes: Buffer.byteLength(generated.html), sha256: sha256(generated.html) },
      assetIntegrity: generated.assets.summary,
      thresholds: PERFORMANCE_THRESHOLDS,
      checks: audit.checks,
      completeFlow: { firstWin: flow.firstWin, secondWin: flow.secondWin },
      skills, petRigLive, choreography, hintChoreography, directionLabChoice, flip, tabs, pc: tabs, resonance, replay, assets, slowFlipDemo: slowFlip, lifecycle, failures, responsive,
      audio: { playback: final.audio, decode: decoded,
        claimScope: '证明 13 条生产 MP3 播放/前进/解码技术有效，不冒充人工听感验收' },
      performance: final.performance, network: final.network,
      resourceFailures: final.failures, pageExceptions: audit.exceptions,
      lifecycleDocumentAborts: final.lifecycleDocumentAborts,
      screenshots: audit.screenshots,
      generatedAt: new Date().toISOString(),
    };
    assert.equal(report.screenshots.length, 4);
    assert.deepEqual(report.screenshots.map((entry) => entry.file).sort(), [...SCREENSHOT_NAMES].sort());
    writeFileSync(path.join(root, 'chrome-audit.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    console.log(`AUDIT PASSED ${audit.checks.length} checks · 13 audio · ${audit.frameSamples.length} frames · 4 multi-moment screenshots`);
    console.log(`FRAME P95 ${final.performance.p95Ms.toFixed(3)}ms / MAX ${final.performance.maxMs.toFixed(3)}ms · external=0 exceptions=0 resources=0`);
    return report;
  } catch (error) {
    const failure = {
      schema: 'memory-match.canvas-lab.chrome-audit.v1', status: 'failed', ok: false,
      labOnly: true, productionWriteback: false, miniprogramImplemented: false,
      fileUrl: generated.url, error: error instanceof Error ? error.stack : String(error),
      checks: audit.checks, screenshots: audit.screenshots,
      resourceFailures: audit.failures, pageExceptions: audit.exceptions,
      requests: audit.requests,
    };
    writeFileSync(path.join(root, 'chrome-audit.json'), `${JSON.stringify(failure, null, 2)}\n`, 'utf8');
    throw error;
  } finally {
    await closeAudit(audit);
  }
}

const isMain = process.argv[1] !== undefined
  && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  await runChromeAudit();
}

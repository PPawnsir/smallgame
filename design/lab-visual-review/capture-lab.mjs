// 双尺寸 Canvas Lab 同状态视觉基准采集（LAB ONLY · 不改生产运行时）。
// 基准源：design/canvas-lab/index.html（现有真实构建产物；其 SHA 必须与
// design/canvas-lab/chrome-audit.json 的 generatedIndex.sha256 一致才允许采集，
// 本脚本不重建也不写 canvas-lab 目录）与五组既有证据图（overview 双尺寸总览 /
// flip / camp / replay / assets，仅为参考登记 SHA/bytes/尺寸，禁止复制冒充本轮）。
// 采集纪律复用 design/canvas-lab：findChrome 真实 Chrome/CDP、
// Input.dispatchMouseEvent 真实指针局面操作、Page.captureScreenshot 逐状态真实
// 截图、页内 Chrome Canvas 纵向带标签合成；0.25× timeScale 仅为相位截图留窗。
// 产物：lab-baseline-390x844.png / lab-baseline-320x568.png（同状态联系表）与
// baseline-manifest.json（逐状态 seed/level/pet/phase/timestamp/viewport、源 SHA、
// 截图尺寸 + 可执行校验 verifyBaseline），供第 5 张逐状态并排对拍。
// Chrome 证据明确仅为 Lab 参考，不宣称微信开发者工具/真机验收通过。
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findChrome } from '../canvas-lab/chrome-audit.mjs';
import { DEFAULT_ASSET_CONFIG } from '../canvas-lab/asset-preview.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const canvasLabRoot = path.resolve(root, '../canvas-lab');
const INDEX_FILE = path.join(canvasLabRoot, 'index.html');
const CHROME_AUDIT_FILE = path.join(canvasLabRoot, 'chrome-audit.json');
const MANIFEST_FILE = path.join(root, 'baseline-manifest.json');
const SEED = DEFAULT_ASSET_CONFIG.seed;
const DPR = 2;
const SHEET_HEADER_HEIGHT = 64;
const SHEET_ROW_LABEL_HEIGHT = 42;
export {
  DPR, MANIFEST_FILE, REFERENCE_GROUPS, REQUIRED_ROW_IDS, SEED,
  SHEET_HEADER_HEIGHT, SHEET_ROW_LABEL_HEIGHT, VIEWPORTS,
};
const VIEWPORTS = Object.freeze([
  Object.freeze({ width: 390, height: 844, file: 'lab-baseline-390x844.png' }),
  Object.freeze({ width: 320, height: 568, file: 'lab-baseline-320x568.png' }),
]);
/** 唯一参考基准：五组既有证据图（overview 组含 390×844 与 320×568 双尺寸）。 */
const REFERENCE_GROUPS = Object.freeze([
  Object.freeze({ id: 'overview', images: Object.freeze(['canvas-lab-390x844.png', 'canvas-lab-320x568.png']) }),
  Object.freeze({ id: 'flip', images: Object.freeze(['canvas-lab-flip-390x844.png']) }),
  Object.freeze({ id: 'camp', images: Object.freeze(['canvas-lab-camp-390x844.png']) }),
  Object.freeze({ id: 'replay', images: Object.freeze(['canvas-lab-replay-390x844.png']) }),
  Object.freeze({ id: 'assets', images: Object.freeze(['canvas-lab-assets-390x844.png']) }),
]);
const PETS = [
  { id: 'pu-tong', label: '蒲瞳' },
  { id: 'dou-hao-wei', label: '逗号尾' },
  { id: 'tuan-yi-zai', label: '团翼仔' },
];
/** 同状态联系表行序（两尺寸一致；采集顺序即呈现顺序）。 */
const REQUIRED_ROW_IDS = Object.freeze([
  'preview', 'scene-l1-floating-island', 'first-flip',
  'scene-l4-mint-forest', 'scene-l7-starry-camp',
  'pu-tong-casting', 'pu-tong-active', 'pu-tong-resolve',
  'dou-hao-wei-casting', 'dou-hao-wei-active', 'footprints-before-reveal',
  'dou-hao-wei-resolve', 'footprints-after-reveal',
  'tuan-yi-zai-casting', 'tuan-yi-zai-active', 'tuan-yi-zai-resolve',
  'collection', 'level-select', 'win', 'camp', 'lose',
]);

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function pngInfo(bytes) {
  assert.ok(bytes.length > 5000 && bytes.subarray(1, 4).toString('ascii') === 'PNG', '非真实 PNG');
  return { bytes: bytes.length, sha256: sha256(bytes), width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** CDP WebSocket 连接（与 design/canvas-lab/chrome-audit.mjs 同款纪律）。 */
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
      }, 60000);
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

/** 真实 Chrome 采集器：临时 profile、无 HTTP 服务、真实指针与截图（Lab 参考专用）。 */
class LabCapture {
  constructor(url) {
    this.url = url;
    this.requests = [];
    this.exceptions = [];
    this.resourceFailures = [];
    this.closed = false;
  }

  async start() {
    let stderr = '';
    this.temporary = mkdtempSync(path.join(tmpdir(), 'lab-visual-review-'));
    this.profile = path.join(this.temporary, 'profile');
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
    const version = await this.cdp.send('Browser.getVersion');
    this.chromeProduct = version.product;
    const { targetId } = await this.cdp.send('Target.createTarget', { url: 'about:blank' });
    ({ sessionId: this.sessionId } = await this.cdp.send('Target.attachToTarget', { targetId, flatten: true }));
    for (const domain of ['Page', 'Runtime', 'Network']) await this.cdp.send(`${domain}.enable`, {}, this.sessionId);
    // 关键：headless 默认 prefers-reduced-motion 可能=reduce，会让
    // sceneFrameNeedsContinuousFrames 恒 false（RAF 永不调度、帧时间戳冻结）。
    await this.media('no-preference');
    this.cdp.on('Network.requestWillBeSent', (params) => this.requests.push(params.request.url));
    this.cdp.on('Network.loadingFailed', (params) => this.resourceFailures.push(params));
    this.cdp.on('Runtime.exceptionThrown', (params) => this.exceptions.push(params.exceptionDetails));
  }

  async evaluate(expression) {
    const result = await this.cdp.send('Runtime.evaluate', {
      expression, returnByValue: true, awaitPromise: true, userGesture: true,
    }, this.sessionId);
    if (result.exceptionDetails) throw new Error(`页面执行失败：${JSON.stringify(result.exceptionDetails)}`);
    return result.result?.value;
  }

  async waitFor(expression, label, attempts = 800) {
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
    // 防回归：reducedMotion=true 会让 needsContinuousFrames 恒 false（RAF 冻结）。
    assert.equal(await this.evaluate('window.CanvasLabApp.getState().reducedMotion'), false,
      '页面不得以减少动态启动（须 setEmulatedMedia no-preference）');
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

  /** 与 chrome-audit 同款：显式声明系统减少动态偏好（headless 默认可能为 reduce）。 */
  async media(value) {
    await this.cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value }],
    }, this.sessionId);
  }

  async setModeReal() {
    await this.evaluate("(function(){var s=document.getElementById('mode-select');s.value='real';s.dispatchEvent(new Event('change'));return true;})()");
    await this.waitFor("window.CanvasLabApp.getState().mode==='real'", '切换真实关卡模式');
  }

  async setModeFree() {
    await this.evaluate("(function(){var s=document.getElementById('mode-select');s.value='free';s.dispatchEvent(new Event('change'));return true;})()");
    await this.waitFor("window.CanvasLabApp.getState().mode==='free'", '切换自由演示模式');
  }

  async realClick(selector) {
    const box = await this.evaluate(`(function(){var el=document.querySelector(${JSON.stringify(selector)});if(!el||el.disabled)return null;el.scrollIntoView({block:'center',inline:'center',behavior:'instant'});var r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,width:r.width,height:r.height};})()`);
    assert.ok(box && box.width > 0 && box.height > 0, `真实点击目标不可用 ${selector}`);
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y, button: 'none' }, this.sessionId);
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 }, this.sessionId);
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 }, this.sessionId);
    await delay(90);
  }

  /** 真实指针点卡：坐标来自真实 sceneFrame 命中几何（同 chrome-audit 纪律）。 */
  async realCardClick(cardId) {
    const point = await this.evaluate(`(function(){
    var app=window.CanvasLabApp,frame=app.host.frame,index=frame.board.cards.findIndex(function(card){return card.id===${JSON.stringify(cardId)};});
    if(index<0)return null;var rect=app.runtime.sceneFrame.cardRectAt(frame.layout,index),canvas=document.getElementById('stage-canvas');
    var x=rect.x+rect.width/2,y=rect.y+rect.height/2,b=canvas.getBoundingClientRect();
    var clientX=b.left+x*b.width/frame.width,clientY=b.top+y*b.height/frame.height;
    window.scrollTo({top:window.scrollY+clientY-window.innerHeight/2,behavior:'instant'});
    b=canvas.getBoundingClientRect();var px=b.left+x*b.width/frame.width,py=b.top+y*b.height/frame.height;
    return {x:px,y:py,inViewport:px>=0&&px<=innerWidth&&py>=0&&py<=innerHeight};})()`);
    assert.ok(point && point.inViewport === true, `卡牌 ${cardId} 指针坐标不在当前视口内 ${JSON.stringify(point)}`);
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point, button: 'none' }, this.sessionId);
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 }, this.sessionId);
    await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 }, this.sessionId);
    await delay(80);
  }

  async state() {
    return this.evaluate(`(function(){var s=window.CanvasLabApp.getState(),g=s.game;return {mode:s.mode,scene:s.scene,level:s.level,
    status:g.status,failureReason:g.failureReason||null,moves:g.moves,
    selectedIds:g.selectedIds.slice(),showResult:s.showResult,showPetCollection:s.showPetCollection,
    petCollectionMode:s.petCollectionMode,showLevelSelect:s.showLevelSelect,
    activePetId:s.petMeta.activePetId,skillPhase:s.skillPhase,
    cards:g.cards.map(function(c){return {id:c.id,symbol:c.symbol,isMatched:c.isMatched,isFlipped:c.isFlipped};})};})()`);
  }

  /** 逐状态摘要（进 manifest，供对拍核对局面语义）。 */
  async digest() {
    return this.evaluate(`(function(){var s=window.CanvasLabApp.getState(),g=s.game,dl=s.app.directionLab||{};
    return {mode:s.mode,status:g.status,failureReason:g.failureReason||null,level:s.level,scene:s.scene,
    pet:s.petMeta.activePetId,skillPhase:s.skillPhase,petRigPhase:s.app.petRig?s.app.petRig.phase:null,
    directionLab:{active:dl.active===true,revealed:dl.revealed===true,pathCount:dl.pathCount?dl.pathCount.total:null},
    selectedCount:g.selectedIds.length,matchedCount:g.cards.filter(function(c){return c.isMatched;}).length,
    moves:g.moves,showResult:s.showResult,showPetCollection:s.showPetCollection,
    petCollectionMode:s.petCollectionMode,showLevelSelect:s.showLevelSelect};})()`);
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

  async captureViewportPng() {
    const viewport = await this.evaluate('({width:innerWidth,height:innerHeight,x:scrollX,y:scrollY,dpr:devicePixelRatio||1})');
    const result = await this.cdp.send('Page.captureScreenshot', {
      format: 'png', fromSurface: true, captureBeyondViewport: true,
      clip: { x: viewport.x, y: viewport.y, width: viewport.width, height: viewport.height, scale: 1 / viewport.dpr },
    }, this.sessionId);
    return { data: result.data, viewport, bytes: Buffer.from(result.data, 'base64') };
  }

  /** PetRig 演出相位窗口等待（choreography phase + 进度比例；timeScale 0.25 留窗）。 */
  async waitPhase(petId, phase, fraction) {
    await this.waitFor(`(function(){var f=window.CanvasLabApp.host.frame,r=f&&f.petRig,c=r&&r.choreography;
    return !!(r&&r.petId===${JSON.stringify(petId)}&&c&&c.phase===${JSON.stringify(phase)}
    &&(c.timestamp-c.startedAt)/Math.max(1,c.durationMs)>=${fraction});})()`, `${petId} ${phase}@${fraction}`);
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    try { await this.cdp.send('Browser.close'); } catch { /* already gone */ }
    try { this.cdp.close(); } catch { /* already gone */ }
    if (this.process && this.process.exitCode === null) this.process.kill();
    await delay(200);
    try { rmSync(this.temporary, { recursive: true, force: true }); } catch { /* best effort */ }
  }

  /** 页内 Chrome Canvas 纵向合成带标签联系表（真实 Page.captureScreenshot 逐行）。 */
  async composeBaselineSheet(rows, meta) {
    const payload = rows.map((row) => ({
      label: row.label,
      meta: `${row.id} · seed ${SEED} · ${row.timestamp}`,
      data: row.data,
    }));
    const header = {
      line1: 'Canvas Lab 视觉基准 · LAB ONLY · Chrome/CDP 参考 · 非微信验收',
      line2: `${meta.width}×${meta.height}@${DPR} · seed ${SEED} · 源SHA ${meta.sourceSha.slice(0, 12)} · 采集 ${meta.capturedAt} · ${rows.length} 状态`,
    };
    const data = await this.evaluate(`(async function(){var header=${JSON.stringify(header)},rows=${JSON.stringify(payload)};
    var images=await Promise.all(rows.map(function(row){return new Promise(function(resolve,reject){var img=new Image();img.onload=function(){resolve({row:row,img:img});};img.onerror=reject;img.src='data:image/png;base64,'+row.data;});}));
    var width=images[0].img.naturalWidth;
    for(var i=1;i<images.length;i+=1){if(images[i].img.naturalWidth!==width)throw new Error('行宽不一致');}
    var headerH=${SHEET_HEADER_HEIGHT},rowH=images[0].img.naturalHeight+${SHEET_ROW_LABEL_HEIGHT};
    var canvas=document.createElement('canvas');canvas.width=width;canvas.height=headerH+rowH*images.length;
    var ctx=canvas.getContext('2d');
    ctx.fillStyle='#102e29';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle='#ffd98c';ctx.font='700 17px Microsoft YaHei, sans-serif';ctx.textAlign='left';
    ctx.fillText(header.line1,14,26);
    ctx.fillStyle='#c8dbcb';ctx.font='12px Microsoft YaHei, sans-serif';
    ctx.fillText(header.line2,14,47);
    images.forEach(function(entry,index){var y=headerH+index*rowH;
    ctx.fillStyle=index%2?'#0d2b33':'#0f3139';ctx.fillRect(0,y,width,${SHEET_ROW_LABEL_HEIGHT});
    ctx.fillStyle='#f7f4ea';ctx.font='700 15px Microsoft YaHei, sans-serif';
    ctx.fillText((index+1)+' / '+entry.row.label,12,y+17);
    ctx.fillStyle='#9fbfa8';ctx.font='11px Microsoft YaHei, sans-serif';
    ctx.fillText(entry.row.meta,12,y+33);
    ctx.drawImage(entry.img,0,y+${SHEET_ROW_LABEL_HEIGHT});});
    return canvas.toDataURL('image/png').split(',')[1];})()`);
    const buffer = Buffer.from(data, 'base64');
    return { buffer, ...pngInfo(buffer) };
  }
}

/** 采集一个视口的同状态联系表行（真实指针局面操作 + 逐状态断言）。 */
async function collectRows(lab, viewport) {
  const { width, height } = viewport;
  const rows = [];
  async function captureRow(id, label, extra = {}) {
    await lab.evaluate("(function(){var c=document.getElementById('stage-canvas');if(c)c.scrollIntoView({block:'center',inline:'center',behavior:'instant'});return true;})()");
    await delay(80);
    const capture = await lab.captureViewportPng();
    const digest = await lab.digest();
    const info = pngInfo(capture.bytes);
    const row = {
      id, label, seed: SEED, ...extra, timestamp: new Date().toISOString(),
      viewport: { width, height, dpr: DPR }, digest,
      screenshot: { width: info.width, height: info.height, bytes: info.bytes, sha256: info.sha256 },
      data: capture.data,
    };
    rows.push(row);
    console.log(`ROW ${width}x${height} ${id} · ${label} · ${info.bytes} bytes`);
    return row;
  }

  // ---------- A. 真实关卡全新进度：预览 / 首翻 / L1 场景 ----------
  await lab.evaluate('localStorage.clear();true');
  await lab.reload();
  await lab.setModeReal();
  await lab.waitFor("window.CanvasLabApp.getState().game.status==='preview'", 'L1 预览状态');
  const previewRow = await captureRow('preview', '预览倒计时 · L1', { level: 1, pet: null, phase: 'preview' });
  assert.equal(previewRow.digest.status, 'preview', '预览行须为真实 preview 状态');
  await lab.waitStatus('playing');
  const sceneL1 = await captureRow('scene-l1-floating-island', 'L1 · 浮岛晨光', { level: 1, pet: null, phase: 'scene' });
  assert.equal(sceneL1.digest.scene, 'floating-island', 'L1 默认浮岛晨光');
  assert.equal(sceneL1.digest.status, 'playing');
  const groups = await lab.pairGroups();
  await lab.realCardClick(groups[0][0]);
  await lab.waitFor(`(function(){var s=window.CanvasLabApp.getState(),f=window.CanvasLabApp.host.frame;
  return s.game.selectedIds.indexOf(${JSON.stringify(groups[0][0])})>=0&&(f.cardFlips||[]).every(function(p){return p.progress>=1;});})()`, '首翻翻面走完');
  const flipRow = await captureRow('first-flip', '首翻一张 · L1', { level: 1, pet: null, phase: 'first-flip', cardId: groups[0][0] });
  assert.equal(flipRow.digest.selectedCount, 1, '首翻行须恰有一张选中面朝上');
  // 失配盖回，清空选择（真实规则链，非脚本改状态）。
  const st = await lab.state();
  const flipped = st.cards.find((card) => card.id === groups[0][0]);
  const mismatchCard = st.cards.find((card) => !card.isMatched && card.id !== groups[0][0] && card.symbol !== flipped.symbol);
  assert.ok(mismatchCard, 'L1 缺少失配卡');
  await lab.realCardClick(mismatchCard.id);
  await lab.waitFor("window.CanvasLabApp.getState().game.selectedIds.length===0", '失配真实盖回');

  // ---------- B. 自由演示：L4 / L7 场景（set-scene 真实意图通道） ----------
  await lab.setModeFree();
  await lab.realClick('#level-choice-4');
  await lab.waitFor("window.CanvasLabApp.getState().level===4", '自由演示切 L4');
  await lab.waitStatus('playing');
  await lab.evaluate("window.CanvasLabApp.dispatch('set-scene',{scene:'mint-forest'});true");
  await lab.waitFor("window.CanvasLabApp.getState().scene==='mint-forest'", 'L4 薄荷林地');
  const sceneL4 = await captureRow('scene-l4-mint-forest', 'L4 · 薄荷林地', { level: 4, pet: null, phase: 'scene' });
  assert.equal(sceneL4.digest.scene, 'mint-forest');
  assert.equal(sceneL4.digest.level, 4);
  await lab.realClick('#level-choice-7');
  await lab.waitFor("window.CanvasLabApp.getState().level===7", '自由演示切 L7');
  await lab.waitStatus('playing');
  await lab.evaluate("window.CanvasLabApp.dispatch('set-scene',{scene:'starry-camp'});true");
  await lab.waitFor("window.CanvasLabApp.getState().scene==='starry-camp'", 'L7 星夜营地');
  const sceneL7 = await captureRow('scene-l7-starry-camp', 'L7 · 星夜营地', { level: 7, pet: null, phase: 'scene' });
  assert.equal(sceneL7.digest.scene, 'starry-camp');
  assert.equal(sceneL7.digest.level, 7);

  // ---------- C. L6 三宠 casting/active/resolve + 真假足迹揭示前后 ----------
  await lab.realClick('#level-choice-6');
  await lab.waitFor("window.CanvasLabApp.getState().level===6", '自由演示切 L6');
  await lab.waitStatus('playing');
  for (const pet of PETS) {
    await lab.realClick(`#pet-choice-${pet.id}`);
    await lab.waitFor(`window.CanvasLabApp.getState().petMeta.activePetId===${JSON.stringify(pet.id)}`, `${pet.label} 已携带`);
    await lab.waitStatus('playing');
    // 0.25× 仅为相位截图留窗（同 chrome-audit 纪律），采集完恢复 1×。
    await lab.evaluate("window.CanvasLabApp.dispatch('set-time-scale',{value:0.25});true");
    const first = (await lab.state()).cards.find((card) => !card.isFlipped && !card.isMatched);
    assert.ok(first, `${pet.id} 缺少可首翻卡`);
    await lab.realCardClick(first.id);
    await lab.waitFor(`(function(){var s=window.CanvasLabApp.getState(),f=window.CanvasLabApp.host.frame;
    return s.game.selectedIds.indexOf(${JSON.stringify(first.id)})>=0&&(f.cardFlips||[]).every(function(p){return p.progress>=1;});})()`, `${pet.id} 首翻走完`);
    await lab.realClick('#button-skill');
    await lab.waitFor("window.CanvasLabApp.getState().skillPhase==='casting'", `${pet.id} 控制器 casting`);
    await lab.waitPhase(pet.id, 'casting', 0.5);
    let row = await captureRow(`${pet.id}-casting`, `${pet.label} casting`, { level: 6, pet: pet.id, phase: 'casting' });
    assert.equal(row.digest.petRigPhase, 'casting', `${pet.id} casting 行相位`);
    assert.equal(row.digest.pet, pet.id);
    await lab.waitPhase(pet.id, 'active', 0.5);
    row = await captureRow(`${pet.id}-active`, `${pet.label} active`, { level: 6, pet: pet.id, phase: 'active' });
    assert.equal(row.digest.petRigPhase, 'active', `${pet.id} active 行相位`);
    if (pet.id === 'dou-hao-wei') {
      // 揭示前：路径已落地、真路径未暴露（真假外观一致）。
      await lab.waitFor("(function(){var f=window.CanvasLabApp.host.frame,dl=f.directionLab;return !!(dl&&dl.paths.some(function(p){return p.landed>=1;})&&dl.revealed!==true);})()", '真假足迹揭示前脚印落地');
      const before = await captureRow('footprints-before-reveal', '真假足迹 · 揭示前', { level: 6, pet: pet.id, phase: 'performing' });
      assert.equal(before.digest.directionLab.active, true, '真假足迹会话在演');
      assert.equal(before.digest.directionLab.revealed, false, '揭示前不得暴露真路径');
      assert.equal(before.digest.directionLab.pathCount, 3, 'L6 一真两假三条足迹');
    }
    await lab.waitPhase(pet.id, 'resolve', 0.5);
    row = await captureRow(`${pet.id}-resolve`, `${pet.label} resolve`, { level: 6, pet: pet.id, phase: 'resolve' });
    assert.equal(row.digest.petRigPhase, 'resolve', `${pet.id} resolve 行相位`);
    if (pet.id === 'dou-hao-wei') {
      await lab.waitFor("window.CanvasLabApp.getState().app.directionLab.revealed===true", '真假足迹演完揭示');
      const after = await captureRow('footprints-after-reveal', '真假足迹 · 揭示后', { level: 6, pet: pet.id, phase: 'revealed' });
      assert.equal(after.digest.directionLab.revealed, true, '揭示后须标记真路径');
      assert.equal(after.digest.directionLab.active, true, '揭示后会话保留静态回看');
    }
    await lab.waitFor("window.CanvasLabApp.getState().skillPhase==='idle'", `${pet.id} 技能收尾`);
    await lab.evaluate("window.CanvasLabApp.dispatch('set-time-scale',{value:1});true");
  }

  // ---------- D. 真实关卡全新进度：图鉴/选关弹层、胜利、营地、失败 ----------
  await lab.evaluate('localStorage.clear();true');
  await lab.reload();
  await lab.setModeReal();
  await lab.waitStatus('playing');
  // 图鉴（readonly）与选关弹层从干净对局打开（原生控件真实点击）。
  await lab.realClick('#button-pet-collection');
  await lab.waitFor("window.CanvasLabApp.getState().showPetCollection===true&&window.CanvasLabApp.getState().petCollectionMode==='readonly'", '宠物图鉴弹层');
  const collectionRow = await captureRow('collection', '宠物图鉴弹层', { level: 1, pet: null, phase: 'collection' });
  assert.equal(collectionRow.digest.showPetCollection, true);
  assert.equal(collectionRow.digest.petCollectionMode, 'readonly');
  await lab.realClick('#button-pet-collection-close');
  await lab.realClick('#button-level-select');
  await lab.waitFor("window.CanvasLabApp.getState().showLevelSelect===true", '选关弹层');
  const levelRow = await captureRow('level-select', '选关弹层', { level: 1, pet: null, phase: 'level-select' });
  assert.equal(levelRow.digest.showLevelSelect, true);
  await lab.realClick('#button-level-select-close');
  // 胜利：真实指针全配对 → 结算弹层。
  const pairs = await lab.pairGroups();
  for (const [a, b] of pairs) {
    await lab.realCardClick(a);
    await lab.realCardClick(b);
  }
  await lab.waitStatus('won');
  await lab.waitFor("window.CanvasLabApp.getState().showResult===true", '胜利结算弹层');
  const winRow = await captureRow('win', '胜利结算弹层', { level: 1, pet: null, phase: 'won' });
  assert.equal(winRow.digest.status, 'won');
  assert.equal(winRow.digest.showResult, true);
  // 营地：胜利后从结算弹层真实进入（兑换奖励视图）。
  await lab.realClick('#button-result-camp');
  await lab.waitFor("window.CanvasLabApp.getState().petCollectionMode==='camp'", '营地弹层');
  const campRow = await captureRow('camp', '营地兑换弹层', { level: 1, pet: null, phase: 'camp' });
  assert.equal(campRow.digest.petCollectionMode, 'camp');
  assert.equal(campRow.digest.showPetCollection, true);
  await lab.realClick('#button-pet-collection-close');
  // 失败：结算弹层重开 → 真实指针 6 次失配（moves 用尽）。
  await lab.realClick('#button-result-retry');
  await lab.waitStatus('playing');
  let guard = 0;
  while ((await lab.state()).status === 'playing' && guard < 8) {
    const current = await lab.state();
    const first = current.cards.find((card) => !card.isMatched && !current.selectedIds.includes(card.id));
    const second = current.cards.find((card) => !card.isMatched && card.id !== first.id && card.symbol !== first.symbol);
    assert.ok(first && second, 'L1 缺少真实失配组合');
    await lab.realCardClick(first.id);
    await lab.realCardClick(second.id);
    guard += 1;
    if ((await lab.state()).status === 'playing') {
      await lab.waitFor("window.CanvasLabApp.getState().game.selectedIds.length===0", '失配盖回');
    }
  }
  const loseRow = await captureRow('lose', '失败结算弹层 · moves', { level: 1, pet: null, phase: 'lost' });
  assert.equal(loseRow.digest.status, 'lost', '失败行须为真实 lost 状态');
  assert.equal(loseRow.digest.failureReason, 'moves', '失败原因须为 moves 用尽');
  assert.equal(loseRow.digest.showResult, true);
  return rows;
}

function referenceImageInfo(file) {
  const bytes = readFileSync(path.join(canvasLabRoot, file));
  return { file: `../canvas-lab/${file}`, ...pngInfo(bytes) };
}

/** 采集主流程：双尺寸同状态联系表 + 基准 manifest。 */
export async function captureLabBaseline() {
  const startedAt = new Date().toISOString();
  // 唯一基准源完整性：现有 index.html 必须与 chrome-audit 记录一致（不重建、不写 canvas-lab）。
  const indexBytes = readFileSync(INDEX_FILE);
  const sourceSha = sha256(indexBytes);
  const chromeAudit = readJson(CHROME_AUDIT_FILE);
  assert.equal(chromeAudit.status, 'passed', 'chrome-audit.json 非 passed，基准源不可信');
  assert.equal(sourceSha, chromeAudit.generatedIndex.sha256,
    '基准源 index.html 与 chrome-audit.json.generatedIndex.sha256 不一致；须由主卡重建后再采集');
  assert.equal(indexBytes.length, chromeAudit.generatedIndex.bytes);
  const referenceGroups = REFERENCE_GROUPS.map((group) => ({
    id: group.id,
    images: group.images.map((file) => referenceImageInfo(file)),
  }));
  const referenceShas = new Set(referenceGroups.flatMap((group) => group.images.map((image) => image.sha256)));

  const lab = new LabCapture(pathToFileURL(INDEX_FILE).href);
  await lab.start();
  let sheets;
  try {
    sheets = [];
    for (const viewport of VIEWPORTS) {
      console.log(`VIEWPORT ${viewport.width}x${viewport.height}@${DPR} 开始采集`);
      await lab.viewport(viewport.width, viewport.height, DPR);
      await lab.navigate();
      const rows = await collectRows(lab, viewport);
      assert.deepEqual(rows.map((row) => row.id), [...REQUIRED_ROW_IDS], `${viewport.width} 行集不完整`);
      for (const row of rows) {
        assert.ok(!referenceShas.has(row.screenshot.sha256), `行 ${row.id} 不得复用历史证据图字节`);
      }
      const sheet = await lab.composeBaselineSheet(rows, {
        width: viewport.width, height: viewport.height, sourceSha,
        capturedAt: new Date().toISOString().replace('T', ' ').slice(0, 19),
      });
      assert.ok(!referenceShas.has(sheet.sha256), '联系表不得复用历史证据图字节');
      writeFileSync(path.join(root, viewport.file), sheet.buffer);
      console.log(`SHEET ${viewport.file} ${sheet.bytes} bytes · ${sheet.width}x${sheet.height}`);
      sheets.push({
        viewport: { width: viewport.width, height: viewport.height, dpr: DPR },
        file: viewport.file, bytes: sheet.bytes, sha256: sheet.sha256,
        width: sheet.width, height: sheet.height,
        composition: '本轮真实 Page.captureScreenshot 逐状态 viewport 经页内 Chrome Canvas 纵向带标签合成',
        rows: rows.map(({ data, ...rest }) => rest),
      });
    }
    assert.equal(lab.exceptions.length, 0, '采集期页面异常必须为 0');
    const nonFileRequests = lab.requests.filter((url) => !url.startsWith('file:') && !url.startsWith('data:'));
    assert.equal(nonFileRequests.length, 0, '零外联：采集期不得出现任何非 file/data 请求');
  } finally {
    await lab.close();
  }

  const finishedAt = new Date().toISOString();
  const allRows = sheets.flatMap((sheet) => sheet.rows);
  const distinctRowCaptures = new Set(allRows.map((row) => row.screenshot.sha256)).size;
  const manifest = {
    schema: 'memory-match.lab-visual-review.baseline.v1',
    labOnly: true,
    productionWriteback: false,
    wechatAcceptance: {
      claimed: false,
      statement: 'Chrome/CDP 证据仅为 Lab 参考，不代表微信开发者工具/Android/iOS 真机人工验收通过。',
    },
    purpose: '第 5 张逐状态并排对拍的双尺寸 Canvas Lab 同状态视觉基准（带标签联系表）',
    seed: SEED,
    run: {
      startedAt, finishedAt, chromeProduct: lab.chromeProduct, httpServer: false,
      pointer: 'Input.dispatchMouseEvent mousePressed/mouseReleased（真实指针）',
      screenshot: 'Page.captureScreenshot（fromSurface）',
      pageExceptions: 0, nonFileRequests: 0,
    },
    source: {
      file: '../canvas-lab/index.html', bytes: indexBytes.length, sha256: sourceSha,
      matchesChromeAudit: true,
      chromeAuditSha256: chromeAudit.generatedIndex.sha256,
      statement: '现有真实构建产物作为唯一基准源直接打开；本采集不重建、不写 design/canvas-lab。',
    },
    reusedFrom: {
      build: 'design/canvas-lab/index.html（现有真实构建产物，唯一基准源）',
      chrome: 'design/canvas-lab/chrome-audit.mjs findChrome（真实 Chrome/CDP 同款启动纪律）',
      stateOperations: 'Input.dispatchMouseEvent 真实指针 + 原生控件 change/click（同 chrome-audit 局面操作纪律）',
      composite: 'Page.captureScreenshot + 页内 Chrome Canvas 纵向带标签合成（同 chrome-audit 合成纪律）',
      timeScale: '0.25×（set-time-scale）仅为 casting/active/resolve 相位截图留窗，采集后恢复 1×',
    },
    referenceEvidence: {
      statement: '唯一基准：design/canvas-lab/index.html + 五组既有证据图（overview 组含双尺寸总览）',
      groups: referenceGroups,
    },
    sheets,
    antiFraud: {
      historicalImageReuse: 'none',
      statement: '联系表为本轮真实 Page.captureScreenshot 逐状态采集后 Chrome Canvas 合成；未复制任何历史证据图字节。',
      rowCaptures: allRows.length, distinctRowCaptures,
    },
  };
  writeFileSync(MANIFEST_FILE, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`MANIFEST ${path.basename(MANIFEST_FILE)} · ${allRows.length} rows · distinct ${distinctRowCaptures}`);
  return verifyBaseline();
}

/** 可执行校验：manifest ↔ 磁盘文件逐项一致（源 SHA、五组参考图、双尺寸联系表、
 * 行字段/时间窗、行序、防伪），供测试与后续对拍独立复跑。 */
export function verifyBaseline() {
  const manifest = readJson(MANIFEST_FILE);
  assert.equal(manifest.schema, 'memory-match.lab-visual-review.baseline.v1');
  assert.equal(manifest.labOnly, true);
  assert.equal(manifest.productionWriteback, false);
  assert.equal(manifest.wechatAcceptance.claimed, false, '不得宣称微信验收通过');

  const indexBytes = readFileSync(INDEX_FILE);
  assert.equal(sha256(indexBytes), manifest.source.sha256, '源 SHA 与磁盘 index.html 不符');
  assert.equal(indexBytes.length, manifest.source.bytes);
  const chromeAudit = readJson(CHROME_AUDIT_FILE);
  assert.equal(manifest.source.matchesChromeAudit, true);
  assert.equal(chromeAudit.generatedIndex.sha256, manifest.source.sha256, '基准源与 chrome-audit 记录脱钩');
  assert.equal(manifest.seed, chromeAudit.seed, 'seed 须与 chrome-audit 一致');

  assert.equal(manifest.referenceEvidence.groups.length, 5, '参考基准须恰为五组');
  const referenceShas = new Set();
  for (const group of manifest.referenceEvidence.groups) {
    assert.equal(group.id, REFERENCE_GROUPS.find((entry) => entry.id === group.id)?.id, '未知参考组');
    for (const image of group.images) {
      const bytes = readFileSync(path.join(canvasLabRoot, path.basename(image.file)));
      assert.equal(sha256(bytes), image.sha256, `参考证据 SHA 不符 ${image.file}`);
      assert.equal(bytes.length, image.bytes);
      assert.equal(bytes.readUInt32BE(16), image.width);
      assert.equal(bytes.readUInt32BE(20), image.height);
      referenceShas.add(image.sha256);
    }
  }

  assert.equal(manifest.sheets.length, VIEWPORTS.length);
  const startedAtMs = new Date(manifest.run.startedAt).getTime();
  const finishedAtMs = new Date(manifest.run.finishedAt).getTime();
  const sheetShas = new Set();
  let rowCount = 0;
  for (const sheet of manifest.sheets) {
    const bytes = readFileSync(path.join(root, sheet.file));
    assert.ok(bytes.subarray(1, 4).toString('ascii') === 'PNG', `${sheet.file} 非 PNG`);
    assert.equal(sha256(bytes), sheet.sha256, `${sheet.file} SHA 与 manifest 不符`);
    assert.equal(bytes.length, sheet.bytes);
    assert.equal(bytes.readUInt32BE(16), sheet.width);
    assert.equal(bytes.readUInt32BE(20), sheet.height);
    assert.equal(sheet.width, sheet.viewport.width, '联系表宽须等于视口宽');
    assert.equal(sheet.height, SHEET_HEADER_HEIGHT + sheet.rows.length * (SHEET_ROW_LABEL_HEIGHT + sheet.viewport.height),
      '联系表高须为 表头 + 行数×(标签+视口高)');
    assert.deepEqual(sheet.rows.map((row) => row.id), [...REQUIRED_ROW_IDS], `${sheet.file} 行序不完整`);
    const rowShas = sheet.rows.map((row) => row.screenshot.sha256);
    assert.ok(new Set(rowShas).size >= rowShas.length - 2, `行截图复用过多（${new Set(rowShas).size}/${rowShas.length}）`);
    for (const row of sheet.rows) {
      for (const field of ['label', 'seed', 'level', 'pet', 'phase', 'timestamp', 'viewport', 'digest', 'screenshot']) {
        assert.ok(row[field] !== undefined, `${sheet.file} 行 ${row.id} 缺字段 ${field}`);
      }
      assert.equal(row.seed, manifest.seed);
      assert.equal(row.viewport.width, sheet.viewport.width);
      assert.equal(row.viewport.dpr, sheet.viewport.dpr);
      assert.equal(row.screenshot.width, sheet.viewport.width, '行截图宽须等于视口宽');
      assert.equal(row.screenshot.height, sheet.viewport.height, '行截图高须等于视口高');
      const ts = new Date(row.timestamp).getTime();
      assert.ok(Number.isFinite(ts) && ts >= startedAtMs && ts <= finishedAtMs, `行 ${row.id} 时间戳须在本轮采集窗口内`);
      assert.ok(!referenceShas.has(row.screenshot.sha256), `行 ${row.id} 复用了历史证据图`);
    }
    assert.ok(!referenceShas.has(sheet.sha256), `${sheet.file} 复用了历史证据图`);
    assert.ok(!sheetShas.has(sheet.sha256), '两尺寸联系表不得字节相同');
    sheetShas.add(sheet.sha256);
    rowCount += sheet.rows.length;
  }
  // 同状态：两尺寸行序一致且逐行 seed/level/pet/phase 相同。
  const [first, second] = manifest.sheets;
  for (let index = 0; index < REQUIRED_ROW_IDS.length; index += 1) {
    assert.equal(first.rows[index].level, second.rows[index].level, `行 ${REQUIRED_ROW_IDS[index]} 两尺寸 level 不一致`);
    assert.equal(first.rows[index].pet, second.rows[index].pet, `行 ${REQUIRED_ROW_IDS[index]} 两尺寸 pet 不一致`);
    assert.equal(first.rows[index].phase, second.rows[index].phase, `行 ${REQUIRED_ROW_IDS[index]} 两尺寸 phase 不一致`);
  }
  assert.equal(manifest.antiFraud.historicalImageReuse, 'none');
  assert.equal(manifest.antiFraud.rowCaptures, rowCount);
  return {
    ok: true, rows: rowCount,
    distinctRowCaptures: manifest.antiFraud.distinctRowCaptures,
    sheets: manifest.sheets.map((sheet) => ({ file: sheet.file, width: sheet.width, height: sheet.height, rows: sheet.rows.length })),
  };
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  captureLabBaseline().then((result) => {
    console.log(`BASELINE OK · rows=${result.rows} distinct=${result.distinctRowCaptures}`);
    for (const sheet of result.sheets) console.log(`SHEET ${sheet.file} ${sheet.width}x${sheet.height} · ${sheet.rows} rows`);
  }).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

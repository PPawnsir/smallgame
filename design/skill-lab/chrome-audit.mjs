// 真实 Chrome/CDP 审计：只启动临时浏览器，不启动 HTTP 服务。
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const pagePath = path.join(root, 'index.html');
const pageUrl = pathToFileURL(pagePath).href;
const temporary = mkdtempSync(path.join(root, '.chrome-audit-'));
const profile = path.join(temporary, 'profile');
const downloads = path.join(temporary, 'downloads');
mkdirSync(downloads, { recursive: true });
const checks = [];
const requests = [];
const exceptions = [];
const directions = ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'];
// 宠物清单/技能 kind 从页面真实 PET_CATALOG 与 PET_SKILL_PRESENTATIONS 动态读取；
// 审计脚本不写死任何宠物 id 或数量。
let catalogPets = [];
// 音频清单与 build.mjs 同源：用于交叉核对 Chrome 报告的每条素材时长。
const audioManifest = JSON.parse(readFileSync(path.join(root, 'audio', 'manifest.json'), 'utf8'));

function petByKind(kind) {
  const pet = catalogPets.find((entry) => entry.kind === kind);
  if (!pet) throw new Error(`当前宠物目录缺少 kind=${kind} 的宠物`);
  return pet.id;
}

let cdp;
let sessionId;
let chromeProcess;

function findChrome() {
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
  function send(method, params = {}, session) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 20000);
      pending.set(id, { resolve, reject, timeout });
      socket.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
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

async function evaluate(expression) {
  const result = await cdp.send('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true, userGesture: true,
  }, sessionId);
  if (result.exceptionDetails) throw new Error(`页面执行失败：${JSON.stringify(result.exceptionDetails)}`);
  return result.result?.value;
}

async function waitFor(expression, label) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (await evaluate(expression) === true) return;
    await delay(25);
  }
  throw new Error(`等待超时：${label}`);
}

async function click(selector) {
  const ok = await evaluate(`(function(){var el=document.querySelector(${JSON.stringify(selector)});if(!el)return false;el.click();return true;})()`);
  assert.equal(ok, true, `missing click target ${selector}`);
}

// 真实用户手势点击：Input.dispatchMouseEvent 走浏览器输入管线（mousePressed/mouseReleased
// clickCount=1 构成真实 click 事件与用户激活），不依赖 Runtime.evaluate 的 userGesture 标记，
// 也不使用任何 --autoplay-policy 覆盖。音频播放的首次手势必须来自这里。
async function realClick(selector) {
  const box = await evaluate(`(function(){var el=document.querySelector(${JSON.stringify(selector)});if(!el)return null;el.scrollIntoView({block:'center',inline:'center'});var r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,width:r.width,height:r.height};})()`);
  assert.ok(box && box.width > 0 && box.height > 0, `missing real click target ${selector}`);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y, button: 'none' }, sessionId);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 }, sessionId);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 }, sessionId);
  await delay(60);
}

async function setValue(id, value) {
  const ok = await evaluate(`(function(){var el=document.getElementById(${JSON.stringify(id)});if(!el)return false;el.value=${JSON.stringify(String(value))};el.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`);
  assert.equal(ok, true, `missing input ${id}`);
}

async function snapshot() {
  return evaluate('window.SkillLab.getState()');
}

function pass(name, detail = {}) {
  checks.push({ name, ok: true, ...detail });
  console.log(`PASS ${name}`);
}

async function startChrome() {
  let stderr = '';
  chromeProcess = spawn(findChrome(), [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--no-default-browser-check', '--disable-background-networking',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  chromeProcess.stderr.on('data', (chunk) => { stderr += String(chunk); });
  const portFile = path.join(profile, 'DevToolsActivePort');
  let content = '';
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (existsSync(portFile)) {
      try { content = readFileSync(portFile, 'utf8').trim(); } catch { /* Windows transient lock */ }
      if (content) break;
    }
    if (chromeProcess.exitCode !== null) throw new Error(`Chrome 启动失败：${stderr}`);
    await delay(50);
  }
  const [port, browserPath] = content.split(/\r?\n/);
  assert.ok(port && browserPath, `DevToolsActivePort unavailable: ${stderr}`);
  cdp = await connect(`ws://127.0.0.1:${port}${browserPath}`);
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  ({ sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true }));
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Network.enable', {}, sessionId);
  cdp.on('Network.requestWillBeSent', (params) => requests.push({ url: params.request.url, type: params.type }));
  cdp.on('Runtime.exceptionThrown', (params) => exceptions.push(params.exceptionDetails));
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 390, height: 844, deviceScaleFactor: 1, mobile: false, screenWidth: 390, screenHeight: 844,
  }, sessionId);
  // headless Chrome 缺省 prefers-reduced-motion: reduce（会让全部演出动画计算出 none）。
  // 审计基线强制 no-preference 对齐真实交互 Chrome；reduced-motion 审计再显式切换。
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }, sessionId);
  assert.equal(await evaluate("window.matchMedia('(prefers-reduced-motion: reduce)').matches"), false, '审计基线须为 prefers-reduced-motion: no-preference');
  await cdp.send('Page.navigate', { url: pageUrl }, sessionId);
  await waitFor("document.readyState==='complete'&&window.__SKILL_LAB_READY__===true", 'file:// lab ready');
  await evaluate("Promise.all(Array.from(document.images).map(function(img){return img.complete?Promise.resolve():new Promise(function(resolve){img.addEventListener('load',resolve,{once:true});img.addEventListener('error',resolve,{once:true});});}))");
  // 只读 src setter 探针：包装 HTMLImageElement.prototype.src（登记后调用原 setter、
  // 不改任何行为），证明跨相位/render 没有对相同 data URI 重复赋值。
  // 必须在一切游戏/试听交互之前安装。
  assert.equal(await evaluate(srcProbeScript), 'patched', 'companion src 只读探针须在一切交互前安装');
  assert.equal(await evaluate("location.protocol"), 'file:');
  assert.equal(await evaluate("document.querySelectorAll('#level option').length"), 10);
  catalogPets = await evaluate('window.SkillLabProduction.pets.PET_CATALOG.map(function(pet){return {id:pet.id,kind:window.SkillLabProduction.viewModels.PET_SKILL_PRESENTATIONS[pet.id].kind};})');
  assert.ok(Array.isArray(catalogPets) && catalogPets.length >= 1, '页面必须暴露真实 PET_CATALOG');
  assert.equal(await evaluate("document.querySelectorAll('#pet-tabs img').length"), catalogPets.length);
  assert.equal(await evaluate("Array.from(document.querySelectorAll('#pet-tabs img')).every(function(img){return img.complete&&img.naturalWidth>0&&img.src.indexOf('data:image/png;base64,')===0;})"), true);
  // 页面加载后即断言零音频播放：无 Audio 元素、面板无播放态、无自动播放。
  const audioAtLoad = await evaluate('window.SkillLabAudio.getState()');
  assert.equal(audioAtLoad.materialCount, 15);
  assert.equal(audioAtLoad.playOnlyByUserClick, true);
  assert.deepEqual(audioAtLoad.playingIds, []);
  assert.equal(audioAtLoad.currentId, null);
  assert.deepEqual(audioAtLoad.states, []);
  assert.equal(await evaluate("document.querySelectorAll('audio').length"), 0);
  assert.equal(await evaluate("document.getElementById('audio-now-state').textContent"), '未播放（等待用户点击）');
  pass('页面加载后零音频播放：无 Audio 元素、无自动播放、等待用户手势');
  pass('file:// 直接打开、classic runtime、10关与目录宠物内嵌 PNG');
}

async function auditDeterminism() {
  // 任何交互改变它之前：缺省效果时长 3000ms，慢放预设按钮只有 3000ms（默认）高亮。
  const first = await snapshot();
  assert.equal(first.effectDuration, 3000, '缺省效果时长须为 3000ms');
  assert.equal(await evaluate("document.getElementById('effect-duration').value"), '3000', '效果时长输入框缺省须为 3000');
  const initialPresets = await evaluate("(function(){return Array.from(document.querySelectorAll('[data-effect-duration]')).map(function(b){return {ms:Number(b.dataset.effectDuration),pressed:b.getAttribute('aria-pressed'),active:b.classList.contains('active')};});})()");
  assert.deepEqual(initialPresets, [
    { ms: 1200, pressed: 'false', active: false },
    { ms: 3000, pressed: 'true', active: true },
    { ms: 6000, pressed: 'false', active: false },
  ], '慢放预设初始须只有 3000ms（默认）按下并高亮');
  const fingerprint = (state) => state.game.cards.map((card) => `${card.id}:${card.symbol}`).join('|');
  await click('#restart');
  const second = await snapshot();
  assert.equal(fingerprint(first), fingerprint(second));
  assert.equal(second.game.resonanceEnergy, 1);
  assert.equal(second.game.hintUsed, false);
  await setValue('seed', Number(second.seed) + 1);
  const third = await snapshot();
  assert.notEqual(fingerprint(second), fingerprint(third));
  await setValue('seed', second.seed);
  const restored = await snapshot();
  assert.equal(fingerprint(first), fingerprint(restored));
  pass('确定性棋盘与重开复位', { seed: second.seed, cards: second.game.cards.length });
}

async function selectFirstCard() {
  const id = await evaluate("document.getElementById('anchor').value");
  await click('#first-flip');
  const state = await snapshot();
  assert.deepEqual(state.game.selectedIds, [id]);
  assert.equal(state.game.cards.find((card) => card.id === id).isFlipped, true);
  return id;
}

async function auditEmbeddedImages() {
  // 宠物 tabs、companion 与首翻水果统一走 SKILL_LAB_IMAGE_DATA 内嵌 data URI；
  // 全页不依赖任何图片文件路径，naturalWidth>0 证明真实解码成功。
  await waitFor("(function(){var img=document.getElementById('companion-image');return !!img&&img.complete&&img.naturalWidth>0&&img.src.indexOf('data:image/png;base64,')===0;})()", 'companion 内嵌 PNG');
  assert.equal(await evaluate("(function(){var img=document.getElementById('companion-image');return img.naturalWidth>0;})()"), true);
  const anchorId = await selectFirstCard();
  await waitFor("(function(){var imgs=document.querySelectorAll('#board .card.face-up img');return imgs.length>0&&Array.prototype.every.call(imgs,function(img){return img.complete&&img.naturalWidth>0&&img.src.indexOf('data:image/png;base64,')===0;});})()", '首翻水果内嵌 PNG');
  const fruitSizes = await evaluate("Array.from(document.querySelectorAll('#board .card.face-up img')).map(function(img){return {width:img.naturalWidth,height:img.naturalHeight};})");
  assert.ok(fruitSizes.length >= 1, '首翻后棋盘应渲染内嵌水果 PNG');
  assert.ok(fruitSizes.every((size) => size.width > 0 && size.height > 0), `水果 PNG naturalWidth/Height 异常：${JSON.stringify(fruitSizes)}`);
  pass('宠物 tabs、companion 与首翻水果均内嵌 data URI 且 naturalWidth>0', { petTabs: catalogPets.length, companion: 1, flippedFruits: fruitSizes.length });
  await click('#restart');
  return { petTabs: catalogPets.length, companion: 1, flippedFruits: fruitSizes.length, anchorId };
}

async function auditPet(petId, expectedKind) {
  await click(`[data-pet="${petId}"]`);
  await waitFor(`(function(){var img=document.getElementById('companion-image');return img.complete&&img.naturalWidth>0&&img.src.indexOf('data:image/png;base64,')===0;})()`, `companion ${petId} 内嵌 PNG`);
  await setValue('level', 6);
  await setValue('effect-duration', 10000);
  const anchorId = await selectFirstCard();
  await click('#use-skill');
  const used = await snapshot();
  assert.equal(used.game.resonanceEnergy, 0);
  assert.equal(used.game.hintUsed, true);
  assert.ok(used.game.skillEffect);
  assert.equal(used.baselineEffect.petId, petId);
  assert.equal(used.game.hintIds.length > 0, true);
  assert.equal(await evaluate("document.getElementById('board').querySelectorAll('button:not([disabled])').length"), 0);
  const anchor = used.game.cards.find((card) => card.id === anchorId);
  const partner = used.game.cards.find((card) => card.id !== anchorId && card.symbol === anchor.symbol);
  const kind = used.game.skillEffect.kind;
  assert.equal(kind, expectedKind, `${petId} 的真实 effect kind 须与演出注册表一致`);
  if (kind === 'candidates') {
    assert.equal(used.game.skillEffect.partnerId, undefined);
    assert.ok(used.game.skillEffect.candidateIds.includes(partner.id));
    for (const id of used.game.skillEffect.candidateIds) assert.equal(used.game.cards.find((card) => card.id === id).isFlipped, false);
  } else if (kind === 'direction') {
    assert.equal(used.game.skillEffect.partnerId, undefined);
    assert.equal(partner.isFlipped, false);
    assert.equal(used.game.cards.filter((card) => card.isFlipped && !card.isMatched).length, 1);
  } else if (kind === 'reveal') {
    assert.equal(used.game.skillEffect.partnerId, partner.id);
    assert.equal(partner.isFlipped, true);
    assert.equal(used.game.cards.filter((card) => card.isFlipped && !card.isMatched).length, 2);
  } else {
    throw new Error(`宠物 ${petId} 的技能 kind 未被实验室审计覆盖：${kind}`);
  }
  const beforeRejected = JSON.stringify(used.game);
  await evaluate('window.SkillLab.useSkill()');
  const rejected = await snapshot();
  assert.equal(JSON.stringify(rejected.game), beforeRejected);
  assert.match(rejected.notice, /守卫拒绝/);
  await click('#resolve-skill');
  const resolved = await snapshot();
  assert.equal(resolved.game.skillEffect, null);
  assert.deepEqual(resolved.game.hintIds, []);
  assert.equal(resolved.game.resonanceEnergy, 0);
  assert.equal(resolved.game.hintUsed, true);
  if (kind === 'reveal') assert.equal(resolved.game.cards.find((card) => card.id === partner.id).isFlipped, false);
  await click('#restart');
  const reset = await snapshot();
  assert.equal(reset.game.resonanceEnergy, 1);
  assert.equal(reset.game.hintUsed, false);
  assert.equal(reset.game.skillEffect, null);
  pass(`宠物真实技能/锁/耗能/收尾/重开：${petId}`, { kind, anchorId });
  return { petId, kind, anchorId, effect: used.game.skillEffect, energyAfterUse: 0, rejectedSecondUse: true, resolved: true, reset: true };
}

async function auditLabParameters() {
  await click(`[data-pet="${petByKind('candidates')}"]`);
  await setValue('level', 6);
  await setValue('candidate-count', 2);
  await setValue('effect-duration', 10000);
  await selectFirstCard();
  await click('#use-skill');
  const narrowed = await snapshot();
  assert.equal(narrowed.baselineEffect.candidateIds.length, 4);
  assert.equal(narrowed.game.skillEffect.candidateIds.length, 2);
  assert.equal(narrowed.adaptation.candidateCount.applied, true);
  assert.equal(narrowed.game.resonanceEnergy, 0);
  const anchor = narrowed.game.cards.find((card) => card.id === narrowed.game.skillEffect.anchorId);
  const partner = narrowed.game.cards.find((card) => card.id !== anchor.id && card.symbol === anchor.symbol);
  assert.ok(narrowed.game.skillEffect.candidateIds.includes(partner.id));
  assert.notDeepEqual(narrowed.baselineEffect, narrowed.game.skillEffect);
  pass('LAB 候选 4→2：真实基线保留、partner 不泄露且仍在候选中', { baseline: 4, effective: 2 });

  await click('#restart');
  await setValue('effect-duration', 300);
  await selectFirstCard();
  await click('#use-skill');
  assert.equal((await snapshot()).timerActive, true);
  await delay(650);
  const timed = await snapshot();
  assert.equal(timed.game.skillEffect, null);
  assert.equal(timed.game.resonanceEnergy, 0);
  assert.equal(timed.callLog.some((call) => call.name === 'resolvePetSkill' && call.detail.trigger === 'LAB_ONLY.timer'), true);
  pass('LAB 效果时长 300ms：定时调用真实 resolvePetSkill');

  await setValue('level', 1);
  await setValue('candidate-count', 4);
  await setValue('effect-duration', 10000);
  await selectFirstCard();
  await click('#use-skill');
  const impossible = await snapshot();
  assert.equal(impossible.game.resonanceEnergy, 1);
  assert.equal(impossible.game.skillEffect, null);
  assert.match(impossible.notice, /只有 3 张背面卡/);
  assert.match(impossible.notice, /未调用 usePetSkill、未耗能/);
  pass('L1 候选 4 几何不可行：明确提示而非伪造效果', { hidden: 3, requested: 4, energy: 1 });
  return { narrowed: { production: 4, lab: 2, partnerIncluded: true }, timedResolveMs: 300, impossibleL1: { requested: 4, hidden: 3, energy: impossible.game.resonanceEnergy, message: impossible.notice } };
}

async function auditDirections() {
  const directionPetId = petByKind('direction');
  const trials = [];
  let unavailableNotice = '';
  for (const direction of directions) {
    await click(`[data-pet="${directionPetId}"]`);
    await setValue('level', 6);
    await setValue('effect-duration', 10000);
    let anchorId = null;
    let usedSeed = null;
    for (let offset = 0; offset < 80 && anchorId === null; offset += 1) {
      const seed = 20261120 + offset;
      await setValue('seed', seed);
      await click(`button[data-direction="${direction}"]`);
      const ids = await evaluate(`window.SkillLab.compatibleAnchorIds(${JSON.stringify(direction)})`);
      if (ids.length === 0 && !unavailableNotice) unavailableNotice = (await snapshot()).notice;
      if (ids.length > 0) {
        anchorId = ids[0];
        usedSeed = seed;
      }
    }
    assert.ok(anchorId, `真实棋盘找不到 ${direction} 首卡`);
    await click(`[data-card-id="${anchorId}"]`);
    await click('#use-skill');
    const state = await snapshot();
    const effect = state.game.skillEffect;
    assert.equal(effect.kind, 'direction');
    assert.equal(effect.direction, direction);
    assert.equal(effect.anchorId, anchorId);
    assert.equal(effect.partnerId, undefined);
    assert.equal(state.game.resonanceEnergy, 0);
    const anchorIndex = state.game.cards.findIndex((card) => card.id === anchorId);
    const anchor = state.game.cards[anchorIndex];
    const partnerIndex = state.game.cards.findIndex((card) => card.id !== anchorId && card.symbol === anchor.symbol);
    const partner = state.game.cards[partnerIndex];
    const rowDelta = Math.floor(partnerIndex / state.game.columns) - Math.floor(anchorIndex / state.game.columns);
    const columnDelta = (partnerIndex % state.game.columns) - (anchorIndex % state.game.columns);
    assert.deepEqual([effect.rowDelta, effect.columnDelta], [rowDelta, columnDelta]);
    assert.equal(effect.footprintCount, Math.abs(rowDelta) + Math.abs(columnDelta));
    assert.equal(partner.isFlipped, false);
    assert.equal(state.game.cards.filter((card) => card.isFlipped && !card.isMatched).length, 1);
    assert.equal(state.game.hintIds.includes(partner.id), false);
    trials.push({ direction, seed: usedSeed, anchorId, rowDelta, columnDelta, footprintCount: effect.footprintCount, partnerStayedDown: true, effect: { ...effect } });
    console.log(`PASS 真实八方向 ${direction} seed=${usedSeed} anchor=${anchorId}`);
  }
  // L6 该种子恰好覆盖八方向；再用 L1 的真实排列寻找不存在的方向组合，
  // 验证提示路径，而不是把某个方向硬塞给 effect。
  await click(`[data-pet="${directionPetId}"]`);
  await setValue('level', 1);
  await setValue('seed', 20261120);
  for (const direction of directions) {
    await click(`button[data-direction="${direction}"]`);
    const ids = await evaluate(`window.SkillLab.compatibleAnchorIds(${JSON.stringify(direction)})`);
    if (ids.length === 0) { unavailableNotice = (await snapshot()).notice; break; }
  }
  assert.match(unavailableNotice, /不会伪造方向/);
  pass('八方向全部由真实 direction effect 验证；缺组合时明确提示', { trials, unavailableNotice });
  return { trials, unavailableNotice };
}

async function auditExport() {
  const revealPetId = petByKind('reveal');
  await click(`[data-pet="${revealPetId}"]`);
  await setValue('level', 6);
  await setValue('seed', 20261120);
  await setValue('effect-duration', 10000);
  await selectFirstCard();
  await click('#use-skill');
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await click('#export-json');
  let file = null;
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const found = readdirSync(downloads).find((name) => name.endsWith('.json'));
    if (found) { file = path.join(downloads, found); break; }
    await delay(25);
  }
  assert.ok(file, 'Chrome 未下载 JSON');
  const exported = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(exported.labOnly, true);
  assert.equal(exported.productionWriteback, false);
  assert.equal(exported.parameters.petId, revealPetId);
  assert.equal(exported.game.skillEffect.kind, 'reveal');
  assert.equal(exported.game.resonanceEnergy, 0);
  assert.equal(exported.productionBaselineEffect.kind, 'reveal');
  assert.equal(exported.sharedViewModels.board.skill.kind, 'reveal');
  assert.ok(exported.callLog.some((call) => call.name === 'selectCard'));
  assert.ok(exported.callLog.some((call) => call.name === 'canUsePetSkill'));
  assert.ok(exported.callLog.some((call) => call.name === 'usePetSkill'));
  assert.ok(exported.source.petImages.every((source) => source.startsWith('../../miniprogram/assets/pets/')));
  assert.deepEqual(exported.source.imageEmbed, { entries: 15 + catalogPets.length, pets: catalogPets.length, fruits: 15, scheme: 'data:image/png;base64', note: '导出仅保留逻辑路径供审计，不内嵌 base64' });
  assert.doesNotMatch(JSON.stringify(exported), /data:image\/png;base64,[A-Za-z0-9+/]{50}/, '导出 JSON 不得内嵌大段 base64');
  pass('JSON 真实下载：状态/参数/基线/shared VM/调用轨迹与写回标识完整', { fileName: path.basename(file) });
  return { fileName: path.basename(file), document: exported };
}

// 可观测性探针：包装 window.Audio 登记试听脚本创建的每个音频元素（仅登记与记录
// timeupdate/ended 时刻，不改变任何播放行为）。必须安装在任何试听点击之前。
const audioProbeScript = `(function(){
  if(window.__auditAudioPatched)return 'already';
  var Original=window.Audio;
  window.__auditedAudio=[];
  function AuditedAudio(src){
    var el=arguments.length>0?new Original(src):new Original();
    el.__times=[];
    ['timeupdate','ended'].forEach(function(name){
      el.addEventListener(name,function(){el.__times.push(el.currentTime);});
    });
    window.__auditedAudio.push(el);
    return el;
  }
  AuditedAudio.prototype=Original.prototype;
  window.Audio=AuditedAudio;
  window.__audioProbe=function(id){
    var d=JSON.parse(document.getElementById('skill-lab-audio-data').textContent);
    for(var i=0;i<window.__auditedAudio.length;i++){
      if(window.__auditedAudio[i].src===d[id])return window.__auditedAudio[i];
    }
    return null;
  };
  window.__auditAudioPatched=true;
  return 'patched';
})()`;

async function audioState(id) {
  const state = await evaluate(`(function(){var el=window.__audioProbe(${JSON.stringify(id)});if(!el)return null;var d=JSON.parse(document.getElementById('skill-lab-audio-data').textContent);return {srcPrefix:el.src.slice(0,44),srcMatchesEmbed:el.src===d[${JSON.stringify(id)}],error:el.error?(el.error.code+':'+(el.error.message||'')):null,readyState:el.readyState,duration:el.duration,currentTime:el.currentTime,paused:el.paused,ended:el.ended,volume:el.volume,loop:el.loop,times:(el.__times||[]).slice()};})()`);
  assert.ok(state, `素材 ${id} 的音频元素尚未创建`);
  return state;
}

async function setAudioVolume(id, value) {
  const ok = await evaluate(`(function(){var node=document.querySelector(${JSON.stringify(`.audio-item[data-audio-id="${id}"]`)});if(!node)return false;var input=node.querySelector('[data-audio-volume]');if(!input)return false;input.value=${JSON.stringify(String(value))};input.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
  assert.equal(ok, true, `缺少音量控件 ${id}`);
}

async function auditAudio() {
  // 0) 全部游戏/技能/导出交互之后仍然零音频：试听面板是页面上唯一的音频来源，
  //    且只由用户点击创建（比「加载后无播放」更强的运行期断言）。
  const initial = await evaluate('window.SkillLabAudio.getState()');
  assert.equal(initial.materialCount, 15);
  assert.equal(initial.playOnlyByUserClick, true);
  assert.deepEqual(initial.playingIds, []);
  assert.equal(initial.currentId, null);
  assert.deepEqual(initial.states, []);
  assert.equal(await evaluate("document.querySelectorAll('audio').length"), 0);
  assert.equal(await evaluate(audioProbeScript), 'patched');

  const items = await evaluate("Array.from(document.querySelectorAll('.audio-item')).map(function(node){return {id:node.getAttribute('data-audio-id'),group:node.getAttribute('data-audio-group'),loopable:node.getAttribute('data-audio-loopable')==='true'};})");
  assert.equal(items.length, 15);
  assert.deepEqual(items.map((item) => item.id).sort(), audioManifest.assets.map((entry) => entry.id).sort(), '面板素材须与音频清单一一对应');

  // 1) 逐条素材：真实点击播放 → 数据 URI / 无 error / readyState+duration 有效 /
  //    currentTime 实际前进 → 暂停后时间稳定 → 停止后 paused 且 currentTime=0。
  //    每条播放前先设置独立音量，验证「每条独立音量生效」。
  const trials = [];
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    const manifestEntry = audioManifest.assets.find((entry) => entry.id === item.id);
    const volume = Math.round((0.15 + index * 0.05) * 100) / 100;
    await setAudioVolume(item.id, volume);
    await realClick(`.audio-item[data-audio-id="${item.id}"] button[data-audio-action="play"]`);
    await waitFor(`(function(){var el=window.__audioProbe(${JSON.stringify(item.id)});return !!el&&el.error===null&&el.readyState>=2&&isFinite(el.duration)&&el.duration>0;})()`, `音频就绪 ${item.id}`);
    await waitFor(`(function(){var el=window.__audioProbe(${JSON.stringify(item.id)});return !!el&&(!el.paused||el.ended);})()`, `音频开始播放 ${item.id}`);
    const started = await audioState(item.id);
    assert.equal(started.srcMatchesEmbed, true, `${item.id} 必须使用 SKILL_LAB_AUDIO_DATA 内嵌 data URI`);
    assert.match(started.srcPrefix, /^data:audio\/mpeg;base64,/, `${item.id} 非 MP3 data URI`);
    assert.equal(started.error, null, `${item.id} 媒体 error：${started.error}`);
    assert.ok(isFinite(started.duration) && started.duration > 0, `${item.id} duration 无效`);
    assert.ok(Math.abs(started.duration - manifestEntry.duration_seconds) <= Math.max(0.25, manifestEntry.duration_seconds * 0.1), `${item.id} Chrome 时长 ${started.duration} 与清单 ${manifestEntry.duration_seconds} 不符`);
    const current = await evaluate('window.SkillLabAudio.getState()');
    assert.equal(current.currentId, item.id, `当前播放 ID 未跟踪 ${item.id}`);
    assert.equal(current.playingIds.includes(item.id) || started.ended, true, `${item.id} 未进入播放列表`);
    assert.ok(Math.abs(started.volume - volume) < 0.001, `${item.id} 音量未生效：${started.volume} !== ${volume}`);
    // currentTime 实际前进：headless 媒体时钟有约 250ms 启动延迟，轮询捕获前进的两点采样；
    // 已播完的短素材以 ended+currentTime≈duration 作为完整播放证据。
    let from = null;
    let to = null;
    let ended = false;
    let advanced = false;
    for (let attempt = 0; attempt < 100 && !advanced; attempt += 1) {
      const sample = await audioState(item.id);
      if (from === null) from = sample.currentTime;
      to = sample.currentTime;
      ended = sample.ended;
      advanced = to > from + 0.001 || (ended && to >= manifestEntry.duration_seconds - Math.max(0.02, manifestEntry.duration_seconds * 0.05));
      if (!advanced) await delay(50);
    }
    assert.equal(advanced, true, `${item.id} currentTime 未前进：from=${from} to=${to} ended=${ended}`);
    const display = await evaluate(`(function(){var el=window.__audioProbe(${JSON.stringify(item.id)});return el&&!el.paused?{id:document.getElementById('audio-now-id').textContent,state:document.getElementById('audio-now-state').textContent}:null;})()`);
    if (display) {
      assert.equal(display.id, item.id, `面板当前素材 ID 不正确：${display.id}`);
      assert.equal(display.state, '播放中', `面板播放状态不正确：${display.state}`);
    }
    await realClick(`.audio-item[data-audio-id="${item.id}"] button[data-audio-action="pause"]`);
    await waitFor(`(function(){var el=window.__audioProbe(${JSON.stringify(item.id)});return !!el&&el.paused;})()`, `音频暂停 ${item.id}`);
    const pausedAt = (await audioState(item.id)).currentTime;
    await delay(250);
    const pausedAfter = await audioState(item.id);
    assert.equal(pausedAfter.paused, true, `${item.id} 暂停失败`);
    assert.ok(Math.abs(pausedAfter.currentTime - pausedAt) < 0.001, `${item.id} 暂停后时间不稳定：${pausedAt} -> ${pausedAfter.currentTime}`);
    await realClick(`.audio-item[data-audio-id="${item.id}"] button[data-audio-action="stop"]`);
    const stopped = await audioState(item.id);
    assert.equal(stopped.paused, true, `${item.id} 停止后未暂停`);
    assert.equal(stopped.currentTime, 0, `${item.id} 停止后 currentTime 未归零`);
    const badge = await evaluate(`document.querySelector(${JSON.stringify(`.audio-item[data-audio-id="${item.id}"] [data-audio-state]`)}).textContent`);
    assert.equal(badge, '未播放', `${item.id} 停止后状态徽标：${badge}`);
    const nowPanel = await evaluate('({id:document.getElementById(\'audio-now-id\').textContent,state:document.getElementById(\'audio-now-state\').textContent})');
    assert.equal(nowPanel.id, item.id, `停止后当前素材 ID 不正确：${nowPanel.id}`);
    assert.equal(nowPanel.state, '未播放', `停止后面板状态不正确：${nowPanel.state}`);
    trials.push({
      id: item.id, group: item.group, loopable: item.loopable, userGesture: 'Input.dispatchMouseEvent',
      srcPrefix: started.srcPrefix, srcMatchesEmbed: true, error: null,
      readyState: started.readyState, duration: started.duration, manifestDuration: manifestEntry.duration_seconds,
      volumeSet: volume, volumeApplied: started.volume,
      advanced: { from, to, ended }, times: started.times.slice(-6),
      pausedStable: { at: pausedAt, after: pausedAfter.currentTime, stable: true },
      stopped: { paused: true, currentTime: 0 }, stateBadge: badge,
      currentIdTracked: current.currentId === item.id,
      nowDisplay: display ?? '未采样（短素材播放窗口已结束）',
    });
    pass(`音频真实点击播放/前进/暂停稳定/停止归零：${item.id}`, { group: item.group, duration: started.duration, advanced: Number(to.toFixed(3)) });
  }

  // 2) BGM 近末尾循环回卷：seek 到 duration-0.3s，等待播放越过末尾并回卷到头部。
  //    BGM 无需等待整段播完即可证明循环语义。
  const bgm = items.find((item) => item.group === 'bgm');
  const loopToggleChecked = await evaluate(`document.querySelector(${JSON.stringify(`.audio-item[data-audio-id="${bgm.id}"] [data-audio-loop-toggle]`)}).checked`);
  assert.equal(loopToggleChecked, true, 'BGM 循环开关默认开启');
  await realClick(`.audio-item[data-audio-id="${bgm.id}"] button[data-audio-action="play"]`);
  await waitFor(`(function(){var el=window.__audioProbe(${JSON.stringify(bgm.id)});return !!el&&el.error===null&&el.readyState>=2&&!el.paused&&el.loop===true;})()`, `BGM 循环播放 ${bgm.id}`);
  const bgmInfo = await audioState(bgm.id);
  assert.equal(bgmInfo.loop, true, `${bgm.id} loop 未生效`);
  const seekTo = Math.max(0, bgmInfo.duration - 0.3);
  await evaluate(`window.__audioProbe(${JSON.stringify(bgm.id)}).currentTime=${JSON.stringify(seekTo)};true`);
  let wrapped = false;
  let afterWrap = null;
  for (let attempt = 0; attempt < 100 && !wrapped; attempt += 1) {
    afterWrap = await audioState(bgm.id);
    wrapped = !afterWrap.paused && afterWrap.currentTime < seekTo - 0.05 && afterWrap.currentTime >= 0;
    if (!wrapped) await delay(50);
  }
  assert.equal(wrapped, true, `${bgm.id} 近末尾未循环回卷：seekTo=${seekTo} 后 currentTime=${afterWrap?.currentTime} paused=${afterWrap?.paused}`);
  const loopDisplay = await evaluate('({id:document.getElementById(\'audio-now-id\').textContent,state:document.getElementById(\'audio-now-state\').textContent})');
  assert.equal(loopDisplay.id, bgm.id, `循环播放时当前素材 ID 不正确：${loopDisplay.id}`);
  assert.equal(loopDisplay.state, '播放中', `循环播放时面板状态不正确：${loopDisplay.state}`);
  await realClick(`.audio-item[data-audio-id="${bgm.id}"] button[data-audio-action="stop"]`);
  assert.equal((await audioState(bgm.id)).currentTime, 0, `${bgm.id} 停止后 currentTime 未归零`);
  pass(`BGM 近末尾循环回卷：${bgm.id}`, { duration: bgmInfo.duration, seekTo: Number(seekTo.toFixed(3)), currentTimeAfterWrap: Number(afterWrap.currentTime.toFixed(3)) });

  // 3) 音量切换保持：全部交互/切换之后，15 条各自音量保持、全部已停、currentTime=0。
  const persisted = await evaluate(`(function(){var d=JSON.parse(document.getElementById('skill-lab-audio-data').textContent);return Object.keys(d).map(function(id){var el=window.__audioProbe(id);return el?{id:id,volume:el.volume,currentTime:el.currentTime,paused:el.paused}:null;});})()`);
  assert.equal(persisted.length, 15);
  const volumePersistence = items.map((item, index) => {
    const expected = Math.round((0.15 + index * 0.05) * 100) / 100;
    const entry = persisted.find((row) => row.id === item.id);
    assert.ok(entry, `音量保持检查缺少 ${item.id}`);
    assert.ok(Math.abs(entry.volume - expected) < 0.001, `${item.id} 切换后音量漂移：${entry.volume} !== ${expected}`);
    assert.equal(entry.paused, true, `${item.id} 音量保持检查时未处于停止态`);
    assert.equal(entry.currentTime, 0, `${item.id} 音量保持检查时 currentTime 未归零`);
    return { id: item.id, expectedVolume: expected, actualVolume: entry.volume, paused: true, currentTime: 0 };
  });
  pass('15 条独立音量全部生效且切换后保持；全部已停止归零');

  // 4) Chrome 音频解码：AudioContext.decodeAudioData 逐条证明 MP3 可解码（时长与清单核对）。
  //    不经过 fetch/XHR（CSP connect-src 'none'），base64 在页面内用 atob 还原。
  const decode = await evaluate(`(async function(){
    var d=JSON.parse(document.getElementById('skill-lab-audio-data').textContent);
    var Ctx=window.AudioContext||window.webkitAudioContext;
    var ctx=new Ctx();
    var contextSampleRate=ctx.sampleRate;
    var ids=Object.keys(d);
    var entries=[];
    for(var i=0;i<ids.length;i++){
      var id=ids[i];
      var uri=d[id];
      var text=atob(uri.slice(uri.indexOf(',')+1));
      var size=text.length;
      var buffer=new Uint8Array(size);
      for(var j=0;j<size;j++)buffer[j]=text.charCodeAt(j);
      var t0=performance.now();
      var decoded=await ctx.decodeAudioData(buffer.buffer);
      entries.push({id:id,bytes:size,decodeMs:Math.round((performance.now()-t0)*10)/10,duration:decoded.duration,channels:decoded.numberOfChannels,sampleRate:decoded.sampleRate});
    }
    await ctx.close();
    return {engine:'AudioContext.decodeAudioData',contextSampleRate:contextSampleRate,entries:entries,totalDecodeMs:Math.round(entries.reduce(function(sum,entry){return sum+entry.decodeMs;},0)*10)/10};
  })()`);
  assert.equal(decode.entries.length, 15, '解码条目须为 15');
  for (const entry of decode.entries) {
    const manifestEntry = audioManifest.assets.find((row) => row.id === entry.id);
    assert.ok(entry.decodeMs >= 0 && isFinite(entry.duration) && entry.duration > 0, `${entry.id} 解码结果无效`);
    assert.ok(Math.abs(entry.duration - manifestEntry.duration_seconds) <= Math.max(0.25, manifestEntry.duration_seconds * 0.1), `${entry.id} 解码时长 ${entry.duration} 与清单 ${manifestEntry.duration_seconds} 不符`);
    assert.equal(entry.channels, 1, `${entry.id} 须为单声道`);
  }
  pass('Chrome 音频解码（AudioContext.decodeAudioData）：15 条 MP3 全部可解码且时长与清单一致', { totalDecodeMs: decode.totalDecodeMs, contextSampleRate: decode.contextSampleRate });

  return {
    labOnly: true, wiredToGameRules: false,
    noAudioBeforeUserClick: {
      playingIds: initial.playingIds, currentId: initial.currentId, states: initial.states,
      audioElementsAfterGameInteractions: 0, panelState: '未播放（等待用户点击）',
    },
    userGesture: 'Input.dispatchMouseEvent（mousePressed/mouseReleased clickCount=1，真实输入管线）',
    autoplayPolicyOverride: '未使用（Chrome 启动参数不含 --autoplay-policy）',
    trials,
    loopWrap: { id: bgm.id, duration: bgmInfo.duration, seekTo: Number(seekTo.toFixed(3)), currentTimeAfterWrap: Number(afterWrap.currentTime.toFixed(3)), wrapped: true, stoppedAfterWrap: true },
    volumePersistence,
    decode,
    // 技术有效性证明到此为止：不构成听感或最终配乐选择的通过结论。
    claimScope: '仅证明技术有效性（播放/控制/循环/音量/解码/零外联）；听感与最终配乐选择由用户试听决定',
  };
}

async function captureScreenshot() {
  for (const width of [320, 390]) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width, height: width === 320 ? 568 : 844, deviceScaleFactor: 1, mobile: false,
      screenWidth: width, screenHeight: width === 320 ? 568 : 844,
    }, sessionId);
    const layoutAudit = await evaluate("({width:window.innerWidth,scroll:document.documentElement.scrollWidth,offenders:Array.from(document.querySelectorAll('body *')).filter(function(el){var r=el.getBoundingClientRect();return r.width>0&&(r.right>window.innerWidth+0.5||r.left<-.5);}).map(function(el){return {tag:el.tagName,cls:el.className,left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right,width:el.getBoundingClientRect().width};}).slice(0,12)})");
    assert.equal(await evaluate('document.documentElement.scrollWidth<=window.innerWidth'), true, `${width}px horizontal overflow ${JSON.stringify(layoutAudit)}`);
  }
  pass('320×568 与 390×844 无横向溢出');
  await click(`[data-pet="${petByKind('candidates')}"]`);
  await setValue('level', 6);
  await setValue('seed', 20261120);
  await setValue('candidate-count', 3);
  await setValue('effect-duration', 10000);
  await selectFirstCard();
  await click('#use-skill');
  // 首图（蒲瞳 active）回归修复：施放后必须等待并验证 phase==='active' 才能采集——
  // 曾以固定 delay(50) 落在 ~260ms casting 窗口内，导致「active 首图」与 casting 同相位。
  await waitFor("(function(){return window.SkillLab.getState().phase==='active';})()", '蒲瞳 active 截图相位（须带候选卡与叶纹主题，不得停在 casting）');
  const activeDom = await evaluate(phaseDomScript);
  const activeTheme = await evaluate(activeThemeScript);
  const petEntry = catalogPets.find((entry) => entry.id === activeDom.petId);
  const token = presentationRegistry.pets.find((entry) => entry.petId === activeDom.petId).registry;
  const used = await snapshot();
  assert.equal(activeDom.phase, 'active', '首图采集时相位须为 active（不得为 casting）');
  assert.notEqual(activeDom.phase, 'casting', '蒲瞳 active 首图不得再冻结在 casting 相位');
  assert.ok(petEntry && petEntry.kind === 'candidates', '首图宠物须为 candidates 技能（叶纹扫描主题）');
  assert.equal(activeDom.candidateCards, used.game.skillEffect.candidateIds.length, '首图候选卡数量须与真实 effect 一致');
  assert.ok(activeDom.candidateCards >= 2, '首图须实际出现候选卡');
  assert.ok(activeDom.boardThemeTokens.includes(token.boardTheme), `首图棋盘须带注册表主题类：${activeDom.boardClass}`);
  assert.ok(activeDom.boardThemeTokens.includes(token.staticBoardTheme), '首图棋盘须带静态回退主题类');
  assert.ok(activeDom.boardThemeTokens.some((entry) => entry !== 'none'), '首图棋盘主题不得全部为 none');
  assert.equal(activeTheme.candidates.leafscanDisplay, 'block', '首图叶纹扫描层须显示');
  assert.equal(activeTheme.candidates.veinAnimation, 'lab-leafscan-sweep', '首图叶纹扫描动画须为 leafscan-sweep');
  assert.equal(activeTheme.candidates.veinPlayState, 'running', '首图叶纹扫描须处于运行态');
  await evaluate("document.querySelector('.game').scrollIntoView({block:'start',behavior:'instant'});true");
  const screenshot = await cdp.send('Page.captureScreenshot', {
    format: 'png', fromSurface: true, captureBeyondViewport: false,
  }, sessionId);
  // 采集后再次验证相位仍为 active：证明整个截图窗口都停留在 active 相位内。
  const phaseAfterCapture = await evaluate('window.SkillLab.getState().phase');
  assert.equal(phaseAfterCapture, 'active', '首图截图完成后相位须仍为 active（采集窗口不得漂移）');
  const temporaryPng = path.join(temporary, 'skill-lab-390x844.png');
  writeFileSync(temporaryPng, Buffer.from(screenshot.data, 'base64'));
  const png = readFileSync(temporaryPng);
  assert.equal(png.readUInt32BE(16), 390);
  assert.equal(png.readUInt32BE(20), 844);
  assert.ok(png.length > 10000);
  copyFileSync(temporaryPng, path.join(root, 'skill-lab-390x844.png'));
  const shot = await verifyPngShot(path.join(root, 'skill-lab-390x844.png'), activeDom.petId, 'active');
  pass('真实 Chrome 390×844 PNG 截图（蒲瞳 active：候选卡+叶纹主题已验证）', { bytes: png.length, phase: 'active', candidateCards: activeDom.candidateCards, boardThemeTokens: activeDom.boardThemeTokens });
  return {
    ...shot,
    phase: 'active',
    dom: {
      phase: activeDom.phase, phaseVerifiedAfterCapture: phaseAfterCapture, petId: activeDom.petId, kind: petEntry.kind,
      boardThemeTokens: activeDom.boardThemeTokens, boardClass: activeDom.boardClass,
      candidateCards: activeDom.candidateCards, candidateTags: activeTheme.candidates.tags,
      leafscanDisplay: activeTheme.candidates.leafscanDisplay,
      veinAnimation: activeTheme.candidates.veinAnimation, veinPlayState: activeTheme.candidates.veinPlayState,
    },
  };
}

// ===== 宠物动作/棋盘主题演出审计（真实指针施放 + 相位 DOM/computed-style 证据）=====

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
// 浏览器内读到的真实演出注册表（SKILL_PRESENTATION_REGISTRY 编译产物），
// 用于与 DOM 结构类逐只比对，证明页面没有复制第二套 petId→动作/主题映射。
let presentationRegistry = null;

// 与 realClick 同走 Input.dispatchMouseEvent 真实输入管线，但默认不加稳定延迟：
// 施法后需要立即采样 casting 相位（窗口约 260ms），评估必须紧贴 mouseReleased。
async function pointerClick(selector, settleMs = 0) {
  const box = await evaluate(`(function(){var el=document.querySelector(${JSON.stringify(selector)});if(!el)return null;el.scrollIntoView({block:'center',inline:'center',behavior:'instant'});var r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,width:r.width,height:r.height};})()`);
  assert.ok(box && box.width > 0 && box.height > 0, `missing pointer click target ${selector}`);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y, button: 'none' }, sessionId);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 }, sessionId);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 }, sessionId);
  if (settleMs > 0) await delay(settleMs);
}

// 相位 DOM + getComputedStyle 证据：companion 动作层、棋盘主题类、各主题结构计数、
// partner 是否提前翻开、matchMedia 状态。casting 与 reduced-motion 审计共用。
const phaseDomScript = `(function(){
  function cs(el){var c=getComputedStyle(el);return {animationName:c.animationName,animationPlayState:c.animationPlayState,animationDuration:c.animationDuration,animationDelay:c.animationDelay,transform:c.transform,display:c.display,opacity:c.opacity};}
  var s=window.SkillLab.getState();
  var board=document.getElementById('board');
  var motion=document.getElementById('companion-motion');
  var image=document.getElementById('companion-image');
  function tokens(cls,prefix){return Array.prototype.filter.call(cls,function(c){return c.indexOf(prefix)===0;}).map(function(c){return c.slice(prefix.length);});}
  var animated=Array.prototype.map.call(motion.querySelectorAll('*'),function(el){return {node:el.className,cs:cs(el)};}).filter(function(entry){return entry.cs.animationName&&entry.cs.animationName!=='none';});
  var partnerId=s.baselineEffect&&s.baselineEffect.partnerId;
  var partner=partnerId?board.querySelector('[data-card-id="'+partnerId+'"]'):null;
  return {phase:s.phase,petId:s.petId,timerActive:s.timerActive,castingTimerActive:s.castingTimerActive,phasePlan:s.phasePlan,
    boardClass:board.className,boardThemeTokens:tokens(board.classList,'board-theme--'),
    motionClass:motion.className,motionTokens:tokens(motion.classList,'companion-motion--'),
    motionStructure:Array.prototype.map.call(motion.children,function(el){return el.className;}),
    animatedMotionNodes:animated,imageAnimation:cs(image).animationName,imageTransform:cs(image).transform,
    leaping:image.classList.contains('companion-pet--leaping'),
    themeLayerCount:board.querySelectorAll('.skill-theme-layer').length,
    candidateCards:board.querySelectorAll('.card.candidate').length,
    preciseCards:board.querySelectorAll('.card.precise').length,
    compassCount:board.querySelectorAll('.board-direction-compass').length,
    footprintCount:board.querySelectorAll('.board-footprint').length,
    partnerFaceUp:partner?partner.classList.contains('face-up'):null,
    matchMedia:window.matchMedia('(prefers-reduced-motion: reduce)').matches};
})()`;

// active 相位的棋盘主题证据：叶纹扫描 / 方向罗盘+脚印 / 精准双环+翼形连接各自的
// 结构计数、文字标签与 getComputedStyle 动画名。
const activeThemeScript = `(function(){
  function cs(el){var c=getComputedStyle(el);return {animationName:c.animationName,animationPlayState:c.animationPlayState,transform:c.transform,display:c.display,opacity:c.opacity};}
  var s=window.SkillLab.getState();
  var board=document.getElementById('board');
  var candidates=board.querySelectorAll('.card.candidate');
  var precise=board.querySelectorAll('.card.precise');
  var compass=board.querySelector('.board-direction-compass');
  var bridge=board.querySelector('.skill-theme-layer .winglink-bridge');
  var partnerId=s.baselineEffect&&s.baselineEffect.partnerId;
  var partner=partnerId?board.querySelector('[data-card-id="'+partnerId+'"]'):null;
  return {phase:s.phase,petId:s.petId,kind:s.game.skillEffect?s.game.skillEffect.kind:null,boardClass:board.className,
    candidates:{count:candidates.length,
      tags:Array.prototype.map.call(board.querySelectorAll('.card.candidate .tag'),function(t){return t.textContent;}),
      leafscanDisplay:candidates.length?cs(candidates[0].querySelector('.board-leafscan')).display:null,
      veinAnimation:candidates.length?cs(candidates[0].querySelector('.board-leafscan-vein')).animationName:null,
      veinPlayState:candidates.length?cs(candidates[0].querySelector('.board-leafscan-vein')).animationPlayState:null,
      veinMintTransform:candidates.length?cs(candidates[0].querySelector('.board-leafscan-vein--mint')).transform:null},
    precise:{count:precise.length,
      tags:Array.prototype.map.call(board.querySelectorAll('.card.precise .tag'),function(t){return t.textContent;}),
      winglinkDisplay:precise.length?cs(precise[0].querySelector('.board-winglink')).display:null,
      ringAnimation:precise.length?cs(precise[0].querySelector('.board-winglink-ring')).animationName:null,
      beamAnimation:precise.length?cs(precise[0].querySelector('.board-winglink-beam')).animationName:null,
      ringCount:precise.length?precise[0].querySelectorAll('.board-winglink-ring').length:0,
      wingCount:precise.length?precise[0].querySelectorAll('.board-winglink-wing').length:0,
      wingATransform:precise.length?cs(precise[0].querySelector('.board-winglink-wing--a')).transform:null},
    compass:compass?{direction:compass.getAttribute('data-direction'),rowDelta:Number(compass.getAttribute('data-row-delta')),columnDelta:Number(compass.getAttribute('data-column-delta')),
      copy:compass.querySelector('.board-direction-copy').textContent,
      ringAnimation:cs(compass.querySelector('.board-compass-ring')).animationName,
      ringTransform:cs(compass.querySelector('.board-compass-ring')).transform,
      needleTransform:cs(compass.querySelector('.board-compass-needle')).transform,
      footprintCount:compass.querySelectorAll('.board-footprint').length,
      footprintAnimation:compass.querySelector('.board-footprint')?cs(compass.querySelector('.board-footprint')).animationName:null,
      footprintOpacity:compass.querySelector('.board-footprint')?cs(compass.querySelector('.board-footprint')).opacity:null}:null,
    bridge:bridge?{style:bridge.getAttribute('style'),animationName:cs(bridge).animationName,transform:cs(bridge).transform,opacity:cs(bridge).opacity}:null,
    themeLayerCount:board.querySelectorAll('.skill-theme-layer').length,
    partnerFaceUp:partner?partner.classList.contains('face-up'):null,
    directionResult:document.getElementById('direction-result').textContent,
    matchMedia:window.matchMedia('(prefers-reduced-motion: reduce)').matches};
})()`;

// 残留证据：两类 timer、主题层/主题类、候选/精准/罗盘/脚印节点、companion 动作层与
// 跃起类、最近一次 cleanup 轨迹。
const residueScript = `(function(){
  var board=document.getElementById('board');
  var motion=document.getElementById('companion-motion');
  var image=document.getElementById('companion-image');
  var s=window.SkillLab.getState();
  var cleanups=s.phaseTrace.filter(function(e){return e.event==='cleanup';});
  return {phase:s.phase,timerActive:s.timerActive,castingTimerActive:s.castingTimerActive,
    themeLayerCount:board.querySelectorAll('.skill-theme-layer').length,
    boardThemeClasses:Array.prototype.filter.call(board.classList,function(c){return c.indexOf('board-theme--')===0&&c!=='board-theme--none';}),
    candidateCards:board.querySelectorAll('.card.candidate').length,
    preciseCards:board.querySelectorAll('.card.precise').length,
    compassCount:board.querySelectorAll('.board-direction-compass').length,
    footprintCount:board.querySelectorAll('.board-footprint').length,
    motionClass:motion.className,motionChildCount:motion.children.length,
    leaping:image.classList.contains('companion-pet--leaping'),
    phaseStateText:document.getElementById('phase-state').textContent,
    lastCleanup:cleanups.length?cleanups[cleanups.length-1]:null};
})()`;

function assertResidueClean(residue, label) {
  assert.equal(residue.phase, 'idle', `${label} 相位须回到 idle`);
  assert.equal(residue.timerActive, false, `${label} resolve timer 须清理`);
  assert.equal(residue.castingTimerActive, false, `${label} casting timer 须清理`);
  assert.equal(residue.themeLayerCount, 0, `${label} 棋盘主题层须移除`);
  assert.deepEqual(residue.boardThemeClasses, [], `${label} 棋盘不得残留主题类`);
  assert.equal(residue.candidateCards, 0, `${label} 不得残留候选卡结构`);
  assert.equal(residue.preciseCards, 0, `${label} 不得残留精准卡结构`);
  assert.equal(residue.compassCount, 0, `${label} 不得残留方向罗盘`);
  assert.equal(residue.footprintCount, 0, `${label} 不得残留脚印`);
  assert.equal(residue.motionClass, 'companion-motion', `${label} companion 动作层须复位`);
  assert.equal(residue.motionChildCount, 0, `${label} companion 动作节点须清空`);
  assert.equal(residue.leaping, false, `${label} 跃起类须移除`);
}

// ===== 扩展审计：运动差分 / 节点复用 / src 探针 / 预设与重播 / 蒲瞳分镜 =====

// 只读 src setter 探针：包装 HTMLImageElement.prototype.src，登记运行期属性赋值
// （id/时刻/相位/值指纹/是否与当前值相同），登记后调用原 setter，不改任何行为。
// applyMotionStage 走 setAttribute（不经属性 setter），因此日志只应捕获
// render() 对 companion-image 的赋值，且 render 自带 src 差分守卫。
const srcProbeScript = `(function(){
  if(window.__srcProbePatched)return 'already';
  var proto=window.HTMLImageElement.prototype;
  var d=Object.getOwnPropertyDescriptor(proto,'src');
  if(!d||!d.set||!d.get)return 'no-descriptor';
  window.__srcProbeLog=[];
  Object.defineProperty(proto,'src',{
    get:d.get,
    set:function(value){
      var before=d.get.call(this);
      window.__srcProbeLog.push({
        id:this.id||null,
        at:Math.round(performance.now()),
        phase:window.SkillLab?window.SkillLab.getState().phase:null,
        valueLength:(typeof value==='string')?value.length:null,
        valueHash:(typeof value==='string'&&value.length>96)?(value.slice(24,56)+'..'+value.slice(-20)):'<short-or-non-string>',
        sameAsCurrent:value===before
      });
      if(window.__srcProbeLog.length>120)window.__srcProbeLog.shift();
      return d.set.call(this,value);
    },
    configurable:true,enumerable:d.enumerable
  });
  window.__srcProbePatched=true;
  return 'patched';
})()`;

// 宠物本体（#companion-image，非装饰层）的相位 + computed transform/will-change 采样。
const imageTransformScript = `(function(){
  var el=document.getElementById('companion-image');
  var c=getComputedStyle(el);
  var s=window.SkillLab.getState();
  return {phase:s.phase,petId:s.petId,t:Math.round(performance.now()),
    transform:c.transform,willChange:c.willChange,
    animationName:c.animationName,animationDuration:c.animationDuration,animationPlayState:c.animationPlayState};
})()`;

// 施放前保存棋盘/卡片/companion JS 节点引用，并对每张卡片挂 MutationObserver
// （childList+subtree+characterData，即「内容 patch」；className/disabled 等
// attribute 变化不在观察范围，须用节点身份 === 复核，不靠 class 推断）。
const installNodeRefsScript = `(function(){
  if(window.__auditObserver)window.__auditObserver.disconnect();
  var board=document.getElementById('board');
  var cards={};
  Array.prototype.forEach.call(board.children,function(node){
    if(node.dataset&&node.dataset.cardId)cards[node.dataset.cardId]=node;
  });
  window.__auditRefs={
    board:board,
    companion:document.getElementById('companion-image'),
    motion:document.getElementById('companion-motion'),
    cards:cards,
    cardOrder:Object.keys(cards),
    cardCount:Object.keys(cards).length
  };
  window.__auditMutations={};
  window.__auditObserver=new MutationObserver(function(records){
    for(var i=0;i<records.length;i+=1){
      var rec=records[i];
      var target=rec.target;
      var element=target.nodeType===1?target:target.parentElement;
      var cardNode=element&&element.closest?element.closest('[data-card-id]'):null;
      var id=cardNode?cardNode.dataset.cardId:('<non-card:'+target.nodeName+'>');
      var bucket=window.__auditMutations[id];
      if(!bucket)bucket=window.__auditMutations[id]={count:0,records:[]};
      bucket.count+=1;
      if(bucket.records.length<4){
        bucket.records.push({
          type:rec.type,
          added:Array.prototype.map.call(rec.addedNodes,function(n){return n.nodeName+(n.className?'.'+String(n.className).trim().split(/\\s+/).join('.'):'');}),
          removed:Array.prototype.map.call(rec.removedNodes,function(n){return n.nodeName+(n.className?'.'+String(n.className).trim().split(/\\s+/).join('.'):'');})
        });
      }
    }
  });
  Object.keys(cards).forEach(function(id){
    window.__auditObserver.observe(cards[id],{childList:true,subtree:true,characterData:true});
  });
  return {cardCount:Object.keys(cards).length};
})()`;

// 跨相位用 === 复核同一节点身份：棋盘/companion/动作层/每张卡片 + DOM 顺序快照。
const checkNodeRefsScript = `(function(){
  var r=window.__auditRefs;
  var board=document.getElementById('board');
  var domIds=Array.prototype.map.call(board.children,function(n){return n.dataset&&n.dataset.cardId?n.dataset.cardId:'theme-layer';});
  var out={boardSame:r.board===board,
    companionSame:r.companion===document.getElementById('companion-image'),
    motionSame:r.motion===document.getElementById('companion-motion'),
    allCardsSame:true,orderSame:true,cardCount:r.cardCount,mismatched:[]};
  Object.keys(r.cards).forEach(function(id){
    var node=r.cards[id];
    var index=domIds.indexOf(id);
    var same=node.isConnected&&board.contains(node)&&node.dataset.cardId===id&&index>=0&&board.children[index]===node;
    if(!same){out.allCardsSame=false;out.mismatched.push(id);}
  });
  var orderNow=domIds.filter(function(x){return x!=='theme-layer';});
  if(orderNow.join('|')!==r.cardOrder.join('|'))out.orderSame=false;
  return out;
})()`;

// 读取 MutationObserver 汇总：changed=逐卡内容 patch 计数与摘要，nonCard=卡片外命中。
const readMutationsScript = `(function(){
  var m=window.__auditMutations||{};
  var out={changed:{},nonCard:[]};
  Object.keys(m).forEach(function(id){
    if(id.indexOf('<non-card')===0){out.nonCard.push(id);return;}
    out.changed[id]={count:m[id].count,records:m[id].records.slice(0,3)};
  });
  return out;
})()`;

// 解析 computed transform（matrix(...) 或 matrix3d(...)）为数值数组。
function parseMatrixNumbers(transform) {
  if (typeof transform !== 'string' || transform === 'none') return null;
  const match = transform.match(/^matrix(?:3d)?\(([^)]*)\)$/);
  if (!match) return null;
  return match[1].split(',').map((token) => Number(token.trim()));
}

// 两次采样的矩阵数值最大差：证明宠物本体确实在动，而不是仅装饰层变化。
function transformDelta(first, second) {
  const a = parseMatrixNumbers(first);
  const b = parseMatrixNumbers(second);
  if (!a || !b || a.length !== b.length) return null;
  return Math.max(...a.map((value, index) => Math.abs(value - b[index])));
}

// 长预算等待（waitFor 固定 200×25ms 约 5s 上限，不够 6000ms 预设的自动收尾）。
async function waitUntil(expression, label, budgetMs = 12000) {
  const deadline = Date.now() + budgetMs;
  while (Date.now() < deadline) {
    if (await evaluate(expression) === true) return;
    await delay(40);
  }
  throw new Error(`等待超时：${label}`);
}

function assertNodeIdentity(refs, label) {
  assert.equal(refs.boardSame, true, `${label} 棋盘节点须为同一 JS 节点（===）`);
  assert.equal(refs.companionSame, true, `${label} companion 图像节点须为同一 JS 节点（===）`);
  assert.equal(refs.motionSame, true, `${label} companion 动作层节点须为同一 JS 节点（===）`);
  assert.equal(refs.allCardsSame, true, `${label} 全部卡片须为同一 JS 节点（===，含 DOM 位置不变）：mismatched=${JSON.stringify(refs.mismatched)}`);
  assert.equal(refs.orderSame, true, `${label} 卡片 DOM 顺序须保持施放前快照`);
}

// 每只宠物真实施放一次（效果时长 3000ms：本体动画更快、差分更显著）：
// 1) casting 与 active 各做两个不同时间点的 getComputedStyle(#companion-image).transform
//    采样，断言矩阵数值确实变化（宠物本体在动，不是仅装饰层变化）；
// 2) 施放前保存棋盘/卡片/companion JS 节点引用，跨 casting→active→resolve 用 ===
//    复核同一节点身份；MutationObserver 证明未受影响卡片无内容 patch；
// 3) will-change 演出期出现（transform, opacity）、resolve/重开后撤回（auto）；
// 4) 全程 src setter 探针零调用（同宠物无重复 data URI 赋值）。
async function auditMotionEvidence() {
  const trials = [];
  for (const pet of catalogPets) {
    await pointerClick(`[data-pet="${pet.id}"]`, 40);
    const switchEntry = await evaluate('window.__srcProbeLog.length?window.__srcProbeLog[window.__srcProbeLog.length-1]:null');
    assert.ok(switchEntry && switchEntry.id === 'companion-image' && switchEntry.sameAsCurrent === false,
      `${pet.id} 换宠应恰好产生一次 companion src 赋值（新 data URI）`);
    const srcCallsBefore = await evaluate('window.__srcProbeLog.length');
    await setValue('level', 6);
    await setValue('seed', 20261120);
    await setValue('candidate-count', 4);
    await setValue('effect-duration', 3000);
    const anchorId = await evaluate("document.getElementById('anchor').value");
    await pointerClick(`[data-card-id="${anchorId}"]`, 40);
    // 施放前：保存节点引用并挂 MutationObserver（重试竞速时同样先重装）。
    const installed = await evaluate(installNodeRefsScript);
    const cardTotal = (await snapshot()).game.cards.length;
    assert.equal(installed.cardCount, cardTotal, `${pet.id} 节点引用须覆盖全部卡片`);
    let castingPair = null;
    for (let attempt = 0; attempt < 5 && castingPair === null; attempt += 1) {
      if (attempt > 0) {
        await pointerClick('#restart', 40);
        const anchorRetry = await evaluate("document.getElementById('anchor').value");
        await pointerClick(`[data-card-id="${anchorRetry}"]`, 40);
        await evaluate(installNodeRefsScript);
      }
      await pointerClick('#use-skill');
      const first = await evaluate(imageTransformScript);
      await delay(110);
      const second = await evaluate(imageTransformScript);
      if (first.phase === 'casting' && second.phase === 'casting') castingPair = { first, second };
    }
    assert.ok(castingPair, `${pet.id} casting 双采样竞速失败`);
    assert.match(castingPair.first.animationName, /^lab-/, `${pet.id} casting 宠物本体动画须为 lab- 家族`);
    assert.equal(castingPair.first.animationName, castingPair.second.animationName, `${pet.id} casting 两次采样须为同一本体动画`);
    assert.equal(castingPair.first.animationPlayState, 'running', `${pet.id} casting 宠物本体动画须处于运行态`);
    assert.match(castingPair.first.transform, /^matrix/, `${pet.id} casting 宠物本体 transform 须为矩阵（本体在动，非仅装饰层）`);
    assert.notEqual(castingPair.first.transform, castingPair.second.transform, `${pet.id} casting 两个时间点的矩阵字符串须不同`);
    const castingDelta = transformDelta(castingPair.first.transform, castingPair.second.transform);
    assert.ok(castingDelta !== null && castingDelta > 0.0004,
      `${pet.id} casting 矩阵数值须实际变化（仅装饰层变化不合格）：delta=${castingDelta}`);
    assert.equal(castingPair.first.willChange, 'transform, opacity', `${pet.id} casting 演出期 will-change 须提升`);
    assert.equal(castingPair.second.willChange, 'transform, opacity', `${pet.id} casting 期间 will-change 须保持`);
    const refsCasting = await evaluate(checkNodeRefsScript);
    assertNodeIdentity(refsCasting, `${pet.id} casting`);
    await waitFor("(function(){return window.SkillLab.getState().phase==='active';})()", `${pet.id} active 相位`);
    const activeFirst = await evaluate(imageTransformScript);
    await delay(240);
    const activeSecond = await evaluate(imageTransformScript);
    assert.equal(activeFirst.phase, 'active');
    assert.equal(activeSecond.phase, 'active', `${pet.id} active 双采样须都在 active 相位内`);
    assert.notEqual(activeFirst.transform, activeSecond.transform, `${pet.id} active 两个时间点的矩阵须不同`);
    const activeDelta = transformDelta(activeFirst.transform, activeSecond.transform);
    assert.ok(activeDelta !== null && activeDelta > 0.0004, `${pet.id} active 矩阵数值须实际变化：delta=${activeDelta}`);
    assert.equal(activeFirst.willChange, 'transform, opacity', `${pet.id} active 演出期 will-change 须保持`);
    const refsActive = await evaluate(checkNodeRefsScript);
    assertNodeIdentity(refsActive, `${pet.id} active`);
    const used = await snapshot();
    const effect = used.game.skillEffect;
    assert.ok(effect, `${pet.id} active 须有真实 effect`);

    // 手动收尾（须早于 3000ms 自动 timer）。
    await pointerClick('#resolve-skill', 40);
    const afterResolve = await evaluate(imageTransformScript);
    assert.equal(afterResolve.phase, 'idle', `${pet.id} 手动收尾后相位须回 idle`);
    assert.equal(afterResolve.animationName, 'none', `${pet.id} 收尾后宠物本体动画须停止`);
    assert.equal(afterResolve.willChange, 'auto', `${pet.id} resolve 后 will-change 须撤回`);
    const refsResolved = await evaluate(checkNodeRefsScript);
    assertNodeIdentity(refsResolved, `${pet.id} resolve`);
    const mutations = await evaluate(readMutationsScript);
    const changedIds = Object.keys(mutations.changed);
    assert.deepEqual(mutations.nonCard, [], `${pet.id} MutationObserver 不得捕获卡片外内容变化`);
    let allowed = [];
    if (pet.kind === 'candidates') {
      allowed = effect.candidateIds.slice();
      for (const id of changedIds) assert.ok(allowed.includes(id), `${pet.id} 内容 patch 只允许出现在候选卡：${id}`);
      for (const id of allowed) assert.ok(changedIds.includes(id), `${pet.id} 候选卡 ${id} 须实际出现内容 patch（藤蔓分镜贴图）`);
    } else if (pet.kind === 'direction') {
      assert.deepEqual(changedIds, [], `${pet.id} direction 演出不得改动任何卡片内容（罗盘/脚印在棋盘主题层）`);
    } else if (pet.kind === 'reveal') {
      allowed = [effect.anchorId, effect.partnerId];
      for (const id of changedIds) assert.ok(allowed.includes(id), `${pet.id} reveal 内容 patch 只允许 anchor/partner：${id}`);
      assert.ok(changedIds.includes(effect.partnerId), `${pet.id} partner 须实际被翻开（内容 patch）`);
      for (const id of changedIds) {
        for (const card of used.game.cards) {
          if (card.id === id && card.id !== effect.anchorId && card.id !== effect.partnerId) {
            throw new Error(`${pet.id} 未受影响卡片 ${id} 出现内容 patch`);
          }
        }
      }
    }
    const srcCallsAfter = await evaluate('window.__srcProbeLog.length');
    assert.equal(srcCallsAfter, srcCallsBefore, `${pet.id} 施放→active→resolve 全程不得对 companion src 赋值（相同 data URI 零重复赋值）`);
    await pointerClick('#restart', 60);
    const afterRestart = await evaluate(imageTransformScript);
    assert.equal(afterRestart.willChange, 'auto', `${pet.id} 重开后 will-change 须保持撤回`);
    assert.equal(afterRestart.phase, 'idle', `${pet.id} 重开后相位须为 idle`);
    const residue = await evaluate(residueScript);
    assertResidueClean(residue, `${pet.id} 运动差分审计后`);
    pass(`运动差分与节点复用：${pet.id}`, { kind: pet.kind, castingDelta, activeDelta, changedContentCards: changedIds.length });
    trials.push({
      petId: pet.id, kind: pet.kind,
      transform: {
        casting: { samples: [castingPair.first.transform, castingPair.second.transform], delta: castingDelta, at: [castingPair.first.t, castingPair.second.t] },
        active: { samples: [activeFirst.transform, activeSecond.transform], delta: activeDelta, at: [activeFirst.t, activeSecond.t] },
        animationName: castingPair.first.animationName,
      },
      willChange: { casting: 'transform, opacity', active: 'transform, opacity', afterResolve: afterResolve.willChange, afterRestart: afterRestart.willChange },
      nodeReuse: {
        cardCount: refsResolved.cardCount,
        identity: { board: refsResolved.boardSame, companion: refsResolved.companionSame, motion: refsResolved.motionSame, allCards: refsResolved.allCardsSame, order: refsResolved.orderSame },
        identityCheckedBy: '施放前保存 JS 节点引用，casting/active/resolve 三点用 === 与 board.children 位置复核',
        contentMutations: { allowed, changed: mutations.changed, unchangedCards: cardTotal - changedIds.length },
      },
      srcAssignmentsDuringPerformance: 0,
    });
  }
  pass('三宠运动差分（casting/active 双采样矩阵变化）与 will-change 生命周期（演出期提升、resolve/重开撤回）', { pets: trials.length });
  return { effectDurationMs: 3000, transformThreshold: 0.0004, method: 'getComputedStyle(#companion-image).transform 双时间点采样 + 数值差分', trials };
}

// ===== 慢放预设与真实「重播演出」审计 =====
// 1) 默认 3000（auditDeterminism 已核初始态）与 1200/3000/6000 快捷预设真实生效
//    （状态 + aria-pressed + 输入框互斥高亮 + 1200/6000 施放后 LAB 定时器准时 resolve）；
// 2) 点击真实「重播演出」按钮（#replay-performance）：同 pet/level/seed/首卡确定性
//    复现，调用轨迹新增 selectCard、canUsePetSkill、usePetSkill，能量与真实
//    effect/resolve 正常，绝无伪造 effect；
// 3) 覆盖重播后手动（#resolve-skill）与自动（LAB 定时器）两条清理链。
async function auditReplay() {
  const pet = catalogPets.find((entry) => entry.kind === 'candidates') ?? catalogPets[0];
  await pointerClick(`[data-pet="${pet.id}"]`, 40);
  const presets = [];
  for (const ms of [1200, 6000, 3000]) {
    await pointerClick(`button[data-effect-duration="${ms}"]`, 40);
    const state = await snapshot();
    assert.equal(state.effectDuration, ms, `慢放预设 ${ms} 须真实写入 effectDuration`);
    const pressed = await evaluate(`(function(){var b=document.querySelector('button[data-effect-duration="${ms}"]');return {pressed:b.getAttribute('aria-pressed'),active:b.classList.contains('active'),input:document.getElementById('effect-duration').value};})()`);
    assert.equal(pressed.pressed, 'true', `预设 ${ms} 须 aria-pressed=true`);
    assert.equal(pressed.active, true, `预设 ${ms} 须带 active 高亮`);
    assert.equal(pressed.input, String(ms), `预设 ${ms} 须同步效果时长输入框`);
    const othersOff = await evaluate(`Array.from(document.querySelectorAll('[data-effect-duration]')).filter(function(b){return Number(b.dataset.effectDuration)!==${ms};}).every(function(b){return b.getAttribute('aria-pressed')==='false'&&!b.classList.contains('active');})`);
    assert.equal(othersOff, true, `预设 ${ms} 激活时其余预设须取消`);
    presets.push({ ms, effectDuration: state.effectDuration, ariaPressed: pressed.pressed, input: pressed.input });
  }
  pass('1200/3000/6000 慢放预设真实生效（状态/aria/输入框互斥高亮）', { presets: presets.map((entry) => entry.ms) });

  // 预设作用于真实施放：LAB 定时器按预设总时长准时调用真实 resolvePetSkill。
  const timed = [];
  for (const [ms, low, high] of [[1200, 1150, 2400], [6000, 5900, 7200]]) {
    await pointerClick(`button[data-effect-duration="${ms}"]`, 40);
    await setValue('level', 6);
    await setValue('seed', 20261120);
    await setValue('candidate-count', 4);
    const anchorId = await evaluate("document.getElementById('anchor').value");
    await pointerClick(`[data-card-id="${anchorId}"]`, 40);
    await pointerClick('#use-skill');
    const cast = await snapshot();
    assert.equal(cast.phasePlan.requestedDurationMs, ms, `${ms} 预设施放后 phasePlan 须记录该总时长`);
    assert.equal(cast.game.resonanceEnergy, 0, `${ms} 预设施放须真实耗能`);
    await waitUntil("(function(){return window.SkillLab.getState().phase==='idle'&&window.SkillLab.getState().game.skillEffect===null;})()", `${ms} 预设自动收尾`, ms + 6000);
    const settled = await snapshot();
    assert.equal(settled.callLog.some((call) => call.name === 'resolvePetSkill' && call.detail.trigger === 'LAB_ONLY.timer'), true, `${ms} 预设须由 LAB 定时器调用真实 resolvePetSkill`);
    const castEvent = settled.phaseTrace.find((entry) => entry.event === 'phase' && entry.to === 'casting');
    const resolveEvent = settled.phaseTrace.find((entry) => entry.event === 'resolve');
    assert.ok(castEvent && resolveEvent, `${ms} 预设相位轨迹须完整`);
    const gap = Date.parse(resolveEvent.at) - Date.parse(castEvent.at);
    assert.ok(gap >= low && gap <= high, `${ms} 预设 casting→resolve 实际间隔异常：${gap}ms`);
    const residue = await evaluate(residueScript);
    assertResidueClean(residue, `${ms} 预设自动收尾后`);
    timed.push({ presetMs: ms, requestedDurationMs: cast.phasePlan.requestedDurationMs, resolveGapMs: gap, resolveTrigger: 'LAB_ONLY.timer' });
  }
  pass('1200/6000 预设作用于真实施放：LAB 定时器准时真实 resolve 且无残留', { timed });

  // 默认 3000 重播链：首演 → 手动收尾（保留 lastPerformance）→ 点击真实重播按钮。
  await pointerClick('button[data-effect-duration="3000"]', 40);
  await setValue('level', 6);
  await setValue('seed', 20261120);
  await setValue('candidate-count', 4);
  await setValue('effect-duration', 3000);
  const anchorId = await evaluate("document.getElementById('anchor').value");
  await pointerClick(`[data-card-id="${anchorId}"]`, 40);
  await pointerClick('#use-skill');
  await waitFor("(function(){return window.SkillLab.getState().phase==='active';})()", '重播前首演 active');
  const firstRun = await snapshot();
  const fingerprintOf = (state) => state.game.cards.map((card) => `${card.id}:${card.symbol}:${card.isFlipped}`).join('|');
  const saved = firstRun.lastPerformance;
  assert.ok(saved && saved.firstCardId === anchorId, '首演须保存 lastPerformance（含首卡）');
  const effectBaseline = JSON.stringify(firstRun.game.skillEffect);
  await pointerClick('#resolve-skill', 40);
  const resolvedBefore = await snapshot();
  assert.equal(resolvedBefore.phase, 'idle', '首演手动收尾后须回 idle');
  assert.equal(resolvedBefore.lastPerformance.firstCardId, anchorId, '手动收尾后 lastPerformance 须保留');
  await pointerClick('#replay-performance', 40);
  const replayed = await snapshot();
  assert.ok(replayed.phase === 'casting' || replayed.phase === 'active', '重播须重新进入演出相位');
  assert.equal(replayed.petId, saved.petId, '重播须还原同一宠物');
  assert.equal(replayed.level, saved.level, '重播须还原同一关卡');
  assert.equal(replayed.seed, saved.seed, '重播须还原同一种子');
  assert.equal(replayed.game.selectedIds[0], anchorId, '重播须重走真实首翻同一首卡');
  assert.equal(fingerprintOf(replayed), fingerprintOf(firstRun), '重播后同 pet/level/seed/首卡须确定性一致');
  assert.equal(replayed.game.resonanceEnergy, 0, '重播须真实耗能 1→0');
  assert.equal(replayed.game.hintUsed, true, '重播后技能锁须同步生效');
  assert.equal(JSON.stringify(replayed.game.skillEffect), effectBaseline, '重播 effect 须与首演真实 effect 完全一致（零伪造）');
  assert.equal(replayed.phasePlan.requestedDurationMs, 3000, '重播须沿用保存的 3000ms 默认总时长');
  const names = replayed.callLog.map((call) => call.name);
  for (const required of ['selectCard', 'canUsePetSkill', 'usePetSkill']) {
    assert.equal(names.includes(required), true, `重播调用轨迹必须新增 ${required}`);
  }
  const selectEntry = replayed.callLog.find((call) => call.name === 'selectCard');
  assert.equal(selectEntry.detail.id, anchorId, '重播 selectCard 须指向同一首卡');
  assert.equal(selectEntry.detail.changed, true, '重播首翻须被真实 selectCard 接受');
  const canEntry = replayed.callLog.find((call) => call.name === 'canUsePetSkill');
  assert.equal(canEntry.detail.petId, saved.petId, '重播 canUsePetSkill 须针对同一宠物');
  const useEntry = replayed.callLog.find((call) => call.name === 'usePetSkill');
  assert.equal(useEntry.detail.changed, true, '重播 usePetSkill 须真实产生效果');
  assert.equal(useEntry.detail.energyBefore, 1, '重播耗能前须为满能量');
  assert.equal(useEntry.detail.energyAfter, 0, '重播耗能后须为 0');
  assert.equal(useEntry.detail.effectKind, pet.kind, '重播 effect kind 须为真实技能类型');
  assert.deepEqual(replayed.callLog.filter((call) => call.name === 'LAB_ONLY.replay').map((call) => call.detail.event), ['start', 'started'], '重播轨迹须记录 start→started 且未被守卫拒绝');
  assert.match(replayed.notice, /重播演出已启动/, '重播成功提示须出现');
  // 重播后手动清理。
  await waitFor("(function(){return window.SkillLab.getState().phase==='active';})()", '重播 active（手动清理前）');
  await pointerClick('#resolve-skill', 40);
  const manualClean = await evaluate(residueScript);
  assertResidueClean(manualClean, '重播后手动收尾');
  assert.equal(manualClean.lastCleanup.reason, 'resolve:manual', '重播后手动清理须走 manual resolve 链');
  // 再次重播 → 自动清理（LAB 定时器 3000ms 真实 resolvePetSkill）。
  await pointerClick('#replay-performance', 40);
  const replayedAgain = await snapshot();
  assert.ok(replayedAgain.phase === 'casting' || replayedAgain.phase === 'active', '第二次重播须重新进入演出相位');
  assert.equal(fingerprintOf(replayedAgain), fingerprintOf(firstRun), '第二次重播仍须确定性一致');
  await waitUntil("(function(){return window.SkillLab.getState().phase==='idle'&&window.SkillLab.getState().game.skillEffect===null;})()", '重播后自动收尾', 9000);
  const autoSettled = await snapshot();
  assert.equal(autoSettled.phase, 'idle', '重播后自动收尾须回 idle');
  assert.equal(autoSettled.callLog.some((call) => call.name === 'resolvePetSkill' && call.detail.trigger === 'LAB_ONLY.timer'), true, '重播后自动清理须由 LAB 定时器调用真实 resolvePetSkill');
  const autoResidue = await evaluate(residueScript);
  assertResidueClean(autoResidue, '重播后自动收尾');
  pass('真实「重播演出」：同 pet/level/seed/首卡确定性、调用轨迹新增 selectCard/canUsePetSkill/usePetSkill、能量与真实 effect 一致、自动+手动清理', { petId: saved.petId, firstCardId: anchorId });
  return {
    presets, timed,
    defaultEffectDurationMs: 3000,
    replay: {
      petId: saved.petId, level: saved.level, seed: saved.seed, firstCardId: anchorId,
      fingerprint: fingerprintOf(firstRun),
      deterministic: true,
      effectIdenticalToFirstRun: true,
      callTrace: { selectCard: selectEntry.detail, canUsePetSkill: canEntry.detail, usePetSkill: useEntry.detail, replayEvents: ['start', 'started'] },
      energy: { before: 1, after: 0 },
      cleanup: { manual: { reason: 'resolve:manual', clean: true }, automatic: { trigger: 'LAB_ONLY.timer', clean: true } },
    },
  };
}

// 蒲瞳分镜证据：companion 枝桠层（阶段/透明度/解码尺寸/src 指纹）、宠物本体转身
// 矩阵、候选卡藤蔓层阶段与可读性（文字标签/aria-label/半透明度）。
const storyboardDomScript = `(function(){
  function cs(el){var c=getComputedStyle(el);return {animationName:c.animationName,transform:c.transform,opacity:c.opacity};}
  var s=window.SkillLab.getState();
  var motion=document.getElementById('companion-motion');
  var image=document.getElementById('companion-image');
  var board=document.getElementById('board');
  var branch=motion.querySelector('.companion-branch-stage');
  var candidates=Array.prototype.slice.call(board.querySelectorAll('.card.candidate'));
  var leafscan=candidates.length?candidates[0].querySelector('.board-leafscan'):null;
  var stage=leafscan?leafscan.querySelector('.board-leafscan-stage'):null;
  var imageCs=getComputedStyle(image);
  return {phase:s.phase,petId:s.petId,motionStages:s.motionStages,t:Math.round(performance.now()),
    image:{transform:imageCs.transform,animationName:imageCs.animationName,willChange:imageCs.willChange},
    branch:branch?{stageId:branch.getAttribute('data-motion-stage'),styleOpacity:branch.style.opacity,computed:cs(branch),
      naturalWidth:branch.naturalWidth,naturalHeight:branch.naturalHeight,srcLength:branch.src.length}:null,
    candidates:{count:candidates.length,
      tags:Array.prototype.map.call(board.querySelectorAll('.card.candidate .tag'),function(t){return t.textContent;}),
      ariaLabels:candidates.slice(0,4).map(function(c){return c.getAttribute('aria-label');}),
      stageId:stage?stage.getAttribute('data-motion-stage'):null,
      stageStyleOpacity:stage?stage.style.opacity:null,
      stageComputed:stage?cs(stage):null,
      stageNaturalWidth:stage?stage.naturalWidth:null,
      stageNaturalHeight:stage?stage.naturalHeight:null,
      leafscanDisplay:leafscan?cs(leafscan).display:null}};
})()`;

// 枝桠层几何证据（视觉驳回回归）：枝桠透明中心对齐 companion-image 中心、
// 完整落在 companion 面板内（不跑出面板）、无负 left/top、不被 390×844 视口
// 裁切、层尺寸 ≥88px（铺满演出层，未被通用 .companion img 66px 规则压小）。
const storyboardGeometryScript = `(function(){
  function rect(el){if(!el)return null;var r=el.getBoundingClientRect();
    function r2(v){return Math.round(v*100)/100;}
    return {left:r2(r.left),top:r2(r.top),right:r2(r.right),bottom:r2(r.bottom),width:r2(r.width),height:r2(r.height),centerX:r2(r.left+r.width/2),centerY:r2(r.top+r.height/2)};}
  var motion=document.getElementById('companion-motion');
  var branch=motion?motion.querySelector('.companion-branch-stage'):null;
  var image=document.getElementById('companion-image');
  var panel=document.getElementById('companion-root');
  return {phase:window.SkillLab.getState().phase,
    viewport:{width:window.innerWidth,height:window.innerHeight},
    branch:rect(branch),image:rect(image),panel:rect(panel),
    earA:rect(document.querySelector('.companion-gaze-ear--a')),
    earB:rect(document.querySelector('.companion-gaze-ear--b'))};
})()`;

function assertStoryboardGeometry(geometry, label) {
  assert.ok(geometry && geometry.branch, `${label}：companion 枝桠层须存在（几何断言）`);
  assert.equal(geometry.phase, 'active', `${label}：几何采样须处于 active 相位`);
  assert.equal(geometry.viewport.width, 390, `${label}：几何采样须在 390×844 视口`);
  const { branch, image, panel } = geometry;
  // 枝桠透明中心（=枝桠层中心）对齐 companion-image 中心，≤3px。
  assert.ok(Math.abs(branch.centerX - image.centerX) <= 3 && Math.abs(branch.centerY - image.centerY) <= 3,
    `${label}：枝桠透明中心须对齐 companion-image 中心（实测 dx=${branch.centerX - image.centerX} dy=${branch.centerY - image.centerY}）`);
  // 枝桠层完整落在 companion 面板内（不得跑出面板）。
  assert.ok(branch.left >= panel.left - 0.5 && branch.top >= panel.top - 0.5 && branch.right <= panel.right + 0.5 && branch.bottom <= panel.bottom + 0.5,
    `${label}：枝桠层须位于 companion 面板内（实测 branch=${JSON.stringify(branch)} panel=${JSON.stringify(panel)}）`);
  // 无负 left/top。
  assert.ok(branch.left >= 0 && branch.top >= 0, `${label}：枝桠层不得出现负 left/top（实测 left=${branch.left} top=${branch.top}）`);
  // 不被 390×844 视口裁切。
  assert.ok(branch.right <= 390 && branch.bottom <= 844, `${label}：枝桠层不得被视口裁切（实测 right=${branch.right} bottom=${branch.bottom}）`);
  // 枝桠层须铺满演出层（≥88px）：曾因 .companion img{width:66px} 特异度压过
  // 单类规则，枝桠被钉成 66px 落在层左上角（宠物左上偏 52px、页面左上被裁切）。
  assert.ok(branch.width >= 88 && branch.height >= 88, `${label}：枝桠层尺寸须≥88px（实测 ${branch.width}×${branch.height}）`);
  // 叶耳须锚回宠物头部：位于面板内、横向与宠物本体相交、高度在宠物头部。
  for (const [earName, ear] of [['左叶耳', geometry.earA], ['右叶耳', geometry.earB]]) {
    assert.ok(ear, `${label}：${earName}须存在`);
    assert.ok(ear.left >= panel.left - 0.5 && ear.right <= panel.right + 0.5 && ear.top >= panel.top - 0.5 && ear.bottom <= panel.bottom + 0.5,
      `${label}：${earName}须位于 companion 面板内（实测 ${JSON.stringify(ear)}）`);
    assert.ok(ear.right > image.left && ear.left < image.right, `${label}：${earName}须贴近宠物本体（横向相交）`);
    assert.ok(ear.centerY <= image.centerY + 4, `${label}：${earName}须位于宠物头部高度`);
  }
  return {
    centerDelta: { dx: Math.round((branch.centerX - image.centerX) * 100) / 100, dy: Math.round((branch.centerY - image.centerY) * 100) / 100 },
    layerSize: `${branch.width}x${branch.height}`,
    insidePanel: true, nonNegative: true, unclipped: true,
    branch, panel,
  };
}

// 蒲瞳（candidates 技能宠物，目录驱动取 id）枝桠生长/藤蔓缠绕/叶印分镜审计：
// 与 motion-assets manifest 逐阶段核对（id/opacity/durationRatio/素材字节/SHA-256），
// 施放后等待真实阶段推进，采集两张 390×844 截图并留下阶段/透明度/可读性证据。
async function auditPutongStoryboard() {
  const pet = catalogPets.find((entry) => entry.kind === 'candidates');
  assert.ok(pet, '目录须包含 candidates 技能宠物（蒲瞳）');
  const registry = presentationRegistry.pets.find((entry) => entry.petId === pet.id).registry;
  const slug = pet.id.replace(/-/g, '');
  const assetsBase = path.join(root, 'motion-assets');
  const directories = readdirSync(assetsBase, { withFileTypes: true })
    .filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  let manifestDir = null;
  let manifest = null;
  for (const directory of directories) {
    const manifestPath = path.join(assetsBase, directory, 'manifest.json');
    if (!existsSync(manifestPath)) continue;
    const parsed = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (parsed.petMotion === registry.petMotion && parsed.boardTheme === registry.boardTheme) {
      manifestDir = path.join(assetsBase, directory);
      manifest = parsed;
      break;
    }
  }
  assert.ok(manifest, `未找到 ${pet.id}（petMotion=${registry.petMotion}）的分镜素材 manifest`);
  assert.equal(manifest.pet, slug, '分镜 manifest 宠物标识须与目录宠物对应');
  const declaredPetStages = manifest.sequences[registry.petMotion].stages;
  const declaredBoardStages = [...manifest.sequences[registry.boardTheme].stages, manifest.sequences[registry.boardTheme].final];
  assert.equal(declaredPetStages.length, 3, '蒲瞳枝桠分镜须为三阶段（萌芽/抽条/成荫）');
  assert.equal(declaredBoardStages.length, 4, '候选卡藤蔓分镜须为三阶段 + 叶印终帧');
  const expectSrc = (file) => `data:image/png;base64,${readFileSync(path.join(manifestDir, file)).toString('base64')}`;
  for (const step of [...declaredPetStages, ...declaredBoardStages]) {
    const png = Buffer.from(expectSrc(step.file).slice('data:image/png;base64,'.length), 'base64');
    assert.ok(png.subarray(0, 8).equals(pngSignature), `分镜素材须为 PNG：${step.file}`);
    assert.equal(png.length, step.png_bytes, `分镜素材字节须与 manifest 一致：${step.file}`);
    assert.equal(createHash('sha256').update(png).digest('hex'), manifest.assets[step.file].sha256, `分镜素材 SHA-256 须与 manifest 一致：${step.file}`);
  }
  // 页面内嵌序列与 manifest 逐阶段核对（id / opacity / durationRatio）。
  const sequences = await evaluate(`(function(){
    function slim(seq){return seq?{role:seq.role,steps:seq.steps.map(function(s){return {id:s.id,opacity:s.opacity,durationRatio:s.durationRatio};})}:null;}
    return {petMotion:slim(window.SKILL_LAB_MOTION_ASSETS[${JSON.stringify(registry.petMotion)}]),boardTheme:slim(window.SKILL_LAB_MOTION_ASSETS[${JSON.stringify(registry.boardTheme)}])};
  })()`);
  assert.ok(sequences.petMotion && sequences.boardTheme, '页面须内嵌蒲瞳枝桠与藤蔓分镜序列');
  assert.equal(sequences.petMotion.role, 'petMotion');
  assert.equal(sequences.boardTheme.role, 'boardTheme');
  assert.deepEqual(sequences.petMotion.steps, declaredPetStages.map((step) => ({ id: step.id, opacity: Number(step.opacity), durationRatio: Number(step.durationRatio) })), '枝桠分镜阶段须与 manifest 一致');
  assert.deepEqual(sequences.boardTheme.steps, declaredBoardStages.map((step) => ({ id: step.id, opacity: Number(step.opacity), durationRatio: Number(step.durationRatio) })), '藤蔓分镜阶段（含叶印终帧）须与 manifest 一致');

  // 真实施放（10000ms 总时长给分镜留足推进窗口），等待阶段真实推进后采集。
  assert.equal(await evaluate('window.innerWidth'), 390, '蒲瞳分镜截图须在 390×844 视口采集');
  await pointerClick(`[data-pet="${pet.id}"]`, 40);
  await setValue('level', 6);
  await setValue('seed', 20261120);
  await setValue('candidate-count', 4);
  await setValue('effect-duration', 10000);
  const anchorId = await evaluate("document.getElementById('anchor').value");
  await pointerClick(`[data-card-id="${anchorId}"]`, 40);
  await pointerClick('#use-skill');
  const effect = (await snapshot()).game.skillEffect;
  assert.ok(effect && effect.kind === 'candidates', '蒲瞳分镜须基于真实 candidates effect');
  await waitFor("(function(){return window.SkillLab.getState().phase==='active';})()", '蒲瞳分镜 active 相位');
  const petMotionKey = `petMotion:${registry.petMotion}`;
  const boardThemeKey = `boardTheme:${registry.boardTheme}`;
  // 枝桠生长（成荫，petMotion 第 3 阶段）：转身 + 周围枝桠合抱成环。
  await waitFor(`(function(){return (window.SkillLab.getState().motionStages[${JSON.stringify(petMotionKey)}]||0)>=2;})()`, '蒲瞳枝桠成荫阶段', 9000);
  const growth = await evaluate(storyboardDomScript);
  assert.equal(growth.phase, 'active');
  assert.equal(growth.motionStages[petMotionKey], 2, '枝桠生长截图须停在成荫阶段（第 3 阶段）');
  assert.ok(growth.branch, 'companion 枝桠分镜层须存在');
  assert.equal(growth.branch.stageId, declaredPetStages[2].id, '枝桠层须展示成荫阶段素材');
  assert.ok(growth.branch.naturalWidth > 0 && growth.branch.naturalHeight > 0, '枝桠阶段素材须真实解码');
  assert.ok(Number(growth.branch.styleOpacity) >= 0.9, `枝桠成荫阶段须接近全透明度上限：${growth.branch.styleOpacity}`);
  assert.match(growth.branch.computed.animationName, /^lab-/, '枝桠层须保持呼吸动画');
  assert.ok(/^matrix/.test(growth.branch.computed.transform), '枝桠层 computed transform 须生效');
  assert.match(growth.image.animationName, /^lab-/, '蒲瞳本体动画须运行');
  assert.ok(/^matrix3d\(/.test(growth.image.transform), '蒲瞳本体须处于 rotateY 转身（matrix3d 3D 矩阵）');
  assert.equal(growth.image.willChange, 'transform, opacity', '分镜演出期 will-change 须保持提升');
  // 转身差分：成荫阶段两点采样，矩阵须继续变化（转身进行中，不是定格贴图）。
  const turnFirst = await evaluate(imageTransformScript);
  await delay(120);
  const turnSecond = await evaluate(imageTransformScript);
  const turnDelta = transformDelta(turnFirst.transform, turnSecond.transform);
  assert.ok(turnDelta !== null && turnDelta > 0.01, `蒲瞳转身矩阵须持续变化：delta=${turnDelta}`);
  // 藤蔓已缠绕候选卡（boardTheme 处于三阶段内，未到叶印终帧）。
  assert.equal(growth.candidates.count, effect.candidateIds.length, '候选卡数量须与真实 effect 一致');
  assert.deepEqual(growth.candidates.tags, Array.from({ length: growth.candidates.count }, () => '候选'), '缠绕期候选卡文字须保留可读');
  assert.ok(growth.candidates.stageId, '候选卡须已出现藤蔓分镜层');
  assert.ok(declaredBoardStages.slice(0, 3).map((step) => step.id).includes(growth.candidates.stageId), `缠绕期须处于藤蔓阶段（未到叶印终帧）：${growth.candidates.stageId}`);
  const branchSrc = await evaluate("document.querySelector('#companion-motion .companion-branch-stage').src");
  assert.equal(branchSrc, expectSrc(declaredPetStages[2].file), '枝桠成荫阶段须展示 manifest 登记的真实 PNG（data URI 逐字节一致）');
  await evaluate("document.querySelector('.game').scrollIntoView({block:'start',behavior:'instant'});true");
  // 截图同一滚动/视口条件下复核枝桠层几何（驳回回归：中心距/面板内/无负坐标/不裁切/层尺寸）。
  const growthGeometry = assertStoryboardGeometry(await evaluate(storyboardGeometryScript), '枝桠生长截图');
  const growthShot = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false }, sessionId);
  const growthPath = path.join(root, `skill-lab-${slug}-branch-growth-390x844.png`);
  writeFileSync(growthPath, Buffer.from(growthShot.data, 'base64'));
  const growthVerified = await verifyPngShot(growthPath, pet.id, 'active');
  pass('蒲瞳枝桠生长分镜截图（成荫阶段 + rotateY 转身差分 + 候选卡可读 + 枝桠环环绕宠物）', { stageId: declaredPetStages[2].id, bytes: growthVerified.bytes, turnDelta, centerDelta: growthGeometry.centerDelta, layerSize: growthGeometry.layerSize, insidePanel: true });

  // 藤蔓退去叶印（boardTheme 终帧 leaf-print）：候选卡恢复可读、留半透明叶印。
  await waitFor(`(function(){return (window.SkillLab.getState().motionStages[${JSON.stringify(boardThemeKey)}]||0)>=3;})()`, '蒲瞳藤蔓退去叶印终帧', 6000);
  const leafMark = await evaluate(storyboardDomScript);
  assert.equal(leafMark.phase, 'active', '叶印截图须仍处于 active 相位（10000ms 总时长内）');
  assert.equal(leafMark.motionStages[boardThemeKey], 3, '叶印截图须停在 leaf-print 终帧');
  assert.equal(leafMark.candidates.stageId, declaredBoardStages[3].id, '候选卡藤蔓层须展示叶印终帧素材');
  assert.ok(leafMark.candidates.stageNaturalWidth > 0, '叶印素材须真实解码');
  const leafOpacity = Number(leafMark.candidates.stageStyleOpacity);
  assert.ok(leafOpacity > 0.5 && leafOpacity <= 0.92, `叶印须为半透明退去效果：opacity=${leafOpacity}`);
  assert.equal(leafMark.candidates.count, effect.candidateIds.length, '叶印期候选卡数量须保持');
  assert.deepEqual(leafMark.candidates.tags, Array.from({ length: leafMark.candidates.count }, () => '候选'), '叶印期候选卡文字须保留可读');
  assert.ok(leafMark.candidates.ariaLabels.every((label) => label && /候选/.test(label)), '叶印期候选卡 aria-label 须保留可读信息');
  const leafSrc = await evaluate("(function(){var el=document.querySelector('#board .card.candidate .board-leafscan-stage');return el?el.src:null;})()");
  assert.equal(leafSrc, expectSrc(declaredBoardStages[3].file), '叶印终帧须展示 manifest 登记的真实 PNG（data URI 逐字节一致）');
  await evaluate("document.querySelector('.game').scrollIntoView({block:'start',behavior:'instant'});true");
  // 叶印截图同样复核枝桠层几何（分镜全程枝桠环保持环绕宠物、不外飘）。
  const leafGeometry = assertStoryboardGeometry(await evaluate(storyboardGeometryScript), '叶印截图');
  const leafShot = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false }, sessionId);
  const leafPath = path.join(root, `skill-lab-${slug}-leaf-mark-390x844.png`);
  writeFileSync(leafPath, Buffer.from(leafShot.data, 'base64'));
  const leafVerified = await verifyPngShot(leafPath, pet.id, 'active');
  pass('蒲瞳藤蔓退去叶印分镜截图（leaf-print 终帧 + 半透明 + 候选可读 + 枝桠环仍环绕宠物）', { stageId: declaredBoardStages[3].id, bytes: leafVerified.bytes, leafOpacity, centerDelta: leafGeometry.centerDelta, layerSize: leafGeometry.layerSize });
  // 分镜阶段推进顺序（phaseTrace motionStage 事件）须与 manifest 阶段一致。
  const settled = await snapshot();
  const petStageEvents = settled.phaseTrace.filter((entry) => entry.event === 'motionStage' && entry.role === 'petMotion').map((entry) => entry.stageId);
  const boardStageEvents = settled.phaseTrace.filter((entry) => entry.event === 'motionStage' && entry.role === 'boardTheme').map((entry) => entry.stageId);
  assert.deepEqual(petStageEvents, declaredPetStages.map((step) => step.id), '枝桠分镜须按 manifest 阶段顺序真实推进');
  assert.deepEqual(boardStageEvents, declaredBoardStages.map((step) => step.id), '藤蔓分镜须按 manifest 阶段顺序真实推进（含 leaf-print）');
  await pointerClick('#resolve-skill', 40);
  const residue = await evaluate(residueScript);
  assertResidueClean(residue, '蒲瞳分镜审计后');
  const project = path.resolve(root, '../..');
  return {
    petId: pet.id, kind: pet.kind,
    storyboard: 'casting 转身（rotateY）→ 周围枝桠三阶段生长（萌芽/抽条/成荫）→ 候选卡藤蔓三阶段缠绕 → 藤蔓退去留半透明叶印',
    manifest: {
      relativePath: path.relative(project, manifestDir).split(path.sep).join('/'),
      petMotion: registry.petMotion, boardTheme: registry.boardTheme,
      petStages: declaredPetStages.map((step) => ({ id: step.id, opacity: Number(step.opacity), durationRatio: Number(step.durationRatio), note: step.note })),
      boardStages: declaredBoardStages.map((step) => ({ id: step.id, opacity: Number(step.opacity), durationRatio: Number(step.durationRatio), note: step.note })),
      assetIntegrity: '每阶段 PNG 字节数与 SHA-256 均与 manifest 复核一致；页面展示 src 与磁盘 PNG base64 逐字节一致',
    },
    growth: {
      stageId: declaredPetStages[2].id, stageOpacity: Number(growth.branch.styleOpacity),
      natural: { width: growth.branch.naturalWidth, height: growth.branch.naturalHeight },
      turn: { samples: [turnFirst.transform, turnSecond.transform], delta: turnDelta, matrix3d: true },
      candidates: { count: growth.candidates.count, tags: growth.candidates.tags, vineStageId: growth.candidates.stageId },
      srcMatchesManifest: true,
      geometry: growthGeometry,
    },
    leafMark: {
      stageId: declaredBoardStages[3].id, stageOpacity: leafOpacity,
      natural: { width: leafMark.candidates.stageNaturalWidth, height: leafMark.candidates.stageNaturalHeight },
      candidates: { count: leafMark.candidates.count, tags: leafMark.candidates.tags, ariaReadable: true },
      srcMatchesManifest: true,
      geometry: leafGeometry,
    },
    geometryContract: '驳回回归：枝桠层 boundingRect 中心距 companion-image 中心 ≤3px、完整位于 companion 面板内（无跑出面板）、无负 left/top、不被 390×844 视口裁切、层尺寸 ≥88px（铺满演出层）；叶耳锚回宠物头部。两张分镜截图采集时同条件复核。',
    stageOrder: { petMotion: petStageEvents, boardTheme: boardStageEvents },
    shots: [growthVerified, leafVerified],
    residue: 'resolve 后无残留（主题层/动作层/两类 timer 全清）',
    visualReview: '截图仅为相位/阶段证据；画面质量由主窗口人工复核，本审计不以截图等同视觉验收',
  };
}

// src setter 只读探针汇总：全部运行期属性赋值都可解释（换宠新 URI）、
// 无同值重复赋值、相邻赋值值不同、探针未改变 companion 图像行为。
async function auditSrcProbe() {
  const log = await evaluate('window.__srcProbeLog.map(function(e){return {id:e.id,at:e.at,phase:e.phase,valueLength:e.valueLength,valueHash:e.valueHash,sameAsCurrent:e.sameAsCurrent};})');
  assert.ok(Array.isArray(log) && log.length >= 1, 'src 探针须捕获到至少一次换宠赋值');
  for (const entry of log) {
    assert.equal(entry.id, 'companion-image', `src 探针只应捕获 companion-image 的属性赋值：${JSON.stringify(entry)}`);
    assert.equal(entry.sameAsCurrent, false, `不得对相同 data URI 重复赋值：${JSON.stringify(entry)}`);
    assert.ok(entry.valueLength > 1000, `companion src 须为完整内嵌 data URI：${entry.valueLength}`);
  }
  for (let index = 1; index < log.length; index += 1) {
    assert.notEqual(log[index].valueHash, log[index - 1].valueHash, '相邻两次 src 赋值不得是同一 data URI');
  }
  assert.equal(await evaluate("(function(){var img=document.getElementById('companion-image');return img.complete&&img.naturalWidth>0&&img.src.indexOf('data:image/png;base64,')===0;})()"), true, '探针不得改变 companion 图像行为（仍真实解码）');
  pass(`companion src 只读计数探针：${log.length} 次赋值全部为换宠新 URI、零同值重复赋值、行为未改变`);
  return {
    probe: 'Object.defineProperty(HTMLImageElement.prototype, "src") 只读计数包装：登记后调用原 setter，不改行为',
    totalAssignments: log.length,
    redundantAssignments: 0,
    duringPerformanceAssignments: 0,
    distinctConsecutiveValues: true,
    behaviorUnchanged: true,
    log,
  };
}

async function auditPresentationRegistry() {
  const data = await evaluate(`(function(){
    var P=window.SkillLabProduction;
    var pets=P.pets.PET_CATALOG.map(function(pet){
      var def=P.skillPresentation.SKILL_PRESENTATION_REGISTRY[pet.id];
      function view(phase){var v=P.skillPresentation.getSkillPresentation(pet.id,phase);return {petMotion:v.petMotion,boardTheme:v.boardTheme,staticPetMotion:v.staticFallback.petMotion,staticBoardTheme:v.staticFallback.boardTheme,castingDurationMs:v.castingDurationMs,resolveAfterMs:v.resolveAfterMs};}
      return {petId:pet.id,kind:P.viewModels.PET_SKILL_PRESENTATIONS[pet.id].kind,
        registry:{petMotion:def.petMotion,boardTheme:def.boardTheme,castingDurationMs:def.castingDurationMs,resolveAfterMs:def.resolveAfterMs,staticPetMotion:def.staticFallback.petMotion,staticBoardTheme:def.staticFallback.boardTheme},
        views:{casting:view('casting'),active:view('active'),idle:view('idle'),resolve:view('resolve')}};
    });
    return {pets:pets,registryKeys:Object.keys(P.skillPresentation.SKILL_PRESENTATION_REGISTRY).sort()};
  })()`);
  assert.equal(data.pets.length, catalogPets.length, '页面注册表须覆盖全部目录宠物');
  for (const pet of data.pets) {
    const r = pet.registry;
    const full = { petMotion: r.petMotion, boardTheme: r.boardTheme, staticPetMotion: r.staticPetMotion, staticBoardTheme: r.staticBoardTheme, castingDurationMs: r.castingDurationMs, resolveAfterMs: r.resolveAfterMs };
    assert.notEqual(r.petMotion, 'idle', `${pet.petId} 注册表须有宠物动作`);
    assert.notEqual(r.boardTheme, 'none', `${pet.petId} 注册表须有棋盘主题`);
    assert.ok(r.castingDurationMs > 0 && r.castingDurationMs < r.resolveAfterMs, `${pet.petId} 相位时长链异常`);
    assert.deepEqual(pet.views.casting, { ...full, boardTheme: 'none', staticBoardTheme: 'none' }, `${pet.petId} casting VM 只开动作不开主题`);
    assert.deepEqual(pet.views.active, full, `${pet.petId} active VM 须开全部演出`);
    assert.deepEqual(pet.views.idle, { ...full, petMotion: 'idle', boardTheme: 'none', staticPetMotion: 'idle', staticBoardTheme: 'none' }, `${pet.petId} idle VM 须收回演出`);
    assert.deepEqual(pet.views.resolve, { ...full, petMotion: 'idle', boardTheme: 'none', staticPetMotion: 'idle', staticBoardTheme: 'none' }, `${pet.petId} resolve VM 须收回演出`);
  }
  assert.deepEqual(data.registryKeys, catalogPets.map((pet) => pet.id).sort(), '注册表键须与目录宠物一一对应');
  assert.equal(new Set(data.pets.map((pet) => pet.registry.petMotion)).size, catalogPets.length, '宠物动作 token 不得共用换皮');
  assert.equal(new Set(data.pets.map((pet) => pet.registry.boardTheme)).size, catalogPets.length, '棋盘主题 token 不得共用换皮');
  pass('浏览器演出 VM 与生产 SKILL_PRESENTATION_REGISTRY 一致：casting 只动作、active 开主题、idle/resolve 收回', { pets: data.pets.length });
  return data;
}

// 三宠真实指针施放：切宠/首翻/施放全走 Input.dispatchMouseEvent；施放后立即采样
// casting 相位证据（动作动画运行 + 主题未提前泄露），active 后采样棋盘主题结构证据。
// 证据按目录遍历，token 期望值一律取自浏览器内注册表，不写死宠物 id。
async function auditPetMotion() {
  const trials = [];
  for (const pet of catalogPets) {
    const token = presentationRegistry.pets.find((entry) => entry.petId === pet.id).registry;
    await pointerClick(`[data-pet="${pet.id}"]`, 40);
    await setValue('level', 6);
    await setValue('seed', 20261120);
    await setValue('candidate-count', 4);
    await setValue('effect-duration', 10000);
    const anchorId = await evaluate("document.getElementById('anchor').value");
    await pointerClick(`[data-card-id="${anchorId}"]`, 40);
    // 施放后立即采样 casting 相位（约 260ms 窗口）；采样竞速失败则重开重试。
    let casting = null;
    for (let attempt = 0; attempt < 3 && casting === null; attempt += 1) {
      await pointerClick('#use-skill');
      const sample = await evaluate(phaseDomScript);
      if (sample.phase === 'casting') casting = sample;
      else {
        await pointerClick('#restart', 40);
        const anchorRetry = await evaluate("document.getElementById('anchor').value");
        await pointerClick(`[data-card-id="${anchorRetry}"]`, 40);
      }
    }
    assert.ok(casting, `${pet.id} casting 相位采样竞速失败`);
    assert.equal(casting.phase, 'casting', `${pet.id} 真实指针施放后应立即进入 casting 相位`);
    assert.equal(casting.castingTimerActive, true, `${pet.id} casting 相位 timer 须在计时`);
    assert.equal(casting.timerActive, true, `${pet.id} resolve timer 须在计时`);
    assert.equal(casting.phasePlan.castingMs, Math.min(token.castingDurationMs, Math.max(1, Math.floor(10000 / 4))), `${pet.id} casting 时长须为 min(注册表 token, 总时长/4)`);
    const motionTokens = casting.motionTokens.filter((entry) => !entry.endsWith('-static'));
    const staticMotionTokens = casting.motionTokens.filter((entry) => entry.endsWith('-static'));
    assert.deepEqual(motionTokens, [token.petMotion], `${pet.id} casting 动作结构类须来自注册表 token`);
    assert.deepEqual(staticMotionTokens, [token.staticPetMotion], `${pet.id} 静态回退类须来自注册表 token`);
    assert.ok(casting.animatedMotionNodes.length >= 1, `${pet.id} casting 须有真实运行的宠物动作动画`);
    for (const node of casting.animatedMotionNodes) {
      assert.match(node.cs.animationName, /^lab-/, `${pet.id} casting 动作动画名须为 lab- 家族`);
      assert.equal(node.cs.animationPlayState, 'running', `${pet.id} casting 动作须处于运行态`);
    }
    assert.ok(casting.animatedMotionNodes.some((node) => /^matrix\(/.test(node.cs.transform)), `${pet.id} casting 动作 computed transform 须生效`);
    // 棋盘主题尚未提前泄露：casting 相位棋盘只有 none 主题、无任何主题结构。
    assert.ok(casting.boardThemeTokens.length >= 1 && casting.boardThemeTokens.every((entry) => entry === 'none'), `${pet.id} casting 棋盘主题类须全部为 none：${JSON.stringify(casting.boardThemeTokens)} / ${casting.boardClass}`);
    assert.ok(casting.boardClass.includes('board--phase-casting'), `${pet.id} 棋盘须带 casting 相位类`);
    assert.equal(casting.themeLayerCount, 0, `${pet.id} casting 不得出现主题层`);
    assert.equal(casting.candidateCards, 0, `${pet.id} casting 不得提前泄露候选区域`);
    assert.equal(casting.preciseCards, 0, `${pet.id} casting 不得提前泄露精准一对`);
    assert.equal(casting.compassCount, 0, `${pet.id} casting 不得提前泄露方向罗盘`);
    assert.equal(casting.footprintCount, 0, `${pet.id} casting 不得提前泄露脚印`);
    if (pet.kind === 'reveal') {
      assert.equal(casting.partnerFaceUp, false, `${pet.id} casting 期间 reveal 的 partner 不得提前翻开`);
    }
    await waitFor("(function(){return window.SkillLab.getState().phase==='active';})()", `${pet.id} active 相位`);
    const active = await evaluate(activeThemeScript);
    const used = await snapshot();
    const effect = used.game.skillEffect;
    assert.equal(active.phase, 'active');
    assert.equal(used.phase, 'active');
    assert.equal(used.castingTimerActive, false, `${pet.id} active 后 casting timer 须已结束`);
    const activeThemeTokens = active.boardClass.split(' ').filter((cls) => cls.startsWith('board-theme--')).map((cls) => cls.slice('board-theme--'.length));
    assert.ok(activeThemeTokens.includes(token.boardTheme), `${pet.id} active 棋盘须带注册表主题类`);
    assert.ok(activeThemeTokens.includes(token.staticBoardTheme), `${pet.id} active 棋盘须带静态回退主题类`);
    assert.ok(active.boardClass.includes('board--phase-active'), `${pet.id} 棋盘须带 active 相位类`);
    if (pet.kind === 'candidates') {
      assert.equal(active.candidates.count, effect.candidateIds.length, `${pet.id} 候选卡数量须与真实 effect 一致`);
      assert.ok(active.candidates.count >= 2);
      assert.deepEqual(active.candidates.tags, Array.from({ length: active.candidates.count }, () => '候选'), `${pet.id} 候选文字标签须保留`);
      assert.equal(active.candidates.leafscanDisplay, 'block', `${pet.id} 叶纹扫描层须显示`);
      assert.equal(active.candidates.veinAnimation, 'lab-leafscan-sweep', `${pet.id} 叶纹扫描须用 leafscan-sweep 动画`);
      assert.equal(active.candidates.veinPlayState, 'running');
    } else if (pet.kind === 'direction') {
      assert.ok(active.compass, `${pet.id} 方向罗盘须出现`);
      assert.equal(active.compass.direction, effect.direction);
      assert.deepEqual([active.compass.rowDelta, active.compass.columnDelta], [effect.rowDelta, effect.columnDelta]);
      assert.equal(active.compass.footprintCount, effect.footprintCount, `${pet.id} 脚印数量须与真实 effect 一致`);
      assert.ok(active.compass.footprintCount >= 1);
      assert.match(active.compass.copy, /步/, `${pet.id} 罗盘方向文字须保留`);
      assert.match(active.directionResult, /枚真实脚印/, `${pet.id} 方向结果文字须保留`);
      assert.equal(active.compass.ringAnimation, 'lab-compass-breath', `${pet.id} 罗盘须用 compass-breath 动画`);
      assert.equal(active.compass.footprintAnimation, 'lab-footprint-stamp', `${pet.id} 脚印须用 footprint-stamp 动画`);
      assert.ok(/^matrix\(/.test(active.compass.needleTransform), `${pet.id} 罗盘指针须按真实方向旋转`);
    } else if (pet.kind === 'reveal') {
      assert.equal(active.precise.count, 2, `${pet.id} 精准一对须恰好两卡`);
      assert.deepEqual(active.precise.tags, ['精准一对', '精准一对'], `${pet.id} 精准一对文字标签须保留`);
      assert.equal(active.precise.winglinkDisplay, 'block', `${pet.id} 精准双环层须显示`);
      assert.equal(active.precise.ringCount, 2, `${pet.id} 须有内外精准双环`);
      assert.equal(active.precise.wingCount, 2, `${pet.id} 须有一对翼形`);
      assert.equal(active.precise.ringAnimation, 'lab-winglink-pulse', `${pet.id} 双环须用 winglink-pulse 动画`);
      assert.equal(active.precise.beamAnimation, 'lab-winglink-beam', `${pet.id} 连接须用 winglink-beam 动画`);
      assert.ok(active.bridge, `${pet.id} 翼形连接 bridge 须出现`);
      assert.match(active.bridge.style, /rotate\(/, `${pet.id} bridge 须按两卡几何旋转`);
      assert.equal(active.bridge.animationName, 'lab-winglink-beam');
      assert.equal(active.partnerFaceUp, true, `${pet.id} active 后 partner 须已照亮`);
    } else {
      throw new Error(`宠物 ${pet.id} 的技能 kind 未被动作审计覆盖：${pet.kind}`);
    }
    await pointerClick('#resolve-skill', 40);
    const residue = await evaluate(residueScript);
    assertResidueClean(residue, `${pet.id} resolve 后`);
    assert.equal(residue.lastCleanup.reason, 'resolve:manual');
    pass(`真实指针施放 casting/active 演出：${pet.id}`, { petMotion: token.petMotion, boardTheme: token.boardTheme, kind: pet.kind });
    trials.push({
      petId: pet.id, kind: pet.kind, pointer: 'Input.dispatchMouseEvent',
      registry: { petMotion: token.petMotion, boardTheme: token.boardTheme, staticBoardTheme: token.staticBoardTheme, castingDurationMs: token.castingDurationMs },
      casting, active, residueAfterResolve: residue,
    });
  }
  // 三宠动作/主题不得共用换皮：token、动画家族、companion 结构两两不同。
  const distinctness = {
    petMotionTokens: [...new Set(trials.map((trial) => trial.casting.motionTokens.filter((token) => !token.endsWith('-static'))[0]))],
    boardThemeTokens: [...new Set(trials.map((trial) => trial.registry.boardTheme))],
    castingAnimationFamilies: trials.map((trial) => [...new Set(trial.casting.animatedMotionNodes.map((node) => node.cs.animationName))]),
    castingStructures: trials.map((trial) => trial.casting.motionStructure),
    activeStructureKeys: trials.map((trial) => Object.keys(trial.active).filter((key) => trial.active[key] && typeof trial.active[key] === 'object').sort()),
  };
  assert.equal(distinctness.petMotionTokens.length, catalogPets.length, 'casting 动作 token 须三套独立');
  assert.equal(distinctness.boardThemeTokens.length, catalogPets.length, '棋盘主题 token 须三套独立');
  assert.equal(new Set(distinctness.castingAnimationFamilies.map((family) => family.join('+'))).size, catalogPets.length, 'casting 动画家族须三套不同');
  assert.equal(new Set(distinctness.castingStructures.map((structure) => structure.join('+'))).size, catalogPets.length, 'companion 动作 DOM 结构须三套不同');
  for (let a = 0; a < trials.length; a += 1) {
    for (let b = a + 1; b < trials.length; b += 1) {
      const shared = distinctness.castingAnimationFamilies[a].filter((name) => distinctness.castingAnimationFamilies[b].includes(name));
      assert.deepEqual(shared, [], `${trials[a].petId} 与 ${trials[b].petId} 的 casting 动画名不得共用`);
    }
  }
  pass('三宠 casting 动作动画家族/companion 结构/棋盘主题 token 两两不同', { pets: trials.length });
  return { pointer: 'Input.dispatchMouseEvent（mousePressed/mouseReleased clickCount=1）', trials, distinctness };
}

// 300ms 总时长的实际时序：施放后紧贴轮询棋盘相位类观察 casting→active→resolve，
// 再用页面 phaseTrace 的真实时间戳核对相位间隔（300ms 准时真实 resolve）。
async function auditPhaseTiming() {
  const pet = catalogPets[0];
  const token = presentationRegistry.pets.find((entry) => entry.petId === pet.id).registry;
  await pointerClick(`[data-pet="${pet.id}"]`, 40);
  await setValue('level', 6);
  await setValue('seed', 20261120);
  await setValue('effect-duration', 300);
  const anchorId = await evaluate("document.getElementById('anchor').value");
  await pointerClick(`[data-card-id="${anchorId}"]`, 40);
  await pointerClick('#use-skill');
  const observed = [];
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    const sample = await evaluate("(function(){return {t:Math.round(performance.now()),phase:(document.getElementById('board').className.match(/board--phase-([a-z]+)/)||[])[1]};})()");
    observed.push(sample);
    if (sample.phase === 'idle') break;
  }
  const state = await snapshot();
  assert.equal(state.phase, 'idle', '300ms 总时长后相位须回到 idle');
  assert.equal(state.game.skillEffect, null, '300ms 总时长后真实 resolve 已收尾');
  assert.equal(state.timerActive, false);
  assert.equal(state.castingTimerActive, false);
  const expectedCasting = Math.min(token.castingDurationMs, Math.max(1, Math.floor(300 / 4)));
  assert.equal(state.phasePlan.requestedDurationMs, 300);
  assert.equal(state.phasePlan.castingMs, expectedCasting, 'casting 分配须为 min(注册表 token, 300/4)');
  assert.equal(state.phasePlan.castingMs, 75, '300ms 实验 casting 须为 75ms');
  assert.equal(state.phasePlan.activeMs, 300 - expectedCasting, 'active 须为剩余时长');
  assert.equal(state.phasePlan.activeMs, 225, '300ms 实验 active 须为 225ms');
  assert.equal(state.phasePlan.castingDurationMsToken, token.castingDurationMs);
  const castEvent = state.phaseTrace.find((entry) => entry.event === 'phase' && entry.to === 'casting');
  const activeEvent = state.phaseTrace.find((entry) => entry.event === 'phase' && entry.to === 'active');
  const resolveEvent = state.phaseTrace.find((entry) => entry.event === 'resolve');
  assert.ok(castEvent && activeEvent && resolveEvent, '相位轨迹须完整记录 casting→active→resolve');
  const activeGapMs = Date.parse(activeEvent.at) - Date.parse(castEvent.at);
  const resolveGapMs = Date.parse(resolveEvent.at) - Date.parse(castEvent.at);
  assert.ok(activeGapMs >= 70 && activeGapMs <= 250, `casting→active 实际间隔异常：${activeGapMs}ms`);
  assert.ok(resolveGapMs >= 300 && resolveGapMs <= 600, `casting→resolve 实际间隔异常：${resolveGapMs}ms（须为 300ms 总时长）`);
  assert.ok(resolveGapMs > activeGapMs, 'resolve 须发生在进入 active 之后');
  assert.equal(state.callLog.some((call) => call.name === 'resolvePetSkill' && call.detail.trigger === 'LAB_ONLY.timer'), true, '300ms 到点须由 LAB 定时器调用真实 resolvePetSkill');
  const observedPhases = [...new Set(observed.map((sample) => sample.phase))];
  assert.ok(observedPhases.includes('active'), '轮询须实际观察到 active 相位（225ms 窗口）');
  assert.ok(observedPhases.includes('idle'), '轮询须观察到 resolve 后回到 idle');
  const residue = await evaluate(residueScript);
  assertResidueClean(residue, '300ms 自动 resolve 后');
  pass('300ms 总时长实际时序：casting 75ms → active 225ms → 300ms 准时真实 resolve', { activeGapMs, resolveGapMs, observedPhases });
  return {
    petId: pet.id, requestedDurationMs: 300, phasePlan: state.phasePlan,
    measured: { activeGapMs, resolveGapMs, resolveTrigger: 'LAB_ONLY.timer' },
    observedPhases, samples: observed, residue,
  };
}

// 重开/换宠无残留：真实指针施放到 active 后分别用 #restart 与宠物 tab 触发清理。
async function auditCleanupResidue() {
  const first = catalogPets[0];
  const second = catalogPets[1] ?? catalogPets[0];
  await pointerClick(`[data-pet="${first.id}"]`, 40);
  await setValue('level', 6);
  await setValue('seed', 20261120);
  await setValue('effect-duration', 10000);
  const anchorId = await evaluate("document.getElementById('anchor').value");
  await pointerClick(`[data-card-id="${anchorId}"]`, 40);
  await pointerClick('#use-skill');
  await waitFor("(function(){return window.SkillLab.getState().phase==='active';})()", '重开清理前的 active 相位');
  const beforeRestart = await evaluate(residueScript);
  assert.ok(
    beforeRestart.themeLayerCount > 0 || beforeRestart.candidateCards + beforeRestart.preciseCards + beforeRestart.compassCount + beforeRestart.footprintCount > 0 || beforeRestart.motionChildCount > 0,
    '重开前须存在真实演出 DOM（否则清理断言无意义）',
  );
  await pointerClick('#restart', 60);
  const afterRestart = await evaluate(residueScript);
  assertResidueClean(afterRestart, '重开后');
  assert.equal(afterRestart.lastCleanup.reason, 'restart', '重开须走 restart 清理链');
  assert.equal(afterRestart.lastCleanup.performanceDomRemoved, true, '重开须实际移除演出 DOM');
  const anchorIdAgain = await evaluate("document.getElementById('anchor').value");
  await pointerClick(`[data-card-id="${anchorIdAgain}"]`, 40);
  await pointerClick('#use-skill');
  await waitFor("(function(){return window.SkillLab.getState().phase==='active';})()", '换宠清理前的 active 相位');
  const beforeSwitch = await evaluate(residueScript);
  assert.ok(beforeSwitch.candidateCards + beforeSwitch.preciseCards + beforeSwitch.compassCount + beforeSwitch.footprintCount > 0 || beforeSwitch.motionChildCount > 0, '换宠前须再次存在真实演出 DOM');
  await pointerClick(`[data-pet="${second.id}"]`, 60);
  const afterSwitch = await evaluate(residueScript);
  assertResidueClean(afterSwitch, '换宠后');
  assert.equal(afterSwitch.lastCleanup.reason, 'restart', '换宠走 newRound 统一 restart 清理链');
  const switched = await snapshot();
  assert.equal(switched.petId, second.id, '真实指针换宠须切换当前宠物');
  pass('重开与换宠后演出 DOM/两类 timer/相位无残留', { restart: true, petSwitch: second.id });
  return { restart: afterRestart, petSwitch: { toPetId: second.id, residue: afterSwitch } };
}

// setEmulatedMedia prefers-reduced-motion=reduce：全部演出 animationName=none，
// 但候选/精准/罗盘的静态结构、静态高亮与文字提示全部保留；恢复后动画回归。
async function auditReducedMotion() {
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }, sessionId);
  const pets = [];
  try {
    for (const pet of catalogPets) {
      await pointerClick(`[data-pet="${pet.id}"]`, 40);
      await setValue('level', 6);
      await setValue('seed', 20261120);
      await setValue('candidate-count', 4);
      await setValue('effect-duration', 10000);
      const anchorId = await evaluate("document.getElementById('anchor').value");
      await pointerClick(`[data-card-id="${anchorId}"]`, 40);
      await pointerClick('#use-skill');
      await waitFor("(function(){return window.SkillLab.getState().phase==='active';})()", `reduced-motion active ${pet.id}`);
      const dom = await evaluate(phaseDomScript);
      const theme = await evaluate(activeThemeScript);
      assert.equal(dom.matchMedia, true, '页面须实际进入 prefers-reduced-motion: reduce');
      assert.equal(theme.matchMedia, true);
      const reducedImage = await evaluate(imageTransformScript);
      assert.equal(reducedImage.willChange, 'auto', `${pet.id} reduced-motion 下 will-change 须回落 auto（不提升合成层）`);
      assert.equal(reducedImage.animationName, 'none', `${pet.id} reduced-motion 下宠物本体动画须为 none`);
      assert.equal(dom.animatedMotionNodes.length, 0, `${pet.id} reduced-motion 下 companion 动作动画须全部为 none`);
      assert.equal(dom.imageAnimation, 'none', `${pet.id} reduced-motion 下宠物图像动画须为 none`);
      if (pet.kind === 'candidates') {
        assert.equal(theme.candidates.veinAnimation, 'none', `${pet.id} reduced-motion 下叶纹扫描动画须为 none`);
        assert.equal(theme.candidates.count, 4, `${pet.id} reduced-motion 下候选区域须保留`);
        assert.deepEqual(theme.candidates.tags, Array.from({ length: theme.candidates.count }, () => '候选'), `${pet.id} 候选文字须保留`);
        assert.equal(theme.candidates.leafscanDisplay, 'block', `${pet.id} 静态高亮层须保留`);
        assert.notEqual(theme.candidates.veinMintTransform, 'none', `${pet.id} 静态叶纹须保持静态位移`);
      } else if (pet.kind === 'direction') {
        assert.ok(theme.compass, `${pet.id} reduced-motion 下方向罗盘须保留`);
        assert.ok(theme.compass.footprintCount >= 1, `${pet.id} 脚印结构须保留`);
        assert.equal(theme.compass.ringAnimation, 'none', `${pet.id} reduced-motion 下罗盘动画须为 none`);
        assert.equal(theme.compass.footprintAnimation, 'none', `${pet.id} reduced-motion 下脚印动画须为 none`);
        assert.match(theme.compass.copy, /步/, `${pet.id} 罗盘方向文字须保留`);
        assert.match(theme.directionResult, /枚真实脚印/, `${pet.id} 方向结果文字须保留`);
        assert.notEqual(theme.compass.footprintOpacity, '0', `${pet.id} 静态脚印须保持可见`);
      } else if (pet.kind === 'reveal') {
        assert.equal(theme.precise.count, 2, `${pet.id} reduced-motion 下精准一对须保留`);
        assert.deepEqual(theme.precise.tags, ['精准一对', '精准一对'], `${pet.id} 精准文字须保留`);
        assert.equal(theme.precise.winglinkDisplay, 'block', `${pet.id} 静态精准双环须保留`);
        assert.equal(theme.precise.ringAnimation, 'none', `${pet.id} reduced-motion 下双环动画须为 none`);
        assert.equal(theme.precise.beamAnimation, 'none', `${pet.id} reduced-motion 下连接动画须为 none`);
        assert.ok(theme.bridge, `${pet.id} 翼形连接须保留`);
        assert.match(theme.bridge.style, /rotate\(/, `${pet.id} 连接几何须保留`);
        assert.equal(theme.bridge.animationName, 'none');
        assert.notEqual(theme.precise.wingATransform, 'none', `${pet.id} 静态翼形须保持静态位移`);
        assert.equal(theme.partnerFaceUp, true, `${pet.id} reduced-motion 下照亮结果须保留`);
      }
      pets.push({ petId: pet.id, kind: pet.kind, matchMedia: true, animationsOff: true, structure: { candidateCards: dom.candidateCards, preciseCards: dom.preciseCards, compassCount: dom.compassCount, footprintCount: dom.footprintCount, motionClass: dom.motionClass }, theme });
    }
  } finally {
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }, sessionId);
  }
  // 恢复验证：清除仿真后同一施放链动画回归，证明断言针对的是媒体仿真本身。
  await pointerClick('#restart', 60);
  const anchorRestore = await evaluate("document.getElementById('anchor').value");
  await pointerClick(`[data-card-id="${anchorRestore}"]`, 40);
  await pointerClick('#use-skill');
  await waitFor("(function(){return window.SkillLab.getState().phase==='active';})()", '恢复仿真后的 active 相位');
  const restored = await evaluate(phaseDomScript);
  assert.equal(restored.matchMedia, false, '媒体仿真须已清除');
  assert.ok(restored.animatedMotionNodes.length >= 1, '清除 reduced-motion 后动作动画须回归');
  pass('setEmulatedMedia reduced-motion：animationName=none，静态高亮与文字全部保留', { pets: pets.length });
  return { emulated: 'reduce', pets, restored: { matchMedia: restored.matchMedia, animatedMotionNodeCount: restored.animatedMotionNodes.length } };
}

// 验证真实 Chrome 截图产物：PNG 签名/尺寸/字节，返回写入 chrome-audit.json 的证据。
async function verifyPngShot(filePath, petId, phase) {
  const png = readFileSync(filePath);
  assert.ok(png.subarray(0, 8).equals(pngSignature), `${filePath} PNG 签名错误`);
  assert.equal(png.subarray(12, 16).toString('ascii'), 'IHDR', `${filePath} 缺少 IHDR`);
  assert.equal(png.readUInt32BE(16), 390, `${filePath} 宽须为 390`);
  assert.equal(png.readUInt32BE(20), 844, `${filePath} 高须为 844`);
  assert.ok(png.length > 10000, `${filePath} 截图过小：${png.length} 字节`);
  assert.ok(png.includes(Buffer.from('IDAT')), `${filePath} 缺少 IDAT`);
  const project = path.resolve(root, '../..');
  return { fileName: path.basename(filePath), relativePath: path.relative(project, filePath).split(path.sep).join('/'), petId, phase, width: 390, height: 844, bytes: png.length };
}

// 演出截图：casting 相位仅约 260ms，截图时延不可控——用 Emulation.
// setScriptExecutionDisabled 冻结页面脚本（casting timer 不再触发，相位停在
// casting；Runtime.evaluate 不受影响，可双重验证），截图后恢复脚本执行。
// 相位验证失败（冻结晚于相位切换）则重开重试。文件路径按卡片登记：目录首宠
// casting 落在 design/skill-lab/ 内，其余宠物 casting/active 落在 design/ 目录
// （文件名以 skill-lab- 开头）；首宠（蒲瞳）的 active 画面由既有
// skill-lab-390x844.png（captureScreenshot）承接，并作为本组证据首图：
// 首图 phase 必须为 active 且与同宠 casting 图不同相位（回归断言，防止
// 「active 首图」实际冻结在 casting 相位——曾因施放后 50ms 提前采集被驳回）。
async function auditMotionScreenshots(activeShot) {
  const shots = [];
  // 首图回归：蒲瞳 active 既有图必须携带 active 相位 DOM 证明并居证据首位。
  assert.ok(activeShot && activeShot.phase === 'active' && activeShot.dom && activeShot.dom.phase === 'active', '蒲瞳 active 首图证据须带 active 相位 DOM 证明');
  assert.notEqual(activeShot.phase, 'casting', '蒲瞳 active 首图不得为 casting 相位');
  assert.equal(activeShot.dom.phaseVerifiedAfterCapture, 'active', '蒲瞳 active 首图采集后相位须复核为 active');
  shots.push(activeShot);
  const capture = () => cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false }, sessionId);
  for (let index = 0; index < catalogPets.length; index += 1) {
    const pet = catalogPets[index];
    const petSlug = pet.id.replace(/-/g, '');
    await pointerClick(`[data-pet="${pet.id}"]`, 40);
    await setValue('level', 6);
    await setValue('seed', 20261120);
    await setValue('candidate-count', 4);
    await setValue('effect-duration', 10000);
    let castingDom = null;
    let castingShot = null;
    const attempts = [];
    for (let attempt = 0; attempt < 5 && castingDom === null; attempt += 1) {
      const anchorId = await evaluate("document.getElementById('anchor').value");
      await pointerClick(`[data-card-id="${anchorId}"]`, 40);
      await pointerClick('#use-skill');
      const before = await evaluate('window.SkillLab.getState().phase');
      const diagnosis = { attempt: attempt + 1, phaseAtCast: before };
      if (before === 'casting') {
        await evaluate("document.querySelector('.game').scrollIntoView({block:'start',behavior:'instant'});true");
        const freezeStarted = Date.now();
        await cdp.send('Emulation.setScriptExecutionDisabled', { value: true }, sessionId);
        try {
          // 冻结期间页面脚本（含 casting timer）不运行，但 evaluate 可读状态：
          // 冻结前后均为 casting 才能证明整段截图窗口停在 casting 相位。
          const frozenPhase = await evaluate('window.SkillLab.getState().phase');
          diagnosis.frozenPhase = frozenPhase;
          if (frozenPhase === 'casting') {
            const t0 = Date.now();
            const shot = await capture();
            diagnosis.captureMs = Date.now() - t0;
            const afterFrozen = await evaluate('window.SkillLab.getState().phase');
            diagnosis.phaseAfterCapture = afterFrozen;
            if (afterFrozen === 'casting') castingShot = shot;
          }
        } finally {
          await cdp.send('Emulation.setScriptExecutionDisabled', { value: false }, sessionId);
          diagnosis.frozenMs = Date.now() - freezeStarted;
        }
      }
      attempts.push(diagnosis);
      if (castingShot) {
        castingDom = await evaluate(phaseDomScript);
      } else {
        // 相位竞速失败（冻结晚于 casting→active 切换）：重开复位后重试。
        await pointerClick('#restart', 40);
      }
    }
    assert.ok(castingDom && castingShot, `${pet.id} casting 相位截图竞速失败：${JSON.stringify(attempts)}`);
    assert.equal(castingDom.phase, 'casting', `${pet.id} casting 截图须冻结在 casting 相位`);
    assert.ok(castingDom.animatedMotionNodes.length >= 1, `${pet.id} casting 截图时动作动画须在运行`);
    const castingPath = index === 0
      ? path.join(root, `skill-lab-${petSlug}-casting-390x844.png`)
      : path.join(root, '..', `skill-lab-${petSlug}-casting-390x844.png`);
    writeFileSync(castingPath, Buffer.from(castingShot.data, 'base64'));
    shots.push(await verifyPngShot(castingPath, pet.id, 'casting'));
    // 恢复脚本执行后，被冻结的 casting timer 立即触发进入 active。
    await waitFor("(function(){return window.SkillLab.getState().phase==='active';})()", `${pet.id} 截图 active 相位`);
    if (index > 0) {
      const activeDom = await evaluate(phaseDomScript);
      assert.equal(activeDom.phase, 'active', `${pet.id} active 截图须处于 active 相位`);
      await evaluate("document.querySelector('.game').scrollIntoView({block:'start',behavior:'instant'});true");
      await delay(50);
      const activePath = path.join(root, '..', `skill-lab-${petSlug}-active-390x844.png`);
      writeFileSync(activePath, Buffer.from((await capture()).data, 'base64'));
      shots.push(await verifyPngShot(activePath, pet.id, 'active'));
    }
    await pointerClick('#resolve-skill', 40);
    const settled = await evaluate(residueScript);
    assertResidueClean(settled, `${pet.id} 演出截图后`);
  }
  // 首图同相位回归：蒲瞳 active 首图与 casting 图不得同相位（驳回教训的守卫断言）。
  const firstPetCasting = shots.find((shot) => shot.petId === activeShot.petId && shot.phase === 'casting');
  assert.ok(firstPetCasting, '首宠 casting 截图须存在');
  assert.notEqual(shots[0].phase, firstPetCasting.phase, `蒲瞳 active 首图（${shots[0].fileName}）与 casting 图不得同相位`);
  assert.equal(shots[0].phase, 'active', 'motionScreenshots 首图 phase 不得为 casting');
  pass(`蒲瞳 active + 三宠 casting + 逗号尾/团翼仔 active 真实 Chrome 390×844 截图`, { shots: shots.length });
  return { device: '390×844', phaseProof: '首图（蒲瞳 active）等待并前后双验 phase===active；casting 截图用 setScriptExecutionDisabled 冻结页面脚本并前后双重验证相位（不篡改页面状态）', shots };
}

async function run() {
  const audit = { schema: 'memory-match.skill-lab.chrome-audit.v1', labOnly: true, productionWriteback: false, fileUrl: pageUrl, checks };
  try {
    await startChrome();
    const version = await cdp.send('Browser.getVersion');
    audit.chrome = { product: version.product, userAgent: version.userAgent, protocolVersion: version.protocolVersion };
    presentationRegistry = await auditPresentationRegistry();
    audit.presentation = presentationRegistry;
    await auditDeterminism();
    audit.embeddedImages = await auditEmbeddedImages();
    audit.petTrials = [];
    for (const pet of catalogPets) audit.petTrials.push(await auditPet(pet.id, pet.kind));
    audit.motion = await auditPetMotion();
    audit.motionEvidence = await auditMotionEvidence();
    audit.parameters = await auditLabParameters();
    audit.phaseTiming = await auditPhaseTiming();
    audit.cleanup = await auditCleanupResidue();
    audit.replay = await auditReplay();
    audit.directions = await auditDirections();
    audit.export = await auditExport();
    audit.audio = await auditAudio();
    audit.reducedMotion = await auditReducedMotion();
    audit.screenshot = await captureScreenshot();
    audit.motionScreenshots = await auditMotionScreenshots(audit.screenshot);
    audit.putongStoryboard = await auditPutongStoryboard();
    audit.srcProbe = await auditSrcProbe();
    audit.network = {
      httpRequests: requests.filter((entry) => /^https?:/i.test(entry.url)),
      localFileRequests: requests.filter((entry) => entry.url.startsWith('file:')).map((entry) => entry.url),
      fileImageRequests: requests.filter((entry) => entry.url.startsWith('file:') && /\.(?:png|jpe?g|svg|webp|gif)$/i.test(entry.url)).map((entry) => entry.url),
      // Chrome Network 域也会为 data: URL 记 requestWillBeSent：内嵌图片 + 真实试听
      // 触发的 data:audio/mpeg（媒体管线加载）。二者是仅有的合法 data 请求。
      dataUriRequests: requests.filter((entry) => entry.url.startsWith('data:')).map((entry) => entry.url.slice(0, 64)),
      dataUriImageCount: requests.filter((entry) => entry.url.startsWith('data:image/png;base64,')).length,
      dataUriAudioCount: requests.filter((entry) => entry.url.startsWith('data:audio/mpeg;base64,')).length,
      otherRequests: requests.filter((entry) => !/^(?:https?|file|data):/i.test(entry.url)).map((entry) => entry.url),
    };
    assert.deepEqual(audit.network.httpRequests, []);
    assert.deepEqual(audit.network.otherRequests, []);
    assert.deepEqual(audit.network.fileImageRequests, []);
    assert.ok(audit.network.localFileRequests.length >= 1, 'file: 请求至少包含主文档');
    assert.ok(audit.network.localFileRequests.every((url) => url === pageUrl), 'file: 请求须只包含主文档');
    assert.ok(audit.network.localFileRequests.every((url) => !/\.(?:png|jpe?g|svg|webp|gif|mp3)$/i.test(url)), '不得出现任何图片或音频文件请求（音频必须内嵌）');
    assert.ok(audit.network.dataUriRequests.every((url) => /^data:(?:image\/png|audio\/mpeg);base64,/.test(url)), 'data: 请求只允许内嵌 PNG 或 audio/mpeg');
    assert.deepEqual(exceptions, []);
    audit.exceptions = exceptions;
    pass('零 HTTP/HTTPS/其他外部请求与零图片文件路径依赖', { localFileRequests: audit.network.localFileRequests.length, fileImageRequests: 0 });
    pass('data: 请求仅内嵌 PNG/MP3；file 仅主文档；零页面异常', { dataUriImages: audit.network.dataUriImageCount, dataUriAudio: audit.network.dataUriAudioCount });
    audit.ok = true;
    writeFileSync(path.join(root, 'chrome-audit.json'), `${JSON.stringify(audit, null, 2)}\n`, 'utf8');
    console.log(`真实 Chrome CDP 审计完成：${checks.length} 项通过，八方向 ${audit.directions.trials.length}/8，音频试听 ${audit.audio.trials.length}/15（含暂停/停止/循环回卷/独立音量/解码 ${audit.audio.decode.totalDecodeMs}ms），三宠真实指针施放 ${audit.motion.trials.length}/${catalogPets.length}（casting 动作+主题不提前泄露、active 三套结构），运动差分/节点复用 ${audit.motionEvidence.trials.length}/${catalogPets.length}（casting/active 双采样矩阵变化、will-change 生命周期、=== 节点身份、MutationObserver 内容 patch、零 src 重复赋值），重播演出确定性+预设 1200/3000/6000 生效（1200ms 实测 ${audit.replay.timed[0].resolveGapMs}ms、6000ms 实测 ${audit.replay.timed[1].resolveGapMs}ms），300ms 实际时序 casting ${audit.phaseTiming.measured.activeGapMs}ms→resolve ${audit.phaseTiming.measured.resolveGapMs}ms，重开/换宠无残留，reduced-motion ${audit.reducedMotion.pets.length} 宠静态回退，演出截图 ${audit.motionScreenshots.shots.length + audit.putongStoryboard.shots.length} 张（首图蒲瞳 active 已验证候选+叶纹主题；蒲瞳枝桠生长/叶印 2 张分镜证据，枝桠环 boundingRect 环绕宠物=中心距≤3px·companion 面板内·无负坐标·不裁切·层${audit.putongStoryboard.growth.geometry.layerSize}），HTTP=0，图片/音频文件请求=0`);
  } catch (error) {
    audit.ok = false;
    audit.error = String(error.stack ?? error);
    audit.network = { requests, exceptions };
    writeFileSync(path.join(root, 'chrome-audit.json'), `${JSON.stringify(audit, null, 2)}\n`, 'utf8');
    throw error;
  } finally {
    if (cdp) cdp.close();
    if (chromeProcess) {
      const exited = new Promise((resolve) => chromeProcess.once('exit', resolve));
      if (chromeProcess.exitCode === null) chromeProcess.kill();
      await Promise.race([exited, delay(2000)]);
    }
    rmSync(temporary, { recursive: true, force: true });
  }
}

await run();


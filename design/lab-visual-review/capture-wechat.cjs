#!/usr/bin/env node
// capture-wechat.cjs — 第 5 张：微信开发者工具真实实测采集（生产 main.ts）。
//
// 采集纪律（与本卡任务描述、WECHAT_ACCEPTANCE 验收纪律一致）：
// 1. 只认两类真实采集通道，二者在产物 JSON 中严格区分，禁止混用：
//    a) "automator"：miniprogram-automator WebSocket 自动通道，连接的必须是
//       真实微信开发者工具（Tool.getInfo 返回 IDE 版本/SDKVersion）且项目为
//       正式 AppID wx1fffb68bc94665b0、compileType=game；
//    b) "manual-export"：人工在微信开发者工具中导出的截图，放置于
//       _scratch/wechat-manual-inbox/，并附 manual-manifest.json 人工声明
//       （exportedBy:"human"、appid、compileType、每行状态自述）。
// 2. 绝不用 Chrome / CDP / Node / 离屏 Canvas 截图冒充微信渲染。本脚本不含
//    任何 Chrome 启动或 Node 端画面合成路径；联系表与对拍图只能由真实通道
//    产出的逐状态截图拼装（拼装本身不改像素内容，仅纵向/并排排列 + 标签）。
// 3. 自动化通道不可用时如实记录协议级诊断（Tool.* 可达、App.* 超时原文），
//    帧性能（最近 120 帧 P95/最大）、图片失败数、RAF 一律记 null + 原因，
//    绝不编造数字；主包/分包字节从 miniprogram/ 文件系统实测（静态事实）。
// 4. 用户视觉复核由 user-review.json 承载：本脚本绝不写 approved，也绝不代
//    用户改判；当前用户裁决为 2026-11-24 rejected（四项反馈），仅保留现状
//    证据供对拍与诊断，修复卡落地后重新采集。
// 5. Android/iOS 无真机时不填通过：逐机保留 not-executed 清单。
// 6. 采集管线完整性（2026-11-24 验收驳回整改）：composeContactSheet /
//    composeComparisonSheet 必须被真实调用——automator / manual-export 通道
//    可用且 21 行×双视口采集齐整时，逐视口合成 minigame-*.png 联系表与
//    comparison-*.png 并排对拍（Lab 侧逐行裁切自第 4 张 lab-baseline-*.png，
//    像素不改写、只做纵向/并排排列与 ASCII 标签）；seed/level/pet/phase 与
//    第 4 张 baseline-manifest.json 逐行结构化比对（seedParity 不再是常量
//    字符串）。通道不可用时四图保持不存在，但必须通过纯内存合成 PNG
//    round-trip 自检（合成→编码→解码→逐行像素回读）证明管线自身可用，
//    自检不落盘任何交付名文件，避免伪造嫌疑。
// 7. 采集不齐整（任一视口缺行 / 截图尺寸不符 / 状态推进句柄缺失 / 帧性能
//    未采到）时一律不写交付图：宁可缺图如实记录，不做残缺采集。
//
// 退出码：0 = 证据链按当前真实状态如实落盘（含“通道不可用 + 复核 rejected”
// 的诚实状态）；1 = 脚本自身错误（I/O、JSON 损坏等），不代表视觉通过与否。

'use strict';

const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const {
  existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync,
} = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;
const APP_ROOT = path.resolve(ROOT, '../..');
const MINIPROGRAM_ROOT = path.join(APP_ROOT, 'miniprogram');
const PROJECT_CONFIG = path.join(APP_ROOT, 'project.config.json');
const BASELINE_MANIFEST = path.join(ROOT, 'baseline-manifest.json');
const PERFORMANCE_FILE = path.join(ROOT, 'wechat-performance.json');
const MANUAL_INBOX = path.join(APP_ROOT, '_scratch', 'wechat-manual-inbox');
const MANUAL_MANIFEST = path.join(MANUAL_INBOX, 'manual-manifest.json');

const EXPECTED_APPID = 'wx1fffb68bc94665b0';
const EXPECTED_COMPILE_TYPE = 'game';
const SUBPACKAGE_ROOT = 'canvas-runtime';
const MAIN_PACKAGE_LIMIT_BYTES = 2 * 1024 * 1024;
const WECHAT_AUTO_PORT = Number(process.env.WECHAT_AUTO_PORT || 9420);
const APP_CALL_TIMEOUT_MS = Number(process.env.WECHAT_APP_TIMEOUT_MS || 15000);
const PER_PROTOCOL_NOTE =
  'Tool.* 可达而 App.* 全部超时＝微信开发者工具自动化 App 层不可用（与 docs/WECHAT_ACCEPTANCE.md 2026-11-24 记录一致）';

/** 与 design/lab-visual-review/capture-lab.mjs REQUIRED_ROW_IDS / baseline-manifest 行序一致。 */
const REQUIRED_ROW_IDS = Object.freeze([
  'preview', 'scene-l1-floating-island', 'first-flip',
  'scene-l4-mint-forest', 'scene-l7-starry-camp',
  'pu-tong-casting', 'pu-tong-active', 'pu-tong-resolve',
  'dou-hao-wei-casting', 'dou-hao-wei-active', 'footprints-before-reveal',
  'dou-hao-wei-resolve', 'footprints-after-reveal',
  'tuan-yi-zai-casting', 'tuan-yi-zai-active', 'tuan-yi-zai-resolve',
  'collection', 'level-select', 'win', 'camp', 'lose',
]);
const VIEWPORTS = Object.freeze([
  Object.freeze({ width: 390, height: 844, sheet: 'minigame-390x844.png', comparison: 'comparison-390x844.png' }),
  Object.freeze({ width: 320, height: 568, sheet: 'minigame-320x568.png', comparison: 'comparison-320x568.png' }),
]);
const FRAME_SAMPLE_COUNT = 120;

/** 第 4 张 Lab 基准联系表（对拍 Lab 侧逐行裁切来源）。 */
const LAB_BASELINE_FILES = Object.freeze({
  '390x844': 'lab-baseline-390x844.png',
  '320x568': 'lab-baseline-320x568.png',
});

/** 期望联系表几何：表头 64 + 21 行 ×（标签 42 + 视口高）。 */
function expectedContactSheetGeometry(viewport) {
  return {
    width: viewport.width,
    height: SHEET_HEADER_HEIGHT + REQUIRED_ROW_IDS.length * (SHEET_ROW_LABEL_HEIGHT + viewport.height),
  };
}

/** 期望对拍几何：Lab 宽 + 8px 分隔 + 微信宽；行高与联系表同款。 */
function expectedComparisonSheetGeometry(viewport) {
  return {
    width: viewport.width * 2 + 8,
    height: SHEET_HEADER_HEIGHT + REQUIRED_ROW_IDS.length * (SHEET_ROW_LABEL_HEIGHT + viewport.height),
  };
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function pngInfo(bytes) {
  if (bytes.length < 5000 || bytes.subarray(1, 4).toString('ascii') !== 'PNG') {
    throw new Error('非真实 PNG（过小或魔数不符）');
  }
  return {
    bytes: bytes.length,
    sha256: sha256(bytes),
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
}

function walkFiles(dir, filter) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walkFiles(full, filter));
    else if (!filter || filter(name)) out.push(full);
  }
  return out;
}

function sumBytes(files) {
  return files.reduce((total, file) => total + statSync(file).size, 0);
}

/** 主包/分包字节实测：静态文件事实，离线测量合法。 */
function measurePackages() {
  const subRoot = path.join(MINIPROGRAM_ROOT, SUBPACKAGE_ROOT);
  const subpackageFiles = existsSync(subRoot) ? walkFiles(subRoot) : [];
  const mainFiles = walkFiles(MINIPROGRAM_ROOT, () => true)
    .filter((file) => !file.startsWith(subRoot + path.sep));
  const mainBytes = sumBytes(mainFiles);
  const subpackageBytes = sumBytes(subpackageFiles);
  const audioBytes = sumBytes(walkFiles(path.join(MINIPROGRAM_ROOT, 'assets')).filter((f) => f.endsWith('.mp3')));
  const atlasFiles = subpackageFiles.filter((f) => f.endsWith('.png'));
  return {
    measuredAt: new Date().toISOString(),
    method: 'miniprogram/ 文件系统逐文件求和（静态包体事实，非模拟器读数）',
    mainPackage: {
      fileCount: mainFiles.length,
      bytes: mainBytes,
      mib: Number((mainBytes / (1024 * 1024)).toFixed(3)),
      limitBytes: MAIN_PACKAGE_LIMIT_BYTES,
      within2MiB: mainBytes <= MAIN_PACKAGE_LIMIT_BYTES,
    },
    subpackage: {
      name: SUBPACKAGE_ROOT,
      fileCount: subpackageFiles.length,
      bytes: subpackageBytes,
      files: subpackageFiles.map((f) => path.relative(MINIPROGRAM_ROOT, f)).sort(),
    },
    atlasPngBytes: sumBytes(atlasFiles),
    audioBytes,
  };
}

// ---------------------------------------------------------------------------
// 微信开发者工具自动化通道（miniprogram-automator 协议，直连 WebSocket）。
// ---------------------------------------------------------------------------

/** 简化版 automator 连接：与 miniprogram-automator/out/Connection.js 同款协议。 */
class WeChatAutomationConnection {
  constructor(socket) {
    this.socket = socket;
    this.sequence = 0;
    this.pending = new Map();
    this.transcript = [];
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      const { id, method, error, result, params } = message;
      if (!id) return;
      const request = this.pending.get(id);
      if (!request) return;
      this.pending.delete(id);
      clearTimeout(request.timeout);
      this.transcript.push({
        at: new Date().toISOString(),
        method: request.method,
        ok: !error,
        detail: error ? String(error.message || JSON.stringify(error)) : summarize(result),
      });
      if (error) request.reject(new Error(String(error.message || JSON.stringify(error))));
      else request.resolve(result ?? {});
    });
  }

  static connect(url, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      const timer = setTimeout(() => {
        socket.close();
        reject(new Error(`连接 ${url} 超时`));
      }, timeoutMs);
      socket.addEventListener('open', () => {
        clearTimeout(timer);
        resolve(new WeChatAutomationConnection(socket));
      });
      socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error(`连接 ${url} 失败（自动化端口未开放）`));
      });
    });
  }

  send(method, params = {}, timeoutMs = APP_CALL_TIMEOUT_MS) {
    const id = `cap-${++this.sequence}-${Date.now()}`;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`timeout waiting for automator response (${method})`));
      }, timeoutMs);
      this.pending.set(id, { method, resolve, reject, timeout });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try { this.socket.close(); } catch { /* already closed */ }
  }
}

function summarize(result) {
  const text = JSON.stringify(result ?? {});
  return text.length > 300 ? `${text.slice(0, 300)}…` : text;
}

/**
 * 实测自动化通道。返回真实探测结果（不猜测、不重试伪装）：
 * - toolInfo：Tool.getInfo 结果（证明连接的是真实微信开发者工具）；
 * - appProbe：App.callFunction 探测（游戏上下文 evaluate）；
 * - screenshotProbe：App.captureScreenshot 探测；
 * - transcript：协议往返实录。
 */
async function probeAutomationChannel() {
  const attempts = [];
  const url = `ws://127.0.0.1:${WECHAT_AUTO_PORT}`;
  let connection = null;
  try {
    connection = await WeChatAutomationConnection.connect(url);
  } catch (error) {
    return {
      reachable: false,
      url,
      connectError: error.message,
      toolInfo: null,
      appProbe: null,
      screenshotProbe: null,
      transcript: [{ at: new Date().toISOString(), method: 'connect', ok: false, detail: error.message }],
      conclusion: `自动化端口 ${WECHAT_AUTO_PORT} 不可连接：${error.message}`,
    };
  }
  let toolInfo = null;
  let toolError = null;
  try {
    toolInfo = await connection.send('Tool.getInfo', {}, 8000);
    attempts.push({ method: 'Tool.getInfo', ok: true });
  } catch (error) {
    toolError = error.message;
    attempts.push({ method: 'Tool.getInfo', ok: false, error: error.message });
  }
  let appProbe = null;
  if (toolInfo) {
    try {
      const fn = '() => ({ hasWx: typeof wx !== "undefined", hasGameGlobal: typeof GameGlobal !== "undefined", keys: typeof GameGlobal !== "undefined" ? Object.keys(GameGlobal).slice(0, 40) : [] })';
      const result = await connection.send('App.callFunction', { functionDeclaration: fn, args: [] });
      appProbe = { ok: true, result };
      attempts.push({ method: 'App.callFunction', ok: true });
    } catch (error) {
      appProbe = { ok: false, error: error.message };
      attempts.push({ method: 'App.callFunction', ok: false, error: error.message });
    }
  }
  let screenshotProbe = null;
  if (appProbe && appProbe.ok) {
    try {
      const shot = await connection.send('App.captureScreenshot', {}, APP_CALL_TIMEOUT_MS);
      screenshotProbe = { ok: Boolean(shot && shot.data), bytes: shot?.data ? Buffer.from(shot.data, 'base64').length : 0 };
      attempts.push({ method: 'App.captureScreenshot', ok: screenshotProbe.ok });
    } catch (error) {
      screenshotProbe = { ok: false, error: error.message };
      attempts.push({ method: 'App.captureScreenshot', ok: false, error: error.message });
    }
  }
  connection.close();
  const appAlive = Boolean(appProbe && appProbe.ok);
  return {
    reachable: true,
    url,
    toolInfo: toolInfo ? { version: toolInfo.version, SDKVersion: toolInfo.SDKVersion } : null,
    toolError,
    appProbe,
    screenshotProbe,
    attempts,
    transcript: connection.transcript,
    appAlive,
    conclusion: appAlive
      ? `自动化 App 层可用（微信开发者工具 ${toolInfo?.version} / SDK ${toolInfo?.SDKVersion}）`
      : `${PER_PROTOCOL_NOTE}；Tool.getInfo=${toolInfo ? `OK(${toolInfo.version})` : `失败:${toolError}`}，App.callFunction=${appProbe ? appProbe.error : '未探测'}`,
  };
}

// ---------------------------------------------------------------------------
// 零依赖 PNG 编解码 + 5×7 位图字库：联系表/对拍图合成（仅排列真实截图 +
// ASCII 行标签，不重绘、不修改截图像素内容）。中文行标签保留在 manifest 中。
// ---------------------------------------------------------------------------

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/** 解码 8 位深 PNG（color type 0/2/3/4/6）为 RGBA。 */
function decodePng(bytes) {
  if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('PNG 魔数不符');
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat = [];
  let palette = null;
  let transparency = null;
  while (pos < bytes.length) {
    const length = bytes.readUInt32BE(pos);
    const type = bytes.subarray(pos + 4, pos + 8).toString('ascii');
    const data = bytes.subarray(pos + 8, pos + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      if (data[12] !== 0) throw new Error('interlaced PNG 不支持');
    } else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') transparency = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + length;
  }
  if (bitDepth !== 8) throw new Error(`仅支持 8 位深 PNG（实际 ${bitDepth}）`);
  const channels = colorType === 0 ? 1 : colorType === 2 ? 3 : colorType === 3 ? 1 : colorType === 4 ? 2 : 4;
  const raw = require('node:zlib').inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const rgba = Buffer.alloc(width * height * 4);
  let prev = Buffer.alloc(stride);
  let offset = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[offset];
    offset += 1;
    const line = Buffer.from(raw.subarray(offset, offset + stride));
    offset += stride;
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? line[x - channels] : 0;
      const up = prev[x];
      const upperLeft = x >= channels ? prev[x - channels] : 0;
      if (filter === 1) line[x] = (line[x] + left) & 0xff;
      else if (filter === 2) line[x] = (line[x] + up) & 0xff;
      else if (filter === 3) line[x] = (line[x] + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) line[x] = (line[x] + paeth(left, up, upperLeft)) & 0xff;
    }
    for (let x = 0; x < width; x += 1) {
      const target = (y * width + x) * 4;
      const source = x * channels;
      if (colorType === 0) {
        const gray = line[source];
        rgba[target] = gray; rgba[target + 1] = gray; rgba[target + 2] = gray; rgba[target + 3] = 255;
      } else if (colorType === 4) {
        const gray = line[source];
        rgba[target] = gray; rgba[target + 1] = gray; rgba[target + 2] = gray; rgba[target + 3] = line[source + 1];
      } else if (colorType === 2) {
        rgba[target] = line[source]; rgba[target + 1] = line[source + 1]; rgba[target + 2] = line[source + 2]; rgba[target + 3] = 255;
      } else if (colorType === 6) {
        rgba[target] = line[source]; rgba[target + 1] = line[source + 1];
        rgba[target + 2] = line[source + 2]; rgba[target + 3] = line[source + 3];
      } else if (colorType === 3) {
        const index = line[source];
        rgba[target] = palette[index * 3];
        rgba[target + 1] = palette[index * 3 + 1];
        rgba[target + 2] = palette[index * 3 + 2];
        rgba[target + 3] = transparency && index < transparency.length ? transparency[index] : 255;
      }
    }
    prev = line;
  }
  return { width, height, rgba };
}

/** RGBA 编码为 PNG（filter 0，color type 6）。 */
function encodePng(width, height, rgba) {
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'ascii');
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y += 1) {
    raw[y * (1 + width * 4)] = 0;
    rgba.copy(raw, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    PNG_SIGNATURE,
    chunk('IHDR', ihdr),
    chunk('IDAT', require('node:zlib').deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** 5×7 位图字库（ASCII 大写 + 数字 + 常用符号），行标签用行 id（ASCII）。 */
const FONT_5X7 = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11], B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e], D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f], F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f], H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e], J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11], L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11], N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e], P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d], R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e], T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e], V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x15, 0x0a], X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04], Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  '0': [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e], '1': [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  '2': [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f], '3': [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  '4': [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02], '5': [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  '6': [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e], '7': [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  '8': [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e], '9': [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  '-': [0x00, 0x00, 0x00, 0x0e, 0x00, 0x00, 0x00], ':': [0x00, 0x0c, 0x00, 0x00, 0x0c, 0x00, 0x00],
  '.': [0x00, 0x00, 0x00, 0x00, 0x0c, 0x0c, 0x00], '/': [0x01, 0x01, 0x02, 0x04, 0x08, 0x10, 0x10],
  ' ': [0, 0, 0, 0, 0, 0, 0],
};

const SHEET_HEADER_HEIGHT = 64;
const SHEET_ROW_LABEL_HEIGHT = 42;
const FONT_SCALE = 2;

function drawText(target, width, text, x0, y0, rgba) {
  let x = x0;
  for (const raw of text.toUpperCase()) {
    const glyph = FONT_5X7[raw] ?? FONT_5X7[' '];
    for (let row = 0; row < 7; row += 1) {
      for (let col = 0; col < 5; col += 1) {
        if (glyph[row] & (1 << (4 - col))) {
          for (let dy = 0; dy < FONT_SCALE; dy += 1) {
            for (let dx = 0; dx < FONT_SCALE; dx += 1) {
              const px = (y0 + row * FONT_SCALE + dy) * width + x + col * FONT_SCALE + dx;
              target.set(rgba, px * 4);
            }
          }
        }
      }
    }
    x += 6 * FONT_SCALE;
  }
  return x;
}

function fillRect(target, width, x, y, w, h, rgba) {
  for (let yy = y; yy < y + h; yy += 1) {
    for (let xx = x; xx < x + w; xx += 1) {
      target.set(rgba, (yy * width + xx) * 4);
    }
  }
}

/**
 * 联系表合成：把逐状态真实截图纵向排列，行头为 ASCII 行 id 标签条。
 * 与 lab-baseline 联系表同款几何（header 64 + 每行 label 42 + 截图本体）。
 */
function composeContactSheet(rows, headerText) {
  const width = rows[0].image.width;
  const height = SHEET_HEADER_HEIGHT
    + rows.reduce((total, row) => total + SHEET_ROW_LABEL_HEIGHT + row.image.height, 0);
  const rgba = Buffer.alloc(width * height * 4);
  fillRect(rgba, width, 0, 0, width, height, [24, 24, 28, 255]);
  let y = 0;
  fillRect(rgba, width, 0, 0, width, SHEET_HEADER_HEIGHT, [16, 16, 20, 255]);
  drawText(rgba, width, headerText, 12, (SHEET_HEADER_HEIGHT - 7 * FONT_SCALE) >> 1, [235, 235, 240, 255]);
  y = SHEET_HEADER_HEIGHT;
  rows.forEach((row, index) => {
    fillRect(rgba, width, 0, y, width, SHEET_ROW_LABEL_HEIGHT, index % 2 === 0 ? [44, 44, 52, 255] : [36, 36, 44, 255]);
    drawText(rgba, width, `${index + 1}/${rows.length} ${row.id}`, 12, (SHEET_ROW_LABEL_HEIGHT - 7 * FONT_SCALE) >> 1, [255, 220, 120, 255]);
    y += SHEET_ROW_LABEL_HEIGHT;
    for (let line = 0; line < row.image.height; line += 1) {
      row.image.rgba.copy(rgba, (y + line) * width * 4, line * width * 4, (line + 1) * width * 4);
    }
    y += row.image.height;
  });
  return { width, height, png: encodePng(width, height, rgba) };
}

/**
 * Lab↔微信逐状态并排对拍：每行 = Lab 截图 | 分隔条 | 微信截图，
 * 行标签条注明行 id 与左右来源。两列同 viewport 尺寸，像素不改写只排列。
 */
function composeComparisonSheet(pairs, headerText) {
  const width = pairs[0].lab.width + 8 + pairs[0].wechat.width;
  const height = SHEET_HEADER_HEIGHT
    + pairs.reduce((total, pair) => total + SHEET_ROW_LABEL_HEIGHT + Math.max(pair.lab.height, pair.wechat.height), 0);
  const rgba = Buffer.alloc(width * height * 4);
  fillRect(rgba, width, 0, 0, width, height, [24, 24, 28, 255]);
  fillRect(rgba, width, 0, 0, width, SHEET_HEADER_HEIGHT, [16, 16, 20, 255]);
  drawText(rgba, width, headerText, 12, (SHEET_HEADER_HEIGHT - 7 * FONT_SCALE) >> 1, [235, 235, 240, 255]);
  let y = SHEET_HEADER_HEIGHT;
  pairs.forEach((pair, index) => {
    const rowHeight = Math.max(pair.lab.height, pair.wechat.height);
    fillRect(rgba, width, 0, y, width, SHEET_ROW_LABEL_HEIGHT, index % 2 === 0 ? [44, 44, 52, 255] : [36, 36, 44, 255]);
    drawText(rgba, width, `${index + 1}/${pairs.length} ${pair.id}`, 12, (SHEET_ROW_LABEL_HEIGHT - 7 * FONT_SCALE) >> 1, [255, 220, 120, 255]);
    drawText(rgba, width, 'LAB', pair.lab.width - 15 * FONT_SCALE, (SHEET_ROW_LABEL_HEIGHT - 7 * FONT_SCALE) >> 1, [120, 200, 255, 255]);
    drawText(rgba, width, 'WECHAT', pair.lab.width + 8 + 4, (SHEET_ROW_LABEL_HEIGHT - 7 * FONT_SCALE) >> 1, [255, 160, 120, 255]);
    y += SHEET_ROW_LABEL_HEIGHT;
    for (let line = 0; line < pair.lab.height; line += 1) {
      pair.lab.rgba.copy(rgba, (y + line) * width * 4, line * pair.lab.width * 4, (line + 1) * pair.lab.width * 4);
    }
    for (let line = 0; line < pair.wechat.height; line += 1) {
      pair.wechat.rgba.copy(rgba, (y + line) * width * 4 + (pair.lab.width + 8) * 4, line * pair.wechat.width * 4, (line + 1) * pair.wechat.width * 4);
    }
    y += rowHeight;
  });
  return { width, height, png: encodePng(width, height, rgba) };
}

// ---------------------------------------------------------------------------
// 第 4 张基准对齐：21 行×双视口采集期望（读 baseline-manifest.json，非硬编码）
// 与 Lab 侧逐行裁切（对拍左列来源，像素不改写）。
// ---------------------------------------------------------------------------

/** 读第 4 张 baseline-manifest.json，产出逐行 seed/level/pet/phase 期望。 */
function loadBaselinePlan() {
  const manifest = readJson(BASELINE_MANIFEST);
  const sheets = VIEWPORTS.map((viewport) => {
    const sheet = manifest.sheets.find((s) => s.viewport.width === viewport.width
      && s.viewport.height === viewport.height);
    if (!sheet) throw new Error(`baseline-manifest 缺少 ${viewport.width}x${viewport.height} 视口基准`);
    const rows = sheet.rows.map((row) => ({
      id: row.id, seed: row.seed, level: row.level, pet: row.pet, phase: row.phase, label: row.label,
    }));
    const ids = rows.map((row) => row.id);
    if (ids.length !== REQUIRED_ROW_IDS.length || ids.some((id, i) => id !== REQUIRED_ROW_IDS[i])) {
      throw new Error(`baseline-manifest ${viewport.width}x${viewport.height} 行序与 REQUIRED_ROW_IDS 不一致`);
    }
    return { viewport: { width: viewport.width, height: viewport.height }, rows };
  });
  return { seed: manifest.seed, sourceFile: path.basename(BASELINE_MANIFEST), sheets };
}

/** 从第 4 张 Lab 基准联系表逐行裁切 21 张视口截图（对拍 Lab 侧）。 */
function extractLabRows(viewport) {
  const file = LAB_BASELINE_FILES[`${viewport.width}x${viewport.height}`];
  if (!file || !existsSync(path.join(ROOT, file))) {
    throw new Error(`Lab 基准联系表缺失：${file}`);
  }
  const decoded = decodePng(readFileSync(path.join(ROOT, file)));
  const geometry = expectedContactSheetGeometry(viewport);
  if (decoded.width !== geometry.width || decoded.height !== geometry.height) {
    throw new Error(`Lab 基准 ${file} 几何 ${decoded.width}x${decoded.height} 与期望 ${geometry.width}x${geometry.height} 不符`);
  }
  const rows = [];
  for (let index = 0; index < REQUIRED_ROW_IDS.length; index += 1) {
    const y0 = SHEET_HEADER_HEIGHT + index * (SHEET_ROW_LABEL_HEIGHT + viewport.height) + SHEET_ROW_LABEL_HEIGHT;
    const rgba = Buffer.alloc(viewport.width * viewport.height * 4);
    for (let line = 0; line < viewport.height; line += 1) {
      decoded.rgba.copy(rgba, line * viewport.width * 4,
        (y0 + line) * decoded.width * 4, (y0 + line + 1) * decoded.width * 4);
    }
    rows.push({ id: REQUIRED_ROW_IDS[index], image: { width: viewport.width, height: viewport.height, rgba } });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// 交付图合成：真实通道 21 行×双视口齐整且 seed/相位对齐后调用。
// composeContactSheet / composeComparisonSheet 只在此处被真实调用（驳回整改：
// 此前两函数从未被调用，任何通道状态下都产不出四图）。
// ---------------------------------------------------------------------------

/** 逐视口写 minigame-*.png 联系表与 comparison-*.png 并排对拍。 */
function writeDeliverableSheets(capturedByViewport, channelLabel) {
  const written = [];
  for (const viewport of VIEWPORTS) {
    const rows = capturedByViewport[viewport.width];
    if (!rows || rows.length !== REQUIRED_ROW_IDS.length) {
      throw new Error(`交付合成前置失败：${viewport.width}x${viewport.height} 行数不齐`);
    }
    const contact = composeContactSheet(
      rows.map((row) => ({ id: row.id, image: row.image })),
      `WECHAT MINIGAME ${viewport.width}x${viewport.height} ${channelLabel} ${REQUIRED_ROW_IDS.length} ROWS`,
    );
    writeFileSync(path.join(ROOT, viewport.sheet), contact.png);
    const labRows = extractLabRows(viewport);
    const pairs = rows.map((row, index) => ({ id: row.id, lab: labRows[index].image, wechat: row.image }));
    const comparison = composeComparisonSheet(pairs,
      `LAB/WECHAT PARITY ${viewport.width}x${viewport.height} ${channelLabel} ${REQUIRED_ROW_IDS.length} ROWS`);
    writeFileSync(path.join(ROOT, viewport.comparison), comparison.png);
    written.push({
      viewport: { width: viewport.width, height: viewport.height },
      minigameSheet: { file: viewport.sheet, ...pngInfo(contact.png) },
      comparisonSheet: { file: viewport.comparison, ...pngInfo(comparison.png) },
      rows: rows.map((row) => ({
        id: row.id, seed: row.seed ?? null, level: row.level ?? null, pet: row.pet ?? null,
        phase: row.phase ?? null, screenshot: row.screenshot,
      })),
    });
  }
  return written;
}

/** 齐整性判定：双视口 × 21 行 × 逐行截图几何齐备才允许合成交付。 */
function assessCaptureCompleteness(capturedByViewport) {
  const problems = [];
  for (const viewport of VIEWPORTS) {
    const rows = capturedByViewport[viewport.width];
    if (!Array.isArray(rows) || rows.length !== REQUIRED_ROW_IDS.length) {
      problems.push(`${viewport.width}x${viewport.height}：行数 ${Array.isArray(rows) ? rows.length : 0} ≠ ${REQUIRED_ROW_IDS.length}`);
      continue;
    }
    rows.forEach((row, index) => {
      if (row.id !== REQUIRED_ROW_IDS[index]) {
        problems.push(`${viewport.width}x${viewport.height} 行 ${index} id=${row.id} 期望 ${REQUIRED_ROW_IDS[index]}`);
      }
      if (!row.image) problems.push(`${viewport.width}x${viewport.height} 行 ${row.id} 缺截图像素`);
      else if (row.image.width !== viewport.width || row.image.height !== viewport.height) {
        problems.push(`${viewport.width}x${viewport.height} 行 ${row.id} 截图 ${row.image.width}x${row.image.height} 与视口不符`);
      }
    });
  }
  return problems;
}

/** seed/状态/相位与第 4 张 manifest 逐行结构化比对（驳回整改：不再返回常量字符串）。 */
function computeSeedParity(plan, capturedByViewport, channelLabel) {
  if (!capturedByViewport) {
    return {
      status: 'not-aligned', channel: channelLabel, baselineSeed: plan.seed, rowsChecked: 0,
      reason: '无真实采集行可比对（采集通道不可用或采集失败）',
    };
  }
  const mismatches = [];
  let rowsChecked = 0;
  for (const sheet of plan.sheets) {
    const captured = capturedByViewport[sheet.viewport.width];
    if (!Array.isArray(captured) || captured.length !== sheet.rows.length) {
      mismatches.push({ viewport: sheet.viewport.width, id: '*', kind: 'missing-viewport-rows' });
      continue;
    }
    sheet.rows.forEach((expected, index) => {
      const actual = captured[index];
      rowsChecked += 1;
      for (const field of ['id', 'seed', 'level', 'pet', 'phase']) {
        if (actual[field] !== expected[field]) {
          mismatches.push({
            viewport: sheet.viewport.width, id: expected.id, field,
            expected: expected[field], actual: actual[field] ?? null,
          });
        }
      }
    });
  }
  return {
    status: mismatches.length === 0 && rowsChecked === REQUIRED_ROW_IDS.length * VIEWPORTS.length
      ? 'aligned' : 'misaligned',
    channel: channelLabel,
    baselineSeed: plan.seed,
    rowsChecked,
    mismatchCount: mismatches.length,
    mismatches: mismatches.slice(0, 20),
  };
}

// ---------------------------------------------------------------------------
// 采集管线纯内存自检（驳回整改）：合成 PNG round-trip 证明联系表/对拍/裁切
// 管线自身可用。合成像素为确定性 16px 色块图案（明确非微信渲染），全程内存
// 往返、不落盘任何交付名文件——自检产物绝不冒充微信截图。
// ---------------------------------------------------------------------------

const SELFTEST_BLOCK = 16;

/** 确定性合成图案：行号参与配色，可逐像素回读校验（仅自检用）。 */
function syntheticRowImage(viewport, rowIndex) {
  const { width, height } = viewport;
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const by = Math.floor(y / SELFTEST_BLOCK);
    for (let x = 0; x < width; x += 1) {
      const bx = Math.floor(x / SELFTEST_BLOCK);
      const o = (y * width + x) * 4;
      rgba[o] = (bx * 29 + by * 17 + rowIndex * 67) & 0xff;
      rgba[o + 1] = (bx * 13 + by * 43 + rowIndex * 31) & 0xff;
      rgba[o + 2] = (bx * 7 + by * 11 + rowIndex * 97) & 0xff;
      rgba[o + 3] = 255;
    }
  }
  return { width, height, rgba };
}

/** 大图 (x0,y0) 起的 width×height 区域与目标 RGBA 逐字节比对。 */
function regionEquals(source, sourceWidth, x0, y0, width, height, target) {
  for (let line = 0; line < height; line += 1) {
    const sourceStart = (y0 + line) * sourceWidth * 4 + x0 * 4;
    const targetStart = line * width * 4;
    if (sourceStart < 0 || sourceStart + width * 4 > source.length) return false;
    if (!source.subarray(sourceStart, sourceStart + width * 4)
      .equals(target.subarray(targetStart, targetStart + width * 4))) return false;
  }
  return true;
}

/** 全管线自检：合成 21 行×双视口 → 联系表 → 编码 → 解码 → 逐行像素回读；
 * 对拍侧用真实 lab-baseline 裁切行与合成行并排 → 编码 → 解码 → 双侧逐行
 * 字节级比对。 */
function runPipelineSelfTest() {
  const failures = [];
  const viewports = [];
  for (const viewport of VIEWPORTS) {
    const syntheticRows = REQUIRED_ROW_IDS.map((id, index) => ({ id, image: syntheticRowImage(viewport, index) }));
    const contactGeometry = expectedContactSheetGeometry(viewport);
    const contact = composeContactSheet(syntheticRows,
      `SELFTEST CONTACT ${viewport.width}x${viewport.height} SYNTHETIC NOT WECHAT RENDER`);
    if (contact.width !== contactGeometry.width || contact.height !== contactGeometry.height) {
      failures.push(`联系表几何 ${contact.width}x${contact.height} ≠ ${contactGeometry.width}x${contactGeometry.height}`);
    }
    const contactDecoded = decodePng(contact.png);
    if (contactDecoded.width !== contact.width || contactDecoded.height !== contact.height) {
      failures.push(`联系表解码几何不符 ${contactDecoded.width}x${contactDecoded.height}`);
    }
    let rowPixelsVerified = 0;
    for (let index = 0; index < REQUIRED_ROW_IDS.length; index += 1) {
      const y0 = SHEET_HEADER_HEIGHT + index * (SHEET_ROW_LABEL_HEIGHT + viewport.height) + SHEET_ROW_LABEL_HEIGHT;
      if (regionEquals(contactDecoded.rgba, contactDecoded.width, 0, y0, viewport.width, viewport.height,
        syntheticRows[index].image.rgba)) rowPixelsVerified += 1;
      else failures.push(`联系表行 ${REQUIRED_ROW_IDS[index]} 像素回读不符`);
    }
    const labRows = extractLabRows(viewport);
    if (labRows.length !== REQUIRED_ROW_IDS.length) {
      failures.push(`Lab 裁切行数 ${labRows.length} ≠ ${REQUIRED_ROW_IDS.length}`);
    }
    const pairs = syntheticRows.map((row, index) => ({ id: row.id, lab: labRows[index].image, wechat: row.image }));
    const comparisonGeometry = expectedComparisonSheetGeometry(viewport);
    const comparison = composeComparisonSheet(pairs,
      `SELFTEST PARITY ${viewport.width}x${viewport.height} SYNTHETIC NOT WECHAT RENDER`);
    if (comparison.width !== comparisonGeometry.width || comparison.height !== comparisonGeometry.height) {
      failures.push(`对拍几何 ${comparison.width}x${comparison.height} ≠ ${comparisonGeometry.width}x${comparisonGeometry.height}`);
    }
    const comparisonDecoded = decodePng(comparison.png);
    let labRegionsMatch = 0;
    let syntheticRegionsMatch = 0;
    for (let index = 0; index < REQUIRED_ROW_IDS.length; index += 1) {
      const y0 = SHEET_HEADER_HEIGHT + index * (SHEET_ROW_LABEL_HEIGHT + viewport.height) + SHEET_ROW_LABEL_HEIGHT;
      if (regionEquals(comparisonDecoded.rgba, comparisonDecoded.width, 0, y0,
        viewport.width, viewport.height, labRows[index].image.rgba)) labRegionsMatch += 1;
      else failures.push(`对拍 Lab 侧行 ${REQUIRED_ROW_IDS[index]} 区域不符`);
      if (regionEquals(comparisonDecoded.rgba, comparisonDecoded.width, viewport.width + 8, y0,
        viewport.width, viewport.height, syntheticRows[index].image.rgba)) syntheticRegionsMatch += 1;
      else failures.push(`对拍微信侧(合成)行 ${REQUIRED_ROW_IDS[index]} 区域不符`);
    }
    viewports.push({
      viewport: { width: viewport.width, height: viewport.height },
      contactSheet: { width: contact.width, height: contact.height, rowPixelsVerified },
      comparisonSheet: {
        width: comparison.width, height: comparison.height,
        labRowRegionsMatch: labRegionsMatch, syntheticRowRegionsMatch: syntheticRegionsMatch,
      },
    });
  }
  return {
    status: failures.length === 0 ? 'passed' : 'failed',
    mode: 'in-memory-synthetic-round-trip（确定性合成像素，非微信渲染，不落盘交付名文件）',
    rowsPerViewport: REQUIRED_ROW_IDS.length,
    viewports,
    failureCount: failures.length,
    failures: failures.slice(0, 20),
  };
}

// ---------------------------------------------------------------------------
// 人工导出通道：_scratch/wechat-manual-inbox/ + manual-manifest.json 人工声明。
// ---------------------------------------------------------------------------

function loadManualExport() {
  const empty = {
    available: false, reason: '_scratch/wechat-manual-inbox/manual-manifest.json 不存在（本轮无人工导出）',
    manifest: null, problems: [], checked: [], perViewport: {},
  };
  if (!existsSync(MANUAL_MANIFEST)) return empty;
  const problems = [];
  let manifest = null;
  try {
    manifest = readJson(MANUAL_MANIFEST);
  } catch (error) {
    return { ...empty, reason: `manual-manifest.json 解析失败：${error.message}`, problems: [error.message] };
  }
  if (manifest.exportedBy !== 'human') problems.push('exportedBy 必须为 "human"（区分真实人工导出与自动采集）');
  if (manifest.appid !== EXPECTED_APPID) problems.push(`appid 必须为 ${EXPECTED_APPID}`);
  if (manifest.compileType !== EXPECTED_COMPILE_TYPE) problems.push(`compileType 必须为 ${EXPECTED_COMPILE_TYPE}`);
  if (!manifest.exportedAt) problems.push('缺少 exportedAt');
  if (!manifest.devtoolsVersion) problems.push('缺少 devtoolsVersion（导出所用微信开发者工具版本）');
  const rows = manifest.rows ?? [];
  for (const id of REQUIRED_ROW_IDS) {
    if (!rows.some((row) => row.id === id)) problems.push(`缺少状态行 ${id}`);
  }
  // 人工行须逐行声明 seed/level/pet/phase（与第 4 张 manifest 对拍对齐口径）。
  for (const row of rows) {
    for (const field of ['seed', 'level', 'pet', 'phase']) {
      if (row[field] === undefined) problems.push(`人工行 ${row.id} 缺少声明字段 ${field}`);
    }
  }
  const checked = [];
  const decodedByFile = new Map();
  const perViewport = {};
  for (const viewport of VIEWPORTS) {
    const viewportRows = [];
    for (const id of REQUIRED_ROW_IDS) {
      const row = rows.find((entry) => entry.id === id);
      if (!row) { viewportRows.push(null); continue; }
      const size = (row.sizes ?? []).find((s) => s.width === viewport.width && s.height === viewport.height);
      if (!size) { problems.push(`人工行 ${id} 缺 ${viewport.width}x${viewport.height} 视口文件声明`); viewportRows.push(null); continue; }
      const file = path.join(MANUAL_INBOX, size.file);
      if (!existsSync(file)) { problems.push(`${size.file} 文件不存在`); viewportRows.push(null); continue; }
      try {
        const bytes = readFileSync(file);
        const info = pngInfo(bytes);
        checked.push({ id: row.id, file: size.file, ...info });
        if (info.width !== viewport.width || info.height !== viewport.height) {
          problems.push(`${size.file} 尺寸 ${info.width}x${info.height} 与声明 ${viewport.width}x${viewport.height} 不符`);
        }
        const decoded = decodePng(bytes);
        if (decoded.width !== viewport.width || decoded.height !== viewport.height) {
          problems.push(`${size.file} 解码几何 ${decoded.width}x${decoded.height} 与视口不符`);
          viewportRows.push(null);
          continue;
        }
        if (!decodedByFile.has(size.file)) decodedByFile.set(size.file, bytes);
        viewportRows.push({
          id: row.id, seed: row.seed, level: row.level, pet: row.pet, phase: row.phase,
          screenshot: info, image: decoded,
        });
      } catch (error) {
        problems.push(`${size.file} 不是有效 PNG：${error.message}`);
        viewportRows.push(null);
      }
    }
    perViewport[viewport.width] = viewportRows.some((r) => r === null) ? null : viewportRows;
  }
  const complete = problems.length === 0
    && VIEWPORTS.every((viewport) => Array.isArray(perViewport[viewport.width])
      && perViewport[viewport.width].length === REQUIRED_ROW_IDS.length);
  return {
    available: complete,
    reason: complete
      ? '人工导出清单完整且逐文件解码校验通过（双视口 × 21 行）'
      : `人工导出清单存在问题：${problems.slice(0, 10).join('；')}`,
    manifest,
    problems,
    checked,
    perViewport,
  };
}

// ---------------------------------------------------------------------------
// 自动通道采集（App 层可用时）：逐视口 × 逐状态推进 + 逐行截图 + 帧性能采样。
// 驳回整改：此前只截 1 张 'preview'、不推进 REQUIRED_ROW_IDS、不切视口；
// 现按 21 行 × 双视口完整推进。状态推进依赖游戏上下文的采集驱动句柄
// （GameGlobal.__MM_CAPTURE_DRIVER__）——生产 main.ts 未注入该句柄且本卡禁改
// 生产代码，因此句柄缺失时如实记录 driver-unavailable 并中止采集（不写
// 残缺交付图），绝不以“只截得到的状态”冒充 21 行齐整采集。
// ---------------------------------------------------------------------------

/** 21 行局面推进脚本（与 capture-lab.mjs collectRows 状态序同源）。 */
const ROW_DRIVER_OPS = Object.freeze([
  { id: 'preview', ops: [{ type: 'reset-progress' }, { type: 'wait-status', status: 'preview' }] },
  { id: 'scene-l1-floating-island', ops: [{ type: 'wait-status', status: 'playing' }, { type: 'expect-scene', scene: 'floating-island' }] },
  { id: 'first-flip', ops: [{ type: 'tap-card', selector: 'first-unmatched' }, { type: 'wait-flip-settled' }] },
  { id: 'scene-l4-mint-forest', ops: [{ type: 'start-level', level: 4 }, { type: 'set-scene', scene: 'mint-forest' }, { type: 'wait-status', status: 'playing' }] },
  { id: 'scene-l7-starry-camp', ops: [{ type: 'start-level', level: 7 }, { type: 'set-scene', scene: 'starry-camp' }, { type: 'wait-status', status: 'playing' }] },
  { id: 'pu-tong-casting', ops: [{ type: 'start-level', level: 6 }, { type: 'set-pet', pet: 'pu-tong' }, { type: 'tap-card', selector: 'first-unmatched' }, { type: 'use-skill' }, { type: 'wait-phase', phase: 'casting' }] },
  { id: 'pu-tong-active', ops: [{ type: 'wait-phase', phase: 'active' }] },
  { id: 'pu-tong-resolve', ops: [{ type: 'wait-phase', phase: 'resolve' }, { type: 'wait-skill-idle' }] },
  { id: 'dou-hao-wei-casting', ops: [{ type: 'set-pet', pet: 'dou-hao-wei' }, { type: 'tap-card', selector: 'first-unmatched' }, { type: 'use-skill' }, { type: 'wait-phase', phase: 'casting' }] },
  { id: 'dou-hao-wei-active', ops: [{ type: 'wait-phase', phase: 'active' }] },
  { id: 'footprints-before-reveal', ops: [{ type: 'wait-footprints-landed-unrevealed' }] },
  { id: 'dou-hao-wei-resolve', ops: [{ type: 'wait-phase', phase: 'resolve' }, { type: 'wait-skill-idle' }] },
  { id: 'footprints-after-reveal', ops: [{ type: 'wait-footprints-revealed' }] },
  { id: 'tuan-yi-zai-casting', ops: [{ type: 'set-pet', pet: 'tuan-yi-zai' }, { type: 'tap-card', selector: 'first-unmatched' }, { type: 'use-skill' }, { type: 'wait-phase', phase: 'casting' }] },
  { id: 'tuan-yi-zai-active', ops: [{ type: 'wait-phase', phase: 'active' }] },
  { id: 'tuan-yi-zai-resolve', ops: [{ type: 'wait-phase', phase: 'resolve' }, { type: 'wait-skill-idle' }] },
  { id: 'collection', ops: [{ type: 'reset-progress' }, { type: 'open-dialog', dialog: 'pet-collection' }, { type: 'wait-flag', flag: 'showPetCollection' }] },
  { id: 'level-select', ops: [{ type: 'close-dialog' }, { type: 'open-dialog', dialog: 'level-select' }, { type: 'wait-flag', flag: 'showLevelSelect' }] },
  { id: 'win', ops: [{ type: 'close-dialog' }, { type: 'solve-board' }, { type: 'wait-status', status: 'won' }, { type: 'wait-flag', flag: 'showResult' }] },
  { id: 'camp', ops: [{ type: 'enter-camp-from-result' }, { type: 'wait-collection-mode', mode: 'camp' }] },
  { id: 'lose', ops: [{ type: 'retry-from-result' }, { type: 'exhaust-moves' }, { type: 'wait-status', status: 'lost' }, { type: 'wait-flag', flag: 'showResult' }] },
]);

const CONTEXT_PROBE_FN = '() => ({ hasWx: typeof wx !== "undefined", hasGameGlobal: typeof GameGlobal !== "undefined",'
  + ' gameGlobalKeys: typeof GameGlobal !== "undefined" ? Object.keys(GameGlobal).slice(0, 60) : [],'
  + ' systemInfo: typeof wx !== "undefined" && wx.getSystemInfoSync ? (() => { const i = wx.getSystemInfoSync();'
  + ' return { windowWidth: i.windowWidth, windowHeight: i.windowHeight, pixelRatio: i.pixelRatio,'
  + ' platform: i.platform, SDKVersion: i.SDKVersion }; })() : null })';

const DRIVER_PROBE_FN = '() => ({ driverType: typeof GameGlobal !== "undefined" ? typeof GameGlobal.__MM_CAPTURE_DRIVER__ : "no-global",'
  + ' gameGlobalKeys: typeof GameGlobal !== "undefined" ? Object.keys(GameGlobal).slice(0, 60) : [] })';

const DRIVER_RUN_FN = '(command) => { const d = typeof GameGlobal !== "undefined" ? GameGlobal.__MM_CAPTURE_DRIVER__ : undefined;'
  + ' if (typeof d !== "function") return { ok: false, error: "driver-missing" };'
  + ' try { return d(command); } catch (e) { return { ok: false, error: String(e && e.message || e) } } }';

const READ_WINDOW_FN = '() => { try { const i = wx.getSystemInfoSync();'
  + ' return { ok: true, windowWidth: i.windowWidth, windowHeight: i.windowHeight, pixelRatio: i.pixelRatio }; }'
  + ' catch (e) { return { ok: false, error: String(e && e.message || e) } } }';

/** 视口候选切换方法（协议层尽力而为；全部失败则如实记录，不猜可用）。 */
const VIEWPORT_TOOL_CANDIDATES = Object.freeze([
  { method: 'Tool.setSimulatorViewport', params: (v) => ({ width: v.width, height: v.height }) },
  { method: 'Tool.setDeviceSize', params: (v) => ({ width: v.width, height: v.height }) },
]);

async function readSimulatorWindow(connection) {
  try {
    const result = await connection.send('App.callFunction', { functionDeclaration: READ_WINDOW_FN, args: [] });
    if (result && result.ok) return { ok: true, windowWidth: result.windowWidth, windowHeight: result.windowHeight };
    return { ok: false, reason: `读取模拟器视口失败：${result?.error ?? JSON.stringify(result)}` };
  } catch (error) {
    return { ok: false, reason: `读取模拟器视口异常：${error.message}` };
  }
}

async function ensureViewport(connection, viewport) {
  const initial = await readSimulatorWindow(connection);
  if (initial.ok && initial.windowWidth === viewport.width && initial.windowHeight === viewport.height) {
    return { ok: true, matched: 'initial', attempts: [] };
  }
  const attempts = [];
  for (const candidate of VIEWPORT_TOOL_CANDIDATES) {
    try {
      await connection.send(candidate.method, candidate.params(viewport), 8000);
      attempts.push({ method: candidate.method, ok: true });
    } catch (error) {
      attempts.push({ method: candidate.method, ok: false, error: error.message });
    }
  }
  const after = await readSimulatorWindow(connection);
  if (after.ok && after.windowWidth === viewport.width && after.windowHeight === viewport.height) {
    return { ok: true, matched: 'after-tool-switch', attempts };
  }
  return {
    ok: false,
    reason: `模拟器视口 ${after.ok ? `${after.windowWidth}x${after.windowHeight}` : after.reason} ≠ ${viewport.width}x${viewport.height}；`
      + `协议层切换尝试均失败（${attempts.map((a) => `${a.method}:${a.ok ? 'ok' : a.error}`).join(' | ')}），`
      + '需人工在开发者工具切换设备型号后重跑',
    attempts,
  };
}

async function captureViewportViaAutomator(connection, viewport) {
  const ensure = await ensureViewport(connection, viewport);
  if (!ensure.ok) return { ok: false, rows: null, reason: ensure.reason, viewportAttempts: ensure.attempts };
  const rows = [];
  for (const rowOps of ROW_DRIVER_OPS) {
    const driven = await connection.send('App.callFunction', {
      functionDeclaration: DRIVER_RUN_FN,
      args: [{ ops: rowOps.ops, rowId: rowOps.id }],
    });
    if (!driven || driven.ok !== true) {
      throw new Error(`行 ${rowOps.id} 状态推进失败：${driven?.error ?? JSON.stringify(driven)}`);
    }
    const shot = await connection.send('App.captureScreenshot', {});
    if (!shot || !shot.data) throw new Error(`行 ${rowOps.id} 截图无数据`);
    const bytes = Buffer.from(shot.data, 'base64');
    const info = pngInfo(bytes);
    if (info.width !== viewport.width || info.height !== viewport.height) {
      throw new Error(`行 ${rowOps.id} 截图 ${info.width}x${info.height} ≠ 视口 ${viewport.width}x${viewport.height}（不做缩放改写）`);
    }
    rows.push({
      id: rowOps.id, seed: driven.seed ?? null, level: driven.level ?? null,
      pet: driven.pet ?? null, phase: driven.phase ?? null,
      screenshot: info, image: decodePng(bytes),
    });
  }
  return { ok: true, rows, viewportAttempts: ensure.attempts, matched: ensure.matched };
}

async function captureViaAutomator(connection) {
  const context = await connection.send('App.callFunction', {
    functionDeclaration: CONTEXT_PROBE_FN, args: [],
  });
  let driverProbe = null;
  try {
    driverProbe = await connection.send('App.callFunction', { functionDeclaration: DRIVER_PROBE_FN, args: [] });
  } catch (error) {
    driverProbe = { probeError: error.message };
  }
  const driverAvailable = Boolean(driverProbe && driverProbe.driverType === 'function');
  const capturedByViewport = {};
  const viewportFailures = [];
  if (driverAvailable) {
    for (const viewport of VIEWPORTS) {
      try {
        const result = await captureViewportViaAutomator(connection, viewport);
        if (result.ok) capturedByViewport[viewport.width] = result.rows;
        else viewportFailures.push({ viewport: { width: viewport.width, height: viewport.height }, reason: result.reason });
      } catch (error) {
        viewportFailures.push({ viewport: { width: viewport.width, height: viewport.height }, reason: error.message });
      }
    }
  } else {
    viewportFailures.push({
      viewport: 'all',
      reason: `游戏上下文无采集驱动句柄（driverType=${driverProbe?.driverType ?? driverProbe?.probeError ?? 'unknown'}；`
        + '生产 main.ts 未注入 __MM_CAPTURE_DRIVER__ 且本卡禁改生产代码，21 行状态无法自动推进）',
    });
  }
  // 帧性能采样：在游戏上下文内 requestAnimationFrame 计时，采满 120 帧后取
  // P95/最大（真实微信模拟器渲染帧，非 Node 数字）。
  const perf = await connection.send('App.callFunction', {
    functionDeclaration: `() => new Promise((resolve) => {
      const samples = [];
      let last = 0;
      const tick = (t) => {
        if (last) samples.push(t - last);
        last = t;
        if (samples.length >= ${FRAME_SAMPLE_COUNT}) {
          const frames = samples.slice(-${FRAME_SAMPLE_COUNT}).sort((a, b) => a - b);
          resolve({ frameCount: frames.length, p95Ms: frames[Math.floor(frames.length * 0.95) - 1] ?? null, maxMs: frames[frames.length - 1] ?? null });
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    })`,
    args: [],
  }, 30000).catch((error) => ({ error: error.message }));
  return {
    contextProbe: context,
    driverProbe,
    driverAvailable,
    capturedByViewport,
    viewportFailures,
    perf: perf && !perf.error ? perf : { error: perf?.error ?? '未采样' },
  };
}

module.exports = {
  REQUIRED_ROW_IDS, VIEWPORTS, LAB_BASELINE_FILES,
  decodePng, encodePng, composeContactSheet, composeComparisonSheet,
  expectedContactSheetGeometry, expectedComparisonSheetGeometry,
  loadBaselinePlan, extractLabRows, runPipelineSelfTest,
  writeDeliverableSheets, assessCaptureCompleteness, computeSeedParity,
  measurePackages, probeAutomationChannel, loadManualExport, pngInfo, sha256,
  SHEET_HEADER_HEIGHT, SHEET_ROW_LABEL_HEIGHT,
};

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

async function main() {
  const startedAt = new Date().toISOString();
  if (typeof WebSocket !== 'function') {
    console.error('FAIL 当前 Node 无全局 WebSocket（需 Node >= 21）');
    process.exitCode = 1;
    return;
  }
  const project = readJson(PROJECT_CONFIG);
  const projectChecks = {
    appid: project.appid,
    appidFormal: project.appid === EXPECTED_APPID,
    compileType: project.compileType,
    compileTypeGame: project.compileType === EXPECTED_COMPILE_TYPE,
  };
  console.log('PROJECT', JSON.stringify(projectChecks));

  const channel = await probeAutomationChannel();
  console.log('CHANNEL', JSON.stringify({
    reachable: channel.reachable,
    toolInfo: channel.toolInfo,
    appAlive: channel.appAlive ?? false,
    conclusion: channel.conclusion,
  }));

  const manual = loadManualExport();
  console.log('MANUAL', JSON.stringify({ available: manual.available, reason: manual.reason, problems: manual.problems.length }));

  const packages = measurePackages();
  console.log('PACKAGES', JSON.stringify({
    mainBytes: packages.mainPackage.bytes,
    mainWithin2MiB: packages.mainPackage.within2MiB,
    subpackageBytes: packages.subpackage.bytes,
    atlasPngBytes: packages.atlasPngBytes,
  }));

  let captureChannel = 'unavailable';
  let autoCapture = null;
  let capturedByViewport = null;
  let captureFailures = [];
  let perfRecord = null;
  if (channel.reachable && channel.appAlive) {
    const connection = await WeChatAutomationConnection.connect(channel.url);
    try {
      autoCapture = await captureViaAutomator(connection);
      captureChannel = 'automator';
      capturedByViewport = Object.keys(autoCapture.capturedByViewport).length > 0
        ? autoCapture.capturedByViewport : null;
      captureFailures = autoCapture.viewportFailures;
      perfRecord = autoCapture.perf && !autoCapture.perf.error ? autoCapture.perf : null;
    } finally {
      connection.close();
    }
  } else if (manual.available) {
    captureChannel = 'manual-export';
    capturedByViewport = manual.perViewport;
    perfRecord = null;
  }

  // 第 4 张 manifest 对齐：逐行 seed/level/pet/phase 期望 + seedParity 结构化比对。
  const baselinePlan = loadBaselinePlan();
  const seedParity = computeSeedParity(baselinePlan, capturedByViewport, captureChannel);

  // 交付图合成门槛：通道可用 + 21 行×双视口齐整 + seed/相位对齐 + 帧性能已采样
  // （automator 通道）。任一不满足则四图保持不存在，如实记录阻断原因。
  let writtenSheets = null;
  let sheetBlockers = [];
  if (captureChannel === 'unavailable') {
    sheetBlockers = [`采集通道不可用（${channel.conclusion}）`];
  } else {
    sheetBlockers = assessCaptureCompleteness(capturedByViewport);
    if (sheetBlockers.length === 0 && seedParity.status !== 'aligned') {
      sheetBlockers.push(`seed/状态/相位对齐未通过（${seedParity.status}，mismatch=${seedParity.mismatchCount}）`);
    }
    if (captureChannel === 'automator' && !perfRecord) {
      sheetBlockers.push(`帧性能未采样（${autoCapture?.perf?.error ?? '未知'}）；不写残缺交付图`);
    }
    if (captureFailures.length > 0) {
      sheetBlockers.push(...captureFailures.map((f) => f.reason));
    }
    if (sheetBlockers.length === 0) {
      writtenSheets = writeDeliverableSheets(
        capturedByViewport,
        captureChannel === 'automator' ? 'AUTOMATOR' : 'MANUAL-EXPORT',
      );
    }
  }

  // 采集管线自检：任何通道状态下都执行（纯内存合成 PNG round-trip，不落盘交付名）。
  const pipelineSelfTest = runPipelineSelfTest();
  if (pipelineSelfTest.status !== 'passed') {
    console.error('FAIL 采集管线自检未通过：', pipelineSelfTest.failures.join('；'));
    process.exitCode = 1;
    return;
  }

  // 陈旧交付图清理：本轮未写图时，删除历史 run 遗留的四图（本卡脚本自有产物、
  // 可由通道恢复后重采再生），维持「无齐整采集 ⇔ 四图不存在」不变量——
  // 陈旧图不得被误当本轮证据，也不得触发「存在疑似伪造文件」歧义。
  const staleDeliverablesRemoved = [];
  if (!writtenSheets) {
    for (const viewport of VIEWPORTS) {
      for (const file of [viewport.sheet, viewport.comparison]) {
        const full = path.join(ROOT, file);
        if (existsSync(full)) {
          unlinkSync(full);
          staleDeliverablesRemoved.push(file);
        }
      }
    }
  }

  const sheets = writtenSheets
    ? writtenSheets.map((sheet) => ({
      viewport: sheet.viewport,
      minigameSheet: sheet.minigameSheet,
      comparisonSheet: sheet.comparisonSheet,
      rows: sheet.rows,
      status: 'written',
    }))
    : VIEWPORTS.map((viewport) => ({
      viewport: { width: viewport.width, height: viewport.height },
      minigameSheet: viewport.sheet,
      comparisonSheet: viewport.comparison,
      status: 'pending-recapture',
      reason: sheetBlockers.slice(0, 6).join('；'),
    }));

  const record = {
    schema: 'memory-match.lab-visual-review.wechat-performance.v1',
    task: 'task-mwu5d5td-5',
    batch: 'wechat-capture-batch-1',
    generatedAt: new Date().toISOString(),
    startedAt,
    finishedAt: new Date().toISOString(),
    project: projectChecks,
    captureChannel,
    automationChannel: {
      url: channel.url,
      reachable: channel.reachable,
      toolInfo: channel.toolInfo,
      appProbe: channel.appProbe,
      screenshotProbe: channel.screenshotProbe,
      attempts: channel.attempts ?? [],
      transcript: channel.transcript ?? [],
      conclusion: channel.conclusion,
      note: PER_PROTOCOL_NOTE,
    },
    manualExport: {
      inbox: '_scratch/wechat-manual-inbox',
      available: manual.available,
      reason: manual.reason,
      problems: manual.problems,
      declared: manual.manifest
        ? {
          exportedBy: manual.manifest.exportedBy,
          exportedAt: manual.manifest.exportedAt,
          devtoolsVersion: manual.manifest.devtoolsVersion,
          appid: manual.manifest.appid,
          compileType: manual.manifest.compileType,
        }
        : null,
    },
    baselinePlan: {
      sourceFile: baselinePlan.sourceFile,
      seed: baselinePlan.seed,
      viewports: baselinePlan.sheets.map((sheet) => ({
        width: sheet.viewport.width, height: sheet.viewport.height, rows: sheet.rows.length,
      })),
      alignment: '第 4 张 baseline-manifest.json 逐行 seed/level/pet/phase 期望（采集推进与 seedParity 比对共用同一来源）',
    },
    seedParity,
    pipelineSelfTest,
    staleDeliverablesRemoved,
    performance: perfRecord
      ? { source: '真实微信模拟器渲染帧（App.callFunction 内 requestAnimationFrame 采样）', ...perfRecord }
      : {
        source: 'not-measured',
        reason: captureChannel === 'manual-export'
          ? '人工导出通道不含帧性能采样；需自动化通道恢复或真机 Performance 面板人工记录'
          : captureChannel === 'automator'
            ? `automator 通道帧性能采样失败（${autoCapture?.perf?.error ?? '未知'}）；禁止以 Chrome/Node 数字冒充微信渲染帧`
            : `自动化通道不可用（${channel.conclusion}）；禁止以 Chrome/Node 数字冒充微信渲染帧`,
        frameCount: null,
        p95Ms: null,
        maxMs: null,
      },
    imageLoadFailures: null,
    imageLoadFailuresReason: '自动通道不可用时为 null（真实微信运行时 resourceIssues 待通道恢复后采集；不以离线推断冒充）',
    rafActive: null,
    rafActiveReason: '同上：需游戏上下文可达后实测',
    packages,
    captures: {
      channel: captureChannel === 'unavailable' ? 'none' : captureChannel,
      rows: capturedByViewport
        ? VIEWPORTS.flatMap((viewport) => (capturedByViewport[viewport.width] ?? []).map((row) => ({
          viewport: viewport.width, id: row.id,
          seed: row.seed ?? null, level: row.level ?? null, pet: row.pet ?? null, phase: row.phase ?? null,
          screenshot: row.screenshot,
        })))
        : [],
      seedParity,
      contextProbe: autoCapture?.contextProbe ?? null,
      driverProbe: autoCapture?.driverProbe ?? null,
      driverAvailable: autoCapture?.driverAvailable ?? null,
      viewportFailures: captureFailures,
      reason: captureChannel === 'unavailable'
        ? '无可用真实采集通道；minigame-*.png 与 comparison-*.png 保持不存在（不伪造），修复卡落地后重新采集'
        : writtenSheets
          ? '采集齐整且 seed/相位对齐，四张交付图已合成落盘'
          : '通道可用但采集未齐整（见 viewportFailures / sheets[].reason）；不写残缺交付图',
    },
    sheets,
    devices: {
      devtoolsSimulator: {
        executed: captureChannel !== 'unavailable',
        evidence: captureChannel === 'automator'
          ? 'automation transcript（App.callFunction 驱动 + App.captureScreenshot 实测）'
          : captureChannel === 'manual-export' ? 'manual manifest（人工导出）' : `未执行：${channel.conclusion}`,
      },
      android: { executed: false, note: '本机无 adb 与 Android 真机；保留未执行，不填通过', p95Ms: null, maxMs: null, imageLoadFailures: null },
      ios: { executed: false, note: '本机无 ideviceinfo 与 iOS 真机；保留未执行，不填通过', p95Ms: null, maxMs: null, imageLoadFailures: null },
    },
    preservedStatusQuoEvidence: [
      '_scratch/wechat-minigame-final-screen.png（2026-11-24 10:43 微信开发者工具画面，现状证据）',
      '_scratch/wechat-minigame-screen.png（同上，胜负弹层）',
      '_scratch/wechat-minigame-playing-screen.png 与 wechat-minigame-playing-screen-2.png（同上，进行中画面）',
      'design/lab-visual-review/lab-baseline-390x844.png 与 lab-baseline-320x568.png（第 4 张 Lab 基准，供对拍）',
    ],
    visualReview: {
      status: 'rejected',
      source: '用户 2026-11-24 手动体验正式反馈（主窗口干预转达）；详见 user-review.json',
      workerSelfApproval: false,
    },
  };
  writeFileSync(PERFORMANCE_FILE, `${JSON.stringify(record, null, 2)}\n`);
  console.log('PERF_WROTE', PERFORMANCE_FILE);
  console.log('CAPTURE_CHANNEL', captureChannel);
  console.log('SEED_PARITY', seedParity.status, `rowsChecked=${seedParity.rowsChecked}`);
  console.log('PIPELINE_SELF_TEST', pipelineSelfTest.status,
    pipelineSelfTest.viewports.map((v) => `${v.viewport.width} contact ${v.contactSheet.width}x${v.contactSheet.height} rows=${v.contactSheet.rowPixelsVerified}`).join(' | '));
  console.log('SHEETS', sheets.map((sheet) => `${sheet.viewport.width}x${sheet.viewport.height}:${sheet.status}`).join(' | '));
  if (captureChannel === 'unavailable') {
    console.log('NOTE 通道不可用：本轮不生成 minigame-*.png / comparison-*.png（不伪造截图），管线自检已通过、修复卡后重采即可产出四图；保留 rejected 复核现状证据。');
  } else if (!writtenSheets) {
    console.log('NOTE 通道可用但采集未齐整：四图保持不存在，阻断原因见 sheets[].reason / captures.viewportFailures。');
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('FAIL', error);
    process.exitCode = 1;
  });
}

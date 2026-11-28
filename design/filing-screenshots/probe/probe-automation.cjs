// 备案截图通道探测：真实微信开发者工具自动化（miniprogram-automator）。
// 目的：验证小游戏（compileType=game）App 层 screenshot/systemInfo 是否可用。
// 产物：probe-result.json（+ 若成功，automator-probe.png）。只记录真实结果，不伪造。
const fs = require('node:fs');
const path = require('node:path');

const automator = require('../../../_scratch/wechat-automation/node_modules/miniprogram-automator');

const outDir = __dirname;
const result = {
  timestamp: new Date().toISOString(),
  wsEndpoint: 'ws://127.0.0.1:9420',
  steps: [],
};

function record(step, status, detail) {
  result.steps.push({ step, status, detail });
  console.log(`[${status}] ${step} :: ${detail}`);
}

function withTimeout(label, promise, ms) {
  return Promise.race([
    promise.then((value) => ({ ok: true, value })),
    new Promise((resolve) => setTimeout(() => resolve({ ok: false, timeout: true }), ms)),
  ]).catch((error) => ({ ok: false, error: String(error && error.message || error) }));
}

(async () => {
  let mini = null;
  try {
    const connected = await withTimeout('connect', automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' }), 20000);
    if (!connected.ok) {
      record('connect', 'timeout', 'automator.connect 20s 超时（通道不可用）');
    } else {
      mini = connected.value;
      record('connect', 'ok', 'automator.connect 成功');
      const info = await withTimeout('systemInfo', mini.systemInfo(), 15000);
      if (info.ok) {
        const value = info.value && typeof value === 'object'
          ? `${value.platform || '?'} ${value.system || '?'} SDK ${value.SDKVersion || '?'}`
          : String(info.value);
        record('systemInfo', 'ok', value);
      } else {
        record('systemInfo', info.timeout ? 'timeout' : 'error', String(info.error || 'timeout waiting for automator response'));
      }
      const target = path.join(outDir, 'automator-probe.png');
      const shot = await withTimeout('screenshot', mini.screenshot({ path: target }), 20000);
      if (shot.ok) {
        const stat = fs.existsSync(target) ? fs.statSync(target) : null;
        record('screenshot', 'ok', stat ? `${target} ${stat.size}B` : '调用返回但文件未落盘');
      } else {
        record('screenshot', shot.timeout ? 'timeout' : 'error', String(shot.error || 'timeout waiting for automator response'));
      }
    }
  } catch (error) {
    record('connect', 'error', String(error && error.message || error));
  } finally {
    if (mini) { try { await mini.disconnect(); } catch { /* ignore */ } }
    result.channel = result.steps.some((s) => s.step === 'screenshot' && s.status === 'ok')
      ? 'automator-available'
      : 'unavailable';
    fs.writeFileSync(path.join(outDir, 'probe-result.json'), JSON.stringify(result, null, 2));
    console.log('CHANNEL', result.channel);
  }
})();

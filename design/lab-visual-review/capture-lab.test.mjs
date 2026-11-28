// 双尺寸 Lab 视觉基准校验（独立复核 capture-lab.mjs 产物；不启动 Chrome）。
// Chrome 证据仅为 Lab 参考；本测试不宣称微信验收。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  DPR, MANIFEST_FILE, REFERENCE_GROUPS, REQUIRED_ROW_IDS, SEED,
  SHEET_HEADER_HEIGHT, SHEET_ROW_LABEL_HEIGHT, VIEWPORTS, verifyBaseline,
} from './capture-lab.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const canvasLabRoot = path.resolve(root, '../canvas-lab');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const isPng = (bytes) => bytes.subarray(1, 4).toString('ascii') === 'PNG';

test('capture-lab 自带可执行校验 verifyBaseline 通过（源/参考/联系表/行/防伪全链）', () => {
  const result = verifyBaseline();
  assert.equal(result.ok, true);
  assert.equal(result.rows, REQUIRED_ROW_IDS.length * VIEWPORTS.length);
  assert.equal(result.sheets.length, 2);
});

test('Lab 边界：Chrome 证据明确为 Lab 参考，不宣称微信通过、不写回生产', () => {
  const manifest = readJson(MANIFEST_FILE);
  assert.equal(manifest.schema, 'memory-match.lab-visual-review.baseline.v1');
  assert.equal(manifest.labOnly, true);
  assert.equal(manifest.productionWriteback, false);
  assert.equal(manifest.wechatAcceptance.claimed, false);
  assert.match(manifest.wechatAcceptance.statement, /不代表微信/);
  assert.equal(manifest.source.matchesChromeAudit, true);
  assert.equal(manifest.run.httpServer, false);
  assert.match(manifest.run.pointer, /Input\.dispatchMouseEvent/);
});

test('源基准唯一：现有 index.html SHA/bytes 与 chrome-audit.json 一致（不重建）', () => {
  const manifest = readJson(MANIFEST_FILE);
  const bytes = readFileSync(path.join(canvasLabRoot, 'index.html'));
  assert.equal(sha256(bytes), manifest.source.sha256);
  assert.equal(bytes.length, manifest.source.bytes);
  const audit = readJson(path.join(canvasLabRoot, 'chrome-audit.json'));
  assert.equal(audit.status, 'passed');
  assert.equal(audit.generatedIndex.sha256, manifest.source.sha256);
  assert.equal(audit.generatedIndex.bytes, manifest.source.bytes);
  assert.equal(manifest.seed, audit.seed);
  assert.equal(manifest.seed, SEED);
});

test('五组既有证据图为唯一参考基准：逐文件 SHA/bytes/尺寸与磁盘一致', () => {
  const manifest = readJson(MANIFEST_FILE);
  const groups = manifest.referenceEvidence.groups;
  assert.equal(groups.length, 5);
  assert.deepEqual(groups.map((group) => group.id), REFERENCE_GROUPS.map((group) => group.id));
  let images = 0;
  for (const group of groups) {
    assert.equal(group.images.length, REFERENCE_GROUPS.find((entry) => entry.id === group.id).images.length);
    for (const image of group.images) {
      const file = path.join(canvasLabRoot, path.basename(image.file));
      assert.ok(existsSync(file), `参考证据缺失 ${image.file}`);
      const bytes = readFileSync(file);
      assert.ok(isPng(bytes));
      assert.equal(sha256(bytes), image.sha256);
      assert.equal(bytes.length, image.bytes);
      assert.equal(bytes.readUInt32BE(16), image.width);
      assert.equal(bytes.readUInt32BE(20), image.height);
      images += 1;
    }
  }
  assert.equal(images, 6, '五组共 6 张（overview 组含 390×844 与 320×568 双尺寸）');
});

test('双尺寸联系表：PNG 签名/尺寸/SHA/bytes 与 manifest 一致，行几何=表头+标签+视口', () => {
  const manifest = readJson(MANIFEST_FILE);
  assert.equal(manifest.sheets.length, VIEWPORTS.length);
  const seenSheet = new Set();
  for (const sheet of manifest.sheets) {
    const bytes = readFileSync(path.join(root, sheet.file));
    assert.ok(isPng(bytes));
    assert.equal(bytes.length, sheet.bytes);
    assert.equal(sha256(bytes), sheet.sha256);
    assert.equal(bytes.readUInt32BE(16), sheet.width);
    assert.equal(bytes.readUInt32BE(20), sheet.height);
    assert.equal(sheet.width, sheet.viewport.width);
    assert.equal(sheet.viewport.dpr, DPR);
    assert.equal(sheet.height,
      SHEET_HEADER_HEIGHT + sheet.rows.length * (SHEET_ROW_LABEL_HEIGHT + sheet.viewport.height));
    assert.ok(sheet.height > sheet.viewport.height * 5, '联系表须为多行合成，不得为单图冒充');
    assert.ok(!seenSheet.has(sheet.sha256), '两尺寸联系表不得字节相同');
    seenSheet.add(sheet.sha256);
  }
  assert.deepEqual(manifest.sheets.map((sheet) => sheet.width).sort((a, b) => a - b),
    [320, 390], '恰为 320×568 与 390×844 双尺寸');
});

test('同状态 21 行全覆盖：预览/首翻/三场景/三宠相位/真假足迹/胜负/图鉴/营地/弹层', () => {
  const manifest = readJson(MANIFEST_FILE);
  for (const sheet of manifest.sheets) {
    assert.deepEqual(sheet.rows.map((row) => row.id), [...REQUIRED_ROW_IDS]);
    for (const row of sheet.rows) {
      for (const field of ['label', 'seed', 'level', 'pet', 'phase', 'timestamp', 'viewport', 'digest', 'screenshot']) {
        assert.ok(row[field] !== undefined, `${sheet.file} 行 ${row.id} 缺字段 ${field}`);
      }
      assert.equal(row.seed, SEED);
      assert.equal(row.viewport.width, sheet.viewport.width);
      assert.equal(row.viewport.dpr, sheet.viewport.dpr);
      assert.equal(row.screenshot.width, sheet.viewport.width);
      assert.equal(row.screenshot.height, sheet.viewport.height);
      const ts = new Date(row.timestamp);
      assert.ok(!Number.isNaN(ts.getTime()), `${row.id} 时间戳非法`);
      assert.ok(ts.getTime() >= new Date(manifest.run.startedAt).getTime(), `${row.id} 早于本轮窗口`);
      assert.ok(ts.getTime() <= new Date(manifest.run.finishedAt).getTime(), `${row.id} 晚于本轮窗口`);
    }
  }
  // 两尺寸为同状态联系表：行序一致且逐行 seed/level/pet/phase 相同。
  const [a, b] = manifest.sheets;
  assert.deepEqual(a.rows.map((row) => row.id), b.rows.map((row) => row.id));
  for (let index = 0; index < REQUIRED_ROW_IDS.length; index += 1) {
    assert.equal(a.rows[index].level, b.rows[index].level, `${REQUIRED_ROW_IDS[index]} level 不一致`);
    assert.equal(a.rows[index].pet, b.rows[index].pet, `${REQUIRED_ROW_IDS[index]} pet 不一致`);
    assert.equal(a.rows[index].phase, b.rows[index].phase, `${REQUIRED_ROW_IDS[index]} phase 不一致`);
  }
  const ids = manifest.sheets[0].rows.map((row) => row.id);
  assert.ok(ids.includes('preview') && ids.includes('first-flip'));
  assert.deepEqual(ids.filter((id) => id.startsWith('scene-')).sort(),
    ['scene-l1-floating-island', 'scene-l4-mint-forest', 'scene-l7-starry-camp']);
  for (const pet of ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai']) {
    for (const phase of ['casting', 'active', 'resolve']) {
      assert.ok(ids.includes(`${pet}-${phase}`), `缺三宠相位行 ${pet}-${phase}`);
    }
  }
  assert.ok(ids.includes('footprints-before-reveal') && ids.includes('footprints-after-reveal'));
  assert.ok(ids.includes('win') && ids.includes('lose'));
  assert.ok(ids.includes('collection') && ids.includes('camp') && ids.includes('level-select'));
});

test('本轮真实采集防伪：行截图互异、零历史字节复用、时间戳全在本轮窗口', () => {
  const manifest = readJson(MANIFEST_FILE);
  const referenceShas = new Set();
  for (const group of manifest.referenceEvidence.groups) {
    for (const image of group.images) referenceShas.add(image.sha256);
  }
  const allShas = [];
  for (const sheet of manifest.sheets) {
    const rowShas = sheet.rows.map((row) => row.screenshot.sha256);
    allShas.push(...rowShas);
    assert.ok(new Set(rowShas).size >= rowShas.length - 2, '行截图复用过多');
    for (const sha of rowShas) assert.ok(!referenceShas.has(sha), '行截图不得复用历史证据图');
    assert.ok(!referenceShas.has(sheet.sha256), '联系表不得复用历史证据图');
  }
  assert.equal(manifest.antiFraud.historicalImageReuse, 'none');
  assert.equal(manifest.antiFraud.rowCaptures, allShas.length);
  assert.equal(manifest.antiFraud.distinctRowCaptures, new Set(allShas).size);
  const startedAt = new Date(manifest.run.startedAt).getTime();
  const finishedAt = new Date(manifest.run.finishedAt).getTime();
  const timestamps = manifest.sheets.flatMap((sheet) => sheet.rows.map((row) => new Date(row.timestamp).getTime()));
  assert.ok(timestamps.every((ts) => ts >= startedAt && ts <= finishedAt), '存在历史/未来时间戳');
  assert.equal(manifest.run.pageExceptions, 0);
  assert.equal(manifest.run.nonFileRequests, 0);
});

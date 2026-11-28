#!/usr/bin/env node
// verify-evidence.mjs — 第 5 张证据链与用户视觉复核硬门校验。
//
// 校验语义（与任务卡、2026-11-24 用户干预、2026-11-24 验收驳回整改一致）：
// - 用户视觉复核 approved 是硬门：user-review.json 只能承载用户本人裁决；
//   Worker / Verifier 不得代批。本批用户裁决为 rejected（四项反馈），因此
//   本脚本判定「证据链诚实完整 + 视觉门正确保持 rejected」时退出 0 ——
//   退出 0 表示证据链如实记录了「不通过」，绝不表示视觉验收通过。
// - 采集通道必须可区分且真实：automator / manual-export / unavailable；
//   unavailable 时禁止存在伪装截图（minigame-*.png / comparison-*.png）、
//   禁止出现编造的帧性能数字（P95/最大帧/图片失败数必须为 null），且
//   采集管线自检（composeContactSheet / composeComparisonSheet / Lab 裁切
//   的合成 PNG round-trip）必须记录并通过并由本脚本独立复跑——修复卡后
//   重采即可产出四图，而不再出现「任何通道状态都产不出图」的盲区。
// - automator / manual-export 通道（驳回整改：此前只要求 toolInfo 存在 +
//   rows≥1，一次只截 1 张的残缺采集也能全绿）：必须双视口四图（联系表 +
//   Lab↔微信并排对拍）真实存在、几何恰为 表头64+21×(42+视口高)、21 行
//   覆盖与行序齐整、逐行截图尺寸=视口、seed/level/pet/phase 与第 4 张
//   baseline-manifest 逐行 aligned；automator 通道还必须携带真实微信渲染
//   帧性能（frameCount ≥ 120 的 P95/最大值）。
// - 主包/分包字节独立复算，必须与记录一致；主包 ≤ 2MiB。
// - Android / iOS 无真机证据时必须保持未执行，不得填通过。
// - Lab 侧行序与第 4 张 baseline-manifest 完全一致（对拍行对齐前提）。
// 退出码：0 = 证据链按真实状态校验通过（含 rejected 诚实状态）；1 = 发现
// 造假、缺证据、代批、残缺采集或口径漂移。

import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import capture from './capture-wechat.cjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PERFORMANCE_FILE = path.join(ROOT, 'wechat-performance.json');
const REVIEW_FILE = path.join(ROOT, 'user-review.json');
const REPORT_FILE = path.join(ROOT, 'visual-review.md');
const BASELINE_MANIFEST_FILE = path.join(ROOT, 'baseline-manifest.json');
const ACCEPTANCE_FILE = path.resolve(ROOT, '../../docs/WECHAT_ACCEPTANCE.md');

const failures = [];
const passes = [];
function check(name, condition, detail = '') {
  if (condition) passes.push(`${name}${detail ? `：${detail}` : ''}`);
  else failures.push(`${name}${detail ? `：${detail}` : ''}`);
  console.log(condition ? 'PASS' : 'FAIL', name, detail);
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

// 1. 证据文件存在性与基本结构 -------------------------------------------------
check('wechat-performance.json 存在', existsSync(PERFORMANCE_FILE));
const performance = readJson(PERFORMANCE_FILE);
check('性能记录 schema 版本正确', performance.schema === 'memory-match.lab-visual-review.wechat-performance.v1', performance.schema);
check('记录归属本卡任务', performance.task === 'task-mwu5d5td-5', performance.task);

// 2. 项目身份：正式 AppID + compileType=game ----------------------------------
check('正式 AppID wx1fffb68bc94665b0', performance.project?.appidFormal === true, String(performance.project?.appid));
check('compileType=game', performance.project?.compileTypeGame === true, String(performance.project?.compileType));

// 第 4 张 baseline-manifest：对拍行对齐前提（提前读取供通道分支使用）。
check('baseline-manifest.json 存在', existsSync(BASELINE_MANIFEST_FILE));
const baseline = existsSync(BASELINE_MANIFEST_FILE) ? readJson(BASELINE_MANIFEST_FILE) : null;

// 3. 采集通道真实性与反伪装（驳回整改核心） ------------------------------------
const channel = performance.captureChannel;
check('采集通道取值合法', ['automator', 'manual-export', 'unavailable'].includes(channel), channel);
const auto = performance.automationChannel ?? {};
const TOTAL_ROWS = capture.REQUIRED_ROW_IDS.length * capture.VIEWPORTS.length;

/** 真实通道（automator / manual-export）四图齐整性硬校验。 */
function verifySheetDeliverables(channelLabel) {
  const sheets = performance.sheets ?? [];
  check(`${channelLabel}：sheets 记录双视口`, sheets.length === capture.VIEWPORTS.length, `${sheets.length} 视口`);
  let totalRows = 0;
  for (const viewport of capture.VIEWPORTS) {
    const sheet = sheets.find((s) => s.viewport?.width === viewport.width && s.viewport?.height === viewport.height);
    const contactFile = path.join(ROOT, viewport.sheet);
    const comparisonFile = path.join(ROOT, viewport.comparison);
    check(`${channelLabel}：联系表存在 ${viewport.sheet}`, existsSync(contactFile),
      existsSync(contactFile) ? '存在' : '缺失（残缺采集不得判通过）');
    check(`${channelLabel}：对拍图存在 ${viewport.comparison}`, existsSync(comparisonFile),
      existsSync(comparisonFile) ? '存在' : '缺失（残缺采集不得判通过）');
    check(`${viewport.width}：sheets[].status=written`, sheet?.status === 'written', String(sheet?.status));
    if (existsSync(contactFile)) {
      const bytes = readFileSync(contactFile);
      const info = capture.pngInfo(bytes);
      const geometry = capture.expectedContactSheetGeometry(viewport);
      check(`${viewport.width}：联系表几何 ${geometry.width}x${geometry.height}`,
        info.width === geometry.width && info.height === geometry.height, `${info.width}x${info.height}`);
      check(`${viewport.width}：联系表 SHA 与记录一致`,
        sheet?.minigameSheet?.sha256 === capture.sha256(bytes), String(sheet?.minigameSheet?.sha256).slice(0, 12));
      check(`${viewport.width}：联系表字节与记录一致`,
        sheet?.minigameSheet?.bytes === bytes.length, `${bytes.length}B`);
    }
    if (existsSync(comparisonFile)) {
      const bytes = readFileSync(comparisonFile);
      const info = capture.pngInfo(bytes);
      const geometry = capture.expectedComparisonSheetGeometry(viewport);
      check(`${viewport.width}：对拍几何 ${geometry.width}x${geometry.height}`,
        info.width === geometry.width && info.height === geometry.height, `${info.width}x${info.height}`);
      check(`${viewport.width}：对拍 SHA 与记录一致`,
        sheet?.comparisonSheet?.sha256 === capture.sha256(bytes), String(sheet?.comparisonSheet?.sha256).slice(0, 12));
      check(`${viewport.width}：对拍字节与记录一致`,
        sheet?.comparisonSheet?.bytes === bytes.length, `${bytes.length}B`);
    }
    const rows = sheet?.rows ?? [];
    check(`${viewport.width}：联系表 21 行齐整且行序一致`, rows.length === capture.REQUIRED_ROW_IDS.length
      && rows.every((row, index) => row?.id === capture.REQUIRED_ROW_IDS[index]), `${rows.length} 行`);
    for (const row of rows) {
      check(`${viewport.width} 行 ${row.id}：截图尺寸=视口`,
        row.screenshot?.width === viewport.width && row.screenshot?.height === viewport.height,
        `${row.screenshot?.width}x${row.screenshot?.height}`);
    }
    totalRows += rows.length;
  }
  check(`${channelLabel}：双视口共 ${TOTAL_ROWS} 行`, totalRows === TOTAL_ROWS, `${totalRows} 行`);
  const parity = performance.seedParity ?? {};
  check(`${channelLabel}：seedParity aligned（第 4 张 manifest 逐行）`, parity.status === 'aligned',
    `${parity.status} mismatch=${parity.mismatchCount ?? 'n/a'}`);
  check(`${channelLabel}：seedParity rowsChecked=${TOTAL_ROWS}`, parity.rowsChecked === TOTAL_ROWS,
    String(parity.rowsChecked ?? 'n/a'));
  check(`${channelLabel}：baselineSeed 与第 4 张一致`, parity.baselineSeed === baseline?.seed,
    `${parity.baselineSeed ?? 'n/a'} vs ${baseline?.seed}`);
}

if (channel === 'unavailable') {
  check('unavailable 通道必须有协议级诊断', Array.isArray(auto.attempts) && auto.attempts.length >= 1, `${auto.attempts?.length ?? 0} 次尝试`);
  check('诊断含 App 层失败证据', (auto.attempts ?? []).some((a) => !a.ok) || auto.appProbe?.ok === false, auto.conclusion ?? '');
  const perf = performance.performance ?? {};
  check('帧性能未编造（source=not-measured）', perf.source === 'not-measured', perf.source ?? '');
  check('P95 为 null', perf.p95Ms === null, JSON.stringify(perf.p95Ms));
  check('最大帧为 null', perf.maxMs === null, JSON.stringify(perf.maxMs));
  check('图片失败数为 null', performance.imageLoadFailures === null, JSON.stringify(performance.imageLoadFailures));
  for (const viewport of capture.VIEWPORTS) {
    const sheet = path.join(ROOT, viewport.sheet);
    const comparison = path.join(ROOT, viewport.comparison);
    check(`无通道时不存在伪截图 ${viewport.sheet}`, !existsSync(sheet), existsSync(sheet) ? '存在疑似伪造文件' : 'absent');
    check(`无通道时不存在伪对拍 ${viewport.comparison}`, !existsSync(comparison), existsSync(comparison) ? '存在疑似伪造文件' : 'absent');
  }
  check('截图状态为 pending-recapture', (performance.sheets ?? []).every((s) => s.status === 'pending-recapture'));
  check('每视口记录阻断原因', (performance.sheets ?? []).every((s) => typeof s.reason === 'string' && s.reason.length > 0));
  // 采集管线自检（驳回整改）：记录必须 passed，且本脚本独立复跑不信 JSON。
  const recorded = performance.pipelineSelfTest ?? {};
  check('管线自检记录存在且 passed', recorded.status === 'passed', recorded.status ?? 'missing');
  check('管线自检覆盖双视口', (recorded.viewports ?? []).length === capture.VIEWPORTS.length,
    `${(recorded.viewports ?? []).length} 视口`);
  for (const viewport of recorded.viewports ?? []) {
    check(`自检联系表行像素回读 ${viewport.viewport?.width}（21/21）`,
      viewport.contactSheet?.rowPixelsVerified === capture.REQUIRED_ROW_IDS.length,
      String(viewport.contactSheet?.rowPixelsVerified ?? 'n/a'));
    check(`自检对拍 Lab 侧区域 ${viewport.viewport?.width}（21/21）`,
      viewport.comparisonSheet?.labRowRegionsMatch === capture.REQUIRED_ROW_IDS.length,
      String(viewport.comparisonSheet?.labRowRegionsMatch ?? 'n/a'));
    check(`自检对拍合成侧区域 ${viewport.viewport?.width}（21/21）`,
      viewport.comparisonSheet?.syntheticRowRegionsMatch === capture.REQUIRED_ROW_IDS.length,
      String(viewport.comparisonSheet?.syntheticRowRegionsMatch ?? 'n/a'));
  }
  const liveSelfTest = capture.runPipelineSelfTest();
  check('管线自检独立复跑通过（合成 PNG round-trip）', liveSelfTest.status === 'passed',
    (liveSelfTest.failures ?? []).slice(0, 3).join('；'));
  check('独立复跑行数=21/视口', liveSelfTest.rowsPerViewport === capture.REQUIRED_ROW_IDS.length,
    String(liveSelfTest.rowsPerViewport ?? 'n/a'));
} else if (channel === 'manual-export') {
  const manual = performance.manualExport ?? {};
  check('人工导出清单可用', manual.available === true, manual.reason ?? '');
  check('人工导出来源为 human', manual.declared?.exportedBy === 'human', String(manual.declared?.exportedBy));
  check('人工导出无遗留问题', (manual.problems ?? []).length === 0, (manual.problems ?? []).join('；'));
  verifySheetDeliverables('manual-export');
  const perf = performance.performance ?? {};
  check('人工通道帧性能如实未测（不冒充）', perf.source === 'not-measured' && perf.p95Ms === null && perf.maxMs === null,
    `${perf.source} p95=${JSON.stringify(perf.p95Ms)}`);
} else {
  check('automator 通道 toolInfo 存在', Boolean(auto.toolInfo?.version && auto.toolInfo?.SDKVersion), JSON.stringify(auto.toolInfo));
  verifySheetDeliverables('automator');
  const perf = performance.performance ?? {};
  check('automator 帧性能为真实微信渲染采样', perf.source !== 'not-measured', perf.source ?? '');
  check('automator 帧数 ≥ 120', typeof perf.frameCount === 'number' && perf.frameCount >= 120, String(perf.frameCount));
  check('automator P95 为数字', typeof perf.p95Ms === 'number', JSON.stringify(perf.p95Ms));
  check('automator 最大帧为数字', typeof perf.maxMs === 'number', JSON.stringify(perf.maxMs));
  check('automator 采集行记录 = 42', (performance.captures?.rows ?? []).length === TOTAL_ROWS,
    `${(performance.captures?.rows ?? []).length} 行`);
}

// 4. 主包/分包字节独立复算 -----------------------------------------------------
const packages = capture.measurePackages();
check('主包字节复算一致', packages.mainPackage.bytes === performance.packages?.mainPackage?.bytes,
  `${packages.mainPackage.bytes} vs ${performance.packages?.mainPackage?.bytes}`);
check('分包字节复算一致', packages.subpackage.bytes === performance.packages?.subpackage?.bytes,
  `${packages.subpackage.bytes} vs ${performance.packages?.subpackage?.bytes}`);
check('主包 ≤ 2MiB', packages.mainPackage.within2MiB === true, `${packages.mainPackage.bytes}B`);
check('三宠 atlas 字节复算一致', packages.atlasPngBytes === performance.packages?.atlasPngBytes,
  `${packages.atlasPngBytes} vs ${performance.packages?.atlasPngBytes}`);

// 5. Lab 侧对拍行序与第 4 张 manifest 一致 --------------------------------------
if (baseline) {
  for (const sheet of baseline.sheets) {
    const ids = sheet.rows.map((row) => row.id);
    check(`Lab 基准行序一致 ${sheet.file}`,
      ids.length === capture.REQUIRED_ROW_IDS.length && ids.every((id, i) => id === capture.REQUIRED_ROW_IDS[i]),
      `${ids.length} 行`);
  }
  check('baselinePlan 记录与 manifest 一致',
    performance.baselinePlan?.seed === baseline.seed
      && (performance.baselinePlan?.viewports ?? []).length === capture.VIEWPORTS.length,
    `${performance.baselinePlan?.seed ?? 'n/a'}`);
}

// 6. 用户视觉复核硬门（不得代批） ----------------------------------------------
check('user-review.json 存在', existsSync(REVIEW_FILE));
const review = readJson(REVIEW_FILE);
check('复核 schema 版本正确', review.schema === 'memory-match.lab-visual-review.user-review.v1', review.schema);
check('复核归属本卡任务', review.task === 'task-mwu5d5td-5', review.task);
check('复核裁决者为用户本人', review.decidedBy === 'user', String(review.decidedBy));
check('复核非 Worker/Verifier 代批', !['worker', 'verifier', 'agent'].includes(String(review.decidedBy).toLowerCase()), String(review.decidedBy));
if (review.status === 'approved') {
  check('approved 必须来自用户直批', review.approval?.source === 'user-direct' && review.approval?.approvedAt,
    '缺用户直批凭据 —— 拒绝代批');
} else {
  check('复核状态为 rejected（2026-11-24 用户裁决）', review.status === 'rejected', review.status);
  check('approved 标记为 false', review.approved === false, JSON.stringify(review.approved));
}
check('四项用户反馈完整', (review.feedback ?? []).length === 4
  && review.feedback?.every((item) => item.symptom), `${review.feedback?.length ?? 0} 项`);
check('复核含不代批约束', (review.bindingInstructions ?? []).some((text) => text.includes('代批') || text.includes('代用户')));
check('性能记录与复核状态一致', performance.visualReview?.status === review.status,
  `${performance.visualReview?.status} vs ${review.status}`);
check('性能记录声明非 Worker 自批', performance.visualReview?.workerSelfApproval === false);

// 7. 视觉报告与验收记录口径 ----------------------------------------------------
check('visual-review.md 存在', existsSync(REPORT_FILE));
const report = existsSync(REPORT_FILE) ? readFileSync(REPORT_FILE, 'utf8') : '';
check('视觉报告记录 rejected 门', report.includes('rejected') && report.includes('不通过'), '');
check('视觉报告含通道结论', report.includes(channel) || report.includes('unavailable') || report.includes('通道'), '');
check('视觉报告含管线自检结论', report.includes('管线自检') || report.includes('round-trip'), '');
check('WECHAT_ACCEPTANCE.md 存在', existsSync(ACCEPTANCE_FILE));
const acceptance = existsSync(ACCEPTANCE_FILE) ? readFileSync(ACCEPTANCE_FILE, 'utf8') : '';
check('验收记录含本卡批次记录', acceptance.includes('task-mwu5d5td-5'), '');
check('验收记录不宣称视觉通过', !/视觉(复核|验收)通过/.test(acceptance) || acceptance.includes('未通过'), '');

// 8. Android / iOS 逐机未执行 ---------------------------------------------------
check('Android 保持未执行', performance.devices?.android?.executed === false && performance.devices?.android?.p95Ms === null,
  JSON.stringify(performance.devices?.android?.executed));
check('iOS 保持未执行', performance.devices?.ios?.executed === false && performance.devices?.ios?.p95Ms === null,
  JSON.stringify(performance.devices?.ios?.executed));

// 9. PNG 编解码微观自检 + Lab 基准联系表可解码（对拍裁切前提） --------------------
{
  const width = 11;
  const height = 5;
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    rgba[i * 4] = (i * 31) % 256; rgba[i * 4 + 1] = (i * 7) % 256; rgba[i * 4 + 2] = (i * 53) % 256; rgba[i * 4 + 3] = 255;
  }
  const encoded = capture.encodePng(width, height, rgba);
  const decoded = capture.decodePng(encoded);
  check('PNG 编解码 round-trip', decoded.width === width && decoded.height === height && decoded.rgba.equals(rgba));
  const sheetFile = path.join(ROOT, 'lab-baseline-390x844.png');
  if (existsSync(sheetFile)) {
    const lab = capture.decodePng(readFileSync(sheetFile));
    check('Lab 基准联系表可解码', lab.width === 390 && lab.height === 18670, `${lab.width}x${lab.height}`);
    const extracted = capture.extractLabRows({ width: 390, height: 844 });
    check('Lab 基准逐行裁切 = 21 行且首行像素回读一致',
      extracted.length === capture.REQUIRED_ROW_IDS.length
        && extracted[0].image.width === 390 && extracted[0].image.height === 844
        && regionSliceEquals(lab, extracted[0].image),
      `${extracted.length} 行`);
  }
}

/** 大图首行区域与裁切行字节级比对（extractLabRows 裁切正确性独立复核）。 */
function regionSliceEquals(sheet, rowImage) {
  const y0 = capture.SHEET_HEADER_HEIGHT + capture.SHEET_ROW_LABEL_HEIGHT;
  for (let line = 0; line < rowImage.height; line += 1) {
    const start = (y0 + line) * sheet.width * 4;
    if (!sheet.rgba.subarray(start, start + sheet.width * 4)
      .equals(rowImage.rgba.subarray(line * rowImage.width * 4, (line + 1) * rowImage.width * 4))) return false;
  }
  return true;
}

// 10. 汇总与硬门裁决 ------------------------------------------------------------
const gateApproved = review.status === 'approved' && review.approval?.source === 'user-direct';
console.log('');
console.log(`CHECKS ${passes.length} passed, ${failures.length} failed`);
if (failures.length > 0) {
  console.log('EVIDENCE_CHAIN INVALID:');
  for (const failure of failures) console.log(' -', failure);
  process.exit(1);
}
console.log('EVIDENCE_CHAIN VALID（证据链按真实状态如实记录）');
console.log(gateApproved
  ? 'VISUAL_GATE: APPROVED（用户直批）'
  : `VISUAL_GATE: REJECTED —— 用户 2026-11-24 复核未通过（${review.feedback?.length ?? 0} 项反馈），本批微信视觉迁移验收不通过；修复卡落地后须重新采集与复核。`);
console.log('NOTE 退出 0 = 证据链诚实完整且硬门保持真实状态；不表示视觉验收通过。');

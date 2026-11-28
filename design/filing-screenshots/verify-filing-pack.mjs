#!/usr/bin/env node
// 备案截图包校验：清单覆盖 + 逐张 PNG 真实性硬校验（格式/尺寸/大小/命名）。
// 用法：
//   node verify-filing-pack.mjs                        # 状态报告：缺图标 pending，不算失败
//   node verify-filing-pack.mjs --require-complete     # 硬校验：任何 pending/fail 退出码 1
// 校验项（对照 manifest.json requirements）：
//   - 清单 ≥9 张；场景≥3、玩法≥3、系统(选关/胜负/营地)各≥1
//   - 每张：存在、PNG 魔数、60KB–5MB、像素宽 ≥1080
//   - raw/ 内不得出现清单之外的杂图（防止旧图混入）
// 注意：来源真实性（真机/模拟器）无法由脚本判定，须人工对照 raw/SOURCES.md。
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const rawDir = path.join(here, 'raw');
const requireComplete = process.argv.includes('--require-complete');

const manifest = JSON.parse(readFileSync(path.join(here, 'manifest.json'), 'utf8'));
const { requirements: req } = manifest;
const problems = [];
const rows = [];

function pngSize(file) {
  const fd = readFileSync(file);
  if (fd.length < 24 || fd.readUInt32BE(0) !== 0x89504e47) return null;
  return { width: fd.readUInt32BE(16), height: fd.readUInt32BE(20) };
}

// 1) 覆盖检查
const shots = manifest.shots;
const scenes = new Set(shots.filter((s) => s.category === 'scene').map((s) => s.scene));
const gameplay = new Set(shots.filter((s) => s.category === 'gameplay').map((s) => s.id));
const systems = shots.filter((s) => s.category === 'system').map((s) => s.title);
if (shots.length < req.minCount) problems.push(`清单张数 ${shots.length} < ${req.minCount}`);
if (scenes.size < 3) problems.push(`场景覆盖 ${scenes.size} < 3`);
if (gameplay.size < 3) problems.push(`玩法覆盖 ${gameplay.size} < 3`);
for (const need of ['选关', '胜利', '营地']) {
  if (!systems.some((t) => t.includes(need))) problems.push(`系统覆盖缺「${need}」`);
}

// 2) 逐张校验
let pending = 0;
for (const shot of shots) {
  const file = path.join(rawDir, shot.file);
  if (!existsSync(file)) { rows.push(`${shot.file}\tPENDING\t未导出（等待人工导出）`); pending += 1; continue; }
  const stat = statSync(file);
  const size = stat.size;
  const dims = pngSize(file);
  if (dims === null) { rows.push(`${shot.file}\tFAIL\t非 PNG 或文件损坏`); problems.push(`${shot.file} 非 PNG`); continue; }
  const issues = [];
  if (size < req.sizeBytesMin) issues.push(`过小 ${size}B < 60KB`);
  if (size > req.sizeBytesMax) issues.push(`过大 ${size}B > 5MB`);
  if (dims.width < req.minWidthPx) issues.push(`宽 ${dims.width}px < ${req.minWidthPx}px`);
  rows.push(issues.length === 0
    ? `${shot.file}\tOK\t${dims.width}x${dims.height} ${(size / 1024).toFixed(0)}KB`
    : `${shot.file}\tFAIL\t${issues.join('；')}`);
  problems.push(...issues.map((i) => `${shot.file} ${i}`));
}

// 3) 杂图检查（清单之外不得有 PNG）
if (existsSync(rawDir)) {
  const expected = new Set(shots.map((s) => s.file));
  for (const name of readdirSync(rawDir)) {
    if (name.endsWith('.png') && !expected.has(name)) problems.push(`raw/ 存在清单外图片：${name}（疑似旧图混入）`);
  }
}

console.log(`备案截图包状态：${pending === 0 && problems.length === 0 ? 'COMPLETE' : 'IN-PROGRESS'}`);
console.log(`清单 ${shots.length} 张；已导出 ${shots.length - pending}；pending ${pending}；问题 ${problems.length}`);
for (const row of rows) console.log(`  ${row}`);
for (const problem of problems) console.log(`  [问题] ${problem}`);
if (!existsSync(path.join(rawDir, 'SOURCES.md')) && pending === 0) {
  console.log('  [提示] raw/SOURCES.md 缺失：来源登记（真机机型/系统 或 模拟器+导出方式）未落档');
}
if (requireComplete && (pending > 0 || problems.length > 0)) process.exit(1);

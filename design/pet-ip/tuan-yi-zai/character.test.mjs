import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (name) => fs.readFileSync(path.join(here, name), 'utf8');
const silhouette = read('silhouette-explorations.svg');
const turnaround = read('turnaround.svg');
const application = read('expressions-actions.svg');
const html = read('preview.html');
const notes = read('design-notes.md');
const puTong = read('../pu-tong/turnaround.svg');
const douHaoWei = read('../dou-hao-wei/turnaround.svg');
const sources = [silhouette, turnaround, application];
const pathData = (source) => [...source.matchAll(/\bd="([^"]+)"/g)].map((m) => m[1]);
const chunks = (source, regex, end) => {
  const roots = [...source.matchAll(regex)];
  return roots.map((m, i) => source.slice(m.index, i + 1 < roots.length ? roots[i + 1].index : source.indexOf(end)));
};
const silhouetteChunks = chunks(silhouette, /<g id="silhouette-(\d{2})"/g, '<g id="captions"');
const viewChunks = chunks(turnaround, /<g id="view-(front|side|back)" data-view="/g, '<g id="captions"');
const expressionChunks = chunks(application, /<g id="expression-(calm|delight|joy|curious)" data-expression="/g, '<g id="guide-focus"');
const actionChunks = chunks(application, /<g id="guide-(focus|ring|release)" data-action-group="/g, '<g id="footer"');
const assertWellFormed = (source) => {
  const stack = [];
  for (const match of source.matchAll(/<(\/?)([A-Za-z][\w:-]*)([^>]*)>/g)) {
    if (match[0].startsWith('<?') || match[0].startsWith('<!')) continue;
    if (match[1]) assert.equal(stack.pop(), match[2], `闭合标签错位: ${match[0]}`);
    else if (!match[3].trimEnd().endsWith('/')) stack.push(match[2]);
  }
  assert.deepEqual(stack, [], 'XML 存在未闭合标签');
};

test('四款纯黑剪影的身体、双翼和整组路径均实质不同', () => {
  assert.equal(silhouetteChunks.length, 4);
  const bodies = [], leftWings = [], rightWings = [], wholes = [];
  for (const [index, chunk] of silhouetteChunks.entries()) {
    const body = chunk.match(/data-part="body" d="([^"]+)"/);
    const left = chunk.match(/data-part="wing-left" d="([^"]+)"/);
    const right = chunk.match(/data-part="wing-right" d="([^"]+)"/);
    assert.ok(body && left && right, `草案 ${index + 1} 缺身体或双翼`);
    bodies.push(body[1]); leftWings.push(left[1]); rightWings.push(right[1]); wholes.push(pathData(chunk).join('|'));
    assert.equal((chunk.match(/data-lobe="/g) || []).length, 2);
    assert.ok(pathData(chunk).length >= 5);
    assert.ok(pathData(chunk).every((d) => /[Cc]/.test(d)));
    assert.doesNotMatch(chunk, /<(?:text|image|circle|ellipse|rect|polygon|polyline)\b/);
    assert.doesNotMatch(chunk, /fill="(?!#111318)[^"]+"/);
  }
  for (const set of [bodies, leftWings, rightWings, wholes]) assert.equal(new Set(set).size, 4);
  assert.equal((silhouette.match(/data-selected="true"/g) || []).length, 1);
  assert.match(silhouette, /id="silhouette-02"[^>]*data-selected="true"/);
});

test('正侧背三视图具备括号翼、圆身、悬浮脚、成对翼根菱纹和统一光影', () => {
  assert.equal(viewChunks.length, 3);
  for (const [index, chunk] of viewChunks.entries()) {
    const view = ['front', 'side', 'back'][index];
    assert.match(chunk, new RegExp(`id="view-${view}" data-view="${view}"`));
    for (const layer of ['bracket-wings', 'hover-lobes', 'body', 'lighting', 'floating-shadow']) assert.match(chunk, new RegExp(`data-layer="${layer}"`));
    assert.equal((chunk.match(/data-part="wing-(?:left|right|rear|near)"/g) || []).length, 2);
    assert.equal((chunk.match(/data-lobe="/g) || []).length, 2);
    assert.equal((chunk.match(/data-mark="/g) || []).length, 2);
    assert.match(chunk, /data-pair="wing-drops"/);
  }
  const frontBody = turnaround.match(/id="front-body"[\s\S]*?data-part="body-shell" d="([^"]+)"/)[1];
  const backBody = turnaround.match(/id="back-body"[\s\S]*?data-part="body-shell" d="([^"]+)"/)[1];
  assert.equal(frontBody, backBody);
  const selected = silhouetteChunks[1];
  for (const side of ['left', 'right']) {
    const wing = turnaround.match(new RegExp(`id="front-wings"[\\s\\S]*?data-part="wing-${side}" d="([^"]+)"`))[1];
    assert.equal(wing, selected.match(new RegExp(`data-part="wing-${side}" d="([^"]+)"`))[1]);
  }
  assert.doesNotMatch(viewChunks[2], /data-feature="eyes"/);
  for (const [id, pairs] of [['front-eye-highlights', 2], ['side-eye-highlights', 1]]) {
    const group = turnaround.match(new RegExp(`<g id="${id}"[\\s\\S]*?</g>`))[0];
    assert.equal((group.match(/data-highlight="round"/g) || []).length, pairs);
    assert.equal((group.match(/data-highlight="comma"/g) || []).length, pairs);
  }
});
test('珊瑚橙晴空蓝与翼根菱滴区别于前两宠且不是换色复用', () => {
  for (const color of ['#F47F67', '#79CDE8', '#FFC1A6', '#3FA9D0', '#D95F55', '#344A52']) assert.ok(turnaround.includes(color));
  assert.match(turnaround, /\.outline\{stroke:#344A52;stroke-width:4\.5/);
  assert.match(turnaround, /data-location="wing-roots"/);
  assert.match(turnaround, /data-location="near-wing"/);
  assert.doesNotMatch(turnaround, /twin-sprout|two-buds|data-bud=|twin-waymarks|curved-shuttles|data-waymark=/);
  const body = turnaround.match(/id="front-body"[\s\S]*?data-part="body-shell" d="([^"]+)"/)[1];
  assert.ok(!pathData(puTong).includes(body));
  assert.ok(!pathData(douHaoWei).includes(body));
  for (const color of ['#B9E9D2', '#B8A9D6', '#F4C66D', '#80533F']) assert.ok(!turnaround.includes(color));
});

test('四种表情的眉眼口路径不同并复用同一圆滚母版', () => {
  assert.equal(expressionChunks.length, 4);
  const eyes = [], mouths = [], brows = [], poses = [];
  const calmFace = application.match(/<g id="calm-face">([\s\S]*?)<g id="closed-ring-wings"/)[1];
  for (const [index, chunk] of expressionChunks.entries()) {
    const faceChunk = index === 0 ? calmFace : chunk;
    const eyeGroup = faceChunk.match(/<g data-feature="eyes"[\s\S]*?<\/g>/);
    const mouth = faceChunk.match(/<path data-part="mouth" d="([^"]+)"/);
    const brow = faceChunk.match(/<g data-feature="brows"[\s\S]*?<\/g>/);
    assert.ok(eyeGroup && mouth && brow, `表情 ${index + 1} 缺眼口眉`);
    const eyePaths = [...eyeGroup[0].matchAll(/data-part="eye-(?:left|right)" d="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(eyePaths.length, 2);
    eyes.push(eyePaths.join('|')); mouths.push(mouth[1]); brows.push(pathData(brow[0]).join('|'));
    poses.push(chunk.match(/data-head-pose="([^"]+)"/)[1]);
    const highlights = faceChunk.match(/<g data-feature="round-comma-highlights"[\s\S]*?<\/g>/)[0];
    assert.equal((highlights.match(/data-highlight="round"/g) || []).length, 2);
    assert.equal((highlights.match(/data-highlight="comma"/g) || []).length, 2);
    assert.match(chunk, /href="#front-master"/);
  }
  for (const set of [eyes, mouths, brows, poses]) assert.equal(new Set(set).size, 4);
  const turnBody = turnaround.match(/id="front-body"[\s\S]*?data-part="body-shell" d="([^"]+)"/)[1];
  const appBody = application.match(/<g id="body-core">[\s\S]*?data-part="body-shell" d="([^"]+)"/)[1];
  assert.equal(appBody, turnBody);
});
test('精准引导三帧覆盖聚焦、双翼上下触点合环与单束释放', () => {
  assert.equal(actionChunks.length, 3);
  assert.deepEqual(actionChunks.map((c) => c.match(/data-keyframe="([^"]+)"/)[1]), ['focus', 'ring-lock', 'release']);
  for (const chunk of actionChunks) {
    assert.match(chunk, /data-action-group="precision-guidance"/);
    assert.match(chunk, /data-layer="body"/);
    assert.match(chunk, /data-layer="facial-features"/);
  }
  assert.match(actionChunks[0], /data-layer="focus-axis"/);
  assert.match(actionChunks[0], /href="#front-master"/);
  assert.match(actionChunks[0], /id="focus-target"/);
  assert.match(actionChunks[1], /href="#closed-ring-wings"/);
  assert.match(actionChunks[1], /href="#body-core"/);
  assert.match(actionChunks[2], /data-layer="release-path"/);
  assert.match(actionChunks[2], /href="#front-master"/);
  assert.match(actionChunks[2], /id="release-target"/);
  const ring = application.match(/<g id="closed-ring-wings"[\s\S]*?<g id="target-reticle"/)[0];
  assert.match(ring, /data-wing-state="closed-ring"/);
  assert.match(ring, /data-contact="top bottom"/);
  assert.equal((ring.match(/data-contact-seam="(?:top|bottom)"/g) || []).length, 2);
  assert.equal((ring.match(/data-part="ring-(?:left|right)-wing"/g) || []).length, 2);
  assert.equal((ring.match(/data-mark="/g) || []).length, 2);
  assert.match(application, /不计算位置、不揭示牌面/);
});

test('SVG为可编辑手工分层、XML闭合且全部资源本地化', () => {
  for (const [index, source] of sources.entries()) {
    assertWellFormed(source);
    assert.ok((source.match(/<path\b/g) || []).length >= 25, `SVG ${index + 1} 路径不足`);
    assert.ok((source.match(/<g\b/g) || []).length >= 10, `SVG ${index + 1} 分组不足`);
    assert.match(source, /<linearGradient\b/);
    assert.doesNotMatch(source, /<(?:image|foreignObject|script|circle|ellipse|rect|polygon|polyline)\b/i);
    assert.doesNotMatch(source, /APPEND-|<!-- [A-Z_]+ -->/);
    const ids = [...source.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length);
    const refs = [...source.matchAll(/\b(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(refs.every((ref) => /^#[A-Za-z0-9_-]+$/.test(ref)));
    for (const url of source.matchAll(/url\(([^)]+)\)/g)) assert.match(url[1], /^#[A-Za-z0-9_-]+$/);
  }
  const refs = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(refs.sort(), ['./expressions-actions.svg', './silhouette-explorations.svg', './turnaround.svg']);
  for (const ref of refs) {
    const resolved = path.resolve(here, ref);
    assert.ok(resolved.startsWith(here + path.sep));
    assert.ok(fs.existsSync(resolved));
  }
  assert.doesNotMatch(html, /<(?:script|iframe|object|embed|link)\b/i);
  assert.doesNotMatch(html, /@import|url\s*\(|https?:\/\//i);
});
test('PNG为真实浏览器完整汇总导出而非占位图', () => {
  const png = fs.readFileSync(path.join(here, 'preview.png'));
  assert.ok(png.length > 100_000);
  assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG');
  assert.equal(png.readUInt32BE(16), 1600);
  assert.ok(png.readUInt32BE(20) >= 3000);
});

test('设计记录覆盖取舍、合环构造、原创边界、工作名与真实视觉检查', () => {
  for (const name of ['轻球 · 展弧', '团绒 · 括翼', '浮滴 · 抱月', '云团 · 回环']) assert.ok(notes.includes(name));
  for (const name of ['安静悬浮', '锁定惊喜', '共鸣开心', '好奇校准']) assert.ok(notes.includes(name));
  for (const id of ['guide-focus', 'guide-ring', 'guide-release', 'three-pets-lineup.svg']) assert.ok(notes.includes(id));
  assert.match(notes, /翼根成对「菱滴纹」/);
  assert.match(notes, /上下触点/);
  assert.match(notes, /不实现游戏逻辑/);
  assert.match(notes, /没有嵌入外部图片、网络字体、Emoji、字体角色或素材库拼贴/);
  assert.match(notes, /「团翼仔」为工作名，未做正式商标清查/);
  assert.match(notes, /旧工作名「芽眼兽」及相近「芽眼」命名不得回用/);
  assert.match(notes, /node --test apps\/memory-match\/design\/pet-ip\/tuan-yi-zai\/character\.test\.mjs apps\/memory-match\/design\/pet-ip\/lineup\/lineup\.test\.mjs/);
  assert.match(notes, /Chrome/);
  assert.match(notes, /read_image/);
});

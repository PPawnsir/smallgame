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
const sources = [silhouette, turnaround, application];
const pathData = (source) => [...source.matchAll(/\bd="([^"]+)"/g)].map((match) => match[1]);
const chunkRoots = (source, regex, finalMarker) => {
  const roots = [...source.matchAll(regex)];
  return roots.map((match, index) => source.slice(match.index, index + 1 < roots.length ? roots[index + 1].index : source.indexOf(finalMarker)));
};
const silhouetteRoots = [...silhouette.matchAll(/<g id="silhouette-(\d{2})"/g)];
const silhouetteChunks = chunkRoots(silhouette, /<g id="silhouette-(\d{2})"/g, '<g id="captions"');
const viewChunks = chunkRoots(turnaround, /<g id="view-(front|side|back)" data-view="/g, '<g id="captions"');
const expressionChunks = chunkRoots(application, /<g id="expression-(calm|delight|joy|curious)" data-expression="/g, '<g id="track-calibrate"');
const actionChunks = chunkRoots(application, /<g id="track-(calibrate|lock|step)" data-action-group="/g, '<g id="footer"');

test('四款纯黑剪影具有独立有机身体、逗号尾、磁感鳍和四足路径', () => {
  assert.deepEqual(silhouetteRoots.map((match) => match[1]), ['01', '02', '03', '04']);
  const bodies = [];
  const tails = [];
  const wholes = [];
  for (const [index, chunk] of silhouetteChunks.entries()) {
    const body = chunk.match(/data-part="body" d="([^"]+)"/);
    const tail = chunk.match(/data-part="comma-tail" d="([^"]+)"/);
    assert.ok(body && tail, `草案 ${index + 1} 缺身体或逗号尾`);
    bodies.push(body[1]); tails.push(tail[1]); wholes.push(pathData(chunk).join('|'));
    assert.equal((chunk.match(/data-foot="/g) || []).length, 4, '每款必须真实画出四足');
    assert.equal((chunk.match(/data-part="fin-(?:left|right|rear|front)"/g) || []).length, 2);
    assert.ok(pathData(chunk).length >= 8);
    assert.ok(pathData(chunk).every((data) => /[Cc]/.test(data)), '所有部位使用手工有机曲线');
    assert.doesNotMatch(chunk, /<(?:text|image|circle|ellipse|rect|polygon|polyline)\b/);
    assert.doesNotMatch(chunk, /fill="(?!#111318)[^"]+"/);
  }
  assert.equal(new Set(bodies).size, 4, '身体不得复用同一路径');
  assert.equal(new Set(tails).size, 4, '尾部不得复用同一路径');
  assert.equal(new Set(wholes).size, 4, '整组路径必须实质不同');
  assert.match(silhouette, /\.silhouette\{fill:#111318;stroke:none\}/);
  assert.equal((silhouette.match(/data-selected="true"/g) || []).length, 1);
  assert.match(silhouette, /id="silhouette-02"[^>]*data-selected="true"/);
});

test('正侧背三视图共享比例，四足、脚印、尾巴、身体与光影分组完整', () => {
  assert.equal(viewChunks.length, 3);
  for (const [index, chunk] of viewChunks.entries()) {
    const view = ['front', 'side', 'back'][index];
    assert.match(chunk, new RegExp(`id="view-${view}" data-view="${view}"`));
    for (const layer of ['comma-tail', 'sensor-fins', 'quadruped-feet', 'body', 'lighting', 'glowing-footprints', 'foot-pads']) {
      assert.match(chunk, new RegExp(`data-layer="${layer}"`), `${view} 缺 ${layer}`);
    }
    assert.equal((chunk.match(/data-foot="/g) || []).length, 4, `${view} 必须可见四足结构`);
    assert.equal((chunk.match(/data-print="/g) || []).length, 4, `${view} 必须有四个发光脚印锚点`);
    assert.equal((chunk.match(/data-waymark="/g) || []).length, 2, `${view} 双生弯梭必须成对`);
    assert.match(chunk, /data-pair="curved-shuttles"/);
  }
  const frontBody = turnaround.match(/id="front-body"[\s\S]*?data-part="body-shell" d="([^"]+)"/)[1];
  const backBody = turnaround.match(/id="back-body"[\s\S]*?data-part="body-shell" d="([^"]+)"/)[1];
  const sideBody = turnaround.match(/id="side-body"[\s\S]*?data-part="body-shell" d="([^"]+)"/)[1];
  const selectedBody = silhouetteChunks[1].match(/data-part="body" d="([^"]+)"/)[1];
  assert.equal(frontBody, backBody, '正背共享同一身体主轮廓');
  assert.equal(sideBody, selectedBody, '侧面严格沿用选定剪影身体');
  assert.match(turnaround, /id="front-compass-nose" data-feature="compass-nose"/);
  assert.match(turnaround, /id="side-compass-nose" data-feature="compass-nose"/);
  assert.doesNotMatch(viewChunks[2], /data-feature="eyes"/, '背面不得添加正面眼睛');
  for (const [id, pairs] of [['front-eye-highlights', 2], ['side-eye-highlights', 1]]) {
    const group = turnaround.match(new RegExp(`<g id="${id}"[\\s\\S]*?</g>`))[0];
    assert.equal((group.match(/data-highlight="round"/g) || []).length, pairs);
    assert.equal((group.match(/data-highlight="comma"/g) || []).length, pairs);
  }
});

test('杏黄可可棕、双生弯梭和手工光影区别于蒲瞳而非换色换尾', () => {
  for (const color of ['#F4C66D', '#80533F', '#FFE8B4', '#D89D4B', '#654437', '#344A52']) assert.ok(turnaround.includes(color), `缺少 ${color}`);
  assert.match(turnaround, /\.outline\{stroke:#344A52;stroke-width:4\.5/);
  assert.match(turnaround, /\.detail\{fill:none;stroke:#7B5A4B;stroke-width:2\.5/);
  assert.match(turnaround, /data-location="flanks"/);
  assert.match(turnaround, /data-location="near-flank"/);
  assert.doesNotMatch(turnaround, /twin-sprout|two-buds|data-bud=/);
  const puBodyPaths = pathData(puTong);
  const douBody = turnaround.match(/id="front-body"[\s\S]*?data-part="body-shell" d="([^"]+)"/)[1];
  assert.ok(!puBodyPaths.includes(douBody), '不得复用蒲瞳身体路径换色');
  for (const forbidden of ['#B9E9D2', '#B8A9D6', '#55B698', '#81739F']) assert.ok(!turnaround.includes(forbidden), '不得直接沿用蒲瞳主配色');
  assert.match(turnaround, /filter id="foot-glow"/);
  assert.match(turnaround, /stroke="#FFFFFF"/);
  assert.match(turnaround, /opacity="\.2"/);
});
test('四种表情眼口眉路径实质不同并保留双高光和同一身体母版', () => {
  assert.equal(expressionChunks.length, 4);
  const eyeSignatures = [];
  const mouths = [];
  const brows = [];
  const poses = [];
  for (const [index, chunk] of expressionChunks.entries()) {
    const eyes = chunk.match(/<g data-feature="eyes"[\s\S]*?<\/g>/);
    const mouth = chunk.match(/<path data-part="mouth" d="([^"]+)"/);
    const brow = chunk.match(/<g data-feature="brows"[\s\S]*?<\/g>/);
    assert.ok(eyes && mouth && brow, `表情 ${index + 1} 缺眼口眉`);
    const eyePaths = [...eyes[0].matchAll(/data-part="eye-(?:left|right)" d="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(eyePaths.length, 2);
    eyeSignatures.push(eyePaths.join('|')); mouths.push(mouth[1]); brows.push(pathData(brow[0]).join('|'));
    const highlights = chunk.match(/<g data-feature="round-comma-highlights"[\s\S]*?<\/g>/)[0];
    assert.equal((highlights.match(/data-highlight="round"/g) || []).length, 2);
    assert.equal((highlights.match(/data-highlight="comma"/g) || []).length, 2);
    assert.match(chunk, /href="#front-master"/);
    assert.match(chunk, /href="#front-compass"/);
    poses.push(chunk.match(/data-head-pose="([^"]+)"/)[1]);
  }
  assert.equal(new Set(eyeSignatures).size, 4, '眼形不得只换标题');
  assert.equal(new Set(mouths).size, 4, '口部不得只换标题');
  assert.equal(new Set(brows).size, 4, '眉线不得只换标题');
  assert.equal(new Set(poses).size, 4);
  const turnBody = turnaround.match(/id="front-body"[\s\S]*?data-part="body-shell" d="([^"]+)"/)[1];
  const appBody = application.match(/<g id="front-master">[\s\S]*?data-part="body-shell" d="([^"]+)"/)[1];
  const turnSide = turnaround.match(/id="side-body"[\s\S]*?data-part="body-shell" d="([^"]+)"/)[1];
  const appSide = application.match(/<g id="side-master">[\s\S]*?data-part="body-shell" d="([^"]+)"/)[1];
  assert.equal(appBody, turnBody, '表情复用正面母版');
  assert.equal(appSide, turnSide, '动作复用侧面母版');
});

test('方向追踪三帧分组、视觉符号和四足母版完整且不接游戏逻辑', () => {
  assert.equal(actionChunks.length, 3);
  assert.deepEqual(actionChunks.map((chunk) => chunk.match(/data-keyframe="([^"]+)"/)[1]), ['calibrate', 'lock', 'step']);
  for (const chunk of actionChunks) {
    assert.match(chunk, /data-action-group="direction-tracking"/);
    assert.match(chunk, /data-layer="body"/);
    assert.match(chunk, /data-layer="facial-features"/);
    assert.match(chunk, /href="#(?:front|side)-master"/);
  }
  assert.match(actionChunks[0], /data-layer="nose-calibration"/);
  assert.match(actionChunks[1], /data-layer="direction-beam"/);
  assert.match(actionChunks[1], /data-waypoint="abstract-direction"/);
  assert.match(actionChunks[2], /data-layer="glowing-trail"/);
  assert.equal((actionChunks[2].match(/data-trail-print="/g) || []).length, 3);
  assert.match(application, /仅视觉动作，不接游戏逻辑/);
  assert.match(application, /不计算方向、不揭示牌面/);
  const masterChunks = [
    application.slice(application.indexOf('<g id="front-master">'), application.indexOf('<g id="side-master">')),
    application.slice(application.indexOf('<g id="side-master">'), application.indexOf('<g id="front-muzzle">')),
  ];
  for (const master of masterChunks) {
    assert.equal((master.match(/data-foot="/g) || []).length, 4);
    assert.equal((master.match(/data-print="/g) || []).length, 4);
    assert.equal((master.match(/data-waymark="/g) || []).length, 2);
  }
  for (const id of ['action-front-face', 'action-side-face']) {
    const face = application.match(new RegExp(`<g id="${id}">[\\s\\S]*?(?:<g id="action-side-face">|</defs>)`))[0];
    assert.match(face, /data-feature="compass-nose"|href="#front-compass"/);
    assert.match(face, /data-highlight="round"/);
    assert.match(face, /data-highlight="comma"/);
  }
});
test('SVG手工分层且无外部资源，离线HTML完整引用三份源稿', () => {
  for (const [index, source] of sources.entries()) {
    assert.ok((source.match(/<path\b/g) || []).length >= 25, `SVG ${index + 1} 路径数量不足`);
    assert.ok((source.match(/<g\b/g) || []).length >= 12, `SVG ${index + 1} 分组不足`);
    assert.match(source, /<linearGradient\b/);
    assert.doesNotMatch(source, /<(?:image|foreignObject|script|circle|ellipse|rect|polygon|polyline)\b/i);
    assert.doesNotMatch(source, /APPEND-|<!-- [A-Z_]+ -->/);
    const ids = [...source.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(new Set(ids).size, ids.length, '单个SVG内ID不得重复');
    const refs = [...source.matchAll(/\b(?:href|src)="([^"]+)"/g)].map((match) => match[1]);
    assert.ok(refs.every((ref) => /^#[A-Za-z0-9_-]+$/.test(ref)), 'SVG只允许内部片段引用');
    for (const url of source.matchAll(/url\(([^)]+)\)/g)) assert.match(url[1], /^#[A-Za-z0-9_-]+$/);
  }
  const references = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(references.sort(), ['./expressions-actions.svg', './silhouette-explorations.svg', './turnaround.svg']);
  for (const reference of references) {
    assert.doesNotMatch(reference, /^(?:[a-z]+:|\/\/|\/|#)/i);
    const resolved = path.resolve(here, reference);
    assert.ok(resolved.startsWith(here + path.sep));
    assert.ok(fs.existsSync(resolved));
    assert.equal(path.extname(resolved), '.svg');
  }
  assert.doesNotMatch(html, /<(?:script|iframe|object|embed|link)\b/i);
  assert.doesNotMatch(html, /@import|url\s*\(|https?:\/\//i);
});

test('PNG为真实浏览器汇总导出且具有完整画面尺寸', () => {
  const png = fs.readFileSync(path.join(here, 'preview.png'));
  assert.ok(png.length > 100_000, 'PNG不得为空白或占位图');
  assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG');
  assert.equal(png.readUInt32BE(16), 1600);
  assert.ok(png.readUInt32BE(20) >= 3000, '汇总图须容纳三份完整画面');
});
test('设计记录覆盖草案取舍、原创边界、工作名与真实视觉验证', () => {
  for (const name of ['伏地 · 满弓', '稳足 · 回针', '探头 · 问号', '阔步 · 摆锤']) assert.ok(notes.includes(name));
  for (const name of ['安静嗅闻', '找到线索', '共鸣开心', '好奇辨向']) assert.ok(notes.includes(name));
  for (const id of ['track-calibrate', 'track-lock', 'track-step']) assert.ok(notes.includes(id));
  assert.match(notes, /腰侧成对「弯梭纹」/);
  assert.match(notes, /不是蒲瞳换色、换尾或加配饰/);
  assert.match(notes, /不实现游戏逻辑/);
  assert.match(notes, /没有嵌入外部图片、网络字体、Emoji、字体角色或素材库拼贴/);
  assert.match(notes, /「逗号尾」为工作名，未做正式商标清查/);
  assert.match(notes, /旧工作名「芽眼兽」及相近「芽眼」命名不得回用/);
  assert.match(notes, /node --test apps\/memory-match\/design\/pet-ip\/dou-hao-wei\/character\.test\.mjs/);
  assert.match(notes, /Chrome/);
  assert.match(notes, /read_image/);
  assert.doesNotMatch(notes, /未执行前不宣称视觉验收通过/);
});

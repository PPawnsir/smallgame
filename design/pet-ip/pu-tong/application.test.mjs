import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (name) => fs.readFileSync(path.join(here, name), 'utf8');
const expressions = read('expressions.svg');
const actions = read('skill-actions.svg');
const thumbnails = read('thumbnail-readability.svg');
const spec = read('../shared/ip-visual-spec.svg');
const turnaround = read('turnaround.svg');
const html = read('application-preview.html');
const notes = read('application-notes.md');
const svgSources = [expressions, actions, thumbnails, spec];
const pathData = (source) => [...source.matchAll(/\bd="([^"]+)"/g)].map((match) => match[1]);
const expressionRoots = [...expressions.matchAll(/<g id="expression-(calm|delight|joy|curious|encourage|rest)" data-expression="([^"]+)"/g)];
const expressionChunks = expressionRoots.map((match, index) => expressions.slice(match.index, index + 1 < expressionRoots.length ? expressionRoots[index + 1].index : expressions.indexOf('<g id="footer"')));
const actionRoots = [...actions.matchAll(/<g id="(idle-[^"]+|gaze-[^"]+)" data-action-group="([^"]+)"/g)];
const actionChunks = actionRoots.map((match, index) => actions.slice(match.index, index + 1 < actionRoots.length ? actionRoots[index + 1].index : actions.indexOf('<g id="footer"')));

test('六种表情均有不同的眼形、口部、眉线、叶耳与头部姿态，而非换标题', () => {
  assert.equal(expressionRoots.length, 6);
  assert.deepEqual(expressionRoots.map((match) => match[2]), ['calm', 'delight', 'joy', 'curious', 'encourage', 'rest']);
  const eyeSignatures = [];
  const mouthSignatures = [];
  const browSignatures = [];
  for (const [index, chunk] of expressionChunks.entries()) {
    const eyes = chunk.match(/<g data-feature="eyes"[\s\S]*?<\/g>/);
    const mouth = chunk.match(/<path data-part="mouth" d="([^"]+)"/);
    const brows = chunk.match(/<g data-feature="brows"[\s\S]*?<\/g>/);
    assert.ok(eyes && mouth && brows, `表情 ${index + 1} 必须有眼、口、眉路径`);
    const eyePaths = [...eyes[0].matchAll(/data-part="eye-(?:left|right)" d="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(eyePaths.length, 2);
    assert.ok(eyePaths.every((data) => /[Cc]/.test(data)), '眼形使用独立有机曲线');
    eyeSignatures.push(eyePaths.join('|'));
    mouthSignatures.push(mouth[1]);
    browSignatures.push(pathData(brows[0]).join('|'));
    const highlights = chunk.match(/<g data-feature="round-comma-highlights"[\s\S]*?<\/g>/);
    assert.ok(highlights);
    assert.equal((highlights[0].match(/data-highlight="round"/g) || []).length, 2);
    assert.equal((highlights[0].match(/data-highlight="comma"/g) || []).length, 2);
    const twin = chunk.match(/<g data-feature="twin-sprout"[\s\S]*?<\/g>/);
    assert.ok(twin);
    assert.match(twin[0], /data-pair="two-buds"/);
    assert.equal((twin[0].match(/data-bud="/g) || []).length, 2);
    assert.match(chunk, /data-layer="ears" data-ear-pose="[^"]+"/);
  }
  assert.equal(new Set(eyeSignatures).size, 6, '六组眼形路径必须实质不同');
  assert.equal(new Set(mouthSignatures).size, 6, '六组口部路径必须实质不同');
  assert.equal(new Set(browSignatures).size, 6, '六组眉线路径必须实质不同');
  assert.equal(new Set(expressionRoots.map((match) => expressions.slice(match.index, expressions.indexOf('>', match.index)).match(/data-head-pose="([^"]+)"/)?.[1])).size, 6);
  assert.equal(new Set(expressionChunks.map((chunk) => chunk.match(/data-ear-pose="([^"]+)"/)[1])).size, 6);
});

test('应用稿严格复用卡1身体和叶耳主路径，保持同一角色', () => {
  const masterBody = turnaround.match(/id="front-body"[\s\S]*?data-part="body-shell" d="([^"]+)"/)[1];
  const expressionBody = expressions.match(/id="expression-master-body"[\s\S]*?data-part="body-shell" d="([^"]+)"/)[1];
  const actionBody = actions.match(/id="action-master-body"[\s\S]*?data-part="body-shell" d="([^"]+)"/)[1];
  assert.equal(expressionBody, masterBody);
  assert.equal(actionBody, masterBody);
  for (const side of ['left', 'right']) {
    const base = turnaround.match(new RegExp(`data-part="ear-${side}" d="([^"]+)"`))[1];
    assert.ok(expressions.includes(`data-part="ear-${side}" d="${base}"`));
    assert.ok(actions.includes(`d="${base}"`));
    assert.ok(thumbnails.includes(`d="${base}"`));
  }
  assert.match(expressions, /不责备玩家/);
  assert.match(expressions, /没配对也没关系，再试一次/);
  assert.doesNotMatch(expressions, /笨蛋|责怪|失败者|哭|怒/);
});

test('待机与区域凝视动作分组完整，区域候选严格覆盖2、3、4个范围', () => {
  assert.equal(actionRoots.length, 6);
  assert.deepEqual(actionChunks.filter((chunk) => /data-action-group="idle"/.test(chunk)).map((chunk) => chunk.match(/data-keyframe="([^"]+)"/)[1]), ['inhale', 'float', 'exhale']);
  const gazeChunks = actionChunks.filter((chunk) => /data-action-group="regional-gaze"/.test(chunk));
  assert.deepEqual(gazeChunks.map((chunk) => Number(chunk.match(/data-candidate-count="(\d)"/)[1])), [2, 3, 4]);
  for (const chunk of actionChunks) {
    for (const layer of ['body', 'ears', 'facial-features']) assert.match(chunk, new RegExp(`data-layer="${layer}"`));
    assert.match(chunk, /data-feature="twin-sprout"/);
  }
  for (const chunk of gazeChunks) {
    const count = Number(chunk.match(/data-candidate-count="(\d)"/)[1]);
    assert.equal((chunk.match(/data-candidate-range="/g) || []).length, count);
    assert.equal((chunk.match(/href="#gaze-range-symbol"/g) || []).length, count);
    assert.equal((chunk.match(/href="#memory-seed"/g) || []).length, count);
    assert.match(chunk, /class="sight"/);
  }
  const range = actions.match(/<g id="gaze-range-symbol"[\s\S]*?<\/g>/)[0];
  assert.equal((range.match(/data-bud="/g) || []).length, 2, '双芽括域也必须成对');
  assert.ok(pathData(range).filter((data) => /[Cc]/.test(data)).length >= 4);
  assert.match(actions, /仅视觉符号，不接游戏逻辑/);
  assert.doesNotMatch(actions, /<(?:script|image|foreignObject)\b/i);
});

test('24、32、48、64缩略档位具有真实原生尺寸、双底色与逐级不同路径', () => {
  const roots = [...thumbnails.matchAll(/<g id="thumbnail-(24|32|48|64)" data-thumbnail-size="(\d+)"/g)];
  assert.deepEqual(roots.map((match) => match[2]), ['24', '32', '48', '64']);
  const chunks = roots.map((match, index) => thumbnails.slice(match.index, index + 1 < roots.length ? roots[index + 1].index : thumbnails.indexOf('<g id="footer"')));
  for (const [index, chunk] of chunks.entries()) {
    const size = roots[index][2];
    assert.equal((chunk.match(new RegExp(`data-native-size="${size}"`, 'g')) || []).length, 2, '浅底与深底各有原生图标');
    assert.equal((chunk.match(new RegExp(`width="${size}" height="${size}"`, 'g')) || []).length, 2);
    assert.match(chunk, /fill="#344A52"/, '包含深底检查');
    for (const feature of ['highlights', 'twin-sprout', 'ears']) assert.match(chunk, new RegExp(`data-feature-check="${feature}"`));
    assert.match(chunk, /width="192" height="192"/, '包含统一放大检查');
  }
  const symbols = [...thumbnails.matchAll(/<symbol id="thumb-(64|48|32|24)"[^>]*data-thumbnail-symbol="(\d+)"[^>]*data-detail-level="([^"]+)"/g)];
  assert.deepEqual(symbols.map((match) => match[2]), ['64', '48', '32', '24']);
  assert.deepEqual(symbols.map((match) => match[3]), ['full', 'medium', 'simple', 'minimal']);
  const symbolChunks = symbols.map((match, index) => thumbnails.slice(match.index, index + 1 < symbols.length ? symbols[index + 1].index : thumbnails.indexOf('</defs>')));
  const signatures = [];
  for (const chunk of symbolChunks) {
    assert.match(chunk, /data-layer="ears"/);
    assert.match(chunk, /data-layer="body"/);
    assert.equal((chunk.match(/data-highlight="round"/g) || []).length, 2);
    assert.equal((chunk.match(/data-highlight="comma"/g) || []).length, 2);
    assert.equal((chunk.match(/data-bud="/g) || []).length, 2);
    signatures.push(pathData(chunk).join('|'));
  }
  assert.equal(new Set(signatures).size, 4, '四档必须采用不同的细节/高光/双芽路径');
});

test('共享规范以真实图例覆盖双生纹、双高光、线宽、配色、光影和缩略规则', () => {
  for (const id of ['spec-twin-sprout', 'spec-eye-highlights', 'spec-line-width', 'spec-palette', 'spec-lighting', 'spec-thumbnails']) assert.match(spec, new RegExp(`id="${id}" data-legend=`));
  const pair = spec.match(/<g data-example="correct-pair"[\s\S]*?<\/g>/)[0];
  assert.equal((pair.match(/data-bud="/g) || []).length, 2);
  assert.match(pair, /data-part="shared-stem"/);
  assert.match(spec, /data-example="incorrect-single"/);
  const eyes = spec.slice(spec.indexOf('data-example="correct-round-comma"'), spec.indexOf('data-example="incorrect-single-highlight"'));
  assert.equal((eyes.match(/data-eye="/g) || []).length, 2);
  assert.equal((eyes.match(/data-highlight="round"/g) || []).length, 2);
  assert.equal((eyes.match(/data-highlight="comma"/g) || []).length, 2);
  assert.deepEqual([...spec.matchAll(/data-line-width="([^"]+)"/g)].map((match) => match[1]), ['4.5', '3', '2.5']);
  for (const color of ['#DDF7EA', '#B9E9D2', '#55B698', '#8BCBB5', '#B8A9D6', '#81739F', '#344A52', '#6E6388']) assert.ok(spec.includes(color), `规范缺少 ${color}`);
  assert.match(spec, /data-layer="lighting"/);
  assert.match(spec, /data-layer="shadow"/);
  assert.match(spec, /stroke="#FFFFFF"/);
  const sizes = [...spec.matchAll(/<g data-spec-size="(64|48|32|24)" data-detail="([^"]+)"/g)];
  assert.deepEqual(sizes.map((match) => match[1]), ['64', '48', '32', '24']);
  assert.deepEqual(sizes.map((match) => match[2]), ['full', 'medium', 'simple', 'minimal']);
  for (const size of ['64', '48', '32', '24']) assert.match(spec, new RegExp(`<symbol id="spec-icon-${size}"`));
  assert.match(spec, /叶耳负形 → 双生纹 → 双高光/);
});

test('HTML和SVG仅使用本地资源，预览完整引用四份交付源稿', () => {
  const references = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(references.sort(), ['../shared/ip-visual-spec.svg', './expressions.svg', './skill-actions.svg', './thumbnail-readability.svg']);
  const designRoot = path.resolve(here, '..');
  for (const reference of references) {
    assert.doesNotMatch(reference, /^(?:[a-z]+:|\/\/|\/|#)/i);
    const resolved = path.resolve(here, reference);
    assert.ok(resolved.startsWith(designRoot + path.sep), '资源不得越出 design/pet-ip');
    assert.ok(fs.existsSync(resolved), `本地资源存在：${reference}`);
    assert.equal(path.extname(resolved), '.svg');
  }
  assert.doesNotMatch(html, /<(?:script|iframe|object|embed|link)\b/i);
  assert.doesNotMatch(html, /@import|url\s*\(|https?:\/\//i);
  for (const source of svgSources) {
    const refs = [...source.matchAll(/\b(?:href|src)="([^"]+)"/g)].map((match) => match[1]);
    assert.ok(refs.every((reference) => /^#[A-Za-z0-9_-]+$/.test(reference)), 'SVG 仅允许内部片段引用');
    for (const url of source.matchAll(/url\(([^)]+)\)/g)) assert.match(url[1], /^#[A-Za-z0-9_-]+$/);
    assert.doesNotMatch(source, /<(?:image|foreignObject|script|circle|ellipse|rect|polygon|polyline)\b/i);
    assert.doesNotMatch(source, /APPEND-|<!-- (?:EXPRESSIONS|ACTIONS|THUMBNAILS|SPEC_SECTIONS) -->/);
    const ids = [...source.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(new Set(ids).size, ids.length, '单个 SVG 内 ID 不得重复');
  }
});

test('PNG为真实浏览器汇总导出而非占位文件', () => {
  const png = fs.readFileSync(path.join(here, 'application-preview.png'));
  assert.ok(png.length > 100_000, '汇总 PNG 应包含完整设计画面');
  assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG');
  assert.equal(png.readUInt32BE(16), 1600, '离线汇总宽度为1600');
  assert.ok(png.readUInt32BE(20) >= 4500, '离线汇总应容纳四部分完整画面');
});

test('应用说明记录表情动作决策、缩略规则、原创边界和工作名状态', () => {
  for (const name of ['安然微笑', '发现惊喜', '共鸣开心', '好奇倾听', '温柔鼓励', '放松小憩']) assert.ok(notes.includes(name));
  for (const id of ['idle-inhale', 'idle-float', 'idle-exhale', 'gaze-two', 'gaze-three', 'gaze-four']) assert.ok(notes.includes(id));
  assert.match(notes, /原创符号「双芽括域」/);
  assert.match(notes, /不实现游戏逻辑/);
  assert.match(notes, /32px.*推荐/);
  assert.match(notes, /「蒲瞳」为工作名，未做正式商标清查/);
  assert.match(notes, /未嵌入外部图片、Emoji、字体角色、网络字体或素材库拼贴/);
  assert.match(notes, /旧工作名「芽眼兽」及相近「芽眼」命名不得回用/);
  assert.doesNotMatch(notes, /待执行：硬性 Node 测试/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (name) => fs.readFileSync(path.join(here, name), 'utf8');
const silhouette = read('silhouette-explorations.svg');
const turnaround = read('turnaround.svg');
const features = read('feature-construction.svg');
const html = read('foundation-preview.html');
const notes = read('foundation-notes.md');
const masters = [silhouette, turnaround, features];
const pathData = (source) => [...source.matchAll(/\bd="([^"]+)"/g)].map((match) => match[1]);
const silhouetteRoots = [...silhouette.matchAll(/<g id="silhouette-(\d{2})"/g)];
const silhouetteChunks = silhouetteRoots.map((match, index) => {
  const end = index + 1 < silhouetteRoots.length
    ? silhouetteRoots[index + 1].index
    : silhouette.indexOf('<g id="captions"');
  return silhouette.slice(match.index, end);
});
const bodyPaths = silhouetteChunks.map((chunk) => {
  const match = chunk.match(/<path[^>]*data-part="body"[^>]*d="([^"]+)"/);
  assert.ok(match, '每款剪影必须有独立身体路径');
  return match[1];
});
const earSignatures = silhouetteChunks.map((chunk) => {
  const ears = [...chunk.matchAll(/data-part="ear-(?:left|right|rear|front)"[^>]*d="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(ears.length >= 2, '每款剪影必须有两只独立叶耳');
  return ears.join('|');
});

test('六款剪影均有独立有机路径，身体、双耳和整组数据确实不同', () => {
  assert.equal(silhouetteRoots.length, 6);
  assert.deepEqual(silhouetteRoots.map((match) => match[1]), ['01', '02', '03', '04', '05', '06']);
  assert.equal(new Set(bodyPaths).size, 6, '六个豆形身体不得复用同一路径');
  assert.equal(new Set(earSignatures).size, 6, '六组叶片双耳不得复用同一路径');
  const wholePaths = silhouetteChunks.map((chunk) => pathData(chunk).join('|'));
  assert.equal(new Set(wholePaths).size, 6, '六组完整剪影路径必须不同');
  for (const [index, chunk] of silhouetteChunks.entries()) {
    const paths = pathData(chunk);
    assert.ok(paths.length >= 5, `草案 ${index + 1} 至少包含身体、双耳和双脚五条路径`);
    assert.ok(paths.filter((data) => /[Cc]/.test(data)).length >= 5, `草案 ${index + 1} 的各部位使用有机三次曲线`);
    assert.match(chunk, /data-part="hover-feet"/);
    assert.doesNotMatch(chunk, /<(?:image|text|circle|ellipse|rect|polygon)\b/);
    assert.doesNotMatch(chunk, /fill="(?!#111318)[^"]+"/);
  }
  assert.match(silhouette, /\.silhouette\{fill:#111318;stroke:none\}/);
  assert.equal((silhouette.match(/data-selected="true"/g) || []).length, 1);
  assert.match(silhouette, /id="silhouette-02"[^>]*data-selected="true"/);
});

test('三视图及各自身体、叶耳、尾芽、漂浮脚和光影分组完整', () => {
  for (const view of ['front', 'side', 'back']) {
    assert.match(turnaround, new RegExp(`<g id="view-${view}" data-view="${view}"`));
    for (const layer of ['ears', 'tail', 'hover-feet', 'body', 'lighting', 'floating-pose']) {
      assert.match(turnaround, new RegExp(`id="${view}-[a-z-]+" data-layer="${layer}"`), `${view} 缺少 ${layer}`);
    }
  }
  assert.match(turnaround, /id="front-face" data-layer="facial-features"/);
  assert.match(turnaround, /id="side-face" data-layer="facial-features"/);
  const frontBody = turnaround.match(/id="front-body"[\s\S]*?data-part="body-shell" d="([^"]+)"/);
  const backBody = turnaround.match(/id="back-body"[\s\S]*?data-part="body-shell" d="([^"]+)"/);
  assert.ok(frontBody && backBody);
  assert.equal(frontBody[1], backBody[1], '正背视图必须共享同一身体主轮廓');
  assert.match(turnaround, /class="guide"[^>]*d="M55 711H505M555 711H1005M1055 711H1505"/);
});

test('双芽双生纹成对存在，每只眼均保留一圆一逗号双高光', () => {
  for (const id of ['front-twin-sprout', 'side-twin-sprout']) {
    const match = turnaround.match(new RegExp(`<g id="${id}"[\\s\\S]*?</g>`));
    assert.ok(match, `${id} 分组存在`);
    assert.equal((match[0].match(/data-bud="/g) || []).length, 2);
    assert.match(match[0], /data-pair="two-buds"/);
  }
  for (const id of ['construction-twin-sprout', 'twin-sprout-pair']) {
    const match = features.match(new RegExp(`<g id="${id}"[\\s\\S]*?</g>`));
    assert.ok(match, `${id} 分组存在`);
    assert.equal((match[0].match(/data-bud="/g) || []).length, 2);
  }
  const highlightExpectations = [
    [turnaround, 'front-eye-highlights', 2],
    [turnaround, 'side-eye-highlights', 1],
    [features, 'construction-eye-highlights', 2],
    [features, 'eye-highlight-pair', 1],
  ];
  for (const [source, id, expectedPairs] of highlightExpectations) {
    const match = source.match(new RegExp(`<g id="${id}"[\\s\\S]*?</g>`));
    assert.ok(match, `${id} 分组存在`);
    assert.match(match[0], /data-feature="round-comma-highlights"/);
    assert.equal((match[0].match(/data-highlight="round"/g) || []).length, expectedPairs);
    assert.equal((match[0].match(/data-highlight="comma"/g) || []).length, expectedPairs);
  }
  for (const feature of ['brows', 'eyes', 'nose-mouth', 'cheeks']) {
    assert.match(features, new RegExp(`data-feature="${feature}"`));
  }
});

test('母版使用手工曲线、明确分层、统一线宽、薄荷绿雾紫配色与光影', () => {
  masters.forEach((source, index) => {
    assert.ok((source.match(/<path\b/g) || []).length >= 30, `SVG ${index + 1} 有足够独立路径`);
    assert.ok((source.match(/<g\b/g) || []).length >= 15, `SVG ${index + 1} 有明确分组`);
    assert.match(source, /[Cc]/, '包含有机三次曲线路径');
    assert.match(source, /<linearGradient\b/);
    assert.doesNotMatch(source, /<(?:circle|ellipse|rect|polygon|polyline)\b/, '不使用默认几何形充当角色');
    assert.doesNotMatch(source, /<(?:image|foreignObject|script)\b/i);
    assert.doesNotMatch(source, /APPEND-/);
    const ids = [...source.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(new Set(ids).size, ids.length, '单个 SVG 内分组 ID 不得重复');
  });
  for (const source of [turnaround, features]) {
    for (const color of ['#B9E9D2', '#B8A9D6', '#344A52', '#DDF7EA', '#81739F']) {
      assert.ok(source.includes(color), `缺少规范色 ${color}`);
    }
    assert.match(source, /\.outline\{stroke:#344A52;stroke-width:4\.5/);
    assert.match(source, /data-layer="lighting"/);
    assert.match(source, /stroke="#FFFFFF"/);
  }
});

test('HTML 完全离线且只引用本目录真实存在的 SVG 资源', () => {
  const references = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(references.sort(), ['./feature-construction.svg', './silhouette-explorations.svg', './turnaround.svg']);
  for (const reference of references) {
    assert.doesNotMatch(reference, /^(?:[a-z]+:|\/\/|\/|#)/i, '禁止网络、data、绝对路径或锚点资源');
    const resolved = path.resolve(here, reference);
    assert.ok(resolved.startsWith(here + path.sep), '资源不得越出本目录');
    assert.ok(fs.existsSync(resolved), `本地资源存在：${reference}`);
    assert.equal(path.extname(resolved), '.svg');
  }
  assert.doesNotMatch(html, /<(?:script|iframe|object|embed|link)\b/i);
  assert.doesNotMatch(html, /@import|url\s*\(|https?:\/\//i);
  assert.doesNotMatch(html, /APPEND-/);
});

test('SVG 不加载外部资源，PNG 为真实导出的有效图像文件', () => {
  for (const source of masters) {
    const references = [...source.matchAll(/\b(?:href|src)="([^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual(references, []);
    for (const url of source.matchAll(/url\(([^)]+)\)/g)) {
      assert.match(url[1], /^#[A-Za-z0-9_-]+$/);
    }
  }
  const png = fs.readFileSync(path.join(here, 'foundation-preview.png'));
  assert.ok(png.length > 50_000, 'PNG 应包含真实汇总画面而非空图');
  assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG');
  assert.equal(png.readUInt32BE(16), 1440, '汇总预览宽度应为 1440');
  assert.ok(png.readUInt32BE(20) >= 3000, '汇总预览应完整容纳三部分画面');
});

test('设计记录包含全部取舍、原创边界与工作名风险提示', () => {
  for (const name of ['垂叶', '展叶', '立叶', '回澜', '抱叶', '倾听']) {
    assert.ok(notes.includes(name));
  }
  assert.match(notes, /后续卡片不得另行换成其他耳势、身体比例或脚部造型/);
  assert.match(notes, /「蒲瞳」为工作名，未做正式商标清查/);
  assert.match(notes, /没有嵌入外部图片、网络字体、Emoji、字体角色或素材库拼贴/);
  assert.match(notes, /旧工作名「芽眼兽」及相近「芽眼」命名不得回用/);
});


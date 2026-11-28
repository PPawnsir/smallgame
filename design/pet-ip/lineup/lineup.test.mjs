import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const svg = fs.readFileSync(path.join(here, 'three-pets-lineup.svg'), 'utf8');
const html = fs.readFileSync(path.join(here, 'preview.html'), 'utf8');
const notes = fs.readFileSync(path.join(here, '../tuan-yi-zai/design-notes.md'), 'utf8');
const masters = {
  'pu-tong': fs.readFileSync(path.join(here, '../pu-tong/turnaround.svg'), 'utf8'),
  'dou-hao-wei': fs.readFileSync(path.join(here, '../dou-hao-wei/turnaround.svg'), 'utf8'),
  'tuan-yi-zai': fs.readFileSync(path.join(here, '../tuan-yi-zai/turnaround.svg'), 'utf8'),
};
const masterGroup = (id) => svg.match(new RegExp(`<g id="${id}"[\\s\\S]*?(?:<g id="(?:dou-hao-wei|tuan-yi-zai)-front-master"|</defs>)`))[0];
const assertWellFormed = (source) => {
  const stack = [];
  for (const match of source.matchAll(/<(\/?)([A-Za-z][\w:-]*)([^>]*)>/g)) {
    if (match[1]) assert.equal(stack.pop(), match[2]);
    else if (!match[3].trimEnd().endsWith('/')) stack.push(match[2]);
  }
  assert.deepEqual(stack, []);
};

test('三角色引用三个最终正面母版且本地来源真实存在', () => {
  const expected = { 'pu-tong': ['#pu-tong-front-master', 'translate(280 420.8) scale(.8)'], 'dou-hao-wei': ['#dou-hao-wei-front-master', 'translate(640 447.2) scale(.8)'], 'tuan-yi-zai': ['#tuan-yi-zai-front-master', 'translate(1080 492.8) scale(.8)'] };
  for (const [name, [ref, transform]] of Object.entries(expected)) {
    const use = svg.match(new RegExp(`<use id="pet-${name}"[^>]+>`))[0];
    assert.match(use, new RegExp(`href="${ref}"`));
    assert.ok(use.includes(`transform="${transform}"`));
    const source = svg.match(new RegExp(`<g id="${name}-front-master" data-master-source="([^"]+)"`))[1];
    assert.equal(source, `../${name}/turnaround.svg#view-front`);
    const [file, fragment] = source.split('#');
    assert.ok(fs.existsSync(path.resolve(here, file)));
    assert.match(masters[name], new RegExp(`id="${fragment}" data-view="front"`));
  }
});

test('统一0.8倍、最低点基线、地面和50单位标尺完整', () => {
  assert.match(svg, /id="characters" data-uniform-scale="0.8" data-baseline-y="780"/);
  assert.match(svg, /id="proportion-ruler" data-ruler-unit="50" data-scale="0.8" data-baseline-y="780"/);
  assert.match(svg, /id="ground-plane" data-ground-y="805"/);
  assert.match(svg, /50u = 40px/);
  for (const [name, height, width, baseline] of [['pu-tong', 421, 234, 449], ['dou-hao-wei', 360, 378, 416], ['tuan-yi-zai', 277, 306, 359]]) {
    const use = svg.match(new RegExp(`<use id="pet-${name}"[^>]+>`))[0];
    assert.match(use, new RegExp(`data-height-units="${height}"`));
    assert.match(use, new RegExp(`data-width-units="${width}"`));
    assert.match(use, new RegExp(`data-baseline-local="${baseline}"`));
    const tx = name === 'pu-tong' ? 280 : name === 'dou-hao-wei' ? 640 : 1080;
    const ty = 780 - baseline * .8;
    assert.ok(Math.abs(Number(transformY(use)) - ty) < 1e-9);
    assert.ok(Number.isFinite(tx));
  }
  assert.match(svg, /M100 420V780M90 780H150M100 420H130/);
});
function transformY(use) { return use.match(/translate\([\d.]+ ([\d.]+)\)/)[1]; }

test('身体、双生纹和眼部高光路径逐项等于各自母版', () => {
  const twinAttributes = { 'pu-tong': 'data-bud', 'dou-hao-wei': 'data-waymark', 'tuan-yi-zai': 'data-mark' };
  for (const name of Object.keys(masters)) {
    const originalFront = masters[name].match(/<g id="view-front"[\s\S]*?<g id="view-side"/)[0];
    const copy = masterGroup(`${name}-front-master`);
    const body = originalFront.match(/data-part="body-shell" d="([^"]+)"/)[1];
    assert.ok(copy.includes(`data-part="body-shell" d="${body}"`), `${name} 身体路径被改写`);
    const attr = twinAttributes[name];
    const originalMarks = [...originalFront.matchAll(new RegExp(`${attr}="[^"]+" d="([^"]+)"`, 'g'))].map((m) => m[1]);
    const copiedMarks = [...copy.matchAll(new RegExp(`${attr}="[^"]+" d="([^"]+)"`, 'g'))].map((m) => m[1]);
    assert.equal(originalMarks.length, 2);
    assert.deepEqual(copiedMarks, originalMarks, `${name} 双生纹被改写`);
    const originalHighlights = [...originalFront.matchAll(/data-highlight="(?:round|comma)" d="([^"]+)"/g)].map((m) => m[1]);
    for (const d of originalHighlights) assert.ok(copy.includes(`d="${d}"`), `${name} 高光路径被改写`);
  }
});
test('三宠剪影、配色和双生纹位置均清楚区分', () => {
  assert.match(svg, /data-pair="two-buds" data-location="forehead"/);
  assert.match(svg, /data-pair="curved-shuttles" data-location="flanks"/);
  assert.match(svg, /data-pair="wing-drops" data-location="wing-roots"/);
  for (const color of ['#B9E9D2', '#B8A9D6', '#F4C66D', '#80533F', '#F47F67', '#79CDE8']) assert.ok(svg.includes(color));
  const bodies = Object.keys(masters).map((name) => masterGroup(`${name}-front-master`).match(/data-part="body-shell" d="([^"]+)"/)[1]);
  assert.equal(new Set(bodies).size, 3);
  assert.match(svg, /高:宽 = 1\.80/);
  assert.match(svg, /高:宽 = 0\.95/);
  assert.match(svg, /高:宽 = 0\.91/);
});

test('同框SVG手工分层、XML闭合、无外链图片或默认几何占位', () => {
  assertWellFormed(svg);
  assert.ok((svg.match(/<path\b/g) || []).length > 90);
  assert.ok((svg.match(/<g\b/g) || []).length > 30);
  assert.doesNotMatch(svg, /<(?:image|foreignObject|script|circle|ellipse|rect|polygon|polyline)\b/i);
  assert.doesNotMatch(svg, /APPEND-|<!-- (?:MASTERS|BODY) -->/);
  const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  const refs = [...svg.matchAll(/\b(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.every((ref) => /^#[A-Za-z0-9_-]+$/.test(ref)));
  for (const url of svg.matchAll(/url\(([^)]+)\)/g)) assert.match(url[1], /^#[A-Za-z0-9_-]+$/);
});

test('离线HTML与真实PNG完整且设计记录说明母版复用边界', () => {
  const refs = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(refs, ['./three-pets-lineup.svg']);
  assert.ok(fs.existsSync(path.resolve(here, refs[0])));
  assert.doesNotMatch(html, /<(?:script|iframe|object|embed|link)\b/i);
  assert.doesNotMatch(html, /@import|url\s*\(|https?:\/\//i);
  assert.match(html, /前两宠仅复制既有 SVG 路径/);
  assert.match(html, /未做正式商标清查/);
  const png = fs.readFileSync(path.join(here, 'preview.png'));
  assert.ok(png.length > 80_000);
  assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG');
  assert.equal(png.readUInt32BE(16), 1600);
  assert.ok(png.readUInt32BE(20) >= 1200);
  assert.match(notes, /0\.8×/);
  assert.match(notes, /未修改前两宠母版/);
  assert.match(notes, /lineup\/preview\.png/);
  assert.match(notes, /read_image/);
});

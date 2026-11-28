import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const read = (name) => readFileSync(path.join(root, name), 'utf8');
const html = read('game-table-prototype.html');
const companion = read('putong-companion.svg');
const tokens = JSON.parse(read('design-tokens.json'));
const dataText = html.match(/<script id="prototype-data" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
assert.ok(dataText, 'prototype manifest must exist');
const manifest = JSON.parse(dataText);

function pathData(source, part) {
  return source.match(new RegExp(`<path[^>]*data-part="${part}"[^>]*d="([^"]+)"`))?.[1];
}

test('完全离线：所有引用均为已存在的本地文件或有效 SVG 锚点', () => {
  const references = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(references.length >= 10, 'local image and inline SVG use references should be present');
  assert.ok(references.includes('./putong-companion.svg'));
  assert.ok(references.includes('#icon-twin'));
  for (const reference of references) {
    if (reference.includes('${')) continue; // Runtime SVG templates are checked through their concrete symbols below.
    assert.doesNotMatch(reference, /^(?:https?:)?\/\//i, `external resource: ${reference}`);
    if (reference.startsWith('#')) {
      assert.ok(html.includes(`id="${reference.slice(1)}"`), `missing SVG anchor ${reference}`);
    } else {
      const absolute = path.resolve(root, reference);
      assert.ok(statSync(absolute).isFile(), `missing local resource ${reference}`);
    }
  }
  for (const dynamicIcon of ['icon-check', 'icon-lock', 'icon-twin', 'icon-star']) {
    assert.ok(html.includes(`id="${dynamicIcon}"`), `missing runtime SVG symbol ${dynamicIcon}`);
  }
  assert.doesNotMatch(html, /<script[^>]+src=|<link\s|<iframe\s/i);
  assert.ok(html.includes('src="./putong-companion.svg"'));
});

test('三场景包含 L4 正式局面、L10 三十卡与同主题选关弹层', () => {
  assert.deepEqual(Object.keys(manifest.scenes), ['l4', 'l10', 'dialog']);
  assert.deepEqual(
    [manifest.scenes.l4.rows, manifest.scenes.l4.columns, manifest.scenes.l4.count],
    [3, 4, 12],
  );
  assert.deepEqual(
    [manifest.scenes.l10.rows, manifest.scenes.l10.columns, manifest.scenes.l10.count],
    [6, 5, 30],
  );
  assert.equal(manifest.scenes.dialog.count, 20);
  for (const scene of Object.values(manifest.scenes)) {
    assert.equal(scene.rows * scene.columns, scene.count);
    const faces = { ...scene.matched, ...scene.open };
    for (const [index, fruit] of Object.entries(faces)) {
      assert.ok(Number(index) >= 0 && Number(index) < scene.count);
      assert.ok(html.includes(`id="fruit-${fruit}"`), `missing fruit ${fruit}`);
    }
    const matched = Object.values(scene.matched);
    assert.equal(matched.length % 2, 0);
    for (const fruit of new Set(matched)) {
      assert.equal(matched.filter((item) => item === fruit).length, 2, 'matched fruit must form a pair');
    }
  }
  assert.match(html, /id="scene-l4" data-scene="l4"/);
  assert.match(html, /id="scene-l10" data-scene="l10"/);
  assert.match(html, /id="scene-dialog" data-scene="dialog"/);
  assert.match(html, /role="dialog" aria-modal="true"/);
  assert.match(html, /for \(let index = 0; index < config\.count; index \+= 1\)/);
});

test('选关数据恰好 10 关，保留解锁、当前关、最佳成绩与完整页脚', () => {
  assert.equal(manifest.levels.length, 10);
  assert.deepEqual(manifest.levels.map((level) => level.level), [1,2,3,4,5,6,7,8,9,10]);
  for (const level of manifest.levels) {
    assert.ok(level.name && level.record && level.best);
    assert.ok(Number.isInteger(level.pairs) && level.pairs >= 2 && level.pairs <= 15);
    assert.ok(Number.isInteger(level.seconds) && level.seconds > 0);
    assert.equal(typeof level.unlocked, 'boolean');
  }
  assert.equal(manifest.levels.filter((level) => level.unlocked).length, 6);
  assert.match(html, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(html, /grid-template-rows:repeat\(5,minmax\(44px,1fr\)\)/);
  assert.match(html, /通关后唤醒下一座浮岛/);
  assert.match(html, /aria-label="关闭选关弹层"/);
});

test('蒲瞳来自正面母版且保留可编辑分层、双生纹和双高光', () => {
  const master = readFileSync(path.resolve(root, '../pet-ip/pu-tong/turnaround.svg'), 'utf8');
  for (const part of ['body-shell', 'ear-left', 'ear-right', 'eye-left', 'eye-right']) {
    assert.ok(pathData(companion, part), `missing companion part ${part}`);
    assert.equal(pathData(companion, part), pathData(master, part), `${part} must reuse the master path`);
  }
  for (const layer of ['companion-ears','companion-body','companion-face','companion-twin-sprout','companion-eye-highlights']) {
    assert.ok(companion.includes(`id="${layer}"`), `missing editable layer ${layer}`);
  }
  assert.equal((companion.match(/data-highlight="round"/g) || []).length, 2);
  assert.equal((companion.match(/data-highlight="comma"/g) || []).length, 2);
  assert.match(companion, /data-pair="two-buds"/);
  assert.doesNotMatch(companion, /<image\s|(?:href|src)="https?:/i);
});

test('design tokens 可消费，且与单屏、色彩和最小尺寸实现一致', () => {
  for (const [name, value] of Object.entries(tokens.color)) {
    assert.match(value, /^#[0-9A-F]{6}$/i, `${name} must be a six-digit hex color`);
    assert.ok(html.includes(value), `HTML must consume token color ${name}`);
  }
  assert.equal(tokens.size.minTappable, 44);
  assert.equal(tokens.size.minCard, 44);
  assert.ok(tokens.size.petCompact >= 48 && tokens.size.petRegular <= 64);
  assert.equal(tokens.layout.maxCards, 30);
  assert.equal(tokens.layout.columnsMax, 5);
  assert.equal(tokens.layout.rowsMax, 6);
  assert.equal(tokens.layout.levelCount, 10);
  assert.equal(tokens.layout.levelColumns, 2);
  assert.ok(html.includes(`--grid-gap:${tokens.layout.cardGapDense}px`));
  const aspectRatio = String(tokens.layout.cardAspectRegular);
  assert.ok(html.includes(`aspect-ratio:${aspectRatio}`) || html.includes(`aspect-ratio:${aspectRatio.replace(/^0/, '')}`));
  assert.ok(html.includes(`height:${tokens.layout.cardHeightDense}px;aspect-ratio:auto`));
  assert.ok(html.includes(`width:${tokens.size.petCompact}px;height:${tokens.size.petCompact}px`));
  assert.match(tokens.meta.visualAuthority, /最终视觉与交互主基准/);
  assert.match(tokens.meta.legacyBoardReuse, /不得回退/);
});

test('PNG 为真实大尺寸 Chrome 预览文件，结构完整且非空', () => {
  const png = readFileSync(path.join(root, 'game-table-prototype.png'));
  const signature = Buffer.from([137,80,78,71,13,10,26,10]);
  assert.ok(png.length > 100_000, 'preview should contain rich rendered pixels');
  assert.ok(png.subarray(0, 8).equals(signature), 'invalid PNG signature');
  assert.equal(png.readUInt32BE(8), 13, 'IHDR length');
  assert.equal(png.subarray(12, 16).toString('ascii'), 'IHDR');
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  assert.ok(width >= 1400 && height >= 1000, `unexpected preview dimensions ${width}x${height}`);
  assert.ok(png.includes(Buffer.from('IDAT')), 'missing image data');
  assert.equal(png.subarray(-8, -4).toString('ascii'), 'IEND');
  assert.ok(statSync(path.join(root, 'game-table-prototype.png')).mtimeMs >= statSync(path.join(root, 'game-table-prototype.html')).mtimeMs, 'PNG must be rendered after the latest HTML edit');
});

test('设计说明记录信息层级、响应式、实施边界、视觉优先级与未验证项', () => {
  const notes = read('design-notes.md');
  for (const heading of ['信息层级', '三场景', '响应式', '与旧版差异', '实施边界', '未验证']) {
    assert.ok(notes.includes(heading), `missing notes section ${heading}`);
  }
  assert.match(notes, /最终视觉与交互主基准/);
  assert.match(notes, /深绿桌框/);
  assert.match(notes, /微信开发者工具/);
});

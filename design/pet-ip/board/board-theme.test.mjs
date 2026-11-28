import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (name) => fs.readFileSync(path.join(here, name), 'utf8');
const master = read('memory-island-table.svg');
const states = read('state-variations.svg');
const html = read('preview.html');
const notes = read('design-notes.md');
const forbiddenElement = /<(?:image|foreignObject|script|circle|ellipse|rect|polygon|polyline|line)\b/i;
const luminance = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const channel = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
};
const rectOf = (attr) => attr.split(/\s+/).map(Number);

function decodePngPixels(buffer) {
  const w = buffer.readUInt32BE(16);
  const h = buffer.readUInt32BE(20);
  const colorType = buffer[25];
  let p = 8;
  const idat = [];
  while (p < buffer.length) {
    const len = buffer.readUInt32BE(p);
    const type = buffer.toString('ascii', p + 4, p + 8);
    if (type === 'IDAT') idat.push(buffer.subarray(p + 8, p + 8 + len));
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = colorType === 6 ? 4 : 3;
  const stride = w * bpp;
  const line = Buffer.alloc(stride);
  const prev = Buffer.alloc(stride);
  const rows = [];
  for (let y = 0; y < h; y++) {
    const off = y * (stride + 1);
    const filter = raw[off];
    const cur = raw.subarray(off + 1, off + 1 + stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? line[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      let v = cur[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const pd = a + b - c;
        const pa = Math.abs(pd - a);
        const pb = Math.abs(pd - b);
        const pc = Math.abs(pd - c);
        v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
      }
      line[x] = v & 255;
    }
    rows.push(Buffer.from(line));
    prev.set(line);
  }
  return { width: w, height: h, rows };
}

test('母版为手工分层SVG：分层分组、色板、线宽与有机曲线', () => {
  for (const id of ['base-layer', 'center-safe-area', 'edge-decor', 'layout-guide', 'palette-reference', 'palette-reference', 'footer']) assert.match(master, new RegExp(`id="${id}"`));
  assert.equal(master.match(/id="palette-reference"/g).length, 1);
  for (const layer of ['base', 'center-safe-area', 'edge-decor', 'layout-guide', 'palette-reference']) assert.match(master, new RegExp(`data-layer="${layer}"`));
  assert.match(master, /data-cloth-rect="0 200 900 1600"/);
  for (const color of ['#FAF7FF', '#F1F5FF', '#ECF8F3', '#DDF7EA', '#B9E9D2', '#55B698', '#8BCBB5', '#B8A9D6', '#81739F', '#344A52', '#6E6388']) assert.ok(master.includes(color), `母版色板缺少 ${color}`);
  for (const width of ['4.5', '2.5']) assert.ok(master.includes(`stroke-width:${width}`) || master.includes(`stroke-width="${width}"`), `线宽 ${width} 缺失`);
  const paths = [...master.matchAll(/\bd="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(paths.filter((d) => /[Cc]/.test(d)).length >= 12, '主形状必须为有机曲线而非默认几何形');
  assert.ok(paths.length >= 25);
  const ids = [...master.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, '母版内 ID 不得重复');
  const refs = [...master.matchAll(/\b(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.every((r) => /^#[A-Za-z0-9_-]+$/.test(r)), '母版仅允许内部片段引用');
  for (const url of master.matchAll(/url\(([^)]+)\)/g)) assert.match(url[1], /^#[A-Za-z0-9_-]+$/);
  assert.doesNotMatch(master, forbiddenElement);
  assert.doesNotMatch(master, /data:image/i);
  const extRefs = [...master.matchAll(/\b(?:href|src)="([^"]+)"/g)].map((m) => m[1]).filter((r) => !r.startsWith('#'));
  assert.deepEqual(extRefs, [], '母版不得引用任何外部资源');
});

test('双生纹永远成对：左右芽数量相等且成对符号足量', () => {
  const masterLeft = (master.match(/data-bud="left"/g) || []).length;
  const masterRight = (master.match(/data-bud="right"/g) || []).length;
  assert.ok(masterLeft >= 1 && masterLeft === masterRight, '母版左右芽必须成对');
  assert.ok((master.match(/data-pair="two-buds"/g) || []).length >= 8, '母版至少 8 处成对双生纹（含定义）');
  const twin = master.match(/<g id="sym-twin"[\s\S]*?<\/g>/)[0];
  assert.equal((twin.match(/data-bud="/g) || []).length, 2);
  assert.match(twin, /data-part="shared-stem"/);
  const stateLeft = (states.match(/data-bud="left"/g) || []).length;
  assert.equal(stateLeft, (states.match(/data-bud="right"/g) || []).length);
  assert.ok((states.match(/data-pair="two-buds"/g) || []).length >= 12, '状态稿成对双生纹足量');
});

test('中央安全区低对比低细节，装饰带不侵占棋盘', () => {
  const safeAttr = master.match(/data-safe-rect="([^"]+)"/)[1];
  const [sx, sy, sw, sh] = rectOf(safeAttr);
  assert.equal(`${sx} ${sy} ${sw} ${sh}`, '70 490 760 1030');
  const center = master.match(/<g id="center-safe-area"[\s\S]*?<\/g>/)[0];
  const centerChildren = (center.match(/<(?:path|use)\b/g) || []).length;
  assert.ok(centerChildren >= 2 && centerChildren <= 6, '中央安全区保持低细节');
  for (const fill of center.matchAll(/fill="(#[0-9A-Fa-f]{6})"/g)) {
    assert.ok(Math.abs(luminance(fill[1]) - luminance('#F1F5FF')) <= 0.12, `中央洗色 ${fill[1]} 必须与桌底低对比`);
  }
  for (const opacity of center.matchAll(/opacity="([\d.]+)"/g)) assert.ok(Number(opacity[1]) <= 0.7, '中央云影必须低透明');
  const bands = master.match(/data-max-bands="([^"]+)"/)[1];
  const bandMap = Object.fromEntries(bands.split(' ').map((kv) => [kv.replace(/\d+$/, ''), Number(kv.match(/\d+$/)[0])]));
  assert.equal(bandMap.top, 270);
  assert.equal(bandMap.bottom, 260);
  assert.equal(bandMap.side, 66);
  const zones = [...master.matchAll(/<g id="zone-(top|bottom|left|right)" data-zone="[^"]+" data-zone-rect="([^"]+)"/g)];
  assert.equal(zones.length, 4);
  for (const [, zone, rectAttr] of zones) {
    const [x, y, w, h] = rectOf(rectAttr);
    if (zone === 'top') { assert.ok(y >= 200 && h <= bandMap.top && y + h <= sy, '上装饰带不得越界或侵入安全区'); }
    if (zone === 'bottom') { assert.ok(h <= bandMap.bottom && y >= sy + sh, '下装饰带不得越界或侵入安全区'); }
    if (zone === 'left') { assert.ok(w <= bandMap.side && x + w <= sx, '左装饰带不得越界或侵入安全区'); }
    if (zone === 'right') { assert.ok(w <= bandMap.side && x >= sx + sw, '右装饰带不得越界或侵入安全区'); }
  }
  const guide = master.match(/<g id="layout-guide"[^>]*>/)[0];
  assert.match(guide, /data-guide-only="true"/);
  assert.match(master, /data-guide="grid-max" data-columns="5" data-card-count="30"/);
  for (const slot of ['关卡', '倒计时', '积分']) assert.ok(master.includes(slot), `HUD 槽位 ${slot} 缺失`);
});

test('四状态同一桌布，仅前景层与边缘氛围变化', () => {
  const stateRoots = [...states.matchAll(/<g id="state-(preview|playing|won|lost)" data-state="([^"]+)"/g)];
  assert.deepEqual(stateRoots.map((m) => m[2]), ['preview', 'playing', 'won', 'lost']);
  const clothUses = [...states.matchAll(/<use href="#cloth-base" data-layer="table"[^>]*>/g)];
  assert.equal(clothUses.length, 4, '四个状态必须复用同一桌布符号');
  assert.ok(new Set(clothUses.map((m) => m[0].match(/width="(\d+)" height="(\d+)"/).slice(1).join('x'))).size === 1, '四状态桌布尺寸一致');
  const islandDome = master.match(/data-part="island-dome" d="([^"]+)"/)[1];
  const budLeft = master.match(/data-bud="left" d="([^"]+)"/)[1];
  const budRight = master.match(/data-bud="right" d="([^"]+)"/)[1];
  for (const d of [islandDome, budLeft, budRight]) assert.ok(states.includes(`d="${d}"`), '状态稿必须沿用母版岛屿与双生纹主路径');
  assert.match(states.match(/<symbol id="cloth-base"[\s\S]*?<\/symbol>/)[0], /data-part="safe-wash"/);
  const chunks = stateRoots.map((m, i) => states.slice(m.index, i + 1 < stateRoots.length ? stateRoots[i + 1].index : states.indexOf('<g id="responsive-check"')));
  const hudStates = chunks.map((chunk) => chunk.match(/data-hud-state="([^"]+)"/)[1]);
  assert.equal(new Set(hudStates).size, 4, '四状态 HUD 必须可区分');
  for (const [index, chunk] of chunks.entries()) {
    assert.match(chunk, /data-layer="cards" data-card-count="12"/);
    assert.match(chunk, /data-layer="caption"/);
    assert.ok((chunk.match(/<use href="#(?:sv-card-back|sv-card-shell)"/g) || []).length >= 10, `状态 ${index + 1} 卡片必须真实绘制`);
  }
  const won = chunks[2];
  assert.equal((won.match(/data-layer="celebration-confetti" data-zone="(top|bottom)"/g) || []).length, 2, '庆祝元素只出现在上下边缘带');
  assert.match(won, /闯关成功/);
  const lost = chunks[3];
  assert.ok((lost.match(/data-layer="dusk-mist" data-zone="(top|bottom)" data-no-card-coverage="true"/g) || []).length === 2, '失败暮色只出现在边缘带且声明不覆盖卡区');
  assert.match(lost, /蒲瞳陪你再试一次/);
  for (const [name, chunk, marker] of [['won', won, '记忆共鸣完成'], ['lost', lost, '蒲瞳陪你再试一次']]) {
    assert.match(chunk, /data-part="hud-note-plate"/, `${name} 副文案必须有白底衬板，不得被顶部装饰带浮岛描边横穿`);
    assert.ok(chunk.indexOf('data-part="hud-note-plate"') < chunk.indexOf(marker), `${name} 衬板必须画在副文案之前（下层）`);
  }
  assert.match(master, /data-guide="state-note-slot"/, '母版 HUD 槽位规范须包含状态副文案衬板槽');
  assert.doesNotMatch(states, /filter\s*=\s*"/i, '不得使用 SVG 滤镜制造失败灰暗效果');
  assert.doesNotMatch(states, /grayscale|灰蒙|变灰/i);
  assert.match(chunks[0].match(/<g data-layer="cards"[^>]*>/)[0], /data-card-state="face-down"/);
  assert.ok((chunks[1].match(/data-card-state="matched"/g) || []).length >= 2, 'playing 必须展示配对状态');
  assert.doesNotMatch(states, forbiddenElement);
  assert.doesNotMatch(states, /data:image/i);
  const stateIds = [...states.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(stateIds).size, stateIds.length, '状态稿内 ID 不得重复');
  const stateExtRefs = [...states.matchAll(/\b(?:href|src)="([^"]+)"/g)].map((m) => m[1]).filter((r) => !r.startsWith('#'));
  assert.deepEqual(stateExtRefs, [], '状态稿不得引用任何外部资源');
});

test('响应式：2～5列与30卡上限密度、窄屏裁切与缩放策略', () => {
  const grids = [...states.matchAll(/<g id="responsive-grid-(\d)" data-columns="(\d)" data-card-count="(\d+)"/g)];
  assert.deepEqual(grids.map((m) => [m[2], m[3]]), [['2', '6'], ['3', '12'], ['4', '20'], ['5', '30']]);
  const gridChunks = grids.map((m, i) => states.slice(m.index, i + 1 < grids.length ? grids[i + 1].index : states.indexOf('<g id="narrow-crop-strategy"')));
  for (const [index, chunk] of gridChunks.entries()) {
    const columns = grids[index][2];
    assert.ok((chunk.match(/<use href="#sv-mini-card-/g) || []).length === Number(grids[index][3]), `${columns} 列网格卡数必须与 data-card-count 一致`);
    assert.match(chunk, /class="guide"/, '网格必须画在虚线安全区内');
  }
  const narrow = states.match(/<g id="narrow-crop-strategy"([^>]*)>/)[1];
  assert.match(narrow, /data-viewport-width="375"/);
  assert.match(narrow, /data-viewport-height="667"/);
  assert.match(narrow, /data-scale="0.8"/);
  const narrowChunk = states.slice(states.indexOf('<g id="narrow-crop-strategy"'), states.indexOf('</g>\n  <g id="footer"'));
  assert.equal((narrowChunk.match(/data-crop-mark="(left|right)"/g) || []).length, 2, '窄屏演示必须标注左右裁切线');
  for (const keyword of ['窄屏裁切', '缩放策略', '前景优先', '防溢出']) assert.ok(states.includes(keyword), `响应式策略缺少 ${keyword}`);
  assert.ok(states.includes('装饰带最大上 270 / 下 260'), '防溢出规则必须写明装饰带上限');
  assert.ok(states.includes('列数随宽度 2→5 平滑增减，最小 2 列'));
  assert.ok(states.includes('安全区 760×1030 不被挤压，无横向溢出'));
});

test('离线HTML仅引用两份本地SVG，无脚本与网络资源', () => {
  const references = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(references.sort(), ['./memory-island-table.svg', './memory-island-table.svg', './state-variations.svg', './state-variations.svg']);
  const designRoot = path.resolve(here, '..');
  for (const reference of references) {
    assert.doesNotMatch(reference, /^(?:[a-z]+:|\/\/|\/|#)/i);
    const resolved = path.resolve(here, reference);
    assert.ok(resolved.startsWith(designRoot + path.sep), '资源不得越出 design/pet-ip');
    assert.ok(fs.existsSync(resolved), `本地资源存在：${reference}`);
  }
  assert.doesNotMatch(html, /<(?:script|iframe|object|embed|link)\b/i);
  assert.doesNotMatch(html, /@import|url\s*\(|https?:\/\//i);
  assert.match(html, /width="375" height="315"/, 'HTML 必须提供 375 宽窄屏缩放演示');
  assert.match(html, /不修改 miniprogram/);
  assert.match(html, /另立任务并复用本母版/);
});

test('PNG为真实浏览器渲染导出且画面包含主题色', () => {
  const buffer = fs.readFileSync(path.join(here, 'preview.png'));
  assert.ok(buffer.length > 100_000, '汇总 PNG 应包含完整设计画面');
  assert.equal(buffer.subarray(1, 4).toString('ascii'), 'PNG');
  assert.equal(buffer.readUInt32BE(16), 1440, '离线汇总宽度为 1440');
  assert.equal(buffer.readUInt32BE(20), 5297, '离线汇总高度与实际内容一致');
  const { rows } = decodePngPixels(buffer);
  const near = (r, g, b, t, r2, g2, b2) => Math.abs(r - r2) <= t && Math.abs(g - g2) <= t && Math.abs(b - b2) <= t;
  let nonWhite = 0;
  const buckets = { mint: 0, mist: 0, ink: 0, apple: 0, accent: 0, pear: 0, grape: 0 };
  for (const row of rows) {
    for (let x = 0; x < row.length; x += 3) {
      const r = row[x];
      const g = row[x + 1];
      const b = row[x + 2];
      if (r < 250 || g < 250 || b < 250) nonWhite++;
      if (near(r, g, b, 8, 185, 233, 210)) buckets.mint++;
      if (near(r, g, b, 8, 184, 169, 214)) buckets.mist++;
      if (near(r, g, b, 10, 52, 74, 82)) buckets.ink++;
      if (near(r, g, b, 8, 229, 160, 165)) buckets.apple++;
      if (near(r, g, b, 10, 85, 182, 152)) buckets.accent++;
      if (near(r, g, b, 8, 217, 230, 163)) buckets.pear++;
      if (near(r, g, b, 8, 169, 207, 165)) buckets.grape++;
    }
  }
  assert.ok(nonWhite > 1_000_000, `画面应有大面积实际内容（非白像素 ${nonWhite}）`);
  for (const [name, count] of Object.entries(buckets)) assert.ok(count > 500, `渲染画面缺少主题色 ${name}（${count}px）`);
  assert.ok(buckets.apple + buckets.pear + buckets.grape > 3000, '卡面水果色必须真实渲染');
  assert.ok(buckets.accent > 3000, '薄荷强调色（光环/倒计时环）必须真实渲染');
});

test('设计说明记录色板、安全区、响应式策略、原创边界与验证口径', () => {
  assert.match(notes, /记忆浮岛共鸣桌/);
  for (const color of ['#F1F5FF', '#F7FAFF', '#55B698', '#B8A9D6', '#344A52', '#E5A0A5']) assert.ok(notes.includes(color), `说明缺少色板 ${color}`);
  assert.match(notes, /760×1030/);
  assert.match(notes, /2\/3\/4\/5 列：6 \/ 12 \/ 20 \/ 30 卡/);
  assert.match(notes, /30 卡为上限密度/);
  assert.match(notes, /窄屏裁切/);
  assert.match(notes, /缩放策略/);
  assert.match(notes, /前景层/);
  assert.match(notes, /不修改 `miniprogram\/` 游戏代码/);
  assert.match(notes, /另立任务并复用本母版/);
  assert.match(notes, /不 commit、不上传/);
  assert.match(notes, /未做正式商标清查/);
  assert.match(notes, /read_image/);
  assert.match(notes, /未声明图像输入/);
  assert.match(notes, /Chrome `157\.0\.8103\.51`/);
  assert.match(notes, /1440×5297/);
  assert.match(notes, /另立任务卡：复用 `memory-island-table\.svg` 母版/);
  assert.doesNotMatch(notes, /已通过商标|已注册/);
});

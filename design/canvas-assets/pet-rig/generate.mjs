#!/usr/bin/env node
// 三宠 PetRig：只读 runtime-assets / pet-ip，确定性生成部件 SVG、RGBA 图集与离线证据。
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../../..');
const PAD = 8;
const ATLAS_WIDTH = 1024;
const PET_IDS = ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai'];
const NAMES = { 'pu-tong': '蒲瞳', 'dou-hao-wei': '逗号尾', 'tuan-yi-zai': '团翼仔' };
const FILES = {
  'pu-tong': {
    front: 'design/runtime-assets/pets/pu-tong.svg',
    action: 'design/pet-ip/pu-tong/skill-actions.svg',
    expression: 'design/pet-ip/pu-tong/expressions.svg',
    root: 'translate(88 6)',
  },
  'dou-hao-wei': {
    front: 'design/runtime-assets/pets/dou-hao-wei.svg',
    action: 'design/pet-ip/dou-hao-wei/expressions-actions.svg',
    expression: 'design/pet-ip/dou-hao-wei/expressions-actions.svg',
    root: 'translate(-3 -42) scale(1.22)',
  },
  'tuan-yi-zai': {
    front: 'design/runtime-assets/pets/tuan-yi-zai.svg',
    action: 'design/pet-ip/tuan-yi-zai/expressions-actions.svg',
    expression: 'design/pet-ip/tuan-yi-zai/expressions-actions.svg',
    root: 'translate(38 -93) scale(1.4)',
    ring: 'translate(77 39) scale(1.15)',
  },
};
const sha = (value) => createHash('sha256').update(value).digest('hex');
const readProject = (file) => readFileSync(join(ROOT, file), 'utf8');
const sources = Object.fromEntries(PET_IDS.map((id) => [id, Object.fromEntries(
  Object.entries(FILES[id]).filter(([key]) => key !== 'root' && key !== 'ring')
    .map(([key, file]) => [key, { file, text: readProject(file), sha256: sha(readProject(file)) }]),
)]));
function extractById(svg, id) {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const start = new RegExp(`<([a-zA-Z][\\w:-]*)\\b[^>]*\\bid="${escaped}"[^>]*>`).exec(svg);
  if (!start) throw new Error(`missing #${id}`);
  return extractAt(svg, start.index);
}
function extractAt(svg, index) {
  const text = svg.slice(index);
  const tags = /<(\/?)([a-zA-Z][\w:-]*)\b[^>]*?(\/?)>/g;
  const first = tags.exec(text);
  if (!first) throw new Error('invalid SVG element');
  const name = first[2];
  if (first[3]) return first[0];
  let depth = 1;
  while (true) {
    const token = tags.exec(text);
    if (!token) throw new Error(`unclosed ${name}`);
    if (token[2] !== name) continue;
    if (token[1]) depth -= 1;
    else if (!token[3]) depth += 1;
    if (depth === 0) return text.slice(0, token.index + token[0].length);
  }
}
function extractTag(svg, tag) {
  const match = new RegExp(`<${tag}\\b[^>]*>`).exec(svg);
  if (!match) throw new Error(`missing <${tag}>`);
  return extractAt(svg, match.index);
}
function extractByAttr(svg, name, value, occurrence = 0) {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<([a-zA-Z][\\w:-]*)\\b[^>]*\\b${name}="${escaped}"[^>]*>`, 'g');
  let match;
  for (let i = 0; i <= occurrence; i += 1) {
    match = re.exec(svg);
    if (!match) throw new Error(`missing [${name}=${value}] #${occurrence}`);
  }
  return extractAt(svg, match.index);
}
function inner(svg) {
  return svg.replace(/^<[^>]+>/, '').replace(/<\/[^>]+>$/, '');
}
function pathWithD(element, d) {
  return element.replace(/\bd="[^"]*"/, `d="${d}"`);
}
function splitPath(element) {
  const d = /\bd="([^"]*)"/.exec(element)?.[1] || '';
  return d.split(/(?=M)/).filter(Boolean).map((segment) => pathWithD(element, segment));
}
function group(id, markup) {
  return `<g id="${id}">${Array.isArray(markup) ? markup.join('') : markup}</g>`;
}
const use = (id) => `<use href="#${id}"/>`;
function defsBlock(id) {
  const cfg = sources[id];
  const front = cfg.front.text;
  const figureId = `${id}-figure`;
  const joy = extractByAttr(extractById(cfg.expression.text, 'expression-joy'), 'data-layer', 'facial-features');
  const expressionDefs = cfg.expression === cfg.action ? '' : inner(extractTag(cfg.expression.text, 'defs'));
  return [
    inner(extractTag(front, 'defs')),
    extractById(front, figureId),
    inner(extractTag(cfg.action.text, 'defs')),
    expressionDefs,
    group(`${id}-joy-face`, inner(joy)),
  ].join('\n');
}
function makeUnit(id, role, sourceKey, selector, markup, pivot, zIndex, transform, keyPose = false) {
  return { id, role, sourceKey, selector, markup: Array.isArray(markup) ? markup.join('') : markup, pivot: { x: pivot[0], y: pivot[1] },
    zIndex, transform, keyPose, initialOpacity: (keyPose || role === 'expression') ? 0 : 1 };
}
function puTongUnits() {
  const id = 'pu-tong';
  const front = sources[id].front.text;
  const root = FILES[id].root;
  const ears = extractById(front, 'pu-tong-ears');
  const detail = splitPath(extractByAttr(ears, 'class', 'detail'));
  const rims = [...extractById(front, 'pu-tong-ear-rims').matchAll(/<path\b[^>]*>/g)].map((m) => m[0]);
  const ear = (side, index, pivot) => [
    extractByAttr(ears, 'data-part', `ear-${side}`),
    extractByAttr(ears, 'data-part', `ear-${side}-inner`), detail[index], rims[index],
  ].join('');
  return [
    makeUnit('shadow', 'shadow', 'front', '#pu-tong-shadow', use('pu-tong-shadow'), [238, 483], 0, root),
    makeUnit('tail', 'tail', 'front', '#pu-tong-tail', use('pu-tong-tail'), [329, 337], 10, root),
    makeUnit('ear-left', 'leaf-ear', 'front', '[data-part=ear-left] + vein/rim', ear('left', 0), [225, 139], 20, root),
    makeUnit('ear-right', 'leaf-ear', 'front', '[data-part=ear-right] + vein/rim', ear('right', 1), [263, 148], 20, root),
    makeUnit('foot-left', 'foot', 'front', '[data-part=foot-left]', extractByAttr(front, 'data-part', 'foot-left'), [201, 409], 30, root),
    makeUnit('foot-right', 'foot', 'front', '[data-part=foot-right]', extractByAttr(front, 'data-part', 'foot-right'), [286, 411], 30, root),
    makeUnit('body', 'body', 'front', '#pu-tong-body + #pu-tong-lighting', [use('pu-tong-body'), use('pu-tong-lighting')], [238, 276], 40, root),
    makeUnit('head', 'head', 'front', '#pu-tong-face + #pu-tong-twin-sprout', [use('pu-tong-face'), use('pu-tong-twin-sprout')], [239, 263], 50, root),
    makeUnit('expression-joy', 'expression', 'expression', '#expression-joy facial-features + twin-sprout', [use('pu-tong-joy-face'), use('pu-tong-twin-sprout')], [239, 263], 51, root),
  ];
}
function douHaoWeiUnits() {
  const id = 'dou-hao-wei';
  const front = sources[id].front.text;
  const action = sources[id].action.text;
  const root = FILES[id].root;
  const fins = extractById(front, 'dhw-fins');
  const finDetail = splitPath(extractByAttr(fins, 'stroke', '#D8A57C'));
  const pads = splitPath([...extractById(front, 'dhw-foot-pads').matchAll(/<path\b[^>]*>/g)][0][0]);
  const fin = (side, i, pivot) => makeUnit(`fin-${side}`, 'fin', 'front', `[data-part=fin-${side}] + vein`,
    [extractByAttr(fins, 'data-part', `fin-${side}`), finDetail[i]], pivot, 20, root);
  const footSpec = [
    ['rear-left', 2, [108, 398]], ['rear-right', 3, [403, 398]],
    ['front-left', 0, [178, 447]], ['front-right', 1, [306, 447]],
  ];
  const units = [
    makeUnit('shadow', 'shadow', 'front', '#dhw-shadow + #dhw-glows', [use('dhw-shadow'), use('dhw-glows')], [241, 453], 0, root),
    makeUnit('tail', 'tail', 'front', '#dhw-tail', use('dhw-tail'), [330, 334], 10, root),
    fin('left', 0, [132, 133]), fin('right', 1, [352, 133]),
  ];
  for (const [name, padIndex, pivot] of footSpec) {
    units.push(makeUnit(`foot-${name}`, 'foot', 'front', `[data-foot=${name}] + pad`,
      [extractByAttr(front, 'data-foot', name), pads[padIndex]], pivot, 30, root));
  }
  units.push(
    makeUnit('body', 'body', 'front', '#dhw-body + #dhw-lighting + #dhw-twin-waymarks',
      [use('dhw-body'), use('dhw-lighting'), use('dhw-twin-waymarks')], [241, 229], 40, root),
    makeUnit('head', 'head', 'front', '#dhw-face', use('dhw-face'), [241, 246], 50, root),
    makeUnit('expression-joy', 'expression', 'expression', '#expression-joy [data-layer=facial-features]', use('dou-hao-wei-joy-face'), [241, 246], 51, root),
  );
  const side = extractById(action, 'side-master');
  const layer = (name) => extractByAttr(side, 'data-layer', name);
  const sideUnit = (part, role, selector, markup, pivot, z) => makeUnit(`pose-side-${part}`, role, 'action', selector, markup, [pivot[0] + 8, pivot[1]], z, 'translate(5 -42) scale(1.22)', true);
  units.push(
    sideUnit('shadow', 'shadow', '#side-master [data-layer=ground-shadow]', layer('ground-shadow'), [241, 442], 1),
    sideUnit('tail', 'tail', '#side-master [data-layer=comma-tail]', layer('comma-tail'), [139, 239], 11),
    sideUnit('fins', 'fin', '#side-master [data-layer=sensor-fins]', layer('sensor-fins'), [367, 83], 21),
    sideUnit('feet', 'foot', '#side-master quadruped-feet + foot-pads + glowing-footprints',
      [layer('glowing-footprints'), layer('quadruped-feet'), layer('foot-pads')], [250, 405], 31),
    sideUnit('body', 'body', '#side-master body-shell + lighting + twin-waymarks',
      [layer('body-shell'), layer('lighting'), extractByAttr(side, 'data-feature', 'twin-waymarks')], [252, 216], 41),
    sideUnit('head', 'head', '#action-side-face', use('action-side-face'), [414, 185], 51),
  );
  return units;
}
function tuanYiZaiUnits() {
  const id = 'tuan-yi-zai';
  const front = sources[id].front.text;
  const root = FILES[id].root;
  const wings = extractById(front, 'tyz-wings');
  const details = splitPath(extractByAttr(wings, 'class', 'detail'));
  const drops = extractById(front, 'tyz-twin-drops');
  const dropLights = splitPath(extractByAttr(drops, 'stroke', '#FFFFFF'));
  const wing = (side, i, pivot) => [
    extractByAttr(wings, 'data-part', `wing-${side}`),
    extractByAttr(wings, 'data-part', `wing-${side}-light`), details[i],
    extractByAttr(drops, 'data-mark', side), dropLights[i],
  ].join('');
  const units = [
    makeUnit('shadow', 'shadow', 'front', '#tyz-shadow + #tyz-flight-lines', [use('tyz-shadow'), use('tyz-flight-lines')], [248, 460], 0, root),
    makeUnit('wing-left', 'wing', 'front', '[data-part=wing-left] + light + drop', wing('left', 0), [168, 114], 20, root),
    makeUnit('wing-right', 'wing', 'front', '[data-part=wing-right] + light + drop', wing('right', 1), [328, 114], 20, root),
    makeUnit('foot-left', 'foot', 'front', '[data-lobe=left]', extractByAttr(front, 'data-lobe', 'left'), [203, 348], 30, root),
    makeUnit('foot-right', 'foot', 'front', '[data-lobe=right]', extractByAttr(front, 'data-lobe', 'right'), [298, 348], 30, root),
    makeUnit('body', 'body', 'front', '#tyz-body + #tyz-lighting', [use('tyz-body'), use('tyz-lighting')], [248, 201], 40, root),
    makeUnit('head', 'head', 'front', '#tyz-face', use('tyz-face'), [248, 201], 50, root),
    makeUnit('expression-joy', 'expression', 'expression', '#expression-joy [data-layer=facial-features]', use('tuan-yi-zai-joy-face'), [248, 201], 51, root),
  ];
  const ring = extractById(sources[id].action.text, 'closed-ring-wings');
  const ringLights = splitPath(extractByAttr(ring, 'stroke', '#FFFFFF'));
  const ringWing = (side, i) => {
    const paths = [extractByAttr(ring, 'data-part', `ring-${side}-wing`), ringLights[i],
      extractByAttr(ring, 'data-mark', side)];
    if (side === 'left') paths.push(extractByAttr(ring, 'data-contact-seam', 'top'), extractByAttr(ring, 'data-contact-seam', 'bottom'));
    return makeUnit(`pose-ring-wing-${side}`, 'wing', 'action', `#closed-ring-wings ring-${side}-wing + contacts`,
      paths, [249, 280], 25, FILES[id].ring, true);
  };
  units.push(ringWing('left', 0), ringWing('right', 1));
  return units;
}
const BUILDERS = { 'pu-tong': puTongUnits, 'dou-hao-wei': douHaoWeiUnits, 'tuan-yi-zai': tuanYiZaiUnits };
function partsSvg(id, units) {
  const symbols = units.map((unit) => `<symbol id="part-${unit.id}" viewBox="0 0 512 512"><g transform="${unit.transform}">${unit.markup}</g></symbol>`).join('\n');
  const cells = units.map((unit, i) => {
    const x = 24 + (i % 4) * 136;
    const y = 96 + Math.floor(i / 4) * 154;
    return `<g class="catalog-cell"><rect x="${x}" y="${y}" width="124" height="134" rx="10"/><use href="#part-${unit.id}" x="${x + 6}" y="${y + 2}" width="112" height="112"/><text x="${x + 62}" y="${y + 127}" text-anchor="middle">${unit.id} · z${unit.zIndex}</text></g>`;
  }).join('\n');
  const height = 120 + Math.ceil(units.length / 4) * 154;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="568" height="${height}" viewBox="0 0 568 ${height}" role="img" aria-labelledby="title desc">\n<title id="title">${NAMES[id]} PetRig 部件图集</title><desc id="desc">全部曲线来自指定正面与动作母版；每单元统一 512 源坐标、8px 透明边距及独立 pivot/zIndex。</desc>\n<defs>${defsBlock(id)}<style>.catalog-cell rect{fill:#f7faf9;stroke:#cadbd5}.catalog-cell text{font:10px monospace;fill:#344a52}.catalog-title{font:700 20px sans-serif;fill:#344a52}.catalog-note{font:11px sans-serif;fill:#657a73}</style></defs>\n<text class="catalog-title" x="24" y="34">${NAMES[id]} · PetRig parts</text><text class="catalog-note" x="24" y="58">source frame 512² · pivot metadata in manifest.json · verbatim curved paths</text>\n${symbols}\n${cells}\n</svg>\n`;
}
function browserSource(payload) {
  return `<!doctype html><meta charset="utf-8"><body>rendering</body><script>
const payload=${JSON.stringify(payload)};
const PAD=${PAD}, WIDTH=${ATLAS_WIDTH};
function imageFor(svg){return new Promise((resolve,reject)=>{const image=new Image();const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));image.onload=()=>{URL.revokeObjectURL(url);resolve(image)};image.onerror=()=>reject(new Error('SVG rasterization failed'));image.src=url})}
function alphaBounds(ctx,id){const d=ctx.getImageData(0,0,512,512).data;let minX=512,minY=512,maxX=-1,maxY=-1,occupied=0;for(let y=0;y<512;y++)for(let x=0;x<512;x++){if(d[(y*512+x)*4+3]>8){occupied++;minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)}}if(!occupied)throw new Error('empty rig unit: '+id);if(minX<PAD||minY<PAD||maxX>=512-PAD||maxY>=512-PAD)throw new Error('unit violates transparent padding: '+id+' '+JSON.stringify({minX,minY,maxX,maxY}));return{x:minX,y:minY,width:maxX-minX+1,height:maxY-minY+1,occupied}}
(async()=>{try{const output={};for(const id of Object.keys(payload)){const pet=payload[id],parts=[];let x=0,y=0,rowH=0;for(const unit of pet.units){const svg='<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><defs>'+pet.defs+'</defs><g transform="'+unit.transform+'">'+unit.markup+'</g></svg>';const image=await imageFor(svg);const full=document.createElement('canvas');full.width=full.height=512;const ctx=full.getContext('2d',{willReadFrequently:true});ctx.clearRect(0,0,512,512);ctx.drawImage(image,0,0);const bounds=alphaBounds(ctx,unit.id);const w=bounds.width+PAD*2,h=bounds.height+PAD*2;if(x&&x+w>WIDTH){x=0;y+=rowH+4;rowH=0}const sourceRect={x,y,width:w,height:h};parts.push({id:unit.id,bounds,sourceRect,localOrigin:{x:bounds.x-PAD,y:bounds.y-PAD}});const atlas=pet.atlas||(pet.atlas=[]);atlas.push({full,sourceRect,sx:bounds.x-PAD,sy:bounds.y-PAD,w,h});x+=w+4;rowH=Math.max(rowH,h)}const height=Math.max(16,Math.ceil((y+rowH)/16)*16);const canvas=document.createElement('canvas');canvas.width=WIDTH;canvas.height=height;const ctx=canvas.getContext('2d');ctx.clearRect(0,0,WIDTH,height);for(const cell of pet.atlas)ctx.drawImage(cell.full,cell.sx,cell.sy,cell.w,cell.h,cell.sourceRect.x,cell.sourceRect.y,cell.w,cell.h);output[id]={width:WIDTH,height,parts,png:canvas.toDataURL('image/png').split(',')[1]}}document.body.innerHTML='<pre id="results">'+JSON.stringify(output)+'</pre>'}catch(error){document.body.innerHTML='<pre id="results">'+JSON.stringify({error:String(error&&error.stack||error)})+'</pre>'}})();
</scr`+`ipt>`;
}
function chromeExecutable() {
  const candidates = [process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    `${process.env.LOCALAPPDATA || ''}/Google/Chrome/Application/chrome.exe`,
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  const found = candidates.filter(Boolean).find((file) => existsSync(file));
  if (!found) throw new Error('Offline Chrome not found; set CHROME_PATH to a local Chrome/Chromium executable');
  return found;
}
function renderAtlases(payload) {
  const temp = mkdtempSync(join(tmpdir(), 'pet-rig-'));
  try {
    const html = join(temp, 'render.html');
    writeFileSync(html, browserSource(payload));
    const stdout = execFileSync(chromeExecutable(), [
      '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
      '--disable-background-networking', '--no-first-run', '--allow-file-access-from-files',
      `--user-data-dir=${join(temp, 'profile')}`, '--virtual-time-budget=30000', '--dump-dom', pathToFileURL(html).href,
    ], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 120000, windowsHide: true });
    const match = /<pre id="results">([\s\S]*?)<\/pre>/.exec(stdout);
    if (!match) throw new Error(`Chrome returned no atlas result: ${stdout.slice(-1000)}`);
    const result = JSON.parse(match[1]);
    if (result.error) throw new Error(result.error);
    return result;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
function proofSvg(manifest, atlasUris) {
  const defs = PET_IDS.map((id) => {
    const pet = manifest.pets[id];
    return `<image id="proof-front-${id}" href="data:image/svg+xml;base64,${Buffer.from(sources[id].front.text).toString('base64')}" width="512" height="512"/><image id="proof-atlas-${id}" href="${atlasUris[id]}" width="${pet.atlas.width}" height="${pet.atlas.height}"/>`;
  }).join('\n');
  const sections = PET_IDS.map((id, petIndex) => {
    const pet = manifest.pets[id];
    const ox = 28 + petIndex * 590;
    const tiles = pet.parts.map((part, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = ox + col * 182;
      const y = 314 + row * 148;
      const r = part.sourceRect;
      const stroke = part.keyPose ? '#F47F67' : '#A9CFC2';
      return `<g><rect x="${x}" y="${y}" width="170" height="132" rx="9" fill="#fff" stroke="${stroke}" stroke-width="${part.keyPose ? 3 : 1.5}"/><svg x="${x + 4}" y="${y + 3}" width="162" height="96" viewBox="${r.x} ${r.y} ${r.width} ${r.height}" overflow="hidden"><defs><clipPath id="proof-clip-${id}-${part.id}"><rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}"/></clipPath></defs><g clip-path="url(#proof-clip-${id}-${part.id})"><use href="#proof-atlas-${id}"/></g></svg><text x="${x + 8}" y="${y + 112}" class="part-name">${part.id}</text><text x="${x + 8}" y="${y + 126}" class="part-meta">z${part.zIndex} · pivot ${part.pivot.x},${part.pivot.y}${part.keyPose ? ' · KEY POSE' : ''}</text></g>`;
    }).join('\n');
    return `<g><rect x="${ox - 10}" y="82" width="566" height="1170" rx="18" fill="#F7FAF8" stroke="#D8E6E0"/><text x="${ox}" y="116" class="pet-title">${NAMES[id]} / ${id}</text><text x="${ox}" y="140" class="note">${pet.parts.length} atlas units · unified 512² source · ${pet.atlas.width}×${pet.atlas.height} RGBA</text><svg x="${ox + 205}" y="150" width="140" height="140" viewBox="0 0 512 512" overflow="hidden"><use href="#proof-front-${id}"/></svg><text x="${ox + 272}" y="302" text-anchor="middle" class="note">assembled source reference</text>${tiles}</g>`;
  }).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1430" viewBox="0 0 1800 1430" role="img" aria-labelledby="title desc"><title id="title">三宠 PetRig 部件爆炸图与关键姿势证据</title><desc id="desc">每格直接裁自本目录透明 RGBA atlas.png，展示真实曲线部件、pivot 与 zIndex。逗号尾侧身和团翼仔合环为仅有的关键姿势单元。</desc><defs>${defs}<style>.title{font:700 30px 'Microsoft YaHei',sans-serif;fill:#293D47}.subtitle,.note{font:13px 'Microsoft YaHei',sans-serif;fill:#657A73}.pet-title{font:700 21px 'Microsoft YaHei',sans-serif;fill:#344A52}.part-name{font:11px monospace;fill:#293D47}.part-meta{font:9px monospace;fill:#657A73}.phase{font:700 16px 'Microsoft YaHei',sans-serif;fill:#344A52}</style></defs><rect width="1800" height="1430" fill="#EFF5F2"/><text x="36" y="44" class="title">三宠 PetRig · 部件爆炸图 / KEY POSE EVIDENCE</text><text x="36" y="68" class="subtitle">源路径逐字复用，零母版修改 · 透明边距 8px · 常规动作仅 Canvas transform/opacity 插值，不使用整套序列帧或 GIF</text>${sections}<g transform="translate(40 1290)"><text class="phase" x="0" y="0">四相位纯函数时间轴</text><text class="note" x="0" y="28">idle · 2400ms loop · sine breathing</text><text class="note" x="410" y="28">casting · 900ms · easeOutCubic anticipation</text><text class="note" x="850" y="28">active · 1200ms · key-pose crossfade only where required</text><text class="note" x="1330" y="28">resolve · 900ms · joy / rest terminal</text><path d="M0 54H1690" stroke="#9FC8BA" stroke-width="3"/><circle cx="0" cy="54" r="7" fill="#55B698"/><circle cx="540" cy="54" r="7" fill="#D89D4B"/><circle cx="1080" cy="54" r="7" fill="#F47F67"/><circle cx="1690" cy="54" r="7" fill="#79CDE8"/><text class="note" x="0" y="88">reducedMotion = 当前相位静态终态；锚点/层级可在 preview.html 独立开关。</text></g></svg>`;
}
function main() {
  const units = Object.fromEntries(PET_IDS.map((id) => [id, BUILDERS[id]()]));
  const payload = {};
  for (const id of PET_IDS) {
    writeFileSync(join(HERE, `${id}.parts.svg`), `${partsSvg(id, units[id])}\n`);
    payload[id] = { defs: defsBlock(id), units: units[id] };
  }
  const rendered = renderAtlases(payload);
  const atlasUris = {};
  const manifest = {
    schema: 'memory-match.pet-rig.v1', labOnly: true,
    sourceFrame: { width: 512, height: 512, origin: 'top-left', units: 'source-pixel' },
    transparentPadding: PAD,
    generator: { file: 'generate.mjs', sha256: sha(readFileSync(fileURLToPath(import.meta.url))), renderer: 'offline Chrome Canvas / deterministic shelf pack', externalDependencies: [] },
    motion: { file: 'motion.js', phases: ['idle', 'casting', 'active', 'resolve'], interpolation: 'Canvas translate/rotate/scale/opacity', sequenceFrames: false, gif: false, reducedMotion: 'phase-terminal-static-frame' },
    pets: {}, assets: {},
  };
  for (const id of PET_IDS) {
    const result = rendered[id];
    const png = Buffer.from(result.png, 'base64');
    const atlasFile = `${id}.atlas.png`;
    const partsFile = `${id}.parts.svg`;
    writeFileSync(join(HERE, atlasFile), png);
    atlasUris[id] = `data:image/png;base64,${result.png}`;
    const placements = Object.fromEntries(result.parts.map((part) => [part.id, part]));
    manifest.pets[id] = {
      name: NAMES[id], partsSvg: partsFile,
      atlas: { file: atlasFile, width: result.width, height: result.height, format: 'RGBA8 PNG', bytes: png.length, sha256: sha(png) },
      parts: units[id].map((unit) => {
        const placed = placements[unit.id];
        const source = sources[id][unit.sourceKey];
        return {
          id: unit.id, role: unit.role, symbol: `part-${unit.id}`, zIndex: unit.zIndex,
          keyPose: unit.keyPose, initialOpacity: unit.initialOpacity,
          source: source.file, sourceSelector: unit.selector, sourceSha256: source.sha256,
          origin: { kind: 'reused-source-geometry', file: source.file, selector: unit.selector, sha256: source.sha256, reuse: 'verbatim SVG path data; regrouped only, master untouched' },
          sourceTransform: unit.transform, sourceRect: placed.sourceRect,
          bounds: { x: placed.bounds.x, y: placed.bounds.y, width: placed.bounds.width, height: placed.bounds.height },
          sourceBounds: { x: placed.bounds.x, y: placed.bounds.y, width: placed.bounds.width, height: placed.bounds.height },
          transparentPadding: PAD, localOrigin: placed.localOrigin,
          anchor: { ...unit.pivot }, pivot: { ...unit.pivot }, occupiedPixels: placed.bounds.occupied,
        };
      }),
    };
    manifest.assets[partsFile] = { bytes: readFileSync(join(HERE, partsFile)).length, sha256: sha(readFileSync(join(HERE, partsFile))) };
    manifest.assets[atlasFile] = { bytes: png.length, sha256: sha(png), width: result.width, height: result.height };
  }
  writeFileSync(join(HERE, 'proof.svg'), `${proofSvg(manifest, atlasUris)}\n`);
  manifest.assets['proof.svg'] = { bytes: readFileSync(join(HERE, 'proof.svg')).length, sha256: sha(readFileSync(join(HERE, 'proof.svg'))) };
  writeFileSync(join(HERE, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(HERE, 'preview-data.js'), `/* Generated by generate.mjs; classic script for file:// offline use. */\nwindow.PET_RIG_DATA=${JSON.stringify({ manifest, atlases: atlasUris })};\n`);
  for (const id of PET_IDS) {
    const pet = manifest.pets[id];
    console.log(`${id}: ${pet.parts.length} parts -> ${pet.atlas.file} ${pet.atlas.width}x${pet.atlas.height}, ${pet.atlas.bytes} bytes, sha256=${pet.atlas.sha256.slice(0, 16)}…`);
  }
  console.log(`PetRig generated: ${PET_IDS.length} pets, ${Object.values(manifest.pets).reduce((n, pet) => n + pet.parts.length, 0)} independently addressable units; proof.svg + offline preview-data.js ready.`);
}
main();


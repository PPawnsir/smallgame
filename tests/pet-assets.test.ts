import { describe, expect, it } from 'vitest';

// @ts-expect-error -- node:fs 仅在 Vitest 进程使用
import { existsSync, readFileSync, readdirSync } from 'node:fs';
// @ts-expect-error -- node:zlib 仅在 Vitest 进程使用
import { inflateSync } from 'node:zlib';
import {
  COMPANION_IMAGE,
  FRUIT_FILE_NAMES,
  MANIFEST_PET_COUNT,
  PET_ASSET_DIR,
  PET_FILE_IDS,
  PET_IMAGE_MAP,
  SYMBOL_IMAGE_MAP,
  isManifestPetId,
  petAssetImage,
} from '../miniprogram/assets/manifest';
import { PET_CATALOG } from '../miniprogram/utils/pets';

const PET_IDS = ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai'] as const;

const MASTER_SOURCES: Readonly<Record<string, string>> = {
  'pu-tong': '../design/pet-ip/pu-tong/turnaround.svg',
  'dou-hao-wei': '../design/pet-ip/dou-hao-wei/turnaround.svg',
  'tuan-yi-zai': '../design/pet-ip/tuan-yi-zai/turnaround.svg',
};

function readSource(relativePath: string): string {
  // @ts-expect-error -- URL / import.meta.url 仅在 Vitest 进程使用
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

function readBinary(relativePath: string): Uint8Array {
  // @ts-expect-error -- URL / import.meta.url 仅在 Vitest 进程使用
  return readFileSync(new URL(relativePath, import.meta.url));
}

function fileExists(relativePath: string): boolean {
  // @ts-expect-error -- URL / import.meta.url 仅在 Vitest 进程使用
  return existsSync(new URL(relativePath, import.meta.url));
}

function uint32BE(bytes: Uint8Array, offset: number): number {
  return (((bytes[offset]! << 24) | (bytes[offset + 1]! << 16)
    | (bytes[offset + 2]! << 8) | bytes[offset + 3]!) >>> 0);
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) {
    return a;
  }
  if (pb <= pc) {
    return b;
  }
  return c;
}

function unfilterLine(filter: number, line: Uint8Array, prev: Uint8Array, bpp: number): void {
  if (filter === 0) {
    return;
  }
  if (filter === 1) {
    for (let i = bpp; i < line.length; i++) {
      line[i] = (line[i]! + line[i - bpp]!) & 0xff;
    }
    return;
  }
  if (filter === 2) {
    for (let i = 0; i < line.length; i++) {
      line[i] = (line[i]! + prev[i]!) & 0xff;
    }
    return;
  }
  if (filter === 3) {
    for (let i = 0; i < line.length; i++) {
      const left = i < bpp ? 0 : line[i - bpp]!;
      line[i] = (line[i]! + ((left + prev[i]!) >> 1)) & 0xff;
    }
    return;
  }
  if (filter === 4) {
    for (let i = 0; i < line.length; i++) {
      const left = i < bpp ? 0 : line[i - bpp]!;
      const up = prev[i]!;
      const upLeft = i < bpp ? 0 : prev[i - bpp]!;
      line[i] = (line[i]! + paeth(left, up, upLeft)) & 0xff;
    }
    return;
  }
  throw new Error(`unexpected PNG filter type ${filter}`);
}

/** 解码 8bit RGBA PNG（无隔行）为原始像素，供结构断言实际看 alpha。 */
function decodePng(bytes: Uint8Array): { width: number; height: number; rgba: Uint8Array } {
  expect([...bytes.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  let offset = 8;
  let width = 0;
  let height = 0;
  const idat: number[] = [];
  while (offset + 8 <= bytes.length) {
    const length = uint32BE(bytes, offset);
    const type = String.fromCharCode(...bytes.slice(offset + 4, offset + 8));
    if (type === 'IHDR') {
      width = uint32BE(bytes, offset + 8);
      height = uint32BE(bytes, offset + 12);
      expect(bytes[offset + 16]!, 'bit depth').toBe(8);
      expect(bytes[offset + 17]!, 'color type must be RGBA').toBe(6);
    } else if (type === 'IDAT') {
      for (let i = 0; i < length; i++) {
        idat.push(bytes[offset + 8 + i]!);
      }
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  expect(width, 'PNG width').toBeGreaterThan(0);
  expect(height, 'PNG height').toBeGreaterThan(0);
  expect(idat.length, 'IDAT payload').toBeGreaterThan(0);
  const raw = inflateSync(new Uint8Array(idat));
  const stride = width * 4;
  expect(raw.length, 'raw scanline size').toBe(height * (1 + stride));
  const rgba = new Uint8Array(height * stride);
  const line = new Uint8Array(stride);
  const prev = new Uint8Array(stride);
  let pos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[pos]!;
    for (let i = 0; i < stride; i++) {
      line[i] = raw[pos + 1 + i]!;
    }
    pos += 1 + stride;
    unfilterLine(filter, line, prev, 4);
    rgba.set(line, y * stride);
    prev.set(line);
  }
  return { width, height, rgba };
}

function alphaStats(rgba: Uint8Array): {
  transparent: number;
  opaque: number;
  minAlpha: number;
  maxAlpha: number;
} {
  let transparent = 0;
  let opaque = 0;
  let minAlpha = 255;
  let maxAlpha = 0;
  for (let i = 3; i < rgba.length; i += 4) {
    const a = rgba[i]!;
    if (a === 0) {
      transparent++;
    } else if (a === 255) {
      opaque++;
    }
    if (a < minAlpha) {
      minAlpha = a;
    }
    if (a > maxAlpha) {
      maxAlpha = a;
    }
  }
  return { transparent, opaque, minAlpha, maxAlpha };
}

function alphaAt(rgba: Uint8Array, x: number, y: number, width: number): number {
  return rgba[(y * width + x) * 4 + 3]!;
}

function pathData(source: string): string[] {
  return Array.from(source.matchAll(/<path\b[^>]*\bd="([^"]+)"/g), (match) => match[1]!);
}

function expectSelfContainedSvg(source: string): void {
  expect(source).not.toMatch(/<(?:image|foreignObject|script|text)\b/i);
  // 只禁止外部链接引用；内部 <use href="#id"> 复用母版零件是允许的。
  expect(source).not.toMatch(/(?:xlink:)?href\s*=\s*["'](?!#)/i);
  expect(source).not.toMatch(/data:image\//i);
  expect(source).not.toMatch(/url\(\s*['"]?(?!#)/i);
}

function walkFiles(relativeDir: string, out: string[] = []): string[] {
  // @ts-expect-error -- URL / import.meta.url 仅在 Vitest 进程使用
  const entries = readdirSync(new URL(relativeDir, import.meta.url), { withFileTypes: true });
  for (const entry of entries) {
    const child = `${relativeDir}/${entry.name}`;
    if (entry.isDirectory()) {
      walkFiles(child, out);
    } else {
      out.push(child);
    }
  }
  return out;
}

describe('pet assets：manifest 三宠唯一 PNG 映射', () => {
  it('三宠清单恰好 3 项，id 集合与顺序等于 PET_CATALOG', () => {
    expect([...PET_FILE_IDS]).toEqual(['pu-tong', 'dou-hao-wei', 'tuan-yi-zai']);
    expect(MANIFEST_PET_COUNT).toBe(3);
    expect(Object.keys(PET_IMAGE_MAP)).toEqual([...PET_FILE_IDS]);
    expect(PET_CATALOG.map((pet) => pet.id)).toEqual([...PET_FILE_IDS]);
  });

  it('每只宠物映射唯一固定 PNG 路径，目录外 id 返回 null', () => {
    for (const id of PET_IDS) {
      expect(PET_IMAGE_MAP[id], id).toBe(`${PET_ASSET_DIR}/${id}.png`);
      expect(PET_IMAGE_MAP[id], id).toBe(`/assets/pets/${id}.png`);
      expect(petAssetImage(id), id).toBe(`/assets/pets/${id}.png`);
      expect(isManifestPetId(id), id).toBe(true);
    }
    expect(petAssetImage('unknown-pet')).toBeNull();
    expect(isManifestPetId('unknown-pet')).toBe(false);
  });

  it('旧水果与蒲瞳兼容路径不回归', () => {
    expect(FRUIT_FILE_NAMES).toHaveLength(15);
    expect(Object.keys(SYMBOL_IMAGE_MAP)).toHaveLength(15);
    expect(COMPANION_IMAGE).toBe('/assets/companion/putong.png');
    expect(fileExists('../miniprogram/assets/companion/putong.png')).toBe(true);
  });
});

describe('pet assets：三宠 PNG 实际存在、非空、尺寸与透明度', () => {
  for (const id of PET_IDS) {
    it(`${id}.png 为 512×512 RGBA、内容非空且背景透明`, () => {
      const relativePath = `../miniprogram${PET_IMAGE_MAP[id]}`;
      expect(fileExists(relativePath), relativePath).toBe(true);
      const bytes = readBinary(relativePath);
      expect(bytes.length, `${relativePath} 非空`).toBeGreaterThan(30_000);
      const { width, height, rgba } = decodePng(bytes);
      expect(width, `${id} width`).toBe(512);
      expect(height, `${id} height`).toBe(512);
      const stats = alphaStats(rgba);
      // 内容非空：真实角色占有足够不透明像素；透明背景：画布外全透明确为 RGBA 用途。
      expect(stats.opaque, `${id} 不透明像素数`).toBeGreaterThan(512 * 512 * 0.08);
      expect(stats.transparent, `${id} 全透明像素数`).toBeGreaterThan(512 * 512 * 0.15);
      expect(stats.maxAlpha, `${id} 存在不透明像素`).toBe(255);
      expect(stats.minAlpha, `${id} 存在透明像素`).toBe(0);
      expect(alphaAt(rgba, 0, 0, width), `${id} 左上角`).toBe(0);
      expect(alphaAt(rgba, 511, 0, width), `${id} 右上角`).toBe(0);
      expect(alphaAt(rgba, 0, 511, width), `${id} 左下角`).toBe(0);
      expect(alphaAt(rgba, 511, 511, width), `${id} 右下角`).toBe(0);
    });
  }
});

describe('pet assets：包内 pets 目录只放 PNG', () => {
  it('恰好三个 PNG，无 SVG 或其他文件混入运行包', () => {
    // @ts-expect-error -- URL / import.meta.url 仅在 Vitest 进程使用
    const entries = readdirSync(new URL('../miniprogram/assets/pets', import.meta.url)) as string[];
    expect([...entries].sort()).toEqual(['dou-hao-wei.png', 'pu-tong.png', 'tuan-yi-zai.png']);
    for (const name of entries) {
      expect(name.endsWith('.svg'), `${name} 不得是 SVG`).toBe(false);
    }
  });
});

describe('pet assets：三宠运行 SVG 源与真实预览', () => {
  for (const id of PET_IDS) {
    it(`${id}.svg 为 512 透明方形画布且路径逐字来自 pet-ip 母版`, () => {
      const source = readSource(`../design/runtime-assets/pets/${id}.svg`);
      expect(source).toContain('width="512" height="512" viewBox="0 0 512 512"');
      expectSelfContainedSvg(source);
      const master = readSource(MASTER_SOURCES[id]!);
      const paths = pathData(source);
      expect(paths.length, `${id} 路径数量`).toBeGreaterThan(15);
      for (const d of paths) {
        expect(master, `${id} 运行源路径必须逐字出现在母版`).toContain(`d="${d}"`);
      }
    });
  }

  it('生成器与导出页存在且离线自包含，嵌入三宠与技能动作源', () => {
    const generator = readSource('../design/runtime-assets/pets/generate-pngs.mjs');
    expect(generator).toContain("read('../../pet-ip/pu-tong/skill-actions.svg')");
    expect(generator).toContain("read('../../pet-ip/dou-hao-wei/expressions-actions.svg')");
    expect(generator).toContain("read('../../pet-ip/tuan-yi-zai/expressions-actions.svg')");
    const exporter = readSource('../design/runtime-assets/pets/export.html');
    expect(exporter).not.toMatch(/(?:src|href)="https?:\/\//i);
    for (const marker of ['pu-tong-figure', 'dou-hao-wei-figure', 'tuan-yi-zai-figure']) {
      expect(exporter, `导出页须内嵌 ${marker}`).toContain(marker);
    }
    for (const panel of ['gaze-two', 'track-lock', 'guide-ring']) {
      expect(exporter, `导出页须内嵌技能动作母版 ${panel}`).toContain(panel);
    }
  });

  it('pets-preview.png 存在、1200×1000 RGBA 且为实际渲染产物', () => {
    const relativePath = '../design/runtime-assets/pets/pets-preview.png';
    expect(fileExists(relativePath)).toBe(true);
    const bytes = readBinary(relativePath);
    expect(bytes.length, '预览非空').toBeGreaterThan(100_000);
    const { width, height, rgba } = decodePng(bytes);
    expect(width).toBe(1200);
    expect(height).toBe(1000);
    expect(alphaAt(rgba, 0, 0, width), '预览左上角不透明').toBe(255);
    expect(alphaAt(rgba, 1199, 999, width), '预览右下角不透明').toBe(255);
    const stats = alphaStats(rgba);
    expect(stats.opaque / (1200 * 1000), '预览基本铺满').toBeGreaterThan(0.9);
  });
});

describe('pet assets：运行组件不直接消费设计 SVG', () => {
  it('components/pages/utils 源码不出现 design/ 路径或 .svg 引用', () => {
    const scanned: string[] = [];
    for (const root of ['../miniprogram/components', '../miniprogram/pages', '../miniprogram/utils']) {
      for (const file of walkFiles(root)) {
        scanned.push(file);
        const source = readSource(file);
        // 引号内的 design/ 路径才是实际消费；注释里说明 token 来源不算。
        expect(source, `${file} 不得引用设计目录路径`).not.toMatch(/["'`][^"'`\n]*design\//i);
        expect(source, `${file} 不得直接引用 SVG`).not.toMatch(/\.svg\b/i);
      }
    }
    expect(scanned.length, '扫描文件数').toBeGreaterThan(20);
  });
});

import { describe, expect, it } from 'vitest';

// @ts-expect-error -- node:fs 仅在 Vitest 进程使用
import { existsSync, readFileSync } from 'node:fs';
// @ts-expect-error -- node:crypto 仅在 Vitest 进程使用
import { createHash } from 'node:crypto';
import {
  COMPANION_IMAGE,
  FRUIT_FILE_NAMES,
  MANIFEST_SYMBOL_COUNT,
  PUTONG_LEAF_GAZE_SEQUENCE,
  PUTONG_LEAF_SCAN_SEQUENCE,
  PUTONG_MOTION_IMAGE_MAP,
  SYMBOL_IMAGE_MAP,
  type PutongMotionAssetId,
} from '../miniprogram/assets/manifest';
import { SYMBOL_POOL } from '../miniprogram/utils/game';

const EXTRACTED_FRUITS = [
  'apple', 'pear', 'orange', 'lemon', 'watermelon', 'grapes',
  'strawberry', 'kiwi', 'cherries', 'peach',
] as const;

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

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex') as string;
}

interface PutongSourceStage {
  readonly id: string;
  readonly file: string;
}

interface PutongSourceManifest {
  readonly assets: Readonly<Record<string, {
    readonly width: number;
    readonly height: number;
    readonly sha256: string;
  }>>;
  readonly sequences: {
    readonly 'leaf-gaze': { readonly stages: readonly PutongSourceStage[] };
    readonly 'leaf-scan': {
      readonly stages: readonly PutongSourceStage[];
      readonly final: PutongSourceStage;
    };
  };
}

function putongSourceManifest(): PutongSourceManifest {
  return JSON.parse(readSource('../design/skill-lab/motion-assets/putong/manifest.json')) as PutongSourceManifest;
}

function uint32BE(bytes: Uint8Array, offset: number): number {
  return (((bytes[offset]! << 24) | (bytes[offset + 1]! << 16)
    | (bytes[offset + 2]! << 8) | bytes[offset + 3]!) >>> 0);
}

function expectPng(relativePath: string, width: number, height: number): void {
  const bytes = readBinary(relativePath);
  expect(bytes.length, relativePath).toBeGreaterThan(33);
  expect([...bytes.slice(0, 8)], relativePath).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(uint32BE(bytes, 8), `${relativePath} IHDR length`).toBe(13);
  expect(String.fromCharCode(...bytes.slice(12, 16)), relativePath).toBe('IHDR');
  expect(uint32BE(bytes, 16), `${relativePath} width`).toBe(width);
  expect(uint32BE(bytes, 20), `${relativePath} height`).toBe(height);
  expect(bytes[24], `${relativePath} bit depth`).toBe(8);
  expect(bytes[25], `${relativePath} must be RGBA`).toBe(6);
  expect(bytes[26], `${relativePath} compression`).toBe(0);
  expect(bytes[27], `${relativePath} filter`).toBe(0);
}

function fruitGeometry(source: string): string {
  return source.replace(/^<svg[^>]*>\s*/, '').replace(/\s*<\/svg>\s*$/, '').trim();
}

function prototypeGeometry(prototype: string, name: string): string {
  const match = prototype.match(new RegExp(
    `<symbol id="fruit-${name}" viewBox="0 0 64 64">([\\s\\S]*?)</symbol>`,
  ));
  expect(match, `prototype symbol fruit-${name}`).not.toBeNull();
  return match![1]!.trim();
}

function pathData(source: string): string[] {
  return Array.from(source.matchAll(/<path\b[^>]*\bd="([^"]+)"/g), (match) => match[1]!);
}

function layerData(source: string): string[] {
  return Array.from(source.matchAll(/\bdata-layer="([^"]+)"/g), (match) => match[1]!);
}

function expectSelfContainedSvg(source: string): void {
  expect(source).not.toMatch(/<(?:image|foreignObject|script|text)\b/i);
  expect(source).not.toMatch(/(?:href|xlink:href)\s*=/i);
  expect(source).not.toMatch(/data:image\//i);
  expect(source).not.toMatch(/url\(\s*['"]?(?!#)/i);
}

describe('runtime assets：manifest 精确映射与透明 PNG', () => {
  it('恰好 15 项，键与 SYMBOL_POOL 同序，文件名逐项对应且全部存在', () => {
    const symbols = Object.keys(SYMBOL_IMAGE_MAP);
    expect(symbols).toHaveLength(15);
    expect(MANIFEST_SYMBOL_COUNT).toBe(15);
    expect(FRUIT_FILE_NAMES).toHaveLength(15);
    expect(symbols).toEqual([...SYMBOL_POOL]);

    for (const [index, symbol] of symbols.entries()) {
      const name = FRUIT_FILE_NAMES[index]!;
      const manifestPath = SYMBOL_IMAGE_MAP[symbol]!;
      expect(manifestPath, symbol).toBe(`/assets/fruits/${name}.png`);
      const diskPath = `../miniprogram${manifestPath}`;
      expect(fileExists(diskPath), `${symbol} → ${manifestPath}`).toBe(true);
      expectPng(diskPath, 128, 128);
    }
  });

  it('蒲瞳使用契约固定路径、512×512 方形 RGBA PNG；预览文件存在', () => {
    expect(COMPANION_IMAGE).toBe('/assets/companion/putong.png');
    expect(fileExists(`../miniprogram${COMPANION_IMAGE}`)).toBe(true);
    expectPng(`../miniprogram${COMPANION_IMAGE}`, 512, 512);
    expect(fileExists('../design/runtime-assets/runtime-assets-preview.png')).toBe(true);
    expectPng('../design/runtime-assets/runtime-assets-preview.png', 960, 1024);
  });
});

const EXPECTED_PUTONG_SOURCE_SHA: Readonly<Record<PutongMotionAssetId, string>> = {
  'leaf-gaze-stage-1': 'fafc31f58f9bb0ec0e28158ab6d325dee00cabe40f919c9e5b61ceec9d6dcd45',
  'leaf-gaze-stage-2': 'cd27e576f5eb394a7baf31ec02b3d884a4e8b005a109a0ec885eda1c4ed3fd4d',
  'leaf-gaze-stage-3': '41827cd400602bd591914f76d79e30b5cc5478fbda1799ebd07080dc39e96c0b',
  'leaf-scan-stage-1': '9366941232070c0a04d32fa1d21810497106e3518d0db0971633b4ad244280cd',
  'leaf-scan-stage-2': '88dfe93446af9af1ea1caf586d181838cd6cb8580d873c4068336afbe6059ad2',
  'leaf-scan-stage-3': 'd5af81578b4ac16650d840d7cdf95c79078fe4e4bf4ec1b236f314c5c3c8d07a',
  'leaf-print': '77b008ab57a938ce3a21d59507198aa70d74b21454ca6802dec79ac3a3439822',
};

describe('runtime assets：蒲瞳 7 张原创分镜逐字节投放与源 SHA 交叉锁定', () => {
  it('manifest 恰好登记 3 阶段枝桠 + 3 阶段藤蔓 + 最终叶印，顺序与实验室一致', () => {
    const source = putongSourceManifest();
    const gazeIds = source.sequences['leaf-gaze'].stages.map((stage) => stage.id);
    const scanIds = [...source.sequences['leaf-scan'].stages, source.sequences['leaf-scan'].final]
      .map((stage) => stage.id);
    expect(gazeIds).toEqual(['leaf-gaze-stage-1', 'leaf-gaze-stage-2', 'leaf-gaze-stage-3']);
    expect(scanIds).toEqual([
      'leaf-scan-stage-1', 'leaf-scan-stage-2', 'leaf-scan-stage-3', 'leaf-print',
    ]);
    expect(PUTONG_LEAF_GAZE_SEQUENCE).toEqual(gazeIds.map((id) => `/assets/motion/putong/${id}.png`));
    expect(PUTONG_LEAF_SCAN_SEQUENCE).toEqual(scanIds.map((id) => `/assets/motion/putong/${id}.png`));
    expect(Object.keys(PUTONG_MOTION_IMAGE_MAP)).toEqual([...gazeIds, ...scanIds]);
    expect(new Set(Object.values(PUTONG_MOTION_IMAGE_MAP)).size).toBe(7);
  });

  it('7 张生产 PNG 与实验室源逐字节一致，SHA-256 与 256/192 尺寸均锁定', () => {
    const sourceManifest = putongSourceManifest();
    const ids = Object.keys(PUTONG_MOTION_IMAGE_MAP) as PutongMotionAssetId[];
    expect(ids).toHaveLength(7);
    for (const id of ids) {
      const file = `${id}.png`;
      const sourcePath = `../design/skill-lab/motion-assets/putong/${file}`;
      const productionPath = `../miniprogram${PUTONG_MOTION_IMAGE_MAP[id]}`;
      const sourceBytes = readBinary(sourcePath);
      const productionBytes = readBinary(productionPath);
      const declared = sourceManifest.assets[file]!;
      const width = id.startsWith('leaf-gaze-') ? 256 : 192;
      expect(declared.width, file).toBe(width);
      expect(declared.height, file).toBe(256);
      expect(declared.sha256, `${file} 设计清单源 SHA`).toBe(EXPECTED_PUTONG_SOURCE_SHA[id]);
      expect(sha256(sourceBytes), `${file} 实际源 SHA`).toBe(EXPECTED_PUTONG_SOURCE_SHA[id]);
      expect(sha256(productionBytes), `${file} 生产 SHA`).toBe(EXPECTED_PUTONG_SOURCE_SHA[id]);
      expect(productionBytes, `${file} 必须原样复制，不得重画/重编码`).toEqual(sourceBytes);
      expectPng(sourcePath, width, 256);
      expectPng(productionPath, width, 256);
    }
  });
});

describe('runtime assets：可编辑 SVG 源', () => {
  it('15 水果为 64 坐标系、128 输出源，无 Emoji 文本、外链或图片嵌入', () => {
    for (const name of FRUIT_FILE_NAMES) {
      const source = readSource(`../design/runtime-assets/fruits/${name}.svg`);
      expect(source, name).toContain('width="128" height="128" viewBox="0 0 64 64"');
      expectSelfContainedSvg(source);
    }
  });

  it('10 个已提取水果的全部几何节点与原型逐字一致，不靠数组顺序猜映射', () => {
    const prototype = readSource('../design/ui-prototype/game-table-prototype.html');
    for (const name of EXTRACTED_FRUITS) {
      const runtime = readSource(`../design/runtime-assets/fruits/${name}.svg`);
      expect(fruitGeometry(runtime), name).toBe(prototypeGeometry(prototype, name));
    }
  });

  it('蒲瞳保留原型全部关键路径、分层与渐变，仅增加方形画布变换', () => {
    const original = readSource('../design/ui-prototype/putong-companion.svg');
    const runtime = readSource('../design/runtime-assets/putong-companion.svg');
    expect(runtime).toContain('width="512" height="512" viewBox="0 0 520 520"');
    expect(runtime).toContain('id="companion-front" data-view="front" transform="translate(90 10)"');
    expect(pathData(runtime)).toEqual(pathData(original));
    expect(pathData(runtime).length).toBeGreaterThan(20);
    expect(layerData(runtime)).toEqual(layerData(original));
    for (const id of ['companion-mint-body', 'companion-leaf-purple', 'companion-ground-shadow']) {
      expect(runtime).toContain(`id="${id}"`);
    }
    expectSelfContainedSvg(runtime);
  });
});

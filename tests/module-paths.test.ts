// @ts-expect-error -- node:fs 仅在 Vitest 进程使用
import fs from 'node:fs';
// @ts-expect-error -- node:path 仅在 Vitest 进程使用
import path from 'node:path';
// @ts-expect-error -- node:vm 仅在 Vitest 进程使用
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { PET_CATALOG, getPetDefinition } from '../miniprogram/utils/pets';

interface DirectoryEntryLike {
  readonly name: string;
  isDirectory(): boolean;
}

const MINIPROGRAM_ROOT = path.resolve('miniprogram');

function listTypeScriptFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry: DirectoryEntryLike) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return listTypeScriptFiles(fullPath);
    return entry.name.endsWith('.ts') ? [fullPath] : [];
  });
}

function resolveRelativeModule(importer: string, request: string): boolean {
  const base = path.resolve(path.dirname(importer), request);
  return [
    `${base}.ts`,
    `${base}.js`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.js'),
  ].some((candidate) => fs.existsSync(candidate));
}

describe('微信小程序相对模块路径完整性', () => {
  it('所有相对 import / require 均解析到实际 TS/JS 源文件', () => {
    const files = listTypeScriptFiles(MINIPROGRAM_ROOT);
    const missing: string[] = [];

    for (const file of files) {
      const source = fs.readFileSync(file, 'utf8');
      for (const match of source.matchAll(/(?:from\s+|require\()\s*['"]([^'"]+)['"]/g)) {
        const request = match[1];
        if (!request.startsWith('.') || resolveRelativeModule(file, request)) continue;
        missing.push(`${path.relative(MINIPROGRAM_ROOT, file)} -> ${request}`);
      }
    }

    expect(files.length).toBeGreaterThanOrEqual(19);
    expect(missing).toEqual([]);
  });

  it('宠物图鉴的 pet-atlas 源文件存在且 Canvas 弹层引用可解析', () => {
    const component = path.join(MINIPROGRAM_ROOT, 'game/canvas-dialogs.ts');
    expect(fs.existsSync(path.join(MINIPROGRAM_ROOT, 'utils/pet-atlas.ts'))).toBe(true);
    expect(resolveRelativeModule(component, '../utils/pet-atlas')).toBe(true);
  });

  it('微信 CommonJS 运行产物可执行，且与 TS 源保持关键文案和导出同步', () => {
    const sourcePath = path.join(MINIPROGRAM_ROOT, 'utils/pet-atlas.ts');
    const runtimePath = path.join(MINIPROGRAM_ROOT, 'utils/pet-atlas.js');
    const source = fs.readFileSync(sourcePath, 'utf8') as string;
    const javascript = fs.readFileSync(runtimePath, 'utf8') as string;

    expect(javascript).toContain('GENERATED FROM pet-atlas.ts');
    expect(javascript).toContain('require("../assets/manifest")');
    expect(javascript).toContain('require("./pets")');
    for (const marker of [
      'buildPetAtlasItems',
      'getPetAtlasProfile',
      'findPetAtlasItem',
      'resolvePetAtlasItem',
      'buildPetAtlasSuccess',
      '安静敏锐 · 区域凝视者',
      '热心执着 · 方向追踪员',
      '沉稳勇敢 · 精准引航员',
      '别怕记不住，我会陪你先看清这一小片。',
      '逗号尾已经迫不及待啦，下一段路就让我领跑！',
      '双翼已经展开，我们一起把准确的回忆带回浮岛！',
    ]) {
      expect(source).toContain(marker);
      expect(javascript).toContain(marker);
    }

    const sandbox = {
      exports: {} as Record<string, unknown>,
      require: (request: string) => {
        if (request === '../assets/manifest') {
          return { petAssetImage: (petId: string) => `/assets/pets/${petId}.png` };
        }
        if (request === './pets') return { PET_CATALOG, getPetDefinition };
        throw new Error(`Unexpected CommonJS require: ${request}`);
      },
    };
    runInNewContext(javascript, sandbox);
    const runtime = sandbox.exports as {
      buildPetAtlasItems(collection: unknown): Array<Record<string, unknown>>;
      buildPetAtlasSuccess(item: null): null;
    };
    const items = runtime.buildPetAtlasItems({ pets: [] });
    expect(items.map((item) => item.name)).toEqual(['蒲瞳', '逗号尾', '团翼仔']);
    expect(items.map((item) => item.atlasStatus)).toEqual(['locked', 'locked', 'locked']);
    expect(items.map((item) => item.image)).toEqual([
      '/assets/pets/pu-tong.png',
      '/assets/pets/dou-hao-wei.png',
      '/assets/pets/tuan-yi-zai.png',
    ]);
    expect(runtime.buildPetAtlasSuccess(null)).toBeNull();
  });

  it('开发环境不过滤未使用文件，上传优化保持开启', () => {
    const config = JSON.parse(fs.readFileSync('project.config.json', 'utf8')) as {
      setting: Record<string, unknown>;
    };
    expect(config.setting.ignoreDevUnusedFiles).toBe(false);
    expect(config.setting.ignoreUploadUnusedFiles).toBe(true);
    expect(config.setting.useCompilerPlugins).toContain('typescript');
  });

  it('微信小游戏默认入口与 canvas-runtime 最小分包路径有效', () => {
    const config = JSON.parse(fs.readFileSync('project.config.json', 'utf8')) as {
      appid?: string;
      compileType?: string;
      condition?: unknown;
    };
    expect(config.compileType).toBe('game');
    expect(config.appid).toBe('wx1fffb68bc94665b0');
    expect(config.condition).toBeUndefined();

    const game = JSON.parse(
      fs.readFileSync(path.join(MINIPROGRAM_ROOT, 'game.json'), 'utf8'),
    ) as {
      deviceOrientation?: string;
      subpackages?: Array<{ name?: string; root: string; pages: string[] }>;
    };
    expect(game.deviceOrientation).toBe('portrait');
    expect(game.subpackages).toEqual([
      { name: 'canvas-runtime', root: 'canvas-runtime', pages: [] },
    ]);

    for (const relative of [
      'game.ts',
      'game/main.ts',
      'pages/index/canvas-session.ts',
      'canvas-runtime/game.js',
      'canvas-runtime/assets/pet-rig/pu-tong.atlas.png',
      'canvas-runtime/assets/pet-rig/dou-hao-wei.atlas.png',
      'canvas-runtime/assets/pet-rig/tuan-yi-zai.atlas.png',
    ]) {
      expect(fs.existsSync(path.join(MINIPROGRAM_ROOT, relative)), relative).toBe(true);
    }
    expect(fs.existsSync(path.join(MINIPROGRAM_ROOT, 'app.json'))).toBe(false);
    expect(fs.existsSync(path.join(MINIPROGRAM_ROOT, 'canvas-runtime/pages'))).toBe(false);
  });

  it('生产小游戏包零 WXML/WXSS 残留（真机 invalid file 门禁）', () => {
    // 真机调试曾报 `source package include invalid file : /app.wxss`：
    // 小游戏（compileType=game）包内不允许任何小程序页面结构/样式文件，
    // 旧壳退役残留（app.wxss、components/shared/theme.wxss）必须彻底清除。
    const walk = (directory: string): string[] =>
      fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry: DirectoryEntryLike) => {
        const fullPath = path.join(directory, entry.name);
        return entry.isDirectory() ? walk(fullPath) : [fullPath];
      });
    const residual = walk(MINIPROGRAM_ROOT).filter(
      (file) => file.endsWith('.wxss') || file.endsWith('.wxml'),
    );
    expect(residual, `生产包不得残留 WXSS/WXML：${residual.join(', ')}`).toEqual([]);
    expect(fs.existsSync(path.join(MINIPROGRAM_ROOT, 'app.wxss'))).toBe(false);
    expect(fs.existsSync(path.join(MINIPROGRAM_ROOT, 'components/shared/theme.wxss'))).toBe(false);
  });
});

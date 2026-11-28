// PetRig atlas 资源分包验收（task-mwrsgjvn-3）：
// 三份 canvas-runtime atlas PNG 必须与 design 母版逐字节一致（含 SHA256 与
// manifest 声明），路径/按需加载清单与 game.json 资源分包声明互相咬合。
// 禁止降分辨率、有损换色、上传 CDN 或把 atlas 塞回主包（分包声明之外）。
// @ts-expect-error -- node:crypto 仅在 Vitest 进程使用
import { createHash } from 'node:crypto';
// @ts-expect-error -- node:fs 仅在 Vitest 进程使用
import fs from 'node:fs';
// @ts-expect-error -- node:path 仅在 Vitest 进程使用
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PET_RIG_ATLAS_ASSETS,
  PET_RIG_ATLAS_DIR,
  PET_RIG_ATLAS_TOTAL_BYTES,
  PET_RIG_ON_DEMAND_LOADS,
  PET_RIG_SUBPACKAGE_ROOT,
  getPetRigAtlasAsset,
  petRigAtlasPaths,
} from '../miniprogram/utils/pet-rig-assets';

const APP_ROOT = path.resolve('.');
const MINIPROGRAM_ROOT = path.join(APP_ROOT, 'miniprogram');
const DESIGN_ROOT = path.join(APP_ROOT, 'design', 'canvas-assets', 'pet-rig');
const RUNTIME_ROOT = path.join(MINIPROGRAM_ROOT, PET_RIG_SUBPACKAGE_ROOT, 'assets', 'pet-rig');

interface DesignAtlasMeta {
  readonly file: string;
  readonly width: number;
  readonly height: number;
  readonly bytes: number;
  readonly sha256: string;
}
interface DesignManifest {
  readonly pets: Readonly<Record<string, { readonly atlas: DesignAtlasMeta }>>;
}

const designManifest = JSON.parse(
  fs.readFileSync(path.join(DESIGN_ROOT, 'manifest.json'), 'utf8'),
) as DesignManifest;

// node:fs 未装 @types/node：以 any 参与运行期读取，字节事实由断言锁死。
const sha256 = (buffer: Uint8Array): string =>
  (createHash('sha256') as { update(data: Uint8Array): { digest(enc: string): string } })
    .update(buffer)
    .digest('hex');
const readDesignAtlas = (petId: string) =>
  fs.readFileSync(path.join(DESIGN_ROOT, `${petId}.atlas.png`));
const readRuntimeAtlas = (petId: string) =>
  fs.readFileSync(path.join(RUNTIME_ROOT, `${petId}.atlas.png`));

describe('三份 atlas 与 design 母版逐字节一致', () => {
  it('字节长度、SHA256、PNG 签名与整段 Buffer 完全相等（无降分辨率/换色/再编码）', () => {
    for (const asset of PET_RIG_ATLAS_ASSETS) {
      const runtime = readRuntimeAtlas(asset.petId);
      const design = readDesignAtlas(asset.petId);
      expect(runtime.length, `${asset.petId}: 字节数与 design 原件一致`).toBe(design.length);
      expect(
        runtime.equals(design),
        `${asset.petId}: 必须与 design 原件逐字节相同`,
      ).toBe(true);
      expect(sha256(runtime), `${asset.petId}: SHA256 与 design 原件一致`).toBe(
        sha256(design),
      );
      expect([...runtime.subarray(0, 8)], `${asset.petId}: PNG 签名`).toEqual([
        137, 80, 78, 71, 13, 10, 26, 10,
      ]);
    }
  });

  it('与 design manifest.json 声明的 bytes/sha256/尺寸逐项一致，且等于模块声明', () => {
    for (const asset of PET_RIG_ATLAS_ASSETS) {
      const meta = designManifest.pets[asset.petId]?.atlas;
      expect(meta, `${asset.petId}: design manifest 必须声明该宠 atlas`).toBeDefined();
      const runtime = readRuntimeAtlas(asset.petId);
      expect(runtime.length).toBe(meta!.bytes);
      expect(sha256(runtime)).toBe(meta!.sha256);
      expect(asset.bytes).toBe(meta!.bytes);
      expect(asset.sha256).toBe(meta!.sha256);
      expect(asset.width).toBe(meta!.width);
      expect(asset.height).toBe(meta!.height);
    }
    const total = PET_RIG_ATLAS_ASSETS.reduce((sum, asset) => sum + asset.bytes, 0);
    expect(total).toBe(1003694);
    expect(PET_RIG_ATLAS_TOTAL_BYTES).toBe(total);
  });
});

describe('路径与按需加载清单只指向资源分包', () => {
  it('atlas 路径均为包内绝对路径，无 CDN/网络，且文件真实存在', () => {
    expect(PET_RIG_ATLAS_DIR).toBe(`/${PET_RIG_SUBPACKAGE_ROOT}/assets/pet-rig`);
    const paths = petRigAtlasPaths();
    expect(paths).toHaveLength(3);
    expect(new Set(paths).size).toBe(3);
    for (const asset of PET_RIG_ATLAS_ASSETS) {
      expect(asset.path).toBe(`${PET_RIG_ATLAS_DIR}/${asset.petId}.atlas.png`);
      expect(asset.path.startsWith('/')).toBe(true);
      expect(asset.path).not.toMatch(/^https?:/);
      expect(
        fs.existsSync(path.join(MINIPROGRAM_ROOT, asset.path.slice(1))),
        `${asset.petId}: 分包内文件必须真实存在`,
      ).toBe(true);
    }
  });

  it('按 petId 查询与按需加载清单：已知三宠、未知返回 null、每宠一个文件', () => {
    expect(PET_RIG_ATLAS_ASSETS.map((asset) => asset.petId)).toEqual([
      'pu-tong', 'dou-hao-wei', 'tuan-yi-zai',
    ]);
    for (const petId of ['pu-tong', 'dou-hao-wei', 'tuan-yi-zai']) {
      expect(getPetRigAtlasAsset(petId)?.petId).toBe(petId);
    }
    expect(getPetRigAtlasAsset('ghost')).toBeNull();
    expect(getPetRigAtlasAsset('')).toBeNull();

    expect(PET_RIG_ON_DEMAND_LOADS).toHaveLength(3);
    for (const load of PET_RIG_ON_DEMAND_LOADS) {
      expect(load.subpackageRoot).toBe(PET_RIG_SUBPACKAGE_ROOT);
      expect(load.files).toEqual([`${PET_RIG_ATLAS_DIR}/${load.petId}.atlas.png`]);
    }
  });
});

describe('game.json 资源分包声明与 atlas 落位互相咬合', () => {
  interface GameJson {
    readonly subpackages?: ReadonlyArray<{
      readonly name?: string;
      readonly root: string;
      readonly pages?: readonly string[];
    }>;
  }

  const game = JSON.parse(
    fs.readFileSync(path.join(MINIPROGRAM_ROOT, 'game.json'), 'utf8'),
  ) as GameJson;
  const subpackageRoots = (game.subpackages ?? []).map((entry) => entry.root);

  it('canvas-runtime 是最小资源分包：只有空 pages 与 game.js/三 atlas，不再有旧首页或实验室', () => {
    expect(subpackageRoots).toContain(PET_RIG_SUBPACKAGE_ROOT);
    const declared = (game.subpackages ?? []).find(
      (entry) => entry.root === PET_RIG_SUBPACKAGE_ROOT,
    );
    expect(declared).toEqual({
      name: 'canvas-runtime',
      root: 'canvas-runtime',
      pages: [],
    });
    expect(fs.existsSync(path.join(MINIPROGRAM_ROOT, 'app.json'))).toBe(false);
    expect(fs.existsSync(path.join(MINIPROGRAM_ROOT, 'pages/index/index.ts'))).toBe(false);
    expect(fs.existsSync(path.join(MINIPROGRAM_ROOT, 'canvas-runtime/pages'))).toBe(false);
  });

  it('三份 atlas 全部位于声明分包内：主包（分包之外的目录）不含任何 atlas', () => {
    for (const asset of PET_RIG_ATLAS_ASSETS) {
      const relative = asset.path.slice(1);
      const covered = subpackageRoots.some(
        (root) => relative === root || relative.startsWith(`${root}/`),
      );
      expect(covered, `${asset.path}: 必须落在 game.json 声明的分包内`).toBe(true);
    }

    // 逐字节守恒的另一面：主包范围内不允许再出现同名字节副本（防止塞回主包）。
    const collect = (dir: string): string[] => {
      if (!fs.existsSync(dir)) return [];
      return (fs.readdirSync(dir, { withFileTypes: true }) as Array<{
        readonly name: string;
        isDirectory(): boolean;
      }>).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? collect(full) : [full];
      });
    };
    const subpackageSet = new Set(
      subpackageRoots.map((root) => path.join(MINIPROGRAM_ROOT, root)),
    );
    const mainFiles = collect(MINIPROGRAM_ROOT).filter((file) => {
      const relativeDir = path.dirname(file);
      return (
        !subpackageSet.has(relativeDir) &&
        !(relativeDir.split(path.sep) as string[]).some((segment: string) =>
          subpackageRoots.includes(segment),
        )
      );
    });
    const atlasNames = PET_RIG_ATLAS_ASSETS.map((asset) => `${asset.petId}.atlas.png`);
    for (const file of mainFiles) {
      expect(atlasNames).not.toContain(path.basename(file));
    }
  });

  it('上传优化剔除未使用文件时，packOptions.include 显式保留 atlas 目录', () => {
    const config = JSON.parse(
      fs.readFileSync(path.resolve('project.config.json'), 'utf8'),
    ) as {
      readonly packOptions?: {
        readonly include?: ReadonlyArray<{ readonly type: string; readonly value: string }>;
      };
    };
    const include = config.packOptions?.include ?? [];
    expect(include).toContainEqual({
      type: 'folder',
      value: 'miniprogram/canvas-runtime/assets/pet-rig',
    });
    for (const asset of PET_RIG_ATLAS_ASSETS) {
      expect(asset.path.startsWith('/canvas-runtime/assets/pet-rig/')).toBe(true);
      expect(fs.existsSync(path.join(MINIPROGRAM_ROOT, asset.path.slice(1)))).toBe(true);
    }
  });
});

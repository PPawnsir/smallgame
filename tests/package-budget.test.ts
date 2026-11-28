// @ts-expect-error -- node:fs 仅在 Vitest 进程使用
import fs from 'node:fs';
// @ts-expect-error -- node:path 仅在 Vitest 进程使用
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// ── 预算常量（微信主包体积门禁）─────────────────────────────────────────
// 后续新增资产一旦超限，正确动作是压缩或移除资产、或迁移到分包/CDN，
// 而不是放宽这里的预算；放宽预算必须先经人工裁决并更新 README 基线。
// 微信主包（整包）上限 2MiB = 2 × 1024 × 1024 字节。
const MAIN_PACKAGE_BUDGET_BYTES = 2 * 1024 * 1024;
// 音频目录预算：600KiB = 600 × 1024 字节（当前 13 条 MP3 + 清单约 472KiB）。
const AUDIO_BUDGET_BYTES = 600 * 1024;
// 动效分镜目录预算：100KiB = 100 × 1024 字节（当前蒲瞳 7 张分镜 PNG 约 36KiB）。
const MOTION_BUDGET_BYTES = 100 * 1024;

// 统计口径：miniprogram 目录（微信运行包根）递归全部真实文件；
// 主包口径 = 全量文件排除 game.json 真实声明的分包根目录；排除目录只能来自
// game.json 真实声明，不得为通过测试伪造排除目录，分包根必须真实存在且非空。
// audio/motion 为其 assets 子目录的递归全部文件（含清单与说明文档，与 README 基线同口径）。
const MINIPROGRAM_ROOT = path.resolve('miniprogram');
const AUDIO_ROOT = path.join(MINIPROGRAM_ROOT, 'assets', 'audio');
const MOTION_ROOT = path.join(MINIPROGRAM_ROOT, 'assets', 'motion');

interface GameJsonSubpackage {
  readonly root: string;
}
interface GameJson {
  readonly subpackages?: readonly GameJsonSubpackage[];
}

const gameJson = JSON.parse(
  fs.readFileSync(path.join(MINIPROGRAM_ROOT, 'game.json'), 'utf8'),
) as GameJson;
const SUBPACKAGE_ROOTS: readonly string[] = (gameJson.subpackages ?? [])
  .map((entry) => entry.root);

const isUnderSubpackage = (relativePath: string): boolean =>
  SUBPACKAGE_ROOTS.some(
    (root) => relativePath === root || relativePath.startsWith(`${root}/`),
  );

interface FileEntry {
  /** 相对 miniprogram 的 POSIX 风格路径 */
  readonly relativePath: string;
  /** 真实文件字节（fs.statSync().size） */
  readonly bytes: number;
}

/** 递归枚举目录下全部真实文件（目录深入、符号链接不跟进），逐个 stat 取真实字节 */
function walkFiles(root: string): FileEntry[] {
  const entries: FileEntry[] = [];
  const walk = (dir: string): void => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const absolute = path.join(dir, item.name);
      if (item.isDirectory()) {
        walk(absolute);
      } else if (item.isFile()) {
        entries.push({
          relativePath: path.relative(MINIPROGRAM_ROOT, absolute).split(path.sep).join('/'),
          bytes: fs.statSync(absolute).size,
        });
      }
    }
  };
  walk(root);
  return entries;
}

const sumBytes = (files: readonly FileEntry[]): number =>
  files.reduce((total, file) => total + file.bytes, 0);

const allFiles = walkFiles(MINIPROGRAM_ROOT);
const mainFiles = allFiles.filter((file) => !isUnderSubpackage(file.relativePath));
const subpackageFilesByRoot = SUBPACKAGE_ROOTS.map((root) => ({
  root,
  files: allFiles.filter(
    (file) => file.relativePath === root || file.relativePath.startsWith(`${root}/`),
  ),
}));
const audioFiles = walkFiles(AUDIO_ROOT);
const motionFiles = walkFiles(MOTION_ROOT);

const totalBytes = sumBytes(allFiles);
const mainBytes = sumBytes(mainFiles);
const subpackageBytes = totalBytes - mainBytes;
const audioBytes = sumBytes(audioFiles);
const motionBytes = sumBytes(motionFiles);
const otherBytes = mainBytes - audioBytes - motionBytes;

const formatKiB = (bytes: number): string => `${(bytes / 1024).toFixed(1)} KiB`;
const formatMiB = (bytes: number): string => `${(bytes / (1024 * 1024)).toFixed(3)} MiB`;

const budgetFail = (label: string, bytes: number, budget: number): string =>
  `${label} ${bytes} B (${formatKiB(bytes)}) 超出预算 ${budget} B (${formatKiB(budget)})，` +
  `超出 ${(bytes - budget).toLocaleString('en-US')} B；请压缩或移除资产/迁移分包，不要放宽预算`;

describe('主包体积门禁（递归统计 miniprogram 全部真实文件）', () => {
  it('汇总：输出总字节、主包/分包、分类字节与预算余量', () => {
    // 预算汇总属于门禁要求的可见输出：通过时也打印总字节与余量。
    console.info(
      [
        `[package-budget] miniprogram 递归文件 ${allFiles.length} 个（主包 ${mainFiles.length} / 声明分包 ${allFiles.length - mainFiles.length}）`,
        `TOTAL ${totalBytes.toLocaleString('en-US')} B (${formatMiB(totalBytes)}) = 主包 + 分包 ${subpackageBytes.toLocaleString('en-US')} B`,
        `MAIN ${mainBytes.toLocaleString('en-US')} B (${formatMiB(mainBytes)}) / 预算 ${formatMiB(MAIN_PACKAGE_BUDGET_BYTES)} 余量 ${(MAIN_PACKAGE_BUDGET_BYTES - mainBytes).toLocaleString('en-US')} B (${formatKiB(MAIN_PACKAGE_BUDGET_BYTES - mainBytes)})`,
        `AUDIO ${audioBytes.toLocaleString('en-US')} B (${formatKiB(audioBytes)}) / 预算 ${formatKiB(AUDIO_BUDGET_BYTES)} 余量 ${formatKiB(AUDIO_BUDGET_BYTES - audioBytes)}`,
        `MOTION ${motionBytes.toLocaleString('en-US')} B (${formatKiB(motionBytes)}) / 预算 ${formatKiB(MOTION_BUDGET_BYTES)} 余量 ${formatKiB(MOTION_BUDGET_BYTES - motionBytes)}`,
        `OTHER ${otherBytes.toLocaleString('en-US')} B (主包内代码/配置/其余资产)`,
      ].join('\n'),
    );
  });

  it('统计到真实文件集合且分类自洽（防目录漂移或空集假通过）', () => {
    // 目录确实被递归统计到：文件数与字节量远低于当前真实值（93 文件 / 1.6MiB），
    // 只有目录结构意外漂移导致统计到空集/近空集时才会触发。
    expect(allFiles.length, 'miniprogram 递归文件数异常偏少，疑似目录漂移').toBeGreaterThanOrEqual(50);
    expect(totalBytes, 'miniprogram 总字节异常偏小，疑似目录漂移').toBeGreaterThan(100_000);
    expect(audioFiles.length, 'audio 目录统计为空，疑似目录漂移').toBeGreaterThan(0);
    expect(motionFiles.length, 'motion 目录统计为空，疑似目录漂移').toBeGreaterThan(0);

    // audio/motion 必须是主包（非声明分包）集合的子集，且分类之和恰等于主包字节。
    const allPathSet = new Set(allFiles.map((file) => file.relativePath));
    const mainPathSet = new Set(mainFiles.map((file) => file.relativePath));
    for (const file of audioFiles) {
      expect(allPathSet.has(file.relativePath), `audio 文件不在全量集合中：${file.relativePath}`).toBe(true);
      expect(mainPathSet.has(file.relativePath), `audio 文件必须位于主包：${file.relativePath}`).toBe(true);
    }
    for (const file of motionFiles) {
      expect(allPathSet.has(file.relativePath), `motion 文件不在全量集合中：${file.relativePath}`).toBe(true);
      expect(mainPathSet.has(file.relativePath), `motion 文件必须位于主包：${file.relativePath}`).toBe(true);
    }
    expect(audioBytes + motionBytes).toBeLessThanOrEqual(mainBytes);
    expect(otherBytes).toBeGreaterThanOrEqual(0);

    // 每个文件都有真实正字节：字节只能来自 fs.statSync，不允许 0 字节占位混入统计。
    for (const file of allFiles) {
      expect(file.bytes, `文件字节必须为正整数：${file.relativePath}`).toBeGreaterThan(0);
    }
  });

  it('game.json 声明的分包目录真实存在且非空（防伪造排除目录骗过主包门禁）', () => {
    expect(SUBPACKAGE_ROOTS.length, '必须至少声明一个分包（PetRig atlas 资源分包）').toBeGreaterThan(0);
    expect(new Set(SUBPACKAGE_ROOTS).size, '分包 root 不得重复声明').toBe(SUBPACKAGE_ROOTS.length);
    for (const { root, files } of subpackageFilesByRoot) {
      expect(
        fs.existsSync(path.join(MINIPROGRAM_ROOT, root)),
        `分包根目录必须真实存在：${root}`,
      ).toBe(true);
      expect(files.length, `分包必须包含真实文件，不得是空壳排除目录：${root}`).toBeGreaterThan(0);
      for (const file of files) {
        expect(file.bytes, `分包文件字节必须为正：${file.relativePath}`).toBeGreaterThan(0);
      }
    }
    // 主包 + 声明分包 = 整包，两类互斥且并集恰好覆盖全量文件。
    expect(mainFiles.length + (allFiles.length - mainFiles.length)).toBe(allFiles.length);
    expect(mainBytes + subpackageBytes).toBe(totalBytes);
  });

  it('PetRig atlas 原始字节守恒：分包内 atlas 字节与 design 母版原件逐项一致', () => {
    const designRoot = path.resolve('design', 'canvas-assets', 'pet-rig');
    const subpackageAll = subpackageFilesByRoot.flatMap(({ files }) => files);
    const atlasFiles = subpackageAll.filter((file) => file.relativePath.endsWith('.atlas.png'));
    expect(atlasFiles.map((file) => file.relativePath).sort()).toEqual(
      ['dou-hao-wei', 'pu-tong', 'tuan-yi-zai']
        .map((id) => `canvas-runtime/assets/pet-rig/${id}.atlas.png`)
        .sort(),
    );
    for (const file of atlasFiles) {
      const id = path.basename(file.relativePath).replace('.atlas.png', '');
      const designPath = path.join(designRoot, `${id}.atlas.png`);
      const designBytes = fs.statSync(designPath).size;
      expect(file.bytes, `${file.relativePath}: 必须与 design 原件字节相同（无再编码/压缩）`).toBe(
        designBytes,
      );
      expect(
        fs.readFileSync(path.join(MINIPROGRAM_ROOT, file.relativePath)).equals(
          fs.readFileSync(designPath),
        ),
        `${file.relativePath}: 必须与 design 原件逐字节一致`,
      ).toBe(true);
    }
    const atlasTotal = atlasFiles.reduce((sum, file) => sum + file.bytes, 0);
    expect(atlasTotal).toBe(1003694);
    // 资源分包只承载三份原始 atlas 与最小 game.js 入口；禁止夹带 Page/WXML 或其它资源。
    const expectedSubpackagePaths = [
      ...atlasFiles.map((file) => file.relativePath),
      'canvas-runtime/game.js',
    ];
    expect(subpackageAll.map((file) => file.relativePath).sort()).toEqual(
      expectedSubpackagePaths.sort(),
    );
    const entryBytes = subpackageAll
      .filter((file) => file.relativePath === 'canvas-runtime/game.js')
      .reduce((sum, file) => sum + file.bytes, 0);
    expect(entryBytes).toBeGreaterThan(0);
    expect(subpackageBytes).toBe(atlasTotal + entryBytes);
  });

  it('主包（排除 game.json 声明分包）总字节 ≤ 2MiB', () => {
    expect(
      mainBytes,
      budgetFail('主包 MAIN', mainBytes, MAIN_PACKAGE_BUDGET_BYTES),
    ).toBeLessThanOrEqual(MAIN_PACKAGE_BUDGET_BYTES);
  });

  it('音频目录 ≤ 600KiB', () => {
    expect(
      audioBytes,
      budgetFail('AUDIO', audioBytes, AUDIO_BUDGET_BYTES),
    ).toBeLessThanOrEqual(AUDIO_BUDGET_BYTES);
  });

  it('动效分镜目录 ≤ 100KiB', () => {
    expect(
      motionBytes,
      budgetFail('MOTION', motionBytes, MOTION_BUDGET_BYTES),
    ).toBeLessThanOrEqual(MOTION_BUDGET_BYTES);
  });
});

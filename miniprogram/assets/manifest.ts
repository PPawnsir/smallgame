// 运行资产唯一映射清单（emoji → 水果 PNG；蒲瞳陪伴 PNG；三宠 id → PNG）。
//
// 契约：
// - 键集合严格等于 utils/game.ts 的 SYMBOL_POOL（15 项），顺序一致；
// - 文件名固定：apple / pear / orange / lemon / banana / watermelon / grapes /
//   strawberry / pineapple / kiwi / cherries / mango / peach / coconut / blueberry；
// - 只引用 PNG，不含 SVG 路径；图片文件由资产卡按本清单生成，本清单此后不再改动；
// - 路径为小程序包内绝对路径（根 = miniprogram/），供 WXML image src 直接消费；
// - 三宠 PNG 由 design/runtime-assets/pets 的运行源（pet-ip 母版逐字提取）光栅化产出，
//   包内只放 PNG；运行组件只消费 PET_IMAGE_MAP，不得直接引用 design/ 下的 SVG。

/** 水果 PNG 目录（miniprogram/assets/fruits）。 */
export const FRUIT_ASSET_DIR = '/assets/fruits';

/** 蒲瞳陪伴 PNG 目录（miniprogram/assets/companion）。 */
export const COMPANION_ASSET_DIR = '/assets/companion';

/** 蒲瞳正面漂浮 PNG（资产卡按 design/ui-prototype/putong-companion.svg 同款产出）。 */
export const COMPANION_IMAGE = '/assets/companion/putong.png';

/** 蒲瞳原创枝桠 / 藤蔓分镜 PNG 目录（源：design/skill-lab/motion-assets/putong）。 */
export const PUTONG_MOTION_ASSET_DIR = '/assets/motion/putong';

/**
 * 实验室评审通过的 7 张透明 PNG 唯一 id → 包内路径映射。
 * 文件必须从上述实验室目录逐字节复制；尺寸与源 SHA-256 由 runtime-assets 测试交叉锁定。
 */
export const PUTONG_MOTION_IMAGE_MAP = {
  'leaf-gaze-stage-1': `${PUTONG_MOTION_ASSET_DIR}/leaf-gaze-stage-1.png`,
  'leaf-gaze-stage-2': `${PUTONG_MOTION_ASSET_DIR}/leaf-gaze-stage-2.png`,
  'leaf-gaze-stage-3': `${PUTONG_MOTION_ASSET_DIR}/leaf-gaze-stage-3.png`,
  'leaf-scan-stage-1': `${PUTONG_MOTION_ASSET_DIR}/leaf-scan-stage-1.png`,
  'leaf-scan-stage-2': `${PUTONG_MOTION_ASSET_DIR}/leaf-scan-stage-2.png`,
  'leaf-scan-stage-3': `${PUTONG_MOTION_ASSET_DIR}/leaf-scan-stage-3.png`,
  'leaf-print': `${PUTONG_MOTION_ASSET_DIR}/leaf-print.png`,
} as const;

export type PutongMotionAssetId = keyof typeof PUTONG_MOTION_IMAGE_MAP;

/** petMotion=leaf-gaze：萌芽 → 抽条 → 成荫（全部在 casting/active 同一节点上演进）。 */
export const PUTONG_LEAF_GAZE_SEQUENCE = [
  PUTONG_MOTION_IMAGE_MAP['leaf-gaze-stage-1'],
  PUTONG_MOTION_IMAGE_MAP['leaf-gaze-stage-2'],
  PUTONG_MOTION_IMAGE_MAP['leaf-gaze-stage-3'],
] as const;

/** boardTheme=leaf-scan：入帧 → 缠边 → 满缠 → 退去留下最终叶印。 */
export const PUTONG_LEAF_SCAN_SEQUENCE = [
  PUTONG_MOTION_IMAGE_MAP['leaf-scan-stage-1'],
  PUTONG_MOTION_IMAGE_MAP['leaf-scan-stage-2'],
  PUTONG_MOTION_IMAGE_MAP['leaf-scan-stage-3'],
  PUTONG_MOTION_IMAGE_MAP['leaf-print'],
] as const;

/** 三宠 PNG 目录（miniprogram/assets/pets）。 */
export const PET_ASSET_DIR = '/assets/pets';

/** 三宠清单 id（与 utils/pets.ts PET_CATALOG 的 id 集合与顺序一致，固定）。 */
export const PET_FILE_IDS = [
  'pu-tong',
  'dou-hao-wei',
  'tuan-yi-zai',
] as const;

export type PetFileId = (typeof PET_FILE_IDS)[number];

/** 三宠唯一 id → PNG 路径映射（包内只放 PNG；设计源与预览在 design/runtime-assets/pets）。 */
export const PET_IMAGE_MAP: Readonly<Record<PetFileId, string>> = {
  'pu-tong': `${PET_ASSET_DIR}/pu-tong.png`,
  'dou-hao-wei': `${PET_ASSET_DIR}/dou-hao-wei.png`,
  'tuan-yi-zai': `${PET_ASSET_DIR}/tuan-yi-zai.png`,
};

/** 三宠清单项数（3）。 */
export const MANIFEST_PET_COUNT = 3;

/** 宠物 id 是否在三宠清单内。 */
export function isManifestPetId(petId: string): boolean {
  return Object.prototype.hasOwnProperty.call(PET_IMAGE_MAP, petId);
}

/** 取三宠 PNG 路径；清单外 id 返回 null（调用方回退空宠物位，不渲染 image）。 */
export function petAssetImage(petId: string): string | null {
  const path: string | undefined = PET_IMAGE_MAP[petId as PetFileId];
  return path === undefined ? null : path;
}

/** 15 个水果文件名（固定，资产卡不得增删改）。 */
export const FRUIT_FILE_NAMES = [
  'apple',
  'pear',
  'orange',
  'lemon',
  'banana',
  'watermelon',
  'grapes',
  'strawberry',
  'pineapple',
  'kiwi',
  'cherries',
  'mango',
  'peach',
  'coconut',
  'blueberry',
] as const;

export type FruitFileName = (typeof FRUIT_FILE_NAMES)[number];

/** 15 项 emoji → PNG 唯一映射（键集合与顺序严格等于 game.ts SYMBOL_POOL）。 */
export const SYMBOL_IMAGE_MAP: Readonly<Record<string, string>> = {
  '🍎': `${FRUIT_ASSET_DIR}/apple.png`,
  '🍐': `${FRUIT_ASSET_DIR}/pear.png`,
  '🍊': `${FRUIT_ASSET_DIR}/orange.png`,
  '🍋': `${FRUIT_ASSET_DIR}/lemon.png`,
  '🍌': `${FRUIT_ASSET_DIR}/banana.png`,
  '🍉': `${FRUIT_ASSET_DIR}/watermelon.png`,
  '🍇': `${FRUIT_ASSET_DIR}/grapes.png`,
  '🍓': `${FRUIT_ASSET_DIR}/strawberry.png`,
  '🍍': `${FRUIT_ASSET_DIR}/pineapple.png`,
  '🥝': `${FRUIT_ASSET_DIR}/kiwi.png`,
  '🍒': `${FRUIT_ASSET_DIR}/cherries.png`,
  '🥭': `${FRUIT_ASSET_DIR}/mango.png`,
  '🍑': `${FRUIT_ASSET_DIR}/peach.png`,
  '🥥': `${FRUIT_ASSET_DIR}/coconut.png`,
  '🫐': `${FRUIT_ASSET_DIR}/blueberry.png`,
};

/** 清单项数（15）；测试用它锁定 SYMBOL_POOL 的规模不变。 */
export const MANIFEST_SYMBOL_COUNT = 15;

/** emoji 是否在清单内。 */
export function isManifestSymbol(symbol: string): boolean {
  return Object.prototype.hasOwnProperty.call(SYMBOL_IMAGE_MAP, symbol);
}

/** 取 emoji 对应 PNG 路径；清单外符号返回 null（调用方回退显示 emoji 文本）。 */
export function symbolImage(symbol: string): string | null {
  const path: string | undefined = SYMBOL_IMAGE_MAP[symbol];
  return path === undefined ? null : path;
}

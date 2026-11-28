// PetRig atlas 资源分包清单（task-mwrsgjvn-3）：本模块只提供路径与按需加载事实，
// 不做任何 I/O、不碰 wx API、不引用 design 目录——帧驱动/会话适配器（第 4 卡）
// 据此注入 SceneImageCache（key = atlasPath，与 ScenePetRig.atlasSrc 同一契约）。
//
// 分包形态：三份 atlas PNG 原样落在 game.json subpackages 声明的 canvas-runtime
// 资源分包，分包另含最小 game.js 入口，不再承载 Page/WXML 实验室。
// 真机必须由 wx.loadSubpackage 成功拉取；开发者工具自动化宿主若裁掉分包 API，
// 只允许本地图片预加载验证，绝不把该结果当成 Android/iOS 分包通过。
// PNG 禁止塞回主包或上传 CDN。
/** 资源分包根（与 game.json subpackages[0].root 一致，测试锁定）。 */
export const PET_RIG_SUBPACKAGE_ROOT = 'canvas-runtime';

/** atlas 目录（包内绝对路径，以 / 开头）。 */
export const PET_RIG_ATLAS_DIR = `/${PET_RIG_SUBPACKAGE_ROOT}/assets/pet-rig`;

/** 单只宠物的 atlas 资产事实（字节/SHA 与 design 母版 manifest 逐项一致）。 */
export interface PetRigAtlasAsset {
  readonly petId: string;
  readonly name: string;
  /** 图片缓存键与 drawImage 源路径：/canvas-runtime/assets/pet-rig/<petId>.atlas.png */
  readonly path: string;
  /** 原始字节数（design 母版同值，测试逐字节守恒锁定）。 */
  readonly bytes: number;
  /** design 母版 manifest 记录的 SHA256（十六进制小写）。 */
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
}

export const PET_RIG_ATLAS_ASSETS: readonly PetRigAtlasAsset[] = [
  {
    petId: 'pu-tong',
    name: '蒲瞳',
    path: `${PET_RIG_ATLAS_DIR}/pu-tong.atlas.png`,
    bytes: 146108,
    sha256: '5f0fef12ee441dd9fd927d463d6766fd0a2eb848affe220bebf0ca86b223f99a',
    width: 1024,
    height: 512,
  },
  {
    petId: 'dou-hao-wei',
    name: '逗号尾',
    path: `${PET_RIG_ATLAS_DIR}/dou-hao-wei.atlas.png`,
    bytes: 545798,
    sha256: '1db766b6764bba60dba34d12af97e28e5be3f58cc9658a8114b72056b21675a7',
    width: 1024,
    height: 1200,
  },
  {
    petId: 'tuan-yi-zai',
    name: '团翼仔',
    path: `${PET_RIG_ATLAS_DIR}/tuan-yi-zai.atlas.png`,
    bytes: 311788,
    sha256: '69425b9e45fdcaba678deea3c86a159e9e8a1a5ae0f15b51ee557d9ab482d029',
    width: 1024,
    height: 688,
  },
];

/** 三份 atlas 合计字节（1,003,694B ≈ 0.957MiB，与 design 母版合计一致）。 */
export const PET_RIG_ATLAS_TOTAL_BYTES = 1003694;

/** 按 petId 查 atlas 事实；未知 id 返回 null，不猜测路径。 */
export function getPetRigAtlasAsset(petId: string): PetRigAtlasAsset | null {
  return PET_RIG_ATLAS_ASSETS.find((asset) => asset.petId === petId) ?? null;
}

/** 按需加载图片源清单：帧驱动预载 SceneImageCache 的 src 列表（顺序即清单顺序）。 */
export function petRigAtlasPaths(): readonly string[] {
  return PET_RIG_ATLAS_ASSETS.map((asset) => asset.path);
}

/**
 * 按需加载清单（分包异步化口径）：适配器先确保分包已拉取，再按 path 预载图片。
 * 每只宠物一条记录、各只一个文件——按宠切换时只拉自己那张 atlas。
 */
export interface PetRigOnDemandLoad {
  readonly petId: string;
  /** 承载该文件的资源分包根（与 game.json 声明一致）。 */
  readonly subpackageRoot: string;
  /** 该宠需要预载的图片路径（当前各 1 张 atlas）。 */
  readonly files: readonly string[];
}

export const PET_RIG_ON_DEMAND_LOADS: readonly PetRigOnDemandLoad[] =
  PET_RIG_ATLAS_ASSETS.map((asset) => ({
    petId: asset.petId,
    subpackageRoot: PET_RIG_SUBPACKAGE_ROOT,
    files: [asset.path],
  }));

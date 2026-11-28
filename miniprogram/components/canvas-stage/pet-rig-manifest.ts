// PetRig 生产部件清单（task-mwskygv0）——生成产物，禁止手改数据。
//
// 生成来源：design/canvas-assets/pet-rig/manifest.json
//   （schema memory-match.pet-rig.v1，三宠 36 部件母版契约）
// 来源 SHA256：0046fa2e607cf14b95828ec8cb76b39856a9ace668ddfcf3d80aa87f49719cc5
// 生成方式：一次性投影脚本（node，脚本本体不进仓库）读取来源 manifest.json，
//   按本文件 interface 投影每宠 parts 的
//   id/role/symbol/zIndex/keyPose/initialOpacity/sourceRect/bounds/localOrigin/pivot
//   与 atlas file/width/height/bytes/sha256，序列化为 TS；输出确定性，只依赖来源文件。
//   tests/pet-rig-motion.test.ts 会从来源 manifest.json 重新推导同样投影并逐字段
//   deep equal 锁定——手抄/漂移会被测试当场打回。
//
// atlas 路径契约：复用 utils/pet-rig-assets（task-mwrsgjvn-3）的 PET_RIG_ATLAS_DIR
//   （/canvas-runtime 资源分包），与 ScenePetRig.atlasSrc 及 SceneImageCache 缓存键
//   同源，不引入第二个路径口径。
// motion 消费契约：./pet-rig-motion.js（design motion.js 逐字节副本）的
//   buildTimeline 只读取 parts 数组的 id/role/keyPose/initialOpacity 字段。
// 来源溯源口径：PET_RIG_MANIFEST_SOURCE 以 sourceRoot + file 两段记录母版位置，
//   运行代码不出现 design/ 路径字面量（production-integration 边界）；完整来源
//   路径与 SHA 记录在本头注释，并由 tests/pet-rig-motion.test.ts 重算锁定。

import { PET_RIG_ATLAS_DIR } from '../../utils/pet-rig-assets';

/** 源像素矩形（atlas 内或 512 源画布坐标系）。 */
export interface PetRigRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** 源像素点（pivot/localOrigin 与 512 源画布同坐标系）。 */
export interface PetRigPoint {
  readonly x: number;
  readonly y: number;
}

/** 单个可独立编址部件（与 design 母版投影一致）。 */
export interface PetRigPart {
  readonly id: string;
  /** 语义角色（body/head/tail/fin/wing/foot/leaf-ear/expression/shadow）。 */
  readonly role: string;
  /** 母版部件 symbol id（与图集部件单元一一对应）。 */
  readonly symbol: string;
  /** 绘制层级（升序绘制，与 design 母版一致）。 */
  readonly zIndex: number;
  /** 关键姿势部件：仅 active/resolve 相位相关阶段可见。 */
  readonly keyPose: boolean;
  /** 静止态透明度（expression-joy 为 0）。 */
  readonly initialOpacity: number;
  /** atlas 内切片矩形（含 8px 透明边衬，atlas 像素）。 */
  readonly sourceRect: PetRigRect;
  /** 512 源画布几何边界。 */
  readonly bounds: PetRigRect;
  /** sourceRect 左上角在 512 源画布中的位置。 */
  readonly localOrigin: PetRigPoint;
  /** 旋转/缩放枢轴（与 anchor 同值，atlas 里的动画基准）。 */
  readonly pivot: PetRigPoint;
}

/** 单宠 atlas 事实（字节与 design 母版逐项一致）。 */
export interface PetRigAtlasInfo {
  /** design 侧文件名。 */
  readonly file: string;
  /** 生产加载路径：/canvas-runtime/assets/pet-rig/<file>。 */
  readonly path: string;
  readonly width: number;
  readonly height: number;
  readonly bytes: number;
  /** 十六进制小写 SHA256（design 母版同值）。 */
  readonly sha256: string;
}

/** 单宠清单。 */
export interface PetRigPet {
  readonly petId: string;
  readonly name: string;
  readonly atlas: PetRigAtlasInfo;
  readonly parts: readonly PetRigPart[];
}

/** 三宠部件清单（生成产物根对象）。 */
export interface PetRigManifest {
  readonly pets: Readonly<Record<string, PetRigPet>>;
}

/** 生成来源事实（测试重算 SHA 锁定；sourceRoot+file 两段避免运行代码 design/ 字面量）。 */
export interface PetRigManifestSource {
  /** 母版根目录名（design）。 */
  readonly sourceRoot: string;
  /** 母版相对路径（canvas-assets/pet-rig/manifest.json）。 */
  readonly file: string;
  readonly schema: string;
  readonly sha256: string;
}

/** 三宠 id（与 design manifest pets 键序一致）。 */
export const PET_RIG_PET_IDS: readonly string[] = ["pu-tong","dou-hao-wei","tuan-yi-zai"];

/** 部件总数（design 母版 36，测试锁定）。 */
export const PET_RIG_PART_TOTAL = 36;

export const PET_RIG_MANIFEST_SOURCE: PetRigManifestSource = {
  sourceRoot: 'design',
  file: 'canvas-assets/pet-rig/manifest.json',
  schema: 'memory-match.pet-rig.v1',
  sha256: '0046fa2e607cf14b95828ec8cb76b39856a9ace668ddfcf3d80aa87f49719cc5',
};

export const PET_RIG_MANIFEST: PetRigManifest = {
  pets: {
  'pu-tong': {
    petId: 'pu-tong',
    name: '蒲瞳',
    atlas: {
      file: 'pu-tong.atlas.png',
      path: `${PET_RIG_ATLAS_DIR}/pu-tong.atlas.png`,
      width: 1024,
      height: 512,
      bytes: 146108,
      sha256: '5f0fef12ee441dd9fd927d463d6766fd0a2eb848affe220bebf0ca86b223f99a',
    },
    parts:     [
      {
        "id": "shadow",
        "role": "shadow",
        "symbol": "part-shadow",
        "zIndex": 0,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 0,
          "y": 0,
          "width": 178,
          "height": 42
        },
        "bounds": {
          "x": 158,
          "y": 471,
          "width": 162,
          "height": 26
        },
        "localOrigin": {
          "x": 150,
          "y": 463
        },
        "pivot": {
          "x": 238,
          "y": 483
        }
      },
      {
        "id": "tail",
        "role": "tail",
        "symbol": "part-tail",
        "zIndex": 10,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 182,
          "y": 0,
          "width": 64,
          "height": 63
        },
        "bounds": {
          "x": 323,
          "y": 314,
          "width": 48,
          "height": 47
        },
        "localOrigin": {
          "x": 315,
          "y": 306
        },
        "pivot": {
          "x": 329,
          "y": 337
        }
      },
      {
        "id": "ear-left",
        "role": "leaf-ear",
        "symbol": "part-ear-left",
        "zIndex": 20,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 250,
          "y": 0,
          "width": 107,
          "height": 139
        },
        "bounds": {
          "x": 150,
          "y": 31,
          "width": 91,
          "height": 123
        },
        "localOrigin": {
          "x": 142,
          "y": 23
        },
        "pivot": {
          "x": 225,
          "y": 139
        }
      },
      {
        "id": "ear-right",
        "role": "leaf-ear",
        "symbol": "part-ear-right",
        "zIndex": 20,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 361,
          "y": 0,
          "width": 127,
          "height": 132
        },
        "bounds": {
          "x": 256,
          "y": 57,
          "width": 111,
          "height": 116
        },
        "localOrigin": {
          "x": 248,
          "y": 49
        },
        "pivot": {
          "x": 263,
          "y": 148
        }
      },
      {
        "id": "foot-left",
        "role": "foot",
        "symbol": "part-foot-left",
        "zIndex": 30,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 492,
          "y": 0,
          "width": 67,
          "height": 75
        },
        "bounds": {
          "x": 175,
          "y": 396,
          "width": 51,
          "height": 59
        },
        "localOrigin": {
          "x": 167,
          "y": 388
        },
        "pivot": {
          "x": 201,
          "y": 409
        }
      },
      {
        "id": "foot-right",
        "role": "foot",
        "symbol": "part-foot-right",
        "zIndex": 30,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 563,
          "y": 0,
          "width": 57,
          "height": 68
        },
        "bounds": {
          "x": 270,
          "y": 399,
          "width": 41,
          "height": 52
        },
        "localOrigin": {
          "x": 262,
          "y": 391
        },
        "pivot": {
          "x": 286,
          "y": 411
        }
      },
      {
        "id": "body",
        "role": "body",
        "symbol": "part-body",
        "zIndex": 40,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 624,
          "y": 0,
          "width": 215,
          "height": 316
        },
        "bounds": {
          "x": 142,
          "y": 128,
          "width": 199,
          "height": 300
        },
        "localOrigin": {
          "x": 134,
          "y": 120
        },
        "pivot": {
          "x": 238,
          "y": 276
        }
      },
      {
        "id": "head",
        "role": "head",
        "symbol": "part-head",
        "zIndex": 50,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 843,
          "y": 0,
          "width": 171,
          "height": 161
        },
        "bounds": {
          "x": 163,
          "y": 158,
          "width": 155,
          "height": 145
        },
        "localOrigin": {
          "x": 155,
          "y": 150
        },
        "pivot": {
          "x": 239,
          "y": 263
        }
      },
      {
        "id": "expression-joy",
        "role": "expression",
        "symbol": "part-expression-joy",
        "zIndex": 51,
        "keyPose": false,
        "initialOpacity": 0,
        "sourceRect": {
          "x": 0,
          "y": 320,
          "width": 184,
          "height": 192
        },
        "bounds": {
          "x": 157,
          "y": 158,
          "width": 168,
          "height": 176
        },
        "localOrigin": {
          "x": 149,
          "y": 150
        },
        "pivot": {
          "x": 239,
          "y": 263
        }
      }
    ],
  },
  'dou-hao-wei': {
    petId: 'dou-hao-wei',
    name: '逗号尾',
    atlas: {
      file: 'dou-hao-wei.atlas.png',
      path: `${PET_RIG_ATLAS_DIR}/dou-hao-wei.atlas.png`,
      width: 1024,
      height: 1200,
      bytes: 545798,
      sha256: '1db766b6764bba60dba34d12af97e28e5be3f58cc9658a8114b72056b21675a7',
    },
    parts:     [
      {
        "id": "shadow",
        "role": "shadow",
        "symbol": "part-shadow",
        "zIndex": 0,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 0,
          "y": 0,
          "width": 353,
          "height": 85
        },
        "bounds": {
          "x": 74,
          "y": 405,
          "width": 337,
          "height": 69
        },
        "localOrigin": {
          "x": 66,
          "y": 397
        },
        "pivot": {
          "x": 241,
          "y": 453
        }
      },
      {
        "id": "tail",
        "role": "tail",
        "symbol": "part-tail",
        "zIndex": 10,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 357,
          "y": 0,
          "width": 207,
          "height": 323
        },
        "bounds": {
          "x": 290,
          "y": 31,
          "width": 191,
          "height": 307
        },
        "localOrigin": {
          "x": 282,
          "y": 23
        },
        "pivot": {
          "x": 330,
          "y": 334
        }
      },
      {
        "id": "fin-left",
        "role": "fin",
        "symbol": "part-fin-left",
        "zIndex": 20,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 568,
          "y": 0,
          "width": 122,
          "height": 123
        },
        "bounds": {
          "x": 28,
          "y": 34,
          "width": 106,
          "height": 107
        },
        "localOrigin": {
          "x": 20,
          "y": 26
        },
        "pivot": {
          "x": 132,
          "y": 133
        }
      },
      {
        "id": "fin-right",
        "role": "fin",
        "symbol": "part-fin-right",
        "zIndex": 20,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 694,
          "y": 0,
          "width": 122,
          "height": 123
        },
        "bounds": {
          "x": 348,
          "y": 34,
          "width": 106,
          "height": 107
        },
        "localOrigin": {
          "x": 340,
          "y": 26
        },
        "pivot": {
          "x": 352,
          "y": 133
        }
      },
      {
        "id": "foot-rear-left",
        "role": "foot",
        "symbol": "part-foot-rear-left",
        "zIndex": 30,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 820,
          "y": 0,
          "width": 96,
          "height": 132
        },
        "bounds": {
          "x": 65,
          "y": 300,
          "width": 80,
          "height": 116
        },
        "localOrigin": {
          "x": 57,
          "y": 292
        },
        "pivot": {
          "x": 108,
          "y": 398
        }
      },
      {
        "id": "foot-rear-right",
        "role": "foot",
        "symbol": "part-foot-rear-right",
        "zIndex": 30,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 920,
          "y": 0,
          "width": 96,
          "height": 132
        },
        "bounds": {
          "x": 337,
          "y": 300,
          "width": 80,
          "height": 116
        },
        "localOrigin": {
          "x": 329,
          "y": 292
        },
        "pivot": {
          "x": 403,
          "y": 398
        }
      },
      {
        "id": "foot-front-left",
        "role": "foot",
        "symbol": "part-foot-front-left",
        "zIndex": 30,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 0,
          "y": 327,
          "width": 102,
          "height": 132
        },
        "bounds": {
          "x": 131,
          "y": 344,
          "width": 86,
          "height": 116
        },
        "localOrigin": {
          "x": 123,
          "y": 336
        },
        "pivot": {
          "x": 178,
          "y": 447
        }
      },
      {
        "id": "foot-front-right",
        "role": "foot",
        "symbol": "part-foot-front-right",
        "zIndex": 30,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 106,
          "y": 327,
          "width": 102,
          "height": 132
        },
        "bounds": {
          "x": 265,
          "y": 344,
          "width": 86,
          "height": 116
        },
        "localOrigin": {
          "x": 257,
          "y": 336
        },
        "pivot": {
          "x": 306,
          "y": 447
        }
      },
      {
        "id": "body",
        "role": "body",
        "symbol": "part-body",
        "zIndex": 40,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 212,
          "y": 327,
          "width": 357,
          "height": 351
        },
        "bounds": {
          "x": 71,
          "y": 64,
          "width": 341,
          "height": 335
        },
        "localOrigin": {
          "x": 63,
          "y": 56
        },
        "pivot": {
          "x": 241,
          "y": 229
        }
      },
      {
        "id": "head",
        "role": "head",
        "symbol": "part-head",
        "zIndex": 50,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 573,
          "y": 327,
          "width": 260,
          "height": 177
        },
        "bounds": {
          "x": 119,
          "y": 149,
          "width": 244,
          "height": 161
        },
        "localOrigin": {
          "x": 111,
          "y": 141
        },
        "pivot": {
          "x": 241,
          "y": 246
        }
      },
      {
        "id": "expression-joy",
        "role": "expression",
        "symbol": "part-expression-joy",
        "zIndex": 51,
        "keyPose": false,
        "initialOpacity": 0,
        "sourceRect": {
          "x": 0,
          "y": 682,
          "width": 256,
          "height": 224
        },
        "bounds": {
          "x": 121,
          "y": 141,
          "width": 240,
          "height": 208
        },
        "localOrigin": {
          "x": 113,
          "y": 133
        },
        "pivot": {
          "x": 241,
          "y": 246
        }
      },
      {
        "id": "pose-side-shadow",
        "role": "shadow",
        "symbol": "part-pose-side-shadow",
        "zIndex": 1,
        "keyPose": true,
        "initialOpacity": 0,
        "sourceRect": {
          "x": 260,
          "y": 682,
          "width": 377,
          "height": 51
        },
        "bounds": {
          "x": 71,
          "y": 426,
          "width": 361,
          "height": 35
        },
        "localOrigin": {
          "x": 63,
          "y": 418
        },
        "pivot": {
          "x": 249,
          "y": 442
        }
      },
      {
        "id": "pose-side-tail",
        "role": "tail",
        "symbol": "part-pose-side-tail",
        "zIndex": 11,
        "keyPose": true,
        "initialOpacity": 0,
        "sourceRect": {
          "x": 641,
          "y": 682,
          "width": 170,
          "height": 244
        },
        "bounds": {
          "x": 20,
          "y": 34,
          "width": 154,
          "height": 228
        },
        "localOrigin": {
          "x": 12,
          "y": 26
        },
        "pivot": {
          "x": 147,
          "y": 239
        }
      },
      {
        "id": "pose-side-fins",
        "role": "fin",
        "symbol": "part-pose-side-fins",
        "zIndex": 21,
        "keyPose": true,
        "initialOpacity": 0,
        "sourceRect": {
          "x": 815,
          "y": 682,
          "width": 183,
          "height": 101
        },
        "bounds": {
          "x": 283,
          "y": 42,
          "width": 167,
          "height": 85
        },
        "localOrigin": {
          "x": 275,
          "y": 34
        },
        "pivot": {
          "x": 375,
          "y": 83
        }
      },
      {
        "id": "pose-side-feet",
        "role": "foot",
        "symbol": "part-pose-side-feet",
        "zIndex": 31,
        "keyPose": true,
        "initialOpacity": 0,
        "sourceRect": {
          "x": 0,
          "y": 930,
          "width": 316,
          "height": 176
        },
        "bounds": {
          "x": 105,
          "y": 284,
          "width": 300,
          "height": 160
        },
        "localOrigin": {
          "x": 97,
          "y": 276
        },
        "pivot": {
          "x": 258,
          "y": 405
        }
      },
      {
        "id": "pose-side-body",
        "role": "body",
        "symbol": "part-pose-side-body",
        "zIndex": 41,
        "keyPose": true,
        "initialOpacity": 0,
        "sourceRect": {
          "x": 320,
          "y": 930,
          "width": 392,
          "height": 269
        },
        "bounds": {
          "x": 81,
          "y": 94,
          "width": 376,
          "height": 253
        },
        "localOrigin": {
          "x": 73,
          "y": 86
        },
        "pivot": {
          "x": 260,
          "y": 216
        }
      },
      {
        "id": "pose-side-head",
        "role": "head",
        "symbol": "part-pose-side-head",
        "zIndex": 51,
        "keyPose": true,
        "initialOpacity": 0,
        "sourceRect": {
          "x": 716,
          "y": 930,
          "width": 126,
          "height": 141
        },
        "bounds": {
          "x": 347,
          "y": 123,
          "width": 110,
          "height": 125
        },
        "localOrigin": {
          "x": 339,
          "y": 115
        },
        "pivot": {
          "x": 422,
          "y": 185
        }
      }
    ],
  },
  'tuan-yi-zai': {
    petId: 'tuan-yi-zai',
    name: '团翼仔',
    atlas: {
      file: 'tuan-yi-zai.atlas.png',
      path: `${PET_RIG_ATLAS_DIR}/tuan-yi-zai.atlas.png`,
      width: 1024,
      height: 688,
      bytes: 311788,
      sha256: '69425b9e45fdcaba678deea3c86a159e9e8a1a5ae0f15b51ee557d9ab482d029',
    },
    parts:     [
      {
        "id": "shadow",
        "role": "shadow",
        "symbol": "part-shadow",
        "zIndex": 0,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 0,
          "y": 0,
          "width": 316,
          "height": 83
        },
        "bounds": {
          "x": 98,
          "y": 415,
          "width": 300,
          "height": 67
        },
        "localOrigin": {
          "x": 90,
          "y": 407
        },
        "pivot": {
          "x": 248,
          "y": 460
        }
      },
      {
        "id": "wing-left",
        "role": "wing",
        "symbol": "part-wing-left",
        "zIndex": 20,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 320,
          "y": 0,
          "width": 148,
          "height": 267
        },
        "bounds": {
          "x": 44,
          "y": 62,
          "width": 132,
          "height": 251
        },
        "localOrigin": {
          "x": 36,
          "y": 54
        },
        "pivot": {
          "x": 168,
          "y": 114
        }
      },
      {
        "id": "wing-right",
        "role": "wing",
        "symbol": "part-wing-right",
        "zIndex": 20,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 472,
          "y": 0,
          "width": 148,
          "height": 267
        },
        "bounds": {
          "x": 320,
          "y": 62,
          "width": 132,
          "height": 251
        },
        "localOrigin": {
          "x": 312,
          "y": 54
        },
        "pivot": {
          "x": 328,
          "y": 114
        }
      },
      {
        "id": "foot-left",
        "role": "foot",
        "symbol": "part-foot-left",
        "zIndex": 30,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 624,
          "y": 0,
          "width": 79,
          "height": 90
        },
        "bounds": {
          "x": 177,
          "y": 336,
          "width": 63,
          "height": 74
        },
        "localOrigin": {
          "x": 169,
          "y": 328
        },
        "pivot": {
          "x": 203,
          "y": 348
        }
      },
      {
        "id": "foot-right",
        "role": "foot",
        "symbol": "part-foot-right",
        "zIndex": 30,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 707,
          "y": 0,
          "width": 74,
          "height": 86
        },
        "bounds": {
          "x": 275,
          "y": 336,
          "width": 58,
          "height": 70
        },
        "localOrigin": {
          "x": 267,
          "y": 328
        },
        "pivot": {
          "x": 298,
          "y": 348
        }
      },
      {
        "id": "body",
        "role": "body",
        "symbol": "part-body",
        "zIndex": 40,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 0,
          "y": 271,
          "width": 258,
          "height": 375
        },
        "bounds": {
          "x": 134,
          "y": 18,
          "width": 242,
          "height": 359
        },
        "localOrigin": {
          "x": 126,
          "y": 10
        },
        "pivot": {
          "x": 248,
          "y": 201
        }
      },
      {
        "id": "head",
        "role": "head",
        "symbol": "part-head",
        "zIndex": 50,
        "keyPose": false,
        "initialOpacity": 1,
        "sourceRect": {
          "x": 262,
          "y": 271,
          "width": 191,
          "height": 150
        },
        "bounds": {
          "x": 161,
          "y": 141,
          "width": 175,
          "height": 134
        },
        "localOrigin": {
          "x": 153,
          "y": 133
        },
        "pivot": {
          "x": 248,
          "y": 201
        }
      },
      {
        "id": "expression-joy",
        "role": "expression",
        "symbol": "part-expression-joy",
        "zIndex": 51,
        "keyPose": false,
        "initialOpacity": 0,
        "sourceRect": {
          "x": 457,
          "y": 271,
          "width": 190,
          "height": 204
        },
        "bounds": {
          "x": 161,
          "y": 124,
          "width": 174,
          "height": 188
        },
        "localOrigin": {
          "x": 153,
          "y": 116
        },
        "pivot": {
          "x": 248,
          "y": 201
        }
      },
      {
        "id": "pose-ring-wing-left",
        "role": "wing",
        "symbol": "part-pose-ring-wing-left",
        "zIndex": 25,
        "keyPose": true,
        "initialOpacity": 0,
        "sourceRect": {
          "x": 651,
          "y": 271,
          "width": 184,
          "height": 413
        },
        "bounds": {
          "x": 85,
          "y": 82,
          "width": 168,
          "height": 397
        },
        "localOrigin": {
          "x": 77,
          "y": 74
        },
        "pivot": {
          "x": 249,
          "y": 280
        }
      },
      {
        "id": "pose-ring-wing-right",
        "role": "wing",
        "symbol": "part-pose-ring-wing-right",
        "zIndex": 25,
        "keyPose": true,
        "initialOpacity": 0,
        "sourceRect": {
          "x": 839,
          "y": 271,
          "width": 184,
          "height": 413
        },
        "bounds": {
          "x": 246,
          "y": 82,
          "width": 168,
          "height": 397
        },
        "localOrigin": {
          "x": 238,
          "y": 74
        },
        "pivot": {
          "x": 249,
          "y": 280
        }
      }
    ],
  },
  },
};

/** 按 petId 查宠物清单；未知 id 返回 null，不猜测。 */
export function getPetRigPet(petId: string): PetRigPet | null {
  return PET_RIG_MANIFEST.pets[petId] ?? null;
}

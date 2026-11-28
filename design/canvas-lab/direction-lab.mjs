// Canvas Lab 薄适配层：真假足迹算法唯一实现位于生产共用 footprints.js。
// 保留既有 Lab import 路径与默认导出形状，禁止在此复制路径、随机或会话逻辑。
import {
  buildFootprintVM,
  createFootprintSession,
  restoreFootprintSession,
} from '../../miniprogram/utils/footprints.js';

export {
  FOOTPRINT_STYLE_KEY,
  LEVEL_GEOMETRY as LAB_LEVEL_GEOMETRY,
  LEVEL_GEOMETRY,
  DIRECTIONS,
  DIRECTION_LAB_VERSION,
  DIRECTION_LAB_VM_SCHEMA,
  DIRECTION_LAB_SESSION_SCHEMA,
  FOOTPRINT_VERSION,
  FOOTPRINT_VM_SCHEMA,
  FOOTPRINT_SESSION_SCHEMA,
  requiredPathCount,
  footprintLevelForBoard,
  footprintSeedForCards,
  directionFromDelta,
  isLegalFootprintPath,
  buildFootprintVM,
  createFootprintSession,
  restoreFootprintSession,
  createDirectionLabSession,
  restoreDirectionLabSession,
} from '../../miniprogram/utils/footprints.js';

export default {
  buildFootprintVM,
  createDirectionLabSession: createFootprintSession,
  restoreDirectionLabSession: restoreFootprintSession,
};

(function(){
var definitions={"assets/audio/manifest.js":function(require,module,exports){
"use strict";
// 生产音频唯一运行映射：精确 13 条；完整源元数据与 SHA-256 见同目录 manifest.json。
// 源清单：design/skill-lab/audio/manifest.json（15 条候选中选定 13 条）。
Object.defineProperty(exports, "__esModule", { value: true });
exports.BACKGROUND_MUSIC_ASSET_ID = exports.AUDIO_ASSETS = exports.AUDIO_ASSET_IDS = exports.AUDIO_SOURCE_MANIFEST = exports.AUDIO_MANIFEST_SCHEMA = void 0;
exports.getAudioAsset = getAudioAsset;
exports.AUDIO_MANIFEST_SCHEMA = 'memory-match.audio-runtime.v1';
exports.AUDIO_SOURCE_MANIFEST = 'design/skill-lab/audio/manifest.json';
exports.AUDIO_ASSET_IDS = [
    'bgm-floating-morning',
    'ui-tap',
    'card-flip',
    'match',
    'mismatch',
    'win',
    'redeem',
    'putong-cast',
    'putong-active',
    'douhaowei-cast',
    'douhaowei-active',
    'tuanyizai-cast',
    'tuanyizai-active',
];
/** 小程序包内绝对路径；另外两首候选 BGM 不在生产清单。 */
exports.AUDIO_ASSETS = [
    { id: 'bgm-floating-morning', src: '/assets/audio/bgm-floating-morning.mp3', group: 'bgm', loop: true },
    { id: 'ui-tap', src: '/assets/audio/ui-tap.mp3', group: 'sfx-basic', loop: false },
    { id: 'card-flip', src: '/assets/audio/card-flip.mp3', group: 'sfx-basic', loop: false },
    { id: 'match', src: '/assets/audio/match.mp3', group: 'sfx-basic', loop: false },
    { id: 'mismatch', src: '/assets/audio/mismatch.mp3', group: 'sfx-basic', loop: false },
    { id: 'win', src: '/assets/audio/win.mp3', group: 'sfx-basic', loop: false },
    { id: 'redeem', src: '/assets/audio/redeem.mp3', group: 'sfx-basic', loop: false },
    { id: 'putong-cast', src: '/assets/audio/putong-cast.mp3', group: 'sfx-pet', loop: false },
    { id: 'putong-active', src: '/assets/audio/putong-active.mp3', group: 'sfx-pet', loop: false },
    { id: 'douhaowei-cast', src: '/assets/audio/douhaowei-cast.mp3', group: 'sfx-pet', loop: false },
    { id: 'douhaowei-active', src: '/assets/audio/douhaowei-active.mp3', group: 'sfx-pet', loop: false },
    { id: 'tuanyizai-cast', src: '/assets/audio/tuanyizai-cast.mp3', group: 'sfx-pet', loop: false },
    { id: 'tuanyizai-active', src: '/assets/audio/tuanyizai-active.mp3', group: 'sfx-pet', loop: false },
];
exports.BACKGROUND_MUSIC_ASSET_ID = 'bgm-floating-morning';
function getAudioAsset(id) {
    return exports.AUDIO_ASSETS.find((asset) => asset.id === id) ?? null;
}

},
"assets/manifest.js":function(require,module,exports){
"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.MANIFEST_SYMBOL_COUNT = exports.SYMBOL_IMAGE_MAP = exports.FRUIT_FILE_NAMES = exports.MANIFEST_PET_COUNT = exports.PET_IMAGE_MAP = exports.PET_FILE_IDS = exports.PET_ASSET_DIR = exports.PUTONG_LEAF_SCAN_SEQUENCE = exports.PUTONG_LEAF_GAZE_SEQUENCE = exports.PUTONG_MOTION_IMAGE_MAP = exports.PUTONG_MOTION_ASSET_DIR = exports.COMPANION_IMAGE = exports.COMPANION_ASSET_DIR = exports.FRUIT_ASSET_DIR = void 0;
exports.isManifestPetId = isManifestPetId;
exports.petAssetImage = petAssetImage;
exports.isManifestSymbol = isManifestSymbol;
exports.symbolImage = symbolImage;
/** 水果 PNG 目录（miniprogram/assets/fruits）。 */
exports.FRUIT_ASSET_DIR = '/assets/fruits';
/** 蒲瞳陪伴 PNG 目录（miniprogram/assets/companion）。 */
exports.COMPANION_ASSET_DIR = '/assets/companion';
/** 蒲瞳正面漂浮 PNG（资产卡按 design/ui-prototype/putong-companion.svg 同款产出）。 */
exports.COMPANION_IMAGE = '/assets/companion/putong.png';
/** 蒲瞳原创枝桠 / 藤蔓分镜 PNG 目录（源：design/skill-lab/motion-assets/putong）。 */
exports.PUTONG_MOTION_ASSET_DIR = '/assets/motion/putong';
/**
 * 实验室评审通过的 7 张透明 PNG 唯一 id → 包内路径映射。
 * 文件必须从上述实验室目录逐字节复制；尺寸与源 SHA-256 由 runtime-assets 测试交叉锁定。
 */
exports.PUTONG_MOTION_IMAGE_MAP = {
    'leaf-gaze-stage-1': `${exports.PUTONG_MOTION_ASSET_DIR}/leaf-gaze-stage-1.png`,
    'leaf-gaze-stage-2': `${exports.PUTONG_MOTION_ASSET_DIR}/leaf-gaze-stage-2.png`,
    'leaf-gaze-stage-3': `${exports.PUTONG_MOTION_ASSET_DIR}/leaf-gaze-stage-3.png`,
    'leaf-scan-stage-1': `${exports.PUTONG_MOTION_ASSET_DIR}/leaf-scan-stage-1.png`,
    'leaf-scan-stage-2': `${exports.PUTONG_MOTION_ASSET_DIR}/leaf-scan-stage-2.png`,
    'leaf-scan-stage-3': `${exports.PUTONG_MOTION_ASSET_DIR}/leaf-scan-stage-3.png`,
    'leaf-print': `${exports.PUTONG_MOTION_ASSET_DIR}/leaf-print.png`,
};
/** petMotion=leaf-gaze：萌芽 → 抽条 → 成荫（全部在 casting/active 同一节点上演进）。 */
exports.PUTONG_LEAF_GAZE_SEQUENCE = [
    exports.PUTONG_MOTION_IMAGE_MAP['leaf-gaze-stage-1'],
    exports.PUTONG_MOTION_IMAGE_MAP['leaf-gaze-stage-2'],
    exports.PUTONG_MOTION_IMAGE_MAP['leaf-gaze-stage-3'],
];
/** boardTheme=leaf-scan：入帧 → 缠边 → 满缠 → 退去留下最终叶印。 */
exports.PUTONG_LEAF_SCAN_SEQUENCE = [
    exports.PUTONG_MOTION_IMAGE_MAP['leaf-scan-stage-1'],
    exports.PUTONG_MOTION_IMAGE_MAP['leaf-scan-stage-2'],
    exports.PUTONG_MOTION_IMAGE_MAP['leaf-scan-stage-3'],
    exports.PUTONG_MOTION_IMAGE_MAP['leaf-print'],
];
/** 三宠 PNG 目录（miniprogram/assets/pets）。 */
exports.PET_ASSET_DIR = '/assets/pets';
/** 三宠清单 id（与 utils/pets.ts PET_CATALOG 的 id 集合与顺序一致，固定）。 */
exports.PET_FILE_IDS = [
    'pu-tong',
    'dou-hao-wei',
    'tuan-yi-zai',
];
/** 三宠唯一 id → PNG 路径映射（包内只放 PNG；设计源与预览在 design/runtime-assets/pets）。 */
exports.PET_IMAGE_MAP = {
    'pu-tong': `${exports.PET_ASSET_DIR}/pu-tong.png`,
    'dou-hao-wei': `${exports.PET_ASSET_DIR}/dou-hao-wei.png`,
    'tuan-yi-zai': `${exports.PET_ASSET_DIR}/tuan-yi-zai.png`,
};
/** 三宠清单项数（3）。 */
exports.MANIFEST_PET_COUNT = 3;
/** 宠物 id 是否在三宠清单内。 */
function isManifestPetId(petId) {
    return Object.prototype.hasOwnProperty.call(exports.PET_IMAGE_MAP, petId);
}
/** 取三宠 PNG 路径；清单外 id 返回 null（调用方回退空宠物位，不渲染 image）。 */
function petAssetImage(petId) {
    const path = exports.PET_IMAGE_MAP[petId];
    return path === undefined ? null : path;
}
/** 15 个水果文件名（固定，资产卡不得增删改）。 */
exports.FRUIT_FILE_NAMES = [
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
];
/** 15 项 emoji → PNG 唯一映射（键集合与顺序严格等于 game.ts SYMBOL_POOL）。 */
exports.SYMBOL_IMAGE_MAP = {
    '🍎': `${exports.FRUIT_ASSET_DIR}/apple.png`,
    '🍐': `${exports.FRUIT_ASSET_DIR}/pear.png`,
    '🍊': `${exports.FRUIT_ASSET_DIR}/orange.png`,
    '🍋': `${exports.FRUIT_ASSET_DIR}/lemon.png`,
    '🍌': `${exports.FRUIT_ASSET_DIR}/banana.png`,
    '🍉': `${exports.FRUIT_ASSET_DIR}/watermelon.png`,
    '🍇': `${exports.FRUIT_ASSET_DIR}/grapes.png`,
    '🍓': `${exports.FRUIT_ASSET_DIR}/strawberry.png`,
    '🍍': `${exports.FRUIT_ASSET_DIR}/pineapple.png`,
    '🥝': `${exports.FRUIT_ASSET_DIR}/kiwi.png`,
    '🍒': `${exports.FRUIT_ASSET_DIR}/cherries.png`,
    '🥭': `${exports.FRUIT_ASSET_DIR}/mango.png`,
    '🍑': `${exports.FRUIT_ASSET_DIR}/peach.png`,
    '🥥': `${exports.FRUIT_ASSET_DIR}/coconut.png`,
    '🫐': `${exports.FRUIT_ASSET_DIR}/blueberry.png`,
};
/** 清单项数（15）；测试用它锁定 SYMBOL_POOL 的规模不变。 */
exports.MANIFEST_SYMBOL_COUNT = 15;
/** emoji 是否在清单内。 */
function isManifestSymbol(symbol) {
    return Object.prototype.hasOwnProperty.call(exports.SYMBOL_IMAGE_MAP, symbol);
}
/** 取 emoji 对应 PNG 路径；清单外符号返回 null（调用方回退显示 emoji 文本）。 */
function symbolImage(symbol) {
    const path = exports.SYMBOL_IMAGE_MAP[symbol];
    return path === undefined ? null : path;
}

},
"components/canvas-stage/direction-renderer.js":function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.directionGeometry = directionGeometry;
exports.renderDirectionSkill = renderDirectionSkill;
const scene_frame_1 = require("./scene-frame");
const DIRECTION_GEOMETRY = {
    up: { x: 0, y: -1, angle: -Math.PI / 2 },
    down: { x: 0, y: 1, angle: Math.PI / 2 },
    left: { x: -1, y: 0, angle: Math.PI },
    right: { x: 1, y: 0, angle: 0 },
    'up-left': { x: -Math.SQRT1_2, y: -Math.SQRT1_2, angle: -Math.PI * 0.75 },
    'up-right': { x: Math.SQRT1_2, y: -Math.SQRT1_2, angle: -Math.PI / 4 },
    'down-left': { x: -Math.SQRT1_2, y: Math.SQRT1_2, angle: Math.PI * 0.75 },
    'down-right': { x: Math.SQRT1_2, y: Math.SQRT1_2, angle: Math.PI / 4 },
};
function directionGeometry(direction) {
    return { ...DIRECTION_GEOMETRY[direction] };
}
function directionCellCenter(frame, row, col) {
    const rect = (0, scene_frame_1.cardRectAt)(frame.layout, row * frame.board.columns + col);
    if (rect === null)
        return null;
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, rect };
}
function drawOverlayPaw(context, x, y, angle, alpha) {
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    context.globalAlpha = alpha;
    // 所有路径共用同一绘制样式；tracked/excluded 只改用户明确设置的透明度。
    context.fillStyle = '#f1d38a';
    context.beginPath();
    context.arc(0, 2, 4.5, 0, Math.PI * 2);
    context.fill();
    for (const toe of [-3, 0, 3]) {
        context.beginPath();
        context.arc(toe, -5, 1.6, 0, Math.PI * 2);
        context.fill();
    }
    context.restore();
}
/** 统一 overlay 只消费共享 VM + 会话状态，绝不读取 truth 或由位移推导真实终点。 */
function renderDirectionOverlay(frame, context) {
    const effect = frame.skill.effect;
    const overlay = frame.directionOverlay;
    if (effect?.kind !== 'direction' || overlay === null)
        return;
    const { vm, state } = overlay;
    const pet = (0, scene_frame_1.scenePetRigDestRect)(frame);
    const compassX = pet.x + pet.width / 2;
    const compassY = pet.y + pet.height / 2;
    const progress = frame.reducedMotion || state.phase === 'complete'
        ? 1
        : Math.min(1, Math.max(0, state.elapsedMs / Math.max(1, state.durationMs)));
    context.save();
    context.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.globalAlpha = 0.95;
    context.strokeStyle = '#d8cb83';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(compassX, compassY, Math.min(25, pet.width * 0.24), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.15, progress));
    context.stroke();
    context.fillStyle = '#fff4cf';
    context.font = '15px sans-serif';
    context.fillText(effect.arrow, compassX, compassY);
    if (frame.skill.phase !== 'casting') {
        for (const path of vm.paths) {
            const pathState = state.paths.find((entry) => entry.stableId === path.stableId);
            const alpha = pathState?.excluded === true ? 0.2 : pathState?.tracked === true ? 1 : 0.82;
            const landed = frame.reducedMotion || state.phase === 'complete'
                ? path.footprintCount
                : Math.min(path.footprintCount, Math.floor(progress * (path.footprintCount + 0.5)));
            for (let step = 1; step <= landed; step += 1) {
                const previous = path.cells[step - 1];
                const cell = path.cells[step];
                const from = directionCellCenter(frame, previous.row, previous.col);
                const to = directionCellCenter(frame, cell.row, cell.col);
                if (from === null || to === null)
                    continue;
                drawOverlayPaw(context, to.x, to.y, Math.atan2(to.y - from.y, to.x - from.x) + Math.PI / 2, alpha);
            }
            const endpoint = directionCellCenter(frame, path.endpointCell.row, path.endpointCell.col);
            if (endpoint !== null) {
                const revealed = state.revealed && state.truePathStableId === path.stableId;
                context.globalAlpha = alpha;
                context.strokeStyle = revealed ? '#fff4cf' : '#f1d38a';
                context.lineWidth = revealed ? 3 : 2;
                context.beginPath();
                context.arc(endpoint.x, endpoint.y - endpoint.rect.height * 0.39, revealed ? 8 : 6, 0, Math.PI * 2);
                context.stroke();
            }
        }
    }
    context.globalAlpha = 1;
    context.font = '11px sans-serif';
    context.fillStyle = '#edf5ed';
    context.fillText(`${effect.directionLabel} · ${effect.footprintCount}步`, compassX, compassY + pet.height * 0.38);
    context.restore();
}
/** 罗盘从宠物蓄力定向，脚印沿 rowDelta/columnDelta 的真实网格路径逐个落下。 */
function renderDirectionSkill(frame, context) {
    const effect = frame.skill.effect;
    if (effect?.kind !== 'direction' || !['casting', 'active', 'resolve'].includes(frame.skill.phase))
        return;
    if (frame.directionOverlay !== null) {
        renderDirectionOverlay(frame, context);
        return;
    }
    // 旧单路径 effect 的兼容回退；生产共享 VM 永不进入此答案几何分支。
    if (frame.petRig?.choreography === undefined) {
        if (frame.skill.phase !== 'active')
            return;
        const anchorIndex = frame.board.cards.findIndex((card) => card.id === effect.anchorId);
        const anchor = (0, scene_frame_1.cardRectAt)(frame.layout, anchorIndex);
        if (anchor === null)
            return;
        const vector = directionGeometry(effect.direction);
        const centerX = anchor.x + anchor.width / 2;
        const centerY = anchor.y + anchor.height / 2;
        const stride = Math.max(18, Math.min(anchor.width, anchor.height) * 0.3);
        context.save();
        context.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        for (let index = 0; index < effect.footprintCount; index += 1) {
            const distance = stride * (index + 1);
            const pulse = frame.reducedMotion ? 1 : 0.65 + Math.sin(frame.timestamp / 160 - index) * 0.25;
            context.globalAlpha = Math.max(0.25, pulse);
            context.fillStyle = '#f1d38a';
            context.font = `${Math.max(18, stride * 0.65)}px sans-serif`;
            context.save();
            context.translate(centerX + vector.x * distance, centerY + vector.y * distance);
            context.rotate(vector.angle);
            context.fillText('⌁', 0, 0);
            context.restore();
        }
        const board = frame.layout.board;
        const compassX = board.left + board.width - 30;
        const compassY = frame.layout.safeAreaTop + board.top + 30;
        context.globalAlpha = frame.reducedMotion ? 0.95 : 0.75 + Math.sin(frame.timestamp / 180) * 0.15;
        context.strokeStyle = '#d8cb83';
        context.lineWidth = 2;
        context.beginPath();
        context.arc(compassX, compassY, 23, 0, Math.PI * 2);
        context.stroke();
        context.fillStyle = '#fff4cf';
        context.font = '22px sans-serif';
        context.fillText(effect.arrow, compassX, compassY);
        context.globalAlpha = 1;
        context.font = '12px sans-serif';
        context.textAlign = 'right';
        context.fillStyle = '#edf5ed';
        context.fillText(`${effect.directionLabel} · ${effect.footprintCount}步 · Δ行${effect.rowDelta} Δ列${effect.columnDelta}`, board.left + board.width - 6, frame.layout.safeAreaTop + board.top + 62);
        context.restore();
        return;
    }
    const anchorIndex = frame.board.cards.findIndex((card) => card.id === effect.anchorId);
    const targetIndex = anchorIndex + effect.rowDelta * frame.board.columns + effect.columnDelta;
    const anchor = (0, scene_frame_1.cardRectAt)(frame.layout, anchorIndex);
    const target = (0, scene_frame_1.cardRectAt)(frame.layout, targetIndex);
    if (anchor === null || target === null)
        return;
    const choreography = frame.petRig?.choreography;
    const progress = frame.reducedMotion ? 1 : choreography === undefined ? 0.72 : Math.min(1, Math.max(0, (choreography.timestamp - choreography.startedAt) / Math.max(1, choreography.durationMs)));
    const vector = directionGeometry(effect.direction);
    const pet = (0, scene_frame_1.scenePetRigDestRect)(frame);
    const compassX = pet.x + pet.width / 2;
    const compassY = pet.y + pet.height / 2;
    context.save();
    context.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    // 罗盘指针只在宠物安全区内旋转；蓄力时外弧逐步充能。
    context.globalAlpha = 0.95;
    context.strokeStyle = '#d8cb83';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(compassX, compassY, Math.min(25, pet.width * 0.24), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.15, progress));
    context.stroke();
    context.save();
    context.translate(compassX, compassY);
    context.rotate(vector.angle);
    context.fillStyle = '#fff4cf';
    context.beginPath();
    context.moveTo(18, 0);
    context.lineTo(5, -6);
    context.lineTo(5, 6);
    context.lineTo(18, 0);
    context.fill();
    context.restore();
    context.fillStyle = '#fff4cf';
    context.font = '15px sans-serif';
    context.fillText(effect.arrow, compassX, compassY);
    if (frame.skill.phase !== 'casting') {
        const from = { x: anchor.x + anchor.width / 2, y: anchor.y + anchor.height / 2 };
        const to = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const landed = frame.reducedMotion || frame.skill.phase === 'resolve'
            ? effect.footprintCount : Math.min(effect.footprintCount, Math.floor(progress * (effect.footprintCount + 0.5)));
        for (let index = 0; index < landed; index += 1) {
            const t = (index + 1) / (effect.footprintCount + 1);
            const x = from.x + dx * t;
            const y = from.y + dy * t;
            context.save();
            context.translate(x, y);
            context.rotate(Math.atan2(dy, dx) + Math.PI / 2);
            context.globalAlpha = 0.9;
            context.fillStyle = '#f1d38a';
            context.beginPath();
            context.arc(0, 2, 4.5, 0, Math.PI * 2);
            context.fill();
            for (const toe of [-3, 0, 3]) {
                context.beginPath();
                context.arc(toe, -5, 1.6, 0, Math.PI * 2);
                context.fill();
            }
            context.restore();
        }
        context.globalAlpha = 0.8;
        context.strokeStyle = '#f1d38a';
        context.lineWidth = 2;
        context.beginPath();
        context.arc(to.x, to.y - target.height * 0.39, 6, 0, Math.PI * 2);
        context.stroke();
    }
    context.globalAlpha = 1;
    context.font = '11px sans-serif';
    context.fillStyle = '#edf5ed';
    context.fillText(`${effect.directionLabel} · ${effect.footprintCount}步`, compassX, compassY + pet.height * 0.38);
    context.restore();
}

},
"components/canvas-stage/pet-rig-renderer.js":function(require,module,exports){
"use strict";
// PetRig 部件渲染器：只消费 SceneFrame 中已计算的 petRig 绘制 VM。
// 不引用 design/canvas-assets/manifest，不读 GameState 或技能规则，
// 不推导姿势时间轴，也不创建 Image/RAF；reducedMotion 由适配器以静态终态
// VM 表达——这里逐部件按 zIndex 升序画透明切片，画什么完全由 VM 说了算。
Object.defineProperty(exports, "__esModule", { value: true });
exports.drawPetRig = drawPetRig;
const scene_frame_1 = require("./scene-frame");
function finite(value, fallback) {
    return value !== undefined && Number.isFinite(value) ? value : fallback;
}
function clamp01(value) {
    if (!Number.isFinite(value))
        return 0;
    return value < 0 ? 0 : value > 1 ? 1 : value;
}
/** zIndex 升序稳定排序：同值保持 VM 数组顺序。 */
function orderedByZIndex(parts) {
    return [...parts].sort((a, b) => a.zIndex - b.zIndex);
}
/**
 * 画一组透明部件。绘制基准与旧 drawPet 整图一致：companion 区域内
 * 边长 min(width, height, 96) 的居中正方形；rig 源 512² 正方形按比例映射进去。
 *
 * 坐标契约：sourceRect 与 pivot 均为 atlas 像素；translate 已由适配器烘焙
 * 图集打包偏移（localOrigin）与姿势位移。每个部件：
 * 1. translate 到枢轴目的地 = dest 原点 + (translate + pivot) * k；
 * 2. 绕该点 rotate（度）/scale；
 * 3. 9 参 drawImage 画切片，切片左上相对枢轴偏移 = (sourceRect - pivot) * k
 *    （translate 同时平移切片与枢轴，故在偏移中抵消——与设计侧
 *    「先移到 pivot+translate，旋转缩放，再移回」逐位等价）。
 *
 * 返回 false（无部件/atlas 未预加载/区域不可用）时调用方回退 petImage 整图。
 * 部件几何非法（非有限/非正宽高/枢轴非有限）单个跳过，不拖垮整只宠物。
 */
function drawPetRig(rig, frame, context, images) {
    const region = frame.layout.companion;
    if (region.width <= 0 || region.height <= 0)
        return false;
    const destination = rig.destRect ?? (0, scene_frame_1.scenePetRigDestRect)(frame);
    if (destination.width <= 0 || destination.height <= 0)
        return false;
    const parts = rig.parts;
    if (parts.length === 0)
        return false;
    const atlas = images.get(rig.atlasSrc);
    if (atlas === undefined)
        return false;
    const side = Math.min(destination.width, destination.height);
    if (side <= 0)
        return false;
    const destX = destination.x;
    const destY = destination.y;
    const k = side / scene_frame_1.SCENE_PET_RIG_SOURCE_SIZE;
    if (rig.spotlight !== undefined && !frame.reducedMotion) {
        const light = rig.spotlight;
        context.save();
        context.strokeStyle = '#f5d891';
        context.lineWidth = 2;
        context.globalAlpha = Math.max(0, Math.min(0.65, light.alpha));
        for (const factor of [1, 0.82]) {
            context.beginPath();
            context.arc(light.x, light.y, light.radius * factor, 0, Math.PI * 2);
            context.stroke();
        }
        context.restore();
    }
    for (const part of orderedByZIndex(parts)) {
        const opacity = clamp01(finite(part.opacity, 1));
        if (opacity <= 0)
            continue;
        const rect = part.sourceRect;
        if (!Number.isFinite(rect.x) ||
            !Number.isFinite(rect.y) ||
            !Number.isFinite(rect.width) ||
            !Number.isFinite(rect.height) ||
            rect.width <= 0 ||
            rect.height <= 0) {
            continue;
        }
        const pivot = part.pivot;
        if (!Number.isFinite(pivot.x) || !Number.isFinite(pivot.y))
            continue;
        const translateX = finite(part.translate?.x, 0);
        const translateY = finite(part.translate?.y, 0);
        const rotateDeg = finite(part.rotate, 0);
        const scaleX = finite(part.scale?.x, 1);
        const scaleY = finite(part.scale?.y, 1);
        context.save();
        context.translate(destX + (translateX + pivot.x) * k, destY + (translateY + pivot.y) * k);
        if (rotateDeg !== 0)
            context.rotate((rotateDeg * Math.PI) / 180);
        if (scaleX !== 1 || scaleY !== 1)
            context.scale(scaleX, scaleY);
        context.globalAlpha = opacity;
        context.drawImage(atlas, rect.x, rect.y, rect.width, rect.height, (rect.x - pivot.x) * k, (rect.y - pivot.y) * k, rect.width * k, rect.height * k);
        context.restore();
    }
    context.globalAlpha = 1;
    return true;
}

},
"components/canvas-stage/putong-renderer.js":function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PUTONG_CANVAS_IMAGE_SOURCES = void 0;
exports.renderPutongSkill = renderPutongSkill;
// 蒲瞳 Canvas 演出：只消费 SceneFrame 与既有七张 PNG，不推导候选答案。
const manifest_1 = require("../../assets/manifest");
const scene_frame_1 = require("./scene-frame");
exports.PUTONG_CANVAS_IMAGE_SOURCES = [
    ...manifest_1.PUTONG_LEAF_GAZE_SEQUENCE,
    ...manifest_1.PUTONG_LEAF_SCAN_SEQUENCE,
];
function sequenceIndex(frame, length, stepMs) {
    if (frame.reducedMotion)
        return length - 1;
    return Math.floor(Math.max(0, frame.timestamp) / stepMs) % length;
}
function drawContainedImage(context, images, source, rect) {
    const image = images.get(source);
    if (image === undefined)
        return;
    context.drawImage(image, rect.x, rect.y, rect.width, rect.height);
}
function choreographyProgress(frame) {
    const choreography = frame.petRig?.choreography;
    if (frame.reducedMotion)
        return 1;
    if (choreography === undefined)
        return frame.skill.phase === 'active' ? 0.72 : 0.12;
    return Math.min(1, Math.max(0, (choreography.timestamp - choreography.startedAt)
        / Math.max(1, choreography.durationMs)));
}
function cardEdge(rect, from) {
    const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    const dx = from.x - center.x;
    const dy = from.y - center.y;
    const scale = Math.min(dx === 0 ? Infinity : rect.width * 0.42 / Math.abs(dx), dy === 0 ? Infinity : rect.height * 0.42 / Math.abs(dy));
    return { x: center.x + dx * scale, y: center.y + dy * scale };
}
/** 宠物发起→真实 candidateIds 逐张边缘生长→扫描退去→角章；不遮水果中心。 */
function renderPutongSkill(frame, context, images) {
    const effect = frame.skill.effect;
    if (effect?.kind !== 'candidates')
        return;
    const phase = frame.skill.phase;
    if (phase !== 'casting' && phase !== 'active' && phase !== 'resolve')
        return;
    context.save();
    context.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
    context.globalAlpha = frame.reducedMotion ? 1 : 0.92;
    const companion = frame.layout.companion;
    const side = Math.min(companion.width, companion.height, 112);
    if (side > 0) {
        const gazeSource = manifest_1.PUTONG_LEAF_GAZE_SEQUENCE[sequenceIndex(frame, manifest_1.PUTONG_LEAF_GAZE_SEQUENCE.length, 180)];
        drawContainedImage(context, images, gazeSource, {
            x: companion.left + (companion.width - side) / 2,
            y: frame.layout.safeAreaTop + companion.top + (companion.height - side) / 2,
            width: side,
            height: side,
        });
    }
    // 未接入新版 choreography VM 的旧生产调用保持原七帧分镜契约。
    if (frame.petRig?.choreography === undefined) {
        if (phase === 'active') {
            const scanSource = manifest_1.PUTONG_LEAF_SCAN_SEQUENCE[sequenceIndex(frame, manifest_1.PUTONG_LEAF_SCAN_SEQUENCE.length, 220)];
            const candidates = new Set(effect.candidateIds);
            for (let index = 0; index < frame.board.cards.length; index += 1) {
                const card = frame.board.cards[index];
                const rect = (0, scene_frame_1.cardRectAt)(frame.layout, index);
                if (card === undefined || rect === null || !candidates.has(card.id))
                    continue;
                drawContainedImage(context, images, scanSource, rect);
                context.globalAlpha = 1;
                context.strokeStyle = '#b8e2ca';
                context.lineWidth = 2;
                context.strokeRect(rect.x + 3, rect.y + 3, rect.width - 6, rect.height - 6);
                context.fillStyle = '#edf5ed';
                context.font = '12px sans-serif';
                context.textAlign = 'right';
                context.textBaseline = 'bottom';
                context.fillText('候选', rect.x + rect.width - 6, rect.y + rect.height - 5);
            }
        }
        context.restore();
        return;
    }
    if (phase === 'active' || phase === 'resolve' || frame.petRig?.choreography?.phase === 'resolve') {
        const pet = (0, scene_frame_1.scenePetRigDestRect)(frame);
        const from = { x: pet.x + pet.width / 2, y: pet.y + pet.height * 0.25 };
        const progress = choreographyProgress(frame);
        for (let order = 0; order < effect.candidateIds.length; order += 1) {
            const index = frame.board.cards.findIndex((card) => card.id === effect.candidateIds[order]);
            const rect = (0, scene_frame_1.cardRectAt)(frame.layout, index);
            if (rect === null)
                continue;
            const local = Math.min(1, Math.max(0, progress * effect.candidateIds.length - order));
            if (local <= 0)
                continue;
            const end = cardEdge(rect, from);
            const bend = (order % 2 ? -1 : 1) * Math.min(48, Math.abs(end.x - from.x) * 0.25 + 16);
            const control = { x: (from.x + end.x) / 2 + bend, y: (from.y + end.y) / 2 - 18 };
            // 二次贝塞尔按真实时间只绘制到 local；末点为候选卡边缘而非水果中心。
            const points = [];
            for (let step = 0; step <= 20; step += 1) {
                const t = local * step / 20;
                points.push({ x: (1 - t) ** 2 * from.x + 2 * (1 - t) * t * control.x + t ** 2 * end.x,
                    y: (1 - t) ** 2 * from.y + 2 * (1 - t) * t * control.y + t ** 2 * end.y });
            }
            context.globalAlpha = frame.reducedMotion ? 0.65 : (local >= 1 ? 0.34 + 0.5 * (1 - progress) : 0.95);
            context.strokeStyle = order % 2 ? '#8fcf9e' : '#c0e3a8';
            context.lineWidth = 3;
            context.beginPath();
            context.moveTo(points[0].x, points[0].y);
            for (const point of points.slice(1))
                context.lineTo(point.x, point.y);
            context.stroke();
            // 每株两片小叶只落在路径边缘，不盖卡心。
            context.fillStyle = '#b8e2ca';
            for (const t of [0.45, 0.72]) {
                const point = points[Math.min(points.length - 1, Math.floor(t * local * 20))];
                context.beginPath();
                context.arc(point.x, point.y, 3.5, 0, Math.PI * 2);
                context.fill();
            }
            context.globalAlpha = 0.9;
            context.strokeStyle = '#b8e2ca';
            context.lineWidth = 1.5;
            context.strokeRect(rect.x + 3, rect.y + 3, rect.width - 6, rect.height - 6);
        }
    }
    context.restore();
}

},
"components/canvas-stage/renderer.js":function(require,module,exports){
"use strict";
// 原生 Canvas2D 纯渲染器：只读 SceneFrame、2D context 与预加载图片。
// 不知道 Page/GameState/存档，不创建 Image/RAF，也不解释或结算技能规则。
Object.defineProperty(exports, "__esModule", { value: true });
exports.Canvas2DRenderer = void 0;
exports.drawCardStamp = drawCardStamp;
exports.renderSceneFrame = renderSceneFrame;
const scene_frame_1 = require("./scene-frame");
const pet_rig_renderer_1 = require("./pet-rig-renderer");
const scene_theme_1 = require("./scene-theme");
function drawTable(frame, context) {
    const table = frame.layout.table;
    context.fillStyle = '#355e58';
    context.fillRect(table.left, frame.layout.safeAreaTop + table.top, table.width, table.height);
    context.strokeStyle = '#c9b477';
    context.lineWidth = 2;
    context.strokeRect(table.left + 1, frame.layout.safeAreaTop + table.top + 1, Math.max(0, table.width - 2), Math.max(0, table.height - 2));
}
function cardFill(frame, index, faceUp) {
    const card = frame.board.cards[index];
    if (faceUp)
        return '#fffaf0';
    if (card?.candidate === true)
        return '#426f68';
    return '#274f52';
}
function cardStroke(frame, index) {
    const card = frame.board.cards[index];
    if (card?.mismatch === true)
        return '#c9836f';
    if (card?.matched === true)
        return '#9ed7b4';
    if (card?.selected === true || card?.skillAnchor === true)
        return '#e2bd68';
    if (card?.candidate === true || card?.precise === true || card?.hint === true) {
        return '#b8e2ca';
    }
    return '#73968b';
}
function drawCardImage(context, images, source, rect) {
    const image = images.get(source);
    if (image === undefined)
        return false;
    const padding = Math.max(4, Math.min(rect.width, rect.height) * 0.14);
    const side = Math.max(0, Math.min(rect.width, rect.height) - padding * 2);
    context.drawImage(image, rect.x + (rect.width - side) / 2, rect.y + (rect.height - side) / 2, side, side);
    return true;
}
/** 翻面中的明暗压暗色：以 1-brightness 的透明度叠加在卡面上。 */
const CARD_FLIP_DIM_FILL = '#1d3430';
/**
 * 单卡绘制：faceUp 由调用方决定（翻面中按姿势的中间面传入，否则用 VM faceUp）。
 * rect 可以是缩放后的卡矩形（翻面围绕卡心 scale）。
 */
function drawCardFace(frame, context, images, index, rect, faceUp) {
    const card = frame.board.cards[index];
    if (card === undefined)
        return;
    context.globalAlpha = 1;
    context.fillStyle = cardFill(frame, index, faceUp);
    context.fillRect(rect.x, rect.y, rect.width, rect.height);
    context.strokeStyle = cardStroke(frame, index);
    context.lineWidth = card.selected || card.skillAnchor ? 3 : 2;
    context.strokeRect(rect.x + 1, rect.y + 1, Math.max(0, rect.width - 2), Math.max(0, rect.height - 2));
    if (faceUp) {
        const drawn = card.image !== '' && drawCardImage(context, images, card.image, rect);
        if (!drawn) {
            context.fillStyle = '#294b48';
            context.font = `${Math.max(16, frame.layout.board.cardFontSize)}px sans-serif`;
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillText(card.symbol, rect.x + rect.width / 2, rect.y + rect.height / 2);
        }
    }
    else {
        context.fillStyle = '#9fc2ae';
        const mark = Math.max(3, Math.min(rect.width, rect.height) * 0.07);
        context.fillRect(rect.x + rect.width / 2 - mark * 2, rect.y + rect.height / 2 - mark / 2, mark, mark);
        context.fillRect(rect.x + rect.width / 2 + mark, rect.y + rect.height / 2 - mark / 2, mark, mark);
    }
}
/** 角章避开水果中心；配对/扫描语义在 reducedMotion 也保留。 */
function drawCardStamp(context, rect, kind) {
    const x = rect.x + rect.width - 10;
    const y = rect.y + rect.height - 10;
    context.save();
    context.globalAlpha = 0.96;
    context.fillStyle = kind === 'leaf' ? '#b8e2ca' : '#f2d78c';
    context.strokeStyle = '#294b48';
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(x, y, 7, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = '#294b48';
    context.font = 'bold 10px sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(kind === 'leaf' ? '⌁' : '✓', x, y + 0.5);
    context.restore();
}
function drawCards(frame, context, images) {
    for (let index = 0; index < frame.board.cards.length; index += 1) {
        const card = frame.board.cards[index];
        const rect = (0, scene_frame_1.cardRectAt)(frame.layout, index);
        if (card === undefined || rect === null)
            continue;
        const pose = (0, scene_frame_1.sceneCardFlipPoseAt)(frame, card.id);
        const uniform = pose === null || (pose.scaleX === 1 && pose.scaleY === 1);
        const scaled = uniform ? rect : {
            x: rect.x + (rect.width - rect.width * pose.scaleX) / 2,
            y: rect.y + (rect.height - rect.height * pose.scaleY) / 2,
            width: rect.width * pose.scaleX, height: rect.height * pose.scaleY,
        };
        const performance = (0, scene_frame_1.sceneCardPerformanceAt)(frame, card.id);
        const dx = performance.dx + (0, scene_frame_1.sceneCardMismatchOffset)(frame, card.id);
        const moved = dx !== 0 || performance.dy !== 0 || performance.rotation !== 0;
        if (moved) {
            context.save();
            context.translate(scaled.x + scaled.width / 2 + dx, scaled.y + scaled.height / 2 + performance.dy);
            if (performance.rotation !== 0)
                context.rotate(performance.rotation);
        }
        const local = moved ? { ...scaled, x: -scaled.width / 2, y: -scaled.height / 2 } : scaled;
        drawCardFace(frame, context, images, index, local, pose?.faceUp ?? card.faceUp === true);
        if (pose !== null && pose.brightness < 1) {
            context.globalAlpha = 1 - pose.brightness;
            context.fillStyle = CARD_FLIP_DIM_FILL;
            context.fillRect(local.x, local.y, local.width, local.height);
            context.globalAlpha = 1;
        }
        if (moved)
            context.restore();
        if (performance.stamp !== null)
            drawCardStamp(context, scaled, performance.stamp);
    }
}
function drawPet(frame, context, images) {
    const region = frame.layout.companion;
    if (!frame.pet.hasPet || region.width <= 0 || region.height <= 0)
        return;
    // 优先 PetRig 部件渲染（已计算 VM）；rig 缺省/无部件/atlas 未预加载返回 false，
    // 立即回退既有 petImage 整图路径——旧调用与旧几何逐位保持。
    if (frame.petRig !== null && (0, pet_rig_renderer_1.drawPetRig)(frame.petRig, frame, context, images))
        return;
    const image = images.get(frame.pet.petImage);
    if (image === undefined)
        return;
    const destination = (0, scene_frame_1.scenePetRigDestRect)(frame);
    const side = Math.min(destination.width, destination.height);
    const moving = !frame.reducedMotion && frame.pet.petMotion !== 'idle'
        && (frame.skill.phase === 'casting' || frame.skill.phase === 'active');
    const offsetY = moving ? Math.sin(frame.timestamp / 180) * 2 : 0;
    context.globalAlpha = 1;
    context.drawImage(image, destination.x, destination.y + offsetY, side, side);
}
function drawSkillFrame(frame, context) {
    if (frame.skill.effect === null || frame.skill.phase !== 'active')
        return;
    const board = frame.layout.board;
    context.globalAlpha = frame.reducedMotion
        ? 0.55
        : 0.45 + (Math.sin(frame.timestamp / 160) + 1) * 0.15;
    context.strokeStyle = '#d8cb83';
    context.lineWidth = 3;
    context.strokeRect(board.left - 2, frame.layout.safeAreaTop + board.top - 2, board.width + 4, board.height + 4);
    context.globalAlpha = 1;
}
/** 每次调用只画一帧；节点像素尺寸由 StageHost 统一设置。 */
function renderSceneFrame(frame, context, images) {
    context.save();
    context.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
    context.clearRect(0, 0, frame.width, frame.height);
    // scene=null（缺省/未知）：保持既有 #edf5ed 背景逐位一致；否则画主题天空与结构。
    // 主题只改背景视觉，桌面/卡片/宠物/技能绘制与命中几何不受影响。
    if (frame.scene === null) {
        context.fillStyle = '#edf5ed';
        context.fillRect(0, 0, frame.width, frame.height);
    }
    else {
        (0, scene_theme_1.drawSceneTheme)(frame.scene, frame, context);
    }
    drawTable(frame, context);
    drawCards(frame, context, images);
    drawPet(frame, context, images);
    drawSkillFrame(frame, context);
    context.restore();
}
class Canvas2DRenderer {
    render(frame, context, images) {
        renderSceneFrame(frame, context, images);
    }
}
exports.Canvas2DRenderer = Canvas2DRenderer;

},
"components/canvas-stage/scene-frame.js":function(require,module,exports){
"use strict";
// Canvas 舞台的唯一帧输入：页面/展示组件先把业务状态转成 plain VM，
// 本模块只组合 VM、布局与帧参数，并提供无副作用的几何换算。
Object.defineProperty(exports, "__esModule", { value: true });
exports.footprintStableIdAtPoint = exports.SCENE_PET_RIG_SOURCE_SIZE = exports.SCENE_CARD_FLIP_DURATION_MS = void 0;
exports.createSceneDirectionOverlay = createSceneDirectionOverlay;
exports.scenePetRigDestRect = scenePetRigDestRect;
exports.buildSceneFrame = buildSceneFrame;
exports.withSceneTimestamp = withSceneTimestamp;
exports.withSceneViewport = withSceneViewport;
exports.scenePixelSize = scenePixelSize;
exports.scenePointToCanvasPixel = scenePointToCanvasPixel;
exports.sceneTouchToPoint = sceneTouchToPoint;
exports.cardRectAt = cardRectAt;
exports.cardIdAtPoint = cardIdAtPoint;
exports.directionPathStableIdAtPoint = directionPathStableIdAtPoint;
exports.sceneImageSources = sceneImageSources;
exports.sceneCardFlipPose = sceneCardFlipPose;
exports.sceneCardFlipPoseAt = sceneCardFlipPoseAt;
exports.sceneCardFlipPoseOngoing = sceneCardFlipPoseOngoing;
exports.sceneCardPerformanceAt = sceneCardPerformanceAt;
exports.sceneCardMismatchOffset = sceneCardMismatchOffset;
exports.sceneFrameNeedsContinuousFrames = sceneFrameNeedsContinuousFrames;
const scene_theme_1 = require("./scene-theme");
/** 旧 effect 没有会话时也能公开多路径；揭示身份只能来自真实会话 state。 */
function createSceneDirectionOverlay(vm, state, reducedMotion = false) {
    if (state !== undefined)
        return { vm, state };
    return {
        vm,
        state: {
            phase: 'performing',
            elapsedMs: 0,
            durationMs: 1200,
            animated: !reducedMotion,
            reducedMotion,
            revealed: false,
            truePathStableId: null,
            paths: vm.paths.map((path) => ({
                stableId: path.stableId,
                tracked: false,
                excluded: false,
            })),
            pathCount: vm.pathCount,
            resourceImpact: { energyDelta: 0, moveDelta: 0 },
        },
    };
}
/** 翻面时长契约：与 design/canvas-assets/cards/motion.js FLIP.durationMs 一致。 */
exports.SCENE_CARD_FLIP_DURATION_MS = 520;
/** 中点换面分数：线性 progress >= 0.5 恰好换一次面。 */
const SCENE_CARD_FLIP_MIDPOINT = 0.5;
/**
 * PetRig 部件渲染 VM：页面/浏览器 motion 适配器把已计算的部件状态转成 plain 数据，
 * Renderer 只消费、不推导——不读 design 图集清单、不推进姿势时间轴、不解释技能语义。
 * reducedMotion 由适配器以「静态终态 VM」表达（直接给终态 translate/rotate/scale/opacity）。
 */
/** rig 源坐标系边长（px）：与 design/canvas-assets/pet-rig manifest sourceFrame 的 512² 一致；
 * 部件 atlas 几何按该正方形映射到宠物绘制区（渲染层契约常量，非运行时读取）。 */
exports.SCENE_PET_RIG_SOURCE_SIZE = 512;
function rectCenter(rect) {
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}
/** 宠物放大只改 destRect，不改 companion/棋盘/命中几何；安全区含 10px 缓冲。 */
function scenePetRigDestRect(frame) {
    const region = frame.layout.companion;
    const side = Math.min(region.width, region.height, 96);
    const base = {
        x: region.left + (region.width - side) / 2,
        y: frame.layout.safeAreaTop + region.top + (region.height - side) / 2,
        width: side, height: side,
    };
    const rig = frame.petRig;
    if (rig === null || rig.destRect !== undefined)
        return rig?.destRect ?? base;
    if (frame.reducedMotion || (rig.phase !== 'casting' && rig.phase !== 'active' && rig.phase !== 'resolve'))
        return base;
    const duration = Math.max(1, rig.durationMs ?? 1);
    const progress = Math.min(1, Math.max(0, (rig.timeMs ?? 0) / duration));
    const scale = rig.phase === 'resolve' ? 1 + 0.28 * (1 - progress) : 1.26 + 0.06 * Math.sin(progress * Math.PI);
    const center = rectCenter(base);
    const board = frame.layout.board;
    const safe = {
        left: board.left - 10, right: board.left + board.width + 10,
        top: frame.layout.safeAreaTop + board.top - 10,
        bottom: frame.layout.safeAreaTop + board.top + board.height + 10,
    };
    // 从目标倍率向下收敛，确保 rotation/scale 前的外接框也不侵入棋盘安全区。
    let safeScale = 1;
    for (let step = 32; step >= 0; step -= 1) {
        const candidate = 1 + (scale - 1) * step / 32;
        const width = side * candidate;
        const rect = { x: center.x - width / 2, y: center.y - width / 2, width, height: width };
        if (rect.x + rect.width <= safe.left || rect.x >= safe.right
            || rect.y + rect.height <= safe.top || rect.y >= safe.bottom) {
            safeScale = candidate;
            break;
        }
    }
    return { x: center.x - side * safeScale / 2, y: center.y - side * safeScale / 2,
        width: side * safeScale, height: side * safeScale };
}
function positive(value, fallback) {
    return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}
function finite(value, fallback) {
    return value !== undefined && Number.isFinite(value) ? value : fallback;
}
function clamp01(value) {
    if (!Number.isFinite(value))
        return 0;
    return value < 0 ? 0 : value > 1 ? 1 : value;
}
/** easeInOutCubic：与 motion.js 唯一内置缓动逐位一致。 */
function easeInOutCubic(progress) {
    const t = clamp01(progress);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
function flipDuration(durationMs) {
    return durationMs !== undefined && Number.isFinite(durationMs) && durationMs > 0
        ? durationMs
        : exports.SCENE_CARD_FLIP_DURATION_MS;
}
/** 纯构建：不读取 GameState、不查询节点、不创建图片或 RAF。 */
function buildSceneFrame(input) {
    const effect = input.effect ?? null;
    const directionOverlay = input.directionOverlay !== undefined
        ? input.directionOverlay
        : effect?.kind === 'direction' && effect.footprints !== undefined
            ? createSceneDirectionOverlay(effect.footprints, undefined, input.reducedMotion === true)
            : null;
    return {
        board: input.board,
        pet: input.pet,
        skill: {
            phase: input.phase ?? input.board.phase,
            effect,
        },
        directionOverlay,
        layout: input.layout,
        width: positive(input.width, input.layout.viewportWidth),
        height: positive(input.height, input.layout.viewportHeight),
        dpr: positive(input.dpr, 1),
        reducedMotion: input.reducedMotion === true,
        timestamp: finite(input.timestamp, 0),
        scene: (0, scene_theme_1.normalizeSceneTheme)(input.scene),
        ambientMotion: input.ambientMotion === true,
        cardFlips: input.cardFlips ?? [],
        petRig: input.petRig ?? null,
    };
}
/** 帧更新同样保持不可变输入约定。 */
function withSceneTimestamp(frame, timestamp) {
    return { ...frame, timestamp: finite(timestamp, frame.timestamp) };
}
function withSceneViewport(frame, width, height, dpr) {
    return {
        ...frame,
        width: positive(width, frame.width),
        height: positive(height, frame.height),
        dpr: positive(dpr, frame.dpr),
    };
}
function scenePixelSize(frame) {
    return {
        width: Math.max(1, Math.round(frame.width * frame.dpr)),
        height: Math.max(1, Math.round(frame.height * frame.dpr)),
    };
}
/** 逻辑坐标 ↔ backing store 像素；触摸命中永远使用前者，避免 DPR 二次缩放。 */
function scenePointToCanvasPixel(point, frame) {
    return { x: point.x * frame.dpr, y: point.y * frame.dpr };
}
function sceneTouchToPoint(touch, frame) {
    if (!Number.isFinite(touch.x) || !Number.isFinite(touch.y))
        return null;
    if (touch.x < 0 || touch.y < 0 || touch.x >= frame.width || touch.y >= frame.height) {
        return null;
    }
    return { x: touch.x, y: touch.y };
}
/** 棋盘几何直接复用 GameLayout，y 加上原生 shell 的 safeAreaTop。 */
function cardRectAt(layout, index) {
    const board = layout.board;
    if (!Number.isInteger(index) || index < 0 || index >= board.cardCount)
        return null;
    const column = index % board.columns;
    const row = Math.floor(index / board.columns);
    return {
        x: board.left + column * (board.cardWidth + board.gapX),
        y: layout.safeAreaTop + board.top + row * (board.cardHeight + board.gapY),
        width: board.cardWidth,
        height: board.cardHeight,
    };
}
function cardIdAtPoint(frame, point) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y))
        return null;
    for (let index = 0; index < frame.board.cards.length; index += 1) {
        const rect = cardRectAt(frame.layout, index);
        if (rect === null)
            continue;
        if (point.x >= rect.x &&
            point.x < rect.x + rect.width &&
            point.y >= rect.y &&
            point.y < rect.y + rect.height) {
            return frame.board.cards[index]?.id ?? null;
        }
    }
    return null;
}
/** 足迹命中返回公开 stableId，不返回 endpointCardId、truth 或真假标记。 */
function directionPathStableIdAtPoint(frame, point) {
    const overlay = frame.directionOverlay;
    if (overlay === null || !Number.isFinite(point.x) || !Number.isFinite(point.y))
        return null;
    for (const path of overlay.vm.paths) {
        // 共同锚点属于所有路径，不作为某条路径的排他命中区。
        for (let cellIndex = 1; cellIndex < path.cells.length; cellIndex += 1) {
            const cell = path.cells[cellIndex];
            const rect = cardRectAt(frame.layout, cell.row * frame.board.columns + cell.col);
            if (rect === null)
                continue;
            const centerX = rect.x + rect.width / 2;
            const centerY = rect.y + rect.height / 2;
            const radius = Math.max(12, Math.min(rect.width, rect.height) * 0.38);
            if (Math.hypot(point.x - centerX, point.y - centerY) <= radius) {
                return path.stableId;
            }
        }
    }
    return null;
}
/** 语义别名：调用方可按 footprint 命名，不维护第二套命中算法。 */
exports.footprintStableIdAtPoint = directionPathStableIdAtPoint;
/** 预加载当前及后续翻牌可能使用的全部图片；Set 去重但不发起任何 I/O。 */
function sceneImageSources(frame) {
    const sources = new Set();
    for (const card of frame.board.cards) {
        if (card.image !== '')
            sources.add(card.image);
    }
    if (frame.pet.hasPet && frame.pet.petImage !== '')
        sources.add(frame.pet.petImage);
    // rig 存在时也预取 atlas（回退整图仍需要 petImage，两者都进图源清单）。
    if (frame.petRig !== null && frame.petRig.atlasSrc !== '')
        sources.add(frame.petRig.atlasSrc);
    return [...sources];
}
/**
 * 翻面姿势（纯函数，全部由 timestamp 推导，与 motion.js flipPose 同语义）：
 * 520ms easeInOutCubic、scaleX = |cos(pi * ease)|、线性 progress >= 0.5 恰好换一次面；
 * reducedMotion 立即终态：直接换到目标面、无缩放/明暗动画。
 */
function sceneCardFlipPose(flip, timestamp, reducedMotion) {
    const duration = flipDuration(flip.durationMs);
    const startFace = flip.startFace === 'front' ? 'front' : 'back';
    const rawElapsed = timestamp - flip.startedAt;
    const elapsed = Number.isFinite(rawElapsed) ? Math.max(0, rawElapsed) : 0;
    const progress = clamp01(elapsed / duration);
    const eased = easeInOutCubic(progress);
    const reduced = reducedMotion === true;
    const swapped = reduced || progress >= SCENE_CARD_FLIP_MIDPOINT;
    const face = swapped ? (startFace === 'back' ? 'front' : 'back') : startFace;
    const faceSwapCount = swapped ? 1 : 0;
    if (reduced) {
        return {
            cardId: flip.cardId,
            elapsedMs: elapsed,
            durationMs: duration,
            progress,
            eased,
            face,
            faceUp: face === 'front',
            scaleX: 1,
            scaleY: 1,
            brightness: 1,
            faceSwapCount,
            reducedMotion: true,
        };
    }
    const scaleX = Math.abs(Math.cos(Math.PI * eased));
    return {
        cardId: flip.cardId,
        elapsedMs: elapsed,
        durationMs: duration,
        progress,
        eased,
        face,
        faceUp: face === 'front',
        scaleX,
        scaleY: 1 - 0.08 * Math.sin(Math.PI * eased),
        brightness: 0.62 + 0.38 * scaleX,
        faceSwapCount,
        reducedMotion: false,
    };
}
/** 取某张卡当前的翻面姿势；无条目返回 null（缺 cardFlips 即原生渲染路径）。 */
function sceneCardFlipPoseAt(frame, cardId) {
    const flips = frame.cardFlips;
    if (flips === undefined)
        return null;
    for (const flip of flips) {
        if (flip.cardId === cardId) {
            return sceneCardFlipPose(flip, frame.timestamp, frame.reducedMotion);
        }
    }
    return null;
}
/** 翻面是否仍在驱动动画：未走完且非减少动态（终态帧按事件单帧收尾）。 */
function sceneCardFlipPoseOngoing(pose) {
    return !pose.reducedMotion && pose.progress < 1;
}
/** 三宠卡片几何演出：仅视觉 VM，cardRectAt/cardIdAtPoint 始终使用原布局。 */
function sceneCardPerformanceAt(frame, cardId) {
    const still = { dx: 0, dy: 0, rotation: 0, stamp: null, scanned: false, illuminated: 0 };
    const index = frame.board.cards.findIndex((card) => card.id === cardId);
    const card = frame.board.cards[index];
    if (card === undefined)
        return still;
    // 通用配对只读真实 board.matched：同水果双卡轻靠拢并保留角章，命中矩形不变。
    if (card.matched) {
        const partnerIndex = frame.board.cards.findIndex((entry, otherIndex) => otherIndex !== index
            && entry.matched && entry.symbol === card.symbol);
        if (partnerIndex >= 0)
            return { dx: partnerIndex < index ? -2.5 : 2.5, dy: 0,
                rotation: 0, stamp: 'pair', scanned: true, illuminated: 0 };
    }
    const choreography = frame.petRig?.choreography;
    if (choreography === undefined)
        return still;
    const { effect, phase } = choreography;
    if (phase === 'idle')
        return still;
    const progress = frame.reducedMotion ? 1 : Math.min(1, Math.max(0, (choreography.timestamp - choreography.startedAt) / Math.max(1, choreography.durationMs)));
    let scanned = false;
    let illuminated = 0;
    let target = false;
    if (effect.kind === 'candidates') {
        const candidateIndex = effect.candidateIds.indexOf(cardId);
        if (candidateIndex < 0)
            return still;
        const scan = progress * Math.max(1, effect.candidateIds.length);
        scanned = phase === 'resolve' || candidateIndex < Math.floor(scan + 0.0001);
        target = candidateIndex === Math.min(effect.candidateIds.length - 1, Math.floor(scan));
        return { dx: 0, dy: target && !frame.reducedMotion ? -2 : 0,
            rotation: target && !frame.reducedMotion ? (candidateIndex % 2 ? -0.025 : 0.025) : 0,
            stamp: scanned ? 'leaf' : null, scanned, illuminated: 0 };
    }
    if (effect.kind === 'direction') {
        // 多路径 overlay 只画公开 VM；禁止再用 rowDelta 反推并单独动画真实同伴。
        if (frame.directionOverlay !== null)
            return still;
        if (cardId !== effect.anchorId) {
            const anchorIndex = frame.board.cards.findIndex((entry) => entry.id === effect.anchorId);
            const targetIndex = anchorIndex + effect.rowDelta * frame.board.columns + effect.columnDelta;
            if (index !== targetIndex)
                return still;
        }
        target = cardId !== effect.anchorId;
        return { dx: 0, dy: target && !frame.reducedMotion ? -3 * Math.sin(progress * Math.PI) : 0,
            rotation: target && !frame.reducedMotion
                ? Math.sign(effect.columnDelta || effect.rowDelta) * 0.055 * Math.sin(progress * Math.PI * 2) : 0,
            stamp: null, scanned: false, illuminated: 0 };
    }
    const revealIndex = effect.revealedIds.indexOf(cardId);
    if (revealIndex < 0)
        return still;
    illuminated = phase === 'casting' && progress < 0.2 && revealIndex === 1 ? 0 : revealIndex === 0 ? 1 : 2;
    const resolving = phase === 'resolve';
    const pair = resolving || card.matched;
    return { dx: pair && !frame.reducedMotion ? (revealIndex === 0 ? 3 : -3) : 0,
        dy: frame.reducedMotion ? 0 : -4 * Math.sin(progress * Math.PI),
        rotation: 0, stamp: pair ? 'pair' : null, scanned: true, illuminated };
}
/** 失配的短促摇头只消费 board.mismatch；原翻面链负责真正盖回。 */
function sceneCardMismatchOffset(frame, cardId) {
    if (frame.reducedMotion)
        return 0;
    const card = frame.board.cards.find((entry) => entry.id === cardId);
    if (card?.mismatch !== true)
        return 0;
    return Math.sin(frame.timestamp / 38) * 2.2;
}
/**
 * 只有进行中的技能演出、未完成的翻面或显式开启的环境动效需要连续 RAF；
 * 静态棋盘与减少动态均按事件单帧重绘（reducedMotion 恒 false，不破坏原 RAF=0 门槛）。
 */
function sceneFrameNeedsContinuousFrames(frame) {
    if (frame.reducedMotion)
        return false;
    if (frame.scene !== null && frame.ambientMotion)
        return true;
    if (frame.skill.effect !== null &&
        (frame.skill.phase === 'casting' || frame.skill.phase === 'active')) {
        return true;
    }
    const flips = frame.cardFlips;
    if (flips === undefined)
        return false;
    for (const flip of flips) {
        if (sceneCardFlipPoseOngoing(sceneCardFlipPose(flip, frame.timestamp, false))) {
            return true;
        }
    }
    return false;
}

},
"components/canvas-stage/scene-theme.js":function(require,module,exports){
"use strict";
// SceneFrame 的三套可选 scene-theme：只负责背景视觉（晨空/浮岛/林线/星空/营地
// 地标与环境粒子），不触碰棋盘、卡片命中或技能语义。
//
// 富渲染路径（宿主 2D context 具备渐变/路径 API，微信 Canvas 2D 均具备）：
//   渐变天空 + 贝塞尔/弧线多层地标 + 固定种子粒子；环境状态是 timestamp 的纯函数
//   （mulberry32 + fnv1a 固定种子），同一 timestamp 永远得到同一画面；
//   ambientMotion=false 或 reducedMotion 时环境时钟恒为 0，同一渲染源输出静态终态。
//   规则与 design/canvas-assets/background/environment.js 同源（seed / 安全区 /
//   循环 easeInOutSine / 对比度上限），常量是渲染层契约镜像而非运行时读取
//   （与 scene-frame 的 SCENE_CARD_FLIP_DURATION_MS 镜像 motion.js 同款纪律）。
// 降级路径（宿主缺渐变/路径 API）：沿用旧版 silhouette 简笔渲染，保证任何宿主
//   都有稳定背景（指令序列与旧实现逐位一致）。
//
// 棋盘/文字安全区：富路径在环境绘制完成后叠加稳定对比底板（不随时间变化的
// 半透明渐变板），背景不抢卡片；高对比粒子另叠加安全区淡出兜底。
Object.defineProperty(exports, "__esModule", { value: true });
exports.SCENE_LOOP_MS = exports.SCENE_CONTRAST_RULES = exports.SCENE_SAFE_ZONES = exports.SCENE_AMBIENT_SEED = exports.SCENE_THEME_IDS = void 0;
exports.normalizeSceneTheme = normalizeSceneTheme;
exports.computeSceneAmbient = computeSceneAmbient;
exports.drawSceneTheme = drawSceneTheme;
exports.SCENE_THEME_IDS = [
    'floating-island',
    'mint-forest',
    'starry-camp',
];
/** scene 输入归一化：未声明或未知值 → null（null = 既有 #edf5ed 渲染路径）。 */
function normalizeSceneTheme(value) {
    if (value === null || value === undefined || value === '')
        return null;
    return exports.SCENE_THEME_IDS.includes(value) ? value : null;
}
// ===== 与 environment.js 同源的契约常量（渲染层镜像，运行时不读 design 目录） =====
/** 环境种子：与 design/canvas-assets/background/environment.js ENVIRONMENT_SEED 一致。 */
exports.SCENE_AMBIENT_SEED = 20261121;
exports.SCENE_SAFE_ZONES = [
    { id: 'board', x: 0.10, y: 0.24, w: 0.80, h: 0.54 },
    { id: 'text', x: 0.06, y: 0.04, w: 0.88, h: 0.15 },
];
/** 对比度纪律：与 environment.js CONTRAST_RULES 同源。 */
exports.SCENE_CONTRAST_RULES = {
    /** 超过该透明度即视为高对比粒子：不得与安全区相交（带淡出兜底）。 */
    highContrastOpacity: 0.35,
    /** 云雾/烟等低对比粒子的透明度上限。 */
    cloudMaxOpacity: 0.55,
    /** 光尘/萤火等发光粒子的透明度上限。 */
    lightMaxOpacity: 0.26,
    /** 安全区淡出兜底：重叠面积占比从 start 到 full 平滑归零。 */
    safeZoneFade: { start: 0.0, full: 0.30 },
};
/**
 * 环境循环时长（ms，easeInOutSine 正弦环路）：cloud/light/leaf 与 environment.js
 * LOOP_DEFS 逐条一致；其余主题循环沿用同款无缝环路纪律。
 */
exports.SCENE_LOOP_MS = {
    cloudDriftA: 96000,
    cloudDriftB: 120000,
    lightBreathe: 9000,
    leafFloatA: 15000,
    leafFloatB: 18000,
    leafFloatC: 21000,
    mistDrift: 34000,
    canopySway: 16000,
    fireflyBlink: 4200,
    starTwinkle: 2600,
    emberRise: 3600,
    smokeRise: 9000,
    flameFlicker: 1100,
    glowPulse: 1300,
    islandBob: 15000,
};
/** 与 environment.js 同款 PRNG（mulberry32 + fnv1a 标签散列）。 */
function mulberry32(seed) {
    let a = seed >>> 0;
    return function next() {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
function fnv1a(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}
const TAU = Math.PI * 2;
function smoothstep(edge0, edge1, x) {
    const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
}
function loopPhase(t, cycleMs) {
    return (((t / cycleMs) % 1) + 1) % 1;
}
/** 安全区淡出兜底：重叠面积占比超阈值时透明度平滑归零（高对比粒子专用）。
 * rect 与 zones 均为同一视口的 px 坐标。 */
function safeOpacityFactor(rect, zones) {
    let factor = 1;
    for (const zone of zones) {
        const ix = Math.max(0, Math.min(rect.x + rect.w, zone.x + zone.w) - Math.max(rect.x, zone.x));
        const iy = Math.max(0, Math.min(rect.y + rect.h, zone.y + zone.h) - Math.max(rect.y, zone.y));
        const overlap = ix > 0 && iy > 0 ? ix * iy : 0;
        const frac = overlap / (rect.w * rect.h);
        const local = 1 - smoothstep(exports.SCENE_CONTRAST_RULES.safeZoneFade.start, exports.SCENE_CONTRAST_RULES.safeZoneFade.full, frac);
        if (local < factor)
            factor = local;
    }
    return factor;
}
const LEAF_BANDS = [
    'left', 'right', 'bottom', 'left', 'right', 'bottom',
];
/** 浮岛晨光：4 云（云雾漂移，与 environment.js 同款双循环）+ 7 光尘（呼吸）
 * + 6 漂浮叶（侧边/底带，禁入安全区）。 */
function floatingElementCfgs(seed) {
    const rng = mulberry32(fnv1a('scene:floating-island:' + seed));
    const cfgs = [];
    const cloudBase = [
        { fx: 0.16, fy: 0.055 },
        { fx: 0.54, fy: 0.115 },
        { fx: 0.80, fy: 0.045 },
        { fx: 0.38, fy: 0.205 },
    ];
    cloudBase.forEach((base, i) => {
        const driftA = i % 2 === 0;
        cfgs.push({
            id: 'cloud-' + i,
            kind: 'cloud',
            layer: 20,
            fx: base.fx,
            fy: base.fy,
            sizeFraction: 0.30 + rng() * 0.20,
            sizeBase: 'width',
            ampX: driftA ? 0.020 : 0.014,
            ampY: driftA ? 0.006 : 0.005,
            riseFraction: 0,
            phaseX: rng() * TAU,
            phaseY: rng() * TAU,
            fadePhase: 0,
            rot0: 0,
            turns: 0,
            cycleMs: driftA ? exports.SCENE_LOOP_MS.cloudDriftA : exports.SCENE_LOOP_MS.cloudDriftB,
            baseOpacity: 0.40 + rng() * 0.14,
            opacityAmp: 0,
            envelope: 0,
            rectShape: 'wide',
        });
    });
    for (let i = 0; i < 7; i += 1) {
        cfgs.push({
            id: 'dust-' + i,
            kind: 'light',
            layer: 40,
            fx: 0.06 + rng() * 0.88,
            fy: 0.06 + rng() * 0.50,
            sizeFraction: 0.004 + rng() * 0.005,
            sizeBase: 'minDim',
            ampX: 0.003,
            ampY: 0.002,
            riseFraction: 0,
            phaseX: rng() * TAU,
            phaseY: rng() * TAU,
            fadePhase: rng() * TAU,
            rot0: 0,
            turns: 0,
            cycleMs: exports.SCENE_LOOP_MS.lightBreathe,
            baseOpacity: 0.14 + rng() * 0.05,
            opacityAmp: 0.06,
            envelope: 0,
            rectShape: 'square',
        });
    }
    LEAF_BANDS.forEach((band, i) => {
        let fx;
        let fy;
        if (band === 'left') {
            fx = 0.014 + rng() * 0.024;
            fy = 0.30 + rng() * 0.42;
        }
        else if (band === 'right') {
            fx = 0.962 + rng() * 0.024;
            fy = 0.30 + rng() * 0.42;
        }
        else {
            fx = 0.12 + rng() * 0.76;
            fy = 0.866 + rng() * 0.07;
        }
        const cycleMs = [exports.SCENE_LOOP_MS.leafFloatA, exports.SCENE_LOOP_MS.leafFloatB, exports.SCENE_LOOP_MS.leafFloatC][i % 3];
        cfgs.push({
            id: 'leaf-' + i,
            kind: 'leaf',
            layer: 60,
            fx,
            fy,
            sizeFraction: 0.055 + rng() * 0.015,
            sizeBase: 'minDim',
            ampX: 0.006 + rng() * 0.010,
            ampY: 0.006 + rng() * 0.010,
            riseFraction: 0,
            phaseX: rng() * TAU,
            phaseY: rng() * TAU,
            fadePhase: rng() * TAU,
            rot0: rng() * TAU,
            turns: 1 + Math.floor(rng() * 2),
            cycleMs,
            baseOpacity: 0.82 + rng() * 0.13,
            opacityAmp: 0,
            envelope: 0.55,
            rectShape: 'square',
        });
    });
    return cfgs;
}
/** 薄荷林地：2 透光光带 + 3 雾带（低对比漂移）+ 8 萤火（呼吸明灭）
 * + 4 前景叶（侧边/底带，禁入安全区）。 */
function mintElementCfgs(seed) {
    const rng = mulberry32(fnv1a('scene:mint-forest:' + seed));
    const cfgs = [];
    const shaftBase = [
        { fx: 0.24, fy: 0.05 },
        { fx: 0.55, fy: 0.03 },
    ];
    shaftBase.forEach((base, i) => {
        cfgs.push({
            id: 'shaft-' + i,
            kind: 'light',
            layer: 10,
            fx: base.fx,
            fy: base.fy,
            sizeFraction: 0.30 + rng() * 0.06,
            sizeBase: 'width',
            ampX: 0,
            ampY: 0,
            riseFraction: 0,
            phaseX: 0,
            phaseY: 0,
            fadePhase: rng() * TAU,
            rot0: 0,
            turns: 0,
            cycleMs: exports.SCENE_LOOP_MS.lightBreathe,
            baseOpacity: 0.12 + rng() * 0.04,
            opacityAmp: 0.06,
            envelope: 0,
            rectShape: 'band',
        });
    });
    const mistBase = [
        { fx: 0.50, fy: 0.135 },
        { fx: 0.42, fy: 0.315 },
        { fx: 0.58, fy: 0.545 },
    ];
    mistBase.forEach((base, i) => {
        cfgs.push({
            id: 'mist-' + i,
            kind: 'mist',
            layer: 30,
            fx: base.fx,
            fy: base.fy,
            sizeFraction: 0.74 + rng() * 0.18,
            sizeBase: 'width',
            ampX: 0.018 + rng() * 0.008,
            ampY: 0.004,
            riseFraction: 0,
            phaseX: rng() * TAU,
            phaseY: rng() * TAU,
            fadePhase: 0,
            rot0: 0,
            turns: 0,
            cycleMs: exports.SCENE_LOOP_MS.mistDrift,
            baseOpacity: 0.20 + rng() * 0.08,
            opacityAmp: 0,
            envelope: 0,
            rectShape: 'band',
        });
    });
    for (let i = 0; i < 8; i += 1) {
        cfgs.push({
            id: 'firefly-' + i,
            kind: 'firefly',
            layer: 50,
            fx: 0.08 + rng() * 0.84,
            fy: 0.16 + rng() * 0.46,
            sizeFraction: 0.006 + rng() * 0.004,
            sizeBase: 'minDim',
            ampX: 0.004,
            ampY: 0.003,
            riseFraction: 0,
            phaseX: rng() * TAU,
            phaseY: rng() * TAU,
            fadePhase: rng() * TAU,
            rot0: 0,
            turns: 0,
            cycleMs: exports.SCENE_LOOP_MS.fireflyBlink,
            baseOpacity: 0.05 + rng() * 0.06,
            opacityAmp: 0.15,
            envelope: 0,
            rectShape: 'square',
        });
    }
    const fgBands = ['left', 'right', 'bottom', 'bottom'];
    fgBands.forEach((band, i) => {
        let fx;
        let fy;
        // 边带 + 振幅 + 半尺寸的包络保证不进棋盘/文字安全区（淡出仅为兜底）。
        if (band === 'left') {
            fx = 0.018 + rng() * 0.014;
            fy = 0.32 + rng() * 0.30;
        }
        else if (band === 'right') {
            fx = 0.965 + rng() * 0.015;
            fy = 0.34 + rng() * 0.26;
        }
        else {
            fx = 0.16 + rng() * 0.68;
            fy = 0.89 + rng() * 0.05;
        }
        cfgs.push({
            id: 'fg-leaf-' + i,
            kind: 'leaf',
            layer: 70,
            fx,
            fy,
            sizeFraction: 0.07 + rng() * 0.02,
            sizeBase: 'minDim',
            ampX: 0.008,
            ampY: 0.005,
            riseFraction: 0,
            phaseX: rng() * TAU,
            phaseY: rng() * TAU,
            fadePhase: rng() * TAU,
            rot0: rng() * TAU,
            turns: 1,
            cycleMs: exports.SCENE_LOOP_MS.leafFloatB + i * 1500,
            baseOpacity: 0.55 + rng() * 0.15,
            opacityAmp: 0,
            envelope: 0.6,
            rectShape: 'square',
        });
    });
    return cfgs;
}
/** 星夜营地：42 星点（含星带富集区，呼吸明灭，星点视作低对比天幕纹理，
 * 透明度 ≤ cloudMaxOpacity）+ 3 轻烟（上升）+ 6 火星（上升，顶点不越棋盘
 * 安全区底边）。 */
function starryElementCfgs(seed) {
    const rng = mulberry32(fnv1a('scene:starry-camp:' + seed));
    const cfgs = [];
    // 星带（对角富集带）：沿 fy = 0.24 + 0.16·(0.9−fx) 的带状散布 + 全天上散布。
    const starCount = 42;
    for (let i = 0; i < starCount; i += 1) {
        const inBand = i % 5 < 3;
        const fx = 0.03 + rng() * 0.94;
        const bandY = 0.24 + 0.16 * (0.9 - fx) + (rng() - 0.5) * 0.10;
        const fy = inBand ? Math.min(0.58, Math.max(0.20, bandY)) : 0.20 + rng() * 0.40;
        cfgs.push({
            id: 'star-' + i,
            kind: 'star',
            layer: 5,
            fx,
            fy,
            sizeFraction: 0.0022 + rng() * 0.0035,
            sizeBase: 'minDim',
            ampX: 0,
            ampY: 0,
            riseFraction: 0,
            phaseX: 0,
            phaseY: 0,
            fadePhase: rng() * TAU,
            rot0: 0,
            turns: 0,
            cycleMs: exports.SCENE_LOOP_MS.starTwinkle,
            baseOpacity: 0.28 + rng() * 0.18,
            opacityAmp: 0.09,
            envelope: 0,
            rectShape: 'square',
        });
    }
    for (let i = 0; i < 6; i += 1) {
        cfgs.push({
            id: 'ember-' + i,
            kind: 'ember',
            layer: 55,
            fx: 0.52 + (rng() - 0.5) * 0.05,
            fy: 0.945 - rng() * 0.012,
            sizeFraction: 0.0028 + rng() * 0.0022,
            sizeBase: 'minDim',
            ampX: 0.010,
            ampY: 0,
            riseFraction: 0.15,
            phaseX: rng() * TAU,
            phaseY: 0,
            fadePhase: rng() * TAU,
            rot0: 0,
            turns: 2,
            cycleMs: exports.SCENE_LOOP_MS.emberRise + i * 400,
            baseOpacity: 0.78 + rng() * 0.15,
            opacityAmp: 0,
            envelope: 0.15,
            rectShape: 'square',
        });
    }
    for (let i = 0; i < 3; i += 1) {
        cfgs.push({
            id: 'smoke-' + i,
            kind: 'smoke',
            layer: 50,
            fx: 0.52 + (rng() - 0.5) * 0.03,
            fy: 0.90 - rng() * 0.02,
            sizeFraction: 0.05 + rng() * 0.03,
            sizeBase: 'width',
            ampX: 0.008,
            ampY: 0,
            riseFraction: 0.16,
            phaseX: rng() * TAU,
            phaseY: 0,
            fadePhase: rng() * TAU,
            rot0: 0,
            turns: 1,
            cycleMs: exports.SCENE_LOOP_MS.smokeRise + i * 2200,
            baseOpacity: 0.16 + rng() * 0.05,
            opacityAmp: 0,
            envelope: 0.35,
            rectShape: 'square',
        });
    }
    return cfgs;
}
const THEME_ELEMENT_CFGS = {
    'floating-island': floatingElementCfgs,
    'mint-forest': mintElementCfgs,
    'starry-camp': starryElementCfgs,
};
function elementRect(cfg, x, y, sizePx, h) {
    if (cfg.rectShape === 'wide') {
        return { x: x - sizePx / 2, y: y - sizePx * 0.2, w: sizePx, h: sizePx * 0.4 };
    }
    if (cfg.rectShape === 'band') {
        return { x: x - sizePx / 2, y: y - h * 0.03, w: sizePx, h: h * 0.06 };
    }
    return { x: x - sizePx / 2, y: y - sizePx / 2, w: sizePx, h: sizePx };
}
/** 单粒子在时刻 t 的采样（纯函数；t=0 即静态基准位/静态终态）。 */
function sampleElement(cfg, t, w, h, minDim) {
    const s = loopPhase(t, cfg.cycleMs);
    const sizePx = cfg.sizeBase === 'width' ? cfg.sizeFraction * w : cfg.sizeFraction * minDim;
    let x;
    let y;
    let rotation;
    let opacity;
    if (cfg.riseFraction > 0) {
        // 上升粒子（火星/轻烟）：y 沿上升高度线性爬升，x 正弦摆动整圈数（无缝），
        // 透明度随高度衰减（包络深度 → 顶端归零，视觉无跳变）。
        x = cfg.fx * w + cfg.ampX * w * Math.sin(TAU * cfg.turns * s + cfg.phaseX);
        y = cfg.fy * h - cfg.riseFraction * h * s;
        rotation = 0;
        const fade = 1 - s;
        opacity = cfg.baseOpacity * (cfg.envelope + (1 - cfg.envelope) * fade);
    }
    else {
        x = cfg.fx * w + cfg.ampX * w * Math.sin(TAU * s + cfg.phaseX);
        y = cfg.fy * h + cfg.ampY * h * Math.sin(TAU * s + cfg.phaseY);
        rotation = cfg.rot0 + TAU * cfg.turns * s;
        let local = cfg.baseOpacity;
        if (cfg.opacityAmp > 0) {
            local += cfg.opacityAmp * (0.5 - 0.5 * Math.cos(TAU * s + cfg.fadePhase));
        }
        if (cfg.envelope > 0) {
            local *= cfg.envelope + (1 - cfg.envelope) * (0.5 - 0.5 * Math.cos(TAU * s + cfg.fadePhase));
        }
        opacity = local;
    }
    const rect = elementRect(cfg, x, y, sizePx, h);
    // 高对比运动粒子（漂浮叶/火星，environment.js 漂浮叶同款规则）叠加安全区淡出兜底；
    // 云雾/光尘/星点等低对比或静态天幕元素可掠过安全区（对比度上限已保证不抢读）。
    if ((cfg.kind === 'leaf' || cfg.kind === 'ember') && opacity > exports.SCENE_CONTRAST_RULES.highContrastOpacity) {
        opacity *= safeOpacityFactor(rect, pxSafeZones(w, h));
    }
    return { x, y, rotation, opacity, sizePx, rect };
}
function pxSafeZones(w, h) {
    return exports.SCENE_SAFE_ZONES.map((zone) => ({
        x: zone.x * w,
        y: zone.y * h,
        w: zone.w * w,
        h: zone.h * h,
    }));
}
/**
 * 计算某主题的环境粒子状态（纯函数，无 Date/Math.random/DOM）。
 * 同 seed + 同 timeMs + 同 viewport → 输出逐字段一致；reducedMotion 时 t=0 且
 * 全部运动量为 0（静态终态与动态 t=0 同源）。
 */
function computeSceneAmbient(theme, options = {}) {
    const seed = options.seed ?? exports.SCENE_AMBIENT_SEED;
    const viewport = options.viewport ?? { width: 390, height: 844 };
    const reducedMotion = options.reducedMotion === true;
    const requested = options.timeMs !== undefined && Number.isFinite(options.timeMs)
        ? Math.max(0, options.timeMs)
        : 0;
    const t = reducedMotion ? 0 : requested;
    const w = viewport.width;
    const h = viewport.height;
    const minDim = Math.min(w, h);
    const elements = THEME_ELEMENT_CFGS[theme](seed).map((cfg) => {
        const now = sampleElement(cfg, t, w, h, minDim);
        const base = sampleElement(cfg, 0, w, h, minDim);
        return {
            id: cfg.id,
            kind: cfg.kind,
            layer: cfg.layer,
            x: now.x,
            y: now.y,
            sizePx: now.sizePx,
            rotation: now.rotation,
            opacity: now.opacity,
            cycleMs: cfg.cycleMs,
            rect: now.rect,
            motion: {
                dx: now.x - base.x,
                dy: now.y - base.y,
                rotationDelta: now.rotation - base.rotation,
                opacityDelta: now.opacity - base.opacity,
            },
        };
    });
    return {
        theme,
        seed,
        timeMs: t,
        motionActive: !reducedMotion,
        viewport: { width: w, height: h },
        elements,
    };
}
// ===== 环境动效时钟与富渲染绘图工具 =====
/**
 * 环境动效时钟：只有用户显式 ambientMotion=true 且非 reducedMotion 才使用真实 timestamp；
 * 否则恒为 0（静态主题——任何 timestamp 渲染结果完全一致，与动态 t=0 同源）。
 */
function ambientClockMs(frame) {
    if (frame.ambientMotion !== true || frame.reducedMotion === true)
        return 0;
    return Number.isFinite(frame.timestamp) ? frame.timestamp : 0;
}
/** 小数部分（确定性伪随机的备用散布来源）。 */
function frac(value) {
    return value - Math.floor(value);
}
function rgbaFromHex(hex, alpha) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
/** 纵向渐变满幅填充（天空/地面）。 */
function paintVerticalGradient(context, w, top, bottom, stops) {
    const grad = context.createLinearGradient(0, top, 0, bottom);
    for (const [offset, color] of stops)
        grad.addColorStop(offset, color);
    context.fillStyle = grad;
    context.fillRect(0, top, w, bottom - top);
}
/** 径向柔光（太阳/月亮/篝火光晕/萤火光斑）。 */
function paintGlow(context, cx, cy, radius, color, alpha) {
    const grad = context.createRadialGradient(cx, cy, 0, cx, cy, radius);
    grad.addColorStop(0, rgbaFromHex(color, alpha));
    grad.addColorStop(1, rgbaFromHex(color, 0));
    context.fillStyle = grad;
    context.beginPath();
    context.arc(cx, cy, radius, 0, TAU);
    context.closePath();
    context.fill();
}
/** 多圆并集单次填充（云朵/林冠团：单一 fill → 并集透明度均匀，无叠加深化）。 */
function fillPuffUnion(context, puffs, color, alpha) {
    context.fillStyle = rgbaFromHex(color, alpha);
    context.beginPath();
    for (const [cx, cy, r] of puffs) {
        context.moveTo(cx + r, cy);
        context.arc(cx, cy, r, 0, TAU);
    }
    context.fill();
}
/** 拉伸并集填充（雾带/烟团：scale 拉伸后的圆并集）。 */
function fillStretchedPuffs(context, cx, cy, scaleX, scaleY, puffs, color, alpha) {
    context.save();
    context.translate(cx, cy);
    context.scale(scaleX, scaleY);
    context.fillStyle = rgbaFromHex(color, alpha);
    context.beginPath();
    for (const [px, py, r] of puffs) {
        context.moveTo(px + r, py);
        context.arc(px, py, r, 0, TAU);
    }
    context.fill();
    context.restore();
}
/** 贝塞尔叶片（含叶脉）：绕 (x,y) 旋转 size×size 的叶形。 */
function fillLeaf(context, x, y, size, rotation, bodyColor, veinColor, alpha) {
    context.save();
    context.translate(x, y);
    context.rotate(rotation);
    context.globalAlpha = alpha;
    const s = size / 2;
    context.fillStyle = bodyColor;
    context.beginPath();
    context.moveTo(0, -s);
    context.bezierCurveTo(s * 0.74, -s * 0.52, s * 0.74, s * 0.55, 0, s);
    context.bezierCurveTo(-s * 0.74, s * 0.55, -s * 0.74, -s * 0.52, 0, -s);
    context.closePath();
    context.fill();
    context.strokeStyle = veinColor;
    context.lineWidth = Math.max(0.6, size * 0.05);
    context.beginPath();
    context.moveTo(0, -s * 0.78);
    context.quadraticCurveTo(s * 0.14, 0, 0, s * 0.78);
    context.stroke();
    context.restore();
}
const FLOATING_PALETTES = [
    // 远（大气透视：最浅）
    { grass: '#b7d9c0', grassLight: '#d3ecdd', grassDeep: '#9cc4ac', rock: '#cfc0da', rockLight: '#e0d6e8', rockDeep: '#b3a3c4', leaf: '#a8cdb6' },
    // 中
    { grass: '#8fc9a4', grassLight: '#a9dbbc', grassDeep: '#6faf8a', rock: '#b39a8b', rockLight: '#cab4a6', rockDeep: '#8f776b', leaf: '#7cc49c' },
    // 近（最饱和）
    { grass: '#6db887', grassLight: '#8fce9c', grassDeep: '#4f9a6c', rock: '#8d6e5c', rockLight: '#a5897a', rockDeep: '#6b5245', leaf: '#5fae85' },
];
/** 云朵并集形状（相对 sizePx 的 [dx, dy, r] 表）。 */
const CLOUD_PUFFS = [
    [-0.30, 0.10, 0.20],
    [0.02, -0.06, 0.26],
    [0.28, 0.04, 0.20],
    [-0.10, 0.12, 0.18],
    [0.14, 0.13, 0.17],
];
function drawCloudElement(context, x, y, sizePx, opacity) {
    context.globalAlpha = opacity;
    fillPuffUnion(context, CLOUD_PUFFS.map(([dx, dy, r]) => [x + dx * sizePx, y + dy * sizePx, r * sizePx]), '#ffffff', 1);
    context.globalAlpha = 1;
}
/**
 * 单座浮岛：草穹顶（双层）+ 倒锥岩底（渐变）+ 右侧暗面 + 垂落藤蔓与叶尖。
 * 近岛额外带一棵小树。bob 为环境轻浮沉位移（islandBob 循环）。
 */
function drawFloatingIsland(context, cx, baseY, rx, palette, bob, withTree) {
    const y = baseY + bob;
    // —— 倒锥岩底（垂直渐变 + 贝塞尔折线）——
    const rockGrad = context.createLinearGradient(0, y, 0, y + rx * 1.4);
    rockGrad.addColorStop(0, palette.rockLight);
    rockGrad.addColorStop(0.5, palette.rock);
    rockGrad.addColorStop(1, palette.rockDeep);
    context.fillStyle = rockGrad;
    context.beginPath();
    context.moveTo(cx - rx, y + rx * 0.1);
    context.bezierCurveTo(cx - rx * 0.72, y + rx * 0.55, cx - rx * 0.44, y + rx * 0.92, cx - rx * 0.16, y + rx * 1.18);
    context.bezierCurveTo(cx - rx * 0.06, y + rx * 1.29, cx + rx * 0.02, y + rx * 1.35, cx + rx * 0.08, y + rx * 1.35);
    context.bezierCurveTo(cx + rx * 0.24, y + rx * 1.12, cx + rx * 0.5, y + rx * 0.8, cx + rx * 0.78, y + rx * 0.5);
    context.bezierCurveTo(cx + rx * 0.9, y + rx * 0.34, cx + rx, y + rx * 0.22, cx + rx, y + rx * 0.1);
    context.closePath();
    context.fill();
    // 右侧暗面（体积感）
    context.fillStyle = rgbaFromHex(palette.rockDeep, 0.32);
    context.beginPath();
    context.moveTo(cx + rx * 0.08, y + rx * 1.35);
    context.bezierCurveTo(cx + rx * 0.24, y + rx * 1.12, cx + rx * 0.5, y + rx * 0.8, cx + rx * 0.78, y + rx * 0.5);
    context.bezierCurveTo(cx + rx * 0.9, y + rx * 0.34, cx + rx, y + rx * 0.22, cx + rx, y + rx * 0.1);
    context.lineTo(cx + rx * 0.46, y + rx * 0.1);
    context.bezierCurveTo(cx + rx * 0.4, y + rx * 0.5, cx + rx * 0.26, y + rx * 0.9, cx + rx * 0.08, y + rx * 1.35);
    context.closePath();
    context.fill();
    // —— 草穹顶（双层贝塞尔拱）——
    const grassGrad = context.createLinearGradient(0, y - rx * 0.55, 0, y + rx * 0.06);
    grassGrad.addColorStop(0, palette.grassLight);
    grassGrad.addColorStop(1, palette.grass);
    context.fillStyle = grassGrad;
    context.beginPath();
    context.moveTo(cx - rx, y);
    context.bezierCurveTo(cx - rx * 0.85, y - rx * 0.34, cx - rx * 0.38, y - rx * 0.52, cx, y - rx * 0.5);
    context.bezierCurveTo(cx + rx * 0.55, y - rx * 0.48, cx + rx * 0.9, y - rx * 0.3, cx + rx, y);
    context.closePath();
    context.fill();
    context.fillStyle = rgbaFromHex(palette.grassLight, 0.5);
    context.beginPath();
    context.moveTo(cx - rx * 0.72, y - rx * 0.02);
    context.bezierCurveTo(cx - rx * 0.6, y - rx * 0.3, cx - rx * 0.2, y - rx * 0.42, cx + rx * 0.1, y - rx * 0.4);
    context.bezierCurveTo(cx - rx * 0.16, y - rx * 0.2, cx - rx * 0.4, y - rx * 0.08, cx - rx * 0.72, y - rx * 0.02);
    context.closePath();
    context.fill();
    // —— 垂落藤蔓（贝塞尔悬垂 + 叶尖圆点）——
    context.strokeStyle = palette.grassDeep;
    context.lineWidth = Math.max(1, rx * 0.045);
    const vines = [
        [cx - rx * 0.38, y + rx * 0.22, cx - rx * 0.52, y + rx * 0.58, cx - rx * 0.4, y + rx * 0.92],
        [cx + rx * 0.3, y + rx * 0.3, cx + rx * 0.42, y + rx * 0.6, cx + rx * 0.32, y + rx * 0.88],
    ];
    for (const [x0, y0, c1x, c1y, x1, y1] of vines) {
        context.beginPath();
        context.moveTo(x0, y0);
        context.bezierCurveTo(c1x, c1y, c1x, c1y, x1, y1);
        context.stroke();
        context.fillStyle = palette.leaf;
        context.beginPath();
        context.arc(x1, y1 + rx * 0.05, Math.max(1.4, rx * 0.075), 0, TAU);
        context.fill();
    }
    if (withTree) {
        // 近岛小树：树干 + 三团林冠并集。
        context.strokeStyle = '#8d6e52';
        context.lineWidth = Math.max(1.2, rx * 0.06);
        context.beginPath();
        context.moveTo(cx - rx * 0.1, y - rx * 0.16);
        context.quadraticCurveTo(cx - rx * 0.12, y - rx * 0.34, cx - rx * 0.08, y - rx * 0.46);
        context.stroke();
        fillPuffUnion(context, [
            [cx - rx * 0.08, y - rx * 0.56, rx * 0.17],
            [cx - rx * 0.24, y - rx * 0.48, rx * 0.13],
            [cx + rx * 0.08, y - rx * 0.5, rx * 0.12],
        ], palette.grassDeep, 0.92);
    }
}
function drawFloatingIslandScene(frame, context, state, clock) {
    const w = frame.width;
    const h = frame.height;
    // 1) 晨空渐变（顶部晨蓝 → 中部浅蓝 → 地平线暖金）。
    paintVerticalGradient(context, w, 0, h, [
        [0, '#a9d9f2'],
        [0.42, '#cfe8f5'],
        [0.72, '#eaf6fd'],
        [1, '#ffe9c4'],
    ]);
    // 2) 太阳与光晕（轻呼吸，light-breathe 同源循环）。
    const sunX = w * 0.78;
    const sunY = h * 0.13;
    const breathe = 0.5 + 0.5 * Math.sin((TAU * clock) / exports.SCENE_LOOP_MS.lightBreathe);
    paintGlow(context, sunX, sunY, w * 0.17, '#ffe9a8', 0.42 + 0.1 * breathe);
    paintGlow(context, sunX, sunY, w * 0.06, '#fff6c9', 0.75);
    context.fillStyle = '#fffbe0';
    context.beginPath();
    context.arc(sunX, sunY, w * 0.035, 0, TAU);
    context.fill();
    // 3) 远岛 → 云带 → 中岛 → 近岛（景深层级；岛体随 islandBob 轻浮沉）。
    const bobPhase = (TAU * clock) / exports.SCENE_LOOP_MS.islandBob;
    drawFloatingIsland(context, w * 0.64, h * 0.225, w * 0.082, FLOATING_PALETTES[0], Math.sin(bobPhase) * h * 0.0025, false);
    for (const element of state.elements) {
        if (element.kind !== 'cloud')
            continue;
        drawCloudElement(context, element.x, element.y, element.sizePx, element.opacity);
    }
    drawFloatingIsland(context, w * 0.18, h * 0.335, w * 0.125, FLOATING_PALETTES[1], Math.sin(bobPhase + 2.1) * h * 0.004, false);
    drawFloatingIsland(context, w * 0.72, h * 0.48, w * 0.185, FLOATING_PALETTES[2], Math.sin(bobPhase + 4.2) * h * 0.005, true);
    // 4) 光尘（晨光尘埃，低对比呼吸辉光）。
    for (const element of state.elements) {
        if (element.kind !== 'light')
            continue;
        paintGlow(context, element.x, element.y, element.sizePx * 3.2, '#fff3c4', element.opacity);
    }
    // 5) 漂浮叶（高对比前景，安全区禁入 + 淡出兜底已在纯计算层完成）。
    const leafColors = [
        ['#55B698', '#2f6b55'],
        ['#F4C66D', '#a87c2a'],
        ['#B9A8DA', '#6f5e9c'],
    ];
    let leafIndex = 0;
    for (const element of state.elements) {
        if (element.kind !== 'leaf')
            continue;
        const [body, vein] = leafColors[leafIndex % leafColors.length];
        leafIndex += 1;
        fillLeaf(context, element.x, element.y, element.sizePx, element.rotation, body, vein, element.opacity);
    }
}
// ===== 薄荷林地：远景林线、中景树干林冠、前景叶、雾带、透光与萤火 =====
const MINT_PALETTE = {
    trunk: '#7d5f45',
    canopyDeep: '#4f9a6f',
    canopy: '#6fb98d',
    canopyLight: '#9edcb4',
    farLineA: '#a9cfba',
    farLineB: '#93c2a8',
    mist: '#ffffff',
    shaft: '#fff3c4',
    firefly: '#ffe98a',
    fgLeaf: '#2f7a58',
    fgVein: '#1d4f38',
    ground: '#2f7a58',
};
/** 远景林线：连绵贝塞尔树冠拱 + 底幕。 */
function fillTreeLine(context, w, h, baseY, color, alpha, bumps) {
    context.fillStyle = rgbaFromHex(color, alpha);
    context.beginPath();
    context.moveTo(0, baseY);
    const seg = w / bumps.length;
    bumps.forEach((bh, i) => {
        const x0 = i * seg;
        const x1 = (i + 1) * seg;
        context.bezierCurveTo(x0 + seg * 0.22, baseY - bh, (x0 + x1) / 2, baseY - bh, x1, baseY - bh * 0.16);
    });
    context.lineTo(w, baseY + h * 0.14);
    context.lineTo(0, baseY + h * 0.14);
    context.closePath();
    context.fill();
}
/** 中景树：锥形树干 + 双色三层林冠并集（sway = 林冠摆动位移）。 */
function fillForestTree(context, cx, baseY, height, sway) {
    const trunkTop = baseY - height * 0.58;
    const tw = Math.max(3, height * 0.07);
    context.fillStyle = MINT_PALETTE.trunk;
    context.beginPath();
    context.moveTo(cx - tw, baseY);
    context.lineTo(cx - tw * 0.45, trunkTop);
    context.lineTo(cx + tw * 0.45, trunkTop);
    context.lineTo(cx + tw, baseY);
    context.closePath();
    context.fill();
    fillPuffUnion(context, [
        [cx + sway, trunkTop - height * 0.16, height * 0.30],
        [cx - height * 0.22 + sway * 0.8, trunkTop + height * 0.02, height * 0.22],
        [cx + height * 0.24 + sway * 0.9, trunkTop - height * 0.03, height * 0.20],
    ], MINT_PALETTE.canopyDeep, 0.95);
    fillPuffUnion(context, [
        [cx - height * 0.06 + sway, trunkTop - height * 0.2, height * 0.2],
        [cx - height * 0.24 + sway * 0.85, trunkTop - height * 0.06, height * 0.14],
    ], MINT_PALETTE.canopyLight, 0.65);
    // 树根投影
    fillStretchedPuffs(context, cx, baseY, 2.4, 0.5, [[0, 0, height * 0.2]], MINT_PALETTE.canopyDeep, 0.18);
}
/** 透光光柱：斜置梯形 + 沿柱渐隐（alpha ≤ lightMaxOpacity 纪律在纯计算层保证）。 */
function fillLightShaft(context, x, y, sizePx, h, opacity) {
    const length = h * 0.46;
    const topW = sizePx * 0.20;
    const bottomW = sizePx * 0.55;
    context.save();
    context.translate(x, y);
    context.rotate(-0.52);
    const grad = context.createLinearGradient(0, 0, 0, length);
    grad.addColorStop(0, rgbaFromHex(MINT_PALETTE.shaft, opacity));
    grad.addColorStop(1, rgbaFromHex(MINT_PALETTE.shaft, 0));
    context.fillStyle = grad;
    context.beginPath();
    context.moveTo(-topW / 2, 0);
    context.lineTo(topW / 2, 0);
    context.lineTo(bottomW / 2, length);
    context.lineTo(-bottomW / 2, length);
    context.closePath();
    context.fill();
    context.restore();
}
function drawMintForestScene(frame, context, state, clock) {
    const w = frame.width;
    const h = frame.height;
    // 1) 薄荷天空渐变 + 左上暖光。
    paintVerticalGradient(context, w, 0, h, [
        [0, '#f2fbf5'],
        [0.5, '#dcf5e8'],
        [1, '#bfe6d2'],
    ]);
    paintGlow(context, w * 0.18, h * 0.1, w * 0.34, '#fff6d8', 0.2);
    // 2) 双排远景林线（大气透视：浅 → 深）。
    fillTreeLine(context, w, h, h * 0.215, MINT_PALETTE.farLineA, 0.8, [
        h * 0.03, h * 0.044, h * 0.026, h * 0.05, h * 0.034, h * 0.042, h * 0.028,
    ]);
    fillTreeLine(context, w, h, h * 0.27, MINT_PALETTE.farLineB, 0.9, [
        h * 0.04, h * 0.028, h * 0.046, h * 0.03, h * 0.05, h * 0.026, h * 0.038,
    ]);
    // 3) 透光光柱（斜射晨光，呼吸由纯计算层给出）。
    for (const element of state.elements) {
        if (element.kind !== 'light')
            continue;
        fillLightShaft(context, element.x, element.y, element.sizePx, h, element.opacity);
    }
    // 4) 中景树（林冠随 canopySway 轻摆）。
    const treeXs = [0.1, 0.3, 0.52, 0.74, 0.92];
    const swayPhase = (TAU * clock) / exports.SCENE_LOOP_MS.canopySway;
    treeXs.forEach((fx, i) => {
        const sway = Math.sin(swayPhase + i * 1.3) * w * 0.006;
        fillForestTree(context, fx * w, h * (0.4 + (i % 2) * 0.02), h * (0.14 + (i % 3) * 0.016), sway);
    });
    // 5) 雾带（低对比横向拉伸并集，缓慢漂移）。
    for (const element of state.elements) {
        if (element.kind !== 'mist')
            continue;
        fillStretchedPuffs(context, element.x, element.y, 2.0, 0.28, [
            [-element.sizePx * 0.14, 0, element.sizePx * 0.18],
            [0, element.sizePx * 0.03, element.sizePx * 0.2],
            [element.sizePx * 0.14, -element.sizePx * 0.02, element.sizePx * 0.16],
        ], MINT_PALETTE.mist, element.opacity);
    }
    // 6) 萤火（低对比呼吸辉光 + 微小光核）。
    for (const element of state.elements) {
        if (element.kind !== 'firefly')
            continue;
        paintGlow(context, element.x, element.y, element.sizePx * 3.6, MINT_PALETTE.firefly, element.opacity);
        if (element.opacity > 0.12) {
            context.globalAlpha = Math.min(1, element.opacity * 1.6);
            context.fillStyle = '#fff7c4';
            context.beginPath();
            context.arc(element.x, element.y, Math.max(1, element.sizePx * 0.6), 0, TAU);
            context.fill();
            context.globalAlpha = 1;
        }
    }
    // 7) 前景叶（深薄荷大叶，安全区禁入 + 淡出兜底已在纯计算层完成）。
    for (const element of state.elements) {
        if (element.kind !== 'leaf')
            continue;
        fillLeaf(context, element.x, element.y, element.sizePx, element.rotation, MINT_PALETTE.fgLeaf, MINT_PALETTE.fgVein, element.opacity);
    }
    // 8) 地面薄暮渐变（收束底部视觉）。
    paintVerticalGradient(context, w, h * 0.8, h, [
        [0, rgbaFromHex(MINT_PALETTE.ground, 0)],
        [1, rgbaFromHex(MINT_PALETTE.ground, 0.16)],
    ]);
}
// ===== 星夜营地：星空渐变、月亮与星带、远山、帐篷、篝火/火星/轻烟 =====
const STARRY_PALETTE = {
    skyTop: '#0b0722',
    skyUpper: '#1c1038',
    skyLower: '#2c1b4e',
    horizon: '#45285e',
    horizonGlow: '#6a4a7a',
    moon: '#f6efdc',
    moonShade: '#b9ad8f',
    star: '#e9e4ff',
    mountainFar: '#2e2052',
    mountainNear: '#241744',
    snow: '#cfc4ff',
    ground: '#1c1233',
    groundLit: '#241540',
    tentLight: '#caa36b',
    tentDeep: '#8f6b42',
    tentDoor: '#17102b',
    tentRope: '#6e4f2f',
    log: '#5d3f26',
    stone: '#4a3d5e',
    flameOuter: '#f2823f',
    flameMid: '#f6a94a',
    flameCore: '#ffe9b0',
    glow: '#f4c06a',
    ember: '#ffb257',
    smoke: '#cfd4e6',
};
/** 远山剪影：贝塞尔山脊 + 底幕；near 山脊带雪线小三角。 */
function fillMountainRange(context, w, h, baseY, color, withSnow) {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(0, baseY);
    const peaks = [
        [0.16, 0.075], [0.30, 0.05], [0.47, 0.09], [0.63, 0.06], [0.80, 0.08], [0.95, 0.045],
    ];
    context.lineTo(w * 0.06, baseY - h * 0.03);
    for (const [fx, fh] of peaks) {
        context.bezierCurveTo(w * (fx - 0.07), baseY - h * fh * 0.9, w * (fx - 0.03), baseY - h * fh, w * fx, baseY - h * fh);
        context.bezierCurveTo(w * (fx + 0.02), baseY - h * fh * 0.85, w * (fx + 0.05), baseY - h * fh * 0.4, w * (fx + 0.09), baseY - h * fh * 0.15);
    }
    context.lineTo(w, baseY + h * 0.2);
    context.lineTo(0, baseY + h * 0.2);
    context.closePath();
    context.fill();
    if (!withSnow)
        return;
    context.fillStyle = rgbaFromHex(STARRY_PALETTE.snow, 0.22);
    for (const [fx, fh] of peaks) {
        const px = w * fx;
        const py = baseY - h * fh;
        context.beginPath();
        context.moveTo(px, py);
        context.lineTo(px + w * 0.012, py + h * fh * 0.22);
        context.lineTo(px - w * 0.004, py + h * fh * 0.2);
        context.closePath();
        context.fill();
    }
}
/** 帐篷：渐变帐身 + 暗门 + 脊线/拉绳 + 门口暖光。 */
function drawTent(context, cx, baseY, w, h) {
    const halfW = w * 0.075;
    const peak = h * 0.095;
    const bodyGrad = context.createLinearGradient(0, baseY - peak, 0, baseY);
    bodyGrad.addColorStop(0, STARRY_PALETTE.tentLight);
    bodyGrad.addColorStop(1, STARRY_PALETTE.tentDeep);
    context.fillStyle = bodyGrad;
    context.beginPath();
    context.moveTo(cx - halfW, baseY);
    context.bezierCurveTo(cx - halfW * 0.55, baseY - peak * 0.62, cx - halfW * 0.18, baseY - peak * 0.95, cx, baseY - peak);
    context.bezierCurveTo(cx + halfW * 0.22, baseY - peak * 0.92, cx + halfW * 0.6, baseY - peak * 0.58, cx + halfW, baseY);
    context.closePath();
    context.fill();
    // 暗门 + 门口暖光
    paintGlow(context, cx, baseY - h * 0.015, w * 0.03, STARRY_PALETTE.glow, 0.3);
    context.fillStyle = STARRY_PALETTE.tentDoor;
    context.beginPath();
    context.moveTo(cx - w * 0.019, baseY);
    context.lineTo(cx, baseY - h * 0.052);
    context.lineTo(cx + w * 0.019, baseY);
    context.closePath();
    context.fill();
    // 脊线 + 拉绳
    context.strokeStyle = STARRY_PALETTE.tentRope;
    context.lineWidth = Math.max(1, w * 0.003);
    context.beginPath();
    context.moveTo(cx - halfW, baseY);
    context.bezierCurveTo(cx - halfW * 0.18, baseY - peak * 0.95, cx, baseY - peak, cx, baseY - peak);
    context.stroke();
    context.beginPath();
    context.moveTo(cx, baseY - peak);
    context.lineTo(cx - halfW * 1.35, baseY);
    context.moveTo(cx, baseY - peak);
    context.lineTo(cx + halfW * 1.3, baseY);
    context.stroke();
}
/** 篝火：石圈 + 交叉木柴 + 三层贝塞尔火焰（flicker 摆动）+ 呼吸光晕。 */
function drawCampfire(context, cx, baseY, w, h, clock) {
    const flicker = (TAU * clock) / exports.SCENE_LOOP_MS.flameFlicker;
    const pulse = 0.5 + 0.5 * Math.sin((TAU * clock) / exports.SCENE_LOOP_MS.glowPulse);
    // 光晕（呼吸）
    paintGlow(context, cx, baseY - h * 0.02, w * 0.16, STARRY_PALETTE.glow, 0.16 + 0.1 * pulse);
    // 石圈
    context.fillStyle = STARRY_PALETTE.stone;
    const stones = [
        [-0.05, 0.004, 0.011], [-0.028, 0.008, 0.009], [0.0, 0.009, 0.010],
        [0.028, 0.008, 0.009], [0.05, 0.004, 0.011],
    ];
    for (const [dx, dy, r] of stones) {
        context.beginPath();
        context.arc(cx + dx * w, baseY + dy * h, r * w, 0, TAU);
        context.fill();
    }
    // 交叉木柴（圆头粗线）
    context.strokeStyle = STARRY_PALETTE.log;
    context.lineWidth = Math.max(2.5, w * 0.012);
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(cx - w * 0.035, baseY + h * 0.004);
    context.lineTo(cx + w * 0.035, baseY - h * 0.012);
    context.moveTo(cx + w * 0.035, baseY + h * 0.004);
    context.lineTo(cx - w * 0.035, baseY - h * 0.012);
    context.stroke();
    // 三层火焰（外橙 / 中琥珀 / 内亮芯，尖端随 flicker 摆动）：[半径, 高度, 摆相位, 色]
    const flames = [
        [0.022, 0.05, 0, STARRY_PALETTE.flameOuter],
        [0.015, 0.036, 2.1, STARRY_PALETTE.flameMid],
        [0.008, 0.02, 4.2, STARRY_PALETTE.flameCore],
    ];
    for (const [rF, hF, phase, color] of flames) {
        const sway = Math.sin(flicker + phase) * w * 0.006;
        const r = rF * w;
        const fh = hF * h;
        context.fillStyle = color;
        context.beginPath();
        context.moveTo(cx - r, baseY - h * 0.012);
        context.bezierCurveTo(cx - r, baseY - fh * 0.45, cx - r * 0.3 + sway * 0.5, baseY - fh * 0.75, cx + sway, baseY - h * 0.012 - fh);
        context.bezierCurveTo(cx + r * 0.3 + sway * 0.5, baseY - fh * 0.75, cx + r, baseY - fh * 0.45, cx + r, baseY - h * 0.012);
        context.closePath();
        context.fill();
    }
}
function drawStarryCampScene(frame, context, state, clock) {
    const w = frame.width;
    const h = frame.height;
    // 1) 星空渐变（顶部深 → 地平线微亮）+ 地平线余晖。
    paintVerticalGradient(context, w, 0, h, [
        [0, STARRY_PALETTE.skyTop],
        [0.45, STARRY_PALETTE.skyUpper],
        [0.78, STARRY_PALETTE.skyLower],
        [1, STARRY_PALETTE.horizon],
    ]);
    paintGlow(context, w * 0.5, h * 0.62, w * 0.55, STARRY_PALETTE.horizonGlow, 0.16);
    // 2) 星带辉光（沿对角带的一抹薄雾，与星点富集带同位）。
    context.save();
    context.translate(w * 0.5, h * 0.33);
    context.rotate(-0.24);
    const bandGrad = context.createLinearGradient(-w * 0.5, 0, w * 0.5, 0);
    bandGrad.addColorStop(0, rgbaFromHex(STARRY_PALETTE.star, 0));
    bandGrad.addColorStop(0.5, rgbaFromHex(STARRY_PALETTE.star, 0.09));
    bandGrad.addColorStop(1, rgbaFromHex(STARRY_PALETTE.star, 0));
    context.fillStyle = bandGrad;
    context.fillRect(-w * 0.5, -h * 0.07, w, h * 0.14);
    context.restore();
    // 3) 星点（呼吸明灭；每第 7 颗为四芒钻面）。
    let starIndex = 0;
    for (const element of state.elements) {
        if (element.kind !== 'star')
            continue;
        const bright = element.opacity;
        if (starIndex % 7 === 3) {
            const s = element.sizePx * 1.6;
            context.globalAlpha = bright;
            context.fillStyle = STARRY_PALETTE.star;
            context.beginPath();
            context.moveTo(element.x, element.y - s * 2.2);
            context.lineTo(element.x + s * 0.75, element.y);
            context.lineTo(element.x, element.y + s * 2.2);
            context.lineTo(element.x - s * 0.75, element.y);
            context.closePath();
            context.fill();
            context.globalAlpha = 1;
        }
        else {
            paintGlow(context, element.x, element.y, element.sizePx * 2.4, STARRY_PALETTE.star, bright);
        }
        starIndex += 1;
    }
    // 4) 月亮（满月 + 环形山 + 光晕）。
    const moonX = w * 0.8;
    const moonY = h * 0.14;
    paintGlow(context, moonX, moonY, w * 0.13, STARRY_PALETTE.moon, 0.32);
    context.fillStyle = STARRY_PALETTE.moon;
    context.beginPath();
    context.arc(moonX, moonY, w * 0.042, 0, TAU);
    context.fill();
    context.fillStyle = rgbaFromHex(STARRY_PALETTE.moonShade, 0.35);
    const craters = [
        [-0.014, -0.008, 0.008], [0.01, 0.012, 0.006], [0.016, -0.012, 0.005],
    ];
    for (const [dx, dy, r] of craters) {
        context.beginPath();
        context.arc(moonX + dx * w, moonY + dy * h, r * w, 0, TAU);
        context.fill();
    }
    // 5) 远山（两重剪影，近山带雪线）。
    fillMountainRange(context, w, h, h * 0.40, STARRY_PALETTE.mountainFar, false);
    fillMountainRange(context, w, h, h * 0.47, STARRY_PALETTE.mountainNear, true);
    // 6) 地面渐变 + 篝火暖染。
    paintVerticalGradient(context, w, h * 0.72, h, [
        [0, rgbaFromHex(STARRY_PALETTE.ground, 0)],
        [0.4, rgbaFromHex(STARRY_PALETTE.ground, 0.85)],
        [1, STARRY_PALETTE.groundLit],
    ]);
    // 7) 轻烟（低对比上升烟团）。
    for (const element of state.elements) {
        if (element.kind !== 'smoke')
            continue;
        fillStretchedPuffs(context, element.x, element.y, 1.1, 1.25, [
            [-element.sizePx * 0.3, 0, element.sizePx * 0.42],
            [element.sizePx * 0.25, -element.sizePx * 0.22, element.sizePx * 0.34],
            [0, element.sizePx * 0.2, element.sizePx * 0.3],
        ], STARRY_PALETTE.smoke, element.opacity);
    }
    // 8) 帐篷（左下）+ 篝火（中下：木柴/火焰/石圈/光晕）。
    drawTent(context, w * 0.17, h * 0.9, w, h);
    drawCampfire(context, w * 0.52, h * 0.945, w, h, clock);
    // 9) 火星（上升明灭；禁入安全区由纯计算层保证）。
    for (const element of state.elements) {
        if (element.kind !== 'ember')
            continue;
        paintGlow(context, element.x, element.y, element.sizePx * 2.6, STARRY_PALETTE.ember, element.opacity);
    }
}
const PLATE_PALETTES = {
    'floating-island': { veil: '#ffffff', textAlpha: 0.34, boardAlpha: 0.12 },
    'mint-forest': { veil: '#ffffff', textAlpha: 0.34, boardAlpha: 0.12 },
    'starry-camp': { veil: '#180e30', textAlpha: 0.38, boardAlpha: 0.14 },
};
function paintSafeZonePlates(context, theme, w, h) {
    const palette = PLATE_PALETTES[theme];
    const text = exports.SCENE_SAFE_ZONES[1];
    const textGrad = context.createLinearGradient(0, text.y * h, 0, (text.y + text.h) * h);
    textGrad.addColorStop(0, rgbaFromHex(palette.veil, palette.textAlpha));
    textGrad.addColorStop(1, rgbaFromHex(palette.veil, palette.textAlpha * 0.25));
    context.fillStyle = textGrad;
    context.fillRect(text.x * w, text.y * h, text.w * w, text.h * h);
    const board = exports.SCENE_SAFE_ZONES[0];
    const boardGrad = context.createLinearGradient(0, board.y * h, 0, (board.y + board.h) * h);
    boardGrad.addColorStop(0, rgbaFromHex(palette.veil, 0));
    boardGrad.addColorStop(0.12, rgbaFromHex(palette.veil, palette.boardAlpha));
    boardGrad.addColorStop(0.88, rgbaFromHex(palette.veil, palette.boardAlpha));
    boardGrad.addColorStop(1, rgbaFromHex(palette.veil, 0));
    context.fillStyle = boardGrad;
    context.fillRect(board.x * w, board.y * h, board.w * w, board.h * h);
}
// ===== 宿主能力探测与降级路径 =====
/**
 * 富渲染能力探测：渐变/路径 API 齐备才走精修路径。微信 Canvas 2D 均具备；
 * 缺失时（降级宿主/测试替身）回落 silhouette 简笔渲染，指令序列与旧实现
 * 逐位一致，保证任何宿主都有稳定背景。
 */
function supportsRichScene(context) {
    return (typeof context.createLinearGradient === 'function' &&
        typeof context.createRadialGradient === 'function' &&
        typeof context.beginPath === 'function' &&
        typeof context.bezierCurveTo === 'function' &&
        typeof context.arc === 'function');
}
/**
 * floating-island 降级剪影：晨空（浅蓝 + 晨光带）、三座远岛剪影、四朵漂移云叶。
 */
function drawFloatingIslandLegacy(frame, context, clock) {
    const w = frame.width;
    const h = frame.height;
    context.globalAlpha = 1;
    context.fillStyle = '#cfe8f5';
    context.fillRect(0, 0, w, h);
    context.fillStyle = '#eaf6fd';
    context.fillRect(0, 0, w, h * 0.2);
    const islandColors = ['#8db8a8', '#7aa995', '#689a83'];
    for (let i = 0; i < 3; i += 1) {
        const cx = w * (0.18 + i * 0.32);
        const baseY = h * (0.36 + i * 0.012);
        const iw = w * (0.26 - i * 0.03);
        const ih = h * (0.05 + i * 0.008);
        context.fillStyle = islandColors[i];
        context.fillRect(cx - iw / 2, baseY - ih, iw, ih * 0.55);
        context.fillRect(cx - iw * 0.36, baseY - ih * 0.5, iw * 0.72, ih * 0.5);
        context.fillRect(cx - iw * 0.1, baseY, iw * 0.2, h * 0.012);
    }
    for (let i = 0; i < 4; i += 1) {
        const drift = Math.sin(clock / 2800 + i * 1.7) * w * 0.035;
        const baseX = w * (0.1 + i * 0.24) + drift;
        const y = h * (0.06 + (i % 2) * 0.07);
        const cw = w * 0.13;
        context.globalAlpha = 0.9;
        context.fillStyle = '#ffffff';
        context.fillRect(baseX, y, cw, h * 0.014);
        context.fillRect(baseX + cw * 0.18, y - h * 0.008, cw * 0.64, h * 0.01);
        context.fillRect(baseX + cw * 0.42, y + h * 0.012, cw * 0.5, h * 0.009);
    }
    context.globalAlpha = 1;
}
/**
 * mint-forest 降级剪影：薄荷底色、两排薄荷树林（林冠轻摆）、飘落林叶与半透明柔光斑。
 */
function drawMintForestLegacy(frame, context, clock) {
    const w = frame.width;
    const h = frame.height;
    context.globalAlpha = 1;
    context.fillStyle = '#d8f3e5';
    context.fillRect(0, 0, w, h);
    context.globalAlpha = 0.3;
    context.fillStyle = '#fdf6d8';
    context.fillRect(w * 0.06, h * 0.04, w * 0.3, h * 0.1);
    context.fillRect(w * 0.58, h * 0.1, w * 0.32, h * 0.08);
    const rows = [
        { base: h * 0.34, color: '#7cc49c', offset: 0 },
        { base: h * 0.4, color: '#57a87f', offset: w * 0.08 },
    ];
    for (let row = 0; row < rows.length; row += 1) {
        const info = rows[row];
        for (let j = 0; j < 6; j += 1) {
            const sway = Math.sin(clock / 2600 + j * 0.9 + row * 0.5) * 2.4;
            const cx = w * (0.09 + j * 0.165) + info.offset + sway;
            context.globalAlpha = 1;
            context.fillStyle = '#8d6e52';
            context.fillRect(cx - w * 0.006, info.base - h * 0.025, w * 0.012, h * 0.025);
            context.fillStyle = info.color;
            context.fillRect(cx - w * 0.037, info.base - h * 0.07, w * 0.075, h * 0.022);
            context.fillRect(cx - w * 0.03, info.base - h * 0.085, w * 0.06, h * 0.018);
            context.fillRect(cx - w * 0.022, info.base - h * 0.098, w * 0.045, h * 0.015);
        }
    }
    for (let i = 0; i < 5; i += 1) {
        const lx = w * (0.12 + i * 0.19) + Math.sin(clock / 2300 + i) * w * 0.015;
        const ly = h * (0.16 + (i % 3) * 0.06) + Math.sin(clock / 2100 + i * 1.3) * h * 0.018;
        context.globalAlpha = 0.85;
        context.fillStyle = '#3f8f68';
        context.fillRect(lx, ly, w * 0.028, h * 0.012);
    }
    context.globalAlpha = 1;
}
/**
 * starry-camp 降级剪影：深紫夜空（顶部更深）、24 颗确定性星点（呼吸明暗）、
 * 底部营地三层光晕与火心（光晕脉动）。
 */
function drawStarryCampLegacy(frame, context, clock) {
    const w = frame.width;
    const h = frame.height;
    context.globalAlpha = 1;
    context.fillStyle = '#241540';
    context.fillRect(0, 0, w, h);
    context.fillStyle = '#180e30';
    context.fillRect(0, 0, w, h * 0.18);
    for (let i = 0; i < 24; i += 1) {
        const sx = frac(i * 0.6180339887 + 0.13) * w;
        const sy = frac(i * 0.3178 + 0.05) * h * 0.55;
        const size = 2 + (i % 3);
        const twinkle = 0.5 + ((Math.sin(clock / 1700 + i * 0.9) + 1) / 2) * 0.35;
        context.globalAlpha = clock === 0 ? 0.8 : twinkle;
        context.fillStyle = '#e9e4ff';
        context.fillRect(sx, sy, size, size);
    }
    const campX = w * 0.5;
    const campY = h * 0.97;
    const pulse = clock === 0 ? 0.85 : 0.75 + 0.25 * Math.sin(clock / 1300);
    const glow = [
        { gw: w * 0.34, gh: h * 0.12, alpha: 0.18 },
        { gw: w * 0.22, gh: h * 0.08, alpha: 0.3 },
        { gw: w * 0.12, gh: h * 0.045, alpha: 0.45 },
    ];
    context.fillStyle = '#f4c06a';
    for (const layer of glow) {
        context.globalAlpha = layer.alpha * pulse;
        context.fillRect(campX - layer.gw / 2, campY - layer.gh, layer.gw, layer.gh);
    }
    context.globalAlpha = 1;
    context.fillStyle = '#f2823f';
    context.fillRect(campX - w * 0.017, campY - h * 0.018, w * 0.035, h * 0.018);
}
const RICH_SCENE_DRAWERS = {
    'floating-island': drawFloatingIslandScene,
    'mint-forest': drawMintForestScene,
    'starry-camp': drawStarryCampScene,
};
/** 统一入口：先画满幅天空底色，再叠加主题结构；只改视觉，不返回任何状态。 */
function drawSceneTheme(theme, frame, context) {
    const clock = ambientClockMs(frame);
    if (supportsRichScene(context)) {
        const state = computeSceneAmbient(theme, {
            timeMs: clock,
            viewport: { width: frame.width, height: frame.height },
        });
        context.globalAlpha = 1;
        RICH_SCENE_DRAWERS[theme](frame, context, state, clock);
        context.globalAlpha = 1;
        paintSafeZonePlates(context, theme, frame.width, frame.height);
        return;
    }
    if (theme === 'floating-island') {
        drawFloatingIslandLegacy(frame, context, clock);
        return;
    }
    if (theme === 'mint-forest') {
        drawMintForestLegacy(frame, context, clock);
        return;
    }
    drawStarryCampLegacy(frame, context, clock);
}

},
"components/canvas-stage/skill-renderer.js":function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SkillRenderer = void 0;
exports.skillRendererImageSources = skillRendererImageSources;
exports.renderWingSkill = renderWingSkill;
// 三宠统一 Canvas Renderer：基础棋盘复用 Canvas2DRenderer，技能层只读真实 effect。
const scene_frame_1 = require("./scene-frame");
const renderer_1 = require("./renderer");
const putong_renderer_1 = require("./putong-renderer");
const direction_renderer_1 = require("./direction-renderer");
function skillRendererImageSources(frame) {
    return frame.pet.petId === 'pu-tong' || frame.skill.effect?.petId === 'pu-tong'
        ? putong_renderer_1.PUTONG_CANVAS_IMAGE_SOURCES
        : [];
}
function ringCenter(rect) {
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}
/** 两翼先后照亮 revealedIds；弧线走卡上缘，双卡同步浮起由 sceneCardPerformanceAt 驱动。 */
function renderWingSkill(frame, context) {
    const effect = frame.skill.effect;
    if (effect?.kind !== 'reveal' || !['casting', 'active', 'resolve'].includes(frame.skill.phase))
        return;
    if (frame.petRig?.choreography === undefined) {
        if (frame.skill.phase !== 'active')
            return;
        const revealed = new Set(effect.revealedIds);
        const rects = [];
        for (let index = 0; index < frame.board.cards.length; index += 1) {
            const card = frame.board.cards[index];
            const rect = (0, scene_frame_1.cardRectAt)(frame.layout, index);
            if (card !== undefined && rect !== null && revealed.has(card.id))
                rects.push(rect);
        }
        context.save();
        context.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
        const pulse = frame.reducedMotion ? 0.9 : 0.75 + Math.sin(frame.timestamp / 170) * 0.15;
        for (const rect of rects) {
            const center = ringCenter(rect);
            context.globalAlpha = pulse;
            context.strokeStyle = '#e8d68e';
            context.lineWidth = 2;
            for (const inset of [4, 9]) {
                context.beginPath();
                context.arc(center.x, center.y, Math.max(8, Math.min(rect.width, rect.height) / 2 - inset), 0, Math.PI * 2);
                context.stroke();
            }
        }
        if (rects.length === 2) {
            const first = ringCenter(rects[0]);
            const second = ringCenter(rects[1]);
            context.globalAlpha = frame.reducedMotion ? 0.45 : pulse * 0.5;
            context.beginPath();
            context.moveTo(first.x, first.y);
            context.lineTo(second.x, second.y);
            context.stroke();
        }
        context.restore();
        return;
    }
    const revealed = new Set(effect.revealedIds);
    const rects = [];
    for (let index = 0; index < frame.board.cards.length; index += 1) {
        const card = frame.board.cards[index];
        const rect = (0, scene_frame_1.cardRectAt)(frame.layout, index);
        if (card !== undefined && rect !== null && revealed.has(card.id))
            rects.push(rect);
    }
    const choreography = frame.petRig?.choreography;
    const progress = frame.reducedMotion ? 1 : choreography === undefined ? 0.65 : Math.min(1, Math.max(0, (choreography.timestamp - choreography.startedAt) / Math.max(1, choreography.durationMs)));
    const resolving = frame.skill.phase === 'resolve';
    context.save();
    context.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
    const pet = (0, scene_frame_1.scenePetRigDestRect)(frame);
    const origin = ringCenter(pet);
    context.strokeStyle = '#f3dfa0';
    context.lineWidth = 3;
    for (const side of [-1, 1]) {
        context.globalAlpha = frame.reducedMotion ? 0.65 : 0.55 + 0.25 * Math.sin(progress * Math.PI);
        context.beginPath();
        context.arc(origin.x + side * pet.width * 0.24, origin.y, pet.width * 0.16, 0, Math.PI * 2);
        context.stroke();
    }
    for (let index = 0; index < rects.length; index += 1) {
        const rect = rects[index];
        const center = ringCenter(rect);
        const lit = frame.reducedMotion || progress >= (index === 0 ? 0.12 : 0.32);
        if (!lit)
            continue;
        const shrink = resolving ? Math.max(0.35, 1 - progress * 0.65) : 1;
        context.globalAlpha = 0.88;
        context.strokeStyle = index === 0 ? '#f3dfa0' : '#bfe8e0';
        context.lineWidth = 2.5;
        // 只画边缘光圈与两翼小弧，水果中心不覆盖。
        for (const inset of [4, 9]) {
            context.beginPath();
            context.arc(center.x, center.y, Math.max(8, (Math.min(rect.width, rect.height) / 2 - inset) * shrink), 0, Math.PI * 2);
            context.stroke();
        }
        const wingY = rect.y + 8;
        for (const side of [-1, 1]) {
            context.beginPath();
            context.arc(center.x + side * rect.width * 0.24, wingY, 5, 0, Math.PI * 2);
            context.stroke();
        }
    }
    if (rects.length === 2) {
        const first = rects[0];
        const second = rects[1];
        context.globalAlpha = frame.reducedMotion ? 0.65 : 0.45 + progress * 0.35;
        context.strokeStyle = '#e8d68e';
        context.lineWidth = 2;
        context.beginPath();
        const from = { x: first.x + first.width / 2, y: first.y + 4 };
        const to = { x: second.x + second.width / 2, y: second.y + 4 };
        const control = { x: (from.x + to.x) / 2, y: Math.min(first.y, second.y) - 24 };
        context.moveTo(from.x, from.y);
        for (let step = 1; step <= 16; step += 1) {
            const t = step / 16;
            context.lineTo((1 - t) ** 2 * from.x + 2 * (1 - t) * t * control.x + t ** 2 * to.x, (1 - t) ** 2 * from.y + 2 * (1 - t) * t * control.y + t ** 2 * to.y);
        }
        context.stroke();
    }
    context.restore();
}
class SkillRenderer {
    render(frame, context, images) {
        (0, renderer_1.renderSceneFrame)(frame, context, images);
        const choreography = frame.petRig?.choreography;
        const skillFrame = frame.skill.effect !== null || choreography === undefined ? frame : {
            ...frame, skill: { effect: choreography.effect, phase: choreography.phase },
        };
        switch (skillFrame.skill.effect?.kind) {
            case 'candidates':
                (0, putong_renderer_1.renderPutongSkill)(skillFrame, context, images);
                break;
            case 'direction':
                (0, direction_renderer_1.renderDirectionSkill)(skillFrame, context);
                break;
            case 'reveal':
                renderWingSkill(skillFrame, context);
                break;
            default:
                break;
        }
    }
}
exports.SkillRenderer = SkillRenderer;

},
"components/shared/game-contract.js":function(require,module,exports){
"use strict";
// 共享组件契约：后续组件卡唯一依赖的类型与事件名来源。
//
// 覆盖 7 个组件：game-hud / game-actions / companion-guide / memory-board /
// level-select-dialog / result-dialog / pet-collection-dialog（第 7 个：宠物
// 图鉴共享视图，组件本体由后续卡实现，本文件只登记契约）。
// 契约边界：
// - properties 全部为 plain 可序列化数据（string / number / boolean / plain object / array），
//   组件不直接接触 GameState / LevelConfig 等领域类型；
// - 事件负载只允许本文件声明的 detail 形状（cardtap {id}；select {level}；
//   redeem / carry {petId}；audiochange 单频道单字段；均须过对应守卫，其余无负载）；
// - 严禁把 wx、存储、定时器带入组件；一切用户意图经 triggerEvent 交回页面。
// VM 构造函数见 view-models.ts（纯函数，可独立测试）。
Object.defineProperty(exports, "__esModule", { value: true });
exports.SHARED_EVENT_NAMES = exports.PET_COLLECTION_DIALOG_EVENTS = exports.RESULT_DIALOG_EVENTS = exports.LEVEL_SELECT_DIALOG_EVENTS = exports.MEMORY_BOARD_EVENTS = exports.COMPANION_GUIDE_EVENTS = exports.GAME_ACTIONS_EVENTS = exports.GAME_HUD_EVENTS = exports.SHARED_COMPONENT_NAMES = void 0;
exports.isCardTapDetail = isCardTapDetail;
exports.isLevelSelectDetail = isLevelSelectDetail;
exports.isPetActionDetail = isPetActionDetail;
exports.isAudioSettingChangeDetail = isAudioSettingChangeDetail;
const pets_1 = require("../../utils/pets");
// ==================== 组件名 ====================
/** 共享组件名（与 components/<name>/ 目录一致）。 */
exports.SHARED_COMPONENT_NAMES = [
    'game-hud',
    'game-actions',
    'companion-guide',
    'memory-board',
    'level-select-dialog',
    'result-dialog',
    'pet-collection-dialog',
];
// ==================== 事件契约 ====================
/** game-hud 事件：选关与轻量音频设置。 */
exports.GAME_HUD_EVENTS = {
    /** 顶部关卡入口被点：页面唤醒 level-select-dialog。无负载。 */
    openSelect: 'openselect',
    /** 世界铭牌音频入口被点：打开 fixed 设置层，不改变棋盘几何。无负载。 */
    openAudio: 'openaudio',
    /** 关闭音频设置层。无负载。 */
    closeAudio: 'closeaudio',
    /** 修改音乐/音效独立开关或音量；detail = AudioSettingChangeDetail。 */
    changeAudio: 'audiochange',
};
/** game-actions 事件：提示 / 重开 / 结识。 */
exports.GAME_ACTIONS_EVENTS = {
    /** 当前宠物技能主 CTA（已拥有并携带宠物时）。无负载。 */
    hint: 'hint',
    /** 紧凑重开次按钮。无负载。 */
    reset: 'reset',
    /**
     * 无宠物时主 CTA「结识拾忆灵」被点：与 companion-guide 空宠物位的结识入口
     * 共用同一事件名，页面打开宠物图鉴。无负载。
     */
    meet: 'meet',
};
/** companion-guide 事件：结识拾忆灵。 */
exports.COMPANION_GUIDE_EVENTS = {
    /**
     * 空宠物位的「结识拾忆灵」入口被点（仅无宠物时渲染）：与 game-actions
     * 主 CTA 的结识意图同名为 meet，页面统一打开宠物图鉴。无负载。
     */
    meet: 'meet',
};
/** memory-board 事件：点卡片。 */
exports.MEMORY_BOARD_EVENTS = {
    /** 点击一张卡；detail = { id }（卡片 id，与 GameState.cards[].id 同源）。 */
    cardTap: 'cardtap',
};
/** level-select-dialog 事件：关闭 / 选关。 */
exports.LEVEL_SELECT_DIALOG_EVENTS = {
    /** 关闭弹层（关闭按钮 / 遮罩）。无负载。 */
    close: 'close',
    /** 选择一座浮岛；detail = { level }（1~10）。 */
    select: 'select',
};
/** result-dialog 事件：重试 / 下一关 / 去选关 / 去营地。 */
exports.RESULT_DIALOG_EVENTS = {
    /** 重开本关。无负载。 */
    retry: 'retry',
    /** 进入下一关（仅通关且非第 10 关出现）。无负载。 */
    next: 'next',
    /** 去选关弹层。无负载。 */
    chooseLevel: 'chooselevel',
    /**
     * 胜后「结识与配置」意图：进入关间营地（共鸣营地）结识宠物并配置携带。
     * 仅胜局出现；无负载。营地兑换/换宠不得重玩胜利局或重复发奖，
     * 由页面裁决（本契约只登记用户意图）。
     */
    camp: 'camp',
};
/** pet-collection-dialog 事件：关闭 / 兑换 / 携带 / 下一关。 */
exports.PET_COLLECTION_DIALOG_EVENTS = {
    /** 关闭弹层（关闭按钮 / 遮罩）；与 level-select-dialog 共用全局 close 事件名。无负载。 */
    close: 'close',
    /** 兑换一只可兑换宠物；detail = { petId }（须过 isPetActionDetail 守卫）。 */
    redeem: 'redeem',
    /** 切换携带宠物（仅已拥有宠物）；detail = { petId }（须过 isPetActionDetail 守卫）。 */
    carry: 'carry',
    /**
     * 关间营地（mode='camp'）的「继续下一关」CTA：与 result-dialog 的 next
     * 同名同语义（进入下一关），无负载；仅 camp 模式出现。
     */
    next: 'next',
};
/** 全部事件名（16 个，测试锁定集合不漂移；close / next 为多弹层共用名，各只计一次）。 */
exports.SHARED_EVENT_NAMES = [
    exports.GAME_HUD_EVENTS.openSelect,
    exports.GAME_HUD_EVENTS.openAudio,
    exports.GAME_HUD_EVENTS.closeAudio,
    exports.GAME_HUD_EVENTS.changeAudio,
    exports.GAME_ACTIONS_EVENTS.hint,
    exports.GAME_ACTIONS_EVENTS.reset,
    exports.GAME_ACTIONS_EVENTS.meet,
    exports.MEMORY_BOARD_EVENTS.cardTap,
    exports.LEVEL_SELECT_DIALOG_EVENTS.close,
    exports.LEVEL_SELECT_DIALOG_EVENTS.select,
    exports.RESULT_DIALOG_EVENTS.retry,
    exports.RESULT_DIALOG_EVENTS.next,
    exports.RESULT_DIALOG_EVENTS.chooseLevel,
    exports.RESULT_DIALOG_EVENTS.camp,
    exports.PET_COLLECTION_DIALOG_EVENTS.redeem,
    exports.PET_COLLECTION_DIALOG_EVENTS.carry,
];
/** 负载守卫：页面/组件接收事件时先校验 detail 形状，不合法直接忽略。 */
function isCardTapDetail(value) {
    return (typeof value === 'object' &&
        value !== null &&
        typeof value.id === 'string' &&
        value.id !== '');
}
function isLevelSelectDetail(value) {
    if (typeof value !== 'object' || value === null) {
        return false;
    }
    const level = value.level;
    return (typeof level === 'number' &&
        Number.isInteger(level) &&
        level >= 1 &&
        level <= 10);
}
/**
 * redeem / carry 负载守卫：petId 必须是宠物目录（utils/pets PET_CATALOG）
 * 内的合法 id。合法集合单一来源于目录，后续三宠扩展无需改本守卫。
 */
function isPetActionDetail(value) {
    if (typeof value !== 'object' || value === null) {
        return false;
    }
    return (0, pets_1.isPetId)(value.petId);
}
/** 只接受已知频道/字段与对应类型；音量超出 0~1 的伪造事件在页面边界拒绝。 */
function isAudioSettingChangeDetail(value) {
    if (typeof value !== 'object' || value === null)
        return false;
    const detail = value;
    if (detail.channel !== 'music' && detail.channel !== 'sfx')
        return false;
    if (detail.field === 'enabled')
        return typeof detail.value === 'boolean';
    if (detail.field === 'volume') {
        return (typeof detail.value === 'number' &&
            Number.isFinite(detail.value) &&
            detail.value >= 0 &&
            detail.value <= 1);
    }
    return false;
}

},
"components/shared/layout-rpx.js":function(require,module,exports){
"use strict";
// 布局 rpx 契约：抽取自 pages/index/index.ts 的 buildLayoutRpx / layoutSceneForStatus。
//
// 规则（与页面现有实现逐行等价，禁止另写尺寸公式）：
// - 尺寸类字段经 mobile-layout.pxToRpx 换算（750rpx = 视口宽）；
// - rows / columns / compactLevel 等计数与布尔（fits / viewportDegraded 等）原样保留；
// - 换算白名单 RPX_KEYS 与页面保持同一份语义。
// 本模块为纯函数，不引入 wx / 存储 / 定时器；后续组件卡与集成卡统一从这里导入。
Object.defineProperty(exports, "__esModule", { value: true });
exports.RPX_KEYS = void 0;
exports.toRpxTree = toRpxTree;
exports.buildLayoutRpx = buildLayoutRpx;
exports.layoutSceneForStatus = layoutSceneForStatus;
exports.isDenseCompact = isDenseCompact;
const mobile_layout_1 = require("../../utils/mobile-layout");
/** rpx 换算白名单：只换算尺寸类字段；rows/columns 等计数与布尔原样保留。 */
exports.RPX_KEYS = new Set([
    'top',
    'left',
    'width',
    'height',
    'padding',
    'paddingTop',
    'paddingBottom',
    'marginX',
    'marginY',
    'availableHeight',
    'contentWidth',
    'contentLeft',
    'overflowY',
    'cardWidth',
    'cardHeight',
    'gapX',
    'gapY',
    'cardFontSize',
    'cardBorderRadius',
    'primaryFontSize',
    'secondaryFontSize',
    'fontSize',
    'itemWidth',
    'itemHeight',
    'itemFontSize',
    'headerHeight',
    'headerFontSize',
    'closeTargetPx',
    'footerHeight',
    'footerFontSize',
    'titleHeight',
    'titleFontSize',
    'statRowHeight',
    'statRowFontSize',
    'statGapY',
    'buttonHeight',
    'buttonFontSize',
    'buttonGapX',
    // 宠物图鉴 overlay（petCollection）新增尺寸键：余额行 / 状态字号 / 形象边长 /
    // 操作宽。计数（rows/columns）与布尔（fits）仍不在白名单，原样保留。
    'balanceHeight',
    'balanceFontSize',
    'statusFontSize',
    'imageSize',
    'actionWidth',
]);
/** 递归镜像布局树：白名单内数值字段经 pxToRpx 换算，其余字段原样复制。 */
function toRpxTree(node, key, width) {
    if (typeof node === 'number') {
        return exports.RPX_KEYS.has(key) ? (0, mobile_layout_1.pxToRpx)(node, width) : node;
    }
    if (Array.isArray(node)) {
        return node.map((item) => toRpxTree(item, key, width));
    }
    if (typeof node === 'object' && node !== null) {
        const result = {};
        for (const [childKey, value] of Object.entries(node)) {
            result[childKey] = toRpxTree(value, childKey, width);
        }
        return result;
    }
    return node;
}
/**
 * 把 mobile-layout 的 px 布局镜像为 rpx 布局（结构与 GameLayout 完全同构，
 * 尺寸字段值为 rpx，计数/布尔/文案字段不变）。组件卡消费 rpx 值写内联样式。
 */
function buildLayoutRpx(layout) {
    return toRpxTree(layout, 'layout', layout.viewportWidth);
}
/** 状态 → 布局场景；hint/mismatch 瞬态并入 playing，横幅档位由纯计算决定。 */
function layoutSceneForStatus(status) {
    if (status === 'preview')
        return 'preview';
    if (status === 'won')
        return 'won';
    if (status === 'lost')
        return 'lost';
    return 'playing';
}
/** 密集档判定：compactLevel === 2 时组件切换 dense 视觉（压缩陪伴文案与辅助字）。 */
function isDenseCompact(layout) {
    return layout.compactLevel === 2;
}

},
"components/shared/skill-presentation.js":function(require,module,exports){
"use strict";
// 技能演出唯一注册表与纯 VM。
// 领域 effect 只描述“发生了什么”；这里集中描述“如何演出、演出多久”。
// 页面只推进 phase，组件/H5 只消费 token，不各自维护 petId 分支或时长表。
Object.defineProperty(exports, "__esModule", { value: true });
exports.SKILL_PRESENTATION_REGISTRY = void 0;
exports.getSkillPresentation = getSkillPresentation;
function definition(petMotion, boardTheme, staticPetMotion, staticBoardTheme) {
    return Object.freeze({
        petMotion,
        boardTheme,
        castingDurationMs: 260,
        resolveAfterMs: 1200,
        staticFallback: Object.freeze({
            petMotion: staticPetMotion,
            boardTheme: staticBoardTheme,
        }),
    });
}
/** 新宠物只新增登记；页面、组件与 H5 不新增 petId 条件分支。 */
exports.SKILL_PRESENTATION_REGISTRY = Object.freeze({
    'pu-tong': definition('leaf-gaze', 'leaf-scan', 'leaf-gaze-static', 'leaf-scan-static'),
    'dou-hao-wei': definition('trail-leap', 'footprint-compass', 'trail-leap-static', 'footprint-compass-static'),
    'tuan-yi-zai': definition('wing-pulse', 'wing-link', 'wing-pulse-static', 'wing-link-static'),
});
const EMPTY_STATIC_FALLBACK = Object.freeze({
    petMotion: 'idle',
    boardTheme: 'none',
});
/**
 * 返回冻结的 plain VM：casting 仅宠物动作，active 才开放棋盘主题与 effect，
 * resolve/idle 都撤回动态演出。缺省 active 兼容既有 VM 调用方。
 */
function getSkillPresentation(petId, phase = 'active') {
    const registered = petId === null ? undefined : exports.SKILL_PRESENTATION_REGISTRY[petId];
    if (registered === undefined) {
        return Object.freeze({
            petId: '',
            phase,
            petMotion: 'idle',
            boardTheme: 'none',
            castingDurationMs: 0,
            resolveAfterMs: 0,
            staticFallback: EMPTY_STATIC_FALLBACK,
        });
    }
    const showMotion = phase === 'casting' || phase === 'active';
    const showBoard = phase === 'active';
    return Object.freeze({
        petId: petId ?? '',
        phase,
        petMotion: showMotion ? registered.petMotion : 'idle',
        boardTheme: showBoard ? registered.boardTheme : 'none',
        castingDurationMs: registered.castingDurationMs,
        resolveAfterMs: registered.resolveAfterMs,
        staticFallback: Object.freeze({
            petMotion: showMotion ? registered.staticFallback.petMotion : 'idle',
            boardTheme: showBoard ? registered.staticFallback.boardTheme : 'none',
        }),
    });
}

},
"components/shared/view-models.js":function(require,module,exports){
"use strict";
// plain view-model 纯函数：把 GameState / LevelConfig / 进度 / 最佳成绩映射为
// game-contract.ts 声明的组件 VM。全部为无副作用纯函数：
// - 不读 wx、不碰存储、不起定时器、不改游戏状态；
// - 不修改任何入参（页面可安全复用同一 GameState 引用）；
// - 数值/文案均由 utils/game.ts 与 utils/challenge.ts 的既有纯逻辑派生。
Object.defineProperty(exports, "__esModule", { value: true });
exports.PET_READONLY_HINT_TEXT = exports.CAMP_CONTINUE_TEXT = exports.CAMP_TITLE_TEXT = exports.CAMP_EYEBROW_TEXT = exports.PET_SKILL_PRESENTATIONS = exports.TUANYIZAI_GUIDE_TEXTS = exports.DOUHAOWEI_GUIDE_TEXTS = exports.COMPANION_GUIDE_TEXTS = exports.PET_COLLECTION_STATUS_TEXTS = exports.MEET_CAPTION_TEXT = exports.COMPANION_EMPTY_GUIDE_TEXT = exports.MEET_CTA_TEXT = exports.HINT_ENERGY_COST_TEXT = exports.COMPANION_NAME = exports.LEVEL_ISLAND_NAMES = void 0;
exports.formatBestRecord = formatBestRecord;
exports.formatStarlight = formatStarlight;
exports.petImageOf = petImageOf;
exports.activePetDefinitionOf = activePetDefinitionOf;
exports.companionGuideKeyForGame = companionGuideKeyForGame;
exports.buildCompanionGuide = buildCompanionGuide;
exports.buildAudioSettingsViewModel = buildAudioSettingsViewModel;
exports.buildHudViewModel = buildHudViewModel;
exports.hintStateForGame = hintStateForGame;
exports.isHintDisabled = isHintDisabled;
exports.buildActionsViewModel = buildActionsViewModel;
exports.mismatchedSelectedIds = mismatchedSelectedIds;
exports.buildBoardSkillViewModel = buildBoardSkillViewModel;
exports.buildCardViewModels = buildCardViewModels;
exports.buildMatchProgress = buildMatchProgress;
exports.isBoardInteractive = isBoardInteractive;
exports.buildMemoryBoard = buildMemoryBoard;
exports.buildLevelSelectViewModel = buildLevelSelectViewModel;
exports.elapsedSecondsOfGame = elapsedSecondsOfGame;
exports.resultTitleForGame = resultTitleForGame;
exports.buildResultViewModel = buildResultViewModel;
exports.buildPetCollectionViewModel = buildPetCollectionViewModel;
exports.buildCampRewardViewModel = buildCampRewardViewModel;
exports.buildPetCollectionCampProperties = buildPetCollectionCampProperties;
const game_1 = require("../../utils/game");
const challenge_1 = require("../../utils/challenge");
const manifest_1 = require("../../assets/manifest");
const pet_skills_1 = require("../../utils/pet-skills");
const pets_1 = require("../../utils/pets");
const audio_1 = require("../../utils/audio");
const layout_rpx_1 = require("./layout-rpx");
const skill_presentation_1 = require("./skill-presentation");
// ==================== 原型命名与固定文案 ====================
/** 每关最佳步数/用时记录的显示格式（与页面 bestTextFor 一致）。 */
function formatBestRecord(score) {
    return `${score.moves} 步 · ${(0, game_1.formatTime)(score.seconds)}`;
}
/** 星光千分位（如 1860 →「1,860」）；测试用固定实现，不依赖运行环境 locale。 */
function formatStarlight(value) {
    const text = String(Math.max(0, Math.trunc(value)));
    return text.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
/** 10 座浮岛名（原型 levels 数据的正式命名，键 = 关卡号）。 */
exports.LEVEL_ISLAND_NAMES = {
    1: '初芽岛',
    2: '风铃岛',
    3: '溪流岛',
    4: '萤光岛',
    5: '蜜语岛',
    6: '云芽岛',
    7: '月桂岛',
    8: '彩虹岛',
    9: '梦境岛',
    10: '星雾岛',
};
/** 蒲瞳宠物名。 */
exports.COMPANION_NAME = '蒲瞳';
/** 三宠技能统一消耗（与 pet-skills.ts 的 -1 共鸣能量一致；星光不再扣分）。 */
exports.HINT_ENERGY_COST_TEXT = '−1 共鸣';
/** 无宠物结识 CTA 文案（兼容保留：局中组件已退役 meet 入口，
 *  页面与旧断言仍可消费该字段；营地才是唯一结识场景）。 */
exports.MEET_CTA_TEXT = '结识拾忆灵';
/** 无宠物时 companion 的一句空态引导（读屏口径：指向通关后营地）。 */
exports.COMPANION_EMPTY_GUIDE_TEXT = '暂无伙伴——通关后在胜后营地结识并配置出战伙伴。';
/** 无宠物时主 CTA 副文案（兼容保留：局中 game-actions 无宠物分支
 *  已改为静态状态位，不再渲染该文案）。 */
exports.MEET_CAPTION_TEXT = '记忆碎片可兑换伙伴';
/** 图鉴状态文字：键 = PetCollectionItemStatus。 */
exports.PET_COLLECTION_STATUS_TEXTS = {
    insufficient: '碎片不足',
    redeemable: '可兑换',
    owned: '已拥有',
    carried: '已携带',
    future: '即将到来',
};
/** 三宠 PNG 全部统一消费 PET_IMAGE_MAP；旧 COMPANION_IMAGE 仅由 manifest 自身保留兼容。 */
function petImageOf(petId) {
    return manifest_1.PET_IMAGE_MAP[petId] ?? '';
}
/**
 * 携带宠物解析：activePetId 必须是目录内合法 id 且在 ownedPetIds 中才生效
 * （防御未经 parsePetMeta 清洗的输入）；缺省 / null / 未拥有一律回 null。
 * 不把 activePetId 写死为 pu-tong——三宠共用 PET_CATALOG 与 PET_IMAGE_MAP。
 */
function activePetDefinitionOf(petMeta) {
    if (petMeta === null || petMeta === undefined) {
        return null;
    }
    const active = petMeta.activePetId;
    if (active === null || !petMeta.ownedPetIds.includes(active)) {
        return null;
    }
    return (0, pets_1.getPetDefinition)(active);
}
/** 蒲瞳引导句：键 = 状态 + 瞬态（mismatch/hint 优先于 playing 默认句）。 */
exports.COMPANION_GUIDE_TEXTS = {
    ready: '准备好了吗？翻开一张卡片，我陪你找第一对共鸣。',
    preview: '先把这些果实的轮廓记住，马上就要开始了。',
    playing: '先翻你记得的那张，我会陪你找到共鸣。',
    mismatch: '这两张不同，轮廓已经记住啦。',
    hint: '我把一对温柔照亮，趁亮记住它们的位置。',
    won: '共鸣完成！这座浮岛的记忆被点亮了。',
    lostTime: '时间先溜走了一步，下次我们再快一点点。',
    lostMoves: '步数用完了，慢慢来，记忆会回来的。',
};
/** 逗号尾独立陪伴文案：方向、罗盘和脚印不再是蒲瞳的“照亮一对”。 */
exports.DOUHAOWEI_GUIDE_TEXTS = {
    ready: '先翻一张卡，我的尾巴会替你认出同伴的方向。',
    preview: '记住果实的位置，稍后跟着小脚印出发。',
    playing: '先翻你记得的那张，我用尾巴为你指路。',
    mismatch: '方向换一边，小脚印已经记下这次失配。',
    hint: '跟着罗盘与脚印走，首卡还替你保留着。',
    won: '所有脚印都连成共鸣啦，下一座岛继续出发。',
    lostTime: '时间走到终点了，下次沿最近的脚印再试试。',
    lostMoves: '步数用完了，下次先看清罗盘再迈步。',
};
/** 团翼仔独立陪伴文案：精准一对与临时照亮是第三种表现。 */
exports.TUANYIZAI_GUIDE_TEXTS = {
    ready: '先翻一张卡，我会展开双翼寻找它的唯一同伴。',
    preview: '把果实轮廓收进记忆里，双翼马上陪你起飞。',
    playing: '选定一张首卡，我就能精准照亮它的同伴。',
    mismatch: '双翼记下这两张不同，下一次会更准确。',
    hint: '双翼只照亮这一首一尾，趁亮记住精准一对。',
    won: '每一对都被双翼点亮，浮岛重新闪闪发光。',
    lostTime: '时间先飞走了，下次双翼会再快一点。',
    lostMoves: '步数用完了，休整双翼后再精准出发。',
};
/** 技能名与文案单一来源：三宠不是同一“提示”换名。 */
exports.PET_SKILL_PRESENTATIONS = {
    'pu-tong': {
        kind: 'candidates',
        skillName: '候选区域',
        actionCaption: '圈出背面候选区域',
        guides: exports.COMPANION_GUIDE_TEXTS,
    },
    'dou-hao-wei': {
        kind: 'direction',
        skillName: '方向脚印',
        actionCaption: '显示罗盘方向与脚印',
        guides: exports.DOUHAOWEI_GUIDE_TEXTS,
    },
    'tuan-yi-zai': {
        kind: 'reveal',
        skillName: '精准照亮',
        actionCaption: '精准照亮唯一一对',
        guides: exports.TUANYIZAI_GUIDE_TEXTS,
    },
};
/** 状态 → 一句蒲瞳引导（mismatch / hint 瞬态优先；每句均为单句文案）。 */
function companionGuideKeyForGame(game) {
    if (game.hintIds.length > 0) {
        return 'hint';
    }
    if (game.status === 'preview') {
        return 'preview';
    }
    if (game.status === 'won') {
        return 'won';
    }
    if (game.status === 'lost') {
        return game.failureReason === 'moves' ? 'lostMoves' : 'lostTime';
    }
    if (game.status === 'playing' && mismatchedSelectedIds(game).length > 0) {
        return 'mismatch';
    }
    if (game.status === 'ready') {
        return 'ready';
    }
    return 'playing';
}
/** casting/resolve/idle 只收回展示层 effect，不改页面持有的真实 GameState。 */
function gameForSkillPhase(game, phase) {
    if (phase === 'active' || game.skillEffect === null) {
        return game;
    }
    const terminal = game.status === 'won' || game.status === 'lost';
    // 领域 resolver 对终局刻意 no-op；展示层仍须撤回 effect。借同一纯函数生成
    // 临时视图后恢复终局状态，不改规则、不改页面持有的真实 GameState。
    const resolved = (0, game_1.resolvePetSkill)(terminal ? { ...game, status: 'playing' } : game);
    return terminal ? { ...resolved, status: game.status } : resolved;
}
/**
 * 蒲瞳引导 properties：携带宠物时为形象 + 一句话；无宠物（缺省 / activePetId
 * null / 未拥有）为空宠物位 + 静态「暂无伙伴」提示（局中无结识点击入口，
 * 结识与携带由通关后营地承接）。meetLabel 等旧字段保留兼容（页面与既有
 * 断言仍消费）。第三参为可选宠物输入（页面传入 utils/pets 的 PetMeta 即可），
 * 兼容既有两参调用——缺省不提供免费蒲瞳技能。
 */
function buildCompanionGuide(game, layoutRpx, petMeta, phase = 'active') {
    const compact = layoutRpx === undefined ? false : (0, layout_rpx_1.isDenseCompact)(layoutRpx);
    const pet = activePetDefinitionOf(petMeta);
    const visibleGame = gameForSkillPhase(game, phase);
    if (pet === null) {
        const skillPresentation = (0, skill_presentation_1.getSkillPresentation)(null, phase);
        return {
            hasPet: false,
            petId: '',
            petName: '',
            petImage: '',
            skillKind: '',
            skillName: '',
            phase: skillPresentation.phase,
            petMotion: skillPresentation.petMotion,
            staticPetMotion: skillPresentation.staticFallback.petMotion,
            petFacing: 'front',
            directionLabel: '',
            directionArrow: '',
            guide: exports.COMPANION_EMPTY_GUIDE_TEXT,
            meetLabel: exports.MEET_CTA_TEXT,
            compact,
        };
    }
    const presentation = exports.PET_SKILL_PRESENTATIONS[pet.id];
    const skillPresentation = (0, skill_presentation_1.getSkillPresentation)(pet.id, phase);
    const effect = visibleGame.skillEffect?.petId === pet.id ? visibleGame.skillEffect : null;
    const direction = effect?.kind === 'direction' ? effect : null;
    let guide = presentation.guides[companionGuideKeyForGame(visibleGame)];
    if (effect?.kind === 'candidates') {
        guide = `${effect.candidateIds.length} 张背面卡组成候选区域，首卡保持翻开，答案仍藏在其中。`;
    }
    else if (direction !== null) {
        guide = `同伴在${direction.directionLabel}，跟着 ${direction.footprintCount} 枚小脚印与罗盘前进。`;
    }
    else if (effect?.kind === 'reveal') {
        guide = '双翼精准照亮首卡与唯一同伴，记住这一对的位置。';
    }
    return {
        hasPet: true,
        petId: pet.id,
        petName: pet.name,
        petImage: petImageOf(pet.id),
        skillKind: presentation.kind,
        skillName: presentation.skillName,
        phase: skillPresentation.phase,
        petMotion: skillPresentation.petMotion,
        staticPetMotion: skillPresentation.staticFallback.petMotion,
        petFacing: direction?.direction ?? 'front',
        directionLabel: direction?.directionLabel ?? '',
        directionArrow: direction?.arrow ?? '',
        guide,
        meetLabel: '',
        compact,
    };
}
// ==================== HUD / 操作 ====================
/** 音频设置只映射本频道数据；减少动态由组件 CSS 独立处理，不在此互相联动。 */
function buildAudioSettingsViewModel(settings = audio_1.DEFAULT_AUDIO_SETTINGS, visible = false) {
    return {
        visible,
        musicEnabled: settings.music.enabled,
        sfxEnabled: settings.sfx.enabled,
        musicVolume: settings.music.volume,
        sfxVolume: settings.sfx.volume,
        musicVolumeText: `${Math.round(settings.music.volume * 100)}%`,
        sfxVolumeText: `${Math.round(settings.sfx.volume * 100)}%`,
    };
}
/** game-hud properties：时间主焦点 + 轻量统计 + 独立音频设置。 */
function buildHudViewModel(game, config, layoutRpx, audioSettings = audio_1.DEFAULT_AUDIO_SETTINGS, audioVisible = false) {
    return {
        level: config.level,
        levelLabel: config.label,
        islandName: exports.LEVEL_ISLAND_NAMES[config.level],
        timeText: (0, game_1.formatTime)(game.remainingSeconds ?? 0),
        movesText: `${game.moves} / ${game.moveLimit ?? 0}`,
        scoreText: String(game.score),
        streakText: `×${game.currentStreak}`,
        compact: layoutRpx === undefined ? false : (0, layout_rpx_1.isDenseCompact)(layoutRpx),
        audio: buildAudioSettingsViewModel(audioSettings, audioVisible),
    };
}
/** 主 CTA 状态与真实技能守卫一致：必须先恰好首翻一张，再分派当前宠物技能。 */
function hintStateForGame(game, petMeta) {
    if (petMeta === null || petMeta === undefined) {
        return 'no-pet';
    }
    const pet = activePetDefinitionOf(petMeta);
    if (pet === null) {
        return 'no-pet';
    }
    if (game.hintUsed) {
        return 'used';
    }
    if (game.resonanceEnergy < 1) {
        return 'no-energy';
    }
    if (game.hintIds.length > 0 || game.skillEffect !== null) {
        return 'skill-active';
    }
    if (game.status === 'preview' || game.status === 'won' || game.status === 'lost') {
        return 'not-playing';
    }
    if (game.selectedIds.length === 0) {
        return 'needs-anchor';
    }
    if (game.selectedIds.length > 1) {
        return 'selection-locked';
    }
    if (game.status !== 'playing' || !(0, pet_skills_1.canUsePetSkill)(petMeta, game)) {
        return game.status === 'playing' ? 'unavailable' : 'not-playing';
    }
    return 'available';
}
function isHintDisabled(game, petMeta) {
    return hintStateForGame(game, petMeta) !== 'available';
}
function hintCaptionForState(game, state, actionCaption) {
    switch (state) {
        case 'available':
            return `剩余 1 次 · ${actionCaption}`;
        case 'used':
            return '本局技能已使用';
        case 'no-energy':
            return '本局共鸣已用完';
        case 'needs-anchor':
            return '先翻开一张卡，再使用技能';
        case 'selection-locked':
            return '两张卡片结算后可使用';
        case 'skill-active':
            return '技能展示中 · 记住提示位置';
        case 'not-playing':
            return game.status === 'preview'
                ? '预览阶段 · 首翻后可使用'
                : '本局已结束 · 重开后可用';
        case 'unavailable':
            return '当前首卡没有可用技能目标';
        case 'no-pet':
            return exports.MEET_CAPTION_TEXT;
    }
}
/** game-actions properties：技能名/禁用原因/1 共鸣均来自当前宠物与真实状态机。
 *  无宠物分支的 hintLabel/hintCaption/hintAriaLabel 为兼容保留字段
 *  （局中该分支渲染静态「暂无伙伴」状态位，不再消费这些文案）。 */
function buildActionsViewModel(game, layoutRpx, petMeta) {
    const compact = layoutRpx === undefined ? false : (0, layout_rpx_1.isDenseCompact)(layoutRpx);
    const pet = activePetDefinitionOf(petMeta);
    if (pet === null) {
        return {
            hasPet: false,
            petId: '',
            skillKind: '',
            petImage: '',
            hintState: 'no-pet',
            hintDisabled: true,
            hintsRemaining: 0,
            hintCaption: exports.MEET_CAPTION_TEXT,
            hintChargeText: '',
            hintLabel: exports.MEET_CTA_TEXT,
            hintAriaLabel: `${exports.MEET_CTA_TEXT}，前往宠物图鉴`,
            resetLabel: '重开',
            compact,
        };
    }
    const presentation = exports.PET_SKILL_PRESENTATIONS[pet.id];
    const hintState = hintStateForGame(game, petMeta);
    const hintsRemaining = game.hintUsed ? 0 : 1;
    const hintCaption = hintCaptionForState(game, hintState, presentation.actionCaption);
    const hintLabel = presentation.skillName;
    const availabilityText = hintState === 'available' ? '剩余1次' : `不可用，${hintCaption}`;
    return {
        hasPet: true,
        petId: pet.id,
        skillKind: presentation.kind,
        petImage: petImageOf(pet.id),
        hintState,
        hintDisabled: hintState !== 'available',
        hintsRemaining,
        hintCaption,
        hintChargeText: exports.HINT_ENERGY_COST_TEXT,
        hintLabel,
        hintAriaLabel: `${pet.name}技能${hintLabel}，${availabilityText}，${exports.HINT_ENERGY_COST_TEXT}`,
        resetLabel: '重开',
        compact,
    };
}
// ==================== 卡片五态与配对进度 ====================
/**
 * 失配反馈中的卡 id：两张已翻开且选中但符号不同（resolveMismatch 前的窗口）。
 * 与 selectCard 的语义保持一致：配对成功时 selectedIds 已被清空，不会误报。
 */
function mismatchedSelectedIds(game) {
    if (game.selectedIds.length !== 2) {
        return [];
    }
    const [firstId, secondId] = game.selectedIds;
    const first = game.cards.find((card) => card.id === firstId);
    const second = game.cards.find((card) => card.id === secondId);
    if (first === undefined ||
        second === undefined ||
        !first.isFlipped ||
        !second.isFlipped ||
        first.symbol === second.symbol) {
        return [];
    }
    return [firstId, secondId];
}
/** 棋盘技能 VM：三种可判别结构；候选与方向都不携带 partnerId。 */
function buildBoardSkillViewModel(game) {
    const effect = game.skillEffect;
    if (effect === null) {
        return { kind: 'none', petId: '', anchorId: '' };
    }
    switch (effect.kind) {
        case 'candidates':
            return {
                kind: 'candidates',
                petId: effect.petId,
                anchorId: effect.anchorId,
                candidateIds: [...effect.candidateIds],
                label: `蒲瞳候选区域，${effect.candidateIds.length} 张背面卡`,
            };
        case 'direction':
            return {
                kind: 'direction',
                petId: effect.petId,
                anchorId: effect.anchorId,
                direction: effect.direction,
                directionLabel: effect.directionLabel,
                arrow: effect.arrow,
                rowDelta: effect.rowDelta,
                columnDelta: effect.columnDelta,
                footprintCount: effect.footprintCount,
                footprints: Array.from({ length: effect.footprintCount }, (_, index) => index + 1),
                label: `逗号尾罗盘，${effect.directionLabel}，${effect.footprintCount} 枚脚印`,
            };
        case 'reveal':
            return {
                kind: 'reveal',
                petId: effect.petId,
                anchorId: effect.anchorId,
                partnerId: effect.partnerId,
                revealedIds: [...effect.revealedIds],
                label: '团翼仔精准照亮一对',
            };
    }
}
/** 卡片 plain VM 列表：基础五态 + 三宠各自独立的技能态。 */
function buildCardViewModels(game) {
    const mismatchIds = mismatchedSelectedIds(game);
    const isPreviewPhase = game.status === 'preview';
    return game.cards.map((card) => {
        const selected = game.selectedIds.includes(card.id);
        const matched = card.isMatched;
        const effect = game.skillEffect;
        const candidate = effect?.kind === 'candidates' && effect.candidateIds.includes(card.id);
        const directionAnchor = effect?.kind === 'direction' && effect.anchorId === card.id;
        const precise = effect?.kind === 'reveal' && effect.revealedIds.includes(card.id);
        const skillAnchor = effect !== null && effect.anchorId === card.id;
        // 旧 useHint 才进入通用 hint 态；三宠分别进入 candidate/direction/precise。
        const hint = effect === null && game.hintIds.includes(card.id);
        // 候选卡即使面对脏数据也强制保持背面，绝不因区域高亮泄露牌面。
        const faceUp = candidate ? false : card.isFlipped || matched;
        return {
            id: card.id,
            symbol: card.symbol,
            image: (0, manifest_1.symbolImage)(card.symbol) ?? '',
            faceUp,
            selected,
            mismatch: mismatchIds.includes(card.id),
            matched,
            hint,
            preview: isPreviewPhase && faceUp && !matched,
            candidate,
            directionAnchor,
            precise,
            skillAnchor,
        };
    });
}
/** 配对进度 VM：文本 + 进度点。 */
function buildMatchProgress(game) {
    const totalPairs = game.cards.length / 2;
    const matchedPairs = game.cards.filter((card) => card.isMatched).length / 2;
    return {
        matchedPairs,
        totalPairs,
        progressText: `${matchedPairs} / ${totalPairs} 对共鸣`,
        pips: Array.from({ length: totalPairs }, (_, index) => index < matchedPairs),
    };
}
/** 棋盘是否可点（页面 locked 取反：非 playing / 已双选 / 提示展示中锁定）。 */
function isBoardInteractive(game) {
    return (game.status === 'playing' &&
        game.selectedIds.length < 2 &&
        game.hintIds.length === 0 &&
        game.skillEffect === null);
}
/** memory-board properties：卡片 + 行列 + 进度 + rpx 布局。 */
function buildMemoryBoard(game, layoutRpx, phase = 'active') {
    const visibleGame = gameForSkillPhase(game, phase);
    const skillPresentation = (0, skill_presentation_1.getSkillPresentation)(phase === 'active' ? game.skillEffect?.petId ?? null : null, phase);
    return {
        cards: buildCardViewModels(visibleGame),
        rows: layoutRpx.rows,
        columns: layoutRpx.columns,
        // 交互仍看真实 effect：casting 只是藏起展示，绝不能提前解锁棋盘。
        interactive: isBoardInteractive(game),
        progress: buildMatchProgress(game),
        skill: buildBoardSkillViewModel(visibleGame),
        phase: skillPresentation.phase,
        boardTheme: skillPresentation.boardTheme,
        staticBoardTheme: skillPresentation.staticFallback.boardTheme,
        layoutRpx,
    };
}
/** level-select-dialog properties：10 关 + 总星光 + 锁关。 */
function buildLevelSelectViewModel(progress, bestScores, bestRecords, activeLevel, layoutRpx, visible = false) {
    const levels = challenge_1.LEVEL_CONFIGS.map((config) => {
        const bestScore = (0, challenge_1.getLevelBestScore)(bestScores, config.level);
        const record = bestRecords[config.level];
        return {
            level: config.level,
            label: config.label,
            islandName: exports.LEVEL_ISLAND_NAMES[config.level],
            pairCount: config.pairCount,
            timeLimitText: `${config.timeLimitSeconds} 秒`,
            locked: !(0, challenge_1.isLevelUnlocked)(progress, config.level),
            active: config.level === activeLevel,
            bestScoreText: bestScore === null ? '暂无' : String(bestScore),
            bestRecordText: record === undefined ? '尚未抵达' : formatBestRecord(record),
        };
    });
    const unlockedCount = levels.filter((item) => !item.locked).length;
    const totalStarlight = (0, challenge_1.totalBestScore)(bestScores);
    return {
        visible,
        levels,
        activeLevel,
        unlockedCount,
        progressText: `已抵达 ${unlockedCount} / ${challenge_1.LEVEL_COUNT}`,
        totalStarlight,
        totalStarlightText: formatStarlight(totalStarlight),
        layoutRpx,
    };
}
// ==================== 胜负结算 ====================
/** 本局用时（秒）：限时 − 剩余；旧局自身无限时则回退关卡配置口径。 */
function elapsedSecondsOfGame(game, config) {
    const timeLimit = game.timeLimitSeconds ?? config.timeLimitSeconds;
    const remaining = game.remainingSeconds;
    if (remaining === null) {
        return 0;
    }
    return Math.max(0, timeLimit - remaining);
}
/** 结算标题：胜「浮岛共鸣！」；败按失败原因。 */
function resultTitleForGame(game) {
    if (game.status === 'won') {
        return '浮岛共鸣！';
    }
    if (game.status === 'lost') {
        return game.failureReason === 'moves' ? '步数用完啦' : '时间溜走了';
    }
    return '';
}
/** result-dialog properties：紧凑胜负结算（标题 / 星级 / 战绩 / 操作）。 */
function buildResultViewModel(game, config, layoutRpx, visible = true) {
    const won = game.status === 'won';
    const elapsed = elapsedSecondsOfGame(game, config);
    const finalScore = (0, game_1.calculateFinalScore)(game) ?? 0;
    const stars = won ? (0, game_1.calculateStars)(game, elapsed) : 0;
    const stats = [
        { label: '积分', value: String(game.score) },
        { label: '用时', value: (0, game_1.formatTime)(elapsed) },
        { label: '步数', value: `${game.moves} / ${config.moveLimit}` },
        { label: '最高连击', value: `×${game.maxStreak}` },
    ];
    return {
        visible,
        won,
        title: resultTitleForGame(game),
        subtitle: won
            ? '这座浮岛的记忆被点亮了'
            : game.status === 'lost'
                ? '蒲瞳陪你再来一次'
                : '',
        stars,
        finalScore,
        finalScoreText: formatStarlight(finalScore),
        stats,
        hasNext: won && config.level < challenge_1.LEVEL_COUNT,
        layoutRpx,
    };
}
// ==================== 宠物图鉴数据 VM（不含布局） ====================
/**
 * 宠物图鉴 properties：碎片余额 + 三只宠物的不足 / 可兑换 / 已拥有 / 已携带 /
 * 未来状态。纯数据 VM——状态带文字（statusText）与 aria 整句（ariaLabel），
 * 不只靠颜色区分；布局 / 关闭热区 / 兑换确认由 pet-collection-dialog 后续卡承担。
 * 状态规则（与 utils/pets redeemPet 守卫同源）：
 * - future 宠物恒为 future（目录标记，禁止兑换）；
 * - 已拥有：携带中 → carried，否则 owned；
 * - 未拥有：碎片足额且已通关前置关（unlockedLevel > requiredCompletedLevel）
 *   → redeemable，否则 insufficient（文字区分碎片不足 / 前置关未达标）。
 */
function buildPetCollectionViewModel(petMeta, unlockedLevel) {
    const pets = pets_1.PET_CATALOG.map((definition) => {
        const owned = petMeta.ownedPetIds.includes(definition.id);
        const carried = owned && petMeta.activePetId === definition.id;
        let status;
        let statusText;
        if (definition.availability === 'future') {
            status = 'future';
            statusText = exports.PET_COLLECTION_STATUS_TEXTS.future;
        }
        else if (carried) {
            status = 'carried';
            statusText = exports.PET_COLLECTION_STATUS_TEXTS.carried;
        }
        else if (owned) {
            status = 'owned';
            statusText = exports.PET_COLLECTION_STATUS_TEXTS.owned;
        }
        else if (petMeta.fragments >= definition.fragmentCost &&
            unlockedLevel > definition.requiredCompletedLevel) {
            status = 'redeemable';
            statusText = exports.PET_COLLECTION_STATUS_TEXTS.redeemable;
        }
        else {
            status = 'insufficient';
            statusText =
                petMeta.fragments < definition.fragmentCost
                    ? exports.PET_COLLECTION_STATUS_TEXTS.insufficient
                    : `需先通关第 ${definition.requiredCompletedLevel} 关`;
        }
        return {
            petId: definition.id,
            name: definition.name,
            status,
            statusText,
            ariaLabel: `${definition.name}，${statusText}，兑换价 ${definition.fragmentCost} 碎片，需先通关第 ${definition.requiredCompletedLevel} 关`,
            fragmentCost: definition.fragmentCost,
            fragmentCostText: `${definition.fragmentCost} 碎片`,
            requiredCompletedLevel: definition.requiredCompletedLevel,
            carried,
            image: petImageOf(definition.id),
        };
    });
    return {
        fragments: petMeta.fragments,
        fragmentsText: formatStarlight(petMeta.fragments),
        pets,
    };
}
// ==================== 关间营地 VM（奖励摘要 / 营地 properties） ====================
// 营地复用 pet-collection-dialog 的图鉴数据 VM 与结识文案；本节只补齐营地
// 专属纯数据：奖励摘要文本与营地标题/CTA。首通与最佳奖励一律由页面调用
// utils/pets applyLevelReward 计算后传入——营地 VM 只做格式化，不自行结算。
/** 营地眉题（与图鉴「MEMORY PETS」同族的英文眉题）。 */
exports.CAMP_EYEBROW_TEXT = 'MEMORY CAMP';
/** 营地标题。 */
exports.CAMP_TITLE_TEXT = '共鸣营地';
/** 营地继续 CTA 文案（与 result-dialog「下一关」同语义，营地口径更长）。 */
exports.CAMP_CONTINUE_TEXT = '继续下一关';
/** 局中只读提示：明示通关后操作，绝不暗示局中换宠。 */
exports.PET_READONLY_HINT_TEXT = '对局进行中 · 结识与携带通关后开放';
/**
 * 奖励摘要 plain VM：只把页面已计算的奖励结果格式化为单行文案与 aria 整句。
 * 输入零奖励 / 未通关时给明确的「无新奖励」口径，不伪造数字。
 */
function buildCampRewardViewModel(input) {
    if (!input.won) {
        return {
            summaryText: '本局未通关 · 暂无新奖励',
            ariaLabel: '本局未通关，暂无新奖励',
        };
    }
    if (input.firstClear) {
        return {
            summaryText: `本局奖励：首通 +${input.awardedFragments} 记忆碎片`,
            ariaLabel: `本局奖励，首次通关第 ${input.level} 关，获得 ${input.awardedFragments} 记忆碎片`,
        };
    }
    if (input.bestScoreRewarded) {
        return {
            summaryText: `本局奖励：刷新最佳 +${input.awardedFragments} 记忆碎片`,
            ariaLabel: `本局奖励，第 ${input.level} 关刷新最佳成绩，获得 ${input.awardedFragments} 记忆碎片`,
        };
    }
    return {
        summaryText: '本局奖励：无新碎片',
        ariaLabel: '本局奖励，无新碎片',
    };
}
/**
 * 关间营地 properties：标题 / 眉题 / 奖励摘要 / 继续下一关 CTA。
 * hasNext 与 result-dialog 同口径（胜且未到第 10 关），由页面传入。
 */
function buildPetCollectionCampProperties(rewardInput, hasNext) {
    return {
        eyebrow: exports.CAMP_EYEBROW_TEXT,
        title: exports.CAMP_TITLE_TEXT,
        reward: buildCampRewardViewModel(rewardInput),
        hasNext,
        continueLabel: exports.CAMP_CONTINUE_TEXT,
        continueAriaLabel: hasNext
            ? '继续下一关，带着当前伙伴出发'
            : '已是最后一关，返回营地关闭',
    };
}

},
"utils/audio.js":function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_AUDIO_SETTINGS = exports.AUDIO_SETTINGS_VERSION = exports.AUDIO_SETTINGS_STORAGE_KEY = exports.PET_AUDIO_ASSET_IDS = exports.BASIC_AUDIO_CUE_ASSET_IDS = exports.PET_AUDIO_CUES = exports.BASIC_AUDIO_CUES = void 0;
exports.isPetAudioCue = isPetAudioCue;
exports.resolveAudioCue = resolveAudioCue;
exports.parseAudioSettings = parseAudioSettings;
exports.serializeAudioSettings = serializeAudioSettings;
const manifest_1 = require("../assets/audio/manifest");
/** 页面与组件只表达语义，不散写 MP3 文件或 petId → 文件映射。 */
exports.BASIC_AUDIO_CUES = [
    'ui.tap',
    'card.flip',
    'card.match',
    'card.mismatch',
    'level.win',
    'pet.redeem',
];
exports.PET_AUDIO_CUES = ['pet.cast', 'pet.active'];
exports.BASIC_AUDIO_CUE_ASSET_IDS = {
    'ui.tap': 'ui-tap',
    'card.flip': 'card-flip',
    'card.match': 'match',
    'card.mismatch': 'mismatch',
    'level.win': 'win',
    'pet.redeem': 'redeem',
};
/** 三宠施放/生效音频唯一映射；新增宠物时只能在这里与生产清单同步扩展。 */
exports.PET_AUDIO_ASSET_IDS = {
    'pu-tong': { cast: 'putong-cast', active: 'putong-active' },
    'dou-hao-wei': { cast: 'douhaowei-cast', active: 'douhaowei-active' },
    'tuan-yi-zai': { cast: 'tuanyizai-cast', active: 'tuanyizai-active' },
};
function isPetAudioCue(cue) {
    return cue === 'pet.cast' || cue === 'pet.active';
}
/** 宠物 cue 必须显式携带当前 PetId；基础 cue 不读取也不接受宠物分支。 */
function resolveAudioCue(cue, petId) {
    let assetId;
    if (isPetAudioCue(cue)) {
        if (petId === undefined)
            return null;
        const phases = exports.PET_AUDIO_ASSET_IDS[petId];
        if (phases === undefined)
            return null;
        assetId = phases[cue === 'pet.cast' ? 'cast' : 'active'];
    }
    else {
        assetId = exports.BASIC_AUDIO_CUE_ASSET_IDS[cue];
    }
    return (0, manifest_1.getAudioAsset)(assetId);
}
exports.AUDIO_SETTINGS_STORAGE_KEY = 'memory-match:audio:v1';
exports.AUDIO_SETTINGS_VERSION = 1;
exports.DEFAULT_AUDIO_SETTINGS = {
    version: exports.AUDIO_SETTINGS_VERSION,
    music: { enabled: true, volume: 0.45 },
    sfx: { enabled: true, volume: 0.8 },
};
function defaultSettings() {
    return {
        version: exports.AUDIO_SETTINGS_VERSION,
        music: { ...exports.DEFAULT_AUDIO_SETTINGS.music },
        sfx: { ...exports.DEFAULT_AUDIO_SETTINGS.sfx },
    };
}
function toRecord(value) {
    let unwrapped = value;
    if (typeof unwrapped === 'string') {
        try {
            unwrapped = JSON.parse(unwrapped);
        }
        catch {
            return null;
        }
    }
    return typeof unwrapped === 'object' && unwrapped !== null && !Array.isArray(unwrapped)
        ? unwrapped
        : null;
}
function channel(value, fallback) {
    const record = toRecord(value);
    if (record === null)
        return { ...fallback };
    const enabled = typeof record.enabled === 'boolean' ? record.enabled : fallback.enabled;
    const volume = typeof record.volume === 'number' && Number.isFinite(record.volume)
        ? Math.min(1, Math.max(0, record.volume))
        : fallback.volume;
    return { enabled, volume };
}
/** 坏 JSON/显式其他版本回默认；合法频道独立保留，未知字段被丢弃。 */
function parseAudioSettings(value) {
    const record = toRecord(value);
    if (record === null ||
        (record.version !== undefined && record.version !== exports.AUDIO_SETTINGS_VERSION)) {
        return defaultSettings();
    }
    return {
        version: exports.AUDIO_SETTINGS_VERSION,
        music: channel(record.music, exports.DEFAULT_AUDIO_SETTINGS.music),
        sfx: channel(record.sfx, exports.DEFAULT_AUDIO_SETTINGS.sfx),
    };
}
function serializeAudioSettings(value) {
    return JSON.stringify(parseAudioSettings(value));
}

},
"utils/challenge.js":function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LEGACY_DIFFICULTY_LEVEL_MAP = exports.CHALLENGE_LEVEL_BEST_SCORES_KEY = exports.CHALLENGE_PROGRESS_KEY = exports.LEVEL_CONFIGS = exports.LEVEL_COUNT = void 0;
exports.isLevelId = isLevelId;
exports.getLevelConfig = getLevelConfig;
exports.requireLevelConfig = requireLevelConfig;
exports.createChallengeProgress = createChallengeProgress;
exports.isLevelUnlocked = isLevelUnlocked;
exports.completeLevel = completeLevel;
exports.parseChallengeProgress = parseChallengeProgress;
exports.serializeChallengeProgress = serializeChallengeProgress;
exports.isValidLevelScore = isValidLevelScore;
exports.createLevelBestScores = createLevelBestScores;
exports.getLevelBestScore = getLevelBestScore;
exports.applyLevelResult = applyLevelResult;
exports.totalBestScore = totalBestScore;
exports.parseLevelBestScores = parseLevelBestScores;
exports.serializeLevelBestScores = serializeLevelBestScores;
exports.legacyLevelForDifficulty = legacyLevelForDifficulty;
exports.legacyBestKeyChain = legacyBestKeyChain;
const game_1 = require("./game");
// ==================== 关卡配置 ====================
/** 挑战模式关卡总数。 */
exports.LEVEL_COUNT = 10;
/** 1~10 关有序配置，数组下标 = level - 1。 */
exports.LEVEL_CONFIGS = [
    { level: 1, label: '第 1 关', rows: 2, columns: 2, pairCount: 2, timeLimitSeconds: 30, moveLimit: 6, previewSeconds: 2 },
    { level: 2, label: '第 2 关', rows: 2, columns: 3, pairCount: 3, timeLimitSeconds: 40, moveLimit: 8, previewSeconds: 3 },
    { level: 3, label: '第 3 关', rows: 2, columns: 4, pairCount: 4, timeLimitSeconds: 50, moveLimit: 10, previewSeconds: 3 },
    { level: 4, label: '第 4 关', rows: 3, columns: 4, pairCount: 6, timeLimitSeconds: 70, moveLimit: 15, previewSeconds: 4 },
    { level: 5, label: '第 5 关', rows: 4, columns: 4, pairCount: 8, timeLimitSeconds: 90, moveLimit: 20, previewSeconds: 5 },
    { level: 6, label: '第 6 关', rows: 4, columns: 5, pairCount: 10, timeLimitSeconds: 110, moveLimit: 25, previewSeconds: 6 },
    { level: 7, label: '第 7 关', rows: 5, columns: 4, pairCount: 10, timeLimitSeconds: 100, moveLimit: 22, previewSeconds: 5 },
    { level: 8, label: '第 8 关', rows: 6, columns: 4, pairCount: 12, timeLimitSeconds: 130, moveLimit: 30, previewSeconds: 6 },
    { level: 9, label: '第 9 关', rows: 6, columns: 5, pairCount: 15, timeLimitSeconds: 160, moveLimit: 38, previewSeconds: 8 },
    { level: 10, label: '第 10 关', rows: 6, columns: 5, pairCount: 15, timeLimitSeconds: 145, moveLimit: 34, previewSeconds: 7 },
];
/** 判断 value 是否为合法关卡号（1~10 的整数）。 */
function isLevelId(value) {
    return (typeof value === 'number' &&
        Number.isInteger(value) &&
        value >= 1 &&
        value <= exports.LEVEL_COUNT);
}
/** 按关卡号取配置；非法关卡号返回 null（安全回退，不抛错）。 */
function getLevelConfig(level) {
    return isLevelId(level) ? exports.LEVEL_CONFIGS[level - 1] : null;
}
/** 按关卡号取配置；非法关卡号抛错（供内部确定合法时使用）。 */
function requireLevelConfig(level) {
    const config = getLevelConfig(level);
    if (config === null) {
        throw new Error(`Unknown challenge level: ${String(level)}`);
    }
    return config;
}
// ==================== 进度存档（逐关解锁） ====================
/** 新进度存档 key（与旧 best:v1 / best:v2:* 完全独立，互不影响）。 */
exports.CHALLENGE_PROGRESS_KEY = 'memory-match:challenge:progress:v1';
/** 每关历史最高通关积分存档 key。 */
exports.CHALLENGE_LEVEL_BEST_SCORES_KEY = 'memory-match:challenge:levelBestScores:v1';
/** 新档进度：仅第 1 关解锁。 */
function createChallengeProgress() {
    return { unlockedLevel: 1 };
}
/** 关卡是否已解锁；非法关卡号一律视为未解锁。 */
function isLevelUnlocked(progress, level) {
    return isLevelId(level) && level <= progress.unlockedLevel;
}
/**
 * 通关结算（纯函数，返回新进度，不修改入参）：
 * - 通关仅解锁「下一关」，不跳关；
 * - 已解锁的更高关卡不受低关重玩影响（不回退）；
 * - 第 10 关通关后不再解锁新关（不越界）；
 * - 非法关卡号 / 未解锁关卡：原样返回，不做任何变更。
 */
function completeLevel(progress, level) {
    if (!isLevelId(level) || level > progress.unlockedLevel) {
        return progress;
    }
    if (level === exports.LEVEL_COUNT) {
        return progress;
    }
    const nextLevel = (level + 1);
    return nextLevel > progress.unlockedLevel
        ? { unlockedLevel: nextLevel }
        : progress;
}
/** 存储值统一解包：支持对象（wx storage 原生对象）与 JSON 字符串两种形态。 */
function unwrapStoredValue(value) {
    if (typeof value !== 'string') {
        return value;
    }
    try {
        return JSON.parse(value);
    }
    catch {
        return null;
    }
}
function toPlainObject(value) {
    const unwrapped = unwrapStoredValue(value);
    if (typeof unwrapped !== 'object' || unwrapped === null || Array.isArray(unwrapped)) {
        return null;
    }
    return unwrapped;
}
/**
 * 解析进度存档（安全回退）：
 * 非对象 / 非法 JSON / unlockedLevel 缺失或越界（0、11、小数、NaN、非数字）
 * 一律回退为新档（仅解锁第 1 关），绝不抛错。
 */
function parseChallengeProgress(value) {
    const record = toPlainObject(value);
    if (record === null) {
        return createChallengeProgress();
    }
    const { unlockedLevel } = record;
    if (!isLevelId(unlockedLevel)) {
        return createChallengeProgress();
    }
    return { unlockedLevel };
}
/** 序列化进度存档（输出 JSON 字符串）；进度先经解析校验，损坏进度序列化后即新档。 */
function serializeChallengeProgress(progress) {
    return JSON.stringify(parseChallengeProgress(progress));
}
/** 合法积分：正整数（NaN/Infinity/小数/0/负数均非法）。 */
function isValidLevelScore(score) {
    return (typeof score === 'number' &&
        Number.isInteger(score) &&
        score > 0 &&
        score < Number.MAX_SAFE_INTEGER);
}
/** 新档积分表：全部为空。 */
function createLevelBestScores() {
    return {};
}
/** 读取某关历史最高积分；未通关或非法关卡号返回 null。 */
function getLevelBestScore(bests, level) {
    if (!isLevelId(level)) {
        return null;
    }
    const score = bests[level];
    return score !== undefined && isValidLevelScore(score) ? score : null;
}
/**
 * 结算一关的尝试结果（纯函数，返回新积分表，不修改入参）：
 * - 仅胜局（won === true）且积分合法时才可能写入；
 * - 只取历史最大值：低分 / 同分 / 失败 / 无效积分 / 非法关卡号均原样返回；
 * - 由此「重复低分或同分通关不累加」，总积分无法刷高。
 */
function applyLevelResult(bests, level, score, won) {
    if (!won || !isLevelId(level) || !isValidLevelScore(score)) {
        return bests;
    }
    const current = bests[level];
    if (current !== undefined && score <= current) {
        return bests;
    }
    return { ...bests, [level]: score };
}
/** 总积分 = 10 关各自历史最高积分之和（只统计合法关卡与合法分数）。 */
function totalBestScore(bests) {
    let sum = 0;
    for (let level = 1; level <= exports.LEVEL_COUNT; level += 1) {
        const score = getLevelBestScore(bests, level);
        if (score !== null) {
            sum += score;
        }
    }
    return sum;
}
/**
 * 解析积分存档（逐项校验、安全降级）：
 * 非对象 / 非法 JSON 回退为空表；对象内非法关卡号（0、11、小数、非数字键）
 * 与非法分数（非正整数）逐项丢弃，只保留合法条目，绝不抛错。
 */
function parseLevelBestScores(value) {
    const record = toPlainObject(value);
    if (record === null) {
        return {};
    }
    const result = {};
    for (const [key, score] of Object.entries(record)) {
        const level = Number(key);
        if (isLevelId(level) && isValidLevelScore(score)) {
            result[level] = score;
        }
    }
    return result;
}
/** 序列化积分存档（输出 JSON 字符串）；仅写入 1~10 关的合法最高分。 */
function serializeLevelBestScores(bests) {
    const result = {};
    for (let level = 1; level <= exports.LEVEL_COUNT; level += 1) {
        const score = getLevelBestScore(bests, level);
        if (score !== null) {
            result[level] = score;
        }
    }
    return JSON.stringify(result);
}
// ==================== 旧三档成绩对应关系（只读映射，不改旧 key） ====================
/** 旧三档难度对应的关卡号：easy→L4、standard→L5、hard→L6（盘面完全一致）。 */
exports.LEGACY_DIFFICULTY_LEVEL_MAP = {
    easy: 4,
    standard: 5,
    hard: 6,
};
/** 旧难度对应到挑战模式的关卡号；非法难度抛错（与旧 requireDifficultyConfig 同语义）。 */
function legacyLevelForDifficulty(difficulty) {
    if (difficulty !== 'easy' &&
        difficulty !== 'standard' &&
        difficulty !== 'hard') {
        throw new Error(`Unknown difficulty: ${String(difficulty)}`);
    }
    return exports.LEGACY_DIFFICULTY_LEVEL_MAP[difficulty];
}
/**
 * 旧最佳成绩的读取 key 链（按优先级排列，供挑战模式沿用旧成绩展示）：
 * easy/hard 只读 best:v2:<difficulty>；standard 在 v2 缺失时回退读旧 best:v1。
 * 旧 key 常量语义保持不变，读取方不得写入或删除这些 key。
 */
function legacyBestKeyChain(difficulty) {
    const keys = [(0, game_1.bestScoreKey)(difficulty)];
    if (difficulty === 'standard') {
        keys.push(game_1.LEGACY_BEST_SCORE_KEY);
    }
    return keys;
}

},
"utils/footprints.js":function(require,module,exports){
"use strict";
// miniprogram/utils/footprints.js — 逗号尾「真假足迹」生产 / Canvas Lab 共用唯一实现。
//
// 纯 JavaScript、零 DOM、零 RAF、零音频；GameState 只消费构建结果，direction-lab.mjs
// 仅重导出本模块，禁止在 TS / JS 或 Lab 中另写一套路径、洗牌或会话算法。
// 真路径必达真实同伴；decoy 只能是真实、背面、未配对、非同伴卡。公开 vm 不含
// isReal / partnerId / truePathStableId，地面真相仅在并列返回的 truth 中由宿主持有。
// 会话保留追踪/排除互斥、1200ms 自动一次性揭示、reducedMotion 静态终态与快照回放。
// 普通第二张卡始终交还原 selectCard，本模块的解释资源影响恒为 0 能量 / 0 额外步数。
Object.defineProperty(exports, "__esModule", { value: true });
exports.restoreFootprintSession = exports.createFootprintSession = exports.DIRECTIONS = exports.LEVEL_GEOMETRY = exports.LAB_LEVEL_GEOMETRY = exports.FOOTPRINT_STYLE_KEY = exports.FOOTPRINT_SESSION_SCHEMA = exports.FOOTPRINT_VM_SCHEMA = exports.FOOTPRINT_VERSION = exports.DIRECTION_LAB_SESSION_SCHEMA = exports.DIRECTION_LAB_VM_SCHEMA = exports.DIRECTION_LAB_VERSION = void 0;
exports.footprintLevelForBoard = footprintLevelForBoard;
exports.requiredPathCount = requiredPathCount;
exports.directionFromDelta = directionFromDelta;
exports.isLegalFootprintPath = isLegalFootprintPath;
exports.footprintSeedForCards = footprintSeedForCards;
exports.buildFootprintVM = buildFootprintVM;
exports.createDirectionLabSession = createDirectionLabSession;
exports.restoreDirectionLabSession = restoreDirectionLabSession;
exports.DIRECTION_LAB_VERSION = '1.0.0';
exports.DIRECTION_LAB_VM_SCHEMA = 'memory-match.canvas-lab.direction-lab.vm.v1';
exports.DIRECTION_LAB_SESSION_SCHEMA = 'memory-match.canvas-lab.direction-lab.session.v1';
// 生产代码使用中性名称；旧 Lab 名称保留为同一值的兼容别名。
exports.FOOTPRINT_VERSION = exports.DIRECTION_LAB_VERSION;
exports.FOOTPRINT_VM_SCHEMA = exports.DIRECTION_LAB_VM_SCHEMA;
exports.FOOTPRINT_SESSION_SCHEMA = exports.DIRECTION_LAB_SESSION_SCHEMA;
/** 所有真假足迹共用的样式键：单一常量从结构上保证样式不泄露真假。 */
exports.FOOTPRINT_STYLE_KEY = 'direction-footprint-trail';
/** LAB 镜像的关卡几何（rows/columns 与生产 LEVEL_CONFIGS 一致）。 */
exports.LAB_LEVEL_GEOMETRY = Object.freeze(Object.fromEntries([
    [1, { rows: 2, columns: 2 }], [2, { rows: 2, columns: 3 }],
    [3, { rows: 2, columns: 4 }], [4, { rows: 3, columns: 4 }],
    [5, { rows: 4, columns: 4 }], [6, { rows: 4, columns: 5 }],
    [7, { rows: 5, columns: 4 }], [8, { rows: 6, columns: 4 }],
    [9, { rows: 6, columns: 5 }], [10, { rows: 6, columns: 5 }],
].map(([level, geometry]) => [level, Object.freeze(geometry)])));
exports.LEVEL_GEOMETRY = exports.LAB_LEVEL_GEOMETRY;
/** 生产 GameState 可能没有挑战 level：按真实卡数/列数解析唯一兼容几何。 */
function footprintLevelForBoard(level, cardCount, columns) {
    if (!Number.isInteger(cardCount) || !Number.isInteger(columns) || columns <= 0)
        return null;
    if (level !== null && level !== undefined) {
        if (!Number.isInteger(level) || level < 1 || level > 10)
            return null;
        const geometry = exports.LAB_LEVEL_GEOMETRY[level];
        return geometry.rows * geometry.columns === cardCount && geometry.columns === columns
            ? level
            : null;
    }
    for (let candidate = 1; candidate <= 10; candidate += 1) {
        const geometry = exports.LAB_LEVEL_GEOMETRY[candidate];
        if (geometry.rows * geometry.columns === cardCount && geometry.columns === columns) {
            return candidate;
        }
    }
    return null;
}
exports.DIRECTIONS = Object.freeze([
    'up', 'down', 'left', 'right',
    'up-left', 'up-right', 'down-left', 'down-right',
]);
const DIRECTION_PRESENTATION = Object.freeze({
    up: { label: '上方', arrow: '↑' },
    down: { label: '下方', arrow: '↓' },
    left: { label: '左方', arrow: '←' },
    right: { label: '右方', arrow: '→' },
    'up-left': { label: '左上方', arrow: '↖' },
    'up-right': { label: '右上方', arrow: '↗' },
    'down-left': { label: '左下方', arrow: '↙' },
    'down-right': { label: '右下方', arrow: '↘' },
});
/** L1~L3 共 2 条足迹，L4~L10 共 3 条。 */
function requiredPathCount(level) {
    return Number.isInteger(level) && level >= 1 && level <= 3 ? 2
        : Number.isInteger(level) && level >= 4 && level <= 10 ? 3 : null;
}
/** 与生产 directionEffect 相同的八向符号语义；无法构成方向（如同行同列）返回 null。 */
function directionFromDelta(rowDelta, columnDelta) {
    const vertical = rowDelta < 0 ? 'up' : rowDelta > 0 ? 'down' : '';
    const horizontal = columnDelta < 0 ? 'left' : columnDelta > 0 ? 'right' : '';
    if (vertical === '' && horizontal === '')
        return null;
    if (vertical === '')
        return horizontal;
    if (horizontal === '')
        return vertical;
    return `${vertical}-${horizontal}`;
}
/**
 * 足迹路径合法性：至少 2 格；每格都在棋盘内；相邻两格恰好沿一条轴移动 1 格
 * （不斜走、不跳格）；任何格不重复。起点=锚点、终点=目标卡由调用方比对。
 */
function isLegalFootprintPath(cells, rows, columns) {
    if (!Array.isArray(cells) || cells.length < 2)
        return false;
    const seen = new Set();
    for (const cell of cells) {
        if (cell === null || typeof cell !== 'object')
            return false;
        if (!Number.isInteger(cell.row) || !Number.isInteger(cell.col))
            return false;
        if (cell.row < 0 || cell.row >= rows || cell.col < 0 || cell.col >= columns)
            return false;
        const key = `${cell.row}:${cell.col}`;
        if (seen.has(key))
            return false;
        seen.add(key);
    }
    for (let index = 1; index < cells.length; index += 1) {
        const previous = cells[index - 1];
        const current = cells[index];
        const rowStep = Math.abs(current.row - previous.row);
        const colStep = Math.abs(current.col - previous.col);
        if (rowStep + colStep !== 1)
            return false;
    }
    return true;
}
function randomFor(seed) {
    let value = seed >>> 0;
    return () => {
        value = (value * 1664525 + 1013904223) >>> 0;
        return value / 4294967296;
    };
}
function hashString(text) {
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 16777619) >>> 0;
    }
    return hash >>> 0;
}
/** 生产没有额外随机源时，以真实牌序提供稳定 seed；洗牌仍由本模块统一完成。 */
function footprintSeedForCards(cards) {
    if (!Array.isArray(cards))
        return 0;
    return hashString(cards.map((card) => `${String(card?.id ?? '')}:${String(card?.symbol ?? '')}`).join('|'));
}
/** seed + level + selectedCard 的确定性混合；同输入必得同随机序列。 */
function combinedSeed(seed, level, anchorCardId) {
    return ((seed >>> 0) ^ Math.imul(level, 2654435761) ^ hashString(anchorCardId)) >>> 0;
}
function deepFreeze(value) {
    if (value === null || typeof value !== 'object')
        return value;
    for (const key of Object.keys(value))
        deepFreeze(value[key]);
    return Object.freeze(value);
}
function shuffled(items, rng) {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(rng() * (index + 1));
        [copy[index], copy[swap]] = [copy[swap], copy[index]];
    }
    return copy;
}
function cellOf(index, columns) {
    return { row: Math.floor(index / columns), col: index % columns };
}
/** 垂直步在前、水平步在后的确定性单调路径（不斜走；步数=|Δ行|+|Δ列|）。 */
function buildTrailCells(anchorCell, endpointCell) {
    const cells = [anchorCell];
    const rowStep = Math.sign(endpointCell.row - anchorCell.row);
    for (let row = anchorCell.row + rowStep; row !== endpointCell.row + rowStep; row += rowStep) {
        cells.push({ row, col: anchorCell.col });
    }
    const colStep = Math.sign(endpointCell.col - anchorCell.col);
    for (let col = anchorCell.col + colStep; col !== endpointCell.col + colStep; col += colStep) {
        cells.push({ row: endpointCell.row, col });
    }
    return cells;
}
function isFaceDown(card) {
    return card.isFlipped !== true && card.isMatched !== true;
}
function validateFootprintInput(input) {
    if (input === null || typeof input !== 'object') {
        throw new TypeError('direction-lab: input 必须是对象');
    }
    const { level, seed } = input;
    if (!Number.isInteger(level) || level < 1 || level > 10) {
        throw new TypeError('direction-lab: level 必须是 1~10 的整数');
    }
    if (!Number.isInteger(seed)) {
        throw new TypeError('direction-lab: seed 必须是整数');
    }
    const cards = input.cards;
    if (!Array.isArray(cards) || cards.length === 0) {
        throw new TypeError('direction-lab: cards 必须是非空数组');
    }
    const geometry = exports.LAB_LEVEL_GEOMETRY[level];
    const cellCount = geometry.rows * geometry.columns;
    if (cards.length !== cellCount) {
        throw new RangeError(`direction-lab: L${level} 棋盘应有 ${cellCount} 张卡，实收 ${cards.length}`);
    }
    const indexById = new Map();
    cards.forEach((card, index) => {
        if (card === null || typeof card !== 'object' || typeof card.id !== 'string' || card.id === '') {
            throw new TypeError(`direction-lab: cards[${index}] 缺少合法 id`);
        }
        if (indexById.has(card.id)) {
            throw new RangeError(`direction-lab: 卡 id 重复（${card.id}）`);
        }
        indexById.set(card.id, index);
    });
    const selectedCard = input.selectedCard;
    if (selectedCard === null || typeof selectedCard !== 'object'
        || typeof selectedCard.id !== 'string' || selectedCard.id === '') {
        throw new TypeError('direction-lab: selectedCard 必须是带 id 的卡对象');
    }
    const anchorIndex = indexById.get(selectedCard.id);
    if (anchorIndex === undefined) {
        throw new RangeError(`direction-lab: selectedCard 不在棋盘上（${selectedCard.id}）`);
    }
    const anchor = cards[anchorIndex];
    if (anchor.isFlipped !== true || anchor.isMatched === true) {
        throw new RangeError('direction-lab: 首翻锚点必须已翻开且未配对');
    }
    const partnerCardId = input.partnerCardId;
    if (typeof partnerCardId !== 'string' || partnerCardId === '') {
        throw new TypeError('direction-lab: partnerCardId 必须是非空字符串');
    }
    const partnerIndex = indexById.get(partnerCardId);
    if (partnerIndex === undefined) {
        throw new RangeError(`direction-lab: 同伴卡不在棋盘上（${partnerCardId}）`);
    }
    if (partnerIndex === anchorIndex) {
        throw new RangeError('direction-lab: 同伴卡不能是首翻锚点本身');
    }
    const partner = cards[partnerIndex];
    if (!isFaceDown(partner)) {
        throw new RangeError('direction-lab: 同伴卡必须背面朝上且未配对（生产 faceDownPartner 语义）');
    }
    const direction = input.direction;
    if (typeof direction !== 'string' || !exports.DIRECTIONS.includes(direction)) {
        throw new TypeError('direction-lab: direction 必须是八方向之一');
    }
    const anchorCell = cellOf(anchorIndex, geometry.columns);
    const partnerCell = cellOf(partnerIndex, geometry.columns);
    const rowDelta = partnerCell.row - anchorCell.row;
    const columnDelta = partnerCell.col - anchorCell.col;
    const geometryDirection = directionFromDelta(rowDelta, columnDelta);
    if (geometryDirection !== direction) {
        throw new RangeError(`direction-lab: direction 与锚点→同伴几何不符（期望 ${geometryDirection}，实收 ${direction}）`);
    }
    return { geometry, indexById, anchorIndex, partnerIndex, anchorCell, partnerCell };
}
/**
 * 构建真假足迹 VM（纯函数，确定性）。
 *
 * @param {object} input 真实游戏数据：
 *   level（1~10）、seed（整数）、selectedCard（真实首翻卡对象，须已翻开未配对）、
 *   direction（真实 usePetSkill 产出的八方向）、partnerCardId（真实同伴卡 id）、
 *   cards（真实棋盘卡片数组，长度须与关卡几何一致）。
 * @returns {{ vm: object, truth: object }}
 *   vm 为可公开序列化的足迹 VM（不含任何真假标记）；truth 仅宿主持有，
 *   揭示前不得进入任何玩家可见面。
 */
function buildFootprintVM(input) {
    const validated = validateFootprintInput(input);
    const { level, seed, cards } = input;
    const { geometry, indexById, anchorIndex, partnerIndex, anchorCell, partnerCell } = validated;
    const anchorCardId = cards[anchorIndex].id;
    const direction = input.direction;
    const rng = randomFor(combinedSeed(seed, level, anchorCardId));
    // 真路径：锚点 → 实际同伴，方向与真实 direction 严格一致（已在校验中核实）。
    const realPath = {
        endpointCardId: cards[partnerIndex].id,
        cells: buildTrailCells(anchorCell, partnerCell),
        isReal: true,
    };
    // decoy 候选：背面、未配对、非锚点、非同伴；同向候选优先，缺口回填异向候选。
    const decoyNeed = requiredPathCount(level) - 1;
    const sameSector = [];
    const otherSector = [];
    cards.forEach((card, index) => {
        if (index === anchorIndex || index === partnerIndex || !isFaceDown(card))
            return;
        const cell = cellOf(index, geometry.columns);
        const sector = directionFromDelta(cell.row - anchorCell.row, cell.col - anchorCell.col);
        (sector === direction ? sameSector : otherSector).push({ card, cell });
    });
    const rankedDecoys = [...shuffled(sameSector, rng), ...shuffled(otherSector, rng)]
        .slice(0, Math.max(0, decoyNeed));
    const allPaths = [realPath, ...rankedDecoys.map(({ card, cell }) => ({
            endpointCardId: card.id,
            cells: buildTrailCells(anchorCell, cell),
            isReal: false,
        }))];
    // 路径顺序由 seed 确定性洗牌，真路径不固定首位；stableId 按洗牌后顺序分配。
    const orderedPaths = shuffled(allPaths, rng).map((path, orderIndex) => {
        const trail = path.cells.map((cell) => Object.freeze({ ...cell }));
        if (!isLegalFootprintPath(trail, geometry.rows, geometry.columns)) {
            throw new Error(`direction-lab: 路径非法（终点 ${path.endpointCardId}）`);
        }
        const endpointIndex = indexById.get(path.endpointCardId);
        const footprintCount = Math.abs(trail[trail.length - 1].row - trail[0].row)
            + Math.abs(trail[trail.length - 1].col - trail[0].col);
        return Object.freeze({
            stableId: `fp-${orderIndex}`,
            orderIndex,
            endpointCardId: path.endpointCardId,
            endpointCell: Object.freeze({ ...cellOf(endpointIndex, geometry.columns) }),
            footprintCount,
            cells: trail,
            styleKey: exports.FOOTPRINT_STYLE_KEY,
        });
    });
    const vm = deepFreeze({
        schema: exports.DIRECTION_LAB_VM_SCHEMA,
        version: exports.DIRECTION_LAB_VERSION,
        level,
        seed,
        board: Object.freeze({
            rows: geometry.rows,
            columns: geometry.columns,
            cardCount: cards.length,
        }),
        anchorCardId,
        anchorCell: Object.freeze({ ...anchorCell }),
        direction,
        directionLabel: DIRECTION_PRESENTATION[direction].label,
        arrow: DIRECTION_PRESENTATION[direction].arrow,
        paths: orderedPaths,
        pathCount: Object.freeze({
            total: orderedPaths.length,
            required: requiredPathCount(level),
            shortfall: Math.max(0, requiredPathCount(level) - orderedPaths.length),
        }),
    });
    const truth = Object.freeze({
        anchorCardId,
        partnerCardId: cards[partnerIndex].id,
        partnerCell: Object.freeze({ ...partnerCell }),
        direction,
        truePathStableId: orderedPaths.find((path) => path.endpointCardId === cards[partnerIndex].id).stableId,
    });
    return { vm, truth };
}
/**
 * 真假足迹会话：演出时间轴（performing → complete，演完自动揭示一次）+
 * 追踪/排除状态机（每条足迹独立的 tracked/excluded，同一条足迹上二者互斥）+
 * 普通第二张卡选择解释（不额外扣能量/步数）+ reducedMotion 静态语义 + 快照。
 *
 * @param {object} options buildFootprintInput 同形入参（level/seed/selectedCard/
 *   direction/partnerCardId/cards），另有：
 *   reducedMotion（缺省 false：构造即静态终态并立即揭示）、
 *   durationMs（演出时长，缺省 1200 对齐生产 resolveAfterMs，须为正有限数）、
 *   onReveal（揭示时回调一次，载荷为 truth；仅宿主使用，不得接玩家可见 UI 以外逻辑）。
 */
function createDirectionLabSession(options) {
    const config = options === null || typeof options !== 'object' ? {} : options;
    const durationMs = config.durationMs === undefined ? 1200 : config.durationMs;
    if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs <= 0) {
        throw new TypeError('direction-lab: durationMs 必须是正有限数');
    }
    const reducedMotion = config.reducedMotion === true;
    const onReveal = typeof config.onReveal === 'function' ? config.onReveal : null;
    const { vm, truth } = buildFootprintVM(config);
    const cards = config.cards;
    const partnerCardId = truth.partnerCardId;
    const anchorCardId = truth.anchorCardId;
    const cardById = new Map(cards.map((card) => [card.id, card]));
    const pathStates = new Map(vm.paths.map((path) => [path.stableId, { tracked: false, excluded: false }]));
    let elapsedMs = 0;
    let complete = reducedMotion;
    let revealed = false;
    let revealNotified = false;
    function fireReveal() {
        if (revealNotified)
            return;
        revealNotified = true;
        if (onReveal !== null) {
            onReveal({
                anchorCardId,
                partnerCardId,
                direction: truth.direction,
                truePathStableId: truth.truePathStableId,
            });
        }
    }
    if (reducedMotion) {
        // reducedMotion 静态语义：零动画，构造即终态并立即揭示。
        revealed = true;
        fireReveal();
    }
    function completeNow() {
        if (complete)
            return false;
        complete = true;
        revealed = true;
        fireReveal();
        return true;
    }
    function pathStateList() {
        return vm.paths.map((path) => {
            const state = pathStates.get(path.stableId);
            return Object.freeze({
                stableId: path.stableId,
                tracked: state.tracked,
                excluded: state.excluded,
            });
        });
    }
    function getState() {
        return deepFreeze({
            phase: complete ? 'complete' : 'performing',
            elapsedMs,
            durationMs,
            animated: !reducedMotionState,
            reducedMotion: reducedMotionState,
            revealed,
            // 揭示前绝不暴露真路径 id；揭示后仅暴露稳定 id（终点卡身份由 UI 按需呈现）。
            truePathStableId: revealed ? truth.truePathStableId : null,
            paths: pathStateList(),
            pathCount: vm.pathCount,
            resourceImpact: Object.freeze({ energyDelta: 0, moveDelta: 0 }),
        });
    }
    function advance(deltaMs) {
        if (typeof deltaMs !== 'number' || !Number.isFinite(deltaMs) || deltaMs < 0) {
            throw new TypeError('direction-lab: advance 需要 ≥0 的有限毫秒数');
        }
        if (complete)
            return false;
        elapsedMs += deltaMs;
        if (elapsedMs >= durationMs) {
            completeNow();
            return true;
        }
        return true;
    }
    function applyPathFlag(stableId, flag, value) {
        if (typeof stableId !== 'string') {
            return { ok: false, reason: 'stable-id-not-string' };
        }
        const state = pathStates.get(stableId);
        if (state === undefined) {
            return { ok: false, reason: 'unknown-stable-id' };
        }
        state[flag] = value;
        // 同一条足迹上追踪与排除互斥：标记其一即清除另一状态。
        state[flag === 'tracked' ? 'excluded' : 'tracked'] = false;
        return { ok: true, stableId, [flag]: value };
    }
    function explainSecondCardSelection(cardId) {
        if (typeof cardId !== 'string') {
            return { ok: false, reason: 'card-id-not-string' };
        }
        const card = cardById.get(cardId);
        if (card === undefined) {
            return { ok: false, reason: 'unknown-card' };
        }
        if (cardId === anchorCardId) {
            return { ok: false, reason: 'not-second-card' };
        }
        if (!isFaceDown(card)) {
            return { ok: false, reason: 'card-unavailable' };
        }
        const isMatch = cardId === partnerCardId;
        return deepFreeze({
            ok: true,
            cardId,
            outcome: isMatch ? 'match' : 'mismatch',
            // 解释只描述普通配对规则的结果，不引用任何足迹 stableId / 真假信息。
            message: isMatch
                ? '普通配对成功：第二张卡与首卡图案相同，按普通配对规则处理。'
                : '普通失配：第二张卡与首卡图案不同，按普通规则翻回；真假足迹机制不额外扣能量或步数。',
            resourceImpact: Object.freeze({ energyDelta: 0, moveDelta: 0 }),
        });
    }
    function setReduced(value) {
        const next = value === true;
        if (next === reducedMotionState)
            return false;
        reducedMotionState = next;
        if (next) {
            // 演出中途切入静态语义：立即终态；已揭示状态不回滚。
            completeNow();
        }
        return true;
    }
    let reducedMotionState = reducedMotion;
    function snapshot() {
        const tracked = [];
        const excluded = [];
        for (const path of vm.paths) {
            const state = pathStates.get(path.stableId);
            if (state.tracked)
                tracked.push(path.stableId);
            if (state.excluded)
                excluded.push(path.stableId);
        }
        return deepFreeze({
            schema: exports.DIRECTION_LAB_SESSION_SCHEMA,
            version: exports.DIRECTION_LAB_VERSION,
            input: deepFreeze({
                level: config.level,
                seed: config.seed,
                selectedCard: deepFreeze({ ...config.selectedCard }),
                direction: config.direction,
                partnerCardId,
                cards: cards.map((card) => deepFreeze({ ...card })),
                reducedMotion: reducedMotionState,
                durationMs,
            }),
            state: Object.freeze({
                elapsedMs,
                tracked,
                excluded,
                revealed,
            }),
        });
    }
    return {
        getVM: () => vm,
        getTruth: () => truth,
        getState,
        advance,
        track: (stableId) => applyPathFlag(stableId, 'tracked', true),
        untrack: (stableId) => applyPathFlag(stableId, 'tracked', false),
        exclude: (stableId) => applyPathFlag(stableId, 'excluded', true),
        unexclude: (stableId) => applyPathFlag(stableId, 'excluded', false),
        explainSecondCardSelection,
        setReduced,
        snapshot,
    };
}
/**
 * 从快照还原会话（纯确定性回放）：按快照 input 重建 VM（同输入逐位一致），
 * 再回放 tracked/excluded/elapsedMs/revealed。快照本身含地面真相输入
 * （partnerCardId），属宿主持有数据，与 vm 的「不进玩家可见面」纪律不冲突。
 *
 * @param {object} snapshot session.snapshot() 产物（可为 JSON 往返后的副本）。
 * @param {object} [options] onReveal（还原会话不再追溯触发已发生的揭示）。
 */
function restoreDirectionLabSession(snapshot, options = {}) {
    if (snapshot === null || typeof snapshot !== 'object'
        || snapshot.schema !== exports.DIRECTION_LAB_SESSION_SCHEMA) {
        throw new TypeError('direction-lab: 快照 schema 不符');
    }
    if (snapshot.version !== exports.DIRECTION_LAB_VERSION) {
        throw new RangeError(`direction-lab: 快照版本不支持（${String(snapshot.version)}）`);
    }
    const input = snapshot.input;
    if (input === null || typeof input !== 'object') {
        throw new TypeError('direction-lab: 快照缺少 input');
    }
    const state = snapshot.state;
    if (state === null || typeof state !== 'object') {
        throw new TypeError('direction-lab: 快照缺少 state');
    }
    if (typeof state.elapsedMs !== 'number' || !Number.isFinite(state.elapsedMs) || state.elapsedMs < 0) {
        throw new TypeError('direction-lab: 快照 elapsedMs 必须是 ≥0 的有限数');
    }
    if (!Array.isArray(state.tracked) || !Array.isArray(state.excluded)) {
        throw new TypeError('direction-lab: 快照 tracked/excluded 必须是数组');
    }
    if (typeof state.revealed !== 'boolean') {
        throw new TypeError('direction-lab: 快照 revealed 必须是布尔值');
    }
    const session = createDirectionLabSession({
        ...input,
        onReveal: typeof options.onReveal === 'function' ? options.onReveal : null,
    });
    for (const stableId of state.tracked) {
        if (session.track(stableId).ok !== true) {
            throw new RangeError(`direction-lab: 快照包含未知足迹 id（${String(stableId)}）`);
        }
    }
    for (const stableId of state.excluded) {
        if (session.exclude(stableId).ok !== true) {
            throw new RangeError(`direction-lab: 快照包含未知足迹 id（${String(stableId)}）`);
        }
    }
    // 精确回放时间轴：按快照 elapsed 一次性推进（>=duration 自动揭示）。
    if (input.reducedMotion !== true && state.elapsedMs > 0) {
        session.advance(state.elapsedMs);
    }
    const finishNow = input.reducedMotion === true || state.elapsedMs >= input.durationMs;
    if (state.revealed === true && !finishNow) {
        throw new RangeError('direction-lab: 快照不一致——未演完（且非静态语义）却已揭示');
    }
    if (state.revealed !== session.getState().revealed) {
        throw new RangeError('direction-lab: 快照不一致——揭示状态与时间轴/静态语义矛盾');
    }
    return session;
}
// 中性生产名称与旧 Lab 名称指向同一函数对象，绝不是两份实现。
exports.createFootprintSession = createDirectionLabSession;
exports.restoreFootprintSession = restoreDirectionLabSession;
exports.default = {
    buildFootprintVM,
    createFootprintSession: exports.createFootprintSession,
    restoreFootprintSession: exports.restoreFootprintSession,
    createDirectionLabSession,
    restoreDirectionLabSession,
};

},
"utils/game.js":function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LEGACY_BEST_SCORE_KEY = exports.DEFAULT_DIFFICULTY = exports.DIFFICULTY_LIST = exports.DIFFICULTY_CONFIGS = exports.SYMBOL_POOL = exports.DEFAULT_SYMBOLS = void 0;
exports.createGame = createGame;
exports.createGameForLevel = createGameForLevel;
exports.createGameForDifficulty = createGameForDifficulty;
exports.endPreview = endPreview;
exports.selectCard = selectCard;
exports.resolveMismatch = resolveMismatch;
exports.useHint = useHint;
exports.resolvePetSkill = resolvePetSkill;
exports.resolveHint = resolveHint;
exports.tickCountdown = tickCountdown;
exports.remainingMoves = remainingMoves;
exports.calculateFinalScore = calculateFinalScore;
exports.calculateStars = calculateStars;
exports.formatTime = formatTime;
exports.isBetterScore = isBetterScore;
exports.parseBestScore = parseBestScore;
exports.bestScoreKey = bestScoreKey;
exports.DEFAULT_SYMBOLS = [
    '🍎',
    '🍐',
    '🍊',
    '🍋',
    '🍌',
    '🍉',
    '🍇',
    '🍓',
];
// 难度建局用的图案池：前 8 项与 DEFAULT_SYMBOLS 完全一致（standard 局沿用旧版水果），
// 追加的水果供 hard 等更大盘面取用。
exports.SYMBOL_POOL = [
    ...exports.DEFAULT_SYMBOLS,
    '🍍',
    '🥝',
    '🍒',
    '🥭',
    '🍑',
    '🥥',
    '🫐',
];
exports.DIFFICULTY_CONFIGS = {
    easy: { id: 'easy', label: '简单', rows: 3, columns: 4, pairCount: 6 },
    standard: { id: 'standard', label: '标准', rows: 4, columns: 4, pairCount: 8 },
    hard: { id: 'hard', label: '困难', rows: 4, columns: 5, pairCount: 10 },
};
// 页面渲染难度切换用的有序清单。
exports.DIFFICULTY_LIST = [
    exports.DIFFICULTY_CONFIGS.easy,
    exports.DIFFICULTY_CONFIGS.standard,
    exports.DIFFICULTY_CONFIGS.hard,
];
exports.DEFAULT_DIFFICULTY = 'standard';
function requireDifficultyConfig(difficulty) {
    if (difficulty !== 'easy' &&
        difficulty !== 'standard' &&
        difficulty !== 'hard') {
        throw new Error(`Unknown difficulty: ${String(difficulty)}`);
    }
    return exports.DIFFICULTY_CONFIGS[difficulty];
}
function createGame(symbols = exports.DEFAULT_SYMBOLS, random = Math.random) {
    if (symbols.length === 0) {
        throw new Error('At least one symbol is required');
    }
    const cards = [];
    for (let symbolIndex = 0; symbolIndex < symbols.length; symbolIndex += 1) {
        const symbol = symbols[symbolIndex];
        for (let copy = 0; copy < 2; copy += 1) {
            cards.push({
                id: `card-${symbolIndex * 2 + copy}`,
                symbol,
                isFlipped: false,
                isMatched: false,
            });
        }
    }
    // Fisher-Yates 洗牌，只修改本次新建的局部数组。
    for (let index = cards.length - 1; index > 0; index -= 1) {
        const swapIndex = Math.floor(random() * (index + 1));
        const current = cards[index];
        cards[index] = cards[swapIndex];
        cards[swapIndex] = current;
    }
    return {
        cards,
        // 旧版自定义建局没有显式行列配置，采用最接近正方形的列数；挑战局随后覆写。
        columns: Math.ceil(Math.sqrt(cards.length)),
        selectedIds: [],
        moves: 0,
        status: 'ready',
        currentStreak: 0,
        maxStreak: 0,
        hintUsed: false,
        hintIds: [],
        skillEffect: null,
        resonanceEnergy: 1,
        level: null,
        timeLimitSeconds: null,
        remainingSeconds: null,
        moveLimit: null,
        score: 0,
        failureReason: null,
    };
}
function requireValidLevelConfig(config) {
    if (!Number.isInteger(config.pairCount) ||
        config.pairCount <= 0 ||
        config.rows * config.columns !== config.pairCount * 2 ||
        !Number.isInteger(config.timeLimitSeconds) ||
        config.timeLimitSeconds <= 0 ||
        !Number.isInteger(config.moveLimit) ||
        config.moveLimit <= 0 ||
        !Number.isInteger(config.previewSeconds) ||
        config.previewSeconds < 0) {
        throw new Error('Invalid level config');
    }
    if (exports.SYMBOL_POOL.length < config.pairCount) {
        throw new Error('SYMBOL_POOL does not have enough symbols for this level');
    }
}
/** 按挑战关卡建局：初始全牌可见，预览期间不计时、不计步。 */
function createGameForLevel(config, random = Math.random) {
    requireValidLevelConfig(config);
    const game = createGame(exports.SYMBOL_POOL.slice(0, config.pairCount), random);
    return {
        ...game,
        cards: game.cards.map((card) => ({ ...card, isFlipped: true })),
        status: 'preview',
        columns: config.columns,
        level: config.level,
        timeLimitSeconds: config.timeLimitSeconds,
        remainingSeconds: config.timeLimitSeconds,
        moveLimit: config.moveLimit,
    };
}
// 旧三档对应第 4/5/6 关。配置在本文件镜像，避免 game ↔ challenge 运行时循环依赖。
const LEGACY_LEVEL_CONFIGS = {
    easy: { level: 4, label: '第 4 关', rows: 3, columns: 4, pairCount: 6, timeLimitSeconds: 70, moveLimit: 15, previewSeconds: 4 },
    standard: { level: 5, label: '第 5 关', rows: 4, columns: 4, pairCount: 8, timeLimitSeconds: 90, moveLimit: 20, previewSeconds: 5 },
    hard: { level: 6, label: '第 6 关', rows: 4, columns: 5, pairCount: 10, timeLimitSeconds: 110, moveLimit: 25, previewSeconds: 6 },
};
function createGameForDifficulty(difficulty = exports.DEFAULT_DIFFICULTY, random = Math.random) {
    requireDifficultyConfig(difficulty);
    return createGameForLevel(LEGACY_LEVEL_CONFIGS[difficulty], random);
}
/** 结束全牌预览并进入正式计时/计步阶段；非 preview 状态原样返回。 */
function endPreview(state) {
    if (state.status !== 'preview') {
        return state;
    }
    return {
        ...state,
        cards: state.cards.map((card) => !card.isMatched && card.isFlipped ? { ...card, isFlipped: false } : card),
        selectedIds: [],
        hintIds: [],
        skillEffect: null,
        status: 'playing',
    };
}
function selectCard(state, id) {
    const card = state.cards.find((candidate) => candidate.id === id);
    if ((state.status !== 'ready' && state.status !== 'playing') ||
        (state.moveLimit !== null && state.moves >= state.moveLimit) ||
        state.selectedIds.length >= 2 ||
        state.hintIds.length > 0 ||
        state.skillEffect !== null ||
        card === undefined ||
        card.isFlipped ||
        card.isMatched) {
        return state;
    }
    if (state.selectedIds.length === 0) {
        return {
            ...state,
            cards: state.cards.map((candidate) => candidate.id === id ? { ...candidate, isFlipped: true } : candidate),
            selectedIds: [id],
            status: 'playing',
        };
    }
    const firstId = state.selectedIds[0];
    const firstCard = state.cards.find((candidate) => candidate.id === firstId);
    if (firstCard === undefined || firstCard.id === card.id) {
        return state;
    }
    const moves = state.moves + 1;
    if (firstCard.symbol === card.symbol) {
        const cards = state.cards.map((candidate) => candidate.id === firstId || candidate.id === id
            ? { ...candidate, isFlipped: true, isMatched: true }
            : candidate);
        const currentStreak = state.currentStreak + 1;
        const isWon = cards.every((candidate) => candidate.isMatched);
        const isMoveLimitReached = state.moveLimit !== null && moves >= state.moveLimit;
        return {
            ...state,
            cards,
            selectedIds: [],
            moves,
            currentStreak,
            maxStreak: Math.max(state.maxStreak, currentStreak),
            // 第 N 次连续配对固定得 100 + 25 × (N - 1)。
            score: state.score + 100 + 25 * state.currentStreak,
            // 最后一步先判全部配对，won 优先于步数耗尽。
            status: isWon ? 'won' : isMoveLimitReached ? 'lost' : 'playing',
            failureReason: !isWon && isMoveLimitReached ? 'moves' : null,
        };
    }
    const isMoveLimitReached = state.moveLimit !== null && moves >= state.moveLimit;
    return {
        ...state,
        cards: state.cards.map((candidate) => candidate.id === id ? { ...candidate, isFlipped: true } : candidate),
        selectedIds: [firstId, id],
        moves,
        currentStreak: 0,
        status: isMoveLimitReached ? 'lost' : 'playing',
        failureReason: isMoveLimitReached ? 'moves' : null,
    };
}
function resolveMismatch(state) {
    if ((state.status !== 'ready' && state.status !== 'playing') ||
        state.selectedIds.length !== 2) {
        return state;
    }
    const firstId = state.selectedIds[0];
    const secondId = state.selectedIds[1];
    const firstCard = state.cards.find((candidate) => candidate.id === firstId);
    const secondCard = state.cards.find((candidate) => candidate.id === secondId);
    if (firstCard === undefined ||
        secondCard === undefined ||
        firstCard.symbol === secondCard.symbol) {
        return state;
    }
    return {
        ...state,
        cards: state.cards.map((candidate) => candidate.id === firstId || candidate.id === secondId
            ? { ...candidate, isFlipped: false }
            : candidate),
        selectedIds: [],
    };
}
/**
 * 旧通用提示的兼容适配层，仅供既有组件/页面回归夹具使用。
 * 三宠真实分派位于 pet-skills.ts，不得通过换名调用本函数冒充独立技能。
 */
function useHint(state) {
    if ((state.status !== 'ready' && state.status !== 'playing') ||
        state.selectedIds.length > 0 ||
        state.hintIds.length > 0 ||
        state.skillEffect !== null ||
        state.hintUsed ||
        state.resonanceEnergy <= 0) {
        return state;
    }
    const firstIndex = state.cards.findIndex((candidate) => !candidate.isMatched);
    if (firstIndex === -1) {
        return state;
    }
    const first = state.cards[firstIndex];
    const partner = state.cards.find((candidate) => !candidate.isMatched &&
        candidate.id !== first.id &&
        candidate.symbol === first.symbol);
    if (partner === undefined) {
        return state;
    }
    // 按当前 cards 顺序取第一对未匹配卡：翻开并记录，不加步数、不动连击。
    const hintIds = [first.id, partner.id];
    return {
        ...state,
        cards: state.cards.map((candidate) => hintIds.includes(candidate.id)
            ? { ...candidate, isFlipped: true }
            : candidate),
        hintIds,
        hintUsed: true,
        // 消耗 1 点共鸣能量；星光（score）成绩保持不变。
        resonanceEnergy: state.resonanceEnergy - 1,
        // ready 时提示同样视作开局：转为 playing。
        status: 'playing',
    };
}
/** 清理当前技能效果；首卡选择与普通失配选择均不由本函数修改。 */
function resolvePetSkill(state) {
    const effect = state.skillEffect;
    if ((state.hintIds.length === 0 && effect === null) ||
        state.status === 'preview' ||
        state.status === 'won' ||
        state.status === 'lost') {
        return state;
    }
    // 旧适配层没有 effect，沿用 hintIds；真实技能中只有团翼仔记录临时翻牌。
    const temporaryFlipIds = effect === null
        ? state.hintIds
        : effect.kind === 'reveal'
            ? effect.temporaryFlipIds
            : [];
    const cards = temporaryFlipIds.length === 0
        ? state.cards
        : state.cards.map((candidate) => temporaryFlipIds.includes(candidate.id) && !candidate.isMatched
            ? { ...candidate, isFlipped: false }
            : candidate);
    return {
        ...state,
        cards,
        hintIds: [],
        skillEffect: null,
    };
}
/** 旧名称保留为统一技能清理入口的兼容别名。 */
function resolveHint(state) {
    return resolvePetSkill(state);
}
/** 倒计时纯函数：仅在 playing 扣秒；到 0 未胜则 lost，won/lost 的旧回调无效。 */
function tickCountdown(state, elapsedSeconds = 1) {
    if (state.status !== 'playing' || state.remainingSeconds === null) {
        return state;
    }
    const elapsed = Number.isFinite(elapsedSeconds) && elapsedSeconds > 0
        ? Math.floor(elapsedSeconds)
        : 0;
    const remainingSeconds = Math.max(0, state.remainingSeconds - elapsed);
    if (remainingSeconds === state.remainingSeconds && remainingSeconds > 0) {
        return state;
    }
    if (remainingSeconds > 0) {
        return { ...state, remainingSeconds };
    }
    return {
        ...state,
        remainingSeconds: 0,
        status: 'lost',
        failureReason: 'time',
    };
}
/** 剩余步数；旧版不限步返回 null。 */
function remainingMoves(state) {
    return state.moveLimit === null
        ? null
        : Math.max(0, state.moveLimit - state.moves);
}
/** 通关总分；preview/ready/playing/lost 均不生成可保存成绩。 */
function calculateFinalScore(state) {
    if (state.status !== 'won') {
        return null;
    }
    const timeBonus = Math.max(0, state.remainingSeconds ?? 0) * 5;
    const moveBonus = (remainingMoves(state) ?? 0) * 20;
    return Math.max(0, state.score + timeBonus + moveBonus);
}
function calculateStars(state, seconds) {
    if (state.status !== 'won') {
        throw new Error('Stars can only be calculated after the game is won');
    }
    const pairCount = state.cards.length / 2;
    if (state.moves <= Math.ceil(1.5 * pairCount) && seconds <= 8 * pairCount) {
        return 3;
    }
    if (state.moves <= 2 * pairCount && seconds <= 15 * pairCount) {
        return 2;
    }
    return 1;
}
function padTwoDigits(value) {
    return value < 10 ? `0${value}` : `${value}`;
}
function formatTime(totalSeconds) {
    const normalizedSeconds = Number.isFinite(totalSeconds) && totalSeconds > 0
        ? Math.floor(totalSeconds)
        : 0;
    const minutes = Math.floor(normalizedSeconds / 60);
    const seconds = normalizedSeconds % 60;
    return `${padTwoDigits(minutes)}:${padTwoDigits(seconds)}`;
}
function isBetterScore(candidate, current) {
    if (current === undefined || current === null) {
        return true;
    }
    if (candidate.moves !== current.moves) {
        return candidate.moves < current.moves;
    }
    return candidate.seconds < current.seconds;
}
function parseBestScore(value) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return null;
    }
    const { moves, seconds } = value;
    if (typeof moves !== 'number' ||
        !Number.isInteger(moves) ||
        moves <= 0 ||
        typeof seconds !== 'number' ||
        !Number.isInteger(seconds) ||
        seconds < 0) {
        return null;
    }
    return { moves, seconds };
}
// 旧版（v1）标准难度成绩的存储 key，供页面把历史成绩迁移到 v2 分难度 key。
exports.LEGACY_BEST_SCORE_KEY = 'memory-match:best:v1';
function bestScoreKey(difficulty) {
    requireDifficultyConfig(difficulty);
    return `memory-match:best:v2:${difficulty}`;
}

},
"utils/mobile-layout.js":function(require,module,exports){
"use strict";
// 移动端单屏与弹层纯布局计算（无 wx / DOM 副作用）。
//
// 目标：主游戏页与弹层在目标移动视口（320×568 ~ 430×932）内完整可用，
// 不靠页面级滚动，也不用 overflow 裁切伪装适配。输入视口/安全区/行列与场景，
// 输出全部 px 数值；空间不足时先压缩次要区域（HUD/横幅/间距），卡片与按钮
// 永远不小于最小可点区域。空间真的不够时如实报告 overflow，绝不把卡高缩到
// 不可点。本模块只做计算，后续卡片负责把结果接到 Page/WXML。
Object.defineProperty(exports, "__esModule", { value: true });
exports.TABLE_FRAME_CHROME_RPX = exports.LAYOUT_LIMITS = void 0;
exports.isPageScene = isPageScene;
exports.pxToRpx = pxToRpx;
exports.computeLevelSelectOverlay = computeLevelSelectOverlay;
exports.computeResultOverlay = computeResultOverlay;
exports.computePetCollectionOverlay = computePetCollectionOverlay;
exports.computeGameLayout = computeGameLayout;
// ==================== 常量与限制 ====================
/** 布局硬限制（px）。导出供测试与后续集成卡直接引用。 */
exports.LAYOUT_LIMITS = {
    /** 最小卡片可点尺寸（宽高下限）。 */
    MIN_CARD_PX: 44,
    /** 最大卡片宽高（大屏不盲目放大）。 */
    MAX_CARD_PX: 132,
    /** 卡片期望高宽比（高 = 宽 × 比例，受可用高度约束）。 */
    CARD_ASPECT: 1.18,
    /** 主内容最大宽度（大屏限制内容宽度）。 */
    MAX_CONTENT_WIDTH_PX: 440,
    /** 最小可点按钮尺寸（主操作、弹层按钮、关卡项）。 */
    MIN_TAPPABLE_PX: 44,
    /** 弹层最大宽度。 */
    OVERLAY_MAX_WIDTH_PX: 360,
    /** 行列合法范围。 */
    MIN_ROWS: 2,
    MAX_ROWS: 6,
    MIN_COLUMNS: 2,
    MAX_COLUMNS: 5,
    /** 单盘最大卡数。 */
    MAX_CARD_COUNT: 30,
    /** 非法视口输入的安全回退（iPhone SE 逻辑分辨率）。 */
    FALLBACK_VIEWPORT_WIDTH_PX: 320,
    FALLBACK_VIEWPORT_HEIGHT_PX: 568,
    /** 安全区占视口比例上限（防异常安全区吃掉整个屏幕）。 */
    MAX_SAFE_AREA_RATIO: 0.25,
    /** 视口合法下限（低于此值仍计算但大概率报 overflow，不抛错）。 */
    MIN_VIEWPORT_WIDTH_PX: 200,
    MIN_VIEWPORT_HEIGHT_PX: 240,
};
const SCENES = [
    'preview',
    'playing',
    'won',
    'lost',
    'hint',
    'mismatch',
];
/** 判断是否为合法场景值。 */
function isPageScene(value) {
    return (typeof value === 'string' && SCENES.includes(value));
}
const MAIN_PRESETS = [
    {
        paddingX: 16,
        paddingTop: 12,
        paddingBottom: 16,
        // HUD 实际为 44px 关卡行 + gap + 44px 时间行，不再沿用旧单行 48px。
        hudHeight: 100,
        hudFontPrimary: 17,
        hudFontSecondary: 13,
        hudGapX: 12,
        gapHudCompanion: 10,
        gapCompanionBoard: 12,
        gapBoardAction: 14,
        bannerHeight: 32,
        bannerFont: 15,
        actionHeight: 52,
        actionFont: 17,
        cardGapX: 12,
        cardGapY: 12,
    },
    {
        paddingX: 12,
        paddingTop: 8,
        paddingBottom: 12,
        hudHeight: 98,
        hudFontPrimary: 15,
        hudFontSecondary: 12,
        hudGapX: 10,
        gapHudCompanion: 8,
        gapCompanionBoard: 8,
        gapBoardAction: 10,
        bannerHeight: 26,
        bannerFont: 13,
        actionHeight: 48,
        actionFont: 16,
        cardGapX: 8,
        cardGapY: 8,
    },
    {
        paddingX: 10,
        paddingTop: 4,
        paddingBottom: 4,
        hudHeight: 96,
        hudFontPrimary: 14,
        hudFontSecondary: 11,
        hudGapX: 8,
        gapHudCompanion: 4,
        gapCompanionBoard: 4,
        // 密集档桌框下移出独立进度区（+3.6px chrome）后收紧 1px 操作间距，
        // 320×568 三十卡仍单屏放下且无可见 spare。
        gapBoardAction: 5,
        bannerHeight: 22,
        bannerFont: 12,
        actionHeight: 44,
        actionFont: 15,
        cardGapX: 6,
        cardGapY: 4,
    },
];
/** memory-board/index.wxss 的真实垂直 chrome（rpx 口径）；统一在这里换算，
 * 页面不复制公式。组件 WXSS 以相同数值静态实现，测试据此做数值闭环。
 * 2026-11 遮挡修复：配对进度区移出浅绿 felt，成为桌框深绿底上的独立区域
 * （felt margin-bottom 归零，进度区自带明确高度与上下分离间距）。 */
exports.TABLE_FRAME_CHROME_RPX = {
    /** 桌题带（felt margin-top，桌题眉题不压内衬）。 */
    captionBand: 30,
    /** 安全区上 padding（网格与 felt 上沿间距）。 */
    safePaddingTop: 28,
    /** 安全区下 padding（网格与 felt 下沿间距）。 */
    safePaddingBottom: 30,
    /** 进度区与 felt 下沿的分离间距（进度区在 felt 之外）。 */
    progressGapTop: 12,
    /** 进度区明确高度（暖白文本行在深绿底上垂直居中，不再贴 felt 下沿）。 */
    progressHeight: 44,
    /** 进度区与桌框下沿的分离间距。 */
    progressGapBottom: 10,
};
const TABLE_CHROME_TOP_RPX = exports.TABLE_FRAME_CHROME_RPX.captionBand + exports.TABLE_FRAME_CHROME_RPX.safePaddingTop;
const TABLE_CHROME_BOTTOM_RPX = exports.TABLE_FRAME_CHROME_RPX.safePaddingBottom +
    exports.TABLE_FRAME_CHROME_RPX.progressGapTop +
    exports.TABLE_FRAME_CHROME_RPX.progressHeight +
    exports.TABLE_FRAME_CHROME_RPX.progressGapBottom;
const COMPANION_REGULAR_PX = 64;
const COMPANION_DENSE_PX = 52;
/** 选关网格亚像素余量（px）：逐项预留，吸收 px→rpx→px 往返与渲染端舍入，
 *  防止两列轨道 + 间距 + 双侧 padding + 4px 面板描边恰好压线时第二列回卷单列
 *  （440×823 实机回归：10 关退单列且 L10 贴底）。 */
const LEVEL_GRID_SUBPIXEL_EPS_PX = 0.25;
/** 宠物图鉴行数：与 utils/pets PET_CATALOG 三只目录同源（纯计算不 import 目录）。 */
const PET_COLLECTION_GRID_ROWS = 3;
const OVERLAY_PRESETS = [
    {
        marginX: 8,
        marginY: 24,
        padding: 12,
        headerHeight: 52,
        headerFontSize: 18,
        itemHeight: 52,
        itemGapX: 12,
        itemGapY: 12,
        itemFontSize: 16,
        footerHeight: 22,
        footerFontSize: 13,
        titleHeight: 40,
        titleFontSize: 20,
        statRowHeight: 26,
        statRowFontSize: 14,
        statGapY: 6,
        buttonHeight: 50,
        buttonFontSize: 16,
        buttonGapX: 12,
        petRowHeight: 84,
        petImageSize: 56,
        petActionWidth: 96,
        petStatusFontSize: 14,
    },
    {
        marginX: 20,
        marginY: 16,
        padding: 16,
        headerHeight: 48,
        headerFontSize: 16,
        itemHeight: 48,
        itemGapX: 10,
        itemGapY: 10,
        itemFontSize: 15,
        footerHeight: 18,
        footerFontSize: 12,
        titleHeight: 34,
        titleFontSize: 18,
        statRowHeight: 22,
        statRowFontSize: 13,
        statGapY: 4,
        buttonHeight: 46,
        buttonFontSize: 15,
        buttonGapX: 10,
        petRowHeight: 76,
        petImageSize: 52,
        petActionWidth: 88,
        petStatusFontSize: 13,
    },
    {
        marginX: 16,
        marginY: 12,
        padding: 12,
        headerHeight: 44,
        headerFontSize: 15,
        itemHeight: 44,
        itemGapX: 8,
        itemGapY: 8,
        itemFontSize: 14,
        footerHeight: 0,
        footerFontSize: 12,
        titleHeight: 30,
        titleFontSize: 16,
        statRowHeight: 20,
        statRowFontSize: 12,
        statGapY: 4,
        buttonHeight: 44,
        buttonFontSize: 14,
        buttonGapX: 8,
        petRowHeight: 64,
        petImageSize: 44,
        petActionWidth: 76,
        petStatusFontSize: 12,
    },
];
// ==================== 工具函数 ====================
function round2(value) {
    return Math.round(value * 100) / 100;
}
function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}
function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
}
/** px → rpx（750rpx = 视口宽）。供后续集成卡把 px 结果写成 rpx 内联样式。 */
function pxToRpx(px, viewportWidth) {
    if (!isFiniteNumber(px) || !isFiniteNumber(viewportWidth) || viewportWidth <= 0) {
        return 0;
    }
    return round2((px * 750) / viewportWidth);
}
function clampInt(value, min, max, fallback, label, warnings) {
    if (!isFiniteNumber(value) || !Number.isInteger(value)) {
        warnings.push(`${label} 非法（${String(value)}），回退 ${fallback}`);
        return fallback;
    }
    const clamped = clamp(Math.trunc(value), min, max);
    if (clamped !== value) {
        warnings.push(`${label}=${String(value)} 超出 [${min},${max}]，收敛为 ${clamped}`);
    }
    return clamped;
}
function normalizeSafeArea(value, viewportSpan, label, warnings) {
    if (!isFiniteNumber(value) || value < 0) {
        warnings.push(`${label} 非法（${String(value)}），按 0 处理`);
        return 0;
    }
    const cap = viewportSpan * exports.LAYOUT_LIMITS.MAX_SAFE_AREA_RATIO;
    const clamped = Math.min(value, cap);
    if (clamped !== value) {
        warnings.push(`${label}=${String(value)} 超过视口 25%，收敛为 ${round2(clamped)}`);
    }
    return round2(clamped);
}
/** 归一化全部输入：视口/安全区/行列/场景，非法值安全降级并记录 warnings。 */
function normalizeInput(input) {
    const warnings = [];
    let viewportWidth = input.viewportWidth;
    let viewportHeight = input.viewportHeight;
    let viewportFellBack = false;
    if (!isFiniteNumber(viewportWidth) ||
        !isFiniteNumber(viewportHeight) ||
        viewportWidth <= 0 ||
        viewportHeight <= 0) {
        warnings.push(`视口 ${viewportWidth}×${viewportHeight} 非法，回退 ${exports.LAYOUT_LIMITS.FALLBACK_VIEWPORT_WIDTH_PX}×${exports.LAYOUT_LIMITS.FALLBACK_VIEWPORT_HEIGHT_PX}`);
        viewportWidth = exports.LAYOUT_LIMITS.FALLBACK_VIEWPORT_WIDTH_PX;
        viewportHeight = exports.LAYOUT_LIMITS.FALLBACK_VIEWPORT_HEIGHT_PX;
        viewportFellBack = true;
    }
    const rows = input.rows === undefined
        ? 4
        : clampInt(input.rows, exports.LAYOUT_LIMITS.MIN_ROWS, exports.LAYOUT_LIMITS.MAX_ROWS, 4, 'rows', warnings);
    const columns = input.columns === undefined
        ? 4
        : clampInt(input.columns, exports.LAYOUT_LIMITS.MIN_COLUMNS, exports.LAYOUT_LIMITS.MAX_COLUMNS, 4, 'columns', warnings);
    const naturalCount = rows * columns;
    let cardCount = naturalCount;
    if (input.cardCount !== undefined) {
        if (!isFiniteNumber(input.cardCount) || input.cardCount <= 0) {
            warnings.push(`cardCount 非法（${String(input.cardCount)}），按 rows×columns 处理`);
            cardCount = naturalCount;
        }
        else {
            cardCount = Math.min(Math.trunc(input.cardCount), exports.LAYOUT_LIMITS.MAX_CARD_COUNT);
            if (cardCount !== input.cardCount) {
                warnings.push(`cardCount=${String(input.cardCount)} 收敛为 ${cardCount}（上限 ${exports.LAYOUT_LIMITS.MAX_CARD_COUNT}）`);
            }
        }
    }
    const scene = isPageScene(input.scene) ? input.scene : 'playing';
    if (input.scene !== undefined && !isPageScene(input.scene)) {
        warnings.push(`scene=${String(input.scene)} 非法，按 playing 处理`);
    }
    const safeAreaTop = normalizeSafeArea(input.safeAreaTop ?? 0, viewportHeight, 'safeAreaTop', warnings);
    const safeAreaBottom = normalizeSafeArea(input.safeAreaBottom ?? 0, viewportHeight, 'safeAreaBottom', warnings);
    return {
        viewportWidth: round2(viewportWidth),
        viewportHeight: round2(viewportHeight),
        safeAreaTop,
        safeAreaBottom,
        rows,
        columns,
        cardCount,
        scene,
        fillAvailableHeight: input.fillAvailableHeight === true,
        warnings,
        viewportFellBack,
    };
}
/** 棋盘是否需要场景横幅（预览/提示/失配）。 */
function sceneBannerHeight(preset, scene) {
    return scene === 'preview' || scene === 'hint' || scene === 'mismatch'
        ? preset.bannerHeight
        : 0;
}
/** 用单档预设构建主页面布局（不做档位选择，只算这一档的结果）。 */
function buildMainLayout(preset, compactLevel, input) {
    const availableHeight = round2(input.viewportHeight - input.safeAreaTop - input.safeAreaBottom);
    const rawContentWidth = Math.min(input.viewportWidth - preset.paddingX * 2, exports.LAYOUT_LIMITS.MAX_CONTENT_WIDTH_PX);
    const contentWidth = round2(Math.max(rawContentWidth, 0));
    const contentLeft = round2((input.viewportWidth - contentWidth) / 2);
    const banner = sceneBannerHeight(preset, input.scene);
    // 极端安全区/矮屏：先隐藏次要陪伴区并去掉纵向装饰间距；卡片与按钮仍保 44px。
    // 该分支也只在本入口计算，页面/组件没有第二套降级公式。
    const ultraDense = compactLevel === 2 && availableHeight < 560;
    const paddingTop = ultraDense ? 0 : preset.paddingTop;
    const paddingBottom = ultraDense ? 0 : preset.paddingBottom;
    const gapHudCompanion = ultraDense ? 0 : preset.gapHudCompanion;
    const gapCompanionBoard = ultraDense ? 0 : preset.gapCompanionBoard;
    const gapBoardAction = ultraDense ? 0 : preset.gapBoardAction;
    const cardGapY = ultraDense ? 0 : preset.cardGapY;
    const hud = {
        height: preset.hudHeight,
        primaryFontSize: preset.hudFontPrimary,
        secondaryFontSize: preset.hudFontSecondary,
        gapX: preset.hudGapX,
    };
    const statusBar = {
        height: banner,
        fontSize: banner > 0 ? preset.bannerFont : 0,
    };
    const companionHeight = ultraDense
        ? 0
        : compactLevel === 2
            ? COMPANION_DENSE_PX
            : COMPANION_REGULAR_PX;
    const companion = {
        top: round2(paddingTop + preset.hudHeight + gapHudCompanion),
        left: contentLeft,
        width: contentWidth,
        height: companionHeight,
    };
    // rpx 装饰随视口缩放；网格预算必须扣除桌框 chrome，不能把桌框实际高度藏在页面里。
    // 底部 chrome = 安全区下 padding + 独立进度区（上间距 + 明确高度 + 下沿间距），
    // 进度文本行已包含在 progressHeight 内，不再叠加不随视口缩放的固定行高。
    const chromeTop = round2((TABLE_CHROME_TOP_RPX * input.viewportWidth) / 750);
    const chromeBottom = round2((TABLE_CHROME_BOTTOM_RPX * input.viewportWidth) / 750);
    // 状态文案并入陪伴气泡，不再另占一排；statusBar 仅保留排版指标，避免推挤棋盘。
    const fixedAboveTable = paddingTop + preset.hudHeight + gapHudCompanion + companionHeight + gapCompanionBoard;
    const fixedBelowTable = gapBoardAction + preset.actionHeight + paddingBottom;
    // 留 0.02px 舍入余量，fits/overflowY 与 totalUsedHeight 不在边界互相矛盾。
    const boardBudget = availableHeight - fixedAboveTable - chromeTop - chromeBottom - fixedBelowTable - 0.02;
    // 卡宽：由内容宽度推出，永远先满足「不横向溢出 + ≥ 最小可点」。
    const cardColumns = Math.max(input.columns, 1);
    const cardRows = Math.max(input.rows, 1);
    const rawCardWidth = (contentWidth - preset.cardGapX * (cardColumns - 1)) / cardColumns;
    // 上限防大屏失控，下限保最小可点（极窄视口宁可横向溢出也不做不可点卡片）。
    const finalCardWidth = round2(clamp(rawCardWidth, exports.LAYOUT_LIMITS.MIN_CARD_PX, exports.LAYOUT_LIMITS.MAX_CARD_PX));
    // 卡高：期望 = 宽 × 比例；上限 = 高度预算均分；下限 = 最小可点。
    const desiredHeight = finalCardWidth * exports.LAYOUT_LIMITS.CARD_ASPECT;
    const maxCardHeight = (boardBudget - cardGapY * (cardRows - 1)) / cardRows;
    const cardHeight = round2(Math.max(Math.min(desiredHeight, Math.max(maxCardHeight, 0)), exports.LAYOUT_LIMITS.MIN_CARD_PX));
    const boardWidth = round2(cardColumns * finalCardWidth + preset.cardGapX * (cardColumns - 1));
    const tileHeight = round2(cardRows * cardHeight + cardGapY * (cardRows - 1));
    const boardLeft = round2(contentLeft + Math.max((contentWidth - boardWidth) / 2, 0));
    const baseTableHeight = round2(chromeTop + tileHeight + chromeBottom);
    const baseTotalUsedHeight = round2(fixedAboveTable + baseTableHeight + fixedBelowTable);
    const fits = baseTotalUsedHeight <= availableHeight + 0.01;
    // 高屏 spare 进入网格容器与桌框，CSS Grid align-content:center 只移动轨道、不拉卡片。
    const spare = input.fillAvailableHeight && fits
        ? round2(Math.max(availableHeight - baseTotalUsedHeight, 0))
        : 0;
    const boardHeight = round2(tileHeight + spare);
    const board = {
        top: round2(fixedAboveTable + chromeTop + spare / 2),
        left: boardLeft,
        width: boardWidth,
        height: boardHeight,
        rows: input.rows,
        columns: input.columns,
        cardCount: input.cardCount,
        cardWidth: finalCardWidth,
        cardHeight,
        gapX: preset.cardGapX,
        gapY: cardGapY,
        cardFontSize: round2(clamp(finalCardWidth * 0.4, 14, 30)),
        cardBorderRadius: round2(clamp(finalCardWidth * 0.16, 6, 18)),
    };
    const table = {
        top: round2(fixedAboveTable),
        left: contentLeft,
        width: contentWidth,
        height: round2(chromeTop + boardHeight + chromeBottom),
        paddingTop: chromeTop,
        paddingBottom: chromeBottom,
    };
    const primaryAction = {
        top: round2(fixedAboveTable + table.height + gapBoardAction),
        left: contentLeft,
        width: contentWidth,
        height: preset.actionHeight,
        fontSize: preset.actionFont,
    };
    const totalUsedHeight = round2(baseTotalUsedHeight + spare);
    const overflowY = round2(Math.max(baseTotalUsedHeight - availableHeight, 0));
    return {
        viewportWidth: input.viewportWidth,
        viewportHeight: input.viewportHeight,
        safeAreaTop: input.safeAreaTop,
        safeAreaBottom: input.safeAreaBottom,
        availableHeight,
        contentWidth,
        contentLeft,
        scene: input.scene,
        rows: input.rows,
        columns: input.columns,
        cardCount: input.cardCount,
        compactLevel,
        paddingTop,
        paddingBottom,
        hud,
        statusBar,
        companion,
        table,
        board,
        primaryAction,
        totalUsedHeight,
        fits,
        overflowY,
        warnings: input.warnings,
    };
}
function overlayGeometry(preset, viewport) {
    const availableHeight = round2(viewport.viewportHeight - viewport.safeAreaTop - viewport.safeAreaBottom);
    const width = round2(Math.min(viewport.viewportWidth - preset.marginX * 2, exports.LAYOUT_LIMITS.OVERLAY_MAX_WIDTH_PX));
    const safeWidth = round2(Math.max(width, exports.LAYOUT_LIMITS.MIN_TAPPABLE_PX * 2 + preset.buttonGapX));
    const left = round2(Math.max((viewport.viewportWidth - safeWidth) / 2, 0));
    const maxHeight = round2(Math.max(availableHeight - preset.marginY * 2, 0));
    return { left, top: 0, width: safeWidth, maxHeight, availableHeight };
}
/** 选关弹层：10 关 2×5 网格；高度不够时逐档压缩次要区域直至 dense。 */
function computeLevelSelectOverlay(viewport) {
    const normalized = normalizeInput({
        viewportWidth: viewport.viewportWidth,
        viewportHeight: viewport.viewportHeight,
        safeAreaTop: viewport.safeAreaTop,
        safeAreaBottom: viewport.safeAreaBottom,
    });
    for (let level = 0; level < OVERLAY_PRESETS.length; level += 1) {
        const preset = OVERLAY_PRESETS[level];
        const compactLevel = level;
        const geo = overlayGeometry(preset, normalized);
        const gridColumns = 2;
        const gridRows = 5;
        const itemWidth = round2(Math.max(
        // level-panel 的 2px 双侧 border 也占内容宽；扣除后才能稳定两项一行。
        // 再逐项扣亚像素 ε：rpx 往返舍入下轨道合计恰压线时，第二列会被
        // 挤回单列（440×823 实机回归），ε 保证轨道合计严格小于内容宽。
        (geo.width - preset.padding * 2 - 4 - preset.itemGapX * (gridColumns - 1)) /
            gridColumns -
            LEVEL_GRID_SUBPIXEL_EPS_PX, exports.LAYOUT_LIMITS.MIN_TAPPABLE_PX));
        const footerGap = preset.footerHeight > 0 ? preset.padding : 0;
        const height = round2(preset.padding * 2 +
            preset.headerHeight +
            preset.itemGapY +
            gridRows * preset.itemHeight +
            (gridRows - 1) * preset.itemGapY +
            footerGap +
            preset.footerHeight);
        const fits = height <= geo.maxHeight + 0.01;
        const finalHeight = fits ? height : round2(Math.min(height, geo.maxHeight));
        const layout = {
            left: geo.left,
            top: round2(normalized.safeAreaTop +
                Math.max((geo.availableHeight - finalHeight) / 2, preset.marginY)),
            width: geo.width,
            height: finalHeight,
            marginX: preset.marginX,
            marginY: preset.marginY,
            padding: preset.padding,
            fits,
            headerHeight: preset.headerHeight,
            headerFontSize: preset.headerFontSize,
            closeTargetPx: Math.max(preset.headerHeight, exports.LAYOUT_LIMITS.MIN_TAPPABLE_PX),
            grid: {
                rows: gridRows,
                columns: gridColumns,
                itemWidth,
                itemHeight: preset.itemHeight,
                gapX: preset.itemGapX,
                gapY: preset.itemGapY,
                itemFontSize: preset.itemFontSize,
            },
            footerHeight: preset.footerHeight,
            footerFontSize: preset.footerFontSize,
            compactLevel,
        };
        if (fits || level === OVERLAY_PRESETS.length - 1) {
            return layout;
        }
    }
    // 循环必有返回；此行仅为类型完备。
    throw new Error('unreachable overlay preset');
}
/** 胜负面层：标题 + 三行战绩 + 双按钮，压缩后仍超出则如实报 fits=false。 */
function computeResultOverlay(viewport) {
    const normalized = normalizeInput({
        viewportWidth: viewport.viewportWidth,
        viewportHeight: viewport.viewportHeight,
        safeAreaTop: viewport.safeAreaTop,
        safeAreaBottom: viewport.safeAreaBottom,
    });
    for (let level = 0; level < OVERLAY_PRESETS.length; level += 1) {
        const preset = OVERLAY_PRESETS[level];
        const compactLevel = level;
        const geo = overlayGeometry(preset, normalized);
        // result-dialog 真实结构：标题/副标题/三星/总星光/四条战绩/操作。
        // 胜局总星光区域也常驻计入预算，保证同一几何同时覆盖胜负两种分支。
        const subtitleHeight = round2(preset.statRowFontSize * 1.4 + 4);
        const starsHeight = 27 + 8;
        const scoreHeight = preset.statRowHeight + 16 + 8;
        const statBlockHeight = 4 * preset.statRowHeight + 3 * preset.statGapY + 10;
        const height = round2(preset.padding * 2 +
            preset.titleHeight +
            subtitleHeight +
            starsHeight +
            scoreHeight +
            statBlockHeight +
            12 +
            preset.buttonHeight);
        const fits = height <= geo.maxHeight + 0.01;
        const finalHeight = fits ? height : round2(Math.min(height, geo.maxHeight));
        const layout = {
            left: geo.left,
            top: round2(normalized.safeAreaTop +
                Math.max((geo.availableHeight - finalHeight) / 2, preset.marginY)),
            width: geo.width,
            height: finalHeight,
            marginX: preset.marginX,
            marginY: preset.marginY,
            padding: preset.padding,
            fits,
            titleHeight: preset.titleHeight,
            titleFontSize: preset.titleFontSize,
            statRowHeight: preset.statRowHeight,
            statRowFontSize: preset.statRowFontSize,
            statGapY: preset.statGapY,
            buttonHeight: preset.buttonHeight,
            buttonFontSize: preset.buttonFontSize,
            buttonGapX: preset.buttonGapX,
            compactLevel,
        };
        if (fits || level === OVERLAY_PRESETS.length - 1) {
            return layout;
        }
    }
    throw new Error('unreachable overlay preset');
}
/** 宠物图鉴弹层：碎片余额行 + 三只宠物行（单列 CSS Grid）+ 次要页脚。
 * 宠物行数与 utils/pets PET_CATALOG 的三只目录同源（本模块保持纯计算，
 * 不 import 目录）；高度不够时逐档压缩直至 dense（页脚隐藏），仍放不下
 * 则如实报 fits=false——按钮与行高永远不跌破最小可点区域。
 */
function computePetCollectionOverlay(viewport) {
    const normalized = normalizeInput({
        viewportWidth: viewport.viewportWidth,
        viewportHeight: viewport.viewportHeight,
        safeAreaTop: viewport.safeAreaTop,
        safeAreaBottom: viewport.safeAreaBottom,
    });
    for (let level = 0; level < OVERLAY_PRESETS.length; level += 1) {
        const preset = OVERLAY_PRESETS[level];
        const compactLevel = level;
        const geo = overlayGeometry(preset, normalized);
        const gridRows = PET_COLLECTION_GRID_ROWS;
        const gridColumns = 1;
        // 面板 2px 双侧 border 也占内容宽（与选关网格同口径），再逐项扣亚像素 ε。
        const itemWidth = round2(Math.max((geo.width - preset.padding * 2 - 4 - preset.itemGapX * (gridColumns - 1)) /
            gridColumns -
            LEVEL_GRID_SUBPIXEL_EPS_PX, exports.LAYOUT_LIMITS.MIN_TAPPABLE_PX));
        // 行高不跌破按钮高（按钮在行内垂直居中，热区完整落在行内）。
        const actionHeight = Math.max(preset.buttonHeight, exports.LAYOUT_LIMITS.MIN_TAPPABLE_PX);
        const rowHeight = round2(Math.max(preset.petRowHeight, actionHeight));
        const footerGap = preset.footerHeight > 0 ? preset.padding : 0;
        // 余额行 → 网格的分离间距复用 itemGapY，与选关网格头部口径一致。
        const height = round2(preset.padding * 2 +
            preset.headerHeight +
            preset.statRowHeight +
            preset.itemGapY +
            gridRows * rowHeight +
            (gridRows - 1) * preset.itemGapY +
            footerGap +
            preset.footerHeight);
        const fits = height <= geo.maxHeight + 0.01;
        const finalHeight = fits ? height : round2(Math.min(height, geo.maxHeight));
        const layout = {
            left: geo.left,
            top: round2(normalized.safeAreaTop +
                Math.max((geo.availableHeight - finalHeight) / 2, preset.marginY)),
            width: geo.width,
            height: finalHeight,
            marginX: preset.marginX,
            marginY: preset.marginY,
            padding: preset.padding,
            fits,
            headerHeight: preset.headerHeight,
            headerFontSize: preset.headerFontSize,
            closeTargetPx: Math.max(preset.headerHeight, exports.LAYOUT_LIMITS.MIN_TAPPABLE_PX),
            balanceHeight: preset.statRowHeight,
            balanceFontSize: preset.statRowFontSize,
            grid: {
                rows: gridRows,
                columns: gridColumns,
                itemWidth,
                itemHeight: rowHeight,
                gapX: preset.itemGapX,
                gapY: preset.itemGapY,
                itemFontSize: preset.itemFontSize,
                statusFontSize: preset.petStatusFontSize,
                imageSize: preset.petImageSize,
                actionWidth: preset.petActionWidth,
                buttonHeight: actionHeight,
                buttonFontSize: preset.buttonFontSize,
            },
            footerHeight: preset.footerHeight,
            footerFontSize: preset.footerFontSize,
            compactLevel,
        };
        if (fits || level === OVERLAY_PRESETS.length - 1) {
            return layout;
        }
    }
    throw new Error('unreachable overlay preset');
}
// ==================== 主入口 ====================
/**
 * 单屏主页面布局计算。逐档尝试舒适/紧凑/密集预设，取第一个完整放进
 * 可用高度的档位；三档都放不下时用密集档并如实报告 overflowY——
 * 卡片与按钮尺寸永远不跌破最小可点区域。
 */
function computeGameLayout(input) {
    const normalized = normalizeInput(input);
    let chosen;
    for (let level = 0; level < MAIN_PRESETS.length; level += 1) {
        const built = buildMainLayout(MAIN_PRESETS[level], level, normalized);
        if (built.fits) {
            chosen = built;
            break;
        }
        chosen = built;
    }
    const main = chosen;
    return {
        ...main,
        overlays: {
            levelSelect: computeLevelSelectOverlay(normalized),
            result: computeResultOverlay(normalized),
            petCollection: computePetCollectionOverlay(normalized),
        },
    };
}

},
"utils/pet-skills.js":function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolvePetSkill = exports.PET_SKILL_REGISTRY = exports.TUANYIZAI_SKILL = exports.DOUHAOWEI_SKILL = exports.PUTONG_SKILL = void 0;
exports.getPetSkill = getPetSkill;
exports.canUsePetSkill = canUsePetSkill;
exports.usePetSkill = usePetSkill;
const footprints_1 = require("./footprints");
const PET_SKILL_COST = 1;
function ownsActivePet(meta, petId) {
    return meta.activePetId === petId && meta.ownedPetIds.includes(petId);
}
function selectedAnchor(game) {
    if (game.selectedIds.length !== 1) {
        return null;
    }
    const anchor = game.cards.find((card) => card.id === game.selectedIds[0]);
    return anchor !== undefined && anchor.isFlipped && !anchor.isMatched
        ? anchor
        : null;
}
/** 三宠共用的硬守卫；具体效果不可构造时同样拒绝且不耗能。 */
function canUseSkill(meta, game, petId) {
    return (ownsActivePet(meta, petId) &&
        game.status === 'playing' &&
        game.selectedIds.length === 1 &&
        game.hintIds.length === 0 &&
        game.skillEffect === null &&
        !game.hintUsed &&
        Number.isInteger(game.resonanceEnergy) &&
        game.resonanceEnergy >= PET_SKILL_COST &&
        selectedAnchor(game) !== null);
}
function faceDownPartner(game, anchor) {
    return game.cards.find((card) => card.id !== anchor.id &&
        card.symbol === anchor.symbol &&
        !card.isMatched &&
        !card.isFlipped) ?? null;
}
function commitSkill(game, effect, hintIds, cards = game.cards) {
    return {
        ...game,
        cards,
        hintIds,
        skillEffect: effect,
        hintUsed: true,
        resonanceEnergy: game.resonanceEnergy - PET_SKILL_COST,
    };
}
function candidateEffect(game) {
    const anchor = selectedAnchor(game);
    if (anchor === null) {
        return null;
    }
    const partner = faceDownPartner(game, anchor);
    if (partner === null) {
        return null;
    }
    const hidden = game.cards.filter((card) => card.id !== anchor.id && !card.isMatched && !card.isFlipped);
    const candidates = hidden.slice(0, 4);
    if (!candidates.some((card) => card.id === partner.id)) {
        if (candidates.length === 4) {
            candidates[3] = partner;
        }
        else {
            candidates.push(partner);
        }
    }
    if (candidates.length < 2 || candidates.length > 4) {
        return null;
    }
    // 按棋盘顺序而非 partner 优先排序，避免用数组首位泄露答案。
    candidates.sort((left, right) => game.cards.indexOf(left) - game.cards.indexOf(right));
    return {
        petId: 'pu-tong',
        kind: 'candidates',
        anchorId: anchor.id,
        candidateIds: candidates.map((card) => card.id),
    };
}
function canUsePutong(meta, game) {
    return canUseSkill(meta, game, 'pu-tong') && candidateEffect(game) !== null;
}
exports.PUTONG_SKILL = {
    petId: 'pu-tong',
    cost: PET_SKILL_COST,
    canUse: canUsePutong,
    use(meta, game) {
        if (!canUsePutong(meta, game)) {
            return game;
        }
        const effect = candidateEffect(game);
        if (effect === null || effect.kind !== 'candidates') {
            return game;
        }
        return commitSkill(game, effect, [...effect.candidateIds]);
    },
};
const DIRECTION_PRESENTATION = {
    up: { label: '上方', arrow: '↑' },
    down: { label: '下方', arrow: '↓' },
    left: { label: '左方', arrow: '←' },
    right: { label: '右方', arrow: '→' },
    'up-left': { label: '左上方', arrow: '↖' },
    'up-right': { label: '右上方', arrow: '↗' },
    'down-left': { label: '左下方', arrow: '↙' },
    'down-right': { label: '右下方', arrow: '↘' },
};
function directionEffect(game) {
    const anchor = selectedAnchor(game);
    if (anchor === null || !Number.isInteger(game.columns) || game.columns <= 0) {
        return null;
    }
    // 保留生产原有同伴选择与八向语义；配对规则仍完全由 selectCard 负责。
    const partner = faceDownPartner(game, anchor);
    if (partner === null) {
        return null;
    }
    const level = (0, footprints_1.footprintLevelForBoard)(game.level, game.cards.length, game.columns);
    if (level === null) {
        return null;
    }
    const anchorIndex = game.cards.indexOf(anchor);
    const partnerIndex = game.cards.indexOf(partner);
    const rowDelta = Math.floor(partnerIndex / game.columns) - Math.floor(anchorIndex / game.columns);
    const columnDelta = (partnerIndex % game.columns) - (anchorIndex % game.columns);
    const direction = (0, footprints_1.directionFromDelta)(rowDelta, columnDelta);
    if (direction === null) {
        return null;
    }
    const presentation = DIRECTION_PRESENTATION[direction];
    // 在真实同伴计算处一次构建公开 VM 与宿主 truth；不在配对路径另建 decoy。
    const { vm, truth } = (0, footprints_1.buildFootprintVM)({
        level,
        seed: (0, footprints_1.footprintSeedForCards)(game.cards),
        selectedCard: anchor,
        direction,
        partnerCardId: partner.id,
        cards: game.cards,
    });
    return {
        petId: 'dou-hao-wei',
        kind: 'direction',
        anchorId: anchor.id,
        direction,
        directionLabel: presentation.label,
        arrow: presentation.arrow,
        rowDelta,
        columnDelta,
        footprintCount: Math.abs(rowDelta) + Math.abs(columnDelta),
        footprints: vm,
        footprintTruth: truth,
    };
}
function canUseDouhaowei(meta, game) {
    return canUseSkill(meta, game, 'dou-hao-wei') && directionEffect(game) !== null;
}
exports.DOUHAOWEI_SKILL = {
    petId: 'dou-hao-wei',
    cost: PET_SKILL_COST,
    canUse: canUseDouhaowei,
    use(meta, game) {
        // use 只构建一次效果；canUseDouhaowei 的独立查询不影响此提交路径。
        if (!canUseSkill(meta, game, 'dou-hao-wei')) {
            return game;
        }
        const effect = directionEffect(game);
        if (effect === null || effect.kind !== 'direction') {
            return game;
        }
        // 只标记首卡为提示锚点，不翻牌，也不把 partner id 放入展示 id。
        return commitSkill(game, effect, [effect.anchorId]);
    },
};
function revealEffect(game) {
    const anchor = selectedAnchor(game);
    if (anchor === null) {
        return null;
    }
    const partner = faceDownPartner(game, anchor);
    if (partner === null) {
        return null;
    }
    return {
        petId: 'tuan-yi-zai',
        kind: 'reveal',
        anchorId: anchor.id,
        partnerId: partner.id,
        revealedIds: [anchor.id, partner.id],
        // 首卡本来就被选中翻开，只有 partner 是本次技能临时翻开。
        temporaryFlipIds: [partner.id],
    };
}
function canUseTuanyizai(meta, game) {
    return canUseSkill(meta, game, 'tuan-yi-zai') && revealEffect(game) !== null;
}
exports.TUANYIZAI_SKILL = {
    petId: 'tuan-yi-zai',
    cost: PET_SKILL_COST,
    canUse: canUseTuanyizai,
    use(meta, game) {
        if (!canUseTuanyizai(meta, game)) {
            return game;
        }
        const effect = revealEffect(game);
        if (effect === null || effect.kind !== 'reveal') {
            return game;
        }
        const cards = game.cards.map((card) => effect.temporaryFlipIds.includes(card.id)
            ? { ...card, isFlipped: true }
            : card);
        return commitSkill(game, effect, [...effect.revealedIds], cards);
    },
};
/** 三宠注册表是唯一分派入口；没有通用提示回退。 */
exports.PET_SKILL_REGISTRY = {
    'pu-tong': exports.PUTONG_SKILL,
    'dou-hao-wei': exports.DOUHAOWEI_SKILL,
    'tuan-yi-zai': exports.TUANYIZAI_SKILL,
};
function getPetSkill(petId) {
    switch (petId) {
        case 'pu-tong':
            return exports.PUTONG_SKILL;
        case 'dou-hao-wei':
            return exports.DOUHAOWEI_SKILL;
        case 'tuan-yi-zai':
            return exports.TUANYIZAI_SKILL;
        default:
            return null;
    }
}
function canUsePetSkill(meta, game) {
    const skill = getPetSkill(meta.activePetId);
    return skill === null ? false : skill.canUse(meta, game);
}
/** 无宠物、未拥有、未携带或任一统一/效果守卫不满足时均原样返回 game。 */
function usePetSkill(meta, game) {
    const skill = getPetSkill(meta.activePetId);
    return skill === null ? game : skill.use(meta, game);
}
var game_1 = require("./game");
Object.defineProperty(exports, "resolvePetSkill", { enumerable: true, get: function () { return game_1.resolvePetSkill; } });

},
"utils/pets.js":function(require,module,exports){
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PET_CATALOG = exports.BEST_SCORE_REWARD_FRAGMENTS = exports.PET_META_VERSION = exports.PET_META_STORAGE_KEY = void 0;
exports.createPetMeta = createPetMeta;
exports.getPetDefinition = getPetDefinition;
exports.isPetId = isPetId;
exports.parsePetMeta = parsePetMeta;
exports.serializePetMeta = serializePetMeta;
exports.redeemPet = redeemPet;
exports.equipPet = equipPet;
exports.applyLevelReward = applyLevelReward;
const challenge_1 = require("./challenge");
exports.PET_META_STORAGE_KEY = 'memory-match:petMeta:v1';
exports.PET_META_VERSION = 1;
exports.BEST_SCORE_REWARD_FRAGMENTS = 10;
exports.PET_CATALOG = [
    {
        id: 'pu-tong',
        name: '蒲瞳',
        availability: 'redeemable',
        fragmentCost: 40,
        requiredCompletedLevel: 1,
    },
    {
        id: 'dou-hao-wei',
        name: '逗号尾',
        availability: 'redeemable',
        fragmentCost: 110,
        requiredCompletedLevel: 3,
    },
    {
        id: 'tuan-yi-zai',
        name: '团翼仔',
        availability: 'redeemable',
        fragmentCost: 240,
        requiredCompletedLevel: 6,
    },
];
function createPetMeta() {
    return {
        version: exports.PET_META_VERSION,
        fragments: 0,
        ownedPetIds: [],
        activePetId: null,
        firstClearClaimedLevels: [],
        rewardBestScores: {},
    };
}
function getPetDefinition(value) {
    return exports.PET_CATALOG.find((pet) => pet.id === value) ?? null;
}
function isPetId(value) {
    return getPetDefinition(value) !== null;
}
function toPlainObject(value) {
    let unwrapped = value;
    if (typeof unwrapped === 'string') {
        try {
            unwrapped = JSON.parse(unwrapped);
        }
        catch {
            return null;
        }
    }
    if (typeof unwrapped !== 'object' || unwrapped === null || Array.isArray(unwrapped)) {
        return null;
    }
    return unwrapped;
}
function isValidFragments(value) {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
function sanitizeOwnedPetIds(value) {
    if (!Array.isArray(value)) {
        return [];
    }
    const owned = new Set(value.filter((id) => {
        const definition = getPetDefinition(id);
        // 未知 id 与非 redeemable 宠物的伪造拥有记录一律清洗掉。
        return definition?.availability === 'redeemable';
    }));
    return exports.PET_CATALOG.filter((pet) => owned.has(pet.id)).map((pet) => pet.id);
}
function sanitizeClaimedLevels(value) {
    if (!Array.isArray(value)) {
        return [];
    }
    const claimed = new Set(value.filter(challenge_1.isLevelId));
    return Array.from(claimed).sort((left, right) => left - right);
}
function sanitizeRewardBestScores(value) {
    const record = toPlainObject(value);
    if (record === null) {
        return {};
    }
    const result = {};
    for (const [key, score] of Object.entries(record)) {
        const level = Number(key);
        if ((0, challenge_1.isLevelId)(level) && (0, challenge_1.isValidLevelScore)(score)) {
            result[level] = score;
        }
    }
    return result;
}
/**
 * 安全读取 v1：坏 JSON/非对象/显式其他版本回新档；缺字段逐字段回默认值。
 * 合法字段会被保留，未知宠物、非 redeemable 伪造拥有记录、非法关卡/成绩逐项丢弃；
 * activePetId 未拥有时归 null。不会修改输入对象。
 */
function parsePetMeta(value) {
    const record = toPlainObject(value);
    if (record === null || (record.version !== undefined && record.version !== exports.PET_META_VERSION)) {
        return createPetMeta();
    }
    const ownedPetIds = sanitizeOwnedPetIds(record.ownedPetIds);
    const requestedActive = isPetId(record.activePetId) ? record.activePetId : null;
    const activePetId = requestedActive !== null && ownedPetIds.includes(requestedActive)
        ? requestedActive
        : null;
    return {
        version: exports.PET_META_VERSION,
        fragments: isValidFragments(record.fragments) ? record.fragments : 0,
        ownedPetIds,
        activePetId,
        firstClearClaimedLevels: sanitizeClaimedLevels(record.firstClearClaimedLevels),
        rewardBestScores: sanitizeRewardBestScores(record.rewardBestScores),
    };
}
/** 只序列化经过完整 v1 清洗的六个字段，额外/损坏字段不会落盘。 */
function serializePetMeta(value) {
    return JSON.stringify(parsePetMeta(value));
}
function redemptionResult(ok, meta, reason) {
    return { ok, meta, reason };
}
/**
 * 原子兑换：任一项不满足都返回原 meta；成功的一次返回中同时扣款、拥有并携带。
 * 已拥有时幂等成功，不再次检查余额或扣款。
 */
function redeemPet(meta, petId, unlockedLevel) {
    const definition = getPetDefinition(petId);
    if (definition === null) {
        return redemptionResult(false, meta, 'unknown-pet');
    }
    if (definition.availability === 'future') {
        return redemptionResult(false, meta, 'future-pet');
    }
    if (meta.ownedPetIds.includes(definition.id)) {
        return redemptionResult(true, meta, 'already-owned');
    }
    if (!(0, challenge_1.isLevelId)(unlockedLevel) ||
        unlockedLevel <= definition.requiredCompletedLevel) {
        return redemptionResult(false, meta, 'prerequisite-not-met');
    }
    if (meta.fragments < definition.fragmentCost) {
        return redemptionResult(false, meta, 'insufficient-fragments');
    }
    return redemptionResult(true, {
        ...meta,
        fragments: meta.fragments - definition.fragmentCost,
        ownedPetIds: [...meta.ownedPetIds, definition.id],
        activePetId: definition.id,
    }, 'redeemed');
}
/** 仅可携带当前可兑换且已拥有的宠物；非法/未拥有/future 请求原样返回。 */
function equipPet(meta, petId) {
    const definition = getPetDefinition(petId);
    if (definition === null ||
        definition.availability !== 'redeemable' ||
        !meta.ownedPetIds.includes(definition.id) ||
        meta.activePetId === definition.id) {
        return meta;
    }
    return { ...meta, activePetId: definition.id };
}
function noReward(meta) {
    return {
        meta,
        awardedFragments: 0,
        firstClear: false,
        bestScoreRewarded: false,
    };
}
function addFragments(balance, amount) {
    // 安全整数上界饱和，防止极端损坏档在领奖后产生不安全数值。
    return Math.min(Number.MAX_SAFE_INTEGER, balance + amount);
}
function withReward(meta, level, finalScore, awardedFragments, firstClear) {
    const firstClearClaimedLevels = firstClear
        ? [...meta.firstClearClaimedLevels, level].sort((left, right) => left - right)
        : meta.firstClearClaimedLevels;
    return {
        meta: {
            ...meta,
            fragments: addFragments(meta.fragments, awardedFragments),
            firstClearClaimedLevels,
            rewardBestScores: { ...meta.rewardBestScores, [level]: finalScore },
        },
        awardedFragments,
        firstClear,
        bestScoreRewarded: !firstClear && awardedFragments > 0,
    };
}
/**
 * 关卡碎片结算：
 * - 首胜只发 40 + 10×(level-1)，同时记录奖励最佳基准，不叠加首次最佳 +10；
 * - 非首胜仅在 finalScore 同时严格大于 previousBest 与奖励最佳时发 +10；
 * - 奖励最佳在发奖时同步抬高，因此 onShow/重复结算使用旧 previousBest 也不会重发；
 * - 失败、非法关卡/成绩/previousBest 均返回原 meta。
 */
function applyLevelReward(meta, input) {
    const { won, level, finalScore, previousBest } = input;
    if (won !== true ||
        !(0, challenge_1.isLevelId)(level) ||
        !(0, challenge_1.isValidLevelScore)(finalScore) ||
        (previousBest !== null && previousBest !== undefined && !(0, challenge_1.isValidLevelScore)(previousBest))) {
        return noReward(meta);
    }
    if (!meta.firstClearClaimedLevels.includes(level)) {
        return withReward(meta, level, finalScore, 40 + 10 * (level - 1), true);
    }
    const recordedBest = meta.rewardBestScores[level];
    if (!(0, challenge_1.isValidLevelScore)(recordedBest)) {
        // 修复“已领首通但缺最佳”的不一致档：只补基准，绝不补发首通或 +10。
        const baseline = Math.max(finalScore, previousBest ?? 0);
        return {
            meta: {
                ...meta,
                rewardBestScores: { ...meta.rewardBestScores, [level]: baseline },
            },
            awardedFragments: 0,
            firstClear: false,
            bestScoreRewarded: false,
        };
    }
    const exceedsPreviousBest = previousBest !== null && previousBest !== undefined && finalScore > previousBest;
    if (!exceedsPreviousBest || finalScore <= recordedBest) {
        return noReward(meta);
    }
    return withReward(meta, level, finalScore, exports.BEST_SCORE_REWARD_FRAGMENTS, false);
}

}},cache={};
function normalize(id){var out=[];id.split('/').forEach(function(part){if(!part||part==='.')return;if(part==='..')out.pop();else out.push(part);});return out.join('/');}
function resolve(from,request){if(request.charAt(0)!=='.')throw new Error('external module forbidden: '+request);var id=normalize(from.split('/').slice(0,-1).join('/')+'/'+request);if(!/\.js$/.test(id))id+='.js';return id;}
function load(id){if(cache[id])return cache[id].exports;var definition=definitions[id];if(!definition)throw new Error('missing compiled module: '+id);var module={exports:{}};cache[id]=module;definition(function(request){return load(resolve(id,request));},module,module.exports);return module.exports;}
window.CanvasLabProduction={game:load('utils/game.js'),challenge:load('utils/challenge.js'),pets:load('utils/pets.js'),petSkills:load('utils/pet-skills.js'),audio:load('utils/audio.js'),mobileLayout:load('utils/mobile-layout.js'),viewModels:load('components/shared/view-models.js'),skillPresentation:load('components/shared/skill-presentation.js'),sceneFrame:load('components/canvas-stage/scene-frame.js'),renderer:load('components/canvas-stage/renderer.js'),skillRenderer:load('components/canvas-stage/skill-renderer.js'),putongRenderer:load('components/canvas-stage/putong-renderer.js'),directionRenderer:load('components/canvas-stage/direction-renderer.js'),manifest:load('assets/manifest.js'),audioManifest:load('assets/audio/manifest.js')};
})();
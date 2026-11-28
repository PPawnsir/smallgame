// 三宠棋盘提示联动预览（design/canvas-lab · LAB ONLY）。
//
// 「演出细节 → 棋盘提示」大预览升级：同一面板内三宠可切换，画面同时包含宠物
// 本体（真实 PetRig 部件）与棋盘（真实 SceneFrame + SkillRenderer 技能层）。
// 本模块只做三件事，不复制第二套效果：
// 1. 显式 LAB fixture：用真实 runtime 函数链（createGameForLevel / endPreview /
//    selectCard / usePetSkill）构造三宠各自的 GameState 与技能 effect 快照——
//    candidateIds / direction / footprintCount / revealedIds 全部来自真实规则
//    产物，不手抄、不推导答案，也不引入真假足迹机制；
// 2. LabClock：lab 侧时间轴（casting → active → resolve → 循环），管理播放/
//    暂停、0.25/0.5/1×倍速、逐帧 +16ms、时间拖动与 reducedMotion 静态终态；
//    舞台模式（big 默认大舞台 / fit 适应窗口）只切换 CSS 尺寸，不改帧内容；
// 3. 逐帧构建 SceneFrame 并交给真实编译 SkillRenderer/SceneFrame/PetRig 经
//    BrowserStageHost 绘制；渲染器只读 effect，本模块不改 GameState、不改
//    技能规则。
//
// RAF 纪律：预览自持唯一 RAF（LabClock 步进）；离开 hints 域 / 离开演出细节
// Tab / 页面隐藏时 suspend() 取消 RAF 并停宿主，返回时对表恢复；切宠立即作废
// 旧 epoch 并重建帧。本模块不创建任何 Audio 实例。

import { BrowserStageHost } from './browser-stage-host.mjs';
import { createDirectionLabSession, FOOTPRINT_STYLE_KEY } from './direction-lab.mjs';

export const CANVAS_LAB_CHOREOGRAPHY_VERSION = '1.1.0';
export const CANVAS_LAB_CHOREOGRAPHY_PETS = Object.freeze([
  Object.freeze({ id: 'pu-tong', name: '蒲瞳', kind: 'candidates', label: '候选藤蔓扫描', level: 2 }),
  Object.freeze({ id: 'dou-hao-wei', name: '逗号尾', kind: 'direction', label: '方向罗盘脚印', level: 6 }),
  Object.freeze({ id: 'tuan-yi-zai', name: '团翼仔', kind: 'reveal', label: '双翼精准照亮', level: 6 }),
]);

// ==================== 真假足迹共享覆盖层（direction-lab VM · LAB ONLY） ====================
// 大预览与关卡 Lab 原型共用：净化 effect（抹去能定位同伴的几何，生产渲染器/卡片
// 几何演出据此提前返回，真假路径全部由 lab 覆盖层统一绘制）、overlay payload
// （纯数据）、画布 painter（罗盘蓄力 + 真假路径逐格脚印 + 追踪/排除标记 +
// 演完揭示 + 逗号尾沿选中足迹的尾迹回应）与命中测试。样式镜像生产
// direction-renderer 的脚印/罗盘画法（单一 styleKey，真假外观一致）；
// 本层不 import 也不修改生产渲染代码。

export const DIRECTION_LAB_OVERLAY_VERSION = '1.0.0';
/** 净化帧内 effect 的锚点哨兵：不在任何真实棋盘上，生产渲染链据此跳过定向绘制。 */
export const DIRECTION_LAB_ANCHOR_SENTINEL = 'direction-lab-sanitized-anchor';

/** LAB 镜像的八向罗盘几何（与生产 DIRECTION_GEOMETRY 同表；只读常量复制）。 */
const LAB_DIRECTION_GEOMETRY = Object.freeze({
  up: Object.freeze({ x: 0, y: -1, angle: -Math.PI / 2 }),
  down: Object.freeze({ x: 0, y: 1, angle: Math.PI / 2 }),
  left: Object.freeze({ x: -1, y: 0, angle: Math.PI }),
  right: Object.freeze({ x: 1, y: 0, angle: 0 }),
  'up-left': Object.freeze({ x: -Math.SQRT1_2, y: -Math.SQRT1_2, angle: -Math.PI * 0.75 }),
  'up-right': Object.freeze({ x: Math.SQRT1_2, y: -Math.SQRT1_2, angle: -Math.PI / 4 }),
  'down-left': Object.freeze({ x: -Math.SQRT1_2, y: Math.SQRT1_2, angle: Math.PI * 0.75 }),
  'down-right': Object.freeze({ x: Math.SQRT1_2, y: Math.SQRT1_2, angle: Math.PI / 4 }),
});

/**
 * 净化真实 direction effect 的帧内视图：kind/direction/directionLabel/arrow/
 * footprintCount（公开提示）保留；anchorId 换哨兵、rowDelta/columnDelta 归零，
 * 使生产 renderDirectionSkill 与 sceneCardPerformanceAt 都提前返回（不画单一路
 * 径脚印、不倾斜目标卡）——真假可分辨信息全部由 lab 覆盖层按 VM 统一绘制。
 * 返回冻结克隆；真实 GameState.skillEffect 原对象不动。
 */
export function sanitizeDirectionEffectForLab(effect) {
  if (effect === null || typeof effect !== 'object' || effect.kind !== 'direction') {
    throw new TypeError('sanitizeDirectionEffectForLab 需要真实 direction effect');
  }
  return Object.freeze({
    ...effect,
    anchorId: DIRECTION_LAB_ANCHOR_SENTINEL,
    rowDelta: 0,
    columnDelta: 0,
  });
}

/** 落地脚印数（镜像生产公式）：reduced/终态全落地，否则按进度逐格落下。 */
export function footprintLandedCount(footprintCount, progress, reduced) {
  if (reduced === true) return footprintCount;
  return Math.min(footprintCount, Math.floor(Math.max(0, Math.min(1, progress)) * (footprintCount + 0.5)));
}

/**
 * 真假足迹 overlay payload（纯数据、冻结）：大预览与关卡原型逐帧构建后挂到
 * frame.directionLab，由 painter 绘制。揭示前 truePathStableId 恒 null。
 * phase：'casting'（罗盘蓄力，零脚印）/ 'performing'（真假路径逐格展开）/
 * 'revealed'（演完揭示：真路径高亮、假路径压暗、全部落地）。
 */
export function buildDirectionLabOverlayPayload(options) {
  const session = options.session;
  if (session === null || typeof session !== 'object' || typeof session.getState !== 'function') {
    throw new TypeError('buildDirectionLabOverlayPayload requires a direction-lab session');
  }
  const sessionState = session.getState();
  const vm = session.getVM();
  const revealed = sessionState.revealed === true;
  const reduced = sessionState.reducedMotion === true;
  const phase = revealed || sessionState.phase === 'complete'
    ? 'revealed' : (options.phase === 'casting' ? 'casting' : 'performing');
  const progress = Math.max(0, Math.min(1, Number(options.progress) || 0));
  const chargeProgress = Math.max(0, Math.min(1, Number(options.chargeProgress) || 0));
  const stateByPath = new Map(sessionState.paths.map((entry) => [entry.stableId, entry]));
  const trackedPath = sessionState.paths.find((entry) => entry.tracked) ?? null;
  const paths = vm.paths.map((path) => {
    const state = stateByPath.get(path.stableId);
    const landed = phase === 'revealed' || reduced
      ? path.footprintCount
      : phase === 'casting' ? 0 : footprintLandedCount(path.footprintCount, progress, reduced);
    return Object.freeze({
      stableId: path.stableId,
      orderIndex: path.orderIndex,
      tracked: state?.tracked === true,
      excluded: state?.excluded === true,
      footprintCount: path.footprintCount,
      landed,
      styleKey: path.styleKey,
      endpointCardId: path.endpointCardId,
      endpointCell: Object.freeze({ ...path.endpointCell }),
      cells: path.cells.map((cell) => Object.freeze({ ...cell })),
    });
  });
  // 逗号尾尾迹回应：沿「选中（tracked）」足迹前进的回应头位置（格序，0=锚点）。
  let response = null;
  if (trackedPath !== null) {
    const path = paths.find((entry) => entry.stableId === trackedPath.stableId);
    response = Object.freeze({
      stableId: trackedPath.stableId,
      headIndex: Math.max(0, Math.min(path.footprintCount, path.landed)),
    });
  }
  return Object.freeze({
    schema: 'memory-match.canvas-lab.direction-lab.overlay.v1',
    version: DIRECTION_LAB_OVERLAY_VERSION,
    labOnly: true,
    styleKey: FOOTPRINT_STYLE_KEY,
    phase,
    progress,
    chargeProgress,
    revealed,
    reducedMotion: reduced,
    // 揭示前绝不暴露真路径 id；揭示后仅暴露稳定 id（UI 呈现真路径高亮）。
    truePathStableId: revealed ? sessionState.truePathStableId : null,
    direction: vm.direction,
    directionLabel: vm.directionLabel,
    arrow: vm.arrow,
    anchorCardId: vm.anchorCardId,
    announcedFootprintCount: Number.isInteger(options.announcedFootprintCount)
      ? options.announcedFootprintCount : null,
    pathCount: Object.freeze({ total: paths.length, ...vm.pathCount, shortfall: vm.pathCount.shortfall }),
    paths,
    response,
  });
}

function finitePositive(value, fallback) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * 真假足迹画布 painter：frame.directionLab → 2D 绘制/命中。cardRectAt 为真实编译
 * scene-frame 的同名函数（注入，避免本层 import 生产模块）；脚印/罗盘画法镜像
 * 生产 direction-renderer（pad+三趾、蓄力弧、箭头三角），真假路径共用同一样式。
 * 命中只对 performing 相位已落地脚印格生效：点中→返回 stableId（并列取头距最近、
 * 再取 orderIndex 最小，确定性）；未点中→null（调用方回落常规卡命中）。
 */
export function createDirectionLabOverlayPainter(cardRectAt) {
  if (typeof cardRectAt !== 'function') {
    throw new TypeError('createDirectionLabOverlayPainter requires scene-frame cardRectAt');
  }
  function cellRect(frame, cell) {
    const columns = frame.board?.columns;
    if (!Number.isInteger(cell?.row) || !Number.isInteger(cell?.col) || !Number.isInteger(columns)) {
      return null;
    }
    return cardRectAt(frame.layout, cell.row * columns + cell.col) ?? null;
  }
  function cellCenter(frame, cell) {
    const rect = cellRect(frame, cell);
    return rect === null ? null : { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, rect };
  }
  function drawPaw(context, x, y, angle, alpha, fill) {
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    context.globalAlpha = alpha;
    context.fillStyle = fill;
    context.beginPath(); context.arc(0, 2, 4.5, 0, Math.PI * 2); context.fill();
    for (const toe of [-3, 0, 3]) {
      context.beginPath(); context.arc(toe, -5, 1.6, 0, Math.PI * 2); context.fill();
    }
    context.restore();
  }
  function paint(frame, context) {
    const overlay = frame.directionLab;
    if (overlay === null || overlay === undefined || frame.board === null) return;
    const geometry = LAB_DIRECTION_GEOMETRY[overlay.direction];
    if (geometry === undefined) return;
    context.save();
    context.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    // 罗盘：宠物安全区中心蓄力定向（镜像生产第二分支画法）。
    const pet = frame.petRig?.destRect ?? {
      x: frame.layout.companion.left, y: frame.layout.safeAreaTop + frame.layout.companion.top,
      width: frame.layout.companion.width, height: frame.layout.companion.height,
    };
    const compassX = pet.x + pet.width / 2;
    const compassY = pet.y + pet.height / 2;
    const pulse = overlay.reducedMotion ? 0.95 : 0.75 + Math.sin((frame.timestamp ?? 0) / 180) * 0.15;
    context.globalAlpha = pulse;
    context.strokeStyle = '#d8cb83';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(compassX, compassY, Math.min(25, pet.width * 0.24), -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * Math.max(0.15, overlay.chargeProgress));
    context.stroke();
    context.save();
    context.translate(compassX, compassY);
    context.rotate(geometry.angle);
    context.globalAlpha = 0.95;
    context.fillStyle = '#fff4cf';
    context.beginPath();
    context.moveTo(18, 0); context.lineTo(5, -6); context.lineTo(5, 6); context.lineTo(18, 0); context.fill();
    context.restore();
    context.globalAlpha = 0.95;
    context.fillStyle = '#fff4cf';
    context.font = '15px sans-serif';
    context.fillText(overlay.arrow, compassX, compassY);
    context.font = '11px sans-serif';
    context.fillStyle = '#edf5ed';
    context.fillText(
      `${overlay.directionLabel} · ${overlay.announcedFootprintCount ?? '?'}步`,
      compassX, compassY + pet.height * 0.38,
    );
    // 真假路径：逐格脚印（样式镜像生产；揭示前真假同款，揭示后真路径高亮/假路径压暗）。
    for (const path of overlay.paths) {
      const verified = overlay.revealed && path.stableId === overlay.truePathStableId;
      const dimmed = overlay.revealed && !verified;
      const baseAlpha = dimmed ? 0.35 : 0.9;
      for (let pawIndex = 1; pawIndex <= path.landed; pawIndex += 1) {
        const current = cellCenter(frame, path.cells[pawIndex]);
        const previous = cellCenter(frame, path.cells[pawIndex - 1]);
        if (current === null || previous === null) continue;
        const angle = Math.atan2(current.y - previous.y, current.x - previous.x) + Math.PI / 2;
        drawPaw(context, current.x, current.y, angle, baseAlpha, verified ? '#a8e6a1' : '#f1d38a');
      }
      if (verified) {
        const endpoint = cellCenter(frame, path.endpointCell);
        if (endpoint !== null) {
          context.globalAlpha = 0.9;
          context.strokeStyle = '#7ed957';
          context.lineWidth = 2;
          context.beginPath();
          context.arc(endpoint.x, endpoint.y - endpoint.rect.height * 0.39, 7, 0, Math.PI * 2);
          context.stroke();
          context.fillStyle = '#7ed957';
          context.font = '12px sans-serif';
          context.fillText('✓', endpoint.x, endpoint.y - endpoint.rect.height * 0.39);
        }
      }
      // 追踪/排除标记画在路径头格（揭示后仍在终点上方可辨）。
      const headIndex = Math.min(path.landed, path.footprintCount);
      const headCell = headIndex >= 1 ? path.cells[headIndex] : path.endpointCell;
      const head = cellCenter(frame, headCell);
      if (head !== null && path.tracked) {
        context.globalAlpha = 0.9;
        context.strokeStyle = '#fff4cf';
        context.lineWidth = 2;
        context.beginPath();
        context.arc(head.x, head.y, 9, 0, Math.PI * 2);
        context.stroke();
      }
      if (head !== null && path.excluded) {
        context.globalAlpha = 0.9;
        context.strokeStyle = '#e8927c';
        context.lineWidth = 2;
        context.beginPath();
        context.moveTo(head.x - 6, head.y - 6); context.lineTo(head.x + 6, head.y + 6);
        context.moveTo(head.x + 6, head.y - 6); context.lineTo(head.x - 6, head.y + 6);
        context.stroke();
      }
    }
    // 逗号尾尾迹回应：沿选中足迹前进的暖色回应头 + 渐隐尾。
    if (overlay.response !== null) {
      const path = overlay.paths.find((entry) => entry.stableId === overlay.response.stableId);
      if (path !== undefined) {
        for (let offset = 0; offset <= 3; offset += 1) {
          const index = overlay.response.headIndex - offset;
          if (index < 1) break;
          const point = cellCenter(frame, path.cells[index]);
          if (point === null) continue;
          context.globalAlpha = [0.95, 0.5, 0.3, 0.15][offset];
          context.fillStyle = '#ffd98c';
          context.beginPath();
          context.arc(point.x, point.y, offset === 0 ? 4 : 3, 0, Math.PI * 2);
          context.fill();
        }
      }
    }
    context.globalAlpha = 1;
    context.restore();
  }
  function hitPath(point, frame) {
    const overlay = frame?.directionLab;
    if (!point || !overlay || overlay.phase !== 'performing' || !Array.isArray(overlay.paths)) {
      return null;
    }
    let best = null;
    for (const path of overlay.paths) {
      const headIndex = Math.min(path.landed, path.footprintCount);
      const headCell = headIndex >= 1 ? path.cells[headIndex] : path.endpointCell;
      const head = cellCenter(frame, headCell);
      for (let pawIndex = 1; pawIndex <= path.landed; pawIndex += 1) {
        const rect = cellRect(frame, path.cells[pawIndex]);
        if (rect === null) continue;
        if (point.x < rect.x || point.x > rect.x + rect.width
          || point.y < rect.y || point.y > rect.y + rect.height) continue;
        const distance = head === null ? Number.POSITIVE_INFINITY
          : Math.hypot(point.x - head.x, point.y - head.y);
        if (best === null || distance < best.distance
          || (distance === best.distance && path.orderIndex < best.path.orderIndex)) {
          best = { distance, path };
        }
        break;
      }
    }
    return best === null ? null : best.path.stableId;
  }
  return Object.freeze({ paint, hitPath });
}


function randomFor(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

/** 实验夹具元数据：真实 applyLevelReward/redeemPet 全三宠解锁（非自然解锁宣称）。 */
function ownedPetMeta(runtime) {
  let meta = runtime.pets.createPetMeta();
  for (let level = 1; level <= 10; level += 1) {
    meta = runtime.pets.applyLevelReward(meta, {
      won: true, level, finalScore: 500 + level, previousBest: null,
    }).meta;
  }
  for (const pet of runtime.pets.PET_CATALOG) {
    const redeemed = runtime.pets.redeemPet(meta, pet.id, 10);
    if (redeemed.ok) meta = redeemed.meta;
  }
  return meta;
}

function effectScore(effect, playing, columns) {
  if (effect.kind === 'candidates') return effect.candidateIds.length;
  if (effect.kind === 'direction') return effect.footprintCount;
  const first = playing.cards.findIndex((card) => card.id === effect.revealedIds[0]);
  const second = playing.cards.findIndex((card) => card.id === effect.revealedIds[1]);
  const rowDelta = Math.abs(Math.floor(first / columns) - Math.floor(second / columns));
  return 6 - rowDelta; // 同行双卡的弧线/浮起更可读。
}

/**
 * 显式 LAB fixture：每宠一条真实函数链产物（GameState + effect 快照 + 布局）。
 * 不读取也不修改当前对局；canUse/usePetSkill 全部走真实守卫与真实规则。
 */
export function buildChoreographyFixtures(options = {}) {
  const runtime = options.runtime;
  if (runtime === null || typeof runtime !== 'object') {
    throw new TypeError('buildChoreographyFixtures requires the real runtime');
  }
  const baseMeta = ownedPetMeta(runtime);
  const seed = Number.isInteger(options.seed) ? options.seed : 20261121;
  const fixtures = new Map();
  for (const definition of CANVAS_LAB_CHOREOGRAPHY_PETS) {
    const config = runtime.challenge.requireLevelConfig(definition.level);
    const dealt = runtime.game.createGameForLevel(config, randomFor(seed + definition.level * 17));
    const playing = runtime.game.endPreview(dealt);
    const equipped = runtime.pets.equipPet(baseMeta, definition.id);
    let best = null;
    for (const anchor of playing.cards) {
      const selected = runtime.game.selectCard(playing, anchor.id);
      if (!runtime.petSkills.canUsePetSkill(equipped, selected)) continue;
      const used = runtime.petSkills.usePetSkill(equipped, selected);
      const effect = used.skillEffect;
      if (effect === null || effect.kind !== definition.kind) continue;
      const score = effectScore(effect, playing, playing.columns);
      if (best === null || score > best.score) best = { score, effect, game: used };
    }
    if (best === null) {
      throw new Error(`LAB fixture 构造失败：${definition.id} 没有可用技能目标`);
    }
    fixtures.set(definition.id, {
      petId: definition.id,
      name: definition.name,
      kind: definition.kind,
      label: definition.label,
      level: config.level,
      config,
      layout: runtime.mobileLayout.computeGameLayout({
        viewportWidth: 390,
        viewportHeight: 844,
        safeAreaTop: 47,
        rows: config.rows,
        columns: config.columns,
        fillAvailableHeight: true,
      }),
      meta: equipped,
      game: best.game,
      effect: best.effect,
    });
  }
  return fixtures;
}

/** 相位窗口缺省：真实 skillPresentation（260/940）+ motion resolve 时长。 */
function defaultPhaseWindows(runtime, motion) {
  const windows = {};
  try {
    const petId = runtime?.pets?.PET_CATALOG?.[0]?.id ?? 'pu-tong';
    const presentation = runtime.skillPresentation.getSkillPresentation(petId, 'casting');
    if (Number.isFinite(presentation.castingDurationMs) && presentation.castingDurationMs > 0) {
      windows.casting = presentation.castingDurationMs;
    }
    if (Number.isFinite(presentation.resolveAfterMs)
      && presentation.resolveAfterMs > (windows.casting ?? 0)) {
      windows.active = presentation.resolveAfterMs - windows.casting;
    }
  } catch {
    // 真实 presentation 不可读时保持缺省 260/940。
  }
  const resolveMs = motion?.PHASES?.resolve?.durationMs;
  if (Number.isFinite(resolveMs) && resolveMs > 0) windows.resolve = resolveMs;
  return windows;
}

/** 三宠棋盘提示联动大预览：LabClock + 显式 fixture + 真实渲染链。 */
export function createChoreographyPreview(options = {}) {
  const doc = options.document ?? (typeof document === 'undefined' ? null : document);
  const win = options.window ?? (typeof window === 'undefined' ? {} : window);
  const runtime = options.runtime;
  if (doc === null || typeof doc.getElementById !== 'function') {
    throw new TypeError('createChoreographyPreview requires a document with getElementById');
  }
  if (runtime === null || typeof runtime !== 'object' || typeof runtime.game !== 'object') {
    throw new TypeError('createChoreographyPreview requires the real compiled runtime');
  }
  const canvas = options.canvas ?? doc.getElementById('hint-chore-canvas');
  if (canvas === null || canvas === undefined || typeof canvas.getContext !== 'function') {
    throw new TypeError('createChoreographyPreview requires the #hint-chore-canvas canvas element');
  }
  const mount = options.mount ?? doc.getElementById('hint-choreography');
  const images = options.images ?? {};
  const now = options.now ?? (() => Date.now());
  const requestFrame = options.requestFrame
    ?? ((callback) => (typeof win.requestAnimationFrame === 'function'
      ? win.requestAnimationFrame(callback) : null));
  const cancelFrame = options.cancelFrame
    ?? ((id) => { if (typeof win.cancelAnimationFrame === 'function') win.cancelAnimationFrame(id); });
  const fixtures = options.fixtures ?? buildChoreographyFixtures({
    runtime, seed: options.seed,
  });
  // 真假足迹确定性种子：与 fixture 同源（缺省 20261121），双跑逐位一致。
  const seed = Number.isInteger(options.seed) ? options.seed : 20261121;
  const petRigAssets = options.petRigAssets ?? null;
  const petRigDriverFactory = options.createPetRigDriver ?? null;
  const decoratePetRig = typeof options.decoratePetRig === 'function'
    ? options.decoratePetRig : null;
  const phaseWindows = options.phaseWindows
    ?? defaultPhaseWindows(runtime, petRigAssets?.motion ?? null);
  const windows = {
    casting: finitePositive(phaseWindows.casting, 260),
    active: finitePositive(phaseWindows.active, 940),
    resolve: finitePositive(phaseWindows.resolve, 900),
  };
  const totalDurationMs = windows.casting + windows.active + windows.resolve;
  const dpr = finitePositive(options.dpr, 2);
  const onState = typeof options.onState === 'function' ? options.onState : null;

  // ---------- 渲染适配：与主舞台同一真实 SkillRenderer（含蒲瞳分镜接管） ----------
  function remapSource(source) {
    if (typeof source !== 'string' || source === '') return '';
    if (typeof images[source] === 'string') return images[source];
    if (source.startsWith('data:')) return source;
    return '';
  }
  const sharedRenderer = typeof options.renderer?.render === 'function' ? options.renderer : null;
  const sharedImageSources = typeof options.skillImageSources === 'function' ? options.skillImageSources : null;
  const fallbackRenderer = sharedRenderer === null ? (() => {
    const realRenderer = new runtime.skillRenderer.SkillRenderer();
    const putongRigTakeover = typeof runtime.renderer?.renderSceneFrame === 'function'
      && typeof runtime.putongRenderer?.renderPutongSkill === 'function';
    return {
      render(frame, context, imageCache) {
        if (imageCache === null || imageCache === undefined || typeof imageCache.get !== 'function') {
          realRenderer.render(frame, context, imageCache);
          return;
        }
        const translated = {
          get(key) {
            const direct = imageCache.get(key);
            if (direct !== undefined) return direct;
            if (typeof key !== 'string') return undefined;
            const mapped = images[key];
            return mapped === undefined || mapped === key ? undefined : imageCache.get(mapped);
          },
        };
        if (putongRigTakeover && frame.petRig !== null && frame.pet.petId === 'pu-tong'
          && frame.skill.effect !== null && frame.skill.effect.kind === 'candidates') {
          runtime.renderer.renderSceneFrame(frame, context, translated);
          runtime.putongRenderer.renderPutongSkill({
            ...frame,
            layout: { ...frame.layout, companion: { ...frame.layout.companion, width: 0, height: 0 } },
          }, context, translated);
          return;
        }
        realRenderer.render(frame, context, translated);
      },
    };
  })() : null;
  const baseRenderer = sharedRenderer ?? fallbackRenderer;
  const skillImageSources = sharedImageSources
    ?? ((frame) => runtime.skillRenderer.skillRendererImageSources(frame).map(remapSource));
  // 真假足迹覆盖层 painter：注入真实编译 scene-frame.cardRectAt；共享 renderer
  // （app.mjs 的纯翻译层）与 fallback 都在本预览统一包一层 overlay 绘制，
  // 主舞台的 overlay 绘制由 app.mjs 自己的舞台 renderer 负责（不重复绘制）。
  const overlayPainter = createDirectionLabOverlayPainter(runtime.sceneFrame.cardRectAt);
  const renderer = {
    render(frame, context, imageCache) {
      baseRenderer.render(frame, context, imageCache);
      overlayPainter.paint(frame, context);
    },
  };

  const driver = petRigDriverFactory !== null && petRigAssets !== null
    && petRigAssets.manifest && petRigAssets.atlases && petRigAssets.motion
    ? petRigDriverFactory({
      manifest: petRigAssets.manifest,
      atlases: petRigAssets.atlases,
      motion: petRigAssets.motion,
      phaseWindows,
    })
    : null;
  const host = new BrowserStageHost({
    canvas,
    sceneFrame: runtime.sceneFrame,
    renderer,
    skillImageSources,
    createImage: options.createImage,
    // 宿主永不自排 RAF：LabClock 是本预览唯一的连续帧所有者。
    requestFrame: () => null,
    cancelFrame: () => {},
    now,
    onSample: options.onSample,
  });

  // ---------- LabClock 与预览状态 ----------
  const ui = new Map();
  const disposables = [];
  const element = (id) => {
    if (!ui.has(id)) ui.set(id, doc.getElementById(id));
    return ui.get(id) ?? null;
  };
  const on = (target, type, listener) => {
    target.addEventListener(type, listener);
    disposables.push(() => target.removeEventListener(type, listener));
  };
  let petId = CANVAS_LAB_CHOREOGRAPHY_PETS.some((definition) => definition.id === options.initialPetId)
    ? options.initialPetId : CANVAS_LAB_CHOREOGRAPHY_PETS[0].id;
  let stageMode = options.stageMode === 'fit' ? 'fit' : 'big';
  let timeMs = 0;
  let playing = options.playing !== false;
  let speed = finitePositive(options.speed, 1);
  let reducedMotion = false;
  let reducedBackup = null;
  let suspended = false;
  let destroyed = false;
  let hostStarted = false;
  let epoch = 1;
  let rafId = null;
  let lastRawTimestamp = null;
  let lastReportedPhase = null;
  let lastFrameError = null;

  function phaseAt(value) {
    if (value < windows.casting) {
      return { phase: 'casting', start: 0, duration: windows.casting };
    }
    if (value < windows.casting + windows.active) {
      return { phase: 'active', start: windows.casting, duration: windows.active };
    }
    return { phase: 'resolve', start: windows.casting + windows.active, duration: windows.resolve };
  }
  function wrapTime(value) {
    const total = totalDurationMs;
    return ((value % total) + total) % total;
  }
  function emitState() {
    if (onState !== null && !destroyed) onState(getState());
  }
  function cancelOwnRaf() {
    if (rafId === null) return;
    const id = rafId;
    rafId = null;
    cancelFrame(id);
  }
  function tickFromRaf(rawTimestamp) {
    if (lastRawTimestamp === null) {
      lastRawTimestamp = rawTimestamp;
      return;
    }
    const delta = Math.max(0, rawTimestamp - lastRawTimestamp);
    lastRawTimestamp = rawTimestamp;
    if (!playing || reducedMotion) return;
    const next = timeMs + delta * speed;
    if (next >= totalDurationMs) epoch += 1; // 循环回到 casting：新周期。
    timeMs = wrapTime(next);
  }
  function schedule() {
    if (destroyed || suspended || rafId !== null || !playing || reducedMotion) return;
    rafId = requestFrame((rawTimestamp) => {
      rafId = null;
      if (destroyed || suspended || !playing || reducedMotion) return;
      tickFromRaf(rawTimestamp);
      pushFrame();
      reportPhaseChange();
      schedule();
    });
  }
  function reportPhaseChange() {
    const { phase } = phaseAt(timeMs);
    if (phase !== lastReportedPhase) {
      lastReportedPhase = phase;
      emitState();
    }
  }

  // ---------- 帧构建：真实 VM + 真实 SceneFrame + rig 采样 ----------
  const boardPetCache = new Map();
  function boardPetFor(nextPetId, phase) {
    const fixture = fixtures.get(nextPetId);
    const key = `${nextPetId}:${phase}`;
    if (!boardPetCache.has(key)) {
      const board = runtime.viewModels.buildMemoryBoard(fixture.game, fixture.layout, phase);
      const pet = runtime.viewModels.buildCompanionGuide(fixture.game, fixture.layout, fixture.meta, phase);
      boardPetCache.set(key, {
        board: { ...board, cards: board.cards.map((card) => ({ ...card, image: remapSource(card.image) })) },
        pet: { ...pet, petImage: remapSource(pet.petImage) },
      });
    }
    return boardPetCache.get(key);
  }
  // ---------- 真假足迹会话（direction-lab VM · 逗号尾 fixture 专属） ----------
  // 每个演出周期（epoch：循环回 casting / 切宠）确定性重建同输入 session；
  // LabClock 是唯一时间轴：elapsed 直接取 min(timeMs, durationMs)，回拨（时间
  // 拖动）即重建（同输入逐位一致）；追踪/排除由指针或 API 驱动，演完（走满
  // casting+active）自动揭示一次——resolve 相位即揭示后的静态回看。
  const DIRECTION_PET_ID = 'dou-hao-wei';
  let directionLabState = null;
  function buildDirectionLabSession() {
    const fixture = fixtures.get(DIRECTION_PET_ID);
    const effect = fixture.effect;
    const anchor = fixture.game.cards.find((card) => card.id === effect.anchorId);
    const partner = fixture.game.cards.find((card) => card.id !== anchor.id
      && card.symbol === anchor.symbol && !card.isMatched && !card.isFlipped);
    if (partner === undefined) {
      throw new Error('direction-lab fixture 缺少真实同伴卡（faceDownPartner 语义）');
    }
    const session = createDirectionLabSession({
      level: fixture.level,
      seed,
      selectedCard: anchor,
      direction: effect.direction,
      partnerCardId: partner.id,
      cards: fixture.game.cards,
      durationMs: windows.casting + windows.active,
      reducedMotion: reducedMotion === true,
    });
    return { session, epoch: null };
  }
  function directionLabSessionFor(value) {
    if (directionLabState === null) directionLabState = buildDirectionLabSession();
    if (directionLabState.epoch !== epoch) directionLabState = buildDirectionLabSession();
    const state = directionLabState;
    state.epoch = epoch;
    state.session.setReduced(reducedMotion === true);
    const desired = Math.min(wrapTime(value), state.session.getState().durationMs);
    const current = state.session.getState().elapsedMs;
    if (desired < current) {
      // 时间回拨：同输入确定性重建后重放到目标时刻（追踪/排除随之复位）。
      directionLabState = buildDirectionLabSession();
      directionLabState.epoch = epoch;
      directionLabState.session.setReduced(reducedMotion === true);
      directionLabState.session.advance(desired);
      return directionLabState.session;
    }
    if (desired > current) state.session.advance(desired - current);
    return state.session;
  }
  /** 追踪/排除三态循环：无→追踪→排除→无（同一条足迹上二者互斥由 session 保证）。 */
  function cycleDirectionLabPath(stableId) {
    if (directionLabState === null) return { ok: false, reason: 'no-session' };
    const pathState = directionLabState.session.getState().paths
      .find((entry) => entry.stableId === stableId);
    if (pathState === undefined) return { ok: false, reason: 'unknown-stable-id' };
    if (pathState.tracked) {
      directionLabState.session.exclude(stableId);
      return { ok: true, stableId, flag: 'excluded' };
    }
    if (pathState.excluded) {
      directionLabState.session.unexclude(stableId);
      return { ok: true, stableId, flag: 'cleared' };
    }
    directionLabState.session.track(stableId);
    return { ok: true, stableId, flag: 'tracked' };
  }
  function directionLabSnapshot() {
    if (petId !== DIRECTION_PET_ID || directionLabState === null) return null;
    const sessionState = directionLabState.session.getState();
    return {
      petId: DIRECTION_PET_ID,
      phase: sessionState.phase,
      elapsedMs: sessionState.elapsedMs,
      durationMs: sessionState.durationMs,
      revealed: sessionState.revealed,
      truePathStableId: sessionState.truePathStableId,
      paths: sessionState.paths,
      pathCount: sessionState.pathCount,
      resourceImpact: sessionState.resourceImpact,
    };
  }

  function buildFrameAt(value) {
    const { phase, start } = phaseAt(value);
    const fixture = fixtures.get(petId);
    const { board, pet } = boardPetFor(petId, phase);
    const reduced = reducedMotion === true;
    const directionOverlay = petId === DIRECTION_PET_ID;
    // 逗号尾帧内 effect 净化（真实 GameState 不动）：生产渲染链跳过单一路径
    // 脚印/目标倾斜，真假路径由 overlay 统一绘制（真假外观一致）。
    const sanitizedEffect = directionOverlay ? sanitizeDirectionEffectForLab(fixture.effect) : null;
    const frameEffect = phase === 'resolve' ? null : (sanitizedEffect ?? fixture.effect);
    let rig = null;
    if (driver !== null) {
      // 相位切换以该相位窗口起点作为 startedAt：scrub/循环/切宠后采样进度
      // 始终与 LabClock 时间轴一致（choreography.timestamp - startedAt 正确）。
      driver.observe(petId, phase, epoch, start, reduced, sanitizedEffect ?? fixture.effect);
      rig = driver.sample(value, reduced);
    }
    let frame = runtime.sceneFrame.buildSceneFrame({
      board,
      pet,
      layout: fixture.layout,
      phase,
      effect: frameEffect,
      dpr,
      reducedMotion: reduced,
      petRig: rig,
      timestamp: value,
      scene: null,
      ambientMotion: false,
    });
    if (decoratePetRig !== null) frame = { ...frame, petRig: decoratePetRig(frame, rig) };
    if (directionOverlay) {
      const session = directionLabSessionFor(value);
      const phaseWindow = phaseAt(value);
      frame = { ...frame, directionLab: buildDirectionLabOverlayPayload({
        session,
        phase,
        progress: phase === 'resolve' ? 1
          : phase === 'casting' ? 0 : Math.max(0, Math.min(1, (value - start) / phaseWindow.duration)),
        chargeProgress: phase === 'casting' ? (value - start) / phaseWindow.duration : 1,
        announcedFootprintCount: fixture.effect.footprintCount,
      }) };
    }
    return frame;
  }
  function pushFrame() {
    if (destroyed || suspended) return;
    const frame = buildFrameAt(timeMs);
    const run = hostStarted ? host.setFrame(frame) : (() => { hostStarted = true; return host.start(frame); })();
    if (run && typeof run.catch === 'function') {
      run.catch((error) => {
        lastFrameError = error instanceof Error ? error.message : String(error);
      });
    }
    updateSidePanel(frame);
  }

  // ---------- 面板文本：效果参数与安全区（aria-live 文本等价） ----------
  function setText(id, text) {
    const target = element(id);
    if (target) target.textContent = String(text);
  }
  function effectParamsText(fixture) {
    const effect = fixture.effect;
    if (effect.kind === 'candidates') {
      return `candidateIds ${effect.candidateIds.length} 张（${effect.candidateIds.join(' / ')}）`
        + ` · anchor ${effect.anchorId} · 藤蔓逐张扫描 + 叶章`;
    }
    if (effect.kind === 'direction') {
      return `direction ${effect.direction}（${effect.directionLabel} ${effect.arrow}）`
        + ` · footprintCount ${effect.footprintCount} · Δ行${effect.rowDelta} Δ列${effect.columnDelta}`
        + ' · 罗盘 + 逐格脚印 + 目标轻倾';
    }
    return `revealedIds 2 张（${effect.revealedIds.join(' / ')}）`
      + ' · 双翼先后照亮 + 上缘弧线 + resolve 配对章';
  }
  function safeAreaText(frame) {
    const board = frame.layout.board;
    const dest = frame.petRig?.destRect ?? null;
    const pet = dest === null ? '宠物整图回退' : `宠物 destRect ${Math.round(dest.x)},${Math.round(dest.y)} ${Math.round(dest.width)}×${Math.round(dest.height)}`;
    return `棋盘 ${Math.round(board.left)},${Math.round(frame.layout.safeAreaTop + board.top)} ${Math.round(board.width)}×${Math.round(board.height)} · ${pet} · 外扩 10px 安全区`;
  }
  function directionLabFactsText() {
    if (petId !== DIRECTION_PET_ID || directionLabState === null) return '—';
    const state = directionLabState.session.getState();
    const vm = directionLabState.session.getVM();
    const tracked = state.paths.filter((entry) => entry.tracked).map((entry) => entry.stableId);
    const excluded = state.paths.filter((entry) => entry.excluded).map((entry) => entry.stableId);
    const reveal = state.revealed
      ? `已揭示 · 真路径 ${state.truePathStableId}` : '未揭示（演完自动揭示一次）';
    return `L${vm.level} 真假足迹 ${vm.paths.length} 条（样式键一致）`
      + ` · 追踪 ${tracked.length ? tracked.join('/') : '无'}`
      + ` · 排除 ${excluded.length ? excluded.join('/') : '无'}`
      + ` · ${reveal} · 揭示前 truePathStableId=null`;
  }
  function updateSidePanel(frame) {
    const fixture = fixtures.get(petId);
    const { phase } = phaseAt(timeMs);
    const progress = Math.round(((timeMs - phaseAt(timeMs).start) / phaseAt(timeMs).duration) * 100);
    setText('hint-chore-phase', `${fixture.name} · ${phase} · ${progress}% · ×${speed}`);
    setText('hint-chore-params', effectParamsText(fixture));
    setText('hint-chore-safe', safeAreaText(frame));
    setText('hint-chore-direction', directionLabFactsText());
    setText('hint-chore-description',
      `${fixture.name}棋盘提示联动预览：${phase} 相位，进度 ${progress}%，速度 ×${speed}，${effectParamsText(fixture)}`);
  }
  function updatePetButtons() {
    for (const definition of CANVAS_LAB_CHOREOGRAPHY_PETS) {
      const button = element(`hint-pet-${definition.id}`);
      if (button === null) continue;
      button.setAttribute('aria-pressed', String(definition.id === petId));
      button.tabIndex = definition.id === petId ? 0 : -1;
      button.dataset.active = definition.id === petId ? 'true' : 'false';
    }
  }
  // ---------- 舞台模式：big（默认大舞台 ≥620 高）↔ fit（随窗口适应），仅切 CSS ----------
  function updateStageMode() {
    if (mount !== null && mount !== undefined) {
      if (mount.dataset) mount.dataset.stage = stageMode;
      if (typeof mount.setAttribute === 'function') mount.setAttribute('data-stage', stageMode);
    }
    const button = element('hint-chore-fit');
    if (button === null) return;
    button.setAttribute('aria-pressed', String(stageMode === 'fit'));
    button.textContent = stageMode === 'fit' ? '恢复大舞台' : '适应窗口';
  }
  function setStageMode(next) {
    if (destroyed || (next !== 'big' && next !== 'fit') || next === stageMode) return false;
    stageMode = next;
    updateStageMode();
    emitState();
    return true;
  }
  function switchPet(nextPetId) {
    if (destroyed || !fixtures.has(nextPetId) || nextPetId === petId) return false;
    cancelOwnRaf();
    epoch += 1;
    petId = nextPetId;
    timeMs = 0;
    lastReportedPhase = null;
    lastRawTimestamp = null;
    updatePetButtons();
    pushFrame();
    emitState();
    schedule();
    return true;
  }

  // ---------- 预览 API（与原 iframe __CANVAS_LAB_PREVIEW__ 同形） ----------
  function getState() {
    const fixture = fixtures.get(petId);
    const { phase, duration } = phaseAt(timeMs);
    return {
      domain: 'hints',
      version: CANVAS_LAB_CHOREOGRAPHY_VERSION,
      petId,
      effectKind: fixture.kind,
      stageMode,
      timeMs: Math.round(timeMs),
      durationMs: totalDurationMs,
      playing,
      speed,
      reducedMotion,
      resumeTimeMs: reducedBackup === null ? null : reducedBackup.timeMs,
      resumePlaying: reducedBackup === null ? null : reducedBackup.playing,
      pendingRaf: rafId !== null ? 1 : 0,
      phase,
      phaseProgress: timeMs === 0 && phase === 'casting' ? 0
        : Math.round(((timeMs - phaseAt(timeMs).start) / duration) * 100) / 100,
      phaseDescription: `${fixture.name} · ${phase} · ${fixture.label}（casting ${Math.round(windows.casting)}ms / active ${Math.round(windows.active)}ms / resolve ${Math.round(windows.resolve)}ms）`,
      epoch,
      suspended,
      hostRunning: host.getState().running,
      directionLab: directionLabSnapshot(),
    };
  }
  function play() {
    if (destroyed || suspended || reducedMotion) return false;
    if (playing) return true;
    playing = true;
    pushFrame();
    schedule();
    emitState();
    return true;
  }
  function pause() {
    if (destroyed || !playing) return false;
    playing = false;
    cancelOwnRaf();
    emitState();
    return true;
  }
  function setTime(value) {
    if (destroyed) return false;
    const next = Number(value);
    if (!Number.isFinite(next) || next < 0) return false;
    timeMs = wrapTime(next);
    lastReportedPhase = null;
    pushFrame();
    emitState();
    return true;
  }
  function setSpeed(value) {
    const next = Number(value);
    if (!Number.isFinite(next) || next <= 0) return false;
    speed = next;
    lastRawTimestamp = null;
    emitState();
    return true;
  }
  function setReduced(value) {
    const next = value === true;
    if (destroyed || next === reducedMotion) return false;
    if (next) {
      reducedBackup = { timeMs, playing };
      reducedMotion = true;
      cancelOwnRaf();
      pushFrame();
    } else {
      reducedMotion = false;
      if (reducedBackup !== null) {
        timeMs = reducedBackup.timeMs;
        playing = reducedBackup.playing;
        reducedBackup = null;
      }
      pushFrame();
      schedule();
    }
    emitState();
    return true;
  }
  function step() {
    if (destroyed) return false;
    pause();
    return setTime(timeMs + 16);
  }
  function suspend() {
    if (destroyed || suspended) return false;
    suspended = true;
    cancelOwnRaf();
    lastRawTimestamp = null;
    host.stop();
    emitState();
    return true;
  }
  function resume() {
    if (destroyed || !suspended) return false;
    suspended = false;
    host.resume();
    pushFrame();
    schedule();
    emitState();
    return true;
  }
  function restoreSession(session = {}) {
    if (destroyed) return false;
    const nextTime = Number(session.timeMs);
    if (Number.isFinite(nextTime) && nextTime >= 0) timeMs = wrapTime(nextTime);
    if (typeof session.playing === 'boolean') playing = session.playing;
    if (Number.isFinite(Number(session.speed)) && session.speed > 0) speed = session.speed;
    lastReportedPhase = null;
    lastRawTimestamp = null;
    if (!suspended) {
      pushFrame();
      schedule();
    }
    emitState();
    return true;
  }
  function phaseWindowsSnapshot() {
    return { ...windows, total: totalDurationMs };
  }
  function getFrame() {
    return host.frame;
  }
  function destroy() {
    if (destroyed) return false;
    destroyed = true;
    cancelOwnRaf();
    host.destroy();
    for (const dispose of disposables.splice(0)) {
      try {
        dispose();
      } catch {
        // 清理失败不再放大：销毁必须收敛。
      }
    }
    return true;
  }

  // ---------- DOM 绑定：三宠切换（指针 + 方向键 roving tabindex）与舞台模式 ----------
  // 真假足迹指针交互：performing 相位点中已落地脚印格 → 该足迹追踪/排除三态循环
  // （同一画布既是大预览也是交互台；点不中不拦截——本预览画布无常规卡命中）。
  function pointerToLogicalFrame(event) {
    if (event === null || typeof event !== 'object') return null;
    if (typeof canvas.getBoundingClientRect !== 'function') return null;
    const rect = canvas.getBoundingClientRect();
    if (rect === null || typeof rect !== 'object') return null;
    const rectLeft = Number(rect.left);
    const rectTop = Number(rect.top);
    const rectWidth = Number(rect.width);
    const rectHeight = Number(rect.height);
    const clientX = Number(event.clientX);
    const clientY = Number(event.clientY);
    if (![rectLeft, rectTop, rectWidth, rectHeight, clientX, clientY]
      .every((value) => Number.isFinite(value)) || rectWidth <= 0 || rectHeight <= 0) return null;
    const frame = host.frame;
    const logicalWidth = frame !== null && Number.isFinite(frame.width) && frame.width > 0
      ? frame.width : 390;
    const logicalHeight = frame !== null && Number.isFinite(frame.height) && frame.height > 0
      ? frame.height : 844;
    return { x: (clientX - rectLeft) * (logicalWidth / rectWidth), y: (clientY - rectTop) * (logicalHeight / rectHeight) };
  }
  on(canvas, 'pointerdown', (event) => {
    if (destroyed) return;
    const touch = pointerToLogicalFrame(event);
    if (touch === null) return;
    const stableId = overlayPainter.hitPath(touch, host.frame);
    if (stableId !== null) {
      cycleDirectionLabPath(stableId);
      pushFrame();
      emitState();
    }
  });
  if (mount !== null && mount !== undefined) {
    for (const definition of CANVAS_LAB_CHOREOGRAPHY_PETS) {
      const button = element(`hint-pet-${definition.id}`);
      if (button === null) continue;
      on(button, 'click', () => {
        switchPet(definition.id);
        button.focus?.();
      });
    }
    const fitButton = element('hint-chore-fit');
    if (fitButton !== null) {
      on(fitButton, 'click', () => {
        setStageMode(stageMode === 'big' ? 'fit' : 'big');
      });
    }
    const group = element('hint-pet-switcher');
    if (group !== null) {
      on(group, 'keydown', (event) => {
        const ids = CANVAS_LAB_CHOREOGRAPHY_PETS.map((definition) => `hint-pet-${definition.id}`);
        const current = ids.indexOf(event.target?.id);
        if (current < 0) return;
        let next = null;
        if (event.key === 'ArrowRight') next = (current + 1) % ids.length;
        if (event.key === 'ArrowLeft') next = (current + ids.length - 1) % ids.length;
        if (event.key === 'Home') next = 0;
        if (event.key === 'End') next = ids.length - 1;
        if (next === null) return;
        if (typeof event.preventDefault === 'function') event.preventDefault();
        const definition = CANVAS_LAB_CHOREOGRAPHY_PETS[next];
        switchPet(definition.id);
        element(ids[next])?.focus?.();
      });
    }
  }

  // ---------- 装配与首帧 ----------
  updatePetButtons();
  updateStageMode();
  pushFrame();
  schedule();

  return {
    play,
    pause,
    setTime,
    setSpeed,
    setReduced,
    step,
    suspend,
    resume,
    restoreSession,
    switchPet,
    setStageMode,
    getState,
    getFrame,
    phaseWindows: phaseWindowsSnapshot,
    destroy,
    host,
    fixtures,
    // 真假足迹子 API（LAB 检视/审计用；getTruth 为宿主持有地面真相的检视出口）。
    directionLab: Object.freeze({
      getState: directionLabSnapshot,
      getTruth: () => (directionLabState === null ? null : directionLabState.session.getTruth()),
      getVM: () => (directionLabState === null ? null : directionLabState.session.getVM()),
      cycle: cycleDirectionLabPath,
      track: (stableId) => (directionLabState === null
        ? { ok: false, reason: 'no-session' } : directionLabState.session.track(stableId)),
      exclude: (stableId) => (directionLabState === null
        ? { ok: false, reason: 'no-session' } : directionLabState.session.exclude(stableId)),
      hitPath: (point) => overlayPainter.hitPath(point, host.frame),
    }),
    get epoch() { return epoch; },
    get petId() { return petId; },
    get lastFrameError() { return lastFrameError; },
    get version() { return CANVAS_LAB_CHOREOGRAPHY_VERSION; },
  };
}

export default createChoreographyPreview;

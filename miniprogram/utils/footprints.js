// miniprogram/utils/footprints.js — 逗号尾「真假足迹」生产 / Canvas Lab 共用唯一实现。
//
// 纯 JavaScript、零 DOM、零 RAF、零音频；GameState 只消费构建结果，direction-lab.mjs
// 仅重导出本模块，禁止在 TS / JS 或 Lab 中另写一套路径、洗牌或会话算法。
// 真路径必达真实同伴；decoy 只能是真实、背面、未配对、非同伴卡。公开 vm 不含
// isReal / partnerId / truePathStableId，地面真相仅在并列返回的 truth 中由宿主持有。
// 会话保留追踪/排除互斥、1200ms 自动一次性揭示、reducedMotion 静态终态与快照回放。
// 普通第二张卡始终交还原 selectCard，本模块的解释资源影响恒为 0 能量 / 0 额外步数。

export const DIRECTION_LAB_VERSION = '1.0.0';
export const DIRECTION_LAB_VM_SCHEMA = 'memory-match.canvas-lab.direction-lab.vm.v1';
export const DIRECTION_LAB_SESSION_SCHEMA = 'memory-match.canvas-lab.direction-lab.session.v1';
// 生产代码使用中性名称；旧 Lab 名称保留为同一值的兼容别名。
export const FOOTPRINT_VERSION = DIRECTION_LAB_VERSION;
export const FOOTPRINT_VM_SCHEMA = DIRECTION_LAB_VM_SCHEMA;
export const FOOTPRINT_SESSION_SCHEMA = DIRECTION_LAB_SESSION_SCHEMA;
/** 所有真假足迹共用的样式键：单一常量从结构上保证样式不泄露真假。 */
export const FOOTPRINT_STYLE_KEY = 'direction-footprint-trail';

/** LAB 镜像的关卡几何（rows/columns 与生产 LEVEL_CONFIGS 一致）。 */
export const LAB_LEVEL_GEOMETRY = Object.freeze(
  Object.fromEntries([
    [1, { rows: 2, columns: 2 }], [2, { rows: 2, columns: 3 }],
    [3, { rows: 2, columns: 4 }], [4, { rows: 3, columns: 4 }],
    [5, { rows: 4, columns: 4 }], [6, { rows: 4, columns: 5 }],
    [7, { rows: 5, columns: 4 }], [8, { rows: 6, columns: 4 }],
    [9, { rows: 6, columns: 5 }], [10, { rows: 6, columns: 5 }],
  ].map(([level, geometry]) => [level, Object.freeze(geometry)])),
);

export const LEVEL_GEOMETRY = LAB_LEVEL_GEOMETRY;

/** 生产 GameState 可能没有挑战 level：按真实卡数/列数解析唯一兼容几何。 */
export function footprintLevelForBoard(level, cardCount, columns) {
  if (!Number.isInteger(cardCount) || !Number.isInteger(columns) || columns <= 0) return null;
  if (level !== null && level !== undefined) {
    if (!Number.isInteger(level) || level < 1 || level > 10) return null;
    const geometry = LAB_LEVEL_GEOMETRY[level];
    return geometry.rows * geometry.columns === cardCount && geometry.columns === columns
      ? level
      : null;
  }
  for (let candidate = 1; candidate <= 10; candidate += 1) {
    const geometry = LAB_LEVEL_GEOMETRY[candidate];
    if (geometry.rows * geometry.columns === cardCount && geometry.columns === columns) {
      return candidate;
    }
  }
  return null;
}

export const DIRECTIONS = Object.freeze([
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
export function requiredPathCount(level) {
  return Number.isInteger(level) && level >= 1 && level <= 3 ? 2
    : Number.isInteger(level) && level >= 4 && level <= 10 ? 3 : null;
}

/** 与生产 directionEffect 相同的八向符号语义；无法构成方向（如同行同列）返回 null。 */
export function directionFromDelta(rowDelta, columnDelta) {
  const vertical = rowDelta < 0 ? 'up' : rowDelta > 0 ? 'down' : '';
  const horizontal = columnDelta < 0 ? 'left' : columnDelta > 0 ? 'right' : '';
  if (vertical === '' && horizontal === '') return null;
  if (vertical === '') return horizontal;
  if (horizontal === '') return vertical;
  return `${vertical}-${horizontal}`;
}

/**
 * 足迹路径合法性：至少 2 格；每格都在棋盘内；相邻两格恰好沿一条轴移动 1 格
 * （不斜走、不跳格）；任何格不重复。起点=锚点、终点=目标卡由调用方比对。
 */
export function isLegalFootprintPath(cells, rows, columns) {
  if (!Array.isArray(cells) || cells.length < 2) return false;
  const seen = new Set();
  for (const cell of cells) {
    if (cell === null || typeof cell !== 'object') return false;
    if (!Number.isInteger(cell.row) || !Number.isInteger(cell.col)) return false;
    if (cell.row < 0 || cell.row >= rows || cell.col < 0 || cell.col >= columns) return false;
    const key = `${cell.row}:${cell.col}`;
    if (seen.has(key)) return false;
    seen.add(key);
  }
  for (let index = 1; index < cells.length; index += 1) {
    const previous = cells[index - 1];
    const current = cells[index];
    const rowStep = Math.abs(current.row - previous.row);
    const colStep = Math.abs(current.col - previous.col);
    if (rowStep + colStep !== 1) return false;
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
export function footprintSeedForCards(cards) {
  if (!Array.isArray(cards)) return 0;
  return hashString(cards.map((card) => `${String(card?.id ?? '')}:${String(card?.symbol ?? '')}`).join('|'));
}

/** seed + level + selectedCard 的确定性混合；同输入必得同随机序列。 */
function combinedSeed(seed, level, anchorCardId) {
  return ((seed >>> 0) ^ Math.imul(level, 2654435761) ^ hashString(anchorCardId)) >>> 0;
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object') return value;
  for (const key of Object.keys(value)) deepFreeze(value[key]);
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
  const geometry = LAB_LEVEL_GEOMETRY[level];
  const cellCount = geometry.rows * geometry.columns;
  if (cards.length !== cellCount) {
    throw new RangeError(
      `direction-lab: L${level} 棋盘应有 ${cellCount} 张卡，实收 ${cards.length}`,
    );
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
  if (typeof direction !== 'string' || !DIRECTIONS.includes(direction)) {
    throw new TypeError('direction-lab: direction 必须是八方向之一');
  }
  const anchorCell = cellOf(anchorIndex, geometry.columns);
  const partnerCell = cellOf(partnerIndex, geometry.columns);
  const rowDelta = partnerCell.row - anchorCell.row;
  const columnDelta = partnerCell.col - anchorCell.col;
  const geometryDirection = directionFromDelta(rowDelta, columnDelta);
  if (geometryDirection !== direction) {
    throw new RangeError(
      `direction-lab: direction 与锚点→同伴几何不符（期望 ${geometryDirection}，实收 ${direction}）`,
    );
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
export function buildFootprintVM(input) {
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
    if (index === anchorIndex || index === partnerIndex || !isFaceDown(card)) return;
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
      styleKey: FOOTPRINT_STYLE_KEY,
    });
  });

  const vm = deepFreeze({
    schema: DIRECTION_LAB_VM_SCHEMA,
    version: DIRECTION_LAB_VERSION,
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
    truePathStableId: orderedPaths.find(
      (path) => path.endpointCardId === cards[partnerIndex].id,
    ).stableId,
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
export function createDirectionLabSession(options) {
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

  const pathStates = new Map(vm.paths.map(
    (path) => [path.stableId, { tracked: false, excluded: false }],
  ));
  let elapsedMs = 0;
  let complete = reducedMotion;
  let revealed = false;
  let revealNotified = false;

  function fireReveal() {
    if (revealNotified) return;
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
    if (complete) return false;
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
    if (complete) return false;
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
    if (next === reducedMotionState) return false;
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
      if (state.tracked) tracked.push(path.stableId);
      if (state.excluded) excluded.push(path.stableId);
    }
    return deepFreeze({
      schema: DIRECTION_LAB_SESSION_SCHEMA,
      version: DIRECTION_LAB_VERSION,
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
export function restoreDirectionLabSession(snapshot, options = {}) {
  if (snapshot === null || typeof snapshot !== 'object'
    || snapshot.schema !== DIRECTION_LAB_SESSION_SCHEMA) {
    throw new TypeError('direction-lab: 快照 schema 不符');
  }
  if (snapshot.version !== DIRECTION_LAB_VERSION) {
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
export const createFootprintSession = createDirectionLabSession;
export const restoreFootprintSession = restoreDirectionLabSession;

export default {
  buildFootprintVM,
  createFootprintSession,
  restoreFootprintSession,
  createDirectionLabSession,
  restoreDirectionLabSession,
};

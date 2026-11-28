// direction-lab.test.mjs：真假足迹纯机制确定性测试（node --test）。
// 覆盖：各等级条数契约与路径合法性、对角方向语义、decoy 同向优先、不足候选
// 不伪造、真假不泄漏（VM 键/序列化/揭示前状态/解释文本/路径顺序）、
// seed+level+selectedCard 确定性与 decoy 洗牌、非法输入拒绝、追踪/排除独立、
// 演完后揭示与一次性回调、reducedMotion 静态语义、普通第二张卡解释零额外
// 惩罚、快照 JSON 往返回放与不一致快照拒绝。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FOOTPRINT_STYLE_KEY,
  LAB_LEVEL_GEOMETRY,
  requiredPathCount,
  directionFromDelta,
  isLegalFootprintPath,
  buildFootprintVM,
  createDirectionLabSession,
  restoreDirectionLabSession,
} from './direction-lab.mjs';

// ---------- 真实形状的确定性夹具（不调用生产代码，纯数据） ----------

function cellOf(index, columns) {
  return { row: Math.floor(index / columns), col: index % columns };
}

/**
 * 逐关确定性发牌：symbol = index % pairCount（i 与 i+pairCount 成对），
 * 与生产 buildMemoryBoard 的「同图案两张卡」语义同形。anchor 首翻、partner
 * 背面，direction 由锚点→同伴几何计算（与生产 directionEffect 同式）。
 */
function makeFixture(level, options = {}) {
  const geometry = LAB_LEVEL_GEOMETRY[level];
  const count = geometry.rows * geometry.columns;
  const pairCount = count / 2;
  const anchorIndex = options.anchorIndex ?? 0;
  const partnerIndex = options.partnerIndex
    ?? (anchorIndex < pairCount ? anchorIndex + pairCount : anchorIndex - pairCount);
  const cards = Array.from({ length: count }, (_, index) => ({
    id: `card-${index}`,
    symbol: `fruit-${index % pairCount}`,
    isFlipped: index === anchorIndex,
    isMatched: false,
  }));
  for (const index of options.faceUp ?? []) cards[index].isFlipped = true;
  for (const index of options.matched ?? []) cards[index].isMatched = true;
  const anchorCell = cellOf(anchorIndex, geometry.columns);
  const partnerCell = cellOf(partnerIndex, geometry.columns);
  const direction = directionFromDelta(
    partnerCell.row - anchorCell.row,
    partnerCell.col - anchorCell.col,
  );
  return {
    input: {
      level,
      seed: options.seed ?? 20261122,
      selectedCard: { ...cards[anchorIndex] },
      direction,
      partnerCardId: cards[partnerIndex].id,
      cards,
    },
    meta: { anchorIndex, partnerIndex, anchorCell, partnerCell, geometry, pairCount },
  };
}

function collectKeys(value, keys = new Set()) {
  if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      keys.add(key);
      collectKeys(child, keys);
    }
  }
  return keys;
}

function stateById(state) {
  return new Map(state.paths.map((path) => [path.stableId, path]));
}

// ---------- 契约常量 ----------

test('关卡几何镜像与条数契约常量', () => {
  const expected = {
    1: [2, 2], 2: [2, 3], 3: [2, 4], 4: [3, 4], 5: [4, 4],
    6: [4, 5], 7: [5, 4], 8: [6, 4], 9: [6, 5], 10: [6, 5],
  };
  for (const [level, [rows, columns]] of Object.entries(expected)) {
    assert.equal(LAB_LEVEL_GEOMETRY[level].rows, rows, `L${level} rows`);
    assert.equal(LAB_LEVEL_GEOMETRY[level].columns, columns, `L${level} columns`);
    assert.equal(requiredPathCount(Number(level)), Number(level) <= 3 ? 2 : 3, `L${level} 条数`);
  }
  for (const invalid of [0, 11, 1.5, '3', null, undefined]) {
    assert.equal(requiredPathCount(invalid), null, `非法 level ${String(invalid)} 须返回 null`);
  }
  assert.equal(directionFromDelta(0, 0), null);
  assert.equal(directionFromDelta(-2, 1), 'up-right');
  assert.equal(directionFromDelta(0, -1), 'left');
});

// ---------- 各等级契约 ----------

test('各等级：条数契约、真假终点、路径合法性与 footprintCount', () => {
  for (let level = 1; level <= 10; level += 1) {
    const fixture = makeFixture(level, { seed: 1000 + level });
    const { vm, truth } = buildFootprintVM(fixture.input);
    const { geometry, partnerCell } = fixture.meta;
    assert.equal(vm.pathCount.required, requiredPathCount(level), `L${level} required`);
    assert.equal(vm.pathCount.total, requiredPathCount(level), `L${level} total`);
    assert.equal(vm.pathCount.shortfall, 0, `L${level} shortfall`);

    // 真路径必达实际同伴：恰好一条，终点=同伴卡与同伴格。
    const truePaths = vm.paths.filter((path) => path.endpointCardId === truth.partnerCardId);
    assert.equal(truePaths.length, 1, `L${level} 真路径恰一条`);
    assert.equal(truth.truePathStableId, truePaths[0].stableId);
    assert.deepEqual(truePaths[0].cells.at(-1), partnerCell, `L${level} 真路径终点格`);

    // 假路径：真实存在、背面、非同伴非锚点、互不重复。
    const endpoints = vm.paths.map((path) => path.endpointCardId);
    assert.equal(new Set(endpoints).size, endpoints.length, `L${level} 终点互不重复`);
    for (const path of vm.paths) {
      if (path.endpointCardId === truth.partnerCardId) continue;
      const card = fixture.input.cards.find((item) => item.id === path.endpointCardId);
      assert.ok(card, `L${level} decoy 终点须真实存在`);
      assert.ok(card.isFlipped !== true && card.isMatched !== true, `L${level} decoy 须背面未配对`);
      assert.notEqual(path.endpointCardId, fixture.input.selectedCard.id);
    }

    // 所有路径合法：锚点出发、终点=终点卡格、逐格单位步、footprintCount=步数。
    for (const path of vm.paths) {
      assert.ok(
        isLegalFootprintPath(path.cells, geometry.rows, geometry.columns),
        `L${level} 路径 ${path.stableId} 合法`,
      );
      assert.deepEqual(path.cells[0], vm.anchorCell, `L${level} 路径从锚点出发`);
      assert.deepEqual(path.cells.at(-1), path.endpointCell, `L${level} 路径止于终点卡格`);
      assert.equal(path.footprintCount, path.cells.length - 1);
      assert.equal(
        path.footprintCount,
        Math.abs(path.endpointCell.row - vm.anchorCell.row)
          + Math.abs(path.endpointCell.col - vm.anchorCell.col),
      );
      assert.equal(path.styleKey, FOOTPRINT_STYLE_KEY, `L${level} 样式键统一`);
    }
  }
});

test('对角方向语义与生产 directionEffect 同式（down-right）', () => {
  const fixture = makeFixture(4, { anchorIndex: 4 }); // L4 3×4：anchor(1,0)→partner(2,2)
  assert.equal(fixture.input.direction, 'down-right');
  const { vm, truth } = buildFootprintVM(fixture.input);
  assert.equal(vm.direction, 'down-right');
  assert.equal(vm.directionLabel, '右下方');
  assert.equal(vm.arrow, '↘');
  const truePath = vm.paths.find((path) => path.stableId === truth.truePathStableId);
  assert.equal(truePath.footprintCount, 3, '|Δ行1|+|Δ列2|');
  assert.deepEqual(truePath.cells[0], fixture.meta.anchorCell);
  assert.deepEqual(truePath.cells.at(-1), fixture.meta.partnerCell);
});

test('decoy 同向优先：同向候选充足时全部与公告 direction 同向', () => {
  // L7 5×4：anchor(1,0)→partner(3,2) down-right；同向背面候选 8 张 ≥ 需求 2。
  const fixture = makeFixture(7, { anchorIndex: 4, seed: 2222 });
  const { vm, truth } = buildFootprintVM(fixture.input);
  assert.equal(vm.pathCount.total, 3);
  for (const path of vm.paths) {
    if (path.endpointCardId === truth.partnerCardId) continue;
    const sector = directionFromDelta(
      path.endpointCell.row - fixture.meta.anchorCell.row,
      path.endpointCell.col - fixture.meta.anchorCell.col,
    );
    assert.equal(sector, fixture.input.direction, 'decoy 须与公告方向同向');
  }
});

// ---------- 不足候选 ----------

test('不足候选：背面候选全部耗尽时不伪造路径', () => {
  // L1 2×2=4 张：锚点 + 同伴之外的两张，一张已配对、一张已翻开 → 0 候选。
  const fixture = makeFixture(1, { matched: [1], faceUp: [3] });
  const { vm, truth } = buildFootprintVM(fixture.input);
  assert.equal(vm.pathCount.required, 2);
  assert.equal(vm.pathCount.total, 1);
  assert.equal(vm.pathCount.shortfall, 1);
  assert.equal(vm.paths.length, 1);
  // 唯一路径即真路径：仍合法、仍必达同伴。
  assert.equal(vm.paths[0].endpointCardId, truth.partnerCardId);
  assert.equal(truth.truePathStableId, vm.paths[0].stableId);
  assert.ok(isLegalFootprintPath(vm.paths[0].cells, 2, 2));
});

test('不足候选：部分缺口按实际数量回填并记录 shortfall', () => {
  // L4 3×4=12 张：需要 2 个 decoy，只留 card-7 一张背面候选。
  const fixture = makeFixture(4, { matched: [1, 2, 3, 4, 5, 8, 9, 10, 11] });
  const { vm, truth } = buildFootprintVM(fixture.input);
  assert.equal(vm.pathCount.required, 3);
  assert.equal(vm.pathCount.total, 2);
  assert.equal(vm.pathCount.shortfall, 1);
  const decoys = vm.paths.filter((path) => path.endpointCardId !== truth.partnerCardId);
  assert.equal(decoys.length, 1);
  assert.equal(decoys[0].endpointCardId, 'card-7');
  assert.ok(isLegalFootprintPath(decoys[0].cells, 3, 4), '回填 decoy 也须路径合法');
});

// ---------- 真假不泄漏 ----------

test('真假不泄漏：VM 无真相标记、键结构一致、样式键统一、深冻结', () => {
  const fixture = makeFixture(6, { seed: 77 });
  const { vm, truth } = buildFootprintVM(fixture.input);
  // 真路径的终点卡 id 必然出现在其 endpointCardId（足迹渲染必需）；不泄漏的
  // 判据是 VM 不携带任何能分辨真假的独立字段/标记/键形差异。
  const keys = collectKeys(vm);
  for (const forbidden of [
    'isReal', 'real', 'decoy', 'truth', 'partner', 'partnerCardId',
    'truePathStableId', 'isTrue', 'isPartner',
  ]) {
    assert.ok(!keys.has(forbidden), `VM 键不得包含 ${forbidden}`);
  }
  assert.equal(vm.partnerCardId, undefined, 'VM 不得有同伴卡字段');
  assert.equal(vm.truePathStableId, undefined, 'VM 不得有真路径字段');
  // 每条路径（含真路径）键形完全一致：真假不可从结构分辨。
  const pathKeyShapes = new Set(vm.paths.map((path) => Object.keys(path).sort().join(',')));
  assert.equal(pathKeyShapes.size, 1, '各路径键结构须完全一致');
  const styleKeys = new Set(vm.paths.map((path) => path.styleKey));
  assert.equal(styleKeys.size, 1, '样式键必须唯一');
  assert.equal(styleKeys.values().next().value, FOOTPRINT_STYLE_KEY);
  for (const path of vm.paths) {
    assert.equal(path.styleKey, FOOTPRINT_STYLE_KEY);
    assert.ok(Object.isFrozen(path) && Object.isFrozen(path.cells));
  }
  assert.ok(Object.isFrozen(vm));
});

test('真假不泄漏：揭示前 getState 与第二卡解释不含真路径信息', () => {
  const fixture = makeFixture(5, { seed: 88 });
  const session = createDirectionLabSession(fixture.input);
  const state = session.getState();
  assert.equal(state.revealed, false);
  assert.equal(state.truePathStableId, null, '揭示前真路径 id 必须为 null');
  const stateJson = JSON.stringify(state);
  assert.ok(!stateJson.includes(session.getTruth().partnerCardId), '状态不得包含同伴卡 id');
  // 普通失配解释：不引用任何足迹 stableId，也不点名同伴。
  const mismatch = session.explainSecondCardSelection('card-1');
  assert.equal(mismatch.ok, true);
  const explainJson = JSON.stringify(mismatch);
  assert.ok(!explainJson.includes('fp-'), '解释不得引用足迹 stableId');
  assert.ok(!explainJson.includes(session.getTruth().partnerCardId), '失配解释不得点名同伴');
});

test('真假不泄漏：真路径位置随 seed 洗牌，不固定首位', () => {
  const positions = new Set();
  for (let seed = 1; seed <= 40; seed += 1) {
    const fixture = makeFixture(7, { anchorIndex: 4, seed });
    const { vm, truth } = buildFootprintVM(fixture.input);
    const position = vm.paths.findIndex((path) => path.stableId === truth.truePathStableId);
    assert.ok(position >= 0, '真路径必在路径列表中');
    positions.add(position);
  }
  assert.ok(positions.size >= 2, `真路径位置须随 seed 变化，实测 ${[...positions].join(',')}`);
});

// ---------- 确定性与回放 ----------

test('确定性：seed+level+selectedCard 决定 VM，同输入逐位一致', () => {
  const fixture = makeFixture(6, { seed: 424242 });
  const first = buildFootprintVM(fixture.input);
  const second = buildFootprintVM(JSON.parse(JSON.stringify(fixture.input)));
  assert.deepEqual(first.vm, second.vm, '同输入二次构建 VM 逐位一致');
  assert.deepEqual(first.truth, second.truth, '同输入二次构建 truth 一致');

  // 换 seed：同关同锚点下 decoy 终点组合随 seed 洗牌（同向候选充足的盘面）。
  const endpointSets = new Set();
  for (const seed of [11, 12, 13, 14, 15, 16]) {
    const { vm } = buildFootprintVM(makeFixture(7, { anchorIndex: 4, seed }).input);
    endpointSets.add(vm.paths.map((path) => path.endpointCardId).sort().join('|'));
  }
  assert.ok(endpointSets.size >= 2, '不同 seed 须产生不同 decoy 终点组合');

  // 换 selectedCard（换锚点）：VM 随之变化。
  const otherAnchor = buildFootprintVM(makeFixture(6, { seed: 424242, anchorIndex: 1 }).input);
  assert.ok(JSON.stringify(first.vm) !== JSON.stringify(otherAnchor.vm), '换锚点 VM 须变化');

  // 换 level：条数契约与几何随之变化。
  const otherLevel = buildFootprintVM(makeFixture(2, { seed: 424242 }).input);
  assert.notEqual(otherLevel.vm.pathCount.total, first.vm.pathCount.total);
});

// ---------- 非法输入 ----------

test('非法输入：结构与语义校验一律拒绝且不产出 VM', () => {
  const base = () => makeFixture(3);
  assert.throws(() => buildFootprintVM(null), /input/);
  assert.throws(() => buildFootprintVM({ ...base().input, level: 0 }), /level/);
  assert.throws(() => buildFootprintVM({ ...base().input, level: 11 }), /level/);
  assert.throws(() => buildFootprintVM({ ...base().input, level: 1.5 }), /level/);
  assert.throws(() => buildFootprintVM({ ...base().input, level: '3' }), /level/);
  assert.throws(() => buildFootprintVM({ ...base().input, seed: 1.5 }), /seed/);
  assert.throws(() => buildFootprintVM({ ...base().input, seed: 'x' }), /seed/);
  assert.throws(() => buildFootprintVM({ ...base().input, cards: null }), /cards/);
  assert.throws(() => buildFootprintVM({ ...base().input, cards: [] }), /cards/);
  assert.throws(() => buildFootprintVM({ ...base().input, cards: base().input.cards.slice(0, 3) }), /棋盘应有/);
  const duplicated = base();
  duplicated.input.cards[1].id = duplicated.input.cards[0].id;
  assert.throws(() => buildFootprintVM(duplicated.input), /重复/);
  const noId = base();
  delete noId.input.cards[2].id;
  assert.throws(() => buildFootprintVM(noId.input), /合法 id/);
  assert.throws(() => buildFootprintVM({
    ...base().input, selectedCard: { ...base().input.selectedCard, id: 'card-999' },
  }), /不在棋盘/);
  const anchorDown = base();
  anchorDown.input.cards[anchorDown.meta.anchorIndex].isFlipped = false;
  assert.throws(() => buildFootprintVM(anchorDown.input), /锚点必须已翻开/);
  const anchorMatched = base();
  anchorMatched.input.cards[anchorMatched.meta.anchorIndex].isMatched = true;
  assert.throws(() => buildFootprintVM(anchorMatched.input), /锚点必须已翻开/);
  assert.throws(() => buildFootprintVM({
    ...base().input, partnerCardId: 'card-999',
  }), /同伴卡不在棋盘/);
  assert.throws(() => buildFootprintVM({
    ...base().input, partnerCardId: base().input.selectedCard.id,
  }), /不能是首翻锚点/);
  const partnerUp = base();
  partnerUp.input.cards[partnerUp.meta.partnerIndex].isFlipped = true;
  assert.throws(() => buildFootprintVM(partnerUp.input), /同伴卡必须背面/);
  const partnerMatched = base();
  partnerMatched.input.cards[partnerMatched.meta.partnerIndex].isMatched = true;
  assert.throws(() => buildFootprintVM(partnerMatched.input), /同伴卡必须背面/);
  assert.throws(() => buildFootprintVM({ ...base().input, direction: 'north' }), /八方向/);
  // direction 与锚点→同伴几何不符（几何为 down，谎报 up）。
  assert.throws(() => buildFootprintVM({ ...base().input, direction: 'up' }), /几何不符/);
  assert.throws(() => createDirectionLabSession({ ...base().input, durationMs: 0 }), /durationMs/);
});

// ---------- 追踪/排除状态机 ----------

test('追踪/排除：独立、互斥、未知 id 拒绝、会话间隔离', () => {
  const fixture = makeFixture(5, { seed: 900 });
  const session = createDirectionLabSession(fixture.input);
  const ids = session.getState().paths.map((path) => path.stableId);
  assert.equal(ids.length, 3);

  assert.equal(session.track(ids[0]).ok, true);
  assert.equal(session.exclude(ids[2]).ok, true);
  let byId = stateById(session.getState());
  assert.equal(byId.get(ids[0]).tracked, true);
  assert.equal(byId.get(ids[0]).excluded, false);
  assert.equal(byId.get(ids[2]).excluded, true);
  assert.equal(byId.get(ids[2]).tracked, false);
  // 未动路径不受影响（独立性）。
  assert.equal(byId.get(ids[1]).tracked, false);
  assert.equal(byId.get(ids[1]).excluded, false);

  // 同一路径上互斥：追踪已排除路径会清除排除，反之亦然。
  session.track(ids[2]);
  byId = stateById(session.getState());
  assert.equal(byId.get(ids[2]).tracked, true);
  assert.equal(byId.get(ids[2]).excluded, false);
  session.exclude(ids[2]);
  byId = stateById(session.getState());
  assert.equal(byId.get(ids[2]).excluded, true);
  assert.equal(byId.get(ids[2]).tracked, false);
  // 对其他路径无影响。
  assert.equal(byId.get(ids[0]).tracked, true);
  // untrack/unexclude 复位。
  session.untrack(ids[0]);
  session.unexclude(ids[2]);
  byId = stateById(session.getState());
  assert.equal(byId.get(ids[0]).tracked, false);
  assert.equal(byId.get(ids[2]).excluded, false);

  // 未知/非法 id。
  assert.equal(session.track('fp-99').ok, false);
  assert.equal(session.track('fp-99').reason, 'unknown-stable-id');
  assert.equal(session.exclude(42).ok, false);
  assert.equal(session.exclude(42).reason, 'stable-id-not-string');

  // 会话间隔离：A 会话的标记不串入同输入的 B 会话。
  const other = createDirectionLabSession(fixture.input);
  other.track(ids[0]);
  other.exclude(ids[1]);
  byId = stateById(session.getState());
  assert.equal(byId.get(ids[0]).tracked, false, '会话间状态不共享');
  assert.equal(byId.get(ids[1]).excluded, false);

  // 揭示后仍可追踪/排除（状态机不因揭示冻结）。
  session.advance(2000);
  assert.equal(session.track(ids[1]).ok, true);
  assert.equal(stateById(session.getState()).get(ids[1]).tracked, true);
});

// ---------- 演完后揭示 ----------

test('演完后揭示：时间轴边界、一次性回调、完成后不再推进', () => {
  const fixture = makeFixture(5, { seed: 31337 });
  const reveals = [];
  const session = createDirectionLabSession({
    ...fixture.input,
    durationMs: 1000,
    onReveal: (payload) => reveals.push(payload),
  });
  assert.equal(session.advance(999), true);
  let state = session.getState();
  assert.equal(state.phase, 'performing');
  assert.equal(state.revealed, false);
  assert.equal(state.truePathStableId, null);
  assert.equal(state.elapsedMs, 999);

  assert.equal(session.advance(1), true);
  state = session.getState();
  assert.equal(state.phase, 'complete');
  assert.equal(state.revealed, true, '演完自动揭示');
  assert.equal(state.truePathStableId, session.getTruth().truePathStableId);
  assert.equal(reveals.length, 1, '揭示回调恰一次');
  assert.equal(reveals[0].partnerCardId, session.getTruth().partnerCardId);
  assert.equal(reveals[0].truePathStableId, session.getTruth().truePathStableId);

  // 完成后 advance 不推进、不重复揭示。
  assert.equal(session.advance(500), false);
  assert.equal(session.getState().elapsedMs, 1000);
  assert.equal(reveals.length, 1);
  // 非法 advance 拒绝。
  assert.throws(() => session.advance(-1), /advance/);
  assert.throws(() => session.advance('x'), /advance/);
});

// ---------- reducedMotion 静态语义 ----------

test('reducedMotion：构造即静态终态并立即揭示', () => {
  const fixture = makeFixture(5, { seed: 5150 });
  const reveals = [];
  const session = createDirectionLabSession({
    ...fixture.input,
    reducedMotion: true,
    onReveal: (payload) => reveals.push(payload),
  });
  const state = session.getState();
  assert.equal(state.phase, 'complete');
  assert.equal(state.revealed, true);
  assert.equal(state.animated, false);
  assert.equal(state.reducedMotion, true);
  assert.equal(state.truePathStableId, session.getTruth().truePathStableId);
  assert.equal(reveals.length, 1, '静态语义构造即揭示');
  assert.equal(session.advance(10), false, '静态终态不再推进');
});

test('reducedMotion 中途切入：立即终态且不回滚已揭示状态', () => {
  const session = createDirectionLabSession({
    ...makeFixture(5, { seed: 5150 }).input,
    durationMs: 1000,
  });
  session.advance(300);
  assert.equal(session.setReduced(true), true);
  let state = session.getState();
  assert.equal(state.phase, 'complete');
  assert.equal(state.revealed, true);
  assert.equal(state.animated, false);
  assert.equal(state.elapsedMs, 300, '切入静态语义不清空时间轴');
  assert.equal(session.setReduced(true), false, '重复设置幂等');
  assert.equal(session.setReduced(false), true);
  state = session.getState();
  assert.equal(state.revealed, true, '退出静态语义不回滚揭示');
  assert.equal(state.phase, 'complete');
  assert.equal(state.animated, true);
});

// ---------- 普通第二张卡解释 ----------

test('普通第二张卡：match/mismatch 解释与零额外惩罚（揭示前后一致）', () => {
  const fixture = makeFixture(5, { seed: 60606, faceUp: [2] });
  const session = createDirectionLabSession(fixture.input);
  const partnerId = session.getTruth().partnerCardId;

  const mismatch = session.explainSecondCardSelection('card-1');
  assert.equal(mismatch.ok, true);
  assert.equal(mismatch.outcome, 'mismatch');
  assert.deepEqual(mismatch.resourceImpact, { energyDelta: 0, moveDelta: 0 });
  assert.match(mismatch.message, /不额外扣能量或步数/);

  const match = session.explainSecondCardSelection(partnerId);
  assert.equal(match.ok, true);
  assert.equal(match.outcome, 'match');
  assert.deepEqual(match.resourceImpact, { energyDelta: 0, moveDelta: 0 });

  // 会话累计资源影响恒为零：追踪/排除/解释都不产生惩罚。
  session.track(session.getState().paths[0].stableId);
  session.explainSecondCardSelection('card-1');
  assert.deepEqual(session.getState().resourceImpact, { energyDelta: 0, moveDelta: 0 });

  // 非法第二张卡。
  assert.equal(session.explainSecondCardSelection(fixture.input.selectedCard.id).reason, 'not-second-card');
  assert.equal(session.explainSecondCardSelection('card-2').reason, 'card-unavailable', '已翻开卡不可作第二张');
  assert.equal(session.explainSecondCardSelection('card-999').reason, 'unknown-card');
  assert.equal(session.explainSecondCardSelection(7).reason, 'card-id-not-string');

  // 揭示后语义一致：失配仍零额外惩罚。
  session.advance(2000);
  const after = session.explainSecondCardSelection('card-1');
  assert.equal(after.outcome, 'mismatch');
  assert.deepEqual(after.resourceImpact, { energyDelta: 0, moveDelta: 0 });
});

// ---------- 快照回放 ----------

test('快照回放：JSON 往返无损、续跑一致、揭示复现', () => {
  const fixture = makeFixture(6, { seed: 8080 });
  const reveals = [];
  const session = createDirectionLabSession({
    ...fixture.input,
    durationMs: 1000,
    onReveal: (payload) => reveals.push(payload),
  });
  session.advance(300);
  const ids = session.getState().paths.map((path) => path.stableId);
  session.track(ids[1]);
  session.exclude(ids[2]);

  const snapshot = JSON.parse(JSON.stringify(session.snapshot()));
  const restored = restoreDirectionLabSession(snapshot, {
    onReveal: (payload) => reveals.push(payload),
  });
  assert.deepEqual(restored.getState(), session.getState(), '还原会话状态逐位一致');
  assert.deepEqual(restored.getVM(), session.getVM(), '还原 VM 逐位一致');
  assert.deepEqual(restored.getTruth(), session.getTruth());
  assert.equal(reveals.length, 0, '未演完的快照还原不追溯触发揭示');

  // 续跑到演完：揭示同一真路径。
  restored.advance(700);
  assert.equal(restored.getState().revealed, true);
  assert.equal(restored.getState().phase, 'complete');
  assert.equal(restored.getState().truePathStableId, session.getTruth().truePathStableId);
  assert.equal(reveals.length, 1);

  // 完成态快照二次还原一致。
  const doneSnapshot = JSON.parse(JSON.stringify(restored.snapshot()));
  const restoredDone = restoreDirectionLabSession(doneSnapshot);
  assert.deepEqual(restoredDone.getState(), restored.getState());
  // 追踪/排除状态在完成态快照中保留。
  assert.equal(stateById(restoredDone.getState()).get(ids[1]).tracked, true);
  assert.equal(stateById(restoredDone.getState()).get(ids[2]).excluded, true);

  // reducedMotion 会话快照还原。
  const reduced = createDirectionLabSession({
    ...makeFixture(3, { seed: 9091 }).input,
    reducedMotion: true,
  });
  const reducedRestored = restoreDirectionLabSession(JSON.parse(JSON.stringify(reduced.snapshot())));
  assert.deepEqual(reducedRestored.getState(), reduced.getState());
});

test('非法快照：schema/版本/未知足迹 id/揭示矛盾一律拒绝', () => {
  const session = createDirectionLabSession(makeFixture(3, { seed: 1212 }).input);
  const snapshot = JSON.parse(JSON.stringify(session.snapshot()));
  assert.throws(() => restoreDirectionLabSession(null), /schema/);
  assert.throws(() => restoreDirectionLabSession({ ...snapshot, schema: 'x' }), /schema/);
  assert.throws(() => restoreDirectionLabSession({ ...snapshot, version: '0.0.0' }), /版本/);
  assert.throws(() => restoreDirectionLabSession({ ...snapshot, state: null }), /state/);
  assert.throws(() => restoreDirectionLabSession({
    ...snapshot, state: { ...snapshot.state, tracked: ['fp-99'] },
  }), /未知足迹/);
  // 未演完却声称已揭示 → 不一致。
  assert.throws(() => restoreDirectionLabSession({
    ...snapshot, state: { ...snapshot.state, revealed: true },
  }), /未演完/);
  // 已演完却声称未揭示 → 不一致。
  const done = createDirectionLabSession({
    ...makeFixture(3, { seed: 1212 }).input,
    durationMs: 500,
  });
  done.advance(500);
  const doneSnapshot = JSON.parse(JSON.stringify(done.snapshot()));
  assert.throws(() => restoreDirectionLabSession({
    ...doneSnapshot, state: { ...doneSnapshot.state, revealed: false },
  }), /不一致/);
});



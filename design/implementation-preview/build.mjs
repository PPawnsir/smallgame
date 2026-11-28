// 完全离线预览构建：编译并实际调用 shared/view-models.ts，再把 VM 与组件 WXSS
// 内联进 index.html。图片始终引用 miniprogram/assets 下的本地 PNG；不访问网络。
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(root, '../..');
const require = createRequire(import.meta.url);

function loadSharedRuntime() {
  const runtime = mkdtempSync(path.join(root, '.runtime-'));
  const entry = path.join(project, 'miniprogram/components/shared/view-models.ts');
  const atlasEntry = path.join(project, 'miniprogram/utils/pet-atlas.ts');
  const tsc = path.join(project, 'node_modules/typescript/bin/tsc');
  const result = spawnSync(process.execPath, [
    tsc,
    entry,
    atlasEntry,
    '--ignoreConfig',
    '--target', 'ES2020',
    '--module', 'commonjs',
    '--outDir', runtime,
    '--skipLibCheck',
    '--esModuleInterop',
  ], { cwd: project, stdio: 'inherit' });
  if (result.status !== 0) {
    rmSync(runtime, { recursive: true, force: true });
    throw new Error(`shared VM 编译失败（tsc exit ${String(result.status)}）`);
  }
  return {
    runtime,
    viewModels: require(path.join(runtime, 'components/shared/view-models.js')),
    layoutRpx: require(path.join(runtime, 'components/shared/layout-rpx.js')),
    game: require(path.join(runtime, 'utils/game.js')),
    challenge: require(path.join(runtime, 'utils/challenge.js')),
    pets: require(path.join(runtime, 'utils/pets.js')),
    petSkills: require(path.join(runtime, 'utils/pet-skills.js')),
    petAtlas: require(path.join(runtime, 'utils/pet-atlas.js')),
    mobileLayout: require(path.join(runtime, 'utils/mobile-layout.js')),
  };
}

function matchNextPair(game, api) {
  const card = game.cards.find((item) => !item.isMatched && !game.selectedIds.includes(item.id));
  if (!card) throw new Error('没有可配对的卡片');
  const pair = game.cards.filter((item) => item.symbol === card.symbol && !item.isMatched);
  return api.game.selectCard(api.game.selectCard(game, pair[0].id), pair[1].id);
}

function selectNextMismatch(game, api) {
  const remaining = game.cards.filter((item) => !item.isMatched && !game.selectedIds.includes(item.id));
  const first = remaining[0];
  const second = remaining.find((item) => item.symbol !== first.symbol);
  return api.game.selectCard(api.game.selectCard(game, first.id), second.id);
}

function buildScene(api, options) {
  const { config, game, width, height } = options;
  const layout = api.mobileLayout.computeGameLayout({
    viewportWidth: width,
    viewportHeight: height,
    rows: config.rows,
    columns: config.columns,
    cardCount: config.rows * config.columns,
    scene: options.scene ?? 'playing',
    fillAvailableHeight: true,
  });
  const layoutRpx = api.layoutRpx.buildLayoutRpx(layout);
  const progress = options.progress ?? { unlockedLevel: 10 };
  const bestScores = options.bestScores ?? {};
  const bestRecords = options.bestRecords ?? {};
  // petMeta fixtures 显式传给真实 shared VM（不依赖页面模块作用域状态）：
  // - 空：新档无宠物（companion 空位 + game-actions 静态「暂无伙伴」状态位，
  //   不默认蒲瞳、局中无结识入口）；
  // - L1 首通 40 碎片：图鉴蒲瞳可兑换（40 价格）；
  // - 兑换后：已拥有并携带蒲瞳（主 CTA 恢复宠物提示）。
  const petMeta = options.petMeta ?? null;
  const petCollection = api.viewModels.buildPetCollectionViewModel(
    petMeta ?? api.pets.createPetMeta(),
    progress.unlockedLevel,
  );
  const atlasItems = api.petAtlas.buildPetAtlasItems(petCollection);
  const atlasDetail = api.petAtlas.resolvePetAtlasItem(
    atlasItems,
    options.atlasSelectedPetId,
  );
  // 营地（camp）输入：awardedFragments/firstClear/bestScoreRewarded 一律来自
  // 真实 applyLevelReward 的结算结果；camp VM 经 buildPetCollectionCampProperties
  // 真函数格式化（营地只展示，不自行结算、不重复发奖）。flow=true 的场景
  // 额外渲染交互链 data-flow 锚点（close/继续下一关/成功继续）。
  const campInput = options.camp ?? null;
  return {
    id: options.id,
    title: options.title,
    width,
    height,
    config,
    layout,
    layoutRpx,
    camp: campInput
      ? api.viewModels.buildPetCollectionCampProperties(campInput, campInput.hasNext === true)
      : null,
    flow: options.flow === true,
    hud: api.viewModels.buildHudViewModel(game, config, layoutRpx),
    actions: api.viewModels.buildActionsViewModel(game, layoutRpx, petMeta),
    companion: api.viewModels.buildCompanionGuide(game, layoutRpx, petMeta),
    board: api.viewModels.buildMemoryBoard(game, layoutRpx),
    levelSelect: api.viewModels.buildLevelSelectViewModel(
      progress,
      bestScores,
      bestRecords,
      config.level,
      layoutRpx,
      options.selectVisible === true,
    ),
    result: api.viewModels.buildResultViewModel(
      game,
      config,
      layoutRpx,
      options.resultVisible === true,
    ),
    petCollection,
    atlas: {
      mode: options.atlasMode ?? 'list',
      items: atlasItems,
      detail: atlasDetail,
      confirmingPetId: options.atlasConfirmingPetId ?? '',
      success: options.atlasSuccess ?? null,
    },
    petCollectionVisible: options.petCollectionVisible === true,
  };
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function styles(values) {
  return Object.entries(values).map(([key, value]) => `${key}:${value}`).join(';');
}

function asset(src) {
  return `../../miniprogram${src}`;
}

function renderHud(scene) {
  const { hud, layout } = scene;
  return `<div class="stage-component"><div class="mm-theme hud ${hud.compact ? 'hud--dense' : ''}" style="${styles({
    top: `${layout.paddingTop}px`, left: `${layout.contentLeft}px`, width: `${layout.contentWidth}px`,
    'min-height': `${layout.hud.height}px`,
  })}">
    <div class="hud-topbar" style="gap:${layout.hud.gapX}px">
      <div class="hud-level-trigger" role="button" aria-label="打开选关弹层">
        <div class="hud-level-medallion mm-numeric">L${hud.level}</div>
        <div class="hud-level-copy"><div class="hud-level-name" style="font-size:${layout.hud.primaryFontSize}px">${esc(hud.islandName)}</div>
        <div class="hud-level-action" style="font-size:${layout.hud.secondaryFontSize}px">${esc(hud.levelLabel)} · 选择岛屿</div></div>
        <div class="hud-chevron" aria-hidden="true">›</div>
      </div>
      <div class="hud-world-mark hud-audio-trigger" role="button" aria-label="打开声音设置，浮岛晨息与游戏音效"><div class="hud-world-glyph" aria-hidden="true">♫</div><div class="hud-world-copy">
        <div class="hud-world-name">声音设置</div><div class="hud-world-sub">浮岛晨息 · 音效</div></div></div>
    </div>
    <div class="hud-timer-row" aria-label="本局时间与轻量状态" style="margin-top:${layout.hud.gapX}px;gap:${layout.hud.gapX}px">
      <div class="hud-time-block"><div class="hud-clock-ring" aria-hidden="true"><span class="hud-clock-glyph">🕐</span></div>
        <div class="hud-time-copy"><div class="hud-time-kicker ${hud.compact ? 'mm-compact-text--dense' : 'mm-compact-text'}">剩余时间</div>
        <div class="mm-time-focus mm-numeric ${hud.compact ? 'mm-time-focus--dense' : ''}">${esc(hud.timeText)}</div></div></div>
      <div class="hud-light-stats">
        ${[['步数', hud.movesText], ['星光', hud.scoreText], ['连击', hud.streakText]].map(([label, value], index) => `${index ? '<div class="hud-light-sep" aria-hidden="true"></div>' : ''}<div class="hud-light-stat" aria-label="${label} ${esc(value)}"><span class="hud-light-label" style="font-size:${layout.hud.secondaryFontSize}px">${label}</span><span class="hud-light-value mm-numeric" style="font-size:${layout.hud.primaryFontSize}px">${esc(value)}</span></div>`).join('')}
      </div>
    </div>
  </div></div>`;
}

function renderCompanion(scene) {
  const { companion, layout } = scene;
  if (layout.companion.height <= 0) return '';
  const region = `<div class="companion-region" style="${styles({ top: `${layout.companion.top}px`, left: `${layout.companion.left}px`, width: `${layout.companion.width}px`, height: `${layout.companion.height}px` })}">`;
  if (!companion.hasPet) {
    // 与 companion-guide/index.wxml 同构：无宠物 = 空宠物位（虚线圆位 + ◇），
    // 不渲染蒲瞳 PNG；气泡为「眉题 + 单行静态提示」紧凑结构
    // （companion-speech--empty，长引导句只保留在 aria-label）。
    // 局中无结识点击入口（静态提示非按钮，结识与携带由通关后营地承接）。
    return `${region}<div class="mm-theme companion companion--empty" aria-label="空宠物位与暂无伙伴提示">
      <div class="companion-perch" aria-hidden="true"><div class="companion-perch-shadow"></div>
        <div class="companion-empty-slot ${companion.compact ? 'companion-empty-slot--dense' : ''}"><span class="companion-empty-glyph">◇</span></div></div>
      <div class="mm-companion-bubble companion-speech ${companion.compact ? 'companion-speech--dense' : ''} companion-speech--empty" aria-label="${esc(companion.guide)}">
        <div class="companion-name" aria-hidden="true"><span class="companion-name-text">空宠物位</span><span class="companion-name-tag">EMPTY SEAT</span></div>
        <div class="companion-empty-hint"><span class="companion-empty-hint-text">暂无伙伴 · 通关后结识</span></div>
      </div>
    </div></div>`;
  }
  return `${region}<div class="mm-theme companion companion--${esc(companion.petId)} companion--skill-${esc(companion.skillKind)}" aria-label="${esc(companion.petName)}陪伴引导">
      <div class="companion-perch" aria-hidden="true"><div class="companion-perch-shadow"></div>
        <img class="mm-companion-pet companion-pet companion-pet--${esc(companion.petId)} companion-pet--face-${esc(companion.petFacing)} ${companion.compact ? 'companion-pet--dense' : ''}" src="${asset(companion.petImage)}" alt="" /></div>
      <div class="mm-companion-bubble companion-speech ${companion.compact ? 'companion-speech--dense' : ''} ${companion.directionLabel ? 'companion-speech--direction' : ''}" aria-label="${esc(companion.petName)}说：${esc(companion.guide)}">
        <div class="companion-name" aria-hidden="true"><span class="companion-name-text">${esc(companion.petName)}</span><span class="companion-name-tag">${esc(companion.skillName)}</span></div>
        <div class="companion-text">${esc(companion.guide)}</div>
        ${companion.directionLabel ? `<div class="companion-direction" aria-label="逗号尾朝向${esc(companion.directionLabel)}"><span class="companion-direction-arrow" aria-hidden="true">${esc(companion.directionArrow)}</span><span class="companion-direction-label">${esc(companion.directionLabel)}</span></div>` : ''}
      </div>
    </div></div>`;
}

function renderCard(card, board, index, grid) {
  const classes = [
    'mm-card', 'board-card', card.faceUp ? 'board-card--up' : 'board-card--down',
    card.selected ? 'mm-card--selected board-card--selected' : '',
    card.hint ? 'mm-card--hint board-card--hint' : '',
    card.mismatch ? 'mm-card--mismatch board-card--mismatch' : '',
    card.matched ? 'mm-card--matched board-card--matched' : '',
    card.preview ? 'board-card--preview' : '',
    card.candidate ? 'board-card--candidate' : '',
    card.directionAnchor ? 'board-card--direction-anchor' : '',
    card.precise ? 'board-card--precise' : '',
    card.skillAnchor ? 'board-card--skill-anchor' : '',
  ].filter(Boolean).join(' ');
  const content = card.faceUp
    ? `${card.image ? `<img class="board-card-fruit" src="${asset(card.image)}" alt="${esc(card.symbol)}" />` : `<span class="board-card-symbol">${esc(card.symbol)}</span>`}${card.matched ? '<div class="board-match-badge" aria-hidden="true">✓</div>' : ''}`
    : '<div class="board-card-back" aria-hidden="true"><div class="board-back-mark"><div class="board-mark-dot board-mark-dot--a"></div><div class="board-mark-dot board-mark-dot--b"></div></div></div>';
  const stateLabel = card.candidate ? '未翻开，蒲瞳候选区域'
    : card.matched ? '已匹配'
      : card.directionAnchor ? '已翻开，逗号尾方向锚点'
        : card.precise ? '已翻开，团翼仔精准一对'
          : card.faceUp ? '已翻开' : '未翻开，双生纹卡背';
  const skillOverlay = `${card.candidate ? '<div class="board-candidate-region" aria-hidden="true"><div class="board-candidate-corner board-candidate-corner--a"></div><div class="board-candidate-corner board-candidate-corner--b"></div><span class="board-candidate-label">候选</span></div>' : ''}${card.precise ? '<div class="board-precise-pair" aria-hidden="true"><span class="board-precise-glyph">✥</span><span class="board-precise-label">精准一对</span></div>' : ''}`;
  return `<div data-card-id="${esc(card.id)}" class="${classes}" role="button" aria-disabled="${!board.interactive || card.matched}" aria-label="第${index + 1}张卡片，${stateLabel}" style="${styles({
    width: `${grid.cardWidth}px`, height: `${grid.cardHeight}px`,
    'font-size': `${grid.cardFontSize}px`, 'border-radius': `${grid.cardBorderRadius}px`,
  })}">${content}${skillOverlay}</div>`;
}

function renderBoardSkill(skill) {
  if (skill.kind !== 'direction') return '';
  return `<div class="board-direction-compass" data-direction="${esc(skill.direction)}" data-row-delta="${skill.rowDelta}" data-column-delta="${skill.columnDelta}" aria-label="${esc(skill.label)}">
    <div class="board-compass-ring" aria-hidden="true"><span class="board-compass-north">N</span><span class="board-compass-arrow">${esc(skill.arrow)}</span></div>
    <div class="board-direction-copy"><span class="board-direction-label">${esc(skill.directionLabel)}</span><span class="board-direction-distance">${skill.footprintCount} 步</span></div>
    <div class="board-footprint-trail" aria-hidden="true">${skill.footprints.map(() => '<span class="board-footprint">⌁</span>').join('')}</div>
  </div>`;
}

function renderBoard(scene) {
  const { board, layout } = scene;
  const grid = layout.board;
  // 与 memory-board/index.wxml 同构：配对进度是 board-table 直系子层
  //（felt 之外的独立深绿桌框进度带），不再嵌在浅绿 felt 内。
  return `<div class="table-region" style="${styles({ top: `${layout.table.top}px`, left: `${layout.table.left}px`, width: `${layout.table.width}px`, height: `${layout.table.height}px` })}">
    <div class="mm-theme board-root" style="width:${layout.contentWidth}px" aria-label="记忆浮岛游戏桌，${board.rows}行${board.columns}列，共${board.cards.length}张卡片">
      <div class="mm-table mm-table-rim board-table"><div class="board-caption" aria-hidden="true"><div class="board-caption-mark"><div class="board-caption-dot board-caption-dot--a"></div><div class="board-caption-dot board-caption-dot--b"></div></div><span class="board-caption-text">MEMORY GROVE</span></div>
        <div class="mm-table-felt board-felt"><div class="board-safe">
          ${['a', 'b'].map((corner) => `<div class="board-corner board-corner--${corner}" aria-hidden="true"><div class="board-corner-leaf board-corner-leaf--a"></div><div class="board-corner-leaf board-corner-leaf--b"></div></div>`).join('')}
          <div class="board-grid board-grid--skill-${esc(board.skill.kind)} ${board.interactive ? '' : 'board-grid--locked'}" data-skill-kind="${esc(board.skill.kind)}" style="${styles({
            width: `${grid.width}px`, height: `${grid.height}px`,
            'grid-template-columns': `repeat(${board.columns}, ${grid.cardWidth}px)`,
            'grid-auto-rows': `${grid.cardHeight}px`, 'column-gap': `${grid.gapX}px`, 'row-gap': `${grid.gapY}px`,
          })}" role="group" aria-label="记忆卡片${board.progress.totalPairs}对，已配对${board.progress.matchedPairs}对">
            ${renderBoardSkill(board.skill)}${board.cards.map((card, index) => renderCard(card, board, index, grid)).join('')}
          </div>
        </div></div>
        <div class="board-progress"><span class="board-progress-text mm-numeric">${esc(board.progress.progressText)}</span><div class="board-progress-pips" aria-hidden="true">${board.progress.pips.map((pip) => `<div class="board-pip ${pip ? 'board-pip--on' : ''}"></div>`).join('')}</div></div>
      </div>
    </div></div>`;
}

function renderActions(scene) {
  const { actions, layout } = scene;
  const shell = `<div class="stage-component"><div class="mm-theme actions ${actions.compact ? 'actions--dense' : ''}" style="${styles({
    top: `${layout.primaryAction.top}px`, left: `${layout.primaryAction.left}px`, width: `${layout.primaryAction.width}px`,
    height: `${layout.primaryAction.height}px`, 'font-size': `${layout.primaryAction.fontSize}px`, gap: `${layout.hud.gapX}px`,
  })}">`;
  if (!actions.hasPet) {
    // 与 game-actions/index.wxml 同构：无宠物 = 主 CTA 区域改为静态
    // 「暂无伙伴」状态位（非按钮、不可点、不抛 meet/hint；不是禁用假按钮）；
    // 结识与携带统一由通关后营地承接，局中唯一可点操作只剩重开。
    return `${shell}<div class="actions-status actions-status--empty" aria-label="暂无伙伴 · 通关后可在营地结识与配置">
    <div class="actions-status-icon" aria-hidden="true">◇</div><div class="actions-status-copy"><div class="actions-status-title">暂无伙伴</div><div class="actions-status-caption ${actions.compact ? 'mm-compact-text--dense' : 'mm-compact-text'}">通关后到营地配置出战伙伴</div></div></div>
    <div class="mm-cta-secondary actions-reset" role="button" aria-label="重开本关"><span class="actions-reset-glyph" aria-hidden="true">↻</span><span>${esc(actions.resetLabel)}</span></div>
  </div></div>`;
  }
  const glyph = actions.skillKind === 'direction' ? '➤' : actions.skillKind === 'reveal' ? '✥' : '▦';
  return `${shell}<div class="mm-cta-primary actions-hint actions-hint--${esc(actions.skillKind)} actions-hint--state-${esc(actions.hintState)} ${actions.hintDisabled ? 'actions-hint--disabled' : ''}" data-pet-id="${esc(actions.petId)}" data-skill-kind="${esc(actions.skillKind)}" data-hint-state="${esc(actions.hintState)}" role="button" aria-disabled="${actions.hintDisabled}" aria-label="${esc(actions.hintAriaLabel)}">
    <div class="actions-hint-icon" aria-hidden="true"><img class="actions-hint-pet" src="${asset(actions.petImage)}" alt="" /><span class="actions-hint-skill-glyph">${glyph}</span></div><div class="actions-hint-copy"><div class="actions-hint-title">${esc(actions.hintLabel)}</div><div class="actions-hint-caption ${actions.compact ? 'mm-compact-text--dense' : 'mm-compact-text'}">${esc(actions.hintCaption)}</div></div><div class="actions-hint-charge mm-numeric">${esc(actions.hintChargeText)}</div></div>
    <div class="mm-cta-secondary actions-reset" role="button" aria-label="重开本关"><span class="actions-reset-glyph" aria-hidden="true">↻</span><span>${esc(actions.resetLabel)}</span></div>
  </div></div>`;
}

function renderLevelSelect(scene) {
  const vm = scene.levelSelect;
  if (!vm.visible) return '';
  const overlay = scene.layout.overlays.levelSelect;
  // 与 level-select-dialog/index.wxml 同构：主题关闭徽章（深绿圆底 + 浅金细边 +
  // 暖白 X 线段 + 双生叶点饰）与显式两列 CSS Grid 轨道（不用 flex-wrap 模拟列）。
  return `<div class="mm-theme level-select-overlay" role="dialog" aria-modal="true" aria-label="选择浮岛关卡，共10关，已解锁${vm.unlockedCount}关">
    <div class="mm-dialog level-panel" style="${styles({ width: `${overlay.width}px`, top: `${overlay.top}px`, left: `${overlay.left}px`, padding: `${overlay.padding}px` })}">
      <div class="level-heading" style="height:${overlay.headerHeight}px"><div class="level-title-wrap"><div class="level-eyebrow">FLOATING ATLAS</div><div class="level-title" style="font-size:${overlay.headerFontSize}px">选择一座浮岛</div><div class="level-progress mm-numeric">${esc(vm.progressText)} · 总星光 ${esc(vm.totalStarlightText)}</div></div>
        <div class="mm-dialog-close level-close" role="button" aria-label="关闭选关弹层" style="width:${overlay.closeTargetPx}px;height:${overlay.closeTargetPx}px"><div class="level-close-badge" aria-hidden="true"><div class="level-close-x level-close-x--a"></div><div class="level-close-x level-close-x--b"></div><div class="level-close-leaf level-close-leaf--a"></div><div class="level-close-leaf level-close-leaf--b"></div></div></div></div>
      <div class="level-route" aria-hidden="true">${['a', 'b', 'c'].map((dot) => `<div class="level-route-dot level-route-dot--${dot}"></div>`).join('')}</div>
      <div class="level-grid" role="radiogroup" aria-label="10个浮岛挑战关卡" style="${styles({
        'grid-template-columns': `repeat(2, ${overlay.grid.itemWidth}px)`,
        'grid-auto-rows': `${overlay.grid.itemHeight}px`, 'column-gap': `${overlay.grid.gapX}px`, 'row-gap': `${overlay.grid.gapY}px`,
      })}">${vm.levels.map((item) => `<div data-level="${item.level}" class="level-option ${item.active ? 'level-option--current' : ''} ${item.locked ? 'level-option--locked' : ''}" role="radio" aria-checked="${item.active}" aria-disabled="${item.locked}" aria-label="第${item.level}关${esc(item.islandName)}${item.pairCount}对${esc(item.timeLimitText)}${item.locked ? '未解锁' : '已解锁'}" style="${styles({
        width: `${overlay.grid.itemWidth}px`, height: `${overlay.grid.itemHeight}px`, 'font-size': `${overlay.grid.itemFontSize}px`,
      })}"><div class="level-number">L${item.level}</div><div class="level-info"><div class="level-info-main">${item.pairCount} 对 · ${esc(item.timeLimitText)}</div><div class="level-info-best ${item.locked ? '' : 'level-info-best--lit'}">${item.locked ? '通关前一岛唤醒' : `★ ${esc(item.bestScoreText)} · ${esc(item.bestRecordText)}`}</div></div><div class="level-state" aria-hidden="true">${item.locked ? '🔒' : item.active ? '✦' : '★'}</div></div>`).join('')}</div>
      ${overlay.footerHeight > 0 ? `<div class="level-footer" style="height:${overlay.footerHeight}px"><div class="level-total"><span class="level-total-star" aria-hidden="true">★</span><div class="level-total-copy"><div class="level-total-kicker">ISLAND STARLIGHT</div><div class="level-total-value mm-numeric">${esc(vm.totalStarlightText)} 星光</div></div></div><div class="level-footer-rule"><div>每座岛记录最佳成绩</div><div>通关后唤醒下一座浮岛</div></div></div>` : ''}
    </div></div>`;
}

function renderResult(scene) {
  const vm = scene.result;
  if (!vm.visible) return '';
  const overlay = scene.layout.overlays.result;
  // 与 result-dialog/index.wxml 同构：统一 result-action 基类（同高/同圆角/
  // 同对齐/同阴影结构），--primary 金 / --secondary 薄荷只换配色与描边。
  // 胜局附加「去营地」(camp)：胜后结识与配置意图（兑换/携带在营地图鉴内承接）。
  const button = (options) => `<div class="result-action ${options.modifier}"${options.flow ? ` data-flow="${options.flow}"` : ''} role="button" aria-label="${esc(options.aria)}" style="${styles({ height: `${overlay.buttonHeight}px`, 'font-size': `${overlay.buttonFontSize}px` })}">${esc(options.label)}</div>`;
  return `<div class="mm-theme result-overlay" role="alertdialog" aria-modal="true" aria-label="${esc(vm.title)}">
    <div class="mm-dialog result-panel" style="${styles({ width: `${overlay.width}px`, top: `${overlay.top}px`, left: `${overlay.left}px`, padding: `${overlay.padding}px` })}">
      <div class="result-title ${vm.won ? 'result-title--won' : 'result-title--lost'}" style="font-size:${overlay.titleFontSize}px">${esc(vm.title)}</div>
      <div class="result-subtitle">${esc(vm.subtitle)}</div>
      <div class="result-stars" aria-label="获得${vm.stars}颗星">${[0, 1, 2].map((index) => `<span class="result-star ${index < vm.stars ? 'result-star--on' : ''}" aria-hidden="true">★</span>`).join('')}</div>
      ${vm.won ? `<div class="result-score"><div class="result-score-kicker">STARLIGHT</div><div class="result-score-value mm-numeric">${esc(vm.finalScoreText)}</div></div>` : ''}
      <div class="result-stats">${vm.stats.map((stat, index) => `<div class="result-stat" style="${styles({ height: `${overlay.statRowHeight}px`, 'font-size': `${overlay.statRowFontSize}px`, ...(index < vm.stats.length - 1 ? { 'margin-bottom': `${overlay.statGapY}px` } : {}) })}"><div class="result-stat-label">${esc(stat.label)}</div><div class="result-stat-value mm-numeric">${esc(stat.value)}</div></div>`).join('')}</div>
      <div class="result-actions ${vm.won && vm.hasNext ? 'result-actions--camp' : ''}" style="gap:${overlay.buttonGapX}px">
        ${vm.won && vm.hasNext ? button({ modifier: 'result-action--primary', aria: '进入下一关', label: '下一关' }) : ''}
        ${vm.won && !vm.hasNext ? button({ modifier: 'result-action--primary', aria: '重玩本关', label: '重玩' }) : ''}
        ${!vm.won ? button({ modifier: 'result-action--primary', aria: '重试本关', label: '重试' }) : ''}
        ${vm.won && vm.hasNext ? button({ modifier: 'result-action--secondary', aria: '重试本关', label: '重试' }) : ''}
        ${vm.won ? button({ modifier: 'result-action--secondary result-action--camp', aria: '去营地结识与配置宠物', label: '去营地', flow: scene.flow ? 'camp' : null }) : ''}
        ${button({ modifier: 'result-action--secondary', aria: '去选关', label: '选关' })}
      </div>
    </div></div>`;
}

function renderPetSuccess(scene) {
  const success = scene.atlas.success;
  const overlay = scene.layout.overlays.petCollection;
  const grid = overlay.grid;
  return `<div class="mm-theme pet-collection-overlay pet-success-overlay" role="alertdialog" aria-modal="true" aria-label="${esc(success.announcement)}" aria-live="polite">
    <div class="mm-dialog pet-panel pet-success-panel" style="${styles({ width: `${overlay.width}px`, height: `${overlay.height}px`, top: `${overlay.top}px`, left: `${overlay.left}px`, padding: `${overlay.padding}px` })}">
      <div class="pet-success-badge" aria-hidden="true">✓</div><div class="pet-eyebrow">NEW MEMORY FRIEND</div><div class="pet-success-title">结识成功</div>
      <img class="pet-success-image" src="${asset(success.image)}" alt="${esc(success.name)}的新伙伴形象" /><div class="pet-success-name">${esc(success.name)}</div>
      <div class="pet-success-line">${esc(success.line)}</div><div class="pet-success-carry">已自动携带 · 新的旅程由 TA 陪你</div>
      <div class="pet-action pet-action--primary pet-success-continue"${scene.flow ? ' data-flow="success-continue"' : ''} role="button" aria-label="关闭结识成功反馈并返回游戏" style="height:${grid.buttonHeight}px;font-size:${grid.buttonFontSize}px">继续旅程</div>
    </div></div>`;
}

function renderPetDetail(scene) {
  const grid = scene.layout.overlays.petCollection.grid;
  const atlas = scene.atlas.detail;
  const item = scene.petCollection.pets.find((entry) => entry.petId === atlas?.petId);
  if (!atlas || !item) throw new Error('详情场景缺少真实 selected atlas item');
  const confirming = scene.atlas.confirmingPetId === item.petId;
  const size = { width: `${grid.actionWidth}px`, height: `${grid.buttonHeight}px`, 'font-size': `${grid.buttonFontSize}px` };
  let action = `<div class="pet-state" style="font-size:${grid.statusFontSize}px">${esc(atlas.stateLabel)}</div>`;
  if (item.status === 'redeemable') {
    action = `<div class="pet-action pet-action--primary" data-pet-id="${esc(item.petId)}" data-action="${confirming ? 'confirm' : 'prepare'}" role="button" aria-label="兑换${esc(item.name)}，消耗${esc(item.fragmentCostText)}" style="${styles(size)}">${confirming ? '确认兑换' : '结识'}</div>`;
  } else if (item.status === 'owned') {
    action = `<div class="pet-action pet-action--secondary" data-pet-id="${esc(item.petId)}" role="button" aria-label="携带${esc(item.name)}" style="${styles(size)}">携带</div>`;
  } else if (item.status === 'carried') {
    action = `<div class="pet-state pet-state--carried" aria-label="${esc(item.name)}正在携带" style="${styles(size)}">${esc(item.statusText)}</div>`;
  }
  return `<div class="pet-atlas-detail"><div class="pet-detail-card" data-pet-id="${esc(item.petId)}">
    <div class="pet-detail-heading">
      <div class="pet-figure pet-detail-figure" aria-hidden="true" style="${styles({ width: `${grid.imageSize}px`, height: `${grid.imageSize}px` })}"><img class="pet-figure-image" src="${asset(atlas.image)}" alt="" /></div>
      <div class="pet-detail-identity"><div class="pet-name">${esc(item.name)}</div><div class="pet-atlas-status pet-atlas-status--${atlas.atlasStatus}">${esc(atlas.stateLabel)}</div><div class="pet-personality">${esc(atlas.personality)}</div></div></div>
    <div class="pet-detail-copy">${esc(atlas.detail)}</div><div class="pet-meet-line" aria-label="${esc(item.name)}的结识台词：${esc(atlas.meetLine)}">“${esc(atlas.meetLine)}”</div>
    <div class="pet-detail-terms"><div class="pet-cost mm-numeric" style="font-size:${grid.statusFontSize}px">结识价格：${esc(item.fragmentCostText)}</div><div class="pet-prereq" style="font-size:${grid.statusFontSize}px">前置条件：需通关第 ${item.requiredCompletedLevel} 关</div></div>
    ${confirming ? `<div class="pet-confirm" role="status"><div class="pet-confirm-title">确认结识${esc(item.name)}？</div><div class="pet-confirm-copy">将使用 ${esc(item.fragmentCostText)}；通关第 ${item.requiredCompletedLevel} 关的前置条件已展示。</div></div>` : ''}
    <div class="pet-detail-actions">${confirming ? `<div class="pet-action pet-action--cancel" data-action="cancel" role="button" aria-label="取消兑换${esc(item.name)}，不消耗碎片" style="${styles(size)}">再想想</div>` : ''}<div class="pet-side">${action}</div></div>
  </div></div>`;
}

function renderPetRows(scene) {
  const grid = scene.layout.overlays.petCollection.grid;
  return scene.petCollection.pets.map((item) => {
    const atlas = scene.atlas.items.find((entry) => entry.petId === item.petId);
    if (!atlas) throw new Error(`图鉴缺少 ${item.petId} 的真实 atlas VM`);
    return `<div data-atlas-pet-id="${esc(item.petId)}" class="pet-item pet-item--${item.status} pet-item--atlas-${atlas.atlasStatus}" role="listitem" aria-label="${esc(item.ariaLabel)}" style="${styles({ width: `${grid.itemWidth}px`, height: `${grid.itemHeight}px`, 'font-size': `${grid.itemFontSize}px` })}">
      <div class="pet-row-open" data-pet-id="${esc(item.petId)}" data-action="detail" role="button" aria-label="${esc(atlas.ariaLabel)}，查看详情">
        <div class="pet-figure" aria-hidden="true" style="${styles({ width: `${grid.imageSize}px`, height: `${grid.imageSize}px` })}"><img class="pet-figure-image" src="${asset(atlas.image)}" alt="" style="object-fit:contain" /></div>
        <div class="pet-info"><div class="pet-name">${esc(item.name)}</div><div class="pet-atlas-status pet-atlas-status--${atlas.atlasStatus}" style="font-size:${grid.statusFontSize}px">${esc(atlas.stateLabel)}</div><div class="pet-cost mm-numeric" style="font-size:${grid.statusFontSize}px">${esc(item.fragmentCostText)}</div><div class="pet-prereq" style="font-size:${grid.statusFontSize}px">需通关第 ${item.requiredCompletedLevel} 关</div></div>
        <div class="pet-row-chevron" aria-hidden="true">›</div>
      </div>
    </div>`;
  }).join('');
}

function renderPetCollection(scene) {
  if (!scene.petCollectionVisible) return '';
  if (scene.atlas.success !== null) return renderPetSuccess(scene);
  const vm = scene.petCollection;
  const camp = scene.camp;
  const overlay = scene.layout.overlays.petCollection;
  const grid = overlay.grid;
  const bodyHeight = grid.rows * grid.itemHeight + (grid.rows - 1) * grid.gapY;
  const body = scene.atlas.mode === 'detail'
    ? renderPetDetail(scene)
    : `<div class="pet-grid" role="list" aria-label="宠物图鉴列表，共${vm.pets.length}只" style="${styles({
      'grid-template-columns': `repeat(${grid.columns}, ${grid.itemWidth}px)`,
      'grid-auto-rows': `${grid.itemHeight}px`, 'column-gap': `${grid.gapX}px`, 'row-gap': `${grid.gapY}px`,
    })}">${renderPetRows(scene)}</div>`;
  // camp 关间营地与 pet-collection-dialog/index.wxml 同构：标题/眉题来自 camp VM，
  // 面板高度 = 基础高度 + 奖励摘要行(balanceHeight) + 间距(grid.gapY) + CTA
  // (grid.buttonHeight) − 被替换的页脚(footerHeight + footerGap=padding)；
  // 页脚整块替换为「继续下一关」主 CTA（几何复用按钮高/字号）。
  // 详情态返回重排：返回不在卡片顶部——面板高度与 top 同步扩展
  // gapY + buttonHeight（底边不变），camp 页脚内「返回营地」次级操作叠在
  // 金色主 CTA 上方；atlas/readonly 详情在内容区与信息页脚之间渲染
  // 「返回列表」整行次级操作（与组件 WXML 逐字同构）。
  const detailVisible = scene.atlas.mode === 'detail';
  const detailExpand = detailVisible ? grid.gapY + grid.buttonHeight : 0;
  const panelHeight = camp
    ? overlay.height + overlay.balanceHeight + grid.gapY + grid.buttonHeight
      - overlay.footerHeight - (overlay.footerHeight > 0 ? overlay.padding : 0) + detailExpand
    : overlay.height + detailExpand;
  const panelTop = overlay.top - detailExpand;
  const backButton = (label, extraClass) => `<div class="pet-action pet-action--back ${extraClass}" data-action="back" role="button" aria-label="返回宠物列表" style="${styles({ height: `${grid.buttonHeight}px`, 'font-size': `${grid.buttonFontSize}px` })}"><span class="pet-back-arrow" aria-hidden="true">‹</span><span class="pet-back-copy">${label}</span></div>`;
  const title = camp ? camp.title : '宠物图鉴';
  const eyebrow = camp ? camp.eyebrow : 'MEMORY PETS';
  const footer = camp
    ? `<div class="pet-camp-footer">${detailVisible ? backButton('返回营地', 'pet-camp-back') : ''}${camp.hasNext ? `<div class="pet-action pet-action--primary pet-camp-continue"${scene.flow ? ' data-flow="camp-next"' : ''} role="button" aria-label="${esc(camp.continueAriaLabel)}" style="height:${grid.buttonHeight}px;font-size:${grid.buttonFontSize}px">${esc(camp.continueLabel)}</div>` : ''}</div>`
    : `${detailVisible ? `<div class="pet-detail-footer">${backButton('返回列表', 'pet-detail-back')}</div>` : ''}${overlay.footerHeight > 0 ? `<div class="pet-footer" style="height:${overlay.footerHeight}px"><div class="pet-footer-copy">首次通关与刷新最佳成绩可获得记忆碎片</div></div>` : ''}`;
  return `<div class="mm-theme pet-collection-overlay" role="dialog" aria-modal="true" aria-label="${esc(title)}，记忆碎片${esc(vm.fragmentsText)}，共${vm.pets.length}只宠物">
    <div class="mm-dialog pet-panel" style="${styles({ width: `${overlay.width}px`, height: `${panelHeight}px`, top: `${panelTop}px`, left: `${overlay.left}px`, padding: `${overlay.padding}px` })}">
      <div class="pet-heading" style="height:${overlay.headerHeight}px"><div class="pet-title-wrap"><div class="pet-eyebrow">${esc(eyebrow)}</div><div class="pet-title" style="font-size:${overlay.headerFontSize}px">${esc(title)}</div></div>
        <div class="mm-dialog-close pet-close"${scene.flow ? ' data-flow="camp-close"' : ''} role="button" aria-label="关闭宠物图鉴" style="${styles({ width: `${overlay.closeTargetPx}px`, height: `${overlay.closeTargetPx}px` })}"><div class="pet-close-badge" aria-hidden="true"><div class="pet-close-x pet-close-x--a"></div><div class="pet-close-x pet-close-x--b"></div><div class="pet-close-leaf pet-close-leaf--a"></div><div class="pet-close-leaf pet-close-leaf--b"></div></div></div></div>
      ${camp ? `<div class="pet-camp-reward" role="status" aria-label="${esc(camp.reward.ariaLabel)}" style="${styles({ height: `${overlay.balanceHeight}px`, 'font-size': `${overlay.balanceFontSize}px` })}"><span class="pet-camp-reward-star" aria-hidden="true">✦</span><div class="pet-camp-reward-copy">${esc(camp.reward.summaryText)}</div></div>` : ''}
      <div class="pet-balance" style="${styles({ height: `${overlay.balanceHeight}px`, 'font-size': `${overlay.balanceFontSize}px` })}" aria-label="记忆碎片余额${esc(vm.fragmentsText)}"><span class="pet-balance-star" aria-hidden="true">✦</span><div class="pet-balance-label">记忆碎片</div><div class="pet-balance-value mm-numeric">${esc(vm.fragmentsText)}</div></div>
      <div class="pet-atlas-body" style="height:${bodyHeight}px">${body}</div>
      ${footer}
    </div></div>`;
}

function renderScene(scene) {
  const offset = scene.layout.fits
    ? (scene.layout.availableHeight - scene.layout.totalUsedHeight) / 2
    : 0;
  // 营地交互链：flow 场景把结果弹层包进 data-flow-frame="result"（初始可见），
  // 其余营地帧（列表/详情/确认/成功/兑换后列表/携带详情）以 hidden 帧随场景
  // 内联，由页尾交互脚本按真实点击切换；隐藏帧 display:none 不参与布局与审计。
  const resultHtml = renderResult(scene);
  const flowFrames = (scene.flowFrames ?? [])
    .map((frame) => `<div data-flow-frame="${esc(frame.name)}" hidden>${renderPetCollection(frame.scene)}</div>`)
    .join('');
  return `<main class="scene mm-theme scene--${scene.id}" data-scene-section="${scene.id}" data-width="${scene.width}" data-height="${scene.height}" hidden style="width:${scene.width}px;height:${scene.height}px;--rpx:${scene.width / 750}px">
    <div class="page mm-sky"><div class="background-orb background-orb--mint" aria-hidden="true"></div><div class="background-orb background-orb--gold" aria-hidden="true"></div>
      <div class="shell" style="top:${scene.layout.safeAreaTop}px;height:${scene.layout.availableHeight}px"><div class="game-layout" style="transform:translateY(${offset}px)">
        ${renderHud(scene)}${renderCompanion(scene)}${renderBoard(scene)}${renderActions(scene)}
      </div></div>${renderLevelSelect(scene)}${scene.flow ? `<div data-flow-frame="result">${resultHtml}</div>` : resultHtml}${renderPetCollection(scene)}${flowFrames}
    </div></main>`;
}

function componentCss() {
  const files = [
    'miniprogram/components/shared/theme.wxss',
    'miniprogram/pages/index/index.wxss',
    'miniprogram/components/game-hud/index.wxss',
    'miniprogram/components/companion-guide/index.wxss',
    'miniprogram/components/memory-board/index.wxss',
    'miniprogram/components/game-actions/index.wxss',
    'miniprogram/components/level-select-dialog/index.wxss',
    'miniprogram/components/result-dialog/index.wxss',
    'miniprogram/components/pet-collection-dialog/index.wxss',
  ];
  return files.map((file) => {
    const source = readFileSync(path.join(project, file), 'utf8')
      .replace(/@import\s+['"][^'"]+['"]\s*;/g, '')
      .replace(/(-?\d+(?:\.\d+)?)rpx\b/g, 'calc($1 * var(--rpx))');
    return `/* 实际组件样式：${file} */\n${source}`;
  }).join('\n');
}

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function applyFirstClears(api, initialMeta, levels) {
  return levels.reduce((meta, level) => api.pets.applyLevelReward(meta, {
    won: true, level, finalScore: 320 + level * 10, previousBest: null,
  }).meta, initialMeta);
}

/** 只通过真实 selectCard + canUsePetSkill + usePetSkill 构造三宠效果。 */
function useSkillFixture(api, config, petMeta, direction = null) {
  for (let seed = 1; seed <= 240; seed += 1) {
    const base = api.game.endPreview(
      api.game.createGameForLevel(config, seededRandom(seed)),
    );
    for (const anchor of base.cards) {
      const anchored = api.game.selectCard(base, anchor.id);
      if (!api.petSkills.canUsePetSkill(petMeta, anchored)) continue;
      const used = api.petSkills.usePetSkill(petMeta, anchored);
      if (used === anchored || used.skillEffect === null) continue;
      if (direction === null || used.skillEffect.direction === direction) return used;
    }
  }
  throw new Error(`无法以真实状态机构造技能场景：${petMeta.activePetId}/${direction ?? 'default'}`);
}

function buildAtlasSuccess(api, petMeta, unlockedLevel, petId) {
  const collection = api.viewModels.buildPetCollectionViewModel(petMeta, unlockedLevel);
  const items = api.petAtlas.buildPetAtlasItems(collection);
  const source = items.find((item) => item.petId === petId);
  const success = api.petAtlas.buildPetAtlasSuccess(source);
  if (success === null) throw new Error(`无法以真实 atlas VM 构造 ${petId} 结识成功场景`);
  return success;
}

function createScenarios(api) {
  const l4Config = api.challenge.requireLevelConfig(4);
  let l4 = api.game.endPreview(api.game.createGameForLevel(l4Config, () => 0.99));
  l4 = matchNextPair(l4, api);
  l4 = matchNextPair(l4, api);
  l4 = selectNextMismatch(l4, api);
  l4 = api.game.tickCountdown(l4, 12);

  // L4 全部配对完成（用户 387×858 实机截图场景复刻）：12 张全翻开 + 12 枚
  // 配对勾选章、进度 6/6；won 态提示 CTA 禁用（呈现新版禁用层级/对比度）。
  let l4Won = api.game.endPreview(api.game.createGameForLevel(l4Config, () => 0.99));
  for (let pair = 0; pair < (l4Config.rows * l4Config.columns) / 2; pair += 1) {
    l4Won = matchNextPair(l4Won, api);
  }

  const l10Config = api.challenge.requireLevelConfig(10);
  let l10 = api.game.endPreview(api.game.createGameForLevel(l10Config, () => 0.99));
  l10 = matchNextPair(l10, api);
  l10 = selectNextMismatch(l10, api);
  l10 = api.game.tickCountdown(l10, 49);

  const l6Config = api.challenge.requireLevelConfig(6);
  let l6 = api.game.endPreview(api.game.createGameForLevel(l6Config, () => 0.99));
  l6 = api.game.tickCountdown(l6, 12);

  // 411×781 失败结算（用户实机截图场景复刻）：L6 超时 lost，统一按钮基类下
  // 呈现 重试（金主操作）+ 选关（薄荷次操作）双分支。
  let l6Lost = api.game.endPreview(api.game.createGameForLevel(l6Config, () => 0.99));
  l6Lost = selectNextMismatch(l6Lost, api);
  l6Lost = selectNextMismatch(l6Lost, api);
  l6Lost = api.game.tickCountdown(l6Lost, 9999);
  const bestScores = { 1: 320, 2: 280, 3: 160, 4: 240, 5: 300, 6: 560 };
  const bestRecords = {
    1: { moves: 4, seconds: 18 }, 2: { moves: 5, seconds: 24 },
    3: { moves: 6, seconds: 31 }, 4: { moves: 9, seconds: 46 },
    5: { moves: 12, seconds: 62 }, 6: { moves: 15, seconds: 80 },
  };

  // ===== petMeta fixtures：全部经真实领域函数构造（不伪造内部结构）=====
  // 新档：无宠物、0 碎片、未领任何首通（空宠物位 + 结识 CTA 的真源）。
  const emptyPetMeta = api.pets.createPetMeta();
  // L1 首通结算：40 + 10×(1−1) = 40 碎片（蒲瞳兑换价的真实来路）。
  const l1FirstClear = api.pets.applyLevelReward(emptyPetMeta, {
    won: true, level: 1, finalScore: 320, previousBest: null,
  });
  const fortyPetMeta = l1FirstClear.meta;
  // 通关 L1 后（unlockedLevel=2）兑换蒲瞳：原子扣 40 + 自动携带（真实链路）。
  const puTongRedemption = api.pets.redeemPet(fortyPetMeta, 'pu-tong', 2);
  if (!puTongRedemption.ok || puTongRedemption.reason !== 'redeemed') {
    throw new Error('蒲瞳兑换夹具构造失败');
  }
  const carriedPetMeta = puTongRedemption.meta;
  const throughL3Meta = applyFirstClears(api, carriedPetMeta, [2, 3]);
  const douSuccess = buildAtlasSuccess(api, throughL3Meta, 4, 'dou-hao-wei');
  const douRedemption = api.pets.redeemPet(throughL3Meta, 'dou-hao-wei', 4);
  if (!douRedemption.ok || douRedemption.reason !== 'redeemed') {
    throw new Error('逗号尾兑换夹具构造失败');
  }
  const carriedDouMeta = douRedemption.meta;
  const throughL6Meta = applyFirstClears(api, carriedDouMeta, [4, 5, 6]);
  const tuanRedemption = api.pets.redeemPet(throughL6Meta, 'tuan-yi-zai', 7);
  if (!tuanRedemption.ok || tuanRedemption.reason !== 'redeemed') {
    throw new Error('团翼仔兑换夹具构造失败');
  }
  const carriedTuanMeta = tuanRedemption.meta;

  // L1 空宠物位场景：新档开局（progress 只解锁 L1），配对 1 对显得真实。
  const l1Config = api.challenge.requireLevelConfig(1);
  let l1Playing = api.game.endPreview(api.game.createGameForLevel(l1Config, () => 0.99));
  l1Playing = matchNextPair(l1Playing, api);

  // ===== 营地交互链夹具（第 4 卡）：L1 全配对胜局 → 营地结识蒲瞳 → L2 =====
  // L1 短成绩结果：2×2 全配对（2/2），结算面板呈现「下一关 + 重试 + 去营地 + 选关」。
  let l1Won = api.game.endPreview(api.game.createGameForLevel(l1Config, () => 0.99));
  for (let pair = 0; pair < (l1Config.rows * l1Config.columns) / 2; pair += 1) {
    l1Won = matchNextPair(l1Won, api);
  }
  // 营地奖励输入来自真实 applyLevelReward 结算结果（40 碎片只发一次的真源）：
  // 营地打开/关闭/往返只读取该结果，camp VM 不自行结算。
  const campRewardInput = {
    won: true,
    level: 1,
    awardedFragments: l1FirstClear.awardedFragments,
    firstClear: l1FirstClear.firstClear,
    bestScoreRewarded: l1FirstClear.bestScoreRewarded,
    hasNext: true,
  };
  // 蒲瞳结识成功：从 40 碎片未兑换态的真实 atlas available 项构造（成功后自动携带）。
  const puSuccess = buildAtlasSuccess(api, fortyPetMeta, 2, 'pu-tong');
  // 携带蒲瞳的 L2 新局：2×3 六卡、新局共鸣能量复位（hintsRemaining=1）、已配 1 对。
  const l2Config = api.challenge.requireLevelConfig(2);
  let l2Pu = api.game.endPreview(api.game.createGameForLevel(l2Config, () => 0.99));
  l2Pu = matchNextPair(l2Pu, api);

  const campFlowBase = {
    width: 320, height: 568, config: l1Config, game: l1Won,
    scene: 'won', progress: { unlockedLevel: 2 },
  };
  // 营地交互帧（隐藏 DOM，随 camp-result-l1 场景内联，由页尾脚本切换）：
  // 全部经真实领域函数构造——pre=40 碎片可结识、confirm=确认兑换、
  // success=结识成功自动携带、post=0 碎片已携带（营地不重建胜利局）。
  const campFlowFrames = [
    {
      name: 'camp-list-pre',
      scene: buildScene(api, {
        ...campFlowBase, id: 'camp-list-pre', title: '营地列表（首通 40 碎片）',
        petMeta: fortyPetMeta, petCollectionVisible: true, camp: campRewardInput, flow: true,
      }),
    },
    {
      name: 'camp-detail',
      scene: buildScene(api, {
        ...campFlowBase, id: 'camp-detail', title: '营地详情（蒲瞳）',
        petMeta: fortyPetMeta, petCollectionVisible: true, camp: campRewardInput, flow: true,
        atlasMode: 'detail', atlasSelectedPetId: 'pu-tong',
      }),
    },
    {
      name: 'camp-confirm',
      scene: buildScene(api, {
        ...campFlowBase, id: 'camp-confirm', title: '营地确认兑换（蒲瞳）',
        petMeta: fortyPetMeta, petCollectionVisible: true, camp: campRewardInput, flow: true,
        atlasMode: 'detail', atlasSelectedPetId: 'pu-tong', atlasConfirmingPetId: 'pu-tong',
      }),
    },
    {
      name: 'camp-success',
      scene: buildScene(api, {
        ...campFlowBase, id: 'camp-success', title: '营地结识成功（蒲瞳）',
        petMeta: fortyPetMeta, petCollectionVisible: true, camp: campRewardInput, flow: true,
        atlasSuccess: puSuccess,
      }),
    },
    {
      name: 'camp-list-post',
      scene: buildScene(api, {
        ...campFlowBase, id: 'camp-list-post', title: '营地列表（兑换后 0 碎片已携带）',
        petMeta: carriedPetMeta, petCollectionVisible: true, camp: campRewardInput, flow: true,
      }),
    },
    {
      name: 'camp-detail-post',
      scene: buildScene(api, {
        ...campFlowBase, id: 'camp-detail-post', title: '营地详情（蒲瞳已携带）',
        petMeta: carriedPetMeta, petCollectionVisible: true, camp: campRewardInput, flow: true,
        atlasMode: 'detail', atlasSelectedPetId: 'pu-tong',
      }),
    },
  ];

  const puSkillGame = useSkillFixture(api, l4Config, carriedPetMeta);
  const tuanSkillGame = useSkillFixture(api, l4Config, carriedTuanMeta);
  const directions = [
    'up', 'up-right', 'right', 'down-right',
    'down', 'down-left', 'left', 'up-left',
  ];
  const directionGames = Object.fromEntries(directions.map((direction) => [
    direction,
    useSkillFixture(api, l6Config, carriedDouMeta, direction),
  ]));

  return [
    // 既有六场景统一改用「已拥有并携带蒲瞳」夹具：companion/主 CTA 维持
    // 宠物提示形态（−1 共鸣），petCollection VM 亦随真实 petMeta 产出。
    buildScene(api, {
      id: 'l4', title: '390×844 · L4 正式局面（已携带蒲瞳）', width: 390, height: 844,
      config: l4Config, game: l4, petMeta: carriedPetMeta,
    }),
    buildScene(api, {
      id: 'l4-won', title: '390×844 · L4 全部配对', width: 390, height: 844,
      config: l4Config, game: l4Won, scene: 'won', petMeta: carriedPetMeta,
    }),
    buildScene(api, {
      id: 'l10', title: '320×568 · L10 三十卡', width: 320, height: 568,
      config: l10Config, game: l10, petMeta: carriedPetMeta,
    }),
    buildScene(api, {
      id: 'dialog', title: '320×568 · 浮岛选关', width: 320, height: 568,
      config: l6Config, game: l6, progress: { unlockedLevel: 6 }, bestScores, bestRecords,
      selectVisible: true, petMeta: carriedPetMeta,
    }),
    // 440×823 选关（用户实机截图场景复刻）：回归锁死固定 2×5 十关完整同屏，
    // 验证两列 CSS Grid 轨道 + 亚像素 ε 后 L10 不再贴底。
    buildScene(api, {
      id: 'dialog-440', title: '440×823 · 浮岛选关', width: 440, height: 823,
      config: l6Config, game: l6, progress: { unlockedLevel: 6 }, bestScores, bestRecords,
      selectVisible: true, petMeta: carriedPetMeta,
    }),
    buildScene(api, {
      id: 'result-lost', title: '411×781 · 失败结算', width: 411, height: 781,
      config: l6Config, game: l6Lost, scene: 'lost', resultVisible: true, petMeta: carriedPetMeta,
    }),
    // ===== 新增四场景：宠物收集循环 =====
    // pet-empty（320×568 / 390×844）：新档空宠物位——无默认蒲瞳、
    // 主 CTA 区域为静态「暂无伙伴」状态位（非按钮，不显示 −1 共鸣消耗）。
    buildScene(api, {
      id: 'pet-empty-320', title: '320×568 · 新档空宠物位', width: 320, height: 568,
      config: l1Config, game: l1Playing, progress: { unlockedLevel: 1 }, petMeta: emptyPetMeta,
    }),
    buildScene(api, {
      id: 'pet-empty-390', title: '390×844 · 新档空宠物位', width: 390, height: 844,
      config: l1Config, game: l1Playing, progress: { unlockedLevel: 1 }, petMeta: emptyPetMeta,
    }),
    // pet-collection（320×568 / 390×844）：L1 首通 40 碎片 + 图鉴弹层——
    // 蒲瞳可结识；逗号尾/团翼仔因前置关未达而 locked，三张真实 PNG 全部呈现。
    buildScene(api, {
      id: 'pet-collection-320', title: '320×568 · 宠物图鉴（40 碎片可兑换）', width: 320, height: 568,
      config: l1Config, game: l1Playing, progress: { unlockedLevel: 2 },
      petMeta: fortyPetMeta, petCollectionVisible: true,
    }),
    buildScene(api, {
      id: 'pet-collection-390', title: '390×844 · 宠物图鉴（40 碎片可兑换）', width: 390, height: 844,
      config: l1Config, game: l1Playing, progress: { unlockedLevel: 2 },
      petMeta: fortyPetMeta, petCollectionVisible: true,
    }),
    buildScene(api, {
      id: 'skill-putong-320', title: '320×568 · 蒲瞳候选区域', width: 320, height: 568,
      config: l4Config, game: puSkillGame, scene: 'hint', petMeta: carriedPetMeta,
    }),
    ...directions.map((direction) => buildScene(api, {
      id: `skill-direction-${direction}-390`, title: `390×844 · 逗号尾 ${direction} 罗盘脚印`,
      width: 390, height: 844, config: l6Config, game: directionGames[direction],
      scene: 'hint', petMeta: carriedDouMeta,
    })),
    buildScene(api, {
      id: 'skill-direction-compact-320', title: '320×568 · 逗号尾密集档方向章',
      width: 320, height: 568, config: l6Config, game: directionGames.up,
      scene: 'hint', petMeta: carriedDouMeta,
    }),
    buildScene(api, {
      id: 'skill-tuanyizai-390', title: '390×844 · 团翼仔精准一对', width: 390, height: 844,
      config: l4Config, game: tuanSkillGame, scene: 'hint', petMeta: carriedTuanMeta,
    }),
    buildScene(api, {
      id: 'atlas-locked-320', title: '320×568 · 图鉴三宠 locked', width: 320, height: 568,
      config: l1Config, game: l1Playing, progress: { unlockedLevel: 1 },
      petMeta: emptyPetMeta, petCollectionVisible: true,
    }),
    buildScene(api, {
      id: 'atlas-confirm-390', title: '390×844 · 蒲瞳结识确认', width: 390, height: 844,
      config: l1Config, game: l1Playing, progress: { unlockedLevel: 2 },
      petMeta: fortyPetMeta, petCollectionVisible: true,
      atlasMode: 'detail', atlasSelectedPetId: 'pu-tong', atlasConfirmingPetId: 'pu-tong',
    }),
    buildScene(api, {
      id: 'atlas-success-390', title: '390×844 · 逗号尾结识成功', width: 390, height: 844,
      config: l1Config, game: l1Playing, progress: { unlockedLevel: 4 },
      petMeta: carriedDouMeta, petCollectionVisible: true, atlasSuccess: douSuccess,
    }),
    buildScene(api, {
      id: 'atlas-carried-320', title: '320×568 · 团翼仔已携带详情', width: 320, height: 568,
      config: l1Config, game: l1Playing, progress: { unlockedLevel: 7 },
      petMeta: carriedTuanMeta, petCollectionVisible: true,
      atlasMode: 'detail', atlasSelectedPetId: 'tuan-yi-zai',
    }),
    // ===== 新增营地四场景（第 4 卡）：胜后营地交互链的静态快照 =====
    // camp-result-l1：L1 短成绩结果（2×2 全配对 2/2）+ 胜局「去营地」CTA；
    // 该场景同时内联营地交互帧（列表/详情/确认/成功/兑换后/已携带详情），
    // 供真实 Chrome CDP 以 Input.dispatchMouseEvent 驱动完整交互链。
    {
      ...buildScene(api, {
        ...campFlowBase, id: 'camp-result-l1', title: '320×568 · L1 短成绩结果（胜后去营地）',
        petMeta: fortyPetMeta, resultVisible: true, flow: true,
      }),
      flowFrames: campFlowFrames,
    },
    // camp-list-320：营地三宠列表——共鸣营地标题 + 首通 +40 奖励摘要 +
    // 40 碎片余额（蒲瞳可结识，逗号尾/团翼仔 locked）+ 继续下一关 CTA。
    buildScene(api, {
      ...campFlowBase, id: 'camp-list-320', title: '320×568 · 营地三宠列表（40 碎片可结识）',
      petMeta: fortyPetMeta, petCollectionVisible: true, camp: campRewardInput,
    }),
    // camp-detail-320：营地详情（静态快照）——详情卡操作区底部整行「返回营地」
    // 次级操作叠在「继续下一关」金色主 CTA 上方（真实 Chrome 查看双按钮布局；
    // 只复刻交互帧 camp-detail 的展示，不复制业务逻辑）。
    buildScene(api, {
      ...campFlowBase, id: 'camp-detail-320', title: '320×568 · 营地详情（返回营地+继续下一关）',
      petMeta: fortyPetMeta, petCollectionVisible: true, camp: campRewardInput,
      atlasMode: 'detail', atlasSelectedPetId: 'pu-tong',
    }),
    // camp-success-320：蒲瞳结识成功（L1 首通链）——已自动携带反馈。
    buildScene(api, {
      ...campFlowBase, id: 'camp-success-320', title: '320×568 · 蒲瞳结识成功（营地链）',
      petMeta: carriedPetMeta, petCollectionVisible: true, camp: campRewardInput,
      atlasSuccess: puSuccess,
    }),
    // camp-l2-putong-320：营地「继续下一关」后的 L2 新局——携带蒲瞳出战、
    // 共鸣能量随新局复位（每局 1 点），L1 胜局与解锁进度保留（unlockedLevel=2）。
    buildScene(api, {
      id: 'camp-l2-putong-320', title: '320×568 · 携带蒲瞳的 L2 新局', width: 320, height: 568,
      config: l2Config, game: l2Pu, progress: { unlockedLevel: 2 }, petMeta: carriedPetMeta,
    }),
  ];
}

function renderDocument(scenarios, chromeAudits = [], flowAudits = []) {
  // flowFrames（营地交互帧的完整场景对象）只服务 HTML 渲染，不进 VM manifest。
  const data = JSON.stringify({
    scenes: scenarios.map(({ flowFrames, ...rest }) => rest),
  }).replace(/</g, '\\u003c');
  const auditData = JSON.stringify(chromeAudits).replace(/</g, '\\u003c');
  const flowData = JSON.stringify(flowAudits).replace(/</g, '\\u003c');
  // 页尾内嵌 DOM 审计脚本（只读不改布局）：真实 Chrome 打开任意场景后把
  // 结果写回 <script id="implementation-preview-audit">，供 --dump-dom
  // 离线读取：无页面/弹层滚动、无横向溢出、场景与视口同尺寸、按钮与
  // 文字不碰撞、computed font-family 唯一、字重 ∈ 三级契约。
  // window.__previewAudit 允许交互链每步重跑（复用同一 tag，不重复追加）。
  const audit = `(function(){
  function audit(){
    var scene=document.querySelector('main.scene:not([hidden])');
    if(!scene){return;}
    var issues=[];
    var de=document.documentElement;
    if(de.scrollWidth-de.clientWidth>0.5){issues.push('doc-horizontal-overflow '+de.scrollWidth+'>'+de.clientWidth);}
    if(de.scrollHeight-de.clientHeight>0.5){issues.push('doc-vertical-scroll '+de.scrollHeight+'>'+de.clientHeight);}
    var all=scene.querySelectorAll('*');
    for(var i=0;i<all.length;i++){
      var el=all[i];
      var st=getComputedStyle(el);
      if(/(auto|scroll)/.test(st.overflow+' '+st.overflowX+' '+st.overflowY)){issues.push('scrollable-element '+(el.className||el.tagName));}
    }
    var rect=scene.getBoundingClientRect();
    if(Math.abs(rect.width-window.innerWidth)>0.5||Math.abs(rect.height-window.innerHeight)>0.5){issues.push('scene-size '+rect.width+'x'+rect.height);}
    // 弹层打开时：碰撞审计只看当前可见弹层子树（背景被遮罩压暗属分层遮盖，
    // 非碰撞；隐藏交互帧 display:none 宽高为 0，不参与）；另行校验面板完整
    // 落在视口内；无弹层时审计整页。
    var overlays=scene.querySelectorAll('.level-select-overlay,.result-overlay,.pet-collection-overlay');
    var overlay=null;
    for(var ov=0;ov<overlays.length;ov++){
      if(overlays[ov].getBoundingClientRect().width>0){overlay=overlays[ov];break;}
    }
    var scope=scene;
    if(overlay){
      scope=overlay;
      var panels=overlay.querySelectorAll('.mm-dialog');
      for(var p=0;p<panels.length;p++){
        var pb=panels[p].getBoundingClientRect();
        if(pb.left<-0.5||pb.top<-0.5||pb.right>window.innerWidth+0.5||pb.bottom>window.innerHeight+0.5){
          issues.push('overlay-out-of-viewport '+pb.left+','+pb.top+','+pb.right+','+pb.bottom);
        }
      }
    }
    var scoped=scope.querySelectorAll('*');
    var nodes=[];
    for(var j=0;j<scoped.length;j++){
      var e=scoped[j];
      if(e.closest('[aria-hidden="true"]')||e.closest('.board-direction-compass')){continue;}
      var hasText=false;
      for(var k=0;k<e.childNodes.length;k++){
        var n=e.childNodes[k];
        if(n.nodeType===3&&n.textContent.trim()){hasText=true;break;}
      }
      var isButton=e.getAttribute('role')==='button';
      if((hasText||isButton)&&e.getBoundingClientRect().width>0){nodes.push(e);}
    }
    for(var a=0;a<nodes.length;a++){
      for(var b=a+1;b<nodes.length;b++){
        var x=nodes[a],y=nodes[b];
        if(x.contains(y)||y.contains(x)){continue;}
        var r1=x.getBoundingClientRect(),r2=y.getBoundingClientRect();
        if(r1.left<r2.right-0.5&&r2.left<r1.right-0.5&&r1.top<r2.bottom-0.5&&r2.top<r1.bottom-0.5){
          issues.push('collision '+(x.className||x.tagName)+' x '+(y.className||y.tagName));
        }
      }
    }
    // 点击热区契约：可见按钮（role=button）不小于 44×44 最小可点。
    var buttons=scope.querySelectorAll('[role="button"]');
    for(var q=0;q<buttons.length;q++){
      var bz=buttons[q].getBoundingClientRect();
      if(bz.height>0&&(bz.height<43.5||bz.width<43.5)){
        issues.push('small-hotzone '+(buttons[q].className||buttons[q].tagName)+' '+Math.round(bz.width*10)/10+'x'+Math.round(bz.height*10)/10);
      }
    }
    // 字体族唯一 + 三级字重契约：全场景（含背景与弹层）统一核查。
    var textNodes=[];
    for(var t=0;t<all.length;t++){
      var te=all[t];
      if(te.closest('[aria-hidden="true"]')){continue;}
      var hasOwnText=false;
      for(var u=0;u<te.childNodes.length;u++){
        var tn=te.childNodes[u];
        if(tn.nodeType===3&&tn.textContent.trim()){hasOwnText=true;break;}
      }
      if(hasOwnText&&te.getBoundingClientRect().width>0){textNodes.push(te);}
    }
    var families={},weights={};
    for(var c=0;c<textNodes.length;c++){
      var s=getComputedStyle(textNodes[c]);
      families[s.fontFamily]=(families[s.fontFamily]||0)+1;
      var w=parseFloat(s.fontWeight);
      if(!Number.isNaN(w)){weights[w]=(weights[w]||0)+1;}
    }
    var tag=document.getElementById('implementation-preview-audit');
    if(!tag){
      tag=document.createElement('script');
      tag.type='application/json';
      tag.id='implementation-preview-audit';
      document.body.appendChild(tag);
    }
    tag.textContent=JSON.stringify({
      scene:scene.dataset.sceneSection,
      viewport:window.innerWidth+'x'+window.innerHeight,
      overlayOpen:!!overlay,
      issues:issues,
      fontFamilySet:Object.keys(families),
      fontWeightSet:Object.keys(weights).map(Number),
      audited:nodes.length
    });
  }
  window.__previewAudit=audit;
  audit();
})();`;
  // 营地交互链脚本：真实点击驱动 结果CTA→营地→详情→确认→成功→携带→下一关。
  // 只切换同一场景内 data-flow-frame 帧与场景可见性（display:none 切换，
  // 不重建 DOM、不重渲染棋盘）；「继续下一关」切换到 camp-l2-putong-320 场景
  // （携带蒲瞳的新局）。每步切换后重跑 DOM 审计。
  const flowScript = `(function(){
  var NEXT_SCENE='camp-l2-putong-320';
  var TRANSITIONS={
    'result':{'camp':'camp-list-pre'},
    'camp-list-pre':{'detail':'camp-detail','camp-close':'result','camp-next':'@next-scene'},
    'camp-detail':{'back':'camp-list-pre','prepare':'camp-confirm','camp-close':'result'},
    'camp-confirm':{'back':'camp-list-pre','cancel':'camp-detail','confirm':'camp-success','camp-close':'result'},
    'camp-success':{'success-continue':'camp-list-post','camp-close':'result'},
    'camp-list-post':{'detail':'camp-detail-post','camp-close':'result','camp-next':'@next-scene'},
    'camp-detail-post':{'back':'camp-list-post','camp-close':'result','camp-next':'@next-scene'}
  };
  function frameOf(sceneEl){
    var frames=sceneEl.querySelectorAll('[data-flow-frame]');
    for(var i=0;i<frames.length;i++){
      if(!frames[i].hidden){return frames[i].getAttribute('data-flow-frame');}
    }
    return 'result';
  }
  function showFrame(name){
    document.querySelectorAll('[data-flow-frame]').forEach(function(f){
      f.hidden=f.getAttribute('data-flow-frame')!==name;
    });
    if(window.__previewAudit){window.__previewAudit();}
  }
  function showScene(id){
    document.querySelectorAll('main.scene').forEach(function(s){
      s.hidden=s.getAttribute('data-scene-section')!==id;
    });
    document.body.dataset.scene=id;
    document.title=id+' · 组件实现离线预览（非微信模拟器）';
    if(window.__previewAudit){window.__previewAudit();}
  }
  document.addEventListener('click',function(event){
    var target=event.target;
    var el=target&&target.closest?target.closest('[data-flow],[data-action]'):null;
    if(!el){return;}
    var sceneEl=el.closest('main.scene');
    if(!sceneEl||!sceneEl.querySelector('[data-flow-frame]')){return;}
    var action=el.getAttribute('data-flow')||el.getAttribute('data-action');
    var table=TRANSITIONS[frameOf(sceneEl)];
    var next=table&&table[action];
    if(!next){return;}
    if(next==='@next-scene'){showScene(NEXT_SCENE);return;}
    showFrame(next);
  });
})();`;
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>拾忆浮岛 · 组件实现离线预览（非微信模拟器）</title>
<style>html,body{margin:0;padding:0;width:100%;height:100%;background:#e8f0ed}*,*::before,*::after{box-sizing:border-box}body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}.scene{position:relative;margin:0}.scene[hidden]{display:none}img{display:block}
${componentCss()}
</style></head><body><script id="implementation-preview-data" type="application/json">${data}</script><script id="implementation-preview-chrome-audits" type="application/json">${auditData}</script><script id="implementation-preview-flow-audits" type="application/json">${flowData}</script>${scenarios.map(renderScene).join('\n')}<script>
(function(){var requested=new URLSearchParams(location.search).get('scene')||'l4';var scene=document.querySelector('[data-scene-section="'+requested+'"]')||document.querySelector('[data-scene-section="l4"]');scene.hidden=false;document.body.dataset.scene=scene.dataset.sceneSection;document.title=scene.dataset.sceneSection+' · 组件实现离线预览（非微信模拟器）';})();
</script><script>
${audit}
</script><script>
${flowScript}
</script></body></html>`;
}

function connectCdp(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  let sequence = 0;
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data));
    if (!message.id) return;
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    clearTimeout(request.timeout);
    if (message.error) request.reject(new Error(JSON.stringify(message.error)));
    else request.resolve(message.result ?? {});
  });
  function send(method, params = {}, sessionId) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 15000);
      pending.set(id, { resolve, reject, timeout });
      socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  return new Promise((resolve, reject) => {
    socket.addEventListener('open', () => resolve({
      send,
      close: () => socket.close(),
    }), { once: true });
    socket.addEventListener('error', () => reject(new Error(`CDP WebSocket 连接失败：${url}`)), { once: true });
  });
}

async function exportChromeScenarios(scenarios, output) {
  const temporary = mkdtempSync(path.join(root, '.chrome-export-'));
  const profile = path.join(temporary, 'profile');
  const chromeProcess = spawn(findChrome(), [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--no-default-browser-check', '--disable-background-networking',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let chromeErrors = '';
  chromeProcess.stderr.on('data', (chunk) => { chromeErrors += String(chunk); });
  const completed = [];
  let cdp;
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    let portContent = '';
    for (let attempt = 0; attempt < 200; attempt += 1) {
      if (existsSync(portFile)) {
        try {
          portContent = readFileSync(portFile, 'utf8').trim();
        } catch {
          // Windows 刚创建 DevToolsActivePort 时可能短暂占用，下一轮重读。
        }
        if (portContent) break;
      }
      if (chromeProcess.exitCode !== null) throw new Error(`Chrome 启动失败：${chromeErrors}`);
      await delay(50);
    }
    const [port, browserPath] = portContent.split(/\r?\n/);
    if (!port || !browserPath) throw new Error(`Chrome DevToolsActivePort 不可用：${chromeErrors}`);
    cdp = await connectCdp(`ws://127.0.0.1:${port}${browserPath}`);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    for (const scene of scenarios) {
      const fileName = pngFileForScene(scene);
      const temporaryPng = path.join(temporary, fileName);
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: scene.width, height: scene.height, deviceScaleFactor: 1, mobile: false,
        screenWidth: scene.width, screenHeight: scene.height,
      }, sessionId);
      const url = `${pathToFileURL(output).href}?scene=${encodeURIComponent(scene.id)}`;
      await cdp.send('Page.navigate', { url }, sessionId);
      let ready = false;
      for (let attempt = 0; attempt < 200; attempt += 1) {
        const state = await cdp.send('Runtime.evaluate', {
          expression: "document.readyState === 'complete' && !!document.querySelector('#implementation-preview-audit')",
          returnByValue: true,
        }, sessionId);
        if (state.result?.value === true) { ready = true; break; }
        await delay(25);
      }
      if (!ready) throw new Error(`${scene.id}: Chrome 未完成页面/DOM 审计加载`);
      await cdp.send('Runtime.evaluate', {
        expression: "Promise.all(Array.from(document.images).map(img => img.complete ? Promise.resolve() : new Promise(resolve => { img.addEventListener('load', resolve, { once:true }); img.addEventListener('error', resolve, { once:true }); })))",
        awaitPromise: true, returnByValue: true,
      }, sessionId);
      const auditResult = await cdp.send('Runtime.evaluate', {
        expression: "document.querySelector('#implementation-preview-audit').textContent",
        returnByValue: true,
      }, sessionId);
      const audit = JSON.parse(auditResult.result.value);
      const weightsValid = audit.fontWeightSet.every((weight) => [400, 500, 600, 700].includes(weight));
      if (audit.scene !== scene.id || audit.viewport !== `${scene.width}x${scene.height}` || audit.issues.length > 0 || audit.fontFamilySet.length !== 1 || !weightsValid) {
        throw new Error(`${scene.id}: DOM 审计失败 ${JSON.stringify(audit)}`);
      }
      const screenshot = await cdp.send('Page.captureScreenshot', {
        format: 'png', fromSurface: true, captureBeyondViewport: false,
      }, sessionId);
      writeFileSync(temporaryPng, Buffer.from(screenshot.data, 'base64'));
      const png = readFileSync(temporaryPng);
      if (png.readUInt32BE(16) !== scene.width || png.readUInt32BE(20) !== scene.height) {
        throw new Error(`${scene.id}: Chrome PNG 视口尺寸不符`);
      }
      completed.push({ scene: scene.id, fileName, temporaryPng, audit });
      console.log(`${scene.id}: Chrome ${scene.width}x${scene.height}, audit=0, PNG=${fileName}`);
    }
    // 全部新图先落在临时目录并逐张通过结构/DOM 审计，再统一覆盖旧图。
    for (const item of completed) copyFileSync(item.temporaryPng, path.join(root, item.fileName));
    console.log(`真实 Chrome 已导出并审计 ${completed.length} 张 PNG（CDP 精确视口 + 临时目录 staging）`);
    // 营地交互链：同一 Chrome 会话内以 Input.dispatchMouseEvent 真实点击驱动
    // 结果CTA→营地→详情→确认→成功→携带→下一关，逐步重跑 DOM 审计。
    const flowAudits = await exportCampInteractionFlow(output, cdp, sessionId);
    return {
      chromeAudits: completed.map(({ scene, fileName, audit }) => ({ scene, fileName, audit })),
      flowAudits,
    };
  } finally {
    if (cdp) cdp.close();
    const exited = new Promise((resolve) => chromeProcess.once('exit', resolve));
    if (chromeProcess.exitCode === null) chromeProcess.kill();
    await Promise.race([exited, delay(2000)]);
    rmSync(temporary, { recursive: true, force: true });
  }
}

/** CDP Runtime.evaluate 封装：返回 by-value 结果，异常时抛错。 */
async function cdpEvaluate(cdp, sessionId, expression, awaitPromise = false) {
  const result = await cdp.send('Runtime.evaluate', {
    expression, returnByValue: true, ...(awaitPromise ? { awaitPromise: true } : {}),
  }, sessionId);
  if (result.exceptionDetails) {
    throw new Error(`Chrome evaluate 失败：${expression}\n${JSON.stringify(result.exceptionDetails)}`);
  }
  return result.result?.value;
}

/** 真实点击：Input.dispatchMouseEvent 按元素中心按下并释放（非 el.click()）。 */
async function cdpClick(cdp, sessionId, selector) {
  const rectJson = await cdpEvaluate(cdp, sessionId,
    `(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el){return 'null';}const r=el.getBoundingClientRect();if(r.width<=0){return 'invisible';}return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2});})()`);
  if (rectJson === 'null') throw new Error(`交互链点击目标不存在：${selector}`);
  if (rectJson === 'invisible') throw new Error(`交互链点击目标不可见：${selector}`);
  const { x, y } = JSON.parse(rectJson);
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mousePressed', x, y, button: 'left', clickCount: 1,
  }, sessionId);
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased', x, y, button: 'left', clickCount: 1,
  }, sessionId);
}

async function cdpWaitFor(cdp, sessionId, expression) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (await cdpEvaluate(cdp, sessionId, expression) === true) return;
    await delay(25);
  }
  throw new Error(`交互链等待超时：${expression}`);
}

/**
 * 营地交互链（320×568 单视口）：结果 CTA→营地→（关闭→重开=40 只发一次）→
 * 详情→确认→成功→携带态→返回→下一关→L2 新局。每步重跑 DOM 审计并采集
 * 业务事实（碎片余额/奖励摘要/棋盘进度/配对章/关卡/HUD/资源加载），
 * 由 build 端硬断言：40 碎片只发一次、营地操作不重建胜利局、L2 进度保留。
 */
async function exportCampInteractionFlow(output, cdp, sessionId) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 320, height: 568, deviceScaleFactor: 1, mobile: false,
    screenWidth: 320, screenHeight: 568,
  }, sessionId);
  await cdp.send('Page.navigate', {
    url: `${pathToFileURL(output).href}?scene=camp-result-l1`,
  }, sessionId);
  await cdpWaitFor(cdp, sessionId,
    "document.readyState==='complete'&&!!document.querySelector('[data-flow-frame=\"result\"]')&&!document.querySelector('[data-flow-frame=\"result\"]').hidden");
  await cdpEvaluate(cdp, sessionId,
    "Promise.all(Array.from(document.images).map(img => img.complete ? Promise.resolve() : new Promise(resolve => { img.addEventListener('load', resolve, { once:true }); img.addEventListener('error', resolve, { once:true }); })))", true);
  const factsExpression = `(()=>{
    var scene=document.querySelector('main.scene:not([hidden])');
    var frame=scene.querySelector('[data-flow-frame]:not([hidden])');
    var scope=frame||scene;
    var balance=scope.querySelector('.pet-balance-value');
    var reward=scope.querySelector('.pet-camp-reward-copy');
    var progress=scene.querySelector('.board-progress-text');
    var medallion=scene.querySelector('.hud-level-medallion');
    return JSON.stringify({
      scene:scene.dataset.sceneSection,
      frame:frame?frame.getAttribute('data-flow-frame'):null,
      fragments:balance?balance.textContent.trim():null,
      reward:reward?reward.textContent.trim():null,
      boardProgress:progress?progress.textContent.trim():null,
      matchedBadges:scene.querySelectorAll('.board-match-badge').length,
      cardCount:scene.querySelectorAll('[data-card-id]').length,
      hudLevel:medallion?medallion.textContent.trim():null,
      carried:!!(scope.querySelector('.pet-state--carried')||scope.querySelector('.pet-atlas-status--active')),
      resultCampCta:!!scope.querySelector('.result-action--camp'),
      campContinueCta:!!scope.querySelector('.pet-camp-continue'),
      resourcesOk:Array.from(document.images).every(function(img){return img.complete&&img.naturalWidth>0;})
    });
  })()`;
  const entries = [];
  async function step(name, clickSelector, waitExpression, expect) {
    if (clickSelector) await cdpClick(cdp, sessionId, clickSelector);
    if (waitExpression) await cdpWaitFor(cdp, sessionId, waitExpression);
    await delay(60);
    const audit = JSON.parse(await cdpEvaluate(cdp, sessionId,
      "window.__previewAudit(),document.querySelector('#implementation-preview-audit').textContent"));
    const facts = JSON.parse(await cdpEvaluate(cdp, sessionId, factsExpression));
    const weightsValid = audit.fontWeightSet.every((weight) => [400, 500, 600, 700].includes(weight));
    if (audit.viewport !== '320x568' || audit.issues.length > 0
      || audit.fontFamilySet.length !== 1 || !weightsValid || audit.audited <= 0) {
      throw new Error(`营地交互链 ${name}: DOM 审计失败 ${JSON.stringify(audit)}`);
    }
    if (!facts.resourcesOk) throw new Error(`营地交互链 ${name}: 存在未加载/失败的本地资源`);
    for (const [key, value] of Object.entries(expect ?? {})) {
      if (facts[key] !== value) {
        throw new Error(`营地交互链 ${name}: ${key} 期望 ${JSON.stringify(value)}，实际 ${JSON.stringify(facts[key])}`);
      }
    }
    entries.push({ step: name, audit, facts });
    console.log(`flow ${name}: frame=${String(facts.frame)}, fragments=${String(facts.fragments)}, board=${String(facts.boardProgress)}, audit=0`);
  }
  // 初始：L1 短成绩结果（胜局完整：2/2 配对 + 4 枚勾选章 + 去营地 CTA）。
  await step('result-open', null, null, {
    scene: 'camp-result-l1', frame: 'result', boardProgress: '2 / 2 对共鸣',
    matchedBadges: 4, cardCount: 4, resultCampCta: true, hudLevel: 'L1',
  });
  // 结果 CTA→营地：40 碎片（首通一次性发放）+ 首通奖励摘要 + 继续下一关 CTA。
  await step('camp-open', '[data-flow-frame="result"] .result-action--camp',
    "var f=document.querySelector('[data-flow-frame=\"camp-list-pre\"]');!f.hidden", {
      frame: 'camp-list-pre', fragments: '40',
      reward: '本局奖励：首通 +40 记忆碎片', campContinueCta: true,
      boardProgress: '2 / 2 对共鸣', matchedBadges: 4, cardCount: 4,
    });
  // 营地关闭→回到胜局（营地操作不重建胜利局：棋盘/进度/勾选章原样）。
  await step('camp-close-back', '[data-flow-frame="camp-list-pre"] .pet-close',
    "var f=document.querySelector('[data-flow-frame=\"result\"]');!f.hidden", {
      frame: 'result', boardProgress: '2 / 2 对共鸣', matchedBadges: 4, cardCount: 4,
    });
  // 重开营地：40 碎片只发一次（余额不因营地往返翻倍）。
  await step('camp-reopen', '[data-flow-frame="result"] .result-action--camp',
    "var f=document.querySelector('[data-flow-frame=\"camp-list-pre\"]');!f.hidden", {
      frame: 'camp-list-pre', fragments: '40', reward: '本局奖励：首通 +40 记忆碎片',
      boardProgress: '2 / 2 对共鸣', matchedBadges: 4, cardCount: 4,
    });
  // 详情：蒲瞳（40 碎片可结识）。
  await step('camp-detail', '[data-flow-frame="camp-list-pre"] .pet-row-open[data-pet-id="pu-tong"]',
    "var f=document.querySelector('[data-flow-frame=\"camp-detail\"]');!f.hidden", {
      frame: 'camp-detail', boardProgress: '2 / 2 对共鸣', matchedBadges: 4, cardCount: 4,
    });
  // 确认：结识→确认兑换（原子兑换确认态）。
  await step('camp-confirm', '[data-flow-frame="camp-detail"] .pet-action--primary[data-action="prepare"]',
    "var f=document.querySelector('[data-flow-frame=\"camp-confirm\"]');!f.hidden", {
      frame: 'camp-confirm', boardProgress: '2 / 2 对共鸣', matchedBadges: 4, cardCount: 4,
    });
  // 成功：结识成功（已自动携带）。
  await step('camp-success', '[data-flow-frame="camp-confirm"] .pet-action--primary[data-action="confirm"]',
    "var f=document.querySelector('[data-flow-frame=\"camp-success\"]');!f.hidden", {
      frame: 'camp-success', boardProgress: '2 / 2 对共鸣', matchedBadges: 4, cardCount: 4,
    });
  // 携带：兑换成功返回营地列表——0 碎片 + 蒲瞳已携带（activePetId 已落 petMeta）。
  await step('camp-after-success', '[data-flow-frame="camp-success"] .pet-success-continue',
    "var f=document.querySelector('[data-flow-frame=\"camp-list-post\"]');!f.hidden", {
      frame: 'camp-list-post', fragments: '0', carried: true,
      boardProgress: '2 / 2 对共鸣', matchedBadges: 4, cardCount: 4,
    });
  // 携带态详情：蒲瞳已携带（切换携带共用同一携带入口，单宠链展示已携带态）。
  await step('camp-carry-state', '[data-flow-frame="camp-list-post"] .pet-row-open[data-pet-id="pu-tong"]',
    "var f=document.querySelector('[data-flow-frame=\"camp-detail-post\"]');!f.hidden", {
      frame: 'camp-detail-post', carried: true, fragments: '0',
      boardProgress: '2 / 2 对共鸣', matchedBadges: 4, cardCount: 4,
    });
  // 返回营地列表（幂等：余额/携带态不变）。
  await step('camp-back-list', '[data-flow-frame="camp-detail-post"] .pet-action--back',
    "var f=document.querySelector('[data-flow-frame=\"camp-list-post\"]');!f.hidden", {
      frame: 'camp-list-post', fragments: '0', carried: true,
      boardProgress: '2 / 2 对共鸣', matchedBadges: 4, cardCount: 4,
    });
  // 下一关：营地「继续下一关」→ L2 新局（携带蒲瞳、能量复位、进度保留 2/6）。
  await step('camp-next-l2', '[data-flow-frame="camp-list-post"] .pet-camp-continue',
    "var s=document.querySelector('main.scene[data-scene-section=\"camp-l2-putong-320\"]');!s.hidden", {
      scene: 'camp-l2-putong-320', frame: null, hudLevel: 'L2', cardCount: 6,
      boardProgress: '1 / 3 对共鸣', matchedBadges: 2,
    });
  console.log(`真实 Chrome 交互链完成：${entries.length} 步（结果→营地→详情→确认→成功→携带→下一关），逐步 DOM/资源审计全绿`);
  return entries;
}

function pngFileForScene(scene) {
  const legacy = {
    l4: 'l4-390x844.png',
    'l4-won': 'l4-won-390x844.png',
    l10: 'l10-320x568.png',
    dialog: 'level-select-320x568.png',
    'dialog-440': 'level-select-440x823.png',
    'result-lost': 'result-lost-411x781.png',
    'pet-empty-320': 'pet-empty-320x568.png',
    'pet-empty-390': 'pet-empty-390x844.png',
    'pet-collection-320': 'pet-collection-320x568.png',
    'pet-collection-390': 'pet-collection-390x844.png',
    'skill-putong-320': 'skill-putong-320x568.png',
    'skill-tuanyizai-390': 'skill-tuan-yi-zai-390x844.png',
    'skill-direction-compact-320': 'skill-dou-hao-wei-compact-320x568.png',
    'atlas-locked-320': 'atlas-locked-320x568.png',
    'atlas-confirm-390': 'atlas-confirm-390x844.png',
    'atlas-success-390': 'atlas-success-390x844.png',
    'atlas-carried-320': 'atlas-carried-320x568.png',
    'camp-result-l1': 'camp-result-l1-320x568.png',
    'camp-list-320': 'camp-list-320x568.png',
    'camp-detail-320': 'camp-detail-320x568.png',
    'camp-success-320': 'camp-success-320x568.png',
    'camp-l2-putong-320': 'camp-l2-putong-320x568.png',
  };
  if (legacy[scene.id]) return legacy[scene.id];
  if (scene.id.startsWith('skill-direction-') && scene.id.endsWith('-390')) {
    const direction = scene.id.slice('skill-direction-'.length, -'-390'.length);
    return `skill-dou-hao-wei-${direction}-390x844.png`;
  }
  throw new Error(`场景缺少 PNG 文件名映射：${scene.id}`);
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    `${process.env.LOCALAPPDATA ?? ''}/Google/Chrome/Application/chrome.exe`,
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  const executable = candidates.find((candidate) => existsSync(candidate));
  if (!executable) throw new Error('未找到真实 Chrome；请用 CHROME_PATH 指定 chrome 可执行文件');
  return executable;
}

let api;
try {
  api = loadSharedRuntime();
  const scenarios = createScenarios(api);
  const output = path.join(root, 'index.html');
  writeFileSync(output, renderDocument(scenarios), 'utf8');
  const skipChrome = process.argv.includes('--no-chrome');
  let chromeAudits = [];
  let flowAudits = [];
  if (!skipChrome) {
    const exported = await exportChromeScenarios(scenarios, output);
    chromeAudits = exported.chromeAudits;
    flowAudits = exported.flowAudits;
  }
  if (!skipChrome) writeFileSync(output, renderDocument(scenarios, chromeAudits, flowAudits), 'utf8');
  for (const scene of scenarios) {
    const pet = scene.petCollectionVisible
      ? `, petCollection(3 pets, ${scene.petCollection.fragmentsText} 碎片)`
      : `, pet=${scene.actions.hasPet ? 'carried' : 'empty'}`;
    console.log(`${scene.id}: ${scene.width}x${scene.height}, L${scene.config.level}, ${scene.board.cards.length} cards, fits=${scene.layout.fits}, compact=${scene.layout.compactLevel}${pet}`);
  }
  console.log(`已生成 ${output}（${scenarios.length} 场景）`);
  console.log(`Chrome 打开 ${pathToFileURL(output).href}?scene=l4；默认已通过 CDP 精确视口导出全部 PNG、执行 DOM 审计并驱动营地交互链（结果→营地→详情→确认→成功→携带→下一关，Input.dispatchMouseEvent 真实点击；--no-chrome 仅调试 HTML；不是微信模拟器）`);
} finally {
  if (api?.runtime) rmSync(api.runtime, { recursive: true, force: true });
}


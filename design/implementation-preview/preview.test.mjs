import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.join(root, 'index.html'), 'utf8');
const buildSource = readFileSync(path.join(root, 'build.mjs'), 'utf8');
const json = html.match(/<script id="implementation-preview-data" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
assert.ok(json, 'implementation VM manifest must exist');
const manifest = JSON.parse(json);
const scenes = Object.fromEntries(manifest.scenes.map((scene) => [scene.id, scene]));
const chromeAuditJson = html.match(/<script id="implementation-preview-chrome-audits" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
assert.ok(chromeAuditJson, 'real Chrome audit manifest must exist');
const chromeAudits = JSON.parse(chromeAuditJson);
const flowAuditJson = html.match(/<script id="implementation-preview-flow-audits" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
assert.ok(flowAuditJson, 'camp flow audit manifest must exist');
const flowAudits = JSON.parse(flowAuditJson);
const directions = ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'];
const directionSceneIds = directions.map((direction) => `skill-direction-${direction}-390`);
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function section(id) {
  const match = html.match(new RegExp(`<main[^>]*data-scene-section="${id}"[\\s\\S]*?<\\/main>`));
  assert.ok(match, `missing rendered section ${id}`);
  return match[0];
}

function assertPng(file, width, height) {
  const png = readFileSync(file);
  assert.ok(png.length > 10_000, `${path.basename(file)} should contain rich rendered pixels`);
  assert.ok(png.subarray(0, 8).equals(pngSignature), `${file}: invalid PNG signature`);
  assert.equal(png.readUInt32BE(8), 13, `${file}: invalid IHDR length`);
  assert.equal(png.subarray(12, 16).toString('ascii'), 'IHDR');
  assert.equal(png.readUInt32BE(16), width, `${file}: wrong width`);
  assert.equal(png.readUInt32BE(20), height, `${file}: wrong height`);
  assert.ok(png.includes(Buffer.from('IDAT')), `${file}: missing IDAT`);
  assert.equal(png.subarray(-8, -4).toString('ascii'), 'IEND', `${file}: missing IEND`);
}

test('完全离线：HTML 只引用存在的本地 PNG，组件 WXSS 与 shared VM 构建链真实存在', () => {
  assert.doesNotMatch(html, /<script[^>]+src=|<link\s|<iframe\s|https?:\/\//i);
  const references = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(references.length >= 10, 'local fruit and companion images must be rendered');
  for (const reference of references) {
    assert.doesNotMatch(reference, /^(?:https?:)?\/\//i);
    assert.ok(reference.endsWith('.png'), `non-PNG runtime resource: ${reference}`);
    const absolute = path.resolve(root, reference);
    assert.ok(statSync(absolute).isFile(), `missing local resource ${reference}`);
    const png = readFileSync(absolute);
    assert.ok(png.subarray(0, 8).equals(pngSignature), `invalid local PNG ${reference}`);
    assert.equal(png.subarray(12, 16).toString('ascii'), 'IHDR');
  }
  for (const marker of [
    '/* 实际组件样式：miniprogram/components/shared/theme.wxss */',
    '/* 实际组件样式：miniprogram/components/memory-board/index.wxss */',
    '/* 实际组件样式：miniprogram/components/level-select-dialog/index.wxss */',
    '/* 实际组件样式：miniprogram/components/pet-collection-dialog/index.wxss */',
    'class="mm-table mm-table-rim board-table"',
    'class="mm-dialog pet-panel"',
    'board-card--mismatch',
    'companion-empty-slot',
    'pet-collection-overlay',
    // 右上「声音设置」按钮镜像：与组件 WXML 同构（主/副文案 + ♫ 徽记 + role/aria）。
    'class="hud-world-mark hud-audio-trigger" role="button" aria-label="打开声音设置，浮岛晨息与游戏音效"',
    '<div class="hud-world-name">声音设置</div><div class="hud-world-sub">浮岛晨息 · 音效</div>',
    'hud-world-glyph" aria-hidden="true">♫</div>',
  ]) {
    assert.ok(html.includes(marker), `missing component implementation ${marker}`);
  }
  // 旧世界铭牌英文副文案退场：30 个场景均不得再出现（可发现性修复回归锁）。
  assert.doesNotMatch(html, /MEMORY ISLES/, 'retired world-mark copy must not appear in any rendered scene');
  for (const builder of [
    'buildHudViewModel', 'buildActionsViewModel', 'buildCompanionGuide',
    'buildMemoryBoard', 'buildLevelSelectViewModel', 'buildResultViewModel',
    'buildPetCollectionViewModel', 'computeGameLayout', 'buildLayoutRpx',
  ]) {
    assert.ok(buildSource.includes(`.${builder}(`), `preview must call actual ${builder}`);
  }
  // petMeta fixtures 经真实领域函数构造：新档、L1 首通 40 碎片、兑换自动携带。
  for (const domainCall of [
    '.pets.createPetMeta(',
    '.pets.applyLevelReward(',
    '.pets.redeemPet(',
    '.petSkills.canUsePetSkill(',
    '.petSkills.usePetSkill(',
    '.petAtlas.buildPetAtlasItems(',
    '.petAtlas.buildPetAtlasSuccess(',
    '.viewModels.buildPetCollectionCampProperties(',
  ]) {
    assert.ok(buildSource.includes(domainCall), `preview must use real domain API: ${domainCall}`);
  }
  for (const cdpCall of [
    'Emulation.setDeviceMetricsOverride', 'Page.captureScreenshot', 'Page.navigate',
    'Target.createTarget', 'Target.attachToTarget', 'Input.dispatchMouseEvent',
  ]) {
    assert.ok(buildSource.includes(cdpCall), `preview export must drive real Chrome CDP: ${cdpCall}`);
  }
  assert.doesNotMatch(html, /后续开放/, 'retired future copy must not appear in any rendered scene');
  // 页尾内嵌 DOM 审计脚本（真实 Chrome 打开后把结果写回 implementation-preview-audit）。
  assert.ok(html.includes('implementation-preview-audit'), 'embedded DOM audit script must exist');
  assert.match(html, /非微信模拟器/);
  // 营地交互链：真实点击锚点（去营地 CTA / 交互帧 / 可重跑审计）内嵌页面。
  assert.ok(html.includes('去营地结识与配置宠物'), 'camp entry CTA must be rendered');
  assert.ok(html.includes('共鸣营地'), 'camp title must be rendered');
  assert.ok(html.includes('data-flow-frame="result"'), 'flow result frame must exist');
  assert.ok(html.includes('window.__previewAudit'), 're-runnable audit hook must exist');
});

test('三十场景精确覆盖：十既有 + 三宠技能（八方向+320密集）+ 图鉴四交互 + 营地五场景，布局完整且卡片 id 唯一', () => {
  assert.deepEqual(Object.keys(scenes), [
    'l4', 'l4-won', 'l10', 'dialog', 'dialog-440', 'result-lost',
    'pet-empty-320', 'pet-empty-390', 'pet-collection-320', 'pet-collection-390',
    'skill-putong-320', ...directionSceneIds, 'skill-direction-compact-320', 'skill-' + 'tuanyizai-390',
    'atlas-locked-320', 'atlas-confirm-390', 'atlas-success-390', 'atlas-carried-320',
    'camp-result-l1', 'camp-list-320', 'camp-detail-320', 'camp-success-320', 'camp-l2-putong-320',
  ]);
  assert.deepEqual(
    [scenes.l4.width, scenes.l4.height, scenes.l4.config.level, scenes.l4.board.cards.length],
    [390, 844, 4, 12],
  );
  assert.deepEqual(
    [scenes.l4.board.rows, scenes.l4.board.columns, scenes.l4.hud.timeText],
    [3, 4, '00:58'],
  );
  // 既有六场景显式使用「已拥有并携带蒲瞳」petMeta 夹具：主 CTA 保持宠物提示形态。
  for (const id of ['l4', 'l4-won', 'l10', 'dialog', 'dialog-440', 'result-lost']) {
    assert.equal(scenes[id].actions.hasPet, true, `${id}: carried pu-tong fixture`);
    assert.equal(scenes[id].actions.hintChargeText, '−1 共鸣', `${id}: pet hint charge`);
    assert.equal(scenes[id].companion.hasPet, true, `${id}: companion has pet`);
    assert.equal(scenes[id].companion.petName, '蒲瞳', `${id}: companion pet name`);
    assert.equal(scenes[id].petCollection.pets[0].status, 'carried', `${id}: pu-tong carried in collection`);
  }
  assert.deepEqual(
    [scenes['l4-won'].width, scenes['l4-won'].height, scenes['l4-won'].config.level, scenes['l4-won'].board.cards.length],
    [390, 844, 4, 12],
  );
  // L4 全部配对（用户 387×858 实机截图场景复刻）：12 张全翻开全配对、6/6 进度。
  assert.deepEqual(
    [scenes['l4-won'].board.rows, scenes['l4-won'].board.columns],
    [3, 4],
  );
  assert.equal(scenes['l4-won'].board.progress.matchedPairs, 6);
  assert.equal(scenes['l4-won'].board.progress.totalPairs, 6);
  assert.equal(scenes['l4-won'].board.progress.progressText, '6 / 6 对共鸣');
  assert.equal(scenes['l4-won'].board.progress.pips.filter(Boolean).length, 6);
  assert.equal(scenes['l4-won'].board.cards.filter((card) => card.matched && card.faceUp).length, 12);
  // won 态：提示 CTA 禁用（预览同时呈现新版禁用层级/对比度）。
  assert.equal(scenes['l4-won'].actions.hintDisabled, true);
  assert.equal((section('l4-won').match(/board-match-badge/g) ?? []).length, 12);
  assert.equal((section('l4-won').match(/actions-hint--disabled/g) ?? []).length, 1);
  assert.equal((section('l4-won').match(/data-card-id=/g) ?? []).length, 12);
  assert.deepEqual(
    [scenes.l10.width, scenes.l10.height, scenes.l10.config.level, scenes.l10.board.cards.length],
    [320, 568, 10, 30],
  );
  assert.deepEqual([scenes.l10.board.rows, scenes.l10.board.columns], [6, 5]);
  assert.equal(new Set(scenes.l10.board.cards.map((card) => card.id)).size, 30);
  assert.equal((section('l10').match(/data-card-id=/g) ?? []).length, 30);
  assert.equal((section('l4').match(/data-card-id=/g) ?? []).length, 12);
  // 新四场景：L1（2×2 四卡）双视口；图鉴场景弹层可见。
  for (const [id, width, height] of [
    ['pet-empty-320', 320, 568], ['pet-empty-390', 390, 844],
    ['pet-collection-320', 320, 568], ['pet-collection-390', 390, 844],
  ]) {
    assert.deepEqual(
      [scenes[id].width, scenes[id].height, scenes[id].config.level, scenes[id].board.cards.length],
      [width, height, 1, 4],
    );
    assert.deepEqual([scenes[id].board.rows, scenes[id].board.columns], [2, 2]);
    assert.equal(new Set(scenes[id].board.cards.map((card) => card.id)).size, 4);
    assert.equal((section(id).match(/data-card-id=/g) ?? []).length, 4);
  }
  assert.equal(scenes['pet-empty-320'].petCollectionVisible, false);
  assert.equal(scenes['pet-collection-320'].petCollectionVisible, true);
  assert.equal(scenes['pet-collection-390'].petCollectionVisible, true);
  // 进度区与组件同构：在浅绿 felt 子树之外（独立深绿桌框进度带）。
  for (const id of Object.keys(scenes)) {
    const boardHtml = section(id);
    const feltClose = boardHtml.indexOf('</div></div>\n        <div class="board-progress"');
    assert.ok(feltClose > 0, `${id}: board-progress must sit outside board-felt`);
  }
  for (const scene of manifest.scenes) {
    assert.equal(scene.layout.fits, true, `${scene.id}: layout must fit`);
    assert.equal(scene.layout.overflowY, 0, `${scene.id}: no vertical overflow`);
    assert.equal(scene.layout.totalUsedHeight, scene.layout.availableHeight, `${scene.id}: spare must fill table, not external translate`);
    assert.ok(Math.abs(
      (scene.layout.board.height - 2 * (scene.layout.board.top - scene.layout.table.top - scene.layout.table.paddingTop)) -
      (scene.layout.rows * scene.layout.board.cardHeight + (scene.layout.rows - 1) * scene.layout.board.gapY)
    ) <= 0.011, `${scene.id}: card tracks must not be stretched`);
    assert.ok(scene.layout.primaryAction.top + scene.layout.primaryAction.height <= scene.layout.availableHeight + 0.01);
    assert.ok(scene.layout.table.left + scene.layout.table.width <= scene.width + 0.01);
    assert.ok(scene.layoutRpx.board.cardWidth > 0);
  }
});

test('空宠物位场景（320/390）：无默认蒲瞳、无可用 −1 共鸣，空位为静态提示（无结识入口）', () => {
  for (const id of ['pet-empty-320', 'pet-empty-390']) {
    const scene = scenes[id];
    // VM：空态契约——不给免费蒲瞳，不显示技能消耗。
    assert.equal(scene.companion.hasPet, false, `${id}: no default pet`);
    assert.equal(scene.companion.petId, '', `${id}: no pet id`);
    assert.equal(scene.companion.petName, '', `${id}: no pet name`);
    assert.equal(scene.companion.petImage, '', `${id}: no pet image`);
    assert.equal(scene.companion.guide, '暂无伙伴——通关后在胜后营地结识并配置出战伙伴。');
    assert.equal(scene.actions.hasPet, false, `${id}: actions static empty state`);
    // VM 兼容字段保留（局中组件不渲染，营地才是唯一结识场景）。
    assert.equal(scene.actions.hintLabel, '结识拾忆灵');
    assert.equal(scene.actions.hintCaption, '记忆碎片可兑换伙伴');
    assert.equal(scene.actions.hintChargeText, '', `${id}: no −1 共鸣 charge`);
    assert.equal(scene.actions.hintsRemaining, 0);
    assert.equal(scene.actions.hintAriaLabel, '结识拾忆灵，前往宠物图鉴');
    // 图鉴 VM（新档）：0 碎片、蒲瞳不可兑换。
    assert.equal(scene.petCollection.fragments, 0);
    assert.equal(scene.petCollection.pets[0].status, 'insufficient');
    // 空态碰撞预算回归：紧凑空态气泡（眉题 + 单行静态提示 + 3xs×2 padding ≈ 45px，
    // 低于旧「眉题 + 44px 药丸」≈ 69px）必须完整落在陪伴区 top → board.top 预算内
    //（曾溢出压卡的数值锁，静态化后只紧不松）。
    assert.ok(
      scene.layout.board.top - scene.layout.companion.top >= 72,
      `${id}: empty-state bubble budget ${scene.layout.board.top - scene.layout.companion.top}px`,
    );
    // 渲染：空宠物位 + 静态提示；不出现蒲瞳形象、名称、消耗角标与任何结识入口。
    const htmlSection = section(id);
    assert.ok(htmlSection.includes('companion-empty-slot'), `${id}: empty slot rendered`);
    assert.ok(htmlSection.includes('◇'), `${id}: empty slot glyph`);
    assert.ok(htmlSection.includes('EMPTY SEAT'), `${id}: empty seat tag`);
    assert.ok(htmlSection.includes('空宠物位与暂无伙伴提示'), `${id}: empty state aria`);
    // 局中零结识入口：无 meet 药丸 / meet CTA（胜后营地统一承接结识与携带）。
    assert.equal((htmlSection.match(/companion-meet/g) ?? []).length, 0, `${id}: no meet entry`);
    assert.ok(htmlSection.includes('companion-empty-hint'), `${id}: static empty hint`);
    assert.ok(htmlSection.includes('暂无伙伴 · 通关后结识'), `${id}: static hint copy`);
    // 空态气泡为紧凑结构（眉题 + 单行静态提示）：长引导句不垂直堆叠（曾致
    // 320×568 空态溢出压卡），完整句子保留在气泡 aria-label 供读屏。
    assert.ok(htmlSection.includes('companion-speech--empty'), `${id}: compact empty speech`);
    assert.ok(!htmlSection.includes('class="companion-text"'), `${id}: no stacked guide text`);
    assert.ok(htmlSection.includes(`aria-label="${scene.companion.guide.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`), `${id}: guide kept in aria`);
    // game-actions 无宠物分支：静态「暂无伙伴」状态位（非按钮、不抛 meet/hint）。
    assert.ok(htmlSection.includes('actions-status--empty'), `${id}: static empty status`);
    assert.ok(htmlSection.includes('通关后到营地配置出战伙伴'), `${id}: static status caption`);
    assert.ok(!htmlSection.includes('mm-cta-primary'), `${id}: no primary CTA without pet`);
    assert.ok(!htmlSection.includes('结识拾忆灵'), `${id}: no meet CTA copy`);
    assert.ok(!htmlSection.includes('mm-companion-pet'), `${id}: no default pu-tong image`);
    assert.ok(!htmlSection.includes('蒲瞳'), `${id}: no pu-tong text`);
    assert.ok(!htmlSection.includes('−1 共鸣'), `${id}: no hint charge`);
    assert.ok(!htmlSection.includes('actions-hint-charge'), `${id}: no charge badge`);
    assert.ok(!htmlSection.includes('actions-hint--meet'), `${id}: no meet CTA variant`);
    // 无弹层：图鉴未打开。
    assert.ok(!htmlSection.includes('pet-collection-overlay'), `${id}: collection closed`);
  }
});

test('宠物图鉴列表（320/390）：三宠真实 PNG、独立 locked/可结识状态、价格前置关分行', () => {
  for (const id of ['pet-collection-320', 'pet-collection-390']) {
    const scene = scenes[id];
    const overlay = scene.layout.overlays.petCollection;
    const grid = overlay.grid;
    assert.equal(scene.petCollection.fragments, 40, `${id}: fragments from L1 first clear`);
    assert.equal(scene.petCollection.fragmentsText, '40');
    assert.equal(scene.petCollection.pets.length, 3);
    const [puTong, douHaoWei, tuanYiZai] = scene.petCollection.pets;
    assert.equal(puTong.status, 'redeemable');
    assert.equal(puTong.statusText, '可兑换');
    assert.equal(puTong.fragmentCost, 40);
    assert.equal(puTong.requiredCompletedLevel, 1);
    for (const [item, price, level, file] of [
      [douHaoWei, 110, 3, 'dou-hao-wei'],
      [tuanYiZai, 240, 6, 'tuan-yi-zai'],
    ]) {
      assert.equal(item.status, 'insufficient', `${id}: prerequisite/fragments still locked`);
      assert.equal(item.fragmentCost, price);
      assert.equal(item.requiredCompletedLevel, level);
      assert.equal(item.image, `/assets/pets/${file}.png`);
      const atlas = scene.atlas.items.find((entry) => entry.petId === item.petId);
      assert.equal(atlas.atlasStatus, 'locked');
    }
    assert.equal(puTong.image, '/assets/pets/pu-tong.png');
    assert.equal(scene.atlas.items.find((entry) => entry.petId === 'pu-tong').atlasStatus, 'available');
    assert.equal(overlay.fits, true, `${id}: overlay fits`);
    assert.equal(grid.rows, 3);
    assert.equal(grid.columns, 1);
    assert.ok(overlay.top >= 0 && overlay.top + overlay.height <= scene.height + 0.01);
    assert.ok(overlay.left >= 0 && overlay.left + overlay.width <= scene.width + 0.01);
    assert.ok(grid.itemHeight >= 44 && grid.buttonHeight >= 44 && grid.actionWidth >= 44);
    assert.ok(overlay.closeTargetPx >= 44);
    const trackTotal = grid.columns * grid.itemWidth + (grid.columns - 1) * grid.gapX;
    assert.ok(trackTotal < overlay.width - 2 * overlay.padding - 4);
    const htmlSection = section(id);
    assert.ok(htmlSection.includes('aria-modal="true"'));
    assert.ok(htmlSection.includes('关闭宠物图鉴'));
    assert.equal((htmlSection.match(/data-pet-id="/g) ?? []).length, 3, `${id}: three detail-open rows`);
    assert.equal((htmlSection.match(/pet-figure-image/g) ?? []).length, 3, `${id}: all real pet PNGs`);
    assert.equal((htmlSection.match(/pet-figure-placeholder/g) ?? []).length, 0);
    assert.equal((htmlSection.match(/pet-action/g) ?? []).length, 0, `${id}: list uses whole-row detail action only`);
    assert.ok(htmlSection.includes('pet-atlas-status--available'));
    assert.equal((htmlSection.match(/pet-atlas-status--locked/g) ?? []).length, 2);
    assert.ok(htmlSection.includes('>40</div>'), `${id}: balance 40`);
    for (const text of ['40 碎片', '110 碎片', '240 碎片', '需通关第 1 关', '需通关第 3 关', '需通关第 6 关']) {
      assert.ok(htmlSection.includes(text), `${id}: missing ${text}`);
    }
    assert.ok(!htmlSection.includes('后续开放'));
    assert.ok(!htmlSection.includes(' · 需通关'), `${id}: price and prerequisite must wrap as independent rows`);
    assert.ok(htmlSection.includes('pet-footer'));
  }
});

test('图鉴 locked/确认/成功/已携带：三宠独立文案与状态均来自 pet-atlas 和真实 petMeta', () => {
  const locked = scenes['atlas-locked-320'];
  assert.equal(locked.petCollection.fragments, 0);
  assert.deepEqual(locked.atlas.items.map((item) => item.atlasStatus), ['locked', 'locked', 'locked']);
  assert.deepEqual(locked.atlas.items.map((item) => item.image), [
    '/assets/pets/pu-tong.png', '/assets/pets/dou-hao-wei.png', '/assets/pets/tuan-yi-zai.png',
  ]);
  assert.equal((section('atlas-locked-320').match(/pet-figure-image/g) ?? []).length, 3);
  assert.ok(!section('atlas-locked-320').includes('后续开放'));

  const confirm = scenes['atlas-confirm-390'];
  assert.equal(confirm.atlas.mode, 'detail');
  assert.equal(confirm.atlas.detail.petId, 'pu-tong');
  assert.equal(confirm.atlas.detail.atlasStatus, 'available');
  assert.equal(confirm.atlas.confirmingPetId, 'pu-tong');
  assert.equal(confirm.atlas.detail.personality, '安静敏锐 · 区域凝视者');
  const confirmHtml = section('atlas-confirm-390');
  assert.ok(confirmHtml.includes('确认结识蒲瞳？'));
  assert.ok(confirmHtml.includes('将使用 40 碎片'));
  assert.ok(confirmHtml.includes('别怕记不住，我会陪你先看清这一小片。'));
  assert.ok(confirmHtml.includes('叶耳能听见记忆浮岛的细微回响'));
  assert.ok(confirmHtml.includes('data-action="confirm"'));
  assert.ok(confirmHtml.includes('data-action="cancel"'));
  assert.ok(confirmHtml.includes('确认兑换'));
  assert.ok(confirmHtml.includes('再想想'));

  const success = scenes['atlas-success-390'];
  assert.equal(success.atlas.success.petId, 'dou-hao-wei');
  assert.equal(success.atlas.success.line, '逗号尾已经迫不及待啦，下一段路就让我领跑！');
  assert.ok(success.atlas.success.announcement.includes('逗号尾结识成功，已自动携带。'));
  assert.equal(success.petCollection.pets[1].status, 'carried');
  assert.equal(success.petCollection.pets[1].carried, true);
  const successHtml = section('atlas-success-390');
  assert.ok(successHtml.includes('pet-success-overlay'));
  assert.ok(successHtml.includes('NEW MEMORY FRIEND'));
  assert.ok(successHtml.includes('逗号尾已经迫不及待啦，下一段路就让我领跑！'));
  assert.ok(successHtml.includes('已自动携带'));
  assert.ok(successHtml.includes('../../miniprogram/assets/pets/dou-hao-wei.png'));

  const carried = scenes['atlas-carried-320'];
  assert.equal(carried.atlas.detail.petId, 'tuan-yi-zai');
  assert.equal(carried.atlas.detail.atlasStatus, 'active');
  assert.equal(carried.atlas.detail.personality, '沉稳勇敢 · 精准引航员');
  assert.equal(carried.petCollection.pets[2].status, 'carried');
  const carriedHtml = section('atlas-carried-320');
  assert.ok(carriedHtml.includes('pet-state--carried'));
  assert.ok(carriedHtml.includes('已携带'));
  assert.ok(carriedHtml.includes('括号状双翼合拢时像一枚小小圆环'));
  assert.ok(carriedHtml.includes('等你准备好，我会把最重要的那一张指给你。'));
  assert.ok(carriedHtml.includes('../../miniprogram/assets/pets/tuan-yi-zai.png'));
  // 图鉴详情返回重排：底部整行「返回列表」次级操作（卡片顶部无返回胶囊），
  // 带左箭头装饰（aria-hidden）与固定 aria-label。
  const atlasHeading = carriedHtml.slice(
    carriedHtml.indexOf('pet-detail-heading'),
    carriedHtml.indexOf('pet-detail-copy', carriedHtml.indexOf('pet-detail-heading')),
  );
  assert.ok(!atlasHeading.includes('data-action="back"'), 'atlas detail heading must not carry the back action');
  assert.ok(carriedHtml.includes('pet-detail-footer'), 'atlas detail renders the detail footer band');
  assert.ok(carriedHtml.includes('aria-label="返回宠物列表"'));
  assert.ok(carriedHtml.includes('返回列表'));
  assert.ok(carriedHtml.includes('pet-back-arrow" aria-hidden="true"'));
  assert.ok(!carriedHtml.includes('pet-camp-footer'), 'atlas detail must not render the camp footer');
  assert.ok(!carriedHtml.includes('返回营地'), 'atlas detail uses the list copy, not the camp copy');
});

test('蒲瞳候选与团翼仔精准照亮：真实 effect/共享 VM、正确 partner、独立 PNG 与卡片表现', () => {
  const pu = scenes['skill-putong-320'];
  assert.equal(pu.board.skill.kind, 'candidates');
  assert.equal(pu.board.skill.petId, 'pu-tong');
  const puAnchor = pu.board.cards.find((card) => card.id === pu.board.skill.anchorId);
  const puPartner = pu.board.cards.find((card) => card.id !== puAnchor.id && card.symbol === puAnchor.symbol);
  assert.ok(pu.board.skill.candidateIds.includes(puPartner.id), 'candidate region must contain the true partner');
  assert.ok(pu.board.skill.candidateIds.length >= 2 && pu.board.skill.candidateIds.length <= 4);
  assert.equal(pu.board.skill.partnerId, undefined, 'candidate effect must not expose partnerId');
  for (const card of pu.board.cards) {
    if (pu.board.skill.candidateIds.includes(card.id)) {
      assert.equal(card.faceUp, false, `${card.id}: candidate must stay face-down`);
      assert.equal(card.candidate, true);
    }
  }
  assert.equal(puPartner.faceUp, false, 'candidate must not flip the answer');
  assert.equal(pu.board.cards.filter((card) => card.faceUp).length, 1, 'only the anchor is face-up');
  assert.equal(pu.actions.petImage, '/assets/pets/pu-tong.png');
  assert.equal(pu.companion.petImage, '/assets/pets/pu-tong.png');
  assert.equal(pu.actions.skillKind, 'candidates');
  assert.equal(pu.actions.hintsRemaining, 0);
  assert.equal(pu.board.interactive, false);
  assert.ok(section('skill-putong-320').includes('board-candidate-region'));
  assert.ok(section('skill-putong-320').includes('actions-hint--candidates'));

  const tuanId = 'skill-' + 'tuanyizai-390';
  const tuan = scenes[tuanId];
  assert.equal(tuan.board.skill.kind, 'reveal');
  assert.equal(tuan.board.skill.petId, 'tuan-yi-zai');
  const anchor = tuan.board.cards.find((card) => card.id === tuan.board.skill.anchorId);
  const partner = tuan.board.cards.find((card) => card.id !== anchor.id && card.symbol === anchor.symbol);
  assert.equal(tuan.board.skill.partnerId, partner.id);
  assert.deepEqual(tuan.board.skill.revealedIds, [anchor.id, partner.id]);
  assert.equal(anchor.faceUp, true);
  assert.equal(partner.faceUp, true, 'precise skill temporarily reveals the true partner');
  assert.equal(tuan.board.cards.filter((card) => card.precise).length, 2);
  assert.equal(tuan.actions.petImage, '/assets/pets/tuan-yi-zai.png');
  assert.equal(tuan.companion.petImage, '/assets/pets/tuan-yi-zai.png');
  assert.equal(tuan.actions.skillKind, 'reveal');
  assert.equal((section(tuanId).match(/board-precise-pair/g) ?? []).length, 2);
  assert.ok(section(tuanId).includes('actions-hint--reveal'));
});

test('逗号尾八方向 + 320 密集档：罗盘/脚印/朝向真实一致，partner 与其他卡不被翻开', () => {
  const presentation = {
    up: ['上方', '↑'], 'up-right': ['右上方', '↗'], right: ['右方', '→'],
    'down-right': ['右下方', '↘'], down: ['下方', '↓'], 'down-left': ['左下方', '↙'],
    left: ['左方', '←'], 'up-left': ['左上方', '↖'],
  };
  for (const id of [...directionSceneIds, 'skill-direction-compact-320']) {
    const scene = scenes[id];
    const direction = id === 'skill-direction-compact-320' ? 'up' : id.slice('skill-direction-'.length, -'-390'.length);
    const skill = scene.board.skill;
    assert.equal(skill.kind, 'direction', id);
    assert.equal(skill.petId, 'dou-hao-wei');
    assert.equal(skill.direction, direction);
    assert.deepEqual([skill.directionLabel, skill.arrow], presentation[direction]);
    assert.equal(skill.footprintCount, Math.abs(skill.rowDelta) + Math.abs(skill.columnDelta));
    assert.equal(skill.footprints.length, skill.footprintCount);
    assert.equal(skill.partnerId, undefined, `${id}: direction must not expose partnerId`);
    assert.equal(scene.companion.petFacing, direction);
    assert.equal(scene.companion.directionLabel, skill.directionLabel);
    assert.equal(scene.companion.directionArrow, skill.arrow);
    assert.equal(scene.actions.petImage, '/assets/pets/dou-hao-wei.png');
    const anchor = scene.board.cards.find((card) => card.id === skill.anchorId);
    const partner = scene.board.cards.find((card) => card.id !== anchor.id && card.symbol === anchor.symbol);
    assert.equal(partner.faceUp, false, `${id}: partner must stay face-down`);
    assert.equal(scene.board.cards.filter((card) => card.faceUp).length, 1, `${id}: only anchor flips`);
    const html = section(id);
    assert.ok(html.includes(`data-direction="${direction}"`));
    assert.ok(html.includes('companion-speech--direction'));
    assert.equal((html.match(/class="board-footprint"/g) ?? []).length, skill.footprintCount);
    assert.equal((html.match(/board-direction-compass/g) ?? []).length, 1);
  }
});

test('选关恰好 10 关：六关解锁、总星光 1,860、最佳记录与锁关真实来自 VM', () => {
  const vm = scenes.dialog.levelSelect;
  assert.equal(vm.visible, true);
  assert.equal(vm.levels.length, 10);
  assert.deepEqual(vm.levels.map((level) => level.level), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(vm.unlockedCount, 6);
  assert.equal(vm.totalStarlight, 1860);
  assert.equal(vm.totalStarlightText, '1,860');
  assert.equal(vm.levels.filter((level) => level.locked).length, 4);
  assert.equal(vm.levels[5].active, true);
  assert.equal(vm.levels[5].bestRecordText, '15 步 · 01:20');
  assert.equal((section('dialog').match(/data-level="\d+"/g) ?? []).length, 10);
  assert.match(section('dialog'), /aria-modal="true"/);
  assert.match(section('dialog'), /关闭选关弹层/);
});

test('440×823 选关（实机回归）：固定 2×5 十关完整同屏 + 主题关闭徽章', () => {
  const scene = scenes['dialog-440'];
  const overlay = scene.layout.overlays.levelSelect;
  assert.deepEqual([scene.width, scene.height, scene.config.level], [440, 823, 6]);
  // 固定 2×5：几何层面锁死两列轨道与完整面板高度（不再回卷单列、L10 贴底）。
  assert.equal(overlay.grid.columns, 2);
  assert.equal(overlay.grid.rows, 5);
  assert.equal(overlay.fits, true);
  assert.ok(overlay.top + overlay.height <= 823 + 0.01, 'panel must stay inside viewport');
  assert.ok(overlay.footerHeight > 0, 'footer must be visible at 440x823');
  const contentWidth = overlay.width - 2 * overlay.padding - 4;
  const trackTotal = 2 * overlay.grid.itemWidth + overlay.grid.gapX;
  assert.ok(trackTotal < contentWidth, 'two-column tracks must leave subpixel slack');
  // 渲染层面：显式两列 CSS Grid 轨道 + 10 关 + 主题关闭徽章（X 线段 + 双生叶）。
  const html = section('dialog-440');
  assert.ok(html.includes('grid-template-columns:repeat(2,'), 'level grid must use explicit 2-column CSS Grid tracks');
  assert.equal((html.match(/data-level="\d+"/g) ?? []).length, 10);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /关闭选关弹层/);
  assert.ok(html.includes('level-close-badge'));
  assert.equal((html.match(/level-close-x--/g) ?? []).length, 2);
  assert.equal((html.match(/level-close-leaf--/g) ?? []).length, 2);
  assert.ok(!html.includes('×</div>'), 'close glyph must be CSS strokes, not a × character');
  const vm = scene.levelSelect;
  assert.equal(vm.visible, true);
  assert.equal(vm.levels.length, 10);
  assert.equal(vm.unlockedCount, 6);
});

test('411×781 失败结算（实机回归）：lost 分支 + 统一 result-action 按钮基类', () => {
  const scene = scenes['result-lost'];
  const overlay = scene.layout.overlays.result;
  assert.deepEqual([scene.width, scene.height, scene.config.level], [411, 781, 6]);
  // lost 分支：won=false / hasNext=false / 超时标题 / 0 星。
  const vm = scene.result;
  assert.equal(vm.visible, true);
  assert.equal(vm.won, false);
  assert.equal(vm.hasNext, false);
  assert.equal(vm.title, '时间溜走了');
  assert.equal(vm.stars, 0);
  assert.equal(vm.stats.length, 4);
  assert.ok(overlay.fits, 'result overlay must fit 411x781');
  assert.ok(overlay.buttonHeight >= 44, 'result action hot area must be >= 44px');
  // 渲染层面：重试（金主操作）+ 选关（薄荷次操作）共用同一基类，等分等高。
  const html = section('result-lost');
  // 只检查结算弹层子树（背景 game-actions 的金色提示 CTA 与本卡无关）。
  const overlayHtml = html.slice(html.indexOf('result-overlay'));
  assert.match(overlayHtml, /aria-modal="true"/);
  assert.equal((overlayHtml.match(/class="result-action result-action--primary"/g) ?? []).length, 1);
  assert.equal((overlayHtml.match(/class="result-action result-action--secondary"/g) ?? []).length, 1);
  assert.ok(overlayHtml.includes('重试'));
  assert.ok(overlayHtml.includes('选关'));
  assert.ok(!overlayHtml.includes('下一关'));
  // 两个按钮同高（同一 buttonHeight 内联）且间距来自 buttonGapX。
  assert.equal((overlayHtml.match(new RegExp(`height:${overlay.buttonHeight}px`, 'g')) ?? []).length, 2);
  assert.ok(overlayHtml.includes(`gap:${overlay.buttonGapX}px`));
});

test('三十张真实 Chrome PNG：全部新图与受影响旧图均为精确视口且签名/IHDR/IDAT/IEND 完整', () => {
  assert.equal(chromeAudits.length, 30);
  assert.equal(new Set(chromeAudits.map((entry) => entry.fileName)).size, 30);
  for (const entry of chromeAudits) {
    const scene = scenes[entry.scene];
    assert.ok(scene, 'PNG scene must exist in VM manifest: ' + entry.scene);
    assertPng(path.join(root, entry.fileName), scene.width, scene.height);
  }
});

test('三十个真实 Chrome/CDP DOM 审计：无滚动/横溢出/碰撞，热区与字体字重契约全绿', () => {
  assert.equal(chromeAudits.length, Object.keys(scenes).length);
  for (const entry of chromeAudits) {
    const scene = scenes[entry.scene];
    const audit = entry.audit;
    assert.equal(audit.scene, scene.id);
    assert.equal(audit.viewport, `${scene.width}x${scene.height}`);
    assert.deepEqual(audit.issues, [], `${scene.id}: ${audit.issues.join('; ')}`);
    assert.equal(audit.fontFamilySet.length, 1, `${scene.id}: one computed font family`);
    assert.ok(audit.fontWeightSet.every((weight) => [400, 500, 600, 700].includes(weight)), `${scene.id}: font weights`);
    assert.ok(audit.audited > 0, `${scene.id}: collision/hotzone audit must inspect visible nodes`);
  }
  for (const id of ['skill-direction-up-390', 'skill-direction-compact-320']) {
    const audit = chromeAudits.find((entry) => entry.scene === id).audit;
    assert.ok(!audit.issues.some((issue) => issue.includes('companion-text x companion-direction-label')), `${id}: direction badge regression`);
  }
});

test('营地五场景：L1 短成绩结果 + 营地三宠列表 + 营地详情（返回+下一关）+ 结识成功 + 携带蒲瞳的 L2（真实 camp VM 与几何）', () => {
  // camp-result-l1：L1 全配对胜局（2/2）+ 短成绩结算 + 胜局「去营地」CTA；
  // 场景内联 6 个营地交互帧（列表/详情/确认/成功/兑换后列表/已携带详情）。
  const result = scenes['camp-result-l1'];
  assert.deepEqual(
    [result.width, result.height, result.config.level, result.board.cards.length],
    [320, 568, 1, 4],
  );
  assert.deepEqual([result.board.rows, result.board.columns], [2, 2]);
  assert.equal(result.board.progress.matchedPairs, 2);
  assert.equal(result.board.progress.totalPairs, 2);
  assert.equal(result.board.progress.progressText, '2 / 2 对共鸣');
  assert.equal(result.result.visible, true);
  assert.equal(result.result.won, true);
  assert.equal(result.result.hasNext, true);
  assert.equal(result.result.stats.length, 4, 'L1 短成绩四条战绩');
  assert.equal(result.actions.hasPet, false, '结算时 activePet 尚未携带（下一局才生效）');
  const resultHtml = section('camp-result-l1');
  assert.ok(resultHtml.includes('去营地'));
  assert.ok(resultHtml.includes('result-action--camp'));
  assert.ok(resultHtml.includes('class="result-actions result-actions--camp"'), '320 四操作预览必须与运行组件一致使用 2×2 容器');
  assert.ok(resultHtml.includes('aria-label="去营地结识与配置宠物"'));
  assert.ok(resultHtml.includes('data-flow="camp"'));
  assert.ok(resultHtml.includes('data-flow-frame="result"'));
  for (const frame of ['camp-list-pre', 'camp-detail', 'camp-confirm', 'camp-success', 'camp-list-post', 'camp-detail-post']) {
    assert.ok(resultHtml.includes(`data-flow-frame="${frame}" hidden`), `missing hidden flow frame ${frame}`);
  }

  // camp-list-320：共鸣营地标题/眉题、首通 +40 奖励摘要、40 余额、继续下一关 CTA。
  const list = scenes['camp-list-320'];
  assert.deepEqual(
    [list.width, list.height, list.config.level, list.board.cards.length],
    [320, 568, 1, 4],
  );
  assert.equal(list.camp.eyebrow, 'MEMORY CAMP');
  assert.equal(list.camp.title, '共鸣营地');
  assert.equal(list.camp.reward.summaryText, '本局奖励：首通 +40 记忆碎片');
  assert.equal(list.camp.reward.ariaLabel, '本局奖励，首次通关第 1 关，获得 40 记忆碎片');
  assert.equal(list.camp.continueLabel, '继续下一关');
  assert.equal(list.camp.hasNext, true);
  assert.equal(list.camp.continueAriaLabel, '继续下一关，带着当前伙伴出发');
  assert.equal(list.petCollection.fragments, 40);
  assert.equal(list.petCollection.pets[0].status, 'redeemable');
  assert.equal(list.petCollection.pets[1].status, 'insufficient');
  assert.equal(list.petCollection.pets[2].status, 'insufficient');
  const overlay = list.layout.overlays.petCollection;
  const grid = overlay.grid;
  // 营地面板高度公式（与 pet-collection-dialog camp 模式同构）必须单屏落界。
  const campHeight = overlay.height + overlay.balanceHeight + grid.gapY + grid.buttonHeight
    - overlay.footerHeight - (overlay.footerHeight > 0 ? overlay.padding : 0);
  assert.ok(overlay.top + campHeight <= 568 + 0.01, `camp panel must fit 320x568 (top=${overlay.top}, h=${campHeight})`);
  assert.ok(overlay.left >= 0 && overlay.left + overlay.width <= 320 + 0.01);
  assert.ok(grid.buttonHeight >= 44, 'camp continue CTA hot area >= 44px');
  const listHtml = section('camp-list-320');
  for (const marker of [
    '共鸣营地', 'MEMORY CAMP', '本局奖励：首通 +40 记忆碎片', '继续下一关',
    'pet-camp-reward', 'pet-camp-footer', 'pet-camp-continue',
    '继续下一关，带着当前伙伴出发', '>40</div>',
  ]) {
    assert.ok(listHtml.includes(marker), `camp list missing ${marker}`);
  }
  assert.ok(!listHtml.includes('pet-footer-copy'), 'camp footer replaces the normal atlas footer');
  assert.equal((listHtml.match(/data-atlas-pet-id="/g) ?? []).length, 3, 'three camp pet rows');
  assert.equal((listHtml.match(/pet-figure-image/g) ?? []).length, 3, 'all three real pet PNGs');
  assert.ok(!listHtml.includes('data-flow='), 'static camp scenes carry no flow anchors');

  // camp-detail-320：营地详情——操作区底部整行「返回营地」次级操作叠在
  // 「继续下一关」金色主 CTA 上方（卡片顶部无返回胶囊，关闭徽章仍在标题右上）。
  const campDetail = scenes['camp-detail-320'];
  assert.deepEqual(
    [campDetail.width, campDetail.height, campDetail.config.level, campDetail.board.cards.length],
    [320, 568, 1, 4],
  );
  assert.equal(campDetail.atlas.mode, 'detail');
  assert.equal(campDetail.atlas.detail.petId, 'pu-tong');
  assert.equal(campDetail.atlas.detail.atlasStatus, 'available');
  assert.equal(campDetail.camp.hasNext, true);
  assert.equal(campDetail.camp.continueLabel, '继续下一关');
  const campDetailHtml = section('camp-detail-320');
  // 详情卡顶部不再携带返回按钮（heading 内只有形象与身份）。
  const detailHeading = campDetailHtml.slice(
    campDetailHtml.indexOf('pet-detail-heading'),
    campDetailHtml.indexOf('pet-detail-copy', campDetailHtml.indexOf('pet-detail-heading')),
  );
  assert.ok(!detailHeading.includes('data-action="back"'), 'camp detail heading must not carry the back action');
  // DOM 顺序：返回营地（pet-camp-back）在继续下一关（pet-camp-continue）上方。
  assert.ok(campDetailHtml.indexOf('pet-camp-back') > -1, 'camp detail renders the back action');
  assert.ok(
    campDetailHtml.indexOf('pet-camp-back') < campDetailHtml.indexOf('pet-camp-continue'),
    'camp detail back must sit above the continue CTA',
  );
  for (const marker of [
    'aria-label="返回宠物列表"', '返回营地', 'pet-back-arrow" aria-hidden="true"',
    'class="pet-camp-footer"', '继续下一关', '结识',
  ]) {
    assert.ok(campDetailHtml.includes(marker), `camp detail missing ${marker}`);
  }
  assert.equal((campDetailHtml.match(/data-action="back"/g) ?? []).length, 1, 'one back entry in camp detail');
  // 详情态面板向上扩展：top 上移 gapY+buttonHeight、底边与列表态一致（单屏）。
  const detailOverlay = campDetail.layout.overlays.petCollection;
  const detailGrid = detailOverlay.grid;
  const detailExpand = detailGrid.gapY + detailGrid.buttonHeight;
  const detailCampHeight = detailOverlay.height + detailOverlay.balanceHeight + detailGrid.gapY
    + detailGrid.buttonHeight - detailOverlay.footerHeight
    - (detailOverlay.footerHeight > 0 ? detailOverlay.padding : 0) + detailExpand;
  assert.ok(
    detailOverlay.top - detailExpand + detailCampHeight <= 568 + 0.01,
    `camp detail panel must fit 320x568 (top=${detailOverlay.top - detailExpand}, h=${detailCampHeight})`,
  );
  assert.ok(detailOverlay.top - detailExpand >= 0, 'camp detail panel top must stay on screen');
  assert.ok(detailGrid.buttonHeight >= 44, 'camp detail back hot area >= 44px');
  assert.ok(!campDetailHtml.includes('data-flow='), 'static camp detail scene carries no flow anchors');

  // camp-success-320：蒲瞳结识成功（L1 首通链，已自动携带）。
  const success = scenes['camp-success-320'];
  assert.equal(success.atlas.success.petId, 'pu-tong');
  assert.equal(success.atlas.success.name, '蒲瞳');
  assert.equal(success.atlas.success.line, '从今天起，我会替你守住那些一闪而过的轮廓。');
  assert.ok(success.atlas.success.announcement.includes('蒲瞳结识成功，已自动携带。'));
  assert.equal(success.atlas.success.image, '/assets/pets/pu-tong.png');
  const successHtml = section('camp-success-320');
  assert.ok(successHtml.includes('pet-success-overlay'));
  assert.ok(successHtml.includes('结识成功'));
  assert.ok(successHtml.includes('已自动携带'));
  assert.ok(successHtml.includes('从今天起，我会替你守住那些一闪而过的轮廓。'));
  assert.ok(successHtml.includes('../../miniprogram/assets/pets/pu-tong.png'));

  // camp-l2-putong-320：营地「继续下一关」后的 L2 新局——蒲瞳出战、能量复位、进度保留。
  const l2 = scenes['camp-l2-putong-320'];
  assert.deepEqual(
    [l2.width, l2.height, l2.config.level, l2.board.cards.length],
    [320, 568, 2, 6],
  );
  assert.deepEqual([l2.board.rows, l2.board.columns], [2, 3]);
  assert.equal(l2.board.progress.matchedPairs, 1);
  assert.equal(l2.board.progress.totalPairs, 3);
  assert.equal(l2.board.progress.progressText, '1 / 3 对共鸣');
  assert.equal(new Set(l2.board.cards.map((card) => card.id)).size, 6);
  assert.equal(l2.hud.level, 2);
  assert.equal(l2.actions.hasPet, true, 'L2 出战携带蒲瞳');
  assert.equal(l2.actions.hintChargeText, '−1 共鸣');
  assert.equal(l2.actions.hintsRemaining, 1, '新局共鸣能量复位为 1（每局 1 点）');
  assert.equal(l2.companion.hasPet, true);
  assert.equal(l2.companion.petName, '蒲瞳');
  assert.equal(l2.companion.petImage, '/assets/pets/pu-tong.png');
  assert.equal(l2.petCollection.pets[0].status, 'carried');
  assert.equal(l2.petCollection.pets[0].carried, true);
  const l2Html = section('camp-l2-putong-320');
  assert.ok(l2Html.includes('>L2</div>'));
  assert.equal((l2Html.match(/data-card-id=/g) ?? []).length, 6, 'L2 fresh board, not the L1 won board');
});

test('营地交互链（真实 Chrome 点击驱动）：40 碎片只发一次、营地不重建胜利局、L2 进度保留', () => {
  // 交互链步骤序列：结果→营地→关闭→重开→详情→确认→成功→携带→返回→下一关。
  assert.deepEqual(flowAudits.map((entry) => entry.step), [
    'result-open', 'camp-open', 'camp-close-back', 'camp-reopen', 'camp-detail',
    'camp-confirm', 'camp-success', 'camp-after-success', 'camp-carry-state',
    'camp-back-list', 'camp-next-l2',
  ]);
  for (const entry of flowAudits) {
    assert.deepEqual(entry.audit.issues, [], `${entry.step}: ${entry.audit.issues.join('; ')}`);
    assert.equal(entry.audit.viewport, '320x568', `${entry.step}: exact viewport`);
    assert.equal(entry.audit.fontFamilySet.length, 1, `${entry.step}: one computed font family`);
    assert.ok(entry.audit.fontWeightSet.every((weight) => [400, 500, 600, 700].includes(weight)), `${entry.step}: font weights`);
    assert.ok(entry.audit.audited > 0, `${entry.step}: collision/hotzone audit must inspect visible nodes`);
    assert.equal(entry.facts.resourcesOk, true, `${entry.step}: all local PNG resources loaded`);
  }
  const byStep = Object.fromEntries(flowAudits.map((entry) => [entry.step, entry.facts]));
  // 40 碎片只发一次：营地打开与关闭重开余额均为 40（首通奖励不重复发放）。
  assert.equal(byStep['result-open'].frame, 'result');
  assert.ok(byStep['result-open'].resultCampCta, 'result panel offers the camp CTA');
  assert.equal(byStep['camp-open'].fragments, '40');
  assert.equal(byStep['camp-open'].reward, '本局奖励：首通 +40 记忆碎片');
  assert.equal(byStep['camp-open'].campContinueCta, true);
  assert.equal(byStep['camp-reopen'].fragments, '40', 'camp round-trip must not re-award the first-clear reward');
  assert.equal(byStep['camp-reopen'].reward, '本局奖励：首通 +40 记忆碎片');
  // 营地操作不重建胜利局：全程 L1 胜局 4 卡 2/2 + 4 枚配对勾选章原样保留。
  for (const step of [
    'result-open', 'camp-open', 'camp-close-back', 'camp-reopen', 'camp-detail',
    'camp-confirm', 'camp-success', 'camp-after-success', 'camp-carry-state', 'camp-back-list',
  ]) {
    assert.equal(byStep[step].boardProgress, '2 / 2 对共鸣', `${step}: won board progress intact`);
    assert.equal(byStep[step].matchedBadges, 4, `${step}: won board not rebuilt`);
    assert.equal(byStep[step].cardCount, 4, `${step}: L1 board card count intact`);
  }
  // 原子兑换与自动携带：确认后余额 0、蒲瞳已携带（携带态详情与返回幂等）。
  assert.equal(byStep['camp-after-success'].fragments, '0');
  assert.equal(byStep['camp-after-success'].carried, true);
  assert.equal(byStep['camp-carry-state'].carried, true);
  assert.equal(byStep['camp-carry-state'].fragments, '0');
  assert.equal(byStep['camp-back-list'].fragments, '0');
  assert.equal(byStep['camp-back-list'].carried, true);
  // 下一关：L2 新局（HUD L2、6 卡 1/3、2 枚勾选章），进度保留且蒲瞳出战。
  assert.equal(byStep['camp-next-l2'].scene, 'camp-l2-putong-320');
  assert.equal(byStep['camp-next-l2'].frame, null, 'L2 scene carries no camp frames');
  assert.equal(byStep['camp-next-l2'].hudLevel, 'L2');
  assert.equal(byStep['camp-next-l2'].cardCount, 6);
  assert.equal(byStep['camp-next-l2'].boardProgress, '1 / 3 对共鸣');
  assert.equal(byStep['camp-next-l2'].matchedBadges, 2);
});



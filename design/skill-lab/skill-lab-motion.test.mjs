import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 宠物技能实验室动作/相位测试（node:test，无浏览器依赖）：
// 校验生成页三宠结构、相位/时长链、减少动态回退、离线资产与真实生产源码哈希。
// 运行前置：cd apps/memory-match && node design/skill-lab/build.mjs
const root = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(root, '../..');
const html = readFileSync(path.join(root, 'index.html'), 'utf8');
const buildSource = readFileSync(path.join(root, 'build.mjs'), 'utf8');
const readme = readFileSync(path.join(root, 'README.md'), 'utf8');
const evidenceText = html.match(/<script id="skill-lab-build-evidence" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
assert.ok(evidenceText, 'build evidence must be embedded');
const evidence = JSON.parse(evidenceText);
const catalog = evidence.petCatalog;
// 内联经典脚本恰为 3 个：真实编译 runtime / 实验室主脚本 / 音频试听脚本（顺序固定）。
const classicScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
assert.equal(classicScripts.length, 3, '应恰有 3 个内联经典脚本（runtime / 实验室 / 音频试听）');
const [runtimeScript, labScript] = classicScripts;
const styleText = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '';
const markup = html.split('<script')[0];
const presentation = evidence.skillPresentation;
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const fruitFiles = [
  'apple', 'pear', 'orange', 'lemon', 'banana', 'watermelon', 'grapes', 'strawberry',
  'pineapple', 'kiwi', 'cherries', 'mango', 'peach', 'coconut', 'blueberry',
];

test('三宠演出结构：真实注册表 token 单一事实源，页面不复制 petId→动作/主题映射', () => {
  assert.ok(presentation, 'build evidence 必须内嵌 skillPresentation 演出注册表 smoke');
  assert.equal(presentation.source, 'miniprogram/components/shared/skill-presentation.ts');
  assert.equal(presentation.registry, 'SKILL_PRESENTATION_REGISTRY');
  assert.deepEqual(presentation.phaseMachine, ['idle', 'casting', 'active', 'resolve']);
  assert.equal(presentation.pets.length, catalog.length, '演出注册表须覆盖全部目录宠物');
  assert.deepEqual(presentation.pets.map((pet) => pet.petId), catalog.map((pet) => pet.id));
  for (const pet of presentation.pets) {
    const kind = catalog.find((item) => item.id === pet.petId).kind;
    assert.equal(pet.kind, kind, `${pet.petId} 技能 kind 须与目录一致`);
    assert.notEqual(pet.phaseViews.casting.petMotion, 'idle', `${pet.petId} casting 须有宠物动作`);
    assert.equal(pet.phaseViews.casting.boardTheme, 'none', `${pet.petId} casting 不得开放棋盘主题`);
    assert.notEqual(pet.phaseViews.active.petMotion, 'idle', `${pet.petId} active 须有宠物动作`);
    assert.notEqual(pet.phaseViews.active.boardTheme, 'none', `${pet.petId} active 须有棋盘主题`);
    assert.equal(pet.phaseViews.resolve.petMotion, 'idle', `${pet.petId} resolve 须撤回动作`);
    assert.equal(pet.phaseViews.resolve.boardTheme, 'none', `${pet.petId} resolve 须撤回主题`);
    assert.equal(pet.phaseViews.idle.petMotion, 'idle', `${pet.petId} idle 须为空演出`);
    assert.ok(pet.castingDurationMs > 0 && pet.castingDurationMs < pet.resolveAfterMs, `${pet.petId} casting 须早于 resolve`);
    assert.ok(pet.phaseViews.casting.staticPetMotion.endsWith('-static'), `${pet.petId} 须有静态动作回退 token`);
    assert.ok(pet.phaseViews.active.staticBoardTheme.endsWith('-static'), `${pet.petId} 须有静态主题回退 token`);
  }
  // 三宠动作/主题不得共用换皮。
  assert.equal(new Set(presentation.pets.map((pet) => pet.petMotion)).size, catalog.length);
  assert.equal(new Set(presentation.pets.map((pet) => pet.boardTheme)).size, catalog.length);
  // 真实编译注册表已内联 runtime：页面消费的是同一编译产物，不是手抄副本。
  assert.match(runtimeScript, /SKILL_PRESENTATION_REGISTRY/);
  assert.match(runtimeScript, /function getSkillPresentation\(/);
  assert.ok(evidence.functions.includes('getSkillPresentation'), 'build smoke 须实际执行 getSkillPresentation');
  assert.match(buildSource, /api\.skillPresentation\.getSkillPresentation\(/);
  assert.match(buildSource, /skillPresentation:load\('components\/shared\/skill-presentation\.js'\)/, '浏览器 runtime 须暴露真实 skillPresentation 模块');
  assert.match(labScript, /P\.skillPresentation\.getSkillPresentation\(/, '页面相位时长 token 只能来自真实注册表');
  // 实验室主脚本与构建器不得出现任何宠物 id 字面量（映射唯一来源是注册表）。
  assert.doesNotMatch(labScript, /pu-tong|dou-hao-wei|tuan-yi-zai/, 'labScript 不得复制 petId 分支');
  assert.doesNotMatch(buildSource, /'pu-tong'|'dou-hao-wei'|'tuan-yi-zai'/, 'build.mjs 不得复制 petId 映射');
  // 棋盘主题名不得在 JS 里写字面量：结构类只能是 token 拼接，字面量只允许出现在 CSS。
  assert.doesNotMatch(labScript, /leaf-scan|footprint-compass|wing-link/, 'labScript 主题类必须由 boardTheme token 拼接');
  assert.match(labScript, /board-theme--'\+board\.boardTheme\+' board-theme--'\+board\.staticBoardTheme/, '棋盘主题结构类必须消费注册表 token');
  assert.match(labScript, /companion-motion--'\+companion\.petMotion/, 'companion 动作结构类必须消费注册表 token');
  assert.match(labScript, /companion-motion--'\+companion\.staticPetMotion/, 'companion 静态回退类必须消费注册表 token');
});

test('相位/时长链：casting=min(注册表 token, 总时长/4)，active=剩余，真实 resolve 仍在总时长', () => {
  assert.match(presentation.labCastingRule, /min\(/, '构建证据须写明 LAB casting 分配规则');
  // 点击施放仍同步真实结算：canUsePetSkill / usePetSkill / 能量与技能锁。
  assert.match(labScript, /P\.petSkills\.canUsePetSkill\(state\.meta,state\.game\)/);
  assert.match(labScript, /P\.petSkills\.usePetSkill\(state\.meta,before\)/);
  assert.match(labScript, /energyBefore:before\.resonanceEnergy,energyAfter:used\.resonanceEnergy/);
  // 相位时长：casting = min(注册表 castingDurationMs, floor(总时长/4))，其余为 active。
  assert.match(labScript, /var presentationToken=P\.skillPresentation\.getSkillPresentation\(state\.petId,'casting'\)/);
  assert.match(labScript, /var castingMs=Math\.min\(presentationToken\.castingDurationMs,Math\.max\(1,Math\.floor\(state\.effectDuration\/4\)\)\)/);
  assert.match(labScript, /var activeMs=Math\.max\(0,state\.effectDuration-castingMs\)/);
  // 独立复算 300ms 实验链：casting 75ms + active 225ms，300ms 准时 resolve。
  const token = presentation.pets[0].castingDurationMs;
  for (const total of [300, 1200, 10000, 100]) {
    const casting = Math.min(token, Math.max(1, Math.floor(total / 4)));
    assert.equal(casting + (total - casting), total, `${total}ms 相位链不得改变总时长`);
    assert.ok(casting > 0 && casting <= token, `${total}ms casting 须为 (0, token]`);
  }
  const casting300 = Math.min(token, Math.max(1, Math.floor(300 / 4)));
  assert.equal(casting300, 75, '300ms 实验的 casting 须为 75ms');
  assert.equal(300 - casting300, 225, '300ms 实验的 active 须为 225ms');
  // resolve timer 仍以 effectDuration（点击到 resolve 的总时长）触发。
  assert.match(labScript, /state\.timer=setTimeout\(function\(\)\{resolveSkill\(true\);\},state\.effectDuration\)/);
  // casting 相位 timer 独立于 resolve timer（两类 timer）。
  assert.match(labScript, /state\.castingTimer=setTimeout\(function\(\)\{if\(state\.phase!=='casting'\|\|state\.game\.skillEffect===null\)\{state\.castingTimer=null;return;\}state\.castingTimer=null;state\.phase='active';/);
  assert.match(labScript, /castingTimerActive:state\.castingTimer!==null/, 'getState 须暴露 casting timer 状态');
  assert.match(labScript, /timerActive:state\.timer!==null/, 'getState 须保留 resolve timer 状态');
  // 相位感知渲染：棋盘与 companion VM 都接收 phase（idle/casting/active）。
  assert.match(labScript, /function currentBoard\(phase\)\{return P\.viewModels\.buildMemoryBoard\(state\.game,layout\(\),phase\|\|'active'\);/);
  assert.match(labScript, /var phaseForVm=state\.phase;/);
  assert.match(labScript, /buildCompanionGuide\(state\.game,layout\(\),state\.meta,phaseForVm\)/);
  assert.match(labScript, /currentBoard\(phaseForVm\)/);
  // 页面级相位状态显示存在。
  assert.ok(markup.includes('id="phase-state"'), '页面须有演出相位显示');
  // 效果时长、phase 与清理轨迹进入导出/运行时证据。
  assert.match(labScript, /labPhase:\{phase:state\.phase,/);
  assert.match(labScript, /phaseTrace:clone\(state\.phaseTrace\)/);
  assert.match(labScript, /record\('LAB_ONLY\.phasePlan'/);
  assert.match(labScript, /phase:state\.phase,phasePlan:state\.phasePlan,phaseTrace:state\.phaseTrace/);
  // LAB 相位适配不得改真实 effect：施放先克隆基线，相位链不触碰 skillEffect。
  assert.match(labScript, /state\.baselineEffect=clone\(used\.skillEffect\)/);
  const phaseChain = labScript.match(/clearPhaseTimers\('re-cast'\);[\s\S]{0,1400}?record\('LAB_ONLY\.phasePlan'/)?.[0] ?? '';
  assert.ok(phaseChain.length > 0, '须能定位施放后的相位调度块');
  assert.doesNotMatch(phaseChain, /skillEffect\s*=[^=]/, '相位调度块不得改写真实 effect');
  assert.doesNotMatch(phaseChain, /\.petSkill\.|adaptCandidates/, '相位调度块不得走适配器改 effect');
});

test('清理链：重开/换宠/换关/首翻/手动与自动 resolve 均清两类 timer 与演出 DOM', () => {
  assert.match(labScript, /function clearPhaseTimers\(reason\)\{/);
  assert.match(labScript, /function clearPerformanceDom\(\)\{/);
  // 演出 DOM 清理：移除主题层、companion 动作层与跃起类。
  assert.match(labScript, /querySelectorAll\('\.skill-theme-layer'\)/);
  assert.match(labScript, /motion\.className='companion-motion'/);
  assert.match(labScript, /image\.classList\.remove\('companion-pet--leaping'\)/);
  // 两类 timer 都被 clearTimeout 且轨迹留痕。
  assert.match(labScript, /clearTimeout\(state\.castingTimer\);state\.castingTimer=null/);
  assert.match(labScript, /event:'cleanup',reason:reason,fromPhase:from,clearedCastingTimer:casting,clearedResolveTimer:resolve,performanceDomRemoved:dom/);
  // 重开（含换宠/换关/换种子的统一入口）先清相位。
  assert.match(labScript, /function newRound\(reason\)\{state\.phaseTrace=\[\];state\.phasePlan=null;clearPhaseTimers\('restart'\);/);
  assert.match(labScript, /querySelectorAll\('\[data-pet\]'\)\.forEach\(function\(button\)\{button\.addEventListener\('click',function\(\)\{state\.petId=button\.dataset\.pet/);
  assert.match(labScript, /function firstFlip\(id\)\{clearPhaseTimers\('first-flip'\);/);
  // 手动与自动 resolve 都先清两类 timer 与演出 DOM，再调用真实 resolvePetSkill。
  assert.match(labScript, /var trigger=automatic\?'LAB_ONLY\.timer':'manual';clearPhaseTimers\('resolve:'\+\(automatic\?'auto':'manual'\)\);/);
  assert.match(labScript, /event:'resolve',trigger:trigger,fromPhase:fromPhase/);
  // 重施放前也先清残余相位（防悬挂 timer）。
  assert.match(labScript, /clearPhaseTimers\('re-cast'\);state\.phase='casting';/);
  // 运行时证据保留清理轨迹（getState + 导出）。
  assert.match(labScript, /phaseTrace:clone\(state\.phaseTrace\),timersActive:\{casting:state\.castingTimer!==null,resolve:state\.timer!==null\}/);
  // 演出 DOM 追踪标记在 render 中维护。
  assert.match(labScript, /state\.performanceDom=\(board\.boardTheme&&board\.boardTheme!=='none'\)\|\|\(companion\.petMotion&&companion\.petMotion!=='idle'\)/);
});

test('减少动态：prefers-reduced-motion 静态回退保留结构与文字，keyframes 仅 transform/opacity', () => {
  assert.match(html, /@media \(prefers-reduced-motion:reduce\)/, '必须提供减少动态静态回退');
  assert.match(styleText, /animation:none!important/, '回退须关闭全部演出动画');
  // 三宠静态回退 token 全部落到 CSS 结构类（注册表 staticFallback 驱动）。
  for (const token of ['leaf-gaze-static', 'trail-leap-static', 'wing-pulse-static']) {
    assert.ok(styleText.includes(`companion-motion--${token}`), `缺少 companion 静态回退：${token}`);
  }
  for (const token of ['leaf-scan-static', 'footprint-compass-static', 'wing-link-static']) {
    assert.ok(styleText.includes(`board-theme--${token}`), `缺少棋盘静态回退：${token}`);
  }
  // 全部 keyframes 只允许 transform/opacity（组件不自开逐帧 JS 或其他动画属性）。
  const keyframeBlocks = [...styleText.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)];
  assert.ok(keyframeBlocks.length >= 10, `演出 keyframes 数量异常：${keyframeBlocks.length}`);
  const allowed = new Set(['transform', 'opacity']);
  for (const [, name, body] of keyframeBlocks) {
    const props = [...body.matchAll(/([a-zA-Z-]+)\s*:/g)].map((match) => match[1]);
    assert.ok(props.length > 0, `keyframes ${name} 缺少声明`);
    for (const prop of props) {
      assert.ok(allowed.has(prop), `keyframes ${name} 出现非 transform/opacity 属性：${prop}`);
    }
  }
  // 动画名须与注册表 token 同族（三宠动作/主题 + 相位演出）。
  for (const name of ['lab-trail-leap', 'lab-leafscan-sweep', 'lab-compass-breath', 'lab-footprint-stamp', 'lab-winglink-pulse', 'lab-winglink-beam']) {
    assert.ok(styleText.includes(`@keyframes ${name}`), `缺少同族 keyframes：${name}`);
  }
  // 减少动态时静态提示与文字全部保留（候选/精准标签、方向文字、方向结果）。
  assert.match(labScript, /<span class="tag">候选<\/span>/, '候选文字标签不得依赖动画');
  assert.match(labScript, /<span class="tag">精准一对<\/span>/, '精准一对文字标签不得依赖动画');
  assert.match(labScript, /board-direction-copy/, '罗盘方向文字结构必须保留');
  assert.ok(markup.includes('id="direction-result"'), '方向结果文字显示必须保留');
  // 装饰层不拦截棋盘交互。
  assert.match(styleText, /\.skill-theme-layer\{position:absolute;inset:0;pointer-events:none/);
});

test('keyed reconcile：相位/候选/方向/主题更新复用原卡片，监听器只委托一次', () => {
  assert.match(labScript, /function createCardNode\(card\)/);
  assert.match(labScript, /existing\[card\.id\]\|\|createCardNode\(card\)/, '必须按 data-card-id 复用节点');
  assert.match(labScript, /node\.dataset\.cardId=card\.id/);
  assert.match(labScript, /boardNode\.insertBefore\(node,current\|\|null\)/, 'keyed 节点只能移动/插入，不能整盘替换');
  assert.doesNotMatch(labScript, /boardNode\.innerHTML\s*=/, 'renderBoard 禁止整盘 innerHTML');
  assert.match(labScript, /if\(node\._skillLabContent!==signature\)\{node\.innerHTML=cardContent\(card\)\+cardDecoration\(card,board\)/, '只有内容签名变化的卡片才局部 patch');
  assert.match(labScript, /\(card\.candidate\|\|card\.precise\)\?board\.boardTheme:''/, '主题只进入相关候选/精准卡装饰签名');
  assert.match(labScript, /function patchBoardThemeLayer\(board\)/);
  assert.match(labScript, /if\(layer&&layer\._skillLabTheme===signature\)return/, '同主题层不得重复重建');
  const themePatch = labScript.match(/function patchBoardThemeLayer\(board\)\{([\s\S]*?)\nfunction renderBoard/)?.[1] ?? '';
  assert.ok(themePatch, '须能定位主题层局部 patch');
  assert.doesNotMatch(themePatch, /\[data-card-id\]|boardNode|\.innerHTML\s*=\s*board/, '主题 patch 不得触碰卡片集合');
  assert.match(labScript, /\$\('board'\)\.addEventListener\('click',function\(event\)\{var button=event\.target\.closest\('\[data-card-id\]'\)/, '棋盘只能绑定一次事件委托');
  assert.doesNotMatch(labScript, /querySelectorAll\('\[data-card-id\]'\)[\s\S]{0,180}addEventListener/, '不得在 reconcile 后重复绑定卡片监听');
  assert.match(labScript, /if\(node\.getAttribute\('data-motion-token'\)!==token\)\{node\.innerHTML=companionMotionMarkup\(token\)/, '同 petMotion token 必须复用动作 DOM');
  assert.match(labScript, /if\(previous!==token\)/, '同 token 不得重启动本体 class');
  assert.match(labScript, /if\(companionImage\.src!==companionSrc\)companionImage\.src=companionSrc/, 'companion-image.src 仅在 URI 真变化时赋值');
});

test('本体三族 keyframes 互异且柔和，will-change 仅演出设置并统一撤回', () => {
  const bodies = {};
  for (const name of ['lab-leaf-gaze-body', 'lab-trail-leap', 'lab-wing-pulse-body']) {
    const body = styleText.match(new RegExp(`@keyframes ${name}\\{([\\s\\S]*?)\\n@keyframes`))?.[1]
      ?? styleText.match(new RegExp(`@keyframes ${name}\\{([\\s\\S]*?)\\n/\\*=`))?.[1];
    assert.ok(body, `缺少本体 keyframes ${name}`);
    bodies[name] = body;
    assert.match(body, /translate3d\(/, `${name} 须使用合成友好的 translate3d`);
    assert.match(body, /scale\(/, `${name} 须包含缩放`);
    assert.match(body, /opacity:/, `${name} 须包含透明度变化`);
  }
  assert.match(bodies['lab-leaf-gaze-body'], /rotate\([^)]*\).*rotateY\(/, '蒲瞳须前倾轻转并完成 2D 转身蓄力');
  assert.match(bodies['lab-trail-leap'], /-18px/, '逗号尾须真实跃起');
  assert.ok((bodies['lab-trail-leap'].match(/scale\([^\)]*,[^\)]*\)/g) ?? []).length >= 4, '跃起须含 squash/stretch 多阶段');
  assert.match(bodies['lab-wing-pulse-body'], /scale\(\.94,1\.055\)/, '团翼仔须悬停合翼脉冲');
  assert.equal(new Set(Object.values(bodies)).size, 3, '三套本体动画不得换皮复用');
  for (const token of ['leaf-gaze', 'trail-leap', 'wing-pulse']) {
    assert.match(styleText, new RegExp(`#companion-image\\.companion-pet--${token}\\{animation:`));
  }
  assert.match(labScript, /image\.style\.willChange=token&&!reducedMotion\(\)\?'transform, opacity':''/, 'will-change 只能随有效动作相位开启');
  assert.match(labScript, /image\.style\.willChange='';image\.style\.animationDuration=''/, '统一清理必须撤回 will-change/时长');
  assert.match(styleText, /#companion-image\{will-change:auto!important\}/, 'reduced-motion 不得保留合成层提示');
});

test('原创枝桠 manifest：透明 PNG 分阶段内嵌，LAB 时间轴驱动且保留核心资产数量', () => {
  const text = html.match(/<script id="skill-lab-motion-assets" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(text, '原创分镜序列必须独立内嵌');
  const sequences = JSON.parse(text);
  const source = JSON.parse(readFileSync(path.join(root, 'motion-assets/putong/manifest.json'), 'utf8'));
  assert.equal(evidence.motionAssets.pngEntries, 7);
  assert.deepEqual(evidence.motionAssets.tokens.sort(), ['leaf-gaze', 'leaf-scan']);
  assert.ok(evidence.motionAssets.manifests.includes('putong/manifest.json'));
  assert.equal(evidence.imageData.entries, 18, '核心 18 张 PNG 不得被分镜素材替换');
  assert.equal(evidence.audio.entries, 15, '15 条 MP3 必须保留');
  const embeddedFiles = new Set();
  for (const [token, role] of [['leaf-gaze', 'petMotion'], ['leaf-scan', 'boardTheme']]) {
    const sequence = sequences[token];
    const declared = source.sequences[token];
    const expected = [...declared.stages, ...(declared.final ? [declared.final] : [])];
    assert.equal(sequence.role, role);
    assert.equal(sequence.steps.length, expected.length);
    assert.ok(Math.abs(sequence.steps.reduce((sum, step) => sum + step.durationRatio, 0) - 1) < 0.0001);
    sequence.steps.forEach((step, index) => {
      assert.equal(step.id, expected[index].id);
      assert.equal(step.durationRatio, expected[index].durationRatio);
      assert.match(step.src, /^data:image\/png;base64,/);
      const png = Buffer.from(step.src.split(',')[1], 'base64');
      assert.ok(png.subarray(0, 8).equals(pngSignature));
      assert.equal(createHash('sha256').update(png).digest('hex'), source.assets[expected[index].file].sha256);
      embeddedFiles.add(expected[index].file);
    });
    assert.equal(new Set(sequence.steps.map((step) => step.src)).size, expected.length, `${token} 各阶段必须是不同画面`);
  }
  assert.equal(embeddedFiles.size, 7);
  assert.match(labScript, /motionStageImage\(token,'companion-branch-stage','petMotion'\)/, '宠物周围必须消费真实枝桠 PNG');
  assert.match(labScript, /motionStageImage\(board\.boardTheme,'board-leafscan-stage','boardTheme'\)/, '候选卡必须消费真实藤蔓/叶印 PNG');
  assert.match(labScript, /elapsed\+=sequence\.steps\[index-1\]\.durationRatio\*durationMs/, '阶段切换必须由 manifest 时间比例驱动');
  assert.match(labScript, /if\(reducedMotion\(\)\)\{applyMotionStage\(token,role,sequence\.steps\.length-1\);return;\}/, '减少动态仍保留最终静态阶段');
  assert.match(labScript, /if\(node\.getAttribute\('src'\)!==step\.src\)node\.setAttribute\('src',step\.src\)/, '分镜 src 也需真变化才 patch');
  assert.match(labScript, /function clearPhaseTimers\(reason\)\{clearMotionTimelines\(\)/, '旧有两类 timer 清理必须同时回收时间轴');
});

test('枝桠层锚点：铺满演出层且内收于 companion 面板，叶耳锚回宠物头部（视觉驳回回归）', () => {
  // 驳回根因：通用 .companion img{width:66px;height:66px}（特异度 0,1,1）压过单类
  // .companion-branch-stage{width:100%}（0,1,0），枝桠图被钉成 66px 落在偏移演出层
  // 左上角（宠物中心左上 52px）——跑到页面左上被裁切、未环绕蒲瞳。
  assert.match(styleText, /#companion-motion \.companion-branch-stage\{position:absolute;inset:0;width:100%;height:100%/, '枝桠层须以 #companion-motion 提权选择器铺满演出层（压过 .companion img 的 66px 规则）');
  assert.equal((styleText.match(/\.companion-branch-stage\{/g) ?? []).length, 1, '枝桠层规则须唯一且带 #companion-motion 前缀，不得回退到会被 .companion img 压过的单类选择器');
  // leaf-gaze 演出层内收：外扩 ≤ 12px，90px 枝桠环完整落在 companion 面板内
  // （面板 padding 12px/10px；无负坐标、不被视口裁切，透明中心对齐宠物中心）。
  const inset = styleText.match(/\.companion-motion--leaf-gaze\{inset:(-?[\d.]+)px (-?[\d.]+)px\}/);
  assert.ok(inset, 'leaf-gaze 演出层 inset 须为双值简写');
  const vertical = Math.abs(Number(inset[1]));
  const horizontal = Math.abs(Number(inset[2]));
  assert.ok(vertical <= 12 && horizontal <= 12, `leaf-gaze 层外扩须内收在 companion 面板内（实测 v=${vertical}px h=${horizontal}px，上限 12px）`);
  assert.doesNotMatch(styleText, /companion-motion--leaf-gaze\{inset:-52px/, '不得回退到外扩 52px 的演出层（曾把枝桠推出面板跑到页面左上）');
  // 叶耳以 calc(50%±) 锚回宠物本体头部：层放大后 left/right:6px、top:-2px 会外飘 52px。
  assert.match(styleText, /\.companion-motion--leaf-gaze \.companion-gaze-ear\{position:absolute;top:calc\(50% - 37px\)/, '叶耳 top 须以 calc 锚回宠物头顶');
  assert.match(styleText, /\.companion-motion--leaf-gaze \.companion-gaze-ear--a\{left:calc\(50% - 27px\)/, '左叶耳须以 calc 贴宠物左侧');
  assert.match(styleText, /\.companion-motion--leaf-gaze \.companion-gaze-ear--b\{right:calc\(50% - 27px\)/, '右叶耳须以 calc 贴宠物右侧');
  assert.doesNotMatch(styleText, /\.companion-gaze-ear--a\{left:6px/, '叶耳不得回退到按 66px 层定位的固定偏移');
  // 真实 Chrome CDP 侧由 chrome-audit.mjs 的 boundingRect 硬断言复核：
  // 中心距 ≤3px、⊆companion 面板、无负坐标、不裁切、层宽 ≥88px。
});

test('LAB 慢放默认/预设与真实重播：保存首卡快照，经 newRound 重走生产入口', () => {
  assert.match(markup, /id="effect-duration"[^>]*value="3000"/, '实验控件默认必须为 3000ms');
  assert.match(labScript, /candidateCount:4,effectDuration:3000/, '实验初始 state 默认必须为 3000ms');
  for (const duration of [1200, 3000, 6000]) {
    assert.ok(markup.includes(`data-effect-duration="${duration}"`), `缺少 ${duration}ms 快捷预设`);
  }
  assert.ok(markup.includes('id="replay-performance"'), '必须提供重播演出按钮');
  assert.ok(presentation.pets.every((pet) => pet.resolveAfterMs === 1200), '生产注册表 resolveAfterMs=1200 不得被 LAB 修改');
  assert.match(labScript, /state\.lastPerformance=\{petId:state\.petId,level:state\.level,seed:state\.seed,candidateCount:state\.candidateCount,effectDuration:state\.effectDuration,requestedDirection:state\.requestedDirection,firstCardId:before\.selectedIds\[0\]\|\|null\}/, '施放成功须保存完整重播快照');
  const replay = labScript.match(/function replayPerformance\(\)\{([\s\S]*?)\nfunction exportDocument/)?.[0] ?? '';
  assert.ok(replay, '必须暴露可定位的真实 replayPerformance');
  const resetAt = replay.indexOf("newRound('重播演出')");
  const flipAt = replay.indexOf('firstFlip(snapshot.firstCardId)');
  const useAt = replay.indexOf('useSkill();');
  assert.ok(resetAt >= 0 && flipAt > resetAt && useAt > flipAt, '重播顺序必须 newRound → firstFlip → useSkill');
  assert.match(replay, /record\('LAB_ONLY\.replay',\{event:'start',snapshot:snapshot\}\)/);
  assert.match(replay, /event:started\?'started':'rejected',reason:started\?'real-firstFlip-useSkill':'useSkill'/);
  assert.doesNotMatch(replay, /skillEffect\s*=[^=]/, '重播入口不得直接写 skillEffect');
  assert.doesNotMatch(replay, /P\.petSkills\.usePetSkill/, '重播必须复用 useSkill 的 canUse/usePetSkill 守卫链');
  assert.match(labScript, /function useSkill\(\)\{var can=P\.petSkills\.canUsePetSkill\(state\.meta,state\.game\)/);
  assert.match(labScript, /function firstFlip\(id\)\{clearPhaseTimers\('first-flip'\);var chosen=id\|\|\$\('anchor'\)\.value;var before=state\.game;var next=P\.game\.selectCard\(before,chosen\)/);
  assert.match(labScript, /replayPerformance:replayPerformance\};window\.replayPerformance=replayPerformance/, 'CDP 须可从 SkillLab 与 window 调用真实重播');
});

test('离线资产：3 宠 + 15 水果共 18 张 PNG data URI 内嵌，零网络与零图片文件路径', () => {
  assert.match(html, /connect-src 'none'/, 'CSP 必须保持零连接');
  assert.doesNotMatch(html, /https?:\/\//i, '页面不得出现任何外部 URL');
  assert.doesNotMatch(html, /\bfetch\s*\(|XMLHttpRequest|EventSource\s*\(|navigator\.sendBeacon/);
  const imageText = html.match(/<script id="skill-lab-image-data" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(imageText, 'SKILL_LAB_IMAGE_DATA 映射必须内嵌');
  const images = JSON.parse(imageText);
  const expected = [
    ...catalog.map((pet) => pet.image),
    ...fruitFiles.map((name) => `/assets/fruits/${name}.png`),
  ];
  assert.equal(Object.keys(images).length, catalog.length + 15, '内嵌图片须为目录宠物 + 15 水果');
  assert.equal(Object.keys(images).length, 18, '当前目录快照资产验收：3 宠 + 15 水果 = 18');
  assert.deepEqual(Object.keys(images).sort(), [...expected].sort(), '内嵌映射键须与清单一致');
  for (const [logical, uri] of Object.entries(images)) {
    assert.match(uri, /^data:image\/png;base64,[A-Za-z0-9+/=]+$/, `${logical} 必须是 PNG data URI（禁止相对图片路径回退）`);
    const png = Buffer.from(uri.slice('data:image/png;base64,'.length), 'base64');
    assert.ok(png.subarray(0, 8).equals(pngSignature), `${logical} 解码后 PNG 签名错误`);
    assert.equal(png.subarray(12, 16).toString('ascii'), 'IHDR', `${logical} 缺少 IHDR`);
  }
  // 静态标记（首个 <script> 之前）的 src/href 全部为内嵌 data URI。
  const references = [...markup.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(references.length >= catalog.length + 1, '静态 img（宠物 tabs + companion）必须存在');
  for (const reference of references) {
    assert.match(reference, /^data:image\/png;base64,[A-Za-z0-9+/=]+$/, `静态资源必须内嵌：${reference.slice(0, 40)}`);
  }
  assert.doesNotMatch(markup, /(?:src|href)="(?:\.\.\/|\/|file:|https?:|blob:)/, '不得引用任何图片文件路径');
  // 相位演出新增节点也走 data URI / 纯 CSS，不新增网络依赖。
  assert.doesNotMatch(styleText, /url\(/, '演出 CSS 不得引用外部资源');
  assert.match(labScript, /imageData\(card\.image\)/, '动态卡面仍须走内嵌映射');
});

test('真实生产源码哈希一致与 README 操作/边界同步', () => {
  const hashes = evidence.productionSourceSha256;
  assert.ok(hashes['miniprogram/components/shared/skill-presentation.ts'], '哈希清单必须覆盖演出注册表源码');
  for (const [relative, expected] of Object.entries(hashes)) {
    const actual = createHash('sha256').update(readFileSync(path.join(project, relative))).digest('hex');
    assert.equal(actual, expected, `${relative} 在实验室构建后被改动`);
  }
  assert.doesNotMatch(buildSource, /writeFileSync\([^,]*miniprogram|copyFileSync\([^,]*miniprogram/);
  // README 同步相位/时长链/清理/减少动态操作与边界。
  for (const text of [
    'node --test design/skill-lab/skill-lab-motion.test.mjs',
    'casting', 'active', 'idle', '总时长', '300ms', '75ms', '225ms',
    '两类 timer', '演出 DOM', 'prefers-reduced-motion', 'transform/opacity',
    'skill-presentation', 'SKILL_PRESENTATION_REGISTRY', 'min(',
  ]) assert.ok(readme.includes(text), `README missing ${text}`);
  assert.match(readme, /重开[\s\S]{0,80}换宠[\s\S]{0,80}换关|重开、换宠、换关/, 'README 须写明三类清理入口');
});

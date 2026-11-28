// 四类真实资产只读整合（LAB ONLY）。不生成、不重画任何替代素材。
// 浏览器输入由 chrome-audit.mjs 从 design/canvas-assets 的 manifest 与原始
// preview/generator 产物构造；缺域、缺 SHA 或缺 preview 文件一律 blocked。
export const ASSET_PREVIEW_SCHEMA = 'memory-match.canvas-lab.asset-preview.v1';
export const ASSET_DOMAINS = Object.freeze(['pet-rig', 'cards', 'hints', 'background']);
export const DEFAULT_ASSET_CONFIG = Object.freeze({
  seed: 20261121,
  timeMs: 600,
  viewport: Object.freeze({ width: 390, height: 844 }),
  dpr: 2,
  reducedMotion: false,
});

export class AssetIntegrationBlockedError extends Error {
  constructor(message) {
    super(`ASSET_INTEGRATION_BLOCKED: ${message}`);
    this.name = 'AssetIntegrationBlockedError';
    this.code = 'ASSET_INTEGRATION_BLOCKED';
  }
}

function validSha(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

function localFile(value) {
  return typeof value === 'string' && value.length > 0
    && !/(?:^|\/)\.\.(?:\/|$)/.test(value) && !/^(?:https?:|data:|file:|\/)/i.test(value);
}

/** 纯结构闸门；磁盘 bytes/SHA/generator 闭环由 chrome-audit.mjs 再独立核验。 */
export function validateCanvasAssetManifest(manifest) {
  if (!manifest || manifest.schema !== 'memory-match.canvas-assets.v1') {
    throw new AssetIntegrationBlockedError('根 manifest 缺失或 schema 不符');
  }
  if (manifest.labOnly !== true || manifest.productionWriteback !== false) {
    throw new AssetIntegrationBlockedError('资产必须为 LAB ONLY 且 productionWriteback=false');
  }
  if (!Array.isArray(manifest.domains)
    || JSON.stringify(manifest.domains.map((entry) => entry.domain)) !== JSON.stringify(ASSET_DOMAINS)) {
    throw new AssetIntegrationBlockedError(`必须按序交付 ${ASSET_DOMAINS.join('/')}`);
  }
  const totals = { assets: 0, reusedSources: 0, ids: 0 };
  const globalIds = new Set();
  for (const domain of manifest.domains) {
    if (!domain.manifest || !localFile(domain.manifest.file) || !validSha(domain.manifest.sha256)) {
      throw new AssetIntegrationBlockedError(`${domain.domain}: domain manifest/SHA 不完整`);
    }
    if (!domain.generator || !localFile(domain.generator.file) || !validSha(domain.generator.sha256)) {
      throw new AssetIntegrationBlockedError(`${domain.domain}: generator/SHA 不完整`);
    }
    if (!domain.preview || !localFile(domain.preview.entry)
      || !Array.isArray(domain.preview.files) || !domain.preview.files.includes(domain.preview.entry)) {
      throw new AssetIntegrationBlockedError(`${domain.domain}: 原始 preview 清单不完整`);
    }
    if (!Array.isArray(domain.assets) || domain.assets.length === 0
      || !Array.isArray(domain.timeline?.entries) || domain.timeline.entries.length === 0
      || !Array.isArray(domain.staticTerminal?.files) || domain.staticTerminal.files.length === 0) {
      throw new AssetIntegrationBlockedError(`${domain.domain}: 资产/时间轴/静态终态不完整`);
    }
    for (const asset of domain.assets) {
      if (!localFile(asset.file) || !validSha(asset.sha256)
        || !Number.isInteger(asset.bytes) || asset.bytes <= 0) {
        throw new AssetIntegrationBlockedError(`${domain.domain}: 资产 ${asset.id} 文件/bytes/SHA 不完整`);
      }
    }
    const ids = [
      ...domain.assets.map((entry) => entry.id),
      ...domain.reusedSources.map((entry) => entry.id),
      ...domain.ids,
      ...domain.timeline.entries.map((entry) => entry.id),
    ];
    for (const id of ids) {
      if (typeof id !== 'string' || globalIds.has(id)) {
        throw new AssetIntegrationBlockedError(`${domain.domain}: ID 缺失或重复 ${id}`);
      }
      globalIds.add(id);
    }
    totals.assets += domain.assets.length;
    totals.reusedSources += domain.reusedSources.length;
    totals.ids = globalIds.size;
  }
  if (manifest.totals?.domains !== 4 || manifest.totals.assets !== totals.assets
    || manifest.totals.reusedSources !== totals.reusedSources || manifest.totals.ids !== totals.ids) {
    throw new AssetIntegrationBlockedError('根 totals 与四域实际登记不一致');
  }
  return { schema: ASSET_PREVIEW_SCHEMA, domains: [...ASSET_DOMAINS], ...totals };
}

function change(doc, id, checked) {
  const element = doc.getElementById(id);
  if (!element) throw new AssetIntegrationBlockedError(`preview 缺少控件 #${id}`);
  element.checked = checked === true;
  element.dispatchEvent(new doc.defaultView.Event('change', { bubbles: true }));
}

function input(doc, id, value) {
  const element = doc.getElementById(id);
  if (!element) throw new AssetIntegrationBlockedError(`preview 缺少控件 #${id}`);
  element.value = String(value);
  element.dispatchEvent(new doc.defaultView.Event('input', { bubbles: true }));
}

/** 对原预览只调用其公开 API/原生控件，冻结在同一时间、种子与减少动态口径。 */
export function configureDomainPreview(frame, domain, config) {
  const win = frame.contentWindow;
  const doc = win?.document;
  if (!win || !doc) throw new AssetIntegrationBlockedError(`${domain}: srcdoc 未加载`);
  if (domain === 'pet-rig') {
    const api = win.__PET_RIG_PREVIEW__;
    if (!api) throw new AssetIntegrationBlockedError('pet-rig: 原始公开 API 未就绪');
    api.setPet('pu-tong');
    api.setPhase('active');
    change(doc, 'reduced', config.reducedMotion);
    api.setTime(config.timeMs); // setTime 调原预览 pause()，不是静止占位图
    return { api: '__PET_RIG_PREVIEW__', phase: 'active', ...api.getState(), sample: undefined };
  }
  if (domain === 'cards') {
    change(doc, 'reduced', config.reducedMotion);
    input(doc, 'timeline', config.timeMs % 521); // 原 setT(..., true) 暂停
    const candidate = doc.querySelector('[data-state="candidate"]');
    if (!candidate) throw new AssetIntegrationBlockedError('cards: 四状态控件未就绪');
    candidate.click();
    return { api: 'native-controls', timeMs: Number(doc.getElementById('timeline').value),
      reducedMotion: doc.getElementById('reduced').checked,
      dpr: win.devicePixelRatio, canvasWidth: doc.getElementById('stage').width };
  }
  if (domain === 'hints') {
    const data = win.PreviewData;
    if (!data || !win.PathMotion) throw new AssetIntegrationBlockedError('hints: 生成器数据未就绪');
    for (const scenario of data.scenarios) {
      if (Object.hasOwn(scenario.input, 'seed')) scenario.input.seed = config.seed;
    }
    change(doc, 'reduced-motion', config.reducedMotion);
    input(doc, 'scrub', config.timeMs % 1201); // 原控件进入暂停并使用真实 PathMotion
    return { api: 'native-controls', seed: config.seed,
      timeMs: Number(doc.getElementById('scrub').value),
      reducedMotion: doc.getElementById('reduced-motion').checked,
      status: doc.getElementById('status').textContent };
  }
  if (domain === 'background') {
    const data = win.__MM_BACKGROUND_DATA;
    if (!data || !win.__MM_ENVIRONMENT) throw new AssetIntegrationBlockedError('background: 环境纯函数未就绪');
    data.manifest.environment.seed = config.seed;
    data.manifest.meta.seed = config.seed;
    const viewport = doc.getElementById('viewport-select');
    viewport.value = config.viewport.width <= 320 ? '1' : '0';
    viewport.dispatchEvent(new win.Event('change', { bubbles: true }));
    change(doc, 'reduced-check', config.reducedMotion);
    input(doc, 'time-slider', config.timeMs);
    const reducedState = win.__MM_ENVIRONMENT.computeEnvironmentState({
      timeMs: config.timeMs, viewport: data.manifest.preview.viewports[Number(viewport.value)],
      reducedMotion: config.reducedMotion, seed: config.seed,
    });
    return { api: 'native-controls+__MM_ENVIRONMENT', seed: config.seed,
      viewport: { width: data.manifest.preview.viewports[Number(viewport.value)].width,
        height: data.manifest.preview.viewports[Number(viewport.value)].height },
      timeMs: Number(doc.getElementById('time-slider').value),
      reducedMotion: doc.getElementById('reduced-check').checked,
      motionZero: [...reducedState.clouds, ...reducedState.lightSpots, ...reducedState.leaves]
        .every((entry) => ['dx', 'dy', 'rotationDelta', 'opacityDelta', 'scaleDelta']
          .every((key) => entry[key] === undefined || entry[key] === 0)) };
  }
  throw new AssetIntegrationBlockedError(`未知资产域 ${domain}`);
}

const LABELS = {
  'pet-rig': '① PetRig 三宠 · 部件图集/四相位',
  cards: '② 卡片交互 · 翻面/四状态',
  hints: '③ 棋盘提示 · 路径/粒子/语义帧',
  background: '④ 动态背景 · 分层/固定 seed 纯计算',
};
const INTRINSIC_HEIGHT = { 'pet-rig': 844, cards: 844, hints: 844, background: 844 };

function element(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function installStyle(doc) {
  const style = element(doc, 'style');
  style.dataset.canvasAssetPreview = 'style';
  style.textContent = `
.canvas-assets{border:1px solid #b8cec2;border-radius:14px;background:#f8fbf5;padding:10px;color:#17302b}
.canvas-assets h2{font-size:16px;margin:0 0 4px}.canvas-assets .asset-intro{font-size:11px;color:#527066;margin:0 0 8px}
.asset-shared{display:flex;flex-wrap:wrap;gap:5px;margin:6px 0}.asset-shared span{font:10px ui-monospace,monospace;background:#e3efe5;border-radius:8px;padding:3px 6px}
.asset-toolbar{display:flex;gap:6px;margin:6px 0 8px}.asset-toolbar button{font-size:11px;padding:4px 8px}
.asset-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.asset-zone{min-width:0;border:1px solid #c8d8cc;border-radius:10px;background:#fff;overflow:hidden}
.asset-zone h3{font-size:10px;line-height:1.35;margin:0;padding:5px 6px;background:#e9f2e9;min-height:34px}
.asset-zone button{font-size:9px;margin:0 4px 4px;padding:2px 6px}.asset-zone output{font:8px ui-monospace,monospace;color:#487064;padding:0 4px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.asset-clip{height:330px;overflow:hidden;background:#eef3ec;position:relative}
.asset-clip iframe{display:block;width:390px;height:844px;border:0;transform-origin:0 0;pointer-events:auto}
.asset-grid.focus .asset-zone{display:none}.asset-grid.focus .asset-zone.focus{display:block;grid-column:1/-1}
.asset-grid.focus .asset-clip{height:620px}.asset-grid.focus .asset-clip iframe{width:390px}
.asset-replay{margin-top:8px;border-top:1px solid #c8d8cc;padding-top:8px;font-size:11px}
.asset-replay h3{font-size:13px;margin:0 0 4px}.asset-replay pre{white-space:pre-wrap;word-break:break-all;font:9px/1.5 ui-monospace,monospace;background:#142e29;color:#e7f7dc;padding:8px;border-radius:8px;max-height:300px;overflow:auto}
.asset-error{color:#a63825;font-weight:700}.asset-ready{color:#236848;font-weight:700}
@media(prefers-reduced-motion:reduce){.canvas-assets *{animation:none!important;transition:none!important}}
`;
  doc.head.appendChild(style);
  return style;
}

function waitImages(doc) {
  return Promise.all(Array.from(doc.images).map((image) => {
    if (image.complete) return Promise.resolve(image.naturalWidth > 0);
    return new Promise((resolve) => {
      image.addEventListener('load', () => resolve(image.naturalWidth > 0), { once: true });
      image.addEventListener('error', () => resolve(false), { once: true });
    });
  }));
}

/** 可选模块挂载：只读 app API + 四域 srcdoc，无网络、无生产写回。 */
export function mountAssetPreview(options = {}) {
  const doc = options.document;
  const mount = options.mount;
  const app = options.app;
  const win = doc?.defaultView;
  const manifest = win?.CanvasAssetManifest;
  const bundles = win?.CanvasAssetPreviewBundles;
  const summary = validateCanvasAssetManifest(manifest);
  if (!bundles || ASSET_DOMAINS.some((domain) => typeof bundles[domain] !== 'string')) {
    throw new AssetIntegrationBlockedError('四域原始 srcdoc bundle 未完整交付');
  }
  const style = installStyle(doc);
  const root = element(doc, 'section', 'canvas-assets');
  root.id = 'canvas-assets-integration';
  root.dataset.schema = ASSET_PREVIEW_SCHEMA;
  root.appendChild(element(doc, 'h2', '', '四类资产整合 · 真实生成器产物'));
  root.appendChild(element(doc, 'p', 'asset-intro',
    `${summary.assets} 资产 / ${summary.reusedSources} 复用源 / ${summary.ids} ID · 原 preview 交互，不是截图或占位图 · LAB ONLY`));
  const shared = element(doc, 'div', 'asset-shared');
  root.appendChild(shared);
  const toolbar = element(doc, 'div', 'asset-toolbar');
  const reducedButton = element(doc, 'button', '', '减少动态');
  reducedButton.type = 'button';
  reducedButton.dataset.assetAction = 'reduced-motion';
  const gridButton = element(doc, 'button', '', '四区总览');
  gridButton.type = 'button';
  toolbar.append(reducedButton, gridButton);
  root.appendChild(toolbar);
  const grid = element(doc, 'div', 'asset-grid');
  root.appendChild(grid);
  const replay = element(doc, 'section', 'asset-replay');
  replay.id = 'canvas-replay-evidence';
  replay.hidden = true;
  root.appendChild(replay);
  mount.replaceChildren(root);

  const config = {
    ...DEFAULT_ASSET_CONFIG,
    viewport: { width: win.innerWidth || 390, height: win.innerHeight || 844 },
    dpr: win.devicePixelRatio || 1,
    reducedMotion: app?.getState?.().reducedMotion === true,
  };
  const frames = new Map();
  const reports = new Map();
  const errors = [];
  let replayEvidence = null;
  let destroyed = false;
  let focused = null;

  function scaleFrames() {
    for (const [domain, entry] of frames) {
      const available = entry.clip.clientWidth;
      const scale = Math.max(0.1, available / config.viewport.width);
      entry.frame.style.transform = `scale(${scale})`;
      entry.frame.style.width = `${config.viewport.width}px`;
      entry.frame.style.height = `${INTRINSIC_HEIGHT[domain]}px`;
    }
  }

  function renderShared() {
    shared.replaceChildren();
    const values = [
      `seed=${config.seed}`, `viewport=${config.viewport.width}×${config.viewport.height}`,
      `DPR=${config.dpr}`, `time=${config.timeMs}ms`, `reducedMotion=${config.reducedMotion}`,
    ];
    for (const value of values) shared.appendChild(element(doc, 'span', '', value));
    reducedButton.textContent = config.reducedMotion ? '减少动态 · 开' : '减少动态';
    reducedButton.setAttribute('aria-pressed', String(config.reducedMotion));
  }

  function configure(entry) {
    if (destroyed) return;
    try {
      const report = configureDomainPreview(entry.frame, entry.domain, config);
      reports.set(entry.domain, report);
      for (let index = errors.length - 1; index >= 0; index -= 1) {
        if (errors[index].domain === entry.domain) errors.splice(index, 1);
      }
      entry.output.textContent = `READY · seed ${config.seed} · ${config.reducedMotion ? '静态终态' : `t=${config.timeMs}`}`;
      entry.output.className = 'asset-ready';
      entry.frame.dataset.integrationReady = 'true';
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push({ domain: entry.domain, message });
      entry.output.textContent = message;
      entry.output.className = 'asset-error';
      entry.frame.dataset.integrationReady = 'error';
    }
    scaleFrames();
  }

  for (const domain of ASSET_DOMAINS) {
    const zone = element(doc, 'article', 'asset-zone');
    zone.dataset.domain = domain;
    zone.appendChild(element(doc, 'h3', '', LABELS[domain]));
    const focus = element(doc, 'button', '', '放大 / 交互');
    focus.type = 'button';
    focus.dataset.assetAction = 'focus';
    focus.dataset.domain = domain;
    zone.appendChild(focus);
    const output = element(doc, 'output', '', '加载真实 preview…');
    zone.appendChild(output);
    const clip = element(doc, 'div', 'asset-clip');
    const frame = element(doc, 'iframe');
    frame.title = `${domain} 原始交互预览`;
    frame.dataset.domain = domain;
    frame.setAttribute('loading', 'eager');
    const entry = { domain, zone, clip, frame, output };
    frame.addEventListener('load', () => {
      // 忽略iframe 插入时 about:blank 的首次 load，只接收真实 srcdoc。
      if (!frame.contentDocument || frame.contentWindow.location.href !== 'about:srcdoc') return;
      void waitImages(frame.contentDocument).then((images) => {
        if (images.includes(false)) {
          errors.push({ domain, message: '原始生成器图片解码失败' });
          output.textContent = '资源解码失败';
          output.className = 'asset-error';
          return;
        }
        configure(entry);
      });
    });
    frames.set(domain, entry);
    clip.appendChild(frame);
    zone.appendChild(clip);
    grid.appendChild(zone);
    frame.srcdoc = bundles[domain];
  }

  function setReduced(value, dispatch = true) {
    config.reducedMotion = value === true;
    if (dispatch && app?.dispatch) app.dispatch('set-reduced-motion', { reduced: config.reducedMotion });
    for (const entry of frames.values()) {
      if (entry.frame.dataset.integrationReady) configure(entry);
    }
    renderShared();
  }

  reducedButton.addEventListener('click', () => setReduced(!config.reducedMotion));
  gridButton.addEventListener('click', () => {
    focused = null;
    grid.classList.remove('focus');
    for (const entry of frames.values()) entry.zone.classList.remove('focus');
    scaleFrames();
  });
  grid.addEventListener('click', (event) => {
    const button = event.target.closest?.('button[data-asset-action="focus"]');
    if (!button) return;
    focused = button.dataset.domain;
    grid.classList.add('focus');
    for (const entry of frames.values()) entry.zone.classList.toggle('focus', entry.domain === focused);
    scaleFrames();
  });

  function setReplayEvidence(value) {
    replayEvidence = value;
    replay.hidden = false;
    replay.replaceChildren(element(doc, 'h3', '', '真实录制 · 双跑确定性证据'));
    const pre = element(doc, 'pre');
    pre.textContent = JSON.stringify(value, null, 2);
    replay.appendChild(pre);
  }

  function getState() {
    return {
      schema: ASSET_PREVIEW_SCHEMA,
      labOnly: true,
      productionWriteback: false,
      source: 'design/canvas-assets manifest + original preview/generator bundles',
      config: { ...config, viewport: { ...config.viewport } },
      summary,
      ready: ASSET_DOMAINS.every((domain) => frames.get(domain).frame.dataset.integrationReady === 'true'),
      domains: Object.fromEntries(ASSET_DOMAINS.map((domain) => [domain, reports.get(domain) ?? null])),
      errors: errors.slice(),
      focused,
      replay: replayEvidence,
    };
  }

  const unsubscribe = app?.subscribe?.((state) => {
    if (!destroyed && state.reducedMotion !== config.reducedMotion) setReduced(state.reducedMotion, false);
  });
  const onResize = () => {
    config.viewport = { width: win.innerWidth || 390, height: win.innerHeight || 844 };
    config.dpr = win.devicePixelRatio || 1;
    for (const entry of frames.values()) {
      if (entry.frame.dataset.integrationReady) configure(entry);
    }
    renderShared();
  };
  win.addEventListener('resize', onResize);
  renderShared();
  scaleFrames();

  const api = Object.freeze({
    getState,
    setReducedMotion: (value) => setReduced(value),
    setReplayEvidence,
    showAssets() { root.scrollIntoView({ block: 'start', behavior: 'instant' }); },
    showReplay() { replay.scrollIntoView({ block: 'start', behavior: 'instant' }); },
  });
  win.CanvasLabAssetPreview = api;
  return () => {
    destroyed = true;
    if (typeof unsubscribe === 'function') unsubscribe();
    win.removeEventListener('resize', onResize);
    for (const entry of frames.values()) entry.frame.srcdoc = '';
    style.remove();
    root.remove();
    if (win.CanvasLabAssetPreview === api) delete win.CanvasLabAssetPreview;
  };
}

export default mountAssetPreview;

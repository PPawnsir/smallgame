# 三宠 PetRig · 部件图集与四相位时间轴

`lab-only` 设计实验室。几何只读自 `design/runtime-assets/pets` 三宠正面 SVG 与 `design/pet-ip` 的 skill-actions / expressions-actions / expressions 母版；不新增宠物、不改母版、不覆盖首页。

**本目录是设计验收资产，不得复制到 miniprogram，也不得直接当生产包清单。** 生产接入需要另卡处理包体、微信 Canvas 与真机验收。

## 运行

从 `apps/memory-match`：

```sh
node design/canvas-assets/pet-rig/generate.mjs
node --test design/canvas-assets/pet-rig/pet-rig.test.mjs
```

或从仓库根目录运行任务硬性命令：

```sh
node apps/memory-match/design/canvas-assets/pet-rig/generate.mjs && node --test apps/memory-match/design/canvas-assets/pet-rig/pet-rig.test.mjs
```

生成器无 npm 图形依赖、无网络请求。它调用本机离线 Chrome/Chromium Canvas 光栅化；可通过 `CHROME_PATH` 指定可执行文件。所有中间 HTML/Profile 都写入系统临时目录并在结束后删除，正式写入仅限本目录。测试会再跑一次生成器并比较全部生成产物的 SHA-256，锁定逐字节复现。

## 部件与图集

| 宠物 | 常规独立部件 | 必要关键姿势 |
| --- | --- | --- |
| 蒲瞳 | 身体、头组、左/右叶耳、尾巴、左/右足、开心表情、阴影 | 无；普通 transform 足够 |
| 逗号尾 | 身体、头组、左/右磁鳍、逗号尾、四足分别驱动、开心表情、阴影 | 侧身身体/头/鳍/尾/足/阴影，共 6 单元 |
| 团翼仔 | 身体、头组、左/右括翼（含双生滴纹）、左/右圆瓣足、开心表情、阴影 | 左/右合环翼，共 2 单元 |

每宠都有：

- `<pet>.parts.svg`：真实曲线与渐变组成的独立 `<symbol>`，并附部件目录；不是把整宠切成矩形条。
- `<pet>.atlas.png`：透明 RGBA8 PNG；源 alpha 边界外加 8px 透明边距，确定性 shelf pack。
- `manifest.json` 中逐部件登记：`sourceRect`、`localOrigin`、`bounds/sourceBounds`、统一 512² 源坐标、`transparentPadding`、`anchor/pivot`、`zIndex`、`initialOpacity`、原始来源/选择器/复用说明/源 SHA。

组装时先移到该部件 `pivot + translate`，执行 rotate/scale，再移回；以 `localOrigin` 放置 `sourceRect`。这样透明打包边距不会改变母版中各部件的相对位置。

## 四相位纯函数

`motion.js` 是 UMD classic script，也可被 Node `require`；无 DOM、timer 或随机状态。

- `idle`：2400ms 循环，身体/头组/耳鳍翼/尾/足和阴影各有 tracks。
- `casting`：900ms，`easeOutCubic` 蓄力。
- `active`：1200ms，蒲瞳保持常规部件插值；逗号尾淡入侧身，团翼仔淡入合环并缩小环心部件。
- `resolve`：900ms，关键姿势退出，开心表情淡入并归位。

API：

```js
const timeline = PetRigMotion.buildTimeline(manifest, petId, phase);
const sample = PetRigMotion.sampleTimeline(timeline, timeMs, { reducedMotion: false });
// 或一步：PetRigMotion.sampleMotion(manifest, petId, phase, timeMs, options)
```

每个 track 都含 `durationMs`、`easing`、`keyframes`；采样输出 `translate/rotate/scale/opacity`。`reducedMotion: true` 忽略传入时间并返回当前相位的静态终态。没有整套动作序列帧，也没有 GIF。

## 离线预览与证据

直接双击 `preview.html`（支持 `file://`）：

- 选择三宠与 idle/casting/active/resolve；
- 播放/暂停、跳到终态、拖动毫秒时间；
- 独立开关 pivot/anchor、bounds/zIndex 可视化；
- reducedMotion 静态终态，并响应系统减少动态设置；
- 查看当前 atlas、逐部件 pivot/role/zIndex。

`preview-data.js` 由生成器产生，内嵌 manifest 与逐字节一致的 atlas data URI；页面只加载同目录 classic scripts，无 fetch、ES module 或 CDN。

`proof.svg` 内嵌三宠正面参考与真实 atlas 裁片，提供 36 格部件爆炸图、8 格关键姿势标记和四相位说明。测试会检查 PNG CRC/IHDR/IDAT 解码、逐单元非空且不触边、SHA、生成复现和全部离线引用。

## 人工验收边界

自动化测试不能替代视觉验收。主窗口仍需实际查看 `proof.svg` 与 `preview.html` 的三宠四相位，尤其检查枢轴旋转、表情交叠、逗号尾侧身和团翼仔合环。浏览器预览不是微信开发者工具或真机验收。

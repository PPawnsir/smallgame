# 第 5 张微信实测视觉复核报告（本卡 task-mwu5d5td-5 · 批次 wechat-capture-batch-1）

> 结论先行：**用户视觉复核 = rejected，本批微信视觉迁移验收不通过。**
> 本报告只保留现状证据供对拍与诊断，不推进任何「视觉通过」结论；
> 修复卡落地后必须重新采集（重跑 `capture-wechat.cjs`）并重新提交用户复核。

## 1. 采集通道实测结论

- **自动化通道（miniprogram-automator → ws://127.0.0.1:9420）：App 层不可用。**
  本轮 2026-11-24 15:22–15:45（Asia/Shanghai）实测：
  - `Tool.getInfo` 可达：微信开发者工具 `2.02.2609250` / `SDKVersion 3.18.0`，
    `cli auto --project apps/memory-match --auto-port 9420` 返回 `√ auto`，
    正式 AppID `wx1fffb68bc94665b0` 被识别（项目 `compileType: game`）。
  - `App.callFunction` / `App.getCurrentPage` / `App.captureScreenshot` 全部
    返回 `timeout waiting for automator response`（协议层有应答错误回执，
    即 IDE 侧转发后无 App 层响应）。
  - 已尝试恢复：重连、`cli close`+`open`+`auto` 循环、`cli quit` 整 IDE 重启后
    冷启 auto、`automator.launch`（Windows .bat spawn EINVAL 失败）、
    恢复 IDE 窗口尺寸（曾被折叠为 280×600）后复测，结果一致。
  - 该状态与 `docs/WECHAT_ACCEPTANCE.md` 2026-11-24 已记录的
    「connect 后 systemInfo / screenshot 请求超时」一致，非本轮新引入。
- **人工导出通道（`_scratch/wechat-manual-inbox/`）：本轮无人工导出。**
  `manual-manifest.json` 不存在；按用户干预指示（修复后需重新采集），
  本轮不请求人工补导。
- **因此本批 `captureChannel = unavailable`**：`minigame-*.png` 与
  `comparison-*.png` 保持不存在（绝不以 Chrome/Node/离屏渲染冒充微信截图）。

## 2. 性能与包体记录（wechat-performance.json）

- 帧性能（最近 120 帧 P95/最大、图片加载失败数、活跃 RAF）：
  **未测量（null）**——自动化 App 层不可用；禁止以 Chrome/Node 数字冒充
  微信渲染帧。真实值待通道恢复或真机人工记录。
- 主包/分包字节（文件系统实测，静态事实）：
  - 主包 86 文件 **1,830,872B = 1.746MiB ≤ 2MiB**（门内）；
  - 分包 `canvas-runtime` 4 文件 **1,003,937B**（game.js 243B + 三宠 atlas）；
  - 三宠 atlas PNG 合计 **1,003,694B**（与迁移决策笔记及验收记录的数字一致）。
- Android / iOS：本机无 `adb` / `ideviceinfo` 与真机，**逐机保留未执行清单，
  不填通过**。

## 3. 保留的现状证据（供对拍与诊断）

- `_scratch/wechat-minigame-final-screen.png`（2026-11-24 10:43，微信开发者
  工具画面：L1 预览、真实水果牌、HUD 与 Canvas 操作区）；
- `_scratch/wechat-minigame-screen.png`（胜负弹层）、
  `_scratch/wechat-minigame-playing-screen.png` / `-2.png`（进行中画面）；
- 第 4 张 Lab 基准：`lab-baseline-390x844.png`（390×18670 联系表）与
  `lab-baseline-320x568.png`（320×12874），逐状态行序见
  `baseline-manifest.json`（seed 20261121，21 行/尺寸）。
- 注意：上述微信截图为整窗画面（1920×1080），未来自动化重采时需按模拟器
  视口裁切为 390×844 / 320×568 后再拼联系表与并排对拍。

## 4. 采集管线自检（2026-11-24 验收驳回整改）

> 驳回指出：旧版脚本中 composeContactSheet / composeComparisonSheet 从未被调用，
> 任何通道状态下都产不出联系表与对拍图；且 automator 路径只截 1 张 preview、
> seedParity 为常量字符串。本轮已整改并自检通过：

- **管线能力（已实现并实测）**：`capture-wechat.cjs` 现按第 4 张
  `baseline-manifest.json` 生成 21 行×双视口采集期望（seed 20261121 逐行
  对齐），automator / manual-export 通道可用且采集齐整、seed/相位 aligned、
  帧性能已采样时，**真实调用** composeContactSheet / composeComparisonSheet
  产出 `minigame-390x844.png`、`minigame-320x568.png` 联系表与
  `comparison-*.png` Lab↔微信并排对拍（Lab 侧逐行裁切自 lab-baseline，
  像素不改写只排列）；任一条件不满足则四图保持不存在并记录阻断原因。
- **管线自检（本轮 passed，verify-evidence.mjs 独立复跑亦 passed）**：
  纯内存合成 PNG round-trip——确定性合成图案 21 行×双视口 → 联系表合成 →
  PNG 编码 → 解码 → 逐行像素回读（21/21 行全对）；对拍侧真实
  lab-baseline 裁切行 × 合成行并排合成 → 编码 → 解码 → 双侧逐行字节级
  比对（Lab 侧 21/21、合成侧 21/21）。自检不落盘任何交付名文件，
  合成像素明确非微信渲染，绝不冒充。
- **校验盲区已闭合**：`verify-evidence.mjs` 的 automator / manual-export
  分支不再只看 toolInfo 存在 + rows≥1，而是硬性要求四图真实存在、几何恰为
  表头 64 + 21×(42+视口高)、21 行覆盖与行序齐整、逐行截图尺寸=视口、
  SHA/字节与记录一致、seedParity aligned（rowsChecked=42）、automator 通道
  必须携带 frameCount ≥ 120 的真实微信渲染帧 P95/最大值。残缺采集
  （如只截 1 张）将直接判 FAIL，不再可能拿到「全绿」。

## 5. 用户视觉复核（硬门，不得代批）

- 裁决：**rejected**（用户 2026-11-24 手动体验正式反馈，主窗口高优干预转达，
  详见 `user-review.json`）。
- 四项反馈：①字体僵硬且不统一；②胜负与营地按钮风格不统一；
  ③宠物图片丢失且没有演出；④翻卡僵硬。
- Worker / Verifier 不得代批；功能测试全绿不能替代设计一致性；
  `user-review.json` 保持 `approved: false`。

## 6. 证据链校验入口

```
node design/lab-visual-review/capture-wechat.cjs   # 采集/记录（本轮=unavailable 状态落盘）
node design/lab-visual-review/verify-evidence.mjs  # 校验通道真实性、反伪装、包体复算、硬门
```

`verify-evidence.mjs` 退出 0 的语义是「证据链诚实完整且硬门保持真实状态
（rejected）」，**不表示视觉验收通过**。修复卡落地后：恢复/使用真实采集通道
（自动化或人工导出）→ 重新生成 `minigame-*.png` 与 `comparison-*.png` →
重新提交用户复核 → 仅当用户直批 approved 时视觉门放行。

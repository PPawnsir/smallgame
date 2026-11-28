# 备案高清截图包 · 拾忆浮岛（材料准备，未上传未提交）

> 用途：微信小游戏备案第 2 步材料整改——官方驳回「游戏名称与提审游戏不一致、图片质量差」后的重拍材料。
> 本卡只准备材料；**上传与提交由主窗口与用户核对后执行，本包不包含任何提交动作**。

## 状态总览

| 项 | 状态 |
| --- | --- |
| 自动化截图通道 | ❌ unavailable（2026-11-24 两轮实测，见 channel-status.md） |
| 人工导出通道 | 📋 指南就绪（capture-guide.md），等待真实导出 |
| 截图本体（raw/） | ⏳ awaiting-human-export（**当前无任何 PNG，不伪造**） |
| HUD 品牌行『拾忆浮岛』 | ✅ 已实装并通过 692/692 测试（canvas-ui.ts hud:level chip 双行） |

## 文件索引

- [manifest.json](./manifest.json) — 11 张分镜清单（≥9 张；场景≥3 / 玩法≥3 / 系统1/2/3 各≥1）与硬性要求。
- [capture-guide.md](./capture-guide.md) — 真实微信人工导出操作指南（真机预览首选 / 开发者工具模拟器备选、快速布景、逐张步骤）。
- [channel-status.md](./channel-status.md) — 自动通道不可用的实测记录与历史交叉证据。
- [verify-filing-pack.mjs](./verify-filing-pack.mjs) — 包校验脚本（状态报告 / `--require-complete` 硬校验）。
- [probe/](./probe/) — 通道探测脚本与机器可读结果（probe-result.json）。
- `raw/` — 人工导出落图目录（导出时创建），需附 `raw/SOURCES.md` 来源登记。

## 工作流

1. 人工导出：按 capture-guide.md 逐张导出到 `raw/`（文件名照 manifest）。
2. 自检：`node design/filing-screenshots/verify-filing-pack.mjs`（全绿后再跑 `--require-complete`）。
3. 人工复核画面文字清晰、品牌行与提审名一致。
4. 主窗口与用户核对后由其上传提交（本包不执行）。

## 红线

- 不得用旧小程序图、Chrome/Lab/Node 图或后期添加标题冒充真实微信画面。
- 每张 60KB–5MB、PNG、宽 ≥1080px、文字清晰、游戏名『拾忆浮岛』一致。
- 自动通道恢复可用前，一切「已就绪」结论以 raw/ 实图 + verify 全绿为准。

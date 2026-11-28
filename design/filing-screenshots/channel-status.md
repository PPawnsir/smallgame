# 备案截图 · 真实微信通道状态记录

> 记录时间：2026-11-24（本卡 task-mwummia5 实测）。结论：**自动化截图通道不可用（unavailable），
> 依任务约定采用真实人工导出通道**；本目录在人工导出完成前不含任何 PNG（不伪造、不以旧图/Chrome/Lab 图冒充）。

## 一、本轮实测（自动化通道）

- 环境：Windows，微信开发者工具 `C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat`（已安装，服务端口此前已由用户开启）。
- 启动命令：`cli.bat auto --project "D:\smallprocess\apps\memory-match" --auto-port 9420`
  - 输出：`√ auto`（AppID `wx1fffb68bc94665b0`，autoPort 9420）；TCP 9420 探测 `True`。
- 探测脚本：`probe/probe-automation.cjs`（miniprogram-automator，连接 `_scratch/wechat-automation` 内安装的同款库）。两次运行（间隔 ≥30s，含编译稳定等待）结果一致：

| 步骤 | 结果 | 详情 |
| --- | --- | --- |
| connect | ok | `automator.connect` 成功 |
| systemInfo | error | `timeout waiting for automator response` |
| screenshot | error | `timeout waiting for automator response` |

- 机器可读结果：`probe/probe-result.json`（`channel: "unavailable"`）。探测脚本运行时 IDE 保持打开状态，项目已按当前源码（含 HUD 品牌行『拾忆浮岛』）编译。

## 二、历史一致证据（非本轮，供交叉核验）

- [docs/WECHAT_ACCEPTANCE.md](../../docs/WECHAT_ACCEPTANCE.md) 第 5 张实测批次（task-mwu5d5td-5，2026-11-24）：`cli auto` 后 `Tool.getInfo` 可达（开发者工具 2.02.2609250 / SDK 3.18.0），但 `App.callFunction` / `App.captureScreenshot` 全部 `timeout waiting for automator response`；已尝试重连、close/open/auto 循环、整 IDE 重启冷启 auto、`automator.launch`（Windows .bat spawn EINVAL），结果一致。
- 结论与历史一致：当前小游戏（compileType=game，单 Canvas 运行时）App 层自动化截图在本机不可用。旧小程序（Page/WXML 时代）的 `mini.screenshot` 通道已随架构退役，不再可用。

## 三、采用通道（依任务约定）

1. **首选：真实真机预览导出** —— 开发者工具「预览」二维码 → 真机微信打开 → 手机原生截屏（DPR3 设备 ≥1170px 宽）传回。画面为真实微信客户端渲染。
2. **备选：真实 Windows 微信开发者工具人工导出** —— 开发者工具模拟器画面人工截图/导出，导出时注明来源为「微信开发者工具模拟器」。不得使用 Chrome/Node/Lab 画面，不得后期添加标题文字。

具体逐张操作步骤见 [capture-guide.md](./capture-guide.md)；导出后用 [verify-filing-pack.mjs](./verify-filing-pack.mjs) 校验（尺寸/大小/PNG 格式/清单覆盖）。

## 四、红线（本包验收口径）

- 本包在 `raw/` 出现 PNG 之前，状态恒为 `awaiting-human-export`；不宣称「备案截图已就绪」。
- 任何 PNG 必须来自上述两条真实通道之一；旧小程序截图（`design/review-screenshots/` 等 2026-11-23 前产物）不可复用。
- 每张 60KB–5MB、宽 ≥1080px（或真机 DPR3 物理宽 ≥1170px）、PNG、文字清晰、HUD 画面品牌行与提审名『拾忆浮岛』一致。

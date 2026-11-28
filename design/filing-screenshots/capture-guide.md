# 备案截图 · 真实人工导出操作指南

> 前置阅读：[channel-status.md](./channel-status.md)（自动通道不可用的实测记录）。本指南面向执行导出的人（用户/主窗口），
> 产出投入 `design/filing-screenshots/raw/`，逐张对照 [manifest.json](./manifest.json)。

## 一、环境准备（约 2 分钟）

1. 打开微信开发者工具，导入项目根目录 `D:\smallprocess\apps\memory-match`（AppID `wx1fffb68bc94665b0`，小游戏）。
   - 本卡执行时 IDE 已通过 `cli auto --auto-port 9420` 打开并编译（含 HUD 品牌行『拾忆浮岛』），可直接复用。
2. 模拟器设备选 **iPhone 12/13 Pro 或 iPhone X（390×844 @3x）**；真机导出选 DPR3 机型。
3. 校验基础状态：进入 L1 后，HUD 顶行关卡/岛屿 chip 应为两行——上行小字**『拾忆浮岛』**、下行『L1 初芽岛 ›』。看不到品牌行 = 源码未生效，先停止并回报，不要继续导出。

## 二、导出方式（两选一，均属真实通道）

- **A. 真机预览（首选）**：工具栏「预览」→ 手机微信扫码打开 → 按下表到达对应状态 → 手机原生截屏 → 通过文件传输助手等传回电脑，按 manifest 文件名存入 `raw/`。真机 DPR3 截图物理宽 ≥1170px，文字最清晰。
- **B. 开发者工具模拟器导出（备选）**：模拟器画面导出（若所用工具版本带模拟器截图/相机按钮则用它；否则用 Windows `Win+Shift+S` 框选**仅模拟器游戏画面**区域）。导出后在来源清单注明「微信开发者工具模拟器画面」。**注意**：框选前把模拟器缩放调到 100%，且需保证成品宽 ≥1080px；不足 1080px 时改用方式 A 重拍，不得拉伸放大。
- 禁止：Chrome/Node/Lab 画面、旧小程序截图、任何后期添加标题文字。

## 三、快速布景（可选，只为到达画面状态，渲染真实）

正常玩法顺序通关亦可；为省时间可用开发者工具 **Storage 面板**（调试器 → Storage）直接改存档后点「编译」刷新：

- 解锁全部关卡：键 `memory-match:challenge:progress:v1` ← `{"unlockedLevel":10}`
- 拥有并携带逗号尾（拍宠物技能/足迹）：键 `memory-match:petMeta:v1` ← `{"fragments":300,"ownedPetIds":["pu-tong","dou-hao-wei","tuanyizai"],"activePetId":"dou-hao-wei"}`
- 拍完把两个键删掉（右键删除）恢复真实进度，避免污染后续验收。

## 四、逐张清单（≥9 张；11 张全拍更稳，文件名照 manifest）

| # | 文件名 | 到达步骤 |
| --- | --- | --- |
| 01 | filing-01-home-main.png | 进入 L1，等预览结束进入计时中局（HUD 品牌行 + 四张牌 + 操作区同屏）后截 |
| 02 | filing-02-card-flip.png | 点开任意一张牌（翻面停帧或翻开后）截 |
| 03 | filing-03-scene-dawn.png | L1–L3 任一关进行中截（浮岛晨光背景） |
| 04 | filing-04-scene-forest.png | 选关弹层进入 L4–L6 任一关，进行中截（薄荷林地） |
| 05 | filing-05-scene-night.png | 选关弹层进入 L7–L10 任一关，进行中截（星夜营地） |
| 06 | filing-06-level-select.png | 点 HUD『Lx 岛屿 ›』chip（或『‹ 返回浮岛』）打开选关弹层截 |
| 07 | filing-07-win-result.png | 完成 L1 两对配对，胜利弹层出现时截 |
| 08 | filing-08-camp.png | 胜利弹层点『去营地』，营地弹层出现时截 |
| 09 | filing-09-pet-skill.png | 携带逗号尾，首翻恰好一张后点主技能『方向脚印』，演出 active 时截（蒲瞳候选/团翼仔双环亦可） |
| 10 | filing-10-footprints.png | 上一步足迹出现后，点一条足迹按钮切到『已追踪』（金色）态再截 |
| 11 | filing-11-audio-settings.png | 点 HUD『♫ 声音』chip 打开声音设置弹层截 |

最低要求映射：场景≥3（03/04/05）、玩法≥3（02 翻牌、09 技能、10 足迹）、系统1/2/3（06 选关、07 胜负、08 营地）；共 11 张 ≥9 张。

## 五、导出后校验

```bash
node design/filing-screenshots/verify-filing-pack.mjs            # 状态报告（缺图只报 pending，不判失败）
node design/filing-screenshots/verify-filing-pack.mjs --require-complete  # 全量硬校验（备案提交前必须全绿）
```

同时在 `raw/SOURCES.md` 登记每张来源（A 真机机型/系统 或 B 模拟器+导出方式）与导出时间。

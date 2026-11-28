# 素材管线（ASSET_PIPELINE）

本文定义 `apps/memory-match` 的图像与音频素材从原创设计到生产投放的管线纪律：命名、manifest、尺寸/响度/哈希、实验室快照与生产门禁。所有路径与既有产物一致；与实现冲突时以源码/manifest 为准并上报修正。

## 1. 总流程

```
design/ 矢量源（原创） → 光栅化透明 PNG / 合成 MP3（原创候选）
→ manifest 登记（ID / 尺寸 / 响度 / SHA-256） → 实验室 data URI 内嵌快照（真实 Chrome 看实际渲染）
→ 评审选定 → 生产门禁复制进 miniprogram/assets/ → tests 断言锁定 → 微信人工验收
```

**素材先在 `design/` 定稿与试看，再复制进 `miniprogram/assets/`**；生产包内不出现 SVG、不放未登记文件。

## 2. 原创矢量与透明 PNG

- 矢量源住在 `design/`：宠物设计稿在 `design/pet-ip/<id>/`（silhouette/turnaround/expressions 等 SVG + `design-notes.md`），运行资产母版在 `design/runtime-assets/`（fruits / pets / putong-companion.svg），设计 token 在 `design/ui-prototype/design-tokens.json`。
- **命名**：水果 15 个固定文件名（apple/pear/orange/lemon/banana/watermelon/grapes/strawberry/pineapple/kiwi/cherries/mango/peach/coconut/blueberry，与 `utils/game.ts` 的 `SYMBOL_POOL` 键集合与顺序一致）；宠物 `assets/pets/<petId>.png`（petId 即 `PET_CATALOG` id）；陪伴 `assets/companion/putong.png`。
- **格式**：只投 PNG（透明背景）；矢量源留在 `design/`，**运行组件只消费 `assets/manifest.ts` 的映射，不得直接引用 design/ 下的 SVG**。
- **manifest 唯一登记处**：`miniprogram/assets/manifest.ts`——`FRUIT_ASSET_DIR`/`FRUIT_FILE_NAMES`、`PET_FILE_IDS` + `PET_IMAGE_MAP`、`COMPANION_IMAGE`。资产卡按清单生成文件；此后清单不再随意改动。一致性由 `tests/pet-assets.test.ts` / `tests/runtime-assets.test.ts` 交叉校验（PNG 签名/尺寸与映射锁定）。
- 三宠 PNG 由 `design/runtime-assets/pets` 的运行源（pet-ip 母版逐字提取）光栅化产出；新增宠物按 [PET_IP_DESIGN_CHECKLIST.md](./PET_IP_DESIGN_CHECKLIST.md) §4 步骤扩目录与映射（冻结期不执行）。

## 3. 原创音频 MP3（LAB ONLY 候选）

- 唯一来源目录：`design/skill-lab/audio/`，15 条**原创候选**（3 循环 BGM + 6 基础 SFX + 6 宠物演出 SFX），由 `generate.py` 从零计算采样（Python 标准库振荡器/噪声，无第三方采样、无网络、无 MIDI），主种子 `20261120`，逐条以 `SHA-256("20261120:<素材ID>")` 前 8 字节派生独立种子。
- **命名**：文件名去扩展名即稳定素材 ID（如 `bgm-floating-morning`、`putong-cast`）；`audio/manifest.json`（schema `memory-match.audio-candidates.v1`）是唯一逐条元数据清单。
- **参数契约**：22050 Hz / 单声道 / 96 kbit/s MP3（本地 ffmpeg + libmp3lame，需 PATH 内有 ffmpeg/ffprobe）；`manifest.json` 逐条记录实测 `duration_seconds`（按实际解码帧数）、`sample_rate`/`channels`、`bpm`（仅 BGM）、`loop`（仅 BGM true）、ffmpeg `volumedetect` 实测 `mean_volume_db`/`max_volume_db`、最终字节 `sha256`。
- **复现口径**：同一程序、同一 ffmpeg 构建及本机依赖不变时重生成逐字节一致；跨版本 ffmpeg 可能改变 MP3 字节（即使 PCM 参数不变），不能把哈希变化误判为随机素材。
- **响度说明**：候选 BGM mean 约 −20.7~−25.2 dB / max 约 −6.8~−8.9 dB，SFX max ≈ −3.5 dB——这是试听稿电平控制，**不是专业响度母带**。
- 复现与验收命令：

```bash
python design/skill-lab/audio/generate.py            # 或 python3（仓库根目录执行）
node --test design/skill-lab/audio/audio.test.mjs    # 会重跑生成器并比对 15 个 SHA-256
```

原创性与边界全文见 [audio/ORIGINALITY.md](../design/skill-lab/audio/ORIGINALITY.md)：**原创候选 / 非专业母带 / 非最终配乐 / 未人工听感验收**。

## 4. 实验室 data URI 快照

- `node design/skill-lab/build.mjs` 构建时按 manifest 读取全部目录宠物/水果 PNG，校验后整体内嵌为 `data:image/png;base64`（`SKILL_LAB_IMAGE_DATA`）；音频按 `audio/manifest.json` 逐条校验 ID/分组/循环标记/ID3 头/SHA-256 后内嵌为 `data:audio/mpeg;base64`（`skill-lab-audio-data`）。运行时零文件路径依赖、零外部请求（CSP `img-src data:`、`media-src data:`、`connect-src 'none'`），`index.html` 可 file:// 双击直开、单独拷贝分发。
- **内嵌是构建时快照**：素材变更不会自动刷新，改素材后必须重跑 build.mjs 并重跑审计（chrome-audit.mjs + 三条 node:test）。
- 试听面板是**纯试听**：无 autoplay，`play()` 只出现在「播放」点击处理内；试听脚本不接游戏规则，不写回 `miniprogram`。
- 素材取舍以 `audio/manifest.json` 逐条元数据为准；需要调整候选时先改 `generate.py` 重新生成，再 build.mjs 重嵌入。

## 5. 生产门禁（复制到 `miniprogram/assets/`）

素材从实验室进入生产包必须全部满足：

1. **评审选定**：按 [CONTENT_REVIEW_TEMPLATE.md](./CONTENT_REVIEW_TEMPLATE.md) 模板记录选定的素材 ID 与理由（含与现状对比），负责人明确审阅。
2. **复制与登记**：只复制选中的产物到 `miniprogram/assets/` 对应子目录，并保证 `assets/manifest.ts` 映射一致（水果清单固定，资产卡不得增删改 15 个文件名；新宠物走 PET_IP_DESIGN_CHECKLIST §4）；音频复制到 `assets/audio/` 并同步 `assets/audio/manifest.ts`（精确 13 条，见 §6）。
3. **断言锁定**：`tests/pet-assets.test.ts`、`tests/runtime-assets.test.ts`、`tests/module-paths.test.ts` 等同步扩展/通过；实验室与预览 node:test 重跑（含生产源码 SHA-256 回归，防止未重建的内嵌快照漂移）。
4. **`npm run check` 全绿**，且重新 `node design/skill-lab/build.mjs` 重建快照。
5. **微信人工验收**：浏览器可解码/可显示 ≠ 微信通过；音频须在微信开发者工具/模拟器/真机实际试听（必要时另做无缝循环封装），图像须在微信渲染复核。入选正式产品前另行完成编曲/混音/母带与版权复核。
6. **不自动写回**：实验室导出 JSON 恒为 `labOnly / productionWriteback:false`；任何「LAB 参数转正」须另开生产实施任务，不允许从面板直接演化生产规则。

## 6. 已选音频方向（已实装生产）

产品评审选定方向（2026-11-20 决策，2026-11-20 生产实装并集成验收）：

- **BGM**：`bgm-floating-morning`（浮岛晨息 · 24.0s · 22050Hz 单声道 · bpm 80 · loop=true · mean −20.7dB / max −6.8dB · [manifest.json](../design/skill-lab/audio/manifest.json) 条目）；**不选** `bgm-forest-memory`、`bgm-starlit-echo`（两首零投放：生产目录无文件、运行清单与代码零出现）。
- **SFX**：其余 12 条实验室候选全部实装——基础 6 条 `ui-tap` `card-flip` `match` `mismatch` `win` `redeem` + 宠物 6 条 `putong-cast/putong-active` `douhaowei-cast/douhaowei-active` `tuanyizai-cast/tuanyizai-active`。
- **生产投放**：13 条 MP3 已复制到 `miniprogram/assets/audio/`，逐条登记于 `miniprogram/assets/audio/manifest.ts`（运行唯一映射，`src` 为包内绝对路径）与 `manifest.json`（完整元数据 + 源引用 + SHA-256）。运行消费经 `utils/audio.ts` 语义 cue（基础 6 + 宠物 cast/active），由 `utils/wechat-audio.ts` 唯一适配层播放；覆盖与边界由 `tests/production-integration.test.ts`（13 资产→cue→Page 事件/相位、未选 BGM 零出现、design/ 运行引用零）与 `tests/runtime-audio-assets.test.ts`（精确集合 + 逐条字节 SHA-256 + 溯源状态）锁定。
- **非专业母带边界（不得宣称通过）**：13 条均为 `generate.py` 原创程序合成候选（标准库振荡器/噪声、无第三方素材），响度数字是试听稿电平控制而非专业母带；状态 `original_candidates:true / professional_master:false / final_score:false / human_listening_approved:false`。**未做人工听感验收、非最终配乐**；微信开发者工具/模拟器/真机听感属人工复核清单项，入选正式产品前须另行完成混音/母带/版权复核。
- 试听入口：`design/skill-lab/index.html` 第 05 区「音频试听」面板（file:// 直开，纯试听，不接游戏规则）。

## 7. 回退纪律

- 生产包内**不放未登记素材**：任何 `miniprogram/assets/` 新文件都必须有 manifest 映射 + 测试断言；找不到映射的引用会被组件回退逻辑（如 `petAssetImage` 返回 null → 空宠物位，不渲染 image）安全兜底。
- 素材缺失/损坏不抛错：组件回退到结构化占位（空宠物位虚线圆位），不渲染破损图；不得为「让图出现」放宽 manifest 一致性校验。音频同理是增强体验：素材缺失或宿主拒绝播放时 `playCue` 安全区内返回 false，绝不中断翻牌、结算与兑换。
- 实验室/预览快照与生产源码哈希不一致时，先重建（build.mjs）再排查，不手改内嵌 JSON。
- 不引入第三方图库/音乐/采样包；不用网络字体与 CDN 资源；原创说明缺失的素材不得进入管线（每条素材须能回溯到 `design/` 源或 `generate.py` 程序）。
- 视觉/听感验收必须**实际看图/试听**并留记录；当前运行模型无图像读取能力时须声明，由 Verifier/主窗口执行看图，不写超出实际能力的验收结论。


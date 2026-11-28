# 内容评审模板（CONTENT_REVIEW_TEMPLATE）

可复制的需求卡与评审记录模板集合。规则：**每张新卡 / 每次评审都从这里复制原文填写，不留空节**；实验草稿（design/ 下的 H5 试做、LAB 导出 JSON）一律是候选证据，**不自动写回生产**，入产必须另开生产实施任务并由负责人明确审阅。

## 1. 需求卡模板

```markdown
## 需求卡 · <一句话标题>
- 卡 id：<看板卡 id>
- 用户原话：<逐字引用，不得转述>
- 转述与目标：<自己的话，与原话冲突以原话为准>
- In scope：<本卡做什么，逐条>
- Out of scope：<明确不做，冻结期默认含"新玩法/新关卡/新宠物"，除非另行解冻>
- touches：<将改动的文件清单>
- dependsOn：<前置卡 id 列表，无则写"无">
- 硬性验收命令：<如 cd apps/memory-match && npm run check；设计卡补各自 node --test 命令>
- 微信人工验收点：<请用户在微信里看什么、怎么操作、预期什么>
```

## 2. 设计评审模板（关卡 / 宠物 IP / 视觉共用）

```markdown
## 设计评审 · <主题>
- 对应模板：LEVEL_DESIGN_CHECKLIST / PET_IP_DESIGN_CHECKLIST（引用具体 §）
- definition 字段表：<复制模板字段，逐字段填值>
- 与现状对比：<与既有 10 关 / 三宠的量化对比，禁止"感觉差不多">
- 一致性检查：rows×columns===pairCount×2 / columns≤5 / 存档 key 兼容 ……逐项打勾
- 设计稿路径与看图证据：<design/.../*.svg|png，实际看图人：Worker/Verifier/主窗口>
- 结论：通过 / 修改后通过（列修改点）/ 驳回（列原因）
```

## 3. H5 评审模板（真实 Chrome）

```markdown
## H5 评审 · <页面/特性>
- 页面与命令：<如 node design/implementation-preview/build.mjs；design/skill-lab 四条命令>
- 视口覆盖：320×568 / 390×844（及需要的其它档）
- 交互与 DOM 证据：<点击链路、断言 naturalWidth>0、轨道几何闭环、清理轨迹 phaseTrace 等>
- 截图：<design/**/**.png 路径>；看图人：Worker / Verifier / 主窗口
- 离线与安全：<零外部请求、data URI 内嵌、CSP、无 autoplay —— 按适用项勾选>
- 结论与边界声明：本评审只覆盖 H5 面，**微信侧行为未由本评审证明**（留人工验收）
```

## 4. 测试证据模板

```markdown
## 测试证据 · <卡 id>
- 命令与真实输出：<逐条命令 + 粘贴真实输出摘要（如 tsc 无输出、vitest X/Y passed）>
- 断言清单：<新增/修改的测试文件与断言数变化，如 tests/pet-skills.test.ts 12→16>
- Vitest / node:test 边界：<design/** 独立 node:test，未被 Vitest 二次收集；未删除任何测试或运行产物>
- 失败与说明：<若有失败/跳过，如实写原因；禁止删测试修绿>
```

## 5. 人工验收模板（微信）

```markdown
## 人工验收 · <卡 id>
- 环境：微信开发者工具 / iOS 真机 / Android 真机
- 操作步骤：1) … 2) … 3) …（可复制给用户照做）
- 预期现象：每步一句可观察结论
- 实际结果：通过 / 不通过（现象描述、复现条件）
- 备注：Chrome H5 通过不等于微信通过；音频解码通过不等于听感验收通过
```

## 6. 遗留项模板

```markdown
## 遗留项
- [ ] <事项> | 责任入口：<卡 id / 会话 / 时间点> | 影响：<一句话>
（无遗留写「无」，禁止留空或模糊量词）
```

## 7. 发布前检查模板

```markdown
## 发布前检查 · <版本/批次>
- [ ] cd apps/memory-match && npm run check 全绿（TS + Vitest 全量）
- [ ] 需要的设计/实验室独立命令全部通过且产物（PNG/chrome-audit.json）在位、未被删除
- [ ] 需求卡 / 设计评审 / H5 评审 / 测试证据 / 人工验收五节齐备且结论为通过
- [ ] 遗留项已列明且无阻断项
- [ ] 实验草稿未混入生产：design/ 下 LAB 参数（labOnly 候选数、效果时长、audioCue 试听）未写回 miniprogram/，导出 JSON 中 labOnly=true / productionWriteback=false
- [ ] 存档协议兼容：旧 key（best:v1 / challenge:progress:v1 / petMeta:v1）读写不炸
- [ ] 工作日志已沉淀（四段制 + 可验证锚点）
- [ ] 提交与发布由主窗口统一承接（版本号 / tag / 分发渠道）；本模板自身不触发任何 git 操作
```

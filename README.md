# 砚台 · 论文工作台（Paper Station）

本地优先的论文辅助写作工作台：**10 阶段闭环流程 × 14 道质量门 × 24 个 AI 技能动作 × GUI/CLI/HTTP 三入口**。项目、文献、产物全部保存在本机磁盘；模型走你自配的 OpenAI 兼容接口，或直接导出提示词交给外部智能体自带模型执行。

## 快速开始

```
双击  启动论文工作台.bat        → 自动装依赖、构建、起服务并打开 http://127.0.0.1:8790
```

或命令行：

```bash
npm install && npm run build && npm start     # 生产模式（GUI + API，端口 8790）
npm run dev                                   # 开发模式（Vite 热更新 + API）
npm run cli -- help                           # CLI 全命令帮助
node scripts/seed-demo.mjs                    # 生成演示项目（10 阶段全确认，兼作集成测试）
```

## 三种使用方式（同一核心，状态互通）

| 入口 | 适用 | 文档 |
|---|---|---|
| GUI（浏览器） | 日常写作：表单、产物编辑器、门禁报告、AI 流式输出 | 应用内「使用帮助」页 |
| CLI | 脚本化与智能体调用：全部命令支持 `--json` 与退出码契约 | **docs/CLI.md（完整接口文档）** |
| HTTP API | 服务化集成：REST + SSE，`GET /api/meta` 自描述契约 | docs/CLI.md §4.2 |

## 闭环流程（每阶段 = 表单要件 + 产物 + 质量门 + 人工确认点）

```
S0 立项与约束 → S1 选题与研究问题 → S2 文献检索与筛选 → S3 精读与证据卡
→ S4 证据地图与综述 → S5 大纲与论证结构 → S6 分章写作 → S7 改稿与一致性
→ S8 引用核验与格式化 → S9 交付与投稿 → 导出 MD / HTML / DOCX / BibTeX
```

质量门：G1 结构完整性 · G2 证据绑定 · G3 反防御性写作 · G4 去机械痕迹 · G5 引用真实性（CrossRef DOI 在线核验）· G6 审稿预演五维评分卡 · G7 句子与段落结构 · G8 章节修辞结构（摘要四要素 / 引言四动作 / 结论回收 RQ）· 以及 g0-* 阶段轻量门。全部可离线运行；确认阶段时自动执行，AI 不能替你按下确认键。

## 目录结构

```
Paper_Station/
├── 启动论文工作台.bat     # 双击即用
├── bin/paper.mjs          # CLI 入口（npm run cli / paper <命令>）
├── core/                  # 域层：stages / skills / gates / rules / model / refs / parse / export / store
├── server/index.mjs       # HTTP 入口（REST + SSE + 静态托管）
├── web/                   # Vue 3 前端（vite 构建 → web/dist）
├── skills/vendor/         # 第三方规范归档 + 许可证（NOTICE.md）
├── scripts/seed-demo.mjs  # 演示项目种子（端到端集成测试）
├── docs/CLI.md            # CLI 完整文档与智能体对接规范
└── data/                  # 你的数据：projects/（每项目一目录）+ settings.json
```

## 两种模型模式

- **A 外部智能体自带模型（无需 Key）**：`paper ai prompt <action> --json` 取回完整提示词（含规范卡），交给智能体自己的模型生成，再 `paper stage artifact <sid> put` 回写。GUI 的 AI 侧栏也有「复制提示词」按钮。
- **B 工作台内置模型（需 Key）**：在「模型设置」填 OpenAI 兼容接口，AI 按钮直接生成并落盘。

两种模式共用同一套阶段、门禁与审计，可混用。

## 模型配置（OpenAI 兼容）

GUI「模型设置」页或 CLI：

```bash
npm run cli -- config set baseUrl https://api.example.com/v1
npm run cli -- config set model your-model
npm run cli -- config set apiKey sk-xxx     # 仅存本机 data/settings.json
npm run cli -- config test
```

## 诚实边界

- 引用核验 = 可解析 + 元数据匹配 + 抽样比对，不承诺 100% 无假引用；未过条目显式标红，不静默放过。
- 「去机械痕迹」只改善语言自然度，不用于规避 AI 检测；结论的可靠性来自你文档自身的证据链。
- AI 不自动推进阶段；所有产物落地与阶段推进都需要人工确认，全程有 events.jsonl 审计。

## 方法论来源与许可

本项目为非商业用途，复用下列仓库的方法论，并在 `skills/vendor/` 归档原文、在 `skills/vendor/licenses/` 归档许可证全文（详见 `skills/vendor/NOTICE.md`）：

| 仓库 | 许可 | 在本项目中的用途 |
|---|---|---|
| [academic-research-skills](https://github.com/Imbad0202/academic-research-skills) | CC BY-NC 4.0（禁商用） | 流程编排、审稿团、引用门禁方法论 |
| [nature-skills](https://github.com/Yuan1z0825/nature-skills) | Apache-2.0 | 润色/写作的章节与期刊路由、主张-证据匹配 |
| [Research-Paper-Writing-Skills](https://github.com/Master-cai/Research-Paper-Writing-Skills) | MIT | 反向大纲、claim–evidence、引言倒推 |
| [anti-defensive-writing-Skill](https://github.com/Adkid-Zephyr/anti-defensive-writing-Skill) | MIT | G3 反防御性写作规则源 |
| [codex-claude-academic-skills](https://github.com/zLanqing/codex-claude-academic-skills) | MIT | 章节默认修辞、四类信息区分 |
| [claude-scholar](https://github.com/Galaxy-Dawn/claude-scholar) | MIT | G4 去机械痕迹规则源、五维评分 |
| [research-writing-skill](https://github.com/Norman-bury/research-writing-skill) | MIT | 项目数据组织与阶段门禁 |
| [sciwrite](https://github.com/labarba/sciwrite) | CC BY 4.0 | G7 句段审校六道工序 |
| [academic-writing-skills](https://github.com/bahayonghang/academic-writing-skills) | PolyForm NC 1.0（禁商用） | 审稿问题分类与严重度分级 |
| [dyz-med-paper-skills](https://github.com/duyunzhoudyz/dyz-med-paper-skills) | PolyForm NC 1.0（禁商用） | 医学语言自然化规则 |

提示词以自研基线为主、叠加上述「规范卡」（`core/rules.mjs`），`--with-reference` 可注入原文。若后续转为商用，必须移除 CC BY-NC 与 PolyForm-NC 三个仓库的内容。

## 环境要求

Node.js 18+（本机验证 v24.18.0）。PDF 解析用 pdfjs-dist、DOCX 读取用 mammoth、DOCX 导出用 docx，均为纯 JS 依赖，随 `npm install` 安装；无数据库、无原生编译依赖，整目录拷贝即可迁移（数据在 `data/`，可用环境变量 `PAPER_STATION_DATA` 指定独立数据盘）。

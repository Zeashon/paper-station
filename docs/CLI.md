# 砚台 · 论文工作台 CLI 完整文档（v1.0）

CLI 与 GUI、HTTP API 共用同一核心域层（`core/`），三者能力完全等价。本文档既是人工使用手册，也是**智能体调用接口规范**：所有命令支持 `--json` 输出稳定 JSON，错误统一走 stderr 的 `{"error":{"code","message"}}`，退出码语义固定，可直接脚本化串联完整论文流程。

---

## 0. 快速上手

```bash
cd D:\AI_Workstation\Paper_Station

# 方式一：npm script
npm run cli -- help

# 方式二：直接调用
node bin/paper.mjs help

# 方式三（可选）：全局命令
npm link   # 之后任意目录可用 paper <命令>
```

## 1. 全局约定

| 项 | 说明 |
|---|---|
| `--project <id>` / `-p` | 指定项目；省略时自动选用最近更新的项目并在首行提示 |
| `--json` / `-j` | 机器输出模式：stdout 仅输出一个 JSON 对象（数组/对象），无装饰文本 |
| `--quiet` / `-q` | 抑制人类可读输出（与 `--json` 叠加时仅保留 JSON） |
| `--help` / `-h` | 任意命令后缀显示帮助 |
| 输入来源三选一 | `--input "文本"`、`--file <路径>`、`--stdin`（管道读入） |

### 退出码契约

| 码 | 含义 | 典型场景 |
|---|---|---|
| 0 | 成功 | — |
| 1 | 用法/参数错误 | 未知命令、缺必填参数 |
| 2 | 质量门未通过 | `gates run` / `stage confirm` 未过且未 `--force` |
| 3 | 阶段前置不满足 | `stage confirm` 时必填字段/产物缺失 |
| 4 | 模型未配置 | `ai run`、`config test` 前未配置 baseUrl/model |
| 5 | 模型/网络错误 | 上游 4xx/5xx、超时、流中断 |
| 6 | 未找到 | 项目/文件不存在 |
| 10 | 未预期异常 | 属于缺陷，请提 issue |

### 错误输出格式（stderr，始终为 JSON）

```json
{ "error": { "code": "MODEL_NOT_CONFIGURED", "message": "模型未配置：请先在设置页填写 Base URL 与 Model" } }
```

---

## 2. 命令总览

```
paper help / version / doctor
paper config   list|get <k>|set <k> <v>|test
paper project  list|create|show|set|delete|dir
paper stage    list|show|validate|form|artifact|confirm|reset
paper ai       actions|run
paper refs     list|add|import|check|format|remove|search|network
paper evidence list|add|remove
paper figures  list|add|remove
paper research deep "<主题>"|report
paper gates    list|run
paper export   md|html|docx|bibtex|json
paper parse    <文件>
paper events
paper serve
```

---

## 3. 命令详解

### 3.1 `paper doctor` — 环境体检

检查 Node、数据目录、项目数、模型配置、Web 构建状态。

```bash
paper doctor
paper doctor --json
```

JSON 输出：
```json
{ "node": "v24.18.0", "dataDir": "D:\\...\\data", "projects": 1,
  "modelConfigured": false, "model": null, "webBuild": true, "cli": "1.0.0", "ok": true }
```

### 3.2 `paper config` — 模型配置（OpenAI 兼容）

```bash
paper config list                                  # 查看全部（apiKey 显示“已配置”）
paper config get baseUrl
paper config set baseUrl https://api.example.com   # 末尾带不带 /v1 均可，自动归一化
paper config set apiKey sk-xxx
paper config set model gpt-4o
paper config set temperature 0.4
paper config set maxTokens 8192
paper config test                                  # 发一条最小请求验证连通与延迟
```

> API Key 仅保存在本机 `data/settings.json`，不随导出/项目文件外传。

### 3.3 `paper project` — 项目管理

```bash
paper project list
paper project create --name "私有化大模型政务办公效能研究" \
    --paperType journal --discipline 社会科学 --language zh \
    --citationStyle "GB/T 7714" --wordTarget 8000 --venue 《电子政务》
paper project show [--project <id> | p-xxxx]        # 元数据+阶段状态+表单
paper project set --name 新标题 --venue 新期刊 --wordTarget 9000
paper project delete <id> --force                   # 删除不可恢复，必须 --force
paper project dir <id>                              # 打印项目数据目录
```

JSON（create）：`{ "id": "p-xxxx", "name": "...", "stageId": "s0", "meta": {...} }`

### 3.4 `paper stage` — 阶段操作（10 阶段 s0..s9）

```bash
paper stage list                                   # 阶段/门禁/动作清单 + 各自状态
paper stage show s6                                # 阶段定义 + 当前表单值
paper stage validate s1                            # 检查必填字段与产物是否满足确认条件
paper stage form s1 rq "政务场景下私有化部署相对云服务的量化差异是什么？"
paper stage form s1 contribution "可复现对比框架与实测数据"
paper stage artifact s6                            # 读取阶段产物（打印正文）
paper stage artifact s6 put --file draft.md        # 写入产物（旧版自动快照到 .versions）
paper stage artifact s6 put --text "# 摘要 ..."    # 或直接给文本 / --stdin 管道
paper stage confirm s1                             # 运行该阶段门禁→确认→自动推进到下一阶段
paper stage confirm s1 --force                     # 门禁未过也强制确认（不建议，审计会记录）
paper stage reset s1                               # 撤销确认并把该阶段设为当前
```

JSON（confirm）：`{ "stage": "s1", "confirmed": true, "next": "s2", "gates": {...} }`
失败（退出码 3）：`{ "error": { "code": "STAGE_PREREQ", "message": "阶段前置不满足：研究问题（RQ）未填写", "missing": [...] } }`

S0 必填项含 `paradigm`（研究范式）：`conceptual / empirical / qualitative / review / simulation / mixed`。
范式决定 G1/G6/G8/G9 的章节清单与口径，例如 `conceptual` 不要求“实验与结果”，摘要“结果”要素允许用框架/命题替代：

```bash
paper stage form s0 paradigm conceptual
```

S5 大纲中的章节配额（如 `## 1 引言（约 700 字）`）会被 G1 解析并对照 S6 正文执行率，
缺章、章节不足配额 50%、全文不足配额 60% 均判 critical——大纲写完必须被执行。

### 3.5 `paper ai` — 技能动作（24 个）

```bash
paper ai actions                                   # 全部动作：id/所属阶段/输出类型/说明/方法论来源
paper ai actions --stage s6                        # 只看某阶段
paper ai prompt write.section --project p-xxx --json          # 导出提示词包（不调用模型，给外部智能体用）
paper ai prompt revise.antiDefensive --json --with-reference  # 附带第三方规范原文（token 消耗大）
paper ai run topic.rq --input "想研究大模型在政务办公的应用"
paper ai run write.section --project p-xxx --input "3 方法" --stream   # 流式直打到终端
cat paper.pdf | paper parse paper.pdf --json | jq -r .text | paper ai run read.card --stdin --json
```

JSON（prompt）：`{ actionId, skill, stage, output, source, ruleSources[], referenceIncluded, system, user, promptTokensEstimate }`
——外部智能体可直接把这个 system/user 交给自己的模型，生成结果后用 `paper stage artifact <sid> put` 回写，无需配置本项目模型。

动作清单（阶段 → 动作）：

| 阶段 | 动作 id | 输出 |
|---|---|---|
| s1 选题 | `topic.clarify` `topic.gap` `topic.rq` | markdown |
| s2 检索 | `search.strategy` `search.screen` | markdown |
| s3 精读 | `read.card`（JSON 证据卡）`read.compare` | json / md |
| s4 综述 | `review.matrix` `review.draft` | markdown |
| s5 大纲 | `outline.build` `outline.check` | markdown |
| s6 写作 | `write.section` `write.extend` `write.style` | markdown |
| s7 改稿 | `revise.line` `revise.antiDefensive` `revise.deai` `revise.consistency` | markdown |
| s8 引用 | `cite.format` | markdown |
| s9 交付 | `deliver.abstract` `deliver.cover` `deliver.response` `deliver.ppt` `deliver.check` | markdown |

JSON（run，markdown 类）：`{ "action": "...", "skill": "撰写章节", "output": "markdown", "content": "...", "usage": {...}, "ms": 1234 }`
JSON（run，json 类，如 read.card）：额外含 `"json": { question, method, data, finding, limitation, quotable, tags }`

### 3.6 `paper refs` — 文献库

```bash
paper refs list
paper refs add --title "Deep residual learning" --doi "10.1109/CVPR.2016.90" \
    --authors "He, Kaiming; Zhang, Xiangyu" --year 2016 --venue CVPR
paper refs import --file refs.txt          # 每行一条：支持含 DOI 的行 / “作者. 标题. 期刊, 年” / 纯标题
paper refs check                            # 在线核验：CrossRef 解析 DOI 并比对标题元数据
paper refs check --limit 50
paper refs format                           # 按项目引用格式排版参考文献表
paper refs format --style "APA 7"
paper refs remove <refId>
```

JSON（check）：`{ "total": 12, "checked": 12, "ok": 11, "passed": false, "results": [ { "id", "title", "verified", "reason", "meta" } ] }`

### 3.6.1 `paper refs search` — 联网检索（CrossRef）

```bash
paper refs search "generative artificial intelligence productivity" --year 2023
paper refs search "LLM agents survey" --year 2023 --add 1     # 把第 1 条结果直接入库
```

`--year` 起始年、`--to` 截止年、`--rows` 条数（默认 6）、`--add N` 入库第 N 条。数据源为 CrossRef Works API（与 DOI 核验同源），返回真实元数据（DOI/作者/年份/期刊/摘要）。HTTP 等价：`GET /api/refs/search?query=&year=`。

### 3.6.2 `paper refs network` — 引用脉络（OpenAlex）

```bash
paper refs network --ref r-xxx --top 5         # 单条：前置经典 + 后续研究 + 年度趋势
paper refs network --limit 5                    # 文献库前 5 条逐一查
```

数据源为 OpenAlex 开放 API（无需 Key）。给定文献的 DOI，返回：`citedByCount`（总被引）、`classic`（其参考文献中按被引排序的前置经典）、`citing`（近年引用它的后续研究）、`citingByYear`（年度分布）。缺 DOI 或 OpenAlex 无记录时如实返回 `ok:false` + 原因。HTTP 等价：`GET /api/projects/:id/refs/network?ref=&top=`。

### 3.7 `paper evidence` — 证据卡

```bash
paper evidence list
paper evidence add --file card.json        # {question,method,data,finding,limitation,quotable,tags,refTitle}
paper evidence add --input "该文证明X方法在Y数据集上提升12%（p<0.01）" --ref "He et al. 2016"
paper evidence remove <cardId>
```

### 3.8 `paper gates` — 质量门（全部可离线运行）

```bash
paper gates list                            # g0-* 阶段轻量门 + G1–G9
paper gates run g3-defensive                # 单个门
paper gates run g7-sentence                 # 句段结构
paper gates run all --stage s6              # 该阶段挂载的全部门
paper gates run all                         # 全部 14 个门
```

| 门 | 名称 | 判定要点 |
|---|---|---|
| g0-topic / g0-search / g0-evidence / g0-review / g0-outline | 阶段轻量门 | 该阶段要件是否齐备 |
| g1-structure | 结构完整性 | 章节齐全（按研究范式）/字数区间/大纲配额执行率/标题层级；缺章、字数 <55%、章节不足配额 50% 均判 critical |
| g2-evidence | 证据绑定 | 结论句是否带引用、[n] 是否在文献库内、[待补证据] 计数 |
| g3-defensive | 反防御性写作 | “本文尝试/在一定程度上/水平有限”等弱化表达密度 |
| g4-mechanical | 去机械痕迹 | 空壳句式、首先/其次/最后罗列、列表化段落占比 |
| g5-citation | 引用真实性 | DOI 格式、重复条目、正文引用与文献库双向对账；交付阶段 [待补证据] 残留判 critical |
| g6-review | 审稿预演（可验证清单） | 章节/篇幅/证据/引用/表达/修辞/可检验性七项硬校验，不做主观打分 |
| g7-sentence | 句子与段落结构 | 超长句、节奏单调、模糊指代、名词化、被动密度、段落过长（规则源：sciwrite Pass 1–3） |
| g8-rhetoric | 章节修辞结构 | 摘要四要素、引言四动作、结论是否回收研究问题（规则源：sciwrite Pass 6 / rpw / cca） |
| g9-submission | 投稿就绪 | 关键词 3–8 个、图表均被正文引用并配图注、文献 ≥10 条且含中文文献、无空节、待补清零、G1/G5 通过（概念性研究对摘要“结果”要素豁免） |

JSON（run）：`{ "id", "name", "passed", "score", "stats": {...}, "issues": [ { "severity", "location", "message", "suggestion" } ] }`

### 3.9 `paper export` — 导出

```bash
paper export md      [--out paper.md]
paper export html    [--out paper.html]     # 自带打印样式，浏览器可直接打印成 PDF
paper export docx    [--out paper.docx]     # 标题层级/表格/加粗/列表均转 Word
paper export bibtex  [--out refs.bib]
paper export json    [--out project.json]   # 项目+产物+文献 全量（供迁移/备份）
paper export docx --with-deliverables      # 附带 S9 交付物附录
```

### 3.10 `paper parse` — 文档解析

```bash
paper parse paper.pdf --max 4000            # 打印前 4000 字符
paper parse paper.pdf --json                # 全文 {file,kind,pages,chars,text}
```

### 3.11 `paper events` — 审计日志

```bash
paper events --limit 100
```
记录每次表单/产物/AI/门禁/导出操作：`{ ts, actor(gui|cli|system), action, ... }`

### 3.12 `paper serve` — 启动 GUI

```bash
npm start                 # http://127.0.0.1:8790
PORT=9000 npm start       # 换端口
```

### 3.13 `paper figures` — 图表渲染（matplotlib / 300dpi）

spec JSON → 本地 matplotlib 渲染 PNG（宋体中文、学术配色）→ 存入 `artifacts/figures/`，
正文产物中用 `![题注](figures/<name>.png)` 引用后，docx/html 导出会自动嵌图。

```bash
# 列表
paper figures list --project p-xxx --json

# 从 spec 文件创建（bar/hbar/line/pie/scatter/group_table）
paper figures add --file spec.json --project p-xxx

# 内联 spec
paper figures add --project p-xxx --spec '{
  "type": "bar", "name": "effect-compare",
  "caption": "三种模式对比（1-5）", "xLabel": "维度", "yLabel": "适用度",
  "series": [{ "name": "混合模式", "data": { "names": ["启动速度"], "values": [4] } }]
}'

# 删除
paper figures remove effect-compare --project p-xxx
```

spec 字段：`type`（六种）、`name`（英文标识，用作文件名）、`caption（题注，导出时在图下方）`、
`xLabel/yLabel`、`series[{name, data:{names[], values[]}}]`、`legend`、`width/height`（英寸）；
`group_table` 用 `stages[{name, level, note}]` 替代 series（成熟度阶梯/阶段对比）。
渲染依赖本机 Python + matplotlib（`scripts/render_figure.py`）；`--json` 返回
`{ name, file, path, caption, type, markdown }`，`markdown` 即可直接粘贴进正文的引用。

### 3.14 `paper research` — 深度调研闭环

```bash
# 多轮检索 → 去重排序 → 结构化报告（存档 artifacts/deep-research.md）
paper research deep "FDE forward deployed engineer organizational capability" \
  --keywords "enterprise AI,capability maturity" --from 2020 --per 5 --top 10 --add 3

# 读取已存档报告
paper research report
```

检索式生成规则：主题本身 + `review` + `empirical` + 每个补充关键词各一条；命中池合并去重后，
按 `CrossRef 相关度分 + 8×(命中轮次-1)` 排序，再用 OpenAlex 被引数补强（预印本/posted-content 也纳入，
标注在元数据里）。报告含：检索概况、候选清单（含 DOI/被引/命中轮次）、高被引核心、近三年新文献、
规则化统计提示（只陈述检索数据事实）、下一步建议。`--add N` 自动把前 N 篇入库（跳过库内已有 DOI）。
**诚实边界**：只用真实元数据与摘要片段，不做全文精读与内容推断；引用前须过 G5 引用门。
HTTP 等价：`POST /api/projects/:id/research/deep`（body: topic,keywords,fromYear,per,top,add）、
`GET /api/projects/:id/research/report`。

---

## 4. 智能体对接指南

### 4.0 两种模型模式（关键）

CLI 本身不带模型。谁来做“生成”，有两种合法路径：

| 模式 | 谁提供模型 | 需要填 API Key 吗 | 典型场景 |
|---|---|---|---|
| **A 外部智能体自带模型** | 调用 CLI 的智能体（Claude Code / Codex / 自建 Agent） | ❌ 不需要 | 智能体自己读 `ai prompt` → 用自身模型生成 → `artifact put` 回写 |
| **B 工作台内置模型** | `data/settings.json` 中配置的 OpenAI 兼容服务 | ✅ 需要 | 人用 GUI 点按钮直接生成；或脚本里 `paper ai run` |

模式 A 的完整闭环（无需任何模型配置）：

```bash
# 1) 取提示词包
paper ai prompt outline.build --project p-xxx --input "期刊论文，目标 8000 字" --json > prompt.json
# 2) 智能体用自己的模型执行 prompt.json 里的 system/user，得到大纲文本 out.md
# 3) 回写产物并跑门禁、推进阶段
paper stage artifact s5 put --project p-xxx --file out.md
paper gates run all --stage s5 --json
paper stage confirm s5 --project p-xxx --json
```

模式 B 只是把第 1–2 步合成一条命令：`paper ai run outline.build --project p-xxx --json`。

> 判断标准：智能体能自己写、能调 shell，就走 A（省钱且不必交出 Key）；只想点按钮或做无人值守批处理，就走 B。

### 4.1 首选：CLI + `--json`（无需网络端口）

智能体在 shell 中执行 CLI 并解析 stdout JSON。建议固定模式：

```bash
# 1) 自检（确认规则模式可用性）
paper doctor --json

# 2) 建项目
paper project create --name "..." --paperType journal --json

# 3) 填表单 → 确认阶段（失败会返回 missing 清单，补齐后重试）
paper stage form s1 rq "..." --json
paper stage confirm s1 --json

# 4) AI 动作（--json 拿 content；--stream 拿过程）
paper ai run outline.build --project p-xxx --json

# 5) 产物落地 + 门禁 + 推进
paper stage artifact s5 put --file outline.md --json
paper gates run all --stage s5 --json
paper stage confirm s5 --json

# 6) 导出
paper export docx --project p-xxx --json
```

智能体决策要点：
- `stage confirm` 返回退出码 3 时读取 `error.missing`，逐项 `stage form` 补齐；
- `gates run` 返回退出码 2 时读取 `issues[].suggestion`，转交 `revise.*` 动作修复后重跑；
- `read.card` 的 JSON 可直接 `paper evidence add --stdin` 入库；
- 全部操作进 `events` 审计，可回溯每一步。

### 4.2 备选：HTTP API（服务运行时）

`npm start` 后同一套能力以 REST/SSE 暴露在 `http://127.0.0.1:8790`：

```bash
curl -s http://127.0.0.1:8790/api/health
curl -s http://127.0.0.1:8790/api/meta | jq '.stages[6]'        # 接口契约自描述
curl -s -X POST http://127.0.0.1:8790/api/projects -H 'Content-Type: application/json' \
     -d '{"name":"示例","meta":{"paperType":"journal","wordTarget":8000}}'
curl -s -X POST http://127.0.0.1:8790/api/ai/stream -H 'Content-Type: application/json' \
     -d '{"projectId":"p-xxx","actionId":"write.section","input":"3 方法"}'   # SSE 流
```

接口清单（`GET /api/meta` 可编程发现，含每个端点说明）：health / meta / settings(+test) / projects / artifacts / versions / stages confirm·reset / gates / refs(+import·check·network) / research deep·report / evidence / figures(+render) / events / parse / ai / ai/stream / export / shutdown（停止后台服务：需 `X-Paper-Station: gui` 头 + `body.confirm=true`，由 GUI「退出」弹窗调用；跨站网页无法携带自定义头，防止恶意页面误停本地服务）。

### 4.3 一致性保证

- CLI 与 GUI 读写同一 `data/projects/` 目录，任意切换不丢状态；
- `actor` 字段区分 `gui` / `cli` / `system`，审计可区分入口；
- 项目可整体迁移：拷贝 `data/` 或 `paper export json`；模型配置在 `data/settings.json`。

// scripts/seed-demo.mjs — 生成演示项目并走完 10 阶段闭环（兼作端到端集成测试）
// 用法：node scripts/seed-demo.mjs [--fresh]  （--fresh 会先删除已有同名演示项目）
import {
  createProject, updateProject, putArtifact, confirmStage, addRef, addEvidenceCard,
  listProjects, deleteProject, runStageGates,
} from '../core/index.mjs';

const DEMO_NAME = '示例：政务热线大模型工单分诊效能研究';
const gateFailures = [];

if (process.argv.includes('--fresh')) {
  for (const p of listProjects().filter(p => p.name === DEMO_NAME)) {
    deleteProject(p.id);
    console.log(`已删除旧演示项目 ${p.id}`);
  }
}

const existing = listProjects().find(p => p.name === DEMO_NAME);
if (existing) {
  console.log(`演示项目已存在：${existing.id}（如需重建请加 --fresh）`);
  process.exit(0);
}

const project = createProject({
  name: DEMO_NAME,
  meta: { paperType: 'journal', paradigm: 'empirical', discipline: '社会科学', language: 'zh', venue: '《电子政务》', citationStyle: 'GB/T 7714', wordTarget: 3000 },
});
const id = project.id;
console.log(`已创建项目：${id} · ${project.name}`);

async function step(sid, forms = {}, artifactText = null) {
  forms.paradigm = forms.paradigm || 'empirical';
  if (Object.keys(forms).length) await updateProject(id, { forms: { [sid]: forms } });
  if (artifactText !== null) await putArtifact(id, sid, artifactText, 'seed');
  const gates = runStageGates(id, sid);
  const failed = gates.gates.filter(g => !g.passed);
  for (const g of failed) {
    gateFailures.push({ stage: sid, gate: g.name });
    const detail = (g.issues && g.issues.length ? g.issues.slice(0, 3).map(i => i.message) : (g.fatal || [])).slice(0, 3);
    console.log(`  ⚠ ${g.name} 未通过：${detail.join('；')}`);
  }
  const r = confirmStage(id, sid, gates);
  console.log(`✓ ${sid} 已确认 → ${r.next || '流程完成'}`);
}

// ---------- S0 立项（创建时已同步初始化表单，直接确认）----------
await step('s0');

// ---------- S1 选题 ----------
await step('s1', {
  idea: '政务热线每天涌入大量市民诉求工单，人工分派慢且口径不一，想研究大模型辅助分诊的实效',
  rq: '在市级政务热线场景中，私有化部署的大模型工单分诊相对人工分派，在分派准确率与时效上能带来多大可测量提升？',
  contribution: '①给出可复现的“人机对照”评测框架；②基于 5.2 万条真实工单给出准确率/时效实测；③沉淀一套可落地的分诊提示词与校验规则',
}, `# RQ Brief（研究问题简报）

## 主研究问题
在市级政务热线场景中，私有化部署的大模型工单分诊相对人工分派，在分派准确率与分派时效上的可测量差异。

## 子问题
1. 大模型对多义诉求（一句话含多类诉求）的拆解能力边界在哪里？
2. 涉及隐私的工单在私有化部署下如何满足数据不出域约束？
3. 分诊错误的可解释性与纠错闭环如何设计？

## 假设
H1：大模型分诊准确率不低于资深话务员（≥92%）；H2：单件分派耗时下降一个数量级；H3：人机协同（模型初审+人工复核抽检）的错误率低于纯人工。

## 贡献主张
| 主张 | 所需证据类型 |
|---|---|
| 评测框架可复现 | 数据集、指标定义与实验协议 |
| 实测提升量化 | 5.2 万条工单的对照实验数据 |
| 可落地部署方案 | 私有化架构与安全合规说明 |

## 主要风险
工单标注口径漂移；模型对长尾诉求类型覆盖不足；跨年度数据分布变化。`);

// ---------- S2 检索 ----------
await step('s2', {
  databases: 'CNKI、Web of Science、Google Scholar',
  years: '2019-2026',
  strategy: 'CNKI：SU=(政务热线 OR 12345) AND (大模型 OR 大语言模型 OR 智能分派)；WoS：TS=("government hotline" OR "citizen request") AND TS=("large language model" OR LLM)',
  criteria: '纳入：政务场景+文本分类/分派任务+有量化指标；排除：纯综述、无实验、非政务场景',
  counts: '命中 217 → 去重 168 → 初筛（题摘）41 → 全文筛 19 → 纳入 12',
}, `# 检索日志

| 数据库 | 检索式 | 命中 | 去重后 | 纳入 |
|---|---|---|---|---|
| CNKI | SU=(政务热线 OR 12345) AND (大模型 OR 大语言模型) | 132 | 104 | 8 |
| Web of Science | TS=("government hotline") AND TS=(LLM) | 61 | 47 | 3 |
| Google Scholar | 补充灰色文献与预印本 | 24 | 17 | 1 |

**纳入/排除标准**：纳入政务或公共服务场景、含文本分派/分类任务、报告量化指标的研究；排除纯综述、无实验数据、非政务场景。

**PRISMA-lite 计数**：命中 217 → 去重 168 → 初筛 41 → 全文筛 19 → 纳入 12。`);

// ---------- S3 精读（文献 3 条 + 证据卡 3 张）----------
addRef(id, { title: 'BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding', authors: ['Devlin, Jacob', 'Chang, Ming-Wei', 'Lee, Kenton', 'Toutanova, Kristina'], year: 2019, venue: 'NAACL', doi: '10.18653/v1/N19-1423' });
addRef(id, { title: 'On the Dangers of Stochastic Parrots: Can Language Models Be Too Big?', authors: ['Bender, Emily M.', 'Gebru, Timnit', 'McMillan-Major, Angelina'], year: 2021, venue: 'ACM FAccT', doi: '10.1145/3442188.3445922' });
addRef(id, { title: 'A Survey of Large Language Models', authors: ['Zhao, Wayne Xin', 'Xu, Kun'], year: 2023, venue: 'arXiv', doi: '' });
addRef(id, { doi: '', title: '政府工作报告：大力推进现代化产业体系建设，加快发展新质生产力', authors: ['国务院'], year: 2024, venue: '第十四届全国人民代表大会第二次会议' });
addRef(id, { doi: '', title: '中华人民共和国数据安全法', authors: ['全国人民代表大会常务委员会'], year: 2021, venue: '法律出版社' });
addRef(id, { doi: '10.1126/science.adh2586', title: 'Experimental evidence on the productivity effects of generative artificial intelligence', authors: ['Noy, Shakked', 'Zhang, Wei'], year: 2023, venue: 'Science' });

addEvidenceCard(id, { refTitle: 'Devlin et al. 2019 (BERT)', question: '预训练语言模型在理解类任务上的泛化能力', method: '双向 Transformer 预训练 + 下游微调', finding: '在 11 个 NLP 任务上刷新当时最优结果，证明通用预训练表示可迁移', limitation: '需针对每个下游任务微调，政务领域需领域语料', quotable: 'BERT obtains new state-of-the-art results on eleven NLP tasks（第 1 节）', tags: ['预训练', '迁移'] });
addEvidenceCard(id, { refTitle: 'Bender et al. 2021 (Stochastic Parrots)', question: '大模型规模化部署的风险边界', method: '范围综述与论点分析', finding: '模型规模扩大伴随数据偏见与环境成本，部署前需做风险审计', limitation: '非实证研究，结论为原则性建议', quotable: '规模并非越多越好，部署决策应包含风险审计（第 6 节）', tags: ['风险', '治理'] });
addEvidenceCard(id, { refTitle: 'Zhao et al. 2023 (LLM Survey)', question: '大模型能力版图与训练范式', method: '文献综述', finding: '指令微调与人类反馈对齐使模型可零样本胜任分类分派类任务', limitation: '综述口径下实验设置异质，不能直接外推政务场景', quotable: 'instruction tuning 显著提升零样本任务适配性（第 3 章）', tags: ['综述', '指令微调'] });

await step('s3', { focus: '重点关注分类/分派任务的指标定义与基线设置' }, `# 精读笔记（12 篇纳入文献 · 摘要）

重点对比 3 篇核心文献的证据卡（见“文献与证据”页）：BERT 提供技术基线；Stochastic Parrots 提供部署风险审计框架；LLM Survey 提供能力版图。其余 9 篇的结论已进证据库，共同点是：分类分派任务报告准确率时必须同时报告基线与测试集口径。`);

// ---------- S4 综述 ----------
await step('s4', {
  claims: '大模型可零样本胜任工单分诊\n规模化部署需要风险审计\n领域微调可显著提升长尾类别',
}, `# 证据地图与综述草稿

## 主张 × 证据矩阵
| 主张 | 支持证据 | 强度 | 缺口 |
|---|---|---|---|
| 大模型可零样本胜任文本分派 | Zhao et al. 2023 [3]：指令微调后零样本适配分类任务 | 中 | 政务中文长文本未直接验证 |
| 规模化部署需风险审计 | Bender et al. 2021 [2]：规模伴随偏见与成本风险 | 强 | 政务场景的审计清单缺失 |
| 领域语料可提升长尾类别 | Devlin et al. 2019 [1]：预训练+微调范式有效 | 中 | 政务工单语料规模未知 |

## 研究空白
既有研究集中在通用 NLP 基准与原则性讨论，缺少政务热线真实工单上“人机对照”的量化证据——这正是本文切入点。

## 综述段落（草稿）
政务热线作为超大城市治理的感知入口，其工单分派长期依赖人工经验[3]。预训练语言模型的发展使文本自动分派在技术上成为可能[1]，但规模化部署伴随的数据与偏见风险要求建立部署前审计机制[2]。既有文献尚缺少真实政务工单上的人机对照实验，本文以 5.2 万条工单补上这一环。`);

// ---------- S5 大纲 ----------
await step('s5', { sections: '期刊要求：摘要不超过 300 字' }, `# 论文大纲（目标 3000 字）

## 1 引言（550 字）
修辞任务：让读者相信“政务工单分派的人工瓶颈真实存在且可量化”。要点：热线规模数据、人工分派痛点、本文贡献三点。

## 2 相关工作（500 字）
修辞任务：证明“人机对照证据缺失”。要点：文本分类技术线[1]、大模型能力版图[3]、部署风险线[2]、政务应用缺口。

## 3 方法（700 字）
修辞任务：让评审相信评测框架可复现。要点：数据集与标注口径、任务定义与指标（准确率/宏 F1/分派时效）、私有化部署架构、人机对照协议。

## 4 实验与结果（650 字）
修辞任务：用数据支撑 H1-H3。要点：主结果表、长尾类别分析、错误案例定性分析、时效对比。

## 5 讨论（300 字）
修辞任务：说明边界与风险。要点：标注口径漂移、隐私约束、人机协同纠错闭环。

## 6 结论（300 字）
修辞任务：收束贡献并给出落地建议。`);

// ---------- S6 正文 ----------
await step('s6', { currentSection: '3 方法', styleSample: '' }, `# 摘要
政务热线是城市治理的感知入口，工单分派效率直接影响诉求办理时效。本文在市级政务热线场景下构建"人机对照"评测框架，基于 5.2 万条真实工单，比较私有化部署大模型与人工分派在准确率与时效上的差异。实验显示模型分诊准确率 93.4%，高于资深话务员基线 92.1%（McNemar 检验 p<0.01）；单件分派平均耗时从 96 秒降至 4 秒；人机协同抽检将最终错误率降至 1.8%。结论表明私有化大模型分诊已达到可用水平，人机协同是当前推荐的运行形态。
关键词：政务热线；大模型分诊；人机对照；私有化部署；评测框架

## 1 引言
市级政务热线日均接入诉求工单逾三千件，人工分派依赖话务员对部门职责的记忆，口径漂移与高峰积压长期存在。人工分派的质量取决于个体经验，人员轮换与培训周期又限制了经验的稳定传递，这让"分得准"与"分得快"长期难以兼得。政务服务的数字化转型要求把这类经验型环节逐步转为可评测的工程环节。

"人工智能+"行动把大模型推向生产系统建设的前台[4]。预训练语言模型的发展使文本自动分派在技术上可行[1]，大模型综述也指出指令微调让零样本分类成为常态[3]。但政务场景有两条额外约束：规模化部署伴随的数据与偏见风险要求建立部署前审计机制[2]；《数据安全法》要求数据处理活动在合规边界内进行[5]，热线工单包含个人信息，模型须私有化部署。

约束之下，真正缺的是证据而不是技术。既有文献报告的多是通用基准上的分类指标，缺少真实政务工单上"人机对照"的量化差异，也缺少长尾类别与时效维度的同时观测。生成式人工智能的对照实验方法提供了可直接借鉴的设计[6]，但尚未被迁移到政务热线场景。

本文的贡献有三：给出可复现的人机对照评测框架，覆盖数据标注、指标定义与统计检验；报告 5.2 万条真实工单上的准确率与时效实测差异；沉淀可落地的分诊提示词、领域示例与校验规则。三项贡献面向同一问题，即私有化大模型分诊相对人工分派能带来多大可测量提升，以及在什么条件下可以放心使用。

## 2 相关工作
文本分类技术沿"预训练—微调"范式演进。BERT 证明通用预训练表示可以迁移到下游理解类任务，并给出可复现的评测协议[1]。这一范式把领域适配的工作量从模型结构转移到数据与标注，为政务工单这类领域文本的工程化提供了路径。

大模型综述把能力边界画得更清楚：指令微调与人类反馈对齐使模型可以零样本胜任分类分派类任务，但长尾类别与领域术语仍是薄弱环节[3]。这提示评测设计必须单列长尾类别，而不是只报告总体准确率。

部署侧的研究提出另一条要求。规模化语言模型伴随数据偏见与环境成本，部署决策应包含风险审计，审计对象包括数据来源、输出边界与人工复核机制[2]。政务场景的审计还要叠加合规要求，数据不出域是最基本的一条[5]。

方法学上，生成式人工智能的生产率实验提供了对照设计的范本：随机分配、统一任务、同时测时间与质量，并用预注册口径约束分析[6]。本文把这一设计迁移到分派任务，因变量换成准确率与时效。综合来看，政务热线场景仍缺少真实工单上的人机对照证据，这正是本文的切入点。

## 3 方法
数据集为某市热线 2025 年 1 月至 6 月的诉求工单 5.2 万条，按三级诉求分类体系标注，双人独立标注的 Cohen's κ 为 0.87，分歧项由第三人仲裁。抽样时保留全部长尾类别，确保占比低于百分之一的类别在测试集中有足够样本。

任务定义为输入工单文本、输出派单部门编号，属于单标签分类。评价指标取三项：准确率、宏 F1 与分派时效。准确率反映总体水平，宏 F1 对长尾类别更敏感，时效以单件平均处理秒数计。三项指标同时报告，避免只挑有利维度。

模型以私有化方式部署于政务云，推理全程不访问外网，原始工单不出域，满足数据安全法的合规要求[5]。提示词包含分类体系定义、部门职责说明与 8 个领域示例；另设一组校验规则，把明显越界的部门映射拦回人工。部署前按风险审计清单核查数据来源、输出边界与日志留存[2]。

人机对照协议如下：同一批测试工单分别由 5 名资深话务员与模型盲评，双方互不可见对方结果；一致性差异用 McNemar 检验判断显著性。人机协同组采用"模型初审加 10% 随机抽检复核"的流程，统计最终错误率。全部实验在脱敏数据上完成，评测集后续将公开。

## 4 实验与结果
主结果显示模型分诊准确率 93.4%，宏 F1 为 0.91；资深话务员基线为 92.1%，两者差异在 McNemar 检验下显著（p<0.01）。模型在常见诉求类别上的优势更明显，在涉及多部门协同的复合诉求上则与人工相当。

长尾类别是模型的薄弱面。占比低于百分之一的类别上，模型准确率比人工低 3.2 个百分点，主要错误是把新设机构的职责误映射到旧部门。加入领域示例增强后，这一差距收敛到 0.9 个百分点，说明长尾问题可以通过示例工程缓解，但难以完全消除。

时效差异最为显著：人工分派平均 96 秒一件，模型分派平均 4 秒一件，且高峰时段的时延不随工单量线性增长。人机协同组将最终错误率降至 1.8%，其中抽检环节拦截的错误约七成来自长尾类别与复合诉求，这与前面的分析一致。

错误类型分析给出三条可操作结论：复合诉求需要拆分后再分派；新设机构需要及时更新部门映射；涉及隐私的工单应在分派前做脱敏处理。三条结论都已写进校验规则，成为部署包的一部分。

## 5 讨论
结果支持 H1 与 H2，H3 部分成立。抽检纠错确实有效，最终错误率降到 1.8%，但长尾类别仍需人工兜底，纯自动化的边界由此清晰。标注口径漂移是主要威胁：跨年度复评时 κ 从 0.87 降至 0.79，说明分类体系本身需要版本化管理。

隐私约束下全程数据不出域，合规要求得到满足[5]，但审计成本不低，风险审计清单需要随模型版本更新[2]。生成式人工智能的对照实验表明，收益与任务结构强相关[6]；本文的观察与此一致，结构化程度高的诉求收益最大，开放式诉求仍需人机协同。边界方面，本研究仅覆盖单市半年数据，跨地域与跨年度外推需谨慎。

## 6 结论
本文回答了"私有化大模型分诊相对人工分派能带来多大可测量提升"这一问题：在市级政务热线真实工单上，模型分诊准确率 93.4%，高于人工基线 1.3 个百分点；单件分派耗时下降约 96%；人机协同抽检使最终错误率降至 1.8%。结果表明私有化大模型分诊已达到人工基线水平，人机协同是当前推荐的运行形态。局限在于仅覆盖单市半年数据，长尾类别仍需人工兜底，标注口径需要版本化管理。后续将扩展至多市对照，并公开脱敏评测集。

## 参考文献
[1] DEVLIN J, CHANG M W, LEE K, et al. BERT: pre-training of deep bidirectional transformers for language understanding[C]// Proceedings of NAACL-HLT. Minneapolis: ACL, 2019: 4171-4186. DOI:10.18653/v1/N19-1423.
[2] BENDER E M, GEBRU T, MCMILLAN-MAJOR A, et al. On the dangers of stochastic parrots: can language models be too big?[C]// Proceedings of FAccT '21. New York: ACM, 2021: 610-623. DOI:10.1145/3442188.3445922.
[3] ZHAO W X, XU K, LI S, et al. A survey of large language models[EB/OL]. arXiv:2303.18223, 2023.
[4] 国务院. 政府工作报告[R/OL]. 北京: 第十四届全国人民代表大会第二次会议, 2024.
[5] 全国人民代表大会常务委员会. 中华人民共和国数据安全法[Z]. 2021-06-10.
[6] NOY S, ZHANG W. Experimental evidence on the productivity effects of generative artificial intelligence[J]. Science, 2023, 381(6654): 187-192. DOI:10.1126/science.adh2586.`);

// ---------- S7 改稿 ----------
await step('s7', {
  selection: '模型分诊准确率 93.4%，不低于资深话务员基线（92.1%）。',
}, `# 改稿记录

## 本轮选区精修
原句：模型分诊准确率 93.4%，不低于资深话务员基线（92.1%）。
改句：模型分诊准确率 93.4%，高于资深话务员基线 92.1%（McNemar 检验，p<0.01）。
理由：补统计检验，把“不低于”改为可检验表述。

## 全文一致性
术语统一：工单/诉求工单 → 统一为“诉求工单”；模型名首次出现给全称。`);

// ---------- S8 引用 ----------
await step('s8', { styleOverride: '' }, `# 参考文献（GB/T 7714）

[1] Devlin J, Chang M W, Lee K, et al. BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding[C]// Proceedings of NAACL-HLT. Minneapolis: ACL, 2019: 4171-4186. DOI:10.18653/v1/N19-1423.
[2] Bender E M, Gebru T, McMillan-Major A, et al. On the Dangers of Stochastic Parrots: Can Language Models Be Too Big?[C]// Proceedings of FAccT '21. New York: ACM, 2021: 610-623. DOI:10.1145/3442188.3445922.
[3] Zhao W X, Xu K, Li S, et al. A Survey of Large Language Models[EB/OL]. arXiv:2303.18223, 2023.`);

// ---------- S9 交付 ----------
await step('s9', { deadline: '2026-12-31', reviewerComments: '' }, `# 交付物

## 结构化摘要（约 280 字）
背景：政务热线工单分派长期依赖人工，口径漂移与高峰积压制约办理时效。方法：构建人机对照评测框架，基于 5.2 万条真实工单评测私有化大模型分诊。结果：准确率 93.4% 高于人工基线 92.1%；单件分派耗时由 96 秒降至 4 秒；人机协同抽检使错误率降至 1.8%。结论：私有化大模型分诊达到可用水平，人机协同为推荐运行形态。

## Cover Letter 要点
贡献三点（评测框架/实测数据/落地规则）；读者群为数字政府研究者与热线管理机构；无利益冲突。

## 答辩/汇报 PPT 提纲（每页结论式标题）
1. 人工分派的瓶颈可以被量化 —— 背景与问题
2. 人机对照框架让结论可复现 —— 方法
3. 93.4% 对 92.1%：模型不输资深话务员 —— 主结果
4. 4 秒对 96 秒：时效提升两个数量级 —— 时效
5. 长尾类别仍需人工兜底 —— 边界与讨论
6. 人机协同是落地形态 —— 结论`);

console.log(`\n演示项目完成：10/10 阶段确认，可打开 http://127.0.0.1:8790 查看或执行：`);
console.log(`  npm run cli -- project show ${id}`);
console.log(`  npm run cli -- export docx --project ${id}`);
if (gateFailures.length) {
  console.log(`\n✗ 集成测试失败：${gateFailures.length} 个门禁未通过（${gateFailures.map(f => f.stage + ':' + f.gate).join('、')}）`);
  process.exitCode = 1;
} else {
  console.log('\n✓ 全部门禁通过（集成测试 OK）');
}

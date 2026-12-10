// core/skills.mjs — 技能注册表：10 个开源仓库的方法论蒸馏为可执行能力（提示词均为自研，不复制原文）
export const SOURCE_REPOS = {
  ars: { name: 'Academic Research Skills', repo: 'Imbad0202/academic-research-skills', license: 'CC BY-NC 4.0（仅借鉴方法论，不复制文本）' },
  nature: { name: 'nature-skills', repo: 'Yuan1z0825/nature-skills', license: 'Apache-2.0' },
  rpw: { name: 'Research Paper Writing Skills', repo: 'Master-cai/Research-Paper-Writing-Skills', license: 'MIT' },
  adw: { name: 'Anti-Defensive Writing', repo: 'Adkid-Zephyr/anti-defensive-writing-Skill', license: 'MIT' },
  cca: { name: 'Academic Skills for Claude Code & Codex', repo: 'zLanqing/codex-claude-academic-skills', license: 'MIT' },
  scholar: { name: 'claude-scholar', repo: 'Galaxy-Dawn/claude-scholar', license: 'MIT' },
  rws: { name: 'research-writing-skill 科研写作助手', repo: 'Norman-bury/research-writing-skill', license: 'MIT' },
  sciwrite: { name: 'sciwrite', repo: 'labarba/sciwrite', license: 'MIT' },
  aws: { name: 'Academic Writing Skills', repo: 'bahayonghang/academic-writing-skills', license: 'MIT' },
  dyz: { name: 'dyz-med-paper-skills', repo: 'duyunzhoudyz/dyz-med-paper-skills', license: 'MIT' },
};

const zh = true; // 输出语言跟随项目语言，默认中文

function baseRole(ctx) {
  const m = ctx.project.meta || {};
  return [
    `你是论文工作台的学术写作助手。当前项目：研究类型=${m.paperTypeLabel || m.paperType || '未定'}；学科=${m.discipline || '未定'}；写作语言=${m.language === 'en' ? '英文' : '中文'}；目标字数=${m.wordTarget || '未定'}。`,
    '铁律：1) 不得编造文献、DOI、数据、实验结果；2) 每个事实性主张必须携带证据来源或显式标注 [待补证据]；3) 不使用“本文尝试/在一定程度上/或许”等防御性弱化表达；4) 避免机械连接词与空壳句式。',
  ].join('\n');
}

function refsDigest(ctx, limit = 12) {
  const list = (ctx.refs || []).slice(0, limit);
  if (!list.length) return '（文献库为空，回答时不要虚构文献）';
  return list.map((r, i) => `${i + 1}. ${r.authors?.slice(0, 3).join(', ') || '佚名'} (${r.year || 'n.d.'}). ${r.title}. ${r.venue || ''}${r.doi ? ' doi:' + r.doi : ''}`).join('\n');
}

function evidenceDigest(ctx, limit = 10) {
  const cards = (ctx.evidence || []).slice(0, limit);
  if (!cards.length) return '（暂无证据卡）';
  return cards.map(c => `【${c.refTitle || c.refId}】问题:${c.question || '-'} | 方法:${c.method || '-'} | 结论:${c.finding || '-'} | 局限:${c.limitation || '-'}`).join('\n');
}

export const SKILLS = {
  // ---- S1 选题（方法论来源：claude-scholar / nature-skills proposal-writer）----
  'topic.clarify': {
    name: '选题诊断', stage: 's1', source: 'scholar', output: 'markdown',
    desc: '对初步想法做可行性、创新性与工作量三问诊断，指出最薄弱环节。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `对以下研究想法做选题诊断（可行性/创新性/工作量各 1-5 分并说明），指出最薄弱的一环与改进方向。想法：\n${ctx.input || ctx.forms?.idea || ''}`,
    }),
  },
  'topic.gap': {
    name: '空白点分析', stage: 's1', source: 'nature', output: 'markdown',
    desc: '结合文献库给出研究空白点候选与理由。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `基于以下文献清单，分析当前研究空白点（每条空白给出对应文献证据与可检验的后续问题）。文献库：\n${refsDigest(ctx)}\n\n研究想法：${ctx.input || ctx.forms?.idea || ''}`,
    }),
  },
  'topic.rq': {
    name: '生成 RQ Brief', stage: 's1', source: 'ars', output: 'markdown',
    desc: '输出研究问题简报：问题表述、子问题、假设、贡献主张、风险。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `输出 RQ Brief，包含：①主研究问题（可检验表述）②2-4 个子问题 ③对应假设 ④3 条贡献主张（每条注明所需证据类型）⑤主要风险。素材：\n${ctx.input || ctx.forms?.idea || ''}`,
    }),
  },

  // ---- S2 检索（nature-academic-search / ARS SR-Screener 思路）----
  'search.strategy': {
    name: '生成检索式', stage: 's2', source: 'nature', output: 'markdown',
    desc: '为指定数据库生成可复现检索式与同义扩展词表。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `为研究问题生成检索策略：①每个数据库一行可复现检索式 ②同义词/主题词扩展表 ③建议年份范围。研究问题：\n${ctx.forms?.rq || ctx.input || ''}\n数据库：${ctx.forms?.databases || 'CNKI、Web of Science'}`,
    }),
  },
  'search.screen': {
    name: '筛选标准建议', stage: 's2', source: 'ars', output: 'markdown',
    desc: '给出纳入/排除标准与 PRISMA-lite 计数口径建议。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `给出系统化的纳入/排除标准（分主题、方法、语言、年份、文献类型），并给出 PRISMA-lite 计数表模板（命中→去重→初筛→全文筛→纳入）。研究问题：${ctx.forms?.rq || ctx.input || ''}`,
    }),
  },

  // ---- S3 精读（nature-reader / nature-paper-xray 思路）----
  'read.card': {
    name: '生成证据卡', stage: 's3', source: 'nature', output: 'json',
    desc: '从文献全文/摘要抽取结构化证据卡（JSON，自动入库）。',
    build: (ctx) => ({
      system: baseRole(ctx) + '\n只输出一个 JSON 对象，不要输出其他文字。字段：{question, method, data, finding, limitation, quotable, tags:[]}',
      user: `从以下文献内容抽取证据卡。要求 finding 必须是文献明确陈述的结论（不得外推），quotable 给 1 条可直引句子并注明章节位置。\n文献内容：\n${(ctx.input || '').slice(0, 12000)}`,
    }),
  },
  'read.compare': {
    name: '多篇对比', stage: 's3', source: 'nature', output: 'markdown',
    desc: '按 WHY/HOW/WHAT 三栏对比证据库中的文献。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `按 WHY(动机)/HOW(方法)/WHAT(结论) 三栏对比以下证据卡，最后给出 3 条综合观察：\n${evidenceDigest(ctx, 20)}`,
    }),
  },

  // ---- S4 综述（ARS deep-research / nature-literature-pipeline 思路）----
  'review.matrix': {
    name: '证据地图矩阵', stage: 's4', source: 'ars', output: 'markdown',
    desc: '生成 主张×证据 矩阵表格与证据强度评级。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `把以下主张与证据整理为 Markdown 矩阵（每行一个主张，列：主张 | 支持证据(文献+结论) | 证据强度(强/中/弱/缺失) | 缺口说明)。主张清单：\n${ctx.forms?.claims || ctx.input || '（从证据卡归纳）'}\n\n证据卡：\n${evidenceDigest(ctx, 30)}`,
    }),
  },
  'review.draft': {
    name: '综述草稿', stage: 's4', source: 'nature', output: 'markdown',
    desc: '基于证据地图写综述段落（含引用编号）。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `写一段 600-900 字的文献综述草稿：按“研究脉络→方法演进→争议与空白→本文切入”组织；每句主张句尾标注引用编号 [n]（对应文献库顺序）。文献库：\n${refsDigest(ctx, 20)}\n\n证据卡：\n${evidenceDigest(ctx, 20)}`,
    }),
  },

  // ---- S5 大纲（rpw / rws 思路）----
  'outline.build': {
    name: '搭建大纲', stage: 's5', source: 'rpw', output: 'markdown',
    desc: '章节树 + 每节修辞任务 + 字数配额（合计=目标字数）。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `输出论文大纲（Markdown 二级标题列表）：每个章节给出 ①本节修辞任务（一句话：这节要让读者相信什么）②3-5 个段落级要点 ③字数配额（合计必须等于目标字数 ${ctx.project.meta?.wordTarget || 8000}）。研究类型章节要求：${ctx.sectionsHint || ''}。RQ：${ctx.forms?.rq || ''}`,
    }),
  },
  'outline.check': {
    name: '大纲自审', stage: 's5', source: 'rpw', output: 'markdown',
    desc: '对照研究问题检查大纲的论证链完整性。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `检查以下大纲：①每章是否服务于研究问题 ②章节间论证链是否闭合 ③配额是否合理。逐条给出问题与修改建议。大纲：\n${(ctx.artifact || ctx.input || '').slice(0, 6000)}`,
    }),
  },

  // ---- S6 写作（rpw / nature-writing / nature-polishing 思路）----
  'write.section': {
    name: '撰写章节', stage: 's6', source: 'rpw', output: 'markdown',
    desc: '按大纲写当前章节完整初稿。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `撰写「${ctx.forms?.currentSection || ctx.input || '指定章节'}」的完整初稿。要求：①按大纲要点组织段落 ②主张句携带 [n] 引用 ③方法与指标给出可测量表述。大纲：\n${(ctx.outline || '').slice(0, 4000)}\n\n已有正文（续写时保持连贯）：\n${(ctx.artifact || '').slice(-3000)}`,
    }),
  },
  'write.extend': {
    name: '续写正文', stage: 's6', source: 'rws', output: 'markdown',
    desc: '在已有正文末尾自然续写。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `续写以下正文（不要重复已有内容，直接从下一句接着写）：\n${(ctx.artifact || ctx.input || '').slice(-4000)}`,
    }),
  },
  'write.style': {
    name: '风格校准', stage: 's6', source: 'ars', output: 'markdown',
    desc: '按用户提供的旧文样例校准语言风格。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `学习以下风格样例的用词密度、句长与语气，然后按该风格改写正文（保持事实与引用不变）。风格样例：\n${(ctx.forms?.styleSample || '').slice(0, 2000)}\n\n待改正文：\n${(ctx.artifact || ctx.input || '').slice(0, 6000)}`,
    }),
  },

  // ---- S7 改稿（sciwrite / adw / aws 思路）----
  'revise.line': {
    name: '句子级精修', stage: 's7', source: 'sciwrite', output: 'markdown',
    desc: '砍冗余、主动语态、动词化、段落主题句（Writing in the Sciences 方法）。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `逐句精修以下文本：删冗余、改主动语态、用实义动词、每段首句立主题句。输出“修改后全文 + 修改说明表（原句|改句|理由）”。不删事实、数据、限定条件。文本：\n${(ctx.forms?.selection || ctx.input || '').slice(0, 8000)}`,
    }),
  },
  'revise.antiDefensive': {
    name: '反防御性重写', stage: 's7', source: 'adw', output: 'markdown',
    desc: '删除自我削弱表达与无信息免责句，让主张站得住。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `重写以下文本：删除“本文尝试/在一定程度上/或许/有待进一步验证/水平有限”等防御性弱化表达和无信息量免责句，把主张改为可以直接陈述的断言（证据不足处标注 [待补证据] 而非弱化措辞）。输出重写全文 + 删除项清单。文本：\n${(ctx.forms?.selection || ctx.input || '').slice(0, 8000)}`,
    }),
  },
  'revise.deai': {
    name: '去机械痕迹', stage: 's7', source: 'aws', output: 'markdown',
    desc: '消除套话、机械连接词、空壳句式、三段式罗列（只改语言自然度，不规避检测）。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `改写以下文本，消除机械痕迹：不用“首先/其次/最后/此外/值得注意的是/需要指出的是”，不用整齐三段式排比，不把段落改成项目符号堆砌，连接词服务于逻辑而非填充。事实、数据、引用、限定条件全部保留。输出改写全文。文本：\n${(ctx.forms?.selection || ctx.input || '').slice(0, 8000)}`,
    }),
  },
  'revise.consistency': {
    name: '术语一致性', stage: 's7', source: 'cca', output: 'markdown',
    desc: '全文术语/缩写/指标名一致性检查表。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `检查以下全文的术语一致性：同一概念是否有多种译名/缩写；指标定义是否前后一致；图表引用编号是否正确。输出问题表（位置|不一致项|建议统一写法）。全文：\n${(ctx.artifact || ctx.input || '').slice(0, 12000)}`,
    }),
  },

  // ---- S8 引用（nature-citation / nature-ref-verifier / ARS citation gate 思路）----
  'cite.format': {
    name: '参考文献格式化', stage: 's8', source: 'nature', output: 'markdown',
    desc: '把文献库按目标格式排版为参考文献表。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `把以下文献条目按 ${ctx.project.meta?.citationStyle || 'GB/T 7714'} 格式排版为参考文献表（缺失字段标 [缺:字段]，不得补造）。条目：\n${refsDigest(ctx, 200)}`,
    }),
  },

  // ---- S9 交付（nature-response / cca office / ARS reviewer 思路）----
  'deliver.abstract': {
    name: '摘要压缩', stage: 's9', source: 'nature', output: 'markdown',
    desc: '从正文压缩出结构化摘要（背景/方法/结果/结论）。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `从正文压缩 250-300 字结构化摘要（背景/方法/结果/结论各一句起步，结果须带数字）。正文：\n${(ctx.artifact || ctx.input || '').slice(0, 10000)}`,
    }),
  },
  'deliver.cover': {
    name: 'Cover Letter', stage: 's9', source: 'nature', output: 'markdown',
    desc: '给目标期刊的投稿信。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `写给 ${ctx.project.meta?.venue || '目标期刊'} 的 cover letter：贡献三点、适配期刊读者群的理由、无利益冲突声明。研究问题：${ctx.forms?.rq || ''}`,
    }),
  },
  'deliver.response': {
    name: '逐点审稿回复', stage: 's9', source: 'nature', output: 'markdown',
    desc: '对每条审稿意见生成“回应+修改位置+新文本”。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `对以下审稿意见逐条生成回复：每条含 ①对意见的回应（同意/部分同意/礼貌反驳+依据）②修改位置（章节+段落）③修改后文本。审稿意见：\n${(ctx.forms?.reviewerComments || ctx.input || '').slice(0, 10000)}`,
    }),
  },
  'deliver.ppt': {
    name: '答辩 PPT 提纲', stage: 's9', source: 'cca', output: 'markdown',
    desc: '每页一个结论式标题的答辩/汇报 PPT 提纲。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `生成答辩 PPT 提纲：每页给“结论式标题（陈述而非话题）+3 条要点 + 建议图表”。结构：背景与问题→相关工作→方法→实验结果→结论与展望。研究问题：${ctx.forms?.rq || ''}\n正文要点：\n${(ctx.artifact || '').slice(0, 6000)}`,
    }),
  },
  'deliver.check': {
    name: '投稿前自审', stage: 's9', source: 'aws', output: 'markdown',
    desc: '审稿人视角五维评分与致命问题清单。',
    build: (ctx) => ({
      system: baseRole(ctx),
      user: `以严苛审稿人视角评审以下论文：贡献/方法/证据/表达/可复现 五维各 1-5 分并说明扣分点，最后列 Top3 致命问题与修复建议。论文：\n${(ctx.artifact || ctx.input || '').slice(0, 15000)}`,
    }),
  },
};

export function skillsForStage(stageId) {
  return Object.entries(SKILLS).filter(([, s]) => s.stage === stageId).map(([id, s]) => ({ id, ...s }));
}

export function skillById(id) {
  return SKILLS[id] ? { id, ...SKILLS[id] } : null;
}

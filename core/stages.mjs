// core/stages.mjs — 10 阶段定义（GUI 表单、CLI 校验、门禁挂载均由此驱动）
export const PAPER_TYPES = {
  journal: { label: '期刊论文', sections: ['摘要', '引言', '相关工作', '方法', '实验与结果', '讨论', '结论', '参考文献'] },
  conference: { label: '会议论文', sections: ['摘要', '引言', '相关工作', '方法', '实验', '结论', '参考文献'] },
  thesis: { label: '学位论文', sections: ['摘要', 'Abstract', '绪论', '文献综述', '方法', '结果', '讨论', '结论', '参考文献', '致谢'] },
  course: { label: '课程论文', sections: ['摘要', '引言', '主体', '结论', '参考文献'] },
};

// 研究范式：决定必需章节与写作结构（比论文类型更细，概念性研究不应被要求“实验与结果”）
// 章节项支持字符串或 { any: [...] }（任一命中即可），用于同义章节名
export const PARADIGMS = {
  conceptual: {
    label: '概念性研究（理论建构）',
    sections: ['摘要', '引言', { any: ['理论基础', '文献综述', '相关工作'] }, { any: ['框架', '模型', '维度'] }, '讨论', '结论', '参考文献'],
    desc: '不要求实验/实证结果；必须有理论依据与自建框架，讨论中交代检验路径',
  },
  empirical: {
    label: '实证研究（定量/实验）',
    sections: ['摘要', '引言', '相关工作', { any: ['方法', '研究设计'] }, { any: ['实验', '结果'] }, '讨论', '结论', '参考文献'],
    desc: '必须有研究设计（样本、变量、程序）与结果（含数据）',
  },
  qualitative: {
    label: '定性研究（案例/访谈）',
    sections: ['摘要', '引言', { any: ['文献综述', '理论基础'] }, { any: ['方法', '研究设计'] }, { any: ['案例', '资料分析', '发现'] }, '讨论', '结论', '参考文献'],
    desc: '必须有案例或访谈资料分析过程与证据链',
  },
  review: {
    label: '综述研究',
    sections: ['摘要', '引言', { any: ['检索', '文献来源'] }, { any: ['分析', '主题'] }, '讨论', '结论', '参考文献'],
    desc: '必须有可复现的检索方法、纳入排除标准与主题分析',
  },
  simulation: {
    label: '仿真/建模研究',
    sections: ['摘要', '引言', '相关工作', { any: ['模型', '建模'] }, { any: ['实验', '仿真', '结果'] }, '讨论', '结论', '参考文献'],
    desc: '必须有模型设定、参数与仿真/求解结果',
  },
  mixed: {
    label: '混合方法研究',
    sections: ['摘要', '引言', '相关工作', { any: ['方法', '研究设计'] }, { any: ['结果', '发现'] }, '讨论', '结论', '参考文献'],
    desc: '定量与定性证据需分别交代并说明整合方式',
  },
};

// 按范式（优先）或论文类型返回必需章节；范式缺失时回退论文类型，保证老项目兼容
export function sectionsFor(meta = {}) {
  const p = PARADIGMS[meta.paradigm];
  if (p) return p.sections;
  return (PAPER_TYPES[meta.paperType] || PAPER_TYPES.journal).sections;
}
export function requiredSections(paperType, paradigm = null) {
  return sectionsFor({ paperType, paradigm });
}
function matchSection(spec, hs) {
  if (typeof spec === 'string') return hs.some(h => h.includes(spec) || spec.includes(h));
  return (spec.any || []).some(s => hs.some(h => h.includes(s) || s.includes(h)));
}
export function missingSections(meta, headings) {
  const hs = headings.map(h => String(h || ''));
  return sectionsFor(meta).filter(spec => !matchSection(spec, hs)).map(spec => (typeof spec === 'string' ? spec : spec.any.join('/')));
}

export const DISCIPLINES = ['工学·计算机', '工学·其他', '医学·临床', '医学·基础', '社会科学', '法学', '人文', '经济管理', '交叉学科'];
export const CITATION_STYLES = ['GB/T 7714', 'APA 7', 'IEEE', '自定义'];

const F = (key, label, type = 'text', options = {}) => ({ key, label, type, options });

export const STAGES = [
  {
    id: 's0', num: 0, name: '立项与约束', phase: '准备',
    desc: '确定研究类型、研究范式、学科、目标期刊/学位要求、字数与引用格式，锁定全流程约束。',
    artifact: null,
    fields: [
      F('paperType', '研究类型', 'select', { options: Object.entries(PAPER_TYPES).map(([v, o]) => ({ value: v, label: o.label })) }),
      F('paradigm', '研究范式（决定章节结构与门禁口径）', 'select', { options: Object.entries(PARADIGMS).map(([v, o]) => ({ value: v, label: o.label })) }),
      F('discipline', '学科', 'select', { options: DISCIPLINES.map(v => ({ value: v, label: v })) }),
      F('language', '写作语言', 'select', { options: [{ value: 'zh', label: '中文' }, { value: 'en', label: '英文' }] }),
      F('venue', '目标期刊 / 学校', 'text'),
      F('citationStyle', '引用格式', 'select', { options: CITATION_STYLES.map(v => ({ value: v, label: v })) }),
      F('wordTarget', '目标字数', 'number', { min: 1000, max: 120000, step: 500, placeholder: '如 8000' }),
      F('notes', '模板与其他约束', 'textarea'),
    ],
    required: ['paperType', 'paradigm', 'discipline', 'language', 'citationStyle', 'wordTarget'],
    gates: [], actions: [],
  },
  {
    id: 's1', num: 1, name: '选题与研究问题', phase: '准备',
    desc: '把模糊想法收敛成可检验的研究问题、空白点与贡献主张。',
    artifact: 's1-rq-brief.md',
    fields: [
      F('idea', '初步想法（随意描述）', 'textarea', { placeholder: '把你脑中的想法原样写下来，AI 会帮你收敛' }),
      F('rq', '研究问题（可检验表述）', 'textarea'),
      F('contribution', '贡献点', 'textarea'),
    ],
    required: ['idea'],
    gates: ['g0-topic'],
    actions: ['topic.clarify', 'topic.gap', 'topic.rq'],
  },
  {
    id: 's2', num: 2, name: '文献检索与筛选', phase: '研究',
    desc: '生成可复现的检索式、数据库组合与纳入排除标准，并记录检索计数。',
    artifact: 's2-search-log.md',
    fields: [
      F('databases', '数据库', 'text', { placeholder: '如 Web of Science、CNKI、PubMed' }),
      F('years', '年份范围', 'text', { placeholder: '如 2019-2026' }),
      F('strategy', '检索式', 'textarea'),
      F('criteria', '纳入/排除标准', 'textarea'),
      F('counts', '检索计数', 'text', { placeholder: '如 命中 326 → 去重 214 → 纳入 32' }),
    ],
    required: ['databases'],
    gates: ['g0-search'],
    actions: ['search.strategy', 'search.screen'],
  },
  {
    id: 's3', num: 3, name: '精读与证据卡', phase: '研究',
    desc: '逐篇生成结构化证据卡：问题/方法/数据/结论/局限/可引用句。',
    artifact: 's3-reading-notes.md',
    fields: [F('focus', '精读侧重点', 'text', { placeholder: '如 重点关注方法与指标定义' })],
    required: [],
    gates: ['g0-evidence'],
    actions: ['read.card', 'read.compare'],
  },
  {
    id: 's4', num: 4, name: '证据地图与综述', phase: '研究',
    desc: '把证据卡整理为主张→证据矩阵与空白分析，产出综述草稿。',
    artifact: 's4-review.md',
    fields: [F('claims', '拟主张清单（每行一条）', 'textarea')],
    required: [],
    gates: ['g0-review'],
    actions: ['review.matrix', 'review.draft'],
  },
  {
    id: 's5', num: 5, name: '大纲与论证结构', phase: '写作',
    desc: '章节树、每节修辞任务（rhetorical moves）与字数配额。',
    artifact: 's5-outline.md',
    fields: [F('sections', '章节要求补充', 'textarea', { placeholder: '导师/期刊的特殊章节要求' })],
    required: [],
    gates: ['g0-outline'],
    actions: ['outline.build', 'outline.check'],
  },
  {
    id: 's6', num: 6, name: '分章写作', phase: '写作',
    desc: '按大纲逐章生成与续写，带风格校准；每章合并到正文产物。',
    artifact: 's6-draft.md',
    fields: [
      F('currentSection', '当前写作章节', 'text', { placeholder: '如 3 方法' }),
      F('styleSample', '风格样例（粘贴你自己的旧文段落）', 'textarea'),
    ],
    required: ['currentSection'],
    gates: ['g1-structure', 'g2-evidence', 'g3-defensive', 'g4-mechanical', 'g7-sentence', 'g8-rhetoric'],
    actions: ['write.section', 'write.extend', 'write.style'],
  },
  {
    id: 's7', num: 7, name: '改稿与一致性', phase: '写作',
    desc: '选区句子级精修、反防御性重写、去机械痕迹、术语一致性。',
    artifact: 's7-revision.md',
    fields: [F('selection', '待改文本', 'textarea', { placeholder: '粘贴需要精修/重写的段落' })],
    required: ['selection'],
    gates: ['g3-defensive', 'g4-mechanical', 'g7-sentence'],
    actions: ['revise.line', 'revise.antiDefensive', 'revise.deai', 'revise.consistency'],
  },
  {
    id: 's8', num: 8, name: '引用核验与格式化', phase: '成稿',
    desc: '正文引用与文献表双向对账、DOI 核验、按格式规范排版参考文献。',
    artifact: 's8-references.md',
    fields: [F('styleOverride', '格式覆盖', 'text', { placeholder: '留空则沿用立项选择' })],
    required: [],
    gates: ['g5-citation'],
    actions: ['cite.format'],
  },
  {
    id: 's9', num: 9, name: '交付与投稿', phase: '成稿',
    desc: '摘要压缩、cover letter、逐点审稿回复、答辩 PPT 提纲与多格式导出。',
    artifact: 's9-deliverables.md',
    fields: [
      F('deadline', '截稿时间', 'text'),
      F('reviewerComments', '审稿意见原文', 'textarea'),
    ],
    required: [],
    gates: ['g6-review', 'g8-rhetoric', 'g9-submission'],
    actions: ['deliver.abstract', 'deliver.cover', 'deliver.response', 'deliver.ppt', 'deliver.check'],
  },
];

export function stageById(id) {
  return STAGES.find(s => s.id === id);
}

// 各阶段人工确认前的自查清单（随 /api/meta 下发，GUI 在确认区展示；门禁管机器可查的，清单管机器查不到的）
export const STAGE_CHECKS = {
  s0: ['研究范式与论文类型匹配（概念性研究不应选实证范式）', '目标字数与目标期刊/学位要求一致', '引用格式与投稿要求一致'],
  s1: ['RQ 可检验：含研究对象、场景与要回答的问题', '贡献点能用一句话说清（框架/命题/方法）', '已确认这是现有文献的空白而非重复'],
  s2: ['检索式可复现（数据库+字段+时间窗）', '纳入/排除标准明确，记录命中与去重数', '预印本/中文文献是否纳入已明确'],
  s3: ['每篇核心文献都有证据卡（建议 ≥3 张）', '证据卡结论是文献明确陈述，未外推', '记录了方法、样本与局限'],
  s4: ['证据矩阵每行都有支持强度与缺口', '综述段落逐句可回溯到证据卡', '明确哪些主张证据不足'],
  s5: ['章节结构覆盖门禁要求（按研究范式）', '每章有字数配额且合计约等于目标字数', '每章有修辞任务（该章要完成什么论证动作）'],
  s6: ['逐章对照大纲配额，无近乎空节', '每张图/表都在正文被引用并配图注', '无 [待补证据] 残留', '字数达到目标 80% 以上'],
  s7: ['超长句已拆分，段落一段一信息', '术语与缩写前后一致', '防御性表达与空壳句式已清除'],
  s8: ['正文引用编号与文献表双向对账', '关键文献 DOI 已核验（失败条目已人工核对）', '[待补证据] 清零', '参考文献含近三年与中文文献'],
  s9: ['关键词 3–8 个', '摘要含背景/方法/结果/结论（概念性研究结果可为框架要点）', 'G9 投稿就绪门通过后再导出'],
};
for (const s of STAGES) s.checks = STAGE_CHECKS[s.id] || [];


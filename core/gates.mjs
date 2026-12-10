// core/gates.mjs — 质量门规则引擎（G1–G6 + 各阶段轻量门，全部可离线运行）
import { getProject, getArtifact, getRefs, getEvidence, effectiveMeta } from './store.mjs';
import { PAPER_TYPES, sectionsFor, missingSections } from './stages.mjs';

// ---------- 文本工具 ----------
export function plainText(md = '') {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/[#>*_`|-]+/g, ' ');
}
export function wordCount(md = '') {
  const t = plainText(md);
  const cjk = (t.match(/[\u4e00-\u9fff]/g) || []).length;
  const latin = (t.match(/[A-Za-z0-9]+(?:[-'][A-Za-z0-9]+)*/g) || []).length;
  return cjk + latin;
}
function splitSentences(text) {
  return plainText(text).split(/[。！？!?；;\n]+/).map(s => s.trim()).filter(s => s.length > 8);
}
// 正文（去掉参考文献节）——字数与篇幅判断不能把文献表算进去
function bodyOf(md = '') {
  return String(md).split(/\n#{1,6}\s*(?:参考文献|references|bibliography)[^\n]*\n/i)[0];
}
function headings(md = '') {
  return md.split('\n').filter(l => /^#{1,6}\s/.test(l)).map(l => ({
    level: (l.match(/^#+/) || ['#'])[0].length,
    text: l.replace(/^#+\s*/, '').trim(),
  }));
}
function citationsIn(md = '') {
  const nums = [...md.matchAll(/\[(\d{1,3})(?:[,，\-–]\s*\d{1,3})*\]/g)].flatMap(m => m[0].match(/\d{1,3}/g) || []);
  const years = [...md.matchAll(/[（(]((?:[^()（）]{1,40},\s*)?\d{4})[)）]/g)].map(m => m[1]);
  return { nums: [...new Set(nums.map(Number))], years };
}

const DEFENSIVE_CRITICAL = ['本文尝试', '笔者尝试', '本文试图初步', '由于笔者水平有限', '由于作者水平有限', '还请批评指正', '不足之处在所难免', '或许在一定程度上', '可能在一定程度上', '在一定程度上可以说', '遗憾的是', '存在严重不足', '仅能', '仅达到'];
const DEFENSIVE_WARN = ['有待进一步', '有待后续', '尝试性地', '不成熟的地方', '抛砖引玉', '效果有限', '仍明显落后', '本文弱于', '性能下降', '未能超过', '存在一定局限'];
const MECH_CRITICAL = ['值得注意的是', '需要指出的是', '必须强调的是', '重要的是', '众所周知', '总而言之', '发挥关键作用', '具有重要意义', '具有重要的理论意义'];
const MECH_WARN = ['首先', '其次', '最后', '此外', '另外', '接下来', '综上所述', '综上', '随着人工智能的', '在当今', '在当前背景下', '至关重要', '深入探讨', '赋能', '格局', '全方位', '深度融合', '保驾护航', '专家认为', '业内认为', '观察者指出'];
const VAGUE_ATTR = /(研究表明|研究显示|有学者指出|专家认为|业内认为)(?![^。；]{0,40}\[\d)/;

function scanPatterns(text, patterns) {
  const hits = [];
  for (const p of patterns) {
    let idx = text.indexOf(p);
    while (idx !== -1) {
      hits.push({ pattern: p, index: idx, context: text.slice(Math.max(0, idx - 20), idx + p.length + 20) });
      idx = text.indexOf(p, idx + p.length);
    }
  }
  return hits;
}

// ---------- 各质量门 ----------
function g1Structure(project) {
  const meta = effectiveMeta(project);
  const draft = getArtifact(project.id, 's6') || getArtifact(project.id, 's5') || '';
  const issues = [];
  const hs = headings(draft).map(h => h.text);
  // 必需章节缺失 = 硬伤（按研究范式判定，概念性研究不再被要求“实验与结果”）
  for (const sec of missingSections(meta, hs)) {
    issues.push({ severity: 'critical', location: '全文', message: `缺少章节：${sec}`, suggestion: `在正文补充「${sec}」章节（或在 S5 大纲中说明合并到哪一节）` });
  }
  const target = Number(meta.wordTarget) || 0;
  const wc = wordCount(bodyOf(draft));
  if (target > 0 && wc > 0) {
    const ratio = wc / target;
    if (ratio < 0.55) issues.push({ severity: 'critical', location: '全文', message: `字数 ${wc} 仅为目标 ${target} 的 ${(ratio * 100).toFixed(0)}%，不足以成稿`, suggestion: '按大纲逐章扩写至 80% 以上；确属短稿体裁再下调目标字数' });
    else if (ratio < 0.8) issues.push({ severity: 'warn', location: '全文', message: `字数 ${wc} 为目标 ${target} 的 ${(ratio * 100).toFixed(0)}%，偏短`, suggestion: '按大纲配额补齐偏短章节' });
    if (ratio > 1.5) issues.push({ severity: 'info', location: '全文', message: `字数 ${wc} 超出目标 ${target} 的 50%`, suggestion: 'S7 阶段做压缩改稿' });
  }
  // 大纲执行率：大纲给了章节配额就必须对照正文（B2）
  for (const it of outlineExecution(project)) {
    issues.push({ severity: it.severity, location: it.title, message: it.message, suggestion: it.suggestion });
  }
  let prev = 0;
  for (const h of headings(draft)) {
    if (prev && h.level > prev + 1) issues.push({ severity: 'info', location: h.text, message: `标题层级跳跃：H${prev} → H${h.level}`, suggestion: '层级逐级递减，不要跳级' });
    prev = h.level;
  }
  const critical = issues.filter(i => i.severity === 'critical').length;
  const warn = issues.filter(i => i.severity === 'warn').length;
  return { id: 'g1-structure', name: 'G1 结构完整性', passed: critical === 0, score: Math.max(1, 5 - critical * 1.5 - warn * 0.5), stats: { words: wc, target, headings: hs.length, paradigm: meta.paradigm || '(按论文类型)' }, issues };
}

// 解析 S5 大纲的章节与字数配额，对照 S6 正文的实际字数（大纲写完必须被执行）
function outlineExecution(project) {
  const outline = getArtifact(project.id, 's5') || '';
  const draft = getArtifact(project.id, 's6') || '';
  if (!outline.trim() || !draft.trim()) return [];
  const items = [];
  const lines = outline.split('\n');
  const quotas = [];
  for (const line of lines) {
    const m = line.match(/^##(?!\#)\s*(?:\d+[.、]?\s*)?(.+?)(?:（\s*(?:约)?\s*(\d+)\s*字\s*）|\s*[(（]\s*约?\s*(\d+)\s*字\s*[)）])\s*$/);
    if (m) quotas.push({ title: m[1].trim(), quota: Number(m[2] || m[3]) });
  }
  if (!quotas.length) return [];
  const draftSections = sectionBlocks(draft);
  let totalQuota = 0, totalActual = 0;
  for (const q of quotas) {
    if (!q.quota) continue;
    totalQuota += q.quota;
    const norm = s => s.replace(/[\s\d.、]/g, '');
    const hit = draftSections.find(s => norm(s.title).includes(norm(q.title).slice(0, Math.min(6, norm(q.title).length))) || norm(q.title).includes(norm(s.title).slice(0, 6)));
    if (!hit) { items.push({ severity: 'critical', title: q.title, message: `大纲章节「${q.title}」在正文中不存在`, suggestion: '补写该章，或修订大纲并重新确认 S5' }); continue; }
    totalActual += hit.cjk;
    const ratio = hit.cjk / q.quota;
    if (ratio < 0.5) items.push({ severity: 'critical', title: q.title, message: `「${q.title}」仅 ${hit.cjk} 字，为配额 ${q.quota} 字的 ${(ratio * 100).toFixed(0)}%`, suggestion: '按大纲要点展开：每个要点至少一段证据化论述' });
    else if (ratio < 0.75) items.push({ severity: 'warn', title: q.title, message: `「${q.title}」${hit.cjk} 字，达配额 ${(ratio * 100).toFixed(0)}%`, suggestion: '补足该章缺失的论证环节' });
  }
  if (totalQuota > 0) {
    const ratio = totalActual / totalQuota;
    if (ratio < 0.6) items.push({ severity: 'critical', title: '大纲总量', message: `全文按大纲配额完成 ${(ratio * 100).toFixed(0)}%（${totalActual}/${totalQuota} 字）`, suggestion: '先补齐未成形的章节，再谈语言打磨' });
  }
  return items;
}

function sectionBlocks(md) {
  const lines = String(md).split('\n');
  const out = [];
  let cur = null;
  for (const line of lines) {
    // 只按二级标题（## ）切分章节；### 及以下视为章节内小节，字数计入所属章
    const h = line.match(/^##(?!\#)\s*(.+)$/);
    if (h) {
      if (cur) out.push(cur);
      cur = { title: h[1].replace(/^\d+[.、]?\s*/, '').trim(), lines: [] };
    } else if (cur) cur.lines.push(line);
  }
  if (cur) out.push(cur);
  return out.map(s => ({ title: s.title, cjk: (s.lines.join('\n').match(/[\u4e00-\u9fff]/g) || []).length }));
}

function g2Evidence(project) {
  const draft = getArtifact(project.id, 's6') || getArtifact(project.id, 's4') || '';
  const refs = getRefs(project.id);
  const issues = [];
  const claimMarkers = /证明了|证明|表明|结果显示|显著|明显优于|提升了|降低了|指出|认为|发现|证实|定位为|归类为|outperform|significantly|improve|我们的方法|本文提出.*(优于|超过)/;
  const ownResult = /本文|我们|本研究|本实验|本组|实验结果|对照结果|结论(表明|显示|指出)|数据(表明|显示)|结果表明|实验显示|实验表明|结果显示|上述结果|这一结果/;
  // 结果型章节报告的是自有数据，其主张由数据与实验设计支撑，不要求外部引用
  const resultSectionText = plainText(['实验与结果', '结果', '实验', '研究发现', '分析与结果']
    .map(n => sectionText(draft, [n])).join('\n'));
  let claims = 0, unsourced = 0;
  for (const s of splitSentences(draft)) {
    if (!claimMarkers.test(s)) continue;
    claims++;
    if (ownResult.test(s)) continue; // 自有结果的陈述由实验数据支撑，不要求外部引用
    if (resultSectionText && resultSectionText.includes(s.slice(0, Math.min(24, s.length)))) continue;
    if (!/\[\d/.test(s) && !/\(\s*[A-Z][A-Za-z]+[^)]*\d{4}\s*\)/.test(s) && !/[（(][^（）()]{1,20}[,，]?\s*\d{4}[）)]/.test(s) && !s.includes('[待补证据]')) {
      unsourced++;
      if (unsourced <= 10) issues.push({ severity: 'warn', location: s.slice(0, 30) + '…', message: '结论性主张缺少引用', suggestion: '补 [n] 引用或标注 [待补证据]' });
    }
  }
  const { nums } = citationsIn(draft);
  for (const n of nums) {
    if (n > refs.length) issues.push({ severity: 'critical', location: `[${n}]`, message: `引用编号 ${n} 超出文献库数量（${refs.length}）`, suggestion: '先在文献库补齐该条文献' });
  }
  const todo = (draft.match(/\[待补证据\]/g) || []).length;
  if (todo > 0) issues.push({ severity: 'warn', location: '全文', message: `存在 ${todo} 处 [待补证据]`, suggestion: '在 S8 前全部补齐或删除该主张' });
  // 文献综述型章节：每个实质段落至少挂一处引用（概念性/综述论文的文献论述也要可回溯）
  const litSections = ['理论基础', '相关工作', '文献综述', '研究现状'];
  for (const sec of sectionBlocks(draft)) {
    if (!litSections.some(k => sec.title.includes(k))) continue;
    const body = sectionText(draft, [sec.title.slice(0, 6)]);
    const paras = body.split(/\n{2,}/).map(p => p.trim()).filter(p => p && !/^#{1,6}\s/.test(p));
    let shown = 0;
    for (const p of paras) {
      const cjk = (p.match(/[\u4e00-\u9fff]/g) || []).length;
      if (cjk < 120) continue;
      if (!/\[\d/.test(p)) {
        shown++;
        if (shown <= 4) issues.push({ severity: 'warn', location: sec.title, message: '文献论述段落未挂引用', suggestion: '补 [n]；若为作者判断，改写为明确的第一人称观察' });
      }
    }
  }
  const critical = issues.filter(i => i.severity === 'critical').length;
  return { id: 'g2-evidence', name: 'G2 证据绑定', passed: critical === 0 && (claims === 0 || unsourced / claims < 0.3), score: claims ? Math.max(1, Math.round(5 - 5 * (unsourced / claims) * 0.8)) : 3, stats: { claimSentences: claims, unsourced, refs: refs.length, pendingEvidence: todo }, issues };
}

function g3Defensive(project) {
  const text = plainText(getArtifact(project.id, 's6') || getArtifact(project.id, 's7') || project.forms?.s7?.selection || '');
  const issues = [];
  for (const h of scanPatterns(text, DEFENSIVE_CRITICAL)) {
    issues.push({ severity: 'critical', location: h.context.slice(0, 40), message: `防御性表达：${h.pattern}`, suggestion: '改为直接陈述；证据不足就写 [待补证据]，不要用弱化措辞' });
  }
  for (const h of scanPatterns(text, DEFENSIVE_WARN)) {
    issues.push({ severity: 'warn', location: h.context.slice(0, 40), message: `自我削弱表达：${h.pattern}`, suggestion: '评估是否可删除' });
  }
  const density = text.length ? (issues.length / (wordCount(text) / 1000)) : 0;
  const critical = issues.filter(i => i.severity === 'critical').length;
  return { id: 'g3-defensive', name: 'G3 反防御性写作', passed: critical === 0 && density < 3, score: Math.max(1, 5 - critical - (density > 3 ? 1 : 0)), stats: { critical, warn: issues.length - critical, densityPer1k: +density.toFixed(2) }, issues: issues.slice(0, 20) };
}

function g4Mechanical(project) {
  const draft = getArtifact(project.id, 's6') || getArtifact(project.id, 's7') || '';
  const issues = [];
  for (const h of scanPatterns(draft, MECH_CRITICAL)) {
    issues.push({ severity: 'critical', location: h.context.slice(0, 40), message: `空壳句式：${h.pattern}`, suggestion: '删除句式壳，直接陈述内容' });
  }
  const hasFirst = draft.includes('首先'), hasSecond = draft.includes('其次'), hasLast = /最后|最终/.test(draft);
  if (hasFirst && hasSecond && hasLast) issues.push({ severity: 'warn', location: '全文', message: '出现「首先/其次/最后」机械罗列结构', suggestion: '改用逻辑关系本身衔接（因果、对比、递进）' });
  for (const h of scanPatterns(draft, MECH_WARN)) {
    issues.push({ severity: 'info', location: h.context.slice(0, 40), message: `常见套话：${h.pattern}`, suggestion: '视语境精简' });
  }
  const paras = draft.split(/\n{2,}/).filter(p => p.trim());
  const bullets = paras.filter(p => /^\s*[-*+]\s|^\s*\d+\.\s/.test(p));
  if (paras.length > 4 && bullets.length / paras.length > 0.6) {
    issues.push({ severity: 'warn', location: '全文', message: `${(bullets.length / paras.length * 100).toFixed(0)}% 段落为项目符号列表`, suggestion: '正文段落优先使用连续段落，列表只用于真正并列项' });
  }
  const emdash = (draft.match(/——/g) || []).length;
  if (emdash > 3) issues.push({ severity: 'info', location: '全文', message: `破折号出现 ${emdash} 次`, suggestion: '学术正文少用破折号插入语' });
  const vague = draft.match(new RegExp(VAGUE_ATTR.source, 'g')) || [];
  if (vague.length) issues.push({ severity: 'warn', location: '全文', message: `模糊归因 ${vague.length} 处（如「${vague[0]}」）`, suggestion: '补具体引用 [n]，或删掉归因直接陈述', rule: 'scholar anti-ai' });
  const critical = issues.filter(i => i.severity === 'critical').length;
  return { id: 'g4-mechanical', name: 'G4 去机械痕迹', passed: critical === 0, score: Math.max(1, 5 - critical - Math.floor(issues.filter(i => i.severity === 'warn').length / 3)), stats: { critical, warn: issues.filter(i => i.severity === 'warn').length, bulletRatio: paras.length ? +(bullets.length / paras.length).toFixed(2) : 0 }, issues: issues.slice(0, 20) };
}

function g5Citation(project, opts = {}) {
  const refs = getRefs(project.id);
  const draft = getArtifact(project.id, 's6') || '';
  const { nums } = citationsIn(draft);
  const issues = [];
  const seen = new Set();
  for (const r of refs) {
    const key = (r.title || '').toLowerCase().replace(/\s+/g, '');
    if (key && seen.has(key)) issues.push({ severity: 'warn', location: r.title.slice(0, 40), message: '重复文献（标题相同）', suggestion: '合并为一条' });
    seen.add(key);
    if (!r.doi) issues.push({ severity: 'warn', location: (r.title || '无标题').slice(0, 40), message: '缺少 DOI，无法在线核验', suggestion: '补 DOI 或人工核对来源' });
    else if (!/^10\.\d{4,9}\/\S+$/.test(r.doi)) issues.push({ severity: 'critical', location: r.doi, message: `DOI 格式非法：${r.doi}`, suggestion: '核对 DOI（形如 10.xxxx/xxxx）' });
  }
  for (const n of nums) {
    if (n > refs.length) issues.push({ severity: 'critical', location: `[${n}]`, message: `正文引用 [${n}] 在文献库中不存在`, suggestion: '补齐文献或修正编号' });
  }
  const cited = new Set(nums);
  // 交付阶段的硬要求：[待补证据] 必须清零（不再只是 warning）
  const draftText = getArtifact(project.id, 's6') || '';
  const pending = (draftText.match(/\[待补证据\]/g) || []).length;
  if (pending > 0) issues.push({ severity: 'critical', location: '全文', message: `交付稿仍残留 ${pending} 处 [待补证据]`, suggestion: '补齐引用或删除该主张；这是可发表的下限' });
  const uncited = refs.filter((r, i) => !cited.has(i + 1));
  if (refs.length && uncited.length > refs.length * 0.5) {
    issues.push({ severity: 'info', location: '文献库', message: `${uncited.length}/${refs.length} 条文献从未被正文引用`, suggestion: '综述/引言中补引，或从库中剔除' });
  }
  const critical = issues.filter(i => i.severity === 'critical').length;
  const report = { id: 'g5-citation', name: 'G5 引用真实性', passed: critical === 0, score: Math.max(1, 5 - critical - Math.floor(issues.filter(i => i.severity === 'warn').length / 5)), stats: { refs: refs.length, cited: [...cited].filter(n => n <= refs.length).length, critical, doiMissing: refs.filter(r => !r.doi).length, onlineChecked: 0 }, issues: issues.slice(0, 20) };
  if (opts.online) report.note = '在线 DOI 核验请在“引用”页执行（会访问 api.crossref.org）';
  return report;
}

// G6 审稿预演：只做“可验证信号”的检查清单，不做主观维度打分（避免假阳性）
function g6Review(project) {
  const meta = effectiveMeta(project);
  const draft = getArtifact(project.id, 's6') || '';
  const g1 = g1Structure(project), g2 = g2Evidence(project), g3 = g3Defensive(project);
  const g4 = g4Mechanical(project), g5 = g5Citation(project), g7 = g7Sentence(project), g8 = g8Rhetoric(project);
  const wc = wordCount(bodyOf(draft));
  const target = Number(meta.wordTarget) || 0;
  const paradigm = meta.paradigm || '';

  const missing = g1.issues.filter(i => /^缺少章节/.test(i.message)).map(i => i.message);
  const claimOk = g2.stats.pendingEvidence === 0 && (g2.stats.claimSentences === 0 || g2.stats.unsourced / g2.stats.claimSentences < 0.3);
  const citeOk = !g5.issues.some(i => i.severity === 'critical');
  const exprOk = g3.passed && g4.passed && g7.passed;
  const rhetOk = g8.passed;

  // 可检验性：有命题就要给出检验/测量路径；概念性研究还要给出维度定义
  const disc = sectionText(draft, ['讨论', 'Discussion']) + sectionText(draft, ['结论', 'Conclusion']);
  const hasProp = /命题\s*[PＰ]?\s*\d|假设\s*H\d/.test(draft);
  const propTestable = !hasProp || /检验|验证|操作化|测量|测度|多案例|样本|量表/.test(disc + draft);
  const conceptualDefined = paradigm !== 'conceptual' || /指标|维度|测度|自评|量表|判据/.test(draft);

  const items = [
    { key: '章节结构', hard: true, ok: missing.length === 0, note: missing.length ? missing.join('；') : '按研究范式章节齐全' },
    { key: '篇幅达成', hard: false, ok: target ? wc >= target * 0.8 : wc > 0, note: target ? `${wc}/${target} 字（${Math.round(wc / target * 100)}%；<55% 由 G1 判硬伤）` : `正文 ${wc} 字` },
    { key: '证据挂接', hard: true, ok: claimOk, note: `待补证据 ${g2.stats.pendingEvidence} 处；主张句 ${g2.stats.claimSentences}，未挂证据 ${g2.stats.unsourced}` },
    { key: '引用规范', hard: false, ok: citeOk, note: citeOk ? '编号与文献库双向对账通过' : '存在引用编号越界/DOI 非法' },
    { key: '语言表达', hard: false, ok: exprOk, note: `防御性 ${g3.stats.densityPer1k}/千字 · 机械痕迹 ${g4.stats.critical} · 长句 ${g7.stats.long}` },
    { key: '章节修辞', hard: false, ok: rhetOk, note: `摘要要素 ${g8.stats.abstractChecks} · 引言动作 ${g8.stats.introMoves}` },
    { key: '可检验性', hard: true, ok: propTestable && conceptualDefined, note: !hasProp ? '未提出命题（概念性研究可接受，但需给出框架可用性说明）' : (propTestable ? (conceptualDefined ? '命题给出检验路径，框架含可操作维度' : '命题有检验路径，但框架维度缺少可操作定义') : '提出了命题但未交代检验/测量路径') },
  ];
  const okCount = items.filter(i => i.ok).length;
  const overall = +(okCount / items.length * 5).toFixed(1);
  const fatal = items.filter(i => !i.ok && i.hard).map(i => `${i.key}：${i.note}`);
  return {
    id: 'g6-review', name: 'G6 审稿预演（可验证清单）',
    passed: items.filter(i => i.hard).every(i => i.ok) && okCount >= items.length - 1,
    score: overall, stats: { words: wc, checklist: `${okCount}/${items.length}` },
    dims: items.map(i => ({ dim: i.key, score: i.ok ? 5 : 2, note: i.note, hard: i.hard })),
    fatal: fatal.length ? fatal : ['清单项全部通过（此为可验证信号检查，不等同于同行评审）'],
    issues: [],
  };
}

// ---------- G7 句子与段落结构（sciwrite Pass 1–3 / RPW 段落清晰度） ----------
function g7Sentence(project) {
  const draft = (getArtifact(project.id, 's6') || getArtifact(project.id, 's7') || project.forms?.s7?.selection || '').split(/^##\s*参考文献/m)[0];
  const issues = [];
  const text = plainText(draft);
  const sents = text.split(/[。！？!?；;\n]+/).map(s => s.trim()).filter(s => s.length > 4);
  const lens = sents.map(s => (s.match(/[\u4e00-\u9fff]/g) || []).length + (s.match(/[A-Za-z]+/g) || []).length);
  const long = sents.filter((s, i) => lens[i] > 80);
  const veryLong = sents.filter((s, i) => lens[i] > 120);
  if (veryLong.length) {
    veryLong.slice(0, 5).forEach((s, i) => issues.push({ severity: 'critical', location: s.slice(0, 28) + '…', message: `超长句（约 ${lens[lens.length - 1]} 字）`, suggestion: '拆为 2–3 句，一句一个信息', rule: 'sciwrite Pass 3' }));
  }
  long.slice(0, 6).forEach(s => issues.push({ severity: 'warn', location: s.slice(0, 24) + '…', message: `长句（>80 字）`, suggestion: '检查能否拆句或前置结论', rule: 'sciwrite Pass 3' }));

  // 节奏：连续三句长度相近
  let run = 1;
  for (let i = 1; i < lens.length; i++) {
    if (Math.abs(lens[i] - lens[i - 1]) <= Math.max(6, lens[i - 1] * 0.15)) run++; else run = 1;
    if (run === 3) { issues.push({ severity: 'info', location: sents[i].slice(0, 24) + '…', message: '连续三句长度相近，节奏单调', suggestion: '打断节奏：短句强调，长句解释', rule: 'scholar anti-ai' }); run = 0; }
  }

  // 模糊指代：句首“这/该/此”无名词
  for (const s of sents) {
    if (/^[这该此]/.test(s) && !/^[这该此][一二三]/.test(s) && !/^[这该此][个种类些项篇章节表图]/.test(s) && s.length > 12) {
      issues.push({ severity: 'warn', location: s.slice(0, 24) + '…', message: '句首指代模糊（这/该/此）', suggestion: '补出名词，如“这一局限…”', rule: 'sciwrite Pass 3' });
    }
  }

  // 名词化动词
  const nom = text.match(/(进行|开展|做出|实现)(了)?(分析|评估|研究|讨论|实验|比较|计算|验证)/g) || [];
  if (nom.length) issues.push({ severity: 'warn', location: '全文', message: `名词化表达 ${nom.length} 处（如“${nom[0]}”）`, suggestion: '复活动词：进行分析→分析', rule: 'sciwrite Pass 2' });

  // 被动密度
  const bei = (text.match(/被[^，。；]{0,12}(所)?/g) || []).length;
  const per1k = text.length ? +(bei / (wordCount(text) / 1000)).toFixed(2) : 0;
  if (per1k > 8) issues.push({ severity: 'warn', location: '全文', message: `被动表达密度偏高（${per1k}/千字）`, suggestion: '明确动作主体，改用主动语态', rule: 'sciwrite Pass 2' });

  // 段落
  const paras = draft.split(/\n{2,}/).map(p => p.trim()).filter(p => p && !/^#/.test(p));
  paras.forEach(p => {
    const len = (plainText(p).match(/[\u4e00-\u9fff]/g) || []).length;
    if (len > 400) issues.push({ severity: 'warn', location: p.slice(0, 22) + '…', message: `段落过长（约 ${len} 字）`, suggestion: '一段一个信息，按主旨拆段', rule: 'rpw 段落清晰度' });
  });

  const critical = issues.filter(i => i.severity === 'critical').length;
  const warn = issues.filter(i => i.severity === 'warn').length;
  return {
    id: 'g7-sentence', name: 'G7 句子与段落结构', passed: critical === 0 && long.length / Math.max(1, sents.length) < 0.35,
    score: Math.max(1, 5 - critical - Math.floor(warn / 4)),
    stats: { sentences: sents.length, avgLen: lens.length ? Math.round(lens.reduce((a, b) => a + b, 0) / lens.length) : 0, long: long.length, veryLong: veryLong.length, passivePer1k: per1k },
    issues: issues.slice(0, 20),
  };
}

function sectionText(md, names) {
  const lines = String(md).split('\n');
  const norm = l => l.replace(/^#{1,6}\s*/, '').replace(/^\d+[.、]?\s*/, '').trim();
  const start = lines.findIndex(l => /^#{1,6}\s/.test(l) && names.some(n => norm(l).includes(n)));
  if (start === -1) return '';
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) { if (/^#{1,6}\s/.test(lines[i])) { end = i; break; } }
  return lines.slice(start + 1, end).join('\n').trim();
}

// ---------- G8 章节修辞（RPW 引言倒推 / cca 章节默认修辞 / sciwrite 摘要结构） ----------
function g8Rhetoric(project) {
  const draft = getArtifact(project.id, 's6') || '';
  const meta = effectiveMeta(project);
  const issues = [];
  const abstractPart = (sectionText(draft, ['摘要', 'Abstract']) || draft.split('\n').slice(0, 4).join('\n')).slice(0, 2500);
  const conceptual = meta.paradigm === 'conceptual' || meta.paradigm === 'review';
  const checks = [
    { name: '摘要·背景', ok: /随着|当前|近年来|背景下|需求|问题|挑战|瓶颈|制约|入口|场景/i.test(abstractPart) || /background|challenge|problem|context|increasing/i.test(abstractPart) || /^[^。]{12,}/.test(abstractPart), tip: '用一句说明问题与场景' },
    { name: '摘要·方法', ok: /本文|提出|构建|采用|设计|we propose|this paper|we built|we design|this study/i.test(abstractPart), tip: '说明你做了什么' },
    // 概念性/综述研究没有数值结果，允许用“框架/命题/维度/分类”等产出物作为结果要素
    { name: '摘要·结果', ok: /结果|实验|显示|表明|提升|降低|达到|%|results?|findings?|show|improve|increase|decrease/i.test(abstractPart) || (conceptual && /框架|命题|维度|阶段|分类|判据|framework|propositions?|dimensions?|stages?/i.test(abstractPart)), tip: conceptual ? '给出框架要点或命题（概念性研究可无数值）' : '给出带数字的结果' },
    { name: '摘要·结论', ok: /结论|说明|因此|可用|适用|意义|建议|conclusion|implications?|therefore|suggest/i.test(abstractPart), tip: '说明意义与适用边界' },
  ];
  for (const c of checks) if (!c.ok) issues.push({ severity: 'warn', location: '摘要', message: `缺少「${c.name.split('·')[1]}」要素`, suggestion: c.tip, rule: 'sciwrite Pass 6 / cca' });

  const introPart = sectionText(draft, ['引言', 'Introduction', '绪论']).slice(0, 4000);
  const moves = [
    { name: '背景', ok: /随着|当前|近年来|需求|规模|场景|热线|行业|领域|日均|每天|日常|background|context|increasing|growing/i.test(introPart), tip: '先交代任务与应用场景' },
    { name: '缺口', ok: /然而|但是|但[^，。]{0,8}|不足|尚未|缺乏|受限|瓶颈|难以|无法|制约|尚缺|however|yet|lack|limited|gap|remains/i.test(introPart), tip: '指出既有方法为何不够' },
    { name: '方案', ok: /本文|我们提出|构建|设计|we propose|this paper (proposes|builds|designs)|we (build|design)/i.test(introPart), tip: '给出你的解法' },
    { name: '贡献', ok: /贡献|创新|首次|本文的贡献|contribution|we contribute|novel/i.test(introPart), tip: '明确列出贡献点' },
  ];
  if (introPart) for (const m of moves) if (!m.ok) issues.push({ severity: 'warn', location: '引言', message: `引言缺少「${m.name}」动作`, suggestion: m.tip, rule: 'rpw 引言倒推' });

  const conclusionPart = sectionText(draft, ['结论', 'Conclusion']).slice(0, 2000);
  if (conclusionPart) {
    if (!/结论|本文|结果|达到|表明|说明|验证|支持|conclusion|this paper|results?|demonstrate|show/i.test(conclusionPart)) issues.push({ severity: 'warn', location: '结论', message: '结论未回收研究问题', suggestion: '用一句回答 RQ，再给边界', rule: 'cca 结论修辞' });
    if (/^(本文|我们)?[^。]{0,30}(不足|局限)/.test(conclusionPart)) issues.push({ severity: 'info', location: '结论', message: '结论开头即谈局限', suggestion: '先强化记忆点，局限放在末尾', rule: 'adw 结论规则' });
  }

  const warn = issues.filter(i => i.severity === 'warn').length;
  return { id: 'g8-rhetoric', name: 'G8 章节修辞结构', passed: warn <= 2, score: Math.max(1, 5 - Math.floor(warn / 2)), stats: { abstractChecks: checks.filter(c => c.ok).length + '/4', introMoves: moves.filter(m => m.ok).length + '/4', conclusion: conclusionPart ? 'ok' : 'missing' }, issues };
}

// ---------- G9 投稿就绪门（交付前的总闸：完整性/规范/分布） ----------
function g9Submission(project) {
  const meta = effectiveMeta(project);
  const draft = getArtifact(project.id, 's6') || '';
  const s9 = getArtifact(project.id, 's9') || '';
  const refs = getRefs(project.id);
  const issues = [];

  // 1) 关键词（中文“关键词：”/英文“Keywords:”，3–8 个）
  const kwLine = (draft.match(/(?:关键词|Keywords?)\s*[:：]\s*(.+)/i) || s9.match(/(?:关键词|Keywords?)\s*[:：]\s*(.+)/i) || [])[1] || '';
  const kws = kwLine.split(/[;；,，、\s]+/).filter(Boolean);
  if (!kws.length) issues.push({ severity: 'critical', location: '摘要', message: '缺少关键词', suggestion: '在摘要后补「关键词：3–8 个」' });
  else if (kws.length < 3) issues.push({ severity: 'warn', location: '摘要', message: `关键词仅 ${kws.length} 个（建议 3–8 个）`, suggestion: '补到 3 个以上，覆盖研究对象/方法/框架' });

  // 2) 待补证据清零
  const pending = (draft.match(/\[待补证据\]/g) || []).length;
  if (pending > 0) issues.push({ severity: 'critical', location: '全文', message: `残留 ${pending} 处 [待补证据]`, suggestion: '交付前必须补引用或删主张' });

  // 3) 图表：每张图都要在正文被引用（图1、图2…），并配图注
  const imgs = [...draft.matchAll(/!\[[^\]]*\]\(figures\/([^)]+)\)/g)].map(m => m[1]);
  if (imgs.length) {
    const bodyNoImg = draft.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
    imgs.forEach((name, i) => {
      // 边界匹配：“图 1”不得被“图 10”误判为已引用
      if (!new RegExp(`图\\s*${i + 1}(?!\\d)`).test(bodyNoImg)) {
        issues.push({ severity: 'critical', location: `figures/${name}`, message: `第 ${i + 1} 张图未被正文引用`, suggestion: `在正文用「如图 ${i + 1} 所示」引出该图` });
      }
    });
    if (!/图注|注：|Figure\s*\d/i.test(draft)) issues.push({ severity: 'warn', location: '图表', message: '图片缺少图注/说明', suggestion: '图下方补一句图注（数据来源、口径）' });
  }

  // 4) 参考文献数量与语言分布（中文论文至少应有中文文献）
  if (refs.length < 6) issues.push({ severity: 'critical', location: '参考文献', message: `文献仅 ${refs.length} 条，不足以支撑期刊论文`, suggestion: '补充至 10 条以上（经典+近三年+中文文献）' });
  else if (refs.length < 10) issues.push({ severity: 'warn', location: '参考文献', message: `文献 ${refs.length} 条，偏少（建议 ≥10）`, suggestion: '补充同主题的核心文献' });
  const zh = refs.filter(r => /[\u4e00-\u9fff]/.test(r.title || '')).length;
  if ((meta.language || 'zh') === 'zh' && zh === 0) issues.push({ severity: 'warn', location: '参考文献', message: '中文文献 0 篇', suggestion: '投中文期刊应引用中文文献（政策文件、国内期刊）' });

  // 5) 空章节：有标题但内容过少
  for (const s of sectionBlocks(draft)) {
    if (/^(摘要|参考文献)/.test(s.title)) continue;
    if (s.cjk > 0 && s.cjk < 100) issues.push({ severity: 'warn', location: s.title, message: `章节「${s.title}」仅 ${s.cjk} 字，近乎空节`, suggestion: '补实内容或与相邻章节合并' });
  }

  // 6) 汇总上游门（结构/引用为硬门槛，其余仅供参考）
  const g1 = g1Structure(project), g5 = g5Citation(project), g8 = g8Rhetoric(project);
  if (!g1.passed) issues.push({ severity: 'critical', location: '结构', message: `G1 未通过（${g1.issues.filter(i => i.severity === 'critical').length} 项硬伤）`, suggestion: '先修 G1 再谈投稿' });
  if (!g5.passed) issues.push({ severity: 'critical', location: '引用', message: 'G5 引用门未通过', suggestion: '修正引用编号/DOI' });
  const absOk = meta.paradigm === 'conceptual' ? /[3-4]\/4/.test(g8.stats.abstractChecks) : g8.stats.abstractChecks === '4/4';
  if (!absOk) issues.push({ severity: 'warn', location: '摘要', message: `摘要要素 ${g8.stats.abstractChecks}（按${meta.paradigm === 'conceptual' ? '概念性研究' : '该范式'}要求不足）`, suggestion: '补齐摘要要素' });

  const critical = issues.filter(i => i.severity === 'critical').length;
  const warn = issues.filter(i => i.severity === 'warn').length;
  return {
    id: 'g9-submission', name: 'G9 投稿就绪',
    passed: critical === 0,
    score: Math.max(1, 5 - critical * 1.5 - warn * 0.5),
    stats: { words: wordCount(bodyOf(draft)), refs: refs.length, zhRefs: zh, figures: imgs.length, keywords: kws.length, pending },
    issues,
  };
}

// ---------- 阶段轻量门（g0-*） ----------
function g0(project, gateId, name, check) {
  const r = check();
  return { id: gateId, name, passed: r.ok, score: r.ok ? 5 : 2, issues: r.missing.map(m => ({ severity: 'warn', location: name, message: m, suggestion: '补齐后再确认该阶段' })) };
}

export const GATES = {
  'g0-topic': (p) => g0(p, 'g0-topic', 'G0 选题要件', () => {
    const f = p.forms?.s1 || {}; const missing = [];
    if (!f.rq?.trim()) missing.push('研究问题（RQ）未填写');
    if (!f.contribution?.trim()) missing.push('贡献点未填写');
    return { ok: !missing.length, missing };
  }),
  'g0-search': (p) => g0(p, 'g0-search', 'G0 检索可复现', () => {
    const f = p.forms?.s2 || {}; const missing = [];
    if (!f.strategy?.trim()) missing.push('检索式未填写（不可复现）');
    if (!f.criteria?.trim()) missing.push('纳入/排除标准未填写');
    return { ok: !missing.length, missing };
  }),
  'g0-evidence': (p) => g0(p, 'g0-evidence', 'G0 精读覆盖', () => {
    const n = getEvidence(p.id).length;
    return { ok: n >= 1, missing: n === 0 ? ['证据卡为空：至少精读 1 篇核心文献'] : (n < 3 ? [`证据卡仅 ${n} 张（建议 ≥3）`] : []) };
  }),
  'g0-review': (p) => g0(p, 'g0-review', 'G0 综述产出', () => {
    const art = getArtifact(p.id, 's4');
    const missing = [];
    if (!art.trim()) missing.push('综述产物为空');
    else if (!art.includes('|')) missing.push('综述缺少证据矩阵表格');
    return { ok: !missing.length, missing };
  }),
  'g0-outline': (p) => g0(p, 'g0-outline', 'G0 大纲要件', () => {
    const art = getArtifact(p.id, 's5');
    const missing = [];
    if (!art.trim()) missing.push('大纲为空');
    else {
      if (!/^##\s/m.test(art)) missing.push('大纲缺少二级标题章节结构');
      const target = Number(p.meta?.wordTarget) || 0;
      if (target && !/\d+\s*字/.test(art)) missing.push('大纲缺少字数配额');
    }
    return { ok: !missing.length, missing };
  }),
  'g1-structure': g1Structure,
  'g2-evidence': g2Evidence,
  'g3-defensive': g3Defensive,
  'g4-mechanical': g4Mechanical,
  'g5-citation': g5Citation,
  'g6-review': g6Review,
  'g7-sentence': g7Sentence,
  'g8-rhetoric': g8Rhetoric,
  'g9-submission': g9Submission,
};

export function runGate(projectId, gateId, opts = {}) {
  const project = getProject(projectId);
  if (!project) throw new Error(`项目不存在: ${projectId}`);
  const fn = GATES[gateId];
  if (!fn) throw new Error(`未知质量门: ${gateId}`);
  const report = fn(project, opts);
  return { ...report, projectId, at: new Date().toISOString() };
}

export function runStageGates(projectId, stageId, opts = {}) {
  const project = getProject(projectId);
  const stage = project?._stages?.find(s => s.id === stageId);
  if (!stage) throw new Error(`阶段不存在: ${stageId}`);
  const reports = (stage.gates || []).map(g => runGate(projectId, g, opts));
  return { stage: stageId, gates: reports, passed: reports.every(r => r.passed), at: new Date().toISOString() };
}

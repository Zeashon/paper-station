// core/research.mjs — 深度调研闭环：多轮检索（CrossRef）→ 去重排序（OpenAlex 被引）→ 结构化调研报告
// 边界：只使用真实元数据（标题/作者/摘要片段/被引数），不生成不存在的内容；不做全文精读（那是 S3 证据卡环节）
import fs from 'node:fs';
import path from 'node:path';
import { projectPaths } from './paths.mjs';
import { searchCrossref } from './refs.mjs';
import { batchWorksByDoi } from './citenet.mjs';
import { getRefs, addRef, logEvent } from './store.mjs';

const REPORT_FILE = 'deep-research.md';

function buildQueries(topic, keywords) {
  const qs = [];
  const base = String(topic || '').trim();
  if (!base) throw new Error('主题（topic）不能为空');
  qs.push(base);
  qs.push(`${base} review`);
  qs.push(`${base} empirical`);
  for (const k of String(keywords || '').split(/[,，;；]/).map(s => s.trim()).filter(Boolean).slice(0, 4)) {
    qs.push(`${base} ${k}`);
  }
  return [...new Set(qs)];
}

function yearOf(r) { return Number(r.year) || 0; }

export async function deepResearch(projectId, {
  topic, keywords = '', fromYear = null, per = 6, top = 12, add = 0,
} = {}) {
  const queries = buildQueries(topic, keywords);
  const nowYear = new Date().getFullYear();

  // 1) 多轮检索
  const pool = new Map(); // doi → { ...ref, hits:[query], abstract }
  const queryStats = [];
  for (const q of queries) {
    let hits = [];
    try {
      hits = await searchCrossref(q, {
        rows: Math.min(Math.max(per, 1), 20), fromYear,
        types: ['journal-article', 'proceedings-article', 'posted-content'],
      });
    } catch (e) {
      queryStats.push({ query: q, count: 0, error: e.message });
      continue;
    }
    queryStats.push({ query: q, count: hits.length });
    for (const h of hits) {
      const key = h.doi.toLowerCase();
      if (!pool.has(key)) pool.set(key, { ...h, hits: [q], maxScore: h.score || 0, abstract: h.abstract || '' });
      else {
        const cur = pool.get(key);
        cur.hits.push(q);
        cur.maxScore = Math.max(cur.maxScore || 0, h.score || 0);
        if (!cur.abstract && h.abstract) cur.abstract = h.abstract;
      }
    }
  }
  if (!pool.size) throw new Error('检索无结果：请换更通用的主题词或放宽年份限制');

  // 2) 补被引数（OpenAlex），用于排序
  const citedMap = await batchWorksByDoi([...pool.keys()]);
  const candidates = [...pool.values()]
    .filter(r => (r.title || '').trim().length >= 16) // 过滤期刊名/短标题噪声记录
    .map(r => ({
      ...r,
      citedByCount: citedMap.get(r.doi.toLowerCase()) ?? null,
      // 综合相关度：CrossRef 最高分 + 多查询一致性加成（同分时被引量、年份做次排序）
      rankScore: (r.maxScore || 0) + 8 * (r.hits.length - 1),
    }));

  // 3) 排序：相关度分 → 命中轮次 → 被引数 → 年份新近
  candidates.sort((a, b) => {
    if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
    if (b.hits.length !== a.hits.length) return b.hits.length - a.hits.length;
    const ca = a.citedByCount ?? -1, cb = b.citedByCount ?? -1;
    if (cb !== ca) return cb - ca;
    return yearOf(b) - yearOf(a);
  });

  const years = candidates.map(yearOf).filter(Boolean).sort();
  const yearMin = years[0] || null;
  const yearMax = years[years.length - 1] || null;
  const recent = candidates.filter(r => yearOf(r) >= nowYear - 2);
  const core = [...candidates].filter(r => r.citedByCount != null)
    .sort((a, b) => b.citedByCount - a.citedByCount).slice(0, Math.min(5, top));
  const venues = new Set(candidates.map(r => r.venue).filter(Boolean));
  const topList = candidates.slice(0, Math.min(Math.max(top, 1), 30));

  // 4) 规则化统计提示（只陈述检索数据事实，不做内容推断）
  const notes = [];
  const recentRatio = candidates.length ? recent.length / candidates.length : 0;
  if (yearMin && nowYear - yearMax > 3) notes.push(`最新命中文献为 ${yearMax} 年，近 ${nowYear - yearMax} 年无新增——检索词可能偏旧，或该领域已冷却，建议换近义词重试`);
  if (candidates.length >= 8 && recentRatio < 0.2) notes.push(`近三年文献仅占 ${Math.round(recentRatio * 100)}%，提示检索词可能偏旧或领域成熟度高`);
  if (core.length && core[0].citedByCount != null) notes.push(`被引最高的候选为「${core[0].title?.slice(0, 40)}」（${core[0].citedByCount} 次），可作为奠基性入口文献先行精读`);
  const reviewLike = candidates.filter(r => /review|survey|综述|meta-analysis/i.test(`${r.title} ${r.venue}`));
  if (reviewLike.length) notes.push(`命中 ${reviewLike.length} 篇综述/调查类文献，建议优先精读以快速建立领域地图`);
  if (!notes.length) notes.push('检索结果分布均衡，可直接按候选清单进入 S3 精读');

  // 5) 可选：自动入库（跳过库内已有 DOI）
  let added = [];
  if (add > 0) {
    const existing = new Set(getRefs(projectId).map(r => (r.doi || '').toLowerCase()).filter(Boolean));
    for (const c of topList) {
      if (added.length >= add) break;
      if (existing.has(c.doi.toLowerCase())) continue;
      added.push(addRef(projectId, {
        doi: c.doi, title: c.title, authors: c.authors, year: c.year, venue: c.venue,
      }));
    }
  }

  // 6) 报告
  const cur = new Date().toISOString().slice(0, 10);
  const fmtCite = c => `${(c.authors || []).slice(0, 3).join('; ') || '佚名'} (${c.year || '?'}). ${c.title}. ${c.venue || '-'}.${c.doi ? ` DOI:${c.doi}` : ''}`;
  const lines = [];
  lines.push(`# 深度调研报告：${topic}`);
  lines.push('');
  lines.push(`> 生成于 ${cur} · 数据源 CrossRef（检索）+ OpenAlex（被引数）· 全部为真实元数据，未做内容推断`);
  lines.push('');
  lines.push('## 一、检索概况');
  lines.push('');
  lines.push(`- 检索式 ${queries.length} 条：${queries.map(q => `「${q}」`).join('、')}`);
  lines.push(`- 命中 ${queryStats.reduce((s, x) => s + x.count, 0)} 条，去重后 ${candidates.length} 篇`);
  lines.push(`- 年份跨度：${yearMin || '?'}–${yearMax || '?'}（近三年 ${recent.length} 篇）`);
  lines.push(`- 涉及期刊/会议 ${venues.size} 种`);
  lines.push('');
  lines.push('## 二、候选清单（按相关度排序）');
  lines.push('');
  lines.push('| # | 文献 | 年份 | 期刊/会议 | 被引 | 命中 |');
  lines.push('|---|---|---|---|---|---|');
  topList.forEach((c, i) => {
    lines.push(`| ${i + 1} | ${c.title.replace(/\|/g, '/').slice(0, 80)}${c.doi ? `<br/>${c.doi}` : ''} | ${c.year || '?'} | ${(c.venue || '-').replace(/\|/g, '/').slice(0, 40)} | ${c.citedByCount ?? '-'} | ${c.hits.length}/${queries.length} |`);
  });
  lines.push('');
  if (core.length) {
    lines.push('## 三、高被引核心文献');
    lines.push('');
    for (const c of core) lines.push(`- ${fmtCite(c)}（被引 ${c.citedByCount}）`);
    lines.push('');
  }
  if (recent.length) {
    lines.push('## 四、近三年新近文献');
    lines.push('');
    for (const c of recent.slice(0, 8)) lines.push(`- ${fmtCite(c)}`);
    lines.push('');
  }
  lines.push('## 五、检索数据提示（规则化统计，非内容判断）');
  lines.push('');
  for (const n of notes) lines.push(`- ${n}`);
  lines.push('');
  lines.push('## 六、下一步');
  lines.push('');
  lines.push(`1. 候选入库：\`paper refs import\` 粘贴上方 DOI，或用 \`paper research deep "<主题>" --add ${Math.min(3, topList.length)}\` 自动入库前 ${Math.min(3, topList.length)} 篇`);
  lines.push('2. 逐篇精读取证据卡 → S3：`paper ai run read.card`（需配置模型或走模式 A）');
  lines.push('3. 证据矩阵与综述 → S4：`matrix.evidence` + `review.draft`');
  lines.push('');
  lines.push('<!-- 诚实边界：本报告基于检索元数据与摘要片段统计，未获取全文；引用前请逐篇核验，详见 G5 引用门。 -->');
  const report = lines.join('\n');

  // 7) 存档
  const dir = projectPaths(projectId).artifacts;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, REPORT_FILE), report, 'utf8');
  logEvent(projectId, 'research.deep', { topic, queries: queries.length, candidates: candidates.length, added: added.length }, 'system');

  return {
    topic, generatedAt: new Date().toISOString(),
    queries: queryStats, stats: {
      totalHits: queryStats.reduce((s, x) => s + x.count, 0),
      unique: candidates.length, yearMin, yearMax, recent: recent.length, venues: venues.size,
    },
    candidates: topList, core, notes, added, report, file: `artifacts/${REPORT_FILE}`,
  };
}

export function readDeepReport(projectId) {
  const p = path.join(projectPaths(projectId).artifacts, REPORT_FILE);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
}

export function renderResearchText(r) {
  const s = r.stats;
  const lines = [
    `深度调研：${r.topic}`,
    `  检索式 ${r.queries.length} 条 · 命中 ${s.totalHits} · 去重 ${s.unique} · 年份 ${s.yearMin || '?'}-${s.yearMax || '?'} · 近三年 ${s.recent}`,
  ];
  r.candidates.slice(0, 8).forEach((c, i) => {
    lines.push(`  ${i + 1}. [${c.year || '?'}] ${c.title.slice(0, 64)}（被引 ${c.citedByCount ?? '-'}，命中 ${c.hits.length}/${r.queries.length}）`);
  });
  if (r.added.length) lines.push(`  已入库 ${r.added.length} 篇`);
  lines.push(`  报告：${r.file}`);
  return lines.join('\n');
}

// core/citenet.mjs — 引用脉络分析（OpenAlex）：前置经典文献 / 后续引用 / 年度趋势
// 数据源：OpenAlex（免费开放 API，无需 Key），仅取真实元数据，不做模型推断
import { getRefs, logEvent } from './store.mjs';

const OPENALEX = 'https://api.openalex.org';
const UA = { 'User-Agent': 'PaperStation/1.0 (mailto:local@localhost)' };

async function oa(pathname, params = {}) {
  const qs = new URLSearchParams(params);
  const url = `${OPENALEX}${pathname}${qs.toString() ? '?' + qs : ''}`;
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`OpenAlex ${res.status}`);
  return res.json();
}

// DOI → OpenAlex work（含被引数、参考文献 ID 列表）
export async function resolveWork(doi) {
  if (!doi) return null;
  try {
    const w = await oa(`/works/doi:${encodeURIComponent(doi)}`);
    return {
      id: w.id?.replace('https://openalex.org/', '') || '',
      title: w.title || '',
      year: w.publication_year || null,
      venue: w.primary_location?.source?.display_name || '',
      citedByCount: w.cited_by_count || 0,
      referencedWorks: (w.referenced_works || []).map(x => x.replace('https://openalex.org/', '')),
    };
  } catch {
    return null; // 老文献可能在 OpenAlex 无记录，如实返回 null
  }
}

// 批量取作品元数据（逗号分隔的 OpenAlex ID，最多 50 个/次）
export async function batchWorks(ids = []) {
  if (!ids.length) return [];
  const out = [];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    try {
      const d = await oa('/works', {
        filter: `openalex_id:${chunk.join('|')}`,
        'per-page': String(chunk.length),
        select: 'id,title,publication_year,cited_by_count,doi,primary_location',
      });
      for (const w of d.results || []) {
        out.push({
          id: w.id?.replace('https://openalex.org/', '') || '',
          title: w.title || '',
          year: w.publication_year || null,
          venue: w.primary_location?.source?.display_name || '',
          citedByCount: w.cited_by_count || 0,
          doi: (w.doi || '').replace('https://doi.org/', ''),
        });
      }
    } catch { /* 单批失败不阻断整体 */ }
  }
  return out;
}

// 引用该文献的后续研究（按年份倒序 + 被引排序取头部）
export async function citingWorks(workId, { top = 8 } = {}) {  try {
    const d = await oa('/works', {
      filter: `cites:${workId}`,
      'per-page': String(Math.min(Math.max(top, 1), 25)),
      sort: 'publication_date:desc',
      select: 'id,title,publication_year,cited_by_count,doi,primary_location',
    });
    return (d.results || []).map(w => ({
      title: w.title || '',
      year: w.publication_year || null,
      venue: w.primary_location?.source?.display_name || '',
      citedByCount: w.cited_by_count || 0,
      doi: (w.doi || '').replace('https://doi.org/', ''),
    }));
  } catch {
    return [];
  }
}

// 按 DOI 批量补被引数（深度调研排序用；OpenAlex 的 doi 过滤不支持带斜杠的值，用摘要级容错逐条兜底）
export async function batchWorksByDoi(dois = []) {
  const map = new Map();
  const clean = [...new Set(dois.filter(Boolean))].slice(0, 40);
  for (let i = 0; i < clean.length; i += 10) {
    const chunk = clean.slice(i, i + 10);
    try {
      const d = await oa('/works', {
        filter: `doi:${chunk.map(d => d.toLowerCase()).join('|')}`,
        'per-page': String(chunk.length),
        select: 'doi,cited_by_count,publication_year',
      });
      for (const w of d.results || []) {
        map.set((w.doi || '').replace('https://doi.org/', '').toLowerCase(), w.cited_by_count || 0);
      }
    } catch { /* 该批失败则该批文献被引数缺省为 0 */ }
  }
  return map;
}

// 无 DOI 时的标题兜底检索（老文献常见无 DOI；只接受标题高度相似的命中）
export async function resolveByTitle(title) {
  const t = String(title || '').trim();
  if (t.length < 8) return null;
  try {
    const d = await oa('/works', { search: t, 'per-page': '3', select: 'id,title,publication_year,cited_by_count,doi,primary_location,referenced_works' });
    const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
    const target = norm(t);
    const hit = (d.results || []).find(w => {
      const n = norm(w.title);
      return n && (n.includes(target.slice(0, 40)) || target.includes(n.slice(0, 40)));
    });
    if (!hit) return null;
    return {
      id: (hit.id || '').replace('https://openalex.org/', ''),
      title: hit.title || '',
      year: hit.publication_year || null,
      venue: hit.primary_location?.source?.display_name || '',
      citedByCount: hit.cited_by_count || 0,
      referencedWorks: (hit.referenced_works || []).map(x => x.replace('https://openalex.org/', '')),
    };
  } catch {
    return null;
  }
}

// 单条文献的引用脉络：自身被引、前置经典（按被引排序）、后续研究（按年份）
export async function refNetwork(ref, { topRefs = 5, topCiting = 8 } = {}) {
  let work = ref?.doi ? await resolveWork(ref.doi) : null;
  let via = ref?.doi ? 'doi' : 'title';
  if (!work && ref?.title) { work = await resolveByTitle(ref.title); via = 'title'; }
  if (!work) return { refId: ref?.id || '', title: ref?.title || '', ok: false, reason: ref?.doi ? 'OpenAlex 无此 DOI 记录，标题亦未匹配' : '缺 DOI 且标题未匹配到 OpenAlex 记录' };

  const refsMeta = await batchWorks(work.referencedWorks.slice(0, 40));
  const classic = refsMeta
    .filter(w => w.title)
    .sort((a, b) => b.citedByCount - a.citedByCount)
    .slice(0, topRefs);

  const citing = await citingWorks(work.id, { top: topCiting });
  const byYear = {};
  for (const c of citing) if (c.year) byYear[c.year] = (byYear[c.year] || 0) + 1;

  return {
    refId: ref.id,
    title: ref.title || work.title,
    ok: true,
    via,
    openalexId: work.id,
    citedByCount: work.citedByCount,
    year: work.year,
    referencesCount: work.referencedWorks.length,
    classic,
    citing,
    citingByYear: byYear,
  };
}

// 项目级：对文献库全部（或指定）文献做引用脉络
export async function projectNetwork(projectId, { refId = null, topRefs = 5, topCiting = 8, limit = 10 } = {}) {
  const all = getRefs(projectId);
  const targets = refId ? all.filter(r => r.id === refId) : all.slice(0, limit);
  if (refId && !targets.length) throw new Error(`文献不存在：${refId}`);
  const results = [];
  for (const r of targets) {
    results.push(await refNetwork(r, { topRefs, topCiting }));
  }
  logEvent(projectId, 'refs.network', { refs: results.length, ok: results.filter(x => x.ok).length }, 'system');
  return {
    total: results.length,
    ok: results.filter(x => x.ok).length,
    results,
  };
}

// 文本渲染（CLI 人类可读输出）
export function renderNetworkText(net) {
  if (!net.ok) return `${net.title || net.refId}：${net.reason}`;
  const lines = [
    `${net.title}（${net.year || '?'}）被引 ${net.citedByCount} 次 · ${net.referencesCount} 篇参考文献`,
  ];
  if (net.classic.length) {
    lines.push('  前置经典（按被引）：');
    for (const c of net.classic) lines.push(`    · [${c.year || '?'}] ${c.title.slice(0, 60)}（${c.citedByCount}次）`);
  }
  if (net.citing.length) {
    lines.push('  后续研究（近年）：');
    for (const c of net.citing) lines.push(`    · [${c.year || '?'}] ${c.title.slice(0, 60)}（${c.citedByCount}次）`);
  } else {
    lines.push('  后续研究：暂无收录或接口无数据');
  }
  return lines.join('\n');
}

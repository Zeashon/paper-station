// core/refs.mjs — 文献核验（CrossRef/DOI）、格式化（GB/T 7714 / APA 7 / IEEE）、BibTeX、文本导入
import { getRefs, updateRef, addRef, logEvent } from './store.mjs';

const CROSSREF = 'https://api.crossref.org/works/';

export function validDoi(doi = '') {
  return /^10\.\d{4,9}\/\S+$/.test(String(doi).trim());
}

export async function verifyDoi(doi) {
  if (!validDoi(doi)) return { ok: false, reason: 'DOI 格式非法' };
  try {
    const res = await fetch(CROSSREF + encodeURIComponent(doi.trim()), {
      headers: { 'User-Agent': 'PaperStation/1.0 (mailto:local@localhost)' },
      signal: AbortSignal.timeout(12000),
    });
    if (res.status === 404) return { ok: false, reason: 'CrossRef 无此 DOI 记录' };
    if (!res.ok) return { ok: false, reason: `CrossRef ${res.status}` };
    const msg = (await res.json()).message || {};
    const authors = (msg.author || []).map(a => [a.family, a.given].filter(Boolean).join(', '));
    return {
      ok: true,
      title: (msg.title?.[0] || '').trim(),
      authors,
      year: msg.issued?.['date-parts']?.[0]?.[0] || null,
      venue: (msg['container-title']?.[0] || '').trim(),
      type: msg.type || 'journal',
    };
  } catch (e) {
    return { ok: false, reason: e.name === 'TimeoutError' ? '核验超时（可稍后重试）' : `网络错误：${e.message}` };
  }
}

// 对项目文献库执行在线核验；limit 控制请求数，避免长库阻塞
export async function checkProjectRefs(projectId, { limit = 30 } = {}) {
  const refs = getRefs(projectId);
  const results = [];
  for (const r of refs.slice(0, limit)) {
    if (!r.doi) { results.push({ id: r.id, title: r.title, verified: false, reason: '缺 DOI' }); continue; }
    const v = await verifyDoi(r.doi);
    const mismatch = v.ok && r.title && v.title && !titleSimilar(r.title, v.title);
    const entry = {
      id: r.id, title: r.title, verified: v.ok,
      reason: v.ok ? (mismatch ? 'DOI 可解析，但标题与元数据不一致，请人工核对' : 'DOI 可解析且元数据匹配') : v.reason,
      meta: v.ok ? { title: v.title, authors: v.authors, year: v.year, venue: v.venue } : null,
    };
    updateRef(projectId, r.id, { verified: v.ok ? (mismatch ? 'mismatch' : 'ok') : 'failed', verifiedAt: new Date().toISOString() });
    results.push(entry);
  }
  logEvent(projectId, 'refs.check', { checked: results.length }, 'system');
  const ok = results.filter(r => r.verified).length;
  return { total: refs.length, checked: results.length, ok, results, passed: results.length > 0 && ok === results.length };
}

function titleSimilar(a, b) {
  const norm = s => String(s).toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
  const A = norm(a), B = norm(b);
  if (!A || !B) return true;
  return A.includes(B.slice(0, 30)) || B.includes(A.slice(0, 30));
}

// ---------- 格式化 ----------
function cnAuthors(authors = [], style) {
  const list = authors.filter(Boolean);
  if (!list.length) return '[缺:作者]';
  if (style === 'GB/T 7714') {
    return list.length > 3 ? `${list.slice(0, 3).join(', ')}, 等` : list.join(', ');
  }
  return list.slice(0, 6).join(', ');
}

export function formatRef(ref, style = 'GB/T 7714', index = null) {
  const authors = cnAuthors(ref.authors, style);
  const title = ref.title || '[缺:标题]';
  const year = ref.year || '[缺:年份]';
  const venue = ref.venue || '[缺:期刊]';
  const mark = k => (ref[k] ? '' : '');
  if (style === 'APA 7') {
    return `${authors} (${year}). ${title}. ${venue}.`.replace(/\s+/g, ' ').trim() + (ref.doi ? ` https://doi.org/${ref.doi}` : '');
  }
  if (style === 'IEEE') {
    return `[${index ?? 'n'}] ${authors}, "${title}," ${venue}, ${year}.`;
  }
  // GB/T 7714（简化版：缺失字段显式标注，不补造）
  const missing = [];
  if (!ref.authors?.length) missing.push('作者');
  if (!ref.title) missing.push('标题');
  if (!ref.year) missing.push('年份');
  if (!ref.venue) missing.push('期刊');
  const tail = missing.length ? ` <!-- 缺:${missing.join('/')} -->` : '';
  return `${authors}. ${title}[J]. ${venue}, ${year}.${ref.doi ? ` DOI:${ref.doi}.` : ''}${tail}`;
}

export function formatAll(refs, style = 'GB/T 7714') {
  return refs.map((r, i) => formatRef(r, style, style === 'IEEE' ? i + 1 : null)).join('\n');
}

export function toBibtex(refs) {
  return refs.map((r, i) => {
    const key = `${(r.authors?.[0] || 'unknown').split(',')[0].replace(/\s+/g, '')}${r.year || 'nd'}${i}`;
    const authors = (r.authors || []).join(' and ') || '{}';
    return `@article{${key},\n  author  = {${authors}},\n  title   = {${r.title || ''}},\n  journal = {${r.venue || ''}},\n  year    = {${r.year || ''}},${r.doi ? `\n  doi     = {${r.doi}},` : ''}\n}`;
  }).join('\n\n');
}

// ---------- 跨库检索（CrossRef Works API：真实元数据，与核验同源） ----------
export async function searchCrossref(query, { rows = 6, fromYear = null, toYear = null, types = ['journal-article', 'proceedings-article'] } = {}) {
  const params = new URLSearchParams({
    query: String(query),
    rows: String(Math.min(Math.max(rows, 1), 20)),
    select: 'DOI,title,author,container-title,issued,type,abstract,score',
  });
  const filters = (types || []).map(t => `type:${t}`);
  if (fromYear) filters.push(`from-pub-date:${fromYear}-01-01`);
  if (toYear) filters.push(`until-pub-date:${toYear}-12-31`);
  params.set('filter', filters.join(','));
  const res = await fetch('https://api.crossref.org/works?' + params, {
    headers: { 'User-Agent': 'PaperStation/1.0 (mailto:local@localhost)' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`CrossRef 检索失败 ${res.status}`);
  const items = (await res.json()).message.items || [];
  const decode = s => String(s || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
  return items.map(it => {
    const abstract = decode((it.abstract || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    return {
      doi: it.DOI || '',
      title: decode(it.title?.[0]),
      authors: (it.author || []).slice(0, 8).map(a => [a.family, a.given].filter(Boolean).join(', ')),
      year: it.issued?.['date-parts']?.[0]?.[0] || null,
      venue: decode(it['container-title']?.[0]),
      type: it.type || '',
      abstract: abstract.slice(0, 500),
      score: Number(it.score) || 0,
    };
  }).filter(r => r.doi && r.title);
}

// 对外使用的检索入口：CrossRef（期刊/会议）+ 简要摘录
export async function searchRefs(query, opts = {}) {
  const rows = Number(opts.rows) || 6;
  const fromYear = opts.fromYear ? Number(opts.fromYear) : null;
  const toYear = opts.toYear ? Number(opts.toYear) : null;
  const results = await searchCrossref(query, { rows, fromYear, toYear });
  return { source: 'CrossRef', query, count: results.length, results };
}

// ---------- 文本导入 ----------
export function importRefsFromText(projectId, text = '') {
  const added = [], skipped = [];
  for (const raw of text.split('\n').map(l => l.trim()).filter(Boolean)) {
    const doiMatch = raw.match(/10\.\d{4,9}\/\S+/);
    if (doiMatch) { added.push(addRef(projectId, { doi: doiMatch[0].replace(/[.,;]$/, ''), title: raw.replace(doiMatch[0], '').trim() || '' })); continue; }
    // 宽松解析：作者. 标题. 期刊, 年
    const m = raw.match(/^(?<a>[^.;]{1,40})\.\s*(?<t>[^.]{4,})\.\s*(?<v>[^,]{1,60})?,?\s*(?<y>(19|20)\d{2})/);
    if (m) {
      added.push(addRef(projectId, {
        authors: m.groups.a.split(/[,，、]/).map(s => s.trim()).filter(Boolean),
        title: m.groups.t.trim(), venue: (m.groups.v || '').trim(), year: Number(m.groups.y),
      }));
    } else if (raw.length >= 8) {
      added.push(addRef(projectId, { title: raw, authors: [], status: 'unparsed' }));
    } else {
      skipped.push(raw);
    }
  }
  logEvent(projectId, 'refs.import', { added: added.length, skipped: skipped.length });
  return { added: added.length, entries: added, skipped };
}

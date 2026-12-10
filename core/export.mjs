// core/export.mjs — 组装与导出：Markdown / HTML / DOCX / BibTeX
import fs from 'node:fs';
import path from 'node:path';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell, WidthType, ImageRun } from 'docx';
import { getProject, getArtifact, getRefs, logEvent } from './store.mjs';
import { getFigure } from './figures.mjs';
import { formatAll, toBibtex } from './refs.mjs';
import { projectPaths } from './paths.mjs';
import { wordCount } from './gates.mjs';

export function assemble(projectId, opts = {}) {
  const project = getProject(projectId);
  if (!project) throw new Error(`项目不存在: ${projectId}`);
  const meta = project.meta || {};
  const body = stripEmbeddedReferences(getArtifact(projectId, 's6') || '');
  const refsSection = buildReferenceSection(projectId, meta);
  const deliverables = opts.includeDeliverables ? getArtifact(projectId, 's9') : '';
  const parts = [
    `# ${project.name}`,
    meta.venue ? `> 目标：${meta.venue} · 引用格式：${meta.citationStyle || '-'} · 目标字数：${meta.wordTarget || '-'}` : '',
    body,
    refsSection ? `## 参考文献\n\n${refsSection}` : '',
    deliverables ? '\n---\n\n# 附录：交付物\n\n' + deliverables : '',
  ].filter(Boolean);
  const md = parts.join('\n\n');
  return { markdown: md, stats: { words: wordCount(md), refs: getRefs(projectId).length } };
}

// 正文自带的参考文献节一律剥离（避免与统一文献表重复；文献表永远只有一份）
export function stripEmbeddedReferences(md = '') {
  const lines = String(md).split('\n');
  const out = [];
  let skipping = false;
  for (const line of lines) {
    const h = line.match(/^(#{1,6})\s*(.+)$/);
    if (h) {
      const title = h[2].replace(/[*_`]/g, '').trim();
      const isRefsHeading = /^(参考文献|references|bibliography)\s*$/i.test(title);
      if (isRefsHeading) { skipping = true; continue; }
      if (skipping) {
        // 参考文献节之后若又出现同级或更高级标题，则恢复收录
        skipping = false;
      }
    }
    if (skipping) {
      // 跳过文献列表行（[n] 开头）与空行；若遇到正文段落则视为参考文献节结束
      if (/^\s*\[\d+\]/.test(line) || !line.trim() || /^\s{2,}/.test(line)) continue;
      skipping = false;
    }
    out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// 统一文献表：优先用 S8 产物的格式化列表，但与文献库条目数对不上时以库为准重生成，
// 避免“补了文献但 S8 没重做”导致终稿漏排。S8 里的“文献结构说明/核验状态”不进入正文。
export function buildReferenceSection(projectId, meta = {}) {
  const style = meta.citationStyle || 'GB/T 7714';
  const refs = getRefs(projectId);
  const s8 = getArtifact(projectId, 's8') || '';
  const list = extractRefList(s8);
  const listed = (list.match(/^\s*\[\d+\]/gm) || []).length;
  if (list && listed === refs.length) return list;
  return refs.length ? formatAll(refs, style) : '';
}

function extractRefList(s8 = '') {
  const lines = String(s8).split('\n');
  const picked = [];
  let started = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (/^#{1,6}\s/.test(line)) {
      if (started) break; // 遇到下一个标题即结束文献列表
      if (/参考文献|references/i.test(line)) { started = true; continue; }
      continue;
    }
    if (!started) continue;
    if (/^\[\d+\]/.test(line) || /^[A-Z\u4e00-\u9fff].*[.。]\s/.test(line)) { picked.push(line); continue; }
    break; // 首个非文献行即结束（如“文献结构说明”正文）
  }
  return picked.length ? picked.join('\n') : '';
}

export function exportMarkdown(projectId, opts = {}) {
  const { markdown, stats } = assemble(projectId, opts);
  return writeExport(projectId, 'paper.md', markdown, stats);
}

export function exportHtml(projectId, opts = {}) {
  const { markdown, stats } = assemble(projectId, opts);
  const html = `<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8"><title>${escapeHtml(unescapeMd(projectId))}</title><style>
${HTML_CSS}
</style></head><body><article class="paper">${mdToHtml(markdown, projectId)}</article></body></html>`;
  return writeExport(projectId, 'paper.html', html, stats);
}

export async function exportDocx(projectId, opts = {}) {
  const { markdown, stats } = assemble(projectId, opts);
  const doc = new Document({
    styles: { default: { document: { run: { font: 'Times New Roman', size: 24 } } } },
    numbering: { config: [{ reference: 'ordered', levels: [{ level: 0, format: 'decimal', text: '%1.', alignment: AlignmentType.START }] }] },
    sections: [{ properties: {}, children: mdToDocxBlocks(markdown, projectId) }],
  });
  const buffer = await Packer.toBuffer(doc);
  const out = outPath(projectId, 'paper.docx');
  fs.writeFileSync(out, buffer);
  logEvent(projectId, 'export', { fmt: 'docx', bytes: buffer.length }, 'system');
  return { path: out, bytes: buffer.length, stats };
}

export function exportBibtex(projectId) {
  const refs = getRefs(projectId);
  return writeExport(projectId, 'references.bib', toBibtex(refs), { refs: refs.length });
}

export function exportJson(projectId) {
  const project = getProject(projectId);
  const data = {
    project: { id: project.id, name: project.name, meta: project.meta, stageId: project.stageId, stageStatus: project.stageStatus },
    artifacts: Object.fromEntries(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9'].map(s => [s, getArtifact(projectId, s)]).filter(([, v]) => v)),
    refs: getRefs(projectId),
  };
  return writeExport(projectId, 'project.json', JSON.stringify(data, null, 2), {});
}

function writeExport(projectId, filename, content, stats) {
  const out = outPath(projectId, filename);
  fs.writeFileSync(out, content, 'utf8');
  logEvent(projectId, 'export', { fmt: path.extname(filename), bytes: Buffer.byteLength(content) }, 'system');
  return { path: out, bytes: Buffer.byteLength(content), stats };
}
function outPath(projectId, filename) {
  const dir = projectPaths(projectId).exports;
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, filename);
}

// ---------- Markdown 子集转换 ----------
function unescapeMd(s) { return String(s); }
function escapeHtml(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

const HTML_CSS = `
body{background:#f2f4f7;font-family:"Noto Serif SC",Georgia,serif;color:#1f2430;margin:0;padding:32px;}
.paper{max-width:820px;margin:0 auto;background:#fff;padding:56px 64px;border-radius:12px;box-shadow:0 1px 4px rgba(31,36,48,.08);line-height:1.8;}
h1{font-size:24px;border-bottom:2px solid #e8eaf0;padding-bottom:12px;}
h2{font-size:19px;margin-top:32px;}h3{font-size:16px;}
table{border-collapse:collapse;width:100%;margin:16px 0;font-size:14px;}
th,td{border:1px solid #d9dde6;padding:8px 10px;text-align:left;}
th{background:#f2f4f7;}
blockquote{border-left:3px solid #c9cfdd;margin:0;padding:4px 16px;color:#5a6172;}
code{background:#f2f4f7;padding:2px 5px;border-radius:4px;font-size:.92em;}
figure{text-align:center;margin:16px 0;}
figure img{max-width:84%;height:auto;}
figcaption{color:#5a6172;font-size:12.5px;margin-top:6px;}
figure{text-align:center;margin:16px 0;}
figure img{max-width:84%;height:auto;}
figcaption{color:#5a6172;font-size:12.5px;margin-top:6px;}
@media print{body{background:#fff;padding:0}.paper{box-shadow:none;padding:0;border-radius:0}}
`;

export function mdToHtml(md = '', projectId = null) {
  const lines = md.split('\n');
  const out = [];
  let inList = false, tableBuf = [];
  const inline = s => escapeHtml(s)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
  // 图片：![](figures/xxx.png) → 从项目目录读取内嵌 base64；非项目图或未渲图显式标注
  const imgTag = (alt, rel) => {
    const name = rel.replace(/^.*figures\//, '').replace(/\.png$/, '');
    const fig = projectId ? getFigure(projectId, name) : null;
    if (!fig) return `<p style="color:#C4402F">[缺图: ${escapeHtml(rel)}]</p>`;
    const b64 = fs.readFileSync(fig.png).toString('base64');
    return `<figure><img src="data:image/png;base64,${b64}" alt="${escapeHtml(alt)}"/><figcaption>图 ${escapeHtml(alt)}</figcaption></figure>`;
  };
  const flushTable = () => {
    if (!tableBuf.length) return;
    const rows = tableBuf.filter(r => !/^\s*\|[\s:|-]+\|\s*$/.test(r)).map(r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()));
    if (rows.length) {
      out.push('<table><thead><tr>' + rows[0].map(c => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>');
      for (const r of rows.slice(1)) out.push('<tr>' + r.map(c => `<td>${inline(c)}</td>`).join('') + '</tr>');
      out.push('</tbody></table>');
    }
    tableBuf = [];
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^\s*\|.*\|\s*$/.test(line)) { tableBuf.push(line); continue; }
    const imgM = line.match(/^!\[([^\]]*)\]\(([^)]+)\)\s*$/);
    if (imgM) { if (inList) { out.push('</ul>'); inList = false; } out.push(imgTag(imgM[1] || '', imgM[2])); continue; }
    flushTable();
    if (/^#{1,6}\s/.test(line)) { const level = line.match(/^#+/)[0].length; out.push(`<h${level}>${inline(line.replace(/^#+\s*/, ''))}</h${level}>`); continue; }
    if (/^\s*[-*+]\s+/.test(line)) { if (!inList) { out.push('<ul>'); inList = true; } out.push(`<li>${inline(line.replace(/^\s*[-*+]\s+/, ''))}</li>`); continue; }
    if (/^\s*\d+\.\s+/.test(line)) { if (!inList) { out.push('<ol>'); inList = true; } out.push(`<li>${inline(line.replace(/^\s*\d+\.\s+/, ''))}</li>`); continue; }
    if (inList) { out.push('</ul>'); inList = false; }
    if (/^>\s?/.test(line)) { out.push(`<blockquote>${inline(line.replace(/^>\s?/, ''))}</blockquote>`); continue; }
    if (/^---+$/.test(line)) { out.push('<hr>'); continue; }
    if (!line.trim()) continue;
    out.push(`<p>${inline(line)}</p>`);
  }
  flushTable();
  if (inList) out.push('</ul>');
  return out.join('\n');
}

function mdToDocxBlocks(md = '', projectId = null) {
  const blocks = [];
  const lines = md.split('\n');
  let tableBuf = [];
  const imgFigure = (alt, rel) => {
    const name = rel.replace(/^.*figures\//, '').replace(/\.png$/, '');
    const fig = projectId ? getFigure(projectId, name) : null;
    if (!fig) {
      blocks.push(new Paragraph({ children: [new TextRun({ text: `[缺图: ${rel}]`, color: 'C4402F' })], alignment: AlignmentType.CENTER }));
      return;
    }
    const data = fs.readFileSync(fig.png);
    // 300dpi 出图：宽固定 600px 显示宽，高按图片比例（解析 PNG IHDR 拿真实尺寸）
    const w = data.readUInt32BE(16), h = data.readUInt32BE(20);
    const dispW = 600, dispH = Math.round(h * dispW / w);
    blocks.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 160, after: 80 },
      children: [new ImageRun({ type: 'png', data, transformation: { width: dispW, height: dispH } })],
    }));
    if (alt) blocks.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 160 },
      children: [new TextRun({ text: `图 ${alt}`, size: 21, color: '5A6172' })],
    }));
  };
  const runs = (s) => {
    const parts = [];
    const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
    let last = 0, m;
    while ((m = re.exec(s))) {
      if (m.index > last) parts.push(new TextRun(s.slice(last, m.index)));
      const t = m[0];
      if (t.startsWith('**')) parts.push(new TextRun({ text: t.slice(2, -2), bold: true }));
      else if (t.startsWith('`')) parts.push(new TextRun({ text: t.slice(1, -1), font: 'Consolas' }));
      else parts.push(new TextRun({ text: t.slice(1, -1), italics: true }));
      last = m.index + t.length;
    }
    if (last < s.length) parts.push(new TextRun(s.slice(last)));
    return parts.length ? parts : [new TextRun(s)];
  };
  const flushTable = () => {
    if (!tableBuf.length) return;
    const rows = tableBuf.filter(r => !/^\s*\|[\s:|-]+\|\s*$/.test(r)).map(r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()));
    if (rows.length) {
      blocks.push(new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: rows.map((r, i) => new TableRow({
          children: r.map(c => new TableCell({
            shading: i === 0 ? { fill: 'F2F4F7' } : undefined,
            children: [new Paragraph({ children: runs(c) })],
          })),
        })),
      }));
    }
    tableBuf = [];
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^\s*\|.*\|\s*$/.test(line)) { tableBuf.push(line); continue; }
    const imgM = line.match(/^!\[([^\]]*)\]\(([^)]+)\)\s*$/);
    if (imgM) { flushTable(); imgFigure(imgM[1] || '', imgM[2]); continue; }
    flushTable();
    if (/^#\s/.test(line)) { blocks.push(new Paragraph({ text: line.replace(/^#\s*/, ''), heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER })); continue; }
    if (/^##\s/.test(line)) { blocks.push(new Paragraph({ text: line.replace(/^##\s*/, ''), heading: HeadingLevel.HEADING_2 })); continue; }
    if (/^###\s/.test(line)) { blocks.push(new Paragraph({ text: line.replace(/^###\s*/, ''), heading: HeadingLevel.HEADING_3 })); continue; }
    if (/^####+\s/.test(line)) { blocks.push(new Paragraph({ text: line.replace(/^####+\s*/, ''), heading: HeadingLevel.HEADING_4 })); continue; }
    if (/^>\s?/.test(line)) { blocks.push(new Paragraph({ children: runs(line.replace(/^>\s?/, '')), indent: { left: 480 } })); continue; }
    if (/^\s*[-*+]\s+/.test(line)) { blocks.push(new Paragraph({ children: runs(line.replace(/^\s*[-*+]\s+/, '')), bullet: { level: 0 } })); continue; }
    if (/^\s*\d+\.\s+/.test(line)) { blocks.push(new Paragraph({ children: runs(line.replace(/^\s*\d+\.\s+/, '')), numbering: { reference: 'ordered', level: 0 } })); continue; }
    if (/^---+$/.test(line) || !line.trim()) continue;
    blocks.push(new Paragraph({ children: runs(line), spacing: { after: 120 } }));
  }
  flushTable();
  return blocks;
}

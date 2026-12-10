// web/src/md.js — 前端迷你 Markdown 渲染（与后端导出同构的子集）
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function inline(s) {
  return esc(s)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

export function mdToHtml(md = '') {
  const out = [];
  let inList = false, table = [];
  const flush = () => {
    if (!table.length) return;
    const rows = table.filter(r => !/^\s*\|[\s:|-]+\|\s*$/.test(r)).map(r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()));
    if (rows.length) {
      out.push('<table><thead><tr>' + rows[0].map(c => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>');
      rows.slice(1).forEach(r => out.push('<tr>' + r.map(c => `<td>${inline(c)}</td>`).join('') + '</tr>'));
      out.push('</tbody></table>');
    }
    table = [];
  };
  for (const raw of md.split('\n')) {
    const line = raw.trimEnd();
    if (/^\s*\|.*\|\s*$/.test(line)) { table.push(line); continue; }
    flush();
    if (/^#{1,6}\s/.test(line)) { const l = line.match(/^#+/)[0].length; out.push(`<h${l}>${inline(line.replace(/^#+\s*/, ''))}</h${l}>`); continue; }
    if (/^\s*[-*+]\s+/.test(line)) { if (!inList) { out.push('<ul>'); inList = true; } out.push(`<li>${inline(line.replace(/^\s*[-*+]\s+/, ''))}</li>`); continue; }
    if (/^\s*\d+\.\s+/.test(line)) { if (!inList) { out.push('<ol>'); inList = true; } out.push(`<li>${inline(line.replace(/^\s*\d+\.\s+/, ''))}</li>`); continue; }
    if (inList) { out.push('</ul>'); inList = false; }
    if (/^>\s?/.test(line)) { out.push(`<blockquote>${inline(line.replace(/^>\s?/, ''))}</blockquote>`); continue; }
    if (/^---+$/.test(line)) { out.push('<hr>'); continue; }
    if (!line.trim()) continue;
    out.push(`<p>${inline(line)}</p>`);
  }
  flush();
  if (inList) out.push('</ul>');
  return out.join('\n');
}

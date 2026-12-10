// core/parse.mjs — PDF / DOCX / TXT 文本抽取（供文献入库与精读使用）
import fs from 'node:fs';
import path from 'node:path';
import mammoth from 'mammoth';

let pdfjs = null;
async function loadPdfjs() {
  if (pdfjs) return pdfjs;
  // Node 环境使用 legacy 构建（内置 fake worker，无需浏览器）
  pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  return pdfjs;
}

export async function parseFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.txt' || ext === '.md') {
    return { kind: 'text', pages: 1, text: fs.readFileSync(filePath, 'utf8') };
  }
  if (ext === '.docx') {
    const r = await mammoth.extractRawText({ path: filePath });
    return { kind: 'docx', pages: 1, text: r.value };
  }
  if (ext === '.pdf') {
    const pdfjsLib = await loadPdfjs();
    const data = new Uint8Array(fs.readFileSync(filePath));
    const doc = await pdfjsLib.getDocument({ data, useSystemFonts: true }).promise;
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      pages.push(content.items.map(it => it.str).join(' '));
    }
    const text = pages.map((t, i) => `\n[第 ${i + 1} 页]\n${t}`).join('\n');
    return { kind: 'pdf', pages: doc.numPages, text, meta: { title: (await doc.getMetadata()).info?.Title || '' } };
  }
  throw new Error(`不支持的文件类型：${ext}（支持 pdf / docx / txt / md）`);
}

// 从论文文本中抽取“头部区域”（标题/作者/摘要），供证据卡与精读使用
export function extractHead(text, maxChars = 3000) {
  return text.replace(/\s+/g, ' ').slice(0, maxChars);
}

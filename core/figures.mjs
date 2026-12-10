// core/figures.mjs — 图表域层：spec 定义 → matplotlib 渲染 PNG → 项目目录管理
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { projectPaths } from './paths.mjs';
import { logEvent, getProject } from './store.mjs';

const TYPES = ['bar', 'hbar', 'line', 'pie', 'scatter', 'group_table'];

export function figuresDir(projectId) {
  const dir = path.join(projectPaths(projectId).artifacts, 'figures');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function listFigures(projectId) {
  const dir = figuresDir(projectId);
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.png'));
  return files.map(f => {
    const specFile = path.join(dir, f.replace('.png', '.json'));
    let spec = null;
    try { spec = JSON.parse(fs.readFileSync(specFile, 'utf8')); } catch { /* 无 spec 的手工图 */ }
    const stat = fs.statSync(path.join(dir, f));
    return { file: f, name: f.replace('.png', ''), caption: spec?.caption || '', type: spec?.type || '-', bytes: stat.size, at: stat.mtime.toISOString(), spec };
  }).sort((a, b) => b.at.localeCompare(a.at));
}

export function getFigure(projectId, name) {
  const dir = figuresDir(projectId);
  const png = path.join(dir, `${name}.png`);
  if (!fs.existsSync(png)) return null;
  let spec = null;
  try { spec = JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf8')); } catch { }
  return { name, dir, png, spec };
}

export function createFigure(projectId, spec) {
  const project = getProject(projectId);
  if (!project) throw new Error(`项目不存在: ${projectId}`);
  const type = spec.type || 'bar';
  if (!TYPES.includes(type)) throw new Error(`未知图表类型: ${type}（支持 ${TYPES.join('/')}）`);
  if (!spec.series?.length && type !== 'group_table') throw new Error('series 不能为空');
  const name = (spec.name || `fig-${Date.now().toString(36)}`).replace(/[^\w-]/g, '-').slice(0, 60);
  const full = { ...spec, type, name, caption: spec.caption || '' };

  const dir = figuresDir(projectId);
  const specFile = path.join(dir, `${name}.json`);
  const pngFile = path.join(dir, `${name}.png`);
  const tmpSpec = path.join(dir, `.${name}.tmp.json`);
  fs.writeFileSync(tmpSpec, JSON.stringify(full), 'utf8');

  return new Promise((resolve, reject) => {
    execFile('python', [path.resolve('scripts/render_figure.py'), tmpSpec, pngFile], { cwd: process.cwd() },
      (err, stdout, stderr) => {
        fs.rmSync(tmpSpec, { force: true });
        if (err) return reject(new Error(`渲染失败：${(stderr || err.message).slice(0, 300)}`));
        fs.writeFileSync(specFile, JSON.stringify(full, null, 2), 'utf8');
        logEvent(projectId, 'figure.create', { name, type, actor: 'user' });
        resolve({ name, file: `${name}.png`, path: pngFile, caption: full.caption, type, markdown: `![${full.caption || name}](figures/${name}.png)` });
      });
  });
}

export function deleteFigure(projectId, name) {
  const dir = figuresDir(projectId);
  for (const f of [`${name}.png`, `${name}.json`]) {
    try { fs.rmSync(path.join(dir, f)); } catch { /* 已不存在 */ }
  }
  logEvent(projectId, 'figure.delete', { name });
  return { deleted: name };
}

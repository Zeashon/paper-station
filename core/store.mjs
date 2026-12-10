// core/store.mjs — 项目仓储：JSON 文件 + 原子写 + 版本快照 + 事件审计
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PROJECTS_DIR, projectPaths } from './paths.mjs';
import { STAGES, stageById } from './stages.mjs';

// ---------- 基础 IO ----------
function readJSON(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJSON(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}
function newId(prefix) {
  return `${prefix}-${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
}
function nowIso() { return new Date().toISOString(); }

// ---------- 项目 ----------
export function listProjects() {
  if (!fs.existsSync(PROJECTS_DIR)) return [];
  return fs.readdirSync(PROJECTS_DIR)
    .filter(d => fs.statSync(path.join(PROJECTS_DIR, d)).isDirectory() && fs.existsSync(path.join(PROJECTS_DIR, d, 'project.json')))
    .map(d => {
      const p = readJSON(path.join(PROJECTS_DIR, d, 'project.json'), {});
      const confirmed = Object.values(p.stageStatus || {}).filter(s => s.status === 'confirmed').length;
      return { id: p.id, name: p.name, meta: p.meta, stageId: p.stageId, updatedAt: p.updatedAt, createdAt: p.createdAt, progress: { confirmed, total: STAGES.length } };
    })
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export function createProject({ name, meta = {}, forms = {} }) {
  const id = newId('p');
  const paths = projectPaths(id);
  for (const d of [paths.dir, paths.artifacts, paths.versions, path.dirname(paths.refs), paths.evidence, paths.exports]) {
    fs.mkdirSync(d, { recursive: true });
  }
  // S0 立项表单与 meta 保持同源（新建时同步初始化）
  if (meta.paperType) {
    forms.s0 = {
      paperType: meta.paperType, paradigm: meta.paradigm || '', discipline: meta.discipline || '', language: meta.language || 'zh',
      venue: meta.venue || '', citationStyle: meta.citationStyle || 'GB/T 7714',
      wordTarget: String(meta.wordTarget || 8000), notes: '',
      ...(forms.s0 || {}),
    };
  }
  const project = {
    id, name: name || '未命名论文项目', meta, forms,
    stageId: 's0', stageStatus: {},
    createdAt: nowIso(), updatedAt: nowIso(),
  };
  writeJSON(paths.project, project);
  writeJSON(paths.refs, []);
  logEvent(id, 'project.create', { name }, 'system');
  return getProject(id);
}

export function getProject(id) {
  const paths = projectPaths(id);
  const project = readJSON(paths.project);
  if (!project) return null;
  return { ...project, _stages: STAGES };
}

// 有效元数据 = meta 被 S0 表单覆盖（用户后改 S0 应立即影响门禁与导出，避免两份数据漂移）
export function effectiveMeta(project) {
  const base = project?.meta || {};
  const s0 = project?.forms?.s0 || {};
  const out = { ...base };
  for (const k of ['paperType', 'paradigm', 'discipline', 'language', 'venue', 'citationStyle', 'wordTarget']) {
    const v = s0[k];
    if (v === undefined || v === null || String(v).trim() === '') continue;
    out[k] = k === 'wordTarget' ? Number(v) || base[k] : v;
  }
  return out;
}

export function updateProject(id, patch) {
  const paths = projectPaths(id);
  const project = readJSON(paths.project);
  if (!project) throw new Error(`项目不存在: ${id}`);
  // forms 深一层合并：{ s1: {a:1} } 不冲掉 s1 的其他字段
  const forms = { ...(project.forms || {}) };
  for (const [sid, fields] of Object.entries(patch.forms || {})) {
    forms[sid] = { ...(forms[sid] || {}), ...fields };
  }
  const next = {
    ...project,
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.meta ? { meta: { ...(project.meta || {}), ...patch.meta } } : {}),
    ...(patch.forms ? { forms } : {}),
    ...(patch.stageId ? { stageId: patch.stageId } : {}),
    updatedAt: nowIso(),
  };
  writeJSON(paths.project, next);
  logEvent(id, 'project.update', { keys: Object.keys(patch) });
  return getProject(id);
}

export function deleteProject(id) {
  const dir = projectDirSafe(id);
  fs.rmSync(dir, { recursive: true, force: true });
  return { deleted: id };
}
function projectDirSafe(id) {
  if (!/^[a-z0-9-]+$/i.test(id)) throw new Error('非法项目 ID');
  return projectPaths(id).dir;
}

// ---------- 阶段表单与产物 ----------
export function validateStage(id, stageId) {
  const stage = stageById(stageId);
  const project = getProject(id);
  if (!stage || !project) return { ok: false, missing: ['阶段或项目不存在'] };
  const data = project.forms?.[stageId] || {};
  const missing = (stage.required || []).filter(k => !String(data[k] ?? '').trim())
    .map(k => (stage.fields || []).find(f => f.key === k)?.label || k);
  if (stage.artifact) {
    const art = getArtifact(id, stageId);
    if (!art.trim()) missing.push(`产物 ${stage.artifact} 未填写`);
  }
  return { ok: missing.length === 0, missing };
}

export function getArtifact(id, stageId) {
  const stage = stageById(stageId);
  if (!stage?.artifact) return '';
  const file = path.join(projectPaths(id).artifacts, stage.artifact);
  try { return fs.readFileSync(file, 'utf8'); } catch { return ''; }
}

export function putArtifact(id, stageId, text, actor = 'gui') {
  const stage = stageById(stageId);
  if (!stage?.artifact) throw new Error(`阶段 ${stageId} 没有产物文件`);
  const paths = projectPaths(id);
  const file = path.join(paths.artifacts, stage.artifact);
  const prev = getArtifact(id, stageId);
  if (prev.trim()) {
    const snap = path.join(paths.versions, `${stage.artifact}.${Date.now().toString(36)}.md`);
    fs.mkdirSync(paths.versions, { recursive: true });
    fs.writeFileSync(snap, prev, 'utf8');
  }
  fs.mkdirSync(paths.artifacts, { recursive: true });
  fs.writeFileSync(file, text ?? '', 'utf8');
  logEvent(id, 'artifact.put', { stage: stageId, bytes: (text || '').length, actor });
  return { stage: stageId, bytes: (text || '').length };
}

export function listArtifactVersions(id, stageId) {
  const stage = stageById(stageId);
  if (!stage?.artifact) return [];
  const dir = projectPaths(id).versions;
  try {
    return fs.readdirSync(dir).filter(f => f.startsWith(stage.artifact + '.')).map(f => {
      const stat = fs.statSync(path.join(dir, f));
      return { file: f, bytes: stat.size, at: stat.mtime.toISOString() };
    }).sort((a, b) => b.at.localeCompare(a.at));
  } catch { return []; }
}

export function confirmStage(id, stageId, gateReport = null) {
  const stage = stageById(stageId);
  const project = getProject(id);
  if (!stage || !project) throw new Error('阶段或项目不存在');
  const check = validateStage(id, stageId);
  if (!check.ok) {
    const err = new Error(`阶段前置不满足：${check.missing.join('；')}`);
    err.code = 'STAGE_PREREQ';
    err.missing = check.missing;
    throw err;
  }
  const status = project.stageStatus || {};
  status[stageId] = { status: 'confirmed', at: nowIso(), gates: gateReport };
  const idx = STAGES.findIndex(s => s.id === stageId);
  const nextStage = STAGES[idx + 1];
  const patch = { stageStatus: status };
  if (nextStage) patch.stageId = nextStage.id;
  const paths = projectPaths(id);
  const next = { ...project, ...patch, updatedAt: nowIso() };
  writeJSON(paths.project, next);
  logEvent(id, 'stage.confirm', { stage: stageId, next: nextStage?.id || '完成' });
  return { stage: stageId, confirmed: true, next: nextStage?.id || null, project: getProject(id) };
}

export function resetStage(id, stageId) {
  const project = getProject(id);
  if (!project) throw new Error('项目不存在');
  const status = { ...(project.stageStatus || {}) };
  delete status[stageId];
  writeJSON(projectPaths(id).project, { ...project, stageStatus: status, stageId, updatedAt: nowIso() });
  logEvent(id, 'stage.reset', { stage: stageId });
  return getProject(id);
}

// ---------- 文献库 ----------
export function getRefs(id) {
  return readJSON(projectPaths(id).refs, []);
}
export function addRef(id, ref) {
  const refs = getRefs(id);
  const entry = {
    id: newId('r'), doi: ref.doi || '', title: ref.title || '', authors: ref.authors || [],
    year: ref.year || null, venue: ref.venue || '', type: ref.type || 'journal',
    tags: ref.tags || [], status: 'included', verified: null, addedAt: nowIso(),
  };
  refs.push(entry);
  writeJSON(projectPaths(id).refs, refs);
  logEvent(id, 'ref.add', { title: entry.title });
  return entry;
}
export function updateRef(id, refId, patch) {
  const refs = getRefs(id);
  const i = refs.findIndex(r => r.id === refId);
  if (i < 0) throw new Error(`文献不存在: ${refId}`);
  refs[i] = { ...refs[i], ...patch };
  writeJSON(projectPaths(id).refs, refs);
  return refs[i];
}
export function deleteRef(id, refId) {
  const refs = getRefs(id).filter(r => r.id !== refId);
  writeJSON(projectPaths(id).refs, refs);
  return { deleted: refId };
}

// ---------- 证据卡 ----------
export function getEvidence(id) {
  const dir = projectPaths(id).evidence;
  try {
    return fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => readJSON(path.join(dir, f), null)).filter(Boolean);
  } catch { return []; }
}
export function addEvidenceCard(id, card) {
  const dir = projectPaths(id).evidence;
  fs.mkdirSync(dir, { recursive: true });
  const entry = {
    id: newId('e'), refId: card.refId || null, refTitle: card.refTitle || '',
    question: card.question || '', method: card.method || '', data: card.data || '',
    finding: card.finding || '', limitation: card.limitation || '', quotable: card.quotable || '',
    tags: card.tags || [], createdAt: nowIso(),
  };
  writeJSON(path.join(dir, `${entry.id}.json`), entry);
  logEvent(id, 'evidence.add', { refTitle: entry.refTitle });
  return entry;
}
export function deleteEvidenceCard(id, cardId) {
  const file = path.join(projectPaths(id).evidence, `${cardId}.json`);
  try { fs.rmSync(file); } catch { /* 已不存在 */ }
  return { deleted: cardId };
}

// ---------- 审计事件 ----------
export function logEvent(id, action, detail = {}, actor = 'gui') {
  try {
    const file = projectPaths(id).events;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, JSON.stringify({ ts: nowIso(), actor, action, ...detail }) + '\n', 'utf8');
  } catch { /* 审计失败不阻塞主流程 */ }
}
export function getEvents(id, limit = 100) {
  try {
    const lines = fs.readFileSync(projectPaths(id).events, 'utf8').trim().split('\n').filter(Boolean);
    return lines.slice(-limit).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch { return []; }
}

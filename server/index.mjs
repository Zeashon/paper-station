// server/index.mjs — HTTP 入口：REST + SSE + 静态托管（Vue 构建产物）
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { exec } from 'node:child_process';
import {
  paths, STAGES, PAPER_TYPES, PARADIGMS, DISCIPLINES, CITATION_STYLES, SOURCE_REPOS, SKILLS, skillsForStage, GATES,
  listProjects, createProject, getProject, updateProject, deleteProject,
  validateStage, getArtifact, putArtifact, listArtifactVersions, confirmStage, resetStage,
  getRefs, addRef, updateRef, deleteRef, getEvidence, addEvidenceCard, deleteEvidenceCard, getEvents,
  runGate, runStageGates, getSettings, saveSettings, isConfigured, testConnection,
  verifyDoi, checkProjectRefs, importRefsFromText, parseFile, runAction, buildPromptPackage, searchRefs,
  listFigures, getFigure, createFigure, deleteFigure,
  projectNetwork, deepResearch, readDeepReport,
  exportMarkdown, exportHtml, exportDocx, exportBibtex, exportJson,
} from '../core/index.mjs';

const PORT = Number(process.env.PORT || 8790);
const VERSION = '1.5.0';

const app = express();
app.use(express.json({ limit: '4mb' }));

const wrap = fn => (req, res) => {
  Promise.resolve(fn(req, res)).catch(err => {
    const status = err.code === 'MODEL_NOT_CONFIGURED' ? 503 : (err.code === 'STAGE_PREREQ' ? 422 : 500);
    res.status(status).json({ error: { code: err.code || 'INTERNAL', message: err.message, ...(err.missing ? { missing: err.missing } : {}) } });
  });
};

// ---------- 健康与元数据（智能体可用 /api/meta 发现全部接口契约）----------
app.get('/api/health', (req, res) => res.json({ ok: true, version: VERSION, modelConfigured: isConfigured(), projects: listProjects().length }));
app.get('/api/meta', (req, res) => res.json({
  version: VERSION,
  stages: STAGES.map(s => ({ ...s, actions: skillsForStage(s.id).map(a => ({ id: a.id, name: a.name, desc: a.desc, output: a.output, source: SOURCE_REPOS[a.source]?.repo })), gates: s.gates })),
  gates: Object.keys(GATES),
  skills: Object.entries(SKILLS).map(([id, s]) => ({ id, name: s.name, stage: s.stage, output: s.output, source: SOURCE_REPOS[s.source]?.repo })),
  sources: SOURCE_REPOS,
  paperTypes: PAPER_TYPES, paradigms: PARADIGMS, disciplines: DISCIPLINES, citationStyles: CITATION_STYLES,
  endpoints: ENDPOINT_INDEX,
}));

// ---------- 设置 ----------
app.get('/api/settings', (req, res) => {
  const s = getSettings();
  res.json({ ...s, apiKey: s.apiKey ? '***已配置***' : '', apiKeySet: Boolean(s.apiKey) });
});
app.put('/api/settings', (req, res) => {
  const body = { ...req.body };
  if (body.apiKey === '***已配置***' || body.apiKey === '') delete body.apiKey;
  const s = saveSettings(body);
  res.json({ ...s, apiKey: s.apiKey ? '***已配置***' : '', apiKeySet: Boolean(s.apiKey) });
});
app.post('/api/settings/test', wrap(async (req, res) => res.json(await testConnection())));

// ---------- 项目 ----------
app.get('/api/projects', (req, res) => res.json(listProjects()));
app.post('/api/projects', (req, res) => {
  const { name, meta = {}, forms = {} } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: '项目名称不能为空' } });
  res.status(201).json(createProject({ name: String(name).trim(), meta, forms }));
});
app.get('/api/projects/:id', wrap(async (req, res) => {
  const p = getProject(req.params.id);
  if (!p) return res.status(404).json({ error: { code: 'NOT_FOUND', message: '项目不存在' } });
  res.json(p);
}));
app.patch('/api/projects/:id', wrap(async (req, res) => res.json(updateProject(req.params.id, req.body || {}))));
app.delete('/api/projects/:id', wrap(async (req, res) => res.json(deleteProject(req.params.id))));

// ---------- 阶段与产物 ----------
app.get('/api/projects/:id/validate/:sid', wrap(async (req, res) => res.json(validateStage(req.params.id, req.params.sid))));
app.get('/api/projects/:id/artifacts/:sid', wrap(async (req, res) => res.json({ stage: req.params.sid, text: getArtifact(req.params.id, req.params.sid) })));
app.put('/api/projects/:id/artifacts/:sid', wrap(async (req, res) => res.json(putArtifact(req.params.id, req.params.sid, String(req.body?.text ?? ''), 'gui'))));
app.get('/api/projects/:id/versions/:sid', wrap(async (req, res) => res.json(listArtifactVersions(req.params.id, req.params.sid))));
app.post('/api/projects/:id/stages/:sid/confirm', wrap(async (req, res) => res.json(confirmStage(req.params.id, req.params.sid, req.body?.gates ?? null))));
app.post('/api/projects/:id/stages/:sid/reset', wrap(async (req, res) => res.json(resetStage(req.params.id, req.params.sid))));

// ---------- 质量门 ----------
app.get('/api/projects/:id/gates', wrap(async (req, res) => {
  const { stage, gate, online } = req.query;
  if (gate) return res.json(runGate(req.params.id, gate, { online: online === '1' }));
  if (stage) return res.json(runStageGates(req.params.id, stage, { online: online === '1' }));
  res.json({ gates: Object.keys(GATES) });
}));

// ---------- 文献库 ----------
app.get('/api/projects/:id/refs', wrap(async (req, res) => res.json(getRefs(req.params.id))));
app.post('/api/projects/:id/refs', wrap(async (req, res) => res.status(201).json(addRef(req.params.id, req.body || {}))));
app.patch('/api/projects/:id/refs/:rid', wrap(async (req, res) => res.json(updateRef(req.params.id, req.params.rid, req.body || {}))));
app.delete('/api/projects/:id/refs/:rid', wrap(async (req, res) => res.json(deleteRef(req.params.id, req.params.rid))));
app.post('/api/projects/:id/refs/import', wrap(async (req, res) => res.json(importRefsFromText(req.params.id, String(req.body?.text ?? '')))));
app.post('/api/projects/:id/refs/check', wrap(async (req, res) => res.json(await checkProjectRefs(req.params.id, { limit: Number(req.body?.limit) || 30 }))));
app.get('/api/projects/:id/refs/network', wrap(async (req, res) => res.json(await projectNetwork(req.params.id, {
  refId: req.query.ref || null, topRefs: Number(req.query.top) || 5, limit: Number(req.query.limit) || 10,
}))));

// ---------- 深度调研闭环 ----------
app.post('/api/projects/:id/research/deep', wrap(async (req, res) => {
  const b = req.body || {};
  res.json(await deepResearch(req.params.id, {
    topic: String(b.topic || ''), keywords: String(b.keywords || ''), fromYear: b.fromYear ? Number(b.fromYear) : null,
    per: Number(b.per) || 6, top: Number(b.top) || 12, add: Number(b.add) || 0,
  }));
}));
app.get('/api/projects/:id/research/report', wrap(async (req, res) => {
  const text = readDeepReport(req.params.id);
  if (!text) return res.status(404).json({ error: { code: 'NOT_FOUND', message: '尚无深度调研报告' } });
  res.json({ file: 'artifacts/deep-research.md', text });
}));

// ---------- 图表 ----------
app.get('/api/projects/:id/figures', wrap(async (req, res) => res.json(listFigures(req.params.id))));
app.post('/api/projects/:id/figures', wrap(async (req, res) => {
  const r = await createFigure(req.params.id, req.body || {});
  res.status(201).json(r);
}));
app.delete('/api/projects/:id/figures/:name', wrap(async (req, res) => res.json(deleteFigure(req.params.id, req.params.name))));
app.get('/api/projects/:id/figures/:name/render', wrap(async (req, res) => {
  const fig = getFigure(req.params.id, req.params.name);
  if (!fig) return res.status(404).json({ error: { code: 'NOT_FOUND', message: '图表不存在' } });
  res.type('png').send(fs.readFileSync(fig.png));
}));

// ---------- 证据卡 ----------
app.get('/api/projects/:id/evidence', wrap(async (req, res) => res.json(getEvidence(req.params.id))));
app.post('/api/projects/:id/evidence', wrap(async (req, res) => res.status(201).json(addEvidenceCard(req.params.id, req.body || {}))));
app.delete('/api/projects/:id/evidence/:eid', wrap(async (req, res) => res.json(deleteEvidenceCard(req.params.id, req.params.eid))));

// ---------- 审计 ----------
// ---------- 联网文献检索（CrossRef） ----------
app.get('/api/refs/search', wrap(async (req, res) => {
  const { query, year, to, rows } = req.query;
  if (!query) return res.status(400).json({ error: { code: 'BAD_REQUEST', message: '缺少 query 参数' } });
  res.json(await searchRefs(String(query), { rows, fromYear: year, toYear: to }));
}));

// ---------- 在资源管理器中打开项目/导出目录（本地仪） ----------
app.post('/api/open-folder', wrap(async (req, res) => {
  const { projectId, what = 'project' } = req.body || {};
  const p = getProject(projectId);
  if (!p) return res.status(404).json({ error: { code: 'NOT_FOUND', message: '项目不存在' } });
  const paths2 = paths.projectPaths(projectId);
  const dir = what === 'exports' ? paths2.exports : paths2.dir;
  if (!fs.existsSync(dir)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: '目录不存在' } });
  exec(`explorer.exe "${dir}"`);
  res.json({ opened: dir, what });
}));

app.get('/api/projects/:id/events', wrap(async (req, res) => res.json(getEvents(req.params.id, Number(req.query.limit) || 100))));

// ---------- 文件解析（原始二进制上传：PUT /api/parse?filename=x.pdf）----------
app.put('/api/parse', express.raw({ type: '*/*', limit: '40mb' }), wrap(async (req, res) => {
  const filename = String(req.query.filename || 'upload.pdf');
  const tmp = path.join(paths.DATA_DIR, `.upload-${Date.now()}-${filename.replace(/[^\w.-]/g, '_')}`);
  fs.writeFileSync(tmp, req.body);
  try {
    const r = await parseFile(tmp);
    res.json({ filename, ...r, bytes: req.body.length });
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}));

// ---------- AI：一次性 与 流式 SSE ----------
app.post('/api/ai', wrap(async (req, res) => {
  const { projectId, actionId, input = '', withReference = false } = req.body || {};
  res.json(await runAction({ projectId, actionId, input, withReference: Boolean(withReference) }));
}));

// 外部智能体自带模型：导出待执行的提示词包（不调用内置模型）
app.post('/api/ai/prompt', wrap(async (req, res) => {
  const { projectId, actionId, input = '', withReference = false } = req.body || {};
  res.json(buildPromptPackage({ projectId, actionId, input, withReference: Boolean(withReference) }));
}));

app.post('/api/ai/stream', (req, res) => {
  const { projectId, actionId, input = '', withReference = false } = req.body || {};
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
    Connection: 'keep-alive',
  });
  const send = obj => res.write(`data: ${JSON.stringify(obj)}\n\n`);
  send({ type: 'start', actionId });
  runAction({
    projectId, actionId, input, withReference: Boolean(withReference),
    onDelta: (delta, full) => send({ type: 'delta', text: delta, len: full.length }),
  })
    .then(result => { send({ type: 'done', result }); res.end(); })
    .catch(err => { send({ type: 'error', code: err.code || 'INTERNAL', message: err.message }); res.end(); });
});

// ---------- 导出 ----------
app.post('/api/projects/:id/export', wrap(async (req, res) => {
  const { fmt = 'md', includeDeliverables = false } = req.body || {};
  const opts = { includeDeliverables: Boolean(includeDeliverables) };
  const id = req.params.id;
  switch (fmt) {
    case 'html': return res.json(await exportHtml(id, opts));
    case 'docx': return res.json(await exportDocx(id, opts));
    case 'bibtex': return res.json(exportBibtex(id));
    case 'json': return res.json(exportJson(id));
    case 'md':
    default: return res.json(exportMarkdown(id, opts));
  }
}));

// ---------- 静态托管（Vue 构建产物；开发时由 Vite 代理 /api）----------
app.use(express.static(paths.WEB_DIST, {
  setHeaders: (res, fp) => { if (fp.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache'); },
}));
app.get(/^\/(?!api\/).*/, (req, res) => {
  const index = path.join(paths.WEB_DIST, 'index.html');
  if (fs.existsSync(index)) res.sendFile(index);
  else res.status(503).json({ error: { code: 'WEB_NOT_BUILT', message: '前端未构建：先执行 npm run build（或用 npm run dev 开发模式）' } });
});

const ENDPOINT_INDEX = [
  { method: 'GET', path: '/api/health', desc: '健康检查（版本/模型配置/项目数）' },
  { method: 'GET', path: '/api/meta', desc: '全部阶段、技能、质量门与接口契约发现' },
  { method: 'GET|PUT', path: '/api/settings', desc: '读取/保存模型配置' },
  { method: 'POST', path: '/api/settings/test', desc: '测试模型连通性' },
  { method: 'GET|POST', path: '/api/projects', desc: '项目列表/新建' },
  { method: 'GET|PATCH|DELETE', path: '/api/projects/:id', desc: '项目详情/更新/删除' },
  { method: 'GET|PUT', path: '/api/projects/:id/artifacts/:sid', desc: '阶段产物读写' },
  { method: 'GET', path: '/api/projects/:id/versions/:sid', desc: '产物版本历史' },
  { method: 'POST', path: '/api/projects/:id/stages/:sid/confirm|reset', desc: '确认/重置阶段（人工检查点）' },
  { method: 'GET', path: '/api/projects/:id/gates?stage=|gate=', desc: '运行质量门' },
  { method: 'GET|POST', path: '/api/projects/:id/refs', desc: '文献库（含 PATCH/DELETE /:rid）' },
  { method: 'POST', path: '/api/projects/:id/refs/import|check', desc: '文本导入 / CrossRef DOI 核验' },
  { method: 'GET', path: '/api/refs/search?query=&year=', desc: 'CrossRef 联网文献检索（可加 --add 序号入库，见 CLI）' },
  { method: 'GET', path: '/api/projects/:id/refs/network?ref=&top=', desc: '引用脉络：前置经典/后续研究/年度趋势（OpenAlex）' },
  { method: 'POST', path: '/api/projects/:id/research/deep', desc: '深度调研闭环：多轮检索→去重排序→结构化报告（body: topic,keywords,fromYear,per,top,add）' },
  { method: 'GET', path: '/api/projects/:id/research/report', desc: '读取已存档的 deep-research.md 报告' },
  { method: 'POST', path: '/api/open-folder', desc: '在资源管理器打开项目/导出目录（body: projectId, what: project|exports）' },
  { method: 'GET|POST|DELETE', path: '/api/projects/:id/figures[/:name[/render]]', desc: '图表管理：列表/创建渲染/删除/预览 PNG' },
  { method: 'GET|POST', path: '/api/projects/:id/evidence', desc: '证据卡（DELETE /:eid）' },
  { method: 'GET', path: '/api/projects/:id/events', desc: '审计日志' },
  { method: 'PUT', path: '/api/parse?filename=', desc: 'PDF/DOCX/TXT 解析为文本（原始二进制体）' },
  { method: 'POST', path: '/api/ai', desc: '执行技能动作（一次性返回）' },
  { method: 'POST', path: '/api/ai/stream', desc: '执行技能动作（SSE 流式）' },
  { method: 'POST', path: '/api/projects/:id/export', desc: '导出 md/html/docx/bibtex/json' },
  { method: 'POST', path: '/api/shutdown', desc: '停止后台服务（需自定义头 X-Paper-Station + body.confirm=true；GUI「退出」弹窗调用）' },
];

// ---------- 退出：停止后台服务（GUI 退出弹窗用） ----------
// 自定义头校验：跨站页面无法携带自定义头发起简单请求（无 CORS 授权时预检会被拒），防止恶意网页误停本地服务
app.post('/api/shutdown', wrap(async (req, res) => {
  const fromGui = req.get('X-Paper-Station') === 'gui';
  const confirmed = req.body?.confirm === true;
  if (!fromGui || !confirmed) {
    return res.status(400).json({ error: { code: 'USAGE', message: '需要 X-Paper-Station: gui 头且 body.confirm=true（请通过工作台「退出」按钮调用）' } });
  }
  res.json({ ok: true, message: '服务将在 500ms 后退出；重新启动请双击「启动论文工作台.bat」' });
  console.log('[paper-station] 收到退出请求（GUI），准备停止…');
  setTimeout(() => process.exit(0), 500);
}));

app.listen(PORT, () => {
  console.log(`[paper-station] v${VERSION}  http://127.0.0.1:${PORT}  模型:${isConfigured() ? '已配置' : '未配置(规则模式)'}`);
});

#!/usr/bin/env node
// bin/paper.mjs — 论文工作台 CLI（与 GUI/HTTP 共用 core 域层，供智能体脚本化调用）
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import {
  paths, STAGES, PAPER_TYPES, DISCIPLINES, CITATION_STYLES, SOURCE_REPOS, SKILLS, skillsForStage, skillById, GATES,
  listProjects, createProject, getProject, updateProject, deleteProject,
  validateStage, getArtifact, putArtifact, confirmStage, resetStage,
  getRefs, addRef, updateRef, deleteRef, getEvidence, addEvidenceCard, deleteEvidenceCard, getEvents,
  runGate, runStageGates, getSettings, saveSettings, isConfigured, testConnection,
  importRefsFromText, checkProjectRefs, formatAll, parseFile, runAction, buildPromptPackage, searchRefs,
  listFigures, createFigure, deleteFigure,
  projectNetwork, renderNetworkText, deepResearch, readDeepReport, renderResearchText,
  exportMarkdown, exportHtml, exportDocx, exportBibtex, exportJson,
} from '../core/index.mjs';

const VERSION = '1.5.0';

// 退出码契约（docs/CLI.md 同步维护）
const EXIT = { OK: 0, USAGE: 1, GATE_FAILED: 2, STAGE_PREREQ: 3, MODEL_UNCONFIGURED: 4, MODEL_ERROR: 5, NOT_FOUND: 6, UNEXPECTED: 10 };

class CliError extends Error {
  constructor(code, message, exit) { super(message); this.code = code; this.exit = exit; }
}

// ---------- 参数解析 ----------
function parseArgs(argv) {
  const positional = [];
  const opts = {};
  const aliases = { p: 'project', j: 'json', q: 'quiet', h: 'help' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { positional.push(...argv.slice(i + 1)); break; }
    if (a.startsWith('--') || (a.startsWith('-') && a.length === 2 && !/^-\d/.test(a))) {
      const key = a.replace(/^--?/, '');
      const full = aliases[key] || key;
      const boolFlags = ['json', 'quiet', 'help', 'stream', 'with-deliverables', 'force', 'online', 'stdin'];
      if (boolFlags.includes(full)) { opts[full] = true; continue; }
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) { opts[full] = true; continue; }
      opts[full] = next; i++;
    } else positional.push(a);
  }
  return { positional, opts };
}

// ---------- 输出（--json 时为稳定 JSON 契约，供智能体消费）----------
let JSON_MODE = false, QUIET = false;
function out(obj) {
  if (JSON_MODE) process.stdout.write(JSON.stringify(obj, null, 2) + '\n');
  else if (obj !== undefined) console.log(typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2));
}
function textOut(s) { if (!QUIET) console.log(s); }
function fail(code, message, exit = EXIT.USAGE) {
  if (JSON_MODE) process.stderr.write(JSON.stringify({ error: { code, message } }) + '\n');
  else console.error(`✗ ${message}  (${code})`);
  process.exit(exit);
}
function needProject(opts) {
  if (opts.project) return opts.project;
  const list = listProjects();
  if (!list.length) fail('NO_PROJECT', '没有项目：先执行 paper project create --name <名称>', EXIT.NOT_FOUND);
  const latest = list[0];
  textOut(`（未指定 --project，使用最近项目：${latest.id} · ${latest.name}）`);
  return latest.id;
}
async function readInput(opts, key = 'input') {
  if (opts[key]) return String(opts[key]);
  if (opts.file) return fs.readFileSync(path.resolve(opts.file), 'utf8');
  if (opts.stdin) {
    const rl = readline.createInterface({ input: process.stdin });
    let buf = '';
    for await (const line of rl) buf += line + '\n';
    return buf;
  }
  return '';
}

// ---------- 命令表 ----------
const COMMANDS = {
  help: { desc: '显示帮助', run: () => { textOut(HELP); if (JSON_MODE) out({ version: VERSION, commands: Object.keys(COMMANDS) }); } },
  version: { desc: '版本', run: () => out({ version: VERSION }) },
  doctor: { desc: '环境体检：Node/数据目录/模型配置/构建产物', run: () => {
    const hasDist = fs.existsSync(paths.WEB_DIST);
    const report = {
      node: process.version, dataDir: paths.DATA_DIR, projects: listProjects().length,
      modelConfigured: isConfigured(), model: getSettings().model || null,
      webBuild: hasDist, cli: VERSION, ok: true,
    };
    report.ok = report.modelConfigured || true;
    if (!JSON_MODE) {
      textOut(`Node ${report.node} · 数据目录 ${report.dataDir} · 项目 ${report.projects} 个`);
      textOut(`模型：${report.modelConfigured ? `已配置（${report.model}）` : '未配置 → 规则模式可用；可用 ai prompt 交给外部智能体，或配置后 ai run 直连'}`);
      textOut(`Web 构建：${hasDist ? '已构建（paper serve 即可打开 GUI）' : '未构建（npm run build 后可用 GUI）'}`);
    }
    out(report);
  } },

  config: { desc: '配置管理：list|get <key>|set <k> <v>|test', run: async (pos, opts) => {
    const [sub, k, v] = pos;
    if (sub === 'test') {
      if (!isConfigured()) fail('MODEL_NOT_CONFIGURED', '模型未配置，先 config set baseUrl/model', EXIT.MODEL_UNCONFIGURED);
      try { const r = await testConnection(); textOut(`✓ 连通 ${r.model} · ${r.latencyMs}ms · 回复「${r.reply}」`); out(r); }
      catch (e) { fail('MODEL_ERROR', e.message, EXIT.MODEL_ERROR); }
      return;
    }
    if (sub === 'set') {
      if (!k) fail('USAGE', '用法：paper config set <key> <value>（baseUrl/apiKey/model/temperature/maxTokens/timeoutMs）');
      const num = ['temperature', 'maxTokens', 'timeoutMs'].includes(k);
      saveSettings({ [k]: num ? Number(v) : String(v ?? '') });
      textOut(`✓ 已保存 ${k}`);
      return out({ [k]: num ? Number(v) : String(v ?? '') });
    }
    if (sub === 'get') {
      const s = getSettings();
      if (!k) return out(s);
      if (!(k in s)) fail('USAGE', `未知配置项：${k}`);
      return out({ [k]: s[k] });
    }
    const s = getSettings();
    textOut(`baseUrl: ${s.baseUrl || '(空)'}\nmodel:   ${s.model || '(空)'}\napiKey:  ${s.apiKey ? '(已配置)' : '(空)'}\ntemperature: ${s.temperature}  maxTokens: ${s.maxTokens}  timeoutMs: ${s.timeoutMs}`);
    out({ ...s, apiKey: s.apiKey ? '(已配置)' : '' });
  } },

  project: { desc: '项目：list|create|show|set|delete|dir', run: (pos, opts) => {
    const [sub, ...rest] = pos;
    if (sub === 'create') {
      const name = opts.name || rest[0];
      if (!name) fail('USAGE', '用法：paper project create --name <名称> [--paperType journal|thesis|...] [--paradigm conceptual|empirical|qualitative|review|simulation|mixed] [--discipline ...] [--wordTarget 8000]');
      const meta = {};
      for (const k of ['paperType', 'paradigm', 'discipline', 'language', 'venue', 'citationStyle']) if (opts[k]) meta[k] = opts[k];
      if (!meta.paradigm) meta.paradigm = 'empirical';
      if (opts.wordTarget) meta.wordTarget = Number(opts.wordTarget);
      const p = createProject({ name, meta });
      textOut(`✓ 已创建 ${p.id} · ${p.name}`);
      if (!opts.paradigm) textOut('  提示：研究范式默认 empirical；概念性研究请加 --paradigm conceptual（或 paper stage form s0 paradigm conceptual）');
      return out({ id: p.id, name: p.name, stageId: p.stageId, meta: p.meta });
    }
    if (sub === 'list') {
      const list = listProjects();
      if (!JSON_MODE) {
        if (!list.length) return textOut('（暂无项目）');
        for (const p of list) textOut(`${p.id}  ${String(p.progress.confirmed).padStart(2)}/10  ${p.name}  [当前 ${p.stageId}]`);
      }
      return out(list);
    }
    const id = opts.project || rest[0];
    if (sub === 'show') {
      const p = getProject(id); if (!p) fail('NOT_FOUND', `项目不存在：${id}`, EXIT.NOT_FOUND);
      if (!JSON_MODE) {
        textOut(`# ${p.name}（${p.id}）`);
        textOut(`类型:${p.meta?.paperType} 学科:${p.meta?.discipline} 语言:${p.meta?.language} 引用:${p.meta?.citationStyle} 目标字数:${p.meta?.wordTarget || '-'} 目标:${p.meta?.venue || '-'}`);
        textOut(`当前阶段:${p.stageId} · 已确认 ${Object.values(p.stageStatus || {}).filter(s => s.status === 'confirmed').length}/10`);
        for (const s of STAGES) {
          const st = p.stageStatus?.[s.id]?.status;
          textOut(`  ${s.num}. ${s.name} ${st === 'confirmed' ? '✓已确认' : s.id === p.stageId ? '●当前' : '·'}`);
        }
      }
      return out({ id: p.id, name: p.name, meta: p.meta, stageId: p.stageId, stageStatus: p.stageStatus, forms: p.forms });
    }
    if (sub === 'set') {
      const patch = { meta: {} };
      if (opts.name) patch.name = opts.name;
      for (const k of ['paperType', 'discipline', 'language', 'venue', 'citationStyle']) if (opts[k]) patch.meta[k] = opts[k];
      if (opts.wordTarget) patch.meta.wordTarget = Number(opts.wordTarget);
      const p = updateProject(id, patch);
      textOut(`✓ 已更新 ${p.name}`); return out({ id: p.id, meta: p.meta, name: p.name });
    }
    if (sub === 'delete') {
      if (!opts.force && !opts.yes) fail('USAGE', '删除不可恢复：加 --force 确认');
      deleteProject(id); textOut(`✓ 已删除 ${id}`); return out({ deleted: id });
    }
    if (sub === 'dir') { const dir = path.join(paths.PROJECTS_DIR, id); textOut(fs.existsSync(dir) ? dir : '（不存在）'); return out({ dir }); }
    fail('USAGE', '用法：paper project [list|create|show|set|delete|dir] ...，见 docs/CLI.md');
  } },

  stage: { desc: '阶段：list|show|validate|form|artifact|confirm|reset', run: (pos, opts) => {
    const [sub, sid] = pos;
    const id = needProject(opts);
    if (sub === 'list') {
      const p = getProject(id);
      for (const s of STAGES) textOut(`${s.id}  ${s.num}. ${s.name}  [${s.phase}] 门禁:${(s.gates || []).join(',') || '-'} 动作:${(s.actions || []).join(',') || '-'}`);
      return out(STAGES.map(s => ({ id: s.id, num: s.num, name: s.name, phase: s.phase, gates: s.gates, actions: s.actions, status: p?.stageStatus?.[s.id]?.status || 'pending' })));
    }
    if (!sid || !STAGES.some(s => s.id === sid)) fail('USAGE', `阶段 ID 应为 s0..s9，收到：${sid || '(空)'}`);
    if (sub === 'show') {
      const s = STAGES.find(x => x.id === sid);
      if (!JSON_MODE) { textOut(`${s.num}. ${s.name}（${s.phase}）\n${s.desc}\n字段：${s.fields.map(f => f.key).join(', ')}\n必填：${(s.required || []).join(', ') || '无'}\n产物：${s.artifact || '无'}`); }
      return out({ ...s, form: getProject(id)?.forms?.[sid] || {} });
    }
    if (sub === 'validate') { const r = validateStage(id, sid); textOut(r.ok ? '✓ 前置满足，可确认' : `✗ 未满足：${r.missing.join('；')}`); return out(r); }
    if (sub === 'form') {
      const [, , key, value] = pos;
      if (!key) return out({ form: getProject(id)?.forms?.[sid] || {} });
      if (value === undefined) fail('USAGE', '用法：paper stage form <sid> <key> <value>');
      const p = updateProject(id, { forms: { [sid]: { [key]: value } } });
      textOut(`✓ ${sid}.${key} 已保存`); return out({ [sid]: p.forms[sid] });
    }
    if (sub === 'artifact') {
      const mode = pos[2];
      if (mode === 'put') {
        const text = opts.file ? fs.readFileSync(path.resolve(opts.file), 'utf8') : (opts.text ?? (opts.stdin ? fs.readFileSync(0, 'utf8') : ''));
        if (!text && !opts.file) fail('USAGE', '用法：paper stage artifact <sid> put --file x.md | --text "..." | --stdin');
        const r = putArtifact(id, sid, text, 'cli');
        textOut(`✓ 已写入 ${r.bytes} 字节（旧版自动快照）`); return out(r);
      }
      const art = getArtifact(id, sid);
      if (!JSON_MODE && art) process.stdout.write(art + '\n');
      return out({ stage: sid, text: art, bytes: Buffer.byteLength(art || '') });
    }
    if (sub === 'confirm') {
      let gateReport = null;
      const stage = STAGES.find(s => s.id === sid);
      if (stage?.gates?.length) { gateReport = runStageGates(id, sid); if (!gateReport.passed && !opts.force) fail('GATE_FAILED', `质量门未通过：${gateReport.gates.filter(g => !g.passed).map(g => g.name).join('、')}（可 --force 强制确认，不建议）`, EXIT.GATE_FAILED); }
      try {
        const r = confirmStage(id, sid, gateReport);
        textOut(`✓ ${sid} 已确认${r.next ? `，进入 ${r.next}` : '，流程完成'}`);
        return out({ stage: sid, confirmed: true, next: r.next, gates: gateReport });
      } catch (e) { if (e.code === 'STAGE_PREREQ') fail(e.code, e.message, EXIT.STAGE_PREREQ); throw e; }
    }
    if (sub === 'reset') { const p = resetStage(id, sid); textOut(`✓ ${sid} 已重置为当前阶段`); return out({ stage: sid, project: { id: p.id, stageId: p.stageId } }); }
    fail('USAGE', '用法：paper stage [list|show|validate|form|artifact|confirm|reset] <sid>');
  } },

  ai: { desc: '技能动作：actions|prompt|run', run: async (pos, opts) => {
    const [sub, actionId] = pos;
    if (sub === 'actions') {
      const stage = opts.stage;
      const list = stage ? skillsForStage(stage) : Object.entries(SKILLS).map(([id, s]) => ({ id, ...s }));
      if (!JSON_MODE) for (const a of list) textOut(`${a.id.padEnd(22)} ${a.name}  [${a.stage}] 输出:${a.output}  ${a.desc}`);
      return out(list.map(a => ({ id: a.id, name: a.name, stage: a.stage, output: a.output, desc: a.desc, source: SOURCE_REPOS[a.source]?.repo })));
    }
    if (sub === 'prompt') {
      if (!actionId) fail('USAGE', '用法：paper ai prompt <actionId> [--project <id>] [--input ...] [--with-reference] [--json]');
      const id = needProject(opts);
      const input = await readInput(opts);
      const pkg = buildPromptPackage({ projectId: id, actionId, input, withReference: Boolean(opts['with-reference']) });
      if (!JSON_MODE) {
        textOut(`动作：${pkg.skill}（${pkg.actionId}）· 输出:${pkg.output} · 规范来源:${pkg.ruleSources.map(s => s.name).join(' / ')}${pkg.referenceIncluded ? ' · 已含深度规范' : ''}`);
        textOut('\n=== SYSTEM ===\n' + pkg.system);
        textOut('\n=== USER ===\n' + pkg.user);
      }
      return out(pkg);
    }
    if (sub !== 'run' || !actionId) fail('USAGE', '用法：paper ai run <actionId> --project <id> [--input "..."|--file f|--stdin] [--stream] [--json]');
    const id = needProject(opts);
    const skill = skillById(actionId);
    if (!skill) fail('USAGE', `未知动作：${actionId}（paper ai actions 查看）`);
    if (!isConfigured()) fail('MODEL_NOT_CONFIGURED', '模型未配置：paper config set baseUrl ... / model ...', EXIT.MODEL_UNCONFIGURED);
    const input = await readInput(opts);
    if (opts.stream && !JSON_MODE) {
      const r = await runAction({ projectId: id, actionId, input, withReference: Boolean(opts['with-reference']), onDelta: (d) => process.stdout.write(d) });
      process.stdout.write('\n');
      if (r.json) out(r.json);
      return;
    }
    try {
      const r = await runAction({ projectId: id, actionId, input, withReference: Boolean(opts['with-reference']) });
      if (!JSON_MODE && r.output === 'markdown') textOut(r.content);
      if (r.json) out(r.json);
      else out({ action: r.action, content: r.content, usage: r.usage, ms: r.ms });
    } catch (e) {
      if (e.code === 'MODEL_NOT_CONFIGURED') fail(e.code, e.message, EXIT.MODEL_UNCONFIGURED);
      fail('MODEL_ERROR', e.message, EXIT.MODEL_ERROR);
    }
  } },

  refs: { desc: '文献：list|add|search|import|check|format|remove', run: async (pos, opts) => {
    const [sub, ...rest] = pos;
    const id = needProject(opts);
    if (sub === 'search') {
      const q = rest.join(' ') || opts.query;
      if (!q) fail('USAGE', '用法：paper refs search "查询词" [--year 2023] [--to 2026] [--rows 6] [--add 1]（CrossRef 期刊/会议）');
      const r = await searchRefs(q, { rows: opts.rows, fromYear: opts.year, toYear: opts.to });
      if (opts.add) {
        const n = Number(opts.add);
        const hit = r.results[n - 1];
        if (!hit) fail('NOT_FOUND', `没有第 ${n} 条结果（共 ${r.count} 条）`, EXIT.NOT_FOUND);
        const added = addRef(id, { doi: hit.doi, title: hit.title, authors: hit.authors, year: hit.year, venue: hit.venue });
        textOut(`✓ 已入库 [${getRefs(id).length}] ${hit.title}`);
        return out(added);
      }
      if (!JSON_MODE) {
        textOut(`CrossRef 命中 ${r.count} 条（${q}${opts.year ? ' · ' + opts.year + ' 年起' : ''}）：`);
        r.results.forEach((x, i) => {
          textOut(`${i + 1}. [${x.year}] ${x.title}`);
          textOut(`   ${x.authors.slice(0, 3).join('; ') || '佚名'} · ${x.venue} · ${x.doi}`);
        });
        textOut('入库：paper refs search "同查询" --add 序号');
      }
      return out(r);
    }
    if (sub === 'list') { const refs = getRefs(id); if (!JSON_MODE) { if (!refs.length) textOut('（文献库为空）'); for (const r of refs) textOut(`${r.id}  ${r.verified ? (r.verified === 'ok' ? '✓' : '⚠') : '·'} ${(r.authors || [])[0] || '佚名'}(${r.year || '?'}). ${r.title} ${r.doi || ''}`); } return out(refs); }
    if (sub === 'add') {
      const entry = { title: opts.title || rest[0], doi: opts.doi || '', year: opts.year ? Number(opts.year) : null, venue: opts.venue || '', authors: opts.authors ? String(opts.authors).split(/[,，;]/).map(s => s.trim()).filter(Boolean) : [] };
      if (!entry.title && !entry.doi) fail('USAGE', '用法：paper refs add --title "..." [--doi 10.x/x] [--authors "A,B"] [--year 2024] [--venue ...]');
      const r = addRef(id, entry); textOut(`✓ 已加入 ${r.id}`); return out(r);
    }
    if (sub === 'import') { const text = await readInput(opts); const r = importRefsFromText(id, text); textOut(`✓ 导入 ${r.added} 条，跳过 ${r.skipped.length} 条`); return out({ added: r.added, skipped: r.skipped, entries: r.entries.map(e => ({ id: e.id, title: e.title, doi: e.doi })) }); }
    if (sub === 'check') { const r = await checkProjectRefs(id, { limit: Number(opts.limit) || 30 }); if (!JSON_MODE) { for (const x of r.results) textOut(`${x.verified ? '✓' : '✗'} ${x.title || x.id}：${x.reason}`); textOut(`共核验 ${r.checked}/${r.total}，通过 ${r.ok}`); } return out(r); }
    if (sub === 'format') { const refs = getRefs(id); const style = opts.style || getProject(id)?.meta?.citationStyle || 'GB/T 7714'; const text = formatAll(refs, style); if (!JSON_MODE) process.stdout.write(text + '\n'); return out({ style, count: refs.length, text }); }
    if (sub === 'remove') { const rid = rest[0]; if (!rid) fail('USAGE', '用法：paper refs remove <refId>'); deleteRef(id, rid); textOut(`✓ 已删除 ${rid}`); return out({ deleted: rid }); }
    if (sub === 'network') {
      const refId = opts.ref || null;
      const r = await projectNetwork(id, { refId, topRefs: Number(opts.top) || 5, limit: Number(opts.limit) || 10 });
      if (!JSON_MODE) {
        textOut(`引用脉络：${r.ok}/${r.total} 条可查（OpenAlex）`);
        for (const net of r.results) textOut(renderNetworkText(net));
      }
      return out(r);
    }
    fail('USAGE', '用法：paper refs [list|add|search|network|import|check|format|remove]');
  } },

  evidence: { desc: '证据卡：list|add|remove', run: async (pos, opts) => {
    const [sub, ...rest] = pos;
    const id = needProject(opts);
    if (sub === 'list') { const cards = getEvidence(id); if (!JSON_MODE) { if (!cards.length) textOut('（暂无证据卡）'); for (const c of cards) textOut(`${c.id}  【${c.refTitle || c.refId || '-'}】${(c.finding || '').slice(0, 60)}`); } return out(cards); }
    if (sub === 'add') {
      const text = await readInput(opts);
      let card = {};
      if (text.trim().startsWith('{')) { try { card = JSON.parse(text); } catch (e) { fail('USAGE', 'JSON 解析失败：' + e.message); } }
      else card = { finding: text.trim(), refTitle: opts.ref || '' };
      const c = addEvidenceCard(id, card); textOut(`✓ 证据卡 ${c.id} 已入库`); return out(c);
    }
    if (sub === 'remove') { if (!rest[0]) fail('USAGE', '用法：paper evidence remove <cardId>'); deleteEvidenceCard(id, rest[0]); textOut('✓ 已删除'); return out({ deleted: rest[0] }); }
    fail('USAGE', '用法：paper evidence [list|add|remove]');
  } },

  gates: { desc: '质量门：list|run', run: (pos, opts) => {
    const [sub, gateId] = pos;
    const id = needProject(opts);
    if (sub === 'list') { textOut(Object.keys(GATES).join('\n')); return out({ gates: Object.keys(GATES) }); }
    if (sub !== 'run') fail('USAGE', '用法：paper gates run [gateId|all] [--stage s6] [--json]');
    let report;
    if (gateId && gateId !== 'all') { if (!GATES[gateId]) fail('USAGE', `未知门禁：${gateId}`); report = runGate(id, gateId, { online: Boolean(opts.online) }); }
    else if (opts.stage) report = runStageGates(id, opts.stage, { online: Boolean(opts.online) });
    else { report = { gates: Object.keys(GATES).map(g => runGate(id, g)), at: new Date().toISOString() }; report.passed = report.gates.every(g => g.passed); }
    if (!JSON_MODE) {
      const list = report.gates || [report];
      for (const g of list) textOut(`${g.passed ? '✓' : '✗'} ${g.name}（评分 ${g.score}）${g.issues?.length ? '' : ' 无问题'}`);
      for (const g of list) for (const i of (g.issues || []).slice(0, 5)) textOut(`    · [${i.severity}] ${i.location}：${i.message}`);
    }
    if (!report.passed && gateId !== 'list' && !opts.force) process.exitCode = EXIT.GATE_FAILED;
    return out(report);
  } },

  export: { desc: '导出：md|html|docx|bibtex|json', run: async (pos, opts) => {
    const fmt = pos[0] || 'md';
    const id = needProject(opts);
    const o = { includeDeliverables: Boolean(opts['with-deliverables']) };
    let r;
    if (fmt === 'html') r = await exportHtml(id, o);
    else if (fmt === 'docx') r = await exportDocx(id, o);
    else if (fmt === 'bibtex') r = exportBibtex(id);
    else if (fmt === 'json') r = exportJson(id);
    else r = exportMarkdown(id, o);
    if (opts.out) { fs.copyFileSync(r.path, path.resolve(opts.out)); r.path = path.resolve(opts.out); }
    textOut(`✓ 已导出 ${r.path}（${r.bytes} 字节）`);
    return out(r);
  } },

  figures: { desc: '图表：list|add|remove', run: async (pos, opts) => {
    const [sub, ...rest] = pos;
    const id = needProject(opts);
    if (sub === 'list') {
      const figs = listFigures(id);
      if (!JSON_MODE) { if (!figs.length) textOut('（暂无图表）'); for (const f of figs) textOut(`${f.name}  [${f.type}]  ${f.caption}  (${Math.round(f.bytes/1024)}KB)`); }
      return out(figs);
    }
    if (sub === 'add') {
      let spec = null;
      if (opts.file) spec = JSON.parse(fs.readFileSync(path.resolve(opts.file), 'utf8'));
      else if (opts.spec) spec = JSON.parse(opts.spec);
      else fail('USAGE', '用法：paper figures add --file spec.json 或 --spec \'{"type":"bar",...}\'（支持 bar/hbar/line/pie/scatter/group_table）');
      const r = await createFigure(id, spec);
      textOut(`✓ 已渲染 ${r.name}（${r.type}）→ artifacts/figures/`);
      if (!JSON_MODE) textOut(`引用：${r.markdown}`);
      return out(r);
    }
    if (sub === 'remove') { if (!rest[0]) fail('USAGE', '用法：paper figures remove <name>'); deleteFigure(id, rest[0]); textOut('✓ 已删除'); return out({ deleted: rest[0] }); }
    fail('USAGE', '用法：paper figures [list|add --file spec.json|remove <name>]');
  } },

  research: { desc: '深度调研：deep "<主题>"', run: async (pos, opts) => {
    const [sub, ...rest] = pos;
    const id = needProject(opts);
    if (sub === 'deep') {
      const topic = rest.join(' ') || opts.topic;
      if (!topic) fail('USAGE', '用法：paper research deep "<主题>" [--keywords "a,b"] [--from 2020] [--per 6] [--top 12] [--add 3] [--json]');
      const r = await deepResearch(id, {
        topic, keywords: opts.keywords || '', fromYear: opts.from ? Number(opts.from) : null,
        per: Number(opts.per) || 6, top: Number(opts.top) || 12, add: Number(opts.add) || 0,
      });
      if (!JSON_MODE) textOut(renderResearchText(r));
      return out(r);
    }
    if (sub === 'report') {
      const text = readDeepReport(id);
      if (!text) fail('NOT_FOUND', '尚无深度调研报告：先执行 paper research deep "<主题>"', EXIT.NOT_FOUND);
      if (!JSON_MODE) process.stdout.write(text + '\n');
      return out({ file: 'artifacts/deep-research.md', text });
    }
    fail('USAGE', '用法：paper research [deep "<主题>"|report]');
  } },

  parse: { desc: '解析 PDF/DOCX/TXT 为文本', run: async (pos, opts) => {
    const file = pos[0];
    if (!file) fail('USAGE', '用法：paper parse <file.pdf|docx|txt|md> [--max 6000] [--json]');
    if (!fs.existsSync(file)) fail('NOT_FOUND', `文件不存在：${file}`, EXIT.NOT_FOUND);
    const r = await parseFile(path.resolve(file));
    if (!JSON_MODE) { textOut(`类型:${r.kind} 页数:${r.pages} 字符:${r.text.length}`); const max = Number(opts.max) || 2000; process.stdout.write(r.text.slice(0, max) + (r.text.length > max ? '\n…（--max 调整输出长度，--json 取全文）' : '\n')); }
    return out({ file, kind: r.kind, pages: r.pages, chars: r.text.length, text: r.text });
  } },

  events: { desc: '审计日志', run: (pos, opts) => {
    const id = needProject(opts);
    const evts = getEvents(id, Number(opts.limit) || 50);
    if (!JSON_MODE) for (const e of evts) textOut(`${e.ts}  [${e.actor}] ${e.action}`);
    return out(evts);
  } },

  serve: { desc: '启动 GUI 服务（--port 8790）', run: (pos, opts) => {
    const port = Number(opts.port || 8790);
    textOut(`请改用：npm start -- --port ${port}（或 PORT=${port} node server/index.mjs）`);
    out({ hint: `PORT=${port} npm start`, web: `http://127.0.0.1:${port}` });
  } },
};


const HELP = `砚台 · 论文工作台 CLI v${VERSION}

用法：paper <命令> [子命令] [参数]        全局：--project <id> | --json | --quiet

项目   paper project list|create --name <名称>|show|set|delete --force|dir
阶段   paper stage list|show s1|validate s1|form s1 rq "..."|artifact s6 put --file d.md|confirm s1|reset s1
技能   paper ai actions [--stage s6] | paper ai run write.section --project <id> --input "..." [--stream]
文献   paper refs list|add --title ... --doi ...|import --file refs.txt|check|format --style "GB/T 7714"
证据   paper evidence list|add --file card.json|remove <id>
门禁   paper gates list | paper gates run g3-defensive | paper gates run all [--stage s6]
导出   paper export md|html|docx|bibtex|json [--out 文件] [--with-deliverables]
解析   paper parse paper.pdf [--max 4000]
其他   paper config list|set|test · paper doctor · paper events · paper serve · paper help

退出码：0 成功 · 1 用法/参数 · 2 门禁未过 · 3 阶段前置不满足 · 4 模型未配置 · 5 模型/网络错误 · 6 未找到 · 10 异常
智能体对接：加 --json 获得稳定 JSON 输出；错误走 stderr 的 {"error":{"code","message"}}。详见 docs/CLI.md`;

// ---------- 入口 ----------
const [rawCmd, ...rawRest] = process.argv.slice(2);
if (rawCmd === '--version' || rawCmd === '-v') { process.stdout.write(`paper-station ${VERSION}\n`); process.exit(EXIT.OK); }
JSON_MODE = rawRest.includes('--json') || rawRest.includes('-j');
QUIET = rawRest.includes('--quiet') || rawRest.includes('-q');
const cmd = COMMANDS[rawCmd] ? rawCmd : (rawCmd === '--help' || rawCmd === '-h' || !rawCmd ? 'help' : null);
if (!cmd) fail('USAGE', `未知命令：${rawCmd}（paper help 查看全部命令）`);

const { positional, opts } = parseArgs(rawRest);
if (opts.help) { textOut(HELP); process.exit(EXIT.OK); }

try {
  await COMMANDS[cmd].run(positional, opts);
} catch (e) {
  if (e.code === 'STAGE_PREREQ') fail(e.code, e.message, EXIT.STAGE_PREREQ);
  if (e.code === 'MODEL_NOT_CONFIGURED') fail(e.code, e.message, EXIT.MODEL_UNCONFIGURED);
  fail('UNEXPECTED', e.message, EXIT.UNEXPECTED);
}

// core/ai.mjs — 技能动作编排：组装上下文 →（内置模型）调用 或（外部智能体）导出提示词包
import { getProject, getArtifact, getRefs, getEvidence, logEvent } from './store.mjs';
import { skillById } from './skills.mjs';
import { chatOnce, chatStream, isConfigured } from './model.mjs';
import { sectionsFor, PARADIGMS } from './stages.mjs';
import { rulesForAction, vendorReference, RULE_CARDS, RULES_VERSION } from './rules.mjs';

export function buildContext(projectId, actionId, input = '') {
  const project = getProject(projectId);
  if (!project) throw new Error(`项目不存在: ${projectId}`);
  const skill = skillById(actionId);
  if (!skill) throw new Error(`未知技能动作: ${actionId}`);
  const meta = effectiveMeta(project);
  return {
    project: { ...project, meta: { ...meta, paperTypeLabel: meta.paperType ? ({ journal: '期刊论文', conference: '会议论文', thesis: '学位论文', course: '课程论文' }[meta.paperType] || '') : '', paradigmLabel: meta.paradigm ? (PARADIGMS[meta.paradigm]?.label || '') : '' } },
    forms: project.forms?.[skill.stage] || {},
    artifact: getArtifact(projectId, skill.stage),
    outline: getArtifact(projectId, 's5'),
    refs: getRefs(projectId),
    evidence: getEvidence(projectId),
    input,
    sectionsHint: sectionsFor(meta).map(s => (typeof s === 'string' ? s : s.any[0])).join(' / '),
    skill,
  };
}

function extractJson(text = '') {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fence ? fence[1] : text;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) throw new Error('模型未返回合法 JSON');
  return JSON.parse(raw.slice(start, end + 1));
}

/**
 * 生成完整提示词包（不调用模型）。
 * 供外部智能体（自带模型）使用：取走 system+user 自行生成，再用 stage artifact put 回写。
 */
export function buildPromptPackage({ projectId, actionId, input = '', withReference = false }) {
  const ctx = buildContext(projectId, actionId, input);
  const base = ctx.skill.build(ctx);
  const rules = rulesForAction(actionId);
  const reference = withReference ? vendorReference(actionId) : '';
  const system = [
    base.system,
    '',
    `## 写作规范（v${RULES_VERSION}，来自公开开源技能库）`,
    rules.text,
    reference ? `\n## 深度规范原文（用户显式开启）\n${reference}` : '',
  ].filter(Boolean).join('\n');
  return {
    actionId,
    skill: ctx.skill.name,
    stage: ctx.skill.stage,
    output: ctx.skill.output,
    source: ctx.skill.source,
    ruleSources: rules.keys.map(k => ({ key: k, name: RULE_CARDS[k].name })),
    referenceIncluded: Boolean(reference),
    system,
    user: base.user,
    promptTokensEstimate: Math.round((system.length + base.user.length) / 3.2),
  };
}

export async function runAction({ projectId, actionId, input = '', onDelta = null, withReference = false }) {
  if (!isConfigured()) {
    const err = new Error('模型未配置：请先在设置页填写 Base URL 与 Model（或改用 `paper ai prompt` 由外部智能体自带模型执行）');
    err.code = 'MODEL_NOT_CONFIGURED';
    throw err;
  }
  const pkg = buildPromptPackage({ projectId, actionId, input, withReference });
  const messages = [
    { role: 'system', content: pkg.system },
    { role: 'user', content: pkg.user },
  ];
  const started = Date.now();
  const r = onDelta
    ? await chatStream({ messages, onDelta })
    : await chatOnce({ messages });
  logEvent(projectId, 'ai.run', { action: actionId, skill: pkg.skill, chars: (r.content || '').length, ms: Date.now() - started, reference: pkg.referenceIncluded }, onDelta ? 'gui' : 'cli');
  const result = { action: actionId, skill: pkg.skill, output: pkg.output, content: r.content, usage: r.usage, ms: Date.now() - started };
  if (pkg.output === 'json') {
    try { result.json = extractJson(r.content); } catch (e) { result.jsonError = e.message; }
  }
  return result;
}

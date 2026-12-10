// core/model.mjs — OpenAI 兼容模型网关（Node 24 全局 fetch，无需额外依赖）
import fs from 'node:fs';
import { SETTINGS_FILE } from './paths.mjs';

const DEFAULTS = {
  baseUrl: '',
  apiKey: '',
  model: '',
  temperature: 0.4,
  maxTokens: 4096,
  timeoutMs: 180000,
};

export function getSettings() {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')); } catch { /* 首次运行 */ }
  return { ...DEFAULTS, ...saved };
}

export function saveSettings(patch) {
  const next = { ...getSettings(), ...patch };
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

export function isConfigured() {
  const s = getSettings();
  return Boolean(s.baseUrl && s.model);
}

function endpoint(baseUrl) {
  let u = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (u.endsWith('/chat/completions')) return u;
  if (u.endsWith('/v1')) return u + '/chat/completions';
  return u + '/v1/chat/completions';
}

async function callModel({ messages, temperature, maxTokens, signal, onDelta }) {
  const s = getSettings();
  if (!isConfigured()) {
    const err = new Error('模型未配置：请在设置页填写 Base URL / Model（API Key 按服务商要求）');
    err.code = 'MODEL_NOT_CONFIGURED';
    throw err;
  }
  const url = endpoint(s.baseUrl);
  const body = {
    model: s.model,
    messages,
    temperature: temperature ?? s.temperature,
    max_tokens: maxTokens ?? s.maxTokens,
    stream: Boolean(onDelta),
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(s.apiKey ? { Authorization: `Bearer ${s.apiKey}` } : {}),
    },
    body: JSON.stringify(body),
    signal: signal ?? AbortSignal.timeout(s.timeoutMs),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`模型接口 ${res.status}：${text.slice(0, 400)}`);
    err.code = 'MODEL_HTTP_' + res.status;
    throw err;
  }

  if (!onDelta) {
    const data = await res.json();
    const content = data.choices?.[0]?.message?.content ?? '';
    return { content, usage: data.usage ?? null };
  }

  // 流式：逐行解析 SSE
  let full = '';
  let usage = null;
  const decoder = new TextDecoder();
  for await (const chunk of res.body) {
    const lines = decoder.decode(chunk, { stream: true }).split('\n');
    for (const line of lines) {
      const t = line.trim();
      if (!t.startsWith('data:')) continue;
      const payload = t.slice(5).trim();
      if (payload === '[DONE]') continue;
      try {
        const obj = JSON.parse(payload);
        const delta = obj.choices?.[0]?.delta?.content ?? '';
        if (delta) { full += delta; onDelta(delta, full); }
        if (obj.usage) usage = obj.usage;
      } catch { /* 忽略半包行，SSE 由后续 chunk 补全 */ }
    }
  }
  return { content: full, usage };
}

export async function chatOnce({ messages, temperature, maxTokens, signal }) {
  return callModel({ messages, temperature, maxTokens, signal });
}

export async function chatStream({ messages, temperature, maxTokens, onDelta, signal }) {
  return callModel({ messages, temperature, maxTokens, onDelta, signal });
}

export async function testConnection() {
  const started = Date.now();
  const r = await chatOnce({ messages: [{ role: 'user', content: '回复两个字：正常' }], maxTokens: 512 });
  return { ok: true, model: getSettings().model, latencyMs: Date.now() - started, reply: (r.content || '').slice(0, 50), usage: r.usage };
}

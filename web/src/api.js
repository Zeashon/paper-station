// web/src/api.js — HTTP 客户端（与 CLI 等价能力的 GUI 通道）
const BASE = '';

async function req(method, url, body, raw = false) {
  const res = await fetch(BASE + url, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      'X-Paper-Station': 'gui',
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = raw ? res : await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `请求失败 ${res.status}`);
    err.code = data?.error?.code || 'HTTP_' + res.status;
    err.payload = data;
    throw err;
  }
  return data;
}

export const api = {
  health: () => req('GET', '/api/health'),
  meta: () => req('GET', '/api/meta'),
  getSettings: () => req('GET', '/api/settings'),
  saveSettings: (patch) => req('PUT', '/api/settings', patch),
  testSettings: () => req('POST', '/api/settings/test', {}),

  listProjects: () => req('GET', '/api/projects'),
  createProject: (body) => req('POST', '/api/projects', body),
  getProject: (id) => req('GET', `/api/projects/${id}`),
  patchProject: (id, patch) => req('PATCH', `/api/projects/${id}`, patch),
  deleteProject: (id) => req('DELETE', `/api/projects/${id}`),

  validateStage: (id, sid) => req('GET', `/api/projects/${id}/validate/${sid}`),
  getArtifact: (id, sid) => req('GET', `/api/projects/${id}/artifacts/${sid}`),
  putArtifact: (id, sid, text) => req('PUT', `/api/projects/${id}/artifacts/${sid}`, { text }),
  confirmStage: (id, sid, gates) => req('POST', `/api/projects/${id}/stages/${sid}/confirm`, { gates }),
  resetStage: (id, sid) => req('POST', `/api/projects/${id}/stages/${sid}/reset`, {}),

  runGate: (id, gate) => req('GET', `/api/projects/${id}/gates?gate=${encodeURIComponent(gate)}`),
  runStageGates: (id, stage) => req('GET', `/api/projects/${id}/gates?stage=${encodeURIComponent(stage)}`),
  runAllGates: (id) => req('GET', `/api/projects/${id}/gates`),

  listRefs: (id) => req('GET', `/api/projects/${id}/refs`),
  addRef: (id, ref) => req('POST', `/api/projects/${id}/refs`, ref),
  importRefs: (id, text) => req('POST', `/api/projects/${id}/refs/import`, { text }),
  checkRefs: (id) => req('POST', `/api/projects/${id}/refs/check`, {}),
  removeRef: (id, rid) => req('DELETE', `/api/projects/${id}/refs/${rid}`),
  refsNetwork: (id, { ref, top, limit } = {}) => {
    const qs = new URLSearchParams();
    if (ref) qs.set('ref', ref);
    if (top) qs.set('top', top);
    if (limit) qs.set('limit', limit);
    return req('GET', `/api/projects/${id}/refs/network?${qs}`);
  },
  deepResearch: (id, body) => req('POST', `/api/projects/${id}/research/deep`, body),
  deepReport: (id) => req('GET', `/api/projects/${id}/research/report`),

  listEvidence: (id) => req('GET', `/api/projects/${id}/evidence`),
  addEvidence: (id, card) => req('POST', `/api/projects/${id}/evidence`, card),
  removeEvidence: (id, eid) => req('DELETE', `/api/projects/${id}/evidence/${eid}`),

  listFigures: (id) => req('GET', `/api/projects/${id}/figures`),
  addFigure: (id, spec) => req('POST', `/api/projects/${id}/figures`, spec),
  removeFigure: (id, name) => req('DELETE', `/api/projects/${id}/figures/${encodeURIComponent(name)}`),

  events: (id) => req('GET', `/api/projects/${id}/events`),

  searchRefs: (query, { year, to, rows } = {}) => {
    const qs = new URLSearchParams({ query });
    if (year) qs.set('year', year);
    if (to) qs.set('to', to);
    if (rows) qs.set('rows', rows);
    return req('GET', `/api/refs/search?${qs}`);
  },
  openFolder: (projectId, what = 'project') => req('POST', '/api/open-folder', { projectId, what }),

  exportDoc: (id, fmt, includeDeliverables) => req('POST', `/api/projects/${id}/export`, { fmt, includeDeliverables }),

  aiOnce: (projectId, actionId, input) => req('POST', '/api/ai', { projectId, actionId, input }),

  // 停止后台服务（需自定义头 + confirm，防跨站误触发）
  shutdown: () => req('POST', '/api/shutdown', { confirm: true }),
};

// 图表渲染 PNG 的直链（带版本参数，重新渲染后可破缓存）
export const figureUrl = (projectId, name, v) =>
  `/api/projects/${projectId}/figures/${encodeURIComponent(name)}/render${v ? `?v=${encodeURIComponent(v)}` : ''}`;

// SSE 流式执行技能动作
export async function aiStream({ projectId, actionId, input, onDelta, onDone, onError }) {
  const res = await fetch(BASE + '/api/ai/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId, actionId, input }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    onError?.(new Error(data?.error?.message || `请求失败 ${res.status}`));
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split('\n\n');
    buf = parts.pop();
    for (const part of parts) {
      const line = part.trim();
      if (!line.startsWith('data:')) continue;
      let evt;
      try { evt = JSON.parse(line.slice(5).trim()); } catch { continue; }
      if (evt.type === 'delta') onDelta?.(evt.text, evt.len);
      else if (evt.type === 'done') onDone?.(evt.result);
      else if (evt.type === 'error') onError?.(new Error(evt.message));
    }
  }
}

// 文件解析（二进制 PUT）
export async function parseUpload(file) {
  const res = await fetch(`/api/parse?filename=${encodeURIComponent(file.name)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: await file.arrayBuffer(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || '解析失败');
  return data;
}

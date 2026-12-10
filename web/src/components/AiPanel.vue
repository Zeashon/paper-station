<script setup>
// AI 侧栏：当前阶段可用技能动作 + 流式输出 + 落地操作
import { computed, reactive, ref } from 'vue';
import { useStore } from '../store.js';
import { api, aiStream } from '../api.js';
import { Sparkles, Copy, ArrowDownToLine, Replace, Ban, FilePlus2, Braces } from 'lucide-vue-next';

const props = defineProps({
  projectId: { type: String, required: true },
  stageId: { type: String, required: true },
});
const emit = defineEmits(['artifact-append', 'artifact-replace', 'evidence-added']);

const store = useStore();
const state = reactive({ running: false, actionId: null, out: '', result: null, error: '' });
const input = ref('');

const actions = computed(() => {
  const stage = store.stages.find(s => s.id === props.stageId);
  return stage?.actions || [];
});

async function run(actionId) {
  if (!store.modelConfigured) return store.toast('模型未配置：请先到「模型设置」填写 Base URL 与 Model', true);
  state.running = true; state.actionId = actionId; state.out = ''; state.result = null; state.error = '';
  await aiStream({
    projectId: props.projectId, actionId, input: input.value,
    onDelta: (d) => { state.out += d; },
    onDone: (r) => { state.result = r; },
    onError: (e) => { state.error = e.message; store.toast(e.message, true); },
  });
  state.running = false;
}

async function appendOut() {
  if (!state.result?.content) return;
  emit('artifact-append', state.result.content);
  store.toast('已追加到产物末尾');
}
async function replaceOut() {
  if (!state.result?.content) return;
  emit('artifact-replace', state.result.content);
  store.toast('已替换产物内容（旧版已快照）');
}
async function saveEvidence() {
  if (!state.result?.json) return;
  await api.addEvidence(props.projectId, { ...state.result.json, refTitle: input.value.slice(0, 60) || '（AI 抽取）' });
  emit('evidence-added');
  store.toast('证据卡已入库');
}

// 导出提示词包：交给外部智能体用其自带模型执行（不需要配置本项目的模型）
async function copyPrompt() {
  try {
    const r = await fetch('/api/ai/prompt', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: props.projectId, actionId: state.actionId || actions.value[0]?.id, input: input.value }),
    });
    const pkg = await r.json();
    if (!r.ok) throw new Error(pkg?.error?.message || '获取提示词失败');
    await navigator.clipboard.writeText(`=== SYSTEM ===\n${pkg.system}\n\n=== USER ===\n${pkg.user}`);
    store.toast('提示词已复制，可粘贴给任意智能体/模型执行');
  } catch (e) { store.toast(e.message, true); }
}
</script>

<template>
  <div class="card">
    <div class="card-title"><Sparkles :size="16" style="color:var(--accent)"/>AI 技能动作<span class="sub">当前阶段可用</span></div>

    <div v-if="!actions.length" class="hint">本阶段（{{ stageId }}）为纯表单/检查点阶段，没有 AI 动作。</div>
    <div v-else class="ai-actions">
      <button v-for="a in actions" :key="a.id" class="btn small" :disabled="state.running"
        :title="a.desc + '（来源方法论：' + (a.source || '') + '）'" @click="run(a.id)">{{ a.name }}</button>
    </div>
    <div v-if="actions.length" style="margin-top:10px">
      <div class="row" style="justify-content:space-between;margin-bottom:6px">
        <span class="hint">未配模型也能用：复制提示词交给外部智能体</span>
        <button class="btn small ghost" @click="copyPrompt" :disabled="!actions.length" title="复制完整提示词（含规范卡），可粘贴给任意模型/智能体"><Braces :size="13"/>复制提示词</button>
      </div>
      <label class="field" style="margin-bottom:8px">
        <span class="lb">补充输入（可选，传给所选动作）</span>
        <textarea v-model="input" rows="3" placeholder="如：粘贴文献摘要给 read.card；写明章节名给 write.section"></textarea>
      </label>
    </div>

    <div v-if="state.running || state.out" style="margin-top:12px">
      <div class="row" style="justify-content:space-between;margin-bottom:6px">
        <span class="hint"><b>{{ state.actionId }}</b> · {{ state.running ? '生成中' : '完成' }}<span v-if="state.result"> · {{ (state.result.ms / 1000).toFixed(1) }}s</span></span>
        <span class="row" style="gap:4px">
          <button v-if="state.out && !state.running" class="btn small ghost" title="复制" @click="navigator.clipboard.writeText(state.out)"><Copy :size="13"/></button>
          <button v-if="state.result?.output === 'markdown' && !state.running" class="btn small" @click="appendOut" title="追加到产物末尾"><ArrowDownToLine :size="13"/>追加</button>
          <button v-if="state.result?.output === 'markdown' && !state.running" class="btn small" @click="replaceOut" title="替换产物（旧版快照）"><Replace :size="13"/>替换</button>
          <button v-if="state.result?.json && !state.running" class="btn small primary" @click="saveEvidence"><FilePlus2 :size="13"/>存为证据卡</button>
          <button v-if="state.running" class="btn small ghost" disabled><Ban :size="13"/>流式中…</button>
        </span>
      </div>
      <div class="ai-out" :class="{ blink: state.running }">{{ state.out || (state.running ? '' : '（无输出）') }}</div>
      <div v-if="state.error" class="issue critical" style="margin-top:8px">{{ state.error }}</div>
      <div v-if="state.result?.usage" class="hint" style="margin-top:6px">
        tokens: {{ state.result.usage.total_tokens ?? '-' }} · <span class="mono">{{ state.result.skill }}</span>
      </div>
    </div>
  </div>
</template>

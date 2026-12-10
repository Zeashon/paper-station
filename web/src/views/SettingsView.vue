<script setup>
// 模型设置：OpenAI 兼容接口配置与连通测试
import { reactive, ref } from 'vue';
import { useStore } from '../store.js';
import { api } from '../api.js';
import { Settings, Zap } from 'lucide-vue-next';

const store = useStore();
const form = reactive({ baseUrl: '', apiKey: '', model: '', temperature: 0.4, maxTokens: 4096 });
const testing = ref(false);
const testResult = ref(null);
const testError = ref('');

async function load() {
  const s = await store.loadSettings();
  Object.assign(form, { baseUrl: s.baseUrl || '', apiKey: '', model: s.model || '', temperature: s.temperature, maxTokens: s.maxTokens });
}
load();

async function save() {
  const patch = { baseUrl: form.baseUrl.trim(), model: form.model.trim(), temperature: Number(form.temperature), maxTokens: Number(form.maxTokens) };
  if (form.apiKey.trim()) patch.apiKey = form.apiKey.trim();
  await api.saveSettings(patch);
  await store.loadHealth();
  form.apiKey = '';
  await load();
  store.toast('配置已保存（仅存本机 data/settings.json）');
}
async function test() {
  testing.value = true; testResult.value = null; testError.value = '';
  try { testResult.value = await api.testSettings(); await store.loadHealth(); }
  catch (e) { testError.value = e.message; }
  testing.value = false;
}
</script>

<template>
  <div class="card" style="max-width:640px">
    <div class="card-title"><Settings :size="16"/>模型设置<span class="sub">OpenAI 兼容接口 · 未配置时全流程仍可离线跑（规则模式）</span></div>

    <label class="field"><span class="lb req">Base URL</span>
      <input type="text" v-model="form.baseUrl" placeholder="如 https://api.example.com/v1（末尾带不带 /v1 均可）" />
    </label>
    <label class="field"><span class="lb">API Key<span style="color:var(--ink-3);font-weight:400">（{{ store.settings?.apiKeySet ? '已配置，留空则不修改' : '未配置' }}）</span></span>
      <input type="password" v-model="form.apiKey" placeholder="sk-…（仅保存在本机）" autocomplete="new-password" />
    </label>
    <label class="field"><span class="lb req">Model</span>
      <input type="text" v-model="form.model" placeholder="如 deepseek-chat / gpt-4o / qwen-max" />
    </label>
    <div class="row">
      <label class="field" style="flex:1"><span class="lb">Temperature</span><input type="number" v-model="form.temperature" step="0.1" min="0" max="2" /></label>
      <label class="field" style="flex:1"><span class="lb">Max Tokens</span><input type="number" v-model="form.maxTokens" step="512" min="256" max="32768" /></label>
    </div>

    <div class="row">
      <button class="btn primary" @click="save">保存配置</button>
      <button class="btn" :disabled="testing || !(form.baseUrl && form.model)" @click="test"><Zap :size="14"/>{{ testing ? '测试中…' : '测试连通' }}</button>
    </div>

    <div v-if="testResult" class="gate pass" style="margin-top:14px">
      <div class="hd"><b>连通成功</b><span class="tag ok">{{ testResult.latencyMs }}ms</span></div>
      <div class="hint">模型 {{ testResult.model }} · 回复「{{ testResult.reply }}」</div>
    </div>
    <div v-if="testError" class="gate fail" style="margin-top:14px">
      <b>连通失败</b><div class="hint">{{ testError }}</div>
    </div>

    <div class="hint" style="margin-top:14px;line-height:1.9">
      数据边界：API Key 与项目数据全部保存在本机 <span class="mono">data/</span> 目录；除你配置的模型服务外，工作台不访问任何云端（DOI 核验除外，走 api.crossref.org，可不用）。<br />
      CLI 等价操作：<span class="kbd">npm run cli -- config set baseUrl ...</span> / <span class="kbd">npm run cli -- config test</span>
    </div>
  </div>
</template>

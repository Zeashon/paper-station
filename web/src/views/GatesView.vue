<script setup>
// 质检台：一次跑全部 11 个质量门，输出总览
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useStore } from '../store.js';
import { api } from '../api.js';
import GateReport from '../components/GateReport.vue';
import { ShieldCheck } from 'lucide-vue-next';

const route = useRoute();
const store = useStore();
const projectId = computed(() => route.params.projectId);
const reports = ref([]);
const running = ref(false);

const passedCount = computed(() => reports.value.filter(r => r.passed).length);

async function runAll() {
  running.value = true;
  try {
    const list = store.meta?.gates || [];
    const rs = [];
    for (const g of list) rs.push(await api.runGate(projectId.value, g));
    reports.value = rs;
  } catch (e) { store.toast(e.message, true); }
  running.value = false;
}
</script>

<template>
  <div class="card">
    <div class="card-title"><ShieldCheck :size="16"/>质检台<span class="sub">全部质量门一次运行 · 离线可用</span>
      <span style="flex:1"></span>
      <button class="btn primary small" :disabled="running" @click="runAll">{{ running ? '检查中…' : '运行全部质量门' }}</button>
    </div>

    <div v-if="reports.length" class="row" style="margin-bottom:14px">
      <span class="tag" :class="passedCount === reports.length ? 'ok' : 'danger'">通过 {{ passedCount }}/{{ reports.length }}</span>
      <span class="tag">平均评分 {{ (reports.reduce((a, r) => a + r.score, 0) / reports.length).toFixed(1) }}</span>
    </div>

    <div v-if="reports.length">
      <GateReport v-for="r in reports" :key="r.id" :report="r" />
    </div>
    <div v-else class="empty">
      <div class="big">尚未运行</div>
      质量门检查正文结构、证据绑定、防御性表达、机械痕迹、引用真实性与审稿预演。<br />
      建议 S6 写作中期与 S8 引用完成后各跑一次；确认阶段也会自动执行所属门禁。
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { CheckCircle2, XCircle, ChevronRight } from 'lucide-vue-next';

const props = defineProps({ report: { type: Object, required: true } });
const sevClass = { critical: 'critical', warn: 'warn', info: '' };
const scoreColor = computed(() => props.report.passed ? 'var(--ok)' : (props.report.score >= 3 ? 'var(--warn)' : 'var(--danger)'));
</script>

<template>
  <div class="gate" :class="report.passed ? 'pass' : 'fail'">
    <div class="hd">
      <component :is="report.passed ? CheckCircle2 : XCircle" :size="15" :stroke-width="2"
        :style="{ color: report.passed ? 'var(--ok)' : 'var(--danger)' }" />
      <span class="nm">{{ report.name }}</span>
      <span class="score" :style="{ color: scoreColor }">{{ report.score }}<span style="font-size:10px;color:var(--ink-3)">/5</span></span>
    </div>
    <div v-if="report.stats" class="row" style="gap:6px;margin-top:6px">
      <span v-for="(v, k) in report.stats" :key="k" class="tag">{{ k }}: {{ Array.isArray(v) ? v.length : v }}</span>
    </div>
    <div v-for="(i, idx) in (report.issues || []).slice(0, 8)" :key="idx" class="issue" :class="sevClass[i.severity]">
      <b>[{{ i.severity === 'critical' ? '严重' : i.severity === 'warn' ? '警告' : '提示' }}]</b>
      <span v-if="i.location" class="loc"> {{ i.location }}：</span>{{ i.message }}
      <div v-if="i.suggestion" style="color:var(--ink-2);margin-top:2px">→ {{ i.suggestion }}</div>
    </div>
    <div v-if="report.dims" style="margin-top:8px">
      <div v-for="d in report.dims" :key="d.dim" class="row" style="justify-content:space-between;font-size:12.5px;padding:3px 0">
        <span>{{ d.dim }}<span style="color:var(--ink-3)"> · {{ d.note }}</span></span>
        <span class="tag" :class="d.score >= 4 ? 'ok' : d.score >= 3 ? 'warn' : 'danger'">{{ d.score }}/5</span>
      </div>
      <div v-if="report.fatal?.length" class="issue critical" style="margin-top:6px">
        <b>Top 致命问题</b>
        <div v-for="(f, i) in report.fatal" :key="i" style="margin-top:3px">{{ i + 1 }}. {{ f }}</div>
      </div>
    </div>
    <div v-if="report.issues?.length > 8" class="hint" style="margin-top:6px">
      仅显示前 8 条，共 {{ report.issues.length }} 条（CLI：paper gates run {{ report.id }} --json 查看全部）
    </div>
  </div>
</template>

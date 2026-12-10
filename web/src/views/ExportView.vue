<script setup>
// 导出中心：md / html / docx / bibtex / json
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from '../store.js';
import { api } from '../api.js';
import { FileDown, Copy, CheckCircle2, FolderSearch } from 'lucide-vue-next';

const route = useRoute();
const router = useRouter();
const store = useStore();
const projectId = computed(() => route.params.projectId);
const includeDeliverables = ref(false);
const busy = ref('');
const results = ref([]);

const formats = [
  { fmt: 'docx', label: 'Word (.docx)', desc: '标题层级/表格/列表/加粗均转换，可直接套学校模板' },
  { fmt: 'html', label: 'HTML (.html)', desc: '自带打印样式，浏览器打开后 Ctrl+P 可存 PDF' },
  { fmt: 'md', label: 'Markdown (.md)', desc: '过程资产，便于版本管理与再加工' },
  { fmt: 'bibtex', label: 'BibTeX (.bib)', desc: '文献库整体导出，Zotero/LaTeX 可直接引用' },
  { fmt: 'json', label: '项目全量 (.json)', desc: '项目+产物+文献，备份迁移用' },
];

async function doExport(fmt) {
  busy.value = fmt;
  try {
    const r = await api.exportDoc(projectId.value, fmt, includeDeliverables.value);
    results.value = [{ fmt, ...r, ok: true }];
    store.toast(`已导出 ${r.path}`);
  } catch (e) { store.toast(e.message, true); }
  busy.value = '';
}
function copyPath(p) { navigator.clipboard.writeText(p); store.toast('路径已复制'); }
async function openExportsFolder() {
  try { const r = await api.openFolder(projectId.value, 'exports'); store.toast(`已打开：${r.opened}`); }
  catch (e) { store.toast(e.message, true); }
}
const confirmedCount = computed(() => Object.values(store.current?.stageStatus || {}).filter(s => s.status === 'confirmed').length);
</script>

<template>
  <div class="card">
    <div class="card-title"><FileDown :size="16"/>导出中心<span class="sub">{{ store.current?.name }}</span>
      <span style="flex:1"></span>
      <button class="btn small" @click="openExportsFolder" title="在资源管理器中打开导出目录"><FolderSearch :size="13"/>打开导出文件夹</button>
    </div>

    <div class="row" style="margin-bottom:14px">
      <span class="tag" :class="confirmedCount >= 10 ? 'ok' : 'warn'">已确认 {{ confirmedCount }}/10 阶段</span>
      <label class="row" style="gap:6px;font-size:13px">
        <input type="checkbox" v-model="includeDeliverables" style="width:auto" />
        附带 S9 交付物附录（摘要 / cover letter / 审稿回复 / PPT 提纲）
      </label>
    </div>

    <div class="grid2">
      <div v-for="f in formats" :key="f.fmt" class="gate" style="margin:0">
        <div class="hd">
          <span class="nm">{{ f.label }}</span>
          <button class="btn small primary" :disabled="busy === f.fmt" @click="doExport(f.fmt)">
            {{ busy === f.fmt ? '导出中…' : '导出' }}
          </button>
        </div>
        <div class="hint">{{ f.desc }}</div>
      </div>
    </div>

    <div v-if="results.length" style="margin-top:16px">
      <div v-for="r in results" :key="r.fmt" class="gate pass">
        <div class="hd">
          <CheckCircle2 :size="15" style="color:var(--ok)" />
          <span class="nm mono">{{ r.path }}</span>
          <button class="btn small ghost" @click="copyPath(r.path)"><Copy :size="13"/>复制路径</button>
        </div>
        <div class="hint">{{ r.bytes }} 字节<span v-if="r.stats"> · 正文 {{ r.stats.words || '-' }} 字 · 文献 {{ r.stats.refs ?? '-' }} 条</span></div>
      </div>
      <div class="hint" style="margin-top:8px">
        导出目录：<span class="mono">data/projects/{{ projectId }}/exports/</span>；也可以在命令行执行 <span class="kbd">npm run cli -- export docx --project {{ projectId }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useStore } from '../store.js';
import { api } from '../api.js';
import { Plus, FolderOpen, FolderSearch, Trash2 } from 'lucide-vue-next';

const store = useStore();
const router = useRouter();
const showNew = ref(false);
const form = reactive({ name: '', paperType: 'journal', paradigm: 'empirical', discipline: '社会科学', language: 'zh', venue: '', citationStyle: 'GB/T 7714', wordTarget: 8000 });

const paperTypeLabels = { journal: '期刊论文', conference: '会议论文', thesis: '学位论文', course: '课程论文' };

async function create() {
  if (!form.name.trim()) return store.toast('请填写项目名称', true);
  try {
    const created = await api.createProject({
      name: form.name.trim(),
      meta: {
        paperType: form.paperType, paradigm: form.paradigm, discipline: form.discipline, language: form.language,
        venue: form.venue, citationStyle: form.citationStyle, wordTarget: Number(form.wordTarget) || 8000,
      },
    });
    await store.loadProjects();
    showNew.value = false;
    form.name = '';
    store.toast(`已创建「${created.name}」，从 S0 立项开始`);
    router.push(`/workbench/${created.id}`);
  } catch (e) { store.toast(e.message, true); }
}

async function remove(p) {
  if (!confirm(`删除项目「${p.name}」？产物与文献库将一并删除，不可恢复。`)) return;
  await api.deleteProject(p.id).catch(e => store.toast(e.message, true));
  if (store.current?.id === p.id) store.current = null;
  await store.loadProjects();
  store.toast('已删除');
}

function open(p) { router.push(`/workbench/${p.id}`); }
async function openFolder(p) {
  try { const r = await api.openFolder(p.id, 'project'); store.toast(`已打开：${r.opened}`); }
  catch (e) { store.toast(e.message, true); }
}
</script>

<template>
  <div class="card">
    <div class="card-title">论文项目<span class="sub">每个项目独立走完 10 阶段闭环</span>
      <span style="flex:1"></span>
      <button class="btn primary small" @click="showNew = !showNew"><Plus :size="14"/>新建论文项目</button>
    </div>

    <div v-if="showNew" style="border:1px solid var(--line);border-radius:var(--radius-sm);padding:14px;margin-bottom:14px;background:#FBFCFE">
      <div class="grid2">
        <label class="field"><span class="lb req">项目名称</span><input type="text" v-model="form.name" placeholder="如：私有化大模型政务办公效能研究" /></label>
        <label class="field"><span class="lb req">研究类型</span>
          <select v-model="form.paperType">
            <option v-for="(v, k) in paperTypeLabels" :key="k" :value="k">{{ v }}</option>
          </select>
        </label>
        <label class="field"><span class="lb req">研究范式（决定章节结构与门禁口径）</span>
          <select v-model="form.paradigm">
            <option v-for="(o, k) in (store.meta?.paradigms || {})" :key="k" :value="k">{{ o.label }}</option>
          </select>
        </label>
        <label class="field"><span class="lb req">学科</span>
          <select v-model="form.discipline"><option v-for="d in (store.meta?.disciplines || [])" :key="d" :value="d">{{ d }}</option></select>
        </label>
        <label class="field"><span class="lb req">写作语言</span>
          <select v-model="form.language"><option value="zh">中文</option><option value="en">英文</option></select>
        </label>
        <label class="field"><span class="lb">目标期刊 / 学校</span><input type="text" v-model="form.venue" placeholder="选填" /></label>
        <label class="field"><span class="lb req">引用格式</span>
          <select v-model="form.citationStyle"><option v-for="c in (store.meta?.citationStyles || [])" :key="c" :value="c">{{ c }}</option></select>
        </label>
        <label class="field"><span class="lb req">目标字数</span><input type="number" v-model="form.wordTarget" min="1000" max="120000" step="500" /></label>
      </div>
      <div class="row"><button class="btn primary" @click="create">创建并进入工作台</button><button class="btn" @click="showNew = false">取消</button></div>
    </div>

    <table class="grid" v-if="store.projects.length">
      <thead><tr><th>项目</th><th>类型 / 学科</th><th>进度</th><th>当前阶段</th><th>更新时间</th><th style="width:130px"></th></tr></thead>
      <tbody>
        <tr v-for="p in store.projects" :key="p.id">
          <td><b style="font-family:var(--font-display)">{{ p.name }}</b><div class="mono" style="color:var(--ink-3)">{{ p.id }}</div></td>
          <td>{{ paperTypeLabels[p.meta?.paperType] || p.meta?.paperType || '-' }}<div style="color:var(--ink-3);font-size:12px">{{ p.meta?.paradigm ? ((store.meta?.paradigms?.[p.meta.paradigm]?.label || p.meta.paradigm) + ' · ') : '' }}{{ p.meta?.discipline }}</div></td>
          <td><span class="tag" :class="p.progress.confirmed >= 10 ? 'ok' : ''">{{ p.progress.confirmed }}/10 阶段</span></td>
          <td><span class="tag accent">{{ p.stageId }}</span></td>
          <td style="color:var(--ink-3);font-size:12px">{{ (p.updatedAt || '').replace('T', ' ').slice(0, 16) }}</td>
          <td>
            <button class="btn small" @click="open(p)" title="进入工作台（表单/产物/门禁/AI）"><FolderOpen :size="13"/>工作台</button>
            <button class="btn small" @click="openFolder(p)" title="在资源管理器中打开项目文件夹（artifacts/refs/exports）"><FolderSearch :size="13"/>文件夹</button>
            <button class="btn small danger" @click="remove(p)"><Trash2 :size="13"/></button>
          </td>
        </tr>
      </tbody>
    </table>
    <div v-else class="empty">
      <div class="big">还没有论文项目</div>
      新建一个项目，从立项约束开始，走完「选题 → 检索 → 精读 → 综述 → 大纲 → 写作 → 改稿 → 引用 → 交付」十个阶段。
    </div>
  </div>
</template>

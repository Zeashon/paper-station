<script setup>
import { computed, onMounted, onBeforeUnmount, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from './store.js';
import { api } from './api.js';
import {
  FolderOpen, PenLine, BookOpen, BarChart3, ShieldCheck, FileDown, Settings, CircleHelp, Power,
  CheckCircle2, TriangleAlert, X,
} from 'lucide-vue-next';

const store = useStore();
const route = useRoute();
const router = useRouter();

// ---------- 退出流程：关闭提醒（原生弹窗）+ 退出选择（自定义弹窗） ----------
const showExit = ref(false);      // 退出选择弹窗
const farewell = ref(false);      // 服务已停止的告别页
const stopping = ref(false);      // 正在停止服务
const skipUnloadPrompt = ref(false); // 用户已通过弹窗做出选择，跳过关闭提醒

function onBeforeUnload(e) {
  if (skipUnloadPrompt.value || farewell.value) return;
  // 原生关闭弹窗：提醒服务仍在运行；浏览器不允许在此弹窗放自定义按钮，
  // 「同时停止服务」请走页面内「退出」按钮
  e.preventDefault();
  e.returnValue = '砚台后台服务仍在运行。若要同时停止服务，请取消后点击右上角「退出」选择「停止后台服务并退出」。';
  return e.returnValue;
}

async function closeBrowserOnly() {
  skipUnloadPrompt.value = true;
  window.close();
  // 浏览器通常拒绝网页自行关闭用户打开的标签
  setTimeout(() => {
    skipUnloadPrompt.value = false;
    showExit.value = false;
    store.toast('浏览器不允许网页自行关闭标签页，请手动关闭（服务保留运行）');
  }, 300);
}

async function stopServiceAndExit() {
  if (stopping.value) return;
  stopping.value = true;
  try {
    await api.shutdown();
    skipUnloadPrompt.value = true;
    farewell.value = true;
    showExit.value = false;
    window.close(); // 若被浏览器拒绝，停留在告别页
  } catch (e) {
    store.toast(`停止服务失败：${e.message}（可手动关闭本页，服务保留）`, true);
  }
  stopping.value = false;
}

onMounted(() => {
  window.addEventListener('beforeunload', onBeforeUnload);
});
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload);
});

const hasProject = computed(() => Boolean(store.current));
const projectId = computed(() => store.current?.id || route.params.projectId);
const confirmedCount = computed(() =>
  Object.values(store.current?.stageStatus || {}).filter(s => s.status === 'confirmed').length);

const nav = computed(() => [
  { to: '/projects', label: '论文项目', icon: FolderOpen, show: true },
  { to: `/workbench/${projectId.value}`, label: '写作工作台', icon: PenLine, show: hasProject.value },
  { to: `/library/${projectId.value}`, label: '文献与证据', icon: BookOpen, show: hasProject.value },
  { to: `/figures/${projectId.value}`, label: '图表工坊', icon: BarChart3, show: hasProject.value },
  { to: `/gates/${projectId.value}`, label: '质检台', icon: ShieldCheck, show: hasProject.value },
  { to: `/export/${projectId.value}`, label: '导出中心', icon: FileDown, show: hasProject.value },
  { to: '/settings', label: '模型设置', icon: Settings, show: true },
  { to: '/help', label: '使用帮助', icon: CircleHelp, show: true },
]);

const navGroups = computed(() => {
  const groups = [];
  for (const item of nav.value.filter(i => i.show)) {
    const isProjectItem = ['/projects', '/settings', '/help'].includes(item.to);
    const key = isProjectItem ? 'GENERAL' : 'PROJECT';
    const g = groups.find(x => x.key === key);
    if (g) g.items.push(item); else groups.push({ key, items: [item] });
  }
  return groups;
});

const groupTitle = { GENERAL: '工作台', PROJECT: '当前论文' };

function isActive(to) {
  if (to === '/projects') return route.path === '/projects' || route.path === '/';
  return route.path === to;
}

onMounted(async () => {
  await Promise.all([store.loadMeta().catch(() => {}), store.loadHealth().catch(() => {}), store.loadProjects().catch(() => {})]);
  const pid = route.params.projectId;
  if (pid && !store.current) await store.loadProject(pid).catch(() => {});
});
</script>

<template>
  <div class="layout">
    <aside class="side">
      <div class="brand">
        <div class="logo">砚</div>
        <div class="t">砚台 · 论文工作台<small>PAPER STATION</small></div>
      </div>
      <template v-for="g in navGroups" :key="g.key">
        <div class="nav-group">{{ groupTitle[g.key] }}</div>
        <router-link v-for="item in g.items" :key="item.to" :to="item.to" class="nav-item"
          :class="{ active: isActive(item.to) }">
          <component :is="item.icon" :size="16" :stroke-width="1.8" />{{ item.label }}
        </router-link>
      </template>
      <div style="margin-top:18px;padding:10px;border-top:1px solid var(--line);font-size:11.5px;color:var(--ink-3);line-height:1.8">
        CLI 与 HTTP 接口<br />详见 <b>帮助页 · docs/CLI.md</b>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <div class="project-chip">
          <template v-if="hasProject">
            <b>{{ store.current.name }}</b>
            <span class="tag accent">{{ store.current.stageId }} · {{ store.currentStage?.name || '' }}</span>
            <span class="tag" :class="confirmedCount >= 10 ? 'ok' : ''">已确认 {{ confirmedCount }}/10</span>
          </template>
          <template v-else>
            <b style="font-family:var(--font-body);font-weight:600;color:var(--ink-2)">未选择项目</b>
          </template>
        </div>
        <div class="spacer"></div>
        <span class="row" style="gap:6px" title="模型连接状态">
          <span class="dot" :class="store.modelConfigured ? 'ok' : 'warn'"></span>
          <span style="font-size:12px;color:var(--ink-2)">{{ store.modelConfigured ? '模型已配置' : '规则模式（未配模型）' }}</span>
        </span>
        <router-link to="/settings" class="btn small" v-if="!store.modelConfigured">去配置模型</router-link>
        <router-link to="/help" class="btn small ghost">帮助</router-link>
        <button class="btn small danger" title="关闭浏览器 / 停止后台服务" @click="showExit = true">
          <Power :size="13"/>退出
        </button>
      </header>

      <div class="content">
        <router-view :key="route.fullPath" />
      </div>
    </div>

    <div v-for="t in store.toasts" :key="t.id" class="toast" :class="{ err: t.err }">
      <component :is="t.err ? TriangleAlert : CheckCircle2" :size="16" :stroke-width="2" style="flex:none;margin-top:2px" />
      <span>{{ t.msg }}</span>
    </div>

    <!-- 退出选择弹窗 -->
    <div v-if="showExit" class="modal-mask">
      <div class="modal card">
        <div class="card-title"><Power :size="16"/>退出工作台<span class="sub">后台服务正在运行（127.0.0.1:8790）</span></div>
        <p class="hint" style="margin:8px 0 4px">选择退出方式（若开了多个标签页，停止服务会影响所有页面）：</p>
        <div class="exit-opts">
          <button class="btn" :disabled="stopping" @click="closeBrowserOnly">仅关闭浏览器（服务保留运行）</button>
          <button class="btn danger" :disabled="stopping" @click="stopServiceAndExit">
            <Power :size="13"/>{{ stopping ? '正在停止…' : '停止后台服务并退出' }}
          </button>
          <button class="btn ghost" :disabled="stopping" @click="showExit = false">取消，继续使用</button>
        </div>
      </div>
    </div>

    <!-- 服务已停止告别页 -->
    <div v-if="farewell" class="modal-mask">
      <div class="modal card" style="text-align:center;max-width:420px">
        <div class="card-title" style="justify-content:center">后台服务已停止</div>
        <p class="hint" style="line-height:2">本页面已不可操作，可以关闭此标签页。<br />下次使用请双击桌面/项目目录下的「启动论文工作台.bat」。</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-mask { position: fixed; inset: 0; background: rgba(31,36,48,.35); display: flex; align-items: center; justify-content: center; z-index: 60; }
.modal { width: min(520px, 92vw); margin: 0; box-shadow: 0 8px 32px rgba(31,36,48,.18); }
.exit-opts { display: grid; gap: 10px; margin-top: 12px; }
.exit-opts .btn { width: 100%; justify-content: center; }
</style>

<script setup>
// 工作台：左侧阶段导航 + 中部（表单/产物/门禁/确认点）+ 右侧 AI 动作
import { computed, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from '../store.js';
import { api } from '../api.js';
import { mdToHtml } from '../md.js';
import AiPanel from '../components/AiPanel.vue';
import GateReport from '../components/GateReport.vue';
import { Save, Eye, PencilLine, ShieldCheck, ArrowRight, RotateCcw, Flag } from 'lucide-vue-next';

const route = useRoute();
const router = useRouter();
const store = useStore();

const projectId = computed(() => route.params.projectId);
const stageId = ref(route.params.stageId || null);
const artifact = ref('');
const artifactDirty = ref(false);
const preview = ref(false);
const form = reactive({});
const gateReports = ref([]);
const gateRunning = ref(false);
const validating = ref(null);
const confirmBusy = ref(false);
// 人工自查清单：逐项勾选后才允许确认（清单来自后端 STAGES[].checks）
const checkedChecks = ref([]);
const stageChecks = computed(() => stage.value?.checks || []);
const checksAllDone = computed(() => stageChecks.value.length === 0 || checkedChecks.value.filter(Boolean).length === stageChecks.value.length);

const project = computed(() => store.current);
const stage = computed(() => store.stages.find(s => s.id === (stageId.value || project.value?.stageId)) || null);
const sid = computed(() => stage.value?.id || 's0');
watch(() => sid.value, () => { checkedChecks.value = []; });
const phaseMap = { 准备: ['s0', 's1'], 研究: ['s2', 's3', 's4'], 写作: ['s5', 's6', 's7'], 成稿: ['s8', 's9'] };
const phases = computed(() => Object.entries(phaseMap).map(([name, ids]) => ({ name, on: ids.includes(sid.value) })));
const stageStatus = (id) => project.value?.stageStatus?.[id]?.status || 'pending';
const isCurrentStage = (id) => id === (project.value?.stageId);

async function loadAll() {
  if (store.current?.id !== projectId.value) await store.loadProject(projectId.value);
  stageId.value = route.params.stageId || project.value.stageId;
  await reloadStage();
}
async function reloadStage() {
  const s = sid.value;
  // 表单
  const data = project.value?.forms?.[s] || {};
  Object.keys(form).forEach(k => delete form[k]);
  Object.assign(form, data);
  // 产物
  if (stage.value?.artifact) {
    const r = await api.getArtifact(projectId.value, s);
    artifact.value = r.text || '';
  } else artifact.value = '';
  artifactDirty.value = false;
  gateReports.value = [];
  validating.value = null;
}

watch(() => route.fullPath, loadAll);
loadAll();

function gotoStage(id) { router.push(`/workbench/${projectId.value}/${id}`); }

async function saveForm() {
  try {
    const patch = { forms: { [sid.value]: { ...form } } };
    // S0 立项表单与项目 meta 同源保存
    if (sid.value === 's0') {
      patch.meta = {
        paperType: form.paperType, discipline: form.discipline, language: form.language,
        venue: form.venue || '', citationStyle: form.citationStyle,
        wordTarget: Number(form.wordTarget) || 8000, notes: form.notes || '',
      };
    }
    await api.patchProject(projectId.value, patch);
    await store.refreshCurrent();
    store.toast('表单已保存');
  } catch (e) { store.toast(e.message, true); }
}
async function saveArtifact() {
  try {
    await api.putArtifact(projectId.value, sid.value, artifact.value);
    artifactDirty.value = false;
    store.toast('产物已保存（旧版自动快照）');
  } catch (e) { store.toast(e.message, true); }
}
async function appendArtifact(text) { artifact.value = artifact.value.replace(/\s*$/, '') + '\n\n' + text; await saveArtifact(); }
async function replaceArtifact(text) { artifact.value = text; await saveArtifact(); }

async function runGates() {
  gateRunning.value = true;
  try {
    const r = await api.runStageGates(projectId.value, sid.value);
    gateReports.value = r.gates || [];
    store.toast(r.passed ? '门禁全部通过' : '存在未通过的门禁，请处理后重跑', !r.passed);
  } catch (e) { store.toast(e.message, true); }
  gateRunning.value = false;
}

async function confirmStage(force = false) {
  confirmBusy.value = true;
  try {
    let gates = null;
    if (stage.value?.gates?.length && !gateReports.value.length) {
      const r = await api.runStageGates(projectId.value, sid.value);
      gateReports.value = r.gates || [];
      gates = r;
    } else if (gateReports.value.length) gates = { gates: gateReports.value, passed: gateReports.value.every(g => g.passed) };
    const failed = (gates?.gates || []).filter(g => !g.passed);
    if (failed.length && !force) {
      store.toast(`门禁未通过：${failed.map(g => g.name).join('、')}。修复后重跑，或选择强制确认（不推荐）`, true);
      confirmBusy.value = false;
      return;
    }
    const r = await api.confirmStage(projectId.value, sid.value, gates);
    await store.refreshCurrent();
    store.toast(r.next ? `${sid.value} 已确认，进入 ${r.next}` : '全部 10 阶段已确认，可前往导出中心');
    if (r.next) gotoStage(r.next); else router.push(`/export/${projectId.value}`);
  } catch (e) {
    store.toast(e.message, true);
    if (e.code === 'STAGE_PREREQ') validating.value = e.payload?.error?.missing || [];
  }
  confirmBusy.value = false;
}

async function resetStage() {
  await api.resetStage(projectId.value, sid.value).catch(e => store.toast(e.message, true));
  await store.refreshCurrent();
  store.toast(`已撤销 ${sid.value} 的确认`);
}

const wordCount = computed(() => {
  const t = artifact.value || '';
  const cjk = (t.match(/[\u4e00-\u9fff]/g) || []).length;
  const latin = (t.match(/[A-Za-z0-9]+/g) || []).length;
  return cjk + latin;
});
const renderedHtml = computed(() => mdToHtml(artifact.value));
</script>

<template>
  <div v-if="project && stage" class="workbench-grid" style="display:grid;grid-template-columns:230px minmax(0,1fr) 330px;gap:14px;align-items:start">

    <!-- 左：阶段导航 -->
    <div class="card" style="position:sticky;top:64px">
      <div class="card-title">阶段进度<span class="sub">{{ project.name }}</span></div>
      <div class="phase-bar"><span v-for="p in phases" :key="p.name" :class="{ on: p.on }" :title="p.name"></span></div>
      <div class="stage-list">
        <div v-for="s in store.stages" :key="s.id" class="stage-row"
          :class="{ current: s.id === sid, done: stageStatus(s.id) === 'confirmed' }" @click="gotoStage(s.id)">
          <span class="num">{{ stageStatus(s.id) === 'confirmed' ? '✓' : s.num }}</span>
          <span class="nm">{{ s.name }}<small>{{ s.phase }} · {{ s.id }}</small></span>
        </div>
      </div>
      <div class="hint" style="margin-top:10px">
        确认过的阶段不可跳过；未配模型时门禁/表单/导出照常可用，仅 AI 动作置灰。
      </div>
    </div>

    <!-- 中：阶段工作区 -->
    <div style="min-width:0">
      <div class="card">
        <div class="card-title">{{ stage.num }}. {{ stage.name }}<span class="tag accent">{{ stage.phase }}</span>
          <span v-if="stageStatus(sid) === 'confirmed'" class="tag ok">已确认</span>
        </div>
        <div class="hint" style="margin:-6px 0 12px">{{ stage.desc }}</div>

        <!-- 表单 -->
        <div v-if="stage.fields?.length">
          <div class="grid2" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">
            <label v-for="f in stage.fields" :key="f.key" class="field">
              <span class="lb" :class="{ req: (stage.required || []).includes(f.key) }">{{ f.label }}</span>
              <select v-if="f.type === 'select'" v-model="form[f.key]">
                <option v-for="o in f.options.options" :key="o.value" :value="o.value">{{ o.label }}</option>
              </select>
              <input v-else-if="f.type === 'number'" type="number" v-model="form[f.key]" :min="f.options.min" :max="f.options.max" :step="f.options.step" :placeholder="f.options.placeholder" />
              <textarea v-else-if="f.type === 'textarea'" v-model="form[f.key]" :placeholder="f.options.placeholder"></textarea>
              <input v-else type="text" v-model="form[f.key]" :placeholder="f.options.placeholder" />
            </label>
          </div>
          <div class="row"><button class="btn primary small" @click="saveForm"><Save :size="13"/>保存表单</button></div>
          <div v-if="validating?.length" class="gate fail" style="margin-top:12px">
            <b>确认前需补齐：</b>
            <div v-for="(m, i) in validating" :key="i" style="margin-top:3px">· {{ m }}</div>
          </div>
        </div>

        <!-- 产物 -->
        <div v-if="stage.artifact" style="margin-top:16px;border-top:1px dashed var(--line);padding-top:14px">
          <div class="row" style="justify-content:space-between;margin-bottom:8px">
            <b class="mono" style="color:var(--ink-2)">{{ stage.artifact }}</b>
            <span class="row" style="gap:6px">
              <span class="tag">{{ wordCount }} 字</span>
              <span v-if="artifactDirty" class="tag warn">未保存</span>
              <button v-if="!preview" class="btn small ghost" @click="preview = true"><Eye :size="13"/>预览</button>
              <button v-else class="btn small ghost" @click="preview = false"><PencilLine :size="13"/>编辑</button>
              <button class="btn small primary" :disabled="!artifactDirty" @click="saveArtifact"><Save :size="13"/>保存产物</button>
            </span>
          </div>
          <div class="editor" :class="{ twin: preview }">
            <textarea v-show="!preview" v-model="artifact" @input="artifactDirty = true"
              placeholder="此阶段的产物（Markdown）。可手写，也可用右侧 AI 动作生成后「追加/替换」。"></textarea>
            <div v-if="preview" class="preview" v-html="renderedHtml"></div>
          </div>
        </div>

        <!-- 门禁 -->
        <div v-if="stage.gates?.length" style="margin-top:16px;border-top:1px dashed var(--line);padding-top:14px">
          <div class="row" style="justify-content:space-between">
            <b style="color:var(--ink-2)">质量门（{{ stage.gates.length }} 个 · 离线可跑）</b>
            <button class="btn small" :disabled="gateRunning" @click="runGates"><ShieldCheck :size="13"/>{{ gateRunning ? '检查中…' : '运行门禁' }}</button>
          </div>
          <div style="margin-top:10px">
            <GateReport v-for="g in gateReports" :key="g.id" :report="g" />
            <div v-if="!gateReports.length" class="hint">确认阶段时会自动运行；也可先手动检查。</div>
          </div>
        </div>

        <!-- 确认点 -->
        <div style="margin-top:18px;border-top:1px solid var(--line);padding-top:14px">
          <template v-if="stageChecks.length">
            <b style="color:var(--ink-2)">人工自查清单（逐项核对后确认，机器查不到的靠这一步）</b>
            <div class="checklist">
              <label v-for="(c, i) in stageChecks" :key="i" class="check-item">
                <input type="checkbox" v-model="checkedChecks[i]" />
                <span>{{ c }}</span>
              </label>
            </div>
          </template>
          <div class="row" style="margin-top:10px">
            <button class="btn primary" :disabled="confirmBusy || stageStatus(sid) === 'confirmed' || !checksAllDone"
              :title="checksAllDone ? '' : '请先逐项核对上方自查清单'" @click="confirmStage(false)">
              <ArrowRight :size="14"/>确认 {{ sid }} 并进入下一阶段
            </button>
            <button v-if="gateReports.some(g => !g.passed) && stageStatus(sid) !== 'confirmed'" class="btn danger"
              title="门禁未过仍确认，审计会记录" @click="confirmStage(true)"><Flag :size="13"/>强制确认（不推荐）</button>
            <button v-if="stageStatus(sid) === 'confirmed'" class="btn" @click="resetStage"><RotateCcw :size="13"/>撤销确认</button>
            <span v-if="!checksAllDone" class="hint">还有 {{ stageChecks.length - checkedChecks.filter(Boolean).length }} 项未核对</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 右：AI 动作 -->
    <div style="position:sticky;top:64px;min-width:0">
      <AiPanel :project-id="projectId" :stage-id="sid"
        @artifact-append="appendArtifact" @artifact-replace="replaceArtifact" @evidence-added="reloadStage" />
      <div class="card" style="margin-top:14px">
        <div class="card-title">流程说明</div>
        <div class="hint" style="line-height:1.9">
          每个阶段 = 表单要件 + 产物 + 质量门 + 人工确认点。<br />
          AI 只在动作按钮里工作，产物落地前始终由你保存/确认——这是防止“编造一路到底”的设计底线。<br />
          引用真实性只能做到“可解析 + 元数据匹配”，未通过核验的条目会显式标红，不会静默放过。
        </div>
      </div>
    </div>
  </div>
  <div v-else class="empty">加载中…</div>
</template>

<style scoped>
.workbench-grid > .card[style*="sticky"] { position: sticky; }
.checklist { display: grid; gap: 6px; margin: 10px 0 4px; }
.check-item { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; color: var(--ink-2); line-height: 1.7; cursor: pointer; }
.check-item input { margin-top: 4px; flex: none; }
@media (max-width: 1200px) {
  .workbench-grid { grid-template-columns: minmax(0, 1fr) !important; }
  .workbench-grid > div { position: static !important; }
}
</style>

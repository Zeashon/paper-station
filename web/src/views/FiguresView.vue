<script setup>
// 图表工坊：论文级图表构建（spec 表单/JSON）→ matplotlib 渲染 → 预览/引用/管理
import { computed, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useStore } from '../store.js';
import { api, figureUrl } from '../api.js';
import { BarChart3, Plus, Trash2, Copy, Braces, RefreshCw, FileImage } from 'lucide-vue-next';

const route = useRoute();
const store = useStore();
const projectId = computed(() => route.params.projectId);

const types = [
  { value: 'bar', label: '柱状图（多系列分组）', hint: '各系列的类目（names）应一致；对比实验指标、模式评分' },
  { value: 'hbar', label: '横条图（单系列）', hint: '仅取第 1 个系列；排名、因素权重' },
  { value: 'line', label: '折线图（多系列）', hint: 'names 为 x 轴刻度；趋势与时间序列' },
  { value: 'pie', label: '饼图（单系列）', hint: '仅取第 1 个系列；构成占比' },
  { value: 'scatter', label: '散点图', hint: 'names 为 x 值、values 为 y 值；相关性' },
  { value: 'group_table', label: '分组横条表（阶段/成熟度）', hint: '改用 stages 编辑器；成熟度阶梯、阶段对比' },
];
const typeHint = computed(() => types.find(t => t.value === form.type)?.hint || '');
const isGroupTable = computed(() => form.type === 'group_table');

const figures = ref([]);
const creating = ref(false);
const jsonMode = ref(false);
const jsonText = ref('');

const form = reactive({
  type: 'bar', name: '', caption: '', xLabel: '', yLabel: '',
  width: 7, height: 4.2, legend: true,
  series: [newSeries()],
  stages: [{ name: '', level: 1, note: '' }],
});

function newSeries() { return { name: '系列 1', names: '', values: '' }; }

function splitNum(s) { return s.split(/[,，;、\s]+/).map(Number).filter(n => !Number.isNaN(n)); }
function splitStr(s) { return s.split(/[,，;、|]+/).map(x => x.trim()).filter(Boolean); }

async function load() {
  try { figures.value = await api.listFigures(projectId.value); } catch (e) { store.toast(e.message, true); }
}
load();

function buildSpec() {
  const base = {
    name: form.name.trim(), type: form.type, caption: form.caption.trim(),
    xLabel: form.xLabel.trim(), yLabel: (form.type === 'pie' || form.type === 'scatter' ? '' : form.yLabel.trim()),
    legend: form.legend, width: Number(form.width) || 7, height: Number(form.height) || 4.2,
  };
  if (isGroupTable.value) {
    const stages = form.stages.map(s => ({ name: s.name.trim(), level: Number(s.level) || 1, note: s.note.trim() })).filter(s => s.name);
    if (!stages.length) throw new Error('至少填写一个阶段（名称必填）');
    return { ...base, stages };
  }
  const series = form.series.map(s => ({
    name: s.name.trim() || '系列', data: { names: splitStr(s.names), values: splitNum(s.values) },
  }));
  for (const s of series) {
    if (!s.data.names.length || !s.data.values.length) throw new Error('每个系列的类目与数值都要填写');
    if (s.data.names.length !== s.data.values.length)
      throw new Error(`系列「${s.name}」类目数（${s.data.names.length}）与数值数（${s.data.values.length}）不一致`);
  }
  if (!series.length) throw new Error('至少填写一个系列');
  if ((form.type === 'hbar' || form.type === 'pie') && series.length > 1)
    throw new Error('横条图/饼图只使用第 1 个系列，请删除多余系列');
  return { ...base, series };
}

async function create() {
  creating.value = true;
  try {
    let spec;
    if (jsonMode.value) {
      try { spec = JSON.parse(jsonText.value); } catch { throw new Error('spec JSON 解析失败，请检查格式'); }
    } else {
      spec = buildSpec();
    }
    const r = await api.addFigure(projectId.value, spec);
    await load();
    store.toast(`图表已渲染：${r.name}，引用已复制 ${r.markdown}`);
    try { await navigator.clipboard.writeText(r.markdown); } catch { /* 剪贴板不可用时忽略 */ }
    if (!jsonMode.value) { form.name = ''; form.caption = ''; }
    jsonText.value = '';
  } catch (e) { store.toast(e.message, true); }
  creating.value = false;
}

async function removeFigure(name) {
  if (!confirm(`删除图表 ${name}？正文中已引用的位置将失去配图。`)) return;
  try {
    await api.removeFigure(projectId.value, name);
    await load(); store.toast('图表已删除');
  } catch (e) { store.toast(e.message, true); }
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); store.toast('已复制'); }
  catch { store.toast('复制失败（浏览器剪贴板不可用）', true); }
}

function addSeries() { form.series.push({ ...newSeries(), name: `系列 ${form.series.length + 1}` }); }
function addStage() { form.stages.push({ name: '', level: form.stages.length + 1, note: '' }); }
</script>

<template>
  <!-- 构建区 -->
  <div class="card" style="margin-bottom:14px">
    <div class="card-title"><BarChart3 :size="16"/>图表构建<span class="sub">spec → matplotlib 300dpi PNG → artifacts/figures/</span>
      <span style="flex:1"></span>
      <button class="btn small ghost" :class="{ on: jsonMode }" @click="jsonMode = !jsonMode"><Braces :size="13"/>{{ jsonMode ? '表单模式' : 'JSON 模式' }}</button>
    </div>

    <template v-if="!jsonMode">
      <div class="grid2">
        <div class="row">
          <label class="field" style="flex:1"><span class="lb">图表类型</span>
            <select v-model="form.type">
              <option v-for="t in types" :key="t.value" :value="t.value">{{ t.label }}</option>
            </select>
          </label>
          <label class="field" style="flex:1"><span class="lb">名称（英文标识，用作文件名）</span>
            <input type="text" v-model="form.name" placeholder="如 maturity-ladder（留空自动命名）" />
          </label>
        </div>
        <label class="field"><span class="lb req">题注（caption，导出时显示在图下方）</span>
          <input type="text" v-model="form.caption" placeholder="如 三种FDE组织模式的适用条件对比（1-5）" />
        </label>
      </div>
      <div class="hint" style="margin-bottom:10px">{{ typeHint }}</div>

      <template v-if="!isGroupTable">
        <!-- 系列编辑器 -->
        <div v-for="(s, i) in form.series" :key="i" class="gate" style="margin-bottom:10px">
          <div class="hd">
            <span class="nm">系列 {{ i + 1 }}</span>
            <span style="flex:1"></span>
            <button v-if="form.series.length > 1" class="btn small danger" @click="form.series.splice(i, 1)"><Trash2 :size="12"/></button>
          </div>
          <div class="grid2" style="margin-top:6px">
            <label class="field"><span class="lb">系列名（图例）</span><input type="text" v-model="s.name" placeholder="如 供应商驻场" /></label>
            <label class="field"><span class="lb req">类目 / x 值（逗号分隔）</span><input type="text" v-model="s.names" placeholder="启动速度, 合规清晰度, 知识留存" /></label>
          </div>
          <label class="field" style="margin-top:4px"><span class="lb req">数值（逗号分隔，与类目一一对应）</span>
            <input type="text" v-model="s.values" placeholder="5, 5, 1" />
          </label>
        </div>
        <div class="row" style="margin-bottom:12px">
          <button class="btn small" @click="addSeries"><Plus :size="13"/>加系列</button>
          <span class="hint">hbar / pie 只使用第 1 个系列</span>
        </div>
      </template>

      <template v-else>
        <!-- 阶段编辑器（group_table） -->
        <div v-for="(s, i) in form.stages" :key="i" class="gate" style="margin-bottom:10px">
          <div class="hd">
            <span class="nm">阶段 {{ i + 1 }}</span>
            <span style="flex:1"></span>
            <button v-if="form.stages.length > 1" class="btn small danger" @click="form.stages.splice(i, 1)"><Trash2 :size="12"/></button>
          </div>
          <div class="grid3" style="margin-top:6px">
            <label class="field"><span class="lb req">阶段名</span><input type="text" v-model="s.name" placeholder="如 被动响应" /></label>
            <label class="field"><span class="lb">层级（L1..Ln）</span><input type="number" min="1" v-model="s.level" /></label>
            <label class="field"><span class="lb">备注（横条右侧显示）</span><input type="text" v-model="s.note" placeholder="如 依赖个人经验" /></label>
          </div>
        </div>
        <div class="row" style="margin-bottom:12px"><button class="btn small" @click="addStage"><Plus :size="13"/>加阶段</button></div>
      </template>

      <div class="row" style="align-items:flex-end">
        <label class="field" style="width:110px"><span class="lb">宽（英寸）</span><input type="number" step="0.5" v-model="form.width" /></label>
        <label class="field" style="width:110px"><span class="lb">高（英寸）</span><input type="number" step="0.1" v-model="form.height" /></label>
        <label class="field" style="flex:1"><span class="lb">x 轴标签</span><input type="text" v-model="form.xLabel" placeholder="如 评估维度" /></label>
        <label class="field" style="flex:1"><span class="lb">y 轴标签</span><input type="text" v-model="form.yLabel" placeholder="如 适用度（1-5）" /></label>
        <label class="field" style="width:auto;flex:none"><span class="lb">显示图例</span>
          <label class="row" style="gap:6px;padding:8px 0"><input type="checkbox" v-model="form.legend" /> 多系列时显示</label>
        </label>
      </div>
    </template>

    <template v-else>
      <label class="field"><span class="lb">spec JSON（与 CLI <span class="mono">paper figures add --spec</span> 同构）</span>
        <textarea v-model="jsonText" rows="14" class="mono" style="font-size:12px" placeholder='{
  "type": "bar",
  "name": "my-figure",
  "caption": "题注",
  "xLabel": "维度", "yLabel": "数值",
  "series": [{ "name": "系列", "data": { "names": ["a", "b"], "values": [1, 2] } }]
}'></textarea>
      </label>
    </template>

    <div class="row">
      <button class="btn primary" :disabled="creating" @click="create"><FileImage :size="14"/>{{ creating ? '渲染中…' : '渲染图表' }}</button>
      <span class="hint">渲染完成后自动复制 Markdown 引用；正文（S6-S8 产物）中粘贴 <span class="mono">![题注](figures/名称.png)</span> 即可在 docx/html 导出时嵌图。</span>
    </div>
  </div>

  <!-- 已有图表 -->
  <div class="card">
    <div class="card-title"><FileImage :size="16"/>项目图表<span class="sub">{{ figures.length }} 张 · data/projects/…/artifacts/figures/</span>
      <span style="flex:1"></span>
      <button class="btn small ghost" @click="load"><RefreshCw :size="13"/>刷新</button>
    </div>

    <div v-if="figures.length" class="fig-grid">
      <div v-for="f in figures" :key="f.name" class="fig-item">
        <div class="fig-img"><img :src="figureUrl(projectId, f.name, f.at)" :alt="f.caption || f.name" loading="lazy" /></div>
        <div class="fig-meta">
          <div class="row" style="align-items:center">
            <b class="mono" style="font-size:12.5px">{{ f.name }}</b>
            <span class="tag accent">{{ f.type }}</span>
            <span class="hint">{{ Math.round(f.bytes / 1024) }}KB</span>
            <span style="flex:1"></span>
            <button class="btn small ghost" title="复制 Markdown 引用" @click="copyText(`![${f.caption || f.name}](figures/${f.name}.png)`)"><Copy :size="13"/></button>
            <button class="btn small danger" title="删除" @click="removeFigure(f.name)"><Trash2 :size="13"/></button>
          </div>
          <div class="hint" style="margin-top:4px">{{ f.caption || '（无题注）' }}</div>
          <div class="mono hint" style="margin-top:4px;font-size:11px">![{{ f.caption || f.name }}](figures/{{ f.name }}.png)</div>
        </div>
      </div>
    </div>
    <div v-else class="empty" style="padding:26px">
      暂无图表。在上方构建第一张：数据来自你的证据卡与实验结果（S3/S5 产出），渲染后的 PNG 在导出 docx/html 时自动嵌入正文。
    </div>
  </div>
</template>

<style scoped>
.grid3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.fig-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px; }
.fig-item { border: 1px solid var(--line); border-radius: 10px; overflow: hidden; background: #fff; display: flex; flex-direction: column; }
.fig-img { background: #FAFAF8; border-bottom: 1px solid var(--line); display: flex; align-items: center; justify-content: center; min-height: 150px; padding: 10px; }
.fig-img img { max-width: 100%; max-height: 220px; object-fit: contain; }
.fig-meta { padding: 10px 12px; }
.btn.on { border-color: var(--accent); }
@media (max-width: 900px) { .grid3 { grid-template-columns: 1fr; } }
</style>

<script setup>
// 文献与证据：文献库（增/导入/在线核验/格式预览）+ 证据卡
import { computed, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useStore } from '../store.js';
import { api, parseUpload } from '../api.js';
import { mdToHtml } from '../md.js';
import { BookOpen, FilePlus2, Trash2, ShieldCheck, Upload, Copy, Sparkles, Network, Telescope } from 'lucide-vue-next';

const route = useRoute();
const store = useStore();
const projectId = computed(() => route.params.projectId);

const refs = ref([]);
const evidence = ref([]);
const importText = ref('');
const checking = ref(false);
const checkResult = ref(null);
const stylePreview = ref('');
const addForm = reactive({ title: '', doi: '', authors: '', year: '', venue: '' });
const cardForm = reactive({ refTitle: '', finding: '' });
const parsed = ref(null);
const parsing = ref(false);

// 引用脉络（OpenAlex）
const netResult = ref(null);
const netLoading = ref('');
async function loadNetwork(rid) {
  netLoading.value = rid;
  try { netResult.value = (await api.refsNetwork(projectId.value, { ref: rid, top: 5 })).results[0]; }
  catch (e) { store.toast(e.message, true); }
  netLoading.value = '';
}

// 深度调研闭环
const researchForm = reactive({ topic: '', keywords: '', fromYear: 2020, top: 10, add: 3 });
const researching = ref(false);
const researchResult = ref(null);
async function runDeep() {
  if (!researchForm.topic.trim()) return store.toast('请填写调研主题（英文关键词命中率更高）', true);
  researching.value = true;
  try {
    researchResult.value = await api.deepResearch(projectId.value, { ...researchForm });
    await load();
    store.toast(`调研完成：去重 ${researchResult.value.stats.unique} 篇，已入库 ${researchResult.value.added.length} 篇`);
  } catch (e) { store.toast(e.message, true); }
  researching.value = false;
}

async function load() {
  refs.value = await api.listRefs(projectId.value);
  evidence.value = await api.listEvidence(projectId.value);
}
load();

async function addRef() {
  if (!addForm.title.trim() && !addForm.doi.trim()) return store.toast('标题或 DOI 至少填一项', true);
  await api.addRef(projectId.value, {
    title: addForm.title.trim(), doi: addForm.doi.trim(),
    authors: addForm.authors ? addForm.authors.split(/[,，;]/).map(s => s.trim()).filter(Boolean) : [],
    year: addForm.year ? Number(addForm.year) : null, venue: addForm.venue.trim(),
  });
  Object.assign(addForm, { title: '', doi: '', authors: '', year: '', venue: '' });
  await load(); store.toast('文献已加入');
}
async function importRefs() {
  if (!importText.value.trim()) return;
  const r = await api.importRefs(projectId.value, importText.value);
  importText.value = '';
  await load(); store.toast(`导入 ${r.added} 条，跳过 ${r.skipped.length} 条`);
}
async function checkRefs() {
  checking.value = true;
  try { checkResult.value = await api.checkRefs(projectId.value); await load(); }
  catch (e) { store.toast(e.message, true); }
  checking.value = false;
}
async function removeRef(rid) {
  if (!confirm('删除该条文献？')) return;
  await api.removeRef(projectId.value, rid); await load();
}
async function previewStyle() {
  const r = await api.aiOnce(projectId.value, 'cite.format', '');
  stylePreview.value = r.content || '';
}
async function addCard() {
  if (!cardForm.finding.trim()) return store.toast('结论（finding）不能为空', true);
  await api.addEvidence(projectId.value, { ...cardForm });
  Object.assign(cardForm, { refTitle: '', finding: '' });
  await load(); store.toast('证据卡已入库');
}
async function removeCard(eid) {
  await api.removeEvidence(projectId.value, eid); await load();
}
async function onFile(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  parsing.value = true;
  try { parsed.value = await parseUpload(file); store.toast(`解析成功：${parsed.value.pages} 页 / ${parsed.value.text.length} 字符`); }
  catch (err) { store.toast(err.message, true); }
  parsing.value = false;
  e.target.value = '';
}
const refVerifyTag = (r) => r.verified === 'ok' ? 'ok' : r.verified === 'mismatch' ? 'warn' : r.verified === 'failed' ? 'danger' : '';
</script>

<template>
  <div class="grid2" style="align-items:start">
    <!-- 文献库 -->
    <div class="card" style="grid-column:1/-1">
      <div class="card-title"><BookOpen :size="16"/>文献库<span class="sub">{{ refs.length }} 条 · 引用编号按入库顺序</span>
        <span style="flex:1"></span>
        <button class="btn small" :disabled="checking || !refs.length" @click="checkRefs"><ShieldCheck :size="13"/>{{ checking ? '核验中…' : '在线核验 DOI（CrossRef）' }}</button>
      </div>

      <div class="grid2">
        <div>
          <label class="field"><span class="lb">标题</span><input type="text" v-model="addForm.title" /></label>
          <label class="field"><span class="lb">DOI</span><input type="text" v-model="addForm.doi" placeholder="10.xxxx/xxxx" /></label>
        </div>
        <div>
          <label class="field"><span class="lb">作者（逗号分隔）</span><input type="text" v-model="addForm.authors" placeholder="He, Kaiming; Zhang, Xiangyu" /></label>
          <div class="row">
            <label class="field" style="flex:1"><span class="lb">年份</span><input type="number" v-model="addForm.year" /></label>
            <label class="field" style="flex:1"><span class="lb">期刊/会议</span><input type="text" v-model="addForm.venue" /></label>
          </div>
        </div>
      </div>
      <div class="row" style="margin-bottom:12px">
        <button class="btn primary small" @click="addRef"><FilePlus2 :size="13"/>加入文献库</button>
        <button v-if="refs.length" class="btn small" @click="previewStyle"><Sparkles :size="13"/>AI 按引用格式排版</button>
      </div>

      <label class="field">
        <span class="lb">批量导入（每行一条：可含 DOI / “作者. 标题. 期刊, 年” / 纯标题）</span>
        <textarea v-model="importText" rows="3" placeholder="10.1109/CVPR.2016.90&#10;He K. Deep residual learning. CVPR, 2016"></textarea>
      </label>
      <div class="row" style="margin-bottom:12px"><button class="btn small" @click="importRefs">批量导入</button></div>

      <table class="grid" v-if="refs.length">
        <thead><tr><th style="width:34px">#</th><th>文献</th><th>核验</th><th style="width:90px">脉络</th><th style="width:60px"></th></tr></thead>
        <tbody>
          <tr v-for="(r, i) in refs" :key="r.id">
            <td class="mono">[{{ i + 1 }}]</td>
            <td>
              <b>{{ r.title || '（无标题）' }}</b>
              <div class="hint">{{ (r.authors || []).slice(0, 3).join('; ') || '佚名' }} · {{ r.year || '?' }} · {{ r.venue || '-' }} <span v-if="r.doi" class="mono">{{ r.doi }}</span></div>
            </td>
            <td><span class="tag" :class="refVerifyTag(r)">{{ r.verified === 'ok' ? '已核验' : r.verified === 'mismatch' ? '元数据不符' : r.verified === 'failed' ? '核验失败' : '未核验' }}</span></td>
            <td>
              <button class="btn small ghost" :disabled="(!r.doi && !r.title) || netLoading === r.id" @click="loadNetwork(r.id)" title="引用脉络（OpenAlex，缺 DOI 时按标题兜底）">
                <Network :size="13"/>{{ netLoading === r.id ? '…' : '脉络' }}
              </button>
            </td>
            <td><button class="btn small danger" @click="removeRef(r.id)"><Trash2 :size="13"/></button></td>
          </tr>
        </tbody>
      </table>
      <div v-else class="empty" style="padding:22px">文献库为空。S2 阶段完成检索后，把命中条目导入这里。</div>

      <div v-if="checkResult" style="margin-top:12px">
        <b class="hint">核验结果（{{ checkResult.ok }}/{{ checkResult.checked }} 通过）：</b>
        <div v-for="x in checkResult.results" :key="x.id" class="gate" :class="x.verified ? 'pass' : 'fail'" style="margin-top:6px">
          <div class="hd"><span class="nm">{{ x.title || x.id }}</span><span class="tag" :class="x.verified ? 'ok' : 'danger'">{{ x.verified ? '✓' : '✗' }}</span></div>
          <div class="hint">{{ x.reason }}</div>
        </div>
      </div>
      <div v-if="stylePreview" style="margin-top:12px">
        <b class="hint">格式化参考文献表（预览）：</b>
        <div class="preview" style="min-height:0;max-height:240px;font-size:12.5px">{{ stylePreview }}</div>
      </div>

      <!-- 引用脉络结果 -->
      <div v-if="netResult" class="gate" :class="netResult.ok ? 'pass' : 'fail'" style="margin-top:12px">
        <div class="hd">
          <span class="nm">{{ netResult.title }}</span>
          <span class="tag" :class="netResult.ok ? 'ok' : 'danger'">{{ netResult.ok ? `被引 ${netResult.citedByCount} 次` : netResult.reason }}</span>
          <span style="flex:1"></span>
          <button class="btn small ghost" @click="netResult = null">收起</button>
        </div>
        <template v-if="netResult.ok">
          <div class="grid2" style="margin-top:8px">
            <div>
              <b class="hint">前置经典（按被引排序，作为领域脉络起点）</b>
              <div v-for="c in netResult.classic" :key="c.id" class="hint" style="margin-top:4px;line-height:1.7">
                [{{ c.year || '?' }}] {{ c.title.slice(0, 70) }} <span class="tag">{{ c.citedByCount }}次</span>
              </div>
            </div>
            <div>
              <b class="hint">后续研究（近年引用该文献的工作）</b>
              <div v-for="c in netResult.citing.slice(0, 6)" :key="c.doi" class="hint" style="margin-top:4px;line-height:1.7">
                [{{ c.year || '?' }}] {{ c.title.slice(0, 70) }}
              </div>
            </div>
          </div>
          <div class="hint" style="margin-top:8px">数据源 OpenAlex · 引用前请逐篇核验（G5）</div>
        </template>
      </div>
    </div>

    <!-- 深度调研闭环 -->
    <div class="card" style="grid-column:1/-1">
      <div class="card-title"><Telescope :size="16"/>深度调研<span class="sub">多轮检索（CrossRef）→ 去重排序（OpenAlex 被引）→ 结构化报告，全部真实元数据</span></div>
      <div class="grid2">
        <label class="field"><span class="lb req">调研主题（英文关键词命中率更高）</span>
          <input type="text" v-model="researchForm.topic" placeholder="如 FDE forward deployed engineer organizational capability" />
        </label>
        <label class="field"><span class="lb">补充关键词（逗号分隔，每条生成一个检索式）</span>
          <input type="text" v-model="researchForm.keywords" placeholder="如 enterprise AI, capability maturity" />
        </label>
      </div>
      <div class="row" style="align-items:flex-end;margin-bottom:12px">
        <label class="field" style="width:120px"><span class="lb">起始年份</span><input type="number" v-model="researchForm.fromYear" /></label>
        <label class="field" style="width:120px"><span class="lb">候选数</span><input type="number" v-model="researchForm.top" /></label>
        <label class="field" style="width:120px"><span class="lb">自动入库前 N 篇</span><input type="number" v-model="researchForm.add" /></label>
        <button class="btn primary" :disabled="researching" @click="runDeep"><Telescope :size="14"/>{{ researching ? '检索中…（多轮请求，约 10-30 秒）' : '开始深度调研' }}</button>
        <span class="hint">完成后报告存档于 artifacts/deep-research.md，候选可直接进文献库</span>
      </div>
      <div v-if="researchResult">
        <div class="row" style="margin-bottom:8px">
          <span class="tag ok">命中 {{ researchResult.stats.totalHits }}</span>
          <span class="tag">去重 {{ researchResult.stats.unique }}</span>
          <span class="tag">{{ researchResult.stats.yearMin }}–{{ researchResult.stats.yearMax }}</span>
          <span class="tag">近三年 {{ researchResult.stats.recent }}</span>
          <span class="tag accent">已入库 {{ researchResult.added.length }}</span>
        </div>
        <div class="preview md" style="min-height:0;max-height:460px" v-html="mdToHtml(researchResult.report)"></div>
      </div>
    </div>

    <!-- 证据卡 -->
    <div class="card" style="grid-column:1/-1">
      <div class="card-title">证据卡<span class="sub">{{ evidence.length }} 张 · S3 精读产出，S4 综述的证据底座</span></div>
      <div class="grid2">
        <label class="field"><span class="lb">来源文献</span><input type="text" v-model="cardForm.refTitle" placeholder="如 He et al. 2016" /></label>
        <label class="field"><span class="lb req">结论（文献明确陈述，不得外推）</span><input type="text" v-model="cardForm.finding" placeholder="如：残差网络在 ImageNet 上 top-5 误差降低至 3.57%" /></label>
      </div>
      <div class="row" style="margin-bottom:14px">
        <button class="btn primary small" @click="addCard"><FilePlus2 :size="13"/>手动入库</button>
        <label class="btn small" style="cursor:pointer"><Upload :size="13"/>{{ parsing ? '解析中…' : '上传 PDF/DOCX 解析全文' }}
          <input type="file" style="display:none" accept=".pdf,.docx,.txt,.md" @change="onFile" />
        </label>
        <span class="hint">解析后到 工作台 S3 用「生成证据卡」一键抽取（需配置模型）</span>
      </div>

      <div v-if="parsed" class="gate" style="margin-bottom:12px">
        <div class="hd"><span class="nm">{{ parsed.filename }} · {{ parsed.pages }} 页 / {{ parsed.text.length }} 字符</span>
          <button class="btn small ghost" @click="navigator.clipboard.writeText(parsed.text)"><Copy :size="13"/>复制全文</button>
        </div>
        <div class="hint" style="max-height:120px;overflow-y:auto">{{ parsed.text.slice(0, 600) }}…</div>
      </div>

      <table class="grid" v-if="evidence.length">
        <thead><tr><th>来源</th><th>方法</th><th>结论</th><th>局限</th><th style="width:60px"></th></tr></thead>
        <tbody>
          <tr v-for="c in evidence" :key="c.id">
            <td><b>{{ c.refTitle || '-' }}</b></td>
            <td class="hint">{{ c.method || '-' }}</td>
            <td>{{ c.finding || '-' }}<div v-if="c.quotable" class="hint">可引用：{{ c.quotable }}</div></td>
            <td class="hint">{{ c.limitation || '-' }}</td>
            <td><button class="btn small danger" @click="removeCard(c.id)"><Trash2 :size="13"/></button></td>
          </tr>
        </tbody>
      </table>
      <div v-else class="empty" style="padding:22px">暂无证据卡。S3 阶段逐篇精读后入库，S4 才能生成有证据支撑的综述。</div>
    </div>
  </div>
</template>

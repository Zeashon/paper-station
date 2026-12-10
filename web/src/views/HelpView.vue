<script setup>
// 帮助页：流程总览 / 门禁 / CLI / 方法论来源与许可
import { computed } from 'vue';
import { useStore } from '../store.js';
import { CircleHelp } from 'lucide-vue-next';

const store = useStore();
const stages = computed(() => store.meta?.stages || []);
const sources = computed(() => Object.entries(store.meta?.sources || {}));

const gateNames = {
  'g0-topic': '选题要件：RQ 与贡献点已填写',
  'g0-search': '检索可复现：检索式与筛选标准齐备',
  'g0-evidence': '精读覆盖：至少 1 张证据卡（建议 ≥3）',
  'g0-review': '综述产出：综述含证据矩阵表格',
  'g0-outline': '大纲要件：二级章节结构与字数配额',
  'g1-structure': '结构完整性：章节齐全 / 字数区间 / 标题层级',
  'g2-evidence': '证据绑定：结论句挂引用，[n] 不超出文献库',
  'g3-defensive': '反防御性写作：删除自我削弱表达与无信息免责句',
  'g4-mechanical': '去机械痕迹：空壳句式 / 机械罗列 / 列表化段落',
  'g5-citation': '引用真实性：DOI 格式 / 重复 / 双向对账',
  'g6-review': '审稿预演：可验证清单（章节/篇幅/证据/引用/表达/修辞/可检验性）',
  'g7-sentence': '句段结构：超长句 / 节奏 / 模糊指代 / 名词化 / 段落过长',
  'g8-rhetoric': '章节修辞：摘要四要素 / 引言四动作 / 结论回收 RQ',
  'g9-submission': '投稿就绪：关键词 / 图表引用 / 文献分布 / 空节 / 待补清零',
};
</script>

<template>
  <div class="card" style="margin-bottom:14px">
    <div class="card-title"><CircleHelp :size="16"/>闭环流程总览<span class="sub">10 阶段 · 每阶段 = 表单要件 + 产物 + 质量门 + 人工自查清单确认</span></div>
    <table class="grid">
      <thead><tr><th style="width:44px">#</th><th>阶段</th><th>产物</th><th>质量门</th><th>AI 动作</th></tr></thead>
      <tbody>
        <tr v-for="s in stages" :key="s.id">
          <td class="mono">{{ s.id }}</td>
          <td><b>{{ s.name }}</b><div class="hint">{{ s.desc }}</div></td>
          <td class="mono hint">{{ s.artifact || '-' }}</td>
          <td><span v-for="g in s.gates" :key="g" class="tag" style="margin:1px" :title="gateNames[g]">{{ g }}</span></td>
          <td class="hint">{{ (s.actions || []).map(a => a.name).join('、') || '-' }}</td>
        </tr>
      </tbody>
    </table>
  </div>

  <div class="grid2" style="align-items:start">
    <div class="card">
      <div class="card-title">三条使用路径</div>
      <div class="hint" style="line-height:2">
        <b>GUI</b>：本页面，双击 <span class="kbd">启动论文工作台.bat</span>。<br />
        <b>CLI</b>：<span class="kbd">npm run cli -- help</span>；全部命令支持 <span class="kbd">--json</span>，退出码契约见 docs/CLI.md。<br />
        <b>HTTP</b>：<span class="kbd">GET /api/meta</span> 自描述接口契约，SSE 流式 <span class="kbd">POST /api/ai/stream</span>。<br />
        三者读写同一份 <span class="mono">data/projects/</span>，随时切换不丢状态。
      </div>
      <div class="card-title" style="margin-top:14px">两种模型模式</div>
      <div class="hint" style="line-height:2">
        <b>A 外部智能体自带模型（无需填 Key）</b>：在 AI 侧栏点「复制提示词」，或 CLI <span class="kbd">paper ai prompt write.section --json</span> 取回完整提示词（含规范卡），交给任意智能体/模型生成，再用 <span class="kbd">paper stage artifact s6 put --file out.md</span> 回写。适合 Claude Code / Codex 这类能自己写又能调工具的智能体。<br />
        <b>B 工作台内置模型（需填 Key）</b>：在「模型设置」配置 OpenAI 兼容接口后，AI 按钮直接流式生成并落盘。<br />
        两种模式产物走同一套阶段、门禁与审计，可混用。
      </div>
      <div class="card-title" style="margin-top:14px">诚实边界</div>
      <div class="hint" style="line-height:2">
        引用核验 = 可解析 + 元数据匹配 + 抽样比对，<b>不承诺 100% 无假引用</b>，未过条目显式标红。<br />
        “去机械痕迹”只改善语言自然度与逻辑密度，<b>不用于规避 AI 检测</b>，依据靠的是你文档自身的证据链。<br />
        AI 不自动推进阶段；每个确认点都必须由你按下。
      </div>
    </div>

    <div class="card">
      <div class="card-title">数据存放（单项目单文件夹）</div>
      <div class="hint" style="line-height:2">
        每个论文项目是磁盘上一个独立文件夹：<span class="mono">data/projects/&lt;项目id&gt;/</span>
        <code class="block">data/projects/p-xxxxxxx/
├── project.json          # 元数据、表单、阶段确认状态
├── artifacts/            # S1–S9 各阶段产物（Markdown）
│   ├── .versions/        # 每次保存的自动快照（可回溯）
│   └── figures/          # 图表工坊渲染的 PNG + spec（正文引用后随 docx/html 导出）
├── refs/library.json     # 文献库
├── refs/evidence/*.json  # 证据卡
├── exports/              # 导出的 md/html/docx/bib
└── events.jsonl          # 审计日志（谁、何时、做了什么）</code>
        项目列表每行有两个入口：<b>「工作台」</b>进入写作界面，<b>「文件夹」</b>在资源管理器中打开该项目全部文件；导出中心也有「打开导出文件夹」。<br />
        根目录 <span class="mono">data/</span> 可通过环境变量 <span class="mono">PAPER_STATION_DATA</span> 迁到独立数据盘；模型配置在 <span class="mono">data/settings.json</span>（仅本机）。
      </div>
    </div>

    <div class="card">
      <div class="card-title">方法论来源（自研基线 + 规范卡，注明出处）</div>
      <table class="grid">
        <thead><tr><th>来源仓库</th><th>许可</th><th>在工作台中的落点</th></tr></thead>
        <tbody>
          <tr v-for="[k, v] in sources" :key="k">
            <td><b>{{ v.name }}</b><div class="mono hint">{{ v.repo }}</div></td>
            <td class="hint">{{ v.license }}</td>
            <td class="hint">{{ ({
              ars: '流程引擎 / 审稿团 / 引用门禁方法论',
              nature: '精读 / 翻译 / 润色 / 绘图 / 审稿回复 / 引用工序标准',
              rpw: '章节修辞结构、反向大纲与 claim–evidence 自查',
              adw: '反防御性写作：叙事策略 + 语言规则（G3 规则源）',
              cca: 'Office 交付 / 图表脚本 / 术语一致性',
              scholar: '选题诊断、去 AI 痕迹五维评分（G4 规则源）',
              rws: '项目数据组织与阶段门禁',
              sciwrite: '六道审校（G7 规则源）',
              aws: '审稿问题分类与严重度分级',
              dyz: '医学学科模板与语言自然化',
            })[k] || '' }}</td>
          </tr>
        </tbody>
      </table>
      <div class="hint" style="margin-top:8px">
        提示词为自研基线 + 规范卡（`core/rules.mjs`）；完整原文归档在 <span class="mono">skills/vendor/</span>，许可证见其中 NOTICE.md。CC BY-NC / PolyForm-NC 仓库仅限非商业使用。
      </div>
    </div>
  </div>
</template>

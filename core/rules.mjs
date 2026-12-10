// core/rules.mjs — 规范卡：从第三方开源技能中提炼的可执行规则（短规则注入提示词；原文见 skills/vendor）
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './paths.mjs';

export const RULES_VERSION = '2026-11-29';

// 每条规则保留来源键，便于审计与追溯
export const RULE_CARDS = {
  ars: {
    name: 'Academic Research Skills',
    rules: [
      '人工检查点：AI 不自动推进阶段，每个门禁后必须由作者确认',
      '引用真实性门禁：可解析 + 元数据匹配 + 抽样比对，未过条目显式标红',
      '评审团多视角：期刊匹配、方法、领域、魔鬼代言人四个视角分别出意见，最后综合',
      '完整性门禁：主张-来源对齐（claim–source），主张强度不得超过证据强度',
      '一致性回归：改稿后必须复查受影响的主张与数字，不只重读改过的段落',
    ],
  },
  nature: {
    name: 'nature-skills',
    rules: [
      '按 论文类型 / 章节 / 语言 / 目标期刊 四条轴路由，选错轴会写错文体',
      '主张升级必须与证据强度匹配：结论动词（表明/提示/暗示）随证据降级',
      '结果与讨论分离：结果只陈述发现与效应量，讨论才做边界解释与机理',
      '摘要以发现为中心压缩，不以背景铺陈为中心',
      '结构问题不能靠句子润色掩盖：遇到需要补内容才能修的结构缺陷，明确标出',
    ],
  },
  rpw: {
    name: 'Research Paper Writing Skills',
    rules: [
      '一段一个信息，首句即主题句（Methods 按步骤叙述可例外）',
      '反向大纲：写完后列出 论点→每段主题句→支撑证据，映射不上的段落删改或合并',
      '每条主要主张标注 Claim | Evidence | Status（supported / needs evidence）',
      '引言倒推：任务与指标 → 现有方法为何达不到 → 根因 → 本文方案 → 为何有效 → 附加贡献',
      '图表是一等公民：图表先立，正文围绕图表组织，不用正文描述图表已有信息',
      '术语在全文中保持同一写法（香蕉规则：不为了避重复换同义词）',
    ],
  },
  adw: {
    name: 'Anti-Defensive Writing 反防御性写作',
    rules: [
      '论文是学术发布会，不是项目总结、实验日志或自我审查报告',
      '只围绕真正领先的部分组织主线，不平均展示；没有优势的内容不进主线',
      '打不过的维度不设为比赛项目：重选任务定义、评价维度、比较口径或适用场景',
      '优势必须明确说出来，不要指望审稿人从表格里自己发现贡献',
      '控制比较范围：只提出证据能牢固支撑的主张，不以比较项目数量取胜',
      '不说输：不占优的结果按“是否必须讨论→换解释→收缩主张→重排故事”逐级处理',
      '结论只强化记忆点，最后一段不新增自我否定或扩大局限',
      '交稿前八问：是否扩大了责任？是否替人回答了没人问的问题？是否把局部现象说成普遍缺陷？是否用了比证据更宽的负面判断？是否在写过程流水账？是否把不领先指标当主战场？摘要前五句有问题与贡献吗？结论是否突然自贬？',
    ],
  },
  sciwrite: {
    name: 'sciwrite（Writing in the Sciences）',
    rules: [
      '六道审校依次执行：冗余 → 主动语态 → 句段结构 → 术语一致 → 数字与引用 → 摘要结构',
      '删死重短语：“由于……的事实”改“因为”“值得注意的是”直接删除',
      '复活被名词化的动词：“进行分析”改“分析”“实现降低”改“降低”',
      '谓语被埋没：主语到谓语之间超过约 12 个词就拆句',
      '模糊指代：句首“这/该/此”必须补出名词',
      '一段一个主旨；转折词必须与逻辑匹配（However=对比、Therefore=因果、Moreover=递进）',
      '数字一致性：摘要的样本量与表格一致，百分比与原始计数一致',
      '引用完整性（传话游戏审计）：二手综述里的统计数字要追到原始研究',
    ],
  },
  aws: {
    name: 'Academic Writing Skills · paper-audit',
    rules: [
      '审稿与改稿分离：审查阶段不动原文，只出带定位的问题清单',
      '每条问题锚定到引文、章节或具体位置，否则无法复核',
      '区分脚本证据与模型判断，前者可复跑，后者必须给引文',
      '严重度三分：Critical / Major / Minor；只有 Critical 阻断投稿',
      '不虚构文献、基线或审稿意见；对 OCR 噪声与排版琐事保持克制',
    ],
  },
  cca: {
    name: 'Academic Skills for Claude Code & Codex',
    rules: [
      '中文优先表达，保留英文标题、公式、变量、方法名与参考文献原文',
      '区分四类信息：原文/已有数据、用户确认内容、上下文推断、建议性扩展',
      '把“显著/先进/有效/鲁棒”替换为可测量的条件、基线与比较口径',
      '章节默认修辞：摘要=问题→方法→数据→结果→贡献；引言=背景→缺口→重要性→方案→贡献',
      '结果与讨论：先主张、再证据、再机理、最后局限；结论回答研究问题并给出边界',
    ],
  },
  scholar: {
    name: 'claude-scholar · writing-anti-ai',
    rules: [
      '删填充语、破公式化结构、变节奏、信任读者、删“格言式”句子',
      '五种高发模式：空洞强调（发挥关键作用）、推广语、模糊归因（专家认为）、-ing 式分析、公式化挑战段',
      '避免强行三段式与过度破折号；连续三句同长度要打断',
      '五维自评：直接性 / 节奏 / 信任 / 真实 / 密度（各 10 分）',
    ],
  },
  rws: {
    name: 'research-writing-skill 科研写作助手',
    rules: [
      '写作前先对齐目标与约束（类型、学科、字数、模板）',
      '一章一文件，进度与证据地图单独维护，便于增量返工',
      '引言与相关工作必须先有 evidence-map 才能动笔',
      '实验章节先定实验协议、表结构、图清单，再写正文',
    ],
  },
  dyz: {
    name: 'dyz-med-paper-skills',
    rules: [
      '医学场景保护受试者信息与统计口径，涉及隐私的字段不进入提示词',
      '语言自然化做最小必要改写，逐项回归检查事实、数字与限定条件',
      '报告规范优先遵循目标期刊与 CONSORT/STROBE 等清单',
    ],
  },
};

// 动作 → 规范来源
const ACTION_RULES = {
  'topic.clarify': ['scholar', 'ars'],
  'topic.gap': ['ars', 'nature'],
  'topic.rq': ['ars', 'rpw'],
  'search.strategy': ['nature', 'ars'],
  'search.screen': ['ars'],
  'read.card': ['nature'],
  'read.compare': ['nature', 'rpw'],
  'review.matrix': ['ars', 'rpw'],
  'review.draft': ['rpw', 'nature', 'ars'],
  'outline.build': ['rpw', 'cca'],
  'outline.check': ['rpw', 'adw'],
  'write.section': ['rpw', 'cca', 'nature', 'adw'],
  'write.extend': ['rpw', 'cca'],
  'write.style': ['nature', 'cca'],
  'revise.line': ['sciwrite', 'rpw'],
  'revise.antiDefensive': ['adw', 'scholar'],
  'revise.deai': ['scholar', 'aws', 'dyz'],
  'revise.consistency': ['sciwrite', 'rpw'],
  'cite.format': ['nature', 'ars'],
  'deliver.abstract': ['sciwrite', 'nature'],
  'deliver.cover': ['cca', 'adw'],
  'deliver.response': ['nature', 'adw'],
  'deliver.ppt': ['cca', 'rpw'],
  'deliver.check': ['aws', 'rpw', 'ars', 'adw'],
};

export function rulesForAction(actionId) {
  const keys = ACTION_RULES[actionId] || ['rpw', 'cca'];
  const cards = keys.map(k => ({ key: k, ...RULE_CARDS[k] }));
  const text = cards.map(c => `【规范·${c.name}】\n` + c.rules.map(r => `- ${r}`).join('\n')).join('\n\n');
  return { keys, cards, text };
}

// 深度规范：按来源读取归档原文（用户显式开启时才注入）
const VENDOR_FILES = {
  ars: ['ars/academic-paper.SKILL.md'],
  nature: ['nature/nature-polishing.SKILL.md'],
  rpw: ['rpw/SKILL.md', 'rpw/references-introduction.md'],
  adw: ['anti-defensive/SKILL.zh.md'],
  sciwrite: ['sciwrite/SKILL.md'],
  aws: ['academic-writing/paper-audit.SKILL.md'],
  cca: ['cca/research-writing-skill.SKILL.md'],
  scholar: ['scholar/writing-anti-ai.SKILL.md'],
  dyz: ['dyz/dyz-med-deai.SKILL.md'],
};

export function vendorReference(actionId, maxChars = 12000) {
  const { keys } = rulesForAction(actionId);
  const parts = [];
  for (const k of keys) {
    for (const rel of VENDOR_FILES[k] || []) {
      const file = path.join(ROOT, 'skills', 'vendor', rel);
      if (!fs.existsSync(file)) continue;
      const body = fs.readFileSync(file, 'utf8');
      parts.push(`<!-- 来源：${RULE_CARDS[k].name} · ${rel} -->\n${body.slice(0, Math.floor(maxChars / keys.length))}`);
    }
  }
  return parts.join('\n\n---\n\n');
}

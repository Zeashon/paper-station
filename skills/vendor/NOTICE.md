# 第三方规范归档 · NOTICE

本目录收录 10 个开源学术写作技能的原始规范文件，供论文工作台在提示词与质量门中引用。**本项目为非商业用途**；如需商业化，必须移除标注 NC 的仓库内容（ars / aws / dyz）并重新评估。

| 目录 | 来源仓库 | 许可证 | 商用 | 归档文件 |
|---|---|---|---|---|
| `ars/` | Imbad0202/academic-research-skills | CC BY-NC 4.0 | ❌ 需授权 | academic-paper.SKILL.md、academic-pipeline.SKILL.md |
| `nature/` | Yuan1z0825/nature-skills | Apache-2.0 | ✅ 需署名与 NOTICE | nature-polishing.SKILL.md、nature-writing.SKILL.md |
| `rpw/` | Master-cai/Research-Paper-Writing-Skills | MIT | ✅ 需版权声明 | SKILL.md、references-introduction.md |
| `anti-defensive/` | Adkid-Zephyr/anti-defensive-writing-Skill | MIT | ✅ 需版权声明 | SKILL.zh.md、SKILL.en.md |
| `cca/` | zLanqing/codex-claude-academic-skills | MIT | ✅ 需版权声明 | research-writing-skill.SKILL.md |
| `scholar/` | Galaxy-Dawn/claude-scholar | MIT | ✅ 需版权声明 | writing-anti-ai.SKILL.md |
| `rws/` | Norman-bury/research-writing-skill | MIT | ✅ 需版权声明 | （方法论引用，未整篇归档） |
| `sciwrite/` | labarba/sciwrite | CC BY 4.0 | ✅ 需署名 | SKILL.md |
| `academic-writing/` | bahayonghang/academic-writing-skills | PolyForm Noncommercial 1.0.0 | ❌ 需授权 | paper-audit.SKILL.md |
| `dyz/` | duyunzhoudyz/dyz-med-paper-skills | PolyForm Noncommercial 1.0.0 | ❌ 需授权 | dyz-med-deai.SKILL.md |

许可证全文见 `licenses/<key>-LICENSE.txt`。

## 引用方式

- 提示词中只引用“规范卡”（短规则摘要，`core/rules.mjs`），并在 `source` 字段标注来源；
- 用户显式选择“深度规范”（`--with-reference` / GUI 开关）时，才把本目录整篇原文注入上下文，避免无谓的 token 开销；
- 质量门（`core/gates.mjs`）中的规则若源自某仓库，在 issue 的 `rule` 字段标注出处，便于追溯。

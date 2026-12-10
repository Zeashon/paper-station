#!/usr/bin/env python3
# scripts/render_figure.py — 论文级图表渲染（matplotlib）
# 输入：spec JSON 文件路径；输出：{path, width, height} JSON 到 stdout
# 学术风格：白底、浅细网格、中文字体（SimSun 正文字体族优先）、300dpi
import json
import sys

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager

# 中文字体：宋体（正文）/黑体（标题），学术惯例
plt.rcParams['font.family'] = ['SimSun', 'Microsoft YaHei', 'sans-serif']
plt.rcParams['axes.unicode_minus'] = False
plt.rcParams['axes.edgecolor'] = '#444444'
plt.rcParams['axes.linewidth'] = 0.8
plt.rcParams['axes.grid'] = True
plt.rcParams['grid.color'] = '#DDDDDD'
plt.rcParams['grid.linewidth'] = 0.5
plt.rcParams['font.size'] = 11
plt.rcParams['figure.dpi'] = 300

# 克制的学术配色（无渐变、可区分、黑白打印后仍可辨）
PALETTE = ['#2E4057', '#C1292E', '#50808E', '#E8A33D', '#5C7457', '#7E6B8F']


def render(spec, out_path):
    ftype = spec.get('type', 'bar')
    title = spec.get('title', '')
    x_label = spec.get('xLabel', '')
    y_label = spec.get('yLabel', '')
    series = spec.get('series', [])
    width, height = spec.get('width', 7.0), spec.get('height', 4.2)
    legend = spec.get('legend', True)

    fig, ax = plt.subplots(figsize=(width, height))

    if ftype == 'bar' and series:
        names = series[0].get('data', {}).get('names', [])
        x = range(len(names))
        for i, s in enumerate(series):
            c = s.get('data', {}).get('values', [])
            offset = (i - (len(series) - 1) / 2) * 0.8 / max(len(series), 1)
            ax.bar([xi + offset for xi in x], c, width=0.8 / max(len(series), 1),
                   color=PALETTE[i % len(PALETTE)], label=s.get('name', f'series{i}'), edgecolor='white', linewidth=0.5)
        ax.set_xticks(list(x))
        ax.set_xticklabels(names)
        if legend and len(series) > 1:
            ax.legend(frameon=False)

    elif ftype == 'hbar' and series:
        names = series[0].get('data', {}).get('names', [])
        values = series[0].get('data', {}).get('values', [])
        y = range(len(names))
        ax.barh(list(y), values, color=[PALETTE[i % len(PALETTE)] for i in range(len(names))],
                edgecolor='white', linewidth=0.5)
        ax.set_yticks(list(y))
        ax.set_yticklabels(names)
        ax.invert_yaxis()

    elif ftype == 'line' and series:
        for i, s in enumerate(series):
            d = s.get('data', {})
            ax.plot(d.get('names', list(range(len(d.get('values', []))))), d.get('values', []),
                    color=PALETTE[i % len(PALETTE)], marker='o', markersize=4,
                    linewidth=1.6, label=s.get('name', f'series{i}'))
        if legend and len(series) > 1:
            ax.legend(frameon=False)

    elif ftype == 'pie' and series:
        d = series[0].get('data', {})
        ax.pie(d.get('values', []), labels=d.get('names', []), autopct='%1.1f%%',
               colors=[PALETTE[i % len(PALETTE)] for i in range(len(d.get('values', [])))],
               startangle=90, counterclock=False,
               wedgeprops={'edgecolor': 'white', 'linewidth': 1})
        ax.grid(False)

    elif ftype == 'scatter' and series:
        for i, s in enumerate(series):
            d = s.get('data', {})
            ax.scatter(d.get('names', []), d.get('values', []), s=36,
                       color=PALETTE[i % len(PALETTE)], label=s.get('name', f'series{i}'), alpha=0.85)
        if legend and len(series) > 1:
            ax.legend(frameon=False)

    elif ftype == 'group_table':  # 学术对比表式样：分组横条（用于模式对比/成熟度阶段）
        stages = spec.get('stages', [])
        names = [s.get('name', '') for s in stages]
        scores = [s.get('level', i + 1) for i, s in enumerate(stages)]
        notes = [s.get('note', '') for s in stages]
        y = range(len(names))
        ax.barh(list(y), scores, color='#2E4057', edgecolor='white', height=0.62)
        for yi, (lv, note) in enumerate(zip(scores, notes)):
            ax.text(lv + 0.05, yi, f'L{lv}  {note}', va='center', fontsize=9.5, color='#333333')
        ax.set_yticks(list(y))
        ax.set_yticklabels(names, fontsize=10.5)
        ax.invert_yaxis()
        ax.set_xlim(0, max(scores) * 1.35)
        ax.set_xticks([])
        ax.grid(False)
        for spine in ['top', 'right', 'bottom']:
            ax.spines[spine].set_visible(False)

    else:
        raise ValueError(f'未知或空数据图表类型: {ftype}')

    if ftype != 'pie' and ftype != 'group_table':
        if x_label:
            ax.set_xlabel(x_label)
        if y_label:
            ax.set_ylabel(y_label)
    if ftype == 'pie':
        ax.set_aspect('equal')

    if title:
        # 图内不放大标题——学术惯例题注在图下方（docx/html 由题注承担）
        # 若用户显式要求图内标题才渲染
        if spec.get('inlineTitle'):
            ax.set_title(title, fontsize=12, pad=12)

    fig.tight_layout()
    fig.savefig(out_path, dpi=300, bbox_inches='tight', facecolor='white')
    plt.close(fig)
    return out_path


def main():
    spec_path = sys.argv[1]
    out_path = sys.argv[2]
    with open(spec_path, 'r', encoding='utf-8') as f:
        spec = json.load(f)
    render(spec, out_path)
    print(json.dumps({'ok': True, 'path': out_path}, ensure_ascii=False))


if __name__ == '__main__':
    main()

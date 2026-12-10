// core/paths.mjs — 路径与工作区解析（所有传输层共用）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const WEB_DIST = path.join(ROOT, 'web', 'dist');

// 数据目录：默认项目内 data/，可用环境变量 PAPER_STATION_DATA 迁移
export const DATA_DIR = process.env.PAPER_STATION_DATA
  ? path.resolve(process.env.PAPER_STATION_DATA)
  : path.join(ROOT, 'data');

export const PROJECTS_DIR = path.join(DATA_DIR, 'projects');
export const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

export function ensureDirs() {
  for (const d of [DATA_DIR, PROJECTS_DIR]) {
    fs.mkdirSync(d, { recursive: true });
  }
}

export function projectDir(id) {
  return path.join(PROJECTS_DIR, id);
}

export function projectPaths(id) {
  const dir = projectDir(id);
  return {
    dir,
    project: path.join(dir, 'project.json'),
    artifacts: path.join(dir, 'artifacts'),
    versions: path.join(dir, 'artifacts', '.versions'),
    refs: path.join(dir, 'refs', 'library.json'),
    evidence: path.join(dir, 'refs', 'evidence'),
    exports: path.join(dir, 'exports'),
    events: path.join(dir, 'events.jsonl'),
  };
}

ensureDirs();

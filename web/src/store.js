// 全局状态：元数据、项目、模型状态、Toast
import { defineStore } from 'pinia';
import { api } from './api.js';

export const useStore = defineStore('main', {
  state: () => ({
    meta: null,            // /api/meta：阶段/技能/门禁契约
    projects: [],
    current: null,         // 当前项目（完整对象）
    health: null,
    settings: null,
    toasts: [],
  }),
  getters: {
    modelConfigured: (s) => Boolean(s.health?.modelConfigured),
    stages: (s) => s.meta?.stages || [],
    currentStage(s) {
      const sid = s.current?.stageId;
      return s.stages.find(x => x.id === sid) || null;
    },
  },
  actions: {
    toast(msg, err = false) {
      const id = Date.now() + Math.random();
      this.toasts.push({ id, msg, err });
      setTimeout(() => { this.toasts = this.toasts.filter(t => t.id !== id); }, 4200);
    },
    async loadMeta() { if (!this.meta) this.meta = await api.meta(); },
    async loadHealth() { this.health = await api.health(); },
    async loadProjects() { this.projects = await api.listProjects(); },
    async loadProject(id) {
      this.current = await api.getProject(id);
      return this.current;
    },
    async loadSettings() { this.settings = await api.getSettings(); return this.settings; },
    async refreshCurrent() { if (this.current) await this.loadProject(this.current.id); },
  },
});

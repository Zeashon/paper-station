import { createRouter, createWebHashHistory } from 'vue-router';
import ProjectsView from './views/ProjectsView.vue';
import WorkbenchView from './views/WorkbenchView.vue';
import LibraryView from './views/LibraryView.vue';
import FiguresView from './views/FiguresView.vue';
import GatesView from './views/GatesView.vue';
import ExportView from './views/ExportView.vue';
import SettingsView from './views/SettingsView.vue';
import HelpView from './views/HelpView.vue';

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/projects' },
    { path: '/projects', component: ProjectsView },
    { path: '/workbench/:projectId/:stageId?', component: WorkbenchView },
    { path: '/library/:projectId', component: LibraryView },
    { path: '/figures/:projectId', component: FiguresView },
    { path: '/gates/:projectId', component: GatesView },
    { path: '/export/:projectId', component: ExportView },
    { path: '/settings', component: SettingsView },
    { path: '/help', component: HelpView },
  ],
});

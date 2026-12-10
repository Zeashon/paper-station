// core/index.mjs — 对外统一门面（CLI / HTTP 传输层只 import 这一个入口）
export * as paths from './paths.mjs';
export * as store from './store.mjs';
export * as stages from './stages.mjs';
export * as skills from './skills.mjs';
export * as gates from './gates.mjs';
export * as model from './model.mjs';
export * as refs from './refs.mjs';
export * as parse from './parse.mjs';
export * as exportDoc from './export.mjs';
export * as ai from './ai.mjs';
export { runAction, buildContext, buildPromptPackage } from './ai.mjs';
export { RULE_CARDS, RULE_CARDS as RULES, rulesForAction, vendorReference, RULES_VERSION } from './rules.mjs';
export { runGate, runStageGates, GATES, wordCount } from './gates.mjs';
export { STAGES, PAPER_TYPES, PARADIGMS, STAGE_CHECKS, DISCIPLINES, CITATION_STYLES, stageById, requiredSections, sectionsFor, missingSections } from './stages.mjs';
export { SKILLS, SOURCE_REPOS, skillsForStage, skillById } from './skills.mjs';
export {
  listProjects, createProject, getProject, updateProject, deleteProject,
  validateStage, getArtifact, putArtifact, listArtifactVersions,
  confirmStage, resetStage,
  getRefs, addRef, updateRef, deleteRef,
  getEvidence, addEvidenceCard, deleteEvidenceCard,
  getEvents, logEvent,
} from './store.mjs';
export { getSettings, saveSettings, isConfigured, testConnection, chatOnce, chatStream } from './model.mjs';
export { verifyDoi, checkProjectRefs, formatRef, formatAll, toBibtex, importRefsFromText, validDoi, searchCrossref, searchRefs } from './refs.mjs';
export { parseFile } from './parse.mjs';
export { assemble, exportMarkdown, exportHtml, exportDocx, exportBibtex, exportJson } from './export.mjs';
export { listFigures, getFigure, createFigure, deleteFigure, figuresDir } from './figures.mjs';
export { resolveWork, batchWorks, batchWorksByDoi, citingWorks, refNetwork, projectNetwork, renderNetworkText } from './citenet.mjs';
export { deepResearch, readDeepReport, renderResearchText } from './research.mjs';

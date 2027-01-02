export { CodeInputView, type CodeInputViewProps } from './components/CodeInputView';
export {
  LayoutDiagnosticsBanner,
  type LayoutDiagnosticsBannerProps,
} from './components/LayoutDiagnosticsBanner';
export {
  MobileBottomNav,
  type MobileBottomNavProps,
  type StudioTab,
} from './components/MobileBottomNav';
export {
  MobileSnippetBar,
  type MobileSnippetBarProps,
} from './components/MobileSnippetBar';
export {
  SceneControlsStrip,
  type SceneControlsStripProps,
} from './components/SceneControlsStrip';
export {
  SceneTabsBar,
  type CodeEditorMode,
  type SceneTabsBarProps,
} from './components/SceneTabsBar';
export { StudioHeader, type StudioHeaderProps } from './components/StudioHeader';
export {
  appendSfxToDsl,
  insertDslSnippet,
  updateSceneDurationInDsl,
} from './dslEditorOps';
export {
  applyAspectToDoc,
  buildStudioErrorReport,
  detectInputFormat,
  inferAspectFromDoc,
  parseStudioScript,
  type StudioInputFormat,
  type StudioParseResult,
} from './logic';
export {
  addSceneToDsl,
  deleteSceneFromDsl,
  duplicateSceneInDsl,
  getSceneStartTimeSec,
  mapScriptLineToScene,
  reorderSceneInDsl,
  serializeDslScenes,
  splitDslIntoScenes,
  updateSceneBodyInDsl,
  updateSceneMetaInDsl,
  type DslSceneBlock,
  type DslSceneDocumentModel,
  type DslSceneMetaPatch,
} from './sceneEditorOps';

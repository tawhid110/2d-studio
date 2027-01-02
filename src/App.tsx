import { Code2, Eye, EyeOff, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { ensureStudioFontsLoaded } from './core/fonts';
import type { GovernorMode } from './core/governor';
import { checkSceneLayout } from './core/layoutChecker';
import { ResourceLedger } from './core/ledger';
import type { AspectPreset, SceneDocument, ValidationError } from './core/schema';
import type { DslError } from './dsl';
import { AssetsDrawer, LocalAssetRegistry } from './features/assets';
import { CloudAuthProvider, CloudErrorBoundary, useCloudAuth } from './features/cloud';
import { AiCopilotView, repairDslWithAi } from './features/copilot';
import { RemixFeedView } from './features/feed';
import { AiGuideModal } from './features/guide';
import { ProjectsView, type ProjectRecord } from './features/projects';
import { OfflineIndicator } from './features/pwa';
import { decodeRemixHash, shareRemixUrl } from './features/share';
import {
  CodeInputView,
  LayoutDiagnosticsBanner,
  MobileBottomNav,
  StudioHeader,
  addSceneToDsl,
  appendSfxToDsl,
  applyAspectToDoc,
  buildStudioErrorReport,
  deleteSceneFromDsl,
  duplicateSceneInDsl,
  getSceneStartTimeSec,
  inferAspectFromDoc,
  parseStudioScript,
  reorderSceneInDsl,
  splitDslIntoScenes,
  updateSceneDurationInDsl,
  updateSceneMetaInDsl,
  type CodeEditorMode,
  type DslSceneMetaPatch,
  type StudioInputFormat,
  type StudioTab,
} from './features/studio';
import { STARTER_TEMPLATES } from './features/templates';
import { TouchTimelinePanel } from './features/timeline';
import { resolveSmartProjectTitle } from './shared';
import { ExportPanel } from './ui/ExportPanel';
import { StagePreview } from './ui/StagePreview';

const INITIAL_DEMO_DSL = `VIDEO 1080x1920 "Launch Card" fps=30 theme=dark_slate seed=505
SCENE "Launch" duration=3.0 theme=dark_slate backdrop=gradient_mesh colors="#0F172A,#1E293B" header="CODE TO MOTION" caption="Multi-scene motion · export MP4"
  SFX t=0.1 kind=pop volume=0.4
  ICON rocket x=0.5 y=0.38 size=0.16 color="#F59E0B" enter=pop exit=fade
  TEXT "SHIP FASTER" x=0.5 y=0.55 fontSize=0.06 color="#F8FAFC" enter=slide_up exit=fade
  TEXT "Built for mobile creators" x=0.5 y=0.69 fontSize=0.034 color="#94A3B8" start=0.25 enter=fade enterDur=0.5`;

const ASPECTS: readonly AspectPreset[] = ['9:16', '16:9'];
const QUALITY_MODES: readonly { value: GovernorMode; label: string }[] = [
  { value: 'eco', label: 'Eco' },
  { value: 'auto', label: 'Auto' },
  { value: 'high', label: 'High' },
];

function StudioApp() {
  const { user, authError } = useCloudAuth();
  const [activeTab, setActiveTab] = useState<StudioTab>('studio');
  const [aspect, setAspect] = useState<AspectPreset>('9:16');
  const [governorMode, setGovernorMode] = useState<GovernorMode>('eco');
  const [fontsReady, setFontsReady] = useState(false);

  const [rawSource, setRawSource] = useState(() => {
    if (typeof window !== 'undefined') {
      const fromHash = decodeRemixHash(window.location.hash);
      if (fromHash) return fromHash;
    }
    return INITIAL_DEMO_DSL;
  });
  const [inputFormat, setInputFormat] = useState<StudioInputFormat>('dsl');
  const [activeDoc, setActiveDoc] = useState<SceneDocument | null>(() => {
    const initialText =
      typeof window !== 'undefined'
        ? decodeRemixHash(window.location.hash) ?? INITIAL_DEMO_DSL
        : INITIAL_DEMO_DSL;
    const parsed = parseStudioScript(initialText);
    return parsed.ok && parsed.doc ? parsed.doc : null;
  });
  const [previousScene, setPreviousScene] = useState<SceneDocument | undefined>(undefined);
  const [mobileView, setMobileView] = useState<'preview' | 'code'>('preview');
  const [pinnedMiniPreview, setPinnedMiniPreview] = useState(true);

  const [assetsOpen, setAssetsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [assetsRevision, setAssetsRevision] = useState(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [aiFixing, setAiFixing] = useState(false);

  const [currentTime, setCurrentTime] = useState(0);
  const [seekRequest, setSeekRequest] = useState<{ time: number; seq: number } | null>(null);
  const [activeSceneIndex, setActiveSceneIndex] = useState(0);
  const [editorMode, setEditorMode] = useState<CodeEditorMode>('scenes');

  const [parseError, setParseError] = useState<string | null>(null);
  const [dslErrors, setDslErrors] = useState<DslError[]>([]);
  const [schemaErrors, setSchemaErrors] = useState<ValidationError[]>([]);

  const toastTimerRef = useRef<number | null>(null);
  const ledger = useMemo(() => new ResourceLedger(128), []);
  const assetRegistry = useMemo(() => new LocalAssetRegistry(ledger), [ledger]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 3200);
  }, []);

  useEffect(() => {
    if (authError) showToast(authError);
  }, [authError, showToast]);

  useEffect(() => {
    const unsubscribe = assetRegistry.subscribe(() => {
      setAssetsRevision((rev) => rev + 1);
    });
    return () => {
      unsubscribe();
      assetRegistry.clear();
    };
  }, [assetRegistry]);

  useEffect(() => {
    let active = true;
    void ensureStudioFontsLoaded().then(() => {
      if (active) setFontsReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Listen for hash changes when opening shared remix links
  useEffect(() => {
    const onHashChange = () => {
      const decoded = decodeRemixHash(window.location.hash);
      if (decoded) {
        setRawSource(decoded);
        const res = parseStudioScript(decoded);
        if (res.ok && res.doc) {
          setActiveDoc(res.doc);
          setAspect(inferAspectFromDoc(res.doc));
          setActiveTab('studio');
          setMobileView('preview');
          showToast('Loaded shared remix animation.');
        }
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [showToast]);

  const assetSnapshot = useMemo(() => assetRegistry.getSnapshot(), [assetRegistry, assetsRevision]);
  const renderAssets = useMemo(() => assetRegistry.getRenderAssets(), [assetRegistry, assetsRevision]);
  const audioAssets = useMemo(() => assetRegistry.getAudioPcmMap(), [assetRegistry, assetsRevision]);
  const availableAssetIds = useMemo(
    () => assetRegistry.getAvailableAssetIds(),
    [assetRegistry, assetsRevision],
  );

  const layoutDiagnostics = useMemo(
    () => (activeDoc ? checkSceneLayout(activeDoc, { availableAssetIds }) : []),
    [activeDoc, availableAssetIds],
  );

  const activeProjectTitle = useMemo(
    () => resolveSmartProjectTitle({ doc: activeDoc, aspect }),
    [activeDoc, aspect],
  );

  const compileAndActivate = useCallback(
    (sourceText: string, switchToPreviewOnMobile = false) => {
      const result = parseStudioScript(sourceText);
      setInputFormat(result.format);

      if (!result.ok || !result.doc) {
        setParseError(result.parseError);
        setDslErrors(result.dslErrors);
        setSchemaErrors(result.schemaErrors);
        return false;
      }

      setParseError(null);
      setDslErrors([]);
      setSchemaErrors([]);
      setPreviousScene(activeDoc ?? undefined);
      setActiveDoc(result.doc);
      setAspect(inferAspectFromDoc(result.doc));
      if (switchToPreviewOnMobile) {
        setMobileView('preview');
      }
      return true;
    },
    [activeDoc],
  );

  // Live 350ms debounced auto-preview as user edits code
  useEffect(() => {
    if (!rawSource.trim()) return;
    const handle = window.setTimeout(() => {
      const result = parseStudioScript(rawSource);
      if (result.ok && result.doc) {
        setInputFormat(result.format);
        setParseError(null);
        setDslErrors([]);
        setSchemaErrors([]);
        setActiveDoc(result.doc);
        setAspect(inferAspectFromDoc(result.doc));
      }
    }, 350);
    return () => window.clearTimeout(handle);
  }, [rawSource]);

  const handlePasteText = (pasted: string) => {
    setRawSource(pasted);
    setActiveSceneIndex(0);
    compileAndActivate(pasted, true);
  };

  const handleSourceChange = (nextSource: string) => {
    setRawSource(nextSource);
    if (parseError || dslErrors.length > 0 || schemaErrors.length > 0) {
      setParseError(null);
      setDslErrors([]);
      setSchemaErrors([]);
    }
  };

  const handleClear = () => {
    setRawSource('');
    setParseError(null);
    setDslErrors([]);
    setSchemaErrors([]);
    setPreviousScene(undefined);
    setActiveDoc(null);
    setActiveSceneIndex(0);
    setMobileView('code');
  };

  const handleAspectChange = (nextAspect: AspectPreset) => {
    setAspect(nextAspect);
    if (activeDoc) {
      setActiveDoc(applyAspectToDoc(activeDoc, nextAspect));
    }
    if (inputFormat === 'dsl' && rawSource.trim()) {
      const dims = nextAspect === '16:9' ? '1920x1080' : '1080x1920';
      setRawSource((prev) => prev.replace(/^(\s*VIDEO\s+)\d+x\d+/im, `$1${dims}`));
    }
  };

  const seekToSceneIndex = useCallback((sourceText: string, sceneIndex: number) => {
    const model = splitDslIntoScenes(sourceText);
    const startSec = getSceneStartTimeSec(model, sceneIndex);
    setCurrentTime(startSec);
    setSeekRequest((prev) => ({ time: startSec, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const handleSelectSceneTab = (sceneIndex: number) => {
    setEditorMode('scenes');
    setActiveSceneIndex(sceneIndex);
    if (inputFormat === 'dsl' && rawSource.trim()) {
      seekToSceneIndex(rawSource, sceneIndex);
    }
  };

  const handleAddScene = () => {
    const { nextSource, newSceneIndex } = addSceneToDsl(rawSource, aspect);
    setRawSource(nextSource);
    setEditorMode('scenes');
    setActiveSceneIndex(newSceneIndex);
    compileAndActivate(nextSource, false);
    seekToSceneIndex(nextSource, newSceneIndex);
    showToast(`Added S${newSceneIndex + 1} (3.0s)`);
  };

  const handleUpdateSceneMeta = (sceneIndex: number, patch: DslSceneMetaPatch) => {
    const nextSource = updateSceneMetaInDsl(rawSource, sceneIndex, patch);
    setRawSource(nextSource);
    compileAndActivate(nextSource, false);
  };

  const handleDuplicateScene = (sceneIndex: number) => {
    const { nextSource, newSceneIndex } = duplicateSceneInDsl(rawSource, sceneIndex);
    setRawSource(nextSource);
    setEditorMode('scenes');
    setActiveSceneIndex(newSceneIndex);
    compileAndActivate(nextSource, false);
    seekToSceneIndex(nextSource, newSceneIndex);
    showToast(`Duplicated S${sceneIndex + 1} as S${newSceneIndex + 1}`);
  };

  const handleReorderScene = (fromIndex: number, toIndex: number) => {
    const { nextSource, nextActiveIndex } = reorderSceneInDsl(rawSource, fromIndex, toIndex);
    setRawSource(nextSource);
    setActiveSceneIndex(nextActiveIndex);
    compileAndActivate(nextSource, false);
    seekToSceneIndex(nextSource, nextActiveIndex);
    showToast(`Moved scene to S${nextActiveIndex + 1}`);
  };

  const handleDeleteScene = (sceneIndex: number) => {
    const { nextSource, nextActiveIndex } = deleteSceneFromDsl(rawSource, sceneIndex);
    if (nextSource === rawSource) return;
    setRawSource(nextSource);
    setActiveSceneIndex(nextActiveIndex);
    compileAndActivate(nextSource, false);
    seekToSceneIndex(nextSource, nextActiveIndex);
    showToast(`Removed S${sceneIndex + 1}`);
  };

  const handleStampBeat = (sceneIndex: number, localTimeSec: number, kind: string) => {
    const updated = appendSfxToDsl(rawSource, sceneIndex, localTimeSec, kind);
    setRawSource(updated);
    compileAndActivate(updated, false);
    showToast(`Stamped ${kind} SFX at ${localTimeSec.toFixed(2)}s`);
  };

  const handleAdjustSceneDuration = (sceneIndex: number, nextDurationSec: number) => {
    const updated = updateSceneDurationInDsl(rawSource, sceneIndex, nextDurationSec);
    setRawSource(updated);
    compileAndActivate(updated, false);
  };

  const handleInsertCaptionsDsl = (
    sceneIndex: number,
    captionsDsl: string,
    audioAssetId?: string,
  ) => {
    const lines = rawSource.replace(/\r\n?/g, '\n').split('\n');
    const sceneStarts: number[] = [];
    lines.forEach((line, i) => {
      if (/^\s*SCENE\b/i.test(line)) sceneStarts.push(i);
    });

    let nextSource: string;
    if (sceneStarts.length === 0) {
      nextSource = `${rawSource.trimEnd()}\n${captionsDsl}`;
    } else {
      const idx = Math.max(0, Math.min(sceneStarts.length - 1, sceneIndex));
      const insertAt = idx + 1 < sceneStarts.length ? sceneStarts[idx + 1] : lines.length;
      lines.splice(insertAt, 0, captionsDsl);
      nextSource = lines.join('\n');
    }

    if (audioAssetId) {
      nextSource = nextSource.replace(
        /^(\s*VIDEO[^\n]*)$/im,
        `$1\nAUDIO_TRACK id="voiceover" asset="${audioAssetId}" start=0 volume=1`,
      );
    }

    setRawSource(nextSource);
    compileAndActivate(nextSource, false);
    showToast('Added timed kinetic captions to script.');
  };

  const handleAiFixErrors = async () => {
    if (!rawSource.trim() || aiFixing) return;
    if (!user) {
      showToast('Sign in with Google to use AI Auto-Fix.');
      return;
    }
    setAiFixing(true);
    try {
      const report = buildStudioErrorReport({
        format: inputFormat,
        source: rawSource,
        parseError,
        dslErrors,
        schemaErrors,
      });
      const outcome = await repairDslWithAi(rawSource, report);
      setRawSource(outcome.dsl);
      compileAndActivate(outcome.dsl, true);
      showToast(outcome.statusNote);
    } catch (err) {
      console.error('[App:handleAiFixErrors]', err);
      showToast(err instanceof Error ? err.message : 'AI fix failed.');
    } finally {
      setAiFixing(false);
    }
  };

  const handleShareRemix = async () => {
    if (!rawSource.trim()) return;
    const result = await shareRemixUrl(rawSource, activeProjectTitle);
    if (result.message) showToast(result.message);
  };

  const handleRemixFromFeed = (dsl: string, nextAspect: AspectPreset) => {
    setAspect(nextAspect);
    setRawSource(dsl);
    setActiveSceneIndex(0);
    setEditorMode('scenes');
    compileAndActivate(dsl, true);
    setActiveTab('studio');
    showToast('Loaded template into Studio.');
  };

  const handleOpenProject = (project: ProjectRecord) => {
    setAspect(project.aspect);
    setRawSource(project.source);
    setActiveSceneIndex(0);
    setEditorMode(project.mode === 'json' ? 'full' : 'scenes');
    compileAndActivate(project.source, true);
    setActiveTab('studio');
    showToast(`Opened "${project.name}".`);
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col pb-24 md:pb-6">
      <StudioHeader
        activeTab={activeTab}
        assetCount={assetSnapshot.totalCount}
        canShare={rawSource.trim().length > 0}
        onSelectTab={setActiveTab}
        onShareLink={() => void handleShareRemix()}
        onOpenAssets={() => setAssetsOpen(true)}
        onOpenGuide={() => setGuideOpen(true)}
      />

      {toastMessage && (
        <div
          role="status"
          className="pointer-events-none fixed bottom-20 md:bottom-auto md:top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-zinc-900/95 border border-amber-500/50 text-xs font-medium text-amber-100 shadow-xl whitespace-nowrap"
        >
          {toastMessage}
        </div>
      )}

      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 py-4 flex flex-col gap-4">
        {activeTab === 'studio' && (
          <div className="flex flex-col gap-3 w-full">
            {/* Compact Studio Workspace Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {/* Mobile Preview / Code Switcher */}
              <div
                role="group"
                aria-label="Mobile workspace view"
                className="flex lg:hidden items-center gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800"
              >
                <button
                  type="button"
                  data-testid="mobile-view-preview"
                  onClick={() => setMobileView('preview')}
                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    mobileView === 'preview' ? 'bg-amber-500 text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Stage</span>
                </button>
                <button
                  type="button"
                  data-testid="mobile-view-code"
                  onClick={() => setMobileView('code')}
                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    mobileView === 'code' ? 'bg-amber-500 text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Code</span>
                </button>
              </div>

              <div className="hidden lg:flex items-center gap-2 text-xs text-zinc-400">
                <span className="font-medium text-zinc-200">{activeProjectTitle}</span>
                <span aria-hidden="true">·</span>
                <span>Multi-scene code studio</span>
              </div>

              {/* Aspect + Quality Controls */}
              <div className="flex items-center gap-2">
                <div
                  role="group"
                  aria-label="Aspect ratio"
                  className="flex items-center gap-0.5 rounded-lg bg-zinc-900 p-0.5 border border-zinc-800"
                >
                  {ASPECTS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      aria-pressed={aspect === preset}
                      onClick={() => handleAspectChange(preset)}
                      className={`min-h-[34px] px-2.5 rounded-md text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        aspect === preset ? 'bg-zinc-800 text-zinc-50' : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                <div
                  role="group"
                  aria-label="Preview quality"
                  className="flex items-center gap-0.5 rounded-lg bg-zinc-900 p-0.5 border border-zinc-800"
                >
                  {QUALITY_MODES.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      aria-pressed={governorMode === item.value}
                      onClick={() => setGovernorMode(item.value)}
                      className={`min-h-[34px] px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        governorMode === item.value
                          ? 'bg-amber-500 text-zinc-950 font-semibold'
                          : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {mobileView === 'code' && activeDoc && (
                  <button
                    type="button"
                    aria-label={pinnedMiniPreview ? 'Hide mini preview' : 'Show mini preview'}
                    onClick={() => setPinnedMiniPreview((prev) => !prev)}
                    className="lg:hidden inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 cursor-pointer"
                  >
                    {pinnedMiniPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>Mini</span>
                  </button>
                )}
              </div>
            </div>

            {/* Mobile Pinned Mini-Preview while editing code */}
            {mobileView === 'code' && pinnedMiniPreview && activeDoc && (
              <div className="lg:hidden">
                <StagePreview
                  doc={activeDoc}
                  previousScene={previousScene}
                  governorMode={governorMode}
                  ledger={ledger}
                  fontsReady={fontsReady}
                  assets={renderAssets}
                  audioAssets={audioAssets}
                  assetsRevision={assetsRevision}
                  compact
                />
              </div>
            )}

            {/* Main Responsive 2-Column Desktop / Switchable Mobile Split */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Stage, Direct Manipulation, Timeline & Export Column */}
              <div
                className={`lg:col-span-6 flex-col gap-3 ${
                  mobileView === 'preview' ? 'flex' : 'hidden lg:flex'
                }`}
              >
                {activeDoc ? (
                  <>
                    <StagePreview
                      doc={activeDoc}
                      previousScene={previousScene}
                      governorMode={governorMode}
                      ledger={ledger}
                      fontsReady={fontsReady}
                      assets={renderAssets}
                      audioAssets={audioAssets}
                      assetsRevision={assetsRevision}
                      seekRequest={seekRequest}
                      onTimeUpdate={(t) => setCurrentTime(t)}
                    />

                    <TouchTimelinePanel
                      doc={activeDoc}
                      currentTime={currentTime}
                      assetRegistry={assetRegistry}
                      onSeek={(time) => {
                        setCurrentTime(time);
                        setSeekRequest((prev) => ({ time, seq: (prev?.seq ?? 0) + 1 }));
                      }}
                      onStampBeat={handleStampBeat}
                      onAdjustSceneDuration={handleAdjustSceneDuration}
                      onInsertCaptionsDsl={handleInsertCaptionsDsl}
                    />

                    <LayoutDiagnosticsBanner
                      diagnostics={layoutDiagnostics}
                      format={inputFormat}
                      source={rawSource}
                    />

                    <ExportPanel
                      doc={activeDoc}
                      previousScene={previousScene}
                      assetRegistry={assetRegistry}
                      currentTime={currentTime}
                    />
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center gap-3 rounded-2xl bg-zinc-900/60 border border-zinc-800 p-8 text-center">
                    <p className="text-sm font-medium text-zinc-200">No active animation yet</p>
                    <p className="text-xs text-zinc-400">
                      Paste DSL code, describe an animation in AI Create, or load a starter template.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleRemixFromFeed(STARTER_TEMPLATES[3].buildDsl(aspect), aspect)}
                        className="min-h-[42px] px-4 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-xs cursor-pointer"
                      >
                        Load Starter Hook
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('ai')}
                        className="min-h-[42px] px-4 rounded-xl bg-zinc-800 text-zinc-100 font-medium text-xs cursor-pointer"
                      >
                        Open AI Create
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Code Editor Column */}
              <div
                className={`lg:col-span-6 flex-col gap-3 ${
                  mobileView === 'code' || !activeDoc ? 'flex' : 'hidden lg:flex'
                }`}
              >
                <CodeInputView
                  source={rawSource}
                  format={inputFormat}
                  activeSceneIndex={activeSceneIndex}
                  editorMode={editorMode}
                  parseError={parseError}
                  dslErrors={dslErrors}
                  schemaErrors={schemaErrors}
                  onSourceChange={handleSourceChange}
                  onPasteText={handlePasteText}
                  onSelectScene={handleSelectSceneTab}
                  onAddScene={handleAddScene}
                  onToggleEditorMode={() =>
                    setEditorMode((prev) => (prev === 'scenes' ? 'full' : 'scenes'))
                  }
                  onUpdateSceneMeta={handleUpdateSceneMeta}
                  onDuplicateScene={handleDuplicateScene}
                  onReorderScene={handleReorderScene}
                  onDeleteScene={handleDeleteScene}
                  onRenderPreview={() => compileAndActivate(rawSource, true)}
                  onClear={handleClear}
                  onAiFixErrors={() => void handleAiFixErrors()}
                  aiFixing={aiFixing}
                />

                {activeDoc && (
                  <div className="hidden lg:flex items-center justify-end">
                    <button
                      type="button"
                      onClick={handleClear}
                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-zinc-200 text-xs cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Reset Workspace</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'ai' && (
          <AiCopilotView
            aspect={aspect}
            currentDsl={rawSource}
            hasActiveDoc={activeDoc !== null}
            onAspectChange={handleAspectChange}
            onApplyGeneratedDsl={(dsl, note) => {
              setRawSource(dsl);
              const ok = compileAndActivate(dsl, true);
              setActiveTab('studio');
              if (!ok) setMobileView('code');
              showToast(note);
            }}
          />
        )}

        {activeTab === 'feed' && (
          <CloudErrorBoundary>
            <RemixFeedView
              aspect={aspect}
              activeSource={rawSource}
              activeTitle={activeProjectTitle}
              onRemix={handleRemixFromFeed}
            />
          </CloudErrorBoundary>
        )}

        {activeTab === 'projects' && (
          <CloudErrorBoundary>
            <ProjectsView
              currentSource={rawSource}
              currentMode={inputFormat === 'json' ? 'json' : 'dsl'}
              currentAspect={aspect}
              currentTitle={activeProjectTitle}
              onOpenProject={handleOpenProject}
            />
          </CloudErrorBoundary>
        )}
      </main>

      <MobileBottomNav activeTab={activeTab} onSelectTab={setActiveTab} />

      <AssetsDrawer
        open={assetsOpen}
        registry={assetRegistry}
        snapshot={assetSnapshot}
        onClose={() => setAssetsOpen(false)}
      />

      <AiGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <CloudAuthProvider>
      <StudioApp />
    </CloudAuthProvider>
  );
}

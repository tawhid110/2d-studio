import { ArrowLeft, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { ensureStudioFontsLoaded } from './core/fonts';
import type { GovernorMode } from './core/governor';
import { checkSceneLayout } from './core/layoutChecker';
import { ResourceLedger } from './core/ledger';
import type { AspectPreset, SceneDocument, ValidationError } from './core/schema';
import type { DslError } from './dsl';
import { AssetsDrawer, LocalAssetRegistry } from './features/assets';
import { AiGuideModal } from './features/guide';
import { OfflineIndicator } from './features/pwa';
import {
  CodeInputView,
  LayoutDiagnosticsBanner,
  StudioHeader,
  applyAspectToDoc,
  inferAspectFromDoc,
  parseStudioScript,
  type StudioInputFormat,
} from './features/studio';
import { ExportPanel } from './ui/ExportPanel';
import { StagePreview } from './ui/StagePreview';

export default function App() {
  const [aspect, setAspect] = useState<AspectPreset>('9:16');
  const [governorMode, setGovernorMode] = useState<GovernorMode>('eco');
  const [fontsReady, setFontsReady] = useState(false);

  // State 1 (Empty / Input) vs State 2 (Active Preview & Export)
  const [rawSource, setRawSource] = useState('');
  const [inputFormat, setInputFormat] = useState<StudioInputFormat>('dsl');
  const [activeDoc, setActiveDoc] = useState<SceneDocument | null>(null);
  const [previousScene, setPreviousScene] = useState<SceneDocument | undefined>(undefined);
  const [isEditingCode, setIsEditingCode] = useState(true);

  // Minimal collapsed Assets drawer & AI Guide modal
  const [assetsOpen, setAssetsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [assetsRevision, setAssetsRevision] = useState(0);

  // Validation error state (shown only in State 1 when code fails parsing/validation)
  const [parseError, setParseError] = useState<string | null>(null);
  const [dslErrors, setDslErrors] = useState<DslError[]>([]);
  const [schemaErrors, setSchemaErrors] = useState<ValidationError[]>([]);

  const ledger = useMemo(() => new ResourceLedger(128), []);
  const assetRegistry = useMemo(() => new LocalAssetRegistry(ledger), [ledger]);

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

  const assetSnapshot = useMemo(
    () => assetRegistry.getSnapshot(),
    [assetRegistry, assetsRevision],
  );
  const renderAssets = useMemo(
    () => assetRegistry.getRenderAssets(),
    [assetRegistry, assetsRevision],
  );
  const audioAssets = useMemo(
    () => assetRegistry.getAudioPcmMap(),
    [assetRegistry, assetsRevision],
  );
  const availableAssetIds = useMemo(
    () => assetRegistry.getAvailableAssetIds(),
    [assetRegistry, assetsRevision],
  );

  const layoutDiagnostics = useMemo(
    () => (activeDoc ? checkSceneLayout(activeDoc, { availableAssetIds }) : []),
    [activeDoc, availableAssetIds],
  );

  const compileAndActivate = (sourceText: string) => {
    const result = parseStudioScript(sourceText);
    setInputFormat(result.format);

    if (!result.ok || !result.doc) {
      setParseError(result.parseError);
      setDslErrors(result.dslErrors);
      setSchemaErrors(result.schemaErrors);
      return;
    }

    const nextDoc = result.doc;
    setParseError(null);
    setDslErrors([]);
    setSchemaErrors([]);
    setPreviousScene(activeDoc ?? undefined);
    setActiveDoc(nextDoc);
    setAspect(inferAspectFromDoc(nextDoc));
    setIsEditingCode(false);
  };

  const handlePasteText = (pasted: string) => {
    setRawSource(pasted);
    compileAndActivate(pasted);
  };

  const handleSourceChange = (nextSource: string) => {
    setRawSource(nextSource);
    if (parseError || dslErrors.length > 0 || schemaErrors.length > 0) {
      setParseError(null);
      setDslErrors([]);
      setSchemaErrors([]);
    }
  };

  const handleRenderPreview = () => {
    compileAndActivate(rawSource);
  };

  const handleClear = () => {
    setRawSource('');
    setParseError(null);
    setDslErrors([]);
    setSchemaErrors([]);
    setPreviousScene(undefined);
    setActiveDoc(null);
    setIsEditingCode(true);
  };

  const handleAspectChange = (nextAspect: AspectPreset) => {
    setAspect(nextAspect);
    if (activeDoc) {
      setActiveDoc(applyAspectToDoc(activeDoc, nextAspect));
    }
  };

  const showPreviewState = activeDoc !== null && !isEditingCode;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <StudioHeader
        aspect={aspect}
        governorMode={governorMode}
        assetCount={assetSnapshot.totalCount}
        onAspectChange={handleAspectChange}
        onGovernorModeChange={setGovernorMode}
        onOpenAssets={() => setAssetsOpen(true)}
        onOpenGuide={() => setGuideOpen(true)}
      />

      <main className="flex-1 w-full max-w-2xl mx-auto px-3 sm:px-4 py-4 flex flex-col gap-3">
        {!showPreviewState ? (
          <CodeInputView
            source={rawSource}
            format={inputFormat}
            parseError={parseError}
            dslErrors={dslErrors}
            schemaErrors={schemaErrors}
            hasExistingPreview={activeDoc !== null}
            onSourceChange={handleSourceChange}
            onPasteText={handlePasteText}
            onRenderPreview={handleRenderPreview}
            onClear={handleClear}
            onCancelToPreview={activeDoc ? () => setIsEditingCode(false) : undefined}
          />
        ) : (
          <div className="flex flex-col gap-3 w-full">
            {/* Top Action Strip */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setIsEditingCode(true)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-100 hover:bg-zinc-800 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <ArrowLeft className="w-4 h-4 text-zinc-400" />
                <span>Edit / Paste New Code</span>
              </button>

              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800 text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <Trash2 className="w-4 h-4 text-zinc-400" />
                <span>Clear</span>
              </button>
            </div>

            {/* Single Video Preview */}
            <StagePreview
              doc={activeDoc}
              previousScene={previousScene}
              governorMode={governorMode}
              ledger={ledger}
              fontsReady={fontsReady}
              assets={renderAssets}
              audioAssets={audioAssets}
              assetsRevision={assetsRevision}
            />

            {/* Compact Layout Diagnostics Banner (only visible when warnings/errors exist) */}
            <LayoutDiagnosticsBanner
              diagnostics={layoutDiagnostics}
              format={inputFormat}
              source={rawSource}
            />

            {/* Compact Export Bar */}
            <ExportPanel
              doc={activeDoc}
              previousScene={previousScene}
              assetRegistry={assetRegistry}
            />
          </div>
        )}
      </main>

      <AssetsDrawer
        open={assetsOpen}
        registry={assetRegistry}
        snapshot={assetSnapshot}
        onClose={() => setAssetsOpen(false)}
      />

      <AiGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
      />

      <OfflineIndicator />
    </div>
  );
}

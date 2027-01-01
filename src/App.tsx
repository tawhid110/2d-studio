import { useCallback, useEffect, useMemo, useState } from 'react';

import { ensureStudioFontsLoaded } from './core/fonts';
import type { GovernorMode, GovernorTelemetry } from './core/governor';
import { ResourceLedger, type LedgerSnapshot } from './core/ledger';
import type { AspectPreset, SceneDocument } from './core/schema';
import { createDemoKineticSkit } from './demos/demoKineticSkit';
import { createDemoTechExplain } from './demos/demoTechExplain';
import { ExportPanel } from './ui/ExportPanel';
import { GovernorHud } from './ui/GovernorHud';
import { JsonDrawer } from './ui/JsonDrawer';
import { StagePreview } from './ui/StagePreview';

type DemoKey = 'tech' | 'skit';

function buildDemo(demoKey: DemoKey, aspect: AspectPreset): SceneDocument {
  return demoKey === 'tech'
    ? createDemoTechExplain(aspect)
    : createDemoKineticSkit(aspect);
}

export default function App() {
  const [demoKey, setDemoKey] = useState<DemoKey>('tech');
  const [aspect, setAspect] = useState<AspectPreset>('9:16');
  const [doc, setDoc] = useState<SceneDocument>(() => buildDemo('tech', '9:16'));
  const [previousScene, setPreviousScene] = useState<SceneDocument>();
  // Frame-Time Governor strictly defaults to lowest tier ('eco')
  const [governorMode, setGovernorMode] = useState<GovernorMode>('eco');
  const [fontsReady, setFontsReady] = useState(false);

  const ledger = useMemo(() => new ResourceLedger(128), []);

  const [telemetry, setTelemetry] = useState<GovernorTelemetry>({
    mode: 'eco',
    tier: 'eco',
    fps: 30,
    avgFrameMs: 0,
    resolutionScale: 0.45,
  });

  const [ledgerSnapshot, setLedgerSnapshot] = useState<LedgerSnapshot>(() =>
    ledger.getSnapshot(),
  );

  // Load bundled offline @fontsource WOFF2 faces explicitly on startup
  useEffect(() => {
    let active = true;
    void ensureStudioFontsLoaded().then(() => {
      if (active) setFontsReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSelectDemo = (nextDemo: DemoKey) => {
    setPreviousScene(doc);
    setDemoKey(nextDemo);
    setDoc(buildDemo(nextDemo, aspect));
  };

  const handleSelectAspect = (nextAspect: AspectPreset) => {
    setPreviousScene(doc);
    setAspect(nextAspect);
    setDoc(buildDemo(demoKey, nextAspect));
  };

  const handleResetDemo = () => {
    setPreviousScene(undefined);
    setDoc(buildDemo(demoKey, aspect));
  };

  const handleTelemetry = useCallback(
    (nextTelemetry: GovernorTelemetry, nextLedger: LedgerSnapshot) => {
      setTelemetry(nextTelemetry);
      setLedgerSnapshot(nextLedger);
    },
    [],
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Studio Top Header */}
      <header className="sm:sticky sm:top-0 z-30 border-b border-zinc-800/90 bg-zinc-950/92 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 shrink-0">
            <h1 className="font-display text-lg font-bold tracking-tight text-zinc-50 whitespace-nowrap">
              2D Forge
            </h1>
          </div>

          <GovernorHud
            mode={governorMode}
            telemetry={telemetry}
            ledgerSnapshot={ledgerSnapshot}
            onModeChange={setGovernorMode}
          />
        </div>
      </header>

      {/* Main Studio Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 lg:py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left / Primary Column: Stage Preview */}
          <div className="lg:col-span-7 xl:col-span-8 flex flex-col gap-4 min-w-0">
            {/* Scene & Aspect Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Demo Scenes"
                className="flex items-center gap-1 rounded-lg bg-zinc-900 p-1 border border-zinc-800"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={demoKey === 'tech'}
                  onClick={() => handleSelectDemo('tech')}
                  className={`min-h-[38px] px-3.5 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    demoKey === 'tech'
                      ? 'bg-zinc-800 text-zinc-50'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  Demo A · Physics
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={demoKey === 'skit'}
                  onClick={() => handleSelectDemo('skit')}
                  className={`min-h-[38px] px-3.5 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    demoKey === 'skit'
                      ? 'bg-zinc-800 text-zinc-50'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  Demo B · Rig & Split
                </button>
              </div>

              <div
                role="group"
                aria-label="Stage Aspect Ratio"
                className="flex items-center gap-1 rounded-lg bg-zinc-900 p-1 border border-zinc-800 shrink-0"
              >
                <button
                  type="button"
                  aria-pressed={aspect === '9:16'}
                  onClick={() => handleSelectAspect('9:16')}
                  className={`min-h-[38px] px-3 rounded-md text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    aspect === '9:16'
                      ? 'bg-zinc-800 text-zinc-50'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  9:16
                </button>
                <button
                  type="button"
                  aria-pressed={aspect === '16:9'}
                  onClick={() => handleSelectAspect('16:9')}
                  className={`min-h-[38px] px-3 rounded-md text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    aspect === '16:9'
                      ? 'bg-zinc-800 text-zinc-50'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  16:9
                </button>
              </div>
            </div>

            <StagePreview
              doc={doc}
              previousScene={previousScene}
              governorMode={governorMode}
              ledger={ledger}
              fontsReady={fontsReady}
              onTelemetry={handleTelemetry}
            />
          </div>

          {/* Right Column: Export + Live SceneDocument JSON Editor */}
          <aside className="lg:col-span-5 xl:col-span-4 flex flex-col gap-4 min-w-0">
            <div className="rounded-xl bg-zinc-900/50 border border-zinc-800/80 px-4 py-3">
              <div className="font-display text-sm font-semibold text-zinc-100">
                {doc.title}
              </div>
              {doc.description && (
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  {doc.description}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-2.5 text-xs text-zinc-500 font-mono tabular-nums">
                <span>IR v{doc.schemaVersion}</span>
                <span aria-hidden="true">·</span>
                <span>{doc.scenes
                  ? doc.scenes.reduce((count, scene) => count + scene.layers.length, 0)
                  : (doc.layers ?? []).length} layers</span>
                <span aria-hidden="true">·</span>
                <span>{(doc.audioCues ?? []).length} audio cues</span>
                <span aria-hidden="true">·</span>
                <span>Seed {doc.seed}</span>
              </div>
            </div>

            <ExportPanel doc={doc} previousScene={previousScene} />

            <JsonDrawer
              doc={doc}
              onValidDocChange={setDoc}
              onResetDemo={handleResetDemo}
            />
          </aside>
        </div>
      </main>
    </div>
  );
}

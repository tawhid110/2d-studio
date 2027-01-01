import { ChevronDown, ChevronUp, Code2, Copy, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';

import {
  validateSceneDocument,
  type SceneDocument,
  type ValidationError,
} from '../core/schema';
import { checkSceneLayout } from '../core/layoutChecker';

export interface JsonDrawerProps {
  doc: SceneDocument;
  onValidDocChange: (nextDoc: SceneDocument) => void;
  onResetDemo: () => void;
}

export function JsonDrawer({
  doc,
  onValidDocChange,
  onResetDemo,
}: JsonDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [rawText, setRawText] = useState(() => JSON.stringify(doc, null, 2));
  const [parseError, setParseError] = useState<string | null>(null);
  const [schemaErrors, setSchemaErrors] = useState<ValidationError[]>([]);
  const [lastSyncedId, setLastSyncedId] = useState(doc.id);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const layoutDiagnostics = checkSceneLayout(doc);

  // Sync editor buffer whenever user switches demos or aspect ratios externally
  useEffect(() => {
    if (doc.id !== lastSyncedId) {
      setRawText(JSON.stringify(doc, null, 2));
      setParseError(null);
      setSchemaErrors([]);
      setLastSyncedId(doc.id);
    }
  }, [doc, lastSyncedId]);

  const handleChange = (nextRaw: string) => {
    setRawText(nextRaw);
    let parsed: unknown;
    try {
      parsed = JSON.parse(nextRaw);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Invalid JSON syntax');
      setSchemaErrors([]);
      return;
    }

    setParseError(null);
    const result = validateSceneDocument(parsed);
    if (!result.ok) {
      setSchemaErrors(result.errors);
      return;
    }

    setSchemaErrors([]);
    setLastSyncedId(result.value.id);
    onValidDocChange(result.value);
  };

  const handleFormat = () => {
    try {
      const parsed = JSON.parse(rawText);
      setRawText(JSON.stringify(parsed, null, 2));
    } catch {
      // Keep invalid text untouched so user can fix syntax
    }
  };

  const handleReset = () => {
    onResetDemo();
    setParseError(null);
    setSchemaErrors([]);
    // Sync happens via effect or immediate state update
    setTimeout(() => {
      setRawText(JSON.stringify(doc, null, 2));
    }, 0);
  };

  const handleCopyFixReport = async () => {
    const report = layoutDiagnostics.length > 0
      ? layoutDiagnostics.map((diagnostic) => diagnostic.message).join('\n')
      : 'No layout diagnostics.';
    try {
      await navigator.clipboard.writeText(report);
      setCopyStatus('Copied');
    } catch (err) {
      setCopyStatus(err instanceof Error ? `Copy failed: ${err.message}` : 'Copy failed');
    }
  };

  const isValid = !parseError && schemaErrors.length === 0;

  return (
    <section
      aria-label="SceneDocument JSON Editor"
      className="flex flex-col rounded-xl bg-zinc-900/75 border border-zinc-800 overflow-hidden"
    >
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls="scene-json-drawer-panel"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center justify-between gap-3 w-full min-h-[48px] px-4 py-3 text-left hover:bg-zinc-800/50 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-amber-400"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Code2 className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="font-display text-sm font-semibold text-zinc-100 truncate">
            SceneDocument JSON
          </span>
          <span className="text-xs text-zinc-500 font-mono tabular-nums whitespace-nowrap">
            {(doc.layers ?? []).length + (doc.scenes ?? []).reduce((count, scene) => count + scene.layers.length, 0)} layers
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span
            className={`text-xs font-medium ${
              isValid ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {isValid ? 'Valid IR v1' : 'Invalid'}
          </span>
          {isOpen ? (
            <ChevronUp className="w-4 h-4 text-zinc-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-zinc-400" />
          )}
        </div>
      </button>

      {isOpen && (
        <div
          id="scene-json-drawer-panel"
          className="flex flex-col gap-3 border-t border-zinc-800 p-4"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
            <span>Edits apply live to the canvas as soon as validation passes.</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleFormat}
                className="min-h-[32px] px-2.5 rounded-md bg-zinc-800 text-zinc-200 hover:bg-zinc-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                Format
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-md bg-zinc-800 text-zinc-200 hover:bg-zinc-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          <label htmlFor="scene-json-textarea" className="sr-only">
            SceneDocument JSON Source
          </label>
          <textarea
            id="scene-json-textarea"
            spellCheck={false}
            value={rawText}
            onChange={(e) => handleChange(e.target.value)}
            rows={14}
            className="w-full rounded-lg bg-zinc-950 border border-zinc-800 p-3 font-mono text-xs leading-relaxed text-zinc-200 focus:border-amber-500/70 focus:outline-none resize-y"
          />

          {parseError && (
            <div
              role="alert"
              className="rounded-lg bg-rose-950/60 border border-rose-800/70 px-3 py-2 text-xs font-mono text-rose-200"
            >
              JSON Parse Error: {parseError}
            </div>
          )}

          {schemaErrors.length > 0 && (
            <div
              role="alert"
              className="flex flex-col gap-1 rounded-lg bg-rose-950/60 border border-rose-800/70 px-3 py-2 text-xs font-mono text-rose-200 max-h-36 overflow-y-auto"
            >
              {schemaErrors.slice(0, 6).map((err, i) => (
                <div key={`${err.path}-${i}`}>
                  <span className="text-rose-400">{err.path}:</span> {err.message}
                </div>
              ))}
              {schemaErrors.length > 6 && (
                <div className="text-rose-300">
                  +{schemaErrors.length - 6} more validation issues
                </div>
              )}

              <div className="flex flex-col gap-2 rounded-lg bg-amber-950/20 border border-amber-900/50 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-amber-200">
                    Layout diagnostics ({layoutDiagnostics.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyFixReport()}
                    className="inline-flex items-center gap-1 min-h-[30px] px-2 rounded-md bg-zinc-800 text-zinc-200 hover:bg-zinc-700 transition-colors cursor-pointer whitespace-nowrap text-xs"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy AI Fix Report
                  </button>
                </div>
                {copyStatus && <span role="status" className="text-xs text-zinc-400">{copyStatus}</span>}
                {layoutDiagnostics.length > 0 && (
                  <div className="flex flex-col gap-1 max-h-36 overflow-y-auto">
                    {layoutDiagnostics.slice(0, 12).map((diagnostic, index) => (
                      <div
                        key={`${diagnostic.sceneId}-${diagnostic.nodeId}-${diagnostic.code}-${index}`}
                        className={`text-xs font-mono ${diagnostic.severity === 'error' ? 'text-rose-300' : 'text-amber-200'}`}
                      >
                        {diagnostic.message}
                      </div>
                    ))}
                    {layoutDiagnostics.length > 12 && (
                      <div className="text-xs text-zinc-400">+{layoutDiagnostics.length - 12} more diagnostics</div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

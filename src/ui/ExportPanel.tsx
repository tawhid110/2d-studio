import { Download, Film, RefreshCw, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { getDocumentDuration } from '../core/evaluate';
import type { SceneDocument } from '../core/schema';
import {
  ExportController,
  createInitialExportState,
  triggerDownload,
  type ExportStateSnapshot,
} from '../export/exportController';
import type { ExportFormatPreference } from '../export/exportWorker';
import type { LocalAssetRegistry } from '../features/assets';

export interface ExportPanelProps {
  doc: SceneDocument;
  previousScene?: SceneDocument;
  assetRegistry?: LocalAssetRegistry;
}

const FORMAT_OPTIONS: readonly { value: ExportFormatPreference; label: string }[] = [
  { value: 'mp4', label: 'MP4' },
  { value: 'auto', label: 'Auto' },
  { value: 'webm', label: 'WebM' },
];

export function ExportPanel({ doc, previousScene, assetRegistry }: ExportPanelProps) {
  const controller = useMemo(() => new ExportController(), []);

  const [formatPref, setFormatPref] = useState<ExportFormatPreference>('mp4');
  const [showOptions, setShowOptions] = useState(false);
  const [state, setState] = useState<ExportStateSnapshot>(() =>
    createInitialExportState(),
  );

  useEffect(() => {
    const unsubscribe = controller.subscribe(setState);
    return () => {
      unsubscribe();
      controller.dispose();
    };
  }, [controller]);

  const isRunning = state.status === 'running';
  const duration = getDocumentDuration(doc);
  const totalFrames = Math.round(duration * doc.fps);

  const handleStart = () => {
    void controller.startExport(doc, formatPref, previousScene, assetRegistry);
  };

  const handleCancel = () => {
    controller.cancel();
  };

  const handleDownload = () => {
    if (state.downloadUrl && state.fileName) {
      triggerDownload(state.downloadUrl, state.fileName);
    }
  };

  const exportButtonLabel =
    formatPref === 'webm'
      ? 'Export WebM'
      : formatPref === 'auto'
        ? 'Export Video'
        : 'Export MP4';

  return (
    <section
      aria-label="Video Export"
      className="flex flex-col gap-2.5 rounded-xl bg-zinc-900/75 border border-zinc-800 p-3"
    >
      {/* Compact Primary Action Row */}
      <div className="flex items-center gap-2">
        {!isRunning ? (
          <button
            type="button"
            onClick={handleStart}
            className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 active:scale-[0.99] transition-all cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            {state.status === 'error' || state.status === 'canceled' ? (
              <>
                <RefreshCw className="w-4 h-4" />
                <span>Retry {exportButtonLabel}</span>
              </>
            ) : (
              <>
                <Film className="w-4 h-4" />
                <span>{exportButtonLabel}</span>
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleCancel}
            className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-zinc-800 text-zinc-100 border border-zinc-700 font-medium text-sm hover:bg-zinc-700 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <X className="w-4 h-4" />
            <span>Cancel Export</span>
          </button>
        )}

        {state.status === 'completed' && state.downloadUrl && (
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-emerald-500 text-zinc-950 font-semibold text-sm hover:bg-emerald-400 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-emerald-400"
          >
            <Download className="w-4 h-4" />
            <span>Save {state.container?.toUpperCase() ?? 'Video'}</span>
          </button>
        )}

        <button
          type="button"
          disabled={isRunning}
          aria-expanded={showOptions}
          aria-label="Export container options"
          onClick={() => setShowOptions((prev) => !prev)}
          className={`inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl border transition-colors cursor-pointer disabled:opacity-40 shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400 ${
            showOptions
              ? 'bg-zinc-800 border-zinc-700 text-zinc-100'
              : 'bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
      </div>

      {/* Tiny Collapsible Format Toggle */}
      {showOptions && (
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
          <span className="text-xs text-zinc-400 font-mono">
            {duration.toFixed(1)}s · {doc.width}×{doc.height} · {doc.fps}fps
          </span>
          <div
            role="group"
            aria-label="Export container preference"
            className="flex items-center gap-0.5 rounded-lg bg-zinc-950 p-0.5 border border-zinc-800 shrink-0"
          >
            {FORMAT_OPTIONS.map((opt) => {
              const active = formatPref === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={isRunning}
                  aria-pressed={active}
                  onClick={() => setFormatPref(opt.value)}
                  className={`min-h-[32px] px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                    active
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Progress Bar (Only Shown While Running or Completed) */}
      {(isRunning || state.status === 'completed') && (
        <div className="flex flex-col gap-1.5 pt-1">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="text-zinc-300 truncate">
              {state.phase === 'init'
                ? 'Initializing encoder…'
                : state.phase === 'encoding'
                  ? `Frame ${state.frame} / ${state.totalFrames || totalFrames}`
                  : state.phase === 'audio'
                    ? 'Encoding 48kHz audio…'
                    : state.phase === 'finalizing'
                      ? 'Muxing container…'
                      : `Ready · ${(state.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB`}
            </span>
            <span className="text-zinc-200 font-semibold shrink-0 ml-2">
              {state.percent}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={state.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 w-full rounded-full bg-zinc-950 overflow-hidden border border-zinc-800"
          >
            <div
              className={`h-full transition-all duration-150 ${
                state.status === 'completed' ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
              style={{ width: `${state.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* Error / Canceled Notice */}
      {(state.status === 'error' || state.status === 'canceled') && state.errorMessage && (
        <div
          role="alert"
          className="rounded-lg bg-rose-950/50 border border-rose-800/70 px-3 py-2 text-xs text-rose-200"
        >
          {state.errorMessage}
        </div>
      )}
    </section>
  );
}

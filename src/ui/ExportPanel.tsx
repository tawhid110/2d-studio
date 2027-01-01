import { Download, Film, RefreshCw, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import type { SceneDocument } from '../core/schema';
import { getDocumentDuration } from '../core/evaluate';
import {
  ExportController,
  createInitialExportState,
  probeExportCapabilities,
  triggerDownload,
  type ExportStateSnapshot,
} from '../export/exportController';
import type { ExportFormatPreference } from '../export/exportWorker';

export interface ExportPanelProps {
  doc: SceneDocument;
  previousScene?: SceneDocument;
}

const FORMAT_OPTIONS: readonly { value: ExportFormatPreference; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'mp4', label: 'MP4' },
  { value: 'webm', label: 'WebM' },
];

export function ExportPanel({ doc, previousScene }: ExportPanelProps) {
  const controller = useMemo(() => new ExportController(), []);
  const capabilities = useMemo(() => probeExportCapabilities(), []);

  const [formatPref, setFormatPref] = useState<ExportFormatPreference>('auto');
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
    void controller.startExport(doc, formatPref, previousScene);
  };

  const handleCancel = () => {
    controller.cancel();
  };

  const handleDownload = () => {
    if (state.downloadUrl && state.fileName) {
      triggerDownload(state.downloadUrl, state.fileName);
    }
  };

  const storageLabel =
    state.storageMode === 'opfs'
      ? 'OPFS Stream'
      : state.storageMode === 'buffer'
        ? 'RAM Buffer'
        : capabilities.hasOpfs
          ? 'OPFS Ready'
          : 'RAM Buffer';

  const codecSummary =
    state.status === 'idle'
      ? formatPref === 'mp4'
        ? 'MP4 · AVC + AAC (WebM fallback)'
        : formatPref === 'webm'
          ? 'WebM · VP9 + Opus'
          : 'Auto · MP4 / WebM (Mediabunny)'
      : state.codecLabel;

  return (
    <section
      aria-label="Video Export"
      className="flex flex-col gap-4 rounded-xl bg-zinc-900/75 border border-zinc-800 p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold text-zinc-100">
            Offline Export
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            {duration}s · {doc.width}×{doc.height} · {doc.fps} fps · 48kHz Stereo PCM
          </p>
        </div>

        {/* Format Preference Segmented Control */}
        <div
          role="group"
          aria-label="Export container preference"
          className="flex items-center gap-0.5 rounded-lg bg-zinc-950 p-1 border border-zinc-800 shrink-0"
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
                className={`min-h-[32px] px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 ${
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

      {/* Codec & Storage Metadata Strip (clean unboxed typographic metadata) */}
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-400 border-t border-zinc-800/80 pt-3">
        <span className="font-medium text-zinc-200">{codecSummary}</span>
        <span aria-hidden="true" className="text-zinc-700">·</span>
        <span className="text-zinc-300">{storageLabel}</span>
        <span aria-hidden="true" className="text-zinc-700">·</span>
        <span>{state.workerMode === 'worker' ? 'Dedicated Worker' : 'Main-Thread Fallback'}</span>
        {state.wakeLockActive && (
          <>
            <span aria-hidden="true" className="text-zinc-700">·</span>
            <span className="text-emerald-400">Wake Lock Active</span>
          </>
        )}
      </div>

      {/* Progress Bar & Status Details */}
      {(isRunning || state.status === 'completed') && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums">
            <span className="text-zinc-300">
              {state.phase === 'init'
                ? 'Initializing fonts & WebCodecs…'
                : state.phase === 'encoding'
                  ? `Rendering frame ${state.frame} / ${state.totalFrames || totalFrames}`
                  : state.phase === 'audio'
                    ? 'Encoding 48kHz stereo PCM…'
                    : state.phase === 'finalizing'
                      ? 'Muxing container…'
                      : `Ready · ${(state.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB`}
            </span>
            <span className="text-zinc-200 font-semibold">
              {state.percent}% · {(state.elapsedMs / 1000).toFixed(1)}s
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
          {state.wasBackgrounded && isRunning && (
            <p className="text-xs text-amber-400">
              Tab was backgrounded during export; keep tab visible for fastest encoding.
            </p>
          )}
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

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2">
        {!isRunning ? (
          <button
            type="button"
            onClick={handleStart}
            className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 active:scale-[0.99] transition-all cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            {state.status === 'error' || state.status === 'canceled' ? (
              <>
                <RefreshCw className="w-4 h-4" />
                <span>Retry 10s Export</span>
              </>
            ) : (
              <>
                <Film className="w-4 h-4" />
                <span>Export {duration}s Test Video</span>
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleCancel}
            className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-lg bg-zinc-800 text-zinc-100 border border-zinc-700 font-medium text-sm hover:bg-zinc-700 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <X className="w-4 h-4" />
            <span>Cancel Export</span>
          </button>
        )}

        {state.status === 'completed' && state.downloadUrl && (
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-lg bg-emerald-500 text-zinc-950 font-semibold text-sm hover:bg-emerald-400 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-emerald-400"
          >
            <Download className="w-4 h-4" />
            <span>Save {state.container?.toUpperCase()}</span>
          </button>
        )}
      </div>
    </section>
  );
}

import { Camera, Download, Film, RefreshCw, Share2, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { evalSceneAt, getDocumentDuration } from '../core/evaluate';
import { EXPORT_RENDER_PROFILE } from '../core/governor';
import { drawEvaluatedFrame } from '../core/render';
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
  currentTime?: number;
}

type ExportResolutionPreset = '1080p' | '720p';

const FORMAT_OPTIONS: readonly { value: ExportFormatPreference; label: string }[] = [
  { value: 'mp4', label: 'MP4' },
  { value: 'auto', label: 'Auto' },
  { value: 'webm', label: 'WebM' },
];

const RESOLUTION_OPTIONS: readonly { value: ExportResolutionPreset; label: string }[] = [
  { value: '720p', label: '720p Fast' },
  { value: '1080p', label: '1080p Crisp' },
];

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

function scaleDocForResolution(doc: SceneDocument, preset: ExportResolutionPreset): SceneDocument {
  if (preset === '1080p') return doc;
  const isPortrait = doc.height > doc.width;
  const targetWidth = isPortrait ? 720 : 1280;
  const targetHeight = isPortrait ? 1280 : 720;
  return {
    ...doc,
    width: targetWidth,
    height: targetHeight,
  };
}

export function ExportPanel({
  doc,
  previousScene,
  assetRegistry,
  currentTime = 0,
}: ExportPanelProps) {
  const controller = useMemo(() => new ExportController(), []);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  const [formatPref, setFormatPref] = useState<ExportFormatPreference>('mp4');
  const [resolution, setResolution] = useState<ExportResolutionPreset>('1080p');
  const [showOptions, setShowOptions] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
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

  // Keep mobile screen awake while rendering video frames
  useEffect(() => {
    let active = true;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };

    if (isRunning && nav.wakeLock?.request) {
      void nav.wakeLock
        .request('screen')
        .then((sentinel) => {
          if (active) {
            wakeLockRef.current = sentinel;
          } else {
            void sentinel.release();
          }
        })
        .catch(() => {
          // Wake lock optional on unsupported or low-power devices
        });
    } else if (!isRunning && wakeLockRef.current) {
      void wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }

    return () => {
      active = false;
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [isRunning]);

  const exportDoc = useMemo(() => scaleDocForResolution(doc, resolution), [doc, resolution]);
  const duration = getDocumentDuration(exportDoc);
  const totalFrames = Math.round(duration * exportDoc.fps);

  const handleStart = () => {
    setShareNote(null);
    void controller.startExport(exportDoc, formatPref, previousScene, assetRegistry);
  };

  const handleCancel = () => {
    controller.cancel();
  };

  const handleDownload = () => {
    if (state.downloadUrl && state.fileName) {
      triggerDownload(state.downloadUrl, state.fileName);
    }
  };

  const handleNativeShare = async () => {
    if (!state.downloadUrl || !state.fileName) return;
    setShareNote(null);
    try {
      const response = await fetch(state.downloadUrl);
      const blob = await response.blob();
      const mimeType = state.container === 'webm' ? 'video/webm' : 'video/mp4';
      const file = new File([blob], state.fileName, { type: mimeType });
      const nav = navigator as Navigator & {
        canShare?: (data: { files?: File[] }) => boolean;
      };
      if (typeof navigator.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
        await navigator.share({
          files: [file],
          title: doc.title,
        });
        setShareNote('Opened mobile share sheet.');
        return;
      }
      triggerDownload(state.downloadUrl, state.fileName);
      setShareNote('Share sheet unavailable — downloaded file directly.');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      console.warn('[export:handleNativeShare]', err);
      triggerDownload(state.downloadUrl, state.fileName);
    }
  };

  const handleSnapshotPng = () => {
    setShareNote(null);
    const canvas = document.createElement('canvas');
    canvas.width = exportDoc.width;
    canvas.height = exportDoc.height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    const evaluated = evalSceneAt(exportDoc, currentTime, previousScene);
    drawEvaluatedFrame(ctx, evaluated, assetRegistry?.getRenderAssets() ?? {}, EXPORT_RENDER_PROFILE);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const safeName = (doc.title || '2d-forge').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      triggerDownload(url, `${safeName}-thumb.png`);
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      setShareNote('Saved PNG thumbnail.');
    }, 'image/png');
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
      {/* Primary Action Row */}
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
          <>
            <button
              type="button"
              onClick={() => void handleNativeShare()}
              aria-label="Share exported video"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-cyan-500 text-zinc-950 font-semibold text-xs sm:text-sm hover:bg-cyan-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Share2 className="w-4 h-4" />
              <span className="hidden sm:inline">Share</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-emerald-500 text-zinc-950 font-semibold text-xs sm:text-sm hover:bg-emerald-400 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-emerald-400"
            >
              <Download className="w-4 h-4" />
              <span>Save {state.container?.toUpperCase() ?? 'Video'}</span>
            </button>
          </>
        )}

        <button
          type="button"
          disabled={isRunning}
          aria-label="Save PNG thumbnail"
          onClick={handleSnapshotPng}
          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl bg-zinc-950/70 border border-zinc-800 text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 disabled:opacity-40 transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <Camera className="w-4 h-4" />
        </button>

        <button
          type="button"
          disabled={isRunning}
          aria-expanded={showOptions}
          aria-label="Export quality and container options"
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

      {/* Collapsible Export Options */}
      {showOptions && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
          <span className="text-xs text-zinc-400 font-mono tabular-nums">
            {duration.toFixed(1)}s · {exportDoc.width}×{exportDoc.height} · {exportDoc.fps}fps
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Export resolution preset"
              className="flex items-center gap-0.5 rounded-lg bg-zinc-950 p-0.5 border border-zinc-800"
            >
              {RESOLUTION_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={isRunning}
                  aria-pressed={resolution === opt.value}
                  onClick={() => setResolution(opt.value)}
                  className={`min-h-[32px] px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                    resolution === opt.value
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label="Export container preference"
              className="flex items-center gap-0.5 rounded-lg bg-zinc-950 p-0.5 border border-zinc-800"
            >
              {FORMAT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={isRunning}
                  aria-pressed={formatPref === opt.value}
                  onClick={() => setFormatPref(opt.value)}
                  className={`min-h-[32px] px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                    formatPref === opt.value
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Progress Bar */}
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

      {shareNote && (
        <p role="status" className="text-xs text-emerald-400">
          {shareNote}
        </p>
      )}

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

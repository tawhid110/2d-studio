import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { DIAGNOSTIC_CODES, errorToDiagnostic, formatDiagnostic } from '../core/diagnostics';
import { evalSceneAt, getDocumentDuration } from '../core/evaluate';
import { FrameGovernor, type GovernorMode, type GovernorTelemetry } from '../core/governor';
import { ResourceLedger, estimateCanvasBytes, type LedgerSnapshot } from '../core/ledger';
import { drawDebugOverlay, drawEvaluatedFrame, type RenderAssets } from '../core/render';
import type { SceneDocument } from '../core/schema';
import type { DecodedAudioPcm } from '../export/synthAudio';
import { SfxPreview } from './sfxPreview';

export interface StagePreviewProps {
  doc: SceneDocument;
  previousScene?: SceneDocument;
  governorMode: GovernorMode;
  ledger: ResourceLedger;
  fontsReady: boolean;
  assets?: RenderAssets;
  audioAssets?: ReadonlyMap<string, DecodedAudioPcm>;
  assetsRevision?: number;
  onTelemetry?: (telemetry: GovernorTelemetry, ledgerSnapshot: LedgerSnapshot) => void;
}

export function StagePreview({
  doc,
  previousScene,
  governorMode,
  ledger,
  fontsReady,
  assets,
  audioAssets,
  assetsRevision = 0,
  onTelemetry,
}: StagePreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const governorRef = useRef<FrameGovernor>(new FrameGovernor(governorMode));
  const docRef = useRef<SceneDocument>(doc);
  const previousSceneRef = useRef<SceneDocument | undefined>(previousScene);
  const assetsRef = useRef<RenderAssets>(assets ?? {});
  const onTelemetryRef = useRef(onTelemetry);
  const ledgerRef = useRef(ledger);
  const sfxPreviewRef = useRef<SfxPreview | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [debugOverlay, setDebugOverlay] = useState(false);
  const [audioError, setAudioError] = useState('');
  const isPlayingRef = useRef(true);
  const debugOverlayRef = useRef(false);

  const timeRef = useRef(0);
  const [displayTime, setDisplayTime] = useState(0);
  const duration = getDocumentDuration(doc);

  docRef.current = doc;
  previousSceneRef.current = previousScene;
  assetsRef.current = assets ?? {};
  onTelemetryRef.current = onTelemetry;
  ledgerRef.current = ledger;
  isPlayingRef.current = isPlaying;
  debugOverlayRef.current = debugOverlay;

  // Sync governor mode changes without restarting the canvas loop
  useEffect(() => {
    governorRef.current.setMode(governorMode);
  }, [governorMode]);

  useEffect(() => {
    const preview = new SfxPreview(ledger);
    sfxPreviewRef.current = preview;
    return () => {
      preview.dispose();
      sfxPreviewRef.current = null;
    };
  }, [ledger]);

  useEffect(() => {
    sfxPreviewRef.current?.setDocument(doc);
  }, [doc]);

  useEffect(() => {
    sfxPreviewRef.current?.setAudioAssets(audioAssets);
  }, [audioAssets, assetsRevision]);

  // Start newly selected scenes at frame zero so their transition-in can play.
  useEffect(() => {
    timeRef.current = 0;
    setDisplayTime(0);
    setIsPlaying(true);
  }, [doc.id]);

  // Reset playhead gracefully if scene duration shrinks below current time
  useEffect(() => {
    if (timeRef.current > duration) {
      timeRef.current = 0;
      setDisplayTime(0);
    }
  }, [doc.id, duration]);

  // Single persistent RAF loop (never torn down on HUD updates)
  useEffect(() => {
    let rafId = 0;
    let lastClockMs = performance.now();
    let lastHudPushMs = 0;
    let lastTimeUiPushMs = 0;
    let lastBackingKey = '';

    const renderAtCurrentTime = (forceDraw: boolean) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      const currentDoc = docRef.current;
      const governor = governorRef.current;
      const profile = governor.getProfile();

      const targetW = Math.max(128, Math.round(currentDoc.width * profile.resolutionScale));
      const targetH = Math.max(128, Math.round(currentDoc.height * profile.resolutionScale));
      const backingKey = `${targetW}x${targetH}`;

      if (backingKey !== lastBackingKey || canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
        lastBackingKey = backingKey;
        ledgerRef.current.register(
          'stage-preview-canvas',
          'canvas',
          estimateCanvasBytes(targetW, targetH, 2),
          `Stage Preview ${targetW}×${targetH}`,
        );
      }

      if (!forceDraw) return;

      const t0 = performance.now();
      const evaluated = evalSceneAt(currentDoc, timeRef.current, previousSceneRef.current);
      drawEvaluatedFrame(ctx, evaluated, assetsRef.current, profile);
      if (debugOverlayRef.current) {
        drawDebugOverlay(ctx, evaluated, profile);
      }
      const costMs = performance.now() - t0;
      governor.recordFrameDuration(costMs);
    };

    // Draw initial frame immediately on mount
    renderAtCurrentTime(true);

    const tick = (nowMs: number) => {
      const deltaSec = Math.min(0.1, Math.max(0, (nowMs - lastClockMs) / 1000));
      lastClockMs = nowMs;

      const currentDoc = docRef.current;
      if (isPlayingRef.current) {
        timeRef.current = (timeRef.current + deltaSec) % Math.max(0.1, getDocumentDuration(currentDoc));
      }
      sfxPreviewRef.current?.sync(timeRef.current, isPlayingRef.current);

      const governor = governorRef.current;
      if (governor.shouldRenderFrame(nowMs)) {
        renderAtCurrentTime(true);
      }

      // Throttle React state updates cleanly (~10Hz playhead, ~4Hz HUD telemetry)
      if (nowMs - lastTimeUiPushMs >= 100) {
        lastTimeUiPushMs = nowMs;
        setDisplayTime(timeRef.current);
      }

      if (nowMs - lastHudPushMs >= 250) {
        lastHudPushMs = nowMs;
        onTelemetryRef.current?.(
          governor.getTelemetry(),
          ledgerRef.current.getSnapshot(),
        );
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ledgerRef.current.release('stage-preview-canvas');
    };
  }, []);

  // Re-draw immediately when paused and fonts finish loading, doc edits arrive, assets change, or debug overlay toggles
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    const profile = governorRef.current.getProfile();
    const evaluated = evalSceneAt(doc, timeRef.current, previousScene);
    drawEvaluatedFrame(ctx, evaluated, assetsRef.current, profile);
    if (debugOverlay) {
      drawDebugOverlay(ctx, evaluated, profile);
    }
  }, [doc, fontsReady, previousScene, debugOverlay, assetsRevision]);

  const handleTogglePlay = () => {
    if (!isPlaying) {
      void sfxPreviewRef.current?.unlock().catch((error: unknown) => {
        setAudioError(
          formatDiagnostic(
            errorToDiagnostic('AUDIO', DIAGNOSTIC_CODES.AUDIO_CONTEXT_UNLOCK_FAILED, error),
          ),
        );
      });
    }
    setIsPlaying((prev) => !prev);
  };

  const handleRestart = () => {
    timeRef.current = 0;
    sfxPreviewRef.current?.seek(0);
    setDisplayTime(0);
    void sfxPreviewRef.current?.unlock().catch((error: unknown) => {
      setAudioError(
        formatDiagnostic(
          errorToDiagnostic('AUDIO', DIAGNOSTIC_CODES.AUDIO_CONTEXT_UNLOCK_FAILED, error),
        ),
      );
    });
    setIsPlaying(true);
  };

  const handleScrub = (nextTime: number) => {
    const clamped = Math.max(0, Math.min(duration, nextTime));
    timeRef.current = clamped;
    sfxPreviewRef.current?.seek(clamped);
    setDisplayTime(clamped);
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d', { alpha: false });
      if (ctx) {
        const profile = governorRef.current.getProfile();
        const evaluated = evalSceneAt(doc, clamped, previousSceneRef.current);
        drawEvaluatedFrame(ctx, evaluated, assetsRef.current, profile);
        if (debugOverlayRef.current) {
          drawDebugOverlay(ctx, evaluated, profile);
        }
      }
    }
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    setAudioError('');
    void sfxPreviewRef.current?.setMuted(nextMuted).catch((error: unknown) => {
      setAudioError(
        formatDiagnostic(
          errorToDiagnostic('AUDIO', DIAGNOSTIC_CODES.AUDIO_MUTE_FAILED, error),
        ),
      );
    });
  };

  const isPortrait = doc.height > doc.width;
  const totalFrames = Math.round(duration * doc.fps);
  const currentFrame = Math.min(totalFrames, Math.round(displayTime * doc.fps));

  return (
    <section
      aria-label="Motion Graphics Stage"
      className="flex flex-col gap-3 w-full"
    >
      {/* Stage Canvas Viewport */}
      <div className="relative flex items-center justify-center w-full rounded-xl bg-zinc-900/80 border border-zinc-800 p-3 sm:p-5 overflow-hidden">
        <div
          className="relative mx-auto overflow-hidden rounded-lg bg-zinc-950 ring-1 ring-white/10 shadow-2xl shadow-black/60"
          style={{
            aspectRatio: `${doc.width} / ${doc.height}`,
            width: isPortrait ? 'min(100%, 340px)' : 'min(100%, 820px)',
            maxHeight: isPortrait ? '60vh' : '54vh',
          }}
        >
          <canvas
            ref={canvasRef}
            data-testid="stage-canvas"
            data-scene-id={doc.id}
            data-virtual-size={`${doc.width}x${doc.height}`}
            data-debug-overlay={debugOverlay ? 'on' : 'off'}
            aria-label={`${doc.title} preview canvas (${doc.width} by ${doc.height})`}
            className="block w-full h-full object-contain"
          />
        </div>
      </div>

      {/* Transport & Timeline Scrubber Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl bg-zinc-900/70 border border-zinc-800 px-3.5 py-2.5">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={isPlaying ? 'Pause playback' : 'Play animation'}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] sm:min-h-[38px] px-3.5 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={isMuted ? 'Unmute audio preview' : 'Mute audio preview'}
            aria-pressed={isMuted}
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] rounded-lg bg-zinc-800 text-zinc-200 hover:bg-zinc-700 hover:text-white transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            data-testid="debug-overlay-toggle"
            onClick={() => setDebugOverlay((prev) => !prev)}
            aria-label={debugOverlay ? 'Hide debug overlay' : 'Show debug overlay'}
            aria-pressed={debugOverlay}
            className={`inline-flex items-center justify-center min-h-[36px] sm:min-h-[32px] px-2.5 rounded-full text-[11px] font-mono font-semibold tracking-wide border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400 ${
              debugOverlay
                ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/60 hover:bg-cyan-500/30'
                : 'bg-zinc-800/80 text-zinc-400 border-zinc-700/80 hover:text-zinc-200 hover:bg-zinc-700/80'
            }`}
          >
            Debug
          </button>

          <button
            type="button"
            onClick={handleRestart}
            aria-label="Restart timeline"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] rounded-lg bg-zinc-800 text-zinc-200 hover:bg-zinc-700 hover:text-white transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 flex items-center gap-3 min-w-0">
          <input
            type="range"
            aria-label="Timeline scrubber"
            min={0}
            max={duration}
            step={1 / doc.fps}
            value={displayTime}
            onChange={(e) => handleScrub(parseFloat(e.target.value))}
            className="w-full h-2 accent-amber-500 bg-zinc-800 rounded-lg cursor-pointer"
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 text-xs font-mono tabular-nums text-zinc-400 shrink-0">
          <span className="text-zinc-100">
            {displayTime.toFixed(2)}s <span className="text-zinc-500">/ {duration.toFixed(1)}s</span>
          </span>
          <span aria-hidden="true" className="text-zinc-700">·</span>
          <span>
            F {String(currentFrame).padStart(3, '0')}/{totalFrames}
          </span>
          <span aria-hidden="true" className="text-zinc-700">·</span>
          <span>{doc.width}×{doc.height}</span>
        </div>
      </div>
      {audioError && <p role="alert" className="text-xs text-rose-300">{audioError}</p>}
    </section>
  );
}

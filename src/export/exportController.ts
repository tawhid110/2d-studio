/**
 * Main-thread Export Controller:
 * - Instantiates Dedicated Export Worker via GitHub Pages-compatible URL constructor
 * - Acquires & releases Screen Wake Lock during export
 * - Handles document.visibilitychange cleanly (re-acquires Wake Lock & flags backgrounding)
 * - Supports AbortController cancellation & clean retry
 * - Provides graceful main-thread fallback if OffscreenCanvas Worker is unavailable
 * - Reads OPFS output or RAM buffer into a downloadable Blob and cleans up OPFS temp files
 */

import {
  AudioSample,
  AudioSampleSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
} from 'mediabunny';

import { evalSceneAt, getDocumentDuration } from '../core/evaluate';
import { ensureStudioFontsLoaded } from '../core/fonts';
import { EXPORT_RENDER_PROFILE } from '../core/governor';
import { drawEvaluatedFrame } from '../core/render';
import type { SceneDocument } from '../core/schema';
import type {
  ExportFormatPreference,
  ExportStorageMode,
  WorkerInMessage,
  WorkerOutMessage,
} from './exportWorker';
import { AUDIO_CHANNELS, AUDIO_SAMPLE_RATE, synthesizeAudioChunk } from './synthAudio';

export type ExportStatus =
  | 'idle'
  | 'running'
  | 'completed'
  | 'canceled'
  | 'error';

export interface ExportStateSnapshot {
  status: ExportStatus;
  phase: 'idle' | 'init' | 'encoding' | 'audio' | 'finalizing' | 'done';
  frame: number;
  totalFrames: number;
  percent: number;
  codecLabel: string;
  container: 'mp4' | 'webm' | null;
  storageMode: ExportStorageMode | null;
  workerMode: 'worker' | 'main-fallback';
  wakeLockActive: boolean;
  wasBackgrounded: boolean;
  ledgerMB: number;
  elapsedMs: number;
  fileSizeBytes: number;
  downloadUrl: string | null;
  fileName: string | null;
  errorMessage: string | null;
}

export interface ExportCapabilities {
  hasWebCodecs: boolean;
  hasOffscreenCanvas: boolean;
  hasOpfs: boolean;
  hasWakeLock: boolean;
}

export function probeExportCapabilities(): ExportCapabilities {
  const hasWebCodecs = typeof VideoEncoder !== 'undefined';
  const hasOffscreenCanvas = typeof OffscreenCanvas !== 'undefined';
  const hasOpfs =
    typeof navigator !== 'undefined' &&
    typeof navigator.storage?.getDirectory === 'function';
  const hasWakeLock =
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator;

  return {
    hasWebCodecs,
    hasOffscreenCanvas,
    hasOpfs,
    hasWakeLock,
  };
}

export function createInitialExportState(): ExportStateSnapshot {
  return {
    status: 'idle',
    phase: 'idle',
    frame: 0,
    totalFrames: 0,
    percent: 0,
    codecLabel: 'Auto MP4 / WebM',
    container: null,
    storageMode: null,
    workerMode: 'worker',
    wakeLockActive: false,
    wasBackgrounded: false,
    ledgerMB: 0,
    elapsedMs: 0,
    fileSizeBytes: 0,
    downloadUrl: null,
    fileName: null,
    errorMessage: null,
  };
}

type WakeLockSentinelLike = {
  released: boolean;
  release(): Promise<void>;
};

export class ExportController {
  private worker: Worker | null = null;
  private abortController: AbortController | null = null;
  private activeJobId: string | null = null;
  private wakeLock: WakeLockSentinelLike | null = null;
  private state: ExportStateSnapshot = createInitialExportState();
  private readonly listeners = new Set<(state: ExportStateSnapshot) => void>();
  private visibilityListener: (() => void) | null = null;

  subscribe(listener: (state: ExportStateSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener({ ...this.state });
    return () => {
      this.listeners.delete(listener);
    };
  }

  getState(): ExportStateSnapshot {
    return { ...this.state };
  }

  private emit(patch: Partial<ExportStateSnapshot>): void {
    this.state = { ...this.state, ...patch };
    const copy = { ...this.state };
    for (const listener of this.listeners) {
      listener(copy);
    }
  }

  private revokePreviousUrl(): void {
    if (this.state.downloadUrl) {
      URL.revokeObjectURL(this.state.downloadUrl);
    }
  }

  private async requestWakeLock(): Promise<void> {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> };
      };
      if (nav.wakeLock) {
        this.wakeLock = await nav.wakeLock.request('screen');
        this.emit({ wakeLockActive: true });
      }
    } catch {
      this.emit({ wakeLockActive: false });
    }
  }

  private async releaseWakeLock(): Promise<void> {
    if (this.wakeLock && !this.wakeLock.released) {
      try {
        await this.wakeLock.release();
      } catch {
        // ignore
      }
    }
    this.wakeLock = null;
    this.emit({ wakeLockActive: false });
  }

  private attachVisibilityHandler(): void {
    this.detachVisibilityHandler();
    if (typeof document === 'undefined') return;
    this.visibilityListener = () => {
      if (document.visibilityState === 'hidden' && this.state.status === 'running') {
        this.emit({ wasBackgrounded: true });
      } else if (document.visibilityState === 'visible' && this.state.status === 'running') {
        void this.requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', this.visibilityListener);
  }

  private detachVisibilityHandler(): void {
    if (this.visibilityListener && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityListener);
    }
    this.visibilityListener = null;
  }

  cancel(): void {
    if (this.abortController) {
      this.abortController.abort();
    }
    if (this.worker && this.activeJobId) {
      const cancelMsg: WorkerInMessage = { type: 'cancel', jobId: this.activeJobId };
      this.worker.postMessage(cancelMsg);
    }
    void this.releaseWakeLock();
    this.detachVisibilityHandler();
    if (this.state.status === 'running') {
      this.emit({
        status: 'canceled',
        phase: 'idle',
        errorMessage: 'Export canceled by user.',
      });
    }
  }

  dispose(): void {
    this.cancel();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.revokePreviousUrl();
    this.listeners.clear();
  }

  async startExport(
    doc: SceneDocument,
    formatPreference: ExportFormatPreference = 'auto',
    previousScene?: SceneDocument,
  ): Promise<void> {
    if (this.state.status === 'running') return;

    this.revokePreviousUrl();
    const jobId = `${Date.now().toString(36)}-${Math.round(Math.random() * 1e6).toString(36)}`;
    this.activeJobId = jobId;
    this.abortController = new AbortController();

    const totalFrames = Math.max(1, Math.round(getDocumentDuration(doc) * doc.fps));
    const caps = probeExportCapabilities();

    this.emit({
      status: 'running',
      phase: 'init',
      frame: 0,
      totalFrames,
      percent: 1,
      codecLabel: 'Probing WebCodecs…',
      container: null,
      storageMode: null,
      workerMode: caps.hasOffscreenCanvas ? 'worker' : 'main-fallback',
      wasBackgrounded: false,
      ledgerMB: 0,
      elapsedMs: 0,
      fileSizeBytes: 0,
      downloadUrl: null,
      fileName: null,
      errorMessage: null,
    });

    if (!caps.hasWebCodecs) {
      this.emit({
        status: 'error',
        phase: 'idle',
        errorMessage:
          'WebCodecs VideoEncoder is not available in this browser. Open 2D Forge in Chrome, Edge, or Safari 16.4+ to export MP4/WebM.',
      });
      return;
    }

    await this.requestWakeLock();
    this.attachVisibilityHandler();

    if (caps.hasOffscreenCanvas && typeof Worker !== 'undefined') {
      try {
        await this.runInDedicatedWorker(jobId, doc, formatPreference, previousScene);
        return;
      } catch (err) {
        if (this.abortController.signal.aborted) {
          return;
        }
        // If Worker instantiation fails on an edge environment, fall back to main thread
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('WORKER_INIT_FAILED')) {
          this.emit({ workerMode: 'main-fallback' });
          await this.runMainThreadFallback(jobId, doc, formatPreference, previousScene);
          return;
        }
        this.emit({
          status: 'error',
          phase: 'idle',
          errorMessage: msg,
        });
        await this.releaseWakeLock();
        this.detachVisibilityHandler();
        return;
      }
    }

    await this.runMainThreadFallback(jobId, doc, formatPreference, previousScene);
  }

  private async runInDedicatedWorker(
    jobId: string,
    doc: SceneDocument,
    formatPreference: ExportFormatPreference,
    previousScene?: SceneDocument,
  ): Promise<void> {
    if (!this.worker) {
      try {
        this.worker = new Worker(new URL('./exportWorker.ts', import.meta.url), {
          type: 'module',
        });
      } catch {
        throw new Error('WORKER_INIT_FAILED');
      }
    }

    const worker = this.worker;

    return new Promise<void>((resolve, reject) => {
      let receivedFirstMessage = false;
      const bootTimer = window.setTimeout(() => {
        if (!receivedFirstMessage) {
          cleanup();
          worker.terminate();
          this.worker = null;
          reject(new Error('WORKER_INIT_FAILED'));
        }
      }, 3500);

      const cleanup = () => {
        window.clearTimeout(bootTimer);
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        worker.removeEventListener('messageerror', onMessageError);
      };

      const onError = (ev: ErrorEvent) => {
        cleanup();
        worker.terminate();
        this.worker = null;
        reject(new Error(ev.message || 'WORKER_INIT_FAILED'));
      };

      const onMessageError = () => {
        cleanup();
        worker.terminate();
        this.worker = null;
        reject(new Error('WORKER_INIT_FAILED'));
      };

      const onMessage = async (event: MessageEvent<WorkerOutMessage>) => {
        const msg = event.data;
        if (!msg || msg.jobId !== jobId) return;
        receivedFirstMessage = true;
        window.clearTimeout(bootTimer);

        if (msg.type === 'progress') {
          this.emit({
            phase: msg.phase,
            frame: msg.frame,
            totalFrames: msg.totalFrames,
            percent: msg.percent,
            codecLabel: msg.codecLabel,
            container: msg.container,
            storageMode: msg.storageMode,
            ledgerMB: msg.ledgerMB,
            elapsedMs: msg.elapsedMs,
          });
          return;
        }

        if (msg.type === 'error') {
          cleanup();
          await this.releaseWakeLock();
          this.detachVisibilityHandler();
          this.emit({
            status: msg.canceled ? 'canceled' : 'error',
            phase: 'idle',
            errorMessage: msg.message,
          });
          resolve();
          return;
        }

        if (msg.type === 'complete') {
          cleanup();
          try {
            let blob: Blob;
            if (msg.storageMode === 'opfs' && msg.opfsFileName) {
              const root = await navigator.storage.getDirectory();
              const handle = await root.getFileHandle(msg.opfsFileName);
              const file = await handle.getFile();
              // Read into a standalone Blob so we can remove temp OPFS entry cleanly
              const bytes = await file.arrayBuffer();
              blob = new Blob([bytes], { type: msg.mimeType });
              try {
                await root.removeEntry(msg.opfsFileName);
              } catch {
                // ignore temp cleanup error
              }
            } else if (msg.buffer) {
              blob = new Blob([msg.buffer], { type: msg.mimeType });
            } else {
              throw new Error('Export worker completed with no media payload.');
            }

            const downloadUrl = URL.createObjectURL(blob);
            const safeSlug = doc.id.replace(/[^a-z0-9-_]/gi, '-').toLowerCase();
            const fileName = `2d-forge-${safeSlug}-${doc.width}x${doc.height}.${msg.container}`;

            this.emit({
              status: 'completed',
              phase: 'done',
              percent: 100,
              container: msg.container,
              codecLabel: msg.codecLabel,
              storageMode: msg.storageMode,
              elapsedMs: msg.elapsedMs,
              fileSizeBytes: blob.size,
              downloadUrl,
              fileName,
              errorMessage: null,
            });
          } catch (readErr) {
            this.emit({
              status: 'error',
              phase: 'idle',
              errorMessage:
                readErr instanceof Error ? readErr.message : String(readErr),
            });
          } finally {
            await this.releaseWakeLock();
            this.detachVisibilityHandler();
            resolve();
          }
        }
      };

      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      worker.addEventListener('messageerror', onMessageError);

      const startMsg: WorkerInMessage = {
        type: 'start',
        jobId,
        doc,
        previousScene,
        formatPreference,
      };
      worker.postMessage(startMsg);
    });
  }

  /**
   * Main-thread fallback when OffscreenCanvas Worker is unsupported.
   */
  private async runMainThreadFallback(
    _jobId: string,
    doc: SceneDocument,
    formatPreference: ExportFormatPreference,
    previousScene?: SceneDocument,
  ): Promise<void> {
    const startedAt = performance.now();
    const signal = this.abortController?.signal;
    let output: Output | null = null;

    try {
      await ensureStudioFontsLoaded();

      const videoOpts = {
        width: doc.width,
        height: doc.height,
        frameRate: doc.fps,
        quality: new Quality('high'),
      };
      const audioOpts = {
        numberOfChannels: AUDIO_CHANNELS,
        sampleRate: AUDIO_SAMPLE_RATE,
        quality: new Quality('high'),
      };

      const wantMp4 = formatPreference !== 'webm';
      let container: 'mp4' | 'webm' = wantMp4 ? 'mp4' : 'webm';
      let vCodec = wantMp4
        ? await getFirstEncodableVideoCodec(['avc', 'vp9'], videoOpts)
        : await getFirstEncodableVideoCodec(['vp9', 'vp8'], videoOpts);

      if (!vCodec) {
        container = container === 'mp4' ? 'webm' : 'mp4';
        vCodec =
          container === 'mp4'
            ? await getFirstEncodableVideoCodec(['avc', 'vp9'], videoOpts)
            : await getFirstEncodableVideoCodec(['vp9', 'vp8'], videoOpts);
      }

      if (!vCodec) {
        throw new Error('No supported WebCodecs video encoder available on this device.');
      }

      const aCodec =
        container === 'mp4'
          ? await getFirstEncodableAudioCodec(['aac', 'opus'], audioOpts)
          : await getFirstEncodableAudioCodec(['opus'], audioOpts);

      const codecLabel = `${container.toUpperCase()} · ${vCodec.toUpperCase()}${aCodec ? ` + ${aCodec.toUpperCase()}` : ''}`;

      const canvas = document.createElement('canvas');
      canvas.width = doc.width;
      canvas.height = doc.height;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) throw new Error('Could not create fallback 2D canvas context.');

      const target = new BufferTarget();
      output = new Output({
        format:
          container === 'mp4'
            ? new Mp4OutputFormat({ fastStart: 'in-memory' })
            : new WebMOutputFormat(),
        target,
      });

      const videoSource = new CanvasSource(canvas, {
        codec: vCodec,
        quality: new Quality('high'),
        keyFrameInterval: 2,
      });
      output.addVideoTrack(videoSource, { frameRate: doc.fps });

      let audioSource: AudioSampleSource | null = null;
      if (aCodec) {
        audioSource = new AudioSampleSource({
          codec: aCodec,
          quality: new Quality('high'),
        });
        output.addAudioTrack(audioSource);
      }

      await output.start();

      const duration = getDocumentDuration(doc);
      const totalFrames = Math.max(1, Math.round(duration * doc.fps));
      const dt = 1 / doc.fps;

      for (let i = 0; i < totalFrames; i++) {
        if (signal?.aborted) throw new Error('EXPORT_CANCELED');
        const t = i * dt;
        const frame = evalSceneAt(doc, t, previousScene);
        drawEvaluatedFrame(ctx, frame, {}, EXPORT_RENDER_PROFILE);
        await videoSource.add(t, dt, { keyFrame: i % (doc.fps * 2) === 0 });

        if (i % 4 === 0 || i === totalFrames - 1) {
          this.emit({
            phase: 'encoding',
            frame: i + 1,
            totalFrames,
            percent: Math.round(((i + 1) / totalFrames) * 85),
            codecLabel,
            container,
            storageMode: 'buffer',
            elapsedMs: Math.round(performance.now() - startedAt),
          });
          // Yield to UI so cancel clicks remain responsive
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      videoSource.close();

      if (audioSource) {
        const totalAudioFrames = Math.round(duration * AUDIO_SAMPLE_RATE);
        const chunkFrames = AUDIO_SAMPLE_RATE / 2;
        for (let cursor = 0; cursor < totalAudioFrames; cursor += chunkFrames) {
          if (signal?.aborted) throw new Error('EXPORT_CANCELED');
          const count = Math.min(chunkFrames, totalAudioFrames - cursor);
          const chunk = synthesizeAudioChunk(doc, cursor, count, AUDIO_SAMPLE_RATE);
          const sample = new AudioSample({
            data: chunk.planarData,
            format: 'f32-planar',
            numberOfChannels: 2,
            sampleRate: AUDIO_SAMPLE_RATE,
            timestamp: chunk.timestampSec,
          });
          try {
            await audioSource.add(sample);
          } finally {
            sample.close();
          }
        }
        audioSource.close();
      }

      this.emit({ phase: 'finalizing', percent: 96 });
      await output.finalize();
      if (!target.buffer) throw new Error('Fallback export buffer was empty.');

      const mimeType = await output.getMimeType().catch(
        () => (container === 'mp4' ? 'video/mp4' : 'video/webm'),
      );
      const blob = new Blob([target.buffer], { type: mimeType });
      const downloadUrl = URL.createObjectURL(blob);
      const safeSlug = doc.id.replace(/[^a-z0-9-_]/gi, '-').toLowerCase();

      this.emit({
        status: 'completed',
        phase: 'done',
        percent: 100,
        container,
        codecLabel,
        storageMode: 'buffer',
        elapsedMs: Math.round(performance.now() - startedAt),
        fileSizeBytes: blob.size,
        downloadUrl,
        fileName: `2d-forge-${safeSlug}-${doc.width}x${doc.height}.${container}`,
        errorMessage: null,
      });
    } catch (err) {
      if (output && output.state === 'started') {
        try {
          await output.cancel();
        } catch {
          // ignore
        }
      }
      const isCancel =
        signal?.aborted || (err instanceof Error && err.message === 'EXPORT_CANCELED');
      this.emit({
        status: isCancel ? 'canceled' : 'error',
        phase: 'idle',
        errorMessage: isCancel
          ? 'Export canceled.'
          : err instanceof Error
            ? err.message
            : String(err),
      });
    } finally {
      await this.releaseWakeLock();
      this.detachVisibilityHandler();
    }
  }
}

export function triggerDownload(url: string, fileName: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

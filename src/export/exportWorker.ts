/// <reference lib="webworker" />

/**
 * Dedicated Export Worker:
 * - Loads bundled offline fonts into self.fonts via FontFace
 * - Renders deterministically via OffscreenCanvas + pure core evalSceneAt / drawEvaluatedFrame
 * - Muxes MP4 (AVC+AAC) or WebM (VP9/VP8+Opus) exclusively with mediabunny
 * - Streams directly to OPFS (Origin Private File System) when supported, with RAM BufferTarget fallback
 * - Tracks memory usage in a complete ResourceLedger
 */

import {
  AudioSample,
  AudioSampleSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  StreamTarget,
  WebMOutputFormat,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  type AudioCodec,
  type StreamTargetChunk,
  type VideoCodec,
} from 'mediabunny';

import {
  DIAGNOSTIC_CODES,
  createDiagnostic,
  errorToDiagnostic,
  formatDiagnostic,
  type ForgeDiagnostic,
} from '../core/diagnostics';
import { evalSceneAt, getDocumentDuration } from '../core/evaluate';
import { ensureStudioFontsLoaded } from '../core/fonts';
import { EXPORT_RENDER_PROFILE } from '../core/governor';
import { ResourceLedger, estimateCanvasBytes } from '../core/ledger';
import { drawEvaluatedFrame, type RenderAssets } from '../core/render';
import type { SceneDocument } from '../core/schema';
import {
  AUDIO_CHANNELS,
  AUDIO_SAMPLE_RATE,
  synthesizeAudioChunk,
  type DecodedAudioPcm,
} from './synthAudio';

export type ExportFormatPreference = 'auto' | 'mp4' | 'webm';
export type ExportStorageMode = 'opfs' | 'buffer';

export interface WorkerImageAssetPayload {
  id: string;
  bitmap: ImageBitmap;
}

export interface WorkerAudioAssetPayload {
  id: string;
  sampleRate: number;
  left: Float32Array;
  right: Float32Array;
}

export interface ExportStartMessage {
  type: 'start';
  jobId: string;
  doc: SceneDocument;
  previousScene?: SceneDocument;
  formatPreference: ExportFormatPreference;
  imageAssets?: WorkerImageAssetPayload[];
  audioAssets?: WorkerAudioAssetPayload[];
}

export interface ExportCancelMessage {
  type: 'cancel';
  jobId: string;
}

export type WorkerInMessage = ExportStartMessage | ExportCancelMessage;

export interface ExportProgressMessage {
  type: 'progress';
  jobId: string;
  phase: 'init' | 'encoding' | 'audio' | 'finalizing';
  frame: number;
  totalFrames: number;
  percent: number;
  codecLabel: string;
  container: 'mp4' | 'webm';
  storageMode: ExportStorageMode;
  ledgerMB: number;
  elapsedMs: number;
}

export interface ExportCompleteMessage {
  type: 'complete';
  jobId: string;
  container: 'mp4' | 'webm';
  mimeType: string;
  codecLabel: string;
  storageMode: ExportStorageMode;
  byteLength: number;
  elapsedMs: number;
  opfsFileName?: string;
  buffer?: ArrayBuffer;
}

export interface ExportErrorMessage {
  type: 'error';
  jobId: string;
  stage: 'EXPORT';
  code: string;
  message: string;
  diagnostic: ForgeDiagnostic;
  canceled?: boolean;
}

export type WorkerOutMessage =
  | ExportProgressMessage
  | ExportCompleteMessage
  | ExportErrorMessage;

interface SelectedPipeline {
  container: 'mp4' | 'webm';
  videoCodec: VideoCodec;
  audioCodec: AudioCodec | null;
  codecLabel: string;
}

const canceledJobs = new Set<string>();

async function selectEncodingPipeline(
  doc: SceneDocument,
  pref: ExportFormatPreference,
): Promise<SelectedPipeline> {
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

  const tryMp4 = async (): Promise<SelectedPipeline | null> => {
    const vCodec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], videoOpts);
    if (!vCodec) return null;
    const aCodec = await getFirstEncodableAudioCodec(['aac', 'opus'], audioOpts);
    return {
      container: 'mp4',
      videoCodec: vCodec,
      audioCodec: aCodec,
      codecLabel: `MP4 · ${vCodec.toUpperCase()}${aCodec ? ` + ${aCodec.toUpperCase()}` : ' (Video Only)'}`,
    };
  };

  const tryWebM = async (): Promise<SelectedPipeline | null> => {
    const vCodec = await getFirstEncodableVideoCodec(['vp9', 'vp8', 'av1'], videoOpts);
    if (!vCodec) return null;
    const aCodec = await getFirstEncodableAudioCodec(['opus'], audioOpts);
    return {
      container: 'webm',
      videoCodec: vCodec,
      audioCodec: aCodec,
      codecLabel: `WebM · ${vCodec.toUpperCase()}${aCodec ? ` + ${aCodec.toUpperCase()}` : ' (Video Only)'}`,
    };
  };

  if (pref === 'mp4') {
    const mp4 = await tryMp4();
    if (mp4) return mp4;
    const webm = await tryWebM();
    if (webm) return webm;
  } else if (pref === 'webm') {
    const webm = await tryWebM();
    if (webm) return webm;
    const mp4 = await tryMp4();
    if (mp4) return mp4;
  } else {
    const mp4 = await tryMp4();
    if (mp4) return mp4;
    const webm = await tryWebM();
    if (webm) return webm;
  }

  throw new Error(
    'No supported WebCodecs video encoder (AVC/VP9/VP8/AV1) found in this browser environment.',
  );
}

interface TargetSetup {
  storageMode: ExportStorageMode;
  target: StreamTarget | BufferTarget;
  opfsFileName?: string;
  getFinalSize: () => number;
  cleanupOnAbort: () => Promise<void>;
}

async function createStorageTarget(
  jobId: string,
  container: 'mp4' | 'webm',
  ledger: ResourceLedger,
): Promise<TargetSetup> {
  // Try OPFS first (keeps output off RAM heap on 8GB Android Chrome)
  if (typeof navigator !== 'undefined' && navigator.storage?.getDirectory) {
    try {
      const root = await navigator.storage.getDirectory();
      const fileName = `2dforge-export-${jobId}.${container}`;
      const fileHandle = await root.getFileHandle(fileName, { create: true });

      // Prefer SyncAccessHandle in Dedicated Workers (fast, universal across Chrome/Firefox/Safari workers)
      if (typeof fileHandle.createSyncAccessHandle === 'function') {
        const accessHandle = await fileHandle.createSyncAccessHandle();
        accessHandle.truncate(0);
        let maxPos = 0;

        const writable = new WritableStream<StreamTargetChunk>({
          write(chunk) {
            accessHandle.write(chunk.data, { at: chunk.position });
            const end = chunk.position + chunk.data.byteLength;
            if (end > maxPos) maxPos = end;
            // OPFS is disk-backed, track only active chunk write overhead in ledger
            ledger.register('export-output', 'output', chunk.data.byteLength, 'OPFS Stream Chunk');
          },
          close() {
            accessHandle.flush();
            accessHandle.close();
          },
          abort() {
            try {
              accessHandle.close();
            } catch (err) {
              console.warn(
                formatDiagnostic(
                  errorToDiagnostic('EXPORT', DIAGNOSTIC_CODES.EXPORT_OPFS_CLEANUP_FAILED, err, {
                    severity: 'warning',
                    prefix: 'OPFS SyncAccessHandle close on abort failed',
                  }),
                ),
              );
            }
          },
        });

        return {
          storageMode: 'opfs',
          target: new StreamTarget(writable, { chunked: true, chunkSize: 1024 * 1024 }),
          opfsFileName: fileName,
          getFinalSize: () => maxPos,
          cleanupOnAbort: async () => {
            try {
              accessHandle.close();
            } catch (err) {
              console.warn(
                formatDiagnostic(
                  errorToDiagnostic('EXPORT', DIAGNOSTIC_CODES.EXPORT_OPFS_CLEANUP_FAILED, err, {
                    severity: 'warning',
                    prefix: 'OPFS SyncAccessHandle close on cleanup failed',
                  }),
                ),
              );
            }
            try {
              await root.removeEntry(fileName);
            } catch (err) {
              console.warn(
                formatDiagnostic(
                  errorToDiagnostic('EXPORT', DIAGNOSTIC_CODES.EXPORT_OPFS_CLEANUP_FAILED, err, {
                    severity: 'warning',
                    prefix: `OPFS removeEntry("${fileName}") failed`,
                  }),
                ),
              );
            }
          },
        };
      }

      // Secondary OPFS path via FileSystemWritableFileStream
      if (typeof fileHandle.createWritable === 'function') {
        const fsWritable = await fileHandle.createWritable();
        let maxPos = 0;

        const writable = new WritableStream<StreamTargetChunk>({
          async write(chunk) {
            await fsWritable.write({
              type: 'write',
              position: chunk.position,
              data: chunk.data,
            });
            const end = chunk.position + chunk.data.byteLength;
            if (end > maxPos) maxPos = end;
            ledger.register('export-output', 'output', chunk.data.byteLength, 'OPFS Writable Chunk');
          },
          async close() {
            await fsWritable.close();
          },
          async abort() {
            await fsWritable.abort();
          },
        });

        return {
          storageMode: 'opfs',
          target: new StreamTarget(writable, { chunked: true, chunkSize: 1024 * 1024 }),
          opfsFileName: fileName,
          getFinalSize: () => maxPos,
          cleanupOnAbort: async () => {
            try {
              await fsWritable.abort();
            } catch (err) {
              console.warn(
                formatDiagnostic(
                  errorToDiagnostic('EXPORT', DIAGNOSTIC_CODES.EXPORT_OPFS_CLEANUP_FAILED, err, {
                    severity: 'warning',
                    prefix: 'OPFS FileSystemWritableFileStream abort failed',
                  }),
                ),
              );
            }
            try {
              await root.removeEntry(fileName);
            } catch (err) {
              console.warn(
                formatDiagnostic(
                  errorToDiagnostic('EXPORT', DIAGNOSTIC_CODES.EXPORT_OPFS_CLEANUP_FAILED, err, {
                    severity: 'warning',
                    prefix: `OPFS removeEntry("${fileName}") failed`,
                  }),
                ),
              );
            }
          },
        };
      }
    } catch (err) {
      // Gracefully fall back to BufferTarget below, surfacing why OPFS was bypassed
      console.warn(
        formatDiagnostic(
          errorToDiagnostic('EXPORT', DIAGNOSTIC_CODES.EXPORT_OPFS_FALLBACK, err, {
            severity: 'warning',
            prefix: 'OPFS unavailable; falling back to RAM BufferTarget',
          }),
        ),
      );
    }
  }

  // Fallback: RAM BufferTarget
  const bufferTarget = new BufferTarget();
  let writtenBytes = 0;
  bufferTarget.on('write', ({ end }) => {
    if (end > writtenBytes) {
      writtenBytes = end;
      ledger.register('export-output', 'output', writtenBytes, 'RAM Output Buffer');
    }
  });

  return {
    storageMode: 'buffer',
    target: bufferTarget,
    getFinalSize: () => bufferTarget.buffer?.byteLength ?? writtenBytes,
    cleanupOnAbort: async () => {
      ledger.release('export-output');
    },
  };
}

function postWorkerMessage(msg: WorkerOutMessage, transfer?: Transferable[]): void {
  if (transfer && transfer.length > 0) {
    self.postMessage(msg, transfer);
  } else {
    self.postMessage(msg);
  }
}

async function runExportJob(msg: ExportStartMessage): Promise<void> {
  const { jobId, doc, previousScene, formatPreference, imageAssets, audioAssets } = msg;
  const startedAt = performance.now();
  const ledger = new ResourceLedger(128);
  let targetSetup: TargetSetup | null = null;
  let output: Output | null = null;

  const imageMap = new Map<string, ImageBitmap>();
  if (imageAssets) {
    for (const item of imageAssets) {
      imageMap.set(item.id, item.bitmap);
      ledger.registerImageBitmap(
        `worker-img-${item.id}`,
        item.bitmap,
        item.bitmap.width,
        item.bitmap.height,
        `Export Image ${item.id}`,
      );
    }
  }

  const audioPcmMap = new Map<string, DecodedAudioPcm>();
  if (audioAssets) {
    for (const item of audioAssets) {
      audioPcmMap.set(item.id, {
        sampleRate: item.sampleRate,
        left: item.left,
        right: item.right,
      });
      ledger.register(
        `worker-aud-${item.id}`,
        'audio',
        item.left.byteLength + item.right.byteLength,
        `Export Audio ${item.id}`,
      );
    }
  }

  const checkCanceled = () => {
    if (canceledJobs.has(jobId)) {
      throw new Error('EXPORT_CANCELED');
    }
  };

  try {
    if (typeof OffscreenCanvas === 'undefined') {
      throw new Error('OffscreenCanvas is unavailable in this Worker context.');
    }

    const duration = getDocumentDuration(doc);
    const totalFrames = Math.max(1, Math.round(duration * doc.fps));

    postWorkerMessage({
      type: 'progress',
      jobId,
      phase: 'init',
      frame: 0,
      totalFrames,
      percent: 2,
      codecLabel: 'Loading bundled fonts…',
      container: formatPreference === 'webm' ? 'webm' : 'mp4',
      storageMode: 'buffer',
      ledgerMB: 0,
      elapsedMs: Math.round(performance.now() - startedAt),
    });

    // 1. Load bundled offline fonts into Worker self.fonts
    await ensureStudioFontsLoaded(self.fonts);
    checkCanceled();

    postWorkerMessage({
      type: 'progress',
      jobId,
      phase: 'init',
      frame: 0,
      totalFrames,
      percent: 4,
      codecLabel: 'Probing WebCodecs…',
      container: formatPreference === 'webm' ? 'webm' : 'mp4',
      storageMode: 'buffer',
      ledgerMB: 0,
      elapsedMs: Math.round(performance.now() - startedAt),
    });

    // 2. Select best supported WebCodecs + Mediabunny pipeline
    const pipeline = await selectEncodingPipeline(doc, formatPreference);
    checkCanceled();

    // 3. Allocate OffscreenCanvas and register memory in ResourceLedger
    const canvas = new OffscreenCanvas(doc.width, doc.height);
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Failed to acquire 2D context on OffscreenCanvas.');
    }
    ledger.register(
      'worker-canvas',
      'canvas',
      estimateCanvasBytes(doc.width, doc.height, 2),
      `Worker OffscreenCanvas ${doc.width}x${doc.height}`,
    );

    // 4. Create OPFS or RAM output target
    targetSetup = await createStorageTarget(jobId, pipeline.container, ledger);

    const frameDurationSec = 1 / doc.fps;

    postWorkerMessage({
      type: 'progress',
      jobId,
      phase: 'init',
      frame: 0,
      totalFrames,
      percent: 6,
      codecLabel: pipeline.codecLabel,
      container: pipeline.container,
      storageMode: targetSetup.storageMode,
      ledgerMB: Number(ledger.getSnapshot().totalMB.toFixed(1)),
      elapsedMs: Math.round(performance.now() - startedAt),
    });

    const isOpfsMp4 = pipeline.container === 'mp4' && targetSetup.storageMode === 'opfs';
    const format =
      pipeline.container === 'mp4'
        ? new Mp4OutputFormat({
            fastStart: isOpfsMp4 ? 'reserve' : 'in-memory',
          })
        : new WebMOutputFormat();

    output = new Output({
      format,
      target: targetSetup.target,
    });

    const videoSource = new CanvasSource(canvas, {
      codec: pipeline.videoCodec,
      quality: new Quality('high'),
      keyFrameInterval: 2,
      latencyMode: 'quality',
    });

    const maxVideoPackets = Math.max(16, Math.ceil(totalFrames * 1.35) + 16);
    output.addVideoTrack(videoSource, {
      frameRate: doc.fps,
      ...(isOpfsMp4 ? { maximumPacketCount: maxVideoPackets } : {}),
    });

    let audioSource: AudioSampleSource | null = null;
    if (pipeline.audioCodec) {
      audioSource = new AudioSampleSource({
        codec: pipeline.audioCodec,
        quality: new Quality('high'),
      });
      const maxAudioPackets = Math.max(
        32,
        Math.ceil(((duration * AUDIO_SAMPLE_RATE) / 960) * 1.5) + 32,
      );
      output.addAudioTrack(
        audioSource,
        isOpfsMp4 ? { maximumPacketCount: maxAudioPackets } : undefined,
      );
    }

    await output.start();
    checkCanceled();

    // 5. Render & encode video frames deterministically
    const assets: RenderAssets = { images: imageMap };
    // Track estimated encoder frame queue overhead (~3 frames buffered)
    ledger.register(
      'encoder-queue',
      'queue',
      estimateCanvasBytes(doc.width, doc.height, 3),
      'WebCodecs Video Frame Queue',
    );

    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      checkCanceled();

      const timestamp = frameIdx * frameDurationSec;
      const evaluated = evalSceneAt(doc, timestamp, previousScene);
      drawEvaluatedFrame(ctx, evaluated, assets, EXPORT_RENDER_PROFILE);

      await videoSource.add(timestamp, frameDurationSec, {
        keyFrame: frameIdx % (doc.fps * 2) === 0,
      });

      if (frameIdx % 3 === 0 || frameIdx === totalFrames - 1) {
        const videoProgress = ((frameIdx + 1) / totalFrames) * (audioSource ? 82 : 92);
        postWorkerMessage({
          type: 'progress',
          jobId,
          phase: 'encoding',
          frame: frameIdx + 1,
          totalFrames,
          percent: Math.min(94, Math.round(videoProgress)),
          codecLabel: pipeline.codecLabel,
          container: pipeline.container,
          storageMode: targetSetup.storageMode,
          ledgerMB: Number(ledger.getSnapshot().totalMB.toFixed(1)),
          elapsedMs: Math.round(performance.now() - startedAt),
        });
      }
    }

    videoSource.close();
    ledger.release('encoder-queue');

    // 6. Synthesize & encode deterministic 48kHz stereo PCM audio track in 0.5s chunks
    if (audioSource) {
      const totalAudioFrames = Math.round(duration * AUDIO_SAMPLE_RATE);
      const chunkFrames = AUDIO_SAMPLE_RATE / 2; // 24,000 frames (0.5s per chunk)
      ledger.register(
        'audio-chunk',
        'audio',
        chunkFrames * AUDIO_CHANNELS * 4,
        '48kHz Stereo Float32 PCM Chunk',
      );

      for (let cursor = 0; cursor < totalAudioFrames; cursor += chunkFrames) {
        checkCanceled();
        const count = Math.min(chunkFrames, totalAudioFrames - cursor);
        const chunk = synthesizeAudioChunk(
          doc,
          cursor,
          count,
          AUDIO_SAMPLE_RATE,
          audioPcmMap,
        );
        const sample = new AudioSample({
          data: chunk.planarData,
          format: 'f32-planar',
          numberOfChannels: chunk.numberOfChannels,
          sampleRate: chunk.sampleRate,
          timestamp: chunk.timestampSec,
        });
        try {
          await audioSource.add(sample);
        } finally {
          sample.close();
        }

        const audioProgress = 82 + ((cursor + count) / totalAudioFrames) * 12;
        postWorkerMessage({
          type: 'progress',
          jobId,
          phase: 'audio',
          frame: totalFrames,
          totalFrames,
          percent: Math.min(95, Math.round(audioProgress)),
          codecLabel: pipeline.codecLabel,
          container: pipeline.container,
          storageMode: targetSetup.storageMode,
          ledgerMB: Number(ledger.getSnapshot().totalMB.toFixed(1)),
          elapsedMs: Math.round(performance.now() - startedAt),
        });
      }

      audioSource.close();
      ledger.release('audio-chunk');
    }

    checkCanceled();

    // 7. Finalize muxer & flush target
    postWorkerMessage({
      type: 'progress',
      jobId,
      phase: 'finalizing',
      frame: totalFrames,
      totalFrames,
      percent: 97,
      codecLabel: pipeline.codecLabel,
      container: pipeline.container,
      storageMode: targetSetup.storageMode,
      ledgerMB: Number(ledger.getSnapshot().totalMB.toFixed(1)),
      elapsedMs: Math.round(performance.now() - startedAt),
    });

    await output.finalize();
    const mimeType = await output.getMimeType().catch(
      () => (pipeline.container === 'mp4' ? 'video/mp4' : 'video/webm'),
    );
    const elapsedMs = Math.round(performance.now() - startedAt);

    if (targetSetup.storageMode === 'opfs') {
      postWorkerMessage({
        type: 'complete',
        jobId,
        container: pipeline.container,
        mimeType,
        codecLabel: pipeline.codecLabel,
        storageMode: 'opfs',
        byteLength: targetSetup.getFinalSize(),
        elapsedMs,
        opfsFileName: targetSetup.opfsFileName,
      });
    } else {
      const buffer = (targetSetup.target as BufferTarget).buffer;
      if (!buffer) {
        throw new Error('Muxer finalized without producing an output buffer.');
      }
      postWorkerMessage(
        {
          type: 'complete',
          jobId,
          container: pipeline.container,
          mimeType,
          codecLabel: pipeline.codecLabel,
          storageMode: 'buffer',
          byteLength: buffer.byteLength,
          elapsedMs,
          buffer,
        },
        [buffer],
      );
    }
  } catch (err) {
    const isCancel =
      canceledJobs.has(jobId) ||
      (err instanceof Error && err.message === 'EXPORT_CANCELED');

    if (output && output.state === 'started') {
      try {
        await output.cancel();
      } catch (cancelErr) {
        console.warn(
          formatDiagnostic(
            errorToDiagnostic('EXPORT', DIAGNOSTIC_CODES.EXPORT_CANCEL_CLEANUP_FAILED, cancelErr, {
              severity: 'warning',
              prefix: 'Muxer output.cancel() failed during abort cleanup',
            }),
          ),
        );
      }
    }
    if (targetSetup) {
      await targetSetup.cleanupOnAbort();
    }

    const rawMessage = isCancel
      ? 'Export canceled.'
      : err instanceof Error
        ? err.message
        : String(err);
    const code = isCancel
      ? DIAGNOSTIC_CODES.EXPORT_CANCELED
      : rawMessage.includes('OffscreenCanvas')
        ? DIAGNOSTIC_CODES.EXPORT_OFFSCREEN_UNAVAILABLE
        : rawMessage.includes('WebCodecs video encoder')
          ? DIAGNOSTIC_CODES.EXPORT_NO_ENCODER
          : rawMessage.includes('2D context')
            ? DIAGNOSTIC_CODES.EXPORT_CANVAS_CONTEXT_FAILED
            : rawMessage.includes('output buffer')
              ? DIAGNOSTIC_CODES.EXPORT_EMPTY_PAYLOAD
              : DIAGNOSTIC_CODES.EXPORT_RUNTIME_FAILED;
    const diagnostic = createDiagnostic({
      stage: 'EXPORT',
      severity: isCancel ? 'warning' : 'error',
      code,
      message: rawMessage,
    });

    postWorkerMessage({
      type: 'error',
      jobId,
      stage: 'EXPORT',
      code,
      message: formatDiagnostic(diagnostic),
      diagnostic,
      canceled: isCancel,
    });
  } finally {
    canceledJobs.delete(jobId);
    ledger.clear();
  }
}

self.addEventListener('message', (event: MessageEvent<WorkerInMessage>) => {
  const msg = event.data;
  if (!msg) return;
  if (msg.type === 'cancel') {
    canceledJobs.add(msg.jobId);
    return;
  }
  if (msg.type === 'start') {
    canceledJobs.delete(msg.jobId);
    void runExportJob(msg);
  }
});

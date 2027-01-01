import {
  ResourceLedger,
  estimateImageBitmapBytes,
} from '../../core/ledger';
import type { RenderAssets } from '../../core/render';
import type { LayerSpec, SceneDocument } from '../../core/schema';
import type { DecodedAudioPcm } from '../../export/synthAudio';
import type {
  ExportAssetTransferPayload,
  LocalAssetSnapshot,
  LocalAudioAsset,
  LocalImageAsset,
  TransferableAudioAsset,
  TransferableImageAsset,
} from './types';

const ALLOWED_IMAGE_EXT = /\.(png|webp|svg)$/i;
const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/webp', 'image/svg+xml']);
const ALLOWED_AUDIO_EXT = /\.(mp3|wav|ogg|m4a|webm|aac|flac)$/i;

export function normalizeAssetId(fileName: string, existingIds: ReadonlySet<string>): string {
  const stem = fileName
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);

  const base = stem.length > 0 ? stem : 'asset';
  if (!existingIds.has(base)) return base;

  let suffix = 2;
  while (existingIds.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}

function isSvgFile(file: File): boolean {
  return file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
}

async function decodeSvgToBitmap(file: File): Promise<ImageBitmap> {
  const svgText = await file.text();
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Failed to decode SVG image "${file.name}".`));
      el.src = url;
    });
    const width = Math.max(1, Math.min(2048, Math.round(img.naturalWidth || 512)));
    const height = Math.max(1, Math.min(2048, Math.round(img.naturalHeight || 512)));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not acquire 2D context while rasterizing SVG.');
    ctx.drawImage(img, 0, 0, width, height);
    return await createImageBitmap(canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function decodeImageFile(file: File): Promise<ImageBitmap> {
  const validType =
    ALLOWED_IMAGE_MIMES.has(file.type) || ALLOWED_IMAGE_EXT.test(file.name);
  if (!validType) {
    throw new Error('Only PNG, WebP, and SVG image files are supported.');
  }

  if (isSvgFile(file)) {
    return decodeSvgToBitmap(file);
  }
  if (typeof createImageBitmap !== 'function') {
    throw new Error('ImageBitmap decoding is not supported in this browser.');
  }
  return createImageBitmap(file);
}

async function decodeAudioFile(file: File): Promise<{
  pcm: DecodedAudioPcm;
  durationSec: number;
}> {
  const isAudio =
    file.type.startsWith('audio/') || ALLOWED_AUDIO_EXT.test(file.name);
  if (!isAudio) {
    throw new Error('Unsupported audio file type. Upload MP3, WAV, OGG, M4A, or WebM.');
  }
  const AudioCtx = globalThis.AudioContext;
  if (!AudioCtx) {
    throw new Error('Web Audio API is unavailable to decode audio files.');
  }

  const raw = await file.arrayBuffer();
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(raw.slice(0));
    const left = new Float32Array(decoded.getChannelData(0));
    const right =
      decoded.numberOfChannels > 1
        ? new Float32Array(decoded.getChannelData(1))
        : new Float32Array(left);
    return {
      pcm: {
        sampleRate: decoded.sampleRate,
        left,
        right,
      },
      durationSec: decoded.duration,
    };
  } finally {
    if (ctx.state !== 'closed') {
      void ctx.close();
    }
  }
}

function collectReferencedImageIds(layers: readonly LayerSpec[] | undefined, out: Set<string>): void {
  if (!layers) return;
  for (const layer of layers) {
    if (layer.type === 'image') {
      out.add(layer.assetId);
    } else if (layer.type === 'group' || layer.type === 'stack') {
      collectReferencedImageIds(layer.children, out);
    }
  }
}

export class LocalAssetRegistry {
  private readonly images = new Map<string, LocalImageAsset>();
  private readonly audio = new Map<string, LocalAudioAsset>();
  private readonly listeners = new Set<() => void>();

  constructor(private readonly ledger: ResourceLedger) {}

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  async addImageFile(file: File, customId?: string): Promise<LocalImageAsset> {
    try {
      const bitmap = await decodeImageFile(file);
      const existing = new Set<string>([...this.images.keys(), ...this.audio.keys()]);
      const id = customId?.trim() || normalizeAssetId(file.name, existing);
      const bytes = estimateImageBitmapBytes(bitmap.width, bitmap.height);

      // Register in ResourceLedger so replacement/eviction always calls bitmap.close()
      this.ledger.registerImageBitmap(
        `asset-img-${id}`,
        bitmap,
        bitmap.width,
        bitmap.height,
        `Image ${id} (${bitmap.width}x${bitmap.height})`,
      );

      const entry: LocalImageAsset = {
        id,
        fileName: file.name,
        mimeType: file.type || 'image/png',
        width: bitmap.width,
        height: bitmap.height,
        bytes,
        bitmap,
      };
      this.images.set(id, entry);
      this.notify();
      return entry;
    } catch (error) {
      console.error('[assets:addImageFile] Failed to decode local image:', error);
      throw error;
    }
  }

  async addAudioFile(file: File, customId?: string): Promise<LocalAudioAsset> {
    try {
      const { pcm, durationSec } = await decodeAudioFile(file);
      const existing = new Set<string>([...this.images.keys(), ...this.audio.keys()]);
      const id = customId?.trim() || normalizeAssetId(file.name, existing);
      const bytes = pcm.left.byteLength + pcm.right.byteLength;

      this.ledger.register(
        `asset-aud-${id}`,
        'audio',
        bytes,
        `Audio ${id} (${durationSec.toFixed(1)}s)`,
      );

      const entry: LocalAudioAsset = {
        id,
        fileName: file.name,
        mimeType: file.type || 'audio/mpeg',
        durationSec,
        sampleRate: pcm.sampleRate,
        bytes,
        pcm,
      };
      this.audio.set(id, entry);
      this.notify();
      return entry;
    } catch (error) {
      console.error('[assets:addAudioFile] Failed to decode local audio:', error);
      throw error;
    }
  }

  removeImage(id: string): boolean {
    const removed = this.images.delete(id);
    this.ledger.release(`asset-img-${id}`);
    if (removed) this.notify();
    return removed;
  }

  removeAudio(id: string): boolean {
    const removed = this.audio.delete(id);
    this.ledger.release(`asset-aud-${id}`);
    if (removed) this.notify();
    return removed;
  }

  clear(): void {
    for (const id of Array.from(this.images.keys())) {
      this.ledger.release(`asset-img-${id}`);
    }
    for (const id of Array.from(this.audio.keys())) {
      this.ledger.release(`asset-aud-${id}`);
    }
    this.images.clear();
    this.audio.clear();
    this.notify();
  }

  getRenderAssets(): RenderAssets {
    const map = new Map<string, ImageBitmap>();
    for (const [id, entry] of this.images.entries()) {
      map.set(id, entry.bitmap);
    }
    return { images: map };
  }

  getAudioPcmMap(): ReadonlyMap<string, DecodedAudioPcm> {
    const map = new Map<string, DecodedAudioPcm>();
    for (const [id, entry] of this.audio.entries()) {
      map.set(id, entry.pcm);
    }
    return map;
  }

  getAvailableAssetIds(): ReadonlySet<string> {
    return new Set<string>([...this.images.keys(), ...this.audio.keys()]);
  }

  getSnapshot(): LocalAssetSnapshot {
    const images = Array.from(this.images.values()).map(
      ({ bitmap: _bitmap, ...meta }) => meta,
    );
    const audio = Array.from(this.audio.values()).map(
      ({ pcm: _pcm, ...meta }) => meta,
    );
    return {
      images,
      audio,
      totalCount: images.length + audio.length,
    };
  }

  /**
   * Clones only the assets referenced by `doc` so they can be transferred
   * cleanly to the export worker without detaching or closing preview assets.
   */
  async prepareExportTransferPayload(doc: SceneDocument): Promise<ExportAssetTransferPayload> {
    const referencedImages = new Set<string>();
    if (doc.scenes && doc.scenes.length > 0) {
      for (const scene of doc.scenes) {
        collectReferencedImageIds(scene.layers, referencedImages);
      }
    } else {
      collectReferencedImageIds(doc.layers, referencedImages);
    }

    const referencedAudio = new Set<string>(
      (doc.audioTracks ?? []).map((track) => track.assetId),
    );

    const imageAssets: TransferableImageAsset[] = [];
    const audioAssets: TransferableAudioAsset[] = [];
    const transferables: Transferable[] = [];

    for (const id of referencedImages) {
      const entry = this.images.get(id);
      if (!entry) continue;
      try {
        const cloned = await createImageBitmap(entry.bitmap);
        imageAssets.push({ id, bitmap: cloned });
        transferables.push(cloned);
      } catch (error) {
        console.error(`[assets:prepareExportTransferPayload] Failed to clone image "${id}":`, error);
      }
    }

    for (const id of referencedAudio) {
      const entry = this.audio.get(id);
      if (!entry) continue;
      const left = entry.pcm.left.slice();
      const right = entry.pcm.right.slice();
      audioAssets.push({
        id,
        sampleRate: entry.pcm.sampleRate,
        left,
        right,
      });
      transferables.push(left.buffer, right.buffer);
    }

    return { imageAssets, audioAssets, transferables };
  }
}

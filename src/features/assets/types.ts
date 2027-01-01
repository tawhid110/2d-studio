import type { DecodedAudioPcm } from '../../export/synthAudio';

export interface LocalImageAsset {
  id: string;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  bytes: number;
  bitmap: ImageBitmap;
}

export interface LocalAudioAsset {
  id: string;
  fileName: string;
  mimeType: string;
  durationSec: number;
  sampleRate: number;
  bytes: number;
  pcm: DecodedAudioPcm;
}

export interface TransferableImageAsset {
  id: string;
  bitmap: ImageBitmap;
}

export interface TransferableAudioAsset {
  id: string;
  sampleRate: number;
  left: Float32Array;
  right: Float32Array;
}

export interface ExportAssetTransferPayload {
  imageAssets: TransferableImageAsset[];
  audioAssets: TransferableAudioAsset[];
  transferables: Transferable[];
}

export interface LocalAssetSnapshot {
  images: readonly Omit<LocalImageAsset, 'bitmap'>[];
  audio: readonly Omit<LocalAudioAsset, 'pcm'>[];
  totalCount: number;
}

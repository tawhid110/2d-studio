/**
 * Pure-TS deterministic 48kHz stereo Float32 PCM audio synthesizer.
 * Synchronizes harmonic pad, bass pulse, and transient sound cues to SceneDocument.audioCues.
 * Zero Web Audio API or DOM dependencies (runs identically in Worker & Node/Vitest).
 */

import { getAudioCueDuration, resolveAudioCues, synthesizeCueSample } from '../core/audioCues';
import { getDocumentDuration } from '../core/evaluate';
import type { AudioTrackSpec, SceneDocument } from '../core/schema';

export const AUDIO_SAMPLE_RATE = 48_000;
export const AUDIO_CHANNELS = 2;

export interface DecodedAudioPcm {
  sampleRate: number;
  left: Float32Array;
  right: Float32Array;
}

export interface StereoAudioChunk {
  /** Planar Float32 buffer: [L0..L(n-1), R0..R(n-1)] suitable for AudioSample ('f32-planar') */
  planarData: Float32Array;
  sampleRate: number;
  numberOfChannels: 2;
  numberOfFrames: number;
  timestampSec: number;
  durationSec: number;
}

interface PreparedAudioTrack {
  pcm: DecodedAudioPcm;
  startSec: number;
  endSec: number;
  trackDur: number;
  offsetSec: number;
  sourceDurationSec: number;
  volume: number;
  fadeInSec: number;
  fadeOutSec: number;
  loop: boolean;
}

function softLimit(x: number): number {
  return Math.tanh(x * 1.15) * 0.86;
}

function prepareAudioTracks(
  tracks: readonly AudioTrackSpec[] | undefined,
  audioAssets: ReadonlyMap<string, DecodedAudioPcm> | undefined,
  docDuration: number,
): PreparedAudioTrack[] {
  if (!tracks || tracks.length === 0 || !audioAssets || audioAssets.size === 0) {
    return [];
  }

  const prepared: PreparedAudioTrack[] = [];
  for (const track of tracks) {
    const pcm = audioAssets.get(track.assetId);
    if (!pcm || pcm.left.length === 0 || pcm.sampleRate <= 0) continue;

    const sourceDurationSec = pcm.left.length / pcm.sampleRate;
    const startSec = Math.max(0, track.startSec ?? 0);
    const offsetSec = Math.max(0, track.offsetSec ?? 0);
    const loop = Boolean(track.loop);
    const naturalDuration = loop
      ? Math.max(0, docDuration - startSec)
      : Math.max(0, sourceDurationSec - offsetSec);
    const trackDur =
      track.durationSec !== undefined
        ? Math.max(0, track.durationSec)
        : naturalDuration;
    if (trackDur <= 0) continue;

    prepared.push({
      pcm,
      startSec,
      endSec: startSec + trackDur,
      trackDur,
      offsetSec,
      sourceDurationSec,
      volume: Math.max(0, Math.min(1, track.volume ?? 1)),
      fadeInSec: Math.max(0, track.fadeInSec ?? 0),
      fadeOutSec: Math.max(0, track.fadeOutSec ?? 0),
      loop,
    });
  }
  return prepared;
}

function sampleStereoPcm(
  pcm: DecodedAudioPcm,
  srcTimeSec: number,
): [number, number] {
  const len = pcm.left.length;
  if (len === 0 || srcTimeSec < 0) return [0, 0];
  const exactIndex = srcTimeSec * pcm.sampleRate;
  const idx0 = Math.floor(exactIndex);
  if (idx0 < 0 || idx0 >= len) return [0, 0];
  const idx1 = Math.min(len - 1, idx0 + 1);
  const frac = exactIndex - idx0;
  const l = pcm.left[idx0] + (pcm.left[idx1] - pcm.left[idx0]) * frac;
  const rightBuf = pcm.right.length === len ? pcm.right : pcm.left;
  const r = rightBuf[idx0] + (rightBuf[idx1] - rightBuf[idx0]) * frac;
  return [l, r];
}

/**
 * Generates a deterministic stereo chunk of 48kHz Float32 planar PCM audio
 * for frames [startFrame, startFrame + frameCount).
 */
export function synthesizeAudioChunk(
  doc: SceneDocument,
  startFrame: number,
  frameCount: number,
  sampleRate = AUDIO_SAMPLE_RATE,
  audioAssets?: ReadonlyMap<string, DecodedAudioPcm>,
): StereoAudioChunk {
  const n = Math.max(1, Math.floor(frameCount));
  const planarData = new Float32Array(n * AUDIO_CHANNELS);
  const cues = resolveAudioCues(doc);
  const duration = Math.max(0.1, getDocumentDuration(doc));
  const seed = doc.seed | 0;
  const masterVolume = Math.max(0, Math.min(1, doc.masterVolume ?? 1));
  const activeTracks = prepareAudioTracks(doc.audioTracks, audioAssets, duration);

  // Root frequency shifts subtly by scene seed for musical variety
  const rootHz = doc.id.includes('skit') ? 130.81 : 110.0; // C3 or A2
  const fifthHz = rootHz * 1.4983;
  const ninthHz = rootHz * 2.2449;

  for (let i = 0; i < n; i++) {
    const absFrame = startFrame + i;
    const t = absFrame / sampleRate;

    // Gentle fade-in (120ms) and fade-out (250ms) to avoid boundary clicks
    const fadeIn = Math.min(1, t / 0.12);
    const fadeOut = Math.min(1, Math.max(0, (duration - t) / 0.25));
    const masterEnv = fadeIn * fadeOut * masterVolume;

    // Subtle warm harmonic bed (stereo detuned)
    const lfo = 0.72 + 0.28 * Math.sin(2 * Math.PI * 0.5 * t);
    let left =
      (Math.sin(2 * Math.PI * rootHz * t) * 0.11 +
        Math.sin(2 * Math.PI * fifthHz * t) * 0.065 +
        Math.sin(2 * Math.PI * ninthHz * 1.0015 * t) * 0.038) *
      lfo;
    let right =
      (Math.sin(2 * Math.PI * rootHz * 1.001 * t) * 0.11 +
        Math.sin(2 * Math.PI * fifthHz * 0.999 * t) * 0.065 +
        Math.sin(2 * Math.PI * ninthHz * 0.9985 * t) * 0.038) *
      lfo;

    // Mix optional local background audio tracks underneath procedural cues
    for (let k = 0; k < activeTracks.length; k++) {
      const tr = activeTracks[k];
      if (t < tr.startSec || t >= tr.endSec) continue;
      const relT = t - tr.startSec;
      let srcT = tr.offsetSec + relT;
      if (tr.loop && tr.sourceDurationSec > 0) {
        srcT = srcT % tr.sourceDurationSec;
      } else if (srcT >= tr.sourceDurationSec) {
        continue;
      }
      let env = 1;
      if (tr.fadeInSec > 0 && relT < tr.fadeInSec) {
        env *= Math.max(0, relT / tr.fadeInSec);
      }
      if (tr.fadeOutSec > 0 && tr.trackDur - relT < tr.fadeOutSec) {
        env *= Math.max(0, (tr.trackDur - relT) / tr.fadeOutSec);
      }
      const [tl, trSample] = sampleStereoPcm(tr.pcm, srcT);
      const gain = tr.volume * env;
      left += tl * gain;
      right += trSample * gain;
    }

    // Sum active synchronized audio cues
    for (let c = 0; c < cues.length; c++) {
      const cue = cues[c];
      const dt = t - cue.t;
      if (dt >= 0 && dt <= getAudioCueDuration(cue.kind)) {
        const [cl, cr] = synthesizeCueSample(cue, dt, seed + c * 97, absFrame);
        left += cl;
        right += cr;
      }
    }

    planarData[i] = softLimit(left * masterEnv);
    planarData[n + i] = softLimit(right * masterEnv);
  }

  return {
    planarData,
    sampleRate,
    numberOfChannels: 2,
    numberOfFrames: n,
    timestampSec: startFrame / sampleRate,
    durationSec: n / sampleRate,
  };
}

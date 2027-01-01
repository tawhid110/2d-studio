/**
 * Pure-TS deterministic 48kHz stereo Float32 PCM audio synthesizer.
 * Synchronizes harmonic pad, bass pulse, and transient sound cues to SceneDocument.audioCues.
 * Zero Web Audio API or DOM dependencies (runs identically in Worker & Node/Vitest).
 */

import { getAudioCueDuration, resolveAudioCues, synthesizeCueSample } from '../core/audioCues';
import { getDocumentDuration } from '../core/evaluate';
import type { SceneDocument } from '../core/schema';

export const AUDIO_SAMPLE_RATE = 48_000;
export const AUDIO_CHANNELS = 2;

export interface StereoAudioChunk {
  /** Planar Float32 buffer: [L0..L(n-1), R0..R(n-1)] suitable for AudioSample ('f32-planar') */
  planarData: Float32Array;
  sampleRate: number;
  numberOfChannels: 2;
  numberOfFrames: number;
  timestampSec: number;
  durationSec: number;
}

function softLimit(x: number): number {
  return Math.tanh(x * 1.15) * 0.86;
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
): StereoAudioChunk {
  const n = Math.max(1, Math.floor(frameCount));
  const planarData = new Float32Array(n * AUDIO_CHANNELS);
  const cues = resolveAudioCues(doc);
  const duration = Math.max(0.1, getDocumentDuration(doc));
  const seed = doc.seed | 0;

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
    const masterEnv = fadeIn * fadeOut;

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

/**
 * Pure-TS deterministic 48kHz stereo Float32 PCM audio synthesizer.
 * Synchronizes harmonic pad, bass pulse, and transient sound cues to SceneDocument.audioCues.
 * Zero Web Audio API or DOM dependencies (runs identically in Worker & Node/Vitest).
 */

import { hashSigned } from '../core/math';
import { getDocumentDuration } from '../core/evaluate';
import type { AudioCueSpec, SceneDocument } from '../core/schema';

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

function evalCueSample(
  cue: AudioCueSpec,
  dt: number,
  seed: number,
  sampleIndex: number,
): [number, number] {
  if (dt < 0 || dt > 0.55) return [0, 0];
  const gain = cue.gain ?? 0.35;

  switch (cue.kind) {
    case 'kick': {
      const env = Math.exp(-dt * 14);
      const freq = (cue.pitchHz ?? 56) + 95 * Math.exp(-dt * 32);
      const phase = 2 * Math.PI * (freq * dt);
      const s = Math.sin(phase) * env * gain;
      return [s, s];
    }
    case 'pulse': {
      const env = Math.exp(-dt * 9.5) * Math.min(1, dt / 0.008);
      const baseHz = cue.pitchHz ?? 220;
      const s = (Math.sin(2 * Math.PI * baseHz * dt) + 0.35 * Math.sin(2 * Math.PI * baseHz * 1.5 * dt)) * env * gain * 0.65;
      return [s * 0.96, s * 1.04];
    }
    case 'chime': {
      const env = Math.exp(-dt * 5.2) * Math.min(1, dt / 0.004);
      const f = cue.pitchHz ?? 587.33;
      const l = (Math.sin(2 * Math.PI * f * dt) + 0.4 * Math.sin(2 * Math.PI * f * 2.002 * dt)) * env * gain * 0.55;
      const r = (Math.sin(2 * Math.PI * f * 1.003 * dt) + 0.4 * Math.sin(2 * Math.PI * f * 2.0 * dt)) * env * gain * 0.55;
      return [l, r];
    }
    case 'whoosh': {
      const env = Math.sin(Math.min(1, dt / 0.38) * Math.PI) * Math.exp(-dt * 3.5);
      const noiseL = hashSigned(seed ^ 0x1a2b, sampleIndex);
      const noiseR = hashSigned(seed ^ 0x3c4d, sampleIndex);
      // Simple deterministic resonant sweep overlay
      const sweepHz = 180 + dt * 920;
      const tone = Math.sin(2 * Math.PI * sweepHz * dt) * 0.25;
      return [(noiseL * 0.35 + tone) * env * gain, (noiseR * 0.35 + tone) * env * gain];
    }
    case 'accent': {
      const env = Math.exp(-dt * 18) * Math.min(1, dt / 0.002);
      const f = cue.pitchHz ?? 880;
      const s = (Math.sin(2 * Math.PI * f * dt) + 0.5 * Math.sin(2 * Math.PI * f * 1.5 * dt)) * env * gain * 0.5;
      return [s * 1.05, s * 0.95];
    }
    case 'impact': {
      const env = Math.exp(-dt * 11) * Math.min(1, dt / 0.0015);
      const frequency = (cue.pitchHz ?? 72) + 58 * Math.exp(-dt * 24);
      const body = Math.sin(2 * Math.PI * frequency * dt);
      const knock = Math.sin(2 * Math.PI * frequency * 2.7 * dt) * Math.exp(-dt * 32) * 0.25;
      const sample = (body + knock) * env * gain * 0.75;
      return [sample, sample * 0.92];
    }
    case 'pop': {
      const env = Math.exp(-dt * 20) * Math.min(1, dt / 0.001);
      const frequency = (cue.pitchHz ?? 620) + 540 * Math.exp(-dt * 38);
      const sample = Math.sin(2 * Math.PI * frequency * dt) * env * gain * 0.55;
      return [sample, sample * 1.04];
    }
    case 'tick': {
      const env = Math.exp(-dt * 72) * Math.min(1, dt / 0.0006);
      const frequency = cue.pitchHz ?? 1450;
      const sample = (Math.sin(2 * Math.PI * frequency * dt) + 0.18 * Math.sin(2 * Math.PI * frequency * 2.1 * dt)) * env * gain * 0.42;
      return [sample * 0.96, sample];
    }
  }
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
  const sceneCues = (doc.scenes ?? []).flatMap((scene, index) => {
    const start = (doc.scenes ?? []).slice(0, index).reduce((sum, prior) => sum + prior.duration, 0);
    return (scene.audioCues ?? []).map((cue) => ({ ...cue, t: start + cue.t }));
  });
  const cues = [...(doc.audioCues ?? []), ...sceneCues];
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
      if (dt >= 0 && dt <= 0.55) {
        const [cl, cr] = evalCueSample(cue, dt, seed + c * 97, absFrame);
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
